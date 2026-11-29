/* HOST SIGN-UP, THE WORKER ROUTES, RUN (INBOX 854/973, 30 Nov 2026; builds/host-signup-design-30nov.md, slice S2).
   Runs the REAL billing Worker (tools/rig-billing-worker.js) through its REAL router against the rig's fake database, a fake
   Auth, a fake SMS hook and a fake of main's host-account function (vp_host_signup_make, the contract in the design file):
     1. switched off by default: every route 503 "not switched on", nothing made or sent;
     2. begin: what is checked, the honeypot, the bot check, the limits, the code texted to the mobile typed;
     3. verify: a wrong code, five tries, ten minutes, one request wins, a NEW phone login (no email on it), a login a venue
        already made REUSED, already a host, the function refusing (held for HQ with a ticket), main's migration not run;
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
var TEXTS = [], AUTH = [], HITS = {}, RPC = [], RPC_MODE = 'ok', HOSTS = {}, AUTH_FAIL = 0;
var rigFetch = globalThis.fetch;
function RS(st, b) { return Promise.resolve({ ok: st < 300, status: st, json: function () { return Promise.resolve(b); }, text: function () { return Promise.resolve(JSON.stringify(b)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  if (u.indexOf('sms-hook.example') !== -1) { TEXTS.push({ body: JSON.parse(opts.body) }); return RS(200, {}); }
  if (u.indexOf('/rest/v1/rpc/vp_help_hit') !== -1) { var hb = JSON.parse(opts.body); HITS[hb.p_key] = (HITS[hb.p_key] || 0) + 1; return RS(200, HITS[hb.p_key] <= hb.p_limit); }
  if (u.indexOf('challenges.cloudflare.com') !== -1) return RS(200, { success: JSON.parse(opts.body).response === 'human' });
  /* main's host-account function, faked to its contract: idempotent per login */
  if (u.indexOf('/rest/v1/rpc/vp_host_signup_make') !== -1) {
    var p = JSON.parse(opts.body).p; RPC.push(p);
    if (RPC_MODE === 'missing') return RS(404, { code: 'PGRST202', message: 'Could not find the function' });
    if (RPC_MODE === 'refuse') return RS(200, { ok: false, reason: 'a test refusal' });
    if (RPC_MODE === 'error') return RS(500, { message: 'boom' });
    if (HOSTS[p.auth_user_id]) return RS(200, { ok: true, host_id: HOSTS[p.auth_user_id], created: false });
    HOSTS[p.auth_user_id] = 'h0000000-0000-4000-8000-' + ('000000000000' + RPC.length).slice(-12);
    return RS(200, { ok: true, host_id: HOSTS[p.auth_user_id], created: true });
  }
  if (method === 'PATCH' && /\/rest\/v1\/vp_host_signup_starts\?/.test(u) && /return=representation/.test(JSON.stringify((opts && opts.headers) || {}))) {
    var want = {}; u.split('?')[1].split('&').forEach(function (q) { var i = q.indexOf('='); var k = q.slice(0, i), v = decodeURIComponent(q.slice(i + 1)); if (/^eq\./.test(v)) want[k] = v.slice(3); });
    var ch = JSON.parse(opts.body), hit = (DB.vp_host_signup_starts || []).filter(function (r) { for (var k in want) if (String(r[k]) !== want[k]) return false; return true; });
    hit.forEach(function (r) { for (var k in ch) r[k] = ch[k]; });
    return RS(200, hit.map(function (r) { return { id: r.id }; }));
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
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; TEXTS = []; AUTH = []; HITS = {}; RPC = []; RPC_MODE = 'ok'; HOSTS = {}; AUTH_FAIL = 0; LOGS = []; STRIPE_HIT = 0;
  ['vp_host_signup_starts', 'vp_admin_audit', 'vp_help_tickets', 'vp_venues', 'vp_venue_staff', 'venueplay_founding', 'vp_players', 'vp_prospects', 'vp_signup_starts'].forEach(function (t) { DB[t] = []; });
  ENV.SEND_SMS_HOOK_URL = 'https://sms-hook.example/'; ENV.SEND_SMS_HOOK_SECRET = 'dGVzdC1zZWNyZXQtb25seQ==';
  if (on === false) delete ENV.HOST_SIGNUP; else ENV.HOST_SIGNUP = on || 'on';
  delete ENV.HOST_SIGNUP_CARD;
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
function four(o) { return Object.assign({ name: 'Sam Host', mobile: '0412 345 678', business: 'Rock Trivia', email: 'Sam@RockTrivia.example' }, o || {}); }
function lastCode() { return TEXTS.length ? TEXTS[TEXTS.length - 1].body.sms.otp : null; }
function starts() { return DB.vp_host_signup_starts; }
function audit(a) { return DB.vp_admin_audit.filter(function (r) { return r.action === a; }); }
async function signUp(o) { var b = await call('/host-signup/begin', four(o)); if (b.status !== 200) return { begin: b }; var v = await call('/host-signup/verify', { start_id: b.body.start_id, code: lastCode() }); return { begin: b, verify: v }; }

async function main() {
  section('1. Switched off by default: nothing made, nothing sent');
  world(false);
  var routes = ['/host-signup/begin', '/host-signup/resend', '/host-signup/verify', '/host-signup/card'];
  var offs = [];
  for (var i = 0; i < routes.length; i++) offs.push(await call(routes[i], four({ start_id: 'x', code: '123456' })));
  check('HOST_SIGNUP unset: every route answers 503 off with the hello@ words', offs.every(function (r) { return r.status === 503 && r.body.off === true && /not switched on just yet\. Email hello@venueplay\.com\.au/.test(r.body.error); }), offs);
  check('and nothing was written, texted, logged in or asked of the host function', starts().length === 0 && TEXTS.length === 0 && AUTH.length === 0 && RPC.length === 0);
  world('yes');
  check('only the word on switches it (yes, true or 1 is still off)', (await call('/host-signup/begin', four())).status === 503 && starts().length === 0);
  world(); delete ENV.SEND_SMS_HOOK_URL;
  check('on, but no SMS hook settings: still off (no code could be sent)', (await call('/host-signup/begin', four())).status === 503 && starts().length === 0);
  world(); FAIL['vp_host_signup_starts:POST'] = 1;
  var nm = await call('/host-signup/begin', four());
  check('on, but main\'s migration not run (the start table refuses): 503 off, no text', nm.status === 503 && nm.body.off === true && TEXTS.length === 0, nm);

  section('2. Begin: what is checked, the honeypot, the bot check, the limits');
  world();
  var cases = [[{ name: '' }, 'name'], [{ mobile: '07 5228 3667' }, 'mobile'], [{ mobile: '12' }, 'mobile'], [{ business: '  ' }, 'business'], [{ email: 'nope' }, 'email'], [{ email: 'a,b@c.example' }, 'email']];
  var fr = [];
  for (var c = 0; c < cases.length; c++) fr.push(await call('/host-signup/begin', four(cases[c][0])));
  check('a blank name, a landline, a short number, a blank business, a bad email or one with a comma: 400 naming the field', fr.every(function (r, k) { return r.status === 400 && r.body.field === cases[k][1]; }) && starts().length === 0 && TEXTS.length === 0, fr);
  var hp = await call('/host-signup/begin', four({ website: 'http://spam.example' }));
  check('the honeypot filled: answered as if it worked, nothing made or texted', hp.status === 200 && hp.body.ok && starts().length === 0 && TEXTS.length === 0, hp);
  ENV.TURNSTILE_SECRET = 'ts'; var tsr = await call('/host-signup/begin', four({ turnstile: 'robot' }));
  check('the bot check switched on and failed: 403, nothing made', tsr.status === 403 && tsr.body.bot === true && starts().length === 0, tsr);
  var tsok = await call('/host-signup/begin', four({ turnstile: 'human' })); delete ENV.TURNSTILE_SECRET;
  check('the bot check passed: a start is made', tsok.status === 200 && starts().length === 1, tsok);
  world();
  var ok1 = await call('/host-signup/begin', four({ src: 'cold_email' }));
  var r0 = starts()[0];
  check('a start row with what they typed: mobile as +614, email lower case, the source kept, pending', ok1.status === 200 && r0 && r0.mobile === '+61412345678' && r0.email === 'sam@rocktrivia.example' && r0.business_name === 'Rock Trivia' && r0.contact_name === 'Sam Host' && r0.src === 'cold_email' && r0.outcome === 'pending', r0);
  check('one code texted to that mobile through the SMS hook, kept only as a hash', TEXTS.length === 1 && TEXTS[0].body.user.phone === '+61412345678' && /^\d{6}$/.test(lastCode()) && r0.code_hash && r0.code_hash.length === 64 && JSON.stringify(r0).indexOf(lastCode()) === -1, r0);
  check('an unknown source is kept as hosts', (await call('/host-signup/begin', four({ src: 'evil', mobile: '0400 000 222' }))).status === 200 && starts()[1].src === 'hosts');
  world();
  var lim = []; for (var k2 = 0; k2 < 4; k2++) lim.push((await call('/host-signup/begin', four())).status);
  check('three codes an hour per mobile, the fourth is 429', JSON.stringify(lim) === '[200,200,200,429]', lim);
  world();
  var net = { 'cf-connecting-ip': '10.9.9.9' }, nl = [];
  for (var k3 = 0; k3 < 9; k3++) nl.push((await call('/host-signup/begin', four({ mobile: '04000001' + ('0' + k3).slice(-2) }), net)).status);
  check('eight starts an hour per network, the ninth is 429', nl.slice(0, 8).every(function (s) { return s === 200; }) && nl[8] === 429, nl);

  section('3. Verify: the code, one request wins, the phone login, the host account');
  world();
  var b1 = await call('/host-signup/begin', four());
  var wrong = await call('/host-signup/verify', { start_id: b1.body.start_id, code: '000000' === lastCode() ? '111111' : '000000' });
  check('a wrong code: 400 and a try counted, nothing made', wrong.status === 400 && starts()[0].attempts === 1 && AUTH.length === 0 && RPC.length === 0, wrong);
  var v1 = await call('/host-signup/verify', { start_id: b1.body.start_id, code: lastCode() });
  check('the right code: made, with the business, the last 3 digits and the text-code sign-in for that mobile', v1.status === 200 && v1.body.outcome === 'made' && v1.body.business === 'Rock Trivia' && v1.body.mobile_end === '678' && v1.body.signin_url === '/app/?signin=sms#m=0412345678', v1);
  check('ONE new phone login: the mobile confirmed, NO email on the login (the typed address signs nobody in)', AUTH.length === 1 && AUTH[0].body.phone === '+61412345678' && AUTH[0].body.phone_confirm === true && !AUTH[0].body.email && AUTH[0].body.user_metadata.host_signup === true, AUTH[0]);
  check('the host function asked once with the contract fields', RPC.length === 1 && JSON.stringify(Object.keys(RPC[0]).sort()) === JSON.stringify(['auth_user_id', 'business_name', 'contact_name', 'display_name', 'email', 'mobile', 'src', 'start_id']) && RPC[0].auth_user_id === AUTH[0].id && RPC[0].email === 'sam@rocktrivia.example' && RPC[0].display_name === 'Rock Trivia', RPC);
  check('the start row: made, with the login and the host id', starts()[0].outcome === 'made' && starts()[0].auth_user_id === AUTH[0].id && /^h0/.test(starts()[0].host_id), starts()[0]);
  check('no venue, no staff row, no founding row, no player row, no Stripe call', DB.vp_venues.length === 0 && DB.vp_venue_staff.length === 0 && DB.venueplay_founding.length === 0 && DB.vp_players.length === 0 && stripeCalls.length === 0 && STRIPE_HIT === 0);
  var au = audit('host_signup_made');
  check('one audit row on login:<id> with the last 3 digits only (no mobile, no email, no code)', au.length === 1 && au[0].target === 'login:' + AUTH[0].id && au[0].detail.to_last3 === '678' && JSON.stringify(au[0]).indexOf('412345678') === -1 && JSON.stringify(au[0]).indexOf('rocktrivia') === -1, au);
  var again = await call('/host-signup/verify', { start_id: b1.body.start_id, code: lastCode() });
  check('the same code again (a double tap, a second tab): done_before, nothing made twice', again.body.outcome === 'done_before' && AUTH.length === 1 && RPC.length === 1, again);

  world();
  AUTH.push({ id: 'a0000000-0000-4000-8000-00000000beef', email: 'owner@pub.example', phone: '61412345678' });   // a host a venue already added
  var re = await signUp();
  check('a login a venue already made for this mobile is REUSED: no second login, the host account on it', re.verify.body.outcome === 'made' && AUTH.length === 1 && RPC[0].auth_user_id === 'a0000000-0000-4000-8000-00000000beef', re.verify);
  var al = await signUp();
  check('signing up again on a host login: already, with the sign-in for that mobile, no second account', al.verify.body.outcome === 'already' && al.verify.body.signin_url === '/app/?signin=sms#m=0412345678' && starts()[1].outcome === 'already' && Object.keys(HOSTS).length === 1, al.verify);

  world(); RPC_MODE = 'refuse';
  var hr = await signUp();
  check('the host function refuses: held for HQ ("we\'ll get you set up"), ONE sales ticket with what they typed', hr.verify.body.outcome === 'held' && /usually within a business day/.test(hr.verify.body.message) && DB.vp_help_tickets.length === 1 && /Host sign-up to finish: Rock Trivia/.test(DB.vp_help_tickets[0].subject) && /a test refusal/.test(DB.vp_help_tickets[0].message) && starts()[0].outcome === 'held', [hr.verify, DB.vp_help_tickets]);
  world(); RPC_MODE = 'error';
  var he = await signUp();
  check('the host function errors: held the same way, the reason never shown to the person', he.verify.body.outcome === 'held' && !/500|boom/.test(JSON.stringify(he.verify.body)) && DB.vp_help_tickets.length === 1, he.verify);
  world(); RPC_MODE = 'missing';
  var hm = await signUp();
  check('main\'s host function not there yet: 503 off, the start put back to pending, no ticket', hm.verify.status === 503 && hm.verify.body.off === true && starts()[0].outcome === 'pending' && DB.vp_help_tickets.length === 0, hm.verify);
  world(); AUTH_FAIL = 1;
  var b5 = await call('/host-signup/begin', four());
  var af = await call('/host-signup/verify', { start_id: b5.body.start_id, code: lastCode() });
  check('Auth will not answer the login read: 503, nothing claimed or made (fails closed)', af.status === 503 && starts()[0].outcome === 'pending' && AUTH.length === 0 && RPC.length === 0, af);
  var af2 = await call('/host-signup/verify', { start_id: b5.body.start_id, code: lastCode() });
  check('and the same code then works once Auth answers', af2.body.outcome === 'made', af2);

  world();
  var b6 = await call('/host-signup/begin', four()), c6 = lastCode(), tries = [];
  for (var t = 0; t < 5; t++) tries.push((await call('/host-signup/verify', { start_id: b6.body.start_id, code: c6 === '999999' ? '888888' : '999999' })).status);
  var after5 = await call('/host-signup/verify', { start_id: b6.body.start_id, code: c6 });
  check('five wrong codes spend the start: the right one after is 410 gone', JSON.stringify(tries) === '[400,400,400,400,400]' && after5.status === 410 && after5.body.gone === true, [tries, after5]);
  world();
  var b7 = await call('/host-signup/begin', four()); starts()[0].code_expires_at = new Date(Date.now() - 1000).toISOString();
  check('a code older than ten minutes: 410 gone', (await call('/host-signup/verify', { start_id: b7.body.start_id, code: lastCode() })).status === 410);
  check('a start id that is not one: 410 gone (nothing said about it)', (await call('/host-signup/verify', { start_id: 'nope', code: '123456' })).status === 410);
  world();
  var b8 = await call('/host-signup/begin', four()), first = lastCode();
  var rs = await call('/host-signup/resend', { start_id: b8.body.start_id });
  check('Send it again: a new code to the same mobile, the old one dies', rs.body.ok && TEXTS.length === 2 && TEXTS[1].body.user.phone === '+61412345678' && (await call('/host-signup/verify', { start_id: b8.body.start_id, code: first === lastCode() ? 'x' : first })).status === 400);
  var rsj = await call('/host-signup/resend', { start_id: 'junk' });
  check('a resend for a start that is not one: the same ok answer, nothing sent', rsj.body.ok && TEXTS.length === 2);

  section('4. The card step is a contract only; nothing logged that names a person');
  world();
  var cd = await call('/host-signup/card', { start_id: 'x' });
  ENV.HOST_SIGNUP_CARD = 'on'; var cd2 = await call('/host-signup/card', { start_id: 'x' });
  check('the card step: 503 off unless HOST_SIGNUP_CARD is on, then 501 not built, and never a Stripe call', cd.status === 503 && cd.body.off && cd2.status === 501 && cd2.body.not_built && stripeCalls.length === 0 && STRIPE_HIT === 0, [cd, cd2]);
  world(); RPC_MODE = 'refuse'; await signUp(); world(); await signUp();
  check('no log line holds a mobile, an email or a code', LOGS.every(function (l) { return !/412345678|0412|rocktrivia|\b\d{6}\b/i.test(l); }), LOGS);
  var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  var block = src.slice(src.indexOf("const VPH_STARTS = "), src.indexOf("async function vphCard("));
  check('the host sign-up code calls no Stripe, no Instantly and no player table', block.length > 2000 && !/stripe|instantly|vp_players|vp_members|vp_player_consents/i.test(block.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')));

  print('');
  if (bad) print(bad + ' of ' + ran + ' checks FAILED'); else print('ALL ' + ran + ' CHECKS PASSED');
}
main().catch(function (e) { print('CRASH ' + (e && e.stack || e)); });
