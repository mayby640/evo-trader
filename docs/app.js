// Shared dashboard logic. No tokens, no secrets: it only reads public JSON
// from this Pages site. Controls go through a Cloudflare Worker proxy that
// holds the GitHub token as a secret and checks the owner passphrase.
// The prefilled GitHub issue links stay as a fallback path.
const REPO = "mayby640/evo-trader";
const PROXY = "https://evo-control.mahmouudelsayd640.workers.dev/cmd";
const MARKET_AR = {crypto: "كريبتو", forex: "فوركس"};
const TF_ORDER = ["5m", "15m", "1h", "4h", "1d"];

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s === undefined || s === null ? "" : s)
  .replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));

function money(v) {
  if (v === null || v === undefined) return "—";
  return Number(v).toLocaleString("en-US", {minimumFractionDigits: 2, maximumFractionDigits: 2}) + "$";
}
function signed(v) {
  if (v === null || v === undefined) return "—";
  const n = Number(v), cls = n > 0 ? "up" : (n < 0 ? "down" : "dim");
  return `<span class="${cls}">${n > 0 ? "+" : ""}${money(n)}</span>`;
}
function px(v) {
  if (v === null || v === undefined || v === "") return "—";
  const n = Number(v);
  if (!isFinite(n)) return String(v);
  const a = Math.abs(n);
  const d = a >= 1000 ? 2 : (a >= 100 ? 3 : (a >= 1 ? 4 : 5));
  return n.toFixed(d);
}
function pct(v) { return (v === null || v === undefined) ? "—" : Number(v).toFixed(1) + "%"; }
function sideTxt(s) {
  if (s === 1) return '<span class="up">شراء</span>';
  if (s === -1) return '<span class="down">بيع</span>';
  return '<span class="dim">لا إشارة</span>';
}
function confBar(v) {
  const n = Math.max(0, Math.min(99, Number(v) || 0));
  const color = n >= 70 ? "#31c48d" : (n >= 45 ? "#e3b341" : "#6b7793");
  return `<div class="conf"><div class="bar"><span style="width:${n}%;background:${color}"></span></div>
    <span style="font-size:12px;color:#93a0bd">${n}%</span></div>`;
}
function passGet() { try { return localStorage.getItem("evoPass") || ""; } catch (e) { return ""; } }
function passSet(v) { try { localStorage.setItem("evoPass", v); } catch (e) {} }

function toast(msg, kind) {
  let el = document.getElementById("ctlToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "ctlToast";
    el.style.cssText = "position:fixed;bottom:18px;left:50%;transform:translateX(-50%);z-index:9999;" +
      "padding:12px 18px;border-radius:10px;font-size:14px;max-width:92vw;text-align:center;" +
      "box-shadow:0 6px 24px rgba(0,0,0,.45);direction:rtl";
    document.body.appendChild(el);
  }
  const colors = {ok: ["#0f2e1c", "#3ddc84"], bad: ["#3a1414", "#ff7b72"], info: ["#14263a", "#79c0ff"]};
  const c = colors[kind] || colors.info;
  el.style.background = c[0];
  el.style.color = c[1];
  el.style.border = "1px solid " + c[1];
  el.textContent = msg;
  el.style.display = "block";
  if (kind !== "info") {
    clearTimeout(window.__ctlToastT);
    window.__ctlToastT = setTimeout(() => { el.style.display = "none"; }, 9000);
  }
}

// Sends an owner command to the Worker. The passphrase is asked once and kept
// in this browser only; it is never in the page source or the URL.
async function controlCmd(cmd, btn) {
  let pass = passGet();
  if (!pass) {
    pass = window.prompt("اكتب كلمة السر بتاعتك مرة واحدة (هتتخزن على الجهاز ده بس):");
    if (!pass) return;
  }
  if (btn) { btn.disabled = true; btn.dataset.old = btn.textContent; btn.textContent = "…"; }
  toast("باعت الأمر للسيرفر…", "info");
  try {
    const r = await fetch(PROXY, {
      method: "POST",
      headers: {"content-type": "application/json"},
      body: JSON.stringify({pass: pass, cmd: cmd}),
    });
    let j = {};
    try { j = await r.json(); } catch (e) {}
    if (r.ok) {
      passSet(pass);
      toast("✅ الأمر اتبعت — بيتنفذ في خلال ~30 ثانية. الصفحة هتتحدث لوحدها.", "ok");
      setTimeout(() => location.reload(), 45000);
    } else if (r.status === 401) {
      passSet("");
      toast("❌ كلمة السر غلط — مافيش أي تغيير حصل.", "bad");
    } else if (r.status === 429) {
      toast("⏳ محاولات كتير — استنى دقيقة وجرب تاني.", "bad");
    } else {
      toast("❌ " + (j.error || ("خطأ " + r.status)), "bad");
    }
  } catch (e) {
    toast("❌ مفيش اتصال بالسيرفر — استخدم زرار GitHub البديل.", "bad");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = btn.dataset.old || "تم"; }
  }
}

function issueLink(title, body) {
  return "https://github.com/" + REPO + "/issues/new?labels=control"
    + "&title=" + encodeURIComponent(title)
    + "&body=" + encodeURIComponent(body + "\n\n_(طلب من لوحة التحكم)_\n");
}
function duration(iso) {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (isNaN(t)) return "—";
  const mins = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (mins < 60) return mins + " د";
  const h = Math.floor(mins / 60), m = mins % 60;
  if (h < 24) return h + " س " + m + " د";
  return Math.floor(h / 24) + " ي " + (h % 24) + " س";
}
function elapsedStr(iso) {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (isNaN(t)) return "—";
  let sec = Math.max(0, Math.floor((Date.now() - t) / 1000));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), ss = sec % 60;
  const p2 = n => String(n).padStart(2, "0");
  return h > 0 ? h + ":" + p2(m) + ":" + p2(ss) : p2(m) + ":" + p2(ss);
}
function holdLeft(p) {
  const mh = Number(p.max_hold), hc = Number(p.hold_candles);
  if (!mh || isNaN(mh)) return null;
  const left = Math.max(0, mh - (isNaN(hc) ? 0 : hc));
  // GitHub bots count one "candle" per run (~15 min); the Cloudflare bot counts real candles of the timeframe
  const mins = Math.round(left * (p.tf_ms ? p.tf_ms / 60000 : 15));
  const h = Math.floor(mins / 60), m = mins % 60;
  return {left: left, approx: h > 0 ? h + ":" + String(m).padStart(2, "0") + " س" : m + " د"};
}
function startTicker() {
  if (window.__tick) clearInterval(window.__tick);
  const paint = () => document.querySelectorAll("[data-opened]").forEach(el => {
    el.textContent = elapsedStr(el.dataset.opened);
  });
  paint();
  window.__tick = setInterval(paint, 1000);
}

function pnlPct(u, qty) {
  if (u === null || u === undefined || !qty) return "—";
  const p = (Number(u) / Number(qty)) * 100;
  const cls = p > 0 ? "up" : (p < 0 ? "down" : "dim");
  return `<span class="${cls}">${p > 0 ? "+" : ""}${p.toFixed(2)}%</span>`;
}

