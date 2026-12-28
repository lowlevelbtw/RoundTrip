# Optional external-local-app contract (T33) — RecallForge

**Status: T33 synthetic execution PASS.** Pinned sandboxed Chromium was unavailable during the original local preparation. On December 28, 2026, [hosted T33 run 52266306949](https://github.com/lowlevelbtw/RoundTrip/actions/runs/52266306949) verified the exact pinned source and actual Chromium 160.0.8195.19 on Ubuntu 22.04 (Node 22.24.0, Playwright 1.66.0, sandbox requested). All 12 stages passed; two expected records and two expected attachments, zero findings, cleanup OK. The [redacted synthetic report artifact](https://github.com/lowlevelbtw/RoundTrip/actions/runs/52266306949/artifacts/18037513933) has archive SHA-256 `47b92031f157e8c3a26d5ae2d175c3c5ff6c15b647516e0a109085d720aabd1e` (seven-day retention). Independent user feedback (G5), full-workspace recovery and production-use claims remain unverified.

Pinned upstream: [DagerottDev/RecallForge](https://github.com/DagerottDev/RecallForge), commit [39694f1803f20b6ee49ffe6b8eb05cab5a123428](https://github.com/DagerottDev/RecallForge/commit/39694f1803f20b6ee49ffe6b8eb05cab5a123428), MIT license (full notice included). The checked-in self-contained `mcq-exam-website/index.html` is 5,120,336 bytes, SHA-256 `e7489e38b674a1b131c6d7b48e0860ba53b02a537fbf43a3124073f3d8116eb4`. It is not vendored. Acquire the exact checkout explicitly if needed (setup only); the adapter itself fetches nothing. Never use the hosted public app. The standalone runner rejects HTML differing from the pinned byte size/digest, serves it only at a disposable loopback origin, and uses RoundTrip's existing local guard and sandbox requirements.

## Scope and independent oracle

The optional source-library-only workload declares **two exact source IDs, two metadata records and two raw-byte attachments** (synthetic UTF-8 text and a generated 1×1 PNG). The fixed seed backup and independently authored expected snapshot are checked in below `fixtures/`. The source is initialized via the actual UI **Import backup → Replace workspace** from the literal fixed-ID seed; the seed is not an application export. This avoids the app's ordinary source-upload UUID generation without ID normalization. Then export the app's actual backup, open a fresh target context, replace using exactly the saved download, observe, reload, and observe original source again. Exact record IDs, metadata, raw bytes and SHA-256 are checked. The inspector reads the real IndexedDB `exam-engine-workspace/workspace` object store in a readonly transaction, never uses the backup encoder or expected fixture, and refuses out-of-scope populated collections or sessions rather than hiding them. No claims about full workspace, preferences, metadata, encrypted backup, merge conflict remapping, scheduling, or app functionality beyond this source-library scope.

At the pinned source, `mergeWorkspaces(...,{mode:'replace'})` returns a deep copy of the incoming data; the UI awaits committed storage before notifying "Backup restored:"; plain export awaits persisted session changes and calls the native download handler. Local acquisition and execution do not contact production; analytics is origin-and-consent-gated in the pinned upstream code, so loopback is an ineligible origin. No upstream maintainer contact or endorsement.

## Run manually when actual pinned Chromium is available

From the RoundTrip source checkout, fetch this **optional** official app source separately and pin it:

```sh
git clone https://github.com/DagerottDev/RecallForge.git recallforge-external
git -C recallforge-external checkout --detach 39694f1803f20b6ee49ffe6b8eb05cab5a123428
npm ci
npm run build
# Install the exact RoundTrip Playwright-pinned browser via approved normal setup.
node build/examples/external-recallforge/run.js recallforge-external/mcq-exam-website/index.html
```

The command returns the existing redacted v1 report and verdict exit code. A browser unavailable/error is an unverified run, not a PASS. Exact source clone and artifact hashes were verified independently at preparation time; no app asset copied into RoundTrip.

## Historical local preparation verification (before hosted T33)

- Pinned official git checkout and complete MIT license verified.
- Node 24.24.0 + pinned TypeScript 5.9.3 targeted strict compilation of the adapter/runner passed.
- Pure upstream `decodeBackup`, `mergeWorkspaces` replace, `encodeBackup` and decode/replace cycle retained both literal IDs, fields and bytes (pure function test only).
- Six independent local adapter projection contract groups passed: correct reference, missing source, altered raw bytes, changed identity, malformed base64, unexpected out-of-scope workspace. Run from the built RoundTrip source tree with `node examples/external-recallforge/contract-probe.mjs`.
- Actual UI selectors, export/recovery flow, Chromium launch, persisted browser state, and T33 have **not been executed** here. No external integration PASS, no security certification, no public release claim.
