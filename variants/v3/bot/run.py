"""Entry point: python -m bot.run --market crypto|forex [--mode run|daily|report]

run   : fetch live data for every timeframe, update paper positions, trade
        signals, maybe evolve. Each timeframe has its own virtual $1000
        account and its own champion strategy.
daily : LLM self-review + Arabic daily report (also runs a `run` pass first).
report: regenerate today's report from state without trading.
"""

import argparse
import datetime
import json
import os

from . import costs, data, engine, evolution, genome as gm, health, llm, news, report as rep

STATE_DIR = "state"
REPORTS_DIR = "reports"
MAX_POSITIONS = 4
STATE_VERSION = 2


def _now():
    return datetime.datetime.now(datetime.timezone.utc)


def _iso(dt):
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def state_path(market):
    return os.path.join(STATE_DIR, market, "state.json")


def _fresh_account():
    return {"balance": 1000.0, "positions": [], "closed": []}


def load_state(market):
    path = state_path(market)
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8") as f:
            state = json.load(f)
        if state.get("version") == STATE_VERSION:
            return state
    tfs = data.MARKET_CONF[market]["tfs"]
    pop = evolution.init_population(tfs)
    shadows = {g["id"]: _fresh_account() for g in pop}
    return {
        "version": STATE_VERSION,
        "market": market,
        "started": _iso(_now()),
        "accounts": {tf: _fresh_account() for tf in tfs},
        "population": pop,
        "champions": evolution.champions_per_tf(pop, shadows, tfs),
        "shadows": shadows,
        "change_log": [],
        "learning_log": [],
        "meta": {"runs": 0, "last_candle": {}, "runs_since_evolve": 0},
    }


def save_state(market, state):
    os.makedirs(os.path.dirname(state_path(market)), exist_ok=True)
    tmp = state_path(market) + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(state, f, ensure_ascii=False)
    os.replace(tmp, state_path(market))


def _fetch_all(market, symbols, tfs):
    """Return (candles[tf][symbol], quotes, failed)."""
    candles = {tf: {} for tf in tfs}
    quotes, failed = {}, []
    for sym in symbols:
        for tf in tfs:
            try:
                kl = data.klines(market, sym, tf)
                if len(kl) >= 60:
                    candles[tf][sym] = kl
                else:
                    failed.append("%s/%s" % (sym, tf))
            except Exception:  # noqa: BLE001 - skip, keep the run alive
                failed.append("%s/%s" % (sym, tf))
        q = data.live_quote(market, sym)
        if q:
            quotes[sym] = q
    return candles, quotes, failed


def _filter_candles(tf, sym, candles, tfs):
    """Higher-timeframe candles for the trend filter; falls back to the TF's
    own candles when its filter TF is outside the traded set."""
    ftf = data.FILTER_TF.get(tf, "self")
    if ftf != "self" and ftf in candles and sym in candles[ftf]:
        return candles[ftf][sym]
    return candles[tf][sym]


def _confidence(score, entry_min):
    """0-99 confidence from the signal strength relative to the entry threshold."""
    try:
        ratio = abs(float(score)) / max(float(entry_min), 1e-9)
    except Exception:  # noqa: BLE001
        return 0
    return int(max(0, min(99, round(ratio * 60))))


def _decision(state, rec):
    """Append-only per-trade reasoning log (kept as training data)."""
    log = state.setdefault("decisions", [])
    log.append(rec)
    state["decisions"] = log[-500:]


