import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import type { Adapter, Expected, Finding, Observation, StageName, StageStatus } from '../../src/types.js';
import type { Browser, Page, Download } from 'playwright';
import { STAGE_ORDER } from '../../src/types.js';
import { assertValidReportSchema, buildReport } from '../../src/report.js';
import { runRecoveryInternal, StageTimeoutError } from '../../src/runner.js';
import { sha256Bytes } from '../../src/compare.js';

const bytes = new Uint8Array([0, 1, 255]);
const expected: Expected = {
  records: [{ collection: 'notes', id: 'n1', fields: { text: 'synthetic test' } }],
  attachments: [{ id: 'a1', owner: { collection: 'notes', id: 'n1' }, size: bytes.length, sha256: sha256Bytes(bytes) }],
  relations: [],
};

function observation(): Observation {
  return {
    records: structuredClone(expected.records),
    attachments: [{ id: 'a1', owner: { collection: 'notes', id: 'n1' }, bytes: new Uint8Array(bytes) }],
    relations: [],
  };
}
function emptyObservation(): Observation {
  return { records: [], attachments: [], relations: [] };
}
const allPass = (): Map<StageName, StageStatus> => new Map(STAGE_ORDER.map((stage) => [stage, 'PASS']));
function earlyUnverified(): Map<StageName, StageStatus> {
  return new Map(STAGE_ORDER.map((stage) => [
    stage,
    stage === 'validate' || stage === 'cleanup' ? 'PASS' : stage === 'source-pristine' ? 'UNVERIFIED' : 'NOT_RUN',
  ]));
}
function reportFor(stages: Map<StageName, StageStatus>, findings: Finding[], coverage = {
  expectedRecords: 1, expectedAttachments: 1, expectedRelations: 0,
}) {
  return buildReport({
    caseId: 'r05-report',
    stages, findings, coverage,
    environment: { node: process.version, playwright: '1.66.0', browser: '160.0', platform: process.platform },
    cleanup: 'OK',
  });
}

describe('r05 independent report consistency regressions', () => {
  it('rejects a passed stage that contains a timeout or invalid config finding', () => {
    for (const finding of [
      { stage: 'export', code: 'TIMEOUT', ordinal: 1 },
      { stage: 'validate', code: 'INVALID_CONFIG', ordinal: 1 },
    ] as const) {
      assert.throws(() => assertValidReportSchema(reportFor(allPass(), [finding])));
    }
  });
  it('requires normative nonempty record and attachment coverage whenever validate passed', () => {
    for (const coverage of [
      { expectedRecords: 0, expectedAttachments: 1, expectedRelations: 0 },
      { expectedRecords: 1, expectedAttachments: 0, expectedRelations: 0 },
    ]) {
      assert.throws(() => assertValidReportSchema(reportFor(earlyUnverified(), [
        { stage: 'source-pristine', code: 'TIMEOUT', ordinal: 1 },
      ], coverage)));
    }
  });
  it('rejects exact duplicate stage/code/ordinal but preserves different codes on a confirmed FAIL stage', () => {
    const time: Finding = { stage: 'source-pristine', code: 'TIMEOUT', ordinal: 1 };
    assert.throws(() => assertValidReportSchema(reportFor(earlyUnverified(), [time, { ...time }])));
    const stages = allPass();
    stages.set('source-after', 'FAIL');
    const valid = reportFor(stages, [
      { stage: 'source-after', code: 'MISSING_RECORD', ordinal: 1 },
      { stage: 'source-after', code: 'INTERNAL_ERROR', ordinal: 1 },
    ]);
    assert.equal(valid.verdict, 'FAIL');
    assert.doesNotThrow(() => assertValidReportSchema(valid));
  });
  it('preserves valid all-pass and valid early-unverified reports', () => {
    assert.doesNotThrow(() => assertValidReportSchema(reportFor(allPass(), [])));
    assert.doesNotThrow(() => assertValidReportSchema(reportFor(earlyUnverified(), [
      { stage: 'source-pristine', code: 'TIMEOUT', ordinal: 1 },
    ])));
    // Ordinal is optional in schema v1. Do not invent an identity for
    // two unnumbered items from a consumer-provided report.
    assert.doesNotThrow(() => assertValidReportSchema(reportFor(earlyUnverified(), [
      { stage: 'source-pristine', code: 'TIMEOUT' },
      { stage: 'source-pristine', code: 'TIMEOUT' },
    ])));
  });
  it('checks normative stage length and 100-finding cap before traversing array entries', () => {
    const report = reportFor(allPass(), []);
    report.stages.push({ name: 'cleanup', status: 'PASS' });
    let getterCalls = 0;
    Object.defineProperty(report.stages, 0, { configurable: true, enumerable: true, get() {
      getterCalls += 1;
      return { name: 'validate', status: 'PASS' };
    } });
    assert.throws(() => assertValidReportSchema(report), /normative stage list/i);
    assert.equal(getterCalls, 0);

    const stages = allPass();
    stages.set('target-after', 'FAIL');
    const oversized = reportFor(stages, Array.from({ length: 101 }, (_, i) => ({
      stage: 'target-after', code: 'MISSING_RECORD', ordinal: i + 1,
    })), { expectedRecords: 101, expectedAttachments: 1, expectedRelations: 0 });
    // buildReport emits a bounded valid truncated report; a 101st visible
    // entry is invalid regardless of contents, so reject length first.
    assert.doesNotThrow(() => assertValidReportSchema(oversized));
    oversized.findings.push({ stage: 'target-after', code: 'MISSING_RECORD', ordinal: 101 });
    assert.throws(() => assertValidReportSchema(oversized), /findings exceeds cap/i);
    Object.defineProperty(oversized.findings, 0, { configurable: true, enumerable: true, get() {
      getterCalls += 1;
      return { stage: 'target-after', code: 'MISSING_RECORD', ordinal: 1 };
    } });
    assert.throws(() => assertValidReportSchema(oversized), /findings exceeds cap/i);
    assert.equal(getterCalls, 0);
  });
});

