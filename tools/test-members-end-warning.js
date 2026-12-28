/* MEMBERS DRAW: THE HEADER "END GAME" ASKS FIRST WHILE A WINNER IS UNPAID (Jobs row 889, INBOX 1433, touch run 2, 28 Dec 2026).

   Touch run 2 found one tap on the members console's header End game, with the winner card up and the member not yet
   paid, put the venue ads back on the TV with no warning. End game now asks first while anything is pending:

     winner unpaid (G.round)              "A winner has not been paid yet. End the game anyway?"
     draw waiting for the TV (G.tvWait)   "A draw is about to start. End the game anyway?"
     countdown on (CD, or G.cdWait)       "The draw countdown is still on. End the game anyway?"

   with Stay (the default: Enter and Escape answer it) and End anyway. With nothing pending one tap ends, as before.
   A click on End anyway inside 600 ms of the question opening is dropped (a double tap on End game never confirms).
   Review 28 Dec (M1, S1, S2): End anyway stops the countdown (the REAL vp-drawcount.js host clock, on a fake clock: at
   0:00 no draw runs) and calls off a draw still waiting for the TV; while the draw is spinning (server side, cannot be
   called back) End game only says "A draw is running." and ends nothing; the reason is read again at End anyway.

   RUNS the shipped endPending / endGameNow / endGameTap / endAskBounce, lifted out of the page by name, against a fake
   page: a fake vpAsk, a fake channel send, a fake clock. Run from the repo root:

     jsc tools/test-members-end-warning.js
     jsc tools/test-members-end-warning.js -- /path/to/other/host.html   (to prove it goes red)
*/
var PAGE = (typeof arguments !== 'undefined' && arguments.length) ? arguments[0] : 'venueplay/app/members/host.html';
var H = readFile(PAGE);
if (!H || H.length < 5000) throw new Error('could not read ' + PAGE);
var ran = 0, bad = 0;
function show(n, c, saw) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (c || saw === undefined ? '' : '   saw: ' + JSON.stringify(saw))); if (!c) bad++; }
function lift(name) {
  var i = H.indexOf('function ' + name + '(');
  if (i < 0) return null;
  var d = 0, k = H.indexOf('{', i);
  do { if (H[k] === '{') d++; else if (H[k] === '}') d--; k++; } while (d > 0 && k < H.length);
  return H.slice(i, k) + '\n';
}
var NAMES = ['endBlocked', 'endPending', 'endGameNow', 'endGameTap', 'endAskOrEnd', 'endAskBounce'];
var SRC = '', missing = [];
NAMES.forEach(function (n) { var s = lift(n); if (s) SRC += s; else missing.push(n); });
var bm = /var END_BOUNCE_MS=[^;]+;/.exec(H);
show('the page has endBlocked, endPending, endGameNow, endGameTap, endAskOrEnd and endAskBounce (the End game question), and END_BOUNCE_MS', !missing.length && !!bm, missing);

/* a fake page */
function Btn(id) { this.id = id; this.textContent = id === 'toAdsBtn' ? 'End game' : ''; this.disabled = false; }
var els = {};
function $(id) { if (!els[id]) els[id] = new Btn(id); return els[id]; }
var sent, asked, told, answer, timers, now, released, rendered, idled;
function reset() { sent = []; asked = []; told = []; answer = null; timers = []; now = 100000; released = 0; rendered = 0; idled = 0; els = {}; }
function fakeAsk(msg, opts) { var a = { msg: msg, opts: opts || {} }; asked.push(a); return { then: function (f) { a.f = f; return this; } }; }
function fakeTell(msg, opts) { var a = { msg: msg, opts: opts || {} }; told.push(a); return { then: function (f) { a.f = f; return this; } }; }
function answerLast(v) { var a = asked[asked.length - 1]; if (a && a.f) a.f(v); }
var env = null;
function build(G, CD) {
  if (missing.length || !bm) return null;
  var f = new Function('G', 'CD', '$', 'send', 'TVC', 'vpAsk', 'vpTell', 'renderCd', 'drawBtnIdle', 'setTimeout', 'Date', 'nice', 'document',
    bm[0] + '\nvar _endAskAt=0, _endAsking=false;\n' + SRC +
    'return { endPending:endPending, endBlocked:endBlocked, endGameTap:endGameTap, endAskBounce:endAskBounce, endGameNow:endGameNow, asking:function(){ return _endAsking; } };');
  return f(G, CD, $, function (m) { sent.push(m.t); }, { release: function () { released++; } }, fakeAsk, fakeTell,
    function () { rendered++; }, function () { idled++; },
    function (fn, ms) { timers.push({ fn: fn, ms: ms }); }, { now: function () { return now; } },
    function (n) { return String(n || ''); }, { getElementById: $ });
}
function ended() { return sent.indexOf('to_ads') >= 0; }
function noCD() { return { running: function () { return false; } }; }

