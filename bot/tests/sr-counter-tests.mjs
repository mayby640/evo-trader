// The subrequest counter must be per market (owner report 2026-12-29: crypto spent 30 and forex 10,
// but the counters read crypto 0 / forex 40 because one shared variable was overwritten by the last reset).
// Drives the real entry points and checks each counter holds its own number, and that cached responses are free.
import {Bot, srGet, srReset, srBillable} from "./worker.mjs";
import assert from "assert";
const bust = async (n) => { let c = 0; for (let i = 0; i < n; i++) { try { await fetch("https://probe.invalid/" + i + "-" + Math.random()); } catch (e) { c++; } } return c; };

// 1) each market keeps its own number
srReset("crypto"); await bust(30);
srReset("forex"); await bust(10);
const c = srGet("crypto"), f = srGet("forex");
assert.equal(c, 30, "crypto counter must stay at 30, got " + c);
assert.equal(f, 10, "forex counter must be 10, got " + f);

// 2) a cached response is not billed and must not be counted
assert.equal(srBillable({ headers: { get: () => "HIT" } }), false, "HIT must not be billable");
assert.equal(srBillable({ headers: { get: () => "MISS" } }), true, "MISS must be billable");
assert.equal(srBillable({ headers: { get: () => null } }), true, "no cache header must be billable");

// 3) an entry point resets only its own market: a forex assessStep must not zero the crypto counter
srReset("crypto"); await bust(7);
const store = new Map(); const clone = v => JSON.parse(JSON.stringify(v));
const st = { storage: { get: async k => Array.isArray(k) ? new Map(k.filter(x => store.has(x)).map(x => [x, clone(store.get(x))])) : (store.has(k) ? clone(store.get(k)) : undefined),
  put: async (k, v) => { if (v === undefined && typeof k === "object") { for (const [a, b] of Object.entries(k)) store.set(a, clone(b)); } else store.set(k, clone(v)); } } };
const b = new Bot(st, {}); b.noAssess = true;
await b.assessStep("forex");
assert.equal(srGet("crypto"), 7, "a forex assessStep must not reset the crypto counter, got " + srGet("crypto"));

// 4) a crypto tick reports the crypto counter, not the forex one
srReset("forex"); await bust(5);
const r = await b.tick("crypto", "exit");
assert.equal(srGet("forex"), 5, "the crypto tick must not touch the forex counter, got " + srGet("forex"));
assert.equal(r.sr, srGet("crypto"), "tick.sr must be the crypto counter (" + srGet("crypto") + "), got " + r.sr);
console.log(JSON.stringify({ crypto_after_30: c, forex_after_10: f, forex_after_crypto_tick: srGet("forex"), crypto_tick_sr: r.sr }));
console.log("SR COUNTER TESTS OK");
