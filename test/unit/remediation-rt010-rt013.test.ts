import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { Browser } from 'playwright';
import {
  LIMITS,
  STAGE_ORDER,
  assertValidReportSchema,
  buildReport,
  runRecovery,
  type Adapter,
  type CaseConfig,
  type Expected,
  type Finding,
  type StageName,
  type StageStatus,
} from '../../src/index.js';
import { createInitialStages } from '../../src/report.js';
import { runRecoveryInternal } from '../../src/runner.js';

const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url));

async function loadExpectedFixture(): Promise<Expected> {
  const raw = await readFile(join(REPO_ROOT, 'fixtures', 'expected', 'expected.json'), 'utf8');
  return JSON.parse(raw) as Expected;
}

/**
 * Injected browser test double for deterministic unit/orchestration tests ONLY.
 * Does NOT constitute real browser verification (RT-014).
 */
function createFakeBrowser(opts?: {
  hangRoute?: boolean;
  onContextClose?: () => Promise<void>;
}): Browser {
  const page = {
    on() {},
    goto: async () => null,
    reload: async () => null,
    close: async () => {},
  };
  const ctx = {
    route: async () => {
      if (opts?.hangRoute) {
        await new Promise(() => {
          // Intentionally hung guard installation
        });
      }
    },
    routeWebSocket: async () => {},
    on() {},
    newPage: async () => page,
    close: async () => {
      if (opts?.onContextClose) {
        await opts.onContextClose();
      }
    },
  };
  return {
    version: () => 'test-double-160.0',
    newContext: async () => ctx,
    close: async () => {},
  } as unknown as Browser;
}

function makeBaseAdapter(overrides?: Partial<Adapter>): Adapter {
  return {
    assertPristine: async () => true,
    seed: async () => {},
    inspect: async () => ({ records: [], attachments: [], relations: [] }),
    exportBackup: async () => {
      throw new Error('not used');
    },
    importBackup: async () => {},
    ...overrides,
  };
}

describe('RT-010: Fail-closed config introspection (revoked Proxy & throwing traps)', () => {
  it('returns UNVERIFIED INVALID_CONFIG for revoked Proxy without acquiring resources', async () => {
    const rev = Proxy.revocable({}, {});
    rev.revoke();
    let workspaceCalls = 0;
    let browserCalls = 0;

    const report = await runRecoveryInternal(rev.proxy as unknown as CaseConfig, {
      createWorkspace: async () => {
        workspaceCalls += 1;
        throw new Error('should not acquire workspace');
      },
      launchBrowser: async () => {
        browserCalls += 1;
        throw new Error('should not launch browser');
      },
    });

    assertValidReportSchema(report);
    assert.equal(report.verdict, 'UNVERIFIED');
    assert.equal(report.cleanup, 'NOT_RUN');
    assert.equal(report.findings[0]?.code, 'INVALID_CONFIG');
    assert.equal(workspaceCalls, 0);
    assert.equal(browserCalls, 0);
  });

  it('returns UNVERIFIED INVALID_CONFIG for Proxy with throwing getPrototypeOf and getOwnPropertyDescriptor traps', async () => {
    const expected = await loadExpectedFixture();
    const throwingProtoProxy = new Proxy(
      {},
      {
        getPrototypeOf() {
          throw new Error('boom-proto');
        },
        getOwnPropertyDescriptor() {
          throw new Error('boom-desc');
        },
      },
    );

    const r1 = await runRecovery(throwingProtoProxy as unknown as CaseConfig);
    assertValidReportSchema(r1);
    assert.equal(r1.verdict, 'UNVERIFIED');
    assert.equal(r1.findings[0]?.code, 'INVALID_CONFIG');

    const r2 = await runRecovery({
      id: 'rt010-proxy-adapter',
      origin: 'http://127.0.0.1:4173',
      syntheticOnly: true,
      expected,
      adapter: throwingProtoProxy as unknown as Adapter,
    });
    assertValidReportSchema(r2);
    assert.equal(r2.verdict, 'UNVERIFIED');
    assert.equal(r2.findings[0]?.code, 'INVALID_CONFIG');
  });
});

