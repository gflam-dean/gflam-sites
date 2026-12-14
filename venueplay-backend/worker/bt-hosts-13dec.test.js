/* BREAK TEST, HOST PLAN, 13 DEC 2026 (before the first host emails, Mon 14 Dec 09:00 Brisbane).
   Findings: ~/venue-enrich/builds/break-test-hosts-13dec.md.

   1. "THIS IS NOT OUR HOST" LEFT THE HOST'S TEAM AT THE PUB. The pub's one tap (/host-plan/not-our-host) took the owner
      login's host row away and ended the link, but NOT the team hosts' rows (vphTeamRelease was never called, unlike
      vphVenueEndCore). With the link ended the game Worker's lock no longer applies there, so a team host of the very host
      the pub just disowned could still open the console and start trivia at that pub, and the TV key was not rotated for them.
   2. A TEAM HOST WITHOUT THE BILLS COULD UNDO THE OWNER'S TEAM DECREASE. /host-plan/venue-save let a team host (no
      can_see_bills) send team_count equal to today's count while the owner's lower count waited for the next bill; that
      clears pending_team_count (vphTeamChange), so the next bill went back up. Only a no-op count is allowed now.
   3. (S6) TAKING A TEAM HOST OFF A VENUE, OR OFF THE TEAM, MID-GAME. team-save / team-remove deleted their host row at
      once, so a console running there answered "Not authorised" from the next question. A game on at a venue they are
      losing now answers 409 running (nothing changed) and the page asks the owner; anyway: true still cuts them off.

   The REAL billing Worker (tools/rig-billing-worker.js) through its REAL router, the same set-up as host-team-11dec.test.js.
   Red on f7a88a23f (origin/main, Release 3), green after.
   Run from the repo root:  jsc venueplay-backend/worker/bt-hosts-13dec.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }

URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };

load('tools/rig-billing-worker.js');
var __rnd = 7;
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(String(s))); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
function fnv(bytes, seed) { var out = new Uint8Array(32), h = (2166136261 ^ seed) >>> 0; for (var r = 0; r < 32; r++) { for (var i = 0; i < bytes.length; i++) { h ^= bytes[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return out; }
crypto = { subtle: {
  digest: function (alg, b) { return Promise.resolve(fnv(new Uint8Array(b), 1).buffer); },
  importKey: function (fmt, raw) { return Promise.resolve({ k: fnv(new Uint8Array(raw), 2)[0] }); },
  sign: function (alg, key, data) { return Promise.resolve(fnv(new Uint8Array(data), 3 + key.k).buffer); } },
  getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; } };
if (typeof btoa === 'undefined') { btoa = function (s) { var B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', o = ''; for (var i = 0; i < s.length; i += 3) { var a = s.charCodeAt(i), b = s.charCodeAt(i + 1), c = s.charCodeAt(i + 2); var n = (a << 16) | ((b || 0) << 8) | (c || 0); o += B[(n >> 18) & 63] + B[(n >> 12) & 63] + (isNaN(b) ? '=' : B[(n >> 6) & 63]) + (isNaN(c) ? '=' : B[n & 63]); } return o; }; }
if (typeof atob === 'undefined') { atob = function (s) { var B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', o = '', bits = 0, n = 0; s = String(s).replace(/=+$/, ''); for (var i = 0; i < s.length; i++) { n = (n << 6) | B.indexOf(s[i]); bits += 6; if (bits >= 8) { bits -= 8; o += String.fromCharCode((n >> bits) & 255); } } return o; }; }
vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };

var HOST_TABLES = ['vp_host_accounts', 'vp_host_venues', 'vp_host_bills', 'vp_host_events', 'vp_host_team'];
var LOG = [], TEAM_DOWN = false;
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  LOG.push({ url: u, method: method, body: opts && opts.body });
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u), t = m && m[1];
  if (/\/auth\/v1\/admin\/users\?/.test(u) && /[?&]page=([2-9]|\d\d)/.test(u)) return RS(200, { users: [] });
  if (u.indexOf('/rest/v1/rpc/vp_help_hit') !== -1) return RS(200, true);
  if (t === 'vp_host_team' && TEAM_DOWN) return RS(503, { message: 'down' });
  if (t === 'vp_host_team' && method === 'POST') {
    var nt = JSON.parse(opts.body);
    if (tbl(t).some(function (r) { return r.auth_user_id === nt.auth_user_id; })) return RS(409, { code: '23505', message: 'duplicate key value violates unique constraint "vp_host_team_one_per_login"' });
  }
  if (t && (HOST_TABLES.indexOf(t) >= 0 || t === 'vp_venues') && method === 'PATCH' && /return=representation/.test(((opts && opts.headers) || {}).Prefer || '')) {
    var q = parseQ(m[2]), o2 = JSON.parse(opts.body), hit = tbl(t).filter(function (r) { return match(r, q); });
    hit.forEach(function (r) { for (var k in o2) r[k] = o2[k]; });
    return RS(200, JSON.parse(JSON.stringify(hit)));
  }
  if (t && HOST_TABLES.indexOf(t) >= 0 && method === 'GET') return rigFetch(url, opts).then(function (r) { return r.json().then(function (b) { return RS(r.status, JSON.parse(JSON.stringify(b))); }); });
  return rigFetch(url, opts);
};

function U(n) { return '39000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(1), HOSTA = U(10), HOSTB = U(11);
var V1 = U(101), V2 = U(102), VB = U(104);
var HA = U(201), HB = U(202), LA1 = U(301), LA2 = U(302), LB1 = U(304);
var MATE_MOBILE = '0491 570 555';
function world() {
  Date.now = (function (t) { return function () { return t; }; })(Date.parse('2026-12-13T02:00:00Z'));
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; LOG = []; TEAM_DOWN = false;
  ENV.VPH_HOST_PLAN = '1'; ENV.SIGNUP_CODE_SALT = 'rig-salt';
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }];
  DB.auth = [{ id: HOSTA, phone: '61491570001' }, { id: HOSTB, phone: '61491570002' }];
  DB.vp_venues = [V1, V2, VB].map(function (id, i) { return { id: id, name: ['Tavern One', 'Hotel Two', 'Bee Bar'][i], slug: 's' + i, founding_id: null, group_id: null,
    host_account_id: i === 2 ? HB : HA, status: 'active', max_players: 10, created_at: '2026-11-01T00:00:00Z' }; });
  DB.vp_venue_staff = [{ id: 'a1', venue_id: V1, auth_user_id: HOSTA, role: 'host' }, { id: 'a2', venue_id: V2, auth_user_id: HOSTA, role: 'host' },
    { id: 'b1', venue_id: VB, auth_user_id: HOSTB, role: 'host' }];
  DB.vp_venue_signing_keys = [V1, V2, VB].map(function (v) { return { venue_id: v, k: 'key' }; });
  DB.vp_host_accounts = [{ id: HA, auth_user_id: HOSTA, trading_name: 'Quiz Co A', contact_name: 'Ann', status: 'active', plan_on: true, billing_mode: 'manual' },
    { id: HB, auth_user_id: HOSTB, trading_name: 'Quiz Co B', contact_name: 'Bob', status: 'active', plan_on: true, billing_mode: 'manual' }];
  DB.vp_host_venues = [[LA1, HA, V1], [LA2, HA, V2], [LB1, HB, VB]].map(function (x) { return { id: x[0], host_id: x[1], venue_id: x[2], games: ['trivia'], nights: [],
    team_count: 10, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z', ended_at: null }; });
  DB.vp_host_events = [[LA1, HA, V1], [LA2, HA, V2], [LB1, HB, VB]].map(function (x, i) { return { id: 'e' + i, host_id: x[1], venue_id: x[2], action: 'host_venue_linked', detail: { staff_made: true, link_id: x[0] }, at: '2026-11-01T00:00:00Z' }; });
  DB.vp_host_bills = []; DB.vp_host_brands = [{ auth_user_id: HOSTA, name: 'Quiz Co A', logo_url: null }];
  DB.vp_host_team = []; DB.vp_admin_audit = []; DB.vp_sessions = []; DB.vp_help_tickets = []; DB.vp_help_limits = [];
}
function req(path, body, headers) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = body === undefined ? '' : JSON.stringify(body);
  return { method: 'POST', url: 'https://venueplay-api.example' + path,
    headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
async function call(path, body, who) {
  var res = await _d.fetch(req(path, body, who ? { Authorization: 'Bearer ' + who } : {}), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {}, raw: res.body };
}
function staff(uid, v) { return DB.vp_venue_staff.filter(function (s) { return s.auth_user_id === uid && s.venue_id === v; }); }
function mate() { return DB.vp_host_team[0]; }
function mateUid() { var u = DB.auth.filter(function (x) { return x.phone === '61491570555'; })[0]; return u && u.id; }
function link(id) { return DB.vp_host_venues.filter(function (l) { return l.id === id; })[0]; }
function hasKey(v) { return DB.vp_venue_signing_keys.some(function (k) { return k.venue_id === v; }); }

(async function () {
  section('1. "This is not our host" takes the host\'s TEAM off the pub too, not only the owner login');
  world();
  var add = await call('/host-plan/team-add', { name: 'Sam Quizmaster', mobile: MATE_MOBILE, venue_ids: [V1, V2] }, HOSTA);
  check('set-up: the owner put a team host at V1 and V2 (role host rows made by the plan)', add.status === 200 && staff(mateUid(), V1).length === 1 && staff(mateUid(), V2).length === 1, add.body);
  DB.vp_venue_signing_keys = [V1, V2, VB].map(function (v) { return { venue_id: v, k: 'key' }; });
  var tok = await vphNotOursToken(ENV, LA1, V1);
  check('set-up: a real signed token for the V1 link (as in the pub\'s email)', !!tok);
  var nt = await call('/host-plan/not-our-host', { t: tok });
  check('the pub\'s tap: ok, the link ended, the owner login\'s row at V1 gone', nt.status === 200 && link(LA1).status === 'ended' && staff(HOSTA, V1).length === 0, [nt.body, link(LA1)]);
  check('BREAK 1: the team host\'s host row at V1 is gone too (else they still start games there: the lock is off once the link ends)',
    staff(mateUid(), V1).length === 0, staff(mateUid(), V1));
  check('...V1 left the team host\'s list; V2 (not the pub that tapped) is kept', mate().venue_ids.indexOf(V1) < 0 && mate().venue_ids.indexOf(V2) >= 0 && staff(mateUid(), V2).length === 1, mate());
  check('...and V1\'s screen key rotated, V2\'s untouched', !hasKey(V1) && hasKey(V2), DB.vp_venue_signing_keys);
  var again = await call('/host-plan/not-our-host', { t: tok });
  check('tapped again: the same answer', again.status === 200 && JSON.stringify(again.body) === JSON.stringify(nt.body), again.body);

  section('1b. The team\'s access cannot be read: nothing ends, the pub is told to tap again (the order vphVenueEndCore keeps)');
  world();
  await call('/host-plan/team-add', { name: 'Sam', mobile: MATE_MOBILE, venue_ids: [V1] }, HOSTA);
  var tok2 = await vphNotOursToken(ENV, LA1, V1);
  TEAM_DOWN = true;
  var nd = await call('/host-plan/not-our-host', { t: tok2 });
  TEAM_DOWN = false;
  check('503 with words to tap again, and the link still ACTIVE (a second tap finishes it)', nd.status === 503 && link(LA1).status === 'active', [nd.body, link(LA1)]);
  var nd2 = await call('/host-plan/not-our-host', { t: tok2 });
  check('the second tap finishes it: ended, the team host\'s row at V1 gone', nd2.status === 200 && link(LA1).status === 'ended' && staff(mateUid(), V1).length === 0, [nd2.body, staff(mateUid(), V1)]);

  section('2. A team host without the bills cannot undo the owner\'s team decrease');
  world();
  await call('/host-plan/team-add', { name: 'Sam', mobile: MATE_MOBILE, venue_ids: [V1], can_see_bills: false }, HOSTA);
  var down = await call('/host-plan/venue-save', { link_id: LA1, team_count: 6 }, HOSTA);
  check('set-up: the owner lowers V1 from 10 to 6 (waits for the next bill)', down.status === 200 && link(LA1).team_count === 10 && link(LA1).pending_team_count === 6, [down.body, link(LA1)]);
  var undo = await call('/host-plan/venue-save', { link_id: LA1, team_count: 10 }, mateUid());
  check('BREAK 2: the team host sending today\'s count (10) is refused 403 team_host, and the owner\'s 6 still waits',
    undo.status === 403 && undo.body.code === 'team_host' && link(LA1).pending_team_count === 6, [undo.body, link(LA1)]);
  var same = await call('/host-plan/venue-save', { link_id: LA1, team_count: 6, games: ['trivia', 'musical'] }, mateUid());
  check('...the count the owner chose sent back unchanged with a games change: saved, 6 still waits', same.status === 200 && link(LA1).pending_team_count === 6 && link(LA1).games.indexOf('musical') >= 0, [same.body, link(LA1)]);
  var noCount = await call('/host-plan/venue-save', { link_id: LA1, games: ['trivia'] }, mateUid());
  check('...a games change with no count (what the page sends a team host without the bills): saved', noCount.status === 200 && link(LA1).pending_team_count === 6, noCount.body);
  world();
  await call('/host-plan/team-add', { name: 'Sam', mobile: MATE_MOBILE, venue_ids: [V1], can_see_bills: false }, HOSTA);
  var plain = await call('/host-plan/venue-save', { link_id: LA1, team_count: 10, games: ['trivia'] }, mateUid());
  check('no decrease waiting: today\'s count sent unchanged is still fine (host-team-11dec section 3)', plain.status === 200, plain.body);
  await call('/host-plan/team-save', { team_id: mate().id, can_see_bills: true }, HOSTA);
  await call('/host-plan/venue-save', { link_id: LA1, team_count: 6 }, HOSTA);
  var allowed = await call('/host-plan/venue-save', { link_id: LA1, team_count: 10 }, mateUid());
  check('a team host the owner GAVE the bills may change it back (their call to make)', allowed.status === 200 && link(LA1).pending_team_count === null, [allowed.body, link(LA1)]);

  section('3. A game on where a team host\'s access is going: the owner is asked first (S6), "anyway" still cuts them off');
  world();
  await call('/host-plan/team-add', { name: 'Sam', mobile: MATE_MOBILE, venue_ids: [V1, V2] }, HOSTA);
  DB.vp_sessions = [{ id: 'sess-1', venue_id: V1, status: 'running', created_at: '2026-12-13T01:30:00Z' }];
  var sv = await call('/host-plan/team-save', { team_id: mate().id, venue_ids: [V2] }, HOSTA);
  check('BREAK S6a: taking V1 off a team host while a game runs there: 409 running, nothing changed (row and list kept)',
    sv.status === 409 && sv.body.running === true && sv.body.code === 'game_on' && staff(mateUid(), V1).length === 1 && mate().venue_ids.indexOf(V1) >= 0 && hasKey(V1), [sv.body, mate()]);
  check('...in plain words naming the venue, the time and the host', /^A game is running at Tavern One \(started 11:30 am\)\. If Sam is running it, taking them off now stops their console there\. Nothing was changed\.$/.test(String(sv.body.error)), sv.body.error);
  var rm = await call('/host-plan/team-remove', { team_id: mate().id }, HOSTA);
  check('BREAK S6b: taking them off the team while a game runs at one of their venues: 409 running, still on the team with both rows',
    rm.status === 409 && rm.body.running === true && DB.vp_host_team.length === 1 && staff(mateUid(), V1).length === 1 && staff(mateUid(), V2).length === 1, [rm.body, DB.vp_host_team.length]);
  var perm = await call('/host-plan/team-save', { team_id: mate().id, venue_ids: [V1, V2], can_see_bills: true }, HOSTA);
  check('...a save that keeps V1 (a tick changed only) is not asked: saved', perm.status === 200 && mate().can_see_bills === true, perm.body);
  var keepV1 = await call('/host-plan/team-save', { team_id: mate().id, venue_ids: [V1] }, HOSTA);
  check('...taking off V2 (no game there) is not asked: saved, V1 row kept', keepV1.status === 200 && staff(mateUid(), V2).length === 0 && staff(mateUid(), V1).length === 1, keepV1.body);
  var any = await call('/host-plan/team-remove', { team_id: mate().id, anyway: true }, HOSTA);
  check('the owner says "anyway": taken off, the V1 row gone and its screen key rotated', any.status === 200 && DB.vp_host_team.length === 0 && staff(mateUid(), V1).length === 0 && !hasKey(V1), any.body);
  world();
  await call('/host-plan/team-add', { name: 'Sam', mobile: MATE_MOBILE, venue_ids: [V1] }, HOSTA);
  DB.vp_sessions = [{ id: 'sess-2', venue_id: V1, status: 'running', created_at: '2026-12-12T08:00:00Z' }];
  var old = await call('/host-plan/team-remove', { team_id: mate().id }, HOSTA);
  check('a room left open from an earlier day (over 12 hours) is not a game on: removed', old.status === 200 && DB.vp_host_team.length === 0, old.body);
  world();
  await call('/host-plan/team-add', { name: 'Sam', mobile: MATE_MOBILE, venue_ids: [V1] }, HOSTA);
  FAIL['vp_sessions:GET'] = 1;
  var unk = await call('/host-plan/team-remove', { team_id: mate().id }, HOSTA);
  FAIL = {};
  check('the game check cannot be read: 503, nothing changed', unk.status === 503 && DB.vp_host_team.length === 1 && staff(mateUid(), V1).length === 1, [unk.status, unk.body]);
  var PAGE = readFile('venueplay/app/host-plan.html');
  check('the page: team-save and team-remove go through teamCall (asks on 409 running)',
    /teamCall\(function\(x\)\{ return api\("\/host-plan\/team-save", Object\.assign\(\{ team_id: m\.id, [^\n]*?\}, x\)\); \}\)/.test(PAGE) &&
    /teamCall\(function\(x\)\{ return api\("\/host-plan\/team-remove", Object\.assign\(\{ team_id: m\.id \}, x\)\); \}\)/.test(PAGE), 'see host-plan.html memberRow');
  check('...and only "Do it anyway" sends the same call again with anyway: true', /yes: "Do it anyway", no: "Wait"/.test(PAGE) && /if \(ok !== true\) return \{ error: "Nothing was changed\." \};\s*return send\(\{ anyway: true \}\);/.test(PAGE), 'see host-plan.html teamCall');

  section('4. A raise for a busy night, lowered next morning: the next bill uses the raised count (S3, Dean 14 Dec "Next bill uses new count")');
  world();
  DB.vp_host_events.forEach(function (e) { e.detail.row = { team_count: 10 }; });   // the count at link, as live rows carry it
  /* Billing on from 1 Nov (the free month to 1 Dec, bill day the 1st: host-free-month-13dec), so the bills here are calendar months. */
  DB.vp_host_events.push({ id: 'on', host_id: HA, venue_id: null, action: 'host_manual_billing', detail: { to: true }, at: '2026-11-01T00:00:00Z' });
  var JAN = ['2027-01-01', '2027-02-01'], FEB = ['2027-02-01', '2027-03-01'];
  function bp(p) { return call('/admin/host-plan/bill-preview', { host_id: HA, period_start: p[0], period_end: p[1] }, ADMIN); }
  function br(p, c) { return call('/admin/host-plan/bill-record', { host_id: HA, period_start: p[0], period_end: p[1], amount_cents: c }, ADMIN); }
  function lineOf(b, v) { return ((b && b.venues) || []).filter(function (x) { return x.kind === 'month' && x.venue_id === v; })[0] || {}; }
  var up = await call('/host-plan/venue-save', { link_id: LA1, team_count: 50 }, HOSTA);
  var dn = await call('/host-plan/venue-save', { link_id: LA1, team_count: 10 }, HOSTA);
  var d2 = await call('/host-plan/venue-save', { link_id: LA2, team_count: 6 }, HOSTA);
  check('set-up: V1 raised 10 to 50 then lowered to 10 (waits); V2 only lowered to 6 (waits)', up.status === 200 && dn.status === 200 && d2.status === 200 &&
    link(LA1).team_count === 50 && link(LA1).pending_team_count === 10 && link(LA2).pending_team_count === 6, [link(LA1), link(LA2)]);
  var p1 = await bp(JAN);
  check('BREAK S3: the next bill charges V1 at the raised 50 teams ($125.00), not the 10 asked for after it', p1.status === 200 && lineOf(p1.body, V1).team_count === 50 && lineOf(p1.body, V1).amount_cents === 12500, [p1.status, lineOf(p1.body, V1)]);
  check('...a plain decrease with no raise is billed lower as before: V2 at 6; total $140.00', lineOf(p1.body, V2).team_count === 6 && p1.body.total_cents === 14000, [lineOf(p1.body, V2), p1.body.total_cents]);
  var r1 = await br(JAN, 14000);
  check('recorded: V2\'s decrease applied (6), V1 keeps 50 for the month it paid 50 for and its 10 still waits', r1.status === 200 &&
    link(LA2).team_count === 6 && link(LA2).pending_team_count === null && link(LA1).team_count === 50 && link(LA1).pending_team_count === 10, [r1.body, link(LA1), link(LA2)]);
  Date.now = (function (t) { return function () { return t; }; })(Date.parse('2027-01-13T02:00:00Z'));
  var p2 = await bp(FEB);
  check('the bill after: V1 at the 10 it asked for (no raise since the last bill), V2 at 6', p2.status === 200 && lineOf(p2.body, V1).team_count === 10 && lineOf(p2.body, V2).team_count === 6 && p2.body.total_cents === 4000, [p2.status, lineOf(p2.body, V1), lineOf(p2.body, V2)]);
  var r2 = await br(FEB, 4000);
  check('...recorded: V1\'s waiting 10 is applied now', r2.status === 200 && link(LA1).team_count === 10 && link(LA1).pending_team_count === null, [r2.body, link(LA1)]);
  var up2 = await call('/host-plan/venue-save', { link_id: LA2, team_count: 20 }, HOSTA);
  Date.now = (function (t) { return function () { return t; }; })(Date.parse('2027-02-13T02:00:00Z'));
  var p3 = await bp(['2027-03-01', '2027-04-01']);
  check('a raise with no decrease after it: billed at the raise, as before (V2 at 20)', up2.status === 200 && p3.status === 200 && lineOf(p3.body, V2).team_count === 20, [p3.status, lineOf(p3.body, V2)]);
  check('pure: vphNextBillCount with no baseline is the old rule (pending, else today\'s)', vphNextBillCount({ id: 'x', team_count: 50, pending_team_count: 10 }, null) === 10 && vphNextBillCount({ id: 'x', team_count: 50, pending_team_count: null }, {}) === 50);

  print('');
  print(bad ? bad + ' of ' + ran + ' CHECKS FAILED' : 'ALL ' + ran + ' CHECKS PASSED');
  if (bad) throw new Error(bad + ' failed');
})().catch(function (e) { print('  FAIL ' + e + (e && e.stack ? ' @' + String(e.stack).split('\n')[0] : '')); throw e; });
drainMicrotasks();
