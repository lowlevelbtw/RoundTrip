import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  assertValidRecoveryContractReport,
  runRecoveryContract,
  sha256Bytes,
  type Expected,
  type RecoveryContractReport,
} from '../../src/index.js';
import { createFixtureContractAdapter } from '../../examples/fixture-app/phaseb-adapter.js';
import { startFixtureServer, type FixtureMode } from '../../examples/fixture-app/server.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PHASE_B = join(REPO_ROOT, 'fixtures', 'phaseb');
const ATTACHMENT_BIN_PATH = join(REPO_ROOT, 'fixtures', 'expected', 'attachment.bin');

async function expectedCurrent(): Promise<Expected> {
  return JSON.parse(await readFile(join(REPO_ROOT, 'fixtures', 'expected', 'expected.json'), 'utf8')) as Expected;
}
async function malformedBackup(name: 'malformed-semantic.json' | 'malformed-syntax.json') {
  const manifest = JSON.parse(await readFile(join(PHASE_B, 'manifest.json'), 'utf8'));
  const entry = manifest.fixtures.find((item: {file: string}) => item.file === name);
  assert.ok(entry, 'fixture must be pinned by manifest');
  const bytes = new Uint8Array(await readFile(join(PHASE_B, name)));
  assert.equal(sha256Bytes(bytes), entry.sha256);
  return { bytes, sha256: entry.sha256 as string, fixtureVersion: manifest.fixtureVersion as string };
}
async function historicalFixture() {
  const dir = join(PHASE_B, 'historical');
  const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
  assert.equal(manifest.fixtureVersion, '0.1.0-alpha.4');
  assert.equal(manifest.backupFormat, 'roundtrip-fixture-backup-v1');
  assert.equal(manifest.fixtureSourceSha256, '7fc1a91effe4895b15968cb76a9b420696ddaf474c52986c2d0ab2cff86dcb9a');
  assert.equal(manifest.backup.file, 'backup-v1.json');
  assert.equal(manifest.expected.file, 'expected.json');
  const bytes = new Uint8Array(await readFile(join(dir, 'backup-v1.json')));
  const expectedBytes = new Uint8Array(await readFile(join(dir, 'expected.json')));
  assert.equal(sha256Bytes(bytes), manifest.backup.sha256);
  assert.equal(sha256Bytes(expectedBytes), manifest.expected.sha256);
  // The checked-in expected state is independent of the serialized backup.
  const expected: Expected = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(expectedBytes));
  return {
    backup: { bytes, sha256: manifest.backup.sha256 as string, fixtureVersion: manifest.fixtureVersion as string },
    expected,
  };
}
function assertStage(report: RecoveryContractReport, stage: string, status: string): void {
  assert.equal(report.stages.find((item) => item.name === stage)?.status, status, stage);
}
function assertPass(report: RecoveryContractReport, stages: string[]): void {
  assertValidRecoveryContractReport(report);
  assert.equal(report.verdict, 'PASS');
  assert.equal(report.cleanup, 'OK');
  assert.equal(report.findingCount, 0);
  for (const stage of stages) assertStage(report, stage, 'PASS');
}
async function malformed(mode: FixtureMode, name: 'malformed-semantic.json' | 'malformed-syntax.json') {
  const server = await startFixtureServer(mode);
  try {
    return await runRecoveryContract({
      id: mode + '-' + name.replace('.json', ''), origin: server.origin, syntheticOnly: true,
      kind: 'malformed-rejection',
      backup: await malformedBackup(name), expected: await expectedCurrent(),
      adapter: createFixtureContractAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
    });
  } finally { await server.close(); }
}
async function historical(mode: FixtureMode) {
  const fixture = await historicalFixture();
  const server = await startFixtureServer(mode);
  try {
    return await runRecoveryContract({
      id: mode, origin: server.origin, syntheticOnly: true, kind: 'historical-import',
      backup: fixture.backup, expected: fixture.expected,
      adapter: createFixtureContractAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
    });
  } finally { await server.close(); }
}
async function duplicate(mode: FixtureMode, policy: 'reject' | 'idempotent') {
  const server = await startFixtureServer(mode);
  try {
    return await runRecoveryContract({
      id: mode + '-' + policy, origin: server.origin, syntheticOnly: true,
      kind: 'duplicate-import', duplicatePolicy: policy, expected: await expectedCurrent(),
      adapter: createFixtureContractAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
    });
  } finally { await server.close(); }
}

