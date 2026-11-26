/* THE NEW VENUE JOURNEY, SIX SMALL CUTS (INBOX 839 and 839 add, 26 Nov 2026), RUN AND NOT WORD-SEARCHED WHERE IT CAN BE.

   1. A card-first owner does not retype their mobile at sign-in: the home page and the offer page keep the number in
      sessionStorage when it is typed (never in an address), /app fills it in, and clears it on sign-in.
   2. The card-first login is made WITH the email the owner typed (a new login only, never one that exists, never an
      email another login holds), so the sign-in page's existing "Code not arriving?" email backup has somewhere to go.
      Nothing is sent by this: no link, no code, no email at creation.
   3. First run: the games tick goes straight to the first game. The nights and collect screens are not in the way.
   4. The offer page card button says what the home page says.
   5. The card step comes before the optional About you step, and the guide stops naming Dean.
   6. The trivia host console always starts with a category chosen when there are any.

   Run from the repo root:  jsc tools/test-new-venue-journey-839.js */
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0, finished = false;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 300))); fails++; } }
function section(t) { print(''); print(t); }
var HOME = readFile('venueplay/index.html'), OFFER = readFile('venueplay/nsw.html'), APP = readFile('venueplay/app/index.html');
var FR = readFile('venueplay/app/vp-firstrun.js'), HOST = readFile('venueplay/app/trivia/host.html');

