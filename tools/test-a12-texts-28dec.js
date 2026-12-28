/* A12 TEXTS (audit 28 Dec 2026: builds/audit-28dec/A12-emails-texts-r1.md). Runs the REAL billing Worker (tools/rig-billing-worker.js)
   through its REAL router, with a pinned clock.
     A12-5  HQ's sign-in text (now, queued, placeholder) goes 9am to 8pm on the VENUE'S clock, not Brisbane's
     A12-6  a prospect's text goes once per step: a repeat post never texts twice
     A12-7  the staff welcome text goes to the normalised number; a refused one is recorded and frees the day's claim
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-a12-texts-28dec.js */
var ran = 0, bad = 0; function badCount() { return bad; }
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function section(t) { print(''); print(t); }
var __rnd = 7;

/* jsc has no URL or Response; the router needs a pathname and keeps the response's headers. */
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
var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
if (typeof atob === 'undefined') { atob = function (s) { s = s.replace(/=+$/, ''); var o = '', bits = 0, acc = 0; for (var i = 0; i < s.length; i++) { var v = B64.indexOf(s[i]); if (v < 0) throw new Error('bad base64'); acc = ((acc << 6) | v) & 0xffffff; bits += 6; if (bits >= 8) { bits -= 8; o += String.fromCharCode((acc >> bits) & 255); } } return o; }; }
function b64(bytes) { var s = ''; for (var i = 0; i < bytes.length; i += 3) { var a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0; var nn = (a << 16) | (b << 8) | c;
  s += B64[(nn >> 18) & 63] + B64[(nn >> 12) & 63] + (i + 1 < bytes.length ? B64[(nn >> 6) & 63] : '=') + (i + 2 < bytes.length ? B64[nn & 63] : '='); } return s; }
var PNG = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 7, 128, 0, 0, 4, 56, 8, 2, 0, 0, 0, 1, 2, 3];
function slide(salt) { var b = PNG.slice(); b.push(salt); return 'data:image/png;base64,' + b64(b); }

