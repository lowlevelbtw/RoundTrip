import { types as utilTypes } from 'node:util';
import {
  CANONICAL_LOOPBACK_ORIGIN_REGEX,
  DANGEROUS_KEYS,
  LIMITS,
  LOWERCASE_SHA256_REGEX,
  SAFE_CASE_ID_REGEX,
} from './limits.js';
import type {
  Adapter,
  AttachmentState,
  CaseConfig,
  Expected,
  ExpectedAttachment,
  Json,
  Observation,
  RecordRef,
  RecordState,
  Relation,
} from './types.js';

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: string };

interface MetadataBudget {
  nodes: number;
  bytes: number;
}

function addMetadataBytes(budget: MetadataBudget, delta: number): ValidationResult<void> {
  budget.bytes += delta;
  if (budget.bytes > LIMITS.MAX_MANIFEST_BYTES) {
    return { ok: false, reason: `Serialized metadata exceeds ${LIMITS.MAX_MANIFEST_BYTES} bytes` };
  }
  return { ok: true, value: undefined };
}

function jsonStringEncodedBytes(s: string): number {
  return Buffer.byteLength(JSON.stringify(s), 'utf8');
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || utilTypes.isProxy(value)) {
    return false;
  }
  try {
    if (Array.isArray(value)) {
      return false;
    }
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function checkNoAccessorsAndOwnKeys(
  obj: Record<string, unknown>,
  allowedKeys?: ReadonlySet<string>,
): ValidationResult<string[]> {
  if (Object.getOwnPropertySymbols(obj).length > 0) {
    return { ok: false, reason: 'Symbol keys are not supported' };
  }
  const keys = Object.keys(obj);
  const allNames = Object.getOwnPropertyNames(obj);
  if (allNames.length !== keys.length) {
    return { ok: false, reason: 'Non-enumerable own properties are rejected' };
  }
  for (const key of keys) {
    if (DANGEROUS_KEYS.has(key)) {
      return { ok: false, reason: `Dangerous key "${key}" is rejected` };
    }
    if (allowedKeys && !allowedKeys.has(key)) {
      return { ok: false, reason: `Unexpected key "${key}"` };
    }
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    if (
      !desc ||
      !desc.enumerable ||
      desc.get !== undefined ||
      desc.set !== undefined ||
      !('value' in desc)
    ) {
      return { ok: false, reason: `Accessor or non-data property "${key}" is rejected` };
    }
  }
  return { ok: true, value: keys };
}

function validateBoundedString(
  value: unknown,
  nonEmpty: boolean,
  label: string,
  budget?: MetadataBudget,
): ValidationResult<string> {
  if (typeof value !== 'string') {
    return { ok: false, reason: `${label} must be a string` };
  }
  if (nonEmpty && value.length === 0) {
    return { ok: false, reason: `${label} must be non-empty` };
  }
  const utf8Len = Buffer.byteLength(value, 'utf8');
  if (utf8Len > LIMITS.MAX_STRING_BYTES) {
    return { ok: false, reason: `${label} exceeds ${LIMITS.MAX_STRING_BYTES} bytes` };
  }
  if (budget) {
    const bRes = addMetadataBytes(budget, jsonStringEncodedBytes(value));
    if (!bRes.ok) {
      return bRes;
    }
  }
  return { ok: true, value };
}

function checkNonSparseArray(
  value: unknown,
  label: string,
  maxLength?: number,
): ValidationResult<unknown[]> {
  if (typeof value !== 'object' || value === null || utilTypes.isProxy(value) || !Array.isArray(value)) {
    return { ok: false, reason: `${label} must be a plain array` };
  }
  if (Object.getPrototypeOf(value) !== Array.prototype) {
    return { ok: false, reason: `${label} must have Array.prototype` };
  }
  // Check length limit BEFORE expensive element/property traversal (RT-003)
  if (maxLength !== undefined && value.length > maxLength) {
    return { ok: false, reason: `${label} exceeds ${maxLength}` };
  }
  if (Object.getOwnPropertySymbols(value).length > 0) {
    return { ok: false, reason: `${label} cannot have symbol properties` };
  }
  const ownNames = Object.getOwnPropertyNames(value);
  if (ownNames.length !== value.length + 1) {
    return { ok: false, reason: `${label} must not be sparse or have extra properties` };
  }
  const out: unknown[] = [];
  for (let i = 0; i < value.length; i += 1) {
    const desc = Object.getOwnPropertyDescriptor(value, String(i));
    if (
      !desc ||
      !desc.enumerable ||
      desc.get !== undefined ||
      desc.set !== undefined ||
      !('value' in desc)
    ) {
      return { ok: false, reason: `${label} cannot contain sparse or accessor elements` };
    }
    out.push(desc.value);
  }
  return { ok: true, value: out };
}

export function validateAndCloneJson(
  value: unknown,
  depth: number,
  budget: MetadataBudget,
  ancestors: Set<object>,
): ValidationResult<Json> {
  budget.nodes += 1;
  if (budget.nodes > LIMITS.MAX_JSON_NODES) {
    return { ok: false, reason: `JSON node count exceeds ${LIMITS.MAX_JSON_NODES}` };
  }
  if (depth > LIMITS.MAX_JSON_DEPTH) {
    return { ok: false, reason: `JSON nesting depth exceeds ${LIMITS.MAX_JSON_DEPTH}` };
  }

  if (value === null) {
    const bRes = addMetadataBytes(budget, 4);
    return bRes.ok ? { ok: true, value: null } : bRes;
  }
  if (typeof value === 'boolean') {
    const bRes = addMetadataBytes(budget, value ? 4 : 5);
    return bRes.ok ? { ok: true, value } : bRes;
  }
  if (typeof value === 'string') {
    return validateBoundedString(value, false, 'JSON string', budget);
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return { ok: false, reason: 'Non-finite number (NaN/Infinity) is rejected' };
    }
    if (Object.is(value, -0)) {
      return { ok: false, reason: 'Negative zero (-0) is rejected' };
    }
    if (Number.isInteger(value) && !Number.isSafeInteger(value)) {
      return { ok: false, reason: 'Non-safe integer number is rejected' };
    }
    const bRes = addMetadataBytes(budget, Buffer.byteLength(String(value), 'utf8'));
    return bRes.ok ? { ok: true, value } : bRes;
  }
  if (typeof value === 'object' && value !== null && utilTypes.isProxy(value)) {
    return { ok: false, reason: 'Proxy values are rejected' };
  }
  if (Array.isArray(value)) {
    if (ancestors.has(value)) {
      return { ok: false, reason: 'Cyclic array reference is rejected' };
    }
    // Bound array length before traversal using remaining node budget
    const remainingNodes = Math.max(0, LIMITS.MAX_JSON_NODES - budget.nodes);
    const arrRes = checkNonSparseArray(value, 'JSON array', remainingNodes);
    if (!arrRes.ok) {
      return arrRes;
    }
    const openRes = addMetadataBytes(budget, 2 + Math.max(0, value.length - 1));
    if (!openRes.ok) {
      return openRes;
    }
    ancestors.add(value);
    const cloned: Json[] = [];
    for (let i = 0; i < value.length; i += 1) {
      const itemRes = validateAndCloneJson(value[i], depth + 1, budget, ancestors);
      if (!itemRes.ok) {
        ancestors.delete(value);
        return itemRes;
      }
      cloned.push(itemRes.value);
    }
    ancestors.delete(value);
    return { ok: true, value: cloned };
  }
  if (isPlainObject(value)) {
    if (ancestors.has(value)) {
      return { ok: false, reason: 'Cyclic object reference is rejected' };
    }
    const keysRes = checkNoAccessorsAndOwnKeys(value);
    if (!keysRes.ok) {
      return keysRes;
    }
    const openRes = addMetadataBytes(budget, 2 + Math.max(0, keysRes.value.length - 1));
    if (!openRes.ok) {
      return openRes;
    }
    ancestors.add(value);
    const cloned = Object.create(null) as { [key: string]: Json };
    for (const key of keysRes.value) {
      const keyStrRes = validateBoundedString(key, false, 'JSON object key', budget);
      if (!keyStrRes.ok) {
        ancestors.delete(value);
        return keyStrRes;
      }
      const colonRes = addMetadataBytes(budget, 1);
      if (!colonRes.ok) {
        ancestors.delete(value);
        return colonRes;
      }
      const valRes = validateAndCloneJson(value[key], depth + 1, budget, ancestors);
      if (!valRes.ok) {
        ancestors.delete(value);
        return valRes;
      }
      cloned[key] = valRes.value;
    }
    ancestors.delete(value);
    return { ok: true, value: cloned };
  }

  return { ok: false, reason: `Unsupported value type: ${typeof value}` };
}

