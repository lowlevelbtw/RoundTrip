# Original acceptance review — RoundTrip 0.1.0-alpha.9 (2026-12-29)

The [actual original v0.1 handoff](historical/roundtrip-handoff-v0.1/00_START_HERE.md)
is preserved, including its [PRD](historical/roundtrip-handoff-v0.1/02_PRD.md),
[test matrix](historical/roundtrip-handoff-v0.1/06_TEST_MATRIX.md) and
[release gates](historical/roundtrip-handoff-v0.1/07_CI_RELEASE.md). The uploaded
24,819-byte archive, SHA-256
`7852e124d82ce0b2b9f9c608c6151da9ed4960bab6f55c628020a6c56d467705`,
was independently CRC-checked and all 16 original entries compared byte-for-byte
with their preserved copies. No original document was modified.

**Scope:** public MIT development preview. Cross-engine support, HTML reports,
ignored fields/custom comparison policies, performance benchmarking, remote
production recovery and GUI/standalone CLI are not mandatory v0.1 requirements.
They were excluded or deferred by the approved handoff. MIT superseded the
proposed Apache-2.0 project license by owner approval; upstream licenses remain
separate.

## Verified source checkpoint

[Exact main run 52457739733](https://github.com/lowlevelbtw/RoundTrip/actions/runs/52457739733)
tested `e4313e7efbe841620cb778d3008688b9883541e5cd4be481987c9a7500f52488`: genuine Chromium
160.0.8195.19 (sandbox requested), Node 22.24.0 and Playwright 1.66.0. The
[Linux job](https://github.com/lowlevelbtw/RoundTrip/actions/runs/52457739733/job/162278949871)
recorded 196/196 unit, 44/44 integration, 3/3 watchdog tests. The
[Windows job](https://github.com/lowlevelbtw/RoundTrip/actions/runs/52457739733/job/162278950084)
recorded 195/196 unit, 43/44 integration and 1/3 watchdog tests, with the
respective one, one and two platform-specific skips and no failing assertions.
Both executed the separate 4,000-case simulation smoke, 3 stable repeats,
sandbox-requested browser preflight and installed-package browser workflow.
The Linux job checked the preserved original handoff manifest and tarball
artifact checksums; the [audit job](https://github.com/lowlevelbtw/RoundTrip/actions/runs/52457739733/job/162278950201)
reported zero known vulnerabilities at that point in time. Exact execution
receipts are summarized in [the source-checkpoint evidence](../evidence/acceptance-checkpoint-2026-12-29.json).
Newer changes require fresh verification; see the exact commit's
[workflow result](https://github.com/lowlevelbtw/RoundTrip/actions/workflows/ci.yml).

## Requirement map (R01–R19)

| ID | Implementation and evidence |
|---|---|
| R01 | Typed ESM public exports, strict TS build, actual type-checked installed consumer and example. |
| R02 | Fresh source/target contexts, explicit loopback and pristine gate; source independently checked before export and after restore; T01, T04–05, T13, T17. |
| R03 | Real fixture UI download/import, owned fixed file and byte-integrity comparison; T01–03, T19–20, T24–25. |
| R04 | Literal independent expected records, attachments and relations; original expected fixture unchanged; T01–04, T12–15. |
| R05 | Exact records/fields/identity tuples, duplicate detection and order/type controls; T02, T07–11. |
| R06 | Raw bytes, size, owner and SHA-256, missing/empty distinction; T03, T12, T15. |
| R07 | Redacted JSON, runtime validators, stable PASS=0/FAIL=1/UNVERIFIED=2; T06, T21–23. |
| R08 | Synthetic-only, canonical loopback, bounded data/artifact/deadlines/cleanup, guard controls. Scope restricted to trusted adapters and browser routing; T17–26, T35. |
| R09 | Original fixture uses real IndexedDB/browser UI, healthy/drop-record/corrupt attachment plus negative modes; T01–05, T13–14. |
| R10 | Original 16 files, checkpoints, source/working tree manifest, pinned lock, commands/test evidence, package contents; see [source integrity](SOURCE_INTEGRITY.md). Earlier files remain immutable evidence. |
| R11 | Real UI rejects malformed backup, independently checks unchanged seeded destination before/after reload; partial-write negative control, T28–29. |
| R12 | Explicit duplicate policy, reject or idempotent acceptance, state/outcome checks; T31. |
| R13 | Pinned, version-documented literal synthetic historical backup and independent oracle; not a verified old browser export; T30. |
| R14 | Exact relationship tuple/reference integrity; T15 and T30–31 negative controls. |
| R15 | Real/controlled adverse cases, established-FAIL precedence, deadlines and cleanup; T18–26, T28–31, T35 and remediation regressions. |
| R16 | Real npm tarball installed in isolated consumer with declarations/standalone package import and browser run; T32. |
| R17 | Ubuntu 22.04 and Windows actual hosted runs, explicit platform skips; T34. |
| R18 | Pinned independent RecallForge synthetic app execution; T33 technical gate passed, human feedback remains held. |
| R19 | Current handoff, contributor guide, synthetic reproducer issue template, security policy, MIT and dependency inventory; separate registry and human release gates below. |

## Original T01–T35 acceptance cases

The historical [Phase A mapping](../evidence/test-map.md) is preserved unchanged.
The [prior acceptance follow-up](../evidence/historical/ORIGINAL_ACCEPTANCE-2026-12-28.md) is also preserved verbatim.
Here "verified" refers to the exact source checkpoint above and the specifically
linked independent T33 run. Fixture-negative expected verdicts are not failed
test assertions. The test files are current source paths.

| ID | Observed acceptance case / evidence |
|---|---|
| T01 | Real Chromium healthy export/import/reload PASS, every stage PASS; `test/integration/recovery.test.ts`. |
| T02 | Real drop-record variant FAIL MISSING_RECORD; same browser suite. |
| T03 | Real same-size byte corruption FAIL ATTACHMENT_MISMATCH; same suite. |
| T04 | Source seed loss FAIL before export, export NOT_RUN; same suite. |
| T05 | Dirty target FAIL TARGET_NOT_PRISTINE, no target import; same suite + additional unavailable-inspector control. |
| T06 | Invalid/missing observation arrays UNVERIFIED INVALID_OBSERVATION; native validate and browser recovery tests. |
| T07 | Duplicate record/attachment/relation finding, no overwrite; `test/unit/compare.test.ts`, `duplicate-evidence.test.ts`. |
| T08 | EXTRA_RECORD and EXTRA_ATTACHMENT; comparator suite. |
| T09 | Object property and collection reorder equality; comparator suite. |
| T10 | Array order/type/null-v-absent/Unicode distinctions; four comparator cases. |
| T11 | Delimiter/Unicode tuple identities distinct; comparator suite. |
| T12 | Expected empty attachment survives actual browser path, missing-empty detected independently; browser and compare suites. |
| T13 | Real source mutation FAIL in source-after; recovery suite. |
| T14 | State loss after target reload FAIL at target-reload; recovery suite. |
| T15 | Missing/extra relation and dangling owner/endpoint findings; comparator suite and Phase B relation negatives. |
| T16 | Duplicate malformed expected values, invalid JSON/types/accessors/keys and references rejected; `test/unit/validate.test.ts`. |
| T17 | Invalid origin and synthetic config UNVERIFIED before launch; validate suite. |
| T18 | Local fixture's prohibited HTTP/redirect paths blocked; real browser integration and guard tests. Not an OS-level network isolation claim. |
| T19 | Real empty download UNVERIFIED EXPORT_FAILED; actual import exception control UNVERIFIED IMPORT_FAILED; recovery suite. Supplementary genuine canceled/incomplete browser download passed on the candidate's [actual Windows job](https://github.com/lowlevelbtw/RoundTrip/actions/runs/52461716966/job/162291961573), proving EXPORT_FAILED/UNVERIFIED and no target setup/import in this control. Exact final checkout CI is required. |
| T20 | Native record/attachment/string/depth/manifest caps and real oversized download UNVERIFIED; validate/artifacts + recovery suites. |
| T21 | Native bounded deadline controls stop later stages and report cleanup uncertainty; `test/unit/lifecycle.test.ts` and deadline/remediation suites. |
| T22 | Established FAIL preserved after cleanup failure; lifecycle suite. |
| T23 | Redaction, 100-finding cap, stable ordinal, exact exit mapping and precedence; `test/unit/report.test.ts`. |
| T24 | Synthetic hostile suggested filename saved to fixed owned path only; real recovery + native artifact tests. |
| T25 | Real backup modification detected, FAIL ARTIFACT_CHANGED; recovery suite. |
| T26 | Real local fixture WebSocket, popup and service-worker guard observations; recovery/RT-009 suites; supported boundary only. |
| T27 | Three sequential actual healthy/drop/corruption repetitions, stable expected verdict/code; `test/integration/repeat.ts`, both native CI logs. |
| T28 | Real malformed-semantic and malformed-syntax rejects with independent state unchanged immediately/after reload; `test/integration/phaseb-contracts.test.ts`. |
| T29 | Real importer commits a valid prefix despite rejection; atomicity FAIL; same suite. |
| T30 | Pinned literal old-format fixture correctly restores exact independent state/relationship; relationship reload loss negative FAIL; same suite. |
| T31 | Explicit reject and idempotent acceptance, plus relationship append and wrong-outcome negatives; same suite. |
| T32 | Actual isolated installed tarball typecheck/SDK/browser PASS on Ubuntu/Windows; `scripts/consumer-smoke.mjs`. Linux package: 81 files, 84,707 bytes, SHA-256 `096c822cba2b73aafba2179f3b2b272803e8a5aeeb2679a56a9b96a406d64806` at that source. |
| T33 | Pinned independent [RecallForge run 52324123034](https://github.com/lowlevelbtw/RoundTrip/actions/runs/52324123034) at exact alpha.9 runtime: 3 real Chromium repeats, all 12 stages PASS, two records/two attachments, zero findings, cleanup OK; [raw evidence](../evidence/T33-alpha9-2026-12-28/provenance.json). No human feedback. |
| T34 | Actual Ubuntu 22.04 and Windows successful native hosted jobs with explicit POSIX-specific skips; latest Ubuntu sandbox preflight separately failed and is not a verified browser runner. |
| T35 | Genuine controlled Linux owned-process-group watchdog tests 3/3 successful; Windows unsupported-path check passed, two process-group tests explicitly skipped. No general hard kill or escape containment claim. |

## G0 concept and value

[Source-level competitor follow-up](../evidence/competitor-source-review-2026-12-29.md)
directly compares pinned implementation files and licenses of the three closest
identified competitors and corrects the historical AOSSIE metadata-only
license observation. Scope-limited differentiation is supported, not proof of
market demand or exhaustive absence of competition. The exact Linux CI run
above executed the two approaches against the same three synthetic modes:

| Mode | Plain Playwright | RoundTrip |
|---|---|---|
| Healthy | PASS, exit 0 | PASS, exit 0, all 12 stages |
| Dropped record | RECORDS_DIFFER, exit 1 | MISSING_RECORD, exit 1 |
| Same-length corruption | ATTACHMENT_HASH_DIFFERS, exit 1 | ATTACHMENT_MISMATCH, exit 1 |

The plain baseline is 175 lines; SDK runner 53 plus reusable adapter 192
(245 total for first app). Direct measured invocation times for those three
runs respectively: baseline 1293/1293/1260 ms, SDK 1391/1370/1370 ms.
This is one controlled fixture, not performance/productivity marketing.
SDK value is reusable typed contracts, explicit evidence stages, redacted
semantic reports and guarded lifecycle, not shorter first check or claimed
speed superiority.

## G1–G6 disposition and remaining gates

- G1/G2: source, locked dependencies, exact native/browser tests, review,
  regression evidence and original-file hashes documented; current checkout
  must pass fresh verification. Historical source/archive runs retained.
- G3: threat model and scoped negative controls are evidenced, with explicit
  unsupported environments and limitations. A zero-advisory scan does not
  prove security; no trusted adapter escape or full OS sandbox claim.
- G4: package consumer and attribution/inventory verified at above source;
  [working-name clearance remains unresolved](../evidence/competitor-source-review-2026-12-29.md#working-name-risk).
  A prior registry metadata lookup returned 404 only, not legal clearance
  or reservation.
- G5: one independent pinned application executed, but genuine human
  developer feedback remains pending at [the project's existing testing issue](https://github.com/lowlevelbtw/RoundTrip/issues/1).
  Do not treat automated tests, simulated reviewers or execution as human feedback.
- G6: owner authorized public GitHub source publication under MIT; no registry
  publication or stable release approval inferred. Package is private.

Additional generated-case coverage is preserved in [the varied-seed evidence](../evidence/varied-three-million-2026-12-29/provenance.json): three million new-seed cases, zero failures, three successful hosted jobs, not human or browser tests. No external outreach or upstream changes were made by this review.
