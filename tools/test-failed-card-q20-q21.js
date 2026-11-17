/* A FAILED CARD, AFTER IT HAS GONE QUIET (Dean, 16 Nov 2026, open questions 20 and 21 in ~/venue-enrich/DEAN-OPEN-QUESTIONS.md).

   q20  A venue whose card failed has left (Stripe ended the subscription: 'ended', 8e71b36f) and the self-serve restart is
        on. While Stripe still holds an unpaid invoice on the customer (open, or marked uncollectible), there is no
        come-back button: the page says how much and "call us" (07 5228 3667), HQ is told once, nothing is written in
        Stripe. Paid, or voided in Stripe: the restart is offered as usual. A failed read of Stripe refuses.
   q21  If Stripe leaves the subscription 'unpaid' (or past due) instead of cancelling it, the venue stays 'nonpayment'
        (so paying still switches it straight back on) and, after 30 days off, gets its 90-day clock (closed_at), which
        the nightly retention sweep (venueplay-game.js) now takes for 'nonpayment' too. The day it went off comes from
        the record, never a guess; a date the sweep did not write is cleared, never used.

   RUNS the real billing Worker (tools/rig-billing-worker.js) through its own router, webhook handler and hourly
   scheduled(), with a fake Stripe, and the real sweepRetention out of venueplay-game.js. The fake Stripe and the
   router are the same as tools/test-failed-card-left.js.

   Run from the repo root:  jsc tools/test-failed-card-q20-q21.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + JSON.stringify(saw).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }
function Response(body, init) { this._b = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; }
function URL(u) { var m = /^https?:\/\/[^\/]+([^?#]*)(\?[^#]*)?/.exec(u) || []; this.pathname = m[1] || '/'; this.search = m[2] || '';
  this.searchParams = { get: function () { return null; }, has: function () { return false; } }; }
load('tools/rig-billing-worker.js');
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
vpbFireVenueOnboarding = function () { return Promise.resolve(false); };

/* ---------------- the fake Stripe ---------------- */
var S;   // the Stripe world, reset per case
function stripeReset(o) {
  o = o || {};
  S = { sub: o.sub === undefined ? { id: 'sub_1', status: 'active', customer: 'cus_1', price: o.price || 'price_S_M', quantity: o.quantity || 20,
                                     periodEnd: o.periodEnd || (Math.floor(Date.now() / 1000) + 20 * 86400), periodStart: o.periodStart || null, anchor: o.anchor || null } : o.sub,
        refuseQuantity: !!o.refuseQuantity, items: {}, n: 0, balance: 0, idem: {}, posts: [] };
}
function sres(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status,
  json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(JSON.stringify(body)); } }); }
function sform(body) { var o = {}; String(body || '').split('&').forEach(function (kv) { if (!kv) return; var i = kv.indexOf('=');
  o[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' ')); }); return o; }