const REF_KEYS = new Set(['collection', 'id']);
const RECORD_KEYS = new Set(['collection', 'id', 'fields']);
const EXPECTED_ATTACHMENT_KEYS = new Set(['id', 'owner', 'size', 'sha256']);
const OBSERVED_ATTACHMENT_KEYS = new Set(['id', 'owner', 'bytes']);
const RELATION_KEYS = new Set(['from', 'kind', 'to']);
const SNAPSHOT_KEYS = new Set(['records', 'attachments', 'relations']);
const CONFIG_KEYS = new Set(['id', 'origin', 'syntheticOnly', 'expected', 'adapter']);

// JSON wrapper byte lengths for exact incremental accounting
const REF_WRAPPER_BYTES = Buffer.byteLength('{"collection":,"id":}', 'utf8');
const RECORD_WRAPPER_BYTES = Buffer.byteLength('{"collection":,"id":,"fields":}', 'utf8');
const EXPECTED_ATT_WRAPPER_BYTES = Buffer.byteLength('{"id":,"owner":,"size":,"sha256":}', 'utf8');
const OBSERVED_ATT_WRAPPER_BYTES = Buffer.byteLength('{"id":,"owner":}', 'utf8');
const RELATION_WRAPPER_BYTES = Buffer.byteLength('{"from":,"kind":,"to":}', 'utf8');
const SNAPSHOT_WRAPPER_BYTES = Buffer.byteLength('{"records":[],"attachments":[],"relations":[]}', 'utf8');

