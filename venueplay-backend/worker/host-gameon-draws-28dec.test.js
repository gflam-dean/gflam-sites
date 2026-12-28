/* HOST PLAN, AUDIT A10-S5 (28 Dec 2026): A PUB TAKEN OFF MID-DRAW. builds/audit-28dec/A10-host-plan-r1.md S5,
   builds/r16-host-gameon-draws-28dec.md.

   vphGameOn (the "game on now" check in front of a host taking a pub off, HQ's Take off the plan and the owner changing a
   team host's venues) read vp_sessions only. Two live things the game Worker runs open no session: a STANDALONE number
   bingo draw (vp_bingo_draws, session_id null, finished_at null; real balls or the server's) and a MEMBERS DRAW (a pick in
   vp_member_draw_results.drawn_at in the last 6 hours, game VPH_HOST_DRAW_RUNNING_MS). Since row 856 a host runs both, so
   the end went through and the next ball (requireStaff) was refused mid-game. Now both answer 409 with the SAME words a
   session gives; a finished draw, a draw opened over 12 hours ago (vp_sessions' own cut-off) and a members pick over 6 hours
   ago do not block; sessions answer exactly as before.

   The REAL billing Worker (tools/rig-billing-worker.js) through its REAL router, the set-up of bt-hosts-13dec.test.js.
   Red on dfe492151 (origin/main), green after.
   Run from the repo root:  jsc venueplay-backend/worker/host-gameon-draws-28dec.test.js */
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

