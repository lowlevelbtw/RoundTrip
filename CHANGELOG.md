# Changelog

## Unreleased — original acceptance and source integrity

- Consolidate original R01–R19/T01–T35 evidence and current contributor onboarding without changing the 16 original handoff files or earlier evidence.
- Verify a complete versioned tracked source/evidence checksum manifest on both supported CI hosts.
- Record pinned competitor source and license observations; keep human, name and registry release gates explicitly open.
- Add a real Chromium canceled/incomplete-download fixture control for T19; no SDK runtime changes. Exact checkout CI is required.
- Preserve three additional varied-seed million-case synthetic executions from a verified workflow-only diagnostic, zero failures.

## 0.1.0-alpha.9 — comparison deadline consistency

- Record TIMEOUT and halt subsequent operations when a completed snapshot comparison crosses its stage deadline, even when it has established a semantic mismatch. Preserve the mismatch and FAIL verdict.
- A timeout before the comparison establishes a mismatch remains UNVERIFIED. An in-budget comparison is unchanged. Align the shared Phase A/B comparison checkpoints with the already-bounded duplicate comparison path.
- Thirty-six deterministic clock-control regressions across the four workflow types; no runtime timing sleeps or simulated browser claims.

## 0.1.0-alpha.8 — retain explicit target pristine failure

- Preserve confirmed target non-pristine findings instead of degrading them to UNVERIFIED if the independent inspector is unavailable. Do not inspect or import an explicitly non-pristine target.
- An invalid pristine result remains UNVERIFIED; a true claim still requires a valid independent empty-state observation. The shared Phase A/B gate follows the established source-pristine order.
- Seven controlled regression tests across Phase A and all three Phase B contracts, plus a real-browser populated-target regression.

## 0.1.0-alpha.7 — preserve duplicate-conflict evidence

- Report the field or attachment mismatch when any validly observed duplicate copy differs from its expected identity, independent of whether that copy was first.
- Keep duplicate counts, one mismatch per expected identity, redaction, bounds and confirmed FAIL semantics. Five regression tests cover changed/identical duplicates, reorder, distinct owner evidence, and separate collection identities.

## 0.1.0-alpha.6 (2026-12-28) — Phase B development candidate

- Separate explicit malformed-rejection, historical-import and duplicate-import contract runner using the existing guarded lifecycle; independent state/reload comparisons, pinned backup digests, distinct redacted report schema and outcome checks.
- Add synthetic Phase B fixture variants (genuine UI test entrypoints and controlled parser/runner tests), documented historical specimen and negative controls.
- Add pinned Ubuntu/Windows CI, actual tarball consumer install/type smoke, and fixed-mode Linux process supervisor/watchdog tests.
- Public MIT-licensed development preview: [hosted CI](https://github.com/lowlevelbtw/RoundTrip/actions/runs/52248544977) verified genuine sandbox-requested Chromium 160.0.8195.19, native integration, repeatability and installed-tarball consumer checks on Ubuntu 22.04 and Windows; platform-specific POSIX tests are explicitly skipped on Windows. Ubuntu-latest sandbox preflight failed separately. The optional pinned RecallForge synthetic source-library workflow then passed all 12 stages in [hosted T33 run 52266306949](https://github.com/lowlevelbtw/RoundTrip/actions/runs/52266306949); independent user feedback, registry/trademark clearance and release approval remain pending.

## 0.1.0-alpha.5 (2026-12-28) — Phase A Independent Remediation (`r05`)

- Enforce report stage/finding consistency, nonempty validated coverage, exact numbered finding uniqueness, and array length caps before enumeration.
- Cross-check the source's independent observation before seeding when the adapter claims pristine; preserve confirmed FAIL status after a later internal error/timeout.
- Add 10 focused regression cases and adapt the original T06, T21, RT-012 harnesses to target the same stages after introducing a pre-seed inspection. Original stage assertions, resource limits, and Chromium sandbox requirements are unchanged.
- Independent local evidence: pinned TypeScript 5.9.3 and Playwright 1.66.0 on Node 24.24.0, focused r04 red 8/10 failures with 2 controls passing; revised 10/10 and combined targeted suite 26/26 passed, no skips. Shared preflight dependency tree, not a new clean installation. Controlled orchestration doubles are not real browser evidence.
- Development checkpoint only. Full integrated native suite, pinned sandboxed Chromium, browser integrations/repeat runs, hosted platform CI, Phase B, distribution, and release approval remain separate gates. No publication or public release claim.

## 0.1.0-alpha.4 (2026-12-23) — Phase A Self-Audit Hardening (`r04`)

Closed four additional adversarial edge cases (`RT-015`–`RT-018`) discovered during red-team self-audit of `r03`, while preserving all `r01`–`r03` fixes and baselines untouched:

- **RT-015 (`src/proxy.ts`):** Rejected credentialed URLs (`user:pass@127.0.0.1:<port>`) with `403` + `NETWORK_POLICY` and zero upstream hits; stripped RFC 9110 §7.6.1 `Connection`-nominated hop-by-hop headers and all `proxy-*` headers; added `req`/`res` error handlers and active client socket tracking/destruction on `proxy.close()`.
- **RT-016 (`src/artifacts.ts`):** Replaced `lstat` + `readFile` with `O_RDONLY | O_NOFOLLOW` `open()`, `fh.stat()`, and bounded chunked reading (`<= maxBytes + 1`), eliminating the `lstat`/`readFile` TOCTOU symlink race and unbounded read risk (`ELOOP` mapped to `ArtifactTamperedError`).
- **RT-017 (`src/report.ts`):** Hardened `assertValidReportSchema()` with normative sequential pipeline stage-progression invariants, strict `(stage, code)` correspondence (`ALLOWED_CODES_BY_STAGE`), and untruncated `UNVERIFIED` stage finding consistency.
- **RT-018 (`src/validate.ts`):** Added `util.types.isProxy()` guards before `Array.isArray()` and `Uint8Array` checks in `checkNonSparseArray()`, `validateAndCloneJson()`, and `validateObservation()`, rejected subclassed arrays (`Array.prototype` check), and wrapped `validateExpected`/`validateObservation`/`validateCaseConfig` in fail-closed `try/catch` boundaries.
- Added 5 regression tests in `test/unit/remediation-rt015-rt018.test.ts` (totals: `116` unit + `34` real-Chromium integration + `9` repeatability checks).

## 0.1.0-alpha.3 (2026-12-19) — Phase A Audit Remediation (`r03`)

Remediated `RT-009`–`RT-014` (streaming loopback HTTP guard proxy preserving native Chromium HTTP semantics with zero sink hits, fail-closed Proxy config introspection, hardened report schema validation, monotonic `performance.now()` deadlines + hung guard test, unresolved async operation tracking through cleanup, and exact `ADR-A04` / `NETWORK_POLICY` / Linux-only test documentation).

## 0.1.0-alpha.2 (2026-12-19) — Phase A Audit Remediation (`r02`)

Remediated `RT-001`–`RT-008` from the independent `r01` audit.

## 0.1.0-alpha.1 (2026-12-17) — Phase A Prototype (`r01`)

Implemented typed ESM SDK, original synthetic IndexedDB fixture app, runnable examples, plain Playwright baseline, and Phase A test suites covering `T01`–`T27`.
