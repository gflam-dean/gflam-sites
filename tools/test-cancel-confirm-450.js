/* ROW 450 (Jobs, Tue 15 Dec 2026): ONE CANCEL CONFIRMATION FOR EVERY CANCEL, behind CANCEL_CONFIRM_EMAIL.

   What is held here, running the REAL billing Worker (tools/rig-billing-worker.js) through its REAL router on a fake clock.
   Nothing is sent anywhere: Resend and the database are the rig's fakes. No address is printed.
     A. The switch: absent, 'off', 'On ' or '1' is OFF, and OFF is today: a free month cancelled with no card gets no email,
        and the paid confirmation goes exactly as before (no sign-off, the old foot, every press).
     B. ON, a free month (the cancel link and Your account): ONE email to the venue, in the page's own words, the undo button
        while the month lasts, signed by the account manager else the team (never Dean), the one help line, the landline only,
        lowercase venueplay, no dash, no "free", no day count.
     C. ONCE PER CANCELLATION: a second POST, a second press, two at once: one email. Undo then cancel again: a second.
     D. Never to a test venue or a house venue; a venue that cannot be checked is not sent to; each is written down.
     E. ON, the paid confirmation: once per cancellation, signed, the one help line; test and house venues skipped.
     F. A claim that cannot be written sends nothing; the cancel still happens.

   Run from the repo root:  jsc tools/test-cancel-confirm-450.js */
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
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; AUTH = []; CANCELS = []; RESEND_IDS = 0; SCREEN_ACTORS = []; STORE = [];
  ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  ENV.PROSPECT_AUTOPILOT_KEY = KEY;
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }, { auth_user_id: ACCTS, label: 'Accounts', role: 'accounts' }, { auth_user_id: STAFF, label: 'Helper', role: 'staff' }];
  DB.vp_venues = []; DB.venueplay_founding = []; DB.vp_venue_staff = []; DB.vp_admin_audit = []; DB.vp_venue_settings = []; DB.vp_screens = []; DB.vp_venue_screen = [];
  DB.vp_signin_links = []; DB.vp_prospect_welcomes = []; DB.vp_prospects = [];
}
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
if (typeof AbortController === 'undefined') { AbortController = function () { this.signal = {}; this.abort = function () {}; }; }
if (typeof setTimeout === 'undefined') { setTimeout = function () { return 0; }; clearTimeout = function () {}; }
function lift(src, name) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ': a test that cannot find its subject cannot fail');
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k);
}
var AS = function (who) { return { Authorization: 'Bearer ' + who }; };
var AP = { 'X-Autopilot-Key': KEY };
var BASE = { name: 'Test Charlie Prospect Hotel', first_name: 'Sam', email: 'sam@testcharlie.example', postcode: '2065', entity_type: 'for_profit' };
var NTH = 0;   // every setup a new email: one that already signs in is refused, rightly
function with_(o) { var b = {}; for (var k in BASE) b[k] = BASE[k]; if (NTH++) b.email = 'sam' + NTH + '@testcharlie.example'; for (var k2 in (o || {})) b[k2] = o[k2]; return b; }
function row(name) { var v = DB.vp_venues.filter(function (x) { return x.name === name; })[0]; return v && DB.vp_prospects.filter(function (p) { return p.venue_id === v.id; })[0]; }
var DAY = 86400000;
function age(name, ms) { var r = row(name); r.created_at = new Date(Date.now() - ms).toISOString(); }
async function list(who) { return call('/admin/prospects', {}, AS(who || ADMIN)); }
function find(res, name) { return ((res.body && res.body.prospects) || []).filter(function (p) { return p.name === name; })[0]; }
async function setUp(o, viaAutopilot) { return viaAutopilot ? call('/autopilot/prospect', with_(o), AP) : call('/admin/prospect', with_(o), AS(ADMIN)); }


if (typeof AbortController === 'undefined') { AbortController = function () { this.signal = {}; this.abort = function () {}; }; }
if (typeof setTimeout === 'undefined') { setTimeout = function () { return 0; }; clearTimeout = function () {}; }
ENV.CARD_LINK_SECRET = 'card-link-secret-for-tests-only-0123456789';
var AS = function (who, venue) { var h = { Authorization: 'Bearer ' + who }; if (venue) h['X-VP-Venue'] = venue; return h; };
var NTH = 0;
function base(o) { var b = { name: 'Free Month Hotel ' + (++NTH), first_name: 'Sam', email: 'sam' + NTH + '@freemonth.example', postcode: '4000', entity_type: 'for_profit', send_welcome: false };
  for (var k in (o || {})) b[k] = o[k]; return b; }
async function prospect(o) {
  var r = await call('/admin/prospect', base(o), AS(ADMIN));
  if (r.status !== 200) throw new Error('setup failed ' + JSON.stringify(r.body));
  var v = DB.vp_venues.filter(function (x) { return x.id === r.body.venue.id; })[0];
  var st = DB.vp_venue_staff.filter(function (x) { return x.venue_id === v.id; })[0];
  /* What the real database fills in that the fake one does not: a venue's status defaults to active, and
     migration 127's columns exist (null, and [] for reminders_sent) on every prospect row. */
  if (!v.status) v.status = 'active'; if (!('suspended_reason' in v)) v.suspended_reason = null;
  var pr = DB.vp_prospects.filter(function (p) { return p.venue_id === v.id; })[0];
  ['first_signin_at', 'free_month_ends_at', 'card_choice', 'card_choice_at', 'paused_at', 'cancelled_at'].forEach(function (k) { if (!(k in pr)) pr[k] = null; });
  if (!('offer_rate' in pr)) pr.offer_rate = null; if (!('reminders_sent' in pr)) pr.reminders_sent = [];
  return { v: v, login: st.auth_user_id, row: function () { return DB.vp_prospects.filter(function (p) { return p.venue_id === v.id; })[0]; },
    founding: function () { return DB.venueplay_founding.filter(function (f) { return f.id === v.founding_id; })[0]; } };
}
function bne(y, mo, d, h, mi) { return Date.UTC(y, mo - 1, d, h - 10, mi || 0); }   // a Brisbane wall-clock time as epoch ms
function day(ms) { return vpaBneDay(ms); }
var REM = function () { return sent.filter(function (m) { return /first month|How is venueplay going/.test(m.subject || ''); }); };
async function walk(fromMs, toMs, stepMs) { var out = []; for (var t = fromMs; t <= toMs; t += (stepMs || 3600000)) { var before = sent.length; await vpaProspectReminderSweep(ENV, t); for (var i = before; i < sent.length; i++) out.push({ at: t, msg: sent[i] }); } return out; }

