import { createHash } from 'node:crypto';
import type {
  AttachmentState,
  Expected,
  ExpectedAttachment,
  Finding,
  Json,
  Observation,
  RecordRef,
  RecordState,
  Relation,
  StageName,
} from './types.js';

export function sha256Bytes(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function isJsonEqual(a: Json, b: Json): boolean {
  if (a === b) {
    return true;
  }
  if (a === null || b === null) {
    return false;
  }
  if (typeof a !== typeof b) {
    return false;
  }
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i += 1) {
      if (!isJsonEqual(a[i] as Json, b[i] as Json)) {
        return false;
      }
    }
    return true;
  }
  if (Array.isArray(b)) {
    return false;
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    if (aKeys.length !== bKeys.length) {
      return false;
    }
    for (const key of aKeys) {
      if (!Object.prototype.hasOwnProperty.call(b, key)) {
        return false;
      }
      if (!isJsonEqual(a[key] as Json, b[key] as Json)) {
        return false;
      }
    }
    return true;
  }
  return false;
}

function refEqual(a: RecordRef, b: RecordRef): boolean {
  return a.collection === b.collection && a.id === b.id;
}

function attachmentMatches(expected: ExpectedAttachment, observed: AttachmentState): boolean {
  return refEqual(expected.owner, observed.owner) &&
    observed.bytes.byteLength === expected.size && sha256Bytes(observed.bytes) === expected.sha256;
}

function getRecord(
  map: Map<string, Map<string, RecordState>>,
  collection: string,
  id: string,
): RecordState | undefined {
  return map.get(collection)?.get(id);
}

function hasRecord(
  map: Map<string, Map<string, RecordState>>,
  ref: RecordRef,
): boolean {
  return map.get(ref.collection)?.has(ref.id) === true;
}

type RelationTree = Map<string, Map<string, Map<string, Map<string, Map<string, number>>>>>;

