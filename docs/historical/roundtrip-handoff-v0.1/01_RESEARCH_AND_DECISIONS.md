# Research and architecture decisions
As of 2026-12-17. Evidence status: DOCUMENTED = inspected public documentation/report; REPORTED = allegation not reproduced; PROPOSED = design decision; UNKNOWN = not established. This is a scoped landscape scan, not comprehensive source audit, user study or proof of uniqueness.

## Evidence register
| ID | Primary source | Observation / implication |
|---|---|---|
| E01 | https://github.com/AOSSIE-Org/IndexedDB-Import-Export/issues/131 | REPORTED: Blob/File values lost in export and restored as empty objects. Add binary and empty-object negative controls. |
| E02 | https://github.com/super-productivity/super-productivity/issues/8959 | REPORTED: backup-import/full-state operations mishandled in synchronization. Sync is out of scope for v0.1; avoid claiming this defect is solved. |
| E03 | https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria | DOCUMENTED: browser storage quotas and eviction; recovery is meaningful, but this project does not test eviction. |
| E04 | https://github.com/Develifture/offline-check | DOCUMENTED: Playwright-based offline checks; README excludes export/restore from v0.1. Roadmap and exact source overlap not yet audited. |
| E05 | https://selfstore.dev/ | DOCUMENTED: browser storage/sync and ZIP export functionality; not proof of an independent testing gap. |
| E06 | https://github.com/Polarisation/indexeddb-export-import | DOCUMENTED: direct database export/import helper. Not a replacement for exercising an app's actual user workflow. |
| E07 | https://lolly.tools/info/build/data-transfer.html | DOCUMENTED: application-specific data transfer contracts; useful reference, not code to copy. |
| E08 | https://playwright.dev/docs/browser-contexts | DOCUMENTED: fresh browser contexts isolate browser state; no guarantee of external server or OS isolation. |
| E09 | https://playwright.dev/docs/downloads | DOCUMENTED: await download and save before context closes. |
| E10 | https://playwright.dev/docs/network | DOCUMENTED: service workers can bypass normal request routing; disable them for scoped prototype. |
| E11 | https://playwright.dev/docs/ci | DOCUMENTED: browser dependency installation and CI usage. |
| E12 | https://github.com/ikhwanh/logbook | DOCUMENTED: candidate external app with IndexedDB backup workflows; no integration or permission to modify yet. |

## Product hypothesis
Developers with local-only data and existing export/import UI need repeatable semantic recovery checks. General Playwright tests can accomplish this already; RoundTrip must earn its existence by supplying typed contracts, lifecycle orchestration, useful diffs, portable fixtures and negative controls that reduce repetitive engineering. A backup tool, general offline checker or snapshot serializer alone does not establish uniqueness.

## ADRs (provisional)
- ADR-001: SDK-first, TypeScript ESM and Playwright, no standalone CLI initially. Use ordinary Node consumer code and a fixture runner, not a custom DSL. Revisit CLI after demand. Alternative: pure Playwright recipes (lower complexity; baseline to beat).
- ADR-002: one Chromium engine and local HTTP origin (127.0.0.1 literal, explicit port), no remote or production targets. Revisit other engines and service workers only after isolation and semantics are tested.
- ADR-003: explicit application-specific adapter. No auto-discovery, DOM scraping heuristic, direct storage restore, AI model or browser extension.
- ADR-004: independent expected snapshot and explicit coverage manifest. Compare seed expectations to source before export; compare restored state and source after. No oracle derived from exported backup or importer. Inspector may read storage but must not reuse exporter/importer or shared normalization that hides losses.
- ADR-005: strict v0.1 exact-ID, exact-value recovery. No ID remapping or ignored fields. Applications with valid remapping are unsupported until future contract modes.
- ADR-006: Apache-2.0 proposed; synthetic fixtures original; no copied code/assets without compatible license and attribution. Working project name not cleared for registry or trademark use.
- ADR-007: PASS, FAIL, UNVERIFIED distinguished; runner error or missing evidence is not a successful recovery. JSON report default contains metadata, not data values.

## Proceed / pivot decision
Conditional GO for a small local prototype only. Before full phase B, inspect exact competitor revisions/license and build a plain Playwright equivalent for the healthy scenario. Compare authoring complexity, ability to catch deliberate faults, and setup. Record actual commands and measurements; do not invent savings. If SDK adds no real value, pivot to a fixture/recipe contribution to an established project. Before public release, test one independent open-source local-only app at a pinned commit, without altering upstream or opening PRs; if infeasible document why and hold release. Obtain genuine developer feedback; don't imply interviews occurred. Name/package availability and legal clearance remain unknown.
