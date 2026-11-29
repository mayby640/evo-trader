// backtester sanity: no look-ahead, peek control is caught, costs and stop/target mechanics applied
import { execSync } from "child_process"; import path from "path";
import { makeEngine } from "../../scripts/backtestlib.mjs";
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
rm(); function rm() { try { execSync(`rm -f ${B} ${MM}`); } catch {} }
process.exit(fail ? 1 : 0);
