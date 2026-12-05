/* HQ SAYS "CANCELLED, ENDS <DATE>" (INBOX 1009, 2 Dec 2026).

   Northcott cancelled on 26 Nov 09:32 in its free month. Stripe: status trialing, cancel_at_period_end true, cancel_at Sat 26 Dec
   09:18 Brisbane. Our vp_venues row keeps status 'active' until that day by design (the account works until its end), so HQ's raw
   status read "active" and the Venues list said only "Cancelled", with no date; the account venue table said "Active".
   This suite RUNS the shipped code lifted by name: the Worker's vpaHandleVenueDetail (billing_only) on fixtures with a fake Stripe,
   and the HQ's stateBadgeFor, endsLoadFor and grpVenueTable on a fake page.
     - billing_only answers ends (date and weekday) ONLY for a venue with cancel_at_period_end; a staying venue's renewal date is
       never an end; a Stripe failure is null, never a guess; still the same two Stripe reads, no write.
     - the badge says "Cancelled" until the date is known, then "Cancelled, ends 26 December 2026"; the title keeps the paid
       period sentence and adds the last day.
     - endsLoadFor asks only for cancelling, not archived venues with an account, once each, at most 30, Owner and Accounts only,
       then repaints once.
     - a cancelled venue inside an account never reads Active in the account table.

   Run from the repo root:  jsc tools/test-hq-cancelled-ends-2dec.js */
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
function URL(u) { var m = /\?(.*)$/.exec(u) || [0, '']; var q = {}; m[1].split('&').forEach(function (kv) { var a = kv.split('='); if (a[0]) q[a[0]] = decodeURIComponent(a[1] || ''); }); this.searchParams = { get: function (k) { return q.hasOwnProperty(k) ? q[k] : null; } }; }
var NOW = Date.parse('2026-12-02T00:00:00Z');
var realNow = Date.now; Date.now = function () { return NOW; };
var NORTHCOTT_END = 1798240680;            // Stripe cancel_at: Sat 26 Dec 2026 09:18 Brisbane
var RENEWS = 1799000000;                   // a staying venue's current_period_end (a renewal, not an end)

/* ---- 1. the Worker: billing_only ---- */
var DB, STRIPE, stripeCalls = [], stripeFails = false, writes = [];
function seed(cancelling, sub) {
  DB = { vp_venues: [{ id: 'v1', name: 'Northcott', slug: 'northcott', status: 'active', suspended_reason: null, cancel_at_period_end: cancelling,
                       created_at: '2026-11-25T23:18:00Z', max_players: 50, founding_id: 'f1', timezone: 'Australia/Sydney', postcode: '2150' }],
         venueplay_founding: [{ id: 'f1', stripe_subscription_id: 'sub_1', contact_email: 'a@b.c', contact_name: 'A' }],
         vp_admin_audit: [], vp_sessions: [], vp_games: [], vp_players: [] };
  STRIPE = { 'subscriptions/sub_1': sub, 'invoices': { data: [] } };
  stripeCalls = []; stripeFails = false;
}
function parseEq(q, col) { var m = new RegExp('(?:^|&)' + col + '=eq\\.([^&]*)').exec(q); return m ? decodeURIComponent(m[1]) : null; }
function fakeSelect(env, table, q) {
  var rows = DB[table] || [];
  var id = parseEq(q, 'id'); if (id) rows = rows.filter(function (r) { return r.id === id; });
  var fid = parseEq(q, 'founding_id'); if (fid) rows = rows.filter(function (r) { return r.founding_id === fid; });
  return Promise.resolve(rows.map(function (r) { return JSON.parse(JSON.stringify(r)); }));
}
function fakeStripe(env, path) {
  stripeCalls.push(path);
  if (stripeFails) return Promise.reject(new Error('stripe down'));
  var key = path.indexOf('invoices') === 0 ? 'invoices' : path;
  return Promise.resolve(STRIPE[key] || { error: { message: 'no' } });
}
var json = function (b, st) { return { status: st || 200, body: b }; };
var DETAIL = new Function('vpaRequireAdmin', 'vpaSelect', 'vpbStripeGet', 'vpaTimezoneFromPostcode', 'vpaSelectAll', 'vpaPatch', 'vpaInsert', 'VPA_NOT_DEMO', 'VPA_NOT_PLAYED', 'VPA_OVERAGE_CENTS',
  lift(WSRC, 'vpaFmtDate') + '\n' + lift(WSRC, 'vpaLocalWeekday') + '\n' +
  lift(WSRC, 'vpaLocalDate') + '\n' + lift(WSRC, 'vpaLocalDateWords') + '\n' + lift(WSRC, 'vpaLastNightTs') + '\n' +
  lift(WSRC, 'vpaTenureWords') + '\n' + lift(WSRC, 'vpaTenureMonths') + '\n' + lift(WSRC, 'vpaTenureExact') + '\n' + lift(WSRC, 'vpaCardBilling') + '\n' +
  'async ' + lift(WSRC, 'vpaVenueStats') + '\nasync ' + lift(WSRC, 'vpaHandleVenueDetail') + '\nreturn vpaHandleVenueDetail;');
