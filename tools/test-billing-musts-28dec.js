/* PAID BILLS AND PLAYER CUTS (billing audit 28 Dec 2026, findings C-M1 and C-M3; builds/billing-musts-28dec.md).

   RUNS the real billing Worker through its own router and its own Stripe webhook handler (tools/rig-billing-worker.js) with a
   fake Stripe that can refuse, drop or lose the answer to one call. Each case asserts the SAFE outcome.

     M1  paying the bill for the period a venue is IN never applies a cancel or a player cut booked after that period began;
         the next period's bill does, and an ending venue is left to the 3am sweep
     M3  a player cut, putting one back and the one-hour undo are only confirmed when Stripe took the number

   Run from the repo root:  jsc tools/test-billing-musts-28dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + JSON.stringify(saw).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }
function Response(body, init) { this._b = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; }
function URL(u) { var m = /^https?:\/\/[^\/]+([^?#]*)(\?[^#]*)?/.exec(u) || []; this.pathname = m[1] || '/'; this.search = m[2] || '';
  this.searchParams = { get: function () { return null; }, has: function () { return false; } }; }
load('tools/rig-billing-worker.js');
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
/* Nothing here is about the onboarding email; it would only add Resend traffic to read past. */
vpbFireVenueOnboarding = function () { return Promise.resolve(false); };

/* ---------------- the fake Stripe ---------------- */
var FAULT = {};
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
      cancel_at_period_end: !!S.sub.ends,
      current_period_start: S.sub.periodStart, billing_cycle_anchor: S.sub.anchor,
      items: { data: [{ id: 'si_1', price: { id: S.sub.price }, quantity: S.sub.quantity }] } }];
  }
  if (/\/subscriptions\/sub_1$/.test(url) && method === 'POST') { if ('cancel_at_period_end' in f) S.sub.ends = f.cancel_at_period_end === 'true'; return [200, { id: S.sub.id }]; }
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
  var isWrite = method === 'POST' && /subscription_items\/si_1$/.test(url), isRead = method === 'GET' && /\/subscriptions\/sub_1/.test(url);
  if (isWrite && FAULT.lost > 0) { FAULT.lost--; if (FAULT.blind) FAULT.read = 1; stripeAnswer(url, method, opts.body); return sres(500, { error: { message: 'Stripe is having a moment' } }); }
  if (isWrite && FAULT.write > 0) { FAULT.write--; return sres(429, { error: { type: 'rate_limit_error', message: 'Too many requests' } }); }
  if (isRead && FAULT.read > 0) { FAULT.read--; return sres(429, { error: { type: 'rate_limit_error', message: 'Too many requests' } }); }
  if (isWrite && FAULT.drop > 0) { FAULT.drop--; return Promise.reject(new Error('network connection lost')); }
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

function settle(p) { var done = null; p.then(function () { done = 'ok'; }, function (e) { done = 'THREW ' + e; }); for (var i = 0; i < 4000 && !done; i++) drainMicrotasks(); return done; }
function hook(type, obj) { return settle(vpaHandleStripeEvent(ENV, { id: 'evt_' + (++S.n), type: type, data: { object: obj } })); }
var DAY = 86400, NOW = Math.floor(Date.now() / 1000), START = NOW - 3 * DAY, END = NOW + 27 * DAY;
function iso(s) { return new Date(s * 1000).toISOString(); }
/* A subscription bill as Stripe sends it: the plan line carries the period it pays for. */
function bill(start, qty, over) {
  return Object.assign({ id: 'in_' + (++S.n), object: 'invoice', customer: 'cus_1', billing_reason: 'subscription_cycle', subscription: 'sub_1', status: 'paid',
    amount_paid: qty * 300, total: qty * 300, period_start: start - 30 * DAY, period_end: start, customer_email: 'o@test.local',
    lines: { data: [{ type: 'subscription', subscription: 'sub_1', proration: false, amount: qty * 300, quantity: qty, period: { start: start, end: start + 30 * DAY } }] } }, over || {});
}
function audit(action) { return DB.vp_admin_audit.filter(function (a) { return a.action === action; }); }
function backdate(action, s) { audit(action).forEach(function (a) { a.created_at = iso(s); }); }
function one(q, acct) { FAULT = {}; FAIL = {}; sent.length = 0; worldReset(acct || {}, [{ id: V1, name: 'Home Pub', postcode: '4000', max_players: q }]); stripeReset({ quantity: q, periodEnd: END, periodStart: START }); }
function two() { FAULT = {}; FAIL = {}; sent.length = 0;
  worldReset({}, [{ id: V1, name: 'Home Pub', postcode: '4000', max_players: 100 }, { id: V2, name: 'Second Pub', postcode: '4001', max_players: 50 }]);
  DB.vp_venue_staff.push({ id: 's2', auth_user_id: OWNER, venue_id: V2, role: 'owner', permissions: null });
  stripeReset({ quantity: 150, periodEnd: END, periodStart: START }); }
