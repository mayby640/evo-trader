const TOOL_DEFAULTS = {ema_trend:{fast:9,slow:21},rsi:{period:14,lo:30,hi:70,mode:"rev"},macd:{fast:12,slow:26,signal:9},bollinger:{period:20,mult:2},stoch:{k:14,d:3},adx:{period:14,min:20},obv:{period:10},roc:{period:10},news:{threshold:2},fng:{level:0.2}};
const PARAM_BOUNDS = {fast:[3,60],slow:[10,200],signal:[2,30],period:[3,60],lo:[10,45],hi:[55,90],mult:[1,3.5],k:[5,30],d:[2,10],min:[10,40],threshold:[1,5],level:[0.05,0.9]};
for (const [n, pl] of Object.entries(PLUGINS)) { TOOL_DEFAULTS[n] = Object.assign({}, pl.defaults); Object.assign(PARAM_BOUNDS, pl.bounds || {}); }
const GBOUNDS = {entry_min:[2,4.5],stop_atr:[1,4],target_atr:[1.5,6],size_pct:[0.04,0.18],news_conflict:[0.25,0.8]};
const NEWS_EXIT_THR = 0.7; // closing an open position on news needs a strong, repeated opposite mood (two assessments in a row)
const SPREAD_BLOCK_MULT = 3, ASSESS_MIN_BLOCK_MS = 60 * 60000, ASSESS_REBLOCK_CD_MS = 60 * 60000, SPREAD_REASON_RE = /سبريد|انتشار|spread/i; // assessor discipline (user 2026-12-01 18:16, code-enforced not prompt-only): a spread-based block needs measured spread >= 3x the symbol's own typical AND a fast move; a lift of an assess block younger than 1h is deferred; a re-block within 1h of a lift needs risk=high
// news vs technical signal: news never opens a trade by itself. Against the technical side it vetoes (|mood| >= genome.news_conflict, evolvable 0.25..0.8, default 0.4); with it, it lifts the entry ranking.
function newsAdj(g, side, mood, boost) { if (mood === null || mood === undefined || !isFinite(mood)) return { veto: false, mult: 1, al: 0 }; const al = side * mood; const th = typeof g.news_conflict === "number" ? g.news_conflict : 0.4; return { veto: al <= -th, mult: 1 + (typeof boost === "number" ? boost : 0.5) * al, al }; }
// lifecycle: no verdict before CULL_MIN_TRADES; eliminate only if net-negative after fees AND not better than the random baseline; promote only net-positive AND better than baseline
const CULL_MIN_TRADES = 30; // was 10: no cull verdict on fewer than 30 trades (same floor as promotion)
const TRIAL_MS = { "5m": 2 * 86400000, "15m": 2 * 86400000, "1h": 7 * 86400000, "4h": 14 * 86400000, "1d": 60 * 86400000 }; // a seed genome with 0 trades is not replaced before its trial ends (1h is my pick: not in the proposal)
// backtest pre-filter (promotion only): docs/data/backtest-gate.json is built offline from a hidden holdout (last 40% of history). Only an explicit "fail" blocks promotion; unknown/weak/pass/missing never block.
const BT_GATE_URL = "https://raw.githubusercontent.com/mayby640/evo-trader/main/docs/data/backtest-gate.json";
const RESTORE_URL = "https://raw.githubusercontent.com/mayby640/evo-trader/main/docs/data/restore.json";
function btGateOk(gate, id, g) { const v = gate && gate.genomes && gate.genomes[id]; return !!(v && v.verdict === "pass"); } // promotion gate (owner rule 2026-12-05): verdict "pass" only — weak, unknown, no-record and holdout_contaminated no longer open it
function btGateCullOk(gate, id, g) { if (g && g.holdout_contaminated) return true; /* retirement path: a restored (holdout-picked) genome's gate record is not independent evidence, so it never shields it from the inactivity cull */ const v = gate && gate.genomes && gate.genomes[id]; return !(v && v.verdict === "fail"); }
function beatsRandom(tr, rb) { if (!rb || !(rb.random_trades >= 30) || rb.random_mean_pct === null || rb.random_mean_pct === undefined) return false; return tr.reduce((q, t) => q + t.pnl_pct, 0) / tr.length > rb.random_mean_pct; } // owner rule 2026-12-05: no random baseline of >=30 trades means no promotion (was: pass by default)
const EVOLVE_MS = 6 * 3600000, SURVIVORS_PER_TF = 4, MAX_REPLACE_PER_TF = 2, MIN_TRADES_PROMOTE = 30, PROMOTE_MARGIN = 0.5;
const FALLBACK_GRACE_MS = 48 * 3600000, FALLBACK_SCAN_MS = 30 * 60000; // fallback champion: grace before an inert champion may be replaced, and how often the scan runs
const PRUNE_PATIENCE_MS = 14 * 86400000; // a genome dies only of total silence: zero trades on dev AND holdout AND live, after a 14-day live patience window (rare-signal genomes are kept)
const RESEARCH_LOOPS_OFF = true; // 2026-12-02: stops studyStep + selfAudit; news scoring, trade review, daily report and Telegram answers stay (monitoring/learning unchanged)
const LLM_FEED_URL = "https://raw.githubusercontent.com/mayby640/evo-trader/main/v4/llm-feed.json";
function mkRng(seed) { let h = 2166136261; for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return h / 4294967296; }; }
// trades are tagged with the genome that opened them; untagged legacy trades are assigned from the promotion log (or the current champion)
// max hold is defined in HOURS per timeframe; positions carry the derived candle count (max_hold) so the timeout check and the dashboard are unchanged.
// legacy genomes (candle counts) are converted on the fly to the nearest allowed hours for their timeframe; legacy open positions keep their candle count (same expiry)
const HOLD_H = { "5m": [4, 8, 16, 32], "15m": [12, 24, 48, 96], "1h": [24, 48, 96, 192], "4h": [72, 144, 240, 384], "1d": [168, 336, 504, 720] };
function holdH(g) { if (g.max_hold_h > 0) return g.max_hold_h; const L = HOLD_H[g.tf] || HOLD_H["1h"]; if (!(g.max_hold > 0)) return L[1]; const h = g.max_hold * (TF_MS[g.tf] || 3600000) / 3600000; return L.reduce((b, x) => Math.abs(x - h) < Math.abs(b - h) ? x : b, L[0]); }
function holdCandles(h, tf) { return Math.max(1, Math.ceil(h * 3600000 / TF_MS[tf])); }
function ctrlOk(req, env) { const k = req.headers.get("x-ctrl-key") || ""; const want = env.CTRL_KEY || ""; let diff = k.length === want.length && want.length > 20 ? 0 : 1; for (let i = 0; i < Math.max(k.length, want.length); i++) diff |= (k.charCodeAt(i) || 0) ^ (want.charCodeAt(i) || 0); return !diff; }
function rankCands(c) { const w = x => Math.abs(x.score) * (x.mult || 1); return c.slice().sort((x, y) => w(y) - w(x)); }
function tagLegacy(st) { const out = []; for (const [tf, a] of Object.entries(st.accounts || {})) { const pr = (st.promotions || []).filter(p => p.tf === tf).sort((x, y) => String(x.ts).localeCompare(String(y.ts))); const now = (st.follows || {})[tf];
    for (const t of a.closed || []) { if (t.genome) continue; let g = now; if (pr.length) { g = pr[0].from; for (const p of pr) if (String(p.ts) <= String(t.closed || "")) g = p.to; } if (g) { t.genome = g; t.genome_src = "migrated"; out.push(tf); } } } return out.length; }