function stripeAnswer(url, method, body) {
  var f = sform(body);
  if (/\/subscriptions\/[^/?]+/.test(url) && method === 'GET') {
    if (!S.sub) return [404, { error: { message: 'No such subscription' } }];
    return [200, { id: S.sub.id, status: S.sub.status, customer: S.sub.customer, current_period_end: S.sub.periodEnd,
      current_period_start: S.sub.periodStart, billing_cycle_anchor: S.sub.anchor,
      items: { data: [{ id: 'si_1', price: { id: S.sub.price }, quantity: S.sub.quantity }] } }];
  }
  /* The invoice list a restart reads for an old unpaid bill (open question 20, 17 Nov 2026): S.invoices, by status. */
  if (/\/invoices\?/.test(url) && method === 'GET') {
    var want = (/[?&]status=([a-z_]+)/.exec(url) || [])[1];
    return [200, { object: 'list', has_more: false, data: (S.invoices || []).filter(function (i) { return i.status === want && url.indexOf('customer=' + i.customer + '&') !== -1; }) }];
  }
  if (/\/subscription_items\/si_1$/.test(url) && method === 'POST') {
    if (S.refuseQuantity || !S.sub || S.sub.status === 'canceled') return [400, { error: { message: 'You cannot update a subscription item on a canceled subscription.' } }];
    S.sub.quantity = +f.quantity; return [200, { id: 'si_1', quantity: +f.quantity }];
  }
  if (/\/invoiceitems$/.test(url) && method === 'POST') {
    var id = 'ii_' + (++S.n), cents = f.amount ? +f.amount : (+f.quantity * +f.unit_amount_decimal);
    S.items[id] = { id: id, cents: cents, deleted: false, description: f.description || '' };
    return [200, { id: id, object: 'invoiceitem' }];
  }
  if (/\/invoiceitems\/[^/]+$/.test(url) && method === 'DELETE') {
    var did = url.split('/').pop();
    if (S.items[did] && !S.items[did].deleted) { S.items[did].deleted = true; return [200, { id: did, deleted: true }]; }
    return [404, { error: { message: 'No such invoiceitem' } }];
  }
  /* A restart that goes ahead (open question 20, 17 Nov: a bill 90 days old or newer does not block): the saved card,
     and a new subscription that Stripe answers active. */
  if (/\/customers\/cus_1\?/.test(url) && method === 'GET') return [200, { id: 'cus_1', invoice_settings: { default_payment_method: S.card === false ? null : { id: 'pm_1', card: { brand: 'visa', last4: '4242' } } } }];
  if (/\/v1\/subscriptions$/.test(url) && method === 'POST') { S.newSubs = (S.newSubs || 0) + 1; return [200, { id: 'sub_new_' + S.newSubs, status: 'active', customer: 'cus_1' }]; }
  if (/\/v1\/checkout\/sessions$/.test(url) && method === 'POST') return [200, { id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' }];
  if (/balance_transactions$/.test(url) && method === 'POST') { S.balance += +f.amount; return [200, { id: 'cbtxn_' + (++S.n), amount: +f.amount }]; }
  return [200, { id: 'x_' + (++S.n) }];
}
var _rigFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  url = String(url); opts = opts || {};
  if (url.indexOf('api.stripe.com') === -1) return _rigFetch(url, opts);
  var method = opts.method || 'GET', h = opts.headers || {}, key = null;
  for (var k in h) if (k.toLowerCase() === 'idempotency-key') key = h[k];
  S.posts.push({ url: url, method: method, body: String(opts.body || ''), key: key });
  if (key && S.idem[key]) {
    if (S.idem[key].body !== String(opts.body || '')) return sres(400, { error: { type: 'idempotency_error', message: 'Keys for idempotent requests can only be used with the same parameters' } });
    return sres(S.idem[key].status, S.idem[key].res);
  }
  var a = stripeAnswer(url, method, opts.body);
  if (key) S.idem[key] = { body: String(opts.body || ''), status: a[0], res: a[1] };
  return sres(a[0], a[1]);
};
function liveItemCents() { var n = 0; for (var k in S.items) if (!S.items[k].deleted) n += S.items[k].cents; return n; }
function quantityPosts() { return S.posts.filter(function (p) { return /subscription_items/.test(p.url) && p.method === 'POST'; }); }

/* ---------------- the database and the router ---------------- */
var OWNER = '11111111-1111-4111-8111-111111111111';
var V1 = '22222222-2222-4222-8222-222222222221';
function worldReset(acct, venues) {
  for (var t in DB) delete DB[t];
  DB.vp_platform_admins = [];
  DB.venueplay_founding = [Object.assign({ id: 'f1', contact_email: 'o@test.local', plan: 'monthly', status: 'card_on_file',
    stripe_subscription_id: 'sub_1', stripe_customer_id: 'cus_1', is_group: true }, acct || {})];
  DB.vp_venues = (venues || [{ id: V1, name: 'Home Pub', postcode: '4000' }]).map(function (v) {
    return Object.assign({ founding_id: 'f1', group_id: null, status: 'active', suspended_reason: null, max_players: 20, pending_players: null,
      cancel_at_period_end: false, slug: String(v.name || 'v').toLowerCase().replace(/\W+/g, '-'), created_at: '2026-09-01T00:00:00Z' }, v);
  });
  DB.vp_venue_staff = [{ id: 's1', auth_user_id: OWNER, venue_id: V1, role: 'owner', permissions: null, display_name: 'Olive Owner' }];
  DB.vp_admin_audit = [];
  DB.auth = [{ id: OWNER, phone: '61400999888' }];
}
function call(path, who, body, env) {
  var out = null, txt = JSON.stringify(body || {});
  var req = { method: 'POST', url: 'https://api.test' + path,
              headers: { get: function (k) { return String(k).toLowerCase() === 'authorization' ? 'Bearer ' + who : null; } },
              text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
  Promise.resolve().then(function () { return _d.fetch(req, env || ENV); }).then(function (r) {
    var b = null; try { b = JSON.parse(r._b); } catch (e) { b = r._b; } out = { status: r.status, body: b || {} };
  }, function (e) { out = { status: 500, body: { error: 'THREW ' + String(e) } }; });
  for (var i = 0; i < 2000 && !out; i++) drainMicrotasks();
  return out || { status: 504, body: {} };
}
function venueNamed(n) { return DB.vp_venues.filter(function (v) { return v.name === n; })[0]; }

var V2 = '22222222-2222-4222-8222-222222222222', V3 = '22222222-2222-4222-8222-222222222223', V4 = '22222222-2222-4222-8222-222222222224';
function webhook(evt) {
  var out = null;
  vpaHandleStripeEvent(ENV, evt).then(function () { out = { ok: true }; }, function (e) { out = { threw: String(e && e.message || e) }; });
  for (var i = 0; i < 2000 && !out; i++) drainMicrotasks();
  return out || { threw: 'never finished' };
}
var EV = 0;
function deleted() { return { id: 'evt_del_' + (++EV), type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', customer: 'cus_1', status: 'canceled' } } }; }
function paid() { return { id: 'evt_paid_' + (++EV), type: 'invoice.paid', data: { object: { id: 'in_' + EV, customer: 'cus_1', billing_reason: 'subscription_cycle', subscription: 'sub_1', amount_paid: 5000 } } }; }
function auditRows(a) { return (DB.vp_admin_audit || []).filter(function (r) { return r.action === a; }); }
function near(iso, ms) { var t = Date.parse(iso || ''); return isFinite(t) && Math.abs(t - ms) < 60000; }


var DAYMS = 86400000;
/* The help desk ticket's reply token needs random bytes; jsc has no crypto. A fixed sequence, never Math.random. */
var __rnd = 7;
if (typeof crypto === 'undefined') crypto = {};
crypto.getRandomValues = function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; };
var RON = Object.assign({}, ENV, { VPB_SELF_RESTART: '1' });
function tickets(v) { return (DB.vp_help_tickets || []).filter(function (t) { return t.venue_id === v; }); }
function stripeWrites() { return S.posts.filter(function (p) { return p.method !== 'GET'; }); }
function leftAfterFailedCard(invoices) {
  worldReset({}, [{ id: V1, name: 'Home Pub', postcode: '4000', status: 'suspended', suspended_reason: 'nonpayment', closed_at: null }]);
  stripeReset({ sub: { id: 'sub_1', status: 'canceled', customer: 'cus_1', price: 'price_S_M', quantity: 20, periodEnd: 1790000000 } });
  S.invoices = invoices || [];
  webhook(deleted());
  S.posts.length = 0; sent.length = 0;
}
/* An unpaid invoice, by default 100 days past its due date (so more than 90 days old, which blocks). o: { dueDays, createdDays, extras }. */
function inv(id, status, cents, cus, o) { o = o || {}; var n = Math.floor(Date.now() / 1000);
  var x = { id: id, status: status, customer: cus || 'cus_1', amount_due: cents, amount_remaining: cents, billing_reason: o.extras ? 'manual' : 'subscription_cycle',
    created: n - Math.round((o.createdDays != null ? o.createdDays : (o.dueDays != null ? o.dueDays : 100) + 7) * DAYMS / 1000) };
  if (o.dueDays !== null) x.due_date = n - Math.round((o.dueDays != null ? o.dueDays : 100) * DAYMS / 1000);
  if (o.extras) x.metadata = { vp_extras: '1' };
  if (o.noDates) { delete x.due_date; delete x.created; }
  return x; }

section('q20 a) a failed card that has left, a $50.00 bill unpaid for MORE THAN 90 days, the restart switched on');
leftAfterFailedCard([inv('in_old', 'open', 5000)]);
check('the venue has left (ended, its clock on), the same as 8e71b36f', venueNamed('Home Pub').suspended_reason === 'ended' && !!venueNamed('Home Pub').closed_at, venueNamed('Home Pub'));
var q = call('/account/restart-quote', OWNER, { venue_id: V1 }, RON);
check('the quote: no button (can_restart false) and it says why (unpaid_bill)', q.status === 200 && q.body.available === true && q.body.can_restart === false && q.body.unpaid_bill === true, q.body);
check('the words: the amount, the venue, "call us" on 07 5228 3667 and support@, and that paying it brings the button back',
  q.body.error === 'There is an unpaid bill of $50.00 from before Home Pub left. Call us on 07 5228 3667 or email support@venueplay.com.au and we will sort it out with you. Once it is paid, you can come back from here.', q.body.error);
check('nothing internal reaches the page (no invoice ids, no venue row)', !('owed' in q.body) && !('venue' in q.body) && !/in_old/.test(JSON.stringify(q.body)), q.body);
var r = call('/account/restart', OWNER, { venue_id: V1 }, RON);
check('the tap is refused the same way (409), nothing written in Stripe, the venue still off', r.status === 409 && r.body.unpaid_bill === true && stripeWrites().length === 0 && venueNamed('Home Pub').status === 'suspended', [r, stripeWrites()]);
call('/account/restart-quote', OWNER, { venue_id: V1 }, RON);
var tk = tickets(V1);
check('HQ is told who it is ONCE (one help desk ticket, however many looks), with the amount and the invoice',
  tk.length === 1 && /Unpaid bill, wants to come back: Home Pub/.test(tk[0].subject || tk[0].title) && /\$50\.00 has been unpaid for more than 90 days/.test(tk[0].message) && /in_old/.test(tk[0].message) && tk[0].category === 'accounts', tk);
check('and emailed to support@ and Dean, once each', sent.filter(function (m) { return /Home Pub/.test(m.subject || ''); }).map(function (m) { return [].concat(m.to).join(','); }).sort().join(' ') === 'dean@venueplay.com.au support@venueplay.com.au', sent.map(function (m) { return [m.to, m.subject]; }));

section('q20 b) which bills count');
leftAfterFailedCard([inv('in_bad', 'uncollectible', 3000)]);
q = call('/account/restart-quote', OWNER, { venue_id: V1 }, RON);
check('a bill marked uncollectible in Stripe still counts (it can still be paid): $30.00, call us', q.body.can_restart === false && q.body.unpaid_bill === true && /\$30\.00/.test(q.body.error), q.body);
leftAfterFailedCard([inv('in_a', 'open', 5000), inv('in_b', 'uncollectible', 2550)]);
q = call('/account/restart-quote', OWNER, { venue_id: V1 }, RON);
check('two bills: the total, $75.50', /\$75\.50/.test(q.body.error || ''), q.body);
var settled = inv('in_part', 'open', 0); settled.amount_due = 5000;   // $50 billed, nothing left to pay (a credit covered it)
leftAfterFailedCard([settled]);
q = call('/account/restart-quote', OWNER, { venue_id: V1 }, RON);
check('an open invoice with nothing LEFT to pay ($50 billed, $0 remaining) is not a debt: the restart is offered', q.body.can_restart === true && !q.body.unpaid_bill, q.body);
leftAfterFailedCard([inv('in_other', 'open', 5000, 'cus_someone_else')]);
q = call('/account/restart-quote', OWNER, { venue_id: V1 }, RON);
check('another customer\'s bill is not this venue\'s', q.body.can_restart === true, q.body);
var asked = S.posts.filter(function (p) { return /\/invoices\?/.test(p.url); }).map(function (p) { return p.url; });
check('Stripe is asked for THIS customer\'s open and uncollectible invoices, by status', asked.some(function (u) { return /customer=cus_1&status=open/.test(u); }) && asked.some(function (u) { return /customer=cus_1&status=uncollectible/.test(u); }), asked);

section('q20 c) once it is paid (or voided in Stripe), the come-back button is back');
leftAfterFailedCard([inv('in_old', 'open', 5000)]);
check('before: call us', call('/account/restart-quote', OWNER, { venue_id: V1 }, RON).body.unpaid_bill === true);
S.invoices[0].status = 'paid'; S.invoices[0].amount_remaining = 0;
q = call('/account/restart-quote', OWNER, { venue_id: V1 }, RON);
check('paid: the restart is offered as for any ended subscription', q.body.can_restart === true && !q.body.unpaid_bill && q.body.kind === 'new_sub', q.body);
S.invoices = [inv('in_void', 'void', 5000)];
check('voided by HQ: offered too', call('/account/restart-quote', OWNER, { venue_id: V1 }, RON).body.can_restart === true);

section('q20 d) Stripe cannot be read: refused, never assumed paid');
leftAfterFailedCard([inv('in_old', 'open', 5000)]);
var realAnswer = stripeAnswer;
stripeAnswer = function (url, method, body) { if (/\/invoices\?/.test(url)) return [500, { error: { message: 'api down' } }]; return realAnswer(url, method, body); };
q = call('/account/restart-quote', OWNER, { venue_id: V1 }, RON);
r = call('/account/restart', OWNER, { venue_id: V1 }, RON);
stripeAnswer = realAnswer;
check('the quote and the tap both refuse ("try again in a minute"), nothing written in Stripe, still off',
  q.body.can_restart === false && r.status === 503 && /try again in a minute/.test(r.body.error) && stripeWrites().length === 0 && venueNamed('Home Pub').status === 'suspended', [q.body, r]);

section('q20 e) the switch off (as live today): unchanged, the page keeps its own "call us"');
leftAfterFailedCard([inv('in_old', 'open', 5000)]);
q = call('/account/restart-quote', OWNER, { venue_id: V1 });
check('available: false, Stripe not asked', q.body.available === false && S.posts.length === 0, [q.body, S.posts.length]);

section('q20 g) only a bill MORE THAN 90 days old blocks (Dean, 17 Nov: "if it\'s over 90 days call us"); newer ones never do');
function quoteOf(list) { leftAfterFailedCard(list); return call('/account/restart-quote', OWNER, { venue_id: V1 }, RON).body; }
var q89 = quoteOf([inv('in_89', 'open', 5000, null, { dueDays: 89 })]);
check('89 days past due: the restart is offered, and the page is told nothing about the bill',
  q89.can_restart === true && !q89.unpaid_bill && !/unpaid|bill|owe|\$50/i.test(JSON.stringify(q89)), q89);
var q91 = quoteOf([inv('in_91', 'open', 5000, null, { dueDays: 91 })]);
check('91 days past due: no button, call us with the amount', q91.can_restart === false && q91.unpaid_bill === true && /unpaid bill of \$50\.00/.test(q91.error) && /07 5228 3667/.test(q91.error), q91);
check('an EXTRAS invoice 89 days old: offered, the same as the subscription bill', quoteOf([inv('in_x89', 'open', 1000, null, { dueDays: 89, extras: true })]).can_restart === true);
check('an EXTRAS invoice 91 days old: call us, the same as the subscription bill', quoteOf([inv('in_x91', 'open', 1000, null, { dueDays: 91, extras: true })]).unpaid_bill === true);
check('the age runs from the DUE date when there is one (made 100 days ago, due 89 days ago: offered)', quoteOf([inv('in_due', 'open', 5000, null, { createdDays: 100, dueDays: 89 })]).can_restart === true);
check('no due date: from the day it was made (made 89 days ago: offered)', quoteOf([inv('in_c89', 'open', 5000, null, { dueDays: null, createdDays: 89 })]).can_restart === true);
check('no due date, made 91 days ago: call us', quoteOf([inv('in_c91', 'open', 5000, null, { dueDays: null, createdDays: 91 })]).unpaid_bill === true);
check('an invoice with no date at all is never assumed recent: call us', quoteOf([inv('in_nd', 'open', 5000, null, { noDates: true })]).unpaid_bill === true);
var qmix = quoteOf([inv('in_new', 'open', 1000, null, { dueDays: 10 }), inv('in_old2', 'uncollectible', 4000, null, { dueDays: 120 })]);
check('a new bill and an old one: call us, saying the old amount ($40.00), the one that has to be paid to come back', qmix.unpaid_bill === true && /\$40\.00/.test(qmix.error), qmix);

section('q20 h) coming back with a bill 90 days old or newer: it goes ahead, the bill stays open, one quiet note');
leftAfterFailedCard([inv('in_recent', 'open', 5000, null, { dueDays: 30 })]);
var rr = call('/account/restart', OWNER, { venue_id: V1 }, RON);
check('the tap restarts it on the saved card: a new subscription, the venue back on', rr.status === 200 && rr.body.restarted === true && S.newSubs === 1 && venueNamed('Home Pub').status === 'active', [rr, S.newSubs, venueNamed('Home Pub')]);
check('the old invoice is left exactly where it is in Stripe (nothing paid, voided or written off)', S.invoices[0].status === 'open' && !stripeWrites().some(function (w) { return /invoices/.test(w.url); }), stripeWrites().map(function (w) { return w.url; }));
check('the answer says nothing about the bill', !/unpaid|bill|owe/i.test(JSON.stringify(rr.body)), rr.body);
var dn = auditRows('venue_restart_with_unpaid_bill');
check('ONE note on the venue\'s audit trail: the amount and the invoice', dn.length === 1 && dn[0].target === 'venue:' + V1 && dn[0].detail.owed === '$50.00' && dn[0].detail.invoices.indexOf('in_recent') !== -1 && dn[0].detail.stage === 'restarted', dn);
check('and nothing else: no help desk ticket, no email to anyone', tickets(V1).length === 0 && sent.length === 0, [tickets(V1), sent.map(function (m) { return m.subject; })]);
leftAfterFailedCard([inv('in_recent', 'open', 5000, null, { dueDays: 30 })]); S.card = false;
rr = call('/account/restart', OWNER, { venue_id: V1 }, RON);
check('no card on file: Stripe\'s card page as usual, with the same one quiet note and no email', rr.body.mode === 'card' && /^https:\/\/checkout\.stripe\.com/.test(rr.body.card_url || '')
  && auditRows('venue_restart_with_unpaid_bill').length === 1 && auditRows('venue_restart_with_unpaid_bill')[0].detail.stage === 'card page opened' && sent.length === 0 && tickets(V1).length === 0, [rr.body, auditRows('venue_restart_with_unpaid_bill')]);
leftAfterFailedCard([]);
call('/account/restart', OWNER, { venue_id: V1 }, RON);
check('control: nothing owed, no note', auditRows('venue_restart_with_unpaid_bill').length === 0 && venueNamed('Home Pub').status === 'active');

section('q20 i) only ONE alert ever, for the blocked case');
leftAfterFailedCard([inv('in_old', 'open', 5000)]);
for (var ai = 0; ai < 4; ai++) { call('/account/restart-quote', OWNER, { venue_id: V1 }, RON); call('/account/restart', OWNER, { venue_id: V1 }, RON); }
check('four looks and four taps: one ticket, one email each to support@ and Dean', tickets(V1).length === 1 && sent.length === 2, [tickets(V1).length, sent.map(function (m) { return [].concat(m.to).join(','); })]);
check('the alert says how much is more than 90 days old', /\$50\.00 has been unpaid for more than 90 days/.test(tickets(V1)[0].message), tickets(V1)[0].message);

section('q20 f) the page: Your account says it, from the quote');
var HTML = readFile('venueplay/app/billing.html');
function liftFn(src, name) { var i = src.indexOf('function ' + name + '('); if (i < 0) throw new Error('cannot find ' + name);
  var d = 0, k = src.indexOf('{', i); do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length); return src.slice(i, k); }
var restartView = (0, eval)('(' + liftFn(HTML, 'restartView') + ')');
leftAfterFailedCard([inv('in_old', 'open', 5000)]);
var pv = restartView(call('/account/restart-quote', OWNER, { venue_id: V1 }, RON).body);
check('no button, the heading "There is an unpaid bill on this account", the Worker\'s words with the amount and the phone',
  pv && !pv.label && pv.unpaid === true && pv.title === 'There is an unpaid bill on this account' && /\$50\.00/.test(pv.note) && /07 5228 3667/.test(pv.note), pv);
var lr = liftFn(HTML, 'leftRestart');
check('the leaving card puts that heading and text in place of "start again below", and the note is not shown as an error',
  /if \(v\.unpaid\)\{[^}]*h\.textContent = v\.title[^}]*p\.textContent = v\.text/.test(lr) && /!v\.held && !v\.unpaid\)/.test(lr), lr.slice(0, 200));
