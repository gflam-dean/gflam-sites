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
  } catch (e) { check('the scenes ran without throwing', false, String(e && e.stack || e)); }
  print('');
  print(fails ? (fails + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
})();
drainMicrotasks();