var AUTH = [], CANCELS = [], RESEND_IDS = 0, SCREEN_ACTORS = [], STORE = [];
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
var rigFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  if (/api\.resend\.com\/emails\/[^/]+\/cancel$/.test(u)) { CANCELS.push(u.split('/emails/')[1].split('/')[0]); return RS(200, { object: 'email', id: 'x' }); }
  if (u.indexOf('api.resend.com/emails') !== -1 && method === 'POST') { sent.push(JSON.parse(opts.body)); RESEND_IDS++; return RS(200, { id: 're_' + RESEND_IDS }); }
  if (u.indexOf('/storage/v1/') !== -1) { if (method === 'POST' && u.indexOf('/object/venue-ads/') !== -1) STORE.push(u); return RS(200, {}); }
  if (u.indexOf('/auth/v1/admin/users') !== -1) {
    var one = /\/auth\/v1\/admin\/users\/([0-9a-fA-F-]{36})/.exec(u);
    if (method === 'POST') { var b = JSON.parse(opts.body); var nu = { id: newId(), email: b.email || '', phone: b.phone ? b.phone.replace('+', '') : '' }; AUTH.push(nu); return RS(200, nu); }
    if (one) { var hit = AUTH.filter(function (x) { return x.id === one[1]; })[0]; return hit ? RS(200, hit) : RS(404, {}); }
    return RS(200, { users: AUTH });
  }
  if (/\/rest\/v1\/vp_venue_screen(\?|$)/.test(u) && method === 'POST') { var hh = (opts && opts.headers) || {}; SCREEN_ACTORS.push(JSON.parse(hh['X-VP-Actor'] || '{}')); }
  return rigFetch(url, opts);
};
function U(nn) { return '53000000-0000-4000-8000-' + ('000000000000' + nn).slice(-12); }
var ADMIN = U(9), ACCTS = U(8), STAFF = U(7);
var KEY = 'k3y-' + 'abcdefghijklmnopqrstuvwxyz0123456789';
function world() {
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; AUTH = []; CANCELS = []; RESEND_IDS = 0; SCREEN_ACTORS = []; STORE = []; TEXTS = [];
  ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  ENV.PROSPECT_AUTOPILOT_KEY = KEY;
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }];
  DB.vp_venues = []; DB.venueplay_founding = []; DB.vp_venue_staff = []; DB.vp_admin_audit = []; DB.vp_venue_settings = []; DB.vp_screens = []; DB.vp_venue_screen = [];
  DB.vp_signin_links = []; DB.vp_prospect_welcomes = []; DB.vp_prospects = []; DB.vp_onboarding_stops = [];
  DB.vp_onboarding_sync = [{ id: 1, last_sync_at: new Date(_realNow()).toISOString(), stale_alert_at: null }];
}
var TEXTS = [];
var procFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  if (String(url).indexOf('api.mobilemessage.com.au') !== -1) { var m = JSON.parse(opts.body).messages[0]; TEXTS.push(m);
    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ results: [{ status: 'success', message_id: 'mm' + TEXTS.length }] }); } }); }
  return procFetch(url, opts);
};
/* The rig's PATCH answers nothing; the queued-text claim asks for the rows back. */
var outerFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var h = (opts && opts.headers) || {};
  if (opts && opts.method === 'PATCH' && /return=representation/.test(h.Prefer || '')) {
    var m = /\/rest\/v1\/([a-zA-Z_]+)\?(.*)$/.exec(String(url));
    if (m) { var q = parseQ(m[2]), o2 = JSON.parse(opts.body), hits = tbl(m[1]).filter(function (x) { return match(x, q); });
      hits.forEach(function (x) { for (var k in o2) x[k] = o2[k]; }); return RS(200, hits); }
  }
  return outerFetch(url, opts);
};
/* What Mobile Message does next: 'ok', 'refuse' (answers no) or 'lost' (never answers). */
var MM_ANSWER = 'ok', mmFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  if (MM_ANSWER !== 'ok' && String(url).indexOf('api.mobilemessage.com.au') !== -1) {
    TEXTS.push(JSON.parse(opts.body).messages[0]);
    if (MM_ANSWER === 'unread') return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.reject(new Error('aborted')); } });
    if (MM_ANSWER === '504') return Promise.resolve({ ok: false, status: 504, json: function () { return Promise.reject(new Error('not json')); } });
    if (MM_ANSWER === 'word') return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ results: [{ status: 'error' }] }); } });
    return MM_ANSWER === 'lost' ? Promise.reject(new Error('aborted')) : Promise.resolve({ ok: false, status: 400, json: function () { return Promise.resolve({ results: [{ status: 'error' }] }); } });
  }
  return mmFetch(url, opts);
};
var _realNow = Date.now;
function at(ms) { Date.now = function () { return ms; }; }
function unpin() { Date.now = _realNow; }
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
ENV.CARD_LINK_SECRET = 'card-link-secret-for-tests-only-0123456789';
var AS = function (who, venue) { var h = { Authorization: 'Bearer ' + who }; if (venue) h['X-VP-Venue'] = venue; return h; };
var AP = { 'X-Autopilot-Key': KEY };
var NTH = 0;
function bne(y, mo, d, h, mi) { return Date.UTC(y, mo - 1, d, h - 10, mi || 0); }
async function prospect(o, signedInMs, rate, source) {
  var b = { name: 'Process Hotel ' + (++NTH), first_name: 'Sam', email: 'sam' + NTH + '@process.example', postcode: '4000', entity_type: 'for_profit', send_welcome: false };
  for (var k in (o || {})) b[k] = o[k];
  var r = await call('/admin/prospect', b, AS(ADMIN));
  if (r.status !== 200) throw new Error('setup failed ' + JSON.stringify(r.body));
  var v = DB.vp_venues.filter(function (x) { return x.id === r.body.venue.id; })[0];
  if (!v.status) v.status = 'active'; if (!('suspended_reason' in v)) v.suspended_reason = null;
  var pr = DB.vp_prospects.filter(function (p) { return p.venue_id === v.id; })[0];
  ['first_signin_at', 'free_month_ends_at', 'card_choice', 'card_choice_at', 'paused_at', 'cancelled_at'].forEach(function (kk) { if (!(kk in pr)) pr[kk] = null; });
  pr.offer_rate = rate == null ? null : rate; pr.reminders_sent = []; pr.no_contact = false;
  if (source) pr.source = source;
  if (signedInMs) { pr.first_signin_at = new Date(signedInMs).toISOString(); pr.free_month_ends_at = new Date(vpaFreeMonthEnd(signedInMs)).toISOString(); }
  var f = DB.venueplay_founding.filter(function (x) { return x.id === v.founding_id; })[0];
  if (f) f.mobile = '0412 345 678';
  return { v: v, row: function () { return DB.vp_prospects.filter(function (p) { return p.venue_id === v.id; })[0]; } };
}
var TXT = 'venueplay: Hi Sam, your venueplay account is ready. Tap to sign in, no password: {link} Questions? 07 5228 3667. Opt out: {stop}';
var S30 = "venueplay: Hi Sam, just a reminder you haven't signed in yet. Your sign-in link: {link} We've emailed it too, check junk. Need help? Call 07 5228 3667. Opt out: {stop}";
function NS(o, extra) { var b = { venue_id: o.v.id, text: TXT }; for (var k in (extra || {})) b[k] = extra[k]; return call('/autopilot/prospect/nudge-sms', b, AP); }
function audits(vid) { return (DB.vp_admin_audit || []).filter(function (a) { return a.target === 'venue:' + vid || (a.detail && a.detail.venue_id === vid); }).length; }
function links() { return (DB.vp_signin_links || []).length; }
function fresh() {
  unpin(); world();
  ENV.PROSPECT_SMS_ON = 'on'; ENV.MOBILEMESSAGE_USERNAME = 'u'; ENV.MOBILEMESSAGE_PASSWORD = 'p';
  ENV.VP_UNSUB_SECRET = ENV.VP_UNSUB_SECRET || 'rig-unsub-secret';
  delete ENV.VPA_CLOSED_DATES; delete ENV.VPA_PROSPECT_PROCESS;
}
function when(ms) { return new Date(ms + 36000000).toISOString().slice(0, 16).replace('T', ' ') + ' Bne'; }
async function signinText(o) { return call('/admin/signin-link', { venue_id: o.v.id, text: true }, AS(ADMIN)); }
function queued(o) { return (DB.vp_signin_texts || []).filter(function (x) { return x.venue_id === o.v.id; })[0] || {}; }

