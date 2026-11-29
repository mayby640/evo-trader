// Paginated public klines (Binance data API): walks backwards with endTime, dedupes, sorts ascending, keeps CLOSED candles only.
// One request returns at most 1000 candles, so deeper history (2-3 years on 4h, months on 15m) needs paging.
export const MS = { "5m": 300000, "15m": 900000, "1h": 3600000, "4h": 14400000, "1d": 86400000 };
// how many candles each timeframe should reach (about 21 days on 5m, 83 days on 15m, 333 days on 1h, 1000 days on 4h, 1000 days on 1d)
export const CANDLES = { "5m": 6000, "15m": 8000, "1h": 8000, "4h": 6000, "1d": 1000 };
const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function getKlines(host, symbol, tf, total = CANDLES[tf], { fetchFn = fetch, now = Date.now(), pause = 120, retries = 4 } = {}) {
  const ms = MS[tf]; if (!ms) throw new Error("unknown tf " + tf);
  const all = new Map(); let end = now;
  while (all.size < total + 2) {
    const url = `${host}/api/v3/klines?symbol=${symbol}&interval=${tf}&limit=1000&endTime=${end}`; let rows = null;
    for (let k = 0; k <= retries && rows === null; k++) {
      const r = await fetchFn(url);
      if (r.status === 429 || r.status === 418 || r.status >= 500) { await sleep(pause * 8 * 2 ** k); continue; }
      if (!r.ok) throw new Error(symbol + " " + tf + " " + r.status);
      rows = await r.json(); }
    if (rows === null) throw new Error(symbol + " " + tf + " rate-limited");
    if (!rows.length) break;
    for (const k of rows) all.set(+k[0], { t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] });
    const first = +rows[0][0]; if (!(first < end)) break; end = first - 1;
    if (rows.length < 1000) break; // reached the start of this symbol's history
    if (pause) await sleep(pause); }
  const arr = [...all.values()].sort((a, b) => a.t - b.t).filter(k => k.t + ms <= now); // an unclosed candle never enters the data
  return arr.slice(-total);
}
// one shared cache per (symbol, tf) so every genome on a timeframe reuses the same download
export function makeLoader(host, opts = {}) { const cache = new Map(); return (symbol, tf, total = CANDLES[tf]) => { const k = symbol + "|" + tf + "|" + total; if (!cache.has(k)) cache.set(k, getKlines(host, symbol, tf, total, opts)); return cache.get(k); }; }
