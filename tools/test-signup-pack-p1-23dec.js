/* THE SIGNUP PACK, PIECE 1: THE QUEUE (Dean, 23 Dec 2026, builds INBOX 1329 / 1340, Jobs row 878; design
   ~/venue-enrich/builds/signup-pack-design-23dec.md, path B). Migration 273 (vp_signup_pack_queue). When the self sign-up
   (/start/verify, or HQ's Approve of a held start) makes a NEW venue and VPA_SIGNUP_PACK is exactly '1' (default OFF), ONE
   row is queued for it; an enqueue failure never blocks or changes the sign-up. The Mac's autopilot drains it through
   key-protected routes: GET /autopilot/signup-pack/next (claims the oldest queued row atomically), POST
   /autopilot/signup-pack/done (made with the pack refs, or held with a reason), POST /autopilot/signup-pack/gave-up; the
   hourly sweep gives up silently on a row queued or claimed for over 24 hours. A removed (archived or deleted) venue is
   skipped. Harness: tools/test-signup-second-venue-21dec.js lines 10-189, word for word.
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-signup-pack-p1-23dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function section(t) { print(''); print(t); }
var __rnd = 7;
URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
Response.redirect = function (u, s) { return { redirect: u, status: s }; };
load('tools/rig-billing-worker.js');
load('tools/sms-parts-lib.js');
TPL['welcome-host.html'] = readFile('venueplay/emails/welcome-host.html');
var MM = [], MM_FAIL = false, MM_BLOCK = false, AUDIT_READ_DOWN = false, AUDIT_WRITE_DOWN = false;
var LOGS = [];
console.log = function () { LOGS.push([].slice.call(arguments).join(' ')); };
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(String(s))); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
function fnv(bytes, seed) { var out = new Uint8Array(32), h = (2166136261 ^ seed) >>> 0; for (var r = 0; r < 32; r++) { for (var i = 0; i < bytes.length; i++) { h ^= bytes[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return out; }
crypto = { subtle: {
  digest: function (alg, b) { return Promise.resolve(fnv(new Uint8Array(b), 1).buffer); },
  importKey: function (fmt, raw) { return Promise.resolve({ k: fnv(new Uint8Array(raw), 2)[0] }); },
  sign: function (alg, key, data) { return Promise.resolve(fnv(new Uint8Array(data), 3 + key.k).buffer); } },
  getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; } };
if (typeof btoa === 'undefined') { btoa = function (s) { var B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', o = ''; for (var i = 0; i < s.length; i += 3) { var a = s.charCodeAt(i), b = s.charCodeAt(i + 1), c = s.charCodeAt(i + 2); var n = (a << 16) | ((b || 0) << 8) | (c || 0); o += B[(n >> 18) & 63] + B[(n >> 12) & 63] + (isNaN(b) ? '=' : B[(n >> 6) & 63]) + (isNaN(c) ? '=' : B[n & 63]); } return o; }; }
if (typeof atob === 'undefined') { atob = function (s) { var B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', o = '', bits = 0, n = 0; s = String(s).replace(/=+$/, ''); for (var i = 0; i < s.length; i++) { n = (n << 6) | B.indexOf(s[i]); bits += 6; if (bits >= 8) { bits -= 8; o += String.fromCharCode((n >> bits) & 255); } } return o; }; }

/* What left the Worker besides the database: texts (the SMS hook), Auth, Stripe and Resend (the rig records those two), the RPC. */
var HIT_DOWN = null, LIVE_READ_DOWN = false;   // a key pattern the durable counter will not answer for (a database blip)
var TS_MODE = null, TS_CALLS = 0, TS_SIGNAL = null, LOOKS = [], WINDOWS = {};
var TEXTS = [], AUTH = [], HITS = {}, AUTH_FAIL = 0, MISSING235 = false, HOST_WRITE_FAIL = false, HOST_POSTS = 0;
var rigFetch = globalThis.fetch;
function RS(st, b) { return Promise.resolve({ ok: st < 300, status: st, json: function () { return Promise.resolve(b); }, text: function () { return Promise.resolve(JSON.stringify(b)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  if (u.indexOf('api.mobilemessage.com.au/v1/messages') !== -1) {
    var mm = JSON.parse(opts.body).messages[0]; if (!MM_FAIL) MM.push(mm);
    return RS(MM_FAIL ? 500 : 200, MM_FAIL ? {} : { results: [{ status: MM_BLOCK ? 'blocked' : 'success', message_id: 'mm_' + MM.length }] });
  }
  if (LIVE_READ_DOWN && method === 'GET' && u.indexOf('/rest/v1/vp_help_limits?') !== -1) return RS(503, {});
  if (AUDIT_READ_DOWN && method === 'GET' && u.indexOf('/rest/v1/vp_admin_audit?') !== -1 && u.indexOf('host_signup_ready_sent') !== -1) return RS(503, {});
  if (AUDIT_WRITE_DOWN && method === 'POST' && /\/rest\/v1\/vp_admin_audit$/.test(u) && /host_signup_ready_sent/.test(opts.body)) return RS(503, {});
  if (u.indexOf('sms-hook.example') !== -1) { TEXTS.push({ body: JSON.parse(opts.body), id: (opts.headers || {})['webhook-id'] }); return RS(200, {}); }
  if (u.indexOf('/rest/v1/rpc/vp_help_hit') !== -1 && HIT_DOWN && HIT_DOWN.test(JSON.parse(opts.body).p_key)) return RS(503, {});
  if (u.indexOf('/rest/v1/rpc/vp_help_hit') !== -1 && JSON.parse(opts.body).p_limit <= 0) { var hr0 = JSON.parse(opts.body);   // migration 108: a limit of 0 or less only LOOKS (counts nothing)
    LOOKS.push(hr0.p_key); return RS(200, (HITS[hr0.p_key] || 0) < Math.abs(hr0.p_limit)); }
  if (u.indexOf('/rest/v1/rpc/vp_help_hit') !== -1) { var hb = JSON.parse(opts.body); HITS[hb.p_key] = (HITS[hb.p_key] || 0) + 1; WINDOWS[hb.p_key] = hb.p_window_secs;
    if (HITS[hb.p_key] === 1 && DB.vp_help_limits) DB.vp_help_limits.push({ key: hb.p_key, window_start: '2026-11-30T00:00:00Z', hits: 1 }); return RS(200, HITS[hb.p_key] <= hb.p_limit); }
  if (u.indexOf('challenges.cloudflare.com') !== -1) {
    TS_CALLS++; TS_SIGNAL = opts && opts.signal;
    if (TS_MODE === 'http') return RS(500, {});
    if (TS_MODE === 'throw') return Promise.reject(new Error('network'));
    if (TS_MODE === 'junk') return RS(200, { nothing: 'here' });
    // 'hang': Cloudflare never answers. With a timeout signal the call ends as a TimeoutError; WITHOUT one it would hang the
    // request for ever, so the rig ends it at once as if it had (and the checks below see no signal was asked for).
    if (TS_MODE === 'hang') return Promise.reject({ name: (opts && opts.signal && opts.signal.waitMs) ? 'TimeoutError' : 'NoTimeoutAskedFor' });
    return RS(200, { success: JSON.parse(opts.body).response === 'human' });
  }
  /* migration 235: vp_host_accounts. MISSING235 = not run (PostgREST 404); HOST_WRITE_FAIL = the insert refused; the UNIQUE
     auth_user_id is modelled (a second insert for one login is a 409, as Postgres answers it). */
  if (/\/rest\/v1\/vp_host_(accounts|events)/.test(u)) {
    if (MISSING235) return RS(404, { code: 'PGRST205', message: 'Could not find the table' });
    if (method === 'POST' && /vp_host_accounts/.test(u)) {
      HOST_POSTS++;
      if (HOST_WRITE_FAIL) return RS(500, { message: 'boom' });
      var hb2 = JSON.parse(opts.body);
      if (DB.vp_host_accounts.some(function (r) { return r.auth_user_id === hb2.auth_user_id; })) return RS(409, { code: '23505', message: 'duplicate key' });
    }
  }
  if (u.indexOf('/auth/v1/admin/users') !== -1) {
    if (AUTH_FAIL > 0 && method === 'GET') { AUTH_FAIL--; return RS(503, {}); }
    if (method === 'POST') { var b = JSON.parse(opts.body); var nu = { id: 'a0000000-0000-4000-8000-' + ('000000000000' + (AUTH.length + 1)).slice(-12), email: b.email || '', phone: b.phone ? String(b.phone).replace('+', '') : '', body: b }; AUTH.push(nu); return RS(200, nu); }
    var pg = /[?&]page=(\d+)/.exec(u), pp = /[?&]per_page=(\d+)/.exec(u), per = pp ? +pp[1] : 50, from = ((pg ? +pg[1] : 1) - 1) * per;
    return RS(200, { users: AUTH.slice(from, from + per) });
  }
  if (/stripe\.com/.test(u)) STRIPE_HIT++;
  return rigFetch(url, opts);
};
var STRIPE_HIT = 0, IP = 0;
function NET() { return { 'cf-connecting-ip': '10.1.0.' + (++IP) }; }
function world(on) {
  HIT_DOWN = null; LIVE_READ_DOWN = false; TS_MODE = null; TS_CALLS = 0; TS_SIGNAL = null; LOOKS = []; WINDOWS = {}; ENV.TURNSTILE_SECRET = 'ts'; ENV.TURNSTILE_SITEKEY = 'site'; delete ENV.HELP_LIMIT_SALT; DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; TEXTS = []; AUTH = []; HITS = {}; AUTH_FAIL = 0; LOGS = []; STRIPE_HIT = 0; MISSING235 = false; HOST_WRITE_FAIL = false; HOST_POSTS = 0;
  ['vp_host_accounts', 'vp_host_events', 'vp_admin_audit', 'vp_help_tickets', 'vp_venues', 'vp_venue_staff', 'venueplay_founding', 'vp_players', 'vp_prospects', 'vp_signup_starts', 'vp_help_limits'].forEach(function (t) { DB[t] = []; });
  ENV.SEND_SMS_HOOK_URL = 'https://sms-hook.example/'; ENV.SEND_SMS_HOOK_SECRET = 'dGVzdC1zZWNyZXQtb25seQ==';
  if (on === false) delete ENV.HOST_SIGNUP; else ENV.HOST_SIGNUP = on || 'on';
  ENV.VPH_HOST_PLAN = '1';   // the host plan on (vhsOn needs it, queue/host-stack-tiny); section 1b takes it away
  delete ENV.HOST_SIGNUP_CARD;
  ENV.MOBILEMESSAGE_USERNAME = 'mm-user'; ENV.MOBILEMESSAGE_PASSWORD = 'mm-pass'; delete ENV.CLICKSEND_USERNAME;
  MM = []; MM_FAIL = false; MM_BLOCK = false; AUDIT_READ_DOWN = false; AUDIT_WRITE_DOWN = false;
}
function req(path, body, headers) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = body === undefined ? '' : JSON.stringify(body);
  return { method: 'POST', url: 'https://venueplay-api.example' + path, headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
async function call(path, body, headers) {
  var res = await _d.fetch(req(path, body, headers || NET()), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {} };
}
function four(o) { return Object.assign({ name: 'Sam Host', mobile: '0412 345 678', business: 'Rock Trivia', email: 'Sam@RockTrivia.example', turnstile: 'human' }, o || {}); }
function lastCode() { return TEXTS.length ? TEXTS[TEXTS.length - 1].body.sms.otp : null; }
function hosts() { return DB.vp_host_accounts; }
function audit(a) { return DB.vp_admin_audit.filter(function (r) { return r.action === a; }); }


var HOOK_SENT = 0, HOOK_DAY_CAP = null;   // a fake SMS hook that refuses past a cap, as SMS_CAPS=on does for source start
var prevFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  if (u.indexOf('challenges.cloudflare.com') !== -1) {
    var tok = JSON.parse(opts.body).response;
    if (tok === 'dup') return RS(200, { success: false, 'error-codes': ['timeout-or-duplicate'] });
  }
  if (u.indexOf('sms-hook.example') !== -1) {
    var id = (opts.headers || {})['webhook-id'] || '';
    if (HOOK_DAY_CAP != null && /^vpstart_/.test(id) && HOOK_SENT >= HOOK_DAY_CAP) return RS(429, { error: { http_code: 429, message: 'Too many codes' } });
    HOOK_SENT++;
  }
  /* PostgREST's conditional PATCH with return=representation (signup-core models it the same way). */
  if (method === 'PATCH' && /\/rest\/v1\/vp_signup_starts\?/.test(u) && /return=representation/.test(JSON.stringify((opts && opts.headers) || {}))) {
    var qs = u.split('?')[1].split('&'), want = {}; qs.forEach(function (p) { var i = p.indexOf('='); var k = p.slice(0, i), v = decodeURIComponent(p.slice(i + 1)); if (/^eq\./.test(v)) want[k] = v.slice(3); });
    var ch = JSON.parse(opts.body), hit2 = (DB.vp_signup_starts || []).filter(function (r) { for (var k in want) if (String(r[k]) !== want[k]) return false; return true; });
    hit2.forEach(function (r) { for (var k in ch) r[k] = ch[k]; });
    return RS(200, hit2.map(function (r) { return { id: r.id }; }));
  }
  /* Supabase Auth refuses a second login on one phone or one email (422), as the live project does. */
  if (u.indexOf('/auth/v1/admin/users') !== -1 && method === 'POST') {
    var b = JSON.parse(opts.body), ph = b.phone ? String(b.phone).replace('+', '') : '', em = String(b.email || '').toLowerCase();
    if ((ph && AUTH.some(function (x) { return x.phone === ph; })) || (em && AUTH.some(function (x) { return String(x.email).toLowerCase() === em; })))
      return RS(422, { msg: 'A user with this ' + (ph ? 'phone number' : 'email') + ' has already been registered', error_code: 'phone_exists' });
  }
  if (method === 'POST' && /\/rest\/v1\/vp_venues$/.test(u)) { var vb = JSON.parse(opts.body); if (vb && !vb.join_code) { vb.join_code = 'TV' + (++JC); opts = Object.assign({}, opts, { body: JSON.stringify(vb) }); } }
  return prevFetch(url, opts);
};
var JC = 0;
function world2() {
  world();
  ['vp_venue_settings', 'vp_screens', 'vp_licensed_venues', 'vp_signin_links', 'vp_prospect_welcomes', 'vp_sessions', 'vp_venue_screen', 'vp_help_ticket_notes'].forEach(function (t) { DB[t] = []; });
  HOOK_SENT = 0; HOOK_DAY_CAP = null;
}
function VENUE(o) { return Object.assign({ venue: 'Royal Hotel', postcode: '4000', kind: 'pub', name: 'Pat Owner', mobile: '0412 000 111', email: 'pat@royal.example', turnstile: 'human' }, o || {}); }
function rmob(i) { return '04' + String(30000000 + i * 7).slice(-8); }
function at(ip) { return { 'cf-connecting-ip': ip }; }
function startCodeFor(id) { for (var i = TEXTS.length - 1; i >= 0; i--) if (TEXTS[i].body.user.phone && TEXTS[i].id && /^vpstart_/.test(TEXTS[i].id)) return TEXTS[i].body.sms.otp; return null; }

var WSRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
function K(n) { var m = new RegExp('\\nconst ' + n + ' = (\\d+);').exec(WSRC); return m ? +m[1] : NaN; }
function hookIds(re) { return TEXTS.filter(function (t) { return re.test(t.id || ''); }).length; }
/* A new hour in the fake counter (it keeps no windows): the hourly keys named are forgotten, the day keys are kept. */
function newHour(prefixes) { Object.keys(HITS).forEach(function (k) { if (prefixes.some(function (p) { return k.indexOf(p) === 0; })) delete HITS[k]; }); }

function co(o) { return Object.assign({ email: 'both@royal.example', name: 'Pat', mobile: '0412 777 002', compliance_accepted: true, turnstile: 'human', venues: [{ name: 'Royal Hotel', seats: 30, postcode: '4000' }] }, o || {}); }
function setup() { world2(); ENV.STRIPE_PRICE_MONTHLY = 'p_m'; ENV.STRIPE_PRICE_STANDARD_MONTHLY = 'p_sm'; ENV.STRIPE_PRICE_ANNUAL = 'p_a'; ENV.STRIPE_PRICE_STANDARD_ANNUAL = 'p_sa'; ENV.STRIPE_SECRET_KEY = 'sk_test'; }
async function freePlay(o, ip) {
  var s = await call('/start/begin', VENUE(o), at(ip));
  return await call('/start/verify', { start_id: s.body.start_id, code: lastCode(), kind: 'pub' }, at(ip + '9'));
}

/* One person already with us: a login (their mobile and email), one account, one venue they own, its prospect row. */
var SEQ = 0;
function sv2id(n) { return '72000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
function person(o) {
  o = o || {}; var n = ++SEQ * 10;
  var login = { id: sv2id(n), email: o.email || ('p' + n + '@first.example'), phone: o.phone || ('614120' + ('00000' + n).slice(-5)) };
  if (o.login !== false) AUTH.push(login);
  var f = { id: sv2id(n + 1), venue_name: o.venue || ('First Inn ' + n), contact_email: login.email, mobile: o.mobileTyped || ('0' + login.phone.slice(2)),
    status: o.status || 'active', created_at: o.created || '2026-12-01T00:00:00.000Z', stripe_subscription_id: o.sub || null, bill_by_invoice: false };
  DB.venueplay_founding.push(f);
  var v = { id: sv2id(n + 2), name: f.venue_name, postcode: '4000', founding_id: f.id, status: o.venueStatus || 'active', slug: 'first-' + n, join_code: 'TVF' + n };
  DB.vp_venues.push(v);
  if (o.login !== false) DB.vp_venue_staff.push({ venue_id: v.id, auth_user_id: login.id, role: 'owner' });
  if (o.prospect !== false) DB.vp_prospects.push({ venue_id: v.id, founding_id: f.id, paused_at: o.paused || null,
    free_month_ends_at: o.monthEnds || new Date(Date.now() + 20 * 86400000).toISOString() });
  return { login: login, f: f, v: v, mobile: '0' + login.phone.slice(2, 5) + ' ' + login.phone.slice(5, 8) + ' ' + login.phone.slice(8) };
}
function tks() { return DB.vp_help_tickets || []; }
function tTitle(t) { return t.title || t.subject || ''; }
function nVen() { return DB.vp_venues.length; }
function nAcc() { return DB.venueplay_founding.length; }
function startRow(v) { return DB.vp_signup_starts.filter(function (r) { return r.venue_name === v; })[0] || {}; }

/* ---------------------------------------------------------------------------------------------------------------------
   THE SIGNUP PACK QUEUE (migration 273, vp_signup_pack_queue). PostgREST as the live project answers it: the unique venue_id
   (a second insert for one venue is a 409 with code 23505), a conditional PATCH with return=representation hands back the
   rows it changed (none when the filter no longer matches: that is the atomic claim). PACK_POST = 'down' | 'throw' makes
   the enqueue's insert fail; RACE = n holds every queue read until n reads have arrived (two Macs reading at once). */
var SENT_BODIES = [], HANG_SIGNAL = null;
/* jsc has no AbortSignal: a stand-in that says how long the caller asked to wait (the hanging stub reads it). */
if (typeof AbortSignal === 'undefined') AbortSignal = { timeout: function (ms) { return { waitMs: ms }; } };
var PACK_POST = null, PACK_CALLS = 0, RACE = 0, RACE_WAIT = [], RACE_SEEN = 0;
var prev2 = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  var mq = /\/rest\/v1\/vp_signup_pack_queue(?:\?(.*))?$/.exec(u);
  if (mq) {
    PACK_CALLS++;
    if (!DB.vp_signup_pack_queue) DB.vp_signup_pack_queue = [];
    var q = parseQ(mq[1] || ''), T = DB.vp_signup_pack_queue;
    if (method === 'POST') {
      SENT_BODIES.push(String(opts.body || ''));
      if (PACK_POST === 'hang') { HANG_SIGNAL = opts.signal || null;
        return Promise.reject({ name: (opts.signal && opts.signal.waitMs) ? 'TimeoutError' : 'NoTimeoutAskedFor' }); }
      if (PACK_POST === 'throw') return Promise.reject(new Error('network down'));
      if (PACK_POST === 'down') return RS(503, { message: 'upstream' });
      var o = JSON.parse(opts.body);
      if (T.some(function (r) { return r.venue_id === o.venue_id; })) return RS(409, { code: '23505', message: 'duplicate key value violates unique constraint "vp_signup_pack_queue_venue_once"' });
      var row = Object.assign({ id: newId(), created_at: new Date().toISOString(), state: 'queued', claimed_at: null, attempts: 0, website_url: null,
        facebook_url: null, logo_url: null, address: null, source: 'self_signup', last_error: null, pack: null, made_at: null }, o);
      T.push(row); return RS(201, []);
    }
    if (method === 'PATCH') {
      var ch = JSON.parse(opts.body), hit = T.filter(function (r) { return match(r, q); });
      hit.forEach(function (r) { for (var k in ch) r[k] = ch[k]; });
      return RS(200, hit.map(function (r) { return Object.assign({}, r); }));
    }
    if (method === 'GET' && RACE > 0) {
      RACE_SEEN++;
      var p = new Promise(function (res) { RACE_WAIT.push(res); });
      if (RACE_SEEN >= RACE) { RACE = 0; RACE_WAIT.forEach(function (f) { f(); }); RACE_WAIT = []; }
      return p.then(function () { return prev2(url, opts); });
    }
  }
  return prev2(url, opts);
};
vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };
var KEY = 'k-' + 'abcdefghijklmnopqrstuvwxyz0123456789';
var ADMIN = '61000000-0000-4000-8000-000000009001';
function packWorld(on) {
  world2();
  DB.vp_signup_pack_queue = []; DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Accounts', role: 'accounts' }];
  PACK_POST = null; SENT_BODIES = []; HANG_SIGNAL = null; PACK_CALLS = 0; RACE = 0; RACE_WAIT = []; RACE_SEEN = 0;
  ENV.PROSPECT_AUTOPILOT_KEY = KEY;
  if (on === undefined || on === true) ENV.VPA_SIGNUP_PACK = '1'; else if (on === false) delete ENV.VPA_SIGNUP_PACK; else ENV.VPA_SIGNUP_PACK = on;
}
function Q() { return DB.vp_signup_pack_queue || []; }
function qFor(vid) { return Q().filter(function (r) { return r.venue_id === vid; }); }
function venueNamed(n) { return DB.vp_venues.filter(function (x) { return x.name === n; })[0] || {}; }
function req2(path, body, headers, method) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = body === undefined ? '' : JSON.stringify(body);
  return { method: method || 'POST', url: 'https://venueplay-api.example' + path, headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
async function api(path, body, headers, method) {
  var res = await _d.fetch(req2(path, body, Object.assign(NET(), headers || {}), method), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {} };
}
var MAC = function () { return { 'X-Autopilot-Key': KEY }; };
function nextPack() { return api('/autopilot/signup-pack/next', undefined, MAC(), 'GET'); }
/* A venue of our own and its queue row, written straight into the fake database. */
var PN = 0;
function pid(n) { return '73000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
function seed(o) {
  o = o || {}; var n = ++PN;
  var v = { id: o.id || pid(n), name: o.name || ('Pack Inn ' + n), postcode: o.postcode || '4000', au_state: o.state || 'QLD', status: o.status || 'active', slug: 'pack-' + n, join_code: 'TVP' + n };
  if (o.venue !== false) DB.vp_venues.push(v);
  var r = { id: pid(5000 + n), venue_id: v.id, created_at: o.created || new Date(Date.now() - (o.ageMin || 10) * 60000).toISOString(), state: o.qstate || 'queued',
    claimed_at: o.claimedAt || null, attempts: o.attempts || 0, website_url: o.website || null, facebook_url: o.facebook || null, logo_url: null, address: null,
    source: 'self_signup', last_error: null, pack: null, made_at: null };
  DB.vp_signup_pack_queue.push(r);
  if (o.lead !== undefined) DB.vp_signup_starts.push({ id: pid(8000 + n), venue_name: v.name, venue_id: v.id, outcome: 'made', lead_id: o.lead, created_at: r.created_at });
  return { v: v, r: r };
}
function ago(min) { return new Date(Date.now() - min * 60000).toISOString(); }
function ref(vid, f) { return 'venue-ads/' + vid + '/' + (f || 'pack-1.png'); }

async function suite() {
  section('1. SWITCH OFF (the default): a new venue is made as today and NOTHING is queued, the table is never touched');
  var offs = [false, '0', 'on', 'true', ' 1', '1 ', 'yes'];
  for (var i = 0; i < offs.length; i++) {
    packWorld(offs[i]);
    var r1 = await freePlay({ venue: 'Off Arms ' + i, mobile: rmob(100 + i), email: 'off' + i + '@x.example' }, '10.73.1.' + (i + 1));
    check('VPA_SIGNUP_PACK ' + JSON.stringify(offs[i]) + ': the venue is made, no queue row, no call to the queue table', r1.body.outcome === 'made' && Q().length === 0 && PACK_CALLS === 0, [r1.body.outcome, Q().length, PACK_CALLS]);
  }
  packWorld(false);
  var off2 = await nextPack();
  check('switch off: GET /autopilot/signup-pack/next hands out nothing and reads nothing', off2.status === 200 && off2.body.ok === true && off2.body.item === null && PACK_CALLS === 0, [off2, PACK_CALLS]);
  packWorld(false); seed({ ageMin: 60 * 25 });
  await _d.scheduled({}, ENV, { waitUntil: function () {} });
  check('switch off: the hourly sweep leaves the queue alone', Q()[0].state === 'queued' && PACK_CALLS === 0, [Q()[0].state, PACK_CALLS]);

  section('2. SWITCH ON: ONE row per new venue, made by /start/verify, with no personal data');
  packWorld();
  var r2 = await freePlay({ venue: 'The Pack Hotel', postcode: '4217', mobile: '0412 730 001', email: 'kim@pack.example' }, '10.73.2.1');
  var v2 = venueNamed('The Pack Hotel');
  check('the venue is made exactly as with the switch off', r2.status === 200 && r2.body.outcome === 'made' && !!v2.id, r2.body);
  var q2 = qFor(v2.id);
  check('one queue row for it, state queued, attempts 0, never claimed', q2.length === 1 && q2[0].state === 'queued' && q2[0].attempts === 0 && !q2[0].claimed_at, q2);
  check('its source is self_signup', q2.length === 1 && q2[0].source === 'self_signup', q2);
  var keys2 = q2.length ? Object.keys(q2[0]) : [];
  var allowed = ['id', 'venue_id', 'created_at', 'state', 'claimed_at', 'attempts', 'website_url', 'facebook_url', 'logo_url', 'address', 'source', 'last_error', 'pack', 'made_at'];
  check('the row holds only the queue\'s own columns', keys2.length > 0 && keys2.every(function (k) { return allowed.indexOf(k) !== -1; }), keys2);
  var js2 = JSON.stringify(q2);
  check('no contact name, mobile or email in it', q2.length === 1 && !/kim@pack|0412|412730001|61412730001|Pat|Owner/.test(js2), js2);
  check('the answer on screen says nothing of the queue', !/signup_pack|queue/i.test(JSON.stringify(r2.body)), r2.body);
  var r2b = await freePlay({ venue: 'The Second Pack', postcode: '4217', mobile: '0412 730 002', email: 'lee@pack.example' }, '10.73.2.2');
  var v2b = venueNamed('The Second Pack');
  check('a second new venue gets its own row (one each)', r2b.body.outcome === 'made' && qFor(v2b.id).length === 1 && Q().length === 2, Q().length);
  packWorld();
  var b2 = await call('/start/begin', VENUE({ venue: 'Tap Twice', mobile: '0412 730 003', email: 'tap@x.example' }), at('10.73.2.3'));
  var c2 = lastCode();
  var both2 = [await call('/start/verify', { start_id: b2.body.start_id, code: c2, kind: 'pub' }, at('10.73.2.4')), await call('/start/verify', { start_id: b2.body.start_id, code: c2, kind: 'pub' }, at('10.73.2.5'))];
  check('a double tap: one venue, ONE queue row', DB.vp_venues.filter(function (x) { return x.name === 'Tap Twice'; }).length === 1 && Q().length === 1, [both2.map(function (x) { return x.body.outcome; }), Q().length]);
  packWorld();
  var dup = await vpaSignupPackEnqueue(ENV, pid(9999), 'self_signup', {});
  var dup2 = await vpaSignupPackEnqueue(ENV, pid(9999), 'self_signup', {});
  check('the same venue queued twice keeps ONE row (unique venue_id; the second is refused quietly, never thrown)', dup === true && dup2 === false && Q().length === 1, [dup, dup2, Q().length]);
  var w2 = await vpaSignupPackEnqueue(ENV, pid(9998), 'self_signup', { website: 'https://thepub.example/' });
  var w2b = await vpaSignupPackEnqueue(ENV, pid(9997), 'self_signup', { website: 'http://169.254.169.254/latest/' });
  check('review S2: nothing typed is ever queued as the website (the start form\'s website is its honeypot; the Mac finds the site from OUR lead record)', w2 && w2b && qFor(pid(9998))[0].website_url == null && qFor(pid(9997))[0].website_url == null && !/website_url/.test(JSON.stringify(SENT_BODIES)), [qFor(pid(9998))[0], qFor(pid(9997))[0]]);
  check('review S2: the typed-link helper is gone (nothing left to let a metadata or private address through)', typeof vpaSignupPackLink === 'undefined', typeof vpaSignupPackLink);

  section('3. A HELD SIGN-UP IS NOT QUEUED; HQ\'s Approve of it is, once');
  packWorld();
  var p3 = person({ venue: 'Held First' });
  var r3 = await freePlay({ venue: 'Held Second', mobile: '0412 730 100', email: p3.login.email }, '10.73.3.1');
  check('the sign-up is held (same email, new mobile) and nothing is queued', r3.body.outcome === 'held' && Q().length === 0, [r3.body.outcome, Q().length]);
  var st3 = startRow('Held Second');
  var ap3 = await api('/admin/signup-start/decide', { start_id: st3.id, decision: 'approve' }, { Authorization: 'Bearer ' + ADMIN });
  var v3 = venueNamed('Held Second');
  check('HQ approves it: the venue is made', ap3.status === 200 && ap3.body.outcome === 'approved' && !!v3.id, ap3.body);
  check('...and ONE row is queued for it, source hq_approved', qFor(v3.id).length === 1 && Q().length === 1 && qFor(v3.id)[0].source === 'hq_approved', Q());
  packWorld(false);
  var p3b = person({ venue: 'Held Off First' });
  await freePlay({ venue: 'Held Off', mobile: '0412 730 101', email: p3b.login.email }, '10.73.3.2');
  var ap3b = await api('/admin/signup-start/decide', { start_id: startRow('Held Off').id, decision: 'approve' }, { Authorization: 'Bearer ' + ADMIN });
  check('switch off: HQ\'s Approve queues nothing', ap3b.body.outcome === 'approved' && Q().length === 0 && PACK_CALLS === 0, [ap3b.body.outcome, Q().length]);

  section('4. AN ENQUEUE FAILURE NEVER BREAKS OR CHANGES THE SIGN-UP');
  packWorld(); PACK_POST = 'down';
  var r4 = await freePlay({ venue: 'Down Arms', mobile: '0412 730 200', email: 'down@x.example' }, '10.73.4.1');
  check('the queue answers 503: the venue is still made, the answer is the normal made one', r4.status === 200 && r4.body.outcome === 'made' && !!venueNamed('Down Arms').id && !!r4.body.tv_code, r4.body);
  check('...and the start is recorded as made', startRow('Down Arms').outcome === 'made' && !!startRow('Down Arms').venue_id, startRow('Down Arms'));
  packWorld(); PACK_POST = 'throw';
  var r4b = await freePlay({ venue: 'Throw Arms', mobile: '0412 730 201', email: 'throw@x.example' }, '10.73.4.2');
  check('the queue call throws: the venue is still made', r4b.status === 200 && r4b.body.outcome === 'made' && !!venueNamed('Throw Arms').id, r4b.body);
  packWorld(); PACK_POST = 'hang';
  var r4h = await freePlay({ venue: 'Slow Arms', mobile: '0412 730 203', email: 'slow@x.example' }, '10.73.4.4');
  check('review S3: the queue insert asks for a deadline of 2.5 seconds at most (a slow database cannot hold the sign-up)', !!HANG_SIGNAL && HANG_SIGNAL.waitMs > 0 && HANG_SIGNAL.waitMs <= 2500, HANG_SIGNAL);
  check('review S3: ...and when it runs out the venue is still made, the normal answer, the ready text sent', r4h.status === 200 && r4h.body.outcome === 'made' && !!venueNamed('Slow Arms').id && r4h.body.ready && r4h.body.ready.texted === true, r4h.body);
  var thr = null; try { await vpaSignupPackEnqueue(ENV, pid(9996), 'self_signup', {}); } catch (e) { thr = e; }
  check('the enqueue itself never throws', thr === null, String(thr));
  packWorld(); PACK_POST = 'throw';
  var p4 = person({ venue: 'Approve Throw First' });
  await freePlay({ venue: 'Approve Throw', mobile: '0412 730 202', email: p4.login.email }, '10.73.4.3');
  var ap4 = await api('/admin/signup-start/decide', { start_id: startRow('Approve Throw').id, decision: 'approve' }, { Authorization: 'Bearer ' + ADMIN });
  check('HQ\'s Approve with the queue down: still approved and made', ap4.status === 200 && ap4.body.outcome === 'approved' && !!venueNamed('Approve Throw').id, ap4.body);

  section('5. THE MAC\'S ROUTES REFUSE WITHOUT THE KEY, and touch nothing');
  var routes = [['/autopilot/signup-pack/next', 'GET'], ['/autopilot/signup-pack/done', 'POST'], ['/autopilot/signup-pack/gave-up', 'POST']];
  for (var j = 0; j < routes.length; j++) {
    packWorld(); var s5 = seed({ qstate: 'claimed', claimedAt: ago(1), attempts: 1 });
    var body5 = { venue_id: s5.v.id, claim: 1, result: 'made', pack: { slides: [{ id: 's1', ref: ref(s5.v.id) }] }, reason: 'x' };
    var none = await api(routes[j][0], body5, {}, routes[j][1]);
    var wrong = await api(routes[j][0], body5, { 'X-Autopilot-Key': KEY + 'x' }, routes[j][1]);
    var bearer = await api(routes[j][0], body5, { Authorization: 'Bearer ' + ADMIN }, routes[j][1]);
    check(routes[j][1] + ' ' + routes[j][0] + ': no key 401, a wrong key 401, an HQ login 401', none.status === 401 && wrong.status === 401 && bearer.status === 401, [none.status, wrong.status, bearer.status]);
    check(routes[j][0] + ': ...and the row is untouched', s5.r.state === 'claimed' && s5.r.attempts === 1 && !s5.r.pack, s5.r);
    delete ENV.PROSPECT_AUTOPILOT_KEY;
    var unset = await api(routes[j][0], body5, { 'X-Autopilot-Key': '' }, routes[j][1]);
    check(routes[j][0] + ': with no key set on the Worker it is closed (503)', unset.status === 503 && s5.r.state === 'claimed', unset.status);
  }

  section('6. GET /autopilot/signup-pack/next: the oldest queued row, claimed, and only what the Mac needs');
  packWorld();
  var a6 = seed({ name: 'Newer Inn', ageMin: 5, website: 'https://newer.example/' }), b6 = seed({ name: 'Older Inn', postcode: '2000', state: 'NSW', ageMin: 50, website: 'http://169.254.169.254/', facebook: 'https://facebook.com/older', lead: 4242 });
  var n6 = await nextPack();
  var it = n6.body.item || {};
  check('the OLDEST queued row comes first', n6.status === 200 && it.venue_id === b6.v.id, n6.body);
  check('it says the venue\'s name, postcode and state, and the cold-email lead its sign-up came from (review S2)', it.name === 'Older Inn' && it.postcode === '2000' && it.state === 'NSW' && it.lead_id === 4242, it);
  check('...and nothing else: no typed link of any kind (venue id, the claim number for done, those four)', JSON.stringify(Object.keys(it).sort()) === JSON.stringify(['claim', 'lead_id', 'name', 'postcode', 'state', 'venue_id']), Object.keys(it));
  check('the row is now claimed, attempts 1, claimed_at set; the claim number is the attempt', b6.r.state === 'claimed' && b6.r.attempts === 1 && !!b6.r.claimed_at && it.claim === 1, b6.r);
  var n6b = await nextPack();
  check('the next call hands out the OTHER row, never the claimed one again', (n6b.body.item || {}).venue_id === a6.v.id && a6.r.state === 'claimed', n6b.body);
  check('a venue whose sign-up had no lead says lead_id null', (n6b.body.item || {}).lead_id === null, n6b.body);
  var n6c = await nextPack();
  check('nothing left: item null', n6c.status === 200 && n6c.body.ok === true && n6c.body.item === null, n6c.body);
  packWorld();
  var c6 = seed({ qstate: 'claimed', claimedAt: ago(45), attempts: 1 });
  var n6d = await nextPack();
  check('a claim the Mac never finished (over 30 minutes) is handed out again, attempts 2', (n6d.body.item || {}).venue_id === c6.v.id && c6.r.attempts === 2 && n6d.body.item.claim === 2, [n6d.body, c6.r]);
  packWorld();
  var d6 = seed({ qstate: 'claimed', claimedAt: ago(45), attempts: 2 });
  var e6 = seed({ qstate: 'claimed', claimedAt: ago(10), attempts: 1 });
  var n6e = await nextPack();
  check('...but never a third time, and never a claim younger than 30 minutes', n6e.body.item === null && d6.r.attempts === 2 && e6.r.attempts === 1, [n6e.body, d6.r.attempts, e6.r.attempts]);
  packWorld();
  ['made', 'held', 'gave_up', 'removed'].forEach(function (s) { seed({ qstate: s }); });
  var n6f = await nextPack();
  check('made, held, gave_up and removed rows are never handed out', n6f.body.item === null && Q().every(function (r) { return r.attempts === 0; }), n6f.body);
  packWorld();
  FAIL['vp_signup_pack_queue:GET'] = 1;
  seed({});
  var n6g = await api('/autopilot/signup-pack/next', undefined, MAC(), 'GET');
  check('a queue read that fails answers 503, never "nothing to do"', n6g.status === 503, n6g);

  section('7. THE CLAIM IS ATOMIC: two Macs asking at the same moment never get the same row');
  packWorld();
  var s7 = seed({});
  RACE = 2;
  var both7 = await Promise.all([nextPack(), nextPack()]);
  var got7 = both7.map(function (x) { return x.body.item ? x.body.item.venue_id : null; });
  check('both read the queue before either claimed (the race really happened)', RACE_SEEN >= 2, RACE_SEEN);
  check('one row, two asks: exactly ONE gets it, the other gets nothing', got7.filter(Boolean).length === 1 && got7.indexOf(s7.v.id) !== -1 && s7.r.attempts === 1, [got7, s7.r.attempts]);
  packWorld();
  var s7a = seed({ ageMin: 30 }), s7b = seed({ ageMin: 20 });
  RACE = 2;
  var two7 = await Promise.all([nextPack(), nextPack()]);
  var g7 = two7.map(function (x) { return x.body.item ? x.body.item.venue_id : null; });
  check('two rows, two asks: each gets a DIFFERENT row, each claimed once', g7[0] && g7[1] && g7[0] !== g7[1] && s7a.r.attempts === 1 && s7b.r.attempts === 1, [g7, s7a.r.attempts, s7b.r.attempts]);

  section('8. POST /autopilot/signup-pack/done: made with the pack\'s refs, or held with a reason');
  packWorld();
  var s8 = seed({}); var n8 = await nextPack(); var cl8 = n8.body.item.claim;
  var d8 = await api('/autopilot/signup-pack/done', { venue_id: s8.v.id, claim: cl8, result: 'made',
    pack: { slides: [{ id: 's1', ref: ref(s8.v.id, 'a.png') }, { id: 's2', ref: ref(s8.v.id, 'b.png') }, { id: 's3', ref: 'https://evil.example/x.png' }, { id: 's4', ref: ref(s8.v.id, 'c.png?token=abc') }, { id: 's5', ref: ref(pid(9999), 'other.png') }],
      logo: ref(s8.v.id, 'logo.png'), api_key: 'sk_secret', token: 'xyz' } }, MAC());
  check('made: 200 and the row says made, with made_at', d8.status === 200 && d8.body.ok === true && s8.r.state === 'made' && !!s8.r.made_at, [d8, s8.r]);
  var pk8 = s8.r.pack || {};
  check('the pack keeps ONLY this venue\'s own storage refs (no outside link, no query string, no other venue\'s file)', JSON.stringify(pk8.slides) === JSON.stringify([{ id: 's1', ref: ref(s8.v.id, 'a.png') }, { id: 's2', ref: ref(s8.v.id, 'b.png') }]), pk8);
  check('...and its logo ref; every other key (a key, a token) is dropped', pk8.logo === ref(s8.v.id, 'logo.png') && JSON.stringify(Object.keys(pk8).sort()) === JSON.stringify(['logo', 'slides']), pk8);
  var d8b = await api('/autopilot/signup-pack/done', { venue_id: s8.v.id, claim: cl8, result: 'made', pack: { slides: [{ id: 'z', ref: ref(s8.v.id, 'z.png') }] } }, MAC());
  check('done twice: the second is refused (409), the pack is not replaced', d8b.status === 409 && s8.r.pack.slides.length === 2, [d8b, s8.r.pack]);
  packWorld();
  var s8c = seed({}); await nextPack();
  var d8c = await api('/autopilot/signup-pack/done', { venue_id: s8c.v.id, claim: 7, result: 'made', pack: { slides: [{ id: 's1', ref: ref(s8c.v.id) }] } }, MAC());
  check('a done naming the wrong claim (an old run of the Mac) is refused, the row stays claimed', d8c.status === 409 && s8c.r.state === 'claimed' && !s8c.r.pack, [d8c, s8c.r]);
  packWorld();
  var s8d = seed({});
  var d8d = await api('/autopilot/signup-pack/done', { venue_id: s8d.v.id, claim: 1, result: 'made', pack: { slides: [{ id: 's1', ref: ref(s8d.v.id) }] } }, MAC());
  check('a done for a row never claimed is refused, it stays queued', d8d.status === 409 && s8d.r.state === 'queued', [d8d, s8d.r.state]);
  packWorld();
  var s8e = seed({}); var c8e = (await nextPack()).body.item.claim;
  var d8e = await api('/autopilot/signup-pack/done', { venue_id: s8e.v.id, claim: c8e, result: 'made', pack: { slides: [{ id: 's1', ref: 'https://evil.example/a.png' }] } }, MAC());
  check('made with no slide of its own is refused (400), the row stays claimed', d8e.status === 400 && s8e.r.state === 'claimed', [d8e, s8e.r.state]);
  var d8f = await api('/autopilot/signup-pack/done', { venue_id: s8e.v.id, claim: c8e, result: 'live' }, MAC());
  check('a result that is not made or held is refused (400)', d8f.status === 400 && s8e.r.state === 'claimed', d8f);
  var d8g = await api('/autopilot/signup-pack/done', { venue_id: s8e.v.id, claim: c8e, result: 'held', pack: { slides: [{ id: 's1', ref: ref(s8e.v.id) }] } }, MAC());
  check('held with no reason is refused (400)', d8g.status === 400 && s8e.r.state === 'claimed', d8g);
  var d8h = await api('/autopilot/signup-pack/done', { venue_id: s8e.v.id, claim: c8e, result: 'held', reason: 'the site shows a different postcode', pack: { slides: [{ id: 's1', ref: ref(s8e.v.id) }] } }, MAC());
  check('held with a reason: the row says held, the reason kept, the refs kept', d8h.status === 200 && s8e.r.state === 'held' && s8e.r.last_error === 'the site shows a different postcode' && s8e.r.pack.slides.length === 1, [d8h, s8e.r]);
  packWorld();
  var s8k = seed({}); var c8k = (await nextPack()).body.item.claim; var vk = s8k.v.id;
  var badRefs = ['venue-ads/' + vk + '/', 'venue-ads/' + vk + '//.x', 'venue-ads/' + vk + '/a/./b.png', 'venue-ads/' + vk + '/sub/b.png', 'venue-ads/' + vk + '/.png',
    'venue-ads/' + vk + '/..png', 'venue-ads/' + vk + '/a.gif', 'venue-ads/' + vk + '/a.svg', 'venue-ads/' + vk + '/a%2Fb.png', 'venue-ads/' + vk + '/a.png/', 'venue-ads/' + vk + '/a b.png', 'venue-ads/' + vk + '/-a.png.exe'];
  var d8k = await api('/autopilot/signup-pack/done', { venue_id: vk, claim: c8k, result: 'made', pack: { slides: badRefs.map(function (r, i) { return { id: 'b' + i, ref: r }; }), logo: 'venue-ads/' + vk + '/' } }, MAC());
  check('review S1: a bare folder, an empty or dot-only name, a sub-folder, an encoded name or a non-image ref is dropped: no valid slide, so 400', d8k.status === 400 && s8k.r.state === 'claimed' && !s8k.r.pack, [d8k, s8k.r]);
  var d8l = await api('/autopilot/signup-pack/done', { venue_id: vk, claim: c8k, result: 'made', pack: { slides: [{ id: 'a', ref: ref(vk, 'a.png') }, { id: 'a', ref: ref(vk, 'b.jpg') }, { id: '', ref: ref(vk, 'c.jpeg') }, { id: 'd', ref: ref(vk, 'd.webp') }, { id: 'e', ref: ref(vk, 'E_1-x.PNG') }], logo: 'venue-ads/' + vk + '/' } }, MAC());
  var kept = (s8k.r.pack || {}).slides || [];
  check('review S1: one plain png, jpg, jpeg or webp file each; a repeated or empty slide id is dropped; the bare-folder logo is dropped', d8l.status === 200 && JSON.stringify(kept.map(function (x) { return x.id; })) === JSON.stringify(['a', 'd', 'e']) && !('logo' in (s8k.r.pack || {})), [d8l, s8k.r.pack]);
  packWorld();
  var s8m = seed({ id: 'abcdef00-0000-4000-8000-0000000000ab' }); var c8m = (await nextPack()).body.item.claim; var up = s8m.v.id.toUpperCase();
  var d8m = await api('/autopilot/signup-pack/done', { venue_id: up, claim: c8m, result: 'made', pack: { slides: [{ id: 'u', ref: 'venue-ads/' + up + '/a.png' }, { id: 'l', ref: ref(s8m.v.id, 'b.png') }] } }, MAC());
  check('review S1: an upper-case venue id is read as the lower-case one: only refs under the real (lower-case) folder are kept', d8m.status === 200 && s8m.r.state === 'made' && JSON.stringify((s8m.r.pack || {}).slides) === JSON.stringify([{ id: 'l', ref: ref(s8m.v.id, 'b.png') }]), [d8m, s8m.r.pack]);
  packWorld();
  var s8n = seed({}); var c8n = (await nextPack()).body.item.claim;
  var d8n = await api('/autopilot/signup-pack/done', { venue_id: s8n.v.id, claim: c8n, result: 'held', reason: 'no photo of theirs on the site' }, MAC());
  check('a held pack may have no slides (it says why; piece 4 shows nothing to keep)', d8n.status === 200 && s8n.r.state === 'held' && JSON.stringify(s8n.r.pack) === JSON.stringify({ slides: [] }), [d8n, s8n.r]);
  packWorld();
  var s8o = seed({}); var c8o = (await nextPack()).body.item.claim;
  delete ENV.VPA_SIGNUP_PACK;
  var d8o = await api('/autopilot/signup-pack/done', { venue_id: s8o.v.id, claim: c8o, result: 'made', pack: { slides: [{ id: 's', ref: ref(s8o.v.id) }] } }, MAC());
  var g8o = await api('/autopilot/signup-pack/gave-up', { venue_id: s8o.v.id, claim: c8o, reason: 'x' }, MAC());
  check('review NIT 1: with the switch off, done and gave-up answer 409 off and change nothing', d8o.status === 409 && d8o.body.off === true && d8o.body.ok === false && g8o.status === 409 && g8o.body.off === true && s8o.r.state === 'claimed' && !s8o.r.pack, [d8o, g8o, s8o.r]);
  var d8i = await api('/autopilot/signup-pack/done', { venue_id: 'not-a-uuid', claim: 1, result: 'made' }, MAC());
  check('a venue id that is not an id is refused (400)', d8i.status === 400, d8i);
  var d8j = await api('/autopilot/signup-pack/done', { venue_id: s8e.v.id, claim: 0, result: 'made' }, MAC());
  check('a claim of 0 or none is refused (400)', d8j.status === 400, d8j);

  section('9. POST /autopilot/signup-pack/gave-up: the Mac says there is no pack');
  packWorld();
  var s9 = seed({}); var c9 = (await nextPack()).body.item.claim;
  var g9 = await api('/autopilot/signup-pack/gave-up', { venue_id: s9.v.id, claim: c9, reason: 'no website found' }, MAC());
  check('claimed -> gave_up with the reason', g9.status === 200 && s9.r.state === 'gave_up' && s9.r.last_error === 'no website found', [g9, s9.r]);
  var g9b = await api('/autopilot/signup-pack/gave-up', { venue_id: s9.v.id, claim: c9, reason: 'again' }, MAC());
  check('twice: 409, the first reason stands', g9b.status === 409 && s9.r.last_error === 'no website found', g9b);
  var n9 = await nextPack();
  check('a given-up row is never handed out again', n9.body.item === null, n9.body);
  packWorld();
  var s9c = seed({});
  var g9c = await api('/autopilot/signup-pack/gave-up', { venue_id: s9c.v.id, claim: 1, reason: 'x' }, MAC());
  check('a row never claimed cannot be given up by the Mac (409)', g9c.status === 409 && s9c.r.state === 'queued', g9c);

  section('10. THE 24 HOUR GIVE-UP: silent, by the hourly sweep');
  packWorld();
  var t1 = seed({ ageMin: 25 * 60 }), t2 = seed({ ageMin: 25 * 60, qstate: 'claimed', claimedAt: ago(24 * 60 + 30), attempts: 1 }), t3 = seed({ ageMin: 23 * 60 }),
      t4 = seed({ ageMin: 30 * 60, qstate: 'made' }), t5 = seed({ ageMin: 30 * 60, qstate: 'held' });
  var n10 = await nextPack();
  check('a row over 24 hours old is never handed out, even before the sweep has run', (n10.body.item || {}).venue_id === t3.v.id, n10.body);
  t3.r.state = 'queued'; t3.r.attempts = 0; t3.r.claimed_at = null;
  var s0 = sent.length, tk0 = (DB.vp_help_tickets || []).length, mm0 = MM.length, tx0 = TEXTS.length;
  await _d.scheduled({}, ENV, { waitUntil: function () {} });
  check('the hourly sweep marks a QUEUED row over 24 hours gave_up', t1.r.state === 'gave_up', t1.r);
  check('...and a CLAIMED row over 24 hours', t2.r.state === 'gave_up', t2.r);
  check('a row under 24 hours stays queued', t3.r.state === 'queued', t3.r);
  check('made and held rows are never touched', t4.r.state === 'made' && t5.r.state === 'held', [t4.r.state, t5.r.state]);
  check('silent: no email, no text, no ticket', sent.length === s0 && (DB.vp_help_tickets || []).length === tk0 && MM.length === mm0 && TEXTS.length === tx0, [sent.length - s0, MM.length - mm0, TEXTS.length - tx0]);
  var r10 = await vpaSignupPackGiveUpSweep(ENV, Date.now());
  check('run again: nothing more changes', r10 && r10.gave_up === 0 && t3.r.state === 'queued', r10);

  section('11. A REMOVED VENUE IS SKIPPED');
  packWorld();
  var r11a = seed({ ageMin: 40, status: 'archived' }), r11b = seed({ ageMin: 30, venue: false }), r11c = seed({ ageMin: 20 });
  var n11 = await nextPack();
  check('an archived venue and a venue that is gone are skipped: the next good row is handed out', (n11.body.item || {}).venue_id === r11c.v.id, n11.body);
  check('...and both are marked removed, never claimed', r11a.r.state === 'removed' && r11b.r.state === 'removed' && r11a.r.attempts === 0 && r11b.r.attempts === 0, [r11a.r, r11b.r]);
  var n11b = await nextPack();
  check('removed rows are never handed out later', n11b.body.item === null, n11b.body);
  packWorld();
  var r11d = seed({ status: 'suspended' });
  var n11d = await nextPack();
  check('a suspended venue (a card problem, it comes back) is still handed out', (n11d.body.item || {}).venue_id === r11d.v.id, n11d.body);
}
suite().then(function () { print(''); print(bad ? (bad + ' of ' + ran + ' checks FAILED') : 'ALL ' + ran + ' CHECKS PASSED'); }, function (e) { print('CRASH ' + (e && e.stack || e)); print('1 of 1 checks FAILED'); });
