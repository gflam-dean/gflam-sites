/* A SELF SIGN-UP CANCELLING IN ITS FREE MONTH, CARD ON FILE (queue row 579, INBOX 874 + 877, spec trial-cancel-spec-877-26nov.md,
   variant A: words only; nothing POSTed to Stripe changes).

   This RUNS the real vpbCancelVenue, vpbAccountSummary, vpaFireCancelAlert and vpaFireCancelConfirm out of the deployed Worker file,
   with the database, Stripe and Resend held in memory (nothing leaves this process). It holds:
     - the "free month, you will not be charged" words ONLY when Stripe said trialing in the same request (active, unknown, a failed
       read, a trial already over, or a group with other live venues keep the paid words);
     - the database write is exactly what it was (one cancel_at_period_end patch), the undo clears it and says the first payment date stays;
     - the confirmation email has no paid-period words, the date, the undo line; the alert carries the subject, reason, contact and a reply
       DRAFT that nobody sends for us (no price, no em dash, the support line once with the hours);
     - the billing summary carries card_trial only for a trialing, last-live venue, and the page has no copy of its own.
   Run from the repo root:  jsc tools/test-trial-cancel-579.js */
var SRC = 'venueplay-backend/worker/venueplay-api-FULL.js';
var RAW = readFile(SRC);
var src = RAW
  .replace(/^export default/m, 'var _d =')
  .replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '')
  .replace(/^export\s*\{[^}]*\}\s*;?/mg, '') + '\n;var __HOURS_LINE = VP_SUPPORT_HOURS_LINE, __WORDS = VPA_CARD_TRIAL;\n';
console = { log: function () {}, warn: function () {}, error: function () {} };
(0, eval)(src);
var PAGE = readFile('venueplay/app/billing.html');

var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400))); } }
function visible(h) { return String(h || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' '); }
function count(h, n) { var c = 0, i = -1; while ((i = h.indexOf(n, i + 1)) !== -1) c++; return c; }

var ENV = { SUPABASE_URL: 'https://example.invalid', RESEND_API_KEY: 'x' };
var TRIAL_END = 1830000000;                 // Tuesday 28 December 2027, Brisbane: far ahead of any clock this runs on
var ENDS = 'Tuesday 28 December';
var row, patches, audits, mails, sync, venues, founding, stripePosts, readFails, secondFails, syncRowsOverride, secondRowsOverride;

