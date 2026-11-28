"""Dashboard data builder + paper-trading control commands.

Everything here is virtual money. No exchange order endpoints, no tokens:
it reads public prices through bot.data and edits the local state JSON only.

Usage:
  python3 scripts/ops.py build
  python3 scripts/ops.py control --body-file /tmp/issue.txt
"""

import argparse
import datetime
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from bot import costs  # noqa: E402
from bot import data as bdata  # noqa: E402
from bot import engine  # noqa: E402

STATE_DIR = os.path.join(ROOT, "state")
DOCS_DATA = os.path.join(ROOT, "docs", "data")
START_BALANCE = 1000.0
MARKETS = ("crypto", "forex")


def _now():
    return datetime.datetime.now(datetime.timezone.utc)


def _iso(dt):
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def state_path(market):
    return os.path.join(STATE_DIR, market, "state.json")


def load_state(market):
    path = state_path(market)
    if not os.path.exists(path):
        return None
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def save_state(market, state):
    path = state_path(market)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(state, f, ensure_ascii=False)
    os.replace(tmp, path)


def _price(market, symbol, cache):
    if symbol in cache:
        return cache[symbol]
    try:
        px = bdata.live_price(market, symbol)
    except Exception:  # noqa: BLE001 - prices are best effort
        px = None
    cache[symbol] = px
    return px


def _quote(market, symbol, cache):
    """Cached realistic quote for a symbol (mid/bid/ask/stale)."""
    key = "q:" + symbol
    if key in cache:
        return cache[key]
    try:
        q = bdata.live_quote(market, symbol)
    except Exception:  # noqa: BLE001 - best effort
        q = None
    cache[key] = q
    return q


def _net_if_closed(market, pos, q, now_iso):
    """What closing right now would actually pay, after spread, slippage,
    fees and forex swap."""
    if not q:
        return None, None
    fill = costs.exit_fill(market, pos["symbol"], pos["side"], q)
    gross = pos["side"] * (fill - pos["entry"]) / pos["entry"] * pos["qty_usd"]
    fees = pos["qty_usd"] * float(pos.get("fee") or 0.0) * 2
    swap = 0.0
    if market == "forex":
        nights = costs.rollovers_crossed(pos["symbol"], pos["side"],
                                         pos.get("opened", now_iso), now_iso)
        swap = costs.forex_swap_usd(pos["symbol"], pos["side"],
                                    pos["qty_usd"], pos["entry"], nights)
    return round(gross - fees + swap, 2), round(fill, 8)


def _genome_by_id(state, gid):
    for g in state.get("population", []):
        if g.get("id") == gid:
            return g
    return None


