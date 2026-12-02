# Momentum test #3 — RESULTS (2026-12-02)

Protocol: docs/notes/prereg-momentum-btc-eth-2026-12-02.md (committed 905c473 BEFORE running).
Data: Binance daily closes BTCUSDT + ETHUSDT, 2017-08-17 .. 2026-12-01 (3394 candles each).
Measurement window 2018-03-06 .. 2026-12-01 (~8.7 years), same window for strategy and buy-and-hold.
Design exactly as frozen: close > SMA200 => risk-on next day; position = min(1, 40%/realized-vol-20d);
0.1% fee per position change; two independent 50% sleeves.

## VERDICT: PASS (both frozen criteria met on the 50/50 portfolio)

| metric | momentum | buy-and-hold |
|---|---|---|
| CAGR | +25.2% | +17.6% |
| annualized vol | 29% | 66% |
| max drawdown | 38.5% | 79.1% |
| Sharpe (rf=0) | 0.93 | 0.58 |
| time in market | ~52% | 100% |

- Criterion 1: maxDD 38.5% <= 47.5% (0.60 x 79.1%) — PASS (drawdown roughly halved)
- Criterion 2: CAGR 25.2% >= 8.8% (0.50 x 17.6%) — PASS (full return retained and then some)

Per-asset (descriptive, no separate hypotheses): BTC momentum maxDD 43.9% vs B&H 76.6%, CAGR 23.9%
vs 21.7%, 1238 position changes, 7.6% total fees. ETH momentum maxDD 36.8% vs B&H 89.8%, CAGR 25.3%
vs 8.5%, 1514 changes, 6.9% fees.

## Honest caveats (recorded, per the reviewer's "treat the possibility it does not win")
- One historical path, no significance test: this describes what the documented rule WOULD have done
  on 2018-2026 BTC/ETH, nothing more. Parameters (200d SMA, 40% vol target, 20d vol window) are
  literature-standard, frozen pre-run, but still one choice among neighbors never tested here.
- The strategy sat in cash ~48% of the time; in strong uninterrupted bull years it will lag B&H.
- Fees modeled at taker 0.1%; no slippage on daily closes; spot only, no funding (long-only, so
  funding does not apply).
- This PASS does NOT reopen the edge file (edge-file-closed-2026-12-02.md): a documented
  risk-management rule reducing drawdown on an asset someone already holds is a different claim
  from the bot having a discoverable alpha edge. Real money remains NO pending a separate,
  explicit user decision — this test was analysis only.
