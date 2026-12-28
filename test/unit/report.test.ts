import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  LIMITS,
  assertValidReportSchema,
  buildReport,
  verdictToExitCode,
  type Finding,
  type StageName,
  type StageStatus,
} from '../../src/index.js';
import { createInitialStages } from '../../src/report.js';

describe('T23: report redaction, deterministic ordering, cap, and verdict precedence', () => {
  it('caps findings at 100 with accurate findingCount and truncated flag and deterministic order', () => {
    const stages = createInitialStages();
    for (const key of stages.keys()) {
      stages.set(key, 'PASS');
    }
    stages.set('target-after', 'FAIL');
    stages.set('target-reload', 'FAIL');

    const findings: Finding[] = [];
    // Push unsorted across stages and codes
    for (let i = 150; i >= 1; i -= 1) {
      findings.push({
        stage: i % 2 === 0 ? 'target-reload' : 'target-after',
        code: i % 3 === 0 ? 'MISSING_RECORD' : 'FIELD_MISMATCH',
        ordinal: i,
      });
    }

    const report = buildReport({
      caseId: 't23-cap-test',
      stages,
      findings,
      coverage: { expectedRecords: 2, expectedAttachments: 1, expectedRelations: 1 },
      environment: { node: process.version, playwright: '1.66.0', browser: '160.0', platform: 'linux' },
      cleanup: 'OK',
    });

    assertValidReportSchema(report);
    assert.equal(report.verdict, 'FAIL');
    assert.equal(report.findingCount, 150);
    assert.equal(report.truncated, true);
    assert.equal(report.findings.length, LIMITS.MAX_FINDINGS);

    // All target-after findings must precede target-reload findings
    const firstReloadIdx = report.findings.findIndex((f) => f.stage === 'target-reload');
    const lastAfterIdx = report.findings.reduce(
      (acc, f, idx) => (f.stage === 'target-after' ? idx : acc),
      -1,
    );
    assert.ok(firstReloadIdx === -1 || lastAfterIdx < firstReloadIdx);
  });

  it('redacts unsafe caseId and never leaks sentinel raw payloads or paths', () => {
    const sentinel = 'SECRET_PAYLOAD_DO_NOT_LEAK_987654';
    const stages = createInitialStages();
    stages.set('validate', 'UNVERIFIED');

    const report = buildReport({
      caseId: `bad/${sentinel}`,
      stages,
      findings: [{ stage: 'validate', code: 'INVALID_CONFIG', ordinal: 1 }],
      coverage: { expectedRecords: 0, expectedAttachments: 0, expectedRelations: 0 },
      environment: { node: process.version, playwright: '1.66.0', browser: null, platform: 'linux' },
      cleanup: 'NOT_RUN',
    });

    assertValidReportSchema(report);
    assert.equal(report.caseId, 'invalid-case-id');
    const serialized = JSON.stringify(report);
    assert.equal(serialized.includes(sentinel), false);
  });

  it('maps verdicts to exact exit codes 0/1/2 and enforces FAIL > UNVERIFIED > PASS', () => {
    assert.equal(verdictToExitCode('PASS'), 0);
    assert.equal(verdictToExitCode('FAIL'), 1);
    assert.equal(verdictToExitCode('UNVERIFIED'), 2);

    const stages = new Map<StageName, StageStatus>([
      ['validate', 'PASS'],
      ['source-pristine', 'PASS'],
      ['seed', 'PASS'],
      ['source-before', 'FAIL'],
      ['export', 'NOT_RUN'],
      ['target-pristine', 'NOT_RUN'],
      ['import', 'NOT_RUN'],
      ['target-after', 'NOT_RUN'],
      ['target-reload', 'NOT_RUN'],
      ['source-after', 'NOT_RUN'],
      ['artifact-integrity', 'NOT_RUN'],
      ['cleanup', 'UNVERIFIED'],
    ]);

    const report = buildReport({
      caseId: 'precedence-test',
      stages,
      findings: [
        { stage: 'source-before', code: 'MISSING_RECORD', ordinal: 1 },
        { stage: 'cleanup', code: 'CLEANUP_FAILED', ordinal: 1 },
      ],
      coverage: { expectedRecords: 2, expectedAttachments: 1, expectedRelations: 1 },
      environment: { node: process.version, playwright: '1.66.0', browser: '160.0', platform: 'linux' },
      cleanup: 'UNCERTAIN',
    });

    assert.equal(report.verdict, 'FAIL');
    assert.equal(report.cleanup, 'UNCERTAIN');
  });
});
