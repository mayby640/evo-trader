export default {
  defaults: {
    atr_vol_breakout_period: 14,
    atr_vol_breakout_mult: 1.5,
    atr_vol_breakout_vol_factor: 1.2
  },
  bounds: {
    atr_vol_breakout_period: [5, 60],
    atr_vol_breakout_mult: [0.5, 3],
    atr_vol_breakout_vol_factor: [1, 3]
  },
  vote(p, x, ind) {
    const per = p.atr_vol_breakout_period;
    const mult = p.atr_vol_breakout_mult;
    const vf = p.atr_vol_breakout_vol_factor;
    const len = x.c.length;
    if (len < per + 2) return 0;
    const curClose = x.c[len - 1];
    const prevHigh = x.h[len - 2];
    const prevLow = x.l[len - 2];
    const curVol = x.v[len - 1];
    const atrArr = ind.atr(x.h, x.l, x.c, per);
    const curAtr = ind.last(atrArr);
    if (curAtr === null) return 0;
    const volSmaArr = ind.sma(x.v, per);
    const avgVol = ind.last(volSmaArr);
    if (avgVol === null) return 0;
    const volOk = curVol > avgVol * vf;
    if (curClose > prevHigh + mult * curAtr && volOk) return 1;
    if (curClose < prevLow - mult * curAtr && volOk) return -1;
    return 0;
  }
};
