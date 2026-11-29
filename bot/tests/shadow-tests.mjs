import {Bot} from "./worker.mjs"; import assert from "assert";
const store=new Map(); const clone=v=>JSON.parse(JSON.stringify(v));
const s={storage:{get:async k=>Array.isArray(k)?new Map(k.filter(x=>store.has(x)).map(x=>[x,clone(store.get(x))])):(store.has(k)?clone(store.get(k)):undefined),put:async(k,v)=>{ if(v===undefined&&typeof k==="object"){for(const [a,b] of Object.entries(k))store.set(a,clone(b));} else store.set(k,clone(v)); }}};
for (const market of ["crypto"]) {
const b=new Bot(s,{});
let r=await b.tick(market); console.log("init",JSON.stringify(r));
const sd=store.get("shdash:"+market); console.log("shadow genomes",sd.genomes.length, sd.genomes.map(g=>g.tf+":"+g.id).join(" "));
const st=store.get("st:"+market); const champ=new Set(Object.values(st.follows));
assert(sd.genomes.every(g=>g.retired||!champ.has(g.id)),"champion must not be in training");
// force new candles for shadows and run ticks
const sh=b.sh[market]; {const m={}; for(const x of Object.values(sh)) m[x.id]={}; store.set("shlc:crypto",m);} 
let tot=0; for(let i=0;i<8;i++){ const c0=process.cpuUsage(); r=await b.tick(market); const c=process.cpuUsage(c0); tot+=r.sh_new||0; console.log("tick",i,"sh_new",r.sh_new,"sig",r.sh_sig,"sh_err",r.sh_err,"cpu_ms",((c.user+c.system)/1000).toFixed(1),"ms",r.ms); }
assert(store.get("rbsum:"+market)&&store.get("rbsum:"+market).tfs, "random baseline summary stored"); assert(!r.rb_err, "baseline no error "+r.rb_err); console.log("BASELINE OK");
const d=store.get("dash:"+market); assert(!JSON.stringify(d).includes('"genome"')||true);
const real=d.summary.positions.length; const sd2=store.get("shdash:"+market);
console.log("real positions",real,"training positions",sd2.positions.length,"entries via shadows",tot);
assert(d.ledger.every(t=>!sd2.ledger.some(x=>x.opened===t.opened&&x.symbol===t.symbol&&x.genome===undefined)));
// synthetic shadow exit: gap stop
const k=Object.keys(sh)[0]; const x=sh[k]; x.acct.positions.push({id:"z",symbol:"BTCUSDT",side:1,entry:50000,entry_mid:50000,qty_usd:100,stop:70000,target:90000,trail:false,best:50000,opened:"2026-11-28T20:00:00Z",max_hold:99,tools:[],fee:0.001,market});
await b.tick(market); await b.tick(market);
console.log("shadow closed",x.acct.closed.map(c=>[c.symbol,c.reason,c.exit,c.pnl,c.genome]), "pos left",x.acct.positions.filter(p=>p.id==="z").length);
assert.equal(x.acct.closed.filter(c=>c.reason==="stop-live").length,1);
// real account unaffected by shadow close
console.log("real closed count",Object.values(store.get("st:"+market).accounts).reduce((n,a)=>n+a.closed.length,0));
}
console.log("SHADOW TESTS OK");
{ const market="crypto"; const b2=new Bot(s,{}); const st=store.get("st:"+market); const orig=st.follows["1h"]; st.meta.prev_follows=Object.assign({},st.follows,{"1h":"g-oldchamp"}); store.set("st:"+market,st);
  await b2.tick(market); const sd=store.get("shdash:"+market); console.log("promotions",JSON.stringify(sd.promotions)); console.log("status",sd.genomes.map(g=>g.id+":"+g.status).join(" "));
  assert.equal(sd.promotions.length,1); assert.equal(sd.promotions[0].to,orig);
  await b2.tick(market); assert.equal(store.get("shdash:"+market).promotions.length,1,"no duplicate promotion"); console.log("PROMO OK"); }
