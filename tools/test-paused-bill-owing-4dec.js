/* PAUSED, BILL OWING (Dean, 2 Dec 2026, INBOX 1032 + 1033; built 4 Dec 2026, INBOX 1100).

   "A venue's bill is technically gonna be 150 anyway so let them rejoin as long as they are paying it." A card that failed
   until Stripe gave up is NOT a venue that left: it is "paused, bill owing", never banned, blocked, barred, cancelled or
   "do not contact", and once it pays and comes back nothing says it was ever behind. The come-back itself (pay the bill
   first, any age, no double charge) is tools/test-self-serve-restart.js section 11. THIS suite covers every OTHER place
   the state is shown or counted, each one RUN, not grepped:

     A. the billing Worker: Stripe ending a subscription for failed payments stamps the failed-card clock on a venue that
        was still on (vpaEndAfterLastNight), and an owner's ending does not
     B. HQ > Quiet (POST /admin/quiet-venues, the real handler): a failed card stays on the call list, an ending drops off
     C. HQ > Insights' weekly "Cancelled" count (vpiTally): a failed card is not a closure
     D. the console card and the sign-in bar (vp-session.js holdWords, suspensionBanner), owner and host words
     E. Your account (billing.html leftWords), with the come-back switch on and off, and the words on the console card
        and the bar true in BOTH switch states (review S2); once the bill is paid on Stripe's page, no "bill owing" (S3)
     F. HQ's venue badges, the Cancelled filter, the billing line and the account badge (hq.html), lifted by name
     G. a database WITHOUT migration 233's column: everything reads exactly as before (review NICE, 4 Dec 2026)

   Run from the repo root:  jsc tools/test-paused-bill-owing-4dec.js */
load('tools/rig-billing-worker.js');
var ran = 0, fails = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 500))); } }
function section(t) { print(''); print(t); }
function lift(src, name) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ': a test that cannot find its subject cannot fail');
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k);
}
function settle(p) { var out = null; p.then(function (r) { out = { ok: r }; }, function (e) { out = { threw: String(e && e.stack || e) }; });
  for (var i = 0; i < 5000 && !out; i++) drainMicrotasks(); return out || { threw: 'never finished' }; }
var BAD_WORDS = /\b(banned|ban|blocked|barred|blacklist|do not contact|debt|delinquent)\b/i;
var NOW = Date.now();
function ago(d) { return new Date(NOW - d * 86400000 - 60000).toISOString(); }
var V = function (n) { return '00000000-0000-4000-8000-0000004dec' + ('0' + n).slice(-2); };

