# CLAUDE.md - project conventions for Claude (and any coding assistant)

## What this repo is
evo-trader: a paper-trading evolution lab. A Cloudflare Worker (`evo-cfbot`, source `bot/worker.js`) runs two paper accounts (crypto 1d/4h/1h, forex 4h/1h), an LLM review/assessor loop, genetic-style genome evolution, and GitHub Actions backtests. **Paper trading only - never real orders, never exchange keys.**

## Hard rules (owner's standing instructions)
1. Paper trading only. No real-money paths, no paid services, free tiers only.
2. Never commit keys, tokens or secrets. No keys in chat either.
3. **DEV FREEZE until 2026-12-16:** no changes to trading logic, thresholds, filters or prompts. Allowed: bug fixes and offline lab/tooling (scripts/, docs/, backtest battery). Trading, evolution, explorer and reviews keep running as-is.
4. Deploy only through `EVO_DIR=/tmp/evo sh scripts/deploy_local.sh` from repo root: it runs tests + the live gate + state-continuity check and auto-rolls back on failure. Never hand-edit the live Worker.
5. Numbers come from live reads only: https://evo-cfbot.mahmouudelsayd640.workers.dev/state?market=crypto|forex and /snapshots. Never invent performance figures.
6. Do not change risk/position limits, branch protection, or CODEOWNERS.
7. Champion-logic changes are proposed to the owner first, not shipped directly.

## Repo map
- `bot/worker.js` - the entire live bot (signals, reviews, assessor, evolution, lessons, state).
- `scripts/proof-battery.mjs` - pre-registered proof battery (6y backtest, 7 checks), runs weekly via `.github/workflows/proof-battery.yml`, publishes `docs/data/proof-battery.json`.
- `docs/notes/` - per-topic research notes (keep findings here, /tmp dies).
- Tests: run by `scripts/deploy_local.sh` (node test files under tests/).

## How to work here
- Small, literal patches. Run tests before proposing. Explain each change in one line: "changed X because Y".
- The live gate (`backtest-gate.yml`, every 6h) can flip genomes fail/weak; respect its verdicts in docs/data.

## Using Claude via GitHub (@claude workflow)
`.github/workflows/claude.yml` responds to `@claude` in issues/PRs. It is DORMANT until an `ANTHROPIC_API_KEY` repo secret is added (owner deferred the paid API route on 2026-12-02). Free route instead: the owner's claude.ai GitHub integration - open the repo there and ask directly.
