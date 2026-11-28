"""Strategy genomes: a set of indicator tools with parameters plus risk rules.

Each tool votes +1 (long), -1 (short) or 0 on the last closed candle.
An entry needs: |total score| >= entry_min, at least `min_agree` tools voting
the same way, and the higher-timeframe trend confirming the direction.
Evolution adds/removes tools and perturbs parameters (see evolution.py).
"""

import random

from . import indicators as ind

TOOL_DEFAULTS = {
    "ema_trend": {"fast": 9, "slow": 21},
    "rsi": {"period": 14, "lo": 30.0, "hi": 70.0, "mode": "rev"},
    "macd": {"fast": 12, "slow": 26, "signal": 9},
    "bollinger": {"period": 20, "mult": 2.0},
    "stoch": {"k": 14, "d": 3},
    "adx": {"period": 14, "min": 20.0},
    "obv": {"period": 10},
    "roc": {"period": 10},
    "news": {"threshold": 2},
}

PARAM_BOUNDS = {
    "fast": (3, 60), "slow": (10, 200), "signal": (2, 30),
    "period": (3, 60), "lo": (10.0, 45.0), "hi": (55.0, 90.0),
    "mult": (1.0, 3.5), "k": (5, 30), "d": (2, 10),
    "min": (10.0, 40.0), "threshold": (1, 5),
}

TOOL_NAMES_AR = {
    "ema_trend": "اتجاه EMA", "rsi": "RSI", "macd": "MACD",
    "bollinger": "بولنجر", "stoch": "ستوكاستيك", "adx": "ADX",
    "obv": "حجم التداول OBV", "roc": "الزخم ROC", "news": "الأخبار",
}

MIN_AGREE = 3


TF_WEIGHT = {"5m": 1, "15m": 2, "1h": 3, "4h": 4, "1d": 4}


def _pick_tf(tfs):
    """User asked to favour larger timeframes: weight the draw accordingly."""
    if not tfs:
        return "15m"
    weights = [TF_WEIGHT.get(t, 2) for t in tfs]
    return random.choices(tfs, weights=weights, k=1)[0]


def random_genome(gen=0, rid=None, tfs=None):
    tools = {}
    for name, defaults in TOOL_DEFAULTS.items():
        if random.random() < 0.55:
            tools[name] = dict(defaults)
    if len(tools) < MIN_AGREE:
        for name in random.sample(list(TOOL_DEFAULTS), MIN_AGREE):
            tools.setdefault(name, dict(TOOL_DEFAULTS[name]))
    return {
        "id": rid or "g-%06x" % random.randrange(0xFFFFFF),
        "gen": gen,
        "source": "random",
        "tf": _pick_tf(tfs),
        "tools": tools,
        "entry_min": round(random.uniform(2.0, 4.0), 1),
        "stop_atr": round(random.uniform(1.0, 3.5), 2),
        "target_atr": round(random.uniform(1.5, 5.0), 2),
        "trail": random.random() < 0.5,
        "size_pct": round(random.uniform(0.05, 0.15), 3),
        "max_hold": random.choice([48, 96, 192, 384]),
    }


