import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  LIMITS,
  runRecovery,
  validateCaseConfig,
  validateExpected,
  validateObservation,
  validateOrigin,
  type Adapter,
  type CaseConfig,
  type Expected,
} from '../../src/index.js';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, '..', '..', '..');
const EXPECTED_JSON_PATH = join(REPO_ROOT, 'fixtures', 'expected', 'expected.json');

const DUMMY_ADAPTER: Adapter = {
  async assertPristine() {
    return true;
  },
  async seed() {},
  async inspect() {
    return { records: [], attachments: [], relations: [] };
  },
  async exportBackup() {
    throw new Error('not called');
  },
  async importBackup() {},
};

async function loadFixtureExpected(): Promise<Expected> {
  return JSON.parse(await readFile(EXPECTED_JSON_PATH, 'utf8')) as Expected;
}

describe('T06: validateObservation rejects invalid/missing arrays and bad types', () => {
  it('rejects missing records array', () => {
    const res = validateObservation({ attachments: [], relations: [] });
    assert.equal(res.ok, false);
  });

  it('rejects missing attachments array', () => {
    const res = validateObservation({ records: [], relations: [] });
    assert.equal(res.ok, false);
  });

  it('rejects missing relations array', () => {
    const res = validateObservation({ records: [], attachments: [] });
    assert.equal(res.ok, false);
  });

  it('rejects unexpected top-level keys', () => {
    const res = validateObservation({ records: [], attachments: [], relations: [], extra: 1 });
    assert.equal(res.ok, false);
  });

  it('rejects non-Uint8Array attachment bytes', () => {
    const res = validateObservation({
      records: [{ collection: 'notes', id: 'n1', fields: {} }],
      attachments: [{ id: 'a1', owner: { collection: 'notes', id: 'n1' }, bytes: [1, 2, 3] }],
      relations: [],
    });
    assert.equal(res.ok, false);
  });

  it('rejects SharedArrayBuffer-backed attachment bytes', () => {
    const sab = new SharedArrayBuffer(4);
    const bytes = new Uint8Array(sab);
    const res = validateObservation({
      records: [{ collection: 'notes', id: 'n1', fields: {} }],
      attachments: [{ id: 'a1', owner: { collection: 'notes', id: 'n1' }, bytes }],
      relations: [],
    });
    assert.equal(res.ok, false);
  });

  it('defensively copies validated attachment bytes and fields against post-validation mutation', () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const fields = { title: 'original' };
    const res = validateObservation({
      records: [{ collection: 'notes', id: 'n1', fields }],
      attachments: [{ id: 'a1', owner: { collection: 'notes', id: 'n1' }, bytes }],
      relations: [],
    });
    assert.equal(res.ok, true);
    bytes[0] = 99;
    fields.title = 'mutated';
    assert.equal(res.value.attachments[0]!.bytes[0], 1);
    assert.equal(res.value.records[0]!.fields['title'], 'original');
  });
});

