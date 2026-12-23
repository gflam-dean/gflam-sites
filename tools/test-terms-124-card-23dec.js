/* TERMS 12.4 TEXT A: HOST CARD BILLING (INBOX 1334 (1), Dean 23 Dec 2026 "Turn on card payments for hosts").

   Before VPH_HOST_CARD goes to 'charge', 12.4 of venueplay/terms.html must say what the billing Worker does: the free first
   month and the bill day (vphNextBill, vphAnnivIn), month-ahead bills that run bill day to bill day, the host's own card
   charged on the bill day or in the VPH_LATE_DAYS after, the hand bill for a host with no card or not yet started, a short
   bill under VPH_MIN_CHARGE_CENTS folded into the next, and the pause at the second failed try (vphCardInvoiceFailed,
   vpaFailuresBeforeSuspend('monthly')) lifted once every card bill is paid (vphCardUnpause). Source: Text A in
   builds/terms-124-card-15dec.md, re-applied by hand onto the current page (builds/r13-terms-124-23dec.md), with the date
   card charging starts written into it.

   REVIEW 23 Dec (review-terms-124-23dec.md): MUST-1, the date is now "From your first bill day on or after 1 February 2027"
   and the Worker ENFORCES it: Start card billing (vphCardStart) refuses a bill that starts before VPH_CARD_FIRST_DAY, the
   charge (vphCardChargeOne) holds one even if Start was pressed before this guard, and the staff CARD HOLD email no longer
   tells HQ to press Start before a January bill day. Part 4 RUNS those through the real billing Worker
   (tools/rig-billing-worker.js) with the real constant. MUST-2: 12.4 carries section 4's card authority and Stripe sentence
   for the host plan. SHOULDs: the retry sentence says only what the code does; 12.10 names the card pause; 12.3 and 12.9
   say the host adds and takes off its own venues.

   READS the page and the billing Worker. Where a sentence states a number the Worker holds, the check reads that number
   from the Worker too, so a change to either side goes red here. The effective date stays 28 October 2026 (as for the
   11 December section 12): the change is recorded by its own dated line in section 14, and the Worker's Terms date is
   held equal to the page's, so no venue is asked to accept again.

   Run from the repo root:  jsc tools/test-terms-124-card-23dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (!c && saw !== undefined ? '   saw: ' + (typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); if (!c) bad++; }
function count(hay, needle) { var n = 0, i = -1; while ((i = hay.indexOf(needle, i + 1)) >= 0) n++; return n; }

var T = readFile('venueplay/terms.html');
var APIW = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
function section(n) {
  var a = T.search(new RegExp('<h2>' + n + '\\.\\s')), b = T.search(new RegExp('<h2>' + (n + 1) + '\\.\\s'));
  return (a >= 0 && b > a) ? T.slice(a, b) : '';
}
var s12 = section(12), s14 = section(14);
var c124 = (function () { var a = s12.indexOf('<strong>12.4 '), b = s12.indexOf('</li>', a); return a >= 0 && b > a ? s12.slice(a, b) : ''; })();
function k(name) { var m = new RegExp('\\nconst ' + name + ' = ([^;]+);').exec(APIW); return m ? m[1].trim() : null; }
var WHEN = 'From your first bill day on or after 1 February 2027';

print('\n1. 12.4 is Text A, sentence by sentence');
check('12.4 is there once, inside section 12, still headed Billing', count(T, '<strong>12.4 Billing.</strong>') === 1 && c124.length > 0);
check('section 12 is still numbered 12.1 to 12.12, in order', (function () {
  var nums = (s12.match(/<strong>12\.(\d+) /g) || []).map(function (m) { return parseInt(m.replace('<strong>12.', ''), 10); });
  return nums.length === 12 && nums.every(function (n, i) { return n === i + 1; });
})(), (s12.match(/<strong>12\.(\d+) /g) || []).join(' '));
check('the first month is free of team charges, from the day the plan is switched on to the day before the first bill day',
  /<strong>12\.4 Billing\.<\/strong> Your first month is free of team charges\. It starts the day we switch your host plan on and runs to the day before your first bill day \(a plan that starts on 14 December is free to the end of 13 January\)\./.test(c124), c124.slice(0, 300));
check('the bill day is the day of the month the plan started, a shorter month\'s last day for a 29th to 31st (vphAnnivIn clamps)',
  /Your bill day is the day of the month your plan started \(the 14th in that example\)\. If your plan started on the 29th, 30th or 31st, in a shorter month your bill day is that month's last day\./.test(c124) &&
  /return y \+ '-' \+ String\(m\)\.padStart\(2, '0'\) \+ '-' \+ String\(Math\.min\(a, vphDim\(y, m\)\)\)/.test(APIW), c124.slice(0, 600));
check('billed each month ahead on the bill day, each bill from one bill day to the day before the next, per team per month',
  /After your free month your plan is billed each month ahead, on your bill day\. Each bill covers your bill day to the day before your next bill day, for the number of teams you have set at each host venue, per team per month, at our host plan rate, and it shows on your host page\./.test(c124), c124.slice(0, 900));
check('THE DATE: card payment starts from the first bill day on or after 1 February 2027, said once in 12.4',
  count(c124, WHEN) === 1 && c124.indexOf(WHEN + ', you pay by card, the same way a venue pays: ') >= 0, c124.slice(600, 1300));
check('the card is the host\'s own, charged on the bill day or in the VPH_LATE_DAYS (2) after, with a receipt by email',
  k('VPH_LATE_DAYS') === '2' &&
  /you pay by card, the same way a venue pays: you add the card yourself on your host page, we charge it on your bill day \(or, if we cannot charge it that day, in the two days after\), and we email you a receipt\./.test(c124),
  [k('VPH_LATE_DAYS'), c124.slice(600, 1300)]);
check('MUST-2: section 4\'s card authority and Stripe sentence, for the host plan, right after the receipt',
  c124.indexOf('and we email you a receipt. Payments are processed securely by Stripe. We do not store your full card details. By adding a card to your host plan, you authorise us to charge it for your host plan bills, extra players included, through Stripe in line with these Terms. If you have not added a card') >= 0, c124.slice(600, 1600));
check('MUST-2: and section 4 is still the venue wording, word for word', section(4).indexOf('Payments are processed securely by <strong>Stripe</strong>. We do not store your full card details. By adding a card, you authorise us to charge your subscription and any applicable overage through Stripe in line with these Terms.') >= 0, section(4));
check('the Worker charges only a card the host added themselves (card_added_by) and only from the month HQ started card billing',
  /a charge without a card the host added themselves \(card_added_by = their login\)/.test(APIW) && /The sweep charges a host's first card bill only from a month HQ has said/.test(APIW));
check('no card, or before card charging starts: a Stripe invoice or payment link due on the bill day or the day it is sent',
  /If you have not added a card, or until we start charging your card, we send each bill as a Stripe invoice or payment link, due on your bill day or on the day we send it if that is later\./.test(c124), c124.slice(900, 1500));
check('extra players are $2 in the free month too (true of the code today: the free month does not stop a busy night charge), OK\'d on screen first',
  /each extra player on that night is \$2, in your free month too, you OK it on the screen before the game starts, and it goes on a later bill\. Nothing is charged for extra players without that OK\./.test(c124), c124);
check('a venue added part way is never charged before it joins or in the free month (vphCatchUp\'s floor)',
  /A venue added part way through a bill is never charged for days before it joins, or for days in your free month\./.test(c124) &&
  /if \(floor && floor > day\) day = floor;/.test(APIW), c124);
check('a host venue taken off part way through a bill stays on that bill', /A host venue taken off part way through a bill stays on that bill\./.test(c124), c124);
check('the short bill after calendar hand bills runs to the bill day, or the next one under VPH_MIN_CHARGE_CENTS (50 cents)',
  k('VPH_MIN_CHARGE_CENTS') === '50' &&
  /your next bill starts the day your last one ends and runs to your bill day \(or, if that comes to less than 50 cents, to the bill day after it\), and no day is billed twice\./.test(c124),
  [k('VPH_MIN_CHARGE_CENTS'), c124]);
check('a failed card: emailed, tried again at once on a new card (Stripe may retry too), paused after the second try (vpaFailuresBeforeSuspend(\'monthly\') is 2) until every card bill is paid',
  /function vpaFailuresBeforeSuspend\(plan\) \{ return plan === 'annual' \? 4 : 2; \}/.test(APIW) &&
  /const pause = tries >= vpaFailuresBeforeSuspend\('monthly'\);/.test(APIW) &&
  /method=eq\.card&status=eq\.invoiced&select=id&limit=1/.test(APIW) &&
  /'invoices\/' \+ encodeURIComponent\(b\.stripe_invoice_id\) \+ '\/pay', \{ payment_method: pm\.id, off_session: 'true' \}/.test(APIW) &&
  /If a card payment does not go through, we email you, and it is tried again as soon as you add a new card on your host page \(Stripe may also try it again on its own\); if it has still not gone through after the second try, your plan is paused until it is paid \(12\.10\), and it starts again as soon as every card bill is paid, unless we have paused it for another reason\./.test(c124), c124);
check('the unproven "try again over the next few days" is gone', c124.length > 0 && c124.indexOf('over the next few days') < 0, c124);
var c1210 = (function () { var a = s12.indexOf('<strong>12.10 '), b = s12.indexOf('</li>', a); return a >= 0 && b > a ? s12.slice(a, b) : ''; })();
check('12.10 names the card pause: a card payment still not through after the second try (12.4)',
  /If a bill is not paid by its due date, or a card payment has still not gone through after the second try \(12\.4\), or you breach these Terms, we may pause your plan, take host venues off it, or end it\./.test(c1210), c1210);
var c123 = (function () { var a = s12.indexOf('<strong>12.3 '), b = s12.indexOf('</li>', a); return a >= 0 && b > a ? s12.slice(a, b) : ''; })();
var c129 = (function () { var a = s12.indexOf('<strong>12.9 '), b = s12.indexOf('</li>', a); return a >= 0 && b > a ? s12.slice(a, b) : ''; })();
check('12.3: the host adds its own venues on its host page (/host-plan/venue-add, /host-plan/pub-new), or we add them with it',
  /You add each host venue to your plan on your host page, or we add it with you\./.test(c123) && /if \(path === '\/host-plan\/venue-add'\)/.test(APIW) && /if \(path === '\/host-plan\/pub-new'\)/.test(APIW), c123);
check('12.9: the host takes a venue off itself (/host-plan/venue-remove) or asks us; ending the plan is still by contacting us',
  /You can take a host venue off your plan at any time on your host page, or ask us to, and you can ask us at any time, by contacting us, to end your plan\./.test(c129) && /if \(path === '\/host-plan\/venue-remove'\)/.test(APIW) &&
  /the bill already made for that period stays as it is\./.test(c129), c129);
check('no refunds, and sections 2 to 5 replaced for a host plan, as before',
  /Except where required by law, bills already made are not refunded\. Sections 2, 3, 4 and 5 do not apply to a host plan: 12\.4, 12\.9 and 12\.10 do instead\.$/.test(c124), c124.slice(-200));

print('\n2. the old words are gone, house rules on the new ones');
check('no calendar month ahead, no due by the 1st, no part way through a month', c124.length > 0 && !/calendar month ahead|due by the 1st|part way through a month/.test(c124), c124);
check('no dash of any kind and no capital VenuePlay in 12.4', !/[‐-―-]/.test(c124.replace(/<[^>]+>/g, '')) && !/VenuePlay|Venueplay/.test(c124), c124);
check('no phone number in 12.4', !/\b0\d[\d ]{7,}|\+61|tel:/.test(c124), c124);

print('\n3. section 14 records the change, and the effective date does not move');
var LINE = '<p><strong>Changes on 23 December 2026.</strong> 12.4 (host plan billing): a host plan\'s first month is free of team charges, each bill now runs from your bill day (the day of the month your plan started) to the next, and from your first bill day on or after 1 February 2027 you pay by card on your bill day, with your authority for that charge and what happens when a card payment does not go through. 12.3 and 12.9 now say you add and take off your own host venues on your host page, and 12.10 says a plan can be paused when a card payment has not gone through. Nothing changed for venues.</p>';
check('section 14 has the dated 12.4 line, once', count(s14, LINE) === 1, s14.slice(-700));
check('and it comes after the 11 December line (the changes read oldest first)', s14.indexOf(LINE) > s14.indexOf('<strong>Changes on 11 December 2026.</strong>') && s14.indexOf('<strong>Changes on 11 December 2026.</strong>') > 0);
var PAGE_EFF = (/Effective date: ([0-9]+ [A-Za-z]+ [0-9]{4})/.exec(T) || [])[1];
check('the effective date stays 28 October 2026, the date the Worker records for every acceptance (no venue asked again)',
  PAGE_EFF === '28 October 2026' && /\nconst VPA_TERMS_EFFECTIVE = '28 October 2026';/.test(APIW) && /\nconst VPH_TERMS_VERSION = 'terms-2026-10-28';/.test(APIW), PAGE_EFF);


/* ============ 4. THE DATE IS ENFORCED: the real billing Worker, the real VPH_CARD_FIRST_DAY (no RIG_CARD_FIRST_DAY) ============ */
load('tools/rig-billing-worker.js');
vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };
function RSx(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
var STRIPE_CALLS = 0, LOCKS = {};
(function () { var f0 = globalThis.fetch; globalThis.fetch = function (u, o) {
  u = String(u);
  if (u.indexOf('api.stripe.com') >= 0) { STRIPE_CALLS++; return RSx(500, { error: { message: 'this suite has no Stripe' } }); }
  if (u.indexOf('/rest/v1/rpc/vp_help_hit') >= 0) { var hb = JSON.parse(o.body); var lk = LOCKS[hb.p_key] = LOCKS[hb.p_key] || { n: 0 }; lk.n++; return RSx(200, lk.n <= hb.p_limit); }
  if (/\/rest\/v1\/vp_host_events$/.test(u.split('?')[0]) && o && o.method === 'POST') { var oe = JSON.parse(o.body); if (!oe.at) oe.at = new Date().toISOString(); o = Object.assign({}, o, { body: JSON.stringify(oe) }); }
  return f0(u, o); }; })();
function U4(k) { return '37000000-0000-4000-8000-' + ('000000000000' + k).slice(-12); }
var ADM = U4(1), LA = U4(10), LB = U4(11), LC = U4(12), HA4 = U4(201), HB4 = U4(202), HC4 = U4(203);
function at4(iso) { var t = Date.parse(iso); Date.now = function () { return t; }; }
function world4() {
  DB = {}; sent.length = 0; LOCKS = {}; STRIPE_CALLS = 0;
  ENV.VPH_HOST_PLAN = '1'; ENV.VPH_HOST_CARD = 'charge';
  DB.vp_platform_admins = [{ auth_user_id: ADM, label: 'Dean', role: 'owner' }];
  function h(id, login, name) { return { id: id, auth_user_id: login, trading_name: name, contact_name: 'X', email: 'x@quiz.example', mobile: null, status: 'active', plan_on: true,
    billing_mode: 'manual', bill_day: null, src: 'hq', created_at: '2026-12-01T00:00:00Z', stripe_customer_id: 'cus_' + id.slice(-3), card_pm_id: 'pm_' + id.slice(-3),
    card_brand: 'visa', card_last4: '4242', card_exp: '12/30', card_added_at: '2027-01-02T00:00:00Z', card_added_by: login, nonpayment_paused_at: null }; }
  DB.vp_host_accounts = [h(HA4, LA, 'Jan Quiz'), h(HB4, LB, 'Feb Quiz'), h(HC4, LC, 'First Quiz')];
  DB.vp_host_venues = []; DB.vp_host_bills = []; DB.vp_admin_audit = [];
  /* Plan starts (HQ's "billing on", Brisbane days): A 14 Dec 2026 (free to 13 Jan, bill day the 14th), B 1 Jan 2027 (free to
     31 Jan, first bill 1 Feb), C 1 Dec 2026 (bill day the 1st: first bill 1 Jan). */
  DB.vp_host_events = [
    { id: U4(401), host_id: HA4, action: 'host_manual_billing', detail: { from: false, to: true, status: 'active' }, at: '2026-12-13T23:00:00Z' },
    { id: U4(402), host_id: HB4, action: 'host_manual_billing', detail: { from: false, to: true, status: 'active' }, at: '2026-12-31T23:00:00Z' },
    { id: U4(403), host_id: HC4, action: 'host_manual_billing', detail: { from: false, to: true, status: 'active' }, at: '2026-11-30T23:00:00Z' }];
}
function req4(body, who) { var txt = JSON.stringify(body); return { method: 'POST', url: 'https://api.example/admin/host-plan/card-start',
  headers: { get: function (k) { return String(k).toLowerCase() === 'authorization' && who ? 'Bearer ' + who : null; } },
  text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } }; }
