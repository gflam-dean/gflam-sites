/* A STRIPE EVENT ABOUT A SUBSCRIPTION THAT IS NOT THE ACCOUNT'S CURRENT ONE MUST NOT SWITCH A PAYING VENUE OFF
   (INBOX 806 independent review, S4, Thu 26 Nov 2026; existing money bug).

   The account is found by CUSTOMER and the subscription id was never compared. Cancelling a duplicate restart
   subscription in Stripe (our own alert tells Dean to) ended the paying venue and wiped the customer's credit; an old
   subscription's ended event arriving after a restart did the same. The same gap sat in the 'unpaid' and failed-invoice
   suspensions. Now the account's CURRENT subscription id must match; unknown ids behave as before.

   REVIEW M1: the stored id can be stale (a subscription made by hand in Stripe), so a differing id is only ignored when the
   stored subscription is still LIVE in Stripe (read it); otherwise the event acts as before; a failed read throws.

   RUNS the real billing Worker (tools/rig-billing-worker.js) through vpaHandleStripeEvent with its fake database and a
   small fake Stripe (customer balance). No network.

   Run from the repo root:  jsc tools/test-delete-guard-other-subscription.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + JSON.stringify(saw).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }
function Response(body, init) { this._b = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; }
function URL(u) { var m = /^https?:\/\/[^\/]+([^?#]*)(\?[^#]*)?/.exec(u) || []; this.pathname = m[1] || '/'; this.search = m[2] || '';
  this.searchParams = { get: function () { return null; }, has: function () { return false; } }; }
load('tools/rig-billing-worker.js');

var balPosts, subReads = [], SUB = 'active', SUBMAP = {};   // SUBMAP: one subscription's own status, over SUB (billing breaker review r1: the event's subscription is read too)   // SUB: what Stripe says about the account's STORED subscription: a status, 'missing' (404), 'fail' (network) or 'e500'
var _rf = globalThis.fetch;
globalThis.fetch = function (url, o) {
  url = String(url); o = o || {};
  if (url.indexOf('api.stripe.com') === -1) return _rf(url, o);
  var body, st = 200;
  if (/balance_transactions$/.test(url) && o.method === 'POST') { balPosts.push(String(o.body || '')); body = { id: 'cbtxn_1' }; }
  else if (/\/subscriptions\/[^/?]+$/.test(url) && (o.method || 'GET') === 'GET') {   // the stored subscription, as Stripe would answer
    subReads.push(url.split('/').pop());
    if (SUB === 'fail') return Promise.reject(new Error('network down'));
    if (SUB === 'missing') { st = 404; body = { error: { code: 'resource_missing', message: 'No such subscription' } }; }
    else if (SUB === 'e500') { st = 500; body = { error: { message: 'api error' } }; }
    else if (SUBMAP[url.split('/').pop()]) body = { id: url.split('/').pop(), status: SUBMAP[url.split('/').pop()] };
    else body = { id: url.split('/').pop(), status: SUB === 'paused_collection' ? 'active' : SUB, pause_collection: SUB === 'paused_collection' ? { behavior: 'void' } : null };
  }
  else if (/\/customers\/[^/?]+$/.test(url)) body = { id: 'cus_x', balance: -40000 };   // $400 credit held
  else body = { id: 'x' };
  return Promise.resolve({ ok: st < 300, status: st, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(JSON.stringify(body)); } });
};

function world(accts, venues) {
  for (var t in DB) delete DB[t];
  DB.vp_platform_admins = []; DB.venueplay_founding = accts; DB.vp_venues = venues; DB.vp_admin_audit = []; balPosts = []; subReads = []; SUB = 'active'; SUBMAP = {}; SENT0 = sent.length;
}
var SENT0 = 0;
function alertsSent() { return sent.slice(SENT0).filter(function (m) { return String(m.to) === 'hello@venueplay.com.au' || (m.to && String(m.to).indexOf('hello@venueplay.com.au') !== -1); }); }
function ignoredAudits() { return DB.vp_admin_audit.filter(function (r) { return r.action === 'event_ignored_non_current_subscription'; }); }
function acct(o) { return Object.assign({ id: 'A', contact_email: 'a@test.local', plan: 'monthly', status: 'card_on_file', stripe_subscription_id: 'sub_KEPT', stripe_customer_id: 'cus_A' }, o || {}); }
function venue(o) { return Object.assign({ id: 'v1', name: 'Paying Pub', founding_id: 'A', status: 'active', suspended_reason: null, cancel_at_period_end: false, closed_at: null, timezone: 'Australia/Brisbane' }, o || {}); }
function webhook(evt) {
  var out = null;
  vpaHandleStripeEvent(ENV, evt).then(function () { out = { ok: true }; }, function (e) { out = { threw: String(e && e.message || e) }; });
  for (var i = 0; i < 2000 && !out; i++) drainMicrotasks();
  return out || { threw: 'never finished' };
}
var EV = 0;
function deleted(subId, extra) { return { id: 'evt_' + (++EV), type: 'customer.subscription.deleted', data: { object: Object.assign({ id: subId, customer: 'cus_A', status: 'canceled' }, extra || {}) } }; }
function updated(subId, st) { return { id: 'evt_' + (++EV), type: 'customer.subscription.updated', data: { object: { id: subId, customer: 'cus_A', status: st } } }; }
function failed(subId, tries) { var inv = { id: 'in_' + (++EV), customer: 'cus_A', billing_reason: 'subscription_cycle', attempt_count: tries, amount_due: 250, customer_email: 'owner@thepub.com.au' }; if (subId) inv.subscription = subId; return { id: 'evt_' + (++EV), type: 'invoice.payment_failed', data: { object: inv } }; }
function A() { return DB.venueplay_founding[0]; }
function V() { return DB.vp_venues[0]; }
function untouched() { var v = V(); return v.status === 'active' && v.suspended_reason === null && v.closed_at === null; }

section('a) the DUPLICATE restart subscription is cancelled in Stripe (what our own alert tells Dean to do): the paying venue plays on');
world([acct()], [venue()]);
var w = webhook(deleted('sub_DUPLICATE'));
check('the webhook finishes (Stripe gets its 200)', w.ok === true, w);
check('the venue is untouched: active, no reason, no closed_at', untouched(), V());
check('the account stays card_on_file on its own subscription', A().status === 'card_on_file' && A().stripe_subscription_id === 'sub_KEPT', A());
check('the customer\'s $400 credit is NOT wiped by it', balPosts.length === 0, balPosts);
check('it is recorded: one audit row naming both subscriptions and the reason', ignoredAudits().length === 1 && ignoredAudits()[0].detail.event_subscription === 'sub_DUPLICATE' && ignoredAudits()[0].detail.current_subscription === 'sub_KEPT' && /non-current/.test(ignoredAudits()[0].detail.reason), ignoredAudits());
check('hello@ is told, once, in plain words', alertsSent().length === 1 && !/\u2014/.test(JSON.stringify(alertsSent())), sent.slice(SENT0).map(function (m) { return [m.to, m.subject]; }));
check('no "venue ended" record is written', DB.vp_admin_audit.filter(function (r) { return r.action === 'venue_subscription_ended'; }).length === 0, DB.vp_admin_audit);

section('b) an OLD subscription\'s ended event arrives after a restart gave the account a NEW one: the restarted venue plays on');
world([acct({ stripe_subscription_id: 'sub_NEW' })], [venue()]);
webhook(deleted('sub_OLD', { cancel_at_period_end: true }));
check('the restarted venue is untouched and not marked ending', untouched() && V().suspended_reason === null, V());
check('credit untouched', balPosts.length === 0, balPosts);

section('c) the same guard on "unpaid" and on a failed subscription invoice of another subscription');
world([acct()], [venue()]);
webhook(updated('sub_DUPLICATE', 'unpaid'));
check('unpaid on a duplicate: the paying venue is not suspended', untouched(), V());
webhook(failed('sub_DUPLICATE', 6));
check('a failed invoice of a duplicate (attempt 6): not suspended', untouched(), V());

section('d) the account\'s OWN subscription ending still ends the venue exactly as before');
world([acct()], [venue({ status: 'suspended', suspended_reason: 'nonpayment' })]);
webhook(deleted('sub_KEPT', { cancellation_details: { reason: 'payment_failed' } }));
check('failed-card venue becomes ended with its 90-day clock', V().status === 'suspended' && V().suspended_reason === 'ended' && !!V().closed_at, V());
check('the account says ended_unpaid: a failed card, not a cancellation (row new-10)', A().status === 'ended_unpaid', A());
check('the credit IS cleared once (the subscription is over)', balPosts.length === 1 && /amount=40000/.test(balPosts[0]), balPosts);
world([acct()], [venue({ cancel_at_period_end: true })]);
webhook(deleted('sub_KEPT', { cancel_at_period_end: true }));
check('an owner\'s cancellation keeps its last night (marked ending, still active)', V().status === 'active' && V().suspended_reason === 'ending', V());
world([acct()], [venue()]);
webhook(deleted('sub_KEPT'));
check('a plain ended subscription switches the venue off now', V().status === 'suspended' && V().suspended_reason === 'ended', V());
check('a plain ended subscription (no failed card): the account says cancelled', A().status === 'cancelled', A());

section('e) its own unpaid and failed invoice still suspend');
world([acct()], [venue()]);
SUB = 'unpaid';   /* Stripe says unpaid NOW too (billing breaker 20 Dec, MUST-1: a subscription active again by now is not switched off) */
webhook(updated('sub_KEPT', 'unpaid'));
check('unpaid on the account\'s own subscription: suspended for non-payment', V().status === 'suspended' && V().suspended_reason === 'nonpayment', V());
world([acct()], [venue()]);
webhook(failed('sub_KEPT', 6));
check('a failed invoice of the account\'s own subscription past the grace: suspended', V().status === 'suspended' && V().suspended_reason === 'nonpayment', V());
world([acct()], [venue()]);
webhook(failed('sub_KEPT', 1));
check('a first failed attempt still suspends nothing', untouched(), V());