describe('T16: validateExpected rejects malformed expected inputs (separate cases)', () => {
  it('accepts valid independent fixture expected.json', async () => {
    const exp = await loadFixtureExpected();
    const res = validateExpected(exp);
    assert.equal(res.ok, true);
  });

  it('rejects duplicate expected record identity', async () => {
    const exp = await loadFixtureExpected();
    exp.records.push({ ...exp.records[0]! });
    assert.equal(validateExpected(exp).ok, false);
  });

  it('rejects duplicate expected attachment id', async () => {
    const exp = await loadFixtureExpected();
    exp.attachments.push({ ...exp.attachments[0]! });
    assert.equal(validateExpected(exp).ok, false);
  });

  it('rejects duplicate expected relation', async () => {
    const exp = await loadFixtureExpected();
    exp.relations.push({ ...exp.relations[0]! });
    assert.equal(validateExpected(exp).ok, false);
  });

  it('rejects NaN in fields', async () => {
    const exp = await loadFixtureExpected();
    exp.records[0]!.fields['bad'] = Number.NaN;
    assert.equal(validateExpected(exp).ok, false);
  });

  it('rejects Infinity in fields', async () => {
    const exp = await loadFixtureExpected();
    exp.records[0]!.fields['bad'] = Number.POSITIVE_INFINITY;
    assert.equal(validateExpected(exp).ok, false);
  });

  it('rejects non-safe integer number in fields', async () => {
    const exp = await loadFixtureExpected();
    exp.records[0]!.fields['bad'] = Number.MAX_SAFE_INTEGER + 1;
    assert.equal(validateExpected(exp).ok, false);
  });

  it('rejects negative zero (-0) in fields', async () => {
    const exp = await loadFixtureExpected();
    exp.records[0]!.fields['bad'] = -0;
    assert.equal(validateExpected(exp).ok, false);
  });

  it('accepts finite non-integer float in fields', async () => {
    const exp = await loadFixtureExpected();
    exp.records[0]!.fields['ratio'] = 3.25;
    assert.equal(validateExpected(exp).ok, true);
  });

  it('rejects cyclic object reference', async () => {
    const exp = await loadFixtureExpected();
    const cyc: Record<string, unknown> = {};
    cyc['self'] = cyc;
    (exp.records[0]!.fields as Record<string, unknown>)['cyc'] = cyc;
    assert.equal(validateExpected(exp).ok, false);
  });

  it('rejects sparse array', async () => {
    const exp = await loadFixtureExpected();
    const sparse = new Array<string>(3);
    sparse[0] = 'a';
    sparse[2] = 'c';
    (exp.records[0]!.fields as Record<string, unknown>)['sparse'] = sparse;
    assert.equal(validateExpected(exp).ok, false);
  });

  it('rejects accessor property (getter)', async () => {
    const exp = await loadFixtureExpected();
    Object.defineProperty(exp.records[0]!.fields, 'computed', {
      enumerable: true,
      get() {
        return 'trap';
      },
    });
    assert.equal(validateExpected(exp).ok, false);
  });

  it('rejects dangerous key __proto__', async () => {
    const exp = await loadFixtureExpected();
    const obj = Object.create(null) as Record<string, unknown>;
    obj['__proto__'] = { polluted: true };
    (exp.records[0]!.fields as Record<string, unknown>)['nested'] = obj;
    assert.equal(validateExpected(exp).ok, false);
  });

  it('rejects dangerous key constructor', async () => {
    const exp = await loadFixtureExpected();
    exp.records[0]!.fields['constructor'] = 'evil';
    assert.equal(validateExpected(exp).ok, false);
  });

  it('rejects dangerous key prototype', async () => {
    const exp = await loadFixtureExpected();
    exp.records[0]!.fields['prototype'] = 'evil';
    assert.equal(validateExpected(exp).ok, false);
  });

  it('rejects Date and BigInt and undefined', async () => {
    for (const bad of [new Date(), BigInt(10), undefined]) {
      const exp = await loadFixtureExpected();
      (exp.records[0]!.fields as Record<string, unknown>)['bad'] = bad;
      assert.equal(validateExpected(exp).ok, false);
    }
  });

  it('rejects dangling expected attachment owner', async () => {
    const exp = await loadFixtureExpected();
    exp.attachments[0]!.owner = { collection: 'notes', id: 'does-not-exist' };
    assert.equal(validateExpected(exp).ok, false);
  });

  it('rejects dangling expected relation reference', async () => {
    const exp = await loadFixtureExpected();
    exp.relations[0]!.to = { collection: 'notebooks', id: 'missing-nb' };
    assert.equal(validateExpected(exp).ok, false);
  });

  it('rejects empty expected records or attachments in Phase A', async () => {
    const exp1 = await loadFixtureExpected();
    exp1.records = [];
    assert.equal(validateExpected(exp1).ok, false);

    const exp2 = await loadFixtureExpected();
    exp2.attachments = [];
    assert.equal(validateExpected(exp2).ok, false);
  });
});

