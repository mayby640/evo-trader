// evo-trader control proxy (Cloudflare Worker) — DRAFT, not deployed yet.
// Holds the GitHub token as a Worker secret; the public page never sees it.
// Auth: the owner types a passphrase once in the dashboard; it is sent to this
// Worker and checked here (constant-time). Wrong/absent passphrase => 401, no
// side effects. Every accepted command becomes a repository_dispatch event.
//
// Required secrets / vars:
//   GH_TOKEN     fine-grained PAT, Contents: read + Actions: write on the repo
//   PASSPHRASE   the owner's passphrase (long, random)
//   REPO         "mayby640/evo-trader"
// Optional: RATE_MAX (default 20), RATE_WINDOW_S (default 60)

const ALLOW_ORIGIN = "https://mayby640.github.io";
const ALLOWED = /^(\/(pause|resume) (crypto|forex)( (5m|15m|1h|4h|1d))?|\/close (crypto|forex) (5m|15m|1h|4h|1d) [a-z0-9=]{3,12})$/;

function cors(extra) {
  return Object.assign({
    "Access-Control-Allow-Origin": ALLOW_ORIGIN,
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store",
  }, extra || {});
}

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: cors({"Content-Type": "application/json; charset=utf-8"}),
  });
}

// constant-time compare (both sides padded to the same length)
function safeEqual(a, b) {
  const x = String(a || ""), y = String(b || "");
  const n = Math.max(x.length, y.length);
  let diff = x.length === y.length ? 0 : 1;
  for (let i = 0; i < n; i++) {
    diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  }
  return diff === 0;
}

const hits = new Map(); // isolate-local, best effort
function rateLimited(ip, max, windowS) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < windowS * 1000);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > max;
}


// ---- daily private backup of the bot's state snapshot (gzip) to a PRIVATE GitHub repo ----
const BACKUP_REPO = "mayby640/evo-trader-backup";
async function backupSnapshot(env) {
  if (!env.GH_BACKUP_TOKEN || !env.CTRL_KEY) return {ok: false, err: "not configured"};
  const r = await (env.CFBOT ? env.CFBOT.fetch.bind(env.CFBOT) : fetch)("https://evo-cfbot.mahmouudelsayd640.workers.dev/snapraw", {headers: {"x-ctrl-key": env.CTRL_KEY}});
  if (r.status !== 200) return {ok: false, err: "snapshot fetch " + r.status, body: (await r.text()).slice(0, 80)};
  const id = r.headers.get("x-snap-id") || "snap";
  const bytes = new Uint8Array(await r.arrayBuffer());
  let bin = ""; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  const day = new Date(Date.now() + 2 * 3600000).toISOString().slice(0, 10);
  const path = "snapshots/" + day + ".json.gz";
  const api = "https://api.github.com/repos/" + BACKUP_REPO + "/contents/" + path;
  const h = {"Authorization": "Bearer " + env.GH_BACKUP_TOKEN, "User-Agent": "evo-control-backup", "Accept": "application/vnd.github+json"};
  let sha; const g = await fetch(api, {headers: h}); if (g.status === 200) sha = (await g.json()).sha;
  const put = await fetch(api, {method: "PUT", headers: Object.assign({"content-type": "application/json"}, h), body: JSON.stringify({message: "state snapshot " + day + " (" + id + ")", content: btoa(bin), sha})});
  if (put.status !== 200 && put.status !== 201) return {ok: false, err: "github " + put.status};
  const pj = await put.json(); const rg = await fetch(pj.content.download_url || api, {headers: h}); const back = new Uint8Array(await rg.arrayBuffer()); let same = back.length === bytes.length; for (let i = 0; same && i < bytes.length; i++) if (back[i] !== bytes[i]) same = false;
  return {ok: true, path, snapshot: id, gz_bytes: bytes.length, github_size: pj.content.size, url: pj.content.html_url, readback_identical: same};
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, {status: 204, headers: cors()});
    { const u0 = new URL(request.url); if (request.method === "POST" && u0.pathname === "/backup") { if (!safeEqual(request.headers.get("x-ctrl-key"), env.CTRL_KEY)) return json({error: "forbidden"}, 403); return json(await backupSnapshot(env)); } }
    if (request.method === "GET") return json({ok: true, service: "evo-trader control proxy"});

    const url = new URL(request.url);
    if (request.method !== "POST" || url.pathname !== "/cmd") return json({error: "not found"}, 404);

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const max = Number(env.RATE_MAX || 20), win = Number(env.RATE_WINDOW_S || 60);
    if (rateLimited(ip, max, win)) return json({error: "rate limited, try again in a minute"}, 429);

    let body;
    try { body = await request.json(); } catch (e) { return json({error: "bad json"}, 400); }

    if (!safeEqual(body.pass, env.PASSPHRASE)) {
      return json({error: "كلمة المرور غلط"}, 401);
    }

    const cmd = String(body.cmd || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (!ALLOWED.test(cmd)) return json({error: "أمر غير مسموح"}, 400);

    const parts = cmd.split(" "); const action = parts[0].slice(1), market = parts[1], tf = parts[2] || "", symbol = (parts[3] || "").toUpperCase();
    const r = await (env.CFBOT ? env.CFBOT.fetch.bind(env.CFBOT) : fetch)("https://evo-cfbot.mahmouudelsayd640.workers.dev/control?market=" + market + "&action=" + action + (tf ? "&tf=" + tf : "") + (symbol ? "&symbol=" + encodeURIComponent(symbol) : ""), { method: "POST", headers: { "x-ctrl-key": env.CTRL_KEY } });
    if (r.status !== 200) return json({error: "bot rejected the command", status: r.status}, 502);
    return json({ok: true, queued: cmd});
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(backupSnapshot(env)); },
};
