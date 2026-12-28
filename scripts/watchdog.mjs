import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { assertValidReportSchema, verdictToExitCode } from 'roundtrip-sdk';

const ALLOWED_MODES = new Set(['healthy', 'drop-record', 'corrupt-attachment']);
const STDOUT_MAX = 256 * 1024;
const STDERR_MAX = 64 * 1024;
const DEFAULT_DEADLINE = 90_000;
const DRAIN_MS = 1_000;

function incomplete(reason, detail = {}) {
  return { schemaVersion: 1, kind: 'fixture-supervision', verdict: 'UNVERIFIED',
    reason, cleanup: 'UNCERTAIN', ...detail, exitCode: 2 };
}

// The executable and path are fixed by this module; never supplied by an adapter or CLI.
async function superviseOwned(worker, args, deadlineMs, testEnvironment = undefined) {
  if (process.platform !== 'linux') return incomplete('PROCESS_GROUP_UNSUPPORTED');
  if (!Number.isSafeInteger(deadlineMs) || deadlineMs < 50 || deadlineMs > DEFAULT_DEADLINE) {
    return incomplete('INVALID_DEADLINE');
  }
  const start = performance.now();
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(process.execPath, [fileURLToPath(worker), ...args], {
        shell: false, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
        ...(testEnvironment === undefined ? {} : { env: testEnvironment }),
      });
    } catch {
      resolve(incomplete('WORKER_START_FAILED')); return;
    }
    let stdoutBytes = 0, stderrBytes = 0;
    const chunks = [];
    let settled = false, exited = false, stopReason = null, groupSignalSent = false;
    let deadlineTimer, drainTimer;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadlineTimer); clearTimeout(drainTimer);
      resolve(result);
    };
    const stop = (reason) => {
      if (stopReason !== null || settled) return;
      stopReason = reason;
      // Only signal the fresh process group created by this spawn while its
      // owned leader has not exited. Never accept a PID from caller or child.
      if (!exited && child.exitCode === null && child.signalCode === null &&
          Number.isSafeInteger(child.pid) && child.pid > 1) {
        try { process.kill(-child.pid, 'SIGKILL'); groupSignalSent = true; }
        catch { /* No claim that the group was killed; cleanup stays uncertain. */ }
      }
      // A process retaining inherited pipes must not prevent timely return.
      drainTimer = setTimeout(() => {
        child.stdout?.destroy(); child.stderr?.destroy();
        if (!exited) child.unref();
        finish(incomplete(stopReason, { groupSignalSent, streamsClosed: false }));
      }, DRAIN_MS);
    };
    child.once('error', () => {
      stop('WORKER_START_FAILED');
    });
    child.stdout?.on('data', chunk => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > STDOUT_MAX) { stop('OUTPUT_LIMIT'); return; }
      if (stopReason === null) chunks.push(Buffer.from(chunk));
    });
    child.stderr?.on('data', chunk => {
      stderrBytes += chunk.length;
      if (stderrBytes > STDERR_MAX) stop('OUTPUT_LIMIT');
    });
    child.once('exit', () => { exited = true; });
    child.once('close', (code, signal) => {
      exited = true;
      if (stopReason !== null) {
        finish(incomplete(stopReason, { groupSignalSent, streamsClosed: true })); return;
      }
      if (performance.now() - start >= deadlineMs) {
        finish(incomplete('WATCHDOG_TIMEOUT', { groupSignalSent: false, streamsClosed: true })); return;
      }
      if (signal !== null || code === null) {
        finish(incomplete('WORKER_EXIT_INVALID')); return;
      }
      try {
        const report = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        assertValidReportSchema(report);
        if (verdictToExitCode(report.verdict) !== code) {
          finish(incomplete('WORKER_EXIT_MISMATCH')); return;
        }
        finish({ schemaVersion: 1, kind: 'fixture-supervision', verdict: report.verdict,
          reason: 'WORKER_REPORT_VALIDATED', cleanup: report.cleanup, report, exitCode: code });
      } catch {
        finish(incomplete('WORKER_REPORT_INVALID'));
      }
    });
    deadlineTimer = setTimeout(() => stop('WATCHDOG_TIMEOUT'), Math.max(0, deadlineMs - (performance.now() - start)));
  });
}

export async function superviseFixture(mode, deadlineMs = DEFAULT_DEADLINE) {
  if (!ALLOWED_MODES.has(mode)) return incomplete('INVALID_FIXTURE');
  const result = await superviseOwned(new URL('./packed-example.mjs', import.meta.url), [mode], deadlineMs);
  if (result.report !== undefined && result.report.caseId !== `example-${mode}`) {
    return incomplete('WORKER_REPORT_MISMATCH');
  }
  return result;
}

// Local-only focused tests: the worker is a fixed sibling file and never packed.
export async function superviseOwnedTestFixture(deadlineMs, witnessDir, mode = 'hang') {
  if (!['hang','oversize','invalid'].includes(mode)) return incomplete('INVALID_FIXTURE');
  return superviseOwned(new URL('./watchdog-test-worker.mjs', import.meta.url), [mode], deadlineMs,
    { ...process.env, ROUNDTRIP_TEST_WITNESS: witnessDir });
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const result = process.argv.length > 3
    ? incomplete('INVALID_FIXTURE')
    : await superviseFixture(process.argv[2] ?? 'healthy');
  process.stdout.write(JSON.stringify(result) + '\n');
  process.exitCode = result.exitCode;
}