function ownTrades(st, sh, tf, id, isChamp) { const a = st.accounts[tf]; if (isChamp) { const own = (a ? a.closed : []).filter(t => t.genome === id); if (own.length >= 10) return own; const s2 = sh[id]; return (s2 ? s2.acct.closed : []).concat(own); } const s2 = sh[id]; return s2 ? s2.acct.closed : []; }
function fitness(trades) { if (!trades || trades.length < 3) return 0; const rc = trades.slice(-40); let pnl = 0, wins = 0, peak = 0, dd = 0, cum = 0; for (const t of rc) { pnl += t.pnl_pct; if (t.pnl > 0) wins++; cum += t.pnl_pct; peak = Math.max(peak, cum); dd = Math.max(dd, peak - cum); } return pnl - 0.5 * dd + (wins / rc.length) * 1.5; }
function randomGenome(r, tf, id) { const nc = rnd(0.3 + r() * 0.4, 2); const tools = {}; for (const n of Object.keys(TOOL_DEFAULTS)) if (r() < 0.55) tools[n] = Object.assign({}, TOOL_DEFAULTS[n]);
  const names = Object.keys(TOOL_DEFAULTS); while (Object.keys(tools).length < MIN_AGREE) { const n = names[Math.floor(r() * names.length)]; if (!tools[n]) tools[n] = Object.assign({}, TOOL_DEFAULTS[n]); }
  return { id, gen: 0, source: "random", tf, tools, entry_min: rnd(2 + r() * 2, 1), stop_atr: rnd(1 + r() * 2.5, 2), target_atr: rnd(1.5 + r() * 3.5, 2), trail: r() < 0.5, size_pct: rnd(0.05 + r() * 0.1, 3), news_conflict: nc, max_hold_h: HOLD_H[tf][Math.floor(r() * 4)] }; }
function xplGenome(r, tf, id) { // loose by design: lower entry bar, tight stops/targets and short holds (first two ladder rungs) so trades close fast, small notional
  const tools = {}; for (const n of Object.keys(TOOL_DEFAULTS)) if (r() < 0.65) tools[n] = Object.assign({}, TOOL_DEFAULTS[n]);
  const names = Object.keys(TOOL_DEFAULTS); while (Object.keys(tools).length < XPL_MIN_AGREE) { const n = names[Math.floor(r() * names.length)]; if (!tools[n]) tools[n] = Object.assign({}, TOOL_DEFAULTS[n]); }
  const L = HOLD_H[tf] || HOLD_H["5m"]; const st2 = rnd(0.8 + r() * 0.9, 2); // stop first, then a target strictly above it: a reversed risk/reward is never spawned
  return { id, gen: 0, source: "explorer", tf, tools, entry_min: rnd(0.8 + r() * 1.0, 2), stop_atr: st2, target_atr: rnd(st2 + 0.3 + r() * 1.2, 2), trail: r() < 0.4, size_pct: rnd(0.02 + r() * 0.02, 3), news_conflict: 0.8, max_hold_h: L[Math.floor(r() * 2)], born: 0 }; }
function parseStudy(text) { try { const s = String(text || ""); const a = s.indexOf("{"), b = s.lastIndexOf("}"); if (a < 0 || b <= a) return { note_ar: "", hypotheses: [] }; const j = JSON.parse(s.slice(a, b + 1)); const hs = Array.isArray(j.hypotheses) ? j.hypotheses.filter(h => h && typeof h === "object" && h.tools && typeof h.tools === "object") : []; return { note_ar: String(j.note_ar || "").slice(0, 500), hypotheses: hs.slice(0, 2) }; } catch (e) { return { note_ar: "", hypotheses: [] }; } }
function parseReview(text) { try { const s = String(text || ""); const a = s.indexOf("{"), b = s.lastIndexOf("}"); if (a < 0 || b <= a) return { lessons: [], note_ar: "", hypotheses: [], supersedes: [] }; const j = JSON.parse(s.slice(a, b + 1)); const ls = Array.isArray(j.lessons_ar) ? j.lessons_ar.filter(x => typeof x === "string" && x.trim().length > 10).map(x => x.slice(0, 300)).slice(0, 5) : []; const hs = Array.isArray(j.hypotheses) ? j.hypotheses.filter(h => h && typeof h === "object" && h.tools && typeof h.tools === "object") : []; const sp = Array.isArray(j.supersedes_ar) ? j.supersedes_ar.filter(x => typeof x === "string" && x.trim().length > 5).map(x => x.slice(0, 80)).slice(0, 5) : []; return { lessons: ls, note_ar: String(j.sample_note_ar || j.note_ar || "").slice(0, 500), hypotheses: hs.slice(0, 3), supersedes: sp }; } catch (e) { return { lessons: [], note_ar: "", hypotheses: [], supersedes: [] }; } }
// lesson weighting (user 2026-12-02: flexible pattern learning, not memorization): influence = sample factor x age factor
// (half-life 7d); no lesson is ever deleted - contradicted ones are marked superseded and stay in the record.
export function lessonWeight(rec, now) { const n = Math.max(0, (rec && rec.n) || 0); const t = Date.parse((rec && rec.ts) || "") || 0; const age = Math.max(0, (now || 0) - t); return Math.min(1, n / 30) * Math.pow(2, -age / 604800000); }
export function lessonTier(rec, now) { const w = lessonWeight(rec, now); if (rec && rec.superseded_by) return { w, tier: "superseded" }; if (((rec && rec.n) || 0) >= 30 && w >= 0.75) return { w, tier: "solid" }; if (w < 0.5) return { w, tier: "weak" }; return { w, tier: "prelim" }; }
export function activeLessons(st, now, minW) { const out = []; for (const rec of ((st && st.lessons) || [])) { if (!rec || rec.superseded_by) continue; const t2 = lessonTier(rec, now); if (t2.w < (minW === undefined ? 0.25 : minW)) continue; for (const l of (rec.lessons || [])) out.push({ text: l, tier: t2.tier, w: t2.w }); } return out; }
const LESSON_TIER_AR = { solid: "راسخ", prelim: "مبدئي", weak: "ضعيف" };
// contradiction handling: a review may retire an old lesson by quoting its first words; a solid lesson is
// retired only by a review with 30+ trades behind it. Marked, never deleted; returns the matched prefixes.
export function markSuperseded(st, sups, nowIso, newN) { if (!st || !Array.isArray(st.lessons)) return []; const marked = []; for (const sp of (sups || [])) { const needle = String(sp || "").trim().slice(0, 40); if (!needle) continue; let hit = null; for (let i = st.lessons.length - 1; i >= 0; i--) { const rec = st.lessons[i]; if (!rec || rec.superseded_by) continue; if ((rec.lessons || []).some(l => String(l).indexOf(needle) >= 0)) { hit = rec; break; } } if (!hit) continue; if (lessonTier(hit, Date.parse(nowIso)).tier === "solid" && (newN || 0) < 30) continue; hit.superseded_by = nowIso; hit.supersede_note = String(sp).slice(0, 80); marked.push(needle); } return marked; }
function xplLlmGenome(seed, tf, id) { try { const tools = {}; for (const [n, p] of Object.entries(seed.tools || {})) { if (!TOOL_DEFAULTS[n] || typeof p !== "object" || !p) continue; const cl = Object.assign({}, TOOL_DEFAULTS[n]); for (const [k, v] of Object.entries(p)) if (k in cl && typeof cl[k] === "number" && typeof v === "number") { const b = PARAM_BOUNDS[k]; cl[k] = b ? Math.min(b[1], Math.max(b[0], v)) : v; } tools[n] = cl; }
  if (Object.keys(tools).length < XPL_MIN_AGREE) return null; const clamp = (v, lo, hi, d) => (typeof v === "number" && isFinite(v)) ? rnd(Math.min(hi, Math.max(lo, v)), 3) : d;
  const L = HOLD_H[tf] || HOLD_H["5m"]; const mh = +seed.max_hold_h; const ok = L.slice(0, 2).includes(mh);
  const stp = clamp(seed.stop_atr, 0.8, 3, 1.2); let tgt = clamp(seed.target_atr, 1, 4, 1.8); if (!(tgt > stp)) tgt = rnd(Math.min(4, stp + 0.5), 2); // never accept a reversed risk/reward
  return { id, gen: 0, source: "study", tf, tools, entry_min: clamp(seed.entry_min, 0.8, 2.5, 1.2), stop_atr: stp, target_atr: tgt, trail: !!seed.trail, size_pct: clamp(seed.size_pct, 0.02, 0.05, 0.03), news_conflict: 0.8, max_hold_h: ok ? mh : L[0], born: 0 }; } catch (e) { return null; } }