function arm(opts) {
  opts = opts || {};
  row = { id: 'v1', name: 'Northcott Test Club', slug: 'northcott', status: 'active', suspended_reason: null, cancel_at_period_end: !!opts.cancelled,
          max_players: 50, postcode: '4000', timezone: 'Australia/Brisbane' };
  venues = [row].concat(opts.others || []);
  patches = []; audits = []; mails = []; stripePosts = []; readFails = !!opts.readFails; secondFails = !!opts.secondFails; syncRowsOverride = opts.syncRows || null; secondRowsOverride = opts.secondRows || null;
  founding = { contact_name: 'Jess Smith', mobile: '0400 111 222', contact_email: 'owner@example.invalid' };
  var sub = ('sub' in opts) ? opts.sub : { status: 'trialing', trial_end: TRIAL_END };
  sync = { periodEnd: TRIAL_END, monthly: 12500, sub: sub, itemId: 'si_1', priceId: 'price_1', quantity: 50 };
  if (opts.noItem) delete sync.itemId;
  vpbRequireOwner = function () { return Promise.resolve({ account: { id: 'acct_1', plan: 'monthly', stripe_subscription_id: 'sub_1', contact_email: 'owner@example.invalid' },
    venues: venues, perms: null, owner: true, adminActor: null, authUserId: 'user_1' }); };
  vpbOwnerOnly = function () { return null; };
  vpaProspectRowFor = function () { return Promise.resolve(null); };
  vpaSelect = function (env, table, q) {
    if (table === 'venueplay_founding') return Promise.resolve([founding]);
    if (table === 'vp_venues') return Promise.resolve([{ closed_at: null }]);
    return Promise.resolve([]);
  };
  vpaPatch = function (env, table, q, body) { if (table === 'vp_venues') { patches.push(body); for (var k in body) row[k] = body[k]; } return Promise.resolve({}); };
  /* THE REAL vpaSyncAccountQuantity AND vpbAccountTotal RUN. Only the wires are fake: the venues read (fetch), Stripe's subscription read and Stripe's POST. */
  fetch = function (url) {
    if (readFails) return Promise.resolve({ ok: false, status: 500, json: function () { return Promise.resolve([]); } });
    /* the sync's own read (vpbAccountTotal, select=max_players,...) and the words' read (vpaCardTrialAccountRows, select=id,...) are
       told apart by the select, so a case can fail or change only the SECOND one (review S1/S3). */
    var second = /select=id,/.test(url);
    if (second && secondFails) return Promise.resolve({ ok: false, status: 500, json: function () { return Promise.resolve([]); } });
    var rows = venues.map(function (v) { return { id: v.id, max_players: v.max_players, pending_players: v.pending_players == null ? null : v.pending_players, cancel_at_period_end: !!v.cancel_at_period_end }; });
    if (!second && syncRowsOverride) rows = syncRowsOverride;
    if (second && secondRowsOverride) rows = secondRowsOverride;
    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(rows); } });
  };
  vpbSubItem = function () { return Promise.resolve(sync); };
  vpbStripePost = function (env, path, body) { stripePosts.push({ path: path, body: body }); return Promise.resolve({ id: 'ok' }); };
  vpaInsert = function (env, table, body) { audits.push(body); return Promise.resolve({}); };
  vpbFreeMonthTrueUp = function () { return Promise.resolve(); };
  vpaAccountContacts = function () { return Promise.resolve(['owner@example.invalid']); };
  vpaSendEmail = function (env, to, subject, html) { mails.push({ to: to, subject: subject, html: html }); return Promise.resolve(true); };
  vpaFireDeliveryFailure = function () { return Promise.resolve(); };
}
function press(undo, reason, detail) {
  var body = { venue_id: 'v1', undo: !!undo };
  if (reason) { body.reason = reason; body.reason_detail = detail || ''; }
  var req = { json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(JSON.stringify(body)); } };
  var out = null;
  vpbCancelVenue(req, ENV, function (b, status) { return { body: b, status: status || 200 }; })
    .then(function (r) { out = r; }, function (e) { out = { body: { error: 'THREW ' + e }, status: 0 }; });
  drainMicrotasks(); drainMicrotasks(); drainMicrotasks();
  return out;
}
function alertMail() { return mails.filter(function (m) { return /CANCEL/.test(m.subject); })[0]; }
function confirmMail() { return mails.filter(function (m) { return /cancellation is confirmed/.test(m.subject); })[0]; }
function decodeMailto(html) {
  var m = /href="(mailto:[^"]+)"/.exec(html); if (!m) return null;
  var u = m[1].replace(/&amp;/g, '&'); var q = u.split('?')[1] || '';
  var o = {}; q.split('&').forEach(function (p) { var i = p.indexOf('='); o[p.slice(0, i)] = decodeURIComponent(p.slice(i + 1)); });
  o.to = u.slice(7).split('?')[0]; return o;
}

print('A self sign-up cancels in its free month, Stripe says trialing');
arm();
var r = press(false, 'expensive', 'The cost is too much for a small club');
var b = r && r.body;
check('the owner is told it worked, as a free month cancel', b && b.ok === true && b.cancelling === true && b.trial === true, r);
check('the reply names the date and says the card will not be charged', b && b.text && b.text.indexOf(ENDS) !== -1 && /Your card will not be charged/.test(b.text), b && b.text);
check('and says nothing of a paid period', b && !/paid|pay\b/i.test(b.text), b && b.text);
check('the database write is exactly what it was: one patch, cancel_at_period_end true, nothing else', patches.length === 1 && JSON.stringify(patches[0]) === '{"cancel_at_period_end":true}', patches);
check('the audit row still says venue_cancel_scheduled with the reason', audits.some(function (a) { return a.action === 'venue_cancel_scheduled' && a.detail.reason === 'expensive'; }), audits.map(function (a) { return a.action; }));

