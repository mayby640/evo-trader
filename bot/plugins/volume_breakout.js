export default {
  defaults: { volume_breakout_lookback: 20, volume_breakout_vol_mult: 1.5 },
  bounds: { volume_breakout_lookback: [10, 50], volume_breakout_vol_mult: [1.1, 3] },
  vote(p, x, ind) {
    const { c, h, l, v } = x;
    const n = p.volume_breakout_lookback;
    if (c.length < n + 1) return 0;
    let hh = -Infinity, ll = Infinity, volSum = 0;
    for (let i = c.length - n - 1; i < c.length - 1; i++) {
      if (h[i] > hh) hh = h[i];
      if (l[i] < ll) ll = l[i];
      volSum += v[i];
    }
    const avgVol = volSum / n;
    const curC = c[c.length - 1];
    const curV = v[v.length - 1];
    if (curV < p.volume_breakout_vol_mult * avgVol) return 0;
    if (curC > hh) return 1;
    if (curC < ll) return -1;
    return 0;
  }
};
