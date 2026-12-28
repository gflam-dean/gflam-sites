/* HOST SIGN-UP, THE WORKER ROUTES, RUN (INBOX 854/973, 30 Nov 2026; builds/host-signup-design-30nov.md, slice S2).
   Runs the REAL billing Worker (tools/rig-billing-worker.js) through its REAL router against the rig's fake database (with
   migration 235's vp_host_accounts and its UNIQUE auth_user_id modelled), a fake Auth and a fake SMS hook:
     1. switched off by default: every route 503 "not switched on", nothing made or sent;
     2. begin: what is checked, the honeypot, the bot check, the limits, the code texted to the mobile typed;
     3. verify: the signed start (a changed byte refused), a wrong code, five tries, ten minutes, a NEW phone login (no email on
        it), a login a venue already made REUSED, already a host, a double tap = one host account, the write failing (held for
        HQ with a ticket), migration 235 not run;
     4. the card step is a contract only (no Stripe call); privacy (no number or code in a log or the audit).
   Run from the repo root:  jsc tools/test-host-signup-worker.js */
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
var F7_UNDO = null, GL = [], GL_FAIL = false, PUTS = [], USER_READ_DOWN = false;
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
/* HQ's NEW HOST email (17 Dec 2026, vphNewHostTell) goes to HQ's inbox, not to the host: the checks on what the HOST is sent
   count everything else (mine()), and section 9 checks HQ's own email. */
function hqMail() { return sent.filter(function (m) { return (m.to || [])[0] === 'hello@venueplay.com.au' && /NEW HOST/.test(m.subject || ''); }); }
function mine() { return sent.filter(function (m) { return hqMail().indexOf(m) < 0; }); }

