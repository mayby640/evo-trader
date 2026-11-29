import {parseCal,evAffects,eventState,effMood,leaderMood,floorOk,entryFilters,corrGroup,ctxTags} from "./worker.mjs"; import assert from "assert";
const T=1e12; const cal=parseCal([{title:"CPI m/m",country:"USD",date:new Date(T).toISOString(),impact:"High"},{title:"Bank Holiday",country:"USD",date:new Date(T).toISOString(),impact:"Low"},{title:"BOE Rate",country:"GBP",date:new Date(T).toISOString(),impact:"High"}]);
assert.equal(cal.length,2,"only High impact");
const usd=cal.find(e=>e.cur==="USD"), gbp=cal.find(e=>e.cur==="GBP");
assert(evAffects("forex","EURUSD=X",usd)&&!evAffects("forex","EURJPY=X",usd)&&evAffects("forex","GBPUSD=X",gbp)&&!evAffects("forex","EURUSD=X",gbp));
assert(evAffects("crypto","BTCUSDT",usd)&&!evAffects("crypto","BTCUSDT",gbp));
assert.equal(eventState(cal,"crypto","BTCUSDT",T-10*60000,1,0.01).st,"pre"); assert.equal(eventState(cal,"crypto","BTCUSDT",T-20*60000,1,0.01),null);
assert.equal(eventState(cal,"crypto","BTCUSDT",T+2*60000,1,0.01).st,"pause"); assert.equal(eventState(cal,"crypto","BTCUSDT",T+40*60000,1,0.01),null,"window over");
usd.px={BTCUSDT:100}; usd.mid={BTCUSDT:101};
assert.equal(eventState(cal,"crypto","BTCUSDT",T+10*60000,1,0.01).st,"dir-ok"); assert.equal(eventState(cal,"crypto","BTCUSDT",T+10*60000,-1,0.01).st,"dir-wrong");
usd.mid={BTCUSDT:100.1}; assert.equal(eventState(cal,"crypto","BTCUSDT",T+10*60000,-1,0.01),null,"ambiguous direction allows entry");
// leader
const st={news:{mood:{BTCUSDT:{s:-0.8,ts:T},ETHUSDT:{s:0.1,ts:T},"EURUSD=X":{s:0.6,ts:T},"USDJPY=X":{s:-0.6,ts:T}}}};
assert.equal(effMood(st,"BTCUSDT",T,"crypto"),-0.8); assert.equal(effMood(st,"ETHUSDT",T,"crypto"),-0.3,"0.1+0.5*-0.8");
assert.equal(effMood(st,"SOLUSDT",T,"crypto"),-0.4,"no own news: leader only");
assert.equal(leaderMood(st,"forex",T),-0.6,"EURUSD up and USDJPY down both mean USD weak");
// floor
const fd=(c,b)=>({cand:c,blk:b}); assert(floorOk(fd(5,5))); assert(floorOk(fd(39,39))); assert(floorOk(fd(40,24))); assert(!floorOk(fd(40,25)));
const base={g:{},side:1,mood:-0.9,evs:[],market:"crypto",sym:"ETHUSDT",now:T,atrFrac:0.01,used:{},boost:0.5};
assert.equal(entryFilters({...base,fday:fd(0,0)}).f,"news"); const by=entryFilters({...base,fday:fd(50,35)}); assert(by.ok&&by.bypass==="news"&&by.mult<1,"floor degrades to weight-only");
assert.equal(entryFilters({...base,mood:null,evs:cal,fday:fd(0,0)}).f,"event");
const used={}; used[corrGroup("crypto","ETHUSDT",1)]=4; assert.equal(entryFilters({...base,mood:0.5,used,fday:fd(0,0)}).f,"corr"); assert(entryFilters({...base,mood:0.5,used,fday:fd(50,35)}).ok);
assert.notEqual(corrGroup("forex","EURUSD=X",1),corrGroup("forex","USDJPY=X",1)); assert.equal(corrGroup("forex","EURUSD=X",1),corrGroup("forex","USDJPY=X",-1));
assert(ctxTags({m:0.5,nr:0.6,lw:0.4,ev:null,agr:3,ns:{src:"cd",k:"hack"}}).includes("news:agree")); assert(ctxTags({m:null,agr:6}).includes("news:none"));
console.log("filter-tests ok");
{ // cost gate: target must be >= 4x the round-trip cost, never bypassed by the soft floor
  const b2={...base,mood:null,evs:[],used:{}}; const cheap=entryFilters({...b2,fday:fd(0,0),tgt:0.004,costp:0.0029}); assert(!cheap.ok&&cheap.f==="cost","5m-like target (0.4%) vs 0.29% cost is blocked");
  const worse=entryFilters({...b2,fday:fd(100,95),tgt:0.004,costp:0.0029}); assert(!worse.ok&&worse.f==="cost","floor does not bypass the cost gate");
  const ok=entryFilters({...b2,fday:fd(0,0),tgt:0.02,costp:0.0029}); assert(ok.ok,"2% target vs 0.29% cost passes");
  assert(entryFilters({...b2,fday:fd(0,0)}).ok,"no cost info -> gate inactive (old callers)"); console.log("COST GATE OK"); }