function validateRecordRef(
  value: unknown,
  label: string,
  budget: MetadataBudget,
): ValidationResult<RecordRef> {
  if (!isPlainObject(value)) {
    return { ok: false, reason: `${label} must be a plain object` };
  }
  const keysRes = checkNoAccessorsAndOwnKeys(value, REF_KEYS);
  if (!keysRes.ok) {
    return keysRes;
  }
  const wrapRes = addMetadataBytes(budget, REF_WRAPPER_BYTES);
  if (!wrapRes.ok) {
    return wrapRes;
  }
  const colRes = validateBoundedString(value['collection'], true, `${label}.collection`, budget);
  if (!colRes.ok) {
    return colRes;
  }
  const idRes = validateBoundedString(value['id'], true, `${label}.id`, budget);
  if (!idRes.ok) {
    return idRes;
  }
  return { ok: true, value: { collection: colRes.value, id: idRes.value } };
}

function validateRecordState(
  value: unknown,
  budget: MetadataBudget,
  label: string,
): ValidationResult<RecordState> {
  if (!isPlainObject(value)) {
    return { ok: false, reason: `${label} must be a plain object` };
  }
  const keysRes = checkNoAccessorsAndOwnKeys(value, RECORD_KEYS);
  if (!keysRes.ok) {
    return keysRes;
  }
  const wrapRes = addMetadataBytes(budget, RECORD_WRAPPER_BYTES);
  if (!wrapRes.ok) {
    return wrapRes;
  }
  const colRes = validateBoundedString(value['collection'], true, `${label}.collection`, budget);
  if (!colRes.ok) {
    return colRes;
  }
  const idRes = validateBoundedString(value['id'], true, `${label}.id`, budget);
  if (!idRes.ok) {
    return idRes;
  }
  const rawFields = value['fields'];
  if (!isPlainObject(rawFields)) {
    return { ok: false, reason: `${label}.fields must be a plain object` };
  }
  const fieldsRes = validateAndCloneJson(rawFields, 1, budget, new Set<object>());
  if (!fieldsRes.ok) {
    return fieldsRes;
  }
  return {
    ok: true,
    value: {
      collection: colRes.value,
      id: idRes.value,
      fields: fieldsRes.value as Record<string, Json>,
    },
  };
}