check('no em dash, and never "VenuePlay", in anything the venue reads', [pv.title, pv.text, pv.note].every(function (x) { return !/[—–]/.test(x) && !/VenuePlay/.test(x); }));

section('q21 a) Stripe left the subscription "unpaid": the clock starts after 30 days off, not before');
var NOW = Date.now();
function unpaidWorld(subStatus, offDaysAgo, extra) {
  worldReset({}, [Object.assign({ id: V1, name: 'Home Pub', postcode: '4000', status: 'suspended', suspended_reason: 'nonpayment', closed_at: null }, extra || {})]);
  stripeReset({ sub: subStatus === null ? null : { id: 'sub_1', status: subStatus, customer: 'cus_1', price: 'price_S_M', quantity: 20, periodEnd: 1790000000 } });
  if (offDaysAgo != null) DB.vp_admin_audit.push({ id: 'a_off', action: 'venue_suspended_nonpayment', target: 'account:f1', detail: { venues: 1 }, created_at: new Date(NOW - offDaysAgo * DAYMS).toISOString() });
}
function sweepAt(ms) { var out = null; vpaUnpaidClockSweep(ENV, ms).then(function (x) { out = x; }, function (e) { out = { threw: String(e) }; });
  for (var i = 0; i < 4000 && !out; i++) drainMicrotasks(); return out || { threw: 'never finished' }; }
