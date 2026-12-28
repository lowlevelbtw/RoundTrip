# Contributing to RoundTrip

RoundTrip is a public MIT-licensed development preview (`v0.1.0-alpha.6`). Registry publication and any new CLA/DCO policy require separate owner approval.

## Local Workflow

1. Use Node.js 22 LTS and pinned dependencies (`npm ci`).
2. Run `npm run typecheck`, `npm run build`, `npm run test:unit`, `npm run test:integration`, and `npm run test:repeat`.
3. Keep all test fixtures 100% synthetic and original — never commit real user data, tokens, third-party copyrighted assets, or copied competitor code.
4. Record provenance for any new synthetic fixture files.
5. Never weaken security guards (e.g., never pass `--no-sandbox` to Chromium, never relax origin allowlists, never echo raw payload values into default reports).
