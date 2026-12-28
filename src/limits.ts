/**
 * Normative prototype Phase A limits (03_ARCHITECTURE.md + ADR-A04).
 * All limits are finite positive integers and cannot be increased in Phase A.
 */
export const LIMITS = Object.freeze({
  MAX_BACKUP_BYTES: 10 * 1024 * 1024, // 10 MiB
  MAX_RECORDS: 1_000,
  MAX_ATTACHMENTS: 100,
  MAX_RELATIONS: 2_000, // ADR-A04: bounded relationship count for Phase A
  MAX_ATTACHMENT_BYTES: 1 * 1024 * 1024, // 1 MiB
  MAX_TOTAL_ATTACHMENT_BYTES: 10 * 1024 * 1024, // 10 MiB
  MAX_JSON_DEPTH: 16,
  MAX_JSON_NODES: 100_000,
  MAX_STRING_BYTES: 16 * 1024, // 16 KiB
  MAX_MANIFEST_BYTES: 1 * 1024 * 1024, // 1 MiB serialized metadata budget
  MAX_FINDINGS: 100,
  STAGE_TIMEOUT_MS: 15_000,
  CASE_WATCHDOG_MS: 90_000,
  CLEANUP_GRACE_MS: 15_000,
} as const);

export const DANGEROUS_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

export const SAFE_CASE_ID_REGEX = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
export const CANONICAL_LOOPBACK_ORIGIN_REGEX = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/;
export const LOWERCASE_SHA256_REGEX = /^[0-9a-f]{64}$/;