/* ================= A. Stripe ends a subscription for failed payments ================= */
section('A. Stripe ends the subscription because the card kept failing: a venue still on gets the failed-card clock');
function endWorld(venues) {
  DB = {};
  tbl('venueplay_founding').push({ id: 'f1', stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1', contact_email: 'o@example.invalid', plan: 'monthly', status: 'card_on_file' });
  venues.forEach(function (v) { tbl('vp_venues').push(Object.assign({ founding_id: 'f1', status: 'active', suspended_reason: null, cancel_at_period_end: false, closed_at: null, nonpayment_since: null, timezone: 'Australia/Brisbane' }, v)); });
}
function venue(id) { return tbl('vp_venues').filter(function (v) { return v.id === id; })[0]; }
endWorld([{ id: V(1), name: 'Still On Pub' }, { id: V(2), name: 'Already Paused Pub', status: 'suspended', suspended_reason: 'nonpayment', nonpayment_since: ago(40) }]);
var a1 = settle(vpaEndAfterLastNight(ENV, 'cus_1', { id: 'sub_1', cancellation_details: { reason: 'payment_failed' } }));
check('the handler finishes', !!a1.ok || a1.ok === undefined && !a1.threw, a1);
check('a venue still on when Stripe gave up: switched off, ended, AND the failed-card clock stamped (so it reads paused, bill owing)',
  venue(V(1)).status === 'suspended' && venue(V(1)).suspended_reason === 'ended' && !!venue(V(1)).nonpayment_since && vpaFailedCardEnding(venue(V(1))), venue(V(1)));
check('a venue already paused for the card keeps its ORIGINAL clock (never restarted)', venue(V(2)).suspended_reason === 'ended' && venue(V(2)).nonpayment_since === ago(40), venue(V(2)));
var au = tbl('vp_admin_audit').filter(function (r) { return r.action === 'venue_subscription_ended'; });
check('HQ\'s record counts both as failed-card endings (2), none as a plain switch-off', au.length === 1 && au[0].detail.ended_after_failed_card === 2 && au[0].detail.switched_off_now === 0, au);
endWorld([{ id: V(3), name: 'Owner Gone Pub' }]);
settle(vpaEndAfterLastNight(ENV, 'cus_1', { id: 'sub_1', cancellation_details: { reason: 'cancellation_requested' } }));
check('control: any other ending (cancellation_requested) gets NO clock: an ending, as before', venue(V(3)).suspended_reason === 'ended' && !venue(V(3)).nonpayment_since && !vpaFailedCardEnding(venue(V(3))), venue(V(3)));
endWorld([{ id: V(4), name: 'No Sub Pub' }]);
settle(vpaEndAfterLastNight(ENV, 'cus_1'));
check('control: called without the subscription (older callers): no clock, exactly as before', !venue(V(4)).nonpayment_since && venue(V(4)).suspended_reason === 'ended', venue(V(4)));

/* THE REAL DATABASE ANSWERS ONLY THE COLUMNS ASKED FOR. The rig hands back whole rows, so a read that never asks for the
   failed-card clock would still "see" it and these checks could not fail. Every vp_venues read with a select here gets
   exactly its columns. */
var preProj = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url), mth = (opts && opts.method) || 'GET';
  var pm = mth === 'GET' && /\/rest\/v1\/vp_venues\?/.test(u) ? /[?&]select=([^&]*)/.exec(u) : null;
  if (!pm || decodeURIComponent(pm[1]) === '*') return preProj(url, opts);
  var want = decodeURIComponent(pm[1]).split(',').filter(Boolean);
  return preProj(url, opts).then(function (r) { if (!r.ok) return r; return r.json().then(function (rows) {
    var out = Array.isArray(rows) ? rows.map(function (x) { var o = {}; want.forEach(function (c) { if (c in x) o[c] = x[c]; }); return o; }) : rows;
    return resp(r.status, out); }); });
};

/* ================= B. HQ > Quiet ================= */
section('B. HQ > Quiet: a venue paused with a bill owing stays on the call list (Dean, 19 Oct: "keep unpaid visible")');
vpaRequireAdmin = async function () { return { id: 'a1', role: 'owner', email: 'hq@example' }; };
function RQ(body) { return { json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(JSON.stringify(body)); }, headers: { get: function () { return ''; } }, url: 'https://api.example/x' }; }
DB = {};
tbl('vp_venues').push(
  { id: V(11), name: 'Failed Card Arms', slug: 'failed-card-arms', status: 'suspended', suspended_reason: 'ended', nonpayment_since: ago(50), cancel_at_period_end: false, closed_at: ago(20), created_at: ago(300) },
  { id: V(12), name: 'Owner Left Arms', slug: 'owner-left-arms', status: 'suspended', suspended_reason: 'ended', nonpayment_since: null, cancel_at_period_end: false, closed_at: ago(20), created_at: ago(300) },
  { id: V(13), name: 'Asked To Go Arms', slug: 'asked-to-go-arms', status: 'suspended', suspended_reason: 'ended', nonpayment_since: ago(50), cancel_at_period_end: true, closed_at: ago(20), created_at: ago(300) });
['vp_sessions', 'vp_players', 'vp_games', 'vp_game_reports', 'vp_admin_audit'].forEach(function (t) { tbl(t); });
var qb = settle(vpaHandleQuietVenues(RQ({ days: 7 }), ENV, J));
var qv = (qb.ok && qb.ok.body && qb.ok.body.venues) || [];
function qrow(id) { return qv.filter(function (v) { return v.id === id; })[0]; }
check('the route answers', qb.ok && qb.ok.status === 200, qb);
check('the failed card is ON the quiet list, with its clock for HQ\'s label', !!qrow(V(11)) && qrow(V(11)).nonpayment_since === ago(50), qv.map(function (v) { return v.name; }));
check('control: an owner\'s ending is off it (it left), as before', !qrow(V(12)), qrow(V(12)));
check('control: an owner who asked to cancel is off it, clock or not', !qrow(V(13)), qrow(V(13)));

