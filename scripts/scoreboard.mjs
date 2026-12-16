// usage: node scripts/scoreboard.mjs [--out docs/data/tf-scoreboard.json] [--md reports/scoreboard.md]
// Per-timeframe win/loss counter for the live PAPER accounts. 5m and 15m are "experimental": they keep their own counter, apart from 1h/4h/1d.
// Counters persist in the output file (a trade is counted once, even if the bot trims its closed list). "Ready" needs 100+ paper trades, positive net after fees AND a "pass" gate verdict for the champion; until then everything stays paper.
import fs from "fs"; import path from "path"; import { updateBoard, TIER, READY_TRADES } from "./gatelib.mjs";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."); const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const out = path.join(root, arg("--out", "docs/data/tf-scoreboard.json")), md = path.join(root, arg("--md", "reports/scoreboard.md")); const W = "https://evo-cfbot.mahmouudelsayd640.workers.dev";
const rd = f => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const st0 = await (await fetch(`${W}/state?market=crypto`)).json(); const S = st0.state || st0;
if (!S.accounts) { console.log("no accounts in /state: nothing written"); process.exit(0); }
const closedByTf = {}; for (const [tf, a] of Object.entries(S.accounts)) closedByTf[tf] = (a && a.closed) || [];
const gate = rd(path.join(root, "docs/data/backtest-gate.json"));
const cryptoGate = gate?.by_market ? gate.by_market.crypto : (gate?.market === "crypto" ? gate : null);
const board = updateBoard(rd(out), closedByTf, cryptoGate, S.follows || {}); board.generated = new Date().toISOString(); board.ready_after = READY_TRADES;
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify(board, null, 1));
const row = tf => { const x = board.tfs[tf]; return `| ${tf} | ${x.trades} | ${x.wins} | ${x.losses} | ${x.win_rate === null ? "-" : Math.round(x.win_rate * 100) + "%"} | ${x.net_pct} | ${x.progress} | ${x.champion_gate} | ${x.status} |`; };
const head = ["| الإطار | صفقات | رابحة | خاسرة | نجاح | صافي % | التقدم | بوابة البطل | الحالة |", "|---|---|---|---|---|---|---|---|---|"];
const L = ["# عداد الصفقات لكل إطار (ورقي فقط)", "", `آخر تحديث: ${board.generated}`, "", "## الأطر الرئيسية (1h / 4h / 1d)", ...head, ...Object.keys(TIER).filter(t => TIER[t] === "main").reverse().map(row), "", "## أطر تجريبية (5m / 15m) بعدّاد مستقل", ...head, ...Object.keys(TIER).filter(t => TIER[t] === "experimental").map(row), "", `الجاهزية للفلوس الحقيقية: ${board.real_money_ready ? "الأطر الرئيسية كلها مرشحة (راجع يدويًا قبل أي خطوة)" : "لا. مطلوب " + READY_TRADES + "+ صفقة ورقية وصافي موجب وتأكيد البوابة لكل إطار رئيسي"}`, ""];
fs.mkdirSync(path.dirname(md), { recursive: true }); fs.writeFileSync(md, L.join("\n")); console.log(L.join("\n"));
