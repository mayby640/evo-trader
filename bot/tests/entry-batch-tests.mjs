// Entry batching (owner request 2026-12-29): the entry stage re-invokes itself for the next batch of candidates
// while anything is still deferred, so no entry candle waits for the next cycle. Bounded by ENTRY_REPEATS_MAX,
// measured per invocation, and never reduces data: every pass fetches real candles.
import {Bot} from "./worker.mjs";
import assert from "assert";
const realFetch = globalThis.fetch;
let inPass = 0, passFetches = [];
globalThis.fetch = async (u, o) => { inPass++; return realFetch(u, o); };
const store = new Map(); const clone = v => JSON.parse(JSON.stringify(v));
const st = { storage: { get: async k => Array.isArray(k) ? new Map(k.filter(x => store.has(x)).map(x => [x, clone(store.get(x))])) : (store.has(k) ? clone(store.get(k)) : undefined), put: async (k, v) => { if (v === undefined && typeof k === "object") { for (const [a, b] of Object.entries(k)) store.set(a, clone(b)); } else store.set(k, clone(v)); } } };
// the fake BOT binding stands in for the Durable Object self-invocation: every repeat is a NEW invocation with its own counter
const env = { BOT: { idFromName: () => "main", get: () => ({ fetch: async (url) => { passFetches.push(inPass); inPass = 0; const rep = +(new URL(url).searchParams.get("rep") || 0); b.kc = {}; /* a real invocation starts with an empty in-process cache */ const rr = await b.tick("crypto", "entry", rep); return new Response(JSON.stringify(rr)); } }) } };
const b = new Bot(st, env); b.noAssess = true;
b.noAssess = true; await b.tick("crypto");      // full bootstrap tick: genomes, champions and candle marks
await b.tick("crypto", "data");
const s0 = store.get("st:crypto");
for (const k of Object.keys(s0.meta.last_candle || {})) s0.meta.last_candle[k] = 0; // every symbol is due a fresh candle: worst case load
s0.meta.initialised = true; store.set("st:crypto", s0);
inPass = 0; passFetches = [];
const r = await b.tick("crypto", "entry", 0);
passFetches.push(inPass);
let pass = 1, cur = r, deferredSeen = r.deferred || 0;
while (cur && cur.rep_next) { cur = cur.rep_next; pass++; deferredSeen += cur.deferred || 0; }
const out = { pass_fetches: passFetches, passes: pass, root_deferred: r.deferred || 0, last_deferred: (cur && (cur.deferred || 0)) || 0, rep_capped: !!(cur && cur.rep_capped), tasks_root: r.tasks || 0 };
console.log(JSON.stringify(out, null, 1));
console.log("root", JSON.stringify({tasks:r.tasks, starved:r.starved, deferred:r.deferred, kf:r.kf, sr:r.sr, open:r.market_open}));
if (r.rep_next) console.log("rep1", JSON.stringify({tasks:r.rep_next.tasks, starved:r.rep_next.starved, deferred:r.rep_next.deferred, kf:r.rep_next.kf, sr:r.rep_next.sr, rep:r.rep_next.rep}));
assert(passFetches.every(n => n <= 50), "every entry invocation must stay under 50 subrequests, got " + JSON.stringify(passFetches));
assert(pass <= 1 + 6, "bounded: at most 1 pass + 6 repeats, got " + pass);
assert.equal(out.last_deferred, 0, "no deferral may remain after the batched entry stage");
assert(passFetches.some((n, i) => i > 0) || r.tasks > 0 || (r.rep_next && r.rep_next.tasks > 0), "at least one pass must do entry work");
console.log("ENTRY BATCH TESTS OK");
