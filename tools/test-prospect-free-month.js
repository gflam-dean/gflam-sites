/* RE-PINNED to Dean's words (Dean via main INBOX 331, 12 Nov 2026): no "free" in any venue email. "Your first month is on us.
   It starts the first time you sign in", "your first month", and the welcome's slides line ends "...so you can have a play and
   see how the slides work in between your games. You can keep them on or swap them out." (INBOX 339, 12 Nov) Every changed pin is listed in ~/venue-enrich/reports/email-words-12nov/REPINS.md. */
/* A PROSPECT'S FREE MONTH, ITS CARD REMINDERS AND THE PAUSE, RUN AND NOT WORD-SEARCHED (Dean, 29 Oct 2026; migration 127).

   Dean's decisions: the free month starts at the FIRST SIGN-IN; with no card there are three reminders, day 3,
   day 23 and the day before it ends (day 29) (Dean, 30 Oct 2026; it was seven: 3, 10, 17, 24, 28, 29, 30), Dean's send
   window (7 Nov 2026): Monday to Friday, 9am to 12 noon and 2pm to 5pm in the venue's own local time (it was 8am to
   5pm Monday to Friday Brisbane); a card or a
   cancel stops them; with no card at the end the account PAUSES (games off, the TV keeps its ads) and the offer
   price it was set up on goes, so a card added after that is at the price of the day.

   Runs the REAL billing Worker (tools/rig-billing-worker.js) through its REAL router and its REAL hourly sweep,
   walked an hour at a time across a whole month, and the console's real holdWords:
     1. the reminder calendar: weekends moved (day 3 on to Monday, day 23 and day 30 back to Friday)
     2. /account/prospect-start: starts the month once, for the venue's owner or manager only, never View as
     3. a month with no card: every reminder once, on its day, inside the hours, the right words; then the pause
     4. the offer: held through the month after the offer closes; gone after the pause and its 5-day grace (card link
      and Checkout; the grace itself, day by day, is tools/test-offer-grace.js)
     5. a card stops everything; a card after the pause switches the venue back on
     6. cancel: the link asks first (a mail scanner cancels nobody), then switches off and stops the reminders
     7. a missed week sends one reminder, not a pile; a sign-in the guide never reported is found in Auth
     8. the pause screen says what happened, in the console's own holdWords
     9. THE SEND WINDOW (Dean, 7 Nov 2026, live fault): vpaSendAllowedAt, per state and across daylight saving; outside
        it a due reminder waits (never marked sent) and goes once in the next window; the pause is on time and sends
        nothing at night; the paused-venue card check sends nothing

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
  /* The owner ticks the Terms, as the console asks first: no card link before that (one-tap card review, 18 Nov 2026). */
  var tk = await call('/account/compliance-accept', { venue_id: v.id, accepted: true, by: 'Sam' }, AS(st.auth_user_id, v.id));
  if (tk.status !== 200) throw new Error('terms tick failed ' + JSON.stringify(tk.body));
  return { v: v, login: st.auth_user_id, row: function () { return DB.vp_prospects.filter(function (p) { return p.venue_id === v.id; })[0]; },
    founding: function () { return DB.venueplay_founding.filter(function (f) { return f.id === v.founding_id; })[0]; } };
}
function bne(y, mo, d, h, mi) { return Date.UTC(y, mo - 1, d, h - 10, mi || 0); }   // a Brisbane wall-clock time as epoch ms
function day(ms) { return vpaBneDay(ms); }
/* Reminders to the VENUE only: our own staff alerts ("venueplay · FYI: CANCELLED VENUE: <name> (free month)", INBOX 235) are not reminders. */
var REM = function () { return sent.filter(function (m) { return /first month|How is venueplay going/.test(m.subject || '') && !/^venueplay \u00b7 /.test(m.subject || ''); }); };
async function walk(fromMs, toMs, stepMs) { var out = []; for (var t = fromMs; t <= toMs; t += (stepMs || 3600000)) { var before = sent.length; await vpaProspectReminderSweep(ENV, t); for (var i = before; i < sent.length; i++) out.push({ at: t, msg: sent[i] }); } return out; }

