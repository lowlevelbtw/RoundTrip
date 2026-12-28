import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { projectSourceWorkspace } from '../../build/examples/external-recallforge/adapter.js';
import { compareSnapshots, validateExpected, validateObservation } from '../../build/src/index.js';

const { data } = JSON.parse(await readFile(new URL('./fixtures/seed.json', import.meta.url), 'utf8'));
const expected = JSON.parse(await readFile(new URL('./fixtures/expected.json', import.meta.url), 'utf8'));
const validatedExpected = validateExpected(expected);
assert.equal(validatedExpected.ok, true);
function codes(input) {
  const observed = validateObservation(projectSourceWorkspace(input));
  assert.equal(observed.ok, true);
  return compareSnapshots('target-after', validatedExpected.value, observed.value).map(f => f.code);
}
assert.deepEqual(codes(data), []);
const missing = structuredClone(data);
missing.sources.pop();
assert.ok(codes(missing).includes('MISSING_ATTACHMENT'));
assert.ok(codes(missing).includes('MISSING_RECORD'));
const altered = structuredClone(data);
const raw = Buffer.from(altered.sources[1].data, 'base64');
raw[raw.length - 1] ^= 1;
altered.sources[1].data = raw.toString('base64');
assert.deepEqual(codes(altered), ['ATTACHMENT_MISMATCH']);
const remapped = structuredClone(data);
remapped.sources[0].id = 'different-id';
assert.ok(codes(remapped).includes('MISSING_RECORD'));
assert.ok(codes(remapped).includes('EXTRA_RECORD'));
const malformed = structuredClone(data);
malformed.sources[0].data = '!!!!!';
assert.throws(() => projectSourceWorkspace(malformed));
const outside = structuredClone(data);
outside.packs.push({ id: 'unexpected' });
assert.throws(() => projectSourceWorkspace(outside));
console.log('PASS: 6 adapter projection groups; no real browser/UI evidence.');
