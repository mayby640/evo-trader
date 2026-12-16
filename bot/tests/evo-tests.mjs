import {Bot,rankCands,tagLegacy,ownTrades,holdH,holdCandles,ctrlOk,beatsRandom,MAX_REPLACE_PER_TF,NEWS_BLOCK_MS} from "./worker.mjs"; import assert from "assert";
const store=new Map(); const clone=v=>JSON.parse(JSON.stringify(v)); store.set("btgate",{at:Date.now(),gate:{market:"crypto",genomes:{}}}); // offline: no live backtest-gate verdicts in tests
const s={storage:{get:async k=>Array.isArray(k)?new Map(k.filter(x=>store.has(x)).map(x=>[x,clone(store.get(x))])):(store.has(k)?clone(store.get(k)):undefined),put:async(k,v)=>{ if(v===undefined&&typeof k==="object"){for(const [a,b] of Object.entries(k))store.set(a,clone(b));} else store.set(k,clone(v)); }}};
const b=new Bot(s,{}); let r=await b.tick("crypto"); console.log("t0",JSON.stringify(r).slice(0,200));
let st=store.get("st:crypto"); console.log("gpop",st.gpop.length,"follows",JSON.stringify(st.follows),"errs",r.genome_err,r.evo_err);
assert(st.gpop.length>=50);
const before=JSON.stringify(st.accounts), tfs=Object.keys(st.accounts);
// bootstrap must not touch real accounts
// force evolution with fabricated training results: make a non-champion 1h genome look great, champion mediocre
const sh=b.sh.crypto; const pop1h=st.gpop.filter(g=>g.tf==="1h"&&g.id!==st.follows["1h"]); const star=pop1h[0].id;
const mk=(p)=>Array.from({length:32},(_,i)=>({pnl:p,pnl_pct:p,opened:"x"+i,closed:"2026-11-28T2"+i+":00:00Z",symbol:"BTCUSDT"}));
sh[star].acct.closed=mk(2); sh[star].dirty=true; for(const g of pop1h.slice(1)) { if(sh[g.id]) sh[g.id].acct.closed=mk(-1); }
st.meta.evo_at=0; store.set("st:crypto",st);
const champ0=st.follows["1h"]; r=await b.tick("crypto"); console.log("evo tick (no gate verdict, no random baseline)",JSON.stringify({evolved:r.evolved,err:r.evo_err}));
st=store.get("st:crypto"); assert.equal(st.follows["1h"],champ0,"owner rule 2026-12-05: no backtest pass and no random baseline = no promotion");
assert((st.meta.rejects||[]).some(x=>x.tf==="1h"&&x.id===star),"the blocked challenger is recorded with a reason: "+JSON.stringify((st.meta.rejects||[]).slice(-2)));
// now hand it exactly what the rule requires: an explicit pass verdict and a random baseline of >=30 trades
store.set("btgate",{at:Date.now(),gate:{market:"crypto",genomes:{[star]:{verdict:"pass",holdout_n:120}}}}); store.set("rbsum:crypto",{ts:new Date().toISOString(),tfs:{"1h":{random_trades:40,random_mean_pct:-1}}}); b.randBaseline=async()=>{}; // keep the seeded baseline: the live baseline writer would overwrite it inside the tick
st=store.get("st:crypto"); st.meta.evo_at=0; store.set("st:crypto",st);
r=await b.tick("crypto"); st=store.get("st:crypto"); console.log("follows 1h",champ0,"->",st.follows["1h"],"expected",star);
assert.equal(st.follows["1h"],star);
r=await b.tick("crypto"); st=store.get("st:crypto"); const sd=store.get("shdash:crypto"); console.log("promotions",JSON.stringify(sd.promotions.map(p=>[p.tf,p.from,p.to,p.training_trades])), "evolution events",sd.evolution.length, "next",sd.next_evolve_at);
assert(sd.promotions.some(p=>p.to===star&&p.from===champ0)); assert.equal(sd.promotions.filter(p=>p.to===star).length,1);
assert.equal(Object.keys(st.follows).length,tfs.length);
await b.tick("crypto"); assert.equal(store.get("shdash:crypto").promotions.filter(p=>p.to===star).length,1,"no dup");
// real account positions untouched by evolution
console.log("accounts positions kept:", JSON.stringify(Object.values(st.accounts).map(a=>a.positions.length)), "closed", JSON.stringify(Object.values(st.accounts).map(a=>a.closed.length)));
// new genomes were bred and old replaced
console.log("evolution log:", JSON.stringify(sd.evolution.slice(-1)[0]).slice(0,400));
// dev-window retire: a genome that cannot reach 30 trades even historically is culled early; no gate record = not judged
{ const st5=store.get("st:crypto"); const sh5=b.sh.crypto; const tf="4h"; const champ5=st5.follows[tf];
  const cand=st5.gpop.filter(g=>g.tf===tf&&g.id!==champ5); const dead=cand[0].id, fresh=cand[1].id, rare2=cand[2].id;
  for (const g of cand) { g.born=Date.now(); if(sh5[g.id]){ sh5[g.id].acct.closed=[]; sh5[g.id].dirty=true; } }
  const dd=st5.gpop.find(g=>g.id===dead); dd.born=Date.now()-20*86400000; const rr=st5.gpop.find(g=>g.id===rare2); rr.born=Date.now()-20*86400000;
  const bg=store.get("btgate"); bg.gate.genomes={}; bg.gate.genomes[dead]={verdict:"unknown",tf,dev:{n:0,mean:null},holdout_n:0,p:null}; bg.gate.genomes[rare2]={verdict:"unknown",tf,dev:{n:3,mean:0},holdout_n:4,p:null}; store.set("btgate",bg);
  st5.meta.evo_at=0; store.set("st:crypto",st5); await b.tick("crypto");
  const st6=store.get("st:crypto"); assert(!st6.gpop.some(g=>g.id===dead),"total silence + 14d: culled"); assert(st6.gpop.some(g=>g.id===rare2),"rare-signal genome (7 historical trades) is never culled"); assert(st6.gpop.some(g=>g.id===fresh),"no gate record: not judged, keeps its trial"); assert(st6.follows[tf]===champ5,"champion untouched");
  console.log("HISTDEAD OK"); }
