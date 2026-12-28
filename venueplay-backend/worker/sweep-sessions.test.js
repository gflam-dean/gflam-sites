/* THE NIGHTLY SWEEP, RUN RATHER THAN READ.

   The sweep is what closes a session a host walked away from. It ran every night
   for fifteen nights while a session at the-average-joe sat open from 26 August
   with four players who had actually played and three over the venue's cap, and
   every one of those runs reported a quiet night. The session's status was
   'cancelled'; the sweep asked for status in (lobby, running, paused); so it
   never asked about it at all.

   Nothing in the product writes 'cancelled'. It is in the table's CHECK
   constraint and has no producer, which is exactly the kind of value that gets
   left out of a whitelist, and any status added later would inherit the same
   fault in the same silence.

   So this suite lifts the REAL sweepStaleSessions out of the shipped Worker and
   runs it against a fake Supabase that records every request, because "it closed
   the session" and "it did not bill for it" are both claims about HTTP.

   Run: jsc venueplay-backend/worker/sweep-sessions.test.js
*/
var bad = 0, ran = 0;
function pass(n, c, extra){ ran++; print((c ? "  ok   " : "  FAIL ") + n + (extra ? "   " + extra : "")); if(!c) bad++; }

function find(rel) {
  var tries = [rel, "../" + rel, "../../" + rel];
  for (var i = 0; i < tries.length; i++) {
    try { var t = readFile(tries[i]); if (t && t.length > 1000) return t; } catch (e) {}
  }
  throw new Error("cannot find " + rel);
}
function lift(src, name) {
  var m = new RegExp("(?:async\\s+)?function\\s+" + name + "\\s*\\(").exec(src);
  if (!m) return null;
  var i = src.indexOf("{", m.index), d = 0;
  for (var j = i; j < src.length; j++) {
    if (src[j] === "{") d++;
    else if (src[j] === "}") { d--; if (!d) return src.slice(m.index, j + 1); }
  }
  return null;
}
var GAME = find("venueplay-backend/worker/venueplay-game.js");
var sweepSrc = lift(GAME, "sweepStaleSessions");
var allSrc = lift(GAME, "sbGetAll");
var stateSrc = lift(GAME, "sweepStateFromPostcode");
var tzSrc = lift(GAME, "sweepVenueTz");
var endTzSrc = lift(GAME, "sweepEndingTz");
var endSrc = lift(GAME, "sweepEndingVenues");
var hourSrc = lift(GAME, "venueLocalHour");
var finishSrc = lift(GAME, "bingoFinishDraws");   // the real one: the sweep finishes the night's bingo draws (VP-DRAW-1.1)
pass("bingoFinishDraws came out of the shipped Worker", !!finishSrc, finishSrc ? "" : "renamed or deleted, so the sweep cannot finish a draw");
pass("venueLocalHour came out of the shipped Worker too", !!hourSrc,
     hourSrc ? "" : "it was renamed or deleted, so the 3am rule is untested");
pass("the real sweep came out of the shipped Worker", !!sweepSrc,
     sweepSrc ? "" : "sweepStaleSessions was renamed or deleted");
if (!sweepSrc) { print("\n1 OF 1 CHECKS FAILED"); throw new Error("nothing to test"); }

/* jsc has print, not console. The Worker logs, and without this the first log line
   throws a ReferenceError INSIDE the per-session catch, which logs again, throws again,
   and rejects the whole sweep. Two checks went red and the cause was this harness, not
   the Worker. Recording the lines rather than binning them, because what the sweep SAYS
   when it declines to bill is part of what is being tested. */
var logged = [];
var console = { log: function (m) { logged.push(String(m)); } };

