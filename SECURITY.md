# Security Policy — RoundTrip (Phase A Prototype)

## Trust Model & Supported Environment

- **Synthetic data only:** RoundTrip requires explicit `syntheticOnly: true` configuration and must never be pointed at real user accounts, tokens, production data, remote servers, or shared databases.
- **Trusted adapter execution:** Application adapters run directly in the same Node.js process with Node privileges. RoundTrip is **not** a sandbox, malware scanner, DLP tool, or OS/network isolation boundary.
- **Local loopback origin only:** Only canonical `http://127.0.0.1:<port>` with an explicit non-default integer port (`1..65535`, `!= 80`) is accepted.
- **Browser routing guards (best-effort):** Context-level HTTP route filtering, `routeWebSocket`, `serviceWorkers: 'block'`, redirect checks, and unexpected-page closure are enforced on Playwright contexts. Browser routing is **not** a complete egress sandbox (DNS, WebRTC, subprocesses, and adapter Node code remain outside guarantee).
- **Artifact path hygiene:** Suggested download filenames are ignored; downloads are saved to a fixed `backup.bin` inside a private `0o700` runner-owned temp directory, verified via `lstat` (no symlinks, regular file only, bounded to 10 MiB), and cleaned up only if owned by the runner.
- **Redacted reports:** Default Report Schema v1 omits raw record IDs, field names, payload values, file paths, filenames, URLs, hashes, exception messages, and stack traces. Fixture/adapter stdout and stderr are separate and must be reviewed before sharing.

## Reporting a Security Issue

This project is an unpublished local Phase A prototype. No public repository or private vulnerability disclosure channel has been configured yet by the project owner. Do not disclose vulnerabilities publicly; contact the project owner directly through an established private channel once configured.