function toolKey(tools) { return Object.keys(tools || {}).sort().join("+"); }
function logReject(st, tf, g, reason) { st.rejects = (st.rejects || []).concat([{ tf, tools: toolKey(g && g.tools), reason: String(reason).slice(0, 140), ts: new Date().toISOString() }]).slice(-100); } /* rejected-candidate memory (EVOQUANT parity, user 2026-12-02): consumed at LLM-injection points below */
function rejectCount(st, tf, tools) { const k = toolKey(tools); return (st.rejects || []).filter(x => x.tf === tf && x.tools === k).length; }
function xplSummary(x) { if (!x || !x.pool) return null; const per = x.pool.map(g => { const a = (x.accts || {})[g.id] || { balance: 0, positions: [], closed: [] }; const w = a.closed.filter(t => t.pnl > 0).length; return { id: g.id, tf: g.tf, entry_min: g.entry_min, stop_atr: g.stop_atr, target_atr: g.target_atr, size_pct: g.size_pct, max_hold_h: holdH(g), balance: rnd(a.balance, 2), open: a.positions.length, trades: a.closed.length, wins: w, winrate: a.closed.length ? rnd(w / a.closed.length * 100, 1) : 0, net_pct: rnd(a.closed.reduce((q, t) => q + t.pnl_pct, 0), 2) }; });
  return { tf: x.tf, note: "paper exploration track: separate from champions/fallback and GO-LIVE metrics; graduates enter evolution training with a fresh account", pool: per, opened_total: x.opened || 0, closed_total: x.closed || 0, last_cycle: x.last_cycle ? iso(x.last_cycle) : null, cycles: (x.log || []).length, last_log: (x.log || []).slice(-3) }; }
// stop-too-tight: >=10 stopped trades with a 6h+ post-exit mark-out and >=60% of them were back in the trade direction (vs entry) at the horizon: direction right, stop too tight
function stopTight(gs) { return !!gs && gs.stops >= 10 && gs.hit / gs.stops >= 0.6; }
function widenStop(g, id) { const c = JSON.parse(JSON.stringify(g)); c.id = id; c.gen = (g.gen || 0) + 1; c.source = "mutation"; delete c.variant; delete c.base; c.stop_atr = Math.min(GBOUNDS.stop_atr[1], rnd(g.stop_atr * 1.3, 2)); c.changes = ["stop_atr " + g.stop_atr + "→" + c.stop_atr + " (الاتجاه صح والوقف ضيق)"]; return c; }
// log-only counters of signals that did NOT reach entry (per Cairo day and timeframe): why there were no entries, and how close the nearest ones came. No effect on trading.
function weakLog(st, tf, sym, g, score, agreeing, why, nowIso) { try { const day = cairoDay(Date.parse(nowIso)); let w = st.meta.weak; if (!w || w.d !== day) w = st.meta.weak = { d: day, tfs: {}, near: [] }; const t = w.tfs[tf] = w.tfs[tf] || { checked: 0, flat: 0, below: 0, agree: 0, trend: 0, ge80: 0 }; t.checked++; t[why || "flat"] = (t[why || "flat"] || 0) + 1;
  if (why === "below" || why === "agree" || why === "trend") { const ratio = g.entry_min > 0 ? Math.abs(score) / g.entry_min : 0; if (ratio >= 0.8) t.ge80++; w.near.push({ tf, sym, side: score > 0 ? 1 : -1, ratio: rnd(ratio, 2), why, agree: (agreeing || []).length, ts: nowIso }); w.near.sort((a, b) => b.ratio - a.ratio); w.near = w.near.slice(0, 8); } } catch (e) { /* log-only */ } }
function mutateGenome(g, r, id) { const c = JSON.parse(JSON.stringify(g)); c.id = id; c.gen = (g.gen || 0) + 1; c.source = "mutation"; delete c.variant; delete c.base; const ch = [];
  const x = r(); const tn = Object.keys(c.tools);
  if (x < 0.25 && tn.length > MIN_AGREE) { const d = tn[Math.floor(r() * tn.length)]; delete c.tools[d]; ch.push("-" + d); }
  else if (x < 0.45) { const pool = Object.keys(TOOL_DEFAULTS).filter(t => !c.tools[t]); const a = pool.length ? pool[Math.floor(r() * pool.length)] : "rsi"; c.tools[a] = Object.assign({}, TOOL_DEFAULTS[a]); ch.push("+" + a); }
  else { const n = tn[Math.floor(r() * tn.length)]; const p = c.tools[n]; const ks = Object.keys(p || {}); if (ks.length) { const k = ks[Math.floor(r() * ks.length)];
      if (k === "mode") p[k] = p[k] === "rev" ? "mom" : "rev"; else { const [lo, hi] = PARAM_BOUNDS[k] || [1, 100]; const v = p[k], span = (hi - lo) * 0.15, nv = Math.min(hi, Math.max(lo, v + (r() * 2 - 1) * span)); p[k] = Number.isInteger(v) ? Math.round(nv) : rnd(nv, 2); } ch.push(n + "." + k); } }
  for (const [k, [lo, hi]] of Object.entries(GBOUNDS)) if (r() < 0.25) { const span = (hi - lo) * 0.15; c[k] = rnd(Math.min(hi, Math.max(lo, (typeof c[k] === "number" ? c[k] : (k === "news_conflict" ? 0.4 : (lo + hi) / 2)) + (r() * 2 - 1) * span)), 3); ch.push(k); }
  if (r() < 0.15) { c.trail = !c.trail; ch.push("trail"); } if (r() < 0.15) { c.max_hold_h = (HOLD_H[c.tf] || HOLD_H["1h"])[Math.floor(r() * 4)]; ch.push("max_hold_h"); }
  if (c.nn) { const nz = a => { for (let i = 0; i < a.length; i++) if (r() < 0.2) a[i] = rnd(a[i] + (r() * 2 - 1) * 0.25, 4); }; nz(c.nn.w1); nz(c.nn.b1); nz(c.nn.w2); c.nn.b2 = rnd(c.nn.b2 + (r() * 2 - 1) * 0.1, 4); c.nn.thr = rnd(Math.min(2.2, Math.max(1.3, c.nn.thr * (0.95 + r() * 0.1))), 3); ch.push("nn"); }
  c.changes = ch; return c; }
function validateLlmGenome(seed, tfs) { try { const tools = {}; for (const [n, p] of Object.entries(seed.tools || {})) { if (!TOOL_DEFAULTS[n] || typeof p !== "object" || !p) continue; const cl = Object.assign({}, TOOL_DEFAULTS[n]); for (const [k, v] of Object.entries(p)) if (k in cl && (typeof v === "number" || typeof v === "string")) { if (typeof cl[k] === "number" && typeof v === "number") { const b = PARAM_BOUNDS[k]; cl[k] = b ? Math.min(b[1], Math.max(b[0], v)) : v; } else if (typeof cl[k] === "string" && (v === "rev" || v === "mom")) cl[k] = v; } tools[n] = cl; }
  if (Object.keys(tools).length < MIN_AGREE) return null; const g = { tools, source: "llm", gen: 0, trail: !!seed.trail, max_hold_h: Number.isFinite(+seed.max_hold_h) ? +seed.max_hold_h : 0, tf: tfs.includes(seed.tf) ? seed.tf : null };
  for (const [k, [lo, hi]] of Object.entries(GBOUNDS)) g[k] = typeof seed[k] === "number" ? rnd(Math.min(hi, Math.max(lo, seed[k])), 3) : rnd((lo + hi) / 2, 3); return g.tf ? g : null; } catch (e) { return null; } }