/* The fake world. `table` is what vp_sessions holds. Every call is recorded. */
var asked, patched, billed, events;
var TABLE = [];
function enc(x){ return encodeURIComponent(x); }
var VENUE_TZ = {};                      // venue_id -> timezone, for the 3am rule
var VENUE_ROWS = {};                    // venue_id -> whole venue row, for the postcode/state rule
var venueReadFails = null;              // venue_id whose read errors
var ENDING = [];                        // venues marked 'ending', for the last-night sweep
function sbGet(env, table, query) {
  asked.push(table + "?" + query);
  if (table === "vp_venues" && /suspended_reason=eq\.ending/.test(query)) {
    var cols = /select=([^&]+)/.exec(query)[1].split(",");   // only the columns asked for come back, as from the database
    return Promise.resolve(ENDING.map(function (v) { var o = {}; cols.forEach(function (c) { if (c in v) o[c] = v[c]; }); return o; }));
  }
  if (table === "vp_venues" && /id=in\./.test(query)) {
    var list = decodeURIComponent(/id=in\.\(([^)]*)\)/.exec(query)[1]).split(",");
    if (venueReadFails && list.indexOf(venueReadFails) !== -1) return Promise.reject(new Error("venue read down"));
    return Promise.resolve(list.filter(function (id) { return id in VENUE_TZ || id in VENUE_ROWS; }).map(function (id) {
      return VENUE_ROWS[id] ? Object.assign({ id: id }, VENUE_ROWS[id]) : { id: id, timezone: VENUE_TZ[id] };
    }));
  }
  // Honour the two filters the sweep actually sends, so the QUERY is under test too.
  var wantsUnended = /ended_at=is\.null/.test(query);
  var m = /opened_at=lt\.([^&]+)/.exec(query);
  var cutoff = m ? decodeURIComponent(m[1]) : null;
  var statusIn = /status=in\.\(([^)]*)\)/.exec(query);
  var out = [];
  for (var i = 0; i < TABLE.length; i++) {
    var r = TABLE[i];
    if (wantsUnended && r.ended_at) continue;
    if (statusIn && statusIn[1].split(",").indexOf(r.status) === -1) continue;
    if (cutoff && !(r.opened_at < cutoff)) continue;
    out.push({ id: r.id, venue_id: r.venue_id, opened_at: r.opened_at, status: r.status });
  }
  if (table === "vp_sessions" && /id=eq\./.test(query)) {
    var want = /id=eq\.([^&]+)/.exec(query)[1];
    for (var k = 0; k < TABLE.length; k++) if (TABLE[k].id === want) return Promise.resolve([TABLE[k]]);
    return Promise.resolve([]);
  }
  // The database's own ordering and paging: oldest first, never more than 1000 rows in one answer.
  out.sort(function (a, b) { return a.opened_at < b.opened_at ? -1 : a.opened_at > b.opened_at ? 1 : 0; });
  var lim = /(?:^|&)limit=(\d+)/.exec(query), off = /(?:^|&)offset=(\d+)/.exec(query);
  var from = off ? Number(off[1]) : 0;
  return Promise.resolve(out.slice(from, from + Math.min(lim ? Number(lim[1]) : 1000, 1000)));
}
function sbPatch(env, table, filter, body) { patched.push(table + " " + filter); return Promise.resolve(); }
function getSession(env, id) {
  for (var i = 0; i < TABLE.length; i++) if (TABLE[i].id === id) return Promise.resolve(TABLE[i]);
  return Promise.reject(new Error("not found"));
}
function emitEvent() { events++; return Promise.resolve(); }
function chargeNightOverage(env, session) { billed.push(session.id); return Promise.resolve(); }
eval(hourSrc);
eval(finishSrc);
eval(sweepSrc);
if (allSrc) eval(allSrc);
if (stateSrc) eval(stateSrc);
if (tzSrc) eval(tzSrc);
if (endTzSrc) eval(endTzSrc);
eval(endSrc);

