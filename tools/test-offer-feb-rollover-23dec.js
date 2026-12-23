/* THE JANUARY ROW ENDS BY THE DATE, AND WRITTEN_FOR FOLLOWS THE CAMPAIGN BY THE DATE (row 659, desk check 23 Dec 2026).

   The dec row ends on 1 Jan 2027 by itself (endsWithMonth, f5abbf71d). The jan row had no mark, so from 1 Feb 2027 00:00
   Brisbane: (a) /offer-jan would still show a live page for a code the Worker has ended, and (b) release-check.py's gate
   "no founding page has outlived its own deadline" (~2973) goes red for OFFER-JAN-2027 and blocks every release.
   WRITTEN_FOR ("the campaign being sent now") was typed 'jan'; it must be 'feb' from 7 Jan (the IN_FORCE row), 'mar' from 1 Feb,
   so VPOffer.writtenForAt(nowMs) derives it from IN_FORCE; the typed literal stays as the gate-read baseline.
   Fixed Brisbane clocks only, never today's. Run: python3 tools/jsc_sandbox.py tools/test-offer-feb-rollover-23dec.js */
var bad = 0, pass = 0;
function ok(n, c, extra) {
  if (c) { pass++; print("  ok   " + n); }
  else { bad++; print("  FAIL " + n + (extra !== undefined ? "   saw: " + extra : "")); }
}
function finish() {
  print("");
  if (bad) { print(bad + " OF " + (pass + bad) + " CHECKS FAILED"); throw new Error(bad + " failed"); }
  print("ALL " + pass + " CHECKS PASSED");
}
var SRC = readFile("venueplay/app/vp-offer.js");
var PAGE_NSW = readFile("venueplay/nsw.html");
function load(src) { var W = {}; (new Function("window", src))(W); return W.VPOffer; }
var V = load(SRC);
function bne(y, mo, d, h, mi, s, ms) { return Date.UTC(y, mo - 1, d, h || 0, mi || 0, s || 0, ms || 0) - 10 * 3600 * 1000; }

var ENDED_NOW_SRC = (/function endedNow\(o\) \{[\s\S]*?\n  \}\n/.exec(PAGE_NSW) || [""])[0];
function pageEnded(row, t) {
  var Real = Date.now; Date.now = function () { return t; };
  try { return (new Function("o", ENDED_NOW_SRC + "\nreturn endedNow(o);"))(row); } finally { Date.now = Real; }
}
function shows(path, t) {
  var r = V.forPath(path, t);
  return r.key + " " + r.row.code + " " + (pageEnded(r.row, t) ? "ENDED" : "live");
}

/* THE GATE, mirrored from tools/release-check.py (read, not run): offer_codes_marked_ended (~591-607) and 'no founding page
   has outlived its own deadline' (~2973-3011). A code written in vp-offer.js whose month ended before `today` (Brisbane date) is
   fine only when its row is marked `ended: true`, or `endsWithMonth: true` once the month is over, AND the page ends itself. */
var MONTHS = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
function brisbaneDay(t) { var d = new Date(t + 10 * 3600 * 1000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); }
function lastDay(y, m) { return Date.UTC(y, m + 1, 0); }
function gateRed(src, t) {
  var today = brisbaneDay(t), marked = {}, gone = [], m;
  var re1 = /\bcode:\s*'([A-Z]+-[A-Z]{3}-20\d\d)'[^}\n]*\bended:\s*true\b/g;
  while ((m = re1.exec(src))) marked[m[1]] = 1;
  var re2 = /\bcode:\s*'([A-Z]+-([A-Z]{3})-(20\d\d))'[^}\n]*\bendsWithMonth:\s*true\b/g;
  while ((m = re2.exec(src))) if (today > lastDay(Number(m[3]), MONTHS[m[2]])) marked[m[1]] = 1;
  var seen = {}, re3 = /\b(OFFER)-([A-Z]{3})-(20\d\d)\b/g;
  while ((m = re3.exec(src))) {
    var full = m[0]; if (seen[full] || !(m[2] in MONTHS)) continue; seen[full] = 1;
    if (today > lastDay(Number(m[3]), MONTHS[m[2]]) && !marked[full]) gone.push(full);
  }
  return gone;
}

