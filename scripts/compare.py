"""Four-way paper-trading comparison (read-only on every bot's state).

v1  current live bot (state/<market>/state.json)           - untouched
v2  outside engine patch only (variants/v2/state/...)       - own state
v3  patch + extra fixes (variants/v3/state/...)             - own state
v4  Cloudflare per-minute bot (served by the evo-cfbot Worker, own state)

Everything is measured SINCE the common start snapshot (variants/baseline.json),
so all four begin from the same balances/positions. Realized numbers only.

  python3 scripts/compare.py init     # write baseline from the 3 file snapshots
  python3 scripts/compare.py build    # write docs/data/compare.json
  python3 scripts/compare.py report   # print an Arabic markdown section
"""
import datetime
import json
import os
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.path.join(ROOT, "variants", "baseline.json")
OUT = os.path.join(ROOT, "docs", "data", "compare.json")
CF_URL = "https://evo-cfbot.mahmouudelsayd640.workers.dev/state?market=%s"
MARKETS = ["crypto", "forex"]
NAMES = {"v1": "1 · الحالي (بدون تعديل)", "v2": "2 · الباتش الخارجي فقط",
         "v3": "3 · الباتش + إصلاحاتي", "v4": "4 · الباتش + إصلاحاتي + Cloudflare كل دقيقة"}


def _load(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:  # noqa: BLE001
        return None


def _state(v, market):
    if v == "v1":
        return _load(os.path.join(ROOT, "state", market, "state.json"))
    if v in ("v2", "v3"):
        return _load(os.path.join(ROOT, "variants", v, "state", market, "state.json"))
    try:
        req = urllib.request.Request(CF_URL % market, headers={"User-Agent": "evo-compare"})
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read())
    except Exception:  # noqa: BLE001
        return None


def _sumbal(st):
    return round(sum(a.get("balance", 0) for a in st["accounts"].values()), 2)


def init():
    base = {"t0": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "markets": {}}
    for m in MARKETS:
        st = _state("v1", m)
        if st:
            base["markets"][m] = {"start_sum": _sumbal(st),
                                  "tfs": {tf: a["balance"] for tf, a in st["accounts"].items()}}
    with open(BASE, "w", encoding="utf-8") as f:
        json.dump(base, f, indent=1)
    print(base)


def metrics(st, b, t0):
    if not st or "accounts" not in st:
        return {"missing": True}
    closed = [dict(t, tf=tf) for tf, a in st["accounts"].items()
              for t in a.get("closed", []) if (t.get("closed") or "") > t0]
    wins = sum(1 for t in closed if t.get("pnl", 0) > 0)
    n = len(closed)
    per_tf = {}
    for tf, a in st["accounts"].items():
        ct = [t for t in closed if t["tf"] == tf]
        per_tf[tf] = {"balance": a.get("balance"), "pnl": round(a.get("balance", 0) - b["tfs"].get(tf, 1000.0), 2),
                      "trades": len(ct), "wins": sum(1 for t in ct if t.get("pnl", 0) > 0),
                      "open": len(a.get("positions", []))}
    return {"balance": _sumbal(st), "pnl": round(_sumbal(st) - b["start_sum"], 2), "closed": n,
            "wins": wins, "losses": n - wins, "winrate": round(wins / n * 100, 1) if n else 0.0,
            "fees": round(sum(t.get("fees", 0) for t in closed), 2),
            "open": sum(len(a.get("positions", [])) for a in st["accounts"].values()),
            "per_tf": per_tf, "tfs": sorted(st["accounts"]),
            "asof": (st.get("meta") or {}).get("last_run") or (st.get("meta") or {}).get("asof")}


def build():
    base = _load(BASE)
    if not base:
        print("no baseline"); return None
    out = {"t0": base["t0"], "generated": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
           "names": NAMES, "markets": {}}
    for m in MARKETS:
        b = base["markets"].get(m)
        if not b:
            continue
        out["markets"][m] = {v: metrics(_state(v, m), b, base["t0"]) for v in NAMES}
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    return out


def report():
    out = build()
    if not out:
        return
    lines = ["", "## مقارنة النسخ الأربعة (ورقي فقط، مقاسة من لحظة البداية المشتركة %s UTC)" % out["t0"], ""]
    for m, label in (("crypto", "كريبتو"), ("forex", "فوركس")):
        d = out["markets"].get(m)
        if not d:
            continue
        lines += ["### %s" % label, "",
                  "| النسخة | الرصيد | صافي الربح | صفقات مغلقة | ربح/خسارة | نسبة الربح | عمولات | مفتوحة |",
                  "|---|---|---|---|---|---|---|---|"]
        for v, x in d.items():
            if x.get("missing"):
                lines.append("| %s | لم تبدأ بعد | | | | | | |" % NAMES[v]); continue
            lines.append("| %s | %.2f$ | %+.2f$ | %d | %d/%d | %.1f%% | %.2f$ | %d |" % (
                NAMES[v], x["balance"], x["pnl"], x["closed"], x["wins"], x["losses"], x["winrate"], x["fees"], x["open"]))
        lines.append("")
    lines += ["> الفروق في الأيام الأولى ضجيج إحصائي؛ لا تُستنتج قبل مئات الصفقات المغلقة لكل نسخة (أسابيع).", ""]
    print("\n".join(lines))


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "build"
    {"init": init, "build": build, "report": report}[cmd]()
