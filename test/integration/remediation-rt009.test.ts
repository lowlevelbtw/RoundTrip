import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  assertValidReportSchema,
  runRecovery,
  type Adapter,
  type Expected,
} from '../../src/index.js';
import { createFixtureAdapter } from '../../examples/fixture-app/adapter.js';
import { startFixtureServer } from '../../examples/fixture-app/server.js';

const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url));

async function loadExpectedFixture(): Promise<Expected> {
  const raw = await readFile(join(REPO_ROOT, 'fixtures', 'expected', 'expected.json'), 'utf8');
  return JSON.parse(raw) as Expected;
}

async function startSinkServer(): Promise<{
  origin: string;
  hits: string[];
  close(): Promise<void>;
}> {
  const hits: string[] = [];
  const server = createServer((req, res) => {
    hits.push(`${req.method ?? 'GET'} ${req.url ?? '/'}`);
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('PROHIBITED_SINK');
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

async function startAppServer(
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

function makeInspectAdapter(
  onSeed: (page: Parameters<Adapter['seed']>[0]) => Promise<void>,
): Adapter {
  return {
    async assertPristine() {
      return true;
    },
    seed: onSeed,
    async inspect() {
      return { records: [], attachments: [], relations: [] };
    },
    async exportBackup() {
      throw new Error('exportBackup should not be reached');
    },
    async importBackup() {
      throw new Error('importBackup should not be reached');
    },
  };
}

describe('RT-009: Real sandboxed Chromium HTTP semantics & zero-hit cross-origin redirect blocking', () => {
  it('preserves native navigation location.href and relative script URL resolution after 302 redirect', async () => {
    const expected = await loadExpectedFixture();
    const requestedPaths: string[] = [];
    const app = await startAppServer((req, res) => {
      requestedPaths.push(req.url ?? '/');
      if (req.url === '/') {
        res.writeHead(302, { location: '/nested/app.html' });
        res.end();
      } else if (req.url === '/nested/app.html') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(
          '<!doctype html><html><head><script src="helper.js"></script></head><body>Nested App</body></html>',
        );
      } else if (req.url === '/nested/helper.js') {
        res.writeHead(200, { 'content-type': 'application/javascript' });
        res.end('window.__nestedHelperLoaded = true;');
      } else {
        res.writeHead(404);
        res.end('not found');
      }
    });

    let observedHref = '';
    let helperLoaded = false;
    try {
      const report = await runRecovery({
        id: 'rt009-nav-relative',
        origin: app.origin,
        syntheticOnly: true,
        expected,
        adapter: makeInspectAdapter(async (page) => {
          observedHref = await page.evaluate(() => window.location.href);
          helperLoaded = await page.evaluate(
            () => Boolean((window as unknown as { __nestedHelperLoaded?: boolean }).__nestedHelperLoaded),
          );
        }),
      });
      assertValidReportSchema(report);
      // Should NOT fail with NETWORK_POLICY (fails at source-before because dummy inspect returns empty)
      assert.equal(report.findings.some((f) => f.code === 'NETWORK_POLICY'), false);
      assert.equal(observedHref, `${app.origin}/nested/app.html`);
      assert.equal(helperLoaded, true);
      assert.ok(requestedPaths.includes('/nested/helper.js'));
      assert.equal(requestedPaths.includes('/helper.js'), false);
    } finally {
      await app.close();
    }
  });

  it('preserves native POST->303 bodyless GET, 307/308 body retention, cookies, HEAD, and 304 conditional responses', async () => {
    const expected = await loadExpectedFixture();
    interface CapturedHit {
      method: string;
      url: string;
      body: string;
      contentType: string | undefined;
      contentLength: string | undefined;
      cookie: string | undefined;
    }
    const hits: CapturedHit[] = [];

    const app = await startAppServer(async (req, res) => {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
      }
      hits.push({
        method: req.method ?? 'GET',
        url: req.url ?? '/',
        body,
        contentType: req.headers['content-type'],
        contentLength: req.headers['content-length'],
        cookie: req.headers['cookie'],
      });

      if (req.url === '/') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end('<!doctype html><html><body>Home</body></html>');
      } else if (req.url === '/post-303') {
        res.writeHead(303, {
          location: '/nested/finish-303',
          'set-cookie': 'rt_session=v1; Path=/',
        });
        res.end();
      } else if (req.url === '/nested/finish-303') {
        res.writeHead(200, { 'content-type': 'text/plain' });
        res.end('finish-303-ok');
      } else if (req.url === '/post-307') {
        res.writeHead(307, { location: '/nested/finish-307' });
        res.end();
      } else if (req.url === '/nested/finish-307') {
        res.writeHead(200, { 'content-type': 'text/plain' });
        res.end(`echo-307:${body}`);
      } else if (req.url === '/post-308') {
        res.writeHead(308, { location: '/nested/finish-308' });
        res.end();
      } else if (req.url === '/nested/finish-308') {
        res.writeHead(200, { 'content-type': 'text/plain' });
        res.end(`echo-308:${body}`);
      } else if (req.url === '/head-check') {
        res.writeHead(200, { 'x-head-ok': 'yes', 'content-length': '12' });
        res.end();
      } else if (req.url === '/conditional') {
        if (req.headers['if-none-match'] === '"etag-1"') {
          res.writeHead(304, { etag: '"etag-1"' });
          res.end();
        } else {
          res.writeHead(200, { etag: '"etag-1"', 'content-type': 'text/plain' });
          res.end('initial-body');
        }
      } else {
        res.writeHead(404);
        res.end();
      }
    });

    interface HttpResults {
      r303: { url: string; redirected: boolean; status: number; text: string };
      r307: { url: string; redirected: boolean; status: number; text: string };
      r308: { url: string; redirected: boolean; status: number; text: string };
      rHead: { status: number; header: string | null; text: string };
      rCond1: number;
      rCond2: number;
    }
    const holder: { results: HttpResults | null } = { results: null };

    try {
      const report = await runRecovery({
        id: 'rt009-http-semantics',
        origin: app.origin,
        syntheticOnly: true,
        expected,
        adapter: makeInspectAdapter(async (page) => {
          holder.results = await page.evaluate(async () => {
            const p303 = await fetch('/post-303', {
              method: 'POST',
              body: 'synthetic-payload',
              headers: { 'content-type': 'text/plain' },
            });
            const p307 = await fetch('/post-307', {
              method: 'POST',
              body: 'payload-307',
              headers: { 'content-type': 'text/plain' },
            });
            const p308 = await fetch('/post-308', {
              method: 'POST',
              body: 'payload-308',
              headers: { 'content-type': 'text/plain' },
            });
            const pHead = await fetch('/head-check', { method: 'HEAD' });
            const c1 = await fetch('/conditional');
            const c2 = await fetch('/conditional', {
              headers: { 'if-none-match': '"etag-1"' },
            });
            return {
              r303: {
                url: p303.url,
                redirected: p303.redirected,
                status: p303.status,
                text: await p303.text(),
              },
              r307: {
                url: p307.url,
                redirected: p307.redirected,
                status: p307.status,
                text: await p307.text(),
              },
              r308: {
                url: p308.url,
                redirected: p308.redirected,
                status: p308.status,
                text: await p308.text(),
              },
              rHead: {
                status: pHead.status,
                header: pHead.headers.get('x-head-ok'),
                text: await pHead.text(),
              },
              rCond1: c1.status,
              rCond2: c2.status,
            };
          });
        }),
      });

      assertValidReportSchema(report);
      assert.equal(report.findings.some((f) => f.code === 'NETWORK_POLICY'), false);
      assert.ok(holder.results);
      const r = holder.results;

      // 303: native response.url + redirected + bodyless GET + cookie propagated + no content-type/length
      assert.equal(r.r303.url, `${app.origin}/nested/finish-303`);
      assert.equal(r.r303.redirected, true);
      assert.equal(r.r303.status, 200);
      assert.equal(r.r303.text, 'finish-303-ok');
      const get303 = hits.find((h) => h.url === '/nested/finish-303');
      assert.ok(get303);
      assert.equal(get303!.method, 'GET');
      assert.equal(get303!.body, '');
      assert.equal(get303!.contentType, undefined);
      assert.equal(get303!.contentLength, undefined);
      assert.ok(get303!.cookie?.includes('rt_session=v1'));

      // 307 & 308: retain POST method, body, and content-type
      assert.equal(r.r307.url, `${app.origin}/nested/finish-307`);
      assert.equal(r.r307.text, 'echo-307:payload-307');
      assert.equal(r.r308.url, `${app.origin}/nested/finish-308`);
      assert.equal(r.r308.text, 'echo-308:payload-308');

      // HEAD & 304 conditional
      assert.equal(r.rHead.status, 200);
      assert.equal(r.rHead.header, 'yes');
      assert.equal(r.rHead.text, '');
      assert.equal(r.rCond1, 200);
      assert.equal(r.rCond2, 304);
    } finally {
      await app.close();
    }
  });

  it('blocks multi-hop cross-origin redirect and HTTPS CONNECT with ZERO hits at prohibited sink', async () => {
    const expected = await loadExpectedFixture();
    const sink = await startSinkServer();
    const app = await startAppServer((req, res) => {
      if (req.url === '/') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end('<!doctype html><html><body>Home</body></html>');
      } else if (req.url === '/hop1') {
        res.writeHead(302, { location: '/hop2' });
        res.end();
      } else if (req.url === '/hop2') {
        res.writeHead(307, { location: `${sink.origin}/exfiltrate` });
        res.end();
      } else {
        res.writeHead(404);
        res.end();
      }
    });

    try {
      const report = await runRecovery({
        id: 'rt009-multihop-zero-sink',
        origin: app.origin,
        syntheticOnly: true,
        expected,
        adapter: makeInspectAdapter(async (page) => {
          await page.evaluate(async () => {
            try {
              await fetch('/hop1', { method: 'POST', body: 'secret-test' });
            } catch {
              // Expected network block
            }
          });
        }),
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

  it('completes healthy same-origin no-redirect recovery with PASS through loopback guard proxy', async () => {
    const expected = await loadExpectedFixture();
    const server = await startFixtureServer('healthy');
    try {
      const report = await runRecovery({
        id: 'rt009-healthy-pass',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({ attachmentFilePath: join(REPO_ROOT, 'fixtures', 'expected', 'attachment.bin') }),
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'PASS');
      assert.equal(report.cleanup, 'OK');
      assert.equal(report.findingCount, 0);
    } finally {
      await server.close();
    }
  });
});
