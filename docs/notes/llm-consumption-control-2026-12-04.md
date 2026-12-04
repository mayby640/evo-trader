# LLM consumption control (2026-12-04)

Owner instruction (05:30 Cairo, via main): no proxies/VPN/IP rotation and no extra accounts to widen free-tier quota. Widen headroom by spending fewer calls instead. Paper only, no spend, no strategy change: this touches only how the LLM layer is called, never trading logic, thresholds or filters.

## What changed (commit a417262)
1. Deterministic pre-screen before any call (`llmPreScreen`): a candidate with the same symbol + timeframe + side already reviewed in the last 45 min is skipped as a duplicate; a candidate with zero agreeing tools and |score| < 1 is skipped as weak.
2. Batched review (`llmReviewBatch`, `parseLlmBatch`): up to 4 queued candidates per call (`LLMX.batchMax`). A malformed or missing entry for a candidate stays `null` = unfiltered, never an approve.
3. Context cache (`llmCtx`): fear&greed + per-symbol news mood + last headlines are built once and reused for 30 min (`LLMX.ctxTtlMs`).
4. Hard budgets + degradation: `LLMX.perHour` 8, `LLMX.perDay` 150 (unchanged), plus a fail-streak breaker (`LLMX.failStreakMax` 3): after three consecutive failed calls in an hour the filter stops calling for that hour. A failed call is logged as `unfiltered` and the paper trade proceeds unchanged, so an LLM outage can never block or open a trade.

## Measurement
- Dashboard fields (`/llm?market=`): `this_hour`, `today`, `approved`, `rejected`, `failed`, `unfiltered`, `failStreak`, `degradedHour`.
- Before (03:30Z): 1 call in the hour, 1 today, and that one call failed (no provider answered).
- After: measured on the first full live hour after deploy; candidates per call can reach 4, so the same 8 calls/hour cover up to 32 reviews.

## Provider status at deploy time (real /llmping calls)
- live: groq, zai.
- not usable: github (endpoint answers plain text, not the OpenAI JSON shape), mistral (402 payment required, no free tier without a card), workers-ai (account-level 5028, not quota), cohere (429 trial key), openrouter (all providers failed).
- gemini: key present but not verifiable by /llmping (the `only=` filter deletes GEMINI_API_KEY because gemini-pro shares it).
