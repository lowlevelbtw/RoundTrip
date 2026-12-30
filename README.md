<h1 align="center">RoundTrip</h1>
<p align="center"><strong>Don't just back up. Prove you can recover.</strong></p>
<p align="center">A local recovery-testing SDK for web applications.</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue?style=flat-square"></a>
  <img alt="Development preview alpha.9" src="https://img.shields.io/badge/preview-0.1.0--alpha.9-orange?style=flat-square">
</p>

## What is RoundTrip?

An export button can produce a file that looks fine and still omit a record or
corrupt an attachment. You only discover that when you try to restore it.

RoundTrip helps application developers test the whole recovery workflow. It is
a local-first SDK built with TypeScript and Playwright. Seed synthetic data in an
isolated test application, perform the actual export and import through its UI,
then independently inspect the restored state.

```mermaid
flowchart LR
  A[Seed synthetic data] --> B[Export through UI]
  B --> C[Import into clean state]
  C --> D[Inspect restored data]
  D --> E[Compare with expected data]
```

RoundTrip compares records, relationships and attachment bytes, and distinguishes
three outcomes:

| Verdict | Meaning |
| --- | --- |
| PASS | The selected recovery contract was satisfied. |
| FAIL | A confirmed difference or required outcome failed. |
| UNVERIFIED | The evidence or execution was incomplete. |

This is a testing tool, not a backup service. It does not guarantee recovery,
and it does not support production accounts, remote backends or real user data.

**Current version:** public source development preview v0.1.0-alpha.9 (working
name). MIT licensed; not a registry release. Registry/trademark clearance and
independent release approval are outstanding.

Read the [current handoff](https://github.com/lowlevelbtw/RoundTrip/blob/main/HANDOFF.md)
and [original acceptance map](https://github.com/lowlevelbtw/RoundTrip/blob/main/docs/ORIGINAL_ACCEPTANCE.md).
For a repository checkout, verify the [source integrity manifest](https://github.com/lowlevelbtw/RoundTrip/blob/main/docs/SOURCE_INTEGRITY.md) before building.

## Local development

```sh
npm ci --ignore-scripts --no-audit --no-fund --cache .npm-cache
npm audit --package-lock-only --audit-level=high
npm run typecheck
npm run build
npm run test:consumer-install
npm run test:watchdog
npx --no-install playwright install chromium
npm run test:unit
npm run test:integration
npm run test:repeat
npm run test:consumer
```

Examples (PASS=0, FAIL=1, UNVERIFIED=2):

```sh
node scripts/packed-example.mjs healthy
node scripts/packed-example.mjs drop-record
node scripts/packed-example.mjs corrupt-attachment
node scripts/watchdog.mjs healthy
```

The packed example also runs from a genuine installed local tarball. From the source checkout, `npm run test:consumer-install` creates a real local npm tarball, installs it in a fresh isolated consumer and checks the installed declarations and API. `npm run test:consumer` additionally runs the installed package's healthy synthetic Chromium example. Both commands clean up their temporary consumer directories. No registry version is available from this project.

The Linux supervisor is limited to the fixed synthetic modes; unsupported Windows process
group supervision returns UNVERIFIED. Missing Chromium never counts as a real
browser PASS. See [distribution gates](docs/DISTRIBUTION.md) for the install-only
and full consumer test distinction.

## Use it in your own tests

The root ESM package exports `runRecovery(config: CaseConfig)`, snapshot comparison,
validation, report validation and verdict exit-code mapping. `runRecoveryContract(config: RecoveryContractConfig)` adds explicit synthetic malformed-rejection, historical-import and duplicate-import contracts, with separate `assertValidRecoveryContractReport` validation. See [Phase B contracts](docs/PHASE_B_CONTRACTS.md) for the exact adapter outcome and fixture requirements.

The alpha.9 runtime commit passed genuine Chromium execution of the synthetic fixture workflows on Ubuntu 22.04 and Windows (Playwright 1.66.0, Chromium 160.0.8195.19, sandbox requested; [CI evidence](https://github.com/lowlevelbtw/RoundTrip/actions/runs/52304682218)). The installed local-tarball consumer workflow also passed on both platforms. The historical fixture is a documented synthetic old-format specimen, not a verified old-browser export. Ubuntu-latest failed the sandbox preflight. See
[limitations](docs/LIMITATIONS.md) and [security boundaries](SECURITY.md) and [locked dependency inventory](docs/DEPENDENCIES.md) before use.

## Optional independent-app candidate (source checkout only)

The [RecallForge adapter (source checkout only)](https://github.com/lowlevelbtw/RoundTrip/tree/main/examples/external-recallforge) targets a pinned independent MIT-licensed local app. Only adapter source, synthetic fixtures and provenance are included; its upstream HTML is not vendored and acquisition is explicit and optional. No mandatory network step is introduced. The [alpha.9 T33 revalidation](https://github.com/lowlevelbtw/RoundTrip/actions/runs/52324123034) passed three genuine sandbox-requested Chromium repetitions of the pinned synthetic source-library workflow: every run passed all 12 stages, two expected records and two attachments, no findings, cleanup OK. The three reports were byte-identical; [redacted evidence preserved in the source repository](https://github.com/lowlevelbtw/RoundTrip/tree/main/evidence/T33-alpha9-2026-12-28). Independent user feedback (G5) remains pending. This optional source example is excluded from the SDK tarball.


## License

MIT. See [LICENSE](LICENSE).
