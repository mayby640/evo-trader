// usage: node scripts/backtest-gate-fx.mjs [--out reports/fx-counterfactual.json] [--runs 300] [--ids id1,id2]
// Counterfactual for retired FOREX genomes (evidence only: never touches the live bot). Replays Yahoo history through
// the bot's OWN signal() with the forex cost model: spread+slippage via fxEntryFill/fxExitFill, overnight swap via
// fxSwapUsd (triple on Wednesday), entries only while the market is open. Same dev/holdout 60/40 chronological split
// as the crypto gate; genomes are never fitted, so the holdout stays an out-of-sample test.
import fs from "fs"; import path from "path"; import { execSync } from "child_process"; import { splitData } from "./backtestlib.mjs";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."); const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const out = arg("--out", "reports/fx-counterfactual.json"), RUNS = +arg("--runs", 300), FRAC = 0.6;
const W = "https://evo-cfbot.mahmouudelsayd640.workers.dev"; const KEY = fs.readFileSync("/tmp/evo/ctrl.key", "utf8").trim();
const B = `/tmp/btgfx-built-${process.pid}.js`, MM = `/tmp/btgfx-mod-${process.pid}.mjs`; execSync(`node scripts/build.mjs ${B}`, { cwd: root, stdio: "pipe" }); execSync(`sh scripts/mkmod.sh ${B} ${MM}`, { cwd: root }); const M = await import(MM);
const gj = await (await fetch(`${W}/genomes?market=forex`, { headers: { "x-ctrl-key": KEY } })).json();
if (!gj.genomes) throw new Error("genomes endpoint: " + JSON.stringify(gj).slice(0, 120));
const idArg = arg("--ids", null); const want = idArg ? new Set(idArg.split(",")) : null;
const genomes = gj.genomes.filter(x => x.retired && x.g && x.g.tools && (!want || want.has(x.id))).map(x => x.g);
console.log("retired forex genomes to evaluate:", genomes.length);
const SYMS = Object.keys(M.FX_SPREAD);
async function yload(sym, tf) { const [iv, rg] = M.YAHOO[tf]; const j = await (await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=${iv}&range=${rg}`, { headers: { "user-agent": "evo-btgfx" } })).json(); const k = M.parseYahoo(j); return tf === "4h" ? M.resample4h(k) : k; }
// forex engine: same replay as backtestlib.makeEngine, with forex fills, swap, and market-hours gating
function makeFxEngine(M, data) {
  const W = 300, atrCache = new Map();
  const ftfOf = tf => M.FILTER_TF[tf] === "self" ? tf : M.FILTER_TF[tf];
  const closeT = (tf, k) => k.t + M.TF_MS[tf];
  function upTo(arr, tf, T) { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (closeT(tf, arr[m]) <= T) lo = m + 1; else hi = m; } return lo; }
  function window(tf, sym, T, D = data) { const a = D[tf][sym]; const n = upTo(a, tf, T); return a.slice(Math.max(0, n - W), n); }
  function decision(g, tf, sym, i, D = data) { const a = D[tf][sym]; const T = closeT(tf, a[i]); const kl = a.slice(Math.max(0, i - W + 1), i + 1); if (kl.length < 60) return null;
    const ftf = ftfOf(tf); const fkl = ftf === tf ? kl : window(ftf, sym, T, D); const [side] = M.signal(g, kl, fkl, null); if (side === null) return { side: null };
    return { side, atr: M.curAtr(kl) }; }
  function atrAt(tf, sym, i) { const k = tf + sym + i; let v = atrCache.get(k); if (v === undefined) { const a = data[tf][sym]; v = M.curAtr(a.slice(Math.max(0, i - W + 1), i + 1)); atrCache.set(k, v); } return v; }
  function precompute(g, tf) { const out = {}; for (const sym of Object.keys(data[tf])) { const a = data[tf][sym]; const arr = new Array(a.length).fill(null); for (let i = 60; i < a.length - 1; i++) { const d = decision(g, tf, sym, i); if (d && d.side !== null) arr[i] = d.side; } out[sym] = arr; } return out; }
  function simulate(g, tf, entries, gate, mult) {
    const syms = Object.keys(data[tf]); const n = Math.min(...syms.map(s => data[tf][s].length)); const trades = []; const open = {}; const maxH = M.holdCandles(M.holdH(g), tf);
    const off = {}; for (const s of syms) off[s] = data[tf][s].length - n;
    for (let i = 60; i < n - 1; i++) {
      for (const sym of syms) { const p = open[sym]; if (!p) continue; const bar = data[tf][sym][i + off[sym]]; if (!bar || bar.t <= p.entryT) continue; p.held++; let ex = null, why = null;
        if (p.side === 1) { if (bar.o <= p.stop) { ex = bar.o; why = "stop"; } else if (bar.l <= p.stop) { ex = p.stop; why = "stop"; } else if (bar.h >= p.tp) { ex = p.tp; why = "target"; } }
        else { if (bar.o >= p.stop) { ex = bar.o; why = "stop"; } else if (bar.h >= p.stop) { ex = p.stop; why = "stop"; } else if (bar.l <= p.tp) { ex = p.tp; why = "target"; } }
        if (!why && p.held >= maxH) { ex = bar.c; why = "timeout"; }
        if (!why && g.trail) { if (p.side === 1 && bar.h > p.best) { p.best = bar.h; p.stop = Math.max(p.stop, p.best - (p.tp - p.entry) * 0.5); } else if (p.side === -1 && bar.l < p.best) { p.best = bar.l; p.stop = Math.min(p.stop, p.best + (p.entry - p.tp) * 0.5); } }
        if (why) { const xf = M.fxExitFill(sym, p.side, ex); const nights = M.rolloversCrossed(new Date(p.entryT).toISOString(), new Date(bar.t).toISOString()); const swapPct = M.fxSwapUsd(sym, p.side, 100, p.entry, nights); const net = p.side * (xf - p.entry) / p.entry * 100 + swapPct; trades.push({ sym, side: p.side, net, why, t: p.entryT }); delete open[sym]; } }
      if (Object.keys(open).length >= 4) continue;
      for (const sym of syms) { if (open[sym] || Object.keys(open).length >= 4) continue; const side = entries[sym][i + off[sym]]; if (!side) continue; const nb = data[tf][sym][i + 1 + off[sym]]; if (!nb) continue; if (!M.marketOpen("forex", nb.t)) continue; const at = atrAt(tf, sym, i + off[sym]); if (!(at > 0)) continue;
        const entry = M.fxEntryFill(sym, side, nb.o); const stop = entry - side * g.stop_atr * at, tp = entry + side * g.target_atr * at;
        if (gate) { const cost = (M.fxEntryFill(sym, side, nb.o) - M.fxExitFill(sym, side, nb.o)) / nb.o; if (g.target_atr * at / nb.o < (M.costMult ? M.costMult(tf, mult) : mult) * cost) continue; }
        open[sym] = { side, entry, stop, tp, best: entry, held: 0, entryT: nb.t - 1 }; }
    }
    return trades;
  }
  const stat = t => { const n = t.length; if (!n) return { n: 0, win: null, mean: null, sum: 0 }; const sum = t.reduce((a, x) => a + x.net, 0); return { n, win: +(t.filter(x => x.net > 0).length / n).toFixed(3), mean: +(sum / n).toFixed(3), sum: +sum.toFixed(2) }; };
  function rng(seed) { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; }
  function randomEntries(tf, seed, p, mode = "random") { const r = rng(seed), out = {}; for (const sym of Object.keys(data[tf])) { const a = data[tf][sym]; out[sym] = a.map((_, i) => { if (!(i >= 60 && r() < p)) return null; const c = r() < 0.5 ? 1 : -1; return mode === "short" ? -1 : mode === "long" ? 1 : c; }); } return out; }
  function evaluate(g, tf, opts = {}) { const R = opts.randomRuns || 30, p = opts.p || 0.02, mult = opts.mult || M.COST_MULT; const sig = precompute(g, tf); const mine = stat(simulate(g, tf, sig, true, mult)); let pvMax = 0, anyBase = false;
    const skip = mine.n < 30 || mine.mean === null || mine.mean <= 0;
    for (const mode of skip ? [] : ["random", "short", "long"]) { const means = []; for (let k = 0; k < R; k++) { const x = stat(simulate(g, tf, randomEntries(tf, 1000 + k * 7919, p, mode), true, mult)); if (x.n >= 1) means.push(x.mean); }
      means.sort((a, b) => a - b); const pv = mine.mean === null || !means.length ? null : +((means.filter(m => m >= mine.mean).length + 1) / (means.length + 1)).toFixed(4); if (pv !== null) { anyBase = true; pvMax = Math.max(pvMax, pv); } }
    return { strategy: mine, p_value_vs_best_baseline: anyBase ? +pvMax.toFixed(4) : null }; }
  return { evaluate };
}
const res = { market: "forex", generated: new Date().toISOString(), rule: "dev/holdout = 60/40 chronological split of Yahoo history per tf (15m: 5d, 1h/4h: 3mo, 1d: 2y); forex costs: spread+slip both sides, overnight swap (triple Wed), entries only while the market is open; cost gate 4x (8x on 15m). restore candidate = holdout n>=30 and holdout mean>0. confirmed dead = dev n>=30 and dev mean<=0 and holdout n>=30 and holdout mean<=0.", dev_frac: FRAC, random_runs: RUNS, genomes: {} };
const tfs = [...new Set(genomes.map(g => g.tf))].filter(tf => M.YAHOO[tf] && M.TF_MS[tf]);
for (const tf of tfs) {
  const need = new Set([tf, M.FILTER_TF[tf] === "self" ? tf : M.FILTER_TF[tf]]); const data = {};
  for (const f of need) { data[f] = {}; for (const s of SYMS) { data[f][s] = await yload(s, f); if (!data[f][s].length) throw new Error("no Yahoo data " + s + " " + f); } }
  const sp = splitData(M, data, tf, FRAC); const dE = makeFxEngine(M, sp.dev), hE = makeFxEngine(M, sp.hold);
  for (const g of genomes.filter(x => x.tf === tf)) { const d = dE.evaluate(g, tf, { randomRuns: RUNS }), h = hE.evaluate(g, tf, { randomRuns: RUNS });
    const e = { tf, dev: { n: d.strategy.n, mean: d.strategy.mean }, holdout_n: h.strategy.n, holdout_mean: h.strategy.mean, p: h.p_value_vs_best_baseline };
    e.class = (e.holdout_n >= 30 && e.holdout_mean > 0) ? "restore_candidate" : (e.dev.n >= 30 && e.dev.mean <= 0 && e.holdout_n >= 30 && e.holdout_mean <= 0) ? "confirmed_dead" : "small_sample";
    res.genomes[g.id] = e; console.log(tf, g.id, "dev", e.dev.n, e.dev.mean, "hold n", e.holdout_n, "mean", e.holdout_mean, "p", e.p, e.class); }
}
fs.mkdirSync(path.dirname(path.join(root, out)), { recursive: true }); fs.writeFileSync(path.join(root, out), JSON.stringify(res));
const cls = { restore_candidate: [], confirmed_dead: [], small_sample: [] }; for (const [id, e] of Object.entries(res.genomes)) cls[e.class].push(id);
console.log("wrote", out, Object.keys(res.genomes).length); console.log("RESTORE", cls.restore_candidate.length, cls.restore_candidate.join(" ")); console.log("DEAD", cls.confirmed_dead.length, cls.confirmed_dead.join(" ")); console.log("SMALL", cls.small_sample.length);
