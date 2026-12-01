// Backtest layer (evidence only: it never touches the live bot). Replays historical candles through the bot's OWN signal(),
// fill model (spread + slippage), fees, ATR stop/target/trail and hold limit, with a random-entry baseline on the same data
// and a look-ahead check. M = module built by scripts/mkmod.sh (single source of truth for the rules).
// chronological split by time on the primary tf: dev = candles before T0, holdout = candles from T0 on (plus 300 earlier candles of warm-up context only: no trade can open before T0).
// Genomes are never fitted to either part, so the holdout verdict stays an out-of-sample test; the gate file carries only the verdict and the sample size of the holdout.
export function splitData(M, data, tf, frac = 0.6, W = 300) {
  const ref = data[tf].BTCUSDT || Object.values(data[tf])[0]; const T0 = ref[Math.floor(ref.length * frac)].t; const dev = {}, hold = {};
  for (const f of Object.keys(data)) { dev[f] = {}; hold[f] = {}; const ms = M.TF_MS[f]; for (const [sym, a] of Object.entries(data[f])) {
    dev[f][sym] = a.filter(k => k.t + ms <= T0); // only candles fully closed before T0
    const hs = a.filter(k => k.t >= T0 - (f === tf ? 60 : W) * ms); hold[f][sym] = hs; } }
  return { T0, dev, hold };
}
export function makeEngine(M, data) { // data: { tf: { SYMBOL: [{t,o,h,l,c,v}] } }
  const W = 300, atrCache = new Map();
  const ftfOf = tf => M.FILTER_TF[tf] === "self" ? tf : M.FILTER_TF[tf];
  const closeT = (tf, k) => k.t + M.TF_MS[tf];
  function upTo(arr, tf, T) { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (closeT(tf, arr[m]) <= T) lo = m + 1; else hi = m; } return lo; } // candles fully closed by T
  function window(tf, sym, T, D = data) { const a = D[tf][sym]; const n = upTo(a, tf, T); return a.slice(Math.max(0, n - W), n); }
  function decision(g, tf, sym, i, D = data) { // decision at the close of candle i: uses only candles closed by then
    const a = D[tf][sym]; const T = closeT(tf, a[i]); const kl = a.slice(Math.max(0, i - W + 1), i + 1); if (kl.length < 60) return null;
    const ftf = ftfOf(tf); const fkl = ftf === tf ? kl : window(ftf, sym, T, D); const [side] = M.signal(g, kl, fkl, null); if (side === null) return { side: null };
    return { side, atr: M.curAtr(kl) };
  }
  function atrAt(tf, sym, i) { const k = tf + sym + i; let v = atrCache.get(k); if (v === undefined) { const a = data[tf][sym]; v = M.curAtr(a.slice(Math.max(0, i - W + 1), i + 1)); atrCache.set(k, v); } return v; }
  function precompute(g, tf) { const out = {}; for (const sym of Object.keys(data[tf])) { const a = data[tf][sym]; const arr = new Array(a.length).fill(null); for (let i = 60; i < a.length - 1; i++) { const d = decision(g, tf, sym, i); if (d && d.side !== null) arr[i] = d.side; } out[sym] = arr; } return out; }
  // entries: { sym: array(i -> side|null) }; gate: apply the cost gate (target >= mult x round-trip cost)
  function simulate(g, tf, entries, gate, mult) {
    const syms = Object.keys(data[tf]); const n = Math.min(...syms.map(s => data[tf][s].length)); const trades = []; const open = {}; const maxH = M.holdCandles(M.holdH(g), tf);
    const off = {}; for (const s of syms) off[s] = data[tf][s].length - n; // align by tail
    for (let i = 60; i < n - 1; i++) {
      for (const sym of syms) { const p = open[sym]; if (!p) continue; const bar = data[tf][sym][i + off[sym]]; if (!bar || bar.t <= p.entryT) continue; p.held++; let ex = null, why = null;
        if (p.side === 1) { if (bar.o <= p.stop) { ex = bar.o; why = "stop"; } else if (bar.l <= p.stop) { ex = p.stop; why = "stop"; } else if (bar.h >= p.tp) { ex = p.tp; why = "target"; } }
        else { if (bar.o >= p.stop) { ex = bar.o; why = "stop"; } else if (bar.h >= p.stop) { ex = p.stop; why = "stop"; } else if (bar.l <= p.tp) { ex = p.tp; why = "target"; } }
        if (!why && p.held >= maxH) { ex = bar.c; why = "timeout"; }
        if (!why && g.trail) { if (p.side === 1 && bar.h > p.best) { p.best = bar.h; p.stop = Math.max(p.stop, p.best - (p.tp - p.entry) * 0.5); } else if (p.side === -1 && bar.l < p.best) { p.best = bar.l; p.stop = Math.min(p.stop, p.best + (p.entry - p.tp) * 0.5); } }
        if (why) { const xf = M.exitFill(p.side, { mid: ex }); const net = (p.side * (xf - p.entry) / p.entry - 2 * M.FEE) * 100; trades.push({ sym, side: p.side, net, why, t: p.entryT }); delete open[sym]; } }
      if (Object.keys(open).length >= 4) continue;
      for (const sym of syms) { if (open[sym] || Object.keys(open).length >= 4) continue; const side = entries[sym][i + off[sym]]; if (!side) continue; const nb = data[tf][sym][i + 1 + off[sym]]; if (!nb) continue; const at = atrAt(tf, sym, i + off[sym]); if (!(at > 0)) continue;
        const entry = M.entryFill(side, { mid: nb.o }); const stop = entry - side * g.stop_atr * at, tp = entry + side * g.target_atr * at;
        if (gate) { const cost = M.roundTripCost("crypto", sym, side, { mid: nb.o }); if (g.target_atr * at / nb.o < (M.costMult ? M.costMult(tf, mult) : mult) * cost) continue; }
        open[sym] = { side, entry, stop, tp, best: entry, held: 0, entryT: nb.t - 1 }; } // the entry candle is checked too (stop/target can hit inside it, after the open)
    }
    return trades;
  }
  const stat = t => { const n = t.length; if (!n) return { n: 0, win: null, mean: null, sum: 0, stops: 0, targets: 0, timeouts: 0 }; const sum = t.reduce((a, x) => a + x.net, 0); return { n, win: +(t.filter(x => x.net > 0).length / n).toFixed(3), mean: +(sum / n).toFixed(3), sum: +sum.toFixed(2), stops: t.filter(x => x.why === "stop").length, targets: t.filter(x => x.why === "target").length, timeouts: t.filter(x => x.why === "timeout").length }; };
  function rng(seed) { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; }
  function randomEntries(tf, seed, p, mode = "random") { const r = rng(seed), out = {}; for (const sym of Object.keys(data[tf])) { const a = data[tf][sym]; out[sym] = a.map((_, i) => { if (!(i >= 60 && r() < p)) return null; const c = r() < 0.5 ? 1 : -1; return mode === "short" ? -1 : mode === "long" ? 1 : c; }); } return out; } // short/long-only controls expose a plain trend ride
  // opts: randomRuns (default 30), gateOnly (skip the no-cost-gate variant), baselines:false (strategy stats only), skipWeak (skip the baseline runs when the strategy cannot be a pass: n<30 or net mean<=0)
  // p-value = (count + 1) / (runs + 1): never exactly 0, and its resolution is honest (1/(runs+1))
  function evaluate(g, tf, opts = {}) { const R = opts.randomRuns || 30, p = opts.p || 0.02, mult = opts.mult || M.COST_MULT; const sig = precompute(g, tf); const res = { genome: g.id, tf, variants: {} };
    for (const [name, gate] of (opts.gateOnly ? [["with_cost_gate", true]] : [["with_cost_gate", true], ["no_cost_gate", false]])) { const mine = stat(simulate(g, tf, sig, gate, mult)); const base = {}; let pvMax = 0, anyBase = false;
      const skip = opts.baselines === false || (opts.skipWeak && (mine.n < 30 || mine.mean === null || mine.mean <= 0));
      for (const mode of skip ? [] : ["random", "short", "long"]) { const means = [], ns = []; for (let k = 0; k < R; k++) { const t = simulate(g, tf, randomEntries(tf, 1000 + k * 7919, p, mode), gate, mult); const x = stat(t); if (x.n >= 1) { means.push(x.mean); ns.push(x.n); } }
        means.sort((a, b) => a - b); const rm = means.length ? +(means.reduce((a, b) => a + b, 0) / means.length).toFixed(3) : null; const p95 = means.length ? means[Math.min(means.length - 1, Math.floor(0.95 * means.length))] : null; const pv = mine.mean === null || !means.length ? null : +((means.filter(m => m >= mine.mean).length + 1) / (means.length + 1)).toFixed(4);
        base[mode] = { runs: means.length, avg_trades: ns.length ? Math.round(ns.reduce((a, b) => a + b, 0) / ns.length) : 0, mean_of_means: rm, p95_mean: p95, p_value: pv }; if (pv !== null) { anyBase = true; pvMax = Math.max(pvMax, pv); } }
      const enough = mine.n >= 30 && anyBase; const pv = anyBase ? +pvMax.toFixed(4) : null; // must beat the WORST of: random side, always-short, always-long (same times, costs, stop, target)
      res.variants[name] = { strategy: mine, baselines: base, p_value_vs_best_baseline: pv,
        verdict: !enough ? (skip && mine.n >= 30 ? "لا ميزة مثبتة على خطوط الأساس" : "عينة غير كافية (أقل من 30 صفقة)") : (mine.mean > 0 && pv < 0.05) ? "ميزة محتملة (تحتاج تأكيد خارج العينة)" : "لا ميزة مثبتة على خطوط الأساس" }; }
    return res; }
  // look-ahead check: the decision at candle i must be identical when every later candle (and every later filter candle) is removed.
  function lookaheadCheck(g, tf, samples = 150, peek = false) { const syms = Object.keys(data[tf]); const r = rng(42); let mismatches = 0, checked = 0;
    for (let k = 0; k < samples; k++) { const sym = syms[Math.floor(r() * syms.length)]; const a = data[tf][sym]; const i = 80 + Math.floor(r() * Math.max(1, a.length - 100)); const T = closeT(tf, a[i]);
      const cut = {}; for (const f of Object.keys(data)) { cut[f] = {}; for (const s of Object.keys(data[f])) cut[f][s] = data[f][s].slice(0, upTo(data[f][s], f, T)); }
      const full = decision(g, tf, sym, i); const part = decision(g, tf, sym, cut[tf][sym].length - 1, cut); checked++;
      const A = full ? JSON.stringify([full.side, full.atr && +full.atr.toPrecision(9)]) : "null", B = part ? JSON.stringify([part.side, part.atr && +part.atr.toPrecision(9)]) : "null"; if (peek) { /* negative control below */ } if (A !== B) mismatches++; }
    return { checked, mismatches }; }
  function peekControl(g, tf, samples = 150) { // deliberately peeks one candle ahead: the check must flag it
    const syms = Object.keys(data[tf]); const r = rng(7); let flagged = 0; for (let k = 0; k < samples; k++) { const sym = syms[Math.floor(r() * syms.length)]; const a = data[tf][sym]; const i = 80 + Math.floor(r() * Math.max(1, a.length - 100)); const kp = a.slice(Math.max(0, i - W + 2), i + 2), kc = a.slice(Math.max(0, i - W + 1), i + 1), f = window(ftfOf(tf), sym, closeT(tf, a[i])); const x = [M.signal(g, kp, f, null)[0], +M.curAtr(kp).toPrecision(9)], y = [M.signal(g, kc, f, null)[0], +M.curAtr(kc).toPrecision(9)]; if (JSON.stringify(x) !== JSON.stringify(y)) flagged++; } return { checked: samples, differ_when_peeking: flagged }; }
  return { evaluate, lookaheadCheck, peekControl, decision, precompute, simulate, stat };
}
