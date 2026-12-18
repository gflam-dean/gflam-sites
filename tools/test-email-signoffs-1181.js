/* THE VENUE EMAILS: THE NUMBER ONCE, AND A SIGN-OFF ON EVERY ONE (main 1181 (a) and (b), 7 Dec 2026; reports/a8-mac-and-b3-7dec.md B1 to B8).

   B1 (MUST): the shared venue foot (vpaSupportPhoneLines) printed 07 5228 3667 TWICE in 9 emails ("Need us? Call 07 5228 3667." /
   "If a game is on right now, press 2." / "Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).").
   Now ONE help line. This RUNS each of those emails (12 variants) and counts the number in what a reader sees: exactly 1.
   B2, B3, B5, B8: the receipt, the payment reminder, the failed payment (3 kinds), the plan moving up, the cancellation confirmed
   (paid and free month), the invite back and the monthly report had no sign-off. Now, the last thing before the foot:
     account manager set   -> "Cheers," / "<First>" / "the venueplay team"
     no manager, Dean as manager, a FAILED manager read, an account whose venues have different managers -> "Cheers," / "The venueplay team"
   The mailing-list confirmation (a subscriber has no manager) is always the team.
   B4: the player removal note was signed "venueplay": now "The venueplay team".
   B7: the contact-form thank-you's "P 07 5228 3667, ..." is the one help line (tools/test-help-desk.js and
   tools/test-help-saved-replies.js hold every category; this holds the website form's sales ticket once more).
   The goodbye ("Cheers, / the venueplay team", main: keep) is only held to the number once here.

   The whole billing Worker is run with the database, the HQ team read and Resend faked: nothing leaves this process.
   Run from the repo root:  jsc tools/test-email-signoffs-1181.js */
var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js')
  .replace(/^export default/m, 'var _d =')
  .replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '')
  .replace(/^export\s*\{[^}]*\}\s*;?/mg, '');
console = { log: function () {}, warn: function () {}, error: function () {} };
(0, eval)(src);

var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); } }
function drain() { if (typeof drainMicrotasks === 'function') { drainMicrotasks(); drainMicrotasks(); drainMicrotasks(); } }
function visible(html) {
  return String(html || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/(p|div|td|tr|h1|h2|h3|li|table)>|<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')
    .replace(/&middot;/g, '.').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/ /g, ' ').replace(/\s+/g, ' ');
}
function count(hay, needle) { var n = 0, i = -1; while ((i = String(hay).indexOf(needle, i + 1)) !== -1) n++; return n; }
var NUMBER = '07 5228 3667';
var ONE = 'Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).';
var SIGN_AM = 'Cheers,<br>Harry<br>the venueplay team</p>';
var SIGN_TEAM = 'Cheers,<br>The venueplay team</p>';

/* ---- the fakes ---- */
/* Each invite back rendered here is its own tap, minutes apart: the one-invite-per-venue-in-ten-minutes counter (audit 18 Dec, L3,
   proven in tools/test-hq-audit-18dec.js) is not what this suite reads, so it always says yes here. Every other counter is as shipped. */
