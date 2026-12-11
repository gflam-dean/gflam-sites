/* ROW 494 (Dean 3 Dec 2026, Tonight's Decisions answer 494: "Plain email, then pause"). A venue in its first month with no card that
   STOPPED our reminders gets ONE plain account email 3 days before its month ends (no price, no stats, no selling, no unsubscribe
   line), and is then paused on time (27 on reminders_sent = warned), instead of being held for HQ. Behind VPA_UNSUB_NOTE exactly '1'
   (OFF by default: off, the sweep is exactly as before). Runs the REAL billing Worker (tools/rig-billing-worker.js) and its REAL
   hourly reminder sweep, with the Mac's prospect process live (fresh heartbeat) and not live.

   Run from the repo root:  jsc tools/test-unsub-plain-note-494.js */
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
/* The Mac's process heartbeat (W3), written straight into the audit table at a given time. The older heartbeats are cleared first, so
   this one is the only one. (The rig DOES honour order= and limit= on a GET: review 2 S2 below puts two heartbeats in the table in
   the wrong insert order, so a read that is not newest-first fails.) */
function hb(ms, day6, save3) {
  DB.vp_admin_audit = (DB.vp_admin_audit || []).filter(function (a) { return a.action !== 'prospect_process_heartbeat'; });
  DB.vp_admin_audit.push({ id: 'hb' + ms, action: 'prospect_process_heartbeat', target: 'process', detail: { day3: true, day6: day6 !== false, save3: save3 !== false }, created_at: new Date(ms).toISOString() });
}
async function liveSweep(ms) { hb(ms - 3600000); return await vpaProspectReminderSweep(ENV, ms); }
var REM = function () { return sent.filter(function (m) { return /first month|How is venueplay going/.test(m.subject || '') && !/^venueplay · /.test(m.subject || ''); }); };
function VPA_PROCESS_SELF_DAYS_T() { var m = /const VPA_PROCESS_SELF_DAYS = (\[[^\]]*\])/.exec(readFile('venueplay-backend/worker/venueplay-api-FULL.js')); return m ? JSON.parse(m[1]) : null; }
function sms(vid, step, text) { return call('/autopilot/prospect/process-sms', { venue_id: vid, step: step, text: text }, AP); }
var T6 = "venueplay: Hi Sam, six days into your free trial, we hope you've had a chance to look around. Need any support, like a phone call or a Zoom? Call us on 07 5228 3667. Opt out: {stop}";
function T3(price, std) { return "venueplay: Hi Sam, your first month at Process Hotel ends Wed 9 December. " + (price ? "Add your card by then to keep " + price + " a player (it's " + (std || '$3.00') + " a player after that)." : 'Add your card in Account at venueplay.com.au/app to keep games on.') + ' Need help? Call 07 5228 3667. Opt out: {stop}'; }

