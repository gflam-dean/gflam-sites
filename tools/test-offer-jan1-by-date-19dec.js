/* THE DECEMBER ROW ENDS BY THE DATE, NOT BY THE RELEASE DAY (row 659, review M1, 19 Dec 2026).

   Row 659 marked the `dec` row `ended: true` (the 1 Jan 2027 duty). The independent review (full-audit-18dec,
   D-code-breakers.md M1) found that shipped in Release 12 (Sun 20 Dec) it sends /gflam and /coaster to "This offer
   ended" with only the standard rate for the rest of December, while main sells OFFER-JAN-2027 there. So the row now
   carries `endsWithMonth: true`: vp-offer.js counts it ended only once its code's month is over, Brisbane time (the
   same codeEnded() inForce() already uses). This file proves, with fixed clocks only, never today's:
     - up to 31 Dec 2026 23:59:59.999 Brisbane every answer equals the tree WITHOUT the mark (the dec row exactly as
       on origin/main 7567d17f8),
     - from 1 Jan 2027 00:00 Brisbane every answer equals the tree with `ended: true` instead (the dec row exactly as
       row 659 / 22d21ea64 wrote it).
   "Every answer" = forDate, inForce, forPath for every offer address (key, code), whether each row is ended, the
   look page's offerFor (venueplay/look.html) for every row, and whether the offer page (venueplay/nsw.html endedNow,
   run with Date.now() held at the clock) shows the ended page for the row its address picks.

   Run from the repo root: jsc tools/test-offer-jan1-by-date-19dec.js
   Optional: jsc tools/test-offer-jan1-by-date-19dec.js -- <main vp-offer.js> <row-659 vp-offer.js> [<site vp-offer.js>]
   compares against those whole files instead of this tree's file with the mark swapped (used once, 19 Dec 2026, with
   git show origin/main:venueplay/app/vp-offer.js and 09a3cd908:venueplay/app/vp-offer.js). */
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
var ARGS = (typeof arguments !== "undefined") ? arguments : [];

var SITE = readFile(ARGS[2] || "venueplay/app/vp-offer.js");
var PAGE_LOOK = readFile("venueplay/look.html");
var PAGE_NSW = readFile("venueplay/nsw.html");

// The dec row exactly as origin/main 7567d17f8 has it, and exactly as row 659 (22d21ea64) wrote it.
var MAIN_DEC = "dec: { code: 'OFFER-DEC-2026',  date: '31 December 2026', day: '31 December', month: 'December' },";
var R659_DEC = "dec: { code: 'OFFER-DEC-2026',  date: '31 December 2026', day: '31 December', month: 'December', ended: true },";
var NEW_DEC = "dec: { code: 'OFFER-DEC-2026',  date: '31 December 2026', day: '31 December', month: 'December', endsWithMonth: true },";

var MAIN_SRC, R659_SRC;
if (ARGS[0] && ARGS[1]) {
  MAIN_SRC = readFile(ARGS[0]); R659_SRC = readFile(ARGS[1]);
  print("comparing against whole files: " + ARGS[0] + " and " + ARGS[1]);
} else {
  MAIN_SRC = SITE.replace(NEW_DEC, MAIN_DEC);
  R659_SRC = SITE.replace(NEW_DEC, R659_DEC);
}

