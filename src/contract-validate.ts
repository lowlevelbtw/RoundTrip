import { createHash } from 'node:crypto';
import { types as utilTypes } from 'node:util';
import { LIMITS, LOWERCASE_SHA256_REGEX, SAFE_CASE_ID_REGEX } from './limits.js';
import type { Adapter, CaseConfig } from './types.js';
import { validateCaseConfig, type ValidationResult } from './validate.js';
import type { DuplicatePolicy, ImportOutcome, PinnedBackup, RecoveryContractAdapter, RecoveryContractKind } from './contract-types.js';
import type { Page } from 'playwright';

export interface ValidatedContract {
  base: CaseConfig;
  kind: RecoveryContractKind;
  duplicatePolicy: DuplicatePolicy | null;
  backup: PinnedBackup | null;
  attemptImport(page: Page, absolutePath: string): Promise<ImportOutcome>;
}
/** Never read untrusted getters, invoke proxy traps, or silently drop extra keys. */
export function exactDataObject(raw: unknown, keys: readonly string[], optional: readonly string[] = []): Record<string, unknown> {
  if (typeof raw !== 'object' || raw === null || utilTypes.isProxy(raw) || Array.isArray(raw)) throw new Error('Invalid object');
  const prototype = Object.getPrototypeOf(raw);
  if (prototype !== Object.prototype && prototype !== null) throw new Error('Invalid prototype');
  const all = Reflect.ownKeys(raw);
  if (all.some(k => typeof k !== 'string' || (!keys.includes(k) && !optional.includes(k)))) throw new Error('Invalid keys');
  const result: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const key of all) {
    const descriptor = Object.getOwnPropertyDescriptor(raw, key);
    if (typeof key !== 'string' || !descriptor || !descriptor.enumerable || !('value' in descriptor)) throw new Error('Invalid descriptor');
    result[key] = descriptor.value;
  }
  if (keys.some(key => !Object.hasOwn(result, key))) throw new Error('Missing key');
  return result;
}
function method(raw: object, key: keyof RecoveryContractAdapter): (...args: never[]) => unknown {
  let object: object | null = raw;
  for (let i = 0; object !== null && object !== Object.prototype && i <= 16; i++) {
    if (utilTypes.isProxy(object)) break;
    const d = Object.getOwnPropertyDescriptor(object, key);
    if (d) {
      if (!('value' in d) || typeof d.value !== 'function' || utilTypes.isProxy(d.value)) break;
      return d.value as (...args: never[]) => unknown;
    }
    object = Object.getPrototypeOf(object) as object | null;
  }
  throw new Error('Invalid adapter method');
}
function validatedBackup(raw: unknown): PinnedBackup {
  const b = exactDataObject(raw, ['bytes','sha256','fixtureVersion']);
  if (typeof b['sha256'] !== 'string' || !LOWERCASE_SHA256_REGEX.test(b['sha256']) || typeof b['fixtureVersion'] !== 'string' || !SAFE_CASE_ID_REGEX.test(b['fixtureVersion'])) throw new Error('Invalid backup metadata');
  const bytes = b['bytes'];
  if (typeof bytes !== 'object' || bytes === null || utilTypes.isProxy(bytes) || !utilTypes.isUint8Array(bytes)) throw new Error('Invalid backup bytes');
  const proto = Object.getPrototypeOf(bytes);
  if (proto !== Uint8Array.prototype && proto !== Buffer.prototype) throw new Error('Unsupported byte array subclass');
  const typedProto = Object.getPrototypeOf(Uint8Array.prototype) as object;
  const bufferGetter = Object.getOwnPropertyDescriptor(typedProto,'buffer')!.get!;
  const lengthGetter = Object.getOwnPropertyDescriptor(typedProto,'byteLength')!.get!;
  const length = Reflect.apply(lengthGetter, bytes, []) as number;
  const buffer = Reflect.apply(bufferGetter, bytes, []) as ArrayBufferLike;
  if (buffer instanceof SharedArrayBuffer || length < 1 || length > LIMITS.MAX_BACKUP_BYTES) throw new Error('Invalid backup bounds');
  const copied = new Uint8Array(length);
  Uint8Array.prototype.set.call(copied, bytes);
  if (createHash('sha256').update(copied).digest('hex') !== b['sha256']) throw new Error('Backup digest mismatch');
  return { bytes: copied, sha256: b['sha256'], fixtureVersion: b['fixtureVersion'] };
}
export function validateRecoveryContractConfig(raw: unknown): ValidationResult<ValidatedContract> {
  try {
    const baseKeys = ['id','origin','syntheticOnly','expected','adapter','kind'];
    const c = exactDataObject(raw, baseKeys, ['backup','duplicatePolicy']);
    const kind = c['kind'];
    if (kind !== 'malformed-rejection' && kind !== 'duplicate-import' && kind !== 'historical-import') throw new Error('Invalid kind');
    let backup: PinnedBackup | null = null;
    let duplicatePolicy: DuplicatePolicy | null = null;
    if (kind === 'duplicate-import') {
      if (Object.hasOwn(c,'backup') || (c['duplicatePolicy'] !== 'reject' && c['duplicatePolicy'] !== 'idempotent')) throw new Error('Invalid duplicate policy');
      duplicatePolicy = c['duplicatePolicy'];
    } else {
      if (Object.hasOwn(c,'duplicatePolicy') || !Object.hasOwn(c,'backup')) throw new Error('Missing or invalid pinned backup');
      backup = validatedBackup(c['backup']);
    }
    const rawAdapter = c['adapter'];
    if (typeof rawAdapter !== 'object' || rawAdapter === null || utilTypes.isProxy(rawAdapter) || Array.isArray(rawAdapter)) throw new Error('Invalid adapter');
    const m = {
      pristine: method(rawAdapter,'assertPristine'),
      seed: method(rawAdapter,'seed'),
      inspect: method(rawAdapter,'inspect'),
      exportBackup: method(rawAdapter,'exportBackup'),
      attemptImport: method(rawAdapter,'attemptImport'),
    };
    const invoke = <T>(fn: (...args: never[]) => unknown, args: unknown[]): Promise<T> => Reflect.apply(fn,rawAdapter,args) as Promise<T>;
    const attemptImport = (page: Page, path: string): Promise<ImportOutcome> => invoke<ImportOutcome>(m.attemptImport,[page,path]);
    const adapter: Adapter = {
      assertPristine: page => invoke(m.pristine,[page]),
      seed: page => invoke(m.seed,[page]),
      inspect: page => invoke(m.inspect,[page]),
      exportBackup: page => invoke(m.exportBackup,[page]),
      // Placeholder satisfies A's descriptor validator; B never uses this method.
      importBackup: async () => { throw new Error('Contract outcome must be observed explicitly'); },
    };
    const validated = validateCaseConfig({ id:c['id'],origin:c['origin'],syntheticOnly:c['syntheticOnly'],expected:c['expected'],adapter });
    if (!validated.ok) throw new Error('Invalid base config');
    return { ok:true, value:{ base:validated.value, kind, backup, duplicatePolicy, attemptImport } };
  } catch { return {ok:false,reason:'Invalid recovery contract configuration'}; }
}
