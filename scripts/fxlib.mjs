// Forex replay engine for the backtest gate (evidence only: it never touches the live bot).
// Same replay structure as backtestlib.makeEngine, with the forex cost model the bot itself uses:
// spread + slippage on both sides (fxEntryFill/fxExitFill), overnight swap with a triple on Wednesday
// (fxSwapUsd + rolloversCrossed), and entries only while the market is open (marketOpen).
// History comes from Yahoo, the same source fxKlines uses live. M = module built by scripts/mkmod.sh.
export async function yload(M, sym, tf, { fetchFn = fetch, retries = 3, pause = 1500 } = {}) {
  const [iv, rg] = M.YAHOO[tf];
  if (!iv) throw new Error("no Yahoo interval for tf " + tf);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=${iv}&range=${rg}`;
  let last = "";
  for (let k = 0; k <= retries; k++) {
    const r = await fetchFn(url, { headers: { "user-agent": "evo-backtest-gate" } });
    if (r.ok) { const kl = M.parseYahoo(await r.json()); return tf === "4h" ? M.resample4h(kl) : kl; }
    last = sym + " " + tf + " " + r.status;
    if (r.status !== 429 && r.status < 500) break; // a real 404 is not worth retrying
    await new Promise(x => setTimeout(x, pause * (k + 1)));
  }
  throw new Error("yahoo " + last);
}
export function makeFxEngine(M, data) { // data: { tf: { SYMBOL: [{t,o,h,l,c,v}] } }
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
  const stat = t => { const n = t.length; if (!n) return { n: 0, win: null, mean: null, sum: 0, stops: 0, targets: 0, timeouts: 0 }; const sum = t.reduce((a, x) => a + x.net, 0); return { n, win: +(t.filter(x => x.net > 0).length / n).toFixed(3), mean: +(sum / n).toFixed(3), sum: +sum.toFixed(2), stops: t.filter(x => x.why === "stop").length, targets: t.filter(x => x.why === "target").length, timeouts: t.filter(x => x.why === "timeout").length }; };
  function rng(seed) { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; }
  function randomEntries(tf, seed, p, mode = "random") { const r = rng(seed), out = {}; for (const sym of Object.keys(data[tf])) { const a = data[tf][sym]; out[sym] = a.map((_, i) => { if (!(i >= 60 && r() < p)) return null; const c = r() < 0.5 ? 1 : -1; return mode === "short" ? -1 : mode === "long" ? 1 : c; }); } return out; }
  // same contract as backtestlib.makeEngine: { variants: { with_cost_gate: { strategy, baselines, p_value_vs_best_baseline } } }
  // opts: randomRuns (default 30), gateOnly, baselines:false (strategy stats only), skipWeak (skip baseline runs when the strategy cannot pass)
  function evaluate(g, tf, opts = {}) { const R = opts.randomRuns || 30, p = opts.p || 0.02, mult = opts.mult || M.COST_MULT; const sig = precompute(g, tf); const res = { genome: g.id, tf, variants: {} };
    for (const [name, gate] of (opts.gateOnly ? [["with_cost_gate", true]] : [["with_cost_gate", true], ["no_cost_gate", false]])) { const mine = stat(simulate(g, tf, sig, gate, mult)); const base = {}; let pvMax = 0, anyBase = false;
      const skip = opts.baselines === false || (opts.skipWeak && (mine.n < 30 || mine.mean === null || mine.mean <= 0));
      for (const mode of skip ? [] : ["random", "short", "long"]) { const means = [], ns = []; for (let k = 0; k < R; k++) { const x = stat(simulate(g, tf, randomEntries(tf, 1000 + k * 7919, p, mode), gate, mult)); if (x.n >= 1) { means.push(x.mean); ns.push(x.n); } }
        means.sort((a, b) => a - b); const rm = means.length ? +(means.reduce((a, b) => a + b, 0) / means.length).toFixed(3) : null; const pv = mine.mean === null || !means.length ? null : +((means.filter(m => m >= mine.mean).length + 1) / (means.length + 1)).toFixed(4);
        base[mode] = { runs: means.length, avg_trades: ns.length ? Math.round(ns.reduce((a, b) => a + b, 0) / ns.length) : 0, mean_of_means: rm, p_value: pv }; if (pv !== null) { anyBase = true; pvMax = Math.max(pvMax, pv); } }
      res.variants[name] = { strategy: mine, baselines: base, p_value_vs_best_baseline: anyBase ? +pvMax.toFixed(4) : null }; }
    return res; }
  return { evaluate };
}