print('');
print('Dean\'s alert');
var am = alertMail();
check('the alert went out', !!am, mails.map(function (m) { return m.subject; }));
check('subject says first month, card on file (Dean 3 Dec, INBOX 1076.6: no "free")', am && /CANCELLED VENUE: Northcott Test Club \(first month, card on file\)/.test(am.subject), am && am.subject);
var av = visible(am && am.html);
check('heading and lead say nothing has been charged and nothing will be, with the date', /has cancelled during their first month/.test(av) && /nothing has been charged and nothing will be/.test(av) && av.indexOf(ENDS) !== -1, av.slice(0, 300));
check('plan row, reason label and what they said are there', av.indexOf('First month, card on file, not charged') !== -1 && av.indexOf('It costs too much for us') !== -1 && av.indexOf('The cost is too much for a small club') !== -1, av);
check('the contact is there: name, mobile as a tel link, email', av.indexOf('Jess Smith') !== -1 && /href="tel:0400111222"/.test(am.html) && av.indexOf('owner@example.invalid') !== -1, av);
var mt = decodeMailto(am && am.html);
check('the reply button is a mailto DRAFT to the owner with the venue in the subject', mt && mt.to === 'owner@example.invalid' && mt.subject === 'Your venueplay first month at Northcott Test Club', mt);
check('the draft body says first month, never free', mt && mt.body.indexOf('You still have your first month until ' + ENDS) !== -1 && !/free/i.test(mt.body), mt && mt.body);
check('the draft greets by first name and names the date', mt && /^Hi Jess,/.test(mt.body) && mt.body.indexOf(ENDS) !== -1, mt && mt.body);
check('the cost clause is there for the cost reason', mt && mt.body.indexOf('or the cost is the worry,') !== -1, mt && mt.body);
check('the draft carries the support line once, with the hours, and no mobile', mt && count(mt.body, __HOURS_LINE) === 1 && count(mt.body, '07 5228 3667') === 1 && !/04\d\d ?\d{3} ?\d{3}/.test(mt.body), mt && mt.body);
check('the draft has no price and no em dash', mt && !/\$\d/.test(mt.body) && mt.body.indexOf('—') === -1 && mt.body.indexOf('–') === -1, mt && mt.body);
check('nothing was sent to the owner by us: the only mail to the owner address is the confirmation', mails.every(function (m) { return m.to === 'owner@example.invalid' ? /cancellation is confirmed/.test(m.subject) : true; }), mails.map(function (m) { return m.to + ' ' + m.subject; }));
arm();
press(false, 'not_using', '');
var mt2 = decodeMailto(alertMail().html);
check('another reason drops the cost clause', mt2 && mt2.body.indexOf('cost is the worry') === -1 && mt2.body.indexOf('not working for you, I would like') !== -1, mt2 && mt2.body);

print('');
print('The confirmation email to the account');
arm();
press(false, 'other', '');
var cm = confirmMail(), cv = visible(cm && cm.html);
check('subject says the first month runs to the date', cm && cm.subject === 'Your venueplay cancellation is confirmed - first month runs to ' + ENDS, cm && cm.subject);
check('the email never says free (subject, preheader, body)', cm && !/free/i.test(cm.subject) && !/free/i.test(visible(cm.html)), cm && cm.subject + ' | ' + visible(cm.html).match(/.{0,60}free.{0,60}/i));
check('it says the card will not be charged and there is nothing to pay', /We will not charge your card, and there is nothing to pay/.test(cv), cv);
check('it never says paid, already paid for or period', !/already paid|paid for|period|further charge/i.test(cv), cv);
check('it has the last day, the until-midnight row, the undo line and the button', cv.indexOf('Last day') !== -1 && cv.indexOf(ENDS) !== -1 && cv.indexOf('Until midnight that day') !== -1
  && /You can undo this yourself on your billing page any time on Tuesday 28 December, and your first month carries on as before/.test(cv) && cv.indexOf('Undo this cancellation') !== -1 && cv.indexOf('Keep my free month going') === -1, cv.slice(300, 700));
