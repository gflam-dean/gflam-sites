/* DEAN'S PROSPECT PROCESS, THE WORKER SIDE (Dean 2 Dec 2026, INBOX 1015; branch queue/prospect-process-2dec). Behind
   VPA_PROSPECT_PROCESS exactly '1' (like VPH_HOST_PLAN), OFF by default. Runs the REAL billing Worker (tools/rig-billing-worker.js)
   through its REAL router and hourly reminder sweep:
     1. OFF (unset, 'true', 1): the two new routes are the unknown-route 404, the quiet list has no 'process', the card reminders
        go as before, a cancelling venue is told 2 days before its last day
     2. ON: no card reminder (email or text) to a prospect we set up; a self sign-up keeps its reminders
     3. ON: the quiet list carries the signed-in first-month rows with THEIR OWN offer_rate, the standard rate, stop link
     4. ON: POST /autopilot/prospect/process-sms: once ever per step, send window, a price only from their own deal
        (offer_rate 2.00 shows $2.00: review-1014 item 5), the guards; save3 marks the venue warned
     5. ON: POST /autopilot/prospect/process-mark: a save3 email that went counts as warned (27)
     6. ON: a cancelling venue is told 3 days before its last day (vpaLastDayDue / vpaLastDayLead)

   Run from the repo root:  jsc tools/test-prospect-free-month.js */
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
  var SIGNIN = bne(2026, 11, 2, 10, 0);
  section('1. OFF: everything exactly as before');
  world(); delete ENV.VPA_PROSPECT_PROCESS;
  check('vpaProcessOn: unset, "", "true", "on", "yes", "0" are OFF; exactly "1" is ON',
    !vpaProcessOn(ENV) && ['', 'true', 'on', 'yes', '0', ' 1'].every(function (x) { return !vpaProcessOn({ VPA_PROSPECT_PROCESS: x }); }) && vpaProcessOn({ VPA_PROSPECT_PROCESS: '1' }) && !vpaProcessOn(null));
  var A = await prospect({}, SIGNIN, 2.5);
  var r = await sms(A.v.id, 'day6', T6);
  check('OFF: process-sms is the unknown-route 404, nothing sent', r.status === 404 && r.body.error === 'not found' && !TEXTS.length, r);
  r = await call('/autopilot/prospect/process-mark', { venue_id: A.v.id, step: 'save3' }, AP);
  check('OFF: process-mark is the unknown-route 404, nothing written', r.status === 404 && A.row().reminders_sent.length === 0, r);
  r = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  /* Only the process keys: queue/offer-price-lines-2dec adds a top-level standard_rate to this OFF return (its own suites need it). */
  check('OFF: the quiet list has no process rows and no process_flag', r.status === 200 && !('process' in r.body) && !('process_flag' in r.body), Object.keys(r.body));
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 10, 0));
  check('OFF: the day-3 card reminder goes to a prospect we set up, as before', REM().length === 1, sent.map(function (m) { return m.subject; }));
  check('OFF: a cancelling venue is told 2 days before its last day (Fri 11 Dec: Wed 9 Dec), as since 16 Sep', vpaLastDayLead(ENV) === 2 && vpaLastDayDue('2026-12-11', vpaLastDayLead(ENV)) === '2026-12-09' && vpaLastDayDue('2026-12-11') === '2026-12-09');

  section('2. ON: no card reminder to a prospect we set up, and (INBOX 1107, Dean 4 Dec) none to a self sign-up either: the Mac sends both day6 + save3');
  world(); ENV.VPA_PROSPECT_PROCESS = '1';
  var H = await prospect({}, SIGNIN, 2.5);
  var S = await prospect({}, SIGNIN, 2.5, 'self');
  var o = await liveSweep(bne(2026, 11, 5, 10, 0));
  check('ON: no day-3 card reminder to the venue we set up (the Mac sends day 6 instead)', REM().filter(function (m) { return m.to[0] === H.row().email; }).length === 0 && o.process_skipped >= 1, o);
  check('ON (INBOX 1034 item 7): the self sign-up gets NO day-3 card email any more', REM().filter(function (m) { return m.to[0] === S.row().email; }).length === 0, REM().map(function (m) { return m.to[0]; }));
  check('ON (INBOX 1107): the self sign-up is counted as skipped for the Mac too (process_skipped 2, process_skipped_self 1)', o.process_skipped === 2 && o.process_skipped_self === 1, o);
  await liveSweep(bne(2026, 11, 17, 10, 0));
  check('ON (INBOX 1107): NO day-15 card reminder to the self sign-up while the Mac is live (it gets the Mac\'s day6 + save3 instead), nothing claimed',
    REM().filter(function (m) { return m.to[0] === S.row().email; }).length === 0 && S.row().reminders_sent.length === 0, S.row().reminders_sent);
  r = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  var sProc = (r.body.process || []).filter(function (x) { return x.venue_id === S.v.id; })[0];
  check('ON (INBOX 1107, nobody gets neither): the self sign-up IS on the Mac\'s process list (source self, signed in, free month), so the Mac can send it day6 + save3',
    r.status === 200 && !!sProc && sProc.source === 'self' && !!sProc.first_signin_at, [r.status, sProc]);
  check('the self sign-up plan is day 15, 23 and 30 (weekends moved as before)', vpaReminderPlan(SIGNIN, VPA_PROCESS_SELF_DAYS_T()).map(function (r) { return r.day + '@' + r.date; }).join(' ') === '15@2026-11-17 23@2026-11-25 30@2026-12-02',
    vpaReminderPlan(SIGNIN, VPA_PROCESS_SELF_DAYS_T()).map(function (r) { return r.day + '@' + r.date; }).join(' '));
  await liveSweep(bne(2026, 11, 25, 10, 0)); await liveSweep(bne(2026, 12, 2, 10, 0));
  check('ON: no one-week-left and no last-day reminder to it either, and nothing claimed in its reminders_sent', REM().filter(function (m) { return m.to[0] === H.row().email; }).length === 0 && H.row().reminders_sent.length === 0, H.row().reminders_sent);
  check('ON (INBOX 1107): the self sign-up got NO card reminder in the whole month (not day 15, not one week left, not the last day)', REM().filter(function (m) { return m.to[0] === S.row().email; }).length === 0 && S.row().reminders_sent.length === 0,
    REM().filter(function (m) { return m.to[0] === S.row().email; }).map(function (m) { return m.subject; }));
  await liveSweep(bne(2026, 12, 3, 10, 0));
  check('ON: its month ends with no save3 on record: NOT paused, held for HQ (a ticket), as for any venue never warned', H.v.status === 'active' && !H.row().paused_at &&
    DB.vp_admin_audit.some(function (a) { return a.action === 'prospect_pause_held' && a.target === 'venue:' + H.v.id; }), H.row());
  check('ON (INBOX 1107): the self sign-up with no save3 on record is held for HQ the same way (never paused unwarned)', S.v.status === 'active' && !S.row().paused_at &&
    DB.vp_admin_audit.some(function (a) { return a.action === 'prospect_pause_held' && a.target === 'venue:' + S.v.id; }), S.row());
  world(); ENV.VPA_PROSPECT_PROCESS = '1';
  var S2 = await prospect({}, SIGNIN, null, 'self');
  at(bne(2026, 11, 30, 10, 0));
  r = await call('/autopilot/prospect/process-mark', { venue_id: S2.v.id, step: 'save3' }, AP);
  unpin();
  await liveSweep(bne(2026, 12, 3, 10, 0));
  check('ON (INBOX 1107): a self sign-up whose save3 went (the Mac\'s, recorded) counts as warned and pauses on time at its month end, with no card reminder from here',
    r.status === 200 && S2.row().reminders_sent.indexOf(27) !== -1 && !!S2.row().paused_at && S2.v.status === 'suspended' && REM().length === 0, [r, S2.row().reminders_sent, S2.v.status]);

  section('2b. ON (Mac fix round W3): the old card reminders stop ONLY while the Mac heartbeat is fresh and says day6 + save3 on');
  var W3 = async function (setup) {
    world(); ENV.VPA_PROSPECT_PROCESS = '1';
    var X = await prospect({}, SIGNIN, null);
    setup();
    var o = await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 10, 0));
    return { o: o, n: REM().filter(function (m) { return m.to[0] === X.row().email; }).length };
  };
  var w = await W3(function () { hb(bne(2026, 11, 5, 9, 0)); });
  check('W3 fresh (1 h old), day6 + save3 on: no day-3 card reminder, skipped, process_live true', w.n === 0 && w.o.process_skipped === 1 && w.o.process_live === true, w.o);
  w = await W3(function () { hb(bne(2026, 11, 4, 7, 0)); });
  check('W3 stale (27 h old): the old day-3 card reminder goes (never a gap)', w.n === 1 && !w.o.process_skipped && w.o.process_live === false, w.o);
  w = await W3(function () { hb(bne(2026, 11, 4, 9, 0)); });
  check('W3 25 h old: still fresh, skipped', w.n === 0 && w.o.process_skipped === 1, w.o);
  w = await W3(function () { });
  check('W3 missing (never posted): the old day-3 card reminder goes', w.n === 1 && w.o.process_live === false, w.o);
  w = await W3(function () { hb(bne(2026, 11, 5, 9, 0), false, true); });
  check('W3 fresh but day6 OFF: the old day-3 card reminder goes', w.n === 1 && w.o.process_live === false, w.o);
  w = await W3(function () { hb(bne(2026, 11, 5, 9, 0), true, false); });
  check('W3 fresh but save3 OFF: the old day-3 card reminder goes', w.n === 1 && w.o.process_live === false, w.o);
  w = await W3(function () { hb(bne(2026, 11, 5, 9, 0)); delete ENV.VPA_PROSPECT_PROCESS; });
  check('W3 switch OFF with a fresh heartbeat: as today (reminder goes, no process_live key)', w.n === 1 && !('process_live' in w.o), w.o);
  w = await W3(function () { hb(bne(2026, 11, 5, 9, 0)); DB.vp_admin_audit.forEach(function (a) { if (a.action === 'prospect_process_heartbeat') a.detail = { day3: true, day6: 'true', save3: 1 }; }); });
  check('W3 a heartbeat whose day6 / save3 are not exactly true: not live, the reminder goes', w.n === 1, w.o);
  world(); ENV.VPA_PROSPECT_PROCESS = '1'; at(bne(2026, 11, 20, 10, 0));
  var HB = function (b, h) { return call('/autopilot/prospect/process-heartbeat', b, h === undefined ? AP : h); };
  r = await HB({ day3: true, day6: true, save3: true });
  var beats = DB.vp_admin_audit.filter(function (a) { return a.action === 'prospect_process_heartbeat'; });
  check('W3 POST process-heartbeat: 200, one audit row with exactly day3/day6/save3, at now', r.status === 200 && r.body.live === true && beats.length === 1 &&
    JSON.stringify(beats[0].detail) === '{"day3":true,"day6":true,"save3":true}' && Math.abs(Date.parse(beats[0].created_at) - _realNow()) < 60000, [r, beats]);
  var BT = Date.parse(beats[0].created_at);   // the fake database stamps created_at with the real clock
  check('W3 ...and the Worker reads it as live an hour later, not 26 hours later', await vpaProcessMacLive(ENV, BT + 3600000) === true && await vpaProcessMacLive(ENV, BT + 26 * 3600000) === false);
  r = await HB({ day3: true, day6: 'yes', save3: true });
  check('W3 a step that is not true/false: 400, nothing written', r.status === 400 && DB.vp_admin_audit.filter(function (a) { return a.action === 'prospect_process_heartbeat'; }).length === 1, r);
  r = await HB({ day3: true, day6: true, save3: true }, { 'X-Autopilot-Key': KEY + 'x' });
  check('W3 a wrong autopilot key: 401, nothing written', r.status === 401 && DB.vp_admin_audit.filter(function (a) { return a.action === 'prospect_process_heartbeat'; }).length === 1, r);
  r = await HB({ day3: true, day6: true, save3: true }, {});
  check('W3 no autopilot key: 401', r.status === 401, r);
  /* REVIEW 2 M1: HOURLY OR ON CHANGE. The Mac posts every 5 minutes (launchd StartInterval 300); one audit row each would be 288 a
     day and bury HQ's audit page (50 rows a page). The fake database stamps created_at with the real clock, so each row this writes
     is re-stamped with the pinned request time (what the database's now() would say). */
  var beatRows = function () { return DB.vp_admin_audit.filter(function (a) { return a.action === 'prospect_process_heartbeat'; }); };
  var HBat = async function (ms, b) { at(ms); var n0 = beatRows().length; var rr = await HB(b);
    beatRows().slice(n0).forEach(function (a) { a.created_at = new Date(ms).toISOString(); }); return { r: rr, wrote: beatRows().length - n0 }; };
  var ON3 = { day3: true, day6: true, save3: true }, OFF6 = { day3: true, day6: true, save3: false }, MIN = 60000, T0 = bne(2026, 11, 20, 10, 0);
  DB.vp_admin_audit = DB.vp_admin_audit.filter(function (a) { return a.action !== 'prospect_process_heartbeat'; });
  var x = await HBat(T0, ON3);
  check('review 2 M1: heartbeat at t0: written (one row), ok, written true', x.r.status === 200 && x.r.body.ok === true && x.r.body.written === true && x.wrote === 1, x);
  x = await HBat(T0 + 10 * MIN, ON3);
  check('review 2 M1: the same steps at t0+10 min: 200 ok and live (the Mac never retries), NOTHING written, written false',
    x.r.status === 200 && x.r.body.ok === true && x.r.body.live === true && x.r.body.written === false && x.wrote === 0, x);
  x = await HBat(T0 + 59 * MIN, ON3);
  check('review 2 M1: the same steps at t0+59 min: still nothing written', x.r.status === 200 && x.r.body.ok === true && x.wrote === 0, x);
  x = await HBat(T0 + 61 * MIN, ON3);
  check('review 2 M1: the same steps at t0+61 min: written (the newest row is over an hour old)', x.r.status === 200 && x.r.body.written === true && x.wrote === 1, x);
  var day0 = beatRows().length, lastPost = T0 + 61 * MIN;
  for (var k5 = 1; k5 <= 288; k5++) { lastPost = T0 + 61 * MIN + k5 * 5 * MIN; await HBat(lastPost, ON3); }
  check('review 2 M1: a day of 5-minute posts (288) with the same steps writes 24 rows, not 288', beatRows().length - day0 === 24, beatRows().length - day0);
  var newestW = Math.max.apply(null, beatRows().map(function (a) { return Date.parse(a.created_at); }));
  check('review 2 M1: the 26 h window still works off the newest WRITTEN row: it is under 1 h 5 min old at the last post; live then and 25 h after it, not 26 h after it',
    lastPost - newestW < 65 * MIN && await vpaProcessMacLive(ENV, lastPost) === true && await vpaProcessMacLive(ENV, newestW + 25 * 3600000) === true &&
    await vpaProcessMacLive(ENV, newestW + 26 * 3600000) === false, [lastPost - newestW]);
  DB.vp_admin_audit = DB.vp_admin_audit.filter(function (a) { return a.action !== 'prospect_process_heartbeat'; });
  x = await HBat(T0, ON3);
  var x2 = await HBat(T0 + 11 * MIN, OFF6);
  check('review 2 M1: the steps CHANGE at t0+11 min (save3 off): written at once, live false, and the sweep reads not-live straight away (never a gap)',
    x.wrote === 1 && x2.wrote === 1 && x2.r.body.ok === true && x2.r.body.live === false && x2.r.body.written === true && await vpaProcessMacLive(ENV, T0 + 11 * MIN + 1000) === false, [x, x2]);
  x = await HBat(T0 + 12 * MIN, ON3);
  check('review 2 M1: changed back at t0+12 min: written at once, live again', x.wrote === 1 && x.r.body.live === true && await vpaProcessMacLive(ENV, T0 + 12 * MIN + 1000) === true, x);
  FAIL['vp_admin_audit:GET'] = 1;
  x = await HBat(T0 + 13 * MIN, ON3);
  check('review 2 M1: the newest heartbeat cannot be read: written anyway (never a gap)', x.r.status === 200 && x.wrote === 1 && x.r.body.written === true, x);
  /* REVIEW 2 S2: the gate reads the NEWEST row. Two heartbeats, inserted oldest first: a read that is oldest-first (or ignores order)
     takes the wrong one. */
  var two = function (olderOn) { DB.vp_admin_audit = DB.vp_admin_audit.filter(function (a) { return a.action !== 'prospect_process_heartbeat'; });
    DB.vp_admin_audit.push({ id: 'hbo', action: 'prospect_process_heartbeat', target: 'process', detail: { day3: true, day6: olderOn, save3: olderOn }, created_at: new Date(T0 - 2 * 3600000).toISOString() });
    DB.vp_admin_audit.push({ id: 'hbn', action: 'prospect_process_heartbeat', target: 'process', detail: { day3: true, day6: !olderOn, save3: !olderOn }, created_at: new Date(T0 - 3600000).toISOString() }); };
  two(true);
  check('review 2 S2: an older all-on heartbeat, then a newer one with day6 + save3 off: NOT live (the newest wins)', await vpaProcessMacLive(ENV, T0) === false);
  two(false);
  check('review 2 S2: an older all-off heartbeat, then a newer all-on one: live (the newest wins)', await vpaProcessMacLive(ENV, T0) === true);
  at(bne(2026, 11, 20, 10, 0));
  delete ENV.VPA_PROSPECT_PROCESS;
  r = await HB({ day3: true, day6: true, save3: true });
  check('W3 switch OFF: the heartbeat route is the unknown-route 404', r.status === 404 && r.body.error === 'not found', r);
  unpin();

  section('3. ON: the quiet list carries the signed-in first-month rows for the Mac');
  world(); ENV.VPA_PROSPECT_PROCESS = '1';
  at(bne(2026, 11, 20, 10, 0));
  var P1 = await prospect({ name: 'Deal Hotel' }, SIGNIN, 2.0);
  var P0 = await prospect({ name: 'No Deal Hotel' }, SIGNIN, 3.0);
  var NS = await prospect({ name: 'Not Signed In Hotel' }, null, null);
  r = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  var rows = r.body.process || [], d1 = rows.filter(function (x) { return x.name === 'Deal Hotel'; })[0] || {};
  check('process_flag "2dec" and the top-level standard_rate 3 (VPA_STANDARD_RATE)', r.body.process_flag === '2dec' && r.body.standard_rate === 3 && /const VPA_STANDARD_RATE = 3\.00,/.test(readFile('venueplay-backend/worker/venueplay-api-FULL.js')), r.body.process_flag);
  check('both signed-in venues are on it, the not-signed-in one is not (it stays on prospects)', rows.length === 2 && !rows.some(function (x) { return x.name === 'Not Signed In Hotel'; }) &&
    r.body.prospects.some(function (x) { return x.name === 'Not Signed In Hotel'; }), rows.map(function (x) { return x.name; }));
  check('each row: status free_month, first sign-in, month end, THEIR OWN offer_rate (2.00, not the 2.50 setting), standard_rate, stop link, no_contact false',
    d1.status === 'free_month' && d1.first_signin_at === P1.row().first_signin_at && d1.free_month_ends_at === P1.row().free_month_ends_at && d1.offer_rate === 2 &&
    d1.standard_rate === 3 && /\/stop\/[0-9a-f]{48}$/.test(d1.stop_url) && d1.no_contact === false && 'reminders_sent' in d1, d1);
  P0.row().cancelled_at = new Date(bne(2026, 11, 19, 10, 0)).toISOString();
  r = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  var c0 = (r.body.process || []).filter(function (x) { return x.name === 'No Deal Hotel'; })[0] || {};
  check('a venue that cancelled in its month is listed as cancelled with its on_until (the Mac stops on it)', c0.status === 'cancelled' && !!c0.on_until, c0);
  /* W2: the latest mail IN from them (a hello@ reply has no Instantly thread). */
  check('W2 no mail in: last_inbound_at null, last_inbound_ticket null', 'last_inbound_at' in d1 && d1.last_inbound_at === null && d1.last_inbound_ticket === null && !d1.inbound_unknown, d1);
  var TK = tbl('vp_help_tickets'), TN = tbl('vp_help_ticket_notes');
  TK.push({ id: 'tk-raised', ticket_no: 900, channel: 'email', raised_by: 'Dean', contact_email: P1.row().email, venue_id: P1.v.id, created_at: '2026-11-19T05:00:00.000Z' });
  TK.push({ id: 'tk-linkend', ticket_no: 901, channel: 'web_form', raised_by: null, contact_email: P1.row().email, venue_id: P1.v.id, created_at: '2026-11-19T06:00:00.000Z' });
  TK.push({ id: 'tk-other', ticket_no: 902, channel: 'email', raised_by: null, contact_email: 'someone@else.example', venue_id: null, created_at: '2026-11-19T07:00:00.000Z' });
  r = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  d1 = (r.body.process || []).filter(function (x) { return x.name === 'Deal Hotel'; })[0] || {};
  check('W2 an HQ-raised ticket, a system web-form ticket with no reply and somebody else\'s email: not mail in from them', d1.last_inbound_at === null, d1);
  TK.push({ id: 'tk-mail', ticket_no: 903, channel: 'email', raised_by: null, contact_email: P1.row().email.toUpperCase(), venue_id: null, created_at: '2026-11-19T08:00:00.000Z' });
  r = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  d1 = (r.body.process || []).filter(function (x) { return x.name === 'Deal Hotel'; })[0] || {};
  check('W2 an email that came in from their address (any case, no venue on it): its time and ticket number', d1.last_inbound_at === '2026-11-19T08:00:00.000Z' && d1.last_inbound_ticket === 903, d1);
  TN.push({ id: 'n1', ticket_id: 'tk-linkend', kind: 'email_in', created_at: '2026-11-19T09:30:00.000Z' });
  TN.push({ id: 'n2', ticket_id: 'tk-linkend', kind: 'reply', created_at: '2026-11-19T10:00:00.000Z' });
  r = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  d1 = (r.body.process || []).filter(function (x) { return x.name === 'Deal Hotel'; })[0] || {};
  var c1 = (r.body.process || []).filter(function (x) { return x.name === 'No Deal Hotel'; })[0] || {};
  check('W2 a later reply IN on a ticket of their venue wins (our own reply after it does not count); the other venue stays null', d1.last_inbound_at === '2026-11-19T09:30:00.000Z' && d1.last_inbound_ticket === 901 && c1.last_inbound_at === null, [d1.last_inbound_at, c1.last_inbound_at]);
  TN.push({ id: 'n3', ticket_id: 'tk-raised', kind: 'email_in', created_at: '2026-11-19T11:00:00.000Z' });
  r = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  d1 = (r.body.process || []).filter(function (x) { return x.name === 'Deal Hotel'; })[0] || {};
  check('W2 their reply on an HQ-raised ticket counts (the raised ticket itself did not)', d1.last_inbound_at === '2026-11-19T11:00:00.000Z' && d1.last_inbound_ticket === 900, d1);
  check('W2 only a time and a ticket number: none of their words', JSON.stringify(d1).indexOf('email_in') === -1 && !('last_inbound_text' in d1));
  /* REVIEW 2 S1: their words under ANY key. Every ticket and note gets a subject and a body; the rows must carry exactly the allowed keys
     and the words nowhere; the ticket read never selects the message and the notes read never selects the body. */
  TK.forEach(function (t) { t.subject = 'SECRET-WORDS in the subject'; t.message = 'SECRET-WORDS in the message'; });
  TN.forEach(function (n) { n.body = 'SECRET-WORDS in the note'; n.text = 'SECRET-WORDS in the note'; });
  var URLS = [], _uf = fetch;
  fetch = function (url, o) { URLS.push(String(url)); return _uf(url, o); };
  r = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  fetch = _uf;
  d1 = (r.body.process || []).filter(function (x) { return x.name === 'Deal Hotel'; })[0] || {};
  var ALLOWED = ['venue_id', 'name', 'contact_name', 'email', 'mobile', 'state', 'source', 'status', 'no_contact', 'created_at', 'days_since_setup',
    'first_signin_at', 'free_month_ends_at', 'days_left', 'offer_rate', 'standard_rate', 'cancelled_at', 'on_until', 'paused_at', 'reminders_sent',
    'stop_url', 'last_inbound_at', 'last_inbound_ticket'];   // + account_manager when the 1016 branch read it; + inbound_unknown when unread
  var extra = function (row) { return Object.keys(row).filter(function (kk) { return ALLOWED.indexOf(kk) === -1 && kk !== 'account_manager' && kk !== 'inbound_unknown'; }); };
  check('review 2 S1: every process row has EXACTLY the allowed keys (no other field from a ticket, under any name)',
    (r.body.process || []).length === 2 && (r.body.process || []).every(function (row) { return extra(row).length === 0; }) &&
    ALLOWED.every(function (kk) { return kk in d1; }), (r.body.process || []).map(extra));
  check('review 2 S1: their words (subject, message, note body) appear NOWHERE in the answer', JSON.stringify(r.body).indexOf('SECRET-WORDS') === -1);
  var tkSel = URLS.filter(function (u) { return u.indexOf('/rest/v1/vp_help_tickets?') !== -1; }).map(function (u) { return decodeURIComponent((/[?&]select=([^&]*)/.exec(u) || [])[1] || ''); });
  var tnSel = URLS.filter(function (u) { return u.indexOf('/rest/v1/vp_help_ticket_notes?') !== -1; }).map(function (u) { return decodeURIComponent((/[?&]select=([^&]*)/.exec(u) || [])[1] || ''); });
  check('review 2 S1: the ticket read never selects message (subject only, kept in the Worker for the out-of-office rule); the notes read selects only ticket_id,created_at',
    tkSel.length > 0 && tkSel.every(function (x) { return x && x !== '*' && !/\bmessage\b/.test(x); }) && tnSel.length > 0 && tnSel.every(function (x) { return x === 'ticket_id,created_at'; }), [tkSel, tnSel]);
  /* REVIEW 2 S4: spaces around the stored address; an out-of-office is not a reply. No Deal Hotel (c1) has had nothing yet. */
  var P0E = P0.row().email;
  TK.push({ id: 'tk-jim', ticket_no: 904, channel: 'email', raised_by: null, contact_email: 'jim' + P0E, venue_id: null, created_at: '2026-11-19T12:00:00.000Z' });
  var c1of = async function () { var rr = await call('/autopilot/prospects/quiet', undefined, AP, 'GET'); return (rr.body.process || []).filter(function (x) { return x.name === 'No Deal Hotel'; })[0] || {}; };
  c1 = await c1of();
  check('review 2 S4: jim + their address (a wider match the pre-filter fetches) is not them', c1.last_inbound_at === null, c1);
  TK.push({ id: 'tk-pad', ticket_no: 905, channel: 'email', raised_by: null, contact_email: '  ' + P0E.toUpperCase() + ' ', venue_id: null, created_at: '2026-11-19T12:30:00.000Z' });
  c1 = await c1of();
  check('review 2 S4: their address stored with spaces around it (and in capitals): counted', c1.last_inbound_at === '2026-11-19T12:30:00.000Z' && c1.last_inbound_ticket === 905, c1);
  TK.push({ id: 'tk-ooo', ticket_no: 906, channel: 'email', raised_by: null, contact_email: P0E, venue_id: null, subject: 'Automatic reply: How is venueplay going at No Deal Hotel?', created_at: '2026-11-19T13:00:00.000Z' });
  TK.push({ id: 'tk-ooo2', ticket_no: 907, channel: 'email', raised_by: null, contact_email: P0E, venue_id: null, subject: 'Out of Office: back Monday', created_at: '2026-11-19T13:10:00.000Z' });
  c1 = await c1of();
  check('review 2 S4: an "Automatic reply:" / "Out of Office:" ticket from them is NOT a reply (the earlier real one stands)', c1.last_inbound_at === '2026-11-19T12:30:00.000Z' && c1.last_inbound_ticket === 905, c1);
  TN.push({ id: 'n4', ticket_id: 'tk-ooo', kind: 'email_in', created_at: '2026-11-19T14:00:00.000Z' });
  c1 = await c1of();
  check('review 2 S4: their real reply later on that out-of-office ticket counts', c1.last_inbound_at === '2026-11-19T14:00:00.000Z' && c1.last_inbound_ticket === 906, c1);
  TK.push({ id: 'tk-person', ticket_no: 908, channel: 'email', raised_by: null, contact_email: P0E, venue_id: null, subject: 'Out of office next week, can you pause us?', created_at: '2026-11-19T15:00:00.000Z' });
  c1 = await c1of();
  check('review 2 S4: a person writing "Out of office next week, can you pause us?" (no colon prefix) IS a reply', c1.last_inbound_at === '2026-11-19T15:00:00.000Z' && c1.last_inbound_ticket === 908, c1);
  /* REVIEW 2 S5: the read budget. Fake help desk answers counted straight at fetch. */
  var budget = async function (n, ticketsPerRead) {
    var calls = { t: 0, n: 0 }, _bf = fetch, seq = 0;
    fetch = function (url, o) { var u = String(url);
      if (u.indexOf('/rest/v1/vp_help_tickets?') !== -1) { calls.t++; var out = []; for (var z = 0; z < ticketsPerRead; z++) out.push({ id: 'bt' + (++seq), ticket_no: seq, channel: 'web_form', raised_by: null, contact_email: 'x@y.example', venue_id: null, created_at: '2026-11-19T05:00:00.000Z' });
        return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(out); }, text: function () { return Promise.resolve(JSON.stringify(out)); }, headers: { get: function () { return null; } } }); }
      if (u.indexOf('/rest/v1/vp_help_ticket_notes?') !== -1) { calls.n++; return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve([]); }, text: function () { return Promise.resolve('[]'); }, headers: { get: function () { return null; } } }); }
      return _bf(url, o); };
    var rowsB = []; for (var y = 0; y < n; y++) rowsB.push({ venue_id: U(5000 + y), email: 'b' + y + '@budget.example' });
    var got; try { got = await vpaProcessInbound(ENV, rowsB); } finally { fetch = _bf; }
    return { reads: calls.t + calls.n, t: calls.t, n: calls.n, unknown: got ? rowsB.filter(function (rw) { return got[rw.venue_id] && got[rw.venue_id].unknown; }).length : -1 };
  };
  var b1 = await budget(200, 0), b2 = await budget(500, 1), b3 = await budget(50, 999), b4 = await budget(200, 999), b5 = await budget(500, 999);
  check('review 2 S5: 200 prospects, no tickets: 5 reads, nobody held', b1.reads === 5 && b1.unknown === 0, b1);
  check('review 2 S5: 500 prospects, one ticket a read: 13 ticket + 13 notes reads = 26, nobody held', b2.reads === 26 && b2.unknown === 0, b2);
  check('review 2 S5: worst case (999 tickets on every read: 1 + 10 reads; 1000 now holds, review 3), 50 prospects: 2 x (1 + 10) = 22 reads, nobody held (was 52)', b3.reads === 22 && b3.unknown === 0, b3);
  check('review 2 S5: worst case, 200 prospects: 33 reads (was 130), 120 answered, 80 held (inbound_unknown; which 80 turns over, review 3)', b4.reads === 33 && b4.unknown === 80, b4);
  check('review 2 S5: worst case, 500 prospects: still 33 reads (was 338, never over 40), 380 held', b5.reads === 33 && b5.unknown === 380, b5);
  var _pf = fetch;
  fetch = function (url, o) { var u = String(url);
    if (u.indexOf('/rest/v1/vp_help_tickets?') !== -1) { var out = []; for (var z = 0; z < 999; z++) out.push({ id: 'pt' + z, ticket_no: z, channel: 'web_form', raised_by: null, contact_email: 'x@y.example', venue_id: null, created_at: '2026-11-19T05:00:00.000Z' });
      return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(out); }, text: function () { return Promise.resolve('[]'); }, headers: { get: function () { return null; } } }); }
    if (u.indexOf('/rest/v1/vp_help_ticket_notes?') !== -1) return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve([]); }, text: function () { return Promise.resolve('[]'); }, headers: { get: function () { return null; } } });
    return _pf(url, o); };
  var PB = []; for (var pb = 0; pb < 160; pb++) PB.push({ venue_id: U(7000 + pb), name: 'Budget ' + pb, email: 'p' + pb + '@budget.example', status: 'free_month', source: 'hq', no_contact: false, first_signin_at: '2026-11-02T00:00:00.000Z' });
  var PRB; try { PRB = await vpaProcessRows(ENV, { prospects: PB }, { v: {}, e: {}, m: {} }); } finally { fetch = _pf; }
  var PRBa = PRB.filter(function (x) { return !x.inbound_unknown; }), PRBh = PRB.filter(function (x) { return x.inbound_unknown === true; });
  check('review 2 S5: on the quiet rows, the prospects past the read budget carry inbound_unknown true and NO last_inbound_at key (the Mac holds them); the rest are answered (120 + 40)',
    PRB.length === 160 && PRBa.length === 120 && PRBa.every(function (x) { return x.last_inbound_at === null; }) &&
    PRBh.length === 40 && PRBh.every(function (x) { return !('last_inbound_at' in x); }), [PRBa.length, PRBh.length]);
  /* REVIEW 3 M1: THE HELD TAIL ROTATES, the most urgent are read on every run, rows that cannot need a message never take a need
     row's place. A fake help desk in the worst case (999 tickets on every ticket read: 11 reads a chunk, 3 chunks a run), a fake
     clock passed in (5-minute runs). evaluated = not inbound_unknown. */
  var R3 = async function (rowsR, nowMs, fullFor) {
    var _f3 = fetch, reads = 0;
    fetch = function (url, o) { var u = String(url);
      if (u.indexOf('/rest/v1/vp_help_tickets?') !== -1) { reads++;
        var full = (fullFor || []).some(function (v) { return decodeURIComponent(u).indexOf(v) !== -1; });
        var out = []; for (var z = 0; z < (full ? 1000 : 999); z++) out.push({ id: 'r3t' + z, ticket_no: z, channel: 'web_form', raised_by: null, contact_email: 'x@y.example', venue_id: null, created_at: '2026-11-19T05:00:00.000Z' });
        if (full) out[0] = { id: 'r3real', ticket_no: 77, channel: 'email', raised_by: null, contact_email: null, venue_id: fullFor[0], created_at: '2026-11-19T06:00:00.000Z' };
        return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(out); }, text: function () { return Promise.resolve('[]'); }, headers: { get: function () { return null; } } }); }
      if (u.indexOf('/rest/v1/vp_help_ticket_notes?') !== -1) { reads++; return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve([]); }, text: function () { return Promise.resolve('[]'); }, headers: { get: function () { return null; } } }); }
      return _f3(url, o); };
    var got; try { got = await vpaProcessInbound(ENV, rowsR, nowMs); } finally { fetch = _f3; }
    var ev = {}; rowsR.forEach(function (rw) { if (got && !(got[rw.venue_id] && got[rw.venue_id].unknown)) ev[rw.venue_id] = got[rw.venue_id] || 'no reply'; });
    return { ev: ev, n: Object.keys(ev).length, reads: reads, got: got };
  };
  var T0 = bne(2026, 12, 2, 9, 0), DAYM = 86400000;
  /* 700 need rows newest first (as vp_prospects is read); the LAST 40 (the oldest rows, where the held tail always sat) are the most
     urgent: 1 day left. The rest have 5 to 29 days left. */
  var R7 = []; for (var r7 = 0; r7 < 700; r7++) R7.push({ venue_id: U(20000 + r7), email: 'r' + r7 + '@rot.example', status: 'free_month', no_contact: false,
    first_signin_at: '2026-11-20T00:00:00.000Z', free_month_ends_at: new Date(T0 + (r7 >= 660 ? 1 : 5 + (r7 % 25)) * DAYM).toISOString() });
  var URG = R7.slice(660).map(function (x) { return x.venue_id; });
  var seen = {}, everyUrg = true, heldSets = [], perRun = [], RUNS = 17;   // 700 rows = 18 chunks: chunk 0 + 17 rotating
  for (var run = 0; run < RUNS; run++) {
    var o3 = await R3(R7, T0 + run * 300000);
    perRun.push(o3.n + '/' + o3.reads);
    Object.keys(o3.ev).forEach(function (v) { seen[v] = 1; });
    if (!URG.every(function (v) { return v in o3.ev; })) everyUrg = false;
    heldSets.push(R7.filter(function (x) { return !(x.venue_id in o3.ev); }).map(function (x) { return x.venue_id; }).join(','));
  }
  check('review 3 M1: 700 prospects, worst case, 17 five-minute runs (fake clock): EVERY prospect is evaluated at least once (was: the same 580 held on every run)',
    Object.keys(seen).length === 700, [Object.keys(seen).length, perRun.join(' ')]);
  check('review 3 M1: every run still reads at most 40 (33) and answers 3 chunks: 120 of the 700 (100 on the 2 runs that read the short last chunk of 20)', perRun.every(function (x) { return x === '120/33' || x === '100/33'; }) && perRun.filter(function (x) { return x === '100/33'; }).length === 2, perRun);
  check('review 3 M1: the 40 most urgent (1 day left, the OLDEST rows at the end of the list) are evaluated on EVERY run', everyUrg);
  check('review 3 M1: the held set turns over: every one of the 17 runs holds a different set', heldSets.filter(function (x, i) { return heldSets.indexOf(x) === i; }).length === RUNS);
  var o3a = await R3(R7, T0), o3b = await R3(R7, T0 + 299999), o3c = await R3(R7, T0 + 17 * 300000);
  check('review 3 M1: the rotation follows the 5-minute slot (the same slot = the same rows; 17 slots later = round again)',
    JSON.stringify(Object.keys(o3a.ev).sort()) === JSON.stringify(Object.keys(o3b.ev).sort()) && JSON.stringify(Object.keys(o3a.ev).sort()) === JSON.stringify(Object.keys(o3c.ev).sort()));
  /* Rows that cannot need a message (prospect_process.py block()/owed()): cancelled (even with on_until ahead; half still say free_month
     with a cancelled_at, a cancel inside the month), paused, no contact, the
     month over, no month dates. 200 of them at the FRONT (newest) of the list never take a need row's place. */
  var CN = []; for (var cn = 0; cn < 200; cn++) { var k5 = cn % 5;
    CN.push({ venue_id: U(30000 + cn), email: 'c' + cn + '@cannot.example', status: k5 === 0 && cn % 10 === 0 ? 'cancelled' : 'free_month', no_contact: k5 === 2 ? true : false,
      cancelled_at: k5 === 0 ? '2026-11-30T00:00:00.000Z' : null, on_until: k5 === 0 ? '2026-12-20' : null, paused_at: k5 === 1 ? '2026-11-30T00:00:00.000Z' : null,
      first_signin_at: '2026-11-01T00:00:00.000Z', free_month_ends_at: k5 === 3 ? new Date(T0 - DAYM).toISOString() : (k5 === 4 ? null : new Date(T0 + DAYM).toISOString()) }); }
  var CNids = CN.map(function (x) { return x.venue_id; });
  check('review 3 M1: vpaProcessNeedsMessage: a free_month row with a month end ahead and no_contact false needs one; cancelled, paused, no contact, month over, no dates do not',
    typeof vpaProcessNeedsMessage === 'function' && vpaProcessNeedsMessage(R7[0], T0) && CN.every(function (x) { return !vpaProcessNeedsMessage(x, T0); }));
  var mix = CN.concat(R7.slice(0, 80)), o3m = await R3(mix, T0 + 5 * 300000);
  check('review 3 M1: 200 cannot-need rows ahead of 80 need rows, worst case: the 80 need rows are all read, 40 cannot-need rows get the rest',
    R7.slice(0, 80).every(function (x) { return x.venue_id in o3m.ev; }) && CNids.filter(function (v) { return v in o3m.ev; }).length === 40, o3m.n);
  var o3s = await R3(CN.slice(0, 30).concat(R7.slice(0, 10)), T0);
  check('review 3 M1: within the budget, the cannot-need rows are still read (the Mac\'s reply check uses them)', o3s.n === 40, o3s.n);
  /* REVIEW 3 S: a ticket read that comes back FULL (1000 rows, may be cut short) holds that whole chunk; the other chunks answer. */
  var FX = R7.slice(0, 80), o3f = await R3(FX, T0, [FX[0].venue_id]);
  var fxHeld = FX.filter(function (x) { return o3f.got && o3f.got[x.venue_id] && o3f.got[x.venue_id].unknown; }).length;
  check('review 3 S: a FULL ticket read (1000) holds its whole chunk (40 inbound_unknown, even the prospect whose own ticket is in it); the other chunk is answered (40)',
    fxHeld === 40 && o3f.n === 40 && !(FX[0].venue_id in o3f.ev), [fxHeld, o3f.n]);
  var _f4 = fetch, nr = 0;
  fetch = function (url, o) { var u = String(url);
    if (u.indexOf('/rest/v1/vp_help_tickets?') !== -1) { var out = [{ id: 'f4t', ticket_no: 1, channel: 'web_form', raised_by: null, contact_email: null, venue_id: FX[0].venue_id, created_at: '2026-11-19T05:00:00.000Z' }];
      return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(out); }, text: function () { return Promise.resolve('[]'); }, headers: { get: function () { return null; } } }); }
    if (u.indexOf('/rest/v1/vp_help_ticket_notes?') !== -1) { nr++; var ns = []; for (var z = 0; z < 1000; z++) ns.push({ ticket_id: 'f4t', created_at: '2026-11-19T06:00:00.000Z' });
      return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(ns); }, text: function () { return Promise.resolve('[]'); }, headers: { get: function () { return null; } } }); }
    return _f4(url, o); };
  var g4; try { g4 = await vpaProcessInbound(ENV, FX.slice(0, 40), T0); } finally { fetch = _f4; }
  check('review 3 S: a FULL notes read (1000) holds the chunk too (no answer from a list that may be cut short)',
    !!g4 && nr === 1 && FX.slice(0, 40).every(function (x) { return g4[x.venue_id] && g4[x.venue_id].unknown === true; }), g4 && g4[FX[0].venue_id]);
  var _rf = _d.fetch, _gf = fetch;
  fetch = function (url, o) { if (String(url).indexOf('/rest/v1/vp_help_tickets?') !== -1) return Promise.resolve({ ok: false, status: 500, text: function () { return Promise.resolve('down'); }, json: function () { return Promise.resolve({}); }, headers: { get: function () { return null; } } }); return _gf(url, o); };
  r = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  fetch = _gf;
  d1 = (r.body.process || []).filter(function (x) { return x.name === 'Deal Hotel'; })[0] || {};
  check('W2 the help desk cannot be read: no last_inbound_at key, inbound_unknown true (the Mac holds, never "no reply")', r.status === 200 && d1.inbound_unknown === true && !('last_inbound_at' in d1), d1);
  var PR = function (o) { var b = { venue_id: 'v', name: 'Row Hotel', status: 'free_month', source: 'hq', no_contact: false, first_signin_at: '2026-11-02T00:00:00.000Z' }; for (var k in o) b[k] = o[k]; return vpaProcessRow(b, ''); };
  check('review S2: an account manager that was read is passed through; null stays null (really not set)', PR({ account_manager: 'Kayla Smith' }).account_manager === 'Kayla Smith' &&
    ('account_manager' in PR({ account_manager: null })) && PR({ account_manager: null }).account_manager === null, PR({ account_manager: null }));
  check('review S2: a FAILED account-manager read (no key on the prospect) leaves the key OFF, so the Mac keeps the synced owner', !('account_manager' in PR({})), PR({}));
  check('review S4: a mobile-looking phone is the row mobile (as on the quiet list); a landline is not; a real mobile wins',
    PR({ phone: '0412 345 678' }).mobile === '0412 345 678' && PR({ phone: '07 5228 3667' }).mobile === null && PR({ mobile: '0411 111 111', phone: '0412 345 678' }).mobile === '0411 111 111',
    [PR({ phone: '0412 345 678' }).mobile, PR({ phone: '07 5228 3667' }).mobile]);
  tbl('vp_onboarding_stops').push({ venue_id: P1.v.id, email: null, mobile: null });
  r = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  check('a venue on the onboarding stop list is not on it', !(r.body.process || []).some(function (x) { return x.name === 'Deal Hotel'; }), r.body.process);

  section('4. ON: the day6 / save3 text');
  world(); ENV.VPA_PROSPECT_PROCESS = '1'; ENV.PROSPECT_SMS_ON = 'on'; ENV.MOBILEMESSAGE_USERNAME = 'u'; ENV.MOBILEMESSAGE_PASSWORD = 'p';
  at(bne(2026, 11, 20, 10, 0));    // Friday 10am Brisbane, a Queensland venue: inside the window
  var D = await prospect({ name: 'Deal Hotel' }, SIGNIN, 2.0);
  r = await sms(D.v.id, 'day6', T6);
  check('day6: sent once, to their mobile, from venueplay, with their own opt-out link in place of {stop}', r.status === 200 && TEXTS.length === 1 && TEXTS[0].to === '+61412345678' &&
    TEXTS[0].sender === 'venueplay' && /Opt out: api\.venueplay\.com\.au\/stop\/[0-9a-f]{48}/.test(TEXTS[0].message) && TEXTS[0].message.indexOf('{stop}') === -1, [r, TEXTS[0]]);
  r = await sms(D.v.id, 'day6', T6);
  check('day6 again: refused, NEVER TWICE', r.status === 409 && TEXTS.length === 1, r);
  r = await sms(D.v.id, 'save3', T3('$2.50'));
  check('save3 with $2.50 for a venue whose own deal is $2.00: refused (a price only from their own record)', r.status === 400 && TEXTS.length === 1, r);
  r = await sms(D.v.id, 'save3', T3('$2.00', '$2.90'));
  check('save3 with a standard figure that is not VPA_STANDARD_RATE: refused', r.status === 400 && TEXTS.length === 1, r);
  r = await sms(D.v.id, 'save3', T3('$2.00'));
  check('save3 with THEIR OWN $2.00 and $3.00 after: sent (review-1014 item 5)', r.status === 200 && TEXTS.length === 2 && TEXTS[1].message.indexOf('keep $2.00 a player') !== -1, r);
  check('...and the venue now counts as warned before its pause (reminders_sent 27)', D.row().reminders_sent.indexOf(27) !== -1 && vpaProspectWarned(D.row()) && r.body.warned === true, D.row().reminders_sent);
  var N0 = await prospect({ name: 'No Deal Hotel' }, SIGNIN, 3.0);
  r = await sms(N0.v.id, 'save3', T3('$3.00'));
  check('a venue on NO deal: any price is refused', r.status === 400 && TEXTS.length === 2, r);
  r = await sms(N0.v.id, 'day6', T6.replace('Need any support', 'From $2.00. Need any support'));
  check('a price in a day6 text: refused', r.status === 400, r);
  r = await sms(N0.v.id, 'day6', T6.replace(' Opt out: {stop}', ''));
  check('no opt-out: refused before anything', r.status === 400 && TEXTS.length === 2, r);
  r = await sms(N0.v.id, 'day6', T6.replace(' Call us on 07 5228 3667.', ''));
  check('no help line: refused', r.status === 400, r);
  r = await sms(N0.v.id, 'day6', T6 + ' {link}');
  check('a {link}: refused (signed-in venues sign in by code)', r.status === 400, r);
  r = await sms(N0.v.id, 'day6', T6.replace('Need any support', 'A free Zoom'));
  check('"free" anywhere but Dean\'s "six days into your free trial": refused', r.status === 400, r);
  r = await sms(N0.v.id, 'day9', T6);
  check('an unknown step: refused', r.status === 400, r);
  at(bne(2026, 11, 20, 12, 30));
  r = await sms(N0.v.id, 'day6', T6);
  check('12:30 Brisbane: outside the window, 503 held (the Mac keeps it queued), nothing sent', r.status === 503 && r.body.held === true && TEXTS.length === 2, r);
  at(bne(2026, 11, 21, 10, 0));
  r = await sms(N0.v.id, 'day6', T6);
  check('a Saturday: held, nothing sent', r.status === 503 && TEXTS.length === 2, r);
  at(bne(2026, 11, 20, 10, 0));
  var NS2 = await prospect({ name: 'Not Signed In Hotel' }, null, null);
  r = await sms(NS2.v.id, 'day6', T6);
  check('not signed in: refused (409), nothing sent', r.status === 409 && TEXTS.length === 2, r);
  N0.row().no_contact = true;
  r = await sms(N0.v.id, 'day6', T6);
  check('HQ do not contact: refused', r.status === 409 && TEXTS.length === 2, r);
  N0.row().no_contact = false; N0.row().cancelled_at = new Date(bne(2026, 11, 19, 10, 0)).toISOString();
  r = await sms(N0.v.id, 'day6', T6);
  check('cancelled: refused', r.status === 409 && TEXTS.length === 2, r);
  var Z = await prospect({ name: 'Stopped Hotel' }, SIGNIN, null);
  tbl('vp_onboarding_stops').push({ venue_id: Z.v.id, email: null, mobile: null });
  r = await sms(Z.v.id, 'day6', T6);
  check('on the onboarding stop list: refused', r.status === 409 && TEXTS.length === 2, r);
  r = await call('/autopilot/prospect/process-sms', { venue_id: D.v.id, step: 'day6', text: T6 }, {});
  check('no autopilot key: refused', r.status === 401 || r.status === 403, r);
  var WK = await prospect({ name: 'Wrong Key Hotel' }, SIGNIN, null);
  r = await call('/autopilot/prospect/process-sms', { venue_id: WK.v.id, step: 'day6', text: T6 }, { 'X-Autopilot-Key': KEY + 'x' });
  check('review S5: a WRONG autopilot key on process-sms: 401, nothing sent', r.status === 401 && TEXTS.length === 2, r);
  delete ENV.PROSPECT_SMS_ON;
  var Q = await prospect({ name: 'Quiet Hotel' }, SIGNIN, null);
  r = await sms(Q.v.id, 'day6', T6);
  check('texts switched off at the Worker: 503 sms_off, it stays queued on the Mac', r.status === 503 && r.body.sms_off === true, r);

  section('4b. ON (INBOX 1034 item 8): the hello@ email for a prospect HQ set up by hand (no thread)');
  ENV.PROSPECT_SMS_ON = 'on';
  /* INBOX 1107 (Dean's yes 4 Dec): Dean's new day-6 words (no "Sing out" line; "Just reply here" kept) and the one-line foot. */
  var E6 = "Hi Sam,\n\nSix days into your free trial, we hope you've had a chance to have a look around. Do you need any other support, like a phone call or a Zoom? Just reply here, or call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).\n\nDon't want these emails? {stop}\n\nCheers,\nHarry Finch\nvenueplay\nvenueplay.com.au";
  var HM = await prospect({ name: 'Hand Made Hotel' }, SIGNIN, 2.0);
  var before = sent.length;
  r = await call('/autopilot/prospect/process-email', { venue_id: HM.v.id, step: 'day6', subject: 'How is venueplay going at Hand Made Hotel?', text: E6 }, AP);
  var em = sent[sent.length - 1] || {};
  check('day6 by email: sent once from plain venueplay hello@, replies to hello@, to their email, their own stop link in place of {stop}, signed by the account manager',
    r.status === 200 && sent.length === before + 1 && em.from === 'venueplay <hello@send.venueplay.com.au>' && em.to[0] === HM.row().email &&
    /\/stop\/[0-9a-f]{48}/.test(em.html) && em.html.indexOf('{stop}') === -1 && em.html.indexOf('Harry Finch') !== -1, [r, em.from, em.to]);
  r = await call('/autopilot/prospect/process-email', { venue_id: HM.v.id, step: 'day6', subject: 'How is venueplay going at Hand Made Hotel?', text: E6 }, AP);
  check('twice: refused, never twice', r.status === 409 && sent.length === before + 1, r);
  /* Tue 15 new-12: save3 is Dean's words exactly now (vpaProcessSave3Ok), like day 6, so every save3 below is built from them (S3W): the
     venue's name, an optional deal price and the greeting are the only parts that vary, as in the Mac's hello_words. */
  /* review-tue15-followup-exact-words-4dec S1 / S2: the date is THEIR month end in Brisbane (this suite's own formatter, not the Worker's),
     and the venue's name is the one the Mac sends with the words (b.venue), so each call below passes it. */
  var END_OF = function (iso) { var d = new Date(Date.parse(iso) + 10 * 3600000);
    return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getUTCMonth()]; };
  var SEND = END_OF(new Date(vpaFreeMonthEnd(SIGNIN)).toISOString());   // every SIGNIN prospect's month end, e.g. "Wed 2 December"
  var S3W = function (venue, deal, hi, end) {
    end = end || SEND;
    return (hi || 'Hi Sam,') + '\n\nJust a heads up: your first month of venueplay at ' + venue + ' ends on ' + end + '.\n\n'
      + "To keep your games running, sign in at venueplay.com.au/app (we text you a code) and add your card in Account. If you'd rather not carry on, there's nothing to do: with no card on it, your account simply pauses.\n\n"
      + (deal ? 'You started your first month in time for ' + deal + ' a player. If there is no card on your account by ' + end + ', you lose that discount and it is $3.00 a player after that.\n\n' : '')
      + "Sing out if you need a hand: call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).\n\nDon't want these emails? {stop}\n\nCheers,\nHarry Finch\nvenueplay\nvenueplay.com.au";
  };
  var E3 = S3W('Hand Made Hotel', '$2.00');
  r = await call('/autopilot/prospect/process-email', { venue_id: HM.v.id, step: 'save3', subject: 'Your first month at Hand Made Hotel ends Wed 9 December', text: E3.replace('$2.00', '$2.50'), venue: 'Hand Made Hotel' }, AP);
  check('save3 email with a price that is not their own deal: refused', r.status === 400, r);
  r = await call('/autopilot/prospect/process-email', { venue_id: HM.v.id, step: 'save3', subject: 'Your first month at Hand Made Hotel ends Wed 9 December', text: E3, venue: 'Hand Made Hotel' }, AP);
  check('save3 email with THEIR OWN $2.00: sent, and the venue counts as warned', r.status === 200 && HM.row().reminders_sent.indexOf(27) !== -1, [r, HM.row().reminders_sent]);
  r = await call('/autopilot/prospect/process-email', { venue_id: HM.v.id, step: 'day6', subject: 'x', text: E6.replace(' {stop}', '') }, AP);
  check('no {stop}: refused', r.status === 400, r);
  var HW = await prospect({ name: 'Window Hotel' }, SIGNIN, null), EW = { venue_id: HW.v.id, step: 'day6', subject: 'How is venueplay going at Window Hotel?', text: E6 };
  before = sent.length;
  r = await call('/autopilot/prospect/process-email', EW, { 'X-Autopilot-Key': KEY + 'x' });
  check('review S5: a WRONG autopilot key on process-email: 401, nothing sent', r.status === 401 && sent.length === before, r);
  r = await call('/autopilot/prospect/process-email', EW, {});
  check('review S5: no autopilot key on process-email: 401, nothing sent', r.status === 401 && sent.length === before, r);
  at(bne(2026, 11, 20, 12, 30));
  r = await call('/autopilot/prospect/process-email', EW, AP);
  check('review S5: process-email at 12:30 Brisbane: outside the window, 503 held, nothing sent', r.status === 503 && r.body.held === true && sent.length === before, r);
  at(bne(2026, 11, 21, 10, 0));
  r = await call('/autopilot/prospect/process-email', EW, AP);
  check('review S5: process-email on a Saturday: held, nothing sent', r.status === 503 && r.body.held === true && sent.length === before, r);
  at(bne(2026, 11, 20, 10, 0));
  r = await call('/autopilot/prospect/process-email', EW, AP);
  check('...and the same email inside the window: sent (the hold was only the window)', r.status === 200 && sent.length === before + 1, r);

  section('4b2. ON (D1, INBOX 1039(3)): the hello@ process emails may be SIGNED Dean as the account manager, never sent AS Dean');
  var DSIG = '\n\nCheers,\nDean Tindale\nvenueplay\nvenueplay.com.au';
  var E6D = E6.replace(/\n\nCheers,\nHarry Finch\nvenueplay\nvenueplay\.com\.au$/, DSIG);
  var E3D = S3W('Signer Two Hotel', '$2.00').replace(/\n\nCheers,\nHarry Finch\nvenueplay\nvenueplay\.com\.au$/, DSIG);
  var DP = function (o, step, text, extra) { var b = { venue_id: o.v.id, step: step, subject: step === 'day6' ? 'How is venueplay going at ' + o.v.name + '?' : 'Your first month at ' + o.v.name + ' ends Wed 9 December', text: text };
    for (var k in (extra || {})) b[k] = extra[k]; return call('/autopilot/prospect/process-email', b, AP); };
  var PD = await prospect({ name: 'Signer One Hotel' }, SIGNIN, null);
  before = sent.length;
  r = await DP(PD, 'day6', E6D, { signer: 'dean' });
  em = sent[sent.length - 1] || {};
  check('D1 process-email ACCEPTED: day6 signed "Dean Tindale" with signer dean: sent once, From plain venueplay hello@, replies to hello@, his name only in the sign-off',
    r.status === 200 && sent.length === before + 1 && em.from === 'venueplay <hello@send.venueplay.com.au>' && !/dean/i.test(em.from) &&
    JSON.stringify(em.reply_to || em.replyTo || '').indexOf('hello@venueplay.com.au') !== -1 && /Dean Tindale/.test(em.html) && !/04[0-9]{2} ?[0-9]{3} ?[0-9]{3}|\+614/.test(em.html + (em.text || '')), [r, em.from, em.reply_to]);
  var PD3 = await prospect({ name: 'Signer Two Hotel' }, SIGNIN, 2.0);
  before = sent.length;
  r = await DP(PD3, 'save3', E3D, { signer: 'dean', venue: 'Signer Two Hotel' });
  check('D1 process-email ACCEPTED: save3 signed "Dean Tindale" with signer dean: sent', r.status === 200 && sent.length === before + 1 && /Dean Tindale/.test((sent[sent.length - 1] || {}).html), r);
  var PDn = await prospect({ name: 'Signer Three Hotel' }, SIGNIN, null);
  var refusedDean = [
    ['no signer', function () { return DP(PDn, 'day6', E6D) }],
    ['signer "Dean" (not exactly dean)', function () { return DP(PDn, 'day6', E6D, { signer: 'Dean' }) }],
    ['signer true', function () { return DP(PDn, 'day6', E6D, { signer: true }) }],
    ['Dean in the words as well', function () { return DP(PDn, 'day6', E6D.replace('Hi Sam,', 'Hi Sam, Dean here.'), { signer: 'dean' }) }],
    ['Dean in the subject', function () { return DP(PDn, 'day6', E6D, { signer: 'dean', subject: 'Dean here: how is venueplay going?' }) }],
    ['his sign-off not at the end', function () { return DP(PDn, 'day6', E6D + '\n\nPS more', { signer: 'dean' }) }],
    ['a sign-off of another shape ("Dean Tindale" then the site, no venueplay line)', function () { return DP(PDn, 'day6', E6D.replace('Dean Tindale\nvenueplay\n', 'Dean Tindale\n'), { signer: 'dean' }) }],
    ['a surname that is not his ("Dean Smith")', function () { return DP(PDn, 'day6', E6D.replace('Dean Tindale', 'Dean Smith'), { signer: 'dean' }) }],
    ['Dean in the words with Harry signing (no signer)', function () { return DP(PDn, 'day6', E6.replace('Hi Sam,', 'Hi Sam, Dean says hi.')) }]
  ];
  before = sent.length;
  for (var di = 0; di < refusedDean.length; di++) {
    var rr = await refusedDean[di][1]();
    check('D1 process-email REFUSED (400, nothing sent): ' + refusedDean[di][0], rr.status === 400 && /Dean/.test(rr.body.error || '') && sent.length === before, rr);
  }
  r = await DP(PDn, 'day6', E6, { signer: 'dean' });
  check('D1 process-email: signer dean on words that do not name Dean (Harry signs): sent as before', r.status === 200 && sent.length === before + 1 && /Harry Finch/.test((sent[sent.length - 1] || {}).html), r);
  check('D1 vpaDeanSigns: HQ chose someone else (Harry) as the account manager: refused',
    vpaDeanSigns(E6D, 's', 'dean', 'day6', ['day6', 'save3'], { account_manager: { team_id: 'x1', first_name: 'Harry' } }) === false);
  check('D1 vpaDeanSigns: HQ chose Dean: accepted; not set (null), left the team, or not read (no key): accepted (the Mac\'s default, the person emailing them)',
    vpaDeanSigns(E6D, 's', 'dean', 'day6', ['day6', 'save3'], { account_manager: { team_id: 'x2', first_name: 'Dean' } }) === true &&
    vpaDeanSigns(E6D, 's', 'dean', 'day6', ['day6', 'save3'], { account_manager: null }) === true &&
    vpaDeanSigns(E6D, 's', 'dean', 'day6', ['day6', 'save3'], { account_manager: { team_id: null, left_team: true } }) === true &&
    vpaDeanSigns(E6D, 's', 'dean', 'day6', ['day6', 'save3'], {}) === true);
  check('D1 vpaDeanSigns: the exact step lists: process-email day6 + save3 only, nudge day3 only',
    vpaDeanSigns(E6D, 's', 'dean', 'save3', ['day6', 'save3'], {}) === true && vpaDeanSigns(E6D, 's', 'dean', 'day3', ['day6', 'save3'], {}) === false &&
    vpaDeanSigns(E6D, 's', 'dean', 'day3', ['day3'], {}) === true && vpaDeanSigns(E6D, 's', 'dean', 'day27', ['day3'], {}) === false &&
    vpaDeanSigns(E6D, 's', 'dean', 'day6', ['day3'], {}) === false && vpaDeanSigns(E6D.replace('Dean Tindale', 'Dean'), 's', 'dean', 'day3', ['day3'], {}) === true);

  section('4b3. (D1) the day-3 hello@ email through the nudge route: Dean signs ONLY for the process day3 with signer dean');
  var D3W = "Hi Sam,\n\nWe noticed you haven't signed in yet, so we thought we'd send you the link again.\n\nSing out if you need a hand: call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).\n\nDon't want these emails? {stop}" + DSIG;
  var NG = function (o, extra) { var b = { venue_id: o.v.id, step: 'day3', subject: 'Your venueplay sign-in link', text: D3W };
    for (var k in (extra || {})) b[k] = extra[k]; return call('/autopilot/prospect/nudge', b, AP); };
  var Q1 = await prospect({ name: 'Signer Four Hotel' }, null, null);
  before = sent.length;
  r = await NG(Q1, { signer: 'dean' });
  em = sent[sent.length - 1] || {};
  check('D1 nudge ACCEPTED: day3 with signer dean and his sign-off: sent once with the sign-in button, From hello@ (never Dean), signed "Dean Tindale"',
    r.status === 200 && sent.length === before + 1 && /hello@send\.venueplay\.com\.au>$/.test(em.from || '') && !/dean/i.test(em.from || '') &&
    /Dean Tindale/.test(em.html || '') && /Open your venueplay/.test(em.html || ''), [r, em.from]);
  var Q2 = await prospect({ name: 'Signer Five Hotel' }, null, null);
  var refusedNudge = [
    ['no signer (the old day-3 / day-27 nudges never send one)', function () { return NG(Q2) }],
    ['signer dean on step day27', function () { return NG(Q2, { signer: 'dean', step: 'day27' }) }],
    ['signer dean with no step', function () { return NG(Q2, { signer: 'dean', step: undefined }) }],
    ['signer dean on step day6 (not a nudge step)', function () { return NG(Q2, { signer: 'dean', step: 'day6' }) }],
    ['signer "DEAN"', function () { return NG(Q2, { signer: 'DEAN' }) }],
    ['Dean in the words as well', function () { return NG(Q2, { signer: 'dean', text: D3W.replace('Hi Sam,', 'Hi Sam, Dean here.') }) }],
    ['Dean in the subject', function () { return NG(Q2, { signer: 'dean', subject: 'Dean: your venueplay sign-in link' }) }],
    ['his sign-off not at the end', function () { return NG(Q2, { signer: 'dean', text: D3W + '\n\nPS' }) }]
  ];
  before = sent.length;
  for (var ni = 0; ni < refusedNudge.length; ni++) {
    var nr = await refusedNudge[ni][1]();
    check('D1 nudge REFUSED (400 "must not name Dean", nothing sent): ' + refusedNudge[ni][0], nr.status === 400 && /must not name Dean/.test(nr.body.error || '') && sent.length === before, nr);
  }
  var Q3 = await prospect({ name: 'Old Nudge Hotel' }, null, null);
  r = await NG(Q3, { text: D3W.replace(DSIG, '\n\nCheers,\nDean') });
  em = sent[sent.length - 1] || {};
  check('D1 nudge unchanged: the old "Cheers,\\nDean" line with no signer is still replaced by the Worker (no Dean in the email)',
    r.status === 200 && sent.length === before + 1 && !/\bDean\b/.test((em.html || '') + (em.text || '') + (em.from || '')), [r, em.from]);

  section('4b4. (review D1, 2 Dec) only the STAFF VOICE is tested for Dean: a venue or prospect called Dean is not Dean speaking');
  var PLAINF = 'venueplay <hello@send.venueplay.com.au>';
  var DST = await prospect({ name: 'Dean Street Tavern' }, SIGNIN, null);
  var E6V = E6.replace('Do you need any other support', 'How is Dean Street Tavern going? Do you need any other support');
  var staffOk = [
    /* 4 Dec (INBOX 1107): day6 is now Dean's words EXACTLY (vpaProcessDay6Ok), so words with the venue's name added ride on save3 here.
       Tue 15 new-12: save3 is exact too, so the venue's name rides in save3's own "your first month of venueplay at <venue> ends" (S3W). */
    ['save3 Harry-signed, "Dean Street Tavern" in the subject and the words, no signer', function () { return DP(DST, 'save3', S3W('Dean Street Tavern'), { venue: 'Dean Street Tavern' }) }],
    ['save3 Dean-signed (signer dean), "Dean Street Tavern" in the subject and the words', function () { return DP(DST, 'save3', S3W('Dean Street Tavern').replace(/\n\nCheers,\nHarry Finch\nvenueplay\nvenueplay\.com\.au$/, DSIG), { signer: 'dean', venue: 'Dean Street Tavern' }) }],
    ['save3 Harry-signed, the short name the Mac sent ("Dean Street", every word in HQ\'s name) in the words', function () { return DP(DST, 'save3', S3W('Dean Street'), { venue: 'Dean Street', subject: 'How is venueplay going at Dean Street?' }) }]
  ];
  for (var si = 0; si < staffOk.length; si++) {
    DB.vp_admin_audit = DB.vp_admin_audit.filter(function (a) { return !(a.action === 'prospect_process_email_claimed' || a.action === 'prospect_process_email_sent') || a.target.indexOf(DST.v.id) === -1; });
    before = sent.length;
    var sr = await staffOk[si][1]();
    check('review D1 process-email ACCEPTED (200, sent once, From plain hello@): ' + staffOk[si][0], sr.status === 200 && sent.length === before + 1 && (sent[sent.length - 1] || {}).from === PLAINF, sr);
  }
  var DSH = await prospect({ name: 'DEAN ST HOTEL' }, SIGNIN, null);
  before = sent.length;
  r = await DP(DSH, 'save3', S3W('DEAN ST HOTEL'), { venue: 'DEAN ST HOTEL' });   // Tue 15 new-12: the exact save3 words, the venue's name in them
  check('review D1 process-email ACCEPTED: save3 for "DEAN ST HOTEL" (caps, in the subject and the words), Harry signs', r.status === 200 && sent.length === before + 1, r);
  var DFN = await prospect({ name: 'First Name Hotel', first_name: 'dean' }, SIGNIN, null);
  before = sent.length;
  r = await DP(DFN, 'day6', E6.replace('Hi Sam,', 'Hi dean,'));
  check('review D1 process-email ACCEPTED: a first name typed "dean" ("Hi dean,"), Harry signs', r.status === 200 && sent.length === before + 1, r);
  var DFN2 = await prospect({ name: 'First Name Two Hotel', first_name: 'Dean' }, SIGNIN, null);
  before = sent.length;
  r = await DP(DFN2, 'day6', E6D.replace('Hi Sam,', 'Hi Dean,'), { signer: 'dean' });
  check('review D1 process-email ACCEPTED: "Hi Dean," (a prospect called Dean) signed by Dean (signer dean)', r.status === 200 && sent.length === before + 1, r);
  var DST2 = await prospect({ name: 'Dean Street Tavern', postcode: '4001' }, SIGNIN, null);
  var staffNo = [
    ['"Dean said" in the words at Dean Street Tavern (Harry signs)', function () { return DP(DST2, 'day6', E6V.replace('Do you need', 'Dean said to check in. Do you need')) }],
    ['"Dean said" in the words at Dean Street Tavern (Dean signs, signer dean)', function () { return DP(DST2, 'day6', E6V.replace('Do you need', 'Dean said to check in. Do you need').replace(/\n\nCheers,\nHarry Finch\nvenueplay\nvenueplay\.com\.au$/, DSIG), { signer: 'dean' }) }],
    ['"dean will call you" (lower case) in the words', function () { return DP(DST2, 'day6', E6V.replace('Do you need', 'dean will call you. Do you need')) }],
    ['a sign-off "Dean Smith" at Dean Street Tavern, signer dean', function () { return DP(DST2, 'day6', E6V.replace('Harry Finch', 'Dean Smith'), { signer: 'dean' }) }],
    ['his sign-off at Dean Street Tavern with NO signer', function () { return DP(DST2, 'day6', E6V.replace('Harry Finch', 'Dean Tindale')) }],
    ['his sign-off at Dean Street Tavern with signer "harry"', function () { return DP(DST2, 'day6', E6V.replace('Harry Finch', 'Dean Tindale'), { signer: 'harry' }) }],
    ['a sign-off "DEAN TINDALE" (not his exact sign-off), signer dean', function () { return DP(DST2, 'day6', E6.replace('Harry Finch', 'DEAN TINDALE'), { signer: 'dean' }) }],
    ['a sent venue name that is not HQ\'s ("Dean Says") does not hide "Dean says"', function () { return DP(DST2, 'day6', E6.replace('Do you need', 'Dean says hello. Do you need'), { venue: 'Dean Says' }) }],
    ['a sent venue name of only "Dean" is never removed', function () { return DP(DST2, 'day6', E6.replace('Do you need', 'Dean says hello. Do you need'), { venue: 'Dean' }) }],
    ['"Hi Sam, Dean here." (the greeting is only "Hi <first>,")', function () { return DP(DST2, 'day6', E6.replace('Hi Sam,', 'Hi Sam, Dean here.')) }],
    ['Dean in the subject beyond the venue name', function () { return DP(DST2, 'day6', E6V, { subject: 'Dean here: how is Dean Street Tavern going?' }) }]
  ];
  before = sent.length;
  for (var ti = 0; ti < staffNo.length; ti++) {
    var tr = await staffNo[ti][1]();
    check('review D1 process-email REFUSED (400, nothing sent): ' + staffNo[ti][0], tr.status === 400 && /Dean/.test(tr.body.error || '') && sent.length === before, tr);
  }
  var DOnly = await prospect({ name: 'Dean' }, SIGNIN, null);
  r = await DP(DOnly, 'save3', E6.replace('Do you need', 'Dean says hello. Do you need'));   // 4 Dec: save3 (the day-6 exact-words rule would refuse it anyway)
  check('review D1 process-email REFUSED: a venue named only "Dean" never hides "Dean says"', r.status === 400 && /must not name Dean/.test(r.body.error || '') && sent.length === before, r);
  check('review D1 vpaDeanInStaffVoice: case-blind on whole words only ("Deans Hotel", "Deane" are not Dean; "DEAN" is)',
    vpaDeanInStaffVoice('Hi Sam,\n\nAt Deans Hotel and Deane', 's', {}, '') === false && vpaDeanInStaffVoice('Hi Sam,\n\nDEAN here', 's', {}, '') === true);

  section('4b5. (review D1) the nudge route: the same staff-voice rule; a Dean-signed day-3 email comes From plain venueplay (S3)');
  var NH = await prospect({ name: 'From Harry Hotel', sender_name: 'Harry Finch', sender_email: 'harry@venueplaylive.com.au' }, null, null);
  before = sent.length;
  r = await NG(NH, { signer: 'dean' });
  em = sent[sent.length - 1] || {};
  check('S3 nudge day3 signed Dean (signer dean) for a prospect Harry set up: From exactly "venueplay <hello@send.venueplay.com.au>" (never "Harry at venueplay", never Dean), replies to hello@',
    r.status === 200 && sent.length === before + 1 && em.from === PLAINF && /Dean Tindale/.test(em.html || '') &&
    JSON.stringify(em.reply_to || em.replyTo || '').indexOf('hello@venueplay.com.au') !== -1, [r, em.from, em.reply_to]);
  var NH2 = await prospect({ name: 'From Harry Two Hotel', sender_name: 'Harry Finch', sender_email: 'harry@venueplaylive.com.au' }, null, null);
  before = sent.length;
  r = await NG(NH2, { text: D3W.replace(DSIG, '\n\nCheers,\nHarry Finch\nvenueplay\nvenueplay.com.au') });
  em = sent[sent.length - 1] || {};
  check('S3 unchanged: day3 signed Harry (no signer) for a prospect Harry set up: From "Harry at venueplay <hello@send.venueplay.com.au>"',
    r.status === 200 && sent.length === before + 1 && em.from === 'Harry at venueplay <hello@send.venueplay.com.au>', [r, em.from]);
  var NH3 = await prospect({ name: 'From Harry Three Hotel', sender_name: 'Harry Finch', sender_email: 'harry@venueplaylive.com.au' }, null, null);
  before = sent.length;
  r = await NG(NH3, { step: 'day27', text: D3W.replace(DSIG, '\n\nCheers,\nHarry') });
  em = sent[sent.length - 1] || {};
  check('S3 unchanged: an old nudge (day27, no signer) for a prospect Harry set up: From "Harry at venueplay"',
    r.status === 200 && sent.length === before + 1 && em.from === 'Harry at venueplay <hello@send.venueplay.com.au>', [r, em.from]);
  var ND = await prospect({ name: 'Dean Street Tavern', postcode: '4002' }, null, null);
  before = sent.length;
  r = await NG(ND, { signer: 'dean', subject: 'Your venueplay at Dean Street Tavern' });
  check('review D1 nudge ACCEPTED: day3 at "Dean Street Tavern" (the subject), signed Dean', r.status === 200 && sent.length === before + 1 && (sent[sent.length - 1] || {}).from === PLAINF, r);
  var NDn = await prospect({ name: 'Nudge Dean Name Hotel', first_name: 'Dean' }, null, null);
  before = sent.length;
  r = await NG(NDn, { text: D3W.replace('Hi Sam,', 'Hi Dean,').replace(DSIG, '\n\nCheers,\nHarry Finch\nvenueplay\nvenueplay.com.au') });
  check('review D1 nudge ACCEPTED: "Hi Dean," (a prospect called Dean), Harry signs', r.status === 200 && sent.length === before + 1, r);
  var NDx = await prospect({ name: 'Dean Street Tavern', postcode: '4003' }, null, null);
  before = sent.length;
  var nx1 = await NG(NDx, { signer: 'dean', text: D3W.replace('We noticed', 'Dean said we noticed') });
  var nx2 = await NG(NDx, { text: D3W.replace('We noticed', 'Dean said we noticed').replace(DSIG, '\n\nCheers,\nHarry Finch\nvenueplay\nvenueplay.com.au') });
  var nx3 = await NG(NDx, { signer: 'dean', text: D3W.replace('Dean Tindale', 'Dean Smith') });
  check('review D1 nudge REFUSED (400, nothing sent): "Dean said" signed Dean; "Dean said" signed Harry; a "Dean Smith" sign-off',
    nx1.status === 400 && nx2.status === 400 && nx3.status === 400 && sent.length === before, [nx1, nx2, nx3]);

  section('4b6. (review D1 2) the greeting is stripped ONLY when it is the prospect\'s own name; a venue name never spans a line');
  var GN = 0;
  var GP = async function (venue, contact, text, extra) {
    var o = await prospect({ name: venue + ' ' + (++GN), first_name: contact }, SIGNIN, null);
    o.v.name = venue; (DB.vp_prospects.filter(function (x) { return x.venue_id === o.v.id; })[0] || {}).name = venue;
    var b = { venue_id: o.v.id, step: 'save3', subject: 'How is venueplay going?', text: text, venue: venue };   // the name the Mac sends (new-12)   // 4 Dec: save3 (day6 is Dean's words exactly now)
    for (var k in (extra || {})) b[k] = extra[k];
    return call('/autopilot/prospect/process-email', b, AP);
  };
  var HS = '\n\nCall us on 07 5228 3667.\n\nDon\'t want these emails? {stop}\n\nCheers,\nHarry Finch\nvenueplay\nvenueplay.com.au';
  var greetOk = [
    /* Tue 15 new-12: the ACCEPTED ones are the exact save3 words (S3W), since save3 is Dean's words exactly; the refused ones below are
       refused by the Dean rule first, as before. */
    ['"Hi Dean Smith," (contact Dean Smith)', 'Kings Arms', 'Dean Smith', S3W('Kings Arms', null, 'Hi Dean Smith,')],
    ['"Hi Dean," (contact Dean Smith: the first word)', 'Kings Arms', 'Dean Smith', S3W('Kings Arms', null, 'Hi Dean,')],
    ['"Hi DEAN," (contact Dean, any case)', 'Kings Arms', 'Dean', S3W('Kings Arms', null, 'Hi DEAN,')],
    /* '"Hi Dean,," (a stray second comma)' moved to 4f (4 Dec): the shape rule now refuses a greeting that is not "Hi <name>," */
    ['venue "Hotel Dean" on one line', 'Hotel Dean', 'Sam', S3W('Hotel Dean')]
  ];
  for (var gi = 0; gi < greetOk.length; gi++) {
    before = sent.length;
    var ga = await GP(greetOk[gi][1], greetOk[gi][2], greetOk[gi][3]);
    check('review D1 2 process-email ACCEPTED: ' + greetOk[gi][0], ga.status === 200 && sent.length === before + 1, ga);
  }
  var greetNo = [
    ['"Hi Dean here," (contact Dean: "Dean here" is not the name)', 'Kings Arms', 'Dean', 'Hi Dean here, just checking in on Kings Arms.' + HS],
    ['"Hi it\'s Dean,"', 'Kings Arms', 'Sam', "Hi it's Dean, just checking in." + HS],
    ['"Hi Dean from venueplay," (contact Dean Smith)', 'Kings Arms', 'Dean Smith', 'Hi Dean from venueplay, just checking in.' + HS],
    ['"Hi Dean," to a prospect who is NOT called Dean (contact Sam)', 'Kings Arms', 'Sam', 'Hi Dean,\n\nHow is it going?' + HS],
    ['"Hi,\\nDean will call"', 'Kings Arms', 'Dean', 'Hi,\nDean will call you.' + HS],
    ['venue "Hotel Dean" across a newline ("the Hotel\\nDean will call")', 'Hotel Dean', 'Sam', 'Hi Sam,\n\nSee you at the Hotel\nDean will call.' + HS],
    ['b.venue "Tavern, Dean" (not a phrase in "Dean Street Tavern")', 'Dean Street Tavern', 'Sam', 'Hi Sam,\n\nSee you at the Tavern, Dean will call.' + HS, { venue: 'Tavern, Dean' }],
    ['a Cyrillic look-alike "Dеan will call you"', 'Kings Arms', 'Sam', 'Hi Sam,\n\nDеan will call you.' + HS],
    ['a fullwidth "Ｄean will call you"', 'Kings Arms', 'Sam', 'Hi Sam,\n\nＤean will call you.' + HS]
  ];
  before = sent.length;
  for (var gj = 0; gj < greetNo.length; gj++) {
    var gr = await GP(greetNo[gj][1], greetNo[gj][2], greetNo[gj][3], greetNo[gj][4]);
    check('review D1 2 process-email REFUSED (400, nothing sent): ' + greetNo[gj][0], gr.status === 400 && /Dean/.test(gr.body.error || '') && sent.length === before, gr);
  }
  var OQ = await prospect({ name: 'Old Nudge Greeting Hotel', first_name: 'Dean' }, null, null);
  var on1 = await NG(OQ, { step: 'day27', text: D3W.replace('Hi Sam,', 'Hi Dean here,').replace(DSIG, '\n\nCheers,\nHarry') });
  var on2 = await NG(OQ, { step: 'day27', text: D3W.replace('Hi Sam,', "Hi it's Dean,").replace(DSIG, '\n\nCheers,\nHarry') });
  var on3 = await NG(OQ, { step: 'day27', text: D3W.replace('Hi Sam,', 'Hi Dean from venueplay,').replace(DSIG, '\n\nCheers,\nHarry') });
  check('review D1 2 the OLD nudge route (day27, no signer) refuses "Hi Dean here,", "Hi it\'s Dean,", "Hi Dean from venueplay," (as 1856d51ad did)',
    on1.status === 400 && on2.status === 400 && on3.status === 400, [on1, on2, on3]);

  section('4b7. (Tue 15, review-process-merged-6-4dec S1) a FULL-WIDTH name is judged exactly like the plain one: the Worker folds full-width letters and digits as the Mac\'s wide_fold does');
  /* WF: the plain letters and digits of a string, made full-width (U+FF21-FF3A, U+FF41-FF5A, U+FF10-FF19), as HQ could hold them. */
  var WF = function (x) { return String(x).replace(/[A-Za-z0-9]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) + 0xFEE0); }); };
  check('4b7 the fixture really is full-width (WF("Dean 1") is not "Dean 1" and folds back by the Worker\'s own vpaDeanWide)',
    WF('Dean 1') !== 'Dean 1' && WF('Dean 1') === 'Ｄｅａｎ １' && vpaDeanWide(WF('Dean 1')) === 'Dean 1' && vpaDeanWide('Dé ＿ ～') === 'Dé ＿ ～');
  var DSUBJ = function (v) { return 'Your first month at ' + v + ' ends ' + SEND; };
  /* Each case: [what, expected status, plain call, full-width call]. Every call is a NEW prospect (once ever per step), save3, Dean's exact words. */
  var wideCases = [
    ['HQ venue "Dean Street Hotel", the Mac sends the plain words (the first merged-6: folded text)', 200,
      function () { return GP('Dean Street Hotel', 'Sam', S3W('Dean Street Hotel'), { subject: DSUBJ('Dean Street Hotel') }); },
      function () { return GP(WF('Dean') + ' Street Hotel', 'Sam', S3W('Dean Street Hotel'), { venue: 'Dean Street Hotel', subject: DSUBJ('Dean Street Hotel') }); }],
    ['HQ venue "Dean Street Hotel", the Mac sends HQ\'s own string (merged-5: the words as typed)', 200,
      function () { return GP('Dean Street Hotel', 'Sam', S3W('Dean Street Hotel'), { subject: DSUBJ('Dean Street Hotel') }); },
      function () { return GP(WF('Dean') + ' Street Hotel', 'Sam', S3W(WF('Dean') + ' Street Hotel'), { subject: DSUBJ(WF('Dean') + ' Street Hotel') }); }],
    ['HQ venue "The Dean Street Hotel", the Mac sends its short name "Dean Street Hotel" (full-width in both)', 200,
      function () { return GP('The Dean Street Hotel', 'Sam', S3W('Dean Street Hotel'), { venue: 'Dean Street Hotel' }); },
      function () { return GP(WF('The Dean') + ' Street Hotel', 'Sam', S3W(WF('Dean') + ' Street Hotel'), { venue: WF('Dean') + ' Street Hotel' }); }],
    ['HQ venue "The Dean Street Hotel" (full-width in HQ only), the Mac sends the plain short name "Dean Street Hotel"', 200,
      function () { return GP('The Dean Street Hotel', 'Sam', S3W('Dean Street Hotel'), { venue: 'Dean Street Hotel' }); },
      function () { return GP(WF('The Dean') + ' Street Hotel', 'Sam', S3W('Dean Street Hotel'), { venue: 'Dean Street Hotel' }); }],
    ['HQ venue plain, a full-width venue name in the SUBJECT only', 200,
      function () { return GP('Dean Street Hotel', 'Sam', S3W('Dean Street Hotel'), { subject: DSUBJ('Dean Street Hotel') }); },
      function () { return GP('Dean Street Hotel', 'Sam', S3W('Dean Street Hotel'), { subject: DSUBJ(WF('Dean') + ' Street Hotel') }); }],
    ['HQ contact "Dean Smith", greeted "Hi Dean," (plain words)', 200,
      function () { return GP('Kings Arms', 'Dean Smith', S3W('Kings Arms', null, 'Hi Dean,')); },
      function () { return GP('Kings Arms', WF('Dean') + ' Smith', S3W('Kings Arms', null, 'Hi Dean,')); }],
    ['HQ contact "Dean Smith", greeted with HQ\'s own string "Hi Dean Smith,"', 200,
      function () { return GP('Kings Arms', 'Dean Smith', S3W('Kings Arms', null, 'Hi Dean Smith,')); },
      function () { return GP('Kings Arms', WF('Dean Smith'), S3W('Kings Arms', null, 'Hi ' + WF('Dean Smith') + ',')); }],
    ['a venue named ONLY "Dean" never hides "Dean says"', 400,
      function () { return GP('Dean', 'Sam', S3W('Dean').replace('Just a heads up', 'Dean says hello. Just a heads up')); },
      function () { return GP(WF('Dean'), 'Sam', S3W(WF('Dean')).replace('Just a heads up', 'Dean says hello. Just a heads up')); }],
    ['HQ contact "Dean", but the greeting is "Hi Dean here,"', 400,
      function () { return GP('Kings Arms', 'Dean', 'Hi Dean here, just checking in on Kings Arms.' + HS); },
      function () { return GP('Kings Arms', WF('Dean'), 'Hi ' + WF('Dean') + ' here, just checking in on Kings Arms.' + HS); }],
    ['staff voice "Dean will call you" at a full-width non-Dean venue "Bell Hotel 2"', 400,
      function () { return GP('Bell Hotel 2', 'Sam', S3W('Bell Hotel 2').replace('Just a heads up', 'Dean will call you. Just a heads up')); },
      function () { return GP(WF('Bell Hotel 2'), 'Sam', S3W(WF('Bell Hotel 2')).replace('Just a heads up', 'Dean will call you. Just a heads up')); }],
    ['a full-width NON-Dean venue and contact ("Bell Hotel 2", "Kayla Smith")', 200,
      function () { return GP('Bell Hotel 2', 'Kayla Smith', S3W('Bell Hotel 2', null, 'Hi Kayla,')); },
      function () { return GP(WF('Bell Hotel 2'), WF('Kayla Smith'), S3W(WF('Bell Hotel 2'), null, 'Hi ' + WF('Kayla') + ',')); }],
    ['contact "Deanna" (not Dean)', 200,
      function () { return GP('Kings Arms', 'Deanna', S3W('Kings Arms', null, 'Hi Deanna,')); },
      function () { return GP('Kings Arms', WF('Deanna'), S3W('Kings Arms', null, 'Hi ' + WF('Deanna') + ',')); }],
    ['contact "Harry McTindale" (not Dean)', 200,
      function () { return GP('Kings Arms', 'Harry McTindale', S3W('Kings Arms', null, 'Hi Harry,')); },
      function () { return GP('Kings Arms', WF('Harry McTindale'), S3W('Kings Arms', null, 'Hi ' + WF('Harry') + ',')); }],
    ['venue "Deane Hotel" (not Dean)', 200,
      function () { return GP('Deane Hotel', 'Sam', S3W('Deane Hotel')); },
      function () { return GP(WF('Deane Hotel'), 'Sam', S3W(WF('Deane Hotel'))); }]
  ];
  for (var wc = 0; wc < wideCases.length; wc++) {
    var w0 = sent.length, wp = await wideCases[wc][2](), w1 = sent.length, ww = await wideCases[wc][3](), w2 = sent.length;
    var want = wideCases[wc][1], sends = want === 200 ? 1 : 0;
    check('4b7 ' + (want === 200 ? 'ACCEPTED' : 'REFUSED') + ' plain AND full-width alike: ' + wideCases[wc][0],
      wp.status === want && ww.status === want && w1 - w0 === sends && w2 - w1 === sends &&
      (want === 200 || (/Dean/.test(wp.body.error || '') && /Dean/.test(ww.body.error || ''))), [wp, ww]);
  }
  /* review-tue15-dean-fold-4dec MUST: a full-width digit or letter GLUED to the Mac's short name inside HQ's name. The short name is a whole
     phrase in HQ's RAW name (the base accepted it), so folding must not make it refused: the venue's own name is not Dean speaking. */
  var glued = [['HQ "Dean Street Hotel\uff12" (a trailing full-width digit)', 'Dean Street Hotel' + WF('2')],
    ['HQ "\uff21Dean Street Hotel" (a leading full-width letter)', WF('A') + 'Dean Street Hotel']];
  for (var gw = 0; gw < glued.length; gw++) {
    var g0 = sent.length, gr2 = await GP(glued[gw][1], 'Sam', S3W('Dean Street Hotel'), { venue: 'Dean Street Hotel', subject: DSUBJ('Dean Street Hotel') });
    var gr3 = await GP(glued[gw][1], 'Sam', S3W('Dean Street Hotel'), { venue: 'Dean Street Hotel' });
    check('4b7 ACCEPTED (as on the base): ' + glued[gw][0] + ', the Mac sends its short name "Dean Street Hotel" in the words (with it in the subject, and without)',
      gr2.status === 200 && gr3.status === 200 && sent.length === g0 + 2, [gr2, gr3]);
  }
  before = sent.length;
  var wSent = await GP(WF('Dean') + ' Street Hotel', 'Sam', S3W(WF('Dean') + ' Street Hotel'));
  var wEm = sent[sent.length - 1] || {};
  check('4b7 judgement only: the words SENT keep HQ\'s full-width name as the Mac typed it (never folded by the Worker)',
    wSent.status === 200 && sent.length === before + 1 && (wEm.html || '').indexOf(WF('Dean') + ' Street Hotel') !== -1 && (wEm.html || '').indexOf('at Dean Street Hotel') === -1, [wSent, (wEm.html || '').slice(0, 300)]);

  section('4d. ON (INBOX 1053, Dean yes 1054 3 Dec): day30 / day60 for a prospect who NEVER signed in, Dean\'s words exactly, once ever');
  unpin(); world(); ENV.VPA_PROSPECT_PROCESS = '1'; ENV.PROSPECT_SMS_ON = 'on'; ENV.MOBILEMESSAGE_USERNAME = 'u'; ENV.MOBILEMESSAGE_PASSWORD = 'p';
  var NOW30 = bne(2026, 12, 8, 10, 0);    // Tuesday 10am Brisbane (a Queensland venue: inside the window)
  at(NOW30 - 30 * 86400000);
  var NV = await prospect({ name: 'Thirty Hotel' }, null, null);
  at(NOW30 - 60 * 86400000);
  var NV6 = await prospect({ name: 'Sixty Hotel' }, null, null);
  at(NOW30 - 3 * 86400000);
  var NV3 = await prospect({ name: 'Young Hotel' }, null, null);
  at(NOW30);
  NV.row().created_at = new Date(NOW30 - 30 * 86400000 - 3600000).toISOString(); NV6.row().created_at = new Date(NOW30 - 60 * 86400000 - 3600000).toISOString();
  NV3.row().created_at = new Date(NOW30 - 3 * 86400000 - 3600000).toISOString();
  var W30 = function (first, venue, sig) { return 'Hi ' + first + ",\n\nJust a quick reminder that you haven't signed in to venueplay yet. Here's your link for " + venue
    + " again, it signs you straight in, no password needed:\n{link}\n\nSing out if you need a hand: just reply here, or call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).\n\n"
    + "Don't want these emails? {stop}\n\nCheers,\n" + (sig || 'Harry Finch\nvenueplay') + '\nvenueplay.com.au'; };
  var S30 = "venueplay: Hi Sam, just a reminder you haven't signed in yet. Your sign-in link: {link} We've emailed it too, check junk. Need help? Call 07 5228 3667. Opt out: {stop}";
  var NE = function (o, step, text, extra) { var b = { venue_id: o.v.id, step: step, subject: 'Your venueplay sign-in link', text: text, venue: o.v.name };
    for (var k in (extra || {})) b[k] = extra[k]; return call('/autopilot/prospect/nudge', b, AP); };
  var NS = function (o, step, text) { return call('/autopilot/prospect/nudge-sms', { venue_id: o.v.id, step: step, text: text }, AP); };
  r = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  var q30 = (r.body.prospects || []).filter(function (x) { return x.name === 'Thirty Hotel'; })[0] || {}, q3 = (r.body.prospects || []).filter(function (x) { return x.name === 'Young Hotel'; })[0] || {};
  check('quiet list ON: never_steps ["day30","day60"] (the Mac sends them only on this Worker)', JSON.stringify(r.body.never_steps) === '["day30","day60"]', r.body.never_steps);
  check('quiet list ON: a never-signed-in row aged 30 carries days_since_setup 30 and last_inbound_at (null: no mail in); a 3-day row carries neither key',
    q30.days_since_setup === 30 && 'last_inbound_at' in q30 && q30.last_inbound_at === null && !q30.inbound_unknown && q3.days_since_setup === 3 && !('last_inbound_at' in q3), [q30, q3]);
  tbl('vp_help_tickets').push({ id: 'tk-30', ticket_no: 930, channel: 'email', raised_by: null, contact_email: NV.row().email, venue_id: null, created_at: new Date(NOW30 - 3600000).toISOString(), subject: 'Re: Your venueplay sign-in link' });
  r = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  q30 = (r.body.prospects || []).filter(function (x) { return x.name === 'Thirty Hotel'; })[0] || {};
  check('quiet list ON: their reply to hello@ (a help desk ticket from their address) shows as last_inbound_at on the day-30 row (it stops day 60)',
    q30.last_inbound_at === new Date(NOW30 - 3600000).toISOString() && q30.last_inbound_ticket === 930, q30);
  DB.vp_help_tickets = [];
  var before = sent.length;
  r = await NE(NV, 'day30', W30('Sam', 'Thirty Hotel'));
  var em = sent[sent.length - 1] || {};
  check("day30 hello@: sent once, Dean's words, their link IN the words where {link} was (and on the button), their stop link, no {gap} left",
    r.status === 200 && sent.length === before + 1 && em.html.indexOf('{link}') === -1 && em.html.indexOf('{stop}') === -1 && /no password needed:<br><a href="(https:\/\/(www\.)?venueplay\.com\.au\/(s\/[A-Z0-9]{12}|app\/go#t=)[^"]*)"[^>]*>\1<\/a><\/p>/.test(em.html)
    && /Open your venueplay/.test(em.html) && /\/stop\/[0-9a-f]{48}/.test(em.html) && em.subject === 'Your venueplay sign-in link', [r.status, em.subject, (em.html || '').replace(/^[\s\S]*?Just a quick/, '').slice(0, 500)]);
  check('day30 hello@: the junk-folder line under the button, as day 3 (review d30 NICE: pinned; the link-click tag counts it as day 3)',
    (em.html.match(/data-junk-line="1"/g) || []).length === 1 && /Can&#39;t see it\? Check your junk or spam folder\./.test(em.html), (em.html || '').slice(-600));
  check('day30 hello@: no expiry words, no "90 days", no days left anywhere in the email', !/expir|90 days|days left|\{days\}/i.test(em.html + ' ' + (em.text || '')), (em.html || '').match(/expir[^<]{0,40}|90 days/i));
  check('day30 link NOT dead on arrival: it ends at their 90 days from set-up (60 days from today), never "now"',
    Date.parse(r.body.expires_at) > NOW30 + 59 * 86400000 && Date.parse(r.body.expires_at) <= Date.parse(NV.row().created_at) + 90 * 86400000 + 60000, [r.body.expires_at, NV.row().created_at]);
  r = await NE(NV, 'day30', W30('Sam', 'Thirty Hotel'));
  check('day30 hello@ AGAIN: 409 "already went", nothing sent (once ever per step per venue)', r.status === 409 && /already went/.test(r.body.error || '') && sent.length === before + 1, r);
  r = await NE(NV6, 'day60', W30('Sam', 'Sixty Hotel'));
  check('day60 hello@ (another venue, 60 days old): sent; its link still has ~30 days (their 90 days from set-up), not more',
    r.status === 200 && sent.length === before + 2 && Date.parse(r.body.expires_at) > NOW30 + 29 * 86400000 && Date.parse(r.body.expires_at) < NOW30 + 31 * 86400000, [r.status, r.body.expires_at]);
  r = await NE(NV6, 'day30', W30('Sam', 'Sixty Hotel'));
  check('day30 for the 60-day venue is its own step (a separate lock): the Worker takes it (the Mac decides the day)', r.status === 200 && sent.length === before + 3, r);
  var badWords = [
    ['a word changed', W30('Sam', 'Thirty Hotel').replace('quick reminder', 'friendly reminder')],
    ['an extra sentence', W30('Sam', 'Thirty Hotel').replace('no password needed:', 'no password needed. It expires in 3 days:')],
    ['no {link}', W30('Sam', 'Thirty Hotel').replace('\n{link}', '')],
    ['{link} twice', W30('Sam', 'Thirty Hotel').replace('{link}', '{link} {link}')],
    ['no {stop}', W30('Sam', 'Thirty Hotel').replace('{stop}', 'reply STOP')],
    ['another phone number', W30('Sam', 'Thirty Hotel').replace('07 5228 3667', '0412 345 678')],
    ['a price', W30('Sam', 'Thirty Hotel').replace('Thirty Hotel again', 'Thirty Hotel again at $2.50')],
    ['{days}', W30('Sam', 'Thirty Hotel').replace('again,', 'again for {days} days,')],
    ['a PS after the sign-off', W30('Sam', 'Thirty Hotel') + '\n\nPS call me']];
  var NB = await prospect({ name: 'Bad Words Hotel' }, null, null);
  before = sent.length;
  for (var bi = 0; bi < badWords.length; bi++) {
    var br = await NE(NB, bi % 2 ? 'day60' : 'day30', badWords[bi][1]);
    check('day30 / day60 hello@ REFUSED (400, nothing sent, no lock taken): ' + badWords[bi][0], br.status === 400 && sent.length === before, br);
  }
  r = await NE(NB, 'day30', W30('Sam', 'Bad Words Hotel'));
  check('...the right words afterwards: sent (no lock was taken by a refusal)', r.status === 200 && sent.length === before + 1, r);
  r = await NE(NB, 'day3', W30('Sam', 'Bad Words Hotel'));
  check('{link} in a day3 (or any other step) email: refused 400 (it would go out as typed)', r.status === 400 && /Only the day30/.test(r.body.error || ''), r);
  var ND = await prospect({ name: 'Dean Signs Thirty Hotel' }, null, null);
  r = await NE(ND, 'day30', W30('Sam', 'Dean Signs Thirty Hotel', 'Dean Tindale\nvenueplay'), { signer: 'dean' });
  em = sent[sent.length - 1] || {};
  check('day30 signed by Dean as the account manager (signer dean, D1 rule): sent From plain venueplay hello@ (never Dean)', r.status === 200 && em.from === 'venueplay <hello@send.venueplay.com.au>' && /Dean Tindale/.test(em.html), [r, em.from]);
  var ND2 = await prospect({ name: 'Dean Unsigned Thirty Hotel' }, null, null);
  r = await NE(ND2, 'day30', W30('Sam', 'Dean Unsigned Thirty Hotel', 'Dean Tindale\nvenueplay'));
  check('day30 with Dean\'s sign-off but NO signer: refused 400 (never names Dean otherwise)', r.status === 400 && /must not name Dean/.test(r.body.error || ''), r);
  at(bne(2026, 12, 12, 10, 0));    // Saturday
  var NW = await prospect({ name: 'Weekend Hotel' }, null, null);
  before = sent.length;
  r = await NE(NW, 'day30', W30('Sam', 'Weekend Hotel'));
  check('day30 hello@ on a Saturday: 503 held (outside the send window), nothing sent, no lock', r.status === 503 && r.body.held === true && sent.length === before, r);
  at(bne(2026, 12, 14, 10, 0));
  r = await NE(NW, 'day30', W30('Sam', 'Weekend Hotel'));
  check('...Monday 10am: sent', r.status === 200 && sent.length === before + 1, r);
  r = await NS(NW, 'day30', S30);
  check("day30 text (nudge-sms): sent once, their sign-in link and their opt-out link filled, Dean's words", r.status === 200 && TEXTS.length >= 1
    && /^venueplay: Hi Sam, just a reminder you haven't signed in yet\. Your sign-in link: venueplay\.com\.au\/s\/[A-Z0-9]{12}/.test(TEXTS[TEXTS.length - 1].message)
    && /Opt out: api\.venueplay\.com\.au\/stop\/[0-9a-f]{48}$/.test(TEXTS[TEXTS.length - 1].message), [r, TEXTS[TEXTS.length - 1]]);
  var nt = TEXTS.length;
  r = await NS(NW, 'day30', S30);
  check('day30 text AGAIN: 409 already went, no second text', r.status === 409 && TEXTS.length === nt, r);
  r = await NS(NW, 'day60', S30.replace('just a reminder', 'a reminder'));
  check('day60 text with a word changed: 400, nothing sent', r.status === 400 && TEXTS.length === nt, r);
  r = await NS(NW, 'day60', S30.replace('Need help?', 'It expires soon. Need help?'));
  check('day60 text with expiry words: 400, nothing sent', r.status === 400 && TEXTS.length === nt, r);
  r = await NS(NW, 'day60', S30);
  check('day60 text (its own step): sent', r.status === 200 && TEXTS.length === nt + 1, r);
  check('the text of day30 / day60 is at most 2 parts with a 13-letter first name and the real link lengths (GSM-7)',
    (function () { var m = S30.replace('Sam', 'Bartholomewzz').replace('{link}', 'venueplay.com.au/s/ABCDEFGHJKLM/t3').replace('{stop}', 'api.venueplay.com.au/stop/' + new Array(49).join('0'));
      return m.length <= 306 && /^[\x20-\x7e]*$/.test(m); })());
  delete ENV.VPA_PROSPECT_PROCESS;
  var NO = await prospect({ name: 'Off Thirty Hotel' }, null, null);
  before = sent.length; nt = TEXTS.length;
  r = await NE(NO, 'day30', W30('Sam', 'Off Thirty Hotel'));
  var r2 = await NS(NO, 'day60', S30);
  check('switch OFF: day30 email and day60 text answer 404 (nothing sent; the Mac waits)', r.status === 404 && r2.status === 404 && sent.length === before && TEXTS.length === nt, [r, r2]);
  r = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  check('switch OFF: the quiet list does not offer never_steps', !('never_steps' in r.body), Object.keys(r.body));
  ENV.VPA_PROSPECT_PROCESS = '1';
  r = await call('/autopilot/prospect/process-heartbeat', { day3: true, day6: true, save3: true, day30: true, day60: true }, AP);
  var hbr = (DB.vp_admin_audit || []).filter(function (a) { return a.action === 'prospect_process_heartbeat'; }).slice(-1)[0] || {};
  check('heartbeat from the new Mac (day30 / day60 too): taken, live, stored', r.status === 200 && r.body.ok === true && r.body.live === true && hbr.detail && hbr.detail.day30 === true && hbr.detail.day60 === true, [r, hbr.detail]);
  r = await call('/autopilot/prospect/process-heartbeat', { day3: true, day6: true, save3: true, day30: 'yes', day60: true }, AP);
  check('heartbeat with day30 not a boolean: 400', r.status === 400, r);
  r = await call('/autopilot/prospect/process-heartbeat', { day3: true, day6: true, save3: true }, AP);
  check('heartbeat from a Mac before day30 / day60 (three keys): still taken', r.status === 200 && r.body.ok === true, r);
  check('the card-reminder rule still reads day6 + save3 only (day30 / day60 are never-signed-in: no overlap with the signed-in card reminders)',
    /return dt\.day6 === true && dt\.save3 === true;/.test(readFile('venueplay-backend/worker/venueplay-api-FULL.js')));
  unpin();

  section('4e. (INBOX 1057 + 1107) the hello@ process emails render EXACTLY the approved words: one help line, ONE opt-out line "Don\'t want these emails? Unsubscribe"');
  /* INBOX 1107 (Dean's yes 4 Dec 2026). The Mac's words for each step (tools/fixtures/process-email-1107/<step>.words.txt) are the Mac's
     OWN output (builds/row-process-ready-4-4dec/make_words_fixture.py runs hello_words() of the merged prospect_process.py f6bf41fc for
     Nicole / Lunatic Hotel & Motel / Harry Finch / Wed 9 December), never retyped. The golden renders (<step>.txt = the text/plain part,
     .html = the HTML) are what this Worker sends for them with the switch ON: their sign-in link reads {link}, their opt-out link
     {stop}. Byte for byte. (The 1057 goldens of 3 Dec: only day3 is kept, for the older "Don't want these reminders?" words.) */
  unpin(); world(); ENV.VPA_PROSPECT_PROCESS = '1'; ENV.PROSPECT_SMS_ON = 'on';
  var G = 'tools/fixtures/process-email-1107/';
  var GNOW = bne(2026, 12, 8, 10, 0);
  var GW = {};
  ['day3', 'day6', 'save3', 'day30', 'day60'].forEach(function (k) { GW[k] = readFile(G + k + '.words.txt'); });
  var GSUBJ = { day3: 'Your venueplay sign-in link', day6: 'How is venueplay going at Lunatic Hotel & Motel?', save3: 'Your first month at Lunatic Hotel & Motel ends Wed 9 December',
    day30: 'Your venueplay sign-in link', day60: 'Your venueplay sign-in link' };
  var GAGE = { day3: 3, day30: 30, day60: 60 };
  var GOT = {};
  var gnorm = function (s) { return String(s || '').replace(/https:\/\/(www\.)?venueplay\.com\.au\/(s\/[A-Z0-9]{12}|app\/go#t=)[^"\s)<&]*(&amp;[^"\s)<]*)*/g, '{link}')
    .replace(/https:\/\/api\.venueplay\.com\.au\/stop\/[0-9a-f]{48}/g, '{stop}'); };
  var GSTEPS = ['day3', 'day6', 'save3', 'day30', 'day60'];
  var gsend = async function (gs, words, n) {
    var gv, gr;
    if (GAGE[gs]) {
      at(GNOW - GAGE[gs] * 86400000);
      gv = await prospect({ name: 'Lunatic Hotel & Motel', first_name: 'Nicole', postcode: String(4101 + n) }, null, null);
      at(GNOW); gv.row().created_at = new Date(GNOW - GAGE[gs] * 86400000 - 3600000).toISOString();
      gr = await call('/autopilot/prospect/nudge', { venue_id: gv.v.id, step: gs, subject: GSUBJ[gs], text: words, venue: 'Lunatic Hotel & Motel' }, AP);
    } else {
      at(GNOW);
      gv = await prospect({ name: 'Lunatic Hotel & Motel', first_name: 'Nicole', postcode: String(4101 + n) }, bne(2026, 11, 9, 10, 0), gs === 'save3' ? 2.5 : null);
      gr = await call('/autopilot/prospect/process-email', { venue_id: gv.v.id, step: gs, subject: GSUBJ[gs], text: words, venue: 'Lunatic Hotel & Motel' }, AP);
    }
    var gm = sent[sent.length - 1] || {};
    return { status: gr.status, body: gr.body, subject: gm.subject, text: gnorm(gm.text), html: gnorm(gm.html), raw: gm };
  };
  for (var gi = 0; gi < GSTEPS.length; gi++) {
    var gs = GSTEPS[gi];
    GOT[gs] = await gsend(gs, GW[gs], gi);
    if (typeof GDUMP !== 'undefined') { print('=====' + gs + '.txt'); print(GOT[gs].text); print('=====' + gs + '.html'); print(GOT[gs].html); print('=====end'); }
  }
  unpin();
  var gvis = function (h) { return String(h || '').replace(/<(head|title)\b[\s\S]*?<\/\1>/gi, '').replace(/<div style="display:none[^"]*"[^>]*>[\s\S]*?<\/div>/gi, '').replace(/<[^>]+>/g, ' '); };
  var gcount = function (s, w) { return String(s).split(w).length - 1; };
  for (gi = 0; gi < GSTEPS.length; gi++) {
    gs = GSTEPS[gi];
    var gt = readFile(G + gs + '.txt'), gh = readFile(G + gs + '.html').replace(/\n$/, ''), go = GOT[gs];
    check('1107 ' + gs + ' hello@: sent (200), the subject as the Mac\'s, and the text/plain part is the golden BYTE FOR BYTE (golden ' + gs + '.txt)',
      go.status === 200 && go.subject === GSUBJ[gs] && go.text === gt, [go.status, go.subject, go.text]);
    check('1107 ' + gs + ' hello@: the HTML is the golden render byte for byte (golden ' + gs + '.html: words, button, the two lines, the logo foot, nothing else)',
      go.html === gh, go.html.slice(-1500));
    var glines = gt.split('\n').filter(function (l) { return l.trim(); }), gtl = go.text.split('\n'), gmiss = glines.filter(function (l) { return gtl.filter(function (x) { return x === l; }).length !== 1; });
    check('1107 ' + gs + ' hello@: every line of the approved words is in the email EXACTLY once (' + glines.length + ' lines; none missing, none repeated)', gmiss.length === 0, gmiss);
    check('1107 ' + gs + ' hello@: ONE help line: the number once in the text and once in the HTML (tappable), no "Need a hand?", no "press 2" anywhere',
      gcount(go.text, '07 5228 3667') === 1 && gcount(gvis(go.html), '07 5228 3667') === 1 && gcount(go.html, 'href="tel:+61752283667"') === 1
      && !/Need a hand\?/.test(go.text + gvis(go.html)) && !/press 2/i.test(go.text + go.html), [gcount(go.text, '07 5228 3667'), go.text.slice(-500)]);
    check('1107 ' + gs + ' hello@: the opt-out is ONE line "Don\'t want these emails? Unsubscribe", the word Unsubscribe their own /stop/ link (once), never "reply STOP", "Stop these reminders" or the address typed out where they read',
      gcount(go.html, 'Don&#39;t want these emails? <a href="{stop}" style="color:#3a3a44;text-decoration:underline">Unsubscribe</a></p>') === 1 && gcount(go.html, '{stop}') === 1
      && gvis(go.html).indexOf('{stop}') === -1 && /\/stop\/[0-9a-f]{48}/.test(go.raw.html) && !/reply STOP|Stop these reminders/i.test(go.text + go.html), go.html.match(/Don&#39;t want[\s\S]{0,160}/));
    check('1107 ' + gs + ' hello@: the List-Unsubscribe headers stay (their own stop link, one-click), as before (the coordinator\'s W2)',
      !!go.raw.headers && go.raw.headers['List-Unsubscribe'] === '<' + (go.raw.html.match(/https:\/\/api\.venueplay\.com\.au\/stop\/[0-9a-f]{48}/) || [''])[0] + '>' && go.raw.headers['List-Unsubscribe-Post'] === 'List-Unsubscribe=One-Click', go.raw.headers);
    check('1107 ' + gs + ' hello@: the text/plain part has the foot on ONE line, "Don\'t want these emails? Unsubscribe: <their stop link>"',
      gcount(go.text, "\nDon't want these emails? Unsubscribe: {stop}\n") === 1 && gcount(go.text, '{stop}') === 1 && /Unsubscribe: https:\/\/api\.venueplay\.com\.au\/stop\/[0-9a-f]{48}\n/.test(go.raw.text), go.text.slice(-400));
  }
  check('1107 day6 hello@: Dean\'s new day-6 words, no "Sing out if you need a hand" (INBOX 1107 (2))',
    GOT.day6.text.indexOf("Do you need any other support, like a phone call or a Zoom? Just reply here, or call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).") !== -1 && !/Sing out/.test(GOT.day6.text + GOT.day6.html), GOT.day6.text);
  /* INBOX 1107: the Worker's guards accept ONLY the approved shape. The Mac no longer sends the 3 Dec words (old day-6 "Sing out" line,
     "Don't want these reminders?"), so they are refused (400, nothing sent, nothing claimed); the day-3 nudge route also serves the old
     OFF nudges, so it stays unguarded and renders their older foot as before ("Stop these reminders", 1057 golden). */
  var OLD6 = "Hi Nicole,\n\nSix days into your free trial, we hope you've had a chance to have a look around. Do you need any other support, like a phone call or a Zoom?\n\n"
    + "Sing out if you need a hand: call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).\n\nDon't want these emails? {stop}\n\nCheers,\nHarry Finch\nvenueplay\nvenueplay.com.au";
  var refused1107 = [
    ['day6, the OLD 3 Dec words ("Sing out if you need a hand" line), new foot', 'day6', OLD6, /approved day-6 words exactly/],
    ['day6, the new words but the OLD foot "Don\'t want these reminders? {stop}"', 'day6', GW.day6.replace("Don't want these emails? {stop}", "Don't want these reminders? {stop}"), /one approved opt-out line/],
    ['day6, a word changed ("Zoom call")', 'day6', GW.day6.replace('a Zoom?', 'a Zoom call?'), /approved day-6 words exactly/],
    ['day6, "Just reply here" dropped', 'day6', GW.day6.replace('Just reply here, or call us', 'call us'), /approved day-6 words exactly/],
    ['save3, the OLD foot "Don\'t want these reminders? {stop}"', 'save3', GW.save3.replace("Don't want these emails? {stop}", "Don't want these reminders? {stop}"), /one approved opt-out line/],
    ['save3, the foot with "or reply STOP"', 'save3', GW.save3.replace("Don't want these emails? {stop}", "Don't want these emails? {stop} or reply STOP."), /one approved opt-out line/],
    ['save3, {stop} twice', 'save3', GW.save3.replace('Sing out if you need a hand:', 'Stop: {stop}. Sing out if you need a hand:'), /one approved opt-out line/],
    ['save3, the foot line not just before the sign-off', 'save3', GW.save3.replace("\n\nDon't want these emails? {stop}", '').replace('Sing out if you need a hand:', "Don't want these emails? {stop}\n\nSing out if you need a hand:"), /one approved opt-out line/],
    /* Tue 15 new-12 (review-process-ready-4-4dec N1): save3 is now Dean's words exactly too (vpaProcessSave3Ok), like day 6. */
    ['save3, a word changed ("Just a quick heads up")', 'save3', GW.save3.replace('Just a heads up:', 'Just a quick heads up:'), /approved save3 words exactly/],
    ['save3, an extra sentence before the foot', 'save3', GW.save3.replace("9am to 5pm (Brisbane time).\n\n", "9am to 5pm (Brisbane time). We would love to keep you.\n\n"), /approved save3 words exactly/],
    ['save3, an extra paragraph after the greeting', 'save3', GW.save3.replace('Hi Nicole,\n\n', 'Hi Nicole,\n\nHope the week is going well.\n\n'), /approved save3 words exactly/],
    ['save3, the deal line names a different date from the first line', 'save3', GW.save3.replace('card on your account by Wed 9 December', 'card on your account by Thu 10 December'), /approved save3 words exactly/],
    ['save3, the deal line reworded ("you keep that discount")', 'save3', GW.save3.replace('you lose that discount', 'you keep that discount'), /approved save3 words exactly/],
    ['save3, the "add your card" paragraph dropped', 'save3', GW.save3.replace(/To keep your games running[^\n]*\n\n/, ''), /approved save3 words exactly/],
    ['save3, the help line in its thread form ("just reply here, or call us")', 'save3', GW.save3.replace('Sing out if you need a hand: call us', 'Sing out if you need a hand: just reply here, or call us'), /approved save3 words exactly/],
    ['save3, the help line dropped "Monday to Friday"', 'save3', GW.save3.replace(', Monday to Friday, 9am to 5pm', ', 9am to 5pm'), /approved save3 words exactly/],
    ['save3, the date written another way ("9 Dec")', 'save3', GW.save3.split('Wed 9 December').join('9 Dec'), /approved save3 words exactly/],
    ['save3, a {link} button slipped in', 'save3', GW.save3.replace('(we text you a code)', '(we text you a code) {link}'), /approved save3 words exactly/],
    /* review-tue15-followup-exact-words-4dec S1 / S2: the venue slot is the name the Mac sent, the date is their own month end. */
    ['save3, the short month "Wed 9 Dec" in BOTH places', 'save3', GW.save3.split('Wed 9 December').join('Wed 9 Dec'), /approved save3 words exactly/],
    ['save3, a link added after the venue\'s name', 'save3', GW.save3.replace('Lunatic Hotel & Motel ends on', 'Lunatic Hotel & Motel https://venueplay-offer.example/x ends on'), /approved save3 words exactly/],
    ['save3, a mobile number added after the venue\'s name', 'save3', GW.save3.replace('Lunatic Hotel & Motel ends on', 'Lunatic Hotel & Motel (0412 345 678) ends on'), /approved save3 words exactly/],
    ['save3, HTML in the venue slot', 'save3', GW.save3.replace('Lunatic Hotel & Motel ends on', '<b>Lunatic Hotel & Motel</b> ends on'), /approved save3 words exactly/],
    ['save3, a whole extra paragraph inside the venue slot', 'save3', GW.save3.replace('Lunatic Hotel & Motel ends on', 'Lunatic Hotel & Motel.\n\nWe have a new offer for you at Lunatic Hotel & Motel ends on'), /approved save3 words exactly/],
    ['save3, a second date inside the venue slot', 'save3', GW.save3.replace('Lunatic Hotel & Motel ends on', 'Lunatic Hotel & Motel (or Thu 10 December) ends on'), /approved save3 words exactly/],
    ['save3, a wrong date, the same in both places ("Thu 10 December")', 'save3', GW.save3.split('Wed 9 December').join('Thu 10 December'), /approved save3 words exactly/],
    ['save3, an impossible date, the same in both places ("Fri 31 February")', 'save3', GW.save3.split('Wed 9 December').join('Fri 31 February'), /approved save3 words exactly/],
    /* the same three with NO deal line (one date only), so the first-line date is judged on its own */
    ['save3 (no deal), the short month "Wed 9 Dec"', 'save3', GW.save3.replace(/You started your first month[^\n]*\n\n/, '').replace('Wed 9 December', 'Wed 9 Dec'), /approved save3 words exactly/],
    ['save3 (no deal), a wrong date ("Thu 10 December")', 'save3', GW.save3.replace(/You started your first month[^\n]*\n\n/, '').replace('Wed 9 December', 'Thu 10 December'), /approved save3 words exactly/],
    ['save3 (no deal), an impossible date ("Fri 31 February")', 'save3', GW.save3.replace(/You started your first month[^\n]*\n\n/, '').replace('Wed 9 December', 'Fri 31 February'), /approved save3 words exactly/],
    ['save3, another venue\'s name in the words ("The Royal")', 'save3', GW.save3.replace('Lunatic Hotel & Motel ends on', 'The Royal ends on'), /approved save3 words exactly/]
  ];
  at(GNOW);
  for (var ri = 0; ri < refused1107.length; ri++) {
    var RV = await prospect({ name: 'Lunatic Hotel & Motel', first_name: 'Nicole', postcode: String(4300 + ri) }, bne(2026, 11, 9, 10, 0), 2.5);
    var s0 = sent.length;
    var rr7 = await call('/autopilot/prospect/process-email', { venue_id: RV.v.id, step: refused1107[ri][1], subject: GSUBJ[refused1107[ri][1]], text: refused1107[ri][2], venue: 'Lunatic Hotel & Motel' }, AP);
    /* Tue 15 new-12: each refusal must come from ITS guard (the foot, the day-6 words, the save3 words): save3's exact check would
       otherwise hide a broken foot guard. */
    check('1107 process-email REFUSED (400, nothing sent, nothing claimed): ' + refused1107[ri][0],
      rr7.status === 400 && /INBOX 1107/.test(rr7.body.error || '') && refused1107[ri][3].test(rr7.body.error || '') && sent.length === s0 && !DB.vp_admin_audit.some(function (a) { return a.action === 'prospect_process_email_claimed' && a.target.indexOf(RV.v.id) !== -1; }), rr7);
  }
  /* Tue 15 new-12: what the Mac really writes for save3 still goes: no deal (no price line), "Hi there," and the team sign-off, Dean's own
     sign-off (signer dean), and a venue name that came with a line break in it (Tue 15 row: the Mac does not clean it yet). */
  var NODEAL = GW.save3.replace(/You started your first month[^\n]*\n\n/, '');
  var GL = 'Lunatic Hotel & Motel', GEND = new Date(vpaFreeMonthEnd(bne(2026, 11, 9, 10, 0))).toISOString();   // the golden's venue and month end
  var ok3 = [
    ['no deal (no price line)', NODEAL, null, {}],
    ['"Hi there," (no first name) and signed "the venueplay team"', NODEAL.replace('Hi Nicole,', 'Hi there,').replace('Cheers,\nHarry Finch\nvenueplay\n', 'Cheers,\nthe venueplay team\n'), null, {}],
    ['a deal at $2.30, signed by Dean (signer dean)', GW.save3.replace('$2.50', '$2.30').replace('Harry Finch', 'Dean Tindale'), 2.3, { signer: 'dean' }],
    ['a venue name with a line break in it ("Lunatic Hotel" / "& Motel"; the Mac sends that same name as venue)', NODEAL.replace('at Lunatic Hotel & Motel ends', 'at Lunatic Hotel\n& Motel ends'), null, { venue: 'Lunatic Hotel\n& Motel' }],
    ['no name at all: "your venue" in the words, the Mac sends venue ""', NODEAL.replace('at Lunatic Hotel & Motel ends', 'at your venue ends'), null, { venue: '' }],
    ['the name the Mac sends with a tab, a CR LF and a control character in it (cleaned the same way as the words)', NODEAL.replace('at Lunatic Hotel & Motel ends', 'at Lunatic\tHotel\u0007\r\n& Motel ends'), null, { venue: 'Lunatic\tHotel\u0007\r\n& Motel' }],
    /* review Part 2 MUST: the Mac strips the name (Python strip()) for the words AND for venue; the Worker must not trim it again. */
    ['a name that starts with a BOM (U+FEFF, kept by the Mac\'s strip(), dropped by a JS trim())', NODEAL.replace('at Lunatic Hotel & Motel ends', 'at \ufeffBell Hotel ends'), null, { venue: '\ufeffBell Hotel' }],
    ['a control character then a space ("\\u0007 Bell Hotel": the route strips the control character, the space stays in both)', NODEAL.replace('at Lunatic Hotel & Motel ends', 'at \u0007 Bell Hotel ends'), null, { venue: '\u0007 Bell Hotel' }],
    ['HQ\'s name "  Bell\\tHotel  " (spaces round it, a tab in it): the Mac strips the spaces in both, the tab stays', NODEAL.replace('at Lunatic Hotel & Motel ends', 'at Bell\tHotel ends'), null, { venue: 'Bell\tHotel' }],
    ['a name ending in a zero-width space (kept by strip())', NODEAL.replace('at Lunatic Hotel & Motel ends', 'at Bell Hotel\u200b ends'), null, { venue: 'Bell Hotel\u200b' }],
    ['a LONE carriage return in the name ("Bell\\rHotel": the route turns it into a line break in the words, the Worker in the name)', NODEAL.replace('at Lunatic Hotel & Motel ends', 'at Bell\rHotel ends'), null, { venue: 'Bell\rHotel' }],
    ['a space then a control character at the END ("Bell Hotel \\u0007": strip() keeps both, the route strips the control character, the space stays in both)', NODEAL.replace('at Lunatic Hotel & Motel ends', 'at Bell Hotel \u0007 ends'), null, { venue: 'Bell Hotel \u0007' }],
    ['a name that is only a control character (the route strips it from both: "at  ends", never "your venue")', NODEAL.replace('at Lunatic Hotel & Motel ends', 'at \u0007 ends'), null, { venue: '\u0007' }]
  ];
  for (var oi = 0; oi < ok3.length; oi++) {
    var OV = await prospect({ name: 'Lunatic Hotel & Motel', first_name: 'Nicole', postcode: String(4350 + oi) }, bne(2026, 11, 9, 10, 0), ok3[oi][2]);
    var so = sent.length;
    var ro = await call('/autopilot/prospect/process-email', Object.assign({ venue_id: OV.v.id, step: 'save3', subject: GSUBJ.save3, text: ok3[oi][1], venue: 'Lunatic Hotel & Motel' }, ok3[oi][3]), AP);
    check('new-12 save3 the Mac\'s own words still go (200, one email): ' + ok3[oi][0], ro.status === 200 && sent.length === so + 1, ro);
  }
  check('new-12 vpaProcessSave3Ok: the golden save3 words (deal) and the same without the deal line pass; the day-6 words, an empty text and the golden with "\\n" at the end trimmed off the sign-off do not',
    vpaProcessSave3Ok(GW.save3.trim(), GL, GEND) === true && vpaProcessSave3Ok(NODEAL.trim(), GL, GEND) === true && vpaProcessSave3Ok(GW.day6.trim(), GL, GEND) === false && vpaProcessSave3Ok('', GL, GEND) === false
    && vpaProcessSave3Ok(GW.save3.trim().replace(/\nvenueplay\.com\.au$/, ''), GL, GEND) === false);
  /* review Part 2b NICE: no month end on their record = refused, even for words written with no date at all ("ends on .") */
  var NODATE = NODEAL.trim().replace('ends on Wed 9 December.', 'ends on .');
  check('new-12 vpaProcessSave3Ok: a MISSING or unreadable month end is refused (null, "", "not a date"), even for words with no date in them',
    vpaProcessSave3Ok(NODATE, GL, null) === false && vpaProcessSave3Ok(NODATE, GL, '') === false && vpaProcessSave3Ok(NODATE, GL, 'not a date') === false
    && vpaProcessSave3Ok(NODEAL.trim(), GL, null) === false && vpaProcessSave3Ok(NODEAL.trim(), GL, GEND) === true);
  at(GNOW - 30 * 86400000);
  var RV30 = await prospect({ name: 'Lunatic Hotel & Motel', first_name: 'Nicole', postcode: '4390' }, null, null);
  at(GNOW); RV30.row().created_at = new Date(GNOW - 30 * 86400000 - 3600000).toISOString();
  var s30 = sent.length;
  r = await call('/autopilot/prospect/nudge', { venue_id: RV30.v.id, step: 'day30', subject: GSUBJ.day30, text: GW.day30.replace("Don't want these emails? {stop}", "Don't want these reminders? {stop}"), venue: 'Lunatic Hotel & Motel' }, AP);
  check('1107 day30 hello@ with the OLD foot "Don\'t want these reminders? {stop}": REFUSED 400 (Dean\'s day 30 / 60 words now carry the one-line foot), nothing sent', r.status === 400 && sent.length === s30, r);
  var OLD3 = "Hi Nicole,\n\nWe noticed you haven't signed in yet, so we thought we'd send you the link again.\n\nSing out if you need a hand: call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).\n\nDon't want these reminders? {stop}\n\nCheers,\nHarry Finch\nvenueplay\nvenueplay.com.au";   // the 3 Dec day-3 words (1057 golden's source)
  var g3 = await gsend('day3', OLD3, 7);
  check('1107 the day-3 nudge route (it also serves the old OFF nudges) still takes the 3 Dec words with the switch ON and renders them EXACTLY as before: the 1057 goldens, byte for byte ("Stop these reminders")',
    g3.status === 200 && g3.text === readFile('tools/fixtures/process-email-1057/day3.txt') && g3.html === readFile('tools/fixtures/process-email-1057/day3.html').replace(/\n$/, ''), [g3.status, g3.text]);
  /* vpaWordsStopLink itself: ON renders ONLY the "Don't want these emails? " spot as Unsubscribe and never re-links its own href; OFF is
     the old rendering for the same words. */
  var SU = 'https://api.venueplay.com.au/stop/' + new Array(49).join('a');
  var two = vpaNudgeHtml("Hi Sam,\n\nStop here: " + SU + "\n\nDon't want these emails? " + SU);
  var onH = vpaWordsStopLink(two, SU, true), offH = vpaWordsStopLink(two, SU, false), oldH = vpaWordsStopLink(two, SU);
  check('1107 vpaWordsStopLink ON: the foot spot is "Unsubscribe" (one link to their stop URL), the other {stop} spot stays "Stop these reminders", and the Unsubscribe href is not re-linked',
    gcount(onH, 'Don&#39;t want these emails? <a href="' + SU + '" style="color:#3a3a44;text-decoration:underline">Unsubscribe</a>') === 1 && gcount(onH, '>Stop these reminders</a>') === 1 && gcount(onH, 'href="' + SU + '"') === 2 && gcount(onH, SU) === 2 && onH.indexOf('\u0000') === -1, onH);
  check('1107 vpaWordsStopLink OFF (unsub false or not passed): exactly the old rendering, both spots "Stop these reminders"', offH === oldH && gcount(offH, '>Stop these reminders</a>') === 2 && offH.indexOf('Unsubscribe') === -1, offH);
  ENV.VPA_PROSPECT_PROCESS = '';
  at(GNOW - 3 * 86400000);
  var OFF3 = await prospect({ name: 'Lunatic Hotel & Motel', first_name: 'Nicole', postcode: '4391' }, null, null);
  at(GNOW); OFF3.row().created_at = new Date(GNOW - 3 * 86400000 - 3600000).toISOString();
  r = await call('/autopilot/prospect/nudge', { venue_id: OFF3.v.id, step: 'day3', subject: GSUBJ.day3, text: GW.day3, venue: 'Lunatic Hotel & Motel' }, AP);
  em = sent[sent.length - 1] || {};
  check('1107 switch OFF: the same new day-3 words through the nudge route render as TODAY ("Stop these reminders" link, its own text line), never "Unsubscribe"',
    r.status === 200 && /Don&#39;t want these emails\? <a href="https:\/\/api\.venueplay\.com\.au\/stop\/[0-9a-f]{48}" style="color:#3a3a44;text-decoration:underline">Stop these reminders<\/a>/.test(em.html || '')
    && /\nStop these reminders: https:\/\/api\.venueplay\.com\.au\/stop\/[0-9a-f]{48}\n/.test(em.text || '') && !/Unsubscribe/.test((em.html || '') + (em.text || '')), [r.status, (em.text || '').slice(0, 400)]);
  ENV.VPA_PROSPECT_PROCESS = '1';
  at(GNOW - 3 * 86400000);
  var GO = await prospect({ name: 'Old Words Hotel', first_name: 'Nicole', postcode: '4199' }, null, null);
  at(GNOW); GO.row().created_at = new Date(GNOW - 3 * 86400000 - 3600000).toISOString();
  r = await call('/autopilot/prospect/nudge', { venue_id: GO.v.id, step: 'day3', subject: 'Your venueplay sign-in link', text: "Hi Nicole,\n\nHere is your link again.\n\nCheers,\nHarry Finch\nvenueplay\nvenueplay.com.au" }, AP);
  em = sent[sent.length - 1] || {};
  check('1057: words WITHOUT the help line (and without {stop}) still get the full foot: the help line once and the "Stop these reminders" foot link (the number is never dropped altogether)',
    r.status === 200 && /Need a hand\? Call us on/.test(em.html || '') && /Not for you\? <a href="https:\/\/api\.venueplay\.com\.au\/stop\/[0-9a-f]{48}"[^>]*>Stop these reminders<\/a>/.test(em.html || ''), [r.status, (em.html || '').slice(-900)]);
  unpin();

  section('4c. ON (INBOX 1034 item 6): a first-month cancel with no card gets "your first month ends" 3 days before');
  unpin(); world(); ENV.VPA_PROSPECT_PROCESS = '1'; delete ENV.TRIAL_END_NOTE;
  var CX = await prospect({ name: 'Cancel Hotel' }, bne(2026, 11, 3, 10, 0), null);   // first month ends Thu 3 Dec
  CX.row().cancelled_at = new Date(bne(2026, 11, 10, 10, 0)).toISOString();
  var tn = function () { return sent.filter(function (m) { return /^Your first month ends/.test(m.subject || ''); }); };
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 27, 10, 0));
  check('Fri 27 Nov (the old "last Friday before" day): not yet', tn().length === 0, sent.map(function (m) { return m.subject; }));
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 30, 10, 0));
  check('Mon 30 Nov, 3 days before the Thu 3 Dec end: sent once', tn().length === 1, sent.map(function (m) { return m.subject; }));
  await vpaProspectReminderSweep(ENV, bne(2026, 12, 1, 10, 0));
  check('...once only', tn().length === 1);
  delete ENV.VPA_PROSPECT_PROCESS; world();
  var CX2 = await prospect({ name: 'Cancel Hotel Two' }, SIGNIN, null);
  CX2.row().cancelled_at = new Date(bne(2026, 11, 10, 10, 0)).toISOString();
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 27, 10, 0));
  check('OFF (and TRIAL_END_NOTE unset): no note, as today', tn().length === 0);
  /* Review S1: a closed date is skipped like a weekend. With 25 Dec closed, a month ending Mon 28 Dec: 3 days before is Fri 25 Dec
     (closed), so Thu 24 Dec, never the last day itself. */
  ENV.VPA_PROSPECT_PROCESS = '1'; world(); ENV.VPA_CLOSED_DATES = '2026-12-25'; vpaClosedInstall(ENV);
  check('review S1: 25 Dec closed, month ends Mon 28 Dec: the note day is Thu 24 Dec', vpaTrialEndNoteDay(bne(2026, 12, 28, 10, 0), 3) === '2026-12-24', vpaTrialEndNoteDay(bne(2026, 12, 28, 10, 0), 3));
  check('review S1: a normal month (Thu 3 Dec end) is still Mon 30 Nov; a Tue 15 Dec end is still Fri 11 Dec', vpaTrialEndNoteDay(bne(2026, 12, 3, 10, 0), 3) === '2026-11-30' && vpaTrialEndNoteDay(bne(2026, 12, 15, 10, 0), 3) === '2026-12-11');
  var CC = await prospect({ name: 'Christmas Hotel' }, bne(2026, 11, 28, 10, 0), null);
  CC.row().free_month_ends_at = new Date(bne(2026, 12, 28, 23, 59)).toISOString(); CC.row().cancelled_at = new Date(bne(2026, 12, 1, 10, 0)).toISOString();
  await vpaProspectReminderSweep(ENV, bne(2026, 12, 23, 10, 0));
  check('review S1: Wed 23 Dec: not yet', tn().length === 0, sent.map(function (m) { return m.subject; }));
  await vpaProspectReminderSweep(ENV, bne(2026, 12, 24, 10, 0));
  check('review S1: Thu 24 Dec 10am: sent once (not held to Mon 28 Dec, the last day)', tn().length === 1, sent.map(function (m) { return m.subject; }));
  delete ENV.VPA_CLOSED_DATES; vpaClosedInstall(ENV); delete ENV.VPA_PROSPECT_PROCESS; world();
  ENV.VPA_PROSPECT_PROCESS = '1'; at(bne(2026, 11, 20, 10, 0));

  section('5. ON: process-mark (save3 went in their Instantly thread)');
  var M = await prospect({ name: 'Mark Hotel' }, SIGNIN, null);
  r = await call('/autopilot/prospect/process-mark', { venue_id: M.v.id, step: 'save3', via: 'thread' }, AP);
  check('recorded: reminders_sent 27, warned', r.status === 200 && M.row().reminders_sent.indexOf(27) !== -1 && vpaProspectWarned(M.row()), [r, M.row().reminders_sent]);
  r = await call('/autopilot/prospect/process-mark', { venue_id: M.v.id, step: 'save3' }, AP);
  check('twice: still one 27', r.status === 200 && M.row().reminders_sent.filter(function (x) { return x === 27; }).length === 1);
  r = await call('/autopilot/prospect/process-mark', { venue_id: M.v.id, step: 'day6' }, AP);
  check('only save3 is recorded', r.status === 400, r);
  var MW = await prospect({ name: 'Mark Key Hotel' }, SIGNIN, null);
  r = await call('/autopilot/prospect/process-mark', { venue_id: MW.v.id, step: 'save3' }, { 'X-Autopilot-Key': KEY + 'x' });
  check('review S5: a WRONG autopilot key on process-mark: 401, nothing recorded', r.status === 401 && MW.row().reminders_sent.length === 0, [r, MW.row().reminders_sent]);
  r = await call('/autopilot/prospect/process-mark', { venue_id: MW.v.id, step: 'save3' }, {});
  check('review S5: no autopilot key on process-mark: 401, nothing recorded', r.status === 401 && MW.row().reminders_sent.length === 0, [r, MW.row().reminders_sent]);
  unpin();

  section('6. ON: a cancelling venue is told 3 days before its last day');
  check('lead 3; Fri 11 Dec last day: told Tue 8 Dec', vpaLastDayLead(ENV) === 3 && vpaLastDayDue('2026-12-11', 3) === '2026-12-08');
  check('Mon 14 Dec last day: 3 days before is Fri 11 Dec', vpaLastDayDue('2026-12-14', 3) === '2026-12-11');
  check('Tue 15 Dec last day: 3 days before is a Saturday, so the Friday before (11 Dec)', vpaLastDayDue('2026-12-15', 3) === '2026-12-11');
  check('the words are the existing goodbye ("{Day} is your last day on venueplay"): no new email', typeof vpaGoodbyeHtml === 'function');
  delete ENV.VPA_PROSPECT_PROCESS;

  section('4f. (4 Dec, row process-ready) Dean\'s approved TEXTS go out word for word; every process text and email has his shape; the account manager reaches the Mac; self sign-up card reminders');
  /* The golden texts are cut from reports/prospect-process-words-2dec.html by builds/row-process-ready-4dec/make_text_golden.py
     (never retyped): {link} and {stop} stand for their own links. The Worker must send the Mac's words unchanged apart from those. */
  var GT = {}; ['day3', 'day3-junk', 'day6', 'save3-deal', 'save3-nodeal', 'day30'].forEach(function (k) { GT[k] = readFile('tools/fixtures/process-texts-4dec/' + k + '.txt'); });
  var GSM = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
  var parts = function (t) { for (var i = 0; i < t.length; i++) if (GSM.indexOf(t[i]) === -1) return 99; return t.length <= 160 ? 1 : Math.ceil(t.length / 153); };
  var reEsc = function (x) { return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
  unpin(); world(); ENV.VPA_PROSPECT_PROCESS = '1'; ENV.PROSPECT_SMS_ON = 'on'; ENV.MOBILEMESSAGE_USERNAME = 'u'; ENV.MOBILEMESSAGE_PASSWORD = 'p';
  var SIGN9 = bne(2026, 11, 9, 10, 0);
  at(bne(2026, 11, 9, 9, 0));
  var L6 = await prospect({ name: 'Lunatic Hotel & Motel', first_name: 'Nicole', postcode: '4101' }, SIGN9, 2.5);
  var LD = await prospect({ name: 'Lunatic Hotel & Motel', first_name: 'Nicole', postcode: '4102' }, SIGN9, 2.5);
  var LN = await prospect({ name: 'Lunatic Hotel & Motel', first_name: 'Nicole', postcode: '4103' }, SIGN9, null);
  at(bne(2026, 12, 4, 10, 0));    // Friday 10am Brisbane, inside the window and inside their first month
  var sentAs = async function (o, step, key) {
    var t0 = TEXTS.length, rr = await sms(o.v.id, step, GT[key]);
    var want = GT[key].split('{stop}').join(vpaOnbSmsForm(await vpaOnbStopUrl(ENV, o.v.id)));
    var got = TEXTS.length === t0 + 1 ? TEXTS[TEXTS.length - 1] : {};
    check('4f ' + key + ' text: sent once, from venueplay, EXACTLY Dean\'s approved words (their opt-out link in place of {stop}), "venueplay: Hi Nicole," first, 2 parts at most, GSM-7',
      rr.status === 200 && got.message === want && got.sender === 'venueplay' && /^venueplay: Hi Nicole, /.test(got.message) && parts(got.message) <= 2, [rr.status, rr.body, got.message, want, parts(got.message || '')]);
  };
  await sentAs(L6, 'day6', 'day6');
  await sentAs(LD, 'save3', 'save3-deal');
  await sentAs(LN, 'save3', 'save3-nodeal');
  var t1 = TEXTS.length, rs;
  var L2 = await prospect({ name: 'Second Hotel', first_name: 'Nicole' }, SIGN9, null);
  rs = await sms(L2.v.id, 'day6', GT['day6'].replace('Hi Nicole,', 'Hi there,'));
  check('4f name fallback: the Mac writes "Hi there," when no first name is known: accepted and sent as written', rs.status === 200 && TEXTS.length === t1 + 1 && /^venueplay: Hi there, six days/.test(TEXTS[TEXTS.length - 1].message), [rs, TEXTS.slice(t1)]);
  var L3 = await prospect({ name: 'Third Hotel', first_name: 'Nicole' }, SIGN9, null);
  var badShapes = [GT['day6'].replace('Hi Nicole, ', ''), GT['day6'].replace('Hi Nicole,', 'Hello Nicole,'), GT['day6'].replace('venueplay: Hi Nicole, six', 'venueplay: Hi Nicole, it\'s Harry. six'),
    'Hi Nicole, ' + GT['day6'].replace('venueplay: Hi Nicole, ', 'venueplay: ')];
  var shapeRes = [];
  for (var bi = 0; bi < badShapes.length; bi++) shapeRes.push(await sms(L3.v.id, 'day6', badShapes[bi]));
  check('4f a process text that does not start "venueplay: Hi <first name>," (no greeting, "Hello", "it\'s Harry." after the name, greeting before venueplay) is REFUSED 400, nothing sent, nothing claimed',
    shapeRes.length === 4 && shapeRes.every(function (x) { return x.status === 400 && /Hi <their first name>,/.test(x.body.error || ''); }) &&
    TEXTS.length === t1 + 1 && !DB.vp_admin_audit.some(function (a) { return a.action === 'prospect_process_sms_claimed' && a.target === 'process:day6:' + L3.v.id; }), shapeRes.map(function (x) { return [x.status, x.body.error]; }));
  rs = await sms(L3.v.id, 'day6', GT['day6']);
  check('4f ...and the right shape for that venue then goes (the refusals claimed nothing)', rs.status === 200 && TEXTS.length === t1 + 2, rs);
  /* hello@ emails: "Hi <name>," first, the sign-off last. */
  var EM = readFile('tools/fixtures/process-email-1107/day6.words.txt');   // the Mac's own day-6 hello@ words (INBOX 1107), Nicole / Harry Finch
  var L4 = await prospect({ name: 'Fourth Hotel', first_name: 'Nicole' }, SIGN9, null);
  var PE = function (o, text) { return call('/autopilot/prospect/process-email', { venue_id: o.v.id, step: 'day6', subject: 'How is venueplay going at Fourth Hotel?', text: text }, AP); };
  var e0 = sent.length;
  var eb = [await PE(L4, EM.replace('Hi Nicole,\n\n', '')), await PE(L4, EM.replace('Hi Nicole,', 'Hi Dean,,')), await PE(L4, EM.replace('\n\nCheers,\nHarry Finch\nvenueplay\nvenueplay.com.au', '')),
    await PE(L4, EM.replace('Cheers,\nHarry Finch', 'Thanks,\nHarry Finch')), await PE(L4, EM + '\n\nPS one more thing')];
  check('4f a hello@ process email with no "Hi <name>," first line, "Hi Dean,," (moved here from 4b6), no sign-off, a different sign-off word or words after the sign-off: REFUSED 400, nothing sent',
    eb.every(function (x) { return x.status === 400 && /as Dean approved/.test(x.body.error || ''); }) && sent.length === e0, eb.map(function (x) { return [x.status, x.body.error]; }));
  var eok = [await PE(L4, EM)];
  var L5 = await prospect({ name: 'Fifth Hotel', first_name: 'Nicole' }, SIGN9, null);
  eok.push(await PE(L5, EM.replace('Hi Nicole,', 'Hi there,').replace('Harry Finch\nvenueplay\n', 'the venueplay team\n')));
  check('4f ...Dean\'s shape goes: signed by the account manager (Harry Finch / venueplay), and "Hi there," signed "the venueplay team" (no person known)', eok.every(function (x) { return x.status === 200; }) && sent.length === e0 + 2, eok);
  /* day 3 and day 30 texts through the nudge-sms route (a prospect who has not signed in). */
  unpin(); world(); ENV.VPA_PROSPECT_PROCESS = '1'; ENV.PROSPECT_SMS_ON = 'on'; ENV.MOBILEMESSAGE_USERNAME = 'u'; ENV.MOBILEMESSAGE_PASSWORD = 'p';
  var NOWF = bne(2026, 12, 8, 10, 0);
  at(NOWF - 30 * 86400000); var N30 = await prospect({ name: 'Lunatic Hotel & Motel', first_name: 'Nicole', postcode: '4104' }, null, null);
  at(NOWF - 3 * 86400000); var N3 = await prospect({ name: 'Lunatic Hotel & Motel', first_name: 'Nicole', postcode: '4105' }, null, null);
  at(NOWF - 3 * 86400000); var N3J = await prospect({ name: 'Lunatic Hotel & Motel', first_name: 'Nicole', postcode: '4106' }, null, null);
  at(NOWF);
  N30.row().created_at = new Date(NOWF - 30 * 86400000 - 3600000).toISOString();
  N3.row().created_at = new Date(NOWF - 3 * 86400000 - 3600000).toISOString(); N3J.row().created_at = N3.row().created_at;
  var viaNudge = async function (o, step, key) {
    var t0 = TEXTS.length, rr = await call('/autopilot/prospect/nudge-sms', { venue_id: o.v.id, step: step, text: GT[key] }, AP);
    var got = TEXTS.length === t0 + 1 ? TEXTS[TEXTS.length - 1].message : '';
    var re = new RegExp('^' + reEsc(GT[key]).replace(reEsc('{link}'), '(venueplay\\.com\\.au/s/[A-Za-z0-9]+(/[a-z0-9]+)?|https://(www\\.)?venueplay\\.com\\.au/\\S+)')
      .replace(reEsc('{stop}'), reEsc(vpaOnbSmsForm(await vpaOnbStopUrl(ENV, o.v.id)))) + '$');
    check('4f ' + key + ' text (' + step + ', nudge-sms): sent once, EXACTLY Dean\'s words with their fresh sign-in link and their opt-out link, "venueplay: Hi Nicole," first, 2 parts at most, GSM-7',
      rr.status === 200 && re.test(got) && /^venueplay: Hi Nicole, /.test(got) && parts(got) <= 2, [rr.status, rr.body, got, GT[key], parts(got)]);
  };
  await viaNudge(N3, 'day3', 'day3');
  await viaNudge(N3J, 'day3', 'day3-junk');
  await viaNudge(N30, 'day30', 'day30');
  /* THE ACCOUNT MANAGER REACHES THE MAC (rehearsal 4 D5: owed): HQ's choice (migration 248 tables) is on the quiet rows AND on the
     process rows with the switch ON, so the Mac signs with that person, not its own default. */
  unpin(); world(); ENV.VPA_PROSPECT_PROCESS = '1';
  DB.vp_hq_team_names = [{ id: U(601), kind: 'sender', display_name: 'Harry Finch', mailboxes: ['harry@example.invalid'], active: true, created_at: '2026-12-02T00:00:00Z' }];
  DB.vp_account_managers = [];
  at(bne(2026, 11, 9, 9, 0));
  var AMs = await prospect({ name: 'Signed Hotel' }, SIGN9, null);
  var AMn = await prospect({ name: 'Never Hotel' }, null, null);
  var AMx = await prospect({ name: 'Unset Hotel' }, SIGN9, null);
  at(bne(2026, 12, 4, 10, 0));
  [AMs, AMn].forEach(function (o) { DB.vp_account_managers.push({ venue_id: o.v.id, manager_kind: 'sender', manager_id: U(601), changed_label: 'Dean', changed_at: '2026-12-03T00:00:00Z' }); });
  var qa = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  var prow = function (o) { return (qa.body.process || []).filter(function (x) { return x.venue_id === o.v.id; })[0] || {}; };
  var qrow = (qa.body.prospects || []).filter(function (x) { return x.venue_id === AMn.v.id; })[0] || {};
  check('4f account manager, switch ON: the signed-in process row carries HQ\'s choice (Harry Finch) for the Mac\'s day6 / save3 sign-off',
    qa.status === 200 && prow(AMs).account_manager && prow(AMs).account_manager.display_name === 'Harry Finch' && prow(AMs).account_manager.first_name === 'Harry', prow(AMs));
  check('4f account manager, switch ON: the never-signed-in quiet row carries it too (day3 / day30 / day60); a venue with no choice carries null (the Mac\'s default, never Dean)',
    qrow.account_manager && qrow.account_manager.display_name === 'Harry Finch' && ('account_manager' in prow(AMx)) && prow(AMx).account_manager === null, [qrow.account_manager, prow(AMx)]);
  /* SELF SIGN-UP CARD REMINDERS (INBOX 1034 item 7 + 1014): day 15, one week left, the last day; a deal venue is told its price, the
     day to keep it by and the standard price after; no deal: no price; never "free"; the cancel path is there.
     INBOX 1107 (Dean 4 Dec): these go ONLY while the switch is ON and the Mac is NOT live (no fresh heartbeat with day6 + save3 on:
     never a gap). With a live Mac a self sign-up gets none of them (checked after this block). */
  unpin(); world(); ENV.VPA_PROSPECT_PROCESS = '1';
  var SD = await prospect({ name: 'Deal Self Hotel', first_name: 'Nicole' }, SIGN9, 2.5, 'self');
  var SN = await prospect({ name: 'Plain Self Hotel', first_name: 'Nicole' }, SIGN9, null, 'self');
  var got15 = [], notLive = true;
  for (var dd = 3; dd <= 30; dd++) { var e1 = sent.length; var o15 = await vpaProspectReminderSweep(ENV, SIGN9 + dd * 86400000); notLive = notLive && o15.process_live === false; for (var ej = e1; ej < sent.length; ej++) got15.push({ day: dd, to: sent[ej].to[0], subject: sent[ej].subject, text: helpPlainFromHtml(sent[ej].html) }); }
  check('4f (INBOX 1107) these self sign-up reminders run with the switch ON but NO Mac heartbeat (process_live false every day): the never-a-gap fallback', notLive);
  var mine = function (o) { return got15.filter(function (m) { return m.to === o.row().email; }); };
  var DEALLINE = 'You started your first month in time for $2.50 a player. Add your card by Wed 9 December to keep it. A card added after that is at $3.00 a player.';
  check('4f self sign-up (deal): exactly three card reminders, on day 15, day 23 (one week left) and day 30 (the last day): no day 3',
    mine(SD).map(function (m) { return m.day; }).join(',') === '15,23,30' && /^How is venueplay going at Deal Self Hotel\?$/.test(mine(SD)[0].subject) && /ends Wed 9 December$/.test(mine(SD)[1].subject) && /^Last day of your first month/.test(mine(SD)[2].subject),
    mine(SD).map(function (m) { return m.day + ' ' + m.subject; }));
  check('4f self sign-up (deal): each one says the deal price, the day to keep it by and the standard price after, word for word (row 1014)',
    mine(SD).length === 3 && mine(SD).every(function (m) { return m.text.indexOf(DEALLINE) !== -1; }), mine(SD).map(function (m) { return m.text.slice(0, 900); }));
  check('4f self sign-up (no deal): the same three days, and no price anywhere', mine(SN).map(function (m) { return m.day; }).join(',') === '15,23,30' && mine(SN).every(function (m) { return !/\$\d/.test(m.text + m.subject); }), mine(SN).map(function (m) { return m.text.slice(0, 600); }));
  check('4f self sign-up: never the word "free"; the cancel path is there ("Cancel, it\'s not for us" to their own /prospect/cancel/ page, "Nothing has been charged.")',
    got15.length === 6 && got15.every(function (m) { return !/\bfree\b/i.test(m.text + ' ' + m.subject) && /Cancel, it's not for us \(https:\/\/www\.venueplay\.com\.au\/prospect\/cancel\/\?f=/.test(m.text) && m.text.indexOf('Nothing has been charged.') !== -1; }),
    got15.map(function (m) { return m.day + ': ' + m.text.slice(0, 300); }));
  /* INBOX 1107 (Dean's yes 4 Dec): with the Mac LIVE (fresh heartbeat, day6 + save3 on) a self sign-up gets NONE of the Worker's card
     reminders: not the email, not the text (no email on file), on any day of the month. The Mac sends its day6 + save3 instead. */
  unpin(); world(); ENV.VPA_PROSPECT_PROCESS = '1'; ENV.PROSPECT_SMS_ON = 'on'; ENV.MOBILEMESSAGE_USERNAME = 'u'; ENV.MOBILEMESSAGE_PASSWORD = 'p';
  var LSD = await prospect({ name: 'Live Deal Self Hotel', first_name: 'Nicole' }, SIGN9, 2.5, 'self');
  var LSN = await prospect({ name: 'Live Plain Self Hotel', first_name: 'Nicole' }, SIGN9, null, 'self');
  var LST = await prospect({ name: 'Live Text Self Hotel', first_name: 'Nicole' }, SIGN9, null, 'self'); LST.row().email = '';
  var liveSelf = 0, e0L = sent.length, t0L = TEXTS.length;
  for (var ld = 3; ld <= 30; ld++) { var oL = await liveSweep(SIGN9 + ld * 86400000); liveSelf = Math.max(liveSelf, oL.process_skipped_self || 0); }
  /* STOPGAP Tue 8 to Tue 15 (main 1148): the text-only one (LST, no real email) now KEEPS the Worker's texts while the Mac is live
     (checked below); the two with an email still get nothing from here. When the stopgap line is removed, revert this check too. */
  check('4f (INBOX 1107) Mac live: two self sign-ups WITH an email (deal, no deal) get NO card reminder email and NO card reminder text on days 3 to 30 (every reminder day, the last day included)',
    sent.length === e0L && [LSD, LSN].every(function (o) { return o.row().reminders_sent.length === 0; }) && liveSelf === 2 &&
    TEXTS.slice(t0L).every(function (t) { return /Live Text Self Hotel/.test(t.message); }),
    [sent.slice(e0L).map(function (m) { return m.subject; }), TEXTS.slice(t0L).map(function (t) { return t.message; }), liveSelf]);
  /* STOPGAP (main 1148, builds/row-quick-signup-stopgap-5dec.md): a self sign-up with NO real email (a quick sign-up) keeps the
     Worker's day 15 / one week left / last day TEXTS while the Mac is live (the Mac cannot reach them before merged-7). */
  var lstT = TEXTS.slice(t0L), lstStop = vpaOnbSmsForm(await vpaOnbStopUrl(ENV, LST.v.id));
  check('STOPGAP Mac live: the quick sign-up (self, no email) gets the Worker texts on day 15, 23 and 30, recorded as sent (15, 23, 30: warned for the pause), no email',
    lstT.length === 3 && LST.row().reminders_sent.join(',') === '15,23,30' && sent.length === e0L && vpaProspectWarned(LST.row()), [lstT.map(function (t) { return t.message; }), LST.row().reminders_sent]);
  check('STOPGAP the three texts are the Worker\'s own card-reminder words (early, one week left, last day), to their code-checked mobile, help line once, their opt-out link, no name signed',
    lstT.length === 3 && /^Hi Nicole, how is venueplay going at Live Text Self Hotel\? Your first month ends /.test(lstT[0].message) &&
    /^Hi Nicole, your first month of venueplay at Live Text Self Hotel ends .* With no card your games pause then\. /.test(lstT[1].message) &&
    /^Hi Nicole, today is the last day of your first month of venueplay at Live Text Self Hotel\. /.test(lstT[2].message) &&
    lstT.every(function (t) { return t.to === '+61412345678' && t.message.split('07 5228 3667').length === 2 && t.message.indexOf('Opt out: ' + lstStop) !== -1 && !/Dean|Harry|Cheers/.test(t.message); }),
    lstT.map(function (t) { return [t.to, t.message]; }));
  check('STOPGAP the sweep counts it as kept (process_quick_kept), never as skipped', (await liveSweep(SIGN9 + 15 * 86400000)).process_quick_kept === 1);
  /* STOPGAP: the cases that must NOT change. */
  var stopWorld = async function (src, email, live) {
    unpin(); world(); ENV.VPA_PROSPECT_PROCESS = '1'; ENV.PROSPECT_SMS_ON = 'on'; ENV.MOBILEMESSAGE_USERNAME = 'u'; ENV.MOBILEMESSAGE_PASSWORD = 'p';
    var o = await prospect({ name: 'Stopgap Hotel', first_name: 'Nicole' }, SIGN9, null, src); if (email !== undefined) o.row().email = email;
    var e0 = sent.length, t0 = TEXTS.length, last = null;
    for (var d = 3; d <= 30; d++) last = live ? await liveSweep(SIGN9 + d * 86400000) : await vpaProspectReminderSweep(ENV, SIGN9 + d * 86400000);
    return { emails: sent.length - e0, texts: TEXTS.length - t0, days: o.row().reminders_sent.join(','), out: last };
  };
  var sg = await stopWorld('self', 'm412345678.abcdef@PHONE.venueplay.com.au', true);
  check('STOPGAP the placeholder login address (phone.venueplay.com.au, any case) counts as NO real email: texts kept while live', sg.texts === 3 && sg.emails === 0 && sg.days === '15,23,30', sg);
  sg = await stopWorld('self', 'Nicole <m412345678.abcdef@phone.venueplay.com.au>', true);
  check('STOPGAP the placeholder as "Name <addr>": still no real email, texts kept', sg.texts === 3 && sg.days === '15,23,30', sg);
  sg = await stopWorld('self', null, true);
  check('STOPGAP email null (the database value for a quick sign-up): texts kept', sg.texts === 3 && sg.days === '15,23,30', sg);
  sg = await stopWorld('self', 'nicole@pub.example', true);
  check('STOPGAP self WITH a real email, Mac live: skipped as before (nothing from the Worker)', sg.texts === 0 && sg.emails === 0 && sg.days === '' && sg.out.process_skipped_self === 1 && !sg.out.process_quick_kept, sg);
  sg = await stopWorld('self', 'x@sub.phone.venueplay.com.au', true);
  check('STOPGAP a subdomain of the placeholder domain is a REAL email: skipped as before', sg.texts === 0 && sg.emails === 0 && sg.days === '', sg);
  sg = await stopWorld('hq', '', true);
  check('STOPGAP source hq with no email, Mac live: skipped as before', sg.texts === 0 && sg.emails === 0 && sg.days === '' && sg.out.process_skipped === 1 && !sg.out.process_quick_kept, sg);
  sg = await stopWorld('autopilot', '', true);
  check('STOPGAP source autopilot with no email, Mac live: skipped as before', sg.texts === 0 && sg.days === '' && !sg.out.process_quick_kept, sg);
  sg = await stopWorld('Self', '', true);
  check('STOPGAP source "Self" (not exactly self) with no email, Mac live: skipped as before', sg.texts === 0 && sg.days === '' && !sg.out.process_quick_kept, sg);
  sg = await stopWorld(undefined, undefined, true);
  check('STOPGAP the default prospect HQ set up (with an email), Mac live: skipped as before', sg.texts === 0 && sg.emails === 0 && sg.days === '', sg);
  sg = await stopWorld('self', '', false);
  check('STOPGAP Mac NOT live: a quick sign-up gets the same three texts as before (unchanged), no kept count', sg.texts === 3 && sg.days === '15,23,30' && !sg.out.process_quick_kept && sg.out.process_live === false, sg);
  sg = await stopWorld('self', 'nicole@pub.example', false);
  check('STOPGAP Mac NOT live: a self sign-up WITH an email gets its three emails as before', sg.emails === 3 && sg.texts === 0 && sg.days === '15,23,30', sg);
  unpin(); world(); ENV.VPA_PROSPECT_PROCESS = '1'; ENV.PROSPECT_SMS_ON = 'on'; ENV.MOBILEMESSAGE_USERNAME = 'u'; ENV.MOBILEMESSAGE_PASSWORD = 'p';
  var LSO = await prospect({ name: 'Stopped Text Hotel', first_name: 'Nicole' }, SIGN9, null, 'self'); LSO.row().email = '';
  DB.vp_onboarding_stops.push({ venue_id: LSO.v.id, created_at: new Date(SIGN9).toISOString() });
  var tS = TEXTS.length; for (var sd = 3; sd < 30; sd++) await liveSweep(SIGN9 + sd * 86400000);
  check('STOPGAP the onboarding stop list still holds while live: a stopped quick sign-up gets no day 15 / one week left text', TEXTS.length === tS, TEXTS.slice(tS).map(function (t) { return t.message; }));

  section('4h. ONE VOICE (Tue 15 new-14, review-process-ready-5c "also seen" + N1): day 3, day 6, save3, day 30 and day 60 come From the SAME name, never Dean');
  /* Review SHOULD (review-tue15-one-voice-4dec): day30 / day60 go through the same nudge route as day 3, so they take the same rule. */
  /* The Mac signs all five with the same account manager (prospect_process.py manager() -> words()); the Worker picks the From. Before
     new-14, day 3 came "Harry at venueplay" and day 6 / save3 always plain "venueplay". Now one rule (vpaProcessFrom) for all five:
     "<First> at venueplay" only when the Mac's sign-off names the Worker's voice (the manager, else the setup's sender); else plain.
     The words are the Mac's own (tools/fixtures/process-email-1107/<step>.words.txt), only the sign-off swapped for each case. */
  unpin(); world(); ENV.VPA_PROSPECT_PROCESS = '1'; ENV.PROSPECT_SMS_ON = 'on';
  var OV_H = U(611), OV_K = U(612), OV_T = U(613), OV_NOW = bne(2026, 12, 8, 10, 0), OV_PLAIN = 'venueplay <hello@send.venueplay.com.au>';
  DB.vp_platform_admins.push({ auth_user_id: OV_T, label: 'Tindale', role: 'owner' });   // review N1: an HQ login labelled "Tindale" (not "Dean ...")
  DB.vp_hq_team_names = [{ id: OV_H, kind: 'sender', display_name: 'Harry Finch', mailboxes: ['harry@venueplayhq.com.au'], active: true, created_at: '2026-12-02T00:00:00Z' },
    { id: OV_K, kind: 'sender', display_name: 'Kayla Prentice', mailboxes: ['kayla@venueplayhq.com.au'], active: true, created_at: '2026-12-02T00:00:01Z' }];
  DB.vp_account_managers = [];
  var OV_W = {}; ['day3', 'day6', 'save3', 'day30', 'day60'].forEach(function (k) { OV_W[k] = readFile('tools/fixtures/process-email-1107/' + k + '.words.txt'); });
  var OV_SUBJ = { day3: 'Your venueplay sign-in link', day6: 'How is venueplay going at Lunatic Hotel & Motel?', save3: 'Your first month at Lunatic Hotel & Motel ends Wed 9 December',
    day30: 'Your venueplay sign-in link', day60: 'Your venueplay sign-in link' };
  var OV_AGE = { day3: 3, day30: 30, day60: 60 }, OV_STEPS = ['day3', 'day6', 'save3', 'day30', 'day60'];
  var ovSig = function (words, who) { return words.replace('Cheers,\nHarry Finch\nvenueplay\n', 'Cheers,\n' + (who === 'team' ? 'the venueplay team\n' : who + '\nvenueplay\n')); };
  var OV_N = 0;
  /* Date bomb (row 660 scan, 5 Dec 2026): the fake database stamps HQ's own prospect_set_up row (no sender) with the REAL clock, and the
     Kayla row below is dated OV_NOW + 1 hour, so from Tue 8 Dec 2026 11:00 Brisbane HQ's row read as the newer one and the voice went
     plain. Date HQ's row from the pinned clock instead: setup time, before the Kayla row, whatever day the suite runs. */
  var ovSetupAt = function (vid, ms) { DB.vp_admin_audit.forEach(function (a) { if (a.action === 'prospect_set_up' && a.target === 'venue:' + vid) a.created_at = new Date(ms).toISOString(); }); };
  /* One case = five venues (day 3 / day 30 / day 60 not signed in; day 6 + save3 signed in), the same manager row and setup sender on each, the same Mac sign-off. */
  var ovCase = async function (o) {
    var out = {};
    var steps = OV_STEPS;
    for (var si = 0; si < steps.length; si++) {
      var st = steps[si], ov;
      if (OV_AGE[st]) { at(OV_NOW - OV_AGE[st] * 86400000); ov = await prospect({ name: 'Lunatic Hotel & Motel', first_name: 'Nicole', postcode: String(4300 + (++OV_N)) }, null, null); at(OV_NOW); ov.row().created_at = new Date(OV_NOW - OV_AGE[st] * 86400000 - 3600000).toISOString(); }
      else { at(OV_NOW); ov = await prospect({ name: 'Lunatic Hotel & Motel', first_name: 'Nicole', postcode: String(4300 + (++OV_N)) }, bne(2026, 11, 9, 10, 0), st === 'save3' ? 2.5 : null); }
      ovSetupAt(ov.v.id, OV_NOW - (OV_AGE[st] || 0) * 86400000 - 3600000);
      if (o.manager) DB.vp_account_managers.push({ venue_id: ov.v.id, manager_kind: o.manager === OV_H || o.manager === OV_K ? 'sender' : 'admin', manager_id: o.manager, changed_label: 'Dean', changed_at: '2026-12-03T00:00:00Z' });
      if (o.setupBy) DB.vp_admin_audit.push({ id: 'ov' + OV_N, action: 'prospect_set_up', target: 'venue:' + ov.v.id, detail: { sender_name: o.setupBy[0], sender_email: o.setupBy[1] }, created_at: new Date(OV_NOW + 3600000).toISOString() });   // newer than HQ's own setup row (no sender), so the voice reads Kayla
      var body = { venue_id: ov.v.id, step: st, subject: OV_SUBJ[st], text: ovSig(OV_W[st], o.signs), venue: 'Lunatic Hotel & Motel' };
      if (o.signer) body.signer = o.signer;
      var n0 = sent.length;
      if (o.failRead) FAIL = { 'vp_account_managers:GET': 50 };
      var rr;
      try { rr = await call(OV_AGE[st] ? '/autopilot/prospect/nudge' : '/autopilot/prospect/process-email', body, AP); } finally { FAIL = {}; }
      var m = sent.length === n0 + 1 ? sent[sent.length - 1] : {};
      out[st] = { status: rr.status, body: rr.body, from: m.from, html: String(m.html || ''), venue: ov.v.id };
    }
    out.froms = OV_STEPS.map(function (k) { return out[k].from; });   // review: was out.day5 (a typo); the five real steps
    out.allSent = OV_STEPS.every(function (k) { return out[k].status === 200; });
    out.same = out.froms.every(function (f) { return f === out.froms[0]; });
    out.signedBy = function (who) { return OV_STEPS.every(function (k) { return out[k].html.indexOf('Cheers,<br>' + who) !== -1; }); };
    return out;
  };
  var ovSaw = function (c) { return [c.froms].concat(OV_STEPS.map(function (k) { return c[k].status + ' ' + JSON.stringify(c[k].body).slice(0, 120); })); };
  var OA = await ovCase({ manager: OV_H, signs: 'Harry Finch', setupBy: ['Kayla Prentice', 'kayla@venueplay.com.au'] });
  check('4h manager Harry (set up by Kayla), the Mac signs "Harry Finch": day 3, day 6, save3, day 30 AND day 60 all From "Harry at venueplay", all signed Harry Finch (before: day 6 / save3 plain)',
    OA.allSent && OA.same && OA.froms[0] === 'Harry at venueplay <hello@send.venueplay.com.au>' && OA.signedBy('Harry Finch'), ovSaw(OA));
  var OF = await ovCase({ signs: 'Kayla Prentice', setupBy: ['Kayla Prentice', 'kayla@venueplay.com.au'] });
  check('4h no manager set, set up by Kayla, the Mac signs its default "Kayla Prentice": all five From "Kayla at venueplay", all signed Kayla Prentice',
    OF.allSent && OF.same && OF.froms[0] === 'Kayla at venueplay <hello@send.venueplay.com.au>' && OF.signedBy('Kayla Prentice'), ovSaw(OF));
  var OB = await ovCase({ signs: 'team' });
  check('4h none (no manager, no setup sender), the Mac signs "the venueplay team": all five From plain "venueplay", all signed the venueplay team',
    OB.allSent && OB.same && OB.froms[0] === OV_PLAIN && OB.signedBy('the venueplay team'), ovSaw(OB));
  var OB2 = await ovCase({ signs: 'team', setupBy: ['Kayla Prentice', 'kayla@venueplay.com.au'] });
  check('4h no manager, set up by Kayla, but the Mac signs "the venueplay team" (it knows no person): all five plain, never "Kayla at venueplay" over the team sign-off',
    OB2.allSent && OB2.same && OB2.froms[0] === OV_PLAIN && OB2.signedBy('the venueplay team'), ovSaw(OB2));
  var OB3 = await ovCase({ signs: 'Harry Finch' });
  check('4h no manager, no setup sender (voice plain), the Mac signs "Harry Finch" from its own file: all five plain (the Worker never names someone it cannot vouch for)',
    OB3.allSent && OB3.same && OB3.froms[0] === OV_PLAIN, ovSaw(OB3));
  var OC = await ovCase({ manager: ADMIN, signs: 'Dean Tindale', signer: 'dean', setupBy: ['Harry Finch', 'harry@venueplay.com.au'] });
  check('4h manager Dean (set up by Harry), the Mac signs "Dean Tindale" with signer dean (D1): all five From plain "venueplay", never Dean, never Harry',
    OC.allSent && OC.same && OC.froms[0] === OV_PLAIN && OC.froms.every(function (f) { return !/dean|tindale|harry/i.test(f || 'x'); }) && OC.signedBy('Dean Tindale'), ovSaw(OC));
  var OT = await ovCase({ manager: OV_T, signs: 'Tindale', setupBy: ['Kayla Prentice', 'kayla@venueplay.com.au'] });
  check('4h review N1: manager = the HQ login labelled "Tindale": all five From plain "venueplay", never "Tindale at venueplay" (and never the setup\'s Kayla)',
    OT.allSent && OT.same && OT.froms[0] === OV_PLAIN && OT.froms.every(function (f) { return !/tindale|dean|kayla/i.test(f || 'x'); }), ovSaw(OT));
  var OTv = await vpaProspectVoice(ENV, OT.day3.venue);
  check('4h review N1: that venue\'s voice (the sign-in link email, card reminders, the cancelled-month note) is plain too: { from: plain, name: null }',
    OTv.from === OV_PLAIN && OTv.name === null, OTv);
  check('4h review N1: vpaProspectFrom: "Tindale", "Dean Tindale", "Harry Dean", "tindale" (any word Dean or Tindale) = plain; "Deanna Smith", "Harry Finch" keep their name',
    vpaProspectFrom('Tindale', 'hello@venueplay.com.au') === OV_PLAIN && vpaProspectFrom('Dean Tindale', 'hello@venueplay.com.au') === OV_PLAIN && vpaProspectFrom('Harry Dean', 'harry@venueplay.com.au') === OV_PLAIN &&
    vpaProspectFrom('tindale', 'hello@venueplay.com.au') === OV_PLAIN && vpaProspectFrom('Deanna Smith', 'deanna@venueplay.com.au') === 'Deanna at venueplay <hello@send.venueplay.com.au>' &&
    vpaProspectFrom('Harry Finch', 'harry@venueplay.com.au') === 'Harry at venueplay <hello@send.venueplay.com.au>',
    [vpaProspectFrom('Tindale', 'hello@venueplay.com.au'), vpaProspectFrom('Harry Dean', 'harry@venueplay.com.au'), vpaProspectFrom('Deanna Smith', 'deanna@venueplay.com.au')]);
  var OE = await ovCase({ manager: OV_H, signs: 'Harry Finch', setupBy: ['Kayla Prentice', 'kayla@venueplay.com.au'], failRead: true });
  check('4h the Worker CANNOT read the manager (rare failure), the Mac signs "Harry Finch" from its synced file: all five plain, never the setup\'s "Kayla at venueplay"',
    OE.allSent && OE.same && OE.froms[0] === OV_PLAIN, ovSaw(OE));
  var OE2 = await ovCase({ manager: OV_H, signs: 'Kayla Prentice', setupBy: ['Kayla Prentice', 'kayla@venueplay.com.au'], failRead: true });
  check('4h failed read, the Mac signs "Kayla Prentice" (its file had no manager): all five plain too (a fallback name may not be the real manager)',
    OE2.allSent && OE2.same && OE2.froms[0] === OV_PLAIN, ovSaw(OE2));
  check('4h vpaProspectVoice flags a failed manager read (amUnread) and keeps its fallback From for the other emails (unchanged for them)',
    await (async function () { FAIL = { 'vp_account_managers:GET': 50 }; try { var vv = await vpaProspectVoice(ENV, OE2.day3.venue); return vv.amUnread === true && vv.from === 'Kayla at venueplay <hello@send.venueplay.com.au>'; } finally { FAIL = {}; } })());
  check('4h vpaProcessFrom: Dean signs / failed read / no voice / the team / someone else = plain; the same person (any case) = the voice',
    vpaProcessFrom({ from: 'Harry at venueplay <hello@send.venueplay.com.au>', name: 'Harry' }, ovSig(OV_W.day6, 'harry finch'), false) === 'Harry at venueplay <hello@send.venueplay.com.au>' &&
    vpaProcessFrom({ from: 'Harry at venueplay <hello@send.venueplay.com.au>', name: 'Harry' }, ovSig(OV_W.day6, 'Harry Finch'), true) === OV_PLAIN &&
    vpaProcessFrom({ from: 'Harry at venueplay <hello@send.venueplay.com.au>', name: 'Harry', amUnread: true }, ovSig(OV_W.day6, 'Harry Finch'), false) === OV_PLAIN &&
    vpaProcessFrom({ from: OV_PLAIN, name: null }, ovSig(OV_W.day6, 'Harry Finch'), false) === OV_PLAIN &&
    vpaProcessFrom({ from: 'Harry at venueplay <hello@send.venueplay.com.au>', name: 'Harry' }, ovSig(OV_W.day6, 'team'), false) === OV_PLAIN &&
    vpaProcessFrom({ from: 'Harry at venueplay <hello@send.venueplay.com.au>', name: 'Harry' }, ovSig(OV_W.day6, 'Kayla Prentice'), false) === OV_PLAIN &&
    vpaProcessFrom(null, '', false) === OV_PLAIN);
  /* Switch OFF: the nudge route's day 3 is exactly as before new-14 (a failed read with the Mac signing the setup's sender keeps that sender). */
  delete ENV.VPA_PROSPECT_PROCESS;
  at(OV_NOW - 3 * 86400000); var OO = await prospect({ name: 'Lunatic Hotel & Motel', first_name: 'Nicole', postcode: '4399' }, null, null); at(OV_NOW); OO.row().created_at = new Date(OV_NOW - 3 * 86400000 - 3600000).toISOString();
  ovSetupAt(OO.v.id, OV_NOW - 3 * 86400000 - 3600000);
  DB.vp_account_managers.push({ venue_id: OO.v.id, manager_kind: 'sender', manager_id: OV_H, changed_label: 'Dean', changed_at: '2026-12-03T00:00:00Z' });
  DB.vp_admin_audit.push({ id: 'ovoff', action: 'prospect_set_up', target: 'venue:' + OO.v.id, detail: { sender_name: 'Kayla Prentice', sender_email: 'kayla@venueplay.com.au' }, created_at: new Date(OV_NOW + 3600000).toISOString() });   // newer than HQ's own setup row (no sender), so the voice reads Kayla
  var oo0 = sent.length; FAIL = { 'vp_account_managers:GET': 50 };
  var oor; try { oor = await call('/autopilot/prospect/nudge', { venue_id: OO.v.id, step: 'day3', subject: OV_SUBJ.day3, text: ovSig(OV_W.day3, 'Kayla Prentice').replace("Don't want these emails? {stop}", "Don't want these reminders? {stop}"), venue: 'Lunatic Hotel & Motel' }, AP); } finally { FAIL = {}; }
  check('4h switch OFF: the day-3 nudge is unchanged (failed read, the Mac signs the setup\'s Kayla: From "Kayla at venueplay" as before new-14)',
    oor.status === 200 && sent.length === oo0 + 1 && sent[sent.length - 1].from === 'Kayla at venueplay <hello@send.venueplay.com.au>', [oor, (sent[sent.length - 1] || {}).from]);
  var offNever = [];
  for (var onv = 0; onv < 2; onv++) {
    var onSt = ['day30', 'day60'][onv];
    at(OV_NOW - OV_AGE[onSt] * 86400000); var ON = await prospect({ name: 'Lunatic Hotel & Motel', first_name: 'Nicole', postcode: String(4390 + onv) }, null, null); at(OV_NOW); ON.row().created_at = new Date(OV_NOW - OV_AGE[onSt] * 86400000 - 3600000).toISOString();
    DB.vp_account_managers.push({ venue_id: ON.v.id, manager_kind: 'sender', manager_id: OV_H, changed_label: 'Dean', changed_at: '2026-12-03T00:00:00Z' });
    var on0 = sent.length, onr = await call('/autopilot/prospect/nudge', { venue_id: ON.v.id, step: onSt, subject: OV_SUBJ[onSt], text: ovSig(OV_W[onSt], 'team'), venue: 'Lunatic Hotel & Motel' }, AP);
    offNever.push({ step: onSt, status: onr.status, sent: sent.length - on0, body: onr.body });
  }
  check('4h switch OFF: day 30 and day 60 through the nudge route are exactly as on the base (the process steps are not offered: 404, nothing sent)',
    offNever.length === 2 && offNever.every(function (x) { return x.status === 404 && x.sent === 0; }), offNever);
  unpin(); delete ENV.VPA_PROSPECT_PROCESS;

  if (badCount()) throw new Error('prospect process: ' + badCount() + ' of ' + ran + ' failed');
  print(''); print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
