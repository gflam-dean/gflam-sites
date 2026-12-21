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
/* A FIXED period end (never from the clock): Wednesday 15 January 2031, 10:19am Brisbane, a checkout-time anchor. The venue
   keeps Wednesday night and the games stop at 3am Thursday 16 January, Brisbane (17:00Z on the 15th). */
var PERIOD_END = Date.parse('2031-01-15T00:19:00Z') / 1000;
var FROM_ISO = '2031-01-15T17:00:00.000Z';
var OLD_PRICE;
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
  OLD_PRICE = clone(SUB.items.data[0].price);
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
  /* Migration 271 not run: any request naming basics_from is refused, as PostgREST refuses an unknown column. */
  if (MODE.noColumn && t === 'vp_venues' && (/basics_from/.test(m[2] || '') || /basics_from/.test(String((opts && opts.body) || ''))))
    return resp(400, { code: '42703', message: 'column vp_venues.basics_from does not exist' });
  var rows = (DB[t] || (DB[t] = [])).filter(function (r) {
    for (var k in q) { if (['select', 'limit', 'order', 'offset'].indexOf(k) !== -1) continue;
      if (q[k] === 'not.is.null') { if (r[k] == null) return false; continue; }
      var e = /^eq\.(.*)$/.exec(q[k]); if (e && String(r[k]) !== e[1]) return false; }
    return true; });
  if (method === 'GET') return resp(200, clone(rows));
  if (method === 'PATCH') { var b = JSON.parse(opts.body); rows.forEach(function (r) { for (var k in b) r[k] = b[k]; });
    return /representation/.test(String((opts.headers || {}).Prefer || '')) ? resp(200, clone(rows)) : resp(204, ''); }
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
      var undo = p.get('items[0][price]') === OLD_ID;
      if (undo && MODE.undoRefuse) return Promise.resolve(resp(500, { error: { message: 'down' } }));
      if (MODE.stripeOdd) return Promise.resolve(resp(200, clone(SUB)));   // an answer with the old price on it
      SUB.items.data[0].price = clone(undo ? OLD_PRICE : PRICE); SUB.items.data[0].quantity = +p.get('items[0][quantity]');
      var mf = p.get('metadata[vp_keep_basics_from]');
      if (mf) SUB.metadata.vp_keep_basics_from = mf; else if (mf === '') delete SUB.metadata.vp_keep_basics_from;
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
check('basics_from is 3am on the venue\'s own clock AFTER its last night (Wednesday 10:19am end: 3am Thursday), not the period end', V().basics_from === FROM_ISO, V().basics_from);
check('the words name that same last night: "until 15 January 2031"', kp1.body.last_night === '15 January 2031' && kp1.body.from === FROM_ISO
      && /stays as it is until 15 January 2031,/.test(kp1.body.text), kp1.body);
check('Stripe keeps the same instant as its record (the heal reads it)', SUB.metadata.vp_keep_basics_from === String(Date.parse(FROM_ISO) / 1000), SUB.metadata);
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
      && V().basics_from === FROM_ISO && posts().length === 0, V().basics_from);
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
world(); MODE.noColumn = true;
var f5s = call(vpbCancelScreen, { venue_id: 'v1' });
check('migration 271 not run: the screen keeps the request', f5s.status === 200 && f5s.body.keep_plan && f5s.body.keep_plan.mode === 'request', f5s.body);
var f5 = call(vpbKeepPlan, { venue_id: 'v1' });
check('migration 271 not run: a tap sends HQ the request and NOTHING to Stripe (the price never moves without the hold)', f5.status === 200 && f5.body.mode === 'request'
      && posts().length === 0 && SUB.items.data[0].price.id === OLD_ID && TICKETS.length === 1 && TICKETS[0].title === 'Keep the basics', [f5, posts()]);
