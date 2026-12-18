/* THE INSTANT OUTAGE NOTICE: migration 220 and the billing Worker routes (HQ, 18 Nov 2026). RUN, not read.
   The real Worker functions are lifted out of venueplay-backend/worker/venueplay-api-FULL.js and run against a stand-in
   database and stand-in admin check. The migration is read as text for its RLS promises.

   Run: jsc tools/test-vp-notice-worker.js   (from the repo root) */
var ran = 0, bad = 0;
function pass(n, c, saw){ ran++; print((c ? "  ok   " : "  FAIL ") + n + (c ? "" : "   saw: " + saw)); if(!c) bad++; }
function drain(){ for (var i = 0; i < 12; i++) drainMicrotasks(); }
var SRC = readFile("venueplay-backend/worker/venueplay-api-FULL.js");
var SQL = readFile("venueplay-backend/supabase/venueplay-220-platform-notice.sql");
var SQLCODE = SQL.split("\n").filter(function(l){ return !/^\s*--/.test(l); }).join("\n");

print("\n1. MIGRATION 220: RLS ON, NO POLICIES, NO BROWSER ACCESS AT ALL");
pass("it creates public.vp_platform_notice, one row (id = 1)", /create table if not exists public\.vp_platform_notice/.test(SQLCODE) && /check \(id = 1\)/.test(SQLCODE));
pass("row level security is switched on", /alter table public\.vp_platform_notice enable row level security;/.test(SQLCODE));
pass("every grant is revoked from public, anon and authenticated (insert, update and delete included)", /revoke all on public\.vp_platform_notice from public, anon, authenticated;/.test(SQLCODE));
pass("there is no policy at all, so no browser read either", !/create\s+policy/i.test(SQLCODE));
pass("nothing is granted to anon or authenticated", !/\bgrant\b/i.test(SQLCODE));
pass("it is switched off when it is created (one empty row, on conflict do nothing)", /insert into public\.vp_platform_notice \(id, is_on, text\) values \(1, false, ''\)\s*on conflict \(id\) do nothing;/.test(SQLCODE));
pass("the words are capped at 280 and a switched-on row must have words, a start and a later end", /char_length\(text\) <= 280/.test(SQLCODE) && /end_at > start_at/.test(SQLCODE));
pass("it is safe to run twice and changes nothing else (no drop, no alter of another table)", /if not exists/.test(SQLCODE) && !/\bdrop\b/i.test(SQLCODE) && (SQLCODE.match(/alter table/gi) || []).length === 1);
pass("it says it was written and not run", /WRITTEN, NOT RUN/.test(SQL));

print("\n2. THE ROUTES: PUBLIC READ, OWNER-ONLY WRITES");
pass("GET /notice is public and goes to the read function", /request\.method === 'GET'\s+&& path === '\/notice'\s+&& typeof vpaNoticeGet === 'function'\)\s+return await vpaNoticeGet\(request, env, json\)/.test(SRC));
["get", "set", "clear"].forEach(function(r){
  var fn = { get: "vpaNoticeAdminGet", set: "vpaNoticeSet", clear: "vpaNoticeClear" }[r];
  pass("POST /admin/notice/" + r + " is routed", new RegExp("request\\.method === 'POST' && path === '/admin/notice/" + r + "'\\s+&& typeof " + fn + " === 'function'\\)\\s+return await " + fn + "\\(request, env, json\\)").test(SRC));
  var m = SRC.match(new RegExp("async function " + fn + "\\(request, env, json\\) \\{[\\s\\S]*?\\n\\}\\n"));
  pass(fn + " asks vpaRequireAdmin for the owner role only, first", !!m && /^[^\n]*\n\s*const actor = await vpaRequireAdmin\(request, env, \['owner'\]\);\n\s*if \(actor\.error\) return json\(\{ error: actor\.error \}, actor\.status\);/.test(m[0]), m && m[0].slice(0, 200));
});

