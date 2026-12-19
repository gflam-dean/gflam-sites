/* A LATE OR RESENT FAILED-PAYMENT EVENT NEVER SWITCHES OFF A VENUE THAT HAS PAID (billing breaker, 20 Dec 2026, MUST-1;
   builds/full-audit-20dec/billing-breaker.md).
   Stripe sends an event again when our first answer was not a 2xx (a database or Stripe blip), for up to three days, and does
   not promise order. invoice.payment_failed carries the invoice AS IT WAS when the try failed. A monthly venue's second failed
   try (attempt_count 2) whose first delivery got a 500, paid on its Account page ten minutes later (invoice.paid handled: it
   was not switched off, so nothing to switch on), was then switched OFF by the redelivery and emailed "Your games are paused
   until it is paid", with no event left that would ever switch it back on. The same for a late customer.subscription.updated
   'unpaid' after the subscription is active again.
   Now the invoice (and the subscription) is read from Stripe as it is NOW before anything is switched off or emailed:
     - paid or void now: nothing is switched off, no failed-card email, one audit row (payment_failed_after_settled);
     - open (or not found): exactly as before;
     - a read that fails: the event throws (Stripe sends it again), nothing done.
   RUNS the real billing Worker (tools/rig-billing-worker.js) through vpaHandleStripeEvent. Nothing leaves this process.
   Run from the repo root:  jsc tools/test-late-failed-event-20dec.js */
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

/* Around the 18 Dec harness: an invoice or subscription read that FAILS (Stripe 500), by id. */
var GET_FAIL = {}, GET_NULL = {}, DONE = false;   /* GET_NULL: Stripe answers with no object at all (JSON null), review r1 N3 */
var hFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url), method = String((opts && opts.method) || 'GET').toUpperCase();
  if (u.indexOf('api.stripe.com') !== -1 && method === 'GET') {
    for (var k in GET_FAIL) if (GET_FAIL[k] && new RegExp('/v1/(invoices|subscriptions)/' + k + '(\\?|$)').test(u)) return RS(500, { error: { type: 'api_error', message: 'Stripe is having a moment' } });
    for (var k2 in GET_NULL) if (GET_NULL[k2] && new RegExp('/v1/(invoices|subscriptions)/' + k2 + '(\\?|$)').test(u)) return RS(200, null);
  }
  return hFetch(url, opts);
};

function failedEvent(id, invId, cust, sub, tries) {
  return { id: id, type: 'invoice.payment_failed', data: { object: { id: invId, object: 'invoice', customer: cust, customer_email: 'late@pub.example',
    amount_due: 7500, attempt_count: tries, status: 'open', billing_reason: 'subscription_cycle', subscription: sub, hosted_invoice_url: 'https://invoice.stripe.com/i/late', lines: { data: [] } } } };
}
function setup(n) {
  world(); GET_FAIL = {}; GET_NULL = {};
  var f = acct({ id: U(100 + n), venue_name: 'Late Pub', contact_email: 'late@pub.example', status: 'card_on_file', stripe_subscription_id: 'sub_l', stripe_customer_id: 'cus_l', plan: 'monthly' });
  var v = { id: U(200 + n), name: 'Late Pub', founding_id: f.id, status: 'active', suspended_reason: null };
  DB.vp_venues.push(v);
  return { f: f, v: v };
}
function failMails() { return sent.filter(function (x) { return /did not go through/.test(x.subject || ''); }); }

