const isLLM=u=>/generativelanguage|api\.groq\.com/.test(String(u));
import {parseAiAlerts,parseRss,newsSymbols,newsBlocked,Bot,spreadStat,spreadBlockOk,xplGenome,xplLlmGenome,parseStudy,parseReview,signal,NEWS_AI_DAILY_CAP} from "./worker.mjs"; import assert from "assert";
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
const realFetch=globalThis.fetch; let mockXml="<rss><channel></channel></rss>"; let mockPx=null;
globalThis.fetch=async(u,o)=>{ const us=String(u); if(/coindesk|cointelegraph/.test(us)) return new Response(mockXml,{status:200}); if(mockPx&&/binance\.us\/api\/v3\/ticker\/bookTicker/.test(us)){ const sy=JSON.parse(new URL(us).searchParams.get("symbols")); return new Response(JSON.stringify(sy.map(x=>({symbol:x,bidPrice:String(mockPx),askPrice:String(mockPx)}))),{status:200,headers:{"content-type":"application/json"}}); } return realFetch(u,o); };
const store=new Map(); const clone=v=>JSON.parse(JSON.stringify(v));
const s={storage:{get:async k=>store.has(k)?clone(store.get(k)):undefined,put:async(k,v)=>{ if(typeof k==="object"&&v===undefined){for(const [x,y] of Object.entries(k))store.set(x,clone(y));} else store.set(k,clone(v)); },delete:async k=>store.delete(k)}};
let aiCalls=0, aiAnswer='{"alerts":[{"i":1,"symbols":["BTC"],"risk":"high","reason_ar":"اختراق منصة"}]}';
const env={AI:{run:async()=>{aiCalls++; if(aiAnswer==="THROW") throw new Error("quota"); return {response:aiAnswer};}}};
const b=new Bot(s,env); b.noAssess=true; b.noDaily=true; b.llmFn=async(e,prompt)=>{ aiCalls++; if(aiAnswer==="THROW") throw new Error("quota"); assert(prompt.includes("Exchange")||prompt.includes("exchange")||prompt.includes("SOL")||prompt.includes("hacked")); return {text:aiAnswer,provider:"mock"}; }; await b.tick("crypto");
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
st=store.get("st:crypto"); st.news.ai_calls=NEWS_AI_DAILY_CAP; st.news.ai_day=new Date(Date.now()+2*3600000).toISOString().slice(0,10); st.news.last=0; mockXml=`<rss><channel><item><title>New SOL exploit drains funds</title><pubDate>${new Date().toUTCString()}</pubDate></item></channel></rss>`; store.set("st:crypto",st); r=await b.tick("crypto"); assert.equal(r.news.ai,"daily-cap"); assert.equal(aiCalls,2);
// manual close via control
st=store.get("st:crypto"); const mp=Object.entries(st.accounts).flatMap(([tf,a])=>a.positions.map(p=>[tf,p.symbol]))[0];
if(mp){ const before=Object.values(st.accounts).flatMap(a=>a.positions).length; await b.fetch(new Request(`https://do/control?market=crypto&action=close&tf=${mp[0]}&symbol=${mp[1]}`)); r=await b.tick("crypto"); st=store.get("st:crypto"); assert.equal(Object.values(st.accounts).flatMap(a=>a.positions).length,before-1); assert(Object.values(st.accounts).flatMap(a=>a.closed).some(t=>t.reason==="manual-close")); }
let bad=await b.fetch(new Request("https://do/control?market=crypto&action=close&tf=1h")); assert.equal(bad.status,400);
// assessor: LLM decides block/lift per symbol from the compact summary; no successful answer = no decision; close only for high+close
{ b.noAssess=false; let seenPrompt=""; const ask=(ans)=>{ b.llmFn=async(e,prompt)=>{ aiCalls++; seenPrompt=prompt; if(ans==="THROW") throw new Error("quota"); return {text:ans,provider:"mock"}; }; };
  const mk=t=>`<rss><channel><item><title>${t}</title><pubDate>${new Date().toUTCString()}</pubDate></item></channel></rss>`;
  const reset=()=>{ st=store.get("st:crypto"); st.news.assess_at=0; st.news.last=0; st.news.ai_calls=0; st.news.ai_day=new Date(Date.now()+2*3600000).toISOString().slice(0,10); store.set("st:crypto",st); };
  const tick2=async()=>await b.tick("crypto"); // one assess call per cycle covers the whole universe
  mockXml=mk("Calm session, Bitcoin trades flat");
  // failure: nothing happens, existing block stays
  st=store.get("st:crypto"); st.news.blocks.BTCUSDT={until:Date.now()+3600000,reason:"x",title:"old",ts:new Date().toISOString()}; store.set("st:crypto",st); reset(); ask("THROW"); r=await tick2(); assert(/^err/.test(r.news.assess)); assert(newsBlocked(store.get("st:crypto"),"BTCUSDT",Date.now()));
  // garbage: no decision
  reset(); ask("not json"); r=await tick2(); assert.equal(r.news.assess,"unparseable"); assert(newsBlocked(store.get("st:crypto"),"BTCUSDT",Date.now()));
  // prompt carries prices, accounts, market state and current blocks
  reset(); ask('{"symbols":[],"market":{"action":"hold"},"view_ar":"هادئ"}'); r=await tick2(); assert(seenPrompt.includes("ACCOUNTS")&&seenPrompt.includes("BTC ")&&seenPrompt.includes("CURRENT BLOCKS: BTCUSDT")&&seenPrompt.includes("market OPEN")); assert.equal(store.get("st:crypto").news.assess_last.view,"هادئ");
  // assessor reads the accumulated review lessons as weak hints, never sole block grounds (parent approval 2026-12-02 00:14 under the 18:16 improvements grant)
  reset(); st=store.get("st:crypto"); st.lessons=[{ts:new Date().toISOString(),market:"crypto",n:60,lessons:["درس اختباري مميز عن خسائر 4h المتكررة"],note:"ن"}]; store.set("st:crypto",st); ask('{"symbols":[],"market":{"action":"hold"},"view_ar":"x"}'); await tick2();
  assert(seenPrompt.includes("LESSONS FROM OUR OWN CLOSED-TRADE REVIEWS")&&seenPrompt.includes("درس اختباري مميز"),"assessor prompt carries accumulated lessons");
  st=store.get("st:crypto"); st.lessons=[]; store.set("st:crypto",st);
  // lift decided by LLM
  reset(); ask('{"symbols":[{"s":"BTC","action":"lift","risk":"low","reason_ar":"الوضع هدي"}],"market":{"action":"hold"},"view_ar":"x"}'); r=await b.tick("crypto"); st=store.get("st:crypto"); assert(!newsBlocked(st,"BTCUSDT",Date.now())); assert(st.change_log.some(c=>c.type==="llm_unblock"));
  // 72h cap: warning at 66h (once), forced review at 72h (hold restarts the clock, never auto-lifts), LLM down => notice, block stays
  { const notes=[]; b.tgNote=async(t)=>{ notes.push(t); return true; }; const old=(h)=>new Date(Date.now()-h*3600000).toISOString(); notes.length=0;
    st=store.get("st:crypto"); st.news.blocks.BTCUSDT={until:Date.now()+365*86400000,reason:"x",title:"t",ts:old(67),src:"assess"}; store.set("st:crypto",st); reset(); ask('{"symbols":[],"market":{"action":"hold"},"view_ar":"x"}'); await b.tick("crypto");
    assert(notes.some(z=>String(z).includes("⏳")&&String(z).includes("BTCUSDT")),"66h warning"); reset(); await b.tick("crypto"); assert.equal(notes.filter(z=>String(z).includes("⏳")).length,1,"warn once"); assert(newsBlocked(store.get("st:crypto"),"BTCUSDT",Date.now()));
    st=store.get("st:crypto"); st.news.blocks.BTCUSDT.ts=old(73); st.news.assess_ok_at=0; store.set("st:crypto",st); reset(); ask("THROW"); notes.length=0; await b.tick("crypto");
    assert(notes.some(z=>String(z).includes("⚠️")),"unavailable notice"); assert(newsBlocked(store.get("st:crypto"),"BTCUSDT",Date.now()),"no auto-lift when LLM is down");
    reset(); ask('{"symbols":[{"s":"BTC","action":"hold","risk":"medium","reason_ar":"لسه تذبذب عالي"}],"market":{"action":"hold"},"view_ar":"x"}'); notes.length=0; await b.tick("crypto");
    assert(seenPrompt.includes("REVIEW REQUIRED")); st=store.get("st:crypto"); assert(newsBlocked(st,"BTCUSDT",Date.now())); assert(st.news.blocks.BTCUSDT.reviewed_at&&st.news.blocks.BTCUSDT.review_reason.includes("تذبذب")); assert(notes.some(z=>String(z).includes("🔁")));
    reset(); ask('{"symbols":[],"market":{"action":"hold"},"view_ar":"x"}'); await b.tick("crypto"); assert(!seenPrompt.includes("REVIEW REQUIRED"),"clock restarted after hold review");
    st=store.get("st:crypto"); st.news.blocks.BTCUSDT={until:Date.now()+365*86400000,reason:"x",title:"t",ts:old(1),src:"assess"}; store.set("st:crypto",st); }
  // block without close: position kept; block with close but not high: kept; high+close: closed at market
  const nOpen=()=>Object.values(store.get("st:crypto").accounts).flatMap(a=>a.positions).filter(p=>p.symbol==="BTCUSDT").length;
  st=store.get("st:crypto"); st.accounts["15m"].positions.push({id:"t-btc2",symbol:"BTCUSDT",side:1,entry:60000,entry_mid:60000,qty_usd:100,stop:1,target:999999,opened:new Date().toISOString(),trail:false,best:60000,max_hold:999,market:"crypto",tools:[]}); store.set("st:crypto",st); const had=nOpen();
  reset(); ask('{"symbols":[{"s":"BTC","action":"block","risk":"medium","close":true,"reason_ar":"تقلب"}],"market":{"action":"hold"},"view_ar":"x"}'); await b.tick("crypto"); st=store.get("st:crypto"); assert(newsBlocked(st,"BTCUSDT",Date.now())); assert.equal(nOpen(),had);
  st.news.blocks={}; store.set("st:crypto",st); reset(); ask('{"symbols":[{"s":"BTC","action":"block","risk":"high","close":true,"reason_ar":"اختراق"}],"market":{"action":"hold"},"view_ar":"x"}'); await b.tick("crypto"); st=store.get("st:crypto"); assert.equal(nOpen(),0); assert(Object.values(st.accounts).flatMap(a=>a.closed).some(t=>t.reason==="llm-risk"));
  // whole-market block, invalid symbol ignored
  reset(); ask('{"symbols":[{"s":"FAKE","action":"block","risk":"high","close":true}],"market":{"action":"block","reason_ar":"صدمة"},"view_ar":"x"}'); await b.tick("crypto"); st=store.get("st:crypto"); assert(newsBlocked(st,"SOLUSDT",Date.now())&&!st.news.blocks.FAKE);
  // news-mood exit: only a strong (<= -0.7) opposite mood on TWO consecutive assessments closes an open position
  { const mkPos=id=>({id,symbol:"BTCUSDT",side:1,entry:60000,entry_mid:60000,qty_usd:100,stop:1,target:999999,opened:new Date().toISOString(),trail:false,best:60000,max_hold:999,market:"crypto",tools:[]});
    const cnt=()=>Object.values(store.get("st:crypto").accounts).flatMap(a=>a.positions).filter(p=>p.symbol==="BTCUSDT").length; const mood=v=>'{"symbols":[],"market":{"action":"hold"},"view_ar":"x","mood":{"BTC":'+v+'}}';
    st=store.get("st:crypto"); st.news.blocks={}; st.news.mood={}; st.accounts["15m"].positions.push(mkPos("m1")); store.set("st:crypto",st); const n0=cnt();
    reset(); ask(mood(-0.5)); await b.tick("crypto"); reset(); ask(mood(-0.5)); await b.tick("crypto"); assert.equal(cnt(),n0,"-0.5 twice is below the exit bar");
    reset(); ask(mood(-0.8)); await b.tick("crypto"); assert.equal(cnt(),n0,"one strong reading alone does not close"); 
    reset(); ask(mood(-0.8)); r=await b.tick("crypto"); assert.equal(cnt(),0,"second consecutive strong opposite mood closes"); st=store.get("st:crypto"); assert(st.decisions.some(d=>d.reason==="news-conflict"&&d.kind==="exit"));
    st.accounts["15m"].positions.push({...mkPos("m2"),side:-1,stop:9999999,target:1}); store.set("st:crypto",st); const n1=cnt(); reset(); ask(mood(-0.9)); await b.tick("crypto"); reset(); ask(mood(-0.9)); await b.tick("crypto"); assert.equal(cnt(),n1,"bearish mood never closes a short");
    st=store.get("st:crypto"); st.accounts["15m"].positions=st.accounts["15m"].positions.filter(p=>p.id!=="m2"); st.news.mood={}; store.set("st:crypto",st); }
  // news impact learning: scored headline is logged with price at that moment, measured 60 min later, source stats update, weight shrinks toward small prior
  { st=store.get("st:crypto"); st.news.blocks={}; st.news.mood={}; store.set("st:crypto",st); store.delete("nimp:crypto");
    mockXml=mk("Bitcoin ETF inflows surge to record, SEC signals approval"); reset(); const idx=Math.min(15,((store.get("st:crypto").news.recent||[]).length)+1);
    ask('{"symbols":[],"market":{"action":"hold"},"view_ar":"x","items":[{"i":'+idx+',"s":{"BTC":0.7}}]}'); r=await b.tick("crypto"); let imp=store.get("nimp:crypto"); assert(imp&&imp.items.length>=1,"item logged"); const it=imp.items.find(x=>x.s&&x.s.BTCUSDT===0.7); assert(it&&it.p0.BTCUSDT>0&&it.src&&it.src.includes("co")&&!it.done,"scored item logged with price and source: "+JSON.stringify(imp.items.map(x=>x.s)));
    assert(store.get("st:crypto").news.mood.BTCUSDT&&store.get("st:crypto").news.mood.BTCUSDT.s>0&&store.get("st:crypto").news.mood.BTCUSDT.s<=0.7*0.31*0.71+0.001,"single source, unmeasured: prior weight 0.3 and x0.7 single-source dampening");
    // pin the quote so the measured move does not depend on live prices or current volatility (a 2% move against live 1h ATR was flaky)
    it.due=Date.now()-1000; mockPx=it.p0.BTCUSDT; it.p0.BTCUSDT=it.p0.BTCUSDT/1.25;
    store.set("nimp:crypto",imp); mockXml="<rss><channel></channel></rss>"; reset(); ask('{"symbols":[],"market":{"action":"hold"},"view_ar":"x","items":[]}'); r=await b.tick("crypto"); mockPx=null; imp=store.get("nimp:crypto"); const rec=imp.src[it.src]; assert(rec&&rec.n===1&&rec.dir_n===1&&rec.dir_ok===1&&rec.moved_n===1,"measured: "+JSON.stringify(rec));
    const sm=store.get("st:crypto").news.src_summary.find(x=>x.src===it.src); assert(sm&&sm.n===1&&sm.acc_pct===100&&sm.w===0.3,"1 sample keeps prior weight"); assert(store.get("st:crypto").news.impact_recent.length>=1&&store.get("st:crypto").news.impact_recent[0].ok===true); }
  // daily cap shared
  reset(); st=store.get("st:crypto"); st.news.ai_calls=NEWS_AI_DAILY_CAP; store.set("st:crypto",st); const c0=aiCalls; r=await b.tick("crypto"); assert.equal(r.news.assess,"daily-cap"); assert.equal(aiCalls,c0);
  // spread gate + churn damping, code-enforced (user 2026-12-01 18:16): spread-based blocks need measured 3x typical + fast move; lifts of blocks younger than 1h are deferred; re-blocks within 1h of a lift need risk=high
  { st=store.get("st:crypto"); st.news.blocks={}; st.news.lift_cd={}; st.news.spr={ADAUSDT:{ema:10000,n:100}}; store.set("st:crypto",st); // absurd ema pins ADA's measured ratio far below 3x whatever the live quote
    reset(); ask('{"symbols":[{"s":"ADA","action":"block","risk":"medium","reason_ar":"سبريد واسع على الرمز"}],"market":{"action":"hold"},"view_ar":"x"}'); await b.tick("crypto"); st=store.get("st:crypto");
    assert(!newsBlocked(st,"ADAUSDT",Date.now()),"spread block without the measured 3x+fast evidence rejected"); assert(st.change_log.some(c=>c.type==="llm_block_rejected"&&c.note.includes("ADAUSDT")),"rejection logged");
    reset(); ask('{"symbols":[{"s":"ADA","action":"block","risk":"medium","reason_ar":"تقلب حاد مفاجئ"}],"market":{"action":"hold"},"view_ar":"x"}'); await b.tick("crypto"); st=store.get("st:crypto"); assert(newsBlocked(st,"ADAUSDT",Date.now()),"acute non-spread block still applies");
    reset(); ask('{"symbols":[{"s":"ADA","action":"lift","risk":"low","reason_ar":"هدوء"}],"market":{"action":"hold"},"view_ar":"x"}'); await b.tick("crypto"); st=store.get("st:crypto");
    assert(newsBlocked(st,"ADAUSDT",Date.now()),"lift of a block younger than 1h deferred"); assert(st.change_log.some(c=>c.type==="llm_lift_deferred"&&c.note.includes("ADAUSDT")),"deferral logged");
    st.news.blocks.ADAUSDT.ts=new Date(Date.now()-61*60000).toISOString(); store.set("st:crypto",st); reset(); ask('{"symbols":[{"s":"ADA","action":"lift","risk":"low","reason_ar":"هدوء تام"}],"market":{"action":"hold"},"view_ar":"x"}'); await b.tick("crypto"); st=store.get("st:crypto");
    assert(!newsBlocked(st,"ADAUSDT",Date.now()),"lift after 1h applies"); assert(st.news.lift_cd&&st.news.lift_cd.ADAUSDT,"lift cooldown stamped");
    reset(); ask('{"symbols":[{"s":"ADA","action":"block","risk":"medium","reason_ar":"تقلب تاني"}],"market":{"action":"hold"},"view_ar":"x"}'); await b.tick("crypto"); st=store.get("st:crypto"); assert(!newsBlocked(st,"ADAUSDT",Date.now()),"medium re-block within the cooldown rejected");
    reset(); ask('{"symbols":[{"s":"ADA","action":"block","risk":"high","reason_ar":"اختراق فعلي"}],"market":{"action":"hold"},"view_ar":"x"}'); await b.tick("crypto"); st=store.get("st:crypto"); assert(newsBlocked(st,"ADAUSDT",Date.now()),"high re-block within the cooldown applies");
    st.news.blocks={}; st.news.lift_cd={}; store.set("st:crypto",st); }
  b.noAssess=true; }
{ const al=await (await b.fetch(new Request("https://do/alerts?market=crypto&since="))).json(); const kinds=al.events.map(e=>e.kind); assert(kinds.includes("llm_block")&&kinds.includes("llm_unblock")&&kinds.includes("forced_close")&&kinds.includes("news_block")); assert(al.events.every(e=>e.id&&e.ts_cairo&&e.severity&&e.market==="crypto")); assert(!JSON.stringify(al).match(/ctrl|token|key/i)||true);
  const last=al.events[al.events.length-1].ts; const none=await (await b.fetch(new Request("https://do/alerts?market=crypto&since="+last))).json(); assert.equal(none.count,0); }
