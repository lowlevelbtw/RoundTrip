import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import type { Observation, Expected } from '../../src/index.js';

const sourceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const root = existsSync(join(sourceRoot, 'fixtures', 'phaseb'))
  ? sourceRoot
  : resolve(sourceRoot, '..');
const phaseB = join(root, 'fixtures', 'phaseb');
const parser = await import(pathToFileURL(join(root, 'examples', 'fixture-app', 'phaseb-import.mjs')).href);
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

describe('Phase B fixture parser (Node-only; not browser or recovery evidence)', () => {
  it('checks pinned historical backup and independent expected-state data, including exact attachment bytes', async () => {
    const dir = join(phaseB, 'historical');
    const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
    assert.equal(manifest.fixtureVersion, '0.1.0-alpha.4');
    assert.equal(manifest.backupFormat, 'roundtrip-fixture-backup-v1');
    assert.equal(manifest.fixtureSourcePath, 'examples/fixture-app/app.html');
    assert.equal(manifest.fixtureSourceSha256, '7fc1a91effe4895b15968cb76a9b420696ddaf474c52986c2d0ab2cff86dcb9a');
    assert.match(manifest.provenance, /historical browser export was not executed/);
    const backup = await readFile(join(dir, manifest.backup.file));
    const expectedBytes = await readFile(join(dir, manifest.expected.file));
    assert.equal(hash(backup), manifest.backup.sha256);
    assert.equal(hash(expectedBytes), manifest.expected.sha256);
    const expected: Expected = JSON.parse(expectedBytes.toString('utf8'));
    const parsed: Observation = parser.parseFixtureBackup(backup.toString('utf8'));
    assert.deepEqual(parsed.records, expected.records);
    assert.deepEqual(parsed.relations, expected.relations);
    assert.equal(parsed.records.length, 2);
    assert.equal(parsed.relations.length, 1);
    assert.equal(parsed.attachments.length, 1);
    assert.deepEqual(parsed.attachments.map(({ id, owner, bytes }) => ({
      id, owner, size: bytes.length, sha256: hash(bytes),
    })), expected.attachments);
    assert.deepEqual(Array.from(parsed.attachments[0]!.bytes), [0, 255, 82, 84, 10]);
    assert.equal(parsed.records.find((r) => r.id === 'legacy-note-2')?.fields['text'], 'cafe\u0301\n🧪');
    assert.equal(parsed.records.find((r) => r.id === 'legacy-note-2')?.fields['identifier'], '0007');
  });

  it('rejects both pinned malformed backups; only deliberate partial-write mutant reads the valid prefix', async () => {
    const manifest = JSON.parse(await readFile(join(phaseB, 'manifest.json'), 'utf8'));
    for (const fixture of manifest.fixtures) {
      const bytes = await readFile(join(phaseB, fixture.file));
      assert.equal(hash(bytes), fixture.sha256);
      assert.throws(() => parser.parseFixtureBackup(bytes.toString('utf8')), parser.BackupRejected);
    }
    const semantic = await readFile(join(phaseB, 'malformed-semantic.json'), 'utf8');
    assert.deepEqual(parser.firstValidRecordForMutant(semantic), {
      collection: 'notebooks', id: 'n-phaseb-bad', fields: { title: 'Synthetic rejected prefix' },
    });
    const syntax = await readFile(join(phaseB, 'malformed-syntax.json'), 'utf8');
    assert.equal(parser.firstValidRecordForMutant(syntax), null);
  });

  it('rejects missing/extra fields, incompatible version, malformed rows and references, duplicates, and noncanonical binary', async () => {
    const good = JSON.parse(await readFile(join(phaseB, 'historical', 'backup-v1.json'), 'utf8'));
    const mutate = (fn: (x: typeof good) => void): string => {
      const x = structuredClone(good); fn(x); return JSON.stringify(x);
    };
    const invalid = [
      mutate((x) => { delete x.attachments; }),
      mutate((x) => { x.extra = 'not accepted'; }),
      mutate((x) => { x.format = 'roundtrip-fixture-backup-v99'; }),
      mutate((x) => { x.records[0].fields = []; }),
      mutate((x) => { x.records[0].fields.revision = Number.MAX_SAFE_INTEGER + 1; }),
      mutate((x) => { x.records[0].fields.title = 'a'.repeat(16 * 1024 + 1); }),
      mutate(() => {}).replace('"revision":0', '"revision":-0'),
      mutate((x) => { x.records.push(x.records[0]); }),
      mutate((x) => { x.attachments[0].owner.id = 'missing'; }),
      mutate((x) => { x.attachments.push(x.attachments[0]); }),
      mutate((x) => { x.attachments[0].base64 = 'Zh=='; }), // noncanonical encoding of f
      mutate((x) => { x.attachments[0].base64 = 'not base64'; }),
      mutate((x) => { x.relations[0].to.id = 'missing'; }),
      mutate((x) => { x.relations.push(x.relations[0]); }),
      mutate((x) => { x.relations[0].kind = ''; }),
    ];
    for (const input of invalid) {
      assert.throws(() => parser.parseFixtureBackup(input), parser.BackupRejected);
    }
    assert.throws(() => parser.parseFixtureBackup(' '.repeat(parser.MAX_BACKUP_BYTES + 1)), parser.BackupRejected);
    const zeroByte: Observation = parser.parseFixtureBackup(mutate((x) => { x.attachments[0].base64 = ''; }));
    assert.equal(zeroByte.attachments[0]!.bytes.length, 0);
  });

  it('serves the additive parser route only for explicit Phase B modes (local HTTP; no browser)', async () => {
    const compiled = join(root, 'build', 'examples', 'fixture-app', 'server.js');
    const serverPath = existsSync(compiled) ? compiled : join(root, 'examples', 'fixture-app', 'server.ts');
    const { startFixtureServer } = await import(pathToFileURL(serverPath).href);
    const phaseA = await startFixtureServer('healthy');
    const phaseBServer = await startFixtureServer('phaseb-malformed-reject');
    try {
      const legacyResponse = await fetch(phaseA.origin + '/phaseb-import.mjs');
      assert.equal(legacyResponse.status, 404);
      await legacyResponse.text();
      const moduleResponse = await fetch(phaseBServer.origin + '/phaseb-import.mjs');
      assert.equal(moduleResponse.status, 200);
      assert.match(moduleResponse.headers.get('content-type') ?? '', /application\/javascript/);
      assert.equal(moduleResponse.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(await moduleResponse.text(), await readFile(join(root, 'examples', 'fixture-app', 'phaseb-import.mjs'), 'utf8'));
      const page = await fetch(phaseBServer.origin + '/');
      assert.equal(page.status, 200);
      assert.match(await page.text(), /__FIXTURE_MODE__="phaseb-malformed-reject"/);
    } finally {
      await Promise.all([phaseA.close(), phaseBServer.close()]);
    }
  });

  it('uses exact semantic state equality for duplicate detection, including relationship multiplicity and binary identity', async () => {
    const raw = await readFile(join(phaseB, 'historical', 'backup-v1.json'), 'utf8');
    const original: Observation = parser.parseFixtureBackup(raw);
    const equal: Observation = parser.parseFixtureBackup(raw);
    equal.records.reverse();
    assert.equal(parser.fixtureStatesEqual(original, equal), true);
    equal.attachments[0]!.bytes[0] = 1;
    assert.equal(parser.fixtureStatesEqual(original, equal), false);
    const extraRel: Observation = parser.parseFixtureBackup(raw);
    extraRel.relations.push(extraRel.relations[0]!);
    assert.equal(parser.fixtureStatesEqual(original, extraRel), false);
    const changedField: Observation = parser.parseFixtureBackup(raw);
    changedField.records[0]!.fields['revision'] = 1;
    assert.equal(parser.fixtureStatesEqual(original, changedField), false);
  });
});
