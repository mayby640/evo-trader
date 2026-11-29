export default {
  defaults: { vol_break_atr_period: 14, vol_break_atr_mult: 1.5, vol_break_vol_sma: 20 },
  bounds: { vol_break_atr_period: [5, 30], vol_break_atr_mult: [0.5, 3], vol_break_vol_sma: [5, 60] },
  vote(p, x, ind) {
    const n = x.c.length;
    const per = p.vol_break_atr_period;
    if (n < per + 2) return 0;
    const atrArr = ind.atr(x.h, x.l, x.c, per);
    const atr = ind.last(atrArr);
    if (atr == null) return 0;
    const prevHigh = x.h[n - 2];
    const prevLow = x.l[n - 2];
    const close = x.c[n - 1];
    const vol = x.v[n - 1];
    const volSmaArr = ind.sma(x.v, p.vol_break_vol_sma);
    const avgVol = ind.last(volSmaArr);
    if (avgVol == null) return 0;
    const mult = p.vol_break_atr_mult;
    if (close > prevHigh + atr * mult && vol > avgVol) return 1;
    if (close < prevLow - atr * mult && vol > avgVol) return -1;
    return 0;
  }
};
