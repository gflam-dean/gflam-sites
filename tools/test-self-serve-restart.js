/* RE-PINNED to Dean's words (Dean via main INBOX 331, 12 Nov 2026): no "free" in any venue email. "Your first month is on us.
   It starts the first time you sign in", "your first month", and the welcome's slides line ends "...so you can have a play and
   see how the slides work in between your games. You can keep them on or swap them out." (INBOX 339, 12 Nov) Every changed pin is listed in ~/venue-enrich/reports/email-words-12nov/REPINS.md. */
/* THE SELF-SERVE RESTART, WALKED DAY BY DAY (Dean, 5 Nov 2026, builds INBOX item 54 answer 3; branch fix/self-serve-restart-10nov).

   Dean: a venue that cancelled, and a paused prospect, can come back within its 90 days in one tap from the Account
   page or the leaving email: add or confirm the card and you're back, with the members list, slides and draws
   intact. After 90 days the account is held. Change no charge logic beyond restarting the subscription correctly,
   pro rata per group-billing-one-cycle-prorata.

   Runs the REAL billing Worker (tools/rig-billing-worker.js) through its REAL router, with a FIXED clock and a fake
   Stripe that keeps state (customers, subscriptions, invoice items, Checkout pages) and replays an Idempotency-Key
   the way Stripe does, so a double tap is tested against the thing that actually stops it:
     1. the pure rules: the 90-day deadline, and Dean's old-rate exception for a cancelled venue (more than 6 months
        with us, back within 2 months of leaving: the old rate; otherwise the standard rate), to the millisecond
     2. a cancelled one-venue account, its subscription ended, a card on file: restart on day 0, day 3, day 10,
        the last old-rate instant, the first standard instant, day 89, and refused on day 91; a short-tenure venue;
        the new subscription's price, quantity, card, no trial, error_if_incomplete, the switch-on, the clock cleared
     3. a double tap (together and one after the other): one subscription, one charge
     4. a failing card: nothing charged, nothing switched on, a Checkout page for another card; that page paid
        (the webhook) switches it on once, and never runs provisioning or a welcome
     5. a group venue on a live subscription: the stub pro rata by days of the cycle, on the next bill, once
     6. a paused prospect: its own card link, the offer grace price, day 89 and day 91 (and the card link and the
        /add-card page refuse after 90 days too); a cancelled prospect's card brings it back
     7. tamper-proof: another account's venue, HQ View as, a restricted manager, the switch off, the rate limit,
        a failed card account, a closed account, purged player details; a CHARGEBACK (never restarted, a neutral line,
        HQ told once); a special DISCOUNT and a FREE account (restart at the standard rate, nothing said on the page,
        support@ and HQ told); the old "Keep this venue" undo goes through the restart (the stub)
     8. the members list, the slides and the draws are byte-for-byte the same after every restart
     9. the page: restartView (lifted from billing.html) turns each quote into the button and the words; the
        come-back link in the console shell

   Dean's answers, builds INBOX 55 and 57 (5 Nov 2026), are what sections 1, 2 and 7 hold the code to.

   Run from the repo root:  jsc tools/test-self-serve-restart.js */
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
var REM = function () { return sent.filter(function (m) { return /first month|How is venueplay going/.test(m.subject || ''); }); };
async function walk(fromMs, toMs, stepMs) { var out = []; for (var t = fromMs; t <= toMs; t += (stepMs || 3600000)) { var before = sent.length; await vpaProspectReminderSweep(ENV, t); for (var i = before; i < sent.length; i++) out.push({ at: t, msg: sent[i] }); } return out; }


var BNE_FIRST = bne(2026, 11, 2, 10, 0);                         // first sign-in Mon 2 Nov 2026
var MONTH_END = vpaFreeMonthEnd(BNE_FIRST);                       // Wed 2 Dec 23:59:59 Brisbane (day 0)
function at(d, h, mi, s, ms) { return bne(2026, 12, d, h, mi || 0) + (s || 0) * 1000 + (ms || 0); }
function withClock(ms, fn) { var real = Date.now; Date.now = function () { return ms; }; return Promise.resolve().then(fn).then(function (r) { Date.now = real; return r; }, function (e) { Date.now = real; throw e; }); }
async function quote(P, ms) { return withClock(ms, async function () { return (await call('/account/card-link', { venue_id: P.v.id }, AS(P.login, P.v.id))).body; }); }
async function checkoutAt(P, ms) {
  return withClock(ms, async function () {
    stripeCalls.length = 0;
    var tok = await vpaCardToken(ENV, P.v.founding_id);
    var res = await vpaAddCardRedirect({ url: 'https://api.example/add-card?f=' + P.v.founding_id + '&t=' + tok, method: 'GET', headers: { get: function () { return null; } } }, ENV);
    var body = (stripeCalls[0] || {}).body || '';
    return { body: body, calls: stripeCalls.length, res: res,
      offer: /line_items%5B0%5D%5Bprice%5D=price_F_M/.test(body), standard: /line_items%5B0%5D%5Bprice%5D=price_S_M/.test(body),
      trial: (/subscription_data%5Btrial_end%5D=(\d+)/.exec(body) || [])[1] || null, expires: (/expires_at=(\d+)/.exec(body) || [])[1] || null };
  });
}
async function newProspect(name, offerOpen) {
  world(); ENV.FOUNDING_CODES = offerOpen === false ? '' : 'OFFER-NOV-2099';
  var P = await prospect({ name: name });
  P.row().first_signin_at = new Date(BNE_FIRST).toISOString(); P.row().free_month_ends_at = new Date(MONTH_END).toISOString();
  /* Since fix/offer-start-deadline-12nov (Dean, 7 Nov 2026) setup writes no offer_rate: the FIRST sign-in decides it from
     their offer code. This fixture sets first_signin_at by hand, so it writes the rate that sign-in would have written. */
  if (offerOpen !== false && !(Number(P.row().offer_rate) > 0)) P.row().offer_rate = 2.5;   // VPA_OFFER_RATE
  ENV.FOUNDING_CODES = '';   // the offer they were set up on has long closed: only THEIR offer_rate can hold the price
  return P;
}

/* ---- A FAKE STRIPE THAT KEEPS STATE, and replays a key the way Stripe does (the same answer, errors included). ---- */
var ST;
function stripeReset() { ST = { subs: {}, customers: {}, items: [], sessions: [], created: [], posts: [], idem: {}, decline: null, inflight: false, n: 0, invoices: [], charges: [], payDecline: {}, listFail: false, invReadFail: false }; }
stripeReset();
function sform(body) { var o = {}; String(body || '').split('&').filter(Boolean).forEach(function (kv) { var i = kv.indexOf('='); o[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); }); return o; }
function stripeAnswer(method, path, f) {
  var p = path.split('?')[0], m;
  /* Review r9: Stripe refusing the coupon expand (EXPAND_REFUSED), which vpbSubItem answers by reading again without it. */
  if (method === 'GET' && typeof EXPAND_REFUSED !== 'undefined' && EXPAND_REFUSED && /^subscriptions\//.test(p) && /discounts\.source\.coupon/.test(decodeURIComponent(path))) return [400, { error: { type: 'invalid_request_error', message: 'This property cannot be expanded (discounts.source.coupon).' } }];
  if (method === 'GET' && (m = /^subscriptions\/([^/]+)$/.exec(p))) return ST.subs[m[1]] ? [200, ST.subs[m[1]]] : [404, { error: { type: 'invalid_request_error', message: 'No such subscription' } }];
  /* The customer's plans that have not ended (row 685 M1), the way Stripe lists them with no status asked. ST.subListFail: Stripe down. */
  if (method === 'GET' && p === 'subscriptions') { if (ST.subListFail) return [500, { error: { type: 'api_error', message: 'Stripe is down' } }];
    var lc = (/[?&]customer=([^&]+)/.exec(path) || [])[1];
    return [200, { object: 'list', has_more: false, data: Object.keys(ST.subs).map(function (k) { return ST.subs[k]; }).filter(function (x) { return x.customer === lc && x.status !== 'canceled'; }) }]; }
  /* The invoice list a restart reads for a bill owing from before (INBOX 1032, 2 Dec 2026): ST.invoices, by status and customer. */
  if (method === 'GET' && p === 'invoices' && ST.listFail) return [500, { error: { type: 'api_error', message: 'Stripe is down' } }];
  if (method === 'GET' && p === 'invoices') { var want = (/[?&]status=([a-z_]+)/.exec(path) || [])[1];
    return [200, { object: 'list', has_more: false, data: (ST.invoices || []).filter(function (i) { return i.status === want && path.indexOf('customer=' + i.customer + '&') !== -1; }) }]; }
  /* One invoice, and paying one (INBOX 1032): ST.payDecline[id] = a decline code, 'api' (Stripe fault), 'action' (200 but
     still open: the bank wants the owner to confirm). Every real charge is pushed on ST.charges, so a replayed key is not one. */
  if (method === 'GET' && (m = /^invoices\/([^/]+)$/.exec(p))) { if (ST.invReadFail) return [500, { error: { type: 'api_error', message: 'Stripe is down' } }];
    var gi = (ST.invoices || []).filter(function (i) { return i.id === m[1]; })[0]; return gi ? [200, gi] : [404, { error: { type: 'invalid_request_error', message: 'No such invoice' } }]; }
  if (method === 'POST' && (m = /^invoices\/([^/]+)\/pay$/.exec(p))) {
    var pv = (ST.invoices || []).filter(function (i) { return i.id === m[1]; })[0];
    if (!pv) return [404, { error: { type: 'invalid_request_error', message: 'No such invoice' } }];
    if (ST.paidElsewhere && ST.paidElsewhere[pv.id]) { pv.status = 'paid'; pv.amount_remaining = 0; }
    if (pv.status === 'paid') return [400, { error: { type: 'invalid_request_error', code: 'invoice_already_paid', message: 'Invoice is already paid' } }];
    var why = ST.payDecline[pv.id];
    if (why === 'api') return [500, { error: { type: 'api_error', message: 'Something went wrong on Stripe\'s end.' } }];
    if (why === 'action') return [200, JSON.parse(JSON.stringify(pv))];
    if (why) return [402, { error: { type: 'card_error', code: 'card_declined', decline_code: why, message: 'Your card was declined.' } }];
    ST.charges.push({ invoice: pv.id, cents: pv.amount_remaining, pm: f.payment_method, off_session: f.off_session });
    pv.amount_paid = pv.amount_remaining; pv.amount_remaining = 0; pv.status = 'paid'; return [200, JSON.parse(JSON.stringify(pv))];
  }
  if (method === 'GET' && (m = /^customers\/([^/]+)$/.exec(p))) return ST.customers[m[1]] ? [200, ST.customers[m[1]]] : [404, { error: { type: 'invalid_request_error', message: 'No such customer' } }];
  if (method === 'POST' && p === 'subscriptions') {
    if (ST.decline) return [402, { error: { type: 'card_error', code: 'card_declined', decline_code: ST.decline, message: 'Your card was declined.' } }];
    var id = 'sub_new_' + (++ST.n);
    var sub = { id: id, status: 'active', customer: f.customer, created: Math.floor(Date.now() / 1000), default_payment_method: f.default_payment_method, metadata: {},
      items: { data: [{ id: 'si_' + id, price: { id: f['items[0][price]'], unit_amount: f['items[0][price]'] === 'price_F_M' ? 250 : 300 }, quantity: Number(f['items[0][quantity]']) }] },
      current_period_start: Math.floor(Date.now() / 1000), current_period_end: Math.floor(Date.now() / 1000) + 31 * 86400 };
    for (var k in f) { var mm = /^metadata\[(.+)\]$/.exec(k); if (mm) sub.metadata[mm[1]] = f[k]; }
    ST.subs[id] = sub; ST.created.push({ sub: sub, form: f }); return [200, sub];
  }
  if (method === 'POST' && (m = /^subscriptions\/([^/]+)$/.exec(p))) { var s = ST.subs[m[1]]; if (!s) return [404, { error: { message: 'No such subscription' } }]; if (f.default_payment_method) s.default_payment_method = f.default_payment_method; if ('cancel_at_period_end' in f) s.cancel_at_period_end = f.cancel_at_period_end === 'true'; return [200, s]; }
  if (method === 'POST' && (m = /^subscription_items\/([^/]+)$/.exec(p))) { var hit = null; for (var sid in ST.subs) ST.subs[sid].items.data.forEach(function (it) { if (it.id === m[1]) hit = it; }); if (!hit) return [404, { error: { message: 'No such item' } }]; hit.quantity = Number(f.quantity); return [200, hit]; }
  if (method === 'POST' && p === 'invoiceitems') { var ii = { id: 'ii_' + (++ST.n), amount: Number(f.amount), customer: f.customer, description: f.description, deleted: false, metadata: {} }; for (var ik in f) { var im = /^metadata\[(.+)\]$/.exec(ik); if (im) ii.metadata[im[1]] = f[ik]; } ST.items.push(ii); return [200, ii]; }
  /* The lines waiting for a customer's next bill. */
  if (method === 'GET' && p === 'invoiceitems') { if (ST.itemListFail) return [500, { error: { type: 'api_error', message: 'Stripe is down' } }]; var ic = (/[?&]customer=([^&]+)/.exec(path) || [])[1];
    return [200, { object: 'list', has_more: false, data: ST.items.filter(function (x) { return !x.deleted && x.customer === ic; }) }]; }
  if (method === 'GET' && (m = /^invoiceitems\/([^/]+)$/.exec(p))) { var gii = ST.items.filter(function (x) { return x.id === m[1] && !x.deleted; })[0]; return gii ? [200, gii] : [404, { error: { type: 'invalid_request_error', code: 'resource_missing', message: 'No such invoiceitem' } }]; }
  if (method === 'DELETE' && (m = /^invoiceitems\/([^/]+)$/.exec(p))) { ST.items.forEach(function (x) { if (x.id === m[1]) x.deleted = true; }); return [200, { id: m[1], deleted: true }]; }
  if (method === 'DELETE' && (m = /^subscriptions\/([^/]+)$/.exec(p))) { if (ST.subs[m[1]]) ST.subs[m[1]].status = 'canceled'; return [200, ST.subs[m[1]] || {}]; }
  if (method === 'POST' && p === 'checkout/sessions') { var cs = { id: 'cs_' + (++ST.n), url: 'https://checkout.stripe.com/c/pay/cs_' + ST.n, form: f }; ST.sessions.push(cs); return [200, cs]; }
  if (method === 'POST' && /balance_transactions$/.test(p)) return [200, { id: 'cbtxn_' + (++ST.n) }];
  return [200, { id: 'x_' + (++ST.n) }];
}
var preStripe = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url);
  if (u.indexOf('api.stripe.com/v1/') === -1) return preStripe(url, opts);
  var method = (opts && opts.method) || 'GET', path = u.split('api.stripe.com/v1/')[1], body = String((opts && opts.body) || '');
  var key = opts && opts.headers && opts.headers['Idempotency-Key'];
  stripeCalls.push({ url: u, body: body, method: method, key: key || null });
  if (method !== 'GET') ST.posts.push({ path: path.split('?')[0], method: method, key: key || null, form: sform(body) });
  /* The pay call's answer LOST (review S1): the network drops it, so the Worker never sees Stripe's reply. */
  var pt = /^invoices\/([^/?]+)\/pay/.exec(path); if (method === 'POST' && pt && ST.payThrow && ST.payThrow[pt[1]]) return Promise.reject(new Error('the connection dropped'));
  if (key && ST.inflight) return RS(409, { error: { type: 'idempotency_error', message: 'There is currently another in-progress request using this Idempotent Key.' } });
  /* The same key with different words is refused, as Stripe does (29 Dec 2026). */
  if (key && ST.idem[key] && ST.idem[key].req !== body) return RS(400, { error: { type: 'idempotency_error', message: 'Keys for idempotent requests can only be used with the same parameters they were first used with.' } });
  if (key && ST.idem[key]) { ST.idem[key].replays++; return RS(ST.idem[key].status, ST.idem[key].body); }
  var a = stripeAnswer(method, path, sform(body));
  if (key) ST.idem[key] = { status: a[0], body: JSON.parse(JSON.stringify(a[1])), replays: 0, req: body };
  return RS(a[0], a[1]);
};
function writes() { return ST.posts.filter(function (p) { return p.method !== 'GET'; }); }

/* ---- A LEFT PAYING ACCOUNT, built straight into the fake database. ---- */
var OWN = 200;
var LEFT0 = bne(2026, 12, 2, 15, 0);   // the venue left at 3pm Wed 2 Dec 2026 Brisbane (day 0)
function at2(y, mo, d, h, mi, s, ms) { return bne(y, mo, d, h, mi || 0) + (s || 0) * 1000 + (ms || 0); }
function paidLeft(o) {
  o = o || {};
  world(); stripeReset(); ENV.VPB_SELF_RESTART = o.off ? '' : '1';
  var owner = U(++OWN), fid = U(++OWN), vid = U(++OWN);
  var live = !!o.live;
  DB.venueplay_founding.push({ id: fid, plan: o.plan || 'monthly', is_group: !!o.others, payment_reminders: true, status: o.comp ? 'comp' : 'card_on_file',
    stripe_customer_id: 'cus_' + fid.slice(-4), stripe_subscription_id: 'sub_old_' + fid.slice(-4), contact_email: 'owner' + OWN + '@restart.example', max_seats: 20 });
  var venue = { id: vid, name: o.name || 'Come Back Hotel', founding_id: fid, group_id: null, max_players: o.players || 20, pending_players: null,
    status: 'suspended', suspended_reason: o.reason || 'cancelled', slug: 'come-back-' + OWN, cancel_at_period_end: o.reason === 'ended' ? false : true,
    timezone: 'Australia/Brisbane', created_at: o.joined || '2026-03-01T00:00:00.000Z', postcode: '4000', closed_at: o.noClock ? null : new Date(o.leftMs || LEFT0).toISOString(),
    player_data_purged_at: o.purged ? new Date(LEFT0 + 5 * DAY).toISOString() : null };
  DB.vp_venues.push(venue);
  DB.vp_venue_staff.push({ auth_user_id: owner, venue_id: vid, role: 'owner', permissions: null });
  var others = [];
  (o.others || []).forEach(function (ov, i) {
    var x = { id: U(++OWN), name: ov.name || ('Other Pub ' + i), founding_id: fid, group_id: null, max_players: ov.players || 10, pending_players: null,
      status: ov.status || 'active', suspended_reason: ov.reason || null, slug: 'other-' + OWN, cancel_at_period_end: !!ov.cancelling, timezone: 'Australia/Brisbane',
      created_at: '2026-06-01T00:00:00.000Z', postcode: '4000', closed_at: ov.status === 'suspended' ? new Date(LEFT0).toISOString() : null, player_data_purged_at: null };
    DB.vp_venues.push(x); DB.vp_venue_staff.push({ auth_user_id: owner, venue_id: x.id, role: 'owner', permissions: null }); others.push(x);
  });
  var cus = 'cus_' + fid.slice(-4), oldSub = 'sub_old_' + fid.slice(-4);
  var startS = o.periodStartS || Math.floor(at2(2026, 11, 23, 0) / 1000), endS = o.periodEndS || Math.floor(at2(2026, 12, 23, 0) / 1000);
  var activeQty = others.filter(function (x) { return x.status === 'active'; }).reduce(function (n, x) { return n + x.max_players; }, 0);
  ST.subs[oldSub] = { id: oldSub, status: live ? (o.subStatus || 'active') : 'canceled', customer: cus,
    default_payment_method: o.card === false ? null : { id: 'pm_old', card: { brand: 'visa', last4: '1111' } },
    items: { data: [{ id: 'si_old', price: { id: o.price || 'price_F_M', unit_amount: 250 }, quantity: live ? activeQty : venue.max_players }] },
    discounts: o.discount ? [{ coupon: { id: 'c1', percent_off: 33.3 } }] : [], current_period_start: startS, current_period_end: endS };
  ST.customers[cus] = { id: cus, balance: 0, invoice_settings: { default_payment_method: o.card === false ? null : { id: 'pm_card_1', card: { brand: 'visa', last4: '4242' } } } };
  /* What a restart must never touch: the members list, the slides and the draws. */
  DB.vp_member_rosters = [{ id: 'ros_' + vid, venue_id: vid, name: 'Members' }];
  DB.vp_members = [{ id: 'm1_' + vid, roster_id: 'ros_' + vid, number: 101, first_name: 'Pat', last_name: 'Lee', note: 'life member' }];
  DB.vp_member_draws = [{ id: 'dr_' + vid, venue_id: vid, name: 'Thursday members draw', current_jackpot_cents: 125000, last_drawn_at: '2026-11-26T09:00:00.000Z' }];
  DB.vp_member_draw_results = [{ id: 'res_' + vid, draw_id: 'dr_' + vid, winner_name: 'Pat Lee', won: false }];
  DB.vp_venue_screen = [{ venue_id: vid, slides: [{ image_url: 'https://db/storage/v1/object/public/venue-ads/a.png', seconds: 7 }], members_blurb: 'Draw at 7pm' }];
  return { owner: owner, fid: fid, vid: vid, v: venue, others: others, cus: cus, oldSub: oldSub,
    f: function () { return DB.venueplay_founding.filter(function (x) { return x.id === fid; })[0]; } };
}
function keptSnap() { return JSON.stringify([DB.vp_member_rosters, DB.vp_members, DB.vp_member_draws, DB.vp_member_draw_results, DB.vp_venue_screen]); }
async function quoteAt(A, ms, who, venue) { return withClock(ms, async function () { return call('/account/restart-quote', { venue_id: venue || A.vid }, AS(who || A.owner, A.vid)); }); }
async function restartAt(A, ms, who, venue, headers) { return withClock(ms, async function () { return call('/account/restart', { venue_id: venue || A.vid }, headers || AS(who || A.owner, A.vid)); }); }
function newSubs() { return ST.created.length; }