var V2 = '22222222-2222-4222-8222-222222222222', r, p;
function cancel(id) { return call('/account/cancel-venue', OWNER, { venue_id: id, reason: 'other' }); }
function players(n) { return call('/account/players', OWNER, { venue_id: V1, players: n }); }
function H() { return venueNamed('Home Pub'); }
function on(v) { return v.status === 'active' && !v.suspended_reason && !v.closed_at; }

section('M1. PAYING THIS MONTH\'S BILL AFTER PRESSING CANCEL');
one(100); S.sub.status = 'past_due';
r = cancel(V1);
check('(setup) the owner cancels while this month\'s bill is overdue', r.status === 200 && H().cancel_at_period_end === true, r);
S.sub.status = 'active'; p = hook('invoice.paid', bill(START, 100));
check('the overdue bill is paid: the venue stays on for the month it just paid for', p === 'ok' && on(H()), H());
check('...still set to cancel, and nothing says it was switched off', H().cancel_at_period_end === true && !audit('venue_suspended_at_period_end').length);
check('...and the plan number is left alone (the subscription ends by itself, never set to 0)', S.sub.quantity === 100 && !quantityPosts().length, quantityPosts());
one(100); r = cancel(V1); r = cancel(V1); backdate('venue_cancel_scheduled', START + 60);
hook('invoice.paid', bill(START, 100));
check('a cancel a minute after the renewal, before that bill is paid: stays on', on(H()), H());

section('M1. A GROUP: THE NEXT PERIOD\'S BILL DOES SWITCH THE CANCELLED PUB OFF');
two(); r = cancel(V2);
hook('invoice.paid', bill(START, 150));
check('this period\'s bill leaves both pubs on', on(venueNamed('Second Pub')) && on(H()), DB.vp_venues);
hook('invoice.paid', bill(END, 100));
check('the renewal after the cancel switches the cancelled pub off, with the reason and the clock', venueNamed('Second Pub').status === 'suspended' && venueNamed('Second Pub').suspended_reason === 'cancelled' && !!venueNamed('Second Pub').closed_at, venueNamed('Second Pub'));
check('...and the other pub stays on, billed for its own 100', on(H()) && S.sub.quantity === 100, S.sub);
two(); cancel(V2); backdate('venue_cancel_scheduled', START - DAY); cancel(V2);
hook('invoice.paid', bill(START, 100));
check('pressing Cancel again after the renewal does not buy another month', venueNamed('Second Pub').status === 'suspended', venueNamed('Second Pub'));
two(); cancel(V2); backdate('venue_cancel_scheduled', START - DAY);
r = call('/account/cancel-venue', OWNER, { venue_id: V2, undo: true }); backdate('venue_cancel_undone', START - 3600); cancel(V2);
hook('invoice.paid', bill(START, 150));
check('cancelled, kept, then cancelled again in this period: the newest cancel is the one that counts, so it stays on', on(venueNamed('Second Pub')), venueNamed('Second Pub'));

section('M1. THE TRAIL DOES NOT SAY WHEN: THE BILL ITSELF DECIDES, AND UNKNOWN MEANS NO');
two(); cancel(V2); DB.vp_admin_audit = [];
hook('invoice.paid', bill(START, 150));
check('no row, a bill for more than is now billed (made before the cancel): stays on', on(venueNamed('Second Pub')), venueNamed('Second Pub'));
hook('invoice.paid', bill(END, 100));
check('no row, a bill for the number without that pub: switched off', venueNamed('Second Pub').status === 'suspended', venueNamed('Second Pub'));
two(); cancel(V2); backdate('venue_cancel_scheduled', START - DAY);
hook('invoice.paid', bill(START, 100, { billing_reason: 'manual', lines: { data: [{ type: 'invoiceitem', subscription: 'sub_1', amount: 800, quantity: 4, period: { start: NOW, end: NOW } }] } }));
check('a bill with no plan line on it (extras) switches nobody off', on(venueNamed('Second Pub')), venueNamed('Second Pub'));
hook('invoice.paid', bill(START, 100, { lines: { has_more: true, data: [{ type: 'invoiceitem', subscription: 'sub_1', amount: 800, quantity: 4 }] } }));
check('a renewal with more lines than the event carries is still read as the renewal it is', venueNamed('Second Pub').status === 'suspended', venueNamed('Second Pub'));

