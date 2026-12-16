/* THE PUB'S LOGIN NEEDS A TEXT CODE (Dean, 15 Dec 2026, decisions item 8; review-pub-games-15dec S2; builds/pub-login-text-code-15dec.md).
   Before this the host could hand the pub's login to any mobile with nothing texted, and that login ticks section 6 for the pub.
   1. Step 1 ({ link_id, name, mobile }) texts ONE code to that mobile through the sign-in codes' SMS hook and makes NOTHING.
   2. Step 2 ({ start_id, code }) makes the login only with the right code: a wrong code, five tries, ten minutes, a changed
      byte, a host sign-up token, another host's token, and every check of step 1 again (the mobile, the link, the plan).
   3. The text caps: 3 a day a mobile whoever asks, 10 a day a host, failing closed; the hook off or failing sends nothing.
   4. A pub login made before the code cannot tick section 6 until the host adds it again (one code); a failed read refuses.
   5. The host page: one call site, the code row only after the text, the words plain.
   The REAL billing Worker (tools/rig-billing-worker.js) through its REAL router. Run from the repo root:
   jsc venueplay-backend/worker/pub-login-text-code-15dec.test.js */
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
var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var PAGE = readFile('venueplay/app/host-plan.html');

var LOG = [], TEXTS = [], HITS = {}, HIT_DOWN = null, HOOK_FAIL = false, STAFF_PERM_DOWN = false, STAFF_PATCH_EMPTY = false, TEAM_DOWN = null, HQ_FULL_ON_PATCH = false;
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  LOG.push({ url: u, method: method, body: opts && opts.body });
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u), t = m && m[1];
  if (/\/auth\/v1\/admin\/users\?/.test(u) && /[?&]page=([2-9]|\d\d)/.test(u)) return RS(200, { users: [] });
  if (u.indexOf('sms-hook.example') !== -1 && HOOK_FAIL) return RS(500, {});
  if (STAFF_PATCH_EMPTY && method === 'PATCH' && /\/rest\/v1\/vp_venue_staff\?/.test(u)) return RS(200, []);
  if (TEAM_DOWN && method === 'GET' && /\/rest\/v1\/vp_host_team\?/.test(u) && u.indexOf('auth_user_id=eq.' + TEAM_DOWN) !== -1) return RS(503, {});
  /* HQ makes the old pub login a full manager in the very moment the mark is written (round 3, N7 pinned). */
  if (HQ_FULL_ON_PATCH && method === 'PATCH' && /\/rest\/v1\/vp_venue_staff\?/.test(u)) { HQ_FULL_ON_PATCH = false; DB.vp_venue_staff.forEach(function (x) { if (x.id === 'old1') x.permissions = null; }); }
  if (STAFF_PERM_DOWN && method === 'GET' && /\/rest\/v1\/vp_venue_staff\?/.test(u) && /select=role,permissions&limit=5/.test(u)) return RS(503, {});
  if (u.indexOf('/rest/v1/rpc/vp_help_hit') !== -1 && HIT_DOWN && HIT_DOWN.test(JSON.parse(opts.body).p_key)) return RS(503, {});
  if (u.indexOf('sms-hook.example') !== -1) { TEXTS.push({ body: JSON.parse(opts.body), id: (opts.headers || {})['webhook-id'] }); return RS(200, {}); }
  if (u.indexOf('/rest/v1/rpc/vp_help_hit') !== -1) { var hb = JSON.parse(opts.body); HITS[hb.p_key] = (HITS[hb.p_key] || 0) + 1; return RS(200, HITS[hb.p_key] <= hb.p_limit); }
  if (t === 'vp_venue_staff' && method === 'POST') {
    var ns = JSON.parse(opts.body);
    if (tbl(t).some(function (r) { return r.auth_user_id === ns.auth_user_id && r.venue_id === ns.venue_id; })) return RS(409, { code: '23505', message: 'duplicate key value violates unique constraint' });
  }
  if ((t === 'vp_venues' || t === 'vp_venue_staff') && method === 'PATCH' && /return=representation/.test(((opts && opts.headers) || {}).Prefer || '')) {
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
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; LOG = []; TEXTS = []; HITS = {}; HIT_DOWN = null; HOOK_FAIL = false; STAFF_PERM_DOWN = false; STAFF_PATCH_EMPTY = false; TEAM_DOWN = null; HQ_FULL_ON_PATCH = false;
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
  var r1 = await call('/host-plan/pub-login', { link_id: link, name: name, mobile: mobile }, who || HOSTA);
  if (r1.status !== 200 || !r1.body.start_id || !TEXTS.length) return r1;
  return await call('/host-plan/pub-login', { start_id: r1.body.start_id, code: TEXTS[TEXTS.length - 1].body.sms.otp }, who || HOSTA);
}
function texts() { return LOG.filter(function (l) { return /mobilemessage|clicksend|api\.resend\.com/.test(l.url); }); }


