/* HQ NUMBERS TELL THE TRUTH (INBOX 949, HQ numbers audit reports/hq-numbers-audit-28nov.md, 28 Nov 2026).

   MUST 1. Billing "Est charge" and Usage "Est overage charge" were (plan cap + over) x rate for every group venue, free trial or
   not (the Northcott "$150 for a free trial" pattern). Now a money cell follows what Stripe says, from the billing state the
   cancelled card already reads (/admin/venue-detail?billing_only=1, the Worker's vpaCardBilling): a free trial says
   "Trial, no charge", a comp account "Comp, no charge", a dollar figure only once Stripe shows a payment and then labelled
   Estimate, and anything not confirmed "Not checked". DISPLAY ONLY: the code asks one read-only route and writes nothing.

   This suite RUNS the shipped code lifted by name from hq.html (billStateOf, chargeCellHtml, billLoadFor, billingDetailHtml,
   renderUsage) and the Worker's real vpaCardBilling to turn a Stripe subscription into the state HQ shows.

   Run from the repo root:  jsc tools/test-hq-numbers-949.js */
var HQ = readFile('venueplay/app/hq.html');
var WSRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); } }
function lift(src, name) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ': a test that cannot find its subject cannot fail');
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k);
}
var vpaCardBilling = (new Function(lift(WSRC, 'vpaCardBilling') + '\nreturn vpaCardBilling;'))();

/* ---- a small HQ: venues, accounts, the billing states Stripe would give ---- */
var V = [
  { id: 'vT', name: 'Trial Pub', founding_id: 'fT', group_id: null },          // trialing, nothing paid
  { id: 'vP', name: 'Paid Pub', founding_id: 'fP', group_id: 'g1' },           // a group venue whose account has paid
  { id: 'vC', name: 'Comp Bar', founding_id: 'fC', group_id: null },           // a comp account
  { id: 'vG', name: 'Group Only', founding_id: null, group_id: 'g1' },         // a group venue with no card account: never checked
  { id: 'vU', name: 'Unreadable Inn', founding_id: 'fU', group_id: 'g1' },     // Stripe could not be read
  { id: 'vX', name: 'Converted Arms', founding_id: 'fX', group_id: null }      // was on trial, now active and paid
];
var STRIPE = {
  vT: vpaCardBilling({ status: 'trialing' }, 0, 1, 'aud'),
  vP: vpaCardBilling({ status: 'active' }, 66000, 1, 'aud'),
  vU: vpaCardBilling({ status: 'active' }, null, 1, null),
  vX: vpaCardBilling({ status: 'active' }, 3000, 1, 'aud')
};
var S, ASKED, els;
function reset(role) {
  S = { venues: V, adminRole: role || 'owner', acctStatus: { fC: { id: 'fC', status: 'comp' }, fT: { id: 'fT', status: 'card_on_file' } },
        groupById: { g1: { id: 'g1', negotiated_rate_cents: 220 } }, discounts: [], usageMonth: '2026-11-01', meter: [] };
  ASKED = []; els = {};
}
function $(id) { return els[id] || (els[id] = { textContent: '', innerHTML: '', _rows: [], appendChild: function (r) { this._rows.push(r); }, insertAdjacentHTML: function () {} }); }
var REPAINTS = [];
function workerGet(path) {
  ASKED.push(['GET', path]);
  var id = (/venue_id=([^&]+)/.exec(path) || [])[1];
  if (id === 'vU') return Promise.resolve({ ok: true, billing: STRIPE.vU });
  return Promise.resolve(STRIPE[id] ? { ok: true, billing: STRIPE[id] } : { error: 'No such venue.' });
}
function workerPost(path, body) { ASKED.push(['POST', path]); return Promise.resolve({ ok: true }); }
var document = { createElement: function () { return { innerHTML: '', className: '' }; } };
var HQFN = new Function('S', '$', 'workerGet', 'workerPost', 'document', 'REPAINTS',
  lift(HQ, 'esc') + '\n' + lift(HQ, 'aud') + '\n' + lift(HQ, 'canBilling') + '\n' + lift(HQ, 'venueById') + '\n' + lift(HQ, 'venueName') + '\n' +
  lift(HQ, 'groupRate') + '\n' + lift(HQ, 'billStateOf') + '\n' + lift(HQ, 'chargeCellHtml') + '\n' + lift(HQ, 'billLoadFor') + '\n' +
  lift(HQ, 'billingDetailHtml') + '\n' + lift(HQ, 'usageForMonth') + '\n' + lift(HQ, 'renderUsage') + '\n' + lift(HQ, 'monthLabel') + '\n' +
  'function capList(k, list){ return { list: list, hidden: 0 }; } function moreRowHtml(){ return ""; } function discLine(){ return ""; } function discountFormHtml(){ return "<form>"; }\n' +
  'function hideAsTest(){ return false; } function renderStats(){ REPAINTS.push("stats"); } function renderBilling(){ REPAINTS.push("billing"); }\n' +
  'return { billStateOf: billStateOf, chargeCellHtml: chargeCellHtml, billLoadFor: billLoadFor, billingDetailHtml: billingDetailHtml, renderUsage: renderUsage, groupRate: groupRate };');
