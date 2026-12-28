/* ONE RECEIPT PER INVOICE (audit 28 Dec 2026, A12-1; builds/audit-28dec/A12-emails-texts-r1.md).
   vpaFireInvoiceEmail runs part way through invoice.paid. A later step (vpaReactivateOnPayment) throws on purpose when the
   Stripe subscription read or a database write fails; the ledger frees the event, Stripe sends it again, and the venue got a
   second "Your venueplay receipt: $75.00 paid" with the same number. Now:
     - an earlier invoice_receipt_email row with outcome 'sent' for THIS invoice: nothing more is sent, nothing written;
     - a different invoice for the same customer: its own receipt, as before;
     - an earlier row that says 'not sent' (Resend refused it): the redelivery sends it;
     - the earlier rows cannot be read: the receipt still goes (fail open: nothing retries a held-back receipt), keyed,
       and its sent row says earlier_check 'unreadable';
     - the Resend post carries Idempotency-Key 'receipt:<invoice id>' (the second lock, for a sent row that failed to write).
   The harness is the 20 Dec late-failed-event one (test-late-failed-event-20dec.js), which runs the REAL billing Worker
   (tools/rig-billing-worker.js) through vpaHandleStripeEvent. Nothing leaves this process.
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-receipt-once-a12.js */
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


/* Around the harness: every Resend post's headers, a Resend that refuses (RESEND_FAIL times, nothing delivered), and the
   receipt's own audit read failing (RCPT_READ_FAIL: only the vp_admin_audit GET that asks for invoice_receipt_email rows). */
var RESEND_HDRS = [], RESEND_FAIL = 0, RCPT_READ_FAIL = false;
var aFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url), method = String((opts && opts.method) || 'GET').toUpperCase();
  if (u.indexOf('api.resend.com') !== -1) {
    RESEND_HDRS.push((opts && opts.headers) || {});
    if (RESEND_FAIL > 0) { RESEND_FAIL--; return RS(500, { message: 'Resend is having a moment' }); }
  }
  if (RCPT_READ_FAIL && method === 'GET' && /\/rest\/v1\/vp_admin_audit\?/.test(u) && u.indexOf('invoice_receipt_email') !== -1) return RS(503, 'blip');
  return aFetch(url, opts);
};
function paidEvent(evId, invId, number) {
  return { id: evId, type: 'invoice.paid', data: { object: { id: invId, object: 'invoice', customer: 'cus_l', customer_email: 'late@pub.example',
    amount_paid: 7500, status: 'paid', billing_reason: 'subscription_cycle', subscription: 'sub_l', number: number, lines: { data: [] } } } };
}
function receipts() { return sent.filter(function (x) { return /receipt/i.test(x.subject || ''); }); }
function rcptRows(inv) { return tbl('vp_admin_audit').filter(function (r) { return r.action === 'invoice_receipt_email' && (!inv || (r.detail && r.detail.invoice === inv)); }); }
async function deliver(ev) { try { await vpaHandleStripeEvent(ENV, ev); return null; } catch (e) { return String(e && e.message || e); } }