world(); MODE['db:vp_venues:GET'] = true;
var f6 = call(vpbKeepPlan, { venue_id: 'v1' });
check('the venue row cannot be read: the request, nothing to Stripe', f6.body.mode === 'request' && posts().length === 0, [f6, posts()]);
world(); MODE['db:vp_venues:PATCH'] = true;
var f4 = call(vpbKeepPlan, { venue_id: 'v1' });
var f4p = posts();
check('the hold cannot be written after the price moved: the price is PUT BACK (keyed undo) and the venue told nothing changed',
      f4.status === 502 && /nothing has changed and nothing has been cancelled/.test(f4.body.error) && SUB.items.data[0].price.id === OLD_ID
      && f4p.length === 2 && f4p[1].idem === f4p[0].idem + ':undo' && new URLSearchParams(f4p[1].body).get('items[0][price]') === OLD_ID
      && new URLSearchParams(f4p[1].body).get('proration_behavior') === 'none' && !SUB.metadata.vp_keep_basics_from, [f4, f4p, SUB.metadata]);
check('...HQ told it was put back (normal), no keep_plan_started audit', TICKETS.some(function (t) { return /put back/.test(t.title) && t.priority === 'normal'; })
      && audits('keep_plan_started').length === 0, TICKETS);
STRIPE = []; MODE['db:vp_venues:PATCH'] = false;
var f4r = call(vpbKeepPlan, { venue_id: 'v1' });
check('a retry after a put back: the replayed key is not believed (fresh read says per player), so the venue is NOT told done',
      f4r.status === 502 && V().basics_from === null && SUB.items.data[0].price.id === OLD_ID && TICKETS.some(function (t) { return /check the subscription/.test(t.title); }), [f4r, SUB.items.data[0].price.id]);
world(); MODE['db:vp_venues:PATCH'] = true; MODE.undoRefuse = true;
var f7 = call(vpbKeepPlan, { venue_id: 'v1' });
check('the hold cannot be written AND the put back fails: the venue is told we are checking, HQ told urgently to set it by hand',
      f7.status === 502 && /could not confirm/.test(f7.body.error) && TICKETS.some(function (t) { return t.priority === 'urgent' && /set basics_from by hand/.test(t.title); }), [f7, TICKETS]);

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
var outsider = 0, realStaff = G.requireStaff; G.requireStaff = async function () { outsider++; var e = new Error('Not authorised'); e.status = 403; throw e; };
var gb2 = grun(G.handleBingoDrawStartForVenue, { venue_id: G.VENUE });
check('bingo: a stranger is refused by the staff check first, learning nothing of the plan', outsider === 1 && !held(gb2) && gb2.status === 403, gb2);
G.requireStaff = realStaff;
/* The Worker's const is not visible out here, so read the same literal from the same file. */
var BILLING_GAMES_OFF = (0, eval)(/\n  games_off: (\[[^\]]*\]),/.exec(src)[1]);
gworld(true, PAST);
var heldKinds = ['trivia', 'musical_bingo', 'bingo', 'raffle', 'members_draw'].filter(function (k) {
  var o = null; G.venueKeepBasicsHold(G.ENV, G.VENUE, k).then(function (x) { o = { r: x }; });
  for (var i = 0; i < 100 && !o; i++) drainMicrotasks();
  return o && o.r && o.r.code === 'keep_basics';
});
check('the game Worker holds exactly the billing Worker\'s list of games switched off', JSON.stringify(heldKinds) === JSON.stringify(BILLING_GAMES_OFF), [heldKinds, BILLING_GAMES_OFF]);

