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
     E. Your account (billing.html leftWords), with the come-back switch on and off
     F. HQ's venue badges, the Cancelled filter, the billing line and the account badge (hq.html), lifted by name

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
var hwO = D.holdWords(FC, 'owner'), hwH = D.holdWords(FC, 'host');
check('owner: "This venue is paused, with a bill owing", the account page shows what is owing and the way back, a link to it',
  hwO.reason === 'bill_owing' && hwO.title === 'This venue is paused, with a bill owing' &&
  hwO.text === 'Nothing has been lost. Your account page shows what is owing and how to come back, and everything is just as you left it.' &&
  hwO.link && hwO.link.href === '/app/billing.html' && hwO.link.label === 'Open your account', hwO);
check('a host or manager: the same title, ask the venue owner to settle it, no link',
  hwH.title === 'This venue is paused, with a bill owing' && hwH.text === 'Nothing has been lost. Ask the venue owner to settle it from their account page, and everything comes straight back on.' && hwH.link === null, hwH);
var hwE = D.holdWords(ENDED, 'owner');
check('control: an owner\'s ending still says it was cancelled (unchanged)', hwE.reason === 'ended' && /It was cancelled/.test(hwE.text), hwE);
var bO = D.banner({ venue: FC, role: 'owner' }), bH = D.banner({ venue: FC, role: 'host' }), bE = D.banner({ venue: ENDED, role: 'owner' });
check('the sign-in bar for the owner says paused, with a bill owing, never cancelled', /^This venue is paused, with a bill owing\. Nothing has been lost\. <a href="\/app\/billing\.html"/.test(bO || '') && !/cancel/i.test(bO), bO);
check('the sign-in bar for a host: ask the venue owner to settle it', bH === 'This venue is paused, with a bill owing. Nothing has been lost. Ask the venue owner to settle it from their account page and everything comes straight back on.', bH);
check('control: the bar for an owner\'s ending still says it was cancelled', /It was cancelled/.test(bE || ''), bE);
check('none of these words says banned, blocked, barred, debt or do not contact, and no em dash',
  [hwO.title, hwO.text, hwH.text, bO, bH].every(function (t) { return !BAD_WORDS.test(t) && !/[—–]/.test(t); }));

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

print('');
if (fails) throw new Error('paused, bill owing: ' + fails + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
