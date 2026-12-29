# RoundTrip — current alpha.9 development handoff

**Status:** public, MIT-licensed source development preview; not a registry release. The working name is not legally cleared.

## What the SDK does

A trusted adapter seeds an isolated local application's original synthetic state,
uses its actual export/download and import/file-input UI, and independently
inspects the restored state and source, including a target reload. RoundTrip
compares exact record identities and field values, attachment size/owner/SHA-256,
and declared relationships. JSON reports distinguish PASS (0), confirmed FAIL
(1) and UNVERIFIED (2). Phase B adds separate malformed-rejection, historical
and duplicate-import recovery contracts. This is a verification tool, not
backup software or a production recovery guarantee.

## Reproduce

Use the exact Node 22.24.0 runtime for the verified CI commands, an authorized
disposable local machine, and pinned dependencies. Run the workflow below
against repository-root files (a Git checkout, not just the npm tarball):

```sh
node scripts/verify-source-manifest.mjs
npm ci --ignore-scripts --no-audit --no-fund --cache .npm-cache
npm audit --package-lock-only --audit-level=high
npm run typecheck
npm run build
npm run test:watchdog
npm run test:consumer-install
npx --no-install playwright install chromium
node scripts/browser-preflight.mjs
npm run test:unit
node --test build/test/simulation-smoke.js
npm run test:integration
npm run test:repeat
npm run test:consumer
```

On Ubuntu 22.04 CI the browser install uses `--with-deps`; platform packages
and cache preparation are explicit setup operations. Do not disable the
Chromium sandbox or count an unavailable browser as PASS. See the [README](README.md)
and [distribution guide](docs/DISTRIBUTION.md) for installed-package examples.

## Verified source and evidence

- The owner-authorized original v0.1 handoff is preserved verbatim under
  [docs/historical/roundtrip-handoff-v0.1](docs/historical/roundtrip-handoff-v0.1).
  All 16 entries in the actual 24,819-byte upload matched their preserved
  copies byte-for-byte, including the manifest. Archive SHA-256:
  `7852e124d82ce0b2b9f9c608c6151da9ed4960bab6f55c628020a6c56d467705`.
- The [current acceptance map](docs/ORIGINAL_ACCEPTANCE.md) covers R01–R19,
  T01–T35 and G0–G6. The latest complete recorded exact-source CI before
  this consolidation was [run 52457739733](https://github.com/lowlevelbtw/RoundTrip/actions/runs/52457739733),
  with all three jobs successful (Ubuntu 22.04, Windows, dependency audit),
  native and real Chromium recovery tests, repeat checks, actual comparison
  against plain Playwright and installed-package browser tests.
- The [pinned T33 external app evidence](evidence/T33-alpha9-2026-12-28/provenance.json)
  records three real Chromium replays of one declared synthetic source-library
  workflow. No human feedback or real-user data is implied.
- The [million synthetic trial evidence](evidence/synthetic-million-2026-12-29/provenance.json)
  is distinct from browser recovery evidence. Three additional distinct-seed
  runs (3,000,000 generated cases, zero failures) are preserved in the
  [varied-seed evidence](evidence/varied-three-million-2026-12-29/provenance.json)
  from the verified three-job diagnostic matrix.
- The [source integrity guide](docs/SOURCE_INTEGRITY.md) and
  [current-source manifest v1](evidence/current-source-manifest-v1.sha256)
  cover every tracked regular file except the manifest itself. The earlier
  `evidence/manifest.sha256`, `evidence/test-map.md` and historical handoffs
  describe prior source/archive checkpoints, not the current source inventory.
  The previous private alpha.6 handoff is [preserved verbatim](evidence/historical/alpha6-HANDOFF.md).

## Held release gates

Current tests establish the documented synthetic Chromium scope on supported
runners, not complete state-space coverage. Actual native human developer
feedback (G5) is outstanding; working-name/trademark and registry publication
clearance (G4/G6) remain separate. Historical fixtures are documented literal
old-format specimens, not verified historic browser exports. Windows
process-group termination is unsupported; T35 is controlled Linux-only
evidence. No full browser restart, service-worker, production/cloud, arbitrary
adapter, cross-engine or unrestricted operating-system isolation claim.
Read [limitations](docs/LIMITATIONS.md) and [security](SECURITY.md) before use.

See [CHANGELOG.md](CHANGELOG.md) for the actual alpha.7–9 changes; this
consolidation adds evidence/manifest verification, contributor guidance and a
supplementary real failed-download regression fixture, not a new runtime version or expanded product requirements.