function validateRelation(
  value: unknown,
  label: string,
  budget: MetadataBudget,
): ValidationResult<Relation> {
  if (!isPlainObject(value)) {
    return { ok: false, reason: `${label} must be a plain object` };
  }
  const keysRes = checkNoAccessorsAndOwnKeys(value, RELATION_KEYS);
  if (!keysRes.ok) {
    return keysRes;
  }
  const wrapRes = addMetadataBytes(budget, RELATION_WRAPPER_BYTES);
  if (!wrapRes.ok) {
    return wrapRes;
  }
  const fromRes = validateRecordRef(value['from'], `${label}.from`, budget);
  if (!fromRes.ok) {
    return fromRes;
  }
  const kindRes = validateBoundedString(value['kind'], true, `${label}.kind`, budget);
  if (!kindRes.ok) {
    return kindRes;
  }
  const toRes = validateRecordRef(value['to'], `${label}.to`, budget);
  if (!toRes.ok) {
    return toRes;
  }
  return {
    ok: true,
    value: {
      from: fromRes.value,
      kind: kindRes.value,
      to: toRes.value,
    },
  };
}

export function validateOrigin(origin: unknown): ValidationResult<string> {
  if (typeof origin !== 'string') {
    return { ok: false, reason: 'origin must be a string' };
  }
  const match = CANONICAL_LOOPBACK_ORIGIN_REGEX.exec(origin);
  if (!match) {
    return { ok: false, reason: 'origin must be canonical http://127.0.0.1:<port>' };
  }
  const portStr = match[1];
  if (!portStr) {
    return { ok: false, reason: 'origin must include explicit port' };
  }
  const port = Number(portStr);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535 || port === 80) {
    return { ok: false, reason: 'origin port must be valid non-default integer (1-65535, != 80)' };
  }
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return { ok: false, reason: 'origin failed URL parsing' };
  }
  if (
    parsed.protocol !== 'http:' ||
    parsed.hostname !== '127.0.0.1' ||
    parsed.port !== portStr ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.pathname !== '/' ||
    parsed.search !== '' ||
    parsed.hash !== '' ||
    parsed.origin !== origin
  ) {
    return { ok: false, reason: 'origin is not in canonical loopback form' };
  }
  return { ok: true, value: origin };
}

export function validateCaseId(id: unknown): ValidationResult<string> {
  if (typeof id !== 'string' || !SAFE_CASE_ID_REGEX.test(id)) {
    return { ok: false, reason: 'caseId must match safe synthetic label pattern' };
  }
  return { ok: true, value: id };
}

/**
 * Safely extract a valid synthetic caseId from an untrusted runtime config
 * without invoking any accessor/getter (RT-004).
 */
export function extractSafeCaseId(raw: unknown): string {
  try {
    if (!isPlainObject(raw)) {
      return 'invalid-case-id';
    }
    const desc = Object.getOwnPropertyDescriptor(raw, 'id');
    if (
      !desc ||
      !desc.enumerable ||
      desc.get !== undefined ||
      desc.set !== undefined ||
      !('value' in desc)
    ) {
      return 'invalid-case-id';
    }
    return typeof desc.value === 'string' && SAFE_CASE_ID_REGEX.test(desc.value)
      ? desc.value
      : 'invalid-case-id';
  } catch {
    return 'invalid-case-id';
  }
}

function hasRecordRef(index: Map<string, Map<string, boolean>>, ref: RecordRef): boolean {
  return index.get(ref.collection)?.get(ref.id) === true;
}

