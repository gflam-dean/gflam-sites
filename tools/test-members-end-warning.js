/* MEMBERS DRAW: THE HEADER "END GAME" ASKS FIRST WHILE A WINNER IS UNPAID (Jobs row 889, INBOX 1433, touch run 2, 28 Dec 2026).

   Touch run 2 found one tap on the members console's header End game, with the winner card up and the member not yet
   paid, put the venue ads back on the TV with no warning. End game now asks first while anything is pending:

     winner unpaid (G.round)   "A winner has not been paid yet. End the game anyway?"
     draw running (G.busy)     "A draw is still running. End the game anyway?"
     countdown on (CD)         "The draw countdown is still on. End the game anyway?"

   with Stay (the default: Enter and Escape answer it) and End anyway. With nothing pending one tap ends, as before.
   A click on End anyway inside 600 ms of the question opening is dropped (a double tap on End game never confirms).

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
var NAMES = ['endPending', 'endGameNow', 'endGameTap', 'endAskBounce'];
var SRC = '', missing = [];
NAMES.forEach(function (n) { var s = lift(n); if (s) SRC += s; else missing.push(n); });
var bm = /var END_BOUNCE_MS=[^;]+;/.exec(H);
show('the page has endPending, endGameNow, endGameTap and endAskBounce (the End game question), and END_BOUNCE_MS', !missing.length && !!bm, missing);

/* a fake page */
function Btn(id) { this.id = id; this.textContent = id === 'toAdsBtn' ? 'End game' : ''; this.disabled = false; }
var els = {};
function $(id) { if (!els[id]) els[id] = new Btn(id); return els[id]; }
var sent, asked, answer, timers, now, released;
function reset() { sent = []; asked = []; answer = null; timers = []; now = 100000; released = 0; els = {}; }
function fakeAsk(msg, opts) { var a = { msg: msg, opts: opts || {} }; asked.push(a); return { then: function (f) { a.f = f; return this; } }; }
function answerLast(v) { var a = asked[asked.length - 1]; if (a && a.f) a.f(v); }
var env = null;
function build(G, CD) {
  if (missing.length || !bm) return null;
  var f = new Function('G', 'CD', '$', 'send', 'TVC', 'vpAsk', 'setTimeout', 'Date', 'nice', 'document',
    bm[0] + '\nvar _endAskAt=0, _endAsking=false;\n' + SRC +
    'return { endPending:endPending, endGameTap:endGameTap, endAskBounce:endAskBounce, endGameNow:endGameNow };');
  return f(G, CD, $, function (m) { sent.push(m.t); }, { release: function () { released++; } }, fakeAsk,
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

print('\na draw running / a countdown on: End game asks too');
reset();
env = build({ round: null, busy: true }, noCD());
if (env) {
  env.endGameTap();
  show('draw running: "A draw is still running. End the game anyway?", nothing sent', asked.length === 1 && asked[0].msg.split('\n\n')[0] === 'A draw is still running. End the game anyway?' && !sent.length, asked[0] && asked[0].msg);
}
reset();
env = build({ round: null, busy: false }, { running: function () { return true; } });
if (env) {
  env.endGameTap();
  show('countdown on: "The draw countdown is still on. End the game anyway?", nothing sent', asked.length === 1 && asked[0].msg.split('\n\n')[0] === 'The draw countdown is still on. End the game anyway?' && !sent.length, asked[0] && asked[0].msg);
  answerLast(true);
  show('End anyway ends', ended(), sent);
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
