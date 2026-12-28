import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compareSnapshots, sha256Bytes, type Expected, type Observation } from '../../src/index.js';

const EMPTY_SHA256 = sha256Bytes(new Uint8Array(0));
const SAMPLE_BYTES = new Uint8Array([82, 111, 117, 110, 100, 84, 114, 105, 112, 0, 255, 1, 128]);
const SAMPLE_SHA256 = sha256Bytes(SAMPLE_BYTES);

function baseExpected(): Expected {
  return {
    records: [
      { collection: 'notebooks', id: 'n-01', fields: { title: 'Notebook' } },
      {
        collection: 'notes',
        id: 'note-001',
        fields: {
          title: 'नमस्ते',
          text: 'cafe\u0301\n🧪',
          labels: ['a', 'b'],
          count: 0,
          nullable: null,
          identifier: '00123',
        },
      },
    ],
    attachments: [
      {
        id: 'att-01',
        owner: { collection: 'notes', id: 'note-001' },
        size: SAMPLE_BYTES.byteLength,
        sha256: SAMPLE_SHA256,
      },
    ],
    relations: [
      {
        from: { collection: 'notes', id: 'note-001' },
        kind: 'belongs-to',
        to: { collection: 'notebooks', id: 'n-01' },
      },
    ],
  };
}

function baseObserved(): Observation {
  return {
    records: [
      { collection: 'notebooks', id: 'n-01', fields: { title: 'Notebook' } },
      {
        collection: 'notes',
        id: 'note-001',
        fields: {
          title: 'नमस्ते',
          text: 'cafe\u0301\n🧪',
          labels: ['a', 'b'],
          count: 0,
          nullable: null,
          identifier: '00123',
        },
      },
    ],
    attachments: [
      {
        id: 'att-01',
        owner: { collection: 'notes', id: 'note-001' },
        bytes: new Uint8Array(SAMPLE_BYTES),
      },
    ],
    relations: [
      {
        from: { collection: 'notes', id: 'note-001' },
        kind: 'belongs-to',
        to: { collection: 'notebooks', id: 'n-01' },
      },
    ],
  };
}

describe('T07: duplicate actual identity is detected without silent overwrite', () => {
  it('flags DUPLICATE_RECORD on duplicate (collection, id)', () => {
    const exp = baseExpected();
    const obs = baseObserved();
    obs.records.push({ collection: 'notebooks', id: 'n-01', fields: { title: 'Notebook' } });
    const findings = compareSnapshots('target-after', exp, obs);
    assert.ok(findings.some((f) => f.code === 'DUPLICATE_RECORD'));
  });

  it('flags DUPLICATE_ATTACHMENT on duplicate attachment id', () => {
    const exp = baseExpected();
    const obs = baseObserved();
    obs.attachments.push({
      id: 'att-01',
      owner: { collection: 'notes', id: 'note-001' },
      bytes: new Uint8Array(SAMPLE_BYTES),
    });
    const findings = compareSnapshots('target-after', exp, obs);
    assert.ok(findings.some((f) => f.code === 'DUPLICATE_ATTACHMENT'));
  });

  it('flags DUPLICATE_RELATION on duplicate relation tuple', () => {
    const exp = baseExpected();
    const obs = baseObserved();
    obs.relations.push({
      from: { collection: 'notes', id: 'note-001' },
      kind: 'belongs-to',
      to: { collection: 'notebooks', id: 'n-01' },
    });
    const findings = compareSnapshots('target-after', exp, obs);
    assert.ok(findings.some((f) => f.code === 'DUPLICATE_RELATION'));
  });
});

