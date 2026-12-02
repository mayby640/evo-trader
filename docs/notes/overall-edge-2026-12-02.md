# Overall edge report: do strategies beat random entry after cost? (2026-12-02)

Offline lab analysis only. No bot/code changes. Answers the 5-point spec (per-strategy edge vs random entry, block bootstrap, time stability, negative-vs-inconclusive classification, cost assumptions). Same replay data as immune-memory step 0: 187 genomes, 29,533 trades, bot's own engine/fills/cost gate.

## 1. Per-strategy net edge vs random entry (same stops/targets/commission)
Baseline: the genome's own exit logic (its stops/targets/hold) with the ENTRY SIGNAL randomized (50 sims, entry p=0.02), same fills and cost gate. Testable = n>=30 trades: 74 of 187 genomes (113 untestable).
- Naive significance (normal approx over 50 sims): **5 pass raw p<0.05; 3 survive BH q=0.10; 1 survives BH q=0.05.** The 3 at q=0.10: crypto-1h l-tp8kwg-2 (retired, +0.268%/trade), forex-1h x1h-5 (retired, -0.008%/trade), crypto-4h e-tpcr1k4h0 (ACTIVE, +0.151%/trade, n=788).
## 2. Block bootstrap over time blocks (the correlation-aware test)
Trades sorted by time, split into contiguous blocks (~15 trades/block, 5-25 blocks), 2000 resamples with replacement, mean pooled per resample; p = fraction of bootstrap means at or below the random-entry baseline mean.
- **3 pass raw p<0.05 (e-tpcr1k4h0 p=0.004, x1d-3 p=0.021, x1d-9 p=0.033); 0 survive BH at q=0.10 and q=0.05.** Under the test that respects trade clustering, no strategy beats random entry after cost and correction. The naive test overstates significance exactly as predicted.
## 3. Stability across time (positive in both data halves)
- **13 of 74 testable genomes positive in both halves.** crypto-1d: 11/16. crypto-4h: 2/13. All other cells: 0. The 1d stability is real but matched by random-entry exposure to the same bull market (baseline-relative tests above do not confirm per-genome skill).
## 4. Negative vs inconclusive (30-trades-per-cell rule)
- Regime cells (strategy x {trend, range, hivol}): 561 total. **145 (25.8%) have 30+ trades; 192 (34.2%) have 10+.** By the stated rule the REGIME-LEVEL question is closer to "inconclusive" than "negative": only a quarter of cells meet the bar.
- The OVERALL edge question (no regime split) is better powered: 74/187 genomes have 30+ trades, and there the answer is negative after correction (section 2). Both statements stand; they answer different questions.
## 5. Cost assumptions (exactly as the bot's engine applies them)
- Crypto: 0.1% taker fee per side (0.2% round trip), slippage 1bp on entry / 2bp on exit, bid/ask spread from market data (fallback +/-1bp).
- Forex: no commission; per-pair spread 0.8-1.8 pips (half-spread each side), slippage 0.2 pip in / 0.5 pip out, overnight swap per night per pair (triple on Wednesday).
- Cost gate (both markets): a trade must offer reward >= 4x its round-trip cost (COST_MULT=4, same constant as the backtest gate).