// ---------- news guard (public RSS -> keyword prefilter -> Workers AI classification -> close + block, paper only) ----------
const NEWS_FEEDS = { crypto: ["https://www.coindesk.com/arc/outboundfeeds/rss/", "https://cointelegraph.com/rss"],
  forex: ["https://feeds.bbci.co.uk/news/business/rss.xml", "https://feeds.content.dowjones.io/public/rss/mw_marketpulse", "https://www.cnbc.com/id/10000664/device/rss/rss.html", "https://www.federalreserve.gov/feeds/press_all.xml"] };
const BLOCK_WARN_MS = 66 * 3600000, BLOCK_REVIEW_MS = 72 * 3600000;
const NEWS_EVERY_MS = 10 * 60000, NEWS_BLOCK_MS = 7 * 86400000, NEWS_ALL_BLOCK_MS = 7 * 86400000, /* hard cap 7 days (user rule 2026-12-01, was 365): the 72h forced review still applies; the assessor may re-block anytime with a fresh reason */ NEWS_MAX_AGE_MS = 3 * 3600000, NEWS_AI_DAILY_CAP = 300, ASSESS_EVERY_MS = 10 * 60000, NEWS_AI_MODEL = "@cf/meta/llama-3.1-8b-instruct";
const RISK_RE = /\b(hack(ed|s)?|exploit(ed|s)?|breach|stolen|theft|ban(s|ned)?|lawsuit|sues?|sued|charges?|fraud|bankrupt\w*|insolven\w*|halt(ed|s)?|suspend\w*|depeg\w*|collaps\w*|crash\w*|plung\w*|emergency|sanction\w*|war|attack\w*|default\w*|rate (hike|cut)|intervention|downgrad\w*|delist\w*|rug ?pull|liquidat\w*)\b/i;
const CRYPTO_ALIAS = { BTCUSDT: /bitcoin|\bbtc\b/i, ETHUSDT: /ethereum|\bether\b|\beth\b/i, BNBUSDT: /\bbnb\b|binance/i, SOLUSDT: /solana|\bsol\b/i, XRPUSDT: /\bxrp\b|ripple/i, DOGEUSDT: /dogecoin|\bdoge\b/i, ADAUSDT: /cardano|\bada\b/i, AVAXUSDT: /avalanche|\bavax\b/i, LINKUSDT: /chainlink|\blink\b/i, TRXUSDT: /\btron\b|\btrx\b/i, DOTUSDT: /polkadot|\bdot\b/i, LTCUSDT: /litecoin|\bltc\b/i, NEARUSDT: /\bnear\b/i, UNIUSDT: /uniswap|\buni\b/i, ATOMUSDT: /cosmos|\batom\b/i, SUIUSDT: /\bsui\b/i, ETCUSDT: /ethereum classic|\betc\b/i, HBARUSDT: /hedera|\bhbar\b/i, FILUSDT: /filecoin|\bfil\b/i, INJUSDT: /injective|\binj\b/i, OPUSDT: /optimism|\bop\b/i, APTUSDT: /aptos|\bapt\b/i };
const CCY_ALIAS = { USD: /dollar|\busd\b|\bfed\b|federal reserve|treasury/i, EUR: /\beuro\b|\beur\b|\becb\b|eurozone/i, GBP: /pound|sterling|\bgbp\b|bank of england|\bboe\b/i, JPY: /\byen\b|\bjpy\b|bank of japan|\bboj\b/i, AUD: /aussie|\baud\b|\brba\b|australia/i, CAD: /loonie|\bcad\b|bank of canada|\bboc\b|canada/i, CHF: /franc|\bchf\b|\bsnb\b|swiss/i, NZD: /kiwi|\bnzd\b|\brbnz\b|new zealand/i };
function parseRss(xml) { const out = []; const items = String(xml).match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  for (const it of items.slice(0, 40)) { const t = (it.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]; if (!t) continue; const d = (it.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i) || it.match(/<dc:date[^>]*>([\s\S]*?)<\/dc:date>/i) || [])[1];
    const title = t.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#8217;|&#39;/g, "'").replace(/&quot;/g, '"').trim().slice(0, 200); out.push({ title, ts: d ? Date.parse(d) : NaN }); } return out; }
function hash32(str) { let h = 2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); }
function newsSymbols(market, title) { const syms = market === "forex" ? FOREX_SYMBOLS : CRYPTO_SYMBOLS; const hit = [];
  if (market === "crypto") { for (const [sym, re] of Object.entries(CRYPTO_ALIAS)) if (re.test(title)) hit.push(sym); }
  else { for (const [c, re] of Object.entries(CCY_ALIAS)) if (re.test(title)) for (const sym of syms) if (sym.includes(c) && !hit.includes(sym)) hit.push(sym); }
  return hit; }
function spreadStat(nw, sym, bp) { if (!(bp > 0)) return null; nw.spr = nw.spr || {}; const s = nw.spr[sym] = nw.spr[sym] || { ema: 0, n: 0 }; s.ema = s.n ? s.ema + 0.05 * (bp - s.ema) : bp; s.n++; return { cur: rnd(bp, 1), typ: rnd(s.ema, 1), n: s.n }; } // measured spread vs the symbol's OWN typical spread: "wide" is relative, never absolute (user rule 2026-12-01)
function spreadBlockOk(m) { return !!(m && m.spN >= 10 && m.spTyp > 0 && m.spCur >= SPREAD_BLOCK_MULT * m.spTyp && m.fast); } // the measured gate behind SPREAD_REASON_RE: enough samples, >=3x typical, and a fast move
function newsBlocked(st, sym, now) { const b = st.news && st.news.blocks; if (!b) return false; const x = b[sym], y = b.ALL; return !!((x && x.until > now) || (y && y.until > now)); }
function parseAiAlerts(text, n, market) { let j; try { const m = String(text).match(/\{[\s\S]*\}/); j = JSON.parse(m ? m[0] : text); } catch (e) { return []; } const out = [];
  const allowed = new Set((market === "forex" ? FOREX_SYMBOLS : CRYPTO_SYMBOLS)); const short = {}; for (const sy of allowed) short[sy.replace("USDT", "").replace("=X", "")] = sy;
  for (const a of (j.alerts || [])) { if (!a || a.risk !== "high" || !(a.i >= 1 && a.i <= n)) continue; const syms = []; for (const x of (a.symbols || [])) { const k = String(x).toUpperCase(); if (k === "ALL") syms.push("ALL"); else if (allowed.has(k)) syms.push(k); else if (short[k]) syms.push(short[k]); }
    if (syms.length) out.push({ i: a.i, symbols: [...new Set(syms)], reason: String(a.reason_ar || a.reason || "").slice(0, 200) }); } return out; }
