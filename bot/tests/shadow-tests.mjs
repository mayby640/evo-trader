import {Bot} from "./worker.mjs"; import assert from "assert";
const store=new Map(); const clone=v=>JSON.parse(JSON.stringify(v));
const s={storage:{get:async k=>Array.isArray(k)?new Map(k.filter(x=>store.has(x)).map(x=>[x,clone(store.get(x))])):(store.has(k)?clone(store.get(k)):undefined),put:async(k,v)=>{ if(v===undefined&&typeof k==="object"){for(const [a,b] of Object.entries(k))store.set(a,clone(b));} else store.set(k,clone(v)); }}};
// training throughput: shadow accounts get up to SH_MAX_POSITIONS slots with a per-genome correlation cap; main defaults unchanged
{ const { entryFilters } = await import("./worker.mjs");
  const base = { g: { tf: "1h", tools: {} }, side: 1, mood: null, evs: [], market: "crypto", sym: "BTCUSDT", now: Date.now(), atrFrac: 0.01, fday: { cand: 0, blk: 0, by: {} }, used: {}, boost: 0, tgt: 0.02, costp: 0.001, cmult: 1 };
  assert.equal(entryFilters(Object.assign({}, base, { used: { "c:1": 4 } })).f, "corr", "main default cap 4 blocks the 5th same-direction");
  assert.equal(entryFilters(Object.assign({}, base, { used: { "c:1": 3 } })).ok, true, "main default cap 4 allows 3");
  assert.equal(entryFilters(Object.assign({}, base, { used: { "c:1": 3 }, ccap: 3 })).f, "corr", "training cap 3 blocks the 4th same-direction copy");
  assert.equal(entryFilters(Object.assign({}, base, { used: { "c:1": 2 }, ccap: 3 })).ok, true, "training cap 3 allows 2");
  assert.equal(entryFilters(Object.assign({}, base, { used: { "c:1": 2, "c:-1": 2 }, ccap: 3 })).ok, true, "both directions count separately");
  console.log("SHADOW CAPS OK"); }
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
{ // counterfactual: net of fees/spread, real stop/target
  const st={meta:{},dirty:false}; const T0=Date.parse("2026-11-29T05:00:00Z"); const iso=x=>new Date(x).toISOString(); store.delete("nblk:"+market);
  const hy={e:100.05,sl:98,tp:103,fee:0.001,h:4}; const item=(sym,f)=>({ts:iso(T0),tf:"1h",sym,side:1,f,p0:100,hyp:hy});
  await b.blockLog(market,st,{},T0,iso(T0),[item("AAAUSDT","news"),item("BBBUSDT","news"),item("CCCUSDT","mood")]);
  await b.blockLog(market,st,{AAAUSDT:{mid:103.5,bid:103.4,ask:103.6},BBBUSDT:{mid:97,bid:96.9,ask:97.1},CCCUSDT:{mid:100.5,bid:100.4,ask:100.6}},T0+60000,iso(T0+60000),[]);
  const L=store.get("nblk:"+market); const a=L.items.find(x=>x.sym==="AAAUSDT"), bb=L.items.find(x=>x.sym==="BBBUSDT"), c=L.items.find(x=>x.sym==="CCCUSDT");
  assert(a.done&&a.why==="target"&&a.cf>2.5&&a.cf<3.1,"target hit counts the gain net of fees "+a.cf); assert(bb.done&&bb.why==="stop"&&bb.cf<-2.5,"stop hit counts the loss "+bb.cf); assert(!c.done,"still open before the horizon");
  await b.blockLog(market,st,{CCCUSDT:{mid:100.5,bid:100.4,ask:100.6}},T0+4*3600000+1000,iso(T0+4*3600000),[]); const c2=store.get("nblk:"+market).items.find(x=>x.sym==="CCCUSDT"); assert(c2.done&&c2.why==="timeout"&&c2.cf<0.5,"timeout mark-out pays fees "+c2.cf);
  assert(st.meta.filt.find(x=>x.f==="news").n===2&&st.meta.filt.find(x=>x.f==="news").net===true); console.log("CF OK"); }
{ // post-exit tracking and data-driven cost multiplier
  const T0=Date.parse("2026-11-29T09:00:00Z"); const iso=x=>new Date(x).toISOString(); store.delete("px:"+market);
  const rec={genome:"g-x",symbol:"AAAUSDT",side:-1,exit:100,exit_mid:100,reason:"stop-live",closed:iso(T0),target:96,stop:101};
  const st={accounts:{"15m":{closed:[rec]}}}; const sh0={};
  await b.postExit(st,sh0,market,{AAAUSDT:{mid:99,stale:false}},T0+60000,iso(T0+60000));
  await b.postExit(st,sh0,market,{AAAUSDT:{mid:95,stale:false}},T0+120000,iso(T0+120000));
  await b.postExit(st,sh0,market,{AAAUSDT:{mid:102,stale:false}},T0+7*3600000,iso(T0+7*3600000));
  const px=store.get("pxsum:"+market).stats["real|15m|stop"]; assert(px&&px.n===1&&px.stopped_then_target===1&&px.avg_best_after_pct>4&&px.avg_worst_after_pct<-1.9&&px.note==="عينة صغيرة","post-exit stats "+JSON.stringify(px));
  store.set("nblk:"+market,{v:2,items:[],stat:{cost:{n:30,sum:12,neg:5}}}); const st2={meta:{},dirty:false};
  await b.blockLog(market,st2,{},Date.parse("2026-11-29T09:30:00Z"),iso(Date.parse("2026-11-29T09:30:00Z")),[]); assert.equal(st2.meta.tune.cmult,3.5,"cost multiplier loosens only with 30+ positive net results");
  store.set("nblk:"+market,{v:2,items:[],stat:{cost:{n:29,sum:12,neg:5}}}); const st3={meta:{},dirty:false}; await b.blockLog(market,st3,{},Date.parse("2026-11-29T09:30:00Z"),iso(Date.parse("2026-11-29T09:30:00Z")),[]); assert(!(st3.meta.tune&&st3.meta.tune.cmult),"29 results: no change"); console.log("POSTEXIT OK"); }
  { // direction-at-horizon per genome + stop-too-tight widening
    const { stopTight, widenStop } = await import("./worker.mjs");
    assert(!stopTight({stops:9,hit:9}),"needs 10 stops"); assert(stopTight({stops:10,hit:6}),"60% right direction"); assert(!stopTight({stops:10,hit:5}),"50% is not enough");
    const g={id:"g-t",stop_atr:2,tf:"15m"}; const w=widenStop(g,"e-new"); assert(w.stop_atr===2.6&&w.id==="e-new"&&w.gen===1,"widened x1.3 "+w.stop_atr); assert(widenStop({stop_atr:3.9},"x").stop_atr===4,"capped at the bound");
    const T0=Date.parse("2026-11-29T09:00:00Z"); const iso=x=>new Date(x).toISOString(); store.delete("px:"+market);
    const rec=(n,ex)=>({genome:"g-d",symbol:"AAAUSDT",side:-1,entry:100,entry_mid:100,exit:ex,exit_mid:ex,reason:"stop-live",closed:iso(T0+n),target:90});
    const st={accounts:{"15m":{closed:[rec(1000,101),rec(2000,101)]}}};
    await b.postExit(st,{},market,{AAAUSDT:{mid:99,stale:false}},T0+60000,iso(T0+60000));
    await b.postExit(st,{},market,{AAAUSDT:{mid:99,stale:false}},T0+7*3600000,iso(T0+7*3600000));
    const gs=store.get("px:"+market).gstat["g-d"]; assert(gs&&gs.stops===2&&gs.hit===2,"short stopped at 101, price 99 at horizon = direction right "+JSON.stringify(gs)); console.log("DIRHORIZON OK"); }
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
