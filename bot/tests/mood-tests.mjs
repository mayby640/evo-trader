import {Bot,vote,moodOf,parseAssess,signal,newsAdj,rankCands,srcWeight,nnMake,nnSpread} from "./worker.mjs"; import assert from "assert";
const x=m=>({c:[1],h:[1],l:[1],v:[1],mood:m});
assert.equal(vote("news",{threshold:2},x(0.3)),1); assert.equal(vote("news",{threshold:2},x(-0.3)),-1); assert.equal(vote("news",{threshold:2},x(0.1)),0);
assert.equal(vote("news",{threshold:5},x(0.4)),0,"threshold 5 needs |mood|>=0.5");
const xf=m=>({c:[1],h:[1],l:[1],v:[1],fng:m});
assert.equal(vote("fng",{level:0.2},xf(0.5)),1); assert.equal(vote("fng",{level:0.2},xf(-0.5)),-1); assert.equal(vote("fng",{level:0.2},xf(0.1)),0); assert.equal(vote("fng",{level:0.2},xf(null)),0); assert.equal(vote("fng",{},xf(undefined)),0); assert.equal(vote("fng",{level:0.05},xf(0.06)),1); assert.equal(vote("news",{threshold:2},x(null)),0); assert.equal(vote("news",{threshold:2},x(undefined)),0);
const now=1e12; const st={news:{mood:{BTCUSDT:{s:0.6,ts:now-3600000},ETHUSDT:{s:-0.6,ts:now-4*3600000}}}};
assert.equal(moodOf(st,"BTCUSDT",now),0.6); assert.equal(moodOf(st,"ETHUSDT",now),null,"stale mood ignored"); assert.equal(moodOf(st,"SOLUSDT",now),null);
const d=parseAssess(JSON.stringify({symbols:[],market:{action:"hold"},mood:{BTC:0.4,eth:-2,FAKE:1,SOL:"x"},view_ar:"v"}),"crypto");
assert.deepEqual(d.mood,{BTCUSDT:0.4,ETHUSDT:-1}); 
// news as ONE input: with 3 technical tools disagreeing/neutral, news alone cannot open a trade (MIN_AGREE=3)
const n=300; const kl=[]; for(let i=0;i<n;i++){const c=100+Math.sin(i/5)*3; kl.push({t:i,o:c,h:c+1,l:c-1,c,v:10});}
const g={tools:{news:{threshold:2}},entry_min:1,stop_atr:2,target_atr:3};
assert.equal(signal(g,kl,kl,0.9)[0],null,"news alone (1 agreeing tool) never enters");
const g2={tools:{news:{threshold:2},roc:{period:10},rsi:{period:14,lo:30,hi:70,mode:"mom"},ema_trend:{fast:9,slow:21}},entry_min:1,stop_atr:2,target_atr:3};
const a=signal(g2,kl,kl,0.9), b=signal(g2,kl,kl,-0.9), c0=signal(g2,kl,kl,null);
assert(a[1]!==b[1]||a[0]!==b[0],"mood changes the decision score"); assert.equal(a[1]-c0[1],1); assert.equal(b[1]-c0[1],-1);
// conflict / agreement factor
assert.equal(newsAdj({},1,-0.5).veto,true,"buy vs negative news is vetoed (default 0.4)"); assert.equal(newsAdj({},1,-0.3).veto,false,"mild conflict allowed"); assert.equal(newsAdj({},-1,0.5).veto,true,"sell vs positive news vetoed");
assert.equal(newsAdj({news_conflict:0.8},1,-0.5).veto,false,"evolved looser genome tolerates it"); assert.equal(newsAdj({news_conflict:0.25},1,-0.3).veto,true,"evolved stricter genome vetoes");
assert.equal(newsAdj({},1,null).veto,false); assert.equal(newsAdj({},1,null).mult,1); assert(newsAdj({},1,0.8).mult>1.3&&newsAdj({},-1,-0.8).mult>1.3,"agreement boosts"); assert(newsAdj({},1,-0.2).mult<1,"mild conflict lowers rank");
const cs=[{sym:"A",score:3,mult:1},{sym:"B",score:2.5,mult:newsAdj({},1,0.9).mult},{sym:"C",score:3,mult:newsAdj({},1,-0.3).mult}]; assert.deepEqual(rankCands(cs).map(x=>x.sym),["B","A","C"],"agreeing news lifts B above A, mild conflict drops C");
// source weight: shrinkage toward 0.3, evidence needed
assert.equal(srcWeight(undefined),0.3); assert.equal(srcWeight({n:9,moved_n:9,dir_n:9,dir_ok:9}),0.3,"<10 samples: prior only");
assert.equal(srcWeight({n:30,moved_n:2,dir_n:20,dir_ok:20}),0,"30 items that barely moved price: ignored");
assert(srcWeight({n:15,moved_n:10,dir_n:15,dir_ok:15})>0.3&&srcWeight({n:15,moved_n:10,dir_n:15,dir_ok:15})<srcWeight({n:40,moved_n:30,dir_n:40,dir_ok:40}),"weight grows with evidence");
assert.equal(srcWeight({n:40,moved_n:30,dir_n:40,dir_ok:20}),0,"coin-flip direction accuracy: ignored"); assert(srcWeight({n:40,moved_n:30,dir_n:40,dir_ok:40})<=1.5);
const pi=parseAssess(JSON.stringify({symbols:[],market:{action:"hold"},items:[{i:3,s:{btc:-0.6,ALL:0.2,FAKE:1}},{i:"x",s:{}}],view_ar:"v"}),"crypto"); assert.deepEqual(pi.items,[{i:3,s:{BTCUSDT:-0.6,ALL:0.2},k:"general"}]); const pk=parseAssess(JSON.stringify({symbols:[],market:{action:"hold"},items:[{i:1,k:"hack",s:{BTC:-0.5}},{i:2,k:"weird",s:{BTC:0.5}}]}),"crypto"); assert.deepEqual(pk.items.map(x=>x.k),["hack","general"]);
// cross-source corroboration through newsLearn
{ const store=new Map(); const s={storage:{get:async k=>store.get(k),put:async(k,v)=>{store.set(k,JSON.parse(JSON.stringify(v)));},delete:async k=>store.delete(k)}}; const b=new Bot(s,{}); const now=Date.now(); const qs={BTCUSDT:{mid:100,stale:false},EURUSD:{mid:1}};
  const run=async(hl,items)=>{ store.clear(); const nw={}; const out={news:{}}; const mm=await b.newsLearn({},nw,{items},"crypto",qs,now,new Date(now).toISOString(),hl,out); return {mm,nw}; };
  const H=(src,t)=>({src,t,ts:now-60000});
  const one=await run([H("coindesk.com","a")],[{i:1,s:{BTCUSDT:0.9}}]); const two=await run([H("coindesk.com","a"),H("cointelegraph.com","b")],[{i:1,s:{BTCUSDT:0.9}},{i:2,s:{BTCUSDT:0.9}}]);
  assert(two.mm.BTCUSDT>one.mm.BTCUSDT*1.3,"two agreeing sources beat one source: "+one.mm.BTCUSDT+" vs "+two.mm.BTCUSDT); assert.equal(one.nw.mood_corr.BTCUSDT.sources,1); assert.equal(two.nw.mood_corr.BTCUSDT.agree,2);
  const opp=await run([H("coindesk.com","a"),H("cointelegraph.com","b")],[{i:1,s:{BTCUSDT:0.9}},{i:2,s:{BTCUSDT:-0.9}}]); assert.equal(opp.mm.BTCUSDT,0,"opposite sources cancel"); assert.equal(opp.nw.mood_corr.BTCUSDT.contested,true);
  const same=await run([H("coindesk.com","a"),H("coindesk.com","b")],[{i:1,s:{BTCUSDT:0.9}},{i:2,s:{BTCUSDT:0.9}}]); assert.equal(same.nw.mood_corr.BTCUSDT.sources,1,"two items from the SAME source are not corroboration"); }
