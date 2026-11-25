/* A STRIPE EVENT ABOUT A SUBSCRIPTION THAT IS NOT THE ACCOUNT'S CURRENT ONE MUST NOT SWITCH A PAYING VENUE OFF
   (INBOX 806 independent review, S4, Thu 26 Nov 2026; existing money bug).

   The account is found by CUSTOMER and the subscription id was never compared. Cancelling a duplicate restart
   subscription in Stripe (our own alert tells Dean to) ended the paying venue and wiped the customer's credit; an old
   subscription's ended event arriving after a restart did the same. The same gap sat in the 'unpaid' and failed-invoice
   suspensions. Now the account's CURRENT subscription id must match; unknown ids behave as before.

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

var balPosts;
var _rf = globalThis.fetch;
globalThis.fetch = function (url, o) {
  url = String(url); o = o || {};
  if (url.indexOf('api.stripe.com') === -1) return _rf(url, o);
  var body, st = 200;
  if (/balance_transactions$/.test(url) && o.method === 'POST') { balPosts.push(String(o.body || '')); body = { id: 'cbtxn_1' }; }
  else if (/\/customers\/[^/?]+$/.test(url)) body = { id: 'cus_x', balance: -40000 };   // $400 credit held
  else body = { id: 'x' };
  return Promise.resolve({ ok: st < 300, status: st, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(JSON.stringify(body)); } });
};

function world(accts, venues) {
  for (var t in DB) delete DB[t];
  DB.vp_platform_admins = []; DB.venueplay_founding = accts; DB.vp_venues = venues; DB.vp_admin_audit = []; balPosts = [];
}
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
function failed(subId, tries) { var inv = { id: 'in_' + (++EV), customer: 'cus_A', billing_reason: 'subscription_cycle', attempt_count: tries, amount_due: 250 }; if (subId) inv.subscription = subId; return { id: 'evt_' + (++EV), type: 'invoice.payment_failed', data: { object: inv } }; }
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
check('the account says cancelled', A().status === 'cancelled', A());
check('the credit IS cleared once (the subscription is over)', balPosts.length === 1 && /amount=40000/.test(balPosts[0]), balPosts);
world([acct()], [venue({ cancel_at_period_end: true })]);
webhook(deleted('sub_KEPT', { cancel_at_period_end: true }));
check('an owner\'s cancellation keeps its last night (marked ending, still active)', V().status === 'active' && V().suspended_reason === 'ending', V());
world([acct()], [venue()]);
webhook(deleted('sub_KEPT'));
check('a plain ended subscription switches the venue off now', V().status === 'suspended' && V().suspended_reason === 'ended', V());

section('e) its own unpaid and failed invoice still suspend');
world([acct()], [venue()]);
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

section('g) the fake database answers every column, so the real query is checked in the source');
var wsrc = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var vfc = wsrc.slice(wsrc.indexOf('async function vpaVenuesForCustomer'), wsrc.indexOf('async function vpaVenuesForCustomer') + 900);
check('vpaVenuesForCustomer reads stripe_subscription_id from the account', /&select=id,contact_email,plan,stripe_subscription_id&limit=1/.test(vfc), vfc.slice(0, 300));

print('');
if (bad) throw new Error('delete guard: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
