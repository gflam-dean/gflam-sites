/* RE-PINNED to Dean's words (Dean via main INBOX 331, 12 Nov 2026): no "free" in any venue email. "Your first month is on us.
   It starts the first time you sign in", "your first month", and the welcome's slides line ends "...so you can have a play and
   see how the slides work in between your games. You can keep them on or swap them out." (INBOX 339, 12 Nov) Every changed pin is listed in ~/venue-enrich/reports/email-words-12nov/REPINS.md. */
/* HQ > PROSPECTS, RUN AND NOT WORD-SEARCHED (Dean, 29 Oct 2026; migration 125).

   "Can we please put the prospects into HQ as a tab somewhere? ... if they haven't signed up they're not
   gonna sign up on the active list are they? And maybe we should have something that is like a follow-up
   ... if they haven't accessed it within ... three days it flags the venue ... so then we can actually give
   the person a call ... if it does have a phone number. We need to add that at the point of setup also."

   Runs the REAL billing Worker (tools/rig-billing-worker.js) through its REAL router and the REAL HQ files:
     1. the phone at setup: HQ's and the autopilot's, a mobile or a landline, spaced as said; a bad one
        refused with nothing made; none falls back to the mobile; neither is fine. A crowd of 10 by default.
     2. POST /admin/prospects: owner or accounts only; a venue's login and a staff admin get nothing
     3. the flags: no sign-in 3 days after setup is "Call them" (not at 2 days 23 hours), they asked for a
        call is "Call requested" and comes first; a sign-in clears it; a sign-in that cannot be read is
        never "never"; Called with a note stops it, Undo brings it back, each audited
     4. a prospect who signs up (a card, comp, invoiced, grouped) leaves the list by itself; archived too
     5. without migration 125: setup still works and says so; the list says "Run migration 125"
     6. the HQ pane (venueplay/app/vp-prospects-hq.js): tap to call, "No phone, email them", the website,
        the source, the flags, escaped names; and hq.html's own Venues filter leaves prospects out

   Run from the repo root:  jsc tools/test-prospects-tab.js */
var ran = 0, bad = 0;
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
MIG175 = false;   // the database before migration 175 (NOT RUN): every send mints its own link, as live today. The one-link world: test-signin-in-thread.js section 7.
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

var AUTH = [], CANCELS = [], RESEND_IDS = 0, SCREEN_ACTORS = [], STORE = [], SMS = [], SMS_STATUS = 200;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
var rigFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  if (u.indexOf('rest.clicksend.com/v3/sms/send') !== -1) { SMS.push({ auth: (opts.headers || {}).Authorization, body: JSON.parse(opts.body) });
    return RS(SMS_STATUS, { data: { messages: [{ status: SMS_STATUS === 200 ? 'SUCCESS' : 'FAILED', message_id: 'cs_' + SMS.length }] } }); }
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