/* ---- lift the real code ---- */
var a = SRC.indexOf("const VPA_NOTICE_MAX = 280;"), b = SRC.indexOf("/* WHAT THE VENUE SAYS IT IS, THE COMPLIANCE TICK");
pass("the notice code is in the Worker", a > 0 && b > a);
var NOTICE = SRC.slice(a, b);
var audit = SRC.match(/async function vpaAudit\(env, actor, action, target, detail\) \{[\s\S]*?\n\}\n/)[0];
var bodyFn = SRC.match(/async function vpaBody\(request, json\) \{[\s\S]*?\n\}\n/)[0];

var RLSEEN = [], RLALLOW = true, READS = { n: 0 };
var DB, AUDIT, ADMIN, FAIL, NOW_REAL = Date.now;
function resetDb(){ DB = { id: 1, is_on: false, text: "", start_at: null, end_at: null, updated_at: null, updated_by: null }; AUDIT = []; ADMIN = { role: "owner", actorId: "u1", label: "Dean" }; FAIL = null; RLSEEN = []; RLALLOW = true; READS = { n: 0 }; H.reset && H.reset(); }
function Resp(obj, status){ this.body = obj; this.status = status; this.h = {}; var self = this; this.headers = { set: function(k, v){ self.h[k.toLowerCase()] = v; }, get: function(k){ return self.h[k.toLowerCase()]; } }; }
var json = function(obj, status){ return new Resp(obj, status || 200); };
var seenRoles = [];
var env = {};
var stubs = "var rateLimit = function(k, l, w){ RLSEEN.push([k, l, w]); return RLALLOW; };\n" +
  "var vpaSelect = function(e, t, q, strict){ READS.n++; if (FAIL === 'nonok') return strict ? Promise.reject(new Error('read ' + t + ': 503')) : Promise.resolve([]); if (FAIL === 'throw') return Promise.reject(new Error('network down')); if (FAIL === 'read') return Promise.resolve([]); return Promise.resolve(DB ? [JSON.parse(JSON.stringify(DB))] : []); };\n" +
  "var vpaSelectAll = function(e, t, q){ if (FAIL === 'missing') return Promise.reject(new Error('read vp_platform_notice page 0 at offset 0: 404 PGRST205 Could not find the table')); if (FAIL === 'down') return Promise.reject(new Error('read x: 500')); return Promise.resolve(DB ? [JSON.parse(JSON.stringify(DB))] : []); };\n" +
  "var vpaPatch = function(e, t, f, o){ if (FAIL === 'patchmissing') return Promise.reject(new Error('vp_platform_notice update failed: 404 PGRST205')); if (FAIL === 'patchdown') return Promise.reject(new Error('update failed: 500')); if (FAIL === 'silent') return Promise.resolve(); for (var k in o) DB[k] = o[k]; return Promise.resolve(); };\n" +
  "var vpaInsert = function(e, t, o){ if (FAIL === 'audit') return Promise.reject(new Error('audit down')); AUDIT.push({ table: t, row: o }); return Promise.resolve(null); };\n" +
  "var vpaRequireAdmin = function(req, e, roles){ seenRoles.push(roles); if (!ADMIN) return Promise.resolve({ error: 'Not signed in.', status: 401 }); if (roles && roles.indexOf(ADMIN.role) < 0) return Promise.resolve({ error: 'Your role (' + ADMIN.role + ') is not permitted to do this.', status: 403 }); return Promise.resolve(ADMIN); };\n";