/* ---------------- 8b. the game Worker: a lobby and paper too (review r1 S1) ---------------- */
print('8b. no lobby and no paper for the games that are off');
gworld(true, PAST);
var lob = grun(G.handleCreateSession, { venue_id: G.VENUE, format: 'trivia' });
check('a trivia lobby is not opened on Keep the basics (no room of phones for a night that cannot start)', held(lob), lob);
gworld(true, PAST);
check('a musical bingo lobby is not opened', held(grun(G.handleCreateSession, { venue_id: G.VENUE, format: 'musical_bingo' })));
gworld(true, PAST);
check('a number bingo lobby is not opened', held(grun(G.handleCreateSession, { venue_id: G.VENUE, format: 'bingo' })));
gworld(true, PAST);
check('a raffle lobby still opens', !held(grun(G.handleCreateSession, { venue_id: G.VENUE, format: 'raffle' })));
gworld(true, FUTURE);
check('before the date, a trivia lobby opens', !held(grun(G.handleCreateSession, { venue_id: G.VENUE, format: 'trivia' })));
gworld(true, PAST);
var pp = grun(G.handlePaperPrint, { session_id: SESS, kind: 'trivia', count: 4 });
check('trivia sheets are not printed on Keep the basics', held(pp), pp);
gworld(true, PAST);
check('musical bingo cards are not printed', held(grun(G.handlePaperPrint, { session_id: SESS, kind: 'musical', count: 4 })));
gworld(false, PAST);
check('switch off: the lobby and the paper are not held', !held(grun(G.handleCreateSession, { venue_id: G.VENUE, format: 'trivia' }))
      && !held(grun(G.handlePaperPrint, { session_id: SESS, kind: 'trivia', count: 4 })));

/* ---------------- 10. the date: the last night is kept (review r1 M1) ---------------- */
print('10. the games stop at 3am on the venue\'s own clock after its last night');
function fromFor(endIso, tz) { var s = vpbKeepBasicsFromS({ timezone: tz }, Date.parse(endIso) / 1000); return isFinite(s) ? new Date(s * 1000).toISOString() : 'NaN'; }
[['Brisbane, period ends 10:19am Wednesday', '2031-01-15T00:19:00Z', 'Australia/Brisbane', '2031-01-15T17:00:00.000Z'],
 ['Brisbane, ends 11:59:59pm Wednesday', '2031-01-15T13:59:59Z', 'Australia/Brisbane', '2031-01-15T17:00:00.000Z'],
 ['Brisbane, ends at midnight (00:00 Thursday)', '2031-01-15T14:00:00Z', 'Australia/Brisbane', '2031-01-15T17:00:00.000Z'],
 ['Brisbane, ends 2am Thursday (the night is still Wednesday\'s)', '2031-01-15T16:00:00Z', 'Australia/Brisbane', '2031-01-15T17:00:00.000Z'],
 ['Sydney in daylight saving (+11), ends 11:19am Wednesday', '2031-01-15T00:19:00Z', 'Australia/Sydney', '2031-01-15T16:00:00.000Z'],
 ['Sydney in winter (+10), ends 10:19am Wednesday 16 July', '2031-07-16T00:19:00Z', 'Australia/Sydney', '2031-07-16T17:00:00.000Z'],
 ['Adelaide (+10:30), ends 10:49am Wednesday', '2031-01-15T00:19:00Z', 'Australia/Adelaide', '2031-01-15T16:30:00.000Z'],
 ['Perth (+8), ends 9:59:59pm Wednesday', '2031-01-15T13:59:59Z', 'Australia/Perth', '2031-01-15T19:00:00.000Z']].forEach(function (c) {
  var got = fromFor(c[1], c[2]);
  check(c[0] + ': games stop at 3am local Thursday', got === c[3], got);
});
check('the words name the same night as the stop: 10:19am Wednesday end, "15 January 2031", stop 3am the 16th',
      vpbKeepLastNight({ timezone: 'Australia/Brisbane' }, PERIOD_END) === '15 January 2031');
gworld(true, FROM_ISO);
G.NOWMS = Date.parse('2031-01-15T09:00:00Z');   // 7pm Wednesday Brisbane: the last night
var wedNight = grun(G.handleHostGame, { session_id: SESS, format: 'trivia' });
check('7pm Wednesday (the last night we promised): trivia is NOT held', !held(wedNight), wedNight);
gworld(true, FROM_ISO);
G.NOWMS = Date.parse('2031-01-16T09:00:00Z');   // 7pm Thursday
check('7pm Thursday: trivia IS held', held(grun(G.handleHostGame, { session_id: SESS, format: 'trivia' })));
G.NOWMS = Date.parse('2026-09-19T09:30:00.000Z');

