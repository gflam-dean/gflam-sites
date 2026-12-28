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
var cdWaitRe = /var gen=G\.endGen\|0;[^\n]*\n\s*if\(typeof TVC!=="undefined"\)\{ G\.cdWait=true; TVC\.whenShowing\(function\(\)\{ if\(\(G\.endGen\|0\)!==gen\) return; G\.cdWait=false; CD\.start\(secs\);/.test(H);
show('countdown start: the TV wait reads endGen first, and its callback checks it before touching cdWait or starting the clock', cdWaitRe);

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

/* THE GATE (review 28 Dec delta, S1): a Draw tap, and the countdown at 0:00 (cdStartDraw clicks Draw), goes through
   VPGaming.gateFor, which re-reads the venue over the network before startDraw runs. RUNS the shipped gatedDraw with a
   fake gate the test answers by hand (or never answers, or throws), a fake startDraw and a fake clock. */
var gdSrc = lift('gatedDraw'), gwm = /var GATE_WAIT_MS=(\d+);/.exec(H);
show('the page has gatedDraw (the Draw tap through the rules gate) and GATE_WAIT_MS', !!gdSrc && !!gwm, [!!gdSrc, gwm && gwm[0]]);
var gates, draws, tmrs;
function buildG(G, CD, gateMode) {
  if (missing.length || !bm || !gdSrc || !gwm) return null;
  gates = []; draws = 0; tmrs = [];
  var win = { VPGaming: { gateFor: function (fmt, go, opts) { if (gateMode === 'throw') throw new Error('gate broke'); if (gateMode === 'now') { go(); return; } gates.push({ fmt: fmt, go: go, opts: opts }); } } };
  var f = new Function('G', 'CD', '$', 'send', 'TVC', 'vpAsk', 'vpTell', 'renderCd', 'drawBtnIdle', 'setTimeout', 'clearTimeout', 'Date', 'nice', 'document', 'window', 'VPGaming', 'startDraw',
    bm[0] + '\nvar _endAskAt=0, _endAsking=false;\n' + gwm[0] + '\n' + SRC + gdSrc +
    'return { endPending:endPending, endGameTap:endGameTap, endGameNow:endGameNow, gatedDraw:gatedDraw };');
  return f(G, CD, $, function (m) { sent.push(m.t); }, { release: function () { released++; } }, fakeAsk, fakeTell,
    function () { rendered++; }, function () { idled++; },
    function (fn, ms) { var t = { fn: fn, ms: ms, off: false }; tmrs.push(t); return tmrs.length; },
    function (id) { if (id && tmrs[id - 1]) tmrs[id - 1].off = true; }, { now: function () { return now; } },
    function (n) { return String(n || ''); }, { getElementById: $ }, win, win.VPGaming, function () { draws++; });
}
function fireTimers() { tmrs.forEach(function (t) { if (!t.off) { t.off = true; t.fn(); } }); }

print('\nthe Draw tap while the venue is re-read (review delta S1)');
reset();
var Gg = { round: null, busy: false, endGen: 0 };
env = buildG(Gg, noCD());
if (env) {
  env.gatedDraw({ waitRecord: true, freeEntry: true });
  show('CONTROL: the tap goes to the members gate with the same options as before (waitRecord, freeEntry)', gates.length === 1 && gates[0].fmt === 'members' && gates[0].opts.waitRecord === true && gates[0].opts.freeEntry === true, gates);
  show('while the gate is out the draw is "about to start" (G.gateWait)', Gg.gateWait === true && /^A draw is about to start\./.test(env.endPending()), [Gg.gateWait, env.endPending()]);
  env.endGameTap();
  show('End game in that gap asks "A draw is about to start. End the game anyway?", nothing sent', asked.length === 1 && asked[0].msg.split('\n\n')[0] === 'A draw is about to start. End the game anyway?' && !sent.length, [asked.length, sent]);
  now += 700; answerLast(true);
  show('End anyway ends and clears the flag', ended() && Gg.gateWait === false, [sent, Gg.gateWait]);
  gates[0].go();
  show('the gate then comes back: startDraw does NOT run (the draw is called off)', draws === 0, draws);
}
reset();
Gg = { round: null, busy: false, endGen: 0 };
env = buildG(Gg, noCD());
if (env) {
  env.gatedDraw({ waitRecord: true, freeEntry: true }); gates[0].go();
  show('CONTROL: with no End game the gate coming back runs startDraw once, and the flag is cleared', draws === 1 && Gg.gateWait === false, [draws, Gg.gateWait]);
  show('and its timeout timer is cancelled', tmrs.length === 1 && tmrs[0].off === true, tmrs);
}
reset();
Gg = { round: null, busy: false, endGen: 0 };
env = buildG(Gg, noCD());
if (env) {
  env.gatedDraw({ waitRecord: true, freeEntry: true });
  show('the gate that never calls back (venue switched off, rules closed) has a timer, at most 30 s', tmrs.length === 1 && tmrs[0].ms > 0 && tmrs[0].ms <= 30000, tmrs[0] && tmrs[0].ms);
  fireTimers();
  show('when it fires the flag is cleared, never stuck', Gg.gateWait === false, Gg.gateWait);
  env.endGameTap();
  show('so End game then ends with one tap again (no stuck "about to start" question)', ended() && asked.length === 0, [sent, asked.length]);
}
reset();
Gg = { round: null, busy: false, endGen: 0 };
env = buildG(Gg, noCD(), 'throw');
if (env) {
  var threw = null; try { env.gatedDraw({ waitRecord: true, freeEntry: true }); } catch (e) { threw = e; }
  show('a gate that throws: the error still comes out (as before) and the flag is cleared, the timer cancelled', !!threw && Gg.gateWait === false && tmrs.every(function (t) { return t.off; }), [String(threw), Gg.gateWait]);
}
reset();
Gg = { round: null, busy: false, endGen: 0 };
env = buildG(Gg, noCD());
if (env) {
  env.gatedDraw({}); env.gatedDraw({});
  tmrs[0].off = true; tmrs[0].fn();
  show('a second tap owns the flag: the first tap\'s timer does not clear it', Gg.gateWait === true, Gg.gateWait);
  gates[0].go();
  show('the first tap\'s gate going on to the draw clears it (the rules may have dropped the second tap: its gate never comes back)', Gg.gateWait === false && draws === 1, [Gg.gateWait, draws]);
  gates[1].go();
  show('the second tap\'s gate leaves it clear', Gg.gateWait === false, Gg.gateWait);
}
reset();
Gg = { round: null, busy: false, endGen: 0 };
env = buildG(Gg, noCD());
if (env) {
  env.gatedDraw({}); Gg.endGen = 1; Gg.gateWait = false;   // End anyway, then the next game's Draw while the old gate is still out
  env.gatedDraw({}); gates[0].go();
  show('a gate End game called off leaves the NEW tap\'s flag on, and draws nothing', Gg.gateWait === true && draws === 0, [Gg.gateWait, draws]);
}
reset();
Gg = { round: null, busy: false, endGen: 0 };
env = buildG(Gg, noCD(), 'now');
if (env) {
  env.gatedDraw({});
  show('a gate that calls back at once (rules already accepted) leaves the flag clear, not stuck for 20 s', draws === 1 && Gg.gateWait === false && tmrs.every(function (t) { return t.off; }), [draws, Gg.gateWait]);
}
reset();
var G5 = { round: null, busy: false, endGen: 0 }, on5 = true;
env = buildG(G5, { running: function () { return on5; }, cancel: function () { on5 = false; } });
if (env) {
  env.endGameTap();
  show('CONTROL: the countdown question is open (scenario A)', asked.length === 1 && /^The draw countdown/.test(asked[0].msg));
  on5 = false; env.gatedDraw({ waitRecord: true, freeEntry: true });   // 0:00 behind the question: cdStartDraw clicks Draw
  now += 700; answerLast(true);
  show('End anyway after 0:00, venue still being re-read: asks again, about the draw, ends nothing yet', asked.length === 2 && asked[1].msg.split('\n\n')[0] === 'A draw is about to start. End the game anyway?' && !ended(), [asked.length, asked[1] && asked[1].msg, sent]);
  now += 700; answerLast(true);
  gates[0].go();
  show('End anyway to that ends, and the draw does not run when the gate comes back', ended() && draws === 0, [sent, draws]);
}
show('the Draw button runs gatedDraw, and the countdown at 0:00 clicks the Draw button', /\$\("drawBtn"\)\.addEventListener\("click", function\(\)\{ gatedDraw\(\{ waitRecord:true, freeEntry:true \}\); \}\);/.test(H) && /function cdStartDraw\(\)\{[^}]*\$\("drawBtn"\)\.click\(\)/.test(H));
show('the 428 rules-again path goes through gatedDraw too', /function rulesAgain\(e\)\{[^}]*gatedDraw\(\{ force:true, waitRecord:true, freeEntry:true \}\)/.test(H));

/* A DIFFERENT DRAW PICKED WHILE ONE WAITS (review delta S2): RUNS the page's own Which draw change handler. */
var dsi = H.indexOf('$("drawSel").addEventListener("change", function(){'), dsSrc = null;
if (dsi >= 0) { var dk = H.indexOf('{', dsi), dd = 0; do { if (H[dk] === '{') dd++; else if (H[dk] === '}') dd--; dk++; } while (dd > 0 && dk < H.length); dsSrc = H.slice(H.indexOf('function', dsi), dk); }
show('the page has the Which draw change handler', !!dsSrc);
function runSel(G) {
  var c = { hostError: 0, cleared: 0, idle: 0, rcd: 0 };
  var f = new Function('G', 'hostError', 'clearTimers', 'hideWinnerCard', 'drawBtnIdle', 'renderStats', 'renderMembers', 'renderSettings', 'renderDrawChips', 'sendIdle', 'queueMembersPrefs', 'renderCd',
    'return (' + dsSrc + ');')(G, function () { c.hostError++; }, function () { c.cleared++; }, function () {}, function () { c.idle++; },
    function () {}, function () {}, function () {}, function () {}, function () {}, function () {}, function () { c.rcd++; });
  f.call({ value: 'D2' }); return c;
}
print('\npicking a different draw while one waits (review delta S2)');
if (dsSrc) {
  var Gd = { round: null, busy: true, tvWait: true, endGen: 3, currentDrawId: 'D1' };
  runSel(Gd);
  show('draw waiting for the TV, new draw picked: the waiting draw is called off (endGen 3 -> 4), tvWait and busy cleared', Gd.endGen === 4 && Gd.tvWait === false && Gd.busy === false && Gd.currentDrawId === 'D2', Gd);
  var Gc2 = { round: null, busy: false, cdWait: true, endGen: 0, currentDrawId: 'D1' }, c2 = runSel(Gc2);
  show('countdown waiting for the TV, new draw picked: it is called off (endGen goes up, cdWait cleared, the countdown line repainted)', Gc2.endGen === 1 && Gc2.cdWait === false && c2.rcd === 1, [Gc2, c2]);
  var Gq = { round: null, busy: false, gateWait: true, endGen: 7, currentDrawId: 'D1' };
  runSel(Gq);
  show('draw in the rules gate, new draw picked: called off too (endGen 7 -> 8, gateWait cleared)', Gq.endGen === 8 && Gq.gateWait === false, Gq);
  var Gn = { round: null, busy: false, endGen: 2, currentDrawId: 'D1' };
  runSel(Gn);
  show('CONTROL: nothing waiting, a new draw is just picked (endGen unchanged)', Gn.endGen === 2 && Gn.currentDrawId === 'D2', Gn);
}

/* NIT 1: an old countdown wait's TV answer must not clear a NEW countdown wait's flag. RUNS the page's #cdMins handler. */
var cmi = H.indexOf('$("cdMins").addEventListener("click", function(e){'), cmSrc = null;
if (cmi >= 0) { var ck = H.indexOf('{', cmi), cdd = 0; do { if (H[ck] === '{') cdd++; else if (H[ck] === '}') cdd--; ck++; } while (cdd > 0 && ck < H.length); cmSrc = H.slice(H.indexOf('function', cmi), ck); }
show('the page has the countdown start handler (#cdMins)', !!cmSrc);
print('\nan old countdown wait never clears a new one (review delta NIT 1)');
if (cmSrc) {
  var waits = [], starts = [], Gm = { round: null, busy: false, endGen: 0 };
  var fakeCD = { start: function (s) { starts.push(s); }, running: function () { return false; } };
  var hnd = new Function('G', 'CD', 'TVC', 'renderCd', 'return (' + cmSrc + ');')(Gm, fakeCD, { whenShowing: function (fn) { waits.push(fn); } }, function () {});
  var tap = { target: { closest: function () { return { getAttribute: function () { return '120'; } }; } } };
  hnd(tap);
  show('CONTROL: a countdown tap waits for the TV (cdWait)', Gm.cdWait === true && waits.length === 1);
  Gm.endGen++; Gm.cdWait = false;   // End anyway (endGameNow)
  hnd(tap);
  show('CONTROL: a new countdown tap waits again', Gm.cdWait === true && waits.length === 2);
  waits[0]();
  show('the OLD wait coming back leaves the new wait\'s flag on (End game still asks), and does not start the clock', Gm.cdWait === true && starts.length === 0, [Gm.cdWait, starts]);
  waits[1]();
  show('the new wait coming back starts the clock and clears the flag', Gm.cdWait === false && starts.length === 1 && starts[0] === 120, [Gm.cdWait, starts]);
}

print('\nthe wiring');
show('End game\'s click runs endGameTap', /getElementById\("toAdsBtn"\)[\s\S]{0,200}addEventListener\("click",\s*endGameTap\)/.test(H));
show('the bounce listener is on the document, capture phase', /document\.addEventListener\("click",\s*endAskBounce,\s*true\)/.test(H));
show('END_BOUNCE_MS is 600', !!bm && /=\s*600\s*[,;]/.test(bm[0]), bm && bm[0]);

print(bad ? '\n' + bad + ' OF ' + ran + ' CHECKS FAILED' : '\nALL ' + ran + ' CHECKS PASSED');
if (bad) throw new Error(bad + ' failed');