function parseAssess(text, market) { let j; try { const m = String(text).match(/\{[\s\S]*\}/); j = JSON.parse(m ? m[0] : text); } catch (e) { return null; } if (!j || typeof j !== "object") return null;
  const allowed = new Set((market === "forex" ? FOREX_SYMBOLS : CRYPTO_SYMBOLS)); const short = {}; for (const sy of allowed) short[sy.replace("USDT", "").replace("=X", "")] = sy; const out = { symbols: [], market: { action: "hold", reason: "" }, view: String(j.view_ar || "").slice(0, 300), need: String(j.need_ar || "").slice(0, 400) };
  for (const a of (j.symbols || [])) { if (!a || !["block", "lift", "hold"].includes(a.action)) continue; const k = String(a.s || "").toUpperCase(); const sym = allowed.has(k) ? k : short[k]; if (!sym) continue; out.symbols.push({ sym, action: a.action, risk: ["high", "medium", "low"].includes(a.risk) ? a.risk : "low", close: a.close === true, reason: String(a.reason_ar || "").slice(0, 200) }); }
  out.items = []; for (const e of (Array.isArray(j.items) ? j.items.slice(0, 20) : [])) { if (!e || !isFinite(+e.i) || typeof e.s !== "object" || !e.s) continue; const sc = {}; for (const [k0, v0] of Object.entries(e.s)) { const k = String(k0).toUpperCase(); const sym = k === "ALL" ? "ALL" : (allowed.has(k) ? k : short[k]); const v = +v0; if (sym && isFinite(v) && v !== 0) sc[sym] = Math.max(-1, Math.min(1, Math.round(v * 100) / 100)); } if (Object.keys(sc).length) out.items.push({ i: Math.floor(+e.i), s: sc, k: NEWS_KINDS.includes(String(e.k)) ? String(e.k) : "general" }); }
  out.mood = {}; if (j.mood && typeof j.mood === "object") for (const [k0, v0] of Object.entries(j.mood)) { const k = String(k0).toUpperCase(); const sym = allowed.has(k) ? k : short[k]; const v = +v0; if (sym && isFinite(v)) out.mood[sym] = Math.max(-1, Math.min(1, Math.round(v * 100) / 100)); }
  if (j.market && ["block", "lift", "hold"].includes(j.market.action)) out.market = { action: j.market.action, reason: String(j.market.reason_ar || "").slice(0, 200) }; return out; }
function parseAiClear(text, market) { let j; try { const m = String(text).match(/\{[\s\S]*\}/); j = JSON.parse(m ? m[0] : text); } catch (e) { return []; } const out = [];
  const allowed = new Set((market === "forex" ? FOREX_SYMBOLS : CRYPTO_SYMBOLS)); const short = {}; for (const sy of allowed) short[sy.replace("USDT", "").replace("=X", "")] = sy;
  for (const a of (j.clear || [])) { if (!a || a.safe !== true) continue; const syms = []; for (const x of (a.symbols || [])) { const k = String(x).toUpperCase(); if (k === "ALL") syms.push("ALL"); else if (allowed.has(k)) syms.push(k); else if (short[k]) syms.push(short[k]); }
    if (syms.length) out.push({ symbols: [...new Set(syms)], reason: String(a.reason_ar || a.reason || "").slice(0, 200) }); } return out; }
// LLM chain: the same providers/order as bot/llm.py (Gemini, Groq, OpenRouter, keyless Pollinations), then Workers AI as last fallback.
// Keys are Worker secrets (GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY); providers without a key are skipped. Never logged.
const LLM_PROVIDERS = [
  { name: "gemini", base: "https://generativelanguage.googleapis.com/v1beta/openai", key: "GEMINI_API_KEY", altKey: "GEMINI_API_KEY_2", model: "gemini-2.5-flash" },
  { name: "gemini-pro", base: "https://generativelanguage.googleapis.com/v1beta/openai", key: "GEMINI_API_KEY", altKey: "GEMINI_API_KEY_2", model: "gemini-2.5-pro" },
  { name: "groq", base: "https://api.groq.com/openai/v1", key: "GROQ_API_KEY", altKey: "GROQ_API_KEY_2", model: "openai/gpt-oss-120b" },
  { name: "groq-20b", base: "https://api.groq.com/openai/v1", key: "GROQ_API_KEY", altKey: "GROQ_API_KEY_2", model: "openai/gpt-oss-20b" }, // second groq model: gpt-oss-120b hits its 100 req/day cap and takes the whole fast chain down with it (separate quota per model)
  { name: "cohere", base: "https://api.cohere.ai/compatibility/v1", key: "COHERE_API_KEY", altKey: "COHERE_API_KEY_2", model: "command-a-03-2025" },
  { name: "zai", base: "https://api.z.ai/api/paas/v4", key: "ZAI_API_KEY", altKey: "ZAI_API_KEY_2", model: "glm-4.5-flash" },
  { name: "or-qwen-coder", base: "https://openrouter.ai/api/v1", key: "OPENROUTER_API_KEY", altKey: "OPENROUTER_API_KEY_2", model: "qwen/qwen3-coder:free" },
  { name: "or-deepseek", base: "https://openrouter.ai/api/v1", key: "OPENROUTER_API_KEY", altKey: "OPENROUTER_API_KEY_2", model: "deepseek/deepseek-r1:free" },
  { name: "or-nemotron-ultra", base: "https://openrouter.ai/api/v1", key: "OPENROUTER_API_KEY", altKey: "OPENROUTER_API_KEY_2", model: "nvidia/nemotron-3-ultra-550b-a55b:free" },
  { name: "openrouter", base: "https://openrouter.ai/api/v1", key: "OPENROUTER_API_KEY", altKey: "OPENROUTER_API_KEY_2", model: "openrouter/free" },
  { name: "github", base: "https://models.github.ai/inference", key: "GITHUB_MODELS_TOKEN", altKey: "GITHUB_MODELS_TOKEN_2", model: "openai/gpt-4o-mini" },
  { name: "mistral", base: "https://api.mistral.ai/v1", key: "MISTRAL_API_KEY", altKey: "MISTRAL_API_KEY_2", model: "mistral-small-latest" }];
