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

You need Node.js 22 or newer.

```bash
git clone https://github.com/lowlevelbtw/RoundTrip.git
cd RoundTrip
npm ci --ignore-scripts --no-audit --no-fund --cache .npm-cache
npm run build
npx --no-install playwright install chromium
npm run example -- healthy
```

Try the same example with a deliberately missing record:

```bash
npm run example -- drop-record
```

A healthy run returns 0, a confirmed failure returns 1, and incomplete evidence returns 2.

## What it checks

- Records, IDs and relationships
- Attachment contents
- Restored data after a reload
- Explicit import and recovery contracts

RoundTrip tests isolated synthetic applications. It does not back up production data.

## Learn more

- [SDK guide](https://github.com/lowlevelbtw/RoundTrip/blob/main/docs/DEVELOPMENT_GUIDE.md)
- [Recovery contracts](docs/PHASE_B_CONTRACTS.md)
- [Project status](https://github.com/lowlevelbtw/RoundTrip/blob/main/docs/PROJECT_STATE.md) · [Limitations](docs/LIMITATIONS.md)

Build from source; the SDK is not yet published. [MIT License](LICENSE).
