# Momentum test #3 — RESULTS v2 (2026-12-02)

Protocol: v1 (905c473) + v2 addendum (f64ecc3), both committed BEFORE their runs. v2 adds the bot's
full cost model (0.12% per unit position increase / 0.13% per decrease: fee 10bps + 1bp half-spread +
1/2bps slippage), the 60/120/200 sensitivity grid, three date-frozen confirmation periods, and a
paired monthly block bootstrap.

## OVERALL VERDICT: PASS (v1 full-window criterion met AND confirmation gate met: 3 of 3 periods)

### Primary (SMA200), full window 2018-03-06 .. 2026-12-01, 50/50 portfolio, full costs
| metric | momentum | buy-and-hold |
|---|---|---|
| CAGR | +23.9% | +17.6% |
| vol | 29% | 66% |
| max drawdown | 39.2% | 79.1% |
| Sharpe | 0.89 | 0.58 |
| time in market | ~52% | 100% |
Crit1 maxDD 39.2% <= 47.5%: PASS. Crit2 CAGR 23.9% >= 8.8%: PASS.
(v1 fee-only numbers were CAGR 25.2% / maxDD 38.5%; slippage+spread costs ~1.3pp of CAGR.)
Per-asset: BTC CAGR 23.1% vs B&H 22.8%, maxDD 44.9% vs 76.6%, 1238 changes, 9.5% total costs.
ETH CAGR 24.8% vs 9.5%, maxDD 37.5% vs 89.8%, 1514 changes, 8.6% costs.

### Sensitivity grid (descriptive; primary 200 frozen pre-run in v1)
| lookback | CAGR | maxDD | Sharpe | total costs | criterion |
|---|---|---|---|---|---|
| 60 | +33.5% | 39.5% | 1.15 | ~18% | PASS |
| 120 | +33.2% | 33.7% | 1.15 | ~12% | PASS |
| 200 (primary) | +23.9% | 39.2% | 0.89 | ~9% | PASS |
Conclusion (halved drawdown, return retained) is robust across the grid; faster lookbacks earned
more this window but paid roughly double the transaction costs.

### Confirmation periods (frozen by date in the v2 addendum, first time computed)
| period | MOM CAGR | MOM maxDD | B&H CAGR | B&H maxDD | gate |
|---|---|---|---|---|---|
| P1 2018-03..2020-12 | +36.5% | 39.2% | +27.0% | 79.1% | PASS |
| P2 2021..2022 | +10.6% | 25.8% | -12.5% | 76.8% | PASS |
| P3 2023..2026-12 | +21.0% | 26.4% | +26.3% | 57.4% | PASS |
Gate: criterion holds in >= 2 of 3 -> met at 3 of 3. Note P3: the strategy LAGGED B&H on raw return
(+21.0 vs +26.3) while cutting drawdown from 57.4% to 26.4% — the expected tradeoff in a bull-heavy
period; the gate only demands retaining half the return, which held.
Limitation on record: periods overlap the already-observed full-window aggregate, so this is
period-level robustness, not a pristine holdout (no untouched Binance history exists after v1).

### Monthly block bootstrap (6-month circular blocks, paired, B=5000, seed 12345, 105 months)
- P(strategy maxDD < B&H maxDD) = 1.000
- median maxDD ratio = 0.504 (90% CI 0.326 .. 0.717)
- P(strategy CAGR >= 0.5 x B&H CAGR) = 0.951
- CAGR difference median +5.9pp, 90% CI -35.1 .. +32.6 (wide: 3-4 cycles is little data, as the
  reviewer warned; monthly granularity understates within-month drawdowns equally on both sides)

## Standing caveats (unchanged from v1)
One historical path; literature-standard parameters frozen pre-run but neighbors only spot-checked
via the grid; cash ~48% of the time so it lags in uninterrupted bulls; this PASS does NOT reopen the
edge file and real money remains NO pending a separate explicit user decision.
