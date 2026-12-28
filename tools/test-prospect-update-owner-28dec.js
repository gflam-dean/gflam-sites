/* HQ > PROSPECTS > EDIT DETAILS: WHO MAY MOVE A SIGN-IN (audit 28 Dec A14-15 F2). RUN, NOT WORD-SEARCHED.

   POST /admin/prospect/update is owner + accounts, and its email and mobile can move the venue's sign-in. Its
   sibling /admin/login-mobile is owner only ("the new holder can sign in") and refuses an HQ login. Now:
     1. accounts on a prospect with NO card can still change the email and mobile (as before)
     2. accounts on a CARD-ADDED venue is refused (403) for the email and for the mobile, nothing written, the refusal
        audited; accounts still changes the contact name and the phone to call
     3. the owner on a card-added venue can change both
     4. a login that is a venueplay staff (HQ) login: its email and mobile are refused (409) for the owner AND accounts
     5. the HQ page: the list carries my_role; the Edit form locks email and mobile for accounts on a card-added venue
        and Save never sends them; the owner's form is open; no em dash
     2b. (review r1) invoice, on us (comp) and group venues: the same owner-only rule, by a direct POST
     2c. (review r1) the phone side door: with no 04 mobile on the account, a mobile typed as the phone to call is a
         mobile change (the sign-in text goes to it); a landline is not
   Harness: the 6 Nov prospect edit suite's (the REAL billing Worker through its REAL router).
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-prospect-update-owner-28dec.js */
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


/* The fake Auth also takes an admin PUT (the login's email or mobile changed), and a PATCH that asks for the rows
   back gets them, as PostgREST does with Prefer: return=representation. */
var PUTS = [], MM_STATUS = 'success', MM_HTTP = 200, MM_CALLS = 0;
var outerFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  /* MOBILE MESSAGE (4 Nov 2026), the provider the sign-in codes use: its answer as its API documents it. Recorded in
     SMS in the same shape as the ClickSend backup's, with which provider it was. */
  if (u === 'https://api.mobilemessage.com.au/v1/messages' && method === 'POST') {
    MM_CALLS++;
    var mb = JSON.parse(opts.body).messages[0];
    if (MM_HTTP !== 200 || MM_STATUS !== 'success') { if (MM_STATUS === 'blocked') SMS.push({ mm: true, blocked: true, auth: opts.headers.Authorization, body: { messages: [{ to: mb.to, body: mb.message, from: mb.sender, ref: mb.custom_ref }] } });
      return RS(MM_HTTP, { status: 'complete', results: [{ status: MM_STATUS, message_id: null }] }); }
    SMS.push({ mm: true, auth: opts.headers.Authorization, body: { messages: [{ to: mb.to, body: mb.message, from: mb.sender, ref: mb.custom_ref }] } });
    return RS(200, { status: 'complete', results: [{ status: 'success', message_id: 'mm_' + SMS.length, cost: 1 }] });
  }
  var one = /\/auth\/v1\/admin\/users\/([0-9a-fA-F-]{36})/.exec(u);
  if (one && method === 'PUT') {
    var b = JSON.parse(opts.body), hit = AUTH.filter(function (x) { return x.id === one[1]; })[0];
    PUTS.push({ id: one[1], body: b });
    if (!hit) return RS(404, { msg: 'not found' });
    if (PUT_FAIL) { PUT_FAIL = false; return RS(422, { msg: 'email address is invalid' }); }
    if (b.email) hit.email = b.email; if (b.phone) hit.phone = String(b.phone).replace('+', '');
    return RS(200, hit);
  }
  var h = (opts && opts.headers) || {};
  if (method === 'PATCH' && /return=representation/.test(h.Prefer || h.prefer || '')) {
    var m = /\/rest\/v1\/([a-zA-Z_]+)\??(.*)$/.exec(u);
    if (m && !(FAIL[m[1] + ':PATCH'] > 0)) {
      var q = parseQ(m[2]), o2 = JSON.parse(opts.body), hits = tbl(m[1]).filter(function (r) { return match(r, q); });
      hits.forEach(function (r) { for (var k in o2) r[k] = o2[k]; });
      return RS(200, hits);
    }
  }
  return outerFetch(url, opts);
};
var PUT_FAIL = false;
var REAL_NOW = Date.now.bind(Date), CLOCK = null;
Date.now = function () { return CLOCK == null ? REAL_NOW() : CLOCK; };
/* The next Brisbane weekday (dow 0 Sunday .. 6 Saturday) at h:m, after the real now, as UTC ms. */
function bne(dow, h, m) {
  var t = REAL_NOW() + 10 * 3600000, d = new Date(t);
  var base = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h, m || 0) - 10 * 3600000;
  var add = (dow - d.getUTCDay() + 7) % 7 || 7;
  return base + add * DAY;
}
function venueOf(name) { return DB.vp_venues.filter(function (x) { return x.name === name; })[0] || {}; }
function acctOf(name) { var v = venueOf(name); return DB.venueplay_founding.filter(function (f) { return f.id === v.founding_id; })[0] || {}; }
function loginOf(name) { var r = row(name) || {}; return AUTH.filter(function (u) { return u.id === r.auth_user_id; })[0] || {}; }
function audits(action) { return DB.vp_admin_audit.filter(function (a) { return a.action === action; }); }
function snap() { return JSON.stringify([DB.vp_prospects, DB.venueplay_founding, AUTH, DB.vp_signin_links]); }
async function upd(body, who) { return call('/admin/prospect/update', body, who === null ? {} : AS(who || ADMIN)); }