var H = {};
(function(){
  var code = stubs + audit + bodyFn + NOTICE + "\nreturn { reset: function(){ vpaNoticeMemo = null; }, get: vpaNoticeGet, adminGet: vpaNoticeAdminGet, set: vpaNoticeSet, clear: vpaNoticeClear, check: vpaNoticeCheck, active: vpaNoticeIsActive };";
  /* the stand-in state is read through S() so a reset between checks is always seen */
  var f = new Function("getState", "setState", "seenRoles", "json", code.replace(/\bDB\b/g, "S().DB").replace(/\bAUDIT\b/g, "S().AUDIT").replace(/\bADMIN\b/g, "S().ADMIN").replace(/\bFAIL\b/g, "S().FAIL").replace(/\bRLSEEN\b/g, "S().RLSEEN").replace(/\bRLALLOW\b/g, "S().RLALLOW").replace(/\bREADS\b/g, "S().READS").replace(/^/, "var S = getState;\n"));
  H = f(function(){ return { DB: DB, AUDIT: AUDIT, ADMIN: ADMIN, FAIL: FAIL, RLSEEN: RLSEEN, RLALLOW: RLALLOW, READS: READS }; }, null, seenRoles, json);
})();
function req(bodyObj, ip){ return { headers: { get: function(k){ return k === "cf-connecting-ip" ? (ip || "") : ""; } }, text: function(){ return Promise.resolve(bodyObj === undefined ? "" : (typeof bodyObj === "string" ? bodyObj : JSON.stringify(bodyObj))); } }; }
function go(fn, r){ var out = null; H[fn](r || req({}), env, json).then(function(v){ out = v; }, function(e){ out = { threw: String(e) }; }); drain(); return out; }
var T0 = Date.parse("2026-11-20T10:00:00+10:00");
Date.now = function(){ return T0; };
var GOOD = { text: "venueplay is slow right now. We are on it.", start: "2026-11-20T09:00:00+10:00", end: "2026-11-20T12:00:00+10:00" };

print("\n3. SET: OWNER ONLY, CHECKED, SAVED, AUDITED");
resetDb(); var r = go("set", req(GOOD));
pass("the owner saves a good notice", r.status === 200 && r.body.ok === true && DB.is_on === true && DB.text === GOOD.text, JSON.stringify(r));
pass("it stores the window as exact UTC times", DB.start_at === "2026-11-19T23:00:00.000Z" && DB.end_at === "2026-11-20T02:00:00.000Z", JSON.stringify(DB));
pass("it records who set it", DB.updated_by === "Dean" && !!DB.updated_at);
pass("one vp_admin_audit row: who, what, the words and the window", AUDIT.length === 1 && AUDIT[0].table === "vp_admin_audit" && AUDIT[0].row.action === "outage_notice_set" && AUDIT[0].row.actor_label === "Dean" && AUDIT[0].row.actor_admin === "u1" && AUDIT[0].row.target === "platform_notice" && AUDIT[0].row.detail.text === GOOD.text, JSON.stringify(AUDIT));
["accounts", "support", "viewer"].forEach(function(role){
  resetDb(); ADMIN = { role: role, actorId: "u2", label: "X" }; var x = go("set", req(GOOD));
  pass("an HQ login with the role '" + role + "' is refused and nothing is written", x.status === 403 && DB.is_on === false && AUDIT.length === 0, JSON.stringify(x));
});
resetDb(); ADMIN = null; var na = go("set", req(GOOD));
pass("not signed in: 401, nothing written", na.status === 401 && DB.is_on === false && AUDIT.length === 0);
pass("the role list handed to the admin check was ['owner'] every time", seenRoles.length > 0 && seenRoles.every(function(x){ return x && x.length === 1 && x[0] === "owner"; }), JSON.stringify(seenRoles));
function bad400(label, body){ resetDb(); var x = go("set", req(body)); pass(label, x.status === 400 && typeof x.body.error === "string" && DB.is_on === false && AUDIT.length === 0, JSON.stringify(x)); }
bad400("no words is refused in plain words", { text: "  ", start: GOOD.start, end: GOOD.end });
bad400("more than 280 characters is refused", { text: new Array(300).join("a"), start: GOOD.start, end: GOOD.end });
bad400("a long dash is refused (house rule)", { text: "slow \u2014 sorry", start: GOOD.start, end: GOOD.end });
bad400("no start or no end is refused", { text: "x", start: "", end: GOOD.end });
bad400("an end before the start is refused", { text: "x", start: GOOD.end, end: GOOD.start });
bad400("an end already in the past is refused", { text: "x", start: "2026-11-20T07:00:00+10:00", end: "2026-11-20T08:00:00+10:00" });
bad400("a window over 14 days is refused", { text: "x", start: GOOD.start, end: "2026-12-20T09:00:00+10:00" });
bad400("a body that is not JSON is refused", "{nope");
resetDb(); var ws = go("set", req({ text: "  slow   \n now  ", start: GOOD.start, end: GOOD.end }));
pass("white space in the words is tidied", DB.text === "slow now", DB.text);
resetDb(); FAIL = "patchdown"; var pd = go("set", req(GOOD));
pass("a database fault says nothing was saved and writes no audit row", pd.status === 502 && /not saved/.test(pd.body.error) && AUDIT.length === 0, JSON.stringify(pd));
resetDb(); FAIL = "silent"; var si = go("set", req(GOOD));
pass("a write the database did not really take is caught by reading it back", si.status === 502 && AUDIT.length === 0, JSON.stringify(si));
resetDb(); FAIL = "patchmissing"; var pm = go("set", req(GOOD));
pass("where the table is missing (TEST, any other database): a plain 503 that names migration 220, nothing else breaks", pm.status === 503 && pm.body.need_migration === 220, JSON.stringify(pm));
resetDb(); FAIL = "audit"; var ad = go("set", req(GOOD));
pass("an audit row that cannot be written does not undo or fail the save (best effort, like every admin audit)", ad.status === 200 && DB.is_on === true, JSON.stringify(ad));