const CAIRO_FMT = new Intl.DateTimeFormat("en-GB", {timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"});
// stored data stays UTC; display is always Cairo time
function srcTable(n) {
  const rows = (n.sources || []).map(x => `<tr><td dir="ltr">${esc(x.src)}</td><td>${x.n}</td><td>${x.n ? x.moved_pct + "%" : "—"}</td><td>${x.acc_pct != null ? x.acc_pct + "% (" + x.dir_n + ")" : "—"}</td><td>${x.duels_w}/${x.duels_l}</td><td><b>${x.w}</b></td></tr>`).join("");
  const trows = (n.types || []).map(x => `<tr><td>${({hack:"هاك",regulation:"قانون وتنظيم",listing:"إدراج",macro:"بيانات اقتصادية",general:"كلام عام"})[x.k] || esc(x.k)}</td><td>${x.n}</td><td>${x.n ? x.moved_pct + "%" : "—"}</td><td>${x.acc_pct != null ? x.acc_pct + "% (" + x.dir_n + ")" : "—"}</td><td><b>${x.w}</b></td></tr>`).join("");
  const rec = (n.impact_recent || []).slice(0, 4).map(i => `<li dir="auto">${esc(i.src)} · ${esc((i.t || "").slice(0, 70))} · ${Object.entries(i.s || {}).map(([k, v]) => k.replace("USDT", "").replace("=X", "") + " " + v).join(" ") || "بدون رمز"} → حركة ${Object.values(i.ret || {}).join("/")}% · أثر ${i.impact} ${i.ok === true ? "✓ اتجاه صح" : i.ok === false ? "✗ اتجاه غلط" : ""}</li>`).join("");
  return `<div class="dim" style="font-size:12px;margin-top:6px">مصادر الأخبار (قياس أثرها على السعر بعد ساعة، الوزن 0.3 لحد 10 عينات ثم يزيد بالدليل، 0 = متجاهَل): مسجّل ${n.impact_total || 0} خبر، ${n.impact_pending || 0} لسه بيتقاس</div>
  ${rows ? `<table style="font-size:12px;width:100%"><tr class="dim"><th>المصدر</th><th>عينات</th><th>حرّك السعر</th><th>اتجاه صح</th><th>مواجهات</th><th>الوزن</th></tr>${rows}</table>` : ""}
  ${trows ? `<table style="font-size:12px;width:100%"><tr class="dim"><th>نوع الخبر</th><th>عينات</th><th>حرّك السعر</th><th>اتجاه صح</th><th>الوزن</th></tr>${trows}</table>` : ""}
  ${rec ? `<ul class="dim" style="font-size:12px;margin:4px 0 0;padding-inline-start:18px">${rec}</ul>` : ""}`;
}
function filtBox(m) {
  const f = m.filt; if (!f) return "";
  const nm = {news: "فيتو الأخبار", event: "حدث مجدول", corr: "حد الصفقات المرتبطة"};
  const rows = (f.by || []).map(x => `<tr><td>${nm[x.f] || esc(x.f)}</td><td>${x.n}</td><td>${x.avg_cf_pct}%</td><td>${x.saved_pct}%</td></tr>`).join("");
  const d = f.day || {}; const tags = Object.entries(f.attrib || {}).filter(([k]) => /^(news|leader|event):/.test(k)).map(([k, v]) => `<tr dir="ltr"><td>${esc(k)}</td><td>${v.n}</td><td>${v.n ? Math.round(100 * v.w / v.n) : 0}%</td><td>${v.n ? (v.pnl / v.n).toFixed(2) : "0"}%</td></tr>`).join("");
  const ev = (f.ev_next || []).map(e => `<li dir="auto">${esc(e.c)} · ${esc(e.t)} · ${ts(e.ts)}</li>`).join("");
  return `<div class="card" style="margin-top:8px;padding:8px 10px"><b>الفلاتر اللينة (تقلل وتوزن، مش بتقفل)</b>
    <div class="dim" style="font-size:12px">النهاردة: إشارات ${d.cand || 0} · اتمنع ${d.blk || 0} · تخطي الحد الأدنى للنشاط ${d.bypass || 0} (لو المنع زاد عن 60% بعد 12 إشارة الفلاتر بتبقى ترجيح بس)${f.tune ? " · ترجيح الأخبار " + f.tune.boost + " · القائد " + f.tune.beta : ""}</div>
    ${rows ? `<table style="font-size:12px;width:100%"><tr class="dim"><th>الفلتر</th><th>اتقاس</th><th>متوسط العائد لو دخل</th><th>وفّر خسارة</th></tr>${rows}</table>` : `<div class="dim" style="font-size:12px">القياس بعد ساعة من أول منع.</div>`}
    ${tags ? `<table style="font-size:12px;width:100%"><tr class="dim"><th>عامل وقت الدخول</th><th>صفقات</th><th>كسب</th><th>متوسط</th></tr>${tags}</table>` : ""}
    ${ev ? `<div class="dim" style="font-size:12px">أحداث قادمة:</div><ul class="dim" style="font-size:12px;margin:2px 0;padding-inline-start:18px">${ev}</ul>` : ""}</div>`;
}
function assessBox(n) {
  if (!n) return "";
  const a = n.assess;
  if (!a) return `<div class="card" style="margin-top:8px;padding:8px 10px"><b>تقييم الذكاء الاصطناعي (كل 10 دقايق)</b><div class="dim" style="font-size:12px">لسه ما اشتغلش.</div></div>`;
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(a.ts)) / 60000));
  const logs = (n.log || []).slice(-3).reverse().map(l => `<li>${ts(l.ts)} · ${esc((l.symbols || []).join("، "))} · ${l.lifted ? "رفع حظر" : "حظر"} · ${esc(l.reason || "")}</li>`).join("");
  const st = n.stats || {}; const prov = Object.entries(st).map(([k, v]) => k + " " + (v.ok || 0) + " نجاح/" + (v.err || 0) + " فشل").join(" · ");
  return `<div class="card" style="margin-top:8px;padding:8px 10px"><b>تقييم الذكاء الاصطناعي (كل 10 دقايق)</b>
    <span class="pill ${a.ok ? "on" : "off"}">${a.ok ? "شغال" : "فشل آخر تقييم"}</span>
    <div style="font-size:13px;margin-top:4px">${esc(a.view || "—")}</div>
    <div class="dim" style="font-size:12px;margin-top:4px">آخر تقييم من ${mins} دقيقة · المصدر ${esc(a.provider || "?")} · شاف ${a.seen != null ? a.seen : "?"} رمز${a.blind && a.blind.length ? " · مش شايف: " + esc(a.blind.join("، ")) : ""}</div>
    <div class="dim" style="font-size:12px">مزاج الأخبار (تقييم الـLLM لكل رمز، مؤشر واحد جوه الجينومات جنب الفنّي): ${n.mood_n ? (n.mood && n.mood.length ? n.mood.map(m => esc(m.symbol.replace("USDT", "").replace("=X", "")) + " " + (m.score > 0 ? "+" : "") + m.score).join(" · ") : "كل الرموز 0 (مفيش خبر مؤثر)") : "لسه ما اتحسبش"}</div>
    <div class="dim" style="font-size:12px">مكالمات اليوم ${n.ai_calls_today != null ? n.ai_calls_today : "?"} من ${n.cap || 300}${prov ? " · " + esc(prov) : ""}</div>
    ${srcTable(n)}
    ${logs ? `<ul class="dim" style="font-size:12px;margin:4px 0 0;padding-inline-start:18px">${logs}</ul>` : ""}
  </div>`;
}

