# Deviations, Approved Clarifications, and Unresolved Risks (Phase A `r03`)

## Environment Notes

1. **System Node vs Node 22 LTS:** The container's default `/usr/bin/node` was `v18.20.4`, while `03_ARCHITECTURE.md` specifies Node 22 LTS and `playwright@1.66.0` requires `node >= 20`. Official Node `v22.24.0` (LTS Jod) was installed locally under `$HOME/.local/node22` without modifying system directories, and all builds/tests were executed on Node `v22.24.0` / npm `10.9.9`.
2. **Chromium Sandbox (`RT-001`):** Playwright Chromium `160.0.8195.19` is launched explicitly with `{ headless: true, chromiumSandbox: true }` (never `--no-sandbox`). Live process inspection confirms `HAS_NO_SANDBOX: false` (`evidence/logs/00_sandbox_launch_evidence.log`).

## Approved Clarifications (Logged in `docs/ADRs.md`)

1. **ADR-A01 (Dangerous object keys) — Approved (`r01`):** Explicitly rejected `__proto__`, `constructor`, and `prototype` in `src/validate.ts`.
2. **ADR-A02 (Non-boolean `assertPristine` return) — Approved (`r01`):** Classified as `UNVERIFIED` / `INVALID_OBSERVATION`.
3. **ADR-A03 (`private: true` in `package.json`) — Approved (`r01`):** Preserved during Phase A to guard against accidental publication before G6 approval.
4. **ADR-A04 (`MAX_RELATIONS: 2_000` with preserved Phase A limits) — Approved (`r02`, doc-corrected in `r03` per `RT-014`):** Bounded `relations` to `2,000` while preserving exact normative Phase A caps: `1,000` records, `100` attachments, `2,000` relations, `1 MiB` (`1,048,576` bytes) serialized metadata budget, `1 MiB` individual attachment, and `10 MiB` total attachment data.

## Deviations from Proposed Repo Layout (`03_ARCHITECTURE.md`)

- Added `src/limits.ts` to centralize frozen resource/safety limits and regexes cleanly.
- Added `src/proxy.ts` (`RT-009`) to provide a streaming local loopback HTTP forward proxy preserving native Chromium HTTP semantics while blocking cross-origin requests, redirect hops, upgrades, and `CONNECT` tunnels before contacting prohibited destinations.
- Added `tsconfig.build.json` alongside `tsconfig.json` so `dist/` emits clean library JS + `.d.ts` files while `build/` holds compiled tests and examples for `node --test`.
- Added `evidence/remediation-ledger.md` and `test/{unit,integration}/remediation-*.test.ts` for `r02`/`r03` audit traceability.
- Omitted `.github/workflows/ci.yml` in Phase A (CI matrix on Ubuntu & Windows is Phase B item `R17` / `T34`).

## Portability Notes (Linux-Only Phase A Tests)

- `test/integration/remediation-rt001-rt002.test.ts` (`launched Chromium process ... runs without --no-sandbox`) uses POSIX `ps` and is explicitly gated with `skip: process.platform !== 'linux'`.
- `test/unit/remediation-rt006-rt008.test.ts` (`classifies unreadable artifact (EACCES) ...`) uses POSIX `chmod 0o000` and is explicitly gated with `skip: process.platform !== 'linux'`.
- Both execute and pass on Linux x64 in Phase A; Windows process inspection and ACL equivalents are tracked for Phase B (`T34`).

## Unresolved Risks & Blockers (Held for Independent Audit / Phase B)

- **No independent pinned-dependency or real-browser reproduction yet:** All green `r03` runs (3/3 clean runs) were produced in the Gemini implementation environment; ChatGPT's independent environment previously ran fallback `90/98` unit tests on Node `24.24.0` / TS `5.8.3` / Playwright `1.57.0` with Chromium blocked. Independent reproduction of `r03` on pinned deps + sandboxed Chromium remains required before Phase B.
- **Single platform tested:** Only Linux x64 was tested; Windows path/permission and CI behavior (`T34`) are unverified.
- **Process-tree hard kill (`T35`):** Monotonic stage/case deadlines and unresolved async operation tracking (`RT-012`/`RT-013`) are enforced in-process; a synchronous infinite loop in an adapter requires external parent-process supervision (Phase B).
- **External app validation (`T33` / `G5`):** Not yet tested against an independent third-party local-only app at a pinned commit.
- **Package name / trademark clearance (`G4`):** Working name `RoundTrip` / `roundtrip-sdk` has not been cleared for registry or trademark use.
