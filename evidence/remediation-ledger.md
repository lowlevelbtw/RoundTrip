# Phase A Remediation Ledger (`RT-001`–`RT-018`)

**Preserved Baselines (Untouched):**
- `RoundTrip_phaseA_r01.zip` (`0.1.0-alpha.1`, SHA-256 `8edbf27ca19024b01fb7c82086c3c76a469af21ba45bd6708d8079b7a8e62455`)
- `RoundTrip_phaseA_r02.zip` (`0.1.0-alpha.2`, SHA-256 `e3be30b666fcc877d629c5e63d2f534403569a0f658176d9687836a194bf4de5`)
- `RoundTrip_phaseA_r03.zip` (`0.1.0-alpha.3`, SHA-256 `4a7d34ef86d514f39df2fdbadaf9a8c1181bc0fabf328478181fc495c848ebb7`)

**Current Revision:** `RoundTrip_phaseA_r04.zip` (`roundtrip-sdk@0.1.0-alpha.4`)
**Date (UTC):** 2026-12-23

> Note: All `r04` runs were executed by the implementation engineer (Gemini) on Linux x64 (`Node v22.24.0`, `TypeScript 5.9.3`, `Playwright 1.66.0`, `Chromium 160.0.8195.19`) and are **implementation-engineer reported** until independently reproduced by ChatGPT / owner.

## `r04` Self-Audit Hardening (`RT-015`–`RT-018`)

| ID | Area | Vulnerability Found in `r03` | Fix (`r04`) | Regression Tests & Category |
|---|---|---|---|---|
| **RT-015** | `src/proxy.ts` | Allowed credentialed URLs (`http://user:pass@127.0.0.1:<port>/...`), did not strip RFC 9110 `Connection`-nominated hop-by-hop headers or generic `proxy-*` headers, lacked `req`/`res` error handlers, and did not track active client sockets for explicit teardown. | Reject `target.username !== '' \|\| target.password !== ''` with `403` + `NETWORK_POLICY` (`0` upstream hits); strip `Connection`-listed and `proxy-*` headers; attach `req`/`res` error handlers; track and destroy active sockets in `close()`. | `test/unit/remediation-rt015-rt018.test.ts` (1 test — **Unit / Local HTTP**) |
| **RT-016** | `src/artifacts.ts` | `lstat()` followed by `readFile()` had a TOCTOU symlink window and could read unbounded bytes if a file grew between `lstat()` and `readFile()`. | Open with `O_RDONLY \| O_NOFOLLOW`, `fh.stat()` on the open descriptor, bounded chunked read (`<= maxBytes + 1`), mapping `ELOOP` to `ArtifactTamperedError`. | `test/unit/remediation-rt015-rt018.test.ts` (1 test — **Unit / FS**) |
| **RT-017** | `src/report.ts` | `assertValidReportSchema()` still accepted impossible stage progressions (e.g., stages running after `validate: UNVERIFIED` or `export: UNVERIFIED`), impossible `(stage, code)` pairs (e.g., `INVALID_CONFIG` on `export`), and untruncated `UNVERIFIED` stages with zero findings. | Added sequential pipeline progression invariants, strict `ALLOWED_CODES_BY_STAGE` mapping, and untruncated `UNVERIFIED` stage finding checks. | `test/unit/remediation-rt015-rt018.test.ts` (2 tests — **Unit**) |
| **RT-018** | `src/validate.ts` | `checkNonSparseArray()` and `validateAndCloneJson()` called `Array.isArray()` before `util.types.isProxy()`, causing revoked array Proxies inside `expected`, `observation`, or nested JSON fields to throw instead of returning `{ ok: false }`; subclassed arrays and Proxy-wrapped `Uint8Array` were also unguarded. | Check `util.types.isProxy()` before `Array.isArray()` and `Uint8Array`, enforce `Array.prototype` and enumerable data descriptors, and wrap `validateExpected`/`validateObservation`/`validateCaseConfig` in fail-closed `try/catch`. | `test/unit/remediation-rt015-rt018.test.ts` (1 test — **Unit**) |

## Preserved `r02` & `r03` Remediations (`RT-001`–`RT-014`)

- **RT-001–RT-008 (`r02`):** Explicit `chromiumSandbox: true` (`HAS_NO_SANDBOX: false`), two-server redirect zero-hit testing, `MAX_RELATIONS = 2_000` (`ADR-A04`) + `1 MiB` observation metadata budgeting, descriptor-safe getter handling, recursive report validation, tracked pending acquisitions, `ArtifactTamperedError` separation, and absolute stage deadlines + late `NETWORK_POLICY` reconciliation.
- **RT-009–RT-014 (`r03`):** Streaming loopback HTTP guard proxy preserving native Chromium HTTP semantics (`location.href`, relative scripts, bodyless `303` GET, `307`/`308` retention, cookies, `HEAD`, `304`) with `0` sink hits; fail-closed Proxy config introspection; dense array + Phase A cap + browser-version + lifecycle schema invariants; monotonic `performance.now()` deadlines + hung guard test; unresolved bounded async operation tracking through cleanup; accurate `ADR-A04` (`1,000`/`100`/`2,000`/`1 MiB`), `NETWORK_POLICY` code, test categorization, and Linux-only `ps`/`chmod` gating.
