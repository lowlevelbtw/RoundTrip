# Contributing to RoundTrip

RoundTrip is a public MIT-licensed development preview (`0.1.0-alpha.9`).
Use trusted synthetic local fixture applications. External package release
and new CLA/DCO policies require separate owner approval.

## Local workflow

1. Use Node.js 22.24.0 and the lockfile. Follow [the reproducible handoff](https://github.com/lowlevelbtw/RoundTrip/blob/main/docs/HANDOFF.md)
   and [source integrity guide](https://github.com/lowlevelbtw/RoundTrip/blob/main/docs/SOURCE_INTEGRITY.md).
2. Run strict typecheck/build, watchdog and consumer-install tests, the
   genuine pinned Chromium preflight, unit tests, the sequential simulation
   smoke, integration, repeatability and full installed-package consumer.
   An unavailable browser is blocked, not a green integration test.
3. Keep changes focused; add regression tests that detect the original
   actual failure, record the scope, commands and honest results. Do not
   silently widen strict recovery semantics or weaken the synthetic-only,
   loopback, report-redaction or sandbox boundaries.
4. Keep fixtures synthetic and original. Record fixture provenance, disclose
   AI-assisted changes and preserve upstream licenses/attribution. Never
   commit actual user data, tokens, copied competitor code, screenshots
   containing personal data or unreviewed logs.
5. Update and verify the source checksum inventory for tracked changes
   following [the manifest workflow](https://github.com/lowlevelbtw/RoundTrip/blob/main/docs/SOURCE_INTEGRITY.md).

## Report a non-security problem

Use the [synthetic reproduction issue form](https://github.com/lowlevelbtw/RoundTrip/blob/main/.github/ISSUE_TEMPLATE/synthetic-reproduction.md).
Include a small relevant expected/actual case, adapter and app version,
runtime/browser/OS, reproducible steps, exact verdict/stage/finding and a
redacted report. Never submit real backups, identifiers, credentials, private
paths or raw error logs. For security issues, follow [SECURITY.md](SECURITY.md);
do not disclose vulnerability details in a public issue.
