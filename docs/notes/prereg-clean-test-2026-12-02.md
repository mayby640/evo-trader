# PRE-REGISTERED clean test - FROZEN 2026-12-02 07:07 EET, before any run on the new data

User go-ahead: "كمل معاه بقي عايز حاجة كويسة" (2026-12-02 07:06). Protocol from his Claude's brief, fixed here before execution.

## Hypothesis (one, fixed)
The merged-unique crypto 1d+4h genomes, frozen as-is with NO retraining or parameter edits, beat a random-entry baseline using the SAME exits (each genome's own stops/targets/hold) and the SAME costs, on data the project has never touched.

## Frozen genome set
26 behaviorally-unique crypto genomes (16x 1d, 10x 4h), n>=30 on the in-house replay. Exact parameter snapshot: docs/data/prereg-freeze-2026-12-02.json (taken 2026-12-02T05:07:28Z from the live bot). List: e-tp91ix1d0, e-tp91ix1d1, e-tp91ix1d2, e-tp91ix4h0, e-tp91ix4h2, e-tp9i8k1d0, e-tp9i8k1d1, e-tp9i8k4h0, e-tp9i8k4h1, e-tpcr1k1d0, e-tpcr1k4h0, g-015e5d, g-ec2cff, x1d-0, x1d-3, x1d-4, x1d-5, x1d-7, x1d-8, x1d-9, x4h-0, x4h-1, x4h-4, x4h-5, x4h-6, x4h-8.

## Data (untouched): OTHER COINS, same era (option B; option A rejected pre-run because a 2017-2021 era confounds the test)
8 liquid USDT pairs NOT in the traded 8: LTCUSDT, DOTUSDT, AVAXUSDT, TRXUSDT, NEARUSDT, ATOMUSDT, FILUSDT, UNIUSDT. Same source (data-api.binance.vision), same depths (1d: 2000 candles, 4h: 6000), same window as the replay.

## Method (fixed)
Same engine/fills/cost gate (COST_MULT=4, 0.1%/side taker + slippage). Baseline per genome: 50 random-entry sims (random mode, entry p=0.02) with the genome's own exits. Significance: block bootstrap (contiguous ~15-trade blocks, 2000 resamples) of the strategy mean vs the baseline mean. Testable = n>=30 trades on the new data.

## Pass/fail (fixed)
PASS = at least one of the testable frozen genomes survives Benjamini-Hochberg at q=0.10 across the frozen testable set AND the median (strategy - baseline) across the testable set > 0. Anything else = FAIL. No second hypothesis, no re-slicing, no parameter edits after seeing numbers.

## Non-goals
No retraining, no threshold edits, no new features, no real-money conclusions from this test alone. A PASS licenses continued paper tracking only.
