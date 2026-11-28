"""End-to-end self-check that gets appended to the daily report.

Everything here is read-only: it inspects the saved state, the report files and
(optionally) the control proxy, and returns markdown lines. A failed check never
stops the bot.
"""
import json
import math
import os
import urllib.request

WORKER = "https://evo-control.mahmouudelsayd640.workers.dev/"
START = {"crypto": 5000.0, "forex": 4000.0}


def _num(v):
    return isinstance(v, (int, float)) and not math.isnan(v) and not math.isinf(v)


def _worker_ok():
    try:
        req = urllib.request.Request(WORKER, headers={"User-Agent": "evo-trader-health"})
        with urllib.request.urlopen(req, timeout=12) as r:
            body = r.read().decode("utf-8", "replace")
        return ('"ok":true' in body), "HTTP %d" % r.status
    except Exception as e:  # noqa: BLE001 - health check must never raise
    # a 403 from Cloudflare's bot filter still proves the Worker is deployed
        code = getattr(e, "code", None)
        if code == 403:
            return True, "HTTP 403 (فلتر البوتات بيرد على السكربتات — المتصفح بيعدي)"
        return False, str(e)[:70]


def section(market, state, reports_dir=None, decisions=None):
    """Return markdown lines describing the health of this market's pipeline."""
    rows = []

    def add(name, ok, detail=""):
        rows.append("| %s | %s | %s |" % (name, "✅" if ok else "❌", detail))

    accounts = state.get("accounts", {})
    balances = [a.get("balance") for a in accounts.values()]
    add("أرصدة كل الفريمات أرقام صحيحة",
        bool(balances) and all(_num(b) for b in balances),
        " / ".join("%.2f$" % b for b in balances if _num(b)))

    total = sum(b for b in balances if _num(b))
    expected = START.get(market, 0.0)
    drift = abs(total - expected)
    add("مجموع الأرصدة مطابق لرأس المال ± الربح",
        drift < max(1.0, expected * 0.25),
        "المجموع %.2f$ من أصل %.2f$ (فرق %+.2f$)" % (total, expected, total - expected))

    positions = [p for a in accounts.values() for p in (a.get("positions") or [])]
    missing = [p.get("symbol") for p in positions
               if not all(p.get(k) is not None for k in ("entry", "stop", "target", "qty_usd"))]
    add("كل صفقة مفتوحة عندها دخول/وقف/هدف/حجم",
        not missing, "%d صفقة مفتوحة" % len(positions) if not missing else "ناقص: %s" % ", ".join(missing[:5]))

    no_fee = [p.get("symbol") for p in positions if p.get("fee") is None]
    add("نموذج التكاليف مطبَّق على الصفقات", not no_fee,
        "كل صفقة عليها عمولة" if not no_fee else "بدون عمولة: %s" % ", ".join(no_fee[:5]))

    sig_map = state.get("signals") or {}
    sigs = [s for tf in sig_map.values() for s in (tf or {}).values()]
    with_reason = [s for s in sigs if s.get("reason")]
    add("كل إشارة عندها سبب دخول/عدم دخول",
        bool(sigs) and len(with_reason) == len(sigs),
        "%d/%d" % (len(with_reason), len(sigs)))

    if decisions is not None:
        add("سجل القرارات بيتكتب", len(decisions) > 0, "%d قرار مسجّل" % len(decisions))

    log = state.get("log") or []
    add("سجل أحداث الدفتر موجود", isinstance(log, list), "%d حدث" % len(log))

    meta = state.get("meta") or {}
    add("عدّاد التشغيلات شغال", _num(meta.get("runs")),
        "runs=%s · آخر تحديث %s" % (meta.get("runs"), state.get("updated") or "—"))

    ok, detail = _worker_ok()
    add("سيرفر الأزرار (Worker) متاح", ok, detail)

    if reports_dir:
        today = state.get("updated") or ""
        files = []
        for name in ("latest-%s.md" % market,):
            files.append(os.path.join(reports_dir, name))
        have = [os.path.basename(f) for f in files if os.path.exists(f)]
        add("ملف التقرير اليومي موجود", bool(have), ", ".join(have) or "مش موجود")

    lines = ["", "## فحص الصحة التلقائي", "",
             "| البند | الحالة | التفاصيل |", "|---|---|---|"]
    lines.extend(rows)
    bad = sum(1 for r in rows if "❌" in r)
    lines.append("")
    if bad:
        lines.append("**نتيجة الفحص: %d بند محتاج مراجعة من %d.**" % (bad, len(rows)))
    else:
        lines.append("**نتيجة الفحص: كل البنود سليمة (%d/%d).**" % (len(rows), len(rows)))
    return lines
