"""Arabic daily report, committed to the repo as markdown."""

from . import engine
from . import genome as gm


def _fmt_side(side):
    return "شراء" if side == 1 else "بيع"


def build_report(market, state, date_str, llm_note, opinion_plan, new_events,
                 headlines):
    market_ar = "الكريبتو (بينانس)" if market == "crypto" else "الفوركس"
    lines = []
    lines.append("# تقرير %s — %s" % (market_ar, date_str))
    lines.append("")
    lines.append("> تداول تجريبي بأموال افتراضية فقط. ليست توصية مالية.")
    lines.append("")

    # ---- per-timeframe results table (what the user explicitly asked for)
    lines.append("## النتائج حسب الفريم")
    lines.append("")
    lines.append("| الفريم | الرصيد | صفقات اليوم (ربح/خسارة) | صافي اليوم | الإجمالي (ربح/خسارة) | نسبة النجاح | الصافي الكلي | مفتوحة |")
    lines.append("|---|---|---|---|---|---|---|---|")
    total_balance = 0.0
    for tf, acct in state.get("accounts", {}).items():
        s = engine.stats(acct)
        total_balance += s["balance"]
        day_trades = [t for t in acct["closed"] if t["closed"][:10] == date_str]
        dw = sum(1 for t in day_trades if t["pnl"] > 0)
        dl = len(day_trades) - dw
        dp = sum(t["pnl"] for t in day_trades)
        lines.append("| %s | %.2f$ | %d (%d/%d) | %+.2f$ | %d (%d/%d) | %.0f%% | %+.2f$ | %d |"
                     % (tf, s["balance"], len(day_trades), dw, dl, dp,
                        s["trades"], s["wins"], s["losses"], s["winrate"],
                        s["pnl_total"], s["open"]))
    lines.append("")
    n_tf = max(len(state.get("accounts", {})), 1)
    lines.append("مجموع الأرصدة: **%.2f$** من أصل %.0f$ (%d فريم × 1000$)"
                 % (total_balance, n_tf * 1000.0, n_tf))
    lines.append("")

    # ---- today's trades across all timeframes
    day_rows = []
    for tf, acct in state.get("accounts", {}).items():
        for t in acct["closed"]:
            if t["closed"][:10] == date_str:
                day_rows.append((t["closed"], tf, t))
    day_rows.sort()
    if day_rows:
        lines.append("## صفقات اليوم")
        lines.append("")
        lines.append("| الوقت | الفريم | الزوج | الاتجاه | دخول | خروج | الربح/الخسارة | السبب | الأدوات المتفقة |")
        lines.append("|---|---|---|---|---|---|---|---|---|")
        for _, tf, t in day_rows:
            tools = ",".join(gm.TOOL_NAMES_AR.get(x, x) for x in t.get("tools", []))
            lines.append("| %s | %s | %s | %s | %.6g | %.6g | %+.2f$ | %s | %s |"
                         % (t["closed"][11:16], tf, t["symbol"],
                            _fmt_side(t["side"]), t["entry"], t["exit"],
                            t["pnl"], t["reason"], tools))
        lines.append("")

    # ---- champions per timeframe
    genomes_by_id = {g["id"]: g for g in state.get("population", [])}
    champs = state.get("champions", {})
    if champs:
        lines.append("## بطل كل فريم")
        lines.append("")
        for tf, gid in champs.items():
            g = genomes_by_id.get(gid)
            if not g:
                continue
            lines.append("- **%s**: %s (أدوات: %s — وقف %.1f×ATR / هدف %.1f×ATR / حجم %.0f%%)"
                         % (tf, gid,
                            " + ".join(gm.TOOL_NAMES_AR.get(t, t)
                                       for t in sorted(g.get("tools", {}))),
                            g.get("stop_atr", 0), g.get("target_atr", 0),
                            g.get("size_pct", 0) * 100))
        lines.append("")

    # ---- population race
    pop = state.get("population", [])
    if pop:
        shadows = state.get("shadows", {})
        rows = []
        for g in pop:
            sh = shadows.get(g["id"], {})
            st = engine.stats(sh)
            rows.append((st["pnl_total"], g, st))
        rows.sort(key=lambda r: r[0], reverse=True)
        lines.append("## سباق الاستراتيجيات (حسابات ظل افتراضية)")
        lines.append("")
        lines.append("| الجينوم | الفريم | الجيل | المصدر | الأدوات | صفقات | نسبة النجاح | الصافي |")
        lines.append("|---|---|---|---|---|---|---|---|")
        for _, g, st in rows:
            lines.append("| %s | %s | %d | %s | %s | %d | %.0f%% | %+.2f$ |"
                         % (g["id"], g.get("tf", "?"), g.get("gen", 0),
                            g.get("source", "?"), ",".join(sorted(g["tools"])),
                            st["trades"], st["winrate"], st["pnl_total"]))
        lines.append("")

    lines.append("## ماذا تعلّم النظام اليوم")
    lines.append("")
    lines.append(llm_note)
    lines.append("")
    lines.append("## رأيي وخطتي بكرة")
    lines.append("")
    lines.append(opinion_plan)
    lines.append("")
    if new_events:
        lines.append("## التعديلات خلال آخر 24 ساعة وأسبابها")
        lines.append("")
        for ev in new_events:
            if ev.get("type") == "evolution":
                lines.append("- انتقاء جيني: البطل %s بأدوات (%s). أُقصي: %s."
                             % (ev.get("champion"),
                                ",".join(ev.get("champion_tools", [])),
                                ",".join(ev.get("killed", []))))
                for e in ev.get("events", [])[:6]:
                    lines.append("  - %s" % e)
            elif ev.get("type") == "llm_inject":
                lines.append("- نموذج الذكاء الاصطناعي أضاف استراتيجيات: %s"
                             % ",".join(ev.get("added", [])))
        lines.append("")
    if headlines:
        lines.append("## عناوين الأخبار المستخدمة")
        lines.append("")
        for h in headlines[:8]:
            lines.append("- %s" % h)
        lines.append("")
    return "\n".join(lines)