console.log("EVO TESTS OK");

// --- hardening: ranking, tagging, 30-trade promotion with no-degradation check
assert.deepEqual(rankCands([{sym:"A",score:0.5},{sym:"B",score:-2},{sym:"C",score:1}]).map(c=>c.sym),["B","C","A"],"ranked by |score|, not list order");
{ const st2={accounts:{"1h":{closed:[{closed:"2026-11-28T01:00:00Z",pnl:1,pnl_pct:1},{closed:"2026-11-28T09:00:00Z",pnl:1,pnl_pct:1},{closed:"2026-11-28T12:00:00Z",pnl:1,pnl_pct:1,genome:"g-tagged"}]}},follows:{"1h":"g-now"},promotions:[{tf:"1h",ts:"2026-11-28T05:00:00Z",from:"g-old",to:"g-mid"},{tf:"1h",ts:"2026-11-28T10:00:00Z",from:"g-mid",to:"g-now"}]};
  assert.equal(tagLegacy(st2),2); const c=st2.accounts["1h"].closed; assert.equal(c[0].genome,"g-old"); assert.equal(c[1].genome,"g-mid"); assert.equal(c[2].genome,"g-tagged");
  const own=ownTrades(st2,{}, "1h","g-now",true); assert.equal(own.length,0,"champion fitness only from its own trades (not predecessors')"); }
const bb=b; { const st3=store.get("st:crypto"); const sh3=bb.sh.crypto; const tf="4h"; const champ=st3.follows[tf]; const cand=st3.gpop.filter(g=>g.tf===tf&&g.id!==champ).map(g=>g.id);
  store.set("btgate",{at:Date.now(),gate:{market:"crypto",genomes:{[cand[0]]:{verdict:"pass",holdout_n:200}}}}); store.set("rbsum:crypto",{ts:new Date().toISOString(),tfs:{"4h":{random_trades:40,random_mean_pct:-1}}}); // owner rule 2026-12-05: promotion needs an explicit pass verdict and a >=30-trade random baseline
  const mkT=(n,p,lastNeg)=>Array.from({length:n},(_,i)=>({pnl:p,pnl_pct:(lastNeg&&i>=n-10)?-0.1:p,opened:"y"+i,closed:"2026-11-28T10:"+String(i).padStart(2,"0")+":00Z",symbol:"BTCUSDT"}));
  const run=async(n,lastNeg)=>{ const st4=store.get("st:crypto"); st4.follows[tf]=champ; st4.accounts[tf].closed=[]; for(const id of cand) if(sh3[id]){ sh3[id].acct.closed=mkT(1,-1,false); sh3[id].dirty=true; } sh3[cand[0]].acct.closed=mkT(n,2,lastNeg); sh3[cand[0]].dirty=true; st4.meta.evo_at=0; store.set("st:crypto",st4); await bb.tick("crypto"); return store.get("st:crypto").follows[tf]; };
  assert.equal(await run(29,false),champ,"29 trades: no promotion"); assert.equal(await run(30,true),champ,"30 trades but recent degradation: no promotion"); assert.equal(await run(30,false),cand[0],"30 clean trades: promoted"); }