unpaidWorld('unpaid', 29);
var sw = sweepAt(NOW);
check('day 29: no clock yet (the venue is still only waiting on a card)', !venueNamed('Home Pub').closed_at && sw.waiting === 1 && sw.started === 0, [sw, venueNamed('Home Pub')]);
unpaidWorld('unpaid', 30);
sw = sweepAt(NOW + 3600000);
var hv = venueNamed('Home Pub');
check('day 30: the clock starts at that hour (closed_at), the reason stays nonpayment, the venue stays off',
  hv.closed_at === new Date(NOW + 3600000).toISOString() && hv.suspended_reason === 'nonpayment' && hv.status === 'suspended' && sw.started === 1, [sw, hv]);
var cr = auditRows('venue_unpaid_clock_started');
check('a record says when it went off, what Stripe said, and the day the details go',
  cr.length === 1 && cr[0].target === 'venue:' + V1 && cr[0].detail.subscription_status === 'unpaid' && cr[0].detail.off_since === new Date(NOW - 30 * DAYMS).toISOString()
  && cr[0].detail.kept_until === new Date(NOW + 3600000 + 90 * DAYMS).toISOString(), cr);
check('and HQ has the run in its record', auditRows('unpaid_clock_sweep').length === 1 && auditRows('unpaid_clock_sweep')[0].detail.started === 1, auditRows('unpaid_clock_sweep'));
sw = sweepAt(NOW + 5 * 3600000);
check('the next hours change nothing (one clock, the same date)', venueNamed('Home Pub').closed_at === hv.closed_at && auditRows('venue_unpaid_clock_started').length === 1 && sw.started === 0, sw);