/* ================= C. Insights' weekly Cancelled ================= */
section('C. HQ > Insights: a failed card is not counted as Cancelled');
var wk0 = vpmLocalDay(new Date(NOW - 2 * 86400000).toISOString(), 'Australia/Brisbane');
var wk = vpiWeekOf(wk0, new Date(NOW).toISOString());
var mid = new Date(Date.parse(wk + 'T02:00:00Z') + 86400000).toISOString();
var tall = vpiTally({ from: wk, to: vpiAddDays(wk, 6), tests: new Set(), sessions: [], games: [], feedback: [], venues: [
  { id: V(21), name: 'Failed Card Inn', status: 'suspended', suspended_reason: 'ended', nonpayment_since: ago(60), closed_at: mid, created_at: ago(400), timezone: 'Australia/Brisbane' },
  { id: V(22), name: 'Owner Left Inn', status: 'suspended', suspended_reason: 'ended', nonpayment_since: null, closed_at: mid, created_at: ago(400), timezone: 'Australia/Brisbane' }] });
check('one owner ending and one failed card closed the same week: Cancelled is 1, not 2', tall.cancelled === 1, tall.cancelled);

/* ================= D. The console card and the sign-in bar ================= */
section('D. The venue\'s own console card and sign-in bar (vp-session.js): "paused, with a bill owing"');
var SES = readFile('venueplay/app/vp-session.js');
var D = (new Function(lift(SES, 'isArchived') + '\n' + lift(SES, 'isFailedCardEnding') + '\n' + lift(SES, 'holdWords') + '\n' + lift(SES, 'suspensionBanner') +
  '\nvar BAR = null; function statusBar(k, el) { BAR = el; }' +
  '\nreturn { holdWords: holdWords, isFailedCardEnding: isFailedCardEnding, banner: function (ctx) { BAR = null; suspensionBanner(ctx); return BAR && BAR.innerHTML; } };'))();
document = { getElementById: function () { return null; }, createElement: function () { return { style: {}, setAttribute: function () {} }; } };
var FC = { status: 'suspended', suspended_reason: 'ended', nonpayment_since: ago(40), cancel_at_period_end: false };
var ENDED = { status: 'suspended', suspended_reason: 'ended', nonpayment_since: null };
var hwO = D.holdWords(FC, 'owner'), hwH = D.holdWords(FC, 'host'), hwM = D.holdWords(FC, 'manager');
var STAFF_CARD = 'Nothing has been lost. Ask the venue owner to sort it out from their account page, and everything comes straight back on.';
var STAFF_BAR = 'This venue is paused, with a bill owing. Nothing has been lost. Ask the venue owner to sort it out from their account page and everything comes straight back on.';
check('owner: "This venue is paused, with a bill owing", the account page shows how to pay the bill and come back, a link to it',
  hwO.reason === 'bill_owing' && hwO.title === 'This venue is paused, with a bill owing' &&
  hwO.text === 'Nothing has been lost. Your account page shows how to pay the bill and come back, and everything is just as you left it.' &&
  hwO.link && hwO.link.href === '/app/billing.html' && hwO.link.label === 'Open your account', hwO);
check('a host or manager: the same title, ask the venue owner to sort it out, no link',
  hwH.title === 'This venue is paused, with a bill owing' && hwH.text === STAFF_CARD && hwH.link === null &&
  hwM.title === hwH.title && hwM.text === STAFF_CARD && hwM.link === null, [hwH, hwM]);
var hwE = D.holdWords(ENDED, 'owner');
check('control: an owner\'s ending still says it was cancelled (unchanged)', hwE.reason === 'ended' && /It was cancelled/.test(hwE.text), hwE);
var bO = D.banner({ venue: FC, role: 'owner' }), bH = D.banner({ venue: FC, role: 'host' }), bE = D.banner({ venue: ENDED, role: 'owner' });
var bM = D.banner({ venue: FC, role: 'manager' }), bA = D.banner({ venue: FC, role: 'manager', isAdmin: true });
check('the sign-in bar for the owner says paused, with a bill owing, never cancelled', /^This venue is paused, with a bill owing\. Nothing has been lost\. <a href="\/app\/billing\.html"/.test(bO || '') && !/cancel/i.test(bO), bO);
check('the sign-in bar for a host: ask the venue owner to sort it out', bH === STAFF_BAR, bH);
check('the sign-in bar for a MANAGER (who cannot pay: the come-back is owner only): the non-owner words, no link, as on the console card (review S1)',
  bM === STAFF_BAR && !/<a /.test(bM), bM);
