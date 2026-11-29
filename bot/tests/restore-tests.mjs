import {Bot} from "./worker.mjs"; import assert from "assert";
const clone=x=>x===undefined?x:JSON.parse(JSON.stringify(x));
const store=new Map(); const del=new Set();
const s={storage:{get:async k=>store.has(k)?clone(store.get(k)):undefined,
 put:async(k,v)=>{ if(typeof k==="object"&&v===undefined){for(const [x,y] of Object.entries(k))store.set(x,clone(y));} else store.set(k,clone(v)); },
 delete:async k=>{ if(Array.isArray(k)){let n=0;for(const x of k)if(store.delete(x))n++;return n;} return store.delete(k); },
 list:async()=>new Map([...store].map(([k,v])=>[k,clone(v)]))}};
const kvm=new Map(); const kv={put:async(k,v,o)=>kvm.set(k,{v,m:(o||{}).metadata}),get:async(k)=>kvm.has(k)?kvm.get(k).v:null,delete:async k=>kvm.delete(k),
 list:async o=>({keys:[...kvm].filter(([k])=>k.startsWith((o||{}).prefix||"")).map(([k,x])=>({name:k,metadata:x.m}))})};
// build realistic state: 25 wins + 25 losses on the 1h account
const closed=[]; for(let i=0;i<50;i++) closed.push({id:"t"+i,pnl:i<25?5:-3,closed:"2026-11-29T0"+(i%9)+":00:00Z",genome:"g1"});
store.set("st:crypto",{accounts:{"1h":{balance:1234.5,positions:[{id:"p1",symbol:"BTCUSDT"}],closed}},gpop:[{id:"g1"},{id:"g2"}],news:{blocks:{BTCUSDT:{reason:"x"}}},change_log:[{a:1},{b:2}]});
store.set("sh:crypto:1h:g2",{balance:99,closed:[{pnl:1}]}); store.set("tgmem",{log:[{t:1}],notes:["n1"],summary:"abc"}); store.set("tgarch:1",[{t:1}]); store.set("squeue",[{id:"q"}]); store.set("cfg",{guard_daily_loss_pct:3});
const b=new Bot(s,{SNAP:kv});
const r=await b.snapshot(); assert(r.ok); assert.equal(r.summary.markets.crypto.closed,50); assert.equal(r.summary.markets.crypto.wins,25); assert.equal(r.summary.markets.crypto.losses,25);
const before=JSON.stringify([...store].sort());
// WIPE everything
for(const k of [...store.keys()]) store.delete(k); store.set("junk",1);
assert.equal(store.has("st:crypto"),false);
const d=await b.restore(r.id,true); assert(d.ok&&d.dry_run&&d.current.keys===1);
assert.equal(store.has("st:crypto"),false); // dry run changed nothing
const x=await b.restore(r.id,false); assert(x.ok&&x.match,"summaries match"); assert(x.pre_restore.startsWith("pre:"));
const after=JSON.stringify([...store].sort().filter(([k])=>k!=="snap_status"));
const exp=JSON.stringify(JSON.parse(before).filter(([k])=>k!=="snap_status"));
assert.equal(after,exp,"storage identical after restore"); assert.equal(store.has("junk"),false);
assert.equal(store.get("st:crypto").accounts["1h"].closed.length,50);
assert.equal((await b.restore("snap:nope",false)).ok,false);
// rotation
for(let i=0;i<40;i++){ await kv.put("snap:2026-01-01T00:"+String(i).padStart(2,"0")+":00Z",new ArrayBuffer(1),{metadata:{at:"x"}}); }
await b.snapshot(); assert(([...kvm.keys()].filter(k=>k.startsWith("snap:")).length)<=36);
console.log("restore tests OK");