section('q21 b) what the venue sees, and the nightly sweep');
var s = call('/account/summary', OWNER, {});
check('Your account: still "update your card" (past due), now with the date the player details go (kept_until = clock + 90 days)',
  s.body.past_due === true && s.body.standing && s.body.standing.games === false && s.body.standing.kept_until === new Date(Date.parse(hv.closed_at) + 90 * DAYMS).toISOString(), [s.body.past_due, s.body.standing]);
var gsrc = readFile('venueplay-backend/worker/venueplay-game.js')
  .replace(/^export default/m, 'var _dGame =').replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '');
var G = (new Function('console', gsrc + '\n;return { sweep: sweepRetention, stub: function (o) { sbGet = o.get; sbGetAll = o.get; sbCount = o.count; sbPatch = o.patch; } };'))({ log: function () {}, error: function () {}, warn: function () {} });
function sweepPicks(row, nowMs) {
  var asked = null, realNow = Date.now;
  G.stub({ get: function (env, table, q) { if (table === 'vp_venues' && asked === null) asked = q; return Promise.resolve([]); },
           count: function () { return Promise.resolve(0); }, patch: function () { return Promise.resolve({}); } });
  Date.now = function () { return nowMs; };
  var done = false; G.sweep({}).then(function () { done = true; }, function () { done = true; });
  for (var i = 0; i < 200 && !done; i++) drainMicrotasks();
  Date.now = realNow;
  var cut = /closed_at=lt\.([^&]+)/.exec(asked || ''), st2 = /status=eq\.([^&]+)/.exec(asked || ''), rs = /suspended_reason=in\.\(([^)]*)\)/.exec(asked || '');
  if (!cut || !st2 || !rs) return 'query not understood: ' + asked;
  return Date.parse(row.closed_at) < Date.parse(decodeURIComponent(cut[1])) && row.status === st2[1] && rs[1].split(',').indexOf(row.suspended_reason) !== -1 && !row.player_data_purged_at;
}
worldReset({}, [{ id: V1, name: 'Home Pub', postcode: '4000', status: 'suspended', suspended_reason: 'nonpayment' }]);
var cl = Date.parse(hv.closed_at);
check('the retention sweep: not taken on day 89 of the clock', sweepPicks(hv, cl + 89 * DAYMS) === false, sweepPicks(hv, cl + 89 * DAYMS));
check('taken a day after the 90 days (day 121 off), as the privacy policy says', sweepPicks(hv, cl + 91 * DAYMS) === true, sweepPicks(hv, cl + 91 * DAYMS));
check('control: a venue off for non-payment with no clock is never taken', sweepPicks({ status: 'suspended', suspended_reason: 'nonpayment', closed_at: null }, cl + 400 * DAYMS) === false);
check('control: a venue switched off by hand is never taken, whatever its date', sweepPicks({ status: 'suspended', suspended_reason: 'manual', closed_at: hv.closed_at }, cl + 400 * DAYMS) === false);