function starts(id) { return DB.vp_host_events.filter(function (e) { return e.action === 'host_card_start' && e.host_id === id; }); }
function mailText(m) { return String((m && m.html) || '').replace(/<[^>]+>/g, ' ').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/\s+/g, ' '); }

async function part4() {
  print('\n4. the date is enforced by the billing Worker (VPH_CARD_FIRST_DAY)');
  check('one named constant holds the first card bill day, 2027-02-01', /\nconst VPH_CARD_FIRST_DAY = '2027-02-01';/.test(APIW) && (APIW.match(/VPH_CARD_FIRST_DAY = /g) || []).length === 1);   // the Worker's const is local to its eval: read it as text
  world4(); at4('2026-12-28T00:30:00Z');   // Mon 28 Dec 2026, 10:30am Brisbane
  var r = await vphCardStart(req4({ host_id: HA4, period_start: '2027-01-14' }, ADM), ENV, J);
  check('a host whose next bill is 14 Jan 2027: Start card billing for it is REFUSED, in plain words, and nothing is written',
    r.status === 400 && /^Card billing cannot start before 1 February 2027\./.test(r.body.error) && /14 January to 13 February 2027/.test(r.body.error) && /Nothing was changed\.$/.test(r.body.error) && starts(HA4).length === 0, r);
  var rc = await vphCardStart(req4({ host_id: HC4, period_start: '2027-01-01' }, ADM), ENV, J);
  check('a host whose next bill is 1 Jan 2027 (bill day the 1st): refused too', rc.status === 400 && /^Card billing cannot start before 1 February 2027\./.test(rc.body.error) && starts(HC4).length === 0, rc);
  var rb = await vphCardStart(req4({ host_id: HB4, period_start: '2027-02-01' }, ADM), ENV, J);
  check('a host whose first bill is 1 Feb 2027: accepted (1 February itself is allowed)', rb.status === 200 && rb.body.ok === true && starts(HB4).length === 1 && starts(HB4)[0].detail.period_start === '2027-02-01', rb);
  DB.vp_host_bills.push({ id: U4(501), host_id: HA4, period_start: '2027-01-14', period_end: '2027-02-14', teams: 10, amount_cents: 2500, method: 'manual', status: 'paid', venues: [], stripe_invoice_id: null, card_attempts: 0 });
  var ra = await vphCardStart(req4({ host_id: HA4, period_start: '2027-02-14' }, ADM), ENV, J);
  check('the 14th-day host once January went by hand: Start for 14 Feb 2027 is accepted', ra.status === 200 && ra.body.ok === true && starts(HA4).length === 1 && starts(HA4)[0].detail.period_start === '2027-02-14', ra);

  /* A Start pressed for a January bill BEFORE this guard (an old row): the charge still holds that bill. */
  world4(); at4('2027-01-14T00:30:00Z');
  DB.vp_host_events.push({ id: U4(450), host_id: HA4, action: 'host_card_start', detail: { period_start: '2027-01-14' }, at: '2027-01-05T00:00:00Z' });
  var h = DB.vp_host_accounts[0];
  var held = await vphCardChargeOne(ENV, h, '2027-01-14', '2027-02-14');
  check('a January bill with an old Start on record is NOT charged: held, no Stripe call, no bill made',
    held && /^Card billing cannot start before 1 February 2027/.test(held.held) && STRIPE_CALLS === 0 && DB.vp_host_bills.length === 0 &&
    DB.vp_host_events.some(function (e) { return e.action === 'host_card_held' && e.detail.period_start === '2027-01-14'; }), [held, STRIPE_CALLS]);

  /* The staff CARD HOLD email. */
  world4(); at4('2027-01-05T00:30:00Z');
  var told = await vphCardHoldTell(ENV, HA4, Date.now());
  var m = sent[0] || {}, t = mailText(m);
  check('CARD HOLD for a 14th-day host in January: one email', told === true && sent.length === 1, sent.map(function (x) { return x.subject; }));
  check('...it never tells HQ to press Start before 14 January', t.indexOf('before 14 January 2027') < 0 && String(m.subject).indexOf('start before 14 January') < 0, [m.subject, t.slice(0, 600)]);
  check('...it says card billing cannot start before 1 February 2027, to send their bills by hand until the February bill day (14 February 2027), and to press Start BEFORE that day or that month can\'t be billed (review r2 MUST-1: pressed 3 days late, February is lost)',
    t.indexOf('Jan Quiz added a card. Card billing cannot start before 1 February 2027: send their bills by hand until 14 February 2027 (starting with 14 January to 13 February 2027) and record them, then press Start card billing in HQ > Hosts before 14 February 2027 or that month can\'t be billed.') >= 0, t.slice(0, 900));
  check('...it never says "on or after" the bill day', t.indexOf('on or after the bill day') < 0, t.slice(0, 900));
  check('...its subject names the first card bill day', /CARD HOLD: Jan Quiz \(card billing from 14 February 2027\)/.test(String(m.subject)), m.subject);
  check('...and it keeps "Nothing is charged to the card until you press it."', t.indexOf('Nothing is charged to the card until you press it.') >= 0, t);
  sent.length = 0;
  var toldB = await vphCardHoldTell(ENV, HB4, Date.now()), tb = mailText(sent[0]);
  check('CARD HOLD for a host whose first bill is 1 Feb 2027: the words as before (press Start before 1 February 2027)',
    toldB === true && tb.indexOf('Feb Quiz added a card: press Start card billing in HQ > Hosts before 1 February 2027 or that month can\'t be billed.') >= 0 &&
    /CARD HOLD: Feb Quiz \(start before 1 February 2027\)/.test(String(sent[0] && sent[0].subject)), [sent[0] && sent[0].subject, tb.slice(0, 500)]);
  /* A host billed by calendar month (bill day the 1st) then moved to its own bill day (the 14th): its next bill is the short
     1 to 13 January, then 14 January to 13 February, both before February (review r2 SHOULD-3). */
  world4(); at4('2026-12-28T00:30:00Z'); sent.length = 0;
  DB.vp_host_events.push({ id: U4(404), host_id: HC4, action: 'host_manual_billing', detail: { from: false, to: true, status: 'active' }, at: '2026-12-31T00:00:00Z' });
  DB.vp_host_events = DB.vp_host_events.filter(function (e) { return e.id !== U4(403); });
  DB.vp_host_events.push({ id: U4(405), host_id: HC4, action: 'host_manual_billing', detail: { from: false, to: true, status: 'active' }, at: '2026-10-13T23:00:00Z' });
  DB.vp_host_bills.push({ id: U4(502), host_id: HC4, period_start: '2026-12-01', period_end: '2027-01-01', teams: 10, amount_cents: 2500, method: 'manual', status: 'paid', venues: [], stripe_invoice_id: null, card_attempts: 0 });
  var nbC = await vphNextBillFor(ENV, HC4, Date.now());
  var toldC = await vphCardHoldTell(ENV, HC4, Date.now()), tc = mailText(sent[0]);
  check('CARD HOLD for a calendar-month host whose next bill is the short 1 to 13 January: it says EVERY bill by hand until 14 February 2027, and Start before it',
    nbC.ps === '2027-01-01' && toldC === true &&
    tc.indexOf('First Quiz added a card. Card billing cannot start before 1 February 2027: send their bills by hand until 14 February 2027 (starting with 1 to 13 January 2027) and record them, then press Start card billing in HQ > Hosts before 14 February 2027 or that month can\'t be billed.') >= 0, [nbC.ps, tc.slice(0, 700)]);
  check('...and its second line says press it once EVERY bill before 14 February 2027 is recorded',
    tc.indexOf('Nothing is charged to the card until you press it. Press it only once every bill before 14 February 2027 is recorded, so the next bill is the first card bill.') >= 0, tc.slice(300, 1100));
}
part4().catch(function (e) { check('part 4 ran without throwing', false, String(e && e.stack || e)); }).then(function () {
  print(bad ? '\nFAILED ' + bad + ' of ' + ran + ' checks' : '\nALL ' + ran + ' CHECKS PASSED');
});
