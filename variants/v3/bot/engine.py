"""Paper-trading broker. Virtual money only - this module never talks to any
exchange order endpoint; it only reads public market data (see data.py).

Fills go through bot/costs.py, so every entry and exit pays a realistic
spread, slippage and fee, forex positions pay swap for every rollover they are
held through, and nothing fills while the real market is closed."""

from . import costs


def _mid_of(quote):
    return float(quote["mid"])


def open_position(acct, symbol, side, quote, atr, genome, now_iso, agreeing,
                  market):
    """Open a paper position at the realistic fill price."""
    qty = round(acct["balance"] * genome["size_pct"], 2)
    if qty < 5:
        return None
    mid = _mid_of(quote)
    fill = costs.entry_fill(market, symbol, side, quote)
    stop = fill - side * genome["stop_atr"] * atr
    target = fill + side * genome["target_atr"] * atr
    pos = {
        # symbol is part of the id: one genome opens several positions in the
        # same pass (same minute), and _close used to delete by id alone
        "id": "%s-%s-%s" % (genome["id"], symbol,
                            now_iso.replace(":", "")[:15]),
        "symbol": symbol, "side": side, "entry": round(fill, 8),
        "entry_mid": round(mid, 8),
        "qty_usd": qty,
        "stop": round(stop, 8), "target": round(target, 8),
        "trail": bool(genome["trail"]), "best": fill,
        "opened": now_iso, "hold_candles": 0, "max_hold": genome["max_hold"],
        "tools": agreeing, "fee": costs.fee_rate(market),
        "market": market,
    }
    acct["positions"].append(pos)
    return pos


def _close(acct, pos, quote, reason, now_iso):
    """Close at the realistic exit fill; charge fees and forex swap."""
    market = pos.get("market", "crypto")
    fill = costs.exit_fill(market, pos["symbol"], pos["side"], quote, reason)
    gross = pos["side"] * (fill - pos["entry"]) / pos["entry"] * pos["qty_usd"]
    fees = pos["qty_usd"] * pos.get("fee", 0.0) * 2
    swap = 0.0
    if market == "forex":
        nights = costs.rollovers_crossed(pos["symbol"], pos["side"],
                                         pos.get("opened", now_iso), now_iso)
        swap = costs.forex_swap_usd(pos["symbol"], pos["side"],
                                    pos["qty_usd"], pos["entry"], nights)
    pnl = round(gross - fees + swap, 2)
    acct["balance"] = round(acct["balance"] + pnl, 2)
    rec = {
        "symbol": pos["symbol"], "side": pos["side"],
        "entry": pos["entry"], "entry_mid": pos.get("entry_mid"),
        "exit": round(fill, 8), "exit_mid": round(_mid_of(quote), 8),
        "qty_usd": pos["qty_usd"], "pnl": pnl,
        "pnl_pct": round(pnl / pos["qty_usd"] * 100, 3),
        "fees": round(fees, 4), "swap": round(swap, 4),
        "gross": round(gross, 4),
        "opened": pos["opened"], "closed": now_iso, "reason": reason,
        "tools": pos.get("tools", []),
    }
    acct["closed"].append(rec)
    acct["closed"] = acct["closed"][-500:]
    # remove exactly this position. Older state files hold several positions
    # with the same id, so match on identity (or id + symbol), never id alone.
    acct["positions"] = [
        p for p in acct["positions"]
        if p is not pos and not (p.get("id") == pos.get("id")
                                 and p.get("symbol") == pos.get("symbol"))]
    return rec


def _opened_ms(pos):
    """Entry time in epoch ms, or None if it can't be parsed."""
    import datetime
    try:
        d = datetime.datetime.strptime(pos["opened"], "%Y-%m-%dT%H:%M:%SZ")
        return int(d.replace(tzinfo=datetime.timezone.utc).timestamp() * 1000)
    except Exception:  # noqa: BLE001
        return None


def _fill_quote(pos, exit_at, reason, quote):
    """Quote the exit is filled against.

    stop/target exits fill at their own level, not at whatever the live price
    happens to be now (a stop hit by an earlier candle low must not be booked
    at a recovered price). A triggered stop is a market order, so a gap fills
    worse than the stop, never better. Timeouts use the live price."""
    live = float(quote["mid"]) if quote and not quote.get("stale") else None
    if reason == "timeout":
        return quote if live is not None else {"mid": exit_at}
    mid = float(exit_at)
    if live is not None and reason in ("stop", "stop-live"):
        mid = min(mid, live) if pos["side"] == 1 else max(mid, live)
    return {"mid": mid}


