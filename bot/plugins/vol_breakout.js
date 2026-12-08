export default {
  defaults: { vol_breakout_period: 20, vol_breakout_mult: 2 },
  bounds: { vol_breakout_period: [5, 60], vol_breakout_mult: [1, 4] },
  vote(p, x, ind) {
    const period = p.vol_breakout_period;
    const mult = p.vol_breakout_mult;
    const atrArr = ind.atr(x.h, x.l, x.c, period);
    const atr = ind.last(atrArr);
    const lastClose = ind.last(x.c);
    if (atr === null || lastClose === null) return 0;
    const upper = lastClose + mult * atr;
    const lower = lastClose - mult * atr;
    if (lastClose > upper) return 1;
    if (lastClose < lower) return -1;
    return 0;
  }
};
