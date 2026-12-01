import {guardEval,cairoDay,Bot} from "./worker.mjs"; import assert from "assert";
const T=(d,h)=>Date.parse(`2026-11-29T${h}:00Z`);
const mk=(pn,when)=>({pnl:pn,pnl_pct:pn/10,closed:when});
const now=Date.parse("2026-11-29T10:00:00Z"), iso=new Date(now).toISOString();
// no trigger
let a={balance:1000,positions:[],closed:[mk(5,"2026-11-29T08:00:00Z")]}; assert.equal(guardEval(a,now,iso),null);
// daily loss 3%
a={balance:960,positions:[],closed:[mk(-20,"2026-11-29T07:00:00Z"),mk(-20,"2026-11-29T08:00:00Z")]}; let t=guardEval(a,now,iso); assert.equal(t.reason,"daily_loss"); assert(t.until>now);
// guard stays, no duplicate trip
assert.equal(guardEval(a,now+60000,iso),null);
// consecutive losses (spread over days so daily limit not hit)
a={balance:988,positions:[],closed:[mk(-3,"2026-11-27T07:00:00Z"),mk(-3,"2026-11-27T08:00:00Z"),mk(-3,"2026-11-28T08:00:00Z"),mk(-3,"2026-11-28T09:00:00Z")]}; t=guardEval(a,now,iso); assert.equal(t.reason,"consec_losses"); assert.equal(t.until-now,6*3600000);
// cooldown over: no instant re-trip when ack set
a.guard_ack="2026-11-28T09:00:00Z"; a.guard=null; assert.equal(guardEval(a,now+7*3600000,iso),null);
// drawdown 10% halts until manual resume
a={balance:890,positions:[],closed:[],peak:1000}; t=guardEval(a,now,iso); assert.equal(t.reason,"drawdown"); assert.equal(t.until,null); assert.equal(guardEval(a,now+9e9,iso),null); assert.notEqual(a.guard,null);
// manually paused account is left alone
a={balance:800,paused:true,positions:[],closed:[],peak:1000}; assert.equal(guardEval(a,now,iso),null);
assert.equal(cairoDay(Date.parse("2026-11-28T22:30:00Z")),"2026-11-29");
console.log("GUARD UNIT OK");
// integration: control pause/resume through the DO
const store=new Map(); const clone=v=>JSON.parse(JSON.stringify(v));
const s={storage:{get:async k=>store.has(k)?clone(store.get(k)):undefined,put:async(k,v)=>{ if(typeof k==="object"&&v===undefined){for(const [x,y] of Object.entries(k))store.set(x,clone(y));} else store.set(k,clone(v)); },delete:async k=>store.delete(k)}};
const b=new Bot(s,{}); await b.tick("crypto");
let r=await b.fetch(new Request("https://do/control?market=crypto&action=pause&tf=1h")); assert((await r.json()).ok);
await b.tick("crypto"); let st=store.get("st:crypto"); assert.equal(st.accounts["1h"].paused,true); assert.equal(st.accounts["4h"].paused||false,false);
await b.fetch(new Request("https://do/control?market=crypto&action=resume&tf=1h")); await b.tick("crypto"); st=store.get("st:crypto"); assert.equal(st.accounts["1h"].paused,false);
r=await b.fetch(new Request("https://do/control?market=crypto&action=hack")); assert.equal(r.status,400);
// control demote: back to the champion the current one replaced; skipped without a promotion record
st=store.get("st:crypto"); st.follows["4h"]="g-neww"; st.promotions=(st.promotions||[]).concat([{ts:"2026-11-01T00:00:00.000Z",tf:"4h",from:"g-oldd",to:"g-prev"},{ts:"2026-11-20T00:00:00.000Z",tf:"4h",from:"g-prev",to:"g-neww"}]); store.set("st:crypto",st);
r=await b.fetch(new Request("https://do/control?market=crypto&action=demote")); assert.equal(r.status,400); // demote needs tf
r=await b.fetch(new Request("https://do/control?market=crypto&action=demote&tf=4h")); assert((await r.json()).ok);
await b.tick("crypto"); st=store.get("st:crypto"); assert.equal(st.follows["4h"],"g-prev"); assert(st.change_log.some(c=>c.type==="control"&&c.note.includes("demote crypto 4h g-neww -> g-prev"))); assert.equal(st.meta.prev_follows["4h"],"g-prev");
r=await b.fetch(new Request("https://do/control?market=crypto&action=demote&tf=1h")); await b.tick("crypto"); st=store.get("st:crypto"); assert.equal(st.follows["1h"],undefined); assert.equal(st.meta.prev_follows["1h"],undefined); assert(st.change_log.some(c=>c.type==="control"&&c.note.includes("demote crypto 1h")&&c.note.includes("-> none"))); // no promo record for 1h: idle until a genome earns promotion by the rules
// drawdown trip blocks entries and shows in dash
st.accounts["1h"].balance=850; st.accounts["1h"].peak=1000; store.set("st:crypto",st); await b.tick("crypto"); st=store.get("st:crypto"); assert.equal(st.accounts["1h"].guard.reason,"drawdown");
const d=store.get("dash:crypto"); assert.equal(d.summary.accounts?.["1h"]?.guard?.reason ?? d.accounts?.["1h"]?.guard?.reason ?? "x","drawdown");
console.log("GUARD INTEGRATION OK");
{ // consec-loss trip must not re-trip on the same old losses after the cooldown
  const mk2=(pn,when)=>({pnl:pn,pnl_pct:pn/10,closed:when}); const n0=Date.parse("2026-11-29T10:00:00Z"), i0=new Date(n0).toISOString();
  const a2={balance:988,positions:[],closed:[mk2(-3,"2026-11-27T07:00:00Z"),mk2(-3,"2026-11-27T08:00:00Z"),mk2(-3,"2026-11-28T08:00:00Z"),mk2(-3,"2026-11-28T09:00:00Z")]};
  const t2=guardEval(a2,n0,i0); assert.equal(t2.reason,"consec_losses");
  assert.equal(guardEval(a2,n0+7*3600000,new Date(n0+7*3600000).toISOString()),null,"after the cooldown the same 4 losses do not trip again");
  assert.equal(guardEval(a2,n0+7*3600000+1000,new Date(n0+7*3600000+1000).toISOString()),null,"and stays clear");
  a2.closed.push(mk2(-3,"2026-11-29T18:00:00Z"),mk2(-3,"2026-11-29T18:30:00Z"),mk2(-3,"2026-11-29T19:00:00Z")); assert.equal(guardEval(a2,n0+9*3600000,new Date(n0+9*3600000).toISOString()),null,"3 new losses: not yet");
  a2.closed.push(mk2(-3,"2026-11-29T19:30:00Z")); assert.equal(guardEval(a2,n0+9.6*3600000,new Date(n0+9.6*3600000).toISOString()).reason,"consec_losses","4 NEW losses trip again"); console.log("GUARD RETRIP OK"); }
{ const mk3=(pn,w)=>({pnl:pn,pnl_pct:pn/10,closed:w}); const n0=Date.parse("2026-11-29T10:00:00Z"); const a3={balance:988,positions:[],closed:[mk3(-3,"2026-11-27T07:00:00Z"),mk3(-3,"2026-11-27T08:00:00Z"),mk3(-3,"2026-11-28T08:00:00Z"),mk3(-3,"2026-11-28T09:00:00Z")],guard:{reason:"consec_losses",ts:"x",until:n0-1000}};
  assert.equal(guardEval(a3,n0,new Date(n0).toISOString()),null,"legacy expired trip (no consec_ack) does not re-trip"); console.log("GUARD LEGACY OK"); }