function addRecordRef(index: Map<string, Map<string, boolean>>, ref: RecordRef): boolean {
  let inner = index.get(ref.collection);
  if (!inner) {
    inner = new Map<string, boolean>();
    index.set(ref.collection, inner);
  }
  if (inner.has(ref.id)) {
    return false;
  }
  inner.set(ref.id, true);
  return true;
}

function addRelationTuple(
  index: Map<string, Map<string, Map<string, Map<string, Map<string, boolean>>>>>,
  rel: Relation,
): boolean {
  let m1 = index.get(rel.from.collection);
  if (!m1) {
    m1 = new Map();
    index.set(rel.from.collection, m1);
  }
  let m2 = m1.get(rel.from.id);
  if (!m2) {
    m2 = new Map();
    m1.set(rel.from.id, m2);
  }
  let m3 = m2.get(rel.kind);
  if (!m3) {
    m3 = new Map();
    m2.set(rel.kind, m3);
  }
  let m4 = m3.get(rel.to.collection);
  if (!m4) {
    m4 = new Map();
    m3.set(rel.to.collection, m4);
  }
  if (m4.has(rel.to.id)) {
    return false;
  }
  m4.set(rel.to.id, true);
  return true;
}

export function validateExpected(raw: unknown): ValidationResult<Expected> {
  try {
    return validateExpectedInner(raw);
  } catch {
    return { ok: false, reason: 'Expected validation threw unexpectedly' };
  }
}

