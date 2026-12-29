// evo-cfbot: variant 4. Paper trading only, never sends an order anywhere.
// Runs the SAME rules as the Python bot (costs, genome signals, sizing, ATR stops) but
// watches stops/targets/trailing every minute on live quotes. It follows variant 3's
// champion genome per timeframe (it does not evolve on its own).
const SEED_SHA = "43ca3c790cabec8d29bfc7e139d3357a25b603a1";
const GENOME_URL = m => `https://raw.githubusercontent.com/mayby640/evo-trader/v1-archive/variants/v3/state/${m}/state.json`;
const SEED_URL = m => `https://raw.githubusercontent.com/mayby640/evo-trader/${SEED_SHA}/variants/v3/state/${m}/state.json`;
const BIN = "https://api.binance.us";
const CRYPTO_SYMBOLS = ["BTCUSDT","ETHUSDT","BNBUSDT","SOLUSDT","XRPUSDT","DOGEUSDT","ADAUSDT","AVAXUSDT","LINKUSDT","TRXUSDT","DOTUSDT","LTCUSDT","NEARUSDT","UNIUSDT","ATOMUSDT","SUIUSDT","ETCUSDT","HBARUSDT","FILUSDT","INJUSDT","OPUSDT","APTUSDT"];
const TF_MS = {"5m":300000,"15m":900000,"1h":3600000,"4h":14400000,"1d":86400000};
const FILTER_TF = {"5m":"15m","15m":"1h","1h":"4h","4h":"1d","1d":"self"};
const TF_ORDER = ["1d","4h","1h","15m","5m"];
const MAX_POSITIONS = 4, MIN_AGREE = 3, TASKS_PER_TICK = 40;
const SH_MAX_POSITIONS = 8, SH_CORR_CAP = { crypto: 3, forex: 2 }; // training accounts only: more concurrent slots than the champion's 4 so evidence accumulates faster, but capped per correlation group so positions are not copies of one signal; main accounts, guard and cost gate unchanged
const ENTRY_ORDER = ["5m","15m","1h","4h","1d"]; // smallest timeframe first: a bar-close burst never starves 5m
const FEE = 0.001, SLIP_IN = 1.0, SLIP_OUT = 2.0;
// exploration track (paper only, user rule 2026-12-01): a small pool of loose genomes trades fast bars at small notional so the system keeps producing real closed trades; every 6h the pool is scored, proven genomes graduate into the evolution training pool (fresh account: the usual 30-forward-trades rule and the gates decide any champion promotion), losers retire, the pool refills. Champions, fallback, guard and GO-LIVE metrics never see these trades.
const XPL_POOL_N = 5, XPL_MIN_AGREE = 2, XPL_COST_MULT = 2.5, XPL_COST_MULT_CRYPTO = 1.5, /* crypto pays 0.1% taker per side: on sub-hourly bars no target clears a 2.5x cost floor, so the crypto explorer trades 1h bars with a 1.5x floor (forex has no fee: 15m and 2.5x stay) */ XPL_CORR_CAP = 2, XPL_MAX_POS = 4, XPL_PROMOTE_N = 10, XPL_CYCLE_MS = 6 * 3600000, XPL_TRIAL_MS = 2 * 86400000, XPL_BALANCE = 1000, XPL_FETCH_CAP = 10;
// standing self-study (user grant 2026-12-01 14:37: the bot studies free sources and keeps improving its own paper results): every 6h one topic from the curriculum is fetched (Wikipedia, free, no key) and the LLM extracts testable hypotheses that enter the EXPLORATION pool only - never champion rules, risk limits, or GO-LIVE metrics.
const STUDY_EVERY_MS = 6 * 3600000;
// batch trade review (user request 2026-12-01 18:25): every ~20h one LLM call reviews ALL recently closed paper trades - live champions, evolution training (shadows) and the exploration pool including its archive - each with its recorded entry context, plus fresh news grouped by pair. Lessons are stored durably; hypotheses enter the EXPLORATION pool only (the 30-forward-trades rule and the gates still decide any promotion downstream). No LLM per-trade entry/exit decisions; champion logic and risk limits are never touched here.
const REVIEW_EVERY_MS = 20 * 3600000;
const STUDY_TOPICS = [
  { t: "إدارة المخاطر", u: "https://en.wikipedia.org/wiki/Risk_management" },
  { t: "اتجاه السوق وكشف النطاق", u: "https://en.wikipedia.org/wiki/Market_trend" },
  { t: "أوامر وقف الخسارة", u: "https://en.wikipedia.org/wiki/Stop-loss_order" },
  { t: "الارتداد إلى المتوسط", u: "https://en.wikipedia.org/wiki/Mean_reversion_(finance)" },
  { t: "اتباع الاتجاه", u: "https://en.wikipedia.org/wiki/Trend_following" },
  { t: "التقلب", u: "https://en.wikipedia.org/wiki/Volatility_(finance)" },
  { t: "معيار كيلي", u: "https://en.wikipedia.org/wiki/Kelly_criterion" },
  { t: "التحليل الفني", u: "https://en.wikipedia.org/wiki/Technical_analysis" }];

