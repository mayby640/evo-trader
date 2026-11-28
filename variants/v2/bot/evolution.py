"""Genetic selection over the genome population.

Every genome shadow-trades the same candles in its own virtual account.
Every EVOLVE_EVERY_RUNS runs the population is re-ranked: the top genomes
survive, children are bred from them (mutation adds/removes tools and shifts
parameters), and two random immigrants keep the search honest. Every event is
appended to the change log so the daily report can explain what happened.
"""

import random

from . import genome as gm

POP_SIZE = 12
SURVIVORS = 4
EVOLVE_EVERY_RUNS = 24


def init_population(tfs=None):
    pop = gm.seed_genomes(tfs)
    while len(pop) < POP_SIZE:
        pop.append(gm.random_genome(tfs=tfs))
    return pop


def fitness(shadow):
    """Score a shadow account: net P/L % minus a drawdown penalty.
    Genomes with too few trades score ~neutral so they are neither
    artificially promoted nor killed before they act."""
    trades = shadow.get("closed", [])
    if len(trades) < 3:
        return 0.0
    recent = trades[-40:]
    pnl = sum(t["pnl_pct"] for t in recent)
    wins = sum(1 for t in recent if t["pnl"] > 0)
    winrate = wins / len(recent)
    peak = 0.0
    dd = 0.0
    cum = 0.0
    for t in recent:
        cum += t["pnl_pct"]
        peak = max(peak, cum)
        dd = max(dd, peak - cum)
    return pnl - 0.5 * dd + winrate * 1.5


def evolve(population, shadows, change_log, now_iso, tfs=None):
    ranked = sorted(population,
                    key=lambda g: fitness(shadows.get(g["id"], {})),
                    reverse=True)
    survivors = ranked[:SURVIVORS]
    best = survivors[0]
    events = []
    new_pop = list(survivors)
    while len(new_pop) < POP_SIZE - 2:
        parent = random.choice(survivors)
        child = gm.mutate(parent, "g-%06x" % random.randrange(0xFFFFFF), tfs=tfs)
        new_pop.append(child)
        events.append("ولد %s من %s (%s)" % (
            child["id"], parent["id"], ",".join(child.get("changes", [])) or "نسخ"))
    for _ in range(2):
        immigrant = gm.random_genome(tfs=tfs)
        new_pop.append(immigrant)
        events.append("جديد عشوائي %s بأدوات: %s" % (
            immigrant["id"], ",".join(immigrant["tools"])))
    killed = [g["id"] for g in ranked[SURVIVORS:]]
    change_log.append({
        "ts": now_iso,
        "type": "evolution",
        "champion": best["id"],
        "champion_tools": sorted(best["tools"]),
        "killed": killed,
        "events": events,
    })
    for g in new_pop:
        shadows.setdefault(g["id"], {"balance": 1000.0, "positions": [], "closed": []})
    for g in killed:
        shadows.pop(g, None)
    return new_pop, best, events


def champions_per_tf(population, shadows, tfs):
    """Best genome per timeframe; a TF with no dedicated genome gets the
    overall best genome as its trader."""
    ranked = sorted(population,
                    key=lambda g: fitness(shadows.get(g["id"], {})),
                    reverse=True)
    out = {}
    for tf in tfs:
        for g in ranked:
            if g.get("tf") == tf:
                out[tf] = g["id"]
                break
        else:
            out[tf] = ranked[0]["id"] if ranked else None
    return out


def inject_llm_genomes(population, shadows, seeds, change_log, now_iso, tfs=None):
    """Add LLM-designed genomes after validating them against known tools/bounds."""
    added = []
    for seed in seeds[:3]:
        try:
            tools = {}
            for name, params in (seed.get("tools") or {}).items():
                if name not in gm.TOOL_DEFAULTS or not isinstance(params, dict):
                    continue
                clean = dict(gm.TOOL_DEFAULTS[name])
                for k, v in params.items():
                    if k in clean and isinstance(v, (int, float, str)):
                        clean[k] = v
                tools[name] = clean
            if len(tools) < gm.MIN_AGREE:
                continue
            g = gm.random_genome(tfs=tfs)
            g["tools"] = tools
            g["source"] = "llm"
            if isinstance(seed.get("tf"), str) and tfs and seed["tf"] in tfs:
                g["tf"] = seed["tf"]
            for key, (lo, hi) in {"entry_min": (2.0, 4.5), "stop_atr": (1.0, 4.0),
                                  "target_atr": (1.5, 6.0), "size_pct": (0.04, 0.18)}.items():
                if isinstance(seed.get(key), (int, float)):
                    g[key] = round(min(hi, max(lo, float(seed[key]))), 3)
            population.append(g)
            shadows[g["id"]] = {"balance": 1000.0, "positions": [], "closed": []}
            added.append(g["id"])
        except Exception:  # noqa: BLE001 - skip malformed seeds
            continue
    if added:
        change_log.append({"ts": now_iso, "type": "llm_inject", "added": added})
    while len(population) > POP_SIZE + 3:
        population.pop()
    return added
