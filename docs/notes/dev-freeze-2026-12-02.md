# Development freeze — 2026-12-02 to 2026-12-16 (approved plan)

Approved by the user 2026-12-02 01:48 EET (WhatsApp, "كدة افضل" replying to the full plan).
Context: the Claude critique (two parts, 2026-12-02 ~01:35 EET) and our deep second-pass analysis.

## Rule

No changes to trading logic, thresholds, filters, genomes code paths, or LLM prompts until
2026-12-16, except:

1. **Bug fixes** — a fault observed in production behavior (errors, stalls, wrong numbers) may be
   fixed, with the fix and reason reported.
2. **Lab/tooling work** — the backtest battery expansion (below) and docs/notes; offline, never
   touching live trading paths.
3. The lesson-weighting change (f6336fd) — applied as the first-and-last logic change before the
   freeze started.

Trading, evolution training, the exploration pool, reviews and the assessor all KEEP RUNNING under
the frozen rules. The freeze is on development, not on operation; the point is a clean measurement
window (changing the ruler mid-measurement is what corrupts evidence).

## Exit criteria (milestone-based, not calendar)

Review checkpoint 2026-12-16. Extend automatically until at least one lab-track genome reaches 30
forward trades or the user decides otherwise. Known velocity reality (2026-12-02): crypto champions
~2 entries/4 days (best champion reaches ~18/30 by Dec 16), forex champions 0 entries ever — no
current champion reaches 30 trades during the freeze; the evidence comes from the lab track by
design.

## The other two plan parts

1. **Lesson fix** — shipped in f6336fd: lesson influence = sample factor (n/30) x age factor
   (half-life 7d), tiers راسخ/مبدئي/ضعيف shown to the LLMs, visibility floor 0.25, contradiction
   retires a lesson as superseded (never deleted; a solid lesson needs a 30+ trade review to be
   superseded), hard citation rule for xr- hypotheses (established lesson, two weaker ones, or a
   30+-trade review behind them).
2. **Harsher proof battery** (scripts/proof-battery.mjs + weekly workflow proof-battery.yml): full available history (5+ years)
   where available, rolling/expanding evaluation slices, 4x cost stress, bull/bear/sideways regime
   splits, pre-registered pass criteria. Offline lab work; runs on GitHub Actions with public
   Binance data; does not touch the live worker.

## Real money

Untouched and still out of scope: no real funds before GO-LIVE criteria are met, a staged plan is
approved, and the user confirms the legal/platform situation in Egypt.
