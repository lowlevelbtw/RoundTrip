import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { buildContractReport, createContractStages } from './contract-report.js';
import type { ContractFinding, ContractStageName, ImportOutcome, RecoveryContractConfig, RecoveryContractReport } from './contract-types.js';
import { validateRecoveryContractConfig, type ValidatedContract } from './contract-validate.js';
import { chromium, type Browser, type BrowserContext, type Download, type Page } from 'playwright';
import {
  ArtifactTamperedError,
  cleanupOwnedWorkspace,
  createOwnedWorkspace,
  verifyAndHashArtifact,
  type OwnedWorkspace,
} from './artifacts.js';
import { compareSnapshots, isObservationEmpty } from './compare.js';
import { LIMITS } from './limits.js';
import { createLoopbackGuardProxy, type LoopbackGuardProxy } from './proxy.js';
import { buildReport, createInitialStages } from './report.js';
import type {
  CaseConfig,
  CleanupStatus,
  CoverageSummary,
  EnvironmentInfo,
  Finding,
  RecoveryReport,
  StageName,
  StageStatus,
} from './types.js';
import { extractSafeCaseId, validateCaseConfig, validateObservation } from './validate.js';

const require = createRequire(import.meta.url);

function getPlaywrightVersion(): string {
  try {
    const pkg = require('playwright/package.json') as { version?: unknown };
    return typeof pkg.version === 'string' ? pkg.version : 'unknown';
  } catch {
    return 'unknown';
  }
}

export class StageTimeoutError extends Error {
  constructor() {
    super('Stage timed out');
    this.name = 'StageTimeoutError';
  }
}

function isAllowedUrl(rawUrl: string, allowedOrigin: string): boolean {
  if (rawUrl === 'about:blank') {
    return true;
  }
  if (rawUrl.startsWith(`blob:${allowedOrigin}/`)) {
    return true;
  }
  try {
    const parsed = new URL(rawUrl);
    return parsed.origin === allowedOrigin;
  } catch {
    return false;
  }
}

interface NetworkGuardState {
  violated: boolean;
  recorded: boolean;
}

/**
 * Install context-level network, WebSocket, and popup guards (RT-002 / RT-009).
 *
 * Allowed HTTP requests continue natively through the local loopback guard proxy
 * (`src/proxy.ts`), which preserves 100% native browser redirect, cookie, HEAD,
 * 303/307/308, and 304 semantics while blocking any cross-origin request, redirect hop,
 * protocol upgrade, or CONNECT tunnel BEFORE contacting a prohibited destination.
 */
async function installContextGuards(
  context: BrowserContext,
  allowedOrigin: string,
  state: NetworkGuardState,
  isPrimaryPage: (p: Page) => boolean,
): Promise<void> {
  await context.route('**/*', async (route) => {
    try {
      const url = route.request().url();
      if (!isAllowedUrl(url, allowedOrigin)) {
        state.violated = true;
        await route.abort('blockedbyclient').catch(() => {});
        return;
      }
      await route.continue();
    } catch {
      // Never swallow route handler errors into a misleading PASS (RT-009)
      state.violated = true;
      await route.abort('failed').catch(() => {});
    }
  });

  if (typeof context.routeWebSocket === 'function') {
    await context.routeWebSocket(/.*/, (ws) => {
      state.violated = true;
      try {
        ws.close({ code: 1008, reason: 'WebSocket blocked by RoundTrip policy' });
      } catch {
        // Ignore close errors on already-closed sockets
      }
    });
  }

  context.on('page', (newPage) => {
    if (!isPrimaryPage(newPage)) {
      state.violated = true;
      void newPage.close().catch(() => {
        // Best-effort close of unexpected popup/tab
      });
    }
  });
}

function installPageGuards(
  page: Page,
  allowedOrigin: string,
  state: NetworkGuardState,
): void {
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) {
      if (!isAllowedUrl(frame.url(), allowedOrigin)) {
        state.violated = true;
      }
    }
  });
}

/**
 * Internal-only hooks for deterministic unit/orchestration testing of timeouts,
 * delayed resource acquisition, unresolved operations, artifact errors, and cleanup failures.
 * Not exported from src/index.ts.
 */
export interface RunnerInternalHooks {
  stageTimeoutMs?: number;
  /** Controlled-test setup allowance only; public APIs always use the normal stage timeout. */
  sourcePristineTimeoutMs?: number;
  caseWatchdogMs?: number;
  cleanupGraceMs?: number;
  now?: () => number;
  afterImportHook?: (artifactPath: string) => Promise<void>;
  beforeArtifactVerifyHook?: (artifactPath: string) => Promise<void>;
  afterSourceAfterHook?: (triggerViolation: () => void) => Promise<void>;
  createWorkspace?: () => Promise<OwnedWorkspace>;
  launchBrowser?: () => Promise<Browser>;
  forceCleanupError?: boolean;
}

export async function runRecoveryInternal(rawConfig: CaseConfig, hooks?: RunnerInternalHooks): Promise<RecoveryReport> {
  return await runRecoveryCore(rawConfig, hooks) as RecoveryReport;
}

