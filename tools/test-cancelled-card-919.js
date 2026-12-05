/* THE HQ CANCELLED-VENUE CARD TELLS THE TRUTH (INBOX 919, 27 Nov 2026; Dean's call to Northcott).

   Northcott signed up on the FREE TRIAL, cancelled 14 minutes later, ran two solo test sessions (games started, nobody joined). The card said
   "Still inside their paid period", "Spent (about) $150.00", "With us few weeks", "Nights run 2". All four were wrong.
   This suite RUNS the shipped code lifted by name: the Worker's vpaHandleVenueDetail (on fixtures, with the real vpaVenueStats, vpaCardBilling and
   vpaTenureExact) and the HQ's detailHtml / cxBadgeHtml. Northcott-like (trialing, nothing paid, created 14 minutes ago, 2 test sessions, 0 players):
   free trial never paid, $0 paid so far from Stripe, with us 14 minutes, tests only. A paid venue with 3 real nights keeps its paid period and real
   figures. A Stripe failure reads "Spend: not checked", never a number.

   Run from the repo root:  jsc tools/test-cancelled-card-919.js */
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
var NOW = Date.parse('2026-11-27T02:00:00Z');
var realNow = Date.now; Date.now = function () { return NOW; };

/* ---- fixtures: a database of rows, and a fake Stripe ---- */
var DB, STRIPE;
function seed(kind) {
  var T0 = kind === 'northcott' ? '2026-11-27T01:46:00Z' : '2026-05-01T00:00:00Z';
  DB = { vp_venues: [{ id: 'v1', name: kind, slug: kind, status: 'active', suspended_reason: null, cancel_at_period_end: true, created_at: T0, max_players: 50, founding_id: 'f1', timezone: 'Australia/Brisbane', postcode: '4000' }],
         venueplay_founding: [{ id: 'f1', stripe_subscription_id: 'sub_1', contact_email: 'a@b.c', contact_name: 'A' }],
         vp_admin_audit: [], vp_sessions: [], vp_games: [], vp_players: [] };
  if (kind === 'northcott') {
    DB.vp_sessions = [{ id: 's1', started_at: '2026-11-26T23:29:00Z', opened_at: null, overage_approved_count: 0 }, { id: 's2', started_at: '2026-11-26T23:33:00Z', opened_at: null, overage_approved_count: 0 }];
    DB.vp_games = [{ session_id: 's1', format: 'musical_bingo' }, { session_id: 's2', format: 'musical_bingo' }];
    DB.vp_players = [];
    STRIPE = { 'subscriptions/sub_1': { id: 'sub_1', status: 'trialing', cancel_at: 1798000000, items: { data: [{ price: { unit_amount: 300, id: 'price_x' } }] } },
               'invoices': { data: [{ status: 'paid', amount_paid: 0, currency: 'aud' }, { status: 'paid', amount_paid: 0, currency: 'aud' }, { status: 'paid', amount_paid: 0, currency: 'aud' }] } };
  } else {
    DB.vp_sessions = [1, 2, 3].map(function (i) { return { id: 'p' + i, started_at: '2026-10-0' + i + 'T09:00:00Z', opened_at: null, overage_approved_count: 0 }; });
    DB.vp_games = [{ session_id: 'p1', format: 'trivia' }, { session_id: 'p2', format: 'trivia' }, { session_id: 'p3', format: 'musical_bingo' }];
    DB.vp_players = [];
    ['p1', 'p2', 'p3'].forEach(function (sid, i) { for (var n = 0; n < 4 + i; n++) DB.vp_players.push({ session_id: sid, device_id: 'd' + n, is_test: false, kicked: false }); });
    DB.vp_players.push({ session_id: 'p3', device_id: 'kk', is_test: false, kicked: true });
    STRIPE = { 'subscriptions/sub_1': { id: 'sub_1', status: 'active', cancel_at: 1798000000, items: { data: [{ price: { unit_amount: 300, id: 'price_x' } }] } },
               'invoices': { data: [{ status: 'paid', amount_paid: 15000, currency: 'aud' }, { status: 'paid', amount_paid: 15000, currency: 'aud' }, { status: 'open', amount_paid: 0, currency: 'aud' }] } };
  }
}
function parseEq(q, col) { var m = new RegExp('(?:^|&)' + col + '=eq\\.([^&]*)').exec(q); return m ? decodeURIComponent(m[1]) : null; }
function fakeSelect(env, table, q) {
  var rows = DB[table] || [];
  var id = parseEq(q, 'id'); if (id) rows = rows.filter(function (r) { return r.id === id; });
  var fid = parseEq(q, 'founding_id'); if (fid) rows = rows.filter(function (r) { return r.founding_id === fid; });
  var m = /session_id=in\.\(([^)]*)\)/.exec(q);
  if (m) { var ids = m[1].split(',').map(decodeURIComponent); rows = rows.filter(function (r) { return ids.indexOf(r.session_id) >= 0; }); }
  if (table === 'vp_players' && /is_test=not\.is\.true/.test(q)) rows = rows.filter(function (r) { return r.is_test !== true; });
  return Promise.resolve(rows.map(function (r) { return JSON.parse(JSON.stringify(r)); }));
}
var stripeCalls = [], stripeFails = false;
function fakeStripe(env, path) {
  stripeCalls.push(path);
  if (stripeFails) return Promise.reject(new Error('stripe down'));
  var key = path.indexOf('invoices') === 0 ? 'invoices' : path;
  return Promise.resolve(STRIPE[key] || { error: { message: 'no' } });
}
var json = function (b, st) { return { status: st || 200, body: b }; };
var DETAIL = new Function('vpaRequireAdmin', 'vpaSelect', 'vpbStripeGet', 'vpaTimezoneFromPostcode', 'vpaFmtDate', 'vpaLocalWeekday', 'vpaSelectAll', 'vpaLocalDateWords', 'vpaLastNightTs', 'VPA_NOT_DEMO', 'VPA_NOT_PLAYED', 'VPA_OVERAGE_CENTS',
  lift(WSRC, 'vpaTenureWords') + '\n' + lift(WSRC, 'vpaTenureMonths') + '\n' + lift(WSRC, 'vpaTenureExact') + '\n' + lift(WSRC, 'vpaCardBilling') + '\n' +
  'async ' + lift(WSRC, 'vpaVenueStats') + '\nasync ' + lift(WSRC, 'vpaHandleVenueDetail') + '\nreturn vpaHandleVenueDetail;');
