import { types as utilTypes } from 'node:util';
import { LIMITS, SAFE_CASE_ID_REGEX } from './limits.js';
import {
  STAGE_ORDER,
  type CleanupStatus,
  type CoverageSummary,
  type EnvironmentInfo,
  type Finding,
  type FindingCode,
  type RecoveryReport,
  type StageName,
  type StageResult,
  type StageStatus,
  type Verdict,
} from './types.js';

const STAGE_INDEX: ReadonlyMap<StageName, number> = new Map(
  STAGE_ORDER.map((name, idx) => [name, idx]),
);

const VALID_STAGES: ReadonlySet<string> = new Set(STAGE_ORDER);

const VALID_FINDING_CODES: ReadonlySet<FindingCode> = new Set([
  'INVALID_CONFIG',
  'INVALID_OBSERVATION',
  'SOURCE_NOT_PRISTINE',
  'TARGET_NOT_PRISTINE',
  'MISSING_RECORD',
  'EXTRA_RECORD',
  'DUPLICATE_RECORD',
  'FIELD_MISMATCH',
  'MISSING_ATTACHMENT',
  'EXTRA_ATTACHMENT',
  'DUPLICATE_ATTACHMENT',
  'ATTACHMENT_MISMATCH',
  'DANGLING_REFERENCE',
  'MISSING_RELATION',
  'EXTRA_RELATION',
  'DUPLICATE_RELATION',
  'EXPORT_FAILED',
  'IMPORT_FAILED',
  'ARTIFACT_CHANGED',
  'NETWORK_POLICY',
  'TIMEOUT',
  'CLEANUP_FAILED',
  'INTERNAL_ERROR',
]);

export const CONFIRMED_FAIL_CODES: ReadonlySet<FindingCode> = new Set([
  'SOURCE_NOT_PRISTINE',
  'TARGET_NOT_PRISTINE',
  'MISSING_RECORD',
  'EXTRA_RECORD',
  'DUPLICATE_RECORD',
  'FIELD_MISMATCH',
  'MISSING_ATTACHMENT',
  'EXTRA_ATTACHMENT',
  'DUPLICATE_ATTACHMENT',
  'ATTACHMENT_MISMATCH',
  'DANGLING_REFERENCE',
  'MISSING_RELATION',
  'EXTRA_RELATION',
  'DUPLICATE_RELATION',
  'ARTIFACT_CHANGED',
]);

export function createInitialStages(): Map<StageName, StageStatus> {
  const map = new Map<StageName, StageStatus>();
  for (const name of STAGE_ORDER) {
    map.set(name, 'NOT_RUN');
  }
  return map;
}

function compareFindingOrder(a: Finding, b: Finding): number {
  const stageDiff = (STAGE_INDEX.get(a.stage) ?? 999) - (STAGE_INDEX.get(b.stage) ?? 999);
  if (stageDiff !== 0) {
    return stageDiff;
  }
  if (a.code !== b.code) {
    return a.code < b.code ? -1 : 1;
  }
  return (a.ordinal ?? 0) - (b.ordinal ?? 0);
}

export function sortFindings(findings: readonly Finding[]): Finding[] {
  return [...findings]
    .map((f) => {
      const copy: Finding = { stage: f.stage, code: f.code };
      if (f.ordinal !== undefined) {
        copy.ordinal = f.ordinal;
      }
      return copy;
    })
    .sort(compareFindingOrder);
}

export function computeVerdict(
  stages: readonly StageResult[],
  allFindings: readonly Finding[],
  cleanup: CleanupStatus,
): Verdict {
  const hasConfirmedFail =
    stages.some((s) => s.status === 'FAIL') ||
    allFindings.some((f) => CONFIRMED_FAIL_CODES.has(f.code));
  if (hasConfirmedFail) {
    return 'FAIL';
  }
  const hasAllStages =
    stages.length === STAGE_ORDER.length &&
    STAGE_ORDER.every((name, idx) => stages[idx]?.name === name && stages[idx]?.status === 'PASS');
  if (hasAllStages && allFindings.length === 0 && cleanup === 'OK') {
    return 'PASS';
  }
  return 'UNVERIFIED';
}

export interface BuildReportInput {
  caseId: string;
  stages: ReadonlyMap<StageName, StageStatus>;
  findings: readonly Finding[];
  coverage: CoverageSummary;
  environment: EnvironmentInfo;
  cleanup: CleanupStatus;
}

