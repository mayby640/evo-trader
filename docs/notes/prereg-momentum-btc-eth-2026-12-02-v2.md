# Pre-registered test #3 — v2 ADDENDUM (registered BEFORE the v2 run, 2026-12-02 ~05:40 UTC)

Verification points from the user's reviewer (Claude) applied to test #3. The primary design stays
frozen from v1 (905c473): signal close > SMA200, 20d vol window, 40% vol target, cap 1.0, daily
evaluation, spot long/cash only. This addendum freezes everything new BEFORE the v2 run.

## Point-by-point vs the existing v1 run
1. Frozen in commit: signal/lookback (200, primary chosen pre-run), daily evaluation, vol window
   (20) and target (40%), cap (1.0) — SATISFIED by v1. NEW: sensitivity grid lookbacks {60, 120, 200},
   primary = 200 (already frozen pre-run in v1); 60 and 120 are descriptive sensitivity only, no new
   hypotheses, all results shown.
2. Spot, long/cash only — SATISFIED (no shorts, no leverage, so no funding applies).
3. Costs — v1 had 0.1% commission only. NEW (bot's own model, worker.js L16/312-313): per unit of
   position INCREASE cost = 0.12% (10bps fee + 1bp half-spread fallback + 1bp entry slippage), per unit
   of position DECREASE cost = 0.13% (10bps fee + 1bp half-spread + 2bp exit slippage). Re-run with
   these costs; v1 fee-only numbers stay on record for comparison.
4. Benchmarks B&H BTC, ETH, equal-weight 50/50; metrics CAGR, max drawdown (standard: 1 - e/peak),
   time-in-market, Sharpe — SATISFIED by v1, kept.
5. Risk-based success criterion — SATISFIED (maxDD <= 0.60 x B&H and CAGR >= 0.50 x B&H; no Sharpe
   significance anywhere).
6. Held-out confirmation periods — NEW, frozen by date here. The full-window AGGREGATE was already
   observed in v1, but no sub-period result has ever been computed; period-level numbers are therefore
   unseen. Three periods: P1 2018-03-06..2020-12-31, P2 2021-01-01..2022-12-31, P3 2023-01-01..
   2026-12-01. Confirmation gate (pre-registered): the v1 risk criterion (maxDD <= 0.60x B&H and
   CAGR >= 0.50x B&H, same-window per period) must hold in AT LEAST 2 of 3 periods. Limitation on
   record: periods overlap the v1 aggregate, so this is period-level robustness, not a pristine
   holdout — Binance history (2017-08+) contains no truly untouched period after v1 ran.
7. Statistical caution — NEW: only 3-4 independent market cycles exist, so inference is weak.
   Block bootstrap on MONTHLY returns (not daily): months of the measurement window, paired for
   strategy and benchmark (the same resampled months feed both), circular blocks of 6 months,
   B=5000, seed 12345. Statistics reported: P(strategy maxDD < B&H maxDD), median maxDD ratio,
   P(strategy CAGR >= 0.50 x B&H CAGR), 90% CI of the CAGR difference. Monthly granularity
   understates within-month drawdown equally for both sides; noted, not corrected.

## Verdict rule for test #3 overall (frozen)
PASS requires: v1 full-window criterion met (already observed: met) AND confirmation gate (point 6)
met. The grid, per-asset numbers and bootstrap are reported regardless, descriptively. Honest
negative reporting stands: any FAIL is recorded as FAIL.
