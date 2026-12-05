/* WHO MAY HAND A VENUE'S ROOM OVER (6 Nov 2026, security review B1, finding F2).

   POST /room/handover had no sign in and no rate limit. A room's name is on /play/live for
   anyone, so a stranger could close every socket at a venue in the middle of a game, and do it
   again every six hours. Now the game Worker's roomHandoverAuth decides, and handleRoomHandover
   hands over only on signed: true (venueplay-room-handover.test.js holds that half).

   This runs the REAL roomHandoverAuth, rateLimit and requireStaff, lifted out of
   venueplay-game.js, against a scripted database and a scripted sign in, and then the real
   handleRoomHandover with it, end to end:
     - no sign in: not signed (refused upstream, 401, an ask only)
     - a sign in that does not verify: not signed
     - signed in, but not staff at THIS venue: not signed
     - the real caller, a console signed in as staff at the venue: signed
     - an HQ admin: signed
     - a burst from one network past the limit: limited (429), signed or not
     - a players' room only goes with the venue when it is that venue's session

   Run: jsc venueplay-backend/worker/room-handover-auth.test.js */
var bad = 0, ran = 0;
function pass(n, c, x) {
  if (typeof n !== "string") throw new Error("name first");
  if (typeof c !== "boolean") throw new Error("condition must be a boolean: " + n);
  ran++; print((c ? "  ok   " : "  FAIL ") + n + (x ? "   " + x : "")); if (!c) bad++;
}
function find(rel) {
  var t = [rel, "../" + rel, "../../" + rel];
  for (var i = 0; i < t.length; i++) { try { var s = readFile(t[i]); if (s && s.length > 500) return s; } catch (e) {} }
  throw new Error("cannot open " + rel);
}
function fnbody(src, name) {
  var m = new RegExp("\\n\\s*(?:async\\s+)?function\\s+" + name + "\\s*\\(").exec(src);
  if (!m) return null;
  var i = src.indexOf("{", m.index), d = 0;
  for (var j = i; j < src.length; j++) {
    if (src[j] === "{") d++;
    else if (src[j] === "}") { d--; if (!d) return src.slice(m.index, j + 1); }
  }
  return null;
}
function constLine(src, name) {
  var m = new RegExp("\\nconst " + name + "\\s*=[^\\n]*").exec(src);
  return m ? m[0].replace(/^\nconst /, "var ") : null;
}
var GAME = find("venueplay-backend/worker/venueplay-game.js");

/* ---- the scripted world ---- */
var NOW = 1000000;
var Date = function (t) { this.t = (t == null ? NOW : t); };
Date.now = function () { return NOW; };
Date.prototype.toISOString = function () { return "2026-11-26T00:00:00.000Z"; };
var VENUE = "11111111-1111-4111-8111-111111111111", OTHER = "22222222-2222-4222-8222-222222222222";
var HOST = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", STRANGER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    ADMIN = "cccccccc-cccc-4ccc-8ccc-cccccccccccc", ELSEWHERE = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
var reads = [];
var DB = {
  vp_venues: function (q) { return /slug=eq\.test-alpha/.test(q) ? [{ id: VENUE }] : /slug=eq\.test-beta/.test(q) ? [{ id: OTHER }] : []; },
  vp_venue_staff: function (q) {
    if (/auth_user_id=eq\.aaaaaaaa/.test(q) && (!/venue_id=/.test(q) || q.indexOf("venue_id=eq." + VENUE) >= 0)) return [{ id: "s1", role: "host", venue_id: VENUE }];
    if (/auth_user_id=eq\.dddddddd/.test(q) && (!/venue_id=/.test(q) || q.indexOf("venue_id=eq." + OTHER) >= 0)) return [{ id: "s2", role: "owner", venue_id: OTHER }];
    return [];
  },
  vp_platform_admins: function (q) { return /auth_user_id=eq\.cccccccc/.test(q) ? [{ auth_user_id: ADMIN, role: "owner" }] : []; },
  vp_sessions: function (q) { return (/join_code=eq\.QQQQQQ/.test(q) && (!/venue_id=/.test(q) || q.indexOf(VENUE) >= 0)) ? [{ id: "sess", venue_id: VENUE }] : []; }
};
function sbGet(env, table, query) { reads.push(table + "?" + query); return Promise.resolve(DB[table] ? DB[table](query) : []); }
/* the audit table: every insert is kept, and it can be told to fail (a database that is down) */
var audits = [], auditFail = false, auditSlow = false;
/* fake timers (jsc has none): a timer only fires when the test fires it, so "slow" is exact and nothing really waits */
var timers = [], timerSeq = 0;
function setTimeout(fn, ms) { var id = ++timerSeq; timers.push({ id: id, fn: fn, ms: ms }); return id; }
function clearTimeout(id) { timers = timers.filter(function (t) { return t.id !== id; }); }
function sbInsert(env, table, obj) {
  if (auditSlow) return new Promise(function () {});   // a database that never answers
  if (auditFail) return Promise.reject(new Error("database down"));
  audits.push({ table: table, row: obj }); return Promise.resolve(null);
}
function httpError(status, msg) { var e = new Error(msg); e.status = status; return e; }
/* The sign in: "Bearer ok:<uid>" verifies as that user, anything else is refused the way
   verifyJwtHS256 refuses (token-refusal.test.js holds the real decoder to that). */
