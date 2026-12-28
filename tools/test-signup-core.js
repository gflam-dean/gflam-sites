/* THE SIGN-UP CORE, RUN AND NOT WORD-SEARCHED (Dean, 5 Nov 2026; INBOX 80B, 81, 84, as changed by 97).

   Runs the REAL billing Worker (tools/rig-billing-worker.js) through its REAL router against the rig's fake
   database, fake Stripe and fake Resend:
     1. the parked work (the same pub across accounts, item 60; the known-person prefill, item 61) is NOT here:
        Add a venue and the card sign-up behave exactly as on main, and /start/join does not exist;
     5 to 12. the no-card start (/start/begin, verify, resend), the licensed list (171), HQ's one-tap approve, a mobile or
        email already with us made straight away and linked with one HQ ticket (Dean, 3 Dec 2026, row 544; the same venue
        name and postcode still held), the network limit, and the billing guards (item 84).

   Run from the repo root:  jsc tools/test-signup-core.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function section(t) { print(''); print(t); }
var __rnd = 11;

URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
Response.redirect = function (u, s) { return { redirect: u, status: s }; };

load('tools/rig-billing-worker.js');
vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(String(s))); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
function fnv(bytes, seed) { var out = new Uint8Array(32), h = (2166136261 ^ seed) >>> 0; for (var r = 0; r < 32; r++) { for (var i = 0; i < bytes.length; i++) { h ^= bytes[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return out; }
crypto = { subtle: {
  digest: function (alg, b) { return Promise.resolve(fnv(new Uint8Array(b), 1).buffer); },
  importKey: function (fmt, raw) { return Promise.resolve({ k: fnv(new Uint8Array(raw), 2)[0] }); },
  sign: function (alg, key, data) { return Promise.resolve(fnv(new Uint8Array(data), 3 + key.k).buffer); } },
  getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; } };
if (typeof btoa === 'undefined') { btoa = function (s) { var B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', o = ''; for (var i = 0; i < s.length; i += 3) { var a = s.charCodeAt(i), b = s.charCodeAt(i + 1), c = s.charCodeAt(i + 2); var n = (a << 16) | ((b || 0) << 8) | (c || 0); o += B[(n >> 18) & 63] + B[(n >> 12) & 63] + (isNaN(b) ? '=' : B[(n >> 6) & 63]) + (isNaN(c) ? '=' : B[n & 63]); } return o; }; }

/* What left the Worker, besides the database: texts (the SMS hook), Stripe and Resend (the rig records those two). */
var TEXTS = [], AUTH = [], JOINS = 0, HITS = {}, AUTH_CAP = 0;
var rigFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  if (u.indexOf('sms-hook.example') !== -1) { TEXTS.push({ headers: (opts && opts.headers) || {}, body: JSON.parse(opts.body) }); return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve('{}'); } }); }
  /* The durable rate limit (vp_help_hit, the help desk's counter): counted here, per world, as the database counts it. */
  if (u.indexOf('/rest/v1/rpc/vp_help_hit') !== -1) { var hb = JSON.parse(opts.body); HITS[hb.p_key] = (HITS[hb.p_key] || 0) + 1; var allowed = HITS[hb.p_key] <= hb.p_limit;
    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(allowed); } }); }
  if (u.indexOf('challenges.cloudflare.com') !== -1) { var ok = JSON.parse(opts.body).response === 'human'; return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ success: ok }); } }); }
  /* PostgREST answers a PATCH with Prefer: return=representation with the rows it changed. The rig answers no body, so
     the one-request-wins claim on a sign-up is modelled here, the way the real database does it. */
  if (method === 'PATCH' && /\/rest\/v1\/vp_signup_starts\?/.test(u) && /return=representation/.test(JSON.stringify((opts && opts.headers) || {}))) {
    var qs = u.split('?')[1].split('&'), want = {}; qs.forEach(function (p) { var i = p.indexOf('='); var k = p.slice(0, i), v = decodeURIComponent(p.slice(i + 1)); if (/^eq\./.test(v)) want[k] = v.slice(3); });
    var ch = JSON.parse(opts.body), hit2 = (DB.vp_signup_starts || []).filter(function (r) { for (var k in want) if (String(r[k]) !== want[k]) return false; return true; });
    hit2.forEach(function (r) { for (var k in ch) r[k] = ch[k]; });
    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(hit2.map(function (r) { return { id: r.id }; })); } });
  }
  /* The database gives every new venue its join code (migration 91's trigger); the fake does the same. */
  if (method === 'POST' && /\/rest\/v1\/vp_venues$/.test(u)) { var vb = JSON.parse(opts.body); if (vb && !Array.isArray(vb) && !vb.join_code) { vb.join_code = 'TV' + ('0000' + (++JOINS)).slice(-4); opts = Object.assign({}, opts, { body: JSON.stringify(vb) }); } }
  if (u.indexOf('/auth/v1/admin/users') !== -1) {
    var one = /\/auth\/v1\/admin\/users\/([0-9a-fA-F-]{36})/.exec(u);
    var RS = function (st, b) { return Promise.resolve({ ok: st < 300, status: st, json: function () { return Promise.resolve(b); }, text: function () { return Promise.resolve(JSON.stringify(b)); } }); };
    if (FAIL['auth:GET'] > 0 && method === 'GET') { FAIL['auth:GET']--; return RS(503, {}); }
    if (method === 'POST') { var b = JSON.parse(opts.body); var nu = { id: newId(), email: b.email || '', phone: b.phone ? String(b.phone).replace('+', '') : '' }; AUTH.push(nu); return RS(200, nu); }
    if (one) { var hit = AUTH.filter(function (x) { return x.id === one[1]; })[0]; return hit ? RS(200, hit) : RS(404, {}); }
    /* Paged as Auth pages it (page from 1, per_page): a fake that answers every page with everyone never ends. */
    var pg = /[?&]page=(\d+)/.exec(u), pp = /[?&]per_page=(\d+)/.exec(u);
    var per = pp ? +pp[1] : 50, from = ((pg ? +pg[1] : 1) - 1) * per;
    /* AUTH_CAP: an Auth whose own maximum page sits below the size asked for, so EVERY page is short. */
    var give = AUTH_CAP ? Math.min(per, AUTH_CAP) : per; from = ((pg ? +pg[1] : 1) - 1) * give;
    return RS(200, { users: AUTH.slice(from, from + give) });
  }
  return rigFetch(url, opts);
};
function U(nn) { return '61000000-0000-4000-8000-' + ('000000000000' + nn).slice(-12); }
var ADMIN = U(9001), ACCTS = U(9002), STAFFADMIN = U(9003);
function world() {
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; TEXTS = []; AUTH = []; AUTH_CAP = 0;
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }, { auth_user_id: ACCTS, label: 'Accounts', role: 'accounts' }, { auth_user_id: STAFFADMIN, label: 'Helper', role: 'staff' }];
  ['vp_venues', 'venueplay_founding', 'vp_venue_staff', 'vp_admin_audit', 'vp_venue_settings', 'vp_screens', 'vp_venue_screen', 'vp_signin_links',
   'vp_prospect_welcomes', 'vp_prospects', 'vp_help_tickets', 'vp_sessions', 'vp_signup_starts', 'vp_licensed_venues'].forEach(function (t) { DB[t] = []; });
  ENV.SEND_SMS_HOOK_URL = 'https://sms-hook.example/'; ENV.SEND_SMS_HOOK_SECRET = 'dGVzdC1zZWNyZXQtb25seQ==';
  rateLimitReset();
}
/* The in-memory rate limits (helpLimit falls back to them when the rig's rpc answers 0) belong to one world. */
function rateLimitReset() { HITS = {}; }
function req(path, body, headers, method) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = body === undefined ? '' : JSON.stringify(body);
  return { method: method || 'POST', url: 'https://venueplay-api.example' + path,
    headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
async function call(path, body, headers, method) {
  var res = await _d.fetch(req(path, body, headers, method), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {}, headers: res.headers || {} };
}
var AS = function (who, venue) { var h = { Authorization: 'Bearer ' + who }; if (venue) h['X-VP-Venue'] = venue; return h; };
var N = 100;
/* An account with one venue and its owner login. */
function account(o) {
  o = o || {}; var n = ++N;
  var fid = U(n), vid = U(n + 500), owner = U(n + 1000);
  DB.venueplay_founding.push({ id: fid, venue_name: o.name || 'Venue ' + n, contact_email: o.email || ('owner' + n + '@venue.example'), contact_name: o.contact || 'Owner',
    mobile: o.mobile || null, status: o.status || 'active', plan: 'monthly', stripe_subscription_id: o.sub || null, created_at: '2026-10-01T00:00:00.000Z' });
  DB.vp_venues.push({ id: vid, name: o.name || 'Venue ' + n, slug: 'venue-' + n, postcode: ('postcode' in o) ? o.postcode : '4000', founding_id: fid, group_id: null,
    status: o.venueStatus || 'active', suspended_reason: o.reason || null, max_players: 10, created_at: '2026-10-01T00:00:00.000Z' });
  DB.vp_venue_staff.push({ venue_id: vid, auth_user_id: owner, role: 'owner' });
  if (o.login !== false) AUTH.push({ id: owner, email: o.email || ('owner' + n + '@venue.example'), phone: o.phone || '' });
  return { fid: fid, vid: vid, owner: owner };
}
function tickets() { return DB.vp_help_tickets || []; }
function alerts() { return sent.filter(function (m) { return /Same venue, another account/.test(m.subject || ''); }); }

async function main() {
  section('1. The parked work is not on this branch (INBOX 97: items 60 and 61 moved to fix/same-pub-later)');
  world();
  account({ name: 'Royal Hotel', postcode: '4000', email: 'gm@royal.example' });
  /* A free ('comp') account (13 Nov 2026, B1): add-venue now refuses an account with no live subscription, and
     this rig's Stripe answers nothing a subscription read can use. What this case pins is the missing
     cross-account check, not billing, so the account is one add-venue lets through without Stripe. */
  var mine = account({ name: 'Bat and Ball', postcode: '2000', email: 'sam@batandball.example', status: 'comp' });
  var r = await call('/account/add-venue', { name: 'The Royal Hotel', postcode: '4000', players: 10 }, AS(mine.owner));
  check('Add a venue: a pub with the same name on another account is added as on main (no cross-account check here)', r.status === 200 && r.body.ok === true, r);
  check('and no ticket was made', tickets().length === 0, tickets());
  world();
  account({ name: 'Olim\'s Canberra Hotel', postcode: '2612', email: 'events@olims.example' });
  var c1 = await call('/checkout', { email: 'new@person.example', name: 'Pat', mobile: '0400 000 111', compliance_accepted: true,
    venues: [{ name: 'Olims Canberra Hotel', seats: 30, postcode: '2612' }] });
  check('the card sign-up goes on to the card step as on main', c1.status === 200 && stripeCalls.length > 0, c1);
  var jn = await call('/start/join', { start_id: U(1), code: '123456' }, NET());
  check('there is no /start/join (the known-person join is parked)', jn.status === 404 || !jn.body.ok, jn);
  var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  check('none of the parked functions is in the Worker', ['vpaSameVenueElsewhere', 'vpaSameVenueTicket', 'vpsStartJoin', 'vpsProvenLogin', 'vpbOwnerFor', 'vpbAddVenueFor', 'known_login_id'].every(function (n) { return src.indexOf(n) === -1; }),
    ['vpaSameVenueElsewhere', 'vpaSameVenueTicket', 'vpsStartJoin', 'vpsProvenLogin', 'vpbOwnerFor', 'vpbAddVenueFor', 'known_login_id'].filter(function (n) { return src.indexOf(n) !== -1; }));

  if (typeof moreSections === 'function') await moreSections();

  print('');
  if (bad) print(bad + ' of ' + ran + ' checks FAILED'); else print('ALL ' + ran + ' CHECKS PASSED');
}

/* ======================= THE NO-CARD START (/start, INBOX 80B, 81, 84, 97) ======================= */
function lastCode() { return TEXTS.length ? TEXTS[TEXTS.length - 1].body.sms.otp : null; }
function listed() {
  DB.vp_licensed_venues = [
    { id: 1, name: 'The Grand Hotel', name_key: 'grand-hotel', postcode: '4217', suburb: 'Surfers Paradise', au_state: 'QLD', source: 'venue master list' },
    { id: 2, name: 'Royal Hotel', name_key: 'royal-hotel', postcode: '4000', suburb: 'Brisbane', au_state: 'QLD', source: 'send list' },
    { id: 3, name: 'Railway Hotel', name_key: 'railway-hotel', postcode: '4350', suburb: 'Toowoomba', au_state: 'QLD', source: 'send list' },
    { id: 4, name: 'Commercial Hotel', name_key: 'commercial-hotel', postcode: '2800', suburb: 'Orange', au_state: 'NSW', source: 'send list' } ];
}
var FIVE = { venue: 'the grand hotel', postcode: '4217', kind: 'pub', name: 'Sam Jones', mobile: '0412 345 678', email: 'sam@grandhotel.example' };
function five(o) { var b = {}; for (var k in FIVE) b[k] = FIVE[k]; for (var k2 in (o || {})) b[k2] = o[k2]; return b; }
var IP = 0;
function NET() { return { 'cf-connecting-ip': '10.0.0.' + (++IP) }; }
async function start(o) {
  var r = await call('/start/begin', five(o), NET());
  if (r.status !== 200) return { begin: r };
  var v = await call('/start/verify', { start_id: r.body.start_id, code: lastCode(), kind: five(o).kind }, NET());
  return { begin: r, verify: v, id: r.body.start_id };
}
/* A sign-up HELD BEFORE 8 Dec (a known mobile or email held it until Dean's 3 Dec ruling, row 544): its code passed and it
   waits in HQ as held_known. Nothing new is held for that reason, but rows already waiting must still approve and refuse. */
async function heldBefore(o) {
  var r = await call('/start/begin', five(o), NET());
  var row = DB.vp_signup_starts.filter(function (x) { return x.id === r.body.start_id; })[0] || {};
  row.outcome = 'held_known'; row.verified_at = '2026-12-07T00:00:00.000Z';
  return { begin: r, id: r.body.start_id };
}
function count(t) { return (DB[t] || []).length; }
function snapshot() { return { f: count('venueplay_founding'), v: count('vp_venues'), auth: AUTH.length, s: count('vp_venue_staff'), p: count('vp_prospects') }; }
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

async function moreSections() {
  section('5. The five boxes and the text code: nothing is made before the code passes');
  world(); listed();
  var s0 = snapshot();
  var e1 = await call('/start/begin', five({ postcode: '' }), NET());
  check('no postcode: refused, pointing at the postcode box', e1.status === 400 && e1.body.field === 'postcode', e1);
  var e0 = await call('/start/begin', five({ venue: '  ' }), NET());
  check('a blank venue name: refused, pointing at the venue box', e0.status === 400 && e0.body.field === 'venue', e0);
  var e0b = await call('/start/begin', five({ postcode: '42' }), NET());
  var e0c = await call('/start/begin', five({ postcode: 'abcd' }), NET());
  check('a postcode that is not 4 digits: refused', e0b.status === 400 && e0b.body.field === 'postcode' && e0c.status === 400 && e0c.body.field === 'postcode', [e0b, e0c]);
  var e0d = await call('/start/begin', five({ kind: '' }), NET());
  var e0e = await call('/start/begin', five({ kind: 'casino' }), NET());
  check('pub or club is a required, honest choice: none, or anything else, is refused', e0d.status === 400 && e0d.body.field === 'kind' && e0e.status === 400 && e0e.body.field === 'kind', [e0d, e0e]);
  var e2 = await call('/start/begin', five({ mobile: '07 5228 3667' }), NET());
  check('a landline is not a mobile (a code could never reach it)', e2.status === 400 && e2.body.field === 'mobile', e2);
  var hp = await call('/start/begin', five({ website: 'http://spam.example' }), NET());
  check('the honeypot answers as if it worked, and nothing is saved or texted', hp.status === 200 && count('vp_signup_starts') === 0 && TEXTS.length === 0, hp);
  ENV.TURNSTILE_SECRET = 'ts-secret';
  var bt = await call('/start/begin', five({ turnstile: 'robot' }), NET());
  check('the bot check says no: refused, nothing saved, nothing texted', bt.status === 403 && bt.body.bot === true && count('vp_signup_starts') === 0 && TEXTS.length === 0, bt);
  var ok1 = await call('/start/begin', five({ turnstile: 'human' }), NET());
  delete ENV.TURNSTILE_SECRET;
  check('a person passes the bot check and gets a code', ok1.status === 200 && TEXTS.length === 1, ok1);
  var row = DB.vp_signup_starts[0] || {};
  var code = lastCode();
  check('the code is six digits, texted to their mobile through the SMS hook', /^\d{6}$/.test(code) && TEXTS[0].body.user.phone === '+61412345678', TEXTS[0] && TEXTS[0].body);
  check('the text is signed the way the hook checks (webhook-id, timestamp, v1 signature)', !!TEXTS[0].headers['webhook-id'] && !!TEXTS[0].headers['webhook-timestamp'] && /^v1,/.test(TEXTS[0].headers['webhook-signature'] || ''), TEXTS[0].headers);
  check('only the code\'s hash is kept, never the code', !!row.code_hash && JSON.stringify(row).indexOf(code) === -1, row);
  check('before the code: no account, no venue, no login, no staff row, no prospect row', same(snapshot(), s0), snapshot());
  var w = await call('/start/verify', { start_id: ok1.body.start_id, code: code === '000000' ? '111111' : '000000' }, NET());
  check('a wrong code is refused and counted', w.status === 400 && DB.vp_signup_starts[0].attempts === 1, w);
  for (var i = 0; i < 4; i++) await call('/start/verify', { start_id: ok1.body.start_id, code: code === '000000' ? '111111' : '000000' }, NET());
  var w5 = await call('/start/verify', { start_id: ok1.body.start_id, code: code }, NET());
  check('after five wrong codes even the right one is refused: the start is spent', w5.status === 410, w5);
  check('and still nothing was made', same(snapshot(), s0), snapshot());
  delete ENV.SEND_SMS_HOOK_URL;
  var off = await call('/start/begin', five({ email: 'x@y.example' }), NET());
  ENV.SEND_SMS_HOOK_URL = 'https://sms-hook.example/';
  check('with no way to send a code, the start says it is not switched on and saves nothing', off.status === 503 && count('vp_signup_starts') === 1, off);

  section('6. A REAL VENUE on our licensed list: the account straight away (item 81, the same prospect account)');
  world(); listed();
  var s1 = snapshot();
  var a = await start({ venue: 'GRAND HOTEL', players: 50 });
  check('the code passes and the account is made', a.verify.status === 200 && a.verify.body.outcome === 'made', a.verify);
  var v = DB.vp_venues.filter(function (x) { return x.name === 'GRAND HOTEL'; })[0] || {};
  var f = DB.venueplay_founding.filter(function (x) { return x.id === v.founding_id; })[0] || {};
  check('one account, one venue, one login: the prospect setup\'s own rows', snapshot().f === s1.f + 1 && snapshot().v === s1.v + 1 && AUTH.length === s1.auth + 1, snapshot());
  check('10 players, whatever the page sent (50 here)', v.max_players === 10 && f.max_seats === 10, [v.max_players, f.max_seats]);
  check('no card: no Stripe customer, no subscription, Stripe never called', !f.stripe_subscription_id && !f.stripe_customer_id && stripeCalls.length === 0, stripeCalls);
  check('they chose pub: the venue is a pub (for_profit), the rules the VPPermits cards read', v.entity_type === 'for_profit' && v.venue_kind === 'pub' && v.paid_entry_enabled === false, v.entity_type);
  check('the state comes from the postcode', v.au_state === 'QLD', v.au_state);
  var p = DB.vp_prospects.filter(function (x) { return x.venue_id === v.id; })[0] || {};
  check('HQ > Prospects lists it as a self sign-up', p.source === 'self', p.source);
  check('the free month has NOT started here: it starts at their first sign-in', !p.first_signin_at && !p.free_month_started_at, p);
  check('their mobile is their login, so they sign in by text code', AUTH.some(function (u) { return u.phone === '61412345678' && u.email === 'sam@grandhotel.example'; }), AUTH);
  check('the done screen gets the TV code and a one-tap way in', /^TV\d{4}$/.test(a.verify.body.tv_code || '') && /\/app\/go#t=/.test(a.verify.body.go_url || ''), a.verify.body);
  check('the sign-up is recorded as made, with the list row it matched', DB.vp_signup_starts[0].outcome === 'made' && /Grand Hotel, 4217/.test(DB.vp_signup_starts[0].licensed_match || ''), DB.vp_signup_starts[0]);
  var again = await call('/start/verify', { start_id: a.id, code: TEXTS[0].body.sms.otp }, NET());
  /* THE LOST ANSWER (A9 S4, desk breaker 28 Dec 2026): the venue is made, the answer never reaches the phone, the same
     code is sent again. It gets the done screen again (a fresh way in), never "already dealt with". */
  var tx = TEXTS.length, au = AUTH.length;
  check('the same code again makes nothing more, texts nothing more', snapshot().f === s1.f + 1 && AUTH.length === au && TEXTS.length === tx, again.body);
  check('and answers as made again: the venue, the TV code, a fresh one-tap way in', again.status === 200 && again.body.outcome === 'made' && again.body.again === true && again.body.tv_code === a.verify.body.tv_code && again.body.venue === a.verify.body.venue && /\/app\/go#t=/.test(again.body.go_url || '') && again.body.go_url !== a.verify.body.go_url, again.body);
  var wrong = await call('/start/verify', { start_id: a.id, code: TEXTS[0].body.sms.otp === '000000' ? '111111' : '000000' }, NET());
  check('a wrong code on a made start gets no link', wrong.status === 400 && !wrong.body.go_url, wrong.body);
  var srow = DB.vp_signup_starts.filter(function (x) { return x.id === a.id; })[0], kept = srow.verified_at;
  srow.verified_at = new Date(Date.now() - 11 * 60000).toISOString();
  var late = await call('/start/verify', { start_id: a.id, code: TEXTS[0].body.sms.otp }, NET());
  check('11 minutes after it was made: done_before, no link', late.body.outcome === 'done_before' && !late.body.go_url, late.body);
  srow.verified_at = kept;
  var owner = AUTH.filter(function (u) { return u.phone === '61412345678'; })[0], was = owner.phone;
  owner.phone = '61499999999';
  var other = await call('/start/verify', { start_id: a.id, code: TEXTS[0].body.sms.otp }, NET());
  check('the owner login is no longer on the mobile that passed the code: the done screen, but no one-tap link', other.body.outcome === 'made' && !other.body.go_url, other.body);
  owner.phone = was;
  srow.outcome = 'held_known';
  Object.keys(HITS).forEach(function (k) { if (k.indexOf('start:try:') === 0) delete HITS[k]; });   // five tries a code; this block has used them
  var held = await call('/start/verify', { start_id: a.id, code: TEXTS[0].body.sms.otp }, NET());
  check('a held sign-up whose answer was lost reads the held words again', held.body.outcome === 'held' && /we'll check your venue/.test(held.body.message || ''), held.body);
  srow.outcome = 'made';

  section('7. NOT ON OUR LIST (Dean, 6 Nov 2026: a name and a postcode let them through): made straight away AND flagged for HQ');
  var s2 = snapshot();
  var fk = await start({ venue: 'Totally Made Up Tavern', mobile: '0412 000 001', email: 'fake@made.example' });
  check('a fake name with a real postcode: the account is made straight away', fk.verify.status === 200 && fk.verify.body.outcome === 'made' && snapshot().f === s2.f + 1, fk.verify.body);
  var fkRow = DB.vp_signup_starts.filter(function (r) { return r.id === fk.id; })[0] || {};
  check('and flagged: no licensed match on its row, not yet checked by HQ', fkRow.outcome === 'made' && !fkRow.licensed_match && !fkRow.decided_at, fkRow);
  var wp = await start({ venue: 'The Grand Hotel', postcode: '2000', mobile: '0412 000 002', email: 'wrongpc@made.example' });
  var wpRow = DB.vp_signup_starts.filter(function (r) { return r.id === wp.id; })[0] || {};
  check('the right name at the wrong postcode: made, and flagged the same way', wp.verify.body.outcome === 'made' && !wpRow.licensed_match && snapshot().f === s2.f + 2, wp.verify.body);
  var listedRow = DB.vp_signup_starts.filter(function (r) { return r.outcome === 'made' && r.licensed_match; });
  check('a listed venue (section 6) carries its match, so it is not flagged', listedRow.length === 1 && /Grand Hotel, 4217/.test(listedRow[0].licensed_match), listedRow);
  var cl = await start({ venue: 'Tweed Heads Bowls Club', postcode: '2485', kind: 'club', mobile: '0412 000 003', email: 'sec@tweedbowls.example' });
  var cv = DB.vp_venues.filter(function (x) { return x.name === 'Tweed Heads Bowls Club'; })[0] || {};
  check('they chose club: the venue is a club (non_profit), so NSW paid entry opens without HQ', cl.verify.body.outcome === 'made' && cv.entity_type === 'non_profit' && cv.venue_kind === 'club' && cv.paid_entry_enabled === true, [cv.entity_type, cv.venue_kind, cv.paid_entry_enabled]);
  var clRow = DB.vp_signup_starts.filter(function (r) { return r.id === cl.id; })[0] || {};
  check('pub or club is on the sign-up row too (migration 173), for an HQ approval later', clRow.entity_type === 'non_profit' && fkRow.entity_type === 'for_profit', [clRow.entity_type, fkRow.entity_type]);

  section('8. HQ: the flagged accounts and the held sign-ups, one tap each');
  var held = await call('/admin/signup-starts', {}, AS(ADMIN));
  var hl = (held.body.held || []);
  check('HQ lists the made accounts that are not on the list, saying so', held.status === 200 && hl.filter(function (r) { return r.made && /Not on our licensed venues list, check/.test(r.why); }).length === 3, hl);
  check('and not the listed one', !hl.some(function (r) { return /Grand Hotel/i.test(r.venue_name) && r.postcode === '4217'; }), hl.map(function (r) { return r.venue_name; }));
  var no = await call('/admin/signup-start/decide', { start_id: fk.id, decision: 'checked' }, AS(STAFFADMIN));
  check('a staff admin cannot mark one checked (owner or accounts only)', no.status === 403, no);
  var ck = await call('/admin/signup-start/decide', { start_id: fk.id, decision: 'checked' }, AS(ACCTS));
  check('Checked marks it, makes and changes nothing else', ck.status === 200 && ck.body.outcome === 'checked' && snapshot().f === s2.f + 3, ck);
  var held2 = await call('/admin/signup-starts', {}, AS(ADMIN));
  check('and it leaves the list', !(held2.body.held || []).some(function (r) { return r.id === fk.id; }), held2.body.held);
  /* Audit 18 Dec M6: a read that fails for any other reason than a missing table is a failed read, never "run migration 170". */
  FAIL['vp_signup_starts:GET'] = 1;
  var held6 = await call('/admin/signup-starts', {}, AS(ADMIN));
  FAIL['vp_signup_starts:GET'] = 0;
  check('M6: an outage reading the held sign-ups says it could not read them (503, read_failed), not "run migration 170"', held6.status === 503 && held6.body.read_failed === true && !held6.body.need_migration, held6);
  var PANE6 = readFile('venueplay/app/vp-prospects-hq.js'), W6 = { VP: null, fetch: function () { return Promise.resolve({ status: 200, ok: true, json: function () { return Promise.resolve({}); } }); }, setTimeout: function () {}, CustomEvent: function () {} };
  W6.document = { readyState: 'complete', getElementById: function () { return null; }, addEventListener: function () {} };
  (new Function('window', PANE6))(W6);
  var T6 = W6.VPProspects._t; T6.S.heldFailed = true;
  check('M6: HQ > Prospects shows "Could not read the sign-ups to check", never just leaves the panel out', /Could not read the sign-ups to check/.test(T6.heldHtml([])), T6.heldHtml([]));
  var ck2 = await call('/admin/signup-start/decide', { start_id: fk.id, decision: 'checked' }, AS(ADMIN));
  check('a second tap does nothing more', ck2.status === 409, ck2);
  /* A sign-up HELD BEFORE 8 Dec (a known mobile then held it; since Dean's 3 Dec ruling nothing new is held for that) still
     waits in HQ: Approve and Refuse. Approving now LINKS it to the proven mobile's login, as a new sign-up would be. */
  var s2b = snapshot(), samLogin = AUTH.filter(function (u) { return u.phone === '61412345678'; })[0] || {};
  var hk = await heldBefore({ venue: 'Second Pub', postcode: '4217', email: 'sam.second.pub@x.example', kind: 'club' });
  check('a sign-up held before the change is still waiting, nothing made', DB.vp_signup_starts.filter(function (r) { return r.id === hk.id; })[0].outcome === 'held_known' && same(snapshot(), s2b), snapshot());
  var sentBefore = sent.length;
  var yes = await call('/admin/signup-start/decide', { start_id: hk.id, decision: 'approve' }, AS(ACCTS));
  var hv = DB.vp_venues.filter(function (x) { return x.name === 'Second Pub'; })[0] || {};
  check('approve makes the account', yes.status === 200 && yes.body.outcome === 'approved' && snapshot().f === s2b.f + 1, yes);
  check('linked to the login their proven mobile already signs in with (no second login)', AUTH.length === s2b.auth && DB.vp_venue_staff.some(function (r) { return r.venue_id === hv.id && r.auth_user_id === samLogin.id && r.role === 'owner'; }), DB.vp_venue_staff.filter(function (r) { return r.venue_id === hv.id; }));
  check('as the club they chose (kept on the row)', hv.entity_type === 'non_profit', hv.entity_type);
  check('and sends the welcome', sent.length > sentBefore && yes.body.welcome_sent === true, sent.slice(sentBefore).map(function (m) { return m.subject; }));
  check('still no card and no Stripe call', stripeCalls.length === 0, stripeCalls);
  var twice = await call('/admin/signup-start/decide', { start_id: hk.id, decision: 'approve' }, AS(ADMIN));
  check('a second tap makes nothing more', twice.status === 409 && snapshot().f === s2b.f + 1, twice);
  var hk2 = await heldBefore({ venue: 'Third Pub', postcode: '4217', email: 'sam.third.pub@x.example' });
  var ref = await call('/admin/signup-start/decide', { start_id: hk2.id, decision: 'refuse' }, AS(ADMIN));
  check('refuse makes nothing', ref.status === 200 && snapshot().f === s2b.f + 1, ref);
  /* HQ's pane draws what a member of the public typed: escaped, with both buttons naming the sign-up. */
  var PANE = readFile('venueplay/app/vp-prospects-hq.js');
  var PW = { VP: null, fetch: function () { return Promise.resolve({ status: 200, ok: true, json: function () { return Promise.resolve({}); } }); }, setTimeout: function () {}, CustomEvent: function () {} };
  PW.document = { readyState: 'complete', getElementById: function () { return null; }, addEventListener: function () {} };
  (new Function('window', PANE))(PW);
  var hh = PW.VPProspects._t.heldHtml([{ id: U(4242), venue_name: '<img src=x onerror=alert(1)>Arms', postcode: '4217', au_state: 'QLD', contact_name: 'Pat "P" <b>', email: 'p@x.example',
    mobile: '0412 000 001', created_at: '2026-11-06T00:00:00Z', ticket_no: 1007, why: 'Not on our licensed venues list' }]);
  check('HQ\'s Sign-ups to check escapes what the public typed (no tag of theirs reaches HQ)', hh.indexOf('<img') === -1 && hh.indexOf('&lt;img') !== -1 && hh.indexOf('<b>') === -1, hh);
  check('and each row has Approve and Refuse for that sign-up, with why it was held', hh.indexOf('data-st-approve="' + U(4242) + '"') !== -1 && hh.indexOf('data-st-refuse="' + U(4242) + '"') !== -1 && /Not on our licensed venues list/.test(hh), hh);
  check('nothing held: nothing drawn', PW.VPProspects._t.heldHtml([]) === '');
  var hm = PW.VPProspects._t.heldHtml([{ id: U(4343), venue_name: 'Made Arms', postcode: '4217', made: true, why: 'Account made. Not on our licensed venues list, check' }]);
  check('a made account not on the list gets one Checked button, never Approve or Refuse', hm.indexOf('data-st-checked="' + U(4343) + '"') !== -1 && hm.indexOf('data-st-approve') === -1 && hm.indexOf('data-st-refuse') === -1, hm);

  section('9. A KNOWN MOBILE (Dean, 3 Dec 2026, row 544; d9 21 Dec: a SECOND venue gets its own first month): straight in, LINKED to the login it signs in with');
  HITS = {};   // an hour later: Sam's mobile spent its 3 codes an hour in sections 6 and 8
  /* NO CAP (Dean t4, 22 Dec 2026; the d9 cap of one extra first month is gone): Sam's proven mobile already owns TWO accounts
     (GRAND HOTEL, section 6, and Second Pub, approved in section 8); a third venue gets its own account and first month at once,
     with ONE check-after ticket (nothing to approve). */
  var s3h = snapshot(), tk3h = tickets().length;
  var third = await start({ venue: 'Third Arms', postcode: '4000', email: 'sam.third@another.example' });
  check('t4 no cap: a THIRD venue on the same proven mobile is MADE at once, its own account and venue', third.verify.body.outcome === 'made' && snapshot().f === s3h.f + 1 && snapshot().v === s3h.v + 1, third.verify.body);
  var thT = tickets().slice(tk3h);
  check('t4 no cap: ONE check-after ticket for it, nothing to approve, never "third venue" or Approve or refuse', thT.length === 1 && /Nothing to approve/.test(thT[0].message || '') && !/third venue/.test(thT[0].message || '') && !/Approve or refuse/.test(thT[0].message || ''), thT.map(function (t) { return t.message; }));
  /* The SECOND venue: Kim already runs Kim's First Inn (one account, inside its first month) and signs up another. */
  HITS = {};
  AUTH.push({ id: U(7700), email: 'kim@firstinn.example', phone: '61412345600' });
  DB.venueplay_founding.push({ id: U(7701), venue_name: "Kim's First Inn", contact_email: 'kim@firstinn.example', mobile: '0412 345 600', status: 'active', created_at: '2026-12-10T00:00:00.000Z' });
  DB.vp_venues.push({ id: U(7702), name: "Kim's First Inn", postcode: '4000', founding_id: U(7701), status: 'active', slug: 'kims-first-inn', join_code: 'TVKIM1' });
  DB.vp_venue_staff.push({ venue_id: U(7702), auth_user_id: U(7700), role: 'owner' });
  DB.vp_prospects.push({ venue_id: U(7702), founding_id: U(7701), free_month_ends_at: new Date(Date.now() + 20 * 86400000).toISOString() });
  var sam = AUTH.filter(function (u) { return u.phone === '61412345600'; })[0] || {};
  var samBefore = JSON.stringify(sam);
  var grand = DB.vp_venues.filter(function (x) { return x.name === "Kim's First Inn"; })[0] || {};
  var grandF = JSON.stringify(DB.venueplay_founding.filter(function (x) { return x.id === grand.founding_id; })[0] || {});
  var s3 = snapshot(), tk3 = tickets().length, links3 = count('vp_signin_links');
  var kn = await start({ venue: 'Royal Hotel', postcode: '4000', name: 'Kim Jones', mobile: '0412 345 600', email: 'sam.new@another.example' });
  check('their mobile (proven by its code) already signs in: the account is made straight away, no wait', kn.verify.status === 200 && kn.verify.body.outcome === 'made' && /^TV\d{4}$/.test(kn.verify.body.tv_code || '') && /\/app\/go#t=/.test(kn.verify.body.go_url || ''), kn.verify.body);
  var rv = DB.vp_venues.filter(function (x) { return x.name === 'Royal Hotel'; })[0] || {};
  var rf = DB.venueplay_founding.filter(function (x) { return x.id === rv.founding_id; })[0] || {};
  check('its own account record and venue (its own bill), and NO second login', snapshot().f === s3.f + 1 && snapshot().v === s3.v + 1 && AUTH.length === s3.auth && rv.founding_id !== grand.founding_id, snapshot());
  var rs = DB.vp_venue_staff.filter(function (r) { return r.venue_id === rv.id; });
  check('linked: the login that already signs in with that mobile owns the new venue', rs.length === 1 && rs[0].auth_user_id === sam.id && rs[0].role === 'owner', rs);
  check('their first venue and account are untouched (same owner, same account row)', DB.vp_venue_staff.some(function (r) { return r.venue_id === grand.id && r.auth_user_id === sam.id && r.role === 'owner'; }) && JSON.stringify(DB.venueplay_founding.filter(function (x) { return x.id === grand.founding_id; })[0] || {}) === grandF, grandF);
  check('the existing login itself is untouched (same email, same mobile)', JSON.stringify(sam) === samBefore, sam);
  check('the email typed is the new account\'s contact email only', rf.contact_email === 'sam.new@another.example' && rf.mobile === '+61412345600', rf);
  var gl = DB.vp_signin_links.slice(links3);
  check('the done screen\'s one-tap way in signs in that same login, to the new venue', gl.length === 1 && gl[0].auth_user_id === sam.id && gl[0].venue_id === rv.id, gl);
  var knRow = DB.vp_signup_starts.filter(function (r) { return r.id === kn.id; })[0] || {};
  check('the sign-up is recorded as made, never held', knRow.outcome === 'made' && knRow.venue_id === rv.id, knRow);
  var kts = tickets().slice(tk3), kt = kts[0] || {};
  check('HQ told ONCE: one check-after ticket naming what we already had, the login reused, nothing to approve', kts.length === 1 && /^Sign-up to check: Royal Hotel/.test(kt.title || kt.subject || '') && /mobile already signs in/.test(kt.message || '') && /same login is the owner of this new venue/.test(kt.message || '') && /Nothing to approve/.test(kt.message || '') && !/Approve or refuse/.test(kt.message || ''), kt);
  var knMsg = JSON.stringify(Object.assign({}, kn.verify.body, { go_url: '' })).toLowerCase();
  check('the answer names nothing of their other account (no login email, no other venue, no name)', knMsg.indexOf('grandhotel') === -1 && knMsg.indexOf('grand') === -1 && knMsg.indexOf('jones') === -1 && !kn.verify.body.prefill, knMsg);

  section('10. A KNOWN EMAIL typed with a NEW mobile (review r1 M1: the email is never proven): HELD for HQ; HQ approve never hands the email\'s login over');
  HITS = {};   // an hour later
  /* d9: Lee runs ONE venue; the email's login owning two (Kim, after section 9) is held for its email (not proven), the cap is gone (t4). */
  AUTH.push({ id: U(7710), email: 'lee@grandhotel.example', phone: '61412345611' });
  DB.venueplay_founding.push({ id: U(7711), venue_name: "Lee's Inn", contact_email: 'lee@grandhotel.example', mobile: '0412 345 611', status: 'active', created_at: '2026-12-10T00:00:00.000Z' });
  DB.vp_venues.push({ id: U(7712), name: "Lee's Inn", postcode: '4350', founding_id: U(7711), status: 'active', slug: 'lees-inn', join_code: 'TVLEE1' });
  DB.vp_venue_staff.push({ venue_id: U(7712), auth_user_id: U(7710), role: 'owner' });
  sam = AUTH.filter(function (u) { return u.id === U(7710); })[0];
  var s4 = snapshot(), textsFrom = TEXTS.length, tk4 = tickets().length, samBefore4 = JSON.stringify(sam);
  var sent10 = sent.length;
  var em = await start({ venue: 'Railway Hotel', postcode: '4350', mobile: '0499 111 222', email: 'lee@grandhotel.example' });
  check('M1: someone else\'s email beside a new proven mobile is HELD for HQ, nothing made', em.verify.status === 200 && em.verify.body.outcome === 'held' && snapshot().f === s4.f && snapshot().v === s4.v && AUTH.length === s4.auth, [em.verify.body, snapshot()]);
  check('M1: nothing at all is mailed to that email (no Welcome, nothing)', !sent.slice(sent10).some(function (m) { return JSON.stringify(m.to || '').indexOf('lee@grandhotel.example') !== -1; }), sent.slice(sent10).map(function (m) { return m.to; }));
  check('the only text went to the mobile they typed, never to the login\'s own', TEXTS.slice(textsFrom).every(function (t) { return t.body.user.phone === '+61499111222'; }), TEXTS.slice(textsFrom).map(function (t) { return t.body.user.phone; }));
  check('that existing login is untouched', JSON.stringify(sam) === samBefore4, sam);
  var ets = tickets().slice(tk4), et = ets[0] || {};
  check('HQ told ONCE, why, and Approve or refuse', ets.length === 1 && /email they typed is already with us under someone else/.test(et.message || '') && /Approve or refuse/.test(et.message || ''), et.message);
  var emMsg = JSON.stringify(em.verify.body).toLowerCase();
  check('the answer names nothing of that login', emMsg.indexOf('lee') === -1 && emMsg.indexOf('611') === -1 && emMsg.indexOf('grand') === -1, emMsg);
  /* HQ looks and approves (it is the same person after all): the email's login is still never handed over. */
  var s4a = snapshot();
  var yes10 = await call('/admin/signup-start/decide', { start_id: em.id, decision: 'approve' }, AS(ACCTS));
  var ev = DB.vp_venues.filter(function (x) { return x.name === 'Railway Hotel'; })[0] || {};
  var es = DB.vp_venue_staff.filter(function (r) { return r.venue_id === ev.id; });
  var nl = AUTH.filter(function (u) { return es[0] && u.id === es[0].auth_user_id; })[0] || {};
  check('HQ approve: made, one new account', yes10.status === 200 && yes10.body.outcome === 'approved' && snapshot().f === s4a.f + 1, yes10.body);
  check('HQ approve: the email\'s login is NOT given this venue (an address is not proven): a new mobile login owns it', es.length === 1 && es[0].auth_user_id !== sam.id && es[0].role === 'owner' && nl.phone === '61499111222' && /@phone\.venueplay\.com\.au$/.test(nl.email || ''), [es, nl]);
  check('HQ approve: that existing login is still untouched', JSON.stringify(sam) === samBefore4, sam);
  var ef10 = DB.venueplay_founding.filter(function (x) { return x.id === ev.founding_id; })[0] || {};
  check('R2-S3: HQ approve never puts the someone-else email on the account', ef10.id && ef10.contact_email !== 'lee@grandhotel.example' && !/lee@grandhotel/.test(JSON.stringify(DB.vp_prospects.filter(function (x) { return x.venue_id === ev.id; }))), [ef10.contact_email, DB.vp_prospects.filter(function (x) { return x.venue_id === ev.id; })]);
  check('R2-S3: ...and mails nothing to it (no Welcome): the ready text goes to their mobile', !sent.slice(sent10).some(function (m) { return JSON.stringify(m.to || '').indexOf('lee@grandhotel.example') !== -1; }) && yes10.body.welcome_sent !== true, [sent.slice(sent10).map(function (m) { return m.to; }), yes10.body.welcome_sent, yes10.body.ready]);
  check('R2-S3: the hold ticket\'s contact is not that email', !et.contact_email, et.contact_email);
  var emRow = DB.vp_signup_starts.filter(function (r) { return r.id === em.id; })[0] || {};
  check('R3-S1: after approve the sign-up row keeps the account\'s placeholder, not that email', emRow.email !== 'lee@grandhotel.example' && /@phone\.venueplay\.com\.au$/.test(emRow.email || ''), emRow.email);
  HITS = {};
  var leeOwn = await start({ venue: 'Lee Second Inn', postcode: '4350', mobile: '0412 345 611', email: 'lee@grandhotel.example' });
  check('R3-S1: the email\'s REAL owner (their own mobile and email) is then not held as a stranger: their second venue is made', leeOwn.verify.body.outcome === 'made', [leeOwn.verify.body, (tickets()[tickets().length - 1] || {}).message]);

  section('10b. BRAND NEW (mobile and email nobody has): exactly as before, and no HQ check-after ticket');
  HITS = {};
  var s4b = snapshot(), tk4b = tickets().length;
  var bn = await start({ venue: 'Brand New Tavern', postcode: '4217', mobile: '0412 444 555', email: 'owner@brandnew.example' });
  var bv = DB.vp_venues.filter(function (x) { return x.name === 'Brand New Tavern'; })[0] || {};
  var bs = DB.vp_venue_staff.filter(function (r) { return r.venue_id === bv.id; });
  var bl = AUTH.filter(function (u) { return bs[0] && u.id === bs[0].auth_user_id; })[0] || {};
  check('made, with its own new login on the typed email and mobile', bn.verify.body.outcome === 'made' && snapshot().f === s4b.f + 1 && AUTH.length === s4b.auth + 1 && bl.email === 'owner@brandnew.example' && bl.phone === '61412444555', [bn.verify.body, bl]);
  check('no "already with us" ticket for a brand new person', !tickets().slice(tk4b).some(function (t) { return /already with us/.test(t.message || ''); }), tickets().slice(tk4b));

  section('11. Already with us (sbPriorAccounts, the account rows, earlier sign-ups): made and linked, a double tap, the other holds, and a database that will not answer');
  world(); listed();
  DB.venueplay_founding.push({ id: U(8001), venue_name: 'Old Pub', contact_email: 'old@pub.example', mobile: '0412 999 000', status: 'cancelled', created_at: '2026-01-01T00:00:00.000Z' });
  var tk11 = tickets().length;
  var pm = await start({ venue: 'Commercial Hotel', postcode: '2800', mobile: '0412999000', email: 'brand.new@pub.example' });
  check('d9: a mobile on an account row (typed with spaces on the card sign-up) that was CANCELLED: held for HQ, no new first month', pm.verify.body.outcome === 'held' && count('venueplay_founding') === 1 && count('vp_venues') === 0, pm.verify.body);
  check('and HQ gets one ticket naming that account and that it is cancelled, to approve or refuse', tickets().length === tk11 + 1 && /Old Pub/.test(tickets()[tk11].message || '') && /is cancelled/.test(tickets()[tk11].message || '') && /Approve or refuse/.test(tickets()[tk11].message || ''), tickets().slice(tk11).map(function (t) { return t.message; }));
  DB.venueplay_founding.push({ id: U(8002), venue_name: 'Older Pub', contact_email: 'plus@pub.example', mobile: '+61412999111', status: 'active', created_at: '2026-01-01T00:00:00.000Z' });
  var pp = await start({ venue: 'Plus Arms', postcode: '2800', mobile: '0412 999 111', email: 'another.new@pub.example' });
  check('a mobile kept as +61 on an account: made, HQ told', pp.verify.body.outcome === 'made' && count('venueplay_founding') === 3 && /Older Pub/.test((tickets()[tickets().length - 1] || {}).message || ''), pp.verify.body);
  var pe = await start({ venue: 'Case Arms', postcode: '2800', mobile: '0412 999 001', email: 'OLD@pub.example' });
  check('d9: an email already on a CANCELLED account (any case): held for HQ, nothing made', pe.verify.body.outcome === 'held' && count('venueplay_founding') === 3 && /Old Pub/.test((tickets()[tickets().length - 1] || {}).message || ''), pe.verify.body);
  var tw = await start({ venue: 'Twice Inn', postcode: '2800', mobile: '0412 999 002', email: 'twice@pub.example' });
  var tw2 = await start({ venue: 'Twice Inn Two', postcode: '2800', mobile: '0412 999 003', email: 'twice@pub.example' });
  check('the first start with a new email and mobile makes the account', tw.verify.body.outcome === 'made', tw.verify.body);
  var twLogin = AUTH.filter(function (u) { return u.email === 'twice@pub.example'; })[0] || {};
  var t2v = DB.vp_venues.filter(function (x) { return x.name === 'Twice Inn Two'; })[0] || {};
  check('M1: the same email again with another mobile (the email is not proven): held for HQ, nothing made', tw2.verify.body.outcome === 'held' && count('venueplay_founding') === 4 && !t2v.id, tw2.verify.body);
  var tw3 = await start({ venue: 'Twice Inn Three', postcode: '2800', mobile: '0412 999 002', email: 'third@pub.example' });
  var t3v = DB.vp_venues.filter(function (x) { return x.name === 'Twice Inn Three'; })[0] || {};
  check('the same mobile again with another email: made and linked to that mobile\'s login', tw3.verify.body.outcome === 'made' && count('venueplay_founding') === 5 && DB.vp_venue_staff.some(function (r) { return r.venue_id === t3v.id && r.auth_user_id === twLogin.id && r.role === 'owner'; }), tw3.verify.body);
  for (var ac = 0; ac < 5; ac++) AUTH.push({ id: U(6100 + ac), email: 'filler' + ac + '@x.example', phone: '6140000000' + ac });
  AUTH.push({ id: U(6200), email: 'deep@x.example', phone: '61412888000' });
  AUTH_CAP = 3;   // Auth hands back 3 a page whatever is asked: the login is on page 2, behind a short page 1
  var deep = await start({ venue: 'Deep Arms', postcode: '4217', mobile: '0412 888 000', email: 'deep.new@x.example' });
  AUTH_CAP = 0;
  var dv = DB.vp_venues.filter(function (x) { return x.name === 'Deep Arms'; })[0] || {};
  check('a login past a SHORT first page of logins is still found: made and linked to it, no second login', deep.verify.body.outcome === 'made' && DB.vp_venue_staff.some(function (r) { return r.venue_id === dv.id && r.auth_user_id === U(6200); }) && AUTH.filter(function (u) { return u.phone === '61412888000'; }).length === 1, deep.verify.body);
  var tw4 = await start({ venue: 'Twice Inn', postcode: '2800', mobile: '0412 999 004', email: 'other@twice.example' });
  check('KEPT: the exact same venue name and postcode already set up is still held for HQ, nothing made', tw4.verify.body.outcome === 'held' && tw4.verify.body.message === 'Thanks, we\'ll check your venue and get you set up, usually within a business day.' && DB.vp_signup_starts.filter(function (r) { return r.id === tw4.id; })[0].outcome === 'held_known', tw4.verify.body);
  var s5 = snapshot();
  var db1 = await call('/start/begin', five({ mobile: '0412 777 001', email: 'dbl@pub.example' }), NET());
  var dcode = lastCode();
  var p1 = call('/start/verify', { start_id: db1.body.start_id, code: dcode }, NET());
  var p2 = call('/start/verify', { start_id: db1.body.start_id, code: dcode }, NET());
  var both = [await p1, await p2];
  check('a double tap on the code makes ONE account', snapshot().f === s5.f + 1 && both.filter(function (x) { return x.body.outcome === 'made'; }).length === 1, both.map(function (x) { return x.body.outcome; }));
  var tkd = tickets().length, s5b = snapshot();
  var h1 = await call('/start/begin', five({ venue: 'Nowhere Arms', mobile: '0412 777 001', email: 'dbl.second@pub.example' }), NET());   // a MOBILE already with us (ONE account: the double tap's, just above)
  var hcode = lastCode();
  var hp1 = call('/start/verify', { start_id: h1.body.start_id, code: hcode }, NET());
  var hp2 = call('/start/verify', { start_id: h1.body.start_id, code: hcode }, NET());
  var hboth = [await hp1, await hp2];
  check('a double tap on a known sign-up makes ONE account and files ONE ticket', snapshot().f === s5b.f + 1 && tickets().length === tkd + 1 && hboth.filter(function (x) { return x.body.outcome === 'made'; }).length === 1, [tickets().length - tkd, hboth.map(function (x) { return x.body.outcome; })]);
  var s6 = snapshot();
  FAIL['auth:GET'] = 1;
  var fa = await start({ venue: 'Grand Hotel', mobile: '0412 777 003', email: 'fa@pub.example' });
  check('the login list will not answer: nothing made, try again (fails closed)', fa.verify.status === 503 && same(snapshot(), s6), fa.verify);
  FAIL['venueplay_founding:GET'] = 1;
  var fb = await start({ venue: 'Grand Hotel', mobile: '0412 777 004', email: 'fb@pub.example' });
  check('the account list will not answer: nothing made (sbPriorAccounts strict)', fb.verify.status === 503 && same(snapshot(), s6), fb.verify);
  FAIL['vp_licensed_venues:GET'] = 1;
  var fc = await start({ venue: 'Grand Hotel', mobile: '0412 777 005', email: 'fc@pub.example' });
  var fcRow = DB.vp_signup_starts.filter(function (r) { return r.id === fc.id; })[0] || {};
  check('the licensed list will not answer: made, and flagged for HQ to check (the list is a signal only)', fc.verify.body.outcome === 'made' && !fcRow.licensed_match && !fcRow.decided_at, fc.verify.body);
  section('11b. The network limit and the email box');
  world(); listed();
  var ipb = { 'cf-connecting-ip': '10.9.9.9' }, lim = [];
  for (var li = 0; li < 9; li++) lim.push((await call('/start/begin', five({ mobile: '0412 600 0' + (10 + li), email: 'n' + li + '@lim.example' }), ipb)).status);
  check('eight code requests an hour from one network, then refused', lim.slice(0, 8).every(function (x) { return x === 200; }) && lim[8] === 429, lim);
  var bad1 = await call('/start/begin', five({ email: 'a,b@x.example' }), NET());
  check('an email with a comma is refused (it is read back inside a database filter)', bad1.status === 400 && bad1.body.field === 'email', bad1);

  section('12. The billing guards (item 84): no sign-up path ever bills');
  world(); listed();
  await start({ venue: 'The Grand Hotel' });
  await start({ venue: 'Royal Hotel', postcode: '4000', email: 'sam.second@x.example' });
  var un = await start({ venue: 'Nowhere Inn', mobile: '0412 222 333', email: 'n@w.example' });
  var hq = await heldBefore({ venue: 'Held Then Approved', mobile: '0412 222 333', email: 'fresh@w.example' });   // held before 8 Dec
  var hqa = await call('/admin/signup-start/decide', { start_id: hq.id, decision: 'approve' }, AS(ADMIN));
  check('four paths ran: listed, a known mobile made and linked, unlisted and flagged, held then approved by HQ', count('venueplay_founding') === 4 && un.verify.body.outcome === 'made' && hqa.body.outcome === 'approved', count('venueplay_founding'));
  check('no game session was made by any sign-up path', count('vp_sessions') === 0, count('vp_sessions'));
  check('Stripe was never called: no customer, no subscription, no invoice item', stripeCalls.length === 0, stripeCalls);
  check('every account has no Stripe ids', DB.venueplay_founding.every(function (f) { return !f.stripe_customer_id && !f.stripe_subscription_id; }), DB.venueplay_founding);
  check('every venue is at the 10 players it starts with, nothing pending, nothing extra', DB.vp_venues.every(function (x) { return x.max_players === 10 && !x.pending_players; }), DB.vp_venues.map(function (x) { return x.max_players; }));
  check('every account is at 10 seats', DB.venueplay_founding.every(function (f) { return f.max_seats === 10; }), DB.venueplay_founding.map(function (f) { return f.max_seats; }));
  check('no busy-night or player-count audit row (no uplift)', !DB.vp_admin_audit.some(function (r) { return /players|overage|uplift|busy|extra/.test(r.action || ''); }), DB.vp_admin_audit.map(function (r) { return r.action; }));
  check('the free month has not started on any of them (it starts at the first sign-in)', DB.vp_prospects.every(function (p) { return !p.first_signin_at && !p.free_month_started_at; }) && DB.venueplay_founding.every(function (f) { return !f.trial_ends_at && !f.free_until; }), DB.vp_prospects);
  /* A constant for the next job (item 82's demo). The Worker's constants live inside its own scope, so it is read
     as the line that declares it, the one place that number is set. */
  var cap = /\nconst VP_DEMO_JOINER_CAP = (\d+);/.exec(readFile('venueplay-backend/worker/venueplay-api-FULL.js'));
  check('the demo joiner cap is 10, one constant, for the try-it-now job', !!cap && cap[1] === '10', cap && cap[1]);

  section('13. The sign-up never starts the free month, not even through the hourly sweep (Dean, 7 Nov 2026)');
  /* The sweep (vpaProspectReminderSweep) backfills first_signin_at from Auth's earliest last_sign_in_at for a prospect
     whose sign-in the setup guide missed. A login made by the sign-up has signed in to nothing: Supabase's admin
     create makes a user with last_sign_in_at null, and the fake Auth makes it the same way (no stamp). So after the
     sign-up and the sweep the clock must still be unset; then a REAL first sign-in (the stamp) starts it, which proves
     the sweep was looking. */
  world(); listed();
  var sw = await start({ venue: 'Sweep Test Hotel', postcode: '4217', mobile: '0412 909 001', email: 'sweep@test.example' });
  var swv = DB.vp_venues.filter(function (x) { return x.name === 'Sweep Test Hotel'; })[0] || {};
  var swp = DB.vp_prospects.filter(function (x) { return x.venue_id === swv.id; })[0] || {};
  // The live table has the columns (migration 127): an unset clock is null there, never a missing key.
  if (!('first_signin_at' in swp)) swp.first_signin_at = null;
  if (!('free_month_ends_at' in swp)) swp.free_month_ends_at = null;
  var swUser = AUTH.filter(function (u) { return u.email === 'sweep@test.example'; })[0] || {};
  check('the sign-up made the account and its login', sw.verify.body.outcome === 'made' && !!swUser.id && !!swp.venue_id, [sw.verify.body, swUser]);
  check('the new login carries no sign-in stamp (made by Auth\'s admin create, never signed in)', !swUser.last_sign_in_at, swUser);
  check('straight after the sign-up the free month has not started', swp.first_signin_at === null && swp.free_month_ends_at === null, swp);
  var r1 = await vpaProspectReminderSweep(ENV, Date.now() + 3600000);
  check('the hourly sweep ran over the prospect (it was not skipped as "migration 127 not run")', !r1.why, r1);
  check('and after the sweep the free month STILL has not started', swp.first_signin_at === null && swp.free_month_ends_at === null && r1.started === 0, [swp, r1]);
  check('and nothing was sent or paused', r1.sent.length === 0 && r1.paused.length === 0, r1);
  swUser.last_sign_in_at = new Date(Date.now() + 2 * 3600000).toISOString();   // their real first sign-in, later
  var r2 = await vpaProspectReminderSweep(ENV, Date.now() + 3 * 3600000);
  check('control: once they really sign in, the same sweep starts the free month from that sign-in', r2.started === 1 && swp.first_signin_at === swUser.last_sign_in_at, [r2, swp.first_signin_at]);
  await hookBindingSection();
}

/* 14. THE HOOK BY SERVICE BINDING (30 Nov 2026, queue/offer-start-prep). A same-account Worker-to-Worker fetch over
   workers.dev can be refused by Cloudflare (error 1042). With a service binding SMS_HOOK the call stays inside
   Cloudflare; without one it is the public URL fetch, byte for byte as before. Staging never uses the binding (the
   outbox guard could not hold it back) and takes the "staging-" prefix off its placeholder secret. */
async function hookBindingSection() {
  section('14. The SMS hook by service binding (no public hop), else the URL as before; staging never uses the binding');
  var BIND = [], WIRE = [], bindAnswer = { ok: true, status: 200 }, bindThrows = false;
  var fakeBinding = { fetch: function (url, init) { BIND.push({ url: String(url), init: init }); if (bindThrows) return Promise.reject(new Error('binding down')); return Promise.resolve(bindAnswer); } };
  /* One send, with the clock and the random bytes pinned, so two sends can be compared byte for byte. */
  async function oneSend(env) {
    var realNow = Date.now, before = globalThis.fetch;
    __rnd = 4242; Date.now = function () { return 1796000000000; };
    globalThis.fetch = function (url, init) { if (String(url).indexOf('sms-hook.example') !== -1) WIRE.push({ url: String(url), init: init }); return before.apply(this, arguments); };
    try { return await vpsSendCodeText(env, '+61412345678', '123456'); }
    finally { Date.now = realNow; globalThis.fetch = before; }
  }
  function wire(x) { return x ? JSON.stringify({ url: x.url, method: x.init.method, headers: x.init.headers, body: x.init.body, keys: Object.keys(x.init) }) : null; }
  function liveEnv(o) { var e = { SEND_SMS_HOOK_URL: 'https://sms-hook.example/', SEND_SMS_HOOK_SECRET: 'dGVzdC1zZWNyZXQtb25seQ==' }; for (var k in (o || {})) e[k] = o[k]; return e; }

  /* No binding: the request the URL fetch gets is exactly the one this file has always built. */
  WIRE = []; BIND = [];
  var r0 = await oneSend(liveEnv());
  var expId = (function () { __rnd = 4242; return 'vpstart_' + vpsUuid().replace(/-/g, ''); })();
  var expBody = JSON.stringify({ user: { phone: '+61412345678' }, sms: { otp: '123456' } });
  var expKey = await crypto.subtle.importKey('raw', Uint8Array.from(atob('dGVzdC1zZWNyZXQtb25seQ=='), function (c) { return c.charCodeAt(0); }), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  var expSig = 'v1,' + vpsB64(await crypto.subtle.sign('HMAC', expKey, new TextEncoder().encode(expId + '.1796000000.' + expBody)));
  var expWire = JSON.stringify({ url: 'https://sms-hook.example/', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'webhook-id': expId, 'webhook-timestamp': '1796000000', 'webhook-signature': expSig },
    body: expBody, keys: ['method', 'headers', 'body'] });
  check('no binding: the public URL fetch, and the request is byte for byte the one built before', r0.ok === true && WIRE.length === 1 && BIND.length === 0 && wire(WIRE[0]) === expWire, [wire(WIRE[0]), expWire]);
  var noBind = wire(WIRE[0]);

  /* With the binding: the same bytes, through the binding, and no public fetch at all. */
  WIRE = []; BIND = [];
  var r1 = await oneSend(liveEnv({ SMS_HOOK: fakeBinding }));
  check('with a SMS_HOOK service binding the text goes through it, and nothing goes over the public URL', r1.ok === true && BIND.length === 1 && WIRE.length === 0, [BIND.length, WIRE.length]);
  check('...with the same address, body, headers and signature as the URL fetch (only the road differs)', wire(BIND[0]) === noBind, [wire(BIND[0]), noBind]);
  WIRE = []; BIND = [];
  var r1b = await oneSend(liveEnv({ SMS_HOOK: 'venueplay-sms' }));
  check('a SMS_HOOK that is not a binding (no fetch) is ignored: the URL fetch as before', r1b.ok === true && WIRE.length === 1 && BIND.length === 0, [WIRE.length, BIND.length]);

  /* Staging: never the binding (the outbox guard holds back only globalThis.fetch), and the staging- placeholder works. */
  WIRE = []; BIND = [];
  var r2 = await oneSend(liveEnv({ VP_ENV: 'staging', SMS_HOOK: fakeBinding, SEND_SMS_HOOK_SECRET: 'staging-dGVzdC1zZWNyZXQtb25seQ==' }));
  check('staging never uses the binding, even when one is there: the fetch the outbox guard can hold back', BIND.length === 0 && WIRE.length === 1, [BIND.length, WIRE.length]);
  check('staging takes "staging-" off its placeholder secret: signed exactly as the bare secret signs', r2.ok === true && wire(WIRE[0]) === noBind, [r2, wire(WIRE[0])]);
  WIRE = []; BIND = [];
  var r3 = await oneSend(liveEnv({ SEND_SMS_HOOK_SECRET: 'staging-dGVzdC1zZWNyZXQtb25seQ==' }));
  check('control: on LIVE a "staging-" secret is NOT stripped: it fails as it always did, nothing sent', r3.ok === false && r3.off === true && WIRE.length === 0 && BIND.length === 0, [r3, WIRE.length]);

  /* Through the real router: the switch is unchanged and a refused call answers the same words. */
  world(); ENV.SMS_HOOK = fakeBinding; BIND = []; bindAnswer = { ok: true, status: 200 }; bindThrows = false;
  var b1 = await call('/start/begin', five(), NET());
  var bcode = BIND.length ? JSON.parse(BIND[0].init.body).sms.otp : null;
  check('the start sends its code through the binding (the URL fetch is not used)', b1.status === 200 && BIND.length === 1 && TEXTS.length === 0 && /^\d{6}$/.test(bcode || ''), [b1, BIND.length, TEXTS.length]);
  var bv = await call('/start/verify', { start_id: b1.body.start_id, code: bcode, kind: 'pub' }, NET());
  check('...and that code makes the account, as through the URL', bv.status === 200 && !!bv.body.outcome, bv);
  check('...and the venue start through the binding keeps its own vpstart_ source (the host stack\'s idPrefix defaults to it; never vphost_)',
    BIND.length === 1 && /^vpstart_[0-9a-f]{32}$/.test(String(BIND[0].init.headers['webhook-id'])), BIND.length ? BIND[0].init.headers['webhook-id'] : null);
  var SENDWORDS = 'We could not send the text just then. Check your mobile number and press the button again.';
  world(); ENV.SMS_HOOK = fakeBinding; BIND = []; bindAnswer = { ok: false, status: 401 };
  var b2 = await call('/start/begin', five({ email: 'refused@bind.example', mobile: '0412 000 111' }), NET());
  check('the binding refuses (a bad signature, 401): the same 502 and the same words', b2.status === 502 && b2.body.error === SENDWORDS && BIND.length === 1, b2);
  world(); ENV.SMS_HOOK = fakeBinding; BIND = []; bindAnswer = { ok: true, status: 200 }; bindThrows = true;
  var b3 = await call('/start/begin', five({ email: 'down@bind.example', mobile: '0412 000 222' }), NET());
  check('the binding throws: the same 502 and the same words', b3.status === 502 && b3.body.error === SENDWORDS, b3);
  bindThrows = false;
  world(); ENV.SMS_HOOK = fakeBinding; BIND = []; delete ENV.SEND_SMS_HOOK_URL;
  var b4 = await call('/start/begin', five({ email: 'off@bind.example', mobile: '0412 000 333' }), NET());
  check('the URL is still the switch: a binding alone switches nothing on (503 off), nothing sent', b4.status === 503 && b4.body.off === true && BIND.length === 0, b4);
  delete ENV.SMS_HOOK; ENV.SEND_SMS_HOOK_URL = 'https://sms-hook.example/';
}

var done = false;
main().then(function () { done = true; }, function (e) { bad++; print('  FAIL the suite threw: ' + (e && e.stack || e)); done = true; });
drainMicrotasks();
if (!done) print('  FAIL the suite never finished');