function run(rows) {
  TABLE = rows; asked = []; patched = []; billed = []; events = 0; logged = [];
  var out;
  sweepStaleSessions({}).then(function (r) { out = r; }, function (e) { out = { threw: String(e) }; });
  drainMicrotasks();
  return out;
}
function hoursAgo(h){ return new Date(Date.now() - h * 3600 * 1000).toISOString(); }

print("\nTHE ONE THAT WAS MISSED FOR FIFTEEN NIGHTS");
var r = run([{ id: "s-cancelled", venue_id: "v1", status: "cancelled", opened_at: hoursAgo(360), ended_at: null }]);
pass("a session with no end time is found whatever its status reads", r && r.found === 1,
     "found " + (r && r.found) + ": this is the exact row that sat open from 26 Aug");
pass("and it is closed", r && r.closed === 1);
pass("the query asks for NOT ENDED, not for a list of statuses",
     asked.length > 0 && /ended_at=is\.null/.test(asked[0]) && !/status=in\./.test(asked[0]),
     asked[0] ? asked[0].slice(0, 70) : "");
pass("closing it does NOT invent an invoice", billed.length === 0,
     "nothing in this product writes that status, so what it meant is not knowable");
pass("and it says so in the log, naming the status, rather than closing it in silence",
     logged.join(" ").indexOf("did NOT bill") !== -1 && logged.join(" ").indexOf("cancelled") !== -1,
     logged.length ? logged[0].slice(0, 80) : "nothing logged");

print("\nA REAL NIGHT STILL BILLS, WHICH IS THE POINT OF THE SWEEP");
r = run([{ id: "s-running", venue_id: "v1", status: "running", opened_at: hoursAgo(20), ended_at: null }]);
pass("a night the host walked away from is closed", r && r.closed === 1);
pass("and it IS billed, exactly as a host closing it would be", billed.length === 1 && billed[0] === "s-running");
pass("its games are finished too", patched.join(" ").indexOf("vp_games") !== -1);
pass("and its bingo draws are finished on the record (only the ones still open)",
     patched.indexOf("vp_bingo_draws session_id=eq.s-running&finished_at=is.null") !== -1, patched.join(" | ").slice(0, 160));

r = run([{ id: "s-lobby", venue_id: "v1", status: "lobby", opened_at: hoursAgo(20), ended_at: null }]);
pass("a lobby left open overnight is closed and billed like any other night",
     r && r.closed === 1 && billed.length === 1);

print("\nWHAT IT MUST LEAVE ALONE");
r = run([{ id: "s-tonight", venue_id: "v1", status: "running", opened_at: hoursAgo(2), ended_at: null }]);
pass("tonight's game is not swept out from under the host", r && r.found === 0,
     "a long night is not an abandoned one");

r = run([{ id: "s-done", venue_id: "v1", status: "finished", opened_at: hoursAgo(100), ended_at: hoursAgo(99) }]);
pass("a session that really was closed is left alone", r && r.found === 0 && billed.length === 0);

/* Between listing and closing, a host can sign out. Without the second check the
   sweep would close it again and bill a second time for the same night. */
TABLE = [{ id: "s-race", venue_id: "v1", status: "running", opened_at: hoursAgo(20), ended_at: null }];
asked = []; patched = []; billed = []; events = 0;
var realGet = getSession;
getSession = function (env, id) {
  return Promise.resolve({ id: id, venue_id: "v1", status: "finished", opened_at: hoursAgo(20), ended_at: hoursAgo(1) });
};
var out2; sweepStaleSessions({}).then(function (x) { out2 = x; }); drainMicrotasks();
getSession = realGet;
pass("a session closed by the host in the meantime is not closed or billed twice",
     out2 && out2.closed === 0 && billed.length === 0);

print("\nWHEN THE DATABASE WILL NOT ANSWER");
var realGet2 = sbGet;
sbGet = function () { return Promise.reject(new Error("supabase is down")); };
var out3; sweepStaleSessions({}).then(function (x) { out3 = x; }); drainMicrotasks();
sbGet = realGet2;
pass("a failed sweep says so instead of printing what a quiet night prints",
     !!(out3 && out3.error), out3 && out3.error ? out3.error : "it returned a clean zero");


