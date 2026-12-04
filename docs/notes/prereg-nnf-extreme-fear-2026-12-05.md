# Pre-registration: NN genome reading extreme fear as a contrarian buy (2026-12-05)

Owner request (05 Dec 2026, "نفذ" on the proposal): a neural-network genome that reads extreme fear (Fear & Greed <= 10) as a contrarian BUY instead of the current linear vote (which returns sell at the same reading).

Frozen before any forward run, per the standing standard (hypothesis + pass criterion committed before running).

## What changes
- `vote("fng", p, x)` gains an opt-in flag: when `p.contrarian` is true AND the raw index is <= `p.contrarian_at` (default 10), the vote is +1 (buy) instead of -1. Without the flag nothing changes; champions and every existing genome keep the linear reading.
- New genome family `nnf-<tf>-0` (crypto only, since F&G is crypto-only): same MLP shape and relative gate as the existing `nn-<tf>-k` family, seeded into the training (shadow) population only.
- Champions, the fallback champion, the guard, the main books and GO-LIVE metrics never see these genomes.

## Hypothesis
Extreme fear (index <= 10) in crypto marks capitulation rather than continuation: over the forward window, the contrarian reading produces a better per-trade result than the linear reading on the same symbol and timeframe.

## Pass criterion (frozen)
Over the forward window, judged only on closed shadow trades:
1. at least 30 closed forward trades for the `nnf` family in total, and
2. net P&L per trade > 0, and
3. the `nnf-<tf>-0` genome beats its paired `nn-<tf>-k` genome on the same timeframe in both net P&L and hit rate, and
4. the same promotion gates as every other genome (30 forward trades + the existing gates) still apply before anything can reach a champion.

## Fail
If after 30 closed trades the family is net negative, or fails (3), it retires with the normal pool rules and is not re-seeded. No parameter is retuned inside the same window; a retune is a new pre-registration.

## Freeze
This is lab/shadow work only (no champion, no main-book, no threshold change). The live strategy stays frozen until Dec 16; nothing here promotes without the gates above.
