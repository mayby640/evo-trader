# Clean test RESULTS (pre-registered in prereg-clean-test-2026-12-02.md) + hash-merge recount + buy-and-hold

All offline lab work on the frozen protocol. No bot/code changes. User go-ahead "كمل معاه" 2026-12-02 07:06 EET.

## 1. Duplicate merge + independence recount
- Parameter-hash merge: 185 unique of 187 (2 dup pairs, both untestable 15m).
- BEHAVIORAL merge (identical trade lists on replay data): 87 unique of 187; 68 testable (n>=30). Param-different genomes behave identically offline because entry_min is quantized by integer tool-agreement counts and the news tool is inert offline (no news feed in replay). User-spotted pairs confirmed: e-tp9i8k1d1=x1d-1, g-e895d8=e-tpcr1k1d0, e-tp9i8k4h0=x4h-2 (plus larger zero-trade groups).
- Recount on the 68 unique testable: block-bootstrap raw p<0.05: 3; after BH q=0.10: **0**; q=0.05: 0. Naive: raw 5, BH q=0.10: 3. Both-halves positive: 12/68. Conclusion unchanged.

## 2. Buy-and-hold vs genomes (replay window, original 8 coins)
Method: equal 1-unit allocation per trade, additive equity by exit time; trade-based Sharpe annualized by trades/year; time-in-market = union of open intervals / window. B&H = equal-weight of the 8 coins, marked per tf.
- **B&H 1d window (2021-08-10 to 2026-12-01, 5.3y): total -13.3%, Sharpe -0.03.** B&H 4h window (2024-03-17 to 2026-12-02, 2.7y): total -30.9%, Sharpe -0.13.
- The market did NOT go up: the earlier "positive = bull-market beta" reading is dead. The genomes' positive sums exist against a flat-to-down equal-weight market. (Caveat: additive trade-unit sums are not a wallet simulation; B&H DD/sum units differ.)
- 1d (14 genomes): all but 2 positive sums; best x1d-3 (+652.6 units, Sharpe 0.93), e-tp91ix1d1 (+552.8, 0.79), g-ec2cff (+468.4, 0.63). Time-in-market 68-98%.
- 4h (12 genomes): 6 positive. Best e-tp91ix4h0 (+243.4, Sharpe 0.68). **e-tpcr1k4h0: +118.8 units, Sharpe 0.57, smallest drawdown (-118.8 units), time-in-market only 48%** - positive return with half the exposure, the cleanest risk profile of the set.

## 3. Pre-registered clean test on UNTOUCHED data (other coins: LTC, DOT, AVAX, TRX, NEAR, ATOM, FIL, UNI; same window/depths)
Frozen protocol + genome snapshot committed BEFORE running (commit 3b9c6a6).
- All 26 frozen genomes testable on the new data (n>=30).
- **VERDICT PER THE FROZEN CRITERION: FAIL.** Raw p_boot<0.05: 1 (x1d-5, retired, p=0.042). Survivors after BH q=0.10: **0** (best p 0.042 vs first-threshold 0.0038).
- Median (strategy - baseline): +0.248%/trade overall (criterion leg 2 met), 20/26 positive diffs. By tf: 1d median diff +0.692 (mean strat +0.671 vs base -0.035), 4h median diff +0.014 (mean strat -0.140 vs base -0.086).
- Read: no individual genome beats random entry after correction on untouched coins. The 1d family as a group sits clearly above its random baseline (positive point estimate, uncorrected), 4h does not. Goalposts were frozen and are not moved.
- 4h on new coins is worse than on the home coins (mean -0.140 vs +0.113): the 4h replay edge did not transfer.

## 4. Live tracking of e-tpcr1k4h0 (criterion doc: track-e-tpcr1k4h0-draft-2026-12-02.md)
Start snapshot 2026-12-02T05:09:45Z: shadow account 0 closed trades (clean window start), balance 1000. Live random baseline 4h: 2 trades, mean -3.529%. Weekly check scheduled; verdict waits for 100 trades or 90 days per the criterion.
