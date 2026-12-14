/* TEST VENUES OUT OF HQ BILLING HEALTH, AT THE WORKER (Dean, 11 Dec 2026: "HQ: test venues must not show in Quiet, Screen
   health, Billing health, unpaid extras"; the Worker half, 13 Dec 2026).

   hq.html already folds a test or house venue's lines away (ownVenue, 1dca406ad). This is the same rule at the Worker:
   GET /admin/billing-health (Billing health, and "Extras invoice not paid", which is one of its lines) now sends a line whose
   EVERY venue is ours (vpaOwnVenueSet: marked test in HQ, marked house, or a fixture slug test-alpha/bravo/charlie) in
   own_lines, never in lines. NOT the name rule: a real "Test Match Hotel" keeps its failed payment on the customer list
   (review 12 Dec 2026 S1). A mark read that fails hides nothing. HQ joins own_lines back for its collapsed fold.

   Quiet was already filtered at the Worker (row 949b, tools/test-hq-numbers-949b.js); Screens (TVs by type) is a browser read
   with no Worker route, filtered in hq.html (tools/test-hide-test-venues-914.js). Neither is changed here.

   This suite RUNS the real billing Worker (tools/rig-billing-worker.js: fake PostgREST).
   Run from the repo root:  jsc tools/test-hq-test-venues-13dec.js */
load('tools/rig-billing-worker.js');
var HQ = readFile('venueplay/app/hq.html');
var ran = 0, fails = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); } }
function section(t) { print(''); print(t); }

var CALLS = [];
var _f = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var m = (opts || {}).method || 'GET', u = String(url);
  if (u.indexOf('/rest/v1/') >= 0) CALLS.push({ m: m, u: decodeURIComponent(u) });
  return _f(url, opts);
};
vpaRequireAdmin = async function () { return { id: 'a1', role: 'owner', email: 'hq@example' }; };
var RQ = { json: function () { return Promise.resolve({}); }, headers: { get: function () { return ''; } }, url: 'https://api.example/admin/billing-health' };

function vid(n) { return '00000000-0000-4000-8000-0000001213' + ('0' + n).slice(-2); }
var REAL = vid(1), TMARK = vid(2), HOUSE = vid(3), FIXTURE = vid(4), TNAME = vid(5), BACK = vid(6), MIX_T = vid(7), MIX_R = vid(8);
function ago(d) { return new Date(Date.now() - d * 86400000).toISOString(); }
var N = 0;
function money(action, target, d) { N++; return { id: 'h' + N, action: action, target: target, created_at: ago(d), detail: { amount_cents: 400 } }; }

function world() {
  DB = {}; FAIL = {}; CALLS.length = 0; N = 0;
  tbl('venueplay_founding').push({ id: 'fmix', venue_name: 'Mixed Account', stripe_customer_id: 'cus_MIX', contact_email: 'mix@example.com' });
  tbl('vp_venues').push(
    { id: REAL, name: 'Real Arms', slug: 'real-arms', founding_id: null, group_id: null },
    { id: TMARK, name: 'Karina Bay Surf Club', slug: 'karina-bay', founding_id: null, group_id: null },   // marked test in HQ
    { id: HOUSE, name: 'The Mini Bar', slug: 'the-mini-bar', founding_id: null, group_id: null },         // marked house
    { id: FIXTURE, name: 'Test Charlie', slug: 'test-charlie', founding_id: null, group_id: null },       // one of our fixtures, unmarked
    { id: TNAME, name: 'Test Match Hotel', slug: 'test-match-hotel', founding_id: null, group_id: null }, // test only by NAME: a real pub
    { id: BACK, name: 'Back For Real', slug: 'back-for-real', founding_id: null, group_id: null },        // marked, then unmarked
    { id: MIX_T, name: 'Mix Test Bar', slug: 'mix-test-bar', founding_id: 'fmix', group_id: null },       // marked test, on an account...
    { id: MIX_R, name: 'Mix Real Pub', slug: 'mix-real-pub', founding_id: 'fmix', group_id: null });      // ...with a real venue
  tbl('vp_admin_audit').push(
    { id: 'k1', action: 'venue_marked_test', target: 'venue:' + TMARK, created_at: ago(30), detail: {} },
    { id: 'k2', action: 'venue_marked_house', target: 'venue:' + HOUSE, created_at: ago(30), detail: {} },
    { id: 'k3', action: 'venue_marked_test', target: 'venue:' + BACK, created_at: ago(30), detail: {} },
    { id: 'k4', action: 'venue_unmarked_test', target: 'venue:' + BACK, created_at: ago(20), detail: {} },
    { id: 'k5', action: 'venue_marked_test', target: 'venue:' + MIX_T, created_at: ago(30), detail: {} },
    money('overage_invoice_unpaid', 'venue:' + REAL, 2),
    money('overage_invoice_unpaid', 'venue:' + TMARK, 2),
    money('payment_failed_email', 'venue:' + HOUSE, 2),
    money('overage_charge_failed', 'venue:' + FIXTURE, 2),
    money('overage_invoice_unpaid', 'venue:' + TNAME, 2),
    money('overage_invoice_unpaid', 'venue:' + BACK, 2),
    money('payment_failed_email', 'customer:cus_MIX', 2));
}
function ids(list) { return (list || []).map(function (l) { return l.venue_id; }); }
function has(list, id) { return ids(list).indexOf(id) >= 0; }

