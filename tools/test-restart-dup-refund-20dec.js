/* A SECOND RESTART PAYMENT IS STOPPED AND REFUNDED AUTOMATICALLY (billing breaker, 20 Dec 2026, MUST-2;
   builds/full-audit-20dec/billing-breaker.md).
   A venue that left can come back from its Account page through a Stripe payment page (vpbRestartCheckout, metadata vp_restart).
   Two such pages (two tabs, or one opened in an earlier hour and finished after the venue was already back on) are two NEW
   subscriptions. The second used to be only written down and emailed to hello@ ("please cancel and refund it in Stripe"): it
   was NOT cancelled, so it took the first month AND renewed every month until a person acted, and the venue was told nothing.
   Dean, 19 Dec 2026: a double payment is refunded automatically (vpaRefundRefusedPage, the sign-up page's way).
   Now: the second subscription is cancelled at Stripe at once, its payment is refunded in full (keyed to the page, so a resent
   event never refunds twice), the venue is emailed once in plain words, HQ is told what was done, and the kept subscription and
   the venue are untouched.
   RUNS the real billing Worker (tools/rig-billing-worker.js) through vpaHandleStripeEvent. Nothing leaves this process.
   Run from the repo root:  jsc tools/test-restart-dup-refund-20dec.js */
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

/* Around the rig: Auth logins by email (a prospect's owner), the per-network limit (always under), every Stripe call's
   headers (the Idempotency-Key), and a subscription read answered from SUBS (missing = Stripe's 404). */
