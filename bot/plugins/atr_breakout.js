export default {
  defaults: { atr_breakout_atr_period: 14, atr_breakout_mult: 2 },
  bounds: { atr_breakout_atr_period: [5, 60], atr_breakout_mult: [1, 5] },
  vote(p, x, ind) {
    // Compute ATR series
    const atr = ind.atr(x.h, x.l, x.c, p.atr_breakout_atr_period);
    const curATR = ind.last(atr);
    if (curATR === null) return 0;

    const curClose = ind.last(x.c);
    const prevHigh = ind.last(x.h.slice(0, -1));
    const prevLow = ind.last(x.l.slice(0, -1));
    if (curClose === null || prevHigh === null || prevLow === null) return 0;

    // Breakout up
    if (curClose > prevHigh + p.atr_breakout_mult * curATR) return 1;
    // Breakout down
    if (curClose < prevLow - p.atr_breakout_mult * curATR) return -1;
    return 0;
  }
};
