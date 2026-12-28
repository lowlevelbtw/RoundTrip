# Acceptance and regression matrix
All tests synthetic; actual status is NOT RUN. A = first implementation; B = later release preparation. Each executable case must assert exact verdict, stable finding code/stage where applicable, and no forbidden side effects. Keep intentionally buggy variants separate from production SDK. Tests must fail if the relevant check is removed or bypassed; no mocks replacing browser in integration cases.

| ID | Phase | Case | Expected |
|---|---|---|---|
| T01 | A | Healthy app, genuine export/import, target reload | PASS; every stage PASS |
| T02 | A | Import drops a record | FAIL MISSING_RECORD |
| T03 | A | Attachment bytes altered, same length | FAIL ATTACHMENT_MISMATCH |
| T04 | A | Source seed missing a record | FAIL before export |
| T05 | A | Target pre-populated | FAIL TARGET_NOT_PRISTINE; no import |
| T06 | A | Inspector returns invalid/missing arrays | UNVERIFIED INVALID_OBSERVATION |
| T07 | A | Duplicate actual identity | FAIL DUPLICATE_RECORD |
| T08 | A | Unexpected record | FAIL EXTRA_RECORD |
| T09 | A | Object order changes | PASS comparator |
| T10 | A | Array order, type, null vs absent, Unicode change | FAIL FIELD_MISMATCH (separate unit cases) |
| T11 | A | Identity tuples with delimiters / Unicode | Correct distinct identity |
| T12 | A | Empty attachment vs absent attachment | FAIL if absent; valid if expected empty |
| T13 | A | Source changed during export | FAIL source-after |
| T14 | A | Target lost data after reload | FAIL target-reload |
| T15 | A | Missing/extra relation, dangling owner | FAIL corresponding code |
| T16 | A | Invalid expected duplicate, NaN, unsafe number, cyclic, sparse, accessor, dangerous keys | UNVERIFIED INVALID_CONFIG; separate unit cases |
| T17 | A | Wrong origin, remote, userinfo, noncanonical loopback | UNVERIFIED before launch |
| T18 | A | Fixture attempts external HTTP request or redirect | Block; UNVERIFIED NETWORK_POLICY unless known FAIL |
| T19 | A | Failed/empty download, import throws | UNVERIFIED (separate cases) |
| T20 | A | Oversized manifest/attachment/file | UNVERIFIED; no pass |
| T21 | A | Timeout and cleanup failure | UNVERIFIED; no subsequent stage; cleanup uncertainty reported |
| T22 | A | Confirmed mismatch then cleanup failure | FAIL plus cleanup issue |
| T23 | A | Report redaction, deterministic finding order and cap | No sentinel raw data; counts accurate |
| T24 | A | Suggested filename traversal | Fixed owned destination only |
| T25 | A | Backup modified after import | FAIL ARTIFACT_CHANGED |
| T26 | A | WebSocket policy, unexpected page, service worker disabled | Guard evidenced or unsupported case UNVERIFIED |
| T27 | A | Repeat healthy and faulty cases three times | Same verdict/code; logs recorded |
| T28 | B | Malformed backup rejected, existing destination unchanged | PASS rejection contract only if rejection and exact unchanged state observed |
| T29 | B | Malformed backup partially writes | FAIL atomicity |
| T30 | B | Historical backup from pinned old fixture | PASS only if explicitly expected state restored |
| T31 | B | Duplicate import reject or idempotent contract | PASS only for chosen explicit policy |
| T32 | B | Install packed SDK in clean consumer project | Build/import/run from tarball, not workspace symlink |
| T33 | B | Independent external app pinned commit | Real integration with documented coverage |
| T34 | B | Windows and Ubuntu CI | Actual logs, platform-specific limitations |
| T35 | B | Kill hung fixture child via watchdog | Nonzero exit; no PASS, cleanup evidence |

Phase A requires T01–T27, allowing genuine blockers explicitly logged; no phase A acceptance with unresolved mandatory failures. Unit case tests and at least T01–T05,T13–T14,T18–T19,T24–T26 browser integration (or explain a guard impossible to exercise and mark blocked). Prefer distinct tests for multiple conditions. No arbitrary target test count: map IDs to actual test names and results. Do not confuse comparator unit success with end-to-end proof.