describe('RT-011: Hardened assertValidReportSchema structural & domain invariants', () => {
  it('rejects PASS report with browser: null', () => {
    const stages = new Map<StageName, StageStatus>(STAGE_ORDER.map((s) => [s, 'PASS']));
    const rep = buildReport({
      caseId: 'rt011-null-browser',
      stages,
      findings: [],
      coverage: { expectedRecords: 1, expectedAttachments: 1, expectedRelations: 0 },
      environment: { node: process.version, playwright: '1.66.0', browser: null, platform: 'linux' },
      cleanup: 'OK',
    });
    assert.throws(() => assertValidReportSchema(rep), /browser/i);
  });

  it('rejects coverage counts exceeding Phase A hard limits (1000/100/2000)', () => {
    const stages = new Map<StageName, StageStatus>(STAGE_ORDER.map((s) => [s, 'PASS']));
    const base = {
      caseId: 'rt011-over-cap',
      stages,
      findings: [] as Finding[],
      environment: { node: process.version, playwright: '1.66.0', browser: '160.0', platform: 'linux' },
      cleanup: 'OK' as const,
    };

    const rRec = buildReport({
      ...base,
      coverage: { expectedRecords: LIMITS.MAX_RECORDS + 1, expectedAttachments: 1, expectedRelations: 0 },
    });
    const rAtt = buildReport({
      ...base,
      coverage: { expectedRecords: 1, expectedAttachments: LIMITS.MAX_ATTACHMENTS + 1, expectedRelations: 0 },
    });
    const rRel = buildReport({
      ...base,
      coverage: { expectedRecords: 1, expectedAttachments: 1, expectedRelations: LIMITS.MAX_RELATIONS + 1 },
    });

    assert.throws(() => assertValidReportSchema(rRec), /hard limits/i);
    assert.throws(() => assertValidReportSchema(rAtt), /hard limits/i);
    assert.throws(() => assertValidReportSchema(rRel), /hard limits/i);
  });

  it('rejects accessor-backed, sparse, or custom-property stages/findings arrays without invoking getters', () => {
    const stages = new Map<StageName, StageStatus>(STAGE_ORDER.map((s) => [s, 'PASS']));
    const rep = buildReport({
      caseId: 'rt011-accessor-array',
      stages,
      findings: [],
      coverage: { expectedRecords: 1, expectedAttachments: 1, expectedRelations: 0 },
      environment: { node: process.version, playwright: '1.66.0', browser: '160.0', platform: 'linux' },
      cleanup: 'OK',
    });

    // Accessor-backed stages element: getter MUST NOT execute (counter === 0)
    const first = rep.stages[0];
    let getterCalls = 0;
    Object.defineProperty(rep.stages, 0, {
      enumerable: true,
      configurable: true,
      get() {
        getterCalls += 1;
        return first;
      },
    });
    assert.throws(() => assertValidReportSchema(rep), /plain enumerable data element/i);
    assert.equal(getterCalls, 0);

    // Custom property on stages array
    const rep2 = buildReport({
      caseId: 'rt011-custom-prop',
      stages,
      findings: [],
      coverage: { expectedRecords: 1, expectedAttachments: 1, expectedRelations: 0 },
      environment: { node: process.version, playwright: '1.66.0', browser: '160.0', platform: 'linux' },
      cleanup: 'OK',
    });
    (rep2.stages as unknown as Record<string, unknown>)['extra'] = 'sneaky';
    assert.throws(() => assertValidReportSchema(rep2), /dense array/i);
  });

  it('rejects truncated FAIL report with all NOT_RUN stages and 101 TIMEOUT findings', () => {
    const contr = buildReport({
      caseId: 'rt011-contradictory-fail',
      stages: createInitialStages(),
      findings: Array.from({ length: 101 }, (_, i) => ({
        stage: 'source-pristine' as const,
        code: 'TIMEOUT' as const,
        ordinal: i + 1,
      })),
      coverage: { expectedRecords: 1, expectedAttachments: 1, expectedRelations: 0 },
      environment: { node: process.version, playwright: '1.66.0', browser: null, platform: 'linux' },
      cleanup: 'NOT_RUN',
    });
    (contr as unknown as { verdict: string }).verdict = 'FAIL';
    assert.throws(() => assertValidReportSchema(contr));
  });

  it('accepts genuine truncated FAIL report produced from >100 missing records', () => {
    const stages = new Map<StageName, StageStatus>(STAGE_ORDER.map((s) => [s, 'PASS']));
    stages.set('target-after', 'FAIL');
    const findings: Finding[] = Array.from({ length: 120 }, (_, i) => ({
      stage: 'target-after',
      code: 'MISSING_RECORD',
      ordinal: i + 1,
    }));
    const rep = buildReport({
      caseId: 'rt011-legit-truncated',
      stages,
      findings,
      coverage: { expectedRecords: 120, expectedAttachments: 1, expectedRelations: 0 },
      environment: { node: process.version, playwright: '1.66.0', browser: '160.0', platform: 'linux' },
      cleanup: 'OK',
    });
    assertValidReportSchema(rep);
    assert.equal(rep.verdict, 'FAIL');
    assert.equal(rep.truncated, true);
    assert.equal(rep.findingCount, 120);
    assert.equal(rep.findings.length, LIMITS.MAX_FINDINGS);
  });
});