const LLM_COOL = new Map(); // provider -> cool-until ms: a provider that answered 429 is skipped instead of being retried every cycle (graceful degradation, no quota wasted on known-limited providers)
const LLM_COOL_MS = 120000;
// subrequest accounting (diagnostics only): every outbound fetch in an invocation is counted, retries included.
const SR_SOFT = 52;
// global per-invocation budget (owner-approved 2026-12-29): optional background work (shadow training, explorer, study, evolve)
// is skipped once the invocation is close to the platform's 50-subrequest ceiling, so entry candles, news, calendar and
// position management always fit. Nothing about trading rules changes: only research work is deferred to a later tick.
const SR_TOTAL = 44; let __sr = 0, __srFail = null; { const of = globalThis.fetch.bind(globalThis); globalThis.fetch = async (...a) => { let r; try { r = await of(...a); } catch (e) { __sr++; throw e; } const cs = r && r.headers && r.headers.get ? r.headers.get("cf-cache-status") : null; if (cs !== "HIT") __sr++; return r; }; } // counts only requests Cloudflare actually bills: a cached response (cf-cache-status HIT) is not a subrequest
async function llmChat(env, prompt, maxTokens, task, prefer) { // model routing per task: prefer = manual provider choice from the Telegram bot, tried first with the normal chain as fallback "chat"/"audit" (and default) = strongest first (Gemini, then Groq, OpenRouter); "fast" (news assessor, tagging, classification) = Groq first, Gemini only as fallback, so the free Gemini quota stays for chat. Handled model is logged via env.__route
  const errs = [];
  const P = n => LLM_PROVIDERS.find(x => x.name === n); let names = task === "code" ? ["gemini-pro", "groq", "or-qwen-coder", "or-deepseek", "or-nemotron-ultra", "zai", "cohere"] : task === "fast" ? ["groq", "groq-20b", "zai", "github", "mistral", "workers-ai", "cohere", "openrouter", "gemini"] : ["gemini", "groq", "zai", "github", "mistral", "cohere", "workers-ai", "openrouter"]; // fast tasks keep Gemini LAST (quota saved for chat) but no longer out of the chain: with groq capped and the openrouter free models dead the chain was empty and every review came back unfiltered (2026-12-25)
  if (prefer && P(prefer)) names = [prefer].concat(names.filter(n => n !== prefer)); // manual choice: chosen provider first, the rest of the chain unchanged as fallback
  for (const nm of names) {
    if (nm === "workers-ai") { if (env && env.AI) { try { const r = await env.AI.run(NEWS_AI_MODEL, { messages: [{ role: "user", content: prompt }], max_tokens: maxTokens }); const t = r && (r.response || r.result); if (t) { globalThis.__errs = errs.join(" | ").slice(0, 500); if (env && env.__route) env.__route(task || "chat", "workers-ai"); return { text: typeof t === "string" ? t : JSON.stringify(t), provider: "workers-ai" }; } errs.push("workers-ai:empty"); } catch (e) { errs.push("workers-ai:" + String(e).slice(0, 30)); } } continue; }
    const pr = P(nm); // key rotation (owner request 2026-12-28): the primary key first, then the provider's backup key in the SAME cycle when the primary answers 429/401. Each key is cooled and counted separately, so the primary is retried as soon as its window resets.
    const kNames = (pr.key ? [pr.key] : [""]).concat(pr.altKey ? [pr.altKey] : []);
    for (const kn of kNames) {
      const tag = (!kn || kn === pr.key) ? pr.name : pr.name + "#2";
      if ((LLM_COOL.get(tag) || 0) > Date.now()) { errs.push(tag + ":cool"); continue; }
      const key = kn ? (env && env[kn]) : ""; if (kn && !key) continue;
      try { const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), task === "code" ? 45000 : 12000);
        const r = await fetch(pr.base + "/chat/completions", { method: "POST", signal: ctl.signal, headers: Object.assign({ "content-type": "application/json", accept: "application/json" }, key ? { authorization: "Bearer " + key } : {}), body: JSON.stringify(Object.assign({ model: pr.model, messages: [{ role: "user", content: prompt }], max_tokens: maxTokens, temperature: 0.2 }, pr.name.startsWith("gemini") ? { reasoning_effort: "low" } : {})) }); clearTimeout(to);
        if (env && env.__stat) env.__stat(tag, r.status, r.headers);
        if (r.status === 429 || r.status === 401) { if (r.status === 429) LLM_COOL.set(tag, Date.now() + LLM_COOL_MS); let bd = ""; try { bd = (await r.text()).replace(/\s+/g, " ").slice(0, 110); } catch (e) {} errs.push(tag + ":" + r.status + (r.status === 429 ? " " + ((bd.match(/(per (day|minute)[^.]{0,60}|Limit \d+, Used \d+|try again in [^.]{0,15})/g) || []).join(";") || bd.slice(0, 60)) : "")); continue; }
        if (!r.ok) { let bd = ""; try { bd = (await r.text()).replace(/\s+/g, " ").slice(0, 110); } catch (e) {} errs.push(tag + ":" + r.status + " " + bd.slice(0, 60)); continue; }
        LLM_COOL.delete(tag);
        const raw = await r.text(); let j = null; try { j = JSON.parse(raw); } catch (e) { errs.push(tag + ":nonjson:" + raw.replace(/\s+/g, " ").slice(0, 70)); continue; } const t = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content; if (t) { globalThis.__errs = errs.join(" | ").slice(0, 500); if (env && env.__route) env.__route(task || "chat", tag); return { text: t, provider: tag }; } errs.push(tag + ":empty");
      } catch (e) { if (env && env.__stat) env.__stat(tag, 0, null); errs.push(tag + ":" + String(e).slice(0, 30)); if (/Too many subrequests/i.test(String(e))) __srFail = __sr; }
    } }
  throw new Error("all providers failed " + errs.join(","));
}
// ---------- risk guard (main accounts only; blocks NEW entries, open positions keep their stop/target) ----------
const GUARD = { daily_loss_pct: 3, consec_losses: 4, cooldown_h: 6, drawdown_pct: 10 };
function cairoDay(ms) { return new Date(ms + 2 * 3600000).toISOString().slice(0, 10); }
function nextCairoMidnight(ms) { const d = Date.parse(cairoDay(ms) + "T00:00:00Z") + 86400000 - 2 * 3600000; return d; }
function guardEval(acct, now, nowIso) { // returns a trip record the first time a rule fires, else null
  if (acct.paused) return null; const g = acct.guard; if (g && (g.until === null || g.until > now)) return null; if (g) { if (g.reason === "consec_losses" && (acct.closed || []).length) acct.consec_ack = acct.closed[acct.closed.length - 1].closed; acct.guard = null; } // expired consec-loss cooldown: restart the streak count (also covers trips recorded before consec_ack existed)
  const closed = acct.closed || [], ack = acct.guard_ack || ""; const start = 1000;
  let peak = acct.peak || start; if (acct.balance > peak) peak = acct.balance; acct.peak = peak;
  if ((peak - acct.balance) / peak * 100 >= GUARD.drawdown_pct) return acct.guard = { reason: "drawdown", ts: nowIso, until: null, detail: "هبوط الرصيد " + rnd((peak - acct.balance) / peak * 100, 1) + "% عن القمة" };
  const today = cairoDay(now); const dayPnl = closed.filter(t => cairoDay(Date.parse(t.closed)) === today && (t.closed || "") > ack).reduce((x, t) => x + t.pnl, 0);
  if (dayPnl <= -GUARD.daily_loss_pct / 100 * (acct.balance - dayPnl)) return acct.guard = { reason: "daily_loss", ts: nowIso, until: nextCairoMidnight(now), detail: "خسارة اليوم " + rnd(dayPnl, 2) + "$" };
  const cack = acct.consec_ack || ""; const lastN = closed.filter(t => (t.closed || "") > ack && (t.closed || "") > cack).slice(-GUARD.consec_losses); // consec_ack: after a trip + cooldown only trades closed AFTER the trip count (before: the same 4 old losses re-tripped the guard every 6h forever, since a blocked account can never produce the winning trade that would break the streak)
  if (lastN.length >= GUARD.consec_losses && lastN.every(t => t.pnl < 0)) { acct.consec_ack = lastN[lastN.length - 1].closed; return acct.guard = { reason: "consec_losses", ts: nowIso, until: now + GUARD.cooldown_h * 3600000, detail: GUARD.consec_losses + " خسائر متتالية" }; }
  return null; }
// ---------- costs (port of bot/costs.py, crypto) ----------
function entryFill(side, q) { let { bid, ask, mid } = q; if (!bid || !ask || ask <= bid) { bid = mid * 0.9999; ask = mid * 1.0001; } return (side === 1 ? ask : bid) + side * mid * SLIP_IN / 10000; }
function exitFill(side, q) { let { bid, ask, mid } = q; if (!bid || !ask || ask <= bid) { bid = mid * 0.9999; ask = mid * 1.0001; } return (side === 1 ? bid : ask) - side * mid * SLIP_OUT / 10000; }

// ---------- data ----------
async function jget(url) { const r = await fetch(url, { headers: { "user-agent": "evo-cfbot/1.0" } }); if (!r.ok) throw new Error(url.slice(0, 60) + " " + r.status); return r.json(); }
function parseK(raw) { return raw.map(k => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] })); }
function resample4h(c) { const P = 14400000, out = []; let cur = null; for (const k of c) { const b = Math.floor(k.t / P) * P; if (!cur || cur.t !== b) { cur = { t: b, o: k.o, h: k.h, l: k.l, c: k.c, v: k.v }; out.push(cur); } else { cur.h = Math.max(cur.h, k.h); cur.l = Math.min(cur.l, k.l); cur.c = k.c; cur.v += k.v; } } return out.length > 1 ? out.slice(1) : out; }
async function klines(sym, tf) {
  if (tf === "4h") return resample4h(parseK(await jget(`${BIN}/api/v3/klines?symbol=${sym}&interval=1h&limit=800`)));
  return parseK(await jget(`${BIN}/api/v3/klines?symbol=${sym}&interval=${tf}&limit=200`));
}
function parseYahoo(j) { const r = j.chart.result[0], ts = r.timestamp || [], q = r.indicators.quote[0], out = [];
  for (let i = 0; i < ts.length; i++) { const c = q.close[i]; if (c === null || c === undefined) continue; out.push({ t: ts[i] * 1000, o: q.open[i] ?? c, h: q.high[i] ?? c, l: q.low[i] ?? c, c, v: (q.volume && q.volume[i]) || 0 }); } return out; }
