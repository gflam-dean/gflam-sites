/* A PROSPECT'S CARD AFTER ITS FREE MONTH: THE WELCOME SAYS WHAT REALLY HAPPENED (Jobs row 830, 17 Dec 2026).

   The fault: a paused prospect (free month over) adds a card. Checkout has no trial, so Stripe charges on the day and a
   receipt follows the same day, but the welcome said "Your first month is on us ... Nothing is charged before <30 days out>".
   Now the add-card link marks a no-trial Checkout (metadata first_charge=now) and the welcome says the first payment went
   through today, with no free month and no date. The in-month path is exactly as before. The NEW VENUE email to hello@ says
   "card added" for a venue HQ set up and does not ask "club or pub?" when the venue row already says which.

   RUNS the real billing Worker (tools/rig-billing-worker.js): the real /admin/prospect set-up, the real /add-card handler
   (vpaAddCardRedirect), the real /account/restart route, then the Checkout it made, completed and handed to the real
   provisioning (vpaProvisionFromCheckout), which sends the real welcome (venueplay/emails/welcome.html off disk) and the
   real NEW VENUE email. Fixed clocks only.

   Run from the repo root:  jsc tools/test-prospect-welcome-after-month-17dec.js */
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
var BNE_FIRST = bne(2026, 11, 2, 10, 0);
var MONTH_END = vpaFreeMonthEnd(BNE_FIRST);   // Wed 2 Dec 23:59:59 Brisbane
function withClock(ms, fn) { var real = Date.now; Date.now = function () { return ms; }; return Promise.resolve().then(fn).then(function (r) { Date.now = real; return r; }, function (e) { Date.now = real; throw e; }); }
async function signedIn(name, entity) {
  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  var P = await prospect(name, entity);
  P.row().first_signin_at = new Date(BNE_FIRST).toISOString(); P.row().free_month_ends_at = new Date(MONTH_END).toISOString();
  P.row().offer_rate = 2.5; P.row().reminders_sent = [3, 23, 30];
  ENV.FOUNDING_CODES = '';
  return P;
}
/* The add-card link, opened: the real handler makes the Checkout; the Stripe call is what we read. */
async function openLink(url, ms) {
  return withClock(ms, async function () {
    stripeCalls.length = 0;
    var res = await vpaAddCardRedirect({ url: url, method: 'GET', headers: { get: function () { return null; } } }, ENV);
    return { res: res, body: (stripeCalls[0] || {}).body || '' };
  });
}
async function cardLinkOf(P) { return 'https://api.example/add-card?f=' + P.v.founding_id + '&t=' + (await vpaCardToken(ENV, P.v.founding_id)); }
/* Stripe completes that Checkout: the session it sends the webhook carries the metadata we set, and amount_total is what it
   took today (nothing with a trial, the first month without one). opts.noMark / opts.noAmount take one away. */