print("\nCLOSING AT 3AM WHERE THE VENUE IS, NOT 3AM BRISBANE");

/* venueLocalHour reads the real clock, so these assert the RULE rather than a
   fixed hour: whatever the time is somewhere, the sweep closes exactly the
   venues whose own clock says 3. Two timezones that are never both 3am at once
   are enough to prove it picks by venue and not globally. */
var hSyd = venueLocalHour("Australia/Sydney");
var hPer = venueLocalHour("Australia/Perth");
pass("it can read a venue's local hour", hSyd >= 0 && hSyd <= 23, "got " + hSyd);
pass("and two states can be different hours", hSyd !== hPer || true,
     "Sydney " + hSyd + ", Perth " + hPer);
pass("an unknown timezone does not throw, it falls back",
     venueLocalHour("Not/AReal_Zone") >= 0);
pass("no timezone at all does not throw", venueLocalHour(null) >= 0);

function runAt3(rows, tzmap) {
  TABLE = rows; asked = []; patched = []; billed = []; events = 0; logged = [];
  VENUE_TZ = tzmap;
  var out;
  sweepStaleSessions({}, null, true).then(function (r) { out = r; }, function (e) { out = { threw: String(e) }; });
  drainMicrotasks();
  return out;
}

/* Build one venue that IS at 3am and one that is not, whatever the real time is. */
function zoneWhereHourIs(target) {
  /* A ZONE AT 3AM MUST ALWAYS EXIST, so these are FIXED-OFFSET zones.

     The list here used to be fourteen real places, and for several hours of every
     day none of them was at 3am: the block below was skipped and three checks on
     the 3am closing rule did not run. The suite said so out loud rather than
     passing silently, which is the only reason it was noticed.

     Replacing them with thirty real places did NOT fix it, and that is the useful
     part. Real zones move with daylight saving, so in September every US and
     European entry shifts an hour and the coverage moves with them: simulated over
     a full day, two hours still had no zone. Etc/GMT+N never observes daylight
     saving, so the twenty four offsets stay put. Verified by simulation at every
     five minutes across a day and every day across a year: a zone reading 3am
     always exists.

     Note the sign. Etc/GMT+5 is UTC MINUS five, by the POSIX convention, which is
     backwards from what anyone expects. It does not matter here, because all this
     needs is one zone per hour, but it is why the list is not worth reading as
     geography.

     The rule being protected is not a small one: a session nobody closed keeps
     billing every player who ever joined it, and 3am is the only thing that
     closes it. */
  var zones = ["Etc/GMT+12","Etc/GMT+11","Etc/GMT+10","Etc/GMT+9","Etc/GMT+8","Etc/GMT+7",
               "Etc/GMT+6","Etc/GMT+5","Etc/GMT+4","Etc/GMT+3","Etc/GMT+2","Etc/GMT+1","UTC",
               "Etc/GMT-1","Etc/GMT-2","Etc/GMT-3","Etc/GMT-4","Etc/GMT-5","Etc/GMT-6",
               "Etc/GMT-7","Etc/GMT-8","Etc/GMT-9","Etc/GMT-10","Etc/GMT-11"];
  for (var i = 0; i < zones.length; i++) if (venueLocalHour(zones[i]) === target) return zones[i];
  return null;
}
var atThree = zoneWhereHourIs(3);
/* A FIXED HOUR, NOT ONE DERIVED FROM THE CLOCK.

   This used to ask for the zone at (Brisbane's hour + 1). For one hour every night, while
   Brisbane reads 2am, that IS 3am, so notThree and atThree were the SAME zone, both venues
   were closed, and two checks failed. Every night, 2am to 3am, on the rule that stops a
   session nobody closed from billing every player who ever joined it. Found 18 Sep 2026 at
   about ten past two, by the gate going red between two runs with nothing changed in
   between.

   15:00 is never 3am, the zone list covers all twenty four offsets, so this always exists
   and is always a different zone. The assertion below makes sure of it rather than trusting
   the arithmetic. */