var CLOCKS = [
  ["31 Dec 2026 23:59", bne(2026, 12, 31, 23, 59)],
  ["1 Jan 2027 00:00", bne(2027, 1, 1, 0)],
  ["2 Jan 2027 noon", bne(2027, 1, 2, 12)],
  ["6 Jan 2027 23:59", bne(2027, 1, 6, 23, 59)],
  ["7 Jan 2027 00:00", bne(2027, 1, 7, 0)],
  ["31 Jan 2027 23:59", bne(2027, 1, 31, 23, 59)],
  ["1 Feb 2027 00:00", bne(2027, 2, 1, 0)],
  ["1 Feb 2027 noon", bne(2027, 2, 1, 12)]
];
var T = {}; CLOCKS.forEach(function (c) { T[c[0]] = c[1]; });

print("1. the row and the source line the gate reads");
ok("the jan row carries endsWithMonth: true on its one line (release-check.py's regex needs code and mark on the same line)",
   /\bcode:\s*'OFFER-JAN-2027'[^}\n]*\bendsWithMonth:\s*true\b/.test(SRC));
ok("the dec row keeps its mark, and the feb and mar rows are not marked (not yet their month)",
   /\bcode:\s*'OFFER-DEC-2026'[^}\n]*\bendsWithMonth:\s*true\b/.test(SRC) && !/OFFER-FEB-2027[^}\n]*endsWithMonth/.test(SRC) && !/OFFER-MAR-2027[^}\n]*endsWithMonth/.test(SRC));
ok("the typed WRITTEN_FOR literal is still there for the gate's regex", /var\s+WRITTEN_FOR\s*=\s*'([a-z]{3})'/.test(SRC));

print("2. what each address shows at each Brisbane clock");
[["31 Dec 2026 23:59", "jan", "jan", "jan"], ["1 Jan 2027 00:00", "jan", "jan", "jan"], ["2 Jan 2027 noon", "jan", "jan", "jan"],
 ["6 Jan 2027 23:59", "jan", "jan", "jan"], ["7 Jan 2027 00:00", "jan", "jan", "jan"], ["31 Jan 2027 23:59", "jan", "jan", "jan"]].forEach(function (r) {
  var t = T[r[0]];
  ok(r[0] + ": /gflam and /coaster show the January row, live", shows("/gflam", t) === "jan OFFER-JAN-2027 live" && shows("/coaster", t) === "jan OFFER-JAN-2027 live", shows("/gflam", t) + " | " + shows("/coaster", t));
  ok(r[0] + ": /offer-dec and /offer-jan show the January row, live", shows("/offer-dec", t) === "jan OFFER-JAN-2027 live" && shows("/offer-jan", t) === "jan OFFER-JAN-2027 live", shows("/offer-dec", t) + " | " + shows("/offer-jan", t));
  ok(r[0] + ": /offer-feb is live", shows("/offer-feb", t) === "feb OFFER-FEB-2027 live", shows("/offer-feb", t));
});
["1 Feb 2027 00:00", "1 Feb 2027 noon"].forEach(function (n) {
  var t = T[n];
  ok(n + ": /gflam and /coaster show the February row, live", shows("/gflam", t) === "feb OFFER-FEB-2027 live" && shows("/coaster", t) === "feb OFFER-FEB-2027 live", shows("/gflam", t) + " | " + shows("/coaster", t));
  ok(n + ": /offer-jan and /offer-dec show the ENDED page (by the date, no Worker answer needed)", shows("/offer-jan", t) === "jan OFFER-JAN-2027 ENDED" && shows("/offer-dec", t) === "jan OFFER-JAN-2027 ENDED", shows("/offer-jan", t) + " | " + shows("/offer-dec", t));
  ok(n + ": the January row is ended and the February row is not", V.endedAt("jan", t) === true && V.endedAt("feb", t) === false);
  ok(n + ": /offer-feb is live", shows("/offer-feb", t) === "feb OFFER-FEB-2027 live", shows("/offer-feb", t));
});
ok("31 Jan 23:59: the January row is not ended yet", V.endedAt("jan", T["31 Jan 2027 23:59"]) === false);
ok("1 Feb 00:00 Brisbane is 31 Jan 14:00 UTC: ended then, not at UTC midnight",
   V.endedAt("jan", Date.UTC(2027, 0, 31, 14, 0)) === true && V.endedAt("jan", Date.UTC(2027, 0, 31, 13, 59, 59, 999)) === false);

