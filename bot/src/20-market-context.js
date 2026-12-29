const NIMP_HORIZON_MS = 3600000, NIMP_MIN_N = 10, NEWS_HALF_LIFE_MS = 45 * 60000, NEWS_KINDS = ["hack", "regulation", "listing", "macro", "general"];
const srcName = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return "unknown"; } };
function srcWeight(r) { // shrinkage toward a small prior: below NIMP_MIN_N measured items a source stays at 0.3; full evidence weight needs 30; "ignored" (0) needs >= 20 items that barely moved price, or direction no better than a coin
  const PRIOR = 0.3; const n = (r && r.n) || 0; if (n < NIMP_MIN_N) return PRIOR; const dn = r.dir_n || 0; let raw;
  if (n >= 20 && (r.moved_n || 0) / n < 0.15) raw = 0; else if (dn < NIMP_MIN_N) raw = PRIOR; else { const acc = ((r.dir_ok || 0) + 3) / (dn + 6); raw = Math.min(1.5, Math.max(0, (acc - 0.5) / 0.15)); }
  const lam = Math.min(1, (n - NIMP_MIN_N) / 20); return rnd(PRIOR * (1 - lam) + raw * lam, 2); }
// ---- scheduled-event calendar (free: Forex Factory weekly JSON mirror), leader filter, correlation cap, filter budget ----
const CAL_URLS = ["https://raw.githubusercontent.com/mayby640/evo-trader/main/docs/data/calendar.json", "https://nfs.faireconomy.media/ff_calendar_thisweek.json", "https://nfs.faireconomy.media/ff_calendar_nextweek.json"]; // first = copy refreshed every 4h by a GitHub Action (the feed rate-limits Worker IPs with 429)
const EV_PRE_MS = 15 * 60000, EV_PAUSE_POST_MS = 5 * 60000, EV_DIR_MS = 30 * 60000; // pause 15 min before until 5 min after; then for 30 min only the side the post-event move confirms
const CRYPTO_EV_RE = /CPI|FOMC|Federal Funds|Fed Chair|Non-Farm|NFP|Unemployment Rate|Interest Rate|PCE|GDP|Powell/i;
export const CORR_CAP = { crypto: 4, forex: 2 }; // same-direction champion positions (open + new this tick) across all accounts in one correlated group
const RULES_V = "r3"; // bump by hand whenever entry rules or filters change; attribution restarts so old and new rules never mix
const FLOOR_MAX_BLOCK = 0.6, FLOOR_MIN_CAND = 40; // soft filters may block at most 60% of the day's qualifying signals; beyond that they only re-weight
function parseCal(arr) { const out = []; for (const e of (Array.isArray(arr) ? arr : [])) { if (!e || e.impact !== "High") continue; const ts = Date.parse(e.date); if (!isFinite(ts)) continue; out.push({ id: String(hash32(e.title + e.country + e.date)), title: String(e.title || "").slice(0, 60), cur: String(e.country || ""), ts }); } return out; }
function evAffects(market, sym, ev) { if (market === "forex") return sym.replace("=X", "").includes(ev.cur); return ev.cur === "USD" && CRYPTO_EV_RE.test(ev.title); }
function eventState(evs, market, sym, now, side, atrFrac) { // -> null (free) | { st: "pre"|"pause"|"dir-wrong"|"dir-ok", ev }
  for (const ev of (evs || [])) { if (!evAffects(market, sym, ev)) continue; const dt = now - ev.ts;
    if (dt >= -EV_PRE_MS && dt < EV_PAUSE_POST_MS) return { st: dt < 0 ? "pre" : "pause", ev };
    if (dt >= EV_PAUSE_POST_MS && dt < EV_PAUSE_POST_MS + EV_DIR_MS) { const px = ev.px && ev.px[sym], mid = ev.mid && ev.mid[sym]; if (!px || !mid) continue; const mv = mid / px - 1; if (Math.abs(mv) < 0.3 * atrFrac) continue; /* no clear direction yet: allow */ return { st: Math.sign(mv) === side ? "dir-ok" : "dir-wrong", ev }; } } return null; }
