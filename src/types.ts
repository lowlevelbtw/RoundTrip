import type { Page, Download } from 'playwright';

export type Json =
  | null
  | boolean
  | number
  | string
  | Json[]
  | { [key: string]: Json };

export interface RecordRef {
  collection: string;
  id: string;
}

export interface RecordState {
  collection: string;
  id: string;
  fields: Record<string, Json>;
}

export interface AttachmentState {
  id: string;
  owner: RecordRef;
  bytes: Uint8Array;
}

export interface Relation {
  from: RecordRef;
  kind: string;
  to: RecordRef;
}

export interface Observation {
  records: RecordState[];
  attachments: AttachmentState[];
  relations: Relation[];
}

export type ExpectedAttachment = Omit<AttachmentState, 'bytes'> & {
  size: number;
  sha256: string;
};

export interface Expected {
  records: RecordState[];
  attachments: ExpectedAttachment[];
  relations: Relation[];
}

export interface Adapter {
  assertPristine(page: Page): Promise<boolean>;
  seed(page: Page): Promise<void>;
  inspect(page: Page): Promise<Observation>;
  exportBackup(page: Page): Promise<Download>;
  importBackup(page: Page, absolutePath: string): Promise<void>;
}

export interface CaseConfig {
  id: string;
  origin: string;
  syntheticOnly: true;
  expected: Expected;
  adapter: Adapter;
}

export type Verdict = 'PASS' | 'FAIL' | 'UNVERIFIED';

export type StageName =
  | 'validate'
  | 'source-pristine'
  | 'seed'
  | 'source-before'
  | 'export'
  | 'target-pristine'
  | 'import'
  | 'target-after'
  | 'target-reload'
  | 'source-after'
  | 'artifact-integrity'
  | 'cleanup';

export const STAGE_ORDER: readonly StageName[] = Object.freeze([
  'validate',
  'source-pristine',
  'seed',
  'source-before',
  'export',
  'target-pristine',
  'import',
  'target-after',
  'target-reload',
  'source-after',
  'artifact-integrity',
  'cleanup',
]);

export type StageStatus = 'PASS' | 'FAIL' | 'UNVERIFIED' | 'NOT_RUN';

export interface StageResult {
  name: StageName;
  status: StageStatus;
}

export type FindingCode =
  | 'INVALID_CONFIG'
  | 'INVALID_OBSERVATION'
  | 'SOURCE_NOT_PRISTINE'
  | 'TARGET_NOT_PRISTINE'
  | 'MISSING_RECORD'
  | 'EXTRA_RECORD'
  | 'DUPLICATE_RECORD'
  | 'FIELD_MISMATCH'
  | 'MISSING_ATTACHMENT'
  | 'EXTRA_ATTACHMENT'
  | 'DUPLICATE_ATTACHMENT'
  | 'ATTACHMENT_MISMATCH'
  | 'DANGLING_REFERENCE'
  | 'MISSING_RELATION'
  | 'EXTRA_RELATION'
  | 'DUPLICATE_RELATION'
  | 'EXPORT_FAILED'
  | 'IMPORT_FAILED'
  | 'ARTIFACT_CHANGED'
  | 'NETWORK_POLICY'
  | 'TIMEOUT'
  | 'CLEANUP_FAILED'
  | 'INTERNAL_ERROR';

export interface Finding {
  stage: StageName;
  code: FindingCode;
  ordinal?: number;
}

export interface CoverageSummary {
  expectedRecords: number;
  expectedAttachments: number;
  expectedRelations: number;
}

export interface EnvironmentInfo {
  node: string;
  playwright: string;
  browser: string | null;
  platform: string;
}

export type CleanupStatus = 'OK' | 'UNCERTAIN' | 'NOT_RUN';

export interface RecoveryReport {
  schemaVersion: 1;
  caseId: string;
  verdict: Verdict;
  stages: StageResult[];
  findings: Finding[];
  findingCount: number;
  truncated: boolean;
  coverage: CoverageSummary;
  environment: EnvironmentInfo;
  cleanup: CleanupStatus;
}
