import assert from 'node:assert/strict';
import { access, chmod, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { Browser } from 'playwright';
import { createOwnedWorkspace } from '../../src/artifacts.js';
import { assertValidReportSchema, type Expected } from '../../src/index.js';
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

describe('RT-006: Delayed resource acquisition tracking and late disposal', () => {
  it('disposes late-created browser when launch resolves after stage timeout and reports UNCERTAIN if unresolved at grace', async () => {
    const expected = await loadExpected();
    let lateBrowserClosed = false;
    let resolveLateBrowser: ((b: Browser) => void) | null = null;

    const fakeBrowser = {
      version: () => 'fake-late',
      async close() {
        lateBrowserClosed = true;
      },
    } as unknown as Browser;

    const reportPromise = runRecoveryInternal(
      {
        id: 'rt006-late-browser',
        origin: 'http://127.0.0.1:4173',
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
      },
      {
        stageTimeoutMs: 120,
        caseWatchdogMs: 5_000,
        cleanupGraceMs: 120,
        launchBrowser: () =>
          new Promise<Browser>((res) => {
            resolveLateBrowser = res;
          }),
      },
    );

    const report = await reportPromise;
    assertValidReportSchema(report);
    assert.equal(report.verdict, 'UNVERIFIED');
    // Acquisition was still pending when cleanup finished -> MUST report cleanup UNCERTAIN
    assert.equal(report.cleanup, 'UNCERTAIN');
    assert.ok(report.findings.some((f) => f.stage === 'source-pristine' && f.code === 'TIMEOUT'));
    assert.ok(report.findings.some((f) => f.stage === 'cleanup' && f.code === 'CLEANUP_FAILED'));

    // Now resolve the delayed browser AFTER finalize -> late disposal handler MUST close it!
    resolveLateBrowser!(fakeBrowser);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(lateBrowserClosed, true);
  });

  it('disposes late-created workspace when workspace creation resolves after timeout', async () => {
    const expected = await loadExpected();
    let createdDir = '';
    let triggerCreate: (() => void) | null = null;

    const report = await runRecoveryInternal(
      {
        id: 'rt006-late-workspace',
        origin: 'http://127.0.0.1:4173',
        syntheticOnly: true,
        expected,
        adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
      },
      {
        stageTimeoutMs: 100,
        caseWatchdogMs: 5_000,
        cleanupGraceMs: 100,
        createWorkspace: () =>
          new Promise((res, rej) => {
            triggerCreate = () => {
              createOwnedWorkspace()
                .then((ws) => {
                  createdDir = ws.dir;
                  res(ws);
                })
                .catch(rej);
            };
          }),
      },
    );

    assertValidReportSchema(report);
    assert.equal(report.cleanup, 'UNCERTAIN');
    triggerCreate!();
    await new Promise((r) => setTimeout(r, 80));
    assert.ok(createdDir.length > 0);
    await assert.rejects(() => access(createdDir));
  });
});

describe('RT-007: Artifact verification error classification', () => {
  it('classifies actual byte modification as FAIL / ARTIFACT_CHANGED', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('healthy');
    try {
      const report = await runRecoveryInternal(
        {
          id: 'rt007-byte-change',
          origin: server.origin,
          syntheticOnly: true,
          expected,
          adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
        },
        {
          async beforeArtifactVerifyHook(artifactPath) {
            const orig = await readFile(artifactPath);
            const copy = new Uint8Array(orig);
            copy[0] = (copy[0] ?? 0) ^ 0x01;
            await writeFile(artifactPath, copy);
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

  it('classifies confirmed artifact removal (ENOENT) as FAIL / ARTIFACT_CHANGED', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('healthy');
    try {
      const report = await runRecoveryInternal(
        {
          id: 'rt007-missing',
          origin: server.origin,
          syntheticOnly: true,
          expected,
          adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
        },
        {
          async beforeArtifactVerifyHook(artifactPath) {
            await unlink(artifactPath);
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

  it('classifies unreadable artifact (EACCES) as UNVERIFIED / INTERNAL_ERROR, not ARTIFACT_CHANGED (POSIX chmod check)', { skip: process.platform !== 'linux' ? 'Uses POSIX chmod 0o000; Windows ACL testing is Phase B (T34)' : false }, async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('healthy');
    let lockedPath = '';
    try {
      const report = await runRecoveryInternal(
        {
          id: 'rt007-unreadable',
          origin: server.origin,
          syntheticOnly: true,
          expected,
          adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
        },
        {
          async beforeArtifactVerifyHook(artifactPath) {
            lockedPath = artifactPath;
            await chmod(artifactPath, 0o000);
          },
        },
      );
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'UNVERIFIED');
      assert.equal(report.stages.find((s) => s.name === 'artifact-integrity')?.status, 'UNVERIFIED');
      assert.ok(report.findings.some((f) => f.stage === 'artifact-integrity' && f.code === 'INTERNAL_ERROR'));
      assert.equal(
        report.findings.some((f) => f.code === 'ARTIFACT_CHANGED'),
        false,
      );
    } finally {
      if (lockedPath) {
        await chmod(lockedPath, 0o600).catch(() => {});
      }
      await server.close();
    }
  });

  it('classifies artifact-integrity timeout as UNVERIFIED / TIMEOUT (and preserves prior FAIL precedence)', async () => {
    const expected = await loadExpected();
    // Case A: healthy app + timeout in artifact-integrity -> UNVERIFIED / TIMEOUT
    const s1 = await startFixtureServer('healthy');
    try {
      const rep1 = await runRecoveryInternal(
        {
          id: 'rt007-timeout-only',
          origin: s1.origin,
          syntheticOnly: true,
          expected,
          adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
        },
        {
          stageTimeoutMs: 2_000,
          async beforeArtifactVerifyHook() {
            await new Promise((r) => setTimeout(r, 2_300));
          },
        },
      );
      assertValidReportSchema(rep1);
      assert.equal(rep1.verdict, 'UNVERIFIED');
      assert.equal(rep1.stages.find((s) => s.name === 'artifact-integrity')?.status, 'UNVERIFIED');
      assert.ok(rep1.findings.some((f) => f.stage === 'artifact-integrity' && f.code === 'TIMEOUT'));
    } finally {
      await s1.close();
    }

    // Case B: drop-record (prior confirmed FAIL) + timeout in artifact-integrity -> overall FAIL!
    const s2 = await startFixtureServer('drop-record');
    try {
      const rep2 = await runRecoveryInternal(
        {
          id: 'rt007-fail-then-timeout',
          origin: s2.origin,
          syntheticOnly: true,
          expected,
          adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
        },
        {
          stageTimeoutMs: 2_000,
          async beforeArtifactVerifyHook() {
            await new Promise((r) => setTimeout(r, 2_300));
          },
        },
      );
      assertValidReportSchema(rep2);
      assert.equal(rep2.verdict, 'FAIL');
      assert.equal(rep2.stages.find((s) => s.name === 'artifact-integrity')?.status, 'UNVERIFIED');
      assert.ok(rep2.findings.some((f) => f.stage === 'artifact-integrity' && f.code === 'TIMEOUT'));
      assert.ok(rep2.findings.some((f) => f.stage === 'target-after' && f.code === 'MISSING_RECORD'));
    } finally {
      await s2.close();
    }
  });
});

describe('RT-008: Absolute per-stage deadlines and late network-policy reconciliation', () => {
  it('enforces shared absolute deadline across multiple awaited ops in one stage (target-pristine)', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('healthy');
    try {
      const base = createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH });
      let callCount = 0;
      const report = await runRecoveryInternal(
        {
          id: 'rt008-accumulated-stage',
          origin: server.origin,
          syntheticOnly: true,
          expected,
          adapter: {
            ...base,
            async assertPristine(page) {
              callCount += 1;
              // On target-pristine (2nd call), sleep 600ms; then inspect sleeps 600ms -> 1200ms > 1000ms stage cap
              if (callCount === 2) {
                await new Promise((r) => setTimeout(r, 600));
              }
              return base.assertPristine(page);
            },
            async inspect(page) {
              if (callCount === 2) {
                await new Promise((r) => setTimeout(r, 600));
              }
              return base.inspect(page);
            },
          },
        },
        {
          stageTimeoutMs: 1_000,
          sourcePristineTimeoutMs: 5_000, // Startup only; target-pristine retains 1s.
          caseWatchdogMs: 15_000,
        },
      );
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'UNVERIFIED');
      assert.equal(callCount, 2, 'The target-pristine operation must actually start');
      assert.equal(report.stages.find((s) => s.name === 'target-pristine')?.status, 'UNVERIFIED');
      assert.equal(report.stages.find((s) => s.name === 'import')?.status, 'NOT_RUN');
      assert.ok(report.findings.some((f) => f.stage === 'target-pristine' && f.code === 'TIMEOUT'));
    } finally {
      await server.close();
    }
  });

  it('reconciles late-arriving network-policy event before producing final report', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('healthy');
    try {
      const report = await runRecoveryInternal(
        {
          id: 'rt008-late-policy',
          origin: server.origin,
          syntheticOnly: true,
          expected,
          adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
        },
        {
          async afterSourceAfterHook(triggerViolation) {
            triggerViolation();
          },
        },
      );
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'UNVERIFIED');
      assert.ok(report.findings.some((f) => f.code === 'NETWORK_POLICY'));
    } finally {
      await server.close();
    }
  });
});