print('\nnothing pending: one tap ends, as before');
reset();
env = build({ round: null, busy: false }, noCD());
if (env) {
  show('endPending() is "" when nothing is on', env.endPending() === '', env.endPending());
  env.endGameTap();
  show('one tap sends idle and to_ads, no question', ended() && sent.indexOf('idle') >= 0 && asked.length === 0, { sent: sent, asked: asked.length });
  show('the button says "Ads are back on" and the TV is released', $('toAdsBtn').textContent === 'Ads are back on' && released === 1, [$('toAdsBtn').textContent, released]);
  show('CD null (no countdown file) is nothing pending too', build({ round: null, busy: false }, null).endPending() === '');
}

print('\nwinner up and unpaid: End game asks, sends nothing');
reset();
var G1 = { round: { number: 107, name: 'Mia W' }, busy: false };
env = build(G1, noCD());
if (env) {
  env.endGameTap();
  var a = asked[0] || { msg: '', opts: {} };
  show('one tap opens the question', asked.length === 1, asked.length);
  show('nothing is sent to the TV while it is open', sent.length === 0 && released === 0, sent);
  show('heading: "A winner has not been paid yet. End the game anyway?"', a.msg.split('\n\n')[0] === 'A winner has not been paid yet. End the game anyway?', a.msg);
  show('the detail names the member (#107 Mia W)', /#107 Mia W/.test(a.msg), a.msg);
  show('the detail says they stay on this page to pay or roll over', /They stay on this page: you can still pay them or roll over\./.test(a.msg), a.msg);
  show('buttons: Stay and End anyway, Stay is the default (focusNo)', a.opts.no === 'Stay' && a.opts.yes === 'End anyway' && a.opts.focusNo === true, a.opts);
  show('no dashes, lowercase venueplay only', !/[–—]| - |VenuePlay|Venueplay/.test(a.msg), a.msg);
  env.endGameTap();
  show('a second tap while it is open does not ask twice', asked.length === 1, asked.length);
  answerLast(false);
  show('Stay: nothing sent, the button still says End game', sent.length === 0 && $('toAdsBtn').textContent === 'End game', [sent, $('toAdsBtn').textContent]);
  env.endGameTap();
  show('after Stay, End game asks again', asked.length === 2, asked.length);
  answerLast(true);
  show('End anyway: idle and to_ads go, the TV is released', ended() && released === 1, sent);
}

/* THE REAL CONSOLE CLOCK: venueplay/app/vp-drawcount.js VPDrawCount.host, loaded with a fake window whose setInterval and clock
   the test drives, so "0:00" is reached in a moment. onZero is the console's own draw (cdStartDraw on the page). */
var DC = readFile('venueplay/app/vp-drawcount.js');
var clock = 0, ivs = [];
var fakeWin = { performance: { now: function () { return clock; } }, setInterval: function (fn) { ivs.push(fn); return ivs.length; },
  clearInterval: function (id) { ivs[id - 1] = null; }, addEventListener: function () {}, removeEventListener: function () {} };
(new Function('window', DC))(fakeWin);
var zeros = 0, cdSent = [];
function realCD() { zeros = 0; cdSent = []; ivs = []; clock = 0;
  return fakeWin.VPDrawCount.host({ send: function (m) { cdSent.push(m.t); }, onZero: function () { zeros++; } }); }
function runClock(ms) { for (var t = 0; t < ms; t += 500) { clock += 500; ivs.forEach(function (fn) { if (fn) fn(); }); } }
show('CONTROL: the real console clock loads (VPDrawCount.host)', !!(fakeWin.VPDrawCount && fakeWin.VPDrawCount.host));

print('\na countdown on: End game asks, End anyway STOPS it (review M1: at 0:00 the console drew by itself)');
reset();
var cd = realCD();
cd.start(300);
show('CONTROL: the countdown is running', cd.running() === true);
var Gc = { round: null, busy: false };
env = build(Gc, cd);
if (env) {
  env.endGameTap();
  show('countdown on: "The draw countdown is still on. End the game anyway?", nothing sent', asked.length === 1 && asked[0].msg.split('\n\n')[0] === 'The draw countdown is still on. End the game anyway?' && !sent.length, asked[0] && asked[0].msg);
  show('the detail says End anyway stops the countdown, so no draw runs', asked[0] && /stops the countdown, so no draw runs/.test(asked[0].msg), asked[0] && asked[0].msg);
  now += 700; answerLast(true);
  show('End anyway ends: idle and to_ads go', ended(), sent);
  show('End anyway stops the countdown: CD.running() is false', cd.running() === false);
  show('stopped quietly (no count_off ahead of to_ads) and the countdown line repainted', cdSent.indexOf('count_off') < 0 && rendered > 0, [cdSent, rendered]);
  runClock(310000);
  show('past 0:00 the console draw (onZero) never fires', zeros === 0, zeros);
}
reset();
cd = realCD(); cd.start(60);
env = build({ round: null, busy: false }, cd);
if (env) {
  env.endGameTap(); answerLast(false); runClock(61000);
  show('CONTROL: Stay leaves the countdown on, and at 0:00 the draw runs as the host set it', zeros === 1 && !ended(), [zeros, sent]);
}
reset();
env = build({ round: null, busy: false, cdWait: true }, noCD());
if (env) {
  env.endGameTap();
  show('a countdown still waiting for the TV to come over (G.cdWait) asks the countdown question too', asked.length === 1 && asked[0].msg.split('\n\n')[0] === 'The draw countdown is still on. End the game anyway?', asked[0] && asked[0].msg);
}
reset();
var Gw = { round: null, busy: false, cdWait: true, endGen: 0 };
env = build(Gw, noCD());
if (env) {
  env.endGameNow($('toAdsBtn'));
  show('End anyway on a countdown waiting for the TV: cdWait cleared, endGen goes up (its TV callback then does not start it)', Gw.cdWait === false && Gw.endGen === 1, Gw);
}

print('\na draw waiting for the TV: End game asks, End anyway CALLS IT OFF (review S1 a)');
reset();
var Gt = { round: null, busy: true, tvWait: true, endGen: 4 };
env = build(Gt, noCD());
if (env) {
  env.endGameTap();
  show('"A draw is about to start. End the game anyway?", nothing sent', asked.length === 1 && asked[0].msg.split('\n\n')[0] === 'A draw is about to start. End the game anyway?' && !sent.length, asked[0] && asked[0].msg);
  show('the detail says End anyway calls the draw off', asked[0] && /calls the draw off/.test(asked[0].msg), asked[0] && asked[0].msg);
  now += 700; answerLast(true);
  show('End anyway ends: idle and to_ads go', ended(), sent);
  show('the draw is called off: busy and tvWait false, the Draw button idle, endGen 4 -> 5', Gt.busy === false && Gt.tvWait === false && idled === 1 && Gt.endGen === 5, [Gt, idled]);
}
var drawWait = /var gen=G\.endGen\|0;[^\n]*\n\s*G\.busy=true; G\.tvWait=true;[^\n]*\n\s*TVC\.whenShowing\(function\(\)\{ if\(\(G\.endGen\|0\)!==gen\) return; G\.tvWait=false; G\.busy=false;/.test(H);
show('startDraw: the TV wait reads endGen first, and its callback does nothing once End game has run (the draw never runs)', drawWait);
var cdWaitRe = /var gen=G\.endGen\|0;[^\n]*\n\s*if\(typeof TVC!=="undefined"\)\{ G\.cdWait=true; TVC\.whenShowing\(function\(\)\{ G\.cdWait=false; if\(\(G\.endGen\|0\)!==gen\) return; CD\.start\(secs\);/.test(H);
show('countdown start: the TV wait reads endGen first, and its callback does not start the clock once End game has run', cdWaitRe);

print('\na draw spinning (server side): End game does NOT offer to end, it says wait (review S1 b)');
reset();
var Gs = { round: null, busy: true, tvWait: false };
env = build(Gs, noCD());
if (env) {
  env.endGameTap();
  show('no End anyway question is asked', asked.length === 0, asked);
  show('it tells: "A draw is running." / wait for the number, then pay or roll over', told.length === 1 && told[0].msg === 'A draw is running.\n\nWait for the number, then pay or roll over before you end the game.', told);
  show('nothing is sent to the TV, the TV is not released', sent.length === 0 && released === 0, [sent, released]);
  env.endGameTap();
  show('a second tap while it is up does not tell twice', told.length === 1, told.length);
  if (told[0] && told[0].f) told[0].f(undefined);
  show('OK closes it, still nothing sent; End game can be tapped again', sent.length === 0 && env.asking() === false, [sent, env.asking()]);
}

print('\nthe reason is read again at End anyway (review S2)');
reset();
var G2 = { round: null, busy: false };
var on = true;
env = build(G2, { running: function () { return on; }, cancel: function () { on = false; } });
if (env) {
  env.endGameTap();
  show('CONTROL: the countdown question is open', asked.length === 1);
  on = false; G2.busy = true; G2.tvWait = false;   // under the question the clock hit 0:00 and the draw started
  now += 700; answerLast(true);
  show('End anyway after the draw started ends nothing', !ended() && sent.length === 0, sent);
  show('it says "A draw is running." instead', told.length === 1 && /^A draw is running\./.test(told[0].msg), told);
}
reset();
var G3 = { round: null, busy: false };
on = true;
env = build(G3, { running: function () { return on; }, cancel: function () { on = false; } });
if (env) {
  env.endGameTap();
  on = false; G3.round = { number: 107, name: 'Mia W' };   // ... and the number is up, unpaid
  now += 700; answerLast(true);
  show('End anyway after the winner came up asks again, about the winner, and ends nothing yet', asked.length === 2 && asked[1].msg.split('\n\n')[0] === 'A winner has not been paid yet. End the game anyway?' && !ended(), [asked.length, asked[1] && asked[1].msg, sent]);
  now += 700; answerLast(true);
  show('End anyway to that question ends', ended(), sent);
}
reset();
var G4 = { round: null, busy: false };
on = true;
env = build(G4, { running: function () { return on; }, cancel: function () { on = false; } });
if (env) {
  env.endGameTap(); on = false;   // the host stopped the countdown some other way under the question
  now += 700; answerLast(true);
  show('End anyway when nothing is pending any more just ends', ended() && asked.length === 1, [sent, asked.length]);
}

print('\na double tap never confirms (600 ms, the vp-tapguard rule)');
reset();
env = build({ round: { number: 107, name: 'Mia W' }, busy: false }, noCD());
if (env) {
  env.endGameTap();
  function click(id, at) { now = at; var e = { target: { id: id }, stopped: 0, prevented: 0, stopPropagation: function () { this.stopped++; }, stopImmediatePropagation: function () { this.stopped++; }, preventDefault: function () { this.prevented++; } }; env.endAskBounce(e); return e; }
  var e1 = click('vpAskGo', 100090);
  show('a click on End anyway 90 ms after the question opened is dropped', e1.stopped > 0 && e1.prevented > 0, e1);
  var e2 = click('vpAskGo', 100599);
  show('still dropped at 599 ms', e2.stopped > 0, e2);
  var e3 = click('vpAskGo', 100650);
  show('at 650 ms End anyway goes through', e3.stopped === 0 && e3.prevented === 0, e3);
  var e4 = click('vpAskCancel', 100050);
  show('Stay is never dropped', e4.stopped === 0, e4);
  answerLast(false);
  var e5 = click('vpAskGo', 100100);
  show('once the End game question is closed, another question\'s button is never touched', e5.stopped === 0, e5);
}

print('\nthe wiring');
show('End game\'s click runs endGameTap', /getElementById\("toAdsBtn"\)[\s\S]{0,200}addEventListener\("click",\s*endGameTap\)/.test(H));
show('the bounce listener is on the document, capture phase', /document\.addEventListener\("click",\s*endAskBounce,\s*true\)/.test(H));
show('END_BOUNCE_MS is 600', !!bm && /=\s*600\s*[,;]/.test(bm[0]), bm && bm[0]);

print(bad ? '\n' + bad + ' OF ' + ran + ' CHECKS FAILED' : '\nALL ' + ran + ' CHECKS PASSED');
if (bad) throw new Error(bad + ' failed');
