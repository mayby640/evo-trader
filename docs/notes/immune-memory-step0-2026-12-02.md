# Immune-memory idea - step 0 feasibility + beats-random verification (2026-12-02)

Offline lab analysis only. No live/bot changes. Requested via WhatsApp brief (immune memory for the lab), verdict per the brief's own stop rule, plus the follow-up verification (BH correction + beats-random baselines).

## Data
- 187 genomes (102 crypto + 85 forex, active + retired) replayed through the bot's own engine, fills and cost gate. 29,533 trades total.
- Per-trade regime tag: trend ADX>=20 / range ADX<20 / hivol ATR>80th pct trailing 90d (adx/atr copied from bot/worker.js).

## (1) Regime-conditional performance (step 0)
- 70 genomes testable (>=2 regime cells with n>=10).
- 1 significant at p<0.05 (forex x1d-0, p=0.033) = chance level.
- **Benjamini-Hochberg at 0.05 across the 70 tests: 0 survive.** The single hit disappears.
- Verdict per the brief's stop rule: immune memory NOT justified.

## (2) Beats-random verification (net per strategy vs random entry, after cost)
Method: per genome, 50 random-entry sims x 3 modes (random/short/long), same engine/fills/cost gate/mult. z=(strat-baseline)/sd of 50 run-means, normal approx. Testable = n>=30 trades. Beat-random claim = above baseline in ALL 3 modes (p_min>=0.95). BH across testable genomes.

- Testable: 74 / 187 (113 untestable, n<30 - mostly retired fast-tf genomes).
- **Beat random after cost + BH: 1 / 74** - crypto 1h l-tp8kwg-2, RETIRED, n=64, +0.268%/trade. Zero active genomes.
- Significantly BELOW random after BH: 4 / 74 - all retired 1h genomes (crypto x1h-3/x1h-8/x1h-9, forex e-tp9i8k1h0).
- Overall avg net/trade across testable: +0.0045%. Active-only avg: +0.154%.

Per cell (strat avg vs random-entry baseline avg, %/trade):
| cell | testable | strat | baseline |
|---|---|---|---|
| crypto 5m | 5 | -0.199 | -0.203 |
| crypto 15m | 2 | -0.465 | -0.257 |
| crypto 1h | 17 | -0.317 | -0.245 |
| crypto 4h | 13 | +0.113 | -0.159 |
| crypto 1d | 16 | +0.442 | -0.224 |
| forex 1h | 4 | -0.026 | -0.022 |
| forex 4h | 4 | -0.004 | -0.022 |
| forex 1d | 13 | -0.059 | -0.162 |

Averages sit above baseline on crypto 4h/1d, but no individual active genome survives correction -> consistent with market exposure (beta) plus selection effects, not per-genome entry skill. Crypto 1d: 14/16 testable genomes have mean>0, yet none beats random after BH.

## Caveats
- z uses normal approximation over 50 runs.
- Pool is selected (genomes promoted by the live system), which inflates, not deflates, the apparent edge - making the null stronger.
- 113/187 untestable under the 30-trade rule; "not significant" != "no edge exists".
- Final judge remains 30 forward live trades.

## Raw artifacts
Lab dir /tmp/immune/ (ephemeral): step0-run.mjs, step0-analyze.mjs, step0-baseline.mjs, step0-report.json/md, base-{market}-{tf}/*.json (per-genome baseline stats), trades-{market}-{tf}/*.json.
