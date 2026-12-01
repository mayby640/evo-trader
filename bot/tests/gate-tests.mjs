// pagination, gate statistics (Benjamini-Hochberg), scoreboard counters, p-value resolution. Offline.
import { execSync } from "child_process"; import path from "path";
import { getKlines } from "../../scripts/klines.mjs"; import { gateVerdicts, applyWindows, updateBoard, READY_TRADES } from "../../scripts/gatelib.mjs"; import { makeEngine } from "../../scripts/backtestlib.mjs";
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log("FAIL " + m); } else console.log("ok " + m); };
// --- pagination: 2500 candles served 1000 at a time, newest first, the open candle must be dropped
const ms = 3600000, now = Math.floor(1.8e12 / ms) * ms + 1234, N = 2500, top = Math.floor(now / ms) * ms; let calls = 0, bad = 0;
const series = Array.from({ length: N }, (_, i) => { const t = top - (N - 1 - i) * ms; return [t, "1", "2", "0.5", "1.5", "10"]; });
const fetchFn = async url => { calls++; const u = new URL(url); const end = +u.searchParams.get("endTime"), lim = +u.searchParams.get("limit"); if (calls === 1 && globalThis.__flaky) return { ok: false, status: 429, json: async () => [] };
  const rows = series.filter(r => r[0] <= end).slice(-lim); return { ok: true, status: 200, json: async () => rows }; };
