# Pre-registered test #3 — simple time-series momentum on daily BTC/ETH (vol-sized)

Registered 2026-12-02 ~05:35 UTC, BEFORE running. Approved by the user (WhatsApp 2026-12-02 07:32 EET: "ماشي اعملها").
Idea source: documented literature (Faber-style trend + volatility sizing), NOT extracted from our data.
Purpose per the user's reviewer (Claude, verbatim spec): simple time-series momentum on daily BTC/ETH,
vol-sized; expected value = lower drawdown vs buy-and-hold, NOT alpha. Treat the possibility it does
not beat buy-and-hold.

## Frozen design (all parameters fixed here, before any run)
- Assets: BTCUSDT, ETHUSDT, Binance daily closes.
- Data window: full Binance history (both list 2017-08-17) through 2026-12-01. Measurement window:
  2018-03-06 .. 2026-12-01 (first day a 200-day signal is computable). Buy-and-hold is measured over
  the SAME window.
- Signal (single, fixed): close(t) > SMA200(close) at day t close => risk-on next day; else flat (0%).
- Position sizing (fixed): pos(t+1) = min(1.0, TARGET_VOL / realized_vol(t)) when risk-on, else 0.
  realized_vol = stddev of last 20 daily log returns x sqrt(365). TARGET_VOL = 40% annualized.
  No leverage, no shorting. Signal at close of t is effective for day t+1 (no lookahead).
- Costs: 0.1% taker fee on the traded notional of every position change (same FEE as the bot).
- Portfolio: two independent sleeves, 50% of capital each; no cross-rebalancing.
  Benchmark: 50/50 buy-and-hold (daily rebalanced) over the same window, plus per-asset B&H.

## Hypothesis (single)
H: the vol-sized 200-day momentum portfolio has a max drawdown at least 40% lower than 50/50
buy-and-hold over the measurement window, while retaining at least half of buy-and-hold's CAGR.

## Pass criterion (frozen)
PASS requires BOTH on the combined portfolio:
1. strategy max drawdown <= 0.60 x buy-and-hold max drawdown;
2. strategy CAGR >= 0.50 x buy-and-hold CAGR.
Otherwise FAIL. Per-asset results are reported descriptively (no second hypotheses, no correction
needed since they are not tested).

## Metrics reported
CAGR, annualized vol, max drawdown, Sharpe (rf=0), time-in-market, number of position changes,
total fees paid. Honest negative reporting per the reviewer's instruction: if it does not beat
buy-and-hold, that is the answer, recorded as-is.

## Non-goals
No change to the bot, no genomes, no live-paper impact. Offline lab measurement under the dev
freeze. Real money remains NO (edge-file-closed-2026-12-02.md).