def _trade_pass(market, state, allow_entries=True):
    conf = data.MARKET_CONF[market]
    tfs = conf["tfs"]
    symbols = data.CRYPTO_SYMBOLS if market == "crypto" else data.FOREX_SYMBOLS
    candles, quotes, failed = _fetch_all(market, symbols, tfs)
    open_market = costs.market_open(market)
    headlines = news.fetch_headlines(market)
    asset_scores = news.score_headlines(headlines)
    now_iso = _iso(_now())

    opened_now, closed_now = [], []
    genomes_by_id = {g["id"]: g for g in state["population"]}

    for tf in tfs:
        account = state["accounts"][tf]
        champ_id = state["champions"].get(tf)
        champ = genomes_by_id.get(champ_id)
        actors = []
        if champ:
            actors.append((champ, account, True))
        for g in state["population"]:
            # every genome shadow-trades its own timeframe, the champion too:
            # fitness is read from the shadow account, so a champion whose
            # shadow stopped updating kept a frozen score forever
            if g.get("tf") == tf:
                actors.append((g, state["shadows"].setdefault(
                    g["id"], _fresh_account()), False))

        for g, acct, is_champ in actors:
            # the champion also shadow-trades for fitness; its decisions are
            # already logged by the champion run, so the mirror stays quiet
            quiet = (g["id"] == champ_id and not is_champ)
            closed = engine.update_positions(acct, candles[tf], quotes, now_iso,
                                             market)
            for t in ([] if quiet else closed):
                _decision(state, {
                    "ts": now_iso, "kind": "exit", "market": market, "tf": tf,
                    "symbol": t["symbol"], "side": t["side"],
                    "role": "champion" if is_champ else "shadow",
                    "genome": g["id"], "gen": g.get("gen"),
                    "reason": t.get("reason"), "pnl": t.get("pnl"),
                    "fees": t.get("fees"), "swap": t.get("swap"),
                    "qty_usd": t.get("qty_usd"),
                    "entry": t.get("entry"), "exit": t.get("exit"),
                    "why": ("خروج بسبب %s — الصافي %.2f$ (عمولة %.2f$%s)"
                            % ({"stop": "وقف الخسارة", "stop-live": "وقف (سعر حي)",
                                "target": "الهدف", "target-live": "الهدف (سعر حي)",
                                "timeout": "انتهاء المدة", "manual": "إغلاق يدوي",
                                "trail": "تريلينج ستوب"}.get(t.get("reason"), t.get("reason")),
                               t.get("pnl") or 0, t.get("fees") or 0,
                               (" + سواب %.2f$" % abs(t["swap"])) if t.get("swap") else "")),
                })
            if is_champ:
                closed_now.extend((tf, t) for t in closed)
            for sym, kl in candles[tf].items():
                # key by genome + timeframe + role: a genome that is champion
                # on two timeframes, or champion and shadow at once, used to
                # share one key and fire "new candle" on every run
                key = "%s:%s:%s:%s" % (g["id"], tf, sym,
                                       "c" if is_champ else "s")
                lc = state["meta"]["last_candle"]
                if key not in lc:
                    # state written before the key carried tf+role: inherit the
                    # old "genome:symbol" value so the first run after the
                    # upgrade does not treat every candle as new (mass entries)
                    legacy = lc.get("%s:%s" % (g["id"], sym))
                    if legacy is not None:
                        lc[key] = legacy
                new_candle = state["meta"]["last_candle"].get(key) != kl[-1]["t"]
                if new_candle:
                    state["meta"]["last_candle"][key] = kl[-1]["t"]
                elif not is_champ:
                    # shadows only act on a fresh candle; the champion keeps
                    # refreshing its read so the dashboard reasons stay current
                    continue
                score_news = news.symbol_news_score(sym, asset_scores)
                side, score, agreeing = gm.signal(
                    g, kl, _filter_candles(tf, sym, candles, tfs), score_news)
                if is_champ:
                    # snapshot of this pass's read on every symbol, for the dashboard
                    snap = {
                        "ts": now_iso, "side": side, "score": round(score, 2),
                        "confidence": _confidence(score, g["entry_min"]),
                        "agreeing": agreeing, "price": kl[-1]["c"],
                    }
                # why this symbol did or did not get an entry this pass
                reason = None
                if engine.has_position(acct, sym):
                    reason = "فيه صفقة مفتوحة على الرمز ده بالفعل"
                elif not allow_entries or acct.get("paused"):
                    reason = "الإطار متوقف"
                elif not open_market:
                    # the real market is closed: no fills on stale prices
                    reason = "السوق مقفول — مفيش تنفيذ على سعر قديم"
                elif len(acct["positions"]) >= MAX_POSITIONS:
                    reason = "وصل الحد الأقصى للصفقات المفتوحة (%d)" % MAX_POSITIONS
                elif side is None:
                    reason = ("الإشارة ضعيفة: %.2f أقل من حد الدخول %.2f"
                              % (abs(float(score or 0)), float(g.get("entry_min") or 0)))
                elif conf["long_only"] and side == -1:
                    reason = "long-only: إشارة بيع متجاهلة"
                else:
                    q = quotes.get(sym)
                    if not q or q.get("stale"):
                        reason = "السعر الحي مش متاح أو قديم"
                if is_champ:
                    snap["reason"] = reason or "دخل"
                    state.setdefault("signals", {}).setdefault(tf, {})[sym] = snap
                if reason is not None:
                    # no entry this pass; keep scanning so every symbol's
                    # snapshot carries a fresh reason for the dashboard
                    continue
                if not new_candle:
                    # same candle: the read above only refreshed the snapshot
                    continue
                atr = gm.current_atr(kl)
                q = quotes.get(sym)
                pos = engine.open_position(acct, sym, side, q, atr,
                                           g, now_iso, agreeing, market)
                if pos and not quiet:
                    _decision(state, {
                        "ts": now_iso, "kind": "entry", "market": market,
                        "tf": tf, "symbol": sym, "side": side,
                        "role": "champion" if is_champ else "shadow",
                        "genome": g["id"], "gen": g.get("gen"),
                        "score": round(float(score), 2),
                        "entry_min": g.get("entry_min"),
                        "agreeing": agreeing,
                        "price_mid": round(float(q["mid"]), 8),
                        "entry_fill": pos["entry"], "qty_usd": pos.get("qty_usd"),
                        "why": ("إشارة %s بقوة %.2f (حد الدخول %.2f) مع %d أدوات متفقة (%s)"
                                % ("شراء" if side == 1 else "بيع", abs(float(score)),
                                   float(g.get("entry_min") or 0), len(agreeing),
                                   ", ".join(agreeing))),
                    })
                if pos and is_champ:
                    opened_now.append((tf, pos))

    # legacy "genome:symbol" keys have been migrated above; drop them
    lc = state["meta"]["last_candle"]
    for k in [k for k in lc if k.count(":") == 1]:
        del lc[k]
    state["meta"]["runs"] += 1
    state["meta"]["runs_since_evolve"] += 1
    evolve_events = []
    if state["meta"]["runs_since_evolve"] >= evolution.EVOLVE_EVERY_RUNS:
        state["meta"]["runs_since_evolve"] = 0
        pop, champ, evolve_events = evolution.evolve(
            state["population"], state["shadows"], state["change_log"],
            now_iso, tfs=tfs)
        state["population"] = pop
        state["champions"] = evolution.champions_per_tf(
            pop, state["shadows"], tfs)
    state["change_log"] = state["change_log"][-200:]
    return {"opened": opened_now, "closed": closed_now, "failed": failed,
            "headlines": headlines, "evolved": evolve_events}