function leaderMood(st, market, now) { if (market === "crypto") return moodOf(st, "BTCUSDT", now); let sum = 0, n = 0; for (const sy of FOREX_SYMBOLS) { if (!sy.includes("USD")) continue; const m = moodOf(st, sy, now); if (m === null) continue; sum += (sy.startsWith("USD") ? 1 : -1) * m; n++; } return n ? sum / n : null; }
function usdSign(sym) { return sym.startsWith("USD") ? 1 : (sym.includes("USD") ? -1 : 0); }
function effMood(st, sym, now, market) { const own = moodOf(st, sym, now); const L = leaderMood(st, market, now); const beta = (st.meta && st.meta.tune && st.meta.tune.beta) || 0.5; let term = 0; if (L !== null) { if (market === "crypto") term = sym === "BTCUSDT" ? 0 : beta * L; else term = beta * usdSign(sym) * L; } if (own === null && term === 0) return null; return rnd(Math.max(-1, Math.min(1, (own || 0) + term)), 2); }
// fear & greed (user request 2026-12-03): crypto-only, market-wide sentiment, normalized -1..1; null when stale (>36h) or forex
function effFng(st, now, market) { if (market !== "crypto") return null; const f = st.fng; if (!f || typeof f.v !== "number" || now - f.at > 36 * 3600000) return null; return rnd(Math.max(-1, Math.min(1, (f.v - 50) / 50)), 2); }
function corrGroup(market, sym, side) { if (market === "crypto") return "c:" + side; const u = usdSign(sym); return u ? "usd:" + (u * side) : "s:" + sym + side; }
function floorOk(fday) { return !(fday.cand >= FLOOR_MIN_CAND && fday.blk / fday.cand > FLOOR_MAX_BLOCK); }
// one pure decision for a technical entry candidate: returns {ok, f (filter that blocked), mult, bypass}
function entryFilters(o) { const { g, side, mood, evs, market, sym, now, atrFrac, fday, used, boost } = o; const na = newsAdj(g, side, mood, boost); if (o.costp > 0 && o.tgt < costMult(g.tf, o.cmult) * o.costp) return { ok: false, f: "cost", mult: 1, na, es: null, grp: corrGroup(market, sym, side) }; const es = eventState(evs, market, sym, now, side, atrFrac); const grp = corrGroup(market, sym, side);
  let f = null; if (na.veto) f = "news"; else if (es && (es.st === "pre" || es.st === "pause" || es.st === "dir-wrong")) f = "event"; else if ((used[grp] || 0) >= (o.ccap || CORR_CAP[market])) f = "corr";
  const soft = floorOk(fday); if (f && !soft) return { ok: true, f: null, bypass: f, mult: na.mult * (f === "news" ? 0.5 : 1), na, es, grp };
  if (f) return { ok: false, f, mult: na.mult, na, es, grp }; return { ok: true, f: null, mult: na.mult * (es && es.st === "dir-ok" ? 1.2 : 1), na, es, grp }; }
function ctxTags(c) { if (!c) return []; const t = []; const hasN = c.m !== null && c.m !== undefined && Math.abs(c.nr || 0) >= 0.15; t.push(!hasN ? "news:none" : (c.nr > 0 ? "news:agree" : "news:against")); if (hasN && c.ns) { t.push("src:" + c.ns.src); t.push("kind:" + c.ns.k); } t.push("event:" + (c.ev || "none")); t.push(c.lw !== null && c.lw !== undefined && Math.abs(c.lw) >= 0.15 ? (c.lw > 0 ? "leader:with" : "leader:against") : "leader:none"); t.push("tech:" + (c.agr >= 5 ? "5+" : c.agr)); return t; }
const MOOD_MAX_AGE_MS = 3 * 3600000;
function moodOf(st, sym, now) { const m = st && st.news && st.news.mood && st.news.mood[sym]; if (!m || typeof m.s !== "number" || now - m.ts > MOOD_MAX_AGE_MS) return null; return m.s; }
function curAtr(kl, p = 14) { const a = last(atr(kl.map(k => k.h), kl.map(k => k.l), kl.map(k => k.c), p)); return a || kl[kl.length - 1].c * 0.01; }

