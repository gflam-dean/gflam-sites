/* THE SUPPORT HOURS COME WITH THE NUMBER, EXACTLY ONCE (INBOX 884, 26 Nov 2026; Dean, 1 Nov 2026: the line is staffed Monday to
   Friday, 9am to 5pm Brisbane time).

   Main's order: wherever 07 5228 3667 appears in customer-facing copy, add the cancel page's own foot line,

       Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).

   keep any "press 2" sentence and put this line BENEATH it. The public /help page stays without the number. Nothing else changes.

   This RUNS the shipped email builders and senders (the whole billing Worker, with the database, Stripe and Resend faked: nothing
   leaves this process) and reads the real template files through vpaFillSupport, and holds each rendered message to ONE copy of the
   line, after any "press 2". Then a SCAN: every place in the Worker, the game Worker, the console and the templates that shows the
   number carries the line within two lines, or is on the list of places that are on purpose without it (each with its reason).

   WHAT IS ON PURPOSE WITHOUT IT (each listed in EXCEPTIONS below, and each held to its reason):
     - the cancel, undo and link landing pages' own messages: the page already ends in the same line (its FOOT), so it shows once;
     - the help desk acknowledgement and the signature's P line: INBOX 841 and 856 (their own branches) already put the hours there,
       in their own words, and the line must not be there twice;
     - the HQ saved replies (staff drafts, sent through that signature), the number's own definitions, and an internal test of text.
   NOT IN THIS LIST AT ALL because they never show the number to a customer: SMS texts and TV slides (checked: no number in any).

   Run from the repo root:  jsc tools/test-support-hours-884.js */
var CANON = 'Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).';
var HOURS_WORDS = 'Monday to Friday, 9am to 5pm (Brisbane time)';
var NUMBER = '07 5228 3667';
/* INBOX 1113 (3): the day-0 welcomes (a reply reaches the help desk: hello@) say it the way every approved process email does. */
var REPLY_LINE = 'Just reply here, or call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).';
/* INBOX 1113 (4): the one game-night sentence the paying-venue welcomes keep (no number in it: the line under it has it). */
var GAME_NIGHT_EMAIL = 'If a game is on and you need us right now, call the number below and press 2.';

var WSRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var src = WSRC
  .replace(/^export default/m, 'var _d =')
  .replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '')
  .replace(/^export\s*\{[^}]*\}\s*;?/mg, '') + '\n;var __HOURS_LINE = VP_SUPPORT_HOURS_LINE, __HOURS = VP_SUPPORT_HOURS, __RESTART_CALL = VPB_RESTART_CALL;\n';
console = { log: function () {}, warn: function () {}, error: function () {} };
(0, eval)(src);

var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 300))); } }
function drain() { if (typeof drainMicrotasks === 'function') { drainMicrotasks(); drainMicrotasks(); drainMicrotasks(); } }