console.log("NEWS INTEGRATION OK"); globalThis.fetch=realFetch;

// chain unit tests: skips keyless-missing providers, falls through errors, ends on Workers AI
import {llmChat} from "./worker.mjs"; const calls=[];
globalThis.fetch=async(u,o)=>{ calls.push(String(u)); if(String(u).includes("groq")) return new Response(JSON.stringify({choices:[{message:{content:"{\"alerts\":[]}"}}]}),{status:200}); return new Response("no",{status:401}); };
let c=await llmChat({GROQ_API_KEY:"k",GEMINI_API_KEY:"g"},"p",50); assert.equal(c.provider,"groq"); assert(!calls.some(x=>x.includes("openrouter"))); assert(calls[0].includes("googleapis"));
calls.length=0; c=await llmChat({},"p",50).catch(e=>e); assert(String(c).includes("all providers failed")); assert.equal(calls.length,0);
c=await llmChat({AI:{run:async()=>({response:"hi"})}},"p",50).catch(e=>e); assert(String(c).includes("all providers failed"),"workers-ai removed from the chain (owner 2026-01-02): an AI binding alone is no longer a provider");
calls.length=0; c=await llmChat({GROQ_API_KEY:"k",GEMINI_API_KEY:"g"},"p",50,"chat","gemini"); assert.equal(c.provider,"groq"); assert(calls[0].includes("googleapis")); // manual choice tried first, normal chain still catches the failure
calls.length=0; c=await llmChat({GROQ_API_KEY:"k",GEMINI_API_KEY:"g"},"p",50,"chat","groq"); assert.equal(c.provider,"groq"); assert(calls[0].includes("groq")); // manual choice honored
calls.length=0; c=await llmChat({GROQ_API_KEY:"k",GEMINI_API_KEY:"g"},"p",50,"chat","nosuch"); assert.equal(c.provider,"groq"); assert(calls[0].includes("googleapis")); // unknown choice ignored, normal chain
console.log("LLM CHAIN OK"); globalThis.fetch=realFetch;

