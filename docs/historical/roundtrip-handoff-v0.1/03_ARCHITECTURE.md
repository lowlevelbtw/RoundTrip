# Technical architecture
## Boundary
One npm ESM package with library exports; no monorepo. Node 22 LTS initial target (verify actual supported versions before choosing); strict TypeScript, pinned direct dependencies and npm lockfile, Playwright Chromium with version-matched browser. Prefer Node built-in test runner on compiled JS; no extra framework unless needed. Source code must compile without network beyond dependency install. No dynamic third-party plugin loading. Explicit trusted adapters execute in the same Node process; not sandboxed. Test only owner-controlled synthetic fixture servers.

## Repository layout (proposed)
```
package.json  package-lock.json  tsconfig.json
src/index.ts  src/types.ts  src/validate.ts  src/compare.ts
src/runner.ts  src/artifacts.ts  src/report.ts
examples/fixture-app/  examples/run.ts
fixtures/expected/  test/unit/  test/integration/
docs/  .github/workflows/ci.yml
README.md  LICENSE  SECURITY.md  CONTRIBUTING.md  CHANGELOG.md
```
Module dependency direction: public index -> runner -> contracts/validation/comparison/artifacts/report; comparator pure, no browser; fixtures not imported by library. Exclude raw logs, temporary files, source-only test data and node_modules from published package except intentional examples.

## Lifecycle (strict sequential, no parallel runs in same app instance)
1. Validate config and expected snapshot; explicit synthetic opt-in, unique case ID and local origin. Reject credentials, alternate hosts, paths in origin, non-HTTP and noncanonical forms; parse with URL plus exact canonical string check; literal 127.0.0.1 and explicit valid nondefault port (use ephemeral assigned port from fixture server). No arbitrary executable command, URL discovered from backup or environment variable expansion.
2. Create private owned temporary directory with fixed artifact filename; establish total watchdog in supervised worker for example; launch Chromium with default sandbox settings (never add --no-sandbox; document actual environment). Fresh source and target contexts, no storageState reuse. Before page navigation register network guards and block service workers. Close unexpected pages or flag unsupported. See security limitations.
3. Navigate source, assert pristine, seed, wait for explicit app-ready signal, inspect independent source state; compare against expected. Abort before export if mismatch (FAIL for proven mismatch, UNVERIFIED for missing/invalid observation). Capture immutable validated snapshot, not mutable adapter object.
4. Call real export UI; subscribe to download event before click, save to fixed temp filename before source closes; verify regular file, size bounds and SHA-256. Reject failed/empty download for this contract. Do not interpret backup contents as ground truth.
5. Navigate separate target, verify adapter reports pristine and empty semantic state before import; import only saved file using actual app UI; wait for explicit persisted completion, not arbitrary sleeps. Verify backup bytes unchanged after import. Inspect target; reload target and inspect again to demonstrate persistence across reload (not across browser restart). Independently compare both to expected. Reinspect source in original context, compare to expected. Source remains open until checks finish.
6. Collect structured findings; clean owned artifacts and close contexts/browser in finally. Cleanup failure is UNVERIFIED unless a known FAIL already exists; report cleanup failure separately. Return deterministic order of findings; elapsed time not used as equality oracle. No retry-until-pass, no swallowing errors.

## Limits (prototype defaults, validated finite positive integers; no increase in A)
10 MiB backup; 1,000 records; 100 attachments; 1 MiB per attachment, 10 MiB total; 16 nesting levels; 100,000 JSON nodes; 16 KiB per string; 1 MiB serialized manifest; 100 findings plus truncation flag and totals; 15 s per awaited stage; 90 s case watchdog; 15 s cleanup grace. Bounds on downloads/IPC are post-receipt unless actively streamed; do not claim hard disk/memory enforcement. For strict runtime cutoff use parent-supervised child process for fixture execution, terminate on deadline and report cleanup uncertainty; adapter timeout alone is not cancellation. Never call next stage after timeout. Document platform process-tree limits. SDK consumers must supervise untrusted workloads externally; never run untrusted adapters.

## Verdict precedence
Any confirmed semantic violation => FAIL (even with later errors); otherwise missing required evidence, exception, invalid config/snapshot, timeout, unsupported operation or cleanup uncertainty => UNVERIFIED; PASS only if every required stage completed and no findings affecting verdict. A report write error must not exit 0. No automatic retries. Findings sorting by stage, code, stable ordinal (not raw record contents).
