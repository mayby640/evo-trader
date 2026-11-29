// usage: node scripts/backtest.mjs [--out reports/backtest-latest.json] [--runs 30]
// Evidence layer only. Fetches public Binance candles (data-api.binance.vision), takes the live champion genomes from the Worker's public /state, replays them.
import fs from "fs"; import path from "path"; import { execSync } from "child_process"; import { makeEngine } from "./backtestlib.mjs";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."); const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const out = arg("--out", "reports/backtest-latest.json"), RUNS = +arg("--runs", 30); const W = "https://evo-cfbot.mahmouudelsayd640.workers.dev"; const HOST = "https://data-api.binance.vision";
const B = `/tmp/bt-built-${process.pid}.js`, MM = `/tmp/bt-mod-${process.pid}.mjs`; execSync(`node scripts/build.mjs ${B}`, { cwd: root, stdio: "pipe" }); execSync(`sh scripts/mkmod.sh ${B} ${MM}`, { cwd: root }); const M = await import(MM);
const st = await (await fetch(`${W}/state?market=crypto`)).json(); const genomes = (st.population || []).filter(g => g && g.tools && Object.keys(M.TF_MS).includes(g.tf));
const SYMS = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT", "XRPUSDT", "DOGEUSDT", "ADAUSDT", "AVAXUSDT", "LINKUSDT", "TRXUSDT", "DOTUSDT", "LTCUSDT", "NEARUSDT", "UNIUSDT", "ATOMUSDT", "SUIUSDT"];
const get = async (s, tf) => { const r = await fetch(`${HOST}/api/v3/klines?symbol=${s}&interval=${tf}&limit=1000`); if (!r.ok) throw new Error(s + tf + " " + r.status); return (await r.json()).map(k => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] })); };
const report = { generated: new Date().toISOString(), note: "ورقي/تاريخي. نفس إشارات البوت وتكاليفه. لا يغيّر التداول الحي.", source: HOST, per_tf: {}, lookahead: {} };
for (const g of genomes) { if (g.tf === "5m") continue; const need = new Set([g.tf, M.FILTER_TF[g.tf] === "self" ? g.tf : M.FILTER_TF[g.tf]]); const data = {}; for (const tf of need) { data[tf] = {}; for (const s of SYMS) data[tf][s] = await get(s, tf); }
  const eng = makeEngine(M, data); const r = eng.evaluate(g, g.tf, { randomRuns: RUNS }); const btc = data[g.tf].BTCUSDT; r.period = { from: new Date(btc[0].t).toISOString(), to: new Date(btc[btc.length - 1].t).toISOString(), btc_change_pct: +((btc[btc.length - 1].c / btc[0].c - 1) * 100).toFixed(1) };
  report.per_tf[g.tf] = r; report.lookahead[g.tf] = { check: eng.lookaheadCheck(g, g.tf), negative_control: eng.peekControl(g, g.tf) }; console.log(g.tf, g.id, JSON.stringify(r.variants.with_cost_gate.strategy), r.variants.with_cost_gate.verdict); }
fs.mkdirSync(path.dirname(path.join(root, out)), { recursive: true }); fs.writeFileSync(path.join(root, out), JSON.stringify(report, null, 1)); console.log("wrote", out);
