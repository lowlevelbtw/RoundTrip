# Product requirements — RoundTrip v0.1
**Audience:** developers maintaining local-only web applications with backup and restore features. **Job:** verify that synthetic records, relationships and binary attachments survive a real backup recovery cycle in CI.

## Must ship for prototype A
| ID | Requirement | Acceptance |
|---|---|---|
| R01 | Typed ESM SDK and trusted adapter interface | Clean build, declarations, one working example |
| R02 | Two fresh browser contexts, explicit local target | Different context objects, target pristine assertion, original untouched by import |
| R03 | Real export download and import file input | Await download, persist in owned temp workspace, use exact bytes for restore |
| R04 | Independent expected snapshot | Source and target checked against literal fixture; export content never oracle |
| R05 | Exact record identity and semantic field comparison | Detect missing/extra/duplicate records and value/type differences |
| R06 | Attachment comparison | SHA-256 of raw bytes plus size/ID/owner; detect zero-length vs missing |
| R07 | Stable JSON verdict and exit mapping for example | PASS=0, FAIL=1, UNVERIFIED=2; no false pass for empty or malformed evidence |
| R08 | Safety bounds | Synthetic-only opt-in, localhost allowlist, bounded waits/artifacts, no raw payload in default report |
| R09 | Genuine app fixture | Healthy plus drop-record and corrupt-attachment variants, same production-like UI path |
| R10 | Evidence | Full archive, dependency lock, commands/logs, limitations, checksums, no publication |

## Phase B (only after review)
R11 malformed backup rejection and destination state unchanged; R12 duplicate import policies (explicit reject or idempotent, no implicit assumption); R13 checked-in historical backup from a versioned fixture; R14 relationship integrity; R15 broader negative controls; R16 npm tarball install smoke test; R17 CI Ubuntu and Windows; R18 one independent integration; R19 docs, contribution and release gates. Phase A can implement strict relationship reference checks now to avoid invalid data passing, but historical and destructive rejection scenarios wait.

## Non-goals
Backups for consumers, arbitrary filesystem/database recovery, live production accounts, remote backend isolation, cloud sync, server databases, end-to-end encryption formats, cross-browser/OS assurances, service-worker/offline fidelity, exhaustive data discovery, visual similarity, load testing, unattended agent execution, AI, telemetry and hosted service. No public registry publication or repository creation without approval. No universal recovery claims. No direct raw DB writes for import (setup may seed through fixture UI or documented test-only interface). No automatic correction.

## User journey
Install local tarball (when phase B passes), create a trusted adapter, specify explicit synthetic expected state, start dedicated loopback dev app, execute recovery check, read structural findings, fix importer/exporter, rerun in CI. A failed setup or unsupported workflow is UNVERIFIED, not PASS.

## Success metrics and gate
Correct classification of every mandatory fixture; clean consumer install; documented scope; no raw payload in reports; repeatability across 3 sequential clean runs; no real production connections; honest independent review. Track time-to-first-check and adapter LOC against plain Playwright in phase A; report observations, not targets disguised as results. Independent integration and developer feedback are release gates, not completed facts.