describe('T08: unexpected extra record/attachment', () => {
  it('flags EXTRA_RECORD', () => {
    const exp = baseExpected();
    const obs = baseObserved();
    obs.records.push({ collection: 'notes', id: 'extra-99', fields: { title: 'Unexpected' } });
    const findings = compareSnapshots('target-after', exp, obs);
    assert.deepEqual(
      findings.map((f) => f.code),
      ['EXTRA_RECORD'],
    );
  });

  it('flags EXTRA_ATTACHMENT', () => {
    const exp = baseExpected();
    const obs = baseObserved();
    obs.attachments.push({
      id: 'att-extra',
      owner: { collection: 'notes', id: 'note-001' },
      bytes: new Uint8Array([1]),
    });
    const findings = compareSnapshots('target-after', exp, obs);
    assert.deepEqual(
      findings.map((f) => f.code),
      ['EXTRA_ATTACHMENT'],
    );
  });
});

describe('T09: object property order and collection order do not affect equality', () => {
  it('passes when object keys and array collections are reordered', () => {
    const exp = baseExpected();
    const obs = baseObserved();
    obs.records.reverse();
    obs.records[0]!.fields = {
      identifier: '00123',
      nullable: null,
      count: 0,
      labels: ['a', 'b'],
      text: 'cafe\u0301\n🧪',
      title: 'नमस्ते',
    };
    const findings = compareSnapshots('target-after', exp, obs);
    assert.equal(findings.length, 0);
  });
});

describe('T10: array order, type, null vs absent, and Unicode code-unit differences fail', () => {
  it('fails FIELD_MISMATCH on array order change', () => {
    const exp = baseExpected();
    const obs = baseObserved();
    obs.records[1]!.fields['labels'] = ['b', 'a'];
    const findings = compareSnapshots('target-after', exp, obs);
    assert.deepEqual(
      findings.map((f) => f.code),
      ['FIELD_MISMATCH'],
    );
  });

  it('fails FIELD_MISMATCH on type change (string "00123" vs number 123)', () => {
    const exp = baseExpected();
    const obs = baseObserved();
    obs.records[1]!.fields['identifier'] = 123;
    const findings = compareSnapshots('target-after', exp, obs);
    assert.deepEqual(
      findings.map((f) => f.code),
      ['FIELD_MISMATCH'],
    );
  });

  it('fails FIELD_MISMATCH on null vs absent property', () => {
    const exp = baseExpected();
    const obs = baseObserved();
    delete obs.records[1]!.fields['nullable'];
    const findings = compareSnapshots('target-after', exp, obs);
    assert.deepEqual(
      findings.map((f) => f.code),
      ['FIELD_MISMATCH'],
    );
  });

  it('fails FIELD_MISMATCH on Unicode NFC vs NFD normalization change', () => {
    const exp = baseExpected();
    const obs = baseObserved();
    // Expected has NFD "cafe\u0301\n🧪"; observed has NFC "caf\u00e9\n🧪"
    obs.records[1]!.fields['text'] = 'caf\u00e9\n🧪';
    const findings = compareSnapshots('target-after', exp, obs);
    assert.deepEqual(
      findings.map((f) => f.code),
      ['FIELD_MISMATCH'],
    );
  });
});