check('HQ View as (isAdmin) still sees the owner\'s bar, with the link', /^This venue is paused, with a bill owing\. Nothing has been lost\. <a href="\/app\/billing\.html"/.test(bA || ''), bA);
check('control: the bar for an owner\'s ending still says it was cancelled', /It was cancelled/.test(bE || ''), bE);
check('none of these words says banned, blocked, barred, debt or do not contact, and no em dash',
  [hwO.title, hwO.text, hwH.text, hwM.text, bO, bH, bM].every(function (t) { return !BAD_WORDS.test(t) && !/[\u2014\u2013]/.test(t); }));

/* ================= E. Your account ================= */
section('E. Your account (billing.html): "Your games are paused, with a bill owing"');
var BILL = readFile('venueplay/app/billing.html');
var E = (new Function('var SUPPORT_HOURS_LINE = "Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).";\n' +
  lift(BILL, 'fmtDay') + '\n' + lift(BILL, 'leftWords') + '\nreturn leftWords;'))();
var eOn = E({ state: 'paused_bill_owing', games: false, kept_until: null }, { restart: true, venues: [] });
var eOff = E({ state: 'paused_bill_owing', games: false, kept_until: null }, { restart: false, venues: [] });
check('come-back on: the title, pay the bill below to come back, the restart card, and nothing has been deleted',
  eOn.title === 'Your games are paused, with a bill owing' && eOn.restart === true &&
  eOn.text === 'Nothing has been lost. Pay the bill below to come back, and your games, members list, slides and draws are all just as you left them.' &&
  /^Nothing has been deleted\./.test(eOn.keep), eOn);
check('come-back off (as live until Dean switches it on): the same title, and how to pay and come back by phone or email',
  eOff.title === 'Your games are paused, with a bill owing' && !eOff.restart && /To pay the bill and come back, call us on 07 5228 3667 or email support@venueplay\.com\.au/.test(eOff.text), eOff);
/* REVIEW S2 (4 Dec 2026): the console card and the bar cannot see the come-back switch, so what they promise about the
   account page must be true with it OFF (live until Dean says yes: no amount, call or email) AND with it ON (the pay button). */
var VPS_WORDS = [hwO.text, hwH.text, hwM.text, bO, bH, bM].join(' | ');
check('switch OFF: the card and bar promise only that the account page shows HOW to pay the bill and come back, and the OFF page does: call 07 5228 3667 or email support@, no amount shown',
  /Your account page shows how to pay the bill and come back,/.test(hwO.text) && /to see how to pay the bill and come back\.$/.test(bO) &&
  !/what is owing|settle it/.test(VPS_WORDS) &&
  /To pay the bill and come back, call us on 07 5228 3667 or email support@venueplay\.com\.au/.test(eOff.text) && !/\$\d/.test(eOff.text + ' ' + eOff.keep), [VPS_WORDS, eOff]);
check('switch ON: the same promise is true: the ON page says "Pay the bill below to come back" and carries the pay card',
  /Your account page shows how to pay the bill and come back,/.test(hwO.text) && /^Nothing has been lost\. Pay the bill below to come back,/.test(eOn.text) && eOn.restart === true, [hwO.text, eOn]);
/* REVIEW S3 (4 Dec 2026): the old bill paid on Stripe's own page, the venue still paused (it comes back from here). Once the
   quote says nothing is owing, the card is just paused; until then, or with a bill in the quote, the bill-owing words stand. */