section('q21 c) paying still brings it straight back, and stops the clock');
S.sub.status = 'active';
webhook(paid());
check('invoice.paid: back on, the clock cleared', venueNamed('Home Pub').status === 'active' && venueNamed('Home Pub').closed_at === null, venueNamed('Home Pub'));
auditRows('venue_reactivated_on_payment').forEach(function (a) { a.created_at = new Date(NOW - 2 * 3600000).toISOString(); });
S.sub.status = 'past_due';
webhook({ id: 'evt_f_' + (++EV), type: 'invoice.payment_failed', data: { object: { id: 'in_f', customer: 'cus_1', billing_reason: 'subscription_cycle', subscription: 'sub_1', attempt_count: 2, amount_due: 5000 } } });
check('a card that fails again later: off for non-payment, with no clock (the 30 days start again)', venueNamed('Home Pub').status === 'suspended' && venueNamed('Home Pub').suspended_reason === 'nonpayment' && venueNamed('Home Pub').closed_at === null, venueNamed('Home Pub'));
auditRows('venue_suspended_nonpayment').filter(function (a) { return a.id !== 'a_off'; }).forEach(function (a) { a.created_at = new Date(NOW - 3600000).toISOString(); });
sw = sweepAt(NOW + 3 * DAYMS);
check('and the sweep dates it from that new switch-off, never the old one: waiting', !venueNamed('Home Pub').closed_at && sw.waiting === 1, [sw, venueNamed('Home Pub')]);

