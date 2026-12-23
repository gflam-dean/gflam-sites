/* SIGN-IN YELLOW ERROR AFTER THE TEXT CODE (Dean, 23 Dec 2026, INBOX 1336/1340):
   "every time you put in the text code, a yellow error comes up but it still logs in".

   Cause: the 6th digit auto-clicks Verify; once the code passed, Verify was switched back on before the console
   finished loading, so a tap or Enter sent the used code again and "That code did not match" showed in amber while
   the first call's session was already saved. Or something threw after the session was saved and the catch said
   "That did not go through". Fix: once a code has signed us in (_otpDone) a second Verify does nothing, an error
   from verifyOtp is only shown when there is no session, and the catch is silent once signed in. The flag resets
   when the sign-in step is opened again.

   The page's own Verify handler, Enter handler and openSignInStep are lifted out of index.html and run.
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-signin-yellow-23dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function section(t) { print(''); print(t); }
function liftAfter(src, marker) {
  var i = src.indexOf(marker);
  if (i < 0) throw new Error('cannot find ' + marker + ': a test that cannot find its subject cannot fail');
  var f = src.indexOf('function', i), d = 0, k = src.indexOf('{', f);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(f, k);
}
function lift(src, name) { var i = src.indexOf('function ' + name + '('); if (i < 0) throw new Error('cannot find ' + name); return liftAfter(src, 'function ' + name + '('); }
function store() { var s = {}; return { getItem: function (k) { return k in s ? s[k] : null; }, setItem: function (k, v) { s[k] = String(v); }, removeItem: function (k) { delete s[k]; } }; }
function settle() { for (var i = 0; i < 8; i++) drainMicrotasks(); }
function El(id) { this.id = id; this.textContent = ''; this.value = ''; this.disabled = false; this.handlers = {}; var c = {}; this.classList = { add: function (x) { c[x] = true; }, remove: function (x) { delete c[x]; }, contains: function (x) { return !!c[x]; } }; this.focus = function () {}; }
El.prototype.addEventListener = function (ev, fn) { (this.handlers[ev] = this.handlers[ev] || []).push(fn); };
El.prototype.click = function () { var me = this; (this.handlers.click || []).forEach(function (f) { f.call(me, { preventDefault: function () {} }); }); };

var INDEX = readFile('venueplay/app/index.html');
var ERR_NOMATCH = 'That code did not match. Check the text and try again.';
var ERR_SIGNAL = 'That did not go through. Check your signal and try again.';

/* The sign-in code step as shipped: the page's own Verify click, Enter key and openSignInStep, in ONE scope so they
   share _otpDone. opts.verify(n, S) answers the nth verifyOtp; opts.route throws or not. */
function page(opts) {
  var S = { verifies: [], routed: 0, session: false, sessionPhone: '61452510904', timers: [], held: [], els: {} };
  ['otpIn', 'otpErr', 'verifyBtn', 'stepCode', 'emailAlt', 'emailAltMsg', 'emailAltJunk', 'stepMobile', 'authSub', 'mobileIn'].forEach(function (i) { S.els[i] = new El(i); });
  S.els.verifyBtn.textContent = 'Verify'; S.els.otpIn.value = '123456';
  var client = { auth: {
    verifyOtp: function (a) { S.verifies.push(a); return opts.verify(S.verifies.length, S); },
    getSession: function () {
      var r = { data: { session: S.session ? { access_token: 'x', user: { id: 'u', phone: S.sessionPhone } } : null } };
      if (opts.holdSession) return new Promise(function (res) { S.held.push(function () { res(r); }); });
      return Promise.resolve(r); } } };
  var route = function () { S.routed++; if (opts.routeThrows) throw new TypeError('boom after sign-in'); };
  var win = { location: { search: '', hash: '' }, history: { replaceState: function () {} } };
  var body = 'var _otpDone=false, _otpWatch=null;\n' +
    'var verifyH=(' + liftAfter(INDEX, '$("verifyBtn").addEventListener("click", ') + ');\n' +
    'var enterH=(' + liftAfter(INDEX, '$("otpIn").addEventListener("keydown", ') + ');\n' +
    lift(INDEX, 'openSignInStep') + '\n' +
    'return { verify:verifyH, enter:enterH, open:openSignInStep };';
  var api = (new Function('$', 'localStorage', 'sessionStorage', 'window', 'MODE', 'EMAIL', 'E164', 'client', 'routeAfterAuth', 'setTimeout', 'clearTimeout', 'SUB_TEXT', 'setPrefill', 'ownerMobileKept', 'prefillWords', 'toE164', body))(
    function (id) { return S.els[id]; }, store(), store(), win, 'sms', '', '+61452510904', client, route, function (f, ms) { var t = { f: f, ms: ms, live: true }; S.timers.push(t); return t; }, function (t) { if (t) t.live = false; }, 'Sign in with a text code to your mobile.',
    function () {}, function () { return ''; }, function (x) { return x; }, function (x) { return x; });
  /* Enter runs the page's keydown handler, which clicks Verify: give the button a click that runs the page's handler */
  S.els.verifyBtn.handlers = { click: [function () { if (S.els.verifyBtn.disabled) return; /* a real browser sends no click to a disabled button */ api.verify.call(S.els.verifyBtn); }] };
  S.tap = function () { S.els.verifyBtn.click(); };
  S.enter = function () { api.enter.call(S.els.otpIn, { key: 'Enter', preventDefault: function () {} }); };
  S.open = function () { api.open(); };
  return S;
}
var okAnswer = function (n, S) { S.session = true; return Promise.resolve({ data: { user: { id: 'u' }, session: {} }, error: null }); };
var usedAnswer = { data: { user: null, session: null }, error: { message: 'Token has expired or is invalid', code: 'otp_expired' } };

