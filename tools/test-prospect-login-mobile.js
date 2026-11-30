/* HQ > PROSPECTS: THEIR SIGN-IN PHONE WHEN THE ACCOUNT HAS NO MOBILE (Jobs 294, Dean 9 Nov 2026).

   "Lunatic had a mobile on its login and HQ showed none." The Worker already reads every login on the venue
   (vpaProspectLastSignIn, for the last sign-in) but threw the phone away. Now it returns login_mobile, spaced
   '0412 345 678' (Auth keeps 61...), ONLY when the account has no mobile, and ONLY from the prospect's OWN login
   (review 30 Nov 2026: vp_venue_staff holds hosts too; a host's number must never show as theirs). DISPLAY ONLY:
   `mobile` and `tel`, which drive the autopilot texts, the Call button and "Send them a new sign-in link", must be
   exactly what they were. Only the HQ list asks for it (dopts.loginMobile): the autopilot and day-21 callers make
   no extra Auth reads, and the HQ list reads Card added logins 8 at a time.

   Runs the REAL billing Worker (tools/rig-billing-worker.js) with a faked Auth (DB.auth):
     1. vpaProspectsData: auth 61412345678 + no account mobile gives '0412 345 678'; an account mobile gives null; an
        Auth landline or no phone gives null; Auth not answering gives null; own login before a manager's; a landline
        to ring keeps its tel; Card added rows too; `mobile` and `tel` are the fixed values in every case; another
        login's mobile (a host, a manager) is never shown
     1b. Auth reads counted: the other callers' options make 0 extra; the HQ list reads 200 Card added logins
        8 at a time; Auth failing gives null and the list still answers
     2. the HQ pane (venueplay/app/vp-prospects-hq.js): the list row and the detail say it in words, as a tel: link,
        escaped; nothing when a mobile exists; no text/call action is built from it

   Run from the repo root:  jsc tools/test-prospect-login-mobile.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }

load('tools/rig-billing-worker.js');

function U(n) { return '29400000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var N = 0;
function world() {
  DB = { vp_venues: [], venueplay_founding: [], vp_prospects: [], vp_venue_staff: [], auth: [], vp_prospect_welcomes: [] };
  sent.length = 0; N = 0;
}
/* opts: acct (founding mobile), phone (number to ring), own (own login's Auth phone, undefined = no phone, false = no login),
   gone (own login missing from Auth), staff (another login's Auth phone), card (card on file) */
function venue(name, opts) {
  opts = opts || {};
  var id = U(++N), fid = 'f' + N, own = U(100 + N), other = U(50 + N);   // sorts BEFORE own, so "own first" is the code, not the order
  DB.vp_venues.push({ id: id, name: name, slug: 'v' + N, postcode: '4220', au_state: 'QLD', founding_id: fid, group_id: null, status: 'active', suspended_reason: null });
  DB.venueplay_founding.push({ id: fid, status: opts.card ? 'card_on_file' : 'trial', stripe_subscription_id: opts.card ? 'sub_' + N : null, bill_by_invoice: false, mobile: opts.acct || null });
  DB.vp_prospects.push({ venue_id: id, founding_id: fid, source: 'hq', contact_name: 'Sam', email: 'v' + N + '@x.example', phone: opts.phone || null,
    auth_user_id: opts.own === false ? null : own, created_at: '2026-11-20T00:00:00Z', first_signin_at: null, free_month_ends_at: null,
    paused_at: null, cancelled_at: null, reminders_sent: [] });
  if (opts.own !== false && !opts.gone) DB.auth.push(opts.own === undefined ? { id: own } : { id: own, phone: opts.own });
  if (opts.own !== false) DB.vp_venue_staff.push({ venue_id: id, auth_user_id: own });
  if (opts.staff !== undefined) { DB.auth.push({ id: other, phone: opts.staff }); DB.vp_venue_staff.push({ venue_id: id, auth_user_id: other }); }
  return id;
}
function byName(d, name) { return (d.prospects || []).concat(d.card_added || []).filter(function (p) { return p.name === name; })[0] || null; }
function trio(d, name) { var p = byName(d, name); return p ? [p.mobile, p.tel, p.login_mobile] : null; }
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