/* What a reader sees: comments gone, a block end is a space, any other tag is nothing, entities as text. */
function visible(html) {
  return String(html || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/(p|div|td|tr|h1|h2|h3|li|table)>|<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')
    .replace(/&middot;/g, '.').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');
}
function count(hay, needle) { var n = 0, i = -1; while ((i = hay.indexOf(needle, i + 1)) !== -1) n++; return n; }
/* The line, once, and after any "press 2" sentence the message has. */
function once(text) {
  var t = visible(text), at = t.indexOf(CANON), p2 = t.indexOf('press 2');
  return count(t, CANON) === 1 && (p2 === -1 || p2 < at);
}
function once2(text) { var t = String(text || ''); return count(t, CANON) === 1 && count(t, HOURS_WORDS) === 1; }

var VP_FILL = function (h) { return vpaFillSupport(h); };

print('The one line: written once in the Worker, the same everywhere else');
check('the Worker\'s line is exactly the cancel page\'s words', __HOURS_LINE === CANON && __HOURS === HOURS_WORDS, [__HOURS_LINE, __HOURS]);
check('the hours words are typed once in the billing Worker (the constant); every other place builds from it', count(WSRC.replace(/\/\*[\s\S]*?\*\//g, ' '), HOURS_WORDS) === 1, count(WSRC.replace(/\/\*[\s\S]*?\*\//g, ' '), HOURS_WORDS));
check('the cancel page\'s foot is the email line, never the phone line: the page needs no sign-in', /\n  const FOOT = 'Need a hand\? Email support@venueplay\.com\.au\.';/.test(WSRC));
var GSRC = readFile('venueplay-backend/worker/venueplay-game.js');
var gl = /^const VP_SUPPORT_HOURS_LINE = '([^']+)';/m.exec(GSRC);
check('the game Worker\'s copy of the line (it cannot import) is the same words', !!gl && gl[1] === CANON, gl && gl[1]);

print('');
print('The footers every venue email carries (one builder each)');
var FOOTS = {
  'vpaVenueEmailFoot(true) (receipts, reminders, plan changes)': function () { return vpaVenueEmailFoot(true); },
  'vpaVenueEmailFoot(false) (the leaving emails)': function () { return vpaVenueEmailFoot(false); },
  'vpaSupportPhoneHtml (a player removed from your list)': function () { return vpaSupportPhoneHtml(); },
  'vpaReplyEmailFoot (sign-in links, members list reminder)': function () { return vpaReplyEmailFoot(''); },
  'vpaReplyEmailFoot with a why line': function () { return vpaReplyEmailFoot('You are getting this because you asked.'); }
};
Object.keys(FOOTS).forEach(function (k) {
  var h = FOOTS[k]();
  check(k + ': the line once, after "press 2"', once(h) && count(h, 'tel:+61752283667') >= 1, visible(h).slice(-260));
});
check('the line in a foot is two foot lines, so each stays ONE line on a phone (the foot rule), and the number stays one piece',
  (function () { var l = vpaSupportHoursLines(); return l.length === 2 && l[0].indexOf('white-space:nowrap') !== -1 && visible(l[0] + ' ' + l[1]) === CANON && l[1] === HOURS_WORDS + '.'; })(), vpaSupportHoursLines());

print('');
print('The site templates the Worker fills');
var TEMPLATES = ['welcome', 'welcome-group', 'welcome-hq', 'venue-onboarding', 'welcome-self', 'welcome-prospect', 'prospect-reminder'];
TEMPLATES.forEach(function (n) {
  var h = VP_FILL(readFile('venueplay/emails/' + n + '.html'));
  /* INBOX 1103 (4 Dec 2026): the card reminder's foot is ONE help line now (no "or call ... and press 2."), so its number shows once.
     INBOX 1104 (4 Dec 2026): the two welcome emails (welcome-prospect, welcome-self) too. */
  /* INBOX 1113 (4 Dec 2026): EVERY one of these now shows the number ONCE (one tel: link). The two day-0 welcomes say it in the
     reply line (REPLY_LINE, below), not the "Need a hand?" line; the paying-venue four keep their game-night sentence, without
     the number ("call the number below and press 2."), above the one line. */
  var DAY0 = { 'welcome-prospect': 1, 'welcome-self': 1 };
  check('emails/' + n + '.html: filled, the line once, after "press 2", the number tappable ONCE (INBOX 1113: never twice)',
    (DAY0[n] ? (count(visible(h), REPLY_LINE) === 1 && count(visible(h), CANON) === 0) : once(h)) && !/\{\{support_(phone|tel)\}\}/.test(h.replace(/<!--[\s\S]*?-->/g, ' ')) && count(h, 'href="tel:+61752283667"') === 1 && count(visible(h), NUMBER) === 1, visible(h).slice(-300));
});
/* INBOX 1113 (2): the paying-venue welcomes (welcome, welcome-group, welcome-hq, venue-onboarding) had "If a game is on and you need
   us right now, call 07 5228 3667 and press 2." beside "Need a hand? Call us on 07 5228 3667, ...": the number twice. The game-night
   sentence stays (it IS about a game on right now) but points at the one line under it. "press 2" only in that sentence. */
['welcome', 'welcome-group', 'welcome-hq', 'venue-onboarding'].forEach(function (n) {
  var raw = readFile('venueplay/emails/' + n + '.html').replace(/<!--[\s\S]*?-->/g, ' ');
  var ft = visible(VP_FILL(raw));
  check('INBOX 1113: emails/' + n + '.html: the game-night sentence once, with no number in it, then the one help line under it; the number once',
    count(ft, GAME_NIGHT_EMAIL) === 1 && count(ft, 'press 2') === 1 && ft.indexOf(GAME_NIGHT_EMAIL) < ft.indexOf(CANON) && count(ft, CANON) === 1 && count(ft, NUMBER) === 1
    && count(raw, '{{support_phone}}') === 1 && count(raw, 'tel:{{support_tel}}') === 1, ft.slice(-400));
});
/* INBOX 1113: no "press 2" anywhere in the email templates outside the game-night allow list (one sentence, word for word). */
['welcome', 'welcome-group', 'welcome-hq', 'venue-onboarding', 'welcome-self', 'welcome-prospect', 'prospect-reminder', 'welcome-host',
 'upcoming-payment', 'upcoming-payment-group'].forEach(function (n) {
  var t = visible(readFile('venueplay/emails/' + n + '.html'));
  check('INBOX 1113: emails/' + n + '.html: every "press 2" is the game-night sentence (allow list), never a help or setup line',
    count(t, 'press 2') === count(t, GAME_NIGHT_EMAIL), t.slice(-300));
});
/* INBOX 1104 (4 Dec 2026, main's order): the first email every prospect gets (welcome-prospect) and the self sign-up welcome
   (welcome-self) had "Need a hand? Just reply to this email, or call 07 5228 3667 and press 2." AND "Need a hand? Call us on ...":
   the game-night key in a welcome, the number twice. Now the foot is ONE help line, the same as the card reminder's (INBOX 1103):
   "Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).", the number a tel: link once. */
['welcome-prospect', 'welcome-self'].forEach(function (n) {
  var raw = readFile('venueplay/emails/' + n + '.html').replace(/<!--[\s\S]*?-->/g, ' ');
  /* INBOX 1113 (3): the help line is "Just reply here, or call us on ..." (a reply to hello@ reaches the help desk), as every approved process email. */
  check('INBOX 1104/1113: emails/' + n + '.html (the file itself): no "press 2", no "Just reply to this email", no "Need a hand?", "Just reply here, or call us on" once, the number placeholder once',
    !/press\s*2/i.test(raw) && raw.indexOf('Just reply to this email') === -1 && count(raw, 'Need a hand?') === 0 && count(raw, 'Just reply here, or call us on <span') === 1 && count(raw, '{{support_phone}}') === 1 && count(raw, 'tel:{{support_tel}}') === 1, visible(raw).slice(-300));
  var fh = VP_FILL(readFile('venueplay/emails/' + n + '.html')), ft = visible(fh);
  check('INBOX 1104/1113: emails/' + n + '.html, filled: ONE help line, "' + REPLY_LINE + '" word for word, the number once and tappable once, no "press 2"',
    !/press\s*2/i.test(fh) && count(ft, REPLY_LINE) === 1 && count(ft, CANON) === 0 && count(ft, 'Need a hand?') === 0 && count(ft, NUMBER) === 1 && count(fh, 'href="tel:+61752283667"') === 1, ft.slice(-300));
  check('INBOX 1104: emails/' + n + '.html keeps its other foot lines (Terms, Privacy, Unsubscribe, the ABN)',
    /\{\{terms_url\}\}/.test(raw) && /\{\{privacy_url\}\}/.test(raw) && /Unsubscribe from product emails/.test(raw) && /ABN 35 679 383 049/.test(raw), visible(raw).slice(-300));
});
/* The senders, run (the same harness as support-phone-emails.test.js). */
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

async function main() {
  print('');
  print('The emails, as sent');
  sent = [];
  await vpaFireWelcome(ENV, { metadata: { tier: 'founding' } }, { contact_email: 'owner@pub.com', contact_name: 'Sam', plan: 'monthly', max_seats: 40 },
    [{ name: 'The Royal Hotel', seats: 40, slug: 'the-royal-hotel-4220' }], false);
  check('welcome (one venue): the line once', once(last().html), visible(last().html).slice(-300));
  sent = [];
  await vpaFireWelcome(ENV, { metadata: { tier: 'founding' } }, { contact_email: 'owner@group.com', contact_name: 'Sam', plan: 'monthly' },
    [{ name: 'The Anchor', seats: 30, slug: 'the-anchor-2000' }, { name: 'The Crown', seats: 50, slug: 'the-crown-3000' }], true);
  check('welcome (group): the line once', once(last().html), visible(last().html).slice(-300));
  sent = [];
  await vpaFireHqWelcome(ENV, { email: 'owner@pub.com', venueName: 'The Royal Hotel', seats: 40, slug: 'the-royal-hotel-4220', comp: true });
  check('HQ welcome: the line once', once(last().html), last().html ? visible(last().html).slice(-300) : 'not sent');
  sent = [];
  await vpbFireVenueOnboarding(ENV, { email: 'owner@pub.com', venueName: 'The Crown', slug: 'the-crown-3000' });
  check('onboarding guide: the line once', once(last().html), last().html ? visible(last().html).slice(-300) : 'not sent');
  sent = [];
  await vpaFireInvoiceEmail(ENV, { id: 'in_1', number: 'ABC-0001', customer: 'cus_1', customer_email: 'owner@pub.com', amount_paid: 12000,
    lines: { data: [{ description: '40 x Founding Membership', amount: 12000, quantity: 40 }] } });
  check('receipt: the line once, and the ABN small print still after it', once(last().html) && (last().html || '').lastIndexOf('venueplay, ABN 35 679 383 049') > (last().html || '').indexOf(HOURS_WORDS), last().html ? visible(last().html).slice(-300) : 'not sent');
  sent = [];
  await vpaFireUpcomingEmail(ENV, { id: 'in_2', customer: 'cus_1', customer_email: 'owner@pub.com', amount_due: 12000, next_payment_attempt: 1790000000,
    lines: { data: [{ description: '40 x Founding Membership', amount: 12000, quantity: 40 }] } });
  check('payment reminder: the line once', once(last().html), last().html ? visible(last().html).slice(-300) : 'not sent');
  sent = [];
  await vpaFirePaymentFailedEmail(ENV, { id: 'in_3', customer_email: 'owner@pub.com', amount_due: 12000, billing_reason: 'subscription_cycle', hosted_invoice_url: 'https://pay.example/y',
    lines: { data: [{ description: '40 x Founding Membership', amount: 12000 }] } });
  check('payment failed: the line once', once(last().html), last().html ? visible(last().html).slice(-300) : 'not sent');
  sent = [];
  await vpaFirePlanUpliftEmail(ENV, 'cus_1');
  check('plan moved up: the line once', once(last().html), last().html ? visible(last().html).slice(-300) : 'not sent');
  var bye = vpaGoodbyeHtml(ENV, { hello: 'Hi Sam,', name: 'The Royal Hotel', day: 'Friday', dated: '24 October 2026', rate: '$2.50', founding: true });
  check('leaving email: the line once, and still no ABN or Gflam Group (Dean\'s call stands)', once(bye) && bye.indexOf('Gflam Group') === -1 && bye.indexOf('ABN') === -1, visible(bye).slice(-300));
  var te = vpaRenderTrialEndNote(ENV, { venueName: 'The Royal Hotel', endsLong: '30 November 2026', endsShort: '30 Nov', firstName: 'Sam', cardUrl: 'https://venueplay.com.au/app/billing', cancelUrl: 'https://api.venueplay.com.au/prospect/cancel?f=1&t=2', email: 'owner@pub.com', senderFirst: 'Dean' });
  check('the first-month-ends note: the line once, after "press 2"', once(te.html), visible(te.html).slice(-300));
  var mr = vpaRenderMembersReminder(ENV, { firstName: 'Sam', venueName: 'The Royal Hotel', link: 'https://venueplay.com.au/app/members', email: 'owner@pub.com' });
  check('the members list reminder: the line once, after "press 2"', once(mr.html), visible(mr.html).slice(-300));

  /* INBOX 1103 (4 Dec 2026, review-process-ready-4dec): the card reminders and the sign-in link email had "or call 07 5228 3667
     and press 2." (2 is the GAME-NIGHT key, wrong for a card or sign-in question) and "Need a hand?" twice. Now: no "press 2"
     anywhere in them, and ONE help line, the line above, the number once. The sign-in link email's own render is held in
     test-phone-signin.js; its foot is vpaReplyEmailFoot, held here. */
  print('');
  print('INBOX 1103: the card reminders and the sign-in link email: no "press 2", ONE help line');
  function oneHelp(html) {
    var t = visible(html);
    return !!html && !/press\s*2/i.test(html) && count(t, 'Need a hand?') === 1 && count(t, CANON) === 1 && count(t, NUMBER) === 1
      && count(String(html), 'href="tel:+61752283667"') === 1;
  }
  var tplRaw = readFile('venueplay/emails/prospect-reminder.html').replace(/<!--[\s\S]*?-->/g, ' ');   // its notes list the placeholders
  check('emails/prospect-reminder.html (the file itself): no "press 2", "Need a hand?" once, the number placeholder once',
    !/press\s*2/i.test(tplRaw) && count(tplRaw, 'Need a hand?') === 1 && count(tplRaw, '{{support_phone}}') === 1, visible(tplRaw).slice(-300));
  var KINDS = [['early', 0], ['early', 2.5], ['last', 0], ['last', 2.5], ['final', 0], ['final', 2.5]];
  for (var ki = 0; ki < KINDS.length; ki++) {
    var rk = await vpaRenderProspectReminder(ENV, { kind: KINDS[ki][0], offerRate: KINDS[ki][1], email: 'owner@pub.com', firstName: 'Sam',
      venueName: 'The Royal Hotel', endsWords: 'Wednesday 30 December', daysLeft: KINDS[ki][0] === 'final' ? 1 : 8,
      cardUrl: 'https://api.venueplay.com.au/add-card?f=1&t=2', cancelUrl: 'https://api.venueplay.com.au/prospect/cancel/x', senderFirst: '' });
    check('the card reminder (' + KINDS[ki][0] + (KINDS[ki][1] ? ', on a deal' : '') + '), as rendered: no "press 2", ONE help line, the number once',
      oneHelp(rk && rk.html), rk ? visible(rk.html).slice(-320) : 'not rendered');
  }
  check('the first-month-ends note (a card reminder): no "press 2", ONE help line, the number once', oneHelp(te.html), visible(te.html).slice(-320));
  check('vpaReplyEmailFoot (the sign-in link email\'s foot): no "press 2", ONE help line, the number once', oneHelp(vpaReplyEmailFoot('')), visible(vpaReplyEmailFoot('')));
  check('vpaReplyEmailFoot with a why line: the same', oneHelp(vpaReplyEmailFoot('You are getting this because you asked.')), visible(vpaReplyEmailFoot('You are getting this because you asked.')));
  check('the hello@ process email foot, when the words carry no help line: no "press 2", ONE help line', oneHelp(vpaWordsEmailFoot('Hi Sam,\n\nHere is your link.', '')), visible(vpaWordsEmailFoot('Hi Sam,\n\nHere is your link.', '')));
  /* Main 1181 (a), 7 Dec 2026 (reports/a8-mac-and-b3-7dec.md B1): the venue foot printed the number TWICE ("Need us? Call 07 5228
     3667." / "If a game is on right now, press 2." and then this line). Now it is the one help line, as the reply foot. */
  [['vpaVenueEmailFoot(true)', vpaVenueEmailFoot(true)], ['vpaVenueEmailFoot(false)', vpaVenueEmailFoot(false)], ['vpaSupportPhoneHtml()', vpaSupportPhoneHtml()]].forEach(function (f) {
    check('B1: the venue foot ' + f[0] + ': ONE help line, no "press 2", no "Need us?", the number once', oneHelp(f[1]) && visible(f[1]).indexOf('Need us?') === -1, visible(f[1]));
  });
  var un = await vpUnsubFooterHtml(ENV, 'owner@pub.com', 'winback');
  check('the venue win-back footer: the line once', once(un), visible(un).slice(-300));
  var sub = vpsFooterHtml(ENV, 'fan@example.com');
  check('the monthly email to a SUBSCRIBER (not a venue): no number and no line, as before', visible(sub).indexOf(NUMBER) === -1 && visible(sub).indexOf('Need a hand?') === -1, visible(sub).slice(-200));

  /* The add-card landing page (a web page in the Worker): the line once under the number. */
  Response = function (b, init) { this.b = b; this.init = init; }; Response.prototype.text = function () { return Promise.resolve(this.b); };
  var ac = await vpaAddCardRedirect({ url: 'https://api.venueplay.com.au/add-card?x=1', headers: { get: function () { return ''; } }, method: 'GET' }, { SITE_URL: 'https://venueplay.com.au' }).catch(function (e) { return { text: function () { return Promise.resolve('threw ' + e); } }; });
  var acHtml = ac && ac.text ? await ac.text() : '';
  check('the add-card page: the line once', acHtml.indexOf('<html') === -1 ? count(visible(acHtml), CANON) === 1 || /threw/.test(acHtml) === false && count(visible(acHtml), CANON) === 1 : count(visible(acHtml), CANON) === 1, visible(acHtml).slice(0, 200));

  print('');
  print('The wording of the JSON messages the console shows (read from the shipped code, one hours reference each)');
  [
    ['more than 200 players: call us (the number once, in the line, unbreakable)', /call us and we will set it up with you\. ' \+ VP_SUPPORT_HOURS_LINE\.replace\(VP_SUPPORT_PHONE, VP_SUPPORT_PHONE\.replace\(\/ \/g, '\\u00a0'\)\) \}/],
    ['could not send that just now (two places; INBOX 1104: no "press 2", the number once, in the line)', /We could not send that just now\. ' \+ VP_SUPPORT_HOURS_LINE \}/g],
    ['restart gate: more than 90 days (JSON refusal)', /and we will set you up again\. ' \+ VP_SUPPORT_HOURS_LINE, \{ held: true \}/],
    ['held: only the JSON caller adds the line (the add-card PAGE already has it under its number)', /if \(held\) return json\(\{ error: held \+ ' ' \+ VP_SUPPORT_HOURS_LINE, held: true \}, 410\)/],
    ['held: vpbProspectHeld itself carries no line', /and we will set you up again\.';\n\}\n\/\* The first moment/],
    ['restart: the shared call-us sentence', /const VPB_RESTART_CALL = [^\n]*and we will sort it out with you\. ' \+ VP_SUPPORT_HOURS_LINE;/],
    ['too many tries', /'Too many tries\. Please try again in an hour\. ' \+ VP_SUPPORT_HOURS_LINE \}, 429/],   // review S4 (2 Dec 2026): no "or call us", the help line only
    ['the stop page, by hand', /and we will take you off by hand\. ' \+ VP_SUPPORT_HOURS_LINE;/]
  ].forEach(function (c) {
    check('Worker message: ' + c[0], c[1].test(WSRC), c[0]);
  });
  var nTwice = WSRC.split('\n').filter(function (l) { return count(l, 'VP_SUPPORT_HOURS_LINE') > 1 && !/^const |^\s*\/?\*/.test(l.trim()); });
  check('no line of the Worker names the hours line twice (one per message)', nTwice.length === 0, nTwice.map(function (l) { return l.slice(0, 80); }));
  var nTwiceG = GSRC.split('\n').filter(function (l) { return count(l, 'VP_SUPPORT_HOURS_LINE') > 1 && !/^const /.test(l.trim()); });
  check('no line of the game Worker names the hours line twice', nTwiceG.length === 0, nTwiceG.map(function (l) { return l.slice(0, 80); }));

  print('');
  print('THE SCAN: no customer-facing place shows the number without the line (the listed places are on purpose)');
  /* [file, a snippet of the line, why it is on purpose] */
  var EXCEPTIONS = [
    ['venueplay-backend/worker/venueplay-api-FULL.js', 'function vpaFootPhone(after, color) {', 'the tappable number helper\'s declaration; its callers add the line'],
    ['venueplay-backend/worker/venueplay-api-FULL.js', "const VP_SUPPORT_PHONE = '07 5228 3667';", 'the number\'s own definition'],
    ['venueplay-backend/worker/venueplay-api-FULL.js', "+ VP_SUPPORT_PHONE + '</a>' + (after || '') + '</span>';", 'the tappable number helper; the callers add the line'],
    ['venueplay-backend/worker/venueplay-api-FULL.js', "html).replace(/\\{\\{support_phone\\}\\}/g, VP_SUPPORT_PHONE)", 'the template filler'],
    ['venueplay-backend/worker/venueplay-api-FULL.js', "L('P', '<a href=\"tel:' + VP_SUPPORT_TEL", 'help desk signature P line: INBOX 841 and 856 put the hours here, in their own words (the line must not be twice)', 'optional'],
    ['venueplay-backend/worker/venueplay-api-FULL.js', "If a game is on right now and something has gone wrong, call <a href=", 'help desk acknowledgement: INBOX 841 and 856 put "Phone hours are ..." here', 'optional'],
    ['venueplay-backend/worker/venueplay-api-FULL.js', "digits.indexOf(VP_SUPPORT_PHONE", 'internal: finds the number in a help desk reply\'s words, shows it to nobody'],
    ['venueplay/app/vp-help.js', 'var SUPPORT_PHONE = BRAND === "venueplay"', 'the number\'s own definition; callLine and the FAQ add the line under it (checked below)'],
    ['partyplay/lib/vp-help.js', 'var SUPPORT_PHONE = BRAND === "venueplay"', 'the same file, the twin; checked below'],
    ['venueplay/app/vp-helpdesk-hq.js', "Hi {first_name},\\n\\nThanks for letting us know. Here's how to get the TV", 'HQ saved reply (a staff draft); sent through the help desk signature'],
    ['venueplay/app/vp-helpdesk-hq.js', "Hi {first_name},\\n\\nThanks for getting in touch. This one is easier to sort over the phone", 'HQ saved reply (a staff draft); sent through the help desk signature'],
    /* INBOX 1012 item 4 (2 Dec 2026): the TEXTS carry the number in the Mac texts' short form, "Need help? Call 07 5228 3667.",
       with no hours: an SMS has no room for them (the sign-in text must stay one part). tools/test-sms-help-line.js holds these. */
    ['venueplay-backend/worker/venueplay-api-FULL.js', "check junk.' : '') + ' Need help? Call 07 5228 3667.';", 'SMS: account-ready / card sign-up ready text (no room for the hours)'],
    ['venueplay-backend/worker/venueplay-api-FULL.js', "    + ' Need help? Call 07 5228 3667.';   // INBOX 1012 item 4: the support landline last on every text", 'SMS: host sign-up ready text (no room for the hours; 12 Dec 2026 words)'],
    ['venueplay-backend/worker/venueplay-api-FULL.js', "  const help = 'Need help? Call 07 5228 3667.';", 'SMS: card reminder texts (no room for the hours)'],
    ['venueplay-backend/worker/venueplay-api-FULL.js', "' Need help? 07 5228 3667. Reply STOP to opt out';", 'SMS: sign-in link text, one part (no room for the hours)'],
    ['venueplay-backend/worker/venueplay-api-FULL.js', "'/app.' + tv + ' Need help? Call 07 5228 3667.';", 'SMS: host / manager welcome text (no room for the hours)'],
    ['venueplay-backend/worker/venueplay-api-FULL.js', "help = ' Need help? Call ' + VP_SUPPORT_PHONE + '. Reply STOP to opt out.';", 'SMS: host nudge texts (r12/host-nudges-18dec; no room for the hours)'],
    ['venueplay-backend/worker/venueplay-api-FULL.js', "' + newEnd + '. Not you? Call ' + VP_SUPPORT_PHONE", 'SMS: the old-number takeover warning (t17, Dean\'s words): it is sent only as a short security text; out of hours (when the line is not staffed, closed dates too) it adds the support email instead of the hours']
  ];
  var FILES = ['venueplay-backend/worker/venueplay-api-FULL.js', 'venueplay-backend/worker/venueplay-game.js', 'venueplay-backend/worker/venueplay-room.js',
    'venueplay/app/index.html', 'venueplay/app/billing.html', 'venueplay/app/purchase-raffle/index.html', 'venueplay/app/vp-about-you.js', 'venueplay/app/vp-help.js',
    'venueplay/app/vp-helpdesk-hq.js', 'partyplay/lib/vp-help.js', 'venueplay/prospect/cancel/index.html']
    .concat(TEMPLATES.map(function (n) { return 'venueplay/emails/' + n + '.html'; }));
  var PAT = /5228 3667|VP_SUPPORT_PHONE|vpaFootPhone\(|\{\{support_phone\}\}/;
  function blankComments(s, html) {
    s = s.replace(/\/\*[\s\S]*?\*\//g, function (m) { return m.replace(/[^\n]/g, ' '); });
    if (html) s = s.replace(/<!--[\s\S]*?-->/g, function (m) { return m.replace(/[^\n]/g, ' '); });
    return s.split('\n').map(function (l) { return /^\s*\/\//.test(l) ? '' : l; }).join('\n');
  }
  var usedEx = {};
  FILES.forEach(function (f) {
    var raw = readFile(f), lines = blankComments(raw, /\.html$/.test(f)).split('\n'), bad = [], hits = 0;
    for (var i = 0; i < lines.length; i++) {
      if (!PAT.test(lines[i])) continue;
      hits++;
      /* The line goes AFTER a "press 2" sentence in the same message, never before it, and nothing follows it but the end of the string. */
      var hp = lines[i].search(/SUPPORT_HOURS_LINE(?!\s*=)/), pp2 = lines[i].indexOf('press 2');
      if (hp !== -1 && pp2 !== -1 && hp < pp2) { bad.push((i + 1) + ': the line comes BEFORE "press 2"'); continue; }
      /* A footer or template puts the line on the next foot line; a message string must carry it on its own line (a neighbour's does not count). */
      var win = (/^venueplay\/emails\//.test(f) || /vpaFootPhone\(|VP_SUPPORT_TEL/.test(lines[i])) ? lines.slice(i, i + 3).join('\n') : lines[i];
      if (/SUPPORT_HOURS|Monday to Friday, 9am to 5pm|vpaSupportHoursLines|hoursLine|SUPPORT_HOURS_LINE/.test(win)) continue;
      var ex = null;
      EXCEPTIONS.forEach(function (e, k) { if (e[0] === f && lines[i].indexOf(e[1]) !== -1) { ex = e; usedEx[k] = 1; } });
      if (!ex) bad.push((i + 1) + ': ' + lines[i].trim().slice(0, 110));
    }
    check(f + ': every place that shows the number (' + hits + ' lines) carries the line, or is a listed exception', bad.length === 0, bad);
  });
  /* The two help desk lines are 'optional': on this branch alone they are exceptions; once 841 or 856 is merged they carry the hours themselves and need no excuse. */
  check('every listed exception was met (none is a stale excuse)', EXCEPTIONS.every(function (e, k) { return usedEx[k] || e[3] === 'optional'; }), EXCEPTIONS.filter(function (e, k) { return !usedEx[k] && e[3] !== 'optional'; }).map(function (e) { return e[1].slice(0, 50); }));

  print('');
  print('RENDERED SCREENS: the line once on the whole screen (the page foot plus its message, the page template plus its body)');
  /* The cancel page, as the Worker serves it: a link that does not work (no f, no t). HTML: once. JSON (what the venueplay.com.au page shows): foot is the line, text is not. */
  Response = function (b, init) { this.b = b; this.init = init; }; Response.prototype.text = function () { return Promise.resolve(this.b); };
  URL = function (u) { var q = String(u).split('?')[1] || '', m = {}; q.split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) m[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1)); }); this.searchParams = { get: function (k) { return k in m ? m[k] : null; } }; this.pathname = String(u).split('?')[0].replace(/^https?:\/\/[^\/]+/, ''); this.origin = 'https://api.venueplay.com.au'; };
  var cReq = function (q, m) { return { url: 'https://api.venueplay.com.au/prospect/cancel' + q, method: m || 'GET', text: function () { return Promise.resolve(''); }, headers: { get: function () { return ''; } } }; };
  /* A BAD LINK IS A PUBLIC PAGE (A9 S7, 28 Dec 2026): anyone can type f and t, so it gives the support email, never the number. */
  var EMAIL_FOOT = 'Need a hand? Email support@venueplay.com.au.';
  var cHtml = (await vpaProspectCancel(cReq(''), ENV, null)).b;
  check('the cancel page (a link that did not work), as HTML: the support email, no number, no "Call us"', visible(cHtml).indexOf('Email support@venueplay.com.au and we will sort it out') !== -1 && visible(cHtml).indexOf(EMAIL_FOOT) !== -1 && count(visible(cHtml), NUMBER) === 0 && !/call us/i.test(visible(cHtml)), visible(cHtml).slice(-260));
  var cJson = await vpaProspectCancel(cReq('?reply=json'), ENV, function (o) { return o; });
  check('the cancel page as JSON, bad link: the foot is the email line, the number nowhere in the answer', cJson.foot === EMAIL_FOOT && JSON.stringify(cJson).indexOf(NUMBER) === -1 && JSON.stringify(cJson).indexOf(HOURS_WORDS) === -1, cJson);
  var oldTok = vpaProspectCancelToken, oldPro = vpaProspectRowFor;
  vpaProspectCancelToken = function () { return Promise.resolve('signed-token-of-this-venue'); };
  vpaProspectRowFor = function () { return Promise.resolve(null); };
  var forged = await vpaProspectCancel(cReq('?f=f1&t=wrong-token&reply=json'), ENV, function (o) { return o; });
  check('a made-up token: no number', JSON.stringify(forged).indexOf(NUMBER) === -1 && forged.foot === EMAIL_FOOT, forged);
  var signed = await vpaProspectCancel(cReq('?f=f1&t=signed-token-of-this-venue&reply=json'), ENV, function (o) { return o; });
  check('the venue\'s own signed link (from their email) is not a sign-in: no number there either', signed.foot === EMAIL_FOOT && JSON.stringify(signed).indexOf(NUMBER) === -1 && JSON.stringify(signed).indexOf(HOURS_WORDS) === -1, signed);
  /* "CALL US" WITH NO NUMBER IS A DEAD END (desk review 28 Dec 2026, SHOULD 2-1): the number left this page, so every
     message that asks them to get in touch gives the support email. Each of the five is RENDERED. */
  var kept = { sel: vpaSelect, card: vpaProspectCardState, keep: vpaKeepTicket, hand: vpaTransferTicket, cancel: vpaProspectTrialCancel, audit: vpaAudit, alert: vpaTrialCancelAlert, fire: vpaFireTrialCancelConfirm };
  var SIGNED = 'f=f1&t=signed-token-of-this-venue';
  var post = function (extra) { return { url: 'https://api.venueplay.com.au/prospect/cancel', method: 'POST', text: function () { return Promise.resolve(SIGNED + extra); }, headers: { get: function () { return ''; } } }; };
  var shows = async function (req, words) { var h = visible((await vpaProspectCancel(req, ENV, null)).b); return { ok: h.indexOf(words) !== -1 && !/call us/i.test(h) && count(h, NUMBER) === 0, saw: h.slice(-320) }; };
  var SORT = 'Email support@venueplay.com.au and we will sort it out for you.';
  var r = await shows(cReq('?' + SIGNED), SORT);
  check('cancel page, signed link, venue not found: "email support@venueplay.com.au", no "call us"', r.ok, r.saw);
  vpaProspectRowFor = function () { return Promise.resolve({ venue_id: 'v1' }); };
  vpaSelect = function () { return Promise.resolve([{ id: 'v1', name: 'The Royal Hotel', status: 'active' }]); };
  vpaProspectCardState = function () { return Promise.resolve({ known: false, signedUp: false }); };
  r = await shows(cReq('?' + SIGNED), 'Please try this link again in a few minutes, or email support@venueplay.com.au and we will sort it out for you.');
  check('cancel page, could not check: "email support@venueplay.com.au", no "call us"', r.ok, r.saw);
  vpaProspectCardState = function () { return Promise.resolve({ known: true, signedUp: false }); };
  vpaKeepTicket = vpaTransferTicket = function () { return Promise.reject(new Error('down')); };
  r = await shows(post('&action=keep'), SORT);
  check('cancel page, "Keep the basics" did not go through: "email support@venueplay.com.au", no "call us"', r.ok, r.saw);
  r = await shows(post('&action=transfer&new_name=Sam&new_email=sam%40pub.com'), SORT);
  check('cancel page, hand to a new owner did not go through: "email support@venueplay.com.au", no "call us"', r.ok, r.saw);
  vpaProspectTrialCancel = function () { return Promise.resolve({ keepMs: NaN }); };
  vpaAudit = vpaTrialCancelAlert = vpaFireTrialCancelConfirm = function () { return Promise.resolve(); };
  r = await shows(post(''), 'If you change your mind, email support@venueplay.com.au.');
  check('cancel page, "All done": a change of mind goes to support@venueplay.com.au, no "call us"', r.ok, r.saw);
  vpaSelect = kept.sel; vpaProspectCardState = kept.card; vpaKeepTicket = kept.keep; vpaTransferTicket = kept.hand; vpaProspectTrialCancel = kept.cancel;
  vpaAudit = kept.audit; vpaTrialCancelAlert = kept.alert; vpaFireTrialCancelConfirm = kept.fire;
  vpaProspectCancelToken = oldTok; vpaProspectRowFor = oldPro;
  var cPage = readFile('venueplay/prospect/cancel/index.html');
  check('the cancel page file: no message of its own carries the hours (its #foot shows the Worker\'s line), and the foot is set from the reply', cPage.indexOf('Monday to Friday') === -1 && cPage.indexOf('SUPPORT_HOURS_LINE') === -1 && /if \(a\.foot\) \$\("foot"\)\.textContent = a\.foot;/.test(cPage));
  /* The add-card pages: a comp account's page, and the "on hold" page (the real vpbProspectHeld, a venue gone more than 90 days). */
  var CARD_ENV = { SITE_URL: 'https://venueplay.com.au', CARD_LINK_SECRET: 'x', VPB_SELF_RESTART: '1', SUPABASE_URL: 'https://x.example', SUPABASE_SERVICE_KEY: 'k' };
  vpaCardToken = function () { return Promise.resolve('tok12345678901234567890123456789'); };   // jsc has no crypto.subtle; the token check itself is not what is under test
  var cardTok = await vpaCardToken(CARD_ENV, 'f1');
  var foundingRow = { id: 'f1', venue_name: 'The Royal Hotel', contact_email: 'owner@pub.com', status: 'active', plan: 'monthly', max_seats: 40 };
  var CARD_REQ = { url: 'https://api.venueplay.com.au/add-card?f=f1&t=' + cardTok, method: 'GET', headers: { get: function () { return ''; } } };
  var oldSel = vpaSelect, oldRow = vpaProspectRowFor;
  vpaSelect = function (env, table, q) {
    if (table === 'venueplay_founding') return Promise.resolve([foundingRow]);
    if (table === 'vp_venues') return Promise.resolve([{ id: 'v1', name: 'The Royal Hotel', status: 'suspended', closed_at: '2026-01-01T00:00:00Z', player_data_purged_at: '2026-04-01T00:00:00Z' }]);
    return Promise.resolve([]);
  };
  vpaProspectRowFor = function () { return Promise.resolve({ venue_id: 'v1', paused_at: '2026-01-01T00:00:00Z' }); };
  var heldRes = await vpaAddCardRedirect(CARD_REQ, CARD_ENV), heldHtml = heldRes && heldRes.b ? heldRes.b : '';
  check('the add-card page "This account is on hold" (real vpbProspectHeld): the line once on the screen, the 90 days words there', heldHtml.indexOf('on hold') !== -1 && /more than 90 days/.test(visible(heldHtml)) && count(visible(heldHtml), CANON) === 1, visible(heldHtml).slice(-320));
  foundingRow = { id: 'f1', venue_name: 'The Royal Hotel', contact_email: 'owner@pub.com', status: 'comp', plan: 'monthly', max_seats: 40 };
  var compRes = await vpaAddCardRedirect(CARD_REQ, CARD_ENV), compHtml = compRes && compRes.b ? compRes.b : '';
  check('the add-card page "This account is on us": the line once on the screen', compHtml.indexOf('on us') !== -1 && count(visible(compHtml), CANON) === 1, visible(compHtml).slice(-200));
  vpaSelect = oldSel; vpaProspectRowFor = oldRow;
  var heldJson = await vpbProspectHeld(CARD_ENV, { venue_id: 'v1', paused_at: 'x' }, Date.now());
  check('vpbProspectHeld on its own has no line (its JSON caller adds it once)', heldJson === null || String(heldJson).indexOf(HOURS_WORDS) === -1, heldJson);

  print('');
  print('The pages: the line is the same words, and the public /help page has no number and no line');
  var PAGES = [['venueplay/app/index.html', /var SUPPORT_HOURS_LINE="([^"]+)";/], ['venueplay/app/billing.html', /var SUPPORT_HOURS_LINE = "([^"]+)";/],
    ['venueplay/app/purchase-raffle/index.html', /var SUPPORT_HOURS_LINE = "([^"]+)";/], ['venueplay/app/vp-about-you.js', /var SUPPORT_HOURS_LINE = "([^"]+)";/]];
  PAGES.forEach(function (p) {
    var s = readFile(p[0]), m = p[1].exec(s);
    check(p[0] + ': its copy of the line is the same words, defined once', !!m && m[1] === CANON && count(s, 'SUPPORT_HOURS_LINE =') + count(s, 'SUPPORT_HOURS_LINE=') === 1, m && m[1]);
  });
  var VH = readFile('venueplay/app/vp-help.js'), PH = readFile('partyplay/lib/vp-help.js');
  check('vp-help.js: the venue\'s call box ends "press 2." then, beneath it, the line (the number a tel: link)', /press 2\. "\)\);\s*p\.appendChild\(el\("br"\)\);\s*p\.appendChild\(doc\.createTextNode\("Need a hand\? Call us on "\)\);\s*var a2 = el\("a", "", ph\.show\); a2\.href = "tel:" \+ ph\.tel;[\s\S]{0,120}", " \+ SUPPORT_HOURS \+ "\."\)\);/.test(VH));
  check('vp-help.js: the FAQ line is added only where a venue is given the number (phoneFor), and only to an answer that names it and does not already say the hours (HQ can edit the answers)', /if \(phoneFor\(ctx\) && new RegExp\(LINE_RX\)\.test\(String\(it\.a \|\| ""\)\) && !\/Monday to Friday\/i\.test\(String\(it\.a \|\| ""\)\)\) d\.appendChild\(hoursLine\(phoneFor\(ctx\)\)\);/.test(VH));
  check('vp-help.js: the hours words are typed once, and the line is built nowhere a player or the public page can reach', count(VH.replace(/\/\*[\s\S]*?\*\//g, ' '), HOURS_WORDS) === 1 && count(VH.replace(/\/\*[\s\S]*?\*\//g, ' '), 'Need a hand? Call us on') === 2 && /callLine\(ph, sfx\)/.test(VH) && count(VH, 'if (ph) f.appendChild(callLine(ph, sfx));') === 1 && count(VH, 'if (ph) flow.appendChild(callLine(ph, sfx));') === 1);
  check('the PartyPlay copy of vp-help.js is the same file (the twin)', VH === PH);
  var pub = readFile('venueplay/help.html');
  check('the public /help page: no number, no tel: link, no hours line', pub.indexOf('5228') === -1 && pub.indexOf('tel:') === -1 && pub.indexOf('Need a hand? Call us on') === -1 && pub.indexOf(HOURS_WORDS) === -1, 'has it');
  /* INBOX 1104 (4 Dec 2026): the cancel page errors (the Worker's page and the venueplay.com.au page) and the keep / transfer
     JSON errors: no "press 2" (the game-night key, wrong in a cancel or card question) and the number ONCE per message. */
  var WNC = WSRC.replace(/\/\*[\s\S]*?\*\//g, ' ');
  check('INBOX 1104: the Worker\'s cancel page "That has not gone through" (keep, transfer): no "press 2", the number once',
    count(WNC, "page('That has not gone through', 'Email support@venueplay.com.au and we will sort it out for you.')") === 2 && WNC.indexOf('press 2, and we will') === -1);
  /* Review of 3-4dec (S2): every message of the Worker's cancel page keeps its action words and drops the number; the page's
     foot (FOOT, the help line) carries it, so the screen shows it ONCE. */
  var CXL = (function () { var i = WNC.indexOf('async function vpaProspectCancel('), j = WNC.indexOf('\nasync function ', i + 10); return i < 0 ? '' : WNC.slice(i, j < 0 ? undefined : j); })();
  check('INBOX 1104: the Worker\'s cancel page: no message body names the number (the foot carries it once): and every one gives the email (unsigned link, no venue, not gone through x2, could not check)',
    !!CXL && CXL.indexOf(NUMBER) === -1 && count(CXL, "'Email support@venueplay.com.au and we will sort it out for you.')") === 4 && count(CXL, 'or email support@venueplay.com.au and we will sort it out for you.') === 1 && !/call us/i.test(CXL), CXL ? CXL.indexOf(NUMBER) : 'no function');
  check('INBOX 1104: the keep / transfer JSON errors: no "press 2", the number once (in the help line)',
    count(WNC, "json({ error: 'We could not send that just now. ' + VP_SUPPORT_HOURS_LINE }, 503)") === 2 && WNC.indexOf("press 2. ' + VP_SUPPORT_HOURS_LINE") === -1
    && count('We could not send that just now. ' + __HOURS_LINE, NUMBER) === 1);
  var cPg = cPage.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  check('INBOX 1104: the cancel page file: no "press 2", and its three error lines name no number (the page foot shows it once)',
    !/press\s*2/i.test(cPg) && count(cPg, '"That did not go through. Please try again."') === 3 && count(cPg, NUMBER) === 0, count(cPg, NUMBER));
  /* INBOX 1104 (4 Dec 2026): the billing cancel screen's keep / transfer fallbacks (the Worker did not answer): no "press 2",
     the number once (in the help line). */
  var BIL = readFile('venueplay/app/billing.html').replace(/\/\*[\s\S]*?\*\//g, ' ');
  check('INBOX 1104: billing.html: no "press 2", and the keep / transfer fallbacks show the number once (the help line only)',
    !/press\s*2/i.test(BIL) && count(BIL, 'showMsg((r && r.error) || "That did not go through. Please try again. " + SUPPORT_HOURS_LINE, false);') === 2, count(BIL, 'press 2'));
  /* Review of Tue 8 trial merge (4 Dec 2026): a billing.html message that ends with SUPPORT_HOURS_LINE shows the number ONCE (the line
     carries it); the sentence before it keeps "call us" and drops the number. Static scan: every line using the line names no number
     of its own, and the whole page names the number only in the line's own definition. */
  var BIL_LINES = BIL.split('\n').filter(function (l) { return l.indexOf('+ SUPPORT_HOURS_LINE') !== -1; });
  check('billing.html: every message ending with SUPPORT_HOURS_LINE (' + BIL_LINES.length + ' lines) names no number of its own, and the page names the number only inside the line itself',
    BIL_LINES.length >= 8 && BIL_LINES.every(function (l) { return l.indexOf('5228') === -1; }) && count(BIL, '5228') === 1 && count(BIL, 'var SUPPORT_HOURS_LINE = "Need a hand? Call us on ' + NUMBER + ', Monday to Friday') === 1,
    BIL_LINES.filter(function (l) { return l.indexOf('5228') !== -1; }).length + ' doubled, ' + count(BIL, '5228') + ' hits');
  check('billing.html: the six fixed messages keep their action words (call us / email support)',
    count(BIL, 'Call us to bring it back. " + SUPPORT_HOURS_LINE') === 1 && count(BIL, 'Want to come back? Call us or email support@venueplay.com.au and we will switch it back on. " + SUPPORT_HOURS_LINE') === 2
    && count(BIL, 'To pay the bill and come back, call us or email support@venueplay.com.au and we will switch it back on. " + SUPPORT_HOURS_LINE') === 1
    && count(BIL, 'Nothing has been lost. Call us or email support@venueplay.com.au and we will sort it out. " + SUPPORT_HOURS_LINE') === 1
    && count(BIL, 'q.error || "Call us and we will sort it out. " + SUPPORT_HOURS_LINE') === 1);
  /* Row tue15-number-once-rest-4dec (4 Dec 2026): the same sweep outside billing.html. Each message keeps its action words
     ("call us" / "contact venueplay") and drops the number; the help line after it names the number once. One pin per message,
     then a scan of the game Worker and the about-you screen: no message that ends with the line names a number of its own. */
  var GS = GSRC.replace(/\/\*[\s\S]*?\*\//g, ' ');
  check('game Worker, members list (no contact columns yet): "Please try again later or call us." + the line, the number once',
    count(GS, "Nothing was added. Please try again later or call us. ' + VP_SUPPORT_HOURS_LINE }, 503);") === 1 && count(GS, 'try again later or call us on') === 0);
  check('game Worker, purchase raffle started (terms locked): "To change them, contact venueplay." + the line, the number once',
    count(GS, "To change them, contact venueplay. ' + VP_SUPPORT_HOURS_LINE }, 409);") === 1 && count(GS, 'To change them, contact venueplay on') === 0);
  check('game Worker, purchase raffle close early (venue login): "To close early, contact venueplay." + the line, the number once',
    count(GS, "To close early, contact venueplay. ' + VP_SUPPORT_HOURS_LINE }, 403);") === 1 && count(GS, 'To close early, contact venueplay on') === 0);
  check('game Worker, purchase raffle early draw: "To close it early, contact venueplay." + the line, the number once',
    count(GS, "To close it early, contact venueplay. ' + VP_SUPPORT_HOURS_LINE }, 409);") === 1 && count(GS, 'To close it early, contact venueplay on') === 0);
  var G_LINES = GS.split('\n').filter(function (l) { return /\+ VP_SUPPORT_HOURS_LINE/.test(l); });
  check('game Worker: every message ending with VP_SUPPORT_HOURS_LINE (' + G_LINES.length + ' lines) names no number of its own',
    G_LINES.length >= 4 && G_LINES.every(function (l) { return l.indexOf('5228') === -1 && l.indexOf('VP_SUPPORT_PHONE') === -1; }),
    G_LINES.filter(function (l) { return l.indexOf('5228') !== -1 || l.indexOf('VP_SUPPORT_PHONE') !== -1; }).map(function (l) { return l.trim().slice(0, 90); }));
  var AY = readFile('venueplay/app/vp-about-you.js').replace(/\/\*[\s\S]*?\*\//g, ' ');
  check('about-you screen, a mobile on another login: "call us or email support@" + the line, the number once (only the line\'s own definition names it)',
    count(AY, 'so you can switch between them: call us or email support@venueplay.com.au. Or use a different mobile for ') === 1 && count(AY, '5228') === 1
    && count(AY, 'var SUPPORT_HOURS_LINE = "' + CANON + '";') === 1, count(AY, '5228'));
  var WS = WSRC.replace(/\/\*[\s\S]*?\*\//g, ' ');
  check('billing Worker, add a venue over 200 players: "call us and we will set it up with you." + the line (the number in it unbreakable), the number once',
    count(WS, "players, call us and we will set it up with you. ' + VP_SUPPORT_HOURS_LINE.replace(VP_SUPPORT_PHONE, VP_SUPPORT_PHONE.replace(/ /g, '\\u00a0')) }, 400);") === 1
    && count(WS, "players, call us on ' + VP_SUPPORT_PHONE") === 0);
  /* Row tue15-restart-number-once-4dec (4 Dec 2026, review of tue15-number-once-rest-4dec SHOULD): the restart refusals
     (VPB_RESTART_CALL, used 6 times; billing.html's restart box shows them as q.error), the 90-day hold (and vpbProspectHeld,
     the same words for a prospect) and the onboarding stop page's BY_HAND named the number twice: "Call us on 07 5228 3667 or
     email ..." and then the help line. Now "Call us or email ..." and the help line names it once. Each is RENDERED here. */
  var RESTART_CALL = 'Call us or email support@venueplay.com.au and we will sort it out with you. ' + CANON;
  var nOnce = function (t) { var v = visible(t); return count(v, NUMBER) === 1 && count(v, 'Call us on') === 1; };
  check('restart: VPB_RESTART_CALL rendered is exactly "Call us or email support@... sort it out with you." + the line, the number once',
    __RESTART_CALL === RESTART_CALL && nOnce(__RESTART_CALL), __RESTART_CALL);
  var RC_USES = WS.split('\n').filter(function (l) { return l.indexOf('VPB_RESTART_CALL') !== -1 && !/^const VPB_RESTART_CALL = /.test(l.trim()); });
  var rcRendered = RC_USES.map(function (l) {
    var m = /(?:refuse\(\d+, |error: )('(?:[^'\\]|\\.)*'(?: \+ \([^)]*\) \+ '(?:[^'\\]|\\.)*')*) \+ VPB_RESTART_CALL/.exec(l);
    return m ? new Function('venue', 'VPB_RESTART_CALL', 'return ' + m[1] + ' + VPB_RESTART_CALL;')({ name: 'The Royal Hotel' }, __RESTART_CALL) : null;
  });
  check('restart: all 9 uses of VPB_RESTART_CALL, each rendered, name the number exactly once',   // 7th: the unreadable-coupon refusal (review r10); 8th: a stray second plan held for HQ (row 685 M1); 9th: another pub part way back (review B1)
    RC_USES.length === 9 && rcRendered.every(function (t) { return t !== null && nOnce(t) && t.slice(-RESTART_CALL.length) === RESTART_CALL; }),
    rcRendered.filter(function (t) { return t === null || !nOnce(t); }).concat([RC_USES.length]));
  check('restart: the add-a-venue refusal once billing has ended, rendered exactly, the number once',
    rcRendered.indexOf('Billing on this account has ended, so a venue cannot be added from here. ' + RESTART_CALL) !== -1);
  check('restart: "We could not tell when X left." rendered exactly, the number once',
    rcRendered.indexOf('We could not tell when The Royal Hotel left. ' + RESTART_CALL) !== -1);
  var HOLD = /return refuse\(410, ('It has been more than 90 days since ' \+ \(venue\.name \|\| 'your venue'\) \+ '[^']*' \+ VP_SUPPORT_HOURS_LINE), \{ held: true \}\);/.exec(WS);
  var holdText = HOLD ? new Function('venue', 'VP_SUPPORT_HOURS_LINE', 'return ' + HOLD[1] + ';')({ name: 'The Royal Hotel' }, CANON) : null;
  check('restart: the 90-day hold rendered exactly ("Call us or email support@... set you up again." + the line), the number once',
    holdText === 'It has been more than 90 days since The Royal Hotel left, so the account is on hold and cannot be restarted from here. Call us or email support@venueplay.com.au and we will set you up again. ' + CANON
    && nOnce(holdText), holdText);
  check('restart: vpbProspectHeld (the prospect\'s held words) names no number of its own; its JSON caller adds the line, so once',
    count(WS, "cannot be restarted from here. Call us or email support@venueplay.com.au and we will set you up again.';") === 1
    && count(WS, "cannot be restarted from here. Call us on") === 0);
  check('restart: the add-card "on hold" page (real vpbProspectHeld) shows the number once in the message and page together, twice at most (its "or call" link + the line)',
    count(visible(heldHtml), NUMBER) === 2 && visible(heldHtml).indexOf('Call us or email support@venueplay.com.au and we will set you up again.') !== -1, visible(heldHtml).slice(-320));
  /* The onboarding stop page (/stop/), as the Worker serves it: not configured (503), a bad link (403), and the page's own
     "did not go through" words in its script (200). */
  var STOP_ENV = { VP_UNSUB_SECRET: 's', SUPABASE_URL: 'https://x.example', SUPABASE_SERVICE_KEY: 'k' };
  var stopReq = { method: 'GET', headers: { get: function () { return ''; } }, text: function () { return Promise.resolve(''); } };
  var BY_HAND_T = 'Call us or email hello@venueplay.com.au, and we will take you off by hand. ' + CANON;
  var s503 = (await vpaHandleOnboardingStop(stopReq, {}, '/stop/abc')).b;
  check('stop page, not configured: "This is having a moment. Call us or email hello@..." + the line, the number once on the page',
    visible(s503).indexOf('This is having a moment. ' + BY_HAND_T) !== -1 && nOnce(s503), visible(s503).slice(0, 400));
  var s403 = (await vpaHandleOnboardingStop(stopReq, STOP_ENV, '/stop/nothex')).b;
  check('stop page, a bad link: "Use the link in the reminder itself. Call us or email hello@..." + the line, the number once on the page',
    visible(s403).indexOf('Use the link in the reminder itself. ' + BY_HAND_T) !== -1 && nOnce(s403), visible(s403).slice(0, 400));
  check('stop page: BY_HAND in the source is "Call us or email hello@..." + the line (all 3 variants use it)',
    count(WS, "const BY_HAND = 'Call us or email hello@venueplay.com.au, and we will take you off by hand. ' + VP_SUPPORT_HOURS_LINE;") === 1
    && count(WS, "+ BY_HAND + '</p>'") >= 3);
  var faq = readFile('venueplay/data/help-faq.json');
  check('the FAQ file is unchanged in spirit: the venue answer keeps its number and "press 2", and holds no hours line (the console adds it under the answer)', faq.indexOf('call 07 5228 3667 and press 2.') !== -1 && faq.indexOf(HOURS_WORDS) === -1);
  ['venueplay/index.html', 'venueplay/nsw.html', 'venueplay/terms.html', 'venueplay/privacy.html'].forEach(function (f) {
    var s;
    try { s = readFile(f); } catch (e) { return; }
    check(f + ': a public page: no number and no hours line', s.indexOf('5228') === -1 && s.indexOf('Need a hand? Call us on') === -1);
  });

  print('');
  print(fails ? (fails + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
}
var done = false, err = null;
main().then(function () { done = true; }, function (e) { err = e; done = true; });
for (var i = 0; i < 400 && !done; i++) drain();
if (err) { print('  FAIL the suite threw: ' + (err && err.stack || err)); fails++; }
if (!done) { print('  FAIL the suite never finished'); fails++; }
if (fails) throw new Error(fails + ' failed');