function step1(link, name, mobile, who) { return call('/host-plan/pub-login', { link_id: link, name: name, mobile: mobile, two_step: 1 }, who || HOSTA); }
function step2(sid, code, who, extra) { return call('/host-plan/pub-login', { start_id: sid, code: code }, who || HOSTA, extra); }
function signAs(obj, prefix) { var b = vhsB64(JSON.stringify(obj)); return vhsSign(ENV, prefix + b).then(function (sg) { return b + '.' + sg; }); }
function hitsOf(rx) { return Object.keys(HITS).filter(function (k) { return rx.test(k); }).reduce(function (n, k) { return n + HITS[k]; }, 0); }
function lastOtp() { return TEXTS.length ? TEXTS[TEXTS.length - 1].body.sms.otp : null; }
function wrongOf(c) { return String((parseInt(c, 10) + 1) % 1000000).padStart(6, '0'); }
function pubRows() { return DB.vp_venue_staff.filter(function (s) { return s.venue_id === V1 && s.role === 'manager'; }); }
function mob(n) { return '0491 57' + String(n).padStart(4, '0').slice(0, 1) + ' ' + String(n).padStart(4, '0').slice(1); }
function tokenJson(t) { try { var b = t.split('.')[0].replace(/-/g, '+').replace(/_/g, '/'); while (b.length % 4) b += '='; return JSON.parse(decodeURIComponent(escape(atob(b)))); } catch (e) { return null; } }

