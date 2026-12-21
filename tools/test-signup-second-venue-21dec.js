/* A PERSON'S SECOND VENUE GETS ITS OWN FIRST MONTH, PLUS ONE HQ CHECK TICKET (Dean, d9, 21 Dec 2026, INBOX 1294 (f); the
   revived queue/signup-nohold-8dec 6bcb8a177, Jobs row 544). /start no longer holds a sign-up just because the mobile or
   email is already with us: a SECOND venue is made at once (its own account and bill, its own first month, the proven
   mobile's login as owner) and HQ gets ONE staff-only "check after" ticket. Dean t4 (22 Dec 2026, INBOX 1318): EVERY new venue
   gets its own first month, no cap (the "one extra free month per person" cap is gone), the HQ check ticket stays on every
   second-or-later venue. It is STILL held for HQ: an account of theirs that left (cancelled) or ended unpaid; a venue of theirs suspended; a no-card
   account whose first month ran out with no card; a card sign-up page still open (signups breaker MUST 1); a host plan login.
   Every new read fails closed. Harness: tools/test-start-pending-checkout-20dec.js lines 10-166, word for word.
   Run from the repo root:  jsc tools/test-signup-second-venue-21dec.js */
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

async function suite() {
  section('1. THE SECOND VENUE: made at once, its own account and first month, linked to the proven mobile\'s login, HQ told ONCE');
  setup();
  var p = person({ venue: 'The Royal' });
  var v0 = nVen(), a0 = nAcc(), t0 = tks().length, s0 = sent.length;
  var r = await freePlay({ venue: 'The Commercial', postcode: '4000', mobile: p.mobile, email: 'kim.new@second.example' }, '10.70.1.1');
  check('the second venue is MADE straight away (no wait)', r.status === 200 && r.body.outcome === 'made', r.body);
  var nv = DB.vp_venues.filter(function (x) { return x.name === 'The Commercial'; })[0] || {};
  check('its OWN account record and venue (its own bill)', nVen() === v0 + 1 && nAcc() === a0 + 1 && nv.founding_id && nv.founding_id !== p.f.id, [nVen(), nAcc(), nv.founding_id]);
  var np = DB.vp_prospects.filter(function (x) { return x.venue_id === nv.id; })[0] || {};
  check('its OWN first month: a prospect row of its own, not started until its first sign-in', np.founding_id === nv.founding_id && !np.first_signin_at && !np.free_month_started_at && !np.paused_at, np);
  check('no card, no Stripe call', STRIPE_HIT === 0 && stripeCalls.length === 0, [STRIPE_HIT, stripeCalls.length]);
  var st = DB.vp_venue_staff.filter(function (x) { return x.venue_id === nv.id; });
  check('owned by the login their proven mobile already signs in with (one sign-in, both venues), no second login', st.length === 1 && st[0].auth_user_id === p.login.id && st[0].role === 'owner' && AUTH.length === 1, [st, AUTH.length]);
  check('the first account is untouched', p.f.status === 'active' && DB.vp_venue_staff.some(function (x) { return x.venue_id === p.v.id && x.auth_user_id === p.login.id; }), p.f);
  var nt = tks().slice(t0), t = nt[0] || {};
  check('HQ gets exactly ONE ticket', nt.length === 1, nt.map(tTitle));
  check('it is a check-after ticket: names their first account, says the first month was given, nothing to approve', /^Sign-up to check: The Commercial/.test(tTitle(t)) && /The Royal/.test(t.message || '') && /first month like any new venue/.test(t.message || '') && /Nothing to approve/.test(t.message || '') && !/Approve or refuse/.test(t.message || ''), t.message);
  check('STAFF-ONLY: the ticket is one we wrote (never quoted to the customer, its alert never replies to them)', helpStaffWrote({ subject: tTitle(t), channel: t.channel }) === true, [tTitle(t), t.channel]);
  var mine = sent.slice(s0).filter(function (m) { return JSON.stringify(m.to || '').toLowerCase().indexOf('kim.new@second.example') !== -1; });
  check('the customer is told nothing about the check (their email is the normal welcome)', mine.length >= 1 && mine.every(function (m) { return !/check|already|ticket|first inn|the royal/i.test(String(m.subject || '') + String(m.html || '').replace(/<[^>]+>/g, ' ').replace(/The Commercial/g, '')); }), mine.map(function (m) { return m.subject; }));
  check('...and the answer on screen names nothing of their other account', JSON.stringify(r.body).indexOf('Royal') === -1 && JSON.stringify(r.body).indexOf(p.login.email) === -1, r.body);
  check('the start is recorded as made', startRow('The Commercial').outcome === 'made', startRow('The Commercial'));

  section('2. A double tap on the second venue: ONE account, ONE ticket');
  setup();
  var p2 = person({});
  var b2 = await call('/start/begin', VENUE({ venue: 'Double Arms', mobile: p2.mobile, email: 'dbl@second.example' }), at('10.70.2.1'));
  var code2 = lastCode(), t2 = tks().length, a2 = nAcc();
  var q1 = call('/start/verify', { start_id: b2.body.start_id, code: code2, kind: 'pub' }, at('10.70.2.2'));
  var q2 = call('/start/verify', { start_id: b2.body.start_id, code: code2, kind: 'pub' }, at('10.70.2.3'));
  var both = [await q1, await q2];
  check('one account made, one ticket filed', nAcc() === a2 + 1 && tks().length === t2 + 1 && both.filter(function (x) { return x.body.outcome === 'made'; }).length === 1, [nAcc() - a2, tks().length - t2, both.map(function (x) { return x.body.outcome; })]);

  section('3. NO CAP (Dean t4, 22 Dec): a THIRD, FOURTH venue each get their own first month, each with its own check ticket');
  setup();
  var p3 = person({ venue: 'One Inn' });
  var r3a = await freePlay({ venue: 'Two Inn', mobile: p3.mobile, email: 'p3.two@x.example' }, '10.70.3.1');
  check('the second is made', r3a.body.outcome === 'made', r3a.body);
  var v3 = nVen(), a3 = nAcc(), t3 = tks().length;
  var r3b = await freePlay({ venue: 'Three Inn', mobile: p3.mobile, email: 'p3.three@x.example' }, '10.70.3.2');
  check('t4: the third (same mobile) is MADE at once, its own account and venue', r3b.body.outcome === 'made' && nVen() === v3 + 1 && nAcc() === a3 + 1, r3b.body);
  var tt3 = tks().slice(t3);
  check('t4: ONE check-after ticket for it, nothing to approve, never "third venue" and never Approve or refuse', tt3.length === 1 && /Nothing to approve/.test(tt3[0].message || '') && !/third venue/.test(tt3[0].message || '') && !/Approve or refuse/.test(tt3[0].message || ''), tt3.map(function (x) { return x.message; }));
  var nv3 = DB.vp_venues.filter(function (x) { return x.name === 'Three Inn'; })[0] || {};
  var np3 = DB.vp_prospects.filter(function (x) { return x.venue_id === nv3.id; })[0] || {};
  check('t4: the third has its OWN first month (a prospect row of its own, not started, not paused)', np3.founding_id === nv3.founding_id && !!nv3.founding_id && !np3.first_signin_at && !np3.paused_at, np3);
  var row3 = startRow('Three Inn');
  check('t4: the start is recorded as made, not held', row3.outcome === 'made' && !!row3.ticket_no, row3);
  var r3f = await freePlay({ venue: 'Four Inn', mobile: p3.mobile, email: 'p3.four@x.example' }, '10.70.3.6');
  check('t4: a fourth is made too, with its own ticket', r3f.body.outcome === 'made' && nAcc() === a3 + 2 && tks().length === t3 + 2, [r3f.body, nAcc() - a3, tks().length - t3]);
  var r3c = await freePlay({ venue: 'Five Inn', mobile: '0412 555 321', email: p3.login.email }, '10.70.3.3');
  check('KEPT: the same EMAIL on a new mobile is still held (the email is not proven)', r3c.body.outcome === 'held', r3c.body);
  setup();
  var p3d = person({ venue: 'Solo Inn' });
  var r3d = await freePlay({ venue: 'Solo Two', mobile: '0412 555 400', email: p3d.login.email }, '10.70.3.4');
  check('...and the same email with ONE account on a NEW mobile is held too (review r1 M1: the email is not proven)', r3d.body.outcome === 'held', r3d.body);
  setup();
  /* An account HQ made whose row keeps another mobile: the login the mobile signs in with OWNS it, so it still counts. */
  var p3e = person({ venue: 'HQ Inn', mobileTyped: '0400 000 000', email: 'hq.made@x.example' });
  var p3e2 = DB.venueplay_founding.push({ id: sv2id(9901), venue_name: 'HQ Inn Two', contact_email: 'other@x.example', mobile: '0400 000 001', status: 'active', created_at: '2026-12-01T00:00:00.000Z' });
  DB.vp_venues.push({ id: sv2id(9902), name: 'HQ Inn Two', postcode: '4000', founding_id: sv2id(9901), status: 'active', slug: 'hq-two', join_code: 'TVHQ2' });
  DB.vp_venue_staff.push({ venue_id: sv2id(9902), auth_user_id: p3e.login.id, role: 'owner' });
  var r3e = await freePlay({ venue: 'HQ Inn Three', mobile: p3e.mobile, email: 'fresh@x.example' }, '10.70.3.5');
  check('t4: two accounts OWNED by the proven mobile\'s login (rows keep other mobiles and emails): a third is MADE, with its own account', r3e.body.outcome === 'made' && DB.vp_venues.some(function (x) { return x.name === 'HQ Inn Three'; }), r3e.body);

  section('4. NO FIRST MONTH AGAIN FOR A VENUE RE-MADE AFTER LEAVING: an account that left or ended unpaid holds it for HQ');
  setup();
  var p4 = person({ venue: 'Gone Inn', status: 'cancelled', sub: 'sub_old' });
  var r4 = await freePlay({ venue: 'Gone Inn Again', mobile: p4.mobile, email: p4.login.email }, '10.70.4.1');
  check('a cancelled first account: the new start is HELD, nothing made', r4.body.outcome === 'held' && nVen() === 1, r4.body);
  check('HQ\'s ticket says it is cancelled', /Gone Inn is cancelled/.test((tks()[0] || {}).message || ''), (tks()[0] || {}).message);
  setup();
  var p4b = person({ venue: 'Owing Inn', status: 'ended_unpaid', sub: 'sub_owing' });
  var r4b = await freePlay({ venue: 'Fresh Start Inn', mobile: '0412 555 401', email: p4b.login.email }, '10.70.4.2');
  check('an account that ENDED UNPAID (email only): held', r4b.body.outcome === 'held' && /ended unpaid/.test((tks()[0] || {}).message || ''), [r4b.body, (tks()[0] || {}).message]);

  section('5. A SECOND VENUE WHOSE FIRST IS UNPAID: held for HQ');
  setup();
  var p5 = person({ venue: 'Suspended Inn', status: 'card_on_file', sub: 'sub_5', venueStatus: 'suspended' });
  var r5 = await freePlay({ venue: 'Other Inn', mobile: p5.mobile, email: 'p5@x.example' }, '10.70.5.1');
  check('their venue is suspended (a failed card): held', r5.body.outcome === 'held' && /switched off/.test((tks()[0] || {}).message || ''), [r5.body, (tks()[0] || {}).message]);
  setup();
  var p5b = person({ venue: 'Lapsed Inn', paused: '2026-12-15T00:00:00.000Z', monthEnds: '2026-12-14T13:59:59.000Z' });
  var r5b = await freePlay({ venue: 'New Name Inn', mobile: p5b.mobile, email: 'p5b@x.example' }, '10.70.5.2');
  check('their no-card first month ran out (paused) with no card: held', r5b.body.outcome === 'held' && /ran out its first month with no card/.test((tks()[0] || {}).message || ''), [r5b.body, (tks()[0] || {}).message]);
  setup();
  var p5c = person({ venue: 'Past Inn', monthEnds: new Date(Date.now() - 86400000).toISOString() });
  var r5c = await freePlay({ venue: 'Past Two', mobile: p5c.mobile, email: 'p5c@x.example' }, '10.70.5.3');
  check('...also when the month is simply past its end (the sweep has not paused it yet)', r5c.body.outcome === 'held', r5c.body);
  setup();
  var p5d = person({ venue: 'Paying Inn', status: 'card_on_file', sub: 'sub_ok', paused: '2026-11-01T00:00:00.000Z', monthEnds: '2026-10-31T13:59:59.000Z' });
  var r5d = await freePlay({ venue: 'Paying Two', mobile: p5d.mobile, email: 'p5d@x.example' }, '10.70.5.4');
  check('a first venue that ran its month and then ADDED A CARD (paying): the second is made', r5d.body.outcome === 'made', r5d.body);

  section('6. KEPT: a card sign-up page still open, a host plan login');
  setup();
  var c6 = await call('/checkout', co({ email: 'open@card.example', mobile: '0412 777 600' }), at('10.70.6.1'));
  var r6 = await freePlay({ venue: 'Beside Inn', mobile: '0412 777 600', email: 'open@card.example' }, '10.70.6.2');
  check('a card page still open on the same email/mobile: held (MUST 1 kept)', c6.status === 200 && r6.body.outcome === 'held' && nVen() === 0, r6.body);
  setup();
  var p6 = person({ venue: 'Host Pub' });
  DB.vp_host_accounts.push({ id: sv2id(9950), auth_user_id: p6.login.id, trading_name: 'Rock Trivia' });
  var r6b = await freePlay({ venue: 'Host Second', mobile: p6.mobile, email: 'host@x.example' }, '10.70.6.3');
  check('a host plan login\'s mobile: held for HQ, nothing on the host\'s login', r6b.body.outcome === 'held' && /host plan login/.test((tks()[0] || {}).message || '') && nVen() === 1, [r6b.body, (tks()[0] || {}).message]);

  section('7. BRAND NEW: as before, no ticket');
  setup();
  var r7 = await freePlay({ venue: 'Brand New Inn', mobile: '0412 777 700', email: 'brand@new.example' }, '10.70.7.1');
  check('made, and no HQ ticket at all', r7.body.outcome === 'made' && tks().length === 0, [r7.body, tks().length]);

  section('8. EVERY NEW READ FAILS CLOSED: nothing made, try again');
  var tabs = ['vp_prospects', 'vp_venue_staff', 'vp_venues'];
  for (var i = 0; i < tabs.length; i++) {
    setup();
    var p8 = person({ venue: 'Blip Inn ' + i });
    var v8 = nVen(), a8 = nAcc();
    FAIL[tabs[i] + ':GET'] = 1;
    var r8 = await freePlay({ venue: 'Blip Two ' + i, mobile: p8.mobile, email: 'blip' + i + '@x.example' }, '10.70.8.' + i);
    FAIL[tabs[i] + ':GET'] = 0;
    check(tabs[i] + ' will not answer: 503, nothing made, the start still pending', r8.status === 503 && nVen() === v8 && nAcc() === a8 && startRow('Blip Two ' + i).outcome === 'pending', [r8.status, r8.body, startRow('Blip Two ' + i).outcome]);
  }
  setup();
  var p8h = person({ venue: 'Host Blip' });
  var realFetch = globalThis.fetch;
  globalThis.fetch = function (u, o) { if (/\/rest\/v1\/vp_host_accounts\?auth_user_id/.test(String(u))) return RS(500, { message: 'boom' }); return realFetch(u, o); };
  var r8h = await freePlay({ venue: 'Host Blip Two', mobile: p8h.mobile, email: 'hb@x.example' }, '10.70.8.9');
  globalThis.fetch = realFetch;
  check('the host plan list will not answer: 503, nothing made', r8h.status === 503 && nVen() === 1, [r8h.status, r8h.body]);

  section('10. REVIEW r1 M1: THE EMAIL IS NEVER PROVEN. A customer\'s email beside a stranger\'s proven mobile is held, never made');
  setup();
  var vic = person({ venue: 'Victim Arms', email: 'owner@victimarms.example' });
  var s10 = sent.length, v10 = nVen(), a10 = nAcc();
  var att = await freePlay({ venue: 'Attacker Bar', mobile: '0412 666 001', email: 'owner@victimarms.example' }, '10.70.10.1');
  check('M1: attacker\'s own new mobile + the victim\'s email: HELD, nothing made', att.body.outcome === 'held' && nVen() === v10 && nAcc() === a10, att.body);
  check('M1: nothing at all is mailed to the victim (no Welcome)', !sent.slice(s10).some(function (m) { return JSON.stringify(m.to || '').indexOf('owner@victimarms.example') !== -1; }), sent.slice(s10).map(function (m) { return m.to; }));
  check('M1: HQ\'s ticket says the email is someone else\'s', /already with us under someone else/.test((tks()[0] || {}).message || ''), (tks()[0] || {}).message);
  check('M1: the victim\'s account keeps its email; no account carries it but theirs', DB.venueplay_founding.filter(function (f) { return f.contact_email === 'owner@victimarms.example'; }).length === 1, DB.venueplay_founding.map(function (f) { return f.contact_email; }));
  var vic2 = await freePlay({ venue: 'Victim Two', mobile: vic.mobile, email: 'owner@victimarms.example' }, '10.70.10.2');
  check('M1: the victim\'s own next venue (their own mobile and email) is still their second venue: made', vic2.body.outcome === 'made', vic2.body);
  setup();
  var acc = { id: sv2id(9801), venue_name: 'Row Only Inn', contact_email: 'rowonly@x.example', mobile: '0412 666 100', status: 'active', created_at: '2026-12-01T00:00:00.000Z' };
  DB.venueplay_founding.push(acc);
  var r10b = await freePlay({ venue: 'Row Only Two', mobile: '0412 666 101', email: 'rowonly@x.example' }, '10.70.10.3');
  check('M1: an email on an account row (no login) with another mobile on it: held', r10b.body.outcome === 'held' && nVen() === 0, r10b.body);
  setup();
  var own = person({ venue: 'Own Inn', email: 'own@x.example', mobileTyped: '0400 999 999' });
  var r10c = await freePlay({ venue: 'Own Two', mobile: own.mobile, email: 'own@x.example' }, '10.70.10.4');
  check('M1: the SAME person (the email\'s account is a venue the proven mobile\'s login owns, its row keeps another mobile): made', r10c.body.outcome === 'made', r10c.body);
  setup();
  var mine10 = person({ venue: 'No Phone Login Inn', email: 'nophone@x.example', phone: '61400000777', mobileTyped: '0412 666 200' });
  mine10.login.phone = '';   // an email login with no mobile of its own; its account was made by a /start this mobile PROVED
  DB.vp_signup_starts.push({ id: sv2id(9721), venue_name: 'No Phone Login Inn', postcode: '4000', email: 'nophone@x.example', mobile: '+61412666200', outcome: 'made', founding_id: mine10.f.id, venue_id: mine10.v.id, verified_at: '2026-12-01T00:00:00.000Z' });
  var r10e = await freePlay({ venue: 'No Phone Two', mobile: '0412 666 200', email: 'nophone@x.example' }, '10.70.10.6');
  check('M1 / R2-S1: the email\'s login has no mobile, and its account was made by a sign-up THIS mobile proved: the same person, made', r10e.body.outcome === 'made', [r10e.body, (tks()[0] || {}).message]);
  setup();
  /* review r2 S1: the account's mobile was only TYPED on the card page (/checkout keeps whatever mobile is typed): no proof. */
  var vicL = { id: sv2id(9711), email: 'manager@victim.example', phone: '' };
  AUTH.push(vicL);
  DB.venueplay_founding.push({ id: sv2id(9712), venue_name: 'Card Page Pub', contact_email: 'manager@victim.example', mobile: '0412 666 300', status: 'card_on_file', stripe_subscription_id: 'sub_att', created_at: '2026-12-20T00:00:00.000Z' });
  var s10f = sent.length;
  var r10f = await freePlay({ venue: 'Free On Top', mobile: '0412 666 300', email: 'manager@victim.example' }, '10.70.10.7');
  check('R2-S1: an account whose mobile was only typed on the card page proves nothing: someone else\'s email is HELD', r10f.body.outcome === 'held' && !DB.vp_venues.some(function (v) { return v.name === 'Free On Top'; }), r10f.body);
  check('R2-S1: ...and nothing is mailed to that email', !sent.slice(s10f).some(function (m) { return JSON.stringify(m.to || '').indexOf('manager@victim.example') !== -1; }), sent.slice(s10f).map(function (m) { return m.to; }));
  var tk10f = tks()[tks().length - 1] || {};
  check('R2-S3: the hold ticket does NOT have that email as its contact (a help-desk reply can never go to it), HQ still reads it marked', !tk10f.contact_email && /NOT proven, already someone else/.test(tk10f.message || ''), [tk10f.contact_email, tk10f.message]);
  setup();
  var r10d = await freePlay({ venue: 'Unknown Mail Inn', mobile: person({ venue: 'Known Mobile Inn' }).mobile, email: 'never.seen@x.example' }, '10.70.10.5');
  check('M1: an email nobody has, beside a known proven mobile: made', r10d.body.outcome === 'made', r10d.body);

  section('11. REVIEW r1 M2: a reused login never starts the new venue\'s first month in the past');
  setup();
  var p11 = person({ venue: 'Old Login Inn' });
  p11.login.last_sign_in_at = new Date(Date.now() - 60 * 86400000).toISOString();
  var r11 = await freePlay({ venue: 'Fresh Month Inn', mobile: p11.mobile, email: 'p11@x.example' }, '10.70.11.1');
  var nv11 = DB.vp_venues.filter(function (x) { return x.name === 'Fresh Month Inn'; })[0] || {};
  var np11 = DB.vp_prospects.filter(function (x) { return x.venue_id === nv11.id; })[0] || {};
  var born11 = Date.now();
  if (!np11.created_at) np11.created_at = new Date(born11).toISOString();   // the column's own default, now()
  else born11 = Date.parse(np11.created_at);
  DB.vp_prospects.forEach(function (x) { if (!('first_signin_at' in x)) x.first_signin_at = null; if (!('cancelled_at' in x)) x.cancelled_at = null; });   // the columns migration 127 adds (null until set)
  check('the second venue is made, owned by the OLD login', r11.body.outcome === 'made' && DB.vp_venue_staff.some(function (x) { return x.venue_id === nv11.id && x.auth_user_id === p11.login.id; }), r11.body);
  var rf11 = globalThis.fetch;
  globalThis.fetch = function (u, o) { var m = /\/auth\/v1\/admin\/users\/([0-9a-f-]{36})/.exec(String(u)); if (m) return RS(200, AUTH.filter(function (x) { return x.id === m[1]; })[0] || {}); return rf11(u, o); };
  var sweepErr = null;
  try { await vpaProspectReminderSweep(ENV, Date.now()); } catch (e) { sweepErr = String(e && e.stack || e); }
  globalThis.fetch = rf11;
  var st11 = Date.parse(np11.first_signin_at || ''), en11 = Date.parse(np11.free_month_ends_at || '');
  check('M2: the sweep starts its month no earlier than the venue was made (not the old login\'s sign-in 60 days ago)', !sweepErr && isFinite(st11) && st11 >= born11 - 1000, [sweepErr, np11.first_signin_at, new Date(born11).toISOString()]);
  check('M2: ...so it runs its full length, ending about a month from now', isFinite(en11) && en11 - Date.now() > 27 * 86400000, np11.free_month_ends_at);

  section('12. t4 (was review r1 S1): two tabs, two venues, verified at once: BOTH are made, each its own account and ticket (no cap to count; the same-venue race is section 17)');
  setup();
  var p12 = person({ venue: 'Race One' });
  var ba = await call('/start/begin', VENUE({ venue: 'Race Two', mobile: p12.mobile, email: 'race@x.example' }), at('10.70.12.1')); var ca = lastCode();
  var bb = await call('/start/begin', VENUE({ venue: 'Race Three', mobile: p12.mobile, email: 'race@x.example' }), at('10.70.12.2')); var cb = lastCode();
  var both12 = [call('/start/verify', { start_id: ba.body.start_id, code: ca, kind: 'pub' }, at('10.70.12.3')), call('/start/verify', { start_id: bb.body.start_id, code: cb, kind: 'pub' }, at('10.70.12.4'))];
  var got12 = [await both12[0], await both12[1]];
  check('t4: both made, three accounts, one ticket each', got12.filter(function (x) { return x.body.outcome === 'made'; }).length === 2 && nAcc() === 3 && tks().length === 2, [got12.map(function (x) { return x.body.outcome; }), nAcc(), tks().length]);

  section('13. REVIEW r1 S2: earlier sign-ups count by their real account, once');
  setup();
  var p13 = person({ venue: 'Paid First', status: 'card_on_file', sub: 'sub_13', login: false, paused: '2026-11-01T00:00:00.000Z', monthEnds: '2026-10-31T13:59:59.000Z' });
  p13.f.contact_email = 'new.manager@x.example'; p13.f.mobile = '0400 111 222';   // its contacts handed to a new manager since
  DB.vp_signup_starts.push({ id: sv2id(9301), venue_name: 'Paid First', postcode: '4000', email: 'p13@x.example', mobile: '+61412666130', outcome: 'made', founding_id: p13.f.id, venue_id: p13.v.id, verified_at: '2026-10-01T00:00:00.000Z' });
  var r13 = await freePlay({ venue: 'Paid Second', mobile: '0412 666 130', email: 'p13@x.example' }, '10.70.13.1');
  check('S2: an earlier sign-up whose account is PAID never reads as "ran out with no card": the second is made', r13.body.outcome === 'made', [r13.body, (tks()[0] || {}).message]);
  setup();
  /* review r2 S2: the state the code CAN leave: a claim (made) whose account and venue were never written (both go in ONE patch). */
  var p13b = person({ venue: 'Ghost Inn' });
  DB.vp_signup_starts.push({ id: sv2id(9302), venue_name: 'Ghost Two', postcode: '4000', email: p13b.login.email, mobile: '+' + p13b.login.phone, outcome: 'made', founding_id: null, venue_id: null, verified_at: new Date(Date.now() - 3600000).toISOString() });
  var r13b = await freePlay({ venue: 'Real Two', mobile: p13b.mobile, email: p13b.login.email }, '10.70.13.2');
  check('R2-S2: an hour-old claim with nothing made is not a venue: their real second venue is made', r13b.body.outcome === 'made', [r13b.body, (tks()[0] || {}).message]);
  setup();
  var p13c = person({ venue: 'Busy Inn' });
  DB.vp_signup_starts.push({ id: sv2id(9303), venue_name: 'Other Tab', postcode: '4000', email: p13c.login.email, mobile: '+' + p13c.login.phone, outcome: 'made', founding_id: null, venue_id: null, verified_at: new Date(Date.now() - 60000).toISOString() });
  var r13c = await freePlay({ venue: 'This Tab', mobile: p13c.mobile, email: p13c.login.email }, '10.70.13.3');
  check('t4: a claim a minute old (another tab still making it) no longer holds anything: made', r13c.body.outcome === 'made', r13c.body);
  setup();
  var p13d = person({ venue: 'Reset Inn' });
  var b13 = await call('/start/begin', VENUE({ venue: 'Reset Two', mobile: p13d.mobile, email: 'reset@x.example' }), at('10.70.13.4')); var c13 = lastCode();
  FAIL['vp_prospects:GET'] = 1; FAIL['vp_signup_starts:PATCH'] = 1;
  var r13d = await call('/start/verify', { start_id: b13.body.start_id, code: c13, kind: 'pub' }, at('10.70.13.5'));
  FAIL['vp_prospects:GET'] = 0; FAIL['vp_signup_starts:PATCH'] = 0;
  var rf13 = DB.vp_admin_audit.filter(function (a) { return a.action === 'signup_start_reset_failed'; });
  check('R2-S2: the check fails AND the put-back fails: 503, nothing made, one audit row HQ can find', r13d.status === 503 && nVen() === 1 && rf13.length === 1 && rf13[0].target === 'signup_start:' + b13.body.start_id, [r13d.status, nVen(), rf13]);
  var r13e = await call('/start/verify', { start_id: b13.body.start_id, code: c13, kind: 'pub' }, at('10.70.13.6'));
  check('R2-S2: the same code again is told to TRY AGAIN, never "already dealt with" (no venue was made)', r13e.status === 503 && r13e.body.outcome !== 'done_before' && r13e.body.try_again === true, [r13e.status, r13e.body]);

  setup();
  /* review r3 S2: a start put back to pending after a blip, verified again an hour later, claims with a FRESH time. */
  var p13f = person({ venue: 'Fresh Claim Inn' });
  var b13f = await call('/start/begin', VENUE({ venue: 'Fresh Claim Two', mobile: p13f.mobile, email: 'fc@x.example' }), at('10.70.13.7'));
  var row13f = startRow('Fresh Claim Two');
  row13f.verified_at = new Date(Date.now() - 3600000).toISOString();   // its first verify, before the blip put it back
  var won13f = await vpsClaim(ENV, row13f, 'pending', 'made');
  var t13f = Date.parse(startRow('Fresh Claim Two').verified_at || '');
  check('R3-S2: the claim writes a fresh verify time (so the other tab counts it as in flight)', won13f === true && Date.now() - t13f < 60000, [won13f, startRow('Fresh Claim Two').verified_at]);
  DB.vp_signup_starts.push({ id: sv2id(9304), outcome: 'held_known', verified_at: '2026-12-07T00:00:00.000Z', venue_name: 'Held Inn', postcode: '4000', email: 'h@x.example', mobile: '+61412666400' });
  var hrow = startRow('Held Inn');
  await vpsClaim(ENV, hrow, 'held_known', 'approved');
  check('R3-S2: HQ\'s moves (held to approved) keep the code\'s own time', startRow('Held Inn').verified_at === '2026-12-07T00:00:00.000Z', startRow('Held Inn').verified_at);

  section('14. REVIEW r1 S3: never an HQ login or a banned one as the new venue\'s owner');
  setup();
  var p14 = person({ venue: 'HQ Person Inn' });
  DB.vp_platform_admins = [{ auth_user_id: p14.login.id, role: 'staff' }];
  var r14 = await freePlay({ venue: 'HQ Second', mobile: p14.mobile, email: 'hq14@x.example' }, '10.70.14.1');
  check('S3: the mobile signs in as an HQ login: held', r14.body.outcome === 'held' && /HQ login/.test((tks()[0] || {}).message || '') && nVen() === 1, [r14.body, (tks()[0] || {}).message]);
  setup();
  var p14b = person({ venue: 'Banned Inn' });
  p14b.login.banned_until = '2999-01-01T00:00:00Z';
  var r14b = await freePlay({ venue: 'Banned Second', mobile: p14b.mobile, email: 'b14@x.example' }, '10.70.14.2');
  check('S3: the mobile signs in as a banned login: held', r14b.body.outcome === 'held' && /banned/.test((tks()[0] || {}).message || '') && nVen() === 1, [r14b.body, (tks()[0] || {}).message]);
  setup();
  var p14c = person({ venue: 'HQ Blip Inn' });
  FAIL['vp_platform_admins:GET'] = 1;
  var r14c = await freePlay({ venue: 'HQ Blip Two', mobile: p14c.mobile, email: 'hb14@x.example' }, '10.70.14.3');
  FAIL['vp_platform_admins:GET'] = 0;
  check('S3: the HQ list will not answer: 503, nothing made, start back to pending', r14c.status === 503 && nVen() === 1 && startRow('HQ Blip Two').outcome === 'pending', [r14c.status, startRow('HQ Blip Two').outcome]);

  section('15. REVIEW r1 S4: a check ticket that cannot be written leaves a trace');
  setup();
  var p15 = person({ venue: 'Trace Inn' });
  FAIL['vp_help_tickets:POST'] = 1;
  var r15 = await freePlay({ venue: 'Trace Two', mobile: p15.mobile, email: 't15@x.example' }, '10.70.15.1');
  FAIL['vp_help_tickets:POST'] = 0;
  var tr = DB.vp_admin_audit.filter(function (a) { return a.action === 'signup_check_ticket_failed'; });
  check('S4: made, no ticket, and ONE audit row naming the sign-up and what we already had', r15.body.outcome === 'made' && tks().length === 0 && tr.length === 1 && tr[0].target === 'signup_start:' + startRow('Trace Two').id && /Trace Inn/.test(JSON.stringify(tr[0].detail)), [r15.body.outcome, tks().length, tr]);
  setup();
  var p15b = person({ venue: 'Ticket Inn' });
  var r15b = await freePlay({ venue: 'Ticket Two', mobile: p15b.mobile, email: 't15b@x.example' }, '10.70.15.2');
  check('S4: a ticket that WAS written is kept on the sign-up row (ticket_no)', r15b.body.outcome === 'made' && !!startRow('Ticket Two').ticket_no && startRow('Ticket Two').ticket_no === (tks()[0] || {}).ticket_no, [startRow('Ticket Two').ticket_no, (tks()[0] || {}).ticket_no]);

  section('16. t4: the holds that stay are still read where the count used to find the account');
  setup();
  /* A made start that only knows its VENUE (account id never written): its cancelled account still holds the next venue. */
  var p16 = person({ venue: 'Via Inn', status: 'cancelled', sub: 'sub_16', login: false });
  p16.f.contact_email = 'old.manager@x.example'; p16.f.mobile = '0400 111 333';
  DB.vp_signup_starts.push({ id: sv2id(9601), venue_name: 'Via Inn', postcode: '4000', email: 'p16@x.example', mobile: '+61412666160', outcome: 'made', founding_id: null, venue_id: p16.v.id, verified_at: '2026-10-01T00:00:00.000Z' });
  var r16 = await freePlay({ venue: 'Via Two', mobile: '0412 666 160', email: 'p16@x.example' }, '10.70.16.1');
  check('t4: an earlier sign-up known only by its venue, whose account was cancelled: the next venue is held', r16.body.outcome === 'held' && /cancelled/.test((tks()[0] || {}).message || ''), [r16.body, (tks()[0] || {}).message]);
  setup();
  /* A cancelled account the proven mobile's login OWNS, its row kept under other contacts: still held. */
  var p16b = person({ venue: 'Own Inn' });
  DB.venueplay_founding.push({ id: sv2id(9611), venue_name: 'Own Gone', contact_email: 'o@x.example', mobile: '0400 000 077', status: 'cancelled', created_at: '2026-12-01T00:00:00.000Z' });
  DB.vp_venues.push({ id: sv2id(9612), name: 'Own Gone', postcode: '4000', founding_id: sv2id(9611), status: 'active', slug: 'own-gone', join_code: 'TVOG1' });
  DB.vp_venue_staff.push({ venue_id: sv2id(9612), auth_user_id: p16b.login.id, role: 'owner' });
  var r16b = await freePlay({ venue: 'Own Two', mobile: p16b.mobile, email: 'o16b@x.example' }, '10.70.16.2');
  check('t4: a cancelled account owned by the mobile\'s login (kept under other contacts): the next venue is held', r16b.body.outcome === 'held' && /Own Gone is cancelled/.test((tks()[0] || {}).message || ''), [r16b.body, (tks()[0] || {}).message]);

  section('17. t4 review S1: two tabs, the SAME venue name and postcode, a known person: at most ONE made, never an account with no venue');
  setup();
  var p17 = person({ venue: 'Known Inn' });
  var ba17 = await call('/start/begin', VENUE({ venue: 'Same Arms', mobile: p17.mobile, email: 'same17@x.example' }), at('10.70.17.1')); var ca17 = lastCode();
  var bb17 = await call('/start/begin', VENUE({ venue: 'Same Arms', mobile: p17.mobile, email: 'same17@x.example' }), at('10.70.17.2')); var cb17 = lastCode();
  var q17 = [call('/start/verify', { start_id: ba17.body.start_id, code: ca17, kind: 'pub' }, at('10.70.17.3')), call('/start/verify', { start_id: bb17.body.start_id, code: cb17, kind: 'pub' }, at('10.70.17.4'))];
  var g17 = [await q17[0], await q17[1]];
  var same17 = DB.vp_venues.filter(function (x) { return x.name === 'Same Arms'; });
  check('S1 (r2): two tabs at the same moment: NEITHER is made (each sees the other\'s claim), both held for HQ; no account without a venue', g17.filter(function (x) { return x.body.outcome === 'held'; }).length === 2 && same17.length === 0 && nAcc() === 1 && nVen() === 1, [g17.map(function (x) { return x.body.outcome; }), same17.length, nAcc(), nVen()]);
  var tk17 = tks().filter(function (x) { return /Same Arms/.test(tTitle(x)) || /Same Arms/.test(x.message || ''); });
  check('S1 (r2): the held ticket tells HQ to REFUSE the duplicate (same venue name and postcode) and not to approve it here', tk17.length === 2 && tk17.every(function (x) { return /same venue name and postcode/.test(x.message || '') && /refuse/i.test(x.message || '') && !/approve it here/.test(x.message || ''); }), tk17.map(function (x) { return x.message; }));
  setup();
  /* The late order: the other tab (HIGHER start id) has passed its check and claimed, its account not written yet; this tab (LOWER id) claims now. */
  var p17L = person({ venue: 'Known Late' });
  var bL = await call('/start/begin', VENUE({ venue: 'Late Arms', mobile: p17L.mobile, email: 'late17@x.example' }), at('10.70.17.9')); var cL = lastCode();
  var mineL = startRow('Late Arms');
  DB.vp_signup_starts.push({ id: 'ffffffff-ffff-4fff-8fff-ffffffffffff', venue_name: 'Late Arms', venue_key: mineL.venue_key, postcode: mineL.postcode, email: 'late17@x.example', mobile: mineL.mobile, outcome: 'made', founding_id: null, venue_id: null, verified_at: new Date().toISOString() });
  var rL = await call('/start/verify', { start_id: bL.body.start_id, code: cL, kind: 'pub' }, at('10.70.17.10'));
  check('S1 (r2): the LOWER-id tab verifying after the higher-id tab claimed (no account yet) is HELD, never a second venue', rL.body.outcome === 'held' && DB.vp_venues.filter(function (x) { return x.name === 'Late Arms'; }).length === 0, [rL.body, nVen()]);

  setup();
  var p17b = person({ venue: 'Known Two' });
  var r17 = await freePlay({ venue: 'Again Arms', mobile: p17b.mobile, email: 'again17@x.example' }, '10.70.17.5');
  var r17b = await freePlay({ venue: 'Again Arms', mobile: p17b.mobile, email: 'again17@x.example' }, '10.70.17.6');
  check('S1: the same pub signing up again (earlier one already made) is held, not made twice', r17.body.outcome === 'made' && r17b.body.outcome === 'held' && DB.vp_venues.filter(function (x) { return x.name === 'Again Arms'; }).length === 1, [r17.body.outcome, r17b.body.outcome]);
  var tkA = tks().filter(function (x) { return /Again Arms/.test(tTitle(x)) && /same venue name and postcode/.test(x.message || ''); })[0] || {};
  check('S1 (r2): ...and its ticket says to refuse the duplicate', /refuse/i.test(tkA.message || '') && !/approve it here/.test(tkA.message || ''), tkA.message);
  setup();
  var p17M = person({ venue: 'Cancelled Gone', status: 'cancelled', sub: 'sub_17m' });
  var r17m = await freePlay({ venue: 'Other Gone', mobile: p17M.mobile, email: p17M.login.email }, '10.70.17.11');
  var tkM = tks()[0] || {};
  check('KEPT: every other hold keeps its wording (a cancelled account still says approve it here)', r17m.body.outcome === 'held' && /approve it here/.test(tkM.message || '') && !/same venue name and postcode/.test(tkM.message || ''), tkM.message);

  section('9. The rule is written where the next reader looks');
  check('t4: the cap constant is gone and nothing counts accounts against a limit', !/VPS_SECOND_VENUE_MAX/.test(WSRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '')) && !/this would be a third venue or more/.test(WSRC), '');
  check('the /start header says d9', /Dean d9 \(21 Dec 2026\): a person's SECOND venue gets its own first month/.test(WSRC), '');
}
suite().then(function () { print(''); print(bad ? (bad + ' of ' + ran + ' checks FAILED') : 'ALL ' + ran + ' CHECKS PASSED'); }, function (e) { print('CRASH ' + (e && e.stack || e)); print('1 of 1 checks FAILED'); });