check('the support line is not twice', count(cv, 'Monday to Friday, 9am to 5pm') <= 1, count(cv, 'Monday to Friday, 9am to 5pm'));
/* MIDNIGHT ON THE NAMED DAY (Dean 4 Dec 2026, INBOX 1106/1113 option A): access 'until midnight on', undo 'any time on', no 'close'. */
check('MIDNIGHT: the email keeps games running "until midnight that day", the undo has no "until", and no "close" is left for the last day',
  /keep running until midnight that day/.test(cv) && !/until close|up to close|Until close/i.test(cm && cm.html || '')
  && !/until/.test((cv.match(/Changed your mind\?[^.]*/) || [''])[0]), (cv.match(/Changed your mind\?[^.]*/) || [''])[0]);
check('MIDNIGHT: the reply on the page says "runs until midnight on Tuesday 28 December" and "Press Keep this venue any time on Tuesday 28 December."',
  b && /runs until midnight on Tuesday 28 December, so you can keep playing until then/.test(b.text) && /Press Keep this venue any time on Tuesday 28 December\.$/.test(b.text), b && b.text);

print('');
print('Everything else keeps the paid words, byte for byte');
['active', 'past_due'].forEach(function (st) {
  arm({ sub: { status: st, trial_end: TRIAL_END } });
  var rr = press(false, 'other', '');
  check(st + ': the reply is the old one, no text, no trial', rr.body && JSON.stringify(rr.body) === '{"ok":true,"cancelling":true,"ends":"28 December 2027"}', rr.body);
  var c = confirmMail();
  check(st + ': the email is the paid one', c && c.subject === 'Your venueplay cancellation is confirmed - last day 28 December 2027' && /already paid for/.test(visible(c.html)), c && c.subject);
  var a = alertMail();
  check(st + ': the alert is the old one', a && /CANCELLED VENUE: Northcott Test Club$/.test(a.subject) && visible(a.html).indexOf('has scheduled their cancellation') !== -1 && !decodeMailto(a.html), a && a.subject);
});
arm({ sub: { error: { message: 'No such subscription' } } });
var rr = press(false, '', '');
check('a Stripe read that failed: the paid words, no promise of no charge', rr.body && !rr.body.text && !rr.body.trial && confirmMail() && /already paid for/.test(visible(confirmMail().html)), rr.body);
arm({ sub: null });
rr = press(false, '', '');
check('no subscription read at all: the paid words', rr.body && !rr.body.text && !rr.body.trial, rr.body);
arm({ sub: { status: 'trialing', trial_end: 1500000000 } });
rr = press(false, '', '');
check('a trial that is already over (trial_end in the past): the paid words', rr.body && !rr.body.text && !rr.body.trial, rr.body);
arm({ others: [{ id: 'v2', name: 'Second Bar', status: 'active', cancel_at_period_end: false, max_players: 20, postcode: '4000' }] });
rr = press(false, '', '');
check('a group with another live venue (still billed): the paid words, not "your card will not be charged"', rr.body && !rr.body.text && !rr.body.trial, rr.body);
check('and the REAL sync keeps the subscription (cancel_at_period_end false, quantity 20)', stripePosts.length === 2 && stripePosts[0].body.cancel_at_period_end === 'false' && stripePosts[1].body.quantity === 20, stripePosts);
arm({ sub: { error: { message: 'x' }, status: 'trialing', trial_end: TRIAL_END } });
rr = press(false, '', '');
check('a Stripe ERROR body that still carries status trialing and a future trial_end is NOT counted as trialing (the paid words)', rr.body && !rr.body.text && !rr.body.trial && /already paid for/.test(visible(confirmMail().html)), rr.body);
arm({ noItem: true });
rr = press(false, '', '');
check('a Stripe read that returns no item: the real sync fails, the cancel is rolled back with a 502 and no words', rr.status === 502 && row.cancel_at_period_end === false && !confirmMail() && !alertMail(), [rr, row.cancel_at_period_end]);