const rnd = (x, n) => { const k = 10 ** n; return Math.round(x * k) / k; };
const iso = d => new Date(d).toISOString().replace(/\.\d+Z$/, "Z");

// ---------- indicators (ports of bot/indicators.py) ----------
function ema(v, p) { const o = new Array(v.length).fill(null); if (!v.length) return o; const k = 2 / (p + 1); let e = v[0]; o[0] = e; for (let i = 1; i < v.length; i++) { e = v[i] * k + e * (1 - k); o[i] = e; } return o; }
function sma(v, p) { const o = new Array(v.length).fill(null); let s = 0; for (let i = 0; i < v.length; i++) { s += v[i]; if (i >= p) s -= v[i - p]; if (i >= p - 1) o[i] = s / p; } return o; }
function rsi(c, p = 14) { const n = c.length, o = new Array(n).fill(null); if (n < p + 1) return o; const g = [], l = []; for (let i = 1; i < n; i++) { g.push(Math.max(c[i] - c[i - 1], 0)); l.push(Math.max(c[i - 1] - c[i], 0)); }
  let ag = g.slice(0, p).reduce((a, b) => a + b, 0) / p, al = l.slice(0, p).reduce((a, b) => a + b, 0) / p; let rs = al ? ag / al : 100; o[p] = 100 - 100 / (1 + rs);
  for (let i = p; i < g.length; i++) { ag = (ag * (p - 1) + g[i]) / p; al = (al * (p - 1) + l[i]) / p; rs = al ? ag / al : 100; o[i + 1] = 100 - 100 / (1 + rs); } return o; }
function macd(c, f = 12, s = 26, sg = 9) { const ef = ema(c, f), es = ema(c, s); const line = ef.map((x, i) => (x !== null && es[i] !== null) ? x - es[i] : null);
  const valid = line.filter(x => x !== null); const sv = ema(valid, sg); const sig = new Array(line.length - valid.length).fill(null).concat(sv);
  const hist = line.map((x, i) => (x !== null && sig[i] !== null) ? x - sig[i] : null); return [line, sig, hist]; }
function bollinger(c, p = 20, mult = 2) { const mid = sma(c, p), up = new Array(c.length).fill(null), lo = new Array(c.length).fill(null);
  for (let i = p - 1; i < c.length; i++) { const w = c.slice(i - p + 1, i + 1), m = mid[i]; const sd = Math.sqrt(w.reduce((a, x) => a + (x - m) ** 2, 0) / p); up[i] = m + mult * sd; lo[i] = m - mult * sd; } return [mid, up, lo]; }
function stoch(h, l, c, kp = 14, dp = 3) { const n = c.length, k = new Array(n).fill(null);
  for (let i = kp - 1; i < n; i++) { const hh = Math.max(...h.slice(i - kp + 1, i + 1)), ll = Math.min(...l.slice(i - kp + 1, i + 1)); k[i] = hh === ll ? 50 : (c[i] - ll) / (hh - ll) * 100; }
  const valid = k.filter(x => x !== null); const dv = sma(valid, dp); return [k, new Array(n - valid.length).fill(null).concat(dv)]; }
function atr(h, l, c, p = 14) { const n = c.length, o = new Array(n).fill(null); if (n < p + 1) return o; const trs = [];
  for (let i = 1; i < n; i++) trs.push(Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])));
  let a = trs.slice(0, p).reduce((x, y) => x + y, 0) / p; o[p] = a; for (let i = p; i < trs.length; i++) { a = (a * (p - 1) + trs[i]) / p; o[i + 1] = a; } return o; }
