import type { Page } from 'playwright';
import type { Adapter, CleanupStatus, CoverageSummary, EnvironmentInfo, Expected, FindingCode, StageStatus, StageName, Verdict } from './types.js';
export type RecoveryContractKind = 'malformed-rejection' | 'historical-import' | 'duplicate-import';
export type DuplicatePolicy = 'reject' | 'idempotent';
export type ImportOutcome = 'accepted' | 'rejected';
export interface RecoveryContractAdapter extends Omit<Adapter, 'importBackup'> {
  /** Explicit, completed UI result; a thrown error is never evidence of rejection. */
  attemptImport(page: Page, absolutePath: string): Promise<ImportOutcome>;
}
export interface PinnedBackup {
  readonly bytes: Uint8Array;
  readonly sha256: string;
  readonly fixtureVersion: string;
}
interface BaseRecoveryContractConfig {
  id: string;
  origin: string;
  syntheticOnly: true;
  expected: Expected;
  adapter: RecoveryContractAdapter;
}
export type RecoveryContractConfig = BaseRecoveryContractConfig & (
  | { kind: 'malformed-rejection'; backup: PinnedBackup }
  | { kind: 'historical-import'; backup: PinnedBackup }
  | { kind: 'duplicate-import'; duplicatePolicy: DuplicatePolicy }
);
export type ContractStageName = StageName | 'target-seed' | 'target-before' | 'duplicate-import' | 'duplicate-after' | 'duplicate-reload';
export type ContractFindingCode = FindingCode | 'IMPORT_OUTCOME_MISMATCH';
export interface ContractFinding { stage: ContractStageName; code: ContractFindingCode; ordinal?: number }
export interface ContractStageResult { name: ContractStageName; status: StageStatus }
export interface RecoveryContractReport {
  schemaVersion: 1;
  kind: RecoveryContractKind | 'invalid-contract';
  duplicatePolicy: DuplicatePolicy | null;
  caseId: string;
  verdict: Verdict;
  stages: ContractStageResult[];
  findings: ContractFinding[];
  findingCount: number;
  truncated: boolean;
  coverage: CoverageSummary;
  environment: EnvironmentInfo;
  cleanup: CleanupStatus;
}
export const CONTRACT_STAGE_ORDERS: Readonly<Record<RecoveryContractReport['kind'], readonly ContractStageName[]>> = Object.freeze({
  'malformed-rejection': Object.freeze<ContractStageName[]>(['validate','target-pristine','target-seed','target-before','import','target-after','target-reload','artifact-integrity','cleanup']),
  'historical-import': Object.freeze<ContractStageName[]>(['validate','target-pristine','import','target-after','target-reload','artifact-integrity','cleanup']),
  'duplicate-import': Object.freeze<ContractStageName[]>(['validate','source-pristine','seed','source-before','export','target-pristine','import','target-after','target-reload','duplicate-import','duplicate-after','duplicate-reload','source-after','artifact-integrity','cleanup']),
  'invalid-contract': Object.freeze<ContractStageName[]>(['validate','cleanup']),
});