def _recent_events(state, since_dt):
    cutoff = _iso(since_dt)
    return [ev for ev in state.get("change_log", []) if ev.get("ts", "") >= cutoff]


def _genome_table(state):
    rows = []
    for g in state.get("population", []):
        sh = state["shadows"].get(g["id"], {})
        rows.append({"id": g["id"], "gen": g.get("gen", 0),
                     "source": g.get("source", "?"), "tf": g.get("tf", "?"),
                     "tools": sorted(g.get("tools", {})),
                     "fitness": round(evolution.fitness(sh), 3),
                     "trades": len(sh.get("closed", []))})
    return rows


def cmd_run(market):
    state = load_state(market)
    paused = bool(state.get("paused"))
    result = _trade_pass(market, state, allow_entries=not paused)
    save_state(market, state)
    per_tf = {tf: engine.stats(state["accounts"][tf])
              for tf in state["accounts"]}
    print(json.dumps({
        "market": market,
        "per_tf": {tf: {"balance": s["balance"], "trades": s["trades"],
                        "wins": s["wins"], "losses": s["losses"]}
                   for tf, s in per_tf.items()},
        "opened": ["%s:%s" % (tf, p["symbol"]) for tf, p in result["opened"]],
        "closed": ["%s:%s" % (tf, t["symbol"]) for tf, t in result["closed"]],
        "failed_feeds": result["failed"],
        "evolved": bool(result["evolved"]),
        "paused": paused}, ensure_ascii=False))


