import {
  createServer,
  request as httpRequest,
  type IncomingHttpHeaders,
  type Server,
} from 'node:http';
import type { AddressInfo, Socket } from 'node:net';

export interface LoopbackGuardProxy {
  readonly serverUrl: string;
  close(): Promise<void>;
}

const BASE_HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'upgrade',
]);

function filterRequestHeaders(headers: IncomingHttpHeaders): Record<string, string | string[]> {
  // RFC 9110 §7.6.1: strip Connection-nominated hop-by-hop headers as well as proxy-* headers (RT-015)
  const extraHopByHop = new Set<string>();
  const conn = headers['connection'];
  if (typeof conn === 'string') {
    for (const token of conn.split(',')) {
      const trimmed = token.trim().toLowerCase();
      if (trimmed.length > 0) {
        extraHopByHop.add(trimmed);
      }
    }
  }

  const out: Record<string, string | string[]> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined) {
      continue;
    }
    const lower = key.toLowerCase();
    if (
      lower.startsWith('proxy-') ||
      BASE_HOP_BY_HOP_HEADERS.has(lower) ||
      extraHopByHop.has(lower)
    ) {
      continue;
    }
    out[key] = value;
  }
  return out;
}

/**
 * Local loopback HTTP forward proxy enforcing single-origin egress (RT-009 / RT-015).
 *
 * Chromium routes all HTTP/HTTPS traffic (including loopback via `bypass: '<-loopback>'`)
 * through this proxy, preserving 100% native browser redirect, cookie, HEAD, 303/307/308,
 * and 304 Not Modified semantics while rejecting any cross-origin request, credentialed URL,
 * redirect hop, protocol upgrade, or CONNECT tunnel BEFORE opening an upstream connection.
 */
export async function createLoopbackGuardProxy(
  allowedOrigin: string,
  onViolation: () => void,
  upstreamTimeoutMs = 15_000,
): Promise<LoopbackGuardProxy> {
  const allowed = new URL(allowedOrigin);
  if (allowed.protocol !== 'http:') {
    throw new Error('Loopback guard proxy only supports canonical http://127.0.0.1:<port> origins');
  }

  let closed = false;
  const activeSockets = new Set<Socket>();

  const server: Server = createServer((req, res) => {
    if (closed) {
      res.writeHead(503, { 'content-type': 'text/plain' });
      res.end('Proxy closed');
      return;
    }

    // Reject protocol upgrades (e.g., WebSocket over HTTP)
    if (req.headers['upgrade']) {
      onViolation();
      res.writeHead(403, { 'content-type': 'text/plain' });
      res.end('Blocked by RoundTrip network policy');
      req.resume();
      return;
    }

    const rawUrl = req.url ?? '';
    let target: URL;
    try {
      target = new URL(rawUrl);
    } catch {
      onViolation();
      res.writeHead(403, { 'content-type': 'text/plain' });
      res.end('Blocked by RoundTrip network policy');
      req.resume();
      return;
    }

    // Reject non-http, non-allowed origin, or credentialed URLs (RT-009 / RT-015)
    if (
      target.protocol !== 'http:' ||
      target.origin !== allowed.origin ||
      target.username !== '' ||
      target.password !== ''
    ) {
      onViolation();
      res.writeHead(403, { 'content-type': 'text/plain' });
      res.end('Blocked by RoundTrip network policy');
      req.resume();
      return;
    }

    const upstream = httpRequest(
      {
        hostname: allowed.hostname,
        port: Number(allowed.port),
        path: `${target.pathname}${target.search}`,
        method: req.method ?? 'GET',
        headers: filterRequestHeaders(req.headers),
        timeout: upstreamTimeoutMs,
      },
      (upRes) => {
        if (!res.headersSent) {
          res.writeHead(upRes.statusCode ?? 502, upRes.headers);
        }
        upRes.pipe(res);
      },
    );

    upstream.on('timeout', () => {
      upstream.destroy(new Error('Upstream request timeout'));
    });

    upstream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(502, { 'content-type': 'text/plain' });
      }
      if (!res.writableEnded) {
        res.end();
      }
    });

    req.on('error', () => {
      if (!upstream.destroyed) {
        upstream.destroy();
      }
    });

    res.on('error', () => {
      if (!upstream.destroyed) {
        upstream.destroy();
      }
    });

    res.on('close', () => {
      if (!upstream.destroyed) {
        upstream.destroy();
      }
    });

    req.pipe(upstream);
  });

  server.on('connection', (socket: Socket) => {
    activeSockets.add(socket);
    socket.on('close', () => {
      activeSockets.delete(socket);
    });
  });

  // Always reject CONNECT tunnels (HTTPS or arbitrary TCP tunneling) before any upstream dial
  server.on('connect', (_req, socket) => {
    onViolation();
    try {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    } catch {
      // Ignore write errors on already-closed socket
    }
    socket.destroy();
  });

  server.on('upgrade', (_req, socket) => {
    onViolation();
    try {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    } catch {
      // Ignore write errors
    }
    socket.destroy();
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const addr = server.address() as AddressInfo;
  const serverUrl = `http://127.0.0.1:${addr.port}`;

  return {
    serverUrl,
    close: async (): Promise<void> => {
      if (closed) {
        return;
      }
      closed = true;
      for (const socket of activeSockets) {
        socket.destroy();
      }
      activeSockets.clear();
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    },
  };
}
