// usage: node scripts/proof-battery.mjs [--out docs/data/proof-battery.json] [--runs 100] [--quick] [--selftest]
// Harsher pre-real-money proof battery (user-approved plan 2026-12-02, part 3; Claude critique rec 3).
// Offline lab work only: never touches the live worker beyond one read-only /state fetch.
// PRE-REGISTERED criteria (written before results are seen, frozen in docs/notes/dev-freeze-2026-12-02.md):
//   a candidate PASSES only if, on the FULL available history (5+ years where listed), it has:
//   1. n >= 100 trades on normal cost;
//   2. net sum > 0 after 4x fees AND after 4x fees with the cost gate tightened 4x;
//   3. positive net sum in at least 2 of 3 market regimes (BTC 90d return: bull > +20%, bear < -20%, else range);
//   4. positive net sum in at least 60% of calendar years present;
//   5. beats equal-weight buy-and-hold of the universe over the same span (net sum vs B&H total return);
//   6. p < 0.05 vs the worst of random/short/long baselines (same times, costs, stop/target);
//   7. max drawdown of the compounded equity curve (each trade sized at the genome's own paper size_pct of equity) <= 30% of peak.
// Anything short of a full pass = NOT proven. This battery complements the 6h gate; it does not replace
// the 30-forward-live-trades GO-LIVE rule, which stays the final judge.
import fs from "fs"; import path from "path"; import { execSync } from "child_process";
import { makeEngine } from "./backtestlib.mjs"; import { makeLoader } from "./klines.mjs";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."); const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const QUICK = process.argv.includes("--quick"), SELFTEST = process.argv.includes("--selftest");
// ---- regime + slicing math (pure, self-tested) ----
export function regimeAt(times, closes, t, { lb = 90, up = 0.2, dn = -0.2 } = {}) { // BTC-index regime at time t
  let lo = 0, hi = times.length; while (lo < hi) { const m = (lo + hi) >> 1; if (times[m] <= t) lo = m + 1; else hi = m; } const i = lo - 1;
  if (i < lb) return "range"; const r = closes[i] / closes[i - lb] - 1; return r > up ? "bull" : r < dn ? "bear" : "range"; }
export function maxDD(nets) { let peak = 0, cur = 0, dd = 0; for (const x of nets) { cur += x; if (cur > peak) peak = cur; const d = peak - cur; if (d > dd) dd = d; } return +dd.toFixed(2); }
export function tStats(trades) { const n = trades.length; if (!n) return { n: 0, sum: 0, mean: null, win: null, maxdd: 0 }; const nets = trades.map(t => t.net); const sum = nets.reduce((a, x) => a + x, 0); return { n, sum: +sum.toFixed(2), mean: +(sum / n).toFixed(3), win: +(trades.filter(t => t.net > 0).length / n).toFixed(3), maxdd: maxDD(nets) }; }
// equity curve at the genome's own paper position size (size_pct of equity per trade, compounded);
// drawdown as % of peak equity — the unit the pre-registered 30% criterion is written in.
export function eqStats(trades, f) { const frac = (f > 0 && f <= 1) ? f : 0.03; let eq = 1, peak = 1, dd = 0; for (const t of trades) { eq *= 1 + (t.net / 100) * frac; if (eq > peak) peak = eq; const d = (peak - eq) / peak * 100; if (d > dd) dd = d; } return { equity: +eq.toFixed(3), maxdd_pct: +dd.toFixed(2), size_frac: frac }; }
export function byKey(trades, keyFn) { const m = {}; for (const t of trades) { const k = keyFn(t); (m[k] = m[k] || []).push(t); } const out = {}; for (const k of Object.keys(m)) out[k] = tStats(m[k]); return out; }
if (SELFTEST) { let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log("FAIL " + m); } else console.log("ok " + m); };
  const ts = [], cs = []; for (let i = 0; i < 400; i++) { ts.push(i * 86400000); cs.push(i < 200 ? 100 * Math.pow(1.003, i) : 100 * Math.pow(1.003, 200) * Math.pow(0.997, i - 200)); }
  ok(regimeAt(ts, cs, ts[150]) === "bull", "rising 90d = bull"); ok(regimeAt(ts, cs, ts[390]) === "bear", "falling 90d = bear"); ok(regimeAt(ts, cs, ts[10]) === "range", "warm-up = range");
  ok(maxDD([5, -2, -10, 3]) === 12, "maxDD from peak"); ok(maxDD([]) === 0, "empty maxDD");
  const e0 = eqStats([{ net: 100 }, { net: -50 }], 1); ok(Math.abs(e0.equity - 1) < 1e-9 && Math.abs(e0.maxdd_pct - 50) < 1e-9, "eqStats compounds and measures dd from peak");
  const e1 = eqStats([{ net: -10 }], 0.03); ok(Math.abs(e1.maxdd_pct - 0.3) < 1e-9, "position size scales drawdown");
  const st0 = tStats([{ net: 1 }, { net: -0.5 }, { net: 2 }]); ok(st0.n === 3 && st0.sum === 2.5 && st0.win === 0.667, "tStats basics");
  const bk = byKey([{ net: 1, t: 0 }, { net: 2, t: 0 }, { net: -1, t: 86400000 * 400 }], t => Math.floor(t.t / (86400000 * 365))); ok(Object.keys(bk).length === 2 && bk[0].sum === 3, "byKey groups");
  if (fail) { console.log("BATTERY SELFTEST FAILED: " + fail); process.exit(1); } console.log("battery selftest ok"); process.exit(0); }
