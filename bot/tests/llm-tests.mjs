import { Bot, parseLlmReview, parseLlmDesk, parseLlmBatch, llmPreScreen, llmCorr, deskDue, llmChat, LLMX, vote, nnMake } from "./worker.mjs";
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


// --- batched review: one call for several candidates; a malformed entry is unfiltered, never an approval
const b2 = parseLlmBatch('{"verdicts":[{"i":0,"approve":true,"confidence":0.9,"reason_ar":"متوافق"},{"i":1,"approve":false,"confidence":0.3,"reason_ar":"متأخر"},{"i":7,"approve":true}]}', 3);
assert.deepEqual(b2[0], { ok: true, conf: 0.9, reason: "متوافق" });
assert.deepEqual(b2[1], { ok: false, conf: 0.3, reason: "متأخر" });
assert.equal(b2[2], null, "a candidate the model skipped stays unfiltered, not approved");
assert.equal(parseLlmBatch('{"verdicts":[{"i":0,"approve":"yes"}]}', 1)[0], null, "non-boolean verdict is unfiltered");
assert.equal(parseLlmBatch("no json here", 2), null, "prose is a failed call");
assert.equal(parseLlmBatch('{"decisions":[]}', 2), null, "wrong shape is a failed call");

// --- deterministic pre-screen: duplicates and obviously weak candidates never spend a call
const T0 = Date.parse("2026-12-04T06:00:00Z");
const log = [{ at: new Date(T0 - 10 * 60000).toISOString(), sym: "BTCUSDT", tf: "5m", side: 1 }];
assert.equal(llmPreScreen({ sym: "BTCUSDT", tf: "5m", side: 1, agreeing: 3, score: 2 }, log, T0).why, "dup", "same symbol/timeframe/side inside 45 min is a duplicate");
assert.equal(llmPreScreen({ sym: "BTCUSDT", tf: "5m", side: -1, agreeing: 3, score: 2 }, log, T0).skip, false, "opposite side is not a duplicate");
assert.equal(llmPreScreen({ sym: "BTCUSDT", tf: "5m", side: 1, agreeing: 3, score: 2 }, [{ at: new Date(T0 - 90 * 60000).toISOString(), sym: "BTCUSDT", tf: "5m", side: 1 }], T0).skip, false, "a duplicate older than 45 min passes");
assert.equal(llmPreScreen({ sym: "ETHUSDT", tf: "5m", side: 1, agreeing: 0, score: 0.4 }, [], T0).why, "weak", "no agreeing tools and a tiny score is skipped");
assert.equal(llmPreScreen({ sym: "ETHUSDT", tf: "5m", side: 1, agreeing: 0, score: 1.5 }, [], T0).skip, false, "a strong score still gets reviewed");
assert.equal(llmPreScreen({ sym: "ETHUSDT", tf: "5m", side: 1, agreeing: 2, score: 0.2 }, [], T0).skip, false, "agreeing tools still get reviewed");

// --- context cache: one build, reused inside the TTL
const store3 = new Map();
const b3 = new Bot({ storage: { get: async k => store3.get(k), put: async (k, v) => { store3.set(k, v); }, delete: async k => store3.delete(k) } }, {});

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

// --- 429 cooldown: a rate-limited provider is not retried on the next call (quota is not spent on a known-limited provider)
{
  const realFetch = globalThis.fetch; const hits = [];
  globalThis.fetch = async (u) => { hits.push(String(u));
    if (String(u).includes("api.groq.com")) return new Response("rate limited", { status: 429 });
    return new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200, headers: { "content-type": "application/json" } }); };
  const envT = { GROQ_API_KEY: "k1", ZAI_API_KEY: "k2" };
  const r1 = await llmChat(envT, "hi", 10, "fast");
  assert.equal(r1.provider, "zai", "a 429 on groq falls through to the next provider");
  const g1 = hits.filter(u => u.includes("groq")).length;
  const r2 = await llmChat(envT, "hi", 10, "fast");
  const g2 = hits.filter(u => u.includes("groq")).length;
  assert.equal(g2, g1, "groq is skipped inside its cooldown instead of being retried");
  assert.equal(r2.provider, "zai");
  globalThis.fetch = realFetch;
}
console.log("LLM COOLDOWN TESTS OK");

// --- correlation guard: three batches in a row judged alike switch to one call per candidate
{
  let c = llmCorr([1, 1, 1], null); assert.equal(c.single, false, "one all-approve batch is not enough");
  c = llmCorr([1, 1], c); assert.equal(c.streak, 2); assert.equal(c.single, false);
  c = llmCorr([1, 0, 1], c); assert.equal(c.streak, 0, "a mixed batch breaks the streak");
  c = llmCorr([1, 1], c); c = llmCorr([1, 1], c); c = llmCorr([1, 1], c);
  assert.equal(c.streak, 3); assert.equal(c.single, true, "3 all-alike batches in a row switch to single calls");
  let d = llmCorr([1, 0], null); d = llmCorr([0, 1], d); d = llmCorr([1, 0], d); d = llmCorr([0, 1], d);
  assert.equal(d.single, false, "alternating batches never switch");
  let e = null; for (let i = 0; i < 10; i++) e = llmCorr([1, 1, 1, 1, 1, 1, 1, 1, 1, 0], e);
  assert.equal(e.hist.length, LLMX.corrWindow, "the histogram keeps only the last 20 verdicts");
  assert.ok(e.samePct > 80, "18 of 20 the same direction is above 80%: " + e.samePct);
  assert.equal(e.single, true, "a >80% same-direction window over 20 candidates switches too");
  let f = null; for (let i = 0; i < 10; i++) f = llmCorr([1, 0, 1, 0, 1, 0, 1, 0, 1, 0], f);
  assert.equal(f.single, false, "a balanced window stays batched: " + f.samePct);
}
console.log("LLM CORRELATION TESTS OK");

