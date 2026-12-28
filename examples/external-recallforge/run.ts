/**
 * Optional independent app integration (T33) for an exact, externally acquired
 * RecallForge static distribution. No production navigation; no runtime fetch.
 */
import { createHash } from 'node:crypto';
import { lstat, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertValidReportSchema, runRecovery, verdictToExitCode, type Expected } from '../../src/index.js';
import { createRecallForgeAdapter } from './adapter.js';

const PINNED_HTML_SHA256 = 'e7489e38b674a1b131c6d7b48e0860ba53b02a537fbf43a3124073f3d8116eb4';
const PINNED_HTML_BYTES = 5_120_336;
const HERE = fileURLToPath(new URL('../../../examples/external-recallforge/', import.meta.url));

async function main(): Promise<void> {
  if (process.argv.length !== 3 || !process.argv[2]) throw new Error('Explicit path to pinned RecallForge HTML is required');
  const path = resolve(process.argv[2]);
  const stat = await lstat(path);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== PINNED_HTML_BYTES) throw new Error('Wrong pinned static app file');
  const html = await readFile(path);
  if (html.length !== PINNED_HTML_BYTES || createHash('sha256').update(html).digest('hex') !== PINNED_HTML_SHA256) {
    throw new Error('Pinned RecallForge distribution hash mismatch');
  }
  const expected = JSON.parse(await readFile(resolve(HERE, 'fixtures/expected.json'), 'utf8')) as Expected;
  const server = createServer((req, res) => {
    if (req.method !== 'GET' || req.url !== '/') { res.writeHead(404).end(); return; }
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'content-length': html.length,
    });
    res.end(html);
  });
  await new Promise<void>((done, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', done);
  });
  try {
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const report = await runRecovery({
      id: 'recallforge-sources-t33',
      origin, syntheticOnly: true, expected,
      adapter: createRecallForgeAdapter(resolve(HERE, 'fixtures/seed.json')),
    });
    assertValidReportSchema(report);
    console.log(JSON.stringify(report));
    process.exitCode = verdictToExitCode(report.verdict);
  } finally {
    await new Promise<void>((done) => { server.close(() => done()); server.closeAllConnections(); });
  }
}
main().catch(() => {
  // No raw file paths, payloads or upstream error text.
  console.error('RecallForge external integration could not run; UNVERIFIED.');
  process.exitCode = 2;
});