(async function () {
  section('1. The redelivered try-2 failure of an invoice that is PAID now');
  var a = setup(1);
  SUBS.sub_l = { id: 'sub_l', status: 'active' };
  INV_OBJ.in_l1 = { id: 'in_l1', status: 'paid', subscription: 'sub_l', amount_paid: 7500, attempt_count: 3 };
  await vpaHandleStripeEvent(ENV, { id: 'evt_paid1', type: 'invoice.paid', data: { object: { id: 'in_l1', object: 'invoice', customer: 'cus_l', customer_email: 'late@pub.example',
    amount_paid: 7500, status: 'paid', billing_reason: 'subscription_cycle', subscription: 'sub_l', lines: { data: [] } } } });
  sent.length = 0;
  var t1 = null; try { await vpaHandleStripeEvent(ENV, failedEvent('evt_late1', 'in_l1', 'cus_l', 'sub_l', 2)); } catch (e) { t1 = String(e && e.message || e); }
  check('the venue that paid stays ON', t1 === null && a.v.status === 'active' && a.v.suspended_reason === null, [t1, a.v.status, a.v.suspended_reason]);
  check('and gets NO "did not go through" email for a bill it has paid', failMails().length === 0, failMails().map(function (m) { return m.subject; }));
  check('one audit row says the late failure was ignored because the invoice is paid now',
    DB.vp_admin_audit.filter(function (r) { return r.action === 'payment_failed_after_settled' && r.detail && r.detail.invoice === 'in_l1' && r.detail.now === 'paid'; }).length === 1,
    DB.vp_admin_audit.map(function (r) { return r.action; }));
  check('no account was switched off in the audit', !DB.vp_admin_audit.some(function (r) { return /^venue_suspended/.test(r.action); }), DB.vp_admin_audit.map(function (r) { return r.action; }));

  section('2. The failure of an invoice that is VOID now (HQ forgave it)');
  var b = setup(2);
  SUBS.sub_l = { id: 'sub_l', status: 'active' };
  INV_OBJ.in_l2 = { id: 'in_l2', status: 'void', subscription: 'sub_l' };
  sent.length = 0;
  var t2 = null; try { await vpaHandleStripeEvent(ENV, failedEvent('evt_late2', 'in_l2', 'cus_l', 'sub_l', 2)); } catch (e) { t2 = String(e && e.message || e); }
  check('a void invoice switches nothing off and sends no failed email', t2 === null && b.v.status === 'active' && failMails().length === 0, [t2, b.v.status, failMails().length]);

  section('3. A real try-2 failure (the invoice is still open): exactly as before');
  var c = setup(3);
  SUBS.sub_l = { id: 'sub_l', status: 'past_due' };
  INV_OBJ.in_l3 = { id: 'in_l3', status: 'open', subscription: 'sub_l', attempt_count: 2 };
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, failedEvent('evt_l3', 'in_l3', 'cus_l', 'sub_l', 2));
  var m3 = failMails()[0];
  check('the games are switched off', c.v.status === 'suspended' && c.v.suspended_reason === 'nonpayment', [c.v.status, c.v.suspended_reason]);
  check('and the email says paused', !!m3 && /Your games are paused until/.test(words(m3.html)), m3 && words(m3.html).slice(0, 200));
  var c1 = setup(4);
  SUBS.sub_l = { id: 'sub_l', status: 'past_due' };
  INV_OBJ.in_l4 = { id: 'in_l4', status: 'open', subscription: 'sub_l', attempt_count: 1 };
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, failedEvent('evt_l4', 'in_l4', 'cus_l', 'sub_l', 1));
  check('a first try on an open invoice: still on, told it is running as normal (as before)', c1.v.status === 'active' && failMails().length === 1 && /running as normal/.test(words(failMails()[0].html)), [c1.v.status, failMails().length]);

  section('4. The invoice cannot be read now: the event throws, nothing is done (Stripe sends it again)');
  var d = setup(5);
  SUBS.sub_l = { id: 'sub_l', status: 'past_due' };
  INV_OBJ.in_l5 = { id: 'in_l5', status: 'open', subscription: 'sub_l' };
  GET_FAIL.in_l5 = true;
  sent.length = 0;
  var t5 = null; try { await vpaHandleStripeEvent(ENV, failedEvent('evt_l5', 'in_l5', 'cus_l', 'sub_l', 2)); } catch (e) { t5 = String(e && e.message || e); }
  check('it throws', t5 !== null, t5);
  check('and switched nothing off and sent nothing', d.v.status === 'active' && failMails().length === 0, [d.v.status, failMails().length]);

  section('5. A late "unpaid" for a subscription that is active again');
  var e1 = setup(6);
  SUBS.sub_l = { id: 'sub_l', status: 'active' };
  await vpaHandleStripeEvent(ENV, { id: 'evt_u1', type: 'customer.subscription.updated', data: { object: { id: 'sub_l', customer: 'cus_l', status: 'unpaid' } } });
  check('the venue stays ON', e1.v.status === 'active', e1.v.status);
  check('one audit row says why', DB.vp_admin_audit.filter(function (r) { return r.action === 'payment_failed_after_settled' && r.detail && r.detail.subscription === 'sub_l' && r.detail.now === 'active'; }).length === 1, DB.vp_admin_audit.map(function (r) { return r.action; }));
  var e2 = setup(7);
  SUBS.sub_l = { id: 'sub_l', status: 'unpaid' };
  await vpaHandleStripeEvent(ENV, { id: 'evt_u2', type: 'customer.subscription.updated', data: { object: { id: 'sub_l', customer: 'cus_l', status: 'unpaid' } } });
  check('still unpaid at Stripe: switched off (as before)', e2.v.status === 'suspended' && e2.v.suspended_reason === 'nonpayment', [e2.v.status, e2.v.suspended_reason]);
  var e3 = setup(8);
  SUBS.sub_l = { id: 'sub_l', status: 'unpaid' };
  GET_FAIL.sub_l = true;
  var t8 = null; try { await vpaHandleStripeEvent(ENV, { id: 'evt_u3', type: 'customer.subscription.updated', data: { object: { id: 'sub_l', customer: 'cus_l', status: 'unpaid' } } }); } catch (e) { t8 = String(e && e.message || e); }
  check('the subscription cannot be read: it throws and nothing is switched off', t8 !== null && e3.v.status === 'active', [t8, e3.v.status]);


  section('6. Review r1 S1: a late "unpaid" while the subscription is past_due NOW (paid, then the NEXT bill\'s first try failed)');
  var g1 = setup(9);
  SUBS.sub_l = { id: 'sub_l', status: 'past_due' };
  await vpaHandleStripeEvent(ENV, { id: 'evt_u4', type: 'customer.subscription.updated', data: { object: { id: 'sub_l', customer: 'cus_l', status: 'unpaid' } } });
  check('the venue keeps its grace window on the new bill: stays ON (only "unpaid" NOW switches off)', g1.v.status === 'active', g1.v.status);
  var g2 = setup(10);
  SUBS.sub_l = { id: 'sub_l', status: 'trialing' };
  await vpaHandleStripeEvent(ENV, { id: 'evt_u5', type: 'customer.subscription.updated', data: { object: { id: 'sub_l', customer: 'cus_l', status: 'unpaid' } } });
  check('trialing now: stays ON', g2.v.status === 'active', g2.v.status);

  section('7. Review r1 N3: Stripe answers with no object at all: the event throws, nothing is done');
  var h1 = setup(11);
  SUBS.sub_l = { id: 'sub_l', status: 'past_due' };
  INV_OBJ.in_l11 = { id: 'in_l11', status: 'open', subscription: 'sub_l' };
  GET_NULL.in_l11 = true; sent.length = 0;
  var t11 = null; try { await vpaHandleStripeEvent(ENV, failedEvent('evt_l11', 'in_l11', 'cus_l', 'sub_l', 2)); } catch (e) { t11 = String(e && e.message || e); }
  check('no answer from Stripe: it throws, switches nothing off and sends nothing', t11 !== null && h1.v.status === 'active' && failMails().length === 0, [t11, h1.v.status, failMails().length]);

  section('8. Review r1 N2: the try count is the HIGHER of the event copy and Stripe now (annual, try 3 resent after try 4)');
  var k1 = setup(12);
  k1.f.plan = 'annual';
  SUBS.sub_l = { id: 'sub_l', status: 'past_due' };
  INV_OBJ.in_l12 = { id: 'in_l12', status: 'open', subscription: 'sub_l', attempt_count: 4 };
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, failedEvent('evt_l12', 'in_l12', 'cus_l', 'sub_l', 3));
  check('Stripe says 4 tries now: an annual venue is switched off on the resent try-3 event', k1.v.status === 'suspended' && k1.v.suspended_reason === 'nonpayment', [k1.v.status, k1.v.suspended_reason]);
  check('and its email says paused, never running as normal', failMails().length === 1 && /Your games are paused until/.test(words(failMails()[0].html)), failMails().map(function (m) { return words(m.html).slice(0, 200); }));

  section('9. Review r1 S2: an EXTRAS invoice (the $2 a head night)');
  function extrasEvent(id, invId) { return { id: id, type: 'invoice.payment_failed', data: { object: { id: invId, object: 'invoice', customer: 'cus_l', customer_email: 'late@pub.example',
    amount_due: 600, attempt_count: 1, status: 'open', billing_reason: 'manual', currency: 'aud', hosted_invoice_url: 'https://invoice.stripe.com/i/x', lines: { data: [{ amount: 600, quantity: 3, description: 'Late Pub - Extra Player' }] } } } }; }
  function itemPosts() { return STRIPE_HDRS.filter(function (c) { return c.method === 'POST' && /\/v1\/invoiceitems$/.test(c.url); }).length; }
  var x1 = setup(13);
  SUBS.sub_l = { id: 'sub_l', status: 'active' };
  INV_OBJ.in_x1 = { id: 'in_x1', status: 'paid', amount_paid: 600 };
  STRIPE_HDRS = []; sent.length = 0;
  var tx1 = null; try { await vpaHandleStripeEvent(ENV, extrasEvent('evt_x1', 'in_x1')); } catch (e) { tx1 = String(e && e.message || e); }
  check('a late failure of an extras invoice that is PAID now: no "did not go through" email and nothing moved onto the next bill', tx1 === null && failMails().length === 0 && itemPosts() === 0, [tx1, failMails().length, itemPosts()]);
  var x2 = setup(14);
  SUBS.sub_l = { id: 'sub_l', status: 'active' };
  INV_OBJ.in_x2 = { id: 'in_x2', status: 'open', amount_due: 600 };
  GET_FAIL.in_x2 = true; STRIPE_HDRS = []; sent.length = 0;
  var tx2 = null; try { await vpaHandleStripeEvent(ENV, extrasEvent('evt_x2', 'in_x2')); } catch (e) { tx2 = String(e && e.message || e); }
  check('the extras invoice cannot be read: the event throws (Stripe sends it again), no email, nothing moved (no double bill)', tx2 !== null && failMails().length === 0 && itemPosts() === 0, [tx2, failMails().length, itemPosts()]);
  var x3 = setup(15);
  SUBS.sub_l = { id: 'sub_l', status: 'active' };
  INV_OBJ.in_x3 = { id: 'in_x3', status: 'open', amount_due: 600 };
  STRIPE_HDRS = []; sent.length = 0;
  await vpaHandleStripeEvent(ENV, extrasEvent('evt_x3', 'in_x3'));
  check('an extras invoice still OPEN: moved onto the next bill and told, as before', itemPosts() === 1 && failMails().length === 1, [itemPosts(), failMails().length]);

  if (bad) throw new Error('late failed event: ' + bad + ' of ' + ran + ' failed');
  print(''); print('ALL ' + ran + ' CHECKS PASSED');
  DONE = true;
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); });
drainMicrotasks();
/* Review r1 N4: an async suite whose promise rejects still exits 0 under jsc. Thrown HERE, at the top level, after every
   microtask has run, so any failed check (or a run that never finished) exits non-zero. */
if (!DONE || bad) throw new Error('late failed event: ' + bad + ' of ' + ran + ' failed' + (DONE ? '' : ' (the run did not finish)'));