// --- desk retries are spaced: a burst inside the same minutes must not burn the hour's attempts
{
  const now = Date.parse("2026-12-04T08:00:00Z"), H = "2026-12-04T08";
  assert.equal(deskDue({ hour: "2026-12-04T07" }, H, now, 3, 900000), true, "a new hour with no attempt is due");
  assert.equal(deskDue({ hour: "2026-12-04T07", tries: 1, lastTry: now - 60000 }, H, now, 3, 900000), false, "1 minute after the last attempt is too soon");
  assert.equal(deskDue({ hour: "2026-12-04T07", tries: 1, lastTry: now - 16 * 60000 }, H, now, 3, 900000), true, "16 minutes later is due again");
  assert.equal(deskDue({ hour: H }, H, now, 3, 900000), false, "a successful cycle blocks the rest of the hour");
  assert.equal(deskDue({ hour: "2026-12-04T07", tries: 3, lastTry: now - 60 * 60000 }, H, now, 3, 900000), false, "three attempts exhaust the hour");
}
console.log("LLM DESK GAP TESTS OK");

// --- extreme fear read as a contrarian BUY (nnf family only): opt-in flag, default reading untouched
{
  assert.equal(vote("fng", { level: 0.2 }, { fng: -0.9 }), -1, "default genome: extreme fear still votes sell (index 5)");
  assert.equal(vote("fng", { contrarian: true }, { fng: -0.9 }), 1, "contrarian genome: index 5 votes buy");
  assert.equal(vote("fng", { contrarian: true }, { fng: -0.8 }), 1, "index 10 (the boundary) votes buy");
  assert.equal(vote("fng", { contrarian: true }, { fng: -0.78 }), -1, "index 11 is above the extreme-fear line: normal sell vote");
  assert.equal(vote("fng", { contrarian: true }, { fng: 0.1 }), 0, "the neutral band is unchanged for a contrarian genome");
  assert.equal(vote("fng", { contrarian: true }, { fng: 0.9 }), 1, "greed still votes buy for a contrarian genome");
  assert.equal(vote("fng", { contrarian: true }, { fng: null }), 0, "missing index is still no vote");
  assert.equal(vote("fng", { contrarian: true, contrarian_at: 20 }, { fng: -0.7 }), 1, "the line is configurable per genome");
  const lcg = (seed => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648))(7);
  const g1 = nnMake(lcg, "1h", "nn-1h-0", "crypto");
  assert.equal(g1.source, "nn");
  assert.ok(!g1.tools.fng || !g1.tools.fng.contrarian, "an existing nn genome keeps the linear fng reading");
  const g2 = nnMake(lcg, "1h", "nnf-1h-0", "crypto", { fngContrarian: true });
  assert.equal(g2.tools.fng.contrarian, true, "the nnf genome carries the contrarian flag");
  assert.equal(g2.tools.fng.contrarian_at, 10, "the nnf genome reads extreme fear at index <= 10");
  assert.equal(g2.id, "nnf-1h-0");
  const g3 = nnMake(lcg, "1h", "nnf-1h-1", "forex", { fngContrarian: true });
  assert.ok(!g3.tools.fng, "forex has no F&G input, so the flag adds nothing");
}
console.log("NN FNG CONTRARIAN TESTS OK");

// Runtime hourly rollover does not clear the independently stored breaker.
{
  const realNow = Date.now;
  const t = Date.parse('2026-12-16T10:00:00Z');
  try {
    Date.now = () => t;
    const hour = '2026-12-16T10';
    for (const [market, streak] of [['forex', 2], ['crypto', 3]]) {
      const data = {f: {hour:'2026-12-16T09', hourN:9, day:'2026-12-16', dayN:9, failStreak:streak, degraded: streak === 3 ? '2026-12-04T06' : null}, yes:{positions:[],closed:[]}, no:{positions:[],closed:[]}, desk:{hour,positions:[],closed:[]}};
      const bot = new Bot({storage:{get: async () => []}}, {});
      bot.llmLoad = async () => data;
      bot.llmSave = async () => {};
      await bot.llmStep(market);
      assert.equal(data.f.hour, hour);
      assert.equal(data.f.hourN, 0);
      assert.equal(data.f.dayN, 9);
      assert.equal(data.f.failStreak, streak);
      if (streak === 3) assert.equal(data.f.degraded, '2026-12-04T06');
      data.f.hourN = 1;
      await bot.llmStep(market);
      assert.equal(data.f.hourN, 1, 'same UTC hour keeps its usage');
    }
  } finally { Date.now = realNow; }
}
