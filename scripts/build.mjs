// Build the deployable Worker: bot/worker.js + bot/plugins/*.js (+ vendored libs listed in bot/plugins/libs.json).
// usage: node scripts/build.mjs [out=/tmp/cfb/worker.js] [--no-plugins]
import fs from "fs"; import path from "path"; import crypto from "crypto";
const root = process.env.EVO_ROOT || path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const out = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "/tmp/cfb/worker.js";
const noPl = process.argv.includes("--no-plugins");
let src = fs.readFileSync(path.join(root, "bot/worker.js"), "utf8");
let libsCode = "const LIBS = {};", plCode = "const PLUGINS = {};";
if (!noPl) {
  const libsPath = path.join(root, "bot/plugins/libs.json"); const libs = fs.existsSync(libsPath) ? JSON.parse(fs.readFileSync(libsPath, "utf8")) : [];
  const parts = [];
  for (const l of libs) { if (!/^\d+\.\d+\.\d+$/.test(l.version)) throw new Error("lib version must be exact: " + l.name);
    const code = fs.readFileSync(path.join(root, "bot/vendor", l.file), "utf8"); const sha = crypto.createHash("sha256").update(code).digest("hex"); if (sha !== l.sha256) throw new Error("lib hash mismatch: " + l.name);
    parts.push(JSON.stringify(l.name) + ": (function(){ const module = { exports: {} }; const exports = module.exports;\n" + code + "\n; return module.exports; })()"); }
  libsCode = "const LIBS = {" + parts.join(",\n") + "};";
  const dir = path.join(root, "bot/plugins"); const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith(".js")).sort() : []; const pp = [];
  for (const f of files) { const code = fs.readFileSync(path.join(dir, f), "utf8"); const name = f.replace(/\.js$/, "");
    pp.push(JSON.stringify(name) + ": (function(){ const module = { exports: {} };\n" + code.replace(/^\s*export\s+default\s+/m, "module.exports = ") + "\n; return module.exports; })()"); }
  plCode = "const PLUGINS = {" + pp.join(",\n") + "};";
}
if (!src.includes("const LIBS = {}; /*@@LIBS@@*/") || !src.includes("const PLUGINS = {}; /*@@PLUGINS@@*/")) throw new Error("markers missing");
let cl = []; try { const { execSync } = await import("child_process"); cl = execSync("git log -400 --format=%h%x09%ad%x09%s --date=short", { cwd: root, maxBuffer: 1 << 24 }).toString().trim().split("\n").map(l => { const [h, d, ...r] = l.split("\t"); return { h, d, s: r.join(" ").slice(0, 160) }; }); } catch (e) { cl = []; }
const syms = [...new Set([...src.matchAll(/^(?:export )?(?:async )?function ([A-Za-z0-9_]+)/gm), ...src.matchAll(/^const ([A-Za-z0-9_]+)/gm), ...src.matchAll(/^  (?:async )?([a-zA-Z0-9_]+)\(/gm)].map(m => m[1]))].filter(n => n.length > 3 && !["catch", "while", "switch"].includes(n)).join(",");
for (const mk of ["const CHANGELOG = []; /*@@CHANGELOG@@*/", 'const CODE_INDEX = ""; /*@@CODEINDEX@@*/']) if (!src.includes(mk)) throw new Error("marker missing: " + mk);
src = src.replace("const CHANGELOG = []; /*@@CHANGELOG@@*/", () => "const CHANGELOG = " + JSON.stringify(cl) + ";").replace('const CODE_INDEX = ""; /*@@CODEINDEX@@*/', () => "const CODE_INDEX = " + JSON.stringify(syms) + ";");
src = src.replace("const LIBS = {}; /*@@LIBS@@*/", () => libsCode).replace("const PLUGINS = {}; /*@@PLUGINS@@*/", () => plCode);
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, src); console.log("built", out, src.length, "bytes");