def cmd_daily(market):
    state = load_state(market)
    result = _trade_pass(market, state,
                         allow_entries=not bool(state.get("paused")))
    now = _now()
    date_str = now.strftime("%Y-%m-%d")
    summary = {
        "market": market,
        "stats": {tf: engine.stats(acct)
                  for tf, acct in state["accounts"].items()},
        "genomes": _genome_table(state),
        "recent_changes": _recent_events(state, now - datetime.timedelta(hours=24)),
    }
    review = llm.review(summary, result["headlines"])
    if review["inject_genomes"]:
        tfs = data.MARKET_CONF[market]["tfs"]
        evolution.inject_llm_genomes(
            state["population"], state["shadows"], review["inject_genomes"],
            state["change_log"], _iso(now), tfs=tfs)
        state["champions"] = evolution.champions_per_tf(
            state["population"], state["shadows"], tfs)
    state["learning_log"].append(
        {"ts": _iso(now), "llm_ok": review["llm_ok"], "note": review["note_ar"],
         "opinion_plan": review["opinion_plan_ar"]})
    state["learning_log"] = state["learning_log"][-120:]
    text = rep.build_report(
        market, state, date_str, review["note_ar"], review["opinion_plan_ar"],
        _recent_events(state, now - datetime.timedelta(hours=24)),
        result["headlines"])
    # automatic end-to-end self-check, appended to the daily report
    try:
        text += "\n".join(health.section(market, state, REPORTS_DIR,
                                         state.get("decisions") or [])) + "\n"
    except Exception as e:  # noqa: BLE001 - never let the health check break the report
        text += "\n## فحص الصحة التلقائي\n\n> تعذّر تشغيل الفحص: %s\n" % e
    save_state(market, state)
    os.makedirs(REPORTS_DIR, exist_ok=True)
    os.makedirs(os.path.join(REPORTS_DIR, "archive"), exist_ok=True)
    for path in (os.path.join(REPORTS_DIR, "latest-%s.md" % market),
                 os.path.join(REPORTS_DIR, "archive",
                              "%s-%s.md" % (date_str, market))):
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
    with open(os.path.join(REPORTS_DIR, "learning-log.md"), "a",
              encoding="utf-8") as f:
        f.write("\n## %s — %s\n\n%s\n" % (
            date_str, "كريبتو" if market == "crypto" else "فوركس",
            review["note_ar"]))
    print(json.dumps({"market": market, "report": "ok",
                      "llm_ok": review["llm_ok"]}))


def cmd_report(market):
    state = load_state(market)
    now = _now()
    text = rep.build_report(
        market, state, now.strftime("%Y-%m-%d"),
        "(تقرير مُعاد توليده)", "(تقرير مُعاد توليده)",
        _recent_events(state, now - datetime.timedelta(hours=24)), [])
    os.makedirs(REPORTS_DIR, exist_ok=True)
    with open(os.path.join(REPORTS_DIR, "latest-%s.md" % market), "w",
              encoding="utf-8") as f:
        f.write(text)
    print(json.dumps({"market": market, "report": "regenerated"}))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--market", required=True, choices=["crypto", "forex"])
    ap.add_argument("--mode", default="run",
                    choices=["run", "daily", "report"])
    args = ap.parse_args()
    if args.mode == "run":
        cmd_run(args.market)
    elif args.mode == "daily":
        cmd_daily(args.market)
    else:
        cmd_report(args.market)


if __name__ == "__main__":
    main()
