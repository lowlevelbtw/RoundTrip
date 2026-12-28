# Security and privacy threat model
## Trust and supported environment
Trusted developer, adapter and local fixture application; synthetic data only; hostile malformed backup input may be tested only in disposable environments. The SDK runs arbitrary trusted adapter code with Node privileges. It is not a sandbox, malware scanner, browser security boundary, DLP tool or recovery guarantee. A trusted adapter or app can lie, mutate external state or bypass Playwright interception. No real accounts, tokens, production data, remote servers or shared database. Restrict OS/network externally for stronger isolation; use disposable CI runner. No telemetry in SDK; dependencies/browser may have behaviors outside the SDK. Do not claim complete offline or egress prevention.

| Threat | Required mitigation / limitation |
|---|---|
| Production target / SSRF | Literal canonical loopback origin with explicit port, explicit synthetic acknowledgement; only dedicated server; deny other HTTP(S) origins at browser context routing, reject redirects/new pages that escape target, block service workers, deny WebSockets via supported Playwright routing if available; verify API. Browser routing not network sandbox; DNS, WebRTC, subprocesses, adapter Node access and alternate channels remain outside guarantee. Do not run arbitrary app code. |
| Cross-test state | Fresh contexts, pristine checks, no shared persistence backend, no saved auth/profile, separate case temp paths; reload test only proves reload persistence. |
| Path traversal / symlink | Ignore suggested download filename; fixed generated file path in private owned temp dir; lstat regular file/no symlink; no extract; never recursively delete user-supplied directory; best-effort platform permissions, same-user TOCTOU not defended. |
| Resource exhaustion | Caps in architecture, validate bounded snapshots, total watchdog, fixed finding budget, no archive extraction; post-receipt size limit not hard disk cap. |
| False PASS | Independent oracle, negative controls, strict runtime validation, no swallowed errors, verify source before/after and target before/after/reload. |
| Prototype pollution | Reject dangerous keys or safe Map strategy; no recursive merge or unsafe property access. |
| Secret leakage | Synthetic only, no payload values/filenames/stack traces in report; no screenshots/traces/video by default; no external uploads; temp cleanup; stdout/stderr logs from fixture/adapter separate and potentially sensitive, review before sharing. |
| Supply chain | Pin lockfile, review deps/licenses and install scripts, no auto-executing remote commands; minimal CI permissions; no untrusted PR secrets; actions pinned to verified SHAs in release. |
| Misleading claim | Document limitations and unsupported cases; distinguish confirmed fail from unverified. |

Threat tests: wrong origin, redirect, external fetch, WebSocket policy, hostile filename, invalid state, excessive payload, timeout, cleanup failure, report redaction. Where an attack is not fully preventable, test supported guard and document boundary. Never test against actual third-party systems. Security issue reporting: document private channel only if owner configures one; no invented contact details. No automatic security fixes or publication.
