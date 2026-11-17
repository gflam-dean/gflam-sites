/* THE NEXT GAME ENDS LAST BINGO'S RESULT ON THE PHONE (Dean, q34, 17 Nov 2026).

   After a bingo win the winner's phone kept YOU WON, and everyone else's "Sit tight", right through the raffle and
   the members draw that followed. Those consoles talk on their own channel, so the bingo phone never hears their
   mode message; only the ten minute sweep ever cleared it. Now, while a result is up, the sweep asks /play/live and a
   game of any other format running at the venue ends it.

   This RUNS the real anotherGameOn, endLastResult, nextGameCheck and doneSweep lifted out of venueplay/play.html,
   with /play/live, the clock and the screen faked, and asserts:
     - a raffle or a members draw running: YOU WON (and "Sit tight") clears, the saved win is dropped, the screen re-routes;
     - the same bingo game still on (format "" or bingo90), or nothing live, or the Worker away: the result stays;
     - trivia or musical bingo on: cleared too (as their own mode message already does);
     - a phone with no result up never asks; the demo never asks;
     - the answer arriving after the result already went (a new round) changes nothing.

   Run from the repo root:  jsc tools/test-bingo-next-game-clears-win.js
*/
var PLAY = readFile('venueplay/play.html');
function lift(name) {
  var i = PLAY.indexOf('  function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' in play.html - a test that cannot find its subject cannot fail');
  var d = 0, k = PLAY.indexOf('{', i);
  do { if (PLAY[k] === '{') d++; else if (PLAY[k] === '}') d--; k++; } while (d > 0 && k < PLAY.length);
  return PLAY.slice(i, k) + '\n';
}
var SRC = 'var DONE_SHOW_MS=' + ((PLAY.match(/var DONE_SHOW_MS = ([^;]+);/) || [0, 'NaN'])[1]) + ';\n' +
  ['anotherGameOn', 'endLastResult', 'nextGameCheck', 'doneSweep'].map(lift).join('\n');

var ran = 0, bad = 0;
function show(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (extra ? '   -> ' + extra : '')); if (!c) bad++; }

function phone(o) {
  var P = { room: 'ABCDEF', won: !!o.won, ended: !!o.ended, doneAt: o.doneAt || 0, claimPending: false, wonCardNo: o.won ? 433 : 0,
            shared: false, sharedWith: [], lostBy: o.ended ? 'Ann' : '', active: true, cards: [{ cardNo: 433 }], called: [1, 2] };
  var asked = [], routes = 0, cleared = [], answer = o.answer, clock = o.now || 1000000;
  var location = { search: o.search || '' };
  var Date = { now: function () { return clock; } };
  function askLive(code, fresh) {
    asked.push(code + (fresh ? ' fresh' : ''));
    if (answer === 'down') return Promise.reject(new Error('Failed to fetch'));
    return Promise.resolve(answer || null);
  }
  function clearWin(room) { cleared.push('win:' + room); }
  function clearStage(room) { cleared.push('stage:' + room); }
  function setHeaderBall() {}
  function route() { routes++; }
  var VP_LOOK_NOW = null;
  eval(SRC);
  return { P: P, sweep: doneSweep, on: anotherGameOn, asked: asked, cleared: cleared, routes: function () { return routes; } };
}
async function flush() { for (var i = 0; i < 20; i++) await null; }