describe('Phase B browser integration matrix (real Chromium only, no mocks or skipped missing-engine gates)', () => {
  for (const malformedInput of ['malformed-semantic.json', 'malformed-syntax.json'] as const) {
    it('T28: real UI rejects ' + malformedInput + ' with exact seeded destination unchanged after reload', async () => {
      const report = await malformed('phaseb-malformed-reject', malformedInput);
      assertPass(report, ['validate', 'target-pristine', 'target-seed', 'target-before', 'import', 'target-after', 'target-reload', 'artifact-integrity', 'cleanup']);
    });
  }
  it('T29: importer rejects but commits valid prefix, so atomicity FAILS', async () => {
    const report = await malformed('phaseb-malformed-partial-write', 'malformed-semantic.json');
    assertValidRecoveryContractReport(report);
    assert.equal(report.verdict, 'FAIL');
    assertStage(report, 'target-before', 'PASS');
    assertStage(report, 'import', 'PASS'); // observed rejection alone is not enough
    assertStage(report, 'target-after', 'FAIL');
    assert.ok(report.findings.some((f) => f.stage === 'target-after' && f.code === 'EXTRA_RECORD'));
  });
  it('T30: pinned old-format synthetic historical backup restores independent exact state and relation after reload', async () => {
    const report = await historical('phaseb-historical-import');
    assertPass(report, ['validate', 'target-pristine', 'import', 'target-after', 'target-reload', 'artifact-integrity', 'cleanup']);
    const serialized = JSON.stringify(report);
    assert.equal(serialized.includes('legacy-note-2'), false);
    assert.equal(serialized.includes('पुरानी किताब'), false);
  });
  it('T30 negative: relationship lost only on reload FAILS target-reload independently', async () => {
    const report = await historical('phaseb-historical-lose-relation-on-reload');
    assertValidRecoveryContractReport(report);
    assert.equal(report.verdict, 'FAIL');
    assertStage(report, 'target-after', 'PASS');
    assertStage(report, 'target-reload', 'FAIL');
    assert.ok(report.findings.some((f) => f.stage === 'target-reload' && f.code === 'MISSING_RELATION'));
  });
  it('T31: explicit reject duplicate policy imports same genuine backup twice and preserves exact state', async () => {
    const report = await duplicate('phaseb-duplicate-reject', 'reject');
    assertPass(report, ['source-pristine', 'source-before', 'export', 'target-pristine', 'import', 'target-after', 'duplicate-import', 'duplicate-after', 'duplicate-reload', 'source-after', 'artifact-integrity', 'cleanup']);
    assert.equal(report.duplicatePolicy, 'reject');
  });
  it('T31: explicit idempotent accept duplicate policy restores exact state twice, including reload', async () => {
    const report = await duplicate('phaseb-duplicate-idempotent', 'idempotent');
    assertPass(report, ['source-pristine', 'source-before', 'export', 'target-pristine', 'import', 'target-after', 'duplicate-import', 'duplicate-after', 'duplicate-reload', 'source-after', 'artifact-integrity', 'cleanup']);
    assert.equal(report.duplicatePolicy, 'idempotent');
  });
  it('T31 negative: accepted second import that appends a relationship FAILS duplicate-after', async () => {
    const report = await duplicate('phaseb-duplicate-append-relation', 'idempotent');
    assertValidRecoveryContractReport(report);
    assert.equal(report.verdict, 'FAIL');
    assertStage(report, 'target-after', 'PASS');
    assertStage(report, 'duplicate-import', 'PASS');
    assertStage(report, 'duplicate-after', 'FAIL');
    assert.ok(report.findings.some((f) => f.stage === 'duplicate-after' && ['DUPLICATE_RELATION', 'EXTRA_RELATION'].includes(f.code)));
  });
  it('T31 negative: idempotent accept does not satisfy explicit reject policy even with exact state', async () => {
    const report = await duplicate('phaseb-duplicate-idempotent', 'reject');
    assertValidRecoveryContractReport(report);
    assert.equal(report.verdict, 'FAIL');
    assertStage(report, 'target-after', 'PASS');
    assertStage(report, 'duplicate-import', 'FAIL');
    assert.ok(report.findings.some((f) => f.stage === 'duplicate-import' && f.code === 'IMPORT_OUTCOME_MISMATCH'));
  });
});
