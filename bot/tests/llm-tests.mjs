import { Bot, parseLlmReview, parseLlmDesk, LLMX } from "./worker.mjs";
import assert from "assert";

// --- filter review parsing: strict JSON only, anything else is a failed call (never a silent approve)
assert.deepEqual(parseLlmReview('{"approve":true,"confidence":0.8,"reason_ar":"متوافق"}'), { ok: true, conf: 0.8, reason: "متوافق" });
assert.deepEqual(parseLlmReview('noise before {"approve":false,"confidence":0.4,"reason_ar":"متأخر"} trailing'), { ok: false, conf: 0.4, reason: "متأخر" });
assert.equal(parseLlmReview("I think it is fine"), null, "prose without JSON is a failed call, not an approval");
assert.equal(parseLlmReview('{"approve":"maybe"}'), null, "unknown verdict is a failed call");
assert.equal(parseLlmReview('{"approve":true,"confidence":9}').conf, 1, "confidence is clamped to 1");
assert.equal(parseLlmReview('{"approve":true,"confidence":-3}').conf, 0, "confidence is clamped to 0");
assert.equal(parseLlmReview('{"approve":true}').reason, "", "missing reason is empty, never invented");
assert.equal(parseLlmReview(""), null);

// --- desk decisions: only known symbols, only long/short, no duplicates, at most 2
const syms = ["BTCUSDT", "ETHUSDT", "SOLUSDT"];
const d1 = parseLlmDesk('{"decisions":[{"symbol":"btcusdt","side":"long","confidence":0.7,"reason_ar":"زخم"},{"symbol":"ETHUSDT","side":"flat","confidence":0.3,"reason_ar":"مستني"},{"symbol":"FAKECOIN","side":"long","confidence":0.9,"reason_ar":"x"},{"symbol":"SOLUSDT","side":"short","confidence":0.6,"reason_ar":"ضعف"}]}', syms);
assert.deepEqual(d1.map(x => [x.sym, x.side]), [["BTCUSDT", "long"], ["SOLUSDT", "short"]], "unknown symbols and flat are dropped, order kept");
const d2 = parseLlmDesk('{"decisions":[{"symbol":"BTCUSDT","side":"long"},{"symbol":"BTCUSDT","side":"short"},{"symbol":"ETHUSDT","side":"long"},{"symbol":"SOLUSDT","side":"long"}]}', syms);
assert.equal(d2.length, 2, "at most 2 positions per desk cycle");
assert.equal(d2[0].side, "long", "first decision for a symbol wins");
assert.deepEqual(parseLlmDesk("garbage", syms), []);
assert.deepEqual(parseLlmDesk('{"decisions":"nope"}', syms), []);

// --- exit engine for the experiment accounts: stop, target, timeout, and a stale quote never closes anything
const store = new Map();
const b = new Bot({ storage: { get: async k => store.get(k), put: async (k, v) => { store.set(k, v); }, delete: async k => store.delete(k) } }, {});
const now = Date.parse("2026-12-04T06:00:00Z"), nowIso = new Date(now).toISOString();
const acct = { balance: 1000, positions: [
  { symbol: "BTCUSDT", side: 1, entry: 100, qty_usd: 100, stop: 95, target: 110, opened: "2026-12-04T05:00:00Z", fee: 0.001 },
  { symbol: "ETHUSDT", side: 1, entry: 100, qty_usd: 100, stop: 95, target: 110, opened: "2026-12-04T05:00:00Z", fee: 0.001 },
  { symbol: "SOLUSDT", side: -1, entry: 100, qty_usd: 100, stop: 105, target: 90, opened: "2026-12-03T20:00:00Z", fee: 0.001 },
  { symbol: "XRPUSDT", side: 1, entry: 1, qty_usd: 100, stop: 0.9, target: 1.2, opened: "2026-12-04T05:59:00Z", fee: 0.001 } ], closed: [] };
const qs = { BTCUSDT: { mid: 94, stale: false }, ETHUSDT: { mid: 111, stale: false }, SOLUSDT: { mid: 100, stale: true }, XRPUSDT: { mid: 1.01, stale: false } };
const closedN = b.llmExits(acct, qs, now, nowIso, "crypto", 6);
assert.equal(closedN, 2, "stop and target close; stale quote and fresh position stay open");
assert.equal(acct.positions.length, 2);
assert(acct.closed.some(t => t.symbol === "BTCUSDT" && t.reason === "stop" && t.pnl < 0), "long through its stop closes as a loss");
assert(acct.closed.some(t => t.symbol === "ETHUSDT" && t.reason === "target" && t.pnl > 0), "long through its target closes as a gain");
assert(acct.balance !== 1000, "balance moves by the realised pnl");
assert.equal(LLMX.deskMaxPos, 2);
assert.equal(LLMX.perHour <= 10, true, "the filter stays inside a small hourly budget");
console.log("LLM EXPERIMENT TESTS OK");