def seed_genomes(tfs=None):
    """Hand-built starters, including the daily EMA20/50 trend-follower that
    was the only style with moderate evidence in our earlier research."""
    seeds = []

    def g(tools, tf, **kw):
        d = random_genome(tfs=tfs)
        d["tools"] = tools
        d["tf"] = tf
        d.update(kw)
        d["source"] = "seed"
        return d

    pick = (tfs or ["15m"])
    tf_slow = "1d" if "1d" in pick else pick[-1]
    tf_mid = "1h" if "1h" in pick else pick[len(pick) // 2]
    tf_fast = pick[0]
    seeds.append(g({"ema_trend": {"fast": 20, "slow": 50},
                    "adx": {"period": 14, "min": 20.0},
                    "rsi": {"period": 14, "lo": 35.0, "hi": 65.0, "mode": "mom"},
                    "roc": {"period": 12}}, tf_slow,
                   entry_min=3.0, stop_atr=2.5, target_atr=5.0, trail=True,
                   size_pct=0.12, max_hold=384))
    seeds.append(g({"rsi": {"period": 14, "lo": 30.0, "hi": 70.0, "mode": "rev"},
                    "bollinger": {"period": 20, "mult": 2.0},
                    "stoch": {"k": 14, "d": 3}}, tf_mid,
                   entry_min=2.5, stop_atr=1.5, target_atr=2.0, trail=False,
                   size_pct=0.08, max_hold=96))
    seeds.append(g({"macd": {"fast": 12, "slow": 26, "signal": 9},
                    "ema_trend": {"fast": 9, "slow": 21},
                    "obv": {"period": 10},
                    "news": {"threshold": 2}}, tf_fast,
                   entry_min=3.0, stop_atr=2.0, target_atr=3.0, trail=True,
                   size_pct=0.10, max_hold=192))
    return seeds


def _last(series):
    return series[-1] if series and series[-1] is not None else None


def tool_vote(name, params, ctx):
    """Return +1 / 0 / -1 for the last closed candle. ctx carries price series."""
    closes, highs, lows, vols = ctx["c"], ctx["h"], ctx["l"], ctx["v"]
    if name == "ema_trend":
        f = _last(ind.ema(closes, int(params["fast"])))
        s = _last(ind.ema(closes, int(params["slow"])))
        if f is None or s is None:
            return 0
        return 1 if f > s else (-1 if f < s else 0)
    if name == "rsi":
        r = _last(ind.rsi(closes, int(params["period"])))
        if r is None:
            return 0
        if params.get("mode", "rev") == "rev":
            if r < params["lo"]:
                return 1
            if r > params["hi"]:
                return -1
        else:
            if r > params["hi"] - 15:
                return 1
            if r < params["lo"] + 15:
                return -1
        return 0
    if name == "macd":
        _, _, hist = ind.macd(closes, int(params["fast"]), int(params["slow"]),
                              int(params["signal"]))
        hv = [x for x in hist if x is not None]
        if len(hv) < 2:
            return 0
        scale = abs(closes[-1]) * 0.001 or 1e-9
        if hv[-1] > scale and hv[-1] > hv[-2]:
            return 1
        if hv[-1] < -scale and hv[-1] < hv[-2]:
            return -1
        return 0
    if name == "bollinger":
        mid, up, lo = ind.bollinger(closes, int(params["period"]), float(params["mult"]))
        if up[-1] is None:
            return 0
        if closes[-1] < lo[-1]:
            return 1
        if closes[-1] > up[-1]:
            return -1
        return 0
    if name == "stoch":
        k, d = ind.stoch(highs, lows, closes, int(params["k"]), int(params["d"]))
        if k[-1] is None or d[-1] is None:
            return 0
        if k[-1] < 20 and k[-1] > d[-1]:
            return 1
        if k[-1] > 80 and k[-1] < d[-1]:
            return -1
        return 0
    if name == "adx":
        a, p, m = ind.adx(highs, lows, closes, int(params["period"]))
        if a[-1] is None or p[-1] is None:
            return 0
        if a[-1] < params["min"]:
            return 0
        return 1 if p[-1] > m[-1] else -1
    if name == "obv":
        o = ind.obv(closes, vols)
        e = ind.ema(o, int(params["period"]))
        if e[-1] is None or e[-6] is None:
            return 0
        return 1 if e[-1] > e[-6] else (-1 if e[-1] < e[-6] else 0)
    if name == "roc":
        r = _last(ind.roc(closes, int(params["period"])))
        if r is None:
            return 0
        return 1 if r > 0.3 else (-1 if r < -0.3 else 0)
    if name == "news":
        s = ctx.get("news_score", 0)
        t = int(params.get("threshold", 2))
        return 1 if s >= t else (-1 if s <= -t else 0)
    return 0


def filter_trend(filter_candles):
    """Higher-timeframe trend: +1 up, -1 down, 0 unclear (EMA20 vs EMA50)."""
    closes = [c["c"] for c in filter_candles]
    if len(closes) < 55:
        return 0
    f = _last(ind.ema(closes, 20))
    s = _last(ind.ema(closes, 50))
    if f is None or s is None:
        return 0
    return 1 if f > s else -1


def signal(genome, candles, filter_candles, news_score=0):
    """Return (side, score, agreeing_tools) with side in {+1, -1, None}."""
    ctx = {"c": [c["c"] for c in candles], "h": [c["h"] for c in candles],
           "l": [c["l"] for c in candles], "v": [c["v"] for c in candles],
           "news_score": news_score}
    votes = {}
    for name, params in genome["tools"].items():
        try:
            votes[name] = tool_vote(name, params, ctx)
        except Exception:  # noqa: BLE001 - a broken tool votes neutral
            votes[name] = 0
    total = sum(votes.values())
    if total == 0:
        return None, 0, []
    side = 1 if total > 0 else -1
    agreeing = [n for n, v in votes.items() if v == side]
    if abs(total) < genome["entry_min"] or len(agreeing) < MIN_AGREE:
        return None, total, agreeing
    ft = filter_trend(filter_candles)
    if ft != 0 and ft != side:
        return None, total, agreeing
    return side, total, agreeing


def current_atr(candles, period=14):
    highs = [c["h"] for c in candles]
    lows = [c["l"] for c in candles]
    closes = [c["c"] for c in candles]
    a = ind.atr(highs, lows, closes, period)
    v = _last(a)
    return v if v else closes[-1] * 0.01


def mutate(genome, rid, tfs=None):
    child = {k: (dict(v) if isinstance(v, dict) else v) for k, v in genome.items()}
    child["tools"] = {k: dict(v) for k, v in genome["tools"].items()}
    child["id"] = rid
    child["gen"] = genome.get("gen", 0) + 1
    child["source"] = "mutation"
    changes = []
    if tfs and random.random() < 0.12 and genome.get("tf") in tfs:
        child["tf"] = _pick_tf(tfs)
        if child["tf"] != genome["tf"]:
            changes.append("tf->%s" % child["tf"])
    r = random.random()
    if r < 0.25 and len(child["tools"]) > MIN_AGREE:
        drop = random.choice(list(child["tools"]))
        del child["tools"][drop]
        changes.append("-%s" % drop)
    elif r < 0.45:
        add = random.choice([t for t in TOOL_DEFAULTS if t not in child["tools"]]
                            or list(TOOL_DEFAULTS))
        child["tools"][add] = dict(TOOL_DEFAULTS[add])
        changes.append("+%s" % add)
    else:
        name = random.choice(list(child["tools"]))
        params = child["tools"][name]
        key = random.choice(list(params))
        if key == "mode":
            params[key] = "mom" if params[key] == "rev" else "rev"
        else:
            lo, hi = PARAM_BOUNDS.get(key, (1, 100))
            val = params[key]
            span = (hi - lo) * 0.15
            nv = min(hi, max(lo, val + random.uniform(-span, span)))
            params[key] = int(round(nv)) if isinstance(val, int) else round(nv, 2)
        changes.append("%s.%s" % (name, key))
    for key, (lo, hi) in {"entry_min": (2.0, 4.5), "stop_atr": (1.0, 4.0),
                          "target_atr": (1.5, 6.0), "size_pct": (0.04, 0.18)}.items():
        if random.random() < 0.25:
            span = (hi - lo) * 0.15
            child[key] = round(min(hi, max(lo, child[key] + random.uniform(-span, span))), 3)
            changes.append(key)
    if random.random() < 0.15:
        child["trail"] = not child["trail"]
        changes.append("trail")
    if random.random() < 0.15:
        child["max_hold"] = random.choice([48, 96, 192, 384])
        changes.append("max_hold")
    child["changes"] = changes
    return child
