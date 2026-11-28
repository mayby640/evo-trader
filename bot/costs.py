"""Realistic paper-trading cost model.

Everything here is virtual: this module never sends an order anywhere. It only
makes the simulated fills behave like real money so the ledger does not flatter
itself. Every number below is an assumption and is written down so it can be
argued with:

CRYPTO (Binance spot, paper)
  * spread   : real top-of-book bid/ask from Binance /api/v3/ticker/bookTicker
               when reachable; otherwise 1 bp each side of the mid.
  * fee      : 0.1% per side (Binance spot standard taker), so 0.2% round trip.
  * slippage : 1 bp on entry, 2 bp on any exit (market/stop/target/manual).

FOREX (Yahoo mid quotes, retail standard account, paper)
  * spread   : typical retail spread per pair, in pips (table below).
               Half the spread is paid on the way in and half on the way out.
  * fee      : 0. Spread is the whole cost on a standard account, which is why
               the old flat 0.02% commission is removed (it double-counted).
  * slippage : 0.2 pip on entry, 0.5 pip on exit.
  * swap     : charged once per rollover (21:00 UTC) a position is held
               through, in pips per night, negative for both sides as brokers
               usually charge retail. Wednesday is charged 3x (weekend value
               date), the usual market convention.

MARKET HOURS
  * crypto : 24/7.
  * forex  : closed Friday 21:00 UTC -> Sunday 22:00 UTC. While closed there
             are no entries, no stop/target fills and no manual closes: the
             price feed is stale by definition, so pretending to fill is a lie.
"""

from datetime import datetime, timezone

PIP = 0.0001
JPY_PIP = 0.01

# typical retail spreads, pips
FOREX_SPREAD_PIPS = {
    "EURUSD=X": 0.8, "GBPUSD=X": 1.2, "USDJPY=X": 0.8, "AUDUSD=X": 1.0,
    "USDCAD=X": 1.4, "USDCHF=X": 1.4, "NZDUSD=X": 1.6, "EURGBP=X": 1.6,
}
FOREX_SPREAD_DEFAULT_PIPS = 1.5

# swap in pips per night, (long, short); negative = cost
FOREX_SWAP_PIPS = {
    "EURUSD=X": (-0.55, -0.15), "GBPUSD=X": (-0.45, -0.25),
    "USDJPY=X": (-0.35, -0.55), "AUDUSD=X": (-0.35, -0.25),
    "USDCAD=X": (-0.25, -0.45), "USDCHF=X": (0.10, -0.65),
    "NZDUSD=X": (-0.25, -0.35), "EURGBP=X": (-0.35, -0.25),
}
FOREX_SWAP_DEFAULT_PIPS = (-0.5, -0.5)

CRYPTO_FEE = 0.001          # per side
CRYPTO_SLIP_BP = 1.0        # entry
CRYPTO_SLIP_BP_EXIT = 2.0   # exits
FOREX_SLIP_PIPS = 0.2       # entry
FOREX_SLIP_PIPS_EXIT = 0.5  # exits
FOREX_FEE = 0.0

FOREX_ROLLOVER_HOUR_UTC = 21


def pip_size(symbol):
    return JPY_PIP if symbol.upper().startswith("USDJPY") or "JPY=" in symbol.upper() else PIP


def forex_spread_pips(symbol):
    return FOREX_SPREAD_PIPS.get(symbol.upper(), FOREX_SPREAD_DEFAULT_PIPS)


def forex_swap_pips(symbol, side):
    long_pips, short_pips = FOREX_SWAP_PIPS.get(
        symbol.upper(), FOREX_SWAP_DEFAULT_PIPS)
    return long_pips if side == 1 else short_pips


def market_open(market, when=None):
    """Is the real market trading right now?"""
    if market != "forex":
        return True
    dt = when or datetime.now(timezone.utc)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    wd = dt.weekday()  # Mon=0 .. Sun=6
    if wd == 5:                      # Saturday
        return False
    if wd == 4 and dt.hour >= 21:    # Friday after the NY close
        return False
    if wd == 6 and dt.hour < 22:     # Sunday before the Wellington open
        return False
    return True


def rollovers_crossed(symbol, side, opened_iso, closed_iso):
    """How many daily rollovers (and how many are Wednesday/3x) were held."""
    try:
        a = datetime.fromisoformat(opened_iso.replace("Z", "+00:00"))
        b = datetime.fromisoformat(closed_iso.replace("Z", "+00:00"))
    except Exception:  # noqa: BLE001
        return 0.0
    if b <= a:
        return 0.0
    nights = 0.0
    cur = a
    while True:
        # next rollover strictly after cur
        ro = cur.replace(hour=FOREX_ROLLOVER_HOUR_UTC, minute=0, second=0,
                         microsecond=0)
        if ro <= cur:
            from datetime import timedelta
            ro = ro + timedelta(days=1)
        if ro > b:
            break
        nights += 3.0 if ro.weekday() == 2 else 1.0  # Wednesday = 3x
        from datetime import timedelta
        cur = ro
    return nights


def forex_swap_usd(symbol, side, qty_usd, entry_price, nights):
    if not nights or not entry_price:
        return 0.0
    pips = forex_swap_pips(symbol, side) * nights
    per_unit = pips * pip_size(symbol) / float(entry_price)
    return round(qty_usd * per_unit, 4)


def entry_fill(market, symbol, side, quote):
    """Price the position is actually filled at, after spread + slippage."""
    mid = float(quote["mid"])
    if market == "crypto":
        bid, ask = quote.get("bid"), quote.get("ask")
        if not bid or not ask or ask <= bid:
            bid, ask = mid * (1 - 0.0001), mid * (1 + 0.0001)
        px = ask if side == 1 else bid
        slip = mid * CRYPTO_SLIP_BP / 10000.0
        return px + side * slip
    half = forex_spread_pips(symbol) * pip_size(symbol) / 2.0
    slip = FOREX_SLIP_PIPS * pip_size(symbol)
    return mid + side * (half + slip)


def exit_fill(market, symbol, side, quote, reason="manual"):
    """Price the exit is actually filled at. Closing a long sells into the bid."""
    mid = float(quote["mid"])
    if market == "crypto":
        bid, ask = quote.get("bid"), quote.get("ask")
        if not bid or not ask or ask <= bid:
            bid, ask = mid * (1 - 0.0001), mid * (1 + 0.0001)
        px = bid if side == 1 else ask
        slip = mid * CRYPTO_SLIP_BP_EXIT / 10000.0
        return px - side * slip
    half = forex_spread_pips(symbol) * pip_size(symbol) / 2.0
    slip = FOREX_SLIP_PIPS_EXIT * pip_size(symbol)
    return mid - side * (half + slip)


def fee_rate(market):
    return CRYPTO_FEE if market == "crypto" else FOREX_FEE
