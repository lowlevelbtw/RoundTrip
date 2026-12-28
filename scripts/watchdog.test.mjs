import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { performance } from 'node:perf_hooks';
import { superviseFixture, superviseOwnedTestFixture } from './watchdog.mjs';

test('only fixed fixture modes; non-Linux process-tree support is explicitly unavailable', async () => {
  assert.equal((await superviseFixture('arbitrary')).reason, 'INVALID_FIXTURE');
  if (process.platform !== 'linux') {
    const result = await superviseFixture('healthy');
    assert.equal(result.reason, 'PROCESS_GROUP_UNSUPPORTED');
    assert.equal(result.verdict, 'UNVERIFIED');
    assert.equal(result.exitCode, 2);
  }
});
test('owned synchronous-hang worker and inherited descendant stop at hard deadline', { skip: process.platform !== 'linux' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'roundtrip-watchdog-'));
  try {
    const start = performance.now();
    const res = await superviseOwnedTestFixture(3_000, dir);
    assert.equal(res.reason, 'WATCHDOG_TIMEOUT');
    assert.equal(res.verdict, 'UNVERIFIED');
    assert.equal(res.exitCode, 2);
    assert.equal(res.cleanup, 'UNCERTAIN');
    assert.equal(res.groupSignalSent, true);
    assert.equal(res.streamsClosed, true);
    assert.ok(performance.now() - start < 7_000);
    assert.match(await readFile(join(dir, 'leader'), 'utf8'), /^\d+$/);
    assert.match(await readFile(join(dir, 'descendant'), 'utf8'), /^\d+$/);
    const beat = await readFile(join(dir, 'heartbeat'), 'utf8');
    assert.match(beat, /^[1-9]\d*$/, 'descendant completed at least one heartbeat');
    await delay(250);
    assert.equal(await readFile(join(dir, 'heartbeat'), 'utf8'), beat, 'descendant no longer writes');
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test('oversized and forged child stdout never yield PASS', { skip: process.platform !== 'linux' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'roundtrip-watchdog-'));
  try {
    const oversized = await superviseOwnedTestFixture(3_000, dir, 'oversize');
    assert.equal(oversized.reason, 'OUTPUT_LIMIT');
    assert.equal(oversized.exitCode, 2);
    assert.equal(oversized.verdict, 'UNVERIFIED');
    const forged = await superviseOwnedTestFixture(3_000, dir, 'invalid');
    assert.equal(forged.reason, 'WORKER_REPORT_INVALID');
    assert.equal(forged.exitCode, 2);
    assert.equal(forged.verdict, 'UNVERIFIED');
  } finally { await rm(dir, { recursive: true, force: true }); }
});
