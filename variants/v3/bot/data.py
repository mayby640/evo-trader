"""Live market data, free public sources only.

Crypto: Binance public market-data endpoints (no API key). Primary host is
data-api.binance.vision (Binance's public market-data mirror, works from
GitHub Actions runners where api.binance.com is geo-blocked).
Forex: Yahoo Finance chart endpoint (no API key).
"""

import json
import urllib.request

UA = {"User-Agent": "evo-trader/1.0 (paper-trading research)"}

BINANCE_HOSTS = [
    "https://data-api.binance.vision",
    "https://api.binance.com",
    "https://api1.binance.com",
    "https://api2.binance.com",
]

CRYPTO_SYMBOLS = [
    "BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT", "XRPUSDT", "DOGEUSDT",
    "ADAUSDT", "AVAXUSDT", "LINKUSDT", "TRXUSDT", "DOTUSDT", "LTCUSDT",
    "NEARUSDT", "UNIUSDT", "ATOMUSDT", "SUIUSDT",
]

FOREX_SYMBOLS = [
    "EURUSD=X", "GBPUSD=X", "USDJPY=X", "AUDUSD=X",
    "USDCAD=X", "USDCHF=X", "NZDUSD=X", "EURGBP=X",
]

# market -> timeframes (each gets its own virtual account + champion),
# higher-timeframe trend filter per TF, taker fee, direction constraint
MARKET_CONF = {
    # paper trading: shorts are allowed on crypto too (virtual money only -
    # the engine never sends orders anywhere). Long-only left the bot idle in
    # a market-wide downtrend, which is why it showed no trades at all.
    "crypto": {"tfs": ["5m", "15m", "1h", "4h", "1d"], "fee": 0.001,
               "long_only": False},
    "forex": {"tfs": ["15m", "1h", "4h", "1d"], "fee": 0.0002,
              "long_only": False},
}

FILTER_TF = {"5m": "15m", "15m": "1h", "1h": "4h", "4h": "1d", "1d": "self"}

YAHOO_INTERVALS = {"5m": ("5m", "5d"), "15m": ("15m", "5d"),
                   "1h": ("1h", "3mo"), "4h": ("1h", "3mo"),
                   "1d": ("1d", "2y"), "1wk": ("1wk", "5y")}


def _get(url, timeout=25):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def _klines_binance(symbol, interval, limit=200):
    last = None
    for host in BINANCE_HOSTS:
        try:
            raw = _get("%s/api/v3/klines?symbol=%s&interval=%s&limit=%d"
                       % (host, symbol, interval, limit))
            data = json.loads(raw)
            return [{"t": int(k[0]), "o": float(k[1]), "h": float(k[2]),
                     "l": float(k[3]), "c": float(k[4]), "v": float(k[5])}
                    for k in data]
        except Exception as e:  # noqa: BLE001 - try next mirror
            last = e
    raise last


H4_MS = 4 * 3600 * 1000


def _resample(candles, period_ms=H4_MS):
    """Aggregate ascending 1h candles into epoch-aligned buckets (00/04/08/...
    UTC). Aligning on the clock, not on the first fetched candle, keeps the
    bucket boundaries (and so each candle's `t`) stable as the fetch window
    slides forward every hour. The last bucket is the still-forming candle,
    like every other timeframe. The first bucket may be cut by the start of
    the window, so it is dropped."""
    out, cur = [], None
    for c in candles:
        b = (int(c["t"]) // period_ms) * period_ms
        if cur is None or cur["t"] != b:
            cur = {"t": b, "o": c["o"], "h": c["h"], "l": c["l"],
                   "c": c["c"], "v": c["v"]}
            out.append(cur)
        else:
            cur["h"] = max(cur["h"], c["h"])
            cur["l"] = min(cur["l"], c["l"])
            cur["c"] = c["c"]
            cur["v"] += c["v"]
    return out[1:] if len(out) > 1 else out


def _klines_yahoo(symbol, interval):
    yf_interval, yf_range = YAHOO_INTERVALS.get(interval, ("1h", "3mo"))
    url = ("https://query1.finance.yahoo.com/v8/finance/chart/%s"
           "?interval=%s&range=%s" % (symbol, yf_interval, yf_range))
    data = json.loads(_get(url))
    res = data["chart"]["result"][0]
    ts = res.get("timestamp") or []
    q = res["indicators"]["quote"][0]
    vols = q.get("volume") or [0] * len(ts)
    out = []
    for i, t in enumerate(ts):
        c = q["close"][i]
        if c is None:
            continue
        out.append({"t": int(t) * 1000,
                    "o": q["open"][i] if q["open"][i] is not None else c,
                    "h": q["high"][i] if q["high"][i] is not None else c,
                    "l": q["low"][i] if q["low"][i] is not None else c,
                    "c": c,
                    "v": vols[i] if i < len(vols) and vols[i] else 0})
    if interval == "4h":
        out = _resample(out)
    return out


def klines(market, symbol, interval, limit=200):
    if market == "crypto":
        if interval == "4h":
            return _resample(_klines_binance(symbol, "1h", min(limit * 4, 800)))
        return _klines_binance(symbol, interval, limit)
    return _klines_yahoo(symbol, interval)


def live_price(market, symbol):
    """Best-effort latest traded price; None on failure."""
    try:
        if market == "crypto":
            for host in BINANCE_HOSTS:
                try:
                    data = json.loads(_get("%s/api/v3/ticker/price?symbol=%s"
                                           % (host, symbol), timeout=10))
                    return float(data["price"])
                except Exception:  # noqa: BLE001
                    continue
            return None
        data = json.loads(_get(
            "https://query1.finance.yahoo.com/v8/finance/chart/%s"
            "?interval=1m&range=1d" % symbol, timeout=10))
        return float(data["chart"]["result"][0]["meta"]["regularMarketPrice"])
    except Exception:  # noqa: BLE001
        return None



def live_quote(market, symbol, max_age_s=1200):
    """Best-effort top-of-book quote: {"mid","bid","ask","ts","stale"}.

    Crypto: Binance bookTicker (real bid/ask). Forex: Yahoo meta price plus
    regularMarketTime, marked stale when the last tick is older than max_age_s
    (which is exactly what happens while the forex market is closed).
    Returns None when no usable quote could be fetched.
    """
    import time
    now = time.time()
    try:
        if market == "crypto":
            for host in BINANCE_HOSTS:
                try:
                    d = json.loads(_get("%s/api/v3/ticker/bookTicker?symbol=%s"
                                        % (host, symbol), timeout=10))
                    bid, ask = float(d["bidPrice"]), float(d["askPrice"])
                    if bid > 0 and ask > 0:
                        return {"mid": (bid + ask) / 2.0, "bid": bid, "ask": ask,
                                "ts": now, "stale": False}
                except Exception:  # noqa: BLE001
                    continue
            px = live_price(market, symbol)
            if px:
                return {"mid": px, "bid": None, "ask": None, "ts": now,
                        "stale": False}
            return None
        d = json.loads(_get(
            "https://query1.finance.yahoo.com/v8/finance/chart/%s"
            "?interval=1m&range=1d" % symbol, timeout=10))
        meta = d["chart"]["result"][0]["meta"]
        px = float(meta["regularMarketPrice"])
        ts = float(meta.get("regularMarketTime") or 0)
        stale = (now - ts) > max_age_s if ts else True
        return {"mid": px, "bid": None, "ask": None, "ts": ts, "stale": stale}
    except Exception:  # noqa: BLE001
        return None