section('f) nothing to compare: behaves as it always did (a cancelled venue is never left playing free)');
world([acct({ stripe_subscription_id: null })], [venue()]);
webhook(deleted('sub_ANY'));
check('an account with no stored subscription id: the ended event still ends the venue', V().status === 'suspended' && V().suspended_reason === 'ended', V());
world([acct()], [venue()]);
webhook({ id: 'evt_n', type: 'customer.subscription.deleted', data: { object: { customer: 'cus_A', status: 'canceled' } } });
check('an event that carries no subscription id still ends the venue', V().status === 'suspended' && V().suspended_reason === 'ended', V());
world([acct()], [venue()]);
webhook(deleted('sub_ANY'.replace('ANY', 'KEPT')));
w = webhook(deleted('sub_KEPT'));
check('the same ended event twice is harmless', w.ok === true && V().status === 'suspended');

section('h) THE STORED ID IS STALE (review M1): a subscription made by hand in Stripe leaves the old cancelled id on the row');
world([acct()], [venue()]); SUB = 'canceled';
webhook(deleted('sub_HAND'));
check('stored subscription cancelled: the ended event is the real one, the venue ends as before', V().status === 'suspended' && V().suspended_reason === 'ended', V());
check('no ignore record, no alert, one Stripe read', ignoredAudits().length === 0 && alertsSent().length === 0 && subReads.length === 1, [ignoredAudits().length, subReads]);
world([acct()], [venue()]); SUB = 'canceled'; SUBMAP = { sub_HAND: 'unpaid' };   // the event's own subscription is unpaid at Stripe now
webhook(updated('sub_HAND', 'unpaid'));
check('stored cancelled: its unpaid suspends the venue as before', V().status === 'suspended' && V().suspended_reason === 'nonpayment', V());
world([acct()], [venue()]); SUB = 'incomplete_expired';
webhook(failed('sub_HAND', 6));
check('stored incomplete_expired: its failed invoice suspends as before', V().status === 'suspended' && V().suspended_reason === 'nonpayment', V());
world([acct()], [venue()]); SUB = 'missing';
webhook(deleted('sub_HAND'));
check('stored subscription gone (404): acts as before', V().status === 'suspended' && V().suspended_reason === 'ended' && ignoredAudits().length === 0, V());
world([acct()], [venue()]); SUB = 'trialing';
webhook(deleted('sub_DUPLICATE'));
check('stored trialing counts as live: ignored', untouched() && ignoredAudits().length === 1, V());
world([acct()], [venue()]); SUB = 'past_due';
webhook(deleted('sub_DUPLICATE'));
check('stored past_due counts as live: ignored', untouched() && ignoredAudits().length === 1, V());

