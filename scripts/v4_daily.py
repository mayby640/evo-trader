"""v4 daily: read-only snapshot of the Cloudflare bot, one LLM review per market
(existing bot/llm.py chain), Arabic report, and a feed file the Worker reads to
inject validated LLM genome designs. Paper only. No secrets are stored anywhere."""
import json, os, sys, urllib.request, datetime
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

W = "https://evo-cfbot.mahmouudelsayd640.workers.dev"

def get(path):
    with urllib.request.urlopen(urllib.request.Request(W + path, headers={"User-Agent": "evo-v4"}), timeout=30) as r:
        return json.load(r)

def stats(acct):
    c = acct.get("closed", [])
    w = sum(1 for t in c if t.get("pnl", 0) > 0)
    return {"balance": round(acct.get("balance", 0), 2), "trades": len(c),
            "winrate": round(100.0 * w / len(c), 1) if c else 0.0, "open": len(acct.get("positions", []))}

def main():
    now = datetime.datetime.now(datetime.timezone.utc)
    feed, ts = {}, now.strftime("%Y-%m-%dT%H:%M:%SZ")
    day = now.strftime("%Y-%m-%d")
    for m in ("crypto", "forex"):
        st, sh = get("/state?market=" + m), get("/shadow?market=" + m)
        os.makedirs('state/' + m, exist_ok=True)
        json.dump({'exported': ts, 'market': m, 'state': st, 'training': sh}, open('state/%s/state.json' % m, 'w', encoding='utf-8'), ensure_ascii=False)
        accts = st.get("accounts", {})
        s = {tf: stats(a) for tf, a in accts.items()}
        genomes = [{"id": g["id"], "tf": g["tf"], "tools": g["tools"], "trades": g["trades"],
                    "winrate": g["winrate"], "pnl": g["pnl_total"]} for g in sh.get("genomes", [])
                   if g["trades"] >= 1][:30]
        changes = [str(e.get("events") or e.get("note") or e.get("type")) for e in sh.get("evolution", [])][-8:]
        summary = {"market": m, "stats": s, "genomes": genomes, "recent_changes": changes}
        # the LLM review now runs inside the Worker (own keys, same provider chain); GitHub only publishes it
        try:
            d = get("/daily?market=" + m)
            r = {"note_ar": d.get("note", ""), "opinion_plan_ar": d.get("opinion", ""), "inject_genomes": d.get("genomes", []), "llm_ok": bool(d.get("llm_ok"))}
            if d.get("none") or d.get("day") != day and d.get("day") != (now + datetime.timedelta(hours=2)).strftime("%Y-%m-%d"):
                r["note_ar"] = "(مراجعة الـWorker لسه ما اتولدتش النهارده) " + r["note_ar"]
        except Exception as e:  # never break the loop
            r = {"note_ar": "تعذّر قراءة مراجعة الـWorker (%s)" % str(e)[:80], "opinion_plan_ar": "", "inject_genomes": [], "llm_ok": False}
        feed[m] = {"ts": ts, "note": r.get("note_ar", ""), "opinion": r.get("opinion_plan_ar", ""),
                   "genomes": [g for g in (r.get("inject_genomes") or [])][:3], "llm_ok": bool(r.get("llm_ok"))}
        today = [t for a in accts.values() for t in a.get("closed", []) if str(t.get("closed", "")).startswith(day)]
        wins = sum(1 for t in today if t.get("pnl", 0) > 0)
        L = ["# التقرير اليومي (النسخة الأساسية، Cloudflare) — %s — %s" % (m, day), "",
             "ورقي فقط، لا أوامر حقيقية.", "",
             "| الإطار | الرصيد | صفقات | نجاح% | مفتوحة |", "|---|---|---|---|---|"]
        for tf, v in s.items():
            L.append("| %s | %s | %d | %s | %d |" % (tf, v["balance"], v["trades"], v["winrate"], v["open"]))
        L += ["", "صفقات اليوم: %d (رابحة %d، خاسرة %d)" % (len(today), wins, len(today) - wins), "",
              "## التغييرات والتطور"] + ["- " + c for c in changes] + ["", "## ملاحظة الـLLM", feed[m]["note"], "",
              "## رأيي وخطتي بكرة", feed[m]["opinion"], ""]
        os.makedirs("reports", exist_ok=True)
        open("reports/latest-%s.md" % m, "w", encoding="utf-8").write("\n".join(L))
    os.makedirs("v4", exist_ok=True)
    json.dump(feed, open("v4/llm-feed.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)

if __name__ == "__main__":
    main()