globalThis.__flaky = true; const k = await getKlines("http://x", "AAAUSDT", "1h", 2000, { fetchFn, now, pause: 0 });
ok(k.length === 2000, "pagination returns the requested depth " + k.length); ok(k.every((c, i) => i === 0 || c.t === k[i - 1].t + ms), "candles are contiguous, ascending, no duplicates");
ok(k[k.length - 1].t + ms <= now, "the unclosed candle is dropped"); ok(calls >= 4, "429 is retried and 3 pages are read (calls " + calls + ")");
const all = await getKlines("http://x", "AAAUSDT", "1h", 99999, { fetchFn, now, pause: 0 }); ok(all.length === N - 1, "stops at the start of history (" + all.length + ")");
// --- gate statistics
const v = gateVerdicts([{ id: "a", n: 10, mean: 5, p: 0 }, { id: "b", n: 40, mean: -0.1, p: 0.9 }, { id: "c", n: 40, mean: 0.5, p: 0.6 }, { id: "d", n: 40, mean: 0.5, p: 0.001 }, { id: "e", n: 40, mean: 0.5, p: 0.2 }, { id: "f", n: 40, mean: 0.4, p: null }]);
ok(v.a === "unknown", "n<30 is unknown even with a perfect p"); ok(v.b === "fail" && v.c === "fail", "net<=0 or p>=0.5 fails"); ok(v.d === "pass", "strong p survives the correction"); ok(v.e === "weak", "p=0.2 is weak, not pass"); ok(v.f === "unknown", "missing p is unknown");
const many = [{ id: "g0", n: 40, mean: 0.3, p: 0.04 }]; for (let i = 1; i < 50; i++) many.push({ id: "g" + i, n: 40, mean: 0.3, p: 0.6 }); const vm = gateVerdicts(many); ok(vm.g0 === "weak", "p=0.04 among 50 genomes tested is NOT a pass (multiple-testing correction)");
const few = [{ id: "x", n: 40, mean: 0.3, p: 0.04 }, { id: "y", n: 40, mean: -1, p: 0.9 }]; ok(gateVerdicts(few).x === "pass", "the same p passes when few genomes were tested");
// --- scoreboard counters
const tr = (i, pnl, c) => ({ symbol: "BTCUSDT", opened: "2026-11-01T0" + i, closed: c, pnl, pnl_pct: pnl });
const b1 = updateBoard(null, { "5m": [tr(1, 1, "2026-11-02T00:00:00Z"), tr(2, -2, "2026-11-02T00:00:00Z")], "1h": [] }, null, {});
ok(b1.tfs["5m"].trades === 2 && b1.tfs["5m"].wins === 1 && b1.tfs["5m"].losses === 1 && b1.tfs["5m"].net_pct === -1, "two trades closing in the same second are both counted");
const b2 = updateBoard(b1, { "5m": [tr(2, -2, "2026-11-02T00:00:00Z"), tr(3, 3, "2026-11-03T00:00:00Z")] }, null, {}); ok(b2.tfs["5m"].trades === 3 && b2.tfs["5m"].wins === 2, "already-counted trades are not counted twice, new ones are");
const b3 = updateBoard(b2, { "5m": [] }, null, {}); ok(b3.tfs["5m"].trades === 3, "counters survive the bot trimming its closed list");
ok(b2.tfs["5m"].tier === "experimental" && b2.tfs["1h"].tier === "main" && b2.real_money_ready === false, "5m is experimental; not ready by default");
const big = { "1h": Array.from({ length: READY_TRADES }, (_, i) => tr(i, 1, "2026-11-" + String(10 + (i % 20)) + "T" + String(i).padStart(2, "0"))) }; const gp = { genomes: { g1: { verdict: "pass" } } };
ok(updateBoard(null, big, gp, { "1h": "g1" }).tfs["1h"].status === "مرشح", "100 trades + positive + pass = candidate"); ok(updateBoard(null, big, null, { "1h": "g1" }).tfs["1h"].status === "إيجابي لكن البوابة لم تؤكد", "no gate pass = not a candidate");
ok(updateBoard(null, { "1h": big["1h"].slice(0, 99) }, gp, { "1h": "g1" }).tfs["1h"].status === "جمع بيانات", "99 trades is still data collection");
// --- evaluate(): p never 0, baselines can be skipped
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../.."); const B = `/tmp/gt-${process.pid}.js`, MM = `/tmp/gt-${process.pid}.mjs`; execSync(`node scripts/build.mjs ${B}`, { cwd: root, stdio: "pipe" }); execSync(`sh scripts/mkmod.sh ${B} ${MM}`, { cwd: root }); const M = await import(MM);
function series2(seed, n, tf) { let s = seed, p = 100; const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; const o = []; for (let i = 0; i < n; i++) { const a = p, d = Math.sin(i / 25) * 0.6 + (r() - 0.5) * 1.2; p = Math.max(5, p * (1 + d / 100)); o.push({ t: 1.7e12 + i * M.TF_MS[tf], o: a, h: Math.max(a, p) * 1.002, l: Math.min(a, p) * 0.998, c: p, v: 1000 }); } return o; }
const tf = "1h", ftf = M.FILTER_TF[tf] === "self" ? tf : M.FILTER_TF[tf]; const data = {}; for (const f of new Set([tf, ftf])) { data[f] = {}; for (const s of ["AAAUSDT", "BBBUSDT"]) data[f][s] = series2(s.charCodeAt(0) + (f === tf ? 1 : 2), 900, f); }
const M2 = { ...M, signal: (g, kl) => [(Math.floor(kl[kl.length - 1].t / M.TF_MS[tf]) % 11 === 0 ? 1 : null)] }; // deterministic synthetic signal: the real rules need richer data to fire, the statistics under test do not
const g = { id: "t", tf, tools: {}, entry_min: 1, stop_atr: 1.5, target_atr: 2.5, trail: false, size_pct: 0.1, max_hold: 24 }; const e = makeEngine(M2, data);
const r1 = e.evaluate(g, tf, { randomRuns: 8, gateOnly: true }); ok(Object.keys(r1.variants).join() === "with_cost_gate", "gateOnly runs one variant");
const r0 = e.evaluate(g, tf, { randomRuns: 8 }); const nv = r0.variants.no_cost_gate; const pvs = Object.values(nv.baselines).map(x => x.p_value).filter(x => x !== null);
ok(nv.strategy.n > 0 && pvs.length === 3, "synthetic signal trades (n=" + nv.strategy.n + ") and every baseline has a p-value"); ok(pvs.every(x => x >= 1 / 9 - 1e-9), "p-value uses (count+1)/(runs+1): never 0 " + JSON.stringify(pvs));
const r2 = e.evaluate(g, tf, { randomRuns: 8, baselines: false }); ok(Object.keys(r2.variants.no_cost_gate.baselines).length === 0 && r2.variants.no_cost_gate.strategy.n === nv.strategy.n, "baselines:false skips every baseline run, strategy stats unchanged");
const r3 = e.evaluate(g, tf, { randomRuns: 8, skipWeak: true }).variants.no_cost_gate; ok(nv.strategy.n < 30 || nv.strategy.mean <= 0 ? Object.keys(r3.baselines).length === 0 : Object.keys(r3.baselines).length === 3, "skipWeak skips baselines only for genomes that cannot pass (n=" + nv.strategy.n + ", mean=" + nv.strategy.mean + ")");
// multi-window holdout combiner (user 2026-12-02): any sampled window (n>=30) with net mean<=0 fails the genome
ok(applyWindows("pass",[{n:40,mean:0.3},{n:35,mean:0.2},{n:50,mean:0.1}])==="pass","all-positive windows keep pass");
ok(applyWindows("pass",[{n:40,mean:0.3},{n:35,mean:-0.05},{n:50,mean:0.1}])==="fail","one negative sampled window fails a pass");
ok(applyWindows("weak",[{n:40,mean:0.3},{n:35,mean:-0.05}])==="fail","weak with a negative window also fails");
ok(applyWindows("weak",[{n:40,mean:0.3},{n:12,mean:-5}])==="weak","undersampled negative window does not fail");
ok(applyWindows("fail",[{n:40,mean:0.3}])==="fail","fail passes through");
ok(applyWindows("unknown",[{n:40,mean:-0.3}])==="unknown","unknown passes through");
try { execSync(`rm -f ${B} ${MM}`); } catch {} process.exit(fail ? 1 : 0);