var handle = DETAIL(function () { return Promise.resolve({ id: 'a1' }); }, fakeSelect, fakeStripe, function () { return 'Australia/Brisbane'; }, function () { return '26 Dec 2026'; }, function () { return 'Saturday'; },
  function () { return Promise.resolve([]); }, function () { return '26 Dec 2026'; } /* vpaLocalDateWords, the same stub date (INBOX 1077) */,
  new Function(lift(WSRC, 'vpaLastNightTs') + '\nreturn vpaLastNightTs;')() /* the real last-night helper (review of INBOX 1077) */, '&is_demo=not.is.true', new Set(['raffle', 'members_draw']), 200);
function call(qs) {
  var out = null, err = null;
  handle({ url: 'https://api.test/admin/venue-detail?venue_id=v1' + (qs || '') }, {}, json).then(function (r) { out = r; }, function (e) { err = e; });
  for (var i = 0; i < 400 && !out && !err; i++) drainMicrotasks();
  if (err) throw err;
  return out && out.body;
}

/* ---- the HQ functions, lifted ---- */
var S = { detail: {}, bill: {}, cancelling: {} };
function esc(x) { return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
var HQF = new Function('S', 'esc', 'cxWhen', 'discountHtml', 'isArchived',
  ((/\n  var BILL_STOP_WORDS=[^\n]*\n/.exec(HQ) || [''])[0]) + lift(HQ, 'billStateFromStripe') + '\n' + lift(HQ, 'billStopWords') + '\n' +
  lift(HQ, 'fmtMoney') + '\n' + lift(HQ, 'detailHtml') + '\n' + lift(HQ, 'cxBadgeWords') + '\n' + lift(HQ, 'cxBadgeHtml') + '\nreturn { detailHtml: detailHtml, badge: cxBadgeHtml, words: cxBadgeWords };');
var F = HQF(S, esc, function (x) { return String(x); }, function () { return ''; }, function () { return false; });
function cardText(d) { S.detail.v1 = d; return F.detailHtml('v1').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); }
function badgeText(bill, gone) { S.bill = bill ? { v1: bill } : {}; S.detail = {}; return F.badge({ venue_id: 'v1', gone: !!gone, v: {} }).replace(/<[^>]+>/g, ''); }