def update_positions(acct, candles_by_symbol, quotes, now_iso, market="crypto"):
    """Check stops/targets/trailing/timeout against the newest candle and the
    live quote. Nothing fills while the real market is closed."""
    closed = []
    if not costs.market_open(market):
        return closed
    for pos in list(acct["positions"]):
        pos.setdefault("market", market)
        candles = candles_by_symbol.get(pos["symbol"])
        if not candles:
            continue
        quote = quotes.get(pos["symbol"])
        last = candles[-1]
        hi, lo = last["h"], last["l"]
        # count candles of this timeframe, not bot runs (the bot runs every
        # ~15 min whatever the timeframe, so a daily position used to "age"
        # 96x too fast)
        if "hold_t" not in pos:
            pos["hold_t"] = last["t"]
        elif pos["hold_t"] != last["t"]:
            pos["hold_t"] = last["t"]
            pos["hold_candles"] += 1
        exit_at, reason = None, None
        # the newest candle may have started BEFORE this trade was opened; its
        # high/low then describe price action we were never exposed to. Only
        # candles that began at/after entry may trigger stop/target/trailing;
        # until then the live quote check below covers the position.
        om = _opened_ms(pos)
        candle_ok = om is None or int(last["t"]) >= om
        if not candle_ok:
            pass
        elif pos["side"] == 1:
            if lo <= pos["stop"]:
                exit_at, reason = pos["stop"], "stop"
            elif hi >= pos["target"]:
                exit_at, reason = pos["target"], "target"
        else:
            if hi >= pos["stop"]:
                exit_at, reason = pos["stop"], "stop"
            elif lo <= pos["target"]:
                exit_at, reason = pos["target"], "target"
        if exit_at is None and quote and not quote.get("stale"):
            live = float(quote["mid"])
            hit_stop = (pos["side"] == 1 and live <= pos["stop"]) or \
                       (pos["side"] == -1 and live >= pos["stop"])
            hit_tgt = (pos["side"] == 1 and live >= pos["target"]) or \
                      (pos["side"] == -1 and live <= pos["target"])
            if hit_stop:
                exit_at, reason = pos["stop"], "stop-live"
            elif hit_tgt:
                exit_at, reason = pos["target"], "target-live"
        if exit_at is None and pos["trail"] and candle_ok:
            if pos["side"] == 1 and hi > pos["best"]:
                pos["best"] = hi
                pos["stop"] = max(pos["stop"], round(
                    pos["best"] - (pos["target"] - pos["entry"]) * 0.5, 8))
            elif pos["side"] == -1 and lo < pos["best"]:
                pos["best"] = lo
                pos["stop"] = min(pos["stop"], round(
                    pos["best"] + (pos["entry"] - pos["target"]) * 0.5, 8))
        if exit_at is None and pos["hold_candles"] >= pos["max_hold"]:
            exit_at, reason = (quote["mid"] if quote and not quote.get("stale")
                               else last["c"]), "timeout"
        if exit_at is None:
            continue
        closed.append(_close(acct, pos,
                             _fill_quote(pos, exit_at, reason, quote),
                             reason, now_iso))
    return closed


def has_position(acct, symbol):
    return any(p.get("symbol") == symbol for p in acct.get("positions", []))


def unrealized(acct, quotes):
    """Mark-to-market with realistic exit fills (what closing would pay)."""
    total = 0.0
    for pos in acct.get("positions", []):
        q = quotes.get(pos["symbol"])
        if not q:
            continue
        fill = costs.exit_fill(pos.get("market", "crypto"), pos["symbol"],
                               pos["side"], q)
        total += pos["side"] * (fill - pos["entry"]) / pos["entry"] * pos["qty_usd"]
    return round(total, 2)

def stats(acct):
    closed = acct.get("closed", [])
    wins = sum(1 for t in closed if t["pnl"] > 0)
    losses = sum(1 for t in closed if t["pnl"] <= 0)
    return {
        "balance": acct.get("balance", 1000.0),
        "trades": len(closed), "wins": wins, "losses": losses,
        "winrate": round(wins / len(closed) * 100, 1) if closed else 0.0,
        "pnl_total": round(sum(t["pnl"] for t in closed), 2),
        "open": len(acct.get("positions", [])),
    }
