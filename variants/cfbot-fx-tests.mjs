import fs from "fs"; import {signal,curAtr,fxKlines,marketOpen,fxSwapUsd,rolloversCrossed,fxEntryFill,fxExitFill,watch,heldCandles} from "./worker.mjs";
import assert from "assert";
const st=JSON.parse(fs.readFileSync("../variants/v3/state/forex/state.json"));
const FT={"15m":"1h","1h":"4h","4h":"1d","1d":"self"}; const data={};
const SY=["EURUSD=X","GBPUSD=X","USDJPY=X","AUDUSD=X"];
for(const sym of SY) for(const tf of ["15m","1h","4h","1d"]) data[sym+tf]=await fxKlines(sym,tf);
const res=[]; for(const sym of SY) for(const g of st.population) { const tf=g.tf; if(!FT[tf]) continue; const kl=data[sym+tf]; if(kl.length<60){continue} const fk=FT[tf]==="self"?kl:data[sym+FT[tf]]; const [s,sc,ag]=signal(g,kl,fk); res.push({sym,id:g.id,tf,s,sc,ag,atr:curAtr(kl)}); }
fs.writeFileSync("/tmp/cfb/fxdata.json",JSON.stringify(data)); fs.writeFileSync("/tmp/cfb/fxjs.json",JSON.stringify(res));
console.log("signals",res.length,"entries",res.filter(r=>r.s!==null).length, Object.entries(data).map(([k,v])=>k+":"+v.length).slice(0,8).join(" "));
// pure function checks, expected values from python printed separately
const out={ ro:rolloversCrossed("2026-11-24T10:00:00Z","2026-11-27T10:00:00Z"), sw:fxSwapUsd("EURUSD=X",1,120,1.1,rolloversCrossed("2026-11-24T10:00:00Z","2026-11-27T10:00:00Z")), en:fxEntryFill("USDJPY=X",-1,150.2), ex:fxExitFill("EURUSD=X",1,1.1) };
console.log(JSON.stringify(out));
assert.equal(marketOpen("forex",Date.parse("2026-11-28T12:00:00Z")),false); assert.equal(marketOpen("forex",Date.parse("2026-11-27T21:00:00Z")),false);
assert.equal(marketOpen("forex",Date.parse("2026-11-29T21:59:00Z")),false); assert.equal(marketOpen("forex",Date.parse("2026-11-29T22:00:00Z")),true); assert.equal(marketOpen("forex",Date.parse("2026-11-30T09:00:00Z")),true); assert.equal(marketOpen("crypto",Date.parse("2026-11-28T12:00:00Z")),true);
// weekend does not age forex positions: opened Fri 20:00Z, now Mon 01:00Z, 1h candles: open hours = Fri 21? (20:00 bucket excluded, 21+ closed), Sun 22,23, Mon 00 -> 3
const p={market:"forex",opened:"2026-11-27T20:00:00Z"}; assert.equal(heldCandles(p,"1h",Date.parse("2026-11-30T01:00:00Z")),4);
// stale quote never fills
const pos={id:"x",symbol:"EURUSD=X",side:1,entry:1.1,entry_mid:1.1,qty_usd:100,stop:1.09,target:1.12,trail:false,best:1.1,opened:"2026-11-26T10:00:00Z",max_hold:999,fee:0,tools:[],market:"forex"};
const S={accounts:{"1h":{balance:1000,positions:[pos],closed:[]}}};
assert.equal(watch(S,{"EURUSD=X":{mid:1.0,stale:true}},Date.parse("2026-11-27T10:00:00Z"),"2026-11-27T10:00:00Z").length,0);
const c=watch(S,{"EURUSD=X":{mid:1.13,stale:false}},Date.parse("2026-11-27T10:00:00Z"),"2026-11-27T10:00:00Z");
assert.equal(c.length,1); assert.equal(c[0].reason,"target-live"); console.log("fx close",JSON.stringify([c[0].exit,c[0].pnl,c[0].swap,c[0].fees]));