section('1. A second Verify tap or Enter after the code passed');
var A = page({ verify: function (n, S) { return n === 1 ? okAnswer(n, S) : Promise.resolve(usedAnswer); } });
A.tap(); settle();
check('the first Verify signs in once and routes on', A.verifies.length === 1 && A.routed === 1, [A.verifies.length, A.routed]);
check('Verify stays off while the console loads (it was switched back on before)', A.els.verifyBtn.disabled === true, [A.els.verifyBtn.disabled, A.els.verifyBtn.textContent]);
A.tap(); A.enter(); A.tap(); settle();
check('a second tap, Enter and another tap send no second verify', A.verifies.length === 1, A.verifies.length);
check('and show NO yellow error', A.els.otpErr.textContent === '', A.els.otpErr.textContent);
check('and do not route twice', A.routed === 1, A.routed);
A.els.verifyBtn.disabled = false; A.tap(); settle();
check('even if the button were switched back on, a used code is not sent again', A.verifies.length === 1 && A.els.otpErr.textContent === '', [A.verifies.length, A.els.otpErr.textContent]);

section('1b. verifyOtp errors but the session is there (the first call won the race)');
var B = page({ verify: function (n, S) { S.session = true; return Promise.resolve(usedAnswer); } });
B.tap(); settle();
check('no error text, and the console route runs', B.els.otpErr.textContent === '' && B.routed === 1, [B.els.otpErr.textContent, B.routed]);
check('and the same safety timer is set (the console may still not open)', B.timers.length === 1, B.timers.length);

section('1c. A session for ANOTHER number is not our sign-in (other tab, shared device)');
var B2 = page({ verify: function (n, S) { S.session = true; S.sessionPhone = '61400000001'; return Promise.resolve(usedAnswer); } });
B2.tap(); settle();
check('wrong code + someone else\'s session: the error still shows, nothing routed, Verify back on', B2.els.otpErr.textContent === ERR_NOMATCH && B2.routed === 0 && B2.els.verifyBtn.disabled === false, [B2.els.otpErr.textContent, B2.routed, B2.els.verifyBtn.disabled]);

section('1d. Verify stays off while the session is asked after a wrong code');
var H = page({ holdSession: true, verify: function () { return Promise.resolve(usedAnswer); } });
H.tap(); settle();
check('during the session check Verify is still off', H.els.verifyBtn.disabled === true && H.verifies.length === 1, [H.els.verifyBtn.disabled, H.verifies.length]);
H.tap(); H.enter(); settle();
check('a tap or Enter in that window sends no second verify', H.verifies.length === 1, H.verifies.length);
H.held.forEach(function (f) { f(); }); settle();
check('then the wrong code shows its error and Verify comes back', H.els.otpErr.textContent === ERR_NOMATCH && H.els.verifyBtn.disabled === false, [H.els.otpErr.textContent, H.els.verifyBtn.disabled]);

