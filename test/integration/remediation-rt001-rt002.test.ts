import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { assertValidReportSchema, runRecovery, type Expected } from '../../src/index.js';
import { createFixtureAdapter } from '../../examples/fixture-app/adapter.js';
import { startFixtureServer } from '../../examples/fixture-app/server.js';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, '..', '..', '..');
const EXPECTED_JSON_PATH = join(REPO_ROOT, 'fixtures', 'expected', 'expected.json');
const ATTACHMENT_BIN_PATH = join(REPO_ROOT, 'fixtures', 'expected', 'attachment.bin');

async function loadExpected(): Promise<Expected> {
  return JSON.parse(await readFile(EXPECTED_JSON_PATH, 'utf8')) as Expected;
}

interface SinkServer {
  origin: string;
  hits: string[];
  close(): Promise<void>;
}

async function startProhibitedSinkServer(): Promise<SinkServer> {
  const hits: string[] = [];
  const server: Server = createServer((req, res) => {
    hits.push(`${req.method ?? 'GET'} ${req.url ?? '/'}`);
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('prohibited-sink');
  });
  await new Promise<void>((res, rej) => {
    server.once('error', rej);
    server.listen(0, '127.0.0.1', () => res());
  });
  const port = (server.address() as AddressInfo).port;
  return {
    origin: `http://127.0.0.1:${port}`,
    hits,
    close: () => new Promise<void>((res, rej) => server.close((e) => (e ? rej(e) : res()))),
  };
}

async function startCustomAppServer(
  handler: RequestListener,
): Promise<{ origin: string; close(): Promise<void> }> {
  const server = createServer(handler);
  await new Promise<void>((res, rej) => {
    server.once('error', rej);
    server.listen(0, '127.0.0.1', () => res());
  });
  const port = (server.address() as AddressInfo).port;
  return {
    origin: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((res, rej) => server.close((e) => (e ? rej(e) : res()))),
  };
}

describe('RT-001: Chromium sandbox explicitly enabled (no --no-sandbox)', () => {
  it('source runner and baseline explicitly specify chromiumSandbox: true', async () => {
    const runnerSrc = await readFile(join(REPO_ROOT, 'src', 'runner.ts'), 'utf8');
    const baselineSrc = await readFile(
      join(REPO_ROOT, 'examples', 'plain-playwright-baseline.ts'),
      'utf8',
    );
    assert.ok(runnerSrc.includes('chromiumSandbox: true'));
    assert.ok(baselineSrc.includes('chromiumSandbox: true'));
    assert.equal(runnerSrc.includes('--no-sandbox'), false);
  });

  it('launched Chromium process with chromiumSandbox: true runs without --no-sandbox (Linux ps check)', { skip: process.platform !== 'linux' ? 'Uses POSIX ps; Windows process inspection is Phase B (T34)' : false }, async () => {
    const browser = await chromium.launch({ headless: true, chromiumSandbox: true });
    try {
      const psLines = execFileSync('ps', ['-eo', 'pid,args'], { encoding: 'utf8' })
        .split('\n')
        .filter((l) => /^\s*\d+\s+\S*(?:chrome-headless-shell|chromium|chrome)\b/.test(l) && !l.includes('--type='));
      assert.ok(psLines.length >= 1, 'Expected live Chromium process');
      assert.ok(
        psLines.every((l) => !l.includes('--no-sandbox')),
        `Found --no-sandbox in Chromium args: ${psLines.join(' | ')}`,
      );
    } finally {
      await browser.close();
    }
  });
});

