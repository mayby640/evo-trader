# Edge investigation — OFFICIALLY CLOSED (2026-12-02)

Final verdict, recorded per the user's reviewer (Claude) and the user's go-ahead, with no
retroactive reinterpretation: **no statistically proven edge**. The three positive sub-periods in
the older-period test alongside p=0.24 count as consistent noise, NOT partial success.

## Evidence chain (all pre-registered, all committed before running)
1. Immune-memory step 0: CLOSED — 0/70 pass after Benjamini-Hochberg
   (docs/notes/immune-memory-step0-2026-12-02.md).
2. Behavioral dedup: 87/187 unique genomes, 68 testable; recount 0/68 beat random after BH.
3. Pre-registered clean test #1 (8 untouched coins, SAME period as replay): FAIL
   (docs/notes/clean-test-results-2026-12-02.md).
4. Pre-registered older-period test #2 (8 untouched coins, 2018-08..2021-06, bear+sideways+bull,
   fully out-of-sample in time): FAIL per frozen criterion — pooled diff +0.70%/trade, p=0.2406;
   positive in 3/3 sub-periods; not worse than random in the bull period
   (docs/notes/older-period-test-results-2026-12-02.md).
5. Long/short exposure analysis: 74.8% of raw profit from shorts; both sides beat their
   exposure-matched random baselines on replay data — descriptive only, not proof.
6. Cost model limitation on record: no funding/borrow modeled; shorts are spot-style inverse P&L.

## What this means
- If a real edge exists, it is smaller than the available independent data can confirm
  (reviewer's estimate: ~5x more independent data would be needed; the useful crypto history was
  already consumed). An edge too small to confirm is not actionable for money decisions.
- **Real money: NO.** Recorded 2026-12-02. The bot remains paper-only, monitoring/learning only.
- Non-essential LLM loops stopped the same day to save quotas (self-study 6h loop and daily LLM
  self-audit: RESEARCH_LOOPS_OFF in bot/worker.js). News scoring, batch trade review, daily report
  and Telegram answers are unchanged so the monitored live-paper behavior stays exactly as before.
- e-tpcr1k4h0 live tracking continues as MONITORING only, under the rules in
  docs/notes/track-e-tpcr1k4h0-draft-2026-12-02.md (incl. the 50-trade futility stop and the
  locked 'inconclusive' outcome at 90 days with <100 trades).
- Reviewer's optional item (single pre-registered simple time-series momentum test on daily
  BTC/ETH, vol-sized, goal lower drawdown vs buy-and-hold): NOT started; pending the user's decision.