export function buildReport(input: BuildReportInput): RecoveryReport {
  const safeCaseId = SAFE_CASE_ID_REGEX.test(input.caseId) ? input.caseId : 'invalid-case-id';
  const orderedStages: StageResult[] = STAGE_ORDER.map((name) => ({
    name,
    status: input.stages.get(name) ?? 'NOT_RUN',
  }));
  const sorted = sortFindings(input.findings);
  const findingCount = sorted.length;
  const truncated = findingCount > LIMITS.MAX_FINDINGS;
  const boundedFindings = truncated ? sorted.slice(0, LIMITS.MAX_FINDINGS) : sorted;
  const verdict = computeVerdict(orderedStages, sorted, input.cleanup);

  return {
    schemaVersion: 1,
    caseId: safeCaseId,
    verdict,
    stages: orderedStages,
    findings: boundedFindings,
    findingCount,
    truncated,
    coverage: {
      expectedRecords: input.coverage.expectedRecords,
      expectedAttachments: input.coverage.expectedAttachments,
      expectedRelations: input.coverage.expectedRelations,
    },
    environment: {
      node: input.environment.node,
      playwright: input.environment.playwright,
      browser: input.environment.browser,
      platform: input.environment.platform,
    },
    cleanup: input.cleanup,
  };
}

export function verdictToExitCode(verdict: Verdict): 0 | 1 | 2 {
  if (verdict === 'PASS') {
    return 0;
  }
  if (verdict === 'FAIL') {
    return 1;
  }
  return 2;
}

const VALID_VERDICTS = new Set(['PASS', 'FAIL', 'UNVERIFIED']);
const VALID_STAGE_STATUSES = new Set(['PASS', 'FAIL', 'UNVERIFIED', 'NOT_RUN']);
const VALID_CLEANUP = new Set(['OK', 'UNCERTAIN', 'NOT_RUN']);
const REPORT_KEYS = new Set([
  'schemaVersion',
  'caseId',
  'verdict',
  'stages',
  'findings',
  'findingCount',
  'truncated',
  'coverage',
  'environment',
  'cleanup',
]);
const COVERAGE_KEYS = new Set(['expectedRecords', 'expectedAttachments', 'expectedRelations']);
const ENV_KEYS = new Set(['node', 'playwright', 'browser', 'platform']);

const FAIL_CAPABLE_STAGES: ReadonlySet<StageName> = new Set<StageName>([
  'source-pristine',
  'source-before',
  'target-pristine',
  'target-after',
  'target-reload',
  'source-after',
  'artifact-integrity',
]);

const COMPARISON_CODES: readonly FindingCode[] = [
  'MISSING_RECORD',
  'EXTRA_RECORD',
  'DUPLICATE_RECORD',
  'FIELD_MISMATCH',
  'MISSING_ATTACHMENT',
  'EXTRA_ATTACHMENT',
  'DUPLICATE_ATTACHMENT',
  'ATTACHMENT_MISMATCH',
  'DANGLING_REFERENCE',
  'MISSING_RELATION',
  'EXTRA_RELATION',
  'DUPLICATE_RELATION',
];

