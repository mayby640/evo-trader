"""Technical indicators, pure stdlib. All functions take plain lists and
return lists aligned to the input length (left-padded with None)."""


def ema(values, period):
    out = [None] * len(values)
    if not values:
        return out
    k = 2.0 / (period + 1)
    e = values[0]
    out[0] = e
    for i in range(1, len(values)):
        e = values[i] * k + e * (1 - k)
        out[i] = e
    return out


def sma(values, period):
    out = [None] * len(values)
    s = 0.0
    for i, v in enumerate(values):
        s += v
        if i >= period:
            s -= values[i - period]
        if i >= period - 1:
            out[i] = s / period
    return out


def rsi(closes, period=14):
    n = len(closes)
    out = [None] * n
    if n < period + 1:
        return out
    gains = [max(closes[i] - closes[i - 1], 0.0) for i in range(1, n)]
    losses = [max(closes[i - 1] - closes[i], 0.0) for i in range(1, n)]
    ag = sum(gains[:period]) / period
    al = sum(losses[:period]) / period
    rs = ag / al if al else 100.0
    out[period] = 100.0 - 100.0 / (1.0 + rs)
    for i in range(period, len(gains)):
        ag = (ag * (period - 1) + gains[i]) / period
        al = (al * (period - 1) + losses[i]) / period
        rs = ag / al if al else 100.0
        out[i + 1] = 100.0 - 100.0 / (1.0 + rs)
    return out


def macd(closes, fast=12, slow=26, signal=9):
    ef = ema(closes, fast)
    es = ema(closes, slow)
    line = [(f - s) if (f is not None and s is not None) else None
            for f, s in zip(ef, es)]
    valid = [v for v in line if v is not None]
    sig_valid = ema(valid, signal)
    sig = [None] * (len(line) - len(valid)) + sig_valid
    hist = [(l - s) if (l is not None and s is not None) else None
            for l, s in zip(line, sig)]
    return line, sig, hist


def bollinger(closes, period=20, mult=2.0):
    mid = sma(closes, period)
    up = [None] * len(closes)
    lo = [None] * len(closes)
    for i in range(period - 1, len(closes)):
        window = closes[i - period + 1:i + 1]
        m = mid[i]
        var = sum((c - m) ** 2 for c in window) / period
        sd = var ** 0.5
        up[i] = m + mult * sd
        lo[i] = m - mult * sd
    return mid, up, lo


def stoch(highs, lows, closes, k_period=14, d_period=3):
    n = len(closes)
    k = [None] * n
    for i in range(k_period - 1, n):
        hh = max(highs[i - k_period + 1:i + 1])
        ll = min(lows[i - k_period + 1:i + 1])
        k[i] = 50.0 if hh == ll else (closes[i] - ll) / (hh - ll) * 100.0
    valid = [v for v in k if v is not None]
    d_valid = sma(valid, d_period)
    d = [None] * (n - len(valid)) + d_valid
    return k, d


def atr(highs, lows, closes, period=14):
    n = len(closes)
    out = [None] * n
    if n < period + 1:
        return out
    trs = []
    for i in range(1, n):
        trs.append(max(highs[i] - lows[i],
                       abs(highs[i] - closes[i - 1]),
                       abs(lows[i] - closes[i - 1])))
    a = sum(trs[:period]) / period
    out[period] = a
    for i in range(period, len(trs)):
        a = (a * (period - 1) + trs[i]) / period
        out[i + 1] = a
    return out


def adx(highs, lows, closes, period=14):
    """Simplified ADX + directional index. Returns (adx, plus_di, minus_di)."""
    n = len(closes)
    adx_out = [None] * n
    pdi = [None] * n
    mdi = [None] * n
    if n < period * 2:
        return adx_out, pdi, mdi
    tr = [0.0]
    pdm = [0.0]
    mdm = [0.0]
    for i in range(1, n):
        up = highs[i] - highs[i - 1]
        dn = lows[i - 1] - lows[i]
        pdm.append(up if (up > dn and up > 0) else 0.0)
        mdm.append(dn if (dn > up and dn > 0) else 0.0)
        tr.append(max(highs[i] - lows[i],
                      abs(highs[i] - closes[i - 1]),
                      abs(lows[i] - closes[i - 1])))

    def wilder(vals, p):
        out = [None] * len(vals)
        s = sum(vals[1:p + 1])
        out[p] = s
        for i in range(p + 1, len(vals)):
            s = s - s / p + vals[i]
            out[i] = s
        return out

    str_ = wilder(tr, period)
    sp = wilder(pdm, period)
    sm = wilder(mdm, period)
    dx = [None] * n
    for i in range(n):
        if str_[i]:
            pdi[i] = 100.0 * sp[i] / str_[i]
            mdi[i] = 100.0 * sm[i] / str_[i]
            tot = pdi[i] + mdi[i]
            dx[i] = 0.0 if tot == 0 else 100.0 * abs(pdi[i] - mdi[i]) / tot
    valid_dx = [v for v in dx if v is not None]
    if len(valid_dx) >= period:
        a = sum(valid_dx[:period]) / period
        idx = n - len(valid_dx) + period - 1
        adx_out[idx] = a
        for j in range(period, len(valid_dx)):
            a = (a * (period - 1) + valid_dx[j]) / period
            adx_out[idx + (j - period + 1)] = a
    return adx_out, pdi, mdi


def obv(closes, volumes):
    out = [0.0] * len(closes)
    for i in range(1, len(closes)):
        if closes[i] > closes[i - 1]:
            out[i] = out[i - 1] + volumes[i]
        elif closes[i] < closes[i - 1]:
            out[i] = out[i - 1] - volumes[i]
        else:
            out[i] = out[i - 1]
    return out


def roc(closes, period=10):
    out = [None] * len(closes)
    for i in range(period, len(closes)):
        base = closes[i - period]
        if base:
            out[i] = (closes[i] - base) / base * 100.0
    return out


def slope(values, lookback=5):
    """Simple slope of the last `lookback` non-None values, normalized by level."""
    vals = [v for v in values if v is not None]
    if len(vals) < lookback + 1:
        return 0.0
    a = vals[-lookback - 1]
    b = vals[-1]
    if a == 0:
        return 0.0
    return (b - a) / a