/** Controlled unit/orchestration double, not a real browser or export/import proof. */
function fakeBrowser(): Browser {
  let contexts = 0;
  return {
    version: () => 'controlled-test-double',
    newContext: async () => {
      const page = {
        kind: contexts++ === 0 ? 'source' : 'target',
        on() {},
        goto: async () => null,
        reload: async () => null,
        close: async () => {},
      };
      return {
        route: async () => {}, routeWebSocket: async () => {}, on() {},
        newPage: async () => page, close: async () => {},
      };
    },
    close: async () => {},
  } as unknown as Browser;
}
function isSource(page: Page): boolean {
  return (page as unknown as { kind: string }).kind === 'source';
}
function setup(options: { populated?: boolean; invalidPristine?: boolean; falseClaim?: boolean; sourceMismatch?: boolean } = {}) {
  let seeded = false, imported = false, inspections = 0, exportCalls = 0;
  const adapter: Adapter = {
    assertPristine: async () => !options.falseClaim,
    seed: async () => { seeded = true; },
    inspect: async (page) => {
      if (isSource(page)) {
        inspections += 1;
        if (!seeded) {
          if (options.invalidPristine) return { records: [] } as unknown as Observation;
          return options.populated ? observation() : emptyObservation();
        }
        if (options.sourceMismatch && imported) return emptyObservation();
        return observation();
      }
      return imported ? observation() : emptyObservation();
    },
    exportBackup: async () => {
      exportCalls += 1;
      return {
        failure: async () => null,
        saveAs: async (path: string) => { await writeFile(path, 'controlled synthetic artifact'); },
      } as unknown as Download;
    },
    importBackup: async () => { imported = true; },
  };
  return {
    config: { id: 'r05-controlled', origin: 'http://127.0.0.1:4173', syntheticOnly: true as const, expected, adapter },
    counters: () => ({ seeded, imported, inspections, exportCalls }),
  };
}

