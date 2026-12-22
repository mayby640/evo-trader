export default {
  defaults: { atr_breakout_atr_period: 14, atr_breakout_mult: 2 },
  bounds: { atr_breakout_atr_period: [5, 60], atr_breakout_mult: [1, 5] },
  vote(p, x, ind) {
    const period = p.atr_breakout_atr_period;
    const mult = p.atr_breakout_mult;
    const atrArr = ind.atr(x.h, x.l, x.c, period);
    const atr = ind.last(atrArr);
    if (atr === null) return 0;
    const len = x.c.length;
    if (len < period) return 0;
    let recentHigh = -Infinity, recentLow = Infinity;
    for (let i = len - period; i < len; i++) {
      if (x.h[i] > recentHigh) recentHigh = x.h[i];
      if (x.l[i] < recentLow) recentLow = x.l[i];
    }
    const close = x.c[len - 1];
    if (close > recentHigh + mult * atr) return 1;
    if (close < recentLow - mult * atr) return -1;
    return 0;
  }
};
