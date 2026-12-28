import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  LIMITS,
  STAGE_ORDER,
  assertValidReportSchema,
  runRecovery,
  sha256Bytes,
  validateExpected,
  validateObservation,
  type Adapter,
  type CaseConfig,
  type Expected,
  type RecoveryReport,
} from '../../src/index.js';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, '..', '..', '..');
const EXPECTED_JSON_PATH = join(REPO_ROOT, 'fixtures', 'expected', 'expected.json');
const EMPTY_SHA = sha256Bytes(new Uint8Array(0));

async function loadExpected(): Promise<Expected> {
  return JSON.parse(await readFile(EXPECTED_JSON_PATH, 'utf8')) as Expected;
}

const VALID_ADAPTER: Adapter = {
  async assertPristine() {
    return true;
  },
  async seed() {},
  async inspect() {
    return { records: [], attachments: [], relations: [] };
  },
  async exportBackup() {
    throw new Error('unused');
  },
  async importBackup() {},
};

function makeValidPassReport(): RecoveryReport {
  return {
    schemaVersion: 1,
    caseId: 'valid-pass',
    verdict: 'PASS',
    stages: STAGE_ORDER.map((name) => ({ name, status: 'PASS' })),
    findings: [],
    findingCount: 0,
    truncated: false,
    coverage: { expectedRecords: 2, expectedAttachments: 1, expectedRelations: 1 },
    environment: { node: process.version, playwright: '1.66.0', browser: '160.0.8195.19', platform: 'linux' },
    cleanup: 'OK',
  };
}

describe('RT-003: Observation & Expected resource bounds (exact limit and limit+1)', () => {
  it('rejects 1,638,796-byte observation metadata (independent audit reproduction)', () => {
    const records = [];
    const chunk = 'a'.repeat(16_000);
    for (let i = 0; i < 102; i += 1) {
      records.push({ collection: 'bulk', id: `r-${i}`, fields: { text: chunk } });
    }
    const serialized = Buffer.byteLength(
      JSON.stringify({ records, attachments: [], relations: [] }),
      'utf8',
    );
    assert.ok(serialized > LIMITS.MAX_MANIFEST_BYTES);
    assert.equal(validateObservation({ records, attachments: [], relations: [] }).ok, false);
  });

  it('enforces exact 1 MiB metadata boundary (1,048,576 accepted; 1,048,577 rejected) on Observation', () => {
    const baseRecords = [];
    const chunk = 'x'.repeat(16_000);
    // 65 * ~16,050 bytes = ~1,043,250 bytes, leaving ~5,326 bytes headroom
    for (let i = 0; i < 65; i += 1) {
      baseRecords.push({ collection: 'c', id: `r-${String(i).padStart(2, '0')}`, fields: { v: chunk } });
    }
    const probe = {
      records: [...baseRecords, { collection: 'c', id: 'pad', fields: { v: '' } }],
      attachments: [],
      relations: [],
    };
    const overhead = Buffer.byteLength(JSON.stringify(probe), 'utf8');
    const exactPadLen = LIMITS.MAX_MANIFEST_BYTES - overhead;
    assert.ok(exactPadLen > 0 && exactPadLen < LIMITS.MAX_STRING_BYTES);

    const exactObs = {
      records: [...baseRecords, { collection: 'c', id: 'pad', fields: { v: 'p'.repeat(exactPadLen) } }],
      attachments: [],
      relations: [],
    };
    assert.equal(Buffer.byteLength(JSON.stringify(exactObs), 'utf8'), LIMITS.MAX_MANIFEST_BYTES);
    assert.equal(validateObservation(exactObs).ok, true);

    const overByOneObs = {
      records: [...baseRecords, { collection: 'c', id: 'pad', fields: { v: 'p'.repeat(exactPadLen + 1) } }],
      attachments: [],
      relations: [],
    };
    assert.equal(Buffer.byteLength(JSON.stringify(overByOneObs), 'utf8'), LIMITS.MAX_MANIFEST_BYTES + 1);
    assert.equal(validateObservation(overByOneObs).ok, false);
  });

  it('enforces escaped JSON byte expansion against 1 MiB metadata budget', () => {
    // Each NUL byte is 1 UTF-8 byte but expands to 6 bytes ("\u0000") in JSON
    const escapedChunk = '\u0000'.repeat(16_000); // 16,000 raw UTF-8 bytes -> 96,000 JSON bytes
    const records = [];
    for (let i = 0; i < 12; i += 1) {
      records.push({ collection: 'esc', id: `e-${i}`, fields: { v: escapedChunk } });
    }
    // 12 * 96,000 = 1,152,000 > 1,048,576
    assert.equal(validateObservation({ records, attachments: [], relations: [] }).ok, false);
  });

  it('keeps binary attachment byte budget separate from 1 MiB metadata budget', () => {
    // 3 attachments of 1 MiB each = 3 MiB binary bytes (<= 10 MiB binary cap) with tiny metadata
    const res = validateObservation({
      records: [{ collection: 'notes', id: 'n1', fields: { t: 'ok' } }],
      attachments: [
        { id: 'a1', owner: { collection: 'notes', id: 'n1' }, bytes: new Uint8Array(LIMITS.MAX_ATTACHMENT_BYTES) },
        { id: 'a2', owner: { collection: 'notes', id: 'n1' }, bytes: new Uint8Array(LIMITS.MAX_ATTACHMENT_BYTES) },
        { id: 'a3', owner: { collection: 'notes', id: 'n1' }, bytes: new Uint8Array(LIMITS.MAX_ATTACHMENT_BYTES) },
      ],
      relations: [],
    });
    assert.equal(res.ok, true);
  });

  it('enforces exact MAX_RELATIONS (2,000 accepted; 2,001 rejected) on Observation and Expected', () => {
    const records = [{ collection: 'n', id: '1', fields: {} }];
    const makeRels = (count: number) =>
      Array.from({ length: count }, (_, i) => ({
        from: { collection: 'n', id: '1' },
        kind: `k${i}`,
        to: { collection: 'n', id: '1' },
      }));

    assert.equal(
      validateObservation({ records, attachments: [], relations: makeRels(LIMITS.MAX_RELATIONS) }).ok,
      true,
    );
    assert.equal(
      validateObservation({ records, attachments: [], relations: makeRels(LIMITS.MAX_RELATIONS + 1) }).ok,
      false,
    );

    const expOk: Expected = {
      records,
      attachments: [{ id: 'a', owner: { collection: 'n', id: '1' }, size: 0, sha256: EMPTY_SHA }],
      relations: makeRels(LIMITS.MAX_RELATIONS),
    };
    assert.equal(validateExpected(expOk).ok, true);
    const expOver: Expected = {
      ...expOk,
      relations: makeRels(LIMITS.MAX_RELATIONS + 1),
    };
    assert.equal(validateExpected(expOver).ok, false);
  });

  it('checks array length BEFORE traversing elements (pre-traversal rejection)', () => {
    let getterCalled = 0;
    const oversized = new Array(LIMITS.MAX_RECORDS + 1);
    Object.defineProperty(oversized, 0, {
      enumerable: true,
      get() {
        getterCalled += 1;
        return { collection: 'n', id: '1', fields: {} };
      },
    });
    const res = validateObservation({ records: oversized, attachments: [], relations: [] });
    assert.equal(res.ok, false);
    assert.equal(getterCalled, 0);
  });

  it('enforces exact UTF-8 string byte limit (16,384 accepted; 16,385 rejected) including multibyte chars', () => {
    // 'é' is 2 bytes in UTF-8; 8192 * 2 = 16,384 bytes
    const exact = 'é'.repeat(8192);
    assert.equal(Buffer.byteLength(exact, 'utf8'), LIMITS.MAX_STRING_BYTES);
    assert.equal(
      validateObservation({
        records: [{ collection: 'n', id: '1', fields: { s: exact } }],
        attachments: [],
        relations: [],
      }).ok,
      true,
    );

    const over = `${exact}a`;
    assert.equal(Buffer.byteLength(over, 'utf8'), LIMITS.MAX_STRING_BYTES + 1);
    assert.equal(
      validateObservation({
        records: [{ collection: 'n', id: '1', fields: { s: over } }],
        attachments: [],
        relations: [],
      }).ok,
      false,
    );
  });
});

