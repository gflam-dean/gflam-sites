/* RECEIPTS AND BILLING EMAILS IN PLAIN WORDS, RUN (Dean, 30 Oct 2026).

   Dean: tax invoices are issued by Stripe, and the name a venue deals with is "venueplay, ABN
   35 679 383 049". Never "Gflam Group" on anything a venue sees, and never "founding".

   Three rules, each checked on the html the billing Worker hands to Resend:
     (a) a Stripe line written from the product name ("1 Player x Founding Membership (Monthly)
         (at $2.50 / month)") is printed in plain words, "venueplay plan (monthly)". The Stripe
         product keeps its name; only what our emails print changes (vpaPlainLineDesc).
     (b) the paid-invoice email DELIVERS Stripe's tax invoice (Dean, 31 Oct 2026: "I thought we were
         delivering the Stripe tax invoice") and is itself the payment RECEIPT (Dean, 5 Nov 2026: "make
         the email a payment receipt, with a clear View your tax invoice button. Don't call the email
         itself a tax invoice unless it is one"): its subject is "Your venueplay receipt: $x paid", its
         GST box says "Prices include GST. venueplay, ABN ..." and never "Tax invoice", and "View your
         tax invoice" opens Stripe's hosted invoice, with the PDF beside it.
     (c) the business name line reads "venueplay, ABN 35 679 383 049".

   It RUNS the shipped senders (the receipt, the payment reminder, the declined card for a
   subscription and for an extras invoice, the plan moved up, the welcome) with only fetch and the
   database replaced, and reads what a venue would read: tags and comments gone, entities as text.
   The billing page's own words are run in Chrome by tools/billing-words-in-chrome.test.py.

   Run from the repo root:  jsc tools/test-receipts-plain-words.js
*/
var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js')
  .replace(/^export default/m, 'var _d =')
  .replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '')
  .replace(/^export\s*\{[^}]*\}\s*;?/mg, '');
console = { log: function () {}, warn: function () {}, error: function () {} };
(0, eval)(src);

var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); } }
function drain() { if (typeof drainMicrotasks === 'function') drainMicrotasks(); }
function visible(html) {
  return String(html || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&middot;/g, '·').replace(/&times;/g, '×').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
var NAME_LINE = 'venueplay, ABN 35 679 383 049';
function clean(where, text) {
  check(where + ': never "founding"', !/founding/i.test(text), (text.match(/.{0,40}founding.{0,40}/i) || [])[0]);
  check(where + ': never Gflam', !/gflam/i.test(text), (text.match(/.{0,40}gflam.{0,40}/i) || [])[0]);
}

var sent = [];
fetch = function (url, opts) {
  url = String(url);
  var m = /\/emails\/([a-z-]+\.html)$/.exec(url);
  if (m) { var tpl = readFile('venueplay/emails/' + m[1]); return Promise.resolve({ ok: true, status: 200, text: function () { return Promise.resolve(tpl); } }); }
  if (/api\.resend\.com/.test(url)) { sent.push(JSON.parse(opts.body)); return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ id: 'e1' }); }, text: function () { return Promise.resolve('{}'); } }); }
  return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve([]); }, text: function () { return Promise.resolve('[]'); } });
};
vpaInsert = function () { return Promise.resolve({}); };
vpaSelect = function (env, table, q) {
  if (table === 'venueplay_founding') return Promise.resolve([{ id: 'f1', contact_email: 'owner@pub.com', payment_reminders: true }]);
  if (table === 'vp_venues') return Promise.resolve([{ id: 'v1', name: 'The Royal Hotel' }]);
  if (/plan_uplift_after_three_big_nights/.test(q || '')) return Promise.resolve([{ id: 'aud1', target: 'venue:v1', created_at: '2026-10-20T00:00:00Z', detail: { from: 40, to: 60, nights: [52, 55, 58], effective: 'next_invoice' } }]);
  return Promise.resolve([]);
};
var ENV = { RESEND_API_KEY: 'k', SITE_URL: 'https://venueplay.com.au' };
function last() { return sent[sent.length - 1] || {}; }

/* The lines as Stripe writes them for a founding venue: the subscription line from the product
   name, a proration line, a big night, and a venue's free-month credit. */
