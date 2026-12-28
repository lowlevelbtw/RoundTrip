import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertValidReportSchema, runRecovery, type Expected, type RecoveryReport } from '../../src/index.js';
import { createFixtureAdapter } from '../../examples/fixture-app/adapter.js';
import { startFixtureServer, type FixtureMode } from '../../examples/fixture-app/server.js';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, '..', '..', '..');
const EXPECTED_JSON_PATH = join(REPO_ROOT, 'fixtures', 'expected', 'expected.json');
const ATTACHMENT_BIN_PATH = join(REPO_ROOT, 'fixtures', 'expected', 'attachment.bin');

interface RepeatSpec {
  mode: FixtureMode;
  expectedVerdict: RecoveryReport['verdict'];
  requiredCode?: string;
}

const SPECS: readonly RepeatSpec[] = [
  { mode: 'healthy', expectedVerdict: 'PASS' },
  { mode: 'drop-record', expectedVerdict: 'FAIL', requiredCode: 'MISSING_RECORD' },
  { mode: 'corrupt-attachment', expectedVerdict: 'FAIL', requiredCode: 'ATTACHMENT_MISMATCH' },
];

async function main(): Promise<void> {
  const expected = JSON.parse(await readFile(EXPECTED_JSON_PATH, 'utf8')) as Expected;
  const results: Array<{ mode: string; run: number; verdict: string; findingCount: number; findings: RecoveryReport['findings'] }> = [];

  for (const spec of SPECS) {
    let baselineSig: string | null = null;
    for (let run = 1; run <= 3; run += 1) {
      const server = await startFixtureServer(spec.mode);
      try {
        const report = await runRecovery({
          id: `t27-${spec.mode}-r${run}`,
          origin: server.origin,
          syntheticOnly: true,
          expected,
          adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
        });
        assertValidReportSchema(report);
        assert.equal(report.verdict, spec.expectedVerdict);
        assert.equal(report.cleanup, 'OK');
        if (spec.requiredCode) {
          assert.ok(report.findings.some((f) => f.code === spec.requiredCode));
        }

        const sig = JSON.stringify({
          verdict: report.verdict,
          stages: report.stages,
          findings: report.findings,
          findingCount: report.findingCount,
          cleanup: report.cleanup,
        });
        if (baselineSig === null) {
          baselineSig = sig;
        } else {
          assert.equal(sig, baselineSig, `Non-deterministic result on ${spec.mode} run ${run}`);
        }
        results.push({
          mode: spec.mode,
          run,
          verdict: report.verdict,
          findingCount: report.findingCount,
          findings: report.findings,
        });
      } finally {
        await server.close();
      }
    }
  }

  process.stdout.write(`${JSON.stringify({ repeatRuns: 3, cases: SPECS.length, totalExecutions: results.length, allDeterministic: true, results }, null, 2)}\n`);
}

main().catch((err: unknown) => {
  console.error('T27 repeat verification failed:', err);
  process.exitCode = 1;
});