(async function () {
  section('1. vpaProspectsData: login_mobile, and mobile + tel unchanged');
  world();
  venue('Lunatic Bar', { own: '61412345678' });
  venue('Has Mobile Hotel', { acct: '0400 111 222', own: '61412345678' });
  venue('Landline Login Inn', { own: '61755551234' });
  venue('No Phone Login Tavern', {});
  venue('Auth Down Arms', { gone: true });
  venue('Rings The Bar Hotel', { phone: '07 5555 1234', own: '61412345678' });
  venue('Ring Is A Mobile Pub', { phone: '0498 765 432', own: '61412345678' });
  venue('Manager Only Club', { own: '61755551234', staff: '61499888777' });
  venue('Own Before Manager Bar', { own: '+61411000111', staff: '61499888777' });
  venue('No Login Yet Hotel', { own: false });
  venue('Card No Mobile Hotel', { card: true, own: '61412345678' });
  venue('Card With Mobile Hotel', { card: true, acct: '0400 111 222', own: '61412345678' });
  var d = await vpaProspectsData(ENV, { delivery: true, loginMobile: true });
  check('the read answers', d && d.ok !== false && !d.error, d);
  /* [mobile, tel, login_mobile]: mobile and tel are the values the Worker gave before Jobs 294, fixed here by hand */
  check('auth 61412345678, no account mobile: login_mobile "0412 345 678"; mobile and tel still null',
    same(trio(d, 'Lunatic Bar'), [null, null, '0412 345 678']), trio(d, 'Lunatic Bar'));
  check('account mobile present: login_mobile null; mobile and tel as before',
    same(trio(d, 'Has Mobile Hotel'), ['0400 111 222', 'tel:0400111222', null]), trio(d, 'Has Mobile Hotel'));
  check('an Auth landline is not a mobile: null', same(trio(d, 'Landline Login Inn'), [null, null, null]), trio(d, 'Landline Login Inn'));
  check('a login with no phone: null', same(trio(d, 'No Phone Login Tavern'), [null, null, null]), trio(d, 'No Phone Login Tavern'));
  check('Auth does not answer: null, and the list still renders (could not check)',
    same(trio(d, 'Auth Down Arms'), [null, null, null]) && byName(d, 'Auth Down Arms').sign_in_known === false, byName(d, 'Auth Down Arms'));
  check('a landline to ring keeps its tel, login_mobile shown beside it',
    same(trio(d, 'Rings The Bar Hotel'), [null, 'tel:0755551234', '0412 345 678']), trio(d, 'Rings The Bar Hotel'));
  check('the number to ring is a mobile, so that is their mobile: login_mobile null',
    same(trio(d, 'Ring Is A Mobile Pub'), ['0498 765 432', 'tel:0498765432', null]), trio(d, 'Ring Is A Mobile Pub'));
  check('own login a landline, another login on the venue (a host or manager) has a mobile: still null, never theirs',
    same(trio(d, 'Manager Only Club'), [null, null, null]), trio(d, 'Manager Only Club'));
  check('own login first, before a manager\'s (+61 form read too)',
    same(trio(d, 'Own Before Manager Bar'), [null, null, '0411 000 111']), trio(d, 'Own Before Manager Bar'));
  check('no login at all: null', same(trio(d, 'No Login Yet Hotel'), [null, null, null]), trio(d, 'No Login Yet Hotel'));
  check('Card added, no account mobile: login_mobile from their own login',
    same(trio(d, 'Card No Mobile Hotel'), [null, null, '0412 345 678']) && (d.card_added || []).some(function (p) { return p.name === 'Card No Mobile Hotel'; }), trio(d, 'Card No Mobile Hotel'));
  check('Card added with an account mobile: null, mobile and tel as before',
    same(trio(d, 'Card With Mobile Hotel'), ['0400 111 222', 'tel:0400111222', null]), trio(d, 'Card With Mobile Hotel'));
  check('the follow-up flags still go by tel only (no call flag for a sign-in phone alone)',
    byName(d, 'Lunatic Bar').follow_up === false, byName(d, 'Lunatic Bar'));
  check('nothing was sent by reading the list', sent.length === 0, sent);
  var dOther = await vpaProspectsData(ENV, { delivery: true });
  check('the autopilot\'s read (no loginMobile) carries no sign-in phone at all',
    [].concat(dOther.prospects || [], dOther.card_added || []).every(function (p) { return p.login_mobile === null; }) && byName(dOther, 'Lunatic Bar') !== null, trio(dOther, 'Lunatic Bar'));

  section('1b. Auth reads: only the HQ list pays for login_mobile');
  var realFetch = globalThis.fetch, authCalls = 0, inflight = 0, maxInflight = 0, authMode = 'ok';
  globalThis.fetch = function (url, opts) {
    if (String(url).indexOf('/auth/v1/admin/users/') === -1) return realFetch(url, opts);
    authCalls++; inflight++; if (inflight > maxInflight) maxInflight = inflight;
    if (authMode === 'throw') { inflight--; return Promise.reject(new Error('timed out')); }
    var r = authMode === '500' ? Promise.resolve({ ok: false, status: 500, json: function () { return Promise.resolve({}); } })
      : authMode === 'badjson' ? Promise.resolve({ ok: true, status: 200, json: function () { return Promise.reject(new Error('bad json')); } })
      : realFetch(url, opts);
    return r.then(function (x) { return Promise.resolve().then(function () { return Promise.resolve(); }).then(function () { inflight--; return x; }); });
  };
  world();
  for (var k = 0; k < 200; k++) venue('Card Bar ' + k, { card: true, own: '61412345678' });
  /* the options each other caller passes: day-21 sweep, /autopilot/prospects/quiet, nudge sends, thread-link, resend-yes, /all */
  var others = [{ day21: true, now: Date.parse('2026-12-11T00:00:00Z') }, { delivery: true }, undefined, {}];
  var otherCalls = [];
  for (var o = 0; o < others.length; o++) { authCalls = 0; var od = await vpaProspectsData(ENV, others[o]); otherCalls.push(authCalls + (od && !od.error && (od.card_added || []).length === 200 ? '' : ' (no list)')); }
  check('200 Card added, no account mobile: the other callers make 0 Auth reads', same(otherCalls, ['0', '0', '0', '0']), otherCalls);
  authCalls = 0; maxInflight = 0;
  var hq = await vpaProspectsData(ENV, { delivery: true, loginMobile: true });
  check('the HQ list: one Auth read per Card added login (200)', authCalls === 200, authCalls);
  check('the HQ list reads them 8 at a time, not one by one', maxInflight === 8, maxInflight);
  check('every Card added row has its own sign-in phone', (hq.card_added || []).length === 200 && hq.card_added.every(function (p) { return p.login_mobile === '0412 345 678' && p.mobile === null && p.tel === null; }), (hq.card_added || []).length);
  var modes = ['500', 'throw', 'badjson'], failOk = [];
  for (var f = 0; f < modes.length; f++) {
    authMode = modes[f]; world();
    for (var k2 = 0; k2 < 20; k2++) venue('Fail Bar ' + k2, { card: k2 % 2 === 0, own: '61412345678' });
    var fd = await vpaProspectsData(ENV, { delivery: true, loginMobile: true });
    var all = (fd.prospects || []).concat(fd.card_added || []);
    failOk.push(modes[f] + ':' + (!fd.error && all.length === 20 && all.every(function (p) { return p.login_mobile === null; }) &&
      (fd.prospects || []).every(function (p) { return p.sign_in_known === false; })));
  }
  authMode = 'ok';
  check('Auth 500, timing out or bad JSON: the list still answers, login_mobile null, "could not check"',
    same(failOk, ['500:true', 'throw:true', 'badjson:true']), failOk);
  globalThis.fetch = realFetch;
  var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  var asks = SRC.match(/loginMobile: true/g) || [];
  var listFn = SRC.slice(SRC.indexOf('async function vpaProspectsList('), SRC.indexOf('async function vpaProspectsData('));
  check('only vpaProspectsList passes loginMobile: true', asks.length === 1 && /loginMobile: true/.test(listFn), asks.length);

  section('2. The HQ pane: shown in words, never used');
  var PANE = readFile('venueplay/app/vp-prospects-hq.js');
  var W = { VP: null, fetch: function () { return Promise.resolve({ status: 200, ok: true, json: function () { return Promise.resolve({}); } }); }, setTimeout: function () {}, CustomEvent: function () {} };
  W.document = { readyState: 'complete', getElementById: function () { return null; }, addEventListener: function () {} };
  (new Function('window', PANE))(W);
  var T = W.VPProspects._t;
  var base = { venue_id: U(90), name: 'Lunatic Bar', contact_name: 'Sam', email: 's@x.example', phone: null, mobile: null, tel: null, source: 'hq',
    created_at: '2026-11-20T00:00:00Z', days_since_setup: 4, welcome: null, last_sign_in_at: null, sign_in_known: true, flag: null, called: null, status: 'not_signed_in' };
  var withLogin = Object.assign({}, base, { login_mobile: '0412 345 678' });
  var withMobile = Object.assign({}, base, { venue_id: U(91), name: 'Has Mobile Hotel', mobile: '0400 111 222', tel: 'tel:0400111222', login_mobile: '0412 345 678' });
  var nothing = Object.assign({}, base, { venue_id: U(92), name: 'No Phone Tavern', login_mobile: null });
  var nasty = Object.assign({}, base, { venue_id: U(93), name: 'Nasty', login_mobile: '<b>"0412</b>' });
  var top = function (h) { return h.slice(h.indexOf('<div class="prtop">'), h.indexOf('<div class="prmore"')); };
  var hL = T.cardHtml(withLogin), hM = T.cardHtml(withMobile), hN = T.cardHtml(nothing), hX = T.cardHtml(nasty);
  check('the list row: "Sign-in phone: 0412 345 678" where the mobile would be, the number never split (no-break spaces)',
    /<span class="prsub">Sam · Sign-in phone: 0412\u00a0345\u00a0678<\/span>/.test(top(hL)), top(hL));
  check('the detail: "None, so no texts" word for word, then "Their sign-in phone:" and a tel: link that does not wrap',
    /<span class="k">Mobile<\/span><span data-pr-loginmobile="1"><span class="prnophone">None, so no texts<\/span>\. Their sign-in phone: <a class="prtel prnum" href="tel:0412345678">0412 345 678<\/a><\/span>/.test(hL) &&
    /\.prnum\{white-space:nowrap\}/.test(PANE), hL);
  check('with a mobile on the account: the mobile only, no sign-in phone anywhere',
    !/Sign-in phone|sign-in phone:|data-pr-loginmobile/.test(hM) && /<span class="k">Mobile<\/span>0400 111 222<\/div>/.test(hM), hM);
  check('neither: "None, so no texts" as before', /<span class="k">Mobile<\/span><span class="prnophone">None, so no texts<\/span>/.test(hN) && !/data-pr-loginmobile/.test(hN), hN);
  check('escaped text', hX.indexOf('<b>') === -1 && /&lt;b&gt;/.test(hX), hX);
  check('no Call button and the resend still says email only (no text goes to a sign-in phone)',
    !/class="mini prcall"/.test(hL) && !/by email and text/.test(hL), hL);
  check('no em or en dash in the pane', !/[—–]/.test(PANE));

  print(''); print(bad ? ('FAILED ' + bad + ' of ' + ran) : ('ALL ' + ran + ' CHECKS PASSED'));
  if (bad) throw new Error(bad + ' failed');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); });
drainMicrotasks();