print('');
print('Siblings that are NOT flagged to cancel but are still billed (review MUST 1), the REAL sync with a fake Stripe');
function sib(extra) { var o = { id: 'v2', name: 'Second Bar', status: 'active', cancel_at_period_end: false, max_players: 20, postcode: '4000' }; for (var k in extra) o[k] = extra[k]; return o; }
[['HQ manual suspend', { status: 'suspended', suspended_reason: 'manual' }],
 ['nonpayment suspend', { status: 'suspended', suspended_reason: 'nonpayment' }],
 ['switched off by the prospect free month cancel', { status: 'suspended', suspended_reason: 'cancelled' }]].forEach(function (c) {
  arm({ others: [sib(c[1])] });
  var q = press(false, 'other', '');
  check(c[0] + ' sibling with 20 players: still billed, so the paid words (no promise of no charge)', q.body && !q.body.text && !q.body.trial && confirmMail() && /already paid for/.test(visible(confirmMail().html)) && !decodeMailto(alertMail().html), q.body);
  check(c[0] + ': Stripe is told to KEEP the subscription at quantity 20 (the card will be charged, and the words now agree)', stripePosts[0].body.cancel_at_period_end === 'false' && stripePosts[1].body.quantity === 20, stripePosts);
});
arm({ others: [sib({ status: 'suspended', suspended_reason: 'cancelled', cancel_at_period_end: true })] });
var q2 = press(false, 'other', '');
check('a sibling that is flagged to cancel (cancelled): not billed, the free month words, and the real sync ends the whole subscription', q2.body && q2.body.trial === true && /Your card will not be charged/.test(q2.body.text) && stripePosts.length === 1 && stripePosts[0].body.cancel_at_period_end === 'true' && stripePosts[0].path === 'subscriptions/sub_1', [q2.body, stripePosts]);
arm({ others: [sib({ max_players: 0 })] });
q2 = press(false, 'other', '');
check('a sibling with 0 players: nothing billed, the free month words, whole subscription ends', q2.body && q2.body.trial === true && stripePosts.length === 1 && stripePosts[0].body.cancel_at_period_end === 'true', [q2.body, stripePosts]);
arm({ others: [sib({})] });
q2 = press(false, 'other', '');
check('a live sibling: the paid words, subscription kept (cancel_at_period_end false)', q2.body && !q2.body.text && stripePosts[0].body.cancel_at_period_end === 'false', [q2.body, stripePosts]);
arm({ others: [sib({ pending_players: 0, max_players: 20 })] });
q2 = press(false, 'other', '');
check('a sibling with a scheduled reduction to 0 is billed 0 (same rule as billing): free month words', q2.body && q2.body.trial === true && stripePosts[0].body.cancel_at_period_end === 'true', [q2.body, stripePosts]);
arm({ others: [sib({ status: 'suspended', suspended_reason: 'manual' })], readFails: true });
q2 = press(false, 'other', '');
check('a failed venues read: nothing is promised (the real sync throws, nothing reaches the owner as a free month)', !(q2.body && q2.body.text) && stripePosts.length === 0, [q2, stripePosts]);
/* S1 (re-review 27 Nov): the sync's read SUCCEEDS, only the SECOND read (the one that chooses the words) fails. */
arm({ others: [sib({ status: 'suspended', suspended_reason: 'cancelled', cancel_at_period_end: true })], secondFails: true });
q2 = press(false, 'other', '');
check('S1 second read fails while the sync read worked and the whole subscription DID end: no free words (a failed read is never "unbilled", the handler catch is never "true")',
  q2.body && q2.body.ok === true && !q2.body.text && !q2.body.trial && stripePosts.length === 1 && stripePosts[0].body.cancel_at_period_end === 'true' && confirmMail() && /already paid for/.test(visible(confirmMail().html)) && !decodeMailto(alertMail().html), [q2.body, stripePosts]);
arm({ others: [sib({})], secondFails: true });
q2 = press(false, 'other', '');
check('S1 second read fails next to a billed sibling: the old paid words, no promise of no charge, Stripe keeps the subscription',
  q2.body && q2.body.ok === true && !q2.body.text && !q2.body.trial && stripePosts[0].body.cancel_at_period_end === 'false' && /already paid for/.test(visible(confirmMail().html)), [q2.body, stripePosts]);
