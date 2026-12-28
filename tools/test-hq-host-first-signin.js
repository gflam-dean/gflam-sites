/* A HOST HQ ADDED: THE WELCOME AND THE TERMS ON THEIR FIRST SIGN-IN, RUN (Dean, 17 Dec 2026; builds/hq-host-welcome-terms-17dec.md).
   HQ's Add host makes the login and the host account and sends nothing. Until now, when that host later used /host-signup,
   verify answered "already" and only signed them in: no welcome (vhsAccountReady), no Terms record from the page they used,
   no TV name seeded (vphBrandSeed). Runs the REAL billing Worker (tools/rig-billing-worker.js) through its REAL router, with
   the host sign-up suite's own fakes (Auth, the SMS hook, Mobile Message, Resend, the durable counter), cut from
   tools/test-host-signup-worker.js so the two suites model the same world:
     1. Add host sends nothing (no text, no email, no code), and HQ's words say what happens next;
     2. the host-signup "already" path: Terms recorded with the sign-up page's words, the welcome once, the TV name seeded;
     3. the app's text-code sign-in: the host page (terms_shown) does the same; the console's {} ask never does;
     4. never twice, never a self signed-up host, never a team host, never a host with a Terms record already;
     5. fail closed: a failed read or count sends nothing, and the next sign-in asks for the Terms again.
   Run from the repo root:  jsc tools/test-hq-host-first-signin.js */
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
var HQ_MAIL = [];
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
var F7_UNDO = null, GL = [], GL_FAIL = false, PUTS = [], USER_READ_DOWN = false;
var TEXTS = [], AUTH = [], HITS = {}, AUTH_FAIL = 0, MISSING235 = false, HOST_WRITE_FAIL = false, HOST_POSTS = 0;
var rigFetch = globalThis.fetch;
function RS(st, b) { return Promise.resolve({ ok: st < 300, status: st, json: function () { return Promise.resolve(b); }, text: function () { return Promise.resolve(JSON.stringify(b)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  /* HQ's NEW HOST email (17 Dec 2026, host-alerts, vphNewHostTell) goes to HQ's inbox, never to the host: kept apart in
     HQ_MAIL so every check below still counts only what the HOST is sent (tools/test-host-signup-worker.js checks HQ's own). */
  if (u.indexOf('api.resend.com') !== -1) { var em0 = JSON.parse(opts.body);
    if ((em0.to || [])[0] === 'hello@venueplay.com.au' && /NEW HOST/.test(em0.subject || '')) { HQ_MAIL.push(em0); return RS(200, { id: 'em' }); } }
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
  /* ONE CODE, THEN IN (12 Dec 2026): Auth's generate_link (it sends nothing; GL records each ask, GL_FAIL answers 500), one
     login read by id and the admin update (PUT) that puts an email on a login (an address another login has is refused, as
     Auth refuses it). */
  if (u.indexOf('/auth/v1/admin/generate_link') !== -1) {
    var gb = JSON.parse(opts.body); GL.push(gb);
    if (GL_FAIL) return RS(500, {});
    return RS(200, { properties: { hashed_token: 'hashedtoken' + ('0000' + GL.length).slice(-4) + 'abcdef0123456789', verification_type: 'magiclink' } });
  }
  var oneU = /\/auth\/v1\/admin\/users\/([0-9a-fA-F-]{36})/.exec(u);
  if (oneU) {
    var hitU = AUTH.filter(function (x) { return x.id === oneU[1]; })[0];
    if (method === 'PUT') { var pb = JSON.parse(opts.body); PUTS.push({ id: oneU[1], body: pb });
      if (!hitU) return RS(404, {});
      if (pb.email && AUTH.some(function (x) { return x.id !== hitU.id && String(x.email || '').toLowerCase() === String(pb.email).toLowerCase(); })) return RS(422, { msg: 'A user with this email address has already been registered', error_code: 'email_exists' });
      if (pb.email) hitU.email = pb.email; if (pb.email_confirm) hitU.email_confirmed = true; return RS(200, hitU); }
    if (USER_READ_DOWN) return RS(503, {});
    return hitU ? RS(200, hitU) : RS(404, { msg: 'not found' });
  }
  if (u.indexOf('/auth/v1/admin/users') !== -1) {
    if (AUTH_FAIL > 0 && method === 'GET') { AUTH_FAIL--; return RS(503, {}); }
    if (method === 'POST' && AUTH.some(function (x) { return x.phone && x.phone === String(JSON.parse(opts.body).phone || '').replace('+', ''); })) return RS(422, { msg: 'Phone number already registered by another user', error_code: 'phone_exists' });   // Auth's own unique phone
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
  HIT_DOWN = null; LIVE_READ_DOWN = false; TS_MODE = null; TS_CALLS = 0; TS_SIGNAL = null; LOOKS = []; WINDOWS = {}; ENV.TURNSTILE_SECRET = 'ts'; ENV.TURNSTILE_SITEKEY = 'site'; delete ENV.HELP_LIMIT_SALT; DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; TEXTS = []; AUTH = []; HITS = {}; AUTH_FAIL = 0; LOGS = []; STRIPE_HIT = 0; MISSING235 = false; HOST_WRITE_FAIL = false; HOST_POSTS = 0; GL = []; GL_FAIL = false; PUTS = []; USER_READ_DOWN = false;
  ['vp_platform_admins', 'vp_host_accounts', 'vp_host_events', 'vp_admin_audit', 'vp_help_tickets', 'vp_venues', 'vp_venue_staff', 'venueplay_founding', 'vp_players', 'vp_prospects', 'vp_signup_starts', 'vp_help_limits'].forEach(function (t) { DB[t] = []; });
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
function four(o) { return Object.assign({ name: 'Sam Host', mobile: '0412 345 678', business: 'Rock Trivia', email: 'Sam@RockTrivia.example', turnstile: 'human', terms: true }, o || {}); }   // terms: the page's tick (row 719), sent once ticked
function lastCode() { return TEXTS.length ? TEXTS[TEXTS.length - 1].body.sms.otp : null; }
function hosts() { return DB.vp_host_accounts; }
function audit(a) { return DB.vp_admin_audit.filter(function (r) { return r.action === a; }); }

vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };
/* One GET that will not answer: DOWN_RE matched against the URL (the host account read by id with its src, only). */
var DOWN_RE = null, fetch0 = globalThis.fetch;
globalThis.fetch = function (url, opts) { if (DOWN_RE && ((opts && opts.method) || 'GET') === 'GET' && DOWN_RE.test(String(url))) return RS(503, {}); return fetch0(url, opts); };   // a bearer token IS the login id here (as host-plan.test.js)
var ADMIN = 'b0000000-0000-4000-8000-000000000001';
function world2(o) {
  world(); o = o || {}; DOWN_RE = null;
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, role: 'owner', label: 'Dean' }];
  DB.vp_host_brands = []; DB.vp_host_team = []; DB.vp_host_venues = []; DB.vp_host_bills = [];
}
/* A page with a session for this login: the login signed in, so Auth has a last_sign_in_at (set once, now, if it has none). */
function asLogin(id) { AUTH.forEach(function (u) { if (u.id === id && !u.last_sign_in_at) u.last_sign_in_at = new Date(Date.now()).toISOString(); }); return Object.assign(NET(), { Authorization: 'Bearer ' + id }); }
function terms() { return DB.vp_host_events.filter(function (e) { return e.action === 'host_terms_accepted'; }); }
function brands(uid) { return DB.vp_host_brands.filter(function (b) { return b.auth_user_id === uid; }); }
function hqHost() { return hosts().filter(function (h) { return h.src === 'hq'; })[0]; }
async function hqAdd(o) {   // Auth stamps a new login's created_at, as Auth does
  try { return await call('/admin/host-plan/host-add', Object.assign({ contact_name: 'Hana Host', trading_name: 'Hana Quiz', mobile: '0412 345 678', email: 'hana@hanaquiz.example' }, o || {}), asLogin(ADMIN)); }
  finally {
    AUTH.forEach(function (u) { if (!u.created_at) u.created_at = new Date(Date.now()).toISOString(); });
    /* DATE-SCAN SAFE (17 Dec 2026): a host HQ adds in these checks is a NEW host, made after the release cut-off, whatever the
       machine clock says. The checks that need an older host set created_at themselves after this. */
    var h = hqHost(); if (h && (!h.created_at || h.created_at < '2026-12-17T00:00:00Z')) h.created_at = '2026-12-17T01:00:00Z';
    if (h) AUTH.forEach(function (u) { if (u.id === h.auth_user_id && u.created_at < '2026-12-17T00:00:00Z') u.created_at = '2026-12-17T01:00:00Z'; });
  }
}
async function signupAgain(o) {
  var b = await call('/host-signup/begin', four(o)); var v = await call('/host-signup/verify', { start_id: b.body.start_id, code: lastCode() });
  return v;
}
function welcomes() { return { texts: MM.length, mails: sent.length, ledger: audit('host_signup_ready_sent').length }; }

async function main() {
  section('1. HQ Add host sends nothing, and its words say what happens next');
  world2();
  var add = await hqAdd();
  check('Add host makes the host (Setting up, src hq) and its login, and sends NOTHING: no text, no email, no code, no Terms record, no ledger row',
    add.status === 200 && !!hqHost() && hqHost().status === 'pending' && AUTH.length === 1 && MM.length === 0 && sent.length === 0 && TEXTS.length === 0 && terms().length === 0 && audit('host_signup_ready_sent').length === 0, [add, welcomes()]);
  var HQJS = readFile('venueplay/app/vp-hosts-hq.js');
  check('HQ\'s success words for a new host: "Nothing is sent yet. When they sign in the first time they get the welcome and accept the Terms."',
    HQJS.indexOf('(j.already ? "Nothing was sent to them." : "Nothing is sent yet. When they sign in the first time they get the welcome and accept the Terms.")') >= 0, null);

  section('2. The host-signup "already" path: Terms (the sign-up page\'s words), the welcome once, the TV name');
  var KW = function (name) { var m = new RegExp('\\nconst ' + name + " = '([^']*)';").exec(readFile('venueplay-backend/worker/venueplay-api-FULL.js')); return m ? m[1] : null; };
  var SW = KW('VPH_TERMS_SIGNUP_WORDS'), PW = KW('VPH_TERMS_PAGE_WORDS');
  var v1 = await signupAgain({ business: 'Typed Name', email: 'typed@other.example' });
  var t1 = terms(), d1 = t1[0] && t1[0].detail, uid = hqHost().auth_user_id;
  check('outcome already, and ONE Terms record: source hq_added, where signup_page, the sign-up page\'s words word for word, by the host\'s own login',
    v1.body.outcome === 'already' && t1.length === 1 && d1 && d1.source === 'hq_added' && d1.where === 'signup_page' && d1.words === SW && t1[0].actor === uid, [v1.body, t1]);
  check('the welcome: ONE text to the mobile the code proved, ONE email to the address HQ recorded (not the one typed), ONE ledger row on the login',
    MM.length === 1 && MM[0].to === '+61412345678' && sent.length === 1 && (sent[0].to || [])[0] === 'hana@hanaquiz.example' && sent[0].subject === 'Welcome to venueplay'
    && audit('host_signup_ready_sent').length === 1 && audit('host_signup_ready_sent')[0].target === 'login:' + uid, [MM, sent.map(function (m) { return m.to; })]);
  check('the text names the business HQ recorded (Hana Quiz), never the one typed on the form', /for Hana Quiz\./.test(MM[0] && MM[0].message) && !/Typed Name/.test(JSON.stringify(MM) + JSON.stringify(sent)), MM[0]);
  check('the TV name seeded from HQ\'s business name, once', brands(uid).length === 1 && brands(uid)[0].name === 'Hana Quiz', DB.vp_host_brands);
  var v1b = await signupAgain();
  check('signing up again: already, NO second text, email, Terms record or ledger row', v1b.body.outcome === 'already' && MM.length === 1 && sent.length === 1 && terms().length === 1 && audit('host_signup_ready_sent').length === 1, [v1b.body, welcomes()]);
  var me1 = await call('/host-plan/me', { terms_shown: true }, asLogin(uid));
  check('...and their host page after it: loads, NO second welcome or Terms record', me1.status === 200 && MM.length === 1 && sent.length === 1 && terms().length === 1, [me1.status, welcomes()]);

  world2(); await hqAdd({ email: '' });
  var v2 = await signupAgain({ email: 'typed@other.example' });
  check('HQ recorded no email: the welcome email goes to the address they typed on the form, the text to the proven mobile', v2.body.outcome === 'already' && MM.length === 1 && sent.length === 1 && (sent[0].to || [])[0] === 'typed@other.example', sent.map(function (m) { return m.to; }));

  section('3. The app\'s text-code sign-in: the host page records the Terms and sends the welcome; the console\'s ask never does');
  world2(); await hqAdd(); uid = hqHost().auth_user_id;
  var ask = await call('/host-plan/me', {}, asLogin(uid));
  check('the console\'s "is this a host?" ask ({}): a host, and NOTHING sent, no Terms record (it shows no Terms words)', ask.status === 200 && ask.body.host && MM.length === 0 && sent.length === 0 && terms().length === 0, [ask.status, welcomes()]);
  var me3 = await call('/host-plan/me', { terms_shown: true }, asLogin(uid));
  var t3 = terms();
  check('the host page (terms_shown): ONE Terms record with the host page\'s words (where host_page, source hq_added)',
    me3.status === 200 && t3.length === 1 && t3[0].detail.where === 'host_page' && t3[0].detail.source === 'hq_added' && t3[0].detail.words === PW, t3);
  check('...the welcome once: the text to the mobile the login proved (read from Auth), the email to HQ\'s address', MM.length === 1 && MM[0].to === '+61412345678' && sent.length === 1 && (sent[0].to || [])[0] === 'hana@hanaquiz.example', [MM, sent.map(function (m) { return m.to; })]);
  check('...the TV name seeded, and the page shows it on that same load', brands(uid).length === 1 && me3.body.brand && me3.body.brand.name === 'Hana Quiz', me3.body.brand);
  await call('/host-plan/me', { terms_shown: true }, asLogin(uid)); await call('/host-plan/me', {}, asLogin(uid));
  var v3 = await signupAgain();
  check('every load after, and a host-signup after it: NO second welcome, Terms record or TV name', MM.length === 1 && sent.length === 1 && terms().length === 1 && brands(uid).length === 1 && v3.body.outcome === 'already', welcomes());
  world2(); await hqAdd(); uid = hqHost().auth_user_id;
  var both = await Promise.all([call('/host-plan/me', { terms_shown: true }, asLogin(uid)), call('/host-plan/me', { terms_shown: true }, asLogin(uid))]);
  check('two host page loads AT ONCE (two tabs): both load, ONE text and ONE email between them (the once-per-login count)', both.every(function (r) { return r.status === 200; }) && MM.length === 1 && sent.length === 1, welcomes());

  section('4. Never a self signed-up host, never a team host, never a host with a Terms record already');
  world2();
  var s4 = await signupAgain();
  check('a self sign-up: made, its own welcome once (as before)', s4.body.outcome === 'made' && MM.length === 1 && sent.length === 1, welcomes());
  var s4b = await signupAgain(); var s4uid = hosts()[0].auth_user_id; await call('/host-plan/me', { terms_shown: true }, asLogin(s4uid));
  check('...signing up again and its host page: NO second welcome, ONE Terms record (signup_page)', s4b.body.outcome === 'already' && MM.length === 1 && sent.length === 1 && terms().length === 1 && terms()[0].detail.where === 'signup_page', [welcomes(), terms()]);
  world2(); var s4c = await signupAgain(); s4uid = hosts()[0].auth_user_id; DB.vp_host_events = DB.vp_host_events.filter(function (e) { return e.action !== 'host_terms_accepted'; }); MM = []; sent.length = 0;
  await call('/host-plan/me', { terms_shown: true }, asLogin(s4uid)); await signupAgain();
  check('a self sign-up whose Terms record is missing: the host page records it, and still NO welcome (not an HQ host)', s4c.body.outcome === 'made' && terms().length === 1 && MM.length === 0 && sent.length === 0, [welcomes(), terms()]);
  world2(); await hqAdd(); uid = hqHost().auth_user_id;
  DB.vp_host_events.push({ id: 'e-old', host_id: hqHost().id, action: 'host_terms_accepted', detail: { accepted_at: '2026-12-05T01:00:00Z', source: 'hq_added', where: 'host_page' }, at: '2026-12-05T01:00:00Z' });
  var v4 = await signupAgain(); await call('/host-plan/me', { terms_shown: true }, asLogin(uid));   // host-signup FIRST: never signed in, so only the Terms record stops it
  check('an HQ host with a Terms record already (on the host page since 3 Dec): NO welcome now, by the host page or by host-signup', v4.body.outcome === 'already' && MM.length === 0 && sent.length === 0 && terms().length === 1, welcomes());
  world2(); await hqAdd(); var owner = hqHost();
  var TEAM = 'a0000000-0000-4000-8000-0000000000aa';
  AUTH.push({ id: TEAM, email: '', phone: '61498765432' });
  DB.vp_host_team.push({ id: 't1', host_id: owner.id, auth_user_id: TEAM, display_name: 'Tia', mobile: '0498 765 432', venue_ids: [], staff_made: [], can_see_bills: false, can_remove_venues: false, created_at: '2026-12-10T00:00:00Z' });
  var tm = await call('/host-plan/me', { terms_shown: true }, asLogin(TEAM));
  check('a TEAM host\'s host page: loads as a team host, NOTHING sent, no Terms record, no TV name (unchanged)', tm.status === 200 && tm.body.me && tm.body.me.role === 'team' && MM.length === 0 && sent.length === 0 && terms().length === 0 && DB.vp_host_brands.length === 0, [tm.status, tm.body.me, welcomes()]);

  section('5. Fail closed: a failed read or count sends nothing; the next sign-in asks for the Terms again');
  world2(); await hqAdd(); FAIL['vp_host_events:GET'] = 1;
  var f1 = await signupAgain();
  check('the Terms record cannot be read: already (signed in as before), NOTHING sent, NO Terms record, no TV name', f1.body.outcome === 'already' && MM.length === 0 && sent.length === 0 && terms().length === 0 && DB.vp_host_brands.length === 0, [f1.body, welcomes()]);
  var f1b = await signupAgain();
  check('...the next sign-in records the Terms and sends the welcome once', f1b.body.outcome === 'already' && terms().length === 1 && MM.length === 1 && sent.length === 1, welcomes());
  world2(); await hqAdd(); FAIL['vp_host_events:POST'] = 1;
  var f2 = await signupAgain();
  check('the Terms record will not write: NOTHING sent; the next sign-in records it and sends', f2.body.outcome === 'already' && terms().length === 0 && MM.length === 0 && sent.length === 0, welcomes());
  await signupAgain();
  check('...(the next one)', terms().length === 1 && MM.length === 1 && sent.length === 1, welcomes());
  world2(); await hqAdd(); DOWN_RE = /vp_host_accounts\?id=eq\.[^&]*&select=id,auth_user_id,trading_name,contact_name,status,src/;
  var f3 = await signupAgain(); DOWN_RE = null;
  check('the host account cannot be read by id: already (signed in as before), no welcome, no Terms record, no TV name', f3.body.outcome === 'already' && MM.length === 0 && sent.length === 0 && terms().length === 0 && DB.vp_host_brands.length === 0, [f3.body, welcomes()]);
  world2(); await hqAdd(); DOWN_RE = /vp_host_accounts\?id=eq\.[^&]*&select=email,created_at&limit=1/;
  var f3b = await signupAgain(); DOWN_RE = null;
  check('HQ\'s email for the host cannot be read: the Terms are recorded, NOTHING sent (never a guess at the address)', f3b.body.outcome === 'already' && terms().length === 1 && MM.length === 0 && sent.length === 0, welcomes());
  world2(); await hqAdd(); HIT_DOWN = /^hqw:/;
  var f4 = await signupAgain();
  check('the once-per-login count will not answer: the Terms are recorded, NOTHING sent (no count, no welcome)', f4.body.outcome === 'already' && terms().length === 1 && MM.length === 0 && sent.length === 0, welcomes());
  world2(); await hqAdd(); AUDIT_READ_DOWN = true;
  await signupAgain();
  check('the welcome ledger cannot be read: NOTHING sent (vhsAccountReady fails closed)', terms().length === 1 && MM.length === 0 && sent.length === 0, welcomes());
  world2(); await hqAdd(); uid = hqHost().auth_user_id; USER_READ_DOWN = true;
  var f5 = await call('/host-plan/me', { terms_shown: true }, asLogin(uid));
  check('the app path, the login cannot be read from Auth: the page loads, NOTHING sent', f5.status === 200 && MM.length === 0 && sent.length === 0, [f5.status, welcomes()]);
  world2(); await hqAdd(); FAIL['vp_host_events:GET'] = 1; uid = hqHost().auth_user_id;
  var f6 = await call('/host-plan/me', { terms_shown: true }, asLogin(uid));
  check('the app path, the Terms cannot be read: the page loads, NOTHING sent, no record', f6.status === 200 && MM.length === 0 && sent.length === 0 && terms().length === 0, [f6.status, welcomes()]);
  var f6b = await call('/host-plan/me', { terms_shown: true }, asLogin(uid));
  check('...the next host page load records the Terms and sends the welcome once', f6b.status === 200 && terms().length === 1 && MM.length === 1 && sent.length === 1, welcomes());

  section('6. Only a NEW host on its FIRST sign-in (review 17 Dec, MUST W-1): an older HQ host or a login that signed in before gets its Terms, never a welcome');
  var KC = KW('VPH_HQ_WELCOME_FROM');
  check('the cut-off is the release day (midnight 17 Dec Brisbane)', KC === '2026-12-16T14:00:00Z', KC);
  world2(); await hqAdd(); hqHost().created_at = '2026-12-01T00:00:00Z'; uid = hqHost().auth_user_id;
  var o1 = await call('/host-plan/me', { terms_shown: true }, asLogin(uid));
  check('an HQ host made BEFORE the release day (live for weeks, no Terms record): the host page records the Terms, and NOTHING is sent',
    o1.status === 200 && terms().length === 1 && terms()[0].detail.where === 'host_page' && MM.length === 0 && sent.length === 0, [o1.status, welcomes(), terms().length]);
  world2(); await hqAdd(); hqHost().created_at = '2026-12-16T13:59:59Z';
  var o2 = await signupAgain();
  check('...one second before the cut-off, on host-signup: the Terms recorded (signup_page), NOTHING sent', o2.body.outcome === 'already' && terms().length === 1 && MM.length === 0 && sent.length === 0, welcomes());
  world2(); await hqAdd(); delete hqHost().created_at;
  await signupAgain();
  check('...a host with no made date (an older row): never welcomed', terms().length === 1 && MM.length === 0 && sent.length === 0, welcomes());
  world2(); await hqAdd(); AUTH[0].created_at = '2026-11-01T00:00:00Z'; uid = hqHost().auth_user_id;
  await call('/host-plan/me', { terms_shown: true }, asLogin(uid)); await signupAgain();
  check('a NEW host on a login from before it (HQ reused a login that signs in already): the Terms recorded, NOTHING sent', terms().length === 1 && MM.length === 0 && sent.length === 0, welcomes());
  world2(); await hqAdd(); AUTH[0].last_sign_in_at = new Date(Date.now() - 2 * 86400000).toISOString();
  await signupAgain();
  check('a new host who has signed in before (by the app, two days ago), first on host-signup now: the Terms recorded, NOTHING sent', terms().length === 1 && MM.length === 0 && sent.length === 0, welcomes());
  world2(); await hqAdd(); uid = hqHost().auth_user_id; AUTH[0].last_sign_in_at = new Date(Date.now() - 2 * 86400000).toISOString();
  await call('/host-plan/me', { terms_shown: true }, asLogin(uid));
  check('...the same host opening the host page on a two day old sign-in: the Terms recorded, NOTHING sent', terms().length === 1 && MM.length === 0 && sent.length === 0, welcomes());
  world2(); await hqAdd(); uid = hqHost().auth_user_id; AUTH[0].last_sign_in_at = new Date(Date.now() - 50 * 60000).toISOString();
  await call('/host-plan/me', { terms_shown: true }, asLogin(uid));
  check('...and on a sign-in 50 minutes old (inside the hour): welcomed once, as a first sign-in', terms().length === 1 && MM.length === 1 && sent.length === 1, welcomes());
  world2();
  var SELF = 'a0000000-0000-4000-8000-0000000000ee', now6 = new Date(Date.now()).toISOString();
  AUTH.push({ id: SELF, email: '', phone: '61411222333', created_at: now6 });
  DB.vp_host_accounts.push({ id: 'h-self-old', auth_user_id: SELF, trading_name: 'Self Quiz', contact_name: 'Sol', email: 'sol@selfquiz.example', mobile: '0411 222 333', status: 'active', src: 'hosts', created_at: now6 });
  var o7 = await call('/host-plan/me', { terms_shown: true }, asLogin(SELF));
  check('SHOULD W-2: a self sign-up with NO Terms record and NO welcome ledger row (a sign-up before 27 Nov): the host page records the Terms, NOTHING sent (the src guard alone stops it)',
    o7.status === 200 && terms().length === 1 && MM.length === 0 && sent.length === 0 && DB.vp_host_brands.length === 0, [o7.status, welcomes()]);
  world2();
  AUTH.push({ id: SELF, email: '', phone: '61412345678', created_at: now6 });
  DB.vp_host_accounts.push({ id: 'h-self-old', auth_user_id: SELF, trading_name: 'Self Quiz', contact_name: 'Sol', email: 'sol@selfquiz.example', mobile: '0412 345 678', status: 'active', src: 'hosts', created_at: now6 });
  var o8 = await signupAgain();
  check('...the same self sign-up on host-signup (already): NO Terms record from this path and NOTHING sent (as before this change)', o8.body.outcome === 'already' && terms().length === 0 && MM.length === 0 && sent.length === 0, [o8.body, welcomes()]);
  var LOGS_ALL = LOGS.join('\n');
  check('no log line carries the mobile or an email address', !/412345678|hanaquiz\.example|other\.example/.test(LOGS_ALL), LOGS_ALL.slice(0, 400));
  check('no em dash and lowercase venueplay in the new HQ words', !/\u2014/.test('Nothing is sent yet. When they sign in the first time they get the welcome and accept the Terms.') && !/VenuePlay|Venueplay/.test(HQJS.slice(HQJS.indexOf('Nothing is sent yet'), HQJS.indexOf('Nothing is sent yet') + 120)));

  print('');
  if (bad) print(bad + ' of ' + ran + ' checks FAILED'); else print('ALL ' + ran + ' CHECKS PASSED');
}
main().catch(function (e) { print('CRASH ' + (e && e.stack || e)); });
