# Competitor Inspection (Pinned Commits) & Plain Playwright Baseline Comparison (Phase A0)

**Inspection Date (UTC):** 2026-12-17
**Note:** Only public repository metadata, READMEs, licenses, and file trees were inspected. Zero competitor code or assets were copied.

## 1. Pinned Competitor / Adjacent Project Observations

| Project | Repository / URL | Pinned Commit / Date | License | Observed Scope & Overlap |
|---|---|---|---|---|
| **OfflineCheck** | `https://github.com/Develifture/offline-check` | `d4f8be00d89310ecb2347e9fa63ed9d0f4503f50` (2026-09-25) | `MIT` | Playwright Test layer (`src/cli.ts`, `core.ts`, `diagnose.ts`, `redact.ts`, `report-html.ts`, `reporter.ts`). Tests 4 offline/PWA scenarios (network drop, fresh offline load + SW check, offline persistence across reload, reconnect state). Does **not** test backup export downloads, file-input restore into a fresh context, binary attachment SHA-256 verification, or semantic record/relation diffs. |
| **indexeddb-export-import** | `https://github.com/Polarisation/indexeddb-export-import` | `3a18fade7118b2c3d22958ab5b8fe2a60530efd6` (2026-04-23) | `MIT` | Direct IndexedDB serialization helper (`index.js`, `index.d.ts`). Library for exporting/importing IDB directly, not a browser UI recovery test harness or independent oracle comparator. |
| **IndexedDB-Import-Export** | `https://github.com/AOSSIE-Org/IndexedDB-Import-Export` | `a6e9e7deadf67e78855797e3ac4286bcc4bcc322` (2026-12-09) | `NOASSERTION` (custom/unrecognized SPDX) | Direct IndexedDB export/import utility; issue #131 (REPORTED in E01) motivates binary attachment corruption/empty-object negative controls. Not a recovery contract test SDK. |
| **selfstore** | `https://selfstore.dev/` | Inspected live 2026-12-17 | `MIT` (per meta description) | Local-first browser storage, AES-256-GCM encrypted ZIP backup, and multi-device sync library. A storage/backup implementation rather than an independent recovery verification SDK. |
| **logbook** (candidate Phase B app) | `https://github.com/ikhwanh/logbook` | `47ce66adecc133d5380f033fcc5e08ef9be0c3d2` (2026-11-09) | `None` (no license file detected — **flag for Phase B**: do not copy/redistribute code; verify terms before any integration) | Vue/Vite app (`vite.config.ts`, `src/`). Candidate external app reference from E12; untouched in Phase A. |

## 2. Plain Playwright Baseline vs RoundTrip SDK Comparison

Both paths were implemented and executed against the exact same `examples/fixture-app/` server and independent `fixtures/expected/` oracle:

- **Plain Playwright baseline (`examples/plain-playwright-baseline.ts`):** `154` LOC (single file, runs healthy scenario only).
- **RoundTrip SDK consumer (`examples/run.ts` + `examples/fixture-app/adapter.ts`):** `53` LOC runner + `192` LOC reusable adapter (`245` LOC total for first app; `~53` LOC per additional scenario/variant reusing the adapter).

### Honest Tradeoff Assessment

- **Where plain Playwright is simpler:** For a single ad-hoc happy-path test (`healthy`), plain Playwright is shorter (`154` LOC vs `245` LOC) and has zero extra abstraction.
- **Where RoundTrip adds concrete differentiated value:**
  1. **Repeatable lifecycle & safety invariants out of the box:** The plain Playwright baseline did *not* check `source-pristine`, `source-before`, `target-pristine`, `source-after`, `artifact-integrity`, canonical loopback origin validation, external HTTP/redirect/WebSocket/popup blocking, symlink/filename traversal protection, strict JSON runtime validation (`-0`, `NaN`, unsafe ints, cycles, `__proto__`, sparse arrays, accessors), or redacted Schema v1 reports. Re-implementing those checks in plain Playwright would duplicate most of `src/` (`~2,096` LOC).
  2. **Semantic diffing & negative controls:** Plain `assert.deepEqual` fails on harmless object key/record reordering and silently passes subtle issues unless custom code is written for collision-safe tuple keys, duplicate detection without overwrite, dangling attachment/relation references, and raw-byte attachment hashing.
  3. **Verdict discipline:** RoundTrip strictly separates confirmed semantic regressions (`FAIL`, exit `1`) from broken setups/timeouts/network violations/cleanup uncertainty (`UNVERIFIED`, exit `2`).

**Recommendation:** Proceed to independent Phase A review (justified differentiation for teams running repeatable recovery checks across multiple variants/releases; revisit value again after Phase B independent external-app integration).
