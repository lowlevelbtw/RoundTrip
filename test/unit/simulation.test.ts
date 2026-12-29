import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

test('fixed-seed synthetic simulation smoke (4,000 generated cases)', { timeout: 60_000 }, () => {
  const script = fileURLToPath(new URL('../../../scripts/simulation.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [script], {
    env: { ...process.env, SIM_LIMIT: '1000' },
    encoding: 'utf8',
    timeout: 55_000,
    maxBuffer: 1024 * 1024,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const finalLine = result.stdout.trim().split(/\r?\n/).at(-1);
  assert.ok(finalLine);
  const summary: unknown = JSON.parse(finalLine);
  assert.ok(summary && typeof summary === 'object');
  assert.equal(Reflect.get(summary, 'totalCases'), 4000);
  assert.equal(Reflect.get(summary, 'failures'), 0);
  assert.equal(Reflect.get(summary, 'seed'), '0xf479a213');
  assert.equal(Reflect.get(summary, 'sequenceSha256'), '0b72187e5b51ed0369454d12f7f2d7a17945f078336b8208782a67d18e4a38bd');
});
