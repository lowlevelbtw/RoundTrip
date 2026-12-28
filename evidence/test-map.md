# Phase A (`r04`) Requirement, Test & Remediation Matrix Mapping

All `T01`–`T27` acceptance tests and `RT-001`–`RT-014` regression suites remain intact and passing (`3/3` clean runs), plus 5 new self-audit hardening tests for `RT-015`–`RT-018` (`116` unit + `34` real-Chromium integration + `9` repeatability checks).

## `r04` Self-Audit Hardening Tests

| Defect ID | Test File & Suite | Cases | Execution Category | Status |
|---|---|---|---|---|
| RT-015 | `test/unit/remediation-rt015-rt018.test.ts` — `RT-015: Loopback guard proxy credentialed URL, hop-by-hop header stripping, and CONNECT blocking` | 1 | Unit / Local HTTP | EXECUTED PASS (3/3 runs) |
| RT-016 | `test/unit/remediation-rt015-rt018.test.ts` — `RT-016: O_NOFOLLOW + bounded chunked read artifact verification` | 1 | Unit / FS | EXECUTED PASS (3/3 runs) |
| RT-017 | `test/unit/remediation-rt015-rt018.test.ts` — `RT-017: Normative stage progression, (stage, code) correspondence, and UNVERIFIED finding invariants` | 2 | Unit | EXECUTED PASS (3/3 runs) |
| RT-018 | `test/unit/remediation-rt015-rt018.test.ts` — `RT-018: Proxy-safe & subclass-safe array/Uint8Array validation without throwing` | 1 | Unit | EXECUTED PASS (3/3 runs) |

## Preserved Phase A & `r02`/`r03` Suites

- **Original Phase A (`T01`–`T27`):** `74` unit + `19` real-Chromium integration + `9` repeatability (`test/unit/{artifacts,compare,lifecycle,report,validate}.test.ts`, `test/integration/{recovery.test,repeat}.ts`) — **EXECUTED PASS (3/3 runs)**
- **`r02` Remediations (`RT-001`–`RT-008`):** `24` unit/lifecycle + `11` real-Chromium integration (`test/unit/remediation-rt003-rt005.test.ts`, `remediation-rt006-rt008.test.ts`, `test/integration/remediation-rt001-rt002.test.ts`) — **EXECUTED PASS (3/3 runs)**
- **`r03` Remediations (`RT-009`–`RT-014`):** `13` unit/orchestration + `4` real-Chromium integration (`test/unit/remediation-rt010-rt013.test.ts`, `test/integration/remediation-rt009.test.ts`) — **EXECUTED PASS (3/3 runs)**
- **Phase B (`T28`–`T35`):** **NOT RUN (Phase B held)**