console.log("HARDENING OK");
// --- lifecycle: trial period for 0-trade seed genomes, at most 1 replacement per timeframe per evolution
{ const tf="1d"; const evo=async()=>{ const x=store.get("st:crypto"); x.meta.evo_at=0; store.set("st:crypto",x); await b.tick("crypto"); return store.get("st:crypto"); };
  const ids=x=>x.gpop.filter(g=>g.tf===tf).map(g=>g.id).sort().join();
  let x=store.get("st:crypto"); for(const g of x.gpop.filter(g=>g.tf===tf)){ g.gen=0; g.born=Date.now(); } for(const id of Object.keys(b.sh.crypto)) if(b.sh.crypto[id].acct&&b.sh.crypto[id].acct.closed) { /* keep existing training trades out of the way */ }
  const champ=x.follows[tf]; const sh=b.sh.crypto; for(const g of x.gpop.filter(g=>g.tf===tf&&g.id!==champ)){ if(sh[g.id]){ sh[g.id].acct.closed=[]; sh[g.id].dirty=true; } } store.set("st:crypto",x);
  const before=ids(x); x=await evo(); assert.equal(ids(x),before,"inside the trial: 0-trade seed genomes are kept");
  for(const g of x.gpop.filter(g=>g.tf===tf)) g.born=Date.now()-61*86400000; store.set("st:crypto",x); const n0=x.gpop.filter(g=>g.tf===tf).map(g=>g.id); x=await evo(); const gone=n0.filter(id=>!x.gpop.some(g=>g.id===id)); assert.equal(gone.length,MAX_REPLACE_PER_TF,"after the trial: replacements per timeframe per evolution = MAX_REPLACE_PER_TF (got "+gone.length+")"); }
console.log("LIFECYCLE TRIAL OK");


// --- max hold in hours per timeframe; /queue key check
assert.equal(holdH({tf:"5m",max_hold:96}),8); assert.equal(holdH({tf:"1h",max_hold:96}),96); assert.equal(holdH({tf:"1d",max_hold:96}),720,"legacy 1d (96 candles=2304h) clamps to the 1d max"); assert.equal(holdH({tf:"15m",max_hold_h:24,max_hold:999}),24); assert.equal(holdH({tf:"4h"}),144);
assert.equal(holdCandles(48,"1h"),48); assert.equal(holdCandles(8,"5m"),96); assert.equal(holdCandles(720,"1d"),30);
{ const st5=store.get("st:crypto"); const ok=Object.values(st5.genomes||{}).every(g=>!g.max_hold_h||[4,8,16,32,12,24,48,96,72,144,240,384,168,336,504,720,192].includes(g.max_hold_h)); assert(ok,"genome hours come from the per-timeframe lists");
  const gp=st5.gpop.filter(g=>g.max_hold_h); assert(gp.length>0, "new genomes carry max_hold_h"); }
assert(ctrlOk({headers:new Headers({"x-ctrl-key":"k".repeat(32)})},{CTRL_KEY:"k".repeat(32)})); assert(!ctrlOk({headers:new Headers()},{CTRL_KEY:"k".repeat(32)})); assert(!ctrlOk({headers:new Headers({"x-ctrl-key":"x"})},{CTRL_KEY:"k".repeat(32)})); assert(!ctrlOk({headers:new Headers({"x-ctrl-key":""})},{}));
console.log("HOLD+QUEUE OK");
{ const tr=n=>Array.from({length:n},()=>({pnl_pct:0.2})); const neg=Array.from({length:10},()=>({pnl_pct:-0.3}));
  assert(!beatsRandom(tr(10),undefined),"no baseline data -> blocks promotion"); assert(!beatsRandom(tr(10),{random_trades:5,random_mean_pct:5}),"a baseline under 30 trades blocks promotion");
  assert(beatsRandom(tr(10),{random_trades:30,random_mean_pct:0.1}),"better than random"); assert(!beatsRandom(neg,{random_trades:30,random_mean_pct:-0.1}),"worse than random"); console.log("LIFECYCLE OK"); }