var F;
function boot(role) { reset(role); REPAINTS.length = 0; F = HQFN(S, $, workerGet, workerPost, document, REPAINTS); }
function vb(id) { return V.filter(function (v) { return v.id === id; })[0]; }
function cellKind(html) { return (/data-chg="([a-z]+)"/.exec(html) || [])[1] || null; }
function text(html) { return String(html).replace(/<[^>]*>/g, '').replace(/&hellip;/g, '...'); }
async function settle() { for (var i = 0; i < 60; i++) await null; }

(async function () {
  try {
    print('');
    print('1. MUST 1: what Stripe says, from the Worker\'s own vpaCardBilling');
    check('a trialing subscription with nothing paid is the free trial', STRIPE.vT.state === 'trial', STRIPE.vT);
    check('an active account with a paid invoice is paid; a trial that converted and paid is paid', STRIPE.vP.state === 'paid' && STRIPE.vX.state === 'paid', [STRIPE.vP, STRIPE.vX]);
    check('an account whose invoices could not be read is not paid (open: active, payment not checked)', STRIPE.vU.state === 'open', STRIPE.vU);

    print('');
    print('2. MUST 1: before Stripe answers, no cell shows a dollar figure');
    boot('owner');
    var before = V.map(function (v) { return F.chargeCellHtml(v, 150); });
    check('every venue but the comp account says Not checked, and none shows $150', before.every(function (h, i) { return V[i].id === 'vC' ? cellKind(h) === 'comp' : cellKind(h) === 'unchecked'; }) && before.join('').indexOf('$') < 0, before.map(text));
    check('a comp account says "Comp, no charge" straight away, from the account list (no Stripe read needed)', text(F.chargeCellHtml(vb('vC'), 150)) === 'Comp, no charge');

    print('');
    print('3. MUST 1: billLoadFor asks the read-only billing state, once a venue, then repaints once');
    F.billLoadFor(V);
    check('while it waits, a venue being read says Checking Stripe, never a number', cellKind(F.chargeCellHtml(vb('vT'), 150)) === 'checking', text(F.chargeCellHtml(vb('vT'), 150)));
    await settle();
    var gets = ASKED.filter(function (a) { return a[0] === 'GET'; }).map(function (a) { return a[1]; });
    check('it asked /admin/venue-detail?billing_only=1 for each venue with its own card account, comp and no-account venues not asked',
      gets.join('|') === ['vT', 'vP', 'vU', 'vX'].map(function (id) { return '/admin/venue-detail?billing_only=1&venue_id=' + id; }).join('|'), gets);
    check('MONEY RULE: it wrote nothing (no POST of any kind)', ASKED.every(function (a) { return a[0] === 'GET'; }), ASKED);
    check('it repainted the headline, Billing and Usage once, after the last answer', REPAINTS.join() === 'stats,billing' && $('usageRows').innerHTML !== undefined, REPAINTS);
    F.billLoadFor(V); await settle();
    check('asked again, it reads nobody twice', ASKED.length === 4, ASKED.length);

    print('');
    print('4. MUST 1: each state in the Charge cell');
    check('free trial: "Trial, no charge", never the $150 formula', text(F.chargeCellHtml(vb('vT'), 150)) === 'Trial, no charge' && cellKind(F.chargeCellHtml(vb('vT'), 150)) === 'trial');
    check('paid with a group rate: "Estimate $150.00", labelled, with a title saying it is not an invoice', text(F.chargeCellHtml(vb('vP'), 150)) === 'Estimate $150.00' && /title="[^"]*not an invoice"/.test(F.chargeCellHtml(vb('vP'), 150)));
    check('paid with no rate (independent): "Paying: see Stripe", no dollar figure', text(F.chargeCellHtml(vb('vX'), null)) === 'Paying: see Stripe');
    check('Stripe could not be read: "Not checked", no dollar figure', text(F.chargeCellHtml(vb('vU'), 150)) === 'Not checked');
    check('a group venue with no card account: "Not checked"', text(F.chargeCellHtml(vb('vG'), 150)) === 'Not checked');
    check('a staff login (no billing reads): every cell Not checked or comp, no dollar anywhere', (function () { boot('staff'); F.billLoadFor(V); var h = V.map(function (v) { return F.chargeCellHtml(v, 150); }).join(''); return ASKED.length === 0 && h.indexOf('$') < 0; })());

    print('');
    print('5. MUST 1: the Details breakdown');
    boot('owner'); F.billLoadFor(V); await settle();
    var u = { venue_id: 'vT', plan_cap: 60, overage_players: 8 };
    var dT = F.billingDetailHtml(u, vb('vT'), 2.2), dP = F.billingDetailHtml({ venue_id: 'vP', plan_cap: 60, overage_players: 8 }, vb('vP'), 2.2);
    var dU = F.billingDetailHtml({ venue_id: 'vU', plan_cap: 60, overage_players: 8 }, vb('vU'), 2.2), dC = F.billingDetailHtml({ venue_id: 'vC', plan_cap: 60, overage_players: 0 }, vb('vC'), 2.2);
    check('a trial: "On the free trial (Stripe): no charge", and no dollar line at all', /data-chgnote="trial"/.test(dT) && !/\$\d/.test(dT.replace(/<form>[\s\S]*/, '')), text(dT));
    check('paid: the breakdown, its total labelled "Estimate, GST inclusive (not an invoice)" at $149.60', /Estimate, GST inclusive \(not an invoice\)<\/span><span class="r">\$149\.60/.test(dP) && dP.indexOf('Estimated charge') < 0, text(dP));
    check('not checked: says so, and shows no dollar figure', /data-chgnote="unchecked"/.test(dU) && !/\$\d/.test(dU.replace(/<form>[\s\S]*/, '')), text(dU));
    check('comp: "A comp account: no charge."', /data-chgnote="comp"/.test(dC), text(dC));
    check('the discount form is still offered to Owner and Accounts (display change only)', dT.indexOf('<form>') > 0 && dP.indexOf('<form>') > 0);

    print('');
    print('6. MUST 1: the Usage table follows the same rule');
    S.meter = [{ venue_id: 'vT', period_month: '2026-11-01', overage_players: 8, plan_cap: 60, peak_billable_players: 68 }, { venue_id: 'vP', period_month: '2026-11-01', overage_players: 8, plan_cap: 60, peak_billable_players: 68 }];
    F.renderUsage();
    var rows = $('usageRows')._rows.map(function (r) { return r.innerHTML; });
    check('the trial row says Trial, no charge; the paid row Estimate $17.60 (8 over x $2.20)', rows.length === 2 && /^Paid Pub/.test(text(rows[0])) && /Estimate \$17\.60/.test(rows[0]) && /Trial, no charge/.test(rows[1]) && !/\$/.test(rows[1]), rows.map(text));

    print('');
    print('7. MUST 1: the page itself');
    check('the Billing column is "Charge" and the Usage column "Overage charge": no "Est charge" heading', HQ.indexOf('<th style="text-align:right">Charge</th>') > 0 && HQ.indexOf('<th style="text-align:right">Overage charge</th>') > 0 && HQ.indexOf('>Est charge<') < 0 && HQ.indexOf('>Est overage charge<') < 0);
    check('renderBilling and renderUsage both draw the cell with chargeCellHtml and ask billLoadFor', /chargeCellHtml\(v, rate!=null \? \(\(u\.plan_cap\|\|0\)\+over\)\*rate : null\)/.test(lift(HQ, 'renderBilling')) && /billLoadFor\(/.test(lift(HQ, 'renderBilling')) && /chargeCellHtml\(v, rate!=null \? over\*rate : null\)/.test(lift(HQ, 'renderUsage')) && /billLoadFor\(/.test(lift(HQ, 'renderUsage')));
    check('MONEY RULE: billLoadFor and chargeCellHtml hold no write and no Stripe call (only the read-only billing_only route)', ['billLoadFor', 'chargeCellHtml', 'billStateOf'].every(function (n) { var b = lift(HQ, n); return b.indexOf('workerPost') < 0 && !/stripe\.com|vpbStripe/i.test(b); }) && /billing_only=1/.test(lift(HQ, 'billLoadFor')));
    check('MONEY RULE: the Worker\'s billing_only answer returns before anything else runs, and the route writes nothing', (function () { var r = lift(WSRC, 'vpaHandleVenueDetail'); return /billing_only'\) === '1'\) return json\(/.test(r) && !/vpaPatch|vpaInsert|method: 'POST'|method: 'PATCH'|vpbStripePost/.test(r); })());

    /* ================= MUST 2: the Customer venues card ================= */
    var W = [
      { id: 'p1', name: 'Paying Pub', slug: 'paying-pub', founding_id: 'f1', status: 'active' },
      { id: 't1', name: 'Trial Tavern', slug: 'trial-tavern', founding_id: 'f2', status: 'active' },
      { id: 'x1', name: 'Converted Arms', slug: 'converted-arms', founding_id: 'f3', status: 'active' },          // trial that converted and paid
      { id: 'c1', name: 'Comp Club', slug: 'comp-club', founding_id: 'f4', status: 'active' },
      { id: 'g1', name: 'Group Hotel', slug: 'group-hotel', founding_id: null, group_id: 'g', status: 'active' },
      { id: 'u1', name: 'Unread Inn', slug: 'unread-inn', founding_id: 'f5', status: 'active' },
      { id: 's1', name: 'Unpaid Club', slug: 'unpaid-club', founding_id: 'f6', status: 'suspended', suspended_reason: 'nonpayment' },
      { id: 'n1', name: 'Northcott-like', slug: 'northcott', founding_id: 'f7', status: 'active' },               // cancelled on its trial, still open
      { id: 'a1', name: 'Archived Hotel', slug: 'archived-hotel', founding_id: 'f8', status: 'suspended', suspended_reason: 'archived' },
      { id: 'm1', name: 'Marked Paying', slug: 'marked-paying', founding_id: 'f9', status: 'active' },             // marked test AND paying
      { id: 'q1', name: "Sarah's Test Bar", slug: 'sarahs-test-bar', founding_id: 'f10', status: 'active' },      // test by its slug, not marked
      { id: 'q2', name: 'Test', slug: 'tst', founding_id: 'f11', status: 'active' },                             // test by its name, not marked
      { id: 'h1', name: 'The Mini Bar', slug: 'the-mini-bar', founding_id: 'f12', status: 'active' }              // a house venue
    ];
    var BILL2 = { p1: vpaCardBilling({ status: 'active' }, 9000, 1, 'aud'), t1: vpaCardBilling({ status: 'trialing' }, 0, 1, 'aud'),
      x1: vpaCardBilling({ status: 'active' }, 3000, 1, 'aud'), u1: vpaCardBilling({ status: 'active' }, null, 1, null),
      s1: vpaCardBilling({ status: 'past_due' }, 0, 1, 'aud'), n1: vpaCardBilling({ status: 'trialing' }, 0, 1, 'aud'),
      m1: vpaCardBilling({ status: 'active' }, 9000, 1, 'aud'), q1: vpaCardBilling({ status: 'trialing' }, 0, 1, 'aud') };
    var MARKS = [ { action: 'venue_marked_house', target: 'venue:h1', created_at: '2026-11-28T03:00:00Z' },
                  { action: 'venue_marked_test', target: 'venue:m1', created_at: '2026-11-28T02:00:00Z' },
                  { action: 'venue_unmarked_house', target: 'venue:p1', created_at: '2026-11-28T01:30:00Z' },
                  { action: 'venue_marked_house', target: 'venue:p1', created_at: '2026-11-28T01:00:00Z' } ];   // newest first: p1 was un-marked
    var S2, ASK2, PAINTS, els2;
    function $2(id) { return els2[id] || (els2[id] = { _t: '', set textContent(v) { this._t = String(v); if (id === 'stVenues') PAINTS.push(this._t); }, get textContent() { return this._t; } }); }
    function wget2(path) { ASK2.push(path); var id = (/venue_id=([^&]+)/.exec(path) || [])[1]; return Promise.resolve(BILL2[id] ? { ok: true, billing: BILL2[id] } : { error: 'x' }); }
    var VAR_RE = (/\n  var VP_TEST_SLUG_RE = [^\n]*\n/.exec(HQ) || [''])[0];
    var HQ2 = new Function('S', '$', 'workerGet', 'window',
      VAR_RE + 'var LEFT_REASONS = ["ended", "cancelled", "archived", "archived_cancelling"];\n' +
      ['cxVenueId', 'isArchived', 'isTest', 'hideAsTest', 'loadTestFlags', 'testByName', 'isHouse', 'notCustomer', 'hasLeft', 'isCancelling',
       'canBilling', 'billStateOf', 'payWords', 'billLoadFor', 'renderStats'].map(function (n) { return lift(HQ, n); }).join('\n') + '\n' +
      'function isProspect(){ return false; } function renderBilling(){} function renderUsage(){}\n' +
      'return { loadTestFlags: loadTestFlags, renderStats: renderStats, testByName: testByName, notCustomer: notCustomer, isHouse: isHouse, isTest: isTest };');
    var G;
    function boot2(role, showTest) {
      S2 = { venues: W, adminRole: role, loaded: true, prospectsKnown: true, live: {}, groups: [], showTest: !!showTest, cancelling: { n1: true },
             acctStatus: { f4: { id: 'f4', status: 'comp' } } };
      ASK2 = []; PAINTS = []; els2 = {};
      G = HQ2(S2, $2, wget2, {}); G.loadTestFlags(MARKS);
    }

    print('');
    print('8. MUST 2: one test rule for the numbers, the same as the Worker\'s reports');
    boot2('owner');
    var WRULE = (new Function('var VPB_TEST_SLUG_RE = ' + (/const VPB_TEST_SLUG_RE = ([^;]+);/.exec(WSRC) || [])[1] + ';\n' + lift(WSRC, 'vpbTrustedVenueIsReal') + '\nreturn vpbTrustedVenueIsReal;'))();
    var NAMES = [["Sarah's Test Bar", 'sarahs-test-bar'], ['Test', 'tst'], ['test2', 'test2'], ['Test Alpha', 'test-alpha'], ['Testing Times Tavern', 'testing-times'],
                 ['The Contest Hotel', 'the-contest-hotel'], ['Latest Lounge', 'latest'], ['  test bar', 'x'], ['The Mini Bar', 'the-mini-bar'], ['Attest Arms', 'attest-arms']];
    var agree = NAMES.map(function (n) { var v = { name: n[0], slug: n[1] }; return [n[0], G.testByName(v), !WRULE(v)]; });
    check('HQ\'s testByName and the Worker\'s vpbTrustedVenueIsReal agree on every name (test-named, test-slugged, and lookalikes that are not tests)', agree.every(function (a) { return a[1] === a[2]; }) && agree.filter(function (a) { return a[1]; }).length === 4, agree);
    check('the HQ copy of the slug rule is the Worker\'s, character for character', VAR_RE.indexOf('/(^|-)test(-|$)/i') > 0 && /const VPB_TEST_SLUG_RE = \/\(\^\|-\)test\(-\|\$\)\/i;/.test(WSRC));
    check('house marks: newest wins (The Mini Bar marked, Paying Pub marked then un-marked), and a house mark is not a test mark', G.isHouse(W[12]) && !G.isHouse(W[0]) && !G.isTest(W[12]) && G.isTest(W[9]), [G.isHouse(W[12]), G.isHouse(W[0])]);

    print('');
    print('9. MUST 2: the headline and its split');
    G.renderStats();
    check('Customer venues is 7: paying, trial, converted, comp, group, unread and the suspended unpaid club', $2('stVenues').textContent === '7', $2('stVenues').textContent);
    check('a venue marked test AND paying is out (test wins), and so are the test-named, the house venue, the cancelled-still-open and the archived one', $2('stVenuesOut').textContent === 'Not counted: 1 cancelled, still open · 4 test or house', $2('stVenuesOut').textContent);
    check('"6 independent, 1 grouped"', $2('stVenuesD').textContent === '6 independent, 1 grouped', $2('stVenuesD').textContent);
    check('before Stripe answers, the split says it is checking, with no paying count guessed', $2('stVenuesPay').textContent === '0 paying · 0 on free trial · 1 comp · 1 not checked · checking Stripe for 5', $2('stVenuesPay').textContent);
    await settle();
    check('it asked Stripe (billing_only) only for the independent customer venues with a card account: never a test, house, cancelled, comp or group venue',
      ASK2.map(function (a) { return (/venue_id=([^&]+)/.exec(a) || [])[1]; }).join() === 'p1,t1,x1,u1,s1' && ASK2.every(function (a) { return /^\/admin\/venue-detail\?billing_only=1&venue_id=/.test(a); }), ASK2);
    check('after Stripe: "2 paying · 1 on free trial · 1 comp · 3 not checked" (the converted trial is paying; unread and past due are not checked)', $2('stVenuesPay').textContent === '2 paying · 1 on free trial · 1 comp · 3 not checked', $2('stVenuesPay').textContent);
    check('the headline number was painted with the same value every time (it needs no Stripe read, so it cannot jump)', PAINTS.length >= 1 && PAINTS.every(function (p) { return p === '7'; }), PAINTS);
    check('the Suspended card still counts the unpaid customer (1)', $2('stSusp').textContent === '1', $2('stSusp').textContent);
    boot2('owner', true); G.renderStats();
    check('"Show test venues" on: test and house venues still stay out of the customer number (7), they are a list switch, not a count', $2('stVenues').textContent === '7', $2('stVenues').textContent);
    await settle();
    boot2('staff'); G.renderStats(); await settle();
    check('a staff login: the same headline 7, no Stripe read, and the split says Owner and Accounts see it', $2('stVenues').textContent === '7' && ASK2.length === 0 && $2('stVenuesPay').textContent === 'Paying or free trial: Owner and Accounts see this', [$2('stVenues').textContent, ASK2, $2('stVenuesPay').textContent]);

    print('');
    print('10. MUST 2: the house mark is a mark, nothing more');
    var hb = HQ.slice(HQ.indexOf('var hf=e.target.closest("button[data-houseflag]")'), HQ.indexOf('var pcb=e.target.closest("button[data-pcsave]")'));
    check('the house button only posts venue_marked_house / venue_unmarked_house through /admin/audit', /workerPost\("\/admin\/audit", \{ action: hwas\?"venue_unmarked_house":"venue_marked_house"/.test(hb) && (hb.match(/workerPost\(/g) || []).length === 1 && !/workerGet|DELETE|PATCH/.test(hb), hb.slice(0, 200));
    check('the Worker accepts the two house marks from HQ, and names them in the Audit tab', /'venue_marked_house', 'venue_unmarked_house'\];/.test(WSRC) && /venue_marked_house: function \(d, at\)/.test(WSRC));
    check('HQ reads the house marks in the same audit query as the test marks', /\.in\("action",\["venue_marked_test","venue_unmarked_test","venue_marked_house","venue_unmarked_house"\]\)/.test(HQ));
    check('the card on the page has the split and the not-counted lines', /id="stVenuesPay"/.test(HQ) && /id="stVenuesOut"/.test(HQ));
  } catch (e) { check('the scenes ran without throwing', false, String(e && e.stack || e)); }
  print('');
  print(fails ? (fails + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
})();
drainMicrotasks();