two(); cancel(V2); backdate('venue_cancel_scheduled', START - DAY); p = bill(START, 100);
p.lines.data = [{ parent: { type: 'subscription_item_details', subscription_item_details: { proration: true } }, quantity: 10, amount: 500, period: { start: START - 5 * DAY, end: START } },
  { parent: { type: 'subscription_item_details', subscription_item_details: { proration: false } }, quantity: 100, amount: 30000, period: { start: START, end: END } }];
check('Stripe\'s newer line shape: a proration beside the plan line is not taken for it', vpbPlanLineIndex(p) === 1, vpbPlanLineIndex(p));
p.lines.data.push(p.lines.data[1]); hook('invoice.paid', p);
check('...and a renewal with two plan lines is still a renewal: the cancelled pub goes off', venueNamed('Second Pub').status === 'suspended', venueNamed('Second Pub'));

section('M1. LEFT, CAME BACK, THEN CANCELLED OR CUT AGAIN (review R-M1)');
function row(action, id, s, detail) { DB.vp_admin_audit.push({ id: 'zz' + (++S.n), action: action, target: 'venue:' + id, created_at: iso(s), detail: detail || {} }); }
function leftAndBack(name, id, how, at) { var v = venueNamed(name); v.status = 'suspended'; v.suspended_reason = 'cancelled'; v.closed_at = iso(START - 40 * DAY); S.sub.ends = false;
  settle(vpbRestartSwitchOn(ENV, 'f1', id, how, how === 'joined' ? null : 'sub_1', how === 'joined' ? null : 'cus_1')); row('venue_restarted', id, at || START - 10 * DAY); }
two(); cancel(V2); backdate('venue_cancel_scheduled', START - 60 * DAY); leftAndBack('Second Pub', V2, 'joined');
check('(setup) the pub is back on, not cancelling', on(venueNamed('Second Pub')) && !venueNamed('Second Pub').cancel_at_period_end, venueNamed('Second Pub'));
cancel(V2); hook('invoice.paid', bill(START, 150));
check('one pub of a group: cancelled again this month, this month\'s bill paid: stays on', on(venueNamed('Second Pub')), venueNamed('Second Pub'));
one(100); cancel(V1); backdate('venue_cancel_scheduled', START - 60 * DAY); leftAndBack('Home Pub', V1, 'new_sub');
cancel(V1); hook('invoice.paid', bill(START, 100));
check('a single venue: the same, stays on', on(H()), H());
one(100); players(40); backdate('players_reduction_scheduled', START - 60 * DAY); leftAndBack('Home Pub', V1, 'new_sub'); S.sub.quantity = 100;
players(40); hook('invoice.paid', bill(START, 100));
check('a cut to 40 from before it left, cut to 40 again this month: the 100-player bill keeps the 100-player room', H().max_players === 100 && H().pending_players === 40, H());
two(); cancel(V2); backdate('venue_cancel_scheduled', START - 60 * DAY); venueNamed('Second Pub').cancel_at_period_end = false; row('venue_readded', V2, START - 10 * DAY);
cancel(V2); hook('invoice.paid', bill(START, 150));
check('added again from the Add a venue form: the old cancel is over too, stays on', on(venueNamed('Second Pub')), venueNamed('Second Pub'));
one(100); row('players_reduction_scheduled', V1, START - 60 * DAY, { from: 80, to: 40 }); row('plan_uplift_after_three_big_nights', V1, START - 20 * DAY, { from: 40, to: 100 });
players(40); hook('invoice.paid', bill(START, 100));
check('an old cut long since applied, the plan moved up, then cut to the same number: the room stays for the month paid', H().max_players === 100 && H().pending_players === 40, H());