function adx(h, l, c, p = 14) { const n = c.length, ao = new Array(n).fill(null), pdi = new Array(n).fill(null), mdi = new Array(n).fill(null); if (n < p * 2) return [ao, pdi, mdi];
  const tr = [0], pdm = [0], mdm = [0];
  for (let i = 1; i < n; i++) { const up = h[i] - h[i - 1], dn = l[i - 1] - l[i]; pdm.push(up > dn && up > 0 ? up : 0); mdm.push(dn > up && dn > 0 ? dn : 0); tr.push(Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1]))); }
  const wilder = (vals, q) => { const o = new Array(vals.length).fill(null); let s = vals.slice(1, q + 1).reduce((a, b) => a + b, 0); o[q] = s; for (let i = q + 1; i < vals.length; i++) { s = s - s / q + vals[i]; o[i] = s; } return o; };
  const st = wilder(tr, p), sp = wilder(pdm, p), sm = wilder(mdm, p), dx = new Array(n).fill(null);
  for (let i = 0; i < n; i++) if (st[i]) { pdi[i] = 100 * sp[i] / st[i]; mdi[i] = 100 * sm[i] / st[i]; const t = pdi[i] + mdi[i]; dx[i] = t === 0 ? 0 : 100 * Math.abs(pdi[i] - mdi[i]) / t; }
  const vd = dx.filter(x => x !== null); if (vd.length >= p) { let a = vd.slice(0, p).reduce((x, y) => x + y, 0) / p; const idx = n - vd.length + p - 1; ao[idx] = a; for (let j = p; j < vd.length; j++) { a = (a * (p - 1) + vd[j]) / p; ao[idx + (j - p + 1)] = a; } }
  return [ao, pdi, mdi]; }
function obv(c, v) { const o = new Array(c.length).fill(0); for (let i = 1; i < c.length; i++) o[i] = c[i] > c[i - 1] ? o[i - 1] + v[i] : c[i] < c[i - 1] ? o[i - 1] - v[i] : o[i - 1]; return o; }
function roc(c, p = 10) { const o = new Array(c.length).fill(null); for (let i = p; i < c.length; i++) { const b = c[i - p]; if (b) o[i] = (c[i] - b) / b * 100; } return o; }
const last = s => (s.length && s[s.length - 1] !== null) ? s[s.length - 1] : null;

// ---------- plugins (self-development: tools added under bot/plugins/**, bundled at build time, pure functions only) ----------
const LIBS = {}; /*@@LIBS@@*/
const PLUGINS = {}; /*@@PLUGINS@@*/
const PLUGIN_OFF = new Set(), PLUGIN_ERR = {}, PLUGIN_MAX_ERR = 5;
function pluginVote(name, p, x) { const pl = PLUGINS[name]; if (!pl || PLUGIN_OFF.has(name)) return 0;
  try { const z = pl.vote(p, x, { ema, sma, rsi, macd, bollinger, stoch, atr, adx, obv, roc, last, libs: LIBS }); if (typeof z !== "number" || !isFinite(z)) throw new Error("bad vote"); return z > 0 ? 1 : z < 0 ? -1 : 0; }
  catch (e) { PLUGIN_ERR[name] = (PLUGIN_ERR[name] || 0) + 1; if (PLUGIN_ERR[name] >= PLUGIN_MAX_ERR) PLUGIN_OFF.add(name); return 0; } }