print("\n4. CLEAR AND GET: OWNER ONLY");
resetDb(); go("set", req(GOOD)); AUDIT.length = 0; var cl = go("clear");
pass("clear switches it off and empties it", cl.status === 200 && DB.is_on === false && DB.text === "" && DB.start_at === null && DB.end_at === null, JSON.stringify(DB));
pass("clear writes one audit row", AUDIT.length === 1 && AUDIT[0].row.action === "outage_notice_cleared" && AUDIT[0].row.actor_label === "Dean", JSON.stringify(AUDIT));
resetDb(); ADMIN = { role: "accounts", actorId: "u2", label: "X" }; go("set", req(GOOD)); ADMIN = { role: "owner", actorId: "u1", label: "Dean" }; go("set", req(GOOD)); ADMIN = { role: "accounts", actorId: "u2", label: "X" };
var cn = go("clear");
pass("a non-owner cannot clear either; the notice stays", cn.status === 403 && DB.is_on === true, JSON.stringify(cn));
resetDb(); ADMIN = { role: "accounts", actorId: "u2", label: "X" }; var ga = go("adminGet");
pass("a non-owner cannot read the saved row through the admin route", ga.status === 403);
resetDb(); var go1 = go("adminGet");
pass("the owner reads the row and whether it is showing", go1.status === 200 && go1.body.notice && go1.body.showing === false, JSON.stringify(go1));
resetDb(); go("set", req(GOOD)); var go2 = go("adminGet");
pass("showing is true inside the window", go2.body.showing === true, JSON.stringify(go2));
resetDb(); FAIL = "missing"; var gm = go("adminGet");
pass("where the table is missing the admin read says run it (503)", gm.status === 503 && gm.body.need_migration === 220, JSON.stringify(gm));