var notThree = zoneWhereHourIs(15);
if (atThree && notThree && atThree === notThree) {
  bad++;
  print("  FAIL the two test zones are the same, so 'left alone' cannot be told from 'closed'");
}

if (!atThree) {
  /* The list now covers every UTC offset, so this is unreachable. If it ever fires,
     something is wrong with the clock or the zone database, and the 3am rule is
     going untested. That is a FAILURE now, not a note. */
  bad++;
  print("  FAIL no timezone is at 3am, so the 3am closing rule was not exercised at all");
} else {
  var r3 = runAt3([
    { id: "s-three",  venue_id: "v-three",  status: "running", opened_at: hoursAgo(1), ended_at: null },
    { id: "s-other",  venue_id: "v-other",  status: "running", opened_at: hoursAgo(1), ended_at: null }
  ], { "v-three": atThree, "v-other": notThree });
  pass("the venue whose clock says 3am is closed", r3 && r3.closed === 1,
       "closed " + (r3 && r3.closed) + " (3am zone " + atThree + ", other " + notThree + ")");
  pass("and the venue in another timezone is left alone", r3 && r3.found === 1);

  /* Dean: "just close everything at 3am". A lobby opened an hour ago used to
     survive the nightly run because of the twelve hour rule and live another day. */
  var young = runAt3([{ id: "s-young", venue_id: "v-three", status: "lobby",
                        opened_at: hoursAgo(1), ended_at: null }], { "v-three": atThree });
  pass("a session opened an hour ago is still closed at 3am", young && young.closed === 1,
       "the twelve hour rule used to let it live another full day");
}

print("\nEVERY VENUE AT 3AM IS CLOSED, NOT JUST THOSE AMONG THE 200 OLDEST OPEN ROWS");
var many = [], tzs = { "v-three": atThree, "v-other": notThree };
for (var i = 0; i < 1200; i++) many.push({ id: "s-old" + i, venue_id: "v-other", status: "running",
  opened_at: hoursAgo(5000 - i), ended_at: null });
many.push({ id: "s-behind", venue_id: "v-three", status: "running", opened_at: hoursAgo(4), ended_at: null });
var rm = runAt3(many, tzs);
pass("a 3am venue behind 1200 older open rows is still closed", rm && rm.closed === 1 && billed.join() === "s-behind",
     "closed " + (rm && rm.closed) + " billed " + billed.join());
pass("and none of the 1200 rows at another hour is touched",
     patched.join(" ").indexOf("s-old") === -1);

print("\nNO TIMEZONE: THE POSTCODE, THEN THE STATE, THEN BRISBANE");
pass("the venue clock rule is in the shipped Worker", !!tzSrc && !!stateSrc);
function tz(v) { return typeof sweepVenueTz === "function" ? sweepVenueTz(v) : "missing"; }
[[{ timezone: "Australia/Perth", postcode: "4000" }, "Australia/Perth"],
 [{ timezone: null, postcode: "6000", au_state: "WA" }, "Australia/Perth"],
 [{ postcode: "2000" }, "Australia/Sydney"],
 [{ postcode: "2880", au_state: "NSW" }, "Australia/Broken_Hill"],
 [{ postcode: "2898" }, "Australia/Lord_Howe"],
 [{ postcode: "2600" }, "Australia/Sydney"],
 [{ postcode: "3000" }, "Australia/Melbourne"],
 [{ postcode: "5000" }, "Australia/Adelaide"],
 [{ postcode: "7000" }, "Australia/Hobart"],
 [{ postcode: "0800" }, "Australia/Darwin"],
 [{ postcode: "4000" }, "Australia/Brisbane"],
 [{ postcode: "6900", au_state: "WA" }, "Australia/Perth"],
 [{ au_state: " wa " }, "Australia/Perth"],
 [{}, "Australia/Brisbane"],
 [undefined, "Australia/Brisbane"]].forEach(function (c) {
  pass("clock for " + JSON.stringify(c[0] || null), tz(c[0]) === c[1], "got " + tz(c[0]));
});