(async function () {
  section('1. The pure rules: 90 days to the millisecond, the old-rate exception for a cancelled venue');
  check('the deadline is closed_at + 90 days exactly (the instant the retention sweep may purge)',
    vpbRestartDeadlineMs(LEFT0) === LEFT0 + 90 * DAY && new Date(vpbRestartDeadlineMs(LEFT0)).toISOString() === '2027-03-02T05:00:00.000Z', new Date(vpbRestartDeadlineMs(LEFT0)).toISOString());
  var J9 = Date.parse('2026-03-01T00:00:00.000Z');
  check('with us 9 months, left 2 Dec: the old rate is kept to the same instant 2 months on (3pm Tue 2 Feb 2027 Brisbane)', new Date(vpbOldRateUntilMs(J9, LEFT0)).toISOString() === '2027-02-02T05:00:00.000Z', new Date(vpbOldRateUntilMs(J9, LEFT0)).toISOString());
  check('with us EXACTLY 6 months to the instant: not "more than 6 months", no old rate', isNaN(vpbOldRateUntilMs(vpbAddMonthsMs(LEFT0, -6), LEFT0)) && !isNaN(vpbOldRateUntilMs(vpbAddMonthsMs(LEFT0, -6) - 1, LEFT0)));
  check('with us 4 months: no old rate', isNaN(vpbOldRateUntilMs(Date.parse('2026-08-01T00:00:00.000Z'), LEFT0)));
  check('calendar months land on the last day of a short month (31 Aug + 6 months is 28 Feb)', new Date(vpbAddMonthsMs(Date.parse('2026-08-31T02:00:00.000Z'), 6)).toISOString() === '2027-02-28T02:00:00.000Z', new Date(vpbAddMonthsMs(Date.parse('2026-08-31T02:00:00.000Z'), 6)).toISOString());
  check('no clock, no deadline: NaN, never "for ever"', isNaN(vpbRestartDeadlineMs(vpbRestartClockMs({ closed_at: null }, null))));
  check('a prospect with no closed_at (migration 160 not run) counts from its pause', vpbRestartClockMs({ closed_at: null }, { paused_at: '2026-12-03T00:00:00.000Z' }) === Date.parse('2026-12-03T00:00:00.000Z'));

  section('2. A cancelled one-venue account, subscription ended, card on file: day by day');
  /* With us since 1 Mar 2026, on the $2.50 offer. BACK WITHIN 90 DAYS (Dean, 10 Nov 2026, INBOX 142: "they keep their
     existing plan if they re-sign within the next 90 days"): its previous rate, every day of the 90, to the last ms.
     (Before 10 Nov this walk switched to $3 at 2 months; the 90-day promise replaced that inside the window.) */
  var days = [
    ['day 0 (the afternoon it left)', at2(2026, 12, 2, 17, 0), 'price_F_M', true],
    ['day 3', at2(2026, 12, 5, 11, 0), 'price_F_M', true],
    ['day 6 (no 5-day cut-off for a cancelled venue)', at2(2026, 12, 8, 9, 0), 'price_F_M', true],
    ['day 60, 2 months less 1 ms', at2(2027, 2, 2, 15, 0) - 1, 'price_F_M', true],
    ['day 62, 2 months to the instant: still its previous rate (the 90-day promise)', at2(2027, 2, 2, 15, 0), 'price_F_M', true],
    ['day 89', at2(2027, 3, 1, 15, 0), 'price_F_M', true],
    ['the last millisecond of day 90', LEFT0 + 90 * DAY - 1, 'price_F_M', true],
  ];
  for (var di = 0; di < days.length; di++) {
    var dd = days[di];
    var A = paidLeft({ name: 'Day Walk Hotel ' + di });
    var before = keptSnap();
    var q = await quoteAt(A, dd[1]);
    check(dd[0] + ': the quote says it can restart, on the card ending 4242, ' + (dd[3] ? '$2.50 (its old rate)' : '$3.00 (standard)') + ', charged today, with no keep-by date said',
      q.status === 200 && q.body.can_restart === true && q.body.kind === 'new_sub' && q.body.mode === 'confirm' && q.body.card && q.body.card.last4 === '4242' &&
      q.body.rate === (dd[3] ? 2.5 : 3) && q.body.offer === dd[3] && q.body.today_cents === 20 * (dd[3] ? 250 : 300) && !('offer_kept_until' in q.body) && !('offer_kept_words' in q.body)
      && q.body.kept_previous === true, q.body);
    check(dd[0] + ': the quote wrote nothing anywhere', writes().length === 0 && A.v.status === 'suspended', writes());
    var r = await restartAt(A, dd[1]);
    var c = ST.created[0] || { form: {} };
    check(dd[0] + ': ONE new subscription, ' + dd[2] + ' x 20, on the saved card, no trial, error_if_incomplete, keyed',
      r.status === 200 && r.body.restarted === true && newSubs() === 1 && c.form['items[0][price]'] === dd[2] && c.form['items[0][quantity]'] === '20' &&
      c.form.default_payment_method === 'pm_card_1' && c.form.payment_behavior === 'error_if_incomplete' && !('trial_end' in c.form) && !('trial_period_days' in c.form) &&
      c.form.customer === A.cus && /^restart:/.test(ST.posts.filter(function (p) { return p.path === 'subscriptions'; })[0].key || ''), [r.status, r.body, c.form]);
    check(dd[0] + ': back on, the 90-day clock cleared, not flagged to cancel, the account on the new subscription',
      A.v.status === 'active' && A.v.suspended_reason === null && A.v.closed_at === null && A.v.cancel_at_period_end === false && A.f().stripe_subscription_id === c.sub.id, [A.v, A.f().stripe_subscription_id]);
    check(dd[0] + ': the members list, slides and draws are exactly as they were', keptSnap() === before);
    check(dd[0] + ': one audit row says who restarted it, how, and at what price', DB.vp_admin_audit.filter(function (x) { return x.action === 'venue_restarted' && x.target === 'venue:' + A.vid && x.detail.price === dd[2] && x.detail.actor_user === A.owner; }).length === 1);
  }
  var A91 = paidLeft({ name: 'Day Ninety One Hotel' });
  var q91 = await quoteAt(A91, at2(2027, 3, 3, 15, 0));
  var r91 = await restartAt(A91, at2(2027, 3, 3, 15, 0));
  check('day 91: the quote says held, with the clear words', q91.body.can_restart === false && q91.body.held === true && /more than 90 days/.test(q91.body.error) && /07 5228 3667/.test(q91.body.error), q91.body);
  check('day 91: the restart is refused (410, held), Stripe is never asked to charge, the venue stays off with its clock',
    r91.status === 410 && r91.body.held === true && writes().length === 0 && A91.v.status === 'suspended' && !!A91.v.closed_at, [r91.status, r91.body, writes()]);
  var A90 = paidLeft({ name: 'Day Ninety Exactly Hotel' });
  var r90 = await restartAt(A90, LEFT0 + 90 * DAY);
  check('at closed_at + 90 days exactly: refused (the sweep may already have run)', r90.status === 410 && newSubs() === 0, r90.body);
  var AP2 = paidLeft({ name: 'Purged Hotel', purged: true });
  var rp = await restartAt(AP2, at2(2026, 12, 20, 10, 0));
  check('player details already purged (inside the 90 days by date): refused as held', rp.status === 410 && rp.body.held === true && newSubs() === 0, rp.body);
  /* Row tue15-restart-number-once-4dec (4 Dec 2026): the held words name the support number ONCE (the help line carries it),
     on the quote (what billing.html's restart box shows as q.error) and on the tap, by date and by purged player details. */
  var HELD_WORDS = function (name) { return 'It has been more than 90 days since ' + name + ' left, so the account is on hold and cannot be restarted from here. Call us or email support@venueplay.com.au and we will set you up again. Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).'; };
  var nOnce = function (t) { return String(t || '').split('07 5228 3667').length === 2 && String(t || '').split('Call us on').length === 2; };
  check('day 91: the quote\'s held words exactly, the number once', q91.body.error === HELD_WORDS('Day Ninety One Hotel') && nOnce(q91.body.error), q91.body.error);
  check('day 91: the tap\'s held words exactly, the number once', r91.body.error === HELD_WORDS('Day Ninety One Hotel') && nOnce(r91.body.error), r91.body.error);
  check('purged player details: the held words exactly, the number once', rp.body.error === HELD_WORDS('Purged Hotel') && nOnce(rp.body.error), rp.body.error);
  var SH = paidLeft({ name: 'Short Stay Hotel', joined: '2026-08-01T00:00:00.000Z' });
  var sh = await restartAt(SH, at2(2026, 12, 3, 10, 0));
  check('with us only 4 months, on the offer, back the next day: its previous rate all the same (the 90-day promise has no tenure rule)', sh.status === 200 && ST.created[0].form['items[0][price]'] === 'price_F_M' && sh.body.kept_previous === true, ST.created[0] && ST.created[0].form);
  var AS1 = paidLeft({ name: 'Standard Before Hotel', price: 'price_S_M' });
  var rs1 = await restartAt(AS1, at2(2026, 12, 3, 10, 0));
  check('a long-tenure venue that was on the standard rate goes back on the standard rate (its old rate), never the offer', rs1.status === 200 && ST.created[0].form['items[0][price]'] === 'price_S_M', ST.created[0] && ST.created[0].form);
  var AE = paidLeft({ name: 'Ended Hotel', reason: 'ended' });
  var re = await restartAt(AE, at2(2026, 12, 4, 10, 0));
  check('a venue switched off as "ended" restarts the same way', re.status === 200 && AE.v.status === 'active' && newSubs() === 1, re.body);
  var AA = paidLeft({ name: 'Annual Hotel', plan: 'annual' });
  var ra = await restartAt(AA, at2(2026, 12, 4, 10, 0));
  check('an annual account restarts on the annual offer price, a year charged today', ra.status === 200 && ST.created[0].form['items[0][price]'] === 'price_F_A' && ra.body.charged === '$' + (2.3 * 12 * 20).toFixed(2), [ra.body, ST.created[0] && ST.created[0].form]);
  var AG = paidLeft({ name: 'Group Left Hotel', others: [{ name: 'Still Off Pub', status: 'suspended', reason: 'ended' }] });
  await restartAt(AG, at2(2026, 12, 4, 10, 0));
  check('a whole group that ended, one venue restarted: only that venue comes on, the other is flagged out of the new bill',
    AG.v.status === 'active' && AG.others[0].status === 'suspended' && AG.others[0].cancel_at_period_end === true && ST.created[0].form['items[0][quantity]'] === '20', [AG.others[0], ST.created[0] && ST.created[0].form]);
  check('and the renewal reconcile then counts only the venue that came back', (await vpbAccountTotal(ENV, AG.fid)) === 20);

  section('3. A double tap never double-charges');
  var D = paidLeft({ name: 'Double Tap Hotel' });
  var both = await withClock(at2(2026, 12, 4, 10, 0), function () {
    return Promise.all([call('/account/restart', { venue_id: D.vid }, AS(D.owner, D.vid)), call('/account/restart', { venue_id: D.vid }, AS(D.owner, D.vid))]); });
  var subPosts = ST.posts.filter(function (p) { return p.path === 'subscriptions' && p.method === 'POST'; });
  check('two taps at once: both answered ok, ONE subscription made (the second was Stripe replaying the same key)',
    both[0].status === 200 && both[1].status === 200 && newSubs() === 1 && subPosts.length <= 2 && subPosts.every(function (p) { return p.key === subPosts[0].key; }), [both[0].body, both[1].body, subPosts.length]);
  var third = await restartAt(D, at2(2026, 12, 4, 10, 1));
  check('a third tap a minute later: already back on, Stripe not asked at all', third.status === 200 && third.body.already === true && ST.posts.length === subPosts.length, third.body);
  var D2 = paidLeft({ name: 'In Flight Hotel' }); ST.inflight = true;
  var fl = await restartAt(D2, at2(2026, 12, 4, 10, 0)); ST.inflight = false;
  check('a tap while Stripe is still working on the first (409 in progress): "already on its way", nothing switched on', fl.status === 409 && D2.v.status === 'suspended' && newSubs() === 0, fl.body);

  section('4. A restart with a failing card');
  var F = paidLeft({ name: 'Declined Card Hotel' }); ST.decline = 'insufficient_funds';
  var before4 = keptSnap();
  var rf = await restartAt(F, at2(2026, 12, 4, 10, 0));
  var cs = ST.sessions[0] || { form: {} };
  check('declined: 402, the bank\'s own reason, nothing charged, a Stripe page for another card', rf.status === 402 && rf.body.card_failed === true && /not enough funds/.test(rf.body.error) && /nothing has been charged/i.test(rf.body.error) &&
    /^https:\/\/checkout\.stripe\.com\//.test(rf.body.card_url || '') && newSubs() === 0, rf.body);
  check('declined: still off, still on its 90-day clock, the account still on its old subscription', F.v.status === 'suspended' && !!F.v.closed_at && F.f().stripe_subscription_id === F.oldSub);
  check('the card page is the same subscription: their customer, the offer price (day 2), 20 players, no trial, marked vp_restart with the venue',
    cs.form.mode === 'subscription' && cs.form.customer === F.cus && cs.form['line_items[0][price]'] === 'price_F_M' && cs.form['line_items[0][quantity]'] === '20' &&
    !('subscription_data[trial_end]' in cs.form) && cs.form['metadata[vp_restart]'] === '1' && cs.form['metadata[venue_id]'] === F.vid && cs.form.client_reference_id === F.fid, cs.form);
  check('the card page closes within Stripe\'s 24 hours (and never after the old rate or the 90 days end)', Number(cs.form.expires_at) === Math.floor(at2(2026, 12, 4, 10, 0) / 1000) + 23 * 3600, cs.form.expires_at);
  check('a refused card is written down for HQ', DB.vp_admin_audit.some(function (x) { return x.action === 'venue_restart_card_refused' && x.detail.decline === 'insufficient_funds'; }));
  var venuesBefore = DB.vp_venues.length, sentBefore = sent.length;
  /* The paid page's plan is at Stripe, as it always is by the time the message comes (review B4 reads it). */
  ST.subs.sub_paid_page = { id: 'sub_paid_page', status: 'active', customer: F.cus, items: { data: [{ id: 'si_paid_page', price: { id: 'price_F_M' }, quantity: 20 }] } };
  var ev = { id: 'evt_restart_1', type: 'checkout.session.completed', data: { object: { id: cs.id, client_reference_id: F.fid, customer: F.cus, subscription: 'sub_paid_page',
    metadata: { vp_restart: '1', venue_id: F.vid, row_id: F.fid } } } };
  await withClock(at2(2026, 12, 4, 10, 5), function () { return vpaHandleStripeEvent(ENV, ev); });
  check('the page paid (webhook): back on, the clock cleared, the account on the new subscription', F.v.status === 'active' && F.v.closed_at === null && F.f().stripe_subscription_id === 'sub_paid_page', [F.v, F.f()]);
  check('and NOTHING was provisioned or welcomed: no new venue, no email', DB.vp_venues.length === venuesBefore && sent.length === sentBefore, [DB.vp_venues.length, sent.length - sentBefore]);
  var aud1 = DB.vp_admin_audit.filter(function (x) { return x.action === 'venue_restarted' && x.target === 'venue:' + F.vid; }).length;
  await withClock(at2(2026, 12, 4, 10, 6), function () { return vpaHandleStripeEvent(ENV, ev); });
  check('the same webhook again (a Stripe redelivery): nothing changes, no second audit row, its own plan never stopped', F.v.status === 'active' && ST.subs.sub_paid_page.status === 'active' && !DB.vp_admin_audit.some(function (x) { return x.action === 'venue_restart_duplicate'; }) && F.f().stripe_subscription_id === 'sub_paid_page' &&
    DB.vp_admin_audit.filter(function (x) { return x.action === 'venue_restarted' && x.target === 'venue:' + F.vid; }).length === aud1);
  check('the members list, slides and draws survived the decline and the page', keptSnap() === before4);
  ST.subs.sub_paid_page = { id: 'sub_paid_page', status: 'active', customer: F.cus, items: { data: [] } };
  ST.subs.sub_second_page = { id: 'sub_second_page', status: 'active', customer: F.cus, items: { data: [] } };
  var ev2 = { id: 'evt_restart_2', type: 'checkout.session.completed', data: { object: { id: 'cs_second', client_reference_id: F.fid, customer: F.cus, subscription: 'sub_second_page',
    metadata: { vp_restart: '1', venue_id: F.vid, row_id: F.fid } } } };
  await withClock(at2(2026, 12, 4, 11, 0), function () { return vpaHandleStripeEvent(ENV, ev2); });
  check('a SECOND card page paid while already back on: the first subscription is kept, the second recorded and Dean told (never silently billed twice)',
    F.f().stripe_subscription_id === 'sub_paid_page' && DB.vp_admin_audit.some(function (x) { return x.action === 'venue_restart_duplicate' && x.detail.duplicate === 'sub_second_page'; }) &&
    sent.some(function (m) { return /second restart/.test(m.subject || '') && (m.to || []).join(',').indexOf('hello@venueplay.com.au') !== -1; }));
  var FE = paidLeft({ name: 'Edge Of Old Rate Hotel' });
  ST.customers[FE.cus].invoice_settings.default_payment_method = null; ST.subs[FE.oldSub].default_payment_method = null;
  var fe = await restartAt(FE, at2(2027, 2, 2, 12, 0));
  check('a card page opened on day 62 (past the old 2-month cut-off): its previous rate, and the page closes within Stripe\'s 24 hours, never after the 90 days',
    fe.body.mode === 'card' && Number(ST.sessions[0].form.expires_at) === Math.floor(at2(2027, 2, 2, 12, 0) / 1000) + 23 * 3600 && ST.sessions[0].form['line_items[0][price]'] === 'price_F_M', ST.sessions[0] && ST.sessions[0].form);
  var FD = paidLeft({ name: 'Last Day Card Hotel' });
  ST.customers[FD.cus].invoice_settings.default_payment_method = null; ST.subs[FD.oldSub].default_payment_method = null;
  await restartAt(FD, LEFT0 + 90 * DAY - 3 * 3600000);
  check('a card page opened 3 hours before the 90 days end closes when they do (Stripe\'s 31-minute floor aside), so the previous rate cannot be paid later',
    Number(ST.sessions[0].form.expires_at) === Math.floor((LEFT0 + 90 * DAY) / 1000) && ST.sessions[0].form['line_items[0][price]'] === 'price_F_M', ST.sessions[0] && ST.sessions[0].form);
  var FN = paidLeft({ name: 'No Card Hotel', card: false });
  var qn = await quoteAt(FN, at2(2026, 12, 4, 10, 0));
  var rn = await restartAt(FN, at2(2026, 12, 4, 10, 0));
  var rn2 = await restartAt(FN, at2(2026, 12, 4, 10, 2));
  check('no saved card: the quote asks for one, the tap opens the card page, a second tap opens the SAME page (keyed), nothing charged',
    qn.body.mode === 'card' && rn.status === 200 && rn.body.mode === 'card' && rn.body.card_url === rn2.body.card_url && ST.sessions.length === 1 && newSubs() === 0, [qn.body, rn.body, rn2.body]);

  section('5. A group venue back on a live subscription: pro rata, one cycle, one bill');
  var G = paidLeft({ name: 'Group Comeback Hotel', live: true, players: 10, others: [{ name: 'Busy Pub', players: 30 }],
    periodStartS: Math.floor(at2(2026, 11, 23, 0) / 1000), periodEndS: Math.floor(at2(2026, 12, 23, 0) / 1000) });
  var gq = await quoteAt(G, at2(2026, 12, 4, 10, 0));
  var cyc = vpbCycleDays(Math.floor(at2(2026, 11, 23, 0) / 1000), Math.floor(at2(2026, 12, 23, 0) / 1000));
  var left5 = vpbBrisDays(Math.floor(at2(2026, 12, 23, 0) / 1000)) - vpbBrisDays(Math.floor(at2(2026, 12, 4, 10, 0) / 1000));
  var want5 = vpbProrataCents(2.5, 10, left5, cyc);
  check('the quote: 19 of 30 days left in the cycle, 10 x $2.50 x 19/30 = $' + (want5 / 100).toFixed(2) + ' on the next bill (Wed 23 Dec), nothing today',
    gq.body.kind === 'group' && cyc === 30 && left5 === 19 && gq.body.stub_cents === want5 && want5 === 1583 && gq.body.today_cents === 0 && /19 of 30 days/.test(gq.body.stub_words) && /23 Dec/.test(gq.body.next_bill_words), gq.body);
  var gr = await restartAt(G, at2(2026, 12, 4, 10, 0));
  var gi = ST.items.filter(function (x) { return !x.deleted; });
  check('restarted: ONE stub line on the account\'s next bill, keyed on the venue, naming the venue and the days', gr.status === 200 && gi.length === 1 && gi[0].amount === 1583 && /Group Comeback Hotel - back on from 04\/12\/2026: 10 players, 19 of 30 days/.test(gi[0].description) &&
    ST.posts.filter(function (p) { return p.path === 'invoiceitems'; })[0].key.indexOf('restart:' + G.vid + ':' + LEFT0 + ':') === 0, [gr.body, gi]);
  check('the venue is on and the ONE subscription now bills 40 players, no proration, no new subscription', G.v.status === 'active' && G.v.cancel_at_period_end === false && ST.subs[G.oldSub].items.data[0].quantity === 40 && newSubs() === 0 &&
    ST.posts.some(function (p) { return /^subscription_items\//.test(p.path) && p.form.proration_behavior === 'none'; }), ST.subs[G.oldSub].items.data[0]);
  var gr2 = await restartAt(G, at2(2026, 12, 4, 10, 1));
  check('a second tap: already on, no second stub line', gr2.body.already === true && ST.items.filter(function (x) { return !x.deleted; }).length === 1);
  var G2 = paidLeft({ name: 'Group Double Hotel', live: true, players: 10, others: [{ name: 'Busy Pub', players: 30 }] });
  await withClock(at2(2026, 12, 4, 10, 0), function () { return Promise.all([call('/account/restart', { venue_id: G2.vid }, AS(G2.owner, G2.vid)), call('/account/restart', { venue_id: G2.vid }, AS(G2.owner, G2.vid))]); });
  var lines2 = {}; ST.items.forEach(function (x) { lines2[x.id] = 1; });
  check('two taps at once on a group venue: one stub line (the key replays it)', Object.keys(lines2).length === 1, ST.items);
  var GT = paidLeft({ name: 'Group Trial Hotel', live: true, subStatus: 'trialing', players: 10, others: [{ name: 'New Pub', players: 30 }] });
  var gt = await restartAt(GT, at2(2026, 12, 4, 10, 0));
  check('an account still in its own free month (trialing): back on, no stub line', gt.status === 200 && GT.v.status === 'active' && ST.items.length === 0, gt.body);
  var GA = paidLeft({ name: 'Group Annual Hotel', live: true, plan: 'annual', players: 10, others: [{ name: 'Busy Pub', players: 30 }],
    periodStartS: Math.floor(at2(2026, 7, 1, 0) / 1000), periodEndS: Math.floor(at2(2027, 7, 1, 0) / 1000) });
  ST.subs[GA.oldSub].items.data[0].price.id = 'price_F_A';
  var gaq = await quoteAt(GA, at2(2026, 12, 4, 10, 0));
  var cycA = vpbCycleDays(Math.floor(at2(2026, 7, 1, 0) / 1000), Math.floor(at2(2027, 7, 1, 0) / 1000)), leftA = vpbBrisDays(Math.floor(at2(2027, 7, 1, 0) / 1000)) - vpbBrisDays(Math.floor(at2(2026, 12, 4, 10, 0) / 1000));
  check('an annual group: the stub is the year\'s rate by days of the year left (' + leftA + ' of ' + cycA + ')', gaq.body.stub_cents === vpbProrataCents(2.3 * 12, 10, leftA, cycA), gaq.body);
  var GF = paidLeft({ name: 'Group Sync Fail Hotel', live: true, players: 10, others: [{ name: 'Busy Pub', players: 30 }] });
  var realAns = stripeAnswer; stripeAnswer = function (m, p, f) { if (/^subscription_items\//.test(p.split('?')[0])) return [400, { error: { message: 'refused' } }]; return realAns(m, p, f); };
  var gf = await restartAt(GF, at2(2026, 12, 4, 10, 0)); stripeAnswer = realAns;
  check('Stripe refuses the quantity: nothing has changed (venue back off with its clock, the stub line taken off again)', gf.status === 502 && GF.v.status === 'suspended' && !!GF.v.closed_at && ST.items.every(function (x) { return x.deleted; }), [gf.body, GF.v.status, ST.items]);
  var GP = paidLeft({ name: 'Group Past Due Hotel', live: true, subStatus: 'past_due', others: [{ name: 'Busy Pub', players: 30 }] });
  var gp = await restartAt(GP, at2(2026, 12, 4, 10, 0));
  check('an account with an unpaid invoice: refused, "update your card", nothing written', gp.status === 409 && gp.body.update_card === true && writes().length === 0, gp.body);

  section('6. A paused prospect, and a cancelled one');
  async function pausedProspect(name) {
    var P = await newProspect(name); ENV.VPB_SELF_RESTART = '1';
    P.row().reminders_sent = [3, 23, 30];   // warned, as the walk would have (an unwarned venue is held for HQ, 18 Nov 2026: test-quick-signup-warnings.js)
    await withClock(at(3, 3), function () { return vpaProspectReminderSweep(ENV, at(3, 3)); });   // A11-M2: the pause comes from 3am on its own clock
    return P;
  }
  var PP = await pausedProspect('Paused Comeback Hotel');
  check('set up: the free month ran out with no card, so it is paused with its clock running', PP.v.status === 'suspended' && PP.v.suspended_reason === 'free_month_ended' && !!PP.v.closed_at && !!PP.row().paused_at);
  var pdays = [['day 1 of the grace', at(3, 10), true], ['day 5, 23:59:59', at(7, 23, 59, 59), true], ['day 6', at(8, 9), false], ['day 89', LEFT0 + 0 + (Date.parse(PP.v.closed_at) - LEFT0) + 89 * DAY, false]];
  for (var pi = 0; pi < pdays.length; pi++) {
    var pq = await withClock(pdays[pi][1], function () { return call('/account/restart-quote', { venue_id: PP.v.id }, AS(PP.login, PP.v.id)); });
    check('paused prospect, ' + pdays[pi][0] + ': the quote is their card link at ' + (pdays[pi][2] ? '$2.50 (the offer grace)' : '$3.00'),
      pq.body.can_restart === true && pq.body.kind === 'prospect' && pq.body.mode === 'card' && pq.body.rate === (pdays[pi][2] ? 2.5 : 3), pq.body);
  }
  stripeCalls.length = 0; ST.posts.length = 0;
  var pr = await withClock(at(4, 10), function () { return call('/account/restart', { venue_id: PP.v.id }, AS(PP.login, PP.v.id)); });
  var pr2 = await withClock(at(4, 10), function () { return call('/account/restart', { venue_id: PP.v.id }, AS(PP.login, PP.v.id)); });
  check('the tap answers their own signed /add-card link (twice: the same link, and Stripe not called)', pr.status === 200 && /\/add-card\?f=/.test(pr.body.card_url || '') && pr.body.card_url === pr2.body.card_url && ST.posts.length === 0, pr.body);
  var pco = await checkoutAt(PP, at(4, 10));
  check('that link\'s Checkout: the offer price inside the grace, no trial (the month is used)', pco.offer && !pco.trial, pco.body.slice(0, 300));
  PP.founding().stripe_subscription_id = 'sub_prospect_1';
  var before6 = keptSnap();
  await withClock(at(4, 10, 5), function () { return vpaProspectCardAdded(ENV, PP.v.founding_id); });
  await withClock(at(4, 10, 6), function () { return vpaProspectCardAdded(ENV, PP.v.founding_id); });
  check('the card lands: back on, clock cleared, once', PP.v.status === 'active' && PP.v.closed_at === null && DB.vp_admin_audit.filter(function (x) { return x.action === 'prospect_unpaused' && x.target === 'venue:' + PP.v.id; }).length === 1);
  check('and its data is untouched', keptSnap() === before6);
  var P91 = await pausedProspect('Paused Too Long Hotel');
  var t91 = Date.parse(P91.v.closed_at) + 91 * DAY;
  var p91q = await withClock(t91, function () { return call('/account/restart-quote', { venue_id: P91.v.id }, AS(P91.login, P91.v.id)); });
  var p91r = await withClock(t91, function () { return call('/account/restart', { venue_id: P91.v.id }, AS(P91.login, P91.v.id)); });
  var p91l = await withClock(t91, function () { return call('/account/card-link', { venue_id: P91.v.id }, AS(P91.login, P91.v.id)); });
  stripeCalls.length = 0;
  var p91c = await checkoutAt(P91, t91);
  check('paused prospect, day 91: the quote and the tap say held', p91q.body.held === true && p91r.status === 410 && /more than 90 days/.test(p91r.body.error), [p91q.body, p91r.body]);
  check('paused prospect, day 91: the card link refuses too (410), and the old emailed /add-card link shows "on hold" and never opens Checkout',
    p91l.status === 410 && p91l.body.held === true && p91c.calls === 0 && /on hold/.test(String((p91c.res && p91c.res.body) || '')), [p91l.status, p91c.calls]);
  ENV.VPB_SELF_RESTART = '';
  var poff = await withClock(t91, function () { return call('/account/card-link', { venue_id: P91.v.id }, AS(P91.login, P91.v.id)); });
  check('with the switch OFF, the card link behaves exactly as before (no 90-day refusal)', poff.status === 200 && !!poff.body.card_url, poff.body);
  ENV.VPB_SELF_RESTART = '1';
  var P89 = await pausedProspect('Paused Day 89 Hotel');
  var p89l = await withClock(Date.parse(P89.v.closed_at) + 89 * DAY, function () { return call('/account/card-link', { venue_id: P89.v.id }, AS(P89.login, P89.v.id)); });
  check('paused prospect, day 89: the card link still works', p89l.status === 200 && !!p89l.body.card_url, p89l.body);
  var PC = await newProspect('Cancelled Prospect Hotel'); ENV.VPB_SELF_RESTART = '1';
  var tok = await vpaProspectCancelToken(ENV, PC.v.founding_id);
  await withClock(at(1, 10), function () { return vpaProspectCancel({ method: 'POST', url: 'https://api.example/prospect/cancel', headers: { get: function () { return null; } },
    text: function () { return Promise.resolve('f=' + PC.v.founding_id + '&t=' + tok); } }, ENV, null); });
  /* Since 11 Nov 2026 (Dean, INBOX 191.1) a cancel inside the free month keeps it on to the end date. The switch-off
     after it, the paid comeback and the no-second-month rule are tools/test-trial-cancel.js. */
  check('set up: a prospect who cancelled in their month keeps it on to the end date (INBOX 191.1): still on, no clock yet', PC.v.status === 'active' && !PC.v.closed_at && !!PC.row().cancelled_at);
  var pcq = await withClock(at(1, 12), function () { return call('/account/restart-quote', { venue_id: PC.v.id }, AS(PC.login, PC.v.id)); });
  check('a cancelled prospect still inside its month: nothing to restart, it is still on', pcq.body.already === true, pcq.body);
  var pcc = await checkoutAt(PC, at(1, 12));
  check('its Checkout keeps their offer and a trial, on the card page\'s existing rule (the month\'s end, or Stripe\'s 3-day floor)', pcc.offer && Number(pcc.trial) === Math.max(Math.floor(MONTH_END / 1000), Math.floor(at(1, 12) / 1000) + 3 * 86400), [pcc.trial, Math.floor(MONTH_END / 1000)]);
  PC.founding().stripe_subscription_id = 'sub_pc';
  await withClock(at(1, 12, 5), function () { return vpaProspectCardAdded(ENV, PC.v.founding_id); });
  check('the card lands inside the month: the cancel is undone and the same free month carries on (INBOX 191.3)', PC.v.status === 'active' && !PC.v.closed_at && !PC.row().cancelled_at &&
    DB.vp_admin_audit.filter(function (x) { return x.action === 'prospect_cancel_undone'; }).length === 1);

  section('7. Tamper-proof and refused cases');
  var T = paidLeft({ name: 'Target Hotel' });
  var stranger = U(++OWN), sv = U(++OWN), sf = U(++OWN);
  DB.venueplay_founding.push({ id: sf, plan: 'monthly', stripe_customer_id: 'cus_s', stripe_subscription_id: 'sub_s', status: 'card_on_file' });
  DB.vp_venues.push({ id: sv, name: 'Stranger Pub', founding_id: sf, status: 'active', max_players: 5 });
  DB.vp_venue_staff.push({ auth_user_id: stranger, venue_id: sv, role: 'owner', permissions: null });
  var tx = await restartAt(T, at2(2026, 12, 4, 10, 0), stranger, T.vid, AS(stranger, T.vid));
  check('another account\'s owner naming this venue: refused, nothing written', tx.status === 400 && T.v.status === 'suspended' && writes().length === 0, tx.body);
  var hq = await restartAt(T, at2(2026, 12, 4, 10, 0), null, T.vid, AS(ADMIN, T.vid));
  check('HQ View as: refused (it is the venue\'s card)', hq.status === 403 && T.v.status === 'suspended' && writes().length === 0, hq.body);
  var mgr = U(++OWN); DB.vp_venue_staff.push({ auth_user_id: mgr, venue_id: T.vid, role: 'manager', permissions: { billing: false } });
  var mr = await restartAt(T, at2(2026, 12, 4, 10, 0), mgr);
  check('a restricted manager: refused (money on the owner\'s card)', mr.status === 403 && writes().length === 0, mr.body);
  var nos = await withClock(at2(2026, 12, 4, 10, 0), function () { return call('/account/restart', { venue_id: T.vid }, {}); });
  check('signed out: refused', nos.status === 401);
  var TO = paidLeft({ name: 'Switch Off Hotel', off: true });
  var to1 = await quoteAt(TO, at2(2026, 12, 4, 10, 0)), to2 = await restartAt(TO, at2(2026, 12, 4, 10, 0));
  check('VPB_SELF_RESTART off: the quote says not available, the tap is refused, Stripe never called', to1.body.available === false && to2.status === 403 && stripeCalls.filter(function (c) { return c.url.indexOf('api.stripe.com') !== -1; }).length === 0, [to1.body, to2.status]);
  var RL = paidLeft({ name: 'Rate Limit Hotel', reason: 'archived' });
  var codes = [];
  for (var ri = 0; ri < 7; ri++) codes.push((await restartAt(RL, at2(2026, 12, 6, 10, 0))).status);
  check('rate limited: six tries an hour per login, the seventh is 429', codes.slice(0, 6).every(function (s) { return s === 409; }) && codes[6] === 429, codes);
  var RC = paidLeft({ name: 'Closed By Us Hotel', reason: 'archived' });
  var rc = await restartAt(RC, at2(2026, 12, 4, 10, 0));
  check('closed by us (archived): refused, "switched back on by us"', rc.status === 409 && /switched off by us/.test(rc.body.error) && writes().length === 0, rc.body);
  check('closed by us: the words exactly (VPB_RESTART_CALL), the number once', rc.body.error === 'This account was switched off by us, so it is switched back on by us too. Call us or email support@venueplay.com.au and we will sort it out with you. Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).'
    && nOnce(rc.body.error), rc.body.error);
  var RN = paidLeft({ name: 'Failed Card Hotel', reason: 'nonpayment' });
  var rnp = await restartAt(RN, at2(2026, 12, 4, 10, 0));
  check('off for a failed card: refused with "update your card" (the existing failed-payment steps)', rnp.status === 409 && rnp.body.update_card === true, rnp.body);
  var RD = paidLeft({ name: 'Disputed Hotel' }); DB.vp_admin_audit.push({ id: 'd1', action: 'payment_disputed', target: 'account:' + RD.fid, detail: {} });
  var rdq = await quoteAt(RD, at2(2026, 12, 4, 10, 0));
  var rd = await restartAt(RD, at2(2026, 12, 4, 10, 1));
  var rdTickets = (DB.vp_help_tickets || []).filter(function (t) { return t.venue_id === RD.vid; });
  check('a CHARGEBACK: no button, the one neutral line (email support@), no "call us", nothing in Stripe, NOT switched on',
    rdq.body.can_restart === false && rd.status === 409 && rd.body.error === 'To restart this account, email support@venueplay.com.au and we will take it from there.' && rdq.body.error === rd.body.error &&
    writes().length === 0 && RD.v.status === 'suspended' && !('dispute' in rd.body) && !('venue' in rd.body), [rdq.body, rd.body]);
  check('a chargeback: HQ is told who it is ONCE (one help desk ticket naming the venue, emails to support@ and Dean), however many times they try',
    rdTickets.length === 1 && /Chargeback account asked to restart: Disputed Hotel/.test(rdTickets[0].subject) && rdTickets[0].category === 'accounts' &&
    sent.filter(function (m) { return /Disputed Hotel/.test(m.subject || ''); }).map(function (m) { return (m.to || []).join(','); }).sort().join(' ') === 'dean@venueplay.com.au support@venueplay.com.au', [rdTickets, sent.map(function (m) { return [m.to, m.subject]; })]);
  var RX = paidLeft({ name: 'Discount Hotel', discount: true });
  var rxq = await quoteAt(RX, at2(2026, 12, 4, 10, 0));
  var rx = await restartAt(RX, at2(2026, 12, 4, 10, 0));
  var rxT = (DB.vp_help_tickets || []).filter(function (t) { return t.venue_id === RX.vid; });
  check('a special DISCOUNT (33.3%): restarts self-serve at the standard rate ($3), with no special message on the page',
    rx.status === 200 && rx.body.restarted === true && ST.created[0].form['items[0][price]'] === 'price_S_M' && rxq.body.rate === 3 && !/discount|deal|let us know/i.test((JSON.stringify(rxq.body) + JSON.stringify(rx.body)).split('Discount Hotel').join('')), [rxq.body, rx.body]);
  check('and the system tells support@ and HQ: "Discount Hotel has re-signed up; they previously had a 33.3% special discount"',
    rxT.length === 1 && /Discount Hotel has re-signed up/.test(rxT[0].subject) && /they previously had a 33\.3% special discount/.test(rxT[0].message) &&
    sent.filter(function (m) { return /Discount Hotel has re-signed up/.test(m.subject || ''); }).length === 2, [rxT, sent.length]);
  var RM = paidLeft({ name: 'Comp Hotel', comp: true });
  var rm = await restartAt(RM, at2(2026, 12, 4, 10, 0));
  var rmT = (DB.vp_help_tickets || []).filter(function (t) { return t.venue_id === RM.vid; });
  check('a FREE (comp) account with a saved card: restarts at the standard rate, support@ told "they previously had a free account"',
    rm.status === 200 && ST.created[0].form['items[0][price]'] === 'price_S_M' && rmT.length === 1 && /they previously had a free account/.test(rmT[0].message), [rm.body, rmT]);
  var RF = paidLeft({ name: 'Comp No Stripe Hotel', comp: true });
  RF.f().stripe_customer_id = null; RF.f().stripe_subscription_id = null;
  var rfq = await quoteAt(RF, at2(2026, 12, 4, 10, 0));
  var rf2 = await restartAt(RF, at2(2026, 12, 4, 10, 0));
  var csf = ST.sessions[0] || { form: {} };
  check('a free account that never had Stripe: the card page, at the standard rate, by their email, marked with the deal for the webhook',
    rfq.body.mode === 'card' && rfq.body.rate === 3 && rf2.body.mode === 'card' && csf.form['line_items[0][price]'] === 'price_S_M' && !csf.form.customer &&
    csf.form.customer_email === RF.f().contact_email && csf.form['metadata[vp_restart_deal]'] === 'a free account', [rfq.body, csf.form]);
  ST.subs.sub_comp_paid = { id: 'sub_comp_paid', status: 'active', customer: 'cus_new_comp', items: { data: [{ id: 'si_comp_paid', price: { id: 'price_S_M' }, quantity: 20 }] } };
  await withClock(at2(2026, 12, 4, 10, 10), function () { return vpaHandleStripeEvent(ENV, { id: 'evt_comp', type: 'checkout.session.completed', data: { object: { id: csf.id, client_reference_id: RF.fid,
    customer: 'cus_new_comp', subscription: 'sub_comp_paid', metadata: { vp_restart: '1', venue_id: RF.vid, row_id: RF.fid, vp_restart_deal: 'a free account' } } } }); });
  check('paid: back on, the account now has its Stripe customer and subscription and is no longer comp, and support@ is told once',
    RF.v.status === 'active' && RF.f().stripe_customer_id === 'cus_new_comp' && RF.f().stripe_subscription_id === 'sub_comp_paid' && RF.f().status === 'card_on_file' &&
    (DB.vp_help_tickets || []).filter(function (t) { return t.venue_id === RF.vid; }).length === 1, [RF.f(), RF.v.status]);
  var UG = paidLeft({ name: 'Old Undo Hotel', live: true, players: 10, others: [{ name: 'Busy Pub', players: 30 }] });
  var ug = await withClock(at2(2026, 12, 4, 10, 0), function () { return call('/account/cancel-venue', { venue_id: UG.vid, undo: true }, AS(UG.owner, UG.vid)); });
  check('the old "Keep this venue" undo of a group pub already switched off now goes through the restart: back on, with the pro rata stub on the next bill',
    ug.status === 200 && ug.body.restarted === true && UG.v.status === 'active' && ST.items.filter(function (x) { return !x.deleted; }).length === 1 && ST.items[0].amount === 1583, [ug.body, ST.items]);
  var UO = paidLeft({ name: 'Old Undo Off Hotel', off: true, live: true, players: 10, others: [{ name: 'Busy Pub', players: 30 }] });
  var uo = await withClock(at2(2026, 12, 4, 10, 0), function () { return call('/account/cancel-venue', { venue_id: UO.vid, undo: true }, AS(UO.owner, UO.vid)); });
  check('with the switch OFF, that undo is exactly as before (on, no stub line)', uo.status === 200 && UO.v.status === 'active' && ST.items.length === 0, [uo.body, ST.items]);
  var RK = paidLeft({ name: 'No Clock Hotel', noClock: true });
  var rk = await restartAt(RK, at2(2026, 12, 4, 10, 0));
  check('no record of when it left: refused (never assumed to be inside the 90 days)', rk.status === 409 && newSubs() === 0, rk.body);
  var ON = paidLeft({ name: 'Already On Hotel' }); ON.v.status = 'active'; ON.v.suspended_reason = null;
  var onr = await restartAt(ON, at2(2026, 12, 4, 10, 0));
  check('a venue that is on: "already", nothing called', onr.body.already === true && writes().length === 0, onr.body);
  var SM = paidLeft({ name: 'Summary Hotel' });
  var sm = await withClock(at2(2026, 12, 4, 10, 0), function () { return call('/account/summary', {}, AS(SM.owner, SM.vid)); });
  check('/account/summary says the restart is on and which venue has left', sm.body.restart === true && sm.body.venues && sm.body.venues[0].left === true && sm.body.standing.state === 'cancelled', [sm.body.restart, sm.body.venues, sm.body.standing]);

  section('8. The page: the button and its words come from the quote');
  var HTML = readFile('venueplay/app/billing.html');
  var restartView = (0, eval)('(' + lift(HTML, 'restartView') + ')');
  var v1 = restartView({ available: false });
  check('switch off: no button (the card keeps "call us")', v1 === null);
  var vq = (await quoteAt(paidLeft({ name: 'Words Hotel' }), at2(2026, 12, 4, 10, 0))).body;
  var v2 = restartView(vq);
  check('a card on file: "Come back: $50.00 today on Visa ending 4242", with the price and the last day to come back, and no keep-by date for the rate',
    v2.label === 'Come back: $50.00 today on Visa ending 4242' && /20 players at \$2\.50 a player/.test(v2.note) && !/kept|offer/.test(v2.note) && /until Tue 2 Mar/.test(v2.note), v2);
  var v3 = restartView((await quoteAt(paidLeft({ name: 'Words Card Hotel', card: false, joined: '2026-09-01T00:00:00.000Z' }), at2(2026, 12, 9, 10, 0))).body);
  check('no card: "Add a card and come back", at their previous rate even for a short stay, and it says so', v3.label === 'Add a card and come back' && /\$2\.50 a player/.test(v3.note) && /Same plan and price as before\./.test(v3.note) && !/offer/.test(v3.note), v3);
  var v4 = restartView(gq.body);
  check('a group venue: "Bring Group Comeback Hotel back", the stub, its days and the bill date', v4.label === 'Bring Group Comeback Hotel back' && /\$15\.83 for the rest of this cycle \(19 of 30 days/.test(v4.note) && /23 Dec/.test(v4.note), v4);
  var v5 = restartView(q91.body);
  check('day 91: no button, the held words', !v5.label && v5.held === true && /more than 90 days/.test(v5.note), v5);
  var PW = await pausedProspect('Words Prospect Hotel');
  var v6 = restartView((await withClock(at(3, 10), function () { return call('/account/restart-quote', { venue_id: PW.v.id }, AS(PW.login, PW.v.id)); })).body);
  check('a paused prospect: "Add your card and come back", at the offer price kept in the grace', v6 && v6.label === 'Add your card and come back' && /\$2\.50 a player, \$25\.00 a month\./.test(v6.note), v6);
  check('no em dash and lowercase venueplay in every word the button can say', [v2, v3, v4, v5, v6].every(function (x) { return !/[—–]/.test((x.label || '') + x.note) && !/VenuePlay/.test((x.label || '') + x.note); }));
  var SHELL = readFile('venueplay/app/index.html');
  var cbAt = SHELL.indexOf('window.__vpWantComeBack &&');
  check('the leaving email\'s link /app/?come-back=1 sends a signed-in owner or manager to Your account (and ?venue= rides along)',
    /__vpWantComeBack = \/\[\?&\]come-back=1/.test(SHELL) && cbAt > 0 && /billing\.html\?come-back=1/.test(SHELL.slice(cbAt, cbAt + 400)) && /&venue=/.test(SHELL.slice(cbAt, cbAt + 400)));

  if (badCount()) throw new Error('self-serve restart: ' + badCount() + ' of ' + ran + ' failed');
  section('9. Back within 90 days: the previous plan, rate and players (Dean, 10 Nov 2026, INBOX 142)');
  var K1 = paidLeft({ name: 'Standard Seventy Hotel', price: 'price_S_M', joined: '2026-10-01T00:00:00.000Z', players: 35 });
  var k1 = await restartAt(K1, at2(2027, 2, 10, 10, 0));
  check('a standard-rate venue back on day 70: its own standard price, its own 35 players, never the offer',
    k1.status === 200 && ST.created[0].form['items[0][price]'] === 'price_S_M' && ST.created[0].form['items[0][quantity]'] === '35' && k1.body.kept_previous === true, [k1.body, ST.created[0] && ST.created[0].form]);
  var K2 = paidLeft({ name: 'Annual Seventy Hotel', plan: 'annual', price: 'price_F_A' });
  var k2 = await restartAt(K2, at2(2027, 2, 10, 10, 0));
  check('an annual account back on day 70: annual again, its annual offer price', k2.status === 200 && ST.created[0].form['items[0][price]'] === 'price_F_A' && k2.body.kept_previous === true, ST.created[0] && ST.created[0].form);
  var K3 = paidLeft({ name: 'Legacy Price Hotel', price: 'price_retired_2025' });
  var k3 = await restartAt(K3, at2(2026, 12, 10, 10, 0));
  check('a previous price that is no longer one of ours is never charged again: the 5 Nov rules decide (standard here)',
    k3.status === 200 && ST.created[0].form['items[0][price]'] === 'price_S_M' && k3.body.kept_previous === false, [k3.body, ST.created[0] && ST.created[0].form]);
  var K4 = paidLeft({ name: 'Forever Discount Hotel' });
  ST.subs[K4.oldSub].discounts = [{ coupon: { id: 'c_forever', percent_off: 20, duration: 'forever', valid: true } }];
  var k4q = await quoteAt(K4, at2(2027, 1, 20, 10, 0));
  var k4 = await restartAt(K4, at2(2027, 1, 20, 10, 0));
  var k4T = (DB.vp_help_tickets || []).filter(function (t) { return t.venue_id === K4.vid; });
  check('an ongoing ("forever") discount comes back with them: the same price, the same coupon, no "special discount" alert',
    k4.status === 200 && ST.created[0].form['items[0][price]'] === 'price_F_M' && ST.created[0].form['discounts[0][coupon]'] === 'c_forever' && k4T.length === 0
    && ST.posts.filter(function (p) { return p.path === 'subscriptions'; })[0].form['discounts[0][coupon]'] === 'c_forever', [k4.body, ST.created[0] && ST.created[0].form, k4T]);
  check('and the page names no figure Stripe will work out: "Come back on Visa ending 4242", less your discount, same plan and price',
    k4q.body.today === null && k4q.body.discount_kept === true && restartView(k4q.body).label === 'Come back on Visa ending 4242'
    && /less your discount/.test(restartView(k4q.body).note) && /Same plan and price as before, with your discount\./.test(restartView(k4q.body).note), [k4q.body, restartView(k4q.body)]);
  /* Review r9 R9-1: a forever coupon in live Stripe's shape that cannot be read (Stripe refused the expand, so it is a bare id): the
     price cannot be known, so nothing is quoted or charged, never the standard rate with the coupon dropped. */
  var KX = paidLeft({ name: 'Unread Coupon Hotel' });
  ST.subs[KX.oldSub].discounts = [{ object: 'discount', id: 'di_x', source: { type: 'coupon', coupon: 'c_forever_x' } }];
  globalThis.EXPAND_REFUSED = true;
  var kxq = await quoteAt(KX, at2(2027, 1, 20, 10, 0));
  var nKX = ST.created.length;
  var kx = await restartAt(KX, at2(2027, 1, 20, 10, 0));
  globalThis.EXPAND_REFUSED = false;
  check('R9-1: a coupon that cannot be read refuses the restart (503, "could not check your price"), and nothing is made or charged',
    kx.status === 503 && /could not check your price/i.test(kx.body.error || '') && ST.created.length === nKX && kxq.body.can_restart === false && /could not check your price/i.test(kxq.body.error || ''), [kxq.body, kx.status, kx.body, ST.created.slice(nKX).map(function (c) { return c.form; })]);
  /* Review r10 R10-1: that refusal gives the venue the support route and tells HQ (a refused expand may be for every try, not a blip). */
  var kxT = (DB.vp_help_tickets || []).filter(function (t) { return t.venue_id === KX.vid; });
  check('R10-1: the refusal names the support route (call or email support@) and HQ is told to sort the price by hand',
    /Call us or email support@venueplay\.com\.au/.test(kx.body.error || '') && kxT.length === 1 && /discount/i.test(kxT[0].subject + ' ' + (kxT[0].message || '')), [kx.body.error, kxT]);
  /* R10-2: a comp (free) account never keeps a coupon, so an unreadable one does not stop its restart. */
  var KC = paidLeft({ name: 'Comp Unread Coupon Hotel', comp: true });
  ST.subs[KC.oldSub].discounts = [{ object: 'discount', id: 'di_c', source: { type: 'coupon', coupon: 'c_whatever' } }];
  globalThis.EXPAND_REFUSED = true;
  var kc = await restartAt(KC, at2(2027, 1, 20, 10, 0));
  globalThis.EXPAND_REFUSED = false;
  check('R10-2: a comp account with an unreadable coupon restarts on its normal path (the refusal is only for a price they could keep)', kc.status === 200, [kc.status, kc.body]);
  var K5 = paidLeft({ name: 'Forever No Card Hotel', card: false });
  ST.subs[K5.oldSub].discounts = [{ coupon: { id: 'c_forever', percent_off: 20, duration: 'forever', valid: true } }];
  await restartAt(K5, at2(2027, 1, 20, 10, 0));
  check('no card: the card page carries the same coupon (and no promotion-code box, which Stripe will not take with it)',
    ST.sessions[0] && ST.sessions[0].form['discounts[0][coupon]'] === 'c_forever' && !('allow_promotion_codes' in ST.sessions[0].form) && ST.sessions[0].form['line_items[0][price]'] === 'price_F_M', ST.sessions[0] && ST.sessions[0].form);
  var K6 = paidLeft({ name: 'Repeating Discount Hotel' });
  ST.subs[K6.oldSub].discounts = [{ coupon: { id: 'c_rep', percent_off: 50, duration: 'repeating', valid: true } }];
  await restartAt(K6, at2(2026, 12, 10, 10, 0));
  check('a discount that was running out (repeating) is not kept: the standard rate and HQ told, as on 5 Nov',
    ST.created[0] && ST.created[0].form['items[0][price]'] === 'price_S_M' && !('discounts[0][coupon]' in ST.created[0].form)
    && (DB.vp_help_tickets || []).some(function (t) { return t.venue_id === K6.vid && /re-signed up/.test(t.subject || t.title || ''); }), ST.created[0] && ST.created[0].form);
  var K7 = paidLeft({ name: 'Day Ninety One Again Hotel' });
  var k7 = await restartAt(K7, LEFT0 + 91 * DAY);
  check('after the 90 days: still held, never restarted at any price', k7.status === 410 && newSubs() === 0, k7.body);
  var K8 = paidLeft({ name: 'Disputed Seventy Hotel' });
  DB.vp_admin_audit.push({ action: 'payment_disputed', target: 'account:' + K8.fid, detail: {} });
  var k8 = await restartAt(K8, at2(2027, 1, 10, 10, 0));
  check('a chargeback inside the 90 days: no restart (unchanged)', k8.status === 409 && newSubs() === 0 && K8.v.status === 'suspended', k8.body);
  var K9 = paidLeft({ name: 'HQ Reactivate Hotel' });
  var k9 = await withClock(at2(2027, 2, 15, 10, 0), function () { return call('/account/cancel-venue', { venue_id: K9.vid, undo: true }, AS(K9.owner, K9.vid)); });
  check('HQ\'s Reactivate (the owner\'s "Keep this venue" on day 75) goes through the same plan: the previous rate',
    k9.status === 200 && K9.v.status === 'active' && ST.created[0] && ST.created[0].form['items[0][price]'] === 'price_F_M', [k9.body, ST.created[0] && ST.created[0].form]);
  /* A free-month venue that pressed Cancel: since 11 Nov 2026 (Dean, INBOX 191.4, 191.5) the 90 days are for PAID venues only;
     after its month, the rate it was set up on holds only inside that offer's period. */
  var CX = Date.parse('2026-11-12T00:00:00.000Z'), PR = { offer_rate: 2.5, cancelled_at: new Date(CX).toISOString(), paused_at: null,
    first_signin_at: '2026-11-01T00:00:00.000Z', free_month_ends_at: '2026-12-01T13:59:59.000Z' };
  ENV.VPB_SELF_RESTART = '1';
  var pp1 = vpaProspectPrice(ENV, PR, CX + 60 * DAY), pp2 = vpaProspectPrice(ENV, PR, CX + 90 * DAY);
  check('a cancelled free-month venue back on day 60, after its offer\'s month: the standard rate (INBOX 191.4; no 90 days for a trial)',
    pp1.founding === false && pp1.rate === 3 && !pp1.kept, pp1);
  check('and at 90 days: the standard rate too', pp2.rate === 3 && !pp2.kept, pp2);
  var PZ = { offer_rate: 2.5, cancelled_at: null, paused_at: '2026-12-01T14:00:00.000Z', first_signin_at: '2026-11-01T00:00:00.000Z', free_month_ends_at: '2026-12-01T13:59:59.000Z' };
  check('a PAUSED prospect (never pressed Cancel) is not covered: past its grace, the standard rate', vpaProspectPrice(ENV, PZ, Date.parse('2027-01-10T00:00:00.000Z')).rate === 3);
  ENV.VPB_SELF_RESTART = '';
  check('with the restart switched off, the same trial rule (it is the rule, not a switch)', !vpaProspectPrice(ENV, PR, CX + 60 * DAY).kept && vpaProspectPrice(ENV, PR, CX + 60 * DAY).rate === 3);


  section('10. A bill still owing from before: coming back pays it first (Dean, 2 Dec 2026, INBOX 1032 + 1033)');
  /* The old rule (open question 20: "call us" when owed more than 90 days) is gone. Any age, any amount: the quote shows it,
     the restart pays each bill on its own Stripe invoice FIRST, and only then starts the new plan. A bill not paid: no new
     plan, nothing switched on, nothing changed here. HQ told once. Never a block or a flag. */
  function bill(A, id, cents, status, ms) { var inv = { id: id, customer: A.cus, status: status, amount_due: cents, amount_remaining: cents, amount_paid: 0,
    created: Math.floor(ms / 1000), hosted_invoice_url: 'https://invoice.stripe.com/i/acct_test/' + id }; ST.invoices.push(inv); return inv; }
  function pays() { return ST.posts.filter(function (x) { return /^invoices\/[^/]+\/pay$/.test(x.path); }); }
  function subPostsN() { return ST.posts.filter(function (x) { return x.path === 'subscriptions' && x.method === 'POST'; }).length; }
  function onlyExpected(extra) { return stripeCalls.every(function (c) { var path = c.url.split('api.stripe.com/v1/')[1].split('?')[0];
    return c.method === 'GET' || (c.method === 'POST' && (/^invoices\/[^/]+\/pay$/.test(path) || (extra || []).indexOf(path) !== -1)); }); }
  function tickets(A) { return (DB.vp_help_tickets || []).filter(function (t) { return t.venue_id === A.vid; }); }
  function toVenue(A) { return sent.filter(function (m) { return JSON.stringify(m.to || '').indexOf(A.f().contact_email) !== -1; }).length; }
  function noCallUs(x) { var t = JSON.stringify(x); return !/call us|07 5228 3667|blocked|banned|failed card|do not contact/i.test(t); }
  var T10 = at2(2026, 12, 4, 10, 0);

  /* a) control: nothing owing */
  var O0 = paidLeft({ name: 'Nothing Owing Hotel' });
  bill(O0, 'in_void', 4500, 'void', at2(2026, 10, 23, 0)); bill(O0, 'in_done', 4500, 'paid', at2(2026, 10, 23, 0));
  var o0q = await quoteAt(O0, T10), o0r = await restartAt(O0, T10);
  check('nothing owing (a void and a paid invoice only): the quote has no owing, the restart makes 0 pay calls and exactly 1 subscription',
    !('owing' in o0q.body) && o0q.body.mode === 'confirm' && o0r.status === 200 && pays().length === 0 && newSubs() === 1 && tickets(O0).length === 0, [o0q.body, o0r.body, pays().length]);

  /* b) one bill, card saved: the full happy path */
  var O1 = paidLeft({ name: 'One Bill Hotel' });
  bill(O1, 'in_oct', 4500, 'open', at2(2026, 10, 23, 0));
  var o1q = await quoteAt(O1, T10);
  check('one bill owing: the quote says $45.00, its month, and today\'s total ($45.00 + $50.00 first month = $95.00), BEFORE any tap',
    o1q.body.can_restart === true && o1q.body.mode === 'confirm' && o1q.body.owing && o1q.body.owing.total === '$45.00' && o1q.body.owing.total_cents === 4500 && o1q.body.owing.count === 1 &&
    JSON.stringify(o1q.body.owing.bills) === JSON.stringify([{ month: 'October 2026', amount: '$45.00' }]) && o1q.body.today === '$50.00' && o1q.body.today_total === '$95.00' && o1q.body.today_total_cents === 9500, o1q.body);
  check('the quote wrote nothing, charged nothing, told nobody, and carries no invoice id or link', writes().length === 0 && ST.charges.length === 0 && tickets(O1).length === 0 &&
    !/in_oct|invoice\.stripe\.com/.test(JSON.stringify(o1q.body)) && noCallUs(o1q.body), o1q.body);
  var o1r = await restartAt(O1, T10);
  var o1pay = pays();
  var payAt = ST.posts.indexOf(o1pay[0]), subAt = ST.posts.map(function (x) { return x.path; }).indexOf('subscriptions');
  check('the restart: EXACTLY 1 pay call (in_oct, the saved card pm_card_1, off_session, keyed oldbill:in_oct:pm_card_1), EXACTLY 1 charge of 4500, then EXACTLY 1 subscription',
    o1r.status === 200 && o1r.body.restarted === true && o1pay.length === 1 && o1pay[0].path === 'invoices/in_oct/pay' && o1pay[0].form.payment_method === 'pm_card_1' && o1pay[0].form.off_session === 'true' &&
    o1pay[0].key === 'oldbill:in_oct:pm_card_1' && ST.charges.length === 1 && ST.charges[0].cents === 4500 && newSubs() === 1 && subPostsN() === 1, [o1r.body, o1pay, ST.charges]);
  check('the old bill is paid BEFORE the new subscription is asked for', payAt >= 0 && subAt > payAt, [payAt, subAt]);
  check('the pay call sends no amount and no tax: Stripe pays what it holds (GST as Stripe made it)', !('amount' in o1pay[0].form) && !/tax|gst/i.test(JSON.stringify(o1pay[0].form)), o1pay[0].form);
  check('every Stripe call was a GET or one of the two expected POSTs (the bill, the subscription)', onlyExpected(['subscriptions']), stripeCalls.map(function (c) { return c.method + ' ' + c.url; }));
  check('back on like any paying venue: active, no reason, no clock, not cancelling, the account card_on_file on the new subscription',
    O1.v.status === 'active' && O1.v.suspended_reason === null && O1.v.closed_at === null && O1.v.cancel_at_period_end === false && O1.f().status === 'card_on_file' && O1.f().stripe_subscription_id === ST.created[0].sub.id, [O1.v, O1.f()]);
  check('the answer says the bill is paid; the audit trail has one old-bill-paid row and venue_restarted with old_bill_paid_cents 4500',
    o1r.body.old_bill_paid === '$45.00' && DB.vp_admin_audit.filter(function (x) { return x.action === 'venue_restart_old_bill_paid' && x.target === 'venue:' + O1.vid && x.detail.paid_cents === 4500; }).length === 1 &&
    DB.vp_admin_audit.filter(function (x) { return x.action === 'venue_restarted' && x.target === 'venue:' + O1.vid && x.detail.old_bill_paid_cents === 4500; }).length === 1, o1r.body);
  var t1 = tickets(O1);
  check('HQ told ONCE: one normal-priority Accounts ticket naming the venue, the amount and the month, and one email each to support@ and Dean; NOTHING to the venue',
    t1.length === 1 && t1[0].priority === 'normal' && t1[0].category === 'accounts' && /Coming back with a bill from before: One Bill Hotel \(left 2026-12-02\)/.test(t1[0].subject) && /\$45\.00/.test(t1[0].message) && /October 2026/.test(t1[0].message) &&
    sent.filter(function (m) { return /One Bill Hotel/.test(m.subject || ''); }).length === 2 && toVenue(O1) === 0, [t1, sent.map(function (m) { return [m.to, m.subject]; })]);
  var o1again = await restartAt(O1, T10 + 60000), o1q2 = await quoteAt(O1, T10 + 60000);
  check('a refresh / tap after: already back on, Stripe not asked to pay or start anything again', o1again.body.already === true && o1q2.body.already === true && pays().length === 1 && subPostsN() === 1 && ST.charges.length === 1, [o1again.body, o1q2.body]);

  /* c) two bills, oldest first; void, paid and draft ones left out; a big debt shows in full */
  var O2 = paidLeft({ name: 'Two Bills Hotel' });
  bill(O2, 'in_nov', 5000, 'open', at2(2026, 11, 23, 0)); bill(O2, 'in_sep', 495000, 'uncollectible', at2(2026, 9, 23, 0));
  bill(O2, 'in_v', 9900, 'void', at2(2026, 8, 1, 0)); bill(O2, 'in_d', 7700, 'draft', at2(2026, 11, 30, 0));
  var o2q = await quoteAt(O2, T10);
  check('two bills ($4950.00 marked uncollectible in September, $50.00 open in November): $5000.00 in all, oldest first, no cap, void/draft left out',
    o2q.body.owing && o2q.body.owing.total === '$5000.00' && o2q.body.owing.count === 2 && JSON.stringify(o2q.body.owing.bills) === JSON.stringify([{ month: 'September 2026', amount: '$4950.00' }, { month: 'November 2026', amount: '$50.00' }]) &&
    o2q.body.today_total === '$5050.00', o2q.body);
  var o2r = await restartAt(O2, T10);
  check('both bills paid, in that order, EXACTLY 2 charges (495000 then 5000), then EXACTLY 1 subscription',
    o2r.status === 200 && pays().map(function (x) { return x.path; }).join(' ') === 'invoices/in_sep/pay invoices/in_nov/pay' && ST.charges.map(function (c) { return c.cents; }).join(',') === '495000,5000' && newSubs() === 1, [o2r.body, pays()]);

  /* d) the card is refused for the bill: NOTHING restarts, nothing changes */
  var O3 = paidLeft({ name: 'Refused Bill Hotel' });
  bill(O3, 'in_r', 4500, 'open', at2(2026, 10, 23, 0)); ST.payDecline.in_r = 'insufficient_funds';
  var v3before = JSON.stringify(O3.v), f3before = JSON.stringify(O3.f()), k3 = keptSnap();
  var o3r = await restartAt(O3, T10);
  check('refused: 402, the bank\'s own reason, "nothing has been charged", "your plan has not started", and that bill\'s own Stripe page to pay with another card',
    o3r.status === 402 && o3r.body.old_bill_failed === true && o3r.body.mode === 'pay_old' && o3r.body.pay_url === 'https://invoice.stripe.com/i/acct_test/in_r' &&
    /not enough funds/.test(o3r.body.error) && /nothing has been charged/.test(o3r.body.error) && /plan has not started/.test(o3r.body.error) && noCallUs(o3r.body), o3r.body);
  check('refused: EXACTLY 1 pay call, 0 charges, 0 subscriptions, 0 card pages; the venue and the account exactly as they were',
    pays().length === 1 && ST.charges.length === 0 && subPostsN() === 0 && ST.sessions.length === 0 && JSON.stringify(O3.v) === v3before && JSON.stringify(O3.f()) === f3before && keptSnap() === k3, [pays().length, O3.v]);
  check('every Stripe call was a GET or the one pay POST', onlyExpected([]), stripeCalls.map(function (c) { return c.method + ' ' + c.url; }));
  var o3r2 = await restartAt(O3, T10 + 120000);
  check('a second try on the same card: still nothing started (Stripe replays the refusal for the same key), still ONE ticket for HQ',
    o3r2.status === 402 && subPostsN() === 0 && ST.charges.length === 0 && tickets(O3).length === 1 && /Refused Bill Hotel/.test(tickets(O3)[0].subject) && toVenue(O3) === 0, [o3r2.body, tickets(O3)]);
  ST.payDecline = {};
  ST.customers[O3.cus].invoice_settings.default_payment_method = { id: 'pm_card_2', card: { brand: 'mastercard', last4: '5555' } };
  var o3r3 = await restartAt(O3, T10 + 600000);
  check('a new card saved: the bill paid on it (key oldbill:in_r:pm_card_2), then the plan; HQ still told only ONCE for this leaving',
    o3r3.status === 200 && o3r3.body.restarted === true && ST.charges.length === 1 && ST.charges[0].pm === 'pm_card_2' && pays()[pays().length - 1].key === 'oldbill:in_r:pm_card_2' && newSubs() === 1 && tickets(O3).length === 1, [o3r3.body, ST.charges]);

  /* e) part-paid: the first bill went through, the second refused */
  var O4 = paidLeft({ name: 'Part Paid Hotel' });
  bill(O4, 'in_a', 4500, 'open', at2(2026, 10, 23, 0)); bill(O4, 'in_b', 5000, 'open', at2(2026, 11, 23, 0)); ST.payDecline.in_b = 'expired_card';
  var o4r = await restartAt(O4, T10);
  check('part-paid: the words say $45.00 went through and $50.00 is still owing, the plan has not started; EXACTLY 2 pay calls, 1 charge, 0 subscriptions, still off',
    o4r.status === 402 && /\$45\.00 of the bill from before went through/.test(o4r.body.error) && /\$50\.00 is still owing/.test(o4r.body.error) && /plan has not started/.test(o4r.body.error) &&
    o4r.body.pay_url === 'https://invoice.stripe.com/i/acct_test/in_b' && pays().length === 2 && ST.charges.length === 1 && subPostsN() === 0 && O4.v.status === 'suspended' && noCallUs(o4r.body), o4r.body);
  var o4q = await quoteAt(O4, T10 + 60000);
  check('the next quote shows only what is left: $50.00, November 2026', o4q.body.owing && o4q.body.owing.total === '$50.00' && o4q.body.owing.count === 1 && o4q.body.owing.bills[0].month === 'November 2026', o4q.body);
  ST.payDecline = {}; ST.customers[O4.cus].invoice_settings.default_payment_method = { id: 'pm_card_4', card: { brand: 'visa', last4: '4444' } };
  var o4r2 = await restartAt(O4, T10 + 120000);
  check('then a new card: only the $50.00 left is paid (EXACTLY 2 charges in all), the plan starts, and HQ was still told only ONCE for this leaving',
    o4r2.status === 200 && o4r2.body.restarted === true && ST.charges.length === 2 && ST.charges[1].invoice === 'in_b' && ST.charges[1].cents === 5000 && newSubs() === 1 && tickets(O4).length === 1, [o4r2.body, ST.charges, tickets(O4)]);

  /* f) a double tap: one charge, one subscription */
  var O5 = paidLeft({ name: 'Double Tap Bill Hotel' });
  bill(O5, 'in_dt', 4500, 'open', at2(2026, 10, 23, 0));
  var b5 = await withClock(T10, function () { return Promise.all([call('/account/restart', { venue_id: O5.vid }, AS(O5.owner, O5.vid)), call('/account/restart', { venue_id: O5.vid }, AS(O5.owner, O5.vid))]); });
  check('two taps at once: EXACTLY 1 real charge (the second pay is Stripe replaying the same key), EXACTLY 1 subscription, back on',
    ST.charges.length === 1 && newSubs() === 1 && pays().every(function (x) { return x.key === 'oldbill:in_dt:pm_card_1'; }) && O5.v.status === 'active' && b5[0].status === 200 && b5[1].status === 200, [b5[0].body, b5[1].body, ST.charges]);
  var O5b = paidLeft({ name: 'In Flight Bill Hotel' });
  bill(O5b, 'in_if', 4500, 'open', at2(2026, 10, 23, 0)); ST.inflight = true;
  var o5b = await restartAt(O5b, T10); ST.inflight = false;
  check('a tap while Stripe is still paying the first: "already on its way", 0 subscriptions, still off', o5b.status === 409 && subPostsN() === 0 && O5b.v.status === 'suspended', o5b.body);

  /* g) no card saved: the bill's own Stripe page, nothing charged here */
  var O6 = paidLeft({ name: 'No Card Bill Hotel', card: false });
  bill(O6, 'in_nc', 4500, 'open', at2(2026, 10, 23, 0));
  var o6q = await quoteAt(O6, T10), o6r = await restartAt(O6, T10);
  check('no card saved: the quote says pay_old with the amount; the tap answers that bill\'s Stripe page; 0 POSTs to Stripe, 0 card pages, still off',
    o6q.body.mode === 'pay_old' && o6q.body.owing.total === '$45.00' && o6r.status === 200 && o6r.body.mode === 'pay_old' && o6r.body.pay_url === 'https://invoice.stripe.com/i/acct_test/in_nc' &&
    writes().length === 0 && ST.sessions.length === 0 && O6.v.status === 'suspended' && tickets(O6).length === 1, [o6q.body, o6r.body]);
  ST.invoices[0].status = 'paid'; ST.invoices[0].amount_remaining = 0;   // paid on Stripe's page
  var o6q2 = await quoteAt(O6, T10 + 3600000);
  check('once paid on Stripe\'s page: the normal come-back (a card page for the plan), nothing owing', o6q2.body.mode === 'card' && !('owing' in o6q2.body), o6q2.body);

  /* h) Stripe cannot be read, or the answer is unclear */
  var O7 = paidLeft({ name: 'Stripe Down Hotel' });
  bill(O7, 'in_sd', 4500, 'open', at2(2026, 10, 23, 0)); ST.listFail = true;
  var o7q = await quoteAt(O7, T10), o7r = await restartAt(O7, T10); ST.listFail = false;
  check('the bill list cannot be read: no restart, "nothing has been charged", 0 POSTs (an outage is never the way round the bill)',
    o7q.body.can_restart === false && o7r.status === 503 && /Nothing has been charged/.test(o7r.body.error) && writes().length === 0 && O7.v.status === 'suspended', [o7q.body, o7r.body]);
  var O8 = paidLeft({ name: 'Unclear Answer Hotel' });
  bill(O8, 'in_ua', 4500, 'open', at2(2026, 10, 23, 0)); ST.payDecline.in_ua = 'api'; ST.invReadFail = true;
  var o8r = await restartAt(O8, T10); ST.invReadFail = false;
  check('a Stripe fault on the pay AND the invoice cannot be re-read: 502 "refresh in a minute", never claims nothing was charged, 0 subscriptions, still off',
    o8r.status === 502 && /refresh this page in a minute/.test(o8r.body.error) && !/nothing has been charged/i.test(o8r.body.error) && subPostsN() === 0 && O8.v.status === 'suspended', o8r.body);
  var o8r2 = await restartAt(O8, T10 + 60000);
  check('a Stripe fault on the pay, invoice still open: "We could not take the payment", nothing charged, plan not started, 0 subscriptions',
    o8r2.status === 402 && /^We could not take the payment for the bill from before/.test(o8r2.body.error) && subPostsN() === 0, o8r2.body);
  var O9 = paidLeft({ name: 'Bank Confirm Hotel' });
  bill(O9, 'in_bc', 4500, 'open', at2(2026, 10, 23, 0)); ST.payDecline.in_bc = 'action';
  var o9r = await restartAt(O9, T10);
  check('Stripe answers 200 but the bill is still open (the bank wants the owner to confirm): NOT treated as paid, 0 subscriptions, the bill\'s page offered',
    o9r.status === 402 && o9r.body.pay_url === 'https://invoice.stripe.com/i/acct_test/in_bc' && subPostsN() === 0 && O9.v.status === 'suspended', o9r.body);
  var O10 = paidLeft({ name: 'Paid Meanwhile Hotel' });
  bill(O10, 'in_pm', 4500, 'open', at2(2026, 10, 23, 0)); ST.paidElsewhere = { in_pm: true };
  var o10 = await restartAt(O10, T10);
  check('a bill paid on Stripe\'s page between the quote and the tap: Stripe says already paid, the invoice says paid, so it counts and the plan starts; 0 charges here, 1 subscription',
    o10.status === 200 && o10.body.restarted === true && ST.charges.length === 0 && newSubs() === 1 && O10.v.status === 'active', [o10.body, ST.charges]);

  var O11 = paidLeft({ name: 'Paid Then Refused Hotel' });
  bill(O11, 'in_pr', 4500, 'open', at2(2026, 10, 23, 0)); ST.decline = 'insufficient_funds';
  var o11 = await restartAt(O11, T10);
  check('the bill paid, then the card refused for the first month: says the bill is paid and the month was not charged; 1 charge, 0 subscriptions, still off; HQ told it is PAID',
    o11.status === 402 && /^Thanks, the bill from before is paid\. Your card was not accepted for your first month, so that has not been charged\./.test(o11.body.error) && ST.charges.length === 1 && newSubs() === 0 &&
    O11.v.status === 'suspended' && tickets(O11).length === 1 && /bill from before is PAID/.test(tickets(O11)[0].message), [o11.body, tickets(O11)]);
  ST.decline = null; ST.customers[O11.cus].invoice_settings.default_payment_method = { id: 'pm_card_3', card: { brand: 'visa', last4: '3333' } };
  var o11b = await restartAt(O11, T10 + 60000);
  check('and the next tap on a new card is the normal restart: no pay call (nothing owing), 1 subscription, back on, still ONE ticket',
    o11b.status === 200 && pays().length === 1 && newSubs() === 1 && O11.v.status === 'active' && tickets(O11).length === 1, o11b.body);

  /* i) the page's words, from the quote (WORDS FOR MAIN in builds/row-failed-card-2dec.md) */
  var w1 = restartView(o1q.body);
  check('the page, one bill and a card: "Pay $95.00 today and come back on Visa ending 4242", the month and amount, the total split (bill + first month), and the safety line',
    w1.owing === true && w1.label === 'Pay $95.00 today and come back on Visa ending 4242' &&
    w1.note.indexOf('There is $45.00 still owing on your last bill (October 2026: $45.00). Coming back pays that first, then your first month: $95.00 today on Visa ending 4242 ($45.00 for the bill owing and $50.00 for your first month), then $50.00 a month.') === 0 &&
    /If a payment does not go through, your plan does not start and nothing else is charged\./.test(w1.note), w1);
  var w2 = restartView(o6q.body);
  check('the page, no card: "Pay the $45.00 from before", Stripe\'s secure page, then come back here', w2.label === 'Pay the $45.00 from before' && /Pay it on Stripe’s secure page with any card, then come back to this page to start again/.test(w2.note), w2);
  var w3 = restartView(o2q.body);
  check('the page, two bills: both months listed, oldest first', /still owing on your last 2 bills \(September 2026: \$4950\.00, November 2026: \$50\.00\)/.test(w3.note) && /\(\$5000\.00 for the bills owing and \$50\.00 for your first month\)/.test(w3.note) && w3.label === 'Pay $5050.00 today and come back on Visa ending 4242', w3);
  check('no page word says call us, blocked, banned, failed card, unpaid; no em dash; lowercase venueplay',
    [w1, w2, w3].every(function (x) { var t = x.label + ' ' + x.note; return noCallUs(t) && !/unpaid|overdue|debt/i.test(t) && !/[—–]/.test(t) && !/VenuePlay/.test(t); }), [w1, w2, w3]);
  var BH = readFile('venueplay/app/billing.html');
  check('the page opens a pay link only on invoice.stripe.com, and shows the refusal words (not red) with a "Pay it with another card" button',
    /r\.pay_url && \/\^https:\\\/\\\/invoice\\\.stripe\\\.com\\\/\/\.test\(r\.pay_url\)/.test(BH) && /btn\.textContent = "Pay it with another card"/.test(BH) && /The bill from before is paid and your games are on again\./.test(BH));


  /* j) REVIEW FIXES (2 Dec 2026, builds/review-failed-card-billing-2dec.md F1, F2, S1, S2, S4, the cap). */
  section('10b. Review fixes: no venue mail on a refused old bill, today\'s total with a discount, honest lost answers, the cap');
  /* F1: Stripe's own invoice.payment_failed for the OLD bill, as it is sent when the come-back's pay is refused (an ended
     subscription's invoice: status open, parent.subscription_details.subscription = the old id the account still holds). */
  function pfEvent(A, invId, tries, cents) { return { id: 'evt_pf_' + invId + '_' + tries, object: 'event', type: 'invoice.payment_failed', data: { object: {
    id: invId, object: 'invoice', customer: A.cus, customer_email: A.f().contact_email, status: 'open', billing_reason: 'subscription_cycle', collection_method: 'charge_automatically',
    attempt_count: tries, attempted: true, amount_due: cents, amount_remaining: cents, amount_paid: 0, currency: 'aud', hosted_invoice_url: 'https://invoice.stripe.com/i/acct_test/' + invId,
    parent: { type: 'subscription_details', subscription_details: { subscription: A.oldSub } } } } }; }
  function venueMail(A) { return sent.filter(function (m) { return JSON.stringify(m.to || '').indexOf(A.f().contact_email) !== -1; }).length; }
  var SUSP_AT = vpaFailuresBeforeSuspend('monthly');
  var HELP_LINE = 'Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).';   // VP_SUPPORT_HOURS_LINE, the normal footer line
  var P1 = paidLeft({ name: 'Refused Old Bill Ended Hotel', reason: 'ended' });
  bill(P1, 'in_pf1', 4500, 'open', at2(2026, 10, 23, 0)); ST.payDecline.in_pf1 = 'insufficient_funds';
  var p1r = await restartAt(P1, T10);
  var p1v = JSON.stringify(P1.v), p1f = JSON.stringify(P1.f()), p1sent = sent.length, p1aud = DB.vp_admin_audit.length;
  await withClock(T10 + 5000, function () { return vpaHandleStripeEvent(ENV, pfEvent(P1, 'in_pf1', SUSP_AT + 1, 4500)); });
  check('F1: the come-back\'s refused old bill (failed card, Stripe ended it): Stripe\'s invoice.payment_failed sends EXACTLY 0 mails (0 to the venue, 0 to anyone), suspends nothing, writes nothing',
    p1r.status === 402 && venueMail(P1) === 0 && sent.length - p1sent === 0 && JSON.stringify(P1.v) === p1v && JSON.stringify(P1.f()) === p1f && DB.vp_admin_audit.length - p1aud === 0,
    [p1r.status, sent.slice(p1sent).map(function (m) { return [m.to, m.subject]; }), P1.v]);
  var P2 = paidLeft({ name: 'Refused Old Bill Cancelled Hotel' });   // the owner's own cancel (reason cancelled, closed_at set)
  bill(P2, 'in_pf2', 4500, 'open', at2(2026, 10, 23, 0));
  var p2sent = sent.length, p2v = JSON.stringify(P2.v);
  await withClock(T10, function () { return vpaHandleStripeEvent(ENV, pfEvent(P2, 'in_pf2', 1, 4500)); });
  check('F1: the same for a venue its owner cancelled: EXACTLY 0 mails, nothing changed', sent.length - p2sent === 0 && venueMail(P2) === 0 && JSON.stringify(P2.v) === p2v, sent.slice(p2sent).map(function (m) { return [m.to, m.subject]; }));
  /* The positive control: a CURRENT, active venue on its live subscription. The normal dunning is unchanged. */
  var P3 = paidLeft({ name: 'Current Card Hotel', live: true });
  P3.v.status = 'active'; P3.v.suspended_reason = null; P3.v.closed_at = null; P3.v.cancel_at_period_end = false;
  var p3sent = sent.length;
  await withClock(T10, function () { return vpaHandleStripeEvent(ENV, pfEvent(P3, 'in_cur', 1, 5000)); });
  check('F1 control: a current active venue\'s first failed try still emails the venue EXACTLY 1 ("did not go through") and suspends nothing',
    venueMail(P3) === 1 && sent.length - p3sent === 1 && /did not go through/i.test(JSON.stringify(sent[sent.length - 1])) && P3.v.status === 'active', [sent.slice(p3sent).map(function (m) { return [m.to, m.subject]; }), P3.v]);
  await withClock(T10 + 86400000, function () { return vpaHandleStripeEvent(ENV, pfEvent(P3, 'in_cur', SUSP_AT, 5000)); });
  check('F1 control: the try that uses up the grace emails EXACTLY 1 more (2 in all) and suspends it for non-payment, as before',
    venueMail(P3) === 2 && P3.v.status === 'suspended' && P3.v.suspended_reason === 'nonpayment', [venueMail(P3), P3.v]);
  check('F1 unit: an account has left only when EVERY venue is off because it left (ended / cancelled / a closed_at clock)',
    vpaAccountHasLeft([{ status: 'suspended', suspended_reason: 'ended' }]) === true && vpaAccountHasLeft([{ status: 'suspended', suspended_reason: 'cancelled' }]) === true &&
    vpaAccountHasLeft([{ status: 'suspended', suspended_reason: 'nonpayment', closed_at: '2026-12-02T05:00:00.000Z' }]) === true &&
    vpaAccountHasLeft([{ status: 'suspended', suspended_reason: 'nonpayment', closed_at: null }]) === false && vpaAccountHasLeft([{ status: 'active', suspended_reason: 'ending' }]) === false &&
    vpaAccountHasLeft([{ status: 'suspended', suspended_reason: 'ended' }, { status: 'active', suspended_reason: null }]) === false && vpaAccountHasLeft([]) === false);

  /* S2: invoice.paid for the old bill does not apply a player cut set before the venue left. */
  var P4 = paidLeft({ name: 'Old Bill Pending Cut Hotel', reason: 'ended' }); P4.v.pending_players = 10;
  await withClock(T10, function () { return vpaHandleStripeEvent(ENV, { id: 'evt_paid_old', type: 'invoice.paid', data: { object: { id: 'in_old_paid', customer: P4.cus, customer_email: P4.f().contact_email,
    status: 'paid', billing_reason: 'subscription_cycle', amount_due: 4500, amount_paid: 4500, amount_remaining: 0, currency: 'aud', parent: { subscription_details: { subscription: P4.oldSub } } } } }); });
  check('S2: invoice.paid for an old bill of a venue that has left: max_players stays 20 and the pending cut (10) stays pending, the venue stays off',
    P4.v.max_players === 20 && P4.v.pending_players === 10 && P4.v.status === 'suspended' && P4.v.suspended_reason === 'ended', P4.v);
  var P5 = paidLeft({ name: 'Renewal Pending Cut Hotel', live: true });
  P5.v.status = 'active'; P5.v.suspended_reason = null; P5.v.closed_at = null; P5.v.cancel_at_period_end = false; P5.v.pending_players = 10;
  await withClock(T10, function () { return vpaHandleStripeEvent(ENV, { id: 'evt_paid_cur', type: 'invoice.paid', data: { object: { id: 'in_renew', customer: P5.cus, customer_email: P5.f().contact_email,
    status: 'paid', billing_reason: 'subscription_cycle', amount_due: 5000, amount_paid: 5000, amount_remaining: 0, currency: 'aud', parent: { subscription_details: { subscription: P5.oldSub } },
    /* The plan line every Stripe renewal carries (28 Dec 2026, C-M1): it says which period the bill pays for, and it billed the 10. */
    lines: { data: [{ type: 'subscription', proration: false, quantity: 10, amount: 5000, period: { start: Math.floor(T10 / 1000), end: Math.floor(T10 / 1000) + 30 * 86400 } }] } } } }); });
  check('S2 control: a current venue\'s renewal still applies its pending cut: max_players 20 -> 10, pending cleared', P5.v.max_players === 10 && P5.v.pending_players === null && P5.v.status === 'active', P5.v);

  /* S1: the pay call's answer is LOST and the bill still reads open: never "nothing has been charged". */
  var P6 = paidLeft({ name: 'Lost Answer Hotel' });
  bill(P6, 'in_la', 4500, 'open', at2(2026, 10, 23, 0)); ST.payThrow = { in_la: true };
  var p6 = await restartAt(P6, T10); ST.payThrow = {};
  check('S1: the answer to the pay is lost, the bill reads open: 502 "We could not confirm ... refresh this page in a minute", NEVER "nothing has been charged", 0 subscriptions, still off',
    p6.status === 502 && /^We could not confirm the payment for the bill from before just now\. Please refresh this page in a minute to see where it is up to\. A bill is never charged twice\.$/.test(p6.body.error) &&
    !/nothing has been charged/i.test(JSON.stringify(p6.body)) && subPostsN() === 0 && P6.v.status === 'suspended' &&
    DB.vp_admin_audit.filter(function (x) { return x.action === 'venue_restart_old_bill_unknown' && x.target === 'venue:' + P6.vid && x.detail.lost_answer === true; }).length === 1, p6.body);
  var BH2 = readFile('venueplay/app/billing.html'), RT = lift(BH2, 'restartTap');
  check('S1 page: the tap\'s own fallback and lost-connection words never say "nothing has been charged"',
    !/Nothing has been charged/i.test(RT) && (RT.match(/RESTART_UNCONFIRMED/g) || []).length === 2 &&
    /var RESTART_UNCONFIRMED = "We could not confirm that just now\. Please refresh this page in a minute to see where it is up to before trying again\. A bill is never charged twice\.";/.test(BH2), RT.slice(0, 200));

  /* F2: a kept discount with a bill owing: today's TOTAL before the tap. 20 players x $2.50 = $50.00, 20% off = $40.00. */
  var P7 = paidLeft({ name: 'Discount Owing Hotel' });
  ST.subs[P7.oldSub].discounts = [{ coupon: { id: 'c_forever', percent_off: 20, duration: 'forever', valid: true } }];
  bill(P7, 'in_dk', 4500, 'open', at2(2026, 10, 23, 0));
  var p7q = await quoteAt(P7, T10), w7 = restartView(p7q.body);
  check('F2: kept 20% discount + $45.00 owing: the quote says first month $40.00 and today $85.00, before any tap',
    p7q.body.today === null && p7q.body.discount_kept === true && p7q.body.first_month === '$40.00' && p7q.body.first_month_cents === 4000 && p7q.body.today_total === '$85.00' && p7q.body.today_total_cents === 8500, p7q.body);
  check('F2 page: "Pay $85.00 today and come back on Visa ending 4242", and the note splits it ($45.00 for the bill owing and $40.00 for your first month with your discount)',
    w7.label === 'Pay $85.00 today and come back on Visa ending 4242' &&
    w7.note.indexOf('There is $45.00 still owing on your last bill (October 2026: $45.00). Coming back pays that first, then your first month: $85.00 today on Visa ending 4242 ($45.00 for the bill owing and $40.00 for your first month with your discount).') === 0, w7);
  check('F2 money: amount_off, percent_off, rounding to the nearest cent, and an exact half cent left to the words (null)',
    vpbCouponCents(5000, { amount_off: 500, currency: 'aud' }) === 4500 && vpbCouponCents(5000, { amount_off: 9000 }) === 0 && vpbCouponCents(5000, { percent_off: 33.3 }) === 3335 &&
    vpbCouponCents(5000, { percent_off: 33.33 }) === null && vpbCouponCents(5000, { amount_off: 500, currency: 'nzd' }) === null && vpbCouponCents(5000, {}) === null &&
    vpbCouponCents(5000, { percent_off: 20 }) === 4000, [vpbCouponCents(5000, { percent_off: 33.3 })]);
  var P8 = paidLeft({ name: 'Half Cent Hotel' });
  ST.subs[P8.oldSub].discounts = [{ coupon: { id: 'c_half', percent_off: 33.33, duration: 'forever', valid: true } }];
  bill(P8, 'in_hc', 4500, 'open', at2(2026, 10, 23, 0));
  var p8q = await quoteAt(P8, T10), w8 = restartView(p8q.body);
  check('F2 fallback: no exact figure (a half cent): no total claimed, and the words say the first month is charged in the same tap',
    !('today_total' in p8q.body) && !('first_month' in p8q.body) && w8.label === 'Pay the $45.00 owing and come back on Visa ending 4242' && /then your first month in the same tap on Visa ending 4242, less your discount\./.test(w8.note), [p8q.body, w8]);

  /* S4: "paused, bill owing" words: never left, cancelled or ended on the come-back screen; the rate limit says no "call us". */
  check('S4: no come-back owing words say left, cancelled or ended', [w1, w2, w3, w7, w8].every(function (x) { return !/\b(left|cancel+ed|ended)\b/i.test(x.label + ' ' + x.note); }), [w1.note, w7.note]);
  var RL2 = paidLeft({ name: 'Rate Limit Words Hotel', reason: 'archived' }), rl2 = null;
  for (var rj = 0; rj < 7; rj++) rl2 = await restartAt(RL2, at2(2026, 12, 7, 10, 0));
  check('S4: the 7th tap in an hour says exactly "Too many tries. Please try again in an hour." and the normal help line, no "or call us"',
    rl2.status === 429 && rl2.body.error === 'Too many tries. Please try again in an hour. ' + HELP_LINE && !/or call us/i.test(rl2.body.error), rl2.body);

  /* The cap: at most 24 bills paid in one come-back. 25: nothing starts. 24: all paid. */
  var P9 = paidLeft({ name: 'Too Many Bills Hotel' });
  for (var bi = 0; bi < 25; bi++) bill(P9, 'in_m' + (100 + bi), 100, 'open', at2(2026, 9, 1, 0) + bi * 3600000);
  var p9q = await quoteAt(P9, T10), p9r = await restartAt(P9, T10);
  var CAPW = 'There are more bills owing on this account than this page can pay in one go, so nothing has been charged. We will sort it out with you. ' + HELP_LINE;
  check('cap: 25 bills: the quote cannot restart and the tap is 409 with the exact words; EXACTLY 0 pay calls, 0 charges, 0 subscriptions, still off',
    p9q.body.can_restart === false && p9q.body.error === CAPW && !('too_many_bills' in p9q.body) && p9r.status === 409 && p9r.body.error === CAPW &&
    pays().length === 0 && ST.charges.length === 0 && subPostsN() === 0 && P9.v.status === 'suspended', [p9q.body, p9r.body]);
  check('cap: HQ told EXACTLY once (one ticket naming the 25 bills), NOTHING to the venue', tickets(P9).length === 1 && /There are 25 bills/.test(tickets(P9)[0].message) && toVenue(P9) === 0, tickets(P9));
  var P10 = paidLeft({ name: 'Twenty Four Bills Hotel' });
  for (var bj = 0; bj < 24; bj++) bill(P10, 'in_n' + (100 + bj), 100, 'open', at2(2026, 9, 1, 0) + bj * 3600000);
  var p10 = await restartAt(P10, T10);
  check('cap control: 24 bills: all 24 paid (EXACTLY 24 pay calls, 24 charges), then EXACTLY 1 subscription, back on',
    p10.status === 200 && pays().length === 24 && ST.charges.length === 24 && newSubs() === 1 && P10.v.status === 'active', [p10.status, p10.body, pays().length]);

  section('11. Paused, bill owing: a failed card comes back at ANY age by paying the bill (Dean, INBOX 1032 + 1033; built 4 Dec 2026, INBOX 1100)');
  /* A failed card Stripe gave up on is 'ended' WITH the failed-card clock (nonpayment_since, migration 233). It is never held at
     90 days with "call us": it pays the bill and comes back. An owner's own ending (no clock, or cancel_at_period_end) keeps
     every rule it had. */
  /* THE REAL DATABASE ANSWERS ONLY THE COLUMNS ASKED FOR. The rig hands back whole rows, so a read that never asks for the
     failed-card clock would still "see" it here and the check could not fail. From this section on, a vp_venues read with a
     select gets exactly its columns (and a column the real table lacks would be a 400 there). */
  var PROJ_ON = true, preProj = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    var u = String(url), mth = (opts && opts.method) || 'GET';
    var pm = PROJ_ON && mth === 'GET' && /\/rest\/v1\/vp_venues\?/.test(u) ? /[?&]select=([^&]*)/.exec(u) : null;
    if (!pm || decodeURIComponent(pm[1]) === '*') return preProj(url, opts);
    var want = decodeURIComponent(pm[1]).split(',').filter(Boolean);
    return preProj(url, opts).then(function (r) { if (!r.ok) return r; return r.json().then(function (rows) {
      if (!Array.isArray(rows)) return RS(r.status, rows);
      return RS(r.status, rows.map(function (x) { var o = {}; want.forEach(function (c) { if (c in x) o[c] = x[c]; }); return o; })); }); });
  };
  function failedCard(o) { var A = paidLeft(Object.assign({ reason: 'ended' }, o || {})); A.v.nonpayment_since = new Date(LEFT0 - 20 * DAY).toISOString(); return A; }
  var T200 = LEFT0 + 200 * DAY;   // well past the 90 days
  var F1 = failedCard({ name: 'Paused Bill Hotel' });
  bill(F1, 'in_f1', 4500, 'open', at2(2026, 11, 23, 0));
  var f1q = await quoteAt(F1, T200), f1w = restartView(f1q.body);
  check('11a: 200 days after Stripe gave up, the failed card CAN come back (no 90-day hold, no "call us"): bill_owing, the bill shown, no last day',
    f1q.body.can_restart === true && f1q.body.bill_owing === true && f1q.body.restart_until === null && f1q.body.restart_until_words === null &&
    f1q.body.owing && f1q.body.owing.count === 1 && f1q.body.owing.total === '$45.00' && noCallUs(f1q.body), f1q.body);
  check('11a: the page says the bill and the total, never "You can come back from here until", never left/cancelled/ended',
    f1w && /^Pay \$\d+\.\d\d today and come back on Visa ending 4242$/.test(f1w.label) && f1w.note.indexOf('There is $45.00 still owing on your last bill') === 0 &&
    !/come back from here until/.test(f1w.note) && !/\b(left|cancel+ed|ended|banned|blocked)\b/i.test(f1w.label + ' ' + f1w.note), f1w);
  check('11a: past its 90 days it is on the standard rate (the 90 days only decide the price), so its old rate is not promised',
    f1q.body.kept_previous === false, f1q.body);
  var f1r = await restartAt(F1, T200), f1charges = ST.charges.length, f1subs = newSubs();
  check('11b: one tap pays the bill FIRST (EXACTLY 1 charge, on in_f1) then EXACTLY 1 subscription; the venue is back on, its failed-card clock cleared',
    f1r.status === 200 && f1r.body.restarted === true && f1charges === 1 && ST.charges[0].invoice === 'in_f1' && f1subs === 1 &&
    F1.v.status === 'active' && F1.v.suspended_reason === null && F1.v.closed_at === null && !F1.v.nonpayment_since, [f1r.status, f1r.body, ST.charges, F1.v]);
  var f1r2 = await restartAt(F1, T200 + 60000);
  check('11b: a second pay tap (a double click, a refresh) charges NOTHING more: already back on, still exactly 1 charge and 1 subscription',
    (f1r2.body.already === true || f1r2.body.restarted === true) && ST.charges.length === 1 && newSubs() === 1, [f1r2.status, f1r2.body, ST.charges.length, newSubs()]);
  var f1s = await withClock(T200 + 120000, async function () { return call('/account/summary', {}, AS(F1.owner, F1.vid)); });
  check('11b: after it has paid it looks like any paying venue: /account/summary standing active', f1s.body.standing && f1s.body.standing.state === 'active', f1s.body.standing);

  /* Controls: a genuine cancellation is NOT this path. */
  var C1 = paidLeft({ name: 'Owner Ended Hotel', reason: 'ended' });
  var c1q = await quoteAt(C1, T200), c1r = await restartAt(C1, T200);
  check('11c control: an owner\'s ending (no failed-card clock) 200 days on is held exactly as before (410, held), nothing charged, no subscription',
    c1q.body.can_restart === false && c1q.body.held === true && c1r.status === 410 && ST.charges.length === 0 && newSubs() === 0 && C1.v.status === 'suspended', [c1q.body, c1r.status]);
  var C2 = failedCard({ name: 'Asked To Cancel Hotel' }); C2.v.cancel_at_period_end = true;
  var c2q = await quoteAt(C2, T200);
  check('11c control: an owner who had asked to cancel stays a cancellation even with the clock (the Mac lists\' rule): held at 200 days',
    c2q.body.can_restart === false && c2q.body.held === true && c2q.body.bill_owing !== true, c2q.body);
  var C3 = paidLeft({ name: 'Cancelled Venue Hotel', reason: 'cancelled' }); C3.v.nonpayment_since = new Date(LEFT0).toISOString();
  var c3q = await quoteAt(C3, T200);
  check('11c control: reason cancelled (the owner\'s cancel at period end) is never bill owing, whatever the clock says: held at 200 days',
    c3q.body.can_restart === false && c3q.body.held === true, c3q.body);
  var C4 = failedCard({ name: 'Purged Failed Card Hotel', purged: true });
  var c4q = await quoteAt(C4, T200);
  check('11c: a failed card whose player details are already gone (only if the purge switch was ever on) is held like any leaver: HQ sets it up by hand',
    c4q.body.can_restart === false && c4q.body.held === true, c4q.body);
  var F2 = failedCard({ name: 'Inside Ninety Hotel' });
  var f2q = await quoteAt(F2, LEFT0 + 10 * DAY);
  check('11d: inside the 90 days a failed card keeps its previous plan and price like any venue that comes back, and still shows no last day',
    f2q.body.can_restart === true && f2q.body.kept_previous === true && f2q.body.restart_until_words === null && f2q.body.bill_owing === true, f2q.body);

  /* Your account: the state is paused_bill_owing, and no "kept until, then deleted" date (its player details are held). */
  var F3 = failedCard({ name: 'Summary Paused Hotel' });
  var f3s = await withClock(T10, async function () { return call('/account/summary', {}, AS(F3.owner, F3.vid)); });
  check('11e: /account/summary: standing paused_bill_owing, no games, kept_until null (never "cancelled")',
    f3s.body.standing && f3s.body.standing.state === 'paused_bill_owing' && f3s.body.standing.games === false && f3s.body.standing.kept_until === null, f3s.body.standing);
  var C5 = paidLeft({ name: 'Summary Cancelled Hotel', reason: 'ended' });
  var c5s = await withClock(T10, async function () { return call('/account/summary', {}, AS(C5.owner, C5.vid)); });
  check('11e control: an owner\'s ending is still "cancelled" with its 90-day date', c5s.body.standing && c5s.body.standing.state === 'cancelled' && !!c5s.body.standing.kept_until, c5s.body.standing);
  check('11e pure: vpaFailedCardEnding needs suspended + ended + the clock + no cancel flag; vpaBillOwingPaused adds nonpayment',
    vpaFailedCardEnding({ status: 'suspended', suspended_reason: 'ended', nonpayment_since: 'x', cancel_at_period_end: false }) === true &&
    vpaFailedCardEnding({ status: 'suspended', suspended_reason: 'ended', nonpayment_since: null }) === false &&
    vpaFailedCardEnding({ status: 'suspended', suspended_reason: 'ended', nonpayment_since: 'x', cancel_at_period_end: true }) === false &&
    vpaFailedCardEnding({ status: 'active', suspended_reason: 'ended', nonpayment_since: 'x' }) === false &&
    vpaFailedCardEnding({ status: 'suspended', suspended_reason: 'cancelled', nonpayment_since: 'x' }) === false &&
    vpaBillOwingPaused({ status: 'suspended', suspended_reason: 'nonpayment' }) === true && vpaBillOwingPaused({ status: 'suspended', suspended_reason: 'cancelled' }) === false);

  /* No card saved, past the 90 days, nothing owing: Stripe's card page stays open 23 h (no last day caps it). */
  var F4 = failedCard({ name: 'No Card Paused Hotel', card: false });
  var f4r = await restartAt(F4, T200);
  check('11f: no card past 90 days, nothing owing: a card page (Stripe Checkout) open 23 hours, no charge',
    !!f4r.body.card_url && ST.sessions.length === 1 && Number(ST.sessions[0].form.expires_at) === Math.floor(T200 / 1000) + 23 * 3600 && ST.charges.length === 0, [f4r.body, ST.sessions[0] && ST.sessions[0].form.expires_at]);

  /* HQ > Cancelled > Invite them back: a failed card is not a leaver, so no win-back email. */
  var F5 = failedCard({ name: 'No Winback Hotel' });
  var sentBefore = sent.length;
  var f5i = await call('/admin/invite-back', { venue_id: F5.vid }, AS(ADMIN));
  check('11g: Invite them back refuses a venue paused with a bill owing (409, nothing sent)',
    f5i.status === 409 && /paused with a bill owing, not cancelled, so nothing was sent/.test(f5i.body.error || '') && sent.length === sentBefore, f5i);
  var C6 = paidLeft({ name: 'Winback Control Hotel', reason: 'ended' });
  var c6i = await call('/admin/invite-back', { venue_id: C6.vid }, AS(ADMIN));
  check('11g control: an owner\'s ending is still invited back (200, one email)', c6i.status === 200 && sent.length === sentBefore + 1, [c6i.status, c6i.body]);

  /* 11h: A DATABASE WITHOUT MIGRATION 233's COLUMN (review NICE, 4 Dec 2026: no suite pinned it). A read naming
     nonpayment_since gets the real 400 (42703), a write setting it too, and a select=* row has no such key. A failed card
     then reads exactly as an owner's ending did before: held past 90 days, "cancelled" with its date, invited back. */
  var NO233 = true, pre233 = globalThis.fetch, NOCOL = { code: '42703', message: 'column vp_venues.nonpayment_since does not exist' };
  globalThis.fetch = function (url, opts) {
    var u = decodeURIComponent(String(url)), mth = (opts && opts.method) || 'GET';
    if (NO233 && /\/rest\/v1\/vp_venues\?/.test(u)) {
      if (mth === 'GET' && /[?&]select=[^&]*nonpayment_since/.test(u)) return RS(400, NOCOL);
      if (mth === 'PATCH' && /nonpayment_since/.test(String((opts && opts.body) || ''))) return RS(400, NOCOL);
      if (mth === 'GET') return pre233(url, opts).then(function (r) { if (!r.ok) return r; return r.json().then(function (rows) {
        return RS(r.status, Array.isArray(rows) ? rows.map(function (x) { var o = Object.assign({}, x); delete o.nonpayment_since; return o; }) : rows); }); });
    }
    return pre233(url, opts);
  };
  var G1 = failedCard({ name: 'Old Database Hotel' });
  bill(G1, 'in_g1', 4500, 'open', at2(2026, 11, 23, 0));
  var chargesG = ST.charges.length, subsG = newSubs();
  var g1q = await quoteAt(G1, T200), g1r = await restartAt(G1, T200);
  check('11h: no column: a failed card 200 days on is held exactly like an owner\'s ending before (410, held, no bill_owing), nothing charged, no subscription',
    g1q.body.can_restart === false && g1q.body.held === true && g1q.body.bill_owing !== true && g1r.status === 410 &&
    ST.charges.length === chargesG && newSubs() === subsG && G1.v.status === 'suspended', [g1q.body, g1r.status]);
  var G2 = failedCard({ name: 'Old Database Summary Hotel' });
  var g2s = await withClock(T10, async function () { return call('/account/summary', {}, AS(G2.owner, G2.vid)); });
  check('11h: no column: /account/summary answers and reads "cancelled" with its 90-day date, as before', g2s.status === 200 &&
    g2s.body.standing && g2s.body.standing.state === 'cancelled' && !!g2s.body.standing.kept_until, [g2s.status, g2s.body.standing]);
  var G3 = failedCard({ name: 'Old Database Winback Hotel' }), sentG = sent.length;
  var g3i = await call('/admin/invite-back', { venue_id: G3.vid }, AS(ADMIN));
  check('11h: no column: Invite them back sends, as before (200, one email)', g3i.status === 200 && sent.length === sentG + 1, [g3i.status, g3i.body]);
  NO233 = false; globalThis.fetch = pre233;
  PROJ_ON = false; globalThis.fetch = preProj;

  section('12. Row 685: one plan, one charge, only the pub that came back (29 Dec 2026)');
  var T12 = at2(2026, 12, 4, 10, 0), NEXTDAY = T12 + 26 * 3600000;
  var liveSubs = function () { return Object.keys(ST.subs).filter(function (k) { return ST.subs[k].status === 'active'; }); };
  var madeAudit = function (A, act) { return DB.vp_admin_audit.filter(function (x) { return x.action === act && x.target === 'venue:' + A.vid; }); };
  /* Stripe makes and charges the plan; its answer never reaches us. mode 'list' also hides it from the look-up straight after. */
  var loseAnswer = async function (fn, hide) { var pre = globalThis.fetch, lost = false;
    globalThis.fetch = function (u, o) { var p = pre(u, o); if (!lost && /v1\/subscriptions$/.test(String(u)) && o && o.method === 'POST') { lost = true; if (hide) ST.subListFail = true; return p.then(function () { throw new Error('connection dropped'); }); } return p; };
    try { return await fn(); } finally { globalThis.fetch = pre; ST.subListFail = false; } };
  var L1 = paidLeft({ name: 'Lost Answer Hotel' });
  var l1 = await loseAnswer(function () { return restartAt(L1, T12); });
  check('M1: the answer is lost but Stripe has the plan: found there and then, back on, one plan', l1.status === 200 && l1.body.restarted === true && l1.body.charged === '$50.00' && newSubs() === 1 && L1.v.status === 'active' && L1.f().stripe_subscription_id === 'sub_new_1', [l1.status, l1.body]);
  var cases12 = [['the next day (Stripe has forgotten the key)', function () { ST.idem = {}; }], ['on a different card', function (A) { ST.customers[A.cus].invoice_settings.default_payment_method = { id: 'pm_card_2', card: { brand: 'visa', last4: '5555' } }; }],
    ['the next day with no card held', function (A) { ST.idem = {}; ST.customers[A.cus].invoice_settings.default_payment_method = null; ST.subs[A.oldSub].default_payment_method = null; }]];
  for (var ci = 0; ci < cases12.length; ci++) {
    var L2 = paidLeft({ name: 'Lost Twice Hotel ' + ci }), mail0 = sent.length;
    var l2 = await loseAnswer(function () { return restartAt(L2, T12); }, true);
    if (ci === 0) {
      check('M1: lost and not readable: 502 "could not confirm", never "nothing has been charged", still off', l2.status === 502 && /could not confirm/.test(l2.body.error || '') && !/othing has been charged/.test(l2.body.error || '') && L2.v.status === 'suspended', [l2.status, l2.body]);
      check('M1: and HQ is told, with an audit row on the venue', madeAudit(L2, 'venue_restart_unconfirmed').length === 1 && sent.slice(mail0).some(function (m) { return /payment not confirmed/.test(m.subject || ''); }), sent.slice(mail0).map(function (m) { return m.subject; }));
    }
    cases12[ci][1](L2);
    var l2q = await quoteAt(L2, NEXTDAY), l2r = await restartAt(L2, NEXTDAY);
    check('M1: back ' + cases12[ci][0] + ': the quote says the plan is running and $0 today', l2q.body.plan_running === true && l2q.body.today_cents === 0 && l2q.body.mode === 'confirm', l2q.body);
    check('M1: back ' + cases12[ci][0] + ': the SAME plan is used, no second plan or page, back on', l2r.status === 200 && l2r.body.restarted === true && newSubs() === 1 && liveSubs().length === 1 && ST.sessions.length === 0 && L2.v.status === 'active' && L2.f().stripe_subscription_id === 'sub_new_1', [l2r.status, l2r.body, liveSubs()]);
    if (ci === 1) check('M1: and that plan is billed to the card the page named', ST.subs.sub_new_1.default_payment_method === 'pm_card_2', ST.subs.sub_new_1.default_payment_method);
  }
  var L3 = paidLeft({ name: 'Server Error Hotel' }), real12 = stripeAnswer;
  stripeAnswer = function (m, p, f) { if (m === 'POST' && p === 'subscriptions') return [500, { error: { type: 'api_error', message: 'x' } }]; return real12(m, p, f); };
  var l3 = await restartAt(L3, T12); stripeAnswer = real12;
  check('M1: a Stripe server error is "could not confirm", never "nothing has been charged"', l3.status === 502 && /could not confirm/.test(l3.body.error || '') && !/othing has been charged/.test(l3.body.error || ''), l3.body);
  var L4 = paidLeft({ name: 'Account Write Hotel' }); FAIL['venueplay_founding:PATCH'] = 1;
  var l4 = await restartAt(L4, T12); FAIL = {}; ST.idem = {};
  check('M1: the plan number did not save: the page says the plan has started, HQ has a row', l4.status === 502 && /Your plan has started/.test(l4.body.error || '') && madeAudit(L4, 'venue_restart_half_done').length === 1 && L4.v.status === 'suspended', [l4.status, l4.body]);
  var l4r = await restartAt(L4, NEXTDAY);
  check('M1: and the next day the same plan is saved and the venue is on', l4r.status === 200 && newSubs() === 1 && L4.f().stripe_subscription_id === 'sub_new_1' && L4.v.status === 'active', [l4r.body, liveSubs()]);
  var L5 = paidLeft({ name: 'List Down Hotel' }); ST.subListFail = true;
  var l5 = await restartAt(L5, T12); ST.subListFail = false;
  check('M1: Stripe\'s plan list cannot be read: refused (503), no plan started', l5.status === 503 && newSubs() === 0 && L5.v.status === 'suspended', [l5.status, l5.body]);
  var L6 = paidLeft({ name: 'Other Plans Hotel' });
  [['sub_ended', 'canceled', L6.vid, false], ['sub_ending', 'active', L6.vid, true]].forEach(function (x) {
    ST.subs[x[0]] = { id: x[0], status: x[1], customer: L6.cus, cancel_at_period_end: x[3], metadata: { vp_restart: '1', venue_id: x[2] }, items: { data: [] } }; });
  var l6 = await restartAt(L6, T12);
  check('M1: a plan that ended, or one set to end, is never taken for this venue\'s', l6.status === 200 && newSubs() === 1 && L6.f().stripe_subscription_id === 'sub_new_1', [l6.body, L6.f().stripe_subscription_id]);
  var L7 = paidLeft({ name: 'Stray Plan Pub', live: true, players: 10, others: [{ name: 'Running Pub', players: 30 }] });
  ST.subs.sub_stray = { id: 'sub_stray', status: 'active', customer: L7.cus, metadata: { vp_restart: '1', venue_id: L7.vid }, items: { data: [] } };
  var l7 = await restartAt(L7, T12);
  check('M1: its own stray plan beside another pub\'s running plan: held for HQ (409), no line, still off', l7.status === 409 && ST.items.length === 0 && L7.v.status === 'suspended' && sent.some(function (m) { return /second plan is running/.test(m.subject || ''); }), [l7.status, l7.body]);
  var L8 = paidLeft({ name: 'Page After Lost Hotel' });
  await loseAnswer(function () { return restartAt(L8, T12); }, true);
  ST.subs.sub_page8 = { id: 'sub_page8', status: 'active', customer: L8.cus, metadata: { vp_restart: '1', venue_id: L8.vid }, items: { data: [] } }; sent.length = 0;
  await withClock(T12 + 60000, function () { return vpbRestartFromCheckout(ENV, { id: 'cs_8', client_reference_id: L8.fid, customer: L8.cus, subscription: 'sub_page8', metadata: { vp_restart: '1', venue_id: L8.vid } }); });
  check('M1: a card page paid after a lost answer: back on, and HQ is told of the other plan', L8.v.status === 'active' && sent.some(function (m) { return /Two come-back plans/.test(m.subject || '') && /sub_new_1/.test(m.html || ''); }), sent.map(function (m) { return m.subject; }));
  var L9 = paidLeft({ name: 'Half Paid Hotel' });
  ST.subs.sub_nine = { id: 'sub_nine', status: 'past_due', customer: L9.cus, created: 1, default_payment_method: 'pm_card_1', metadata: { vp_restart: '1', venue_id: L9.vid }, items: { data: [{ id: 'si_9', price: { id: 'price_F_M' }, quantity: 35 }] } };
  bill(L9, 'in_nine', 8750, 'open', T12 - DAY);
  var l9q = await quoteAt(L9, T12), l9 = await restartAt(L9, T12);
  check('M1: its running plan has an unpaid bill: that bill is paid, nothing more, no new plan, players put right', l9q.body.today_total === '$87.50' && l9.status === 200 && ST.charges.length === 1 && ST.charges[0].cents === 8750 && newSubs() === 0 && L9.f().stripe_subscription_id === 'sub_nine' && ST.subs.sub_nine.items.data[0].quantity === 20, [l9q.body, l9.body, ST.charges]);
  var w12 = restartView(l2q.body), w12b = restartView(l9q.body);
  check('M1: the page says nothing is charged today, and never "$0.00"', /^Switch .* back on$/.test(w12.label) && /nothing is charged today/.test(w12.note) && !/\$0\.00/.test(w12.label + w12.note), w12);
  check('M1: and with a bill owing, only the bill', /^Pay \$87\.50 today/.test(w12b.label) && /nothing else is charged today/.test(w12b.note) && !/\$0\.00/.test(w12b.label + w12b.note), w12b);
  var H1 = paidLeft({ name: 'Half Written Hotel' }), snapH = keptSnap(); FAIL['vp_venues:PATCH'] = 1;
  var realPatch = vpaPatch, blip = 1; FAIL = {};   // only the venue's own switch-on write fails, once
  vpaPatch = function (e, t, f, o) { if (blip && t === 'vp_venues' && o && o.status === 'active') { blip = 0; return Promise.reject(new Error('vp_venues update failed: blip')); } return realPatch(e, t, f, o); };
  var h1 = await restartAt(H1, T12);
  check('M2: the plan number saved, the switch-on failed: 502, still off, the account on the new plan', h1.status === 502 && H1.v.status === 'suspended' && H1.f().stripe_subscription_id === 'sub_new_1', [h1.status, h1.body]);
  var h1q = await quoteAt(H1, T12 + 60000), h1r = await restartAt(H1, T12 + 120000);
  check('M2: the next quote: the plan is running, $0 today, no part month', h1q.body.plan_running === true && h1q.body.today_cents === 0 && !('stub' in h1q.body), h1q.body);
  check('M2: the next tap only switches it on: no extra line, one plan, 20 players, the lists untouched', h1r.status === 200 && ST.items.length === 0 && newSubs() === 1 && H1.v.status === 'active' && H1.v.closed_at === null && ST.subs.sub_new_1.items.data[0].quantity === 20 && keptSnap() === snapH, [h1r.body, ST.items]);
  var H2 = paidLeft({ name: 'Left Again Hotel', others: [{ name: 'Joined Later Pub', players: 30, status: 'suspended', reason: 'ended' }] });
  await restartAt(H2, T12); await restartAt(H2, T12 + 60000, null, H2.others[0].id); var before12 = ST.items.length;
  H2.v.status = 'suspended'; H2.v.suspended_reason = 'cancelled'; H2.v.closed_at = new Date(T12 + 5 * DAY).toISOString(); H2.v.cancel_at_period_end = true;
  var h2 = await restartAt(H2, T12 + 10 * DAY);
  check('M2: a venue that came back, left again and returns to the running plan still pays its part month', h2.status === 200 && h2.body.kind === 'group' && before12 === 1 && ST.items.length === 2 && ST.items[1].amount === 3387, [h2.body, ST.items]);
  vpaPatch = realPatch;
  var offPub = function (n) { return paidLeft({ name: n, reason: 'ended', others: [{ name: 'Still Off Pub', players: 30, status: 'suspended', reason: 'ended' }] }); };
  /* Stripe's "paid" message for the first month lands just before each database write of the come-back, in turn. */
  var paidMsg = function (A) { return vpbApplyPendingOnInvoice(ENV, { id: 'in_first', subscription: 'sub_new_1', customer: A.cus, amount_paid: 5000, billing_reason: 'subscription_create' }); };
  var qtys = [];
  for (var wi = 1; wi <= 7; wi++) {
    var R1 = offPub('Race Pub ' + wi), preW = globalThis.fetch, wn = 0;
    globalThis.fetch = async function (u, o) { if (o && o.method === 'PATCH' && /\/rest\/v1\//.test(String(u)) && ++wn === wi) await paidMsg(R1); return preW(u, o); };
    var rr1 = await restartAt(R1, T12); globalThis.fetch = preW;   // read before any later bill could put a wrong count right
    qtys.push([rr1.status, wn >= Math.min(wi, 4), ST.subs.sub_new_1.items.data[0].quantity, R1.others[0].status, R1.others[0].cancel_at_period_end]);
  }
  check('M3: the "paid" message landing before any one of the writes: the plan stays at 20 players, the off pub never billed', qtys.every(function (q) { return q[0] === 200 && q[1] && q[2] === 20 && q[3] === 'suspended' && q[4] === true; }), qtys);
  var R2 = offPub('Mark Fails Pub'), preM = globalThis.fetch;
  globalThis.fetch = function (u, o) { if (o && o.method === 'PATCH' && /id=neq\./.test(String(u))) return RS(503, 'blip'); return preM(u, o); };
  var m2a = await restartAt(R2, T12); globalThis.fetch = preM;
  check('M3: the off pub cannot be marked: the account is not moved and nothing is switched on', m2a.status === 502 && R2.v.status === 'suspended' && R2.f().stripe_subscription_id === R2.oldSub, [m2a.status, m2a.body, R2.v.status]);
  var m2b = await restartAt(R2, T12 + 60000);
  check('M3: the next tap marks it and finishes: one plan, 20 billed next renewal', m2b.status === 200 && m2b.body.restarted === true && newSubs() === 1 && R2.others[0].cancel_at_period_end === true && (await vpbAccountTotal(ENV, R2.fid)) === 20, [m2b.body, R2.others[0]]);
  var lines = function () { return ST.items.filter(function (x) { return !x.deleted; }).map(function (x) { return x.amount; }); };
  var G12 = paidLeft({ name: 'Group Retry Hotel', live: true, players: 10, others: [{ name: 'Busy Pub', players: 30 }] }), realG = stripeAnswer, refuseQ = function (m, p, f) {
    if (m === 'POST' && /^subscription_items\//.test(p)) return [500, { error: { type: 'api_error', message: 'x' } }]; return realG(m, p, f); };
  stripeAnswer = refuseQ; var g12a = await restartAt(G12, T12), none12 = lines().length, g12b = await restartAt(G12, T12 + 60000), none12b = lines().length; stripeAnswer = realG;
  check('S1: the player change is refused, twice: the part-month line is taken off each time, still off', g12a.status === 502 && g12b.status === 502 && none12 === 0 && none12b === 0 && G12.v.status === 'suspended', [g12a.body, ST.items]);
  var g12c = await restartAt(G12, T12 + 120000);
  check('S1: the next tap puts a real $15.83 line on the bill, once', g12c.status === 200 && g12c.body.stub === '$15.83' && JSON.stringify(lines()) === '[1583]' && G12.v.status === 'active', [g12c.body, ST.items]);
  var G13 = paidLeft({ name: 'Group Two Taps Hotel', live: true, players: 10, others: [{ name: 'Busy Pub', players: 30 }] });
  stripeAnswer = refuseQ; await restartAt(G13, T12); stripeAnswer = realG;
  await withClock(T12 + 60000, function () { return Promise.all([call('/account/restart', { venue_id: G13.vid }, AS(G13.owner, G13.vid)), call('/account/restart', { venue_id: G13.vid }, AS(G13.owner, G13.vid))]); });
  check('S1: two taps at once after an undo: still one line', JSON.stringify(lines()) === '[1583]', ST.items);
  var U1 = paidLeft({ name: 'Topped Up Hotel' }); ST.decline = 'insufficient_funds';
  var u1a = await restartAt(U1, T12), u1b = await restartAt(U1, T12 + 60000); ST.decline = null;
  var two12 = await withClock(T12 + 3600000, function () { return Promise.all([call('/account/restart', { venue_id: U1.vid }, AS(U1.owner, U1.vid)), call('/account/restart', { venue_id: U1.vid }, AS(U1.owner, U1.vid))]); });
  check('S2: refused twice, then the same card is topped up: the next tap (doubled) goes through, one plan', u1a.status === 402 && u1b.status === 402 && two12[0].status === 200 && two12[1].status === 200 && newSubs() === 1 && U1.v.status === 'active', [two12[0].body, two12[1].body, newSubs()]);
  var U2 = paidLeft({ name: 'Topped Up Bill Hotel' }); bill(U2, 'in_u2', 4500, 'open', at2(2026, 11, 23, 0)); ST.payDecline = { in_u2: 'insufficient_funds' };
  var u2a = await restartAt(U2, T12); ST.payDecline = {}; var u2b = await restartAt(U2, T12 + 3600000);
  check('S2: the same for the bill from before: refused, topped up, then paid once and back on', u2a.status === 402 && u2b.status === 200 && ST.charges.length === 1 && newSubs() === 1, [u2a.body, u2b.body, ST.charges]);
  /* THE REVIEW'S BLOCKERS, B1 to B5 (builds/review-selfrestart-29dec.md; its probes R1 to R8 as checks). */
  var twoOff = function (n, pl) { return paidLeft({ name: n, reason: 'ended', others: [{ name: 'Second Pub', players: pl || 30, status: 'suspended', reason: 'ended' }] }); };
  var patchFails = async function (re, fn) { var pre = globalThis.fetch, c = 1; globalThis.fetch = function (u, o) { if (o && o.method === 'PATCH' && re.test(String(u) + ' ' + String(o.body || '')) && c) { c = 0; return RS(503, 'blip'); } return pre(u, o); };
    try { return await fn(); } finally { globalThis.fetch = pre; } };
  var SWITCH_ON = /vp_venues\?id=eq\.[^&]*&status=eq\.suspended .*"status":"active"/;   // the venue's own switch-on write
  var subj12 = function () { return sent.map(function (m) { return m.subject; }); };
  var pageFor = function (A, B, id) { ST.invoices.push({ id: 'in_' + id, customer: A.cus, subscription: id, status: 'paid', amount_paid: 7500, amount_remaining: 0, currency: 'aud', payment_intent: 'pi_' + id });
    ST.subs[id] = { id: id, status: 'active', customer: A.cus, created: Math.floor(T12 / 1000) + 60, latest_invoice: 'in_' + id, metadata: { vp_restart: '1', venue_id: B.id }, items: { data: [{ id: 'si_' + id, price: { id: 'price_F_M' }, quantity: B.max_players }] }, current_period_start: Math.floor(T12 / 1000), current_period_end: Math.floor(T12 / 1000) + 31 * 86400 };
    return { id: 'cs_' + id, client_reference_id: A.fid, customer: A.cus, subscription: id, invoice: 'in_' + id, amount_total: 7500, metadata: { vp_restart: '1', venue_id: B.id } }; };
  var refunds12 = function () { return ST.posts.filter(function (p) { return p.path === 'refunds'; }).map(function (p) { return p.form.payment_intent; }); };
  /* R1 */
  var P12 = twoOff('Page Race Pub'), PB = P12.others[0], sesB = pageFor(P12, PB, 'sub_pageB'); ST.subs.sub_pageB.status = 'incomplete';
  await restartAt(P12, T12); ST.subs.sub_pageB.status = 'active'; sent.length = 0;
  await withClock(T12 + 60000, function () { return vpbRestartFromCheckout(ENV, sesB); });
  await withClock(T12 + 60000, function () { return vpbRestartFromCheckout(ENV, sesB); });
  check('B1: pub B\'s card page paid after pub A is back: one plan kept (A\'s), B\'s cancelled and refunded once', JSON.stringify(liveSubs()) === '["sub_new_1"]' && P12.f().stripe_subscription_id === 'sub_new_1' && JSON.stringify(refunds12()) === '["pi_sub_pageB"]' && P12.v.status === 'active', [liveSubs(), refunds12(), P12.f().stripe_subscription_id]);
  check('B1: B stays off, the venue is told the truth once and HQ once', PB.status === 'suspended' && sent.length === 2 && sent.some(function (m) { return /is not back on yet/.test(m.html || '') && /Account page/.test(m.html || '') && !/already back on/.test(m.html || ''); }), [PB.status, subj12()]);
  var pb2 = await restartAt(P12, T12 + 120000, null, PB.id);
  check('B1: and B then joins A\'s plan: one plan, 50 players', pb2.body.kind === 'group' && liveSubs().length === 1 && ST.subs.sub_new_1.items.data[0].quantity === 50 && PB.status === 'active', pb2.body);
  /* R2 */
  var Q12 = twoOff('Both At Once Pub'), QB = Q12.others[0];
  var qq = await withClock(T12, function () { return Promise.all([call('/account/restart', { venue_id: Q12.vid }, AS(Q12.owner, Q12.vid)), call('/account/restart', { venue_id: QB.id }, AS(Q12.owner, Q12.vid))]); });
  check('B1: two pubs tapped at once: one plan, one back on, the other told it is on its way and not charged', newSubs() === 1 && liveSubs().length === 1 && qq.map(function (x) { return x.status; }).sort().join() === '200,409' && [Q12.v.status, QB.status].sort().join() === 'active,suspended', qq.map(function (x) { return [x.status, x.body]; }));
  var offOne = QB.status === 'suspended' ? QB.id : Q12.vid, qq2 = await restartAt(Q12, T12 + 60000, null, offOne);
  check('B1: and the other then joins that plan', qq2.status === 200 && qq2.body.kind === 'group' && newSubs() === 1 && ST.subs.sub_new_1.items.data[0].quantity === 50, qq2.body);
  /* R8 */
  var W12 = twoOff('Lost Then Other Pub'), WB = W12.others[0];
  await loseAnswer(function () { return restartAt(W12, T12); }, true);
  var w1 = await restartAt(W12, T12 + 60000, null, WB.id), w2 = await restartAt(W12, T12 + 120000), w3 = await restartAt(W12, T12 + 180000, null, WB.id);
  check('B1: pub A\'s answer lost, then pub B tapped: B waits (409, nothing charged), A finishes, B joins, one plan', w1.status === 409 && /part way through/.test(w1.body.error || '') && w2.status === 200 && w3.status === 200 && w3.body.kind === 'group' && newSubs() === 1 && liveSubs().length === 1 && ST.subs.sub_new_1.items.data[0].quantity === 50, [w1.body, w2.body, w3.body]);
  /* a card refused for one pub does not hold up the other */
  var X12 = twoOff('Refused Then Other Pub'); ST.decline = 'insufficient_funds'; var x1 = await restartAt(X12, T12); ST.decline = null; var x2 = await restartAt(X12, T12 + 60000, null, X12.others[0].id);
  check('B1: pub A\'s card refused, then topped up and pub B tapped: B comes back, one plan', x1.status === 402 && x2.status === 200 && newSubs() === 1, [x1.body, x2.body]);
  /* the page paid between our look and our write */
  var Y12 = twoOff('Moved Under Us Pub'), YB = Y12.others[0], preY = globalThis.fetch, doneY = false;
  globalThis.fetch = async function (u, o) { if (!doneY && o && o.method === 'PATCH' && /venueplay_founding/.test(String(u))) { doneY = true; Y12.f().stripe_subscription_id = 'sub_pageY'; ST.subs.sub_pageY = { id: 'sub_pageY', status: 'active', customer: Y12.cus, metadata: { vp_restart: '1', venue_id: YB.id }, items: { data: [] } }; } return preY(u, o); };
  sent.length = 0; var y1 = await restartAt(Y12, T12); globalThis.fetch = preY;
  check('B1: another plan reaches the account first: ours is not written over it, and HQ is told', y1.status === 409 && Y12.f().stripe_subscription_id === 'sub_pageY' && Y12.v.status === 'suspended' && Y12.v.cancel_at_period_end === true && sent.some(function (m) { return /Two come-back plans/.test(m.subject || '') && /sub_new_1/.test(m.html || ''); }), [y1.status, y1.body, Y12.f().stripe_subscription_id, subj12()]);
  /* switch off: the webhook asks Stripe nothing new */
  var Z12 = paidLeft({ name: 'Switch Off Page Hotel', off: true }); stripeCalls.length = 0;
  ST.subs.sub_z = { id: 'sub_z', status: 'active', customer: Z12.cus, metadata: {}, items: { data: [] } };
  await withClock(T12, function () { return vpbRestartFromCheckout(ENV, { id: 'cs_z', client_reference_id: Z12.fid, customer: Z12.cus, subscription: 'sub_z', metadata: { vp_restart: '1', venue_id: Z12.vid } }); });
  check('switch off: a paid come-back page switches on with no Stripe call at all, as before row 685', Z12.v.status === 'active' && stripeCalls.length === 0, stripeCalls.map(function (c) { return c.url; }));
  /* R3 */
  var halfDone = async function (o) { var X = paidLeft(o); await patchFails(SWITCH_ON, function () { return restartAt(X, T12); }); if (X.v.status !== 'suspended' || X.f().stripe_subscription_id !== 'sub_new_1') throw new Error('fixture: not half done'); return X; };
  var E12 = await halfDone({ name: 'Ending Plan Hotel' }); ST.subs.sub_new_1.cancel_at_period_end = true;
  var e12 = await restartAt(E12, T12 + 60000);
  check('B2: its paid plan was set to end while it was off: back on, and the end date is taken off', e12.status === 200 && E12.v.status === 'active' && ST.subs.sub_new_1.cancel_at_period_end === false && ST.items.length === 0 && newSubs() === 1, [e12.body, ST.subs.sub_new_1.cancel_at_period_end]);
  var E13 = await halfDone({ name: 'Ending Plan Outage Hotel' }), realE = stripeAnswer; ST.subs.sub_new_1.cancel_at_period_end = true; sent.length = 0;
  stripeAnswer = function (m, p, f) { if (m === 'POST' && /^subscriptions\/|^subscription_items\//.test(p)) return [500, { error: { type: 'api_error', message: 'x' } }]; return realE(m, p, f); };
  var e13 = await restartAt(E13, T12 + 60000); stripeAnswer = realE;
  check('B2: Stripe will not take that change: on, and HQ is told to set it', e13.status === 200 && E13.v.status === 'active' && sent.some(function (m) { return /plan not set right/.test(m.subject || ''); }), [e13.body, subj12()]);
  /* R4 */
  var J12 = await halfDone({ name: 'Joined Meanwhile Hotel', others: [{ name: 'Quick Pub', players: 20, status: 'suspended', reason: 'ended' }] });
  var j1 = await restartAt(J12, T12 + 60000, null, J12.others[0].id), j2 = await restartAt(J12, T12 + 120000);
  check('B3: another pub with the same player count joined while it was half done: both on, 40 billed, one plan', j1.body.kind === 'group' && j2.status === 200 && J12.v.status === 'active' && J12.others[0].status === 'active' && newSubs() === 1 && ST.subs.sub_new_1.items.data[0].quantity === 40 && (await vpbAccountTotal(ENV, J12.fid)) === 40, [j1.body, j2.body, ST.subs.sub_new_1.items.data[0].quantity]);
  /* R6: the other pub was switched off by HQ with no closed date, so the account does not read as "left". Stripe's "paid" message lands
     just before each write in turn, on a tap and on a paid card page. */
  var qty4 = [], zero4 = [];
  for (var vi = 0; vi < 2; vi++) for (var wj = 1; wj <= 8; wj++) {
    var K12 = paidLeft({ name: 'HQ Off Sibling Pub', others: [{ name: 'HQ Off', players: 30, status: 'suspended', reason: 'manual' }] }); K12.others[0].closed_at = null;
    var sesK = null, subK = 'sub_new_1'; if (vi) { subK = 'sub_pageK'; sesK = pageFor(K12, K12.v, subK); }
    var preK = globalThis.fetch, kn = 0;
    globalThis.fetch = async function (u, o) { if (o && o.method === 'PATCH' && /\/rest\/v1\//.test(String(u)) && ++kn === wj) await vpbApplyPendingOnInvoice(ENV, { id: 'in_f', subscription: subK, customer: K12.cus, amount_paid: 5000, billing_reason: 'subscription_create' }); return preK(u, o); };
    ST.posts.length = 0;
    if (vi) await withClock(T12, function () { return vpbRestartFromCheckout(ENV, sesK); }); else await restartAt(K12, T12);
    globalThis.fetch = preK; qty4.push([K12.v.status, ST.subs[subK].items.data[0].quantity]);
    zero4.push(ST.posts.some(function (p) { return /^subscription_items\//.test(p.path) && p.form.quantity === '0'; }));
  }
  check('B4: the "paid" message landing before any write, tap or card page: 20 players on the plan every time', qty4.every(function (q) { return q[0] === 'active' && q[1] === 20; }), qty4);
  check('B4: and the plan is never set to 0, not even for a moment', zero4.every(function (z) { return !z; }), zero4);
  var N12 = paidLeft({ name: 'Wrong Count Page Hotel' }), sesN = pageFor(N12, N12.v, 'sub_pageN'); ST.subs.sub_pageN.items.data[0].quantity = 0;
  await withClock(T12, function () { return vpbRestartFromCheckout(ENV, sesN); });
  check('B4: a new plan whose count is wrong once the venue is on is put right there and then', ST.subs.sub_pageN.items.data[0].quantity === 20 && N12.v.status === 'active', ST.subs.sub_pageN.items.data[0].quantity);
  var N13 = paidLeft({ name: 'Unread Plan Page Hotel' }), sesN3 = pageFor(N13, N13.v, 'sub_pageN3'); ST.subs.sub_pageN3.items = { data: [] }; sent.length = 0;
  await withClock(T12, function () { return vpbRestartFromCheckout(ENV, sesN3); });
  check('B4: a paid card page whose plan cannot be read: on, and HQ is told to check it', N13.v.status === 'active' && sent.some(function (m) { return /plan not set right/.test(m.subject || ''); }), subj12());
  /* R5, R5b */
  var joinPub = function (n) { return paidLeft({ name: n, live: true, players: 10, others: [{ name: 'Busy Pub', players: 30 }] }); };
  var planQty = function (A) { return ST.subs[A.oldSub].items.data[0].quantity; };
  var R51 = joinPub('Join Write Fails Pub'); R51.v.closed_at = new Date(LEFT0).toISOString();
  var r51 = await patchFails(SWITCH_ON, function () { return restartAt(R51, T12); });
  check('B5: the switch-on write fails: the line comes off, the pub is off as it was, the plan still 30, plain words', r51.status === 502 && lines().length === 0 && R51.v.status === 'suspended' && R51.v.suspended_reason === 'cancelled' && !!R51.v.closed_at && planQty(R51) === 30 && /nothing has changed/.test(r51.body.error || ''), [r51.status, r51.body, lines(), planQty(R51)]);
  ST.idem = {}; var r51b = await restartAt(R51, NEXTDAY);
  check('B5: back the next day: that day\'s part month, once ($15.00)', r51b.status === 200 && JSON.stringify(lines()) === '[1500]' && planQty(R51) === 40, [r51b.body, lines()]);
  var R52 = joinPub('Join Count Fails Pub'), pre52 = globalThis.fetch;
  globalThis.fetch = function (u, o) { if (/select=max_players,pending_players,cancel_at_period_end$/.test(String(u))) return RS(503, 'blip'); return pre52(u, o); };
  sent.length = 0; var r52 = await restartAt(R52, T12); globalThis.fetch = pre52;
  check('B5: the player count cannot be read: all put back (off, no line, 30 players), nobody needs telling', r52.status === 502 && R52.v.status === 'suspended' && lines().length === 0 && planQty(R52) === 30 && sent.length === 0, [r52.status, r52.body, R52.v.status, lines(), subj12()]);
  var R53 = joinPub('Join Undo Fails Pub'), real53 = stripeAnswer; sent.length = 0;
  stripeAnswer = function (m, p, f) { if (m === 'DELETE' && /^invoiceitems\//.test(p)) return [500, { error: { type: 'api_error', message: 'x' } }]; return real53(m, p, f); };
  var r53 = await patchFails(SWITCH_ON, function () { return restartAt(R53, T12); }); stripeAnswer = real53;
  check('B5: the line cannot be taken off: never "nothing has changed", and HQ is told', r53.status === 502 && !/nothing has changed/.test(r53.body.error || '') && lines().length === 1 && sent.some(function (m) { return /half done/.test(m.subject || '') && /ii_/.test(m.html || ''); }), [r53.body, subj12()]);
  ST.idem = {}; var r53b = await restartAt(R53, NEXTDAY);
  check('B5: and the next day the left-over line is replaced, never added to', r53b.status === 200 && JSON.stringify(lines()) === '[1500]' && r53b.body.stub === '$15.00', [r53b.body, lines()]);
  var R54 = joinPub('Join Left Over Pub'); stripeAnswer = function (m, p, f) { if (m === 'DELETE' && /^invoiceitems\//.test(p)) return [500, { error: { type: 'api_error', message: 'x' } }]; return real53(m, p, f); };
  await patchFails(SWITCH_ON, function () { return restartAt(R54, T12); }); ST.idem = {};
  var r54 = await restartAt(R54, NEXTDAY); stripeAnswer = real53; var r54q = lines().length;
  check('B5: the left-over line still cannot be taken off: no second line, still off', r54.status === 502 && r54q === 1 && R54.v.status === 'suspended', [r54.body, lines()]);
  ST.idem = {}; var r54b = await restartAt(R54, T12 + 3600000);
  check('B5: the same day, the left-over line is the one used', r54b.status === 200 && JSON.stringify(lines()) === '[1583]' && ST.items.length === 1, [r54b.body, ST.items]);
  var R55 = joinPub('Join List Down Pub'); ST.itemListFail = true; var r55 = await restartAt(R55, T12); ST.itemListFail = false;
  check('B5: Stripe\'s waiting lines cannot be read: nothing added, still off', r55.status === 502 && ST.items.length === 0 && R55.v.status === 'suspended', [r55.body, ST.items]);
  /* R10: undone, then the next day inside Stripe's 24 hours */
  var R56 = joinPub('Join Next Morning Pub'); await patchFails(SWITCH_ON, function () { return restartAt(R56, T12); });
  var r56 = await restartAt(R56, T12 + 15 * 3600000);
  check('S1: undone, then tapped the next morning inside 24 hours: back on, that day\'s part month once', r56.status === 200 && JSON.stringify(lines()) === '[1500]', [r56.status, r56.body, lines()]);
  /* THE SECOND REVIEW (29 Dec 2026, head 6b278cf38). N1: Stripe repeats its stored "active" answer for a plan since cancelled by hand. */
  var accountFails = function (fn) { return patchFails(/venueplay_founding/, fn); };
  var D21 = paidLeft({ name: 'Cancelled By Hand Hotel' }); await accountFails(function () { return restartAt(D21, T12); }); ST.subs.sub_new_1.status = 'canceled';
  var d21 = await withClock(T12 + 3600000, function () { return Promise.all([call('/account/restart', { venue_id: D21.vid }, AS(D21.owner, D21.vid)), call('/account/restart', { venue_id: D21.vid }, AS(D21.owner, D21.vid))]); });
  check('N1: its plan was cancelled by hand, tapped again (twice at once) inside 24 hours: a real new plan, one, never the dead one', d21[0].status === 200 && d21[1].status === 200 && D21.v.status === 'active' && JSON.stringify(liveSubs()) === '["' + D21.f().stripe_subscription_id + '"]' && newSubs() === 2, [d21[0].body, d21[1].body, liveSubs(), D21.f().stripe_subscription_id]);
  var D22 = paidLeft({ name: 'Unread New Plan Hotel' }), real22 = stripeAnswer; stripeAnswer = function (m, p, f) { if (m === 'GET' && /^subscriptions\/sub_new_/.test(p)) return [500, { error: { type: 'api_error', message: 'x' } }]; return real22(m, p, f); };
  var d22 = await restartAt(D22, T12); stripeAnswer = real22;
  check('N1: the new plan cannot be read back: not switched on, said plainly, HQ told', d22.status === 502 && /Your plan has started/.test(d22.body.error || '') && D22.v.status === 'suspended' && madeAudit(D22, 'venue_restart_half_done').length === 1, [d22.status, d22.body]);
  var d22b = await restartAt(D22, T12 + 60000);
  check('N1: and the next tap finishes it, no second plan', d22b.status === 200 && newSubs() === 1 && D22.v.status === 'active', d22b.body);
  var D23 = await halfDone({ name: 'Cancelled Mid Tap Hotel' }), pre23 = globalThis.fetch, reads23 = 0;
  globalThis.fetch = function (u, o) { if (/v1\/subscriptions\/sub_new_1/.test(String(u)) && (!o || !o.method || o.method === 'GET') && ++reads23 === 2) ST.subs.sub_new_1.status = 'canceled'; return pre23(u, o); };
  var d23 = await restartAt(D23, T12 + 60000); globalThis.fetch = pre23;
  check('N1: a running plan cancelled while the tap is worked on: not switched on', d23.status === 409 && D23.v.status === 'suspended', [d23.status, d23.body]);
  var D24 = paidLeft({ name: 'Cancelled Right After Hotel' }), pre24 = globalThis.fetch; sent.length = 0;
  globalThis.fetch = function (u, o) { if (o && o.method === 'PATCH' && SWITCH_ON.test(String(u) + ' ' + String(o.body))) ST.subs.sub_new_1.status = 'canceled'; return pre24(u, o); };
  await restartAt(D24, T12); globalThis.fetch = pre24;
  check('N1: cancelled just as it is switched on: the check after says so to HQ', sent.some(function (m) { return /plan not set right/.test(m.subject || '') && /canceled/.test(m.html || ''); }), subj12());
  /* the card page's message, sent again late */
  var D25 = paidLeft({ name: 'Late Message Hotel' }), ses25 = pageFor(D25, D25.v, 'sub_late');
  await withClock(T12, function () { return vpbRestartFromCheckout(ENV, ses25); });
  ST.subs.sub_late.status = 'canceled'; D25.v.status = 'suspended'; D25.v.suspended_reason = 'cancelled'; D25.v.closed_at = new Date(T12 + DAY).toISOString();
  await withClock(T12 + 2 * DAY, function () { return vpbRestartFromCheckout(ENV, ses25); });
  check('N1: a card page\'s message sent again after its plan ended and the venue left: stays off', D25.v.status === 'suspended' && !!D25.v.closed_at, D25.v);
  var D26 = paidLeft({ name: 'Dead Page Hotel' }), ses26 = pageFor(D26, D26.v, 'sub_dead'); ST.subs.sub_dead.status = 'canceled'; sent.length = 0;
  await withClock(T12, function () { return vpbRestartFromCheckout(ENV, ses26); }); await withClock(T12, function () { return vpbRestartFromCheckout(ENV, ses26); });
  check('N1: a paid page whose plan is already cancelled: not switched on, HQ told once, nothing refunded by guess', D26.v.status === 'suspended' && D26.f().stripe_subscription_id === D26.oldSub && sent.length === 1 && refunds12().length === 0, [D26.v.status, subj12(), refunds12()]);
  /* The rare wrong refund: only a page's plan that was still running when WE stopped it is refunded. */
  var V21 = paidLeft({ name: 'Old Event Hotel' }), ses21 = pageFor(V21, V21.v, 'sub_first'), dead12 = function (A) { return madeAudit(A, 'venue_restart_dead_page').length; };
  await withClock(T12, function () { return vpbRestartFromCheckout(ENV, ses21); });
  DB.vp_admin_audit = DB.vp_admin_audit.filter(function (a) { return a.action !== 'venue_restarted'; });   // that first message never finished
  ST.subs.sub_first.status = 'canceled'; V21.v.status = 'suspended'; V21.v.suspended_reason = 'cancelled'; V21.v.closed_at = new Date(T12 + DAY).toISOString();
  await restartAt(V21, T12 + 2 * DAY); sent.length = 0;
  for (var oi = 0; oi < 2; oi++) await withClock(T12 + 2 * DAY + 1, function () { return vpbRestartFromCheckout(ENV, ses21); });
  check('refund: an old message for a first come-back whose plan has ended, the venue on a newer one: never refunded, HQ asked once to look', refunds12().length === 0 && V21.v.status === 'active' && liveSubs().length === 1 && dead12(V21) === 1 && sent.length === 1, [refunds12(), subj12()]);
  /* the Worker stops between our cancel and our refund, at each step after the cancel; Stripe sends the message again */
  var resume = [];
  for (var bOn = 0; bOn < 2; bOn++) for (var ri = 1; ri <= 6; ri++) {
    var V22 = twoOff('Stopped Half Way Pub'), VB = bOn ? V22.v : V22.others[0]; await restartAt(V22, T12); var ses22 = pageFor(V22, VB, 'sub_half'); sent.length = 0;
    var preR = globalThis.fetch, cut = false, after22 = 0, clock22 = Date.now;
    globalThis.fetch = function (u, o) { if (cut && ++after22 >= ri) return new Promise(function () {}); var p = preR(u, o); if (o && o.method === 'DELETE' && /subscriptions\/sub_half/.test(String(u))) cut = true; return p; };
    withClock(T12 + 60000, function () { return vpbRestartFromCheckout(ENV, ses22); }).catch(function () {});
    for (var w22 = 0; w22 < 300; w22++) await null;
    globalThis.fetch = preR; Date.now = clock22;   // that call never came back
    await withClock(T12 + 120000, function () { return vpbRestartFromCheckout(ENV, ses22); });
    var keys22 = {}; ST.posts.filter(function (p) { return p.path === 'refunds'; }).forEach(function (p) { keys22[p.key] = 1; });
    resume.push([cut, Object.keys(keys22).length, liveSubs().join(), VB.status]);
  }
  check('refund: stopped half way after our own cancel: the resend still refunds, once (one key), the right plan kept', resume.every(function (x, i) { return x[0] && x[1] === 1 && x[2] === 'sub_new_1' && x[3] === (i < 6 ? 'suspended' : 'active'); }), resume);
  var V23 = twoOff('Ended As We Stop Pub'); await restartAt(V23, T12); var ses23 = pageFor(V23, V23.others[0], 'sub_gone'), realV = stripeAnswer; sent.length = 0;
  stripeAnswer = function (m, p, f) { if (m === 'DELETE' && /sub_gone/.test(p)) { ST.subs.sub_gone.status = 'canceled'; return [404, { error: { type: 'invalid_request_error', code: 'resource_missing', message: 'No such subscription' } }]; } return realV(m, p, f); };
  await withClock(T12 + 60000, function () { return vpbRestartFromCheckout(ENV, ses23); }); stripeAnswer = realV;
  check('refund: someone else cancelled it a moment before us: not refunded by guess, HQ asked to look', refunds12().length === 0 && dead12({ vid: V23.others[0].id }) === 1 && sent.length === 1, [refunds12(), subj12()]);
  /* Wrong words when a pub's own page beats its own tap. */
  var ownRace = async function (n, on) { var X = paidLeft({ name: n }), pre = globalThis.fetch, d = false;
    globalThis.fetch = async function (u, o) { if (!d && o && o.method === 'PATCH' && /venueplay_founding/.test(String(u))) { d = true; var s = pageFor(X, X.v, 'sub_own'); if (on) await vpbRestartFromCheckout(ENV, s); else X.f().stripe_subscription_id = 'sub_own'; } return pre(u, o); };
    sent.length = 0; var r = await restartAt(X, T12); globalThis.fetch = pre; return { r: r, X: X, hq: sent.filter(function (m) { return /Two come-back plans running/.test(m.subject || ''); }).map(function (m) { return m.html; }).join(' ') }; };
  var o21 = await ownRace('Own Page First Hotel', true), o22 = await ownRace('Own Page Part Way Hotel', false);
  check('words: its own page came first and it is on: says it is back on, never "another venue" or "not back on"', o21.r.status === 409 && o21.X.v.status === 'active' && /is back on/.test(o21.r.body.error) && !/nother venue|not back on/.test(o21.r.body.error) && /do not pay again/.test(o21.r.body.error), o21.r.body);
  check('words: and HQ is told it is on, with the extra plan to cancel', /is back on/.test(o21.hq) && !/still off/.test(o21.hq) && /sub_new_1/.test(o21.hq), o21.hq);
  check('words: not known to be on yet: "may not be back on yet", this account, never "another venue"', o22.r.status === 409 && /This account came back at the same moment/.test(o22.r.body.error) && /may not be back on yet/.test(o22.r.body.error) && !/nother venue/.test(o22.r.body.error), o22.r.body);
  /* The Account page after the card page. */
  var RW = null; try { RW = (0, eval)('(' + lift(readFile('venueplay/app/billing.html'), 'restartedWords') + ')'); } catch (e) { RW = function () { return ''; }; }
  var vA = '53000000-0000-4000-8000-0000000000aa', vB = '53000000-0000-4000-8000-0000000000bb', dAB = { standing: { state: 'active' }, venues: [{ id: vA, left: false }, { id: vB, left: true }] };
  check('words: back from the card page, that venue on: welcome back', RW(dAB, '?restarted=1&venue=' + vA) === 'Welcome back. Your games are on again.', RW(dAB, '?restarted=1&venue=' + vA));
  check('words: back from the card page, that venue still off: no promise that it comes on, says to look and that we email', [RW(dAB, '?restarted=1&venue=' + vB), RW(dAB, '?restarted=1'), RW({ standing: { state: 'cancelled' }, venues: [{ id: vB, left: true }] }, '?restarted=1&venue=' + vB)].every(function (t) {
    return /^Thanks, your payment page is done\./.test(t) && /Reload this page in a minute/.test(t) && /email/.test(t) && !/come back on in a moment|are on again/.test(t); }), RW(dAB, '?restarted=1&venue=' + vB));
  var CP = paidLeft({ name: 'Names Its Venue Hotel', card: false }); await restartAt(CP, T12);
  check('words: the card page comes back to the Account page naming the venue', /\/app\/billing\.html\?restarted=1&venue=/.test(ST.sessions[0].form.success_url) && ST.sessions[0].form.success_url.indexOf('venue=' + CP.vid) !== -1, ST.sessions[0] && ST.sessions[0].form.success_url);
  /* review: next */

  if (badCount()) throw new Error('self-serve restart: ' + badCount() + ' of ' + ran + ' failed');
  print(''); print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
