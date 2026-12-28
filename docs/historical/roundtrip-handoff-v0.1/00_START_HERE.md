# RoundTrip — engineering handoff v0.1
**Date:** 2026-12-17 | **Status:** conditional prototype authorization; no release approval

RoundTrip is a working name for a local-first recovery contract testing SDK. It exercises an application's actual export/import flow using synthetic data and compares independently specified expected state with actual restored state. It does not back up user data or guarantee recoverability.

## Roles
- Owner: Ritvik / lowlevelbtw. Controls scope changes, repository creation, publication and release approval.
- ChatGPT: research, architecture, acceptance criteria, independent technical/security review and verification where tools permit.
- Gemini task mode: implementation, local execution, tests, documentation and evidence delivery. Reports are not independent verification.

## Read order
1. `01_RESEARCH_AND_DECISIONS.md` — why a prototype is justified; remaining questions.
2. `02_PRD.md` — requirements, scope, non-goals.
3. `03_ARCHITECTURE.md` and `04_ADAPTER_AND_DATA_CONTRACT.md` — normative implementation.
4. `05_SECURITY.md`, `06_TEST_MATRIX.md`, `07_CI_RELEASE.md` — normative gates.
5. `08_IMPLEMENTATION_PLAN.md`, `09_GEMINI_TASK_PROMPT.md` — execution instructions.
6. `10_REVIEW_AND_HANDOFF.md`, `11_CONTRIBUTION_AND_ADOPTION.md` — review and maintenance.
7. `fixtures/` — independently authored initial expected state and planned cases; not executable tests.

All requirements use MUST/SHOULD/MAY in their ordinary normative meanings. If documents conflict, stop at the affected boundary, log a proposed ADR and request owner/architect approval; don't silently weaken a gate. The test contract overrides illustrative snippets. Proposed versions and defaults may change only with explicit rationale. No GitHub repo, external submission, paid service or publication is authorized by this package. Work locally in a new isolated directory. Existing projects must remain untouched.

## First action
Upload this ZIP to a new Gemini task-mode chat. Paste the complete `09_GEMINI_TASK_PROMPT.md` (also supplied separately). Have Gemini return the phase A prototype and evidence bundle only. Send the actual ZIP and its SHA-256 back to the RoundTrip ChatGPT chat for independent review.