(async function () {
  section('A12-5. HQ\'s sign-in text keeps the venue\'s own clock');
  fresh(); DB.vp_signin_texts = [];
  at(bne(2026, 12, 22, 10, 0));                       // Tuesday
  var WA = await prospect({ name: 'Perth Signin Hotel', postcode: '6000' });
  var NSW = await prospect({ name: 'Sydney Signin Hotel', postcode: '2000' });
  var QLD = await prospect({ name: 'Brisbane Signin Hotel', postcode: '4000' });
  var NSW2 = await prospect({ name: 'Sydney Morning Hotel', postcode: '2000' });
  var t0 = TEXTS.length;
  at(bne(2026, 12, 22, 9, 5));                        // 9:05am Brisbane = 7:05am Perth
  var r = await signinText(WA);
  check('Perth at 9:05am Brisbane (7:05am there): no text now, queued for 9am PERTH time',
    r.status === 200 && TEXTS.length === t0 && r.body.text.status === 'queued' && Date.parse(queued(WA).send_at) === bne(2026, 12, 22, 11, 0), [r.body.text, queued(WA).send_at && when(Date.parse(queued(WA).send_at))]);
  r = await signinText(QLD);
  check('Brisbane at 9:05am: sent at once, as before', r.body.text.status === 'sent' && TEXTS.length === t0 + 1, r.body.text);
  at(bne(2026, 12, 22, 20, 30));                      // 8:30pm Brisbane = 9:30pm Sydney = 6:30pm Perth
  r = await signinText(NSW);
  check('Sydney at 9:30pm there: queued for 9am Sydney (8am Brisbane)',
    r.body.text.status === 'queued' && TEXTS.length === t0 + 1 && Date.parse(queued(NSW).send_at) === bne(2026, 12, 23, 8, 0), [r.body.text, queued(NSW).send_at && when(Date.parse(queued(NSW).send_at))]);
  at(bne(2026, 12, 22, 10, 0));
  var sw = await vpaSigninTextSweep(ENV, Date.now());
  check('the hourly tick at 10am Brisbane (8am Perth) leaves the Perth text queued', TEXTS.length === t0 + 1 && queued(WA).status === 'queued' && sw.sent === 0, [sw, queued(WA).status]);
  at(bne(2026, 12, 22, 11, 0));
  sw = await vpaSigninTextSweep(ENV, Date.now());
  check('the 11am Brisbane tick (9am Perth) sends it once', sw.sent === 1 && queued(WA).status === 'sent' && TEXTS.length === t0 + 2, [sw, queued(WA).status]);
  at(bne(2026, 12, 23, 8, 0));
  sw = await vpaSigninTextSweep(ENV, Date.now());
  check('the 8am Brisbane tick sends Sydney\'s (9am there): no Brisbane gate in front of it', sw.sent === 1 && queued(NSW).status === 'sent' && TEXTS.length === t0 + 3, [sw, queued(NSW).status]);
  check('the rule itself: Sydney 8am Brisbane in summer is open; Adelaide 8:00 Brisbane (8:30) waits to its 9:00',
    vpaSmsAllowedAt(bne(2026, 12, 22, 8, 0), 'NSW') === bne(2026, 12, 22, 8, 0) && vpaSmsAllowedAt(bne(2026, 12, 22, 8, 0), 'SA') === bne(2026, 12, 22, 8, 30));
  check('never a Sunday at the VENUE: Sunday 11pm in Perth (Monday 1am Brisbane) waits for Monday 9am Perth',
    vpaSmsAllowedAt(bne(2026, 12, 21, 1, 0), 'WA') === bne(2026, 12, 21, 11, 0), when(vpaSmsAllowedAt(bne(2026, 12, 21, 1, 0), 'WA')));
  check('no state (or one we do not know): Brisbane\'s clock, as before',
    vpaSmsAllowedAt(bne(2026, 12, 22, 9, 5)) === bne(2026, 12, 22, 9, 5) && vpaSmsAllowedAt(bne(2026, 12, 22, 8, 0), 'ZZ') === bne(2026, 12, 22, 9, 0));
  ENV.VPA_CLOSED_DATES = '2026-12-25'; vpaClosedInstall(ENV);
  check('a closed date is the venue\'s own calendar day: 1am 26 Dec Brisbane is still 25 Dec in Perth',
    vpaSmsAllowedAt(bne(2026, 12, 26, 1, 0), 'WA') === bne(2026, 12, 26, 11, 0), when(vpaSmsAllowedAt(bne(2026, 12, 26, 1, 0), 'WA')));
  delete ENV.VPA_CLOSED_DATES; vpaClosedInstall(ENV);
  /* The queued text whose venue cannot be read is held, never sent on a guessed clock. */
  at(bne(2026, 12, 22, 9, 5));
  var H = await prospect({ name: 'Held Signin Hotel', postcode: '6000' });
  await signinText(H); at(bne(2026, 12, 22, 11, 0)); t0 = TEXTS.length;
  FAIL['vp_venues:GET'] = 1; await vpaSigninTextSweep(ENV, Date.now()); FAIL = {};
  check('the venue row cannot be read at the tick: held in the queue, not sent', TEXTS.length === t0 && queued(H).status === 'queued', [TEXTS.length - t0, queued(H).status]);
  /* The self sign-up with a placeholder login (text only, nothing queued): the same clock. */
  fresh(); DB.vp_signin_texts = [];
  at(bne(2026, 12, 22, 10, 0));
  var P = await prospect({ name: 'Placeholder Perth Hotel', postcode: '6000' }, null, null, 'self');
  var login = AUTH.filter(function (u) { return u.email === 'sam' + NTH + '@process.example'; })[0];
  login.email = 'q61412345678@phone.venueplay.com.au';
  check('(the rig\'s login is a placeholder)', vpqIsPlaceholderEmail(login.email), login.email);
  at(bne(2026, 12, 22, 9, 5)); t0 = TEXTS.length;
  r = await signinText(P);
  check('placeholder login in Perth at 7:05am there: nothing goes, HQ is told the hours', TEXTS.length === t0 && /9am to 8pm|outside/i.test(JSON.stringify(r.body)), r.body);
  section('A12-6. A prospect text goes once per step, whatever the Mac hears back');
  fresh();
  at(bne(2026, 12, 22, 10, 0));
  var T = await prospect({ name: 'Once Only Hotel' }, null, null);
  var U1 = await prospect({ name: 'Refused Once Hotel' }, null, null);
  var U2 = await prospect({ name: 'No Answer Hotel' }, null, null);
  var U3 = await prospect({ name: 'No Claim Hotel' }, null, null);
  t0 = TEXTS.length;
  r = await NS(T, { step: 'day3' });
  check('day 3: sent', r.status === 200 && r.body.ok === true && TEXTS.length === t0 + 1, r);
  r = await NS(T, { step: 'day3' });
  check('the Mac never heard and posts it again: answered as sent (so the Mac marks it), no second text', r.status === 200 && r.body.ok === true && r.body.already === true && r.body.to_last3 === '678' && TEXTS.length === t0 + 1, [r, TEXTS.length - t0]);
  DB.vp_admin_audit = DB.vp_admin_audit.filter(function (x) { return !(x.action === 'prospect_nudge_sms_sent' && x.target === 'venue:' + T.v.id); });   // as if the 'sent' row had failed to write
  r = await NS(T, { step: 'day3' });
  check('...and the claim\'s own mark says so when the sent row was never written', r.status === 200 && r.body.already === true && TEXTS.length === t0 + 1, [r.body, TEXTS.length - t0]);
  r = await NS(T, { step: 'day27' });
  check('the next step still goes', r.status === 200 && !r.body.already && TEXTS.length === t0 + 2, r);
  r = await NS(T, { step: 'signup', purpose: 'yes_reply' }); var r2 = await NS(T, { purpose: 'yes_reply' });
  check('the \'yes\' reply\'s text goes once, with or without a step on it', r.status === 200 && !r.body.already && r2.body.already === true && TEXTS.length === t0 + 3, [r, r2]);
  MM_ANSWER = 'refuse';
  t0 = TEXTS.length;
  r = await NS(U1, { step: 'day3' });
  MM_ANSWER = 'ok';
  r2 = await NS(U1, { step: 'day3' });
  check('the provider REFUSED it (nothing reached them): the next try sends', r.status === 502 && r2.status === 200 && !r2.body.already && TEXTS.length === t0 + 2, [r, r2]);
  /* The rig's inserts may carry no created_at (the database stamps it): the claims are stamped as at the send. */
  function stamp(ms) { DB.vp_admin_audit.forEach(function (x) { if (x.action === 'prospect_nudge_sms_claimed' && !x.stamped) { x.stamped = true; x.created_at = new Date(ms).toISOString(); } }); }
  var D1 = bne(2026, 12, 22, 10, 0), DAY1 = 25 * 3600000;
  var unclear = [['lost', 'never answered'], ['504', 'answered 504'], ['unread', 'answered 200 with a body that could not be read']];
  for (var i = 0; i < unclear.length; i++) {
    at(D1); var Q1 = await prospect({ name: 'Unclear Hotel ' + i }, null, null);
    MM_ANSWER = unclear[i][0]; t0 = TEXTS.length;
    r = await NS(Q1, { step: 'day3' }); stamp(D1);
    MM_ANSWER = 'ok';
    r2 = await NS(Q1, { step: 'day3' });
    check('the provider ' + unclear[i][1] + ' (it may have gone): the repeat does not send, and is HELD, never marked not sent', r.status === 502 && !/Nothing reached them/.test(r.body.error || '') && r2.status === 503 && r2.body.held === true && /may already have gone/.test(r2.body.error || '') && TEXTS.length === t0 + 1, [r.body, r2.status, r2.body, TEXTS.length - t0]);
  }
  at(D1); var Q2 = await prospect({ name: 'Outage Hotel' }, null, null);
  MM_ANSWER = 'lost'; t0 = TEXTS.length;
  r = await NS(Q2, { step: 'day3' }); stamp(D1);
  MM_ANSWER = 'ok'; at(D1 + DAY1);
  r2 = await NS(Q2, { step: 'day3' });
  check('an outage: a day later the held text goes by itself', r2.status === 200 && !r2.body.already && TEXTS.length === t0 + 2, [r2.body, TEXTS.length - t0]);
  at(D1); var Q3 = await prospect({ name: 'Twice Unclear Hotel' }, null, null);
  MM_ANSWER = 'lost'; t0 = TEXTS.length;
  await NS(Q3, { step: 'day3' }); stamp(D1); at(D1 + DAY1);
  await NS(Q3, { step: 'day3' }); stamp(D1 + DAY1); at(D1 + 2 * DAY1);
  MM_ANSWER = 'ok';
  r = await NS(Q3, { step: 'day3' });
  check('two sends never confirmed: no third, and it is said', r.status === 400 && /twice/.test(r.body.error || '') && TEXTS.length === t0 + 2, [r.status, r.body, TEXTS.length - t0]);
  at(D1); var Q4 = await prospect({ name: 'Error Word Hotel' }, null, null);
  MM_ANSWER = 'word'; t0 = TEXTS.length;
  r = await NS(Q4, { step: 'day3' }); MM_ANSWER = 'ok'; r2 = await NS(Q4, { step: 'day3' });
  check('a 200 that says "error" is a definite no: the next try sends', r.status === 502 && r2.status === 200 && TEXTS.length === t0 + 2, [r.body, r2.body]);
  at(D1); var Q5 = await prospect({ name: 'Unsaved Sent Hotel' }, null, null);
  t0 = TEXTS.length;
  FAIL['vp_admin_audit:PATCH'] = 1; r = await NS(Q5, { step: 'day3' }); FAIL = {}; stamp(D1); at(D1 + DAY1);
  r2 = await NS(Q5, { step: 'day3' });
  check('the text went but its claim could not be marked: a day later it is still known as sent', r.status === 200 && r2.status === 200 && r2.body.already === true && TEXTS.length === t0 + 1, [r.body, r2.body, TEXTS.length - t0]);
  at(D1);
  t0 = TEXTS.length;
  FAIL['vp_admin_audit:POST'] = 1; r = await NS(U3, { step: 'day3' }); FAIL = {};
  check('the claim cannot be written: held, no text', r.status === 503 && r.body.held === true && TEXTS.length === t0, r);
  r = await NS(U3, { step: 'day3' });
  check('...and it goes on the next try', r.status === 200 && TEXTS.length === t0 + 1, r);
  section('A12-7. The staff welcome text goes to the normalised number, and a failure is not silent');
  fresh();
  at(bne(2026, 12, 22, 10, 0));
  var SE = ENV; t0 = TEXTS.length;
  await vpaSendStaffWelcomeSms(SE, '(04) 1234 5678', { venueName: 'The Royal Hotel', slug: 'x' });
  check('typed "(04) 1234 5678": the provider is given +61412345678', TEXTS.length === t0 + 1 && TEXTS[t0].to === '+61412345678', TEXTS[t0] && TEXTS[t0].to);
  MM_ANSWER = 'refuse'; t0 = TEXTS.length;
  await vpaSendStaffWelcomeSms(SE, '0423 456 789', { venueName: 'The Royal Hotel' });
  MM_ANSWER = 'ok';
  check('refused by the provider: recorded as failed, the day\'s claim freed', DB.vp_admin_audit.some(function (a) { return a.action === 'staff_welcome_sms_failed' && a.target === 'sms:+61423456789'; }) && !DB.vp_admin_audit.some(function (a) { return a.action === 'staff_welcome_sms' && a.target === 'sms:+61423456789'; }), DB.vp_admin_audit);
  await vpaSendStaffWelcomeSms(SE, '0423 456 789', { venueName: 'The Royal Hotel' });
  check('...so the owner\'s next press texts them', TEXTS.length === t0 + 2, TEXTS.length - t0);
  MM_ANSWER = 'lost'; t0 = TEXTS.length;
  await vpaSendStaffWelcomeSms(SE, '0434 567 890', { venueName: 'The Royal Hotel' });
  MM_ANSWER = 'ok';
  await vpaSendStaffWelcomeSms(SE, '0434 567 890', { venueName: 'The Royal Hotel' });
  check('no answer from the provider (it may have gone): the claim stays, no second text that day', TEXTS.length === t0 + 1, TEXTS.length - t0);
  MM_ANSWER = '504'; t0 = TEXTS.length;
  await vpaSendStaffWelcomeSms(SE, '0445 678 901', { venueName: 'The Royal Hotel' });
  MM_ANSWER = 'ok';
  await vpaSendStaffWelcomeSms(SE, '0445 678 901', { venueName: 'The Royal Hotel' });
  check('a 504 from the provider may have delivered: the claim stays, no second text', TEXTS.length === t0 + 1, TEXTS.length - t0);
  unpin();

  if (badCount()) throw new Error('A12 texts: ' + badCount() + ' of ' + ran + ' failed');
  print(''); print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
