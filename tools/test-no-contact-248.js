/* DON'T CONTACT ON ANY VENUE (Jobs row 248, Tue 15 Dec 2026; migration 254 NOT RUN), RUN AND NOT WORD-SEARCHED.

   HQ's per-venue switch that stops EVERY AUTOMATIC message to the venue while its own account keeps working. Runs the REAL
   billing Worker (tools/rig-billing-worker.js) through its REAL router, and the REAL HQ file (venueplay/app/vp-no-contact-hq.js):
     1. the one read every send asks (vpaNoContactIds / vpaVenueNoContact / vpaNcHolds): the venue switch, the older prospect
        flag, before migration 254 (the column is not there: nobody there), a read that fails (= on: nothing goes)
     2. HQ's switch (POST /admin/venue/no-contact): owner and accounts only, preview, on with who / when / why, off clears both
        flags, audited both ways, before 254 changes nothing, a reason too long changes nothing
     3. NEVER AUTOMATIC (Dean, 2 Dec 2026): a failed card never turns it on; the only code that writes it on is the switch
     4. every automatic send path in this Worker, each with the switch ON (nothing goes) and OFF (it goes), and where it fails
        closed, the read failing (nothing goes):
          the Mac's routes: the follow-up email (/autopilot/prospect/nudge), the text (/nudge-sms; the 'yes' reply's sign-in
          text once, then nothing), the thread reply's sign-in link (/signin-link; once, then nothing), the process steps
          (/process-email, /process-sms), the reply to a website enquiry (/autopilot/help/reply)
          the lists the Mac reads: the quiet list, every prospect (/autopilot/prospects/all) and GET /autopilot/no-contact
          the queued sign-in texts (vpaSigninTextSweep), HQ's resend draft (never drafted)
          the Stripe emails: receipt, card due, card failed, plan moved up (held only when EVERY venue on the account is on)
        The sweeps are proven in their own suites, with their own fixtures: the card reminders (test-prospect-free-month.js
        section 12), the trial-end note (test-trial-end-note.js), the members list reminder (test-members-reminder.js), the
        monthly report (test-monthly-sweep-skip.js), the last-day email (venueplay-backend/worker/cancel-emails.test.js).
     5. the HQ block: owner and accounts only, the words (never "blocked", "banned" or "bad"), on asks why and confirms,
        Cancel sends nothing

   Run from the repo root:  jsc tools/test-no-contact-248.js */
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
  /* Mobile Message, for the queued sign-in texts (4e): their "Reply STOP" opt-out works only there, so ClickSend never sends
     them (full audit 18 Dec 2026, B14). Recorded in the same SMS list. */
  if (u.indexOf('api.mobilemessage.com.au/v1/messages') !== -1) { SMS.push({ mm: true, body: JSON.parse(opts.body) });
    return RS(200, { results: [{ status: 'success', message_id: 'mm_' + SMS.length }] }); }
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
var API_SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var HQ_SRC = readFile('venueplay/app/vp-no-contact-hq.js');
function vrow(id) { return DB.vp_venues.filter(function (v) { return v.id === id; })[0]; }
function prow(id) { return DB.vp_prospects.filter(function (p) { return p.venue_id === id; })[0]; }
/* the database answering every no_contact read 503 (the rest as normal), or answering migration 254's column as not there */
function ncRow(id) { return (DB.vp_venue_no_contact || []).filter(function (r) { return r.venue_id === id; })[0] || null; }
function ncSet(id, on) { DB.vp_venue_no_contact = (DB.vp_venue_no_contact || []).filter(function (r) { return r.venue_id !== id; });
  if (on) DB.vp_venue_no_contact.push({ venue_id: id, set_at: new Date().toISOString(), set_by: 'Test', reason: null }); }
var NC_MODE = '';   // '' | 'down' | 'nocol' (migration 254 not run: no vp_venue_no_contact table) | 'tabledown' (only that table answers 503)
var ncInner = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url), m = (opts && opts.method) || 'GET';
  if (NC_MODE === 'down' && m === 'GET' && /no_contact/.test(u)) return RS(503, 'down');
  if (NC_MODE === 'tabledown' && /\/rest\/v1\/vp_venue_no_contact(\?|$)/.test(u)) return RS(503, { message: 'upstream blip' });
  if (NC_MODE === 'nocol' && /\/rest\/v1\/vp_venue_no_contact(\?|$)/.test(u)) return RS(404, { code: 'PGRST205', message: "Could not find the table 'public.vp_venue_no_contact' in the schema cache" });
  /* PATCH with Prefer: return=representation answers the rows it changed, as PostgREST does (the queued-text claim reads them) */
  var hh = (opts && opts.headers) || {};
  if (m === 'PATCH' && /return=representation/.test(hh.Prefer || hh.prefer || '')) {
    var pm = /\/rest\/v1\/([a-zA-Z_]+)\??(.*)$/.exec(u);
    if (pm) { var pq = parseQ(pm[2]), po = JSON.parse(opts.body), hits = tbl(pm[1]).filter(function (r) { return match(r, pq); });
      hits.forEach(function (r) { for (var k in po) r[k] = po[k]; }); return RS(200, hits); }
  }
  return ncInner(url, opts);
};
async function prospectNamed(name, o) {
  var r = await setUp(Object.assign({ name: name, send_welcome: false }, o || {}));
  if (r.status !== 200) throw new Error('setup failed ' + JSON.stringify(r.body));
  var v = vrow(r.body.venue.id); if (!v.status) v.status = 'active';
  var p = prow(v.id); p.no_contact = false;   // the live column: boolean not null default false
  return v;
}
function aud(action, vid) { return DB.vp_admin_audit.filter(function (a) { return a.action === action && (!vid || a.target === 'venue:' + vid); }); }
async function sw(body, who) { return call('/admin/venue/no-contact', body, AS(who || ADMIN)); }

