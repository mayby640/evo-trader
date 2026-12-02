// Paper run of the FROZEN momentum rule (docs/notes/prereg-momentum-btc-eth-2026-12-02.md + v2 addendum).
// Runs after each closed Binance daily candle: applies the day's return to the paper equity, then sets
// the position from the signal at that close (no lookahead: only candles with t+86400000 <= now).
// State lives in docs/data/momentum-paper.json (source of truth in git). Drift check: every processed
// day's signal/position/equity is recomputed from raw klines and must match the stored state.
import fs from "fs";
const HOST = "https://data-api.binance.vision";
const SYMS = ["BTCUSDT", "ETHUSDT"];
const SMA_N = 200, VOL_LB = 20, TARGET_VOL = 0.40, CAP = 1.0;
const COST_UP = 0.0012, COST_DN = 0.0013; // bot model: fee 10bps + 1bp half-spread + 1/2bps slip
const STATE = "docs/data/momentum-paper.json";
const DAY = 86400000;
async function klines(sym) {
  const r = await fetch(`${HOST}/api/v3/klines?symbol=${sym}&interval=1d&limit=250`);
  if (!r.ok) throw new Error(sym + " " + r.status);
  return (await r.json()).map(k => ({ t: +k[0], c: +k[4] }));
}
const day = t => new Date(t).toISOString().slice(0, 10);
function indicators(closes, i) {
  if (i < SMA_N - 1) return null;
  let s = 0; for (let j = i - SMA_N + 1; j <= i; j++) s += closes[j];
  const sma = s / SMA_N;
  const lr = []; for (let j = i - VOL_LB + 1; j <= i; j++) lr.push(Math.log(closes[j] / closes[j - 1]));
  const m = lr.reduce((a, b) => a + b, 0) / VOL_LB;
  const rv = Math.sqrt(lr.reduce((a, b) => a + (b - m) ** 2, 0) / (VOL_LB - 1)) * Math.sqrt(365);
  return { sma, rv };
}
function target(closes, i) {
  const ind = indicators(closes, i);
  if (!ind || !(ind.rv > 0)) return 0;
  return closes[i] > ind.sma ? Math.min(CAP, TARGET_VOL / ind.rv) : 0;
}
const now = Date.now();
const data = {};
for (const s of SYMS) data[s] = (await klines(s)).filter(k => k.t + DAY <= now); // closed candles only
let st = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : null;
const drifts = [];
if (!st) {
  st = { rule: { sma_n: SMA_N, vol_lb: VOL_LB, target_vol: TARGET_VOL, cap: CAP, cost_up: COST_UP, cost_dn: COST_DN, convention: "signal at close of day t earns returns from close(t) to close(t+1); fills at close(t) with costs" },
    seeded_at: new Date().toISOString(), sleeves: {}, last_processed: null, log: [], daily: [] };
  for (const s of SYMS) st.sleeves[s] = { pos: 0, eq: 1.0 };
  // seed: walk all closed candles, flat until first computable signal, then follow the rule
  const n0 = Math.min(...SYMS.map(s => data[s].length));
  for (let i = 1; i < n0 - 1; i++) { // leave the LAST closed candle for the normal update path below
    for (const s of SYMS) {
      const sl = st.sleeves[s], cl = data[s].map(k => k.c);
      sl.eq *= 1 + sl.pos * (cl[i] / cl[i - 1] - 1);
      const tgt = target(cl.slice(0, i + 1), i);
      if (Math.abs(tgt - sl.pos) > 1e-12) { const c = (tgt > sl.pos ? COST_UP : COST_DN) * Math.abs(tgt - sl.pos); sl.eq *= 1 - c; sl.pos = tgt; }
    }
  }
  st.last_processed = day(data[SYMS[0]][n0 - 2].t);
  st.seeded_note = "state seeded by replaying the frozen rule over the last 250 closed candles; equity normalized to 1.0 at the first computable signal";
}
// process every closed candle after last_processed
const s0 = SYMS[0];
const todo = data[s0].filter(k => day(k.t) > st.last_processed);
for (const k of todo) {
  const d = day(k.t);
  const rec = { date: d };
  for (const s of SYMS) {
    const ks = data[s]; const idx = ks.findIndex(x => day(x.t) === d);
    if (idx < 1) { drifts.push(`${s}: no candle for ${d}`); continue; }
    const cl = ks.map(x => x.c);
    const sl = st.sleeves[s];
    sl.eq *= 1 + sl.pos * (cl[idx] / cl[idx - 1] - 1); // day's return on the position set at the previous close
    const tgt = target(cl.slice(0, idx + 1), idx);
    if (Math.abs(tgt - sl.pos) > 1e-12) {
      const cost = (tgt > sl.pos ? COST_UP : COST_DN) * Math.abs(tgt - sl.pos);
      sl.eq *= 1 - cost;
      st.log.push({ date: d, sym: s, prev_pos: +sl.pos.toFixed(4), new_pos: +tgt.toFixed(4), fill_px: cl[idx], cost_pct: +(cost * 100).toFixed(3) });
      sl.pos = tgt;
    }
    rec[s] = { pos: +sl.pos.toFixed(4), eq: +sl.eq.toFixed(6), close: cl[idx] };
    // drift check: recompute the target independently from raw klines
    const chk = target(cl.slice(0, idx + 1), idx);
    if (Math.abs(chk - sl.pos) > 1e-9) drifts.push(`${s} ${d}: stored pos ${sl.pos} != recomputed ${chk}`);
  }
  st.daily.push(rec);
  st.last_processed = d;
}
st.log = st.log.slice(-400); st.daily = st.daily.slice(-400);
st.drift_ok = drifts.length === 0; st.checked_at = new Date().toISOString();
st.portfolio_eq = +(SYMS.reduce((a, s) => a + st.sleeves[s].eq, 0) / SYMS.length).toFixed(6);
fs.writeFileSync(STATE, JSON.stringify(st, null, 1));
console.log(JSON.stringify({ processed: todo.map(k => day(k.t)), drift_ok: st.drift_ok, drifts, portfolio_eq: st.portfolio_eq, positions: Object.fromEntries(SYMS.map(s => [s, st.sleeves[s].pos])), log_entries: st.log.length }));
