# Momentum rule — PAPER RUN on real daily closes (started 2026-12-02)

Per the user's reviewer (Claude, next step after the v2 PASS): run the frozen rule paper-style on
actual daily closes, log every signal and paper fill, and continuously compare live execution against
what the backtest says. Purpose: verify signal timing and fills BEFORE anyone talks about any real
amount. Real money remains NO; any real amount would need the user's separate explicit approval, and
only after paper execution matches the backtest.

## Setup
- Runner: scripts/momentum-paper.mjs, executed once per closed Binance daily candle (00:00 UTC close)
  by the assistant's daily wake; state in docs/data/momentum-paper.json (versioned in git).
- Rule: exactly the frozen v1/v2 design — close > SMA200 => risk-on, position = min(1.0, 40% /
  20d realized vol), costs 0.12% per unit increase / 0.13% per decrease, fills at the close.
- No lookahead by construction: only candles with t+86400000 <= now are processed.
- Drift check every run: each processed day's signal, position and equity are recomputed from raw
  klines and must match the stored state exactly; any mismatch is flagged drift_ok=false and reported.
- Seed: state initialized by replaying the frozen rule over the last 250 closed candles (equity
  normalized to 1.0 at the first computable signal). Seed result 2026-12-01: both sleeves FLAT
  (price below SMA200 for BTC and ETH); portfolio equity 0.8595 over the seed window; drift_ok=true.

## Duration and checkpoints (set 2026-12-02)
- Run length: minimum 60 days (through 2026-01-31) AND at least 10 position changes, whichever is
  later. Both sleeves flat at seed means changes may be sparse early; the minimum window governs.
- Comparison checkpoints: weekly (Sundays). First full checkpoint: 2026-12-16 (~2 weeks of closes).
- Checkpoint content: drift_ok history, signal/fill log vs backtest recomputation, equity path
  divergence (paper vs re-simulated backtest over the same closes — should be zero by construction;
  any nonzero divergence is the finding this run exists to catch).

## Reviewer's readings kept on record (2026-12-02)
- This rule is RISK MANAGEMENT (cut the crash, give up some return), not an income source.
- The bootstrap's 100% figure reads "very likely": few independent market cycles.
- The 60/120/200 grid members are correlated signals; their joint pass is not three independent proofs.
- Paper execution must match the backtest before any real-money discussion; any real amount must be
  small and separately, explicitly approved by the user. (General information, not investment advice.)

## STATUS: STOPPED then RESTORED same day (2026-12-02 ~07:45 EET)

Restored per user instruction ("رجع اللي عملته ده"): the daily wake was recreated with the same schedule, trigger and prompt (new wake id), and daily processing continues from the existing state file (last_processed 2026-12-01). Original stop note kept below for the record.

### Earlier stop note (superseded)

User instruction (WhatsApp, relayed via main): close the new paper trades; the live bot's paper trades
are the better ones and all stay. So this paper run was dismantled after one processed close
(2026-12-01): the daily wake was deleted and no further signals will be logged. The script, state
file and this note stay in the repo as records; the v1/v2 backtest results are unaffected. The live
paper bot (all accounts, all open trades, e-tpcr1k4h0 monitoring) is untouched and keeps running.