describe('RT-004: Safe runtime configuration boundary without invoking getters', () => {
  it('handles null, undefined, primitives, and arrays without rejecting', async () => {
    for (const bad of [null, undefined, 42, 'invalid', true, []]) {
      const report = await runRecovery(bad as unknown as CaseConfig);
      assertValidReportSchema(report);
      assert.equal(report.verdict, 'UNVERIFIED');
      assert.equal(report.caseId, 'invalid-case-id');
      assert.equal(report.environment.browser, null);
      assert.equal(report.cleanup, 'NOT_RUN');
      assert.deepEqual(report.findings, [{ stage: 'validate', code: 'INVALID_CONFIG', ordinal: 1 }]);
    }
  });

  it('rejects throwing getter on rawConfig.id without invoking getter', async () => {
    let getterCalls = 0;
    const badCfg: Record<string, unknown> = {
      origin: 'http://127.0.0.1:4173',
      syntheticOnly: true,
      expected: await loadExpected(),
      adapter: VALID_ADAPTER,
    };
    Object.defineProperty(badCfg, 'id', {
      enumerable: true,
      get() {
        getterCalls += 1;
        throw new Error('boom-id-getter');
      },
    });
    const report = await runRecovery(badCfg as unknown as CaseConfig);
    assertValidReportSchema(report);
    assert.equal(getterCalls, 0);
    assert.equal(report.verdict, 'UNVERIFIED');
    assert.equal(report.environment.browser, null);
    assert.equal(report.cleanup, 'NOT_RUN');
    assert.deepEqual(report.findings, [{ stage: 'validate', code: 'INVALID_CONFIG', ordinal: 1 }]);
  });

  it('rejects throwing getters on adapter methods without invoking getters', async () => {
    let getterCalls = 0;
    const badAdapter: Record<string, unknown> = {
      seed: VALID_ADAPTER.seed,
      inspect: VALID_ADAPTER.inspect,
      exportBackup: VALID_ADAPTER.exportBackup,
      importBackup: VALID_ADAPTER.importBackup,
    };
    Object.defineProperty(badAdapter, 'assertPristine', {
      enumerable: true,
      get() {
        getterCalls += 1;
        throw new Error('boom-adapter-getter');
      },
    });
    const report = await runRecovery({
      id: 'rt004-adapter-getter',
      origin: 'http://127.0.0.1:4173',
      syntheticOnly: true,
      expected: await loadExpected(),
      adapter: badAdapter as unknown as Adapter,
    });
    assertValidReportSchema(report);
    assert.equal(getterCalls, 0);
    assert.equal(report.verdict, 'UNVERIFIED');
    assert.equal(report.environment.browser, null);
    assert.equal(report.cleanup, 'NOT_RUN');
  });
});