(async function () {
  section('1. Accounts, a prospect with no card: email and mobile still change');
  world();
  await setUp({ name: 'No Card Pub', send_welcome: false });
  var nc = venueOf('No Card Pub');
  var r1 = await upd({ venue_id: nc.id, email: 'new@nocard.example', mobile: '0412 000 111' }, ACCTS);
  check('200, the login takes the new email and the mobile', r1.status === 200 && loginOf('No Card Pub').email === 'new@nocard.example' && loginOf('No Card Pub').phone === '61412000111' && r1.body.login_email_changed === true, r1.body);
  var a1 = audits('prospect_details_changed').slice(-1)[0] || {};
  check('...audited: who (Accounts) and the email from and to', a1.actor_label === 'Accounts' && a1.detail.changes.email.to === 'new@nocard.example', a1);

  section('2. Accounts, a CARD-ADDED venue: email and mobile refused, name and phone still change');
  await setUp({ name: 'Paying Hotel', send_welcome: false });
  var pv = venueOf('Paying Hotel');
  acctOf('Paying Hotel').status = 'card_on_file';
  var before = snap(), nRef = audits('prospect_details_refused').length, nChg = audits('prospect_details_changed').length, nPut = PUTS.length;
  var r2e = await upd({ venue_id: pv.id, email: 'thief@x.example' }, ACCTS);
  check('the email: 403, in plain words, nothing changed (no Auth PUT, no record)', r2e.status === 403 && /is signed up \(a card, an invoice, on us or a group\), so only the HQ owner can change its sign-in email or mobile/.test(r2e.body.error || '') && /Nothing was changed/.test(r2e.body.error) && snap() === before && PUTS.length === nPut && r2e.body.code === 'signed_up_owner_only', r2e.body);
  var r2m = await upd({ venue_id: pv.id, mobile: '0499 888 777' }, ACCTS);
  check('the mobile: 403, nothing changed', r2m.status === 403 && snap() === before && PUTS.length === nPut, r2m.body);
  var r2b = await upd({ venue_id: pv.id, email: 'thief@x.example', contact_name: 'Pat' }, ACCTS);
  check('email with a name in the same Save: refused whole, the name is not half-saved', r2b.status === 403 && snap() === before, r2b.body);
  var rf = audits('prospect_details_refused');
  check('...each refusal audited: who, the venue, the fields asked for, why', rf.length === nRef + 3 && rf[nRef].actor_label === 'Accounts' && rf[nRef].target === 'venue:' + pv.id && rf[nRef].detail.asked.join() === 'email' && rf[nRef].detail.why === 'signed_up_owner_only' && rf[nRef + 1].detail.asked.indexOf('mobile') !== -1, rf.slice(nRef));
  check('...and no prospect_details_changed row', audits('prospect_details_changed').length === nChg);
  var r2n = await upd({ venue_id: pv.id, contact_name: 'Pat Lee', phone: '07 5228 1111' }, ACCTS);
  check('accounts still changes the contact name and the phone to call', r2n.status === 200 && row('Paying Hotel').contact_name === 'Pat Lee' && row('Paying Hotel').phone === '(07) 5228 1111', r2n.body);
  var r2same = await upd({ venue_id: pv.id, email: row('Paying Hotel').email, contact_name: 'Pat Lee' }, ACCTS);
  check('the form sending the email unchanged is not a change, so not refused', r2same.status === 200 && r2same.body.changed.length === 0, r2same.body);
  delete acctOf('Paying Hotel').status; acctOf('Paying Hotel').stripe_subscription_id = 'sub_123';
  var r2s = await upd({ venue_id: pv.id, email: 'thief@x.example' }, ACCTS);
  check('a subscription (stripe_subscription_id) counts as a card too: 403', r2s.status === 403, r2s.body);

  section('2b. Invoice, on us (comp) and group venues: not on the list, but a direct POST of the venue_id is refused the same (review r1 MUST)');
  var KINDS = [['Invoice Inn', function (a, v) { a.bill_by_invoice = true; }], ['Comp Club', function (a, v) { a.status = 'comp'; }], ['Group Tavern', function (a, v) { v.group_id = U(600); }]];
  for (var ki = 0; ki < KINDS.length; ki++) {
    await setUp({ name: KINDS[ki][0], send_welcome: false });
    KINDS[ki][1](acctOf(KINDS[ki][0]), venueOf(KINDS[ki][0]));
    var kid = venueOf(KINDS[ki][0]).id, bk = snap(), pk = PUTS.length;
    var rke = await upd({ venue_id: kid, email: 'grab' + ki + '@x.example' }, ACCTS);
    var rkm = await upd({ venue_id: kid, mobile: '0466 55' + ki + ' 444' }, ACCTS);
    check(KINDS[ki][0] + ': accounts email and mobile both 403 signed_up_owner_only, nothing changed',
      rke.status === 403 && rkm.status === 403 && rke.body.code === 'signed_up_owner_only' && rkm.body.code === 'signed_up_owner_only' && snap() === bk && PUTS.length === pk, [rke.body, rkm.body]);
    var rkn = await upd({ venue_id: kid, contact_name: 'Kim ' + ki }, ACCTS);
    var rko = await upd({ venue_id: kid, email: 'kim' + ki + '@ok.example' }, ADMIN);
    check(KINDS[ki][0] + ': accounts still changes the name; the owner changes the email', rkn.status === 200 && rko.status === 200 && loginOf(KINDS[ki][0]).email === 'kim' + ki + '@ok.example', [rkn.body, rko.body]);
  }

  section('2c. The phone side door: no 04 mobile on the account, a mobile typed as the phone to call (review r1)');
  await setUp({ name: 'Side Door Inn', send_welcome: false });
  acctOf('Side Door Inn').status = 'card_on_file';
  var sd = venueOf('Side Door Inn');
  check('set-up: no mobile on the account, no phone', !acctOf('Side Door Inn').mobile && !row('Side Door Inn').phone, [acctOf('Side Door Inn'), row('Side Door Inn')]);
  var bsd = snap(), psd = PUTS.length, nrs = audits('prospect_details_refused').length;
  var rsd = await upd({ venue_id: sd.id, phone: '0411 222 333' }, ACCTS);
  check('accounts typing a MOBILE as the phone to call: 403, nothing changed, audited as asking for phone',
    rsd.status === 403 && rsd.body.code === 'signed_up_owner_only' && /put a mobile in as the phone to call/.test(rsd.body.error) && snap() === bsd && PUTS.length === psd &&
    (audits('prospect_details_refused')[nrs] || { detail: {} }).detail.asked.join() === 'phone', [rsd.body, audits('prospect_details_refused')[nrs]]);
  var rsdl = await upd({ venue_id: sd.id, phone: '07 5228 2222' }, ACCTS);
  check('...a landline as the phone to call is still fine for accounts', rsdl.status === 200 && row('Side Door Inn').phone === '(07) 5228 2222', rsdl.body);
  var rsdo = await upd({ venue_id: sd.id, phone: '0411 222 333' }, ADMIN);
  check('...the owner can put the mobile in as the phone', rsdo.status === 200 && row('Side Door Inn').phone === '0411 222 333', rsdo.body);
  acctOf('Side Door Inn').mobile = '0411 222 333';
  var rsdm = await upd({ venue_id: sd.id, phone: '0411 999 888' }, ACCTS);
  check('...with a 04 mobile already on the account (the text goes there), accounts may change the phone to another mobile', rsdm.status === 200, rsdm.body);
  await setUp({ name: 'Free Side Pub', send_welcome: false });
  var rfs = await upd({ venue_id: venueOf('Free Side Pub').id, phone: '0422 333 444' }, ACCTS);
  check('...and on a prospect that has not signed up, accounts can type a mobile as the phone (as before)', rfs.status === 200, rfs.body);

  section('3. The OWNER on a card-added venue: both change');
  var r3 = await upd({ venue_id: pv.id, email: 'pat@paying.example', mobile: '0499 888 777' }, ADMIN);
  check('200, the login takes both', r3.status === 200 && loginOf('Paying Hotel').email === 'pat@paying.example' && loginOf('Paying Hotel').phone === '61499888777', r3.body);
  var a3 = audits('prospect_details_changed').slice(-1)[0] || {};
  check('...audited as the owner (Dean)', a3.actor_label === 'Dean' && a3.detail.changes.email.to === 'pat@paying.example', a3);

  section('4. A venueplay staff (HQ) login: refused for the owner AND for accounts');
  await setUp({ name: 'Demo Bar', send_welcome: false });
  var dv = venueOf('Demo Bar'), dl = loginOf('Demo Bar');
  DB.vp_platform_admins.push({ auth_user_id: dl.id, label: 'Demo', role: 'owner' });
  var b4 = snap(), p4 = PUTS.length;
  var r4o = await upd({ venue_id: dv.id, email: 'grab@x.example' }, ADMIN);
  var r4a = await upd({ venue_id: dv.id, email: 'grab@x.example' }, ACCTS);
  var r4m = await upd({ venue_id: dv.id, mobile: '0455 444 333' }, ACCTS);
  var r4mo = await upd({ venue_id: dv.id, mobile: '0455 444 333' }, ADMIN);
  check('owner email, accounts email, accounts mobile, owner mobile: all 409 with login-mobile\'s words, nothing changed',
    [r4o, r4a, r4m, r4mo].every(function (r) { return r.status === 409 && /This is a venueplay staff login \(HQ\)\. Its email and mobile are not changed from a venue\. Nothing was changed\./.test(r.body.error || '') && r.body.code === 'hq_login'; }) && snap() === b4 && PUTS.length === p4,
    [r4o.body, r4a.body, r4m.body, r4mo.body]);
  check('...audited as refused with why hq_login', audits('prospect_details_refused').filter(function (a) { return a.detail.why === 'hq_login'; }).length === 4);
  var r4p = await upd({ venue_id: dv.id, phone: '0400 123 123' }, ADMIN);
  check('...and the owner typing a mobile as its phone to call (no mobile on the account): 409 too', r4p.status === 409 && r4p.body.code === 'hq_login' && snap() === b4, r4p.body);
  var r4n = await upd({ venue_id: dv.id, contact_name: 'Demo Dean' }, ACCTS);
  check('the contact name on that venue still changes', r4n.status === 200 && row('Demo Bar').contact_name === 'Demo Dean', r4n.body);

  section('5. The HQ page');
  var la = await list(ACCTS), lo = await list(ADMIN);
  check('the list says who is looking (my_role), and the card-added venue is in card_added', la.body.my_role === 'accounts' && lo.body.my_role === 'owner' && (la.body.card_added || []).some(function (p) { return p.venue_id === pv.id && p.status === 'card_added'; }), [la.body.my_role, lo.body.my_role]);
  var PANE = readFile('venueplay/app/vp-prospects-hq.js');
  var W = { VP: null, fetch: function () { return Promise.resolve({ status: 200, ok: true, json: function () { return Promise.resolve({}); } }); }, setTimeout: function () {}, CustomEvent: function () {} };
  var ELS = {};
  W.document = { readyState: 'complete', getElementById: function (k) { return ELS[k] || null; }, addEventListener: function () {} };
  (new Function('window', PANE))(W);
  var T = W.VPProspects._t;
  var cp = { venue_id: U(2), name: 'Paying Hotel', contact_name: 'Pat', email: 'pat@paying.example', mobile: '0499 888 777', phone: null, status: 'card_added' };
  T.S.data = { my_role: 'accounts' };
  var hA = T.editHtml(cp), hAfree = T.editHtml(Object.assign({}, cp, { status: 'free_month' }));
  T.S.data = { my_role: 'owner' };
  var hO = T.editHtml(cp);
  check('accounts on a card-added venue: email and mobile disabled, with the reason; name and phone open',
    /id="prEdEmail"[^>]* disabled data-pr-locked="1"/.test(hA) && /id="prEdMobile"[^>]* disabled data-pr-locked="1"/.test(hA) && !/id="prEdName"[^>]* disabled/.test(hA) && !/id="prEdPhone"[^>]* disabled/.test(hA) &&
    /only the HQ owner can change its sign-in email or mobile/.test(hA), hA);
  T.S.data = { my_role: 'accounts' };
  check('...and its phone hint says a mobile there is the owner\'s to add', /A mobile here is the HQ owner's to add/.test(T.editHtml(Object.assign({}, cp, { mobile: null }))));
  T.S.data = { my_role: 'owner' };
  check('accounts on a free-month venue, and the owner on a card-added one: nothing disabled', !/disabled/.test(hAfree) && !/disabled/.test(hO), [hAfree, hO]);
  /* Save as accounts with a typed-in email on a card-added venue: the body never carries email or mobile. */
  var POSTED = [];
  T.S.data = { my_role: 'accounts' }; T.S.byId = {}; T.S.byId[U(2)] = cp;
  ELS.prEdName = { value: 'Pat Two' }; ELS.prEdEmail = { value: 'x@y.example' }; ELS.prEdMobile = { value: '0400 000 000' }; ELS.prEdPhone = { value: '' };
  var saved = /function editSave\(t\)/.test(PANE);
  W.VP = null;
  var tSave = { getAttribute: function (k) { return k === 'data-pr-edit-save' ? U(2) : null; }, hasAttribute: function (k) { return k === 'data-pr-edit-save'; }, disabled: false, textContent: '' };
  tSave.closest = function () { return tSave; };
  W.fetch = function (u, o) { POSTED.push({ u: String(u), body: o && o.body ? JSON.parse(o.body) : null }); return Promise.resolve({ status: 200, ok: true, json: function () { return Promise.resolve({ ok: true }); } }); };
  try { T.onClick({ target: tSave }); } catch (e) {}
  await Promise.resolve(); await Promise.resolve();
  var pb = (POSTED.filter(function (x) { return /prospect\/update/.test(x.u); })[0] || {}).body || null;
  check('Save as accounts on a card-added venue sends the name, never the email or mobile', saved && pb && pb.contact_name === 'Pat Two' && !('email' in pb) && !('mobile' in pb), [pb, POSTED]);
  check('no em or en dash in the pane', !/[—–]/.test(PANE));
  var WK = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  var fn = lift(WK, 'vpaProspectUpdate');
  check('no em or en dash in vpaProspectUpdate, and venueplay is lowercase in its words', !/[—–]/.test(fn) && !/VenuePlay|Venueplay/.test(fn));

  print('');
  if (bad) throw new Error('prospect update owner 28 Dec: ' + bad + ' of ' + ran + ' failed');
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
