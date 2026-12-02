# Pre-registered clean test (DRAFT - frozen only on the user's نفذ, before any run)

## Hypothesis (one, written before running)
The merged-unique crypto 1d+4h genomes, frozen as-is with NO retraining or parameter edits, beat a random-entry baseline that uses the SAME exits (each genome's own stops/targets/hold) and the SAME costs, on data the project has never touched.

## Data (untouched; pick ONE, fixed before running)
- Option A (older period): Binance 1d/4h history before 2021-06-11 (the replay's first candle), per coin availability.
- Option B (other coins): 8-12 liquid USDT pairs NOT in the traded 8 (e.g. LTC, DOT, AVAX, TRX, NEAR, MATIC, ATOM, FIL), 2021-06-11 to 2026-12-01.
Choice fixed here before the run: ___ (default B - same era, different assets; A risks a different market era confounding the test).

## Criterion (pass/fail, written before running)
- Block bootstrap (same method as the Dec-2 edge report: contiguous ~15-trade blocks, 2000 resamples) per genome vs its random-entry baseline mean.
- PASS = at least one merged-unique genome survives Benjamini-Hochberg at q=0.10 across the merged-unique testable set, AND the merged-set median (strategy - baseline) > 0.
- Anything else = FAIL. No second hypothesis, no re-slicing after seeing numbers.

## Explicit non-goals
No retraining, no threshold edits, no new features, no real-money conclusions from this test alone. A PASS licenses continued paper tracking (item 4), not money.
