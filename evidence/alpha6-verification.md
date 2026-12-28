# RoundTrip alpha.6 local verification and release gate ledger

**Date (UTC):** 2026-12-28. **Scope:** local synthetic SDK development; no release, public repo change, npm publication or user data.

## Immutable inputs and exact checked revisions

- Original owner handoff v0.1: SHA-256 `7852e124d82ce0b2b9f9c608c6151da9ed4960bab6f55c628020a6c56d467705`, all 16 historical files retained (15 manifest payload checksums); see `docs/historical/roundtrip-handoff-v0.1/`.
- Original Phase A r04: SHA-256 `d20e1e7b499b424d3bd4cb055b99e510ee42008bb22b5326a48d3be1972bdf8f`, 141,446 bytes, 81 entries, CRC and 80 manifest checksums verified before testing. Original source not overwritten.
- Independent Phase A r05 remediation base: `c119662a066340c8cde09e1de381a6e0ad023dcd632f5bb048aed31cfa23c287`. Prior manifests and handoff retained as historical evidence in `evidence/historical/`.
- Reviewed integrated alpha.6 source (before final setup-control isolation): `7a400dbbadcd02156ffbf4415cac0b0a8e942fea1479c857cc2c553542e2a6c5`. Full Node 22 and 24 native results below are from these exact bytes; no full native rerun is claimed after the internal-only test-hook change.
- Final runtime/test candidate: `dbe3f28aa1e8e2f912179e27af746b600325c20d3a5c1fa5aa68b5342ee36fc1`. This includes the audit/inventory/schema updates, strengthened seed assert and internal-only source-pristine setup allowance. Fresh Node22 type/build, targeted controls and actual tarball tested here. This evidence-bearing revision changes no packed source, build configuration, dependencies, fixtures or tests relative to that candidate.

## Executed local checks

| Command / check | Exact environment | Observed result |
|---|---|---|
| `npm ci --offline --ignore-scripts --no-audit --no-fund` | Linux Node 24.24.0/npm 11.21.3; Node 22.24.0/npm 10.9.9, exact lock | PASS on reviewed `7a400d`; clean installed dependencies from pinned cache |
| `npm run typecheck`; `npm run build` | Both Linux Node lanes, TypeScript 5.9.3, Playwright 1.66.0 | PASS on `7a400d`; fresh clean Node22 build also PASS on final `dbe3f2` |
| Focused B contract orchestration + r05 | Reviewed Node24 and final Node22 | 27/27 PASS (17 B + 10 r05), zero skipped; controlled doubles, not actual browser proof |
| Independent Phase B red/green probes | Reviewed exact source, pinned compiler | Same probes: 5 prior RED + 1 control GREEN → 6/6 GREEN |
| `npm run test:unit` | Reviewed `7a400d`, both actual Linux Node lanes | 140/148 PASS, 8 FAIL, 0 skipped, same eight existing real-browser-dependent test names |
| `npm run test:integration` | Reviewed `7a400d`, both actual Linux Node lanes | 1/43 PASS, 42 FAIL, 0 skipped; 33 prior and 9 new browser-dependent cases could not execute actual Chromium |
| `npm run test:repeat` | Reviewed `7a400d`, both Linux Node lanes | Exit 1: healthy recovery was UNVERIFIED, not PASS; no T27 repetition claim |
| `node build/examples/run.js healthy` | Reviewed actual Node22/24 source | Exit 2, UNVERIFIED, source-pristine INTERNAL_ERROR, browser null, seed/export/import NOT_RUN, cleanup OK |
| Phase B parser/actual loopback HTTP controls | Node24, fixture overlay then integrated source | 5/5 PASS, no browser or visual claim |
| Optional RecallForge pure adapter projection | Exact reviewed source, Node24 | 6/6 PASS, no genuine external-app browser or feedback claim |
| `npm audit --package-lock-only --audit-level=high` | Official npm registry, exact alpha.6 lock, 05:12 UTC; Node24/npm11 | Exit 0, zero reported advisories at every severity; lock unchanged, point-in-time scan only |
| RT012 strengthened seed + default source-pristine test | Final `dbe3f2` exact Node22 fresh build | Three runs of both controls, 6/6 PASS, zero skips/fails; public facade does not export internal hooks and both wrappers have one argument |
| `npm run test:watchdog` | Reviewed `7a400d` Node22 Linux, unchanged supervisor and test fixtures | Real controlled process tests 3/3 PASS (finite/hung worker and own descendant controls); not proof of actual browser process cleanup |
| `npm pack` and actual `npm run test:consumer-install` | Final `dbe3f2` exact fresh Node22 build | 81 files, 85,050 bytes packed / 419,068 unpacked; tarball SHA-256 `957cad1671c4b2f6c251f6d33c10d06440bfc745b17d55a11a257ef230cc8e5e`. All 81 payloads matched the exact build/source. Clean offline installed consumer, strict declarations, both public SDK fail-closed smokes PASS; cleanup OK; browser NOT_RUN (install-only mode). |
| Actual full `npm run test:consumer` | Reviewed `7a400d`, independently installed tarball, Node22 | Browser UNVERIFIED exit 2, cleanup OK; no browser recovery claim |