section('M1. CAME BACK JUST AFTER THE PERIOD BEGAN, THEN CANCELLED OR CUT AGAIN (review R2-S1)');
two(); cancel(V2); backdate('venue_cancel_scheduled', START - 60 * DAY); leftAndBack('Second Pub', V2, 'joined', START + DAY);
cancel(V2); hook('invoice.paid', bill(START, 100));
check('one pub of a group restarted on day 1, cancelled again, the period\'s bill paid: stays on', on(venueNamed('Second Pub')), venueNamed('Second Pub'));
two(); cancel(V2); backdate('venue_cancel_scheduled', START - 60 * DAY); venueNamed('Second Pub').cancel_at_period_end = false; row('venue_readded', V2, START + DAY);
cancel(V2); hook('invoice.paid', bill(START, 100));
check('the same for a pub added again on day 1: stays on', on(venueNamed('Second Pub')), venueNamed('Second Pub'));
one(100); cancel(V1); backdate('venue_cancel_scheduled', START - 60 * DAY); leftAndBack('Home Pub', V1, 'new_sub', START + 5);
cancel(V1); hook('invoice.paid', bill(START, 100));
check('a single venue on a new plan, its first bill handled after a new cancel: stays on', on(H()), H());
one(100); players(40); backdate('players_reduction_scheduled', START - 60 * DAY); leftAndBack('Home Pub', V1, 'new_sub', START + 5); S.sub.quantity = 100;
players(40); hook('invoice.paid', bill(START, 100));
check('the same with a cut: the 100-player room it paid for stays, 40 waits', H().max_players === 100 && H().pending_players === 40, H());
hook('invoice.paid', bill(END, 40));
check('...and the next bill brings it to 40', H().max_players === 40 && H().pending_players === null, H());

section('M1. CHANGED AGAIN AFTER THE RENEWAL BILL WAS MADE (review R-S1)');
one(100); players(40); backdate('players_reduction_scheduled', START - DAY); players(39);
hook('invoice.paid', bill(START, 40));
check('billed 40, changed to 39 before paying: the room is the 40 that was billed, 39 waits for the next bill', H().max_players === 40 && H().pending_players === 39 && S.sub.quantity === 39, H());
hook('invoice.paid', bill(END, 39));
check('...and the next bill brings it to 39', H().max_players === 39 && H().pending_players === null, H());
one(100); players(40); backdate('players_reduction_scheduled', START - DAY); players(39);
hook('invoice.paid', bill(START, 100));
check('...but a bill made for 100 is not taken for the 40', H().max_players === 100 && H().pending_players === 39, H());
two(); cancel(V2); backdate('venue_cancel_scheduled', START - DAY); call('/account/cancel-venue', OWNER, { venue_id: V2, undo: true }); cancel(V2);
hook('invoice.paid', bill(START, 100));
check('a pub left off the bill, kept and cancelled again before it is paid: goes off, as billed', venueNamed('Second Pub').status === 'suspended', venueNamed('Second Pub'));

section('M1. THE LAST NIGHT IS NOT CUT SHORT BY A CLOSING BILL');
one(100); cancel(V1); hook('invoice.paid', bill(END, 100, { lines: { data: [{ type: 'invoiceitem', amount: 800, quantity: 4 }] } }));
check('a closing bill of extras that lands before Stripe says the subscription ended: the venue stays on', on(H()), H());
one(100); cancel(V1); S.sub.status = 'canceled';
hook('customer.subscription.deleted', { id: 'sub_1', customer: 'cus_1', status: 'canceled', cancel_at_period_end: true });
check('(setup) the subscription ends: the venue is on, marked for its last night', H().status === 'active' && H().suspended_reason === 'ending', H());
hook('invoice.paid', bill(END, 100));
check('a closing bill paid that evening leaves the last night running', H().status === 'active' && H().suspended_reason === 'ending', H());

section('M1. A PLAYER CUT BOOKED FOR THE NEXT RENEWAL');
one(100); S.sub.status = 'past_due'; r = players(40);
check('(setup) 100 to 40 is booked for the next renewal', r.status === 200 && r.body.applied === 'next_renewal' && H().max_players === 100 && H().pending_players === 40 && S.sub.quantity === 40, [r, H(), S.sub.quantity]);
S.sub.status = 'active'; hook('invoice.paid', bill(START, 100));
check('paying this month\'s 100-player bill keeps the 100-player room', H().max_players === 100 && H().pending_players === 40, H());
check('...and the next bill is still for 40', S.sub.quantity === 40, S.sub.quantity);
hook('invoice.paid', bill(END, 40));
check('the 40-player renewal brings the room to 40', H().max_players === 40 && H().pending_players === null, H());

section('M1. A CORRECTION STRIPE REFUSES IS WRITTEN DOWN AS REFUSED');
one(100); S.sub.quantity = 120; FAULT.write = 1;
hook('invoice.paid', bill(START, 120));
check('the renewal check could not fix the number: the trail says it failed, not that it was done', audit('quantity_reconcile_failed').length === 1 && !audit('quantity_reconciled').length && S.sub.quantity === 120, DB.vp_admin_audit);
hook('invoice.paid', bill(END, 120));
check('...and the next paid bill fixes it', audit('quantity_reconciled').length === 1 && S.sub.quantity === 100, S.sub.quantity);

