/* THE NEXT GAME ENDS LAST MUSICAL BINGO'S RESULT ON THE PHONE (Dean, q34, 17 Nov 2026; bingo's twin is
   tools/test-bingo-next-game-clears-win.js).

   After a musical bingo win the winner's phone kept YOU WON, and everyone else's "Not this time", right through
   the raffle and the members draw that followed: those consoles talk on their own channel and VPFollow never moves
   a phone to a game with no player page. Now, while a result is up, every 30 s the phone asks /play/live and a game
   of any other format running at the venue ends it and puts the phone on the lobby.

   This RUNS the real askLive, anotherGameOn, endLastResult and nextGameCheck lifted out of
   venueplay/app/musical/play.html, with fetch and the screen faked, and asserts:
     - a raffle, a members draw, trivia or a bingo game running: the result clears, last game's card goes, the screen re-routes;
     - musical bingo still on, nothing live, format "" (cannot tell), the Worker away: the result stays;
     - a phone with no result up never asks; the demo never asks;
     - the answer arriving after the result already went (a new round) changes nothing;
     - the check is on a 30 s timer.

   Run from the repo root:  jsc tools/test-musical-next-game-clears-win.js
*/
var PLAY = readFile('venueplay/app/musical/play.html');
function lift(name) {
  var i = PLAY.indexOf('  function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' in musical/play.html - a test that cannot find its subject cannot fail');
  var d = 0, k = PLAY.indexOf('{', i);
  do { if (PLAY[k] === '{') d++; else if (PLAY[k] === '}') d--; k++; } while (d > 0 && k < PLAY.length);
  return PLAY.slice(i, k) + '\n';
}
var SRC = ['askLive', 'anotherGameOn', 'endLastResult', 'nextGameCheck'].map(lift).join('\n');

var ran = 0, bad = 0;
function show(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (extra ? '   -> ' + extra : '')); if (!c) bad++; }

function phone(o) {
  var P = { room: 'ABCDEF', won: !!o.won, ended: !!o.ended, claimPending: false, split: !!o.won, noWinner: false,
            active: true, cells: [{ song_id: 1 }], cardNo: 17 };
  var asked = [], routes = 0, answer = o.answer, timerCleared = 0;
  var location = { search: o.search || '' };
  var VP_GAME_API = 'https://game.example';
  var _endLeaveT = o.leaveT ? 42 : null;
  function clearTimeout(t) { if (t === 42) timerCleared++; }
  function fetch(url) {
    asked.push(url);
    if (answer === 'down') return Promise.reject(new Error('Failed to fetch'));
    if (answer === '500') return Promise.resolve({ ok: false, json: function () { return Promise.resolve({}); } });
    return Promise.resolve({ ok: true, json: function () { return Promise.resolve(answer || null); } });
  }
  function route() { routes++; }
  eval(SRC);
  return { P: P, check: nextGameCheck, on: anotherGameOn, asked: asked, routes: function () { return routes; },
           leave: function () { return timerCleared; } };
}
async function flush() { for (var i = 0; i < 20; i++) await null; }

(async function () {
  print('== 1. which /play/live answers are "another game" ==');
  var f = phone({}).on;
  show('a raffle running is another game', f({ live: true, format: 'raffle' }) === true);
  show('a members draw running is another game', f({ live: true, format: 'members' }) === true && f({ live: true, format: 'members_draw' }) === true);
  show('trivia and a bingo game are other games', f({ live: true, format: 'trivia' }) === true && f({ live: true, format: 'bingo90' }) === true);
  show('musical bingo itself is not', f({ live: true, format: 'musical_bingo' }) === false && f({ live: true, format: 'Musical' }) === false);
  show('format "" (a bingo lobby or a musical night with no lobby note: cannot tell) is not', f({ live: true, format: '' }) === false && f({ live: true }) === false);
  show('nothing live, no answer, or a venue that does not exist is not', f({ live: false, format: 'raffle' }) === false && f(null) === false && f({ exists: false }) === false);

  print('\n== 2. the winner\'s phone ==');
  var w = phone({ won: true, leaveT: true, answer: { exists: true, live: true, format: 'raffle', join_code: 'ABCDEF' } });
  w.check(); await flush();
  show('YOU WON is up and a raffle starts: asks /play/live for this room, not fresh', w.asked.length === 1 && /\/play\/live\?code=ABCDEF$/.test(w.asked[0]), w.asked.join());
  show('and YOU WON clears', w.P.won === false && w.P.ended === false && w.P.split === false && w.P.claimPending === false, JSON.stringify(w.P));
  show('last game\'s card goes too, so the phone lands on the lobby, not the old card', w.P.active === false && w.P.cells === null);
  show('the End game 20 s timer is dropped (it would re-route later for nothing)', w.leave() === 1);
  show('the screen re-routes off YOU WON', w.routes() === 1, w.routes());

  var m = phone({ won: true, answer: { live: true, format: 'members' } });
  m.check(); await flush();
  show('a members draw starting clears YOU WON too', m.P.won === false && m.routes() === 1);

  var s = phone({ won: true, answer: { live: true, format: 'musical_bingo' } });
  s.check(); await flush();
  show('musical bingo still on: YOU WON stays (the winner is on the way to the host)', s.P.won === true && s.routes() === 0 && s.P.cells !== null, JSON.stringify(s.P));
  var e = phone({ won: true, answer: { live: true, format: '' } });
  e.check(); await flush();
  show('format "": YOU WON stays', e.P.won === true && e.routes() === 0);
  var n = phone({ won: true, answer: { exists: true, live: false } });
  n.check(); await flush();
  show('nothing live at all: YOU WON stays', n.P.won === true && n.routes() === 0);
  var d = phone({ won: true, answer: 'down' });
  d.check(); await flush();
  show('the Worker away: YOU WON stays and nothing throws', d.P.won === true && d.routes() === 0);
  var x = phone({ won: true, answer: '500' });
  x.check(); await flush();
  show('the Worker answering an error: YOU WON stays', x.P.won === true && x.routes() === 0);

  print('\n== 3. everyone else ("Not this time") ==');
  var l = phone({ ended: true, answer: { live: true, format: 'raffle' } });
  l.check(); await flush();
  show('"Not this time" clears when the raffle starts', l.P.ended === false && l.routes() === 1, JSON.stringify(l.P));
  var t = phone({ ended: true, answer: { live: true, format: 'trivia' } });
  t.check(); await flush();
  show('and when trivia is on', t.P.ended === false);

  print('\n== 4. it never asks when it should not ==');
  var idle = phone({ answer: { live: true, format: 'raffle' } });
  idle.check(); await flush();
  show('a phone on its card (no result up) never asks', idle.asked.length === 0 && idle.routes() === 0, idle.asked.join());
  var demo = phone({ won: true, search: '?demo=1', answer: { live: true, format: 'raffle' } });
  demo.check(); await flush();
  show('the sales-page demo never asks', demo.asked.length === 0 && demo.P.won === true);
  var late = phone({ won: true, answer: { live: true, format: 'raffle' } });
  late.check(); late.P.won = false; await flush();
  show('an answer that lands after the result already went (a new round) changes nothing', late.routes() === 0 && late.P.cells !== null, late.routes());

  print('\n== 5. the timer ==');
  show('nextGameCheck runs every 30 s, outside any function that might not be called',
       /\n  setInterval\(nextGameCheck, 30000\);\n/.test(PLAY));

  print('');
  print(bad ? (bad + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
  if (bad) throw new Error(bad + ' failed');
})().catch(function (e) { print('FAIL ' + e); throw e; });
