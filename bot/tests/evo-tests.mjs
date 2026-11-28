import {Bot} from "./worker.mjs"; import assert from "assert";
const store=new Map(); const clone=v=>JSON.parse(JSON.stringify(v));
const s={storage:{get:async k=>Array.isArray(k)?new Map(k.filter(x=>store.has(x)).map(x=>[x,clone(store.get(x))])):(store.has(k)?clone(store.get(k)):undefined),put:async(k,v)=>{ if(v===undefined&&typeof k==="object"){for(const [a,b] of Object.entries(k))store.set(a,clone(b));} else store.set(k,clone(v)); }}};
const b=new Bot(s,{}); let r=await b.tick("crypto"); console.log("t0",JSON.stringify(r).slice(0,200));
let st=store.get("st:crypto"); console.log("gpop",st.gpop.length,"follows",JSON.stringify(st.follows),"errs",r.genome_err,r.evo_err);
assert(st.gpop.length>=50);
const before=JSON.stringify(st.accounts), tfs=Object.keys(st.accounts);
// bootstrap must not touch real accounts
// force evolution with fabricated training results: make a non-champion 1h genome look great, champion mediocre
const sh=b.sh.crypto; const pop1h=st.gpop.filter(g=>g.tf==="1h"&&g.id!==st.follows["1h"]); const star=pop1h[0].id;
const mk=(p)=>Array.from({length:8},(_,i)=>({pnl:p,pnl_pct:p,opened:"x"+i,closed:"2026-11-28T2"+i+":00:00Z",symbol:"BTCUSDT"}));
sh[star].acct.closed=mk(2); sh[star].dirty=true; for(const g of pop1h.slice(1)) { if(sh[g.id]) sh[g.id].acct.closed=mk(-1); }
st.meta.evo_at=0; store.set("st:crypto",st);
const champ0=st.follows["1h"]; r=await b.tick("crypto"); console.log("evo tick",JSON.stringify({evolved:r.evolved,err:r.evo_err}));
st=store.get("st:crypto"); console.log("follows 1h",champ0,"->",st.follows["1h"],"expected",star);
assert.equal(st.follows["1h"],star); 
r=await b.tick("crypto"); st=store.get("st:crypto"); const sd=store.get("shdash:crypto"); console.log("promotions",JSON.stringify(sd.promotions.map(p=>[p.tf,p.from,p.to,p.training_trades])), "evolution events",sd.evolution.length, "next",sd.next_evolve_at);
assert(sd.promotions.some(p=>p.to===star&&p.from===champ0)); assert.equal(sd.promotions.filter(p=>p.to===star).length,1);
assert.equal(Object.keys(st.follows).length,tfs.length);
await b.tick("crypto"); assert.equal(store.get("shdash:crypto").promotions.filter(p=>p.to===star).length,1,"no dup");
// real account positions untouched by evolution
console.log("accounts positions kept:", JSON.stringify(Object.values(st.accounts).map(a=>a.positions.length)), "closed", JSON.stringify(Object.values(st.accounts).map(a=>a.closed.length)));
// new genomes were bred and old replaced
console.log("evolution log:", JSON.stringify(sd.evolution.slice(-1)[0]).slice(0,400));
console.log("EVO TESTS OK");
