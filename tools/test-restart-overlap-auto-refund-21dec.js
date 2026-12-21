/* THE OVERLAP OF A DELIBERATE RESTART IS REFUNDED AUTOMATICALLY (Dean, 21 Dec 2026, INBOX 1294 (a): "yes, automatic").
   A venue that cancelled (its account plan live and set to end at its period end) and then paid a restart page is a DELIBERATE
   restart: vpbRestartFromCheckout moves it to the new plan, and the days left on the old plan's paid period are paid twice. That
   overlap (vpbOverlapCents) used to reach HQ as "Action needed: decide whether to refund those days in Stripe" (review R2-S2).
   Now the Worker refunds EXACTLY that figure itself (vpbRefundOverlap), on the old plan's own paid bill, once ever per bill (an
   audit row and an atomic vp_stripe_events claim, the refund keyed to the bill), at most $500 and once per venue per 24 hours,
   and HQ gets an FYI. Anything doubtful (no payment, Stripe refuses, the claim cannot be made, something already refunded) leaves
   the HQ note exactly as it was. An ACCIDENTAL duplicate (the kept plan NOT set to end) keeps its own full refund and never gets
   an overlap refund.
   RUNS the real billing Worker (tools/rig-billing-worker.js) through vpaHandleStripeEvent, Stripe stubbed. Nothing leaves this process.
   Run from the repo root:  jsc tools/test-restart-overlap-auto-refund-21dec.js */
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
    payment_status: 'paid', currency: 'aud',   /* review r1 S1: the new payment arrived (the 20 Dec suite's sessions carry neither) */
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

/* ---- Stripe for the old plan's payment: a PaymentIntent with its charge, a bare charge, and refunds that behave like Stripe's
   (the same Idempotency-Key with the same body hands back the same refund; with another body it is an idempotency error). ---- */
var REFUNDED_READ_DOWN = false, RESEND_HDRS = [];
var PIS = {}, CHARGES = {}, OV_REFUNDS = [], OV_CALLS = [], OV_REFUND_ERR = null, OV_REFUND_THROW = false, OV_REFUND_STATUS = 'succeeded', EVENTS_DOWN = false;
var ovFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url), method = String((opts && opts.method) || 'GET').toUpperCase();
  if (EVENTS_DOWN && /\/rest\/v1\/vp_stripe_events/.test(u)) return RS(503, 'down');
  if (REFUNDED_READ_DOWN && method === 'GET' && /\/rest\/v1\/vp_admin_audit\?/.test(u) && /venue_restart_overlap_refunded/.test(u)) return RS(503, 'down');
  if (u.indexOf('api.resend.com') !== -1) { try { RESEND_HDRS.push({ subject: JSON.parse(opts.body).subject, key: ((opts && opts.headers) || {})['Idempotency-Key'] || null }); } catch (_) {} }
  if (u.indexOf('api.stripe.com') !== -1) {
    var pm = /\/v1\/payment_intents\/([A-Za-z0-9_]+)(\?|$)/.exec(u);
    if (pm && method === 'GET') { if (!PIS[pm[1]]) return RS(404, { error: { code: 'resource_missing' } }); var x = JSON.parse(JSON.stringify(PIS[pm[1]]));
      if (/expand(\[\]|%5B%5D)=latest_charge/.test(u) && typeof x.latest_charge === 'string' && CHARGES[x.latest_charge]) x.latest_charge = JSON.parse(JSON.stringify(CHARGES[x.latest_charge])); return RS(200, x); }
    var cm = /\/v1\/charges\/([A-Za-z0-9_]+)(\?|$)/.exec(u);
    if (cm && method === 'GET') return CHARGES[cm[1]] ? RS(200, CHARGES[cm[1]]) : RS(404, { error: { code: 'resource_missing' } });
    if (/\/v1\/refunds$/.test(u) && method === 'POST') {
      var key = ((opts && opts.headers) || {})['Idempotency-Key'] || '', body = String(opts.body || '');
      if (/^vp-overlap-refund-/.test(key)) {
        var b = parseQ(body.replace(/\+/g, '%20'));
        OV_CALLS.push({ key: key, body: b });
        if (OV_REFUND_THROW) return Promise.reject(new Error('network lost'));
        if (OV_REFUND_ERR) return RS(400, { error: OV_REFUND_ERR });
        var had = OV_REFUNDS.filter(function (r) { return r.key === key; })[0];
        if (had) return had.body === body ? RS(200, had.obj) : RS(400, { error: { type: 'idempotency_error', message: 'Keys for idempotent requests can only be used with the same parameters' } });
        var obj = { id: 're_ov' + (OV_REFUNDS.length + 1), object: 'refund', status: OV_REFUND_STATUS, amount: Number(b.amount), currency: 'aud', payment_intent: b.payment_intent || null, charge: b.charge || null };
        OV_REFUNDS.push({ key: key, body: body, obj: obj });
        return RS(200, obj);
      }
    }
  }
  return ovFetch(url, opts);
};
var DAY = 86400;
function subLine(amount, ps, pe, o) { return Object.assign({ object: 'line_item', amount: amount, currency: 'aud', period: { start: ps, end: pe }, discount_amounts: [],
  parent: { type: 'subscription_item_details', subscription_item_details: { subscription: 'sub_a', proration: false } } }, o || {}); }
/* A deliberate restart: the venue cancelled (sub_a set to end, 10 of 30 days used, $75.00 paid on in_a by pi_a / ch_a), then paid
   a restart page (sub_b, $75.00 on in_b by pi_b). invOver / piOver / chOver change the old plan's bill, payment and charge. */
