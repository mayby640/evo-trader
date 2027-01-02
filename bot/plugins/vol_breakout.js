export default {
  defaults: { vol_breakout_mult: 2, vol_breakout_vol_factor: 1.5 },
  bounds: { vol_breakout_mult: [1,5], vol_breakout_vol_factor: [1,3] },
  vote(p, x, ind) {
    const mult = p.vol_breakout_mult;
    const volFactor = p.vol_breakout_vol_factor;
    const atr = ind.atr(x.h, x.l, x.c, 14);
    const lastATR = ind.last(atr);
    if (lastATR === null) return 0;
    const lastClose = ind.last(x.c);
    const upper = lastClose + mult * lastATR;
    const lower = lastClose - mult * lastATR;
    const volAvgArr = ind.sma(x.v, 20);
    const volAvg = ind.last(volAvgArr);
    const curVol = ind.last(x.v);
    if (volAvg === null || curVol === null) return 0;
    if (lastClose > upper && curVol > volAvg * volFactor) return 1;
    if (lastClose < lower && curVol > volAvg * volFactor) return -1;
    return 0;
  }
};
