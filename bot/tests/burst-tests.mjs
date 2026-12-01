// simulated bar-close burst: all 5 timeframes x 22 symbols = 110 entry tasks at 00:00 UTC. usage: node burst-sim.mjs
import {Bot} from "./worker.mjs"; const clone=v=>JSON.parse(JSON.stringify(v));
const store=new Map(); const s={storage:{get:async k=>store.has(k)?clone(store.get(k)):undefined,put:async(k,v)=>{ if(typeof k==="object"&&v===undefined){for(const [x,y] of Object.entries(k))store.set(x,clone(y));} else store.set(k,clone(v)); },delete:async k=>store.delete(k),list:async()=>new Map()}};
let NOW=Date.parse("2026-11-29T23:58:30Z"); const RD=Date.now; Date.now=()=>NOW; let nf=0;
const mk=(step,n)=>{ const e=Math.floor(NOW/step)*step; const a=[]; let p=100; for(let i=n-1;i>=0;i--){ p*=1+Math.sin(i/7)*0.004; const t=e-i*step; a.push([t,p,p*1.003,p*0.997,p*1.001,10,t+step-1]); } return a; };
const SYMS=["BTCUSDT","ETHUSDT","BNBUSDT","SOLUSDT","XRPUSDT","DOGEUSDT","ADAUSDT","AVAXUSDT","LINKUSDT","TRXUSDT","DOTUSDT","LTCUSDT","NEARUSDT","UNIUSDT","ATOMUSDT","SUIUSDT","ETCUSDT","HBARUSDT","FILUSDT","INJUSDT","OPUSDT","APTUSDT"];
const RF=globalThis.fetch; globalThis.fetch=async(u,o)=>{ if(String(u).includes("raw.githubusercontent")) return RF(u,o); nf++; u=String(u); if(u.includes("bookTicker")) return new Response(JSON.stringify(SYMS.map(s=>({symbol:s,bidPrice:"100",askPrice:"100.05"}))));
 if(u.includes("klines")){ const iv=(u.match(/interval=(\w+)/)||[])[1]; const st={ "5m":300000,"15m":900000,"1h":3600000,"1d":86400000}[iv]; return new Response(JSON.stringify(mk(st,iv==="1h"&&u.includes("limit=800")?800:200))); }
 return new Response("no",{status:500}); };
const b=new Bot(s,{}); b.noAssess=true;
await b.tick("crypto");
const res=[]; NOW=Date.parse("2026-11-30T00:00:20Z");
for(let i=0;i<12;i++){ nf=0; const r=await b.tick("crypto"); const lc=store.get("st:crypto").meta.last_candle; const cur={}; let done=0,tot=0;
  for(const tf of ["5m","15m","1h","4h","1d"]){ const c=Math.floor(NOW/({ "5m":300000,"15m":900000,"1h":3600000,"4h":14400000,"1d":86400000}[tf]))*({ "5m":300000,"15m":900000,"1h":3600000,"4h":14400000,"1d":86400000}[tf]); let d=0; for(const y of SYMS){ tot++; if(lc[tf+":"+y]===c){d++;done++;} } cur[tf]=d; }
  res.push({min:i,subreq:nf,tasks:r.tasks,starved:r.starved||0,done:done+"/"+tot,per_tf:cur}); NOW+=60000; if(done===tot) break; }
for(const x of res) console.log(JSON.stringify(x));
const last=res[res.length-1]; console.log("COMPLETE_IN_MIN", last.done.split("/")[0]===last.done.split("/")[1]?res.length:"not within 12", "MAX_SUBREQ_PER_TICK", Math.max(...res.map(x=>x.subreq)));
import assert from "assert"; assert(last.done.split("/")[0]===last.done.split("/")[1] && res.length<=4,"burst completes within 4 ticks"); assert(res.length>=2 && res[1].per_tf["5m"]===SYMS.length,"all 5m read within 2 ticks (inside the 3-minute staleness window): the 37-fetch tick budget no longer fits 22 symbols x (5m+filter) in one tick"); assert(Math.max(...res.map(x=>x.subreq))<=45,"subrequests stay under free limit"); console.log("BURST OK");
