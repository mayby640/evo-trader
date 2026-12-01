import {Bot} from "./worker.mjs"; import assert from "assert";
const sent=[]; const rf=globalThis.fetch; globalThis.fetch=async(u,o)=>{ sent.push(JSON.parse(o.body)); return new Response("{}",{status:200}); };
const fake={s:{storage:{get:async()=>({chat_id:1})}},env:{TELEGRAM_BOT_TOKEN:"x"}};
const st={meta:{},accounts:{"1h":{positions:[{symbol:"BTCUSDT",side:1,entry:100},{symbol:"ETHUSDT",side:-1,entry:100}]}}};
const run=async(b,e)=>{ sent.length=0; await Bot.prototype.posMonitor.call(fake,st,"crypto",{BTCUSDT:{mid:b},ETHUSDT:{mid:e}},1,"t",{}); return sent.length; };
assert.equal(await run(101,99),0,"under 2%");
assert.equal(await run(102.5,97),1,"BTC +2.5% (one msg for both? ETH -3% too)"); assert(/BTC/.test(sent[0].text)&&/ETH/.test(sent[0].text));
assert.equal(await run(102.9,97),0,"no repeat at same level");
assert.equal(await run(104.2,97),1,"next level alerts");
assert.equal(await run(100.5,100),0,"back near entry resets"); assert.equal(st.accounts["1h"].positions[0].alert_lvl,0);
assert.equal(await run(102.5,100),1,"re-alert after reset");
st.meta.pos_alert=false; assert.equal(await run(110,100),0,"disabled"); globalThis.fetch=rf; console.log("posmon ok");

// legacy max_hold clamp in watch: pre-migration candle counts are capped at the timeframe ladder max, so timeout exits still fire
import {watch} from "./worker.mjs";
const mkpos=(opened)=>({symbol:"BTCUSDT",side:1,entry:100,stop:90,target:110,opened,hold_candles:0,max_hold:384,best:100,qty_usd:10,fee:0});
const mkst=(pos)=>({meta:{},accounts:{"1d":{positions:[pos],closed:[],balance:1000}}});
const qs2={BTCUSDT:{mid:101,bid:100.9,ask:101.1}};
{ const st2=mkst(mkpos(new Date(Date.now()-3*86400000).toISOString())); const cl=watch(st2,qs2,Date.now(),new Date().toISOString());
  assert.equal(cl.length,0,"3 candles held < cap: no timeout"); assert.equal(st2.accounts["1d"].positions[0].max_hold,30,"clamped to HOLD_H[1d] max in candles"); assert(st2.dirty); }
{ const st3=mkst(mkpos(new Date(Date.now()-31*86400000).toISOString())); const cl3=watch(st3,qs2,Date.now(),new Date().toISOString());
  assert.equal(cl3.length,1,"31 candles > cap 30: timeout fires"); assert.equal(cl3[0].reason,"timeout"); }
console.log("max_hold clamp ok");
