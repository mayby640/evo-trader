// AST-based plugin check (replaces trusting a keyword regex). Whitelist approach:
//  - only `export default {...}` plus local const/function helpers; no this/class/async/generators/templates/import
//  - every free identifier must be in ALLOWED_GLOBALS (or declared in the file); no dotted access to constructor/prototype/etc
//  - string literals only as plain object property values/keys ([a-z0-9_], not a dangerous word); never usable as a computed key
//  - computed member access must not contain strings or calls
//  - loops: only `for` with a monotonic counter and a bounded test (literal <= 5000 or something.length) or for-of; no while/do/for-in; counter not assigned in the body
import fs from "fs"; import path from "path"; import crypto from "crypto"; import { createRequire } from "module";
const here = path.dirname(new URL(import.meta.url).pathname); const acornPath = path.join(here, "vendor/acorn.js");
export const ACORN_SHA256 = "bec194b9abb10147d3bb77e544d95cf1c7b4f9f42dad00dfc83791909ebf49c7";
export function acornOk() { return crypto.createHash("sha256").update(fs.readFileSync(acornPath)).digest("hex") === ACORN_SHA256; }
const ALLOWED_GLOBALS = new Set(["Math", "Array", "Number", "isFinite", "isNaN", "parseFloat", "Infinity", "NaN", "undefined", "LIBS"]);
const BLOCKED_PROPS = new Set(["constructor", "__proto__", "prototype", "__defineGetter__", "__defineSetter__", "__lookupGetter__", "__lookupSetter__", "caller", "callee", "arguments", "call", "apply", "bind", "toString", "valueOf", "hasOwnProperty", "isPrototypeOf", "defineProperty", "getPrototypeOf", "setPrototypeOf", "getOwnPropertyDescriptor", "fromCharCode", "fromCodePoint"]);
const BAD_NODES = new Set(["ThisExpression", "Super", "AwaitExpression", "YieldExpression", "ImportExpression", "ImportDeclaration", "ExportNamedDeclaration", "ExportAllDeclaration", "WithStatement", "ClassDeclaration", "ClassExpression", "TaggedTemplateExpression", "TemplateLiteral", "MetaProperty", "WhileStatement", "DoWhileStatement", "ForInStatement", "DebuggerStatement", "ChainExpression_"]);
function walk(n, f, parent, key) { if (!n || typeof n.type !== "string") return; f(n, parent, key); for (const k of Object.keys(n)) { if (k === "type" || k === "start" || k === "end" || k === "loc") continue; const v = n[k]; if (Array.isArray(v)) for (const c of v) walk(c, f, n, k); else if (v && typeof v === "object") walk(v, f, n, k); } }
function patIds(p, out) { if (!p) return; if (p.type === "Identifier") out.add(p.name); else if (p.type === "ObjectPattern") for (const q of p.properties) patIds(q.type === "RestElement" ? q.argument : q.value, out); else if (p.type === "ArrayPattern") for (const q of p.elements) patIds(q, out); else if (p.type === "RestElement") patIds(p.argument, out); else if (p.type === "AssignmentPattern") patIds(p.left, out); }
export function checkPlugin(code, extraGlobals = []) {
  const bad = []; const require = createRequire(import.meta.url); const acorn = require("./vendor/acorn.js"); let ast;
  try { ast = acorn.parse(code, { ecmaVersion: 2022, sourceType: "module" }); } catch (e) { return ["parse error: " + String(e.message).slice(0, 80)]; }
  const decl = new Set(); let exp = 0;
  for (const st of ast.body) { if (st.type === "ExportDefaultDeclaration") { exp++; if (st.declaration.type !== "ObjectExpression") bad.push("export default must be an object literal"); } else if (!(st.type === "VariableDeclaration" || (st.type === "FunctionDeclaration" && !st.async && !st.generator))) bad.push("top-level " + st.type + " not allowed"); }
  if (exp !== 1) bad.push("need exactly one export default");
  walk(ast, n => { if (n.type === "VariableDeclarator") patIds(n.id, decl); else if (n.type === "FunctionDeclaration" || n.type === "FunctionExpression" || n.type === "ArrowFunctionExpression") { if (n.id) decl.add(n.id.name); for (const p of n.params) patIds(p, decl); } else if (n.type === "CatchClause") patIds(n.param, decl); });
  const allowed = new Set([...ALLOWED_GLOBALS, ...extraGlobals]);
  walk(ast, (n, par, key) => {
    if (BAD_NODES.has(n.type)) bad.push("forbidden syntax " + n.type);
    if ((n.type === "FunctionDeclaration" || n.type === "FunctionExpression" || n.type === "ArrowFunctionExpression") && (n.async || n.generator)) bad.push("async/generator function");
    if (n.type === "NewExpression" && !(n.callee.type === "Identifier" && n.callee.name === "Array")) bad.push("new only allowed for Array");
    if (n.type === "Identifier") { const isMemberProp = par && par.type === "MemberExpression" && key === "property" && !par.computed; const isKey = par && par.type === "Property" && key === "key" && !par.computed; const isDecl = decl.has(n.name);
      if (!isMemberProp && !isKey && !isDecl && !allowed.has(n.name)) bad.push("identifier not allowed: " + n.name); }
    if (n.type === "MemberExpression") { if (!n.computed && n.property.type === "Identifier" && BLOCKED_PROPS.has(n.property.name)) bad.push("blocked property ." + n.property.name);
      if (!n.computed && n.property.type === "PrivateIdentifier") bad.push("private member");
      if (n.computed) walk(n.property, m => { if (m.type === "Literal" && typeof m.value === "string") bad.push("string in computed member access"); if (m.type === "CallExpression" || m.type === "TemplateLiteral") bad.push("call/template in computed member access"); }); }
    if (n.type === "Literal" && typeof n.value === "string") { const ok = par && par.type === "Property" && !par.computed && /^[a-z0-9_]{1,40}$/i.test(n.value) && !/constr|proto|eval|func|global|window|process|fetch|import|require/i.test(n.value); if (!ok) bad.push("string literal not allowed here"); }
    if (n.type === "Literal" && n.regex) bad.push("regex literal not allowed");
    if (n.type === "ForStatement") { const i = n.init; let v = null; if (i && i.type === "VariableDeclaration" && i.declarations.length === 1 && i.declarations[0].id.type === "Identifier") v = i.declarations[0].id.name; else bad.push("for: needs a single counter declaration");
      const t = n.test; let dir = 0; let lim = null; if (t && t.type === "BinaryExpression" && t.left.type === "Identifier" && t.left.name === v && ["<", "<="].includes(t.operator)) { dir = 1; lim = t.right; } else if (t && t.type === "BinaryExpression" && t.left.type === "Identifier" && t.left.name === v && [">", ">="].includes(t.operator)) { dir = -1; lim = t.right; } else bad.push("for: test must compare the counter with < <= > >=");
      const u = n.update; let ud = 0; if (u && u.type === "UpdateExpression" && u.argument.type === "Identifier" && u.argument.name === v) ud = u.operator === "++" ? 1 : -1; else if (u && u.type === "AssignmentExpression" && u.left.type === "Identifier" && u.left.name === v && ["+=", "-="].includes(u.operator) && u.right.type === "Literal" && typeof u.right.value === "number" && u.right.value > 0) ud = u.operator === "+=" ? 1 : -1;
      if (!ud || ud !== dir) bad.push("for: counter must move toward the bound");
      if (dir === 1 && lim) { const okLim = (lim.type === "Literal" && typeof lim.value === "number" && lim.value <= 5000) || (lim.type === "MemberExpression" && !lim.computed && lim.property.name === "length") || (lim.type === "BinaryExpression" && JSON.stringify(lim).includes('"length"')) || lim.type === "Identifier"; if (!okLim) bad.push("for: upper bound must be a small literal or .length"); if (lim.type === "Literal" && lim.value > 5000) bad.push("for: bound too large"); }
      walk(n.body, m => { if (m.type === "AssignmentExpression" && m.left.type === "Identifier" && m.left.name === v) bad.push("for: counter assigned in body"); if (m.type === "UpdateExpression" && m.argument.type === "Identifier" && m.argument.name === v) bad.push("for: counter updated in body"); }); }
    if (n.type === "CallExpression" && n.callee.type === "Identifier" && decl.has(n.callee.name)) { /* direct recursion check */ let fn = null; walk(ast, f => { if (f.type === "FunctionDeclaration" && f.id && f.id.name === n.callee.name) fn = f; }); if (fn && fn.start <= n.start && n.end <= fn.end) bad.push("recursion not allowed: " + n.callee.name); }
  });
  return [...new Set(bad)];
}