var ST_BO = { state: 'paused_bill_owing', games: false, kept_until: null };
var Q_PAID = { available: true, can_restart: true, bill_owing: true, players: 20, rate: 2.5, today: '$50.00', monthly: '$50.00', card: { brand: 'visa', last4: '4242' } };
var Q_OWING = Object.assign({}, Q_PAID, { owing: { count: 1, total: '$45.00', cents: 4500, bills: [{ month: 'October 2026', amount: '$45.00' }] }, today_total: '$95.00' });
var ePaid = E(ST_BO, { restart: true, venues: [] }, Q_PAID), eOwing = E(ST_BO, { restart: true, venues: [] }, Q_OWING);
var eRef = E(ST_BO, { restart: true, venues: [] }, { available: true, can_restart: false, held: true }), eOffQ = E(ST_BO, { restart: false, venues: [] }, Q_PAID);
check('paid on Stripe\'s page (the quote has nothing owing): "Your games are paused", come back below, the restart card; never "bill owing", never "nothing is owing"',
  ePaid.title === 'Your games are paused' && ePaid.restart === true &&
  ePaid.text === 'Nothing has been lost. Come back below, and your games, members list, slides and draws are all just as you left them.' &&
  !/owing|bill/i.test(ePaid.title + ' ' + ePaid.text) && !BAD_WORDS.test(ePaid.text) && !/[\u2014\u2013]/.test(ePaid.text), ePaid);
check('control: a quote with the bill in it, a refused quote, and the switch off all keep the bill-owing words',
  eOwing.title === eOn.title && eOwing.text === eOn.text && eRef.title === eOn.title && eRef.text === eOn.text &&
  eOffQ.title === eOff.title && eOffQ.text === eOff.text, [eOwing, eRef, eOffQ]);
/* The wiring: leftRestart repaints the card's words from the quote it reads (lifted by name, the page's restartView real). */
function restartRig(q) {
  var els = { leftRestartBtn: { parentNode: { style: {} }, disabled: true }, leftRestartNote: { classList: { toggle: function () {} } },
    leftCardTitle: { textContent: 'Your games are paused, with a bill owing' }, leftCardText: { textContent: eOn.text } };
  var R = (new Function('ELS', 'Q', 'var SUPPORT_HOURS_LINE = "Need a hand?"; var location = { search: "" };\n' +
    'function $(id) { return ELS[id] || null; } function restartVenueId() { return "v1"; } function restartTap() {} function load() {}\n' +
    'function api() { return { then: function (cb) { cb(Q); } }; }\n' +
    lift(BILL, 'fmtDay') + '\n' + lift(BILL, 'leftWords') + '\n' + lift(BILL, 'restartView') + '\n' + lift(BILL, 'leftRestart') + '\nreturn leftRestart;'))(els, q);
  R({ restart: true, venues: [] }, ST_BO);
  return els;
}
var rPaid = restartRig(Q_PAID), rOwing = restartRig(Q_OWING);
check('on the page: once the quote says nothing is owing, the card\'s title and words change to paused, come back below (the button still from the quote)',
  rPaid.leftCardTitle.textContent === 'Your games are paused' && rPaid.leftCardText.textContent === ePaid.text && /^Come back: \$50\.00 today on Visa ending 4242$/.test(rPaid.leftRestartBtn.textContent || ''),
  [rPaid.leftCardTitle.textContent, rPaid.leftCardText.textContent, rPaid.leftRestartBtn.textContent]);
check('control: on the page, a quote with the bill in it leaves "Your games are paused, with a bill owing" and "Pay the bill below"',
  rOwing.leftCardTitle.textContent === eOn.title && rOwing.leftCardText.textContent === eOn.text, [rOwing.leftCardTitle.textContent, rOwing.leftCardText.textContent]);
var eCx = E({ state: 'cancelled', games: false, kept_until: ago(-80) }, { restart: true, venues: [] });
check('control: a cancelled account still says it was cancelled, with its kept-until date', /was cancelled/.test(eCx.text) && /kept until/.test(eCx.keep), eCx);
check('no banned or blocked words, no "cancelled" or "ended", no em dash in the bill-owing words',
  [eOn.title, eOn.text, eOff.text].every(function (t) { return !BAD_WORDS.test(t) && !/cancel|ended/i.test(t) && !/[—–]/.test(t); }));
var std = vpbAccountStanding([{ status: 'suspended', suspended_reason: 'ended', nonpayment_since: ago(40), cancel_at_period_end: false, closed_at: ago(10) }]);
check('the Worker\'s state for it: paused_bill_owing, no kept-until date (its player details are held)', std.state === 'paused_bill_owing' && std.kept_until === null && std.games === false, std);
var stdMix = vpbAccountStanding([{ status: 'suspended', suspended_reason: 'archived', closed_at: ago(10) }, { status: 'suspended', suspended_reason: 'ended', nonpayment_since: ago(40), closed_at: ago(10) }]);
check('closed by us (archived) still wins over a bill owing', stdMix.state === 'closed', stdMix);

