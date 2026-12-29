import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  assertValidReportSchema,
  runRecovery,
  sha256Bytes,
  type Expected,
  type Observation,
} from '../../src/index.js';
import { runRecoveryInternal } from '../../src/runner.js';
import { createFixtureAdapter } from '../../examples/fixture-app/adapter.js';
import { startFixtureServer } from '../../examples/fixture-app/server.js';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, '..', '..', '..');
const EXPECTED_JSON_PATH = join(REPO_ROOT, 'fixtures', 'expected', 'expected.json');
const ATTACHMENT_BIN_PATH = join(REPO_ROOT, 'fixtures', 'expected', 'attachment.bin');

async function loadExpected(): Promise<Expected> {
  return JSON.parse(await readFile(EXPECTED_JSON_PATH, 'utf8')) as Expected;
}

describe('Phase A browser integration matrix (real Chromium, zero browser mocks)', () => {
  it('T01: healthy app, genuine export/import, target reload -> PASS with all stages PASS', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('healthy');
    try {
      const report = await runRecovery({
        id: 't01-healthy',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'PASS');
      assert.equal(report.cleanup, 'OK');
      assert.equal(report.findingCount, 0);
      assert.ok(report.stages.every((s) => s.status === 'PASS'));
      // Report redaction check against fixture sentinel values
      const serialized = JSON.stringify(report);
      assert.equal(serialized.includes('Synthetic notebook'), false);
      assert.equal(serialized.includes('note-001'), false);
      assert.equal(serialized.includes('नमस्ते'), false);
    } finally {
      await server.close();
    }
  });

  it('T02: import drops a record -> FAIL MISSING_RECORD', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('drop-record');
    try {
      const report = await runRecovery({
        id: 't02-drop-record',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'FAIL');
      assert.equal(report.stages.find((s) => s.name === 'target-after')?.status, 'FAIL');
      assert.equal(report.stages.find((s) => s.name === 'target-reload')?.status, 'FAIL');
      assert.equal(report.stages.find((s) => s.name === 'source-after')?.status, 'PASS');
      assert.ok(report.findings.some((f) => f.stage === 'target-after' && f.code === 'MISSING_RECORD'));
    } finally {
      await server.close();
    }
  });

  it('T03: attachment bytes altered, same length -> FAIL ATTACHMENT_MISMATCH', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('corrupt-attachment');
    try {
      const report = await runRecovery({
        id: 't03-corrupt-attachment',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'FAIL');
      assert.ok(report.findings.some((f) => f.stage === 'target-after' && f.code === 'ATTACHMENT_MISMATCH'));
      assert.ok(report.findings.some((f) => f.stage === 'target-reload' && f.code === 'ATTACHMENT_MISMATCH'));
    } finally {
      await server.close();
    }
  });

  it('T04: source seed missing a record -> FAIL before export (export NOT_RUN)', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('healthy');
    try {
      const report = await runRecovery({
        id: 't04-source-missing',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({
          attachmentFilePath: ATTACHMENT_BIN_PATH,
          skipNoteOnSeed: true,
        }),
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'FAIL');
      assert.equal(report.stages.find((s) => s.name === 'source-before')?.status, 'FAIL');
      assert.equal(report.stages.find((s) => s.name === 'export')?.status, 'NOT_RUN');
      assert.ok(report.findings.some((f) => f.stage === 'source-before' && f.code === 'MISSING_RECORD'));
    } finally {
      await server.close();
    }
  });

  it('T05: target pre-populated -> FAIL TARGET_NOT_PRISTINE; import NOT_RUN', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('prepopulate-target');
    let importCalled = false;
    try {
      const base = createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH });
      const report = await runRecovery({
        id: 't05-target-prepopulated',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: {
          ...base,
          async importBackup(page, path) {
            importCalled = true;
            return base.importBackup(page, path);
          },
        },
      });
      assertValidReportSchema(report);
      assert.equal(importCalled, false);
      assert.equal(report.verdict, 'FAIL');
      assert.equal(report.stages.find((s) => s.name === 'target-pristine')?.status, 'FAIL');
      assert.equal(report.stages.find((s) => s.name === 'import')?.status, 'NOT_RUN');
      assert.ok(report.findings.some((f) => f.stage === 'target-pristine' && f.code === 'TARGET_NOT_PRISTINE'));
    } finally {
      await server.close();
    }
  });

  it('real populated target retains confirmed FAIL even if its independent inspector is unavailable', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('prepopulate-target');
    const base = createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH });
    let targetRejected = false;
    let targetInspectCalls = 0;
    let importCalled = false;
    try {
      const report = await runRecovery({
        id: 'populated-target-inspector-unavailable',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: {
          ...base,
          async assertPristine(page) {
            const result = await base.assertPristine(page);
            if (!result) targetRejected = true;
            return result;
          },
          async inspect(page) {
            if (targetRejected) {
              targetInspectCalls++;
              throw new Error('controlled inspector unavailable');
            }
            return base.inspect(page);
          },
          async importBackup(page, path) {
            importCalled = true;
            return base.importBackup(page, path);
          },
        },
      });
      assertValidReportSchema(report);
      assert.equal(targetRejected, true);
      assert.equal(report.verdict, 'FAIL');
      assert.deepEqual(report.findings, [{ stage: 'target-pristine', code: 'TARGET_NOT_PRISTINE', ordinal: 1 }]);
      assert.equal(report.stages.find(s => s.name === 'import')?.status, 'NOT_RUN');
      assert.equal(targetInspectCalls, 0);
      assert.equal(importCalled, false);
    } finally {
      await server.close();
    }
  });

  it('T06 (browser E2E): inspector returns invalid/missing arrays -> UNVERIFIED INVALID_OBSERVATION', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('healthy');
    try {
      const base = createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH });
      let seedCompleted = false;
      const report = await runRecovery({
        id: 't06-invalid-obs',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: {
          ...base,
          async seed(page) {
            await base.seed(page);
            seedCompleted = true;
          },
          async inspect(page) {
            // This original test targets source-before, not pre-seed
            // source-pristine observation, which remains a valid control.
            if (!seedCompleted) return base.inspect(page);
            return { records: [] } as unknown as Observation;
          },
        },
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'UNVERIFIED');
      assert.equal(report.stages.find((s) => s.name === 'source-before')?.status, 'UNVERIFIED');
      assert.equal(report.stages.find((s) => s.name === 'export')?.status, 'NOT_RUN');
      assert.ok(report.findings.some((f) => f.stage === 'source-before' && f.code === 'INVALID_OBSERVATION'));
    } finally {
      await server.close();
    }
  });

  it('T12 (browser E2E): empty 0-byte attachment survives real export/import/reload when expected', async () => {
    const expected = await loadExpected();
    expected.attachments[0]!.size = 0;
    expected.attachments[0]!.sha256 = sha256Bytes(new Uint8Array(0));
    const server = await startFixtureServer('healthy');
    try {
      const report = await runRecovery({
        id: 't12-empty-attachment',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({
          attachmentFilePath: ATTACHMENT_BIN_PATH,
          emptyAttachmentOnSeed: true,
        }),
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'PASS');
    } finally {
      await server.close();
    }
  });

  it('T13: source mutated during export -> FAIL in source-after', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('mutate-source-on-export');
    try {
      const report = await runRecovery({
        id: 't13-source-mutated',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'FAIL');
      assert.equal(report.stages.find((s) => s.name === 'source-before')?.status, 'PASS');
      assert.equal(report.stages.find((s) => s.name === 'source-after')?.status, 'FAIL');
      assert.ok(report.findings.some((f) => f.stage === 'source-after' && f.code === 'FIELD_MISMATCH'));
    } finally {
      await server.close();
    }
  });

  it('T14: target loses data after reload -> target-after PASS, target-reload FAIL', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('lose-on-reload');
    try {
      const report = await runRecovery({
        id: 't14-lose-on-reload',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'FAIL');
      assert.equal(report.stages.find((s) => s.name === 'target-after')?.status, 'PASS');
      assert.equal(report.stages.find((s) => s.name === 'target-reload')?.status, 'FAIL');
      assert.ok(report.findings.some((f) => f.stage === 'target-reload' && f.code === 'MISSING_RECORD'));
    } finally {
      await server.close();
    }
  });

  it('T18a: fixture attempts external HTTP fetch -> blocked, UNVERIFIED NETWORK_POLICY', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('external-fetch');
    try {
      const report = await runRecovery({
        id: 't18-external-fetch',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'UNVERIFIED');
      assert.ok(report.findings.some((f) => f.code === 'NETWORK_POLICY'));
    } finally {
      await server.close();
    }
  });

  it('T18b: server returns external redirect -> blocked, UNVERIFIED NETWORK_POLICY', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('external-redirect');
    try {
      const report = await runRecovery({
        id: 't18-external-redirect',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'UNVERIFIED');
      assert.ok(report.findings.some((f) => f.code === 'NETWORK_POLICY'));
    } finally {
      await server.close();
    }
  });

  it('T19a: empty download -> UNVERIFIED EXPORT_FAILED', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('empty-download');
    try {
      const report = await runRecovery({
        id: 't19-empty-download',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'UNVERIFIED');
      assert.equal(report.stages.find((s) => s.name === 'export')?.status, 'UNVERIFIED');
      assert.ok(report.findings.some((f) => f.stage === 'export' && f.code === 'EXPORT_FAILED'));
    } finally {
      await server.close();
    }
  });

  it('T19a supplementary: genuine canceled download -> UNVERIFIED before target setup', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('failed-download');
    try {
      const base = createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH });
      let observedFailedDownload = false;
      let importAttempted = false;
      const report = await runRecovery({
        id: 't19-failed-download',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: {
          ...base,
          async exportBackup(page) {
            const download = await base.exportBackup(page);
            await download.cancel();
            observedFailedDownload = (await download.failure()) !== null;
            return download;
          },
          async importBackup() {
            importAttempted = true;
            throw new Error('Unexpected import after failed download');
          },
        },
      });
      assertValidReportSchema(report);
      assert.equal(observedFailedDownload, true, 'Must observe a genuine failed browser download');
      assert.equal(report.verdict, 'UNVERIFIED');
      assert.equal(report.stages.find((s) => s.name === 'export')?.status, 'UNVERIFIED');
      assert.ok(report.findings.some((f) => f.stage === 'export' && f.code === 'EXPORT_FAILED'));
      assert.equal(report.stages.find((s) => s.name === 'target-pristine')?.status, 'NOT_RUN');
      assert.equal(report.stages.find((s) => s.name === 'import')?.status, 'NOT_RUN');
      assert.equal(importAttempted, false);
    } finally {
      await server.close();
    }
  });

  it('T19b: import throws -> UNVERIFIED IMPORT_FAILED', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('healthy');
    try {
      const base = createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH });
      const report = await runRecovery({
        id: 't19-import-throws',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: {
          ...base,
          async importBackup() {
            throw new Error('Synthetic import crash');
          },
        },
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'UNVERIFIED');
      assert.equal(report.stages.find((s) => s.name === 'import')?.status, 'UNVERIFIED');
      assert.ok(report.findings.some((f) => f.stage === 'import' && f.code === 'IMPORT_FAILED'));
      // Verify exception message is NOT leaked in report
      assert.equal(JSON.stringify(report).includes('Synthetic import crash'), false);
    } finally {
      await server.close();
    }
  });

  it('T20 (browser E2E): oversized 11 MiB download exceeds 10 MiB cap -> UNVERIFIED EXPORT_FAILED', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('oversized-download');
    try {
      const report = await runRecovery({
        id: 't20-oversized-download',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'UNVERIFIED');
      assert.ok(report.findings.some((f) => f.stage === 'export' && f.code === 'EXPORT_FAILED'));
    } finally {
      await server.close();
    }
  });

  it('T24: hostile suggested filename traversal (../../../etc/passwd) saved only to fixed backup.bin', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('hostile-filename');
    let observedImportPath = '';
    try {
      const base = createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH });
      const report = await runRecovery({
        id: 't24-hostile-filename',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: {
          ...base,
          async importBackup(page, absolutePath) {
            observedImportPath = absolutePath;
            return base.importBackup(page, absolutePath);
          },
        },
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'PASS');
      assert.equal(basename(observedImportPath), 'backup.bin');
      assert.equal(observedImportPath.includes('passwd'), false);
    } finally {
      await server.close();
    }
  });

  it('T25: backup artifact modified after import -> FAIL ARTIFACT_CHANGED', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('healthy');
    try {
      const report = await runRecoveryInternal(
        {
          id: 't25-artifact-changed',
          origin: server.origin,
          syntheticOnly: true,
          expected,
          adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
        },
        {
          async afterImportHook(artifactPath) {
            const orig = await readFile(artifactPath);
            const tampered = new Uint8Array(orig);
            tampered[0] = (tampered[0] ?? 0) ^ 0xff;
            await writeFile(artifactPath, tampered);
          },
        },
      );
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'FAIL');
      assert.equal(report.stages.find((s) => s.name === 'artifact-integrity')?.status, 'FAIL');
      assert.ok(report.findings.some((f) => f.stage === 'artifact-integrity' && f.code === 'ARTIFACT_CHANGED'));
    } finally {
      await server.close();
    }
  });

  it('T26a: WebSocket attempt blocked by routeWebSocket -> UNVERIFIED NETWORK_POLICY', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('websocket-attempt');
    try {
      const report = await runRecovery({
        id: 't26-websocket',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'UNVERIFIED');
      assert.ok(report.findings.some((f) => f.code === 'NETWORK_POLICY'));
    } finally {
      await server.close();
    }
  });

  it('T26b: unexpected popup page closed and flagged -> UNVERIFIED NETWORK_POLICY', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('unexpected-popup');
    try {
      const report = await runRecovery({
        id: 't26-popup',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'UNVERIFIED');
      assert.ok(report.findings.some((f) => f.code === 'NETWORK_POLICY'));
    } finally {
      await server.close();
    }
  });

  it('T26c: service worker registration disabled (serviceWorkers: block) prevents /sw.js fetch', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('service-worker-register');
    try {
      const report = await runRecovery({
        id: 't26-service-worker-blocked',
        origin: server.origin,
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'PASS');
      assert.equal(server.swRequests, 0);
    } finally {
      await server.close();
    }
  });
});