describe('T17: origin and config validation rejects noncanonical/remote origins before browser launch', () => {
  const badOrigins = [
    'https://127.0.0.1:4173',
    'https://example.com',
    'http://example.com:8080',
    'http://localhost:8080',
    'http://127.0.0.2:8080',
    'http://[::1]:8080',
    'http://user:pass@127.0.0.1:8080',
    'http://127.0.0.1:80',
    'http://127.0.0.1:08080',
    'http://127.0.0.1:8080/',
    'http://127.0.0.1:8080/app',
    'http://127.0.0.1',
    'http://127.0.0.1:70000',
  ];

  for (const origin of badOrigins) {
    it(`rejects invalid origin: ${origin}`, () => {
      assert.equal(validateOrigin(origin).ok, false);
    });
  }

  it('accepts canonical literal loopback origin with explicit non-default port', () => {
    assert.equal(validateOrigin('http://127.0.0.1:4173').ok, true);
  });

  it('rejects syntheticOnly !== true and invalid caseId', async () => {
    const exp = await loadFixtureExpected();
    const res1 = validateCaseConfig({
      id: 'valid-id',
      origin: 'http://127.0.0.1:4173',
      syntheticOnly: false,
      expected: exp,
      adapter: DUMMY_ADAPTER,
    });
    assert.equal(res1.ok, false);

    const res2 = validateCaseConfig({
      id: '../escape',
      origin: 'http://127.0.0.1:4173',
      syntheticOnly: true,
      expected: exp,
      adapter: DUMMY_ADAPTER,
    });
    assert.equal(res2.ok, false);
  });

  it('runRecovery returns UNVERIFIED INVALID_CONFIG before launching browser', async () => {
    const exp = await loadFixtureExpected();
    const report = await runRecovery({
      id: 't17-remote',
      origin: 'https://example.com',
      syntheticOnly: true,
      expected: exp,
      adapter: DUMMY_ADAPTER,
    } as CaseConfig);
    assert.equal(report.verdict, 'UNVERIFIED');
    assert.equal(report.environment.browser, null);
    assert.equal(report.cleanup, 'NOT_RUN');
    assert.deepEqual(report.findings, [{ stage: 'validate', code: 'INVALID_CONFIG', ordinal: 1 }]);
  });
});

describe('T20: resource bounds enforced on expected and observation', () => {
  it('rejects > 1,000 records', async () => {
    const exp = await loadFixtureExpected();
    for (let i = 0; i < LIMITS.MAX_RECORDS; i += 1) {
      exp.records.push({ collection: 'bulk', id: `r-${i}`, fields: {} });
    }
    assert.equal(validateExpected(exp).ok, false);
  });

  it('rejects attachment > 1 MiB in observation', () => {
    const res = validateObservation({
      records: [{ collection: 'notes', id: 'n1', fields: {} }],
      attachments: [
        {
          id: 'huge',
          owner: { collection: 'notes', id: 'n1' },
          bytes: new Uint8Array(LIMITS.MAX_ATTACHMENT_BYTES + 1),
        },
      ],
      relations: [],
    });
    assert.equal(res.ok, false);
  });

  it('rejects string > 16 KiB', async () => {
    const exp = await loadFixtureExpected();
    exp.records[0]!.fields['big'] = 'x'.repeat(LIMITS.MAX_STRING_BYTES + 1);
    assert.equal(validateExpected(exp).ok, false);
  });

  it('rejects nesting depth > 16', async () => {
    const exp = await loadFixtureExpected();
    let cur: Record<string, unknown> = {};
    const root = cur;
    for (let i = 0; i < LIMITS.MAX_JSON_DEPTH + 2; i += 1) {
      const next: Record<string, unknown> = {};
      cur['n'] = next;
      cur = next;
    }
    (exp.records[0]!.fields as Record<string, unknown>)['deep'] = root;
    assert.equal(validateExpected(exp).ok, false);
  });

  it('rejects serialized manifest > 1 MiB', async () => {
    const exp = await loadFixtureExpected();
    const chunk = 'a'.repeat(16_000);
    for (let i = 0; i < 80; i += 1) {
      exp.records.push({ collection: 'bulk', id: `m-${i}`, fields: { text: chunk } });
    }
    assert.equal(validateExpected(exp).ok, false);
  });
});