describe('r05 independent source-pristine and established FAIL regressions (controlled orchestration doubles)', () => {
  it('rejects nonempty source after a mistaken pristine claim before seed or export', async () => {
    const { config, counters } = setup({ populated: true });
    const report = await runRecoveryInternal(config, { launchBrowser: async () => fakeBrowser() });
    assertValidReportSchema(report);
    assert.equal(report.verdict, 'FAIL');
    assert.deepEqual(report.findings, [{ stage: 'source-pristine', code: 'SOURCE_NOT_PRISTINE', ordinal: 1 }]);
    assert.equal(report.stages.find((s) => s.name === 'seed')?.status, 'NOT_RUN');
    assert.deepEqual(counters(), { seeded: false, imported: false, inspections: 1, exportCalls: 0 });
  });
  it('reports invalid source-pristine observation without entering seed', async () => {
    const { config, counters } = setup({ invalidPristine: true });
    const report = await runRecoveryInternal(config, { launchBrowser: async () => fakeBrowser() });
    assertValidReportSchema(report);
    assert.equal(report.verdict, 'UNVERIFIED');
    assert.deepEqual(report.findings, [{ stage: 'source-pristine', code: 'INVALID_OBSERVATION', ordinal: 1 }]);
    assert.equal(report.stages.find((s) => s.name === 'seed')?.status, 'NOT_RUN');
    assert.equal(counters().seeded, false);
  });
  it('retains an explicit nonpristine source decision even if the inspector would be invalid', async () => {
    const { config, counters } = setup({ falseClaim: true, invalidPristine: true });
    const report = await runRecoveryInternal(config, { launchBrowser: async () => fakeBrowser() });
    assertValidReportSchema(report);
    assert.equal(report.verdict, 'FAIL');
    assert.deepEqual(report.findings, [{ stage: 'source-pristine', code: 'SOURCE_NOT_PRISTINE', ordinal: 1 }]);
    assert.equal(counters().inspections, 0);
  });
  it('continues after independently inspected empty source (positive controlled-flow case)', async () => {
    const { config, counters } = setup();
    const report = await runRecoveryInternal(config, { launchBrowser: async () => fakeBrowser() });
    assertValidReportSchema(report);
    assert.equal(report.verdict, 'PASS');
    assert.deepEqual(counters(), { seeded: true, imported: true, inspections: 3, exportCalls: 1 });
  });
  it('preserves established semantic FAIL stage when a later internal hook throws', async () => {
    for (const [error, code] of [
      [new Error('controlled post-inspection error'), 'INTERNAL_ERROR'],
      [new StageTimeoutError(), 'TIMEOUT'],
    ] as const) {
      const { config } = setup({ sourceMismatch: true });
      const report = await runRecoveryInternal(config, {
        launchBrowser: async () => fakeBrowser(),
        afterSourceAfterHook: async () => { throw error; },
      });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'FAIL');
      assert.equal(report.stages.find((s) => s.name === 'source-after')?.status, 'FAIL');
      assert.equal(report.stages.find((s) => s.name === 'artifact-integrity')?.status, 'NOT_RUN');
      assert.ok(report.findings.some((f) => f.stage === 'source-after' && f.code === 'MISSING_RECORD'));
      assert.ok(report.findings.some((f) => f.stage === 'source-after' && f.code === code));
    }
  });
});

describe('Target pristine gate preserves established outcomes', () => {
  for (const invalid of ['throws', 'invalid observation'] as const) {
    it('retains TARGET_NOT_PRISTINE when the unnecessary inspector would ' + invalid, async () => {
      const { config, counters } = setup();
      const inspect = config.adapter.inspect;
      let targetInspections = 0;
      config.adapter.assertPristine = async page => isSource(page);
      config.adapter.inspect = async page => {
        if (isSource(page)) return inspect(page);
        targetInspections++;
        if (invalid === 'throws') throw new Error('controlled inspector unavailable');
        return { records: [] } as unknown as Observation;
      };
      const report = await runRecoveryInternal(config, { launchBrowser: async () => fakeBrowser() });
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'FAIL');
      assert.deepEqual(report.findings, [{ stage: 'target-pristine', code: 'TARGET_NOT_PRISTINE', ordinal: 1 }]);
      assert.equal(report.stages.find(s => s.name === 'target-pristine')?.status, 'FAIL');
      assert.equal(report.stages.find(s => s.name === 'import')?.status, 'NOT_RUN');
      assert.equal(targetInspections, 0);
      assert.equal(counters().imported, false);
    });
  }
  it('rejects invalid target pristine result without unnecessarily inspecting', async () => {
    const { config, counters } = setup();
    const inspect = config.adapter.inspect;
    let targetInspections = 0;
    config.adapter.assertPristine = async page => isSource(page) ? true : (null as unknown as boolean);
    config.adapter.inspect = async page => {
      if (isSource(page)) return inspect(page);
      targetInspections++;
      throw new Error('controlled inspector unavailable');
    };
    const report = await runRecoveryInternal(config, { launchBrowser: async () => fakeBrowser() });
    assertValidReportSchema(report);
    assert.equal(report.verdict, 'UNVERIFIED');
    assert.deepEqual(report.findings, [{ stage: 'target-pristine', code: 'INVALID_OBSERVATION', ordinal: 1 }]);
    assert.equal(targetInspections, 0);
    assert.equal(counters().imported, false);
  });
  it('requires independent empty target evidence when the pristine claim is true', async () => {
    const { config, counters } = setup();
    const inspect = config.adapter.inspect;
    config.adapter.inspect = async page => isSource(page) ? inspect(page) : observation();
    const report = await runRecoveryInternal(config, { launchBrowser: async () => fakeBrowser() });
    assertValidReportSchema(report);
    assert.equal(report.verdict, 'FAIL');
    assert.deepEqual(report.findings, [{ stage: 'target-pristine', code: 'TARGET_NOT_PRISTINE', ordinal: 1 }]);
    assert.equal(counters().imported, false);
  });
});