const out = arg("--out", "docs/data/proof-battery.json"), RUNS = +arg("--runs", QUICK ? 10 : 100);
const W = "https://evo-cfbot.mahmouudelsayd640.workers.dev", HOST = "https://data-api.binance.vision";
const SYMS = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT", "XRPUSDT", "DOGEUSDT", "ADAUSDT", "AVAXUSDT", "LINKUSDT", "TRXUSDT"];
const B = `/tmp/pb-built-${process.pid}.js`, MM = `/tmp/pb-mod-${process.pid}.mjs`; execSync(`node scripts/build.mjs ${B}`, { cwd: root, stdio: "pipe" }); execSync(`sh scripts/mkmod.sh ${B} ${MM}`, { cwd: root }); const M = await import(MM);
const st = await (await fetch(`${W}/state?market=crypto`)).json();
const byId = new Map(); for (const g of [].concat(st.population || [], st.gpop || [])) if (g && g.id && g.tools) byId.set(g.id, g);
// candidates: champions on battery tfs + top-3 training genomes per battery tf by fitness + two documented benchmarks
const TFS = ["1d", "4h"], cands = new Map();
for (const tf of TFS) { const cid = (st.champions || {})[tf]; if (cid && byId.has(cid)) cands.set(cid, byId.get(cid));
  const pool = [].concat(st.gpop || []).filter(g => g && g.tf === tf && g.tools).sort((a, b) => (b.fitness || 0) - (a.fitness || 0)).slice(0, 3); for (const g of pool) cands.set(g.id, g); }