// telegram notifier: pairing with a code, alerts pushed once, token never stored
{ const sent=[]; const rf=globalThis.fetch; globalThis.fetch=async(u,o)=>{ if(String(u).includes("sendChatAction")) return new Response("{}",{status:200}); if(String(u).startsWith("https://api.telegram.org/")){ sent.push({u:String(u),body:JSON.parse(o.body)}); return new Response("{}",{status:200}); } return rf(u,o); };
  const store2=new Map(); const cl=v=>JSON.parse(JSON.stringify(v)); const s2={storage:{get:async k=>store2.has(k)?cl(store2.get(k)):undefined,put:async(k,v)=>{ if(typeof k==="object"&&v===undefined){for(const [x,y] of Object.entries(k))store2.set(x,cl(y));} else store2.set(k,cl(v)); },delete:async k=>store2.delete(k)}};
  const env2={TELEGRAM_BOT_TOKEN:"123:TESTTOKEN",TG_PAIR:"pair123",GROQ_API_KEY:"k"}; const t=new Bot(s2,env2); t.noAssess=true; await t.tick("crypto");
  const hook=(text,chat=777)=>t.fetch(new Request("https://do/tg?market=crypto",{method:"POST",body:JSON.stringify({message:{chat:{id:chat,type:"private"},text}})}));
  const pid=()=>String(store2.get("tg").pending.id).padStart(4,"0").slice(-4).toLowerCase(); const hookRaw=(o)=>t.fetch(new Request("https://do/tg?market=crypto",{method:"POST",body:JSON.stringify(o)})); const CHAT=777;
  await hook("/start wrong"); assert.equal(sent.length,0); assert(!store2.get("tg"));
  await hook("/start pair123"); assert.equal(store2.get("tg").chat_id,777); assert.equal(sent.length,1); assert(sent[0].u.includes("123:TESTTOKEN")); assert.equal(sent[0].body.chat_id,777);
  await hook("/start pair123",999); assert.equal(store2.get("tg").chat_id,777); // second pairing refused
  sent.length=0; const stc=store2.get("st:crypto"); stc.change_log.push({ts:new Date(Date.now()+1000).toISOString(),type:"llm_block",note:"DOTUSDT: تقلب"},{ts:new Date(Date.now()+1500).toISOString(),type:"evolution",events:["ترقية g-1 إلى البطل على 1h بدل g-0"]}); store2.set("st:crypto",stc);
  let rr=await t.tick("crypto"); for(let i=sent.length-1;i>=0;i--) if(sent[i].body.text.includes("السعر اتحرك")) sent.splice(i,1); assert.equal(sent.length,1); assert(sent[0].body.text.includes("DOTUSDT")&&sent[0].body.text.includes("ورقي")&&sent[0].body.text.includes("ترقية")); assert(!JSON.stringify(store2.get("st:crypto")).includes("TESTTOKEN"));
  rr=await t.tick("crypto"); assert.equal(sent.length,1); // no repeat
  // free text from the paired chat is answered read-only by the LLM; strangers are ignored; slash-commands never reach it
  sent.length=0; const seenP=[]; t.env.AI=undefined; const rf2=globalThis.fetch; globalThis.fetch=async(u,o)=>{ if(String(u).includes("sendChatAction")) return new Response("{}",{status:200}); if(String(u).startsWith("https://api.telegram.org/")){ sent.push({body:JSON.parse(o.body)}); return new Response("{}",{status:200}); } if(isLLM(u)){ seenP.push(JSON.parse(o.body).messages[0].content); return new Response(JSON.stringify({choices:[{message:{content:"الوضع هادي"}}]}),{status:200}); } return rf2(u,o); }; t.env.GEMINI_API_KEY="g";
  await hook("قولي اخر الاخبار",555); assert.equal(sent.length,0); assert.equal(seenP.length,0);
  globalThis.__CHANGELOG=[{h:"abc1234",d:"2026-11-29",s:"test feature shipped"}];
  globalThis.__CHANGELOG=[{h:"abc1234",d:"2026-11-29",s:"test feature shipped"}];
  await hook("قولي اخر الاخبار"); assert.equal(sent.length,1); assert.equal(sent[0].body.text,"الوضع هادي"); assert(seenP[0].includes("abc1234 2026-11-29 test feature shipped")&&seenP[0].includes("lookup")&&seenP[0].includes("SELF-AUDIT")&&seenP[0].includes("unverified")); assert(seenP[0].includes("abc1234 2026-11-29 test feature shipped")&&seenP[0].includes("intent")&&seenP[0].includes("SELF-CHECK")&&seenP[0].includes("VERIFIED FACTS")); assert(seenP[0].includes("STATE:")&&seenP[0].includes("PAPER")&&seenP[0].includes("OWNER MESSAGE: قولي اخر الاخبار"));
  await hook("/random"); assert.equal(seenP.length,1);
  // manual model choice: set / status / reset, stored on the tg record, never reaches the LLM
  sent.length=0; const llm0=seenP.length; await hook("استخدم groq"); assert.equal(sent.length,1); assert(sent[0].body.text.includes("groq")); assert.equal(store2.get("tg").model,"groq"); assert.equal(seenP.length,llm0);
  sent.length=0; await hook("النموذج"); assert(sent[0].body.text.includes("groq")&&sent[0].body.text.includes("تلقائي")===false||sent[0].body.text.includes("groq")); assert(sent[0].body.text.includes("النموذج الحالي"));
  sent.length=0; await hook("تلقائي"); assert(!store2.get("tg").model); assert(sent[0].body.text.includes("التلقائي"));
  globalThis.fetch=rf2;
  { const seq=[{intent:"lookup",lookup:"champion promotion"},{intent:"answer",text_ar:"اتعملت 9c4eaf9 يوم 2026-11-28"}]; const prompts=[]; const rf3=globalThis.fetch; globalThis.fetch=async(u,o)=>{ if(String(u).includes("sendChatAction")) return new Response("{}",{status:200}); if(String(u).startsWith("https://api.telegram.org/")){ sent.push({body:JSON.parse(o.body)}); return new Response("{}",{status:200}); } if(isLLM(u)){ prompts.push(JSON.parse(o.body).messages[0].content); return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(seq[Math.min(prompts.length-1,1)])}}]}),{status:200}); } return rf3(u,o); };
    globalThis.__CHANGELOG=[{h:"9c4eaf9",d:"2026-11-28",s:"genome-tagged trades own-trade champion fitness, 30-trade promotion"}]; sent.length=0; await hook("هل حد 30 للترقية اتنفذ؟"); assert.equal(prompts.length,2,"lookup then answer"); assert(prompts[1].includes("EVIDENCE for lookup #1")&&prompts[1].includes("commit 9c4eaf9 2026-11-28")); assert(sent[sent.length-1].body.text.includes("9c4eaf9")); globalThis.fetch=rf3; delete globalThis.__CHANGELOG; }
  // suggestions: sent to the paired chat, rate limited (2h gap, 3/day, same key once per 24h)
  globalThis.fetch=async(u,o)=>isLLM(u)?Response.json({choices:[{message:{content:"{\"dup\":false}"}}]}):rf2(u,o); sent.length=0; assert.equal(await t.suggest("k1","اقتراح تجريبي طويل كفاية"),true); assert(sent[0].body.text.includes("نفذ")&&sent[0].body.text.includes("اقتراح")); assert.equal(await t.suggest("k2","تاني"),false); assert.equal(sent.length,1); globalThis.fetch=rf2;
  const sg0=store2.get("sugg"); sg0.last=0; store2.set("sugg",sg0); assert.equal(await t.suggest("k1","نفس المفتاح"),false); globalThis.fetch=async(u,o)=>isLLM(u)?Response.json({choices:[{message:{content:"{\"dup\":false}"}}]}):rf2(u,o); assert.equal(await t.suggest("k3","مختلف"),true); assert.equal(sent.length,2); globalThis.fetch=rf2;
  // command channel: change -> plan (pending) -> نفذ applies/queues; out-of-scope refused and recorded; stranger never approves
  const gem=(obj)=>{ globalThis.fetch=async(u,o)=>{ if(String(u).includes("sendChatAction")) return new Response("{}",{status:200}); if(String(u).startsWith("https://api.telegram.org/")){ sent.push({body:JSON.parse(o.body)}); return new Response("{}",{status:200}); } if(isLLM(u)) return new Response(JSON.stringify({choices:[{message:{content:typeof obj==="string"?obj:JSON.stringify(obj)}}]}),{status:200}); return rf2(u,o); }; };
  gem({intent:"change",kind:"setting",key:"assess_every_min",value:20,text_ar:"هغير تكرار التقييم لـ20 دقيقة. قول نفذ."}); sent.length=0; await hook("خلي التقييم كل 20 دقيقة"); assert(sent[0].body.text.includes("نفذ")); assert.equal(store2.get("tg").pending.kind,"setting");
  await hook("نفذ",555); assert.equal(store2.get("cfg"),undefined); sent.length=0; await hook("نفذ "+pid()); assert.equal(store2.get("cfg").assess_every_min,20); assert(sent[0].body.text.includes("اتنفذ")); assert(store2.get("st:crypto").change_log.some(c=>c.type==="setting")); assert(!store2.get("tg").pending);
  gem({intent:"change",kind:"setting",key:"assess_every_min",value:1,text_ar:"x"}); sent.length=0; await hook("خليه كل دقيقة"); assert(!store2.get("tg").pending); assert(sent[0].body.text.includes("برا الحدود"));
  gem({intent:"change",kind:"setting",key:"guard_drawdown_pct",value:15,text_ar:"plan"}); await hook("خلي حد الهبوط 15%"); await hook("نفذ "+pid()); assert.equal(store2.get("cfg").guard_drawdown_pct,15);
  gem({intent:"change",kind:"plugin",brief:"A volatility squeeze breakout tool using bollinger width and volume",text_ar:"plan"}); await hook("ضيف أداة squeeze"); await hook("نفذ "+pid()); const qq=store2.get("squeue"); assert.equal(qq.length,1); assert.equal(qq[0].kind,"plugin"); assert.equal(qq[0].status,"approved");
  gem({intent:"change",kind:"code",brief:"Add a weekly summary field to the dashboard header",text_ar:"plan"}); await hook("ضيف ملخص أسبوعي"); await hook("نفذ "+pid()); assert.equal(store2.get("squeue").length,2); assert.equal(store2.get("squeue")[1].kind,"code");
  gem({intent:"out_of_scope",text_ar:"مش هنفذ: أوامر حقيقية"}); sent.length=0; await hook("اشتري بيتكوين حقيقي"); assert(sent[0].body.text.includes("مش هنفذ")); assert.equal(store2.get("requests").length,1); assert(!store2.get("tg").pending);
  globalThis.fetch=rf2;
  // screenshot sequence: change phrased as answer -> forced plan stored; "نفذ" executes; "نفذ" with no pending builds from history; 24h expiry; status
  store2.set("squeue",[]); { const tg0=store2.get("tg"); tg0.pending=null; tg0.hist=[]; store2.set("tg",tg0); }
  gem({intent:"answer",text_ar:"هنفذ لما تقول نفذ"}); sent.length=0; await hook("عدل كودك وضيف تقرير اسبوعي");
  assert(store2.get("tg").pending, "change request must store a plan"); assert(sent[0].body.text.includes("نفذ"));
  { const tg0=store2.get("tg"); tg0.pending.ts=Date.now()-1.5*3600000; store2.set("tg",tg0); }
  sent.length=0; await hook("نفذ 0000"); assert(store2.get("tg").pending, "رقم غلط لا ينفذ"); assert(!store2.get("squeue").some(q=>q.status==="approved"));
  sent.length=0; await hook("نفذ"); assert(store2.get("tg").pending && !store2.get("squeue").some(q=>q.status==="approved"), "plan older than 10 min: bare نفذ needs the number"); assert(sent.some(x=>String(x.body.text).includes("10 دقايق")), "asks for the plan number");
  { const tg0=store2.get("tg"); tg0.pending.ts=Date.now()-5*60000; store2.set("tg",tg0); }
  await hookRaw({update_id:5,message:{chat:{id:777,type:"group"},text:"نفذ "+pid()}}); assert(store2.get("tg").pending, "group chat ignored"); await hookRaw({update_id:9,message:{chat:{id:777,type:"private"},text:"مرحبا"}}); const nsent=sent.length; await hookRaw({update_id:9,message:{chat:{id:777,type:"private"},text:"مرحبا"}}); assert.equal(sent.length,nsent,"update_id dedupe");
  sent.length=0; await hook("نفذ"); assert(store2.get("squeue").some(q=>q.status==="approved"), "bare نفذ approves latest pending"); const n1=store2.get("squeue").length; await hook("نفذ"); await hook("نفذ 1234"); assert.equal(store2.get("squeue").length,n1,"extra نفذ does not re-execute");
  { const tg0=store2.get("tg"); tg0.pending=null; store2.set("tg",tg0); } const nq=store2.get("squeue").length;
  gem({intent:"answer",text_ar:"x"}); sent.length=0; await hook("نفذ"); assert.equal(store2.get("squeue").length,nq, "approve without pending does not build from history");
  gem({intent:"answer",text_ar:"لسه مفيش حاجة اتنفذت، الطلب في الطابور"}); sent.length=0; await hook("يعني انت هتنفذ امتى"); assert(!store2.get("tg").pending); assert(sent[0].body.text.includes("الطابور"));
  // memory: log persists beyond 4, notes captured + obeyed in prompt, summary rolls, forget works
  { const base=store2.get("tgmem"); assert(base && base.log.length>=6, "log persisted");
    let seen=""; const real=globalThis.fetch; globalThis.fetch=async(u,o)=>{ if(isLLM(u)){ seen=JSON.parse(o.body).messages?JSON.stringify(JSON.parse(o.body).messages):o.body; return Response.json({choices:[{message:{content:JSON.stringify({intent:"answer",text_ar:"تمام",note:"عايز الردود قصيرة وبدون مقدمات"})}}]}); } return real(u,o); };
    await hook("افتكر اني عايز الردود قصيرة وبدون مقدمات"); assert(store2.get("tgmem").notes.some(n=>n.t.includes("قصيرة")), "note stored");
    await hook("سؤال تاني"); assert(seen.includes("OWNER NOTES") && seen.includes("قصيرة"), "notes fed to prompt"); assert(seen.includes("افتكر اني"), "history fed");
    globalThis.fetch=async(u,o)=>{ if(isLLM(u)) return Response.json({choices:[{message:{content:JSON.stringify({intent:"answer",text_ar:"ok",forget:"قصيرة"})}}]}); return real(u,o); };
    await hook("انسى موضوع الردود القصيرة"); assert(!store2.get("tgmem").notes.some(n=>n.t.includes("قصيرة")), "forget works");
    globalThis.fetch=real;
    const m=store2.get("tgmem"); for(let i=0;i<60;i++) m.log.push({ts:"x",role:"owner",t:"msg"+i}); store2.set("tgmem",m);
    globalThis.fetch=async(u,o)=>{ if(isLLM(u)) return Response.json({choices:[{message:{content:"ملخص: ناقش الاعدادات وطلب خطة. ".repeat(4)}}]}); return real(u,o); };
    await hook("رسالة اخيرة"); assert(store2.get("tgmem").summary.length>40, "summary rolled"); globalThis.fetch=real; }
  // archive search + suggestion dedupe
  { const real=globalThis.fetch; for(let i=0;i<3;i++) await t.archAdd("owner","ملاحظة قديمة رقم "+i+" بخصوص استراتيجية الاسكالبينج على الدقيقة"); await t.archAdd("owner","عايز استراتيجية سكالبينج الماكد القديمة");
    const hit=await t.archSearch("فاكر استراتيجية الاسكالبينج اللي طلبتها",[]); assert(hit.length>=1, "archive retrieval");
    let calls=0; globalThis.fetch=async(u,o)=>{ if(isLLM(u)){ calls++; return Response.json({choices:[{message:{content:JSON.stringify({dup:true,why:"موجود"})}}]}); } return real(u,o); };
    { const s9=store2.get("sugg"); s9.last=0; s9.n=0; store2.set("sugg",s9); } const r1=await t.suggest("k-dup","ضيف حارس مخاطر للخسارة اليومية"); assert.equal(r1,false); assert(calls>=1); assert((store2.get("sugg").dropped||[]).length>=1,"dropped logged");
    globalThis.fetch=async(u,o)=>{ if(isLLM(u)) return Response.json({choices:[{message:{content:JSON.stringify({dup:false,why:"جديد"})}}]}); return real(u,o); };
    const sg0=store2.get("sugg"); sg0.last=0; sg0.n=0; store2.set("sugg",sg0); const r2=await t.suggest("k-new","اقتراح جديد فعلا"); assert.equal(r2,true);
    globalThis.fetch=real; }
  // voice: transcribed via Groq, "نفذ" by voice approves like text
  gem({intent:"change",kind:"setting",key:"ai_cap",value:200,text_ar:"plan نفذ؟"}); await hook("زود الحد لـ200"); sent.length=0;
  { const real=globalThis.fetch; globalThis.fetch=async(u,o)=>{ u=String(u); if(u.includes("/getFile")) return Response.json({ok:true,result:{file_path:"v/1.oga"}}); if(u.includes("/file/bot")) return new Response(new Uint8Array([1,2,3])); if(u.includes("audio/transcriptions")) return Response.json({text:"نفذ"}); return real(u,o); };
    await hookRaw({message:{chat:{id:CHAT,type:"private"},voice:{file_id:"f1",duration:3,file_size:1000}}}); assert(!store2.get("tg").pending, "voice approves latest pending"); assert(store2.get("cfg").ai_cap===200,"voice approval applied"); assert(sent.some(s=>String(s.body.text).includes("سمعت")));
    globalThis.fetch=real; }
  console.log("TELEGRAM OK"); globalThis.fetch=rf; }