/** Internal-only controlled test hooks; public API never substitutes a browser. */
export async function runRecoveryContractInternal(rawConfig: RecoveryContractConfig, hooks?: RunnerInternalHooks): Promise<RecoveryContractReport> {
  const validated = validateRecoveryContractConfig(rawConfig);
  if (!validated.ok) {
    const stages = createContractStages('invalid-contract');
    stages.set('validate','UNVERIFIED');
    let caseId = 'invalid-case-id';
    try { caseId = extractSafeCaseId(rawConfig); } catch { /* sanitized fallback */ }
    return buildContractReport({kind:'invalid-contract',duplicatePolicy:null,caseId,stages,findings:[{stage:'validate',code:'INVALID_CONFIG',ordinal:1}],coverage:{expectedRecords:0,expectedAttachments:0,expectedRelations:0},environment:{node:process.version,playwright:getPlaywrightVersion(),browser:null,platform:process.platform},cleanup:'NOT_RUN'});
  }
  return await runRecoveryCore(validated.value.base,hooks,validated.value) as RecoveryContractReport;
}

async function runRecoveryCore(rawConfig: CaseConfig, hooks?: RunnerInternalHooks, contract?: ValidatedContract): Promise<RecoveryReport | RecoveryContractReport> {
  const stageTimeoutMs = hooks?.stageTimeoutMs ?? LIMITS.STAGE_TIMEOUT_MS;
  const caseWatchdogMs = hooks?.caseWatchdogMs ?? LIMITS.CASE_WATCHDOG_MS;
  const cleanupGraceMs = hooks?.cleanupGraceMs ?? LIMITS.CLEANUP_GRACE_MS;
  const now = hooks?.now ?? (() => performance.now());

  const stages: Map<ContractStageName, StageStatus> = contract ? createContractStages(contract.kind) : new Map(createInitialStages());
  const findings: ContractFinding[] = [];
  const targetOnly = contract !== undefined && contract.kind !== 'duplicate-import';

  // Safe descriptor-checked caseId extraction inside fail-closed boundary (RT-004 / RT-010)
  let rawCaseId = 'invalid-case-id';
  try {
    rawCaseId = extractSafeCaseId(rawConfig);
  } catch {
    rawCaseId = 'invalid-case-id';
  }

  const environment: EnvironmentInfo = {
    node: process.version,
    playwright: getPlaywrightVersion(),
    browser: null,
    platform: process.platform,
  };

  let coverage: CoverageSummary = {
    expectedRecords: 0,
    expectedAttachments: 0,
    expectedRelations: 0,
  };

  let cleanupStatus: CleanupStatus = 'NOT_RUN';
  function currentReport(caseId: string): RecoveryReport | RecoveryContractReport {
    if (contract) return buildContractReport({kind:contract.kind,duplicatePolicy:contract.duplicatePolicy,caseId,stages,findings,coverage,environment,cleanup:cleanupStatus});
    // The unchanged Phase A branch only emits its original stage and finding types.
    return buildReport({caseId,stages:stages as Map<StageName,StageStatus>,findings:findings as Finding[],coverage,environment,cleanup:cleanupStatus});
  }

  // Stage 1: validate (strict runtime boundary before any resource acquisition; RT-004 / RT-010)
  let validated: ReturnType<typeof validateCaseConfig>;
  try {
    validated = contract ? { ok: true, value: contract.base } : validateCaseConfig(rawConfig);
  } catch {
    validated = { ok: false, reason: 'Configuration validation threw unexpectedly' };
  }
  if (!validated.ok) {
    stages.set('validate', 'UNVERIFIED');
    findings.push({ stage: 'validate', code: 'INVALID_CONFIG', ordinal: 1 });
    return currentReport(rawCaseId);
  }

  const config = validated.value;
  coverage = {
    expectedRecords: config.expected.records.length,
    expectedAttachments: config.expected.attachments.length,
    expectedRelations: config.expected.relations.length,
  };
  stages.set('validate', 'PASS');

  // Monotonic absolute case & stage deadlines (RT-008 / RT-012)
  const caseDeadlineAt = now() + caseWatchdogMs;
  const startStageDeadline = (budgetMs = stageTimeoutMs): number => Math.min(now() + budgetMs, caseDeadlineAt);
  const assertWithinDeadline = (deadlineAt: number): void => {
    if (now() > deadlineAt) {
      throw new StageTimeoutError();
    }
  };

  let workspace: OwnedWorkspace | null = null;
  let guardProxy: LoopbackGuardProxy | null = null;
  let browser: Browser | null = null;
  let sourceContext: BrowserContext | null = null;
  let targetContext: BrowserContext | null = null;
  let sourcePage: Page | null = null;
  let targetPage: Page | null = null;
  let exportSha256: string | null = null;

  // Tracked acquisition and unresolved async operation state (RT-006 / RT-013)
  let finalizing = false;
  let pendingAcquisitions = 0;
  let pendingOperations = 0;
  let lateDisposeFailed = false;
  const lateDisposePromises: Promise<void>[] = [];

  function raceWithDeadline<T>(promise: Promise<T>, deadlineAt: number): Promise<T> {
    const remaining = deadlineAt - now();
    if (remaining <= 0) {
      return Promise.reject(new StageTimeoutError());
    }
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new StageTimeoutError());
      }, remaining);
      promise.then(
        (value) => {
          clearTimeout(timer);
          // Re-check monotonic deadline at settlement (RT-012)
          if (now() > deadlineAt) {
            reject(new StageTimeoutError());
          } else {
            resolve(value);
          }
        },
        (err: unknown) => {
          clearTimeout(timer);
          if (now() > deadlineAt) {
            reject(new StageTimeoutError());
          } else {
            reject(err);
          }
        },
      );
    });
  }

  function runBounded<T>(fn: () => Promise<T>, stageDeadlineAt: number): Promise<T> {
    if (now() >= stageDeadlineAt) {
      return Promise.reject(new StageTimeoutError());
    }
    let rawPromise: Promise<T>;
    try {
      rawPromise = fn();
    } catch (err) {
      if (now() > stageDeadlineAt) {
        return Promise.reject(new StageTimeoutError());
      }
      return Promise.reject(err);
    }

    pendingOperations += 1;
    const settledPromise = Promise.resolve(rawPromise).then(
      (val) => {
        pendingOperations -= 1;
        return val;
      },
      (err: unknown) => {
        pendingOperations -= 1;
        throw err;
      },
    );
    // Always consume late rejections if the operation settles after timeout (RT-013)
    settledPromise.catch(() => {});

    // Check monotonic deadline immediately after synchronous invocation returns (RT-012)
    if (now() > stageDeadlineAt) {
      return Promise.reject(new StageTimeoutError());
    }
    return raceWithDeadline(settledPromise, stageDeadlineAt);
  }

  function acquireTracked<T>(
    factory: () => Promise<T>,
    stageDeadlineAt: number,
    assign: (val: T) => void,
    disposeLate: (val: T) => Promise<void>,
  ): Promise<T> {
    if (now() >= stageDeadlineAt) {
      return Promise.reject(new StageTimeoutError());
    }
    pendingAcquisitions += 1;
    let rawPromise: Promise<T>;
    try {
      rawPromise = factory();
    } catch (err) {
      pendingAcquisitions -= 1;
      if (now() > stageDeadlineAt) {
        return Promise.reject(new StageTimeoutError());
      }
      return Promise.reject(err);
    }
    let timedOut = false;
    const tracked = Promise.resolve(rawPromise).then(
      (val) => {
        pendingAcquisitions -= 1;
        if (finalizing || timedOut) {
          const p = Promise.resolve()
            .then(() => disposeLate(val))
            .catch(() => {
              lateDisposeFailed = true;
            });
          lateDisposePromises.push(p);
        } else {
          assign(val);
        }
        return val;
      },
      (err: unknown) => {
        pendingAcquisitions -= 1;
        throw err;
      },
    );
    // Prevent unhandled rejection if rawPromise settles after timeout
    tracked.catch(() => {});

    if (now() > stageDeadlineAt) {
      timedOut = true;
      return Promise.reject(new StageTimeoutError());
    }
    return raceWithDeadline(tracked, stageDeadlineAt).catch((err: unknown) => {
      if (err instanceof StageTimeoutError) {
        timedOut = true;
      }
      throw err;
    });
  }

  const guardState: NetworkGuardState = { violated: false, recorded: false };
  let lastActiveStage: ContractStageName = targetOnly ? 'target-pristine' : 'source-pristine';

  const checkNetworkPolicy = (stage: ContractStageName): boolean => {
    if (guardState.violated) {
      if (!guardState.recorded) {
        guardState.recorded = true;
        if (stages.get(stage) !== 'FAIL') {
          stages.set(stage, 'UNVERIFIED');
        }
        findings.push({ stage, code: 'NETWORK_POLICY', ordinal: 1 });
      }
      return false;
    }
    return true;
  };

  async function setupRuntime(deadline: number): Promise<void> {
      const wsFactory = hooks?.createWorkspace ?? createOwnedWorkspace;
      await acquireTracked(
        wsFactory,
        deadline,
        (ws) => {
          workspace = ws;
        },
        (ws) => cleanupOwnedWorkspace(ws),
      );

      await acquireTracked(
        () =>
          createLoopbackGuardProxy(
            config.origin,
            () => {
              guardState.violated = true;
            },
            stageTimeoutMs,
          ),
        deadline,
        (p) => {
          guardProxy = p;
        },
        (p) => p.close(),
      );

      // RT-001: explicitly enable Chromium sandbox; never fall back to disabled sandbox
      const browserFactory =
        hooks?.launchBrowser ??
        (() => chromium.launch({ headless: true, chromiumSandbox: true }));
      await acquireTracked(
        browserFactory,
        deadline,
        (b) => {
          browser = b;
          environment.browser = b.version();
        },
        (b) => b.close(),
      );

  }

  async function inspectContractStage(stage: ContractStageName, reload = false): Promise<boolean> {
    lastActiveStage = stage;
    const deadline = startStageDeadline();
    try {
      if (reload) await runBounded(() => targetPage!.reload({waitUntil:'load'}),deadline);
      if (!checkNetworkPolicy(stage)) return false;
      const rawObs = await runBounded(() => config.adapter.inspect(targetPage!),deadline);
      if (!checkNetworkPolicy(stage)) return false;
      const observed = validateObservation(rawObs);
      assertWithinDeadline(deadline);
      if (!observed.ok) {
        stages.set(stage,'UNVERIFIED');
        findings.push({stage,code:'INVALID_OBSERVATION',ordinal:1});
      } else {
        const diffs = compareSnapshots('target-after',config.expected,observed.value);
        // Once a semantic difference has been observed, a later deadline
        // cannot erase the established failure. The timeout still halts work.
        if (diffs.length) { stages.set(stage,'FAIL'); findings.push(...diffs.map(f=>({...f,stage}))); }
        assertWithinDeadline(deadline);
        if (!diffs.length) stages.set(stage,'PASS');
      }
      return true;
    } catch(err) { handleStageError(stage,err); return false; }
  }

  async function attemptContractImport(stage: 'import'|'duplicate-import', outcome: ImportOutcome): Promise<boolean> {
    lastActiveStage = stage;
    const deadline = startStageDeadline();
    let importAttempted = false;
    let outcomeRecorded = false;
    try {
      // Pinned bytes are copied into the owned, fixed artifact path. Verify
      // the exact digest before invoking the real UI, including on second import.
      if(stage==='import' && contract!.backup) {
        const pinned = contract!.backup;
        await runBounded(() => writeFile(workspace!.artifactPath,pinned.bytes,{flag:'wx',mode:0o600}),deadline);
        exportSha256 = pinned.sha256;
      }
      const checked = await runBounded(()=>verifyAndHashArtifact(workspace!.artifactPath,LIMITS.MAX_BACKUP_BYTES),deadline);
      if(exportSha256===null||checked.sha256!==exportSha256) {
        stages.set(stage,'FAIL');findings.push({stage,code:'ARTIFACT_CHANGED',ordinal:1});return false;
      }
      if(!checkNetworkPolicy(stage)) return false;
      importAttempted=true;
      const observed=await runBounded(()=>contract!.attemptImport(targetPage!,workspace!.artifactPath),deadline);
      if(!checkNetworkPolicy(stage))return false;
      assertWithinDeadline(deadline);
      if(observed!=='accepted'&&observed!=='rejected') {stages.set(stage,'UNVERIFIED');findings.push({stage,code:'IMPORT_FAILED',ordinal:1});}
      else if(observed!==outcome) {stages.set(stage,'FAIL');findings.push({stage,code:'IMPORT_OUTCOME_MISMATCH',ordinal:1});}
      else stages.set(stage,'PASS');
      outcomeRecorded=true;
      // Instrumentation may fail after a completed in-budget result; preserve
      // an explicit outcome mismatch, and never run a next operation on hook failure.
      if(hooks?.afterImportHook) await runBounded(()=>hooks.afterImportHook!(workspace!.artifactPath),deadline);
      if(!checkNetworkPolicy(stage))return false;
      assertWithinDeadline(deadline);
      // Explicit bad outcome remains a confirmed failure, but completed
      // operation can still be inspected for independent atomicity evidence.
      return true;
    } catch(err) {
      if(err instanceof StageTimeoutError) {handleStageError(stage,err);return false;}
      if(guardState.violated){checkNetworkPolicy(stage);return false;}
      if(!importAttempted && err instanceof ArtifactTamperedError){stages.set(stage,'FAIL');findings.push({stage,code:'ARTIFACT_CHANGED',ordinal:1});return false;}
      if(stages.get(stage)!=='FAIL') stages.set(stage,'UNVERIFIED');
      if(!findings.some(f=>f.stage===stage&&f.code==='IMPORT_FAILED'&&f.ordinal===1)) findings.push({stage,code:'IMPORT_FAILED',ordinal:1});
      // Only a settled importer exception may be followed by inspection; an
      // exception alone is not evidence of rejection or acceptance. Later
      // infrastructure/hook failure halts and preserves any known finding.
      return importAttempted && !outcomeRecorded;
    }
  }

  try {
    if (!targetOnly) {
    // Stage 2: source-pristine (bounded setup + loopback proxy + guard installation; RT-001/006/008/009/012)
    lastActiveStage = 'source-pristine';
    const sourcePristineEnd = startStageDeadline(hooks?.sourcePristineTimeoutMs);
    try {
      await setupRuntime(sourcePristineEnd);

      const srcCtx = await acquireTracked(
        () =>
          browser!.newContext({
            acceptDownloads: true,
            serviceWorkers: 'block',
            proxy: { server: guardProxy!.serverUrl, bypass: '<-loopback>' },
          }),
        sourcePristineEnd,
        (ctx) => {
          sourceContext = ctx;
        },
        (ctx) => ctx.close(),
      );

      await runBounded(
        () =>
          installContextGuards(
            srcCtx,
            config.origin,
            guardState,
            (p) => sourcePage === null || p === sourcePage,
          ),
        sourcePristineEnd,
      );

      sourcePage = await runBounded(() => srcCtx.newPage(), sourcePristineEnd);
      installPageGuards(sourcePage, config.origin, guardState);

      await runBounded(
        () => sourcePage!.goto(config.origin, { waitUntil: 'load' }),
        sourcePristineEnd,
      );
      if (!checkNetworkPolicy('source-pristine')) {
        return finalize();
      }
      const pristine = await runBounded(
        () => config.adapter.assertPristine(sourcePage!),
        sourcePristineEnd,
      );
      if (!checkNetworkPolicy('source-pristine')) {
        return finalize();
      }
      if (typeof pristine !== 'boolean') {
        stages.set('source-pristine', 'UNVERIFIED');
        findings.push({ stage: 'source-pristine', code: 'INVALID_OBSERVATION', ordinal: 1 });
        return finalize();
      }
      if (!pristine) {
        stages.set('source-pristine', 'FAIL');
        findings.push({ stage: 'source-pristine', code: 'SOURCE_NOT_PRISTINE', ordinal: 1 });
        return finalize();
      }
      // The trusted adapter's readiness/pristine claim is necessary but not
      // sufficient: cross-check the independent semantic state before seed,
      // just as we do before import. Never repair or seed a populated source.
      const rawSourceObs = await runBounded(
        () => config.adapter.inspect(sourcePage!),
        sourcePristineEnd,
      );
      if (!checkNetworkPolicy('source-pristine')) {
        return finalize();
      }
      const sourceObsRes = validateObservation(rawSourceObs);
      assertWithinDeadline(sourcePristineEnd);
      if (!sourceObsRes.ok) {
        stages.set('source-pristine', 'UNVERIFIED');
        findings.push({ stage: 'source-pristine', code: 'INVALID_OBSERVATION', ordinal: 1 });
        return finalize();
      }
      if (!isObservationEmpty(sourceObsRes.value)) {
        stages.set('source-pristine', 'FAIL');
        findings.push({ stage: 'source-pristine', code: 'SOURCE_NOT_PRISTINE', ordinal: 1 });
        return finalize();
      }
      assertWithinDeadline(sourcePristineEnd);
      stages.set('source-pristine', 'PASS');
    } catch (err) {
      handleStageError('source-pristine', err);
      return finalize();
    }

    // Stage 3: seed
    lastActiveStage = 'seed';
    const seedEnd = startStageDeadline();
    try {
      await runBounded(() => config.adapter.seed(sourcePage!), seedEnd);
      if (!checkNetworkPolicy('seed')) {
        return finalize();
      }
      assertWithinDeadline(seedEnd);
      stages.set('seed', 'PASS');
    } catch (err) {
      handleStageError('seed', err);
      return finalize();
    }

    // Stage 4: source-before
    lastActiveStage = 'source-before';
    const sourceBeforeEnd = startStageDeadline();
    try {
      const rawObs = await runBounded(() => config.adapter.inspect(sourcePage!), sourceBeforeEnd);
      if (!checkNetworkPolicy('source-before')) {
        return finalize();
      }
      const obsRes = validateObservation(rawObs);
      assertWithinDeadline(sourceBeforeEnd);
      if (!obsRes.ok) {
        stages.set('source-before', 'UNVERIFIED');
        findings.push({ stage: 'source-before', code: 'INVALID_OBSERVATION', ordinal: 1 });
        return finalize();
      }
      const diffs = compareSnapshots('source-before', config.expected, obsRes.value);
      if (diffs.length > 0) {
        stages.set('source-before', 'FAIL');
        findings.push(...diffs);
      }
      // A completed mismatch is confirmed evidence, but a comparison that
      // crosses its deadline must also record TIMEOUT and stop later work.
      assertWithinDeadline(sourceBeforeEnd);
      if (diffs.length > 0) return finalize();
      stages.set('source-before', 'PASS');
    } catch (err) {
      handleStageError('source-before', err);
      return finalize();
    }

    // Stage 5: export
    lastActiveStage = 'export';
    const exportEnd = startStageDeadline();
    try {
      const download: Download = await runBounded(
        () => config.adapter.exportBackup(sourcePage!),
        exportEnd,
      );
      if (!checkNetworkPolicy('export')) {
        return finalize();
      }
      if (!download || typeof download.saveAs !== 'function' || typeof download.failure !== 'function') {
        stages.set('export', 'UNVERIFIED');
        findings.push({ stage: 'export', code: 'EXPORT_FAILED', ordinal: 1 });
        return finalize();
      }
      const failure = await runBounded(() => download.failure(), exportEnd);
      if (failure !== null) {
        stages.set('export', 'UNVERIFIED');
        findings.push({ stage: 'export', code: 'EXPORT_FAILED', ordinal: 1 });
        return finalize();
      }
      // Always save to fixed owned destination path, ignoring suggestedFilename()
      await runBounded(() => download.saveAs(workspace!.artifactPath), exportEnd);
      const verified = await runBounded(
        () => verifyAndHashArtifact(workspace!.artifactPath, LIMITS.MAX_BACKUP_BYTES),
        exportEnd,
      );
      exportSha256 = verified.sha256;
      if (!checkNetworkPolicy('export')) {
        return finalize();
      }
      assertWithinDeadline(exportEnd);
      stages.set('export', 'PASS');
    } catch (err) {
      if (err instanceof StageTimeoutError) {
        stages.set('export', 'UNVERIFIED');
        findings.push({ stage: 'export', code: 'TIMEOUT', ordinal: 1 });
      } else if (guardState.violated) {
        checkNetworkPolicy('export');
      } else {
        stages.set('export', 'UNVERIFIED');
        findings.push({ stage: 'export', code: 'EXPORT_FAILED', ordinal: 1 });
      }
      return finalize();
    }

    }
    // Stage 6: target-pristine (separate fresh BrowserContext, shared absolute stage deadline)
    lastActiveStage = 'target-pristine';
    const targetPristineEnd = startStageDeadline();
    try {
      if (targetOnly) await setupRuntime(targetPristineEnd);
      const dstCtx = await acquireTracked(
        () =>
          browser!.newContext({
            acceptDownloads: false,
            serviceWorkers: 'block',
            proxy: { server: guardProxy!.serverUrl, bypass: '<-loopback>' },
          }),
        targetPristineEnd,
        (ctx) => {
          targetContext = ctx;
        },
        (ctx) => ctx.close(),
      );

      await runBounded(
        () =>
          installContextGuards(
            dstCtx,
            config.origin,
            guardState,
            (p) => targetPage === null || p === targetPage,
          ),
        targetPristineEnd,
      );

      targetPage = await runBounded(() => dstCtx.newPage(), targetPristineEnd);
      installPageGuards(targetPage, config.origin, guardState);

      await runBounded(
        () => targetPage!.goto(config.origin, { waitUntil: 'load' }),
        targetPristineEnd,
      );
      if (!checkNetworkPolicy('target-pristine')) {
        return finalize();
      }
      const pristine = await runBounded(
        () => config.adapter.assertPristine(targetPage!),
        targetPristineEnd,
      );
      if (!checkNetworkPolicy('target-pristine')) {
        return finalize();
      }
      // Match source-pristine: a completed explicit false is confirmed
      // evidence. An unavailable inspector must not erase that evidence.
      if (typeof pristine !== 'boolean') {
        stages.set('target-pristine', 'UNVERIFIED');
        findings.push({ stage: 'target-pristine', code: 'INVALID_OBSERVATION', ordinal: 1 });
        return finalize();
      }
      if (!pristine) {
        stages.set('target-pristine', 'FAIL');
        findings.push({ stage: 'target-pristine', code: 'TARGET_NOT_PRISTINE', ordinal: 1 });
        return finalize();
      }
      // The true claim still requires a separate empty-state observation.
      const rawTargetObs = await runBounded(
        () => config.adapter.inspect(targetPage!),
        targetPristineEnd,
      );
      if (!checkNetworkPolicy('target-pristine')) {
        return finalize();
      }
      const targetObsRes = validateObservation(rawTargetObs);
      assertWithinDeadline(targetPristineEnd);
      if (!targetObsRes.ok) {
        stages.set('target-pristine', 'UNVERIFIED');
        findings.push({ stage: 'target-pristine', code: 'INVALID_OBSERVATION', ordinal: 1 });
        return finalize();
      }
      if (!isObservationEmpty(targetObsRes.value)) {
        stages.set('target-pristine', 'FAIL');
        findings.push({ stage: 'target-pristine', code: 'TARGET_NOT_PRISTINE', ordinal: 1 });
        return finalize();
      }
      assertWithinDeadline(targetPristineEnd);
      stages.set('target-pristine', 'PASS');
    } catch (err) {
      handleStageError('target-pristine', err);
      return finalize();
    }

    if(contract?.kind==='malformed-rejection') {
      lastActiveStage='target-seed'; const deadline=startStageDeadline();
      try {
        await runBounded(()=>config.adapter.seed(targetPage!),deadline);
        if(!checkNetworkPolicy('target-seed'))return finalize();
        assertWithinDeadline(deadline); stages.set('target-seed','PASS');
      } catch(err){handleStageError('target-seed',err);return finalize();}
      if(!await inspectContractStage('target-before') || stages.get('target-before')!=='PASS')return finalize();
    }
    if(contract) {
      if(!await attemptContractImport('import',contract.kind==='malformed-rejection'?'rejected':'accepted'))return finalize();
    } else {
    // Stage 7: import
    lastActiveStage = 'import';
    const importEnd = startStageDeadline();
    try {
      await runBounded(
        () => config.adapter.importBackup(targetPage!, workspace!.artifactPath),
        importEnd,
      );
      if (hooks?.afterImportHook) {
        await runBounded(() => hooks.afterImportHook!(workspace!.artifactPath), importEnd);
      }
      if (!checkNetworkPolicy('import')) {
        return finalize();
      }
      assertWithinDeadline(importEnd);
      stages.set('import', 'PASS');
    } catch (err) {
      if (err instanceof StageTimeoutError) {
        stages.set('import', 'UNVERIFIED');
        findings.push({ stage: 'import', code: 'TIMEOUT', ordinal: 1 });
      } else if (guardState.violated) {
        checkNetworkPolicy('import');
      } else {
        stages.set('import', 'UNVERIFIED');
        findings.push({ stage: 'import', code: 'IMPORT_FAILED', ordinal: 1 });
      }
      return finalize();
    }

    }
    // Stage 8: target-after
    lastActiveStage = 'target-after';
    const targetAfterEnd = startStageDeadline();
    try {
      const rawObs = await runBounded(() => config.adapter.inspect(targetPage!), targetAfterEnd);
      if (!checkNetworkPolicy('target-after')) {
        return finalize();
      }
      const obsRes = validateObservation(rawObs);
      assertWithinDeadline(targetAfterEnd);
      if (!obsRes.ok) {
        stages.set('target-after', 'UNVERIFIED');
        findings.push({ stage: 'target-after', code: 'INVALID_OBSERVATION', ordinal: 1 });
      } else {
        const diffs = compareSnapshots('target-after', config.expected, obsRes.value);
        if (diffs.length > 0) {
          stages.set('target-after', 'FAIL');
          findings.push(...diffs);
        }
        assertWithinDeadline(targetAfterEnd);
        if (diffs.length === 0) stages.set('target-after', 'PASS');
      }
    } catch (err) {
      handleStageError('target-after', err);
      return finalize();
    }

    // Stage 9: target-reload
    lastActiveStage = 'target-reload';
    const targetReloadEnd = startStageDeadline();
    try {
      await runBounded(
        () => targetPage!.reload({ waitUntil: 'load' }),
        targetReloadEnd,
      );
      if (!checkNetworkPolicy('target-reload')) {
        return finalize();
      }
      const rawObs = await runBounded(() => config.adapter.inspect(targetPage!), targetReloadEnd);
      if (!checkNetworkPolicy('target-reload')) {
        return finalize();
      }
      const obsRes = validateObservation(rawObs);
      assertWithinDeadline(targetReloadEnd);
      if (!obsRes.ok) {
        stages.set('target-reload', 'UNVERIFIED');
        findings.push({ stage: 'target-reload', code: 'INVALID_OBSERVATION', ordinal: 1 });
      } else {
        const diffs = compareSnapshots('target-reload', config.expected, obsRes.value);
        if (diffs.length > 0) {
          stages.set('target-reload', 'FAIL');
          findings.push(...diffs);
        }
        assertWithinDeadline(targetReloadEnd);
        if (diffs.length === 0) stages.set('target-reload', 'PASS');
      }
    } catch (err) {
      handleStageError('target-reload', err);
      return finalize();
    }

    if(contract?.kind==='duplicate-import') {
      // Never attempt a duplicate when initial import or independent reload
      // has not established the expected restored state.
      if(stages.get('import')!=='PASS'||stages.get('target-after')!=='PASS'||stages.get('target-reload')!=='PASS')return finalize();
      if(!await attemptContractImport('duplicate-import',contract.duplicatePolicy==='reject'?'rejected':'accepted'))return finalize();
      if(!await inspectContractStage('duplicate-after'))return finalize();
      if(!await inspectContractStage('duplicate-reload',true))return finalize();
    }
    if(!targetOnly) {
    // Stage 10: source-after (original context still open)
    lastActiveStage = 'source-after';
    const sourceAfterEnd = startStageDeadline();
    try {
      const rawObs = await runBounded(() => config.adapter.inspect(sourcePage!), sourceAfterEnd);
      if (!checkNetworkPolicy('source-after')) {
        return finalize();
      }
      const obsRes = validateObservation(rawObs);
      assertWithinDeadline(sourceAfterEnd);
      if (!obsRes.ok) {
        stages.set('source-after', 'UNVERIFIED');
        findings.push({ stage: 'source-after', code: 'INVALID_OBSERVATION', ordinal: 1 });
      } else {
        const diffs = compareSnapshots('source-after', config.expected, obsRes.value);
        if (diffs.length > 0) {
          stages.set('source-after', 'FAIL');
          findings.push(...diffs);
        }
        assertWithinDeadline(sourceAfterEnd);
        if (diffs.length === 0) stages.set('source-after', 'PASS');
      }
      if (hooks?.afterSourceAfterHook) {
        await runBounded(
          () =>
            hooks.afterSourceAfterHook!(() => {
              guardState.violated = true;
            }),
          sourceAfterEnd,
        );
      }
    } catch (err) {
      handleStageError('source-after', err);
      return finalize();
    }

    }
    // Stage 11: artifact-integrity (RT-007: distinguish proven corruption vs timeout/FS error)
    lastActiveStage = 'artifact-integrity';
    const artifactEnd = startStageDeadline();
    try {
      if (hooks?.beforeArtifactVerifyHook) {
        await runBounded(() => hooks.beforeArtifactVerifyHook!(workspace!.artifactPath), artifactEnd);
      }
      const rechecked = await runBounded(
        () => verifyAndHashArtifact(workspace!.artifactPath, LIMITS.MAX_BACKUP_BYTES),
        artifactEnd,
      );
      if (exportSha256 === null || rechecked.sha256 !== exportSha256) {
        stages.set('artifact-integrity', 'FAIL');
        findings.push({ stage: 'artifact-integrity', code: 'ARTIFACT_CHANGED', ordinal: 1 });
      } else {
        assertWithinDeadline(artifactEnd);
        stages.set('artifact-integrity', 'PASS');
      }
    } catch (err) {
      if (err instanceof StageTimeoutError) {
        stages.set('artifact-integrity', 'UNVERIFIED');
        findings.push({ stage: 'artifact-integrity', code: 'TIMEOUT', ordinal: 1 });
      } else if (err instanceof ArtifactTamperedError) {
        stages.set('artifact-integrity', 'FAIL');
        findings.push({ stage: 'artifact-integrity', code: 'ARTIFACT_CHANGED', ordinal: 1 });
      } else {
        stages.set('artifact-integrity', 'UNVERIFIED');
        findings.push({ stage: 'artifact-integrity', code: 'INTERNAL_ERROR', ordinal: 1 });
      }
    }

    return finalize();
  } catch (err) {
    handleStageError(lastActiveStage, err);
    return finalize();
  }

  function handleStageError(stage: ContractStageName, err: unknown): void {
    if (err instanceof StageTimeoutError) {
      if (stages.get(stage) !== 'FAIL') {
        stages.set(stage, 'UNVERIFIED');
      }
      findings.push({ stage, code: 'TIMEOUT', ordinal: 1 });
    } else if (guardState.violated) {
      checkNetworkPolicy(stage);
    } else {
      if (stages.get(stage) !== 'FAIL') {
        stages.set(stage, 'UNVERIFIED');
      }
      findings.push({ stage, code: 'INTERNAL_ERROR', ordinal: 1 });
    }
  }

  async function finalize(): Promise<RecoveryReport | RecoveryContractReport> {
    finalizing = true;
    // Stage 12: cleanup
    let cleanupFailed = false;
    const cleanupDeadlineAt = now() + cleanupGraceMs;

    const runCleanup = async (): Promise<void> => {
      if (targetContext) {
        try {
          await targetContext.close();
        } catch {
          cleanupFailed = true;
        }
        targetContext = null;
      }
      if (sourceContext) {
        try {
          await sourceContext.close();
        } catch {
          cleanupFailed = true;
        }
        sourceContext = null;
      }
      if (browser) {
        try {
          await browser.close();
        } catch {
          cleanupFailed = true;
        }
        browser = null;
      }
      if (guardProxy) {
        try {
          await guardProxy.close();
        } catch {
          cleanupFailed = true;
        }
        guardProxy = null;
      }
      if (workspace) {
        try {
          await cleanupOwnedWorkspace(workspace);
        } catch {
          cleanupFailed = true;
        }
        workspace = null;
      }
      if (lateDisposePromises.length > 0) {
        await Promise.allSettled(lateDisposePromises);
      }
      // Yield one macrotask so promises aborted by context/browser close can settle cleanly
      if (pendingOperations > 0) {
        await new Promise<void>((r) => setTimeout(r, 0));
      }
      if (hooks?.forceCleanupError) {
        cleanupFailed = true;
      }
    };

    try {
      await raceWithDeadline(runCleanup(), cleanupDeadlineAt);
    } catch {
      cleanupFailed = true;
    }

    // RT-006 / RT-013: if any resource acquisition OR bounded async operation remains unresolved
    // or late disposal failed, cleanup MUST be UNCERTAIN — never claim cleanup OK.
    if (pendingAcquisitions > 0 || pendingOperations > 0 || lateDisposeFailed) {
      cleanupFailed = true;
    }

    // RT-008: reconcile any late-arriving network-policy violation before building final report
    if (guardState.violated && !guardState.recorded) {
      guardState.recorded = true;
      if (stages.get(lastActiveStage) === 'PASS' || stages.get(lastActiveStage) === 'NOT_RUN') {
        stages.set(lastActiveStage, 'UNVERIFIED');
      }
      findings.push({ stage: lastActiveStage, code: 'NETWORK_POLICY', ordinal: 1 });
    }

    if (cleanupFailed) {
      cleanupStatus = 'UNCERTAIN';
      stages.set('cleanup', 'UNVERIFIED');
      findings.push({ stage: 'cleanup', code: 'CLEANUP_FAILED', ordinal: 1 });
    } else {
      cleanupStatus = 'OK';
      stages.set('cleanup', 'PASS');
    }

    return currentReport(config.id);
  }
}

/**
 * Execute a full recovery contract check against a local synthetic application.
 */
export async function runRecovery(config: CaseConfig): Promise<RecoveryReport> {
  return runRecoveryInternal(config);
}
