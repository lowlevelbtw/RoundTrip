# Normative adapter and observation contract (draft API v0.1)
Implement these public shapes or request an ADR before changing them. TypeScript snippets specify design, not tested code.

```ts
import type { Page, Download } from 'playwright';
type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type RecordState = { collection: string; id: string; fields: Record<string, Json> };
type AttachmentState = { id: string; owner: {collection:string; id:string}; bytes: Uint8Array };
type Relation = { from: {collection:string; id:string}; kind:string; to:{collection:string; id:string} };
type Observation = { records: RecordState[]; attachments: AttachmentState[]; relations: Relation[] };
type ExpectedAttachment = Omit<AttachmentState, 'bytes'> & { size: number; sha256: string };
type Expected = { records: RecordState[]; attachments: ExpectedAttachment[]; relations: Relation[] };
interface Adapter {
  assertPristine(page: Page): Promise<boolean>;
  seed(page: Page): Promise<void>; // source only; synthetic fixture
  inspect(page: Page): Promise<Observation>; // independent read, no writes
  exportBackup(page: Page): Promise<Download>; // app UI, await event before action
  importBackup(page: Page, absolutePath: string): Promise<void>; // actual UI; persisted completion
}
interface CaseConfig { id: string; origin: string; syntheticOnly: true; expected: Expected; adapter: Adapter; }
// runRecovery(config: CaseConfig): Promise<RecoveryReport>
```
Expected fixture and adapter should be provided independently; both trusted. SDK hashes observed raw attachment bytes itself, rather than trusting a checksum supplied by the adapter. Inspectors may read IndexedDB or UI through explicit test interfaces, but cannot simply call exporter or return expected fixture. Fixture app should write real browser storage and render UI; import and inspection must have separate read paths. Document what is and is not observed, and demonstrate a corruption mutation caught by inspector. In v0.1 coverage is exact for declared synthetic manifest; not a claim that all app data is covered.

## Comparison semantics
- IDs and collection names nonempty bounded strings, exact case and Unicode code-unit comparison, no normalization. Tuple identity implemented via nested Map or collision-safe structured encoding; never delimiter concatenation. Unique records by (collection,id), attachments by id, relationships by complete tuple. Duplicates fail if actual validly observed; duplicate expected input is invalid configuration.
- Expected contains at least one record and one attachment for phase A. Required arrays explicitly present; missing arrays or unsupported types are invalid evidence. Empty target before import is valid and must be checked, not compared to expected. Expected relations may be empty. Observed dangling relations or attachment owners are confirmed invalid state (FAIL); invalid expected references are config error.
- JSON fields: accept only finite safe integer numbers or finite non-integer numbers (reject non-safe integer numbers and negative zero for this version); null differs from absent; number differs from string; arrays ordered; object property order irrelevant; keys exact. No dates, BigInt, undefined, NaN, Infinity, functions, sparse arrays, accessors, cycles, nonplain objects, unexpected top-level keys. Do not coerce or stringify away invalid values. Treat `__proto__`, `constructor`, `prototype` as own data keys safely using Map/null-prototype or reject explicitly as unsupported (document chosen approach; prefer rejection in A). Validate runtime boundaries even when TS typed. Structured clone or copy validated data to prevent later mutation. Reject shared mutable observation buffers or copy before hashing. Attachment bytes Uint8Array (including empty arrays), size and lowercase 64-hex SHA-256; hash bytes not base64 text. No ordering significance for record/attachment/relation collections. Exact values, no field exclusions or tolerance. Distinguish missing vs unexpected vs mismatch; no raw IDs/values in report by default. Duplicate actual records cannot be silently overwritten.

## Report schema v1 (normative fields)
`{schemaVersion:1,caseId:string,verdict:'PASS'|'FAIL'|'UNVERIFIED',stages:[{name,status:'PASS'|'FAIL'|'UNVERIFIED'|'NOT_RUN'}],findings:[{stage,code,ordinal?:number}],findingCount:number,truncated:boolean,coverage:{expectedRecords:number,expectedAttachments:number,expectedRelations:number},environment:{node:string,playwright:string,browser:string|null,platform:string},cleanup:'OK'|'UNCERTAIN'|'NOT_RUN'}`.
Stages ordered: validate, source-pristine, seed, source-before, export, target-pristine, import, target-after, target-reload, source-after, artifact-integrity, cleanup. If a stage is skipped it is NOT_RUN. Findings use codes e.g. INVALID_CONFIG, INVALID_OBSERVATION, SOURCE_NOT_PRISTINE, TARGET_NOT_PRISTINE, MISSING_RECORD, EXTRA_RECORD, DUPLICATE_RECORD, FIELD_MISMATCH, MISSING_ATTACHMENT, EXTRA_ATTACHMENT, DUPLICATE_ATTACHMENT, ATTACHMENT_MISMATCH, DANGLING_REFERENCE, MISSING_RELATION, EXTRA_RELATION, DUPLICATE_RELATION, EXPORT_FAILED, IMPORT_FAILED, ARTIFACT_CHANGED, NETWORK_POLICY, TIMEOUT, CLEANUP_FAILED, INTERNAL_ERROR. Add codes with docs and tests. No arbitrary exception messages, paths, filenames, URLs, field names, IDs, payloads, hashes or stack traces in default report. Case IDs restricted to safe synthetic labels. Optional debugging deferred. Report schema validated via runtime checks/tests; define JSON schema file in B. Example maps verdicts to exit codes 0/1/2; runner SDK does not call process.exit.