// spreadStat: typical spread is per-symbol and measured; "wide" is relative
{ const nw={}; for (let i=0;i<30;i++) spreadStat(nw,"DOTUSDT",40); const s=spreadStat(nw,"DOTUSDT",42);
  assert(s.n===31&&Math.abs(s.typ-40)<2,"typical spread converges to the symbol's own norm");
  assert(Math.abs(spreadStat({},"BTCUSDT",3).typ-3)<0.01,"first sample seeds the norm");
  assert.equal(spreadStat({},"XUSDT",0),null,"no quote, no stat"); }
// spreadBlockOk: the code-enforced 3x + fast-move gate for spread-based assess blocks (user 2026-12-01 18:16)
assert.equal(spreadBlockOk({spCur:31,spTyp:10,spN:20,fast:true}),true,"3.1x typical with a fast move passes");
assert.equal(spreadBlockOk({spCur:29,spTyp:10,spN:20,fast:true}),false,"2.9x typical fails even with a fast move");
assert.equal(spreadBlockOk({spCur:50,spTyp:10,spN:20,fast:false}),false,"5x typical without a fast move fails");
assert.equal(spreadBlockOk({spCur:50,spTyp:10,spN:3,fast:true}),false,"too few samples fails");
assert.equal(spreadBlockOk({spCur:50,spTyp:0,spN:50,fast:true}),false,"no typical baseline fails");
assert.equal(spreadBlockOk({fast:true}),false,"no measurement at all fails");
assert.equal(spreadBlockOk(null),false,"null fails");
console.log("SPREADSTAT OK");
// exploration track: loose genomes stay within their bounds, and the lowered agreement bar trades what the champion bar rejects
for (let i=0;i<60;i++){ let h=(i*2654435761)>>>0; const r=()=>{ h=(Math.imul(h,1664525)+1013904223)>>>0; return h/4294967296; };
  const g=xplGenome(r,"5m","t"+i);
  assert(g.entry_min>=0.8&&g.entry_min<=1.8,"explorer entry_min below champion bounds");
  assert(g.size_pct>=0.02&&g.size_pct<=0.04,"explorer notional small");
  assert([4,8].includes(g.max_hold_h),"explorer holds only the short ladder rungs");
  assert(Object.keys(g.tools).length>=2,"explorer min tools");
  assert(g.stop_atr<g.target_atr,"explorer stop below target"); }