/* ================= F. HQ ================= */
section('F. HQ (hq.html): "Paused, bill owing" on the venue, never in Cancelled, never Left or Ended');
var HQ = readFile('venueplay/app/hq.html');
var S = { cancelling: {}, live: {} };
var F = (new Function('S', 'var LEFT_REASONS = ["ended", "cancelled", "archived", "archived_cancelling"]; var BILL_OWING_WORDS = ' + JSON.stringify((/var BILL_OWING_WORDS = "([^"]*)"/.exec(HQ) || [])[1]) + ';\n' +
  ['esc', 'isArchived', 'isFailedCardEnding', 'isBillOwing', 'hasLeft', 'isCancelling', 'stateBadgeFor', 'stateWordFor', 'subLine'].map(function (n) { return lift(HQ, n); }).join('\n') +
  '\nreturn { hasLeft: hasLeft, stateBadgeFor: stateBadgeFor, stateWordFor: stateWordFor, subLine: subLine };'))(S);
var hFC = { id: 'a', status: 'suspended', suspended_reason: 'ended', nonpayment_since: ago(40), cancel_at_period_end: false };
var hNP = { id: 'b', status: 'suspended', suspended_reason: 'nonpayment', nonpayment_since: ago(3) };
var hEN = { id: 'c', status: 'suspended', suspended_reason: 'ended', nonpayment_since: null };
var hOLD = { id: 'd', status: 'suspended', suspended_reason: 'ended' };   // a list read without the clock (database before 233)
check('a failed card has NOT left (so it is not under Cancelled, not "Left")', F.hasLeft(hFC) === false && F.hasLeft(hEN) === true && F.hasLeft(hOLD) === true);
check('badge and state word: "Paused, bill owing" for a failed card AND for one Stripe is still retrying',
  F.stateBadgeFor(hFC).indexOf('>Paused, bill owing<') > 0 && F.stateBadgeFor(hNP).indexOf('>Paused, bill owing<') > 0 &&
  F.stateWordFor(hFC) === 'Paused, bill owing' && F.stateWordFor(hNP) === 'Paused, bill owing', [F.stateBadgeFor(hFC), F.stateWordFor(hNP)]);
check('control: an owner\'s ending reads Ended / Left, as before', F.stateBadgeFor(hEN).indexOf('>Ended<') > 0 && F.stateWordFor(hEN) === 'Left');
var slFC = F.subLine({ known: true, state: 'canceled' }, hFC), slEN = F.subLine({ known: true, state: 'canceled' }, hEN);
var slUP = F.subLine({ known: true, state: 'unpaid' }, hNP), slPD = F.subLine({ known: true, state: 'past_due' }, hNP);
check('the billing line: a failed card\'s ended plan reads "Paused, bill owing", not "Cancelled", and not in red',
  /Paused, bill owing \(the card failed, so Stripe ended the plan\)/.test(slFC) && !/Cancelled/.test(slFC) && !/var\(--roll\)/.test(slFC), slFC);
check('control: an owner\'s ended plan still reads Cancelled', />Cancelled</.test(slEN), slEN);
check('Stripe\'s unpaid / past due read in plain words, no capitals shouting UNPAID or PAYMENT FAILED',
  /Paused, bill owing \(Stripe has stopped trying the card\)/.test(slUP) && /Card payment failed, Stripe is trying again/.test(slPD) && !/UNPAID|PAYMENT FAILED/.test(slUP + slPD), [slUP, slPD]);
var acctBody = lift(HQ, 'acctStatusOf');
check('the account badge for a failing card says "Bill owing" (it said "Payment failing")', /txt:"Bill owing"/.test(acctBody) && !/Payment failing/.test(acctBody));
check('the venue list asks for the failed-card clock (vp-session COLS_233), with its own retry for a database without it',
  /var COLS_233 = "nonpayment_since,cancel_at_period_end";/.test(SES) && /cols233 = false;/.test(SES));

/* ================= G. A database without migration 233's column ================= */
section('G. A database WITHOUT the failed-card column (nonpayment_since): everything reads and writes exactly as before');
/* The real database answers 400 (42703) to a read that names a column it does not have, and to a write that sets one; a
   select=* row simply has no such key. Every caller must then carry on as it did before migration 233: no venue reads as
   paused with a bill owing, nothing fails. (Review NICE, 4 Dec 2026: no suite pinned this.) */