// ---------- genome signal (port of bot/genome.py; news tool abstains) ----------
function vote(name, p, x) {
  const { c, h, l, v } = x;
  if (PLUGINS[name]) return pluginVote(name, p, x);
  if (name === "ema_trend") { const f = last(ema(c, p.fast | 0)), s = last(ema(c, p.slow | 0)); if (f === null || s === null) return 0; return f > s ? 1 : f < s ? -1 : 0; }
  if (name === "rsi") { const r = last(rsi(c, p.period | 0)); if (r === null) return 0; if ((p.mode || "rev") === "rev") { if (r < p.lo) return 1; if (r > p.hi) return -1; } else { if (r > p.hi - 15) return 1; if (r < p.lo + 15) return -1; } return 0; }
  if (name === "macd") { const hist = macd(c, p.fast | 0, p.slow | 0, p.signal | 0)[2].filter(z => z !== null); if (hist.length < 2) return 0; const scale = Math.abs(c[c.length - 1]) * 0.001 || 1e-9; const a = hist[hist.length - 1], b = hist[hist.length - 2]; if (a > scale && a > b) return 1; if (a < -scale && a < b) return -1; return 0; }
  if (name === "bollinger") { const [, up, lo] = bollinger(c, p.period | 0, +p.mult); const u = up[up.length - 1]; if (u === null) return 0; const z = c[c.length - 1]; if (z < lo[lo.length - 1]) return 1; if (z > u) return -1; return 0; }
  if (name === "stoch") { const [k, d] = stoch(h, l, c, p.k | 0, p.d | 0); const a = k[k.length - 1], b = d[d.length - 1]; if (a === null || b === null) return 0; if (a < 20 && a > b) return 1; if (a > 80 && a < b) return -1; return 0; }
  if (name === "adx") { const [a, pp, m] = adx(h, l, c, p.period | 0); const i = a.length - 1; if (a[i] === null || pp[i] === null) return 0; if (a[i] < p.min) return 0; return pp[i] > m[i] ? 1 : -1; }
  if (name === "obv") { const e = ema(obv(c, v), p.period | 0); const n = e.length; if (n < 6 || e[n - 1] === null || e[n - 6] === null) return 0; return e[n - 1] > e[n - 6] ? 1 : e[n - 1] < e[n - 6] ? -1 : 0; }
  if (name === "roc") { const r = last(roc(c, p.period | 0)); if (r === null) return 0; return r > 0.3 ? 1 : r < -0.3 ? -1 : 0; }
  if (name === "news") { const m = x.mood; if (typeof m !== "number" || !isFinite(m)) return 0; const th = Math.min(5, Math.max(1, +p.threshold || 2)) / 10; return m >= th ? 1 : m <= -th ? -1 : 0; } // LLM per-symbol news mood (-1..+1), one vote like any other tool; 0 when no fresh mood
  if (name === "fng") { const m = x.fng; if (typeof m !== "number" || !isFinite(m)) return 0; const raw = m * 50 + 50; if (p && p.contrarian && raw <= (isFinite(+p.contrarian_at) ? +p.contrarian_at : 10)) return 1; const th = Math.min(0.9, Math.max(0.05, +p.level || 0.2)); return m >= th ? 1 : m <= -th ? -1 : 0; } // opt-in (nnf family only): extreme fear is read as a contrarian BUY; every other genome keeps the linear reading // Fear & Greed index (crypto, alternative.me), one market-wide vote; 0 when stale/missing (forex, backtests)
  return 0;
}
function filterTrend(fc) { const c = fc.map(k => k.c); if (c.length < 55) return 0; const f = last(ema(c, 20)), s = last(ema(c, 50)); if (f === null || s === null) return 0; return f > s ? 1 : -1; }
// ---- neural-net genomes (user request 2026-12-03): a small MLP wraps the whole ensemble.
// Features = the genome's own tool votes (fixed sorted order) + the news-mood score; one tanh
// hidden layer maps them to a score in (-1,1); entry when |score| >= nn.thr. Everything else is
// unchanged: same trend filter, cost floor, exits, shadow pool and promotion gates (30 forward
// trades + comparison gates) as every other genome. signal() is the single decision function,
// so live, shadow, replay and backtest all evaluate the net identically.
function nnFeats(g, votes, mood) { const f = []; for (const n of Object.keys(g.tools).sort()) f.push(votes[n] || 0); f.push(typeof mood === "number" && isFinite(mood) ? mood : 0); return f; }
function nnForward(nn, f) { const H = nn.h; const hid = []; for (let j = 0; j < H; j++) { let s = nn.b1[j]; for (let i = 0; i < f.length; i++) s += nn.w1[j * f.length + i] * f[i]; hid.push(Math.tanh(s)); } let o = nn.b2; for (let j = 0; j < H; j++) o += nn.w2[j] * hid[j]; return Math.tanh(o); }
function nnSpread(nn, IN) { // std of the net's pre-tanh output over a fixed deterministic sample of realistic (sparse) vote vectors: a near-zero spread means the net is effectively constant, i.e. degenerate
  let s = 123456789; const r = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
  const zs = []; for (let k = 0; k < 400; k++) { const f = []; for (let i = 0; i < IN; i++) { const u = r(); f.push(u < 0.05 ? -1 : u < 0.1 ? 1 : 0); } zs.push(Math.tanh(nnForward(nn, f))); }
  const m = zs.reduce((a, b) => a + b, 0) / zs.length; return Math.sqrt(zs.reduce((a, b) => a + (b - m) * (b - m), 0) / zs.length); }