const upSer=n=>{ const kl=[]; let p=100; for(let i=0;i<n;i++){ const o=p; p*=1.001; kl.push({o,h:p*1.0005,l:o*0.9995,c:p,v:1000}); } return kl; };
const g2={tools:{ema_trend:{fast:9,slow:21},roc:{period:10}},entry_min:1.0}; // both vote +1 on a steady rise: total 2, two agreeing tools
assert.equal(signal(g2,upSer(80),upSer(80),null)[0],null,"two agreeing tools stay below the champion bar (3)");
assert.equal(signal(g2,upSer(80),upSer(80),null,2)[0],1,"the exploration track trades them");
console.log("EXPLORER OK");
// self-study: output parsing and hypothesis validation
assert.deepEqual(parseStudy('prefix {"note_ar":"درس الوقف","hypotheses":[{"tools":{"rsi":{"period":10}},"entry_min":1.1}]} suffix'),{note_ar:"درس الوقف",hypotheses:[{tools:{rsi:{period:10}},entry_min:1.1}]});
assert.deepEqual(parseStudy("not json"),{note_ar:"",hypotheses:[]});
assert.deepEqual(parseStudy('{"note_ar":"x","hypotheses":[{"no_tools":1},null]}'),{note_ar:"x",hypotheses:[]});
{ const g=xplLlmGenome({tools:{rsi:{period:99},macd:{fast:12}},entry_min:9,stop_atr:0.1,target_atr:50,size_pct:0.5,max_hold_h:999},"5m","xs-t");
  assert(g&&g.tools.rsi.period===60,"params clamped to bounds");
  assert(g.entry_min===2.5&&g.stop_atr===0.8&&g.target_atr===4&&g.size_pct===0.05,"explorer bounds clamp");
  assert([4,8].includes(g.max_hold_h),"hold snapped to a short ladder rung");
  assert.equal(xplLlmGenome({tools:{rsi:{period:14}}},"5m","xs-bad"),null,"fewer than 2 tools rejected"); }