/* ---- 1. the mobile carried from the card step to the sign-in page ---- */
section('1. THE MOBILE IS CARRIED TO THE SIGN-IN PAGE, NOT RETYPED');
[['the home page', HOME], ['the offer page', OFFER]].forEach(function (p) {
  var s = p[1], iMob = s.indexOf("if (!isAuMobile(mobile))"), iKeep = s.indexOf("sessionStorage.setItem('vpOwnerMobile'"), iFetch = s.indexOf("fetch(VP_WORKER + '/checkout'");
  check(p[0] + ': the number is kept in sessionStorage once it is a valid mobile and before checkout opens', iMob > 0 && iKeep > iMob && iKeep < iFetch, [iMob, iKeep, iFetch]);
  check(p[0] + ': the number goes in a try block, nothing else is stored, and it is not put in an address', /try\s*\{\s*sessionStorage\.setItem\('vpOwnerMobile'/.test(s) && !/localStorage\.setItem\('vpOwnerMobile'/.test(s) && !/\/app\/?\?[^"']*vpOwnerMobile|#m=['"]\s*\+\s*mobile/.test(s));
});
var okl = /href="\/app"/.test(HOME.slice(HOME.indexOf('id="vp-success"'), HOME.indexOf('id="vp-success"') + 4000));
check('the "Sign in and set up your screen" link is still a plain /app link (the number is never in an address)', okl);
var fnSrc = (/function ownerMobileKept\(\)\s*\{[\s\S]*?\n  \}/.exec(APP) || [''])[0];
check('/app has one small reader for the kept number', fnSrc.length > 40, fnSrc.length);
function readerWith(store) {
  var fake = { getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; }, removeItem: function (k) { delete store[k]; } };
  try { return (new Function('sessionStorage', 'prefillWords', 'toE164', fnSrc + '; return ownerMobileKept();'))(fake,
    function (e) { var d = '0' + String(e).replace(/\D/g, '').slice(2); return d.slice(0, 4) + ' ' + d.slice(4, 7) + ' ' + d.slice(7); },
    function (r) { var d = String(r).replace(/\D/g, ''); return d.charAt(0) === '0' ? '+61' + d.slice(1) : '+' + d; }); } catch (e) { return 'threw ' + e; }
}
var NOW1 = Date.now();
check('a number kept a minute ago comes back as the digits', readerWith({ vpOwnerMobile: '0412345678:' + (NOW1 - 60000) }) === '0412345678', readerWith({ vpOwnerMobile: '0412345678:' + (NOW1 - 60000) }));
var old31 = { vpOwnerMobile: '0412345678:' + (NOW1 - 31 * 60000) };
check('a number kept 31 minutes ago is NOT used, and is removed (a shared tablet)', readerWith(old31) === '' && !('vpOwnerMobile' in old31), old31);
var fut = { vpOwnerMobile: '0412345678:' + (NOW1 + 600000) };
check('a time in the future is not trusted: not used, removed', readerWith(fut) === '' && !('vpOwnerMobile' in fut), fut);
check('a number with no time (the first version of this) is not used', readerWith({ vpOwnerMobile: '0412345678' }) === '');
check('nothing kept gives nothing; a landline or rubbish gives nothing', readerWith({}) === '' && readerWith({ vpOwnerMobile: '0752283667:' + NOW1 }) === '' && readerWith({ vpOwnerMobile: 'abc' }) === '', [readerWith({}), readerWith({ vpOwnerMobile: '0752283667:' + NOW1 })]);
[['the home page', HOME], ['the offer page', OFFER]].forEach(function (p) { check(p[0] + ' stores the time with the number', /sessionStorage\.setItem\('vpOwnerMobile', .*\+ ':' \+ Date\.now\(\)\)/.test(p[1])); });
var ra = APP.slice(APP.indexOf('function routeAfterAuth()'), APP.indexOf('function routeAfterAuth()') + 400);
check('any signed-in route (code, email link, one tap) clears it: routeAfterAuth removes it', /removeItem\("vpOwnerMobile"\)/.test(ra), ra.slice(0, 120));
var so = APP.slice(APP.indexOf('function openSignInStep()'), APP.indexOf('function openSignInStep()') + 2200);
check('the sign-in step uses it only when no link number is there, and fills the box (no guard: it is their own number)', /ownerMobileKept\(\)/.test(so) && so.indexOf('ownerMobileKept()') > so.indexOf('vpPrefillMobile'));
check('the number is removed from sessionStorage when the code is verified', /removeItem\("vpOwnerMobile"\)/.test(APP.slice(APP.indexOf('$("verifyBtn").addEventListener'), APP.indexOf('$("verifyBtn").addEventListener') + 1500)));
check('it is never copied into localStorage on the sign-in page', !/localStorage\.setItem\("vpOwnerMobile"/.test(APP));

/* ---- 2. the card-first login carries the email ---- */
section('2. THE CARD-FIRST LOGIN HAS ITS EMAIL (a way out when a text does not arrive)');
var authPosts = [], otherCalls = [];
var realFetch = globalThis.fetch, FORCE_EMAIL_CLASH = false;
globalThis.fetch = function (url, opts) {
  var u = String(url), m = (opts && opts.method) || 'GET';
  if (/\/auth\/v1\/(otp|magiclink|recover|invite|admin\/generate_link|verify)/.test(u)) otherCalls.push(u);
  if (u.indexOf('/auth/v1/admin/users') !== -1 && m === 'POST') {
    var b = JSON.parse(opts.body); authPosts.push(b);
    if (FORCE_EMAIL_CLASH && b.email) return Promise.resolve({ ok: false, status: 422, json: function () { return Promise.resolve({ msg: 'A user with this email address has already been registered', error_code: 'email_exists' }); }, text: function () { return Promise.resolve(''); } });
  }
  if (u.indexOf('/auth/v1/admin/users') !== -1 && m !== 'GET' && m !== 'POST') otherCalls.push(m + ' ' + u);
  return realFetch(u, opts);
};
function reset() { DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; authPosts.length = 0; otherCalls.length = 0; FORCE_EMAIL_CLASH = false; }
async function signup(email, venues, mobile) {
  await handleCheckout(REQ({ name: 'Bob', email: email, mobile: mobile || '0412 345 678', postcode: '2000', plan: 'monthly',
    founding_code: 'NSW-SEP-2026', venues: venues, compliance_accepted: true }), ENV, J);
  var rowId = DB.venueplay_founding[DB.venueplay_founding.length - 1].id;
  return { client_reference_id: rowId, metadata: { tier: 'founding', row_id: rowId }, customer: 'cus_1', subscription: 'sub_1', created: Math.floor(Date.now() / 1000) };
}
async function run(session) { try { await vpaProvisionFromCheckout(ENV, session); return 'ok'; } catch (e) { return 'threw ' + e; } }

async function main() {
  reset();
  var s1 = await signup('Bob@RoyalHotel.com.au', [{ name: 'Royal Hotel', seats: 80, postcode: '2000' }]);
  var r1 = await run(s1);
  check('CONTROL: the account is made', r1 === 'ok' && DB.vp_venues.length === 1 && authPosts.length === 1, [r1, authPosts.length]);
  check('the card-first login is made with NO email and nothing marked confirmed: an email typed at checkout is never a sign-in credential by itself (item 2 is a DESIGN, not built)', authPosts[0] && !('email' in authPosts[0]) && !('email_confirm' in authPosts[0]) && authPosts[0].phone_confirm === true, authPosts[0]);
  check('making the login sends no link, no code and no sign-in email by itself', otherCalls.length === 0, otherCalls);
  reset();
  var s6 = await signup('ann@group.com.au', [{ name: 'The Crown', seats: 60, postcode: '2000' }, { name: 'The Rose', seats: 40, postcode: '2010' }]);
  var r6 = await run(s6);
  check('a group owner login: the same, no email, nothing confirmed', r6 === 'ok' && authPosts.length === 1 && !('email' in authPosts[0]) && !('email_confirm' in authPosts[0]), authPosts);
  reset();
  tbl('auth').push({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', phone: '61412345678' });
  var s5 = await signup('tom@club.com.au', [{ name: 'Tom Club', seats: 50, postcode: '2000' }]);
  var r5 = await run(s5);
  check('a mobile that already has a login: that login is found and left exactly as it is (no change call, no email added)', r5 === 'ok' && otherCalls.length === 0 && tbl('auth').length === 1 && !tbl('auth')[0].email, [otherCalls, tbl('auth')]);
  var EB = (/async function vpaEmailBackup[\s\S]*?\n\}\n/.exec(readFile('venueplay-backend/worker/venueplay-api-FULL.js')) || [''])[0];
  check('the email backup reads no address from the request (only the one already saved on the login that owns the mobile)', EB.length > 200 && !/body\.email|_b\.body\.e\b/.test(EB), EB.length);

  /* ---- 3. first run: games tick straight to the first game ---- */
  section('3. FIRST RUN: THE GAMES TICK GOES STRAIGHT TO THE FIRST GAME');
  var GSRC = readFile('tools/test-game-setup.js');
  (0, eval)(GSRC.slice(0, GSRC.indexOf("/* The Worker's own key list")).replace(/^var ran = 0, bad = 0;/m, 'var ran3 = 0, bad3 = 0;').replace(/function check\(n, c, saw\)[^\n]*\n/, '').replace(/function section\(t\)[^\n]*\n/, ''));
  var P = page(); P.GS.run(P.ctx, P.deps); await settle();
  $(P, 'vpGsGo').click(); gameBtn(P, 'trivia').click(); $(P, 'vpGsNext').click(); await settle();
  check('first run: after the games tick the next screen is "Now let\'s set up your games" with a Yes for trivia', T(P, 'vpGsTitle') === "Now let's set up your games." && !!$(P, 'vpGsAllYes'), T(P, 'vpGsTitle'));
  check('no nights screen and no "what to collect" screen in the way', !$(P, 'vpGsWeekNext') && !$(P, 'vpGsCollectNext') && !$(P, 'vpGsCollect'));
  check('the games ticked are kept (and the first-time date)', P.deps.ctx.settings && true && JSON.stringify(SAVED.concat(STORE)).indexOf('trivia') >= 0, SAVED.length);
  check('the first run saves the two always-on collect ticks the skipped screen used to write, and ONLY those (first name, mobile)', COLLECTED.length === 1 && JSON.stringify(COLLECTED[0].patch) === '{"collect_first_name":true,"collect_mobile":true}' && COLLECTED[0].id === 'V1', COLLECTED);
  var Pf = page({ collectFail: true }); COLLECTED = []; Pf.GS.run(Pf.ctx, Pf.deps); await settle(); $(Pf, 'vpGsGo').click(); gameBtn(Pf, 'trivia').click(); $(Pf, 'vpGsNext').click(); await settle();
  check('a refused save says nothing and the first run still goes on to the first game', COLLECTED.length === 1 && T(Pf, 'vpGsTitle') === "Now let's set up your games." && !/refus|approv|could not|error/i.test(T(Pf, 'vpGsBody')), T(Pf, 'vpGsBody'));
  var Pt = page({}); Pt.deps.saveSettings = function () { throw new Error('boom'); }; Pt.GS.run(Pt.ctx, Pt.deps); await settle(); $(Pt, 'vpGsGo').click(); gameBtn(Pt, 'trivia').click(); $(Pt, 'vpGsNext').click(); await settle();
  check('a save that throws at once still goes on', T(Pt, 'vpGsTitle') === "Now let's set up your games.");
  var Pr = page({ answers: { games: ['trivia'] } }); Pr.GS.run(Pr.ctx, Object.assign(Pr.deps, { review: true, start: 'pick' })); await settle(); COLLECTED = []; $(Pr, 'vpGsNext') && $(Pr, 'vpGsNext').click(); await settle();
  check('an existing venue\'s review writes no collect ticks (never touches its settings)', COLLECTED.length === 0, COLLECTED);
  $(P, 'vpGsBack').click(); await settle();
  check('Back from there goes to the games tick, not to a screen that was skipped', T(P, 'vpGsTitle') === 'What games do you play?' && gameBtn(P, 'trivia').getAttribute('aria-checked') === 'true', T(P, 'vpGsTitle'));
  $(P, 'vpGsNext').click(); await settle();
  check('and Next from the games tick again goes straight back to the first game (Back works both ways, no nights screen at any point)', T(P, 'vpGsTitle') === "Now let's set up your games." && !$(P, 'vpGsWeekNext') && !$(P, 'vpGsCollectNext'), T(P, 'vpGsTitle'));
  var R = page({ answers: { games: ['trivia'] } }); R.GS.run(R.ctx, Object.assign(R.deps, { review: true, start: 'pick' })); await settle();
  gameBtn(R, 'trivia') && $(R, 'vpGsNext') && $(R, 'vpGsNext').click(); await settle();
  check('CONTROL: a review (an existing venue) still goes from the games tick to the nights step, as it did', T(R, 'vpGsTitle') === 'Which nights do you run them?', T(R, 'vpGsTitle'));
  var P2 = page(); P2.GS.run(P2.ctx, P2.deps); await settle();
  $(P2, 'vpGsGo').click(); gameBtn(P2, 'trivia').click(); gameBtn(P2, 'bingo').click(); $(P2, 'vpGsNext').click(); await settle();
  check('two games ticked: the first one is offered, the other waits', !!$(P2, 'vpGsAllYes') && /trivia/i.test($(P2, 'vpGsAllYes').textContent), $(P2, 'vpGsAllYes') && $(P2, 'vpGsAllYes').textContent);
  var P3 = page({ answers: { games: ['trivia'] } }); P3.GS.run(P3.ctx, Object.assign(P3.deps, { start: 'week', weekOnly: true })); await settle();
  check('CONTROL: the Account page still opens the nights on their own (weekOnly), with its Save', T(P3, 'vpGsTitle') === 'Which nights do you run them?' && !!$(P3, 'vpGsWeekNext'), T(P3, 'vpGsTitle'));

  /* ---- 4. the offer page button ---- */
  section('4. THE OFFER PAGE BUTTON: NOT CHANGED, BECAUSE IT WOULD BREAK DEAN\'S OWN CAP (a question for main, see the notes)');
  var vis = OFFER.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ');
  var fmN = (vis.match(/free (?:first )?month|first month free|month free/gi) || []).length;
  check('the offer page says "free month" at most four times (Dean, notes 15 and 21, pinned by offer-page-start-first.test.py); the button words "Start my free month" would be a fifth, so the button is left as it is until Dean or main decides', fmN <= 4 && /id="vp-submit" type="button">Hold my spot, add card</.test(OFFER), fmN);
  check('the home page button is "Start my free month"', />Start my free month<\/button>/.test(HOME.slice(HOME.indexOf('id="vp-submit"') - 60, HOME.indexOf('id="vp-submit"') + 120)));
  check('after the offer has ended the button still says "Get started" (unchanged)', /SUBMIT_TEXT = 'Get started';/.test(OFFER));

  /* ---- 5. the card step earlier, no "Dean will call" ---- */
  section('5. THE CARD STEP COMES BEFORE ABOUT YOU, AND THE GUIDE NEVER NAMES DEAN');
  var order = (/var STEPS = \[([^\]]*)\]/.exec(FR) || ['', ''])[1].replace(/["\s]/g, '').split(',');
  check('STEPS: card comes before account, nothing else moved', order.join() === 'mobile,terms,pick,tv,hosts,trivia,musical,bingo,raffles,members,card,account', order.join());
  var shown = FR.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter(function (l) { return !/^\s*\/\//.test(l); }).join('\n');
  check('no customer-facing line in the guide says Dean will call or promises a call', !/Dean will call|will call you|team will call/i.test(shown), (/.{30}Dean will call.{30}/i.exec(shown) || [''])[0]);
  check('the help button is still there for a ticket, worded for the team', /Tap here and we will be in touch/.test(shown), '');
  var cardSrc = FR.slice(FR.indexOf('STEP.card = function'), FR.indexOf('var api = {'));
  check('the card step is no longer hard-wired as the last step (its button follows the list)', /setNext\("Next", true\)/.test(cardSrc) && !/setNext\("Finish"/.test(cardSrc), cardSrc.length);

  /* ---- 6. the trivia host starts with a category chosen ---- */
  section('6. TRIVIA HOST: A CATEGORY IS ALREADY CHOSEN, SO IT IS OPEN LOBBY, START ROUND, FIRST QUESTION');
  var lq = /function loadQuestionSets\(\)\{[\s\S]*?\n  \}\n  function syncSetCount/.exec(HOST);
  check('loadQuestionSets found', !!lq);
  function runLoad(rows, venueId) {
    var sel = { options: [], selectedIndex: -1, _inner: '', get value() { return this.selectedIndex >= 0 ? this.options[this.selectedIndex].value : ''; },
      set innerHTML(v) { this.options = []; this.selectedIndex = -1; }, appendChild: function (k) { var self = this; (k.isGroup ? k.kids : [k]).forEach(function (o) { self.options.push(o); }); } };
    var doc = { createElement: function (t) { var e = { tag: t, attrs: {}, kids: [], isGroup: t === 'optgroup', setAttribute: function (k, v) { this.attrs[k] = v; }, getAttribute: function (k) { return this.attrs[k] == null ? null : this.attrs[k]; }, appendChild: function (c) { this.kids.push(c); } }; return e; } };
    var G = { venueId: venueId, questionCount: 0 }, stats = {};
    var client = { from: function () { var b = { select: function () { return b; }, eq: function () { return b; }, then: function (ok) { return Promise.resolve({ data: rows }).then(ok); } }; return b; } };
    var body = lq[0].replace(/\n  function syncSetCount$/, '');
    var f = new Function('$', 'client', 'G', 'document', 'setFromUrl', 'hostError', 'syncSetCount', body + '; return loadQuestionSets;')(function (id) { return id === 'setSel' ? sel : { textContent: '' }; }, client, G, doc, function () { return ''; }, function () {}, function () { G.setId = sel.value; });
    return f().then(function () { return { sel: sel, G: G }; });
  }
  var lib = [{ id: 'L1', title: 'Anime & Cartoons', question_count: 300, owner_venue_id: null }, { id: 'L2', title: 'Geography', question_count: 2720, owner_venue_id: null }, { id: 'L3', title: 'Sport', question_count: 900, owner_venue_id: null }];
  var t1 = await runLoad(lib, 'V1');
  check('a library with no "General Knowledge": the first category in the list is chosen, not left blank', t1.sel.value === 'L1' && t1.G.setId === 'L1', [t1.sel.value, t1.G.setId]);
  var t2 = await runLoad(lib.concat([{ id: 'GK', title: 'General Knowledge', question_count: 1158, owner_venue_id: null }]), 'V1');
  check('with "General Knowledge" in the library it is chosen (the existing new-venue default, unchanged)', t2.sel.value === 'GK', t2.sel.value);
  var t3 = await runLoad([], 'V1');
  check('with no categories at all nothing is chosen, and "Pick a category first" stays for that case', t3.sel.value === '' && /hostError\("Pick a category first"\)/.test(HOST), t3.sel.value);
  check('choosing a category starts nothing: Open lobby is still its own tap', !/startRound\(\)/.test(lq[0]), '');
  finished = true;
}
main().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + (e && e.stack)); fails++; finished = true; });
drainMicrotasks();
if (!finished) { print('  FAIL the test did not run to the end'); fails++; }
if (fails) throw new Error('new venue journey 839: ' + fails + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
