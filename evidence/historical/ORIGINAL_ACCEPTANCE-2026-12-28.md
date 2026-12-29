# Original Phase A/B acceptance follow-up — December 28, 2026

The [original handoff](historical/roundtrip-handoff-v0.1/00_START_HERE.md), [test matrix](historical/roundtrip-handoff-v0.1/06_TEST_MATRIX.md) and [release gates](historical/roundtrip-handoff-v0.1/07_CI_RELEASE.md) are preserved. The current SDK is the owner-authorized MIT public source development preview. The historical Apache-2.0 license remains separately preserved. This is not a claim of registry publication or production recovery.

## G0: actual comparison to plain Playwright

The original pinned competitor and license observations remain in [the preserved research evidence](../evidence/competitors.md). The https://github.com/lowlevelbtw/RoundTrip/actions/runs/52287580643 hosted Linux workflow executed the actual plain Playwright baseline and RoundTrip against the same three synthetic fixture modes on pinned Chromium 160.0.8195.19 with sandboxing requested, Playwright 1.66.0 and Node 22.24.0. The [exact comparison job](https://github.com/lowlevelbtw/RoundTrip/actions/runs/52287580643/job/161702829906) asserted both separate command exit codes, fault outcomes, and actual browser evidence.

| Synthetic fixture mode | Plain Playwright | RoundTrip |
|---|---|---|
| Healthy export/import/reload | PASS, exit 0 | PASS, exit 0 |
| Dropped record | RECORDS_DIFFER, exit 1 | MISSING_RECORD, exit 1 |
| Same-length corrupt attachment | ATTACHMENT_HASH_DIFFERS, exit 1 | ATTACHMENT_MISMATCH, exit 1 |

The plain baseline is 175 source lines; the SDK runner is 53 and its reusable fixture adapter 192 (245 total for the first app). These counts are actual line counts, not an engineering-time estimate. The baseline does catch the two deliberate faults; it is shorter for a single app. RoundTrip adds typed reusable contracts, independently checked stages, explicit evidence/cleanup distinctions, structured redacted findings and the broader guarded lifecycle and negative controls tested separately. Plain Node strict deep equality ignores object property ordering; array ordering remains significant. Do not infer universal performance or productivity from one controlled fixture. [Recorded comparison output](../evidence/original-baseline-comparison-2026-12-28.json) contains measured invocation timings and actual stage outcomes.

## Original T01–T35 evidence map

The [historical T01–T27 file mapping](../evidence/test-map.md) remains retained. The actual https://github.com/lowlevelbtw/RoundTrip/actions/runs/52287580643 final runtime and CI results are distinct from earlier blocked local checks:

| Original IDs | Current evidence scope |
|---|---|
| T01–T05, T06 E2E, T12 E2E, T13–T14 | Real fixture browser integration: healthy recovery, drop, corruption, source/target state, invalid observation, empty attachment, source mutation, reload loss. |
| T07–T12, T15–T17, T20–T23 | Native tests of typed inputs, comparison, identity, relation, bounded artifacts, redaction, timeout and verdict handling; not equivalent to real-browser proof on their own. |
| T18–T19, T20 E2E, T24–T26 | Actual guarded local fixture browser/proxy and remediation controls in the native integration suite. Scope is still best-effort browser routing, not an OS isolation boundary. |
| T27 | Three repeated healthy/fault modes, verified stable verdict/code outputs. |
| T28–T31 | Real Chromium UI malformed semantic/syntax rejection, partially committing negative control, old-format literal synthetic fixture plus reload-loss control, explicit duplicate reject/idempotent policies and negatives. Not a genuine historic browser-generated specimen. |
| T32 | Exact tarball installed in isolated consumer, typecheck/SDK smoke plus actual installed-browser healthy recovery. |
| T33 | [Pinned RecallForge synthetic independent app](https://github.com/lowlevelbtw/RoundTrip/actions/runs/52266847871) three actual repeats, all 12 stages PASS each, two records and two attachments, no findings, identical redacted reports. Scope limited to the independent source-library contract; no real-user data or feedback. |
| T34 | Hosted Linux Ubuntu 22.04 and Windows both passed. Linux 148/148 unit and 43/43 integration; Windows 147/148 and 42/43 with explicit platform skips. Latest Ubuntu sandbox compatibility failed a separate preflight, no sandbox weakening or claim of support. |
| T35 | Genuine controlled Linux watchdog tests: 3/3 pass, bounded owned group behavior only. Platform-specific Windows restrictions remain. |

## G1–G6 disposition

Current public code, typed contracts, native and real hosted browser tests, declared limitations, pinned dependency inventory, advisory scan and exact downloadable preview package are preserved in this repository and CI history. The SDK remains a local synthetic testing tool, not a backup guarantee or production-data product. An earlier official-registry metadata check returned 404 for `roundtrip-sdk`, not trademark eligibility or a reservation. The owner has approved GitHub source publication; npm is separate and remains disabled.

The independent-app execution portion of G5 is verified. Genuine independent developer feedback remains pending at [the original repository testing issue](https://github.com/lowlevelbtw/RoundTrip/issues/1). This is a real unresolved original release gate, rather than something to manufacture or waive. No external source was modified or upstream PR sent.