var AUTH = [], SUBS = {}, STRIPE_HDRS = [], PRIOR_Q = [], INVOICES = {}, INV_FAIL = {}, DELETE_FAIL = {}, PATCH_FAIL_IDS = [], LOCK_DOWN = false, BARRIER = false, BARRIER_Q = [], INV_OBJ = {}, REFUNDS = [], REFUND_CALLS = [], REFUND_FAIL = false, INV_PAYS = {}, INV_EXPAND = true, INV_LISTOK = true, REFUND_STATUS = 'succeeded';
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  if (u.indexOf('/auth/v1/admin/users') !== -1) {
    var one = /\/auth\/v1\/admin\/users\/([0-9a-fA-F-]{36})/.exec(u);
    if (method === 'POST') { var b = JSON.parse(opts.body); var nu = { id: newId(), email: b.email || '', phone: b.phone ? b.phone.replace('+', '') : '' }; AUTH.push(nu); return RS(200, nu); }
    if (one) { var hit = AUTH.filter(function (x) { return x.id === one[1]; })[0]; return hit ? RS(200, hit) : RS(404, {}); }
    return RS(200, { users: AUTH });
  }
  if (u.indexOf('/rest/v1/rpc/vp_help_hit') !== -1) return RS(200, true);
  /* vp_stripe_events has a primary key on event_id: an insert with resolution=ignore-duplicates answers no row when it is taken
     (the per-email attach claim, review round 2). */
  if (/\/rest\/v1\/vp_stripe_events/.test(u) && LOCK_DOWN) return RS(503, 'down');
  /* BARRIER: hold each account attach (the compare-and-set PATCH) until two are waiting, so both completions have passed their
     checks before either writes: the worst order two simultaneous deliveries can take. */
  if (BARRIER && method === 'PATCH' && /\/rest\/v1\/venueplay_founding\?id=eq\.[^&]+&or=\(stripe_subscription_id/.test(u)) {
    return new Promise(function (res) { BARRIER_Q.push(function () { res(rigFetch(url, opts)); }); if (BARRIER_Q.length >= 2) { var q = BARRIER_Q.splice(0); BARRIER = false; q.forEach(function (f) { f(); }); } });
  }   // the claim table at fault: the claim fails open
  if (/\/rest\/v1\/vp_stripe_events$/.test(u) && method === 'POST') {
    var eb = JSON.parse(opts.body); var had = tbl('vp_stripe_events').filter(function (r) { return r.event_id === eb.event_id; })[0];
    if (had) return RS(201, []);
    var er = { event_id: eb.event_id, event_type: eb.event_type || null, claimed_at: new Date(Date.now()).toISOString(), completed_at: null, attempts: 1 };
    tbl('vp_stripe_events').push(er); return RS(201, [er]);
  }
  if (/\/rest\/v1\/vp_venues\?id=eq\./.test(u) && method === 'PATCH' && PATCH_FAIL_IDS.some(function (x) { return u.indexOf(x) !== -1; })) return RS(503, 'blip');
  if (/\/rest\/v1\/venueplay_founding\?or=/.test(u)) PRIOR_Q.push(u);
  if (u.indexOf('api.stripe.com') !== -1) {
    STRIPE_HDRS.push({ url: u, method: String(method).toUpperCase(), headers: (opts && opts.headers) || {} });
    /* Stripe's list of a customer's open / uncollectible invoices (vpbOwingBills): from INVOICES, or a fault when the customer is in INV_FAIL. */
    /* One invoice (INV_OBJ) and a refund (recorded in REFUNDS with its Idempotency-Key; Stripe hands back the same refund for a key it
       has seen; REFUND_FAIL answers a fault). */
    var io = /\/v1\/invoices\/([A-Za-z0-9_]+)(\?|$)/.exec(u);
    /* The current (Basil) shape: an invoice lists its payments only when asked (?expand[]=payments, from INV_PAYS when INV_EXPAND), or
       through /invoice_payments?invoice= (from INV_PAYS). */
    if (io && String(method).toUpperCase() === 'GET') {
      if (!INV_OBJ[io[1]]) return RS(404, { error: { code: 'resource_missing', message: 'No such invoice' } });
      var iv = JSON.parse(JSON.stringify(INV_OBJ[io[1]]));
      if (/expand(\[\]|%5B%5D)=payments/.test(u) && INV_EXPAND && INV_PAYS[io[1]]) iv.payments = { object: 'list', data: INV_PAYS[io[1]] };
      return RS(200, iv);
    }
    var ip = /\/v1\/invoice_payments\?invoice=([A-Za-z0-9_]+)/.exec(u);
    if (ip && String(method).toUpperCase() === 'GET') return RS(200, { object: 'list', has_more: false, data: (INV_LISTOK && INV_PAYS[ip[1]]) || [] });
    if (/\/v1\/refunds$/.test(u) && String(method).toUpperCase() === 'POST') {
      var rk = ((opts && opts.headers) || {})['Idempotency-Key'] || '';
      var rb = parseQ(String(opts.body || ''));
      REFUND_CALLS.push({ key: rk, body: rb });
      if (REFUND_FAIL) return RS(500, { error: { message: 'Stripe is having a moment' } });
      var seenR = REFUNDS.filter(function (r) { return r.key && r.key === rk; })[0];
      if (seenR) return RS(200, seenR.obj);
      var robj = { id: 're_' + (REFUNDS.length + 1), object: 'refund', status: REFUND_STATUS, amount: 7500, payment_intent: rb.payment_intent || null, charge: rb.charge || null };
      REFUNDS.push({ key: rk, obj: robj }); return RS(200, robj);
    }
    var im = /\/v1\/invoices\?customer=([^&]+)&status=([a-z]+)/.exec(u);
    if (im && String(method).toUpperCase() === 'GET') {
      var ic = decodeURIComponent(im[1]);
      if (INV_FAIL[ic]) return RS(500, { error: { message: 'Stripe is having a moment' } });
      return RS(200, { object: 'list', has_more: false, data: (INVOICES[ic] || []).filter(function (x) { return x.status === im[2]; }) });
    }
    var dm = /\/v1\/subscriptions\/([A-Za-z0-9_]+)$/.exec(u);
    if (dm && String(method).toUpperCase() === 'DELETE' && DELETE_FAIL[dm[1]]) { stripeCalls.push({ url: u, body: '', method: 'DELETE' }); return RS(500, { error: { message: 'Stripe is having a moment' } }); }
    var sm = /\/v1\/subscriptions\/([A-Za-z0-9_]+)(\?|$)/.exec(u);
    if (sm && String(method).toUpperCase() === 'GET') {
      stripeCalls.push({ url: u, body: '', method: 'GET' });
      return SUBS[sm[1]] ? RS(200, SUBS[sm[1]]) : RS(404, { error: { code: 'resource_missing', message: 'No such subscription' } });
    }
  }
  return rigFetch(url, opts);
};
function U(nn) { return '58000000-0000-4000-8000-' + ('000000000000' + nn).slice(-12); }
var ADMIN = U(9);
ENV.CARD_LINK_SECRET = 'card-link-secret-for-tests-only-0123456789';
function world() {
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; AUTH = []; SUBS = {}; STRIPE_HDRS = []; INVOICES = {}; INV_FAIL = {}; DELETE_FAIL = {}; PATCH_FAIL_IDS = []; BARRIER_Q = []; INV_OBJ = {}; REFUNDS = []; REFUND_CALLS = []; REFUND_FAIL = false; INV_PAYS = {}; INV_EXPAND = true; INV_LISTOK = true; REFUND_STATUS = 'succeeded';   /* LOCK_DOWN and BARRIER are set and cleared by tabsRaceNoLock around its own world() */
  ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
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
function daysAgo(n) { return new Date(Date.now() - n * 86400000).toISOString(); }
function words(html) { return String(html || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<style[\s\S]*?<\/style>/g, '')
  .replace(/<\/(p|td|tr|h1|div)>|<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&#39;|&rsquo;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); }
/* The house words every customer sentence here keeps: no long dash, venueplay in lower case, no mobile number. */
function houseOk(t) { t = String(t || ''); return !/[–—]/.test(t) && !/VenuePlay/.test(t) && !/\b04\d{2}\s?\d{3}\s?\d{3}\b/.test(t); }

/* ---- the public sign-up, run for real ---- */
var IPN = 0;
async function signup(o) {
  o = o || {};
  var body = { email: o.email || 'pat@thepub.example', name: 'Pat', mobile: ('mobile' in o) ? o.mobile : '0412345678', founding_code: '', plan: o.plan || 'monthly',
    venues: [{ name: o.venue || 'The Pub', seats: 40, postcode: '4000', entity_type: 'for_profit' }], compliance_accepted: true };
  var ip = '198.51.100.' + (++IPN);
  var before = DB.venueplay_founding.length;
  stripeCalls.length = 0; STRIPE_HDRS = [];
  var r = await handleCheckout({ text: function () { return Promise.resolve(JSON.stringify(body)); }, json: function () { return Promise.resolve(body); },
    headers: { get: function (k) { return String(k).toLowerCase() === 'cf-connecting-ip' ? ip : null; } } }, ENV, J);
  var co = stripeCalls.filter(function (c) { return /checkout\/sessions/.test(c.url); })[0];
  var form = co ? parseQ(co.body) : null;
  return { status: r.status, body: r.body, rowsAdded: DB.venueplay_founding.length - before, form: form,
    trialDays: form ? Math.round((Number(form['subscription_data[trial_end]']) - Date.now() / 1000) / 86400) : null };
}
function acct(o) { var r = Object.assign({ id: newId(), venue_name: 'The Pub', contact_email: 'pat@thepub.example', mobile: '0412345678', created_at: daysAgo(200),
  status: 'card_on_file', stripe_subscription_id: null, plan: 'monthly', max_seats: 40 }, o || {}); DB.venueplay_founding.push(r); return r; }

function restartEvent(evId, csId, sub, inv, cents, f, v) {
  return { id: evId, type: 'checkout.session.completed', data: { object: { id: csId, mode: 'subscription', customer: 'cus_b', subscription: sub, invoice: inv, amount_total: cents,
    customer_details: { email: 'back@pub.example' }, client_reference_id: f.id, metadata: { vp_restart: '1', venue_id: v.id, row_id: f.id } } } };
}
function setup(n, venueStatus) {
  world();
  var f = acct({ id: U(300 + n), venue_name: 'Back Pub', contact_email: 'back@pub.example', status: 'card_on_file', stripe_subscription_id: 'sub_a', stripe_customer_id: 'cus_b', plan: 'monthly' });
  var v = { id: U(400 + n), name: 'Back Pub', founding_id: f.id, status: venueStatus || 'active', suspended_reason: venueStatus === 'suspended' ? 'ended' : null };
  DB.vp_venues.push(v);
  SUBS.sub_a = { id: 'sub_a', status: 'active' }; SUBS.sub_b = { id: 'sub_b', status: 'active', latest_invoice: 'in_b' };
  INV_OBJ.in_b = { id: 'in_b', status: 'paid', subscription: 'sub_b', payment_intent: 'pi_b', amount_paid: 7500 };
  STRIPE_HDRS = []; stripeCalls.length = 0; sent.length = 0;
  return { f: f, v: v };
}
function deletes(sub) { return STRIPE_HDRS.filter(function (c) { return c.method === 'DELETE' && new RegExp('/subscriptions/' + sub + '$').test(c.url); }).length; }

(async function () {
  section('1. A second restart page is paid while the venue is already back on another live subscription');
  var a = setup(1);
  await vpaHandleStripeEvent(ENV, restartEvent('evt_r1', 'cs_r1', 'sub_b', 'in_b', 7500, a.f, a.v));
  check('the second subscription is cancelled at Stripe (it would bill every month)', deletes('sub_b') === 1, STRIPE_HDRS.map(function (c) { return c.method + ' ' + c.url; }));
  check('the kept subscription is never cancelled', deletes('sub_a') === 0, deletes('sub_a'));
  check('its payment is refunded in full, once, keyed to the page', REFUND_CALLS.length === 1 && REFUND_CALLS[0].body.payment_intent === 'pi_b' && /cs_r1/.test(REFUND_CALLS[0].key), REFUND_CALLS);
  check('the account keeps its first subscription and the venue stays on', a.f.stripe_subscription_id === 'sub_a' && a.v.status === 'active', [a.f.stripe_subscription_id, a.v.status]);
  var pay = sent.filter(function (m) { return (m.to || []).indexOf('back@pub.example') !== -1; });
  check('the venue gets ONE plain email saying it is refunded', pay.length === 1 && /refund/i.test(words(pay[0].html)) && houseOk(words(pay[0].html)) && houseOk(pay[0].subject), pay.map(function (m) { return [m.subject, words(m.html).slice(0, 300)]; }));
  var hq = sent.filter(function (m) { return /second restart/.test(m.subject || ''); });
  check('HQ is told it was cancelled and refunded (no hand refund asked)', hq.length === 1 && /refunded automatically/.test(hq[0].html) && !/please cancel and refund it in Stripe/.test(hq[0].html), hq.map(function (m) { return m.html; }));
  check('the audit row names the refund', DB.vp_admin_audit.some(function (r) { return r.action === 'venue_restart_duplicate' && r.detail && r.detail.refund_id && r.detail.cancelled_at_stripe === true; }), DB.vp_admin_audit.filter(function (r) { return r.action === 'venue_restart_duplicate'; }).map(function (r) { return r.detail; }));

  section('2. Stripe sends the same event again: one refund, one email');
  var refunds1 = REFUNDS.length;
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, restartEvent('evt_r1b', 'cs_r1', 'sub_b', 'in_b', 7500, a.f, a.v));
  check('no second refund is made (Stripe hands back the same one)', REFUNDS.length === refunds1, REFUNDS.length);
  check('and the venue is not emailed again', sent.filter(function (m) { return (m.to || []).indexOf('back@pub.example') !== -1; }).length === 0, sent.map(function (m) { return m.subject; }));

  section('3. The refund does not go through: HQ is asked to refund by hand, the venue is told it will be');
  var c = setup(3);
  REFUND_FAIL = true;
  await vpaHandleStripeEvent(ENV, restartEvent('evt_r3', 'cs_r3', 'sub_b', 'in_b', 7500, c.f, c.v));
  var hq3 = sent.filter(function (m) { return /second restart/.test(m.subject || ''); })[0];
  check('HQ is asked to refund it by hand', !!hq3 && /refund it in Stripe by hand/.test(hq3.html), hq3 && hq3.html);
  var p3 = sent.filter(function (m) { return (m.to || []).indexOf('back@pub.example') !== -1; })[0];
  check('the venue is told it WILL be refunded, never that it has been', !!p3 && /We will refund/.test(words(p3.html)) && !/We have refunded/.test(words(p3.html)), p3 && words(p3.html));

  section('4. A first restart page (the venue still off) is switched on as before: nothing cancelled or refunded');
  var d = setup(4, 'suspended');
  d.f.stripe_subscription_id = 'sub_old'; SUBS.sub_old = { id: 'sub_old', status: 'canceled' };
  await vpaHandleStripeEvent(ENV, restartEvent('evt_r4', 'cs_r4', 'sub_b', 'in_b', 7500, d.f, d.v));
  check('switched on, on the new subscription', d.v.status === 'active' && d.f.stripe_subscription_id === 'sub_b', [d.v.status, d.f.stripe_subscription_id]);
  check('nothing cancelled, nothing refunded', deletes('sub_b') === 0 && REFUND_CALLS.length === 0, [deletes('sub_b'), REFUND_CALLS.length]);

  if (bad) throw new Error('restart duplicate: ' + bad + ' of ' + ran + ' failed');
  print(''); print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
