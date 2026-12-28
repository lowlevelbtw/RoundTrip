import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compareSnapshots, sha256Bytes, validateExpected, validateObservation, type Expected, type Observation } from '../../src/index.js';

const OWNER = { collection: 'notes', id: 'synthetic-id' };
const bytes = new Uint8Array([1,2,3,4]);
const expected: Expected = {
  records: [{ ...OWNER, fields: { text: 'EXPECTED_SYNTHETIC_VALUE' } }],
  attachments: [{ id: 'synthetic-attachment', owner: OWNER, size: bytes.length, sha256: sha256Bytes(bytes) }],
  relations: [],
};
const correctRecord = () => ({ ...OWNER, fields: { text: 'EXPECTED_SYNTHETIC_VALUE' } });
const changedRecord = () => ({ ...OWNER, fields: { text: 'CHANGED_SYNTHETIC_VALUE' } });
const correctAttachment = () => ({ id: 'synthetic-attachment', owner: OWNER, bytes: new Uint8Array(bytes) });
const changedAttachment = () => ({ id: 'synthetic-attachment', owner: OWNER, bytes: new Uint8Array([1,2,3,5]) });
function compare(observed: Observation) {
  const e=validateExpected(expected), o=validateObservation(observed);
  assert.ok(e.ok); assert.ok(o.ok);
  const findings=compareSnapshots('target-after',e.value,o.value);
  assert.ok(!JSON.stringify(findings).includes('SYNTHETIC_VALUE'));
  return findings;
}

describe('duplicate observations preserve independent mismatch evidence', () => {
  it('reports record conflict regardless of which duplicate came first', () => {
    const first=compare({records:[correctRecord(),changedRecord()],attachments:[correctAttachment()],relations:[]});
    const second=compare({records:[changedRecord(),correctRecord()],attachments:[correctAttachment()],relations:[]});
    assert.deepEqual(first.map(f=>f.code),['DUPLICATE_RECORD','FIELD_MISMATCH']);
    assert.deepEqual(first,second);
  });
  it('reports attachment same-length byte conflict regardless of observation order', () => {
    const first=compare({records:[correctRecord()],attachments:[correctAttachment(),changedAttachment()],relations:[]});
    const second=compare({records:[correctRecord()],attachments:[changedAttachment(),correctAttachment()],relations:[]});
    assert.deepEqual(first.map(f=>f.code),['DUPLICATE_ATTACHMENT','ATTACHMENT_MISMATCH']);
    assert.deepEqual(first,second);
  });
  it('keeps dangling-owner and expected-owner mismatch evidence for a later duplicate', () => {
    const wrong = { ...correctAttachment(), owner: { collection: 'notes', id: 'missing-owner' } };
    const findings = compare({records:[correctRecord()],attachments:[correctAttachment(),wrong],relations:[]});
    assert.deepEqual(findings.map(f=>f.code),['DANGLING_REFERENCE','DUPLICATE_ATTACHMENT','ATTACHMENT_MISMATCH']);
  });

  it('does not manufacture mismatches for identical duplicates or extra identities', () => {
    const findings=compare({records:[correctRecord(),correctRecord(),{ collection:'other',id:OWNER.id,fields:{text:'different'} },{ collection:'other',id:OWNER.id,fields:{text:'another'} }],attachments:[correctAttachment(),correctAttachment()],relations:[]});
    assert.equal(findings.filter(f=>f.code==='DUPLICATE_RECORD').length,2);
    assert.equal(findings.filter(f=>f.code==='DUPLICATE_ATTACHMENT').length,1);
    assert.equal(findings.filter(f=>f.code==='EXTRA_RECORD').length,1);
    assert.equal(findings.filter(f=>f.code==='FIELD_MISMATCH'||f.code==='ATTACHMENT_MISMATCH').length,0);
  });
  it('reports one mismatch per expected identity even with several conflicting copies', () => {
    const findings=compare({records:[correctRecord(),changedRecord(),changedRecord()],attachments:[correctAttachment(),changedAttachment(),changedAttachment()],relations:[]});
    assert.equal(findings.filter(f=>f.code==='DUPLICATE_RECORD').length,2);
    assert.equal(findings.filter(f=>f.code==='DUPLICATE_ATTACHMENT').length,2);
    assert.equal(findings.filter(f=>f.code==='FIELD_MISMATCH').length,1);
    assert.equal(findings.filter(f=>f.code==='ATTACHMENT_MISMATCH').length,1);
  });
});