(async function () {
  section('1. invoice.paid for a venue paused for non-payment; the Stripe subscription read fails once, Stripe sends it again');
  var a = setup(1);
  a.v.status = 'suspended'; a.v.suspended_reason = 'nonpayment';
  SUBS.sub_l = { id: 'sub_l', status: 'active' };
  RESEND_HDRS = [];
  var ev = paidEvent('evt_paid_x', 'in_x1', 'VP-0001');
  GET_FAIL.sub_l = true;
  var t1 = await deliver(ev);
  check('the first delivery throws (so Stripe sends it again)', !!t1, t1);
  check('the receipt went on the first delivery', receipts().length === 1, receipts().length);
  GET_FAIL.sub_l = false;
  var t2 = await deliver(ev);
  check('the second delivery is handled', t2 === null, t2);
  check('ONE receipt in all for one invoice (A12-1)', receipts().length === 1, receipts().map(function (x) { return x.subject; }));
  check('the venue is switched back on by the second delivery', DB.vp_venues[0].status === 'active', DB.vp_venues[0].status);
  check('one receipt row, and it says sent (Billing health: no "Receipt NOT sent" line)', rcptRows('in_x1').length === 1 && rcptRows('in_x1')[0].detail.outcome === 'sent', rcptRows('in_x1').map(function (r) { return r.detail.outcome; }));
  check("the Resend post carries Idempotency-Key 'receipt:in_x1'", RESEND_HDRS.length === 1 && RESEND_HDRS[0]['Idempotency-Key'] === 'receipt:in_x1', RESEND_HDRS);
  /* and a third delivery, straight into the receipt sender: still one */
  await vpaFireInvoiceEmail(ENV, ev.data.object);
  check('a third try at the same invoice sends nothing', receipts().length === 1, receipts().length);

  section('2. two different invoices for the same customer: two receipts');
  setup(2); SUBS.sub_l = { id: 'sub_l', status: 'active' }; RESEND_HDRS = [];
  await deliver(paidEvent('evt_a', 'in_a1', 'VP-0010'));
  await deliver(paidEvent('evt_b', 'in_b2', 'VP-0011'));
  check('two invoices, two receipts', receipts().length === 2, receipts().length);
  check('each with its own key', RESEND_HDRS.map(function (h) { return h['Idempotency-Key']; }).join(',') === 'receipt:in_a1,receipt:in_b2', RESEND_HDRS);
  check('each invoice has its own sent row', rcptRows('in_a1').length === 1 && rcptRows('in_b2').length === 1, rcptRows().length);

  section('3. Resend refuses the first send: the redelivery sends it');
  setup(3); SUBS.sub_l = { id: 'sub_l', status: 'active' }; RESEND_HDRS = [];
  var inv3 = paidEvent('evt_c', 'in_c3', 'VP-0020').data.object;
  RESEND_FAIL = 1;
  await vpaFireInvoiceEmail(ENV, inv3);
  check('nothing delivered on the refused try', receipts().length === 0, receipts().length);
  check("the refused try is written down as not sent", rcptRows('in_c3').length === 1 && /^not sent: Resend refused/.test(rcptRows('in_c3')[0].detail.outcome), rcptRows('in_c3').map(function (r) { return r.detail.outcome; }));
  await vpaFireInvoiceEmail(ENV, inv3);
  check('the retry sends the receipt (a "not sent" row does not block it)', receipts().length === 1, receipts().length);
  check('and the next try after that sends nothing', (await vpaFireInvoiceEmail(ENV, inv3), receipts().length === 1), receipts().length);

  section('4. the earlier receipt rows cannot be read: the receipt still goes (fail open), keyed, and the row says so');
  setup(4); SUBS.sub_l = { id: 'sub_l', status: 'active' }; RESEND_HDRS = [];
  var inv4 = paidEvent('evt_d', 'in_d4', 'VP-0030').data.object;
  RCPT_READ_FAIL = true;
  await vpaFireInvoiceEmail(ENV, inv4);
  RCPT_READ_FAIL = false;
  check('the receipt goes when the check could not be made (nothing would ever retry it)', receipts().length === 1, receipts().length);
  check("with Idempotency-Key 'receipt:in_d4' (Resend stops a repeat inside 24 h)", RESEND_HDRS.length === 1 && RESEND_HDRS[0]['Idempotency-Key'] === 'receipt:in_d4', RESEND_HDRS);
  var r4 = rcptRows('in_d4');
  check("the sent row says earlier_check 'unreadable'", r4.length === 1 && r4[0].detail.outcome === 'sent' && r4[0].detail.earlier_check === 'unreadable', r4.map(function (r) { return r.detail; }));
  await vpaFireInvoiceEmail(ENV, inv4);
  check('once the read works again a second try sends nothing', receipts().length === 1, receipts().length);
  setup(6);
  await vpaFireInvoiceEmail(ENV, paidEvent('evt_f', 'in_f6', 'VP-0050').data.object);
  check("an ordinary sent row says earlier_check 'checked'", rcptRows('in_f6').length === 1 && rcptRows('in_f6')[0].detail.earlier_check === 'checked', rcptRows('in_f6').map(function (r) { return r.detail; }));

  section('5. a sent row for another customer with the same invoice id does not block (target is the customer)');
  setup(5);
  tbl('vp_admin_audit').push({ id: newId(), action: 'invoice_receipt_email', target: 'customer:cus_other', detail: { invoice: 'in_e5', outcome: 'sent' }, created_at: daysAgo(0) });
  await vpaFireInvoiceEmail(ENV, paidEvent('evt_e', 'in_e5', 'VP-0040').data.object);
  check('the receipt goes', receipts().length === 1, receipts().length);

  print(''); print(bad ? 'FAIL ' + bad + ' of ' + ran + ' checks' : 'ALL ' + ran + ' CHECKS PASSED');
  DONE = true;
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); });
drainMicrotasks();
/* exits non-zero on any failed check or a run that never finished (as test-late-failed-event-20dec.js) */
if (!DONE || bad) throw new Error('receipt once: ' + bad + ' of ' + ran + ' failed' + (DONE ? '' : ' (the run did not finish)'));
