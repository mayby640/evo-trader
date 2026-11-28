"""Daily LLM self-review through free providers, no paid keys.

GitHub Models (the original brain) was retired by GitHub on 2026-07-30; the
old endpoint now answers every request with a plain-text "OK", so it is gone
from the chain. Default provider is Pollinations (https://pollinations.ai),
a free keyless OpenAI-compatible text API. A key-based provider can be set
later through repo variables/secrets without code changes:
  LLM_API_URL  (OpenAI-compatible chat completions URL)
  LLM_API_KEY  (bearer token; empty = no auth header)
  LLM_MODEL    (model id, default "openai")
If every provider fails, a deterministic Arabic note is produced instead so
the learning loop never breaks.
"""

import json
import os
import re
import urllib.request

DEFAULT_API_URL = "https://text.pollinations.ai/openai"
DEFAULT_MODEL = "openai"

SYSTEM = (
    "You are the research brain of a paper-trading evolution system. "
    "You get daily stats per timeframe for a population of trading strategy "
    "genomes (indicator tool sets). Reply with STRICT JSON only, no markdown: "
    '{"note_ar": "...", "opinion_plan_ar": "...", "inject_genomes": [...], '
    '"comment_en": "..."}. '
    "note_ar: 3-6 sentences in Egyptian Arabic explaining what changed, why, "
    "and what was learned. "
    "opinion_plan_ar: 2-5 sentences in Egyptian Arabic, first person, titled "
    "towards the owner: your honest opinion of today's results per timeframe "
    "and the concrete new thing you will try tomorrow and why. "
    "inject_genomes: up to 3 new genome designs to test, "
    "each {\"tools\": {<tool>: {<param>: <number>}}, \"tf\": \"15m\", "
    "\"entry_min\": 3.0, \"stop_atr\": 2.0, \"target_atr\": 3.0, \"size_pct\": 0.1}. "
    "Valid tools: ema_trend, rsi, macd, bollinger, stoch, adx, obv, roc, news. "
    "Be honest about losses. Never claim guaranteed profits."
)


def _fallback_note(summary):
    stats = summary["stats"]
    parts = []
    for tf, s in stats.items():
        parts.append("%s: رصيد %.2f$، %d صفقة (نجاح %.1f%%)"
                     % (tf, s["balance"], s["trades"], s["winrate"]))
    return ("ملاحظة آلية (تعذّر الوصول لنموذج الذكاء الاصطناعي اليوم): "
            + " — ".join(parts)
            + ". التطوير الجيني استمر كالمعتاد وسيُراجع غداً.")


def _fallback_opinion(summary):
    stats = summary["stats"]
    best_tf = max(stats.items(), key=lambda kv: kv[1]["balance"])[0]
    return ("رأيي (آلي): أفضل فريم حالياً هو %s. خطة بكرة: الاستمرار في "
            "الانتقاء الجيني ومراجعة الأداء بالأرقام، وأي فريم يفشل في تحقيق "
            "أي صفقة رابحة ستقل حصته من الاستراتيجيات الجديدة." % best_tf)


def review(summary, headlines):
    """Return {"note_ar", "opinion_plan_ar", "inject_genomes", "llm_ok"}."""

    payload = {
        "model": DEFAULT_MODEL,
        "messages": [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": json.dumps(
                {"market": summary["market"], "stats": summary["stats"],
                 "genomes": summary["genomes"],
                 "recent_changes": summary["recent_changes"][-8:],
                 "headlines": headlines[:12]}, ensure_ascii=False)},
        ],
        "max_tokens": 3500,
        "temperature": 0.4,
    }
    api_url = os.environ.get("LLM_API_URL") or DEFAULT_API_URL
    api_key = os.environ.get("LLM_API_KEY") or ""
    model = os.environ.get("LLM_MODEL") or DEFAULT_MODEL
    payload["model"] = model

    def _once():
        headers = {"Content-Type": "application/json"}
        if api_key:
            headers["Authorization"] = "Bearer %s" % api_key
        req = urllib.request.Request(
            api_url, data=json.dumps(payload).encode("utf-8"),
            headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                status = r.status
                final_url = r.geturl()
                ctype = r.headers.get("Content-Type", "")
                raw = r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as he:
            body = he.read().decode("utf-8", "replace")[:300]
            raise RuntimeError("HTTP %s: %s" % (he.code, body))
        try:
            data = json.loads(raw)
        except json.JSONDecodeError:
            raise RuntimeError("http %s ctype=%r final=%r body=%r"
                               % (status, ctype, final_url, raw[:200]))
        choices = data.get("choices") or [{}]
        content = choices[0].get("message", {}).get("content") or ""
        m = re.search(r"\{.*\}", content, re.S)
        try:
            return json.loads(m.group(0) if m else content)
        except json.JSONDecodeError:
            raise RuntimeError("unparseable content, raw response: %r"
                               % (raw[:400],))

    def _once_get():
        # keyless plain-text GET backup (Pollinations): prompt in the path
        import urllib.parse
        prompt = (SYSTEM + "\n\nDATA:\n"
                  + payload["messages"][1]["content"]
                  + "\n\nReply with the JSON object only.")
        url = ("https://text.pollinations.ai/"
               + urllib.parse.quote(prompt)[:7000])
        with urllib.request.urlopen(url, timeout=90) as r:
            raw = r.read().decode("utf-8", "replace")
        m = re.search(r"\{.*\}", raw, re.S)
        try:
            return json.loads(m.group(0) if m else raw)
        except json.JSONDecodeError:
            raise RuntimeError("GET backup unparseable: %r" % (raw[:200],))

    try:
        try:
            parsed = _once()
        except Exception:
            parsed = _once_get()  # keyless GET backup before falling back
        note = parsed.get("note_ar") or ""
        if not isinstance(note, str) or not note.strip():
            raise ValueError("empty note")
        opinion = parsed.get("opinion_plan_ar") or ""
        if not isinstance(opinion, str) or not opinion.strip():
            opinion = _fallback_opinion(summary)
        seeds = parsed.get("inject_genomes") or []
        return {"note_ar": note.strip(), "opinion_plan_ar": opinion.strip(),
                "inject_genomes": seeds if isinstance(seeds, list) else [],
                "llm_ok": True}
    except Exception as e:  # noqa: BLE001 - fall back, never break the loop
        detail = ("%s: %s" % (type(e).__name__, str(e)))[:140]
        detail = detail.replace(api_key, "***") if api_key else detail
        note = _fallback_note(summary) + " (سبب التعذر: %s)" % detail
        return {"note_ar": note, "opinion_plan_ar": _fallback_opinion(summary),
                "inject_genomes": [], "llm_ok": False}