function nnMake(r, tf, id, market, opts) { const names = Object.keys(TOOL_DEFAULTS); const tools = {}; const nt = 4 + Math.floor(r() * 3);
  while (Object.keys(tools).length < nt) { const n = names[Math.floor(r() * names.length)]; if (!tools[n]) tools[n] = Object.assign({}, TOOL_DEFAULTS[n]); }
  if (market === "crypto" && !tools.fng) tools.fng = Object.assign({}, TOOL_DEFAULTS.fng); // F&G is always one of the NN's inputs on crypto
  if (opts && opts.fngContrarian && tools.fng) { tools.fng.contrarian = true; tools.fng.contrarian_at = 10; } // nnf family: extreme fear (raw <= 10) votes buy instead of sell
  const IN = Object.keys(tools).length + 1, H = 8; const w = () => rnd(r() * 0.6 - 0.3, 4); const L = HOLD_H[tf] || HOLD_H["1h"];
  const nn = { h: H, w1: Array.from({ length: H * IN }, w), b1: Array.from({ length: H }, w), w2: Array.from({ length: H }, w), b2: rnd(r() * 0.2 - 0.1, 4), thr: 1.6, tv: 4 };
  for (let t = 0; t < 6 && nnSpread(nn, IN) < 0.02; t++) { nn.w1 = Array.from({ length: H * IN }, w); nn.b1 = Array.from({ length: H }, w); nn.w2 = Array.from({ length: H }, w); nn.b2 = rnd(r() * 0.2 - 0.1, 4); } // re-draw near-constant newborns: a net whose output barely moves can never clear its own relative gate
  return { id, gen: 0, source: "nn", tf, tools, nn,
    entry_min: 2, stop_atr: rnd(1 + r() * 2.5, 2), target_atr: rnd(1.5 + r() * 3.5, 2), trail: r() < 0.5, size_pct: rnd(0.05 + r() * 0.1, 3), news_conflict: 0.5, max_hold_h: L[Math.floor(r() * L.length)] }; }
function signal(g, kl, fkl, mood, minAgree, fng) {
  const x = { c: kl.map(k => k.c), h: kl.map(k => k.h), l: kl.map(k => k.l), v: kl.map(k => k.v), mood, fng };
  let total = 0; const votes = {};
  for (const [n, p] of Object.entries(g.tools)) { let z = 0; try { z = vote(n, p, x); } catch (e) { z = 0; } votes[n] = z; total += z; }
  if (g.nn) { // MLP genome: the net combines the votes itself (no entry_min / agreement count)
    const s = nnForward(g.nn, nnFeats(g, votes, mood)); const side = s > 0 ? 1 : -1;
    const agreeing = Object.keys(votes).filter(n => votes[n] === side); const sc = rnd(s * 10, 2); const mag = Math.abs(s);
    // Self-calibrating gate (fix 2026-12-03): an absolute threshold is unreachable for small random-weight nets (measured
    // max |score| 0.16-0.43 over 20 days, so the family fired zero entries) and one number means different things for
    // different genomes. So the bar is the genome's OWN conviction: an exponentially weighted mean of its |score|
    // (kept on the genome, so live, shadow, replay and backtest all evolve it the same way) times g.nn.thr. A newborn
    // starts at its first score, so it cannot open a trade before it has a reference of its own.
    const ref = (typeof g.nn.ref === "number" && g.nn.ref > 0) ? g.nn.ref : mag;
    g.nn.ref = rnd(ref * 0.98 + mag * 0.02, 4);
    const ft = filterTrend(fkl); if (ft !== 0 && ft !== side) return [null, sc, agreeing, "trend"];
    if (mag < ref * (g.nn.thr || 1.6)) return [null, sc, agreeing, "below"];
    return [side, sc, agreeing];
  }
  if (total === 0) return [null, 0, [], "flat"];
  const side = total > 0 ? 1 : -1; const agreeing = Object.keys(votes).filter(n => votes[n] === side);
  const ma = minAgree || MIN_AGREE; if (Math.abs(total) < g.entry_min || agreeing.length < ma) return [null, total, agreeing, Math.abs(total) < g.entry_min ? "below" : "agree"];
  const ft = filterTrend(fkl); if (ft !== 0 && ft !== side) return [null, total, agreeing, "trend"];
  return [side, total, agreeing];
}
// ---- news impact learning: every scored headline is logged with the price at that moment; 60 min later the realised move is measured against the LLM's expected direction. Sources are weighted by what they measurably did.