def market_summary(market, state, cache):
    accounts = {}
    decisions = (state.get("decisions") or [])[-120:]
    total_balance = 0.0
    total_unreal = 0.0
    total_open = 0
    total_trades = 0
    total_wins = 0
    positions_out = []
    signals = state.get("signals", {})
    now_iso = _iso(_now())

    for tf, acct in state.get("accounts", {}).items():
        closed = acct.get("closed", [])
        wins = sum(1 for t in closed if t.get("pnl", 0) > 0)
        losses = sum(1 for t in closed if t.get("pnl", 0) <= 0)
        balance = float(acct.get("balance", START_BALANCE))
        unreal = 0.0
        for pos in acct.get("positions", []):
            q = _quote(market, pos.get("symbol"), cache)
            px = q["mid"] if q else _price(market, pos.get("symbol"), cache)
            u = None
            fill = None
            net, fill = _net_if_closed(market, pos, q, now_iso)
            if net is not None:
                u = net
                unreal += u
            positions_out.append({
                "market": market, "tf": tf, "symbol": pos.get("symbol"),
                "side": pos.get("side"), "entry": pos.get("entry"),
                "stop": pos.get("stop"), "target": pos.get("target"),
                "qty_usd": pos.get("qty_usd"), "opened": pos.get("opened"),
                "price": px, "exit_price": fill, "unrealized": u,
                "tools": pos.get("tools", []),
                "stale": bool(q.get("stale")) if q else True,
                "hold_candles": pos.get("hold_candles"),
                "max_hold": pos.get("max_hold"),
                "fee": pos.get("fee"),
            })
        tf_signals = []
        for sym, sig in (signals.get(tf) or {}).items():
            row = dict(sig)
            row["symbol"] = sym
            tf_signals.append(row)
        tf_signals.sort(key=lambda r: -(r.get("confidence") or 0))
        accounts[tf] = {
            "paused": bool(acct.get("paused")),
            "balance": round(balance, 2),
            "pnl_total": round(sum(t.get("pnl", 0) for t in closed), 2),
            "trades": len(closed),
            "wins": wins,
            "losses": losses,
            "winrate": round(wins / len(closed) * 100, 1) if closed else 0.0,
            "open": len(acct.get("positions", [])),
            "unrealized": round(unreal, 2),
            "signals": tf_signals,
            "champion": None,
        }
        champ = _genome_by_id(state, state.get("champions", {}).get(tf))
        if champ:
            accounts[tf]["champion"] = {
                "id": champ.get("id"), "gen": champ.get("gen", 0),
                "tools": sorted(champ.get("tools", {})),
                "source": champ.get("source", "?"),
            }
        total_balance += balance
        total_unreal += unreal
        total_open += len(acct.get("positions", []))
        total_trades += len(closed)
        total_wins += wins

    pop = state.get("population", [])
    injected = sum(1 for ev in state.get("change_log", [])
                   if ev.get("type") == "llm_inject")
    return {
        "market": market,
        "paused": bool(state.get("paused")),
        "started": state.get("started"),
        "equity": round(total_balance + total_unreal, 2),
        "balance": round(total_balance, 2),
        "unrealized": round(total_unreal, 2),
        "open_positions": total_open,
        "trades": total_trades,
        "wins": total_wins,
        "winrate": round(total_wins / total_trades * 100, 1) if total_trades else 0.0,
        "runs": state.get("meta", {}).get("runs", 0),
        "population": len(pop),
        "generation": max([g.get("gen", 0) for g in pop], default=0),
        "llm_injected": injected,
        "accounts": accounts,
        "positions": positions_out,
        "decisions": decisions,
        "learning": (state.get("learning_log") or [{}])[-1],
    }


def _merge_ledger(market, state):
    """Append-only trade ledger: nothing is ever removed."""
    path = os.path.join(DOCS_DATA, "trades-%s.json" % market)
    ledger = []
    if os.path.exists(path):
        try:
            with open(path, "r", encoding="utf-8") as f:
                ledger = json.load(f)
        except Exception:  # noqa: BLE001
            ledger = []
    seen = {(t.get("tf"), t.get("symbol"), t.get("opened"), t.get("closed"))
            for t in ledger}
    added = 0
    for tf, acct in state.get("accounts", {}).items():
        for t in acct.get("closed", []):
            key = (tf, t.get("symbol"), t.get("opened"), t.get("closed"))
            if key in seen:
                continue
            row = dict(t)
            row["tf"] = tf
            row["market"] = market
            ledger.append(row)
            seen.add(key)
            added += 1
    ledger.sort(key=lambda t: t.get("closed") or "")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(ledger, f, ensure_ascii=False, separators=(",", ":"))
    return added, len(ledger)


def build():
    cache = {}
    markets = {}
    os.makedirs(DOCS_DATA, exist_ok=True)
    for market in MARKETS:
        state = load_state(market)
        if not state:
            markets[market] = {"market": market, "missing": True}
            continue
        markets[market] = market_summary(market, state, cache)
        added, total = _merge_ledger(market, state)
        print("%s ledger: +%d rows (total %d)" % (market, added, total))

    latest = {"generated": _iso(_now()), "start_balance": START_BALANCE,
              "markets": markets}
    with open(os.path.join(DOCS_DATA, "latest.json"), "w", encoding="utf-8") as f:
        json.dump(latest, f, ensure_ascii=False, separators=(",", ":"))

    hist_path = os.path.join(DOCS_DATA, "history.json")
    hist = []
    if os.path.exists(hist_path):
        try:
            with open(hist_path, "r", encoding="utf-8") as f:
                hist = json.load(f)
        except Exception:  # noqa: BLE001
            hist = []
    point = {"ts": latest["generated"]}
    for market in MARKETS:
        point[market] = (markets.get(market) or {}).get("equity")
    now = _now()
    keep = hist
    if hist:
        try:
            last_ts = datetime.datetime.strptime(hist[-1]["ts"], "%Y-%m-%dT%H:%M:%SZ")
            last_ts = last_ts.replace(tzinfo=datetime.timezone.utc)
            if (now - last_ts).total_seconds() < 300:
                keep = hist[:-1]
        except Exception:  # noqa: BLE001
            keep = hist
    keep = keep + [point]
    keep = keep[-2880:]
    with open(hist_path, "w", encoding="utf-8") as f:
        json.dump(keep, f, ensure_ascii=False, separators=(",", ":"))
    print("dashboard data written: %d history points" % len(keep))


