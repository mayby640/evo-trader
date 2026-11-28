import {watch,posId,resample4h,heldCandles} from "./worker.mjs";
import assert from "assert";
const mk=(o)=>Object.assign({id:"g-1-X",symbol:"BTCUSDT",side:1,entry:100,entry_mid:100,qty_usd:100,stop:95,target:110,trail:false,best:100,opened:"2026-11-28T20:00:00Z",max_hold:99,fee:0.001,tools:[]},o);
const st=(p)=>({accounts:{"1h":{balance:1000,positions:[p],closed:[]}}});
const now=Date.parse("2026-11-28T21:00:00Z"), iso="2026-11-28T21:00:00Z";
// 1 unique ids: same genome, same minute, different symbols
assert.notEqual(posId({id:"g-1"},"BTCUSDT",iso),posId({id:"g-1"},"ETHUSDT",iso));
// 2a target gap: live far above target -> fill at the target level (minus exit slippage), never the better live price
let s=st(mk({})); let c=watch(s,{BTCUSDT:{bid:119.9,ask:120.1,mid:120}},now,iso);
assert.equal(c.length,1); assert.equal(c[0].reason,"target-live"); assert(Math.abs(c[0].exit-110*(1-0.0003))<1e-6,"target exit "+c[0].exit);
// 2b stop gap: live below stop -> fills at live (worse), never at the better stop level
s=st(mk({})); c=watch(s,{BTCUSDT:{bid:89.9,ask:90.1,mid:90}},now,iso);
assert.equal(c[0].reason,"stop-live"); assert(c[0].exit<95,"stop exit "+c[0].exit);
// 2c short: stop above, live higher -> worse (higher) fill
s=st(mk({side:-1,stop:105,target:90})); c=watch(s,{BTCUSDT:{bid:114.9,ask:115.1,mid:115}},now,iso);
assert(c[0].exit>105,"short stop exit "+c[0].exit);
// 2d stop touched exactly: fill at stop level
s=st(mk({})); c=watch(s,{BTCUSDT:{bid:94.99,ask:95.01,mid:95}},now,iso); assert(Math.abs(c[0].exit-95*(1-0.0003))<1e-6);
// no duplicate close
assert.equal(watch(s,{BTCUSDT:{bid:94,ask:96,mid:95}},now,iso).length,0); assert.equal(s.accounts["1h"].positions.length,0);
// 3 hold counter counts timeframe candles, not ticks
assert.equal(heldCandles(mk({}),"1h",now),1); assert.equal(heldCandles(mk({opened:"2026-11-28T20:59:00Z"}),"1h",now),1);
assert.equal(heldCandles(mk({opened:"2026-11-28T21:00:00Z"}),"1d",now+3600e3*5),0);
s=st(mk({max_hold:2,opened:"2026-11-28T18:30:00Z"})); c=watch(s,{BTCUSDT:{bid:99.9,ask:100.1,mid:100}},now,iso); assert.equal(c[0].reason,"timeout");
// 4 4h candles aligned to UTC buckets
const h=[];for(let t=Date.parse("2026-11-28T01:00:00Z");t<Date.parse("2026-11-28T14:00:00Z");t+=3600e3)h.push({t,o:1,h:2,l:0,c:1,v:1});
const r=resample4h(h); assert(r.every(k=>k.t%14400000===0)); assert.equal(r[0].t,Date.parse("2026-11-28T04:00:00Z"));
console.log("all cfbot tests passed");
