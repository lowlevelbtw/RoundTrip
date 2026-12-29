# G0 source-level competitor review — 2026-12-29

This is a read-only independent comparison of the actual implementation files
at the same pinned revisions as the original Phase A research. It strengthens
that scoped research, which inspected metadata, README, license and file tree
only. No third-party implementation code was executed, copied, vendored,
modified or submitted upstream. It is not a market census, full source audit,
security review, defect reproduction or claim of uniqueness.

## Pinned source bodies reviewed

| Repository | File at exact revision | Git blob SHA |
|---|---|---|
| Develifture/offline-check | [`src/core.ts`](https://github.com/Develifture/offline-check/blob/d4f8be00d89310ecb2347e9fa63ed9d0f4503f50/src/core.ts) | `3c9e4e6f15b1905613fb4bc4ed1c2793f6a1e015` |
| Develifture/offline-check | [`src/diagnose.ts`](https://github.com/Develifture/offline-check/blob/d4f8be00d89310ecb2347e9fa63ed9d0f4503f50/src/diagnose.ts) | `3a26fd5f58876b0cbd82842c9bc1a7c5cad26002` |
| Develifture/offline-check | [`src/cli.ts`](https://github.com/Develifture/offline-check/blob/d4f8be00d89310ecb2347e9fa63ed9d0f4503f50/src/cli.ts) | `fd2e0cc33d3ce392559fceb452196f25198928ce` |
| Polarisation/indexeddb-export-import | [`index.js`](https://github.com/Polarisation/indexeddb-export-import/blob/3a18fade7118b2c3d22958ab5b8fe2a60530efd6/index.js) | `956991613d9a8b3f4f60f594c2a1b931b169b968` |
| AOSSIE-Org/IndexedDB-Import-Export | [`README.md`](https://github.com/AOSSIE-Org/IndexedDB-Import-Export/blob/a6e9e7deadf67e78855797e3ac4286bcc4bcc322/README.md) | `f844ea110c5cf274ac6453666cd7132a72547a2b` |
| Develifture/offline-check | [`LICENSE`](https://github.com/Develifture/offline-check/blob/d4f8be00d89310ecb2347e9fa63ed9d0f4503f50/LICENSE) | `03caccf751d99f65b28de644ead58b63474c0019` |
| Polarisation/indexeddb-export-import | [`LICENSE`](https://github.com/Polarisation/indexeddb-export-import/blob/3a18fade7118b2c3d22958ab5b8fe2a60530efd6/LICENSE) | `616ecc7c1f114bf105066189d9d4c6ea3efcc136` |
| AOSSIE-Org/IndexedDB-Import-Export | [`LICENSE`](https://github.com/AOSSIE-Org/IndexedDB-Import-Export/blob/a6e9e7deadf67e78855797e3ac4286bcc4bcc322/LICENSE) | `e00fcc6c5d138fe0244500e8ad59055a6d6e4049` |
| AOSSIE-Org/IndexedDB-Import-Export | [`package.json`](https://github.com/AOSSIE-Org/IndexedDB-Import-Export/blob/a6e9e7deadf67e78855797e3ac4286bcc4bcc322/package.json) | `bc2d757651215370422624b28c4ffc33ba6793ff` |
| AOSSIE-Org/IndexedDB-Import-Export | [`src/index.ts`](https://github.com/AOSSIE-Org/IndexedDB-Import-Export/blob/a6e9e7deadf67e78855797e3ac4286bcc4bcc322/src/index.ts) | `165c264fd473c2347236d61a3a83ec2ca9eadaea` |
| AOSSIE-Org/IndexedDB-Import-Export | [`src/core/exporter.ts`](https://github.com/AOSSIE-Org/IndexedDB-Import-Export/blob/a6e9e7deadf67e78855797e3ac4286bcc4bcc322/src/core/exporter.ts) | `23ea81579c07e2bb48d0ec65ce752f83f2870fc4` |
| AOSSIE-Org/IndexedDB-Import-Export | [`src/core/importer.ts`](https://github.com/AOSSIE-Org/IndexedDB-Import-Export/blob/a6e9e7deadf67e78855797e3ac4286bcc4bcc322/src/core/importer.ts) | `5796a85cd4d45961657017b5ddcac79fd8a8c38e` |
| AOSSIE-Org/IndexedDB-Import-Export | [`src/serialization/index.ts`](https://github.com/AOSSIE-Org/IndexedDB-Import-Export/blob/a6e9e7deadf67e78855797e3ac4286bcc4bcc322/src/serialization/index.ts) | `3e287177e6962190b6b9d857ec8094cd0a991cc2` |

## Differentiation findings

- **OfflineCheck**, commit `d4f8be00d89310ecb2347e9fa63ed9d0f4503f50`, MIT.
  The core uses fresh Playwright contexts, app-supplied ready/view/write/reconnect
  callbacks and transitions between online/offline state. It directly defines
  four scenarios: warm disconnect, offline navigation, offline write/reload
  and reconnect. Its diagnosis logic reasons about those phases; the CLI
  provides scaffolding and a fast page check. These are complementary checks
  rather than actual exported-file recovery, independently expected records,
  relationships or raw attachment hash comparisons. Both use explicit app
  callbacks and browser observations. OfflineCheck covers service-worker and
  multi-engine/device concerns deliberately outside RoundTrip v0.1.
- **indexeddb-export-import**, commit `3a18fade7118b2c3d22958ab5b8fe2a60530efd6`,
  MIT. Its entry file reads an IDBDatabase's object stores/cursor values,
  serializes the object via JSON, and imports parsed data directly into
  existing stores through a read/write database transaction. It is an export/
  import implementation library; it does not exercise an independent
  application's external UI, inspect independent expected semantic data,
  orchestrate source versus fresh target and source-after checks or produce
  RoundTrip's declared-contract evidence.
- **AOSSIE IndexedDB-Import-Export**, commit
  `a6e9e7deadf67e78855797e3ac4286bcc4bcc322`. The public entry exports
  direct database export/import and serialization helpers; exporter reads
  records within read-only IndexedDB transactions and type-tags values;
  importer deserializes records and writes to selected stores, awaiting
  transaction completion. Its serialization supports additional JavaScript
  value types outside RoundTrip's strict JSON observation contract. This is
  a backup/restore implementation, not a separate end-to-end tester of an
  application's own UI and independent post-restore oracle.
  **License metadata correction:** the pinned package explicitly declares
  GPL-3.0, the pinned LICENSE starts GNU GPL version 3, and README describes
  GPL-3.0. The earlier `NOASSERTION` entry described metadata only and is not
  a license determination. No code was adopted. Do not treat this inspection
  as legal compatibility clearance.

These findings contrast actual code and public interfaces. They do not rule
out future roadmap work, alternative configurations, or additional
competitors. The original reported issue E01 remains a report, not a
reproduced upstream bug; E02 cloud-sync is out of scope. No upstream
maintainers were contacted. The other adjacent project observations
(selfstore, application-specific contracts) remain documented rather than
source-audited in this pass.

The [actual controlled baseline](../docs/ORIGINAL_ACCEPTANCE.md#g0-concept-and-value)
demonstrates the SDK's reusable stage/verdict/synthetic semantic evidence
and separately identifies its greater first-app source footprint. It does
not establish real-world demand or performance superiority. Native
independent developer feedback remains a separate G5 gate.

## Working-name risk

Working name RoundTrip is not cleared for commercial, trademark or registry
use. Existing public software-related use is documented by the official
[Roundtrip healthcare software product brief](https://info.roundtriphealth.com/hubfs/Marketing%20Assets/PDF%20Assets/SB%20-%20Health%20Systems%20Solution%20Brief.pdf)
and [Roundtrip.ai](https://roundtrip.ai/). These are naming-risk observations,
not a conclusion about similarity, legal protection, availability or
infringement. A preliminary registry metadata 404 is not reservation.
The official USPTO record lookup did not establish specific active-mark
status in this review. Consider a comprehensive jurisdiction-appropriate
search following [official USPTO search guidance](https://www.uspto.gov/trademarks/search/comprehensive-clearance-search-similar-trademarks)
before any separate owner-approved public registry or stable release.
No rename, reservation, application, filing or publication was performed.