var realHelpLimit = helpLimit;
helpLimit = function (env, key, limit, secs) { return /^invite-back:/.test(String(key)) ? Promise.resolve(true) : realHelpLimit(env, key, limit, secs); };
var sent = [];
fetch = function (url, opts) {
  url = String(url);
  if (/api\.resend\.com/.test(url)) { sent.push(JSON.parse(opts.body)); return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ id: 'e1' }); }, text: function () { return Promise.resolve('{}'); } }); }
  return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve([]); }, text: function () { return Promise.resolve('[]'); } });
};
var VENUES = [{ id: 'v1', name: 'The Royal Hotel' }];
vpaInsert = function () { return Promise.resolve({}); };
vpaPatch = function () { return Promise.resolve({}); };
vpaAudit = function () { return Promise.resolve(true); };
vpaAuthGetUser = function () { return Promise.resolve(null); };
vpaSelect = function (env, table, q) {
  if (table === 'venueplay_founding') return Promise.resolve([{ id: 'f1', contact_email: 'owner@pub.com', contact_name: 'Sam Smith', payment_reminders: true }]);
  if (table === 'vp_venues') return Promise.resolve(VENUES);
  if (/plan_uplift_after_three_big_nights/.test(q || '')) return Promise.resolve([{ id: 'aud1', target: 'venue:v1', created_at: '2026-10-20T00:00:00Z', detail: { from: 40, to: 60, nights: [52, 55, 58], effective: 'next_invoice' } }]);
  return Promise.resolve([]);
};
/* THE MANAGER, as HQ's dropdown answers it (vpaAmVenueChoice): an object = set, null = not set, undefined = the read FAILED. */
var MANAGERS = {};
var HARRY = { team_id: 't1', kind: 'sender', id: 's1', display_name: 'Harry Finch', first_name: 'Harry', mailboxes: ['harry@venueplay.com.au'] };
var KAYLA = { team_id: 't2', kind: 'sender', id: 's2', display_name: 'Kayla Prentice', first_name: 'Kayla', mailboxes: ['kayla@venueplay.com.au'] };
var DEAN = { team_id: 't3', kind: 'login', id: 'l1', display_name: 'Dean Tindale', first_name: 'Dean', mailboxes: ['dean@venueplay.com.au'] };
vpaAmVenueChoice = function (env, venueId) {
  const k = venueId === INVITE_ID ? 'v1' : venueId;   // the invite back's venue (a uuid: the handler checks the shape) is The Royal Hotel, v1
  return Promise.resolve(MANAGERS.hasOwnProperty(k) ? MANAGERS[k] : null);
};
/* The invite back handler's own reads. */
vpaRequireAdmin = function () { return Promise.resolve({ actorId: 'a1', label: 'Dean' }); };
vpaBody = function (request) { return Promise.resolve({ ok: true, body: request.body }); };
vpaReadPage = function (env, table) {
  if (table === 'vp_venues') return Promise.resolve([{ id: '11111111-1111-1111-1111-111111111111', name: 'The Royal Hotel', founding_id: 'f1', status: 'active', cancel_at_period_end: true }]);
  if (table === 'venueplay_founding') return Promise.resolve([{ id: 'f1', contact_email: 'owner@pub.com', contact_name: 'Sam Smith' }]);
  return Promise.resolve([]);
};
vpaWithNonpaymentClock = function (env, vs) { return Promise.resolve(vs); };
vpUnsubBlocks = function () { return Promise.resolve(false); };
vpUnsubHeaders = function () { return Promise.resolve({}); };   // jsc has no crypto.subtle; the headers are not under test here
var ENV = { RESEND_API_KEY: 'k', SITE_URL: 'https://venueplay.com.au', VP_UNSUB_SECRET: 'unsub-secret', SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_KEY: 'k' };
function last() { return sent[sent.length - 1] || {}; }
var INV = { id: 'in_1', number: 'ABC-0001', customer: 'cus_1', customer_email: 'owner@pub.com', amount_paid: 12000, amount_due: 12000, next_payment_attempt: 1790000000,
  hosted_invoice_url: 'https://pay.example/y', billing_reason: 'subscription_cycle', lines: { data: [{ description: '40 x Founding Membership', amount: 12000, quantity: 40 }] } };
function inv(extra) { var c = JSON.parse(JSON.stringify(INV)); for (var k in (extra || {})) c[k] = extra[k]; return c; }
var INVITE_ID = '11111111-1111-1111-1111-111111111111';
var QUIET = { month: '2026-11', prev_month: '2026-10', this_month: { nights: 0 }, compare: {}, last_month: { nights: 3, player_visits: 61 } };