section('h2) stored statuses that are NOT live act as before; a paused collection (status stays active) stays live');
['unpaid', 'paused', 'incomplete'].forEach(function (st) {
  world([acct()], [venue()]); SUB = st;
  webhook(deleted('sub_HAND'));
  check('stored ' + st + ': the ended event acts (venue ends), nothing ignored', V().status === 'suspended' && V().suspended_reason === 'ended' && ignoredAudits().length === 0, V());
});
world([acct()], [venue()]); SUB = 'paused_collection';
webhook(deleted('sub_DUPLICATE'));
check('stored subscription with payment collection paused (status active): live, the other one is ignored', untouched() && ignoredAudits().length === 1, V());
world([acct()], [venue({ name: 'The Royal Hotel' })]); SUB = 'active';
webhook(deleted('sub_DUPLICATE'));
var em = alertsSent()[0], emtxt = em ? JSON.stringify(em) : '';
check('the alert names the account, the venue and both subscriptions', /Account A/.test(emtxt) && /The Royal Hotel/.test(emtxt) && /sub_DUPLICATE/.test(emtxt) && /sub_KEPT/.test(emtxt) && !/\u2014/.test(emtxt), emtxt.slice(0, 400));

section('h3) a failed invoice: the customer email waits for the guard');
function customerMails() { return sent.slice(SENT0).filter(function (m) { return JSON.stringify(m.to).indexOf('hello@venueplay.com.au') === -1; }); }
world([acct()], [venue()]); SUB = 'fail';
var rr = webhook(failed('sub_X', 1));
check('Stripe read fails: the event throws and NO customer email is sent (a retry cannot send it twice)', !!rr.threw && customerMails().length === 0, [rr, customerMails().length]);
world([acct()], [venue()]); SUB = 'active';
webhook(failed('sub_DUPLICATE', 1));
check('another live subscription\'s failed invoice: no customer email, one alert to hello@', customerMails().length === 0 && alertsSent().length === 1 && untouched(), [customerMails().length, alertsSent().length]);
world([acct()], [venue()]);
webhook(failed('sub_KEPT', 1));
check('the account\'s own failed invoice still emails the customer (control)', customerMails().length === 1, customerMails().length);

