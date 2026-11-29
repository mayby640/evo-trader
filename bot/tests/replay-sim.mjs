// Replay on real Binance.US 1h klines with SYNTHETIC pessimistic news mood + synthetic USD event windows.
// Answers: how many technical entries would the new soft filters have blocked vs the old bot (news veto only)?
import {signal,curAtr,entryFilters,randomGenome,effMood,floorOk} from "./worker.mjs";
const SY=["BTCUSDT","ETHUSDT","BNBUSDT","SOLUSDT","XRPUSDT","DOGEUSDT","ADAUSDT","LINKUSDT"];
let seed=7; const R=()=>{seed=(seed*1664525+1013904223)>>>0; return seed/4294967296;};
const K={}; for(const s of SY){ const j=await (await fetch(`https://api.binance.us/api/v3/klines?symbol=${s}&interval=1h&limit=1000`)).json(); K[s]=j.map(k=>({t:k[0],o:+k[1],h:+k[2],l:+k[3],c:+k[4],v:+k[5]})); }
const N=Math.min(...SY.map(s=>K[s].length)); const genomes=[]; for(let i=0;i<20;i++) genomes.push(randomGenome(R,"1h","g"+i));
// synthetic mood: BTC leader mood regime flips; own news on 25% of bars; PESSIMISTIC: 35% of bars negative-leaning
const moodSeries={}; for(const s of SY){ let m=0; moodSeries[s]=[]; for(let i=0;i<N;i++){ if(R()<0.08) m=R()<0.35?-(0.4+R()*0.5):(R()<0.5?0:0.3+R()*0.5); moodSeries[s].push(R()<0.25?m:null);} }
const evHours=[]; for(let d=0;d<N/24;d++) if(R()<0.28) evHours.push(Math.floor(d*24+12+R()*6)); // ~2 USD high-impact events per week
const t0=K[SY[0]][0].t;
const tally={base_cand:0,old_taken:0,new_taken:0,blocked:{news:0,event:0,corr:0},bypass:0,days:0}; let fday={cand:0,blk:0}; let dayNo=-1;
const bars=[]; for(let i=100;i<N;i++){
  if(Math.floor(i/24)!==dayNo){dayNo=Math.floor(i/24); fday={cand:0,blk:0}; tally.days++;}
  const now=K[SY[0]][i].t+3600000; const evs=evHours.map(h=>({id:String(h),title:"CPI",cur:"USD",ts:t0+h*3600000,px:{},mid:{}}));
  for(const ev of evs){ for(const s of SY){ const ei=Math.round((ev.ts-t0)/3600000); if(ei<N){ev.px[s]=K[s][ei].o; ev.mid[s]=K[s][Math.min(N-1,ei+1)].c;} } }
  for(const [gi,g] of genomes.entries()){ const used={}; const st0={news:{mood:{}}}; for(const s of SY){ const v=moodSeries[s][i]; if(v!==null) st0.news.mood[s]={s:v,ts:now}; }
    for(const s of SY){ const kl=K[s].slice(i-99,i+1); const own=moodSeries[s][i];
      const [sd0]=signal(g,kl,kl,own===null?null:own); if(sd0===null) continue;
      const m=effMood(st0,s,now,"crypto"); const [sd,score]=signal(g,kl,kl,m); // new bot: leader-adjusted mood
      tally.base_cand++; // technical+own-news candidate under the old bot
      const oldVeto=entryFilters({g,side:sd0,mood:own,evs:[],market:"crypto",sym:s,now,atrFrac:0.01,fday:{cand:0,blk:0},used:{},boost:0.5}); if(oldVeto.ok) tally.old_taken++;
      if(sd===null) { fday.cand++; fday.blk++; tally.blocked.news++; continue; }
      fday.cand++; const fr=entryFilters({g,side:sd,mood:m,evs,market:"crypto",sym:s,now,atrFrac:curAtr(kl)/kl[kl.length-1].c,fday,used,boost:0.5});
      if(!fr.ok){fday.blk++; tally.blocked.news+=fr.f==="news"; tally.blocked.event+=fr.f==="event"; tally.blocked.corr+=fr.f==="corr"; continue;}
      if(fr.bypass){tally.bypass++;} used[fr.grp]=(used[fr.grp]||0)+1; tally.new_taken++; } } }
tally.note="synthetic pessimistic news (35% negative regimes, 25% of bars carry news, ~2 USD events/week); real prices; 20 random 1h genomes; 8 crypto symbols; ~"+Math.round(N/24)+" days";
tally.new_vs_old_pct=Math.round(100*tally.new_taken/Math.max(1,tally.old_taken)); console.log(JSON.stringify(tally,null,1));