function noWrite(name) { return function () { writes.push(name); return Promise.resolve(null); }; }
var handle = DETAIL(function () { return Promise.resolve({ id: 'a1' }); }, fakeSelect, fakeStripe, function () { return 'Australia/Sydney'; },
  function () { return Promise.resolve([]); }, noWrite('vpaPatch'), noWrite('vpaInsert'), '&is_demo=not.is.true', new Set(['raffle', 'members_draw']), 200);
function call(qs) {
  var out = null, err = null;
  handle({ url: 'https://api.test/admin/venue-detail?venue_id=v1' + (qs || '') }, {}, json).then(function (r) { out = r; }, function (e) { err = e; });
  for (var i = 0; i < 400 && !out && !err; i++) drainMicrotasks();
  if (err) throw err;
  return out && out.body;
}
print('1. the Worker: billing_only says the last day, only for a venue that has cancelled');
seed(true, { id: 'sub_1', status: 'trialing', cancel_at_period_end: true, cancel_at: NORTHCOTT_END, trial_end: NORTHCOTT_END, items: { data: [{ current_period_end: NORTHCOTT_END, price: { unit_amount: 300, id: 'p' } }] } });
var n = call('&billing_only=1');
check('Northcott (trialing, cancel_at_period_end, cancel_at 26 Dec): ends is 26 December 2026, a Saturday, at Stripe\'s cancel_at',
  n && n.ends && n.ends.date === '26 December 2026' && n.ends.day === 'Saturday' && n.ends.at === NORTHCOTT_END, n && n.ends);
check('...billing is unchanged beside it (a free trial, cancel set in Stripe)', n && n.billing && n.billing.state === 'trial' && n.billing.cancel_set === true, n && n.billing);
check('...still exactly the two Stripe reads (the subscription and its invoices): no new call', stripeCalls.length === 2 && stripeCalls[0] === 'subscriptions/sub_1' && /^invoices\?subscription=sub_1/.test(stripeCalls[1]), stripeCalls);
seed(false, { id: 'sub_1', status: 'active', cancel_at_period_end: false, cancel_at: null, current_period_end: RENEWS, items: { data: [{ current_period_end: RENEWS, price: { unit_amount: 300, id: 'p' } }] } });
var s = call('&billing_only=1');
check('a STAYING venue: ends is null (its period end is the day Stripe renews, never an end)', s && s.ends === null, s && s.ends);
seed(true, { id: 'sub_1', status: 'trialing', cancel_at_period_end: true, cancel_at: NORTHCOTT_END, items: { data: [{}] } }); stripeFails = true;
var f = call('&billing_only=1');
check('Stripe down: ends is null, never a guessed date', f && f.ends === null, f && f.ends);
seed(true, { error: { message: 'No such subscription' } });
var e = call('&billing_only=1');
check('a subscription Stripe cannot find: ends is null', e && e.ends === null, e && e.ends);
check('the route wrote nothing in any of these', writes.length === 0, writes);
var full = (function () { seed(true, { id: 'sub_1', status: 'trialing', cancel_at_period_end: true, cancel_at: NORTHCOTT_END, items: { data: [{ price: { unit_amount: 300, id: 'p' } }] } }); return call(''); })();
check('the full card still says the same last day (last_day), so the card and the badge agree', full && full.last_day && full.last_day.date === '26 December 2026', full && full.last_day);
/* Sun 6 v3 (5 Dec 2026): the time-zone work (INBOX 1077) names every last day from the venue's last NIGHT on its own clock.
   An end at 00:00 Brisbane (Sat 12 Dec, 1am Sydney) is switched off at 3am that morning, so the last night is Friday 11 December:
   the last-day email and the card say so, and the badge must not say 12 December. */