function validateExpectedInner(raw: unknown): ValidationResult<Expected> {
  if (!isPlainObject(raw)) {
    return { ok: false, reason: 'expected must be a plain object' };
  }
  const keysRes = checkNoAccessorsAndOwnKeys(raw, SNAPSHOT_KEYS);
  if (!keysRes.ok) {
    return keysRes;
  }
  // Pre-traversal array length bounds (RT-003)
  const recArrRes = checkNonSparseArray(raw['records'], 'expected.records', LIMITS.MAX_RECORDS);
  if (!recArrRes.ok) {
    return recArrRes;
  }
  const attArrRes = checkNonSparseArray(raw['attachments'], 'expected.attachments', LIMITS.MAX_ATTACHMENTS);
  if (!attArrRes.ok) {
    return attArrRes;
  }
  const relArrRes = checkNonSparseArray(raw['relations'], 'expected.relations', LIMITS.MAX_RELATIONS);
  if (!relArrRes.ok) {
    return relArrRes;
  }

  // Phase A requires at least one record and one attachment
  if (recArrRes.value.length < 1) {
    return { ok: false, reason: 'expected.records must contain at least 1 record in Phase A' };
  }
  if (attArrRes.value.length < 1) {
    return { ok: false, reason: 'expected.attachments must contain at least 1 attachment in Phase A' };
  }

  const budget: MetadataBudget = {
    nodes: 0,
    bytes:
      SNAPSHOT_WRAPPER_BYTES +
      Math.max(0, recArrRes.value.length - 1) +
      Math.max(0, attArrRes.value.length - 1) +
      Math.max(0, relArrRes.value.length - 1),
  };
  if (budget.bytes > LIMITS.MAX_MANIFEST_BYTES) {
    return { ok: false, reason: `Serialized metadata exceeds ${LIMITS.MAX_MANIFEST_BYTES} bytes` };
  }

  const recordIndex = new Map<string, Map<string, boolean>>();
  const records: RecordState[] = [];
  for (let i = 0; i < recArrRes.value.length; i += 1) {
    const r = validateRecordState(recArrRes.value[i], budget, `expected.records[${i}]`);
    if (!r.ok) {
      return r;
    }
    if (!addRecordRef(recordIndex, { collection: r.value.collection, id: r.value.id })) {
      return { ok: false, reason: 'Duplicate expected record identity' };
    }
    records.push(r.value);
  }

  const attachmentIds = new Set<string>();
  const attachments: ExpectedAttachment[] = [];
  let totalAttBytes = 0;
  for (let i = 0; i < attArrRes.value.length; i += 1) {
    const item = attArrRes.value[i];
    if (!isPlainObject(item)) {
      return { ok: false, reason: `expected.attachments[${i}] must be a plain object` };
    }
    const kRes = checkNoAccessorsAndOwnKeys(item, EXPECTED_ATTACHMENT_KEYS);
    if (!kRes.ok) {
      return kRes;
    }
    const wrapRes = addMetadataBytes(budget, EXPECTED_ATT_WRAPPER_BYTES);
    if (!wrapRes.ok) {
      return wrapRes;
    }
    const idRes = validateBoundedString(item['id'], true, `expected.attachments[${i}].id`, budget);
    if (!idRes.ok) {
      return idRes;
    }
    if (attachmentIds.has(idRes.value)) {
      return { ok: false, reason: 'Duplicate expected attachment id' };
    }
    const ownerRes = validateRecordRef(item['owner'], `expected.attachments[${i}].owner`, budget);
    if (!ownerRes.ok) {
      return ownerRes;
    }
    if (!hasRecordRef(recordIndex, ownerRes.value)) {
      return { ok: false, reason: 'Expected attachment owner does not reference an expected record' };
    }
    const size = item['size'];
    if (
      typeof size !== 'number' ||
      !Number.isSafeInteger(size) ||
      Object.is(size, -0) ||
      size < 0 ||
      size > LIMITS.MAX_ATTACHMENT_BYTES
    ) {
      return { ok: false, reason: 'Expected attachment size is invalid or exceeds limit' };
    }
    const sizeBytesRes = addMetadataBytes(budget, Buffer.byteLength(String(size), 'utf8'));
    if (!sizeBytesRes.ok) {
      return sizeBytesRes;
    }
    totalAttBytes += size;
    if (totalAttBytes > LIMITS.MAX_TOTAL_ATTACHMENT_BYTES) {
      return { ok: false, reason: 'Expected total attachment size exceeds limit' };
    }
    const sha256 = item['sha256'];
    if (typeof sha256 !== 'string' || !LOWERCASE_SHA256_REGEX.test(sha256)) {
      return { ok: false, reason: 'Expected attachment sha256 must be lowercase 64-hex' };
    }
    const shaBytesRes = addMetadataBytes(budget, 66); // quoted 64-hex string
    if (!shaBytesRes.ok) {
      return shaBytesRes;
    }
    attachmentIds.add(idRes.value);
    attachments.push({
      id: idRes.value,
      owner: ownerRes.value,
      size,
      sha256,
    });
  }

  const relationIndex = new Map<string, Map<string, Map<string, Map<string, Map<string, boolean>>>>>();
  const relations: Relation[] = [];
  for (let i = 0; i < relArrRes.value.length; i += 1) {
    const relRes = validateRelation(relArrRes.value[i], `expected.relations[${i}]`, budget);
    if (!relRes.ok) {
      return relRes;
    }
    if (!hasRecordRef(recordIndex, relRes.value.from) || !hasRecordRef(recordIndex, relRes.value.to)) {
      return { ok: false, reason: 'Expected relation references unknown record' };
    }
    if (!addRelationTuple(relationIndex, relRes.value)) {
      return { ok: false, reason: 'Duplicate expected relation' };
    }
    relations.push(relRes.value);
  }

  const clonedExpected: Expected = { records, attachments, relations };
  // Final exact serialized size verification
  const serializedSize = Buffer.byteLength(JSON.stringify(clonedExpected), 'utf8');
  if (serializedSize > LIMITS.MAX_MANIFEST_BYTES) {
    return { ok: false, reason: `Serialized expected manifest exceeds ${LIMITS.MAX_MANIFEST_BYTES} bytes` };
  }

  return { ok: true, value: clonedExpected };
}

export function validateObservation(raw: unknown): ValidationResult<Observation> {
  try {
    return validateObservationInner(raw);
  } catch {
    return { ok: false, reason: 'Observation validation threw unexpectedly' };
  }
}