// ---------- forex constants (port of bot/costs.py) ----------
const FOREX_SYMBOLS = ["EURUSD=X","GBPUSD=X","USDJPY=X","AUDUSD=X","USDCAD=X","USDCHF=X","NZDUSD=X","EURGBP=X","EURJPY=X","GBPJPY=X","AUDJPY=X","EURAUD=X"];
const FX_SPREAD = {"EURUSD=X":0.8,"GBPUSD=X":1.2,"USDJPY=X":0.8,"AUDUSD=X":1.0,"USDCAD=X":1.4,"USDCHF=X":1.4,"NZDUSD=X":1.6,"EURGBP=X":1.6,"EURJPY=X":1.5,"GBPJPY=X":1.8,"AUDJPY=X":1.3,"EURAUD=X":1.8};
const FX_SWAP = {"EURUSD=X":[-0.55,-0.15],"GBPUSD=X":[-0.45,-0.25],"USDJPY=X":[-0.35,-0.55],"AUDUSD=X":[-0.35,-0.25],"USDCAD=X":[-0.25,-0.45],"USDCHF=X":[0.10,-0.65],"NZDUSD=X":[-0.25,-0.35],"EURGBP=X":[-0.35,-0.25],"EURJPY=X":[0.15,-0.55],"GBPJPY=X":[0.20,-0.70],"AUDJPY=X":[0.10,-0.40],"EURAUD=X":[-0.50,0.10]};
const FX_SLIP_IN = 0.2, FX_SLIP_OUT = 0.5;
const YAHOO = {"15m":["15m","5d"],"1h":["1h","3mo"],"4h":["1h","3mo"],"1d":["1d","2y"]};
const pipSize = sym => /JPY/.test(sym) ? 0.01 : 0.0001;
function marketOpen(market, when) { if (market !== "forex") return true; const d = new Date(when); const wd = d.getUTCDay(), h = d.getUTCHours(); if (wd === 6) return false; if (wd === 5 && h >= 21) return false; if (wd === 0 && h < 22) return false; return true; }
function rolloversCrossed(opened, closed) { let a = Date.parse(opened), b = Date.parse(closed); if (!(b > a)) return 0; let n = 0, cur = a;
  for (let i = 0; i < 400; i++) { const d = new Date(cur); let ro = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 21); if (ro <= cur) ro += 86400000; if (ro > b) break; n += new Date(ro).getUTCDay() === 3 ? 3 : 1; cur = ro; } return n; }
function fxSwapUsd(sym, side, qty, entry, nights) { if (!nights || !entry) return 0; const sw = FX_SWAP[sym] || [-0.5, -0.5]; const pips = (side === 1 ? sw[0] : sw[1]) * nights; return rnd(qty * (pips * pipSize(sym) / entry), 4); }
function fxEntryFill(sym, side, mid) { return mid + side * ((FX_SPREAD[sym] || 1.5) * pipSize(sym) / 2 + FX_SLIP_IN * pipSize(sym)); }
function fxExitFill(sym, side, mid) { return mid - side * ((FX_SPREAD[sym] || 1.5) * pipSize(sym) / 2 + FX_SLIP_OUT * pipSize(sym)); }
const exitFillM = (market, sym, side, q) => market === "forex" ? fxExitFill(sym, side, q.mid) : exitFill(side, q);
// cost gate: round-trip cost (spread + slippage + fees both sides) as a fraction of price, and the minimum reward/cost ratio a trade must offer.
// Arithmetic, not a fitted number: with target ~ stop, break-even win rate is 0.5 + cost/(2*target); at 4x it is ~0.62, at 1x it is unreachable.
const COST_MULT = 4;
function costMult(tf, cm) { return (tf === "5m" || tf === "15m") ? Math.max(8, cm || COST_MULT) : (cm || COST_MULT); } // 5m/15m: target must be at least 8x the round-trip cost
function roundTripCost(market, sym, side, q) { const ef = entryFillM(market, sym, side, q), xf = exitFillM(market, sym, side, q); return Math.max(0, side * (ef - xf) / q.mid) + (market === "forex" ? 0 : 2 * FEE); }
const entryFillM = (market, sym, side, q) => market === "forex" ? fxEntryFill(sym, side, q.mid) : entryFill(side, q);

// ---------- evolution (port of bot/evolution.py + genome.mutate, seeded RNG so it runs inside the Worker) ----------