function deliberate(n, o) {
  o = o || {};
  var x = setup(n), nS = Math.floor(Date.now() / 1000), ps = nS - 10 * DAY, pe = nS + 20 * DAY;
  PIS = {}; CHARGES = {}; OV_REFUNDS = []; OV_CALLS = []; OV_REFUND_ERR = null; OV_REFUND_THROW = false; OV_REFUND_STATUS = 'succeeded'; EVENTS_DOWN = false;
  var amt = o.amount || 7500;
  SUBS.sub_a = Object.assign({ id: 'sub_a', status: 'active', cancel_at_period_end: true, latest_invoice: 'in_a', items: { data: [{ current_period_start: ps, current_period_end: pe }] } }, o.subOver || {});
  INV_OBJ.in_a = Object.assign({ id: 'in_a', status: 'paid', subscription: 'sub_a', customer: 'cus_b', billing_reason: 'subscription_cycle', currency: 'aud', amount_paid: amt,
    payment_intent: 'pi_a', lines: { has_more: false, data: [subLine(amt, ps, pe)] } }, o.invOver || {});
  PIS.pi_a = Object.assign({ id: 'pi_a', status: 'succeeded', currency: 'aud', amount_received: amt, customer: 'cus_b', latest_charge: 'ch_a' }, o.piOver || {});
  CHARGES.ch_a = Object.assign({ id: 'ch_a', status: 'succeeded', paid: true, currency: 'aud', amount: amt, amount_captured: amt, amount_refunded: 0, refunded: false, disputed: false, customer: 'cus_b' }, o.chOver || {});
  x.v.cancel_at_period_end = true;
  return x;
}
function hqNote() { return sent.filter(function (m) { return /came back before its old plan ended/.test(m.subject || ''); }); }
function noteText() { var m = hqNote()[0]; return m ? m.subject + ' | ' + words(m.html) : '(no HQ note)'; }
function auditOf(action) { return DB.vp_admin_audit.filter(function (r) { return r.action === action; }); }
var HAVE = typeof vpbRefundOverlap === 'function';
async function direct(cents, li, venueId) {
  if (!HAVE) return { ok: 'no vpbRefundOverlap' };
  var fv = DB.vp_venues.filter(function (x) { return x.id === venueId; })[0];
  return await vpbRefundOverlap(ENV, { venueId: venueId, foundingId: fv && fv.founding_id, keptId: 'sub_a', subId: 'sub_b', session: 'cs_x', li: li, cents: cents,
    newSession: { id: 'cs_x', payment_status: 'paid', currency: 'aud', amount_total: 7500 } });
}