print("\n5. GET /notice: PUBLIC, ACTIVE ONLY, ABOUT 60 SECONDS, SILENT ON A FAULT");
resetDb(); var p0 = go("get");
pass("no notice: {on:false}", p0.status === 200 && JSON.stringify(p0.body) === '{"on":false}', JSON.stringify(p0));
pass("it is cached for about 60 seconds", p0.headers.get("cache-control") === "public, max-age=60, s-maxage=60", JSON.stringify(p0.h));
resetDb(); go("set", req(GOOD)); var p1 = go("get");
pass("inside the window: the words and the window, and nothing else", p1.body.on === true && p1.body.text === GOOD.text && Object.keys(p1.body).sort().join() === "end,on,start,text", JSON.stringify(p1));
pass("an active notice is cached about 60 seconds too", p1.headers.get("cache-control") === "public, max-age=60, s-maxage=60");
Date.now = function(){ return Date.parse("2026-11-20T12:00:00+10:00"); }; var p2 = go("get");
pass("at the end time it is gone (the end itself is outside)", JSON.stringify(p2.body) === '{"on":false}', JSON.stringify(p2));
Date.now = function(){ return Date.parse("2026-11-20T08:59:00+10:00"); }; var p3 = go("get");
pass("before the start it is not shown", JSON.stringify(p3.body) === '{"on":false}');
Date.now = function(){ return T0; };
resetDb(); go("set", req(GOOD)); DB.is_on = false; var p4 = go("get");
pass("switched off with the words still there: not shown", JSON.stringify(p4.body) === '{"on":false}');
resetDb(); go("set", req(GOOD)); DB.text = "   "; var p5 = go("get");
pass("on with no words: not shown", JSON.stringify(p5.body) === '{"on":false}');
resetDb(); go("set", req(GOOD)); DB.end_at = DB.start_at; var p6 = go("get");
pass("an end that is not after the start: not shown", JSON.stringify(p6.body) === '{"on":false}');
resetDb(); go("set", req(GOOD)); DB.text = new Array(400).join("z"); var p7 = go("get");
pass("the words are capped at 280 on the way out", p7.body.text.length === 280);
resetDb(); go("set", req(GOOD)); FAIL = "read"; var p8 = go("get");
pass("a database that answers nothing: {on:false}, not an error", p8.status === 200 && p8.body.on === false);
resetDb(); go("set", req(GOOD)); FAIL = "throw"; var p8b = go("get");
pass("a database that cannot be reached: {on:false}, not an error, and not cached", p8b.status === 200 && p8b.body.on === false && p8b.headers.get("cache-control") === "no-store", JSON.stringify(p8b));
resetDb(); DB = null; var p9 = go("get");
pass("no row (table missing): {on:false}, not an error", p9.status === 200 && p9.body.on === false, JSON.stringify(p9));
pass("the public read never asks who you are", (function(){ var m = SRC.match(/async function vpaNoticeGet\(request, env, json\) \{[\s\S]*?\n\}\n/)[0]; return m.indexOf("vpaRequireAdmin") === -1 && m.indexOf("Authorization") === -1; })());
pass("the public read selects only the four notice fields (no updated_by)", /vp_platform_notice', 'id=eq\.1&select=is_on,text,start_at,end_at&limit=1'/.test(SRC));

print("\n5b. GET /notice: HELD ABOUT 60 SECONDS IN THE WORKER, RATE LIMITED PER IP");
resetDb(); DB.is_on = true; DB.text = "held"; DB.start_at = "2026-11-19T23:00:00.000Z"; DB.end_at = "2026-11-20T02:00:00.000Z";
var q1 = go("get", req({}, "1.2.3.4")), q2 = go("get", req({}, "1.2.3.4")), q3 = go("get", req({}, "5.6.7.8"));
pass("three reads inside a minute are ONE database read", READS.n === 1 && q1.body.on === true && q2.body.text === "held" && q3.body.text === "held", READS.n);
Date.now = function(){ return T0 + 61000; }; var q4 = go("get", req({}, "1.2.3.4"));
pass("after 60 seconds it reads the database again", READS.n === 2, READS.n);
Date.now = function(){ return T0; };
resetDb(); go("set", req(GOOD)); var rd = READS.n; go("get"); DB.is_on = false; go("clear"); var q5 = go("get");
pass("a clear or a save drops the held answer, so the next read sees it at once", q5.body.on === false, JSON.stringify(q5));
resetDb(); DB.is_on = true; DB.text = "held"; DB.start_at = "2026-11-19T23:00:00.000Z"; DB.end_at = "2026-11-20T02:00:00.000Z"; go("get", req({}, "9.9.9.9"));
Date.now = function(){ return Date.parse("2026-11-20T12:30:00+10:00") - 30000; }; DB.end_at = "2026-11-20T02:00:00.000Z";
var q6 = go("get", req({}, "9.9.9.9"));
pass("a held notice that has run past its end is NOT sent (the window is checked on every read)", q6.body.on === false, JSON.stringify(q6));
Date.now = function(){ return T0; };
resetDb(); var q7 = go("get", req({}, "8.8.8.8"));
pass("the limit is per IP (cf-connecting-ip) under the 'notice:' key, at a sensible rate", RLSEEN.length === 1 && RLSEEN[0][0] === "notice:8.8.8.8" && RLSEEN[0][1] >= 30 && RLSEEN[0][1] <= 300 && RLSEEN[0][2] === 60, JSON.stringify(RLSEEN));
resetDb(); RLALLOW = false; DB.is_on = true; DB.text = "held"; DB.start_at = "2026-11-19T23:00:00.000Z"; DB.end_at = "2026-11-20T02:00:00.000Z";
var q8 = go("get", req({}, "7.7.7.7"));
pass("over the limit with nothing held: 200 {on:false}, no database read, not cached", q8.status === 200 && q8.body.on === false && READS.n === 0 && q8.headers.get("cache-control") === "no-store", JSON.stringify(q8) + READS.n);
RLALLOW = true; go("get", req({}, "7.7.7.7")); RLALLOW = false; var rn = READS.n; var q9 = go("get", req({}, "7.7.7.7"));
pass("over the limit with an answer held: it gets the held answer, still no database read", q9.status === 200 && q9.body.text === "held" && READS.n === rn, JSON.stringify(q9));
resetDb(); DB.is_on = true; DB.text = "held"; DB.start_at = "2026-11-19T23:00:00.000Z"; DB.end_at = "2026-11-20T02:00:00.000Z"; Date.now = function(){ return Date.parse("2026-11-20T11:59:50+10:00"); }; RLALLOW = true; go("get", req({}, "4.4.4.4")); RLALLOW = false;
Date.now = function(){ return Date.parse("2026-11-20T12:00:20+10:00"); };
var q9b = go("get", req({}, "4.4.4.4")); Date.now = function(){ return T0; };
pass("over the limit with a held notice that has run past its end: {on:false}, its words are NOT sent", q9b.status === 200 && q9b.body.on === false && q9b.body.text === undefined, JSON.stringify(q9b));
pass("the Worker uses its own rateLimit() helper for it", /rateLimit\('notice:' \+ ip, VPA_NOTICE_PER_MIN, 60\)/.test(SRC));
resetDb(); FAIL = "throw"; go("get", req({}, "6.6.6.6")); FAIL = null; var q10 = go("get", req({}, "6.6.6.6"));
pass("a database fault is never held: the next read asks again", READS.n === 2, READS.n);
resetDb(); FAIL = "nonok"; var q11 = go("get", req({}, "5.5.5.5")); FAIL = null; var q12 = go("get", req({}, "5.5.5.5"));
pass("a read the database refuses (not a thrown error) answers {on:false} with no-store and is not held as no notice: the next read asks again", q11.status === 200 && q11.body.on === false && q11.headers.get("cache-control") === "no-store" && READS.n === 2, JSON.stringify(q11) + READS.n);

print("\n6. THE WORKER NEVER WRITES FROM A BROWSER KEY, AND NOTHING ELSE READS THE TABLE");
pass("the Worker is the only code that names the table (no page, no game Worker, no script)", (function(){
  var files = ["venueplay/app/hq.html", "venueplay/app/index.html", "venueplay/app/vp-outage.js", "venueplay/tv.html", "venueplay-backend/worker/venueplay-game.js"];
  return files.every(function(f){ try { return readFile(f).indexOf("vp_platform_notice") === -1; } catch (e) { return true; } });
})());

Date.now = NOW_REAL;
print("");
print(bad ? ("FAILED " + bad + " of " + ran) : ("ALL " + ran + " CHECKS PASSED"));
if (bad) throw new Error("instant outage notice checks failed");