/* ---- the fake clock and the Test Bravo free month ---- */
function withClock(ms, fn) { var real = Date.now; Date.now = function () { return ms; }; return Promise.resolve().then(fn).then(function (r) { Date.now = real; return r; }, function (e) { Date.now = real; throw e; }); }
var SETUP = bne(2026, 11, 2, 9, 0);                    // set up Mon 2 Nov 2026
var FIRST = bne(2026, 11, 6, 10, 0);                   // first sign-in Fri 6 Nov 2026, day 0
var END = vpaFreeMonthEnd(FIRST);                      // Sun 6 Dec 2026 11:59:59pm Brisbane
function dayN(n, h) { return FIRST + n * DAY + ((h || 10) - 10) * 3600000; }
var DEAN = 'No problem at all, and thanks for having a look. There’s no card on your account, so nothing has been charged and nothing will be. You can keep using venueplay until 6 December, then we’ll switch it off and stop the reminders.';
async function bravo(code, signedIn) {
  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2026,OFFER-DEC-2026'; ENV.VPB_SELF_RESTART = '1';
  var P = await withClock(SETUP, function () { return prospect({ name: 'Test Bravo' }); });
  var su = DB.vp_admin_audit.filter(function (a) { return a.action === 'prospect_set_up' && a.target === 'venue:' + P.v.id; })[0];
  if (su) { su.detail = su.detail || {}; su.detail.offer_code = code || 'OFFER-NOV-2026'; }
  if (signedIn !== false) await withClock(FIRST, function () { return call('/account/prospect-start', { venue_id: P.v.id }, AS(P.login, P.v.id)); });
  return P;
}
function rreq(method, qs, bodyTxt) { var h = { origin: 'https://venueplay.com.au', 'content-type': 'application/x-www-form-urlencoded' };
  return { method: method, url: 'https://api.venueplay.com.au/prospect/cancel' + (qs ? '?' + qs : ''), headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } }, text: function () { return Promise.resolve(bodyTxt || ''); } }; }
async function link(P, ms, method, extra) {
  var q = (await vpaProspectCancelLink(ENV, P.v.founding_id)).split('?')[1];
  return withClock(ms, async function () {
    var r = await _d.fetch(method === 'POST' ? rreq('POST', '', q + '&reply=json' + (extra || '')) : rreq('GET', q + '&reply=json'), ENV);
    var b = null; try { b = JSON.parse(r.body); } catch (e) {} return b || {};
  });
}
async function checkoutAt(P, ms) {
  return withClock(ms, async function () {
    stripeCalls.length = 0;
    var tok = await vpaCardToken(ENV, P.v.founding_id);
    var res = await vpaAddCardRedirect({ url: 'https://api.example/add-card?f=' + P.v.founding_id + '&t=' + tok, method: 'GET', headers: { get: function () { return null; } } }, ENV);
    var b = (stripeCalls[0] || {}).body || '';
    return { calls: stripeCalls.length, offer: /line_items%5B0%5D%5Bprice%5D=price_F_M/.test(b), standard: /line_items%5B0%5D%5Bprice%5D=price_S_M/.test(b),
      trial: (/subscription_data%5Btrial_end%5D=(\d+)/.exec(b) || [])[1] || null };
  });
}
function audits(action, vid) { return DB.vp_admin_audit.filter(function (a) { return a.action === action && (!vid || a.target === 'venue:' + vid); }); }
async function hq(P, ms) { var r = await withClock(ms, function () { return call('/admin/prospects', {}, AS(ADMIN)); }); return ((r.body && r.body.prospects) || []).filter(function (p) { return p.venue_id === P.v.id; })[0] || {}; }



/* ---- row 450 helpers ---- */
/* The database stamps created_at with ITS clock; the rig stamps the real one. Row 450 compares created_at with the request's own
   start and with "10 minutes ago", so an audit row here is stamped on the test's fake clock, as the real database would be. */
var clockF = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  if (/\/rest\/v1\/vp_admin_audit(\?|$)/.test(String(url)) && opts && opts.method === 'POST') {
    try { var bb = JSON.parse(opts.body); if (bb && !Array.isArray(bb) && !bb.created_at) { bb.created_at = new Date(Date.now()).toISOString(); opts = Object.assign({}, opts, { body: JSON.stringify(bb) }); } } catch (e) {}
  }
  return clockF(url, opts);
};
async function pubAt(name, signedIn) {
  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2026,OFFER-DEC-2026'; ENV.VPB_SELF_RESTART = '1';
  var P = await withClock(SETUP, function () { return prospect({ name: name }); });
  var su = DB.vp_admin_audit.filter(function (a) { return a.action === 'prospect_set_up' && a.target === 'venue:' + P.v.id; })[0];
  if (su) { su.detail = su.detail || {}; su.detail.offer_code = 'OFFER-NOV-2026'; }
  if (signedIn !== false) await withClock(FIRST, function () { return call('/account/prospect-start', { venue_id: P.v.id }, AS(P.login, P.v.id)); });
  return P;
}
function plainOf(m) { return String((m && m.html) || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' '); }
var CONFIRM_RE = /^Your venueplay cancellation is confirmed/;
function confirms() { return sent.filter(function (m) { return CONFIRM_RE.test(m.subject || ''); }); }
function rows(action, vid) { return DB.vp_admin_audit.filter(function (a) { return a.action === action && (!vid || a.target === 'venue:' + vid); }); }
var AM = null;
vpaAmVenueChoice = async function () { return AM; };
var HARRY = { team_id: 't-harry', display_name: 'Harry Smith', mailboxes: ['harry@venueplay.com.au'] };
var DEANAM = { team_id: 't-dean', display_name: 'Dean Tindale', mailboxes: ['dean@venueplay.com.au'] };
function phoneCount(t) { return (String(t).match(/07 5228 3667/g) || []).length; }
function rules(m) {
  var t = plainOf(m), all = (m.subject || '') + ' ' + t;
  return { noDash: !/[\u2014\u2013]/.test(all), lower: !/VenuePlay|Venueplay/.test(all), noFree: !/\bfree\b/i.test(all),
    noDays: !/\b90\b|\bdays\b/i.test(all), oneLine: phoneCount(t) === 1 && !/press 2/i.test(t) && !/04\d\d ?\d{3} ?\d{3}/.test(t) };
}
async function paidFire(vid, name, ms, endDays, account) {
  return withClock(ms, function () {
    return vpaFireCancelConfirm(ENV, { venueId: vid, name: name, ends: '25 December', account: account || { contact_email: 'owner@paidpub.example' },
      endTs: Math.floor(dayN(5) / 1000) + (endDays || 20) * 86400, timezone: 'Australia/Brisbane', sendState: 'QLD', createdAt: '2026-06-01T00:00:00Z', players: 40 });
  });
}
function paidVenue(name) { var id = newId(); DB.vp_venues.push({ id: id, name: name, slug: name.toLowerCase().replace(/[^a-z]+/g, '-'), status: 'active' }); return id; }

