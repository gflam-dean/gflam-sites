/* KEEP THE BASICS, THE REAL PLAN (Dean, 21 Dec 2026, builds INBOX 1310 (b): "YES, build it"; $10 a month, INBOX 133 to 135).

   RUN, not read. The shipped billing Worker is evaluated in this process with a fake Stripe and a fake PostgREST behind
   fetch, so its own vpbSubItem, vpbStripePost, vpaPatch, vpaInsert and vpaSelect are what run; only the sign-in
   (vpbRequireOwner) and the help desk insert are stood in. The game Worker runs in a second realm on its own rig
   (tools/rig-game-worker.js), because the two Workers cannot share one global scope.

     1. switch OFF: the cancel screen answers byte for byte what it always did (the old answer is built from the same
        vpaCancelScreen), no Stripe call is made, /account/keep-plan refuses, the game Worker holds nothing
     2. switch ON, a one-venue monthly account: the cancel screen offers the plan change with its date; accepting moves the
        ONE subscription item to the $10 price with no proration and nothing cancelled, keyed once per period; the venue's
        basics_from is the paid period's end; one audit row; one HQ note
     3. replay: a second tap (or tab) sends nothing to Stripe and says "already"; a lost basics_from is healed from the
        subscription's own record; two racing taps send the SAME key and params
     4. fail closed: Stripe refusing the change, the price being wrong ($10 a player, not flat, inactive, GST quoted
        differently), Stripe unreadable: nothing written, the venue told to try again, never cancelled
     5. who: a manager (not the owner) is refused; a venue not on the account is refused
     6. not one this switches by itself (free month, card trial, yearly, a group, a discount, already cancelling, cancelled,
        held credit, Doutta Galla): today's HQ request, nothing in billing
     7. after the switch: adding players or a venue is refused before anything is charged; the per-player rate is never
        read off the $10 price; the billing summary says $10
     8. the game Worker: with basics_from passed, trivia, musical bingo and bingo do not start; a raffle does; before the
        date, or with the switch off, nothing is held
     9. the billing page posts /account/keep-plan only for mode 'plan', and the request otherwise

   Run from the repo root:  jsc tools/test-keep-basics-21dec.js */
var SRC = 'venueplay-backend/worker/venueplay-api-FULL.js';
var src = readFile(SRC)
  .replace(/^export default/m, 'var _d =')
  .replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '')
  .replace(/^export\s*\{[^}]*\}\s*;?/mg, '');
var console = { log: function () {}, warn: function () {}, error: function () {} };
if (typeof AbortController === 'undefined') { AbortController = function () { this.signal = {}; }; AbortController.prototype.abort = function () {}; }
if (typeof setTimeout === 'undefined') { setTimeout = function () { return 0; }; }
if (typeof clearTimeout === 'undefined') { clearTimeout = function () {}; }
(0, eval)(src);

var ran = 0, fails = 0;
function check(name, ok, saw) {
  ran++;
  if (ok) print('  ok   ' + name);
  else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 500))); }
}
function clone(x) { return JSON.parse(JSON.stringify(x)); }