describe('T11: collision-safe identity tuples with delimiters and Unicode', () => {
  it('distinguishes ("a:b", "c") from ("a", "b:c") and ("a\\0b", "c") from ("a", "b\\0c")', () => {
    const exp: Expected = {
      records: [
        { collection: 'a:b', id: 'c', fields: { v: 1 } },
        { collection: 'a', id: 'b:c', fields: { v: 2 } },
        { collection: 'a\0b', id: 'c', fields: { v: 3 } },
        { collection: 'a', id: 'b\0c', fields: { v: 4 } },
        { collection: 'notes', id: 'नमस्ते', fields: { v: 5 } },
      ],
      attachments: [
        {
          id: 'att-u',
          owner: { collection: 'notes', id: 'नमस्ते' },
          size: 0,
          sha256: EMPTY_SHA256,
        },
      ],
      relations: [],
    };
    const obs: Observation = {
      records: [
        { collection: 'a', id: 'b:c', fields: { v: 2 } },
        { collection: 'a:b', id: 'c', fields: { v: 1 } },
        { collection: 'a', id: 'b\0c', fields: { v: 4 } },
        { collection: 'a\0b', id: 'c', fields: { v: 3 } },
        { collection: 'notes', id: 'नमस्ते', fields: { v: 5 } },
      ],
      attachments: [
        {
          id: 'att-u',
          owner: { collection: 'notes', id: 'नमस्ते' },
          bytes: new Uint8Array(0),
        },
      ],
      relations: [],
    };
    assert.equal(compareSnapshots('target-after', exp, obs).length, 0);

    // Swap values between ("a:b", "c") and ("a", "b:c") -> must fail!
    obs.records[0]!.fields['v'] = 1;
    obs.records[1]!.fields['v'] = 2;
    const swappedFindings = compareSnapshots('target-after', exp, obs);
    assert.equal(swappedFindings.filter((f) => f.code === 'FIELD_MISMATCH').length, 2);
  });
});

describe('T12: empty attachment vs absent attachment', () => {
  it('passes when empty 0-byte attachment is expected and observed', () => {
    const exp = baseExpected();
    exp.attachments[0]!.size = 0;
    exp.attachments[0]!.sha256 = EMPTY_SHA256;
    const obs = baseObserved();
    obs.attachments[0]!.bytes = new Uint8Array(0);
    assert.equal(compareSnapshots('target-after', exp, obs).length, 0);
  });

  it('fails MISSING_ATTACHMENT when expected empty attachment is absent', () => {
    const exp = baseExpected();
    exp.attachments[0]!.size = 0;
    exp.attachments[0]!.sha256 = EMPTY_SHA256;
    const obs = baseObserved();
    obs.attachments = [];
    const findings = compareSnapshots('target-after', exp, obs);
    assert.deepEqual(
      findings.map((f) => f.code),
      ['MISSING_ATTACHMENT'],
    );
  });
});

describe('T15: missing/extra relation and dangling references', () => {
  it('flags MISSING_RELATION', () => {
    const exp = baseExpected();
    const obs = baseObserved();
    obs.relations = [];
    const findings = compareSnapshots('target-after', exp, obs);
    assert.deepEqual(
      findings.map((f) => f.code),
      ['MISSING_RELATION'],
    );
  });

  it('flags EXTRA_RELATION', () => {
    const exp = baseExpected();
    const obs = baseObserved();
    obs.relations.push({
      from: { collection: 'notebooks', id: 'n-01' },
      kind: 'links-to',
      to: { collection: 'notes', id: 'note-001' },
    });
    const findings = compareSnapshots('target-after', exp, obs);
    assert.deepEqual(
      findings.map((f) => f.code),
      ['EXTRA_RELATION'],
    );
  });

  it('flags DANGLING_REFERENCE on dangling attachment owner', () => {
    const exp = baseExpected();
    const obs = baseObserved();
    obs.attachments[0]!.owner = { collection: 'notes', id: 'ghost-note' };
    const findings = compareSnapshots('target-after', exp, obs);
    assert.ok(findings.some((f) => f.code === 'DANGLING_REFERENCE'));
    assert.ok(findings.some((f) => f.code === 'ATTACHMENT_MISMATCH'));
  });

  it('flags DANGLING_REFERENCE on dangling relation endpoint', () => {
    const exp = baseExpected();
    const obs = baseObserved();
    obs.relations.push({
      from: { collection: 'notes', id: 'note-001' },
      kind: 'belongs-to',
      to: { collection: 'notebooks', id: 'ghost-nb' },
    });
    const findings = compareSnapshots('target-after', exp, obs);
    assert.ok(findings.some((f) => f.code === 'DANGLING_REFERENCE'));
    assert.ok(findings.some((f) => f.code === 'EXTRA_RELATION'));
  });
});