(async function () {
  section('1. A phone at setup, and a crowd of 10 unless somebody says otherwise');
  world();
  var r = await setUp({ name: 'Landline Hotel', phone: '02 9876 5432', website: 'landline.example', send_welcome: false });
  var p = row('Landline Hotel') || {}, v = DB.vp_venues[0] || {}, f = DB.venueplay_founding[0] || {};
  check('HQ sets one up with a landline: a prospect row, the number spaced as it is said, source HQ, its website, the contact\'s name and email',
    r.status === 200 && p.phone === '(02) 9876 5432' && p.source === 'hq' && p.website === 'https://landline.example' && p.contact_name === 'Sam' && p.email === 'sam@testcharlie.example' && p.call_requested === false && p.founding_id === f.id, [r.body, p]);
  check('the reply and the audit row carry the phone too (the audit row is where it survives without migration 125)',
    r.body.phone === '(02) 9876 5432' && DB.vp_admin_audit.some(function (a) { return a.action === 'prospect_set_up' && a.detail.phone === '(02) 9876 5432'; }), r.body);
  check('no crowd given: the plan is set on 10 players, never a guessed 60 (Dean, 29 Oct 2026: a bigger number overcharges them)',
    v.max_players === 10 && f.max_seats === 10, [v.max_players, f.max_seats]);
  r = await setUp({ name: 'Plus61 Tavern', phone: '+61 7 5228 3667', send_welcome: false });
  check('+61 and any spacing: (07) 5228 3667', r.status === 200 && (row('Plus61 Tavern') || {}).phone === '(07) 5228 3667', row('Plus61 Tavern'));
  r = await setUp({ name: 'Mobile Only Inn', mobile: '0432071622', send_welcome: false });
  check('no phone typed but a mobile: the mobile is the number to ring, spaced 0432 071 622', r.status === 200 && (row('Mobile Only Inn') || {}).phone === '0432 071 622', row('Mobile Only Inn'));
  r = await setUp({ name: 'Nothing Given Arms', send_welcome: false });
  check('no phone and no mobile is fine: set up, phone left empty', r.status === 200 && (row('Nothing Given Arms') || {}).phone === null, row('Nothing Given Arms'));
  var before = JSON.stringify([DB.vp_venues.length, DB.venueplay_founding.length, DB.vp_prospects.length, AUTH.length]);
  var badOnes = ['12345', '1300 123 456', '0912 345 678', 'call me maybe', '02 9876 543'];
  var refused = [];
  for (var i = 0; i < badOnes.length; i++) refused.push(await setUp({ name: 'Bad Phone ' + i, phone: badOnes[i] }));
  check('a phone that is not an Australian mobile or landline (too short, a 1300 line, 09, words): refused, NOTHING made',
    refused.every(function (x) { return x.status === 400 && /does not look like an Australian number/.test(x.body.error) && /Nothing was created/.test(x.body.error); }) &&
    JSON.stringify([DB.vp_venues.length, DB.venueplay_founding.length, DB.vp_prospects.length, AUTH.length]) === before, refused.map(function (x) { return x.status + ' ' + x.body.error; }));
  r = await call('/admin/prospect', with_({ name: 'Dry Phone Hotel', phone: '0298765432', dry_run: true }), AS(ADMIN));
  check('a dry run says which phone it would keep, and makes nothing', r.status === 200 && r.body.dry_run === true && r.body.phone === '(02) 9876 5432' && !row('Dry Phone Hotel'), r.body);
  r = await setUp({ name: 'Autopilot Crows Nest', email: 'sam@lmc.example', phone: '0432 071 622', call_requested: true, website: 'https://lmc.example/' }, true);
  p = row('Autopilot Crows Nest') || {};
  check('the autopilot sets one up with their number and their call request: source autopilot, call_requested, website kept',
    r.status === 200 && p.source === 'autopilot' && p.phone === '0432 071 622' && p.call_requested === true && p.website === 'https://lmc.example/', p);
  /* The Friday 4:10pm prospect (29 Oct 2026): the Mac makes the account at 8:50am Monday with send_in_minutes 30, so the
     welcome row is booked 30 minutes ahead, inside migration 124's 2-day window and 125's 5-day one. */
  r = await call('/autopilot/prospect', with_({ name: 'Friday Four Ten Pub', email: 'fri@pub.example', mobile: '0400 444 555', send_in_minutes: 30 }), AP);
  var fw = DB.vp_prospect_welcomes.filter(function (w) { return w.email === 'fri@pub.example'; })[0] || {};
  var ahead = Date.parse(fw.send_at) - Date.now();
  check('the autopilot\'s Monday 8:50am setup inserts its welcome, booked 30 minutes on, inside the 2-day and 5-day caps',
    r.status === 200 && fw.status === 'scheduled' && Math.abs(ahead - 30 * 60000) < 10000 && ahead <= 2 * DAY && ahead <= 5 * DAY, [r.status, fw.send_at]);
  r = await setUp({ name: 'Mobile Login Hotel', email: 'ml@ml.example', mobile: '0400 222 333' });
  var ml = DB.vp_venues.filter(function (x) { return x.name === 'Mobile Login Hotel'; })[0] || {};
  var lastMail = sent[sent.length - 1] || {};
  check('the welcome says clearly the account is set up for 10 players, and that they can change it any time (Dean, 29 Oct 2026; 5 Nov 2026: "say clearly")',
    /Your plan is set to 10 players, so that's \$25\.00 a month\. You can change it any time\./.test(lastMail.text || '') && /<strong>10 players<\/strong>/.test(lastMail.html || ''), (lastMail.text || '').slice(0, 900));
  check('the welcome says plainly it is not a sign-up that starts billing, in words that match the code (phase 2), and the 7 Nov review (short: no card, a reminder, cancel; the start of the free month is in the offer line), no card, a reminder, cancel',
    (lastMail.text || '').indexOf("There's no card on your account, so nothing can be charged. We'll remind you before your first month ends. Not for you? Just hit cancel") !== -1 &&
    (lastMail.text || '').indexOf('simply pauses') === -1 && (lastMail.text || '').indexOf('5 days') === -1 &&
    /<a href="https:\/\/www\.venueplay\.com\.au\/prospect\/cancel\/\?f=[^&"]+&amp;t=[0-9a-f]{32}"|<a href="https:\/\/www\.venueplay\.com\.au\/prospect\/cancel\/\?f=[^&"]+&t=[0-9a-f]{32}"/.test(lastMail.html || '') && (lastMail.html || '').indexOf('workers.dev') === -1, (lastMail.text || '').slice(0, 1400));
  check('a prospect whose login has their mobile gets the text-code welcome and NO one-click sign-in link at all',
    r.status === 200 && r.body.login && r.body.login.mobile && DB.vp_signin_links.filter(function (x) { return x.venue_id === ml.id; }).length === 0 &&
    sent.some(function (m) { return /\/app\/\?signin=sms#m=0400222333/.test(m.html) && m.html.indexOf('/app/go#') === -1; }), [r.body.login, DB.vp_signin_links.length]);

  section('1b. A prospect who already runs another venueplay venue on the same login');
  var OLD = { id: U(700), email: 'owner@twovenues.example', phone: '61400999888' }; AUTH.push(OLD);
  var OLDV = { id: U(701), name: 'Their First Venue', slug: 'their-first-venue', founding_id: U(702), postcode: '4000', au_state: 'QLD' };
  DB.vp_venues.push(OLDV); DB.venueplay_founding.push({ id: U(702), status: 'card_on_file', stripe_subscription_id: 'sub_old' });
  DB.vp_venue_staff.push({ venue_id: OLDV.id, auth_user_id: OLD.id, role: 'owner' });
  var authBefore = AUTH.length, sentBefore = sent.length;
  r = await setUp({ name: 'Their Second Venue', email: 'Owner@TwoVenues.example', mobile: '0400 999 888' });
  var sv = DB.vp_venues.filter(function (x) { return x.name === 'Their Second Venue'; })[0] || {};
  var svStaff = DB.vp_venue_staff.filter(function (x) { return x.venue_id === sv.id; });
  check('the email AND the mobile are both on one existing login: that login is reused (no new login), as the new venue\'s account holder (owner, Dean 11 Nov 2026, INBOX 242)',
    r.status === 200 && AUTH.length === authBefore && svStaff.length === 1 && svStaff[0].auth_user_id === OLD.id && svStaff[0].role === 'owner' && r.body.login && r.body.login.existing === true, [r.body, svStaff]);
  check('so "Choose another venue" lists both: the login has a staff row at each', DB.vp_venue_staff.filter(function (x) { return x.auth_user_id === OLD.id; }).map(function (x) { return x.venue_id; }).sort().join() === [OLDV.id, sv.id].sort().join());
  check('the two venues stay separate accounts: a NEW account record for the new venue, the old one untouched', sv.founding_id && sv.founding_id !== OLDV.founding_id &&
    DB.venueplay_founding.filter(function (f) { return f.id === U(702); })[0].stripe_subscription_id === 'sub_old' && !DB.venueplay_founding.filter(function (f) { return f.id === sv.founding_id; })[0].stripe_subscription_id, sv);
  var svMail = sent.slice(sentBefore).filter(function (m) { return m.to && m.to[0] === 'owner@twovenues.example'; })[0] || {};
  check('their welcome: sign in with the mobile they already use (text code), and Choose another venue switches between them; no one-click link',
    /\/app\/\?signin=sms#m=0400999888/.test(svMail.html || '') && /You already sign in to venueplay with this mobile, so Their Second Venue is on the same login\. Once you're in, tap Choose another venue to switch between your venues\. Each venue keeps its own account and billing\./.test(svMail.text || '') &&
    (svMail.html || '').indexOf('/app/go#') === -1, svMail.text);
  check('audited as a reused login', DB.vp_admin_audit.some(function (a) { return a.action === 'prospect_set_up' && a.target === 'venue:' + sv.id && a.detail.login_reused === true; }));
  r = await setUp({ name: 'Email Only Match', email: 'owner@twovenues.example', mobile: '0400 111 000', send_welcome: false });
  check('the email matches but the mobile does not: refused as before, nothing made', r.status === 409 && /already has a venueplay login/.test(r.body.error) && !DB.vp_venues.some(function (x) { return x.name === 'Email Only Match'; }), r.body);
  authBefore = AUTH.length;
  r = await setUp({ name: 'Mobile Only Match', email: 'someone.new@else.example', mobile: '0400 999 888', send_welcome: false });
  var mm = DB.vp_venues.filter(function (x) { return x.name === 'Mobile Only Match'; })[0] || {};
  check('the mobile matches but the email does not: a NEW email-only login, the existing one never given this venue', r.status === 200 && AUTH.length === authBefore + 1 &&
    !DB.vp_venue_staff.some(function (x) { return x.venue_id === mm.id && x.auth_user_id === OLD.id; }) && (r.body.warnings || []).some(function (w) { return /mobile already has a venueplay login/.test(w); }), r.body);
  DB.vp_venues = DB.vp_venues.filter(function (x) { return x.id !== OLDV.id; });

  section('2. POST /admin/prospects is HQ\'s: owner and accounts only');
  var lr = await list(ADMIN), la = await list(ACCTS), ls = await list(STAFF), lv = await list(U(77)), ln = await call('/admin/prospects', {}, {});
  check('the owner and an accounts admin get the list', lr.status === 200 && lr.body.ok === true && la.status === 200 && (la.body.prospects || []).length === lr.body.prospects.length, [lr.status, la.status]);
  check('a staff admin, a venue\'s own login and nobody signed in get nothing', ls.status === 403 && lv.status === 403 && ln.status === 401 && !ls.body.prospects && !lv.body.prospects && !ln.body.prospects, [ls.status, lv.status, ln.status]);
  check('the threshold comes from the Worker\'s one constant, 3 days', lr.body.follow_up_days === 3 && /const VPA_PROSPECT_FOLLOWUP_DAYS = 3;/.test(readFile('venueplay-backend/worker/venueplay-api-FULL.js')), lr.body.follow_up_days);
  var lp = find(lr, 'Landline Hotel') || {};
  check('each row: name, contact, email, the phone and a tel: link to tap, set up, source, website, welcome, last sign-in',
    lp.contact_name === 'Sam' && lp.email === 'sam@testcharlie.example' && lp.phone === '(02) 9876 5432' && lp.tel === 'tel:0298765432' && lp.source === 'hq' &&
    lp.website === 'https://landline.example' && !!lp.created_at && lp.days_since_setup === 0 && lp.last_sign_in_at === null && lp.sign_in_known === true && 'welcome' in lp, lp);
  check('no phone: phone and tel are empty, so HQ says to email them', (find(lr, 'Nothing Given Arms') || {}).phone === null && (find(lr, 'Nothing Given Arms') || {}).tel === null);

  section('3. The follow-up flags');
  check('set up today, nobody signed in: not flagged yet', lp.flag === null && lp.follow_up === false, lp);
  age('Landline Hotel', 3 * DAY - 3600000);
  check('2 days 23 hours: still not flagged', (find(await list(), 'Landline Hotel') || {}).flag === null);
  age('Landline Hotel', 3 * DAY + 60000);
  var l3 = await list(), f3 = find(l3, 'Landline Hotel') || {};
  check('3 days with no sign-in: flagged "no_sign_in" (Call them), counted on the tab', f3.flag === 'no_sign_in' && f3.follow_up === true && f3.days_since_setup === 3 && l3.body.follow_up_count >= 2, [f3, l3.body.follow_up_count]);
  var cr = find(l3, 'Autopilot Crows Nest') || {};
  check('they asked for a call: flagged "call_requested" from the first minute, with their number', cr.flag === 'call_requested' && cr.phone === '0432 071 622', cr);
  check('call requested comes first, then the 3-day ones', l3.body.prospects[0].flag === 'call_requested' && l3.body.prospects[1].flag === 'no_sign_in', l3.body.prospects.map(function (x) { return x.flag; }));
  age('Autopilot Crows Nest', 5 * DAY);
  check('asked for a call AND 5 days with no sign-in: the one flag shown is Call requested', (find(await list(), 'Autopilot Crows Nest') || {}).flag === 'call_requested');
  var lh = DB.vp_venues.filter(function (x) { return x.name === 'Landline Hotel'; })[0];
  var lhStaff = DB.vp_venue_staff.filter(function (x) { return x.venue_id === lh.id; })[0];
  var lhUser = AUTH.filter(function (u) { return u.id === lhStaff.auth_user_id; })[0];
  lhUser.last_sign_in_at = new Date(Date.now() - DAY).toISOString();
  var fs = find(await list(), 'Landline Hotel') || {};
  check('somebody at the venue has signed in: the flag goes, the time is shown', fs.flag === null && fs.last_sign_in_at === lhUser.last_sign_in_at, fs);

  /* DEAN, 3 Nov 2026: "The yellow 'call them' highlight shows even when we have no phone number. Show it only when
     a phone number exists." And: "If a prospect never signs in, trigger a follow-up email", drafted for his yes. */
  section('3b. No phone: never "Call them"; a follow-up email instead, only on Dean\'s yes');
  age('Nothing Given Arms', 4 * DAY);
  var l4 = await list(), ng = find(l4, 'Nothing Given Arms') || {};
  check('CONTROL: Nothing Given Arms really has no phone and nobody has signed in for 4 days', ng.phone === null && ng.last_sign_in_at === null && ng.days_since_setup === 4, ng);
  check('no phone, 4 days quiet: NOT flagged Call them, and not counted as one to call', ng.flag === null && ng.follow_up === false, ng);
  check('...it is marked for the follow-up email instead (email_follow_up)', ng.email_follow_up === true, ng);
  var q = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  var qn = ((q.body && q.body.prospects) || []).filter(function (x) { return x.name === 'Nothing Given Arms'; })[0] || {};
  check('the autopilot can ask who is quiet: Nothing Given Arms, with its email, 4 days, no phone', q.status === 200 && qn.days_since_setup === 4 && /@testcharlie\.example$/.test(qn.email || '') && qn.has_phone === false, q.body);
  check('...and a venue somebody signed in to is NOT on that list', !((q.body && q.body.prospects) || []).some(function (x) { return x.name === 'Landline Hotel'; }));
  var qBad = await call('/autopilot/prospects/quiet', undefined, { 'X-Autopilot-Key': 'wrong-key-wrong-key-wrong-key-wrong' }, 'GET');
  var qNone = await call('/autopilot/prospects/quiet', undefined, {}, 'GET');
  check('without the autopilot key: refused, nothing listed', qBad.status === 401 && qNone.status === 401 && !qBad.body.prospects, [qBad.status, qNone.status]);

  /* HQ "DO NOT CONTACT" ON THE QUIET LIST (Dean 19 Nov 2026, INBOX 726 / 767): the Mac sends a day-3 or expiry reminder
     by itself only when the row says no_contact exactly false. FAIL CLOSED: anything the Worker cannot read as a stored
     true or false is null (a tap), never false. */
  var ngRow = row('Nothing Given Arms');
  async function ncOnQuiet() { var r = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
    var hit = ((r.body && r.body.prospects) || []).filter(function (x) { return x.name === 'Nothing Given Arms'; })[0];
    return { status: r.status, on: !!hit, has: !!hit && ('no_contact' in hit), nc: hit ? hit.no_contact : 'not listed' }; }
  ngRow.no_contact = false;
  var nc0 = await ncOnQuiet();
  check('726: a venue HQ has NOT marked Do not contact (stored false): its quiet row says no_contact false, so its reminder may go by itself', nc0.status === 200 && nc0.on && nc0.nc === false, nc0);
  ngRow.no_contact = true;
  var nc1 = await ncOnQuiet();
  check('726: a venue marked Do not contact (stored true): its quiet row says no_contact true, so the Mac stops it', nc1.on && nc1.nc === true, nc1);
  delete ngRow.no_contact;
  var nc2 = await ncOnQuiet();
  check('726: the flag cannot be read (no no_contact on the row): the quiet row says null, never false, so it waits for Dean\'s tap', nc2.on && nc2.has && nc2.nc === null, nc2);
  ngRow.no_contact = null;
  var nc3 = await ncOnQuiet();
  ngRow.no_contact = 'false';
  var nc4 = await ncOnQuiet();
  check('726: a stored null or an odd value ("false"): null, never false (a tap, not a send)', nc3.on && nc3.nc === null && nc4.on && nc4.nc === null, [nc3, nc4]);
  var hqNc = find(await list(), 'Nothing Given Arms') || {};
  check('726: HQ\'s own list reads the same answer as the quiet list (one place: vpaQuietNoContact)', hqNc.no_contact === null, hqNc.no_contact);
  ngRow.no_contact = false;
  var ngVenue = DB.vp_venues.filter(function (x) { return x.name === 'Nothing Given Arms'; })[0];
  var before = sent.length;
  var WORDS = 'Hi there,\n\nJust checking your venueplay account reached you. It is all set up for Nothing Given Arms.\n\nCheers,\nDean';
  var nz = await call('/autopilot/prospect/nudge', { venue_id: ngVenue.id, text: WORDS }, AP);
  var mail = sent[sent.length - 1] || {};
  check('Dean said yes: the nudge goes to their account email, with the words he approved and the sign-in button', nz.status === 200 && sent.length === before + 1 &&
    String(mail.html || '').indexOf('Just checking your venueplay account reached you.') >= 0 && String(mail.html || '').indexOf('Open your venueplay') >= 0 && /reached you/.test(mail.subject + mail.html), [nz.status, nz.body, mail.subject]);
  check('...their words are escaped, paragraph by paragraph, never markup, and the old Dean sign-off becomes the team (INBOX 430)', String(mail.html || '').indexOf('<p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#3a3a44">Cheers,<br>the venueplay team</p>') >= 0 && !/Dean/.test(String(mail.html || '')), String(mail.html || '').slice(0, 900));
  check('...and it is audited as prospect_nudge_sent', DB.vp_admin_audit.some(function (a) { return a.action === 'prospect_nudge_sent' && a.target === 'venue:' + ngVenue.id; }));
  var nk = await call('/autopilot/prospect/nudge', { venue_id: ngVenue.id, text: WORDS }, { 'X-Autopilot-Key': 'nope-nope-nope-nope-nope-nope-nope-nope' });
  check('the nudge without the key: refused, nothing sent', nk.status === 401 && sent.length === before + 1, nk.status);
  var lhv = DB.vp_venues.filter(function (x) { return x.name === 'Landline Hotel'; })[0];
  var ns = await call('/autopilot/prospect/nudge', { venue_id: lhv.id, text: WORDS }, AP);
  check('somebody signed in since: refused, nothing sent, the refusal audited', ns.status === 409 && sent.length === before + 1 &&
    DB.vp_admin_audit.some(function (a) { return a.action === 'prospect_nudge_refused' && a.target === 'venue:' + lhv.id; }), [ns.status, ns.body]);
  var nshort = await call('/autopilot/prospect/nudge', { venue_id: ngVenue.id, text: 'hi' }, AP);
  check('no real words: refused, nothing sent', nshort.status === 400 && sent.length === before + 1, nshort.status);

  /* THE TEXT (Dean, 3 Nov 2026): the same follow-up by SMS when their mobile came with the lead, OFF until the SMS
     provider exists, the sender named and a working STOP in every one. */
  section('3c. The follow-up by text: off until the SMS provider is set up; venueplay named; Reply STOP; on Dean\'s yes');
  age('Mobile Only Inn', 4 * DAY);
  var mo = DB.vp_venues.filter(function (x) { return x.name === 'Mobile Only Inn'; })[0];
  var qm = (((await call('/autopilot/prospects/quiet', undefined, AP, 'GET')).body || {}).prospects || []).filter(function (x) { return x.venue_id === mo.id; })[0] || {};
  check('the quiet list carries their mobile when the number is a mobile, and none when it is not', qm.mobile === '0432 071 622' && qn.mobile === null, [qm.mobile, qn.mobile]);
  var TXT = 'venueplay: Hi Sam, your venueplay account for Mobile Only Inn is ready. Tap to sign in, no password: {link} Questions? 07 5228 3667. Reply STOP to opt out';
  delete ENV.PROSPECT_SMS_ON; delete ENV.CLICKSEND_USERNAME; delete ENV.CLICKSEND_API_KEY;
  var off = await call('/autopilot/prospect/nudge-sms', { venue_id: mo.id, text: TXT }, AP);
  check('switch off (no provider yet): 503 sms_off, NOTHING sent, so the Mac keeps it queued', off.status === 503 && off.body.sms_off === true && SMS.length === 0, [off.status, off.body]);
  ENV.PROSPECT_SMS_ON = 'on';
  var half = await call('/autopilot/prospect/nudge-sms', { venue_id: mo.id, text: TXT }, AP);
  check('switch on but no ClickSend login: still off, nothing sent', half.status === 503 && SMS.length === 0, half.status);
  ENV.CLICKSEND_USERNAME = 'rig'; ENV.CLICKSEND_API_KEY = 'rig-key';
  var nostop = await call('/autopilot/prospect/nudge-sms', { venue_id: mo.id, text: TXT.replace(' Reply STOP to opt out', '') }, AP);
  var noname = await call('/autopilot/prospect/nudge-sms', { venue_id: mo.id, text: TXT.replace(/venueplay/g, 'us') }, AP);
  check('a text with no "Reply STOP to opt out", or not naming venueplay: refused, nothing sent (Spam Act)', nostop.status === 400 && noname.status === 400 && SMS.length === 0, [nostop.status, noname.status]);
  var linksBefore = DB.vp_signin_links.filter(function (l) { return !l.used_at; }).length;
  var on = await call('/autopilot/prospect/nudge-sms', { venue_id: mo.id, text: TXT }, AP);
  var m0 = ((SMS[0] || {}).body || {}).messages || [];
  check('provider on, Dean said yes: one text, from venueplay, to their mobile in +61 form', on.status === 200 && SMS.length === 1 && m0.length === 1 && m0[0].from === 'venueplay' && m0[0].to === '+61432071622', [on.status, on.body, m0]);
  check('...with a real one-tap sign-in link in place of {link}, and our own opt-out link in place of Reply STOP (23 Nov 2026)', /https:\/\/(www\.)?venueplay\.com\.au\/app\/go#t=[A-Za-z0-9_-]{43}/.test(m0[0] && m0[0].body) && /Opt out: api\.venueplay\.com\.au\/stop\/[0-9a-f]{48}$/.test(m0[0] && m0[0].body) && (m0[0].body || '').indexOf('{link}') < 0, m0[0] && m0[0].body);
  check('...and the email\'s link still works: a text never retires it', DB.vp_signin_links.filter(function (l) { return !l.used_at; }).length === linksBefore + 1);
  check('...audited with the last three digits only', DB.vp_admin_audit.some(function (a) { return a.action === 'prospect_nudge_sms_sent' && a.detail.to_last3 === '622' && JSON.stringify(a.detail).indexOf('0432') < 0; }));
  var nomob = await call('/autopilot/prospect/nudge-sms', { venue_id: ngVenue.id, text: TXT }, AP);
  check('no mobile on file: refused, nothing sent', nomob.status === 400 && SMS.length === 1, nomob.status);
  var nokey = await call('/autopilot/prospect/nudge-sms', { venue_id: mo.id, text: TXT }, { 'X-Autopilot-Key': 'nope-nope-nope-nope-nope-nope-nope-nope' });
  check('without the key: refused, nothing sent', nokey.status === 401 && SMS.length === 1, nokey.status);
  SMS_STATUS = 500;
  DB.vp_admin_audit = DB.vp_admin_audit.filter(function (x) { return !/^nudge-text:/.test(x.target || ''); });   // a text already sent is not sent twice (A12-6): a first send again, to meet the failing provider
  var smsBad = await call('/autopilot/prospect/nudge-sms', { venue_id: mo.id, text: TXT }, AP);
  check('the provider fails: 502, said plainly, and the unused link is retired', smsBad.status === 502 && DB.vp_signin_links.filter(function (l) { return !l.used_at; }).length === linksBefore + 1, smsBad.status);
  SMS_STATUS = 200; delete ENV.PROSPECT_SMS_ON; delete ENV.CLICKSEND_USERNAME; delete ENV.CLICKSEND_API_KEY;
  delete lhUser.last_sign_in_at;
  var another = { id: U(600), email: 'host@x.example', phone: '', last_sign_in_at: new Date().toISOString() }; AUTH.push(another);
  DB.vp_venue_staff.push({ venue_id: lh.id, auth_user_id: another.id, role: 'host' });
  check('a host they added signing in counts too', (find(await list(), 'Landline Hotel') || {}).flag === null);
  DB.vp_venue_staff = DB.vp_venue_staff.filter(function (x) { return x.auth_user_id !== another.id; });
  AUTH = AUTH.filter(function (u) { return u.id !== lhUser.id; });
  var fu = find(await list(), 'Landline Hotel') || {};
  check('Auth cannot answer for their login: "could not check", never "never", and not flagged on a guess', fu.sign_in_known === false && fu.last_sign_in_at === null && fu.flag === null, fu);
  AUTH.push(lhUser);

  section('3b. Called, with a note, stops the flag; Undo brings it back');
  r = await call('/admin/prospect/called', { venue_id: lh.id, note: 'Spoke to Sam, trying it Friday' }, AS(ACCTS));
  var after = find(await list(), 'Landline Hotel') || {};
  check('marked Called: saved with the note and who, the flag is gone, the count drops', r.status === 200 && after.flag === null && after.called && after.called.note === 'Spoke to Sam, trying it Friday' && after.called.by === 'Accounts', [r.body, after]);
  check('audited as prospect_called, with the note', DB.vp_admin_audit.some(function (a) { return a.action === 'prospect_called' && a.target === 'venue:' + lh.id && a.detail.note === 'Spoke to Sam, trying it Friday'; }));
  var crv = DB.vp_venues.filter(function (x) { return x.name === 'Autopilot Crows Nest'; })[0];
  await call('/admin/prospect/called', { venue_id: crv.id }, AS(ADMIN));
  check('Called with no note stops a Call requested too', (find(await list(), 'Autopilot Crows Nest') || {}).flag === null);
  r = await call('/admin/prospect/called', { venue_id: lh.id, undo: true }, AS(ADMIN));
  check('Undo: the mark is gone and the 3-day flag is back, audited', r.status === 200 && (find(await list(), 'Landline Hotel') || {}).flag === 'no_sign_in' && DB.vp_admin_audit.some(function (a) { return a.action === 'prospect_call_undone'; }));
  var long = await call('/admin/prospect/called', { venue_id: lh.id, note: new Array(502).join('x') }, AS(ADMIN));
  var nope = await call('/admin/prospect/called', { venue_id: U(4040) }, AS(ADMIN));
  var staffTry = await call('/admin/prospect/called', { venue_id: lh.id }, AS(STAFF));
  check('a note over 500 characters, a venue that is not a prospect, and a staff admin are refused, nothing changed',
    long.status === 400 && nope.status === 404 && staffTry.status === 403 && (find(await list(), 'Landline Hotel') || {}).flag === 'no_sign_in', [long.status, nope.status, staffTry.status]);

  section('4. Signing up takes them off the list, by itself');
  var n0 = (await list()).body.prospects.length;
  var lf = DB.venueplay_founding.filter(function (x) { return x.id === lh.founding_id; })[0];
  lf.stripe_subscription_id = 'sub_test_1';   // the card alone (its status may still say active)
  var l4 = await list();
  check('they added their card: off the Prospects list, counted as signed up', !find(l4, 'Landline Hotel') && l4.body.prospects.length === n0 - 1 && l4.body.signed_up === 1, l4.body.signed_up);
  var pl = DB.vp_venues.filter(function (x) { return x.name === 'Plus61 Tavern'; })[0];
  var plf = DB.venueplay_founding.filter(function (x) { return x.id === pl.founding_id; })[0];
  plf.status = 'comp';
  var mo = DB.vp_venues.filter(function (x) { return x.name === 'Mobile Only Inn'; })[0];
  DB.venueplay_founding.filter(function (x) { return x.id === mo.founding_id; })[0].bill_by_invoice = true;
  var ng = DB.vp_venues.filter(function (x) { return x.name === 'Nothing Given Arms'; })[0]; ng.group_id = U(900);
  var l5 = await list();
  check('made comp, billed by invoice, or put in an operator group: each one has signed up and leaves the list', !find(l5, 'Plus61 Tavern') && !find(l5, 'Mobile Only Inn') && !find(l5, 'Nothing Given Arms') && l5.body.signed_up === 4, l5.body.signed_up);
  crv.suspended_reason = 'archived';
  check('archived: not somebody to ring, off the list (and not counted as signed up)', !find(await list(), 'Autopilot Crows Nest') && (await list()).body.signed_up === 4);

  section('5. Without migration 125');
  world();
  var real = globalThis.fetch;
  globalThis.fetch = function (url, opts) { if (/\/rest\/v1\/vp_prospects(\?|$)/.test(String(url))) return RS(404, { message: 'relation "vp_prospects" does not exist' }); return real(url, opts); };
  r = await setUp({ name: 'Before 125 Hotel', phone: '0298765432', send_welcome: false });
  check('Set up a prospect still builds the venue, and HQ is told the tab needs migration 125 (their phone is on the audit row)',
    r.status === 200 && DB.vp_venues.length === 1 && (r.body.warnings || []).some(function (w) { return /migration 125/.test(w) && /\(02\) 9876 5432/.test(w); }), r.body);
  var l6 = await list();
  check('the list says "Run migration 125", not an empty list that looks like nobody', l6.status === 503 && /Run migration 125/.test(l6.body.error) && l6.body.need_migration === 125, l6);
  globalThis.fetch = real;

  section('6. The HQ screens: the Prospects pane and the Venues list');
  var PANE = readFile('venueplay/app/vp-prospects-hq.js');
  var W = { VP: null, fetch: function () { return Promise.resolve({ status: 200, ok: true, json: function () { return Promise.resolve({}); } }); }, setTimeout: function () {}, CustomEvent: function () {} };
  W.document = { readyState: 'complete', getElementById: function () { return null; }, addEventListener: function () {} };
  (new Function('window', PANE))(W);
  var T = W.VPProspects._t;
  var row1 = { venue_id: U(1), name: 'Sam\'s <b>Bar</b> & Grill', contact_name: 'Sam', email: 'sam@x.example', phone: '0432 071 622', tel: 'tel:0432071622', website: 'https://www.lmc.example/home',
    source: 'autopilot', created_at: '2026-10-26T06:35:00Z', days_since_setup: 3, welcome: { status: 'sent', send_at: '2026-10-26T08:05:00Z' }, last_sign_in_at: null, sign_in_known: true, flag: 'call_requested', called: null, postcode: '2065', state: 'NSW' };
  var row2 = { venue_id: U(2), name: 'Quiet Arms', contact_name: '', email: 'q@q.example', phone: null, tel: null, website: null, source: 'hq', created_at: '2026-10-25T00:00:00Z', days_since_setup: 4,
    welcome: null, last_sign_in_at: null, sign_in_known: true, flag: 'no_sign_in', called: null };
  var row3 = { venue_id: U(3), name: 'Signed In Inn', email: 'i@i.example', phone: '(02) 9876 5432', tel: 'tel:0298765432', source: 'hq', created_at: '2026-10-28T00:00:00Z', days_since_setup: 1,
    welcome: { status: 'scheduled', send_at: '2026-10-29T09:00:00Z' }, last_sign_in_at: '2026-10-28T23:12:00Z', sign_in_known: false, flag: null, called: { at: '2026-10-29T01:00:00Z', by: 'Dean', note: 'Rang, <keen>' } };
  var h1 = T.cardHtml(row1), h2 = T.cardHtml(row2), h3 = T.cardHtml(row3);
  check('the phone is a tap-to-call link', /<a class="prtel" href="tel:0432071622">0432 071 622<\/a>/.test(h1), h1);
  check('no phone: "No phone, email them", and the email is a mail link', /No phone, email them/.test(h2) && /href="mailto:q@q\.example"/.test(h2) && !/tel:/.test(h2), h2);
  var row4 = Object.assign({}, row2, { venue_id: U(4), name: 'Phone Quiet Hotel', phone: '0432 071 699', tel: 'tel:0432071699' });
  var h4 = T.cardHtml(row4);
  check('the flags read "Call requested" and "Call them" (with a phone), and an unflagged row has none', /Call requested/.test(h1) && /Call them/.test(h4) && /prcard flagged/.test(h4) && !/Call requested|Call them/.test(h3));
  /* Dean, 3 Nov 2026: no yellow "Call them" without a number, even from a Worker that still sends the flag. */
  check('NO phone: never "Call them", never the yellow edge; it says a follow-up email is drafted for Dean instead',
    !/Call them/.test(h2) && !/prcard flagged/.test(h2) && /No phone on file, so a follow-up email is drafted for Dean to approve\./.test(h2), h2);
  check('...and the same for the Worker\'s own no-phone answer (email_follow_up, no flag)',
    /follow-up email is drafted/.test(T.cardHtml(Object.assign({}, row2, { flag: null, email_follow_up: true }))) && !/Call them/.test(T.cardHtml(Object.assign({}, row2, { flag: null, email_follow_up: true }))));
  check('their website is linked by its name; none says None', /<a href="https:\/\/www\.lmc\.example\/home" target="_blank" rel="noopener">lmc\.example<\/a>/.test(h1) && /Website<\/span>None/.test(h2), h1);
  check('set up date, days ago and the source: Instantly autopilot or HQ', /Mon 26 Oct \(3 days ago\), by Instantly autopilot/.test(h1) && /, by HQ/.test(h2), h1);
  check('the welcome email: sent, booked or not recorded; last sign-in never or when', /Sent Mon 26 Oct, 6:05pm/.test(h1) && /Not recorded/.test(h2) && /Goes at Thu 29 Oct, 7:00pm/.test(h3) && /Last sign-in<\/span>Never/.test(h1) && /Fri 30 Oct|Thu 29 Oct, 9:12am/.test(h3), [h1, h3]);
  check('a called row shows who and the note, with Undo, and no Called button', /Called Thu 29 Oct, 11:00am by Dean: <span class="prnote">Rang, &lt;keen&gt;<\/span>/.test(h3) && /data-pr-undo/.test(h3) && !/data-pr-called/.test(h3), h3);
  check('names and notes are escaped, never markup', h1.indexOf('<b>Bar</b>') === -1 && h1.indexOf('Sam&#39;s &lt;b&gt;Bar&lt;/b&gt; &amp; Grill') !== -1);
  check('a website that is not http(s) is never made a link', !/href="javascript/.test(T.cardHtml(Object.assign({}, row1, { website: 'javascript:alert(1)' }))));
  var lh1 = T.listHtml({ prospects: [row1, row2], follow_up_count: 2, follow_up_days: 3, signed_up: 1 });
  check('the pane head: the count, how many to call, and the 3 days from the Worker', /Prospects <span class="mono">2<\/span> <span class="prsum">2 to call<\/span>/.test(lh1) && /has not signed in 3 days after setup/.test(lh1) && /1 earlier prospect has signed up/.test(lh1), lh1.slice(0, 600));
  check('a list the Worker could not give says why', /Run migration 125/.test(T.listHtml({ error: 'Run migration 125 first (vp_prospects): HQ cannot list prospects without it.' })));
  check('no em or en dash in anything the pane says', !/[\u2014\u2013]/.test(PANE));

  /* VIEW AS FROM A PROSPECT CARD (Dean, 1 Nov 2026: "until they actually add a credit card number, we can't login to view
     them as themselves"). The card's button, pressed through the pane's own click handler, runs hq.html's own viewAs. */
  var HQV = readFile('venueplay/app/hq.html');
  var vaCalls = { venue: [], audit: [], store: {} };
  var vaWin = { location: { href: 'hq.html' } };
  var fakeVPva = { setCurrentVenue: function (id) { vaCalls.venue.push(id); return Promise.resolve({ currentVenueId: id }); } };
  var vaStore = { setItem: function (k, v) { vaCalls.store[k] = v; }, getItem: function (k) { return vaCalls.store[k] || null; }, removeItem: function (k) { delete vaCalls.store[k]; } };
  var vaVenues = [{ id: U(1), name: 'Sam\'s Bar & Grill' }, { id: U(2), name: 'Quiet Arms' }];
  (new Function('window', 'VP', 'localStorage', 'auditBestEffort', 'venueName', 'document',
    lift(HQV, 'viewAsSay') + '\n' + lift(HQV, 'viewAs') + '\n' +
    /* the export line exactly as hq.html has it, or nothing: a page that stops sharing viewAs leaves the card dead */
    ((/\n\s*window\.hqViewAs=viewAs;/.exec(HQV) || [''])[0])))(
    vaWin, fakeVPva, vaStore, function (a, t, d) { vaCalls.audit.push({ action: a, target: t, detail: d }); },
    function (id) { for (var i = 0; i < vaVenues.length; i++) if (vaVenues[i].id === id) return vaVenues[i].name; return '(unknown venue)'; },
    { createElement: function () { return { style: {} }; } });
  W.hqViewAs = vaWin.hqViewAs;
  check('hq.html shares its own viewAs (the Venues row\'s) as window.hqViewAs', typeof vaWin.hqViewAs === 'function' && /function viewAs\(id, btn\)/.test(String(vaWin.hqViewAs)), typeof vaWin.hqViewAs);
  var vaRe = function (id) { return new RegExp('<button type="button" class="mini" data-pr-viewas="' + id + '">View as</button>'); };
  var sts = ['not_signed_in', 'free_month', 'paused', 'card_added', 'cancelled'];
  var vaAll = sts.map(function (st) { return T.cardHtml(Object.assign({}, row2, { status: st, cancelled_at: st === 'cancelled' ? '2026-10-31T02:00:00Z' : null })); });
  check('every prospect card has View as for its own venue: not signed in, free month, paused, card added, and cancelled too',
    vaAll.every(function (h) { return vaRe(U(2)).test(h); }) && vaRe(U(1)).test(h1) && vaRe(U(3)).test(h3), vaAll.filter(function (h) { return !vaRe(U(2)).test(h); })[0]);
  check('a card with no venue row to view has no View as', !/data-pr-viewas/.test(T.cardHtml(Object.assign({}, row2, { venue_id: '' }))));
  function fakeBtn(html, attr) {
    var m = new RegExp('<button([^>]*' + attr + '="[^"]*"[^>]*)>([^<]*)</button>').exec(html); if (!m) return null;
    var at = {}; m[1].replace(/([\w-]+)="([^"]*)"/g, function (_, k, v) { at[k] = v.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&'); });
    var b = { textContent: m[2], disabled: false, parentNode: null, hasAttribute: function (k) { return k in at; }, getAttribute: function (k) { return k in at ? at[k] : null; } };
    b.closest = function () { return b; };
    return b;
  }
  var vb = fakeBtn(T.cardHtml(Object.assign({}, row1, { status: 'not_signed_in' })), 'data-pr-viewas');
  T.onClick({ target: vb });
  check('pressing it switches HQ to THAT venue (VP.setCurrentVenue with its id) and says Opening while it loads',
    vaCalls.venue.length === 1 && vaCalls.venue[0] === U(1) && vb.disabled === true && /Opening/.test(vb.textContent), [vaCalls.venue, vb.textContent]);
  for (var vq = 0; vq < 6; vq++) await Promise.resolve();
  var imp = JSON.parse(vaCalls.store.vpImpersonate || 'null');
  check('then it is the Venues tab\'s View as: the impersonation flag names that venue, the audit row is view_as on it, and it opens their own pages',
    imp && imp.id === U(1) && imp.name === 'Sam\'s Bar & Grill' && vaCalls.audit.length === 1 && vaCalls.audit[0].action === 'view_as' &&
    vaCalls.audit[0].target === 'venue:' + U(1) && vaWin.location.href === 'index.html', [imp, vaCalls.audit, vaWin.location.href]);
  var vb2 = fakeBtn(T.cardHtml(Object.assign({}, row2, { status: 'cancelled', cancelled_at: '2026-10-31T02:00:00Z' })), 'data-pr-viewas');
  T.onClick({ target: vb2 });
  check('a cancelled prospect\'s View as opens theirs the same way', vaCalls.venue[1] === U(2), vaCalls.venue);
  check('the pane has no View as of its own (no second switch, no second impersonation flag)', !/setCurrentVenue|vpImpersonate/.test(PANE));

  var HQ = readFile('venueplay/app/hq.html');
  var S = { vSearch: '', vFilter: 'all', showLeft: false, live: {} };
  var PROSPECTS = { P1: true };
  var VPP = { isProspect: function (id) { return !!PROSPECTS[id]; } };
  var mk = new Function('S', 'window', 'hasLeft', 'isArchived', 'isCancelling', 'isTest', 'hideAsTest', 'needsState',
    lift(HQ, 'isProspect') + '\n' + lift(HQ, 'venuePasses') + '\nreturn venuePasses;');
  var no = function () { return false; };
  var passes = mk(S, { VPProspects: VPP }, no, no, no, no, no, function (v) { return !v.au_state; });
  var pv = { id: 'P1', name: 'Prospect Pub', slug: 'prospect-pub', au_state: 'NSW' }, cv = { id: 'C1', name: 'Customer Club', slug: 'customer-club', au_state: 'QLD' };
  check('HQ\'s own Venues filter leaves a prospect out of the active list and keeps a customer', passes(pv) === false && passes(cv) === true);
  S.vSearch = 'prospect';
  check('a search still finds a prospect (where did it go is one search away)', passes(pv) === true);
  S.vSearch = ''; delete PROSPECTS.P1;
  check('the moment the Worker stops listing them (they signed up), they are back on the active list', passes(pv) === true);
  /* THE VENUES FILTER "Prospects" (Dean, 1 Nov 2026): the same rule as HQ > Prospects (VPProspects.isProspect), turned round. */
  PROSPECTS.P1 = true;
  var hiddenTest = { id: 'P2', name: 'Test Prospect', slug: 'test-prospect', au_state: 'QLD' }; PROSPECTS.P2 = true;
  var leftP = { id: 'P3', name: 'Cancelled Prospect Club', slug: 'cancelled-prospect', au_state: 'QLD', status: 'suspended' }; PROSPECTS.P3 = true;
  var passes2 = mk(S, { VPProspects: VPP }, function (v) { return v.status === 'suspended'; }, no, no, function (v) { return v.id === 'P2'; }, function (v) { return v.id === 'P2' && !S.showTest; }, function (v) { return !v.au_state; });
  S.vFilter = 'prospects';
  check('Venues > Prospects shows a prospect and not a paying venue', passes2(pv) === true && passes2(cv) === false, [passes2(pv), passes2(cv)]);
  check('it shows a cancelled prospect too (as HQ > Prospects does), and hides a test one unless tests are shown', passes2(leftP) === true && passes2(hiddenTest) === false, [passes2(leftP), passes2(hiddenTest)]);
  S.vSearch = 'cancelled';
  check('the search narrows it', passes2(leftP) === true && passes2(pv) === false && passes2(cv) === false);
  S.vSearch = ''; delete PROSPECTS.P1;
  check('a prospect who signs up leaves the Prospects filter by itself', passes2(pv) === false);
  S.vFilter = 'all';
  check('the drop-down offers it: "Prospects", after Needs a state, and the heading says so',
    /<option value="needsstate">Needs a state<\/option>[\s\S]{0,400}<option value="prospects">Prospects<\/option>\s*<\/select>/.test(HQ) && /prospects:"Prospects"/.test(lift(HQ, 'renderVenues')));
  var stats = lift(HQ, 'renderStats');
  check('the headline Venues count leaves prospects out too', /var open=S\.venues\.filter\(function\(v\)\{ return !hasLeft\(v\) && !isProspect\(v\); \}\);/.test(stats) && /var active=open\.filter\(/.test(stats), stats.slice(0, 300));   // row 949: test and house venues leave via notCustomer, from the same open list
  /* NEVER A WRONG NUMBER, EVEN FOR A MOMENT (Jobs row 237, HQ venues count flicker; Dean, 5 Nov 2026): the Venues list heading
     and the Cancelled count leave prospects out, so until the prospects list is known renderVenues paints a dash, never a
     number. Runs the REAL function on a small fake page. */
  var rv = lift(HQ, 'renderVenues');
  var rvEls = {}, rvEl = function (id) { return rvEls[id] || (rvEls[id] = { textContent: '', innerHTML: '' }); };
  var rvOpt = { textContent: 'Cancelled' }, rvDoc = { querySelector: function (q) { return q === '#venueFilter option[value="cancelled"]' ? rvOpt : null; } };
  var rvRun = new Function('S', '$', 'document', 'venuePasses', 'hasLeft', 'hideAsTest', 'isProspect', rv + '\nreturn renderVenues;');
  var rvS = { vFilter: 'all', vSearch: '', prospectsKnown: false };
  Object.defineProperty(rvS, 'venues', { configurable: true, get: function () { throw new Error('read the venue list before the prospects list was known'); } });
  var rvThrew = null; try { rvRun(rvS, rvEl, rvDoc)(); } catch (e) { rvThrew = e.message; }
  check('row 237: before the prospects list is known, the Venues list heading is a dash (no number), the rows say Loading, and the venue list is not even read',
    rvThrew === null && rvEl('venuesLbl').textContent === 'All venues (…)' && /Loading venues/.test(rvEl('venueRows').innerHTML) && !/\d/.test(rvEl('venuesLbl').textContent), [rvThrew, rvEl('venuesLbl').textContent]);
  rvS.vFilter = 'cancelled'; rvRun(rvS, rvEl, rvDoc)();
  check('row 237: ...and with a filter on, its name still shows with a dash', rvEl('venuesLbl').textContent === 'Cancelled venues (…)', rvEl('venuesLbl').textContent);
  var rvLeft = { L1: 1, LP: 1 }, rvPros = { LP: 1, P9: 1 };
  Object.defineProperty(rvS, 'venues', { value: [{ id: 'L1' }, { id: 'LP' }, { id: 'P9' }, { id: 'C1' }] });
  rvS.prospectsKnown = true; rvS.vFilter = 'all';
  rvRun(rvS, rvEl, rvDoc, function () { return false; }, function (v) { return !!rvLeft[v.id]; }, function () { return false; }, function (v) { return !!rvPros[v.id]; })();
  check('row 237: once known, the Cancelled count leaves a cancelled prospect out, like the Cancelled list it opens (1, not 2), and the heading has its number',
    rvOpt.textContent === 'Cancelled (1)' && rvEl('venuesLbl').textContent === 'All venues (0)', [rvOpt.textContent, rvEl('venuesLbl').textContent]);
  check('row 237: when load() settles the prospects list (an answer, a refusal or no answer) it repaints the Venues list as well as the cards, so the list never waits for ever',
    /var pk=function\(\)\{ if\(S\.prospectsKnown\) return; S\.prospectsKnown=true; (?:if\(window\.VPHQMenu && VPHQMenu\.known\) setTimeout\(function\(\)\{ VPHQMenu\.known\(\"prospects\"\); \},0\); )?renderStats\(\); renderVenues\(\); \};/.test(HQ)
    && /document\.addEventListener\("vp-prospects", function\(\)\{ prOptBack\(\); S\.prospectsKnown=true; (?:if\(window\.VPHQMenu && VPHQMenu\.known\) setTimeout\(function\(\)\{ VPHQMenu\.known\(\"prospects\"\); \},0\); )?if\(S\.venues\)\{ renderStats\(\); renderVenues\(\); \} \}\);/.test(HQ));

  /* row 237 review SHOULD (30 Nov 2026): a prospects request that never settles must not hold the cards and the Venues list on
     "Loading" for ever. Runs the REAL start-up block from hq.html with a load() that never answers and a fake setTimeout. */
  var pkBlock = (/\n    if\(!S\.prospectsKnown\)\{\n      var pk=[\s\S]*?\n    \}\n/.exec(HQ) || [''])[0];
  var pkS = { prospectsKnown: false }, pkPaint = [], pkTimers = [];
  var pkWin = { VPProspects: { load: function () { return new Promise(function () {}); } } };
  var pkRun = new Function('S', 'window', 'VPProspects', 'setTimeout', 'renderStats', 'renderVenues', pkBlock);
  if (pkBlock) pkRun(pkS, pkWin, pkWin.VPProspects, function (f, ms) { pkTimers.push([f, ms]); }, function () { pkPaint.push('stats'); }, function () { pkPaint.push('venues'); });
  check('row 237 SHOULD: a prospects load that never answers sets an 8 s fallback, and nothing paints before it fires',
    !!pkBlock && pkTimers.length === 1 && pkTimers[0][1] === 8000 && pkS.prospectsKnown === false && pkPaint.length === 0, [!!pkBlock, pkTimers.map(function (t) { return t[1]; }), pkS.prospectsKnown, pkPaint]);
  if (pkTimers.length) { pkTimers[0][0](); pkTimers[0][0](); }
  check('row 237 SHOULD: ...when it fires, the cards and the Venues list paint once (the flag is set; a second call does nothing)',
    pkS.prospectsKnown === true && pkPaint.join(',') === 'stats,venues', [pkS.prospectsKnown, pkPaint]);

  /* THE WORKED EXAMPLE IS 30 PLAYERS, AT THE PAGE'S OWN PRICE (Dean, 29 Oct 2026: so the money looks right for a smaller venue). */
  [['venueplay/nsw.html', /\$(\d+\.\d\d) a player if you join by/], ['venueplay/index.html', /sec-title">\$(\d+(?:\.\d\d)?) per player/]].forEach(function (c) {
    var page = readFile(c[0]), rate = parseFloat((c[1].exec(page) || [])[1]);
    /* 8 Nov 2026 (item 80A): the offer page has ONE price line, and the 30-player example sits in it. */
    var ex = (c[0] === 'venueplay/nsw.html' ? /A room of thirty is \$(\d+)\./ : /Then a pub with (\d+) players pays \$(\d+) a month\./).exec(page) || [];
    if (c[0] === 'venueplay/nsw.html') ex = [ex[0], '30', ex[1]];
    var want = { 'venueplay/nsw.html': 'A room of thirty is $75.', 'venueplay/index.html': 'Then a pub with 30 players pays $90 a month.' }[c[0]];
    check(c[0] + ': "' + want + '" exactly, worked from the page\'s own $' + rate + ' a player, and never "about" on a price',
      rate > 0 && ex[0] === want && parseInt(ex[2], 10) === rate * 30 && !/pays about \$/.test(page), [rate, ex[0]]);
  });

  if (bad) throw new Error('prospects tab: ' + bad + ' of ' + ran + ' failed');

  /* THE TWO PROSPECT JOURNEYS (Dean, 4 Nov 2026). Journey 1, never signed in: the link lasts 90 days from setup and every
     follow-up link ends at that same moment, so "expires in {days} days" is one true number; acting on the email (a tap on
     the link, a sign-in, a card, a cancel) stops the follow-ups AT SEND TIME; after the 90 days no link hands itself out:
     the sign-in page says the link has ended and a sales ticket opens for Dean; an HQ resend starts a fresh 90 days and
     re-dates the follow-ups; the automatic follow-ups never reset it. Journey 2 (signed in) is the card reminders. */
  section('7. The two journeys: a 90-day link from setup, follow-ups that count it down and stop when they act, the ended link, HQ restarting the clock');
  world();
  var T7 = Date.now();
  r = await setUp({ name: 'Journey Arms', send_welcome: true });
  var jv = DB.vp_venues.filter(function (x) { return x.name === 'Journey Arms'; })[0];
  var jlink = DB.vp_signin_links.filter(function (l) { return l.venue_id === jv.id; })[0];
  check('the welcome\'s link lasts 90 days FROM SETUP, not 14 from when the email goes', r.status === 200 && jlink && Math.abs(Date.parse(jlink.expires_at) - T7 - 90 * DAY) < 60000, jlink);
  age('Journey Arms', 3 * DAY + 3600000);
  var q7 = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  var j7 = ((q7.body || {}).prospects || []).filter(function (x) { return x.venue_id === jv.id; })[0] || {};
  check('the quiet list says the link\'s true end and the whole days left (3 days 1 hour in: 87 left), the follow-up day (3), and the Worker\'s 90', q7.body.link_days === 90 && j7.link_days_left === 87 && j7.nudge_day === 3 && Math.abs(Date.parse(j7.link_expires_at) - Date.parse(j7.created_at) - 90 * DAY) < 1000, j7);
  var DAY3 = 'Hey Sam,\n\nWe noticed you haven\'t logged in yet. Here\'s your sign-in link again. This link expires in {days} days.\n\nCheers,\nDean';
  var b7 = sent.length;
  var n7 = await call('/autopilot/prospect/nudge', { venue_id: jv.id, text: DAY3, subject: 'Your venueplay sign-in link again' }, AP);
  var m7 = sent[sent.length - 1] || {};
  var l7 = DB.vp_signin_links.filter(function (l) { return l.venue_id === jv.id && !l.used_at; })[0] || {};
  check('the day-3 follow-up goes with {days} filled from the link that was minted: "expires in 87 days", and the subject Dean chose', n7.status === 200 && n7.body.days_left === 87 && sent.length === b7 + 1 &&
    /This link expires in 87 days\./.test(m7.html || '') && (m7.html || '').indexOf('{days}') < 0 && m7.subject === 'Your venueplay sign-in link again', [n7.body, m7.subject]);
  check('...and that link ends at the SAME 90-day moment from setup as the quiet list says (never 90 days from now)', Math.abs(Date.parse(l7.expires_at) - Date.parse(j7.link_expires_at)) < 1000 && Date.parse(n7.body.expires_at) === Date.parse(l7.expires_at) && Date.parse(l7.expires_at) < Date.now() + 88 * DAY, [l7.expires_at, j7.link_expires_at]);
  check('...and the follow-up email adds NO "available for N days, until" line of its own (Dean, 23 Nov 2026: the link life is never told); the button line stays', !/available for \d+ days?/i.test(m7.html || '') && /The button opens your own account and nothing else\./.test(m7.html || ''), (m7.html || '').slice(-300));
  var nd = await call('/autopilot/prospect/nudge', { venue_id: jv.id, text: DAY3, subject: 'Your venueplay \u2014 link' }, AP);
  var nd2 = await call('/autopilot/prospect/nudge', { venue_id: jv.id, text: DAY3.replace('venueplay', 'VenuePlay').replace('Hey Sam', 'Hey Sam, VenuePlay here') }, AP);
  check('a subject or words with a long dash or VenuePlay: refused, nothing sent', nd.status === 400 && nd2.status === 400 && sent.length === b7 + 1, [nd.body, nd2.body]);
  age('Journey Arms', 89 * DAY + 3600000);
  var n29 = await call('/autopilot/prospect/nudge', { venue_id: jv.id, text: DAY3 }, AP);
  check('on the last day it says "expires in 1 day", singular', n29.status === 200 && n29.body.days_left === 1 && /This link expires in 1 day\./.test((sent[sent.length - 1] || {}).html || ''), [n29.body, ((sent[sent.length - 1] || {}).html || '').slice(0, 400)]);
  /* The text twin fills {days} the same way, from its own link (which ends at the same moment). */
  age('Journey Arms', 87 * DAY + 3600000);
  ENV.PROSPECT_SMS_ON = 'on'; ENV.CLICKSEND_USERNAME = 'rig'; ENV.CLICKSEND_API_KEY = 'rig-key';
  (row('Journey Arms') || {}).phone = '0432 071 622';
  var EXP = 'venueplay: Hi Sam, your free trial link for Journey Arms expires in {days} days. Tap to sign in, no password needed: {link} Questions? 07 5228 3667. Reply STOP to opt out';
  SMS.length = 0;
  /* REVIEW 18 DEC M1: the opt-out list read fails. 503 held (the Mac waits and retries), never 409 "opted out" (the Mac stops the
     venue's whole queue on a 409), nothing sent, no link made. */
  var _blipF = globalThis.fetch, linksB = DB.vp_signin_links.length;
  globalThis.fetch = function (url, opts) { if (String(url).indexOf('sms_opted_out') !== -1 && !(opts && opts.method && opts.method !== 'GET')) return RS(503, 'down'); return _blipF(url, opts); };
  var sBlip = await call('/autopilot/prospect/nudge-sms', { venue_id: jv.id, text: EXP }, AP);
  globalThis.fetch = _blipF;
  check('review 18 Dec M1: the opt-out list cannot be read: 503 held, never 409 "opted out", nothing sent, no link made',
    sBlip.status === 503 && sBlip.body.held === true && !sBlip.body.refused && SMS.length === 0 && DB.vp_signin_links.length === linksB, [sBlip.status, sBlip.body]);
  SMS.length = 0;
  var s7 = await call('/autopilot/prospect/nudge-sms', { venue_id: jv.id, text: EXP }, AP);
  var sb = ((SMS[0] || {}).body || {}).messages || [];
  check('the "expires in 3 days" text: {days} filled (3), {link} a real link, STOP kept', s7.status === 200 && sb.length === 1 && /expires in 3 days\./.test(sb[0].body) && sb[0].body.indexOf('{days}') < 0 && /\/app\/go#t=[A-Za-z0-9_-]{43}/.test(sb[0].body) && /Opt out: api\.venueplay\.com\.au\/stop\/[0-9a-f]{48}$/.test(sb[0].body), sb[0] && sb[0].body);
  var sl = DB.vp_signin_links.filter(function (l) { return l.venue_id === jv.id && !l.used_at; });
  var j27 = ((await call('/autopilot/prospects/quiet', undefined, AP, 'GET')).body.prospects || []).filter(function (x) { return x.venue_id === jv.id; })[0] || {};
  var slNew = sl[sl.length - 1] || {};
  check('the text\'s link ends at the same 90-day moment too (3 days off), and the email\'s link was not retired by it', sl.length >= 2 && Math.abs(Date.parse(slNew.expires_at) - Date.parse(j27.link_expires_at)) < 1000, [slNew.expires_at, j27.link_expires_at]);

  /* THEY ACTED ON THE EMAIL: each action, checked AT SEND TIME. A fresh venue for each, 3 days quiet, then the act, then
     the follow-up email and text are both refused with nothing sent. */
  async function actedWorld(name, act) {
    world(); ENV.PROSPECT_SMS_ON = 'on'; ENV.CLICKSEND_USERNAME = 'rig'; ENV.CLICKSEND_API_KEY = 'rig-key';
    /* An email login (a mobile login gets no one-click link at all), with a mobile on the prospect row for the text. */
    var sr = await setUp({ name: name, send_welcome: true });
    var v = DB.vp_venues.filter(function (x) { return x.name === name; })[0];
    (row(name) || {}).phone = '0432 071 622';
    age(name, 3 * DAY + 3600000);
    var tok = /#t=([A-Za-z0-9_-]{43})/.exec((sent[sent.length - 1] || {}).html || ''); tok = tok && tok[1];
    var qb = ((await call('/autopilot/prospects/quiet', undefined, AP, 'GET')).body.prospects || []).some(function (x) { return x.venue_id === v.id; });
    await act(v, tok);
    var eb = sent.length; SMS.length = 0;
    var ne = await call('/autopilot/prospect/nudge', { venue_id: v.id, text: DAY3 }, AP);
    var ns = await call('/autopilot/prospect/nudge-sms', { venue_id: v.id, text: EXP }, AP);
    return { quietBefore: qb, email: ne, sms: ns, sentMore: sent.length - eb, texts: SMS.length, sr: sr };
  }
  var a1 = await actedWorld('Tapped Arms', async function (v, tok) {
    /* The tap: Auth's generate_link answers (as Supabase does), the page would then verifyOtp; here the sign-in never finishes. */
    var plainFetch = globalThis.fetch;
    globalThis.fetch = function (url, opts) {
      var u = String(url);
      if (u.indexOf('/auth/v1/admin/generate_link') !== -1) return RS(200, { properties: { hashed_token: 'h' + Date.now(), verification_type: 'magiclink' } });
      /* The one conditional UPDATE: token_hash matches, unused, not expired; the rows come back (return=representation). */
      if (/\/rest\/v1\/vp_signin_links\?/.test(u) && opts && opts.method === 'PATCH' && /return=representation/.test((opts.headers || {}).Prefer || '')) {
        var qh = /token_hash=eq\.([0-9a-f]{64})/.exec(u), hit = DB.vp_signin_links.filter(function (l) { return qh && l.token_hash === qh[1] && !l.used_at && Date.parse(l.expires_at) > Date.now(); });
        hit.forEach(function (l) { l.used_at = JSON.parse(opts.body).used_at; });
        return RS(200, hit.map(function (l) { return { auth_user_id: l.auth_user_id, venue_id: l.venue_id }; }));
      }
      return plainFetch(url, opts);
    };
    var oc = await call('/auth/one-click', { t: tok });
    globalThis.fetch = plainFetch;
    if (oc.status !== 200) throw new Error('the tap did not open the link: ' + oc.status + ' ' + JSON.stringify(oc.body));
  });
  check('TAPPED THE LINK (even if the sign-in never finished): on the quiet list before, then the email AND the text are refused at send time, nothing sent', a1.quietBefore && a1.email.status === 409 && /opened their sign-in link/.test(a1.email.body.error) && a1.sms.status === 409 && a1.sentMore === 0 && a1.texts === 0, [a1.email.body, a1.sms.body]);
  var a2 = await actedWorld('Signed In Arms', async function (v) { var st = DB.vp_venue_staff.filter(function (x) { return x.venue_id === v.id; })[0]; AUTH.filter(function (u) { return u.id === st.auth_user_id; })[0].last_sign_in_at = new Date().toISOString(); });
  check('SIGNED IN: both refused at send time, nothing sent', a2.quietBefore && a2.email.status === 409 && /signed in since/.test(a2.email.body.error) && a2.sms.status === 409 && a2.sentMore === 0 && a2.texts === 0, [a2.email.body, a2.sms.body]);
  var a3 = await actedWorld('Card Added Arms', async function (v) { DB.venueplay_founding.filter(function (f) { return f.id === v.founding_id; })[0].stripe_subscription_id = 'sub_card'; });
  check('ADDED A CARD: both refused at send time, nothing sent', a3.quietBefore && a3.email.status === 409 && /not a prospect any more/.test(a3.email.body.error) && a3.sms.status === 409 && a3.sentMore === 0 && a3.texts === 0, [a3.email.body, a3.sms.body]);
  var a4 = await actedWorld('Cancelled Arms', async function (v) { (DB.vp_prospects.filter(function (p) { return p.venue_id === v.id; })[0]).cancelled_at = new Date().toISOString(); });
  check('CANCELLED: both refused at send time, nothing sent', a4.quietBefore && a4.email.status === 409 && a4.sms.status === 409 && a4.sentMore === 0 && a4.texts === 0, [a4.email.body, a4.sms.body]);
  check('CONTROL: the same world with no action sends both', (await actedWorld('Untouched Arms', async function () {})).email.status === 200);

  /* AFTER THE 90 DAYS: no link by itself. The follow-ups are refused; the sign-in page's "Send me a new link" answers
     ended, sends nothing, and opens ONE urgent sales ticket for Dean (buzzing like the other sales alerts). */
  world(); ENV.PROSPECT_SMS_ON = 'on'; ENV.CLICKSEND_USERNAME = 'rig'; ENV.CLICKSEND_API_KEY = 'rig-key';
  r = await setUp({ name: 'Ended Arms', send_welcome: true });   // an email login: it has a one-click link to tap
  var ev = DB.vp_venues.filter(function (x) { return x.name === 'Ended Arms'; })[0];
  (row('Ended Arms') || {}).phone = '0432 071 622';
  var etok = (/#t=([A-Za-z0-9_-]{43})/.exec((sent[sent.length - 1] || {}).html || '') || [])[1];
  age('Ended Arms', 91 * DAY);
  DB.vp_signin_links.forEach(function (l) { if (l.venue_id === ev.id) l.expires_at = new Date(Date.now() - DAY).toISOString(); });
  var eb2 = sent.length; SMS.length = 0;
  var en = await call('/autopilot/prospect/nudge', { venue_id: ev.id, text: DAY3 }, AP);
  var es = await call('/autopilot/prospect/nudge-sms', { venue_id: ev.id, text: EXP }, AP);
  check('day 91: the follow-up email and text are refused (ended), nothing sent, and the answer says to press Start a fresh 90 days in HQ', en.status === 409 && en.body.ended === true && /Press Start a fresh 90 days in HQ/.test(en.body.error) && es.status === 409 && /Press Start a fresh 90 days in HQ/.test(es.body.error) && sent.length === eb2 && SMS.length === 0, [en.body, es.body]);
  var oc91 = await call('/auth/one-click', { t: etok });
  check('the expired link itself: 410, the same as any dead link', oc91.status === 410, oc91.status);
  DB.vp_help_tickets = DB.vp_help_tickets || [];
  var emailsTo = function (addr) { return sent.filter(function (m) { return (m.to || []).indexOf(addr) >= 0; }).length; };
  var theirAddr = (row('Ended Arms') || {}).email, them0 = emailsTo(theirAddr);
  var rs91 = await call('/auth/one-click/resend', { t: etok });
  var tk = (DB.vp_help_tickets || []).filter(function (t) { return t.venue_id === ev.id; });
  check('"Send me a new link" after the 90 days: { ok, ended }, NO email to them, and ONE urgent SALES ticket for Dean that names the venue and how to resend, with its staff alert', rs91.status === 200 && rs91.body.ended === true && emailsTo(theirAddr) === them0 && tk.length === 1 && sent.length > eb2 &&
    tk[0].category === 'sales' && tk[0].priority === 'urgent' && /^Sign-in link ended: Ended Arms/.test(tk[0].subject) && /press Start a fresh 90 days/.test(tk[0].message) && /did not|no link goes by itself/.test(tk[0].message), [rs91.body, tk[0]]);
  check('...audited as signin_link_ended, with no token in it', DB.vp_admin_audit.some(function (a) { return a.action === 'signin_link_ended'; }) && JSON.stringify(DB.vp_admin_audit).indexOf(etok) < 0);
  await call('/auth/one-click/resend', { t: etok });
  check('a second tap: still ended, NOT a second ticket, still no email to them', (DB.vp_help_tickets || []).filter(function (t) { return t.venue_id === ev.id; }).length === 1 && emailsTo(theirAddr) === them0);
  var rsE = await call('/auth/one-click/resend', { e: theirAddr });
  check('by address instead of token: the same, ended and no link', rsE.status === 200 && rsE.body.ended === true && emailsTo(theirAddr) === them0, rsE.body);

  /* HQ (Dean, 6 Nov 2026): the normal Resend never renews the 90 days, so after them it is refused and names the one
     button that does; "Start a fresh 90 days" (fresh: true) gives a new window from the press, the follow-ups re-dated
     from there; the automatic follow-ups never reset it. */
  var T8 = Date.now();
  var hq0 = await call('/admin/signin-link', { venue_id: ev.id }, AS(ADMIN));
  check('HQ\'s normal Resend after the 90 days: refused, nothing sent, and it names "Start a fresh 90 days"', hq0.status === 409 && hq0.body.ended === true && /Start a fresh 90 days/.test(hq0.body.error || '') && emailsTo(theirAddr) === them0, hq0.body);
  var hq = await call('/admin/signin-link', { venue_id: ev.id, fresh: true }, AS(ADMIN));
  var hl = DB.vp_signin_links.filter(function (l) { return l.venue_id === ev.id && !l.used_at; })[0] || {};
  var ep = row('Ended Arms') || {};
  check('HQ Start a fresh 90 days after the 90 days: it goes, lasts a fresh 90 days from NOW, and the prospect is re-dated (link_from)', hq.status === 200 && hq.body.restarted === true && hq.body.redated === true && hq.body.days_left === 90 &&
    Math.abs(Date.parse(hl.expires_at) - T8 - 90 * DAY) < 60000 && Math.abs(Date.parse(ep.link_from) - T8) < 60000 && emailsTo(theirAddr) === them0 + 1, [hq.body, hl.expires_at, ep.link_from]);
  check('HQ\'s own resend email (pressed by hand) no longer tells a venue how long a 90-day link lasts (Dean, 23 Nov 2026: never mention 90 days): no "available for N days" line',
    !/available for \d+ days?/i.test((sent[sent.length - 1] || {}).html || '') && /Here is a fresh link to open your venueplay/.test((sent[sent.length - 1] || {}).html || ''), ((sent[sent.length - 1] || {}).html || '').slice(-300));
  check('...a short-lived link (a 14 or 30 day fallback, before migration 151 / 185) may still say how long it is available: "This link is available for 20 days, until ..."; a link of more than 31 days says nothing',
    /^This link is available for 20 days, until (Sun|Mon|Tue|Wed|Thu|Fri|Sat) \d+ [A-Z][a-z]+\.$/.test(vpaLinkAvailableWords(Date.now() + 20 * DAY - 3600000)) && vpaLinkAvailableWords(Date.now() + 87 * DAY) === '' && vpaLinkAvailableWords(Date.now() + 31 * DAY - 3600000) !== '');
  var q8 = ((await call('/autopilot/prospects/quiet', undefined, AP, 'GET')).body.prospects || []).filter(function (x) { return x.venue_id === ev.id; })[0] || {};
  check('...so the quiet list counts journey 1 from the resend: day 0, 90 days left, while days_since_setup still says 91', q8.nudge_day === 0 && q8.link_days_left === 90 && q8.days_since_setup === 91 && Math.abs(Date.parse(q8.link_from) - T8) < 60000, q8);
  var en2 = await call('/autopilot/prospect/nudge', { venue_id: ev.id, text: DAY3 }, AP);
  var hl2 = DB.vp_signin_links.filter(function (l) { return l.venue_id === ev.id && !l.used_at; })[0] || {};
  check('...and the follow-up works again, its link ending at the NEW 90-day moment, and it did not move link_from (automatic never resets)', en2.status === 200 && en2.body.days_left === 90 && Math.abs(Date.parse(hl2.expires_at) - T8 - 90 * DAY) < 60000 && (row('Ended Arms') || {}).link_from === ep.link_from, [en2.body, hl2.expires_at]);
  var hqAgain = await call('/admin/signin-link', { venue_id: ev.id }, AS(ADMIN));
  check('the HQ answer names the real expiry for the page to show, and a normal Resend inside the new 90 days keeps that end (not renewed)', /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) \d+ [A-Z][a-z]+$/.test(hqAgain.body.expires_words || '') && hqAgain.body.days_left === 90 && hqAgain.body.restarted === false && (row('Ended Arms') || {}).link_from === ep.link_from, hqAgain.body);
  FAIL['vp_prospects:PATCH'] = 3;
  var hq151 = await call('/admin/signin-link', { venue_id: ev.id, fresh: true }, AS(ADMIN));
  check('before migration 151 (link_from cannot be written): the link still goes for 90 days and HQ is told the follow-ups could not be re-dated', hq151.status === 200 && hq151.body.restarted === true && hq151.body.redated === false && /migration 151/.test(hq151.body.note || ''), hq151.body);
  FAIL = {};
  /* A login that is not a prospect's gets the ordinary 90 days too: tools/test-phone-signin.js section 3a. */
  delete ENV.PROSPECT_SMS_ON; delete ENV.CLICKSEND_USERNAME; delete ENV.CLICKSEND_API_KEY;

  /* DEAN, 11 DEC 2026: "prospects whose time has gone". A last-activity date per prospect, and a Lost group at the bottom,
     collapsed: never signed in 30+ days with no reply, paused 14+ days with no reply, or cancelled; Mark lost / Back to
     prospects; a reply, a sign-in or a game brings one back up by itself. Nothing is deleted. */
  section('8. Last activity and Lost (Dean, 11 Dec 2026)');
  world(); DB.vp_help_tickets = []; DB.vp_help_ticket_notes = []; DB.vp_sessions = []; DB.vp_game_reports = [];
  var NAMES8 = ['Never Thirty Arms', 'Never Replied Hotel', 'Never Twenty Nine Inn', 'Paused Long Tavern', 'Paused Played Club', 'Cancelled Bar', 'Fresh Pub', 'Note Reply Hotel'];
  for (var i8 = 0; i8 < NAMES8.length; i8++) await setUp({ name: NAMES8[i8], phone: '0432 071 6' + (10 + i8) });
  var vid8 = function (n) { return DB.vp_venues.filter(function (x) { return x.name === n; })[0].id; };
  var iso8 = function (agoDays) { return new Date(Date.now() - agoDays * DAY).toISOString(); };
  age('Never Thirty Arms', 31 * DAY); age('Never Replied Hotel', 31 * DAY); age('Never Twenty Nine Inn', 29 * DAY); age('Note Reply Hotel', 40 * DAY);
  age('Paused Long Tavern', 50 * DAY); age('Paused Played Club', 50 * DAY); age('Cancelled Bar', 10 * DAY); age('Fresh Pub', 2 * DAY);
  ['Paused Long Tavern', 'Paused Played Club'].forEach(function (n) { var r = row(n); r.first_signin_at = iso8(45); r.free_month_ends_at = iso8(15); r.paused_at = iso8(15); });
  row('Cancelled Bar').cancelled_at = iso8(3);
  row('Paused Played Club').card_choice_at = iso8(40);
  DB.vp_help_tickets.push({ id: 'tk81', ticket_no: 8101, venue_id: null, contact_email: row('Never Replied Hotel').email, channel: 'email', created_at: iso8(5) });
  DB.vp_help_tickets.push({ id: 'tk82', ticket_no: 8102, venue_id: vid8('Note Reply Hotel'), contact_email: null, channel: 'manual', created_at: iso8(39) });
  DB.vp_help_ticket_notes.push({ id: 'nt82', ticket_id: 'tk82', kind: 'email_in', created_at: iso8(4) });
  DB.vp_help_tickets.push({ id: 'tk83', ticket_no: 8103, venue_id: vid8('Never Thirty Arms'), contact_email: null, channel: 'manual', created_at: iso8(1) });   // ours, not a reply
  DB.vp_sessions.push({ id: 's81', venue_id: vid8('Paused Played Club'), is_demo: false, created_at: iso8(2) }, { id: 's82', venue_id: vid8('Paused Long Tavern'), is_demo: true, created_at: iso8(1) });
  var sentBefore8 = sent.length, prospectsBefore8 = DB.vp_prospects.length;
  var L8 = await list(), g8 = function (n) { return find(L8, n) || {}; };
  check('every prospect carries last_activity_at and what it was (set up, a reply, a game, an email into their ticket)',
    g8('Never Thirty Arms').last_activity === 'set_up' && g8('Never Replied Hotel').last_activity === 'reply' && g8('Note Reply Hotel').last_activity === 'reply' &&
    g8('Paused Played Club').last_activity === 'game' && g8('Paused Long Tavern').last_activity === 'first_sign_in' && g8('Cancelled Bar').activity_known === true &&
    Math.abs(Date.parse(g8('Never Replied Hotel').last_activity_at) - Date.parse(iso8(5))) < 5000, NAMES8.map(function (n) { return n + ':' + g8(n).last_activity; }));
  check('never signed in, set up 31 days ago, no reply: Lost (never); our own manual ticket is not a reply', g8('Never Thirty Arms').lost === true && g8('Never Thirty Arms').lost_why === 'never', g8('Never Thirty Arms'));
  check('...the same with a reply 5 days ago, or an email into their ticket 4 days ago: not Lost', g8('Never Replied Hotel').lost === false && g8('Note Reply Hotel').lost === false, [g8('Never Replied Hotel').lost_why, g8('Note Reply Hotel').lost_why]);
  check('never signed in, 29 days: not Lost yet', g8('Never Twenty Nine Inn').lost === false);
  check('paused 15 days, nothing since (a demo is not a game): Lost (paused); paused but played 2 days ago: not Lost',
    g8('Paused Long Tavern').lost === true && g8('Paused Long Tavern').lost_why === 'paused' && g8('Paused Played Club').lost === false, [g8('Paused Long Tavern').lost_why, g8('Paused Played Club').lost_why]);
  check('cancelled: Lost (cancelled); a fresh one is not', g8('Cancelled Bar').lost === true && g8('Cancelled Bar').lost_why === 'cancelled' && g8('Fresh Pub').lost === false);
  var order8 = L8.body.prospects.map(function (p) { return !!p.lost; });
  check('Lost ones sort below everyone, are counted, and are never "to call" (the red count)', order8.indexOf(true) === order8.length - 3 && order8.slice(-3).every(Boolean) && L8.body.lost_count === 3 &&
    L8.body.follow_up_count === L8.body.prospects.filter(function (p) { return p.flag && !p.lost; }).length && g8('Never Thirty Arms').flag === 'no_sign_in', [order8, L8.body.lost_count, L8.body.follow_up_count]);
  check('nothing is deleted or sent by it', DB.vp_prospects.length === prospectsBefore8 && L8.body.prospects.length === NAMES8.length && sent.length === sentBefore8);
  // Mark lost / Back to prospects.
  var F8 = vid8('Fresh Pub'), C8 = vid8('Cancelled Bar');
  var ms8 = await call('/admin/prospect/lost', { venue_id: F8 }, AS(STAFF));
  var mx8 = await call('/admin/prospect/lost', { venue_id: U(4040) }, AS(ADMIN));
  check('Mark lost: a staff admin is refused, a venue that is not a prospect is refused, nothing written', ms8.status === 403 && mx8.status === 404 && auditOf8().length === 0, [ms8, mx8]);
  function auditOf8() { return DB.vp_admin_audit.filter(function (a) { return /^prospect_(un)?marked_lost$/.test(a.action); }); }
  var mk8 = await call('/admin/prospect/lost', { venue_id: F8 }, AS(ACCTS));
  check('accounts taps Mark lost on a fresh one: one audit row, and it is Lost (marked)', mk8.status === 200 && mk8.body.lost === true && auditOf8().length === 1 && auditOf8()[0].target === 'venue:' + F8 && auditOf8()[0].actor_label === 'Accounts' &&
    find(await list(), 'Fresh Pub').lost_why === 'marked', mk8);
  var fv8 = DB.vp_venues.filter(function (x) { return x.id === F8; })[0], fs8 = DB.vp_venue_staff.filter(function (x) { return x.venue_id === F8; })[0];
  AUTH.filter(function (u) { return u.id === fs8.auth_user_id; })[0].last_sign_in_at = new Date(Date.now() + 60000).toISOString();
  var fr8 = find(await list(), 'Fresh Pub');
  check('...then they sign in: back up by itself, no tap needed (the mark stays in the record)', fr8.lost === false && fr8.lost_mark === 'lost' && fr8.last_activity === 'sign_in' && !!fv8, fr8);
  var bk8 = await call('/admin/prospect/lost', { venue_id: C8, undo: true }, AS(ADMIN));
  var cb8 = find(await list(), 'Cancelled Bar');
  check('Back to prospects on a cancelled one: out of Lost, and the tap counts as its last activity', bk8.status === 200 && bk8.body.lost === false && cb8.lost === false && cb8.lost_mark === 'back' && cb8.last_activity === 'back', cb8);
  // A read that fails never buries anyone.
  FAIL['vp_help_tickets:GET'] = 5;
  var L8f = await list();
  FAIL = {};
  check('replies could not be read: nobody is put in Lost automatically (activity_known false); a manual mark still holds',
    find(L8f, 'Never Thirty Arms').lost === false && find(L8f, 'Never Thirty Arms').activity_known === false && find(L8f, 'Paused Long Tavern').lost === false, [find(L8f, 'Never Thirty Arms').lost_why, find(L8f, 'Paused Long Tavern').lost_why]);
  // The HQ pane: Lost at the very bottom, collapsed, with the taps.
  var P8 = readFile('venueplay/app/vp-prospects-hq.js'), POSTS8 = [];
  var W8 = { VP: { getClient: function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: ADMIN } } }); } } }; } }, setTimeout: function () {}, CustomEvent: function () {},
    fetch: function (url, opts) { POSTS8.push({ url: url, body: JSON.parse(opts.body) }); return Promise.resolve({ status: 200, ok: true, json: function () { return Promise.resolve({ ok: true }); } }); } };
  W8.document = { readyState: 'complete', getElementById: function () { return null; }, addEventListener: function () {} };
  (new Function('window', P8))(W8);
  var T8x = W8.VPProspects._t;
  var lh8 = T8x.listHtml(L8.body);
  var lostAt = lh8.indexOf('data-pr-lost-toggle'), lastLiveCard = lh8.lastIndexOf('data-pr-id=');
  check('HQ: "Lost 3" is one collapsed button at the very bottom; no Lost card is drawn until it is opened; the head counts only live ones',
    lostAt > -1 && /Lost <span class="mono">3<\/span>/.test(lh8) && /aria-expanded="false">Lost/.test(lh8) && lastLiveCard < lostAt && lh8.indexOf('Never Thirty Arms') === -1 &&
    /Prospects <span class="mono">5<\/span>/.test(lh8), lh8.slice(Math.max(0, lostAt - 200), lostAt + 400));
  T8x.S.lostOpen = true;
  var lo8 = T8x.listHtml(L8.body);
  check('opened: the three Lost cards, each with "Back to prospects" and why it is there; a live card has "Mark lost" and its last activity',
    lo8.indexOf('Never Thirty Arms') > lo8.indexOf('data-pr-lost-toggle') && (lo8.match(/data-pr-back="/g) || []).length === 3 &&
    /Why it is in Lost<\/span><span data-pr-lostwhy="1">Never signed in, set up 30 or more days ago, and no reply/.test(lo8) && (lo8.match(/data-pr-lost="/g) || []).length === 5 &&
    /Last activity<\/span><span data-pr-activity="1">[A-Z][a-z]{2} \d+ [A-Z][a-z]{2} \(5 days ago\), replied to us/.test(lo8), lo8.slice(0, 300));
  T8x.S.lostOpen = false;
  var btn8 = { disabled: false, textContent: 'Mark lost', hasAttribute: function (k) { return k === 'data-pr-lost'; }, getAttribute: function (k) { return k === 'data-pr-lost' ? F8 : null; } };
  await T8x.lostAct(btn8);
  check('Mark lost posts /admin/prospect/lost for that venue; Back to prospects posts undo', POSTS8[0] && /\/admin\/prospect\/lost$/.test(POSTS8[0].url) && POSTS8[0].body.venue_id === F8 && POSTS8[0].body.undo === undefined, POSTS8);
  check('no em dashes in the new words', !/\u2014/.test(P8));

  section('8b. Review 12 Dec 2026: a pending call, a Called mark, an unreadable sign-in and a cancelled reply never leave a prospect in Lost');
  world(); DB.vp_help_tickets = []; DB.vp_help_ticket_notes = []; DB.vp_sessions = []; DB.vp_game_reports = [];
  var N8b = ['Call Requested Arms', 'Called Yesterday Inn', 'Called Long Ago Inn', 'Unreadable Sign In Hotel', 'Cancelled Replied Pub', 'Cancelled Quiet Pub'];
  for (var j8 = 0; j8 < N8b.length; j8++) await setUp({ name: N8b[j8], phone: '0432 071 7' + (10 + j8) });
  var v8b = function (n) { return DB.vp_venues.filter(function (x) { return x.name === n; })[0].id; };
  var i8b = function (d) { return new Date(Date.now() - d * DAY).toISOString(); };
  ['Call Requested Arms', 'Called Yesterday Inn', 'Called Long Ago Inn', 'Unreadable Sign In Hotel'].forEach(function (n) { age(n, 40 * DAY); });
  age('Cancelled Replied Pub', 20 * DAY); age('Cancelled Quiet Pub', 20 * DAY);
  row('Call Requested Arms').call_requested = true;
  row('Called Yesterday Inn').called_at = i8b(1); row('Called Yesterday Inn').called_label = 'Dean';
  row('Called Long Ago Inn').called_at = i8b(31); row('Called Long Ago Inn').called_label = 'Dean';
  row('Cancelled Replied Pub').cancelled_at = i8b(10); row('Cancelled Quiet Pub').cancelled_at = i8b(10);
  DB.vp_help_tickets.push({ id: 'tk8b', ticket_no: 8201, venue_id: v8b('Cancelled Replied Pub'), contact_email: null, channel: 'email', created_at: i8b(2) });
  var us8 = DB.vp_venue_staff.filter(function (x) { return x.venue_id === v8b('Unreadable Sign In Hotel'); })[0];
  AUTH = AUTH.filter(function (u) { return u.id !== us8.auth_user_id; });   // Auth cannot answer for this login: sign_in_known false
  var L8b = await list(), g8b = function (n) { return find(L8b, n) || {}; };
  check('M2: asked for a call, never signed in, 40 days: NOT Lost, still flagged and still counted to call', g8b('Call Requested Arms').lost === false && g8b('Call Requested Arms').flag === 'call_requested' &&
    L8b.body.follow_up_count >= 1 && L8b.body.prospects[0].name === 'Call Requested Arms', [g8b('Call Requested Arms').lost_why, L8b.body.follow_up_count]);
  check('M2: rang yesterday (Called), never signed in, 40 days: NOT Lost; rang 31 days ago: Lost (never)', g8b('Called Yesterday Inn').lost === false && g8b('Called Long Ago Inn').lost === true && g8b('Called Long Ago Inn').lost_why === 'never',
    [g8b('Called Yesterday Inn').lost_why, g8b('Called Long Ago Inn').lost_why]);
  check('S2: a sign-in Auth could not read is never "never signed in": NOT Lost', g8b('Unreadable Sign In Hotel').sign_in_known === false && g8b('Unreadable Sign In Hotel').lost === false, g8b('Unreadable Sign In Hotel'));
  check('S3: cancelled, then they replied after the cancel: back up by itself; cancelled with nothing since: Lost', g8b('Cancelled Replied Pub').lost === false && g8b('Cancelled Quiet Pub').lost === true && g8b('Cancelled Quiet Pub').lost_why === 'cancelled',
    [g8b('Cancelled Replied Pub').lost_why, g8b('Cancelled Quiet Pub').lost_why]);
  await call('/admin/prospect/lost', { venue_id: v8b('Call Requested Arms') }, AS(ADMIN));
  check('...HQ\'s own Mark lost still holds, even on a call request', find(await list(), 'Call Requested Arms').lost_why === 'marked');

  /* DEAN, 15 DEC 2026 (Jobs: "sink quiet prospects (no reply 2+ weeks) to the bottom"; hq-dean-questions-11dec item 6): on HQ's
     list only, a prospect with nothing from them AND nothing from us for 14 days sits under "Quiet for 2 weeks or more",
     below the active ones and above Lost. A read that fails sinks nobody. */
  section('9. Gone quiet: no reply and nothing from us for 2 weeks sinks below the active ones (Dean, 15 Dec 2026)');
  world(); DB.vp_help_tickets = []; DB.vp_help_ticket_notes = []; DB.vp_sessions = []; DB.vp_game_reports = [];
  var N9 = ['Active Arms', 'Quiet Never Inn', 'Messaged Recently Hotel', 'Process Text Tavern', 'Helpdesk Reply Club', 'Old Reply Bar', 'Asked Call Pub', 'Lost Thirty Arms', 'Unread Sign In Inn', 'Call Them Quiet Inn'];
  var PH9 = ['Active Arms', 'Asked Call Pub', 'Call Them Quiet Inn'];   // the rest have no number, so no call flag
  for (var k9 = 0; k9 < N9.length; k9++) await setUp(PH9.indexOf(N9[k9]) > -1 ? { name: N9[k9], phone: '0432 071 8' + (10 + k9) } : { name: N9[k9] });
  var v9 = function (n) { return DB.vp_venues.filter(function (x) { return x.name === n; })[0].id; };
  var i9 = function (d) { return new Date(Date.now() - d * DAY).toISOString(); };
  N9.forEach(function (n) {
    age(n, (n === 'Active Arms' ? 2 : n === 'Lost Thirty Arms' ? 31 : 20) * DAY);
    if (n !== 'Active Arms') DB.vp_prospect_welcomes.filter(function (w) { return w.venue_id === v9(n); }).forEach(function (w) { w.send_at = i9(n === 'Lost Thirty Arms' ? 31 : 20); w.status = 'sent'; });
  });
  row('Asked Call Pub').call_requested = true;
  var us9 = DB.vp_venue_staff.filter(function (x) { return x.venue_id === v9('Unread Sign In Inn'); })[0];
  AUTH = AUTH.filter(function (u) { return u.id !== us9.auth_user_id; });   // Auth cannot answer: its sign-in is not known
  DB.vp_admin_audit.push({ id: 'a91', action: 'prospect_reminder_sent', target: 'venue:' + v9('Messaged Recently Hotel'), detail: { day: 3 }, created_at: i9(3) });
  DB.vp_admin_audit.push({ id: 'a92', action: 'prospect_process_sms_sent', target: 'process:day6:' + v9('Process Text Tavern'), detail: { venue_id: v9('Process Text Tavern'), step: 'day6' }, created_at: i9(2) });
  DB.vp_admin_audit.push({ id: 'a93', action: 'prospect_nudge_sent', target: 'venue:' + v9('Quiet Never Inn'), detail: {}, created_at: i9(15) });   // ours, but 15 days ago
  DB.vp_help_tickets.push({ id: 'tk91', ticket_no: 9101, venue_id: v9('Helpdesk Reply Club'), contact_email: null, channel: 'manual', created_at: i9(19) });
  DB.vp_help_ticket_notes.push({ id: 'nt91', ticket_id: 'tk91', kind: 'reply', created_at: i9(1) });
  DB.vp_help_tickets.push({ id: 'tk92', ticket_no: 9102, venue_id: null, contact_email: row('Old Reply Bar').email, channel: 'email', created_at: i9(16) });
  var sent9 = sent.length;
  var L9 = await list(), g9 = function (n) { return find(L9, n) || {}; };
  var quiet9 = N9.filter(function (n) { return g9(n).gone_quiet === true; });
  check('quiet for 14+ days, both ways: Quiet Never Inn (set up 20 days, our follow-up 15 days ago) and Old Reply Bar (their reply 16 days ago); nobody else',
    JSON.stringify(quiet9) === JSON.stringify(['Quiet Never Inn', 'Old Reply Bar']) && L9.body.gone_quiet_count === 2 && L9.body.gone_quiet_days === 14 && L9.body.gone_quiet_known === true,
    [quiet9, L9.body.gone_quiet_count, L9.body.gone_quiet_known]);
  check('a message from us inside 14 days keeps one up: a card reminder 3 days ago, the Mac\'s text 2 days ago (lock target), a help desk reply yesterday',
    g9('Messaged Recently Hotel').gone_quiet === false && g9('Process Text Tavern').gone_quiet === false && g9('Helpdesk Reply Club').gone_quiet === false &&
    Math.abs(Date.parse(g9('Messaged Recently Hotel').last_contact_at) - Date.parse(i9(3))) < 5000 && Math.abs(Date.parse(g9('Helpdesk Reply Club').last_contact_at) - Date.parse(i9(1))) < 5000,
    N9.map(function (n) { return n + ':' + g9(n).gone_quiet + ':' + g9(n).last_contact_at; }));
  check('review 15 Dec M1: set up 20 days ago but Auth could not say when they last signed in: never sunk', g9('Unread Sign In Inn').sign_in_known === false && g9('Unread Sign In Inn').gone_quiet === false, g9('Unread Sign In Inn'));
  check('a "Call them" one (never signed in, a phone, 20 days, nothing either way) never sinks: it stays up top and keeps counting on the red number',
    g9('Call Them Quiet Inn').flag === 'no_sign_in' && g9('Call Them Quiet Inn').gone_quiet === false && L9.body.prospects.indexOf(g9('Call Them Quiet Inn')) < 7 &&
    L9.body.follow_up_count === L9.body.prospects.filter(function (p) { return p.flag && !p.lost; }).length && L9.body.follow_up_count >= 2, [g9('Call Them Quiet Inn').flag, g9('Call Them Quiet Inn').gone_quiet, L9.body.follow_up_count]);
  check('set up 2 days ago is active; one waiting on a call it asked for is never quiet; a Lost one is Lost, not quiet',
    g9('Active Arms').gone_quiet === false && g9('Asked Call Pub').gone_quiet === false && g9('Lost Thirty Arms').lost === true && g9('Lost Thirty Arms').gone_quiet === false,
    [g9('Active Arms').gone_quiet, g9('Asked Call Pub').gone_quiet, g9('Lost Thirty Arms').lost_why]);
  var ord9 = L9.body.prospects.map(function (p) { return p.lost ? 'L' : p.gone_quiet ? 'Q' : 'A'; }).join('');
  check('the order: every active one, then the quiet ones, then Lost; the call request still first', ord9 === 'AAAAAAAQQL' && L9.body.prospects[0].name === 'Asked Call Pub' &&
    [L9.body.prospects[7].name, L9.body.prospects[8].name].sort().join() === 'Old Reply Bar,Quiet Never Inn', [ord9, L9.body.prospects.map(function (p) { return p.name; })]);
  check('nothing is sent, stored or deleted by it', sent.length === sent9 && L9.body.prospects.length === N9.length && DB.vp_prospects.every(function (r) { return !('gone_quiet' in r); }));
  var tix9 = DB.vp_help_tickets; DB.vp_help_tickets = [];   // so only the quiet read touches vp_help_ticket_notes
  FAIL['vp_help_ticket_notes:GET'] = 1;
  var L9f = await list();
  FAIL = {}; DB.vp_help_tickets = tix9;
  check('our messages could not be read: nobody sinks (fails open) and HQ is told; activity itself was fine',
    L9f.body.gone_quiet_known === false && L9f.body.gone_quiet_count === 0 && find(L9f, 'Quiet Never Inn').gone_quiet === false && find(L9f, 'Quiet Never Inn').activity_known === true,
    [L9f.body.gone_quiet_known, L9f.body.gone_quiet_count, (find(L9f, 'Quiet Never Inn') || {}).activity_known]);
  var bk9 = await call('/admin/prospect/lost', { venue_id: v9('Quiet Never Inn'), undo: true }, AS(ADMIN));
  check('HQ\'s "Back to prospects" on a quiet one counts as fresh: back up', bk9.status === 200 && find(await list(), 'Quiet Never Inn').gone_quiet === false);
  DB.vp_admin_audit = DB.vp_admin_audit.filter(function (a) { return a.action !== 'prospect_unmarked_lost'; });
  check('the autopilot\'s list is not touched (no gone_quiet on it)', !((((await call('/autopilot/prospects/quiet', undefined, AP, 'GET')).body || {}).prospects || []).some(function (p) { return 'gone_quiet' in p; })));
  // The HQ pane.
  var P9 = readFile('venueplay/app/vp-prospects-hq.js');
  var W9 = { VP: { getClient: function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: ADMIN } } }); } } }; } }, setTimeout: function () {}, CustomEvent: function () {},
    fetch: function () { return Promise.resolve({ status: 200, ok: true, json: function () { return Promise.resolve({ ok: true }); } }); } };
  W9.document = { readyState: 'complete', getElementById: function () { return null; }, addEventListener: function () {} };
  (new Function('window', P9))(W9);
  var T9 = W9.VPProspects._t, h9 = T9.listHtml(L9.body);
  var div9 = h9.indexOf('data-pr-quietgrp'), at9 = function (n) { return h9.indexOf('>' + n + '<') > -1 ? h9.indexOf('>' + n + '<') : h9.indexOf(n); };
  check('HQ: "Quiet for 2 weeks or more 2" divider, the active cards above it, the two quiet cards under it, Lost below that',
    div9 > -1 && /Quiet for 2 weeks or more <span class="mono">2<\/span>/.test(h9) && at9('Active Arms') < div9 && at9('Messaged Recently Hotel') < div9 && at9('Asked Call Pub') < div9 &&
    at9('Quiet Never Inn') > div9 && at9('Old Reply Bar') > div9 && h9.indexOf('data-pr-lost-toggle') > at9('Old Reply Bar'), h9.slice(Math.max(0, div9 - 100), div9 + 500));
  check('...each quiet card still has its one-tap Mark lost', (h9.slice(div9, h9.indexOf('data-pr-lost-toggle')).match(/data-pr-lost="/g) || []).length === 2);
  T9.S.sort = 'newest';
  var hn9 = T9.listHtml(L9.body), dn9 = hn9.indexOf('data-pr-quietgrp');
  check('another sort keeps the groups: Newest set up still puts the quiet ones under the divider', dn9 > -1 && hn9.indexOf('Quiet Never Inn') > dn9 && hn9.indexOf('Active Arms') < dn9);
  T9.S.sort = 'call';
  var none9 = JSON.parse(JSON.stringify(L9.body)); none9.prospects.forEach(function (p) { p.gone_quiet = false; });
  check('no quiet ones: no divider at all', T9.listHtml(none9).indexOf('Quiet for 2 weeks') === -1);
  var qs9 = P9.slice(P9.indexOf('function quietHtml'), P9.indexOf('function headHtml'));
  check('the new words: no em or en dashes, never a capital VenuePlay', qs9.length > 50 && !/[\u2013\u2014]/.test(qs9) && !/VenuePlay/.test(qs9));

  print(''); print(bad ? bad + ' OF ' + ran + ' CHECKS FAILED' : 'ALL ' + ran + ' CHECKS PASSED');   // review 18 Dec: it said ALL PASSED over a FAIL line
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
