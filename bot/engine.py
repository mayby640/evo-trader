"""Paper-trading broker. Virtual money only - this module never talks to any
exchange order endpoint; it only reads public market data (see data.py)."""


def open_position(acct, symbol, side, price, atr, genome, now_iso, fee, agreeing):
    qty = round(acct["balance"] * genome["size_pct"], 2)
    if qty < 5:
        return None
    stop = price - side * genome["stop_atr"] * atr
    target = price + side * genome["target_atr"] * atr
    pos = {
        "id": "%s-%s" % (genome["id"], now_iso.replace(":", "")[:15]),
        "symbol": symbol, "side": side, "entry": price, "qty_usd": qty,
        "stop": round(stop, 8), "target": round(target, 8),
        "trail": bool(genome["trail"]), "best": price,
        "opened": now_iso, "hold_candles": 0, "max_hold": genome["max_hold"],
        "tools": agreeing, "fee": fee,
    }
    acct["positions"].append(pos)
    return pos


def _close(acct, pos, exit_price, reason, now_iso):
    gross = pos["side"] * (exit_price - pos["entry"]) / pos["entry"] * pos["qty_usd"]
    fees = pos["qty_usd"] * pos["fee"] * 2
    pnl = round(gross - fees, 2)
    acct["balance"] = round(acct["balance"] + pnl, 2)
    rec = {
        "symbol": pos["symbol"], "side": pos["side"],
        "entry": pos["entry"], "exit": round(exit_price, 8),
        "qty_usd": pos["qty_usd"], "pnl": pnl,
        "pnl_pct": round(pnl / pos["qty_usd"] * 100, 3),
        "opened": pos["opened"], "closed": now_iso, "reason": reason,
        "tools": pos.get("tools", []),
    }
    acct["closed"].append(rec)
    acct["closed"] = acct["closed"][-500:]
    acct["positions"] = [p for p in acct["positions"] if p["id"] != pos["id"]]
    return rec


def update_positions(acct, candles_by_symbol, live_prices, now_iso):
    """Check stops/targets/trailing/timeout against the newest candle and,
    when available, the live ticker price."""
    closed = []
    for pos in list(acct["positions"]):
        candles = candles_by_symbol.get(pos["symbol"])
        if not candles:
            continue
        last = candles[-1]
        hi, lo, close = last["h"], last["l"], last["c"]
        pos["hold_candles"] += 1
        exit_price, reason = None, None
        if pos["side"] == 1:
            if lo <= pos["stop"]:
                exit_price, reason = pos["stop"], "stop"
            elif hi >= pos["target"]:
                exit_price, reason = pos["target"], "target"
        else:
            if hi >= pos["stop"]:
                exit_price, reason = pos["stop"], "stop"
            elif lo <= pos["target"]:
                exit_price, reason = pos["target"], "target"
        if exit_price is None:
            live = live_prices.get(pos["symbol"])
            if live:
                hit_stop = (pos["side"] == 1 and live <= pos["stop"]) or \
                           (pos["side"] == -1 and live >= pos["stop"])
                hit_tgt = (pos["side"] == 1 and live >= pos["target"]) or \
                          (pos["side"] == -1 and live <= pos["target"])
                if hit_stop:
                    exit_price, reason = pos["stop"], "stop-live"
                elif hit_tgt:
                    exit_price, reason = pos["target"], "target-live"
        if exit_price is None and pos["trail"]:
            if pos["side"] == 1 and hi > pos["best"]:
                pos["best"] = hi
                pos["stop"] = max(pos["stop"], round(
                    pos["best"] - (pos["target"] - pos["entry"]) * 0.5, 8))
            elif pos["side"] == -1 and lo < pos["best"]:
                pos["best"] = lo
                pos["stop"] = min(pos["stop"], round(
                    pos["best"] + (pos["entry"] - pos["target"]) * 0.5, 8))
        if exit_price is None and pos["hold_candles"] >= pos["max_hold"]:
            exit_price, reason = close, "timeout"
        if exit_price is not None:
            closed.append(_close(acct, pos, exit_price, reason, now_iso))
    return closed


def has_position(acct, symbol):
    return any(p["symbol"] == symbol for p in acct["positions"])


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