var pre233 = globalThis.fetch;
var NO_COL = { code: '42703', message: 'column vp_venues.nonpayment_since does not exist' };
globalThis.fetch = function (url, opts) {
  var u = decodeURIComponent(String(url)), mth = (opts && opts.method) || 'GET';
  if (/\/rest\/v1\/vp_venues\?/.test(u)) {
    if (mth === 'GET' && /[?&]select=[^&]*nonpayment_since/.test(u)) return Promise.resolve(resp(400, NO_COL));
    if (mth === 'PATCH' && /nonpayment_since/.test(String(opts.body || ''))) return Promise.resolve(resp(400, NO_COL));
    if (mth === 'GET') return pre233(url, opts).then(function (r) { if (!r.ok) return r; return r.json().then(function (rows) {
      return resp(r.status, Array.isArray(rows) ? rows.map(function (x) { var o = Object.assign({}, x); delete o.nonpayment_since; return o; }) : rows); }); });
  }
  return pre233(url, opts);
};
endWorld([{ id: V(31), name: 'Old Database Pub' }]);
var g1 = settle(vpaEndAfterLastNight(ENV, 'cus_1', { id: 'sub_1', cancellation_details: { reason: 'payment_failed' } }));
var g1a = tbl('vp_admin_audit').filter(function (r) { return r.action === 'venue_subscription_ended'; });
check('Stripe gives up on the card: the stamp is refused, the handler still finishes, and the venue is switched off as an ending, exactly as before',
  !g1.threw && venue(V(31)).status === 'suspended' && venue(V(31)).suspended_reason === 'ended' && !venue(V(31)).nonpayment_since &&
  g1a.length === 1 && g1a[0].detail.switched_off_now === 1 && g1a[0].detail.ended_after_failed_card === 0, [g1, venue(V(31)), g1a]);
DB = {};
tbl('vp_venues').push(
  { id: V(32), name: 'Old Database Arms', slug: 'old-database-arms', status: 'suspended', suspended_reason: 'ended', nonpayment_since: ago(50), cancel_at_period_end: false, closed_at: ago(20), created_at: ago(300) },
  { id: V(33), name: 'Old Database Paused Arms', slug: 'old-database-paused-arms', status: 'suspended', suspended_reason: 'nonpayment', created_at: ago(300) });
['vp_sessions', 'vp_players', 'vp_games', 'vp_game_reports', 'vp_admin_audit'].forEach(function (t) { tbl(t); });
var gq = settle(vpaHandleQuietVenues(RQ({ days: 7 }), ENV, J)), gqv = (gq.ok && gq.ok.body && gq.ok.body.venues) || [];
function gq1(id) { return gqv.filter(function (v) { return v.id === id; })[0]; }
check('HQ > Quiet answers 200 and drops the ended venue as left, as before (the clock cannot be read), and keeps the card-retry pause',
  gq.ok && gq.ok.status === 200 && !gq1(V(32)) && !!gq1(V(33)), [gq, gqv.map(function (v) { return v.name; })]);
var gw = settle(vpaWithNonpaymentClock(ENV, [{ id: V(32), status: 'suspended', suspended_reason: 'ended', closed_at: ago(20) }]));
check('the clock read fails quietly: the rows come back unchanged and the account reads cancelled with its 90-day date, as before',
  gw.ok && gw.ok.length === 1 && !('nonpayment_since' in gw.ok[0]) && !vpaFailedCardEnding(gw.ok[0]) &&
  vpbAccountStanding(gw.ok).state === 'cancelled' && !!vpbAccountStanding(gw.ok).kept_until, [gw, gw.ok && vpbAccountStanding(gw.ok)]);
var OLDROW = { status: 'suspended', suspended_reason: 'ended' };   // vp-session's select * on a database without the column
var gH = D.holdWords(OLDROW, 'owner'), gB = D.banner({ venue: OLDROW, role: 'owner' });
check('the console card and the bar for a row with no such column: the ended words, as before',
  gH.reason === 'ended' && /It was cancelled/.test(gH.text) && /It was cancelled/.test(gB || ''), [gH, gB]);
globalThis.fetch = pre233;

print('');
if (fails) throw new Error('paused, bill owing: ' + fails + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
