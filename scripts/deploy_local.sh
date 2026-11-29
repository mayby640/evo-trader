#!/bin/sh
# Owner-agent deploy with automatic rollback. Needs local token files (never in git): $EVO_DIR/cf.token. Paper only.
# usage: deploy_local.sh   (run from a clone of main)
set -u; EVO_DIR=${EVO_DIR:-/downloads/evo}; A=dcf6131fc855e74b8f733a04ba0db6e2; W=https://evo-cfbot.mahmouudelsayd640.workers.dev
HERE=$(cd "$(dirname "$0")/.." && pwd); cd "$HERE"; mkdir -p /tmp/cfb; C="Authorization: Bearer $(cat $EVO_DIR/cf.token)"
snap(){ for m in crypto forex; do curl -s -m 20 "$W/state?market=$m" | jq -S -c '[.accounts|to_entries[]|{k:.key,b:.value.balance,p:[.value.positions[].id],c:(.value.closed|length)}]'; done; }
put(){ curl -s -X PUT -H "$C" -F 'metadata=@/tmp/cfb/meta4.json;type=application/json' -F "worker.js=@$1;type=application/javascript+module;filename=worker.js" https://api.cloudflare.com/client/v4/accounts/$A/workers/scripts/evo-cfbot | jq -r '.success'; }
node scripts/gate.mjs && sh bot/tests/run.sh >/tmp/deploy-tests.txt 2>&1 || { echo "TESTS/GATE FAILED, not deployed"; exit 1; }
node scripts/build.mjs /tmp/cfb/new.js >/dev/null || exit 1
[ -f $EVO_DIR/current-worker.js ] || cp /tmp/cfb/worker.js $EVO_DIR/current-worker.js
snap > /tmp/pre.txt; [ "$(put /tmp/cfb/new.js)" = true ] || { echo "upload failed"; exit 1; }
sleep ${SETTLE:-25}; snap > /tmp/post.txt; bad=""
diff -q /tmp/pre.txt /tmp/post.txt >/dev/null || bad="continuity-mismatch"
for m in crypto forex; do e=$(curl -s -m 20 "$W/status?market=$m" | jq -r '(.r.errors // .r.news_err // .r.sh_err // .r.evo_err // "")|tostring'); [ -n "$e" ] && bad="$bad errors($m):$e"; done
ms=$(curl -s -m 20 "$W/status?market=crypto" | jq -r '.r.ms // 0'); [ "$ms" -gt ${SLOWMAX:-20000} ] && bad="$bad slow-tick:$ms"
if [ -n "$bad" ]; then echo "ROLLBACK: $bad"; put $EVO_DIR/current-worker.js >/dev/null; sleep 15; snap > /tmp/rb.txt; diff -q /tmp/pre.txt /tmp/rb.txt >/dev/null && echo "rolled back, continuity ok" || echo "rolled back, CONTINUITY DIFFERS"; exit 2; fi
cp /tmp/cfb/new.js $EVO_DIR/current-worker.js; echo "DEPLOY OK continuity identical"
