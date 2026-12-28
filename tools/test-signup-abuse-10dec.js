/* THE SIGN-UP DOORS UNDER ABUSE (break test 10 Dec 2026, builds/break-test-10dec/signups.md; fixed on fix/bt-signup-10dec).
   The break test proved these against f231afe52; each section below is one of its proofs turned into a regression check:
     R1  /start/verify: 30 wrong guesses AT ONCE were all judged (the five-tries limit read, then wrote attempts) and the right
         code after them made the account. Now each try is counted first, atomically (vp_help_hit), per code.
     R2  one network with no Turnstile token: 3 quick begins then 12 /start/resend sent 9 texts. Resends of an unverified start
         now count on the unverified caps, and every code counts on the network's day.
     R3  17 networks with no token spent the SMS hook's whole day for /start (150 texts to strangers), then a REAL venue that
         passed the bot check was refused. Unverified texts now share one small allowance across the whole door, and quick
         game codes go as vpquick_ (their own hook allowance), never vpstart_.
     R4  host sign-up: 5 networks shut the whole door for the hour (30 codes), 13 for the day. Each network now gets 3 codes an
         hour and 6 a day, and the door was raised, so per-network caps bite first and a real host still gets a code.
   What did NOT change, on purpose: no token is still let through as unverified on /start and /quick (Dean's rule, review
   1029 (b), tools/test-turnstile-failopen.js), only capped harder.
   Harness: tools/test-host-signup-worker.js (lines 1-115) and the break test's extras, word for word.
   Run from the repo root:  jsc tools/test-signup-abuse-10dec.js */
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
function four(o) { return Object.assign({ name: 'Sam Host', mobile: '0412 345 678', business: 'Rock Trivia', email: 'Sam@RockTrivia.example', turnstile: 'human', terms: true }, o || {}); }   // terms: the page's tick (row 719), sent once ticked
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
  /* ---------- R1. /start/verify: five tries, counted first, under a burst ---------- */
  section('R1. /start/verify: at most five tries per code, even 30 at once (break test #4)');
  world2();
  var b1 = await call('/start/begin', VENUE(), at('10.9.0.1'));
  var right = lastCode(), sid = b1.body.start_id, guesses = [];
  for (var g = 0; g < 30; g++) guesses.push(call('/start/verify', { start_id: sid, code: String((+right + 1 + g) % 1000000).padStart(6, '0'), kind: 'pub' }, at('10.9.1.' + g)));
  guesses.push(call('/start/verify', { start_id: sid, code: right, kind: 'pub' }, at('10.9.2.1')));
  var gr = await Promise.all(guesses);
  var judged = gr.slice(0, 30).filter(function (r) { return r.status === 400; }).length;
  check('30 wrong codes at once: at most ' + K('VPS_START_MAX_TRIES') + ' are judged, the rest answer gone (410)', K('VPS_START_MAX_TRIES') === 5 && judged <= 5 && gr.slice(0, 30).filter(function (r) { return r.status === 410; }).length >= 25, judged);
  check('the right code sent in that burst is refused (gone), and no account is made', gr[30].status === 410 && DB.vp_venues.length === 0, gr[30]);
  world2();
  var b1b = await call('/start/begin', VENUE({ mobile: '0412 000 222', email: 'ok@royal.example' }), at('10.9.3.1'));
  var r1 = lastCode(), seq = [];
  for (var g1 = 0; g1 < 4; g1++) seq.push((await call('/start/verify', { start_id: b1b.body.start_id, code: String((+r1 + 1 + g1) % 1000000).padStart(6, '0'), kind: 'pub' }, at('10.9.3.1'))).status);
  var okv = await call('/start/verify', { start_id: b1b.body.start_id, code: r1, kind: 'pub' }, at('10.9.3.1'));
  check('one at a time: four wrong codes, then the right one still makes the account', JSON.stringify(seq) === '[400,400,400,400]' && okv.status === 200 && okv.body.outcome === 'made', [seq, okv.status, okv.body.outcome]);
  world2();
  var b1c = await call('/start/begin', VENUE({ mobile: '0412 000 333', email: 'ok2@royal.example' }), at('10.9.4.1'));
  var r1c = lastCode();
  for (var g2 = 0; g2 < 5; g2++) await call('/start/verify', { start_id: b1c.body.start_id, code: String((+r1c + 1 + g2) % 1000000).padStart(6, '0'), kind: 'pub' }, at('10.9.4.1'));
  await call('/start/resend', { start_id: b1c.body.start_id }, at('10.9.4.1'));
  var after = await call('/start/verify', { start_id: b1c.body.start_id, code: lastCode(), kind: 'pub' }, at('10.9.4.1'));
  check('five wrong, then Send it again: the NEW code has its own five tries and works', lastCode() !== r1c && after.status === 200 && after.body.outcome === 'made', after);

  /* ---------- R2. One network, no token: begins AND resends ---------- */
  section('R2. One network with no Turnstile token: begins and resends together (break test #5)');
  world2();
  var ip = '10.8.0.1', ids = [], r2 = [];
  for (var s = 0; s < 3; s++) { var rb = await call('/quick/begin', { name: 'Bot', mobile: rmob(s), venue: 'Bot Pub ' + s, postcode: '4000' }, at(ip)); r2.push(rb.status); if (rb.body.start_id) ids.push(rb.body.start_id); }
  for (var rr = 0; rr < 12; rr++) await call('/start/resend', { start_id: ids[rr % ids.length] }, at(ip));
  check('3 quick begins with no token go (Dean\'s rule: a blocked widget is let through, capped)', JSON.stringify(r2) === '[200,200,200]', r2);
  check('then 12 resends of those unverified starts send nothing more: ' + K('VPS_START_UNVERIFIED_PER_IP') + ' texts in all from one network with no bot check', TEXTS.length === 3, TEXTS.length);
  var r2b = await call('/start/begin', VENUE({ turnstile: undefined, mobile: rmob(50), email: 'x50@bot.example' }), at(ip));
  check('a 4th unverified begin from that network is refused 429', r2b.status === 429, r2b);
  world2();
  var good = await call('/start/begin', VENUE({ mobile: '0412 000 444', email: 'gm@goodpub.example' }), at('10.8.1.1'));
  await call('/start/resend', { start_id: good.body.start_id }, at('10.8.1.1'));
  await call('/start/resend', { start_id: good.body.start_id }, at('10.8.1.1'));
  check('a start that PASSED the bot check: its resends still go (2 resends = 3 texts) and touch no unverified count',
        TEXTS.length === 3 && !Object.keys(HITS).some(function (k) { return /unv/.test(k); }), [TEXTS.length, Object.keys(HITS)]);
  check('its row is not marked unverified; an unverified start\'s row is', !/^unv\|/.test(DB.vp_signup_starts[0].ip_key || '') && /^ip:/.test(DB.vp_signup_starts[0].ip_key || ''), DB.vp_signup_starts[0].ip_key);
  var unvRow = await call('/start/begin', VENUE({ turnstile: undefined, mobile: '0412 000 445', email: 'gm2@goodpub.example' }), at('10.8.1.2'));
  check('(the unverified one: ip_key starts unv|, still at most 80 characters)', unvRow.status === 200 && /^unv\|ip:/.test(DB.vp_signup_starts[1].ip_key) && DB.vp_signup_starts[1].ip_key.length <= 80, DB.vp_signup_starts[1] && DB.vp_signup_starts[1].ip_key);

  /* ---------- R3. Many networks, no token: the whole door's unverified allowance, then a real venue ---------- */
  section('R3. Many networks with no token cannot spend the venue door (break test #2)');
  world2(); HOOK_DAY_CAP = 150;
  var mob = 1000;
  for (var n3 = 1; n3 <= 20; n3++) {
    var ipn = '10.7.' + n3 + '.1', mine = [];
    for (var q3 = 0; q3 < 3; q3++) { var x3 = await call('/quick/begin', { name: 'Bot', mobile: rmob(mob++), venue: 'Bot ' + mob, postcode: '4000' }, at(ipn)); if (x3.body.start_id) mine.push(x3.body.start_id); }
    for (var r3 = 0; r3 < 8 && mine.length; r3++) await call('/start/resend', { start_id: mine[r3 % mine.length] }, at(ipn));
  }
  var UNV_H = K('VPS_UNVERIFIED_ALL_HOUR'), UNV_D = K('VPS_UNVERIFIED_ALL_DAY');
  check('20 networks, no token, begins and resends: at most ' + UNV_H + ' texts in the hour for the whole door (was 150 a day from 17 networks)', UNV_H > 0 && UNV_D >= UNV_H && UNV_D <= 60 && TEXTS.length === UNV_H, TEXTS.length);
  var real = await call('/start/begin', VENUE({ mobile: '0499 111 222', email: 'gm@realpub.example' }), at('203.0.113.9'));
  check('then a REAL venue that passes the bot check still starts and gets its code', real.status === 200 && !!real.body.start_id && TEXTS.length === UNV_H + 1, real);
  var realQ = await call('/quick/begin', { name: 'Pat', mobile: '0499 111 333', venue: 'Real Quick Pub', postcode: '4000', turnstile: 'human' }, at('203.0.113.10'));
  check('and a real quick game that passes the bot check too', realQ.status === 200 && !!realQ.body.start_id, realQ);
  check('quick game codes go to the hook as vpquick_ (their own allowance), begins and resends; /start codes as vpstart_',
        hookIds(/^vpquick_/) === UNV_H + 1 && hookIds(/^vpstart_/) === 1 && TEXTS[TEXTS.length - 2].id.indexOf('vpstart_') === 0, TEXTS.map(function (t) { return t.id.slice(0, 8); }));
  world2();
  var ql = await call('/quick/begin', { name: 'Pat', mobile: '0499 111 444', venue: 'Resend Pub', postcode: '4000', turnstile: 'human' }, at('203.0.113.11'));
  await call('/start/resend', { start_id: ql.body.start_id }, at('203.0.113.11'));
  check('a quick game\'s RESEND is vpquick_ too', TEXTS.length === 2 && TEXTS.every(function (t) { return /^vpquick_/.test(t.id); }), TEXTS.map(function (t) { return t.id.slice(0, 8); }));
  world2(); HITS['startunv:all:hour'] = 999;   // the door's unverified hour spent (or the counter shut): an unverified start is 429 -> Talk to us
  var shut = await call('/start/begin', VENUE({ turnstile: undefined, mobile: '0499 111 555', email: 'gm@shut.example' }), at('203.0.113.12'));
  var open2 = await call('/start/begin', VENUE({ mobile: '0499 111 666', email: 'gm@open.example' }), at('203.0.113.13'));
  check('with the unverified allowance spent: no token is 429 (the page hands it to Talk to us), a passed bot check still starts', shut.status === 429 && open2.status === 200, [shut.status, open2.status]);
  world2(); HIT_DOWN = /^startunv:/;
  var down = await call('/quick/begin', { name: 'Bot', mobile: rmob(9), venue: 'Down Pub', postcode: '4000' }, at('203.0.113.14'));
  check('the counter will not answer: an unverified start fails CLOSED (429, nothing sent)', down.status === 429 && TEXTS.length === 0, down);

  /* ---------- R3b. One network WITH tokens: its day is capped, begins and resends, start and quick together ---------- */
  section('R3b. One network that passes the bot check: at most ' + K('VPS_START_PER_IP_DAY') + ' codes a day');
  world2();
  var ipd = '10.6.200.1', dayIds = [], m3 = 2000;
  for (var hr = 0; hr < 4; hr++) {
    for (var k3 = 0; k3 < 2; k3++) { var xb = await call('/start/begin', VENUE({ mobile: rmob(m3++), email: 'd' + m3 + '@bot.example' }), at(ipd)); if (xb.body.start_id) dayIds.push(xb.body.start_id); }
    for (var k4 = 0; k4 < 2; k4++) await call('/quick/begin', { name: 'Bot', mobile: rmob(m3++), venue: 'Day ' + m3, postcode: '4000', turnstile: 'human' }, at(ipd));
    for (var k5 = 0; k5 < 3 && dayIds.length; k5++) await call('/start/resend', { start_id: dayIds[(hr * 3 + k5) % dayIds.length] }, at(ipd));
    newHour(['start:ip', 'quickstart:ip', 'start:m:', 'start:e:']);
  }
  check('4 hours of begins, quick begins and resends from one network: exactly ' + K('VPS_START_PER_IP_DAY') + ' codes for the day', K('VPS_START_PER_IP_DAY') === 12 && TEXTS.length === 12, TEXTS.length);

  /* ---------- R4. Host door: per-network caps bite before the whole door ---------- */
  section('R4. Host sign-up: networks cannot shut the door for real hosts (break test #3)');
  world2();
  var hnets = 0, hm = 5000;
  for (hnets = 1; hnets <= 19; hnets++) {
    var hip = '10.6.' + hnets + '.1';
    for (var h4 = 0; h4 < 8; h4++) await call('/host-signup/begin', four({ mobile: rmob(hm++), email: 'b' + hm + '@bot.example', turnstile: 'human' }), at(hip));
  }
  check('19 networks with solved tokens, 8 tries each: ' + K('VHS_CODES_PER_NET_HOUR') + ' codes per network (57 in all)', K('VHS_CODES_PER_NET_HOUR') === 3 && TEXTS.length === 57, TEXTS.length);
  var realHost = await call('/host-signup/begin', four({ mobile: '0488 777 666', email: 'quiz@realhost.example', turnstile: 'human' }), at('203.0.113.50'));
  check('a REAL host then still gets a code (the door holds ' + K('VHS_CODES_ALL_HOUR') + ' an hour)', realHost.status === 200 && !!realHost.body.start_id, realHost);
  check('the door caps sit above what the per-network caps let through: ' + K('VHS_CODES_ALL_HOUR') + ' an hour, ' + K('VHS_CODES_ALL_DAY') + ' a day (20 and 34 networks to fill)',
        K('VHS_CODES_ALL_HOUR') >= 20 * K('VHS_CODES_PER_NET_HOUR') && K('VHS_CODES_ALL_DAY') >= 33 * K('VHS_CODES_PER_NET_DAY'), [K('VHS_CODES_ALL_HOUR'), K('VHS_CODES_ALL_DAY')]);
  check('no "door shut" ticket was filed (the door never shut)', DB.vp_help_tickets.filter(function (t) { return /door shut/.test(t.title || t.subject || ''); }).length === 0, DB.vp_help_tickets.length);
  world2();
  var one = '10.5.77.1', got = [];
  for (var hh = 0; hh < 3; hh++) {
    for (var h5 = 0; h5 < 4; h5++) got.push((await call('/host-signup/begin', four({ mobile: rmob(hm++), email: 'c' + hm + '@bot.example', turnstile: 'human' }), at(one))).status);
    newHour(['hstart:net:hour:', 'hstart:ip', 'start:m:']);
  }
  check('one network over three hours: 3 an hour, and ' + K('VHS_CODES_PER_NET_DAY') + ' for the day (the third hour sends none)',
        K('VHS_CODES_PER_NET_DAY') === 6 && TEXTS.length === 6 && JSON.stringify(got) === '[200,200,200,429,200,200,200,429,429,429,429,429]', [TEXTS.length, got]);
  world2(); HIT_DOWN = /^hstart:net:/;
  var hd = await call('/host-signup/begin', four({ mobile: '0488 777 111', email: 'q2@realhost.example', turnstile: 'human' }), at('203.0.113.51'));
  check('the per-network count will not answer: FAILS CLOSED like every host cap (429 later, nothing texted)', hd.status === 429 && hd.body.later === true && TEXTS.length === 0, hd);
  var leaks = LOGS.filter(function (l) { return /\d{8,}/.test(l.replace(/[\s-]/g, '')) || /\b\d{6}\b/.test(l); });
  check('no log line holds 8+ digits or a 6-digit code', leaks.length === 0, leaks.slice(0, 3));
}
suite().then(function () { print(''); print(bad ? (bad + ' of ' + ran + ' checks FAILED') : 'ALL ' + ran + ' CHECKS PASSED'); }, function (e) { print('CRASH ' + (e && e.stack || e)); print('1 of 1 checks FAILED'); });
