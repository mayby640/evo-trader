export default {
  defaults: { vwap_reversion_period: 20 },
  bounds: { vwap_reversion_period: [5, 60] },
  vote(p, x, ind) {
    /* x = {c,h,l,v} arrays of closes/highs/lows/volumes (oldest first); return 1 (buy), -1 (sell) or 0 */
    const period = p.vwap_reversion_period;
    const c = x.c, v = x.v;
    if (c.length < period) return 0;
    let sumPV = 0, sumV = 0;
    for (let i = c.length - period; i < c.length; i++) {
      sumPV += c[i] * v[i];
      sumV += v[i];
    }
    if (sumV === 0) return 0;
    const vwap = sumPV / sumV;
    const lastClose = c[c.length - 1];
    const threshold = 0.015;
    if (lastClose < vwap * (1 - threshold)) return 1;
    if (lastClose > vwap * (1 + threshold)) return -1;
    return 0;
  }
};