section('i) the read FAILS: Stripe is told to retry, nothing changes, nothing is ignored');
['fail', 'e500'].forEach(function (mode) {
  world([acct()], [venue()]); SUB = mode;
  var r = webhook(deleted('sub_X'));
  check(mode + ': the webhook throws (non-2xx, Stripe retries)', !!r.threw, r);
  check(mode + ': the venue, the credit and the account are untouched, no record', untouched() && balPosts.length === 0 && A().status === 'card_on_file' && ignoredAudits().length === 0, [V(), balPosts]);
  SUB = 'active';
  r = webhook(deleted('sub_X'));
  check(mode + ': the retry (Stripe answering again) is ignored properly', r.ok === true && untouched() && ignoredAudits().length === 1, r);
});
world([acct()], [venue()]); SUB = 'fail';
check('unpaid with a failed read throws too', !!webhook(updated('sub_X', 'unpaid')).threw && untouched());
check('a failed invoice with a failed read throws too', !!webhook(failed('sub_X', 6)).threw && untouched());

section('j) the normal case costs no extra Stripe call, and the alert is not sent twice a day');
world([acct()], [venue()]);
webhook(deleted('sub_KEPT'));
check('ids equal: zero subscription reads', subReads.length === 0, subReads);
world([acct({ stripe_subscription_id: null })], [venue()]);
webhook(deleted('sub_ANY'));
check('no stored id: zero subscription reads', subReads.length === 0, subReads);
world([acct()], [venue()]);
webhook(deleted('sub_DUPLICATE')); webhook(updated('sub_DUPLICATE', 'unpaid'));
check('two ignored events the same day: two audit rows, ONE email', ignoredAudits().length === 2 && alertsSent().length === 1, [ignoredAudits().length, alertsSent().length]);

section('k) the new Stripe invoice shape (parent.subscription_details.subscription)');
function failedNew(subId, tries) { return { id: 'evt_' + (++EV), type: 'invoice.payment_failed', data: { object: { id: 'in_' + EV, customer: 'cus_A', billing_reason: 'subscription_cycle', attempt_count: tries, amount_due: 250, parent: { subscription_details: { subscription: subId } } } } }; }
world([acct()], [venue()]);
webhook(failedNew('sub_DUPLICATE', 6));
check('a failed invoice of another subscription (new shape) is ignored', untouched() && ignoredAudits().length === 1, V());
world([acct()], [venue()]);
webhook(failedNew('sub_KEPT', 6));
check('and the account\'s own (new shape) still suspends', V().status === 'suspended' && V().suspended_reason === 'nonpayment', V());

section('g) the fake database answers every column, so the real query is checked in the source');
var wsrc = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var vfc = wsrc.slice(wsrc.indexOf('async function vpaVenuesForCustomer'), wsrc.indexOf('async function vpaVenuesForCustomer') + 900);
check('vpaVenuesForCustomer reads stripe_subscription_id from the account', /&select=id,contact_email,plan,stripe_subscription_id&limit=1/.test(vfc), vfc.slice(0, 300));

print('');
if (bad) throw new Error('delete guard: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
