// Owner-approved 2026-12-29 final design: the cycle runs as four separate invocations, each with its own
// 50-subrequest budget: (1) exits + assessment candles, (2) news + calendar + funding, (3) entries,
// (4) shadow training. This drives that exact sequence and checks each stage stays inside the budget.
import {Bot, marketOpen} from "./worker.mjs";
import assert from "assert";
const realFetch = globalThis.fetch;
let llmHits = 0, phaseFetches = 0;
const LLM = JSON.stringify({ symbols: [], market: { action: "hold" }, view_ar: "هادئ" });
globalThis.fetch = async (url, opt) => {
  const u = typeof url === "string" ? url : (url && url.url) || "";
  if (/generativelanguage|api\.groq\.com|api\.cohere|api\.z\.ai|openrouter|models\.github|api\.mistral/.test(u)) {
    llmHits++;
    return new Response(JSON.stringify({ choices: [{ message: { content: LLM } }] }), { status: 200, headers: { "content-type": "application/json" } });
  }
  phaseFetches++;
  return realFetch(url, opt);
};
const store = new Map(); const clone = v => JSON.parse(JSON.stringify(v));
const s = { storage: { get: async k => Array.isArray(k) ? new Map(k.filter(x => store.has(x)).map(x => [x, clone(store.get(x))])) : (store.has(k) ? clone(store.get(k)) : undefined),
  put: async (k, v) => { if (v === undefined && typeof k === "object") { for (const [a, b] of Object.entries(v || k)) store.set(a, clone(b)); } else store.set(k, clone(v)); } } };
const b = new Bot(s, { GEMINI_API_KEY: "stub", GROQ_API_KEY: "stub" });
const rows = [];
for (const market of ["crypto", "forex"]) {
  const seq = [];
  for (const phase of ["exit", "data"]) { b.noAssess = true; phaseFetches = 0; const r = await b.tick(market, phase); seq.push({ phase, fetches: phaseFetches, sr: r.sr, tasks: r.tasks || 0, deferred: r.deferred || 0, kerr: r.kerr || null }); }
  b.noAssess = false; phaseFetches = 0; const a = await b.assessStep(market);
  seq.push({ phase: "assess", fetches: phaseFetches, sr: a.sr, kf: a.kf, assess: a.news && a.news.assess, err: a.assess_err || null });
  for (const phase of ["entry", "shadow", "rest"]) { b.noAssess = true; phaseFetches = 0; const r = await b.tick(market, phase); seq.push({ phase, fetches: phaseFetches, sr: r.sr, tasks: r.tasks || 0, deferred: r.deferred || 0, kerr: r.kerr || null, opened: (r.opened || []).length, xpl_deferred: r.xpl_deferred || 0, xpl_err: r.xpl_err || null }); }
  const st = store.get("st:" + market);
  rows.push({ market, seq, state_saved: !!st, assess_at: !!(st && st.news && st.news.assess_at), xpl_cycle: st && st.xpl ? (st.xpl.last_cycle || 0) : 0, ticks: st && st.meta ? (st.meta.ticks || 0) : 0 });
}
console.log(JSON.stringify(rows, null, 1));
for (const r of rows) {
  assert(r.state_saved, r.market + ": state must persist between stages");
  const as = r.seq.find(x => x.phase === "assess");
  if (r.market === "forex" && !marketOpen("forex", Date.now())) {
    // weekend: the assessor deliberately skips a closed forex market, so there is nothing to record (this check used to fail every Saturday/Sunday)
    assert(String(as && as.assess).startsWith("skip:market-closed"), "forex closed: the assessor must skip, got " + (as && as.assess));
  } else {
    assert(r.assess_at, r.market + ": the assessor must record an assessment");
    assert(as && String(as.assess).startsWith("ok"), r.market + ": assess must succeed, got " + (as && as.assess));
  }
  for (const st of r.seq) { assert(!st.kerr, r.market + "/" + st.phase + ": no kerr"); assert((st.fetches || 0) <= 50, r.market + "/" + st.phase + ": stage stayed inside 50 fetches, got " + st.fetches); }
  const rs = r.seq.find(x => x.phase === "rest");
  assert(rs, r.market + ": the rest stage must run (evolve/explorer/study/posmon live there)");
  assert.equal(rs.opened, 0, r.market + ": the rest stage must never open champion trades");
  assert.equal(rs.xpl_deferred, 0, r.market + ": the explorer must get its turn in the rest stage");
  assert(r.xpl_cycle > 0, r.market + ": the explorer must record a cycle, got " + r.xpl_cycle);
}
assert(llmHits >= (marketOpen("forex", Date.now()) ? 2 : 1), "every open market reaches the LLM (a closed forex market skips the assessor)");
console.log("FOURPHASE TESTS OK");
