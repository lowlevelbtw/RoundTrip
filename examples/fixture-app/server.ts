import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type FixtureMode =
  | 'healthy'
  | 'drop-record'
  | 'corrupt-attachment'
  | 'mutate-source-on-export'
  | 'lose-on-reload'
  | 'prepopulate-target'
  | 'hostile-filename'
  | 'empty-download'
  | 'failed-download'
  | 'oversized-download'
  | 'external-fetch'
  | 'external-redirect'
  | 'websocket-attempt'
  | 'unexpected-popup'
  | 'service-worker-register'
  | 'phaseb-malformed-reject'
  | 'phaseb-malformed-partial-write'
  | 'phaseb-historical-import'
  | 'phaseb-historical-lose-relation-on-reload'
  | 'phaseb-duplicate-reject'
  | 'phaseb-duplicate-idempotent'
  | 'phaseb-duplicate-append-relation';

export interface StartedFixtureServer {
  origin: string;
  port: number;
  swRequests: number;
  close(): Promise<void>;
}

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
// Support running from both src/ and compiled build/examples/fixture-app/
const HTML_CANDIDATES = [
  join(THIS_DIR, 'app.html'),
  join(THIS_DIR, '..', '..', '..', 'examples', 'fixture-app', 'app.html'),
];

async function loadAppHtml(): Promise<string> {
  for (const candidate of HTML_CANDIDATES) {
    try {
      return await readFile(candidate, 'utf8');
    } catch {
      // try next
    }
  }
  throw new Error('Could not locate fixture app.html');
}

export async function startFixtureServer(mode: FixtureMode): Promise<StartedFixtureServer> {
  const htmlTemplate = await loadAppHtml();
  const isPhaseB = mode.startsWith('phaseb-');
  let phaseBParser: string | undefined;
  if (isPhaseB) {
    for (const candidate of HTML_CANDIDATES.map((file) => join(dirname(file), 'phaseb-import.mjs'))) {
      try {
        phaseBParser = await readFile(candidate, 'utf8');
        break;
      } catch {
        // try next
      }
    }
    if (phaseBParser === undefined) throw new Error('Could not locate Phase B fixture parser');
  }
  let pageLoads = 0;
  let swRequests = 0;

  const server: Server = createServer((req, res) => {
    const reqUrl = req.url ?? '/';
    if (isPhaseB && reqUrl === '/phaseb-import.mjs' && phaseBParser !== undefined) {
      res.writeHead(200, {
        'content-type': 'application/javascript; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      res.end(phaseBParser);
      return;
    }

    // Test-only incomplete synthetic response: the adapter deliberately cancels
    // the genuine download. A bounded server fallback prevents a hung fixture.
    if (mode === 'failed-download' && reqUrl === '/incomplete-backup.bin') {
      res.writeHead(200, {
        'content-type': 'application/octet-stream',
        'content-disposition': 'attachment; filename="synthetic-incomplete.bin"',
        'content-length': 1024 * 1024,
        'cache-control': 'no-store',
      });
      res.write(Buffer.alloc(64 * 1024));
      const timer = setTimeout(() => res.destroy(), 5_000);
      res.once('close', () => clearTimeout(timer));
      return;
    }

    if (reqUrl === '/sw.js') {
      swRequests += 1;
      res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' });
      res.end('self.addEventListener("fetch", () => {});');
      return;
    }

    if (mode === 'external-redirect' && reqUrl === '/') {
      res.writeHead(302, { location: 'https://example.invalid/redirected' });
      res.end();
      return;
    }

    if (reqUrl === '/' || reqUrl === '/index.html') {
      pageLoads += 1;
      const prepopulate = mode === 'prepopulate-target' && pageLoads >= 2;
      const bootstrap = `<script>window.__FIXTURE_MODE__=${JSON.stringify(mode)};window.__PREPOPULATE_THIS_LOAD__=${JSON.stringify(prepopulate)};</script>`;
      const rendered = htmlTemplate.replace('<script type="module">', `${bootstrap}\n    <script type="module">`);
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
      });
      res.end(rendered);
      return;
    }

    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address() as AddressInfo;
  const origin = `http://127.0.0.1:${addr.port}`;

  return {
    origin,
    port: addr.port,
    get swRequests(): number {
      return swRequests;
    },
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