(async function () {
  section('A. The switch: absent, and anything but exactly "on", is OFF (today, to the letter)');
  var offs = [undefined, 'off', '1', 'On', 'true', 'yes'];
  for (var i = 0; i < offs.length; i++) {
    var A = await pubAt('Bodalla Arms');
    if (offs[i] === undefined) delete ENV.CANCEL_CONFIRM_EMAIL; else ENV.CANCEL_CONFIRM_EMAIL = offs[i];
    sent.length = 0;
    await link(A, dayN(5), 'POST');
    check('switch ' + JSON.stringify(offs[i]) + ': a free month cancel on the link sends the venue nothing (HQ alerts only)',
      confirms().length === 0 && sent.length === 2 && !!A.row().cancelled_at && rows('venue_cancel_confirm_claimed', A.v.id).length === 0, sent.map(function (m) { return m.subject; }));
  }
  check('" on " with spaces counts as on (trimmed), the same as MONTHLY_REPORTS', (function () { ENV.CANCEL_CONFIRM_EMAIL = ' on '; var r = vpaCancelConfirmOn(ENV); delete ENV.CANCEL_CONFIRM_EMAIL; return r; })());
  delete ENV.CANCEL_CONFIRM_EMAIL;
  var A2 = await pubAt('Bodalla Arms');
  sent.length = 0;
  await withClock(dayN(5), function () { return call('/account/cancel-venue', { venue_id: A2.v.id }, AS(A2.login, A2.v.id)); });
  check('OFF: Your account\'s free month cancel sends the venue nothing', confirms().length === 0 && !!A2.row().cancelled_at, sent.map(function (m) { return m.subject; }));
  var pv = paidVenue('Paid Pub Off');
  sent.length = 0;
  await paidFire(pv, 'Paid Pub Off', dayN(5));
  await paidFire(pv, 'Paid Pub Off', dayN(5) + 60000);
  var po = confirms();
  check('OFF: the paid confirmation goes as before, on every press (two presses, two emails: today\'s behaviour)', po.length === 2 && po[0].subject === 'Your venueplay cancellation is confirmed - last day 25 December', po.map(function (m) { return m.subject; }));
  /* trial-merge 5h: "as before" now includes email-signoffs (main 1181 (b)): with the switch OFF the email carries that branch's
     sign-off block and the one-help-line venue foot (no "press 2"), and never row 450's own sign-off paragraph. */
  var SIGN450 = 'font-size:15px;line-height:1.6;color:#3a3a44;margin:22px 0 4px';
  check('OFF: the paid confirmation keeps today\'s foot and today\'s sign-off (email-signoffs), never row 450\'s', po.length && /data-vp-signoff="1"/.test(String(po[0].html || '')) && (plainOf(po[0]).match(/Cheers,/g) || []).length === 1 && String(po[0].html || '').indexOf(SIGN450) === -1, plainOf(po[0] || {}).slice(-300));
  check('OFF: its audit row is the old one (venue_cancel_confirm_emailed, no claim)', rows('venue_cancel_confirm_emailed', pv).length === 2 && rows('venue_cancel_confirm_claimed', pv).length === 0);

  section('B. ON: a free month cancelled on the link, day 5 (a real pub, no account manager)');
  var B = await pubAt('Bodalla Arms');
  ENV.CANCEL_CONFIRM_EMAIL = 'on'; AM = null;
  sent.length = 0;
  await link(B, dayN(5), 'POST', '&reason=not_using');
  var b1 = confirms();
  check('ONE email to the venue, subject "Your venueplay cancellation is confirmed"', b1.length === 1 && b1[0].subject === 'Your venueplay cancellation is confirmed', sent.map(function (m) { return m.subject; }));
  var bt = plainOf(b1[0]);
  check('the page\'s own words: cancelled, nothing ever charged, keep using it until 6 December, no more reminders',
    /venueplay for Bodalla Arms is cancelled and nothing was ever charged\. You can keep using it until 6 December, then we.ll switch it off\. You won.t get any more reminders\./.test(bt), bt.slice(0, 500));
  check('the undo while the month lasts: "Undo this cancellation" goes to the cancel link', /Changed your mind\? You can undo this any time before then/.test(bt) && /Undo this cancellation/.test(bt) && /href="[^"]*\/prospect\/cancel\/\?f=[^"]+"[^>]*>Undo this cancellation/.test(b1[0].html), bt.slice(0, 600));
  check('signed "Cheers, the venueplay team" (no account manager)', /Cheers, the venueplay team/.test(bt), bt.slice(-500));
  var r1 = rules(b1[0]);
  check('house rules: no dash, lowercase venueplay, no "free", no day count, ONE help line (07 5228 3667 once, no press 2, no mobile)', r1.noDash && r1.lower && r1.noFree && r1.noDays && r1.oneLine, r1);
  check('to the prospect\'s own address, replies to hello@', b1.length && b1[0].to[0] === B.row().email && b1[0].reply_to === 'hello@venueplay.com.au');
  check('written down: one venue_cancel_confirm_emailed row with its key, accepted 1', rows('venue_cancel_confirm_emailed', B.v.id).length === 1 &&
    rows('venue_cancel_confirm_emailed', B.v.id)[0].detail.accepted.length === 1 && /^free:/.test(rows('venue_cancel_confirm_emailed', B.v.id)[0].detail.cancel_key) &&
    rows('venue_cancel_confirm_claimed', B.v.id).length === 0, rows('venue_cancel_confirm_emailed', B.v.id).map(function (r) { return r.detail; }));

  section('C. Once per cancellation');
  sent.length = 0;
  await link(B, dayN(6), 'POST');
  await link(B, dayN(6), 'GET');
  await withClock(dayN(6), function () { return call('/account/cancel-venue', { venue_id: B.v.id }, AS(B.login, B.v.id)); });
  check('a second POST, opening the link again and a press on Your account: nothing more', confirms().length === 0, sent.map(function (m) { return m.subject; }));
  /* the same cancellation told twice by the code itself (a retried request): the lock, not the route, says no */
  sent.length = 0;
  var again = await withClock(dayN(6), function () { return vpaFireTrialCancelConfirm(ENV, { venue: B.v, prow: B.row(), keepMs: END }); });
  check('the same cancellation fired again directly: the lock refuses it (no email, a duplicate row)', confirms().length === 0 && again.why === 'already' &&
    rows('venue_cancel_confirm_duplicate', B.v.id).length === 1, again);
  sent.length = 0;
  var two = await withClock(dayN(6), function () { B.row().cancelled_at = null; return Promise.all([
    vpaFireTrialCancelConfirm(ENV, { venue: B.v, prow: B.row(), keepMs: END }), vpaFireTrialCancelConfirm(ENV, { venue: B.v, prow: B.row(), keepMs: END })]); });
  check('two at the same instant for the same cancellation: none (it was already told)', confirms().length === 0, two);
  B.row().cancelled_at = new Date(dayN(5)).toISOString();
  sent.length = 0;
  await link(B, dayN(7), 'POST', '&action=resume');
  await link(B, dayN(8), 'POST');
  var c2 = confirms();
  check('undo, then cancel again: a NEW cancellation, told once more', c2.length === 1 && rows('venue_cancel_confirm_emailed', B.v.id).length === 2, sent.map(function (m) { return m.subject; }));
  var C = await pubAt('Coolangatta Tavern');
  ENV.CANCEL_CONFIRM_EMAIL = 'on';
  sent.length = 0;
  var both = await withClock(dayN(5), function () { return Promise.all([
    vpaFireTrialCancelConfirm(ENV, { venue: C.v, prow: C.row(), keepMs: END }), vpaFireTrialCancelConfirm(ENV, { venue: C.v, prow: C.row(), keepMs: END })]); });
  check('two fired at the same instant for a NEW cancellation: exactly one email', confirms().length === 1 && rows('venue_cancel_confirm_emailed', C.v.id).length === 1 &&
    rows('venue_cancel_confirm_duplicate', C.v.id).length === 1, both);

  section('B2. Never signed in: off now, and Your account (with an account manager)');
  var E = await pubAt('Esk Hotel', false);
  ENV.CANCEL_CONFIRM_EMAIL = 'on'; AM = HARRY;
  sent.length = 0;
  await link(E, bne(2026, 11, 11, 11, 42), 'POST');
  var e1 = confirms(), et = plainOf(e1[0]);
  check('one email: cancelled, nothing ever charged, "you will not hear from us about it again", "just call us", no undo button',
    e1.length === 1 && /venueplay for Esk Hotel is cancelled\. Nothing was ever charged, and you will not hear from us about it again\./.test(et) &&
    /If you change your mind, just call us\./.test(et) && !/Undo this cancellation/.test(et), et.slice(0, 400));
  check('signed by the account manager\'s FIRST name: "Cheers, Harry, the venueplay team"', /Cheers, Harry the venueplay team/.test(et) && !/Smith/.test(et), et.slice(-400));
  check('house rules hold here too', (function () { var r = rules(e1[0]); return r.noDash && r.lower && r.noFree && r.noDays && r.oneLine; })(), rules(e1[0] || {}));
  var D = await pubAt('Dalby Club');
  ENV.CANCEL_CONFIRM_EMAIL = 'on'; AM = DEANAM;
  sent.length = 0;
  await withClock(dayN(5), function () { return call('/account/cancel-venue', { venue_id: D.v.id, reason: 'expensive' }, AS(D.login, D.v.id)); });
  await withClock(dayN(5), function () { return call('/account/cancel-venue', { venue_id: D.v.id }, AS(D.login, D.v.id)); });
  var d1 = confirms(), dt = plainOf(d1[0]);
  check('Your account: one email for two presses, with the end date', d1.length === 1 && /until 6 December/.test(dt), sent.map(function (m) { return m.subject; }));
  check('an account manager who is Dean: signed by the team, never Dean', /Cheers, the venueplay team/.test(dt) && !/Dean/.test(dt), dt.slice(-300));
  AM = null;

  section('D. Never to a test venue or a house venue, and never on a doubt');
  var T1 = await pubAt('Test Bravo');
  ENV.CANCEL_CONFIRM_EMAIL = 'on';
  sent.length = 0;
  await link(T1, dayN(5), 'POST');
  check('a test venue (name "Test ..."): no email, a skipped row says "test", the cancel and HQ alerts still happen', confirms().length === 0 && sent.length === 2 &&
    rows('venue_cancel_confirm_skipped', T1.v.id).length === 1 && rows('venue_cancel_confirm_skipped', T1.v.id)[0].detail.why === 'test' && !!T1.row().cancelled_at, sent.map(function (m) { return m.subject; }));
  var T2 = await pubAt('Gympie Bowls');
  ENV.CANCEL_CONFIRM_EMAIL = 'on';
  DB.vp_admin_audit.push({ id: newId(), action: 'venue_marked_test', target: 'venue:' + T2.v.id, created_at: new Date(SETUP).toISOString() });
  sent.length = 0;
  await link(T2, dayN(5), 'POST');
  check('a venue marked test in HQ: no email, "test"', confirms().length === 0 && rows('venue_cancel_confirm_skipped', T2.v.id)[0].detail.why === 'test');
  var H = await pubAt('Hervey Bay RSL');
  ENV.CANCEL_CONFIRM_EMAIL = 'on';
  DB.vp_admin_audit.push({ id: newId(), action: 'venue_marked_house', target: 'venue:' + H.v.id, created_at: new Date(SETUP).toISOString() });
  sent.length = 0;
  await link(H, dayN(5), 'POST');
  check('a house venue (ours): no email, "house"', confirms().length === 0 && rows('venue_cancel_confirm_skipped', H.v.id).length === 1 && rows('venue_cancel_confirm_skipped', H.v.id)[0].detail.why === 'house');
  var U2 = await pubAt('Ipswich Arms');
  ENV.CANCEL_CONFIRM_EMAIL = 'on';
  var rf0 = globalThis.fetch;
  globalThis.fetch = function (url, opts) {   /* only the test/house marks read fails */
    if (/vp_admin_audit\?action=in\.\(venue_marked_test/.test(String(url))) return Promise.resolve({ ok: false, status: 503, text: function () { return Promise.resolve('blip'); }, json: function () { return Promise.resolve({}); } });
    return rf0(url, opts);
  };
  sent.length = 0;
  await link(U2, dayN(5), 'POST');
  globalThis.fetch = rf0;
  check('the test/house marks cannot be read: nothing sent, "unchecked" written down, the cancel still done', confirms().length === 0 &&
    rows('venue_cancel_confirm_skipped', U2.v.id).length === 1 && rows('venue_cancel_confirm_skipped', U2.v.id)[0].detail.why === 'unchecked' && !!U2.row().cancelled_at);

  section('E. ON: the paid confirmation');
  ENV.CANCEL_CONFIRM_EMAIL = 'on'; AM = HARRY;
  var pp = paidVenue('Paid Pub On');
  sent.length = 0;
  await paidFire(pp, 'Paid Pub On', dayN(5));
  await paidFire(pp, 'Paid Pub On', dayN(5) + 60000);
  var pe = confirms(), pt = plainOf(pe[0]);
  check('two presses on one cancellation: ONE email, the same subject and words as today', pe.length === 1 && pe[0].subject === 'Your venueplay cancellation is confirmed - last day 25 December' &&
    /Your account stays on until midnight on/.test(pt), pe.map(function (m) { return m.subject; }));
  check('signed by the account manager, and the ONE help line foot (no "press 2")', /Cheers, Harry the venueplay team/.test(pt) && (pt.match(/Cheers,/g) || []).length === 1 && (function () { var r = rules(pe[0]); return r.oneLine && r.noDash && r.lower && r.noDays; })(), pt.slice(-400));
  check('written down once: emailed with a paid: key, plus one duplicate', rows('venue_cancel_confirm_emailed', pp).length === 1 && /^paid:/.test(rows('venue_cancel_confirm_emailed', pp)[0].detail.cancel_key) &&
    rows('venue_cancel_confirm_duplicate', pp).length === 1);
  /* A LATER PRESS THAT DRAWS A LOWER ID (review of row 450: a uuid id need not grow with time). The claim that sent first
     carries the HIGHEST id here; a new press for the same cancellation must still lose to it, because it is older. */
  var pz = paidVenue('Paid Pub Uuid');
  var zKey = 'paid:' + String(Math.floor(dayN(5) / 1000) + 20 * 86400) + ':0';
  DB.vp_admin_audit.push({ id: 'ffffffff-ffff-ffff-ffff-ffffffffffff', action: 'venue_cancel_confirm_emailed', target: 'venue:' + pz, actor_label: 'system',
    created_at: new Date(dayN(5) - 3600000).toISOString(), detail: { cancel_key: zKey, accepted: ['owner@paidpub.example'], refused: [] } });
  sent.length = 0;
  await paidFire(pz, 'Paid Pub Uuid', dayN(5));
  check('a later press whose claim has a LOWER id than the one that already sent: no second email (the earliest claim wins)',
    confirms().length === 0 && rows('venue_cancel_confirm_duplicate', pz).length === 1, sent.map(function (m) { return m.subject; }));
  DB.vp_admin_audit.push({ id: newId(), action: 'venue_cancel_undone', target: 'venue:' + pp, created_at: new Date(dayN(6)).toISOString() });
  sent.length = 0;
  await paidFire(pp, 'Paid Pub On', dayN(5) + 120000);
  check('undone and cancelled again: told once more', confirms().length === 1);
  var pt2 = paidVenue('Test Paid Pub');
  sent.length = 0;
  await paidFire(pt2, 'Test Paid Pub', dayN(5));
  check('a paid test venue: no email, skipped "test"', confirms().length === 0 && rows('venue_cancel_confirm_skipped', pt2)[0].detail.why === 'test');
  var ph = paidVenue('Paid House Pub');
  DB.vp_admin_audit.push({ id: newId(), action: 'venue_marked_house', target: 'venue:' + ph, created_at: new Date(SETUP).toISOString() });
  sent.length = 0;
  await paidFire(ph, 'Paid House Pub', dayN(5));
  check('a paid house venue: no email, skipped "house"', confirms().length === 0 && rows('venue_cancel_confirm_skipped', ph)[0].detail.why === 'house');
  AM = null;

  section('F. A claim that cannot be written sends nothing; the cancel still happens');
  var G = await pubAt('Goondiwindi Hotel');
  ENV.CANCEL_CONFIRM_EMAIL = 'on';
  var realFetch = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    if (/\/rest\/v1\/vp_admin_audit/.test(String(url)) && opts && opts.method === 'POST' && /venue_cancel_confirm_claimed/.test(opts.body || '')) return Promise.resolve({ ok: false, status: 503, text: function () { return Promise.resolve('blip'); }, json: function () { return Promise.resolve({}); } });
    return realFetch(url, opts);
  };
  sent.length = 0;
  var fr = await link(G, dayN(5), 'POST');
  globalThis.fetch = realFetch;
  check('claim refused by the database: no email, the page still says done, the cancel written', confirms().length === 0 && fr.state === 'done' && !!G.row().cancelled_at, sent.map(function (m) { return m.subject; }));
  var pf = paidVenue('Paid Pub Fault');
  globalThis.fetch = function (url, opts) {
    if (/\/rest\/v1\/vp_admin_audit/.test(String(url)) && opts && opts.method === 'POST' && /venue_cancel_confirm_claimed/.test(opts.body || '')) return Promise.resolve({ ok: false, status: 503, text: function () { return Promise.resolve('blip'); }, json: function () { return Promise.resolve({}); } });
    return realFetch(url, opts);
  };
  sent.length = 0;
  await paidFire(pf, 'Paid Pub Fault', dayN(5));
  globalThis.fetch = realFetch;
  check('paid: claim refused, no email', confirms().length === 0);

  section('G. With migration 256 (its unique index modelled here): the database refuses a second claim, and that is "already sent"');
  var realF = globalThis.fetch, IDX_ON = false, IDX_REFUSED = 0;
  var LOCKED = ['venue_cancel_confirm_claimed', 'venue_cancel_confirm_emailed', 'venue_cancel_confirm_NOT_emailed'];
  globalThis.fetch = function (url, opts) {   /* exactly the index in venueplay-256-cancel-confirm-once.sql */
    if (IDX_ON && /\/rest\/v1\/vp_admin_audit(\?|$)/.test(String(url)) && opts && opts.method === 'POST') {
      var b0 = JSON.parse(opts.body), k0 = b0 && b0.detail && b0.detail.cancel_key;
      if (k0 != null && LOCKED.indexOf(b0.action) !== -1 && DB.vp_admin_audit.some(function (r) { return r.target === b0.target && LOCKED.indexOf(r.action) !== -1 && r.detail && r.detail.cancel_key === k0; })) {
        IDX_REFUSED++;
        return Promise.resolve({ ok: false, status: 409, text: function () { return Promise.resolve('{"code":"23505","details":"Key (target, (detail ->> \'cancel_key\'::text)) already exists.","hint":null,"message":"duplicate key value violates unique constraint \"vp_admin_audit_cancel_confirm_once\""}'); }, json: function () { return Promise.resolve({}); } });
      }
    }
    return realF(url, opts);
  };
  function hqAlerts() { return sent.filter(function (m) { return /confirmation NOT sent/.test(m.subject || ''); }); }
  var SQL256 = readFile('venueplay-backend/supabase/venueplay-256-cancel-confirm-once.sql');
  var idx = /create unique index if not exists vp_admin_audit_cancel_confirm_once\s+on public\.vp_admin_audit \(target, \(detail->>'cancel_key'\)\)\s+where action in \(([^)]*)\)\s+and \(detail->>'cancel_key'\) is not null;/.exec(SQL256);
  var idxActs = idx ? idx[1].split(',').map(function (x) { return x.trim().replace(/^'|'$/g, ''); }).sort().join(',') : '';
  check('migration 256 is the index modelled here: unique on (target, cancel_key) over exactly the claimed / emailed / NOT_emailed rows',
    idxActs === LOCKED.slice().sort().join(',') && /-- VP-STAGING-GUARD-END\nset lock_timeout = '3s';/.test(SQL256) && /\nreset lock_timeout;\n/.test(SQL256), idxActs);
  IDX_ON = true; ENV.CANCEL_CONFIRM_EMAIL = 'on'; AM = null;
  var gi = paidVenue('Index Pub');
  sent.length = 0; IDX_REFUSED = 0;
  await paidFire(gi, 'Index Pub', dayN(5));
  await paidFire(gi, 'Index Pub', dayN(5) + 60000);
  check('a second press: the index refuses the claim, no second email, NO duplicate row written, no HQ alert', confirms().length === 1 && IDX_REFUSED === 1 &&
    rows('venue_cancel_confirm_duplicate', gi).length === 0 && rows('venue_cancel_confirm_emailed', gi).length === 1 && hqAlerts().length === 0, [IDX_REFUSED, sent.map(function (m) { return m.subject; })]);
  var gz = paidVenue('Index Uuid Pub');
  DB.vp_admin_audit.push({ id: 'ffffffff-ffff-ffff-ffff-fffffffffff0', action: 'venue_cancel_confirm_emailed', target: 'venue:' + gz, actor_label: 'system',
    created_at: new Date(dayN(5) - 3600000).toISOString(), detail: { cancel_key: zKey, accepted: ['owner@paidpub.example'], refused: [] } });
  sent.length = 0;
  await paidFire(gz, 'Index Uuid Pub', dayN(5));
  check('a later press with a lower id: refused by the index, no email', confirms().length === 0 && hqAlerts().length === 0);
  var gc = paidVenue('Index Twin Pub');
  sent.length = 0; IDX_REFUSED = 0;
  await withClock(dayN(5), function () { return Promise.all([paidFire(gc, 'Index Twin Pub', dayN(5)), paidFire(gc, 'Index Twin Pub', dayN(5))]); });
  check('two presses at the same instant: exactly one email, one refused', confirms().length === 1 && IDX_REFUSED === 1 && hqAlerts().length === 0, [IDX_REFUSED, confirms().length]);
  var GI = await pubAt('Index Hotel');
  ENV.CANCEL_CONFIRM_EMAIL = 'on';
  sent.length = 0; IDX_REFUSED = 0;
  await withClock(dayN(5), function () { return Promise.all([
    vpaFireTrialCancelConfirm(ENV, { venue: GI.v, prow: GI.row(), keepMs: END }), vpaFireTrialCancelConfirm(ENV, { venue: GI.v, prow: GI.row(), keepMs: END })]); });
  check('free month, two at once: one email, one refused', confirms().length === 1 && IDX_REFUSED === 1 && hqAlerts().length === 0);
  IDX_ON = false; globalThis.fetch = realF;

  section('H. Never silence: a check of ours that fails gets an audit row AND an HQ alert; a test venue or "already" does not');
  ENV.CANCEL_CONFIRM_EMAIL = 'on';
  function failing(re) { globalThis.fetch = function (url, opts) { if (re(String(url), opts || {})) return Promise.resolve({ ok: false, status: 503, text: function () { return Promise.resolve('blip'); }, json: function () { return Promise.resolve({}); } }); return realF(url, opts); }; }
  var h1 = paidVenue('Unchecked Paid Pub');
  failing(function (u) { return /vp_admin_audit\?action=in\.\(venue_marked_test/.test(u); });
  sent.length = 0;
  await paidFire(h1, 'Unchecked Paid Pub', dayN(5));
  globalThis.fetch = realF;
  check('paid, the test/house check cannot be read: no venue email, ONE alert to hello@ naming the venue, an unsent row',
    confirms().length === 0 && hqAlerts().length === 1 && hqAlerts()[0].to[0] === 'hello@venueplay.com.au' && /Unchecked Paid Pub/.test(hqAlerts()[0].subject) &&
    rows('venue_cancel_confirm_unsent', h1).length === 1, sent.map(function (m) { return m.subject; }));
  var h2 = paidVenue('History Paid Pub');
  failing(function (u) { return /vp_admin_audit\?target=eq\.[^&]*&action=eq\.venue_cancel_undone/.test(u); });
  sent.length = 0;
  await paidFire(h2, 'History Paid Pub', dayN(5));
  globalThis.fetch = realF;
  check('paid, the cancel history (undo count) cannot be read: no venue email, an alert, an unsent row', confirms().length === 0 && hqAlerts().length === 1 && rows('venue_cancel_confirm_unsent', h2).length === 1, sent.map(function (m) { return m.subject; }));
  var h3 = paidVenue('Lock Paid Pub');
  failing(function (u, o) { return /\/rest\/v1\/vp_admin_audit/.test(u) && o.method === 'POST' && /venue_cancel_confirm_claimed/.test(o.body || ''); });
  sent.length = 0;
  await paidFire(h3, 'Lock Paid Pub', dayN(5));
  globalThis.fetch = realF;
  check('paid, the lock cannot be written (not a duplicate): no venue email, an alert', confirms().length === 0 && hqAlerts().length === 1, sent.map(function (m) { return m.subject; }));
  var h4 = paidVenue('Readback Paid Pub');
  failing(function (u) { return /vp_admin_audit\?target=eq\.[^&]*&action=in\.\(venue_cancel_confirm_claimed/.test(u); });
  sent.length = 0;
  await paidFire(h4, 'Readback Paid Pub', dayN(5));
  globalThis.fetch = realF;
  check('paid, the lock cannot be read back: no venue email, an alert, and the claim is let go (unsent, out of the locked set)', confirms().length === 0 && hqAlerts().length === 1 &&
    rows('venue_cancel_confirm_claimed', h4).length === 0 && rows('venue_cancel_confirm_unsent', h4).length >= 1, sent.map(function (m) { return m.subject; }));
  sent.length = 0;
  await paidFire(h4, 'Readback Paid Pub', dayN(5) + 60000);
  check('and a later press for that cancellation can still send it', confirms().length === 1);
  var HF = await pubAt('History Free Hotel');
  ENV.CANCEL_CONFIRM_EMAIL = 'on';
  failing(function (u) { return /action=eq\.prospect_cancel_undone/.test(u); });
  sent.length = 0;
  await link(HF, dayN(5), 'POST');
  globalThis.fetch = realF;
  check('free month, the cancel history cannot be read: no venue email, an alert', confirms().length === 0 && hqAlerts().length === 1, sent.map(function (m) { return m.subject; }));
  var h5 = paidVenue('Test Alert Pub');
  sent.length = 0;
  await paidFire(h5, 'Test Alert Pub', dayN(5));
  await paidFire(h5, 'Test Alert Pub', dayN(5));
  check('a test venue, and a second press: no alert (they are not faults)', hqAlerts().length === 0);
  delete ENV.CANCEL_CONFIRM_EMAIL;

  section('I. Paid, through the real route: POST /account/cancel-venue (Stripe faked)');
  var SUBEND = Math.floor(dayN(5) / 1000) + 20 * 86400;
  var SUB = { id: 'sub_450', status: 'active', customer: 'cus_450', current_period_end: SUBEND, current_period_start: SUBEND - 30 * 86400,
    items: { data: [{ id: 'si_450', price: { id: 'price_S_M', unit_amount: 300 }, quantity: 20 }] } };
  function stripeOn() { globalThis.fetch = function (url, opts) { var u = String(url);
    if (u.indexOf('api.stripe.com/v1/') === -1) return realF(url, opts);
    var p0 = u.split('api.stripe.com/v1/')[1];
    if (/^subscriptions\/sub_450/.test(p0)) { if (opts && opts.method === 'POST' && /cancel_at_period_end=true/.test(String(opts.body))) SUB.cancel_at_period_end = true; return RS(200, SUB); }
    return RS(200, { id: 'x_450' }); }; }
  function paidRoute(name) {
    world();
    var owner = U(450 + (++NTH)), fid = U(4500 + NTH), vid = U(45000 + NTH);
    DB.venueplay_founding.push({ id: fid, plan: 'monthly', status: 'card_on_file', stripe_customer_id: 'cus_450', stripe_subscription_id: 'sub_450', contact_email: 'owner' + NTH + '@routepub.example', max_seats: 20 });
    DB.vp_venues.push({ id: vid, name: name, founding_id: fid, group_id: null, max_players: 20, status: 'active', suspended_reason: null, slug: name.toLowerCase().replace(/[^a-z]+/g, '-'),
      cancel_at_period_end: false, timezone: 'Australia/Brisbane', postcode: '4000', created_at: '2026-06-01T00:00:00.000Z' });
    DB.vp_venue_staff.push({ auth_user_id: owner, venue_id: vid, role: 'owner', permissions: null });
    return { owner: owner, vid: vid, v: DB.vp_venues.filter(function (x) { return x.id === vid; })[0] };
  }
  stripeOn();
  var R1 = paidRoute('Route Pub');
  ENV.CANCEL_CONFIRM_EMAIL = 'on'; AM = HARRY;
  sent.length = 0;
  var rc1 = await withClock(dayN(5), function () { return call('/account/cancel-venue', { venue_id: R1.vid, reason: 'expensive' }, AS(R1.owner, R1.vid)); });
  var rc2 = await withClock(dayN(5) + 60000, function () { return call('/account/cancel-venue', { venue_id: R1.vid }, AS(R1.owner, R1.vid)); });
  var ri = confirms(), rt = plainOf(ri[0]);
  check('the owner presses Cancel twice: both answers ok, ONE confirmation to the account, signed by Harry, the one help line',
    rc1.status === 200 && rc2.status === 200 && ri.length === 1 && /Cheers, Harry the venueplay team/.test(rt) && rules(ri[0]).oneLine && /stays on until midnight on/.test(rt),
    [rc1.status, rc1.body, rc2.status, sent.map(function (m) { return m.subject; })]);
  sent.length = 0;
  await withClock(dayN(6), function () { return call('/account/cancel-venue', { venue_id: R1.vid, undo: true }, AS(R1.owner, R1.vid)); });
  await withClock(dayN(7), function () { return call('/account/cancel-venue', { venue_id: R1.vid }, AS(R1.owner, R1.vid)); });
  check('Keep it (undo), then Cancel again: one more confirmation (a new cancellation)', confirms().length === 1, sent.map(function (m) { return m.subject; }));
  var R2 = paidRoute('Test Route Pub');
  ENV.CANCEL_CONFIRM_EMAIL = 'on';
  sent.length = 0;
  await withClock(dayN(5), function () { return call('/account/cancel-venue', { venue_id: R2.vid }, AS(R2.owner, R2.vid)); });
  check('a test venue through the route: no confirmation, the cancel still done', confirms().length === 0 && R2.v.cancel_at_period_end === true, sent.map(function (m) { return m.subject; }));
  var R3 = paidRoute('Route Pub Off');
  delete ENV.CANCEL_CONFIRM_EMAIL;
  sent.length = 0;
  await withClock(dayN(5), function () { return call('/account/cancel-venue', { venue_id: R3.vid }, AS(R3.owner, R3.vid)); });
  await withClock(dayN(5) + 60000, function () { return call('/account/cancel-venue', { venue_id: R3.vid }, AS(R3.owner, R3.vid)); });
  check('OFF through the route: as today, a confirmation on each press, today\'s sign-off (email-signoffs), not row 450\'s', confirms().length === 2 && /data-vp-signoff="1"/.test(String(confirms()[0].html || '')) && String(confirms()[0].html || '').indexOf(SIGN450) === -1, sent.map(function (m) { return m.subject; }));

  section('J. Paid, the last days: the goodbye goes instead of the confirmation, once');
  SUB.current_period_end = Math.floor(dayN(5) / 1000) + 1 * 86400 + 6 * 3600;
  var R4 = paidRoute('Last Days Pub');
  ENV.CANCEL_CONFIRM_EMAIL = 'on'; AM = null;
  sent.length = 0;
  await withClock(dayN(5), function () { return call('/account/cancel-venue', { venue_id: R4.vid }, AS(R4.owner, R4.vid)); });
  await withClock(dayN(5) + 60000, function () { return call('/account/cancel-venue', { venue_id: R4.vid }, AS(R4.owner, R4.vid)); });
  var gb = sent.filter(function (m) { return /is your last day on venueplay$/.test(m.subject || ''); });
  check('one goodbye ("... is your last day on venueplay"), no confirmation, for two presses', gb.length === 1 && confirms().length === 0, sent.map(function (m) { return m.subject; }));
  check('the last-day lock is written (the hourly sweep will not send it again) and the row 450 row records the goodbye',
    rows('venue_last_day_emailed', R4.vid).length === 1 && rows('venue_cancel_confirm_emailed', R4.vid).length === 1 && rows('venue_cancel_confirm_emailed', R4.vid)[0].detail.goodbye === true,
    DB.vp_admin_audit.filter(function (a) { return a.target === 'venue:' + R4.vid; }).map(function (a) { return a.action; }));
  globalThis.fetch = realF;
  delete ENV.CANCEL_CONFIRM_EMAIL; AM = null;

  section('K. No address on file: nothing to send to, so HQ is told (and the claim is let go)');
  ENV.CANCEL_CONFIRM_EMAIL = 'on';
  var k1 = paidVenue('No Address Pub');
  sent.length = 0;
  await paidFire(k1, 'No Address Pub', dayN(5), 20, { contact_email: '' });
  check('paid, no address: no venue email, ONE HQ alert naming the venue, an unsent row, no claim left holding the key',
    confirms().length === 0 && hqAlerts().length === 1 && /No Address Pub/.test(hqAlerts()[0].subject) && /no email address on file/.test(plainOf(hqAlerts()[0])) &&
    rows('venue_cancel_confirm_claimed', k1).length === 0 && rows('venue_cancel_confirm_emailed', k1).length === 0, sent.map(function (m) { return m.subject; }));
  sent.length = 0;
  await paidFire(k1, 'No Address Pub', dayN(5) + 60000, 20, { contact_email: 'found@noaddress.example' });
  check('an address added and pressed again: the confirmation can still go (once)', confirms().length === 1);
  var KF = await pubAt('No Address Hotel');
  ENV.CANCEL_CONFIRM_EMAIL = 'on';
  KF.row().email = ''; DB.vp_venue_staff = DB.vp_venue_staff.filter(function (x) { return x.venue_id !== KF.v.id; });
  sent.length = 0;
  await withClock(dayN(5), function () { return vpaFireTrialCancelConfirm(ENV, { venue: KF.v, prow: KF.row(), keepMs: END, account: { contact_email: '' }, fresh: true, startMs: dayN(5) }); });
  check('free month, no address: no venue email, an HQ alert', confirms().length === 0 && hqAlerts().length === 1 && rows('venue_cancel_confirm_unsent', KF.v.id).length >= 1, sent.map(function (m) { return m.subject; }));

  section('L. A send that died part way: a claim over 10 minutes old with no sent mark is taken over ONCE');
  ENV.CANCEL_CONFIRM_EMAIL = 'on';
  function stuck(vid, ageMin, label) {
    var r = { id: newId(), action: 'venue_cancel_confirm_claimed', target: 'venue:' + vid, actor_label: label || 'system',
      created_at: new Date(dayN(5) - ageMin * 60000).toISOString(), detail: { cancel_key: zKey, accepted: null } };
    DB.vp_admin_audit.push(r); return r;
  }
  var l1 = paidVenue('Stale Claim Pub'), st1 = stuck(l1, 11);
  sent.length = 0;
  await paidFire(l1, 'Stale Claim Pub', dayN(5));
  check('11 minutes old: taken over, ONE email, the old row becomes the sent record (marked re-claimed), no HQ alert',
    confirms().length === 1 && st1.action === 'venue_cancel_confirm_emailed' && st1.actor_label === 'system (re-claimed)' && !!st1.detail.reclaimed && hqAlerts().length === 0,
    [st1.action, st1.actor_label, sent.map(function (m) { return m.subject; })]);
  sent.length = 0;
  await paidFire(l1, 'Stale Claim Pub', dayN(5) + 60000);
  check('pressed again after: nothing more', confirms().length === 0);
  var l2 = paidVenue('Fresh Claim Pub'), st2 = stuck(l2, 5);
  sent.length = 0;
  await paidFire(l2, 'Fresh Claim Pub', dayN(5));
  check('5 minutes old (may still be sending): not taken over, no email, no alert', confirms().length === 0 && st2.action === 'venue_cancel_confirm_claimed' && hqAlerts().length === 0);
  var l3 = paidVenue('Twice Stuck Pub'), st3 = stuck(l3, 30, 'system (re-claimed)');
  sent.length = 0;
  await paidFire(l3, 'Twice Stuck Pub', dayN(5));
  check('stuck again after its one take-over: not sent a third way, HQ told instead', confirms().length === 0 && hqAlerts().length === 1 && /stopped part way/.test(plainOf(hqAlerts()[0])), sent.map(function (m) { return m.subject; }));
  var l4 = paidVenue('Two Takers Pub'), st4 = stuck(l4, 11);
  sent.length = 0;
  await withClock(dayN(5), function () { return Promise.all([paidFire(l4, 'Two Takers Pub', dayN(5)), paidFire(l4, 'Two Takers Pub', dayN(5))]); });
  check('two presses race to take the same stale claim: exactly one email', confirms().length === 1, sent.map(function (m) { return m.subject; }));
  /* Another Worker takes the stale claim between our read of it and our PATCH: our PATCH then matches nothing, and the row
     carries THEIR token. We must not send (they are sending). */
  var l6 = paidVenue('Beaten Taker Pub'), st6 = stuck(l6, 11), beatF = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    if (opts && opts.method === 'PATCH' && /vp_admin_audit\?id=eq\./.test(String(url)) && /actor_label=eq\.system/.test(String(url)) && st6.actor_label === 'system') {
      st6.actor_label = 'system (re-claimed)'; st6.detail = Object.assign({}, st6.detail, { reclaimed: 'reclaim-the-other-worker' });
    }
    return beatF(url, opts);
  };
  sent.length = 0;
  await paidFire(l6, 'Beaten Taker Pub', dayN(5));
  globalThis.fetch = beatF;
  check('another Worker took the stale claim first: we see its token on the row and do not send', confirms().length === 0 && st6.detail.reclaimed === 'reclaim-the-other-worker', sent.map(function (m) { return m.subject; }));
  /* The read-back after a take-over fails: not "someone else has it" (that would be silence for good): HQ is told. */
  var l7 = paidVenue('Readback Taker Pub'), st7 = stuck(l7, 11);
  failing(function (u, o) { return (o.method || 'GET') === 'GET' && /vp_admin_audit\?id=eq\.[^&]+&select=id,action,detail/.test(u); });
  sent.length = 0;
  await paidFire(l7, 'Readback Taker Pub', dayN(5));
  globalThis.fetch = realF;
  check('a take-over whose read-back fails: no venue email, ONE HQ alert', confirms().length === 0 && hqAlerts().length === 1, sent.map(function (m) { return m.subject; }));
  /* The email went but its sent mark cannot be saved (twice): HQ is told, so a second one 10 minutes on can be stopped. */
  var l8 = paidVenue('Unrecorded Pub');
  failing(function (u, o) { return o.method === 'PATCH' && /vp_admin_audit\?id=eq\./.test(u) && /venue_cancel_confirm_emailed/.test(o.body || ''); });
  sent.length = 0;
  await paidFire(l8, 'Unrecorded Pub', dayN(5));
  globalThis.fetch = realF;
  var unrec = sent.filter(function (m) { return /confirmation sent but NOT recorded/.test(m.subject || ''); });
  check('sent, but the sent mark fails twice: the venue has its ONE email and HQ is told it is not recorded', confirms().length === 1 && unrec.length === 1 &&
    unrec[0].to[0] === 'hello@venueplay.com.au' && /Unrecorded Pub/.test(unrec[0].subject), sent.map(function (m) { return m.subject; }));
  var l9 = paidVenue('Recorded Second Try Pub'), onceF = 0;
  failing(function (u, o) { return o.method === 'PATCH' && /vp_admin_audit\?id=eq\./.test(u) && /venue_cancel_confirm_emailed/.test(o.body || '') && onceF++ === 0; });
  sent.length = 0;
  await paidFire(l9, 'Recorded Second Try Pub', dayN(5));
  globalThis.fetch = realF;
  check('the sent mark fails once and lands on the second try: no alert, recorded', confirms().length === 1 && rows('venue_cancel_confirm_emailed', l9).length === 1 &&
    sent.filter(function (m) { return /NOT recorded/.test(m.subject || ''); }).length === 0);
  IDX_ON = true; globalThis.fetch = (function (idxFetch) { return idxFetch; })(globalThis.fetch);
  var l5 = paidVenue('Stale Index Pub'), st5 = stuck(l5, 11);
  sent.length = 0; IDX_REFUSED = 0;
  await paidFire(l5, 'Stale Index Pub', dayN(5));
  IDX_ON = false;
  check('with migration 256: the index refuses the new claim, the stale one is taken over, ONE email', confirms().length === 1 && st5.action === 'venue_cancel_confirm_emailed', [IDX_REFUSED, st5.action]);

  section('M. An undo whose audit row failed to write: the next cancel is still a new one (one email, never silence)');
  stripeOn();
  SUB.current_period_end = SUBEND; SUB.cancel_at_period_end = false;
  var M1 = paidRoute('Lost Undo Pub');
  ENV.CANCEL_CONFIRM_EMAIL = 'on'; AM = null;
  sent.length = 0;
  await withClock(dayN(5), function () { return call('/account/cancel-venue', { venue_id: M1.vid }, AS(M1.owner, M1.vid)); });
  var lostF = globalThis.fetch;
  globalThis.fetch = function (url, opts) { if (/\/rest\/v1\/vp_admin_audit/.test(String(url)) && opts && opts.method === 'POST' && /venue_cancel_undone/.test(opts.body || '')) return Promise.resolve({ ok: false, status: 503, text: function () { return Promise.resolve('blip'); }, json: function () { return Promise.resolve({}); } }); return lostF(url, opts); };
  await withClock(dayN(6), function () { return call('/account/cancel-venue', { venue_id: M1.vid, undo: true }, AS(M1.owner, M1.vid)); });
  globalThis.fetch = lostF;
  await withClock(dayN(7), function () { return call('/account/cancel-venue', { venue_id: M1.vid }, AS(M1.owner, M1.vid)); });
  check('paid: cancel, undo (its audit row lost), cancel again: TWO confirmations in all, no undo row on record',
    confirms().length === 2 && rows('venue_cancel_undone', M1.vid).length === 0 && M1.v.cancel_at_period_end === true, sent.map(function (m) { return m.subject; }));
  sent.length = 0;
  await withClock(dayN(7) + 60000, function () { return call('/account/cancel-venue', { venue_id: M1.vid }, AS(M1.owner, M1.vid)); });
  check('and a repeat press on that cancel (already cancelled, not fresh): nothing more', confirms().length === 0);
  var M2 = paidRoute('Double Click Pub');
  ENV.CANCEL_CONFIRM_EMAIL = 'on';
  sent.length = 0;
  await withClock(dayN(5), function () { return Promise.all([call('/account/cancel-venue', { venue_id: M2.vid }, AS(M2.owner, M2.vid)), call('/account/cancel-venue', { venue_id: M2.vid }, AS(M2.owner, M2.vid))]); });
  check('a double click on a fresh cancel (both requests fresh): one email', confirms().length === 1, sent.map(function (m) { return m.subject; }));
  /* The second click of a double click began BEFORE the first click's email was recorded: that record is not "an earlier
     cancellation" and must not lift the key. */
  var m3 = paidVenue('Slow Second Click Pub');
  DB.vp_admin_audit.push({ id: newId(), action: 'venue_cancel_confirm_emailed', target: 'venue:' + m3, actor_label: 'system',
    created_at: new Date(dayN(5) + 1000).toISOString(), detail: { cancel_key: zKey, accepted: ['owner@paidpub.example'], refused: [] } });
  sent.length = 0;
  await withClock(dayN(5) + 2000, function () {
    return vpaFireCancelConfirm(ENV, { venueId: m3, name: 'Slow Second Click Pub', ends: '25 December', account: { contact_email: 'owner@paidpub.example' },
      endTs: Math.floor(dayN(5) / 1000) + 20 * 86400, timezone: 'Australia/Brisbane', sendState: 'QLD', createdAt: '2026-06-01T00:00:00Z', players: 40, fresh: true, startMs: dayN(5) });
  });
  check('a fresh click that began before the other click\'s email was recorded: the same cancellation, nothing more', confirms().length === 0, sent.map(function (m) { return m.subject; }));
  globalThis.fetch = realF;
  var MF = await pubAt('Lost Undo Hotel');
  ENV.CANCEL_CONFIRM_EMAIL = 'on';
  sent.length = 0;
  await link(MF, dayN(5), 'POST');
  var lostG = globalThis.fetch;
  globalThis.fetch = function (url, opts) { if (/\/rest\/v1\/vp_admin_audit/.test(String(url)) && opts && opts.method === 'POST' && /prospect_cancel_undone/.test(opts.body || '')) return Promise.resolve({ ok: false, status: 503, text: function () { return Promise.resolve('blip'); }, json: function () { return Promise.resolve({}); } }); return lostG(url, opts); };
  await link(MF, dayN(7), 'POST', '&action=resume');
  globalThis.fetch = lostG;
  await link(MF, dayN(8), 'POST');
  check('free month: cancel, keep going (its audit row lost), cancel again: TWO confirmations', confirms().length === 2 && rows('prospect_cancel_undone', MF.v.id).length === 0 && !!MF.row().cancelled_at,
    sent.map(function (m) { return m.subject; }));
  delete ENV.CANCEL_CONFIRM_EMAIL;

  print('');
  if (bad) throw new Error('row 450 cancel confirmation: ' + bad + ' of ' + ran + ' failed');
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