// --- fallback champion: idle tf gets the best-qualified genome; losers keep it idle; grace protects fresh champions
{ const stf=()=>store.get("st:crypto"); const shf=b.sh.crypto;
  { const all={}; for(const g of store.get("st:crypto").gpop) all[g.id]={verdict:"pass",holdout_n:100}; store.set("btgate",{at:Date.now(),gate:{market:"crypto",genomes:all}}); } // fallback is a trader role too: it needs a pass verdict under the 2026-12-05 rule
  const mkW=(n,p)=>Array.from({length:n},(_,i)=>({pnl:p,pnl_pct:p,opened:"z"+i,closed:"2026-11-29T10:"+String(i).padStart(2,"0")+":00Z",symbol:"BTCUSDT"}));
  const force=async()=>{ const x=stf(); x.meta.fb_scan=0; store.set("st:crypto",x); await b.tick("crypto"); return stf(); };
  // 1) idle tf + one qualified genome -> fallback engages, marked as fallback not promotion
  { const x=stf(); delete x.follows["4h"]; x.accounts["4h"].closed=[]; x.meta.champ_since={}; store.set("st:crypto",x);
    const c4=x.gpop.filter(g=>g.tf==="4h"); for(const g of c4) if(shf[g.id]){ shf[g.id].acct.closed=mkW(1,-1); shf[g.id].dirty=true; }
    const star4=c4[0].id; shf[star4].acct.closed=mkW(5,2); shf[star4].dirty=true;
    const y=await force();
    assert.equal(y.follows["4h"],star4,"idle 4h: best-qualified genome follows");
    assert.equal(y.meta.fallback["4h"].id,star4,"marked as fallback");
    assert(!y.meta.fallback["4h"].promoted,"fallback is not a promotion"); }
  // 2) the working fallback is left alone on later scans
  { const y=await force(); assert.equal(y.follows["4h"],stf().meta.fallback["4h"].id,"fallback stable"); }
  // 3) only losers available -> tf stays idle
  { const x=stf(); delete x.follows["15m"]; x.accounts["15m"].closed=[]; x.meta.champ_since={}; store.set("st:crypto",x);
    for(const g of x.gpop.filter(g=>g.tf==="15m")) if(shf[g.id]){ shf[g.id].acct.closed=mkW(6,-2); shf[g.id].dirty=true; }
    const y=await force(); assert(!y.follows["15m"],"no qualified genome: stays idle, honestly"); assert(!y.meta.fallback["15m"],"no fallback marker"); }
  // 4) inert champion inside the grace window is kept; after grace it is replaced by a qualified genome
  { const x=stf(); x.follows["5m"]="g-inert-test"; x.accounts["5m"].closed=[]; x.accounts["5m"].positions=[]; x.meta.champ_since={"5m":new Date().toISOString()}; store.set("st:crypto",x);
    for(const g of x.gpop.filter(g=>g.tf==="5m")) if(shf[g.id]){ shf[g.id].acct.closed=mkW(1,-1); shf[g.id].dirty=true; }
    const star5=x.gpop.filter(g=>g.tf==="5m")[0].id; shf[star5].acct.closed=mkW(5,3); shf[star5].dirty=true;
    let y=await force(); assert.equal(y.follows["5m"],"g-inert-test","grace: fresh inert champion kept");
    const z=stf(); z.meta.champ_since["5m"]="2026-11-25T00:00:00Z"; store.set("st:crypto",z); y=await force();
    assert.equal(y.follows["5m"],star5,"after grace: inert champion replaced by qualified genome");
    assert.equal(y.meta.fallback["5m"].replaced,"g-inert-test","fallback records what it replaced"); }
  console.log("FALLBACK OK"); }

