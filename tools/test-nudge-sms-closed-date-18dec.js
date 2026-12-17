/* AN ORDINARY NUDGE TEXT IS HELD ON A CLOSED DATE (18 Dec 2026; the xmas-hold-17dec README, "Worker side").
   VPA_CLOSED_DATES shuts vpaSendOpen on the listed dates, but POST /autopilot/prospect/nudge-sms (vpaAutopilotProspectNudgeSms)
   checked the send window only on its "never" path (day30 / day60, vpaNeverClaim), so an ordinary nudge or 'yes' text could
   go on 25 or 26 Dec. Now the route HOLDS it on a closed date in the venue's own calendar day, the same answer as process-sms
   (503, held: true, "Nothing was sent; it stays queued."). Runs the REAL billing Worker (tools/rig-billing-worker.js) through
   its REAL router:
     1. a closed date: no provider call, the held answer, no link minted, no audit row written; the 'yes' text held too
     2. the venue's OWN day: a Perth venue on its 25 Dec (Brisbane already 26 Dec) is held, a Brisbane venue then sends
     3. an open date (and a Saturday, an evening: hours and weekends are NOT this rule): sends as today
     4. no VPA_CLOSED_DATES (unset, empty): unchanged, sends on 25 Dec
     5. the never path: unchanged (vpaNeverClaim's own send-window answer on a closed date, sends on an open weekday)

   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-nudge-sms-closed-date-18dec.js */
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
var HELD = /^We are closed today at the venue \(a closed date\)\. Nothing was sent; it stays queued\.$/;
function fresh(closed) {
  unpin(); world();
  ENV.PROSPECT_SMS_ON = 'on'; ENV.MOBILEMESSAGE_USERNAME = 'u'; ENV.MOBILEMESSAGE_PASSWORD = 'p';
  ENV.VP_UNSUB_SECRET = ENV.VP_UNSUB_SECRET || 'rig-unsub-secret';
  if (closed === undefined) delete ENV.VPA_CLOSED_DATES; else ENV.VPA_CLOSED_DATES = closed;
}