function verifyHostJwt(request) {
  var h = request.headers.get("Authorization") || "", m = /^Bearer\s+ok:(\S+)$/.exec(h);
  if (!m) return Promise.reject(httpError(401, "Invalid token"));
  return Promise.resolve(m[1]);
}
function sha256Hex(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return Promise.resolve("h" + h); }
function assertVenueActive() { return Promise.resolve(); }
var CODES = {};
var SUSP = {};   // codes whose venue is suspended: venueByCode hides them unless asked with includeSuspended, as the real one does
function venueByCode(env, code, opts) { if (SUSP[code] && !(opts && opts.includeSuspended)) return Promise.resolve(null); return Promise.resolve(CODES[code] || null); }

/* ---- the real code ---- */
["UUID_RE", "JOIN_CODE_RE", "HANDOVER_MAX_PER_IP", "HANDOVER_AUDIT_MS", "ROOM_FORMATS", "ROOM_SLUG_RE"].forEach(function (n) {
  var l = constLine(GAME, n); pass("the Worker still defines " + n, !!l); if (l) (0, eval)(l);
});
var rlMem = new Map(), rlSweptAt = 0;
["rateLimit", "requireStaff", "assertUuid", "enc", "roomHandoverAuth", "roomHandoverAudit", "roomRace", "roomVenueCode", "roomVenueRooms", "handleRoomHandover", "roomHandOverAll", "roomStub"].forEach(function (n) {
  var b = fnbody(GAME, n); pass("the Worker still defines " + n, !!b); if (b) (0, eval)(b);
});
pass("the router passes roomHandoverAuth to the handover route",
     /path === '\/room\/handover'\)\s*return await handleRoomHandover\(request, env, json, roomHandoverAuth\)/.test(GAME));

function URL(u) {
  var m = /^[a-z]+:\/\/[^\/]+(\/[^?]*)?(\?(.*))?$/.exec(u);
  this.pathname = (m && m[1]) || "/";
  var q = {}; ((m && m[3]) || "").split("&").forEach(function (kv) { if (!kv) return; var p = kv.split("="); q[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ""); });
  this.searchParams = { get: function (k) { return q.hasOwnProperty(k) ? q[k] : null; } };
}
function Response(body, init) { this.status = (init && init.status) || 200; this._json = body ? JSON.parse(body) : null; }
Response.prototype.json = function () { return Promise.resolve(this._json); };
function json(obj, status) { return new Response(JSON.stringify(obj), { status: status || 200 }); }
var ROOM_NAME_RE = /^[A-Za-z0-9-]{3,90}$/;
function req(url, auth, ip) {
  var h = { "cf-connecting-ip": ip || "203.0.113.7" };
  if (auth) h.Authorization = auth;
  return { url: url, method: "POST", headers: { get: function (k) { return h.hasOwnProperty(k) ? h[k] : null; } } };
}
var roomCalls = [];
var ENV = { IP_HASH_SALT: "t", ROOM: { idFromName: function (n) { return n; },
  get: function (id) { return { fetch: function (u) { roomCalls.push(id + " " + u); return Promise.resolve(json(/\/ask$/.test(u) ? { ok: true, asked: 1 } : { ok: true, closed: 2 })); } }; } } };

