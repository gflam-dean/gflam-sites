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

/* Review r1: a subscription READ that fails (Stripe 500), by id. */
var SUB_FAIL = {}, DONE = false;
var r1Fetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url), method = String((opts && opts.method) || 'GET').toUpperCase();
  var sm = /\/v1\/subscriptions\/([A-Za-z0-9_]+)(\?|$)/.exec(u);
  if (sm && method === 'GET' && SUB_FAIL[sm[1]]) return RS(500, { error: { type: 'api_error', message: 'Stripe is having a moment' } });
  return r1Fetch(url, opts);
};
function restartEvent(evId, csId, sub, inv, cents, f, v) {
  return { id: evId, type: 'checkout.session.completed', data: { object: { id: csId, mode: 'subscription', customer: 'cus_b', subscription: sub, invoice: inv, amount_total: cents,
    customer_details: { email: 'back@pub.example' }, client_reference_id: f.id, metadata: { vp_restart: '1', venue_id: v.id, row_id: f.id } } } };
}
function setup(n, venueStatus) {
  world(); SUB_FAIL = {};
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


  section('5. Review r1 M1: the FIRST subscription cannot be read (Stripe 500): the event throws, nothing is changed');
  var m1 = setup(5);
  SUB_FAIL.sub_a = true;
  var tm1 = null; try { await vpaHandleStripeEvent(ENV, restartEvent('evt_r5', 'cs_r5', 'sub_b', 'in_b', 7500, m1.f, m1.v)); } catch (e) { tm1 = String(e && e.message || e); }
  check('it throws, so Stripe sends it again', tm1 !== null, tm1);
  check('the account keeps the first subscription (never written over by the second)', m1.f.stripe_subscription_id === 'sub_a', m1.f.stripe_subscription_id);
  check('nothing cancelled, nothing refunded, nobody emailed yet', deletes('sub_b') === 0 && REFUND_CALLS.length === 0 && sent.length === 0, [deletes('sub_b'), REFUND_CALLS.length, sent.length]);

  section('6. Review r1 S5: the cancel fails: the event throws BEFORE any refund, row or email, and Stripe\'s resend finishes it');
  var c6 = setup(6);
  DELETE_FAIL.sub_b = true;
  var t6 = null; try { await vpaHandleStripeEvent(ENV, restartEvent('evt_r6', 'cs_r6', 'sub_b', 'in_b', 7500, c6.f, c6.v)); } catch (e) { t6 = String(e && e.message || e); }
  check('it throws', t6 !== null, t6);
  check('no refund, no audit row, no email yet', REFUND_CALLS.length === 0 && !DB.vp_admin_audit.some(function (r) { return r.action === 'venue_restart_duplicate'; }) && sent.length === 0, [REFUND_CALLS.length, sent.length]);
  DELETE_FAIL.sub_b = false;
  await vpaHandleStripeEvent(ENV, restartEvent('evt_r6', 'cs_r6', 'sub_b', 'in_b', 7500, c6.f, c6.v));
  check('the resend cancels it and refunds it once', deletes('sub_b') === 2 && REFUND_CALLS.length === 1, [deletes('sub_b'), REFUND_CALLS.length]);
  var p6 = sent.filter(function (m) { return (m.to || []).indexOf('back@pub.example') !== -1; });
  check('and the venue gets one email', p6.length === 1, p6.length);

  section('7. Review r1 S1, S2, N1: the words');
  var w7 = setup(7);
  await vpaHandleStripeEvent(ENV, restartEvent('evt_r7', 'cs_r7', 'sub_b', 'in_b', 7500, w7.f, w7.v));
  var m7 = sent.filter(function (m) { return (m.to || []).indexOf('back@pub.example') !== -1; })[0], t7 = words(m7 && m7.html);
  check('the venue is told the second plan is stopped and the money refunded, both true', /stopped the second payment plan/.test(t7) && /We have refunded the \$75\.00/.test(t7), t7.slice(0, 400));
  check('the email ends with the venueplay sign-off', !!m7 && /data-vp-signoff="1"/.test(m7.html) && /venueplay team/.test(t7), t7.slice(-300));
  var h7 = sent.filter(function (m) { return /second restart/.test(m.subject || ''); })[0];
  check('HQ is told FYI (nothing left to do), not "Action needed: CHECK SIGNUP"', !!h7 && /FYI/.test(h7.subject) && !/CHECK SIGNUP|Action needed/.test(h7.subject), h7 && h7.subject);
  var w7b = setup(17); REFUND_FAIL = true;
  await vpaHandleStripeEvent(ENV, restartEvent('evt_r7b', 'cs_r7b', 'sub_b', 'in_b', 7500, w7b.f, w7b.v));
  var h7b = sent.filter(function (m) { return /second restart/.test(m.subject || ''); })[0];
  check('a refund that did not go through is Action needed for HQ', !!h7b && /Action needed/.test(h7b.subject), h7b && h7b.subject);

  section('8. Review r1 S3: no email on the page: the account\'s own contact email is used');
  var e8 = setup(8);
  var ev8 = restartEvent('evt_r8', 'cs_r8', 'sub_b', 'in_b', 7500, e8.f, e8.v); delete ev8.data.object.customer_details;
  await vpaHandleStripeEvent(ENV, ev8);
  check('the venue is still told, at the account\'s email', sent.filter(function (m) { return (m.to || []).indexOf('back@pub.example') !== -1; }).length === 1, sent.map(function (m) { return [m.to, m.subject]; }));

  section('9. Review r1 S4: the first plan is already set to END (they cancelled, then paid to come back): NOT a duplicate');
  var d9 = setup(9);
  SUBS.sub_a = { id: 'sub_a', status: 'active', cancel_at_period_end: true };
  d9.v.cancel_at_period_end = true;
  await vpaHandleStripeEvent(ENV, restartEvent('evt_r9', 'cs_r9', 'sub_b', 'in_b', 7500, d9.f, d9.v));
  check('nothing cancelled, nothing refunded', deletes('sub_b') === 0 && REFUND_CALLS.length === 0, [deletes('sub_b'), REFUND_CALLS.length]);
  check('the account moves to the new plan they paid for, and the venue is no longer marked to end', d9.f.stripe_subscription_id === 'sub_b' && d9.v.status === 'active' && d9.v.cancel_at_period_end === false, [d9.f.stripe_subscription_id, d9.v.status, d9.v.cancel_at_period_end]);
  var h9 = sent.filter(function (m) { return /came back before its old plan ended/.test(m.subject || '') && /sub_a/.test(m.html || ''); })[0];
  check('HQ is told the old plan ends at its period end and the days overlap', !!h9 && /ends at the end of its paid period/.test(h9.html), sent.map(function (m) { return m.subject; }));
  check('the venue is NOT sent the "not used" email', sent.filter(function (m) { return /was not used/.test(m.subject || ''); }).length === 0, sent.map(function (m) { return m.subject; }));

  section('10. Review r2 S1: EVERY venue on the account set to end, one comes back: held for HQ, nothing automatic');
  var a10 = setup(10);
  SUBS.sub_a = { id: 'sub_a', status: 'active', cancel_at_period_end: true };
  a10.v.cancel_at_period_end = true;
  var y10 = { id: U(510), name: 'Sister Pub', founding_id: a10.f.id, status: 'active', suspended_reason: null, cancel_at_period_end: true };
  DB.vp_venues.push(y10);
  await vpaHandleStripeEvent(ENV, restartEvent('evt_r10', 'cs_r10', 'sub_b', 'in_b', 7500, a10.f, a10.v));
  check('the account stays on the first plan and nothing is cancelled or refunded', a10.f.stripe_subscription_id === 'sub_a' && deletes('sub_b') === 0 && REFUND_CALLS.length === 0, [a10.f.stripe_subscription_id, deletes('sub_b'), REFUND_CALLS.length]);
  check('no venue mark is changed (the sibling would otherwise play free when the old plan ends)', a10.v.cancel_at_period_end === true && y10.cancel_at_period_end === true, [a10.v.cancel_at_period_end, y10.cancel_at_period_end]);
  var h10 = sent.filter(function (m) { return /Action needed/.test(m.subject || '') && /paid to come back/.test(m.subject || ''); });
  check('HQ gets ONE Action needed email naming the other venue still set to end', h10.length === 1 && /Sister Pub/.test(h10[0].html) && /sub_b/.test(h10[0].html), sent.map(function (m) { return m.subject; }));
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, restartEvent('evt_r10b', 'cs_r10', 'sub_b', 'in_b', 7500, a10.f, a10.v));
  check('a resent event does not email HQ again', sent.length === 0, sent.map(function (m) { return m.subject; }));
  check('review r4 N2: the first held email says the venue is off in between and the days are paid on both plans',
    /off from when sub_a ends until/.test(h10[0].html) && /paid on both plans/.test(h10[0].html), h10[0].html);
  check('review r3 N2: the held email gives HQ the steps in plain words (which plan to cancel and refund, or keep)',
    /cancel sub_b in Stripe and refund/.test(h10[0].html) && /coming back/.test(h10[0].html) && /HQ/.test(h10[0].html), h10[0].html);

  section('10b. Review r3 S1: HQ never acted on the held restart and the old plan ends: HQ is told again, once');
  SUBS.sub_a = { id: 'sub_a', status: 'canceled', cancel_at_period_end: true };
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, { id: 'evt_a_end', type: 'customer.subscription.deleted', data: { object: { id: 'sub_a', customer: 'cus_b', status: 'canceled', cancel_at_period_end: true } } });
  var h10e = sent.filter(function (m) { return /Action needed/.test(m.subject || '') && /still billing/.test(m.subject || ''); });
  check('one Action needed email: the new plan sub_b is still billing every month while the venues are ending', h10e.length === 1 && /sub_b/.test(h10e[0].html) && /Back Pub/.test(h10e[0].html), sent.map(function (m) { return m.subject; }));
  check('the venues still end with the old plan, as they should (no free play)', a10.v.suspended_reason === 'ending' && y10.suspended_reason === 'ending', [a10.v.suspended_reason, y10.suspended_reason]);
  check('nothing cancelled or refunded automatically', deletes('sub_b') === 0 && REFUND_CALLS.length === 0, [deletes('sub_b'), REFUND_CALLS.length]);
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, { id: 'evt_a_end2', type: 'customer.subscription.deleted', data: { object: { id: 'sub_a', customer: 'cus_b', status: 'canceled', cancel_at_period_end: true } } });
  check('Stripe sending the end again does not email HQ again', !sent.some(function (m) { return /still billing/.test(m.subject || ''); }), sent.map(function (m) { return m.subject; }));

  /* An invoice line for the old plan sub_a, Stripe's current (Basil) shape: parent.subscription_item_details names the plan. */
  function subLine(amount, ps, pe, o) { return Object.assign({ object: 'line_item', amount: amount, currency: 'aud', period: { start: ps, end: pe }, discount_amounts: [],
    parent: { type: 'subscription_item_details', subscription_item_details: { subscription: 'sub_a', proration: false } } }, o || {}); }
  section('11. Review r2 N1 and S2: the words about the overlap');
  var b11 = setup(11);
  SUBS.sub_a = { id: 'sub_a', status: 'trialing', cancel_at_period_end: true };
  b11.v.cancel_at_period_end = true;
  await vpaHandleStripeEvent(ENV, restartEvent('evt_r11', 'cs_r11', 'sub_b', 'in_b', 7500, b11.f, b11.v));
  var h11 = sent.filter(function (m) { return /came back before its old plan ended/.test(m.subject || ''); })[0];
  check('a plan in its free month: HQ is told nothing was paid twice (FYI)', !!h11 && /FYI/.test(h11.subject) && /free month/.test(h11.html) && /nothing was paid twice/.test(h11.html) && !/were paid twice/.test(h11.html), h11 && [h11.subject, h11.html]);
  var c11 = setup(12);
  var nowS = Math.floor(Date.now() / 1000);
  SUBS.sub_a = { id: 'sub_a', status: 'active', cancel_at_period_end: true, latest_invoice: 'in_a', items: { data: [{ current_period_start: nowS - 10 * 86400, current_period_end: nowS + 20 * 86400 }] } };
  INV_OBJ.in_a = { id: 'in_a', status: 'paid', subscription: 'sub_a', amount_paid: 7500, billing_reason: 'subscription_cycle', currency: 'aud',
    lines: { has_more: false, data: [subLine(7500, nowS - 10 * 86400, nowS + 20 * 86400)] } };
  c11.v.cancel_at_period_end = true;
  await vpaHandleStripeEvent(ENV, restartEvent('evt_r12', 'cs_r12', 'sub_b', 'in_b', 7500, c11.f, c11.v));
  var h12 = sent.filter(function (m) { return /came back before its old plan ended/.test(m.subject || ''); })[0];
  check('a paid plan: HQ is told Action needed with the overlap amount ($50.00 of $75.00 for 20 of 30 days)', !!h12 && /Action needed/.test(h12.subject) && /\$50\.00/.test(h12.html), h12 && [h12.subject, h12.html]);

  section('12. Review r2 N2: the cancelled duplicate\'s own ended event sends no "event ignored" email');
  var d12 = setup(13);
  await vpaHandleStripeEvent(ENV, restartEvent('evt_r13', 'cs_r13', 'sub_b', 'in_b', 7500, d12.f, d12.v));
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, { id: 'evt_del_b', type: 'customer.subscription.deleted', data: { object: { id: 'sub_b', customer: 'cus_b', status: 'canceled' } } });
  check('the venue stays on', d12.v.status === 'active', d12.v.status);
  check('no "event for another subscription was ignored" email for the duplicate we cancelled', !sent.some(function (m) { return /another subscription was ignored/.test(m.subject || ''); }), sent.map(function (m) { return m.subject; }));
  check('the ignore is still written down', DB.vp_admin_audit.some(function (r) { return r.action === 'event_ignored_non_current_subscription'; }), DB.vp_admin_audit.map(function (r) { return r.action; }));

  section('13. Review r3 M1: the overlap figure comes ONLY from the old plan\'s own line for the current period');
  async function overlapNote(n, inv, subOver) {
    var x = setup(40 + n), nS = Math.floor(Date.now() / 1000);
    SUBS.sub_a = Object.assign({ id: 'sub_a', status: 'active', cancel_at_period_end: true, latest_invoice: 'in_a', items: { data: [{ current_period_start: nS - 10 * 86400, current_period_end: nS + 20 * 86400 }] } }, subOver || {});
    if (inv) INV_OBJ.in_a = Object.assign({ id: 'in_a', status: 'paid', subscription: 'sub_a', billing_reason: 'subscription_cycle', currency: 'aud' }, inv(nS));
    x.v.cancel_at_period_end = true;
    await vpaHandleStripeEvent(ENV, restartEvent('evt_o' + n, 'cs_o' + n, 'sub_b', 'in_b', 7500, x.f, x.v));
    var m = sent.filter(function (mm) { return /came back before its old plan ended/.test(mm.subject || ''); })[0];
    return m ? m.subject + ' | ' + words(m.html) : '(no email)';
  }
  var cur = function (nS) { return [nS - 10 * 86400, nS + 20 * 86400]; };
  var o1 = await overlapNote(1, function (nS) { var p = cur(nS); return { amount_paid: 12000, lines: { has_more: false, data: [subLine(7500, p[0], p[1]),
    { object: 'line_item', amount: 4500, currency: 'aud', period: { start: p[0] - 5 * 86400, end: p[0] - 5 * 86400 }, parent: { type: 'invoice_item_details', invoice_item_details: { invoice_item: 'ii_1' } }, description: 'Extra Player' }] } }; });
  check('a $75 renewal that also carried $45 of other lines: about $50.00 (never $80.00)', /about \$50\.00/.test(o1) && !/\$80\.00/.test(o1), o1);
  var o2 = await overlapNote(2, function (nS) { var p = cur(nS); return { billing_reason: 'subscription_update', amount_paid: 900, lines: { has_more: false, data: [subLine(900, nS - 86400, p[1], { parent: { type: 'subscription_item_details', subscription_item_details: { subscription: 'sub_a', proration: true } } })] } }; });
  check('a mid-cycle proration bill: could not be worked out (never $6.00)', /could not be worked out/.test(o2) && !/\$6\.00/.test(o2), o2);
  var o2b = await overlapNote(21, function (nS) { var p = cur(nS); return { billing_reason: 'subscription_update', amount_paid: 7500, lines: { has_more: false, data: [subLine(7500, p[0], p[1])] } }; });
  check('a bill that is not a renewal or first bill (subscription_update): could not be worked out', /could not be worked out/.test(o2b), o2b);
  var o2c = await overlapNote(22, function (nS) { var p = cur(nS); return { amount_paid: 8400, lines: { has_more: false, data: [subLine(7500, p[0], p[1]),
    subLine(900, nS - 15 * 86400, p[0], { parent: { type: 'subscription_item_details', subscription_item_details: { subscription: 'sub_a', proration: true } } })] } }; });
  check('a renewal that also carries a proration line for the plan: could not be worked out', /could not be worked out/.test(o2c), o2c);
  var o3 = await overlapNote(3, function (nS) { var p = cur(nS); return { amount_paid: 6000, total_discount_amounts: [{ amount: 1500, discount: 'di_1' }], lines: { has_more: false, data: [subLine(7500, p[0], p[1], { discount_amounts: [{ amount: 1500, discount: 'di_1' }] })] } }; });
  check('a discounted line: the price after the discount ($60 x 20/30 = about $40.00)', /about \$40\.00/.test(o3), o3);
  var o4 = await overlapNote(4, function (nS) { var p = cur(nS); return { amount_paid: 7500, lines: { has_more: false, data: [subLine(7500, p[0], p[1], { taxes: [{ amount: 682, tax_behavior: 'inclusive' }] })] } }; });
  check('a GST-inclusive line: GST is inside the price, nothing added (about $50.00)', /about \$50\.00/.test(o4), o4);
  var o4b = await overlapNote(5, function (nS) { var p = cur(nS); return { amount_paid: 8250, lines: { has_more: false, data: [subLine(7500, p[0], p[1], { taxes: [{ amount: 750, tax_behavior: 'exclusive' }] })] } }; });
  check('a line with tax ADDED on top: could not be worked out (never guessed)', /could not be worked out/.test(o4b), o4b);
  var o5 = await overlapNote(6, function (nS) { var p = cur(nS); return { amount_paid: 15000, lines: { has_more: false, data: [subLine(7500, p[0], p[1]), subLine(7500, p[0], p[1])] } }; });
  check('two lines for the plan in the period: could not be worked out', /could not be worked out/.test(o5), o5);
  var o6 = await overlapNote(7, function (nS) { var p = cur(nS); return { amount_paid: 7500, currency: 'usd', lines: { has_more: false, data: [subLine(7500, p[0], p[1], { currency: 'usd' })] } }; });
  check('not in AUD: could not be worked out', /could not be worked out/.test(o6), o6);
  var o7 = await overlapNote(8, function (nS) { var p = cur(nS); return { amount_paid: 7500, lines: { has_more: true, data: [subLine(7500, p[0], p[1])] } }; });
  check('lines not all on the invoice (has_more): could not be worked out', /could not be worked out/.test(o7), o7);
  var o8 = await overlapNote(9, function (nS) { var p = cur(nS); return { amount_paid: 7500, lines: { has_more: false, data: [subLine(7500, p[0] - 30 * 86400, p[0])] } }; });
  check('only last period\'s line on the invoice: could not be worked out', /could not be worked out/.test(o8), o8);
  section('13b. Review r4 S1: a discount or credit the plan\'s own line does not carry: could not be worked out');
  var other = function (p) { return { object: 'line_item', amount: 4500, currency: 'aud', period: { start: p[0] - 5 * 86400, end: p[0] - 5 * 86400 }, parent: { type: 'invoice_item_details', invoice_item_details: { invoice_item: 'ii_2' } } }; };
  var o10 = await overlapNote(30, function (nS) { var p = cur(nS); return { amount_paid: 8250, lines: { has_more: false, data: [subLine(7500, p[0], p[1], { pretax_credit_amounts: [{ amount: 3750, type: 'discount', discount: 'di_9' }] }), other(p)] } }; });
  check('a 50% discount carried as a pre-tax credit on the line, plus another line: never about $50.00', /could not be worked out/.test(o10) && !/\$50\.00/.test(o10), o10);
  var o11 = await overlapNote(31, function (nS) { var p = cur(nS); return { amount_paid: 8250, total_discount_amounts: [{ amount: 3750, discount: 'di_9' }], lines: { has_more: false, data: [subLine(7500, p[0], p[1]), other(p)] } }; });
  check('a discount only on the invoice (not on the line), plus another line: could not be worked out', /could not be worked out/.test(o11) && !/\$50\.00/.test(o11), o11);
  var o12 = await overlapNote(32, function (nS) { var p = cur(nS); return { amount_paid: 8250, total_discount_amounts: [{ amount: 3750, discount: 'di_9' }], total_pretax_credit_amounts: [{ amount: 3750, type: 'discount' }], lines: { has_more: false, data: [subLine(7500, p[0], p[1]), other(p)] } }; });
  check('both at invoice level: could not be worked out', /could not be worked out/.test(o12), o12);
  var o13 = await overlapNote(33, function (nS) { var p = cur(nS); return { amount_paid: 8250, lines: { has_more: false, data: [subLine(7500, p[0], p[1], { discounts: ['di_9'] }), other(p)] } }; });
  check('the line names a discount but carries no amount for it: could not be worked out', /could not be worked out/.test(o13), o13);
  check('a clean discounted single-line invoice still gives the right figure (about $40.00)', /about \$40\.00/.test(o3), o3);
  var t14 = Math.floor(Date.now() / 1000), s14 = t14 - 30 * 86400 + 2, e14 = t14 + 2;
  var o14 = await overlapNote(34, function () { return { amount_paid: 7500, lines: { has_more: false, data: [subLine(7500, s14, e14)] } }; }, { items: { data: [{ current_period_start: s14, current_period_end: e14 }] } });
  check('review r4 N1: a couple of seconds left (rounds to $0): nothing overlapped, not "could not be worked out"', /nothing overlapped/.test(o14) && !/could not be worked out/.test(o14), o14);

  var nS9 = Math.floor(Date.now() / 1000);
  var o9 = await overlapNote(10, null, { items: { data: [{ current_period_start: nS9 - 40 * 86400, current_period_end: nS9 - 10 * 86400 }] } });
  check('review r3 N1: the old plan\'s paid period is already over: nothing overlapped (FYI), never "could not be worked out"', /nothing overlapped/.test(o9) && /FYI/.test(o9) && !/could not be worked out/.test(o9) && !/were paid twice/.test(o9), o9);

  if (bad) throw new Error('restart duplicate: ' + bad + ' of ' + ran + ' failed');
  print(''); print('ALL ' + ran + ' CHECKS PASSED');
  DONE = true;
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); });
drainMicrotasks();
/* An async suite whose promise rejects still exits 0 under jsc: thrown HERE, at the top level, after every microtask has run. */
if (!DONE || bad) throw new Error('restart duplicate: ' + bad + ' of ' + ran + ' failed' + (DONE ? '' : ' (the run did not finish)'));
