import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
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

describe('T21 & T22: timeout stops subsequent stages and cleanup failure preserves verdict precedence', () => {
  it('T21: stage timeout aborts without calling next stage and reports UNVERIFIED + cleanup uncertainty', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('healthy');
    let inspectCalledAfterTimeout = false;
    let seedStarted = false;

    try {
      const base = createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH });
      const report = await runRecoveryInternal(
        {
          id: 't21-timeout-cleanup',
          origin: server.origin,
          syntheticOnly: true,
          expected,
          adapter: {
            ...base,
            async seed() {
              seedStarted = true;
              await new Promise((res) => setTimeout(res, 1500));
            },
            async inspect(page) {
              // The new independent source-pristine inspect is before seed,
              // and must not be mistaken for execution after seed timeout.
              if (seedStarted) inspectCalledAfterTimeout = true;
              return base.inspect(page);
            },
          },
        },
        {
          stageTimeoutMs: 400,
          sourcePristineTimeoutMs: 5_000, // Only real-browser startup; seed retains 400ms.
          caseWatchdogMs: 15_000,
          forceCleanupError: true,
        },
      );

      assertValidReportSchema(report);
      assert.equal(seedStarted, true, "The timed seed must actually start");
      assert.equal(inspectCalledAfterTimeout, false);
      assert.equal(report.verdict, 'UNVERIFIED');
      assert.equal(report.cleanup, 'UNCERTAIN');
      assert.equal(report.stages.find((s) => s.name === 'seed')?.status, 'UNVERIFIED');
      assert.equal(report.stages.find((s) => s.name === 'source-before')?.status, 'NOT_RUN');
      assert.equal(report.stages.find((s) => s.name === 'export')?.status, 'NOT_RUN');
      assert.ok(report.findings.some((f) => f.stage === 'seed' && f.code === 'TIMEOUT'));
      assert.ok(report.findings.some((f) => f.stage === 'cleanup' && f.code === 'CLEANUP_FAILED'));
    } finally {
      await server.close();
    }
  });

  it('T22: confirmed mismatch followed by cleanup failure keeps FAIL verdict and reports cleanup issue', async () => {
    const expected = await loadExpected();
    const server = await startFixtureServer('healthy');
    try {
      const report = await runRecoveryInternal(
        {
          id: 't22-fail-then-cleanup-error',
          origin: server.origin,
          syntheticOnly: true,
          expected,
          adapter: createFixtureAdapter({
            attachmentFilePath: ATTACHMENT_BIN_PATH,
            skipNoteOnSeed: true,
          }),
        },
        {
          forceCleanupError: true,
        },
      );

      assertValidReportSchema(report);
      assert.equal(report.verdict, 'FAIL');
      assert.equal(report.cleanup, 'UNCERTAIN');
      assert.equal(report.stages.find((s) => s.name === 'source-before')?.status, 'FAIL');
      assert.equal(report.stages.find((s) => s.name === 'export')?.status, 'NOT_RUN');
      assert.equal(report.stages.find((s) => s.name === 'cleanup')?.status, 'UNVERIFIED');
      assert.ok(report.findings.some((f) => f.stage === 'source-before' && f.code === 'MISSING_RECORD'));
      assert.ok(report.findings.some((f) => f.stage === 'cleanup' && f.code === 'CLEANUP_FAILED'));
    } finally {
      await server.close();
    }
  });
});
