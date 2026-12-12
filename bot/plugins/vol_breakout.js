export default {
  defaults: { VOL_BREAKOUT_param: 20 },
  bounds: { VOL_BREAKOUT_param: [5, 60] },
  vote(p, x, ind) {
    const period = p.VOL_BREAKOUT_param;
    const c = x.c, h = x.h, l = x.l, v = x.v;
    if (c.length < period + 2) return 0;
    const atrArr = ind.atr(h, l, c, period);
    const atr = ind.last(atrArr);
    if (atr == null) return 0;
    const lastClose = c[c.length - 1];
    const prevClose = c[c.length - 2];
    const avgVolArr = ind.sma(v, period);
    const avgVol = ind.last(avgVolArr);
    const curVol = v[v.length - 1];
    if (avgVol == null) return 0;
    const mult = 1.5;
    const upper = prevClose + mult * atr;
    const lower = prevClose - mult * atr;
    if (curVol > avgVol && lastClose > upper) return 1;
    if (curVol > avgVol && lastClose < lower) return -1;
    return 0;
  }
};
