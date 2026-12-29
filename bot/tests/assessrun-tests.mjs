// Owner-approved 2026-12-29: the assessor runs in its own invocation (/assessrun) with a fresh subrequest budget.
// This drives the same sequence the cron uses: tick (noassess) -> assessStep, and checks the assessor still
// runs, still calls the LLM, and still reads the news the tick fetched.
import {Bot} from "./worker.mjs";
import assert from "assert";
const realFetch = globalThis.fetch;
let llmHits = 0, llmHosts = new Set();
const LLM = JSON.stringify({ symbols: [], market: { action: "hold" }, view_ar: "هادئ" });
globalThis.fetch = async (url, opt) => {
  const u = typeof url === "string" ? url : (url && url.url) || "";
  if (/generativelanguage|api\.groq\.com|api\.cohere|api\.z\.ai|openrouter|models\.github|api\.mistral/.test(u)) {
    llmHits++; llmHosts.add(u.split("/")[2]);
    return new Response(JSON.stringify({ choices: [{ message: { content: LLM } }] }), { status: 200, headers: { "content-type": "application/json" } });
  }
  return realFetch(url, opt);
};
const store = new Map(); const clone = v => JSON.parse(JSON.stringify(v));
const s = { storage: { get: async k => Array.isArray(k) ? new Map(k.filter(x => store.has(x)).map(x => [x, clone(store.get(x))])) : (store.has(k) ? clone(store.get(k)) : undefined),
  put: async (k, v) => { if (v === undefined && typeof k === "object") { for (const [a, b] of Object.entries(k)) store.set(a, clone(b)); } else store.set(k, clone(v)); } } };
const b = new Bot(s, { GEMINI_API_KEY: "stub", GROQ_API_KEY: "stub" });
// 1) cron tick runs with the inline assessor suppressed
b.noAssess = true;
const t1 = await b.tick("crypto");
const st1 = store.get("st:crypto");
assert(!st1.news || !st1.news.assess_at, "inline assess must not run when noassess is set");
assert(t1.news && typeof t1.news.fresh === "number", "the tick still fetches news");
const fetched = t1.news.fresh;
// 2) the separate assessor invocation does the assessment
b.noAssess = false;
const a1 = await b.assessStep("crypto");
const st2 = store.get("st:crypto");
assert(st2.news && st2.news.assess_at, "assessStep must record an assessment");
assert(llmHits > 0, "the assessor must reach the LLM");
assert(!a1.assess_err, "no assess error: " + a1.assess_err);
console.log(JSON.stringify({ tick_news_fresh: fetched, tick_sr: t1.sr, assess_sr: a1.sr, assess_kf: a1.kf, assess_half: a1.news.assess_half, assess_state: a1.news.assess, llm_calls: llmHits, hosts: [...llmHosts] }));
// 3) forex too
const a2 = await b.assessStep("forex");
assert(!a2.assess_err, "forex assess error: " + a2.assess_err);
console.log("ASSESSRUN TESTS OK");