function U(n) { return '3a000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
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
var MD1 = U(401), MD2 = U(402);
function liveBall(at, extra) { return Object.assign({ id: 'bd-1', venue_id: V1, session_id: null, finished_at: null, created_at: at || '2026-12-13T01:30:00Z',
  draw_seed: 'caller', mode: 'local', fallback_why: 'caller' }, extra || {}); }
function members(at) { DB.vp_member_draws = [{ id: MD1, venue_id: V1, name: 'Thursday members' }, { id: MD2, venue_id: VB, name: 'Bee members' }];
  DB.vp_member_draw_results = [{ id: 'r1', draw_id: MD1, outcome: 'claimed', drawn_at: at || '2026-12-13T01:30:00Z' }]; }
async function removeV1() { return call('/host-plan/venue-remove', { link_id: LA1 }, HOSTA); }
async function teamDropV1() { await call('/host-plan/team-add', { name: 'Sam', mobile: MATE_MOBILE, venue_ids: [V1, V2] }, HOSTA); return call('/host-plan/team-save', { team_id: mate().id, venue_ids: [V2] }, HOSTA); }
function kept() { return link(LA1).status === 'active' && staff(HOSTA, V1).length === 1 && hasKey(V1); }
function teamKept() { return staff(mateUid(), V1).length === 1 && mate().venue_ids.indexOf(V1) >= 0 && hasKey(V1); }

(async function () {
  section('1. Sessions: the words every draw must match (unchanged behaviour)');
  world(); DB.vp_sessions = [{ id: 'sess-1', venue_id: V1, status: 'running', created_at: '2026-12-13T01:30:00Z' }];
  var sRem = await removeV1();
  check('a running session: remove-pub 409 running, host words, nothing changed', sRem.status === 409 && sRem.body.running === true &&
    /^A game is running at Tavern One \(started 11:30 am\)\. Taking the venue off now would stop your console there\. Try again when it has finished\. Nothing was changed\.$/.test(String(sRem.body.error)) && kept(), sRem.body);
  world(); DB.vp_sessions = [{ id: 'sess-1', venue_id: V1, status: 'running', created_at: '2026-12-13T01:30:00Z' }];
  var sTeam = await teamDropV1();
  check('a running session: team-host venue change 409 game_on, team words, nothing changed', sTeam.status === 409 && sTeam.body.code === 'game_on' &&
    /^A game is running at Tavern One \(started 11:30 am\)\. If Sam is running it, taking them off now stops their console there\. Nothing was changed\.$/.test(String(sTeam.body.error)) && teamKept(), sTeam.body);
  world(); DB.vp_sessions = [{ id: 'sess-1', venue_id: V1, status: 'running', created_at: '2026-12-13T01:30:00Z' }];
  var sHq = await call('/admin/host-plan/venue-end', { link_id: LA1 }, ADMIN);
  check('a running session: HQ Take off the plan 409 with the freeze words', sHq.status === 409 && /freeze the host/.test(String(sHq.body.error)), sHq.body);
  world(); DB.vp_sessions = [{ id: 'sess-old', venue_id: V1, status: 'running', created_at: '2026-12-12T08:00:00Z' }];
  var sOld = await removeV1();
  check('a session opened over 12 hours ago is still not a game on: removed', sOld.status === 200 && link(LA1).status === 'ended', sOld.body);
  world(); FAIL['vp_sessions:GET'] = 1;
  var sFail = await removeV1();
  check('the session read fails: 503, nothing changed (as before)', sFail.status === 503 && kept(), sFail.body);
  world(); DB.vp_sessions = [{ id: 'sess-1', venue_id: V1, status: 'running', created_at: '2026-12-13T01:30:00Z' }];
  await removeV1();
  check('a session found: no draw table is read at all (sessions asked first, answered as before)',
    LOG.filter(function (l) { return /vp_bingo_draws|vp_member_draw/.test(l.url); }).length === 0, LOG.map(function (l) { return l.url; }));

  section('2. A standalone real-ball bingo draw blocks, in the same words');
  world(); DB.vp_bingo_draws = [liveBall()];
  var bRem = await removeV1();
  check('BREAK S5a: live standalone draw: remove-pub 409 running, nothing changed', bRem.status === 409 && bRem.body.running === true && kept(), bRem.body);
  check('...word for word what a session gives', bRem.body.error === sRem.body.error, [bRem.body.error, sRem.body.error]);
  world(); DB.vp_bingo_draws = [liveBall()];
  var bTeam = await teamDropV1();
  check('BREAK S5b: live standalone draw: team-host venue change 409 game_on, nothing changed', bTeam.status === 409 && bTeam.body.code === 'game_on' && teamKept(), bTeam.body);
  check('...word for word what a session gives', bTeam.body.error === sTeam.body.error, [bTeam.body.error, sTeam.body.error]);
  world(); DB.vp_bingo_draws = [liveBall()];
  var rmTeam = await (async function () { await call('/host-plan/team-add', { name: 'Sam', mobile: MATE_MOBILE, venue_ids: [V1] }, HOSTA); return call('/host-plan/team-remove', { team_id: mate().id }, HOSTA); })();
  check('live standalone draw: taking the team host off the team 409, still on the team', rmTeam.status === 409 && DB.vp_host_team.length === 1 && staff(mateUid(), V1).length === 1, rmTeam.body);
  world(); DB.vp_bingo_draws = [liveBall()];
  var bHq = await call('/admin/host-plan/venue-end', { link_id: LA1 }, ADMIN);
  check('live standalone draw: HQ Take off the plan 409 freeze words (same as a session)', bHq.status === 409 && bHq.body.error === sHq.body.error, bHq.body);
  world(); DB.vp_sessions = [{ id: 'sess-closed', venue_id: V1, status: 'ended', created_at: '2026-12-12T23:00:00Z', ended_at: '2026-12-13T01:00:00Z' }];
  DB.vp_bingo_draws = [liveBall(null, { session_id: 'sess-closed' })];
  var closedS = await removeV1();
  check('BREAK F1: an unfinished draw with this venue\'s CLOSED session id, opened after the close, blocks', closedS.status === 409 && closedS.body.error === sRem.body.error && kept(), closedS.body);
  world(); DB.vp_bingo_draws = [liveBall(null, { draw_seed: 'x', mode: 'server', fallback_why: null })];
  var srv = await removeV1();
  check('a standalone SERVER number bingo draw blocks too', srv.status === 409 && kept(), srv.body);

  section('3. A members draw (opens no session) blocks, in the same words');
  world(); members();
  var mRem = await removeV1();
  check('BREAK S5c: members pick 30 min ago: remove-pub 409, same words as a session, nothing changed', mRem.status === 409 && mRem.body.error === sRem.body.error && kept(), mRem.body);
  world(); members();
  var mTeam = await teamDropV1();
  check('BREAK S5d: members pick 30 min ago: team-host venue change 409 game_on, same words, nothing changed', mTeam.status === 409 && mTeam.body.code === 'game_on' && mTeam.body.error === sTeam.body.error && teamKept(), mTeam.body);
  world(); members(); DB.vp_member_draws = [];
  for (var i = 0; i < 250; i++) DB.vp_member_draws.push({ id: '00000000-0000-4000-8000-' + ('000000000000' + i).slice(-12), venue_id: V1, name: 'old ' + i, last_drawn_at: '2026-10-01T00:00:00Z' });
  DB.vp_member_draws.push({ id: 'ffffffff-0000-4000-8000-000000000001', venue_id: V1, name: 'Tonight', last_drawn_at: '2026-12-13T01:30:00Z' });
  DB.vp_member_draw_results = [{ id: 'r9', draw_id: 'ffffffff-0000-4000-8000-000000000001', outcome: 'drawn', drawn_at: '2026-12-13T01:30:00Z' }];
  var many = await removeV1();
  check('BREAK N1: a venue with 251 members draws, tonight\'s sorting last by id: still 409', many.status === 409 && kept(), many.body);
  world(); members('2026-12-12T20:30:00Z');
  var m5 = await removeV1();
  check('a pick 5.5 hours ago is still tonight\'s draw (inside the game Worker\'s 6 hours): 409', m5.status === 409 && kept(), m5.body);

  section('4. An ended or stale draw does not block');
  world(); DB.vp_bingo_draws = [liveBall(null, { finished_at: '2026-12-13T01:50:00Z' })];
  var fin = await removeV1();
  check('a finished draw: removed', fin.status === 200 && link(LA1).status === 'ended', fin.body);
  world(); DB.vp_bingo_draws = [liveBall('2026-12-12T13:00:00Z')];
  var stale = await removeV1();
  check('a draw left open from 13 hours ago (vp_sessions\' 12 hour cut-off): removed, a stuck row never blocks', stale.status === 200 && link(LA1).status === 'ended', stale.body);
  world(); DB.vp_sessions = [{ id: 'sess-old', venue_id: V1, status: 'running', created_at: '2026-12-12T08:00:00Z' }];
  DB.vp_bingo_draws = [liveBall(null, { session_id: 'sess-old', finished_at: '2026-12-12T12:00:00Z' })];
  var withS = await removeV1();
  check('a finished draw of a live (but stale) night: removed, the session rules as before', withS.status === 200, withS.body);
  world(); DB.vp_bingo_draws = [liveBall(null, { venue_id: VB })];
  var elsewhere = await removeV1();
  check('a live draw at another venue: removed', elsewhere.status === 200, elsewhere.body);
  world(); members('2026-12-12T19:00:00Z');
  var mOld = await removeV1();
  check('a members pick 7 hours ago (past the game Worker\'s 6 hours): removed', mOld.status === 200 && link(LA1).status === 'ended', mOld.body);
  world(); members(); DB.vp_member_draw_results[0].draw_id = MD2;
  var mElse = await removeV1();
  check('a members pick at another venue\'s draw: removed', mElse.status === 200, mElse.body);
  world(); DB.vp_bingo_draws = [liveBall('2026-12-12T13:00:00Z')]; members('2026-12-12T19:00:00Z');
  var tOk = await teamDropV1();
  check('team-host venue change with only stale draws: saved, V1 row gone', tOk.status === 200 && staff(mateUid(), V1).length === 0, tOk.body);

  section('5. A draw read that fails changes nothing');
  world(); FAIL['vp_bingo_draws:GET'] = 1;
  var f1 = await removeV1();
  check('bingo draw read fails: 503, nothing changed', f1.status === 503 && kept(), f1.body);
  world(); members(); FAIL['vp_member_draw_results:GET'] = 1;
  var f2 = await teamDropV1();
  check('members result read fails: team save 503, nothing changed', f2.status === 503 && teamKept(), f2.body);

  section('6. The source: one check, the same window as the game Worker');
  var GAME = readFile('venueplay-backend/worker/venueplay-game.js');
  var gm = /const VPH_HOST_DRAW_RUNNING_MS = ([^;]+);/.exec(GAME), am = /const VPH_GAME_ON_DRAW_MS = ([^;]+);/.exec(RIG_API_SRC);
  check('the members window is the game Worker\'s VPH_HOST_DRAW_RUNNING_MS, the same value', !!gm && !!am && eval(gm[1]) === eval(am[1]) && eval(am[1]) === 6 * 36e5, [gm && gm[1], am && am[1]]);

  print('');
  print(bad ? bad + ' of ' + ran + ' CHECKS FAILED' : 'ALL ' + ran + ' CHECKS PASSED');
  if (bad) throw new Error(bad + ' failed');
})().catch(function (e) { print('  FAIL ' + e + (e && e.stack ? ' @' + String(e.stack).split('\n')[0] : '')); throw e; });
drainMicrotasks();