// documented fixed benchmarks (never trained, params chosen before looking at any result): classic slow trend on 1d, faster trend on 4h
cands.set("bench-trend-1d", { id: "bench-trend-1d", tf: "1d", tools: { ema_trend: { fast: 20, slow: 50 }, adx: { period: 14, min: 20 }, roc: { period: 12 } }, entry_min: 2, stop_atr: 2, target_atr: 4, size_pct: 0.03, max_hold_h: 720, trail: true, benchmark: true }); // 3 tools: the engine enforces MIN_AGREE=3, a 2-tool genome can never fire
cands.set("bench-trend-4h", { id: "bench-trend-4h", tf: "4h", tools: { ema_trend: { fast: 10, slow: 30 }, macd: { fast: 12, slow: 26, signal: 9 }, roc: { period: 10 } }, entry_min: 2, stop_atr: 1.5, target_atr: 3, size_pct: 0.03, max_hold_h: 168, trail: true, benchmark: true });
const TOTAL = QUICK ? 600 : 99999, load = makeLoader(HOST);
const data = {}; for (const tf of TFS) { data[tf] = {}; for (const s of SYMS) data[tf][s] = await load(s, tf, TOTAL); }
const ftf4h = M.FILTER_TF["4h"]; if (ftf4h && ftf4h !== "self" && ftf4h !== "4h" && !data[ftf4h]) { data[ftf4h] = {}; for (const s of SYMS) data[ftf4h][s] = await load(s, ftf4h, TOTAL); }
const engine = makeEngine(M, data);
// universe span + equal-weight buy-and-hold (1d closes, common start)
const ref = data["1d"].BTCUSDT, t0 = Math.max(...SYMS.map(s => data["1d"][s][0].t)), t1 = Math.min(...SYMS.map(s => data["1d"][s][data["1d"][s].length - 1].t));
const bh = SYMS.map(s => { const a = data["1d"][s].filter(k => k.t >= t0 && k.t <= t1); return a[a.length - 1].c / a[0].c - 1; }); const bhEW = +(100 * bh.reduce((a, x) => a + x, 0) / bh.length).toFixed(2);
const rTimes = ref.map(k => k.t), rCloses = ref.map(k => k.c);
const FEE4_EXTRA = 3 * 2 * M.FEE * 100; // x4 total fees: trades already carry 2*FEE; add 3 more round-trips worth
const res = { generated: new Date().toISOString(), quick: QUICK, universe: SYMS, tfs: TFS, span: { from: new Date(t0).toISOString().slice(0, 10), to: new Date(t1).toISOString().slice(0, 10), years: +((t1 - t0) / 31557600000).toFixed(2) }, buyhold_equal_weight_pct: bhEW, criteria: "pass requires: n>=100; net>0 at x4 fees (gate tightened 4x too); positive net in >=2 of 3 regimes; positive net in >=60% of years; beats equal-weight buy-and-hold; p<0.05 vs worst of random/short/long; maxDD<=30%. Pre-registered 2026-12-02 before results.", candidates: {} };
for (const g of cands.values()) { const tf = g.tf; if (!TFS.includes(tf)) continue;
  const sig = engine.precompute(g, tf);
  const t1x = engine.simulate(g, tf, sig, true, M.COST_MULT);
  const t4x = engine.simulate(g, tf, sig, true, M.COST_MULT * 4).map(t => Object.assign({}, t, { net: +(t.net - FEE4_EXTRA).toFixed(3) }));
  const full = tStats(t1x), x4 = tStats(t4x); const eq = eqStats(t1x, g.size_pct), eq4 = eqStats(t4x, g.size_pct);
  const years = byKey(t1x, t => new Date(t.t).getUTCFullYear());
  const regimes = byKey(t1x, t => regimeAt(rTimes, rCloses, t.t));
  let p = null; try { const ev = engine.evaluate(g, tf, { randomRuns: RUNS, gateOnly: true, skipWeak: true }); p = ev.variants.with_cost_gate.p_value_vs_best_baseline; } catch (e) {}
  const yrVals = Object.values(years), rgVals = ["bull", "bear", "range"].map(k => regimes[k]).filter(x => x && x.n >= 10);
  const checks = { n100: full.n >= 100, net_x4: x4.sum > 0, regimes_2of3: rgVals.filter(x => x.sum > 0).length >= 2, years_60pct: yrVals.length > 0 && yrVals.filter(x => x.sum > 0).length / yrVals.length >= 0.6, beats_bh: full.sum > bhEW, p05: p !== null && p < 0.05, dd30: eq.maxdd_pct <= 30 };
  const pass = Object.values(checks).every(Boolean);
  res.candidates[g.id] = { tf, benchmark: !!g.benchmark, full_cost: full, x4_cost: x4, equity_x1: eq, equity_x4: eq4, years, regimes, p_vs_baselines: p, checks, verdict: pass ? "PASS" : "NOT PROVEN" };
  console.log(tf, g.id, "n", full.n, "sum", full.sum, "x4", x4.sum, "p", p, pass ? "PASS" : "NOT PROVEN"); }
fs.mkdirSync(path.dirname(path.join(root, out)), { recursive: true }); fs.writeFileSync(path.join(root, out), JSON.stringify(res, null, 1)); console.log("wrote", out, Object.keys(res.candidates).length, "candidates, span", res.span.from, "->", res.span.to, "B&H", bhEW + "%");
