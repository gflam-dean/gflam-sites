/* THE PUB GETS VENUEPLAY'S OTHER GAMES WHILE A HOST RUNS NIGHTS THERE (Dean, 13 Dec 2026: "Pub gets venueplay games";
   builds/pub-games-13dec.md, Jobs row 844).

   1. /host-plan/pub-login: the host's OWNER login gives the pub its own login at ONE of the host's active venues: a
      role manager row with games, raffles, draws and ads, never the player list, never adding people. Refused for a team
      host, a paused plan, another host's venue, a venue with its own account, the host's own mobile, a host or team-host
      login, a mobile that already has a login there, a landline. Since 15 Dec (builds/pub-login-text-code-15dec.md) the
      login is made only after the code texted to that mobile is typed (addPub does both steps). Audited.
   2. /host-plan/me: the owner's venue cards say who has a pub login there (names only); a team host's do not.
   3. /account/compliance-accept: the pub's own login ticks section 6 for that one venue while a host runs it (its venue
      has no account, so vpbRequireOwner says 404). Not after the host left, not at another venue, never HQ View as.
   4. The game Worker's venuePubGameHold: at such a pub the pub's own login must tick first before its games; the host's
      own login and team are never held; ordinary venues read nothing extra (the row comes from venueTermsPending); since
      Dean's pick A (15 Dec 2026) a host that has left, is paused or has its billing off stops the pub's own games
      (pub_host_gone; pub-games-option-a-15dec.test.js judges it in full); a failed read never stops a night; off unless
      VPH_HOST_PLAN is '1'.

   The REAL billing Worker (tools/rig-billing-worker.js) through its REAL router, and the REAL venuePubGameHold lifted
   from venueplay-game.js. Run from the repo root:  jsc venueplay-backend/worker/pub-games-13dec.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function section(t) { print(''); print(t); }

URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
var seed = 7;
/* 15 Dec 2026 (the text code): the code's HMAC and the signed start need crypto.subtle; the same stand-in as
   tools/test-host-signup-worker.js (FNV, deterministic, not cryptographic). */
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(String(s))); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
function fnv(bytes, sd) { var out = new Uint8Array(32), h = (2166136261 ^ sd) >>> 0; for (var r = 0; r < 32; r++) { for (var i = 0; i < bytes.length; i++) { h ^= bytes[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return out; }
globalThis.crypto = { getRandomValues: function (b) { for (var i = 0; i < b.length; i++) { seed = (seed * 131 + 17) % 251; b[i] = seed; } return b; },
  subtle: { digest: function (alg, b) { return Promise.resolve(fnv(new Uint8Array(b), 1).buffer); },
    importKey: function (fmt, raw) { return Promise.resolve({ k: fnv(new Uint8Array(raw), 2)[0] }); },
    sign: function (alg, key, data) { return Promise.resolve(fnv(new Uint8Array(data), 3 + key.k).buffer); } } };
if (typeof btoa === 'undefined') { btoa = function (s) { var B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', o = ''; for (var i = 0; i < s.length; i += 3) { var a = s.charCodeAt(i), b = s.charCodeAt(i + 1), c = s.charCodeAt(i + 2); var n = (a << 16) | ((b || 0) << 8) | (c || 0); o += B[(n >> 18) & 63] + B[(n >> 12) & 63] + (isNaN(b) ? '=' : B[(n >> 6) & 63]) + (isNaN(c) ? '=' : B[n & 63]); } return o; }; }
if (typeof atob === 'undefined') { atob = function (s) { var B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', o = '', bits = 0, n = 0; s = String(s).replace(/=+$/, ''); for (var i = 0; i < s.length; i++) { n = (n << 6) | B.indexOf(s[i]); bits += 6; if (bits >= 8) { bits -= 8; o += String.fromCharCode((n >> bits) & 255); } } return o; }; }

load('tools/rig-billing-worker.js');
vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };
var GSRC = readFile('venueplay-backend/worker/venueplay-game.js');
var PAGE = readFile('venueplay/app/host-plan.html');
var HOSTS = readFile('venueplay/hosts.html');

var LOG = [], TEXTS = [], HITS = {};
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  LOG.push({ url: u, method: method, body: opts && opts.body });
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u), t = m && m[1];
  if (/\/auth\/v1\/admin\/users\?/.test(u) && /[?&]page=([2-9]|\d\d)/.test(u)) return RS(200, { users: [] });
  if (u.indexOf('sms-hook.example') !== -1) { TEXTS.push({ body: JSON.parse(opts.body), id: (opts.headers || {})['webhook-id'] }); return RS(200, {}); }
  if (u.indexOf('/rest/v1/rpc/vp_help_hit') !== -1) { var hb = JSON.parse(opts.body); HITS[hb.p_key] = (HITS[hb.p_key] || 0) + 1; return RS(200, HITS[hb.p_key] <= hb.p_limit); }
  if (t === 'vp_venue_staff' && method === 'POST') {
    var ns = JSON.parse(opts.body);
    if (tbl(t).some(function (r) { return r.auth_user_id === ns.auth_user_id && r.venue_id === ns.venue_id; })) return RS(409, { code: '23505', message: 'duplicate key value violates unique constraint' });
  }
  if (t === 'vp_venues' && method === 'PATCH' && /return=representation/.test(((opts && opts.headers) || {}).Prefer || '')) {
    var q = parseQ(m[2]), o2 = JSON.parse(opts.body), hit = tbl(t).filter(function (r) { return match(r, q); });
    hit.forEach(function (r) { for (var k in o2) r[k] = o2[k]; });
    return RS(200, JSON.parse(JSON.stringify(hit)));
  }
  return rigFetch(url, opts);
};

function U(n) { return '39000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(1), HOSTA = U(10), HOSTB = U(11), MATE = U(12), PUBP = U(13), OWNV = U(14);
var V1 = U(101), V2 = U(102), VB = U(103), VOWN = U(104);
var HA = U(201), HB = U(202), LA1 = U(301), LA2 = U(302), LB1 = U(303), LOWN = U(304);
var PUB_MOBILE = '0491 570 700';
function world() {
  Date.now = (function (t) { return function () { return t; }; })(Date.parse('2026-12-13T02:00:00Z'));
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; LOG = []; TEXTS = []; HITS = {};
  ENV.VPH_HOST_PLAN = '1'; ENV.SEND_SMS_HOOK_URL = 'https://sms-hook.example/'; ENV.SEND_SMS_HOOK_SECRET = 'dGVzdC1zZWNyZXQtb25seQ==';
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }];
  DB.auth = [{ id: HOSTA, phone: '61491570001' }, { id: HOSTB, phone: '61491570002' }, { id: MATE, phone: '61491570012' }, { id: OWNV, phone: '61491570014' }];
  DB.vp_venues = [[V1, 'Tavern One', null], [V2, 'Hotel Two', null], [VB, 'Bee Bar', null], [VOWN, 'Own Arms', 'f-own']].map(function (x, i) {
    return { id: x[0], name: x[1], slug: 's' + i, founding_id: x[2], group_id: null, status: 'active', max_players: 10, created_at: '2026-11-01T00:00:00Z',
      terms_required: false, compliance_accepted_at: null, compliance_accepted_by: null }; });
  DB.venueplay_founding = [{ id: 'f-own', plan: 'standard', status: 'active', contact_email: 'own@example.com' }];
  DB.vp_venue_staff = [{ id: 'a1', venue_id: V1, auth_user_id: HOSTA, role: 'host' }, { id: 'a2', venue_id: V2, auth_user_id: HOSTA, role: 'host' },
    { id: 'b1', venue_id: VB, auth_user_id: HOSTB, role: 'host' }, { id: 'm1', venue_id: V1, auth_user_id: MATE, role: 'host' },
    { id: 'o1', venue_id: VOWN, auth_user_id: OWNV, role: 'owner' }, { id: 'a3', venue_id: VOWN, auth_user_id: HOSTA, role: 'host' }];
  DB.vp_host_accounts = [{ id: HA, auth_user_id: HOSTA, trading_name: 'Quiz Co A', contact_name: 'Ann', status: 'active', plan_on: true, billing_mode: 'manual' },
    { id: HB, auth_user_id: HOSTB, trading_name: 'Quiz Co B', contact_name: 'Bob', status: 'active', plan_on: true, billing_mode: 'manual' }];
  DB.vp_host_venues = [[LA1, HA, V1], [LA2, HA, V2], [LB1, HB, VB], [LOWN, HA, VOWN]].map(function (x) { return { id: x[0], host_id: x[1], venue_id: x[2], games: ['trivia'], nights: [],
    team_count: 10, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z', ended_at: null }; });
  DB.vp_host_team = [{ id: 't1', host_id: HA, auth_user_id: MATE, display_name: 'Mate', mobile: '0491 570 012', venue_ids: [V1], staff_made: [V1], can_see_bills: false, can_remove_venues: false }];
  DB.vp_host_events = []; DB.vp_host_bills = []; DB.vp_host_brands = []; DB.vp_admin_audit = []; DB.vp_sessions = [];
}
function req(path, body, headers) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = body === undefined ? '' : JSON.stringify(body);
  return { method: 'POST', url: 'https://venueplay-api.example' + path,
    headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
async function call(path, body, who, extra) {
  var hd = Object.assign({}, extra || {}); if (who) hd.Authorization = 'Bearer ' + who;
  var res = await _d.fetch(req(path, body, hd), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {}, raw: res.body };
}
function staffAt(v) { return DB.vp_venue_staff.filter(function (s) { return s.venue_id === v; }); }
function pubUid() { var u = DB.auth.filter(function (x) { return x.phone === '61491570700'; })[0]; return u && u.id; }
/* Both steps: the code texted to that mobile, then that code typed (15 Dec 2026). Step 1 refused: its answer. */
async function addPub(link, name, mobile, who) {
  var r1 = await call('/host-plan/pub-login', { link_id: link, name: name, mobile: mobile, two_step: 1 }, who || HOSTA);
  if (r1.status !== 200 || !r1.body.start_id || !TEXTS.length) return r1;
  return await call('/host-plan/pub-login', { start_id: r1.body.start_id, code: TEXTS[TEXTS.length - 1].body.sms.otp }, who || HOSTA);
}
function texts() { return LOG.filter(function (l) { return /mobilemessage|clicksend|api\.resend\.com/.test(l.url); }); }

/* The game Worker's rule, lifted whole from the shipped file and evaluated here, as every lift-style suite in this
   folder does (one-trip-draws.test.js): the test runs the real source, never a copy. Our own repo file, not input. */
function lift(name) { var mm = new RegExp('\\nasync function ' + name + '\\([\\s\\S]*?\\n\\}\\n').exec(GSRC); if (!mm) throw new Error('no ' + name); return mm[0]; }
var GREADS = [], GDB = {}, GFAIL = false, GFAILT = '', GERR = [];
function enc(x) { return encodeURIComponent(x); }
function assertUuid(v) { if (!/^[0-9a-f-]{36}$/i.test(String(v || ''))) throw new Error('bad uuid'); }
function vphHoldFailKind() { return 'error'; }
async function vphHoldGet(env, t, q) {
  GREADS.push(t + '?' + q);
  if (GFAIL || GFAILT === t) throw new Error('down');
  var rows = (GDB[t] || []).filter(function (r) {
    return q.split('&').every(function (p) { var mm = /^([a-z_]+)=eq\.(.*)$/.exec(p); return !mm || String(r[mm[1]]) === decodeURIComponent(mm[2]); });
  });
  return JSON.parse(JSON.stringify(rows));
}
/* venuePubGameHold reads the team itself (review M1): the shared helper, which holds on a failed read, must not be used. */
async function venueHostPlanTeamHere() { GREADS.push('OLD-HELPER'); return false; }
var console_ = console; console = { log: function () {}, warn: function () {}, error: function () { GERR.push(Array.prototype.join.call(arguments, ' ')); } };
eval('var PUB_TERMS_MSG = ' + /const PUB_TERMS_MSG = ('[^\n]*');/.exec(GSRC)[1] + ';');
/* Pick A (15 Dec 2026): the hold's other words and the per-start read keeping, lifted the same way. */
eval('var VP_SUPPORT_HOURS_LINE = ' + /\nconst VP_SUPPORT_HOURS_LINE = ('[^\n]*');/.exec(GSRC)[1] + ';');
eval('var PUB_HOST_LEFT_MSG = ' + /\nconst PUB_HOST_LEFT_MSG = ([^\n]*);/.exec(GSRC)[1] + ';');
eval('var PUB_HOST_PAUSED_MSG = ' + /\nconst PUB_HOST_PAUSED_MSG = ([^\n]*);/.exec(GSRC)[1] + ';');
eval('var VPH_START_READS = new WeakMap();');
eval(/\nfunction vphStartReadsKeep\([\s\S]*?\n\}\n/.exec(GSRC)[0]);
eval(lift('venuePubGameHold'));

(async function () {
  section('1. /host-plan/pub-login: the owner gives the pub its own login');
  world();
  var r = await addPub(LA1, 'Pat at the bar', PUB_MOBILE);
  var uid = pubUid(), row = staffAt(V1).filter(function (s) { return s.auth_user_id === uid; })[0];
  check('200 and a NEW login on that mobile, at ONE venue (Tavern One)', r.status === 200 && r.body.ok === true && !!uid && DB.vp_venue_staff.filter(function (s) { return s.auth_user_id === uid; }).length === 1 && !!row, r.body);
  check('role manager, its name, games/raffles/draws and ads, never the player list, never adding people',
    row && row.role === 'manager' && row.display_name === 'Pat at the bar' && JSON.stringify(row.permissions) === JSON.stringify({ advertising: true, draws_raffles: true, players_optin: false, add_hosts: false, code_proved: true }), row);
  check('the answer names who has a login there and says how they sign in', JSON.stringify(r.body.pub_logins) === '["Pat at the bar"]' && /with that mobile and a text code\.$/.test(r.body.signin || ''), r.body);
  check('ONE code texted, to that mobile, through the SMS hook (its own source, vppub_); nothing else texted or emailed', TEXTS.length === 1 && TEXTS[0].body.user.phone === '+61491570700' && /^vppub_/.test(TEXTS[0].id) && texts().length === 0, [TEXTS, texts().map(function (l) { return l.url; })]);
  var ev = DB.vp_host_events.filter(function (e) { return e.action === 'host_pub_login_added'; });
  check('audited: host_pub_login_added on that venue, with the link and the login', ev.length === 1 && ev[0].venue_id === V1 && ev[0].detail.link_id === LA1 && ev[0].detail.login === uid, ev);
  r = await call('/host-plan/pub-login', { link_id: LA1, name: 'Pat again', mobile: PUB_MOBILE }, HOSTA);
  check('the same mobile again: 409 "already has a login", nothing new', r.status === 409 && r.body.code === 'has_login' && DB.vp_venue_staff.filter(function (s) { return s.auth_user_id === uid; }).length === 1, r.body);

  section('2. Refused, and nothing written');
  /* Round 3 (review R2-M1): every case says two_step: 1, as the page does, so the refusal is the guard's own and never the
     old-page "refresh" 409; and each 409 must carry its own code or words, so no other 409 can stand in for it. */
  var TEAM2 = U(15);
  function team2() {   // a team host of this host picked for Hotel Two only: no row at Tavern One, so only the team check refuses
    DB.auth.push({ id: TEAM2, phone: '61491570015' });
    DB.vp_host_team.push({ id: 't2', host_id: HA, auth_user_id: TEAM2, display_name: 'Tess', mobile: '0491 570 015', venue_ids: [V2], staff_made: [V2], can_see_bills: false, can_remove_venues: false });
    DB.vp_venue_staff.push({ id: 'm2', venue_id: V2, auth_user_id: TEAM2, role: 'host' });
  }
  var cases = [
    ['a team host (not the owner)', { link_id: LA1, name: 'X', mobile: '0491 570 701' }, MATE, 403],
    ["another host's venue", { link_id: LB1, name: 'X', mobile: '0491 570 702' }, HOSTA, 404],
    ['a venue with its own venueplay account', { link_id: LOWN, name: 'X', mobile: '0491 570 703' }, HOSTA, 409, function (b) { return b.code === 'own_account'; }],
    ["the host's own mobile", { link_id: LA1, name: 'X', mobile: '0491 570 001' }, HOSTA, 409, function (b) { return /^That is your own mobile\./.test(b.error || ''); }],
    ["another host's login", { link_id: LA1, name: 'X', mobile: '0491 570 002' }, HOSTA, 409, function (b) { return b.code === 'cannot_add'; }],
    ['a team-host login (also staff there)', { link_id: LA1, name: 'X', mobile: '0491 570 012' }, HOSTA, 409, function (b) { return b.code === 'cannot_add'; }],
    ['a team-host login with NO row at that venue (only the team check stops it)', { link_id: LA1, name: 'X', mobile: '0491 570 015' }, HOSTA, 409, function (b) { return b.code === 'cannot_add'; }, team2],
    ['a landline', { link_id: LA1, name: 'X', mobile: '07 5228 3667' }, HOSTA, 400],
    ['no name', { link_id: LA1, name: '', mobile: '0491 570 704' }, HOSTA, 400],
    ['not signed in', { link_id: LA1, name: 'X', mobile: '0491 570 705' }, null, 401]
  ];
  for (var i = 0; i < cases.length; i++) {
    world(); if (cases[i][5]) cases[i][5]();
    var before = DB.vp_venue_staff.length, auths = DB.auth.length;
    r = await call('/host-plan/pub-login', Object.assign({ two_step: 1 }, cases[i][1]), cases[i][2]);
    check(cases[i][0] + ': ' + cases[i][3] + (cases[i][4] ? ' with its own code or words' : '') + ', no login row, no new login, no text',
      r.status === cases[i][3] && (!cases[i][4] || cases[i][4](r.body)) && r.body.code !== 'refresh' && DB.vp_venue_staff.length === before && DB.auth.length === auths && TEXTS.length === 0 && !/function|stack/i.test(r.raw || ''), [r.status, r.body]);
  }
  world(); DB.vp_host_accounts[0].status = 'paused';
  r = await call('/host-plan/pub-login', { link_id: LA1, name: 'X', mobile: '0491 570 706' }, HOSTA);
  check('a paused plan: refused, nothing written', r.status >= 400 && staffAt(V1).length === 2, r.body);
  /* Review S1: the same rule as the tick (vphPubVenueActive): a host not yet started gives no pub a login. */
  world(); DB.vp_host_accounts[0].status = 'pending';
  r = await call('/host-plan/pub-login', { link_id: LA1, name: 'X', mobile: '0491 570 708' }, HOSTA);
  var pend = r; world(); DB.vp_host_accounts[0].plan_on = false;
  r = await call('/host-plan/pub-login', { link_id: LA1, name: 'X', mobile: '0491 570 709' }, HOSTA);
  check('a host not started (pending, or HQ billing off): 409 not_started, nothing written', pend.status === 409 && pend.body.code === 'not_started' && r.status === 409 && r.body.code === 'not_started' && staffAt(V1).length === 2, [pend.body, r.body]);
  r = await call('/host-plan/me', {}, HOSTA);
  check('...and its host page offers no pub login row (no pub_logins sent)', r.status === 200 && (r.body.venues || []).length > 0 && (r.body.venues || []).every(function (v) { return !('pub_logins' in v); }), r.body.venues);
  world(); ENV.VPH_HOST_PLAN = '';
  r = await call('/host-plan/pub-login', { link_id: LA1, name: 'X', mobile: '0491 570 707' }, HOSTA);
  check('switch off: the unknown-route answer, nothing read', r.status === 404 && LOG.length === 0, [r.status, LOG.length]);

  section('3. /host-plan/me: the owner sees who has a pub login; a team host does not');
  world();
  DB.vp_venue_staff.push({ id: 'own-x', venue_id: VOWN, auth_user_id: OWNV, role: 'owner', display_name: 'Olive Ownacct' });
  await addPub(LA1, 'Pat at the bar', PUB_MOBILE);
  r = await call('/host-plan/me', {}, HOSTA);
  var c1 = (r.body.venues || []).filter(function (v) { return v.link_id === LA1; })[0], c2 = (r.body.venues || []).filter(function (v) { return v.link_id === LA2; })[0],
      co = (r.body.venues || []).filter(function (v) { return v.link_id === LOWN; })[0];
  check('Tavern One: ["Pat at the bar"]; Hotel Two: []; names only (no mobile, no login id)',
    c1 && JSON.stringify(c1.pub_logins) === '["Pat at the bar"]' && c2 && JSON.stringify(c2.pub_logins) === '[]' && !/61491570700|0491 570 700/.test(r.raw) && r.raw.indexOf(pubUid()) < 0, [c1, c2]);
  check('the venue with its own account says so (own_account), so the page offers nothing there', co && co.own_account === true && c1.own_account === false, co);
  check('...and its owner\'s and managers\' names are never sent to the host (review S2)', co && JSON.stringify(co.pub_logins) === '[]' && r.raw.indexOf('Olive Ownacct') < 0, co);
  r = await call('/host-plan/me', {}, MATE);
  check('a team host: no pub_logins on any card', r.status === 200 && (r.body.venues || []).every(function (v) { return !('pub_logins' in v); }), r.body.venues);

  section('4. /account/compliance-accept: the pub ticks section 6 for its own games');
  world();
  await addPub(LA1, 'Pat at the bar', PUB_MOBILE);
  var P = pubUid();
  r = await call('/account/compliance-accept', { venue_id: V1, accepted: true, by: 'Pat Smith' }, P);
  var v1 = DB.vp_venues.filter(function (v) { return v.id === V1; })[0];
  check('the pub login, its venue run by a host: 200 and the record is on the venue (who, when)', r.status === 200 && r.body.ok === true && !!v1.compliance_accepted_at && v1.compliance_accepted_by === 'Pat Smith', [r.status, r.body]);
  var au = DB.vp_admin_audit.filter(function (a) { return a.action === 'compliance_accepted' && a.target === 'venue:' + V1; });
  check('audited as compliance_accepted, role manager, with the Terms date and words', au.length === 1 && au[0].detail.role === 'manager' && !!au[0].detail.terms_effective && !!au[0].detail.tick, au);
  world();
  await addPub(LA1, 'Pat at the bar', PUB_MOBILE);
  P = pubUid();
  r = await call('/account/compliance-accept', { venue_id: V2, accepted: true, by: 'Pat' }, P);
  check('another venue (not the pub\'s): refused, nothing written', r.status >= 400 && DB.vp_venues.every(function (v) { return !v.compliance_accepted_at; }), [r.status, r.body]);
  DB.vp_host_accounts[0].status = 'paused';
  r = await call('/account/compliance-accept', { venue_id: V1, accepted: true, by: 'Pat' }, P);
  check('a paused host: refused (404, as before), nothing written', r.status === 404 && DB.vp_venues.every(function (v) { return !v.compliance_accepted_at; }), [r.status, r.body]);
  DB.vp_host_accounts[0].status = 'active';
  DB.vp_host_venues[0].status = 'ended'; DB.vp_host_venues[0].ended_at = '2026-12-12T00:00:00Z';
  r = await call('/account/compliance-accept', { venue_id: V1, accepted: true, by: 'Pat' }, P);
  check('after the host left: refused (404, as before), nothing written', r.status === 404 && DB.vp_venues.every(function (v) { return !v.compliance_accepted_at; }), [r.status, r.body]);
  world();
  /* Review S3: HQ with its own manager row at the pub, so only the View-as guard can refuse it. */
  DB.vp_venue_staff.push({ id: 'hq-m', venue_id: V1, auth_user_id: ADMIN, role: 'manager', display_name: 'HQ' });
  r = await call('/account/compliance-accept', { venue_id: V1, accepted: true, by: 'Dean' }, ADMIN, { 'X-VP-Venue': V1 });
  check('HQ View as: refused, nothing written', r.status >= 400 && DB.vp_venues.every(function (v) { return !v.compliance_accepted_at; }), [r.status, r.body]);
  r = await call('/account/compliance-accept', { venue_id: V1, accepted: true, by: 'Ann' }, HOSTA);
  check('the host\'s own login (role host): not this way in, nothing written', r.status >= 400 && DB.vp_venues.every(function (v) { return !v.compliance_accepted_at; }), [r.status, r.body]);

  section('5. The game Worker: venuePubGameHold');
  var PUBL = U(50);
  function gworld() {
    GREADS = []; GFAIL = false; GFAILT = ''; GERR = [];
    GDB = { vp_host_venues: [{ host_id: HA, venue_id: V1, status: 'active' }], vp_host_accounts: [{ id: HA, auth_user_id: HOSTA, status: 'active', plan_on: true }] };
  }
  var E = { VPH_HOST_PLAN: '1' };
  var shell = { id: V1, founding_id: null, group_id: null, compliance_accepted_at: null };
  gworld(); var h = await venuePubGameHold(E, V1, PUBL, { role: 'manager' }, shell);
  check('the pub login, not ticked yet: held with the words, code pub_terms_first', h && h.code === 'pub_terms_first' && h.error === PUB_TERMS_MSG, h);
  check('...the words: tick one box at venueplay.com.au/app, the host\'s own games run as normal; no em dash',
    /venueplay\.com\.au\/app/.test(PUB_TERMS_MSG) && /The host's own games run as normal\./.test(PUB_TERMS_MSG) && !/[–—]/.test(PUB_TERMS_MSG));
  gworld(); h = await venuePubGameHold(E, V1, PUBL, { role: 'manager' }, Object.assign({}, shell, { compliance_accepted_at: '2026-12-13T01:00:00Z' }));
  check('ticked, host active: nothing held; two reads (the link and the host, to know the host is still there, pick A), never the team', h === null && GREADS.length === 2 && !GREADS.some(function (q) { return /^vp_host_team/.test(q); }), GREADS);
  gworld(); h = await venuePubGameHold(E, V1, HOSTA, { role: 'host' }, shell);
  check('the host\'s own login: never held', h === null, h);
  gworld(); GDB.vp_host_team = [{ auth_user_id: MATE, host_id: HA, venue_ids: [V1] }]; h = await venuePubGameHold(E, V1, MATE, { role: 'host' }, shell);
  check('the host\'s team at that venue: never held', h === null, h);
  gworld(); GDB.vp_host_team = [{ auth_user_id: MATE, host_id: HA, venue_ids: [V2] }]; h = await venuePubGameHold(E, V1, MATE, { role: 'host' }, shell);
  check('a team host picked for another venue only: held like any other login here', h && h.code === 'pub_terms_first', h);
  gworld(); GFAILT = 'vp_host_team'; GDB.vp_host_team = [{ auth_user_id: MATE, host_id: HA, venue_ids: [V1] }]; h = await venuePubGameHold(E, V1, MATE, { role: 'host' }, shell);
  check('the team read failing or late: nothing held (fails open, review M1), logged with no id, the old helper never used', h === null && GERR.length === 1 && GERR[0].indexOf(MATE) < 0 && GREADS.indexOf('OLD-HELPER') < 0, [h, GERR, GREADS]);
  gworld(); h = await venuePubGameHold(E, V1, ADMIN, { is_admin: true }, shell);
  check('HQ (View as): never held, nothing read', h === null && GREADS.length === 0, GREADS);
  gworld(); h = await venuePubGameHold(E, V1, PUBL, { role: 'owner' }, { id: V1, founding_id: 'f-1', group_id: null, compliance_accepted_at: null });
  check('an ordinary venue (its own account): nothing held, NOTHING read', h === null && GREADS.length === 0, GREADS);
  gworld(); h = await venuePubGameHold(E, V1, PUBL, { role: 'manager' }, { id: V1, founding_id: null, group_id: 'g-1', compliance_accepted_at: null });
  check('a grouped venue: nothing held, nothing read', h === null && GREADS.length === 0, GREADS);
  gworld(); h = await venuePubGameHold(E, V1, PUBL, { role: 'manager' }, { id: V1, founding_id: null, group_id: null });
  check('before migration 122 (no compliance column), host active: nothing held', h === null, GREADS);
  gworld(); GDB.vp_host_venues = []; h = await venuePubGameHold(E, V1, PUBL, { role: 'manager' }, shell);
  check('never a host here: nothing held, as before', h === null, h);
  gworld(); GDB.vp_host_venues[0].status = 'ended'; h = await venuePubGameHold(E, V1, PUBL, { role: 'manager' }, shell);
  check('the host left (pick A, 15 Dec 2026): held, code pub_host_gone, the left words', h && h.code === 'pub_host_gone' && h.error === PUB_HOST_LEFT_MSG, h);
  gworld(); GDB.vp_host_accounts[0].status = 'paused'; h = await venuePubGameHold(E, V1, PUBL, { role: 'manager' }, shell);
  check('a paused host (pick A): held, code pub_host_gone, the paused words', h && h.code === 'pub_host_gone' && h.error === PUB_HOST_PAUSED_MSG, h);
  gworld(); GDB.vp_host_accounts[0].plan_on = false; h = await venuePubGameHold(E, V1, PUBL, { role: 'manager' }, shell);
  check('a host whose plan HQ switched off (pick A): held the same', h && h.code === 'pub_host_gone' && h.error === PUB_HOST_PAUSED_MSG, h);
  gworld(); GFAIL = true; h = await venuePubGameHold(E, V1, PUBL, { role: 'manager' }, shell);
  check('a read that fails: nothing held (fails open), logged with no id', h === null && GERR.length === 1 && GERR[0].indexOf(V1) < 0 && GERR[0].indexOf(PUBL) < 0, GERR);
  gworld(); h = await venuePubGameHold({}, V1, PUBL, { role: 'manager' }, shell);
  check('switch off: nothing held, nothing read', h === null && GREADS.length === 0, GREADS);
  gworld(); h = await venuePubGameHold(E, V1, PUBL, { role: 'manager' }, shell);
  check('three reads at most: the link and the host (keyed, limited), then the team check', GREADS.length === 3 && GREADS.every(function (q) { return /limit=1$/.test(q); }) && /^vp_host_team\?auth_user_id=eq\./.test(GREADS[2]), GREADS);
  gworld(); await venuePubGameHold(E, V1, HOSTA, { role: 'host' }, shell);
  check('...and the host\'s own login stops at two (no team read)', GREADS.length === 2, GREADS);

  section('6. Wired in where every game starts, and the page says it');
  check('/session (Open lobby) and /host/game ask it right after the terms check, with the row venueTermsPending read',
    (GSRC.match(/const _vrow = \{\};\n[^\n]*venueTermsPending\(env, [^\n]*_vrow\)\) return termsFirstReply\(json\);[^\n]*\n[^\n]*venuePubGameHold\(env, [^\n]*_vrow\.row\); if \(pub\) return json\(pub, 403\); \}/g) || []).length === 2);
  check('the bingo draw and the members draw ask it too, staff checked before a refusal (a stranger learns nothing)',
    (GSRC.match(/venuePubGameHold\(env, [^\n]*_vrow\.row\) : vphHoldFnMissing\('venuePubGameHold'\);[^\n]*\n\s*if \(pub\) \{ const st = await requireStaff\(/g) || []).length === 2);
  check('venueTermsPending hands its row on (no second read of the venue)', /if \(keep && typeof keep === 'object'\) keep\.row = v;/.test(GSRC));
  check('host page: a "The pub\'s own login" row on the owner\'s venue cards only, not at an own-account venue, never innerHTML',
    /function pubRow\(v, canEdit\)\{\n    if \(ME\.role !== "owner" \|\| !Array\.isArray\(v\.pub_logins\) \|\| v\.own_account === true\) return null;/.test(PAGE) && /return api\("\/host-plan\/pub-login", body\)/.test(PAGE) && /pubAsk\(\{ link_id: v\.link_id, name: nm\.value, mobile: mob\.value, two_step: 1 \}, go\)/.test(PAGE) && /pubAsk\(\{ start_id: st, code: cd\.value \}, fin\)/.test(PAGE) && !/pubRow[\s\S]{0,2000}innerHTML/.test(PAGE));
  check('/hosts says the pub can run bingo, raffles and members draws and pay nothing for those, while the host hosts there',
    /While you host there, it can also run venueplay's bingo, raffles and members draws and pay nothing for those either/.test(HOSTS));

  console = console_;
  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
