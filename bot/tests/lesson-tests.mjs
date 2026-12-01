// lesson weighting: sample x recency influence, tiers, supersede-not-delete, citation inputs. Offline.
import { lessonWeight, lessonTier, activeLessons, markSuperseded, parseReview } from "./worker.mjs";
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log("FAIL " + m); } else console.log("ok " + m); };
const D = 86400000, now = Date.parse("2026-12-02T00:00:00Z"), iso = d => new Date(d).toISOString();
const rec = (n, ageD, extra) => Object.assign({ ts: iso(now - ageD * D), market: "crypto", n, lessons: ["درس تجريبي عن السلوك"], note: "" }, extra || {});
// weight = min(1, n/30) * 2^(-age/7d)
ok(lessonWeight(rec(0, 0), now) === 0, "no trades = zero weight");
ok(Math.abs(lessonWeight(rec(30, 0), now) - 1) < 1e-9, "30 fresh trades = full weight");
ok(Math.abs(lessonWeight(rec(15, 0), now) - 0.5) < 1e-9, "15 fresh trades = half weight (sample factor)");
ok(Math.abs(lessonWeight(rec(30, 7), now) - 0.5) < 1e-9, "30 trades one week old = half weight (age half-life)");
ok(Math.abs(lessonWeight(rec(30, 14), now) - 0.25) < 1e-9, "30 trades two weeks old = quarter weight");
// tiers
ok(lessonTier(rec(30, 0), now).tier === "solid", "30+ trades fresh = solid");
ok(lessonTier(rec(30, 7), now).tier === "prelim", "30 trades a week old = prelim (aged out of solid)");
ok(lessonTier(rec(15, 0), now).tier === "prelim", "15 trades fresh = prelim");
ok(lessonTier(rec(10, 0), now).tier === "weak", "10 trades fresh = weak (weight under 0.5)");
ok(lessonTier(rec(60, 0, { superseded_by: iso(now) }), now).tier === "superseded", "marked record = superseded regardless of n");
// activeLessons: visibility floor 0.25, superseded excluded
const st = { lessons: [rec(30, 0), rec(30, 21), rec(10, 0, { superseded_by: iso(now) })] };
const al = activeLessons(st, now, 0.25);
ok(al.length === 1 && al[0].tier === "solid", "only the fresh 30-trade lesson is visible (aged <0.25 and superseded are hidden)");
ok(activeLessons(st, now, 0).length === 2, "minW=0 shows the aged one but never the superseded one");
// markSuperseded: match by first words, never deletes, solid guard needs newN>=30
const st2 = { lessons: [rec(30, 0), rec(15, 1)] };
st2.lessons[0].lessons = ["السبريد الواسع على العملات الصغيرة طبيعي"]; st2.lessons[1].lessons = ["الأخبار السيئة تسبق الهبوط"];
const m1 = markSuperseded(st2, ["السبريد الواسع"], iso(now), 20);
ok(m1.length === 0 && !st2.lessons[0].superseded_by, "a solid lesson is NOT superseded by a <30-trade review");
const m2 = markSuperseded(st2, ["السبريد الواسع"], iso(now), 60);
ok(m2.length === 1 && !!st2.lessons[0].superseded_by && st2.lessons[0].lessons.length === 1, "a solid lesson IS superseded by a 30+ review, and the record is kept");
const m3 = markSuperseded(st2, ["الأخبار السيئة"], iso(now), 12);
ok(m3.length === 1 && !!st2.lessons[1].superseded_by, "a prelim lesson is superseded by any review");
const m4 = markSuperseded(st2, ["درس غير موجود"], iso(now), 60);
ok(m4.length === 0, "unmatched supersede text is a no-op");
const m5 = markSuperseded(st2, ["السبريد"], iso(now + D), 60);
ok(m5.length === 0, "already-superseded records are not matched twice");
// parseReview: supersedes_ar parsed, tolerated missing
const pj = parseReview('{"lessons_ar":["درس واحد طويل بما يكفي للقبول"],"sample_note_ar":"عينة","supersedes_ar":["بداية درس قديم"],"hypotheses":[]}');
ok(pj.supersedes.length === 1 && pj.supersedes[0] === "بداية درس قديم", "parseReview returns supersedes_ar");
ok(parseReview('{"lessons_ar":[],"hypotheses":[]}').supersedes.length === 0, "missing supersedes_ar = empty list");
ok(parseReview("not json").supersedes.length === 0, "unparseable review = empty supersedes");
if (fail) { console.log("LESSON-TESTS FAILED: " + fail); process.exit(1); } console.log("lesson-tests all ok");