RT012 control history is preserved rather than retrying until green: the original r04 controlled synchronous-seed case failed before seed, not because it used a real browser. After adding explicit seed execution assertion, one independent targeted run was RED at the unrelated 50ms source-pristine setup deadline. A frozen monotonic setup clock alone gave 2/3 PASS, one RED for the same real setup scheduling race (`0a2f71…e4acc`). The final internal-only hook isolates the controlled setup with a 5000ms source-pristine allowance bounded by the case watchdog, keeps production/default source-pristine behavior unchanged, and keeps the actual seed 50ms budget, real 100ms synchronous loop, explicit `seedStarted` and zero post-seed inspection assertions. Both the final affected control and the unchanged-default hung guard control passed three fresh runs. This is controlled orchestration evidence, not genuine browser proof.

## Gates and limitations

- Browser dependency: official Playwright installer attempted for Chromium 160.0.8195.19, revision 1259; installation failed with HTTP 403 (and installer retry ECONNRESET). No no-sandbox, fallback or simulated browser execution used. Thus real Phase A T01–05/T13–14/T18–19/T24–27 and Phase B T28–31 browser controls remain blocked here; native failures are not silently skipped or converted to PASS.
- T28–31 development: separate typed rejection/historical/duplicate contract API; real UI fixtures and nine browser acceptance/control entrypoints authored. Controlled orchestration and parser controls pass, but genuine browser atomicity, historical import and duplicate behavior cannot be certified here. Historical specimen is hand-authored synthetic old format, independently expected state pinned; no old-browser export claim.
- T32: actual packed install/type/API smoke independently PASS for final tarball, genuine installed browser recovery remains blocked. T33/G5: optional RecallForge local-app adapter source with pinned upstream and MIT notice; pure projection verified, actual browser app test and genuine user/developer feedback held. No upstream HTML vendored and no mandatory network.
- T34: full-commit-pinned read-only Ubuntu/Windows workflow and separate lock-only advisory job authored; hosted jobs not executed or verified. T35: actual Linux controlled watchdog 3/3; Windows group termination explicitly unsupported, actual browser process-tree cleanup not verified. No untrusted adapter sandbox claim.
- G4: local installed metadata+lock licenses checked, no install/pre/post hooks, actual known-advisory scan exit0 and zero findings. This is not legal clearance or proof of security; working package/trademark and licensing release approval held.
- G0/G1/G2/G3/G5/G6: development candidate, independent controls and static reviews complete within tested scope; browser, hosted platforms, genuine external feedback, public naming/licensing and separate owner authorization still preclude an approved public release. No repository or package published.

## Immutable evidence digests (raw logs preserved separately)

| Evidence | SHA-256 |
|---|---|
| Node24 native exact `7a400d` checks | `bcc0deeb47cf8c3c6f5c98643d41aff0c9488bf916089eb88adaeb40944fde37` |
| Independent Node22 native exact `7a400d` | `a4aff672bf1a329e1435cc00fc8333115a2290eb06ba80b095ddfcc8266911fe` |
| Independent Phase B regression red/green | `e4af8e512c694f74fc7b53470b1460e2468bdc7f7bbcf2fed9fdf7cfadda14a6` |
| RT012 strengthened and deterministic red/green history | `cc8621481faac89a2f517b181f6def71dea8f72566758ec1343bab2d62a95fa1` |
| Final `dbe3f2` independent controlled builds, repetitions and API checks | `7e786a2b9fbcff9375de99fb97c7f2076c56b9c68cbe60c29a4098e6a5a6a49f` |
| Independent dependency/advisory and CI schema review | `f15a6aacb0daf08428cdb119dd3175ab59fc219847c86417828bcd3ec00af4c8` |
| Historical reviewed `7a400d` distribution and Linux watchdog controls | `b863d17117ff37352cbd234398c3f7576d9dff2521782a08add0ac0eefd1ed4b` |
| Final `dbe3f2` actual tarball + install receipt | `81603aaaf3bedd95530cc5953c0f4246ded3428b748f44d11acf97db8a4c0f6a` |
