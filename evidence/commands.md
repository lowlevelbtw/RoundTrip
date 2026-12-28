# Phase A (`r04`) Execution Commands & Evidence Log

**Execution Date (UTC):** 2026-12-23
**Revision:** `roundtrip-sdk@0.1.0-alpha.4` (`RoundTrip_phaseA_r04.zip`)
**Environment:** Linux x64 (`6.12.105+`), Node.js `v22.24.0`, npm `10.9.9`, TypeScript `5.9.3`, `@types/node` `22.19.0`, Playwright `1.66.0`, Chromium `160.0.8195.19` (Playwright revision `1259`; `chromiumSandbox: true`, verified `HAS_NO_SANDBOX: false`).

> Note: All results below were executed by Gemini in the local task sandbox and are **REPORTED / EXECUTED** by the implementation engineer. They are **not** independently verified until reproduced by ChatGPT / the owner.

## Three Separate Clean-Room Executions (`rm -rf node_modules dist build` Before Each Run)

| Command | Run 1 | Run 2 | Run 3 | Exit Code | Logs |
|---|---|---|---|---|---|
| `npm ci` | PASS | PASS | PASS | `0` | `evidence/logs/run{1,2,3}_01_npm_ci.log`, `01_npm_ci.log` |
| `npm run typecheck` | PASS | PASS | PASS | `0` | `evidence/logs/run{1,2,3}_02_typecheck.log`, `02_typecheck.log` |
| `npm run build` | PASS | PASS | PASS | `0` | `evidence/logs/run{1,2,3}_03_build.log`, `03_build.log` |
| `npm run test:unit` | PASS (116/116) | PASS (116/116) | PASS (116/116) | `0` | `evidence/logs/run{1,2,3}_04_test_unit.log`, `04_test_unit.log` |
| `npm run test:integration` | PASS (34/34) | PASS (34/34) | PASS (34/34) | `0` | `evidence/logs/run{1,2,3}_05_test_integration.log`, `05_test_integration.log` |
| `npm run test:repeat` | PASS (9/9) | PASS (9/9) | PASS (9/9) | `0` | `evidence/logs/run{1,2,3}_06_test_repeat.log`, `06_test_repeat.log` |

## Example & Packaging Verification (Post-Run 3)

| # | Command | Process Exit Code | Status | Log / Artifact |
|---|---|---|---|---|
| 7 | `node build/examples/run.js healthy` | `0` | EXECUTED PASS (intentional verdict `PASS`) | `evidence/logs/07_example_healthy.json` |
| 8 | `node build/examples/run.js drop-record` | `1` | EXECUTED PASS (intentional verdict `FAIL`, exit `1`) | `evidence/logs/08_example_drop_record.json` |
| 9 | `node build/examples/run.js corrupt-attachment` | `1` | EXECUTED PASS (intentional verdict `FAIL`, exit `1`) | `evidence/logs/09_example_corrupt_attachment.json` |
| 10 | `node build/examples/plain-playwright-baseline.js` | `0` | EXECUTED PASS (`PLAIN_PLAYWRIGHT_BASELINE: PASS`) | `evidence/logs/10_plain_playwright_baseline.log` |
| 11 | `npm pack --dry-run` | `0` | EXECUTED PASS (`roundtrip-sdk-0.1.0-alpha.4.tgz`, 46 files, 56.2 kB) | `evidence/logs/11_npm_pack_dry_run.log` |