function incrementRelation(tree: RelationTree, rel: Relation): number {
  let m1 = tree.get(rel.from.collection);
  if (!m1) {
    m1 = new Map();
    tree.set(rel.from.collection, m1);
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
  const next = (m4.get(rel.to.id) ?? 0) + 1;
  m4.set(rel.to.id, next);
  return next;
}

function hasRelation(tree: RelationTree, rel: Relation): boolean {
  return (
    tree
      .get(rel.from.collection)
      ?.get(rel.from.id)
      ?.get(rel.kind)
      ?.get(rel.to.collection)
      ?.has(rel.to.id) === true
  );
}

/**
 * Pure semantic comparator.
 * Expects already validated and cloned Expected and Observation snapshots.
 * Uses nested Maps for collision-safe tuple identity (never delimiter concatenation).
 * Emits only redacted findings (stage, code, ordinal) with zero raw values or IDs.
 */
export function compareSnapshots(
  stage: StageName,
  expected: Expected,
  observed: Observation,
): Finding[] {
  const findings: Finding[] = [];
  let ordinal = 1;
  const push = (code: Finding['code']): void => {
    findings.push({ stage, code, ordinal });
    ordinal += 1;
  };

  // 1. Index expected records
  const expectedRecords = new Map<string, Map<string, RecordState>>();
  for (const rec of expected.records) {
    let colMap = expectedRecords.get(rec.collection);
    if (!colMap) {
      colMap = new Map<string, RecordState>();
      expectedRecords.set(rec.collection, colMap);
    }
    colMap.set(rec.id, rec);
  }

  // 2. Index observed records, detecting duplicates without silently overwriting
  const observedRecords = new Map<string, Map<string, RecordState>>();
  const conflictingDuplicateRecords = new Set<RecordState>();
  for (const rec of observed.records) {
    let colMap = observedRecords.get(rec.collection);
    if (!colMap) {
      colMap = new Map<string, RecordState>();
      observedRecords.set(rec.collection, colMap);
    }
    if (colMap.has(rec.id)) {
      push('DUPLICATE_RECORD');
      // Duplicates are already a confirmed failure, but do not lose distinct
      // mismatch evidence merely because an equal copy happened to be first.
      const exp = getRecord(expectedRecords, rec.collection, rec.id);
      if (exp && !isJsonEqual(exp.fields, rec.fields)) conflictingDuplicateRecords.add(exp);
      continue;
    }
    colMap.set(rec.id, rec);
  }

  // 3. Compare records: missing and field mismatch
  for (const expRec of expected.records) {
    const obsRec = getRecord(observedRecords, expRec.collection, expRec.id);
    if (!obsRec) {
      push('MISSING_RECORD');
      continue;
    }
    if (!isJsonEqual(expRec.fields, obsRec.fields) || conflictingDuplicateRecords.has(expRec)) {
      push('FIELD_MISMATCH');
    }
  }

  // 4. Extra observed records
  for (const [col, idMap] of observedRecords.entries()) {
    for (const id of idMap.keys()) {
      if (!getRecord(expectedRecords, col, id)) {
        push('EXTRA_RECORD');
      }
    }
  }

  // 5. Index expected attachments
  const expectedAttachments = new Map<string, ExpectedAttachment>();
  for (const att of expected.attachments) {
    expectedAttachments.set(att.id, att);
  }

  // 6. Index observed attachments, detecting duplicates and dangling owners
  const observedAttachments = new Map<string, AttachmentState>();
  const conflictingDuplicateAttachments = new Set<ExpectedAttachment>();
  for (const att of observed.attachments) {
    if (!hasRecord(observedRecords, att.owner)) {
      push('DANGLING_REFERENCE');
    }
    if (observedAttachments.has(att.id)) {
      push('DUPLICATE_ATTACHMENT');
      const exp = expectedAttachments.get(att.id);
      if (exp && !attachmentMatches(exp, att)) conflictingDuplicateAttachments.add(exp);
      continue;
    }
    observedAttachments.set(att.id, att);
  }

  // 7. Compare attachments: missing, owner, size, SHA-256 of raw bytes
  for (const expAtt of expected.attachments) {
    const obsAtt = observedAttachments.get(expAtt.id);
    if (!obsAtt) {
      push('MISSING_ATTACHMENT');
      continue;
    }
    if (!attachmentMatches(expAtt, obsAtt) || conflictingDuplicateAttachments.has(expAtt)) {
      push('ATTACHMENT_MISMATCH');
    }
  }

  // 8. Extra observed attachments
  for (const id of observedAttachments.keys()) {
    if (!expectedAttachments.has(id)) {
      push('EXTRA_ATTACHMENT');
    }
  }

  // 9. Index expected relations
  const expectedRelations: RelationTree = new Map();
  for (const rel of expected.relations) {
    incrementRelation(expectedRelations, rel);
  }

  // 10. Index observed relations, detecting duplicates and dangling endpoints
  const observedRelations: RelationTree = new Map();
  for (const rel of observed.relations) {
    if (!hasRecord(observedRecords, rel.from) || !hasRecord(observedRecords, rel.to)) {
      push('DANGLING_REFERENCE');
    }
    const count = incrementRelation(observedRelations, rel);
    if (count > 1) {
      push('DUPLICATE_RELATION');
    }
  }

  // 11. Missing relations
  for (const expRel of expected.relations) {
    if (!hasRelation(observedRelations, expRel)) {
      push('MISSING_RELATION');
    }
  }

  // 12. Extra relations (iterate unique observed relation tuples)
  for (const [fc, m1] of observedRelations.entries()) {
    for (const [fi, m2] of m1.entries()) {
      for (const [kind, m3] of m2.entries()) {
        for (const [tc, m4] of m3.entries()) {
          for (const ti of m4.keys()) {
            const tuple: Relation = {
              from: { collection: fc, id: fi },
              kind,
              to: { collection: tc, id: ti },
            };
            if (!hasRelation(expectedRelations, tuple)) {
              push('EXTRA_RELATION');
            }
          }
        }
      }
    }
  }

  return findings;
}

export function isObservationEmpty(observed: Observation): boolean {
  return (
    observed.records.length === 0 &&
    observed.attachments.length === 0 &&
    observed.relations.length === 0
  );
}
