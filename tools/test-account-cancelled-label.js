/* THE ACCOUNT'S LABEL WHEN STRIPE ENDS THE SUBSCRIPTION (INBOX 804/806, Thu 26 Nov 2026; reports/billing-reconcile-26nov.md).

   venueplay_founding.status was written once, 'card_on_file' at checkout, and nothing wrote it again. Six accounts said
   card_on_file while Stripe said canceled (Jolly Jess, Lizard Lounge: not paid; Wellshot, Praze, Average Joe and a test
   row: asked). The venues were already switched off correctly; only the account's label was stale.

   RUNS the real billing Worker (tools/rig-billing-worker.js) through vpaHandleStripeEvent and the router with its fake
   database. No Stripe call is answered with anything (the rig's stub), no network.

      Section j (INBOX 804b): the receipt line for Stripe's renamed product "VenuePlan Membership".

   Run from the repo root:  jsc tools/test-account-cancelled-label.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + JSON.stringify(saw).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }
function Response(body, init) { this._b = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; }
function URL(u) { var m = /^https?:\/\/[^\/]+([^?#]*)(\?[^#]*)?/.exec(u) || []; this.pathname = m[1] || '/'; this.search = m[2] || '';
  this.searchParams = { get: function () { return null; }, has: function () { return false; } }; }
load('tools/rig-billing-worker.js');

function world(accts, venues) {
  for (var t in DB) delete DB[t];
  DB.vp_platform_admins = [];
  DB.venueplay_founding = accts;
  DB.vp_venues = venues;
  DB.vp_admin_audit = [];
}
function acct(id, o) { return Object.assign({ id: id, contact_email: id + '@test.local', plan: 'monthly', status: 'card_on_file',
  stripe_subscription_id: 'sub_' + id, stripe_customer_id: 'cus_' + id }, o || {}); }
function venue(id, fid, o) { return Object.assign({ id: id, name: 'Venue ' + id, founding_id: fid, status: 'active', suspended_reason: null,
  cancel_at_period_end: false, closed_at: null, timezone: 'Australia/Brisbane' }, o || {}); }
function webhook(evt) {
  var out = null;
  vpaHandleStripeEvent(ENV, evt).then(function () { out = { ok: true }; }, function (e) { out = { threw: String(e && e.message || e) }; });
  for (var i = 0; i < 2000 && !out; i++) drainMicrotasks();
  return out || { threw: 'never finished' };
}
var EV = 0;
function deleted(subId, cust, extra) { return { id: 'evt_' + (++EV), type: 'customer.subscription.deleted', data: { object: Object.assign({ id: subId, customer: cust, status: 'canceled' }, extra || {}) } }; }
function updated(subId, cust, st) { return { id: 'evt_' + (++EV), type: 'customer.subscription.updated', data: { object: { id: subId, customer: cust, status: st } } }; }
function A(id) { return DB.venueplay_founding.filter(function (a) { return a.id === id; })[0]; }
function V(id) { return DB.vp_venues.filter(function (v) { return v.id === id; })[0]; }
function audits() { return (DB.vp_admin_audit || []).filter(function (r) { return r.action === 'account_status_cancelled'; }); }

section('a) Stripe ends the plan for non-payment (Jolly Jess, Lizard Lounge): the account says ended_unpaid (a failed card, never "cancelled", row new-10), the venue is unchanged by the label');
world([acct('J')], [venue('vj', 'J', { status: 'suspended', suspended_reason: 'nonpayment' })]);
var w = webhook(deleted('sub_J', 'cus_J', { cancellation_details: { reason: 'payment_failed' } }));
check('the webhook finishes (Stripe is answered)', w.ok === true, w);
check('the account now says ended_unpaid, not cancelled', A('J').status === 'ended_unpaid', A('J'));
check('its subscription and customer ids are KEPT (the billing page, the restart quote and the prospect test read them)', A('J').stripe_subscription_id === 'sub_J' && A('J').stripe_customer_id === 'cus_J', A('J'));
check('the venue is still off, and now ended after a failed card (existing behaviour, unchanged)', V('vj').status === 'suspended' && V('vj').suspended_reason === 'ended', V('vj'));
var au = audits();
check('one audit row, naming the account, the old label, the subscription and why Stripe ended it', au.length === 1 && au[0].target === 'account:J' && au[0].detail.from === 'card_on_file' && au[0].detail.subscription === 'sub_J' && au[0].detail.reason === 'payment_failed', au);
check('the audit row says what was written (to: ended_unpaid)', au.length === 1 && au[0].detail.to === 'ended_unpaid', au);
check('an ended_unpaid account is still a customer, not a prospect (vpaProspectSignedUp)', vpaProspectSignedUp(V('vj'), A('J')) === true);

section('b) asked to cancel (Wellshot, Praze, Average Joe): label flips when the subscription ends; the last night still plays');
world([acct('W')], [venue('vw', 'W', { cancel_at_period_end: true })]);
w = webhook(deleted('sub_W', 'cus_W', { cancel_at_period_end: true }));
check('the account says cancelled', w.ok === true && A('W').status === 'cancelled', A('W'));
check('the venue keeps its last night (status active, marked ending): the label does not switch anything off', V('vw').status === 'active' && V('vw').suspended_reason === 'ending', V('vw'));
check('the reason recorded is the owner asking', audits().length === 1 && audits()[0].detail.reason === 'cancellation_requested', audits());
check('the audit row says what was written (to: cancelled)', audits().length === 1 && audits()[0].detail.to === 'cancelled', audits());

section('c) the same event twice (Stripe retries): one change, one audit row, no error');
world([acct('J')], [venue('vj', 'J')]);
var e1 = deleted('sub_J', 'cus_J');
webhook(e1); var w2 = webhook(e1);
check('second delivery finishes', w2.ok === true, w2);
check('still cancelled, one audit row only', A('J').status === 'cancelled' && audits().length === 1, audits());

section('d) an OLD cancelled event cannot cancel an account that has restarted on a new subscription');
world([acct('R', { stripe_subscription_id: 'sub_NEW', status: 'card_on_file' })], [venue('vr', 'R')]);
w = webhook(deleted('sub_OLD', 'cus_R'));
check('the account stays card_on_file (the id no longer matches)', w.ok === true && A('R').status === 'card_on_file' && audits().length === 0, A('R'));
check('an old canceled UPDATED event is ignored the same way', webhook(updated('sub_OLD', 'cus_R', 'canceled')).ok === true && A('R').status === 'card_on_file');
webhook(deleted('sub_NEW', 'cus_R'));
check('the NEW subscription ending does cancel it', A('R').status === 'cancelled', A('R'));

section('e) a subscription we do not know, a comp account and a pending account: nothing changes');
world([acct('C', { status: 'comp', stripe_subscription_id: 'sub_X' }), acct('P', { status: 'pending', stripe_subscription_id: 'sub_X' }), acct('K')], [venue('vk', 'K')]);
w = webhook(deleted('sub_X', 'cus_C'));
check('comp and pending are left as they are even when the id matches', w.ok === true && A('C').status === 'comp' && A('P').status === 'pending', [A('C').status, A('P').status]);
check('the unrelated card account is untouched', A('K').status === 'card_on_file');
w = webhook(deleted('sub_NOPE', 'cus_NOPE'));
check('an unknown subscription id: finishes, nothing written', w.ok === true && audits().length === 0 && A('K').status === 'card_on_file', w);
w = webhook({ id: 'evt_x', type: 'customer.subscription.deleted', data: { object: {} } });
check('an event with no subscription id at all: finishes, nothing written', w.ok === true && audits().length === 0, w);

section('f) past_due and unpaid do NOT cancel the label (the card is still on file; the venue suspension is the existing, separate answer)');
world([acct('U')], [venue('vu', 'U')]);
webhook(updated('sub_U', 'cus_U', 'past_due'));
check('past_due: label and venue unchanged', A('U').status === 'card_on_file' && V('vu').status === 'active', [A('U').status, V('vu').status]);
webhook(updated('sub_U', 'cus_U', 'unpaid'));
check('unpaid: the venue is suspended for non-payment as before, the label stays card_on_file', A('U').status === 'card_on_file' && V('vu').status === 'suspended' && V('vu').suspended_reason === 'nonpayment', [A('U').status, V('vu')]);
webhook(updated('sub_U', 'cus_U', 'active'));
check('active: nothing is switched back on by it, label unchanged', A('U').status === 'card_on_file' && V('vu').status === 'suspended');

section('g) an UPDATED event that says canceled labels the account too');
world([acct('G')], [venue('vg', 'G')]);
webhook(updated('sub_G', 'cus_G', 'canceled'));
check('the account says cancelled', A('G').status === 'cancelled', A('G'));

section('h) a PAYING neighbour is never touched: one group of three venues ends, another account keeps playing');
world([acct('A', { is_group: true }), acct('B')], [venue('a1', 'A'), venue('a2', 'A'), venue('a3', 'A'), venue('b1', 'B')]);
webhook(deleted('sub_A', 'cus_A'));
check('the group account is cancelled', A('A').status === 'cancelled');
check('the other account is card_on_file with an untouched, playing venue', A('B').status === 'card_on_file' && V('b1').status === 'active' && V('b1').suspended_reason === null, [A('B'), V('b1')]);
check('no venue row outside the ended account changed', DB.vp_venues.filter(function (v) { return v.founding_id === 'B'; }).every(function (v) { return v.status === 'active'; }));

section('i) a database blip while reading the account: the webhook THROWS (Stripe retries), and the retry then works');
world([acct('D')], [venue('vd', 'D')]);
var _f0 = globalThis.fetch, blips = 1;
globalThis.fetch = function (url, o) {   // ONLY the account read this change makes (the one that selects id,status) fails, once
  if (blips > 0 && /venueplay_founding\?stripe_subscription_id=eq\.sub_D/.test(String(url))) { blips--; return Promise.resolve({ ok: false, status: 503, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve('blip'); } }); }
  return _f0(url, o);
};
var ev = deleted('sub_D', 'cus_D');
w = webhook(ev);
check('the first delivery does not claim success', !!w.threw, w);
w = webhook(ev);
check('the retry finishes and the account says cancelled', w.ok === true && A('D').status === 'cancelled', [w, A('D')]);
globalThis.fetch = _f0;

section('k) row new-10: only a FAILED CARD with no request to cancel is ended_unpaid; every other ending still says cancelled');
world([acct('S')], [venue('vs', 'S')]);
w = webhook(deleted('sub_S', 'cus_S', { cancellation_details: { reason: 'payment_failed' } }));
check('k1: a venue still on when Stripe gave up: the account says ended_unpaid', w.ok === true && A('S').status === 'ended_unpaid', A('S'));
check('k1: and the venue gets the failed-card stamp as before (paused, bill owing)', V('vs').status === 'suspended' && V('vs').suspended_reason === 'ended' && !!V('vs').nonpayment_since, V('vs'));
check('k1: its subscription and customer ids are KEPT (the restart quote reads them)', A('S').stripe_subscription_id === 'sub_S' && A('S').stripe_customer_id === 'cus_S', A('S'));
var ev1 = deleted('sub_S', 'cus_S', { cancellation_details: { reason: 'payment_failed' } });
w = webhook(ev1);
check('k2: Stripe sends it again: still ended_unpaid, one audit row only (never flipped to cancelled)', w.ok === true && A('S').status === 'ended_unpaid' && audits().length === 1, audits());
world([acct('Q')], [venue('vq', 'Q', { cancel_at_period_end: true })]);
webhook(deleted('sub_Q', 'cus_Q', { cancel_at_period_end: true, cancellation_details: { reason: 'payment_failed' } }));
check('k3: the owner had asked to cancel (cancel_at_period_end), even with payment_failed: cancelled', A('Q').status === 'cancelled' && audits()[0].detail.to === 'cancelled', A('Q'));
world([acct('X')], [venue('vx', 'X')]);
webhook(deleted('sub_X', 'cus_X', { cancellation_details: { reason: 'payment_disputed' } }));
check('k4: a chargeback (payment_disputed) is not a failed card: cancelled', A('X').status === 'cancelled', A('X'));
world([acct('Y')], [venue('vy', 'Y')]);
webhook(deleted('sub_Y', 'cus_Y', { cancellation_details: { reason: 'cancellation_requested' } }));
check('k5: cancelled straight away on request: cancelled', A('Y').status === 'cancelled', A('Y'));
world([acct('Z')], [venue('vz', 'Z')]);
webhook({ id: 'evt_' + (++EV), type: 'customer.subscription.updated', data: { object: { id: 'sub_Z', customer: 'cus_Z', status: 'canceled', cancellation_details: { reason: 'payment_failed' } } } });
check('k6: an UPDATED canceled event for a failed card: ended_unpaid too', A('Z').status === 'ended_unpaid', A('Z'));
webhook(deleted('sub_Z', 'cus_Z', { cancellation_details: { reason: 'payment_failed' } }));
check('k6: the deleted event that follows changes nothing (one audit row)', A('Z').status === 'ended_unpaid' && audits().length === 1, audits());
world([acct('N')], [venue('vn', 'N')]);
webhook(deleted('sub_N', 'cus_N', { cancellation_details: { reason: 'payment_failed' } }));
check('k7: an ended_unpaid account reads exactly as cancelled did: still a customer, still "Card added" (the kept subscription id)',
  vpaProspectSignedUp(V('vn'), A('N')) === true && vpaProspectCardOn(A('N')) === true, A('N'));

section('j) the invoice line name (INBOX 804b): Stripe\'s product now reads "VenuePlan Membership"; receipts say it in plain words');
var d1 = '1 Player x VenuePlan Membership (Monthly) (at $2.50 / month)';
check('"VenuePlan Membership" becomes "venueplay plan" (never printed raw to a venue)', vpaPlainLineDesc(d1) === '1 Player x venueplay plan (monthly) (at $2.50 / month)', vpaPlainLineDesc(d1));
var lp = vpaLineParts({ description: d1 });
check('the receipt line reads "1 player at $2.50 each"', lp.plan === true && lp.each === '1 player at $2.50 each', lp);
check('the old "Founding Membership" name still reads the same', vpaPlainLineDesc('3 Player x Founding Membership (Monthly) (at $2.50 / month)') === '3 Player x venueplay plan (monthly) (at $2.50 / month)');

print('');
if (bad) throw new Error('account cancelled label: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