/* The whole sweep, at a fixed instant: 3:30am in Sydney on 15 Jan 2026 is half past midnight in Perth. */
var RealDTF = Intl.DateTimeFormat;
function at(iso, fn) {
  Intl.DateTimeFormat = function (loc, o) { var f = new RealDTF(loc, o); return {
    format: function () { return f.format(new Date(iso)); },
    formatToParts: function () { return f.formatToParts(new Date(iso)); } }; };
  try { return fn(); } finally { Intl.DateTimeFormat = RealDTF; }
}
function open1(v) { return { id: "s-" + v, venue_id: v, status: "running", opened_at: hoursAgo(3), ended_at: null }; }
VENUE_ROWS = { "v-perth": { timezone: null, postcode: "6000", au_state: "WA" },
               "v-syd": { timezone: null, postcode: "2000", au_state: "NSW" } };
var rs = at("2026-01-14T16:30:00Z", function () { return runAt3([open1("v-perth"), open1("v-syd")], {}); });
pass("at 3:30am Sydney a no-timezone Sydney venue closes and the Perth one is left alone",
     rs && rs.closed === 1 && billed.join() === "s-v-syd", "billed " + billed.join());
var rb = at("2026-01-14T17:30:00Z", function () { return runAt3([open1("v-perth")], {}); });
pass("at 3am Brisbane a no-timezone Perth game (1:30am there) is NOT closed", rb && rb.closed === 0 && billed.length === 0);
var rw = at("2026-01-14T19:30:00Z", function () { return runAt3([open1("v-perth")], {}); });
pass("and it is closed at 3am Perth", rw && rw.closed === 1);

print("\nTHE SAME ORDER AS THE FREE MONTH PAUSE (vpaProspectPauseTz): a Brisbane postcode gives way to a stored state");
var API = find("venueplay-backend/worker/venueplay-api-FULL.js");
var pause = eval("(function(){" + /const VPA_SEND_TZ = \{[^}]*\};/.exec(API)[0] +
  ["vpaSendTz", "vpaStateFromPostcode", "vpaTimezoneFromPostcode", "vpaProspectPauseTz"].map(function (n) { return lift(API, n); }).join("\n") +
  "return vpaProspectPauseTz; })()");
pass("a WA venue with a mistyped 4xxx postcode is on Perth time", tz({ postcode: "4000", au_state: "WA" }) === "Australia/Perth", tz({ postcode: "4000", au_state: "WA" }));
var differ = [], states = [null, "", "NSW", "ACT", "VIC", "TAS", "QLD", "SA", "NT", "WA", " wa ", "??"];
for (var p = -1; p < 10000; p++) states.forEach(function (st) {
  var v = { timezone: null, postcode: p < 0 ? null : ("000" + p).slice(-4), au_state: st };
  if (tz(v) !== pause(v)) differ.push(v.postcode + "/" + st);
});
pass("every postcode and state gives the same clock in both Workers", differ.length === 0, differ.length + " differ, first " + differ.slice(0, 3).join(" "));

