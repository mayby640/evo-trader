import assert from 'node:assert/strict';
import { Bot } from './worker.mjs';
const mem = new Map();
const bot = new Bot({storage:{get:async k=>mem.get(k),put:async(k,v)=>mem.set(k,v)}}, {});
const accounts = {'5m':{closed:[]}, '1h':{closed:[]}};
const g = {id:'champ5', stop_atr:2,target_atr:3,size_pct:0.05,max_hold_h:2,trail:false};
const st = {follows:{'5m':g.id,'1h':'champ1'},accounts,genomes:{'5m':g},meta:{}};
const t0 = Date.parse('2026-12-16T10:00:00Z');
const symbols = Array.from({length:64},(_,i)=>`ASSET${i}USDT`);
const quotes = Object.fromEntries(symbols.map(s=>[s,{mid:100,bid:99.99,ask:100.01}]));
const candles = Array.from({length:40},()=>({o:100,h:103,l:97,c:100,v:1}));
let calls=0;
const kfn = async()=>{ calls++; return candles; };
await bot.randBaseline(st,{},'crypto',quotes,t0,new Date(t0).toISOString(),{},kfn,symbols,true,false,{});
assert.ok(mem.get('rbsum:crypto').tfs['5m']);
assert.equal(calls,0,'initialization must not backfill or open');
await bot.randBaseline(st,{},'crypto',quotes,t0+300000,new Date(t0+300000).toISOString(),{},kfn,symbols,true,false,{},()=>false);
assert.equal(calls,0,'5m must honor global subrequest headroom');
await bot.randBaseline(st,{},'crypto',quotes,t0+600000,new Date(t0+600000).toISOString(),{},kfn,symbols,true,false,{});
assert.ok(calls>0 && calls<=4,'5m must share the existing four-fetch cap');
assert.ok(mem.get('rb:crypto').accts['5m'].positions.length>0,'5m opens only its own paper baseline positions after a fresh candle');
assert.deepEqual(accounts,{'5m':{closed:[]},'1h':{closed:[]}},'champion accounts are untouched');
await bot.randBaseline(st,{},'forex',quotes,t0,new Date(t0).toISOString(),{},kfn,symbols,true,true,{});
assert.ok(!mem.get('rbsum:forex').tfs['5m']);
console.log('5m random paper baseline tests OK');

// Trial retirement stops new shadow entries without disposing of any positions or history.
{
  const remaining=['nnf-5m-0','nnf-1h-0','nnf-4h-0','nnf-1d-0'];
  const other={id:'other-genome',tf:'1h'};
  const champion={id:'champion',tf:'1h'};
  const old=remaining.map(id=>({id,tf:id.split('-')[1]}));
  const account={balance:1000,positions:[{id:'existing-position'}],closed:[{pnl:-1}]};
  const oldShadow=Object.fromEntries([...old,{id:'nnf-15m-0',tf:'15m'}].map(g=>[g.id,{id:g.id,tf:g.tf,g,acct:structuredClone(account),retired:g.id==='nnf-15m-0'}]));
  const state={follows:{'1h':'champion'},accounts:Object.fromEntries(['5m','1h','4h','1d'].map(tf=>[tf,structuredClone(account)])),meta:{nn_seeded:true},gpop:[champion,other,...old],pop:[other,...old]};
  const book=structuredClone(state.accounts);
  await bot.genomes(state,'crypto',t0);
  bot.syncSh(oldShadow,state,'crypto');
  assert.deepEqual(state.gpop.map(g=>g.id),['champion','other-genome']);
  assert.deepEqual(state.pop.map(g=>g.id),['other-genome']);
  assert.deepEqual(state.accounts,book);
  for(const id of [...remaining,'nnf-15m-0']) {
    assert.equal(oldShadow[id].retired,true);
    assert.deepEqual(oldShadow[id].acct,account);
  }
  assert.deepEqual(state.change_log[0].retired,remaining);
  await bot.genomes(state,'crypto',t0+60000);
  assert.equal(state.change_log.length,1,'no re-seed or repeated retirement');
}
console.log('nnf retirement continuity tests OK');