async function main() {
  section('1. Switched off by default: nothing made, nothing sent');
  world(false);
  var routes = ['/host-signup/begin', '/host-signup/resend', '/host-signup/verify', '/host-signup/card'];
  var offs = [];
  for (var i = 0; i < routes.length; i++) offs.push(await call(routes[i], four({ start_id: 'x', code: '123456' })));
  check('HOST_SIGNUP unset: every route answers 503 off with the hello@ words', offs.every(function (r) { return r.status === 503 && r.body.off === true && /not switched on just yet\. Email hello@venueplay\.com\.au/.test(r.body.error); }), offs);
  check('and nothing was written, texted or logged in', hosts().length === 0 && TEXTS.length === 0 && AUTH.length === 0 && DB.vp_admin_audit.length === 0);
  world('yes');
  check('only the word on switches it (yes is still off)', (await call('/host-signup/begin', four())).status === 503 && TEXTS.length === 0);
  world(); delete ENV.SEND_SMS_HOOK_URL;
  check('on, but no SMS hook settings: still off (no code could be sent)', (await call('/host-signup/begin', four())).status === 503 && TEXTS.length === 0);
  world(); MISSING235 = true;
  var nm = await call('/host-signup/begin', four());
  check('on, but migration 235 not run: 503 off, no text sent', nm.status === 503 && nm.body.off === true && TEXTS.length === 0, nm);
  world(); FAIL['vp_host_accounts:GET'] = 1;
  var bl = await call('/host-signup/begin', four());
  check('the host table will not answer: 503 try again, no text sent (not read as "not run")', bl.status === 503 && !bl.body.off && TEXTS.length === 0, bl);

  section('1b. THE SWITCH ORDER, ENFORCED: HOST_SIGNUP on needs the host plan on (VPH_HOST_PLAN exactly 1), or no code and no welcome');
  function ans1(r) { return r.status + ' ' + JSON.stringify(r.body); }
  world(false);
  var offAll = []; for (var i1 = 0; i1 < routes.length; i1++) offAll.push(ans1(await call(routes[i1], four({ start_id: 'x', code: '123456' }))));
  var planVals = [undefined, '', '0', 'true', 'on', '1 ', ' 1', 'yes'];
  var planOut = [];
  for (var pv = 0; pv < planVals.length; pv++) {
    world(); if (planVals[pv] === undefined) delete ENV.VPH_HOST_PLAN; else ENV.VPH_HOST_PLAN = planVals[pv];
    var got = []; for (var i2 = 0; i2 < routes.length; i2++) got.push(ans1(await call(routes[i2], four({ start_id: 'x', code: '123456' }))));
    planOut.push({ plan: planVals[pv] === undefined ? 'unset' : planVals[pv], same: JSON.stringify(got) === JSON.stringify(offAll), texts: TEXTS.length, mm: MM.length, mails: sent.length, hosts: hosts().length, auth: AUTH.length, hits: Object.keys(HITS).length, ts: TS_CALLS });
  }
  check('HOST_SIGNUP on but the plan unset, blank, 0, true, on, "1 ", " 1" or yes: begin, resend, verify and card answer byte for byte the same 503 off as HOST_SIGNUP off',
    planOut.every(function (x) { return x.same; }) && /^503 /.test(offAll[0]), planOut);
  check('and nothing happens: no code texted, no welcome text, no welcome email, no login or host made, no counter touched, Cloudflare not asked',
    planOut.every(function (x) { return x.texts === 0 && x.mm === 0 && x.mails === 0 && x.hosts === 0 && x.auth === 0 && x.hits === 0 && x.ts === 0; }), planOut);
  world(); var sb = await call('/host-signup/begin', four()), sbCode = lastCode(); delete ENV.VPH_HOST_PLAN;
  var sv = await call('/host-signup/verify', { start_id: sb.body.start_id, code: sbCode }), sr = await call('/host-signup/resend', { start_id: sb.body.start_id });
  check('the plan switched off after a code went: the right code is refused with the off answer, Send it again too; no host, no login, NO welcome email or text',
    ans1(sv) === offAll[2] && ans1(sr) === offAll[1] && hosts().length === 0 && AUTH.length === 0 && MM.length === 0 && sent.length === 0 && TEXTS.length === 1, [ans1(sv), ans1(sr), hosts().length, MM.length, sent.length]);
  world(); var bb1 = await call('/host-signup/begin', four()), bv1 = await call('/host-signup/verify', { start_id: bb1.body.start_id, code: lastCode() });
  check('both on (HOST_SIGNUP on, VPH_HOST_PLAN exactly 1): it works, one host made, the welcome email and text go', bb1.status === 200 && bv1.body.outcome === 'made' && hosts().length === 1 && MM.length === 1 && mine().length === 1, [bb1, bv1.body]);

  section('2. Begin: what is checked, the honeypot, the bot check, the limits, nothing written');
  world();
  var cases = [[{ name: '' }, 'name'], [{ mobile: '07 5228 3667' }, 'mobile'], [{ mobile: '12' }, 'mobile'], [{ business: '  ' }, 'business'], [{ email: 'nope' }, 'email'], [{ email: 'a,b@c.example' }, 'email']];
  var fr = [];
  for (var c = 0; c < cases.length; c++) fr.push(await call('/host-signup/begin', four(cases[c][0])));
  check('a blank name, a landline, a short number, a blank business, a bad email or one with a comma: 400 naming the field', fr.every(function (r, k) { return r.status === 400 && r.body.field === cases[k][1]; }) && TEXTS.length === 0, fr);
  var hp = await call('/host-signup/begin', four({ website: 'http://spam.example' }));
  check('the honeypot filled: answered as if it worked, nothing texted', hp.status === 200 && hp.body.ok && TEXTS.length === 0, hp);
  var tsr = await call('/host-signup/begin', four({ turnstile: 'robot' }));
  check('the bot check switched on and failed: 403, nothing texted', tsr.status === 403 && tsr.body.bot === true && TEXTS.length === 0, tsr);
  var tsok = await call('/host-signup/begin', four({ turnstile: 'human' }));
  check('the bot check passed: a code is texted', tsok.status === 200 && TEXTS.length === 1, tsok);
  world();
  var ok1 = await call('/host-signup/begin', four({ src: 'cold_email' }));
  check('one code texted to the mobile typed (as +614) through the SMS hook', ok1.status === 200 && TEXTS.length === 1 && TEXTS[0].body.user.phone === '+61412345678' && /^\d{6}$/.test(lastCode()), TEXTS);
  check('begin writes NOTHING to the database (the start is the signed token the page holds)', hosts().length === 0 && DB.vp_admin_audit.length === 0 && DB.vp_signup_starts.length === 0 && AUTH.length === 0);
  check('the start id never carries the code', typeof ok1.body.start_id === 'string' && ok1.body.start_id.indexOf(lastCode()) === -1 && atob(ok1.body.start_id.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')).indexOf(lastCode()) === -1);
  world();
  var lim = []; for (var k2 = 0; k2 < 4; k2++) lim.push((await call('/host-signup/begin', four())).status);
  check('three codes an hour per mobile, the fourth is 429', JSON.stringify(lim) === '[200,200,200,429]', lim);
  world();
  var net = { 'cf-connecting-ip': '10.9.9.9' }, nl = [];
  for (var k3 = 0; k3 < 9; k3++) nl.push((await call('/host-signup/begin', four({ mobile: '04000001' + ('0' + k3).slice(-2) }), net)).status);
  // 10 Dec 2026 (break test #3): codes per network are capped at VHS_CODES_PER_NET_HOUR (3) before the whole door, under the 8 starts.
  check('three codes an hour per network (break test 10 Dec), the fourth and on are 429', nl.slice(0, 3).every(function (s) { return s === 200; }) && nl.slice(3).every(function (s) { return s === 429; }), nl);

  world();
  AUTH.push({ id: 'a0000000-0000-4000-8000-00000000babe', email: 'owner@pub.example', phone: '61412345678', last_sign_in_at: '2026-11-01T00:00:00Z' });
  var kn = await call('/host-signup/begin', four()), unk = await call('/host-signup/begin', four({ mobile: '0400 999 111' }));
  function bare(r) { var b = {}; Object.keys(r.body).sort().forEach(function (k) { b[k] = k === 'start_id' ? (typeof r.body[k]) : r.body[k]; }); return r.status + ' ' + JSON.stringify(b); }
  check('ENUMERATION (review 30 Nov, SHOULD 4): begin answers a mobile WITH a login and one without byte for byte the same (bar the start id), and looks nothing up',
    bare(kn) === bare(unk) && bare(kn) === '200 {"ok":true,"start_id":"string"}' && TEXTS.length === 2, [bare(kn), bare(unk)]);

  section('2c. The bot check is REQUIRED on this door (review 30 Nov, fix round 2 MUST A): no secret = off, Cloudflare down = refused');
  var LATER429 = '429 ' + JSON.stringify({ error: 'We can\'t send a code just now. Please try again later.', later: true });
  function ans(r) { return r.status + ' ' + JSON.stringify(r.body); }
  world(false);
  var offBegin = await call('/host-signup/begin', four()), offResend = await call('/host-signup/resend', { start_id: 'x' });
  world(); delete ENV.TURNSTILE_SECRET;
  var nsB = await call('/host-signup/begin', four()), nsR = await call('/host-signup/resend', { start_id: 'x' });
  check('HOST_SIGNUP on but NO TURNSTILE_SECRET: begin and resend answer byte for byte the same 503 off as HOST_SIGNUP off',
    ans(nsB) === ans(offBegin) && ans(nsR) === ans(offResend) && nsB.status === 503 && nsB.body.off === true, [ans(nsB), ans(offBegin), ans(nsR), ans(offResend)]);
  check('and with no side effects: nothing texted, NO counter touched (not even the per-network one), Cloudflare not asked', TEXTS.length === 0 && Object.keys(HITS).length === 0 && TS_CALLS === 0, [TEXTS.length, HITS, TS_CALLS]);
  world(); var gb = await call('/host-signup/begin', four()), gtok = gb.body.start_id; delete ENV.TURNSTILE_SECRET;
  var nsR2 = await call('/host-signup/resend', { start_id: gtok });
  check('the secret taken away after a begin: Send it again on a REAL start is off too, nothing texted', ans(nsR2) === ans(offResend) && TEXTS.length === 1, [ans(nsR2), TEXTS.length]);
  world(); ENV.TURNSTILE_SECRET = '   ';
  check('a secret of only spaces counts as unset (off)', ans(await call('/host-signup/begin', four())) === ans(offBegin) && TEXTS.length === 0);
  world(); delete ENV.TURNSTILE_SITEKEY;
  var nkB = await call('/host-signup/begin', four()), nkR = await call('/host-signup/resend', { start_id: 'x' });
  check('the secret set but NO TURNSTILE_SITEKEY (the page would show no widget, so every begin would be the 403 with no box): begin and resend answer byte for byte the same 503 off as HOST_SIGNUP off (review fix round 2 SHOULD 1)',
    ans(nkB) === ans(offBegin) && ans(nkR) === ans(offResend) && nkB.status === 503, [ans(nkB), ans(nkR)]);
  check('and with no side effects: nothing texted, no counter touched, Cloudflare not asked', TEXTS.length === 0 && Object.keys(HITS).length === 0 && TS_CALLS === 0, [TEXTS.length, HITS, TS_CALLS]);
  world(); ENV.TURNSTILE_SITEKEY = '  ';
  check('a site key of only spaces counts as unset (off)', ans(await call('/host-signup/begin', four())) === ans(offBegin) && TEXTS.length === 0);
  var tsDown = [];
  var modes = ['http', 'throw', 'junk', 'hang'];
  for (var tm = 0; tm < modes.length; tm++) {
    world(); TS_MODE = modes[tm];
    if (modes[tm] === 'hang') AbortSignal = { timeout: function (ms) { return { waitMs: ms }; } };
    var rr = await call('/host-signup/begin', four({ mobile: '0400 555 00' + tm }));
    if (modes[tm] === 'hang') { var waited = TS_SIGNAL && TS_SIGNAL.waitMs; delete globalThis.AbortSignal; }
    tsDown.push({ a: ans(rr), texts: TEXTS.length, caps: Object.keys(HITS).filter(function (k) { return /^hstart:(all|m:day):|^hsl:/.test(k); }).length, calls: TS_CALLS });
  }
  check('Cloudflare errors (500), the call throws, a reply with no yes/no, or no answer in time: REFUSED with the one try-again-later 429, nothing texted, no code cap spent',
    tsDown.every(function (x) { return x.a === LATER429 && x.texts === 0 && x.caps === 0 && x.calls === 1; }), tsDown);
  check('the wait is a real timeout on the call (AbortSignal.timeout, at most 5 seconds)', waited > 0 && waited <= 5000, waited);
  world(); var nt = await call('/host-signup/begin', four({ turnstile: '' }));
  check('no token from the page: 403 the bot words, nothing texted', nt.status === 403 && nt.body.bot === true && TEXTS.length === 0, nt);
  var WS = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  var hts = WS.slice(WS.indexOf('async function helpTurnstile('), WS.indexOf('function helpRandomToken('));
  check('the shared helpTurnstile is NOT changed (other forms still skip without a secret and pass on a Cloudflare outage)',
    /if \(!env\.TURNSTILE_SECRET\) return \{ ok: true, skipped: true \};/.test(hts) && (hts.match(/return \{ ok: true, unchecked: true \};/g) || []).length === 2, hts.slice(0, 300));
  var vb = WS.slice(WS.indexOf('async function vhsBegin('), WS.indexOf('/* THE HOST ACCOUNT (migration 235)'));
  check('the host sign-up door calls only the strict check (vhsTurnstile), never helpTurnstile', vb.indexOf('vhsTurnstile(') !== -1 && vb.indexOf('helpTurnstile(') === -1, vb.length);

  section('2b. The text caps (review 30 Nov, MUST 1): a day per mobile, the whole door an hour and a day, failing closed, one answer for all');
  var WSRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  function K(n) { var m = new RegExp('\\nconst ' + n + ' = (\\d+);').exec(WSRC); return m ? +m[1] : NaN; }
  var VHS_CODES_PER_MOBILE_DAY = K('VHS_CODES_PER_MOBILE_DAY'), VHS_CODES_ALL_HOUR = K('VHS_CODES_ALL_HOUR'), VHS_CODES_ALL_DAY = K('VHS_CODES_ALL_DAY');
  var VHS_WORDS = { later: 'We can\'t send a code just now. Please try again later.' };
  function nextHour() { Object.keys(HITS).forEach(function (k) { if (/^start:m:|^ip:|^hstart:ip/.test(k) || k.indexOf(':ip:') !== -1) delete HITS[k]; }); }
  world();
  var dl = [];
  for (var d1 = 0; d1 < 3; d1++) dl.push((await call('/host-signup/begin', four())).status);
  nextHour();
  for (var d2 = 0; d2 < 3; d2++) dl.push((await call('/host-signup/begin', four())).status);
  var capDay = await call('/host-signup/begin', four());
  check('five codes a DAY per mobile even across hours (3 + 2), the sixth refused 429 with the try-again-later words, nothing texted',
    VHS_CODES_PER_MOBILE_DAY === 5 && JSON.stringify(dl) === '[200,200,200,200,200,429]' && TEXTS.length === 5 && capDay.status === 429 && capDay.body.error === VHS_WORDS.later, [dl, TEXTS.length, capDay]);
  var rsDay = await call('/host-signup/resend', { start_id: 'x' });
  var lastTok = null; world();
  var bt = await call('/host-signup/begin', four()); lastTok = bt.body.start_id;
  HITS[Object.keys(HITS).filter(function (k) { return k.indexOf('hstart:m:day:') === 0; })[0]] = VHS_CODES_PER_MOBILE_DAY;
  var rsCap = await call('/host-signup/resend', { start_id: lastTok });
  check('Send it again past the day cap: the same quiet ok, no new start, nothing texted', rsCap.status === 200 && rsCap.body.ok && !rsCap.body.start_id && TEXTS.length === 1, [rsCap, TEXTS.length]);
  world(); HITS['hstart:all:hour'] = VHS_CODES_ALL_HOUR;
  var capHour = await call('/host-signup/begin', four({ mobile: '0400 111 222' }));
  check('the whole door has sent VHS_CODES_ALL_HOUR codes this hour: a fresh mobile on a fresh network is refused, nothing texted', capHour.status === 429 && TEXTS.length === 0 && VHS_CODES_ALL_HOUR > 0 && VHS_CODES_ALL_HOUR <= 60, capHour);
  world(); HITS['hstart:all:day'] = VHS_CODES_ALL_DAY;
  var capAll = await call('/host-signup/begin', four({ mobile: '0400 111 223' }));
  check('the whole door has sent VHS_CODES_ALL_DAY codes today: refused, nothing texted', capAll.status === 429 && TEXTS.length === 0 && VHS_CODES_ALL_DAY >= VHS_CODES_ALL_HOUR && VHS_CODES_ALL_DAY <= 200, capAll);
  function doorTickets() { return DB.vp_help_tickets.filter(function (t) { return /Host sign-up door shut/.test(t.subject); }); }
  check('HQ ALERT (review fix round 2 SHOULD): the door\'s day cap refusing files ONE help-desk ticket saying the door is shut (no mobile in it)',
    doorTickets().length === 1 && /day/.test(doorTickets()[0].message) && !/0400|111 223|61400/.test(JSON.stringify(doorTickets())), DB.vp_help_tickets);
  var capAll2 = await call('/host-signup/begin', four({ mobile: '0400 111 225' }));
  check('a second refusal the same day: the same 429 answer, still ONE ticket', capAll2.status === 429 && JSON.stringify(capAll2.body) === JSON.stringify(capAll.body) && doorTickets().length === 1, [capAll2, doorTickets().length]);
  world(); HITS['hstart:all:hour'] = VHS_CODES_ALL_HOUR; FAIL['vp_help_tickets:POST'] = 1;
  var capT1 = await call('/host-signup/begin', four({ mobile: '0400 111 226' })), capT2 = await call('/host-signup/begin', four({ mobile: '0400 111 227' }));
  check('the hour cap: the alert ticket cannot be written: the answer is the same 429, and the next refusal files it (the once-a-day slot spent only after the ticket)',
    capT1.status === 429 && JSON.stringify(capT1.body) === JSON.stringify(capT2.body) && doorTickets().length === 1 && /hour/.test(doorTickets()[0].message), [capT1, doorTickets()]);
  world(); for (var pm = 0; pm < 4; pm++) await call('/host-signup/begin', four());
  check('one mobile over ITS OWN cap files no door ticket (only the whole door shutting does)', doorTickets().length === 0, DB.vp_help_tickets);
  world(); HIT_DOWN = /^hstart:/;
  var down = await call('/host-signup/begin', four({ mobile: '0400 111 224' }));
  check('the durable counter will not answer: FAILS CLOSED (refused, nothing texted), not one instance\'s memory', down.status === 429 && TEXTS.length === 0, down);
  world(); var capHr = null; for (var h4 = 0; h4 < 4; h4++) capHr = await call('/host-signup/begin', four());
  world(); AUTH.push({ id: 'a0000000-0000-4000-8000-00000000f00d', email: 'host@pub.example', phone: '61412345678' }); HITS['hstart:all:hour'] = VHS_CODES_ALL_HOUR;
  var capKnown = await call('/host-signup/begin', four());
  var answers = [capHr, capDay, capHour, capAll, down, capKnown].map(function (r) { return r.status + ' ' + JSON.stringify(r.body); });
  check('ONE answer for every cap (an hour per mobile, a day per mobile, the door\'s hour and day, the counter down) and for a mobile WITH a login: byte for byte the same, so a cap says nothing about a number',
    answers.every(function (a) { return a === answers[0]; }) && answers[0] === '429 ' + JSON.stringify({ error: VHS_WORDS.later, later: true }), answers);

  function hex(b) { var o = ''; for (var i = 0; i < b.length; i++) o += ('0' + b[i].toString(16)).slice(-2); return o; }
  var bareKey = hex(fnv(new TextEncoder().encode('m|+61412345678'), 1)).slice(0, 32);   // the rig's SHA-256 of the mobile, no secret
  async function mobileKeys(salt) {
    world(); if (salt) ENV.HELP_LIMIT_SALT = salt; HOST_WRITE_FAIL = true;
    var mb = await call('/host-signup/begin', four()); await call('/host-signup/verify', { start_id: mb.body.start_id, code: lastCode() });
    return Object.keys(HITS).filter(function (k) { return /^(hstart:m:day:|hsl:|hsh:)/.test(k); }).sort();
  }
  var ka = await mobileKeys('salt-a'), kb = await mobileKeys('salt-b'), kn = await mobileKeys(null);
  check('the per-mobile keys host sign-up owns (day cap, live marker, one ticket) are an HMAC under HELP_LIMIT_SALT, never the bare hash of the mobile (review fix round 2 SHOULD)',
    ka.length === 3 && kb.length === 3 && ka.every(function (k) { return k.indexOf(bareKey) === -1; }) && kn.every(function (k) { return k.indexOf(bareKey) === -1; }) && ka.join() !== kb.join(), [bareKey, ka, kb]);
  check('the hourly per-mobile key stays /start\'s own start:m: (shared on purpose, /start unchanged)', Object.keys(HITS).some(function (k) { return k === 'start:m:' + bareKey; }), Object.keys(HITS));

  section('3. Verify: the signed start, the code, the phone login, the host account');
  world();
  var b1 = await call('/host-signup/begin', four({ src: 'cold_email' })), tok = b1.body.start_id;
  var parts = tok.split('.'), pay = JSON.parse(atob(parts[0].replace(/-/g, '+').replace(/_/g, '/')));
  pay.m = '+61499999999';
  var forged = btoa(JSON.stringify(pay)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') + '.' + parts[1];
  var fg = await call('/host-signup/verify', { start_id: forged, code: lastCode() });
  check('a start rewritten to another mobile (the same code, the old signature) is refused as gone', fg.status === 410 && AUTH.length === 0 && hosts().length === 0, fg);
  var wrong = await call('/host-signup/verify', { start_id: tok, code: '000000' === lastCode() ? '111111' : '000000' });
  check('a wrong code: 400, nothing made', wrong.status === 400 && AUTH.length === 0 && hosts().length === 0, wrong);
  var v1 = await call('/host-signup/verify', { start_id: tok, code: lastCode() });
  check('the right code: made, with the business, the last 3 digits and the text-code sign-in for that mobile', v1.status === 200 && v1.body.outcome === 'made' && v1.body.business === 'Rock Trivia' && v1.body.mobile_end === '678' && v1.body.signin_url === '/app/?signin=sms#m=0412345678', v1);
  check('ONE new phone login: made with the mobile confirmed and no email (the email goes on after, under vhsSignIn\'s rules: section 3c)', AUTH.length === 1 && AUTH[0].body.phone === '+61412345678' && AUTH[0].body.phone_confirm === true && !AUTH[0].body.email && AUTH[0].body.user_metadata.host_signup === true, AUTH[0]);
  var h1 = hosts()[0];
  check('ONE host account in 235\'s shape: that login, trading name, contact name, email lower case, mobile, pending, the source, plan OFF', hosts().length === 1 && h1.auth_user_id === AUTH[0].id && h1.trading_name === 'Rock Trivia' && h1.contact_name === 'Sam Host' && h1.email === 'sam@rocktrivia.example' && h1.mobile === '+61412345678' && h1.status === 'pending' && h1.src === 'cold_email' && !('plan_on' in h1) && !('billing_mode' in h1), h1);
  check('no venue, no staff row, no founding row, no player row, no Stripe call', DB.vp_venues.length === 0 && DB.vp_venue_staff.length === 0 && DB.venueplay_founding.length === 0 && DB.vp_players.length === 0 && stripeCalls.length === 0 && STRIPE_HIT === 0);
  var au = audit('host_signup_made'), ev = DB.vp_host_events.filter(function (e) { return e.action !== 'host_terms_accepted' && e.action !== 'host_brand_seeded' && e.action !== 'host_new_told'; });   // HQ's NEW HOST row: section 9   // the Terms record has its own section (6); the TV name seed is checked next
  check('one audit row on login:<id> and one signup event on the host trail, last 3 digits only (no mobile, email or code)', au.length === 1 && au[0].target === 'login:' + AUTH[0].id && au[0].detail.to_last3 === '678' && ev.length === 1 && ev[0].action === 'signup' && ev[0].host_id === h1.id && JSON.stringify([au, ev]).indexOf('412345678') === -1 && JSON.stringify([au, ev]).indexOf('rocktrivia') === -1, [au, ev]);
  var brand = (DB.vp_host_brands || []).filter(function (r) { return r.auth_user_id === AUTH[0].id; });
  check('NEVER ASK TWICE (Dean, 12 Dec 2026): the business typed on the form is the host\'s name on the TV from sign-up (vp_host_brands), so the host page never shows an empty box to type it again',
    brand.length === 1 && brand[0].name === 'Rock Trivia' && DB.vp_host_events.filter(function (e) { return e.action === 'host_brand_seeded' && e.detail && e.detail.via === 'signup'; }).length === 1, [brand, DB.vp_host_events]);
  var again = await call('/host-signup/verify', { start_id: tok, code: lastCode() });
  check('the same code again (a double tap, a second tab): already, ONE host account, ONE login', again.body.outcome === 'already' && hosts().length === 1 && AUTH.length === 1, again);

  world();
  AUTH.push({ id: 'a0000000-0000-4000-8000-00000000beef', email: 'owner@pub.example', phone: '61412345678' });   // a host a venue already added
  var b2 = await call('/host-signup/begin', four()), t2 = b2.body.start_id, c2 = lastCode();
  var re = await call('/host-signup/verify', { start_id: t2, code: c2 });
  check('a login a venue already made for this mobile is REUSED: no second login, the host account on it', re.body.outcome === 'made' && AUTH.length === 1 && hosts()[0].auth_user_id === 'a0000000-0000-4000-8000-00000000beef', re);
  var b3 = await call('/host-signup/begin', four()), al = await call('/host-signup/verify', { start_id: b3.body.start_id, code: lastCode() });
  check('signing up again on a host login: already, with the sign-in for that mobile, no second account (not even tried)', al.body.outcome === 'already' && al.body.signin_url === '/app/?signin=sms#m=0412345678' && hosts().length === 1 && HOST_POSTS === 1, [al, HOST_POSTS]);
  /* NEVER OVERWRITE (12 Dec 2026, main): a login that already has a TV name (its owner set it on Account > People, or the
     host on its page) keeps it when it signs up as a host: the seed only ever makes a card, never renames one. */
  world();
  AUTH.push({ id: 'a0000000-0000-4000-8000-00000000beee', email: 'owner@pub.example', phone: '61412345678' });
  DB.vp_host_brands = [{ auth_user_id: 'a0000000-0000-4000-8000-00000000beee', name: 'Paddo Quiz', logo_url: 'https://cdn.example/paddo.png' }];
  var bk = await call('/host-signup/begin', four()), vk = await call('/host-signup/verify', { start_id: bk.body.start_id, code: lastCode() });
  var keep = DB.vp_host_brands.filter(function (r) { return r.auth_user_id === 'a0000000-0000-4000-8000-00000000beee'; });
  check('NEVER OVERWRITE: a reused login that already has a TV name keeps it ("Paddo Quiz" and its logo), never renamed to the business typed (Rock Trivia), and no seed event',
    vk.body.outcome === 'made' && keep.length === 1 && keep[0].name === 'Paddo Quiz' && keep[0].logo_url === 'https://cdn.example/paddo.png'
    && !DB.vp_host_events.some(function (e) { return e.action === 'host_brand_seeded'; }), [vk.body, keep, DB.vp_host_events]);
  world();
  var bs = await call('/host-signup/begin', four({ src: 'evil' })); await call('/host-signup/verify', { start_id: bs.body.start_id, code: lastCode() });
  check('an unknown ?src= is kept as hosts', hosts().length === 1 && hosts()[0].src === 'hosts', hosts());
  world();
  var bf = await call('/host-signup/begin', four({ status: 'active', plan_on: true, billing_mode: 'stripe', bill_day: 1, auth_user_id: 'a0000000-0000-4000-8000-0000000000ff', trading_name: 'Forged', notes: 'x' }));
  await call('/host-signup/verify', { start_id: bf.body.start_id, code: lastCode(), status: 'active', plan_on: true });
  var hf = hosts()[0];
  check('SECURITY (review 30 Nov): a forged body (status active, plan_on true, billing fields, another login, another name) still lands pending, plan untouched, on the proven login, with the typed business',
    hosts().length === 1 && hf.status === 'pending' && !('plan_on' in hf) && !('billing_mode' in hf) && !('bill_day' in hf) && !('notes' in hf) && hf.auth_user_id === AUTH[AUTH.length - 1].id && hf.trading_name === 'Rock Trivia', hf);
  check('SECURITY: the host account insert names only the seven sign-up fields (no plan, billing or status from anywhere but the literal pending)',
    /await vpaInsert\(env, VHS_HOSTS, \{ auth_user_id: authUserId, trading_name: p\.b, contact_name: p\.nm, email: p\.e,\n\s+mobile: p\.m, status: 'pending', src: p\.s \|\| 'hosts' \}\)/.test(readFile('venueplay-backend/worker/venueplay-api-FULL.js')));
  world();
  var b4 = await call('/host-signup/begin', four()), c4 = lastCode();
  AUTH.push({ id: 'a0000000-0000-4000-8000-00000000cafe', email: '', phone: '61412345678' });
  DB.vp_host_accounts.push({ id: 'h-other', auth_user_id: 'a0000000-0000-4000-8000-00000000cafe', trading_name: 'Made by the other tab' });
  var race = await call('/host-signup/verify', { start_id: b4.body.start_id, code: c4 });
  check('the other tab won the race: already, still ONE host account for the login', race.body.outcome === 'already' && hosts().length === 1, race);
  world();
  var bL = await call('/host-signup/begin', four({ name: 'N'.repeat(100), business: 'B'.repeat(100) })), vL = await call('/host-signup/verify', { start_id: bL.body.start_id, code: lastCode() });
  check('THE WORKER\'S OWN 80 (235\'s lengths, review 2 Dec): a 100-letter name and a 100-letter business land as their first 80 (whatever the page boxes allow)',
    vL.body.outcome === 'made' && hosts().length === 1 && hosts()[0].contact_name === 'N'.repeat(80) && hosts()[0].trading_name === 'B'.repeat(80), [vL.body, hosts()[0]]);

  world(); HOST_WRITE_FAIL = true;
  var b5 = await call('/host-signup/begin', four()), hr = await call('/host-signup/verify', { start_id: b5.body.start_id, code: lastCode() });
  check('the host account write fails: held for HQ ("we\'ll get you set up"), ONE sales ticket with what they typed, the reason never shown', hr.body.outcome === 'held' && /usually within a business day/.test(hr.body.message) && DB.vp_help_tickets.length === 1 && /Host sign-up to finish: Rock Trivia/.test(DB.vp_help_tickets[0].subject) && /could not be written/.test(DB.vp_help_tickets[0].message) && !/boom|500/.test(JSON.stringify(hr.body)), [hr, DB.vp_help_tickets]);
  var hNotes = (DB.vp_help_ticket_notes || []).filter(function (n) { return DB.vp_help_tickets[0] && n.ticket_id === DB.vp_help_tickets[0].id; });
  check('HELD AFTER THE LOGIN WAS MADE (review 2 Dec (b), fix 1 MUST 1): HQ is told in ONE internal note (kind note, never the ticket message) that this phone already has a login Add host reuses and that they may meet the staff message; nothing of it in what the host is shown',
    DB.vp_help_tickets.length === 1 && hNotes.length === 1 && hNotes[0].kind === 'note' && hNotes[0].author === 'Host sign-up' && hNotes[0].body === 'This phone already has a login: HQ Add host reuses it. Until then they may sign in and see the staff message.'
    && !/already has a login|staff message/.test(DB.vp_help_tickets[0].message) && !/already has a login|staff message/.test(JSON.stringify(hr.body)), [hNotes, DB.vp_help_tickets[0] && DB.vp_help_tickets[0].message, hr.body]);
  var hThread = DB.vp_help_tickets[0] ? await helpThreadFor(ENV, DB.vp_help_tickets[0]) : [];
  /* The held ticket's title "Host sign-up to finish: " is on HELP_STAFF_TITLES (help desk staff text, release v8), so
     helpThreadFor quotes NO message of it to the host: the ticket message is our words to HQ, never "<host> wrote:".
     The look is real: the ticket is staff-titled AND its message is there to quote (Name: Sam Host). */
  check('and the thread every HQ reply quotes to the host (helpThreadFor) carries NO message for this staff-titled ticket (our hold words are never quoted as theirs), and NOT that note line either',
    !!DB.vp_help_tickets[0] && helpStaffWrote(DB.vp_help_tickets[0]) && /Name: Sam Host/.test(DB.vp_help_tickets[0].message)
    && hThread.length === 0 && !/Name: Sam Host|could not be written/.test(JSON.stringify(hThread)) && !/already has a login|staff message/.test(JSON.stringify(hThread)), [hThread, DB.vp_help_tickets[0] && DB.vp_help_tickets[0].subject]);
  var hr2 = [];
  for (var hx = 0; hx < 3; hx++) hr2.push((await call('/host-signup/verify', { start_id: b5.body.start_id, code: lastCode() })).body.outcome);
  var b5b = await call('/host-signup/begin', four()); hr2.push((await call('/host-signup/verify', { start_id: b5b.body.start_id, code: lastCode() })).body.outcome);
  check('the held start replayed three times and a fresh start the same day: every answer held, still ONE ticket and one help-desk announce (review SHOULD 5)',
    JSON.stringify(hr2) === '["held","held","held","held"]' && DB.vp_help_tickets.length === 1, [hr2, DB.vp_help_tickets.length]);
  function hshSpent() { return Object.keys(HITS).filter(function (k) { return k.indexOf('hsh:') === 0; }).reduce(function (n, k) { return n + HITS[k]; }, 0); }
  world(); HOST_WRITE_FAIL = true; FAIL['vp_help_tickets:POST'] = 1;
  var tb = await call('/host-signup/begin', four()), tc = lastCode();
  var tf = await call('/host-signup/verify', { start_id: tb.body.start_id, code: tc });
  check('ORDER (review fix round 2, MUST B): the ticket cannot be written: NOT told "we\'ll get you set up" but the try-again words (503), no ticket, and the day\'s one-ticket slot NOT spent',
    tf.status === 503 && tf.body.outcome !== 'held' && !/set up, usually/.test(JSON.stringify(tf.body)) && /try again/i.test(tf.body.error || '') && DB.vp_help_tickets.length === 0 && hshSpent() === 0, [tf, DB.vp_help_tickets.length, hshSpent()]);
  var tf2 = await call('/host-signup/verify', { start_id: tb.body.start_id, code: tc });
  check('their next try (the ticket store back) files the ONE ticket, says held, and only then spends the slot', tf2.body.outcome === 'held' && DB.vp_help_tickets.length === 1 && hshSpent() === 1, [tf2, DB.vp_help_tickets.length, hshSpent()]);
  var tf3 = await call('/host-signup/verify', { start_id: tb.body.start_id, code: tc });
  check('and a replay after that: held, still ONE ticket (the slot was only LOOKED at first, a negative limit that counts nothing)', tf3.body.outcome === 'held' && DB.vp_help_tickets.length === 1 && hshSpent() === 1 && LOOKS.filter(function (k) { return k.indexOf('hsh:') === 0; }).length === 3, [tf3, DB.vp_help_tickets.length, LOOKS]);
  world(); HOST_WRITE_FAIL = true; HIT_DOWN = /^hsh:/;
  var td = await call('/host-signup/begin', four()), tdv = await call('/host-signup/verify', { start_id: td.body.start_id, code: lastCode() });
  check('the slot cannot be looked at: the ticket is filed anyway (two tickets beat none) and the host is told held', tdv.body.outcome === 'held' && DB.vp_help_tickets.length === 1, [tdv, DB.vp_help_tickets.length]);
  world(); HOST_WRITE_FAIL = true; FAIL['vp_help_ticket_notes:POST'] = 1;
  var tn = await call('/host-signup/begin', four()), tnv = await call('/host-signup/verify', { start_id: tn.body.start_id, code: lastCode() });
  var tnLog = LOGS.filter(function (l) { return l === '[host-signup] hold note not made'; });
  check('THE NOTE CANNOT BE WRITTEN (re-review 2 Dec SHOULD): exactly ONE log line "[host-signup] hold note not made" (no ids, no phone, no error text), and the answer is unchanged: the same status and body as the held answer, ONE ticket, no note',
    tnLog.length === 1 && LOGS.filter(function (l) { return /hold note/.test(l); }).length === 1 && tnv.status === hr.status && JSON.stringify(tnv.body) === JSON.stringify(hr.body)
    && DB.vp_help_tickets.length === 1 && (DB.vp_help_ticket_notes || []).length === 0, [LOGS, tnv, hr]);
  world();
  var b6 = await call('/host-signup/begin', four()), c6 = lastCode(); MISSING235 = true;
  var hm = await call('/host-signup/verify', { start_id: b6.body.start_id, code: c6 });
  check('235 gone between begin and verify: 503 off, NO login made for nothing, no ticket', hm.status === 503 && hm.body.off === true && AUTH.length === 0 && DB.vp_help_tickets.length === 0, hm);
  world(); var b7 = await call('/host-signup/begin', four()), c7 = lastCode(); AUTH_FAIL = 1;
  var af = await call('/host-signup/verify', { start_id: b7.body.start_id, code: c7 });
  check('Auth will not answer the login read: 503, nothing made (fails closed)', af.status === 503 && AUTH.length === 0 && hosts().length === 0, af);
  var af2 = await call('/host-signup/verify', { start_id: b7.body.start_id, code: c7 });
  check('and the same code then works once Auth answers', af2.body.outcome === 'made', af2);

  world();
  var b8 = await call('/host-signup/begin', four()), c8 = lastCode(), tries = [];
  for (var t = 0; t < 4; t++) tries.push((await call('/host-signup/verify', { start_id: b8.body.start_id, code: c8 === '999999' ? '888888' : '999999' })).status);
  var fifth = await call('/host-signup/verify', { start_id: b8.body.start_id, code: c8 });
  var b9 = await call('/host-signup/begin', four({ mobile: '0400 000 333' })), c9 = lastCode(), t9 = [];
  for (var t2b = 0; t2b < 5; t2b++) t9.push((await call('/host-signup/verify', { start_id: b9.body.start_id, code: c9 === '999999' ? '888888' : '999999' })).status);
  var sixth = await call('/host-signup/verify', { start_id: b9.body.start_id, code: c9 });
  check('five tries per start: four wrong then the right one works; five wrong then the right one is 410 gone', JSON.stringify(tries) === '[400,400,400,400]' && fifth.body.outcome === 'made' && JSON.stringify(t9) === '[400,400,400,400,400]' && sixth.status === 410, [tries, fifth, t9, sixth]);
  var hsvKeys = Object.keys(WINDOWS).filter(function (k) { return k.indexOf('hsv:') === 0; });
  check('the five tries are counted on a DAY window (one nonce, so five in all), not 15-minute windows that let a ten-minute code have ten across an edge (review fix round 2 SHOULD)',
    hsvKeys.length === 2 && hsvKeys.every(function (k) { return WINDOWS[k] === 86400; }), [hsvKeys, WINDOWS]);
  world(); var b8d = await call('/host-signup/begin', four()), c8d = lastCode(); HIT_DOWN = /^hsv:/;
  var downTry = await call('/host-signup/verify', { start_id: b8d.body.start_id, code: c8d });
  var downAuth = AUTH.length; HIT_DOWN = null;
  var upTry = await call('/host-signup/verify', { start_id: b8d.body.start_id, code: c8d });
  check('the five tries FAIL CLOSED: a counter that will not answer refuses even the right code (410, no login made), and the same code works once it answers (review fix round 2 SHOULD 3)',
    downTry.status === 410 && downAuth === 0 && upTry.body.outcome === 'made', [downTry, downAuth, upTry.body]);
  world();
  var realNow = Date.now, b10 = await call('/host-signup/begin', four()), c10 = lastCode();
  Date.now = function () { return realNow() + 11 * 60000; };
  var late = await call('/host-signup/verify', { start_id: b10.body.start_id, code: c10 });
  Date.now = realNow;
  check('a code older than ten minutes: 410 gone', late.status === 410, late);
  check('a start id that is not one of ours: 410 gone (nothing said about it)', (await call('/host-signup/verify', { start_id: 'nope', code: '123456' })).status === 410 && (await call('/host-signup/verify', { start_id: 'abc.def', code: '123456' })).status === 410);
  world();
  var b11 = await call('/host-signup/begin', four()), first = lastCode();
  var rs = await call('/host-signup/resend', { start_id: b11.body.start_id });
  check('Send it again: a new code to the same mobile and a NEW start id', rs.body.ok && TEXTS.length === 2 && TEXTS[1].body.user.phone === '+61412345678' && rs.body.start_id && rs.body.start_id !== b11.body.start_id, rs);
  var oldTry = await call('/host-signup/verify', { start_id: b11.body.start_id, code: first });
  var newTry = await call('/host-signup/verify', { start_id: rs.body.start_id, code: lastCode() });
  check('the old code dies with the resend; the new one works', oldTry.status === 410 && newTry.body.outcome === 'made', [oldTry, newTry]);
  check('both texts carry the host sign-up\'s own SMS source (webhook-id vphost_...), never venue sign-up\'s vpstart_ (review SHOULD 7)', TEXTS.length === 2 && TEXTS.every(function (t) { return /^vphost_[0-9a-f]{32}$/.test(String(t.id)); }), TEXTS.map(function (t) { return t.id; }));
  var rsj = await call('/host-signup/resend', { start_id: 'junk' });
  check('a resend for a start that is not one: the same ok answer, nothing sent', rsj.body.ok && !rsj.body.start_id && TEXTS.length === 2);
  world();
  var nw = await call('/host-signup/begin', four()), nwOld = lastCode(), nwr = await call('/host-signup/resend', { start_id: nw.body.start_id });
  var nwWrong = await call('/host-signup/verify', { start_id: nwr.body.start_id, code: nwOld === lastCode() ? '000000' : nwOld });
  var nb = await call('/host-signup/begin', four({ mobile: '0400 777 888' })), nbWrong = await call('/host-signup/verify', { start_id: nb.body.start_id, code: lastCode() === '000000' ? '111111' : '000000' });
  check('a wrong code AFTER Send it again (the old text typed): one plain line pointing at the newest text; a wrong code with no resend keeps the usual words (review fix round 2 SHOULD)',
    nwWrong.status === 400 && nwWrong.body.error === 'That code is not right. Use the code in the newest text.' && nbWrong.status === 400 && nbWrong.body.error === 'That code is not right. Check the text and try again.', [nwWrong, nbWrong]);

  section('3d. ON ANOTHER HOST\'S TEAM TOO (Dean, 14 Dec 2026, break test S4: "Allow, keep both")');
  var TUID = 'a0000000-0000-4000-8000-0000000000c1', OWNH = 'b0000000-0000-4000-8000-0000000000c2', TV = 'c0000000-0000-4000-8000-0000000000c3';
  function teamWorld() {
    world();
    AUTH.push({ id: TUID, email: '', phone: '61412345678' });   // the team-add made this login (vphTeamAdd)
    DB.vp_host_accounts.push({ id: OWNH, auth_user_id: 'a0000000-0000-4000-8000-0000000000c9', trading_name: 'Quiz Co A', contact_name: 'Ann', status: 'active', plan_on: true });
    DB.vp_host_team = [{ id: 'd0000000-0000-4000-8000-0000000000c4', host_id: OWNH, auth_user_id: TUID, display_name: 'Sam', mobile: '0412 345 678', venue_ids: [TV], staff_made: [TV], can_see_bills: false, can_remove_venues: false, created_at: '2026-12-11T00:00:00Z' }];
    DB.vp_venue_staff.push({ id: 'st-1', venue_id: TV, auth_user_id: TUID, role: 'host' });
  }
  teamWorld();
  var teamBefore = JSON.stringify(DB.vp_host_team), staffBefore = JSON.stringify(DB.vp_venue_staff);
  var tb = await call('/host-signup/begin', four()), tv = await call('/host-signup/verify', { start_id: tb.body.start_id, code: lastCode() });
  var own = hosts().filter(function (h) { return h.auth_user_id === TUID; });
  check('S4: a team host signs up with the same mobile: made, their own host account on the same login', tv.body.outcome === 'made' && own.length === 1 && own[0].trading_name === 'Rock Trivia' && AUTH.length === 1, [tv.body, hosts()]);
  check('S4: the done screen says exactly "You are also on Quiz Co A\'s team. That stays as it is." (the team owner\'s host name)', tv.body.team_note === 'You are also on Quiz Co A\'s team. That stays as it is.', tv.body);
  check('S4: their team row and the team\'s staff row at the owner\'s venue are untouched', JSON.stringify(DB.vp_host_team) === teamBefore && JSON.stringify(DB.vp_venue_staff) === staffBefore, [DB.vp_host_team, DB.vp_venue_staff]);
  var tb2 = await call('/host-signup/begin', four()), tv2 = await call('/host-signup/verify', { start_id: tb2.body.start_id, code: lastCode() });
  check('S4: signing up again: already, the team line again, still one account of their own and the team row untouched', tv2.body.outcome === 'already' && tv2.body.team_note === 'You are also on Quiz Co A\'s team. That stays as it is.' && hosts().filter(function (h) { return h.auth_user_id === TUID; }).length === 1 && JSON.stringify(DB.vp_host_team) === teamBefore, tv2.body);
  world();
  var nb = await call('/host-signup/begin', four()), nv = await call('/host-signup/verify', { start_id: nb.body.start_id, code: lastCode() });
  check('S4: not on any team (or migration 262 not run): made with no team line', nv.body.outcome === 'made' && !('team_note' in nv.body), nv.body);
  teamWorld(); DB.vp_host_accounts[0].trading_name = '';
  var eb = await call('/host-signup/begin', four()), ev2 = await call('/host-signup/verify', { start_id: eb.body.start_id, code: lastCode() });
  check('S4: the team owner has no host name: made, no team line (never a blank name)', ev2.body.outcome === 'made' && !('team_note' in ev2.body), ev2.body);

  section('3c. The code\'s hash is a real HMAC under the vhs key (review 30 Nov, SHOULD 6)');
  function b64u(bytes) { var A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', o = ''; for (var i = 0; i < bytes.length; i += 3) { var n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0); o += A[(n >> 18) & 63] + A[(n >> 12) & 63]; if (i + 1 < bytes.length) o += A[(n >> 6) & 63]; if (i + 2 < bytes.length) o += A[n & 63]; } return o; }
  function fakeHmac(secret, text) { var k = fnv(new TextEncoder().encode('vhs|' + secret), 2)[0]; return b64u(fnv(new TextEncoder().encode(text), 3 + k)); }   // the rig's stand-in HMAC, worked out by hand
  function payload(tok) { return JSON.parse(atob(tok.split('.')[0].replace(/-/g, '+').replace(/_/g, '/'))); }
  function reSign(pl, secret) { var body = b64u(new TextEncoder().encode(JSON.stringify(pl))); return body + '.' + fakeHmac(secret, body); }
  world(); ENV.SIGNUP_CODE_SALT = 'a-dedicated-salt';
  var hb1 = await call('/host-signup/begin', four()), hk1 = lastCode(), hp1 = payload(hb1.body.start_id);
  check('the token is version 2 and its h is HMAC(SIGNUP_CODE_SALT key, "code|" + nonce + "|" + code): the dedicated salt is used when set, never the service key',
    hp1.v === 2 && hp1.h === fakeHmac('a-dedicated-salt', 'code|' + hp1.n + '|' + hk1) && hp1.h !== fakeHmac('s', 'code|' + hp1.n + '|' + hk1), hp1);
  var old1 = JSON.parse(JSON.stringify(hp1)); old1.v = 1;
  var hv1 = await call('/host-signup/verify', { start_id: reSign(old1, 'a-dedicated-salt'), code: hk1 });
  check('a version 1 token (signed right, the old hash shape) reads as gone, nothing made', hv1.status === 410 && hosts().length === 0, hv1);
  delete ENV.SIGNUP_CODE_SALT;
  var hv2 = await call('/host-signup/verify', { start_id: hb1.body.start_id, code: hk1 });
  check('the salt taken away: a token signed under it is refused (the key really is the salt)', hv2.status === 410 && hosts().length === 0, hv2);
  world();
  var hb3 = await call('/host-signup/begin', four()), hk3 = lastCode(), hp3 = payload(hb3.body.start_id);
  check('no SIGNUP_CODE_SALT: the fallback key (the service key) as today, still an HMAC, never a plain SHA-256 over the secret',
    hp3.h === fakeHmac('s', 'code|' + hp3.n + '|' + hk3) && !/^[0-9a-f]{64}$/.test(hp3.h) && (await call('/host-signup/verify', { start_id: hb3.body.start_id, code: hk3 })).body.outcome === 'made', hp3);
  var vhsBlock = readFile('venueplay-backend/worker/venueplay-api-FULL.js'); vhsBlock = vhsBlock.slice(vhsBlock.indexOf('const VHS_HOSTS = '), vhsBlock.indexOf('async function vhsCard('));
  check('the host sign-up block never calls the venue sign-up\'s secret-prefixed vpsCodeHash', vhsBlock.length > 2000 && vhsBlock.indexOf('vpsCodeHash(') === -1);

  section('3b. One live code per mobile (review 30 Nov, SHOULD 3): a replaced token can neither be checked nor send again');
  world();
  var c1b = await call('/host-signup/begin', four()), k1 = lastCode(), t1 = c1b.body.start_id;
  var c2b = await call('/host-signup/resend', { start_id: t1 }), k2 = lastCode(), t2 = c2b.body.start_id;
  var c3b = await call('/host-signup/resend', { start_id: t1 });
  check('the review\'s chain: begin (t1), resend(t1) gives t2, resend(t1) AGAIN is the quiet ok with no new start and nothing texted', !!t2 && t2 !== t1 && c3b.body.ok && !c3b.body.start_id && TEXTS.length === 2, [c3b, TEXTS.length]);
  var v1b = await call('/host-signup/verify', { start_id: t1, code: k1 });
  check('the first code is dead (410) and nothing is made', v1b.status === 410 && hosts().length === 0 && AUTH.length === 0, v1b);
  var v2b = await call('/host-signup/verify', { start_id: t2, code: k2 });
  check('the latest code works', v2b.body.outcome === 'made', v2b);
  world();
  var g1 = await call('/host-signup/begin', four()), gk1 = lastCode();
  var g2 = await call('/host-signup/begin', four()), gk2 = lastCode();
  var gv1 = await call('/host-signup/verify', { start_id: g1.body.start_id, code: gk1 });
  var gr1 = await call('/host-signup/resend', { start_id: g1.body.start_id });
  check('a second begin for the same mobile kills the first start: its code is 410 and it cannot send again', gv1.status === 410 && gr1.body.ok && !gr1.body.start_id && TEXTS.length === 2 && hosts().length === 0, [gv1, gr1, TEXTS.length]);
  var gv2 = await call('/host-signup/verify', { start_id: g2.body.start_id, code: gk2 });
  check('and the second start is the live one', gv2.body.outcome === 'made', gv2);
  world(); var o1 = await call('/host-signup/begin', four()); await call('/host-signup/begin', four({ mobile: '0400 222 333' }));
  check('a code for ANOTHER mobile does not touch this one', (await call('/host-signup/verify', { start_id: o1.body.start_id, code: TEXTS[0].body.sms.otp })).body.outcome === 'made');
  world(); var l1 = await call('/host-signup/begin', four()), lk1 = lastCode(); LIVE_READ_DOWN = true;
  var lv = await call('/host-signup/verify', { start_id: l1.body.start_id, code: lk1 }), lr = await call('/host-signup/resend', { start_id: l1.body.start_id });
  check('the live marker cannot be read: verify 503 try again with nothing made, resend the quiet ok with nothing sent (fails closed)', lv.status === 503 && hosts().length === 0 && AUTH.length === 0 && lr.body.ok && !lr.body.start_id && TEXTS.length === 1, [lv, lr]);
  LIVE_READ_DOWN = false;
  check('and once it reads again the same code works', (await call('/host-signup/verify', { start_id: l1.body.start_id, code: lk1 })).body.outcome === 'made');
  world(); HIT_DOWN = /^hsl:/;
  var mk = await call('/host-signup/begin', four());
  check('the live marker cannot be written: nothing texted, the try-again-later answer', mk.status === 429 && TEXTS.length === 0 && mk.body.later === true, mk);

  section('4b. The welcome: one email and one text, straight away at any hour, never twice (slice S3)');
  world();
  var realNow3 = Date.now; Date.now = function () { return Date.parse('2026-12-01T17:12:00.000Z'); };   // 03:12 in Brisbane
  var w1 = await call('/host-signup/begin', four()), wv = await call('/host-signup/verify', { start_id: w1.body.start_id, code: lastCode() });
  Date.now = realNow3;
  var mails = sent.filter(function (m) { return (m.to || [])[0] === 'sam@rocktrivia.example'; });
  check('at 3am Brisbane: ONE welcome email to the typed address, from hello@send.venueplay.com.au, and ONE text to the proven mobile; the done screen says both went', mails.length === 1 && /hello@send\.venueplay\.com\.au/.test(mails[0].from) && MM.length === 1 && MM[0].to === '+61412345678' && wv.body.ready.texted === true && wv.body.ready.emailed === true, [mails.length, MM, wv.body.ready]);
  var html = mails[0] ? mails[0].html : '';
  check('the email: Hi Sam, the business, the mobile as 0412 345 678, ONE sign-in button to the text-code sign-in for that mobile', /Hi Sam,/.test(html) && /Thanks for signing up as a venueplay host for Rock Trivia\./.test(html) && /0412 345 678/.test(html) && (html.match(/Sign in to venueplay<\/a>/g) || []).length === 1 && /href="https:\/\/www\.venueplay\.com\.au\/app\/\?signin=sms#m=0412345678"/.test(html), html.slice(0, 200));
  check('the email has no phone number, no price, no card ask, no free trial, no "expires", no em dash, no merge field left, lowercase venueplay', !/\b0[2378][ -]?\d{4}[ -]?\d{4}\b|tel:|\$\d|card|free (month|trial)|expires|\{\{|—|–|&mdash;/i.test(html.replace(/0412 345 678/g, '')) && !/VenuePlay|Venueplay|Gflam/.test(html), html.match(/tel:|\$\d|card|expires|\{\{|VenuePlay|Gflam/));
  var tplRaw = TPL['welcome-host.html'], tplBody = tplRaw.replace(/^\s*<!--[\s\S]*?-->\s*/, '');
  var tplFields = (tplBody.match(/\{\{[a-z_]+\}\}/g) || []).filter(function (f, i, a) { return a.indexOf(f) === i; }).sort();
  check('the welcome template keeps the Worker\'s merge fields exactly (vhsRenderReady fills these 8; a rename would go out raw)', JSON.stringify(tplFields) === JSON.stringify(['{{business_name}}', '{{greeting}}', '{{login_mobile}}', '{{privacy_url}}', '{{signin_url}}', '{{signoff}}', '{{terms_url}}', '{{unsubscribe_url}}']) && ['greeting', 'business_name', 'login_mobile', 'signin_url', 'terms_url', 'privacy_url', 'unsubscribe_url', 'signoff'].every(function (k) { var w = readFile('venueplay-backend/worker/venueplay-api-FULL.js'), r = w.slice(w.indexOf('async function vhsRenderReady('), w.indexOf('async function vhsAccountReady(')); return r.indexOf('{{' + k + '}}') > 0 || r.indexOf('\\{\\{' + k + '\\}\\}') > 0; }), tplFields);
  check('the welcome email promises nothing we cannot keep (the account starts pending; HQ only links a venue that exists): no "is ready", no "set up your first venue", no "how many teams"', !/is ready|set up your first venue|first venue with you|how many teams/i.test(html) && !/is ready|set up your first venue|how many teams/i.test(tplBody), (html.match(/[^.>]*(is ready|first venue|how many teams)[^.<]*/i) || [''])[0]);
  check('the welcome email says what to do next, themselves (Dean, 12 Dec 2026: fully self-sufficient): add the venues you host at on your host page, by the lookup or as a new pub; never "reply with your venues" or "We\'ll be in touch about your venues and nights"', /Next, add the venues you host at on your host page: find each one on venueplay, or add it as a new pub\. Your host page is at venueplay\.com\.au\/app: sign in with your mobile any time\.<\/p>/.test(html) && !/in touch about your venues|reply to this email with the venues/.test(html) && /opacity:0">Thanks for signing up as a host for Rock Trivia\. Sign in any time with your mobile\.<\/div>/.test(html), (html.match(/What happens next[\s\S]{0,300}/) || [''])[0]);
  check('the text (Dean, 12 Dec 2026): the business, sign in any time by mobile, the next step theirs (add the venues you host at on your host page), the email named with the junk folder, the help line 07 5228 3667 last, no link', /^Thanks for signing up as a venueplay host for Rock Trivia\. Sign in any time at venueplay\.com\.au\/app with your mobile\. Next, add the venues you host at on your host page\. We've emailed you too, check your junk folder\. Need help\? Call 07 5228 3667\.$/.test(MM[0] ? MM[0].message : '')
    && vhsReadyText('Rock Trivia', false) === 'Thanks for signing up as a venueplay host for Rock Trivia. Sign in any time at venueplay.com.au/app with your mobile. Next, add the venues you host at on your host page. Need help? Call 07 5228 3667.' && !/https?:/.test(MM[0] ? MM[0].message : ''), MM[0]);
  check('the text promises nothing untrue (the account starts pending): no "is ready", no "set up your first venue", no em or en dash, lowercase venueplay, at most two SMS PARTS (counted as parts, GSM-7 or UCS-2) with an 80-letter business cut to 50 and the email line', MM[0] && !/is ready|set up your first venue|account is|\u2014|\u2013/i.test(MM[0].message) && !/VenuePlay/.test(MM[0].message) && smsParts(vhsReadyText('B'.repeat(80), true)).parts <= 2 && vhsReadyText('B'.repeat(80), true).indexOf('B'.repeat(51)) === -1, MM[0] ? [MM[0].message, smsParts(vhsReadyText('B'.repeat(80), true))] : MM);
  /* review host-stack-tiny 30 Nov, SHOULD S1: an iPhone types ' as U+2019, and ONE of those made the whole text UCS-2
     (4 to 5 parts, not 2). The business goes through vpsReadyVenueWords: curly quotes become ', accents fall back to
     their letter, the rest (emoji, other scripts) drops; every character left is GSM-7. Counted in PARTS. */
  var A = function (c, n) { return new Array(n + 1).join(c); }, oldCurly = 'Thanks for signing up as a venueplay host for Rock\u2019s Trivia. Sign in at venueplay.com.au/app with your mobile to see your host plan. We\'ll be in touch about your venues and nights. We\'ve emailed your login too, check your junk folder.';
  var pv = [[A('a', 160), 'GSM-7', 1], [A('a', 161), 'GSM-7', 2], [A('a', 306), 'GSM-7', 2], [A('a', 307), 'GSM-7', 3], [A('\u20ac', 80), 'GSM-7', 1], [A('\u20ac', 81), 'GSM-7', 2],
    [A('a', 152) + '[', 'GSM-7', 1], [A('a', 159) + '[', 'GSM-7', 2], [A('a', 152) + '[' + A('a', 152), 'GSM-7', 3], [A('a', 160) + '\u00e9', 'GSM-7', 2], [A('\u2019', 70), 'UCS-2', 1], [A('\u2019', 71), 'UCS-2', 2], [A('\u2019', 134), 'UCS-2', 2],
    [A('\u2019', 135), 'UCS-2', 3], [A('a', 66) + '\ud83c\udf7a' + A('a', 66), 'UCS-2', 3], [A('a', 69) + '\u2019', 'UCS-2', 1], [oldCurly, 'UCS-2', 4], [oldCurly.replace('\u2019', "'"), 'GSM-7', 2]]
    .filter(function (v) { var r = smsParts(v[0]); return r.encoding !== v[1] || r.parts !== v[2]; }).map(function (v) { return [v[0].slice(0, 12) + '..' + v[0].length, v[1], v[2], smsParts(v[0])]; });
  check('the part counter itself: GSM-7 160 in one part then 153 a part, the euro and [ take two septets and never split, \u00e9 is GSM-7; one curly apostrophe or an emoji makes it UCS-2, 70 then 67 a part, an emoji never split; the old host text with Rock\u2019s Trivia was 4 parts, with a plain \' it is 2', pv.length === 0, pv);
  var HW = [['Rock\u2019s Trivia', 'Rock\'s Trivia'], ['\u2018Quiz\u2019 Night \u201aCo\u201b', '\'Quiz\' Night \'Co\''], ['Caf\u00e9 M\u00fcller Quiz', 'Cafe Muller Quiz'], ['Cafe\u0301 Noe\u0308l', 'Cafe Noel'],
    ['\ud83c\udfa4 Quiz Kings \ud83c\udf7b', 'Quiz Kings'], ['Rock\u2019s '.repeat(20), 'Rock\'s '.repeat(8).slice(0, 50).trim()],
    /* review of queue/sms-words-curly 1 Dec 2026, SHOULD S1: the fold letters, NFKD (ligature, fullwidth), apostrophe look-alikes, the cut after the fold */
    ['Stra\u00dfe Quiz', 'Strasse Quiz'], ['\u00c6sir \u00d8rsted \u0141\u00f3d\u017a \u00de\u00f3r', 'AEsir Orsted Lodz Thor'], ['\ufb01ne \uff31uiz', 'fine Quiz'],
    ['Rock\u02bcs Rock\u2032s Rock\u00b4s Rock\uff07s', 'Rock\'s Rock\'s Rock\'s Rock\'s'], ['\u00df'.repeat(40), 'ss'.repeat(25)]];
  var hBad = HW.filter(function (c) { var t = vhsReadyText(c[0], true), p = smsParts(t); return vpsReadyVenueWords(c[0]) !== c[1] || !smsIsGsm7(t) || p.parts > 2 || t.indexOf('for ' + c[1] + '.') === -1; })
    .map(function (c) { var t = vhsReadyText(c[0], true); return [c[0], vpsReadyVenueWords(c[0]), smsParts(t)]; });
  var worst = vhsReadyText(('Rock\u2019s ' + '&\'()-').repeat(12).slice(0, 120), true);
  check('a curly apostrophe, curly quotes, accents (Caf\u00e9 M\u00fcller, and a combining accent), an emoji and a 120-letter curly name: the business reads as plain letters, the whole host welcome text stays GSM-7, two parts at most with the email line (worst case at the 50-letter cut too)',
    hBad.length === 0 && smsIsGsm7(worst) && smsParts(worst).parts <= 2 && smsParts(worst).units <= 306, [hBad, smsParts(worst)]);
  var led = audit('host_signup_ready_sent');
  check('one ledger row on login:<id>, last 3 digits only', led.length === 1 && led[0].target === 'login:' + AUTH[0].id && led[0].detail.to_last3 === '678' && JSON.stringify(led).indexOf('412345678') === -1, led);
  var w2 = await call('/host-signup/begin', four()); await call('/host-signup/verify', { start_id: w2.body.start_id, code: lastCode() });
  check('signing up again (already a host): no second email or text', sent.filter(function (m) { return (m.to || [])[0] === 'sam@rocktrivia.example'; }).length === 1 && MM.length === 1);
  world(); AUDIT_READ_DOWN = true;
  var w3 = await call('/host-signup/begin', four()), w3v = await call('/host-signup/verify', { start_id: w3.body.start_id, code: lastCode() });
  check('the ledger cannot be read: nothing sent (fails closed), the account is still made', w3v.body.outcome === 'made' && MM.length === 0 && mine().length === 0, w3v.body);
  world(); AUDIT_WRITE_DOWN = true;
  var w4 = await call('/host-signup/begin', four()), w4v = await call('/host-signup/verify', { start_id: w4.body.start_id, code: lastCode() });
  check('the ledger will not take the row: nothing sent (it is written BEFORE anything goes)', w4v.body.outcome === 'made' && MM.length === 0 && mine().length === 0, w4v.body);
  world(); DB.vp_admin_audit.push({ action: 'sms_opted_out', target: 'sms:+61412345678', detail: {} });
  var w5 = await call('/host-signup/begin', four()), w5v = await call('/host-signup/verify', { start_id: w5.body.start_id, code: lastCode() });
  check('an opted-out mobile: the email goes, no text', MM.length === 0 && mine().length === 1 && w5v.body.ready.emailed === true && w5v.body.ready.texted === false, w5v.body.ready);
  world(); delete ENV.RESEND_API_KEY;
  var w6 = await call('/host-signup/begin', four()), w6v = await call('/host-signup/verify', { start_id: w6.body.start_id, code: lastCode() }); ENV.RESEND_API_KEY = 'k';
  check('no email set up: the text goes without the "emailed too" line', MM.length === 1 && !/emailed/.test(MM[0].message) && w6v.body.ready.texted === true, MM);
  world(); MM_FAIL = true;
  var w7 = await call('/host-signup/begin', four()), w7v = await call('/host-signup/verify', { start_id: w7.body.start_id, code: lastCode() });
  check('the text provider fails: the done screen still shows (made), texted false', w7v.body.outcome === 'made' && w7v.body.ready.texted === false, w7v.body);
  world(); MM_BLOCK = true;
  await (async function () { var b = await call('/host-signup/begin', four()); await call('/host-signup/verify', { start_id: b.body.start_id, code: lastCode() }); })();
  check('Mobile Message says blocked: the number is recorded as do-not-text', audit('sms_opted_out').length === 1 && audit('sms_opted_out')[0].target === 'sms:+61412345678');
  world(); var b8w = await call('/host-signup/begin', four({ business: 'Rock <b>Trivia</b> http://x.example' })); await call('/host-signup/verify', { start_id: b8w.body.start_id, code: lastCode() });
  var m8 = mine()[0] ? mine()[0].html : '';
  check('what they typed is escaped in the email and stripped to plain letters in the text (no tag, no link)', m8.indexOf('<b>Trivia</b>') === -1 && /Rock &lt;b&gt;Trivia/.test(m8) && MM[0] && !/<|https?:|\.example/.test(MM[0].message), [m8.match(/Rock[^<]{0,40}/), MM[0]]);

  section('4. The card step is a contract only; nothing logged that names a person');
  world();
  var cd = await call('/host-signup/card', { start_id: 'x' });
  ENV.HOST_SIGNUP_CARD = 'on'; var cd2 = await call('/host-signup/card', { start_id: 'x' });
  check('the card step: 503 off unless HOST_SIGNUP_CARD is on, then 501 not built, and never a Stripe call', cd.status === 503 && cd.body.off && cd2.status === 501 && cd2.body.not_built && stripeCalls.length === 0 && STRIPE_HIT === 0, [cd, cd2]);
  world(); HOST_WRITE_FAIL = true; var bb = await call('/host-signup/begin', four()); await call('/host-signup/verify', { start_id: bb.body.start_id, code: lastCode() });
  world(); var bc = await call('/host-signup/begin', four()); await call('/host-signup/verify', { start_id: bc.body.start_id, code: lastCode() });
  check('no log line holds a mobile, an email or a code', LOGS.every(function (l) { return !/412345678|0412|rocktrivia|\b\d{6}\b/i.test(l); }), LOGS);
  var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  var block = src.slice(src.indexOf("const VHS_HOSTS = "), src.indexOf("async function vhsCard("));
  check('the host sign-up code calls no Stripe, no Instantly and no player table', block.length > 2000 && !/stripe|instantly|vp_players|vp_members|vp_player_consents/i.test(block.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')));
  check('it writes only 235\'s host tables and the audit (no start table of its own)', !/vp_host_signup_starts|vp_signup_starts/.test(block) && /function vphSignupTable\(which\) \{ return which === 'events' \? 'vp_host_events' : 'vp_host_accounts'; \}/.test(src) && /const VHS_HOSTS = vphSignupTable\('hosts'\);/.test(src));

  /* 5. HOST SIGN-UP x THE SMS_HOOK SERVICE BINDING (queue/host-stack-on-r9fri, 30 Nov 2026). r9fri's offer start sends the
     code through the SMS_HOOK binding (no public hop, so no Cloudflare 1042) and the host stack gave vpsSendCodeText an
     idPrefix (vphost_ caps). Both must hold together: a host code goes through the binding AND keeps its vphost_ id;
     staging still never uses the binding and still takes "staging-" off its placeholder secret. */
  section('5. Host sign-up codes through the SMS_HOOK binding keep their vphost_ source; staging never uses the binding');
  var BIND5 = [];
  var bind5 = { fetch: function (url, init) { BIND5.push({ url: String(url), id: init.headers['webhook-id'], body: JSON.parse(init.body) }); return Promise.resolve({ ok: true, status: 200 }); } };
  world(); ENV.SMS_HOOK = bind5;
  var h5 = await call('/host-signup/begin', four()), h5r = await call('/host-signup/resend', { start_id: h5.body.start_id });
  var h5code = BIND5.length ? BIND5[BIND5.length - 1].body.sms.otp : null;
  var h5v = await call('/host-signup/verify', { start_id: h5r.body.start_id, code: h5code });
  check('with the binding: begin and Send it again both text through SMS_HOOK (nothing over the public URL), each webhook-id vphost_..., and the binding\'s latest code makes the host',
    BIND5.length === 2 && TEXTS.length === 0 && BIND5.every(function (t) { return /^vphost_[0-9a-f]{32}$/.test(String(t.id)) && t.url === 'https://sms-hook.example/' && t.body.user.phone === '+61412345678'; }) && h5v.body.outcome === 'made',
    [BIND5.map(function (t) { return t.id; }), TEXTS.length, h5v.body]);
  delete ENV.SMS_HOOK;
  var BIND5s = [], WIRE5s = [], bind5s = { fetch: function (url, init) { BIND5s.push(init.headers['webhook-id']); return Promise.resolve({ ok: true, status: 200 }); } };
  var before5 = globalThis.fetch;
  globalThis.fetch = function (url, init) { if (String(url).indexOf('sms-hook.example') !== -1) WIRE5s.push(init.headers['webhook-id']); return before5.apply(this, arguments); };
  var s5;
  try { s5 = await vpsSendCodeText({ VP_ENV: 'staging', SMS_HOOK: bind5s, SEND_SMS_HOOK_URL: 'https://sms-hook.example/', SEND_SMS_HOOK_SECRET: 'staging-dGVzdC1zZWNyZXQtb25seQ==' }, '+61412345678', '123456', 'vphost_'); }   // VHS_SMS_ID's value (the rig does not expose that const)
  finally { globalThis.fetch = before5; }
  check('on staging a host code with a binding there still goes over the public URL (the fetch the outbox guard holds back), with the "staging-" secret read and the vphost_ id kept',
    s5 && s5.ok === true && BIND5s.length === 0 && WIRE5s.length === 1 && /^vphost_[0-9a-f]{32}$/.test(String(WIRE5s[0])), [s5, BIND5s, WIRE5s]);

  /* 6. THE HOST'S OWN TERMS RECORD AT SIGN-UP (Jobs row 656 slice, INBOX 1090 (3), 3 Dec 2026; builds/row-host-terms-record-3dec.md).
     Before this a sign-up stored NO record that the host agreed to the Terms. Now /host-signup/verify writes ONE
     host_terms_accepted row on vp_host_events (vphEventWrite, read back), never a second, and a failed write never stops
     the done screen but is logged. */
  section('6. Sign-up records the host\'s own Terms acceptance: once, read back, never blocking');
  /* The Worker's own constants, read from its source (a top-level const inside the rig's eval is not a global). */
  var SRC6 = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  function k6(name) { var m = new RegExp('\\nconst ' + name + " = '([^']*)';").exec(SRC6); return m ? m[1] : null; }
  var VPA_TERMS_EFFECTIVE = k6('VPA_TERMS_EFFECTIVE'), VPH_TERMS_VERSION = k6('VPH_TERMS_VERSION'), VPH_TERMS_SIGNUP_WORDS = k6('VPH_TERMS_SIGNUP_WORDS');
  check('the three constants are read from the Worker (a check against null would prove nothing)', !!VPA_TERMS_EFFECTIVE && !!VPH_TERMS_VERSION && !!VPH_TERMS_SIGNUP_WORDS, [VPA_TERMS_EFFECTIVE, VPH_TERMS_VERSION, VPH_TERMS_SIGNUP_WORDS]);
  function terms6() { return DB.vp_host_events.filter(function (e) { return e.action === 'host_terms_accepted'; }); }
  world();
  var t6b = await call('/host-signup/begin', four({ src: 'website' })), t6tok = t6b.body.start_id, t6code = lastCode();
  var t6v = await call('/host-signup/verify', { start_id: t6tok, code: t6code });
  var t6 = terms6(), t6d = t6[0] && t6[0].detail;
  check('a sign-up that makes the host account records exactly ONE host_terms_accepted event for that host, by that login',
    t6v.body.outcome === 'made' && t6.length === 1 && t6[0].host_id === hosts()[0].id && t6[0].actor === AUTH[0].id && t6[0].venue_id === null, [t6v.body, t6]);
  check('the record holds the Terms effective date, the version, source self_signup, where signup_page, the page\'s own words and when',
    t6d && t6d.terms_effective === VPA_TERMS_EFFECTIVE && t6d.terms_version === VPH_TERMS_VERSION && t6d.source === 'self_signup' && t6d.where === 'signup_page' &&
    t6d.words === VPH_TERMS_SIGNUP_WORDS && /^\d{4}-\d\d-\d\dT/.test(String(t6d.accepted_at)) && t6[0].actor_label === 'Sam Host', t6);
  check('the record holds no mobile, no email and no IP', JSON.stringify(t6).indexOf('412345678') === -1 && !/rocktrivia|10\.1\.0\./i.test(JSON.stringify(t6)), t6);
  var t6again = await call('/host-signup/verify', { start_id: t6tok, code: t6code });
  var t6b2 = await call('/host-signup/begin', four()), t6v2 = await call('/host-signup/verify', { start_id: t6b2.body.start_id, code: lastCode() });
  check('a replay of the same code, and a fresh sign-up on the same mobile, both answer already and write NO second record',
    t6again.body.outcome === 'already' && t6v2.body.outcome === 'already' && terms6().length === 1, [t6again.body, t6v2.body, terms6().length]);
  world();
  var errs6 = [], err6Was = console.error; console.error = function () { errs6.push([].slice.call(arguments).join(' ')); };
  FAIL['vp_host_events:POST'] = 2;   // the signup trail row (swallowed, as before) and then the Terms write
  var f6b = await call('/host-signup/begin', four()), f6v;
  try { f6v = await call('/host-signup/verify', { start_id: f6b.body.start_id, code: lastCode() }); } finally { console.error = err6Was; }
  check('the Terms write fails: the sign-up still finishes (made, welcome sent), NO record, and it is LOGGED (host id only), not swallowed',
    f6v.body.outcome === 'made' && hosts().length === 1 && terms6().length === 0 && MM.length === 1 &&
    errs6.some(function (l) { return /^\[host-terms\] NOT RECORDED/.test(l) && l.indexOf(hosts()[0].id) >= 0 && !/412345678|rocktrivia/i.test(l); }), [f6v && f6v.body, errs6]);

  /* 7. ONE CODE, THEN IN (Dean, 12 Dec 2026: on live, his code passed, then a SECOND sign-in and code, then the app asked for
     the email he had typed; his mobile was a venue manager's login with no email). vhsSignIn: a one-use magic-link hash in the
     verify answer, the typed email onto a login with nothing behind it, never onto a venue login or over an email. */
  var SRC7 = (function () { var a = readFile('venueplay-backend/worker/venueplay-api-FULL.js'); var i = a.indexOf('async function vhsSignIn('); return a.slice(i, a.indexOf('\nasync function vhsVerify(', i)); })();
  section('7. One code, then in: the verify answer signs this browser in (vhsSignIn); the typed email never on a login');
  async function signup7(o) { var b = await call('/host-signup/begin', four(o)), c = lastCode(); return { tok: b.body.start_id, code: c, v: await call('/host-signup/verify', { start_id: b.body.start_id, code: c }) }; }
  function ga(id) { return AUTH.filter(function (x) { return x.id === id; })[0] || {}; }
  world();
  var n7 = await signup7();
  check('(a) a BRAND-NEW mobile: made, and the answer carries a sign-in: the magic-link hash and its type, nothing else',
    n7.v.body.outcome === 'made' && n7.v.body.signin && /^hashedtoken0001/.test(n7.v.body.signin.token_hash) && n7.v.body.signin.type === 'magiclink' && JSON.stringify(Object.keys(n7.v.body.signin).sort()) === '["token_hash","type"]', n7.v.body);
  function isPh(e) { return /^m\d{9}\.[0-9a-f]{12}@phone\.venueplay\.com\.au$/.test(String(e || '')); }
  check('(a) SECURITY (review 12 Dec 2026, MUST: no pre-hijacking): the TYPED email is never put on the login; the NEW login gets one placeholder address (vpqPlaceholderEmail: phone.venueplay.com.au, never mailed, nobody\'s) and the link is made for that; the typed address stays the host account\'s contact',
    PUTS.length === 1 && PUTS[0].id === AUTH[0].id && isPh(PUTS[0].body.email) && JSON.stringify(PUTS).indexOf('rocktrivia') === -1 && isPh(ga(AUTH[0].id).email)
    && GL.length === 1 && GL[0].type === 'magiclink' && isPh(GL[0].email) && hosts()[0].email === 'sam@rocktrivia.example', [PUTS, GL]);
  check('SECURITY lint: the one admin update on the host sign-up path names the placeholder, never the typed address (p.e / want) with email_confirm',
    /await vpaAuthUpdateUser\(env, authUserId, \{ email: ph, email_confirm: true \}\)/.test(SRC7) && !/vpaAuthUpdateUser\(env, authUserId, \{ email: (want|p\.e)\b/.test(SRC7) && (SRC7.match(/vpaAuthUpdateUser\(env, authUserId,/g) || []).length === 1);
  check('(a) generate_link sends nothing: no extra email or text beyond the one welcome of each', mine().length === 1 && MM.length === 1, [mine().length, MM.length]);
  var r7 = await call('/host-signup/verify', { start_id: n7.tok, code: n7.code });
  check('ONCE PER START: the same start and code again (a double tap, the other tab, a copied start id): already, and NO second sign-in (generate_link not asked again)',
    r7.body.outcome === 'already' && !r7.body.signin && GL.length === 1 && HITS['hsin:' + JSON.parse(atob(n7.tok.split('.')[0].replace(/-/g, '+').replace(/_/g, '/'))).n] >= 1, [r7.body, GL.length]);
  var r7b = await signup7();
  check('already a host, a NEW start on the same mobile (the code proves the mobile, as /app\'s sign-in): signed in again, the address it already has kept (no second update)',
    r7b.v.body.outcome === 'already' && r7b.v.body.signin && GL.length === 2 && GL[1].email === GL[0].email && PUTS.length === 1, [r7b.v.body, GL, PUTS]);
  check('the sign-in token is in no log, no audit row and no host event', JSON.stringify([LOGS, DB.vp_admin_audit, DB.vp_host_events]).indexOf('hashedtoken') === -1, LOGS);

  world();
  AUTH.push({ id: 'a0000000-0000-4000-8000-0000000000b1', email: 'Owner@Pub.example', phone: '61412345678' });
  DB.vp_venue_staff.push({ venue_id: 'v-1', auth_user_id: 'a0000000-0000-4000-8000-0000000000b1', role: 'owner' });
  var e7 = await signup7({ email: 'other@typed.example' });
  check('(b1) a mobile that is already a VENUE login WITH an email: made on it and signed in with ITS OWN email; the typed one is only the host account\'s contact (never over the login\'s)',
    e7.v.body.outcome === 'made' && e7.v.body.signin && GL.length === 1 && GL[0].email === 'owner@pub.example' && PUTS.length === 0 && ga('a0000000-0000-4000-8000-0000000000b1').email === 'Owner@Pub.example' && hosts()[0].email === 'other@typed.example', [e7.v.body, GL, PUTS]);

  world();
  AUTH.push({ id: 'a0000000-0000-4000-8000-0000000000b2', email: '', phone: '61412345678' });
  DB.vp_venue_staff.push({ venue_id: 'v-1', auth_user_id: 'a0000000-0000-4000-8000-0000000000b2', role: 'manager' });
  var m7 = await signup7();
  check('(b2) DEAN\'S CASE: a VENUE login with NO email (a manager): made on it, but NOT signed in here and NOTHING put on the login (a typo would hand the venue\'s email backup to a stranger); the answer keeps the text-code sign-in for that mobile',
    m7.v.body.outcome === 'made' && !m7.v.body.signin && PUTS.length === 0 && GL.length === 0 && !ga('a0000000-0000-4000-8000-0000000000b2').email && m7.v.body.signin_url === '/app/?signin=sms#m=0412345678' && hosts().length === 1, [m7.v.body, PUTS, GL]);

  world();
  AUTH.push({ id: 'a0000000-0000-4000-8000-0000000000b3', email: '', phone: '61412345678' });
  DB.vp_host_accounts.push({ id: 'h-old', auth_user_id: 'a0000000-0000-4000-8000-0000000000b3', trading_name: 'Rock Trivia', status: 'pending' });
  var o7 = await signup7();
  check('(b3) a host who signed up BEFORE this (a phone-only login, no venue): already, a placeholder address put on (never the typed one), and signed in',
    o7.v.body.outcome === 'already' && o7.v.body.signin && PUTS.length === 1 && isPh(ga('a0000000-0000-4000-8000-0000000000b3').email) && GL.length === 1, [o7.v.body, PUTS]);

  world();
  AUTH.push({ id: 'a0000000-0000-4000-8000-0000000000b4', email: 'sam@rocktrivia.example', phone: '61400000999' });   // somebody else's login has that address
  var x7 = await signup7();
  check('THE VICTIM\'S EMAIL (review 12 Dec 2026): someone passes the code on THEIR OWN new mobile typing an address another login has: signed in on their own new login with a placeholder; the victim\'s login untouched; the typed address on no login but the victim\'s and no link made for it',
    x7.v.body.outcome === 'made' && !!x7.v.body.signin && PUTS.length === 1 && PUTS[0].id !== 'a0000000-0000-4000-8000-0000000000b4' && isPh(PUTS[0].body.email)
    && ga('a0000000-0000-4000-8000-0000000000b4').email === 'sam@rocktrivia.example' && AUTH.filter(function (u) { return String(u.email || '').toLowerCase() === 'sam@rocktrivia.example'; }).length === 1
    && GL.every(function (g) { return g.email !== 'sam@rocktrivia.example'; }), [x7.v.body, PUTS, GL]);
  world();
  var v7 = await signup7({ email: 'victim@else.example' });
  check('THE VICTIM\'S EMAIL, no login yet: the typed address never becomes a credential anywhere (no login carries it, no link made for it), so the victim can still sign up with it later',
    v7.v.body.outcome === 'made' && AUTH.every(function (u) { return String(u.email || '').indexOf('victim@') === -1; }) && GL.every(function (g) { return g.email.indexOf('victim@') === -1; }) && hosts()[0].email === 'victim@else.example', [AUTH, GL]);

  world();
  AUTH.push({ id: 'a0000000-0000-4000-8000-0000000000b5', email: 'hq@venueplay.example', phone: '61412345678' });
  DB.vp_platform_admins.push({ auth_user_id: 'a0000000-0000-4000-8000-0000000000b5', role: 'owner' });
  var q7 = await signup7();
  check('an HQ login on the mobile: never signed in from this public page (the text-code sign-in)', !q7.v.body.signin && GL.length === 0 && PUTS.length === 0, q7.v.body);
  world();
  AUTH.push({ id: 'a0000000-0000-4000-8000-0000000000b6', email: 'x@pub.example', phone: '61412345678', banned_until: '2099-01-01T00:00:00Z' });
  var k7 = await signup7();
  check('a banned login: never signed in', !k7.v.body.signin && GL.length === 0, k7.v.body);

  var fails7 = [];
  async function failCase(name, set) { world(); set(); var f = await signup7(); fails7.push([name, f.v.body.outcome, !!f.v.body.signin, PUTS.length, GL.length]); return f; }
  await failCase('HQ read down', function () { FAIL['vp_platform_admins:GET'] = 9; });
  await failCase('staff read down', function () { FAIL['vp_venue_staff:GET'] = 9; });
  await failCase('login read down', function () { USER_READ_DOWN = true; });
  await failCase('once counter down', function () { HIT_DOWN = /^hsin:/; });
  await failCase('generate_link down', function () { GL_FAIL = true; });
  check('every read or step that will not answer FAILS CLOSED to no sign-in (HQ, staff, the login, the once counter, generate_link), and the sign-up itself still finishes (made)',
    fails7.every(function (f) { return f[1] === 'made' && f[2] === false; }) && fails7[0][3] === 0 && fails7[1][3] === 0 && fails7[2][3] === 0 && fails7[3][3] === 0, fails7);
  world(); HOST_WRITE_FAIL = true;
  var h7 = await signup7();
  check('held for HQ: no sign-in, nothing put on the login', h7.v.body.outcome === 'held' && !h7.v.body.signin && GL.length === 0 && PUTS.length === 0, h7.v.body);

  section('8. After the review of 12 Dec (S2, N3, N4, N7): the trail, the proof made explicit, the missing cases');
  world();
  var t8 = await signup7();
  var si8 = DB.vp_admin_audit.filter(function (r) { return r.action === 'host_signup_signin'; }), ph8 = DB.vp_admin_audit.filter(function (r) { return r.action === 'host_signup_placeholder_set'; });
  check('S2: a sign-in handed out writes ONE host_signup_signin row on login:<id> (outcome made, placeholder true), and the placeholder set writes ONE row; neither holds the token, an address or the mobile',
    !!t8.v.body.signin && si8.length === 1 && si8[0].target === 'login:' + AUTH[0].id && si8[0].detail.outcome === 'made' && si8[0].detail.placeholder === true && ph8.length === 1 && ph8[0].target === 'login:' + AUTH[0].id
    && !/hashedtoken|phone\.venueplay|rocktrivia|412345678/.test(JSON.stringify([si8, ph8])), [si8, ph8]);
  var t8b = await signup7();
  var si8b = DB.vp_admin_audit.filter(function (r) { return r.action === 'host_signup_signin'; });
  check('S2: already a host, signed in again: a second host_signup_signin row, outcome already', t8b.v.body.outcome === 'already' && !!t8b.v.body.signin && si8b.length === 2 && si8b[1].detail.outcome === 'already', si8b);
  world();
  AUTH.push({ id: 'a0000000-0000-4000-8000-0000000000c1', email: '', phone: '61499999999' });
  var mm8 = { m: '+61412345678', n: 'n8', s: 'hosts', e: 'x@y.example' };
  var r8 = await vhsSignIn(ENV, mm8, 'a0000000-0000-4000-8000-0000000000c1', 'made');
  check('N4: a login whose phone is NOT the mobile the code went to: no sign-in, nothing written', r8 === null && PUTS.length === 0 && GL.length === 0, [r8, PUTS]);
  world();
  AUTH.push({ id: 'a0000000-0000-4000-8000-0000000000c2', email: '', phone: '61412345678' });
  var putWas = globalThis.fetch;
  globalThis.fetch = function (u, o) { if (/admin\/users\/a0000000-0000-4000-8000-0000000000c2/.test(String(u)) && o && o.method === 'PUT') { PUTS.push({}); AUTH.filter(function (x) { return x.id === 'a0000000-0000-4000-8000-0000000000c2'; })[0].email = 'm000000000.000000000000@phone.venueplay.com.au'; return RS(200, {}); } return putWas(u, o); };
  var r8b; try { r8b = await vhsSignIn(ENV, { m: '+61412345678', n: 'n8b', s: 'hosts' }, 'a0000000-0000-4000-8000-0000000000c2', 'made'); } finally { globalThis.fetch = putWas; }
  check('N3: the placeholder read back is not the one put on (another start won the race): no link is made for it (no empty new login)', r8b === null && GL.length === 0, [r8b, GL]);
  world();
  AUTH.push({ id: 'a0000000-0000-4000-8000-0000000000c3', email: '', phone: '61412345678' });
  DB.vp_venue_staff.push({ venue_id: 'v-1', auth_user_id: 'a0000000-0000-4000-8000-0000000000c3', role: 'manager' });
  DB.vp_host_accounts.push({ id: 'h-c3', auth_user_id: 'a0000000-0000-4000-8000-0000000000c3', trading_name: 'Rock Trivia', status: 'pending' });
  var a8 = await signup7();
  check('N7: ALREADY a host on a venue login with no email: already, NOT signed in here, nothing put on the login', a8.v.body.outcome === 'already' && !a8.v.body.signin && PUTS.length === 0 && GL.length === 0, a8.v.body);
  world();
  AUTH.push({ id: 'a0000000-0000-4000-8000-0000000000c4', email: '', phone: '61412345678' });
  DB.vp_venue_staff.push({ venue_id: 'v-2', auth_user_id: 'a0000000-0000-4000-8000-0000000000c4', role: 'host' });
  var h8 = await signup7();
  check('N7: a venue HOST login (role host, added by a venue) with no email: made, NOT signed in here, nothing put on the login', h8.v.body.outcome === 'made' && !h8.v.body.signin && PUTS.length === 0, h8.v.body);
  world();
  var b8x = await call('/host-signup/begin', four()), c8x = lastCode();
  var two = await Promise.all([call('/host-signup/verify', { start_id: b8x.body.start_id, code: c8x }), call('/host-signup/verify', { start_id: b8x.body.start_id, code: c8x })]);
  check('N7: two verifies of one start AT ONCE: one host account, ONE sign-in handed out between them', hosts().length === 1 && two.filter(function (r) { return r.body.signin; }).length === 1 && GL.length === 1, two.map(function (r) { return [r.body.outcome, !!r.body.signin]; }));

  check('N7 + NEW HOST: the two verifies at once tell HQ once', hqMail().length === 1, hqMail().length);

  section('9. NEW HOST: HQ is told the way a new venue is (17 Dec 2026, host journey audit gap 3, vphNewHostTell)');
  function textOf(m) { return String((m && m.html) || '').replace(/<[^>]+>/g, ' ').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' '); }
  world(); sent.length = 0;
  await vpaNotifyNewSignup(ENV, { customer_details: { email: 'pub@venue.example', name: 'Pat' }, metadata: {} }, { contact_email: 'pub@venue.example', postcode: '4000' }, [{ name: 'The Venue Hotel', seats: 30 }], false);
  var NV = sent[0] || {};
  world();
  var b9 = await call('/host-signup/begin', four()), v9 = await call('/host-signup/verify', { start_id: b9.body.start_id, code: lastCode() });
  var n9 = hqMail(), t9 = textOf(n9[0]);
  check('a sign-up that makes a host: ONE email to HQ, "NEW HOST: <trading name>", the NEW VENUE email\'s sender and inbox, the reply to the host\'s email (as NEW VENUE\'s to the venue)',
    v9.body.outcome === 'made' && n9.length === 1 && n9[0].subject === 'venueplay · FYI: NEW HOST: Rock Trivia' && n9[0].from === NV.from && JSON.stringify(n9[0].to) === JSON.stringify(NV.to) && NV.reply_to === 'pub@venue.example' && n9[0].reply_to === 'sam@rocktrivia.example', [n9, NV.from]);
  check('...the words: the host, the contact, the mobile in full as a tel: link (as NEW VENUE), how they came (the sign-up page), pending, the button to HQ > Hosts',
    /New host Rock Trivia Host Rock Trivia Contact Sam Host Mobile 0412 345 678 How The sign-up page Status Pending \(setting up\)/.test(t9) && /href="tel:\+61412345678"/.test(n9[0].html) && /app\/hq\.html#hosts/.test(n9[0].html) && /Open HQ > Hosts/.test(t9), t9);
  var told9 = DB.vp_host_events.filter(function (e) { return e.action === 'host_new_told'; });
  check('...one host_new_told row on the new host\'s trail (how: signup), nothing that names a person', told9.length === 1 && told9[0].host_id === hosts()[0].id && told9[0].detail.how === 'signup' && JSON.stringify(told9).indexOf('412345678') < 0 && JSON.stringify(told9).indexOf('rocktrivia') < 0, told9);
  var b9b = await call('/host-signup/begin', four()), v9b = await call('/host-signup/verify', { start_id: b9b.body.start_id, code: lastCode() });
  check('...signing up again (already a host): HQ is not told again', v9b.body.outcome === 'already' && hqMail().length === 1, v9b.body);
  world();
  var b9c = await call('/host-signup/begin', four({ src: 'cold_email' })), v9c = await call('/host-signup/verify', { start_id: b9c.body.start_id, code: lastCode() });
  var src9 = hosts()[0] && hosts()[0].src;
  check('...a sign-up from another page (cold_email) says which: "The sign-up page (cold_email)"', src9 === 'cold_email' && /How The sign-up page \(cold_email\) Status/.test(textOf(hqMail()[0])), [src9, textOf(hqMail()[0])]);
  /* FAILS CLOSED: the trail cannot be read, or will not take the row: nothing goes to HQ, it is logged, and the sign-up still finishes */
  var _f9 = globalThis.fetch;
  world(); LOGS = [];
  globalThis.fetch = function (u, o) { if (/vp_host_events\?.*action=eq\.host_new_told/.test(String(u))) return RS(503, {}); return _f9(u, o); };
  var b9d = await call('/host-signup/begin', four()), v9d = await call('/host-signup/verify', { start_id: b9d.body.start_id, code: lastCode() });
  globalThis.fetch = _f9;
  check('the trail read fails: no email to HQ, logged, the sign-up still made and the host welcomed', v9d.body.outcome === 'made' && hqMail().length === 0 && mine().length === 1 && LOGS.some(function (l) { return /host_new_told: the trail could not be read, nothing sent/.test(l); }), [v9d.body, LOGS]);
  world(); LOGS = [];
  globalThis.fetch = function (u, o) { if (o && o.method === 'POST' && /vp_host_events$/.test(String(u)) && /host_new_told/.test(o.body)) return RS(503, {}); return _f9(u, o); };
  var b9e = await call('/host-signup/begin', four()), v9e = await call('/host-signup/verify', { start_id: b9e.body.start_id, code: lastCode() });
  globalThis.fetch = _f9;
  check('v3: the told row will not write AFTER the email went: one email to HQ (never lost), the sign-up still made, logged', v9e.body.outcome === 'made' && hqMail().length === 1 && LOGS.some(function (l) { return /host_new_told: sent, but the trail would not take the row/.test(l); }), [v9e.body, LOGS]);

  /* 10. THE TICK (Jobs row 719, option (a), main 23 Dec 2026; Terms 12.12 "You accept these Terms when you sign up as a host").
     The page's "I agree to the Terms" box must be ticked: /host-signup/begin REFUSES a start without terms === true (400,
     field terms, plain words), before the bot check, before any text cap is counted, before any code is texted; the signed
     start carries a: 1 (the tick), a resend carries it on, and /host-signup/verify REFUSES a start without it (a start
     minted before this shipped, or any start that did not come through the tick): nothing made, no login, no record. */
  section('10. The tick: a host sign-up without "I agree to the Terms" is refused at the Worker (fail closed), with it as before');
  var SRC10 = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  var SW10 = (new RegExp("\\nconst VPH_TERMS_SIGNUP_WORDS = '([^']*)';").exec(SRC10) || [])[1];
  function noTick(o) { var f = four(o); delete f.terms; return f; }
  /* The old page's grace (VHS_TICK_GRACE_UNTIL, section 10b): an ABSENT key is let through until then, so the "no tick at
     all" checks here run on a clock just past it (AFTER), and a key that is there but not true runs on today's clock. */
  var GRACE10 = (new RegExp("\\nconst VHS_TICK_GRACE_UNTIL = Date\\.parse\\('([^']*)'\\);").exec(SRC10) || [])[1];   // read from the Worker's text (its consts are not globals here)
  var VHS_TICK_GRACE_UNTIL = GRACE10 ? Date.parse(GRACE10) : NaN;
  var VPH_TERMS_SIGNUP_OLD_WORDS = (new RegExp("\\nconst VPH_TERMS_SIGNUP_OLD_WORDS = '([^']*)';").exec(SRC10) || [])[1];
  var NOW10 = Date.now, AFTER10 = function () { return VHS_TICK_GRACE_UNTIL + 60000; };
  world();
  Date.now = AFTER10;
  var n10 = await call('/host-signup/begin', noTick());
  check('NO tick (after the grace): begin answers 400, field terms, "Reload this page, then tick the box to agree to the Terms.", nothing texted, Cloudflare not asked, no code marker filed',
    n10.status === 400 && n10.body.field === 'terms' && n10.body.error === 'Reload this page, then tick the box to agree to the Terms.' && !n10.body.start_id &&
    TEXTS.length === 0 && TS_CALLS === 0 && DB.vp_help_limits.filter(function (r) { return /^hsl:/.test(r.key); }).length === 0 && !Object.keys(HITS).some(function (k) { return /^hsl:|^hstart:m:day:|^start:m:/.test(k); }), [n10, TEXTS.length, TS_CALLS, HITS]);
  check('...and nothing made: no login, no host account, no event, no audit row, no email', AUTH.length === 0 && hosts().length === 0 && DB.vp_host_events.length === 0 && DB.vp_admin_audit.length === 0 && sent.length === 0, [AUTH, hosts(), DB.vp_host_events]);
  Date.now = NOW10;
  var odd10 = [], oddw10 = [];
  for (var q10 = 0; q10 < 8; q10++) { var tv10 = ['true', 1, 'yes', 'on', false, null, [true], {}][q10], ow10 = await call('/host-signup/begin', four({ terms: tv10 })); odd10.push(ow10.status); oddw10.push(ow10.body.error); }
  check('ONLY terms === true counts as the tick, grace or not ("true", 1, yes, on, false, null, [true], {} are each refused 400 with the tick words AT ONCE, nothing texted)',
    Date.now() < VHS_TICK_GRACE_UNTIL && odd10.join() === '400,400,400,400,400,400,400,400' && oddw10.every(function (w) { return w === 'Tick the box to agree to the Terms.'; }) && TEXTS.length === 0, [odd10, oddw10]);
  var bad10 = await call('/host-signup/begin', four({ name: '', terms: false }));
  check('a missing name still says the name first (the field order the page shows), never the tick', bad10.status === 400 && bad10.body.field === 'name', bad10.body);
  var hpT10 = TEXTS.length, hp10 = await call('/host-signup/begin', four({ website: 'http://spam.example', terms: false }));
  check('the honeypot still answers its quiet ok before the tick is looked at (a bot learns nothing), nothing texted by it', hp10.status === 200 && hp10.body.ok === true && TEXTS.length === hpT10 && !/^[^.]+\.[^.]+$/.test(hp10.body.start_id || ''), hp10.body);
  world();
  var y10 = await call('/host-signup/begin', four()), y10p = payload(y10.body.start_id);
  check('WITH the tick: begin as before (ok, one code texted), and the signed start carries a: 1', y10.status === 200 && y10.body.ok && TEXTS.length === 1 && y10p.a === 1, [y10.body, y10p]);
  var y10v = await call('/host-signup/verify', { start_id: y10.body.start_id, code: lastCode() });
  var tr10 = DB.vp_host_events.filter(function (e) { return e.action === 'host_terms_accepted'; });
  check('...verify makes the host as before, and the ONE Terms record holds the tick words (VPH_TERMS_SIGNUP_WORDS = the page\'s label) and ticked: true',
    y10v.body.outcome === 'made' && hosts().length === 1 && tr10.length === 1 && SW10 === 'I agree to the Terms and Privacy Policy.' && tr10[0].detail.words === SW10 &&
    tr10[0].detail.ticked === true && tr10[0].detail.where === 'signup_page' && tr10[0].detail.source === 'self_signup', [y10v.body, tr10, SW10]);
  world();
  var r10 = await call('/host-signup/begin', four()), r10s = await call('/host-signup/resend', { start_id: r10.body.start_id });
  check('a resend carries the tick on: the new start has a: 1 and its code makes the host', !!r10s.body.start_id && payload(r10s.body.start_id).a === 1 &&
    (await call('/host-signup/verify', { start_id: r10s.body.start_id, code: lastCode() })).body.outcome === 'made', r10s.body);
  /* A start with NO marker at all (no a, no o: as the OLD live Worker mints every start, review-host-terms-tick-28dec-grace
     SHOULD 1): signed right. In the grace it is the old page's flow under the old Worker (a host mid-code at deploy), so it
     is MADE with the old page's words and no ticked; after the grace it is refused with the reload words. A start whose
     marker is THERE but not 1 (a: 0, o: 2) is never one the Worker minted: refused even in the grace. */
  var OLDW10 = 'By starting you agree to the Terms and Conditions and Privacy Policy.';   // dfe492151 venueplay/host-signup.html, word for word
  function terms10a() { return DB.vp_host_events.filter(function (e) { return e.action === 'host_terms_accepted'; }); }
  world();
  var o10 = await call('/host-signup/begin', four()), o10c = lastCode(), o10p = payload(o10.body.start_id); delete o10p.a;
  var o10v = await call('/host-signup/verify', { start_id: reSign(o10p, 's'), code: o10c }), o10t = terms10a();
  check('a signed start with NO marker (no a, no o: the old Worker\'s) IN the grace: verify MAKES the host, and the ONE Terms record holds the OLD page\'s words and NO ticked',
    Date.now() < VHS_TICK_GRACE_UNTIL && !('a' in o10p) && !('o' in o10p) && o10v.body.outcome === 'made' && hosts().length === 1 && o10t.length === 1 &&
    o10t[0].detail.words === OLDW10 && !('ticked' in o10t[0].detail) && o10t[0].detail.where === 'signup_page' && o10t[0].detail.source === 'self_signup', [o10v.body, o10t]);
  world();
  var om10 = await call('/host-signup/begin', four()), om10p = payload(om10.body.start_id); delete om10p.a;
  var om10r = await call('/host-signup/resend', { start_id: reSign(om10p, 's') }), om10rp = om10r.body.start_id ? payload(om10r.body.start_id) : {};
  var om10v = om10r.body.start_id ? await call('/host-signup/verify', { start_id: om10r.body.start_id, code: lastCode() }) : { body: {} }, om10t = terms10a();
  check('...Send it again on a marker-less start IN the grace sends a new code signed o: 1, never a: 1, and that code makes the host with the OLD words, no ticked',
    Date.now() < VHS_TICK_GRACE_UNTIL && TEXTS.length === 2 && om10rp.o === 1 && !('a' in om10rp) && om10v.body.outcome === 'made' && om10t.length === 1 &&
    om10t[0].detail.words === OLDW10 && !('ticked' in om10t[0].detail), [om10r.body, om10rp, om10v.body, om10t]);
  world(); Date.now = function () { return VHS_TICK_GRACE_UNTIL - 60000; };
  var ox10 = await call('/host-signup/begin', four()), ox10c = lastCode(), ox10p = payload(ox10.body.start_id); delete ox10p.a;
  Date.now = function () { return VHS_TICK_GRACE_UNTIL + 60000; };
  var ox10v = await call('/host-signup/verify', { start_id: reSign(ox10p, 's'), code: ox10c });
  check('a signed start with NO marker AFTER the grace: verify REFUSES (400, terms: true, reload words), no login made, no host account, no Terms record',
    ox10v.status === 400 && ox10v.body.terms === true && ox10v.body.error === 'Reload this page, then tick the box to agree to the Terms.' &&
    AUTH.length === 0 && hosts().length === 0 && DB.vp_host_events.length === 0 && GL.length === 0, [ox10v, AUTH, hosts()]);
  var ox10r = await call('/host-signup/resend', { start_id: reSign(ox10p, 's') });
  Date.now = NOW10;
  check('...and after the grace a resend of it sends no code (a marker-less start can never mint one then)', !ox10r.body.start_id && TEXTS.length === 1, [ox10r.body, TEXTS.length]);
  var bm10 = [];
  for (var q10m = 0; q10m < 2; q10m++) {
    world();
    var bm10b = await call('/host-signup/begin', four()), bm10c = lastCode(), bm10p = payload(bm10b.body.start_id); delete bm10p.a;
    if (q10m === 0) bm10p.a = 0; else bm10p.o = 2;
    var bm10v = await call('/host-signup/verify', { start_id: reSign(bm10p, 's'), code: bm10c }), bm10r = await call('/host-signup/resend', { start_id: reSign(bm10p, 's') });
    bm10.push(bm10v.status + ' ' + bm10v.body.terms + ' ' + bm10v.body.error + ' | ' + (bm10r.body.start_id ? 'sent' : 'none') + ' ' + TEXTS.length + ' ' + AUTH.length + ' ' + hosts().length + ' ' + DB.vp_host_events.length);
  }
  check('a start with a marker THERE but not 1 (a: 0, then o: 2) IN the grace: verify REFUSES (400, terms: true, reload words), resend sends nothing, nothing made',
    Date.now() < VHS_TICK_GRACE_UNTIL && bm10.length === 2 && bm10.every(function (x) { return x === '400 true Reload this page, then tick the box to agree to the Terms. | none 1 0 0 0'; }), bm10);
  /* THE OLD HOST: already a host with a Terms record from before the tick (the old "By starting" words, no ticked). */
  world();
  AUTH.push({ id: 'a0000000-0000-4000-8000-0000000000d1', email: '', phone: '61412345678' });
  DB.vp_host_accounts.push({ id: 'h-d1', auth_user_id: 'a0000000-0000-4000-8000-0000000000d1', trading_name: 'Rock Trivia', status: 'active', src: 'hosts' });
  var old10 = { id: 'e-d1', host_id: 'h-d1', action: 'host_terms_accepted', at: '2026-12-05T01:00:00Z',
    detail: { accepted_at: '2026-12-05T01:00:00Z', source: 'self_signup', where: 'signup_page', words: 'By starting you agree to the Terms and Conditions and Privacy Policy.' } };
  DB.vp_host_events.push(old10); var old10was = JSON.stringify(old10);
  var a10 = await call('/host-signup/begin', four()), a10v = await call('/host-signup/verify', { start_id: a10.body.start_id, code: lastCode() });
  check('an OLD host (accepted before the tick) who uses the page again: already, still one host account, its old record untouched, NO second record',
    a10v.body.outcome === 'already' && hosts().length === 1 && DB.vp_host_events.filter(function (e) { return e.action === 'host_terms_accepted'; }).length === 1 &&
    JSON.stringify(DB.vp_host_events.filter(function (e) { return e.id === 'e-d1'; })[0]) === old10was, [a10v.body, DB.vp_host_events]);
  Date.now = AFTER10; var a10n = await call('/host-signup/begin', noTick()); Date.now = NOW10;
  check('...but even an old host is refused at begin without the tick (after the grace; the page always asks; nothing texted)', a10n.status === 400 && a10n.body.field === 'terms' && TEXTS.length === 1, a10n.body);
  /* ...and an OLD host HQ added, who accepted on their host page before the tick: the "already" path asks vphTermsRecord
     (vphHqFirstProof), which must read their record and write nothing (no second record, no welcome). */
  world();
  AUTH.push({ id: 'a0000000-0000-4000-8000-0000000000d2', email: '', phone: '61412345678' });
  DB.vp_host_accounts.push({ id: 'h-d2', auth_user_id: 'a0000000-0000-4000-8000-0000000000d2', trading_name: 'Rock Trivia', status: 'active', src: 'hq', created_at: '2026-12-20T00:00:00Z' });
  var oldq10 = { id: 'e-d2', host_id: 'h-d2', action: 'host_terms_accepted', at: '2026-12-21T01:00:00Z',
    detail: { accepted_at: '2026-12-21T01:00:00Z', source: 'hq_added', where: 'host_page', words: 'By using your host plan you agree to the venueplay Terms and Conditions and Privacy Policy.' } };
  DB.vp_host_events.push(oldq10); var oldq10was = JSON.stringify(oldq10);
  var q10b = await call('/host-signup/begin', four()), q10v = await call('/host-signup/verify', { start_id: q10b.body.start_id, code: lastCode() });
  check('an OLD host HQ added (accepted on their host page before the tick) who uses the page: already, its record untouched, NO second record, no welcome sent',
    q10v.body.outcome === 'already' && DB.vp_host_events.filter(function (e) { return e.action === 'host_terms_accepted'; }).length === 1 &&
    JSON.stringify(DB.vp_host_events.filter(function (e) { return e.id === 'e-d2'; })[0]) === oldq10was && mine().length === 0, [q10v.body, DB.vp_host_events, mine().length]);

  /* 10b. THE OLD PAGE'S GRACE (review-host-terms-tick-28dec MUST 1, option 1). release.py deploys the Worker BEFORE Pages, and
     a host may have the old page open: it sends NO terms key. Until VHS_TICK_GRACE_UNTIL (fixed: Thu 7 Jan 2027 00:00
     Brisbane) that start is let through with o: 1 and a TRUE record (the old page's words, no ticked); a key that is there
     but not true is refused at once; after the date an absent key is refused with reload words, and an o: 1 start too. */
  section('10b. The old page\'s grace: no terms key let through (old words, no ticked) until a fixed date, then refused with "reload"');
  var OLDW = 'By starting you agree to the Terms and Conditions and Privacy Policy.';   // dfe492151 venueplay/host-signup.html, word for word
  var LIMIT10 = Date.parse('2027-01-20T00:00:00Z');
  check('the grace ends on a FIXED date no later than 20 Jan 2027 (2027-01-06T14:00:00Z = Thu 7 Jan 00:00 Brisbane): nobody extends it quietly',
    GRACE10 === '2027-01-06T14:00:00Z' && VHS_TICK_GRACE_UNTIL === Date.parse('2027-01-06T14:00:00Z') && VHS_TICK_GRACE_UNTIL <= LIMIT10, GRACE10);
  check('CALENDAR LIMIT: today is before 20 Jan 2027 (after it, take the grace out of the Worker: VHS_TICK_GRACE_UNTIL, o: 1, VPH_TERMS_SIGNUP_OLD_WORDS, and this section)',
    NOW10() < LIMIT10, new Date(NOW10()).toISOString());
  check('the old words kept are the old page\'s, word for word (VPH_TERMS_SIGNUP_OLD_WORDS)', VPH_TERMS_SIGNUP_OLD_WORDS === OLDW, VPH_TERMS_SIGNUP_OLD_WORDS);
  function terms10() { return DB.vp_host_events.filter(function (e) { return e.action === 'host_terms_accepted'; }); }
  world(); Date.now = function () { return VHS_TICK_GRACE_UNTIL - 5 * 60000; };   // in the grace, 5 minutes before it ends
  var g10 = await call('/host-signup/begin', noTick()), g10p = g10.body.start_id ? payload(g10.body.start_id) : {};
  check('ABSENT key IN the grace (an old tab): begin as before (ok, one code texted), the start carries o: 1 and NOT a: 1',
    g10.status === 200 && g10.body.ok === true && TEXTS.length === 1 && g10p.o === 1 && !('a' in g10p), [g10, g10p]);
  var g10r = await call('/host-signup/resend', { start_id: g10.body.start_id }), g10rp = g10r.body.start_id ? payload(g10r.body.start_id) : {};
  check('...Send it again in the grace sends a new code, still o: 1 and never a: 1', !!g10r.body.start_id && TEXTS.length === 2 && g10rp.o === 1 && !('a' in g10rp), [g10r.body, g10rp]);
  var g10v = await call('/host-signup/verify', { start_id: g10r.body.start_id, code: lastCode() }), g10t = terms10();
  check('...its code makes the host, and the ONE Terms record holds the OLD page\'s words and NO ticked (every record stays true)',
    g10v.body.outcome === 'made' && hosts().length === 1 && g10t.length === 1 && g10t[0].detail.words === OLDW && !('ticked' in g10t[0].detail) &&
    g10t[0].detail.where === 'signup_page' && g10t[0].detail.source === 'self_signup', [g10v.body, g10t]);
  world(); Date.now = function () { return VHS_TICK_GRACE_UNTIL - 5 * 60000; };
  var gp10 = [];
  for (var q10b = 0; q10b < 4; q10b++) { var gv10 = ['true', 1, false, null][q10b], gr10 = await call('/host-signup/begin', four({ terms: gv10 })); gp10.push(gr10.status + ' ' + gr10.body.error); }
  check('a key THERE but not true IN the grace ("true", 1, false, null) is refused at once with the tick words, nothing texted, Cloudflare not asked',
    gp10.every(function (x) { return x === '400 Tick the box to agree to the Terms.'; }) && TEXTS.length === 0 && TS_CALLS === 0, gp10);
  world(); Date.now = function () { return VHS_TICK_GRACE_UNTIL; };   // the first moment AFTER the grace
  var x10 = await call('/host-signup/begin', noTick());
  check('ABSENT key AFTER the grace: refused 400, field terms, "Reload this page, then tick the box to agree to the Terms.", nothing texted, Cloudflare not asked, nothing made',
    x10.status === 400 && x10.body.field === 'terms' && x10.body.error === 'Reload this page, then tick the box to agree to the Terms.' && !x10.body.start_id &&
    TEXTS.length === 0 && TS_CALLS === 0 && AUTH.length === 0 && hosts().length === 0, x10);
  /* An o: 1 start minted in the grace, its code typed after it: refused; an a: 1 start across the same edge: made. */
  world(); Date.now = function () { return VHS_TICK_GRACE_UNTIL - 60000; };
  var e10 = await call('/host-signup/begin', noTick()), e10c = lastCode();
  Date.now = function () { return VHS_TICK_GRACE_UNTIL + 60000; };
  var e10r = await call('/host-signup/resend', { start_id: e10.body.start_id });
  var e10v = await call('/host-signup/verify', { start_id: e10.body.start_id, code: e10c });
  check('an o: 1 start AFTER the grace: verify refuses (400, terms: true, reload words), Send it again sends nothing; no login, no host, no record',
    payload(e10.body.start_id).o === 1 && e10v.status === 400 && e10v.body.terms === true && e10v.body.error === 'Reload this page, then tick the box to agree to the Terms.' &&
    !e10r.body.start_id && TEXTS.length === 1 && AUTH.length === 0 && hosts().length === 0 && terms10().length === 0, [e10v, e10r.body, TEXTS.length]);
  world(); Date.now = function () { return VHS_TICK_GRACE_UNTIL - 60000; };
  var k10 = await call('/host-signup/begin', four()), k10c = lastCode();
  Date.now = function () { return VHS_TICK_GRACE_UNTIL + 60000; };
  var k10v = await call('/host-signup/verify', { start_id: k10.body.start_id, code: k10c }), k10t = terms10();
  check('an a: 1 start (the tick) verifies on either side of the grace: made, its record holds the tick words and ticked: true',
    payload(k10.body.start_id).a === 1 && !('o' in payload(k10.body.start_id)) && k10v.body.outcome === 'made' && k10t.length === 1 && k10t[0].detail.words === SW10 && k10t[0].detail.ticked === true, [k10v.body, k10t]);
  /* An HQ-added host with no record yet, on an old tab in the grace: the "already" path's record (vphHqFirstProof) is true too. */
  world(); Date.now = function () { return VHS_TICK_GRACE_UNTIL - 5 * 60000; };
  AUTH.push({ id: 'a0000000-0000-4000-8000-0000000000d3', email: '', phone: '61412345678' });
  DB.vp_host_accounts.push({ id: 'h-d3', auth_user_id: 'a0000000-0000-4000-8000-0000000000d3', trading_name: 'Rock Trivia', status: 'active', src: 'hq', created_at: '2026-12-20T00:00:00Z' });
  var h10 = await call('/host-signup/begin', noTick()), h10v = await call('/host-signup/verify', { start_id: h10.body.start_id, code: lastCode() }), h10t = terms10();
  check('an HQ-added host on an old tab in the grace: already, ONE record with the OLD words and no ticked',
    h10v.body.outcome === 'already' && h10t.length === 1 && h10t[0].detail.words === OLDW && !('ticked' in h10t[0].detail) && h10t[0].detail.source === 'hq_added', [h10v.body, h10t]);
  Date.now = NOW10;

  print('');
  if (bad) print(bad + ' of ' + ran + ' checks FAILED'); else print('ALL ' + ran + ' CHECKS PASSED');
}
main().catch(function (e) { print('CRASH ' + (e && e.stack || e)); });