(async function () {
  print('== 1. which /play/live answers are "another game" ==');
  var f = phone({}).on;
  show('a raffle running is another game', f({ live: true, format: 'raffle' }) === true);
  show('a members draw running is another game', f({ live: true, format: 'members' }) === true && f({ live: true, format: 'members_draw' }) === true);
  show('trivia and musical bingo are other games (musical_bingo is not bingo)', f({ live: true, format: 'trivia' }) === true && f({ live: true, format: 'musical_bingo' }) === true);
  show('the bingo session itself ("" or bingo90) is not', f({ live: true, format: '' }) === false && f({ live: true, format: 'bingo90' }) === false && f({ live: true }) === false);
  show('nothing live, no answer, or a venue that does not exist is not', f({ live: false, format: 'raffle' }) === false && f(null) === false && f({ exists: false }) === false);

  print('\n== 2. the winner\'s phone ==');
  var w = phone({ won: true, answer: { exists: true, live: true, format: 'raffle', join_code: 'XYZ123' } });
  w.sweep(); await flush();
  show('YOU WON is up and a raffle starts: the sweep asks /play/live for this room (the kept copy, not fresh)', w.asked.join() === 'ABCDEF', w.asked.join());
  show('and YOU WON clears', w.P.won === false && w.P.ended === false && w.P.wonCardNo === 0, JSON.stringify(w.P));
  show('the saved win and the line wins are dropped, so a reload does not bring it back', w.cleared.indexOf('win:ABCDEF') >= 0 && w.cleared.indexOf('stage:ABCDEF') >= 0, w.cleared.join());
  show('the screen re-routes off YOU WON', w.routes() === 1, w.routes());

  var m = phone({ won: true, answer: { live: true, format: 'members' } });
  m.sweep(); await flush();
  show('a members draw starting clears YOU WON too', m.P.won === false && m.routes() === 1);

  var b = phone({ won: true, answer: { live: true, format: 'bingo90' } });
  b.sweep(); await flush();
  show('the bingo game still on: YOU WON stays (the winner is on the way to the host)', b.P.won === true && b.routes() === 0 && b.cleared.length === 0, JSON.stringify(b.P));
  var e = phone({ won: true, answer: { live: true, format: '' } });
  e.sweep(); await flush();
  show('a bingo session between rounds (format ""): YOU WON stays', e.P.won === true && e.routes() === 0);
  var n = phone({ won: true, answer: { exists: true, live: false } });
  n.sweep(); await flush();
  show('nothing live at all: YOU WON stays (the ten minutes still apply)', n.P.won === true && n.routes() === 0);
  var d = phone({ won: true, answer: 'down' });
  d.sweep(); await flush();
  show('the Worker away: YOU WON stays and nothing throws', d.P.won === true && d.routes() === 0);

  print('\n== 3. everyone else ("Sit tight") ==');
  var l = phone({ ended: true, answer: { live: true, format: 'raffle' } });
  l.sweep(); await flush();
  show('"Sit tight" clears when the raffle starts', l.P.ended === false && l.P.lostBy === '' && l.routes() === 1, JSON.stringify(l.P));
  var t = phone({ ended: true, answer: { live: true, format: 'trivia' } });
  t.sweep(); await flush();
  show('and when trivia is on', t.P.ended === false);

  print('\n== 4. it never asks when it should not ==');
  var idle = phone({ answer: { live: true, format: 'raffle' } });
  idle.sweep(); await flush();
  show('a phone on its ticket (no result up) never asks', idle.asked.length === 0 && idle.routes() === 0, idle.asked.join());
  var demo = phone({ won: true, search: '?demo=1', answer: { live: true, format: 'raffle' } });
  demo.sweep(); await flush();
  show('the sales-page demo never asks', demo.asked.length === 0 && demo.P.won === true);
  var late = phone({ won: true, answer: { live: true, format: 'raffle' } });
  late.sweep(); late.P.won = false; await flush();
  show('an answer that lands after the result already went (a new round) changes nothing', late.routes() === 0 && late.cleared.length === 0, late.routes());

  print('\n== 5. the ten minute rule still stands ==');
  var ten = phone({ won: true, doneAt: 1000000 - 10 * 60 * 1000 - 1, answer: { live: true, format: 'bingo90' } });
  ten.sweep(); await flush();
  show('ten minutes on YOU WON with bingo still on: cleared by the old rule', ten.P.won === false && ten.routes() >= 1);

  print('');
  print(bad ? (bad + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
  if (bad) throw new Error(bad + ' failed');
})().catch(function (e) { print('FAIL ' + e); throw e; });