async function fxKlines(sym, tf) { const [iv, rg] = YAHOO[tf]; const j = await jget(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=${iv}&range=${rg}`); const k = parseYahoo(j); return tf === "4h" ? resample4h(k) : k; }
async function fxQuotes(syms, now) { const out = {}; await Promise.all(syms.map(async sym => { try { const j = await jget(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1m&range=1d`); const m = j.chart.result[0].meta; const px = +m.regularMarketPrice, t = (+m.regularMarketTime || 0) * 1000; if (px > 0) out[sym] = { mid: px, bid: null, ask: null, ts: t, stale: !t || now - t > 1200000 }; } catch (e) {} })); return out; }
async function quotes(syms) {
  const out = {};
  const arr = await jget(`${BIN}/api/v3/ticker/bookTicker?symbols=${encodeURIComponent(JSON.stringify(syms))}`);
  for (const d of arr) { const bid = +d.bidPrice, ask = +d.askPrice; if (bid > 0 && ask > 0) out[d.symbol] = { bid, ask, mid: (bid + ask) / 2 }; }
  return out;
}

// ---------- paper broker ----------
function closePos(acct, pos, q, reason, nowIso) {
  const mk = pos.market || (/=X$/.test(pos.symbol) ? "forex" : "crypto"); const fill = exitFillM(mk, pos.symbol, pos.side, q);
  const gross = pos.side * (fill - pos.entry) / pos.entry * pos.qty_usd;
  const fees = pos.qty_usd * (pos.fee || 0) * 2;
  const swap = mk === "forex" ? fxSwapUsd(pos.symbol, pos.side, pos.qty_usd, pos.entry, rolloversCrossed(pos.opened, nowIso)) : 0;
  const pnl = rnd(gross - fees + swap, 2);
  acct.balance = rnd(acct.balance + pnl, 2);
  const rec = { genome: pos.genome || null, symbol: pos.symbol, side: pos.side, entry: pos.entry, entry_mid: pos.entry_mid, exit: rnd(fill, 8), exit_mid: rnd(q.mid, 8), qty_usd: pos.qty_usd, pnl, pnl_pct: rnd(pnl / pos.qty_usd * 100, 3), fees: rnd(fees, 4), swap: rnd(swap, 4), gross: rnd(gross, 4), opened: pos.opened, closed: nowIso, reason, tools: pos.tools || [], ctx: pos.ctx, stop: pos.stop, target: pos.target };
  acct.closed.push(rec); if (acct.closed.length > 300) acct.closed = acct.closed.slice(-300);
  acct.positions = acct.positions.filter(p => p !== pos);
  return rec;
}
// hypothetical trade for a blocked signal: same fill model, fees, stop, target and hold as a real entry would have had
function hypPos(g, side, q, atr, market) { const fill = entryFillM(market, q.sym || "", side, q); return { e: rnd(fill, 8), sl: rnd(fill - side * g.stop_atr * atr, 8), tp: rnd(fill + side * g.target_atr * atr, 8), fee: market === "forex" ? 0 : FEE, h: Math.min(12, Math.max(1, holdH(g))) }; }
function posId(g, sym, nowIso) { return g.id + "-" + sym + "-" + nowIso.replace(/:/g, "").slice(0, 15); }
function heldCandles(pos, tf, now) { const ms = TF_MS[tf]; const om = Date.parse(pos.opened); const total = Math.floor(now / ms) - Math.floor(om / ms);
  if ((pos.market || (/=X$/.test(pos.symbol) ? "forex" : "crypto")) !== "forex") return total;
  let n = 0; for (let b = Math.floor(om / ms) + 1; b <= Math.floor(now / ms) && n < 2000; b++) if (marketOpen("forex", b * ms)) n++; return n; }
function watch(st, qs, now, nowIso) {
  const closed = [];
  for (const [tf, acct] of Object.entries(st.accounts)) for (const pos of [...acct.positions]) {
    const cap = holdCandles(HOLD_H[tf][3], tf); if (pos.max_hold > cap) { pos.max_hold = cap; st.dirty = true; } // pre-migration positions kept raw candle counts (384 old "cycles" on 1d ≈ a year); clamp to the timeframe's ladder max so the timeout exit still works
    const q = qs[pos.symbol]; if (!q || q.stale) continue; const live = q.mid; let lvl = null, why = null;
    if (pos.side === 1) { if (live <= pos.stop) { lvl = pos.stop; why = "stop-live"; } else if (live >= pos.target) { lvl = pos.target; why = "target-live"; } }
    else { if (live >= pos.stop) { lvl = pos.stop; why = "stop-live"; } else if (live <= pos.target) { lvl = pos.target; why = "target-live"; } }
    if (!why && pos.trail) {
      if (pos.side === 1 && live > pos.best) { pos.best = live; pos.stop = Math.max(pos.stop, rnd(pos.best - (pos.target - pos.entry) * 0.5, 8)); st.dirty = true; }
      else if (pos.side === -1 && live < pos.best) { pos.best = live; pos.stop = Math.min(pos.stop, rnd(pos.best + (pos.entry - pos.target) * 0.5, 8)); st.dirty = true; }
    }
    if (!why && heldCandles(pos, tf, now) >= pos.max_hold) { lvl = live; why = "timeout"; }
    if (!why) continue;
    let mid = lvl; if (why === "stop-live") mid = pos.side === 1 ? Math.min(lvl, live) : Math.max(lvl, live); if (why === "timeout") mid = live;
    const rec = closePos(acct, pos, why === "timeout" ? { bid: q.bid, ask: q.ask, mid } : { mid }, why, nowIso); rec.tf = tf; closed.push(rec); st.dirty = true;
  }
  return closed;
}