section('1e. The console never opens after a good code');
var T = page({ verify: okAnswer });
T.tap(); settle();
check('a safety timer is set once signed in', T.timers.length === 1 && T.timers[0].ms >= 5000 && T.timers[0].ms <= 15000, T.timers.map(function (t) { return t.ms; }));
T.session = false; T.timers[0].f(); settle();
check('no session for this number when it fires: Verify back on with the "did not go through" line', T.els.verifyBtn.disabled === false && T.els.otpErr.textContent === ERR_SIGNAL, [T.els.verifyBtn.disabled, T.els.otpErr.textContent]);
T.els.otpIn.value = '333333'; T.tap(); settle();
check('and Verify works again', T.verifies.length === 2, T.verifies.length);
var T2 = page({ verify: okAnswer });
T2.tap(); settle(); T2.timers[0].f(); settle();
check('a real session for this number when it fires: nothing changes', T2.els.otpErr.textContent === '' && T2.els.verifyBtn.disabled === true, [T2.els.otpErr.textContent, T2.els.verifyBtn.disabled]);
var T3 = page({ verify: okAnswer }); T3.session = false; T3.sessionPhone = '61400000001';
T3.tap(); settle(); T3.session = true; T3.timers[0].f(); settle();
check('another number\'s session when it fires counts as not signed in', T3.els.otpErr.textContent === ERR_SIGNAL, T3.els.otpErr.textContent);

section('1f. routeAfterAuth throws at once, after a good code');
var R = page({ verify: okAnswer, routeThrows: true });
R.tap(); settle();
check('the safety timer is armed even though routeAfterAuth threw', R.timers.length === 1 && R.timers[0].live, R.timers.length);
R.session = false; R.timers[0].f(); settle();
check('and gives Verify back with the message if no session is there', R.els.verifyBtn.disabled === false && R.els.otpErr.textContent === ERR_SIGNAL, [R.els.verifyBtn.disabled, R.els.otpErr.textContent]);

section('1g. Signing out and in again inside the 8 seconds');
var Q = page({ verify: okAnswer });
Q.tap(); settle(); Q.open();
check('opening the sign-in step cancels the safety timer', Q.timers.length === 1 && Q.timers[0].live === false, Q.timers);

section('2. Something throws after the session is saved');
var C = page({ verify: okAnswer, routeThrows: true });
C.tap(); settle();
check('"That did not go through" is NOT shown', C.els.otpErr.textContent === '', C.els.otpErr.textContent);
check('Verify is not re-enabled to send the used code again', C.els.verifyBtn.disabled === true, C.els.verifyBtn.disabled);

section('3. Genuine failures still say so');
var D = page({ verify: function () { return Promise.resolve(usedAnswer); } });
D.tap(); settle();
check('a wrong code with no session: "That code did not match..." and Verify back on', D.els.otpErr.textContent === ERR_NOMATCH && D.els.verifyBtn.disabled === false && D.els.verifyBtn.textContent === 'Verify' && D.routed === 0, [D.els.otpErr.textContent, D.els.verifyBtn.disabled, D.routed]);
var D2 = page({ verify: function () { return Promise.reject(new TypeError('offline')); } });
D2.tap(); settle();
check('no signal before sign-in: the signal message and Verify back on', D2.els.otpErr.textContent === ERR_SIGNAL && D2.els.verifyBtn.disabled === false && D2.routed === 0, [D2.els.otpErr.textContent, D2.els.verifyBtn.disabled]);
D.els.otpIn.value = '654321'; D.tap(); settle();
check('a wrong code can be tried again (nothing locked)', D.verifies.length === 2, D.verifies.length);

section('4. Opening the sign-in step again resets it');
var E = page({ verify: okAnswer });
E.tap(); settle(); E.tap(); settle();
check('signed in once: a second tap sent nothing', E.verifies.length === 1);
E.open(); E.els.otpIn.value = '222222'; E.tap(); settle();
check('after the sign-in step opens again (sign out, sign in) Verify works again', E.verifies.length === 2 && E.routed === 2, [E.verifies.length, E.routed]);
check('and Verify reads "Verify" and is enabled once the step opens', (function () { E.open(); return E.els.verifyBtn.disabled === false && E.els.verifyBtn.textContent === 'Verify'; })());

if (bad) throw new Error('sign-in yellow: ' + bad + ' of ' + ran + ' failed');
print(''); print('ALL ' + ran + ' CHECKS PASSED');