/* 1. NORTHCOTT: trialing, nothing paid, 14 minutes old, two solo test sessions, nobody joined */
seed('northcott');
var n = call();
var nt = cardText(n);
check('Northcott: the Worker says free trial, nothing paid, from Stripe (0 cents)', n.billing && n.billing.state === 'trial' && n.billing.paid_cents === 0, n.billing);
check('Northcott: the old estimate field is gone from the answer', !('about_spend_cents' in n), Object.keys(n));
check('Northcott: with us is exactly 14 minutes', n.with_us.exact === '14 minutes', n.with_us);
check('Northcott: the card reads "With us 14 minutes", never "few weeks"', /With us 14 minutes/.test(nt) && !/few weeks/.test(nt), nt);
check('Northcott: real nights 0 and no real games (2 sessions had games, nobody joined)', n.stats.nights === 2 && n.stats.realNights === 0 && Object.keys(n.stats.realGames).length === 0, n.stats);
check('Northcott: the card reads "Nights run tests only" and no game line says 2', /Nights run tests only/.test(nt) && !/musical bingo 2/.test(nt) && !/Nights run 2/.test(nt), nt);
check('Northcott: the card says Paid so far (Stripe, before refunds) AUD 0.00 and never $150', /Paid so far \(Stripe, before refunds\) AUD 0\.00/.test(nt) && !/150/.test(nt) && !/about/i.test(nt), nt);
check('Northcott: the badge says free trial, never paid, not "paid period"', badgeText(n.billing) === 'On the free trial, never paid', badgeText(n.billing));
check('Northcott: the invoices read is the one extra Stripe call, by subscription', stripeCalls.some(function (c) { return /^invoices\?subscription=sub_1/.test(c); }), stripeCalls);

/* 2. A Stripe failure on the invoices read: not checked, never a number */
seed('northcott'); stripeCalls = []; var realGet = STRIPE['invoices']; delete STRIPE['invoices'];
var nf = call(); var nft = cardText(nf);
check('invoices unreadable: paid_cents is null and the card says "Spend not checked"', nf.billing.paid_cents === null && /Spend not checked/.test(nft) && !/\$/.test(nft.replace(/Paid so far/, '')), nft);
check('invoices unreadable but Stripe says trialing: badge says "On the free trial" (no claim about never paid)', badgeText(nf.billing) === 'On the free trial', nf.billing);
seed('northcott'); stripeFails = true; var ns = call(); stripeFails = false;
check('Stripe down entirely: no spend number, neutral badge, the rest of the card still answers', ns.billing.state === 'unknown' && ns.billing.paid_cents === null && /Spend not checked/.test(cardText(ns)) && badgeText(ns.billing) === 'Cancelled, account still open', ns.billing);

/* 3. A PAID venue with 3 real nights: paid period, real figures */
seed('paid');
var p = call(); var pt = cardText(p);
check('paid venue: Worker says paid, 300 dollars from Stripe', p.billing.state === 'paid' && p.billing.paid_cents === 30000, p.billing);
check('paid venue: badge keeps "Still inside their paid period"', badgeText(p.billing) === 'Still inside their paid period', badgeText(p.billing));
check('paid venue: nights run 3 (real), trivia 2 and musical bingo 1', p.stats.realNights === 3 && /Nights run 3/.test(pt) && /trivia 2/.test(pt) && /musical bingo 1/.test(pt), pt);
check('paid venue: the kicked player is not counted as real but the existing player count is unchanged', p.stats.totalPlayers === 16 && p.stats.nights === 3, p.stats);
check('paid venue: Paid so far (Stripe, before refunds) AUD 300.00 on the card', /Paid so far \(Stripe, before refunds\) AUD 300\.00/.test(pt), pt);
check('paid venue: with us uses the months wording after 60 days', p.with_us.exact === null && /With us 6 months/.test(pt) || /With us \d+ months/.test(pt), p.with_us);

/* 4. real-player rule: a session whose only players are kicked is tests only */
seed('paid'); DB.vp_players = DB.vp_players.filter(function (x) { return x.session_id !== 'p1' && x.session_id !== 'p2'; }); DB.vp_players.forEach(function (x) { if (x.session_id === 'p3') x.kicked = true; });
var k = call();
check('only kicked players: realNights 0 and the card says tests only', k.stats.realNights === 0 && /Nights run tests only/.test(cardText(k)), k.stats);
seed('paid'); DB.vp_players = DB.vp_players.filter(function (x) { return x.session_id !== 'p1' && x.session_id !== 'p2'; });
var one = call();
check('one real night out of three sessions: Nights run 1', one.stats.realNights === 1 && /Nights run 1/.test(cardText(one)), one.stats);