// --- bulk dev-window prune: losers and no-evidence genomes retired in one pass; winners, live-active, unjudged and champions kept
{ const stp=()=>store.get("st:crypto"); const shp=b.sh.crypto;
  const x=stp(); const tf="1d"; const pool=x.gpop.filter(g=>g.tf===tf).slice(0,5); assert(pool.length>=5,"need 5 1d genomes for the prune test");
  const [champG, loser, winner, idleFew, liveSome]=pool.map(g=>g.id);
  const rare=(x.gpop.filter(g=>g.tf===tf)[5]||{}).id;
  x.follows[tf]=champG; store.set("st:crypto",x);
  const bg=store.get("btgate"); bg.gate.market="crypto"; bg.gate.genomes=bg.gate.genomes||{};
  bg.gate.genomes[champG]={verdict:"fail",tf,dev:{n:50,mean:-1.2},holdout_n:40,p:0.9};   // champion: even a proven loser is NOT pruned (demote/fallback owns champions)
  bg.gate.genomes[loser]={verdict:"fail",tf,dev:{n:40,mean:-0.5},holdout_n:30,p:0.8};     // dev loser but ACTIVE historically -> KEPT (inactivity-only pruning since 2026-12-01: dev performance kills regime-shift winners)
  bg.gate.genomes[winner]={verdict:"weak",tf,dev:{n:40,mean:0.8},holdout_n:25,p:0.2};      // positive on dev -> keep
  bg.gate.genomes[idleFew]={verdict:"unknown",tf,dev:{n:0,mean:null},holdout_n:0,p:null};    // total silence everywhere -> prune, but only past the 14-day patience window
  bg.gate.genomes[liveSome]={verdict:"unknown",tf,dev:{n:0,mean:null},holdout_n:0,p:null};   // silent historically but trading live -> keep
  store.set("btgate",bg);
  if(shp[liveSome]){ shp[liveSome].acct.closed=[{pnl:1,pnl_pct:1},{pnl:1,pnl_pct:1},{pnl:1,pnl_pct:1}]; shp[liveSome].dirty=true; }
  if(rare){ bg.gate.genomes[rare]={verdict:"unknown",tf,dev:{n:2,mean:0.1},holdout_n:1,p:null}; const rz=x.gpop.find(g=>g.id===rare); if(rz) rz.born=Date.now()-30*86400000; }
  const iz0=x.gpop.find(g=>g.id===idleFew); if(iz0) iz0.born=Date.now();
  store.set("btgate",bg); store.set("st:crypto",x);
  store.set("ctl:crypto",[{action:"prune",at:new Date().toISOString()}]);
  await b.tick("crypto"); let y=stp(); let ids=y.gpop.map(g=>g.id);
  assert(ids.includes(idleFew),"inside the 14-day patience window: even total silence is kept");
  { const z2=stp(); const iz=z2.gpop.find(g=>g.id===idleFew); if(iz){ iz.born=Date.now()-20*86400000; store.set("st:crypto",z2); } store.set("ctl:crypto",[{action:"prune",at:new Date().toISOString()}]); await b.tick("crypto"); y=stp(); ids=y.gpop.map(g=>g.id); }
  assert(ids.includes(loser),"active history kept (even losing): performance retires via the live 30-trade cull"); assert(!ids.includes(idleFew),"total silence + 14 days old: pruned");
  if(rare) assert(ids.includes(rare),"rare-signal genome (2 dev + 1 holdout trades, 30d old) is never pruned");
  assert(ids.includes(winner)&&ids.includes(liveSome),"winner and live-active kept");
  assert(ids.includes(champG)&&y.follows[tf]===champG,"champion never pruned");
  assert(y.meta.prune&&y.meta.prune.pruned===1&&y.meta.prune.by[tf]===1,"prune record: 1 pruned on 1d");
  assert((shp[idleFew]||{}).retired===true,"pruned shadow retired");
  // unjudged genomes (no gate record) are kept: every 1d member without a fabricated record survived
  console.log("PRUNE OK", JSON.stringify(y.meta.prune)); }