(async function () {
  var five = roomVenueRooms("test-alpha");
  CODES[five[0].slice(3)] = VENUE;
  var bingo = five[0];
  function fresh() { rlMem.clear(); roomCalls = []; reads = []; }

  print("== who is signed ==");
  fresh();
  var a = await roomHandoverAuth(req("https://w/room/handover?room=" + bingo), ENV, bingo, "");
  pass("no Authorization header: not signed, and the database is not even asked", a.signed === false && reads.length === 0, JSON.stringify(a));
  a = await roomHandoverAuth(req("https://w/room/handover?room=" + bingo, "Bearer rubbish"), ENV, bingo, "");
  pass("a sign in that does not verify: not signed", a.signed === false);
  a = await roomHandoverAuth(req("https://w/room/handover?room=" + bingo, "Bearer ok:" + STRANGER), ENV, bingo, "test-alpha");
  pass("signed in, but staff nowhere: not signed", a.signed === false);
  a = await roomHandoverAuth(req("https://w/room/handover?room=" + bingo, "Bearer ok:" + ELSEWHERE), ENV, bingo, "test-alpha");
  pass("signed in as staff at ANOTHER venue: not signed for this one", a.signed === false);
  a = await roomHandoverAuth(req("https://w/room/handover?room=" + bingo, "Bearer ok:" + HOST), ENV, bingo, "test-alpha");
  pass("the real caller, a console signed in as staff at the venue it names: signed", a.signed === true && a.user === HOST, JSON.stringify(a));
  a = await roomHandoverAuth(req("https://w/room/handover?room=" + bingo, "Bearer ok:" + HOST), ENV, bingo, "");
  pass("the same console with no venue named: the room's own code is the venue's, signed", a.signed === true);
  a = await roomHandoverAuth(req("https://w/room/handover?room=" + bingo, "Bearer ok:" + ELSEWHERE), ENV, bingo, "");
  pass("staff at another venue naming this venue's room by its code: not signed", a.signed === false);
  a = await roomHandoverAuth(req("https://w/room/handover?room=" + bingo, "Bearer ok:" + ADMIN), ENV, bingo, "test-alpha");
  pass("an HQ admin (View as): signed", a.signed === true);
  a = await roomHandoverAuth(req("https://w/room/handover?room=vp-QQQQQQ", "Bearer ok:" + HOST), ENV, "vp-QQQQQQ", "");
  pass("a session's own join code is found to be the venue's: signed", a.signed === true);
  a = await roomHandoverAuth(req("https://w/room/handover?room=vp-WWWWWW", "Bearer ok:" + ELSEWHERE), ENV, "vp-WWWWWW", "");
  pass("a room no venue owns, named with no venue, is NOT handed over by staff of some other venue (846)", a.signed === false && a.refused === true, JSON.stringify(a));
  a = await roomHandoverAuth(req("https://w/room/handover?room=vp-WWWWWW", "Bearer ok:" + ADMIN), ENV, "vp-WWWWWW", "");
  pass("an HQ owner or accounts admin may (the one cross-venue case)", a.signed === true);
  a = await roomHandoverAuth(req("https://w/room/handover?room=vp-WWWWWW", "Bearer ok:" + STRANGER), ENV, "vp-WWWWWW", "");
  pass("and it is refused to a sign in that is staff nowhere", a.signed === false && a.refused === true);
  a = await roomHandoverAuth(req("https://w/room/handover?room=" + bingo, "Bearer ok:" + HOST), ENV, bingo, "no-such-venue");
  pass("a venue that does not exist: not signed, refused", a.signed === false && a.refused === true);

  print("== a players' room goes with the venue only when it is the venue's ==");
  a = await roomHandoverAuth(req("https://w/room/handover?room=vp-QQQQQQ", "Bearer ok:" + HOST), ENV, "vp-QQQQQQ", "test-alpha");
  pass("this venue's session code: extra", a.signed === true && a.extra === true);
  a = await roomHandoverAuth(req("https://w/room/handover?room=vp-ZZZZZZ", "Bearer ok:" + HOST), ENV, "vp-ZZZZZZ", "test-alpha");
  pass("somebody else's room named beside this venue: not extra", a.signed === true && a.extra === false);

  print("== 846: a login from one venue cannot hand over another venue's room ==");
  var fiveB = roomVenueRooms("test-beta");
  CODES[fiveB[0].slice(3)] = OTHER;
  var trivA = five[1], trivB = fiveB[1];
  var NOT_ALLOWED = JSON.stringify({ error: "Not allowed." });
  function handoverCalls() { return roomCalls.filter(function (c) { return /\/handover/.test(c); }); }

  fresh(); audits = [];
  a = await roomHandoverAuth(req("https://w/room/handover?room=" + trivA, "Bearer ok:" + ELSEWHERE), ENV, trivA, "");
  pass("venue B's login, A's trivia room, no venue named: refused (was signed)", a.signed === false && a.refused === true, JSON.stringify(a));
  a = await roomHandoverAuth(req("https://w/room/handover?room=" + trivA, "Bearer ok:" + ELSEWHERE), ENV, trivA, "test-alpha");
  pass("venue B's login naming venue A: refused", a.signed === false && a.refused === true);
  a = await roomHandoverAuth(req("https://w/room/handover?room=" + bingo, "Bearer ok:" + ELSEWHERE), ENV, bingo, "test-beta");
  pass("venue B's login naming ITSELF but A's room by name: refused", a.signed === false && a.refused === true);
  a = await roomHandoverAuth(req("https://w/room/handover?room=" + trivB, "Bearer ok:" + HOST), ENV, trivB, "");
  pass("venue A's login on B's trivia room, no venue: refused", a.signed === false && a.refused === true);
  a = await roomHandoverAuth(req("https://w/room/handover?room=" + bingo, "Bearer ok:" + HOST), ENV, bingo, "test-beta");
  pass("venue A's login naming B (not staff there): refused", a.signed === false && a.refused === true);

  print("== 846 review: a room whose OWNER venue is suspended is still that venue's ==");
  var SUSPENDED_VENUE = "33333333-3333-4333-8333-333333333333", fiveC = roomVenueRooms("test-gamma");
  CODES[fiveC[0].slice(3)] = SUSPENDED_VENUE; SUSP[fiveC[0].slice(3)] = true;
  fresh(); audits = [];
  var s1 = await handleRoomHandover(req("https://w/room/handover?room=" + fiveC[0] + "&venue=test-alpha", "Bearer ok:" + HOST), ENV, json, roomHandoverAuth);
  pass("venue A's login naming itself but a suspended venue's room: 403, nothing asked or closed", s1.status === 403 && roomCalls.length === 0, s1.status + " " + roomCalls.join(" | "));
  pass("and the row says refused, owner = the suspended venue", audits.length === 1 && audits[0].row.action === "room_handover_refused" && audits[0].row.detail.owner_venue === SUSPENDED_VENUE, JSON.stringify(audits));
  fresh(); audits = [];
  var s2 = await handleRoomHandover(req("https://w/room/handover?room=" + fiveC[0], "Bearer ok:" + HOST), ENV, json, roomHandoverAuth);
  pass("the same with no venue named: 403, nothing closed", s2.status === 403 && roomCalls.length === 0);
  fresh();
  var s3 = await handleRoomHandover(req("https://w/room/handover?room=" + fiveC[0] + "&venue=test-alpha", "Bearer ok:" + HOST), ENV, json, roomHandoverAuth);
  pass("the 403 body is the same one as for any other refusal", JSON.stringify(s3._json) === NOT_ALLOWED);

  print("== the route: refused is 403, one message, nothing asked, nothing closed ==");
  fresh(); audits = [];
  var x1 = await handleRoomHandover(req("https://w/room/handover?room=" + trivA, "Bearer ok:" + ELSEWHERE), ENV, json, roomHandoverAuth);
  pass("cross-venue, no venue named: 403 and not one room call", x1.status === 403 && roomCalls.length === 0, x1.status + " " + roomCalls.join(" | "));
  fresh();
  var x2 = await handleRoomHandover(req("https://w/room/handover?room=" + trivA + "&venue=test-alpha", "Bearer ok:" + ELSEWHERE), ENV, json, roomHandoverAuth);
  pass("cross-venue, venue named: 403 and not one room call", x2.status === 403 && roomCalls.length === 0);
  fresh();
  var x3 = await handleRoomHandover(req("https://w/room/handover?room=" + trivA + "&venue=no-such-venue", "Bearer ok:" + ELSEWHERE), ENV, json, roomHandoverAuth);
  fresh();
  var x4 = await handleRoomHandover(req("https://w/room/handover?room=" + trivA + "&venue=test-alpha", "Bearer ok:" + STRANGER), ENV, json, roomHandoverAuth);
  pass("a venue that does not exist and a venue that is not yours give the SAME answer",
       x3.status === 403 && x2.status === 403 && x4.status === 403 && JSON.stringify(x3._json) === JSON.stringify(x2._json) && JSON.stringify(x2._json) === NOT_ALLOWED && JSON.stringify(x4._json) === NOT_ALLOWED,
       JSON.stringify([x3._json, x2._json, x4._json]));
  fresh();
  var x5 = await handleRoomHandover(req("https://w/room/handover?room=" + trivA), ENV, json, roomHandoverAuth);
  pass("no sign in at all: still the 401 ask, nothing closed", x5.status === 401 && x5._json.handed_over === false && handoverCalls().length === 0);
  fresh();
  var x6 = await handleRoomHandover(req("https://w/room/handover?room=" + trivA, "Bearer rubbish"), ENV, json, roomHandoverAuth);
  pass("a sign in that does not verify: still the 401 ask, nothing closed", x6.status === 401 && handoverCalls().length === 0);

  print("== the audit row ==");
  fresh(); audits = [];
  await handleRoomHandover(req("https://w/room/handover?room=" + trivA, "Bearer ok:" + ELSEWHERE), ENV, json, roomHandoverAuth);
  var rr = audits[0] && audits[0].row;
  pass("a refused cross-venue try writes one room_handover_refused row", audits.length === 1 && audits[0].table === "vp_admin_audit" && rr.action === "room_handover_refused", JSON.stringify(audits));
  pass("it says who (login id), which room, and that it was refused", !!rr && rr.detail.by === ELSEWHERE && rr.detail.room === trivA && rr.detail.outcome === "refused" && rr.target === "room:" + trivA, JSON.stringify(rr));
  fresh(); audits = [];
  await handleRoomHandover(req("https://w/room/handover?room=" + bingo + "&venue=test-beta", "Bearer ok:" + ELSEWHERE), ENV, json, roomHandoverAuth);
  rr = audits[0] && audits[0].row;
  pass("naming its own venue but another's room: the row has from_venue = B and owner_venue = A", !!rr && rr.detail.from_venue === OTHER && rr.detail.owner_venue === VENUE && rr.detail.from_slug === "test-beta", JSON.stringify(rr));
  fresh(); audits = [];
  var own = await handleRoomHandover(req("https://w/room/handover?room=" + trivA + "&venue=test-alpha", "Bearer ok:" + HOST), ENV, json, roomHandoverAuth);
  rr = audits[0] && audits[0].row;
  pass("venue A on its own room: handed over, five rooms", own.status === 200 && own._json.rooms === 5 && handoverCalls().length === 5);
  pass("and one room_handover row: who, role, from venue, the room, when", audits.length === 1 && rr.action === "room_handover" && rr.detail.by === HOST && rr.detail.role === "host" &&
       rr.detail.from_venue === VENUE && rr.detail.room === trivA && rr.detail.outcome === "allowed" && rr.detail.at === "2026-11-26T00:00:00.000Z", JSON.stringify(rr));
  fresh(); audits = [];
  var own2 = await handleRoomHandover(req("https://w/room/handover?room=" + bingo, "Bearer ok:" + HOST), ENV, json, roomHandoverAuth);
  rr = audits[0] && audits[0].row;
  pass("a console that names no venue but whose room code is its venue's own: handed over, owner_venue = its venue", own2.status === 200 && !!rr && rr.detail.owner_venue === VENUE && rr.action === "room_handover", JSON.stringify(rr));
  fresh(); audits = [];
  await handleRoomHandover(req("https://w/room/handover?room=vp-WWWWWW", "Bearer ok:" + ADMIN), ENV, json, roomHandoverAuth);
  rr = audits[0] && audits[0].row;
  pass("an HQ admin on a room nobody owns: allowed, and the row says hq_admin", !!rr && rr.action === "room_handover" && rr.detail.role === "hq_admin", JSON.stringify(rr));
  fresh(); audits = [];
  var hv = await handleRoomHandover(req("https://w/room/handover?room=" + trivA + "&venue=test-alpha", "Bearer ok:" + HOST), ENV, json, roomHandoverAuth);
  var closedNames = handoverCalls().map(function (c) { return c.split(" ")[0]; }).sort().join(",");
  pass("the row lists the rooms ACTUALLY handed over: the venue's five, the same ones the route closed", audits.length === 1 && audits[0].row.detail.handed_rooms.slice().sort().join(",") === closedNames && audits[0].row.detail.handed_rooms.length === 5, JSON.stringify(audits[0] && audits[0].row.detail.handed_rooms) + " vs " + closedNames);
  fresh(); audits = [];
  await handleRoomHandover(req("https://w/room/handover?room=" + trivB + "&venue=test-alpha", "Bearer ok:" + HOST), ENV, json, roomHandoverAuth);
  pass("naming its own venue with ANOTHER venue's unowned format room: allowed, but handed_rooms is only its own five (not that room)", audits.length === 1 && audits[0].row.action === "room_handover" && audits[0].row.detail.handed_rooms.length === 5 && audits[0].row.detail.handed_rooms.indexOf(trivB) < 0 && audits[0].row.detail.room === trivB && handoverCalls().every(function (c) { return c.indexOf(trivB) < 0; }), JSON.stringify(audits[0] && audits[0].row.detail));
  fresh(); audits = [];
  await handleRoomHandover(req("https://w/room/handover?room=vp-QQQQQQ&venue=test-alpha", "Bearer ok:" + HOST), ENV, json, roomHandoverAuth);
  pass("this venue's own session room goes with it and is listed", audits.length === 1 && audits[0].row.detail.handed_rooms.length === 6 && audits[0].row.detail.handed_rooms.indexOf("vp-QQQQQQ") >= 0);
  fresh(); audits = [];
  await handleRoomHandover(req("https://w/room/handover?room=vp-WWWWWW", "Bearer ok:" + ADMIN), ENV, json, roomHandoverAuth);
  pass("no venue named: only the named room is listed", audits.length === 1 && audits[0].row.detail.handed_rooms.join(",") === "vp-WWWWWW");
  fresh(); audits = [];
  await handleRoomHandover(req("https://w/room/handover?room=" + trivA, "Bearer ok:" + ELSEWHERE), ENV, json, roomHandoverAuth);
  pass("a refused row lists no rooms", audits.length === 1 && audits[0].row.detail.handed_rooms.length === 0);
  fresh(); audits = [];
  await handleRoomHandover(req("https://w/room/handover?room=" + trivA), ENV, json, roomHandoverAuth);
  await handleRoomHandover(req("https://w/room/handover?room=" + trivA, "Bearer rubbish"), ENV, json, roomHandoverAuth);
  pass("no sign in, or one that does not verify: no row (nobody to name, only an ask)", audits.length === 0);

  print("== a failed audit write changes nothing ==");
  fresh(); audits = []; auditFail = true;
  var f1 = await handleRoomHandover(req("https://w/room/handover?room=" + trivA + "&venue=test-alpha", "Bearer ok:" + HOST), ENV, json, roomHandoverAuth);
  pass("the venue's own handover still goes through", f1.status === 200 && handoverCalls().length === 5, String(f1.status));
  fresh();
  var f2 = await handleRoomHandover(req("https://w/room/handover?room=" + trivA, "Bearer ok:" + ELSEWHERE), ENV, json, roomHandoverAuth);
  pass("a cross-venue try is STILL refused, 403, nothing closed", f2.status === 403 && roomCalls.length === 0, String(f2.status));
  auditFail = false;


  print("== a slow audit write never holds up a handover (867) ==");
  async function ticks() { for (var z = 0; z < 40; z++) await Promise.resolve(); }
  pass("the audit time limit is at most 1.5 seconds", HANDOVER_AUDIT_MS > 0 && HANDOVER_AUDIT_MS <= 1500, String(HANDOVER_AUDIT_MS));
  fresh(); audits = []; timers = []; auditSlow = true;
  var slowDone = null;
  var slowP = handleRoomHandover(req("https://w/room/handover?room=" + trivA + "&venue=test-alpha", "Bearer ok:" + HOST), ENV, json, roomHandoverAuth).then(function (r) { slowDone = r; return r; });
  await ticks();
  pass("a hung insert is raced against a timer no longer than the limit", timers.length === 1 && timers[0].ms === HANDOVER_AUDIT_MS, JSON.stringify(timers.map(function (t) { return t.ms; })));
  pass("and nothing is closed while the audit is still being waited for (the limit, not the database, decides)", slowDone === null && handoverCalls().length === 0);
  timers[0].fn();
  var sr = await slowP;
  pass("when the limit passes the venue's own handover goes ahead as normal: 200, all five rooms", sr.status === 200 && sr._json.ok === true && handoverCalls().length === 5, String(sr.status));
  pass("and no row was kept (the insert never answered)", audits.length === 0);
  fresh(); audits = []; timers = [];
  var slowRef = null;
  var slowRP = handleRoomHandover(req("https://w/room/handover?room=" + trivA, "Bearer ok:" + ELSEWHERE), ENV, json, roomHandoverAuth).then(function (r) { slowRef = r; return r; });
  await ticks();
  timers.length && timers[0].fn();
  var srr = await slowRP;
  pass("a cross-venue try with a hung audit is STILL refused 403, nothing closed", srr.status === 403 && roomCalls.length === 0, String(srr.status));
  auditSlow = false;
  fresh(); audits = []; timers = [];
  var fast = await handleRoomHandover(req("https://w/room/handover?room=" + trivA + "&venue=test-alpha", "Bearer ok:" + HOST), ENV, json, roomHandoverAuth);
  pass("a fast insert is still audited, the answer is 200 and the timer is cleared", fast.status === 200 && audits.length === 1 && audits[0].row.action === "room_handover" && timers.length === 0, audits.length + " rows, " + timers.length + " timers");
  fresh(); audits = []; timers = []; auditFail = true;
  var failed = await handleRoomHandover(req("https://w/room/handover?room=" + trivA + "&venue=test-alpha", "Bearer ok:" + HOST), ENV, json, roomHandoverAuth);
  pass("a failing insert is still swallowed: 200, five rooms, no throw, timer cleared", failed.status === 200 && handoverCalls().length === 5 && timers.length === 0, String(failed.status));
  auditFail = false; timers = [];

  print("== the handler and the Worker say it in both copies ==");
  var ROOMSRC = find("venueplay-backend/worker/venueplay-room.js");
  var refusedLine = /if \(who && who\.refused === true\) return json\(\{ error: 'Not allowed\.' \}, 403\);/;
  pass("venueplay-game.js: refused answers 403 before any ask", refusedLine.test(GAME));
  pass("venueplay-room.js: the same line (the two copies stay identical)", refusedLine.test(ROOMSRC));
  pass("the old 'staff at ANY venue' fallback is gone", GAME.indexOf("role=in.(owner,manager,host)&select=id&limit=1") < 0);

  print("== the rate limit, per network ==");
  fresh();
  var n = 0, first429 = -1;
  for (var i = 0; i < HANDOVER_MAX_PER_IP + 5; i++) {
    var r = await roomHandoverAuth(req("https://w/room/handover?room=" + bingo, "", "198.51.100.9"), ENV, bingo, "");
    if (r.limited) { if (first429 < 0) first429 = i; } else n++;
  }
  pass("a burst from one network is cut off at HANDOVER_MAX_PER_IP a minute", n === HANDOVER_MAX_PER_IP && first429 === HANDOVER_MAX_PER_IP, n + " let through, first refused at " + first429);
  var sgn = await roomHandoverAuth(req("https://w/room/handover?room=" + bingo, "Bearer ok:" + HOST, "198.51.100.9"), ENV, bingo, "test-alpha");
  pass("and a sign in does not get round it on the same network", sgn.limited === true);
  var other = await roomHandoverAuth(req("https://w/room/handover?room=" + bingo, "Bearer ok:" + HOST, "192.0.2.44"), ENV, bingo, "test-alpha");
  pass("another network is not punished for it", other.signed === true);
  NOW += 61000;
  var later = await roomHandoverAuth(req("https://w/room/handover?room=" + bingo, "Bearer ok:" + HOST, "198.51.100.9"), ENV, bingo, "test-alpha");
  pass("a minute later the venue's own console is through again", later.signed === true);
  pass("HANDOVER_MAX_PER_IP leaves room for a venue: at least 12 a minute", HANDOVER_MAX_PER_IP >= 12);

  print("== end to end: the route with the real check ==");
  fresh();
  var u = await handleRoomHandover(req("https://w/room/handover?room=" + bingo + "&venue=test-alpha"), ENV, json, roomHandoverAuth);
  pass("an unsigned request is refused 401", u.status === 401 && u._json.handed_over === false, JSON.stringify(u._json));
  pass("and closes nothing: the venue's five rooms are only asked", roomCalls.length === 5 && roomCalls.every(function (c) { return /\/ask$/.test(c); }), roomCalls.join(" | "));
  fresh();
  var st = await handleRoomHandover(req("https://w/room/handover?room=" + bingo + "&venue=test-alpha", "Bearer ok:" + STRANGER), ENV, json, roomHandoverAuth);
  pass("a stranger with an account of their own is refused 403 (signed in, not allowed), and nothing is asked or closed", st.status === 403 && roomCalls.length === 0, st.status + " " + roomCalls.join(" | "));
  fresh();
  var ok2 = await handleRoomHandover(req("https://w/room/handover?room=" + bingo + "&venue=test-alpha", "Bearer ok:" + HOST), ENV, json, roomHandoverAuth);
  pass("the venue's own console hands all five rooms over, as before", ok2.status === 200 && ok2._json.rooms === 5 &&
       roomCalls.filter(function (c) { return /\/handover$/.test(c); }).length === 5, roomCalls.join(" | "));
  fresh();
  var last = null;
  for (var k = 0; k <= HANDOVER_MAX_PER_IP; k++) last = await handleRoomHandover(req("https://w/room/handover?room=" + bingo), ENV, json, roomHandoverAuth);
  pass("a burst through the route ends in 429", last.status === 429, String(last.status));

  print("");
  print(bad ? (bad + " OF " + ran + " CHECKS FAILED") : ("ALL " + ran + " CHECKS PASSED"));
  if (bad) throw new Error("room handover auth: " + bad + " failed");
})().catch(function (e) { print("CRASH " + (e && e.stack || e)); throw e; });