function completed(body, ms, opts) {
  opts = opts || {};
  var q = parseQ(body), meta = {};
  for (var k in q) { var m = /^metadata\[([a-z_]+)\]$/.exec(k); if (m) meta[m[1]] = q[k]; }
  if (opts.noMark) delete meta.first_charge;
  var unit = q['line_items[0][price]'] === 'price_F_M' ? 250 : 300, qty = parseInt(q['line_items[0][quantity]'], 10) || 0;
  var trial = q['subscription_data[trial_end]'];
  return { id: 'cs_test_' + (++NTH), object: 'checkout.session', mode: 'subscription', created: Math.floor(ms / 1000),
    client_reference_id: q.client_reference_id, customer: 'cus_' + NTH, subscription: 'sub_' + NTH, metadata: meta,
    customer_details: { email: q.customer_email || null },
    amount_total: (trial || opts.noAmount) ? 0 : unit * qty };
}
async function provision(session, ms) {
  return withClock(ms, async function () { sent.length = 0; await vpaProvisionFromCheckout(ENV, session);
    return { welcome: sent.filter(function (m) { return /Welcome to venueplay/.test(m.subject || ''); })[0] || null,
             hq: sent.filter(function (m) { return /NEW VENUE/.test(m.subject || ''); })[0] || null }; });
}
function words(html) { return String(html || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<style[\s\S]*?<\/style>/g, '')
  .replace(/<\/(p|td|tr|h1|div)>|<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&#39;|&rsquo;/g, "'").replace(/&amp;/g, '&').replace(/&middot;/g, '.').replace(/\s+/g, ' ').trim(); }
var IN_MONTH = 'Your first month is on us You can enjoy everything venueplay does until ';
var CHARGED = 'Your first payment went through today Your first payment of $';

(async function () {
  section('1. A card added in the free month: the welcome is exactly as before');
  var A = await signedIn('Sunset Deck One');
  var tA = bne(2026, 11, 20, 11, 0);
  var coA = await openLink(await cardLinkOf(A), tA);
  var trialA = parseInt((/subscription_data%5Btrial_end%5D=(\d+)/.exec(coA.body) || [])[1], 10) || 0;
  check('the Checkout has a trial to the free month\'s end and no first_charge mark', trialA === Math.floor(MONTH_END / 1000) && coA.body.indexOf('first_charge') === -1, coA.body.slice(0, 400));
  var pA = await provision(completed(coA.body, tA + 60000), tA + 60000);
  var wA = words(pA.welcome && pA.welcome.html);
  check('the welcome is sent', !!pA.welcome, sent.map(function (m) { return m.subject; }));
  check('it says "Your first month is on us", the free month\'s last day, and "Nothing is charged before then", word for word as before',
    wA.indexOf(IN_MONTH + vpaFmtDate(trialA) + '. Your first payment then is $25.00 a month for 10 players. Nothing is charged before then, and you can change or cancel any time.') !== -1, wA.slice(wA.indexOf('Your plan'), wA.indexOf('Your plan') + 400));
  check('and keeps "Cancel any time before your first payment and you are never charged", with no "went through today"',
    wA.indexOf('Cancel any time before your first payment and you are never charged.') !== -1 && wA.indexOf('went through today') === -1);

  section('2. A paused prospect adds a card after the month: charged today, and the welcome says so');
  var B = await signedIn('Sunset Deck Two');
  var tPause = bne(2026, 12, 3, 3, 0);   // A11-M2: the pause comes from 3am on the venue's own clock
  await withClock(tPause, function () { return vpaProspectReminderSweep(ENV, tPause); });
  check('set up: paused by the real sweep after the month', B.v.status === 'suspended' && !!B.row().paused_at, [B.v.status, B.row().paused_at]);
  var tB = bne(2026, 12, 10, 11, 0);
  var coB = await openLink(await cardLinkOf(B), tB);
  check('the Checkout has no trial (Stripe charges on the day) and carries metadata first_charge=now',
    coB.body.indexOf('trial_end') === -1 && /metadata%5Bfirst_charge%5D=now/.test(coB.body), coB.body.slice(0, 500));
  var sB = completed(coB.body, tB + 60000);
  var pB = await provision(sB, tB + 60000);
  var wB = words(pB.welcome && pB.welcome.html);
  check('the welcome is sent', !!pB.welcome, sent.map(function (m) { return m.subject; }));
  check('it says the first payment went through today, with the amount Stripe took ($' + (sB.amount_total / 100).toFixed(2) + ')',
    wB.indexOf(CHARGED + (sB.amount_total / 100).toFixed(2) + ' went through today, so everything venueplay does is yours to use now.') !== -1, wB.slice(wB.indexOf('Your plan'), wB.indexOf('Your plan') + 400));
  check('then the plan and that they can change or cancel any time',
    /yours to use now\. Your plan is \$\d+\.\d\d a month for \d+ players, and you can change or cancel any time\./.test(wB), wB.slice(wB.indexOf('Your plan'), wB.indexOf('Your plan') + 400));
  check('never "Your first month is on us", "Nothing is charged before", or any date 30 days out',
    !/first month is on us/i.test(wB) && wB.indexOf('Nothing is charged before') === -1 && wB.indexOf('venueplay does until') === -1 && wB.indexOf(vpaFmtDate(Math.floor(tB / 1000) + 30 * 86400)) === -1, wB.slice(wB.indexOf('Your plan'), wB.indexOf('Your plan') + 400));
  check('"Cancel any time before your first payment and you are never charged" is gone; "No lock-in. Cancel any time." stays',
    wB.indexOf('before your first payment') === -1 && wB.indexOf('No lock-in. Cancel any time.') !== -1, wB.slice(wB.indexOf('No lock-in'), wB.indexOf('No lock-in') + 120));
  check('no raw {{token}} left in it, and no long dash', !/\{\{[^}]+\}\}/.test(pB.welcome && pB.welcome.html) && !/[—–]/.test(wB), ((pB.welcome && pB.welcome.html) || '').match(/\{\{[^}]+\}\}/g));
  check('the NEW VENUE email to hello@ says "card added", not a new sign-up, and never asks "club or pub?" (HQ set it: a pub)',
    !!pB.hq && /\(card added\)/.test(pB.hq.subject) && pB.hq.subject.indexOf('club or pub') === -1 && /FYI/.test(pB.hq.subject)
    && words(pB.hq.html).indexOf('Set up in HQ, and they have now added their card, so they are a paying venue.') !== -1
    && words(pB.hq.html).indexOf('Recorded as a pub (for-profit).') !== -1 && words(pB.hq.html).indexOf('cannot tell if this is a club or a pub') === -1, pB.hq && [pB.hq.subject, words(pB.hq.html).slice(0, 600)]);
  sent.length = 0;
  await withClock(tB, function () { return vpaFireWelcome(ENV, completed(coB.body, tB, { noMark: true }), B.founding(), [{ name: B.v.name, seats: B.v.max_players, slug: B.v.slug }], false); });
  var wOld = words(sent[0] && sent[0].html);
  check('a Checkout opened before the mark existed (no first_charge, no trial, money taken): the same true words',
    wOld.indexOf(CHARGED) !== -1 && !/first month is on us/i.test(wOld) && wOld.indexOf('venueplay does until') === -1, wOld.slice(wOld.indexOf('Your plan'), wOld.indexOf('Your plan') + 300));
  sent.length = 0;
  await withClock(tB, function () { return vpaFireWelcome(ENV, completed(coB.body, tB, { noAmount: true }), B.founding(), [{ name: B.v.name, seats: B.v.max_players, slug: B.v.slug }], false); });
  var wMark = words(sent[0] && sent[0].html);
  check('the mark alone (no amount on the session): "Your first payment went through today", no amount, no free month, no date',
    wMark.indexOf('Your first payment went through today Your first payment went through today, so everything venueplay does is yours to use now.') !== -1 && !/first month is on us/i.test(wMark) && wMark.indexOf('venueplay does until') === -1, wMark.slice(wMark.indexOf('Your plan'), wMark.indexOf('Your plan') + 300));

  section('3. The month ran past its end before the sweep paused it: no free days, the same true words');
  var C = await signedIn('Sunset Deck Three');
  var tC = MONTH_END + 30 * 60000;
  var coC = await openLink(await cardLinkOf(C), tC);
  check('not paused yet, yet the Checkout has no trial and carries first_charge=now', !C.row().paused_at && coC.body.indexOf('trial_end') === -1 && /metadata%5Bfirst_charge%5D=now/.test(coC.body), coC.body.slice(0, 400));
  var pC = await provision(completed(coC.body, tC + 60000), tC + 60000);
  var wC = words(pC.welcome && pC.welcome.html);
  check('the welcome says the first payment of $25.00 (10 players at $2.50) went through today, never a free month',
    wC.indexOf(CHARGED + '25.00 went through today, so everything venueplay does is yours to use now. Your plan is $25.00 a month for 10 players, and you can change or cancel any time.') !== -1 && !/first month is on us/i.test(wC), wC.slice(wC.indexOf('Your plan'), wC.indexOf('Your plan') + 300));

  section('4. The self-serve restart route for a paused prospect');
  var R = await signedIn('Sunset Deck Four');
  ENV.VPB_SELF_RESTART = '1';
  await withClock(tPause, function () { return vpaProspectReminderSweep(ENV, tPause); });
  var tR = bne(2026, 12, 9, 10, 0);
  var rr = await withClock(tR, function () { return call('/account/restart', { venue_id: R.v.id }, AS(R.login, R.v.id)); });
  check('the restart answers their own signed /add-card link', rr.status === 200 && rr.body.kind === 'prospect' && /\/add-card\?f=/.test(rr.body.card_url || ''), rr.body);
  var coR = await openLink(String(rr.body.card_url || ''), tR + 30000);
  check('that link\'s Checkout: no trial, first_charge=now', coR.body.indexOf('trial_end') === -1 && /metadata%5Bfirst_charge%5D=now/.test(coR.body), coR.body.slice(0, 400));
  var pR = await provision(completed(coR.body, tR + 60000), tR + 60000);
  var wR = words(pR.welcome && pR.welcome.html);
  check('its welcome says the first payment went through today, no free month, no date, no "before your first payment"',
    wR.indexOf(CHARGED) !== -1 && !/first month is on us/i.test(wR) && wR.indexOf('venueplay does until') === -1 && wR.indexOf('before your first payment') === -1, wR.slice(wR.indexOf('Your plan'), wR.indexOf('Your plan') + 300));
  delete ENV.VPB_SELF_RESTART;

  section('5. A prospect who never signed in: a whole free month from the card, as before');
  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  var N = await prospect('Sunset Deck Five', 'non_profit');
  var tN = bne(2026, 11, 20, 11, 0);
  var coN = await openLink(await cardLinkOf(N), tN);
  var trialN = parseInt((/subscription_data%5Btrial_end%5D=(\d+)/.exec(coN.body) || [])[1], 10) || 0;
  check('the Checkout has a trial about 30 days out and no first_charge mark', trialN > Math.floor(tN / 1000) + 29 * 86400 && coN.body.indexOf('first_charge') === -1, coN.body.slice(0, 400));
  var pN = await provision(completed(coN.body, tN + 60000), tN + 60000);
  var wN = words(pN.welcome && pN.welcome.html);
  check('the welcome: "Your first month is on us" to that day, "Nothing is charged before then", nothing "went through today"',
    wN.indexOf(IN_MONTH + vpaFmtDate(trialN) + '.') !== -1 && wN.indexOf('Nothing is charged before then') !== -1 && wN.indexOf('went through today') === -1, wN.slice(wN.indexOf('Your plan'), wN.indexOf('Your plan') + 300));
  check('the NEW VENUE email: card added, recorded as a club, no "club or pub?"',
    !!pN.hq && /\(card added\)/.test(pN.hq.subject) && pN.hq.subject.indexOf('club or pub') === -1 && words(pN.hq.html).indexOf('Recorded as a club (non-profit).') !== -1, pN.hq && pN.hq.subject);

  section('6. A self sign-up is untouched');
  sent.length = 0;
  var tS = bne(2026, 11, 20, 11, 0), trialS = Math.floor(tS / 1000) + 30 * 86400;
  await withClock(tS, function () { return vpaFireWelcome(ENV, { metadata: { tier: 'founding', trial_end: String(trialS) }, amount_total: 0 },
    { contact_email: 'owner@sunset.example', plan: 'monthly', max_seats: 40 }, [{ name: 'Sunset Deck Six', seats: 40, slug: 'sunset-deck-six' }], false); });
  var wS = words(sent[0] && sent[0].html);
  check('a self sign-up with its trial: "Your first month is on us" to its date, as before', wS.indexOf(IN_MONTH + vpaFmtDate(trialS) + '. Your first payment then is $100.00 a month for 40 players. Nothing is charged before then') !== -1, wS.slice(wS.indexOf('Your plan'), wS.indexOf('Your plan') + 300));
  sent.length = 0;
  await withClock(tS, function () { return vpaNotifyNewSignup(ENV, { metadata: { tier: 'founding' } }, { contact_email: 'owner@sunset.example', plan: 'monthly', max_seats: 40, postcode: '4000' }, [{ name: 'Sunset Deck Six', seats: 40 }], false); });
  check('a self sign-up\'s NEW VENUE email with no type on record still asks "club or pub?" and says New signup', !!sent[0] && /\[club or pub\?\]/.test(sent[0].subject) && sent[0].subject.indexOf('card added') === -1 && words(sent[0].html).indexOf('New signup') !== -1, sent[0] && sent[0].subject);

  if (bad) throw new Error('prospect welcome after month: ' + bad + ' of ' + ran + ' failed');
  print(''); print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