describe('RT-002: Two-server loopback redirect & egress prevention (ZERO hits at prohibited sink)', () => {
  const redirectStatuses = [301, 302, 303, 307, 308] as const;

  for (const status of redirectStatuses) {
    it(`prevents HTTP ${status} cross-origin redirect with ZERO hits at prohibited sink`, async () => {
      const expected = await loadExpected();
      const sink = await startProhibitedSinkServer();
      const app = await startCustomAppServer((_req, res) => {
        res.writeHead(status, { location: `${sink.origin}/redirect-${status}` });
        res.end();
      });
      try {
        const report = await runRecovery({
          id: `rt002-redirect-${status}`,
          origin: app.origin,
          syntheticOnly: true,
          expected,
          adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
        });
        assertValidReportSchema(report);
        assert.equal(report.verdict, 'UNVERIFIED');
        assert.ok(report.findings.some((f) => f.code === 'NETWORK_POLICY'));
        assert.deepEqual(sink.hits, [], `Prohibited sink received requests on HTTP ${status}`);
      } finally {
        await app.close();
        await sink.close();
      }
    });
  }

  it('prevents multi-hop redirect chain (app/ -> app/hop2 -> sink) with ZERO hits at prohibited sink', async () => {
    const expected = await loadExpected();
    const sink = await startProhibitedSinkServer();
    const app = await startCustomAppServer((req, res) => {
      if (req.url === '/') {
        res.writeHead(302, { location: '/hop2' });
        res.end();
        return;
      }
      res.writeHead(307, { location: `${sink.origin}/chain-end` });
      res.end();
    });
    try {
      const report = await runRecovery({
        id: 'rt002-redirect-chain',
        origin: app.origin,
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'UNVERIFIED');
      assert.ok(report.findings.some((f) => f.code === 'NETWORK_POLICY'));
      assert.deepEqual(sink.hits, []);
    } finally {
      await app.close();
      await sink.close();
    }
  });

  it('prevents direct prohibited fetch and subresource redirects with ZERO hits at prohibited sink', async () => {
    const expected = await loadExpected();
    const sink = await startProhibitedSinkServer();
    const app = await startCustomAppServer((req, res) => {
      if (req.url === '/sub-redirect') {
        res.writeHead(302, { location: `${sink.origin}/subresource` });
        res.end();
        return;
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><body>
        <div id="status" data-ready="false">booting</div>
        <img src="/sub-redirect" alt="x" />
        <script>
          Promise.allSettled([
            fetch(${JSON.stringify(`${sink.origin}/direct-fetch`)}),
            fetch('/sub-redirect')
          ]).finally(() => {
            const el = document.getElementById('status');
            el.textContent = 'ready';
            el.setAttribute('data-ready', 'true');
          });
        </script>
      </body></html>`);
    });
    try {
      const report = await runRecovery({
        id: 'rt002-subresource-and-direct',
        origin: app.origin,
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'UNVERIFIED');
      assert.ok(report.findings.some((f) => f.code === 'NETWORK_POLICY'));
      assert.deepEqual(sink.hits, []);
    } finally {
      await app.close();
      await sink.close();
    }
  });

  it('prevents unexpected popup navigating to prohibited sink with ZERO hits at prohibited sink', async () => {
    const expected = await loadExpected();
    const sink = await startProhibitedSinkServer();
    const app = await startCustomAppServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><body>
        <div id="status" data-ready="true">ready</div>
        <script>window.open(${JSON.stringify(`${sink.origin}/popup`)}, '_blank');</script>
      </body></html>`);
    });
    try {
      const report = await runRecovery({
        id: 'rt002-popup-to-sink',
        origin: app.origin,
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'UNVERIFIED');
      assert.ok(report.findings.some((f) => f.code === 'NETWORK_POLICY'));
      assert.deepEqual(sink.hits, []);
    } finally {
      await app.close();
      await sink.close();
    }
  });

  it('preserves legitimate same-origin redirect (/ -> /app) and PASSes healthy recovery', async () => {
    const expected = await loadExpected();
    const healthyBase = await startFixtureServer('healthy');
    const appHtml = await fetch(healthyBase.origin).then((r) => r.text());
    await healthyBase.close();

    const app = await startCustomAppServer((req, res) => {
      if (req.url === '/') {
        res.writeHead(302, { location: '/app' });
        res.end();
        return;
      }
      if (req.url === '/app') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        res.end(appHtml);
        return;
      }
      res.writeHead(404);
      res.end('Not Found');
    });

    try {
      const report = await runRecovery({
        id: 'rt002-same-origin-redirect-ok',
        origin: app.origin,
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'PASS');
      assert.equal(report.cleanup, 'OK');
      assert.ok(report.stages.every((s) => s.status === 'PASS'));
    } finally {
      await app.close();
    }
  });
});
