import {evidenceSearch} from "./worker.mjs"; import assert from "assert";
const src={changelog:[{h:"9c4eaf9",d:"2026-11-28",s:"hardening: genome-tagged trades + own-trade champion fitness, 30-trade promotion with degradation check"},{h:"249c80b",d:"2026-11-29",s:"position monitor: Telegram alert on +-2% move"},{h:"aaa1111",d:"2026-11-27",s:"wording"}],features:["news as a balance factor vs the technical signal"],symbols:"rankCands,posMonitor,newsAdj,selfAudit",flags:{position_alerts_2pct:true,events_calendar_events_loaded:5}};
let r=evidenceSearch("champion promotion",src); assert(r[0].includes("9c4eaf9")&&r[0].includes("2026-11-28"),r.join("|"));
r=evidenceSearch("position alert monitor",src); assert(r.some(x=>x.includes("249c80b"))&&r.some(x=>x.includes("posMonitor"))&&r.some(x=>x.includes("position_alerts_2pct")),r.join("|"));
r=evidenceSearch("rank candidates",src); assert(r.some(x=>x.includes("rankCands")),r.join("|"));
r=evidenceSearch("news balance technical",src); assert(r.some(x=>x.includes("feature")));
assert.deepEqual(evidenceSearch("zzzz qqqq",src),[]); assert.deepEqual(evidenceSearch("",src),[]);
console.log("evidence ok");
