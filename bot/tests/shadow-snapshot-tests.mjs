// The phased cycle returns right after the shadow stage, so that stage must write the shadow dashboard
// snapshot (/shadow serves "shdash:<market>") and advance the cycle counter. Before 2026-12-30 both lived
// only in the legacy full-tick tail, so /shadow froze at the last unphased tick and dash.runs stopped moving.
import { Bot } from "./worker.mjs";
import assert from "assert";
const realFetch = globalThis.fetch;
let llmHits = 0;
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
const s = { storage: { get: async k => Array.isArray(k) ? new Map(k.filter(x => store.has(x)).map(x => [x, clone(store.get(x))])) : (store.has(k) ? clone(store.get(k)) : undefined), put: async (k, v) => { if (v === undefined && typeof k === "object") { for (const [a, b] of Object.entries(k)) store.set(a, clone(b)); } else store.set(k, clone(v)); }, delete: async k => store.delete(k) } };
const b = new Bot(s, { GROQ_API_KEY: "stub", GEMINI_API_KEY: "stub" });
b.noAssess = true;

const before = store.get("st:crypto");
assert(!before || !before.meta || !before.meta.ticks, "no cycle counter before the first shadow stage");

const r = await b.tick("crypto", "shadow");
assert.equal(r.phase, "shadow", "the shadow stage ran");
assert(!r.sh_err, "no shadow error: " + r.sh_err);
const snap = store.get("shdash:crypto");
assert(snap, "the shadow stage must write the shdash snapshot that /shadow serves");
assert.equal(snap.market, "crypto");
assert(snap.generated, "the snapshot carries a generated timestamp");
assert(Date.parse(snap.generated) > Date.now() - 60000, "the snapshot is fresh, not a leftover: " + snap.generated);
assert(Array.isArray(snap.genomes), "the snapshot carries the genome list");
const st = store.get("st:crypto");
assert.equal(st.meta.ticks, 1, "the shadow stage advances the cycle counter exactly once");
assert(st.meta.last_run, "the shadow stage records last_run");
console.log(JSON.stringify({ generated: snap.generated, genomes: snap.genomes.length, ticks: st.meta.ticks }));
console.log("SHADOW SNAPSHOT TESTS OK");
globalThis.fetch = realFetch;
