# Older-period test #2 — RESULTS (2026-12-02)

Protocol: docs/notes/prereg-older-period-2026-12-02.md (committed cbe6667 BEFORE running).
Runner: prereg2-run.mjs (same engine, cost model, baseline procedure as replay/test #1).
Data: 8 untouched coins (NEO, QTUM, XLM, EOS, IOTA, ONT, ICX, VET), 1045 continuous daily candles
each, 2018-08-01 .. 2021-06-10, zero gaps. No overlap with the replay period (starts 2021-06-11).

## VERDICT: FAIL per the frozen criterion

Criterion needs ALL three; criterion 1 was not met.

| check | required | observed | met? |
|---|---|---|---|
| 1. pooled block bootstrap p < 0.05 | p<0.05 | p = 0.2406 | NO |
| 2. pooled mean diff positive in >= 2 of 3 sub-periods | >= 2 | 3 of 3 | yes |
| 3. not worse than random in bull (S3) | p_neg >= 0.05 | p_neg = 0.3624 | yes |

## Numbers
- 5,991 trades pooled across 14 frozen merged 1d genomes x 8 coins; 33 calendar months contain
  trades (Aug-2018 empty due to the 60-candle warmup; Jun-2021 partial month has no closed trades).
  Bootstrap: 35 monthly block draws per replicate, B=10000, seed 12345, exactly as registered
  (the registered scheme applied to the 33 months containing trades).
- Pooled mean diff vs exposure-matched random-entry baseline: +0.6996% per trade. p = 0.2406.
- S1 bear (2018-08..2019-06): n=1556, mean diff +1.2209
- S2 sideways (2019-07..2020-10): n=2830, mean diff +0.4803
- S3 bull (2020-11..2021-06): n=1350, mean diff +1.2076 (p_neg = 0.3624: not significantly negative)
- Per-genome means vs baselines (n, mean, base): all 14 genomes positive mean; 12 of 14 above their
  random baseline; x1d-9 (-0.024 vs -0.416) and x1d-7 (+0.042 vs -0.538) above baseline too.
  Strongest: x1d-4 +2.098 (base +0.975), e-tp91ix1d0 +1.551 (base +0.747), x1d-0 +1.337 (base +0.770).

## Reading (descriptive only, no new claims)
The point estimate is positive in every sub-period and the family beats its exposure-matched random
baseline by ~0.7%/trade on this older period, but the month-to-month variance is large enough that
the pooled test is far from significance (p=0.24). Under the frozen criterion this is a FAIL, same
as test #1 — the family has NOT demonstrated a statistically significant edge out of sample. The
consistent positive sign across bear/sideways/bull is weaker than evidence: it does not rescue the
verdict, and per protocol it changes nothing by itself.

Known limitations (unchanged from replay): no funding/borrow in the cost model; the 12 restored
genomes are holdout-contaminated on the REPLAY period (this older period predates all evolution, so
it is fully out-of-sample in time for every genome, restored or not).