section('M3. LOWERING PLAYERS WHEN STRIPE DOES NOT TAKE IT');
[['write', 'refuses the change (429)'], ['drop', 'drops the connection'], ['read', 'cannot be read']].forEach(function (f) {
  one(100); FAULT[f[0]] = 1; r = players(40);
  check('Stripe ' + f[1] + ': the owner is told nothing changed', r.status === 502 && /nothing has changed/.test(r.body.error || '') && !r.body.ok, r);
  check('...and nothing did: 100 here, 100 at Stripe, no cut booked', H().max_players === 100 && H().pending_players === null && S.sub.quantity === 100, [H(), S.sub.quantity]);
  check('...and HQ\'s trail has the failure and no cut', audit('players_change_failed').length === 1 && !audit('players_reduction_scheduled').length, DB.vp_admin_audit);
  r = players(40);
  check('...and trying again works', r.status === 200 && H().pending_players === 40 && S.sub.quantity === 40, [r, S.sub.quantity]);
});
one(100); FAULT.lost = 1; r = players(40);
check('Stripe did it but the answer was lost: read back, and confirmed', r.status === 200 && r.body.applied === 'next_renewal' && H().pending_players === 40 && S.sub.quantity === 40, [r, S.sub.quantity]);
one(100); FAULT.lost = 1; FAULT.blind = 1; r = players(40);
check('the answer was lost and Stripe cannot be read back: not called unchanged, and hello@ is told to compare the two', r.status === 502 && !/nothing has changed/.test(r.body.error || '') && H().pending_players === null && sent.some(function (m) { return /may not match Stripe/.test(m.subject || ''); }), [r, H(), sent.map(function (m) { return m.subject; })]);
one(100); FAULT.write = 1;
var realPatch = vpaPatch, patches = 0;
vpaPatch = async function (e, t, q, b) { if (t === 'vp_venues' && ++patches === 2) throw new Error('database blip'); return realPatch(e, t, q, b); };
r = players(40); vpaPatch = realPatch;
check('Stripe refuses AND the row cannot be put back: not called unchanged, and hello@ is told', r.status === 502 && !/nothing has changed/.test(r.body.error || '') && sent.some(function (m) { return /may not match Stripe/.test(m.subject || ''); }), [r, sent.map(function (m) { return m.subject; })]);
one(100, { plan: 'annual' }); FAULT.write = 1; r = players(40);
check('yearly: refused, the room stays at 100 and no credit is held', r.status === 502 && H().max_players === 100 && S.balance === 0 && !(DB.vp_billing_credits || []).length, [r, H(), S.balance]);
one(100, { stripe_subscription_id: null, stripe_customer_id: null, status: 'comp' }); r = players(40);
check('control: a free account with no subscription still lowers its number', r.status === 200 && H().pending_players === 40, r);
one(100); S.sub.status = 'canceled'; r = players(40);
check('control: an ended subscription bills nothing, so lowering still works as before', r.status === 200 && H().pending_players === 40, r);

section('M3. PUTTING THE NUMBER BACK');
one(100); players(40); FAULT.write = 1; r = players(100);
check('Stripe refuses: told nothing changed, and the cut is still booked on both sides', r.status === 502 && H().pending_players === 40 && S.sub.quantity === 40 && !audit('players_reduction_cancelled').length, [r, H(), S.sub.quantity]);
r = players(100);
check('...and trying again puts it back', r.status === 200 && r.body.applied === 'cancelled_reduction' && H().pending_players === null && S.sub.quantity === 100, [r, H(), S.sub.quantity]);

section('M3. THE ONE-HOUR UNDO');
var UNDO = Object.assign({}, ENV, { VPB_BILLING_RULES_3NOV: '1' });
function playersU(n) { return call('/account/players', OWNER, { venue_id: V1, players: n }, UNDO); }
one(100); r = playersU(160);
check('(setup) 60 players added, with the undo open', r.status === 200 && r.body.undo_hour === true && S.sub.quantity === 160 && liveItemCents() > 0, [r, S.sub.quantity]);
var owed = liveItemCents(); FAULT.write = 1; r = playersU(100);
check('Stripe refuses the number: nothing is undone, the charge and the 160 stay', r.status === 502 && H().max_players === 160 && H().pending_players === null && S.sub.quantity === 160 && liveItemCents() === owed, [r, H(), S.sub.quantity]);
r = playersU(100);
check('...and trying again undoes it: charge gone, 100 on both sides', r.status === 200 && r.body.applied === 'undone' && H().max_players === 100 && H().pending_players === null && S.sub.quantity === 100 && liveItemCents() === 0, [r, H(), S.sub.quantity]);

print('');
if (bad) throw new Error('billing musts: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
