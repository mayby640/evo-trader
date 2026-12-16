// backtester sanity: no look-ahead, peek control is caught, costs and stop/target mechanics applied
import { execSync } from "child_process"; import path from "path";
import { makeEngine, splitData } from "../../scripts/backtestlib.mjs";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../.."); const B = `/tmp/bt-t-${process.pid}.js`, MM = `/tmp/bt-t-${process.pid}.mjs`;
execSync(`node scripts/build.mjs ${B}`, { cwd: root, stdio: "pipe" }); execSync(`sh scripts/mkmod.sh ${B} ${MM}`, { cwd: root }); const M = await import(MM);
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log("FAIL " + m); } else console.log("ok " + m); };
function series(seed, n, tf) { let s = seed, p = 100; const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; const out = []; for (let i = 0; i < n; i++) { const o = p, d = Math.sin(i / 25) * 0.6 + (r() - 0.5) * 1.2; p = Math.max(5, p * (1 + d / 100)); out.push({ t: 1.7e12 + i * M.TF_MS[tf], o, h: Math.max(o, p) * 1.002, l: Math.min(o, p) * 0.998, c: p, v: 1000 }); } return out; }
const tf = "1h", ftf = M.FILTER_TF[tf] === "self" ? tf : M.FILTER_TF[tf]; const data = {}; for (const f of new Set([tf, ftf])) { data[f] = {}; for (const s of ["AAAUSDT", "BBBUSDT"]) data[f][s] = series(s.charCodeAt(0) + (f === tf ? 1 : 2), 700, f); }
const g = { id: "t", tf, tools: { macd: { fast: 12, slow: 26, signal: 9 }, ema_trend: { fast: 9, slow: 21 } }, entry_min: 1, stop_atr: 1.5, target_atr: 2.5, trail: false, size_pct: 0.1, max_hold: 24 };
const e = makeEngine(M, data);
const la = e.lookaheadCheck(g, tf, 60); ok(la.mismatches === 0 && la.checked > 0, "look-ahead check clean");
const pk = e.peekControl(g, tf, 60); ok(pk.differ_when_peeking > 30, "peek control flagged " + pk.differ_when_peeking);
const sig = {}; for (const sy of Object.keys(data[tf])) sig[sy] = data[tf][sy].map((_, i) => i >= 60 && i % 20 === 0 ? (i % 40 === 0 ? 1 : -1) : null); const t = e.simulate(g, tf, sig, false, 4); ok(t.length > 0, "trades produced " + t.length);
ok(t.every(x => ["stop", "target", "timeout"].includes(x.why)), "exits are stop/target/timeout");
const st = t.filter(x => x.why === "stop"), tg = t.filter(x => x.why === "target"); ok(!st.length || st.every(x => x.net < 0), "stops lose after costs"); ok(!tg.length || tg.every(x => x.net < g.target_atr * 100), "target net bounded");
const gated = e.simulate(g, tf, sig, true, 1e6); ok(gated.length === 0, "impossible cost gate blocks all");
// hidden holdout: no leakage between the parts
const sp = splitData(M, data, tf, 0.6); const hasOverlapTrade = () => { const he = makeEngine(M, sp.hold); const sg = {}; for (const sy of Object.keys(sp.hold[tf])) sg[sy] = sp.hold[tf][sy].map((_, i) => i >= 60 ? (i % 2 ? 1 : -1) : null); return he.simulate(g, tf, sg, false, 4).every(x => x.t >= sp.T0 - 1); };
ok(Object.values(sp.dev[tf]).every(a => a.every(k => k.t + M.TF_MS[tf] <= sp.T0)), "dev has no candle closing after T0");
ok(hasOverlapTrade(), "no holdout trade opens before T0");
const d1 = JSON.stringify(makeEngine(M, sp.dev).evaluate(g, tf, { randomRuns: 3 }).variants.with_cost_gate.strategy);
const data2 = JSON.parse(JSON.stringify(data)); for (const f of Object.keys(data2)) for (const sy of Object.keys(data2[f])) for (const k of data2[f][sy]) if (k.t >= sp.T0) { k.c *= 1.3; k.h *= 1.3; k.o *= 0.8; k.l *= 0.8; }
const sp2 = splitData(M, data2, tf, 0.6); const d2 = JSON.stringify(makeEngine(M, sp2.dev).evaluate(g, tf, { randomRuns: 3 }).variants.with_cost_gate.strategy);
ok(d1 === d2, "dev result independent of holdout candles");
const W = await import("./worker.mjs"); ok(W.btGateOk({ market: "crypto", genomes: { a: { verdict: "fail" }, b: { verdict: "weak" }, c: { verdict: "pass" }, d: { verdict: "unknown" } } }, "crypto", "a") === false && W.btGateOk({ market: "crypto", genomes: { b: { verdict: "weak" } } }, "crypto", "b") === false && W.btGateOk({ market: "crypto", genomes: { c: { verdict: "pass" } } }, "crypto", "c") === true && W.btGateOk({ market: "crypto", genomes: { d: { verdict: "unknown" } } }, "crypto", "d") === false && W.btGateOk(null, "crypto", "x") === false && W.btGateOk({ market: "crypto", genomes: {} }, "crypto", "x") === false, "promotion needs an explicit pass: fail, weak, unknown and no record all block it");
const CM = (await import("./worker.mjs")).costMult; ok(CM("5m") === 8 && CM("15m", 4) === 8 && CM("15m", 10) === 10 && CM("1h") === 4 && CM("4h", 6) === 6, "cost gate: 8x floor on 5m/15m, unchanged elsewhere");
rm(); function rm() { try { execSync(`rm -f ${B} ${MM}`); } catch {} }

const collision = { genomes: { shared: {verdict:"pass"} }, by_market: {crypto:{genomes:{shared:{verdict:"fail"}}}, forex:{genomes:{shared:{verdict:"pass"}}}} };
ok(!W.btGateOk(collision, "crypto", "shared") && W.btGateOk(collision, "forex", "shared"), "the same id has independent judgments by market");
ok(!W.btGateOk(collision, "other", "shared") && !W.btGateOk({genomes:collision.genomes}, "crypto", "shared"), "no fallback to a flat or wrong-market verdict");

process.exit(fail ? 1 : 0);
