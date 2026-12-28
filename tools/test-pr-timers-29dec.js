/* PUNTERS RECKON: OLD SCORES OVER A LIVE BOARD, AND A NEW GAME ON A DEAD BOARD (audit G round 1, P1 and P2, 29 Dec 2026;
   builds/audit-28dec/G-games-rig-r1.md).

   P1. "End this board now", then "Next board" inside 7 seconds: the last board's scores timer (prBoardT) was still
       running and put "after round 5" over round 6 on the TV, where it stayed.
   P2. "Finish" with a board up ended the board in memory and never saved it, so the next game at the same night loaded
       the dead board: "about 0s left", nothing on the TV or the phones, and it never ended by itself.

   This RUNS the console's own prPutUp, prEnd, endRound, startPR and savePR (lifted out of trivia/host.html) with the REAL
   referee (pr-game.js), a fake clock and a fake tablet store. Run from the repo root:  jsc tools/test-pr-timers-29dec.js */
var HOST = readFile('venueplay/app/trivia/host.html');
var ran = 0, bad = 0;
function ok(n, c, saw) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (saw !== undefined && !c ? '   saw: ' + JSON.stringify(saw) : '')); if (!c) bad++; }
function lift(name) {
  var i = HOST.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' in trivia/host.html - a test that cannot find its subject cannot fail');
  var d = 0, k = HOST.indexOf('{', i);
  do { if (HOST[k] === '{') d++; else if (HOST[k] === '}') d--; k++; } while (d > 0 && k < HOST.length);
  return HOST.slice(i, k) + '\n';
}
var win = { crypto: { getRandomValues: function (a) { a[0] = 0; return a; } } };
['ta-match.js', 'pr-game.js'].forEach(function (f) { (new Function('window', readFile('venueplay/app/topanswers/' + f)))(win); });
var BOARDS = ['one', 'two', 'three', 'four'].map(function (id) { return { id: id, q: 'Board ' + id, answers: [{ a: 'Alpha', pts: 40 }, { a: 'Bravo', pts: 20 }] }; });

/* one console on one tablet: the store outlives a game, as the real one does */
function rig() {
  var R = { now: 1000000, timers: [], nid: 1, tv: [], errors: [], store: {} };
  R.st = function (f, ms) { var id = R.nid++; R.timers.push({ id: id, at: R.now + (ms || 0), f: f }); return id; };
  R.ct = function (id) { R.timers = R.timers.filter(function (t) { return t.id !== id; }); };
  R.go = function (ms) {
    var end = R.now + ms;
    for (;;) {
      drainMicrotasks();
      var t = R.timers.filter(function (x) { return x.at <= end; }).sort(function (a, b) { return a.at - b.at || a.id - b.id; })[0];
      if (!t) break;
      R.ct(t.id); R.now = t.at; t.f();
    }
    R.now = end; drainMicrotasks();
  };
  var real = win.PRGame, PRG = { NAME: real.NAME, Game: function (o) { o.now = function () { return R.now; }; o.pick = function () { return 0; }; return new real.Game(o); } };
  var G = R.G = { sessionId: 'night-1', venueId: 'v1', status: 'lobby', roundType: 'pr', pr: null };
  var api = new Function('G', 'window', 'localStorage', 'setTimeout', 'clearTimeout', 'Date', '$', 'bcast', 'hostError', 'renderConsole', 'prLoadBoards', 'openSession',
    'clearTick', 'clearAuto', 'clearTrivia', 'stopFinale', 'holdPodium', 'apiPost',
    ['prKey', 'savePR', 'prNightKey', 'savePRNight', 'clearPRNight', 'startPR', 'prPutUp', 'prEnd', 'endRound'].map(lift).join('') +
    'return { start:startPR, next:prPutUp, end:prEnd, finish:endRound };');
  var nop = function () {};
  var D = function () { return new Date(R.now); }; D.now = function () { return R.now; };
  R.c = api(G, { PRGame: PRG }, { getItem: function (k) { return k in R.store ? R.store[k] : null; }, setItem: function (k, v) { R.store[k] = String(v); }, removeItem: function (k) { delete R.store[k]; } },
    R.st, R.ct, D, function (id) { return id === 'prSecs' ? { value: '45' } : { disabled: false, textContent: '' }; },
    function (m) { if (m) R.tv.push(m); }, function (m) { R.errors.push(m); }, nop,
    function () { return Promise.resolve(BOARDS); }, function () { return Promise.resolve(); }, nop, nop, nop, nop, nop, function () { return Promise.resolve(); });
  R.top = function () { return R.tv.length ? R.tv[R.tv.length - 1] : {}; };   // what the TV is on now
  return R;
}

print('P1. Next board inside 7 seconds of a board ending');
var r = rig(); r.c.start(); r.go(10); r.c.next(); r.go(5000);
ok('control: round 1 is on the TV', r.top().t === 'ta_board' && r.top().round === 1, r.top());
r.c.end(); r.go(2000);
ok('control: the ended board shows its answers', r.top().t === 'ta_showall', r.top());
r.c.next(); r.go(100);
ok('control: round 2 is on the TV', r.top().t === 'ta_board' && r.top().round === 2, r.top());
r.go(20000);
ok('20 s later the TV is still on round 2, not the last board\'s scores', r.top().t === 'ta_board' && r.top().round === 2, r.top());
r.go(35000);
ok('round 2 ends itself and its OWN scores go up', r.top().t === 'leaderboard' && /after round 2/.test(r.top().title), r.top());
r = rig(); r.c.start(); r.go(10); r.c.next(); r.go(1000); r.c.end(); r.go(6900);
ok('a host who waits: the answers stay up for 7 seconds', r.top().t === 'ta_showall', r.top());
r.go(200);
ok('then the scores after round 1 go up, as before', r.top().t === 'leaderboard' && /after round 1/.test(r.top().title), r.top());

print('P2. Finish with a board up, then a new game the same night');
r = rig(); r.c.start(); r.go(10); r.c.next(); r.go(3000);
r.G.pr.guess('p1', 'Bob', 'Alpha');
r.c.finish(); r.go(30000);
ok('control: Finish shows the final scores, then the TV goes back', r.tv.some(function (m) { return m.title === 'Final scores'; }) && r.top().t === 'idle', r.top());
r.G.status = 'lobby'; r.c.start(); r.go(10);
ok('the new game has no board up: the console offers the next board', !!r.G.pr && !r.G.pr.board && r.G.status === 'ready', r.G.pr && r.G.pr.board);
r.tv = []; r.c.next(); r.go(10);
ok('and one tap puts a fresh board on the TV and the phones', r.top().t === 'ta_board' && r.G.status === 'question', r.tv);
r.go(47000);
ok('which ends by itself when its clock runs out', !r.G.pr.board && r.tv.some(function (m) { return m.t === 'ta_showall'; }), r.top());
r = rig(); r.c.start(); r.go(10); r.c.next(); r.go(1000); r.c.end(); r.go(100); r.c.finish(); r.go(30000); r.G.status = 'lobby'; r.c.start(); r.go(10);
ok('Finish between boards still starts clean too', !r.G.pr.board && r.G.status === 'ready');
ok('nothing went wrong on the way', r.errors.length === 0, r.errors);

print('\n' + (ran - bad) + ' of ' + ran + ' checks passed');
if (bad) throw new Error(bad + ' Punters Reckon timer checks failed');
print('ALL ' + ran + ' CHECKS PASSED');
