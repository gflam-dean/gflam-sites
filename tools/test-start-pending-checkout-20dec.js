/* A CARD SIGN-UP STARTED, THEN FREE PLAY, THEN THE CARD (full audit 20 Dec 2026, signups breaker, MUST 1).
   /checkout writes a PENDING row and a Stripe session that lives 24 hours. /start's one-free-month check (vpsKnown) asked
   sbPriorAccounts, which leaves out pending rows, so a publican who tapped "Start my free month", left the card page
   open, then played free on /start (same email) got a prospect account; finishing the old Stripe tab then made a SECOND
   venue on the same login (royal-hotel-2) and a second account row, and the prospect row's reminders offer "Add my card"
   (a second subscription for the same venue).
   Now a pending card sign-up made inside the Stripe session's 24 hours, on the same email or mobile, holds the /start for HQ.
   Harness: tools/test-signup-abuse-10dec.js lines 1-167, word for word.
   Run from the repo root:  jsc tools/test-start-pending-checkout-20dec.js */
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
async function suite() {
  section('1. a pending card sign-up, then free play on the same email: held, no second account');
  setup();
  var c = await call('/checkout', co(), at('10.60.1.1'));
  check('the card sign-up starts (a pending row, a Stripe session)', c.status === 200 && DB.venueplay_founding.length === 1 && DB.venueplay_founding[0].status === 'pending', c);
  var v = await freePlay({ mobile: '0412 777 002', email: 'both@royal.example', venue: 'Royal Hotel', postcode: '4000' }, '10.60.1.2');
  check('free play on the same email is HELD for HQ, not made', v.status === 200 && v.body.outcome === 'held', v.body);
  check('no venue and no second account row was made', DB.vp_venues.length === 0 && DB.venueplay_founding.length === 1, [DB.vp_venues.length, DB.venueplay_founding.length]);
  check('HQ has one ticket that says why', DB.vp_help_tickets.length === 1 && /card sign-up/i.test(DB.vp_help_tickets[0].message || ''), DB.vp_help_tickets.map(function (t) { return t.message; }));
  var pend = DB.venueplay_founding[0], err = null;
  try { await vpaHandleStripeEvent(ENV, { id: 'evt_20dec', type: 'checkout.session.completed', data: { object: { id: 'cs_1', client_reference_id: pend.id, customer: 'cus_1', subscription: 'sub_1', metadata: { row_id: pend.id }, customer_details: { email: 'both@royal.example' } } } }); } catch (e) { err = String(e && e.message || e); }
  check('the card then completes: ONE venue, ONE account row', !err && DB.vp_venues.length === 1 && DB.venueplay_founding.length === 1, [err, DB.vp_venues.length, DB.venueplay_founding.length]);

  section('2. the same mobile, another email');
  setup();
  await call('/checkout', co({ email: 'one@royal.example' }), at('10.60.2.1'));
  var v2 = await freePlay({ mobile: '0412 777 002', email: 'two@royal.example' }, '10.60.2.2');
  check('a pending card sign-up on the same mobile also holds it', v2.body.outcome === 'held' && DB.vp_venues.length === 0, v2.body);

  section('3. the Stripe session is over (24 hours): free play goes on as before');
  setup();
  await call('/checkout', co(), at('10.60.3.1'));
  DB.venueplay_founding[0].created_at = new Date(Date.now() - 25 * 3600 * 1000).toISOString();
  var v3 = await freePlay({ mobile: '0412 777 002', email: 'both@royal.example' }, '10.60.3.2');
  check('a pending row older than 24 hours holds nothing', v3.body.outcome === 'made' && DB.vp_venues.length === 1, v3.body);

  section('4. nobody else is touched');
  setup();
  await call('/checkout', co(), at('10.60.4.1'));
  var v4 = await freePlay({ mobile: '0412 000 999', email: 'someone@else.example', venue: 'Another Pub' }, '10.60.4.2');
  check('a different email AND mobile is made at once', v4.body.outcome === 'made' && DB.vp_venues.length === 1, v4.body);
  setup();
  var v5 = await freePlay({ mobile: '0412 000 998', email: 'plain@else.example' }, '10.60.5.2');
  check('with no card sign-up at all, free play is made at once (no change)', v5.body.outcome === 'made', v5.body);
}
suite().then(function () { print(''); print(bad ? (bad + ' of ' + ran + ' checks FAILED') : 'ALL ' + ran + ' CHECKS PASSED'); }, function (e) { print('CRASH ' + (e && e.stack || e)); print('1 of 1 checks FAILED'); });
