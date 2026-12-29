# Deterministic synthetic simulations

Run the normal `npm ci` and `npm run build` as documented in the README, then:

    node scripts/simulation.mjs

The default run executes 1,000,000 generated trial inputs from fixed xorshift32
seed `0xf479a213`: 500,000 comparison trials against an independent canonical
JSON/set-multiset oracle with raw byte digests; 250,000 expected/observation
validation trials; 125,000 Phase A and 125,000 Phase B report construction,
validity and inconsistent-mutation trials. Each trial may perform multiple
assertions. The case count never claims one million browser recoveries, user
tests, distinct corpus inputs or full fault coverage. CI runs a 4,000-case
fixed-seed smoke via `test/simulation-smoke.ts` after the normal unit suite,
not concurrently with its deliberately short fake-clock/cleanup deadlines. The full run prints
elapsed times, per-suite PRNG states, and a SHA-256 of the seed-derived execution
sequence; it throws on the first failed property and reports the suite and
case index. To shorten a local run, set SIM_LIMIT to a positive integer;
the summary reports actual completed trial count.

All inputs are generated synthetic local snapshots, never production data.
No browser, network, adapter execution or physical-user feedback is involved.

## Executed full-run evidence (December 29, 2026)

Compiled Node 22.24.0 on hosted Ubuntu 22.04 executed [diagnostic job
162277706730](https://github.com/lowlevelbtw/RoundTrip/actions/runs/52457361307/job/162277706730)
against the exact existing runtime and this test script. The fixed seed, all
1,000,000 completed trials, and zero failed properties are verified in its
actual output:

| Suite | Trials | Seconds |
| --- | ---: | ---: |
| comparison | 500,000 | 27.914 |
| validation | 250,000 | 13.587 |
| Phase A reports | 125,000 | 4.895 |
| Phase B reports | 125,000 | 5.606 |

Total measured suite time: 52.002 seconds. This is not a performance guarantee.
The execution-sequence SHA-256 is
`e073b61906b1012880b9adcf43bec4e24dac384f9f6265ed9e3939c2d8282ac9`.
The exact JSONL output has SHA-256
`a5fa1304ec657fc2182842aa371cfabb0bd947486451601e42f94808bcd867cb`.
The [raw JSONL, provenance and executed diagnostic workflow](../evidence/synthetic-million-2026-12-29/)
are preserved independently of artifact expiry.

The first candidate placed the smoke concurrently with the existing unit-file
workers; its simulation test passed, but two existing intentionally short
deadline-related tests failed on hosted Linux
([first run](https://github.com/lowlevelbtw/RoundTrip/actions/runs/52457198724)).
The CI smoke was moved into a sequential step without weakening, skipping or
editing those original tests. Standard hosted CI remains separately required.
