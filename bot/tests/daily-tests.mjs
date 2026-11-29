import {Bot} from "./worker.mjs"; import assert from "assert";
const clone=v=>JSON.parse(JSON.stringify(v)); const store=new Map();
const s={storage:{get:async k=>store.has(k)?clone(store.get(k)):undefined,put:async(k,v)=>{ if(typeof k==="object"&&v===undefined){for(const [x,y] of Object.entries(k))store.set(x,clone(y));} else store.set(k,clone(v)); },delete:async k=>store.delete(k),list:async()=>new Map()}};
const SYMS=["BTCUSDT","ETHUSDT","BNBUSDT","SOLUSDT","XRPUSDT","DOGEUSDT","ADAUSDT","AVAXUSDT","LINKUSDT","TRXUSDT","DOTUSDT","LTCUSDT","NEARUSDT","UNIUSDT","ATOMUSDT","SUIUSDT"]; let NOW=Date.parse("2026-11-29T06:30:00Z");
const mk=(step,n)=>{ const e=Math.floor(NOW/step)*step; const a=[]; let p=100; for(let i=n-1;i>=0;i--){ p*=1+Math.sin(i/7)*0.004; const t=e-i*step; a.push([t,p,p*1.003,p*0.997,p*1.001,10,t+step-1]); } return a; };
const RF=globalThis.fetch; let llm=0, mode="ok"; const RD=Date.now; Date.now=()=>NOW;
globalThis.fetch=async(u,o)=>{ u=String(u); if(u.includes("raw.githubusercontent")) return RF(u,o); if(u.includes("chat/completions")){ llm++; if(mode==="fail") return new Response("x",{status:500}); const body=JSON.parse(o.body); const p=body.messages[0].content; if(!p.includes("research brain")) return new Response(JSON.stringify({choices:[{message:{content:"{\"alerts\":[],\"view\":\"v\",\"decisions\":[]}"}}]})); return new Response(JSON.stringify({choices:[{message:{content:"{\"note_ar\":\"ملاحظة\",\"opinion_plan_ar\":\"رأيي\",\"inject_genomes\":[{\"tools\":{\"rsi\":{\"period\":14}},\"tf\":\"15m\",\"entry_min\":3,\"stop_atr\":2,\"target_atr\":3,\"size_pct\":0.1}]}"}}]})); } if(u.includes("bookTicker")) return new Response(JSON.stringify(SYMS.map(x=>({symbol:x,bidPrice:"100",askPrice:"100.05"})))); if(u.includes("klines")){ const iv=(u.match(/interval=(\w+)/)||[])[1]; const stp={ "5m":300000,"15m":900000,"1h":3600000,"1d":86400000}[iv]; return new Response(JSON.stringify(mk(stp,iv==="1h"&&u.includes("limit=800")?800:200))); } return new Response("no",{status:500}); };
const b=new Bot(s,{GROQ_API_KEY:"k"}); await b.tick("crypto");
NOW=Date.parse("2026-11-29T06:50:00Z"); await b.tick("crypto"); assert.equal(store.get("daily:crypto"),undefined,"before 09:00 Cairo nothing");
NOW=Date.parse("2026-11-29T07:01:00Z"); let r=await b.tick("crypto"); let d=store.get("daily:crypto"); assert(d&&d.llm_ok&&d.note==="ملاحظة"&&d.genomes.length===1&&d.day==="2026-11-29","daily written",JSON.stringify(r.daily));
const c=llm; NOW+=60000; await b.tick("crypto"); const dailyCalls=()=>0; assert(store.get("daily:crypto").ts===d.ts,"once per day");
// next day with failing LLM -> retries then deterministic fallback
mode="fail"; NOW=Date.parse("2026-11-30T07:01:00Z"); for(let i=0;i<6;i++){ await b.tick("crypto"); NOW+=60000; }
d=store.get("daily:crypto"); assert.equal(d.day,"2026-11-30"); assert.equal(d.llm_ok,false); assert(/آلية/.test(d.note));
// public route
const rr=await b.fetch(new Request("https://do/daily?market=crypto")); assert.equal((await rr.json()).day,"2026-11-30");
console.log("DAILY TESTS OK"); globalThis.fetch=RF; Date.now=RD;