/* S3: the two reads DISAGREE, so wholeEnds has to decide on its own: free words only when BOTH agree. */
arm({ others: [sib({})], secondRows: [{ id: 'v1', max_players: 50, pending_players: null, cancel_at_period_end: true }, { id: 'v2', max_players: 0, pending_players: null, cancel_at_period_end: false }] });
q2 = press(false, 'other', '');
check('S3 the words read says no other venue is billed but the sync total says the subscription does NOT end: paid words (wholeEnds decides alone)',
  q2.body && q2.body.ok === true && !q2.body.text && !q2.body.trial && stripePosts[0].body.cancel_at_period_end === 'false' && /already paid for/.test(visible(confirmMail().html)) && !decodeMailto(alertMail().html), [q2.body, stripePosts]);
arm({ others: [sib({ max_players: 0 })], secondRows: [{ id: 'v1', max_players: 50, pending_players: null, cancel_at_period_end: true }, { id: 'v2', max_players: 20, pending_players: null, cancel_at_period_end: false }] });
q2 = press(false, 'other', '');
check('S3 the sync total says the subscription ends but the words read sees a billed sibling: paid words (othersUnbilled decides alone)',
  q2.body && q2.body.ok === true && !q2.body.text && !q2.body.trial && stripePosts[0].body.cancel_at_period_end === 'true' && /already paid for/.test(visible(confirmMail().html)), [q2.body, stripePosts]);
arm({ others: [sib({ max_players: 0 })], secondRows: [{ id: 'v1', max_players: 50, pending_players: null, cancel_at_period_end: true }, { id: 'v2', max_players: 0, pending_players: null, cancel_at_period_end: false }] });
q2 = press(false, 'other', '');
check('S3 both reads agree nothing else is billed: the free month words (control)', q2.body && q2.body.trial === true && /Your card will not be charged/.test(q2.body.text), q2.body);
arm({ cancelled: true, others: [sib({ status: 'suspended', suspended_reason: 'manual' })] });
q2 = press(true, '', '');
check('Keep this venue next to a still-billed sibling: the old keep words (no "first payment stays")', q2.body && q2.body.ok === true && !q2.body.text, q2.body);
arm({ others: [sib({ status: 'suspended', suspended_reason: 'manual' })] });
var sm = summary({ status: 'trialing', trial_end: TRIAL_END }, [sib({ status: 'suspended', suspended_reason: 'manual' })]);
check('the summary uses the same rule: a manual-suspended billed sibling means no card_trial words', sm && sm.venues && sm.venues[0] && !sm.venues[0].card_trial, sm && sm.venues);
sm = summary({ status: 'trialing', trial_end: TRIAL_END }, [sib({ status: 'suspended', suspended_reason: 'cancelled', cancel_at_period_end: true })]);
check('the summary with an unbilled (cancelled) sibling: card_trial words, the same as the reply', sm && sm.venues && sm.venues[0] && sm.venues[0].card_trial, sm && sm.venues);
/* S2: the summary's own read fails (billed sibling): no card_trial, the paid words */
sm = summary({ status: 'trialing', trial_end: TRIAL_END }, [sib({ status: 'suspended', suspended_reason: 'manual' })], { secondFails: true });
check('S2 the summary with a failed venues read and a billed sibling: no card_trial (paid words), the page still loads', sm && sm.venues && sm.venues[0] && !sm.venues[0].card_trial, sm);
sm = summary({ status: 'trialing', trial_end: TRIAL_END }, [sib({ status: 'suspended', suspended_reason: 'cancelled', cancel_at_period_end: true })], { secondFails: true });
check('S2 the summary with a failed venues read and an unbilled sibling: still no card_trial (a failed read is never "unbilled")', sm && sm.venues && sm.venues[0] && !sm.venues[0].card_trial, sm);
/* 4 since 21 Dec 2026: Keep the basics (vpbKeepBasicsCheck, "the only billed venue") asks the same rule, not a copy of it. */
check('the summary and the handler share ONE rule: both call vpaCardTrialOthersUnbilled', count(RAW, 'vpaCardTrialOthersUnbilled(') === 4, count(RAW, 'vpaCardTrialOthersUnbilled('));

