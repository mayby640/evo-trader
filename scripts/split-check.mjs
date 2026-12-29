// verifies bot/src/*.js concatenate byte-for-byte into bot/worker.js (the file that is built and deployed).
import fs from "fs";
const order = ["10-core-signals.js", "20-market-context.js", "30-genomes-evolution.js", "50-bot.js"];
const cat = order.map(f => fs.readFileSync("bot/src/" + f, "utf8")).join("");
const orig = fs.readFileSync("bot/worker.js", "utf8");
if (cat !== orig) { console.error("SPLIT DRIFT: bot/src does not match bot/worker.js"); process.exit(1); }
console.log("split ok: " + order.join(" + ") + " == bot/worker.js (" + orig.length + " chars)");
