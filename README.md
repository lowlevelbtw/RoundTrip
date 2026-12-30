<p align="center">
  <img src="assets/roundtrip-hero.webp" alt="An illuminated circle of archival data blocks, with a repaired joint" width="760">
</p>

<h1 align="center">RoundTrip</h1>

<p align="center"><strong>Don't just back up. Prove you can recover.</strong></p>

<p align="center">
  A local testing SDK for web applications with export and import workflows.
</p>

<p align="center">
  <a href="#quick-start">Get started</a> ·
  <a href="docs/PHASE_B_CONTRACTS.md">Recovery contracts</a> ·
  <a href="https://github.com/lowlevelbtw/RoundTrip/blob/main/docs/DEVELOPMENT_GUIDE.md">SDK guide</a> ·
  <a href="https://github.com/lowlevelbtw/RoundTrip/actions">CI</a>
</p>

---

A successful export doesn't tell you whether every record will survive a
restore. RoundTrip drives the real export and import interface with Playwright,
then compares restored state against independently defined synthetic expectations.

## What survived?

<a id="see-what-survives-the-round-trip"></a>

In a [recorded test against RecallForge](https://github.com/lowlevelbtw/RoundTrip/blob/main/evidence/T33-alpha9-2026-12-28/recallforge-synthetic-report-1.json),
the SDK checked 12 recovery stages.

```text
Verdict        PASS
Records        2 expected
Attachments    2 expected
Findings       0
Cleanup        OK
```

This is the result of one saved synthetic test, not a guarantee about your own
application. The SDK can also identify missing records, corrupted attachments,
and incomplete recovery evidence.

## Quick start

Requires Node.js 22 or newer. Build from source; the package is not published.

```bash
git clone https://github.com/lowlevelbtw/RoundTrip.git
cd RoundTrip
npm ci --ignore-scripts --no-audit --no-fund --cache .npm-cache
npm run build
npx --no-install playwright install chromium
npm run example -- healthy
```

The bundled fixture also has two deliberate failure modes:

```bash
npm run example -- drop-record
npm run example -- corrupt-attachment
```

Run each command separately. The intentional failures are expected to exit
nonzero when verified. A missing browser or incomplete evidence must not count
as a successful recovery.

## What it checks

- Exact record fields and identifiers, including Unicode text and leading zeros.
- Relationships and attachment bytes against independent expectations.
- Restored state after a reload, along with the unchanged source state.
- Explicit malformed-rejection, historical-import and duplicate-import
  contracts for synthetic fixtures.

| Verdict | Meaning |
| --- | --- |
| PASS (0) | The selected recovery contract was satisfied. |
| FAIL (1) | A confirmed expected outcome failed. |
| UNVERIFIED (2) | Execution or evidence was incomplete. |

## Documentation

- [SDK usage and development](https://github.com/lowlevelbtw/RoundTrip/blob/main/docs/DEVELOPMENT_GUIDE.md)
- [Recovery contracts](docs/PHASE_B_CONTRACTS.md)
- [Source integrity](https://github.com/lowlevelbtw/RoundTrip/blob/main/docs/SOURCE_INTEGRITY.md)
- [Distribution and consumer tests](docs/DISTRIBUTION.md)
- [Limitations](docs/LIMITATIONS.md)

## Project status

The SDK is available as development source under a working name. Registry
and trademark clearance, independent feedback and release approval are still
outstanding. It supports synthetic, isolated local applications, not real
customer data or production accounts. It is a test tool, not a backup service.

See the [current handoff](https://github.com/lowlevelbtw/RoundTrip/blob/main/HANDOFF.md)
for exact versions, verification evidence and release gates.

[MIT License](LICENSE).
