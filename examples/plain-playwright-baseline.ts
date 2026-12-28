/**
 * Plain Playwright baseline for Phase A0 value comparison (01_RESEARCH_AND_DECISIONS.md).
 * Runs the same healthy export/import/reload recovery check WITHOUT the RoundTrip SDK,
 * so authoring complexity, LOC, and fault-catching coverage can be measured honestly.
 */
import { isDeepStrictEqual } from 'node:util';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser } from 'playwright';
import { startFixtureServer, type FixtureMode } from './fixture-app/server.js';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, '..', '..');
const EXPECTED_JSON_PATH = join(REPO_ROOT, 'fixtures', 'expected', 'expected.json');
const ATTACHMENT_BIN_PATH = join(REPO_ROOT, 'fixtures', 'expected', 'attachment.bin');

async function inspectDb(page: import('playwright').Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open('roundtrip_fixture_db', 1);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    try {
      const tx = db.transaction(['records', 'attachments', 'relations'], 'readonly');
      const all = (name: string) =>
        new Promise<unknown[]>((res, rej) => {
          const req = tx.objectStore(name).getAll();
          req.onsuccess = () => res(req.result);
          req.onerror = () => rej(req.error);
        });
      const [records, attachments, relations] = await Promise.all([
        all('records'),
        all('attachments'),
        all('relations'),
      ]);
      return {
        records,
        attachments: (attachments as Array<{ id: string; owner: unknown; bytes: Uint8Array }>).map((a) => ({
          id: a.id,
          owner: a.owner,
          bytes: Array.from(new Uint8Array(a.bytes)),
        })),
        relations,
      };
    } finally {
      db.close();
    }
  });
}

class BaselineMismatch extends Error { }
function requireMatch(condition: boolean, code: string): void {
  if (!condition) throw new BaselineMismatch(code);
}

async function main(): Promise<void> {
  const mode = process.argv[2] ?? 'healthy';
  if (process.argv.length > 3 || !['healthy','drop-record','corrupt-attachment'].includes(mode)) {
    throw new Error('Unsupported fixed example mode');
  }
  const expected = JSON.parse(await readFile(EXPECTED_JSON_PATH, 'utf8')) as {
    records: unknown[];
    attachments: Array<{ id: string; owner: unknown; size: number; sha256: string }>;
    relations: unknown[];
  };
  const server = await startFixtureServer(mode as FixtureMode);
  let tempDir: string | undefined;
  let browser: Browser | undefined;
  try {
    tempDir = await mkdtemp(join(tmpdir(), 'pw-baseline-'));
    const backupPath = join(tempDir, 'backup.bin');
    browser = await chromium.launch({ headless: true, chromiumSandbox: true });
    const srcCtx = await browser.newContext({ acceptDownloads: true, serviceWorkers: 'block' });
    const srcPage = await srcCtx.newPage();
    await srcPage.goto(server.origin);
    await srcPage.waitForSelector('#status[data-ready="true"]');

    // Seed
    await srcPage.fill('#nb-id', 'n-01');
    await srcPage.fill('#nb-title', 'Synthetic notebook');
    await srcPage.click('#add-notebook-btn');
    await srcPage.waitForFunction(() => document.getElementById('status')?.textContent === 'notebook-added');

    await srcPage.fill('#note-id', 'note-001');
    await srcPage.fill(
      '#note-fields-json',
      JSON.stringify({
        title: 'नमस्ते',
        text: 'cafe\u0301\n🧪',
        labels: ['a', 'b'],
        archived: false,
        count: 0,
        nullable: null,
        identifier: '00123',
      }),
    );
    await srcPage.click('#add-note-btn');
    await srcPage.waitForFunction(() => document.getElementById('status')?.textContent === 'note-added');

    await srcPage.fill('#att-id', 'att-01');
    await srcPage.fill('#att-owner-col', 'notes');
    await srcPage.fill('#att-owner-id', 'note-001');
    await srcPage.setInputFiles('#att-file', ATTACHMENT_BIN_PATH);
    await srcPage.click('#add-att-btn');
    await srcPage.waitForFunction(() => document.getElementById('status')?.textContent === 'attachment-added');

    await srcPage.fill(
      '#rel-json',
      JSON.stringify({
        from: { collection: 'notes', id: 'note-001' },
        kind: 'belongs-to',
        to: { collection: 'notebooks', id: 'n-01' },
      }),
    );
    await srcPage.click('#add-rel-btn');
    await srcPage.waitForFunction(() => document.getElementById('status')?.textContent === 'relation-added');

    // Export
    const dlPromise = srcPage.waitForEvent('download');
    await srcPage.click('#export-btn');
    const dl = await dlPromise;
    await dl.saveAs(backupPath);

    // Import into fresh context
    const dstCtx = await browser.newContext({ serviceWorkers: 'block' });
    const dstPage = await dstCtx.newPage();
    await dstPage.goto(server.origin);
    await dstPage.waitForSelector('#status[data-ready="true"]');
    await dstPage.setInputFiles('#import-file', backupPath);
    await dstPage.click('#import-btn');
    await dstPage.waitForFunction(() => document.getElementById('status')?.textContent === 'import-complete');

    // Reload and verify
    await dstPage.reload({ waitUntil: 'load' });
    await dstPage.waitForSelector('#status[data-ready="true"]');
    const afterReload = await inspectDb(dstPage);

    requireMatch(isDeepStrictEqual(afterReload.records, expected.records), 'RECORDS_DIFFER');
    requireMatch(isDeepStrictEqual(afterReload.relations, expected.relations), 'RELATIONS_DIFFER');
    requireMatch(afterReload.attachments.length === expected.attachments.length, 'ATTACHMENT_COUNT_DIFFERS');
    const att = afterReload.attachments[0]!;
    const attBytes = new Uint8Array(att.bytes);
    const sha = createHash('sha256').update(attBytes).digest('hex');
    requireMatch(attBytes.byteLength === expected.attachments[0]!.size, 'ATTACHMENT_SIZE_DIFFERS');
    requireMatch(sha === expected.attachments[0]!.sha256, 'ATTACHMENT_HASH_DIFFERS');

    await dstCtx.close();
    await srcCtx.close();
  } finally {
    try {
      await browser?.close();
    } finally {
      try {
        if (tempDir) await rm(tempDir, { recursive: true, force: true });
      } finally {
        await server.close();
      }
    }
  }
  process.stdout.write('PLAIN_PLAYWRIGHT_BASELINE: PASS\n');
}

main().catch((err: unknown) => {
  if (err instanceof BaselineMismatch) {
    console.error(`PLAIN_PLAYWRIGHT_BASELINE: FAIL ${err.message}`);
    process.exitCode = 1;
  } else {
    console.error('PLAIN_PLAYWRIGHT_BASELINE: UNVERIFIED');
    process.exitCode = 2;
  }
});
