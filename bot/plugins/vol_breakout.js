export default {
  defaults: { vol_breakout_atr_period: 14, vol_breakout_atr_mult: 1.5, vol_breakout_vol_period: 20, vol_breakout_vol_mult: 2 },
  bounds: {
    vol_breakout_atr_period: [5, 30],
    vol_breakout_atr_mult: [0.5, 3],
    vol_breakout_vol_period: [5, 60],
    vol_breakout_vol_mult: [1, 5]
  },
  vote(p, x, ind) {
    const atr = ind.atr(x.h, x.l, x.c, p.vol_breakout_atr_period);
    const volSma = ind.sma(x.v, p.vol_breakout_vol_period);
    const lastClose = ind.last(x.c);
    const lastHigh = ind.last(x.h);
    const lastLow = ind.last(x.l);
    const lastVol = ind.last(x.v);
    if (atr === null || volSma === null || lastClose === null || lastVol === null) return 0;
    const upLevel = lastClose + atr * p.vol_breakout_atr_mult;
    const dnLevel = lastClose - atr * p.vol_breakout_atr_mult;
    const volOk = lastVol > volSma * p.vol_breakout_vol_mult;
    if (volOk && lastHigh > upLevel) return 1;
    if (volOk && lastLow < dnLevel) return -1;
    return 0;
  }
};
