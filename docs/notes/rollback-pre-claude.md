# Rollback point: pre-Claude direct write (2026-12-02)

Frozen state of `main` before Claude was granted direct write to main.

- Branch: `backup/pre-claude-2026-12-02`
- Tag: `backup-pre-claude-2026-12-02`
- HEAD commit: `9ba2106f9e51b4647a1472f844947cd8e24f0276` (docs: CLAUDE.md)

## Restore (owner says "رولباك / rollback" and names this point)

```bash
git fetch origin
git push --force origin backup/pre-claude-2026-12-02:main
```

This force-resets main to the frozen commit. Claude's branches/PRs stay available for inspection and can be deleted after review.

## Notes
- The LIVE bot never changes from repo pushes by itself: deploys are manual only, via `EVO_DIR=/tmp/evo sh scripts/deploy_local.sh` (tests + gate + state-continuity, auto-rollback). A rollback of main therefore never touches the running worker until someone deploys.
- Owner's standing rules still apply to any deploy: paper trading only, and no strategy/threshold/prompt changes without his explicit "نفذ" (freeze to 2026-12-16).