(async function () {
  section('1. The one read every automatic send asks');
  world();
  var A = await prospectNamed('Read One Hotel'), B = await prospectNamed('Read Two Hotel');
  var s0 = await vpaNoContactIds(ENV);
  check('nobody switched on: an empty set (not null)', s0 instanceof Set && s0.size === 0, s0 && s0.size);
  ncSet(A.id, true);
  var s1 = await vpaNoContactIds(ENV);
  check('the venue switch (its row in the HQ-only vp_venue_no_contact): that venue, and only it', s1.size === 1 && s1.has(A.id) && !s1.has(B.id), Array.from(s1 || []));
  ncSet(A.id, false); prow(B.id).no_contact = true;
  var s2 = await vpaNoContactIds(ENV);
  check('the older prospect flag (vp_prospects.no_contact) counts the same', s2.size === 1 && s2.has(B.id), Array.from(s2 || []));
  check('vpaVenueNoContact: true for B, false for A', (await vpaVenueNoContact(ENV, B.id)) === true && (await vpaVenueNoContact(ENV, A.id)) === false);
  NC_MODE = 'nocol';
  var s3 = await vpaNoContactIds(ENV);
  check('before migration 254 (the table is not there, PGRST205): read as nobody switched on THERE, the prospect flag still counts', s3 instanceof Set && s3.size === 1 && s3.has(B.id), s3 && Array.from(s3));
  NC_MODE = 'tabledown';
  check('only the switch table fails (a 503, not "not there"): null, and every send is held', (await vpaNoContactIds(ENV)) === null && (await vpaNcHolds(ENV, A.id)) === true);
  var tdown = await sw({ venue_id: A.id, preview: true });
  NC_MODE = '';
  check('...and HQ\'s switch says it could not read (503), never "not ready" or Off', tdown.status === 503 && tdown.body.ready === undefined && tdown.body.on === undefined, [tdown.status, tdown.body]);
  FAIL['vp_venues:GET'] = 1;
  var vdown = await sw({ venue_id: A.id, preview: true }); FAIL = {};
  check('the venue itself cannot be read: 503 "could not read", never "That venue is not there"', vdown.status === 503 && /Could not read the venue/.test(vdown.body.error || ''), [vdown.status, vdown.body]);
  NC_MODE = 'down';
  check('a read that fails: null, never an empty list', (await vpaNoContactIds(ENV)) === null);
  check('...so vpaNcHolds says HOLD (nothing automatic goes) for any venue, even one that is off', (await vpaNcHolds(ENV, A.id)) === true && (await vpaVenueNoContact(ENV, A.id)) === null);
  NC_MODE = '';
  check('vpaNcHolds: on = hold, off = go; a set read once by a sweep is used as given; a failed sweep read (null) = hold',
    (await vpaNcHolds(ENV, B.id)) === true && (await vpaNcHolds(ENV, A.id)) === false && (await vpaNcHolds(ENV, A.id, new Set([A.id]))) === true && (await vpaNcHolds(ENV, A.id, null)) === true);
  prow(B.id).no_contact = false;
  for (var pg = 0; pg < 1003; pg++) { DB.vp_venues.push({ id: U(20000 + pg), name: 'Bulk ' + pg }); ncSet(U(20000 + pg), true); }
  var sBig = await vpaNoContactIds(ENV);
  check('over 1,000 venues switched on: every one read (paged to the empty page, never stopped short)', sBig.size === 1003, sBig && sBig.size);
  DB.vp_venues = DB.vp_venues.filter(function (v) { return !/^Bulk /.test(v.name); }); DB.vp_venue_no_contact = [];

  section('2. HQ\'s switch: POST /admin/venue/no-contact');
  var p0 = await sw({ venue_id: A.id, preview: true });
  check('preview: off, nothing set, ready (the column is there)', p0.status === 200 && p0.body.on === false && p0.body.ready === true && p0.body.by === null, p0.body);
  var st = await sw({ venue_id: A.id, on: true, reason: 'Said no on the phone, 7 Dec' }, STAFF);
  check('a staff login (not owner or accounts): refused, nothing written', st.status === 403 && !ncRow(A.id) && !aud('venue_no_contact_on').length, [st.status, A.no_contact]);
  var venueLogin = await sw({ venue_id: A.id, on: true }, U(4321));
  check('a venue\'s own login: refused, nothing written', venueLogin.status >= 401 && venueLogin.status <= 403 && !ncRow(A.id), venueLogin.status);
  var long = await sw({ venue_id: A.id, on: true, reason: new Array(502).join('x') });
  check('a reason over 500 characters: refused, nothing written', long.status === 400 && !ncRow(A.id), long.status);
  var noOn = await sw({ venue_id: A.id });
  check('neither on nor off said: refused', noOn.status === 400 && !ncRow(A.id), noOn.status);
  NC_MODE = 'nocol';
  var pre = await sw({ venue_id: A.id, on: true, reason: 'x' });
  var prePrev = await sw({ venue_id: A.id, preview: true });
  NC_MODE = '';
  check('before migration 254: "Run migration 254 first", 503, NOTHING written, and the preview says not ready', pre.status === 503 && pre.body.need_migration === 254 && /Nothing was changed/.test(pre.body.error) &&
    !ncRow(A.id) && !aud('venue_no_contact_on').length && prePrev.body.ready === false, [pre.status, pre.body, prePrev.body]);
  var t0 = Date.now();
  var on = await sw({ venue_id: A.id, on: true, reason: '  Said   no on the phone, 7 Dec ' }, ACCTS);
  check('accounts turns it on: saved on the venue with who, when and why (the reason tidied)', on.status === 200 && on.body.on === true && !!ncRow(A.id) && ncRow(A.id).set_by === 'Accounts' && ncRow(A.id).set_by_admin === ACCTS &&
    Math.abs(Date.parse(ncRow(A.id).set_at) - t0) < 5000 && ncRow(A.id).reason === 'Said no on the phone, 7 Dec', [on.body, ncRow(A.id)]);
  check('...kept in the HQ-only table, NEVER on the venue\'s own row (a venue login reads vp_venues)', !('no_contact' in A) && !('no_contact_reason' in A) && !('no_contact_by' in A), A);
  var a1 = aud('venue_no_contact_on', A.id)[0];
  check('...and audited as venue_no_contact_on: who (the HQ login), when, why, and what it was before', !!a1 && a1.actor_label === 'Accounts' && a1.actor_admin === ACCTS && a1.detail.reason === 'Said no on the phone, 7 Dec' && a1.detail.was && a1.detail.was.on === false && !!a1.detail.at, a1);
  var p1 = await sw({ venue_id: A.id, preview: true });
  check('preview now: on, since when, set by Accounts, why', p1.body.on === true && p1.body.by === 'Accounts' && p1.body.reason === 'Said no on the phone, 7 Dec' && p1.body.from === 'venue' && !!p1.body.at, p1.body);
  check('NOTHING ELSE about the venue changed: still active, same name, same billing link', A.status === 'active' && A.name === 'Read One Hotel' && !A.suspended_reason, A);
  prow(B.id).no_contact = true; prow(B.id).no_contact_by = 'Dean'; prow(B.id).no_contact_reason = 'Revolver style';
  var pb = await sw({ venue_id: B.id, preview: true });
  check('a venue flagged only by the older prospect flag shows as on (from: prospect), with who and why', pb.body.on === true && pb.body.from === 'prospect' && pb.body.by === 'Dean', pb.body);
  var offB = await sw({ venue_id: B.id, on: false });
  check('turning it off clears BOTH (the venue switch and the older prospect flag), and is audited with what it was', offB.status === 200 && prow(B.id).no_contact === false && prow(B.id).no_contact_by === null && !ncRow(B.id) &&
    aud('venue_no_contact_off', B.id).length === 1 && aud('venue_no_contact_off', B.id)[0].detail.was.from === 'prospect', [offB.body, prow(B.id)]);
  check('...and then reads as off everywhere', (await vpaVenueNoContact(ENV, B.id)) === false);
  FAIL['vp_prospects:GET'] = 1;
  var pfail = await sw({ venue_id: A.id, preview: true }); FAIL = {};
  check('the older prospect flag cannot be read: the switch says it could not read (503), never a wrong "Off"', pfail.status === 503 && pfail.body.on === undefined, [pfail.status, pfail.body]);
  var notThere = await sw({ venue_id: U(777), preview: true });
  check('a venue that is not there: 404', notThere.status === 404, notThere.status);
  /* a venue that is NOT a prospect (a paying venue that signed up itself): the switch works on it the same */
  var PV = { id: U(888), name: 'Paying Arms', status: 'active', founding_id: U(889) }; DB.vp_venues.push(PV);
  DB.venueplay_founding.push({ id: U(889), contact_email: 'owner@payingarms.example', stripe_customer_id: 'cus_pay', status: 'active' });
  var onPV = await sw({ venue_id: PV.id, on: true });
  check('any venue, not only prospects: a paying venue with no prospect row is switched on the same way', onPV.status === 200 && !!ncRow(PV.id) && (await vpaVenueNoContact(ENV, PV.id)) === true, onPV.body);

  section('3. Never automatic: a failed card is "paused, bill owing", never Don\'t contact (Dean, 2 Dec 2026)');
  ncSet(PV.id, false);
  var nSent = sent.length, nOn = aud('venue_no_contact_on', PV.id).length;
  await vpaFirePaymentFailedEmail(ENV, { id: 'in_f1', customer: 'cus_pay', customer_email: 'owner@payingarms.example', amount_due: 300, billing_reason: 'subscription_cycle', lines: { data: [] } }, false, { code: 'card_declined', message: 'declined' });
  check('a failed card: the card-failed email goes as normal, and the venue is NOT switched to Don\'t contact', sent.length === nSent + 1 && !ncRow(PV.id) && aud('venue_no_contact_on', PV.id).length === nOn, [sent.length - nSent, ncRow(PV.id)]);
  /* The only code in this Worker that writes no_contact: true is HQ's switch (a person's tap), and the older prospect flag is
     only ever written by SQL. Scoped per function, comments stripped: each writer is named. */
  var fnRe = /\n(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/g, fm, starts = [];
  while ((fm = fnRe.exec(API_SRC))) starts.push({ name: fm[1], at: fm.index });
  var writers = {};
  var code = API_SRC.replace(/\/\*[\s\S]*?\*\//g, function (c) { return c.replace(/[^\n]/g, ' '); });
  var wre = /no_contact\s*:\s*true/g, wm;
  while ((wm = wre.exec(code))) {
    var ls = code.lastIndexOf('\n', wm.index), le = code.indexOf('\n', wm.index), line = code.slice(ls + 1, le);
    if (/\b(refuse|json)\(/.test(line)) continue;   // an ANSWER that says so ({ no_contact: true } in a refusal), not a write
    var owner = '(top level)'; for (var si = 0; si < starts.length && starts[si].at < wm.index; si++) owner = starts[si].name; writers[owner] = 1; }
  var mergeSrc = lift(API_SRC, 'vpaNcMerge');
  var tableWriters = starts.filter(function (st, k) { var body = code.slice(st.at, k + 1 < starts.length ? starts[k + 1].at : code.length);
    return /vp_venue_no_contact/.test(body) && /method: 'POST'/.test(body); }).map(function (st) { return st.name; });
  check('the only function that ever writes the switch on (a POST to vp_venue_no_contact) is vpaVenueNoContactSwitch (HQ\'s switch)', JSON.stringify(tableWriters) === '["vpaVenueNoContactSwitch"]', tableWriters);
  check('...and nothing writes the older prospect flag on: the only no_contact: true is vpaNcMerge marking a COPY of a row it read (it writes nothing)',
    JSON.stringify(Object.keys(writers).sort()) === '["vpaNcMerge"]' && !/PATCH|vpaPatch|vpaInsert|vpaProspectPatch|method:/.test(mergeSrc), Object.keys(writers));
  check('HQ\'s words never call it blocked, banned, bad or a block (it is a contact preference, not a judgement)', !/\b(block|blocked|banned|ban|bad|blacklist)\b/i.test(HQ_SRC.replace(/\/\*[\s\S]*?\*\//g, '')), (HQ_SRC.match(/\b(block|blocked|banned|ban|bad|blacklist)\b/gi) || []));

  section('4a. The Mac\'s lists: the quiet list, every prospect, GET /autopilot/no-contact');
  world();
  var Q = await prospectNamed('Quiet Said No Hotel', { phone: '0432 071 622' }), Q2 = await prospectNamed('Quiet Still Keen Hotel', { phone: '0432 071 623' });
  prow(Q.id).created_at = new Date(Date.now() - 4 * DAY).toISOString(); prow(Q2.id).created_at = new Date(Date.now() - 4 * DAY).toISOString();
  ncSet(Q.id, true);
  var ql = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  var qq = (ql.body.prospects || []).filter(function (x) { return x.venue_id === Q.id; })[0] || {}, qk = (ql.body.prospects || []).filter(function (x) { return x.venue_id === Q2.id; })[0] || {};
  check('the quiet list: the venue switch shows as no_contact true (the Mac stops it); the other stays false', qq.no_contact === true && qk.no_contact === false, [qq.no_contact, qk.no_contact]);
  NC_MODE = 'down';
  var qd = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  NC_MODE = '';
  var qdk = (qd.body.prospects || []).filter(function (x) { return x.venue_id === Q2.id; })[0] || {};
  check('...the switch cannot be read: null for everyone, never false (the Mac waits for Dean\'s tap)', qd.status === 200 && qdk.no_contact === null, [qd.status, qdk.no_contact]);
  var al = await call('/autopilot/prospects/all', undefined, AP, 'GET');
  var aq = (al.body.prospects || []).filter(function (x) { return x.venue_id === Q.id; })[0] || {};
  check('every prospect (/autopilot/prospects/all) carries it too', aq.no_contact === true && ((al.body.prospects || []).filter(function (x) { return x.venue_id === Q2.id; })[0] || {}).no_contact === false, aq);
  DB.venueplay_founding.push({ id: U(901), contact_email: 'Boss@PayingPub.example', mobile: '0400 111 222' });
  DB.vp_venues.push({ id: U(900), name: 'Paying Pub', status: 'active', founding_id: U(901) }); ncSet(U(900), true);
  DB.vp_venue_staff.push({ venue_id: U(900), auth_user_id: U(902), role: 'marketing', notify_email: 'promo@payingpub.example' });
  var nl = await call('/autopilot/no-contact', undefined, AP, 'GET');
  var nq = (nl.body.venues || []).filter(function (x) { return x.venue_id === Q.id; })[0] || {}, np = (nl.body.venues || []).filter(function (x) { return x.venue_id === U(900); })[0] || {};
  check('GET /autopilot/no-contact: every venue switched on, prospect or paying, and only those', nl.status === 200 && (nl.body.venues || []).length === 2 && !!nq.venue_id && !!np.venue_id, nl.body);
  check('...with every address and mobile we hold for it (prospect email and phone, account email and mobile, staff notify email), lower case',
    nq.emails.indexOf(String(prow(Q.id).email).toLowerCase()) !== -1 && nq.mobiles.indexOf('0432 071 622') !== -1 &&
    np.emails.indexOf('boss@payingpub.example') !== -1 && np.emails.indexOf('promo@payingpub.example') !== -1 && np.mobiles.indexOf('0400 111 222') !== -1, [nq, np]);
  var nk = await call('/autopilot/no-contact', undefined, { 'X-Autopilot-Key': 'nope-nope-nope-nope-nope-nope-nope-nope' }, 'GET');
  NC_MODE = 'down';
  var nd = await call('/autopilot/no-contact', undefined, AP, 'GET');
  NC_MODE = '';
  check('without the key: 401; the list cannot be read: 503, never an empty list', nk.status === 401 && nd.status === 503 && !nd.body.venues, [nk.status, nd.status]);

  section('4b. The Mac\'s sends: the follow-up email, the text, the thread link, the process steps');
  var WORDS = 'Hi there,\n\nJust checking your venueplay account reached you. It is all set up for you.\n\nCheers,\nDean';
  var b4 = sent.length;
  var n1 = await call('/autopilot/prospect/nudge', { venue_id: Q.id, text: WORDS }, AP);
  check('the follow-up email to a Don\'t contact venue: refused (409), nothing sent, the refusal audited', n1.status === 409 && sent.length === b4 && aud('prospect_nudge_refused', Q.id).some(function (a) { return /Don't contact/.test(a.detail.reason); }), [n1.status, n1.body]);
  NC_MODE = 'down';
  var n2 = await call('/autopilot/prospect/nudge', { venue_id: Q2.id, text: WORDS }, AP);
  NC_MODE = '';
  check('...the switch cannot be read: refused, nothing sent (fails closed)', n2.status === 409 && sent.length === b4, [n2.status, n2.body]);
  var n3 = await call('/autopilot/prospect/nudge', { venue_id: Q2.id, text: WORDS }, AP);
  check('CONTROL: the same follow-up to a venue that is off goes', n3.status === 200 && sent.length === b4 + 1, [n3.status, n3.body]);
  ENV.PROSPECT_SMS_ON = 'on'; ENV.CLICKSEND_USERNAME = 'rig'; ENV.CLICKSEND_API_KEY = 'rig-key';
  var TXT = 'venueplay: Hi Sam, your venueplay account is ready. Tap to sign in, no password: {link} Questions? 07 5228 3667. Opt out: {stop}';
  ENV.VP_UNSUB_SECRET = ENV.VP_UNSUB_SECRET || 'rig-unsub-secret';
  var sm0 = SMS.length;
  var t1 = await call('/autopilot/prospect/nudge-sms', { venue_id: Q.id, text: TXT }, AP);
  check('a follow-up TEXT to a Don\'t contact venue: refused, no text', t1.status === 409 && t1.body.no_contact === true && SMS.length === sm0, [t1.status, t1.body]);
  var t2 = await call('/autopilot/prospect/nudge-sms', { venue_id: Q.id, text: TXT, purpose: 'yes_reply' }, AP);
  check('their own "yes" reply\'s text carrying their sign-in details: goes ONCE (sign-in details once, then nothing)', t2.status === 200 && SMS.length === sm0 + 1, [t2.status, t2.body]);
  var t3 = await call('/autopilot/prospect/nudge-sms', { venue_id: Q.id, text: TXT, purpose: 'yes_reply' }, AP);
  check('...a second "yes" text: refused, nothing more', t3.status === 409 && SMS.length === sm0 + 1, [t3.status, t3.body]);
  NC_MODE = 'down';
  var t4 = await call('/autopilot/prospect/nudge-sms', { venue_id: Q2.id, text: TXT, purpose: 'yes_reply' }, AP);
  NC_MODE = '';
  check('...the switch cannot be read: no text, not even the once (fails closed)', t4.status === 409 && SMS.length === sm0 + 1, [t4.status, t4.body]);
  var t5 = await call('/autopilot/prospect/nudge-sms', { venue_id: Q2.id, text: TXT }, AP);
  check('CONTROL: a follow-up text to a venue that is off goes', t5.status === 200 && SMS.length === sm0 + 2, [t5.status, t5.body]);
  delete ENV.PROSPECT_SMS_ON; delete ENV.CLICKSEND_USERNAME; delete ENV.CLICKSEND_API_KEY;
  var Q3 = await prospectNamed('Thread Said No Hotel'); ncSet(Q3.id, true);
  var l1 = await call('/autopilot/prospect/signin-link', { venue_id: Q3.id }, AP);
  check('the link for the reply in their thread (their sign-in details), none sent by email yet: made, ONCE', l1.status === 200 && !!(l1.body.url || l1.body.link || l1.body.ok), [l1.status, l1.body]);
  await vpaAudit(ENV, { actorId: null, label: 'mac' }, 'prospect_thread_link_made', 'venue:' + Q3.id, {});
  var l2 = await call('/autopilot/prospect/signin-link', { venue_id: Q3.id }, AP);
  check('...once their details have gone by email: refused, no link made', l2.status === 409 && l2.body.no_contact === true, [l2.status, l2.body]);
  check('...the venue that went by email before (Q, the follow-up was refused, but Q2\'s went): Q2 is off, so its link is made as normal',
    (await call('/autopilot/prospect/signin-link', { venue_id: Q2.id }, AP)).status === 200);
  /* the process steps (day6 / save3) read the same combined answer (vpaProcessProspect: anything but a stored false refuses) */
  ENV.VPA_PROSPECT_PROCESS = 'on';
  [Q, Q2].forEach(function (v) { var r = prow(v.id); r.first_signin_at = new Date(Date.now() - 2 * DAY).toISOString(); r.free_month_ends_at = new Date(Date.now() + 28 * DAY).toISOString(); });
  var ppOk = await vpaProcessProspect(ENV, Q2.id);
  check('CONTROL: a venue in its first month that is off is not refused by the process steps', !ppOk.refuse && !!ppOk.p, ppOk);
  var pp = await vpaProcessProspect(ENV, Q.id);
  var pp2; NC_MODE = 'down'; pp2 = await vpaProcessProspect(ENV, Q2.id); NC_MODE = '';
  check('the process steps (/process-email, /process-sms): a Don\'t contact venue is refused (409) before any check of the words; unreadable too',
    !!pp.refuse && pp.status === 409 && /do not contact/i.test(pp.refuse) && !!pp2.refuse, [pp, pp2]);
  delete ENV.VPA_PROSPECT_PROCESS;

  section('4c. The autopilot\'s reply to a website enquiry (/autopilot/help/reply)');
  DB.vp_help_tickets = []; DB.vp_help_ticket_notes = [];
  function ticket(id, email, venueId) { DB.vp_help_tickets.push({ id: id, ticket_no: 2000 + DB.vp_help_tickets.length, brand: 'venueplay', category: 'sales', channel: 'web_form', status: 'new', contact_email: email, contact_name: 'Sam', subject: 'Trivia nights', message: 'How much is it?', venue_id: venueId || null, created_at: new Date().toISOString() }); }
  var REPLY = 'Hi Sam,\n\nThanks for asking about venueplay. It is $3.00 a player a month, and you can try it first. Happy to help you get set up whenever suits.\n\nCheers,\nHarry';
  ticket(U(5001), 'manager@saidno.example', Q.id);
  ticket(U(5002), String(prow(Q.id).email), null);
  ticket(U(5003), 'keen@stillkeen.example', null);
  DB.vp_venue_staff.push({ venue_id: Q.id, auth_user_id: U(5099), role: 'marketing', notify_email: 'promo@saidno.example' });
  ticket(U(5004), 'Promo@SaidNo.example', null);
  var hb = sent.length;
  var h1 = await call('/autopilot/help/reply', { id: U(5001), body: REPLY, signer: 'Harry' }, AP);
  check('a ticket matched to a Don\'t contact venue: the autopilot sends nothing (409) and says a person can reply from HQ', h1.status === 409 && h1.body.no_contact === true && sent.length === hb, [h1.status, h1.body]);
  var h2 = await call('/autopilot/help/reply', { id: U(5002), body: REPLY, signer: 'Harry' }, AP);
  check('...a ticket from the venue\'s own address with no venue matched: nothing either', h2.status === 409 && sent.length === hb, [h2.status, h2.body]);
  var h4 = await call('/autopilot/help/reply', { id: U(5004), body: REPLY, signer: 'Harry' }, AP);
  check('...nor from a staff member\'s notify address at that venue', h4.status === 409 && sent.length === hb, [h4.status, h4.body]);
  var h3 = await call('/autopilot/help/reply', { id: U(5003), body: REPLY, signer: 'Harry' }, AP);
  check('CONTROL: an enquiry from anyone else is answered as before', h3.status === 200 && sent.length === hb + 1, [h3.status, h3.body]);

  section('4d. HQ\'s resend draft is never drafted for a Don\'t contact venue');
  var dp = function (nc) { return { venue_id: Q.id, status: 'not_signed_in', email: 'x@saidno.example', contact_name: 'Sam', link_days_left: 40, no_contact: nc, delivery: { welcome: 'bounced', welcome_at: new Date(Date.now() - 5 * DAY).toISOString() } }; };
  var dOff = dp(false), dOn = dp(true);
  await vpaProspectEmailsAttach(ENV, dOff, Date.now()); await vpaProspectEmailsAttach(ENV, dOn, Date.now());
  check('CONTROL: a bounced welcome makes a DRAFT FOR DEAN; the same venue on Don\'t contact gets none (so Yes can never send one)', !!dOff.resend_draft && dOn.resend_draft === null, [dOff.resend_draft, dOn.resend_draft]);

  section('4e. The queued sign-in texts (vpaSigninTextSweep)');
  /* Through Mobile Message (B14, 18 Dec 2026): a sign-in text carries "Reply STOP", which ClickSend can never honour. */
  ENV.PROSPECT_SMS_ON = 'on'; ENV.MOBILEMESSAGE_USERNAME = 'mm-user'; ENV.MOBILEMESSAGE_PASSWORD = 'mm-pass';
  var NOW = Date.UTC(2026, 11, 8, 1, 0);   // Tue 8 Dec 11am Brisbane: texts may go
  function queue(v, id) { var st = DB.vp_venue_staff.filter(function (x) { return x.venue_id === v.id; })[0];
    DB.vp_signin_texts = DB.vp_signin_texts || []; DB.vp_signin_texts.push({ id: id, venue_id: v.id, auth_user_id: st.auth_user_id, to_e164: '+61432071622', send_at: new Date(NOW - 60000).toISOString(), expires_at: new Date(NOW + 30 * DAY).toISOString(), status: 'queued', detail: { first: 'Sam', venue_name: v.name } }); }
  DB.vp_signin_texts = []; queue(Q, U(6001)); queue(Q2, U(6002));
  var sm1 = SMS.length;
  var sweep = await vpaSigninTextSweep(ENV, NOW);
  var qt1 = DB.vp_signin_texts.filter(function (x) { return x.id === U(6001); })[0], qt2 = DB.vp_signin_texts.filter(function (x) { return x.id === U(6002); })[0];
  check('a queued text for a Don\'t contact venue is DROPPED, written down (signin_text_dropped: no_contact); the other goes', qt1.status === 'dropped' && aud('signin_text_dropped', Q.id).some(function (a) { return a.detail.reason === 'no_contact'; }) &&
    qt2.status === 'sent' && SMS.length === sm1 + 1 && sweep.sent === 1, [qt1.status, qt2.status, SMS.length - sm1, sweep]);
  DB.vp_signin_texts = []; queue(Q2, U(6003)); NC_MODE = 'down';
  await vpaSigninTextSweep(ENV, NOW); NC_MODE = '';
  check('...the switch cannot be read: not sent (fails closed)', DB.vp_signin_texts[0].status !== 'sent' && SMS.length === sm1 + 1, DB.vp_signin_texts[0].status);
  delete ENV.PROSPECT_SMS_ON; delete ENV.MOBILEMESSAGE_USERNAME; delete ENV.MOBILEMESSAGE_PASSWORD;

  section('4f. The Stripe emails: receipt, card due, card failed, plan moved up');
  world();
  DB.venueplay_founding.push({ id: U(701), contact_email: 'one@onevenue.example', stripe_customer_id: 'cus_one', status: 'active' });
  DB.vp_venues.push({ id: U(702), name: 'One Venue Hotel', status: 'active', founding_id: U(701) }); ncSet(U(702), true);
  DB.venueplay_founding.push({ id: U(711), contact_email: 'grp@twovenues.example', stripe_customer_id: 'cus_two', status: 'active' });
  DB.vp_venues.push({ id: U(712), name: 'Group A', status: 'active', founding_id: U(711) }, { id: U(713), name: 'Group B', status: 'active', founding_id: U(711) }); ncSet(U(712), true);
  var inv = function (cus, email) { return { id: 'in_' + cus, number: 'N-1', customer: cus, customer_email: email, amount_paid: 300, amount_due: 300, billing_reason: 'subscription_cycle', lines: { data: [{ description: '1 x Player', amount: 300, quantity: 1 }] }, period_end: Math.floor(Date.now() / 1000) + 86400 * 3, next_payment_attempt: Math.floor(Date.now() / 1000) + 86400 * 3 }; };
  function to(addr) { return sent.filter(function (m) { return (m.to || []).concat([]).join(',').toLowerCase().indexOf(addr) !== -1; }).length; }
  await vpaFireInvoiceEmail(ENV, inv('cus_one', 'one@onevenue.example'));
  await vpaFireUpcomingEmail(ENV, inv('cus_one', 'one@onevenue.example'));
  await vpaFirePaymentFailedEmail(ENV, inv('cus_one', 'one@onevenue.example'), false, { code: 'card_declined', message: 'declined' });
  check('an account whose only venue is on Don\'t contact: no receipt, no card-due, no card-failed email', to('one@onevenue.example') === 0, to('one@onevenue.example'));
  check('...each one written down ("not sent: Don\'t contact is on for every venue on the account")', ['invoice_receipt_email', 'invoice_upcoming_email', 'payment_failed_email'].every(function (k) {
    return DB.vp_admin_audit.some(function (a) { return a.action === k && /Don't contact is on for every venue/.test((a.detail || {}).outcome || ''); }); }), DB.vp_admin_audit.map(function (a) { return a.action + ':' + ((a.detail || {}).outcome || ''); }));
  await vpaFireInvoiceEmail(ENV, inv('cus_two', 'grp@twovenues.example'));
  await vpaFireUpcomingEmail(ENV, inv('cus_two', 'grp@twovenues.example'));
  await vpaFirePaymentFailedEmail(ENV, inv('cus_two', 'grp@twovenues.example'), false, { code: 'card_declined', message: 'declined' });
  check('an account with one venue on and one off: all three go (its contact still runs a venue we may contact)', to('grp@twovenues.example') === 3, to('grp@twovenues.example'));
  ncSet(U(702), false);
  await vpaFireInvoiceEmail(ENV, inv('cus_one', 'one@onevenue.example'));
  check('CONTROL: the switch off, the receipt goes', to('one@onevenue.example') === 1, to('one@onevenue.example'));
  ncSet(U(702), true);
  NC_MODE = 'down';
  /* its NEXT bill: the CONTROL above already sent in_cus_one's receipt, and a receipt goes once per invoice (A12-1, 28 Dec) */
  await vpaFireInvoiceEmail(ENV, Object.assign(inv('cus_one', 'one@onevenue.example'), { id: 'in_cus_one_next', number: 'N-2' }));
  NC_MODE = '';
  check('THE ONE PLACE AN UNREADABLE SWITCH STILL SENDS, on purpose: a Stripe email is sent once with no retry, so a read that fails still sends the receipt', to('one@onevenue.example') === 2, to('one@onevenue.example'));
  /* plan moved up (three big nights): the event is recorded against the venue first */
  DB.vp_admin_audit.push({ id: 9001, action: 'plan_uplift_after_three_big_nights', target: 'venue:' + U(702), created_at: new Date().toISOString(), detail: { from: 20, to: 30 } });
  var upBefore = to('one@onevenue.example');
  await vpaFirePlanUpliftEmail(ENV, 'cus_one');
  check('the plan-moved-up email to an all-Don\'t-contact account: not sent, written down', to('one@onevenue.example') === upBefore &&
    DB.vp_admin_audit.some(function (a) { return a.action === 'plan_uplift_email' && /Don't contact is on/.test((a.detail || {}).outcome || ''); }), DB.vp_admin_audit.filter(function (a) { return a.action === 'plan_uplift_email'; }));
  ncSet(U(702), false);
  await vpaFirePlanUpliftEmail(ENV, 'cus_one');
  check('CONTROL: switched off, the plan-moved-up email goes', to('one@onevenue.example') === upBefore + 1, [to('one@onevenue.example'), DB.vp_admin_audit.filter(function (a) { return a.action === 'plan_uplift_email'; }).map(function (a) { return a.detail.outcome; })]);

  section('5. The HQ block (venueplay/app/vp-no-contact-hq.js)');
  var posts = [], asks = [], texts = [], tells = [], ANS = { ask: true, text: 'Said no' }, ROLE = 'owner';
  var el = { innerHTML: '' };
  var win = { document: { querySelector: function (q) { return /data-vpnc=/.test(q) ? el : null; } } };
  (new Function('window', HQ_SRC))(win);
  var NC = win.VPNoContact;
  var WORKER = { on: false, ready: true };
  NC.init({ post: function (p, b) { posts.push({ p: p, b: b }); if (b.preview) return Promise.resolve({ ok: true, on: WORKER.on, ready: WORKER.ready, at: WORKER.on ? '2026-12-07T05:05:00Z' : null, by: WORKER.on ? 'Dean' : null, reason: WORKER.on ? 'Said no' : null });
      WORKER.on = b.on; return Promise.resolve({ ok: true, on: b.on, at: b.on ? '2026-12-07T05:05:00Z' : null, by: b.on ? 'Dean' : null, reason: b.on ? b.reason : null }); },
    ask: function (t) { asks.push(t); return Promise.resolve(ANS.ask); }, askText: function (t) { texts.push(t); return Promise.resolve(ANS.text); },
    tell: function (t) { tells.push(t); return Promise.resolve(); }, canSee: function () { return ROLE === 'owner' || ROLE === 'accounts'; } });
  await NC.venueBlock(U(1));
  check('Details shows "Don\'t contact", Off, and a Turn on button', /Don't contact/.test(el.innerHTML) && /Off\. Automatic emails and texts go as normal\./.test(el.innerHTML) && /data-on="1"/.test(el.innerHTML) && /Turn on/.test(el.innerHTML), el.innerHTML);
  /* main, INBOX 1213 (7 Dec 2026): until the Mac's half of row 248 is in, the card says plainly that the Mac's prospect
     emails do not stop yet, and what to do meanwhile. Shown in both states, and in the Turn on confirm below. */
  var MAC_SAYS = 'Automatic prospect emails from the Mac stop from 15 Dec; until then also add the venue to the leave-alone list.';
  check('the card says the Mac\'s prospect emails stop from 15 Dec, and to add the venue to the leave-alone list until then (Off)', el.innerHTML.indexOf(MAC_SAYS) !== -1, el.innerHTML);
  check('and the same words when it is On', NC.blockHtml('v', { ok: true, on: true, ready: true }).indexOf(MAC_SAYS) !== -1);
  ANS.text = null; var c1 = await NC.set(U(1), true, 'The Hotel');
  check('Turn on, then Cancel at "Why?": nothing sent, nothing changed', c1 === null && posts.filter(function (x) { return !x.b.preview; }).length === 0);
  ANS.text = 'Said no'; ANS.ask = false; var c2 = await NC.set(U(1), true, 'The Hotel');
  check('Turn on, a reason, then No at the confirm: nothing sent', c2 === null && posts.filter(function (x) { return !x.b.preview; }).length === 0);
  check('the confirm says what stops and what keeps working, by the venue\'s name', /Turn on Don't contact for The Hotel\?/.test(asks[asks.length - 1]) && /Their account keeps working/.test(asks[asks.length - 1]) && /No automatic emails or texts/.test(asks[asks.length - 1]), asks[asks.length - 1]);
  check('the Turn on confirm carries the Mac words too', asks[asks.length - 1].indexOf(MAC_SAYS) !== -1, asks[asks.length - 1]);
  ANS.ask = true; var c3 = await NC.set(U(1), true, 'The Hotel');
  var lastPost = posts[posts.length - 1];
  check('Yes: one POST, on, with the reason; the block now says On, since when, by whom, why', !!c3 && lastPost.b.on === true && lastPost.b.reason === 'Said no' && /On since .*set by Dean\. Why: Said no/.test(el.innerHTML) && /Turn off/.test(el.innerHTML), [lastPost, el.innerHTML]);
  var c4 = await NC.set(U(1), false, 'The Hotel');
  check('Turn off asks first, then sends off', !!c4 && posts[posts.length - 1].b.on === false && /Turn off Don't contact for The Hotel\?/.test(asks[asks.length - 1]));
  ROLE = 'staff'; var pc = posts.length; el.innerHTML = '';
  await NC.venueBlock(U(2)); var c5 = await NC.set(U(2), true, 'X');
  check('a staff login: nothing drawn, nothing read, nothing sent, and told why', el.innerHTML === '' && posts.length === pc && c5 === null && /Only an HQ owner or accounts login/.test(tells[tells.length - 1]));
  ROLE = 'owner'; WORKER.ready = false;
  await NC.venueBlock(U(3));
  check('before migration 254: the block says so and offers no button', /needs migration 254/.test(el.innerHTML) && !/data-vpnc-set/.test(el.innerHTML), el.innerHTML);
  check('a name with markup in the reason is escaped, never run', /&lt;b&gt;/.test(NC.blockHtml('v', { ok: true, on: true, reason: '<b>x</b>', ready: true })));
  var HQH = readFile('venueplay/app/hq.html');
  check('hq.html loads it, starts it with its own dialogs (owner and accounts), puts the block in Details and fills it, and wires the button',
    /<script src="vp-no-contact-hq\.js"><\/script>/.test(HQH) && /window\.VPNoContact\.init\(\{ post:workerPost, ask:vpAsk, askText:vpAskText, tell:vpTell, canSee:function\(\)\{ return S\.adminRole==="owner"\|\|S\.adminRole==="accounts"; \} \}\)/.test(HQH) &&
    /'<div data-vpnc="'\+esc\(v\.id\)\+'"><\/div>'/.test(HQH) && /window\.VPNoContact\.venueBlock\(S\.openVenue\)/.test(HQH) && /button\[data-vpnc-set\]/.test(HQH));

  section('6. Wired in');
  check('the router sends POST /admin/venue/no-contact and GET /autopilot/no-contact to their handlers', /path === '\/admin\/venue\/no-contact'.*vpaVenueNoContactSwitch\(request, env, json\)/.test(API_SRC) && /path === '\/autopilot\/no-contact'\) return await vpaAutopilotNoContact\(request, env, json\)/.test(API_SRC));
  check('migration 254 is written, not run, carries the TEST guard, makes ONE new table locked to the service role (RLS on, no policy, nothing for anon or authenticated) and touches no existing table', (function () { var m = readFile('venueplay-backend/supabase/venueplay-254-venue-no-contact.sql').replace(/^--.*$/mg, '');
    return /NOT RUN/.test(readFile('venueplay-backend/supabase/venueplay-254-venue-no-contact.sql')) && /VP-STAGING-GUARD-BEGIN/.test(readFile('venueplay-backend/supabase/venueplay-254-venue-no-contact.sql')) &&
      /create table if not exists public\.vp_venue_no_contact/.test(m) && /alter table public\.vp_venue_no_contact enable row level security;/.test(m) &&
      /revoke all on public\.vp_venue_no_contact from public, anon, authenticated;/.test(m) && !/create policy/i.test(m) && !/grant [^;]* to (anon|authenticated|public)/i.test(m) &&
      !/alter table public\.vp_venues\b/.test(m); })());

  print(''); if (bad) { print('FAIL ' + bad + ' of ' + ran); throw new Error(bad + ' failed'); } else print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