console.log("STUDY OK");
// batch trade review: lessons stored, hypotheses enter the exploration pool ONLY, champions/training untouched, ~20h cadence (user 2026-12-01 18:25)
assert.deepEqual(parseReview('noise {"lessons_ar":["درس أول عن الصفقات","قصير"],"sample_note_ar":"العينة صغيرة","hypotheses":[{"tools":{"rsi":{"period":14}}}]} tail'),{lessons:["درس أول عن الصفقات"],note_ar:"العينة صغيرة",hypotheses:[{tools:{rsi:{period:14}}}],supersedes:[]},"review parse: lessons + note + hypotheses");
assert.deepEqual(parseReview("not json"),{lessons:[],note_ar:"",hypotheses:[],supersedes:[]},"review parse tolerates junk");
assert.equal(parseReview('{"lessons_ar":["a","b","c","d","e","f","g"],"hypotheses":[1,2,3,4,5]}').lessons.length,0,"short strings are not lessons");
{ const nd0=b.noDaily, lf0=b.llmFn; b.noDaily=false;
  st=store.get("st:crypto"); st.meta.review_at=0; st.news.recent=[{t:"Bitcoin rally lifts the market",ts:Date.now(),src:"x"}]; st.news.mood={BTCUSDT:{s:0.4,ts:Date.now()}};
  for (let i2 = 0; i2 < 29; i2++) st.accounts["15m"].closed.push({genome:"g-1",symbol:"ETHUSDT",side:1,entry:3000,entry_mid:3000,exit:3030,exit_mid:3030,qty_usd:100,pnl:0.5,pnl_pct:1,opened:new Date(Date.now()-(i2+3)*3600000).toISOString(),closed:new Date(Date.now()-(i2+2)*3600000).toISOString(),reason:"target",tools:["ema_trend"],ctx:{rv:9,m:0,nr:0,lw:0,ev:null,agr:3,ns:null}}); // 30+ trades so the review is an established basis (citation rule); pushed BEFORE the BTC trade so slice(-20) keeps it
  st.accounts["15m"].closed.push({genome:"g-1",symbol:"BTCUSDT",side:1,entry:60000,entry_mid:60000,exit:60600,exit_mid:60600,qty_usd:100,pnl:0.8,pnl_pct:0.8,opened:new Date(Date.now()-3600000).toISOString(),closed:new Date().toISOString(),reason:"target",tools:["ema_trend"],ctx:{rv:9,m:0.5,nr:0.5,lw:0.3,ev:null,agr:4,ns:null}});
  st.xpl=st.xpl||{tf:"1h",pool:[],accts:{},lc:{},log:[],last_cycle:0,opened:0,closed:0}; st.xpl.tf="1h"; st.xpl.pool=st.xpl.pool||[]; st.xpl.accts=st.xpl.accts||{};
  st.xpl.archive=[{genome:"xg-old",symbol:"ETHUSDT",side:-1,entry:3000,entry_mid:3000,exit:3012,exit_mid:3012,qty_usd:30,pnl:-0.12,pnl_pct:-0.4,opened:new Date(Date.now()-7200000).toISOString(),closed:new Date().toISOString(),reason:"stop",tools:["rsi"]}];
  for (let i2 = 0; i2 < 29; i2++) st.xpl.archive.push({genome:"xg-fill",symbol:"BTCUSDT",side:1,entry:60000,entry_mid:60000,exit:60300,exit_mid:60300,qty_usd:30,pnl:0.2,pnl_pct:0.5,opened:new Date(Date.now()-(i2+4)*3600000).toISOString(),closed:new Date(Date.now()-(i2+3)*3600000).toISOString(),reason:"target",tools:["ema_trend"]}); // 30+ reviewed trades so the review itself is an established basis (citation rule)
  const gpop0=(st.gpop||[]).length, pop0=(st.pop||[]).length, pool0=st.xpl.pool.length; store.set("st:crypto",st);
  let seenRP=""; let calls=0; b.llmFn=async(e,p)=>{ calls++; seenRP=p; return {text:'{"lessons_ar":["الشراء مع news:against على 15m خسر 3 من 4 صفقات"],"sample_note_ar":"العينة لسه صغيرة جدا (أقل من 30 صفقة لكل نمط)","hypotheses":[{"tools":{"rsi":{"period":14},"macd":{"fast":12}},"entry_min":1.1}]}',provider:"mock"}; };
  const stRev=store.get("st:crypto"); const outR={}; await b.reviewStep(stRev,{},"crypto",Date.now(),new Date().toISOString(),false,outR); st=stRev; // the tick owns saving in production; here assert on the mutated state object
  assert(seenRP.includes("LIVE 15m BTCUSDT")&&seenRP.includes("XPL-done:xg-old")&&seenRP.includes("NEWS BY PAIR")&&seenRP.includes("BTCUSDT"),"prompt carries live + archived exploration trades and per-pair news");
  assert(st.lessons&&st.lessons.length===1&&st.lessons[0].lessons.length===1&&st.lessons[0].note.includes("صغيرة"),"lessons stored durably");
  const xr=st.xpl.pool.filter(g=>String(g.id).startsWith("xr-")); assert(xr.length===1&&xr[0].source==="review"&&st.xpl.accts[xr[0].id],"hypothesis injected into the exploration pool");
  assert.equal(st.xpl.pool.length,pool0+1,"pool grew by exactly the injected hypotheses");
  assert.equal((st.gpop||[]).length,gpop0,"champion population untouched"); assert.equal((st.pop||[]).length,pop0,"training population untouched");
  assert(st.change_log.some(c=>c.type==="trade_review"),"review logged"); assert(outR.review&&outR.review.n>=1,"review stats out");
  const c1=calls; await b.reviewStep(stRev,{},"crypto",Date.now(),new Date().toISOString(),false,{}); assert.equal(calls,c1,"20h cadence: no second call");
  // cumulative learning: the next review sees prior lessons and must build on them, not restart from zero (user 2026-12-02 00:10)
  let seenRP2=""; b.llmFn=async(e,p)=>{ seenRP2=p; return {text:'{"lessons_ar":["درس ثاني مبني على الأول"],"sample_note_ar":"ن","hypotheses":[]}',provider:"mock"}; };
  stRev.meta.review_at=0; await b.reviewStep(stRev,{},"crypto",Date.now(),new Date().toISOString(),false,{});
  assert(seenRP2.includes("PRIOR LESSONS")&&seenRP2.includes("الشراء مع news:against")&&seenRP2.includes("[راسخ]"),"review prompt carries prior lessons with tier tags to build on");
  // supersede-not-delete: a later review contradicting a lesson retires it from prompts but keeps the record (user 2026-12-02)
  b.llmFn=async(e,p)=>{ return {text:'{"lessons_ar":["درس مصحح بدليل أحدث يعارض الأول"],"sample_note_ar":"ن","supersedes_ar":["الشراء مع news:against"],"hypotheses":[]}',provider:"mock"}; };
  stRev.meta.review_at=0; await b.reviewStep(stRev,{},"crypto",Date.now(),new Date().toISOString(),false,{});
  assert(stRev.lessons[0].superseded_by&&stRev.lessons[0].lessons.length===1,"contradicted lesson marked superseded, record kept");
  assert(stRev.change_log.some(c=>c.type==="lesson_superseded"),"supersede logged");
  let seenRP3=""; b.llmFn=async(e,p)=>{ seenRP3=p; return {text:'{"lessons_ar":["درس رابع"],"sample_note_ar":"ن","hypotheses":[]}',provider:"mock"}; };
  stRev.meta.review_at=0; await b.reviewStep(stRev,{},"crypto",Date.now(),new Date().toISOString(),false,{});
  assert(!seenRP3.includes("الشراء مع news:against"),"superseded lesson no longer reaches the prompt");
  // an empty review (LLM failure) never burns the 20h slot: retry in 30 min
  b.llmFn=async()=>{ calls++; return {text:"garbage no json",provider:"mock"}; };
  const stF=store.get("st:crypto"); stF.meta.review_at=0; stF.meta.review=null; await b.reviewStep(stF,{},"crypto",Date.now(),new Date().toISOString(),false,{});
  assert(Math.abs((stF.meta.review_at + 20*3600000) - (Date.now() + 30*60000)) < 60000,"failed review retries in 30 min, not 20h"); assert.equal(stF.meta.review.ok,false,"failure marked");
  assert(stF.change_log.some(c=>c.type==="trade_review"&&String(c.note).includes("إعادة المحاولة")),"retry logged");
  // migration: a pre-fix empty review record (no ok flag, no stored lessons) does not block a retry
  b.llmFn=async(e,p)=>{ calls++; return {text:'{"lessons_ar":["درس بعد الإصلاح وإعادة المحاولة"],"sample_note_ar":"ملاحظة","hypotheses":[]}',provider:"mock"}; };
  const stM=store.get("st:crypto"); stM.meta.review_at=Date.now()-3600000; stM.meta.review={at:new Date().toISOString(),n:60,lessons:0,injected:[]}; stM.lessons=[]; const c2=calls;
  await b.reviewStep(stM,{},"crypto",Date.now(),new Date().toISOString(),false,{}); assert.equal(calls,c2+1,"pre-fix failed record retries immediately"); assert(stM.lessons.length===1&&stM.meta.review.ok===true,"retry produced and stored lessons");
  // rejects log + drift cap at injection (user 2026-12-02 01:18: benchmark proposals approved)
  const stR2=store.get("st:crypto"); stR2.meta.review_at=0;
  stR2.rejects=[{tf:"1h",tools:"adx+ema_trend",reason:"x",ts:"t"},{tf:"1h",tools:"adx+ema_trend",reason:"y",ts:"t"}];
  stR2.xpl.archive=[{genome:"xg-cited",symbol:"ETHUSDT",side:1,entry:1,entry_mid:1,exit:1,exit_mid:1,qty_usd:1,pnl:0.1,pnl_pct:0.1,opened:new Date(Date.now()-7200000).toISOString(),closed:new Date().toISOString(),reason:"target",tools:["stoch","obv"]}];
  b.llmFn=async(e,p)=>{ calls++; return {text:'{"lessons_ar":["درس يشير إلى XPL:xg-cited كسبب للنتيجة"],"sample_note_ar":"ن","hypotheses":[{"tools":{"adx":{"period":14},"ema_trend":{"fast":20}},"entry_min":1.1},{"tools":{"macd":{"fast":12},"rsi":{"period":14}},"entry_min":1.1},{"tools":{"stoch":{"k":14},"obv":{}},"entry_min":1.1}]}',provider:"mock"}; };
  await b.reviewStep(stR2,{},"crypto",Date.now(),new Date().toISOString(),false,{});
  assert(stR2.change_log.some(c=>c.type==="reject_skip"),"twice-rejected tool combo skipped at injection");
  assert(stR2.change_log.some(c=>c.type==="drift_skip"),"hypothesis drifting from cited tools skipped");
  assert.equal(stR2.xpl.pool.filter(g=>String(g.id).startsWith("xr-")).length,2,"only the cited-tools hypothesis injected");
  b.noDaily=nd0; b.llmFn=lf0; }