def _log(state, kind, note):
    state.setdefault("change_log", []).append(
        {"ts": _iso(_now()), "type": "control", "kind": kind, "note": note})
    state["change_log"] = state["change_log"][-200:]


def _toggle(market, tf, paused, out):
    state = load_state(market)
    if not state or market not in MARKETS:
        out.append("❌ سوق غير معروف: %s" % market)
        return
    word = "إيقاف" if paused else "استئناف"
    if tf:
        acct = state.get("accounts", {}).get(tf)
        if not acct:
            out.append("❌ إطار زمني غير موجود: %s" % tf)
            return
        acct["paused"] = paused
        _log(state, "pause" if paused else "resume", "%s %s %s" % (market, tf, word))
        save_state(market, state)
        out.append("✅ %s %s: %s (الإطار الزمني فقط)" % (market, tf, word))
        return
    state["paused"] = paused
    _log(state, "pause" if paused else "resume", "%s %s" % (market, word))
    save_state(market, state)
    out.append("✅ %s: %s لكل الأطر الزمنية" % (market, word))


def _apply(line, cache, out):
    parts = line.strip().split()
    if not parts:
        return
    cmd = parts[0].lower().lstrip("/")
    if cmd == "close":
        if len(parts) < 4:
            out.append("❌ /close يحتاج: السوق، الإطار الزمني، الرمز")
            return
        market, tf, symbol = parts[1].lower(), parts[2], parts[3].upper()
        state = load_state(market)
        if not state or market not in MARKETS:
            out.append("❌ سوق غير معروف: %s" % market)
            return
        acct = state.get("accounts", {}).get(tf)
        if not acct:
            out.append("❌ إطار زمني غير موجود: %s" % tf)
            return
        pos = next((p for p in acct.get("positions", [])
                    if p.get("symbol", "").upper() == symbol), None)
        if not pos:
            out.append("❌ لا توجد صفقة مفتوحة على %s في %s" % (symbol, tf))
            return
        if not costs.market_open(market):
            out.append("⏳ سوق %s مقفول الآن — مفيش تنفيذ على سعر قديم. الصفقة %s لسه مفتوحة، وأول ما السوق يفتح تقدر تغلقها بسعر حقيقي." % (
                market, symbol))
            return
        q = _quote(market, pos["symbol"], cache)
        if not q or q.get("stale"):
            out.append("❌ السعر الحالي لـ %s مش متاح أو قديم — لم يتم الإغلاق (مش هنفّذ على سعر وهمي)" % symbol)
            return
        pos.setdefault("market", market)
        rec = engine._close(acct, pos, q, "manual", _iso(_now()))
        _log(state, "close", "%s %s %s إغلاق يدوي بربح %.2f" % (
            market, tf, symbol, rec["pnl"]))
        save_state(market, state)
        out.append("✅ تم إغلاق %s (%s %s) — سعر التنفيذ %.6f (mid %.6f) · إجمالي %.2f$ − عمولة %.2f$%s = **%.2f$**" % (
            symbol, market, tf, rec["exit"], rec["exit_mid"], rec["gross"],
            rec["fees"],
            (" − سواب %.2f$" % abs(rec["swap"])) if rec.get("swap") else "",
            rec["pnl"]))
        return
    if cmd == "extend":
        if len(parts) < 4:
            out.append("❌ /extend يحتاج: السوق، الإطار الزمني، الرمز، عدد الدورات")
            return
        market, tf, symbol = parts[1].lower(), parts[2], parts[3].upper()
        add = 96
        if len(parts) > 4:
            try:
                add = max(1, min(2000, int(parts[4])))
            except ValueError:
                out.append("❌ عدد الدورات لازم يكون رقماً")
                return
        state = load_state(market)
        if not state or market not in MARKETS:
            out.append("❌ سوق غير معروف: %s" % market)
            return
        acct = state.get("accounts", {}).get(tf)
        if not acct:
            out.append("❌ إطار زمني غير موجود: %s" % tf)
            return
        pos = next((p for p in acct.get("positions", [])
                    if p.get("symbol", "").upper() == symbol), None)
        if not pos:
            out.append("❌ لا توجد صفقة مفتوحة على %s في %s" % (symbol, tf))
            return
        before = int(pos.get("max_hold") or 0)
        pos["max_hold"] = before + add
        _log(state, "extend", "%s %s %s تمديد المدة %d -> %d دورة" % (
            market, tf, symbol, before, pos["max_hold"]))
        save_state(market, state)
        out.append("✅ تم تمديد مدة %s (%s %s): %d → %d دورة (~%d ساعة إضافية على 15 دقيقة للدورة)" % (
            symbol, market, tf, before, pos["max_hold"], round(add * 15 / 60, 1)))
        return
    if cmd in ("pause", "resume"):
        if len(parts) < 2:
            out.append("❌ /%s يحتاج اسم السوق" % cmd)
            return
        _toggle(parts[1].lower(), parts[2] if len(parts) > 2 else None,
                cmd == "pause", out)
        return
    if cmd == "reset":
        if len(parts) < 2:
            out.append("❌ /reset يحتاج اسم السوق")
            return
        market = parts[1].lower()
        state = load_state(market)
        if not state or market not in MARKETS:
            out.append("❌ سوق غير معروف: %s" % market)
            return
        for tf, acct in state.get("accounts", {}).items():
            acct["balance"] = START_BALANCE
            acct["positions"] = []
        _log(state, "reset", "%s إعادة ضبط الرصيد الوهمي إلى %.0f (سجل الصفقات محفوظ)" % (
            market, START_BALANCE))
        save_state(market, state)
        out.append("✅ %s: تم إرجاع الرصيد الوهمي إلى %.0f$ — سجل الصفقات المغلقة محفوظ في اللوحة" % (
            market, START_BALANCE))
        return
    if cmd == "status":
        for market in MARKETS:
            state = load_state(market)
            if not state:
                out.append("• %s: لا حالة" % market)
                continue
            eq = sum(float(a.get("balance", START_BALANCE))
                     for a in state.get("accounts", {}).values())
            paused_tfs = [tf for tf, a in state.get("accounts", {}).items() if a.get("paused")]
            out.append("• %s: رصيد %.2f$ — %d صفقة مفتوحة — %s%s" % (
                market, eq,
                sum(len(a.get("positions", [])) for a in state.get("accounts", {}).values()),
                "متوقف" if state.get("paused") else "يعمل",
                (" (أطر متوقفة: %s)" % ", ".join(paused_tfs)) if paused_tfs else ""))
        return
    out.append("❌ أمر غير معروف: /%s" % cmd)


def control(body_file):
    with open(body_file, "r", encoding="utf-8") as f:
        body = f.read()
    lines = [ln.strip() for ln in body.splitlines() if ln.strip().startswith("/")]
    out = []
    if not lines:
        out.append("لم أجد أمراً في الطلب. الأوامر: /pause /resume /reset /close /extend /status")
    cache = {}
    for line in lines[:10]:
        try:
            _apply(line, cache, out)
        except Exception as exc:  # noqa: BLE001 - report instead of crashing
            out.append("❌ خطأ في تنفيذ %s: %s" % (line, exc))
    text = "\n".join(out)
    print(text)
    with open("/tmp/control_result.txt", "w", encoding="utf-8") as f:
        f.write(text + "\n")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["build", "control"])
    ap.add_argument("--body-file", default="")
    args = ap.parse_args()
    if args.mode == "build":
        build()
    else:
        control(args.body_file)


if __name__ == "__main__":
    main()
