# Development distribution and process supervision

This public source development preview is not a registry release. The packed SDK uses
the ESM export `dist/index.js`, its declarations, a fixed compiled synthetic fixture
adapter and server, their HTML, fixture expectations and attachment. The installed
example imports `roundtrip-sdk` by package name; it does not reach an unpackaged
TypeScript source tree. Test sources, native logs and working dependencies are not
consumer files.

## Reproducible checks

From an exact source checkout, use Node 22.24.0 and the locked package versions:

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

T32 creates a real local tarball and installs it in a new isolated consumer from
the package tarball and locally cached pinned tooling using a derived consumer
lock with the exact source dependency graph and tarball SHA-512, then typechecks a consumer
of the installed public declarations and executes an invalid-config fail-closed
smoke. The install-only command reports browser NOT_RUN; the full gate separately
runs the actual healthy synthetic browser workflow as installed. A missing browser
or invalid report returns exit 2 rather than PASS. No fallback browser is used.
A populated local npm cache is needed for offline install; cache provisioning via
the preceding npm ci is not a runtime network requirement.

T35 supervises only the repository's fixed trusted synthetic fixture worker.
On Linux, the supervisor spawns a new dedicated process group without a shell,
bounds child stdout/stderr, and uses a monotonic deadline. At expiry or output
overflow it signals only the process group it created while the owned leader has
not exited. The parent waits a bounded additional drain interval, validates
normal child JSON schema and verdict/exit consistency, and does not propagate
unvalidated stderr. It returns UNVERIFIED/nonzero on timeout, malformed output,
process error or unsupported platform. Timeout cleanup remains UNCERTAIN: an
unexpected process escaping the owned group is not asserted to have been killed.
It is not an arbitrary-command supervisor. Windows process-group killing is
explicitly unsupported; the native SDK remains a separate code path.

The Linux controlled test starts a genuinely synchronously hung trusted worker,
its own descendant, and witnesses an advancing descendant heartbeat before the
deadline. A bounded group signal and pipe close followed by a stable heartbeat
are evidence for that controlled fixture, not actual Chromium cleanup. Windows
runs the explicit unsupported-path test; no Windows hard termination claim is
made solely from workflow configuration.

CI uses full action commit pins, contents:read, bounded job time, a separate lock-only advisory audit (see [dependency inventory](DEPENDENCIES.md)), no untrusted
pull_request_target and no publication. Actual browser integration and repeat
checks are mandatory on Ubuntu 22.04 and Windows, not silently skipped or simulated.
Ubuntu-latest failed the sandbox preflight; see the documented limitation and
manual fail-closed compatibility diagnostic. Configured jobs
are not completed execution evidence. Public package naming/trademark, genuine external integration feedback and separate registry release authorization
remain independent gates.
