# Locked dependency and license inventory (alpha.6 development)

This inventory is informational, not a legal clearance or a security guarantee. Direct versions and transitive integrity digests remain pinned in `package-lock.json` (v3). Actual lock-file entries and installed package manifests were compared in a clean offline Node 24.24.0 / npm 11.21.3 alpha.6 consumer-development checkout; the five versions and license identifiers below matched, and the listed license/notice files were present.

| Package | Locked version | Scope | Declared license | Installed notices |
|---|---:|---|---|---|
| `playwright` | 1.66.0 | direct runtime | Apache-2.0 | LICENSE, NOTICE |
| `playwright-core` | 1.66.0 | transitive runtime | Apache-2.0 | LICENSE, NOTICE |
| `typescript` | 5.9.3 | direct development | Apache-2.0 | LICENSE.txt |
| `@types/node` | 22.19.0 | direct development | MIT | LICENSE |
| `undici-types` | 6.21.0 | transitive development | MIT | LICENSE |

Dependencies are not vendored into the SDK tarball; npm installs the locked consumer dependency graph and its upstream notices. Browser bytes are separately installed only via pinned Playwright, not bundled. The optional source-only RecallForge adapter has its own pinned upstream provenance and MIT notice; the upstream application HTML is not included. The project owner approved MIT for original RoundTrip source and synthetic fixtures for this public preview on 2026-12-28. The prior Apache-2.0 license text is retained as a historical source record at docs/historical/ORIGINAL-APACHE-LICENSE.txt; upstream dependency licenses and the optional adapter's separate MIT notice remain unchanged.

An npm advisory scan is a point-in-time check of known registry advisories; absence of reported advisories does not prove safety. Registry unavailability is an unverified gate, not a successful audit. Actual scan status is recorded in independent test evidence; the CI check is separate from native browser execution and does not publish or alter the package.

## Observed advisory scan

Independent exact alpha.6 lock-only scan at 2026-12-28 05:12 UTC (Node 24.24.0, npm 11.21.3, official npm registry) ran `npm audit --package-lock-only --audit-level=high`; exit 0, zero reported advisories at all severities. The lock file was byte-identical afterward. Inspection of installed manifests reported no install/preinstall/postinstall hooks. The dedicated read-only CI job repeated this check independently of browser installation in [run 52248544977](https://github.com/lowlevelbtw/RoundTrip/actions/runs/52248544977/job/161574142885) on 2026-12-28, reporting zero known vulnerabilities and exit 0. Raw scan evidence is preserved separately.
