# Current project state — 0.1.0-alpha.9

Public source development preview, MIT as approved on 2026-12-28. The original
proposed Apache-2.0 license text is preserved as a historical record. The
package remains private (`private: true`); source publication does not authorize
npm or stable release.

- The original requirements and acceptance gates are mapped in
  [docs/ORIGINAL_ACCEPTANCE.md](docs/ORIGINAL_ACCEPTANCE.md).
- The exact pre-consolidation source
  `e4313e7efbe841620cb778d3008688b9883541e5cd4be481987c9a7500f52488`
  passed [CI 52457739733](https://github.com/lowlevelbtw/RoundTrip/actions/runs/52457739733)
  on supported Ubuntu/Windows and the dependency-audit runner, including
  genuine sandbox-requested Chromium. Latest checkout verification is required
  for any new commit; this log is immutable prior-source evidence.
- [T33](evidence/T33-alpha9-2026-12-28/provenance.json) verifies one independent
  application's declared synthetic recovery contract, not adoption or human
  feedback. [Synthetic simulations](docs/SIMULATION.md) are supplemental. The additional three varied-seed million-case runs,
  [hosted and preserved](evidence/varied-three-million-2026-12-29/provenance.json),
  returned zero failures (3,000,000 new-seed cases; no repeated counts).
- The active [HANDOFF](HANDOFF.md) and [source inventory](docs/SOURCE_INTEGRITY.md)
  supersede earlier status summaries. The previous project-state document is
  [retained unmodified](evidence/historical/alpha9-PROJECT_STATE-before-consolidation.md).
- G4 working-name/trademark and registry clearance; G5 genuine developer
  feedback; G6 separate registry and release authorization remain open.
  `npm publish` is not authorized. Stable release certification is not claimed.
- SDK runtime code, original independent expected fixtures and preserved earlier
  evidence are unchanged. The integration fixture adds the missing explicit
  failed-download negative control.