function validateObservationInner(raw: unknown): ValidationResult<Observation> {
  if (!isPlainObject(raw)) {
    return { ok: false, reason: 'observation must be a plain object' };
  }
  const keysRes = checkNoAccessorsAndOwnKeys(raw, SNAPSHOT_KEYS);
  if (!keysRes.ok) {
    return keysRes;
  }
  // Pre-traversal array length bounds (RT-003)
  const recArrRes = checkNonSparseArray(raw['records'], 'observation.records', LIMITS.MAX_RECORDS);
  if (!recArrRes.ok) {
    return recArrRes;
  }
  const attArrRes = checkNonSparseArray(raw['attachments'], 'observation.attachments', LIMITS.MAX_ATTACHMENTS);
  if (!attArrRes.ok) {
    return attArrRes;
  }
  const relArrRes = checkNonSparseArray(raw['relations'], 'observation.relations', LIMITS.MAX_RELATIONS);
  if (!relArrRes.ok) {
    return relArrRes;
  }

  const budget: MetadataBudget = {
    nodes: 0,
    bytes:
      SNAPSHOT_WRAPPER_BYTES +
      Math.max(0, recArrRes.value.length - 1) +
      Math.max(0, attArrRes.value.length - 1) +
      Math.max(0, relArrRes.value.length - 1),
  };
  if (budget.bytes > LIMITS.MAX_MANIFEST_BYTES) {
    return { ok: false, reason: `Observed metadata exceeds ${LIMITS.MAX_MANIFEST_BYTES} bytes` };
  }

  const records: RecordState[] = [];
  for (let i = 0; i < recArrRes.value.length; i += 1) {
    const r = validateRecordState(recArrRes.value[i], budget, `observation.records[${i}]`);
    if (!r.ok) {
      return r;
    }
    records.push(r.value);
  }

  const attachments: AttachmentState[] = [];
  const attachmentMetadata: Array<{ id: string; owner: RecordRef }> = [];
  let totalBytes = 0;
  for (let i = 0; i < attArrRes.value.length; i += 1) {
    const item = attArrRes.value[i];
    if (!isPlainObject(item)) {
      return { ok: false, reason: `observation.attachments[${i}] must be a plain object` };
    }
    const kRes = checkNoAccessorsAndOwnKeys(item, OBSERVED_ATTACHMENT_KEYS);
    if (!kRes.ok) {
      return kRes;
    }
    const wrapRes = addMetadataBytes(budget, OBSERVED_ATT_WRAPPER_BYTES);
    if (!wrapRes.ok) {
      return wrapRes;
    }
    const idRes = validateBoundedString(item['id'], true, `observation.attachments[${i}].id`, budget);
    if (!idRes.ok) {
      return idRes;
    }
    const ownerRes = validateRecordRef(item['owner'], `observation.attachments[${i}].owner`, budget);
    if (!ownerRes.ok) {
      return ownerRes;
    }
    const rawBytes = item['bytes'];
    if (typeof rawBytes !== 'object' || rawBytes === null || utilTypes.isProxy(rawBytes) || !(rawBytes instanceof Uint8Array)) {
      return { ok: false, reason: `observation.attachments[${i}].bytes must be a Uint8Array` };
    }
    if (typeof SharedArrayBuffer !== 'undefined' && rawBytes.buffer instanceof SharedArrayBuffer) {
      return { ok: false, reason: 'SharedArrayBuffer-backed attachment bytes are rejected' };
    }
    if (rawBytes.byteLength > LIMITS.MAX_ATTACHMENT_BYTES) {
      return { ok: false, reason: `Observed attachment exceeds ${LIMITS.MAX_ATTACHMENT_BYTES} bytes` };
    }
    totalBytes += rawBytes.byteLength;
    if (totalBytes > LIMITS.MAX_TOTAL_ATTACHMENT_BYTES) {
      return { ok: false, reason: `Observed total attachment bytes exceed ${LIMITS.MAX_TOTAL_ATTACHMENT_BYTES}` };
    }
    const copiedBytes = new Uint8Array(rawBytes.byteLength);
    copiedBytes.set(rawBytes);
    attachments.push({
      id: idRes.value,
      owner: ownerRes.value,
      bytes: copiedBytes,
    });
    attachmentMetadata.push({
      id: idRes.value,
      owner: ownerRes.value,
    });
  }

  const relations: Relation[] = [];
  for (let i = 0; i < relArrRes.value.length; i += 1) {
    const relRes = validateRelation(relArrRes.value[i], `observation.relations[${i}]`, budget);
    if (!relRes.ok) {
      return relRes;
    }
    relations.push(relRes.value);
  }

  // Exact serialized metadata size check (separate from binary attachment bytes; RT-003)
  const metadataSize = Buffer.byteLength(
    JSON.stringify({ records, attachments: attachmentMetadata, relations }),
    'utf8',
  );
  if (metadataSize > LIMITS.MAX_MANIFEST_BYTES) {
    return { ok: false, reason: `Observed metadata exceeds ${LIMITS.MAX_MANIFEST_BYTES} bytes` };
  }

  return { ok: true, value: { records, attachments, relations } };
}