// --- restore: listed ids come back from their retired shadows (full genome defs), retire_ids re-retire
{ const stp=()=>store.get("st:crypto"); const shp=b.sh.crypto;
  const x=stp(); const tf2="1h"; const chids=new Set(Object.values(x.follows||{})); const cand=x.gpop.filter(g=>g.tf===tf2&&shp[g.id]&&!chids.has(g.id)).slice(0,2).map(g=>g.id);
  const [rid, did]=cand;
  x.gpop=x.gpop.filter(g=>g.id!==rid); store.set("st:crypto",x);            // rid already out (restore target); did still in (retire target)
  if(shp[rid]){ shp[rid].retired=true; shp[rid].acct.closed=[{pnl:-1,pnl_pct:-1,closed:"2026-11-29T00:00:00Z"}]; shp[rid].dirty=true; } // pre-restore live history: must be wiped
  store.set("restoredoc",{at:Date.now(),json:{crypto:{restore_ids:[rid,"ghost-id"],retire_ids:[did]}}});
  store.set("ctl:crypto",[{action:"restore",at:new Date().toISOString()}]);
  await b.tick("crypto"); const y=stp(); const yids=y.gpop.map(g=>g.id);
  assert(yids.includes(rid),"listed id restored to gpop"); assert(shp[rid]&&shp[rid].retired===false,"restored shadow active");
  assert(!yids.includes(did),"retire_ids stay out"); assert(!yids.includes("ghost-id"),"unknown id skipped");
  assert(y.meta.restore&&y.meta.restore.restored===1&&y.meta.restore.reRetired===1,"restore record");
  assert(shp[rid].g.holdout_contaminated===true&&shp[rid].g.restored_at,"restored genome stamped: holdout no longer independent evidence");
  assert(shp[rid].acct.closed.length===0,"live paper record restarts at the restore date (fresh forward trades only)");
  shp[rid].acct.closed.push({pnl:1,pnl_pct:1,closed:"2026-12-01T08:00:00Z"}); shp[rid].dirty=true;
  store.set("ctl:crypto",[{action:"restore",at:new Date().toISOString()}]); await b.tick("crypto");
  assert(shp[rid].acct.closed.length===1,"re-run does not wipe fresh forward trades (acct_rst guard)");
  const yg=stp().gpop.find(g=>g.id===rid); assert(yg&&yg.holdout_contaminated===true,"stamp visible on the gpop genome");
  { const stz=stp(); const gz=stz.gpop.find(g=>g.id===rid); delete gz.restored_at; delete gz.holdout_contaminated; delete shp[rid].g.restored_at; delete shp[rid].g.holdout_contaminated; store.set("st:crypto",stz); // post-reload split: gpop copy and shadow g are different objects (the live 11 were restored by the pre-stamp build)
    store.set("ctl:crypto",[{action:"restore",at:new Date().toISOString()}]); await b.tick("crypto");
    assert(stp().gpop.find(g=>g.id===rid).holdout_contaminated===true,"stamp lands on the gpop copy even when the objects are split");
    assert(shp[rid].acct.closed.length===1,"split re-run still does not wipe fresh forward trades"); }
  console.log("RESTORE OK", JSON.stringify(y.meta.restore)); }
{ const resp = await b.fetch(new Request("https://do/genomes?market=crypto")); const j = await resp.json();
  assert(j.market === "crypto" && Array.isArray(j.genomes) && j.genomes.length >= 50, "genomes endpoint: full defs");
  assert(j.genomes.every(x => x.id && x.tf && x.g && x.g.tools), "genomes endpoint: every entry carries its genome def");
  assert(j.genomes.some(x => x.retired), "genomes endpoint: retired shadows included"); }
console.log("GENOMES ENDPOINT OK");
// --- unblock control action + 7-day assess-block cap
{ const stp2=()=>store.get("st:crypto");
  assert.equal(NEWS_BLOCK_MS, 7*86400000, "assess blocks are hard-capped at 7 days (user rule 2026-12-01)");
{ const x=stp2(); x.news={blocks:{"DOTUSDT":{until:Date.now()+86400000,ts:"t",src:"assess"},"ALL":{until:Date.now()+86400000,ts:"t",src:"assess"}}}; store.set("st:crypto",x);
  store.set("ctl:crypto",[{action:"unblock",symbol:"DOTUSDT",at:new Date().toISOString()}]); await b.tick("crypto");
  assert(!stp2().news.blocks.DOTUSDT&&stp2().news.blocks.ALL,"unblock removes one symbol, keeps ALL");
  store.set("ctl:crypto",[{action:"unblock",symbol:"ALL",at:new Date().toISOString()}]); await b.tick("crypto");
  assert.deepEqual(Object.keys(stp2().news.blocks),[],"unblock ALL clears every news block");
  assert(stp2().change_log.some(c=>c.type==="control"&&/unblock/.test(c.note||"")),"unblock logged"); }
console.log("UNBLOCK OK"); }
