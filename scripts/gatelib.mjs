// Pure helpers for the backtest gate and the timeframe scoreboard (no network, unit-tested in bot/tests/gate-tests.mjs).
// gateVerdicts: items = [{ id, n, mean, p }] (holdout trades, net mean %, p-value vs the WORST of random/short/long baselines).
//   unknown: fewer than minN trades; fail: net mean <= 0, or p >= failP; pass: survives Benjamini-Hochberg FDR control over EVERY genome tested
//   (M = all genomes with >= minN trades), so testing more genomes makes a pass harder; weak: positive but not significant after the correction.
export function gateVerdicts(items, { q = 0.1, minN = 30, failP = 0.5 } = {}) {
  const out = {}, cands = []; const M = items.filter(x => x.n >= minN && x.mean !== null && x.mean !== undefined).length;
  for (const x of items) {
    if (!(x.n >= minN) || x.mean === null || x.mean === undefined) out[x.id] = "unknown";
    else if (x.mean <= 0) out[x.id] = "fail";
    else if (x.p === null || x.p === undefined) out[x.id] = "unknown";
    else if (x.p >= failP) out[x.id] = "fail";
    else { out[x.id] = "weak"; cands.push(x); } }
  cands.sort((a, b) => a.p - b.p); let k = 0; cands.forEach((x, i) => { if (x.p <= q * (i + 1) / Math.max(1, M)) k = i + 1; });
  for (let i = 0; i < k; i++) out[cands[i].id] = "pass";
  return out;
}
// multi-window holdout (EVOQUANT/LdP parity, user 2026-12-02): one OOS split is one near-meaningless draw, so the gate
// evaluates nested chronological holdouts (last 60/40/20%) and any sufficiently-sampled window with net mean <= 0 fails the
// genome outright (a regime-dependent "winner" is a loser waiting for its regime). fail/unknown pass through unchanged.
export function applyWindows(verdict, windows, { minN = 30 } = {}) {
  if (verdict === "fail" || verdict === "unknown") return verdict;
  const ws = (windows || []).filter(w => w && w.n >= minN && w.mean !== null && w.mean !== undefined);
  if (ws.some(w => w.mean <= 0)) return "fail";
  return verdict;
}
// scoreboard: experimental timeframes (5m, 15m) keep their own win/loss counter, apart from the main ones.
export const TIER = { "5m": "experimental", "15m": "experimental", "1h": "main", "4h": "main", "1d": "main" };
export const READY_TRADES = 100;
const key = t => [t.symbol, t.opened, t.closed].join("|");
export function updateBoard(prev, closedByTf, gate, follows) {
  const board = { tfs: {} };
  for (const tf of Object.keys(TIER)) {
    const p = Object.assign({ wins: 0, losses: 0, trades: 0, net_pct: 0, last_closed: "", keys_at_last: [] }, prev && prev.tfs && prev.tfs[tf]);
    const list = (closedByTf[tf] || []).slice().sort((a, b) => String(a.closed).localeCompare(String(b.closed)));
    for (const t of list) { const c = String(t.closed || ""), k = key(t);
      if (c > p.last_closed || (c === p.last_closed && !p.keys_at_last.includes(k))) {
        p.trades++; if (t.pnl > 0) p.wins++; else p.losses++; p.net_pct = +(p.net_pct + (+t.pnl_pct || 0)).toFixed(3);
        if (c > p.last_closed) { p.last_closed = c; p.keys_at_last = []; } p.keys_at_last.push(k); } }
    const gv = (gate && gate.genomes && follows && gate.genomes[follows[tf]] || {}).verdict || "unknown";
    const status = p.trades < READY_TRADES ? "جمع بيانات" : p.net_pct <= 0 ? "سلبي" : gv !== "pass" ? "إيجابي لكن البوابة لم تؤكد" : "مرشح";
    board.tfs[tf] = Object.assign(p, { tier: TIER[tf], win_rate: p.trades ? +(p.wins / p.trades).toFixed(3) : null, progress: p.trades + "/" + READY_TRADES, champion_gate: gv, status }); }
  board.real_money_ready = Object.keys(TIER).filter(tf => TIER[tf] === "main").every(tf => board.tfs[tf].status === "مرشح");
  return board;
}