(async function () {
  section('1. Step 1 texts one code and makes nothing');
  world();
  var auths = DB.auth.length, staff = DB.vp_venue_staff.length;
  var r = await step1(LA1, 'Pat at the bar', PUB_MOBILE);
  check('200 with code_sent, a start_id and the words "We texted a code to that mobile. Ask them to type it here."',
    r.status === 200 && r.body.code_sent === true && typeof r.body.start_id === 'string' && /^We texted a code to that mobile\. Ask them to type it here\./.test(r.body.message || ''), r.body);
  check('NO login made and NO row: nothing until the code is typed', DB.auth.length === auths && DB.vp_venue_staff.length === staff && !pubUid(), [DB.auth.length, DB.vp_venue_staff.length]);
  check('ONE text, to that mobile, through the SMS hook under its OWN source (vppub_, never host sign-up\'s vphost_), six digits',
    TEXTS.length === 1 && TEXTS[0].body.user.phone === '+61491570700' && /^vppub_/.test(TEXTS[0].id) && /^\d{6}$/.test(lastOtp()), TEXTS);
  var tj = tokenJson(r.body.start_id);
  check('the start_id holds no code: only its HMAC, bound to this host, link, venue and mobile, ten minutes',
    tj && r.raw.indexOf(lastOtp()) < 0 && JSON.stringify(tj).indexOf(lastOtp()) < 0 && tj.hid === HA && tj.hu === HOSTA && tj.l === LA1 && tj.vid === V1 && tj.m === '+61491570700' && tj.x - Date.now() === 600000, tj);
  var ev = DB.vp_host_events.filter(function (e) { return e.action === 'host_pub_code_sent'; });
  check('audited host_pub_code_sent with the last 3 digits only, never the code or the whole mobile',
    ev.length === 1 && ev[0].detail.to_last3 === '700' && JSON.stringify(ev).indexOf('491570700') < 0 && JSON.stringify(ev).indexOf(lastOtp()) < 0, ev);

  world();
  r = await call('/host-plan/pub-login', { link_id: LA1, name: 'Pat at the bar', mobile: PUB_MOBILE }, HOSTA);
  check('round 2 M1: an OLD page (no two_step): 409 "Refresh this page and try again", nothing counted, texted or made',
    r.status === 409 && r.body.code === 'refresh' && /^Refresh this page and try again\./.test(r.body.error || '') && TEXTS.length === 0 && Object.keys(HITS).length === 0
    && !pubUid() && DB.vp_host_events.length === 0, [r.body, HITS]);

  var tsv = [];
  for (var tv of ['yes', 2, true, '1']) { world(); tsv.push((await call('/host-plan/pub-login', { link_id: LA1, name: 'Pat', mobile: PUB_MOBILE, two_step: tv }, HOSTA)).body.code); }
  check('round 3: two_step must be exactly 1 ("yes", 2, true and "1" are all told to refresh), nothing texted', JSON.stringify(tsv) === '["refresh","refresh","refresh","refresh"]' && TEXTS.length === 0, tsv);

  section('2. Step 2: the login only with the right code');
  world();
  r = await step1(LA1, 'Pat at the bar', PUB_MOBILE);
  var sid = r.body.start_id, good = lastOtp();
  r = await step2(sid, wrongOf(good));
  check('a wrong code: 400 "That code is not right", nothing made', r.status === 400 && /^That code is not right\./.test(r.body.error || '') && !pubUid() && DB.vp_venue_staff.length === staff, r.body);
  r = await step2(sid, good);
  var uid = pubUid(), row = DB.vp_venue_staff.filter(function (s) { return s.auth_user_id === uid; })[0];
  check('the right code: 200, a login on that mobile and ONE manager row at that venue, code_proved in its permissions',
    r.status === 200 && r.body.ok === true && !!uid && row && row.venue_id === V1 && row.role === 'manager' && row.permissions.code_proved === true && row.permissions.players_optin === false && row.permissions.add_hosts === false, [r.body, row]);
  ev = DB.vp_host_events.filter(function (e) { return e.action === 'host_pub_login_added'; });
  check('audited host_pub_login_added with code_proved', ev.length === 1 && ev[0].detail.code_proved === true && ev[0].detail.login === uid, ev);
  r = await step2(sid, good);
  check('the same start and code again: "already has a login", still ONE row', r.status === 409 && r.body.code === 'has_login' && DB.vp_venue_staff.filter(function (s) { return s.auth_user_id === uid; }).length === 1, r.body);

  world(); r = await step1(LA1, 'Pat', PUB_MOBILE); sid = r.body.start_id; good = lastOtp();
  var nonce = tokenJson(sid).n, re0 = await step2(sid, ''), re1 = await step2(sid, '12');
  check('round 2 N4: an empty or short code: 400, and NO try spent', re0.status === 400 && re1.status === 400 && !HITS['hpv:' + nonce], [re0.body, HITS['hpv:' + nonce]]);
  var codes = [];
  for (var i = 0; i < 5; i++) codes.push((await step2(sid, wrongOf(good))).status);
  r = await step2(sid, good);
  check('five wrong tries, then even the right code is gone (410), nothing made', JSON.stringify(codes) === '[400,400,400,400,400]' && r.status === 410 && r.body.gone === true && !pubUid(), [codes, r.body]);

  world(); r = await step1(LA1, 'Pat', PUB_MOBILE); sid = r.body.start_id; good = lastOtp();
  HIT_DOWN = /^hpv:/; r = await step2(sid, good);
  check('the tries counter not answering: refused (410, fails closed), nothing made', r.status === 410 && !pubUid(), r.body);
  HIT_DOWN = null; r = await step2(sid, good);
  check('...and once it answers the same code works (nothing was counted)', r.status === 200 && !!pubUid(), r.body);

  world(); r = await step1(LA1, 'Pat', PUB_MOBILE); sid = r.body.start_id; good = lastOtp();
  var t0 = Date.now(); Date.now = function () { return t0 + 10 * 60000 + 1000; };
  r = await step2(sid, good);
  check('after ten minutes: 410 "That code has run out", nothing made', r.status === 410 && /^That code has run out\./.test(r.body.error || '') && !pubUid(), r.body);

  world(); r = await step1(LA1, 'Pat', PUB_MOBILE); sid = r.body.start_id; good = lastOtp();
  var bodyPart = sid.split('.')[0], j2 = tokenJson(sid); j2.l = LA2; j2.vid = V2;
  var forged = btoa(unescape(encodeURIComponent(JSON.stringify(j2)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') + '.' + sid.split('.')[1];
  var flipped = (bodyPart.slice(0, -1) + (bodyPart.slice(-1) === 'A' ? 'B' : 'A')) + '.' + sid.split('.')[1];
  var rf = await step2(forged, good), rb = await step2(flipped, good);
  check('a start_id with another venue written in, or one changed byte: 410, nothing made', rf.status === 410 && rb.status === 410 && !pubUid(), [rf.body, rb.body]);
  var noK = tokenJson(sid); delete noK.k;
  r = await step2(await signAs(noK, 'pub|'), good);
  check('round 2 S1: a token signed in the pub| domain but with no k: "pub": 410, nothing made', r.status === 410 && !pubUid(), r.body);
  r = await step2(await signAs(tokenJson(sid), ''), good);
  check('round 2 S1: a pub-shaped token (k: "pub") signed WITHOUT the pub| prefix: 410, nothing made', r.status === 410 && !pubUid(), r.body);
  for (i = 0; i < 40; i++) await helpIpLimit(ENV, 'hpubv', '203.0.113.9', 40, 600);
  r = await step2(sid, good, HOSTA, { 'cf-connecting-ip': '203.0.113.9' });
  check('round 2 S1: step 2 from a network past 40 tries in 10 minutes: 429 "try again in 10 minutes", nothing made',
    r.status === 429 && /try again in 10 minutes\.$/.test(r.body.error || '') && !pubUid(), r.body);
  var hs = await vhsMint(ENV, { mobile: '+61491570700', name: 'Pat', business: 'B', email: 'p@example.com', src: 'hosts' });
  r = await step2(hs.token, hs.code);
  check('a HOST SIGN-UP token for that mobile with its own right code: 410 (its own signing domain), nothing made', r.status === 410 && !pubUid(), r.body);
  r = await step2(sid, good, HOSTB);
  check('another host with this host\'s start and code: 410, nothing made', r.status === 410 && !pubUid(), r.body);
  r = await step2(sid, good, MATE);
  check('this host\'s team login with it: refused (owner only), nothing made', r.status === 403 && !pubUid(), r.body);
  r = await step2(sid, good);
  check('...and the host who asked still can', r.status === 200 && !!pubUid(), r.body);

  world(); r = await step1(LA1, 'Pat', PUB_MOBILE); sid = r.body.start_id; good = lastOtp();
  DB.auth.push({ id: U(60), phone: '61491570700' }); DB.vp_host_accounts.push({ id: U(260), auth_user_id: U(60), status: 'pending', plan_on: false });
  r = await step2(sid, good);
  check('the mobile became a host login in the ten minutes: the step 1 check runs again (409 cannot_add), nothing made', r.status === 409 && r.body.code === 'cannot_add' && pubRows().length === 0, r.body);
  world(); r = await step1(LA1, 'Pat', PUB_MOBILE); sid = r.body.start_id; good = lastOtp();
  DB.vp_host_venues[0].status = 'ended';
  r = await step2(sid, good);
  check('the venue came off the plan in the ten minutes: 404, nothing made', r.status === 404 && !pubUid(), r.body);
  world(); r = await step1(LA1, 'Pat', PUB_MOBILE); sid = r.body.start_id; good = lastOtp();
  DB.vp_host_accounts[0].status = 'paused';
  r = await step2(sid, good);
  check('the host plan paused in the ten minutes: refused, nothing made', r.status === 403 && !pubUid(), r.body);

  section('3. The text caps: no texting one mobile, or many, over and over');
  world();
  var st = [];
  for (i = 0; i < 4; i++) st.push((await step1(LA1, 'Pat', PUB_MOBILE)).status);
  r = await step1(LB1, 'Pat', PUB_MOBILE, HOSTB);
  check('one mobile: 3 codes, then 429 "We can\'t send a code just now", even for ANOTHER host; 3 texts in all',
    JSON.stringify(st) === '[200,200,200,429]' && r.status === 429 && /^We can't send a code just now\./.test(r.body.error || '') && TEXTS.length === 3, [st, r.status, TEXTS.length]);
  Object.keys(HITS).forEach(function (k) { if (/^start:m:/.test(k)) delete HITS[k]; });   // an hour on: the shared hourly key is fresh
  r = await step1(LA1, 'Pat', PUB_MOBILE);
  check('an hour later (the hourly key fresh) the DAY cap still refuses that mobile: 429, still 3 texts', r.status === 429 && TEXTS.length === 3, [r.status, TEXTS.length]);
  check('the day cap per mobile is keyed on the mobile\'s HMAC, never the number', Object.keys(HITS).some(function (k) { return /^hpub:m:day:[0-9a-f]{32}$/.test(k); }) && Object.keys(HITS).every(function (k) { return k.indexOf('491570700') < 0; }), Object.keys(HITS));
  world(); st = [];
  for (i = 0; i < 11; i++) st.push((await step1(LA1, 'Pat', mob(800 + i))).status);
  check('one host: 10 codes a day, the 11th refused (429), 10 texts', st.slice(0, 10).every(function (x) { return x === 200; }) && st[10] === 429 && TEXTS.length === 10, st);
  world(); for (i = 0; i < 3; i++) await vpsMobileLimit(ENV, '+61491570700');   // that mobile's sign-up codes this hour, spent elsewhere
  r = await step1(LA1, 'Pat', PUB_MOBILE);
  check('round 2 S1: the shared hourly 3 a mobile (sign-up doors) already spent: 429, no text', r.status === 429 && TEXTS.length === 0, r.body);
  world(); HITS['hpub:all:day'] = 60; r = await step1(LA1, 'Pat', PUB_MOBILE);
  check('round 2 S1: all hosts together past 60 codes today: 429, no text', r.status === 429 && TEXTS.length === 0, r.body);
  world(); st = [];
  for (i = 0; i < 12; i++) st.push((await step1(LA1, 'Pat', PUB_MOBILE)).status);
  check('round 2 S2: a host looping step 1 on one mobile touches the sign-up doors\' shared hourly key at most 3 times (its own caps first)',
    hitsOf(/^start:m:/) === 3 && HITS['hpub:host:day:' + HA] === 12 && st.filter(function (x) { return x === 200; }).length === 3, [hitsOf(/^start:m:/), HITS['hpub:host:day:' + HA], st]);
  world(); HIT_DOWN = /^hpub:/; r = await step1(LA1, 'Pat', PUB_MOBILE);
  check('the cap counter not answering: 429, no text (fails closed)', r.status === 429 && TEXTS.length === 0, r.body);
  world(); delete ENV.SEND_SMS_HOOK_URL; r = await step1(LA1, 'Pat', PUB_MOBILE);
  check('no SMS hook set: 503, no text, nothing made', r.status === 503 && TEXTS.length === 0 && !pubUid(), r.body);
  world(); HOOK_FAIL = true; r = await step1(LA1, 'Pat', PUB_MOBILE);
  check('the hook failing: 502 "We could not send the text", nothing made', r.status === 502 && /^We could not send the text/.test(r.body.error || '') && !pubUid(), r.body);
  world(); DB.auth.push({ id: U(71), phone: '61491570721' }); TEAM_DOWN = U(71);
  r = await step1(LA1, 'Pat', '0491 570 721');
  check('round 3: the team read failing for that mobile\'s login: 503, no text, nothing made (fails closed)', r.status === 503 && TEXTS.length === 0 && Object.keys(HITS).length === 0 && pubRows().length === 0, r.body);
  world(); r = await step1(LA1, 'Pat', '0491 570 001');
  check('a mobile step 1 refuses (the host\'s own): no text at all', r.status === 409 && TEXTS.length === 0, r.body);

  section('4. A pub login made before the code: no tick until the host adds it again');
  var OLD = U(70);
  function oldWorld() {
    world();
    DB.auth.push({ id: OLD, phone: '61491570720' });
    DB.vp_venue_staff.push({ id: 'old1', venue_id: V1, auth_user_id: OLD, role: 'manager', display_name: 'Old Pat', permissions: { advertising: true, draws_raffles: true, players_optin: false, add_hosts: false } });
  }
  function ticked() { return DB.vp_venues.filter(function (v) { return v.id === V1; })[0].compliance_accepted_at; }
  oldWorld();
  r = await call('/account/compliance-accept', { venue_id: V1, accepted: true, by: 'Old Pat' }, OLD);
  check('it cannot tick section 6: 403 pub_code_first with plain words, nothing written',
    r.status === 403 && r.body.code === 'pub_code_first' && /^Your login needs one text code first\. Ask your host to add you again/.test(r.body.error || '') && !ticked(), r.body);
  STAFF_PERM_DOWN = true; r = await call('/account/compliance-accept', { venue_id: V1, accepted: true, by: 'Old Pat' }, OLD);
  check('the proof read failing: 503, nothing written (never let through)', r.status === 503 && !ticked(), r.body);
  STAFF_PERM_DOWN = false;
  r = await call('/host-plan/me', {}, HOSTA);
  var c1o = (r.body.venues || []).filter(function (v) { return v.link_id === LA1; })[0];
  check('round 2 S4: the host page names it "Old Pat (needs a text code: add them again)"', c1o && JSON.stringify(c1o.pub_logins) === '["Old Pat (needs a text code: add them again)"]', c1o && c1o.pub_logins);
  r = await step1(LA1, 'Someone else', '0491 570 720');
  STAFF_PATCH_EMPTY = true;
  var rpe = await step2(r.body.start_id, lastOtp());
  check('round 2 S1: the mark saving no row (it changed in the meantime): 503, never "Done", not audited as proved',
    rpe.status === 503 && !rpe.body.ok && DB.vp_host_events.filter(function (e) { return e.action === 'host_pub_login_proved'; }).length === 0, rpe.body);
  STAFF_PATCH_EMPTY = false;
  r = await step1(LA1, 'Someone else', '0491 570 720');
  HQ_FULL_ON_PATCH = true;
  var rhq = await step2(r.body.start_id, lastOtp()), oldRow = DB.vp_venue_staff.filter(function (s) { return s.id === 'old1'; })[0];
  check('round 3: HQ made it a full manager in that moment: the mark leaves it full (permissions still null), 503, never "Done"',
    rhq.status === 503 && oldRow.permissions === null, [rhq.body, oldRow]);
  oldRow.permissions = { advertising: true, draws_raffles: true, players_optin: false, add_hosts: false };
  r = await step1(LA1, 'Someone else', '0491 570 720');
  check('the host adds that mobile again: a code goes (not "already has a login")', r.status === 200 && r.body.code_sent === true && TEXTS.length === 3, r.body);
  r = await step2(r.body.start_id, lastOtp());
  var olds = DB.vp_venue_staff.filter(function (s) { return s.auth_user_id === OLD; });
  check('the code: the SAME row marked code_proved, its name and rights unchanged, no new row or login',
    r.status === 200 && olds.length === 1 && olds[0].id === 'old1' && olds[0].display_name === 'Old Pat' && olds[0].permissions.code_proved === true && olds[0].permissions.players_optin === false && DB.auth.filter(function (a) { return a.phone === '61491570720'; }).length === 1, [r.body, olds]);
  check('audited host_pub_login_proved', DB.vp_host_events.filter(function (e) { return e.action === 'host_pub_login_proved' && e.detail.login === OLD; }).length === 1, DB.vp_host_events);
  r = await call('/account/compliance-accept', { venue_id: V1, accepted: true, by: 'Old Pat' }, OLD);
  check('...and now it ticks: 200, the record on the venue', r.status === 200 && !!ticked(), r.body);
  r = await call('/host-plan/me', {}, HOSTA);
  c1o = (r.body.venues || []).filter(function (v) { return v.link_id === LA1; })[0];
  check('...and the host page names it plainly ("Old Pat")', c1o && JSON.stringify(c1o.pub_logins) === '["Old Pat"]', c1o && c1o.pub_logins);
  r = await step1(LA1, 'Old Pat', '0491 570 720');
  check('a proved pub login added again: "already has a login", no new text', r.status === 409 && r.body.code === 'has_login' && TEXTS.length === 3, r.body);
  world(); DB.auth.push({ id: OLD, phone: '61491570720' });
  DB.vp_venue_staff.push({ id: 'full1', venue_id: V1, auth_user_id: OLD, role: 'manager', display_name: 'HQ made', permissions: null });
  r = await call('/account/compliance-accept', { venue_id: V1, accepted: true, by: 'Full' }, OLD);
  check('a full manager there (no permissions object, HQ made it): ticks as before', r.status === 200 && !!ticked(), r.body);
  r = await step1(LA1, 'X', '0491 570 720');
  check('...and the host cannot "prove" it into anything: "already has a login", no text', r.status === 409 && r.body.code === 'has_login' && TEXTS.length === 0, r.body);

  section('5. The host page and the words');
  check('ONE call site for /host-plan/pub-login (the two steps share pubAsk)', (PAGE.match(/api\("\/host-plan\/pub-login"/g) || []).length === 1 && /return api\("\/host-plan\/pub-login", body\)/.test(PAGE));
  check('round 2 M1: the page\'s step 1 says two_step: 1', /pubAsk\(\{ link_id: v\.link_id, name: nm\.value, mobile: mob\.value, two_step: 1 \}, go\)/.test(PAGE));
  check('the code row is hidden until the text went, then the second step sends start_id and the code',
    /cr\.hidden = true;/.test(PAGE) && /if \(j\.code_sent && j\.start_id\)\{ st = j\.start_id; cd\.value = ""; cr\.hidden = false;/.test(PAGE) && /pubAsk\(\{ start_id: st, code: cd\.value \}, fin\)/.test(PAGE) && /\[hidden\]\{display:none!important\}/.test(PAGE));
  check('a code that has run out hides the code row again', /if \(j && j\.gone\)\{ st = null; cr\.hidden = true; \}/.test(PAGE));
  check('the code box asks for a one-time code, numeric, six long', /cd\.maxLength = 6; cd\.inputMode = "numeric"; cd\.autocomplete = "one-time-code";/.test(PAGE));
  var words = /const VPH_PUB_WORDS = \{([\s\S]*?)\n\};/.exec(SRC);
  check('the words: no em or en dash, no "section 6", venueplay lowercase', !!words && !/[–—]/.test(words[1]) && !/section 6/i.test(words[1]) && !/VenuePlay|Venueplay/.test(words[1]), words && words[1]);

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