describe('RT-005: Complete recursive assertValidReportSchema validation', () => {
  it('accepts a legitimate PASS report', () => {
    assert.doesNotThrow(() => assertValidReportSchema(makeValidPassReport()));
  });

  it('rejects contradictory PASS report with null coverage/environment and NOT_RUN stages (audit repro)', () => {
    const bogus = {
      schemaVersion: 1,
      caseId: 'bogus',
      verdict: 'PASS',
      stages: STAGE_ORDER.map((name) => ({ name, status: 'NOT_RUN' })),
      findings: [],
      findingCount: 0,
      truncated: false,
      coverage: null,
      environment: null,
      cleanup: 'NOT_RUN',
    };
    assert.throws(() => assertValidReportSchema(bogus));
  });

  it('rejects PASS report when any stage is not PASS or findings > 0 or cleanup !== OK', () => {
    const r1 = makeValidPassReport();
    r1.stages[10]!.status = 'NOT_RUN';
    assert.throws(() => assertValidReportSchema(r1));

    const r2 = makeValidPassReport();
    r2.cleanup = 'UNCERTAIN';
    r2.stages[11]!.status = 'UNVERIFIED';
    assert.throws(() => assertValidReportSchema(r2));

    const r3 = makeValidPassReport();
    r3.coverage.expectedRecords = 0;
    assert.throws(() => assertValidReportSchema(r3));
  });

  it('rejects UNVERIFIED verdict when confirmed FAIL stage or finding is present', () => {
    const r = makeValidPassReport();
    r.verdict = 'UNVERIFIED';
    r.stages[7]!.status = 'FAIL';
    r.findings = [{ stage: 'target-after', code: 'MISSING_RECORD', ordinal: 1 }];
    r.findingCount = 1;
    assert.throws(() => assertValidReportSchema(r));
  });

  it('rejects unknown finding codes, invalid ordinals, unsorted findings, and unexpected keys', () => {
    const r1 = makeValidPassReport();
    r1.verdict = 'UNVERIFIED';
    r1.stages[0]!.status = 'UNVERIFIED';
    r1.findings = [{ stage: 'validate', code: 'UNKNOWN_CODE' as never, ordinal: 1 }];
    r1.findingCount = 1;
    assert.throws(() => assertValidReportSchema(r1));

    const r2 = makeValidPassReport();
    r2.verdict = 'FAIL';
    r2.stages[7]!.status = 'FAIL';
    r2.findings = [{ stage: 'target-after', code: 'MISSING_RECORD', ordinal: 0 }];
    r2.findingCount = 1;
    assert.throws(() => assertValidReportSchema(r2));

    const r3 = makeValidPassReport();
    r3.verdict = 'FAIL';
    r3.stages[7]!.status = 'FAIL';
    r3.findings = [
      { stage: 'target-reload', code: 'MISSING_RECORD', ordinal: 1 },
      { stage: 'target-after', code: 'MISSING_RECORD', ordinal: 1 },
    ];
    r3.findingCount = 2;
    assert.throws(() => assertValidReportSchema(r3));

    const r4 = makeValidPassReport();
    (r4.coverage as unknown as Record<string, unknown>)['extra'] = 1;
    assert.throws(() => assertValidReportSchema(r4));
  });

  it('accepts legitimate truncated FAIL report with 100 visible findings and findingCount=150', () => {
    const r = makeValidPassReport();
    r.verdict = 'FAIL';
    r.stages[7]!.status = 'FAIL';
    r.findingCount = 150;
    r.truncated = true;
    r.findings = Array.from({ length: LIMITS.MAX_FINDINGS }, (_, i) => ({
      stage: 'target-after',
      code: 'FIELD_MISMATCH',
      ordinal: i + 1,
    }));
    assert.doesNotThrow(() => assertValidReportSchema(r));
  });
});
