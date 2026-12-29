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