print('');
print('Which day is named (the 3 to 5am switch-off)');
check('a trial ending 01:30 Sydney on 26 Dec (14:30 UTC 25 Dec) names the PREVIOUS day, Friday 25 December', vpaCardTrialEndWords(Date.UTC(2026, 11, 25, 14, 30) / 1000, 'Australia/Sydney') === 'Friday 25 December', vpaCardTrialEndWords(Date.UTC(2026, 11, 25, 14, 30) / 1000, 'Australia/Sydney'));
check('a trial ending 15:00 Sydney on 26 Dec (04:00 UTC) names the same day, Saturday 26 December', vpaCardTrialEndWords(Date.UTC(2026, 11, 26, 4, 0) / 1000, 'Australia/Sydney') === 'Saturday 26 December', vpaCardTrialEndWords(Date.UTC(2026, 11, 26, 4, 0) / 1000, 'Australia/Sydney'));
/* ONE rule with the last-day email (vpaLastNightTs, re-check of INBOX 1077): an end before the 5am sweep is off that morning,
   an end after it plays that night (off at 3am the next morning). */
check('a trial ending 04:59 local names the previous day (04:59 on the 10th is Tuesday 9th), 05:59 names the day itself (it plays that night)', vpaCardTrialEndWords(Date.UTC(2026, 5, 9, 18, 59) / 1000, 'Australia/Brisbane') === 'Tuesday 9 June' && vpaCardTrialEndWords(Date.UTC(2026, 5, 9, 19, 59) / 1000, 'Australia/Brisbane') === 'Wednesday 10 June', [vpaCardTrialEndWords(Date.UTC(2026, 5, 9, 18, 59) / 1000, 'Australia/Brisbane'), vpaCardTrialEndWords(Date.UTC(2026, 5, 9, 19, 59) / 1000, 'Australia/Brisbane')]);
check('the free-month words and the last-day email name ONE night: vpaCardTrialEndWords is vpaLastNightTs\'s day for every hour of a year in Sydney',
      (function () { var bad = 0, t0 = Date.UTC(2026, 0, 1) / 1000; for (var h = 0; h < 366 * 24; h += 1) { var e = t0 + h * 3600 + 1234; var w = vpaCardTrialEndWords(e, 'Australia/Sydney'), n = vpaLastNightTs(e);
        if (w !== vpaLocalWeekday(n, 'Australia/Sydney') + ' ' + (+vpaLocalDate(n, 'Australia/Sydney').slice(8)) + ' ' + ['January','February','March','April','May','June','July','August','September','October','November','December'][+vpaLocalDate(n, 'Australia/Sydney').slice(5, 7) - 1]) bad++; } return bad; })() === 0);

print('');
print('Keep this venue, during the free month');
arm({ cancelled: true });
var u = press(true, '', '');
check('both flags are cleared and it says the first payment date is unchanged', u.body && u.body.ok === true && u.body.cancelling === false && u.body.trial === true && row.cancel_at_period_end === false
  && /first payment stays on its original date/.test(u.body.text), [u.body, row]);
check('an undo sends no confirmation and no card-trial alert', !confirmMail() && (!alertMail() || /UN-?CANCEL|UNDONE/i.test(alertMail().subject) && !decodeMailto(alertMail().html)), mails.map(function (m) { return m.subject; }));

print('');
print('The billing summary and the page');
function summary(subSays, others, extra) {
  var ao = { sub: subSays, others: others, cancelled: true }; for (var k in (extra || {})) ao[k] = extra[k];
  arm(ao);
  vpbSubItem = function () { return Promise.resolve({ sub: subSays, priceId: 'price_1', quantity: 50 }); };
  vpbStripeGet = function () { return Promise.resolve({ balance: 0 }); };
  var out = null;
  vpbAccountSummary({}, ENV, function (b, status) { return { body: b, status: status || 200 }; }).then(function (x) { out = x; }, function (e) { out = { body: { error: 'THREW ' + e } }; });
  drainMicrotasks(); drainMicrotasks(); drainMicrotasks();
  return out && out.body;
}
var s1 = summary({ status: 'trialing', trial_end: TRIAL_END });
var ct = s1 && s1.venues && s1.venues[0] && s1.venues[0].card_trial;
check('trialing: the venue carries card_trial with its date, dialog, banner and Keep words', ct && ct.ends_words === ENDS && ct.cancel_text.indexOf('we will not charge your card') !== -1
  && ct.banner_text.indexOf(ENDS) !== -1 && /first payment stays on its original date/.test(ct.keep_ask), s1 && s1.error || ct);