function findMethodDescriptor(obj: object, prop: string): PropertyDescriptor | undefined {
  let cur: object | null = obj;
  let depth = 0;
  while (cur !== null && cur !== Object.prototype) {
    if (utilTypes.isProxy(cur) || depth > 16) {
      return undefined;
    }
    const desc = Object.getOwnPropertyDescriptor(cur, prop);
    if (desc !== undefined) {
      return desc;
    }
    cur = Object.getPrototypeOf(cur) as object | null;
    depth += 1;
  }
  return undefined;
}

function validateAdapter(raw: unknown): ValidationResult<Adapter> {
  if (typeof raw !== 'object' || raw === null || utilTypes.isProxy(raw)) {
    return { ok: false, reason: 'adapter must be a non-proxy object' };
  }
  try {
    if (Array.isArray(raw)) {
      return { ok: false, reason: 'adapter must be an object' };
    }
    const methods = ['assertPristine', 'seed', 'inspect', 'exportBackup', 'importBackup'] as const;
    for (const method of methods) {
      // Check property descriptor without invoking getters (RT-004 / RT-010)
      const desc = findMethodDescriptor(raw, method);
      if (
        !desc ||
        desc.get !== undefined ||
        desc.set !== undefined ||
        !('value' in desc) ||
        typeof desc.value !== 'function' ||
        utilTypes.isProxy(desc.value)
      ) {
        return { ok: false, reason: `adapter.${method} must be a plain function property` };
      }
    }
    return { ok: true, value: raw as Adapter };
  } catch {
    return { ok: false, reason: 'adapter introspection threw unexpectedly' };
  }
}

export function validateCaseConfig(raw: unknown): ValidationResult<CaseConfig> {
  try {
    return validateCaseConfigInner(raw);
  } catch {
    return { ok: false, reason: 'Config validation threw unexpectedly' };
  }
}

function validateCaseConfigInner(raw: unknown): ValidationResult<CaseConfig> {
  if (!isPlainObject(raw)) {
    return { ok: false, reason: 'config must be a plain object' };
  }
  const keysRes = checkNoAccessorsAndOwnKeys(raw, CONFIG_KEYS);
  if (!keysRes.ok) {
    return keysRes;
  }
  const idRes = validateCaseId(raw['id']);
  if (!idRes.ok) {
    return idRes;
  }
  if (raw['syntheticOnly'] !== true) {
    return { ok: false, reason: 'syntheticOnly must be explicitly true' };
  }
  const originRes = validateOrigin(raw['origin']);
  if (!originRes.ok) {
    return originRes;
  }
  const expectedRes = validateExpected(raw['expected']);
  if (!expectedRes.ok) {
    return expectedRes;
  }
  const adapterRes = validateAdapter(raw['adapter']);
  if (!adapterRes.ok) {
    return adapterRes;
  }
  return {
    ok: true,
    value: {
      id: idRes.value,
      origin: originRes.value,
      syntheticOnly: true,
      expected: expectedRes.value,
      adapter: adapterRes.value,
    },
  };
}