describe('RT-012: Monotonic absolute deadlines & hung guard installation (unit/orchestration doubles)', () => {
  it('flags finite synchronous 100ms seed exceeding 50ms deadline as UNVERIFIED TIMEOUT and skips post-seed inspect', async () => {
    const expected = await loadExpectedFixture();
    let inspectCalls = 0;
    let seedStarted = false;
    let seedStart = 0;

    const report = await runRecoveryInternal(
      {
        id: 'rt012-sync-overrun',
        origin: 'http://127.0.0.1:4173',
        syntheticOnly: true,
        expected,
        adapter: makeBaseAdapter({
          seed: async () => {
            seedStart = performance.now();
            seedStarted = true;
            const until = seedStart + 100;
            while (performance.now() < until) {
              // Finite synchronous overrun
            }
          },
          inspect: async () => {
            // A new independent pristine inspection precedes seed; count
            // only inspections that would incorrectly advance past timeout.
            if (seedStarted) inspectCalls += 1;
            return { records: [], attachments: [], relations: [] };
          },
        }),
      },
      {
        stageTimeoutMs: 50,
        // Test-only setup allowance; the source-pristine acquisition still
        // stays inside the case watchdog, and seed retains its exact 50ms.
        sourcePristineTimeoutMs: 5_000,
        // This controlled test concerns the real synchronous seed duration,
        // not unrelated fixture/proxy setup scheduling. Keep the monotonic
        // clock at its origin before seed; use actual elapsed time thereafter.
        // The exact 50ms stage budget and the 100ms real loop are unchanged.
        now: () => seedStarted ? performance.now() - seedStart : 0,
        launchBrowser: async () => createFakeBrowser(),
      },
    );

    assertValidReportSchema(report);
    assert.equal(report.verdict, 'UNVERIFIED');
    assert.equal(report.stages.find((s) => s.name === 'seed')?.status, 'UNVERIFIED');
    assert.ok(report.findings.some((f) => f.stage === 'seed' && f.code === 'TIMEOUT'));
    assert.equal(seedStarted, true, 'controlled synchronous seed must actually execute');
    assert.equal(inspectCalls, 0);
  });

  it('default source-pristine still bounds hung guard installation (context.route) and marks cleanup UNCERTAIN', async () => {
    const expected = await loadExpectedFixture();

    const report = await runRecoveryInternal(
      {
        id: 'rt012-hung-guard',
        origin: 'http://127.0.0.1:4173',
        syntheticOnly: true,
        expected,
        adapter: makeBaseAdapter(),
      },
      {
        stageTimeoutMs: 60,
        cleanupGraceMs: 60,
        launchBrowser: async () => createFakeBrowser({ hangRoute: true }),
      },
    );

    assertValidReportSchema(report);
    assert.equal(report.verdict, 'UNVERIFIED');
    assert.equal(report.stages.find((s) => s.name === 'source-pristine')?.status, 'UNVERIFIED');
    assert.ok(report.findings.some((f) => f.stage === 'source-pristine' && f.code === 'TIMEOUT'));
    assert.equal(report.stages.find((s) => s.name === 'seed')?.status, 'NOT_RUN');
    assert.equal(report.cleanup, 'UNCERTAIN');
    assert.ok(report.findings.some((f) => f.stage === 'cleanup' && f.code === 'CLEANUP_FAILED'));
  });

  it('enforces monotonic fake-clock overrun after synchronous observation validation', async () => {
    const expected = await loadExpectedFixture();
    let fakeTime = 1_000;
    let inspectCalls = 0;

    const report = await runRecoveryInternal(
      {
        id: 'rt012-fake-clock',
        origin: 'http://127.0.0.1:4173',
        syntheticOnly: true,
        expected,
        adapter: makeBaseAdapter({
          inspect: async () => {
            // Keep the pristine pre-seed check valid; inject the overrun
            // specifically into the source-before stage as before.
            if (++inspectCalls > 1) fakeTime += 80;
            return { records: [], attachments: [], relations: [] };
          },
        }),
      },
      {
        stageTimeoutMs: 50,
        now: () => fakeTime,
        launchBrowser: async () => createFakeBrowser(),
      },
    );

    assertValidReportSchema(report);
    assert.equal(report.verdict, 'UNVERIFIED');
    assert.equal(report.stages.find((s) => s.name === 'source-before')?.status, 'UNVERIFIED');
    assert.ok(report.findings.some((f) => f.stage === 'source-before' && f.code === 'TIMEOUT'));
  });
});