section('q21 d) what Stripe says decides');
unpaidWorld('past_due', 40);
sweepAt(NOW);
check('left past due (retries over): the clock starts too', !!venueNamed('Home Pub').closed_at, venueNamed('Home Pub'));
unpaidWorld('active', 40);
sw = sweepAt(NOW);
check('Stripe says paid but the venue is still off: no clock, and HQ\'s record says so', !venueNamed('Home Pub').closed_at && sw.skipped.length === 1 && /says paid/.test(sw.skipped[0].why), sw);
unpaidWorld(null, 40);
sw = sweepAt(NOW);
check('Stripe cannot be read: no clock this hour', !venueNamed('Home Pub').closed_at && sw.started === 0 && sw.skipped.length === 1, sw);

section('q21 e) never a guess about when it went off');
unpaidWorld('unpaid', null);
sw = sweepAt(NOW);
check('no record of the switch-off: the first hour notes it (venue_unpaid_off_seen), no clock', !venueNamed('Home Pub').closed_at && sw.seen === 1 && auditRows('venue_unpaid_off_seen').length === 1, sw);
sweepAt(NOW + 3600000);
check('noted once, not every hour', auditRows('venue_unpaid_off_seen').length === 1);
auditRows('venue_unpaid_off_seen')[0].created_at = new Date(NOW - 31 * DAYMS).toISOString();   // a month has gone by since it was noted
sweepAt(NOW);
check('30 days after it was noted: the clock starts', !!venueNamed('Home Pub').closed_at && auditRows('venue_unpaid_clock_started').length === 1, venueNamed('Home Pub'));
unpaidWorld('unpaid', 60);
DB.vp_admin_audit.push({ id: 'a_on', action: 'venue_reactivated_on_payment', target: 'account:f1', detail: {}, created_at: new Date(NOW - 10 * DAYMS).toISOString() });
sw = sweepAt(NOW);
check('a switch-off record OLDER than its last switch-on is not used: noted now instead, no clock', !venueNamed('Home Pub').closed_at && sw.seen === 1, sw);