## Full per-strategy table (74 testable genomes)
| market | tf | genome | retired | n | net mean %/trade | random base % | p naive | p block-boot | boot CI95 | both halves + |
|---|---|---|---|---|---|---|---|---|---|---|
| crypto | 15m | l-tp8l1m-1 | yes | 229 | -0.4567 | -0.2631 | 0.86311 | 0.8035 | [-0.909, 0.014] | no |
| crypto | 15m | e-tp91ix15m1 | yes | 326 | -0.4725 | -0.25 | 0.94554 | 0.96 | [-0.722, -0.211] | no |
| crypto | 1d | e-tp91ix1d1 | no | 527 | 1.0489 | -0.1645 | 0.09257 | 0.0675 | [-0.469, 2.623] | yes |
| crypto | 1d | x1d-3 | no | 732 | 0.8915 | -0.239 | 0.05448 | 0.0205 | [-0.192, 1.94] | yes |
| crypto | 1d | x1d-4 | no | 504 | 0.8773 | -0.1421 | 0.13679 | 0.1575 | [-0.993, 2.789] | yes |
| crypto | 1d | g-ec2cff | no | 544 | 0.861 | -0.13 | 0.14839 | 0.13 | [-0.875, 2.635] | yes |
| crypto | 1d | x1d-0 | no | 534 | 0.8032 | -0.1645 | 0.1453 | 0.1325 | [-0.915, 2.507] | yes |
| crypto | 1d | x1d-8 | yes | 554 | 0.7445 | -0.1742 | 0.14635 | 0.17 | [-1.155, 2.621] | yes |
| crypto | 1d | e-tp91ix1d0 | no | 538 | 0.7417 | -0.17 | 0.16069 | 0.112 | [-0.71, 2.204] | yes |
| crypto | 1d | e-tp91ix1d2 | yes | 416 | 0.3001 | -0.2073 | 0.20978 | 0.1895 | [-0.778, 1.555] | yes |
| crypto | 1d | x1d-5 | yes | 651 | 0.2583 | -0.3942 | 0.14541 | 0.1485 | [-0.937, 1.391] | no |
| crypto | 1d | x1d-7 | yes | 1251 | 0.2046 | -0.1714 | 0.2144 | 0.0975 | [-0.326, 0.729] | no |
| crypto | 1d | e-tp9i8k1d1 | no | 1449 | 0.1585 | -0.1717 | 0.23953 | 0.07 | [-0.282, 0.558] | yes |
| crypto | 1d | x1d-1 | no | 1449 | 0.1585 | -0.1717 | 0.23953 | 0.07 | [-0.282, 0.558] | yes |
| crypto | 1d | e-tp9i8k1d0 | no | 785 | 0.0177 | -0.3238 | 0.26914 | 0.245 | [-0.839, 0.876] | yes |
| crypto | 1d | x1d-9 | yes | 2175 | 0.0082 | -0.3079 | 0.16049 | 0.033 | [-0.329, 0.304] | no |
| crypto | 1d | e-tpcr1k1d0 | no | 786 | -0.005 | -0.3254 | 0.2855 | 0.279 | [-0.983, 0.97] | no |
| crypto | 1d | g-e895d8 | no | 786 | -0.005 | -0.3254 | 0.2855 | 0.279 | [-0.983, 0.97] | no |
| crypto | 1h | l-tp8kwg-2 | yes | 64 | 0.268 | -0.2352 | 0 | 0.1945 | [-0.737, 1.382] | no |
| crypto | 1h | e-tp9i8k1h0 | yes | 31 | -0.1611 | -0.2372 | 0.04186 | 0.4135 | [-0.826, 0.699] | no |
| crypto | 1h | g-31849d | no | 169 | -0.293 | -0.2444 | 0.80474 | 0.593 | [-0.668, 0.098] | no |
| crypto | 1h | x1h-7 | yes | 158 | -0.3241 | -0.2389 | 0.98615 | 0.707 | [-0.626, 0.001] | no |
| crypto | 1h | g-3cfa0e | yes | 166 | -0.3292 | -0.238 | 0.9427 | 0.652 | [-0.733, 0.123] | no |
| crypto | 1h | e-tpcr1k1h0 | no | 165 | -0.3308 | -0.2379 | 0.94294 | 0.657 | [-0.759, 0.166] | no |
| crypto | 1h | x1h-2 | yes | 174 | -0.3504 | -0.2552 | 0.99255 | 0.728 | [-0.625, -0.036] | no |
| crypto | 1h | x1h-6 | yes | 187 | -0.355 | -0.2572 | 0.99753 | 0.764 | [-0.6, -0.105] | no |
| crypto | 1h | x1h-5 | yes | 176 | -0.3589 | -0.2314 | 0.99477 | 0.7285 | [-0.721, 0.049] | no |
| crypto | 1h | g-1a9ce4 | yes | 140 | -0.3669 | -0.2433 | 0.98465 | 0.6885 | [-0.83, 0.171] | no |
| crypto | 1h | x1h-0 | yes | 179 | -0.3677 | -0.2668 | 0.9977 | 0.729 | [-0.674, -0.099] | no |
| crypto | 1h | x1h-1 | no | 146 | -0.3706 | -0.2307 | 0.97794 | 0.6845 | [-0.901, 0.259] | no |
| crypto | 1h | e-tp91ix1h1 | yes | 193 | -0.4017 | -0.238 | 0.99769 | 0.769 | [-0.842, 0.042] | no |
| crypto | 1h | x1h-9 | yes | 146 | -0.4027 | -0.2692 | 0.99997 | 0.8755 | [-0.632, -0.179] | no |
| crypto | 1h | e-tp91ix1h2 | yes | 109 | -0.4101 | -0.2378 | 0.99996 | 0.8385 | [-0.706, -0.079] | no |
| crypto | 1h | x1h-8 | yes | 176 | -0.4166 | -0.2547 | 0.9999 | 0.8655 | [-0.681, -0.119] | no |
| crypto | 1h | x1h-3 | yes | 191 | -0.4233 | -0.2411 | 0.99998 | 0.877 | [-0.707, -0.112] | no |
| crypto | 4h | e-tp91ix4h0 | no | 458 | 0.5315 | -0.1641 | 0.07116 | 0.088 | [-0.498, 1.6] | yes |
| crypto | 4h | e-tp9i8k4h0 | no | 534 | 0.3151 | -0.199 | 0.05166 | 0.188 | [-0.784, 1.599] | no |
| crypto | 4h | x4h-2 | no | 534 | 0.3151 | -0.199 | 0.05166 | 0.188 | [-0.784, 1.599] | no |
| crypto | 4h | x4h-5 | yes | 448 | 0.2593 | -0.13 | 0.19761 | 0.25 | [-0.861, 1.412] | no |
| crypto | 4h | e-tpcr1k4h0 | no | 788 | 0.1508 | -0.213 | 0.00312 | 0.004 | [-0.142, 0.49] | yes |
| crypto | 4h | x4h-1 | no | 443 | 0.1168 | -0.1454 | 0.27936 | 0.3015 | [-0.851, 1.08] | no |
| crypto | 4h | x4h-6 | yes | 608 | 0.1062 | -0.1689 | 0.16267 | 0.2955 | [-0.844, 1.18] | no |
| crypto | 4h | e-tp9i8k4h1 | no | 800 | -0.0346 | -0.1202 | 0.36786 | 0.4125 | [-0.727, 0.674] | no |
| crypto | 4h | x4h-4 | yes | 671 | -0.0351 | -0.1686 | 0.34788 | 0.3755 | [-0.785, 0.783] | no |
| crypto | 4h | g-015e5d | no | 1147 | -0.0378 | -0.1617 | 0.2555 | 0.3275 | [-0.547, 0.548] | no |
| crypto | 4h | e-tp91ix4h2 | no | 776 | -0.0408 | -0.1475 | 0.35391 | 0.3825 | [-0.726, 0.693] | no |
| crypto | 4h | x4h-8 | yes | 1059 | -0.047 | -0.1262 | 0.35887 | 0.378 | [-0.447, 0.453] | no |
| crypto | 4h | x4h-0 | no | 826 | -0.1303 | -0.1202 | 0.51588 | 0.517 | [-0.683, 0.47] | no |
| crypto | 5m | x5m-6 | yes | 56 | -0.1156 | -0.2417 | 0.26387 | 0.337 | [-0.681, 0.385] | no |
| crypto | 5m | g-14d5f7 | yes | 37 | -0.1652 | -0.1707 | 0.49126 | 0.505 | [-0.253, -0.03] | no |
| crypto | 5m | g-ca00bc | yes | 37 | -0.1652 | -0.1707 | 0.49126 | 0.505 | [-0.253, -0.03] | no |
| crypto | 5m | e-tp9i8k5m2 | yes | 44 | -0.2521 | -0.2177 | 0.5368 | 0.541 | [-0.994, 0.508] | no |
| crypto | 5m | e-tpcr1k5m0 | no | 190 | -0.298 | -0.2167 | 0.76271 | 0.7405 | [-0.537, -0.032] | no |
| forex | 1d | x1d-3 | no | 48 | 0.2102 | -0.1738 | 0.10743 | 0.2285 | [-0.696, 1.049] | no |
| forex | 1d | x1d-7 | yes | 69 | 0.0996 | -0.2425 | 0.11939 | 0.1685 | [-0.465, 0.8] | no |
| forex | 1d | x1d-2 | yes | 109 | 0.0293 | -0.1194 | 0.22701 | 0.242 | [-0.402, 0.469] | no |
| forex | 1d | e-tpcr1k1d0 | no | 299 | -0.0252 | -0.0515 | 0.35987 | 0.329 | [-0.124, 0.081] | no |
| forex | 1d | g-d1ab05 | no | 299 | -0.0252 | -0.0515 | 0.35987 | 0.329 | [-0.124, 0.081] | no |
| forex | 1d | g-938310 | no | 78 | -0.0372 | -0.1993 | 0.26929 | 0.3035 | [-0.459, 0.521] | no |
| forex | 1d | e-tp9i8k1d1 | yes | 79 | -0.0482 | -0.1931 | 0.28164 | 0.3045 | [-0.536, 0.555] | no |
| forex | 1d | e-tp9i8k1d2 | yes | 79 | -0.0482 | -0.1931 | 0.28164 | 0.3045 | [-0.536, 0.555] | no |
| forex | 1d | x1d-6 | yes | 185 | -0.1 | -0.0887 | 0.5414 | 0.5705 | [-0.22, 0.048] | no |
| forex | 1d | e-tp91ix1d1 | no | 75 | -0.169 | -0.2007 | 0.45689 | 0.4895 | [-0.645, 0.407] | no |
| forex | 1d | g-46b8c6 | no | 109 | -0.1809 | -0.1845 | 0.49215 | 0.4655 | [-0.463, 0.064] | no |
| forex | 1d | x1d-8 | yes | 79 | -0.1896 | -0.2148 | 0.46019 | 0.459 | [-0.496, 0.215] | no |
| forex | 1d | x1d-0 | yes | 91 | -0.2802 | -0.1931 | 0.63586 | 0.6965 | [-0.583, -0.007] | no |
| forex | 1h | g-51ad6c | no | 58 | 0.0081 | -0.0217 | 0.01364 | 0.1635 | [-0.048, 0.067] | no |
| forex | 1h | x1h-5 | yes | 60 | -0.0081 | -0.0239 | 0.00239 | 0.2615 | [-0.055, 0.038] | no |
| forex | 1h | x1h-0 | yes | 59 | -0.0281 | -0.021 | 0.70053 | 0.614 | [-0.079, 0.044] | no |
| forex | 1h | e-tp9i8k1h0 | yes | 46 | -0.075 | -0.0218 | 1 | 0.9905 | [-0.12, -0.025] | no |
| forex | 4h | x4h-1 | no | 151 | 0.0128 | -0.0143 | 0.21406 | 0.2415 | [-0.064, 0.082] | no |
| forex | 4h | x4h-5 | no | 151 | 0.0103 | -0.0165 | 0.24032 | 0.176 | [-0.047, 0.062] | no |
| forex | 4h | x4h-9 | yes | 215 | -0.0159 | -0.0283 | 0.2965 | 0.2915 | [-0.06, 0.028] | no |
| forex | 4h | g-18e8f1 | no | 216 | -0.0227 | -0.0289 | 0.39681 | 0.4085 | [-0.07, 0.023] | no |

