export default {
  defaults: { vw_range_pos_period: 20, vw_range_pos_vol_pct: 70, vw_range_pos_low: 0.3, vw_range_pos_high: 0.7 },
  bounds: { vw_range_pos_period: [10, 50], vw_range_pos_vol_pct: [50, 90], vw_range_pos_low: [0.1, 0.4], vw_range_pos_high: [0.6, 0.9] },
  vote(p, x, ind) {
    const {c, h, l, v} = x;
    const n = p.vw_range_pos_period;
    if (c.length < n) return 0;
    let hh = -Infinity, ll = Infinity;
    for (let i = c.length - n; i < c.length; i++) {
      if (h[i] > hh) hh = h[i];
      if (l[i] < ll) ll = l[i];
    }
    if (hh === ll) return 0;
    const volSlice = v.slice(-n).sort((a,b)=>a-b);
    const volThresh = volSlice[Math.floor(n * p.vw_range_pos_vol_pct / 100)];
    if (v[v.length-1] < volThresh) return 0;
    const pos = (c[c.length-1] - ll) / (hh - ll);
    if (pos < p.vw_range_pos_low) return 1;
    if (pos > p.vw_range_pos_high) return -1;
    return 0;
  }
};