describe('RT-013: Unresolved bounded async operations tracked through cleanup (unit/orchestration doubles)', () => {
  it('reports cleanup UNCERTAIN + CLEANUP_FAILED when timed-out async seed is still unresolved at report', async () => {
    const expected = await loadExpectedFixture();
    let lateResolved = false;

    const report = await runRecoveryInternal(
      {
        id: 'rt013-pending-seed',
        origin: 'http://127.0.0.1:4173',
        syntheticOnly: true,
        expected,
        adapter: makeBaseAdapter({
          seed: async () => {
            await new Promise((r) => setTimeout(r, 140));
            lateResolved = true;
          },
        }),
      },
      {
        stageTimeoutMs: 40,
        cleanupGraceMs: 40,
        launchBrowser: async () => createFakeBrowser(),
      },
    );

    assertValidReportSchema(report);
    assert.equal(lateResolved, false);
    assert.equal(report.verdict, 'UNVERIFIED');
    assert.equal(report.cleanup, 'UNCERTAIN');
    assert.ok(report.findings.some((f) => f.stage === 'seed' && f.code === 'TIMEOUT'));
    assert.ok(report.findings.some((f) => f.stage === 'cleanup' && f.code === 'CLEANUP_FAILED'));

    // Wait for late resolution to ensure no errors or crashes occur after report
    await new Promise((r) => setTimeout(r, 160));
    assert.equal(lateResolved, true);
  });

  it('consumes late rejection from timed-out async adapter operation without unhandledRejection', async () => {
    const expected = await loadExpectedFixture();
    let unhandled = 0;
    const onUnhandled = () => {
      unhandled += 1;
    };
    process.on('unhandledRejection', onUnhandled);

    try {
      const report = await runRecoveryInternal(
        {
          id: 'rt013-late-reject',
          origin: 'http://127.0.0.1:4173',
          syntheticOnly: true,
          expected,
          adapter: makeBaseAdapter({
            seed: async () => {
              await new Promise((r) => setTimeout(r, 120));
              throw new Error('late-adapter-failure');
            },
          }),
        },
        {
          stageTimeoutMs: 35,
          cleanupGraceMs: 35,
          launchBrowser: async () => createFakeBrowser(),
        },
      );

      assertValidReportSchema(report);
      assert.equal(report.verdict, 'UNVERIFIED');
      assert.equal(report.cleanup, 'UNCERTAIN');
      assert.ok(report.findings.some((f) => f.stage === 'cleanup' && f.code === 'CLEANUP_FAILED'));

      await new Promise((r) => setTimeout(r, 150));
      assert.equal(unhandled, 0);
    } finally {
      process.removeListener('unhandledRejection', onUnhandled);
    }
  });

  it('reports cleanup UNCERTAIN when context.close() throws during finalize', async () => {
    const expected = await loadExpectedFixture();

    const report = await runRecoveryInternal(
      {
        id: 'rt013-close-error',
        origin: 'http://127.0.0.1:4173',
        syntheticOnly: true,
        expected,
        adapter: makeBaseAdapter({
          assertPristine: async () => false,
        }),
      },
      {
        launchBrowser: async () =>
          createFakeBrowser({
            onContextClose: async () => {
              throw new Error('close-failed');
            },
          }),
      },
    );

    assertValidReportSchema(report);
    // Confirmed SOURCE_NOT_PRISTINE FAIL takes precedence over cleanup failure
    assert.equal(report.verdict, 'FAIL');
    assert.equal(report.cleanup, 'UNCERTAIN');
    assert.ok(report.findings.some((f) => f.stage === 'cleanup' && f.code === 'CLEANUP_FAILED'));
  });
});
