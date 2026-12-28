/* A11-M2 (audit 28 Dec 2026, builds/audit-28dec/A11-billing-r1.md): A PROSPECT'S FREE MONTH ENDS AT 11:59:59pm BRISBANE, BUT
   THE PAUSE COMES IN THE VENUE'S OWN EARLY MORNING AND NEVER WITH A GAME OPEN.

   The fault: vpaProspectReminderSweep paused a no-card prospect at the first hourly tick after free_month_ends_at
   (11:59:59pm Brisbane on day 30), which is 9:59:59pm in Perth: a WA trivia night on its last free evening was cut mid-game
   (answers refused, host controls refused). The fix (the cancel rule of the game Worker's sweepEndingVenues): not before the
   first 3am on the venue's own clock after the end, and never while a session is open there (lobby, running or paused, not
   ended); the next tick tries again. free_month_ends_at, and every date the venue is shown, stay as they were.

   RUNS the real billing Worker (tools/rig-billing-worker.js): the real /admin/prospect set-up (postcode -> state, clock), the
   real hourly sweep walked tick by tick on the hour (UTC, as the cron runs), and the real /account/card-link answer. Fixed
   clocks only. Perth, Brisbane, Sydney (daylight saving) and Adelaide (+10:30) venues, all first signed in Wed 2 Dec 2026.

   Run from the repo root:  jsc tools/test-free-month-local-end-a11m2.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }
var __rnd = 7;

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
if (typeof AbortController === 'undefined') { AbortController = function () { this.signal = {}; this.abort = function () {}; }; }
if (typeof setTimeout === 'undefined') { setTimeout = function () { return 0; }; clearTimeout = function () {}; }

/* Auth logins made by email (a prospect's owner login), as test-offer-grace.js answers them; everything else is the rig's. */
var AUTH = [];
var rigFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(JSON.stringify(body)); } }); }
  if (u.indexOf('/auth/v1/admin/users') !== -1) {
    var one = /\/auth\/v1\/admin\/users\/([0-9a-fA-F-]{36})/.exec(u);
    if (method === 'POST') { var b = JSON.parse(opts.body); var nu = { id: newId(), email: b.email || '', phone: b.phone ? b.phone.replace('+', '') : '' }; AUTH.push(nu); return RS(200, nu); }
    if (one) { var hit = AUTH.filter(function (x) { return x.id === one[1]; })[0]; return hit ? RS(200, hit) : RS(404, {}); }
    return RS(200, { users: AUTH });
  }
  return rigFetch(url, opts);
};
function U(nn) { return '53000000-0000-4000-8000-' + ('000000000000' + nn).slice(-12); }
var ADMIN = U(9);
ENV.CARD_LINK_SECRET = 'card-link-secret-for-tests-only-0123456789';
function world() {
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; AUTH = [];
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }];
  DB.vp_venues = []; DB.venueplay_founding = []; DB.vp_venue_staff = []; DB.vp_admin_audit = []; DB.vp_venue_settings = []; DB.vp_screens = []; DB.vp_venue_screen = [];
  DB.vp_signin_links = []; DB.vp_prospect_welcomes = []; DB.vp_prospects = []; DB.vp_sessions = []; DB.vp_help_tickets = [];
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
var AS = function (who, venue) { var h = { Authorization: 'Bearer ' + who }; if (venue) h['X-VP-Venue'] = venue; return h; };
var NTH = 0;
/* No "Hotel", "Club" or "RSL" in the names: the name alone cannot say club or pub, so only the venue row can. */
async function prospect(name, entity) {
  NTH++;
  var r = await call('/admin/prospect', { name: name, first_name: 'Sam', email: 'sam' + NTH + '@sunsetdeck.example', postcode: '4000', entity_type: entity || 'for_profit', send_welcome: false }, AS(ADMIN));
  if (r.status !== 200) throw new Error('setup failed ' + JSON.stringify(r.body));
  var v = DB.vp_venues.filter(function (x) { return x.id === r.body.venue.id; })[0];
  var st = DB.vp_venue_staff.filter(function (x) { return x.venue_id === v.id; })[0];
  if (!v.status) v.status = 'active'; if (!('suspended_reason' in v)) v.suspended_reason = null;
  var pr = DB.vp_prospects.filter(function (p) { return p.venue_id === v.id; })[0];
  ['first_signin_at', 'free_month_ends_at', 'card_choice', 'card_choice_at', 'paused_at', 'cancelled_at'].forEach(function (k) { if (!(k in pr)) pr[k] = null; });
  if (!('offer_rate' in pr)) pr.offer_rate = null; if (!('reminders_sent' in pr)) pr.reminders_sent = [];
  var tk = await call('/account/compliance-accept', { venue_id: v.id, accepted: true, by: 'Sam' }, AS(st.auth_user_id, v.id));
  if (tk.status !== 200) throw new Error('terms tick failed ' + JSON.stringify(tk.body));
  return { v: v, login: st.auth_user_id, row: function () { return DB.vp_prospects.filter(function (p) { return p.venue_id === v.id; })[0]; },
    founding: function () { return DB.venueplay_founding.filter(function (f) { return f.id === v.founding_id; })[0]; } };
}
function bne(y, mo, d, h, mi) { return Date.UTC(y, mo - 1, d, h - 10, mi || 0); }
function withClock(ms, fn) { var real = Date.now; Date.now = function () { return ms; }; return Promise.resolve().then(fn).then(function (r) { Date.now = real; return r; }, function (e) { Date.now = real; throw e; }); }
var H = 3600000;
var FIRST = Date.UTC(2026, 11, 2, 11, 0, 0);        // 7pm Perth, 9pm Brisbane, Wed 2 Dec 2026 (the audit probe)
var END = vpaFreeMonthEnd(FIRST);                    // 2027-01-01T13:59:59Z: 11:59:59pm Brisbane Fri 1 Jan
function iso(ms) { return new Date(ms).toISOString(); }
function utc(y, mo, d, h, mi) { return Date.UTC(y, mo - 1, d, h, mi || 0); }
async function signedIn(name, postcode) {
  ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  var P = await prospect(name);
  P.v.postcode = postcode;   // the venue's own clock comes from its row
  P.v.au_state = vpaStateFromPostcode(postcode); P.v.timezone = vpaTimezoneFromPostcode(postcode);
  P.row().first_signin_at = iso(FIRST); P.row().free_month_ends_at = iso(END);
  P.row().offer_rate = 2.5; P.row().reminders_sent = [3, 23, 30];   // warned, so no HQ hold
  ENV.FOUNDING_CODES = '';
  return P;
}
/* Hourly ticks on the hour, as the cron. Returns the first tick that paused P (ms) or null. */
async function walkUntilPaused(P, fromMs, toMs) {
  for (var t = fromMs; t <= toMs; t += H) {
    await withClock(t, function () { return vpaProspectReminderSweep(ENV, t); });
    if (P.row().paused_at) return t;
  }
  return null;
}
function localWall(ms, tz) { return new Intl.DateTimeFormat('en-AU', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms)); }