/* Every email that can carry a manager's name, rendered fresh, as the html a venue gets. */
var KINDS = [
  ['receipt', function () { sent = []; return vpaFireInvoiceEmail(ENV, inv()).then(function () { return last().html; }); }],
  ['payment reminder', function () { sent = []; return vpaFireUpcomingEmail(ENV, inv({ amount_paid: 0 })).then(function () { return last().html; }); }],
  ['payment failed (subscription)', function () { sent = []; return vpaFirePaymentFailedEmail(ENV, inv({ amount_paid: 0 }), undefined, { code: 'card_declined' }).then(function () { return last().html; }); }],
  ['payment failed (extras moved to the next bill)', function () { sent = []; return vpaFirePaymentFailedEmail(ENV, inv({ amount_paid: 0, billing_reason: 'manual', lines: { data: [{ description: 'The Royal Hotel - Extra Player - 11/09/2026', amount: 200 }] } }), { moved: true, next: '1 October 2026' }, { code: 'card_declined' }).then(function () { return last().html; }); }],
  ['payment failed (extras kept open)', function () { sent = []; return vpaFirePaymentFailedEmail(ENV, inv({ amount_paid: 0, billing_reason: 'manual', lines: { data: [{ description: 'The Royal Hotel - Extra Player - 11/09/2026', amount: 200 }] } }), { moved: false }, { code: 'card_declined' }).then(function () { return last().html; }); }],
  ['plan moved up', function () { sent = []; return vpaFirePlanUpliftEmail(ENV, 'cus_1').then(function () { return last().html; }); }],
  ['cancellation confirmed (paid)', function () { sent = []; return vpaFireCancelConfirm(ENV, { venueId: 'v1', name: 'The Royal Hotel', ends: '18 December 2026', account: { contact_email: 'owner@pub.com' } }).then(function () { return last().html; }); }],
  ['cancellation confirmed (free month)', function () { sent = []; return vpaFireCancelConfirm(ENV, { venueId: 'v1', name: 'The Royal Hotel', cardTrial: true, endsWords: 'Friday 18 December', account: { contact_email: 'owner@pub.com' } }).then(function () { return last().html; }); }],
  ['invite back', function () { sent = []; return vpaHandleInviteBack({ body: { venue_id: INVITE_ID } }, ENV, function (o, s) { return { body: o, status: s || 200 }; }).then(function () { return last().html; }); }],
  ['monthly report', function () { return vprEmailHtml(ENV, VENUES[0], QUIET, { to: 'owner@pub.com', contactName: 'Sam Smith' }).then(function (m) { return m && m.html; }); }]
];