const TF_ORDER_UI = ["5m", "15m", "1h", "4h", "1d"];
function buildDash(st, qs, now, nowIso, market) {
  const accounts = {}, positions = []; let bal = 0, unrealT = 0, open = 0, trades = 0, wins = 0;
  for (const tf of TF_ORDER_UI) { const a = st.accounts[tf]; if (!a) continue;
    let unreal = 0;
    for (const p of a.positions) { const q = qs[p.symbol]; let u = null, px = null, ex = null;
      if (q) { px = q.mid; ex = exitFillM(market, p.symbol, p.side, q); const gross = p.side * (ex - p.entry) / p.entry * p.qty_usd; const sw = market === "forex" ? fxSwapUsd(p.symbol, p.side, p.qty_usd, p.entry, rolloversCrossed(p.opened, nowIso)) : 0; u = rnd(gross - p.qty_usd * (p.fee || 0) * 2 + sw, 2); unreal += u; }
      positions.push({ market, tf, symbol: p.symbol, side: p.side, entry: p.entry, stop: p.stop, target: p.target, qty_usd: p.qty_usd, opened: p.opened, price: px, exit_price: ex, unrealized: u, tools: p.tools || [], stale: !q || !!q.stale, hold_candles: heldCandles(p, tf, now), max_hold: p.max_hold, max_hold_h: p.max_hold_h || Math.round(p.max_hold * TF_MS[tf] / 3600000), tf_ms: TF_MS[tf], fee: p.fee }); }
    const w = a.closed.filter(t => t.pnl > 0).length; const g = (st.genomes || {})[tf];
    accounts[tf] = { paused: !!a.paused, guard: (a.guard && (a.guard.until === null || a.guard.until > now)) ? { reason: a.guard.reason, detail: a.guard.detail, ts: a.guard.ts, until: a.guard.until ? iso(a.guard.until) : null } : null, limits: GUARD,  balance: rnd(a.balance, 2), pnl_total: rnd(a.closed.reduce((x, t) => x + t.pnl, 0), 2), trades: a.closed.length, wins: w, losses: a.closed.length - w, winrate: a.closed.length ? rnd(w / a.closed.length * 100, 1) : 0, open: a.positions.length, unrealized: rnd(unreal, 2), signals: [], champion: g ? { id: g.id, gen: g.gen || 0, tools: Object.keys(g.tools).sort(), source: "champion" } : null };
    bal += a.balance; unrealT += unreal; open += a.positions.length; trades += a.closed.length; wins += w; }
  const equity = rnd(bal + unrealT, 2);
  const ledger = []; for (const [tf, a] of Object.entries(st.accounts)) for (const t of a.closed) ledger.push(Object.assign({ tf, market }, t));
  ledger.sort((x, y) => (x.closed || "").localeCompare(y.closed || ""));
  return { generated: nowIso, equity,
    summary: { market, filt: { by: st.meta.filt || [], day: st.meta.fday || null, attrib: st.meta.attrib || {}, weak: st.meta.weak || null, tune: st.meta.tune || null, ev_next: st.meta.ev_next || [], cal_dbg: st.meta.cal_dbg || null }, paused: Object.values(st.accounts).length > 0 && Object.values(st.accounts).every(x => x.paused), guard: Object.entries(st.accounts).filter(([, x]) => x.guard && (x.guard.until === null || x.guard.until > now)).map(([tf, x]) => tf + ':' + x.guard.reason), limits: GUARD, news: st.news ? { blocks: Object.entries(st.news.blocks || {}).filter(([, b]) => b.until > now).map(([k, b]) => ({ symbol: k, src: b.src || "news", since: b.ts, title: (b.title || "").slice(0, 120), reason: b.reason })), log: (st.news.log || []).slice(-5), fetched: st.news.fetched || 0, feeds: st.news.feeds || {}, ai_last: st.news.ai_last || null, ai_calls_today: st.news.ai_calls || 0, assess: st.news.assess_last || null, mood: Object.entries(st.news.mood || {}).filter(([, m]) => m && now - m.ts <= MOOD_MAX_AGE_MS && m.s !== 0).map(([k, m]) => ({ symbol: k, score: m.s })), sources: st.news.src_summary || [], types: st.news.type_summary || [], impact_recent: st.news.impact_recent || [], impact_pending: st.news.impact_pending || 0, impact_total: st.news.impact_total || 0, mood_corr: st.news.mood_corr || {}, mood_n: st.news.mood_n || 0, mood_ts: st.news.mood_ts || null, stats: (st.news.stats || {})[cairoDay(now)] || {}, cap: NEWS_AI_DAILY_CAP } : null, started: st.started, equity, balance: rnd(bal, 2), unrealized: rnd(unrealT, 2), open_positions: open, trades, wins, winrate: trades ? rnd(wins / trades * 100, 1) : 0, runs: st.meta.ticks, population: Object.keys(st.genomes || {}).length, generation: 0, llm_injected: 0, accounts, positions, decisions: (st.decisions || []).slice(-120), learning: {} },
    ledger: ledger.slice(-300) };
}

// ---------- the durable object holding the state ----------
// ---- LLM experiments (owner "نفذ" 2026-12-04): a filter layer over the candidates the pool produces, and an independent
// hourly LLM desk. PAPER ONLY. The pool, the champions, RULES_V and the promotion rules are untouched: the filter's verdict
// is applied to two separate mirror accounts (approved / rejected), so the 30-trade comparison measures the filter itself
// instead of contaminating genome fitness or the freeze. Calls are made from the scheduled handler one at a time.
const LLMX = { qmax: 40, perHour: 8, perDay: 150, deskMaxPos: 2, size: 0.05, batchMax: 4, ctxTtlMs: 30 * 60000, ctxTtlFastMs: 10 * 60000, failStreakMax: 3, corrStreakMax: 3, corrWindow: 20, corrSamePct: 80, deskGapMs: 15 * 60000 }; // TTL by frame: 10 min for 1m/5m/15m candidates, 30 min for 1h and above // consumption control: batch up to 4 candidates per call, reuse a 30-min context cache, stop calling after 3 straight failures in an hour
function parseLlmReview(text) { try { const m = String(text || "").match(/\{[\s\S]*\}/); const j = JSON.parse(m ? m[0] : String(text || "")); const a = j.approve; const ok = a === true ? true : a === false ? false : null; if (ok === null) return null; const conf = Math.max(0, Math.min(1, +j.confidence || 0)); return { ok, conf, reason: String(j.reason_ar || j.reason || "").slice(0, 180) }; } catch (e) { return null; } }
function parseLlmBatch(text, n) { // batched filter review: one entry per candidate index, anything malformed stays null (= unfiltered, never a silent approve)
  const m = String(text || "").match(/\{[\s\S]*\}/); if (!m) return null; let j = null; try { j = JSON.parse(m[0]); } catch (e) { return null; }
  const arr = j && Array.isArray(j.verdicts) ? j.verdicts : null; if (!arr) return null;
  const out = new Array(n).fill(null);
  for (const v of arr) { if (!v) continue; const k = Number(v.i); if (!Number.isInteger(k) || k < 0 || k >= n) continue;
    const ap = v.approve; if (ap !== true && ap !== false) continue;
    out[k] = { ok: ap, conf: Math.max(0, Math.min(1, Number(v.confidence) || 0)), reason: String(v.reason_ar || v.reason || "").slice(0, 200) }; }
  return out; }
function deskDue(desk, hour, now, triesMax, gapMs) { // one desk attempt at a time: retries are spaced so a burst never burns the whole hour's budget against the same rate limit
  const d = desk || {}; if (d.hour === hour) return false; if ((d.tries || 0) >= triesMax) return false; if (now - (d.lastTry || 0) < gapMs) return false; return true; }
function llmCorr(dirs, prev) { // batch-mood monitor: flags batches that judge everything alike and switches to one call per candidate
  const st = Object.assign({ streak: 0, hist: [], single: false, switchedAt: null }, prev || {});
  const d = (Array.isArray(dirs) ? dirs : []).filter(x => x === 0 || x === 1);
  if (d.length >= 2 && d.every(x => x === d[0])) st.streak = (st.streak || 0) + 1; else st.streak = 0;
  st.hist = (st.hist || []).concat(d).slice(-LLMX.corrWindow);
  const ones = st.hist.filter(x => x === 1).length, n = st.hist.length;
  st.samePct = n >= LLMX.corrWindow ? Math.round(Math.max(ones, n - ones) / n * 1000) / 10 : 0;
  if (!st.single && ((st.streak || 0) >= LLMX.corrStreakMax || (n >= LLMX.corrWindow && st.samePct > LLMX.corrSamePct))) st.single = true;
  return st; }
function llmPreScreen(it, log, now) { // deterministic pre-screen: no call is spent on an obvious duplicate or an obviously weak candidate
  const l = (Array.isArray(log) ? log : []).slice(-40);
  if (l.some(x => x && x.sym === it.sym && x.tf === it.tf && x.side === it.side && now - Date.parse(x.at) < 45 * 60000)) return { skip: true, why: "dup" };
