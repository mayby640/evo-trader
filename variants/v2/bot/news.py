"""Free news feeds (RSS, no API keys) with a light keyword sentiment score.

The score is one input the genome population can vote with (the `news` tool)
and the headlines go into the daily LLM review. Everything here is
best-effort: any feed failure just means a neutral score.
"""

import re
import time
import urllib.request
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime

UA = {"User-Agent": "evo-trader/1.0 (paper-trading research)"}

FEEDS = {
    "crypto": [
        "https://cointelegraph.com/rss",
        "https://www.coindesk.com/arc/outboundfeeds/rss/",
        "https://decrypt.co/feed",
    ],
    "forex": [
        "https://news.google.com/rss/search?q=forex+currency+market&hl=en-US&gl=US&ceid=US:en",
        "https://www.forexlive.com/feed/",
    ],
}

BULLISH = ["surge", "rally", "rallies", "gain", "gains", "bull", "bullish",
           "record high", "all-time high", "adoption", "approve", "approval",
           "inflow", "inflows", "jump", "jumps", "soar", "soars", "boost",
           "rise", "rises", "climb", "climbs", "rebound", "recover", "breakout",
           "strong", "upgrade", "accumulate", "buy"]
BEARISH = ["crash", "crashes", "fall", "falls", "fell", "drop", "drops",
           "bear", "bearish", "hack", "hacked", "ban", "banned", "lawsuit",
           "sue", "sued", "outflow", "outflows", "plunge", "plunges", "dump",
           "fear", "sell-off", "selloff", "liquidat", "collapse", "weak",
           "downgrade", "fine", "fined", "crackdown", "fraud", "probe"]

ASSET_KEYWORDS = {
    "BTC": ["bitcoin", "btc"], "ETH": ["ethereum", "ether", "eth"],
    "BNB": ["binance", "bnb"], "SOL": ["solana", "sol"],
    "XRP": ["xrp", "ripple"], "DOGE": ["dogecoin", "doge"],
    "ADA": ["cardano", "ada"], "AVAX": ["avalanche", "avax"],
    "LINK": ["chainlink", "link"], "TRX": ["tron", "trx"],
    "DOT": ["polkadot", "dot"], "LTC": ["litecoin", "ltc"],
    "NEAR": ["near protocol", "near"], "UNI": ["uniswap", "uni"],
    "ATOM": ["cosmos", "atom"], "SUI": ["sui network", "sui"],
    "EUR": ["euro", "ecb", "eurozone", "lagarde"],
    "GBP": ["pound", "sterling", "boe", "bank of england"],
    "USD": ["dollar", "fed", "federal reserve", "powell", "treasury"],
    "JPY": ["yen", "boj", "bank of japan", "japan"],
    "AUD": ["aussie", "rba", "australia"], "CAD": ["loonie", "boc", "canada"],
    "CHF": ["franc", "snb", "switzerland"], "NZD": ["kiwi", "rbnz", "new zealand"],
}


def symbol_assets(symbol):
    if symbol.endswith("USDT"):
        return [symbol[:-4]]
    if symbol.endswith("=X"):
        pair = symbol[:-2]
        return [pair[:3], pair[3:]]
    return []


def fetch_headlines(market, max_age_h=30, per_feed=25):
    now = time.time()
    items = []
    for url in FEEDS.get(market, []):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=15) as r:
                root = ET.fromstring(r.read())
            count = 0
            for item in root.iter("item"):
                title = (item.findtext("title") or "").strip()
                pub = item.findtext("pubDate") or ""
                if not title:
                    continue
                try:
                    age = now - parsedate_to_datetime(pub).timestamp()
                    if age > max_age_h * 3600:
                        continue
                except Exception:  # noqa: BLE001 - keep item if date unparsable
                    pass
                items.append(title)
                count += 1
                if count >= per_feed:
                    break
        except Exception:  # noqa: BLE001 - a dead feed must never stop a run
            continue
    return items


def score_headlines(headlines):
    """Return {asset: score} where score is (#bull - #bear) over matching headlines."""
    scores = {}
    for asset, keys in ASSET_KEYWORDS.items():
        s = 0
        for h in headlines:
            hl = h.lower()
            if not any(k in hl for k in keys):
                continue
            s += sum(1 for w in BULLISH if re.search(r"\b%s" % re.escape(w), hl))
            s -= sum(1 for w in BEARISH if re.search(r"\b%s" % re.escape(w), hl))
        scores[asset] = s
    return scores


def symbol_news_score(symbol, asset_scores):
    return sum(asset_scores.get(a, 0) for a in symbol_assets(symbol))