print("1. the dec row on this tree");
ok("the dec row carries endsWithMonth: true (not ended: true): it ends by the date", SITE.indexOf(NEW_DEC) >= 0);
ok("...and the main reference holds main's dec row, the row-659 reference row 659's", MAIN_SRC.indexOf(MAIN_DEC) >= 0 && R659_SRC.indexOf(R659_DEC) >= 0);
ok("no row on this tree is marked endsWithMonth but dec and jan (jan: row 659 part 2, 23 Dec 2026, tools/test-offer-feb-rollover-23dec.js)", (SITE.match(/^\s*'?[\w-]+'?: \{ code: [^\n]*\bendsWithMonth:\s*true/gm) || []).length === 2);

function load(src) { var W = {}; (new Function("window", src))(W); return W.VPOffer; }
var V = load(SITE), VM = load(MAIN_SRC), VR = load(R659_SRC);
ok("this tree's vp-offer.js exports endedAt(key, nowMs)", typeof V.endedAt === "function");
function EA(k, t) { return typeof V.endedAt === "function" ? V.endedAt(k, t) : "NO endedAt"; }

// The look page's own offerFor, run against a given OFFERS.
var LOOK = (function () {
  var re = /<script>([\s\S]*?)<\/script>/g, m;
  while ((m = re.exec(PAGE_LOOK))) if (m[1].indexOf("LOOK PAGE LOGIC") >= 0) { var W = {}; (new Function("window", m[1]))(W); return W.VPLook; }
  return null;
})();
ok("the look page's logic block loads", !!(LOOK && LOOK.offerFor));

// The offer page's own endedNow (nsw.html), with Date.now() held at the clock.
var ENDED_NOW_SRC = (/function endedNow\(o\) \{[\s\S]*?\n  \}\n/.exec(PAGE_NSW) || [""])[0];
ok("nsw.html's endedNow is found", ENDED_NOW_SRC.length > 100, ENDED_NOW_SRC.length);
function pageEnded(row, t) {
  var RealNow = Date.now;
  Date.now = function () { return t; };
  try { return (new Function("o", ENDED_NOW_SRC + "\nreturn endedNow(o);"))(row); }
  finally { Date.now = RealNow; }
}

var PATHS = ["/gflam", "/gflam/", "/gflam/MPYXPG", "/coaster", "/coaster/ab12", "/nsw", "/offer-oct", "/offer-nov",
             "/offer-dec", "/offer-dec-countdown", "/offer-jan", "/offer-feb", "/offer-mar", "/"];
function endedOf(Vx, key, t) { return typeof Vx.endedAt === "function" ? Vx.endedAt(key, t) : !!Vx.OFFERS[key].ended; }
function answers(Vx, t) {
  var a = { forDate: Vx.forDate(t), inForce: Vx.inForce(t), paths: {}, ended: {}, look: {} };
  PATHS.forEach(function (p) {
    var r = Vx.forPath(p, t);
    a.paths[p] = r.key + " " + (r.row && r.row.code) + " page:" + (pageEnded(r.row, t) ? "ENDED" : "live");
  });
  for (var k in Vx.OFFERS) {
    a.ended[k] = endedOf(Vx, k, t);
    var lf = LOOK.offerFor(k, Vx.OFFERS, t);
    a.look[k] = lf.show ? "quotes " + lf.day : "ended";
  }
  return JSON.stringify(a);
}
function diff(x, y) {
  var a = JSON.parse(x), b = JSON.parse(y), out = [];
  ["forDate", "inForce"].forEach(function (k) { if (a[k] !== b[k]) out.push(k + " " + a[k] + " vs " + b[k]); });
  ["paths", "ended", "look"].forEach(function (g) { for (var k in a[g]) if (a[g][k] !== b[g][k]) out.push(g + "." + k + " " + a[g][k] + " vs " + b[g][k]); });
  return out.join("; ");
}

// Brisbane is UTC+10 all year: Brisbane h:m on y-mo-d is Date.UTC(...) - 10 h.
function bne(y, mo, d, h, mi, s, ms) { return Date.UTC(y, mo - 1, d, h || 0, mi || 0, s || 0, ms || 0) - 10 * 3600 * 1000; }
var BEFORE = [
  ["11 Nov 2026 noon", bne(2026, 11, 11, 12)],
  ["3 Dec 2026 noon", bne(2026, 12, 3, 12)],
  ["11 Dec 2026 noon", bne(2026, 12, 11, 12)],
  ["Sun 20 Dec 2026 00:00 (release day)", bne(2026, 12, 20, 0)],
  ["Sun 20 Dec 2026 noon", bne(2026, 12, 20, 12)],
  ["31 Dec 2026 23:59", bne(2026, 12, 31, 23, 59)],
  ["31 Dec 2026 23:59:59.999", bne(2026, 12, 31, 23, 59, 59, 999)]
];
var AFTER = [
  ["1 Jan 2027 00:00", bne(2027, 1, 1, 0)],
  ["1 Jan 2027 00:00:00.001", bne(2027, 1, 1, 0, 0, 0, 1)],
  ["1 Jan 2027 noon", bne(2027, 1, 1, 12)],
  ["15 Jan 2027 noon", bne(2027, 1, 15, 12)],
  ["31 Jan 2027 23:59", bne(2027, 1, 31, 23, 59)],
  ["1 Feb 2027 00:00", bne(2027, 2, 1, 0)],
  ["4 Apr 2027 noon (past the last row)", bne(2027, 4, 4, 12)],
  ["3 Dec 2027 noon (next December)", bne(2027, 12, 3, 12)]
];

print("2. up to 31 Dec 2026 23:59:59.999 Brisbane: exactly what main does today");
BEFORE.forEach(function (c) {
  var mine = answers(V, c[1]), main = answers(VM, c[1]);
  ok(c[0] + ": every answer equals main's", mine === main, diff(mine, main));
});
var D20 = bne(2026, 12, 20, 12);
ok("20 Dec noon: /gflam and /coaster sell OFFER-JAN-2027 on the live page (the M1 symptom is gone)",
   ["/gflam", "/coaster"].every(function (p) { var r = V.forPath(p, D20); return r.key === "jan" && r.row.code === "OFFER-JAN-2027" && !pageEnded(r.row, D20); }));
ok("20 Dec noon: forDate is dec and the dec row is not ended", V.forDate(D20) === "dec" && EA("dec", D20) === false);
ok("31 Dec 23:59:59.999: the dec row is still not ended", EA("dec", bne(2026, 12, 31, 23, 59, 59, 999)) === false);

print("3. from 1 Jan 2027 00:00 Brisbane: exactly what row 659 meant (the dec row ended)");
AFTER.forEach(function (c) {
  var mine = answers(V, c[1]), r659 = answers(VR, c[1]);
  ok(c[0] + ": every answer equals row 659's", mine === r659, diff(mine, r659));
});
ok("1 Jan 00:00: the dec row is ended", EA("dec", bne(2027, 1, 1, 0)) === true);
ok("1 Jan 00:00 Brisbane is 31 Dec 14:00 UTC: ended then, not at UTC midnight",
   EA("dec", Date.UTC(2026, 11, 31, 14, 0)) === true && EA("dec", Date.UTC(2026, 11, 31, 13, 59, 59, 999)) === false);
ok("the change is the dec row only: oct and nov stay ended, jan/feb/mar stay open, dec-countdown still ends on its own day",
   EA("oct", D20) === true && EA("nov", D20) === true && EA("jan", bne(2027, 1, 31, 23, 59)) === false && EA("feb", bne(2027, 3, 5)) === false &&
   EA("mar", bne(2027, 4, 5)) === false && EA("dec-countdown", bne(2027, 1, 1, 0)) === false);
ok("an unknown key is not ended (nothing to end)", EA("xyz", D20) === false);

print("4. the two references really differ after 1 Jan (so section 3 can fail)");
ok("main and row 659 disagree on 1 Jan 2027 00:00 (the dec row's ended state)", answers(VM, bne(2027, 1, 1, 0)) !== answers(VR, bne(2027, 1, 1, 0)));
ok("main and row 659 disagree on 20 Dec 2026 (the M1 bug: row 659 ends December early)", answers(VM, D20) !== answers(VR, D20), diff(answers(VM, D20), answers(VR, D20)));

finish();
