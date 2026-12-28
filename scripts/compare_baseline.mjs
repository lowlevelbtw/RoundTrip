/** Original value-proposition comparison on three fixed synthetic fixture modes. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';

const cases = [
  ['healthy', 0, 'PASS', null, null],
  ['drop-record', 1, 'FAIL', 'RECORDS_DIFFER', 'MISSING_RECORD'],
  ['corrupt-attachment', 1, 'FAIL', 'ATTACHMENT_HASH_DIFFERS', 'ATTACHMENT_MISMATCH'],
];
function run(script, mode) {
  const start = performance.now();
  const result = spawnSync(process.execPath, [resolve(script), mode], {
    encoding: 'utf8', timeout: 120000, maxBuffer: 1024 * 1024,
  });
  assert.ok(!result.error, 'Example process did not run');
  return { ...result, elapsedMs: Math.round(performance.now() - start) };
}
const results = [];
for (const [mode, exit, verdict, baselineCode, sdkCode] of cases) {
  const baseline = run('build/examples/plain-playwright-baseline.js', mode);
  const sdk = run('build/examples/run.js', mode);
  assert.equal(baseline.status, exit, `Plain baseline ${mode}`);
  assert.equal(sdk.status, exit, `SDK ${mode}`);
  assert.equal((baselineCode ? baseline.stderr : baseline.stdout).trim(),
    `PLAIN_PLAYWRIGHT_BASELINE: ${verdict}${baselineCode ? ' ' + baselineCode : ''}`);
  const report = JSON.parse(sdk.stdout);
  assert.equal(report.verdict, verdict);
  assert.ok(report.environment.browser, 'Real browser evidence is required');
  if (sdkCode) assert.ok(report.findings.some(f => f.code === sdkCode));
  else assert.equal(report.findingCount, 0);
  results.push({mode, baseline: {exit, verdict, code: baselineCode, elapsedMs: baseline.elapsedMs},
    sdk: {exit, verdict, requiredCode: sdkCode, elapsedMs: sdk.elapsedMs, environment: report.environment,
      stages: report.stages.map(s => ({name:s.name,status:s.status}))}});
}
const lineCount = path => readFileSync(path,'utf8').trimEnd().split('\n').length;
console.log(JSON.stringify({ scope: 'one controlled fixture app; authoring footprint and observed execution, not a performance or market claim',
  sourceLines: {baseline:lineCount('examples/plain-playwright-baseline.ts'), sdkRunner:lineCount('examples/run.ts'),
    sdkAdapter:lineCount('examples/fixture-app/adapter.ts')}, results }));