async function main() {
  print('B1: THE NUMBER ONCE IN EVERY EMAIL THAT CARRIES THE VENUE FOOT (12 variants)');
  MANAGERS = {};
  for (var i = 0; i < KINDS.length; i++) {
    var h = await KINDS[i][1]();
    var t = visible(h);
    check(KINDS[i][0] + ': 07 5228 3667 exactly once, in the one help line, one tel: link, no "Need us?", no "press 2"',
      !!h && count(t, NUMBER) === 1 && t.indexOf(ONE) !== -1 && count(h, 'href="tel:+61752283667"') === 1 && t.indexOf('Need us?') === -1 && !/press\s*2/i.test(t), h ? t.slice(-420) : 'not rendered');
  }
  var byes = [vpaGoodbyeHtml(ENV, { hello: 'Good morning, Sam.', name: 'The Royal Hotel', day: 'Friday', dated: '18 December 2026', rate: '$2.50', founding: true }),
              vpaGoodbyeHtml(ENV, { hello: 'Good morning, team at The Royal Hotel.', name: 'The Royal Hotel', day: '', dated: '18 December 2026' })];
  byes.forEach(function (b, k) {
    var t = visible(b);
    check('goodbye (' + (k ? 'last-day sweep, no weekday' : 'cancel at two days or fewer') + '): the number once, in the one help line, no "press 2"; still signed "Cheers, the venueplay team" (main: keep)',
      count(t, NUMBER) === 1 && t.indexOf(ONE) !== -1 && !/press\s*2/i.test(t) && b.indexOf('Cheers,<br>the venueplay team</p>') !== -1, t.slice(-400));
  });
  sent = [];
  var pr = await vpaTellVenuePersonRemoved(ENV, { downloaded_at: '2026-11-01T00:00:00Z', founding_id: 'f1', venue_id: 'v1', venue_name: 'The Royal Hotel' },
    { kind: 'email', value: 'jo@example.com', masked: 'j***@example.com' });
  var prH = last().html, prT = visible(prH);
  check('player removal: 07 5228 3667 exactly once, in the one help line, no "press 2"', pr === 'sent' && count(prT, NUMBER) === 1 && prT.indexOf(ONE) !== -1 && !/press\s*2/i.test(prT), prT.slice(-300));

  print('');
  print('B4: THE PLAYER REMOVAL NOTE IS SIGNED "The venueplay team"');
  check('player removal: signed "The venueplay team" over hello@venueplay.com.au, never plain "venueplay"',
    (prH || '').indexOf('<p>The venueplay team<br>hello@venueplay.com.au</p>') !== -1 && (prH || '').indexOf('<p>venueplay<br>') === -1, prT.slice(-360));

  print('');
  print('B2, B3, B5: THE SIGN-OFF, LAST THING BEFORE THE FOOT: THE MANAGER, ELSE THE TEAM');
  var CASES = [
    ['manager Harry', { v1: HARRY }, SIGN_AM],
    ['no manager', {}, SIGN_TEAM],
    ['the manager read FAILED', { v1: undefined }, SIGN_TEAM],
    ['Dean is the manager (never Dean)', { v1: DEAN }, SIGN_TEAM]
  ];
  for (var c = 0; c < CASES.length; c++) {
    for (var j = 0; j < KINDS.length; j++) {
      MANAGERS = CASES[c][1];
      var hh = await KINDS[j][1]();
      var at = (hh || '').indexOf('data-vp-signoff="1"'), foot = (hh || '').indexOf('data-vp-foot=');
      check(KINDS[j][0] + ', ' + CASES[c][0] + ': signed "' + CASES[c][2].replace(/<br>/g, ' / ').replace('</p>', '') + '", once, just before the foot',
        !!hh && count(hh, 'data-vp-signoff="1"') === 1 && hh.indexOf(CASES[c][2], at) !== -1 && hh.indexOf(CASES[c][2], at) < foot && at < foot
        && !/\bDean\b/.test(visible(hh)) && (CASES[c][2] === SIGN_AM || visible(hh).indexOf('Harry') === -1),
        hh ? visible(hh).slice(-460) : 'not rendered');
    }
  }

  print('');
  print('AN ACCOUNT WITH MORE THAN ONE VENUE (billing emails): ONE MANAGER FOR ALL = THAT NAME, ELSE THE TEAM');
  VENUES = [{ id: 'v1', name: 'The Royal Hotel' }, { id: 'v2', name: 'The Crown' }];
  MANAGERS = { v1: HARRY, v2: HARRY };
  sent = []; await vpaFireInvoiceEmail(ENV, inv());
  check('receipt, two venues, both Harry: signed Harry', (last().html || '').indexOf(SIGN_AM) !== -1, visible(last().html).slice(-300));
  MANAGERS = { v1: HARRY, v2: KAYLA };
  sent = []; await vpaFireInvoiceEmail(ENV, inv());
  check('receipt, two venues, Harry and Kayla: signed by the team, neither name', (last().html || '').indexOf(SIGN_TEAM) !== -1 && !/Harry|Kayla/.test(visible(last().html)), visible(last().html).slice(-300));
  MANAGERS = { v1: HARRY };
  sent = []; await vpaFireInvoiceEmail(ENV, inv());
  check('receipt, two venues, one without a manager: the team', (last().html || '').indexOf(SIGN_TEAM) !== -1 && visible(last().html).indexOf('Harry') === -1, visible(last().html).slice(-300));
  VENUES = []; for (var g = 0; g < 11; g++) VENUES.push({ id: 'g' + g, name: 'Group pub ' + g });
  MANAGERS = {}; VENUES.forEach(function (v) { MANAGERS[v.id] = HARRY; });
  sent = []; await vpaFireInvoiceEmail(ENV, inv());
  check('receipt, a group of 11 venues (over the cap of 10): the team, without reading 11 managers', (last().html || '').indexOf(SIGN_TEAM) !== -1, visible(last().html).slice(-300));
  VENUES = [{ id: 'v1', name: 'The Royal Hotel' }];
  vpaSelect = (function (orig) { return function (env, table, q) { if (table === 'venueplay_founding' && /stripe_customer_id/.test(q || '')) return Promise.resolve([]); return orig(env, table, q); }; })(vpaSelect);
  MANAGERS = { v1: HARRY };
  sent = []; await vpaFireInvoiceEmail(ENV, inv());
  check('receipt for a customer that is not one of our accounts: the team (no name guessed)', (last().html || '').indexOf(SIGN_TEAM) !== -1, visible(last().html).slice(-300));

  print('');
  print('B8: THE MAILING-LIST CONFIRMATION (a subscriber has no manager): THE TEAM');
  var sub = vpsConfirmationEmail(ENV, 'jo@example.com', 'The Royal Hotel', Date.parse('2026-12-07T00:00:00Z'));
  var sat = sub.html.indexOf('data-vp-signoff="1"');
  check('subscriber confirmation: "Cheers, / The venueplay team", once, before the foot, and still no number', count(sub.html, 'data-vp-signoff="1"') === 1 && sub.html.indexOf(SIGN_TEAM, sat) !== -1 && sat < sub.html.indexOf('data-vp-foot=') && visible(sub.html).indexOf(NUMBER) === -1, visible(sub.html).slice(-300));

  print('');
  print('THE WORDS THEMSELVES');
  check('vpaVenueSignoffHtml: a first name only, capitalised, HTML-escaped; a surname never', vpaVenueSignoffHtml('harry finch').indexOf('Cheers,<br>Harry<br>the venueplay team</p>') !== -1 && vpaVenueSignoffHtml('harry finch').indexOf('Finch') === -1);
  check('vpaVenueSignoffHtml: no name, Dean, Tindale or a word that is not a plain name = the team', ['', 'Dean', 'tindale', '<b>x</b>', 'Harry1'].every(function (n) { return vpaVenueSignoffHtml(n).indexOf(SIGN_TEAM) !== -1; }));
  check('no em or en dash and lowercase venueplay in both sign-offs', !/[–—]|VenuePlay/.test(vpaVenueSignoffHtml('Harry') + vpaVenueSignoffHtml('')));

  print('');
  print('B7: THE CONTACT-FORM THANK-YOU (a website enquiry is a Sales ticket): THE ONE HELP LINE');
  var ack = helpAckHtml({ brand: 'venueplay', category: 'sales', contact_name: 'Sam', ticket_no: 1042 }, Date.parse('2026-12-07T01:00:00Z')), at2 = visible(ack);
  check('the thank-you: the number once, in "Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).", no "P 07 5228 3667" line',
    count(at2, NUMBER) === 1 && at2.indexOf(ONE) !== -1 && at2.indexOf('P ' + NUMBER) === -1, at2.slice(-600));
  check('the thank-you keeps the number and its comma on one line (white-space:nowrap span round the link, as vpaFootPhone): never "07 5228" / "3667" at 320px',
    /Call us on <span style="white-space:nowrap"><a href="tel:[^"]+"[^>]*>07 5228 3667<\/a>,<\/span> /.test(ack), (ack.match(/Call us on .{0,220}/) || [''])[0]);
  var sigR = helpSignatureHtml({ brand: 'venueplay', category: 'sales', contact_name: 'Sam', ticket_no: 1042 }, 'Harry', 'support@venueplay.com.au', false, false, false);
  check('an HQ reply\'s signature keeps "P 07 5228 3667," on one line too (the same nowrap span round the link and comma; review 5k S1)',
    /&nbsp;&nbsp;<span style="white-space:nowrap"><a href="tel:[^"]+"[^>]*>07 5228 3667<\/a>,<\/span> Monday to Friday/.test(sigR), (sigR.match(/P<\/strong>.{0,260}/) || [sigR.slice(0, 200)])[0]);

  print('');
  print(fails ? (fails + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
}
var done = false, err = null;
main().then(function () { done = true; }, function (e) { err = e; done = true; });
for (var i = 0; i < 600 && !done; i++) drain();
if (err) { print('  FAIL the suite threw: ' + (err && err.stack || err)); fails++; }
if (!done) { print('  FAIL the suite never finished'); fails++; }
if (fails) throw new Error(fails + ' failed');
