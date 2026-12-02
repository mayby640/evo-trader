export default {
  defaults: { atr_breakout_atr_period: 14, atr_breakout_mult: 2 },
  bounds: { atr_breakout_atr_period: [5, 60], atr_breakout_mult: [1, 5] },
  vote(p, x, ind) {
    const per = p.atr_breakout_atr_period;
    const mult = p.atr_breakout_mult;
    const atr = ind.atr(x.h, x.l, x.c, per);
    if (atr === null) return 0;
    // recent high/low over the same period
    let high = -Infinity, low = Infinity;
    for (let i = x.h.length - per; i < x.h.length; i++) {
      const h = x.h[i];
      const l = x.l[i];
      if (h === null || l === null) return 0;
      if (h > high) high = h;
      if (l < low) low = l;
    }
    const lastClose = ind.last(x.c);
    if (lastClose === null) return 0;
    const up = high + atr * mult;
    const down = low - atr * mult;
    if (lastClose > up) return 1;
    if (lastClose < down) return -1;
    return 0;
  }
};
