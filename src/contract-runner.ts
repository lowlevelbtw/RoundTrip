import { runRecoveryContractInternal } from './runner.js';
import type { RecoveryContractConfig, RecoveryContractReport } from './contract-types.js';
/** Execute a synthetic local Phase B contract using the same guarded lifecycle as Phase A. */
export async function runRecoveryContract(config: RecoveryContractConfig): Promise<RecoveryContractReport> {
  return runRecoveryContractInternal(config);
}