/* ---------------- the fake world ---------------- */
var NOW_S = Math.floor(Date.now() / 1000);
var PERIOD_END = NOW_S + 12 * 86400;
var KEEP_ID = 'price_keep_basics_test', OLD_ID = 'price_standard_monthly_test';
var ENV, SUB, PRICE, DB, STRIPE, IDEM, MODE, TICKETS, OWNER;
function world(opt) {
  opt = opt || {};
  ENV = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_KEY: 'x', STRIPE_SECRET_KEY: 'k',
          STRIPE_PRICE_MONTHLY: 'price_founding_monthly_test', STRIPE_PRICE_STANDARD_MONTHLY: OLD_ID, STRIPE_PRICE_KEEP_BASICS: KEEP_ID };
  if (opt.on !== false) ENV.VPB_KEEP_PLAN = '1';
  if (opt.noPrice) delete ENV.STRIPE_PRICE_KEEP_BASICS;
  SUB = { id: 'sub_1', object: 'subscription', status: 'active', customer: 'cus_1', cancel_at_period_end: false, cancel_at: null,
          current_period_start: PERIOD_END - 31 * 86400, current_period_end: PERIOD_END, billing_cycle_anchor: PERIOD_END - 31 * 86400,
          discounts: [], schedule: null, metadata: {},
          items: { data: [{ id: 'si_1', quantity: 80, price: { id: OLD_ID, unit_amount: 300, currency: 'aud', tax_behavior: 'inclusive',
                                                              recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' } } }] } };
  PRICE = { id: KEEP_ID, object: 'price', active: true, currency: 'aud', billing_scheme: 'per_unit', unit_amount: 1000, tax_behavior: 'inclusive',
            recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' }, transform_quantity: { divide_by: 100000, round: 'up' } };
  DB = { vp_venues: [{ id: 'v1', name: 'The Royal Hotel', founding_id: 'acct_1', status: 'active', suspended_reason: null, cancel_at_period_end: false,
                       max_players: 80, pending_players: null, postcode: '4220', timezone: 'Australia/Brisbane', basics_from: null }],
         vp_billing_credits: [], vp_help_tickets: [], vp_admin_audit: [] };
  STRIPE = []; IDEM = {}; MODE = {}; TICKETS = [];
  OWNER = { account: { id: 'acct_1', plan: 'monthly', status: 'card_on_file', stripe_subscription_id: 'sub_1', stripe_customer_id: 'cus_1',
                       contact_name: 'Jo', contact_email: 'jo@royal.test' },
            owner: true, perms: null, adminActor: null, authUserId: 'user_1' };
}
function rest(url, opts) {
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(url), t = m[1], method = (opts && opts.method) || 'GET';
  var q = {}; (m[2] || '').split('&').filter(Boolean).forEach(function (kv) { var i = kv.indexOf('='); q[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); });
  if (MODE['db:' + t + ':' + method]) return resp(503, 'down');
  var rows = (DB[t] || (DB[t] = [])).filter(function (r) {
    for (var k in q) { if (['select', 'limit', 'order', 'offset'].indexOf(k) !== -1) continue;
      var e = /^eq\.(.*)$/.exec(q[k]); if (e && String(r[k]) !== e[1]) return false; }
    return true; });
  if (method === 'GET') return resp(200, clone(rows));
  if (method === 'PATCH') { var b = JSON.parse(opts.body); rows.forEach(function (r) { for (var k in b) r[k] = b[k]; }); return resp(204, ''); }
  if (method === 'POST') { var nb = JSON.parse(opts.body); (Array.isArray(nb) ? nb : [nb]).forEach(function (r) { DB[t].push(r); }); return resp(201, []); }
  return resp(200, []);
}
function resp(status, body) { return { ok: status >= 200 && status < 300, status: status,
  json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }; }
fetch = function (url, opts) {
  url = String(url); opts = opts || {};
  var method = opts.method || 'GET';
  if (url.indexOf('api.stripe.com') !== -1) {
    var path = url.replace('https://api.stripe.com/v1/', '');
    var idem = opts.headers && opts.headers['Idempotency-Key'];
    STRIPE.push({ method: method, path: path, body: String(opts.body || ''), idem: idem || null });
    if (MODE.stripeDown) return Promise.resolve(resp(500, { error: { message: 'down' } }));
    if (method === 'GET' && /^subscriptions\/sub_1/.test(path)) return Promise.resolve(resp(200, clone(SUB)));
    if (method === 'GET' && path.indexOf('prices/') === 0) return Promise.resolve(resp(200, clone(PRICE)));
    if (method === 'POST' && path === 'subscriptions/sub_1') {
      if (idem && IDEM[idem]) return Promise.resolve(resp(200, clone(IDEM[idem])));
      if (MODE.stripeRefuse) return Promise.resolve(resp(402, { error: { message: 'Your card was declined.' } }));
      var p = new URLSearchParams(opts.body);
      if (MODE.stripeOdd) return Promise.resolve(resp(200, clone(SUB)));   // an answer with the old price on it
      SUB.items.data[0].price = clone(PRICE); SUB.items.data[0].quantity = +p.get('items[0][quantity]');
      if (p.get('metadata[vp_keep_basics_from]')) SUB.metadata.vp_keep_basics_from = p.get('metadata[vp_keep_basics_from]');
      var out = clone(SUB); if (idem) IDEM[idem] = out;
      return Promise.resolve(resp(200, out));
    }
    if (method === 'GET' && path.indexOf('customers/') === 0) return Promise.resolve(resp(200, { id: 'cus_1', balance: 0 }));
    return Promise.resolve(resp(200, {}));
  }
  if (url.indexOf('/rest/v1/') !== -1) return Promise.resolve(rest(url, opts));
  return Promise.resolve(resp(200, {}));
};
if (typeof URLSearchParams === 'undefined') {
  URLSearchParams = function (s) {
    var self = this; this._k = [];
    if (typeof s === 'string') s.split('&').filter(Boolean).forEach(function (kv) { var i = kv.indexOf('='); self._k.push([decodeURIComponent(kv.slice(0, i).replace(/\+/g, ' ')), decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' '))]); });
  };
  URLSearchParams.prototype.set = function (k, v) { this._k = this._k.filter(function (x) { return x[0] !== k; }); this._k.push([k, String(v)]); };
  URLSearchParams.prototype.get = function (k) { var h = this._k.filter(function (x) { return x[0] === k; })[0]; return h ? h[1] : null; };
  URLSearchParams.prototype.toString = function () { return this._k.map(function (x) { return encodeURIComponent(x[0]) + '=' + encodeURIComponent(x[1]); }).join('&'); };
}
vpbRequireOwner = function () {
  var o = clone(OWNER);
  o.venues = DB.vp_venues.filter(function (v) { return v.founding_id === 'acct_1'; }).map(function (v) { var c = clone(v); delete c.basics_from; return c; });
  return Promise.resolve(o);
};
helpInsertTicket = function (env, t) { TICKETS.push(t); DB.vp_help_tickets.push({ id: 't' + TICKETS.length, venue_id: t.venue_id, subject: t.title }); return Promise.resolve({ ticket_no: TICKETS.length }); };
helpAnnounce = function () { return Promise.resolve(); };

function call(fn, body) {
  var req = { method: 'POST', headers: { get: function () { return null; } },
              json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(JSON.stringify(body)); } };
  var out = null;
  fn(req, ENV, function (b, status) { return { body: b, status: status || 200 }; })
    .then(function (r) { out = r; }, function (e) { out = { body: { error: 'THREW ' + e }, status: 0 }; });
  for (var i = 0; i < 200 && !out; i++) drainMicrotasks();
  return out;
}
function posts() { return STRIPE.filter(function (c) { return c.method === 'POST'; }); }
function audits(a) { return DB.vp_admin_audit.filter(function (x) { return x.action === a; }); }
function V() { return DB.vp_venues[0]; }
function nothingMoved(r, label) {
  check(label + ': no change sent to Stripe', posts().length === 0 || (MODE.stripeRefuse && SUB.items.data[0].price.id === OLD_ID), STRIPE);
  check(label + ': the subscription keeps its own price', SUB.items.data[0].price.id === OLD_ID, SUB.items.data[0].price.id);
  check(label + ': never cancelled, no start date written', V().cancel_at_period_end === false && V().basics_from === null && SUB.cancel_at_period_end === false, V());
  check(label + ': no keep_plan_started audit', audits('keep_plan_started').length === 0, DB.vp_admin_audit);
}

/* ---------------- 1. switch off ---------------- */
print('1. switch off: exactly as today');
world({ on: false });
var sc0 = call(vpbCancelScreen, { venue_id: 'v1' });
var oldAnswer = null;
vpaCancelScreen(ENV, OWNER && clone(DB.vp_venues[0])).then(function (x) { oldAnswer = Object.assign({ ok: true }, x); });
for (var i0 = 0; i0 < 100 && !oldAnswer; i0++) drainMicrotasks();
check('the cancel screen answer is byte for byte the old one', sc0 && sc0.status === 200 && JSON.stringify(sc0.body) === JSON.stringify(oldAnswer), [sc0, oldAnswer]);
check('it is still the request, with Dean\'s words', sc0.body.keep_plan && sc0.body.keep_plan.mode === 'request' && sc0.body.keep_plan.plan_switch === false
      && sc0.body.keep_plan.title === 'Keep the basics for $10 a month' && !('note' in sc0.body.keep_plan), sc0.body.keep_plan);
check('opening it asks Stripe nothing', STRIPE.length === 0, STRIPE);
var kp0 = call(vpbKeepPlan, { venue_id: 'v1' });
check('/account/keep-plan refuses by itself while off (and is not a route)', kp0.status === 404 && STRIPE.length === 0 && TICKETS.length === 0, kp0);
var kr0 = call(vpbKeepRequest, { venue_id: 'v1', reason: 'expensive' });
check('the old request still works, untouched', kr0.status === 200 && kr0.body.ok && TICKETS.length === 1 && TICKETS[0].title === 'Keep the basics' && STRIPE.length === 0, kr0);
world({ on: false, noPrice: false });
var setp0 = call(vpbSetPlayers, { venue_id: 'v1', players: 90, preview: true });
check('with the switch off, a players preview still reaches Stripe as before (no new refusal)', setp0 && setp0.body && !/Keep the basics/.test(JSON.stringify(setp0.body)), setp0);

/* ---------------- 2. switch on: the plan change ---------------- */
print('2. switch on, one venue, monthly: the plan changes');
world();
var sc1 = call(vpbCancelScreen, { venue_id: 'v1' });
check('the cancel screen offers the plan change, with the date it starts', sc1.status === 200 && sc1.body.keep_plan && sc1.body.keep_plan.mode === 'plan'
      && /^Everything stays as it is until \d+ [A-Z][a-z]+ \d{4}\. Then trivia, musical bingo and bingo switch off/.test(sc1.body.keep_plan.note)
      && sc1.body.keep_plan.title === 'Keep the basics for $10 a month', sc1.body.keep_plan);
check('opening the screen changes nothing', posts().length === 0 && SUB.items.data[0].price.id === OLD_ID, STRIPE);
STRIPE = [];
var kp1 = call(vpbKeepPlan, { venue_id: 'v1', reason: 'expensive', reason_detail: 'Quiet winter' });
check('accepted: ok, mode plan, with the words and the date', kp1.status === 200 && kp1.body.ok && kp1.body.mode === 'plan'
      && /^Done\. The Royal Hotel stays as it is until .+, then moves to Keep the basics at \$10 a month\..*Nothing has been cancelled\.$/.test(kp1.body.text), kp1);
var p1 = posts();
check('exactly one change sent to Stripe, on the subscription', p1.length === 1 && p1[0].path === 'subscriptions/sub_1', p1);
var pb = new URLSearchParams(p1[0] ? p1[0].body : '');
check('the ONE item moves to the $10 price, its quantity untouched', pb.get('items[0][id]') === 'si_1' && pb.get('items[0][price]') === KEEP_ID && pb.get('items[0][quantity]') === '80', p1[0] && p1[0].body);
check('no proration: the paid period stands, the next bill is $10', pb.get('proration_behavior') === 'none', p1[0] && p1[0].body);
check('nothing is cancelled: cancel_at_period_end false on Stripe and the venue', pb.get('cancel_at_period_end') === 'false' && V().cancel_at_period_end === false && V().status === 'active', V());
check('keyed once per subscription, item and period', p1[0] && p1[0].idem === 'vp-keep-basics:sub_1:si_1:' + PERIOD_END, p1[0] && p1[0].idem);
check('the price was read and checked before the change', STRIPE.some(function (c) { return c.method === 'GET' && c.path === 'prices/' + KEEP_ID; })
      && STRIPE.indexOf(STRIPE.filter(function (c) { return c.path === 'prices/' + KEEP_ID; })[0]) < STRIPE.indexOf(p1[0]), STRIPE);
check('basics_from is the end of the paid period', V().basics_from === new Date(PERIOD_END * 1000).toISOString(), V().basics_from);
var au = audits('keep_plan_started');
check('one audit row, with their reason and note', au.length === 1 && au[0].target === 'venue:v1' && au[0].detail.reason === 'expensive'
      && au[0].detail.reason_detail === 'Quiet winter' && au[0].detail.old_price === OLD_ID && au[0].actor_label === 'owner', au);
check('one HQ FYI note, normal priority, nothing to do', TICKETS.length === 1 && /^Keep the basics from \d{4}-\d\d-\d\d \[v1\]$/.test(TICKETS[0].title)
      && TICKETS[0].priority === 'normal' && /^FYI: The Royal Hotel chose Keep the basics/.test(TICKETS[0].message), TICKETS);
check('no email to the venue (the cancel emails say cancelled; this is not one)', !STRIPE.some(function (c) { return /resend/.test(c.path); }), null);

/* ---------------- 3. replay ---------------- */
print('3. replay: a second tap, a second tab, a lost write');
STRIPE = [];
var kp2 = call(vpbKeepPlan, { venue_id: 'v1' });
check('a second tap: ok, already, and NOTHING sent to Stripe', kp2.status === 200 && kp2.body.already === true && posts().length === 0
      && kp2.body.text === 'The Royal Hotel is already on Keep the basics. Nothing else has changed.', [kp2, posts()]);
check('no second audit row and no second note', audits('keep_plan_started').length === 1 && TICKETS.length === 1, TICKETS);
var sc2 = call(vpbCancelScreen, { venue_id: 'v1' });
check('the cancel screen offers no keep button to a venue already on it', sc2.status === 200 && sc2.body.keep_plan === null, sc2.body);
V().basics_from = null;
var kp3 = call(vpbKeepPlan, { venue_id: 'v1' });
check('a lost basics_from is put back from the subscription\'s own record, nothing sent to Stripe', kp3.body.already === true
      && V().basics_from === new Date(PERIOD_END * 1000).toISOString() && posts().length === 0, V().basics_from);
/* two tabs racing: both pass the check before either has moved the price */
world();
var realCheck = vpbKeepBasicsCheck, firstCk = null;
vpbKeepBasicsCheck = function (env, o, venue) { return realCheck(env, o, venue).then(function (c) { if (!firstCk) firstCk = c; return firstCk; }); };
call(vpbKeepPlan, { venue_id: 'v1' }); var race2 = call(vpbKeepPlan, { venue_id: 'v1' });
vpbKeepBasicsCheck = realCheck;
var rp = posts();
check('two racing tabs send the SAME key and params, so Stripe makes one change', rp.length === 2 && rp[0].idem === rp[1].idem && rp[0].body === rp[1].body
      && race2.body.ok && SUB.items.data[0].price.id === KEEP_ID, rp);
check('the racing tabs leave one HQ note (deduped by title)', TICKETS.length === 1, TICKETS.length);

/* ---------------- 4. fail closed ---------------- */
print('4. fail closed');
world(); MODE.stripeRefuse = true;
var f1 = call(vpbKeepPlan, { venue_id: 'v1' });
check('Stripe refuses: 502, told nothing changed and nothing cancelled', f1.status === 502 && /nothing has changed and nothing has been cancelled/.test(f1.body.error), f1);
nothingMoved(f1, 'Stripe refuses');
world(); MODE.stripeOdd = true;
var f1b = call(vpbKeepPlan, { venue_id: 'v1' });
check('Stripe answers without the new price: told it is being checked, HQ told urgently, nothing written', f1b.status === 502 && /could not confirm/.test(f1b.body.error)
      && V().basics_from === null && TICKETS.some(function (t) { return t.priority === 'urgent' && /check the subscription/.test(t.title); }), [f1b, TICKETS]);
[['a $10 a PLAYER price (no package)', function () { delete PRICE.transform_quantity; }],
 ['a package too small to cover a venue', function () { PRICE.transform_quantity.divide_by = 50; }],
 ['the wrong amount', function () { PRICE.unit_amount = 1100; }],
 ['an inactive price', function () { PRICE.active = false; }],
 ['a yearly price', function () { PRICE.recurring.interval = 'year'; }],
 ['GST quoted differently from the old price', function () { PRICE.tax_behavior = 'exclusive'; }],
 ['another currency', function () { PRICE.currency = 'usd'; }]].forEach(function (c) {
  world(); c[1]();
  var r = call(vpbKeepPlan, { venue_id: 'v1' });
  check(c[0] + ': refused, 502, nothing sent', r.status === 502 && posts().length === 0 && V().basics_from === null
        && TICKETS.some(function (t) { return t.priority === 'urgent' && /price is not right/.test(t.title); }), [r, posts()]);
});
world(); MODE.stripeDown = true;
var f3 = call(vpbKeepPlan, { venue_id: 'v1' });
check('Stripe unreadable: today\'s HQ request instead, nothing changed', f3.status === 200 && f3.body.mode === 'request' && TICKETS.length === 1 && TICKETS[0].title === 'Keep the basics'
      && V().basics_from === null && SUB.items.data[0].price.id === OLD_ID, f3);
world(); MODE['db:vp_venues:PATCH'] = true;
var f4 = call(vpbKeepPlan, { venue_id: 'v1' });
check('the start date cannot be written: the venue is told done (the bill is right), HQ told urgently to set it by hand',
      f4.status === 200 && f4.body.ok && TICKETS.some(function (t) { return t.priority === 'urgent' && /set basics_from by hand/.test(t.title); }), [f4, TICKETS]);

/* ---------------- 5. who ---------------- */
print('5. who');
world(); OWNER.owner = false; OWNER.perms = { billing: true };
var w1 = call(vpbKeepPlan, { venue_id: 'v1' });
check('a manager, not the owner: 403, nothing sent', w1.status === 403 && STRIPE.length === 0, w1);
world();
var w2 = call(vpbKeepPlan, { venue_id: 'v-other' });
check('a venue not on the account: 403, nothing sent', w2.status === 403 && STRIPE.length === 0, w2);

/* ---------------- 6. the ones a person sets up ---------------- */
print('6. not one this switches by itself: today\'s HQ request');
[['the free month (no card yet)', function () { OWNER.account.stripe_subscription_id = null; OWNER.account.status = 'trial'; }],
 ['a card trial (free month with a card)', function () { SUB.status = 'trialing'; }],
 ['a yearly account', function () { OWNER.account.plan = 'annual'; }],
 ['a group (another venue still billed)', function () { DB.vp_venues.push({ id: 'v2', name: 'Second', founding_id: 'acct_1', status: 'active', cancel_at_period_end: false, max_players: 40, pending_players: null }); }],
 ['a discount on the subscription', function () { SUB.discounts = [{ id: 'di_1' }]; }],
 ['a venue already cancelling', function () { DB.vp_venues[0].cancel_at_period_end = true; }],
 ['a venue already cancelled (switched off)', function () { DB.vp_venues[0].status = 'suspended'; DB.vp_venues[0].suspended_reason = 'cancelled'; }],
 ['a failed card (past due)', function () { SUB.status = 'past_due'; }],
 ['a pending schedule on the subscription', function () { SUB.schedule = 'sub_sched_1'; }],
 ['held credit on the account', function () { DB.vp_billing_credits.push({ id: 'c1', payer_type: 'founding', payer_id: 'acct_1', status: 'held', cents: 500 }); }],
 ['Doutta Galla Bowls Club (Dean\'s exception)', function () { DB.vp_venues[0].name = 'Doutta Galla Bowls Club'; }],
 ['the price not set up yet', function () { delete ENV.STRIPE_PRICE_KEEP_BASICS; }]].forEach(function (c) {
  world(); c[1]();
  var sc = call(vpbCancelScreen, { venue_id: 'v1' });
  check(c[0] + ': the screen keeps the request', sc.status === 200 && sc.body.keep_plan && sc.body.keep_plan.mode === 'request' && !sc.body.keep_plan.note, sc.body.keep_plan);
  STRIPE = [];
  var r = call(vpbKeepPlan, { venue_id: 'v1', reason: 'pausing' });
  check(c[0] + ': a tap sends HQ the request, nothing in billing', r.status === 200 && r.body.mode === 'request' && TICKETS.length === 1 && TICKETS[0].title === 'Keep the basics'
        && posts().length === 0 && V().basics_from == null && audits('keep_plan_requested').length === 1, [r, posts()]);
});

/* ---------------- 7. after the switch ---------------- */
print('7. on Keep the basics: no per-player money');
world(); call(vpbKeepPlan, { venue_id: 'v1' }); STRIPE = [];
var sp = call(vpbSetPlayers, { venue_id: 'v1', players: 120 });
check('adding players is refused (409) before anything is written or charged', sp.status === 409 && /Keep the basics at \$10 a month/.test(sp.body.error)
      && /07 5228 3667/.test(sp.body.error) && posts().length === 0 && V().max_players === 80, [sp, posts()]);
var av = call(vpbAddVenue, { name: 'New Pub', players: 30 });
check('adding a venue is refused (409), nothing made or charged', av.status === 409 && /Keep the basics/.test(av.body.error) && posts().length === 0 && DB.vp_venues.length === 1, av);
check('the per-player rate is never read off the $10 price (strict rate refuses)', vpbRateStrict(ENV, KEEP_ID, 'monthly') === null && vpbRateStrict(ENV, OLD_ID, 'monthly') === 3.00);
var sm = call(vpbAccountSummary, {});
check('the billing summary says Keep the basics, $10 a month, whatever the players', sm.status === 200 && sm.body.keep_basics && sm.body.keep_basics.words === 'Keep the basics'
      && sm.body.monthly_total === '$10.00' && sm.body.next_charge_amount === '$10.00' && sm.body.venues[0].monthly === '$10.00', sm.body);
world();
var sm0 = call(vpbAccountSummary, {});
var sm0b = JSON.parse(JSON.stringify(sm0.body));   // as the Worker sends it
check('any other account: no keep_basics in the summary, figures as before', sm0.status === 200 && !('keep_basics' in sm0b) && sm0b.monthly_total === '$240.00', sm0b && [sm0b.keep_basics, sm0b.monthly_total]);

/* ---------------- 8. the game Worker ---------------- */
print('8. the game Worker: trivia, musical bingo and bingo off from basics_from');
var R = $262.createRealm();
R.evalScript("load('tools/rig-game-worker.js');");
var G = R.global;
var SESS = '33333333-3333-4333-8333-333333333333';
function gworld(on, basicsFrom) {
  G.ENV.VPB_KEEP_PLAN = on ? '1' : undefined;
  G.DB = { vp_venues: [{ id: G.VENUE, name: 'The Royal Hotel', slug: 'the-royal', status: 'active', weekly_limit_off: true, basics_from: basicsFrom,
                          last_trivia_at: null, last_musical_at: null }],
           vp_sessions: [{ id: SESS, venue_id: G.VENUE, status: 'lobby', opened_at: new Date(G.NOWMS - 600000).toISOString() }],
           vp_games: [], vp_players: [], vp_admin_audit: [], vp_venue_settings: [] };
}
function grun(fn, body) {
  G.BODY = body; var out = null;
  fn({ method: 'POST', url: 'https://g.test/x', headers: { get: function () { return 'Bearer x'; } } }, G.ENV, G.json)
    .then(function (r) { out = r; }, function (e) { out = { status: e.status || 500, body: { error: String(e.message || e) } }; });
  for (var i = 0; i < 400 && !out; i++) drainMicrotasks();
  return out || { status: 0, body: {} };
}
var PAST = new Date(G.NOWMS - 3600000).toISOString(), FUTURE = new Date(G.NOWMS + 86400000).toISOString();
function held(r) { return r && r.status === 403 && r.body && r.body.code === 'keep_basics'; }
[['trivia', 'trivia'], ['musical bingo', 'musical']].forEach(function (f) {
  gworld(true, PAST);
  var r = grun(G.handleHostGame, { session_id: SESS, format: f[1] });
  check(f[0] + ': on Keep the basics, refused with the plain words', held(r) && /trivia, musical bingo and bingo are switched off/.test(r.body.error) && /Call us on 07 5228 3667, Monday to Friday/.test(r.body.error), r);
  gworld(true, FUTURE);
  check(f[0] + ': before the paid period ends, not held', !held(grun(G.handleHostGame, { session_id: SESS, format: f[1] })));
  gworld(false, PAST);
  check(f[0] + ': switch off, not held (and nothing read for it)', !held(grun(G.handleHostGame, { session_id: SESS, format: f[1] })));
});
gworld(true, PAST);
check('a raffle still starts on Keep the basics', !held(grun(G.handleHostGame, { session_id: SESS, format: 'raffle' })));
gworld(true, null);
check('a venue on the full plan: not held', !held(grun(G.handleHostGame, { session_id: SESS, format: 'trivia' })));
gworld(true, PAST);
var gb = grun(G.handleBingoDrawStartForVenue, { venue_id: G.VENUE });
check('bingo: on Keep the basics, refused', held(gb), gb);
gworld(true, FUTURE);
check('bingo: before the date, not held', !held(grun(G.handleBingoDrawStartForVenue, { venue_id: G.VENUE })));
gworld(true, PAST);
var outsider = 0; G.requireStaff = async function () { outsider++; var e = new Error('Not authorised'); e.status = 403; throw e; };
var gb2 = grun(G.handleBingoDrawStartForVenue, { venue_id: G.VENUE });
check('bingo: a stranger is refused by the staff check first, learning nothing of the plan', outsider === 1 && !held(gb2) && gb2.status === 403, gb2);
/* The Worker's const is not visible out here, so read the same literal from the same file. */
var BILLING_GAMES_OFF = (0, eval)(/\n  games_off: (\[[^\]]*\]),/.exec(src)[1]);
gworld(true, PAST);
var heldKinds = ['trivia', 'musical_bingo', 'bingo', 'raffle', 'members_draw'].filter(function (k) {
  var o = null; G.venueKeepBasicsHold(G.ENV, G.VENUE, k).then(function (x) { o = { r: x }; });
  for (var i = 0; i < 100 && !o; i++) drainMicrotasks();
  return o && o.r && o.r.code === 'keep_basics';
});
check('the game Worker holds exactly the billing Worker\'s list of games switched off', JSON.stringify(heldKinds) === JSON.stringify(BILLING_GAMES_OFF), [heldKinds, BILLING_GAMES_OFF]);

/* ---------------- 9. the billing page ---------------- */
print('9. the billing page');
var PAGE = readFile('venueplay/app/billing.html');
var a = PAGE.indexOf('mainBtn.addEventListener("click"'), b = PAGE.indexOf('function close()', a);
var CLICK = PAGE.slice(a, b);
function runClick(screen) {
  var posted = [], msgs = [];
  var api = function (path, body) { posted.push([path, body]); return { then: function (f) { f({ ok: true, text: 'T' }); } }; };
  var mainBtn = { attrs: { 'data-do': 'keep' }, getAttribute: function (k) { return this.attrs[k]; }, addEventListener: function (e, f) { this.fn = f; } };
  var w = { querySelector: function () { return { value: '' }; } };
  new Function('mainBtn', 'SCREEN', 'api', 'v', 'pick', 'more', 'close', 'showMsg', 'load', 'SUPPORT_HOURS_LINE', 'w',
    CLICK)(mainBtn, screen, api, { id: 'v1', name: 'The Royal' }, { value: 'expensive' }, { value: ' Quiet ' }, function () {}, function (t) { msgs.push(t); }, function () {}, '', w);
  mainBtn.fn();
  return { posted: posted, msgs: msgs };
}
var cp = runClick({ keep_plan: { mode: 'plan' } });
check('mode plan: the button posts /account/keep-plan with their reason and note, and shows the Worker\'s words',
      cp.posted.length === 1 && cp.posted[0][0] === '/account/keep-plan' && cp.posted[0][1].reason === 'expensive' && cp.posted[0][1].reason_detail === 'Quiet' && cp.msgs[0] === 'T', cp);
var cr = runClick({ keep_plan: { mode: 'request' } });
check('mode request: the button posts the old /account/keep-request', cr.posted.length === 1 && cr.posted[0][0] === '/account/keep-request', cr);

if (fails) { print('\n' + (ran - fails) + ' of ' + ran + ' checks passed'); throw new Error(fails + ' keep-the-basics check(s) failed'); }
print('\nALL ' + ran + ' CHECKS PASSED');
