#!/bin/sh
# Verify that what Cloudflare is serving is byte-for-byte what the repo builds.
# usage: sh scripts/verify-deploy.sh            (builds bot/worker.js and compares with the live script)
#        sh scripts/verify-deploy.sh FILE       (compares a specific build with the live script)
# Exits 0 only on an exact match; prints the sha256 of both sides either way.
set -u
A=${CF_ACCOUNT_ID:-dcf6131fc855e74b8f733a04ba0db6e2}
TOK=${CF_TOKEN_FILE:-/home/sandbox/.vault/cloudflare-api-token-workers-scripts-99907f/password}
BUILD=${1:-/tmp/verify-build.js}
[ -f "$TOK" ] || { echo "NO_TOKEN_FILE: $TOK"; exit 3; }
node scripts/build.mjs "$BUILD" >/dev/null || { echo "BUILD_FAILED"; exit 4; }
curl -s -H "Authorization: Bearer $(tr -d '\r\n' < "$TOK")" \
  "https://api.cloudflare.com/client/v4/accounts/$A/workers/scripts/evo-cfbot/content/v2?cb=$(date +%s)" -o /tmp/verify-live.bin || { echo "DOWNLOAD_FAILED"; exit 5; }
python3 - "$BUILD" <<'PY'
import re, sys, hashlib
raw = open('/tmp/verify-live.bin','rb').read()
m = re.search(rb'name="worker\.js"[^\r]*\r?\n(?:Content-Type: [^\r]+\r?\n)?\r?\n', raw)
if not m: print("LIVE_PARSE_FAILED"); sys.exit(6)
part = raw[m.end():raw.rfind(b'\r\n--')]
build = open(sys.argv[1],'rb').read()
hb, hl = hashlib.sha256(build).hexdigest(), hashlib.sha256(part).hexdigest()
print("build", len(build), hb)
print("live ", len(part), hl)
if build == part: print("MATCH"); sys.exit(0)
print("DIFFER"); sys.exit(1)
PY