(async function () {
  section('1. A deliberate restart: the overlap ($50.00 of $75.00, 20 of 30 days) is refunded automatically, once');
  var a = deliberate(1);
  await vpaHandleStripeEvent(ENV, restartEvent('evt_ov1', 'cs_ov1', 'sub_b', 'in_b', 7500, a.f, a.v));
  check('ONE refund, of exactly 5000 cents, on the old plan\'s own payment pi_a', OV_CALLS.length === 1 && OV_CALLS[0].body.amount === '5000' && OV_CALLS[0].body.payment_intent === 'pi_a' && !OV_CALLS[0].body.charge, OV_CALLS);
  check('keyed to the old plan\'s bill (vp-overlap-refund-in_a)', OV_CALLS.length === 1 && OV_CALLS[0].key === 'vp-overlap-refund-in_a', OV_CALLS.map(function (c) { return c.key; }));
  check('the new payment (pi_b) is never refunded and nothing is cancelled', REFUND_CALLS.length === 0 && deletes('sub_b') === 0 && deletes('sub_a') === 0, [REFUND_CALLS, deletes('sub_b'), deletes('sub_a')]);
  check('the venue is on the new plan and stays on', a.f.stripe_subscription_id === 'sub_b' && a.v.status === 'active' && a.v.cancel_at_period_end === false, [a.f.stripe_subscription_id, a.v.status, a.v.cancel_at_period_end]);
  var n1 = noteText();
  check('HQ gets an FYI (not Action needed) saying $50.00 was refunded automatically, naming the refund', /FYI/.test(n1) && !/Action needed/.test(n1) && /Refunded \$50\.00 automatically for the overlap/.test(n1) && /re_ov1/.test(n1) && /Nothing more to do/.test(n1) && !/Nothing was refunded/.test(n1), n1);
  check('the HQ note keeps the overlap figure and the old plan\'s end', /about \$50\.00/.test(n1) && /ends at the end of its paid period/.test(n1), n1);
  var led = auditOf('venue_restart_overlap_refunded');
  check('the ledger row names the bill, the refund, the cents and the venue', led.length === 1 && led[0].target === 'venue:' + a.v.id && led[0].detail.invoice === 'in_a' && led[0].detail.refund_id === 're_ov1' && led[0].detail.cents === 5000, led.map(function (r) { return [r.target, r.detail]; }));
  check('the claim for the bill is taken and marked done', tbl('vp_stripe_events').some(function (r) { return r.event_id === 'vp-overlap-refund:in_a' && r.completed_at; }), tbl('vp_stripe_events'));
  check('the venue gets no new email (the flow never emailed the venue about the overlap)', sent.filter(function (m) { return (m.to || []).indexOf('back@pub.example') !== -1; }).length === 0, sent.map(function (m) { return [m.to, m.subject]; }));

  section('2. The same event again, and a later restart page on the same old bill: never a second refund');
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, restartEvent('evt_ov1', 'cs_ov1', 'sub_b', 'in_b', 7500, a.f, a.v));
  await vpaHandleStripeEvent(ENV, restartEvent('evt_ov1b', 'cs_ov1', 'sub_b', 'in_b', 7500, a.f, a.v));
  check('a resent event makes no refund call and sends HQ nothing new', OV_CALLS.length === 1 && hqNote().length === 0, [OV_CALLS.length, sent.map(function (m) { return m.subject; })]);
  /* Past Stripe's 24 h key window, and a fresh deliberate restart on the SAME old bill (the account put back on sub_a by hand). */
  a.f.stripe_subscription_id = 'sub_a'; a.v.cancel_at_period_end = true; SUBS.sub_c = { id: 'sub_c', status: 'active' };
  tbl('vp_stripe_events').forEach(function (r) { if (r.event_id === 'vp-overlap-refund:in_a') r.event_id = 'gone'; });   // even with the claim row lost, the ledger row holds
  DB.vp_admin_audit.forEach(function (r) { if (r.action === 'venue_restart_overlap_refunded') r.created_at = new Date(Date.now() - 3 * 86400000).toISOString(); });
  await vpaHandleStripeEvent(ENV, restartEvent('evt_ov1c', 'cs_ov1c', 'sub_c', 'in_c', 7500, a.f, a.v));
  check('the ledger stops it: still one refund for bill in_a', OV_CALLS.length === 1 && OV_REFUNDS.length === 1, OV_CALLS);
  var n2 = noteText();
  check('and HQ is told as before (Action needed, nothing refunded) with the reason', /Action needed/.test(n2) && /Nothing was refunded/.test(n2) && /already refunded automatically once/.test(n2), n2);

  section('3. Stripe refuses the refund (already refunded, too old): the HQ note is exactly as it was, and the try is written down');
  var c = deliberate(3);
  OV_REFUND_ERR = { type: 'invalid_request_error', code: 'charge_already_refunded', message: 'Charge ch_a has already been refunded.' };
  await vpaHandleStripeEvent(ENV, restartEvent('evt_ov3', 'cs_ov3', 'sub_b', 'in_b', 7500, c.f, c.v));
  var n3 = noteText();
  check('HQ: Action needed, about $50.00, "Nothing was refunded: decide whether to refund those days in Stripe"', /Action needed/.test(n3) && /about \$50\.00/.test(n3) && /Nothing was refunded: decide whether to refund those days in Stripe/.test(n3), n3);
  check('the note says why (Stripe\'s words)', /already been refunded/.test(n3), n3);
  check('no success row; a failed row is written', auditOf('venue_restart_overlap_refunded').length === 0 && auditOf('venue_restart_overlap_refund_failed').length === 1, DB.vp_admin_audit.map(function (r) { return r.action; }));
  check('the venue is still moved to the new plan (the refund never blocks the restart)', c.f.stripe_subscription_id === 'sub_b' && c.v.cancel_at_period_end === false, [c.f.stripe_subscription_id, c.v.cancel_at_period_end]);
  var c3b = deliberate(31); OV_REFUND_ERR = { type: 'invalid_request_error', code: 'charge_expired_for_refund', message: 'Charge is too old to refund.' };
  await vpaHandleStripeEvent(ENV, restartEvent('evt_ov3b', 'cs_ov3b', 'sub_b', 'in_b', 7500, c3b.f, c3b.v));
  check('a charge too old to refund: HQ refunds by hand as before', /Action needed/.test(noteText()) && /Nothing was refunded/.test(noteText()) && /too old/.test(noteText()), noteText());
  var c3c = deliberate(32); OV_REFUND_THROW = true;
  await vpaHandleStripeEvent(ENV, restartEvent('evt_ov3c', 'cs_ov3c', 'sub_b', 'in_b', 7500, c3c.f, c3c.v));
  var n3c = noteText();
  check('the answer is lost: HQ is told to check Stripe first (it may already be refunded), never that it was refunded', /Action needed/.test(n3c) && /may already have been made/.test(n3c) && !/Refunded \$/.test(n3c), n3c);
  check('review r1 M1: a lost answer NEVER says "Nothing was refunded" and says a refund of about $50.00 may already have been made, check bill in_a first, do NOT refund by hand until checked',
    !/Nothing was refunded/.test(n3c) && !/automatic refund was not made/.test(n3c) && /A refund of about \$50\.00 may already have been made/.test(n3c) && /check bill in_a in Stripe first/.test(n3c) && /do NOT refund by hand until you have checked/.test(n3c), n3c);
  check('and a lost answer is never retried as a new refund by the Worker (the claim stays)', tbl('vp_stripe_events').some(function (r) { return r.event_id === 'vp-overlap-refund:in_a'; }) && auditOf('venue_restart_overlap_refund_failed').some(function (r) { return r.detail.unknown === true; }), DB.vp_admin_audit.map(function (r) { return [r.action, r.detail && r.detail.unknown]; }));
  var c3d = deliberate(33); OV_REFUND_STATUS = 'failed';
  await vpaHandleStripeEvent(ENV, restartEvent('evt_ov3d', 'cs_ov3d', 'sub_b', 'in_b', 7500, c3d.f, c3d.v));
  check('a refund Stripe answers as failed is not told as done', /Action needed/.test(noteText()) && !/Refunded \$/.test(noteText()), noteText());
  check('review r1 M1: an unconfirmed refund (Stripe said failed) is also "may already have been made", never "Nothing was refunded"', !/Nothing was refunded/.test(noteText()) && /may already have been made/.test(noteText()), noteText());

  section('4. Never more than was paid, never a bad amount, never without the Stripe objects');
  var d = deliberate(4);
  var li4 = JSON.parse(JSON.stringify(INV_OBJ.in_a));
  var r4 = await direct(7600, li4, d.v.id);
  check('more than the bill took (7600 of 7500): no refund', HAVE && r4.ok === false && OV_CALLS.length === 0, [r4, OV_CALLS.length]);
  var r4b = await direct(5000, Object.assign({}, li4, { amount_paid: 4000 }), d.v.id);
  check('an overlap bigger than the bill\'s amount paid: no refund', HAVE && r4b.ok === false && OV_CALLS.length === 0, r4b);
  CHARGES.ch_a.amount_captured = 3000;
  var r4c = await direct(5000, li4, d.v.id);
  check('a charge that took less than the overlap: no refund', HAVE && r4c.ok === false && OV_CALLS.length === 0, r4c);
  CHARGES.ch_a.amount_captured = 7500;
  var badAmounts = [0, -500, NaN, 50.5, '5000', Infinity, null, undefined], anyBad = false;
  for (var bi = 0; bi < badAmounts.length; bi++) { var rb = await direct(badAmounts[bi], li4, d.v.id); if (!HAVE || rb.ok !== false) anyBad = true; }
  check('zero, negative, NaN, a fraction, a string, Infinity, null: never refunded, no Stripe call', !anyBad && OV_CALLS.length === 0, OV_CALLS);
  var r4d = await direct(5000, null, d.v.id), r4e = await direct(5000, { error: { code: 'resource_missing' } }, d.v.id);
  check('no bill, or a bill Stripe could not find: no refund', HAVE && r4d.ok === false && r4e.ok === false && OV_CALLS.length === 0, [r4d, r4e]);
  var r4f = await direct(5000, Object.assign({}, li4, { payment_intent: null }), d.v.id);
  check('no payment on the bill (none listed anywhere): no refund', HAVE && r4f.ok === false && /no payment/.test(r4f.why) && OV_CALLS.length === 0, r4f);
  delete PIS.pi_a;
  var r4g = await direct(5000, li4, d.v.id);
  check('a payment Stripe cannot find: no refund', HAVE && r4g.ok === false && OV_CALLS.length === 0, r4g);
  var r4h = await direct(50001, li4, d.v.id);
  check('over the $500.00 automatic limit: no refund', HAVE && r4h.ok === false && /automatic limit/.test(r4h.why) && OV_CALLS.length === 0, r4h);
  /* the whole flow with a large annual plan: $900, 355 of 365 days left = about $875.34, over the limit */
  var big = deliberate(41, { amount: 90000, subOver: { items: { data: [{ current_period_start: Math.floor(Date.now() / 1000) - 10 * DAY, current_period_end: Math.floor(Date.now() / 1000) + 355 * DAY }] } },
    invOver: { lines: { has_more: false, data: [subLine(90000, Math.floor(Date.now() / 1000) - 10 * DAY, Math.floor(Date.now() / 1000) + 355 * DAY)] } } });
  await vpaHandleStripeEvent(ENV, restartEvent('evt_ov41', 'cs_ov41', 'sub_b', 'in_b', 7500, big.f, big.v));
  check('a big annual overlap stays with HQ (Action needed, refund by hand, says the limit)', OV_CALLS.length === 0 && /Action needed/.test(noteText()) && /Nothing was refunded/.test(noteText()) && /automatic limit/.test(noteText()), [OV_CALLS.length, noteText()]);

  section('5. The payment as Stripe holds it now: anything refunded, disputed, not AUD, or another customer\'s is left to HQ');
  var cases = [['part refunded already', { chOver: { amount_refunded: 1000 } }], ['refunded', { chOver: { refunded: true, amount_refunded: 7500 } }],
    ['disputed', { chOver: { disputed: true } }], ['charge in USD', { chOver: { currency: 'usd' } }], ['payment in USD', { piOver: { currency: 'usd' } }],
    ['payment not succeeded', { piOver: { status: 'processing' } }], ['charge not paid', { chOver: { paid: false, status: 'pending' } }],
    ['another customer\'s payment', { chOver: { customer: 'cus_other' } }], ['a credit note on the bill', { invOver: { post_payment_credit_notes_amount: 1000 } }]];
  for (var ci = 0; ci < cases.length; ci++) {
    var e = deliberate(50 + ci, cases[ci][1]);
    await vpaHandleStripeEvent(ENV, restartEvent('evt_ov5' + ci, 'cs_ov5' + ci, 'sub_b', 'in_b', 7500, e.f, e.v));
    check(cases[ci][0] + ': no refund, HQ note as before', OV_CALLS.length === 0 && /Action needed/.test(noteText()) && /Nothing was refunded/.test(noteText()), [OV_CALLS.length, noteText()]);
  }

  section('6. An ACCIDENTAL duplicate (the kept plan NOT set to end) keeps its own full refund and never gets an overlap refund');
  var f6 = deliberate(6, { subOver: { cancel_at_period_end: false } });
  f6.v.cancel_at_period_end = false;
  await vpaHandleStripeEvent(ENV, restartEvent('evt_ov6', 'cs_ov6', 'sub_b', 'in_b', 7500, f6.f, f6.v));
  check('the duplicate is cancelled and its own payment refunded in full, as before', deletes('sub_b') === 1 && REFUND_CALLS.length === 1 && REFUND_CALLS[0].body.payment_intent === 'pi_b' && !REFUND_CALLS[0].body.amount, REFUND_CALLS);
  check('no overlap refund on the kept plan\'s payment', OV_CALLS.length === 0 && !auditOf('venue_restart_overlap_refunded').length, OV_CALLS);
  check('the account keeps sub_a', f6.f.stripe_subscription_id === 'sub_a', f6.f.stripe_subscription_id);

  section('7. Two restart pages paid at the same moment on the same old plan: ONE overlap refund');
  var g = deliberate(7); SUBS.sub_c = { id: 'sub_c', status: 'active' };
  await Promise.all([vpaHandleStripeEvent(ENV, restartEvent('evt_ov7a', 'cs_ov7a', 'sub_b', 'in_b', 7500, g.f, g.v)),
                     vpaHandleStripeEvent(ENV, restartEvent('evt_ov7b', 'cs_ov7b', 'sub_c', 'in_c', 7500, g.f, g.v))]);
  check('exactly one refund call for the old bill', OV_CALLS.length === 1 && OV_REFUNDS.length === 1, OV_CALLS);
  check('one ledger row', auditOf('venue_restart_overlap_refunded').length === 1, auditOf('venue_restart_overlap_refunded').length);
  var notes7 = hqNote().map(function (m) { return words(m.html); });
  check('HQ is told one was refunded and the other was not (with the reason)', notes7.filter(function (t) { return /Refunded \$50\.00 automatically/.test(t); }).length === 1
    && notes7.filter(function (t) { return /Nothing was refunded/.test(t) && /another run is refunding this bill/.test(t); }).length === 1, notes7);

  section('8. Guards on the ledger itself');
  var h = deliberate(8); EVENTS_DOWN = true;
  await vpaHandleStripeEvent(ENV, restartEvent('evt_ov8', 'cs_ov8', 'sub_b', 'in_b', 7500, h.f, h.v));
  check('the claim cannot be made (table down): no refund (fails CLOSED), HQ note as before', OV_CALLS.length === 0 && /Action needed/.test(noteText()) && /Nothing was refunded/.test(noteText()), [OV_CALLS.length, noteText()]);
  var k = deliberate(81);
  DB.vp_admin_audit.push({ id: newId(), action: 'venue_restart_overlap_refunded', target: 'venue:' + k.v.id, created_at: new Date(Date.now() - 2 * 3600000).toISOString(), detail: { invoice: 'in_old', refund_id: 're_old', cents: 1000 } });
  await vpaHandleStripeEvent(ENV, restartEvent('evt_ov81', 'cs_ov81', 'sub_b', 'in_b', 7500, k.f, k.v));
  check('the venue already had an automatic overlap refund 2 hours ago: no refund (per venue per day)', OV_CALLS.length === 0 && /last 24 hours/.test(noteText()), [OV_CALLS.length, noteText()]);
  var k2 = deliberate(82);
  DB.vp_admin_audit.push({ id: newId(), action: 'venue_restart_overlap_refunded', target: 'venue:' + k2.v.id, created_at: new Date(Date.now() - 30 * 3600000).toISOString(), detail: { invoice: 'in_old', refund_id: 're_old', cents: 1000 } });
  await vpaHandleStripeEvent(ENV, restartEvent('evt_ov82', 'cs_ov82', 'sub_b', 'in_b', 7500, k2.f, k2.v));
  check('one 30 hours ago does not stop today\'s', OV_CALLS.length === 1, OV_CALLS.length);

  section('9. Other shapes: a free month, a pending refund, a charge-only bill, the current (Basil) payments list');
  var t9 = deliberate(9, { subOver: { status: 'trialing' } });
  await vpaHandleStripeEvent(ENV, restartEvent('evt_ov9', 'cs_ov9', 'sub_b', 'in_b', 7500, t9.f, t9.v));
  check('a free month: nothing paid twice, nothing refunded', OV_CALLS.length === 0 && /nothing was paid twice/.test(noteText()), noteText());
  var p9 = deliberate(91); OV_REFUND_STATUS = 'pending';
  await vpaHandleStripeEvent(ENV, restartEvent('evt_ov91', 'cs_ov91', 'sub_b', 'in_b', 7500, p9.f, p9.v));
  check('a pending refund is told as refunded, pending at Stripe (FYI)', OV_CALLS.length === 1 && /FYI/.test(noteText()) && /pending at Stripe/.test(noteText()), noteText());
  var q9 = deliberate(92, { invOver: { payment_intent: null, charge: 'ch_a' } });
  await vpaHandleStripeEvent(ENV, restartEvent('evt_ov92', 'cs_ov92', 'sub_b', 'in_b', 7500, q9.f, q9.v));
  check('a bill with only a charge: refunded on the charge, 5000 cents', OV_CALLS.length === 1 && OV_CALLS[0].body.charge === 'ch_a' && !OV_CALLS[0].body.payment_intent && OV_CALLS[0].body.amount === '5000', OV_CALLS);
  var w9 = deliberate(93, { invOver: { payment_intent: null } });
  INV_PAYS.in_a = [{ status: 'paid', payment: { type: 'payment_intent', payment_intent: 'pi_a' } }];
  await vpaHandleStripeEvent(ENV, restartEvent('evt_ov93', 'cs_ov93', 'sub_b', 'in_b', 7500, w9.f, w9.v));
  check('the current shape (payments only when asked): found and refunded on pi_a', OV_CALLS.length === 1 && OV_CALLS[0].body.payment_intent === 'pi_a', OV_CALLS);
  var x9 = deliberate(94, { invOver: { payment_intent: null } });
  INV_PAYS.in_a = [{ status: 'paid', payment: { type: 'payment_intent', payment_intent: 'pi_a' } }, { status: 'paid', payment: { type: 'payment_intent', payment_intent: 'pi_z' } }];
  PIS.pi_z = Object.assign({}, PIS.pi_a, { id: 'pi_z' });   // both readable: the guess itself is what must not happen
  await vpaHandleStripeEvent(ENV, restartEvent('evt_ov94', 'cs_ov94', 'sub_b', 'in_b', 7500, x9.f, x9.v));
  check('two paid payments on the bill: not guessed, no refund', OV_CALLS.length === 0 && /Nothing was refunded/.test(noteText()), noteText());
  check('every HQ note in this suite keeps the house words (no long dash)', houseOk(noteText()), noteText());

  section('10. Review r1 S1: the NEW restart payment must have arrived before the old plan is refunded');
  async function newPay(n, patch, label, reason) {
    var z = deliberate(n); var ev = restartEvent('evt_s1' + n, 'cs_s1' + n, 'sub_b', 'in_b', 7500, z.f, z.v); Object.assign(ev.data.object, patch);
    await vpaHandleStripeEvent(ENV, ev);
    check(label + ': no overlap refund, HQ note as before with the reason', OV_CALLS.length === 0 && /Action needed/.test(noteText()) && /Nothing was refunded/.test(noteText()) && reason.test(noteText()), [OV_CALLS.length, noteText()]);
  }
  await newPay(101, { payment_status: 'unpaid' }, 'a restart page completed UNPAID (a direct debit still clearing)', /new restart payment has not arrived/);
  await newPay(102, { payment_status: 'no_payment_required' }, 'a restart page that took no payment', /new restart payment has not arrived/);
  await newPay(103, { payment_status: undefined }, 'a restart page with no payment status', /new restart payment has not arrived/);
  await newPay(104, { currency: 'usd' }, 'a restart page paid in USD', /not in AUD/);
  await newPay(105, { amount_total: 4999 }, 'a restart page that took less than the overlap ($49.99 against $50.00)', /less than the overlap/);
  await newPay(106, { amount_total: 0 }, 'a restart page that took $0.00', /less than the overlap|has not arrived/);
  var ok107 = deliberate(107); var ev107 = restartEvent('evt_s1107', 'cs_s1107', 'sub_b', 'in_b', 5000, ok107.f, ok107.v);
  await vpaHandleStripeEvent(ENV, ev107);
  check('a restart page that took exactly the overlap ($50.00): refunded', OV_CALLS.length === 1 && OV_CALLS[0].body.amount === '5000', OV_CALLS);

  section('11. Review r1 S2: a multi venue account, or a discount on either bill: HQ decides');
  var m11 = deliberate(111);
  DB.vp_venues.push({ id: U(611), name: 'Sister Pub', founding_id: m11.f.id, status: 'suspended', suspended_reason: 'ended' });
  await vpaHandleStripeEvent(ENV, restartEvent('evt_s211', 'cs_s211', 'sub_b', 'in_b', 7500, m11.f, m11.v));
  check('another venue on the account (even switched off): no refund, the reason given', OV_CALLS.length === 0 && /Nothing was refunded/.test(noteText()) && /more than one venue/.test(noteText()), [OV_CALLS.length, noteText()]);
  var m12 = deliberate(112);
  DB.vp_venues.push({ id: U(612), name: 'Other Pub', founding_id: U(999), status: 'active' });
  await vpaHandleStripeEvent(ENV, restartEvent('evt_s212', 'cs_s212', 'sub_b', 'in_b', 7500, m12.f, m12.v));
  check('a venue on ANOTHER account does not count: refunded', OV_CALLS.length === 1, [OV_CALLS.length, noteText()]);
  var c13 = deliberate(113); var ev13 = restartEvent('evt_s213', 'cs_s213', 'sub_b', 'in_b', 7500, c13.f, c13.v); ev13.data.object.total_details = { amount_discount: 1500 };
  await vpaHandleStripeEvent(ENV, ev13);
  check('a coupon on the new restart page: no refund, the reason given', OV_CALLS.length === 0 && /Nothing was refunded/.test(noteText()) && /discount/.test(noteText()), [OV_CALLS.length, noteText()]);
  var c14 = deliberate(114); var ev14 = restartEvent('evt_s214', 'cs_s214', 'sub_b', 'in_b', 7500, c14.f, c14.v); ev14.data.object.discounts = [{ coupon: 'KEEP20' }];
  await vpaHandleStripeEvent(ENV, ev14);
  check('a discount named on the new page (no amount yet): no refund', OV_CALLS.length === 0 && /discount/.test(noteText()), [OV_CALLS.length, noteText()]);
  var nS15 = Math.floor(Date.now() / 1000);
  var c15 = deliberate(115, { invOver: { amount_paid: 6000, total_discount_amounts: [{ amount: 1500, discount: 'di_1' }],
    lines: { has_more: false, data: [subLine(7500, nS15 - 10 * DAY, nS15 + 20 * DAY, { discount_amounts: [{ amount: 1500, discount: 'di_1' }] })] } } });
  await vpaHandleStripeEvent(ENV, restartEvent('evt_s215', 'cs_s215', 'sub_b', 'in_b', 7500, c15.f, c15.v));
  check('a discount on the old plan\'s bill: the figure is still told (about $40.00), but no refund', OV_CALLS.length === 0 && /about \$40\.00/.test(noteText()) && /Nothing was refunded/.test(noteText()) && /discount/.test(noteText()), [OV_CALLS.length, noteText()]);

  section('12. Review r1 S3: the Worker dies after the refund and before the HQ note: Stripe\'s resend sends the FYI, once');
  var d12 = deliberate(120);
  var realSend = vpaSendEmail, dropped = 0;
  vpaSendEmail = async function (env, to, subject) { if (/came back before its old plan ended/.test(String(subject))) { dropped++; throw new Error('the Worker died here'); } return realSend.apply(this, arguments); };
  var died = null; try { await vpaHandleStripeEvent(ENV, restartEvent('evt_s3', 'cs_s3', 'sub_b', 'in_b', 7500, d12.f, d12.v)); } catch (e) { died = e; }
  vpaSendEmail = realSend;
  check('the refund was made and written down before the note', OV_CALLS.length === 1 && auditOf('venue_restart_overlap_refunded').length === 1 && dropped === 1, [OV_CALLS.length, auditOf('venue_restart_overlap_refunded').length, dropped]);
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, restartEvent('evt_s3', 'cs_s3', 'sub_b', 'in_b', 7500, d12.f, d12.v));
  var n12 = noteText();
  check('the resend tells HQ (FYI) the $50.00 was refunded automatically, naming the refund, with no second refund', OV_CALLS.length === 1 && /FYI/.test(n12) && /Refunded \$50\.00 automatically/.test(n12) && /re_ov1/.test(n12), [OV_CALLS.length, n12]);
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, restartEvent('evt_s3', 'cs_s3', 'sub_b', 'in_b', 7500, d12.f, d12.v));
  check('another resend sends nothing more', hqNote().length === 0 && OV_CALLS.length === 1, sent.map(function (m) { return m.subject; }));
  var d12b = deliberate(121);
  await vpaHandleStripeEvent(ENV, restartEvent('evt_s3b', 'cs_s3b', 'sub_b', 'in_b', 7500, d12b.f, d12b.v));
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, restartEvent('evt_s3b', 'cs_s3b', 'sub_b', 'in_b', 7500, d12b.f, d12b.v));
  check('when the note DID go out, a resend sends HQ nothing again', hqNote().length === 0, sent.map(function (m) { return m.subject; }));

  section('12b. Round 2: the HQ EMAIL fails (the Worker lives): the webhook answers non-2xx so Stripe resends; the resend notes once, never refunds again');
  var e12 = deliberate(122), FAILING = true, tries = 0;
  var realSend2 = vpaSendEmail;
  vpaSendEmail = async function (env, to, subject) { if (/came back before its old plan ended/.test(String(subject))) { tries++; if (FAILING) return false; } return realSend2.apply(this, arguments); };
  var t12 = null; try { await vpaHandleStripeEvent(ENV, restartEvent('evt_e12', 'cs_e12', 'sub_b', 'in_b', 7500, e12.f, e12.v)); } catch (e) { t12 = String(e && e.message || e); }
  check('the email fails: the refund is made once and the webhook THROWS (non-2xx, Stripe resends)', t12 !== null && OV_CALLS.length === 1 && auditOf('venue_restart_overlap_refunded').length === 1, [t12, OV_CALLS.length]);
  check('the venue is still switched to the new plan (nothing undone)', e12.f.stripe_subscription_id === 'sub_b' && e12.v.status === 'active', [e12.f.stripe_subscription_id, e12.v.status]);
  var rowsBefore = DB.vp_admin_audit.length, eventsBefore = tbl('vp_stripe_events').length, thrown = 0;
  for (var rr = 0; rr < 5; rr++) { try { await vpaHandleStripeEvent(ENV, restartEvent('evt_e12', 'cs_e12', 'sub_b', 'in_b', 7500, e12.f, e12.v)); } catch (e) { thrown++; } }
  check('the email keeps failing: every resend throws again, and NO second refund', thrown === 5 && OV_CALLS.length === 1 && OV_REFUNDS.length === 1 && auditOf('venue_restart_overlap_refunded').length === 1, [thrown, OV_CALLS.length]);
  check('each failing resend only reads and retries the email: no rows written, no Stripe refund call', DB.vp_admin_audit.length === rowsBefore && tbl('vp_stripe_events').length === eventsBefore && tries === 6, [DB.vp_admin_audit.length - rowsBefore, tbl('vp_stripe_events').length - eventsBefore, tries]);
  FAILING = false; sent.length = 0;
  var t12b = null; try { await vpaHandleStripeEvent(ENV, restartEvent('evt_e12', 'cs_e12', 'sub_b', 'in_b', 7500, e12.f, e12.v)); } catch (e) { t12b = String(e && e.message || e); }
  check('the email works again: the resend answers 2xx and HQ gets the FYI once, naming the refund', t12b === null && hqNote().length === 1 && /FYI/.test(noteText()) && /Refunded \$50\.00 automatically/.test(noteText()) && OV_CALLS.length === 1, [t12b, hqNote().length, noteText()]);
  sent.length = 0;
  var t12c = null; try { await vpaHandleStripeEvent(ENV, restartEvent('evt_e12', 'cs_e12', 'sub_b', 'in_b', 7500, e12.f, e12.v)); } catch (e) { t12c = String(e && e.message || e); }
  check('and once more: nothing sent, nothing thrown, still one refund', t12c === null && hqNote().length === 0 && OV_CALLS.length === 1, [t12c, hqNote().length]);
  vpaSendEmail = realSend2;
  var e13 = deliberate(123), t13 = null;
  vpaSendEmail = async function (env, to, subject) { if (/came back before its old plan ended/.test(String(subject))) return false; return realSend2.apply(this, arguments); };
  OV_REFUND_ERR = { type: 'invalid_request_error', code: 'charge_already_refunded', message: 'Charge ch_a has already been refunded.' };
  try { await vpaHandleStripeEvent(ENV, restartEvent('evt_e13', 'cs_e13', 'sub_b', 'in_b', 7500, e13.f, e13.v)); } catch (e) { t13 = String(e && e.message || e); }
  vpaSendEmail = realSend2;
  check('no refund made and the note fails: no throw (nothing owed to HQ beyond what the old flow did)', t13 === null && OV_REFUNDS.length === 0, [t13, OV_REFUNDS.length]);

  section('12c. Round 3: the resend cannot read the refunded rows: it THROWS (never a silent 200); the late note carries a Resend key');
  var f12 = deliberate(124), realSend3 = vpaSendEmail;
  vpaSendEmail = async function (env, to, subject) { if (/came back before its old plan ended/.test(String(subject))) return false; return realSend3.apply(this, arguments); };
  try { await vpaHandleStripeEvent(ENV, restartEvent('evt_f12', 'cs_f12', 'sub_b', 'in_b', 7500, f12.f, f12.v)); } catch (e) { }
  vpaSendEmail = realSend3;
  REFUNDED_READ_DOWN = true; sent.length = 0;
  var tf = null; try { await vpaHandleStripeEvent(ENV, restartEvent('evt_f12', 'cs_f12', 'sub_b', 'in_b', 7500, f12.f, f12.v)); } catch (e) { tf = String(e && e.message || e); }
  REFUNDED_READ_DOWN = false;
  check('R3-S1: the read of the refunded rows fails: the resend throws (Stripe resends again), nothing sent, no second refund', tf !== null && hqNote().length === 0 && OV_CALLS.length === 1, [tf, hqNote().length, OV_CALLS.length]);
  sent.length = 0; RESEND_HDRS = [];
  await vpaHandleStripeEvent(ENV, restartEvent('evt_f12', 'cs_f12', 'sub_b', 'in_b', 7500, f12.f, f12.v));
  var late = RESEND_HDRS.filter(function (h) { return /came back before its old plan ended/.test(h.subject || ''); });
  check('the next resend sends the late FYI once', hqNote().length === 1 && /Refunded \$50\.00 automatically/.test(noteText()) && OV_CALLS.length === 1, [hqNote().length, noteText()]);
  check('R3 note: the late HQ note is sent with a Resend Idempotency-Key from the bill (vp-overlap-late-note:in_a)', late.length === 1 && late[0].key === 'vp-overlap-late-note:in_a', late);

  section('13. The old bill in the CURRENT Stripe shape: the plan under parent, no top-level subscription or payment, payments listed separately');
  var b13 = deliberate(130, { invOver: { subscription: undefined, payment_intent: undefined, parent: { type: 'subscription_details', subscription_details: { subscription: 'sub_a' } } } });
  delete INV_OBJ.in_a.subscription; delete INV_OBJ.in_a.payment_intent;
  INV_PAYS.in_a = [{ status: 'paid', payment: { type: 'payment_intent', payment_intent: 'pi_a' } }];
  await vpaHandleStripeEvent(ENV, restartEvent('evt_b13', 'cs_b13', 'sub_b', 'in_b', 7500, b13.f, b13.v));
  check('the overlap is worked out and refunded on pi_a ($50.00, FYI)', OV_CALLS.length === 1 && OV_CALLS[0].body.payment_intent === 'pi_a' && OV_CALLS[0].body.amount === '5000' && /FYI/.test(noteText()), [OV_CALLS, noteText()]);
  var b14 = deliberate(131, { invOver: { subscription: undefined, payment_intent: undefined, parent: { type: 'subscription_details', subscription_details: { subscription: 'sub_a' } } } });
  delete INV_OBJ.in_a.subscription; delete INV_OBJ.in_a.payment_intent; INV_EXPAND = false;
  INV_PAYS.in_a = [{ status: 'paid', payment: { type: 'payment_intent', payment_intent: 'pi_a' } }];
  await vpaHandleStripeEvent(ENV, restartEvent('evt_b14', 'cs_b14', 'sub_b', 'in_b', 7500, b14.f, b14.v));
  check('and through /invoice_payments when ?expand[]=payments gives nothing', OV_CALLS.length === 1 && OV_CALLS[0].body.payment_intent === 'pi_a', OV_CALLS);


  if (bad) throw new Error('restart overlap: ' + bad + ' of ' + ran + ' failed');
  print(''); print('ALL ' + ran + ' CHECKS PASSED');
  DONE = true;
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); });
drainMicrotasks();
if (!DONE || bad) throw new Error('restart overlap: ' + bad + ' of ' + ran + ' failed' + (DONE ? '' : ' (the run did not finish)'));
