import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import type { Browser, Download, Page } from 'playwright';
import { runRecoveryInternal, runRecoveryContractInternal } from '../../src/runner.js';
import { assertValidReportSchema } from '../../src/report.js';
import { assertValidRecoveryContractReport } from '../../src/contract-report.js';
import { sha256Bytes } from '../../src/compare.js';
import type { Adapter, Expected, Observation } from '../../src/types.js';
import type { RecoveryContractAdapter, RecoveryContractConfig } from '../../src/contract-types.js';

type Workflow = 'A' | 'malformed-rejection' | 'historical-import' | 'duplicate-import';
type ComparedStage = 'source-before' | 'target-after' | 'target-reload' | 'source-after';
type Timing = 'late-mismatch' | 'late-match' | 'expired-before-comparison';
const bytes = new Uint8Array([1, 2, 3]);
const expected: Expected = {
  records: [{ collection: 'notes', id: 'n', fields: { text: 'synthetic' } }],
  attachments: [{ id: 'a', owner: { collection: 'notes', id: 'n' }, size: bytes.length, sha256: sha256Bytes(bytes) }],
  relations: [],
};
const empty = (): Observation => ({ records: [], attachments: [], relations: [] });
const snapshot = (): Observation => ({
  records: structuredClone(expected.records),
  attachments: [{ id: 'a', owner: { collection: 'notes', id: 'n' }, bytes: new Uint8Array(bytes) }],
  relations: [],
});

/** Deterministic monotonic-clock orchestration controls, not real Chromium evidence. */
async function run(workflow: Workflow, compared: ComparedStage, timing: Timing) {
  const targetOnly = workflow === 'malformed-rejection' || workflow === 'historical-import';
  const pages = new Map<Page, { target: boolean; state: Observation; inspections: number }>();
  let contexts = 0;
  let armed = false;
  let clockReads = 0;
  const browser = {
    version: () => 'controlled-comparison-double',
    newContext: async () => {
      const page = { on() {}, goto: async () => null, reload: async () => null, close: async () => {} } as unknown as Page;
      pages.set(page, { target: targetOnly || contexts++ > 0, state: empty(), inspections: 0 });
      return { route: async () => {}, routeWebSocket: async () => {}, on() {}, newPage: async () => page, close: async () => {} };
    },
    close: async () => {},
  } as unknown as Browser;
  let imports = 0;
  const adapter: Adapter & RecoveryContractAdapter = {
    assertPristine: async () => true,
    seed: async page => { pages.get(page)!.state = snapshot(); },
    inspect: async page => {
      const p = pages.get(page)!;
      const n = ++p.inspections;
      const immediate = workflow === 'malformed-rejection' ? 3 : 2;
      const stage = p.target
        ? n === immediate ? 'target-after' : n === immediate + 1 ? 'target-reload' : null
        : n === 2 ? 'source-before' : n === 3 ? 'source-after' : null;
      const result = structuredClone(p.state);
      if (stage === compared) {
        if (timing !== 'late-match') result.records[0]!.fields['text'] = 'changed';
        armed = true;
      }
      return result;
    },
    exportBackup: async () => ({ failure: async () => null, saveAs: async (path: string) => { await writeFile(path, bytes); } }) as unknown as Download,
    importBackup: async page => { imports++; pages.get(page)!.state = snapshot(); },
    attemptImport: async page => {
      imports++;
      if (workflow === 'malformed-rejection') return 'rejected';
      pages.get(page)!.state = snapshot();
      return 'accepted';
    },
  };
  // The first three post-arm samples cover bounded inspector settlement, the
  // fourth is the pre-comparison deadline check. The fifth is the required
  // post-comparison boundary (also used by the existing duplicate-after gate).
  // No real-time sleeps or slow comparison assumptions are involved.
  const expireAt = timing === 'expired-before-comparison' ? 4 : 5;
  const hooks = {
    launchBrowser: async () => browser,
    stageTimeoutMs: 15_000,
    now: () => armed && ++clockReads >= expireAt ? 20_000 : 0,
  };
  const base = { id: 'comparison-deadline', origin: 'http://127.0.0.1:4173', syntheticOnly: true as const, expected, adapter };
  if (workflow === 'A') {
    const report = await runRecoveryInternal(base, hooks);
    assertValidReportSchema(report);
    return { report, imports, armed };
  }
  const config: RecoveryContractConfig = workflow === 'duplicate-import'
    ? { ...base, kind: workflow, duplicatePolicy: 'idempotent' }
    : { ...base, kind: workflow, backup: { bytes, sha256: sha256Bytes(bytes), fixtureVersion: 'synthetic-v1' } };
  const report = await runRecoveryContractInternal(config, hooks);
  assertValidRecoveryContractReport(report);
  return { report, imports, armed };
}

describe('Comparison stage deadlines retain only established mismatch evidence', () => {
  for (const workflow of ['A', 'malformed-rejection', 'historical-import', 'duplicate-import'] as const) {
    const stages: ComparedStage[] = workflow === 'A' || workflow === 'duplicate-import'
      ? ['source-before', 'target-after', 'target-reload', 'source-after']
      : ['target-after', 'target-reload'];
    for (const stage of stages) {
      for (const timing of ['late-mismatch', 'late-match', 'expired-before-comparison'] as const) {
        it(workflow + ' ' + stage + ' ' + timing, async () => {
          const { report, imports, armed } = await run(workflow, stage, timing);
          assert.equal(armed, true);
          const mismatchEstablished = timing === 'late-mismatch';
          assert.equal(report.verdict, mismatchEstablished ? 'FAIL' : 'UNVERIFIED');
          assert.equal(report.stages.find(s => s.name === stage)?.status, mismatchEstablished ? 'FAIL' : 'UNVERIFIED');
          assert.ok(report.findings.some(f => f.stage === stage && f.code === 'TIMEOUT'));
          assert.equal(report.findings.some(f => f.stage === stage && f.code === 'FIELD_MISMATCH'), mismatchEstablished);
          const at = report.stages.findIndex(s => s.name === stage);
          assert.ok(report.stages.slice(at + 1, -1).every(s => s.status === 'NOT_RUN'));
          assert.equal(report.cleanup, 'OK');
          assert.equal(imports, stage === 'source-before' ? 0 : workflow === 'duplicate-import' && stage === 'source-after' ? 2 : 1);
        });
      }
    }
  }
});
