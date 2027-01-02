// forex data budget (owner 2026-01-02): one spark request covers every pair, quotes are shared for 60s across the stages of a
// tick, a pair that answers 429 is left alone for 5 minutes, and a throttled pair keeps its last good candles (marked __stale)
// so the cycle never aborts and the entry stage can refuse to trade on them.
import {fxQuotes, fxKlines} from "./worker.mjs";
import assert from "assert";
const realFetch = globalThis.fetch;
const SY = ["EURUSD=X","GBPUSD=X","USDJPY=X","AUDUSD=X","USDCAD=X","USDCHF=X","NZDUSD=X","EURGBP=X","EURJPY=X","GBPJPY=X","AUDJPY=X","EURAUD=X"];
const store = () => { const m = new Map(); return { m, get: async k => m.has(k) ? JSON.parse(JSON.stringify(m.get(k))) : undefined, put: async (k, v) => { m.set(k, JSON.parse(JSON.stringify(v))); } }; };
let hits = [];
const sparkOK = (u) => { const syms = decodeURIComponent(String(u).split("symbols=")[1].split("&")[0]).split(","); const o = {}; const t = Math.floor(Date.now() / 1000);
  for (const s of syms) o[s] = { timestamp: [t - 60, t], close: [1.1, 1.2], fulldayPrice: 1.2 }; return new Response(JSON.stringify(o), { status: 200, headers: { "content-type": "application/json" } }); };

// 1) one request for all 12 pairs, then the shared 60s cache
globalThis.fetch = async (u) => { hits.push(String(u)); return sparkOK(u); };
let st = store(); const t0 = Date.now();
let q = await fxQuotes(SY, t0, st);
assert.equal(hits.length, 1, "all 12 pairs come from ONE spark request, got " + hits.length);
assert.equal(Object.keys(q).length, 12, "every pair priced");
assert.equal(q["EURUSD=X"].mid, 1.2); assert.equal(q["EURUSD=X"].stale, false);
hits = []; q = await fxQuotes(SY, t0 + 30000, st);
assert.equal(hits.length, 0, "inside 60s nothing is refetched, got " + hits.length);
hits = []; q = await fxQuotes(SY, t0 + 61000, st);
assert.equal(hits.length, 1, "after 60s one sweep again, got " + hits.length);

// 2) a 429 puts the pair on a 5 minute cooldown: no retry storm, and never an invented price
globalThis.fetch = async (u) => { hits.push(String(u)); return new Response("Too Many Requests", { status: 429 }); };
hits = []; st = store(); const t1 = Date.now();
q = await fxQuotes(["EURUSD=X", "GBPUSD=X"], t1, st);
assert.equal(hits.length, 1, "one failed sweep, not one request per pair");
assert.equal(Object.keys(q).length, 0, "a failed pair gets no quote at all (no stale fill)");
hits = []; q = await fxQuotes(["EURUSD=X", "GBPUSD=X"], t1 + 60000, st);
assert.equal(hits.length, 0, "cooled pair is not retried a minute later, got " + hits.length);
hits = []; q = await fxQuotes(["EURUSD=X", "GBPUSD=X"], t1 + 301000, st);
assert.equal(hits.length, 1, "after the cooldown it is tried again, got " + hits.length);

// 3) candles: a 429 falls back to the last good series, marked stale, so the entry stage can refuse it
const candle = (n) => { const ts = [], o = [], h = [], l = [], c = [], v = []; const base = Math.floor(Date.now() / 1000) - n * 3600;
  for (let i = 0; i < n; i++) { ts.push(base + i * 3600); o.push(1.1); h.push(1.11); l.push(1.09); c.push(1.1 + (i % 3) * 0.001); v.push(10); }
  return new Response(JSON.stringify({ chart: { result: [{ timestamp: ts, indicators: { quote: [{ open: o, high: h, low: l, close: c, volume: v }] } }] } }), { status: 200, headers: { "content-type": "application/json" } }); };
globalThis.fetch = async (u) => { hits.push(String(u)); return candle(80); };
const good = await fxKlines("AUDJPY=X", "1h");
assert.equal(good.length, 80); assert(!good.__stale, "a good fetch is not stale");
globalThis.fetch = async (u) => { hits.push(String(u)); return new Response("Too Many Requests", { status: 429 }); };
const fallback = await fxKlines("AUDJPY=X", "1h");
assert.equal(fallback.length, 80, "the last good series is returned instead of throwing");
assert.equal(fallback.__stale, true, "the fallback is marked stale so the entry stage skips it");
assert.equal(fallback[79].c, good[79].c, "the fallback is the last good candle series");
hits = []; const again = await fxKlines("AUDJPY=X", "1h");
assert.equal(hits.length, 0, "a cooled pair is not refetched, got " + hits.length);
assert.equal(again.__stale, true);
globalThis.fetch = realFetch;
console.log("FX DATA BUDGET OK");