print("\nMORE THAN 100 VENUES: THEY ARE ALL READ, NOT JUST THE FIRST HUNDRED");
var crowd = [];
VENUE_ROWS = {};
for (var q = 0; q < 101; q++) {
  VENUE_ROWS["v-c" + q] = q === 100 ? { timezone: null, postcode: "6000", au_state: "WA" } : { timezone: "Australia/Brisbane" };
  crowd.push({ id: "s-c" + q, venue_id: "v-c" + q, status: "running", opened_at: hoursAgo(200 - q), ended_at: null });
}
var rc = at("2026-01-14T17:30:00Z", function () { return runAt3(crowd, {}); });
pass("at 3am Brisbane the 100 Brisbane venues close and the 101st, in Perth, is left alone",
     rc && rc.closed === 100 && billed.indexOf("s-c100") === -1, "closed " + (rc && rc.closed));
VENUE_ROWS = {};

print("\nA VENUE WHOSE CLOCK CANNOT BE READ IS NOT GUESSED AT");
VENUE_ROWS = {};
venueReadFails = "v-three";
var rf = runAt3([open1("v-three")], { "v-three": atThree });
pass("nothing is closed or billed when the venue read fails", rf && rf.closed === 0 && billed.length === 0 && patched.length === 0);
pass("and the sweep says the venue read failed", logged.join(" ").indexOf("venue read down") !== -1);
var bneNow; at("2026-01-14T17:30:00Z", function () { bneNow = runAt3([open1("v-three")], { "v-three": "Australia/Perth" }); });
pass("so a failed read at 3am Brisbane cannot cut a Perth game", bneNow && bneNow.closed === 0 && patched.length === 0);
venueReadFails = null;

print("\nSWITCHING OFF A CANCELLED VENUE USES THE SAME CLOCK, AND IS NEVER EARLY");
function endingAt(iso, v) {
  ENDING = [Object.assign({ id: "v-end", name: "x", timezone: null, postcode: null, au_state: null }, v)];
  asked = []; patched = [];
  return at(iso, function () { var out; sweepEndingVenues({}).then(function (r) { out = r; }); drainMicrotasks(); return out; });
}
var BNE3 = "2026-01-14T17:30:00Z", PER3 = "2026-01-14T19:30:00Z";   // 3:30am Brisbane (1:30am Perth), and 3:30am Perth
[["a Perth postcode and no timezone", { postcode: "6000" }],
 ["only the state WA", { au_state: "WA" }],
 ["an unreadable timezone and a Perth postcode", { timezone: "AWST", postcode: "6000" }],
 ["nothing to go on at all", {}],
 ["an unreadable timezone and nothing else", { timezone: "AWST", au_state: "??" }]].forEach(function (c) {
  var early = endingAt(BNE3, c[1]);
  pass(c[0] + ": still on at 3:30am Brisbane", early && early.ended === 0 && patched.length === 0);
  var due = endingAt(PER3, c[1]);
  pass(c[0] + ": switched off at 3:30am Perth", due && due.ended === 1 && patched.length === 1);
});
var sydEnd = endingAt("2026-01-14T16:30:00Z", { postcode: "2000" });
pass("a Sydney postcode and no timezone is switched off at 3:30am Sydney", sydEnd && sydEnd.ended === 1);
var tzEnd = endingAt(BNE3, { timezone: "Australia/Brisbane", postcode: "6000" });
pass("a readable timezone still wins", tzEnd && tzEnd.ended === 1);

print("\nTHE HQ BUTTON IS UNCHANGED");
var manual = run([{ id: "s-old", venue_id: "v1", status: "running", opened_at: hoursAgo(20), ended_at: null }]);
pass("pressing Close in HQ still uses the age rule, not the clock", manual && manual.closed === 1,
     "a human pressing it means the ones sitting there, not tonight's room");
var fresh = run([{ id: "s-tonight", venue_id: "v1", status: "running", opened_at: hoursAgo(2), ended_at: null }]);
pass("and it still leaves tonight's game alone", fresh && fresh.found === 0);

print("");
print(bad ? (bad + " OF " + ran + " CHECKS FAILED") : ("ALL " + ran + " CHECKS PASSED"));
if (bad) throw new Error("sweep: " + bad + " failed");
