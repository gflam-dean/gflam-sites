/* "WE'VE SENT A NEW CODE" WHEN NONE WENT (full audit 20 Dec 2026, signups breaker, SHOULD 1).
   /start/resend answered { ok: true } whether or not a text went. Past the mobile's 3 an hour (begin + 2 resends), past 5 codes
   on one start, or with the SMS hook down, no text was sent, and the page still said "We've sent a new code." A publican on a slow
   network waited for a text that was never coming, and every later tap did the same. The host form already says
   "No new code just now" for this (vp-host-signup.js resendLater). Now the Worker says sent: true or false (only for a start
   that is still pending; a gone or unknown start answers exactly as before), and the page says so.
   Harness: tools/test-signup-abuse-10dec.js lines 1-167, word for word.
   Run from the repo root:  jsc tools/test-start-resend-honest-20dec.js */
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

async function suite() {
  section('1. the Worker says whether a text went');
  world2();
  var b = await call('/start/begin', VENUE({ mobile: '0412 555 001', email: 'p1@x.example' }), at('10.70.0.1'));
  var sid = b.body.start_id, r = [];
  for (var i = 0; i < 4; i++) r.push(await call('/start/resend', { start_id: sid }, at('10.70.0.' + (2 + i))));
  check('begin and two resends sent three texts', TEXTS.length === 3, TEXTS.length);
  check('resend 1 and 2 went: sent true', r[0].body.sent === true && r[1].body.sent === true, [r[0].body, r[1].body]);
  check('resend 3 (the mobile\'s third text this hour) did NOT go: ok but sent false', r[2].status === 200 && r[2].body.ok === true && r[2].body.sent === false, r[2].body);
  check('and no text went for it', TEXTS.length === 3, TEXTS.length);
  check('resend 4: still sent false', r[3].body.sent === false, r[3].body);
  world2();
  var gone = await call('/start/resend', { start_id: '00000000-0000-4000-8000-000000000000' }, at('10.70.1.1'));
  check('an unknown start answers exactly as before ({ ok: true }, nothing said about it)', gone.status === 200 && JSON.stringify(gone.body) === '{"ok":true}' && TEXTS.length === 0, gone.body);
  world2();
  HOOK_SENT = 0; HOOK_DAY_CAP = 1;
  var b2 = await call('/start/begin', VENUE({ mobile: '0412 555 002', email: 'p2@x.example' }), at('10.70.2.1'));
  var down = await call('/start/resend', { start_id: b2.body.start_id }, at('10.70.2.2'));
  check('the SMS hook refusing (its cap) is sent false, not "sent"', down.body.ok === true && down.body.sent === false, down.body);

  section('1b. a refused send leaves the earlier code working');
  world2(); HOOK_SENT = 0; HOOK_DAY_CAP = null;
  var b3 = await call('/start/begin', VENUE({ mobile: '0412 555 003', email: 'p3@x.example' }), at('10.70.3.1'));
  var first = lastCode(); HOOK_DAY_CAP = HOOK_SENT;
  var rr = await call('/start/resend', { start_id: b3.body.start_id }, at('10.70.3.2'));
  var okv = await call('/start/verify', { start_id: b3.body.start_id, code: first, kind: 'pub' }, at('10.70.3.3'));
  check('the hook refused the resend (sent false) and the earlier code still makes the account', rr.body.sent === false && okv.status === 200 && okv.body.outcome === 'made', [rr.body, okv.status, okv.body.outcome]);

  section('2. the page handler, RUN (the real resend function lifted from vp-start.js)');
  var P = readFile('venueplay/app/vp-start.js');
  var m = /  function resend\(\) \{[\s\S]*?\n  \}\n/.exec(P);
  check('the resend function is found in the page', !!m);
  function runPage(answer) {
    var shown = [], S = { id: 'x', resending: false, resentAt: 0 };
    var WORDS = { resent: 'SENT', resendLater: 'LATER', blip: 'BLIP' };
    var post = function () { return answer === 'throw' ? Promise.reject(new Error('net')) : Promise.resolve(answer); };
    var clearCode = function () {}, err = function (id, t) { shown.push(t); };
    var fn = new Function('S', 'WORDS', 'post', 'clearCode', 'err', 'Date', m[0] + '; return resend;')(S, WORDS, post, clearCode, err, Date);
    fn();
    return new Promise(function (res) { var n = 0; (function w() { if (shown.length || n++ > 50) res(shown[shown.length - 1]); else Promise.resolve().then(w); })(); });
  }
  check('a 429 (busy) shows the Worker\'s error words, never "sent"', (await runPage({ error: 'Too many tries from here. Please try again in an hour.', _status: 429 })) === 'Too many tries from here. Please try again in an hour.');
  check('a 429 with no words shows the try-again line, never "sent"', (await runPage({ _status: 429 })) === 'BLIP');
  check('sent false shows the "no new code just now" words', (await runPage({ ok: true, sent: false, _status: 200 })) === 'LATER');
  check('sent true shows "sent"', (await runPage({ ok: true, sent: true, _status: 200 })) === 'SENT');
  check('an answer from before this change (no sent field, 200) still shows "sent"', (await runPage({ ok: true, _status: 200 })) === 'SENT');
  check('a network failure shows the try-again line', (await runPage('throw')) === 'BLIP');
  check('the page has the host form\'s own words', /resendLater: "No new code just now\. Try later, or change your details to start again\."/.test(P));
}
suite().then(function () { print(''); print(bad ? (bad + ' of ' + ran + ' checks FAILED') : 'ALL ' + ran + ' CHECKS PASSED'); }, function (e) { print('CRASH ' + (e && e.stack || e)); print('1 of 1 checks FAILED'); });
