# Live tracking criterion for e-tpcr1k4h0 (MONITORING, not a decisive test)

Reframed 2026-12-02 per the user's reviewer: 100 trades / 90 days has weak statistical power even if a real edge exists. This is monitoring of a paper account, not a verdict machine.

Scope: crypto-4h genome e-tpcr1k4h0 (shadow/training account; the only genome that passed the naive q=0.1 test while active).

Window: all shadow trades closed AFTER 2026-12-02 00:00 UTC, until 100 new closed trades OR 90 days, whichever comes first.

PASS = both:
1. mean net%/trade of those trades > 0, AND
2. mean net%/trade > the live random-baseline account on crypto-4h over the same window (the bot already runs a random baseline account per timeframe).

FAIL = 100 or more new closed trades accumulate without both conditions holding.

INCONCLUSIVE (updated 2026-12-02, reviewer's final wording): if 90 days pass (first boundary 2026-03-02) with FEWER than 100 new closed trades, the verdict is 'inconclusive' and it NEVER converts to success or failure. Monitoring may continue descriptively, but the outcome is locked.

FUTILITY STOP (added 2026-12-02, reviewer's rule 4a): once 50 or more new closed trades exist, if the tracker's mean net%/trade trails the live random 4h baseline mean over the same window by MORE THAN 0.50 percentage points, stop monitoring; verdict 'futile - stopped'. Margin rationale: per-trade noise sigma ~2-3% makes the standard error of a 50-trade mean ~0.3-0.4pp, so -0.50pp is roughly 1.3-1.7 SE below baseline - unlikely on pure noise, early enough to save attention. Checked at each weekly review; one crossing is enough, no recrossing back.

Expectation on record (reviewer): expected to fail, since the edge did not transfer to new coins in the pre-registered tests. No intermediate peeks change the criterion; weekly numbers may be reported but the verdict waits for the window's end.