(async function () {
  var SIGNIN = bne(2026, 11, 3, 10, 0);          // first month ends Thu 3 Dec 2026
  var DUE = bne(2026, 11, 30, 10, 0);            // Mon 30 Nov, 3 days before: the Mac's save3 day
  var NOTE = function () { return sent.filter(function (m) { return /You asked us to stop our emails/.test(m.html || ''); }); };
  var FULL = function () { return sent.filter(function (m) { return /^Last day of your first month|^Your first month at .* ends|^How is venueplay going/.test(m.subject || ''); }); };
  var HELD = function (vid) { return (DB.vp_admin_audit || []).filter(function (a) { return a.action === 'prospect_pause_held' && a.target === 'venue:' + vid; }); };
  /* A stop row as the database keeps it: created_at is set when it is written (default now()). These stops were made on Tue 10 Nov,
     long before the note's first day (review M4: only a stop made before that day counts with the process switch on). */
  var STOP_EARLY = new Date(bne(2026, 11, 10, 10, 0)).toISOString();
  var stopVenue = function (x, atMs) { tbl('vp_onboarding_stops').push({ id: 'st' + x.v.id, venue_id: x.v.id, email: null, mobile: null, created_at: atMs ? new Date(atMs).toISOString() : STOP_EARLY }); };
  var on = function () { ENV.VPA_PROSPECT_PROCESS = '1'; ENV.VPA_UNSUB_NOTE = '1'; };

  section('1. the switch');
  check('vpaUnsubNoteOn: unset, "", "true", "on", "yes", "0", " 1" are OFF; exactly "1" is ON',
    !vpaUnsubNoteOn({}) && !vpaUnsubNoteOn(null) && ['', 'true', 'on', 'yes', '0', ' 1'].every(function (x) { return !vpaUnsubNoteOn({ VPA_UNSUB_NOTE: x }); }) && vpaUnsubNoteOn({ VPA_UNSUB_NOTE: '1' }));

  section('2. OFF (Mac live): exactly as before: no note, the pause is held for HQ');
  world(); ENV.VPA_PROSPECT_PROCESS = '1'; delete ENV.VPA_UNSUB_NOTE;
  var A = await prospect({ name: 'Off Hotel' }, SIGNIN, null); stopVenue(A);
  await liveSweep(DUE);
  check('OFF: nothing sent on the due day, nothing on reminders_sent', NOTE().length === 0 && sent.length === 0 && A.row().reminders_sent.length === 0, [sent.map(function (m) { return m.subject; }), A.row().reminders_sent]);
  var o = await liveSweep(bne(2026, 12, 4, 10, 0));
  check('OFF: after the month, held for HQ (one ticket), not paused', HELD(A.v.id).length === 1 && A.v.status === 'active' && !A.row().paused_at && (o.held || []).indexOf(A.v.id) !== -1, o);

  section('3. ON, Mac live: a stopped venue gets the one plain email, then pauses on time');
  world(); on();
  var B = await prospect({ name: 'Stopped Hotel', first_name: 'Robin' }, SIGNIN, 2.0); stopVenue(B);
  await liveSweep(bne(2026, 11, 27, 10, 0));
  check('Fri 27 Nov (before the due day): nothing', NOTE().length === 0 && B.row().reminders_sent.length === 0, B.row().reminders_sent);
  await liveSweep(bne(2026, 11, 30, 7, 0));
  check('Mon 30 Nov 7am (outside the send window): nothing', NOTE().length === 0 && B.row().reminders_sent.length === 0, B.row().reminders_sent);
  o = await liveSweep(DUE);
  var em = NOTE()[0] || {}, h = String(em.html || ''), t = String(em.text || '');
  check('Mon 30 Nov 10am: ONE email to their address, reminders_sent is [27]', NOTE().length === 1 && sent.length === 1 && (em.to || [])[0] === B.row().email && JSON.stringify(B.row().reminders_sent) === '[27]', [sent.length, em.to, B.row().reminders_sent]);
  check('it is counted in the sweep result as the unsub note', (o.sent || []).some(function (s) { return s.venue === B.v.id && s.kind === 'unsub_note' && s.day === 27; }), o.sent);
  check('subject: "Your first month ends 3 December"', em.subject === 'Your first month ends 3 December', em.subject);
  check('from plain venueplay (hello@send), replies to hello@', em.from === 'venueplay <hello@send.venueplay.com.au>' && em.reply_to === 'hello@venueplay.com.au', [em.from, em.reply_to]);
  check('says the date, the pause and how to keep it: "runs until Thursday 3 December", "games pause after that", "add a card before then"',
    /Your first month runs until Thursday 3 December\./.test(h) && /There is no card on the account, so your games pause after that\./.test(h) && /To keep them running, add a card before then\. Nothing is charged until your first month ends\./.test(h), h.slice(0, 1500));
  check('greets them by first name and names the venue', /Hi Robin,/.test(h) && /your venueplay account at Stopped Hotel\./.test(h), h.slice(0, 900));
  check('the card link is their own card link (an "Add a card" link), no big pink button', /<a href="[^"]*"[^>]*>Add a card<\/a>/.test(h) && !/padding:16px 34px/.test(h), h.slice(0, 2000));
  check('NO price, even on a deal ($2.00 offer): no "$" at all', h.indexOf('$') === -1 && t.indexOf('$') === -1, h.match(/\$[\d.]+/g));
  check('NO selling: no stats, no "Don\'t let that stop", no "Keep it going", no "sad to see you go", no "How\'s it going"',
    !/Don&#39;t let that stop|Don't let that stop|Keep it going|sad to see you go|How(&#39;|')s it going|biggest night|players/i.test(h), h);
  check('NO unsubscribe line or List-Unsubscribe header (it is about their account), and it says so',
    !/unsubscribe/i.test(h) && !/stop these reminders/i.test(h) && !(em.headers && em.headers['List-Unsubscribe']) && /It is about your account, not marketing\./.test(h), [em.headers, h.slice(-1500)]);
  check('house words: lowercase venueplay, no "free", no long dash, no "the ACT", support number once',
    !/VenuePlay|Venueplay/.test(h) && !/\bfree\b/i.test(h.replace(/<[^>]+>/g, ' ')) && !/[\u2013\u2014]/.test(h) && (h.match(/5228 3667/g) || []).length === 1, (h.match(/5228 3667/g) || []).length);
  check('one audit row prospect_unsub_note_sent on the venue', DB.vp_admin_audit.filter(function (a) { return a.action === 'prospect_unsub_note_sent' && a.target === 'venue:' + B.v.id; }).length === 1);
  await liveSweep(bne(2026, 11, 30, 14, 0)); await liveSweep(bne(2026, 12, 1, 10, 0)); await liveSweep(bne(2026, 12, 3, 10, 0));
  check('never twice (that afternoon, the next day, the last day): still one email, reminders_sent still [27]', NOTE().length === 1 && sent.length === 1 && JSON.stringify(B.row().reminders_sent) === '[27]', [sent.length, B.row().reminders_sent]);
  check('warned for the pause (vpaProspectWarned)', vpaProspectWarned(B.row()) === true);
  o = await liveSweep(bne(2026, 12, 4, 10, 0));
  check('after the month: PAUSED ON TIME (suspended, free_month_ended, paused_at), no HQ ticket', B.v.status === 'suspended' && B.v.suspended_reason === 'free_month_ended' && !!B.row().paused_at && HELD(B.v.id).length === 0 && (o.paused || []).indexOf(B.v.id) !== -1, [B.v.status, o]);

  section('4. ON, Mac live: who does NOT get it');
  world(); on();
  var C = await prospect({ name: 'Not Stopped Hotel' }, SIGNIN, null);
  await liveSweep(DUE);
  check('a venue that did NOT stop: nothing from here (the Mac sends its save3)', sent.length === 0 && C.row().reminders_sent.length === 0, sent.map(function (m) { return m.subject; }));
  world(); on();
  var D = await prospect({ name: 'Mac Told Hotel' }, SIGNIN, null); stopVenue(D); D.row().reminders_sent = [27];
  o = await liveSweep(DUE);
  check('27 already on record (the Mac\'s save3 went): nothing more, counted as done', sent.length === 0 && JSON.stringify(D.row().reminders_sent) === '[27]' && o.unsub_note_done === 1, o);
  world(); on();
  var D2 = await prospect({ name: 'Claimed Hotel' }, SIGNIN, null); stopVenue(D2); D2.row().reminders_sent = [-27];
  await liveSweep(DUE);
  check('a claim left behind (-27): never sent again, and not warned (held for HQ at the end)', sent.length === 0 && vpaProspectWarned(D2.row()) === false);
  world(); on();
  var E = await prospect({ name: 'Cold Only Hotel' }, SIGNIN, null);
  tbl('vp_unsubscribes').push({ email: E.row().email, source: 'link', created_at: new Date(bne(2026, 11, 10, 10, 0)).toISOString() });
  await liveSweep(DUE);
  check('Mac live: stopped ONLY on the cold list (still on the Mac\'s process list): nothing from here (never both)', sent.length === 0 && E.row().reminders_sent.length === 0, sent.map(function (m) { return m.subject; }));
  world(); on();
  var F = await prospect({ name: 'No Contact Hotel' }, SIGNIN, null); stopVenue(F); F.row().no_contact = true;
  await liveSweep(DUE);
  check('Don\'t contact: nothing', sent.length === 0 && F.row().reminders_sent.length === 0);
  world(); on();
  var G = await prospect({ name: 'Placeholder Hotel' }, SIGNIN, null); stopVenue(G); G.row().email = vpqPlaceholderEmail('+61412345678');
  await liveSweep(DUE);
  check('no real email (a quick sign-up placeholder): nothing', sent.length === 0 && G.row().reminders_sent.length === 0, [G.row().email, sent.length]);
  world(); on();
  var Gs = await prospect({ name: 'Saturday Hotel' }, SIGNIN, null); stopVenue(Gs);
  await liveSweep(bne(2026, 11, 28, 10, 0));
  check('a Saturday inside the days: nothing (send window)', sent.length === 0);
  world(); on();
  var G2 = await prospect({ name: 'Unread Hotel' }, SIGNIN, null); stopVenue(G2);
  FAIL['vp_onboarding_stops:GET'] = 5;
  await liveSweep(DUE);
  check('the stop list cannot be read: nothing sent, nothing claimed', sent.length === 0 && G2.row().reminders_sent.length === 0, G2.row().reminders_sent);
  FAIL = {};
  await liveSweep(bne(2026, 11, 30, 11, 0));
  check('...and the next hour, once readable, it goes', NOTE().length === 1 && JSON.stringify(G2.row().reminders_sent) === '[27]', G2.row().reminders_sent);
  world(); on();
  var G3 = await prospect({ name: 'Late Hotel' }, SIGNIN, null); stopVenue(G3);
  await liveSweep(bne(2026, 12, 3, 10, 0));
  check('not told before (missed days): the LAST DAY itself still sends it', NOTE().length === 1 && JSON.stringify(G3.row().reminders_sent) === '[27]', G3.row().reminders_sent);
  world(); on();
  var G4 = await prospect({ name: 'Too Late Hotel' }, SIGNIN, null); stopVenue(G4);
  o = await liveSweep(bne(2026, 12, 4, 10, 0));
  check('never after the month has ended: no plain email, nothing on reminders_sent, held for HQ as before', NOTE().length === 0 && G4.row().reminders_sent.length === 0 && HELD(G4.v.id).length === 1 && (o.held || []).indexOf(G4.v.id) !== -1, o);

  section('5. ON, Mac live: a send or a save that fails');
  world(); on();
  var H = await prospect({ name: 'Fail Hotel' }, SIGNIN, null); stopVenue(H);
  var keepFetch = globalThis.fetch, failResend = true;
  globalThis.fetch = function (url, opts) { if (failResend && String(url).indexOf('api.resend.com/emails') !== -1) return Promise.resolve({ ok: false, status: 500, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve(''); } }); return keepFetch(url, opts); };
  await liveSweep(DUE);
  check('Resend fails: the claim is taken back (reminders_sent [] again), not warned', H.row().reminders_sent.length === 0 && sent.length === 0, H.row().reminders_sent);
  failResend = false;
  await liveSweep(bne(2026, 11, 30, 11, 0));
  globalThis.fetch = keepFetch;
  check('...the next hour it goes, once', NOTE().length === 1 && JSON.stringify(H.row().reminders_sent) === '[27]', H.row().reminders_sent);
  world(); on();
  var I = await prospect({ name: 'Claim Fail Hotel' }, SIGNIN, null); stopVenue(I);
  FAIL['vp_prospects:PATCH'] = 1;
  o = await liveSweep(DUE);
  check('the claim cannot be saved: NOTHING is sent', sent.length === 0 && I.row().reminders_sent.length === 0 && o.save_failed === I.v.id, o);
  FAIL = {};
  world(); on(); delete ENV.RESEND_API_KEY;
  var J = await prospect({ name: 'No Key Hotel' }, SIGNIN, null); stopVenue(J);
  await liveSweep(DUE);
  ENV.RESEND_API_KEY = 'k';
  check('no Resend key: nothing sent, nothing claimed', sent.length === 0 && J.row().reminders_sent.length === 0);

  section('6. ON, Mac NOT live (no heartbeat): the Worker\'s own reminders');
  world(); on();
  var K = await prospect({ name: 'Old Way Stopped Hotel' }, SIGNIN, 2.0); stopVenue(K);
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 26, 10, 0));
  check('stopped: no "one week left" reminder (as before)', FULL().length === 0, sent.map(function (m) { return m.subject; }));
  await vpaProspectReminderSweep(ENV, DUE);
  check('stopped: the plain email on the due day, reminders_sent [27]', NOTE().length === 1 && sent.length === 1 && JSON.stringify(K.row().reminders_sent) === '[27]', [sent.map(function (m) { return m.subject; }), K.row().reminders_sent]);
  await vpaProspectReminderSweep(ENV, bne(2026, 12, 3, 10, 0));
  check('stopped: on the last day NO full "Last day" reminder (with its deal price and stats): still the one email', sent.length === 1 && FULL().length === 0, sent.map(function (m) { return m.subject; }));
  await vpaProspectReminderSweep(ENV, bne(2026, 12, 4, 10, 0));
  check('stopped: paused on time after the month, no HQ ticket', K.v.status === 'suspended' && HELD(K.v.id).length === 0);
  /* Review M1 (9 Dec 2026): the cold list counts here ONLY with the process switch OFF (then the Mac gets no process list at all). */
  world(); delete ENV.VPA_PROSPECT_PROCESS; ENV.VPA_UNSUB_NOTE = '1';
  var K2 = await prospect({ name: 'Old Way Cold Hotel' }, SIGNIN, null);
  tbl('vp_unsubscribes').push({ email: K2.row().email, source: 'link', created_at: new Date(bne(2026, 11, 10, 10, 0)).toISOString() });
  await vpaProspectReminderSweep(ENV, DUE);
  check('process switch OFF: a stop on the cold list (their own click) counts too (the reminders\' own gate): the plain email', NOTE().length === 1 && JSON.stringify(K2.row().reminders_sent) === '[27]', K2.row().reminders_sent);
  world(); on();
  var L = await prospect({ name: 'Old Way Hotel' }, SIGNIN, null);
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 26, 10, 0));
  await vpaProspectReminderSweep(ENV, DUE);
  await vpaProspectReminderSweep(ENV, bne(2026, 12, 3, 10, 0));
  check('NOT stopped: no plain email; the full reminders go exactly as before (one week left, then the last day)', NOTE().length === 0 && FULL().length === 2 &&
    /^Your first month at Old Way Hotel ends/.test(FULL()[0].subject) && /^Last day of your first month at Old Way Hotel/.test(FULL()[1].subject), sent.map(function (m) { return m.subject; }));
  world(); ENV.VPA_PROSPECT_PROCESS = '1'; delete ENV.VPA_UNSUB_NOTE;
  var M = await prospect({ name: 'Old Way Off Hotel' }, SIGNIN, null); stopVenue(M);
  await vpaProspectReminderSweep(ENV, DUE);
  await vpaProspectReminderSweep(ENV, bne(2026, 12, 3, 10, 0));
  check('switch OFF, Mac not live, stopped: exactly as before (no plain email; the last-day notice goes)', NOTE().length === 0 && FULL().length === 1 && /^Last day of your first month/.test(FULL()[0].subject), sent.map(function (m) { return m.subject; }));

  section('7. review fixes (9 Dec 2026): M1 heartbeat flip, S1 mobile, S3 card link');
  /* M1: process switch ON, Mac's heartbeat missing / stale / unreadable this hour, venue stopped ONLY on the cold list. It is still on
     the Mac's process list (vpaProcessRows filters the onboarding list only) and the Mac's save3 never reads the Worker's 27, so a note
     here would be the first of two emails. It must get nothing from this step. */
  var coldOnly = async function (name) {
    var X = await prospect({ name: name }, SIGNIN, null);
    tbl('vp_unsubscribes').push({ email: X.row().email, source: 'link', created_at: new Date(bne(2026, 11, 10, 10, 0)).toISOString() });
    return X;
  };
  /* Is the venue on the Mac's process list? Asks the REAL quiet-list route (GET /autopilot/prospects/quiet, review M2 of 9 Dec), not a
     re-implementation of its filter. Returns null when the answer has no process list at all. */
  var onMacList = async function (X) { var r = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
    if (r.status !== 200 || !Array.isArray(r.body.process)) return null;
    return r.body.process.some(function (x) { return x.venue_id === X.v.id; }); };
  world(); on();
  var M1a = await coldOnly('Flip Missing Hotel');
  o = await vpaProspectReminderSweep(ENV, DUE);
  check('M1: switch ON, NO heartbeat, cold-list-only stop: no plain email, no 27 (the venue stays on the Mac\'s process list, so its save3 would be a second email)',
    o.process_live === false && NOTE().length === 0 && sent.length === 0 && M1a.row().reminders_sent.length === 0 && (await onMacList(M1a)) === true, [o.process_live, sent.map(function (m) { return m.subject; }), M1a.row().reminders_sent]);
  world(); on();
  var M1b = await coldOnly('Flip Stale Hotel');
  hb(DUE - 27 * 3600000); DB.vp_onboarding_sync[0].last_sync_at = new Date(DUE - 3600000).toISOString();   // the cold-list sync fresh
  o = await vpaProspectReminderSweep(ENV, DUE);
  check('M1: switch ON, heartbeat 27 h old (cold-list sync fresh), cold-list-only stop: no plain email, no 27',
    o.process_live === false && NOTE().length === 0 && sent.length === 0 && M1b.row().reminders_sent.length === 0, [o.process_live, M1b.row().reminders_sent]);
  world(); on();
  var M1c = await coldOnly('Flip Unread Hotel');
  hb(DUE - 3600000); FAIL['vp_admin_audit:GET'] = 1;
  o = await vpaProspectReminderSweep(ENV, DUE);
  FAIL = {};
  check('M1: switch ON, the heartbeat read fails once, cold-list-only stop: no plain email, no 27',
    o.process_live === false && NOTE().length === 0 && sent.length === 0 && M1c.row().reminders_sent.length === 0, [o.process_live, M1c.row().reminders_sent]);
  await vpaProspectReminderSweep(ENV, bne(2026, 12, 3, 10, 0));
  check('M1: ...and that venue is handled as before this row (Mac not live, last day): the full last-day notice, never the plain email',
    NOTE().length === 0 && FULL().length === 1 && /^Last day of your first month/.test(FULL()[0].subject), sent.map(function (m) { return m.subject; }));
  world(); on();
  var M1d = await prospect({ name: 'Flip Onboarding Hotel' }, SIGNIN, null); stopVenue(M1d);
  o = await vpaProspectReminderSweep(ENV, DUE);
  check('M1: switch ON, no heartbeat, stopped on the ONBOARDING list (off the Mac\'s list): still the one plain email, [27]',
    o.process_live === false && NOTE().length === 1 && JSON.stringify(M1d.row().reminders_sent) === '[27]' && (await onMacList(M1d)) === false, M1d.row().reminders_sent);
  /* S1 + M2: a stop row that matches only by MOBILE (no venue, another email). The Mac's list is filtered on the ACCOUNT mobile
     (venueplay_founding.mobile) first, else the prospect phone (vpaProspectMobile). Here the two DIFFER: account mobile B 0423 456 789,
     prospect phone A 0412 345 678 (the rig's prospect() gives every account 0412 345 678, so B is set by hand). */
  var twoMobiles = async function (name) {
    var X = await prospect({ name: name }, SIGNIN, null); X.row().phone = '0412 345 678';
    DB.venueplay_founding.filter(function (f) { return f.id === X.v.founding_id; })[0].mobile = '0423 456 789';
    return X;
  };
  /* SELECT HONOURED for venueplay_founding in these checks (the rig hands back the whole row for this table), so a sweep that never
     asks for `mobile` cannot still "see" it: a GET with select= gets back only the columns it named, as PostgREST answers. */
  var keepF = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    var u = String(url), m = /\/rest\/v1\/venueplay_founding\?(.*)$/.exec(u);
    if (!m || ((opts && opts.method) || 'GET') !== 'GET') return keepF(url, opts);
    var sel = null; m[1].split('&').forEach(function (kv) { if (kv.indexOf('select=') === 0) sel = decodeURIComponent(kv.slice(7)); });
    return keepF(url, opts).then(function (res) {
      if (!sel || sel === '*' || !res || !res.ok) return res;
      var want = sel.split(',');
      return res.json().then(function (rows) {
        var out = Array.isArray(rows) ? rows.map(function (r) { var o = {}; want.forEach(function (c) { if (c in r) o[c] = r[c]; }); return o; }) : rows;
        return { ok: res.ok, status: res.status, headers: res.headers, json: function () { return Promise.resolve(out); }, text: function () { return Promise.resolve(JSON.stringify(out)); } };
      });
    });
  };
  at(DUE);
  world(); on();
  var S1 = await twoMobiles('Mobile Stop Hotel');
  tbl('vp_onboarding_stops').push({ id: 'stm', venue_id: null, email: 'someone.else@other.example', mobile: '+61423456789', created_at: STOP_EARLY });
  var S1list = await onMacList(S1);
  await liveSweep(DUE);
  check('S1: Mac live, the stop carries the ACCOUNT mobile only: the real quiet list leaves the venue out AND the plain email goes, [27]',
    S1list === false && NOTE().length === 1 && JSON.stringify(S1.row().reminders_sent) === '[27]', [S1list, NOTE().length, S1.row().reminders_sent]);
  world(); on();
  var M2 = await twoMobiles('Phone Stop Hotel');
  tbl('vp_onboarding_stops').push({ id: 'stp', venue_id: null, email: 'someone.else@other.example', mobile: '+61412345678', created_at: STOP_EARLY });
  var M2list = await onMacList(M2);
  o = await liveSweep(DUE);
  check('M2: Mac live, the stop carries the PROSPECT phone only (account mobile differs): the real quiet list KEEPS the venue, so NO plain email, no 27 (never two)',
    M2list === true && NOTE().length === 0 && sent.length === 0 && M2.row().reminders_sent.length === 0, [M2list, sent.map(function (m) { return m.subject; }), M2.row().reminders_sent]);
  world(); on();
  var M2n = await twoMobiles('Phone Stop No Heartbeat Hotel');
  tbl('vp_onboarding_stops').push({ id: 'stp2', venue_id: null, email: 'someone.else@other.example', mobile: '+61412345678', created_at: STOP_EARLY });
  o = await vpaProspectReminderSweep(ENV, DUE);
  check('M2: the same with NO heartbeat (switch on): still on the Mac\'s list, still no plain email, no 27',
    (await onMacList(M2n)) === true && NOTE().length === 0 && M2n.row().reminders_sent.length === 0, [o.process_live, M2n.row().reminders_sent]);
  /* M3 (third review, 9 Dec 2026): the account read FAILS. failReads(re, n): the next n GETs of venueplay_founding whose URL matches re
     answer 503 (the sweep's own lenient read, then the note step's strict read). */
  var failLeft = 0, failRe = null, beforeFail = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    var u = String(url);
    if (failLeft > 0 && ((opts && opts.method) || 'GET') === 'GET' && u.indexOf('/rest/v1/venueplay_founding?') !== -1 && failRe.test(u)) {
      failLeft--; return Promise.resolve({ ok: false, status: 503, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve('upstream blip'); } }); }
    return beforeFail(url, opts);
  };
  var failReads = function (re, n) { failRe = re; failLeft = n; };
  /* One regex for both reads (with or without mobile), so the same check runs against every version of the sweep: per venue the sweep's
     own read always comes first, so failing ONE fails exactly the sweep's read; failing TWO fails the sweep's read and then the step's. */
  var ANY_READ = /select=id,status,stripe_subscription_id,bill_by_invoice(,mobile)?&limit=1/, SWEEP_READ = ANY_READ;
  world(); on();
  var M3a = await twoMobiles('Account Blip Phone Stop Hotel');
  tbl('vp_onboarding_stops').push({ id: 'st3a', venue_id: null, email: 'someone.else@other.example', mobile: '+61412345678', created_at: STOP_EARLY });
  var M3aList = await onMacList(M3a);
  failReads(SWEEP_READ, 1);
  o = await liveSweep(DUE);
  check('M3: the sweep\'s account read fails once, the stop carries the PROSPECT phone only: the real quiet list KEEPS the venue, so NO plain email, no 27 (never two)',
    failLeft === 0 && M3aList === true && NOTE().length === 0 && sent.length === 0 && M3a.row().reminders_sent.length === 0, [failLeft, M3aList, sent.map(function (m) { return m.subject; }), M3a.row().reminders_sent]);
  world(); on();
  var M3b = await twoMobiles('Account Blip Mobile Stop Hotel');
  tbl('vp_onboarding_stops').push({ id: 'st3b', venue_id: null, email: 'someone.else@other.example', mobile: '+61423456789', created_at: STOP_EARLY });
  var M3bList = await onMacList(M3b);
  failReads(SWEEP_READ, 1);
  o = await liveSweep(DUE);
  check('M3: the sweep\'s account read fails once, the stop carries the ACCOUNT mobile only: off the real quiet list, and the note still goes (the step reads the account itself), [27]',
    failLeft === 0 && M3bList === false && NOTE().length === 1 && JSON.stringify(M3b.row().reminders_sent) === '[27]', [failLeft, M3bList, NOTE().length, M3b.row().reminders_sent]);
  world(); on();
  var M3c = await twoMobiles('Account Down Hotel');
  tbl('vp_onboarding_stops').push({ id: 'st3c', venue_id: null, email: 'someone.else@other.example', mobile: '+61412345678', created_at: STOP_EARLY });
  failReads(ANY_READ, 2);
  o = await liveSweep(DUE);
  check('M3: the account cannot be read at all this hour (both reads fail): no plain email, nothing claimed, counted as unsub_note_acct_unread',
    failLeft === 0 && NOTE().length === 0 && sent.length === 0 && M3c.row().reminders_sent.length === 0 && (o.unsub_note_acct_unread || []).indexOf(M3c.v.id) !== -1, [failLeft, o.unsub_note_acct_unread, M3c.row().reminders_sent]);
  await liveSweep(bne(2026, 11, 30, 11, 0));
  check('M3: ...the next hour, the account readable again: still no plain email (the stop carries the prospect phone; the Mac has it)', NOTE().length === 0 && M3c.row().reminders_sent.length === 0, M3c.row().reminders_sent);
  world(); on();
  var M3d = await prospect({ name: 'Card Blip Hotel' }, SIGNIN, null); stopVenue(M3d);
  DB.venueplay_founding.filter(function (f) { return f.id === M3d.v.founding_id; })[0].status = 'card_on_file';
  failReads(SWEEP_READ, 1);
  o = await liveSweep(DUE);
  check('M3: a venue WITH a card whose sweep account read fails once (looks like no card there): the step\'s own read sees the card, NO "no card" email, nothing claimed',
    failLeft === 0 && NOTE().length === 0 && sent.length === 0 && M3d.row().reminders_sent.length === 0, [failLeft, sent.map(function (m) { return m.subject; }), M3d.row().reminders_sent]);
  world(); on();
  var M3e = await twoMobiles('Account Gone Hotel');
  DB.venueplay_founding = DB.venueplay_founding.filter(function (f) { return f.id !== M3e.v.founding_id; });
  tbl('vp_onboarding_stops').push({ id: 'st3e', venue_id: null, email: 'someone.else@other.example', mobile: '+61412345678', created_at: STOP_EARLY });
  var M3eList = await onMacList(M3e);
  o = await liveSweep(DUE);
  check('M3: the account row is really NOT there (read fine, no row), stop on the prospect phone: the quiet list leaves it out too, so the note goes, once, [27]',
    M3eList === false && NOTE().length === 1 && JSON.stringify(M3e.row().reminders_sent) === '[27]', [M3eList, NOTE().length, M3e.row().reminders_sent]);
  globalThis.fetch = beforeFail;
  unpin();
  globalThis.fetch = keepF;
  /* S3: no card link (no founding row) = no note (the note says "add a card"); nothing claimed. */
  world(); on();
  var S3 = await prospect({ name: 'No Founding Hotel' }, SIGNIN, null); stopVenue(S3); S3.v.founding_id = null;
  o = await liveSweep(DUE);
  check('S3: no founding row (no card link): no plain email, nothing claimed, counted as unsub_note_no_link',
    NOTE().length === 0 && sent.length === 0 && S3.row().reminders_sent.length === 0 && (o.unsub_note_no_link || []).indexOf(S3.v.id) !== -1, [o.unsub_note_no_link, S3.row().reminders_sent]);
  /* S3: the card link throws: nothing claimed (no -27 left behind) and the sweep goes on to the next venue. */
  world(); on();
  var S3a = await prospect({ name: 'Link Throws Hotel' }, SIGNIN, null); stopVenue(S3a);
  var S3b = await prospect({ name: 'Next Venue Hotel' }, SIGNIN, null); stopVenue(S3b);
  var keepLink = vpaCardLink, threw = null;
  vpaCardLink = async function (env, fid) { if (fid === S3a.v.founding_id) throw new Error('boom'); return keepLink(env, fid); };
  try { o = await liveSweep(DUE); } catch (e) { threw = String(e && e.message); }
  vpaCardLink = keepLink;
  check('S3: the card link throws: the sweep does not stop, nothing claimed for that venue, the next venue still gets its note',
    threw === null && S3a.row().reminders_sent.length === 0 && JSON.stringify(S3b.row().reminders_sent) === '[27]' && NOTE().length === 1 && (NOTE()[0].to || [])[0] === S3b.row().email,
    [threw, S3a.row().reminders_sent, S3b.row().reminders_sent]);

  section('8. review M4 (9 Dec 2026): the Mac\'s save3 went, its 27 did not land, THEN a stop: never a second email');
  /* Through the REAL quiet list and the REAL process-mark route (POST /autopilot/prospect/process-mark), Mac live. failIn(n): the next n
     GETs of venueplay_founding with id=in. (the whole-list read process-mark makes) answer 503. */
  var m4Left = 0, m4Keep = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    var u = String(url);
    if (m4Left > 0 && ((opts && opts.method) || 'GET') === 'GET' && u.indexOf('/rest/v1/venueplay_founding?') !== -1 && u.indexOf('id=in.') !== -1) {
      m4Left--; return Promise.resolve({ ok: false, status: 503, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve('upstream blip'); } }); }
    return m4Keep(url, opts);
  };
  var D0 = bne(2026, 11, 30, 0, 0);   // Mon 30 Nov: the note's first day = the Mac's save3 day (Brisbane midnight)
  var m4 = async function (name, markFails, stopAt, procSwitch) {
    world(); on(); if (procSwitch === false) delete ENV.VPA_PROSPECT_PROCESS;
    var X = await prospect({ name: name }, SIGNIN, null);
    var early = stopAt < bne(2026, 11, 30, 10, 0);
    if (early) stopVenue(X, stopAt);   // a stop made before 10:00 is on the list when the Mac reads it
    at(bne(2026, 11, 30, 10, 0)); var onList = procSwitch === false ? null : await onMacList(X);
    at(bne(2026, 11, 30, 10, 5)); hb(bne(2026, 11, 30, 10, 0));
    m4Left = markFails ? 1 : 0;
    /* The Mac marks save3 only for a venue on its list (it sent save3 to it); an early stop means no save3, so no mark. */
    var mark = (procSwitch === false || early) ? { status: 0 } : await call('/autopilot/prospect/process-mark', { venue_id: X.v.id, step: 'save3' }, AP);
    var markLeft = m4Left; m4Left = 0;
    var afterMark = JSON.stringify(X.row().reminders_sent);
    if (!early) stopVenue(X, stopAt);
    unpin();
    var res = await liveSweep(bne(2026, 11, 30, 11, 0));
    return { X: X, onList: onList, mark: mark.status, markLeft: markLeft, afterMark: afterMark, out: res };
  };
  var r4 = await m4('Mark Lands Hotel', false, bne(2026, 11, 30, 10, 20));
  check('M4 control: on the real list at 10:00 (save3 due), process-mark lands (200, [27]), stop at 10:20, 11:00 sweep: no note (one email)',
    r4.onList === true && r4.mark === 200 && r4.afterMark === '[27]' && NOTE().length === 0 && sent.length === 0, [r4.onList, r4.mark, r4.afterMark, sent.length]);
  r4 = await m4('Mark Fails Hotel', true, bne(2026, 11, 30, 10, 20));
  check('M4: process-mark FAILS (a read blips: not 200, nothing on record), stop at 10:20 on the save3 day, 11:00 sweep: NO note, no 27 (save3 may have gone: never a second email), counted as unsub_note_late_stop',
    r4.onList === true && r4.markLeft === 0 && r4.mark !== 200 && r4.afterMark === '[]' && NOTE().length === 0 && sent.length === 0 && r4.X.row().reminders_sent.length === 0 && (r4.out.unsub_note_late_stop || []).indexOf(r4.X.v.id) !== -1,
    [r4.onList, r4.mark, r4.markLeft, r4.afterMark, sent.length, r4.X.row().reminders_sent, r4.out.unsub_note_late_stop]);
  await liveSweep(bne(2026, 12, 1, 10, 0)); await liveSweep(bne(2026, 12, 3, 10, 0));
  var o4 = await liveSweep(bne(2026, 12, 4, 10, 0));
  check('M4: ...nothing to the venue later in the month either, and after it the pause is HELD for HQ (its ticket to sales@; not warned on record), as before this row',
    NOTE().length === 0 && sent.filter(function (m) { return (m.to || [])[0] === r4.X.row().email; }).length === 0 && HELD(r4.X.v.id).length === 1 && r4.X.v.status === 'active' && (o4.held || []).indexOf(r4.X.v.id) !== -1, [sent.map(function (m) { return [m.subject, m.to]; }), o4.held, HELD(r4.X.v.id).length, r4.X.v.status]);
  r4 = await m4('Stop Just Before Hotel', false, D0 - 1000);
  check('M4: a stop made one second BEFORE the note\'s first day (off the Mac\'s list for every save3 pass): the note goes, [27]',
    r4.onList === false && NOTE().length === 1 && JSON.stringify(r4.X.row().reminders_sent) === '[27]', [r4.onList, NOTE().length, r4.X.row().reminders_sent]);
  r4 = await m4('Stop At Midnight Hotel', true, D0);
  check('M4: a stop made AT the start of the note\'s first day: no note (save3 could already have gone that day)',
    NOTE().length === 0 && r4.X.row().reminders_sent.length === 0 && (r4.out.unsub_note_late_stop || []).indexOf(r4.X.v.id) !== -1, [NOTE().length, r4.X.row().reminders_sent]);
  r4 = await m4('Stop Day3 Email Hotel', false, bne(2026, 11, 5, 14, 0));
  check('M4: a stop pressed in an EARLIER email (Thu 5 Nov), long before the note\'s day: the note goes, [27] (Dean\'s choice kept)',
    r4.onList === false && NOTE().length === 1 && JSON.stringify(r4.X.row().reminders_sent) === '[27]', [r4.onList, NOTE().length, r4.X.row().reminders_sent]);
  r4 = await m4('Switch Off Late Stop Hotel', false, bne(2026, 11, 30, 10, 20), false);
  check('1228(a): process switch OFF: a stop made ON the note\'s day does NOT count (a save3 from just before the flip may have lost its 27): no note, nothing claimed, counted late',
    NOTE().length === 0 && r4.X.row().reminders_sent.length === 0 && (r4.out.unsub_note_late_stop || []).indexOf(r4.X.v.id) !== -1, [NOTE().length, r4.X.row().reminders_sent, r4.out.unsub_note_late_stop]);
  var late4 = r4.X;
  await liveSweep(bne(2026, 12, 1, 10, 0)); await liveSweep(bne(2026, 12, 3, 10, 0));
  var o5 = await liveSweep(bne(2026, 12, 4, 10, 0));
  check('1228(a) review 11 Dec: process switch OFF, a late stop: NOTHING reaches that venue through the month\'s end (no last-day "sad to see you go" email), and its pause is HELD for HQ',
    NOTE().length === 0 && sent.filter(function (m) { return (m.to || [])[0] === late4.row().email; }).length === 0 && HELD(late4.v.id).length === 1 && late4.v.status === 'active' && (o5.held || []).indexOf(late4.v.id) !== -1,
    [sent.filter(function (m) { return (m.to || [])[0] === late4.row().email; }).map(function (m) { return m.subject; }), o5.held, HELD(late4.v.id).length, late4.v.status]);
  r4 = await m4('Switch Off Early Stop Hotel', false, bne(2026, 11, 10, 10, 0), false);
  check('1228(a): process switch OFF: a stop made BEFORE the note\'s day still counts: the note goes, [27]',
    NOTE().length === 1 && JSON.stringify(r4.X.row().reminders_sent) === '[27]', [NOTE().length, r4.X.row().reminders_sent]);
  world(); on(); delete ENV.VPA_PROSPECT_PROCESS;
  var C4 = await prospect({ name: 'Switch Off Late Cold Hotel' }, SIGNIN, null);
  tbl('vp_unsubscribes').push({ email: C4.row().email, source: 'link', created_at: new Date(bne(2026, 11, 30, 9, 0)).toISOString() });
  o = await vpaProspectReminderSweep(ENV, DUE);
  check('1228(a): process switch OFF: their own cold-list click made ON the note\'s day: no note, nothing claimed, counted late',
    NOTE().length === 0 && C4.row().reminders_sent.length === 0 && (o.unsub_note_late_stop || []).indexOf(C4.v.id) !== -1, [NOTE().length, C4.row().reminders_sent, o.unsub_note_late_stop]);
  /* S6 (fifth review): the time rules of vpaOnbFirstStopMs. An unreadable created_at counts as made NOW (never before the day); and every
     matching row is read, the EARLIEST wins (the late row is inserted FIRST here, so reading only one row would see the late one). */
  world(); on();
  var S6a = await prospect({ name: 'Junk Time Hotel' }, SIGNIN, null);
  tbl('vp_onboarding_stops').push({ id: 'st6a', venue_id: S6a.v.id, email: null, mobile: null, created_at: 'not a time' });
  o = await liveSweep(DUE);
  check('S6: a stop row whose created_at cannot be read counts as made now (not before the note\'s day): no note, nothing claimed, counted late',
    NOTE().length === 0 && S6a.row().reminders_sent.length === 0 && (o.unsub_note_late_stop || []).indexOf(S6a.v.id) !== -1, [NOTE().length, S6a.row().reminders_sent, o.unsub_note_late_stop]);
  world(); on();
  var S6b = await prospect({ name: 'Two Rows Hotel' }, SIGNIN, null);
  tbl('vp_onboarding_stops').push({ id: 'st6b1', venue_id: S6b.v.id, email: null, mobile: null, created_at: new Date(bne(2026, 11, 30, 10, 20)).toISOString() });
  tbl('vp_onboarding_stops').push({ id: 'st6b2', venue_id: null, email: S6b.row().email, mobile: null, created_at: STOP_EARLY });
  o = await liveSweep(DUE);
  check('S6: two stop rows, the LATE one (venue, 10:20 on the day) first in the table and the EARLY one (email, 10 Nov) second: the earliest wins, the note goes, [27]',
    NOTE().length === 1 && JSON.stringify(S6b.row().reminders_sent) === '[27]', [NOTE().length, S6b.row().reminders_sent]);

  globalThis.fetch = m4Keep;

  /* N8: the email cannot be made: nothing claimed, the sweep goes on. */
  world(); on();
  var N8a = await prospect({ name: 'Render Throws Hotel' }, SIGNIN, null); stopVenue(N8a);
  var N8b = await prospect({ name: 'After Render Hotel' }, SIGNIN, null); stopVenue(N8b);
  var keepRender = vpaRenderUnsubNote; threw = null;
  vpaRenderUnsubNote = function (env, x) { if (x.venueName === 'Render Throws Hotel') throw new Error('boom'); return keepRender(env, x); };
  try { o = await liveSweep(DUE); } catch (e) { threw = String(e && e.message); }
  vpaRenderUnsubNote = keepRender;
  check('N8: the email cannot be made: the sweep does not stop, nothing claimed for that venue, the next venue still gets its note',
    threw === null && N8a.row().reminders_sent.length === 0 && JSON.stringify(N8b.row().reminders_sent) === '[27]' && NOTE().length === 1 && (o.unsub_note_unrendered || []).indexOf(N8a.v.id) !== -1,
    [threw, N8a.row().reminders_sent, N8b.row().reminders_sent]);

  if (badCount()) throw new Error('row 494 unsub note: ' + badCount() + ' of ' + ran + ' failed');
  print(''); print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
