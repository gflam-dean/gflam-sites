/* TERMS 12.4 TEXT A: HOST CARD BILLING (INBOX 1334 (1), Dean 23 Dec 2026 "Turn on card payments for hosts").

   Before VPH_HOST_CARD goes to 'charge', 12.4 of venueplay/terms.html must say what the billing Worker does: the free first
   month and the bill day (vphNextBill, vphAnnivIn), month-ahead bills that run bill day to bill day, the host's own card
   charged on the bill day or in the VPH_LATE_DAYS after, the hand bill for a host with no card or not yet started, a short
   bill under VPH_MIN_CHARGE_CENTS folded into the next, and the pause at the second failed try (vphCardInvoiceFailed,
   vpaFailuresBeforeSuspend('monthly')) lifted once every card bill is paid (vphCardUnpause). Source: Text A in
   builds/terms-124-card-15dec.md, re-applied by hand onto the current page (builds/r13-terms-124-23dec.md), with the date
   card charging starts written into it: "From the bill made for February 2027".

   READS the page and the billing Worker. Where a sentence states a number the Worker holds, the check reads that number
   from the Worker too, so a change to either side goes red here. The effective date stays 28 October 2026 (as for the
   11 December section 12): the change is recorded by its own dated line in section 14, and the Worker's Terms date is
   held equal to the page's, so no venue is asked to accept again.

   Run from the repo root:  jsc tools/test-terms-124-card-23dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (!c && saw !== undefined ? '   saw: ' + (typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); if (!c) bad++; }
function count(hay, needle) { var n = 0, i = -1; while ((i = hay.indexOf(needle, i + 1)) >= 0) n++; return n; }

var T = readFile('venueplay/terms.html');
var API = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
function section(n) {
  var a = T.search(new RegExp('<h2>' + n + '\\.\\s')), b = T.search(new RegExp('<h2>' + (n + 1) + '\\.\\s'));
  return (a >= 0 && b > a) ? T.slice(a, b) : '';
}
var s12 = section(12), s14 = section(14);
var c124 = (function () { var a = s12.indexOf('<strong>12.4 '), b = s12.indexOf('</li>', a); return a >= 0 && b > a ? s12.slice(a, b) : ''; })();
function k(name) { var m = new RegExp('\\nconst ' + name + ' = ([^;]+);').exec(API); return m ? m[1].trim() : null; }
var WHEN = 'From the bill made for February 2027';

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
  /return y \+ '-' \+ String\(m\)\.padStart\(2, '0'\) \+ '-' \+ String\(Math\.min\(a, vphDim\(y, m\)\)\)/.test(API), c124.slice(0, 600));
check('billed each month ahead on the bill day, each bill from one bill day to the day before the next, per team per month',
  /After your free month your plan is billed each month ahead, on your bill day\. Each bill covers your bill day to the day before your next bill day, for the number of teams you have set at each host venue, per team per month, at our host plan rate, and it shows on your host page\./.test(c124), c124.slice(0, 900));
check('THE DATE: card payment starts from the bill made for February 2027, said once in 12.4',
  count(c124, WHEN) === 1 && c124.indexOf(WHEN + ', you pay by card, the same way a venue pays: ') >= 0, c124.slice(600, 1300));
check('the card is the host\'s own, charged on the bill day or in the VPH_LATE_DAYS (2) after, with a receipt by email',
  k('VPH_LATE_DAYS') === '2' &&
  /you pay by card, the same way a venue pays: you add the card yourself on your host page, we charge it on your bill day \(or, if we cannot charge it that day, in the two days after\), and we email you a receipt\./.test(c124),
  [k('VPH_LATE_DAYS'), c124.slice(600, 1300)]);
check('the Worker charges only a card the host added themselves (card_added_by) and only from the month HQ started card billing',
  /a charge without a card the host added themselves \(card_added_by = their login\)/.test(API) && /The sweep charges a host's first card bill only from a month HQ has said/.test(API));
check('no card, or before card charging starts: a Stripe invoice or payment link due on the bill day or the day it is sent',
  /If you have not added a card, or until we start charging your card, we send each bill as a Stripe invoice or payment link, due on your bill day or on the day we send it if that is later\./.test(c124), c124.slice(900, 1500));
check('extra players are $2 in the free month too (true of the code today: the free month does not stop a busy night charge), OK\'d on screen first',
  /each extra player on that night is \$2, in your free month too, you OK it on the screen before the game starts, and it goes on a later bill\. Nothing is charged for extra players without that OK\./.test(c124), c124);
check('a venue added part way is never charged before it joins or in the free month (vphCatchUp\'s floor)',
  /A venue added part way through a bill is never charged for days before it joins, or for days in your free month\./.test(c124) &&
  /if \(floor && floor > day\) day = floor;/.test(API), c124);
check('a host venue taken off part way through a bill stays on that bill', /A host venue taken off part way through a bill stays on that bill\./.test(c124), c124);
check('the short bill after calendar hand bills runs to the bill day, or the next one under VPH_MIN_CHARGE_CENTS (50 cents)',
  k('VPH_MIN_CHARGE_CENTS') === '50' &&
  /your next bill starts the day your last one ends and runs to your bill day \(or, if that comes to less than 50 cents, to the bill day after it\), and no day is billed twice\./.test(c124),
  [k('VPH_MIN_CHARGE_CENTS'), c124]);
check('a failed card is emailed and retried; paused after the second try (vpaFailuresBeforeSuspend(\'monthly\') is 2) until every card bill is paid',
  /function vpaFailuresBeforeSuspend\(plan\) \{ return plan === 'annual' \? 4 : 2; \}/.test(API) &&
  /const pause = tries >= vpaFailuresBeforeSuspend\('monthly'\);/.test(API) &&
  /method=eq\.card&status=eq\.invoiced&select=id&limit=1/.test(API) &&
  /If a card payment does not go through, we email you and try again over the next few days; if it has still not gone through after the second try, your plan is paused until it is paid \(12\.10\), and it starts again as soon as every card bill is paid, unless we have paused it for another reason\./.test(c124), c124);
check('no refunds, and sections 2 to 5 replaced for a host plan, as before',
  /Except where required by law, bills already made are not refunded\. Sections 2, 3, 4 and 5 do not apply to a host plan: 12\.4, 12\.9 and 12\.10 do instead\.$/.test(c124), c124.slice(-200));

print('\n2. the old words are gone, house rules on the new ones');
check('no calendar month ahead, no due by the 1st, no part way through a month', c124.length > 0 && !/calendar month ahead|due by the 1st|part way through a month/.test(c124), c124);
check('no dash of any kind and no capital VenuePlay in 12.4', !/[‐-―-]/.test(c124.replace(/<[^>]+>/g, '')) && !/VenuePlay|Venueplay/.test(c124), c124);
check('no phone number in 12.4', !/\b0\d[\d ]{7,}|\+61|tel:/.test(c124), c124);

print('\n3. section 14 records the change, and the effective date does not move');
var LINE = '<p><strong>Changes on 23 December 2026.</strong> 12.4 (host plan billing): a host plan\'s first month is free of team charges, each bill now runs from your bill day (the day of the month your plan started) to the next, and from the bill made for February 2027 you pay by card on your bill day, with what happens when a card payment does not go through. Nothing changed for venues.</p>';
check('section 14 has the dated 12.4 line, once', count(s14, LINE) === 1, s14.slice(-700));
check('and it comes after the 11 December line (the changes read oldest first)', s14.indexOf(LINE) > s14.indexOf('<strong>Changes on 11 December 2026.</strong>') && s14.indexOf('<strong>Changes on 11 December 2026.</strong>') > 0);
var PAGE_EFF = (/Effective date: ([0-9]+ [A-Za-z]+ [0-9]{4})/.exec(T) || [])[1];
check('the effective date stays 28 October 2026, the date the Worker records for every acceptance (no venue asked again)',
  PAGE_EFF === '28 October 2026' && /\nconst VPA_TERMS_EFFECTIVE = '28 October 2026';/.test(API) && /\nconst VPH_TERMS_VERSION = 'terms-2026-10-28';/.test(API), PAGE_EFF);

print(bad ? '\nFAILED ' + bad + ' of ' + ran + ' checks' : '\nALL ' + ran + ' CHECKS PASSED');