(async function () {
  section('A. Billing health and unpaid extras: a test venue is not a customer line (GET /admin/billing-health)');
  world();
  var r = await vpaHandleBillingHealth(RQ, ENV, J), b = r.body || {};
  /* Every keep check also asks that the line is NOT in own_lines, with own_lines sent: the new answer's two halves. */
  var sent2 = Array.isArray(b.own_lines);
  var real = (b.lines || []).filter(function (l) { return l.venue_id === REAL; })[0];
  check('the route answers in two halves, and a REAL venue\'s unpaid extras invoice stays a customer line, needing a look',
    r.status === 200 && b.ok === true && sent2 && !has(b.own_lines, REAL) && !!real && real.state === 'bad' && /Extras invoice not paid/.test(real.status), [r.status, sent2, real]);
  check('a venue MARKED test: its unpaid extras invoice is not in lines', !has(b.lines, TMARK), ids(b.lines));
  check('...it is in own_lines (HQ\'s fold), so nothing is invisible', has(b.own_lines, TMARK), ids(b.own_lines));
  check('a venue marked HOUSE: its declined card is not in lines, it is in own_lines', !has(b.lines, HOUSE) && has(b.own_lines, HOUSE), [ids(b.lines), ids(b.own_lines)]);
  check('a fixture by its exact slug (test-charlie): its failed extras charge is not in lines', !has(b.lines, FIXTURE) && has(b.own_lines, FIXTURE), [ids(b.lines), ids(b.own_lines)]);
  check('a real pub whose NAME starts "Test" (Test Match Hotel, not marked) stays in lines (review S1)', sent2 && has(b.lines, TNAME) && !has(b.own_lines, TNAME), [ids(b.lines), ids(b.own_lines)]);
  check('newest mark wins: a venue unmarked as test is a customer line again', sent2 && has(b.lines, BACK) && !has(b.own_lines, BACK));
  var mix = (b.lines || []).filter(function (l) { return l.key === 'account:fmix'; })[0];
  check('an account with one test venue and one real venue stays in lines (folded only when EVERY venue is ours)', sent2 && !!mix && mix.state === 'bad' && !(b.own_lines || []).some(function (l) { return l.key === 'account:fmix'; }), mix);
  check('exactly four customer lines and three of ours', (b.lines || []).length === 4 && (b.own_lines || []).length === 3, [ids(b.lines), ids(b.own_lines)]);
  check('the test and house marks were read in one read (own_unchecked false), and the route still only reads',
    b.own_unchecked === false && CALLS.some(function (c) { return /\/vp_admin_audit\?action=in\.\(venue_marked_test,venue_unmarked_test,venue_marked_house,venue_unmarked_house\)/.test(c.u); }) &&
    CALLS.every(function (c) { return c.m === 'GET' || c.m === 'HEAD'; }), [b.own_unchecked, CALLS.map(function (c) { return c.m; })]);

  section('A. A marks read that fails hides nothing');
  world();
  var real503 = false;
  var _rf = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    if (/\/vp_admin_audit\?action=in\.\(venue_marked_test/.test(decodeURIComponent(String(url)))) { real503 = true; return Promise.resolve({ ok: false, status: 503, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve('down'); } }); }
    return _rf(url, opts);
  };
  r = await vpaHandleBillingHealth(RQ, ENV, J); b = r.body || {};
  globalThis.fetch = _rf;
  check('the marks read failing still answers, with EVERY line in lines and own_unchecked true', real503 && r.status === 200 && (b.lines || []).length === 7 && (b.own_lines || []).length === 0 && b.own_unchecked === true,
    [real503, r.status, ids(b.lines), b.own_unchecked]);

  section('B. HQ still shows them in the collapsed fold');
  check('hq.html joins own_lines back into the list it folds (S.health)', /S\.health=\(r\.lines\|\|\[\]\)\.concat\(r\.own_lines\|\|\[\]\);/.test(HQ));

  print('');
  print(fails ? ('FAILED ' + fails + ' of ' + ran) : ('ALL ' + ran + ' CHECKS PASSED'));
})().catch(function (e) { print('  FAIL suite threw: ' + e + '\n' + (e && e.stack)); fails++; print('FAILED ' + fails + ' of ' + ran); });
drainMicrotasks();