(async function () {
  var XMAS = bne(2026, 12, 25, 10, 0);    // Friday 25 Dec, 10am Brisbane: a weekday inside the hours
  section('1. A closed date: held, nothing goes');
  fresh('2026-12-25,2026-12-26');
  delete ENV.VPA_PROSPECT_PROCESS;
  at(bne(2026, 12, 22, 10, 0));
  var A = await prospect({ name: 'Closed Day Hotel' }, null, null);
  var Y = await prospect({ name: 'Closed Yes Hotel' }, null, null);
  at(XMAS);
  var t0 = TEXTS.length, l0 = links(), a0 = audits(A.v.id);
  var r = await NS(A);
  check('25 Dec (listed): 503 held', r.status === 503 && r.body.held === true, r);
  check('...the answer is process-sms\'s shape: { error, held } only, "Nothing was sent; it stays queued."', HELD.test(r.body.error || '') && Object.keys(r.body).sort().join(',') === 'error,held', r.body);
  check('...NO provider call (no text reached Mobile Message)', TEXTS.length === t0, TEXTS.length - t0);
  check('...no sign-in link minted and no audit row written (nothing to undo: it goes when we open)', links() === l0 && audits(A.v.id) === a0, [links() - l0, audits(A.v.id) - a0]);
  r = await NS(Y, { purpose: 'yes_reply' });
  check('the \'yes\' reply\'s sign-in text on 25 Dec: held the same, no text', r.status === 503 && r.body.held === true && TEXTS.length === t0, r);
  at(bne(2026, 12, 26, 10, 0));
  r = await NS(A);
  check('26 Dec (listed, a Saturday): held, no text', r.status === 503 && r.body.held === true && TEXTS.length === t0, r);
  at(bne(2026, 12, 28, 10, 0));
  r = await NS(A);
  check('Mon 28 Dec (not listed): the same text now sends, once', r.status === 200 && r.body.ok === true && TEXTS.length === t0 + 1, r);
  check('...it is their text with their link and opt-out filled', /^venueplay: Hi Sam, your venueplay account is ready\. Tap to sign in, no password: \S+ Questions\? 07 5228 3667\. Opt out: \S*\/stop\/[0-9a-f]{48}$/.test((TEXTS[TEXTS.length - 1] || {}).message || ''), TEXTS[TEXTS.length - 1]);
  r = await NS(Y, { purpose: 'yes_reply' });
  check('...and the held \'yes\' text sends on 28 Dec', r.status === 200 && r.body.purpose === 'yes_reply' && TEXTS.length === t0 + 2, r);
  check('a refusal still wins on a closed date (a venue not a prospect is refused 409, not held)',
    (at(XMAS), (await call('/autopilot/prospect/nudge-sms', { venue_id: U(4321), text: TXT }, AP)).status === 409));

  section('2. The venue\'s own calendar day');
  fresh('2026-12-25');
  at(bne(2026, 12, 22, 10, 0));
  var W = await prospect({ name: 'Perth Hotel', postcode: '6000' }, null, null);
  var Q = await prospect({ name: 'Brisbane Hotel', postcode: '4000' }, null, null);
  at(bne(2026, 12, 26, 1, 0));            // 1am Sat 26 Dec in Brisbane = 11pm Fri 25 Dec in Perth
  t0 = TEXTS.length;
  r = await NS(W);
  check('a Perth venue at 11pm on ITS 25 Dec (Brisbane already 26 Dec): held, no text', r.status === 503 && r.body.held === true && TEXTS.length === t0, r);
  r = await NS(Q);
  check('a Brisbane venue at the same moment (its 26 Dec, not listed): sends (hours and weekends are not this rule)', r.status === 200 && TEXTS.length === t0 + 1, r);

  section('3. An open date: sends as today');
  fresh('2026-12-25,2026-12-26');
  at(bne(2026, 12, 22, 10, 0));
  var O1 = await prospect({ name: 'Open Weekday Hotel' }, null, null);
  var O2 = await prospect({ name: 'Open Saturday Hotel' }, null, null);
  var O3 = await prospect({ name: 'Open Evening Hotel' }, null, null);
  t0 = TEXTS.length;
  at(bne(2026, 12, 23, 10, 0));
  r = await NS(O1);
  check('Wed 23 Dec 10am: sent', r.status === 200 && r.body.ok === true && TEXTS.length === t0 + 1, r);
  at(bne(2026, 12, 19, 10, 0));
  r = await NS(O2);
  check('Sat 19 Dec (a weekend, not listed): sent, as before (this route never checked the hours)', r.status === 200 && TEXTS.length === t0 + 2, r);
  at(bne(2026, 12, 23, 21, 0));
  r = await NS(O3);
  check('Wed 23 Dec 9pm (outside the hours, not listed): sent, as before', r.status === 200 && TEXTS.length === t0 + 3, r);

  section('4. No VPA_CLOSED_DATES: unchanged');
  fresh(undefined);
  at(bne(2026, 12, 22, 10, 0));
  var N1 = await prospect({ name: 'Unset Hotel' }, null, null);
  var N2 = await prospect({ name: 'Empty Hotel' }, null, null);
  at(XMAS);
  t0 = TEXTS.length;
  r = await NS(N1);
  check('unset: 25 Dec sends, as today', r.status === 200 && r.body.ok === true && TEXTS.length === t0 + 1, r);
  ENV.VPA_CLOSED_DATES = '';
  r = await NS(N2);
  check('set to empty: 25 Dec sends, as today', r.status === 200 && TEXTS.length === t0 + 2, r);

  section('5. The never path (day30 / day60): unchanged');
  fresh('2026-12-25');
  ENV.VPA_PROSPECT_PROCESS = '1';
  at(bne(2026, 12, 22, 10, 0));
  var V = await prospect({ name: 'Never Thirty Hotel' }, null, null);
  V.row().created_at = new Date(bne(2026, 12, 22, 10, 0) - 30 * 86400000 - 3600000).toISOString();
  at(XMAS);
  t0 = TEXTS.length;
  r = await call('/autopilot/prospect/nudge-sms', { venue_id: V.v.id, step: 'day30', text: S30 }, AP);
  check('day30 on 25 Dec: vpaNeverClaim\'s own answer, word for word (503 held "Outside the send window at the venue."), no text',
    r.status === 503 && r.body.held === true && r.body.error === 'Outside the send window at the venue. Nothing was sent; it stays queued.' && TEXTS.length === t0, r);
  at(bne(2026, 12, 24, 10, 0));
  r = await call('/autopilot/prospect/nudge-sms', { venue_id: V.v.id, step: 'day30', text: S30 }, AP);
  check('day30 on Thu 24 Dec 10am: sent', r.status === 200 && TEXTS.length === t0 + 1, r);
  at(bne(2026, 12, 24, 21, 0));
  r = await call('/autopilot/prospect/nudge-sms', { venue_id: V.v.id, step: 'day60', text: S30 }, AP);
  check('day60 at 9pm on an open date: still held by the window (the never path keeps its hours)', r.status === 503 && r.body.held === true && TEXTS.length === t0 + 1, r);
  unpin();

  if (badCount()) throw new Error('nudge-sms closed date: ' + badCount() + ' of ' + ran + ' failed');
  print(''); print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
