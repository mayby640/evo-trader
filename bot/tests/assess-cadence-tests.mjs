// Cadence (owner 2026-12-29): the assessor must spend 2 calls per market every 10 minutes and alternate
// halves so all 22 symbols are covered inside the window. The cron fires every minute, so the gate lives
// in assessStep: a second call inside the same half-window is skipped instead of spending quota.
import { Bot } from "./worker.mjs";
import assert from "assert";
const realFetch = globalThis.fetch;
const realNow = Date.now;
let NOW = Date.parse("2026-12-29T12:00:00Z"), llmHits = 0;
Date.now = () => NOW;
const LLM = JSON.stringify({ symbols: [], market: { action: "hold" }, view_ar: "هادئ" });
globalThis.fetch = async (url, opt) => {
  const u = typeof url === "string" ? url : (url && url.url) || "";
  if (/generativelanguage|api\.groq\.com|api\.cohere|api\.z\.ai|openrouter|models\.github|api\.mistral/.test(u)) {
    llmHits++;
    return new Response(JSON.stringify({ choices: [{ message: { content: LLM } }] }), { status: 200, headers: { "content-type": "application/json" } });
  }
  return realFetch(url, opt);
};
const store = new Map(); const clone = v => JSON.parse(JSON.stringify(v));
const s = { storage: { get: async k => (store.has(k) ? clone(store.get(k)) : undefined), put: async (k, v) => store.set(k, clone(v)) } };
const b = new Bot(s, { GROQ_API_KEY: "stub", GEMINI_API_KEY: "stub" });

const r1 = await b.assessStep("crypto");
assert.equal(llmHits, 1, "the first assess call runs");
assert.equal(store.get("st:crypto").news.assess_half, 0, "the first call takes half A");

const r2 = await b.assessStep("crypto");
assert.equal(r2.assess, "skip:too-soon", "a second call inside the same half-window is skipped, not spent");
assert.equal(llmHits, 1, "the skipped call spent no quota");

NOW += 5 * 60000;
const r3 = await b.assessStep("crypto");
assert.equal(llmHits, 2, "5 minutes later the second call of the window runs");
assert.equal(store.get("st:crypto").news.assess_half, 1, "the second call takes half B, so every symbol is covered inside 10 minutes");

NOW += 5 * 60000;
const r4 = await b.assessStep("crypto");
assert.equal(llmHits, 3, "the next 10-minute window opens with its first call");
assert.equal(store.get("st:crypto").news.assess_half, 0, "halves keep alternating");

// 2 calls per market per 10 minutes => 288 a day, inside the 450 cap
assert.equal(llmHits, 3, "3 calls cover 2 windows (2 + the first of the next)");
console.log(JSON.stringify({ llm_calls: llmHits, halves: [r1.news.assess_half, r3.news.assess_half, r4.news.assess_half], skip: r2.assess }));
console.log("ASSESS CADENCE TESTS OK");
globalThis.fetch = realFetch; Date.now = realNow;