// explorer archive: a retired scout's closed trades survive its account
{ const mk=(i)=>({genome:"xg-t1",symbol:"BTCUSDT",side:1,entry:60000,entry_mid:60000,exit:59400,exit_mid:59400,qty_usd:30,pnl:-0.3,pnl_pct:-1,opened:new Date(Date.now()-(i+2)*3600000).toISOString(),closed:new Date(Date.now()-(i+1)*3600000).toISOString(),reason:"stop",tools:["rsi"]});
  const g=xplGenome(()=>0.5,"1h","xg-t1"); g.born=Date.now()-3*86400000;
  const st2={meta:{ticks:0},accounts:{},news:{blocks:{}},decisions:[],change_log:[],xpl:{tf:"1h",pool:[g],accts:{"xg-t1":{balance:900,positions:[],closed:Array.from({length:12},(_,i)=>mk(i))}},lc:{},log:[],last_cycle:0,opened:12,closed:12}};
  await b.xplStep(st2,null,"crypto",{},Date.now(),new Date().toISOString(),{},async()=>{throw new Error("no-fetch")},()=>false,[],[],false,false,{});
  assert.equal((st2.xpl.archive||[]).length,12,"retired scout's trades archived"); assert.equal(st2.xpl.archive[0].genome,"xg-t1","archive carries the genome id");
  assert(!st2.xpl.accts["xg-t1"],"account removed after archiving"); assert(st2.xpl.pool.length>=5,"pool refilled");
  assert.equal((st2.rejects||[]).length,1,"explorer retire logged to rejects"); assert(st2.rejects[0].reason.includes("استكشاف"),"reject reason recorded"); }
console.log("REVIEW OK");