## Correction + provenance addendum (2026-12-02 07:0x, user review)
- Interpretation corrected: crypto 1d/4h reads "inconclusive with a positive point estimate", NOT negative - the random baseline in every 1d cell is itself negative (-0.13 to -0.39%/trade) while the 1d genomes are positive (+0.2 to +1.05%). Forex and crypto 5m/1h remain clearly negative (at or below random).
- Duplicates confirmed in the table itself: e-tp9i8k1d1=x1d-1, g-e895d8=e-tpcr1k1d0, e-tp9i8k4h0=x4h-2 (identical n and mean). True independence < 187; hash-merge recount prepared (dedup.mjs).
- Executor answer (were genomes evolved on the replay period?): MIXED, mostly out-of-sample.
  - All parameter evolution (mutation/cull/champion selection, explorer and LLM-study trials) is live-paper driven, repo created 2026-11-28, v3 seed state started 2026-11-28T03:36Z. The replay window for crypto-1d is 2000 daily candles starting 2021-06-11: live evolution touches only the last ~4 days (~0.2% of the window). For these genomes the replay is out-of-sample.
  - EXCEPTION (in-sample): the 12 genomes restored on 2026-12-01 via the backtest gate on the SAME historical candles (60/40 dev/holdout), stamped holdout-contaminated in docs/data/restore.json: crypto x1h-1, g-e895d8, x1d-0, x1d-1, e-tp91ix1d0, e-tp9i8k1d0, e-tp9i8k1d1, g-015e5d, x4h-0, e-tp91ix4h2, e-tp9i8k4h1; forex x4h-5. Their replay numbers are in-sample. Note: 4 of the top-7 crypto-1d performers are on this list, which weakens the 1d positive point estimate.
  - The best active candidate e-tpcr1k4h0 is NOT a restore; its replay is out-of-sample. Top-1d e-tp91ix1d1 is also not a restore.
  - Minor: the 8 confirmed-dead retire pins also used the same backtest (pool-composition effect).