section('q21 f) a date the sweep did not write is cleared, never used');
unpaidWorld('unpaid', 5, { closed_at: new Date(NOW - 400 * DAYMS).toISOString() });
sw = sweepAt(NOW);
check('a non-payment venue holding an old closed_at and no clock record: cleared (so the 3am sweep cannot take it), and waiting',
  venueNamed('Home Pub').closed_at === null && sw.cleared === 1 && sw.waiting === 1 && auditRows('venue_unpaid_stale_clock_cleared').length === 1, [sw, venueNamed('Home Pub')]);
worldReset({}, [{ id: V1, name: 'Home Pub', postcode: '4000', status: 'active', suspended_reason: null, closed_at: new Date(NOW - 400 * DAYMS).toISOString() }]);
stripeReset({ sub: { id: 'sub_1', status: 'past_due', customer: 'cus_1', price: 'price_S_M', quantity: 20, periodEnd: 1790000000 } });
webhook({ id: 'evt_f_' + (++EV), type: 'invoice.payment_failed', data: { object: { id: 'in_g', customer: 'cus_1', billing_reason: 'subscription_cycle', subscription: 'sub_1', attempt_count: 2, amount_due: 5000 } } });
check('and a venue switched off for a failed card never carries an old date into it (closed_at cleared as it goes off)', venueNamed('Home Pub').suspended_reason === 'nonpayment' && venueNamed('Home Pub').closed_at === null, venueNamed('Home Pub'));

section('q21 g) only non-payment');
worldReset({}, [{ id: V1, name: 'Home Pub', postcode: '4000', status: 'suspended', suspended_reason: 'manual', closed_at: null }]);
stripeReset({ sub: { id: 'sub_1', status: 'unpaid', customer: 'cus_1', price: 'price_S_M', quantity: 20, periodEnd: 1790000000 } });
DB.vp_admin_audit.push({ id: 'a_off', action: 'venue_suspended_nonpayment', target: 'account:f1', detail: {}, created_at: new Date(NOW - 60 * DAYMS).toISOString() });
sw = sweepAt(NOW);
check('a venue switched off by hand: not looked at', sw.checked === 0 && !venueNamed('Home Pub').closed_at, sw);

section('q21 h) it runs on its own: the hourly scheduled() trigger');
unpaidWorld('unpaid', 31);
var done = false;
Promise.resolve().then(function () { return _d.scheduled({}, ENV, { waitUntil: function () {} }); }).then(function () { done = true; }, function () { done = true; });
for (var di = 0; di < 20000 && !done; di++) drainMicrotasks();
check('one hourly run starts the clock of a venue off 30 days', done && !!venueNamed('Home Pub').closed_at && auditRows('venue_unpaid_clock_started').length === 1, [done, venueNamed('Home Pub')]);

print('');
if (bad) throw new Error('failed card q20 q21: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
