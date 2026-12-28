# Implementation plan and work boundaries
## Phase A — bounded prototype (authorized only after owner sends prompt)
A0 inspect handoff; record exact assumptions, platform/tool availability, pinned competitor source/license/commit observations and chosen versions. If no internet, mark blocked and continue only local feasible work; do not invent references. Compare to plain Playwright via minimal baseline.
A1 implement types, validation, pure comparison, stable findings/report, unit tests T06–T12,T15–T17,T20–T23.
A2 build original minimal fixture app with actual browser storage, UI download/import and independent inspection. Include synthetic note/attachment/relationship data from handoff; variants drop record, corrupt bytes, mutate source, lose target after reload, pre-populate target. No server-side persistence. Serve only loopback ephemeral port. Create example runner.
A3 implement lifecycle, owned artifacts, network guards, failure handling, watchdog, integration tests. Verify T01–T27; include negative controls. Ensure package public API and docs match actual behavior.
A4 execute available commands and assemble immutable archive with evidence. Stop at review. Do not implement phase B before independent review and owner go-ahead.

## Phase B — candidate after A accepted
B1 rejection and duplicate contracts, historical fixture provenance, additional failure atomicity and relationship coverage; explicit scope changes approved. B2 package/CI matrix and independent app integration. B3 documentation and licensing, real user feedback, security/release gates. B4 final review and separate publication approvals.

## When blocked
Try bounded safe alternatives, document exact cause and unverified tests. No endlessly repeated retries, no disabling security or tests to reach green, no source modifications outside workspace. Preserve earlier ZIP and issue a new numbered artifact for corrections. Track deviations and ADRs. No promises of continuous background execution; return results actually produced in the task environment.