/* ---------------- 11. back on a per-player plan: the hold is cleared (review r1 M2) ---------------- */
print('11. back on a per-player plan, the games come back');
world(); V().basics_from = FROM_ISO; V().status = 'suspended'; V().suspended_reason = 'cancelled';
DB.venueplay_founding = [{ id: 'acct_1', stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1' }];
var rs = null; vpbRestartSwitchOn(ENV, 'acct_1', 'v1', 'new_sub', 'sub_2').then(function () { rs = true; }, function (e) { rs = String(e); });
for (var i1 = 0; i1 < 200 && rs === null; i1++) drainMicrotasks();
check('a restart (new per-player subscription) clears basics_from, with an audit row', rs === true && V().basics_from === null && V().status === 'active'
      && audits('keep_plan_ended').length === 1 && /restart new_sub/.test(audits('keep_plan_ended')[0].detail.why), [rs, V(), DB.vp_admin_audit]);
world(); V().basics_from = FROM_ISO; MODE.noColumn = true;
var c0 = null; vpbKeepBasicsClear(ENV, 'id=eq.v1', 'test').then(function (n) { c0 = n; });
for (var i2 = 0; i2 < 100 && c0 === null; i2++) drainMicrotasks();
check('before migration 271 there is nothing to clear: no error, no HQ note', c0 === 0 && TICKETS.length === 0, [c0, TICKETS]);
world(); V().basics_from = FROM_ISO; MODE['db:vp_venues:PATCH'] = true;
var c1 = null; vpbKeepBasicsClear(ENV, 'id=eq.v1', 'test').then(function (n) { c1 = n; });
for (var i3 = 0; i3 < 100 && c1 === null; i3++) drainMicrotasks();
check('a clear that fails: HQ is told urgently to clear it by hand', c1 === -1 && TICKETS.some(function (t) { return t.priority === 'urgent' && /clear basics_from by hand/.test(t.title); }), TICKETS);
world(); V().basics_from = FROM_ISO; V().status = 'suspended'; V().suspended_reason = 'cancelled'; V().closed_at = '2030-12-01T00:00:00Z';
var rv = call(vpbAddVenue, { name: 'The Royal Hotel', players: 50, postcode: '4220' });
check('a venue revived through Add a venue (per-player again) has its hold cleared', rv && rv.status === 200 && V().status === 'active' && V().basics_from === null
      && audits('keep_plan_ended').some(function (a) { return /revived/.test(a.detail.why); }), [rv, V().basics_from]);
function hook(sub) {
  var done = null; vpaHandleStripeEvent(ENV, { id: 'evt_1', type: 'customer.subscription.updated', data: { object: sub } })
    .then(function () { done = true; }, function (e) { done = String(e); });
  for (var i = 0; i < 300 && done === null; i++) drainMicrotasks();
  return done;
}
world(); V().basics_from = FROM_ISO; DB.venueplay_founding = [{ id: 'acct_1', stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1' }];
SUB.items.data[0].price = clone(PRICE);
hook({ id: 'sub_1', customer: 'cus_1', status: 'active', items: { data: [{ price: { id: OLD_ID } }] } });
check('a webhook with an OLD price on it, while Stripe NOW says $10: the hold stays (asked fresh, not of the event)', V().basics_from === FROM_ISO, V().basics_from);
SUB.items.data[0].price = clone(OLD_PRICE);
hook({ id: 'sub_1', customer: 'cus_1', status: 'active', items: { data: [{ price: { id: OLD_ID } }] } });
check('HQ moves the subscription back to a per-player price in Stripe: the webhook clears the hold', V().basics_from === null
      && audits('keep_plan_ended').length === 1, [V().basics_from, DB.vp_admin_audit]);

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
