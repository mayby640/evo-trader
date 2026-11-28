"""Per-variant dashboard data (read-only on every state). Reuses ops.build().
Writes docs/data/<v>/{latest,history,trades-<market>}.json for v2, v3, v4.
v1 keeps its own existing docs/data files."""
import json
import os
import sys
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ops  # noqa: E402

ROOT = ops.ROOT
CF = "https://evo-cfbot.mahmouudelsayd640.workers.dev/state?market=%s"


def _file_loader(v):
    def load(market):
        p = os.path.join(ROOT, "variants", v, "state", market, "state.json")
        if not os.path.exists(p):
            return None
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    return load


def _cf_load(market):
    try:
        req = urllib.request.Request(CF % market, headers={"User-Agent": "evo-dash"})
        with urllib.request.urlopen(req, timeout=20) as r:
            d = json.loads(r.read())
        return None if d.get("missing") else d
    except Exception:  # noqa: BLE001
        return None


def main():
    for v in ("v2", "v3", "v4"):
        ops.DOCS_DATA = os.path.join(ROOT, "docs", "data", v)
        ops.load_state = _cf_load if v == "v4" else _file_loader(v)
        print("== " + v)
        try:
            ops.build()
        except Exception as e:  # noqa: BLE001
            print("variant %s failed: %s" % (v, e))


if __name__ == "__main__":
    main()
