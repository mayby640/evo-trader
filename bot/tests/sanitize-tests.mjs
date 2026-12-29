import { parseAssess, llmChat, NEWS_AI_DAILY_CAP } from "./worker.mjs";
import assert from "assert";

// cap: raised 300 -> 450 per market (owner decision 2026-12-29), cadence unchanged at 2 calls per market every 10 min
assert.equal(NEWS_AI_DAILY_CAP, 450, "the per-market daily AI cap is 450");

// a ```json fenced reply parses
const f = parseAssess('```json\n{"symbols":[],"market":{"action":"hold"},"view_ar":"مشهد هادي"}\n```', "crypto");
assert.ok(f, "a ```json fenced reply parses");
assert.equal(f.view, "مشهد هادي");

// a stray dot before a key
const d = parseAssess('{"symbols":[],"market":{"action":"hold"}."items":[{"i":1,"k":"hack","s":{"BTC":-0.6}}],"view_ar":"نقطة زايدة"}', "crypto");
assert.ok(d, "a stray dot before a key parses after sanitizing");
assert.equal(d.view, "نقطة زايدة");
assert.equal(d.items.length, 1, "the items that came after the stray dot survive");

// a trailing comma
const t = parseAssess('{"symbols":[],"market":{"action":"hold"},"items":[],"view_ar":"فاصلة أخيرة",}', "crypto");
assert.ok(t, "a trailing comma parses");
assert.equal(t.view, "فاصلة أخيرة");

// all three at once
const all = parseAssess('```json\n{"symbols":[{"s":"BTC","action":"block","risk":"high","reason_ar":"هبوط حاد"}],."items":[],"view_ar":"التلاتة",}\n```', "crypto");
assert.ok(all, "fences + stray dot + trailing comma together");
assert.equal(all.symbols.length, 1);
assert.equal(all.symbols[0].sym, "BTCUSDT", "symbols still map to the full ticker");

// genuinely broken replies stay a failed call, never a silent empty assessment
assert.equal(parseAssess('{"symbols": [,,,]}', "crypto"), null, "broken JSON stays null");
assert.equal(parseAssess("I could not answer", "crypto"), null, "prose stays null");
assert.equal(parseAssess("", "crypto"), null);

// fall through inside the same call: a provider whose reply will not parse is skipped, the next provider answers
{
  const realFetch = globalThis.fetch; const hits = [];
  globalThis.fetch = async (u, o) => { const s = String(u); hits.push(s + "|" + ((o && o.body && JSON.parse(o.body).model) || ""));
    if (s.includes("api.groq.com")) return new Response(JSON.stringify({ choices: [{ message: { content: "I am unable to answer in JSON" } }] }), { status: 200, headers: { "content-type": "application/json" } });
    return new Response(JSON.stringify({ choices: [{ message: { content: '```json\n{"symbols":[],"market":{"action":"hold"},"view_ar":"بديل",}\n```' } }] }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const env = { GROQ_API_KEY: "k1", ZAI_API_KEY: "k2" };
  const r = await llmChat(env, "assess", 100, "fast", undefined, (t2) => !!parseAssess(t2, "crypto"));
  assert.notEqual(r.provider, "groq", "an unparseable reply falls through to the next provider");
  assert.equal(r.provider, "zai");
  assert.ok(parseAssess(r.text, "crypto"), "the accepted reply parses");
  assert.equal(hits.length, new Set(hits).size, "no provider/key is retried in the same call");
  assert.ok(hits.filter(h => h.includes("api.groq.com")).length >= 1, "the unparseable provider was actually tried first");
  globalThis.fetch = realFetch;
}

// without a validator the chain keeps its old behaviour: the first non-empty reply wins
{
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: "prose" } }] }), { status: 200, headers: { "content-type": "application/json" } });
  const r = await llmChat({ GROQ_API_KEY: "k1" }, "x", 10, "fast");
  assert.equal(r.provider, "groq", "no validator: the first non-empty reply is returned as before");
  globalThis.fetch = realFetch;
}

console.log("SANITIZE TESTS OK");
