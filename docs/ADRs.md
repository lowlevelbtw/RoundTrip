# Architecture Decision Records (Phase A)

## Inherited Provisional ADRs (from Handoff v0.1)

- **ADR-001:** SDK-first, TypeScript ESM and Playwright Chromium, no standalone CLI initially.
- **ADR-002:** Single Chromium engine, canonical literal `http://127.0.0.1:<port>` origin with explicit non-default port, service workers disabled.
- **ADR-003:** Explicit application-specific trusted adapter; no auto-discovery or direct storage restore.
- **ADR-004:** Independent expected snapshot; export bytes are never used as the oracle; inspector reads IndexedDB independently of exporter/importer.
- **ADR-005:** Strict exact-ID, exact-value recovery (no ID remapping, no Unicode normalization, no field exclusions).
- **ADR-006:** Apache-2.0 proposed license for original source and synthetic fixtures; working name `RoundTrip` not cleared.
- **ADR-007:** Three-way verdict (`PASS`, `FAIL`, `UNVERIFIED`) with `FAIL > UNVERIFIED > PASS` precedence and redacted JSON Report Schema v1.

## Approved Phase A Implementation Clarifications

- **ADR-A01 (Dangerous object keys) — Approved (`r01` audit):** Explicitly reject `__proto__`, `constructor`, and `prototype` as unsupported own keys during runtime validation (in addition to cloning validated JSON objects onto `Object.create(null)`), following the preferred option in `04_ADAPTER_AND_DATA_CONTRACT.md`.
- **ADR-A02 (Non-boolean `assertPristine` return) — Approved (`r01` audit):** If an adapter's `assertPristine()` returns a non-boolean value at runtime, classify as `UNVERIFIED` with `INVALID_OBSERVATION` rather than `FAIL`, distinguishing broken adapter contracts from confirmed dirty state.
- **ADR-A03 (`private: true` during Phase A) — Approved (`r01` audit):** `package.json` sets `"private": true` during Phase A to prevent accidental `npm publish` prior to owner release approval (G6). `npm pack --dry-run` still validates the package file inventory.
- **ADR-A04 (`MAX_RELATIONS: 2_000` with preserved Phase A limits) — Approved (`r02` audit, corrected in `r03` per `RT-014`):** Enforce an explicit `MAX_RELATIONS = 2_000` upper bound on `relations` arrays in both expected and observed snapshots before traversal (`RT-003`), preserving all normative Phase A limits verbatim:
  - **Records:** `1,000` (`LIMITS.MAX_RECORDS`)
  - **Attachments:** `100` (`LIMITS.MAX_ATTACHMENTS`)
  - **Relationships:** `2,000` (`LIMITS.MAX_RELATIONS`)
  - **Serialized metadata budget:** `1 MiB` (`1,048,576` bytes, `LIMITS.MAX_MANIFEST_BYTES`)
  - **Individual attachment:** `1 MiB` (`1,048,576` bytes, `LIMITS.MAX_ATTACHMENT_BYTES`)
  - **Total attachment data:** `10 MiB` (`10,485,760` bytes, `LIMITS.MAX_TOTAL_ATTACHMENT_BYTES`)