(async function () {
  section('1. The helper: the first 3am on the venue\'s own clock after the end');
  check('the end itself is unchanged: 11:59:59pm Brisbane on Fri 1 Jan (2027-01-01T13:59:59Z)', iso(END) === '2027-01-01T13:59:59.000Z', iso(END));
  check('Perth: 3am Sat 2 Jan Perth (19:00Z), not 9:59pm Fri', vpaProspectPauseFromMs(END, 'Australia/Perth') === utc(2027, 1, 1, 19), iso(vpaProspectPauseFromMs(END, 'Australia/Perth')));
  check('Brisbane: 3am Sat 2 Jan Brisbane (17:00Z)', vpaProspectPauseFromMs(END, 'Australia/Brisbane') === utc(2027, 1, 1, 17), iso(vpaProspectPauseFromMs(END, 'Australia/Brisbane')));
  check('Sydney in daylight saving: 3am Sat 2 Jan Sydney (16:00Z), though the end is already 12:59am there', vpaProspectPauseFromMs(END, 'Australia/Sydney') === utc(2027, 1, 1, 16), iso(vpaProspectPauseFromMs(END, 'Australia/Sydney')));
  check('Adelaide (+10:30): 3am Sat 2 Jan Adelaide (16:30Z)', vpaProspectPauseFromMs(END, 'Australia/Adelaide') === utc(2027, 1, 1, 16, 30), iso(vpaProspectPauseFromMs(END, 'Australia/Adelaide')));
  check('an end AT 3am local moves to the next 3am, never the same instant', vpaProspectPauseFromMs(utc(2027, 1, 1, 17), 'Australia/Brisbane') === utc(2027, 1, 2, 17));
  check('a zone that cannot be read is Brisbane\'s', vpaProspectPauseFromMs(END, 'Not/AZone') === utc(2027, 1, 1, 17), iso(vpaProspectPauseFromMs(END, 'Not/AZone')));
  var sydApr = vpaProspectPauseFromMs(utc(2027, 4, 3, 13, 59) + 59000, 'Australia/Sydney');   // the night daylight saving ends (Sun 4 Apr 2027)
  check('the night Sydney daylight saving ends: still 3am Sun 4 Apr Sydney (AEST, 17:00Z)', sydApr === utc(2027, 4, 3, 17), iso(sydApr));
  check('the venue\'s clock: timezone, else postcode, else state, else Brisbane',
    vpaProspectPauseTz({ timezone: 'Australia/Perth', postcode: '4000' }) === 'Australia/Perth' && vpaProspectPauseTz({ postcode: '6000' }) === 'Australia/Perth' &&
    vpaProspectPauseTz({ au_state: 'SA' }) === 'Australia/Adelaide' && vpaProspectPauseTz({}) === 'Australia/Brisbane');

  section('2. A Perth venue on its last free night (the audit scenario): plays to the end of its evening, paused at 3am Perth');
  world(); var W = await signedIn('Swan River Tavern', '6000');
  check('set up as a WA venue on Perth\'s clock', W.v.au_state === 'WA' && W.v.timezone === 'Australia/Perth', [W.v.au_state, W.v.timezone]);
  var nb = sent.length;
  var wAt = await walkUntilPaused(W, utc(2027, 1, 1, 12), utc(2027, 1, 2, 12));
  check('still on at the first tick after the end (14:00Z = 10pm Perth Fri 1 Jan): the trivia night is not cut', wAt === null || wAt > utc(2027, 1, 1, 14), wAt && iso(wAt));
  check('paused at the 3am Perth tick, Sat 2 Jan (19:00Z), suspended free_month_ended, paused_at = closed_at = that tick',
    wAt === utc(2027, 1, 1, 19) && W.v.status === 'suspended' && W.v.suspended_reason === 'free_month_ended' && W.row().paused_at === iso(wAt) && W.v.closed_at === iso(wAt), [wAt && iso(wAt), W.v.status, W.row().paused_at]);
  check('that is 3:00am on the venue\'s own clock', wAt && localWall(wAt, 'Australia/Perth') === '02/01/2027, 03:00', wAt && localWall(wAt, 'Australia/Perth'));
  check('audited once as prospect_paused', DB.vp_admin_audit.filter(function (a) { return a.action === 'prospect_paused' && a.target === 'venue:' + W.v.id; }).length === 1);
  check('nothing sent in the hours between the end and the pause', sent.length === nb, sent.slice(nb).map(function (m) { return m.subject; }));
  check('the stored end date is untouched (the offer grace and every date shown count from it)', W.row().free_month_ends_at === iso(END));

  section('3. Brisbane, Sydney (daylight saving) and Adelaide: each at the first tick from 3am on its own clock');
  var cases = [['Brisbane', '4000', 'Australia/Brisbane', utc(2027, 1, 1, 17)], ['Sydney', '2000', 'Australia/Sydney', utc(2027, 1, 1, 16)],
    ['Adelaide', '5000', 'Australia/Adelaide', utc(2027, 1, 1, 17)]];   // Adelaide 3am is 16:30Z; the next tick on the hour is 17:00Z (3:30am there)
  for (var i = 0; i < cases.length; i++) {
    world(); var C = await signedIn(cases[i][0] + ' Arms', cases[i][1]);
    var cAt = await walkUntilPaused(C, utc(2027, 1, 1, 12), utc(2027, 1, 2, 12));
    check(cases[i][0] + ': paused at ' + iso(cases[i][3]) + ' (' + (cases[i][3] ? localWall(cases[i][3], cases[i][2]) : '') + ' local), not at the first tick after the end',
      cAt === cases[i][3] && C.v.status === 'suspended' && C.v.suspended_reason === 'free_month_ended', [cAt && iso(cAt), C.v.timezone]);
  }

  section('4. A session open at 3am: the pause waits for the next tick, and comes once the night is closed');
  world(); var L = await signedIn('Late Night Hotel', '6000');
  DB.vp_sessions.push({ id: 'ses-live-1', venue_id: L.v.id, status: 'running', ended_at: null, is_demo: false, opened_at: iso(utc(2027, 1, 1, 11, 30)) });
  var r1 = await withClock(utc(2027, 1, 1, 19), function () { return vpaProspectReminderSweep(ENV, utc(2027, 1, 1, 19)); });
  check('a RUNNING session at the 3am Perth tick: still on, counted as pause_live, not paused', L.v.status === 'active' && !L.row().paused_at && (r1.pause_live || []).indexOf(L.v.id) !== -1, [L.v.status, r1.pause_live]);
  DB.vp_sessions[0].status = 'paused';
  await withClock(utc(2027, 1, 1, 20), function () { return vpaProspectReminderSweep(ENV, utc(2027, 1, 1, 20)); });
  check('a session on PAUSE (half time) at 4am: still on', L.v.status === 'active' && !L.row().paused_at);
  DB.vp_sessions[0].status = 'lobby';
  await withClock(utc(2027, 1, 1, 21), function () { return vpaProspectReminderSweep(ENV, utc(2027, 1, 1, 21)); });
  check('a LOBBY open at 5am: still on', L.v.status === 'active' && !L.row().paused_at);
  DB.vp_sessions[0].status = 'ended'; DB.vp_sessions[0].ended_at = iso(utc(2027, 1, 1, 21, 10));
  await withClock(utc(2027, 1, 1, 22), function () { return vpaProspectReminderSweep(ENV, utc(2027, 1, 1, 22)); });
  check('the session closed: the next tick (6am Perth) pauses it', L.v.status === 'suspended' && L.v.suspended_reason === 'free_month_ended' && L.row().paused_at === iso(utc(2027, 1, 1, 22)), [L.v.status, L.row().paused_at]);

  world(); var E = await signedIn('Quiet Night Hotel', '6000');
  DB.vp_sessions.push({ id: 'ses-old', venue_id: E.v.id, status: 'ended', ended_at: iso(utc(2027, 1, 1, 15)), is_demo: false });
  DB.vp_sessions.push({ id: 'ses-other', venue_id: 'another-venue', status: 'running', ended_at: null, is_demo: false });
  await withClock(utc(2027, 1, 1, 19), function () { return vpaProspectReminderSweep(ENV, utc(2027, 1, 1, 19)); });
  check('a session ENDED earlier, and one open at ANOTHER venue, do not hold it: paused at the 3am tick', E.v.status === 'suspended' && E.row().paused_at === iso(utc(2027, 1, 1, 19)), [E.v.status, E.row().paused_at]);

  world(); var F = await signedIn('Blip Hotel', '6000');
  FAIL['vp_sessions:GET'] = 1;
  await withClock(utc(2027, 1, 1, 19), function () { return vpaProspectReminderSweep(ENV, utc(2027, 1, 1, 19)); });
  check('the session read does not answer: not paused (never a pause on a read that did not answer)', F.v.status === 'active' && !F.row().paused_at, [F.v.status, F.row().paused_at]);
  await withClock(utc(2027, 1, 1, 20), function () { return vpaProspectReminderSweep(ENV, utc(2027, 1, 1, 20)); });
  check('and the next tick, read fine, pauses it', F.v.status === 'suspended' && F.row().paused_at === iso(utc(2027, 1, 1, 20)), [F.v.status, F.row().paused_at]);

  section('5. A tick missed: the first quiet tick after 3am still pauses (it does not wait a whole day)');
  world(); var M = await signedIn('Missed Run Hotel', '4000');
  await withClock(utc(2027, 1, 2, 4), function () { return vpaProspectReminderSweep(ENV, utc(2027, 1, 2, 4)); });   // 2pm Brisbane Sat 2 Jan
  check('a sweep at 2pm the next day pauses it at once', M.v.status === 'suspended' && M.row().paused_at === iso(utc(2027, 1, 2, 4)), [M.v.status, M.row().paused_at]);

  section('6. What the venue is shown stays true');
  world(); var S = await signedIn('Shown Dates Hotel', '6000');
  var link = await withClock(utc(2027, 1, 1, 14), function () { return call('/account/card-link', { venue_id: S.v.id }, AS(S.login, S.v.id)); });
  check('at 10pm Perth on its last night the account answer still says the month ends Fri 1 January (its last day, on its own clock too), and not paused',
    link.status === 200 && link.body.free_month_ends_at === iso(END) && /1 January/.test(String(link.body.ends_words || '')) && !link.body.paused, link.body);
  check('the last day named (1 Jan) is the venue\'s own last evening: the pause is on 2 Jan on its clock', localWall(vpaProspectPauseFromMs(END, 'Australia/Perth'), 'Australia/Perth').indexOf('02/01/2027') === 0);

  section('7. A free month CANCELLED part way (vpaProspectTrialSwitchOff): the same gate');
  function offAt(P) { return P.v.status === 'suspended' && P.v.suspended_reason === 'cancelled' ? P.v.closed_at : null; }
  async function walkUntilOff(P, fromMs, toMs) {
    for (var t = fromMs; t <= toMs; t += H) { await withClock(t, function () { return vpaProspectReminderSweep(ENV, t); }); if (offAt(P)) return t; }
    return null;
  }
  var xcases = [['Perth', '6000', utc(2027, 1, 1, 19)], ['Brisbane', '4000', utc(2027, 1, 1, 17)], ['Sydney', '2000', utc(2027, 1, 1, 16)], ['Adelaide', '5000', utc(2027, 1, 1, 17)]];
  for (var j = 0; j < xcases.length; j++) {
    world(); var X = await signedIn(xcases[j][0] + ' Cancelled Inn', xcases[j][1]);
    X.row().cancelled_at = iso(utc(2026, 12, 10, 1));
    var xAt = await walkUntilOff(X, utc(2027, 1, 1, 12), utc(2027, 1, 2, 12));
    check('cancelled, ' + xcases[j][0] + ': still on at the first tick after the end, switched off as cancelled at ' + iso(xcases[j][2]) + ' (from 3am on its own clock), closed_at that tick, audited once',
      xAt === xcases[j][2] && X.v.closed_at === iso(xAt) && DB.vp_admin_audit.filter(function (a) { return a.action === 'prospect_switched_off' && a.target === 'venue:' + X.v.id; }).length === 1,
      [xAt && iso(xAt), X.v.status, X.v.suspended_reason]);
  }
  world(); var XL = await signedIn('Cancelled Late Night', '6000');
  XL.row().cancelled_at = iso(utc(2026, 12, 10, 1));
  DB.vp_sessions.push({ id: 'ses-x', venue_id: XL.v.id, status: 'running', ended_at: null, is_demo: false });
  await withClock(utc(2027, 1, 1, 19), function () { return vpaProspectReminderSweep(ENV, utc(2027, 1, 1, 19)); });
  check('cancelled, a game RUNNING at the 3am Perth tick: still on', XL.v.status === 'active', XL.v.status);
  DB.vp_sessions[0].status = 'ended'; DB.vp_sessions[0].ended_at = iso(utc(2027, 1, 1, 19, 20));
  await withClock(utc(2027, 1, 1, 20), function () { return vpaProspectReminderSweep(ENV, utc(2027, 1, 1, 20)); });
  check('and switched off at the next tick once it ended', offAt(XL) === iso(utc(2027, 1, 1, 20)), [XL.v.status, XL.v.closed_at]);
  world(); var XF = await signedIn('Cancelled Blip', '4000');
  XF.row().cancelled_at = iso(utc(2026, 12, 10, 1));
  FAIL['vp_sessions:GET'] = 1;
  await withClock(utc(2027, 1, 1, 17), function () { return vpaProspectReminderSweep(ENV, utc(2027, 1, 1, 17)); });
  check('cancelled, the session read does not answer: still on, off at the next tick', XF.v.status === 'active', XF.v.status);
  await withClock(utc(2027, 1, 1, 18), function () { return vpaProspectReminderSweep(ENV, utc(2027, 1, 1, 18)); });
  check('cancelled: then off at the next tick', offAt(XF) === iso(utc(2027, 1, 1, 18)), [XF.v.status, XF.v.closed_at]);

  section('8. THE BACKSTOP (review M1): 30 hours after the END, nothing holds the pause any longer, and the audit says why');
  var BACK = END + 30 * H;   // 2027-01-02T19:59:59Z: 3:59am Perth Sun 3 Jan; the first on-the-hour tick is 20:00Z
  function auditOf(P, action) { var r = DB.vp_admin_audit.filter(function (a) { return a.action === action && a.target === 'venue:' + P.v.id; }); return r.length === 1 ? r[0] : null; }
  async function hourly(P, fromMs, toMs, doneFn) { for (var t = fromMs; t <= toMs; t += H) { await withClock(t, function () { return vpaProspectReminderSweep(ENV, t); }); if (doneFn(P)) return t; } return null; }
  world(); var K = await signedIn('Stuck Session Tavern', '6000');
  DB.vp_sessions.push({ id: 'ses-stuck', venue_id: K.v.id, status: 'running', ended_at: null, is_demo: false });
  var kAt = await hourly(K, utc(2027, 1, 1, 14), utc(2027, 1, 3, 2), function (P) { return !!P.row().paused_at; });
  check('a session row STUCK running: held at every tick up to 30h after the end, paused at the first tick past it (20:00Z, 4am Perth)', kAt === utc(2027, 1, 2, 20) && BACK < kAt && K.v.status === 'suspended' && K.v.suspended_reason === 'free_month_ended', kAt && iso(kAt));
  var ka = auditOf(K, 'prospect_paused');
  check('its audit row says backstop_session_open', !!ka && ka.detail && ka.detail.backstop === 'backstop_session_open', ka && ka.detail);
  world(); var N = await signedIn('Never Answers Tavern', '6000');
  FAIL['vp_sessions:GET'] = 1000;
  var nAt = await hourly(N, utc(2027, 1, 1, 14), utc(2027, 1, 3, 2), function (P) { return !!P.row().paused_at; });
  FAIL['vp_sessions:GET'] = 0;
  var na = auditOf(N, 'prospect_paused');
  check('a vp_sessions read that NEVER answers: paused at the same backstop tick, audited backstop_read_failed', nAt === utc(2027, 1, 2, 20) && !!na && na.detail.backstop === 'backstop_read_failed', [nAt && iso(nAt), na && na.detail]);
  world(); var Z = await signedIn('No Three Tavern', '6000');
  var realFrom = vpaProspectPauseFromMs; vpaProspectPauseFromMs = function () { return NaN; };
  var zAt = await hourly(Z, utc(2027, 1, 1, 14), utc(2027, 1, 3, 2), function (P) { return !!P.row().paused_at; });
  vpaProspectPauseFromMs = realFrom;
  var za = auditOf(Z, 'prospect_paused');
  check('a 3am that cannot be worked out (NaN): still paused at the backstop, measured from the end, audited backstop_no_3am', zAt === utc(2027, 1, 2, 20) && !!za && za.detail.backstop === 'backstop_no_3am', [zAt && iso(zAt), za && za.detail]);
  world(); var Q2 = await signedIn('Quiet Normal Tavern', '6000');
  await withClock(utc(2027, 1, 1, 19), function () { return vpaProspectReminderSweep(ENV, utc(2027, 1, 1, 19)); });
  var qa = auditOf(Q2, 'prospect_paused');
  check('a normal 3am pause carries no backstop mark', !!qa && !('backstop' in qa.detail && qa.detail.backstop), qa && qa.detail);
  world(); var KX = await signedIn('Stuck Cancelled Tavern', '6000');
  KX.row().cancelled_at = iso(utc(2026, 12, 10, 1));
  DB.vp_sessions.push({ id: 'ses-stuck-x', venue_id: KX.v.id, status: 'paused', ended_at: null, is_demo: false });
  var kxAt = await hourly(KX, utc(2027, 1, 1, 14), utc(2027, 1, 3, 2), function (P) { return P.v.status === 'suspended'; });
  var kxa = auditOf(KX, 'prospect_switched_off');
  check('cancelled, a session stuck open: switched off at the backstop tick, audited backstop_session_open', kxAt === utc(2027, 1, 2, 20) && KX.v.suspended_reason === 'cancelled' && !!kxa && kxa.detail.backstop === 'backstop_session_open', [kxAt && iso(kxAt), kxa && kxa.detail]);
  world(); var NX = await signedIn('Silent Cancelled Tavern', '6000');
  NX.row().cancelled_at = iso(utc(2026, 12, 10, 1));
  FAIL['vp_sessions:GET'] = 1000;
  var nxAt = await hourly(NX, utc(2027, 1, 1, 14), utc(2027, 1, 3, 2), function (P) { return P.v.status === 'suspended'; });
  FAIL['vp_sessions:GET'] = 0;
  var nxa = auditOf(NX, 'prospect_switched_off');
  check('cancelled, the read never answers: switched off at the backstop tick, audited backstop_read_failed', nxAt === utc(2027, 1, 2, 20) && !!nxa && nxa.detail.backstop === 'backstop_read_failed', [nxAt && iso(nxAt), nxa && nxa.detail]);

  section('9. THE BACKSTOP\'S HOURS (review N1): it fires only 3:00 to 10:59am on the venue\'s own clock (Brisbane\'s if that cannot be read)');
  check('the window: 3:00 and 10:59 Perth in, 2:59 and 11:00 Perth out',
    vpaBackstopHourOk(utc(2027, 1, 5, 19), 'Australia/Perth') && vpaBackstopHourOk(utc(2027, 1, 6, 2, 59), 'Australia/Perth') &&
    !vpaBackstopHourOk(utc(2027, 1, 5, 18, 59), 'Australia/Perth') && !vpaBackstopHourOk(utc(2027, 1, 6, 3), 'Australia/Perth'));
  world(); var E7 = await signedIn('Seven PM Tavern', '6000');
  var E1 = utc(2027, 1, 5, 5);   // an end set by hand at 1pm Perth Tue 5 Jan: + 30h is 7pm Perth Wed 6 Jan (11:00Z)
  E7.row().free_month_ends_at = iso(E1);
  DB.vp_sessions.push({ id: 'ses-7pm', venue_id: E7.v.id, status: 'running', ended_at: null, is_demo: false });
  var e7At = await hourly(E7, E1, E1 + 60 * H, function (P) { return !!P.row().paused_at; });
  check('a backstop due at 7pm local with a game running: NOT fired at 7pm, waits for 3am Perth the next day (2027-01-06T19:00Z)',
    e7At === utc(2027, 1, 6, 19) && E1 + 30 * H < e7At, e7At && iso(e7At));
  var e7a = auditOf(E7, 'prospect_paused');
  check('and then fires, audited backstop_session_open', !!e7a && e7a.detail.backstop === 'backstop_session_open', e7a && e7a.detail);
  world(); var IN = await signedIn('Inside Window Tavern', '4000');
  DB.vp_sessions.push({ id: 'ses-in', venue_id: IN.v.id, status: 'running', ended_at: null, is_demo: false });
  var inAt = await hourly(IN, utc(2027, 1, 1, 14), utc(2027, 1, 3, 2), function (P) { return !!P.row().paused_at; });
  check('a backstop that lands inside the window (6am Brisbane) fires at that tick', inAt === utc(2027, 1, 2, 20), inAt && iso(inAt));
  world(); var UZ = await signedIn('Unknown Clock Tavern', '4000');
  UZ.v.timezone = 'Not/AZone';
  var E2 = utc(2027, 1, 5, 10);   // + 30h = 2am Brisbane Thu 7 Jan (16:00Z)
  UZ.row().free_month_ends_at = iso(E2);
  var realFrom2 = vpaProspectPauseFromMs; vpaProspectPauseFromMs = function () { return NaN; };
  var uzAt = await hourly(UZ, E2, E2 + 60 * H, function (P) { return !!P.row().paused_at; });
  vpaProspectPauseFromMs = realFrom2;
  var uza = auditOf(UZ, 'prospect_paused');
  check('no 3am and a clock that cannot be read: Brisbane\'s window, so not at 2am Brisbane but at 3am (17:00Z), audited backstop_no_3am',
    uzAt === utc(2027, 1, 6, 17) && !!uza && uza.detail.backstop === 'backstop_no_3am', [uzAt && iso(uzAt), uza && uza.detail]);

  if (bad) throw new Error('free month local end (A11-M2): ' + bad + ' of ' + ran + ' failed');
  print(''); print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
