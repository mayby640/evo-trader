// Merge gate part 3: walk-forward edge test with the bot's own cost model.
// usage: node scripts/edge.mjs <plugin_name> [--data file.json] ; data = {SYMBOL:[{t,o,h,l,c,v}...]} (1h candles). Without --data it fetches Binance.US 1h klines.
// Rule: on the hold-out (last 30%), plugin net per-trade mean must beat the best built-in tool (picked on the train 70%) by MARGIN and have t >= 1.5, >=30 trades, and be positive on >= half of the symbols.
import fs from "fs"; import { execSync } from "child_process"; import path from "path";
const root = process.env.EVO_ROOT || path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."); const name = process.argv[2]; if (!name) { console.log("usage"); process.exit(2); }
const di = process.argv.indexOf("--data"); const MARGIN = process.env.EDGE_MARGIN !== undefined ? +process.env.EDGE_MARGIN : 0.0005, MIN_T = 1.5, MIN_TRADES = 30, HOLD = 0.3;
const EB = `/tmp/edge-built-${process.pid}.js`, EM = `/tmp/edge-mod-${process.pid}.mjs`; execSync(`node scripts/build.mjs ${EB}`, { cwd: root, stdio: "pipe" }); execSync(`sh scripts/mkmod.sh ${EB} ${EM}`, { cwd: root }); const M = await import(EM + "?" + Date.now());
if (!M.PLUGINS[name]) { console.log("EDGE FAIL: plugin not registered"); process.exit(1); }
let data; if (di > 0) data = JSON.parse(fs.readFileSync(process.argv[di + 1], "utf8")); else { data = {}; for (const s of ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "ADAUSDT"]) { const r = await fetch(`https://api.binance.us/api/v3/klines?symbol=${s}&interval=1h&limit=1000`); if (!r.ok) continue; data[s] = (await r.json()).map(k => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] })); } }
const COST = 2 * M.FEE + (M.SLIP_IN + M.SLIP_OUT) / 10000 + 0.0002; // round trip: fees both sides + slippage + ~2bp spread, as a fraction of notional
// single-tool strategy: enter next bar open on vote, ATR stop 2 / target 3, max hold 48 bars, exit on opposite vote
function run(tool, params, kl, from, to) { const rets = []; let pos = null; const W = 300;
  for (let i = Math.max(from, 60); i < to - 1; i++) { const win = kl.slice(Math.max(0, i - W + 1), i + 1); const x = { c: win.map(k => k.c), h: win.map(k => k.h), l: win.map(k => k.l), v: win.map(k => k.v) }; const z = M.vote(tool, params, x); const nx = kl[i + 1];
    if (pos) { const bar = nx; let ex = null; if (pos.side === 1) { if (bar.l <= pos.stop) ex = pos.stop; else if (bar.h >= pos.tp) ex = pos.tp; } else { if (bar.h >= pos.stop) ex = pos.stop; else if (bar.l <= pos.tp) ex = pos.tp; }
      pos.held++; if (ex === null && (pos.held >= 48 || (z !== 0 && z !== pos.side))) ex = bar.c; if (ex !== null) { rets.push(pos.side * (ex / pos.entry - 1) - COST); pos = null; } }
    if (!pos && z !== 0) { const a = M.atr(win.map(k => k.h), win.map(k => k.l), win.map(k => k.c), 14); const av = a[a.length - 1]; if (!av) continue; const e = nx.o; pos = { side: z, entry: e, stop: e - z * 2 * av, tp: e + z * 3 * av, held: 0 }; } }
  return rets; }
const stats = r => { const n = r.length; if (n < 2) return { n, mean: 0, t: 0 }; const m = r.reduce((a, b) => a + b, 0) / n; const sd = Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1)); return { n, mean: m, t: sd ? m / (sd / Math.sqrt(n)) : 0 }; };
const builtins = Object.keys(M.TOOL_DEFAULTS).filter(n => !M.PLUGINS[n] && n !== "news");
const tr = {}, ho = {}; for (const t of builtins.concat([name])) { tr[t] = []; ho[t] = []; }
const perSym = [];
for (const [sym, kl] of Object.entries(data)) { if (kl.length < 400) continue; const cut = Math.floor(kl.length * (1 - HOLD));
  for (const t of builtins.concat([name])) { const prm = Object.assign({}, M.TOOL_DEFAULTS[t]); tr[t].push(...run(t, prm, kl, 60, cut)); const h = run(t, prm, kl, cut, kl.length); ho[t].push(...h); if (t === name) perSym.push([sym, stats(h).mean]); } }
const bestB = builtins.map(t => [t, stats(tr[t]).mean]).sort((a, b) => b[1] - a[1])[0][0]; const P = stats(ho[name]), B = stats(ho[bestB]); const posSyms = perSym.filter(x => x[1] > 0).length;
const res = { plugin: name, symbols: perSym.length, holdout_trades: P.n, plugin_mean: +P.mean.toFixed(5), plugin_t: +P.t.toFixed(2), best_builtin_by_train: bestB, builtin_holdout_mean: +B.mean.toFixed(5), builtin_holdout_trades: B.n, positive_symbols: posSyms };
const ok = P.n >= MIN_TRADES && P.t >= MIN_T && P.mean > B.mean + MARGIN && posSyms >= perSym.length / 2; res.pass = ok; console.log(JSON.stringify(res)); process.exit(ok ? 0 : 1);