print("3. the offer in force (what HQ set-ups and welcomes sell; the Worker copy is held equal by test-offer-start-deadline.js section 11)");
[["31 Dec 2026 23:59", "OFFER-JAN-2027"], ["1 Jan 2027 00:00", "OFFER-JAN-2027"], ["2 Jan 2027 noon", "OFFER-JAN-2027"], ["6 Jan 2027 23:59", "OFFER-JAN-2027"],
 ["7 Jan 2027 00:00", "OFFER-FEB-2027"], ["31 Jan 2027 23:59", "OFFER-FEB-2027"], ["1 Feb 2027 00:00", "OFFER-MAR-2027"], ["1 Feb 2027 noon", "OFFER-MAR-2027"]].forEach(function (r) {
  ok(r[0] + ": in force is " + r[1], V.inForce(T[r[0]]) === r[1], V.inForce(T[r[0]]));
});

print("4. WRITTEN_FOR follows the campaign by the date (the same day as the IN_FORCE row), never a hand edit");
ok("VPOffer.writtenForAt exists", typeof V.writtenForAt === "function");
function WF(t) { return typeof V.writtenForAt === "function" ? V.writtenForAt(t) : "NO writtenForAt"; }
[["31 Dec 2026 23:59", "jan"], ["1 Jan 2027 00:00", "jan"], ["2 Jan 2027 noon", "jan"], ["6 Jan 2027 23:59", "jan"],
 ["7 Jan 2027 00:00", "feb"], ["31 Jan 2027 23:59", "feb"], ["1 Feb 2027 00:00", "mar"], ["1 Feb 2027 noon", "mar"]].forEach(function (r) {
  ok(r[0] + ": written for " + r[1], WF(T[r[0]]) === r[1], WF(T[r[0]]));
});
ok("the row it names is never ended at that clock, so the typed words are never for a finished month",
   CLOCKS.every(function (c) { var k = WF(c[1]); return V.OFFERS[k] && V.endedAt(k, c[1]) === false; }));
ok("the row it names is on the IN_FORCE calendar at that clock (test-offer-start-deadline.js's rule)",
   CLOCKS.every(function (c) { var k = WF(c[1]); return V.OFFERS[k] && V.inForce(c[1]) === V.OFFERS[k].code; }));
ok("the exported WRITTEN_FOR is today's value (before any rollover date it is the jan row)", V.WRITTEN_FOR === WF(Date.now()));

print("5. the release gate stays green (mirror of release-check.py ~591-607 and ~2973-3011)");
CLOCKS.forEach(function (c) { ok(c[0] + ": no code outlived its deadline unmarked", gateRed(SRC, c[1]).length === 0, gateRed(SRC, c[1]).join(",")); });
ok("1 Jan 2027 00:00: the December code is the marked one (gate kept it)", gateRed(SRC.replace(/, endsWithMonth: true \}/g, " }"), bne(2027, 1, 1, 0)).indexOf("OFFER-DEC-2026") >= 0);
ok("the mirror can fail: with the jan mark removed the gate is red on 1 Feb and green on 31 Jan",
   gateRed(SRC.replace(/(OFFER-JAN-2027[^}\n]*), endsWithMonth: true/, "$1"), T["1 Feb 2027 00:00"]).join() === "OFFER-JAN-2027" &&
   gateRed(SRC.replace(/(OFFER-JAN-2027[^}\n]*), endsWithMonth: true/, "$1"), T["31 Jan 2027 23:59"]).length === 0);
finish();
