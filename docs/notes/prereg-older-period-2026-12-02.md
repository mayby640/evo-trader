# Pre-registered test #2 — merged 1d family on an OLDER period (2018-08 -> 2021-06)

Registered 2026-12-02 ~05:30 UTC, BEFORE any backtest on this period was run. Protocol follows the
standing rule: hypothesis + pass criterion frozen and committed before execution. Criterion is the
one supplied by the user's reviewer (Claude) verbatim; the only adjustments are the concrete
sub-period boundaries and the pooled statistic, fixed here in advance.

## Why this test
Test #1 (docs/notes/prereg-clean-test-2026-12-02.md, results clean-test-results-2026-12-02.md) ran the
frozen genomes on 8 untouched coins over the SAME time period as the replay (2021-06 -> 2026-12) and
FAILED its frozen criterion. The reviewer's caution: new coins in the same period are not independent
data (crypto correlation). Real independence needs a different time period. This test runs the same
frozen genomes on untouched coins over an OLDER period that contains a bull market, which the replay
period largely lacked.

## Frozen inputs
- Genomes: the 14 merged crypto 1d genomes in docs/data/prereg-freeze-2026-12-02.json
  (commit 3b9c6a6, frozen 2026-12-02 before test #1). No re-tuning, no re-selection.
- Coins (8): NEOUSDT, QTUMUSDT, XLMUSDT, EOSUSDT, IOTAUSDT, ONTUSDT, ICXUSDT, VETUSDT.
  Selection rule (data-driven, pre-registered): Binance USDT pairs with continuous daily history
  starting on or before 2018-08-01 that are NOT in the worker's trading universe and were NOT used in
  test #1. Verified: each has 1045 continuous daily candles 2018-08-01 -> 2021-06-10, zero gaps.
- Period: 2018-08-01 .. 2021-06-10 (ends before the replay period, which starts 2021-06-11).
- Engine and cost model: identical to the replay (scripts/backtestlib.mjs, FEE 0.1% per side,
  COST_MULT 4, spot-style long/short). Same limitation as replay: no funding/borrow modeled.
- Exposure-matched random-entry baseline: identical procedure to test #1 (R=50 random-entry runs per
  genome, entry prob 0.02, same exit logic, seeds 1000+k*7919). Per-genome baseline mean base_mean.

## Sub-periods (fixed by date)
- S1 bear:     2018-08-01 .. 2019-06-30
- S2 sideways: 2019-07-01 .. 2020-10-31  (includes the Mar-2020 COVID crash)
- S3 bull:     2020-11-01 .. 2021-06-10
A trade belongs to the sub-period of its entry day.

## Hypothesis (single, family-pooled)
H1: the merged 1d family's per-trade net return, pooled across all 14 genomes and 8 coins on the
2018-08 -> 2021-06 period, exceeds its exposure-matched random-entry baseline (pooled diff > 0).

## Statistic
For every trade: diff = net - base_mean of its genome. Pool trades across genomes and coins.
Family-pooled block bootstrap over TIME: one block = one calendar month (35 blocks, 2018-08 ..
2021-06), containing that month's trades from all genomes and coins. Resample 35 months with
replacement, recompute pooled mean diff, B=10000 replicates, seed 12345. p = fraction of replicates
with pooled mean diff <= 0 (one-sided).

## Pass criterion (per the reviewer, frozen here before running)
PASS requires ALL of:
1. p < 0.05 for the pooled test above.
2. Pooled mean diff positive in at least 2 of the 3 sub-periods (raw means, no multiplicity
   correction; this is a consistency gate, not three separate tests).
3. Not worse than random in the bull period: within S3, a one-sided block-bootstrap test of
   "diff < 0" (same monthly scheme restricted to S3 trades, B=10000) must NOT reach p < 0.05.
Otherwise the verdict is FAIL. "Inconclusive" is reserved for cells with < 30 trades (30/cell rule).

## Non-goals
No strategy changes, no new features, no live-paper changes. This is an offline lab measurement only,
allowed under the Dec 2-16 dev freeze. The live tracking of e-tpcr1k4h0 continues independently.
