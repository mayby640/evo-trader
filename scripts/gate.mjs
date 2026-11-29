// Merge gate part 1 + 2: scope check, static scan, behavior check of every plugin. Exit 1 on any failure.
// usage: node scripts/gate.mjs [--base <git ref>]  (scope check only when --base is given)
import fs from "fs"; import path from "path"; import { execSync } from "child_process"; import crypto from "crypto";
const root = process.env.EVO_ROOT || path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."); const fails = [];
const bi = process.argv.indexOf("--base"); const base = bi > 0 ? process.argv[bi + 1] : null;
const BUILTIN = ["ema_trend", "rsi", "macd", "bollinger", "stoch", "adx", "obv", "roc", "news"];
if (base) { const files = execSync(`git diff --name-only ${base}...HEAD`, { cwd: root }).toString().split("\n").filter(Boolean);
  for (const f of files) if (!(/^bot\/plugins\/[a-z][a-z0-9_]*\.js$/.test(f) || f === "bot/plugins/libs.json" || /^bot\/vendor\/[A-Za-z0-9._@-]+\.js$/.test(f) || /^bot\/plugins\/README\.md$/.test(f))) fails.push("out-of-scope file changed: " + f); }
const FORBID = /\b(fetch|import|require|eval|Function|globalThis|self|window|process|storage|env|XMLHttpRequest|WebSocket|setTimeout|setInterval|Date|random|constructor|__proto__|prototype|this|async|await|Reflect|Proxy|Symbol|Atomics|SharedArrayBuffer|WebAssembly|Worker|importScripts|navigator|location|document|crypto|console|Deno|Buffer|module|exports)\b|while\s*\(\s*(true|1)\s*\)|for\s*\(\s*;\s*;\s*\)/;
const dir = path.join(root, "bot/plugins"); const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith(".js")) : [];
function candles(n, seed) { let s = seed; const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; let p = 100, drift = 0; const c = [], h = [], l = [], v = []; for (let i = 0; i < n; i++) { if (i % 40 === 0) drift = (r() - 0.5) * 0.006; const jump = r() < 0.06 ? (r() - 0.5) * 0.06 : 0; const d = (r() - 0.5) * 2 + drift * 100 + jump * 100; p = Math.max(1, p * (1 + d / 100)); c.push(p); h.push(p * (1 + r() / 100 + Math.abs(jump) / 2)); l.push(p * (1 - r() / 100 - Math.abs(jump) / 2)); v.push((100 + r() * 50) * (jump ? 3 : 1)); } return { c, h, l, v }; }
const built = `/tmp/gate-built-${process.pid}.js`, mod = `/tmp/gate-mod-${process.pid}.mjs`;
execSync(`node scripts/build.mjs ${built}`, { cwd: root, stdio: "pipe" }); execSync(`sh scripts/mkmod.sh ${built} ${mod}`, { cwd: root });
const M = await import(mod + "?" + Date.now());
for (const f of files) { const name = f.replace(/\.js$/, ""); const code = fs.readFileSync(path.join(dir, f), "utf8");
  if (!/^[a-z][a-z0-9_]{2,20}$/.test(name)) fails.push(name + ": bad name"); if (BUILTIN.includes(name)) fails.push(name + ": collides with built-in tool");
  const bad = code.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "").match(FORBID); if (bad) fails.push(name + ": forbidden token '" + bad[0] + "'");
  if (code.length > 6000) fails.push(name + ": too long");
  const pl = M.PLUGINS[name]; if (!pl) { fails.push(name + ": not registered by build"); continue; }
  if (typeof pl.vote !== "function") { fails.push(name + ": no vote()"); continue; }
  const d = pl.defaults || {}; if (!Object.keys(d).length || Object.entries(d).some(([k, v]) => !k.startsWith(name + "_") || !(typeof v === "number" || typeof v === "string"))) fails.push(name + ": defaults must be name_-prefixed numbers/strings");
  for (const [k, b] of Object.entries(pl.bounds || {})) if (!k.startsWith(name + "_") || !(Array.isArray(b) && b.length === 2 && b[0] < b[1])) fails.push(name + ": bad bounds " + k);
  for (const k of Object.keys(d)) if (typeof d[k] === "number" && !(pl.bounds || {})[k]) fails.push(name + ": numeric param without bounds: " + k);
  let nz = 0; for (let seed = 1; seed <= 24; seed++) { const x = candles(250, seed); const fz = (a) => Object.freeze(a); for (const k of Object.keys(x)) fz(x[k]); Object.freeze(x);
    for (const len of [0, 5, 30, 250]) { const xs = { c: x.c.slice(0, len), h: x.h.slice(0, len), l: x.l.slice(0, len), v: x.v.slice(0, len) }; const t0 = Date.now();
      try { const z1 = M.pluginVote(name, Object.assign({}, d), xs), z2 = M.pluginVote(name, Object.assign({}, d), xs); if (![-1, 0, 1].includes(z1)) fails.push(name + ": vote not in {-1,0,1}"); if (z1 !== z2) fails.push(name + ": non-deterministic"); if (z1 !== 0) nz++; } catch (e) { fails.push(name + ": threw " + e); }
      if (Date.now() - t0 > 200) fails.push(name + ": too slow"); } }
  if (M.PLUGIN_ERR[name]) fails.push(name + ": runtime errors during behavior check (" + M.PLUGIN_ERR[name] + ")"); if (!nz) fails.push(name + ": never votes (always 0)"); }
const libsPath = path.join(dir, "libs.json"); if (fs.existsSync(libsPath)) for (const l of JSON.parse(fs.readFileSync(libsPath, "utf8"))) { if (!/^\d+\.\d+\.\d+$/.test(l.version)) fails.push("lib " + l.name + ": version not pinned"); const fp = path.join(root, "bot/vendor", l.file); if (!fs.existsSync(fp) || crypto.createHash("sha256").update(fs.readFileSync(fp)).digest("hex") !== l.sha256) fails.push("lib " + l.name + ": missing/hash mismatch"); }
if (fails.length) { console.log("GATE FAIL\n" + fails.join("\n")); process.exit(1); } console.log("GATE OK plugins=" + files.length);