const ALLOWED_CODES_BY_STAGE: Readonly<Record<StageName, ReadonlySet<FindingCode>>> = {
  validate: new Set<FindingCode>(['INVALID_CONFIG']),
  'source-pristine': new Set<FindingCode>(['SOURCE_NOT_PRISTINE', 'INVALID_OBSERVATION', 'NETWORK_POLICY', 'TIMEOUT', 'INTERNAL_ERROR']),
  seed: new Set<FindingCode>(['NETWORK_POLICY', 'TIMEOUT', 'INTERNAL_ERROR']),
  'source-before': new Set<FindingCode>([...COMPARISON_CODES, 'INVALID_OBSERVATION', 'NETWORK_POLICY', 'TIMEOUT', 'INTERNAL_ERROR']),
  export: new Set<FindingCode>(['EXPORT_FAILED', 'NETWORK_POLICY', 'TIMEOUT', 'INTERNAL_ERROR']),
  'target-pristine': new Set<FindingCode>(['TARGET_NOT_PRISTINE', 'INVALID_OBSERVATION', 'NETWORK_POLICY', 'TIMEOUT', 'INTERNAL_ERROR']),
  import: new Set<FindingCode>(['IMPORT_FAILED', 'NETWORK_POLICY', 'TIMEOUT', 'INTERNAL_ERROR']),
  'target-after': new Set<FindingCode>([...COMPARISON_CODES, 'INVALID_OBSERVATION', 'NETWORK_POLICY', 'TIMEOUT', 'INTERNAL_ERROR']),
  'target-reload': new Set<FindingCode>([...COMPARISON_CODES, 'INVALID_OBSERVATION', 'NETWORK_POLICY', 'TIMEOUT', 'INTERNAL_ERROR']),
  'source-after': new Set<FindingCode>([...COMPARISON_CODES, 'INVALID_OBSERVATION', 'NETWORK_POLICY', 'TIMEOUT', 'INTERNAL_ERROR']),
  'artifact-integrity': new Set<FindingCode>(['ARTIFACT_CHANGED', 'NETWORK_POLICY', 'TIMEOUT', 'INTERNAL_ERROR']),
  cleanup: new Set<FindingCode>(['CLEANUP_FAILED']),
};

function assertPlainObjectWithExactKeys(
  value: unknown,
  allowedKeys: ReadonlySet<string>,
  label: string,
  optionalKeys?: ReadonlySet<string>,
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || utilTypes.isProxy(value) || Array.isArray(value)) {
    throw new Error(`${label} must be a plain object`);
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    throw new Error(`${label} must be a plain object`);
  }
  if (Object.getOwnPropertySymbols(value).length > 0) {
    throw new Error(`${label} must not have symbol keys`);
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj);
  const allNames = Object.getOwnPropertyNames(obj);
  if (allNames.length !== keys.length) {
    throw new Error(`${label} must not have non-enumerable own properties`);
  }
  const out: Record<string, unknown> = Object.create(null);
  for (const k of keys) {
    if (!allowedKeys.has(k)) {
      throw new Error(`${label} contains unexpected key "${k}"`);
    }
    const desc = Object.getOwnPropertyDescriptor(obj, k);
    if (!desc || !desc.enumerable || desc.get !== undefined || desc.set !== undefined || !('value' in desc)) {
      throw new Error(`${label}.${k} must be a plain data property`);
    }
    out[k] = desc.value;
  }
  for (const req of allowedKeys) {
    if (optionalKeys?.has(req)) {
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(out, req)) {
      throw new Error(`${label} is missing required key "${req}"`);
    }
  }
  return out;
}

/**
 * Validate a plain dense array without invoking any element getters (RT-011).
 * Rejects Proxy arrays, sparse arrays, accessor-backed elements, and custom properties.
 */
function assertPlainDenseArray(
  value: unknown,
  label: string,
  lengthRule: { max: number; exact?: true; error: string },
): unknown[] {
  if (typeof value !== 'object' || value === null || utilTypes.isProxy(value) || !Array.isArray(value)) {
    throw new Error(`${label} must be a plain array`);
  }
  if (Object.getPrototypeOf(value) !== Array.prototype) {
    throw new Error(`${label} must have Array.prototype`);
  }
  // Reject out-of-contract lengths before enumerating/copying entries.
  // Stages must have exactly the normative count; visible findings are capped.
  const len = value.length;
  if (len > lengthRule.max || (lengthRule.exact && len !== lengthRule.max)) {
    throw new Error(lengthRule.error);
  }
  if (Object.getOwnPropertySymbols(value).length > 0) {
    throw new Error(`${label} must not have symbol keys`);
  }
  const ownNames = Object.getOwnPropertyNames(value);
  // A dense plain array with no extra properties has exactly len + 1 own property names: '0'..'len-1' and 'length'
  if (ownNames.length !== len + 1) {
    throw new Error(`${label} must be a dense array with no custom properties`);
  }
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    const desc = Object.getOwnPropertyDescriptor(value, String(i));
    if (
      !desc ||
      !desc.enumerable ||
      desc.get !== undefined ||
      desc.set !== undefined ||
      !('value' in desc)
    ) {
      throw new Error(`${label}[${i}] must be a plain enumerable data element`);
    }
    out.push(desc.value);
  }
  return out;
}

function isNonNegativeSafeInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && !Object.is(v, -0) && v >= 0;
}

function isPositiveSafeInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && !Object.is(v, -0) && v >= 1;
}

/**
 * Complete recursive structural & domain-invariant validator for normative Report Schema v1 (RT-005 / RT-011).
 * Note: This validates structural schema and domain invariants; it is not a cryptographic proof of provenance.
 */
export function assertValidReportSchema(report: unknown): asserts report is RecoveryReport {
  const obj = assertPlainObjectWithExactKeys(report, REPORT_KEYS, 'Report');

  if (obj['schemaVersion'] !== 1) {
    throw new Error('Report schemaVersion must be 1');
  }
  if (typeof obj['caseId'] !== 'string' || !SAFE_CASE_ID_REGEX.test(obj['caseId'])) {
    throw new Error('Report caseId must be a safe synthetic label');
  }
  const verdict = obj['verdict'];
  if (typeof verdict !== 'string' || !VALID_VERDICTS.has(verdict)) {
    throw new Error('Report verdict is invalid');
  }
  const cleanup = obj['cleanup'];
  if (typeof cleanup !== 'string' || !VALID_CLEANUP.has(cleanup)) {
    throw new Error('Report cleanup status is invalid');
  }

  // Validate coverage counts and Phase A hard caps (RT-011 / ADR-A04)
  const cov = assertPlainObjectWithExactKeys(obj['coverage'], COVERAGE_KEYS, 'Report.coverage');
  const expectedRecords = cov['expectedRecords'];
  const expectedAttachments = cov['expectedAttachments'];
  const expectedRelations = cov['expectedRelations'];
  if (
    !isNonNegativeSafeInt(expectedRecords) ||
    !isNonNegativeSafeInt(expectedAttachments) ||
    !isNonNegativeSafeInt(expectedRelations)
  ) {
    throw new Error('Report.coverage counts must be non-negative safe integers');
  }
  if (
    expectedRecords > LIMITS.MAX_RECORDS ||
    expectedAttachments > LIMITS.MAX_ATTACHMENTS ||
    expectedRelations > LIMITS.MAX_RELATIONS
  ) {
    throw new Error('Report.coverage counts exceed Phase A hard limits');
  }

  // Validate environment
  const env = assertPlainObjectWithExactKeys(obj['environment'], ENV_KEYS, 'Report.environment');
  if (typeof env['node'] !== 'string' || env['node'].length === 0) {
    throw new Error('Report.environment.node must be a non-empty string');
  }
  if (typeof env['playwright'] !== 'string' || env['playwright'].length === 0) {
    throw new Error('Report.environment.playwright must be a non-empty string');
  }
  if (env['browser'] !== null && (typeof env['browser'] !== 'string' || env['browser'].length === 0)) {
    throw new Error('Report.environment.browser must be null or a non-empty string');
  }
  if (typeof env['platform'] !== 'string' || env['platform'].length === 0) {
    throw new Error('Report.environment.platform must be a non-empty string');
  }

  // Validate stages (descriptor-safe plain dense array)
  const rawStages = assertPlainDenseArray(obj['stages'], 'Report.stages', {
    max: STAGE_ORDER.length,
    exact: true,
    error: 'Report stages must match normative stage list',
  });
  const stages: StageResult[] = [];
  const stageMap = new Map<StageName, StageStatus>();
  const stageKeys = new Set(['name', 'status']);
  for (let i = 0; i < STAGE_ORDER.length; i += 1) {
    const s = assertPlainObjectWithExactKeys(rawStages[i], stageKeys, `Report.stages[${i}]`);
    const expectedName = STAGE_ORDER[i]!;
    if (s['name'] !== expectedName) {
      throw new Error(`Report.stages[${i}].name must be "${expectedName}"`);
    }
    const status = s['status'];
    if (typeof status !== 'string' || !VALID_STAGE_STATUSES.has(status)) {
      throw new Error(`Report.stages[${i}].status is invalid`);
    }
    if (status === 'FAIL' && !FAIL_CAPABLE_STAGES.has(expectedName)) {
      throw new Error(`Report.stages[${i}] ("${expectedName}") cannot have status FAIL`);
    }
    stages.push({ name: expectedName, status: status as StageStatus });
    stageMap.set(expectedName, status as StageStatus);
  }

  // Cleanup field vs cleanup stage consistency
  const cleanupStageStatus = stageMap.get('cleanup')!;
  if (
    (cleanup === 'OK' && cleanupStageStatus !== 'PASS') ||
    (cleanup === 'UNCERTAIN' && cleanupStageStatus !== 'UNVERIFIED') ||
    (cleanup === 'NOT_RUN' && cleanupStageStatus !== 'NOT_RUN')
  ) {
    throw new Error('Report cleanup status contradicts cleanup stage status');
  }

  // Normative sequential pipeline progression invariants (RT-017)
  const validateStatus = stageMap.get('validate')!;
  if (validateStatus === 'NOT_RUN') {
    throw new Error('Report validate stage cannot be NOT_RUN');
  }
  if (validateStatus !== 'PASS') {
    for (let i = 1; i < STAGE_ORDER.length; i += 1) {
      if (stages[i]!.status !== 'NOT_RUN') {
        throw new Error(`Stage "${stages[i]!.name}" cannot run when validate status is "${validateStatus}"`);
      }
    }
    if (env['browser'] !== null) {
      throw new Error('Browser must be null when validate did not PASS');
    }
    if (expectedRecords !== 0 || expectedAttachments !== 0 || expectedRelations !== 0) {
      throw new Error('Coverage must be zero when validate did not PASS');
    }
  } else {
    // Validation always requires at least one record and one attachment,
    // even if a later stage cannot complete.
    if (expectedRecords < 1 || expectedAttachments < 1) {
      throw new Error('Validate PASS requires non-empty Phase A coverage');
    }
    if (cleanupStageStatus === 'NOT_RUN') {
      throw new Error('Cleanup stage cannot be NOT_RUN after validate PASS');
    }
    for (let i = 1; i <= 10; i += 1) {
      if (stages[i]!.status === 'NOT_RUN') {
        continue;
      }
      for (let j = 0; j < i; j += 1) {
        const prev = stages[j]!;
        if (prev.status === 'NOT_RUN') {
          throw new Error(`Stage "${stages[i]!.name}" cannot run while earlier stage "${prev.name}" is NOT_RUN`);
        }
        if (j <= 6 && prev.status !== 'PASS') {
          throw new Error(`Stage "${stages[i]!.name}" cannot run after halting stage "${prev.name}" had status "${prev.status}"`);
        }
      }
    }
  }

  // Validate findings (descriptor-safe plain dense array), findingCount, truncated
  const rawFindings = assertPlainDenseArray(obj['findings'], 'Report.findings', {
    max: LIMITS.MAX_FINDINGS,
    error: 'Report findings exceeds cap',
  });
  const findingCount = obj['findingCount'];
  const truncated = obj['truncated'];
  if (!isNonNegativeSafeInt(findingCount) || typeof truncated !== 'boolean') {
    throw new Error('Report findings metadata is invalid');
  }
  if (truncated !== (findingCount > LIMITS.MAX_FINDINGS)) {
    throw new Error('Report truncated flag inconsistent with findingCount');
  }
  if (truncated && rawFindings.length !== LIMITS.MAX_FINDINGS) {
    throw new Error('Truncated report must include exactly MAX_FINDINGS visible items');
  }
  if (!truncated && rawFindings.length !== findingCount) {
    throw new Error('Report findings length inconsistent with findingCount');
  }

  const findingAllowed = new Set(['stage', 'code', 'ordinal']);
  const findingOptional = new Set(['ordinal']);
  const findings: Finding[] = [];
  const failStagesWithVisibleFindings = new Set<StageName>();
  const stagesWithVisibleFindings = new Set<StageName>();
  for (let i = 0; i < rawFindings.length; i += 1) {
    const fo = assertPlainObjectWithExactKeys(
      rawFindings[i],
      findingAllowed,
      `Report.findings[${i}]`,
      findingOptional,
    );
    const stage = fo['stage'];
    const code = fo['code'];
    if (typeof stage !== 'string' || !VALID_STAGES.has(stage)) {
      throw new Error(`Report.findings[${i}].stage is invalid`);
    }
    if (typeof code !== 'string' || !VALID_FINDING_CODES.has(code as FindingCode)) {
      throw new Error(`Report.findings[${i}].code is invalid`);
    }
    const stageName = stage as StageName;
    const findingCode = code as FindingCode;
    const stageStatus = stageMap.get(stageName)!;
    if (stageStatus === 'NOT_RUN') {
      throw new Error(`Report.findings[${i}] references NOT_RUN stage "${stageName}"`);
    }
    if (stageStatus === 'PASS') {
      throw new Error(`Report.findings[${i}] contradicts PASS stage "${stageName}"`);
    }
    if (!ALLOWED_CODES_BY_STAGE[stageName].has(findingCode)) {
      throw new Error(`Report.findings[${i}] code "${findingCode}" is invalid for stage "${stageName}"`);
    }
    stagesWithVisibleFindings.add(stageName);
    if (CONFIRMED_FAIL_CODES.has(findingCode)) {
      if (stageStatus !== 'FAIL') {
        throw new Error(`Report.findings[${i}] confirmed FAIL code contradicts stage "${stageName}" status "${stageStatus}"`);
      }
      failStagesWithVisibleFindings.add(stageName);
    }
    if (findingCode === 'CLEANUP_FAILED' && stageName === 'cleanup' && stageStatus !== 'UNVERIFIED') {
      throw new Error('CLEANUP_FAILED finding contradicts cleanup stage status');
    }

    const finding: Finding = { stage: stageName, code: findingCode };
    if (Object.prototype.hasOwnProperty.call(fo, 'ordinal')) {
      if (!isPositiveSafeInt(fo['ordinal'])) {
        throw new Error(`Report.findings[${i}].ordinal must be a positive safe integer`);
      }
      finding.ordinal = fo['ordinal'];
    }
    if (i > 0 && compareFindingOrder(findings[i - 1]!, finding) > 0) {
      throw new Error('Report.findings are not in deterministic sorted order');
    }
    // The runner numbers each comparison finding and can reuse an ordinal
    // across distinct finding codes; exact duplicate numbered findings
    // cannot represent distinct evidence. Preserve the optional-ordinal API.
    const previous = findings[i - 1];
    if (previous && finding.ordinal !== undefined &&
        compareFindingOrder(previous, finding) === 0) {
      throw new Error('Report.findings contains a duplicate numbered finding');
    }
    findings.push(finding);
  }

  // Verdict consistency, lifecycle, & precedence rules (RT-011)
  const failStages = stages.filter((s) => s.status === 'FAIL');
  const hasFailStage = failStages.length > 0;
  const hasVisibleFailCode = findings.some((f) => CONFIRMED_FAIL_CODES.has(f.code));
  const allStagesPassed = stages.every((s) => s.status === 'PASS');

  if (verdict === 'PASS') {
    if (!allStagesPassed || findingCount !== 0 || cleanup !== 'OK') {
      throw new Error('PASS verdict requires all stages PASS, zero findings, and cleanup OK');
    }
    if (env['browser'] === null) {
      throw new Error('PASS verdict requires a non-null browser version');
    }
  } else if (verdict === 'FAIL') {
    // Truncation never erases stage FAIL status; genuine FAIL always has at least one FAIL stage
    if (!hasFailStage) {
      throw new Error('FAIL verdict requires at least one stage with status FAIL');
    }
    if (stageMap.get('validate') !== 'PASS') {
      throw new Error('FAIL verdict requires validate stage to be PASS');
    }
    if (!truncated) {
      for (const fs of failStages) {
        if (!failStagesWithVisibleFindings.has(fs.name)) {
          throw new Error(`Untruncated FAIL stage "${fs.name}" is missing a confirmed FAIL finding`);
        }
      }
    }
  } else if (verdict === 'UNVERIFIED') {
    if (hasFailStage || hasVisibleFailCode) {
      throw new Error('UNVERIFIED verdict contradicts confirmed FAIL stage or finding');
    }
    if (allStagesPassed && findingCount === 0 && cleanup === 'OK') {
      throw new Error('UNVERIFIED verdict contradicts all-PASS clean state');
    }
  }

  // Every UNVERIFIED stage must have at least one finding when untruncated (RT-017)
  if (!truncated) {
    for (const s of stages) {
      if (s.status === 'UNVERIFIED' && !stagesWithVisibleFindings.has(s.name)) {
        throw new Error(`Untruncated UNVERIFIED stage "${s.name}" is missing a finding`);
      }
    }
  }
}