var MIDNIGHT_END = 1796997600;             // 2026-12-11T14:00:00Z = Sat 12 Dec 00:00 Brisbane
seed(true, { id: 'sub_1', status: 'active', cancel_at_period_end: true, cancel_at: MIDNIGHT_END, items: { data: [{ current_period_end: MIDNIGHT_END, price: { unit_amount: 300, id: 'p' } }] } });
var mid = call('&billing_only=1');
check('an end at 00:00 Brisbane: ends names the last NIGHT, Friday 11 December 2026 (the venue\'s clock), not the 12th',
  mid && mid.ends && mid.ends.date === '11 December 2026' && mid.ends.day === 'Friday' && mid.ends.at === MIDNIGHT_END, mid && mid.ends);
var midFull = call('');
check('...and the badge date and day equal the full card\'s last_day (one rule for HQ, the card and the last-day email)',
  mid && mid.ends && midFull && midFull.last_day && mid.ends.date === midFull.last_day.date && mid.ends.day === midFull.last_day.day,
  [mid && mid.ends, midFull && midFull.last_day]);

/* ---- 2. HQ: the badge, the asker, the account table ---- */
print('');
print('2. HQ: "Cancelled, ends 26 December 2026" once the read-only route has said it');
var S = { cancelling: { v1: true, v2: false, v3: true, v4: true }, live: {}, adminRole: 'owner' };
var ASK = [], REPAINT = 0, ANSWERS = {};
function esc(x) { return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
function workerGet(path) { ASK.push(path); var id = (/venue_id=([^&]+)/.exec(path) || [])[1]; return ANSWERS[id] === 'throw' ? Promise.reject(new Error('down')) : Promise.resolve(ANSWERS[id] || { error: 'x' }); }
var HQF = new Function('S', 'esc', 'workerGet', 'renderVenues',
  'var LEFT_REASONS = ["ended", "cancelled", "archived", "archived_cancelling"];\n' +
  ['isArchived', 'hasLeft', 'isCancelling', 'canBilling', 'stateBadgeFor', 'stateWordFor', 'endsLoadFor', 'grpVenueTable'].map(function (x) { return lift(HQ, x); }).join('\n') +
  '\nreturn { badge: stateBadgeFor, endsLoadFor: endsLoadFor, grp: grpVenueTable };');
var G = HQF(S, esc, workerGet, function () { REPAINT++; });
function settle() { for (var i = 0; i < 200; i++) drainMicrotasks(); }
function text(h) { return String(h).replace(/<[^>]+>/g, ''); }
var V = [{ id: 'v1', name: 'Northcott', status: 'active', founding_id: 'f1' },
         { id: 'v2', name: 'Staying Arms', status: 'active', founding_id: 'f2' },
         { id: 'v3', name: 'Archived Leaver', status: 'suspended', suspended_reason: 'archived_cancelling', founding_id: 'f3' },
         { id: 'v4', name: 'No Account Leaver', status: 'active', founding_id: null }];
check('before the date is known: the badge says "Cancelled" alone, never a guessed date', text(G.badge(V[0])) === 'Cancelled', G.badge(V[0]));
check('...and its title keeps the paid period sentence', /title="They have cancelled\. They keep playing until the end of their paid period or free trial, then it stops\."/.test(G.badge(V[0])), G.badge(V[0]));
ANSWERS.v1 = { ok: true, venue: { id: 'v1' }, billing: { state: 'trial' }, ends: { at: NORTHCOTT_END, date: '26 December 2026', day: 'Saturday' } };
G.endsLoadFor(V); settle();
check('it asked the read-only billing_only route for the cancelling venue with an account only (not the staying, archived or account-less one)',
  ASK.length === 1 && ASK[0] === '/admin/venue-detail?billing_only=1&venue_id=v1', ASK);
check('...then repainted the list once', REPAINT === 1, REPAINT);
check('the badge now says "Cancelled, ends 26 December 2026"', text(G.badge(V[0])) === 'Cancelled, ends 26 December 2026', G.badge(V[0]));
check('...and its title adds "Last day: Saturday 26 December 2026." after the paid period sentence',
  /until the end of their paid period or free trial, then it stops\. Last day: Saturday 26 December 2026\."/.test(G.badge(V[0])), G.badge(V[0]));
check('a staying venue still reads Active', text(G.badge(V[1])) === 'Active', G.badge(V[1]));
G.endsLoadFor(V); settle();
check('a second paint asks nothing again and does not repaint (no loop)', ASK.length === 1 && REPAINT === 1, [ASK, REPAINT]);
var many = []; for (var i = 0; i < 45; i++) { many.push({ id: 'm' + i, status: 'active', founding_id: 'fm' + i }); S.cancelling['m' + i] = true; }
ASK = []; G.endsLoadFor(many); settle();
check('at most 30 asks a page load', ASK.length === 30, ASK.length);
S.cancelling.e1 = true; S.cancelling.e2 = true; ANSWERS.e1 = { error: 'Forbidden' }; ANSWERS.e2 = 'throw';
ASK = []; G.endsLoadFor([{ id: 'e1', status: 'active', founding_id: 'x' }, { id: 'e2', status: 'active', founding_id: 'y' }]); settle();
check('a refused or failed read leaves the badge as "Cancelled", no date', text(G.badge({ id: 'e1', status: 'active' })) === 'Cancelled' && text(G.badge({ id: 'e2', status: 'active' })) === 'Cancelled', [G.badge({ id: 'e1' }), G.badge({ id: 'e2' })]);
S.adminRole = 'staff'; S.cancelling.z1 = true; ASK = [];
G.endsLoadFor([{ id: 'z1', status: 'active', founding_id: 'z' }]); settle();
check('a login that cannot see billing asks nothing (the route would refuse it)', ASK.length === 0, ASK);
S.adminRole = 'owner';
ANSWERS.q1 = { ok: true, billing: {}, ends: { at: 1, date: '<b>x</b>', day: '' } }; S.cancelling.q1 = true;
G.endsLoadFor([{ id: 'q1', status: 'active', founding_id: 'q' }]); settle();
check('the date is escaped on the page', G.badge({ id: 'q1', status: 'active' }).indexOf('<b>') < 0, G.badge({ id: 'q1' }));

print('');
print('3. the account table and the page wiring');
var tbl = G.grp([V[0], V[1]], {}, true, 'Players');
var rows = tbl.split('<tr').slice(2);
check('a cancelled venue in an account reads "Cancelled, ends 26 December 2026", not Active', rows[0] && /Cancelled, ends 26 December 2026/.test(rows[0]) && !/>Active</.test(rows[0]), rows[0]);
check('a staying venue in the same account still reads Active', rows[1] && />Active</.test(rows[1]) && !/Cancelled/.test(rows[1]), rows[1]);
var rv = lift(HQ, 'renderVenues');
check('the Venues list asks endsLoadFor for the rows it draws, before drawing them', /endsLoadFor\(list\);[^\n]*\n    list\.forEach\(function\(v\)\{/.test(rv));
check('the venue list still paints its status through stateBadgeFor', /var statusCell = stateBadgeFor\(v\) \+ needsStateBadge\(v\);/.test(rv));
check('MONEY RULE: endsLoadFor holds no write and no Stripe call (only the read-only billing_only route)',
  (function () { var b = lift(HQ, 'endsLoadFor'); return b.indexOf('workerPost') < 0 && !/stripe\.com|vpbStripe/i.test(b) && /billing_only=1/.test(b); })());
check('the Worker\'s billing_only answer still returns before anything else runs', /billing_only'\) === '1'\) return json\(\{ ok: true, venue: \{ id: v\.id \}, billing: billing, ends: ends \}\);/.test(lift(WSRC, 'vpaHandleVenueDetail')));
check('no em or en dash in what this changed', ['endsLoadFor', 'stateBadgeFor', 'grpVenueTable'].every(function (x) { return !/[—–]/.test(lift(HQ, x)); }) && !/[—–]/.test(lift(WSRC, 'vpaHandleVenueDetail')));
check('"venueplay" stays lowercase in the new words', !/VenuePlay/.test(lift(HQ, 'endsLoadFor') + lift(HQ, 'stateBadgeFor')));

Date.now = realNow;
print((fails ? 'FAILED ' + fails + ' of ' : 'ALL ') + ran + ' checks' + (fails ? '' : ' passed'));
if (fails) throw new Error('hq cancelled ends: ' + fails + ' of ' + ran + ' failed');
