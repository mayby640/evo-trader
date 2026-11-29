import {parseAiAlerts,parseRss,newsSymbols,newsBlocked,Bot} from "./worker.mjs"; import assert from "assert";
// parsing
const rss=`<rss><channel><item><title><![CDATA[Bitcoin exchange hacked, $100M stolen]]></title><pubDate>${new Date().toUTCString()}</pubDate></item><item><title>Routine weekly outlook</title><pubDate>${new Date().toUTCString()}</pubDate></item></channel></rss>`;
const items=parseRss(rss); assert.equal(items.length,2); assert.equal(items[0].title,"Bitcoin exchange hacked, $100M stolen");
assert.deepEqual(newsSymbols("crypto","Bitcoin and Solana hit"),["BTCUSDT","SOLUSDT"]); assert(newsSymbols("forex","Fed surprise rate move lifts the dollar").includes("EURUSD=X"));
// AI output validation
assert.deepEqual(parseAiAlerts('{"alerts":[{"i":1,"symbols":["BTC"],"risk":"high","reason_ar":"اختراق"}]}',2,"crypto"),[{i:1,symbols:["BTCUSDT"],reason:"اختراق"}]);
assert.deepEqual(parseAiAlerts('{"alerts":[{"i":1,"symbols":["FAKE"],"risk":"high"},{"i":9,"symbols":["BTC"],"risk":"high"},{"i":1,"symbols":["BTC"],"risk":"low"}]}',2,"crypto"),[]);
assert.deepEqual(parseAiAlerts("not json",2,"crypto"),[]);
console.log("NEWS UNIT OK");
// integration with mocked RSS + AI, real quotes
const realFetch=globalThis.fetch; let mockXml="<rss><channel></channel></rss>";
globalThis.fetch=async(u,o)=>{ const us=String(u); if(/coindesk|cointelegraph/.test(us)) return new Response(mockXml,{status:200}); return realFetch(u,o); };
const store=new Map(); const clone=v=>JSON.parse(JSON.stringify(v));
const s={storage:{get:async k=>store.has(k)?clone(store.get(k)):undefined,put:async(k,v)=>{ if(typeof k==="object"&&v===undefined){for(const [x,y] of Object.entries(k))store.set(x,clone(y));} else store.set(k,clone(v)); },delete:async k=>store.delete(k)}};
let aiCalls=0, aiAnswer='{"alerts":[{"i":1,"symbols":["BTC"],"risk":"high","reason_ar":"اختراق منصة"}]}';
const env={AI:{run:async()=>{aiCalls++; if(aiAnswer==="THROW") throw new Error("quota"); return {response:aiAnswer};}}};
const b=new Bot(s,env); b.llmFn=async(e,prompt)=>{ aiCalls++; if(aiAnswer==="THROW") throw new Error("quota"); assert(prompt.includes("Exchange")||prompt.includes("exchange")||prompt.includes("SOL")||prompt.includes("hacked")); return {text:aiAnswer,provider:"mock"}; }; await b.tick("crypto");
let st=store.get("st:crypto"); const open0=Object.values(st.accounts).flatMap(a=>a.positions); const btc0=open0.filter(p=>p.symbol==="BTCUSDT").length; const other0=open0.length-btc0;
// make sure a BTC position exists for the test
if(!btc0){ const a=st.accounts["15m"]; const ref=open0[0]||{}; a.positions.push({id:"test-btc",symbol:"BTCUSDT",side:1,entry:60000,entry_mid:60000,qty_usd:100,stop:1,target:999999,opened:new Date().toISOString(),trail:false,best:60000,max_hold:999,market:"crypto",tools:[]}); store.set("st:crypto",st); }
st=store.get("st:crypto"); const nBtc=Object.values(st.accounts).flatMap(a=>a.positions).filter(p=>p.symbol==="BTCUSDT").length; const nAll=Object.values(st.accounts).flatMap(a=>a.positions).length;
st.news=undefined; store.set("st:crypto",st); aiCalls=0; mockXml=rss;
let r=await b.tick("crypto"); st=store.get("st:crypto");
console.log("news tick",JSON.stringify(r.news),r.news_alert,r.news_err);
assert.equal(aiCalls,1); assert.deepEqual(r.news_alert,["BTCUSDT"]);
const left=Object.values(st.accounts).flatMap(a=>a.positions); assert.equal(left.filter(p=>p.symbol==="BTCUSDT").length,0); assert.equal(left.length,nAll-nBtc);
const rec=Object.values(st.accounts).flatMap(a=>a.closed).filter(t=>t.reason==="news-guard"); assert.equal(rec.length,nBtc);
assert(newsBlocked(st,"BTCUSDT",Date.now())); assert(!newsBlocked(st,"ETHUSDT",Date.now()));
assert(st.change_log.some(c=>c.type==="news_guard"));
// dedup: same headline not re-sent to AI
st.news.last=0; store.set("st:crypto",st); r=await b.tick("crypto"); assert.equal(aiCalls,1);
// no-keyword headline: AI not called
mockXml=`<rss><channel><item><title>Analyst expects calm week ahead</title><pubDate>${new Date().toUTCString()}</pubDate></item></channel></rss>`; st=store.get("st:crypto"); st.news.last=0; store.set("st:crypto",st); await b.tick("crypto"); assert.equal(aiCalls,1);
// AI failure / garbage: no action, no crash
mockXml=`<rss><channel><item><title>Exchange hacked ETH stolen</title><pubDate>${new Date().toUTCString()}</pubDate></item></channel></rss>`; aiAnswer="THROW"; st=store.get("st:crypto"); st.news.last=0; store.set("st:crypto",st); r=await b.tick("crypto"); assert.equal(aiCalls,2); assert(/^err/.test(r.news.ai)); st=store.get("st:crypto"); assert(!newsBlocked(st,"ETHUSDT",Date.now()));
// daily cap
st=store.get("st:crypto"); st.news.ai_calls=150; st.news.ai_day=new Date(Date.now()+2*3600000).toISOString().slice(0,10); st.news.last=0; mockXml=`<rss><channel><item><title>New SOL exploit drains funds</title><pubDate>${new Date().toUTCString()}</pubDate></item></channel></rss>`; store.set("st:crypto",st); r=await b.tick("crypto"); assert.equal(r.news.ai,"daily-cap"); assert.equal(aiCalls,2);
// manual close via control
st=store.get("st:crypto"); const mp=Object.entries(st.accounts).flatMap(([tf,a])=>a.positions.map(p=>[tf,p.symbol]))[0];
if(mp){ const before=Object.values(st.accounts).flatMap(a=>a.positions).length; await b.fetch(new Request(`https://do/control?market=crypto&action=close&tf=${mp[0]}&symbol=${mp[1]}`)); r=await b.tick("crypto"); st=store.get("st:crypto"); assert.equal(Object.values(st.accounts).flatMap(a=>a.positions).length,before-1); assert(Object.values(st.accounts).flatMap(a=>a.closed).some(t=>t.reason==="manual-close")); }
let bad=await b.fetch(new Request("https://do/control?market=crypto&action=close&tf=1h")); assert.equal(bad.status,400);
// lift: LLM alone decides; failure keeps the block; unrelated headline never reaches the LLM
{ st=store.get("st:crypto"); st.news.blocks.BTCUSDT={until:Date.now()+3600000,reason:"x",title:"Bitcoin exchange hacked",ts:new Date().toISOString()}; st.news.ai_calls=0; st.news.last=0; store.set("st:crypto",st);
  const mk=t=>`<rss><channel><item><title>${t}</title><pubDate>${new Date().toUTCString()}</pubDate></item></channel></rss>`;
  const n0=aiCalls; mockXml=mk("Ethereum upgrade goes live smoothly"); r=await b.tick("crypto"); assert.equal(aiCalls,n0); assert(newsBlocked(store.get("st:crypto"),"BTCUSDT",Date.now()));
  aiAnswer="THROW"; st=store.get("st:crypto"); st.news.last=0; store.set("st:crypto",st); mockXml=mk("Bitcoin exchange restores withdrawals, funds safe"); r=await b.tick("crypto"); assert(/^err/.test(r.news.lift_ai)); assert(newsBlocked(store.get("st:crypto"),"BTCUSDT",Date.now()));
  aiAnswer='{"clear":[{"symbols":["BTC"],"safe":true,"reason_ar":"المنصة استعادت السحب"}]}'; st=store.get("st:crypto"); st.news.last=0; store.set("st:crypto",st); mockXml=mk("Bitcoin exchange completes recovery, all funds returned"); r=await b.tick("crypto"); st=store.get("st:crypto");
  assert.deepEqual(r.news_unblock,["BTCUSDT"]); assert(!newsBlocked(st,"BTCUSDT",Date.now())); assert(st.change_log.some(c=>c.type==="news_unblock")); }
console.log("NEWS INTEGRATION OK"); globalThis.fetch=realFetch;

// chain unit tests: skips keyless-missing providers, falls through errors, ends on Workers AI
import {llmChat} from "./worker.mjs"; const calls=[];
globalThis.fetch=async(u,o)=>{ calls.push(String(u)); if(String(u).includes("pollinations")) return new Response("x",{status:500}); if(String(u).includes("groq")) return new Response(JSON.stringify({choices:[{message:{content:"{\"alerts\":[]}"}}]}),{status:200}); return new Response("no",{status:401}); };
let c=await llmChat({GROQ_API_KEY:"k",GEMINI_API_KEY:"g"},"p",50); assert.equal(c.provider,"groq"); assert(!calls.some(x=>x.includes("openrouter"))); assert(calls[0].includes("googleapis"));
calls.length=0; c=await llmChat({},"p",50).catch(e=>e); assert(String(c).includes("all providers failed")); assert.equal(calls.length,1);
c=await llmChat({AI:{run:async()=>({response:"hi"})}},"p",50); assert.equal(c.provider,"workers-ai");
console.log("LLM CHAIN OK"); globalThis.fetch=realFetch;