(async function () {
  section('1. The reminder calendar, from the first sign-in');
  var plan = vpaReminderPlan(bne(2026, 11, 2, 10, 0)).map(function (r) { return r.day + '@' + r.date; }).join(' ');
  check('first sign-in Mon 2 Nov: three reminders and no more: 3 Thu 5 Nov, 23 Wed 25 Nov (a week before the end), 30 Wed 2 Dec (the last day)',
    plan === '3@2026-11-05 23@2026-11-25 30@2026-12-02', plan);
  check('the free month ends 11:59:59pm Brisbane on Wed 2 Dec', new Date(vpaFreeMonthEnd(bne(2026, 11, 2, 10, 0))).toISOString() === '2026-12-02T13:59:59.000Z', new Date(vpaFreeMonthEnd(bne(2026, 11, 2, 10, 0))).toISOString());
  plan = vpaReminderPlan(bne(2026, 11, 5, 21, 0)).map(function (r) { return r.day + '@' + r.date; }).join(' ');
  check('first sign-in Thu 5 Nov: day 3 is a Sunday, so Monday 9 Nov; day 23 is a Saturday, so the Friday before (27 Nov); day 30 is a Saturday, so Friday 4 Dec',
    plan === '3@2026-11-09 23@2026-11-27 30@2026-12-04', plan);
  plan = vpaReminderPlan(bne(2026, 11, 6, 9, 0)).map(function (r) { return r.day + '@' + r.date; }).join(' ');
  check('first sign-in Fri 6 Nov: day 23 and day 30 are Sundays, so each goes the Friday before (27 Nov, 4 Dec), ahead of the pause',
    plan === '3@2026-11-09 23@2026-11-27 30@2026-12-04', plan);

  section('2. The month starts at the first sign-in, once, and only for the venue');
  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  var A = await prospect({});
  check('set up while the offer is open: no rate is decided yet (it is decided at the first sign-in, Dean 7 Nov 2026), and no month has started', A.row().offer_rate == null && !A.row().first_signin_at, A.row());
  var va = await call('/account/prospect-start', { venue_id: A.v.id }, AS(ADMIN, A.v.id));
  check('HQ View as never starts anybody\'s month', va.status === 200 && va.body.view_as === true && !A.row().first_signin_at, va.body);
  var t0 = Date.now();
  var st = await call('/account/prospect-start', { venue_id: A.v.id }, AS(A.login, A.v.id));
  var first = A.row().first_signin_at;
  check('their own sign-in starts it now, and says when it ends', st.status === 200 && st.body.prospect === true && Math.abs(Date.parse(first) - t0) < 5000 &&
    A.row().free_month_ends_at === new Date(vpaFreeMonthEnd(Date.parse(first))).toISOString() && typeof st.body.ends_words === 'string', st.body);
  await call('/account/prospect-start', { venue_id: A.v.id }, AS(A.login, A.v.id));
  check('a second sign-in changes nothing', A.row().first_signin_at === first);
  /* Two devices signing in at once: both read the row before either wrote. The second write must not move
     the start the first one set (the database only takes it while first_signin_at is still empty). */
  var stale = {}; for (var sk in A.row()) stale[sk] = A.row()[sk]; stale.first_signin_at = null;
  await vpaProspectStartMonth(ENV, stale, Date.parse(first) + 3 * 86400000);
  check('two sign-ins at once: the later one never moves the start the first one set', A.row().first_signin_at === first &&
    A.row().free_month_ends_at === new Date(vpaFreeMonthEnd(Date.parse(first))).toISOString(), A.row());
  var B = await prospect({});
  var other = await call('/account/prospect-start', { venue_id: B.v.id }, AS(A.login, A.v.id));
  check('another venue\'s month cannot be started from this login', other.status === 400 && !B.row().first_signin_at, other);
  var ch = await call('/account/card-choice', { venue_id: A.v.id, choice: 'later' }, AS(A.login, A.v.id));
  check('Later is recorded', ch.status === 200 && A.row().card_choice === 'later' && !!A.row().card_choice_at, A.row());

  section('3. A whole month with no card, an hour at a time');
  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  var C = await prospect({ name: 'Walk The Month Hotel' });
  var start = bne(2026, 11, 2, 10, 0);
  C.row().first_signin_at = new Date(start).toISOString(); C.row().free_month_ends_at = new Date(vpaFreeMonthEnd(start)).toISOString(); C.row().offer_rate = ENV.FOUNDING_CODES ? 2.5 : null;   /* a first sign-in while the offer is open (7 Nov 2026: decided at the sign-in) */
  ENV.FOUNDING_CODES = '';   // the November offer closes during their month
  var got = await walk(start, bne(2026, 12, 2, 16, 0));
  var days = got.map(function (g) { return day(g.at); }).join(' ');
  check('three reminders, one on each planned day: 5 Nov, 25 Nov, 2 Dec, the last day itself (none on 12, 19, 26, 30 Nov or 1 Dec; Dean, 5 Nov 2026 ~7pm)', days === '2026-11-05 2026-11-25 2026-12-02', days);
  check('every one went inside the send window: Monday to Friday, 9 to 12 or 2 to 5, Brisbane (a Queensland venue)', got.every(function (g) { var d = new Date(g.at + 36e6), h = d.getUTCHours(); return d.getUTCDay() >= 1 && d.getUTCDay() <= 5 && ((h >= 9 && h < 12) || (h >= 14 && h < 17)); }), got.map(function (g) { return new Date(g.at + 36e6).toISOString(); }));
  check('each to their email, from and replying to hello@ (never Dean), signed by the venueplay team, with a text part', got.every(function (g) { return g.msg.to[0] === C.row().email && g.msg.from === 'venueplay <hello@send.venueplay.com.au>' && g.msg.reply_to === 'hello@venueplay.com.au' && /Cheers, the venueplay team venueplay\.com\.au/.test(g.msg.text.replace(/\s+/g, ' ')) && !/Dean/.test(g.msg.text) && typeof g.msg.text === 'string' && g.msg.text.length > 200; }));
  check('each reminder carries the one-click List-Unsubscribe (the onboarding /stop/ link, 23 Nov 2026, not the cold list; the link ONLY, no mailto to the help desk) and List-Unsubscribe-Post (INBOX 414)', got.length === 3 && got.every(function (g) { var h = g.msg.headers || {}; return /^<https:\/\/api\.venueplay\.com\.au\/stop\/[0-9a-f]{48}>$/.test(h['List-Unsubscribe'] || '') && h['List-Unsubscribe-Post'] === 'List-Unsubscribe=One-Click'; }), got.map(function (g) { return g.msg.headers; }));
  var early = got[0].msg, mid23 = got[1] && got[1].msg, last = got[2] && got[2].msg;
  check('day 3: friendly, the end date, the card not charged until then, Add my card and Cancel', /Your first month at Walk The Month Hotel runs until Wed 2 December\. Whenever suits, you can add your card, and it won't be charged until your first month ends\./.test(early.text) &&
    /Add my card \(https:\/\/www\.venueplay\.com\.au\/add-card\?f=/.test(early.text) && /Cancel, it's not for us \(https:\/\/www\.venueplay\.com\.au\/prospect\/cancel\/\?f=/.test(early.text) && !/workers\.dev/.test(early.html + early.text), early.text.slice(0, 900));
  /* One week out (Dean, 5 Nov 2026 rounds 5 to 7): "One week left", the end date, their free month in numbers (here,
     none: it never ran a game, so the gentle first-night version with the sign-in button), "Would you like to keep it
     going? Add your card." and plainly what a pause does. Nothing about when we charge; no 5-day grace yet. */
  var wk = mid23 && mid23.text.replace(/\s+/g, ' ');
  check('day 23, a week before the end: "One week left of your first month", ends on Wed 2 December, the first-night line and its sign-in button, then "Would you like to keep it going? Add your card."',
    !!wk && /One week left of your first month/.test(wk) && /ends on Wed 2 December\./.test(wk) && /You haven't had your first night yet, and there's still time\./.test(wk) && /Open your venueplay \(https:\/\/www\.venueplay\.com\.au\/app\)/.test(wk) &&
    /Would you like to keep it going\? Add your card\./.test(wk) && /If there's no card by then Your account pauses: your games switch off and your TV keeps showing your ads\. Nothing is lost, and adding a card switches it all back on\. You started your first month in time for \$2\.50 a player\./.test(wk) && !/5 days|We keep your paused account/.test(wk), wk && wk.slice(0, 1200));
  var ld = last && last.text.replace(/\s+/g, ' ');
  check('the last day: "Today is the last day of your first month", "We\'d be sad to see you go.", it pauses tonight and the $2.50 offer ends, and what we keep for them, then Add my card',
    !!ld && /Today is the last day of your first month/.test(ld) && /We'd be sad to see you go\./.test(ld) && /If there's no card by tonight Your account pauses tonight: your games switch off and your TV keeps showing your ads\. Nothing is lost, and adding a card switches it all back on\. You started your first month in time for \$2\.50 a player\./.test(ld) &&
    /Here's what we keep for you if you come back: .*Your members list .*Your ad slides .*Your raffle and members draw history .*Your billing page, ready for your card .*Add my card/.test(ld) && /^Last day of your first month at Walk The Month Hotel$/.test(last.subject), ld && ld.slice(0, 1400));
  check('no em dash, no "about" on a price, no urgency words', got.every(function (g) { return !/[—–]/.test(g.msg.text) && !/about \$/.test(g.msg.text) && !/hurry|act now|last chance|don't miss/i.test(g.msg.text); }));
  check('all three are recorded, so a restart sends none of them again', JSON.stringify(C.row().reminders_sent) === '[3,23,30]', C.row().reminders_sent);
  var mid = REM().length; await walk(bne(2026, 11, 26, 9, 0), bne(2026, 11, 26, 16, 0));
  check('running the same day again sends nothing', REM().length === mid);
  var realNow0 = Date.now; Date.now = function () { return bne(2026, 12, 2, 12, 0); };   // a fixed clock: the price reads it
  var lr = await call('/account/card-link', { venue_id: C.v.id }, AS(C.login, C.v.id));
  Date.now = realNow0;
  check('before the pause, with the November offer closed: their card is still added at the $2.50 they were set up on', lr.status === 200 && lr.body.rate === 2.5 && !lr.body.paused, lr.body);
  check('still on: no pause on Wed 2 Dec at noon', C.v.status === 'active' && !C.row().paused_at);
  await walk(bne(2026, 12, 2, 23, 0), bne(2026, 12, 3, 3, 0));   // A11-M2: the pause comes from 3am on the venue's own clock
  check('after 11:59:59pm on day 30 with no card, at the 3am sweep: PAUSED (suspended, free_month_ended), recorded and audited', C.v.status === 'suspended' && C.v.suspended_reason === 'free_month_ended' && !!C.row().paused_at &&
    DB.vp_admin_audit.some(function (a) { return a.action === 'prospect_paused' && a.target === 'venue:' + C.v.id; }), [C.v.status, C.v.suspended_reason]);
  /* THE 90-DAY CLOCK (Dean, 5 Nov 2026, INBOX item 33): a paused prospect has left, so the pause stamps closed_at
     and the nightly retention sweep clears its player details 90 days later, like every other way of leaving. */
  check('the pause starts the 90-day clock: closed_at is the moment of the pause', !!C.v.closed_at && C.v.closed_at === C.row().paused_at, [C.v.closed_at, C.row().paused_at]);
  /* THE 5-DAY OFFER GRACE (10 Nov 2026): the offer now holds to 11:59pm Brisbane on Mon 7 Dec, so "gone" is asked
     on day 6, Tue 8 Dec, at a FIXED clock (never the real one: the card-add reads Date.now). tools/test-offer-grace.js
     walks every day of it. */
  var realNow = Date.now; Date.now = function () { return bne(2026, 12, 8, 9, 0); };
  var lr2 = await call('/account/card-link', { venue_id: C.v.id }, AS(C.login, C.v.id));
  check('after the pause and its 5-day grace the offer has gone: their card is added at $3.00', lr2.body.rate === 3 && lr2.body.paused === true && !lr2.body.offer_grace, lr2.body);
  stripeCalls.length = 0;
  var tok = await vpaCardToken(ENV, C.v.founding_id);
  await vpaAddCardRedirect({ url: 'https://api.example/add-card?f=' + C.v.founding_id + '&t=' + tok, method: 'GET', headers: { get: function () { return null; } } }, ENV);
  Date.now = realNow;
  var co = (stripeCalls[0] || {}).body || '';
  check('Checkout after the pause and its grace: the standard price, and no free month left (no trial)', /line_items%5B0%5D%5Bprice%5D=price_S_M/.test(co) && !/trial_end/.test(co), co.slice(0, 400));
  var n = REM().length; await walk(bne(2026, 12, 3, 8, 0), bne(2026, 12, 10, 16, 0));
  check('nothing more is sent once it is paused', REM().length === n);
  await vpaProspectCardAdded(ENV, C.v.founding_id);
  check('a card after the pause stops the 90-day clock (closed_at cleared), the same as every other way back on', C.v.closed_at === null, C.v.closed_at);
  check('a card after the pause switches it straight back on, audited', C.v.status === 'active' && C.v.suspended_reason === null && DB.vp_admin_audit.some(function (a) { return a.action === 'prospect_unpaused'; }), [C.v.status, C.v.suspended_reason]);

  section('3b. A last day on a weekend is told on the Friday, first thing, and says "ends this Sunday" (Dean, 9 Nov 2026)');
  check('the words: a Sunday end told on the Friday reads "this Sunday, 13 December"', vpaEndsWhen(vpaFreeMonthEnd(bne(2026, 11, 13, 10, 0)), '2026-12-11') === 'this Sunday, 13 December', vpaEndsWhen(vpaFreeMonthEnd(bne(2026, 11, 13, 10, 0)), '2026-12-11'));
  check('a Saturday end told on the Friday reads "this Saturday, 12 December"', vpaEndsWhen(vpaFreeMonthEnd(bne(2026, 11, 12, 10, 0)), '2026-12-11') === 'this Saturday, 12 December');
  check('a weekday end keeps its date ("on Wed 2 December"): no "this" for a Wednesday', vpaEndsWhen(vpaFreeMonthEnd(bne(2026, 11, 2, 10, 0)), '2026-12-01') === '');
  check('a Sunday end a week away is not "this Sunday"', vpaEndsWhen(vpaFreeMonthEnd(bne(2026, 11, 13, 10, 0)), '2026-12-04') === '');
  var wk = [['Sunday', bne(2026, 11, 13, 10, 0), 'this Sunday, 13 December', '3 days left'], ['Saturday', bne(2026, 11, 12, 10, 0), 'this Saturday, 12 December', '2 days left']];
  for (var wi = 0; wi < wk.length; wi++) {
    world();
    var W = await prospect({ name: 'Weekend End Hotel ' + wi });
    var ws = wk[wi][1];
    W.row().first_signin_at = new Date(ws).toISOString(); W.row().free_month_ends_at = new Date(vpaFreeMonthEnd(ws)).toISOString();
    W.row().reminders_sent = [3, 23];   // day 3 and day 23 have gone; only the last one is left
    var wg = await walk(bne(2026, 12, 10, 0, 0), bne(2026, 12, 13, 23, 0));
    var wl = wg[wg.length - 1];
    check('a free month ending on a ' + wk[wi][0] + ': the last reminder goes on Friday 11 Dec at 9am Brisbane, the first hour of the window, and nothing goes that weekend',
      wg.length === 1 && day(wl.at) === '2026-12-11' && wl.at === bne(2026, 12, 11, 9, 0), wg.map(function (g) { return new Date(g.at + 36e6).toISOString(); }));
    check('its subject says it ends ' + wk[wi][2] + ' (Dean: "saying it ends that day of the weekend")', !!wl && wl.msg.subject === 'Your first month at Weekend End Hotel ' + wi + ' ends ' + wk[wi][2], wl && wl.msg.subject);
    check('and so does the email: "ends ' + wk[wi][2] + '", "' + wk[wi][3] + ' of your first month", never "ends tonight"', !!wl && wl.msg.text.indexOf('Weekend End Hotel ' + wi + ' ends ' + wk[wi][2] + '. If you') !== -1 && wl.msg.text.indexOf(wk[wi][3] + ' of your first month') !== -1 && !/ends tonight|ends on this/.test(wl.msg.text), wl && wl.msg.text.slice(0, 600));
  }

  section('4. During the month, Checkout keeps the offer and charges nothing until the month ends');
  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  var D = await prospect({});
  var ds = Date.now() - 5 * 86400000;
  D.row().first_signin_at = new Date(ds).toISOString(); D.row().free_month_ends_at = new Date(vpaFreeMonthEnd(ds)).toISOString(); D.row().offer_rate = ENV.FOUNDING_CODES ? 2.5 : null;   /* a first sign-in while the offer is open (7 Nov 2026: decided at the sign-in) */
  ENV.FOUNDING_CODES = '';
  stripeCalls.length = 0;
  var tk = await vpaCardToken(ENV, D.v.founding_id);
  await vpaAddCardRedirect({ url: 'https://api.example/add-card?f=' + D.v.founding_id + '&t=' + tk, method: 'GET', headers: { get: function () { return null; } } }, ENV);
  var cb = (stripeCalls[0] || {}).body || '';
  var trial = /subscription_data%5Btrial_end%5D=(\d+)/.exec(cb);
  check('the offer price it was set up on, though the offer has closed', /line_items%5B0%5D%5Bprice%5D=price_F_M/.test(cb), cb.slice(0, 300));
  check('first charged when their free month ends (day 30 from the first sign-in), not 30 days from today', trial && Math.abs(parseInt(trial[1], 10) - Math.floor(Date.parse(D.row().free_month_ends_at) / 1000)) <= 1, trial && trial[1]);

  section('5. A card stops the reminders and the pause');
  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  var E = await prospect({});
  var es = bne(2026, 11, 2, 10, 0);
  E.row().first_signin_at = new Date(es).toISOString(); E.row().free_month_ends_at = new Date(vpaFreeMonthEnd(es)).toISOString(); E.row().offer_rate = ENV.FOUNDING_CODES ? 2.5 : null;   /* a first sign-in while the offer is open (7 Nov 2026: decided at the sign-in) */
  await walk(es, bne(2026, 11, 13, 12, 0));
  check('one reminder by 13 Nov (day 3)', REM().length === 1, REM().length);
  E.founding().stripe_subscription_id = 'sub_on_day_11';
  await walk(bne(2026, 11, 13, 13, 0), bne(2026, 12, 4, 12, 0));
  check('the card went on: no more reminders (no day 23, no last day), and no pause at the end', REM().length === 1 && E.v.status === 'active' && !E.row().paused_at, [REM().length, E.v.status]);

  /* THEIR UNSUBSCRIBE IS KEPT (9 Nov 2026 audit): every reminder carries "Unsubscribe from product emails" and the
     page promises "we will not contact you again", but the sweep never read vp_unsubscribes. */
  section('5b. An unsubscribe stops the reminders; an unreadable list holds them, never sends blind');
  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  var U9 = await prospect({});
  var us = bne(2026, 11, 2, 10, 0);
  U9.row().first_signin_at = new Date(us).toISOString(); U9.row().free_month_ends_at = new Date(vpaFreeMonthEnd(us)).toISOString();
  tbl('vp_unsubscribes').push({ email: String(U9.row().email).toUpperCase(), source: 'link' });   // a person's OWN click on one of our links (23 Nov 2026: cold rows no longer count)
  await walk(us, bne(2026, 11, 30, 16, 0));
  check('they clicked unsubscribe: no day 3, no day 23 (whatever case the address is in)', REM().length === 0 && (U9.row().reminders_sent || []).length === 0, [REM().length, U9.row().reminders_sent]);
  check('...but the free month still runs and the pause still comes at its time (the account is not touched)', !U9.row().paused_at && U9.v.status === 'active');
  DB.vp_unsubscribes = [];
  var unsubDown = globalThis.fetch;
  globalThis.fetch = function (u, o) { if (/\/rest\/v1\/vp_unsubscribes/.test(String(u))) return Promise.resolve({ ok: false, status: 503, json: function () { return Promise.resolve(null); }, text: function () { return Promise.resolve(''); } }); return unsubDown(u, o); };
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 30, 10, 0));
  globalThis.fetch = unsubDown;
  check('the unsubscribe list cannot be read: nothing goes, and nothing is marked sent', REM().length === 0 && (U9.row().reminders_sent || []).length === 0, REM().length);
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 30, 11, 0));
  check('the list readable again and they never unsubscribed: the due reminder goes on the next sweep', REM().length === 1, REM().length);

  /* 23 Nov 2026 (Dean + independent review): the ONBOARDING stop list. Day 3 and the one-week reminder are reminders and stop; the
     last-day "games pause tonight" notice is an account notice and ALWAYS goes; a cold-email row never blocks. */
  section('5c. The onboarding stop list: reminders stop, the last-day notice always goes, cold rows never block');
  async function monthVenue() {
    world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
    var Z = await prospect({}); var zs = bne(2026, 11, 2, 10, 0);
    Z.row().first_signin_at = new Date(zs).toISOString(); Z.row().free_month_ends_at = new Date(vpaFreeMonthEnd(zs)).toISOString();
    return Z;
  }
  var Z1 = await monthVenue();
  tbl('vp_onboarding_stops').push({ venue_id: Z1.v.id, email: null, mobile: null });
  await walk(bne(2026, 11, 2, 10, 0), bne(2026, 11, 30, 16, 0));
  check('stopped by venue id: no day-3 and no one-week reminder, nothing marked sent', REM().length === 0 && (Z1.row().reminders_sent || []).length === 0, [REM().length, Z1.row().reminders_sent]);
  await vpaProspectReminderSweep(ENV, bne(2026, 12, 2, 10, 0));
  check('...but the LAST-DAY notice still goes (an account notice), so the venue counts as warned', REM().length === 1 && /Last day/.test(REM()[0].subject) && (Z1.row().reminders_sent || []).indexOf(30) >= 0 && vpaProspectWarned(Z1.row()), [REM().map(function (m) { return m.subject; }), Z1.row().reminders_sent]);
  var Z2 = await monthVenue();
  tbl('vp_onboarding_stops').push({ venue_id: null, email: String(Z2.row().email).toLowerCase(), mobile: null });
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 10, 0));
  check('stopped by their email: the day-3 reminder does not go', REM().length === 0 && (Z2.row().reminders_sent || []).length === 0, REM().length);
  var Z3 = await monthVenue();
  var stopsDown = globalThis.fetch;
  globalThis.fetch = function (u, o) { if (/\/rest\/v1\/vp_onboarding_stops/.test(String(u))) return Promise.resolve({ ok: false, status: 503, json: function () { return Promise.resolve(null); }, text: function () { return Promise.resolve(''); } }); return stopsDown(u, o); };
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 10, 0));
  check('the stop list cannot be read: the day-3 reminder is held, nothing sent, nothing marked (fail closed)', REM().length === 0 && (Z3.row().reminders_sent || []).length === 0, REM().length);
  await vpaProspectReminderSweep(ENV, bne(2026, 12, 2, 10, 0));
  check('...and the last-day notice still goes with the stop list down (it is not gated)', REM().length === 1 && /Last day/.test(REM()[0].subject), REM().length);
  globalThis.fetch = stopsDown;
  var Z4 = await monthVenue();
  var BEFORE = '2020-01-01T00:00:00.000Z', AFTER = new Date(Date.now() + 3600000).toISOString();   // a prospect() row is set up "now"
  tbl('vp_unsubscribes').push({ email: String(Z4.row().email), source: 'instantly', created_at: BEFORE }, { email: String(Z4.row().email), source: 'reply-stop', created_at: BEFORE }, { email: String(Z4.row().email), source: 'manual', created_at: BEFORE });
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 10, 0));
  check('cold-email rows (instantly, reply-stop, manual) dated BEFORE the venue asked for its account are ignored: the reminder goes', REM().length === 1, REM().length);
  check('...and its List-Unsubscribe is the onboarding /stop/ link ONLY (no mailto to the help desk)', /^<https:\/\/api\.venueplay\.com\.au\/stop\/[0-9a-f]{48}>$/.test((REM()[0].headers || {})['List-Unsubscribe'] || ''), REM()[0].headers);
  /* THE SYNC HEARTBEAT (23 Nov 2026): the Mac's cold-list sync must have reported in the last 26 hours, or the day-3 / one-week reminders HOLD. */
  var H1 = await monthVenue(); HB_MODE = 'stale';
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 10, 0));
  check('STALE heartbeat (27 hours): the day-3 reminder is HELD, nothing sent, nothing marked sent (it stays due)', REM().length === 0 && (H1.row().reminders_sent || []).length === 0, [REM().length, H1.row().reminders_sent]);
  HB_MODE = 'fresh';
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 11, 0));
  check('...and goes on a later sweep once the heartbeat is fresh again (held, not dropped)', REM().length === 1, REM().length);
  var H2 = await monthVenue(); HB_MODE = 'missing';
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 10, 0));
  check('MISSING heartbeat (the Mac never synced): held', REM().length === 0 && (H2.row().reminders_sent || []).length === 0, REM().length);
  HB_MODE = 'down';
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 11, 0));
  check('heartbeat table unreadable: held', REM().length === 0, REM().length);
  HB_MODE = 'stale';
  await vpaProspectReminderSweep(ENV, bne(2026, 12, 2, 10, 0));
  check('...but the LAST-DAY notice is NOT gated: it goes with the heartbeat stale (an account notice)', REM().length === 1 && /Last day/.test(REM()[0].subject), REM().map(function (m) { return m.subject; }));
  HB_MODE = 'fresh';
  var Y1 = await monthVenue(); tbl('vp_unsubscribes').push({ email: String(Y1.row().email), source: 'instantly', created_at: AFTER });
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 10, 0));
  check('a cold STOP dated AFTER the venue asked for its account blocks the day-3 reminder', REM().length === 0 && (Y1.row().reminders_sent || []).length === 0, REM().length);
  var Y2 = await monthVenue(); tbl('vp_unsubscribes').push({ email: String(Y2.row().email), source: 'reply-stop' });
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 10, 0));
  check('a cold STOP with NO date blocks it (cannot tell)', REM().length === 0, REM().length);
  var Y3 = await monthVenue(); Y3.row().link_from = new Date(Date.now() + 7200000).toISOString(); tbl('vp_unsubscribes').push({ email: String(Y3.row().email), source: 'instantly', created_at: AFTER });
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 10, 0));
  check('HQ\'s resend (link_from) does NOT move the clock: the cold STOP after the FIRST set-up still blocks', REM().length === 0, REM().length);
  var Y4 = await monthVenue(); tbl('vp_unsubscribes').push({ email: String(Y4.row().email), source: 'link', created_at: BEFORE });
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 10, 0));
  check('a person\'s OWN click on one of our unsubscribe links blocks whatever its date', REM().length === 0, REM().length);
  check('the SMS words never say Reply STOP: no link means no day-3 or one-week text at all, and the last-day text has no opt-out line', vpaReminderSmsText({ kind: 'early', firstName: 'Sam', venueName: 'X Hotel', endsWhen: 'on Friday' }) === null && vpaReminderSmsText({ kind: 'last', firstName: 'Sam', venueName: 'X Hotel', endsWhen: 'on Friday' }) === null && !/Reply STOP|Opt out/.test(vpaReminderSmsText({ kind: 'final', firstName: 'Sam', venueName: 'X Hotel' })), vpaReminderSmsText({ kind: 'final', firstName: 'Sam', venueName: 'X Hotel' }));

  section('6. Cancel, it\'s not for us');
  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  var F = await prospect({});
  var fs = bne(2026, 11, 2, 10, 0);
  F.row().first_signin_at = new Date(fs).toISOString(); F.row().free_month_ends_at = new Date(vpaFreeMonthEnd(fs)).toISOString(); F.row().offer_rate = ENV.FOUNDING_CODES ? 2.5 : null;   /* a first sign-in while the offer is open (7 Nov 2026: decided at the sign-in) */
  var link = await vpaProspectCancelLink(ENV, F.v.founding_id);
  var q = link.split('?')[1];
  function creq(method, qs, bodyTxt) { return { method: method, url: 'https://api.venueplay.com.au/prospect/cancel' + (qs ? '?' + qs : ''), headers: { get: function () { return null; } }, text: function () { return Promise.resolve(bodyTxt || ''); } }; }
  var g = await vpaProspectCancel(creq('GET', q), ENV);
  check('opening the link only ASKS (a mail scanner opening it cancels nothing)', /Cancel venueplay for/.test(g.body) && /Yes, cancel it/.test(g.body) && !F.row().cancelled_at && F.v.status === 'active', g.body.slice(0, 200));
  var bad = await vpaProspectCancel(creq('POST', '', 'f=' + F.v.founding_id + '&t=' + new Array(33).join('0')), ENV);
  check('a wrong token cancels nothing', /has not worked/.test(bad.body) && !F.row().cancelled_at);
  /* A FIXED clock, day 5 of the month (never the real one: the cancel reads Date.now). Since 11 Nov 2026 (Dean, INBOX 191)
     a cancel inside the free month keeps it on to the end date; tools/test-trial-cancel.js walks every rule. */
  var realNowF = Date.now; Date.now = function () { return bne(2026, 11, 7, 10, 0); };
  var ok = await vpaProspectCancel(creq('POST', '', q), ENV);
  Date.now = realNowF;
  check('the button: cancelled and audited, still on to the end date, and the page says nothing was charged', /All done/.test(ok.body) && /nothing was ever charged/.test(ok.body) && /keep using it until 2 December/.test(ok.body) && !!F.row().cancelled_at &&
    F.v.status === 'active' && DB.vp_admin_audit.some(function (a) { return a.action === 'prospect_cancelled'; }), [F.v.status, ok.body.slice(0, 600)]);
  await walk(fs, bne(2026, 12, 4, 12, 0), 6 * 3600000);
  check('a cancelled prospect gets no reminders and is never paused', REM().length === 0 && !F.row().paused_at, REM().length);
  check('after the end date the sweep switches it off as "cancelled", and the 90-day clock starts then, like a paid venue at its period end',
    F.v.status === 'suspended' && F.v.suspended_reason === 'cancelled' && !!F.v.closed_at && Date.parse(F.v.closed_at) > Date.parse(F.row().free_month_ends_at), [F.v.status, F.v.closed_at]);
  check('the cancel link is our own page on venueplay.com.au (never workers.dev: Ozemail bounced it, 31 Oct 2026), signed per account', /^https:\/\/www\.venueplay\.com\.au\/prospect\/cancel\/\?f=[^&]+&t=[0-9a-f]{32}$/.test(link) && link !== await vpaProspectCancelLink(ENV, U(4242)), link);

  /* THE venueplay.com.au PAGE ASKS THE WORKER IN JSON (31 Oct 2026), through the real router, from our origin.
     The same rules: a GET only asks, the POST needs the signed token, and the answer carries CORS for our site. */
  var F2 = await prospect({ name: 'Lakeside Test Tavern' });
  var q2 = (await vpaProspectCancelLink(ENV, F2.v.founding_id)).split('?')[1];
  function rreq(method, qs, bodyTxt) { var h = { origin: 'https://venueplay.com.au', 'content-type': 'application/x-www-form-urlencoded' };
    return { method: method, url: 'https://api.venueplay.com.au/prospect/cancel' + (qs ? '?' + qs : ''), headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } }, text: function () { return Promise.resolve(bodyTxt || ''); } }; }
  async function rcall(method, qs, bodyTxt) { var r = await _d.fetch(rreq(method, qs, bodyTxt), ENV); var b = null; try { b = JSON.parse(r.body); } catch (e) {} return { status: r.status, body: b, raw: r.body, headers: r.headers || {} }; }
  var ja = await rcall('GET', q2 + '&reply=json');
  check('the page\'s GET (reply=json) only ASKS: the Worker page\'s own question and words, the button kept, nothing written',
    ja.status === 200 && ja.body && ja.body.state === 'ask' && ja.body.title === 'Cancel venueplay for Lakeside Test Tavern?' &&
    ja.body.text === 'No problem at all, and thanks for having a look. There\u2019s no card on your account, so nothing has been charged and nothing will be. We\u2019ll switch it off and stop the reminders.' &&
    !F2.row().cancelled_at && F2.v.status === 'active', ja.raw);
  check('the answer is readable by venueplay.com.au (CORS reflects our origin)', ja.headers['Access-Control-Allow-Origin'] === 'https://venueplay.com.au', ja.headers);
  var jb = await rcall('POST', '', 'f=' + encodeURIComponent(F2.v.founding_id) + '&t=' + new Array(33).join('0') + '&reply=json');
  check('the page\'s POST with a wrong token cancels nothing and says the link has not worked', jb.body && jb.body.state === 'bad' && /has not worked/.test(jb.body.title) && !F2.row().cancelled_at && F2.v.status === 'active', jb.raw);
  var jn = await rcall('POST', '', 'f=' + encodeURIComponent(F2.v.founding_id) + '&reply=json');
  check('the page\'s POST with no token at all cancels nothing', jn.body && jn.body.state === 'bad' && !F2.row().cancelled_at, jn.raw);
  var jc = await rcall('POST', '', q2 + '&reply=json');
  check('the page\'s button (POST, reply=json, signed): cancelled, switched off, audited, "All done", CORS for our site',
    jc.body && jc.body.state === 'done' && jc.body.title === 'All done' && /Nothing was ever charged/.test(jc.body.text) && !!F2.row().cancelled_at &&
    F2.v.status === 'suspended' && F2.v.suspended_reason === 'cancelled' && !!F2.v.closed_at && jc.headers['Access-Control-Allow-Origin'] === 'https://venueplay.com.au', jc.raw);
  var jd = await rcall('GET', q2 + '&reply=json');
  check('opening it again says it is done, with no button', jd.body && jd.body.state === 'done', jd.raw);

  section('7. A missed week sends one reminder, not a pile; a sign-in the guide never reported is found in Auth');
  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  var G = await prospect({});
  var gs = bne(2026, 11, 2, 10, 0);
  var user = AUTH.filter(function (u) { return u.id === G.login; })[0];
  user.last_sign_in_at = new Date(gs).toISOString();
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 2, 11, 0));
  check('the sweep finds their first sign-in in Auth and starts the month from it', G.row().first_signin_at === new Date(gs).toISOString(), G.row().first_signin_at);
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 12, 9, 0));
  check('the Worker missed days 3 to 9: on day 10 the day-3 note goes, once, and is recorded',
    REM().length === 1 && JSON.stringify(G.row().reminders_sent) === '[3]', [REM().length, G.row().reminders_sent]);
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 19, 10, 0));
  check('nothing on day 17 any more (the old schedule sent one)', REM().length === 1);
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 21, 10, 0));
  check('Saturday 21 Nov, before day 23\'s date, sends nothing', REM().length === 1);
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 25, 8, 30));
  check('before 9am sends nothing', REM().length === 1);
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 25, 17, 0));
  check('5pm sends nothing', REM().length === 1);
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 25, 12, 30));
  check('12:30pm (lunch) sends nothing', REM().length === 1);
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 25, 9, 0));
  check('9am Wednesday 25 Nov sends day 23', REM().length === 2 && G.row().reminders_sent.indexOf(23) !== -1);

  /* A missed stretch that runs past day 23 into the last day sends the NEWEST reminder: the last-day one, never the
     day-23 note it replaces. */
  var H = await prospect({});
  var hs = bne(2026, 11, 2, 10, 0);
  H.row().first_signin_at = new Date(hs).toISOString(); H.row().free_month_ends_at = new Date(vpaFreeMonthEnd(hs)).toISOString(); H.row().offer_rate = ENV.FOUNDING_CODES ? 2.5 : null;   /* a first sign-in while the offer is open (7 Nov 2026: decided at the sign-in) */
  H.row().reminders_sent = [3];
  var hb = sent.length; await vpaProspectReminderSweep(ENV, bne(2026, 12, 2, 9, 0));
  var hm = sent.slice(hb).filter(function (m) { return m.to && m.to[0] === H.row().email; });
  check('missed day 23 and reached the last day: ONE email, the last-day one, and day 23 is marked so it never goes late',
    hm.length === 1 && /Today is the last day of your first month/.test(hm[0].text || '') && JSON.stringify(H.row().reminders_sent) === '[3,23,30]', [hm.length, hm[0] && hm[0].subject, H.row().reminders_sent]);
  /* A last day on a weekend goes the Friday before, and then it must not say "today". */
  var K = await prospect({});
  var ks = bne(2026, 11, 5, 21, 0);   // day 30 is Saturday 5 Dec, so it goes Friday 4 Dec
  K.row().first_signin_at = new Date(ks).toISOString(); K.row().free_month_ends_at = new Date(vpaFreeMonthEnd(ks)).toISOString();
  K.row().reminders_sent = [3, 23];
  var kb = sent.length; await vpaProspectReminderSweep(ENV, bne(2026, 12, 4, 9, 0));
  var km = sent.slice(kb).filter(function (m) { return m.to && m.to[0] === K.row().email; });
  check('a last day that falls on a Saturday goes Friday as a "days left" one, never "Today is the last day"',
    km.length === 1 && !/Today is the last day/.test(km[0].text || '') && /2 days left of your first month/.test(km[0].text || '') && JSON.stringify(K.row().reminders_sent) === '[3,23,30]', [km.length, km[0] && km[0].subject, K.row().reminders_sent]);

  section('7b. A reminder is marked sent BEFORE it goes: a save that fails sends nothing (INBOX 720, 19 Nov 2026 hourly cron audit)');
  /* It used to send, then save reminders_sent and ignore whether the save landed, so a failed save sent the same
     reminder again every hour in the window, up to 6 a day. */
  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  var K = await prospect({});
  var ks = bne(2026, 11, 2, 10, 0);
  AUTH.filter(function (u) { return u.id === K.login; })[0].last_sign_in_at = new Date(ks).toISOString();
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 2, 11, 0));
  check('(setup) the month started, nothing due yet', !!K.row().first_signin_at && REM().length === 0, [K.row().first_signin_at, REM().length]);
  FAIL['vp_prospects:PATCH'] = 1;
  var kr = await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 9, 0));
  check('day 3 is due but the save fails: no email goes, and the sweep says so', REM().length === 0 && kr.save_failed === K.v.id, [REM().length, kr.save_failed]);
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 10, 0));
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 11, 0));
  check('the next hours, with the database back: day 3 goes once, and is recorded', REM().length === 1 && JSON.stringify(K.row().reminders_sent) === '[3]', [REM().length, K.row().reminders_sent]);
  /* Resend refusing is not a send: the claim is put back, so the reminder stays due and goes in a later hour. */
  var RS0 = globalThis.fetch, REFUSE = 1;
  globalThis.fetch = function (url, opts) {
    if (String(url).indexOf('api.resend.com') !== -1 && REFUSE > 0) { REFUSE--; return Promise.resolve({ ok: false, status: 500, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve('refused'); } }); }
    return RS0(url, opts);
  };
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 25, 9, 0));
  check('day 23 refused by Resend: not recorded as sent, so it stays due', REM().length === 1 && JSON.stringify(K.row().reminders_sent) === '[3]', [REM().length, K.row().reminders_sent]);
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 25, 10, 0));
  check('the next hour day 23 goes, once', REM().length === 2 && K.row().reminders_sent.indexOf(23) !== -1, [REM().length, K.row().reminders_sent]);
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 25, 11, 0));
  check('and not again', REM().length === 2);
  /* Resend THROWING (a network fault) is a refusal too: the claim is put back (review 1 SHOULD 3). */
  globalThis.fetch = function (url, opts) {
    if (String(url).indexOf('api.resend.com') !== -1 && REFUSE > 0) { REFUSE--; return Promise.reject(new Error('network down')); }
    return RS0(url, opts);
  };
  REFUSE = 1;
  var thr = null; try { thr = await vpaProspectReminderSweep(ENV, bne(2026, 12, 2, 9, 0)); } catch (e) { thr = { threw: String(e) }; }
  check('the last reminder, Resend throws: the sweep carries on, nothing recorded as sent', !thr.threw && REM().length === 2 && K.row().reminders_sent.indexOf(30) === -1, [thr, K.row().reminders_sent]);
  await vpaProspectReminderSweep(ENV, bne(2026, 12, 2, 10, 0));
  check('the next hour it goes, once', REM().length === 3 && K.row().reminders_sent.indexOf(30) !== -1, [REM().length, K.row().reminders_sent]);
  globalThis.fetch = RS0;
  /* One venue whose save fails does not hold up the next (review 1 SHOULD 4): both due this hour. */
  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  var K1 = await prospect({}), K2 = await prospect({});
  [K1, K2].forEach(function (k) { AUTH.filter(function (u) { return u.id === k.login; })[0].last_sign_in_at = new Date(ks).toISOString(); });
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 2, 11, 0));
  FAIL['vp_prospects:PATCH'] = 1;
  var both = await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 9, 0));
  check('two venues due, the first one\'s save fails: the second still gets its reminder this hour', REM().length === 1 && !!both.save_failed
        && JSON.stringify(DB.vp_prospects.filter(function (x) { return x.venue_id !== both.save_failed; })[0].reminders_sent) === '[3]', [REM().length, both.save_failed]);
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 10, 0));
  check('and the first gets its own the next hour; each once', REM().length === 2 && JSON.stringify(K1.row().reminders_sent) === '[3]' && JSON.stringify(K2.row().reminders_sent) === '[3]', REM().length);

  section('8. The pause screen says what happened (the console\'s own holdWords)');
  var SES = readFile('venueplay/app/vp-session.js');
  function liftFn(src, name) { var i = src.indexOf('function ' + name + '('); var d = 0, k = src.indexOf('{', i); do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0); return src.slice(i, k); }
  var holdWords = new Function('isArchived', liftFn(SES, 'holdWords') + '\nreturn holdWords;')(function () { return false; });
  var hw = holdWords({ status: 'suspended', suspended_reason: 'free_month_ended' }, 'owner');
  check('the owner is told: the free month ended, games paused, the TV keeps its ads, nothing lost, a card switches it back on, nothing to do if it is not for them, and the 5-day leeway is NOT announced (INBOX 55c)',
    hw && hw.reason === 'free_month_ended' && /Your free month has ended, so your games are paused/.test(hw.title) && /Your TV keeps showing your ads and nothing has been lost\./.test(hw.text) &&
    !/5 days|offer ends|standard price/.test(hw.text) && /If it is not for you, there is nothing you need to do\./.test(hw.text) && hw.link && hw.link.href === '#vp-card' && hw.link.label === 'Add your card', hw);
  var hh = holdWords({ status: 'suspended', suspended_reason: 'free_month_ended' }, 'host');
  check('a host is told to ask the owner or a manager, with no card button', hh && !hh.link && /Ask the venue owner or a manager to add a card/.test(hh.text), hh);
  check('the console fetches the venue\'s own card link for that button (never a link written into the page)', /w\.link\.href === '#vp-card'/.test(SES) && /\/account\/card-link/.test(liftFn(SES, 'holdGate')));

  section('9. The send window: Monday to Friday, 9 to 12 and 2 to 5, the venue\'s own time; a due reminder waits, once; the pause is on time (Dean, 7 Nov 2026)');
  /* Every prospect here signs in first at 10am Brisbane Mon 2 Nov, so day 3 is Thu 5 Nov and the month ends 11:59:59pm Wed 2 Dec. */
  async function started(o) { var P = await prospect(o || {}); var s0 = bne(2026, 11, 2, 10, 0);
    P.row().first_signin_at = new Date(s0).toISOString(); P.row().free_month_ends_at = new Date(vpaFreeMonthEnd(s0)).toISOString(); return P; }
  function to(P) { return sent.filter(function (m) { return m.to && m.to[0] === P.row().email; }); }
  function audits(P, act) { return DB.vp_admin_audit.filter(function (a) { return a.action === act && a.target === 'venue:' + P.v.id; }).length; }
  async function firstSweepAt(ms, o) { world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099'; var P = await started(o); await vpaProspectReminderSweep(ENV, ms); return to(P).length; }

  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  var I = await started();
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 0, 30));
  check('day 3 is due from midnight Thu 5 Nov, but at 12:30am NOTHING is sent, and it is not marked sent',
    to(I).length === 0 && JSON.stringify(I.row().reminders_sent) === '[]' && audits(I, 'prospect_reminder_sent') === 0, [to(I).length, I.row().reminders_sent]);
  await walk(bne(2026, 11, 5, 1, 30), bne(2026, 11, 5, 8, 30));
  check('nor at 1:30am to 8:30am (every hourly sweep before 9am)', to(I).length === 0 && JSON.stringify(I.row().reminders_sent) === '[]', to(I).length);
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 9, 0));
  check('9am Thu 5 Nov: the day-3 note goes, and is recorded', to(I).length === 1 && /How is venueplay going/.test(to(I)[0].subject) && JSON.stringify(I.row().reminders_sent) === '[3]', [to(I).length, I.row().reminders_sent]);
  await walk(bne(2026, 11, 5, 9, 0), bne(2026, 11, 9, 16, 0));
  check('never twice: the same 9am sweep again, every hour after it, the weekend and the Monday after send nothing more',
    to(I).length === 1 && audits(I, 'prospect_reminder_sent') === 1 && JSON.stringify(I.row().reminders_sent) === '[3]', to(I).length);

  var e = [await firstSweepAt(bne(2026, 11, 5, 11, 59)), await firstSweepAt(bne(2026, 11, 5, 12, 0)), await firstSweepAt(bne(2026, 11, 5, 13, 59)),
    await firstSweepAt(bne(2026, 11, 5, 14, 0)), await firstSweepAt(bne(2026, 11, 5, 16, 59)), await firstSweepAt(bne(2026, 11, 5, 17, 0)), await firstSweepAt(bne(2026, 11, 5, 8, 59))];
  check('the edges, as the first sweep of the day: 11:59am sends, 12 noon does not, 1:59pm does not, 2pm sends, 4:59pm sends, 5pm does not, 8:59am does not',
    e.join(',') === '1,0,0,1,1,0,0', e.join(','));

  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  var K = await started();
  await walk(bne(2026, 11, 5, 17, 0), bne(2026, 11, 6, 8, 0));
  check('first seen at 5pm Thursday: it waits through the evening and the night', to(K).length === 0 && JSON.stringify(K.row().reminders_sent) === '[]', to(K).length);
  await vpaProspectReminderSweep(ENV, bne(2026, 11, 6, 9, 0));
  check('and goes at 9am Friday, once', to(K).length === 1 && JSON.stringify(K.row().reminders_sent) === '[3]', to(K).length);

  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  var L = await started();
  await walk(bne(2026, 11, 6, 21, 0), bne(2026, 11, 9, 8, 0));
  check('due since yesterday (Thu 5 Nov), first seen at 9pm Friday: nothing all weekend, nor 8am Monday', to(L).length === 0 && JSON.stringify(L.row().reminders_sent) === '[]', to(L).length);
  await walk(bne(2026, 11, 9, 9, 0), bne(2026, 11, 9, 12, 0));
  check('it goes at 9am Monday, once', to(L).length === 1 && JSON.stringify(L.row().reminders_sent) === '[3]', to(L).length);

  /* The venue's own clock. 5 Nov 2026 is in daylight saving: Sydney is Brisbane + 1, Perth is Brisbane - 2. */
  var nsw = [await firstSweepAt(bne(2026, 11, 5, 7, 59), { postcode: '2000' }), await firstSweepAt(bne(2026, 11, 5, 8, 0), { postcode: '2000' })];
  var wa = [await firstSweepAt(bne(2026, 11, 5, 10, 59), { postcode: '6000' }), await firstSweepAt(bne(2026, 11, 5, 11, 0), { postcode: '6000' })];
  var qld = [await firstSweepAt(bne(2026, 11, 5, 8, 0), { postcode: '4000' }), await firstSweepAt(bne(2026, 11, 5, 11, 0), { postcode: '4000' })];
  check('a Sydney venue gets it at 9am Sydney (8am Brisbane in daylight saving), a Perth venue at 9am Perth (11am Brisbane), a Brisbane venue at 9am Brisbane',
    nsw.join(',') === '0,1' && wa.join(',') === '0,1' && qld.join(',') === '0,1', [nsw, wa, qld]);

  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  var P = await started();
  P.row().reminders_sent = [3, 23, 29];
  await walk(bne(2026, 12, 2, 21, 0), bne(2026, 12, 2, 23, 0));
  check('still on at 11pm Wed 2 Dec, the last hour of the free month', P.v.status === 'active' && !P.row().paused_at);
  var pb = sent.length;
  await walk(bne(2026, 12, 3, 0, 0), bne(2026, 12, 3, 2, 0));
  check('A11-M2: still on at midnight, 1am and 2am after the end (the night is not cut), and no email', P.v.status === 'active' && !P.row().paused_at && sent.length === pb, [P.v.status, P.row().paused_at]);
  await vpaProspectReminderSweep(ENV, bne(2026, 12, 3, 3, 0));
  check('the PAUSE is on time: the first sweep from 3am on its own clock (Brisbane here) after 11:59:59pm pauses the venue, outside the window',
    P.v.status === 'suspended' && P.v.suspended_reason === 'free_month_ended' && P.row().paused_at === new Date(bne(2026, 12, 3, 3, 0)).toISOString(), [P.v.status, P.row().paused_at]);
  check('and sends no email at night', sent.length === pb, sent.slice(pb).map(function (m) { return m.subject; }));
  await walk(bne(2026, 12, 3, 4, 0), bne(2026, 12, 4, 23, 0));
  check('nothing at all overnight or the next days: the pause has no email of its own, and no reminder goes after it', sent.length === pb && audits(P, 'prospect_paused') === 1, sent.slice(pb).map(function (m) { return m.subject; }));

  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  var Q = await started();
  Q.row().reminders_sent = [3, 23];   // day 29 missed (no sweep ran on 1 Dec), and the month runs out overnight
  var qb = sent.length;
  await vpaProspectReminderSweep(ENV, bne(2026, 12, 3, 0, 30));
  check('a missed day-29 note never goes at night as the month ends: at 12:30am nothing is sent (and, A11-M2, no pause before 3am)', Q.v.status === 'active' && sent.length === qb, sent.slice(qb).map(function (m) { return m.subject; }));
  await vpaProspectReminderSweep(ENV, bne(2026, 12, 3, 3, 30));
  check('3:30am pauses, and sends nothing', Q.v.status === 'suspended' && sent.length === qb, sent.slice(qb).map(function (m) { return m.subject; }));
  Q.founding().stripe_subscription_id = 'sub_added_at_night';
  await vpaProspectReminderSweep(ENV, bne(2026, 12, 3, 4, 30));
  check('the paused-venue card check: a card added at night switches the venue back on at once (their own action), and sends no email at 4:30am',
    Q.v.status === 'active' && Q.v.suspended_reason === null && audits(Q, 'prospect_unpaused') === 1 && sent.length === qb, [Q.v.status, sent.length - qb]);
  await walk(bne(2026, 12, 3, 5, 30), bne(2026, 12, 3, 12, 30));
  check('and none at 9am either, nor a second switch-on', sent.length === qb && audits(Q, 'prospect_unpaused') === 1, sent.length - qb);

  /* THE HELPER ITSELF, vpaSendAllowedAt(state, ms): the next moment a message may go, ms itself inside a window. */
  function at(st, ms) { return vpaSendAllowedAt(st, ms); }
  function utc(y, mo, d, h, mi) { return Date.UTC(y, mo - 1, d, h, mi || 0); }
  check('inside a window it is now: 9am, 11:59am, 2pm, 4:59pm Thursday Brisbane',
    [bne(2026, 11, 5, 9, 0), bne(2026, 11, 5, 11, 59), bne(2026, 11, 5, 14, 0), bne(2026, 11, 5, 16, 59)].every(function (t) { return at('QLD', t) === t; }));
  check('12 noon waits to 2pm, 1:59pm to 2pm, 5pm to 9am the next day, 12:30am to 9am',
    at('QLD', bne(2026, 11, 5, 12, 0)) === bne(2026, 11, 5, 14, 0) && at('QLD', bne(2026, 11, 5, 13, 59)) === bne(2026, 11, 5, 14, 0) &&
    at('QLD', bne(2026, 11, 5, 17, 0)) === bne(2026, 11, 6, 9, 0) && at('QLD', bne(2026, 11, 5, 0, 30)) === bne(2026, 11, 5, 9, 0));
  check('Friday 5pm rolls to Monday 9am; Saturday and Sunday noon too',
    at('QLD', bne(2026, 11, 6, 17, 0)) === bne(2026, 11, 9, 9, 0) && at('QLD', bne(2026, 11, 7, 12, 0)) === bne(2026, 11, 9, 9, 0) && at('QLD', bne(2026, 11, 8, 12, 0)) === bne(2026, 11, 9, 9, 0),
    new Date(at('QLD', bne(2026, 11, 6, 17, 0))).toISOString());
  /* Daylight saving starts Sun 4 Oct 2026 and ends Sun 4 Apr 2027. Brisbane and Perth never change. */
  check('before daylight saving (Thu 1 Oct 2026): 9am Sydney is 9am Brisbane (23:00 UTC), 9am Perth is 01:00 UTC, 9am Adelaide is 23:30 UTC',
    at('NSW', utc(2026, 9, 30, 20)) === utc(2026, 9, 30, 23) && at('QLD', utc(2026, 9, 30, 20)) === utc(2026, 9, 30, 23) &&
    at('WA', utc(2026, 9, 30, 20)) === utc(2026, 10, 1, 1) && at('SA', utc(2026, 9, 30, 20)) === utc(2026, 9, 30, 23, 30));
  check('in daylight saving (Mon 5 Oct 2026): 9am Sydney, Melbourne, Hobart and Canberra is 22:00 UTC, Adelaide 22:30 UTC; Brisbane still 23:00, Perth 01:00, Darwin 23:30',
    ['NSW', 'VIC', 'TAS', 'ACT'].every(function (s) { return at(s, utc(2026, 10, 4, 20)) === utc(2026, 10, 4, 22); }) && at('SA', utc(2026, 10, 4, 20)) === utc(2026, 10, 4, 22, 30) &&
    at('QLD', utc(2026, 10, 4, 20)) === utc(2026, 10, 4, 23) && at('WA', utc(2026, 10, 4, 20)) === utc(2026, 10, 5, 1) && at('NT', utc(2026, 10, 4, 20)) === utc(2026, 10, 4, 23, 30),
    new Date(at('NSW', utc(2026, 10, 4, 20))).toISOString());
  check('daylight saving ends (Fri 2 Apr 2027 9am Sydney is 22:00 UTC; Mon 5 Apr 2027 it is 23:00 UTC again, with Brisbane)',
    at('NSW', utc(2027, 4, 1, 20)) === utc(2027, 4, 1, 22) && at('NSW', utc(2027, 4, 4, 20)) === utc(2027, 4, 4, 23) && at('QLD', utc(2027, 4, 4, 20)) === utc(2027, 4, 4, 23));
  check('a state we do not know (or none) keeps Brisbane\'s clock', at(null, bne(2026, 11, 5, 8, 0)) === bne(2026, 11, 5, 9, 0) && at('XX', bne(2026, 11, 5, 8, 0)) === bne(2026, 11, 5, 9, 0));
  check('the venue\'s state comes from au_state, else its postcode', vpaSendState({ au_state: 'wa' }) === 'WA' && vpaSendState({ postcode: '2000' }) === 'NSW' && vpaSendState({}) === null);

  /* 10. THE NAME THEY MET (Dean, 17 Nov 2026, INBOX 430, replacing the 9 Nov "sign from the person in contact" rule and
     its vpaReminderSender): a card reminder comes From "<first name> at venueplay" and is signed by that name, the
     person whose cold email they replied to (vpaProspectVoice). Never Dean: a setup from Dean's mailbox, or Dean written
     any way, gets plain "venueplay" signed "Cheers, the venueplay team". No sender, an odd one, or a failed read: plain. */
  section('10. Card reminders come from and are signed by the name they met, never Dean (Dean, 17 Nov 2026, INBOX 430)');
  var NAMED_FROM = 'Harry at venueplay <hello@send.venueplay.com.au>', PLAIN_FROM = 'venueplay <hello@send.venueplay.com.au>';
  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  async function firstReminder(P) {
    var s0 = bne(2026, 11, 2, 10, 0);
    P.row().first_signin_at = new Date(s0).toISOString(); P.row().free_month_ends_at = new Date(vpaFreeMonthEnd(s0)).toISOString();
    var g = await walk(s0, bne(2026, 11, 5, 16, 0));
    return g[0] && g[0].msg;
  }
  var S1 = await prospect({ name: 'Signed By Owner Hotel', sender_name: 'Dean Tindale', sender_email: 'dean@venueplaygames.com' });
  var m1 = await firstReminder(S1);
  /* Dean, 17 Nov 2026, of the reminders signed "Cheers, Dean": "You can just say cheers". */
  check('set up from Dean\'s mailbox: the day-3 reminder is signed "Cheers, the venueplay team", never with Dean\'s name (Dean, 17 Nov: "You can just say cheers")',
    !!m1 && /Cheers,<br>the venueplay team<br>/.test(m1.html) && !/Dean|Tindale/.test(m1.html + (m1.text || '') + m1.subject + m1.from), m1 && m1.html.slice(m1.html.indexOf('Cheers'), m1.html.indexOf('Cheers') + 120));
  check('...and the plain-text copy says "Cheers" with no name either', !!m1 && /Cheers,?\s+the venueplay team/.test(m1.text || '') && !/Dean/.test(m1.text || ''), m1 && String(m1.text).slice(String(m1.text).indexOf('Cheers'), String(m1.text).indexOf('Cheers') + 80));
  check('...and it comes from plain "venueplay" at hello@ and replies to hello@, never from Dean\'s mailbox or his name', !!m1 && m1.from === PLAIN_FROM && m1.reply_to === 'hello@venueplay.com.au' &&
    !/venueplaygames/.test(JSON.stringify(m1)), m1 && [m1.from, m1.reply_to]);
  var S1b = await prospect({ name: 'Signed By Harry Hotel', sender_name: 'Harry Finch', sender_email: 'harry@venueplaylive.com.au' });
  var m1b = await firstReminder(S1b);
  check('set up from Harry\'s mailbox: still "Cheers, Harry, the venueplay team" (first name only, never the surname)',
    !!m1b && /Cheers,<br>Harry<br>the venueplay team<br>/.test(m1b.html) && !/Finch/.test(m1b.html), m1b && m1b.html.slice(m1b.html.indexOf('Cheers'), m1b.html.indexOf('Cheers') + 120));
  check('...and it comes From "Harry at venueplay" (the name they met), replying to hello@, never Harry\'s own mailbox',
    !!m1b && m1b.from === NAMED_FROM && m1b.reply_to === 'hello@venueplay.com.au' && !/venueplaylive|Finch/.test(m1b.from + m1b.reply_to), m1b && [m1b.from, m1b.reply_to]);
  var S1c = await prospect({ name: 'Lower Case Hotel', sender_name: 'dean', sender_email: 'hello@venueplay.com.au' });
  var m1c = await firstReminder(S1c);
  check('Dean written any way ("dean", from hello@): still no name, "Cheers, the venueplay team", from plain venueplay', !!m1c && /Cheers,<br>the venueplay team<br>/.test(m1c.html) && !/dean<br>/i.test(m1c.html) && m1c.from === PLAIN_FROM, m1c && m1c.html.slice(m1c.html.indexOf('Cheers'), m1c.html.indexOf('Cheers') + 80));
  var S1d = await prospect({ name: 'Dean Box Other Name Hotel', sender_name: 'Sales Desk', sender_email: 'dean@venueplay.online' });
  var m1d = await firstReminder(S1d);
  check('Dean\'s dean@ mailbox under another display name ("Sales Desk"): plain "Cheers, the venueplay team", never Dean, never "Sales", from plain venueplay (INBOX 458)',
    !!m1d && /Cheers,<br>the venueplay team<br>/.test(m1d.html) && !/Sales|Dean/.test(m1d.html.slice(m1d.html.indexOf('Cheers'), m1d.html.indexOf('Cheers') + 60)) && !/Sales|Dean/.test(m1d.from) && m1d.from === PLAIN_FROM, m1d && [m1d.from, m1d.html.slice(m1d.html.indexOf('Cheers'), m1d.html.indexOf('Cheers') + 80)]);
  var S2 = await prospect({ name: 'No Sender Hotel' });
  var m2 = await firstReminder(S2);
  check('nobody signed the setup: signed by the venueplay team and from plain venueplay, as before', !!m2 && /Cheers,<br>the venueplay team<br>/.test(m2.html) && m2.from === PLAIN_FROM, m2 && m2.html.slice(m2.html.indexOf('Cheers'), m2.html.indexOf('Cheers') + 80));
  var S3 = await prospect({ name: 'Odd Sender Hotel', sender_name: 'Harry Finch', sender_email: 'harry@venueplaylive.com.au' });
  DB.vp_admin_audit.forEach(function (a) { if (a.action === 'prospect_set_up' && a.target === 'venue:' + S3.v.id) { a.detail.sender_name = '<b>Harry</b>'; } });
  var m3 = await firstReminder(S3);
  check('a sender on record that is not a plain name from our own mailbox is never printed: the team signs it', !!m3 && /Cheers,<br>the venueplay team<br>/.test(m3.html) && !/&lt;b&gt;|<b>Harry/.test(m3.html) && m3.from === PLAIN_FROM, m3 && m3.html.slice(m3.html.indexOf('Cheers'), m3.html.indexOf('Cheers') + 80));
  var S4 = await prospect({ name: 'Welcome Record Hotel' });
  DB.vp_prospect_welcomes.push({ venue_id: S4.v.id, send_at: new Date(bne(2026, 10, 30, 9, 0)).toISOString(), detail: { senderName: 'Harry Finch', senderEmail: 'harry@venueplaylive.com.au' } });
  var m4 = await firstReminder(S4);
  check('no sender on the setup row but the last welcome was signed by Harry: "Cheers, Harry", From "Harry at venueplay"', !!m4 && /Cheers,<br>Harry<br>the venueplay team<br>/.test(m4.html) && m4.from === NAMED_FROM, m4 && m4.html.slice(m4.html.indexOf('Cheers'), m4.html.indexOf('Cheers') + 80));
  var realSel = vpaSelect, S5 = await prospect({ name: 'Audit Down Hotel', sender_name: 'Dean Tindale', sender_email: 'dean@venueplaygames.com' });
  vpaSelect = function (env, table, q) { if (table === 'vp_admin_audit' || table === 'vp_prospect_welcomes') return Promise.reject(new Error('down')); return realSel.apply(this, arguments); };
  var m5; try { m5 = await firstReminder(S5); } finally { vpaSelect = realSel; }
  check('the audit table cannot be read: the reminder still goes, signed by the team, from plain venueplay', !!m5 && /Cheers,<br>the venueplay team<br>/.test(m5.html) && m5.from === PLAIN_FROM && JSON.stringify(S5.row().reminders_sent) === '[3]', m5 ? 'sent' : 'not sent');

  /* 11. CHRISTMAS (INBOX 853/863, 26 Nov 2026): with 25 Dec and 1 Jan closed (Dean's list, set explicitly: the default is no date), the day-23 reminder
     goes the working day BEFORE (Thu 24 Dec, in the window) and the last-day one on Thu 31 Dec, each saying the days left counted from the REAL dates
     at send time, never a stale number. First sign-in Wed 2 Dec, month ends Fri 1 Jan. */
  section('11. A closure moves the reminders to the working day before, with the true days left (Dean, INBOX 863)');
  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  var XM = await prospect({ name: 'Christmas Closure Hotel' });
  var xs = bne(2026, 12, 2, 10, 0);
  XM.row().first_signin_at = new Date(xs).toISOString(); XM.row().free_month_ends_at = new Date(vpaFreeMonthEnd(xs)).toISOString();
  ENV.FOUNDING_CODES = '';
  vpaClosedInstall({ VPA_CLOSED_DATES: '2026-12-25,2027-01-01' });   // after every request above: each one re-reads the variable from ENV (unset = no closed date)
  var xg = await walk(xs, bne(2027, 1, 1, 16, 0));
  var xdays = xg.map(function (g) { return day(g.at); }).join(' ');
  check('three reminders: Mon 7 Dec (day 3, Sat 5 Dec moved on), Thu 24 Dec (day 23, Fri 25 closed so the working day before), Thu 31 Dec (the last day, Fri 1 Jan closed)', xdays === '2026-12-07 2026-12-24 2026-12-31', xdays);
  check('none on Fri 25 Dec or Fri 1 Jan (closed), and every one inside the send window', xg.every(function (g) { var d = new Date(g.at + 36e6), h = d.getUTCHours(); return d.getUTCDay() >= 1 && d.getUTCDay() <= 5 && (h >= 9 && h < 12 || h >= 14 && h < 17); }) && xdays.indexOf('2026-12-25') === -1 && xdays.indexOf('2027-01-01') === -1);
  var x23 = xg[1] && xg[1].msg, xl = xg[2] && xg[2].msg;
  var x23txt = x23 ? (x23.subject + ' ' + (x23.text || '') + ' ' + x23.html) : '';
  var xltxt = xl ? (xl.subject + ' ' + (xl.text || '') + ' ' + xl.html) : '';
  check('the Thu 24 Dec reminder says 9 days left (24 Dec to the end on Fri 1 Jan, counted from the dates), never "One week left" (the 8 of an ordinary day 23)', !!x23 && /9 days left/.test(x23txt) && !/One week left/.test(x23txt), x23txt.slice(0, 200));
  check('the Thu 31 Dec reminder says 2 days left (the true count: Thu and Fri)', !!xl && /2 days left|2 days/.test(xltxt) && !/3 days left/.test(xltxt), xltxt.slice(0, 200));
  vpaClosedInstall({ VPA_CLOSED_DATES: '' });

  section('12. Don\'t contact (Jobs row 248): no card reminder at all, email or text, the last day too; the pause is held for HQ');
  var nc12 = async function (setup) {
    world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
    var N = await prospect({ name: 'Said No Hotel' });
    var ns = bne(2026, 11, 2, 10, 0);
    N.row().first_signin_at = new Date(ns).toISOString(); N.row().free_month_ends_at = new Date(vpaFreeMonthEnd(ns)).toISOString();
    var undo = setup(N) || function () {};
    var g = await walk(ns, bne(2026, 12, 3, 16, 0));
    undo();
    /* to the VENUE only: our own HQ ticket alert ("venueplay · Urgent: ... could not warn") is the held pause telling a person */
    return { got: g.filter(function (x) { return !/^venueplay \u00b7 /.test(x.msg.subject || ''); }), N: N, staff: g.filter(function (x) { return /^venueplay \u00b7 /.test(x.msg.subject || ''); }) };
  };
  var n1 = await nc12(function (N) { DB.vp_venue_no_contact = [{ venue_id: N.v.id, set_by: 'Dean' }]; });
  check('row 248: HQ\'s Don\'t contact switch on the venue: no reminder in the whole month (none of 3, 23 or the last day)', n1.got.length === 0, n1.got.map(function (g) { return g.msg.subject; }));
  check('row 248: never warned, so the pause is held for HQ (a person decides), and nothing about the account changed', !n1.N.row().paused_at && n1.N.v.status === 'active', [n1.N.row().paused_at, n1.N.v.status]);
  var n2 = await nc12(function (N) { N.row().no_contact = true; });
  check('row 248: the older prospect flag (vp_prospects.no_contact) does the same', n2.got.length === 0, n2.got.length);
  var n3 = await nc12(function () { var real = globalThis.fetch;
    globalThis.fetch = function (u, o) { if (/vp_venue_no_contact|no_contact=is\.true/.test(String(u))) return Promise.resolve({ ok: false, status: 503, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve('down'); } }); return real(u, o); };
    return function () { globalThis.fetch = real; }; });
  check('row 248: Don\'t contact cannot be read: nothing sent (fails closed)', n3.got.length === 0, n3.got.length);
  var n4 = await nc12(function (N) { DB.vp_venue_no_contact = []; });
  check('row 248: the switch off: the three reminders go as before', n4.got.length === 3, n4.got.length);
  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  var N6 = await prospect({ name: 'Said No Quick Hotel' });
  var n6s = bne(2026, 11, 2, 10, 0);
  N6.row().first_signin_at = new Date(n6s).toISOString(); N6.row().free_month_ends_at = new Date(vpaFreeMonthEnd(n6s)).toISOString();
  N6.row().email = ''; DB.vp_venue_no_contact = [{ venue_id: N6.v.id, set_by: 'Dean' }];   // a quick sign-up: no real email, so its reminder would be a TEXT
  var n6r = await vpaProspectReminderSweep(ENV, bne(2026, 11, 5, 10, 0));
  check('row 248: a quick sign-up (text only) with the switch on: stopped by Don\'t contact before any text is even tried', n6r.no_contact === 1 && !n6r.text_not_sent && !(n6r.sent || []).length, n6r);
  if (badCount()) throw new Error('prospect free month: ' + badCount() + ' of ' + ran + ' failed');
  print(''); print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