var MONTHLY = '1 Player × Founding Membership (Monthly) (at $2.50 / month)';
var PRORATE = 'Remaining time on 12 × Founding Membership (Annual) after 01 Oct 2026';
var BIGNIGHT = 'Big night extra players - The Royal Hotel - 12 over 100 at $2.00';
function invoice(extra) {
  var o = { id: 'in_1', number: 'ABC-0001', customer: 'cus_1', customer_email: 'owner@pub.com', amount_paid: 6650, amount_due: 6650,
    customer_name: 'Royal Hotel Pty Ltd', hosted_invoice_url: 'https://invoice.stripe.com/i/acct_x/test_1', invoice_pdf: 'https://pay.stripe.com/invoice/acct_x/test_1/pdf',
    next_payment_attempt: 1790000000, billing_reason: 'subscription_cycle',
    lines: { data: [{ description: MONTHLY, amount: 250, quantity: 1 }, { description: PRORATE, amount: 4000, quantity: 12 }, { description: BIGNIGHT, amount: 2400, quantity: 12 }] } };
  for (var k in (extra || {})) o[k] = extra[k];
  return o;
}

async function main() {
  print('(a) A Stripe line is printed in plain words');
  var P = vpaPlainLineDesc;
  check('the subscription line: "1 Player × venueplay plan (monthly) (at $2.50 / month)"', P(MONTHLY) === '1 Player × venueplay plan (monthly) (at $2.50 / month)', P(MONTHLY));
  check('a proration line keeps its quantity and its date', P(PRORATE) === 'Remaining time on 12 × venueplay plan (annual) after 01 Oct 2026', P(PRORATE));
  check('the other product names Stripe has had: "Founding Monthly", "VenuePlay Founding Membership"',
        P('3 × Founding Monthly') === '3 × venueplay plan (monthly)' && P('VenuePlay Founding Membership') === 'venueplay plan', [P('3 × Founding Monthly'), P('VenuePlay Founding Membership')]);
  check('"founding rate" reads "your rate"; a stray "founding" goes', P('Held at the founding rate') === 'Held at your rate' && !/founding/i.test(P('Founding venue discount')), [P('Held at the founding rate'), P('Founding venue discount')]);
  check('"Gflam Group Pty Ltd" in a description reads venueplay', P('Gflam Group Pty Ltd subscription') === 'venueplay subscription', P('Gflam Group Pty Ltd subscription'));
  check('a line with nothing to change is left exactly as Stripe wrote it', P(BIGNIGHT) === BIGNIGHT && P('The Jolly Jess: 1 extra player, full month') === 'The Jolly Jess: 1 extra player, full month');
  check('the big-night count still reads Stripe\'s own line (12 extra players over 1 night)',
        (function () { var o = vpaOverageFromInvoice(invoice()); return o.nights === 1 && o.players === 12 && o.cents === 2400; })(), vpaOverageFromInvoice(invoice()));

  print('\n(b) and (c) The paid invoice: the tax invoice / receipt, linking the Stripe payment record');
  sent = [];
  await vpaFireInvoiceEmail(ENV, invoice());
  var r = last(), rt = visible(r.html);
  check('CONTROL: the receipt was sent, with its lines', !!r.html && rt.indexOf('What this is for') !== -1, r.subject);
  clean('receipt', rt + ' ' + (r.subject || ''));
  check('the GST box: "Prices include GST. venueplay, ABN 35 679 383 049." and the email never calls itself a tax invoice in its small print', rt.indexOf('Prices include GST. ' + NAME_LINE + '.') !== -1 && rt.indexOf('Tax invoice.') === -1, rt.slice(-700));
  check('the subject: "Your venueplay receipt: $66.50 paid"', r.subject === 'Your venueplay receipt: $66.50 paid', r.subject);
  check('the inbox preview: "Paid $66.50. Your tax invoice and receipt ABC-0001."', rt.indexOf('Paid $66.50. Your tax invoice and receipt ABC-0001.') !== -1, rt.slice(0, 160));
  check('the title is "Tax invoice / receipt" and the body: "Thanks, your payment has gone through. This is your tax invoice and receipt, number ABC-0001."', rt.indexOf('Tax invoice / receipt Thanks, your payment has gone through. This is your tax invoice and receipt, number ABC-0001.') !== -1, rt.slice(0, 300));
  check('Stripe\'s page is never called a tax invoice: "View the Stripe payment record" and "download the Stripe record as a PDF"; no "View your tax invoice"', rt.indexOf('View the Stripe payment record') !== -1 && rt.indexOf('View your tax invoice') === -1 && rt.indexOf('one tap away') === -1, rt.slice(-900));
  check('Billed to: Stripe\'s customer name, HTML escaped (no raw tag)', rt.indexOf('Billed to Royal Hotel Pty Ltd') !== -1 && r.html.indexOf('Royal Hotel Pty Ltd') !== -1, rt.slice(0, 300));
  sent = [];
  await vpaFireInvoiceEmail(ENV, invoice({ customer_name: '<b>Pub & Co</b>' }));
  check('Billed to: a name with markup is escaped, never raw', last().html.indexOf('<b>Pub') === -1 && last().html.indexOf('&lt;b&gt;Pub &amp; Co&lt;/b&gt;') !== -1, last().html.slice(0, 200));
  sent = [];
  var savedSel = vpaSelect;
  vpaSelect = function (env, table, q) { if (table === 'venueplay_founding' && /venue_name/.test(q || '')) return Promise.resolve([{ venue_name: 'The Royal Hotel', is_group: false }]); return savedSel(env, table, q); };
  await vpaFireInvoiceEmail(ENV, invoice({ customer_name: '   ' }));
  check('Billed to: no customer name falls back to the venue name', visible(last().html).indexOf('Billed to The Royal Hotel') !== -1, visible(last().html).slice(0, 300));
  sent = [];
  vpaSelect = function (env, table, q) { if (table === 'venueplay_founding' && /venue_name/.test(q || '')) return Promise.resolve([{ venue_name: 'Group Name', is_group: true }]); return savedSel(env, table, q); };
  await vpaFireInvoiceEmail(ENV, invoice({ customer_name: null }));
  check('Billed to: a group account with no customer name shows NO "Billed to" line (never empty, never a guess)', visible(last().html).indexOf('Billed to') === -1 && last().html.indexOf('Billed to') === -1, visible(last().html).slice(0, 300));
  sent = [];
  vpaSelect = function () { return Promise.reject(new Error('db down')); };
  await vpaFireInvoiceEmail(ENV, invoice({ customer_name: '' }));
  check('Billed to: the lookup failing still sends the receipt, with no "Billed to" line', !!last().html && visible(last().html).indexOf('Billed to') === -1, last().subject);
  vpaSelect = savedSel;
  sent = [];
  await vpaFireInvoiceEmail(ENV, invoice());
  r = last(); rt = visible(r.html);
  check('the page title: "Your venueplay receipt"', /<title>Your venueplay receipt<\/title>/.test(r.html));
  check('the subscription line reads "1 player at $2.50 each", one plain line (Dean, 5 Nov 2026 round 6)', rt.indexOf('What this is for 1 player at $2.50 each $2.50') !== -1 && rt.indexOf('venueplay plan, monthly') === -1, rt.slice(0, 600));
  check('the proration line reads "venueplay plan (annual)"', rt.indexOf('12 × venueplay plan (annual)') !== -1);
  check('the big night is still counted on it: 12 extra players over 1 big night', rt.indexOf('12 extra players') !== -1 && rt.indexOf('1 big night') !== -1);
  check('"View the Stripe payment record" opens Stripe\'s hosted invoice, and "download the Stripe record as a PDF" its PDF',
    /<a href="https:\/\/invoice\.stripe\.com\/i\/acct_x\/test_1"[^>]*>View the Stripe payment record<\/a>/.test(r.html) && /<a href="https:\/\/pay\.stripe\.com\/invoice\/acct_x\/test_1\/pdf"[^>]*>download the Stripe record as a PDF<\/a>/.test(r.html));
  check('it ends on "Thank you for being with us."', rt.indexOf('Thank you for being with us.') !== -1 && rt.indexOf('backing us early') === -1);
  check('the business name line in the small print: "' + NAME_LINE + '"', rt.indexOf('venueplay.com.au · ' + NAME_LINE) !== -1, rt.slice(-300));

  print('\nThe payment reminder');
  sent = [];
  await vpaFireUpcomingEmail(ENV, invoice({ amount_paid: 0 }));
  var u = last(), ut = visible(u.html);
  check('CONTROL: the reminder was sent', !!u.html, u.subject);
  clean('payment reminder', ut + ' ' + (u.subject || ''));
  check('its lines are in plain words', ut.indexOf('What this is for 1 player at $2.50 each $2.50') !== -1, ut.slice(0, 500));
  check('the business name line: "' + NAME_LINE + '"', ut.indexOf('venueplay.com.au · ' + NAME_LINE) !== -1, ut.slice(-300));

  print('\nThe declined card');
  sent = [];
  await vpaFirePaymentFailedEmail(ENV, invoice({ billing_reason: 'subscription_cycle' }), undefined, { code: 'expired_card', message: '' });
  var f = last(), ft = visible(f.html);
  check('CONTROL: the declined-card email was sent', !!f.html, f.subject);
  clean('declined card (subscription)', ft + ' ' + (f.subject || ''));
  check('a failed payment says "for your venueplay subscription" (it is not a receipt, so the name is lowercase)', ft.indexOf('for your venueplay subscription') !== -1, ft.slice(0, 300));
  check('it carries the business name line now: "' + NAME_LINE + '"', ft.indexOf('venueplay.com.au · ' + NAME_LINE) !== -1, ft.slice(-300));
  sent = [];
  await vpaFirePaymentFailedEmail(ENV, invoice({ billing_reason: 'manual', lines: { data: [{ description: '2 × Founding Membership (Monthly) (at $2.50 / month)', amount: 500 }] } }), { moved: false }, { code: 'insufficient_funds', message: '' });
  var f2 = last(), f2t = visible(f2.html);
  clean('declined card (a line named from the product)', f2t);
  check('a charge named by its line names it in plain words: "for 2 × venueplay plan (monthly)"', f2t.indexOf('for 2 × venueplay plan (monthly) (at $2.50 / month)') !== -1, f2t.slice(0, 300));

  print('\nThe plan moved up');
  sent = [];
  await vpaFirePlanUpliftEmail(ENV, 'cus_1');
  var p = last(), pt = visible(p.html);
  check('CONTROL: the plan-moved-up email was sent', !!p.html, p.subject);
  clean('plan moved up', pt + ' ' + (p.subject || ''));
  check('the business name line: "' + NAME_LINE + '"', pt.indexOf('venueplay.com.au · ' + NAME_LINE) !== -1, pt.slice(-300));

  print('\nThe welcome, for a venue on the offer');
  sent = [];
  await vpaFireWelcome(ENV, { metadata: { tier: 'founding' } }, { contact_email: 'owner@pub.com', contact_name: 'Sam', plan: 'monthly', max_seats: 40 },
    [{ name: 'The Royal Hotel', seats: 40, slug: 'the-royal-hotel-4220' }], false);
  var w = last(), wt = visible(w.html);
  check('CONTROL: the welcome was sent', !!w.html, w.subject);
  clean('welcome', wt + ' ' + (w.subject || ''));
  check('it names venueplay and the ABN', /venueplay · ABN 35 679 383 049|venueplay, ABN 35 679 383 049/.test(wt), wt.slice(-300));

  /* BILLING EMAILS ONLY 7AM TO 5PM QUEENSLAND TIME (Dean, 9 Nov 2026: "send only 7am to 5pm. Anything that would go
     outside that is held to 7am"). Brisbane is UTC+10 with no daylight saving. Every day, weekends included.
     Held means Resend's scheduled_at, so the four senders are run at a fixed clock and the message they hand
     Resend is read. */
  print('\nBilling emails go 7am to 5pm Brisbane, every day; anything outside is held to 7am');
  var realNow = Date.now, AUD = [];
  var realInsert = vpaInsert;
  vpaInsert = function (env, table, row) { AUD.push(row); return Promise.resolve({}); };
  function bne(ymd, hm) { return Date.parse(ymd + 'T' + hm + ':00Z') - 10 * 3600000; }   // a Brisbane wall clock as ms
  function at(ms) { Date.now = function () { return ms; }; }
  var S = vpaBillingSendAt;
  check('06:59 Brisbane is held to 7:00 the same morning', S(bne('2026-11-10', '06:59')) === bne('2026-11-10', '07:00'), new Date(S(bne('2026-11-10', '06:59'))).toISOString());
  check('07:00 Brisbane goes now', S(bne('2026-11-10', '07:00')) === null);
  check('16:59 Brisbane goes now', S(bne('2026-11-10', '16:59')) === null);
  check('17:00 Brisbane is held to 7:00 the next morning', S(bne('2026-11-10', '17:00')) === bne('2026-11-11', '07:00'), new Date(S(bne('2026-11-10', '17:00'))).toISOString());
  check('11:30pm Brisbane is held to 7:00 the next morning', S(bne('2026-11-10', '23:30')) === bne('2026-11-11', '07:00'));
  check('2am Brisbane (14:00 UTC the day before) is held to 7:00 that Brisbane morning', S(bne('2026-11-10', '02:00')) === bne('2026-11-10', '07:00'));
  check('a Saturday at 10am goes now (its own window, every day, not the Monday to Friday one)', S(bne('2026-11-14', '10:00')) === null);
  check('a Saturday at 9pm is held to Sunday 7am, not Monday', S(bne('2026-11-14', '21:00')) === bne('2026-11-15', '07:00'));
  check('the 31st at 8pm is held to 7am on the 1st of the next month', S(bne('2026-12-31', '20:00')) === bne('2027-01-01', '07:00'));

  var four = [
    ['the receipt', function () { return vpaFireInvoiceEmail(ENV, invoice()); }, 'invoice_receipt_email'],
    ['the payment coming up', function () { return vpaFireUpcomingEmail(ENV, invoice({ amount_paid: 0 })); }, 'invoice_upcoming_email'],
    ['the payment that did not go through', function () { return vpaFirePaymentFailedEmail(ENV, invoice({ billing_reason: 'subscription_cycle' }), undefined, { code: 'expired_card', message: '' }); }, 'payment_failed_email'],
    ['the plan moved up', function () { return vpaFirePlanUpliftEmail(ENV, 'cus_1'); }, 'plan_uplift_email'],
  ];
  for (var q = 0; q < four.length; q++) {
    var nm = four[q][0];
    at(bne('2026-11-10', '02:00')); sent = []; AUD = [];
    await four[q][1]();
    var held = last(), row = AUD.filter(function (x) { return x.action === four[q][2]; })[0] || {};
    check(nm + ' at 2am Brisbane is handed to Resend held to 7:00am (scheduled_at 2026-11-09T21:00:00.000Z)', sent.length === 1 && held.scheduled_at === '2026-11-09T21:00:00.000Z', [sent.length, held.scheduled_at]);
    check(nm + ': the audit row says when it goes (held_until)', row.detail && row.detail.held_until === '2026-11-09T21:00:00.000Z', row.detail);
    at(bne('2026-11-10', '10:00')); sent = []; AUD = [];
    await four[q][1]();
    check(nm + ' at 10am Brisbane goes straight away (no scheduled_at)', sent.length === 1 && !('scheduled_at' in last()), last().scheduled_at);
    at(bne('2026-11-10', '17:05')); sent = [];
    await four[q][1]();
    check(nm + ' at 5:05pm Brisbane is held to 7:00am tomorrow', last().scheduled_at === new Date(bne('2026-11-11', '07:00')).toISOString(), last().scheduled_at);
  }
  Date.now = realNow; vpaInsert = realInsert;

  print('');
  print(fails ? (fails + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
}
var done = false, err = null;
main().then(function () { done = true; }, function (e) { err = e; done = true; });
for (var i = 0; i < 400 && !done; i++) drain();
if (err) { print('  FAIL the suite threw: ' + (err && err.stack || err)); fails++; }
if (!done) { print('  FAIL the suite never finished'); fails++; }
if (fails) throw new Error(fails + ' failed');
