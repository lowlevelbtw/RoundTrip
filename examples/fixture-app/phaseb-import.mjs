// Pure, bounded parser for the synthetic versioned fixture format only.
// Never dispatches executable data or touches IndexedDB.
export const FIXTURE_FORMAT = 'roundtrip-fixture-backup-v1';
export const MAX_BACKUP_BYTES = 1024 * 1024;
const MAX_ROWS = Object.freeze({ records: 1000, attachments: 100, relations: 2000 });
const MAX_STRING_BYTES = 16 * 1024;
const MAX_JSON_NODES = 50000;
export class BackupRejected extends Error {
  constructor(reason) {
    super(reason);
    this.name = 'BackupRejected';
  }
}
function require(valid, reason) {
  if (!valid) throw new BackupRejected(reason);
}
function ownObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype;
}
function exact(value, keys) {
  return ownObject(value) && Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key));
}
function validId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 256 &&
    !/[\u0000-\u001f\u007f]/u.test(value);
}
function validRef(value) {
  return exact(value, ['collection', 'id']) && validId(value.collection) && validId(value.id);
}
function refKey(value) { return JSON.stringify([value.collection, value.id]); }
function relationKey(value) { return JSON.stringify([refKey(value.from), value.kind, refKey(value.to)]); }
function validFields(value) {
  if (!ownObject(value)) return false;
  let nodes = 0;
  function walk(x, depth) {
    if (++nodes > MAX_JSON_NODES || depth > 16) return false;
    if (x === null || typeof x === 'boolean') return true;
    if (typeof x === 'string') return new TextEncoder().encode(x).length <= MAX_STRING_BYTES;
    if (typeof x === 'number') return Number.isFinite(x) && !Object.is(x, -0) &&
      (!Number.isInteger(x) || Number.isSafeInteger(x));
    if (Array.isArray(x)) return x.every((v) => walk(v, depth + 1));
    return ownObject(x) && Object.entries(x).every(([k, v]) =>
      !['__proto__', 'constructor', 'prototype'].includes(k) &&
      new TextEncoder().encode(k).length <= MAX_STRING_BYTES && walk(v, depth + 1));
  }
  return walk(value, 0);
}
function validRecord(value) {
  return exact(value, ['collection', 'id', 'fields']) &&
    validId(value.collection) && validId(value.id) && validFields(value.fields);
}
function parseJson(text) {
  require(typeof text === 'string' && new TextEncoder().encode(text).length <= MAX_BACKUP_BYTES, 'backup-size');
  try { return JSON.parse(text); } catch { throw new BackupRejected('backup-json'); }
}
function unique(rows, key, code) {
  const found = new Set();
  for (const row of rows) {
    const k = key(row);
    require(!found.has(k), code);
    found.add(k);
  }
  return found;
}
export function bytesToCanonicalBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}
function decodeBase64(text) {
  require(typeof text === 'string' && /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(text), 'attachment-base64');
  let raw;
  try { raw = atob(text); } catch { throw new BackupRejected('attachment-base64'); }
  require(btoa(raw) === text, 'attachment-base64');
  return Uint8Array.from(raw, (v) => v.charCodeAt(0));
}
export function parseFixtureBackup(text) {
  const data = parseJson(text);
  require(exact(data, ['format', 'records', 'attachments', 'relations']) &&
    data.format === FIXTURE_FORMAT, 'backup-format');
  for (const name of ['records', 'attachments', 'relations']) {
    require(Array.isArray(data[name]) && data[name].length <= MAX_ROWS[name], 'backup-rows');
  }
  require(data.records.every(validRecord), 'record-shape');
  const ids = unique(data.records, refKey, 'duplicate-record');
  require(data.attachments.every((a) => exact(a, ['id', 'owner', 'base64']) &&
    validId(a.id) && validRef(a.owner) && ids.has(refKey(a.owner))), 'attachment-shape-or-owner');
  unique(data.attachments, (a) => a.id, 'duplicate-attachment');
  const attachments = data.attachments.map((a) => ({
    id: a.id, owner: a.owner, bytes: decodeBase64(a.base64),
  }));
  require(data.relations.every((r) => exact(r, ['from', 'kind', 'to']) &&
    validId(r.kind) && validRef(r.from) && validRef(r.to) &&
    ids.has(refKey(r.from)) && ids.has(refKey(r.to))), 'relation-shape-or-reference');
  unique(data.relations, relationKey, 'duplicate-relation');
  return { records: data.records, attachments, relations: data.relations };
}
// Used exclusively by the intentional partial-write negative-control mode.
// It deliberately checks only the valid prefix, not the rest of the backup.
export function firstValidRecordForMutant(text) {
  try {
    const data = parseJson(text);
    return ownObject(data) && Array.isArray(data.records) && validRecord(data.records[0])
      ? data.records[0] : null;
  } catch (error) {
    if (error instanceof BackupRejected) return null;
    throw error;
  }
}
// Match semantic state, ignoring collection enumeration/order only;
// all records, fields, relations and binary bytes remain exact.
function canonicalData(value) {
  if (Array.isArray(value)) return value.map(canonicalData);
  if (ownObject(value)) return Object.fromEntries(Object.keys(value).sort()
    .map((k) => [k, canonicalData(value[k])]));
  return value;
}
function orderedRows(rows) {
  return rows.map((row) => JSON.stringify(canonicalData(row))).sort();
}
export function fixtureStatesEqual(a, b) {
  const normalized = (state) => JSON.stringify({
    records: orderedRows(state.records),
    attachments: orderedRows(state.attachments.map((item) => ({
      id: item.id, owner: item.owner, base64: bytesToCanonicalBase64(new Uint8Array(item.bytes)),
    }))),
    relations: orderedRows(state.relations),
  });
  return normalized(a) === normalized(b);
}