check('MIDNIGHT: the banner and dialog say "until midnight on" the day, and the dialog\'s change-your-mind line is "any time on" it',
  ct && ct.banner_text === 'This venue is set to cancel. Your first month runs until midnight on ' + ENDS + ' and your card will not be charged.'
  && ct.cancel_text.indexOf('Your first month runs until midnight on ' + ENDS + '.') === 0 && /You can change your mind any time on /.test(ct.cancel_text) && !/before then/.test(ct.cancel_text), ct);
check('and it is NOT v.trial (that would hide the steppers)', s1 && s1.venues && !s1.venues[0].trial, s1 && s1.venues);
var s2 = summary({ status: 'active' });
check('active: no card_trial', s2 && s2.venues && !s2.venues[0].card_trial, s2 && s2.venues);
var s3 = summary({ status: 'trialing', trial_end: TRIAL_END }, [{ id: 'v2', name: 'Second Bar', status: 'active', cancel_at_period_end: false, max_players: 20, postcode: '4000' }]);
check('a group with another live venue: no card_trial', s3 && s3.venues && !s3.venues[0].card_trial, s3 && s3.venues);
check('the page takes its words from the Worker: it reads card_trial.cancel_text, banner_text and keep_ask, and has no copy of the free month words',
  PAGE.indexOf('v.card_trial && v.card_trial.cancel_text ? esc(v.card_trial.cancel_text)') !== -1 && PAGE.indexOf("'<div class=\"cxbanner\"><span>' + (v.card_trial && v.card_trial.banner_text ? esc(v.card_trial.banner_text)") !== -1 && PAGE.indexOf('vpAsk(v.card_trial && v.card_trial.keep_ask ? v.card_trial.keep_ask') !== -1 && PAGE.indexOf('we will not charge your card') === -1 && PAGE.indexOf('Your card will not be charged') === -1);

print('');
print('The words themselves');
var W = [];
(function walk(o) { Object.keys(o).forEach(function (k) { var v = o[k]; if (typeof v === 'function') { W.push(v('Northcott Test Club', ENDS, 'x', false)); W.push(v('Northcott Test Club')); } else W.push(v); }); })(__WORDS);
var ws = W.filter(function (x) { return typeof x === 'string'; });
check('there are words to hold', ws.length > 20, ws.length);
check('NO "free" in any of the words (Dean 3 Dec, INBOX 1076.6: "first month"; his 12 Nov rule, INBOX 331)', ws.every(function (x) { return !/free/i.test(x); }), ws.filter(function (x) { return /free/i.test(x); }));
check('the email button is the normal one (nothing special): Undo this cancellation', __WORDS.confirmCta === 'Undo this cancellation', __WORDS.confirmCta);
check('no em or en dash, no price, no capital V venueplay, no "Missing" opener, no roster', ws.every(function (x) { return !/[–—]/.test(x) && !/\$\d/.test(x) && !/VenuePlay|Venueplay/.test(x) && !/^Missing/.test(x) && !/roster/i.test(x); }), ws.filter(function (x) { return /[–—]|\$\d|VenuePlay|Missing|roster/i.test(x); }));
check('the only phone number in the words is the support line', (ws.join('\n').match(/\d{2,4} \d{3,4} \d{3,4}/g) || []).every(function (n) { return n === '07 5228 3667'; }));
check('the support number appears only via the constant (no typed copy in the block)', (function () { var i = RAW.indexOf('const VPA_CARD_TRIAL'), j = RAW.indexOf('function vpaCardTrialNow'); return RAW.slice(i, j).indexOf('5228') === -1; })());
check('the goodbye (two days or fewer) is decided before the card-trial wording is chosen', RAW.indexOf('if (claim) {') < RAW.indexOf('const ct = !!(opts.cardTrial && opts.endsWords);'));

print(fails ? 'FAILED ' + fails + ' of ' + ran : 'ALL ' + ran + ' CHECKS PASSED');
