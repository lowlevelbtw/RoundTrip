/** Installed tarball consumer gate (T32). A real browser PASS is a separate required verdict. */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, writeFile, rm, mkdir, copyFile } from 'node:fs/promises';
import { join, dirname, resolve, basename, isAbsolute } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const installOnly = process.argv[2] === '--install-only' && process.argv.length === 3;
if (process.argv.length > 3 || (process.argv.length === 3 && !installOnly)) {
  console.error('Usage: npm run test:consumer [-- --install-only]');
  process.exit(2);
}
const previewOutput = process.env.PREVIEW_ARTIFACT_DIR;
if (previewOutput && (installOnly || !isAbsolute(previewOutput))) {
  console.error('Preview output requires a new absolute directory and the full browser consumer gate.');
  process.exit(2);
}
const npmCLI = process.env.npm_execpath;
if (!npmCLI || !isAbsolute(npmCLI) || basename(npmCLI) !== 'npm-cli.js') {
  console.error('Use npm run test:consumer to select the trusted local npm CLI.');
  process.exit(2);
}
const cache = resolve(ROOT, process.env.ROUNDTRIP_NPM_CACHE || '.npm-cache');
const work = await mkdtemp(join(tmpdir(), 'roundtrip-packed-consumer-'));
const consumer = join(work, 'consumer');
const result = {
  schemaVersion: 1, kind: 'installed-tarball-consumer',
  package: null, install: 'NOT_RUN', typecheck: 'NOT_RUN', sdkSmoke: 'NOT_RUN',
  browser: 'NOT_RUN', cleanup: 'UNCERTAIN', error: null,
};
let exit = 2;
function command(args, cwd, timeout = 120_000) {
  return spawnSync(process.execPath, args, {
    cwd, shell: false, encoding: 'utf8', timeout, killSignal: 'SIGKILL',
    maxBuffer: 1024 * 1024, env: { ...process.env, PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1' },
  });
}
function requireSuccess(run, stage) {
  if (run.error || run.status !== 0) {
    result.error = stage + (run.error ? '_PROCESS_ERROR' : '_EXIT_' + run.status);
    throw new Error(stage);
  }
}
try {
  await mkdir(consumer);
  const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'));
  if (pkg.private !== true) throw new Error('PRIVATE_PACKAGE_GUARD');
  const packed = command([npmCLI, 'pack', '--json', '--ignore-scripts', '--pack-destination', work], ROOT);
  requireSuccess(packed, 'PACK');
  const info = JSON.parse(packed.stdout)[0];
  if (info.name !== pkg.name || info.version !== pkg.version ||
      basename(info.filename) !== info.filename || !Array.isArray(info.files)) throw new Error('PACK_METADATA');
  const paths = new Set(info.files.map(x => x.path));
  const required = [
    'package.json', 'LICENSE', 'README.md', 'assets/roundtrip-hero.webp', 'dist/index.js', 'dist/index.d.ts',
    'dist/contract-runner.js', 'dist/contract-runner.d.ts', 'dist/contract-types.d.ts', 'dist/contract-report.js',
    'schemas/recovery-report-v1.json', 'schemas/contract-report-v1.json', 'docs/DEPENDENCIES.md',
    'build/examples/fixture-app/phaseb-adapter.js', 'examples/fixture-app/phaseb-import.mjs',
    'fixtures/phaseb/manifest.json', 'fixtures/phaseb/historical/manifest.json',
    'fixtures/phaseb/historical/backup-v1.json', 'fixtures/phaseb/historical/expected.json',
    'build/examples/fixture-app/adapter.js', 'build/examples/fixture-app/server.js',
    'examples/fixture-app/app.html', 'fixtures/expected/expected.json',
    'fixtures/expected/attachment.bin', 'scripts/packed-example.mjs', 'scripts/watchdog.mjs',
  ];
  if (required.some(path => !paths.has(path)) || [...paths].some(path =>
    /(^|\/)(?:node_modules|\.git|test|src|evidence)(\/|$)/.test(path) ||
    /^examples\/.*\.ts$/.test(path) || path.includes('..') || path.startsWith('/'))) {
    throw new Error('PACK_INVENTORY');
  }
  const tarball = join(work, info.filename);
  const bytes = await readFile(tarball);
  result.package = { name: info.name, version: info.version, files: paths.size,
    bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  // Derive a clean consumer lock from the exact pinned dependency graph, not
  // an unpinned registry packument. npm ci still verifies tarball integrity and
  // installs an independent node_modules from the actual local tarball.
  const localTarball = `file:${info.filename}`;
  const integrity = 'sha512-' + createHash('sha512').update(bytes).digest('base64');
  if (info.integrity !== integrity) throw new Error('PACK_INTEGRITY');
  await copyFile(tarball, join(consumer, info.filename));
  const consumerPkg = { name: 'roundtrip-packed-consumer', version: '0.0.0', private: true, type: 'module',
    dependencies: { 'roundtrip-sdk': localTarball }, devDependencies: pkg.devDependencies };
  const sourceLock = JSON.parse(await readFile(join(ROOT, 'package-lock.json'), 'utf8'));
  if (sourceLock.lockfileVersion !== 3 || sourceLock.packages['']?.version !== pkg.version ||
      JSON.stringify(sourceLock.packages['']?.dependencies) !== JSON.stringify(pkg.dependencies) ||
      JSON.stringify(sourceLock.packages['']?.devDependencies) !== JSON.stringify(pkg.devDependencies)) {
    throw new Error('SOURCE_LOCK_MISMATCH');
  }
  const consumerLock = { name: consumerPkg.name, version: consumerPkg.version, lockfileVersion: 3, requires: true,
    packages: { ...sourceLock.packages, '': {
      name: consumerPkg.name, version: consumerPkg.version, dependencies: consumerPkg.dependencies,
      devDependencies: consumerPkg.devDependencies,
    }, 'node_modules/roundtrip-sdk': {
      version: pkg.version, resolved: localTarball, integrity,
      dependencies: pkg.dependencies, engines: pkg.engines, license: pkg.license,
    } } };
  await writeFile(join(consumer, 'package.json'), JSON.stringify(consumerPkg));
  await writeFile(join(consumer, 'package-lock.json'), JSON.stringify(consumerLock));
  const installed = command([npmCLI, 'ci', '--offline', '--ignore-scripts', '--no-audit', '--no-fund',
    '--cache', cache], consumer);
  requireSuccess(installed, 'INSTALL');
  result.install = 'PASS';
  await writeFile(join(consumer, 'consumer.ts'), `import assert from 'node:assert/strict';
import { realpathSync, lstatSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runRecovery, assertValidReportSchema, runRecoveryContract, assertValidRecoveryContractReport, verdictToExitCode, type CaseConfig, type RecoveryReport, type RecoveryContractConfig, type RecoveryContractReport } from 'roundtrip-sdk';
const entry = realpathSync(fileURLToPath(import.meta.resolve('roundtrip-sdk')));
const installed = realpathSync(fileURLToPath(new URL('./node_modules/roundtrip-sdk/', import.meta.url)));
assert.equal(lstatSync(fileURLToPath(new URL('./node_modules/roundtrip-sdk', import.meta.url))).isSymbolicLink(), false);
assert.equal(entry, realpathSync(installed + '/dist/index.js'));
const report: RecoveryReport = await runRecovery({} as CaseConfig);
assertValidReportSchema(report);
assert.equal(verdictToExitCode(report.verdict), 2);
assert.equal(report.verdict, 'UNVERIFIED');
assert.ok(report.findings.some(f => f.code === 'INVALID_CONFIG'));
const contract: RecoveryContractReport = await runRecoveryContract({} as RecoveryContractConfig);
assertValidRecoveryContractReport(contract);
assert.equal(contract.kind, 'invalid-contract');
assert.equal(verdictToExitCode(contract.verdict), 2);
assert.ok(contract.findings.some(f => f.code === 'INVALID_CONFIG'));
`);
  const tsc = join(consumer, 'node_modules', 'typescript', 'bin', 'tsc');
  requireSuccess(command([tsc, '--strict', '--module', 'NodeNext', '--moduleResolution', 'NodeNext',
    '--target', 'ES2022', 'consumer.ts'], consumer), 'TYPECHECK');
  result.typecheck = 'PASS';
  requireSuccess(command(['consumer.js'], consumer), 'SDK_SMOKE');
  result.sdkSmoke = 'PASS';
  if (installOnly) { exit = 0; }
  else {
    const useSupervisor = process.platform === 'linux';
    const real = command([join(consumer, 'node_modules', 'roundtrip-sdk', 'scripts',
      useSupervisor ? 'watchdog.mjs' : 'packed-example.mjs'), 'healthy'], consumer, 110_000);
    if (real.error || real.status === null) {
      result.error = 'BROWSER_PROCESS_ERROR'; result.browser = 'UNVERIFIED';
    } else {
      try {
        const output = JSON.parse(real.stdout);
        const browserReport = useSupervisor ? output.report : output;
        if (useSupervisor && !browserReport && output.verdict === 'UNVERIFIED' && real.status === 2) {
          result.browser = 'UNVERIFIED'; result.error = 'BROWSER_SUPERVISION_INCOMPLETE';
        } else {
          if (browserReport?.caseId !== 'example-healthy') throw new Error();
          if (browserReport.verdict === 'PASS' && real.status === 0 && browserReport.environment?.browser) {
            result.browser = 'PASS'; exit = 0;
          } else if (browserReport.verdict === 'FAIL' && real.status === 1) {
            result.browser = 'FAIL'; exit = 1;
          } else if (browserReport.verdict === 'UNVERIFIED' && real.status === 2) {
            result.browser = 'UNVERIFIED';
          } else throw new Error();
        }
      } catch { result.error = 'BROWSER_REPORT_INVALID'; result.browser = 'UNVERIFIED'; }
    }
  }
  if (exit === 0 && !installOnly && previewOutput) {
    exit = 2;
    try {
      await mkdir(previewOutput);
      await writeFile(join(previewOutput, info.filename), bytes, { flag: 'wx' });
      await writeFile(join(previewOutput, 'SHA256SUMS.txt'),
        `${result.package.sha256}  ${info.filename}\n`, { flag: 'wx' });
    } catch {
      throw new Error('PREVIEW_ARTIFACT_RETENTION_FAILED');
    }
    exit = 0;
  }
} catch (err) {
  result.error ??= typeof err?.message === 'string' && /^[A-Z_]+$/.test(err.message)
    ? err.message : 'CONSUMER_GATE_ERROR';
} finally {
  try { await rm(work, { recursive: true, force: true }); result.cleanup = 'OK'; }
  catch { exit = 2; result.error ??= 'CLEANUP_FAILED'; }
}
process.stdout.write(JSON.stringify(result, null, 2) + '\n');
process.exitCode = exit;
