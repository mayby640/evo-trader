export default {
  defaults: { vol_breakout_period: 20 },
  bounds: { vol_breakout_period: [5, 60] },
  vote(p, x, ind) {
    const period = p.vol_breakout_period;
    const atr = ind.atr(x.h, x.l, x.c, period);
    if (atr === null) return 0;
    const recentHigh = Math.max(...x.h.slice(-period));
    const recentLow = Math.min(...x.l.slice(-period));
    const close = ind.last(x.c);
    if (close === null) return 0;
    if (close > recentHigh + atr) return 1;
    if (close < recentLow - atr) return -1;
    return 0;
  }
};
