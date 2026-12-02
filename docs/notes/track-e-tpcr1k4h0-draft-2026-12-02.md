# Live tracking criterion for e-tpcr1k4h0 (DRAFT - frozen on نفذ)

Scope: crypto-4h genome e-tpcr1k4h0 (shadow/training account; the only genome that passed the naive q=0.1 test while active).

Window: all shadow trades closed AFTER 2026-12-02 00:00 UTC, until 100 new closed trades OR 90 days, whichever comes first.

PASS = both:
1. mean net%/trade of those trades > 0, AND
2. mean net%/trade > the live random-baseline account on crypto-4h over the same window (the bot already runs a random baseline account per timeframe).

FAIL = the window ends without both conditions. No intermediate peeks change the criterion; weekly numbers may be reported but the verdict waits for the window's end.