// age decay + event-type weighting
{ const store=new Map(); const s={storage:{get:async k=>store.get(k),put:async(k,v)=>{store.set(k,JSON.parse(JSON.stringify(v)));},delete:async k=>store.delete(k)}}; const b=new Bot(s,{}); const now=Date.now(); const qs={BTCUSDT:{mid:100,stale:false}};
  const run=async(age,pre)=>{ store.clear(); if(pre) store.set("nimp:crypto",pre); const nw={}; const out={news:{}}; const mm=await b.newsLearn({},nw,{items:[{i:1,s:{BTCUSDT:0.9},k:"hack"}]},"crypto",qs,now,new Date(now).toISOString(),[{src:"coindesk.com",t:"a",ts:now-age*60000}],out); return mm.BTCUSDT; };
  const fresh=await run(1), old=await run(120); assert(old<fresh*0.25,"2h old news is worth <25% of fresh: "+fresh+" vs "+old);
  const good={n:40,moved_n:30,dir_n:40,dir_ok:40}, dead={n:40,moved_n:30,dir_n:40,dir_ok:20};
  const both=await run(1,{items:[],src:{"coindesk.com":good},typ:{hack:good}}), typeDead=await run(1,{items:[],src:{"coindesk.com":good},typ:{hack:dead}});
  assert(both>fresh,"proven source+type outweighs unmeasured prior"); assert.equal(typeDead,0,"proven source but event type with no measured edge: ignored"); }

// NN genomes (fix 2026-12-03): the entry gate is relative to the genome's own conviction, and newborns are not constant
{ const nn={h:4,w1:Array(4*3).fill(0.05),b1:Array(4).fill(0.2),w2:Array(4).fill(0.05),b2:0,thr:1.6};
  const g={id:"t-nn",tf:"1h",tools:{rsi:{period:14,lo:30,hi:70,mode:"rev"},macd:{fast:12,slow:26,signal:9}},nn,entry_min:2,stop_atr:1,target_atr:2,trail:false,size_pct:0.1,max_hold_h:24};
  const r1=signal(g,kl,kl,null); assert.equal(r1[0],null,"a newborn NN genome cannot trade before it has its own reference"); assert.ok(g.nn.ref>0,"the |score| reference is tracked on the genome");
  const strong=JSON.parse(JSON.stringify(g)); strong.nn.w2=Array(4).fill(9); strong.nn.ref=0.0001; const r2=signal(strong,kl,kl,null);
  assert.ok(r2[0]===1||r2[0]===-1,"a score far above the genome's own reference opens the gate"); assert.ok(strong.nn.ref>0.0001,"the reference moves toward what the net just scored");
  let i=0; const seq=[0.11,0.87,0.32,0.71,0.53,0.24,0.79,0.41,0.63]; const mk=nnMake(()=>seq[(i++)%seq.length],"1h","t-mk","crypto");
  assert.ok(Object.keys(mk.tools).length>=4); assert.equal(mk.nn.thr,1.6); assert.equal(mk.nn.tv,4); assert.ok(nnSpread(mk.nn,Object.keys(mk.tools).length+1)>=0.02,"a newborn net is not near-constant"); }

console.log("MOOD TESTS OK");
