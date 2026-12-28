# RoundTrip — Phase A Independent Remediation (`r05`)

**Revision:** `roundtrip-sdk@0.1.0-alpha.5` (private development source checkpoint, 2026-12-28).

**Base:** original immutable `RoundTrip_phaseA_r04.zip`, SHA-256 `d20e1e7b499b424d3bd4cb055b99e510ee42008bb22b5326a48d3be1972bdf8f`.

This checkpoint incorporates the exact audited six-file runtime/test overlay; only version metadata, this handoff, changelog and manifest are additional changes. Preserved the base archive, all earlier source/evidence not explicitly changed, package-private safeguard, pinned dependency versions/lockfile integrity, and all normative runtime limits and sandbox requirements.

## Actual independent local verification

- Node 24.24.0, npm 11.21.3, TypeScript 5.9.3, Playwright 1.66.0; pinned preflight dependencies were reused for compilation (not a clean-room reinstall by this audit).
- Typecheck/build passed on candidate code. Final 10-case regression suite on exact pinned r04 compiled source: 8 expected failures, 2 passing controls. Same candidate cases passed 10/10; combined targeted new and retained report/RT-010–013 cases passed 26/26 without skips.
- These are report and controlled orchestration tests, not actual browser evidence. No full integrated native suite or new browser tests executed by this audit. Package version and docs were updated after tests; unchanged runtime/test bytes verified when freezing.
- New raw local logs intentionally excluded from this source checkpoint. Prior inherited evidence below and in `evidence/` is historical, not verification of r05; review privacy before publishing any logs.

## Held gates

Real version-matched sandboxed Chromium, genuine browser integration/repeat/positive and negative example checks, broader integrated test coverage, Windows/Ubuntu hosted CI, Phase B rejection/historical/duplicate contracts, supervised hard watchdog, tarball consumer/independent app evidence, package name/trademark, and owner-controlled publication gates remain pending or blocked. Do not treat this as Phase A release acceptance or production readiness. No remote repository or npm publication performed.

---

## Historical handoff (r04, preserved)

# RoundTrip — Phase A Self-Audit Hardening Handoff (`r04`)

**Date:** 2026-12-23
**Revision:** `RoundTrip_phaseA_r04.zip` (`roundtrip-sdk@0.1.0-alpha.4`)
**Preserved Baselines (Untouched):**
- `RoundTrip_phaseA_r01.zip` (`0.1.0-alpha.1`, SHA-256 `8edbf27ca19024b01fb7c82086c3c76a469af21ba45bd6708d8079b7a8e62455`)
- `RoundTrip_phaseA_r02.zip` (`0.1.0-alpha.2`, SHA-256 `e3be30b666fcc877d629c5e63d2f534403569a0f658176d9687836a194bf4de5`)
- `RoundTrip_phaseA_r03.zip` (`0.1.0-alpha.3`, SHA-256 `4a7d34ef86d514f39df2fdbadaf9a8c1181bc0fabf328478181fc495c848ebb7`)

**Phase Status:** Phase A remediation (`RT-001`–`RT-018`) implemented and locally verified across 3 separate clean-room executions; **Phase B remains HELD awaiting independent ChatGPT audit and owner authorization**. No GitHub repo, external submission, or npm publication has been performed.

## Exact Versions Verified

- **Node.js:** `v22.24.0`, **npm:** `10.9.9`, **TypeScript:** `5.9.3`, **@types/node:** `22.19.0`, **Playwright:** `1.66.0`, **Chromium:** `160.0.8195.19` (Playwright revision `1259`, `chromiumSandbox: true`, `HAS_NO_SANDBOX: false`), **Platform:** Linux x64 (`6.12.105+`).

## Summary of `r04` Self-Audit Hardening & Verification Evidence

- **Closed 4 adversarial self-audit findings (`RT-015`–`RT-018`):** Proxy credentialed-URL/hop-by-hop/socket hardening (`src/proxy.ts`), `O_NOFOLLOW` + bounded chunked artifact read eliminating TOCTOU (`src/artifacts.ts`), normative sequential stage-progression & `(stage, code)` invariants in `assertValidReportSchema()` (`src/report.ts`), and Proxy-safe/subclass-safe array & `Uint8Array` validation (`src/validate.ts`).
- **3 separate clean-room runs (`rm -rf node_modules dist build` before each run):**
  - `npm ci`, `npm run typecheck`, `npm run build`: **3/3 PASS**
  - `npm run test:unit`: **116/116 PASS** (`0` fail, `0` skipped)
  - `npm run test:integration`: **34/34 PASS** on real sandboxed Chromium (`0` fail, `0` skipped)
  - `npm run test:repeat` (`T27`): **9/9 PASS**
  - `npm pack --dry-run`: `roundtrip-sdk-0.1.0-alpha.4.tgz` (`46` files, `56.2 kB` packed / `268.5 kB` unpacked)

## Remaining Gates

1. Results are implementation-engineer reported only — independent reproduction on pinned dependencies and real sandboxed Chromium by ChatGPT/owner remains required before Phase B.
2. Phase B scope (`R11`–`R19`, `T28`–`T35`, Windows/Ubuntu CI `T34`, child watchdog `T35`, external app `T33`/`G5`, tarball smoke `T32`, name clearance `G4`) remains held.