/* 5. the exact-time words */
var TX = new Function(lift(WSRC, 'vpaTenureExact') + '\nreturn vpaTenureExact;')();
function ago(ms) { return TX(new Date(NOW - ms).toISOString(), NOW); }
check('30 seconds reads 1 minute, 1 minute reads 1 minute, 59 minutes reads 59 minutes', ago(30000) === '1 minute' && ago(60000) === '1 minute' && ago(59 * 60000) === '59 minutes', [ago(30000), ago(59 * 60000)]);
check('1 hour reads 1 hour, 23 hours reads 23 hours', ago(3600000) === '1 hour' && ago(23 * 3600000) === '23 hours', [ago(3600000), ago(23 * 3600000)]);
check('1 day reads 1 day, 59 days reads 59 days, 60 days is left to the months wording (null)', ago(86400000) === '1 day' && ago(59 * 86400000) === '59 days' && ago(60 * 86400000) === null, [ago(86400000), ago(59 * 86400000)]);
check('no created_at gives null (the card then shows no With us row)', TX('', NOW) === null);

/* 5b. REVIEW FIXES (27 Nov) */
function fx() { return { state: 'x' }; }
/* (1) active or past_due with nothing paid (a failed first charge, a 100% coupon) is never "paid period" */
seed('paid'); STRIPE['subscriptions/sub_1'].status = 'past_due'; STRIPE['invoices'] = { data: [{ status: 'open', amount_paid: 0, currency: 'aud' }] };
var pd = call();
check('past_due, nothing paid: state open, paid 0, badge "Payment overdue" (Stripe status first, review 949 M1; was "Account open, no payment recorded"), never "paid period"', pd.billing.state === 'open' && pd.billing.paid_cents === 0 && badgeText(pd.billing) === 'Payment overdue', pd.billing);
seed('paid'); delete STRIPE['invoices'];
var au = call();
check('active, invoices unreadable: badge "Account open, payment not checked", never "paid period"', au.billing.state === 'open' && au.billing.paid_cents === null && badgeText(au.billing) === 'Account open, payment not checked', au.billing);
check('hq badge: state paid without a positive paid_cents is not "paid period"', F.words({ state: 'paid', paid_cents: 0 }) !== 'Still inside their paid period' && F.words({ state: 'paid' }) !== 'Still inside their paid period');
/* (2) group account: more than one venue on the subscription */
function seedGroup() { seed('northcott'); STRIPE['subscriptions/sub_1'].status = 'active'; STRIPE['invoices'] = { data: [{ status: 'paid', amount_paid: 90000, currency: 'aud' }] }; DB.vp_venues.push({ id: 'v2', name: 'sibling', slug: 'sib', status: 'active', founding_id: 'f1', created_at: '2026-01-01T00:00:00Z' }); }
seedGroup(); var gp = call(); var gt = cardText(gp);
check('group account: billing state group, no paid_cents, 2 venues', gp.billing.state === 'group' && gp.billing.paid_cents === null && gp.billing.venues === 2, gp.billing);
check('group account: badge "Group account: billing is shared", never "paid period"', badgeText(gp.billing) === 'Group account: billing is shared', badgeText(gp.billing));
check('group account: card says "Spend group account, not this venue" and shows no total', /Spend group account, not this venue/.test(gt) && !/Paid so far \(Stripe/.test(gt) && !/900/.test(gt), gt);
seed('northcott'); DB.venueplay_founding = [];
var nf2 = call();
check('venue count unreadable (no account row): not checked, neutral badge, no spend', nf2.billing.state === 'unknown' && nf2.billing.paid_cents === null, nf2.billing);
/* (3) has_more */
seed('paid'); STRIPE['invoices'].has_more = true; var hm = call();
check('invoices has_more: spend not checked, no low total, no "paid period"', hm.billing.paid_cents === null && /Spend not checked/.test(cardText(hm)) && badgeText(hm.billing) !== 'Still inside their paid period', hm.billing);
/* (4) currency and refunds */
seed('paid'); STRIPE['invoices'].data.forEach(function (i) { i.currency = 'nzd'; }); var nz = call();
check('NZD invoices: the card says NZD 300.00, before refunds, never a bare $', nz.billing.currency === 'NZD' && /Paid so far \(Stripe, before refunds\) NZD 300\.00/.test(cardText(nz)) && !/\$/.test(cardText(nz)), cardText(nz));
seed('paid'); STRIPE['invoices'].data[1].currency = 'nzd'; var mx = call();
check('mixed currencies: spend not checked', mx.billing.paid_cents === null && /Spend not checked/.test(cardText(mx)), mx.billing);
/* (4b) review 949 M1 SHOULD (28 Nov): the route passes Stripe's pause_collection through as paused_collection, from the one subscription read */
seed('paid'); stripeCalls = []; STRIPE['subscriptions/sub_1'].pause_collection = { behavior: 'void', resumes_at: null };
var pc = call('&billing_only=1');
check('billing_only, collection paused in Stripe: paused_collection true, status still active, and still only the subscription + invoices reads', pc.billing.paused_collection === true && pc.billing.status === 'active' && stripeCalls.length === 2, [pc.billing, stripeCalls]);
seed('paid'); STRIPE['subscriptions/sub_1'].pause_collection = null; var pn0 = call('&billing_only=1');
seed('paid'); var pn1 = call('&billing_only=1');
check('billing_only, pause_collection null or absent: paused_collection false', pn0.billing.paused_collection === false && pn1.billing.paused_collection === false, [pn0.billing, pn1.billing]);
/* (4c) review 949 M1 SHOULD (28 Nov): the badge reads Stripe's status FIRST, through the Billing cell's own mapping (billStateFromStripe) */
function viaRoute(sub, invoices) { seed('paid'); STRIPE['subscriptions/sub_1'] = Object.assign({ id: 'sub_1', cancel_at: 1798000000, items: { data: [{ price: { unit_amount: 300, id: 'price_x' } }] } }, sub); if (invoices) STRIPE['invoices'] = invoices; return call('&billing_only=1').billing; }
var BADGES = [
  ['active and paid, cancelling at period end', { status: 'active', cancel_at_period_end: true }, null, 'Still inside their paid period'],
  ['past_due after paying', { status: 'past_due' }, null, 'Payment overdue'],
  ['unpaid after paying', { status: 'unpaid' }, null, 'Payment overdue'],
  ['canceled after paying', { status: 'canceled' }, null, 'Cancelled in Stripe'],
  ['paused after paying', { status: 'paused' }, null, 'Paused in Stripe'],
  ['active and paid, collection paused in Stripe', { status: 'active', pause_collection: { behavior: 'void', resumes_at: null } }, null, 'Collection paused in Stripe'],
  ['incomplete, nothing paid', { status: 'incomplete' }, { data: [{ status: 'open', amount_paid: 0, currency: 'aud' }] }, 'First payment not made'],
  ['trialing again after paying', { status: 'trialing' }, null, 'On the free trial']
];
BADGES.forEach(function (c) {
  var bl = viaRoute(c[1], c[2]);
  check('badge, ' + c[0] + ' (Worker state ' + bl.state + '): "' + c[3] + '"', badgeText(bl) === c[3], [bl, badgeText(bl)]);
});
check('badge: no venue whose Stripe status is past_due, unpaid, canceled or paused says "Still inside their paid period"', ['past_due', 'unpaid', 'canceled', 'paused'].every(function (st) { return badgeText(viaRoute({ status: st })) !== 'Still inside their paid period'; }));
check('badge and Billing share ONE mapping: cxBadgeWords calls billStateFromStripe and holds no status list of its own', /billStateFromStripe\(b\)/.test(lift(HQ, 'cxBadgeWords')) && !/past_due|canceled|"paused"|trialing/.test(lift(HQ, 'cxBadgeWords')) && /return billStateFromStripe\(b\);/.test(lift(HQ, 'billStateOf')));
/* (5) tests-only venue with 4+ test sessions shows no Their night, Phones, Biggest room or Came back */
seed('paid'); DB.vp_sessions = []; DB.vp_games = []; DB.vp_players = [];
for (var q = 1; q <= 5; q++) { DB.vp_sessions.push({ id: 't' + q, started_at: '2026-10-0' + q + 'T09:00:00Z', opened_at: null, overage_approved_count: 0 }); DB.vp_games.push({ session_id: 't' + q, format: 'trivia' }); DB.vp_players.push({ session_id: 't' + q, device_id: 'dd', is_test: false, kicked: true }); }
var to = call(); var tt = cardText(to);
check('tests-only venue (5 sessions, only kicked players): the worker still has its old bestNight but the card shows none of Their night, Phones, Biggest room, Came back', to.stats.bestNight && !/Their night/.test(tt) && !/Phones/.test(tt) && !/Biggest room/.test(tt) && !/Came back/.test(tt) && /Nights run tests only/.test(tt), tt);
check('tests-only venue: real fields are empty', to.stats.realPlayers === 0 && to.stats.realBiggest === null && to.stats.realRegulars === 0 && to.stats.realBestNight === null, to.stats);
seed('paid'); var pn = call(); var pnt = cardText(pn);
check('paid venue with real nights: Phones, Biggest room come from real players only (kicked excluded)', /Phones 15/.test(pnt) && /Biggest room 6 players/.test(pnt), pnt);
seed('paid'); DB.vp_sessions = []; DB.vp_games = []; DB.vp_players = [];
for (var q2 = 1; q2 <= 5; q2++) { DB.vp_sessions.push({ id: 'r' + q2, started_at: '2026-10-0' + q2 + 'T09:00:00Z', opened_at: null, overage_approved_count: 0 }); DB.vp_games.push({ session_id: 'r' + q2, format: 'trivia' }); DB.vp_players.push({ session_id: 'r' + q2, device_id: 'aa', is_test: false, kicked: false }); }
var rn = call();
check('five real nights on one day pattern: Their night and Came back show', rn.stats.realBestNight && /Their night/.test(cardText(rn)) && /Came back 1 people/.test(cardText(rn)), cardText(rn));

/* 6. nothing else on the card changed, and no price words were added */
check('a gone venue keeps its own badges', badgeText(null, true) === 'Subscription ended', badgeText(null, true));
check('the card still has no "paid period" claim without Stripe saying paid', F.words(null) === 'Cancelled, account still open' && F.words({ state: 'trial', status: 'trialing', venues: 1, paid_cents: 0 }) === 'On the free trial, never paid');
check('the card no longer tells HQ the spend is an estimate', !/is an estimate|cross-check/i.test(cardText(n)));
check('the HQ page no longer references the estimate field', HQ.indexOf('about_spend_cents') < 0 && HQ.indexOf('Spent (about)') < 0);
check('the Worker no longer computes rate x players x months', WSRC.indexOf('about_spend_cents') < 0);
check('no customer-facing string starts with "Missing" (833) in the new words', !/'Missing/.test(lift(HQ, 'cxBadgeWords')));
/* 7. ROW 949-SHOULDS (review 949-final S1 + N1 + N2, HQ audit SHOULD 9). */
var CB = (new Function(lift(WSRC, 'vpaCardBilling') + '\nreturn vpaCardBilling;'))();
var cbSet = CB({ status: 'active', cancel_at_period_end: true }, 9000, 1, 'aud'), cbAt = CB({ status: 'active', cancel_at: 1767225600 }, 9000, 1, 'aud'),
    cbNot = CB({ status: 'active', cancel_at_period_end: false, cancel_at: null }, 9000, 1, 'aud'), cbNone = CB(null, null, 1, null), cbGrp = CB({ status: 'active', cancel_at_period_end: true }, 9000, 3, 'aud');
check('S1 Worker: cancel_set is true for cancel_at_period_end or a cancel_at date, false when Stripe is still set to bill, null with no subscription (group and unknown carry it too)',
  cbSet.cancel_set === true && cbAt.cancel_set === true && cbNot.cancel_set === false && cbNone.cancel_set === null && cbGrp.cancel_set === true, [cbSet.cancel_set, cbAt.cancel_set, cbNot.cancel_set, cbNone.cancel_set, cbGrp.cancel_set]);
check('S1 badge: active, paid, cancel set in Stripe: "Still inside their paid period"', badgeText(cbSet) === 'Still inside their paid period', badgeText(cbSet));
check('S1 badge: active, paid, but Stripe has NO cancel set (our cancel did not reach Stripe): "Stripe still billing: cancel not set", never "paid period"', badgeText(cbNot) === 'Stripe still billing: cancel not set', badgeText(cbNot));
check('S1 badge: an older Worker that sends no cancel_set keeps the old words', F.words({ state: 'paid', status: 'active', venues: 1, paid_cents: 9000 }) === 'Still inside their paid period');
check('SHOULD 1 badge: trialing, cancel_set false: "On the free trial, never paid; Stripe cancel not set"', F.words({ state: 'trial', status: 'trialing', venues: 1, paid_cents: 0, cancel_set: false }) === 'On the free trial, never paid; Stripe cancel not set', F.words({ state: 'trial', status: 'trialing', venues: 1, paid_cents: 0, cancel_set: false }));
check('SHOULD 1 badge: trialing, cancel_set true: words unchanged', F.words({ state: 'trial', status: 'trialing', venues: 1, paid_cents: 0, cancel_set: true }) === 'On the free trial, never paid');
check('SHOULD 1 badge: trialing, cancel_set absent or null (older Worker): words unchanged, nothing extra', F.words({ state: 'trial', status: 'trialing', venues: 1, paid_cents: 0 }) === 'On the free trial, never paid' && F.words({ state: 'trial', status: 'trialing', venues: 1, paid_cents: 0, cancel_set: null }) === 'On the free trial, never paid');
check('SHOULD 1 badge: no payment yet (active, paid 0), cancel_set false: "Account open, no payment recorded; Stripe cancel not set"; true or absent: unchanged', F.words({ state: 'open', status: 'active', venues: 1, paid_cents: 0, cancel_set: false }) === 'Account open, no payment recorded; Stripe cancel not set' && F.words({ state: 'open', status: 'active', venues: 1, paid_cents: 0, cancel_set: true }) === 'Account open, no payment recorded' && F.words({ state: 'open', status: 'active', venues: 1, paid_cents: 0 }) === 'Account open, no payment recorded');
check('SHOULD 1 badge: past_due, cancel_set false: "Payment overdue; Stripe cancel not set"; true or absent: "Payment overdue"', F.words({ state: 'paid', status: 'past_due', venues: 1, paid_cents: 9000, cancel_set: false }) === 'Payment overdue; Stripe cancel not set' && F.words({ state: 'paid', status: 'past_due', venues: 1, paid_cents: 9000, cancel_set: true }) === 'Payment overdue' && F.words({ state: 'paid', status: 'past_due', venues: 1, paid_cents: 9000 }) === 'Payment overdue');
check('SHOULD 1 badge: unpaid, cancel_set false: "Payment overdue; Stripe cancel not set"; true or absent: "Payment overdue"', F.words({ state: 'paid', status: 'unpaid', venues: 1, paid_cents: 9000, cancel_set: false }) === 'Payment overdue; Stripe cancel not set' && F.words({ state: 'paid', status: 'unpaid', venues: 1, paid_cents: 9000, cancel_set: true }) === 'Payment overdue' && F.words({ state: 'paid', status: 'unpaid', venues: 1, paid_cents: 9000 }) === 'Payment overdue');
S.acctStatus = { fc: { id: 'fc', status: 'comp' } };
check('N1 badge: a comp account says comp first, as Billing does ("Comp account, no charge"), even with an active paid subscription', F.words(cbSet, { founding_id: 'fc' }) === 'Comp account, no charge' && F.words(cbSet, { founding_id: 'fx' }) === 'Still inside their paid period', F.words(cbSet, { founding_id: 'fc' }));
check('N1: the card passes its venue to the badge words', /esc\(cxBadgeWords\(bill, st\.v\)\)/.test(HQ));
S.acctStatus = {};
check('N2: the Cancelled filter option that lists every open account is named "Account still open", not "paid period"', HQ.indexOf('<option value="open">Account still open</option>') > 0 && HQ.indexOf('<option value="open">Still inside their paid period</option>') < 0);
check('audit SHOULD 9: a cancelled free trial\'s card says "Their free trial ends", a paid one "Their last paid day" (Stripe\'s status decides)',
  /\(billStateFromStripe\(cxBill\)==="trial" \? 'Their free trial ends' : 'Their last paid day'\)/.test(HQ) && /var cxBill = \(S\.bill\|\|\{\}\)\[st\.venue_id\] \|\| \(\(S\.detail\|\|\{\}\)\[st\.venue_id\] \|\| \{\}\)\.billing \|\| null;/.test(HQ));
check('audit SHOULD 9: the Cancelled badge on the Venues list no longer promises a paid period to a free trial', /They keep playing until the end of their paid period or free trial, then it stops\./.test(HQ) && HQ.indexOf('until the end of their paid period, then it stops') < 0);
Date.now = realNow;
print((fails ? 'FAILED ' + fails + ' of ' : 'ALL ') + ran + ' checks' + (fails ? '' : ' passed'));