function ts(iso) {
  if (!iso) return "—";
  const s = /(Z|[+-]\d\d:?\d\d)$/.test(iso) ? iso : iso + "Z";
  const d = new Date(s);
  if (isNaN(d)) return iso;
  const p = {};
  CAIRO_FMT.formatToParts(d).forEach(x => { p[x.type] = x.value; });
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

let VAR = "v4";
function dp(path) { return VAR ? path.replace("data/", "data/" + VAR + "/") : path; }
function hp(key) { return "#" + key; }
const CF_BASE = "https://evo-cfbot.mahmouudelsayd640.workers.dev/dash?market=";
let __cf = {};
async function cfDash(m) {
  m = m || "crypto";
  const c = __cf[m];
  if (c && Date.now() - c.t < 4000) return c.d;
  const r = await fetch(CF_BASE + m + "&t=" + Date.now(), {cache: "no-store"});
  if (!r.ok) throw new Error("cf dash " + r.status);
  const d = await r.json(); if (d.missing) throw new Error("cf dash missing");
  __cf[m] = {t: Date.now(), d: d}; return d;
}
async function getJSON(path) {
  if (VAR === "v4") {
    if (path === "data/latest.json") {
      const c = await cfDash("crypto"); let f = null;
      try { f = await cfDash("forex"); } catch (e) {}
      return {generated: c.generated, start_balance: 1000, markets: {crypto: c.summary, forex: f ? f.summary : {market: "forex", missing: true}}};
    }
    if (path === "data/history.json") {
      const c = await cfDash("crypto"); let f = null;
      try { f = await cfDash("forex"); } catch (e) {}
      const by = {};
      for (const p of (c.history || [])) { const k = p.ts.slice(0, 16); by[k] = Object.assign(by[k] || {ts: p.ts}, p); }
      for (const p of ((f && f.history) || [])) { const k = p.ts.slice(0, 16); by[k] = Object.assign(by[k] || {ts: p.ts}, p); }
      let old = []; try { const r = await fetch(dp("data/history.json") + "?t=" + Date.now(), {cache: "no-store"}); if (r.ok) old = await r.json(); } catch (e) {}
      const firstLive = Object.keys(by).sort()[0] || "9";
      for (const p of old) { const k = p.ts.slice(0, 16); if (k < firstLive) by[k] = {ts: p.ts, crypto: p.crypto, forex: p.forex}; }
      return Object.keys(by).sort().map(k => by[k]);
    }
    if (path === "data/trades-crypto.json") { const d = await cfDash("crypto"); return d.ledger || []; }
    if (path === "data/trades-forex.json") { try { const d = await cfDash("forex"); return d.ledger || []; } catch (e) { return []; } }
    if (path.indexOf("data/trades-") === 0) return [];
  }
  path = dp(path);
  const r = await fetch(path + "?t=" + Date.now(), {cache: "no-store"});
  if (!r.ok) throw new Error(path + " " + r.status);
  return r.json();
}

function drawChart(el, hist, keys) {
  const W = 800, H = 200, pad = 44;
  if (!el) return;
  if (!hist || !hist.length) {
    el.innerHTML = `<text x="16" y="100" fill="#93a0bd" font-size="13">لا توجد نقاط بعد — يبدأ المنحنى بعد أول تحديث</text>`;
    return;
  }
  const vals = [];
  for (const p of hist) for (const k of keys) if (p[k] != null) vals.push(Number(p[k]));
  if (!vals.length) return;
  let min = Math.min(...vals), max = Math.max(...vals);
  if (min === max) { min -= 5; max += 5; }
  const padY = (max - min) * 0.12; min -= padY; max += padY;
  const x = i => pad + (W - 2 * pad) * (hist.length === 1 ? 0.5 : i / (hist.length - 1));
  const y = v => H - pad - (H - 2 * pad) * ((v - min) / (max - min));
  const colors = {crypto: "#5b8cff", forex: "#31c48d"};
  let out = `<line x1="${pad}" y1="${H - pad}" x2="${W - pad}" y2="${H - pad}" stroke="#26314f"/>
    <line x1="${pad}" y1="${pad}" x2="${pad}" y2="${H - pad}" stroke="#26314f"/>
    <text x="${W - pad}" y="${H - 8}" fill="#93a0bd" font-size="15" text-anchor="end" direction="ltr">${esc(ts(hist[0].ts))} (القاهرة) →</text>
    <text x="8" y="${pad + 4}" fill="#93a0bd" font-size="16" text-anchor="start" direction="ltr">${Math.round(max)}$</text>
    <text x="8" y="${H - pad}" fill="#93a0bd" font-size="16" text-anchor="start" direction="ltr">${Math.round(min)}$</text>`;
  for (const k of keys) {
    const pts = hist.map((p, i) => (p[k] == null ? null : [x(i), y(Number(p[k]))])).filter(Boolean);
    if (!pts.length) continue;
    out += `<polyline fill="none" stroke="${colors[k] || "#5b8cff"}" stroke-width="2" stroke-linejoin="round"
      points="${pts.map(p => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ")}"/>`;
    const last = pts[pts.length - 1];
    out += `<circle cx="${last[0]}" cy="${last[1]}" r="3.5" fill="${colors[k] || "#5b8cff"}"/>`;
  }
  el.innerHTML = out;
}

function baseOf(m, startBalance) {
  const sb = Number(startBalance || 1000);
  const n = m && m.accounts ? Object.keys(m.accounts).length : 0;
  return sb * (n || 1);
}
function marketCard(key, m, startBalance) {
  if (!m || m.missing) {
    return `<div class="card"><h2>${MARKET_AR[key]}</h2><div class="dim">لا توجد حالة بعد</div></div>`;
  }
  const pnl = m.equity - baseOf(m, startBalance);
  return `<div class="card">
    <h2>${MARKET_AR[key]} <span class="pill ${m.paused ? "off" : "on"}">${m.paused ? "متوقف" : "يعمل"}</span></h2>
    <div class="big">${money(m.equity)}</div>
    <div class="dim" style="font-size:12.5px">الرصيد الوهمي الإجمالي · ${signed(pnl)} عن رأس المال</div>
    <div class="row"><span class="dim">محقق / غير محقق</span><span>${money(m.balance)} / ${signed(m.unrealized)}</span></div>
    <div class="row"><span class="dim">صفقات مفتوحة</span><span>${m.open_positions}</span></div>
    <div class="row"><span class="dim">صفقات مغلقة</span><span>${m.trades} (${pct(m.winrate)} ربح)</span></div>
    <div class="row"><span class="dim">دورات التشغيل</span><span>${m.runs}</span></div>
    <a class="btn go" href="${hp(key)}">تفاصيل ${MARKET_AR[key]} ←</a>
  </div>`;
}

async function renderOverview() {
  const latest = await getJSON("data/latest.json");
  const hist = await getJSON("data/history.json").catch(() => []);
  $("#gen").textContent = ts(latest.generated) + " (بتوقيت القاهرة)";
  const markets = latest.markets || {};
  const cards = ["crypto", "forex"].map(k => marketCard(k, markets[k], latest.start_balance)).join("");
  $("#view").innerHTML = `<div class="grid">${cards}</div>
    <div class="card">
      <h2>منحنى الرصيد <span class="pill">Equity curve</span></h2>
      <svg class="chart" id="chart" viewBox="0 0 800 200" preserveAspectRatio="none"></svg>
      <div class="legend">
        <span><span class="dot" style="background:#5b8cff"></span>كريبتو</span>
        <span><span class="dot" style="background:#31c48d"></span>فوركس</span>
      </div>
    </div>`;
  drawChart($("#chart"), hist, ["crypto", "forex"]);
}

function tfSection(market, tf, a) {
  const sig = a.signals || [];
  const sigRows = sig.length
    ? sig.map(s => `<tr>
        <td>${esc(s.symbol)}</td>
        <td>${sideTxt(s.side)}</td>
        <td>${confBar(s.confidence)}</td>
        <td>${s.score}</td>
        <td>${px(s.price)}</td>
        <td style="white-space:normal">${esc((s.agreeing || []).join(", ")) || '<span class="dim">—</span>'}</td>
        <td style="white-space:normal;font-size:12px" class="${s.reason === "دخل" ? "" : "dim"}">${esc(s.reason || "—")}</td>
      </tr>`).join("")
    : `<tr><td colspan="7" class="dim">لا إشارات مسجّلة بعد — تُسجَّل مع أول دورة تشغيل بعد النشر</td></tr>`;
  const positions = (a.positions || []);
  const posRows = positions.length ? positions.map(p => `<tr>
      <td>${esc(p.symbol)}</td><td>${sideTxt(p.side)}</td>
      <td>${money(p.qty_usd)}</td><td>${px(p.entry)}</td>
      <td dir="ltr" data-live-price="${esc(p.symbol)}">${px(p.price)}</td>
      <td dir="ltr" data-live-pnl="${esc(p.symbol)}" data-side="${p.side}" data-entry="${p.entry}" data-qty="${p.qty_usd}">${signed(p.unrealized)}</td><td>${pnlPct(p.unrealized, p.qty_usd)}</td>
      <td>${duration(p.opened)}</td>
      <td><button class="btn warn" onclick="controlCmd('/close ${market} ${tf} ${esc(p.symbol)}', this)">إغلاق بسعر السوق</button></td>
    </tr>`).join("") : `<tr><td colspan="9" class="dim">لا صفقات مفتوحة على هذا الإطار</td></tr>`;

  const toggle = a.paused
    ? `<button class="btn go" onclick="controlCmd('/resume ${market} ${tf}', this)">▶ تشغيل</button>`
    : `<button class="btn warn" onclick="controlCmd('/pause ${market} ${tf}', this)">⏸ إيقاف</button>`;

  return `<div class="card" id="tf-${tf}">
    <div class="tfhead">
      <h2 style="margin:0">إطار <span dir="ltr">${esc(tf)}</span> <span class="pill ${a.paused || a.guard ? "off" : "on"}">${a.paused ? "متوقف" : (a.guard ? "حارس المخاطر: " + esc(a.guard.reason) : "يعمل")}</span></h2>${a.guard ? `<div class="dim" style="font-size:12.5px">${esc(a.guard.detail)} · لا دخول جديد${a.guard.until ? " حتى " + ts(a.guard.until) : " حتى تضغط تشغيل"}</div>` : ""}
      <div>${toggle}</div>
    </div>
    <div class="tfstats" style="margin-top:8px">
      <span>الرصيد <b>${money(a.balance)}</b></span>
      <span>الربح المحقق <b>${signed(a.pnl_total)}</b></span>
      <span>مفتوحة <b>${a.open}</b></span>
      <span>مغلقة <b>${a.trades}</b></span>
      <span>نسبة الربح <b>${pct(a.winrate)}</b></span>
      <span>البطل <b>${a.champion ? esc(a.champion.id) + " (جيل " + a.champion.gen + ")" : "—"}</b></span>
    </div>
    <h2 style="margin-top:16px;font-size:14px">الفرص والإشارات <span class="pill">Signals</span></h2>
    <div class="muted" style="margin:-4px 0 8px">الثقة محسوبة من قوة الإشارة نسبة إلى حد الدخول (٦٠٪ = عند الحد تماماً، وأعلى يعني إشارة أقوى).</div>
    <div class="tablewrap"><table>
      <tr><th>الرمز</th><th>الإشارة</th><th>الثقة</th><th>القوة</th><th>السعر</th><th>الأدوات المتفقة</th><th>سبب عدم الدخول</th></tr>
      ${sigRows}
    </table></div>
    <div class="muted" style="margin-top:10px">صفقات هذا الإطار المفتوحة (${positions.length}) تظهر في جدول السوق بالأعلى مع زر «إغلاق الآن»، وسجل هذا الإطار داخل سجل السوق الكامل تحته.</div>
  </div>`;
}

function decisionsCard(market, decisions) {
  const rows = (decisions || []).slice().reverse().slice(0, 40).map(d => {
    const isEntry = d.kind === "entry";
    const pnl = (d.pnl === undefined || d.pnl === null) ? "" : signed(d.pnl);
    return `<tr>
      <td style="white-space:nowrap">${ts(d.ts)}</td>
      <td>${isEntry ? '<span class="up">دخول</span>' : '<span class="down">خروج</span>'}</td>
      <td dir="ltr">${esc(d.tf)}</td>
      <td>${esc(d.symbol)}</td>
      <td>${sideTxt(d.side)}</td>
      <td>${d.qty_usd != null ? money(d.qty_usd) : "—"}</td>
      <td style="white-space:normal;max-width:520px">${esc(d.why || "")}</td>
      <td dir="ltr">${esc(d.genome || "")}${d.gen !== undefined && d.gen !== null ? " (g" + d.gen + ")" : ""}</td>
      <td>${pnl}</td>
    </tr>`;
  }).join("");
  return `<div class="card">
    <h2>ليه دخلت وليه خرجت <span class="pill">Decision log ${(decisions || []).length}</span></h2>
    <div class="muted">سجل دائم لكل قرار: سبب الدخول (قوة الإشارة، حد الدخول، الأدوات المتفقة، الجينوم) وسبب الخروج (وقف/هدف/مدة/يدوي) والصافي بعد التكاليف. يُحفظ كبيانات تدريب.</div>
    <div class="tablewrap" style="margin-top:10px"><table>
      <tr><th>الوقت (القاهرة)</th><th>النوع</th><th>الإطار</th><th>الرمز</th><th>الاتجاه</th><th>المبلغ</th><th>المنطق / السبب</th><th>الجينوم</th><th>الصافي</th></tr>
      ${rows || '<tr><td colspan="8" class="dim">لا قرارات مسجّلة بعد — يبدأ التسجيل مع أول دورة تشغيل بعد النشر</td></tr>'}
    </table></div>
  </div>`;
}

function historyTable(ledger) {
  if (!ledger || !ledger.length) {
    return `<div class="dim" style="padding:10px 0">لا صفقات مغلقة بعد. السجل لا يُحذف أبداً — كل صفقة مغلقة تُضاف إليه.</div>`;
  }
  const rows = ledger.slice().reverse().map(t => `<tr>
      <td>${esc(t.tf)}</td><td>${esc(t.symbol)}</td><td>${sideTxt(t.side)}</td>
      <td>${t.qty_usd != null ? money(t.qty_usd) : "—"}</td><td>${px(t.entry)}</td><td>${px(t.exit)}</td><td>${signed(t.pnl)}</td>
      <td>${pct(t.pnl_pct)}</td><td>${esc(t.reason)}</td>
      <td>${ts(t.opened)}</td><td>${ts(t.closed)}</td>
    </tr>`).join("");
  return `<div class="tablewrap"><table>
      <tr><th>الإطار</th><th>الرمز</th><th>الاتجاه</th><th>المبلغ</th><th>الدخول</th><th>الخروج</th><th>الربح</th><th>%</th><th>السبب</th><th>فُتحت (القاهرة)</th><th>أُغلقت (القاهرة)</th></tr>
      ${rows}
    </table></div>`;
}

function marketBlock(market, m, ledger, startBalance) {
  const base = baseOf(m, startBalance);
  const nAcc = m.accounts ? Object.keys(m.accounts).length : 0;
  const wins = (ledger || []).filter(t => Number(t.pnl) > 0).length;
  const losses = (ledger || []).filter(t => Number(t.pnl) < 0).length;
  const closed = wins + losses;
  const wr = closed ? (wins / closed) * 100 : null;
  const pos = m.positions || [];
  const posRows = pos.length ? pos.map(p => `<tr>
      <td><span dir="ltr">${esc(p.tf)}</span></td>
      <td>${esc(p.symbol)}</td><td>${sideTxt(p.side)}</td>
      <td>${money(p.qty_usd)}</td><td>${px(p.entry)}</td>
      <td dir="ltr" data-live-price="${esc(p.symbol)}">${px(p.price)}</td>
      <td dir="ltr" data-live-pnl="${esc(p.symbol)}" data-side="${p.side}" data-entry="${p.entry}" data-qty="${p.qty_usd}">${signed(p.unrealized)}</td><td>${pnlPct(p.unrealized, p.qty_usd)}</td>
      <td dir="ltr" style="font-variant-numeric:tabular-nums" data-opened="${esc(p.opened || "")}">${elapsedStr(p.opened)}</td>
      <td dir="ltr" style="font-variant-numeric:tabular-nums">${(() => {const h = holdLeft(p); return h ? h.left + " دورة (~" + h.approx + ")" : '<span class="dim">—</span>';})()}</td>
      <td style="white-space:nowrap">
        <button class="btn warn" onclick="controlCmd('/close ${market} ${esc(p.tf)} ${esc(p.symbol)}', this)">إغلاق الآن</button>
        
        <a class="dim" style="font-size:11.5px;margin-inline-start:6px" href="${issueLink("إغلاق " + p.symbol + " — " + market + " " + p.tf, "/close " + market + " " + p.tf + " " + p.symbol)}" target="_blank" rel="noopener">GitHub</a>
      </td>
    </tr>`).join("") : `<tr><td colspan="11" class="dim">لا صفقات مفتوحة الآن في هذا السوق</td></tr>`;

  return `<div class="card" id="market-${market}">
    <h2>سوق ${MARKET_AR[market]} <span class="pill">${MARKET_AR[market]} market</span> <span class="pill" id="livebadge">…</span></h2>
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:18px;flex-wrap:wrap;margin:6px 0 14px">
      <div>
        <div class="dim" style="font-size:12.5px">الرصيد الأساسي (رأس المال الابتدائي)</div>
        <div style="font-size:22px;font-weight:700;margin-top:2px">${money(base)}</div>
        <div class="dim" style="font-size:12px">${money(startBalance || 1000)} × ${nAcc} إطار زمني</div>
      </div>
      <div style="text-align:left">
        <div class="dim" style="font-size:12.5px">كل الوقت — صفقات مغلقة</div>
        <div style="font-size:18px;font-weight:700;margin-top:2px" dir="ltr">
          <span class="up">Wins ${wins}</span> <span class="dim">|</span> <span class="down">Losses ${losses}</span>
        </div>
        <div class="dim" style="font-size:12px">${closed ? "نسبة الربح " + pct(wr) : "لا صفقات مغلقة بعد"}</div>
      </div>
    </div>

    <h2 style="margin-top:4px;font-size:14px">الصفقات المفتوحة في ${MARKET_AR[market]} — كل الإطارات <span class="pill">Open ${pos.length}</span></h2>
    <div class="tablewrap"><table>
      <tr><th>الإطار</th><th>الرمز</th><th>الاتجاه</th><th>مبلغ الدخول</th><th>سعر الدخول</th><th>السعر الآن</th><th>الربح/الخسارة</th><th>%</th><th>المدة (حي)</th><th>المتبقي</th><th></th></tr>
      ${posRows}
    </table></div>
    <div class="muted" style="margin-top:8px">
      <b>المدة:</b> عدّاد حي يعمل كل ثانية (ساعة:دقيقة:ثانية) منذ لحظة الدخول.
      <b>المتبقي:</b> عدد الدورات المتبقية قبل الإغلاق التلقائي بسبب انتهاء المدة (max_hold من الجينوم)، والوقت التقريبي جنبه محسوب على ~15 دقيقة للدورة — البوت بيعدّ <b>دورات تشغيل</b> مش ساعات، فالرقم تقريبي.
    </div>
    <div class="note" style="margin-top:10px">
      <b>فرق الإغلاق المبكر بين كريبتو وفوركس:</b>
      <br>• <b>السعر:</b> كريبتو = سعر Binance الحي 24/7. فوركس = سعر Yahoo، وفي الويكند السوق مقفول فالسعر بيكون آخر سعر الجمعة — يعني «إغلاق الآن» على فوركس نهاية الأسبوع يحقق الربح/الخسارة على سعر قديم مش سعر حقيقي. لو السعر مش متاح أصلاً، الإغلاق بيترفض ومفيش أي تغيير في الدفتر.
      <br>• <b>العمولة:</b> تُخصم ذهاب وعودة عند الإغلاق: كريبتو 0.1% لكل جهة (0.24$ على صفقة 120$)، فوركس 0.02% لكل جهة (0.048$ على صفقة 120$). يعني إغلاق كريبتو أغلى 5 أضعاف.
      <br>• <b>تمديد المدة:</b> زر «+ تمديد» بيزوّد 96 دورة (~24 ساعة على إيقاع 15 دقيقة للدورة) على الحد الأقصى للصفقة، فالصفقة تفضل مفتوحة أطول بدل ما تتقفل بالوقت. وعدّاد «المتبقي» بيتحدّث بعد التمديد.
      <br>• <b>الأزرار:</b> بتشتغل من الصفحة نفسها. أول مرة بتدخل «كلمة السر» بتاعتك مرة واحدة وبتتخزن على الجهاز ده بس — الصفحة نفسها مفيهاش أي توكن. الأمر بيوصل للسيرفر ويتنفذ في خلال ~30 ثانية، والصفحة بتتحدث لوحدها بعدها. كلمة السر الغلط مابتعملش أي تغيير. لو حصلت مشكلة، فيه زرار «GitHub» بديل.
      <br>• <b>السبريد/الانزلاق:</b> غير محسوب في السوقين — العمولة الثابتة هي كل التكلفة، فنتائج فوركس الورقية متفائلة شوية.
    </div>
    <div class="note" style="margin-top:10px">
      <b>لو أغلقت الصفقة الآن وهي رابحة:</b> تُغلق بسعر السوق الحالي فوراً، ويُضاف الربح (أو الخسارة) إلى رصيد الإطار الوهمي،
      ويتوقف وقف الخسارة والهدف الخاص بالبوت عن هذه الصفقة، ويتحرر مكانها لدخول جديد. والسجل يحتفظ بالصفقة كاملة.
    </div>

    <details class="note" style="margin-top:10px">
      <summary style="cursor:pointer"><b>نموذج التكلفة الواقعي — إيه اللي محسوب فعلاً</b></summary>
      <div style="margin-top:8px;line-height:1.9">
        • <b>سبريد:</b> كريبتو = bid/ask حقيقي من Binance (الشراء على ask والبيع على bid). فوركس = فروق نموذجية لكل زوج (EURUSD 0.8 نقطة، GBPUSD 1.2، USDJPY 0.8، AUDUSD 1.0، USDCAD/USDCHF 1.4، NZDUSD/EURGBP 1.6)، نصها على الدخول ونصها على الخروج.
        <br>• <b>انزلاق:</b> كريبتو 1 نقطة أساس دخول و2 خروج · فوركس 0.2 نقطة دخول و0.5 خروج.
        <br>• <b>عمولة:</b> كريبتو 0.1% لكل جهة · فوركس 0 (السبريد هو التكلفة، زي حساب ستاندرد).
        <br>• <b>سواب فوركس:</b> بيتحسب لكل rollover (21:00 UTC) والصفقة مفتوحة، بجدول نقاط لكل زوج واتجاه، والأربعاء 3×.
        <br>• <b>السوق المقفول:</b> فوركس مقفول من الجمعة 21:00 UTC للأحد 22:00 UTC — مفيش دخول ولا تنفيذ ولا إغلاق يدوي على سعر قديم.
        <br>• <b>«الربح/الخسارة»</b> في الجدول = صافي اللي هتاخده لو أقفلت الآن بعد السبريد والانزلاق والعمولة والسواب. عمود «حي» بيتحدث لحظياً من البث المباشر وقبل خصم تكاليف الإغلاق (تقديري).
      </div>
    </details>
    <h2 style="margin-top:18px;font-size:14px">سجل ${MARKET_AR[market]} الكامل — كل الصفقات الرابحة والخاسرة <span class="pill">${(ledger || []).length} صفقة</span></h2>
    <div class="muted" style="margin:-4px 0 8px">كل صفقة مغلقة تُسجَّل هنا نهائياً، حتى بعد إعادة ضبط الرصيد. الأحدث أولاً.</div>
    ${historyTable(ledger)}
  </div>`;
}

async function renderMarket(market) {
  const latest = await getJSON("data/latest.json");
  const hist = await getJSON("data/history.json").catch(() => []);
  const ledger = await getJSON("data/trades-" + market + ".json").catch(() => []);
  const m = (latest.markets || {})[market];
  $("#gen").textContent = ts(latest.generated) + " (بتوقيت القاهرة)";
  if (!m || m.missing) { $("#view").innerHTML = '<div class="card dim">لا توجد حالة بعد لهذا السوق.</div>'; return; }

  const acc = m.accounts || {};
  const tfs = Object.keys(acc).sort((a, b) => TF_ORDER.indexOf(a) - TF_ORDER.indexOf(b));
  const pnl = m.equity - baseOf(m, latest.start_balance);
  const head = `<div class="grid">
    <div class="card"><h2>${MARKET_AR[market]} <span class="pill ${m.paused ? "off" : "on"}">${m.paused ? "متوقف كلياً" : "يعمل"}</span></h2>
      <div class="big">${money(m.equity)}</div>
      <div class="dim" style="font-size:12.5px">${signed(pnl)} عن رأس المال · ${m.open_positions} صفقة مفتوحة · ${m.trades} مغلقة</div>
      <div style="margin-top:8px">
        <button class="btn ${m.paused ? "go" : "warn"}" onclick="controlCmd('/${m.paused ? "resume" : "pause"} ${market}', this)">${m.paused ? "▶ تشغيل الكل" : "⏸ إيقاف الكل"}</button>
        <span class="dim" style="font-size:12px">حارس المخاطر: خسارة يومية ${m.limits ? m.limits.daily_loss_pct : 3}% · ${m.limits ? m.limits.consec_losses : 4} خسائر متتالية (إيقاف ${m.limits ? m.limits.cooldown_h : 6} ساعات) · هبوط ${m.limits ? m.limits.drawdown_pct : 10}% من القمة (يدوي)${m.guard && m.guard.length ? " · مفعّل: " + esc(m.guard.join(", ")) : ""}</span>
        <div class="dim" style="font-size:12px;margin-top:4px">حارس الأخبار: ${m.news ? (m.news.blocks.length ? m.news.blocks.map(b => esc(b.symbol) + " (" + esc(b.reason) + " · محظور من " + ts(b.since) + " · ينتظر قرار الـLLM لرفعه)").join(" · ") : "لا حظر حالياً") + " · عناوين جديدة آخر فحص " + m.news.fetched : "لم يعمل بعد"}</div>
        ${assessBox(m.news)}${filtBox(m)}
      </div>
    </div>
    <div class="card"><h2>منحنى الرصيد <span class="pill">Equity</span></h2>
      <svg class="chart" id="chart" viewBox="0 0 800 200" preserveAspectRatio="none"></svg>
      <div class="legend"><span><span class="dot" style="background:#5b8cff"></span>${MARKET_AR[market]}</span>
      <span id="chartinfo"></span></div>
    </div>
  </div>`;

  const sections = tfs.map(tf => {
    const a = Object.assign({}, acc[tf]);
    a.positions = (m.positions || []).filter(p => p.tf === tf);
    return tfSection(market, tf, a);
  }).join("");

  $("#view").innerHTML = head + marketBlock(market, m, ledger, latest.start_balance)
    + decisionsCard(market, m.decisions) + sections;
  startTicker();
  startLive(market, m.positions || []);
  drawChart($("#chart"), hist, [market]);
  const lastP = hist.length ? hist[hist.length - 1] : null;
  if (lastP) $("#chartinfo").textContent = `${hist.length} نقطة · آخر قيمة ${money(lastP[market])}`;
}

const BINANCE_WS = "wss://stream.binance.com:9443/stream?streams=";

function startLive(market, positions) {
  if (window.__ws) { try { window.__ws.close(); } catch (e) {} window.__ws = null; }
  if (window.__liveTick) { clearInterval(window.__liveTick); window.__liveTick = null; }
  const badge = document.getElementById("livebadge");
  const crypto = positions.filter(p => /USDT$/.test(p.symbol));
  if (market !== "crypto" || !crypto.length) {
    if (badge) {
      badge.textContent = market === "forex"
        ? "سعر متأخر — الفوركس مالوش بث مجاني"
        : "مفيش أسعار حية";
      badge.className = "pill";
    }
    return;
  }
  const streams = crypto.map(p => p.symbol.toLowerCase() + "@bookTicker").join("/");
  const prices = {};
  let lastTick = 0;
  try {
    const ws = new WebSocket(BINANCE_WS + streams);
    window.__ws = ws;
    ws.onmessage = (ev) => {
      try {
        const m = JSON.parse(ev.data);
        const d = m.data || m;
        if (d && d.s && d.b && d.a) {
          prices[d.s] = (Number(d.b) + Number(d.a)) / 2;
          lastTick = Date.now();
        }
      } catch (e) { /* ignore one bad frame */ }
    };
    ws.onerror = () => { if (badge) { badge.textContent = "البث الحي مش متاح"; badge.className = "pill off"; } };
  } catch (e) {
    if (badge) { badge.textContent = "البث الحي مش متاح"; badge.className = "pill off"; }
    return;
  }
  const paint = () => {
    if (badge) {
      if (lastTick) {
        const age = Math.round((Date.now() - lastTick) / 1000);
        badge.textContent = "أسعار حية · آخر تيك قبل " + age + " ث";
        badge.className = "pill on";
      } else {
        badge.textContent = "بنوصل بالبث الحي…";
        badge.className = "pill";
      }
    }
    document.querySelectorAll("[data-live-price]").forEach(el => {
      const v = prices[el.dataset.livePrice];
      if (v) el.textContent = px(v);
    });
    document.querySelectorAll("[data-live-pnl]").forEach(el => {
      const v = prices[el.dataset.livePnl];
      if (!v) return;
      const side = Number(el.dataset.side), entry = Number(el.dataset.entry), qty = Number(el.dataset.qty);
      const u = side * (v - entry) / entry * qty;
      el.innerHTML = signed(u) + ' <span class="dim" style="font-size:11px">حي</span>';
    });
  };
  window.__liveTick = setInterval(paint, 1000);
  paint();
}

function setActiveTab(view) {
  document.querySelectorAll("nav a[data-tab]").forEach(a => {
    a.classList.toggle("active", a.dataset.tab === view);
  });
}


async function renderCompare() {
  const d = await getJSON("data/compare.json");
  $("#gen").textContent = ts(d.generated) + " (بتوقيت القاهرة)";
  const lbl = {crypto: "كريبتو", forex: "فوركس"};
  const cls = v => (v > 0 ? "pos" : v < 0 ? "neg" : "");
  const blocks = Object.keys(d.markets).map(m => {
    const rows = Object.entries(d.markets[m]).map(([v, x]) => x.missing
      ? `<tr><td>${esc(d.names[v])}</td><td colspan="7" class="dim">لم تبدأ بعد</td></tr>`
      : `<tr><td style="white-space:normal">${esc(d.names[v])}</td><td>${money(x.balance)}</td>
          <td class="${cls(x.pnl)}">${signed(x.pnl)}</td><td>${x.closed}</td><td>${x.wins}/${x.losses}</td>
          <td>${pct(x.winrate)}</td><td>${money(x.fees)}</td><td>${x.open}</td>
          <td class="dim" style="font-size:11.5px">${(x.tfs || []).join(" ")}</td></tr>`).join("");
    return `<div class="card"><h2>${lbl[m] || m} <span class="pill">منذ البداية المشتركة</span></h2>
      <div style="overflow-x:auto"><table><thead><tr><th>النسخة</th><th>الرصيد</th><th>صافي الربح</th><th>صفقات مغلقة</th>
      <th>ربح/خسارة</th><th>نسبة الربح</th><th>العمولات</th><th>مفتوحة</th><th>الأطر</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }).join("");
  $("#view").innerHTML = `<div class="card dim" style="font-size:13px">نسختان ورقيتان بنفس نقطة البداية (${ts(d.t0)}) وكل واحدة بحسابها المنفصل.
    الأرقام المحققة فقط. الفروق في الأيام الأولى ضجيج؛ لا معنى لها قبل مئات الصفقات المغلقة لكل نسخة.</div>${blocks}`;
}

async function renderTraining() {
  const cls = v => (v > 0 ? "pos" : v < 0 ? "neg" : "");
  const lbl = {crypto: "كريبتو", forex: "فوركس"};
  const stl = {training: "تدريب", promoted: "ترقّى لحساب التداول الرئيسي (ورقي)", retired: "خرج من التدريب"};
  let blocks = "", gen = null;
  for (const m of ["crypto", "forex"]) {
    let d; try { const r = await fetch("https://evo-cfbot.mahmouudelsayd640.workers.dev/shadow?market=" + m + "&t=" + Date.now(), {cache: "no-store"}); d = await r.json(); } catch (e) { d = {missing: true}; }
    if (!d || d.missing) { blocks += `<div class="card dim">${lbl[m]}: لا بيانات تدريب بعد.</div>`; continue; }
    gen = gen || d.generated;
    const ch = d.champions || {};
    const tot = d.genomes.reduce((a, g) => ({t: a.t + g.trades, w: a.w + g.wins, l: a.l + g.losses, p: a.p + g.pnl_total, o: a.o + g.open}), {t: 0, w: 0, l: 0, p: 0, o: 0});
    const gr = d.genomes.slice().sort((a, b) => b.trades - a.trades || b.open - a.open).map(g => `<tr><td>${esc(g.id)}</td><td>${esc(g.tf)}</td><td>${esc(g.variant ? "تدريب · متغيّر من " + g.base : (stl[g.status] || g.status))}</td><td>${g.trades}</td>
      <td><span class="pos">${g.wins}</span> / <span class="neg">${g.losses}</span></td><td>${pct(g.winrate)}</td><td class="${cls(g.pnl_total)}">${signed(g.pnl_total)}</td><td>${g.open}</td><td class="${cls(g.unrealized)}">${signed(g.unrealized)}</td>
      <td class="dim" style="font-size:11.5px;white-space:normal">${esc((g.tools || []).join(" "))}</td></tr>`).join("");
    const pr = (d.promotions || []).slice().reverse().map(p => `<tr><td>${ts(p.ts)}</td><td>${esc(p.tf)}</td><td>${esc(p.from)}</td><td>${esc(p.to)}</td><td>${p.training_trades} (${p.training_wins} ربح)</td><td class="${cls(p.training_pnl)}">${signed(p.training_pnl)}</td></tr>`).join("")
      || `<tr><td colspan="6" class="dim">لا ترقيات بعد منذ بداية السباق. البطل الحالي هو الأفضل في أداء التدريب حتى الآن.</td></tr>`;
    const op = d.positions.map(p => `<tr><td>${esc(p.genome)}</td><td>${esc(p.tf)}</td><td>${esc(p.symbol)}</td><td>${p.side === 1 ? "شراء" : "بيع"}</td><td>${esc(p.entry)}</td><td>${p.price == null ? "—" : esc(p.price)}</td><td>${money(p.qty_usd)}</td><td class="${cls(p.unrealized)}">${p.unrealized == null ? "—" : signed(p.unrealized)}</td><td>${ts(p.opened)}</td></tr>`).join("")
      || `<tr><td colspan="9" class="dim">لا صفقات تدريب مفتوحة.</td></tr>`;
    const lg = d.ledger.slice().reverse().slice(0, 300).map(t => `<tr><td>${ts(t.closed)}</td><td>${esc(t.genome)}</td><td>${esc(t.tf)}</td><td>${esc(t.symbol)}</td><td>${t.side === 1 ? "شراء" : "بيع"}</td><td>${money(t.qty_usd)}</td><td class="${cls(t.pnl)}">${signed(t.pnl)}</td><td>${esc(t.reason)}</td></tr>`).join("")
      || `<tr><td colspan="8" class="dim">لا صفقات تدريب مغلقة بعد.</td></tr>`;
    const note = m === "forex" ? `<div class="dim" style="font-size:12.5px;margin-top:6px">السوق مقفول في الويكند: لا دخول ولا تنفيذ لصفقات التدريب أيضاً حتى الاثنين 00:00 بتوقيت القاهرة.</div>` : "";
    blocks += `<div class="card"><h2>${lbl[m]} · التدريب <span class="pill">${tot.t} صفقة مغلقة</span></h2>
      <div style="font-size:14px">إجمالي التدريب: <b class="pos">${tot.w} ربح</b> / <b class="neg">${tot.l} خسارة</b> · صافي <b class="${cls(tot.p)}">${signed(tot.p)}</b> · ${tot.o} مفتوحة</div>${note}
      <div class="dim" style="font-size:12.5px;margin:8px 0">البطل الحالي في حساب التداول الرئيسي (ورقي): ${Object.entries(ch).map(([k, v]) => k + " = " + esc(v)).join(" · ") || "—"}</div>
      <h3>الترقية من التدريب إلى حساب التداول الرئيسي (ورقي)</h3><div style="overflow-x:auto"><table><thead><tr><th>الوقت</th><th>الإطار</th><th>البطل القديم</th><th>البطل الجديد</th><th>صفقات تدريبه قبل الترقية</th><th>صافيه</th></tr></thead><tbody>${pr}</tbody></table></div>
      <h3>الجينومات في التدريب (${d.genomes.length})</h3><div style="overflow-x:auto"><table><thead><tr><th>الجينوم</th><th>الإطار</th><th>الحالة</th><th>صفقات</th><th>ربح / خسارة</th><th>نسبة الربح</th><th>صافي</th><th>مفتوحة</th><th>غير محقق</th><th>الأدوات</th></tr></thead><tbody>${gr}</tbody></table></div>
      <h3>صفقات التدريب المفتوحة</h3><div style="overflow-x:auto"><table><thead><tr><th>الجينوم</th><th>الإطار</th><th>الرمز</th><th>الاتجاه</th><th>الدخول</th><th>الآن</th><th>المبلغ</th><th>غير محقق</th><th>فُتحت</th></tr></thead><tbody>${op}</tbody></table></div>
      <h3>سجل صفقات التدريب المغلقة (آخر 300)</h3><div style="overflow-x:auto"><table><thead><tr><th>أُغلقت</th><th>الجينوم</th><th>الإطار</th><th>الرمز</th><th>الاتجاه</th><th>المبلغ</th><th>الصافي</th><th>السبب</th></tr></thead><tbody>${lg}</tbody></table></div></div>`;
  }
  if (gen) $("#gen").textContent = ts(gen) + " (بتوقيت القاهرة)";
  $("#view").innerHTML = `<div class="card" style="font-size:13.5px;line-height:1.7"><b>إزاي الدورة شغالة:</b> كل جينوم غير البطل بيتداول حساب تدريب ورقي منفصل بألف دولار (هنا بس)، ومعاهم 10 جينومات «متغيّرة» لكل إطار (نسخ معدّلة من جينومات البوت: حد دخول وستوب وهدف ومدة مختلفة) لزيادة عدد الصفقات. الأفضل أداءً في التدريب بيتم ترقيته ليبقى البطل. <b>صفحات كريبتو وفوركس فيها صفقات البطل فقط (حساب التداول الرئيسي، ورقي)، من غير أي صفقة تدريب.</b> الجدول هنا له إحصائياته المنفصلة (ربح/خسارة وعدد الصفقات)، ومش داخل في رصيد التداول. كله ورقي ولا أوامر حقيقية.</div>${blocks}`;
}

function buildNav(view) {
  const nav = document.querySelector("nav");
  const tabs = [["overview", "نظرة عامة", "#overview"], ["crypto", "كريبتو", "#crypto"], ["forex", "فوركس", "#forex"], ["training", "التدريب", "#training"]];
  nav.innerHTML = tabs.map(t => `<a href="${t[2]}" data-tab="${t[0]}" class="${t[0] === view ? "active" : ""}">${t[1]}</a>`).join("");
  const t = document.querySelector("header h1 .dim");
  if (t) t.textContent = "evo-trader · paper trading · Cloudflare كل دقيقة";
}

async function route() {
  let raw = (location.hash || "#overview").replace("#", "").split("?")[0];
  const mm = raw.match(/^v4(?:\/(.*))?$/);
  if (mm) raw = mm[1] || "overview";
  const view = (raw === "crypto" || raw === "forex" || raw === "training") ? raw : "overview";
  buildNav(view);
  try {
    if (view === "overview") await renderOverview();
    else if (view === "training") await renderTraining();
    else await renderMarket(view);
    if (VAR) { document.querySelectorAll("button[onclick*=controlCmd]").forEach(b => { if (/\/(extend|reset)/.test(b.getAttribute("onclick"))) b.remove(); }); document.querySelectorAll("a[href*=\"issues/new\"]").forEach(a => a.remove()); }
  } catch (e) {
    const el = $("#view");
    if (el) el.innerHTML = '<div class="card err">تعذر تحميل البيانات — قد يكون أول تحديث لم يعمل بعد.</div>';
    console.error(e);
  }
}

window.addEventListener("hashchange", route);
route();
let __n = 0;
setInterval(() => { __n++; if (!document.hidden && true) route(); }, 30000);
