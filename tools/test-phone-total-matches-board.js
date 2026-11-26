/* THE PHONE'S TOTAL AND THE PODIUM'S TOTAL COME FROM THE SAME STORED SCORE (INBOX 288.2 / row 156, 12 Nov replay;
   findings: reports/score-fault-156-findings-26nov.md; INBOX 803 (a), 26 Nov 2026).

   On 12 Nov the replay was noted as "phone 140, podium 148". The live records said 140 everywhere (one stored sum, one
   board sent to every screen) and no code path was found that turns 140 into 148. So this is the guard that keeps it
   that way: for every player, the number on the phone (GET /player/score total, which the phone prints as P.total),
   the number on the console podium (G.board, which is only ever the /host/reveal or /host/trivia/board reply), the
   number the TV and phones are sent in the trivia.reveal event, and the stored sum of that player's points_awarded
   are ONE number.

   RUNS the REAL shipped game Worker (tools/rig-game-worker.js) against the rig's fake database, with the leaderboard
   view worked out as the database works it out: the plain sum of points_awarded per player per game. It plays the
   replay of 12 Nov (3 questions: Claude Test right on Q18 at 72 percent of the time left, nobody on Q7, Dean right on
   Q5 at 80 percent) plus the first quiz of that morning in the same session, with the same two phones.

   Then it reads the shipped pages as text, because a phone that adds a bonus of its own, or a console that rebuilds the
   board from anything but the server's reply, is exactly how two numbers part company:
     - trivia/play.html: P.total is only ever set from the server's total (r.total), reset to 0, or inside the demo
     - trivia/host.html: G.board is only ever set from a server reply's leaderboard, or emptied
     - live-here-now.html (Coaster Trivia): the phone's total is only ever the server's d.total, or 0
   Musical bingo, bingo, the raffles and the members draw keep no running total per player (they have winners, not
   scores), so there is no second number to part from the first: pinned below by the pages never asking /player/score.

   Run from the repo root:  jsc tools/test-phone-total-matches-board.js
*/
load('tools/rig-game-worker.js');
sha256Hex = async function (s) { return 'h-' + s; };   // the rig's digest is all zeros, so every token would be one player

var SESSION = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', GAME1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', GAME2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
var SET = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
var DEAN = 'dddddddd-dddd-4ddd-8ddd-000000000001', CLAUDE = 'dddddddd-dddd-4ddd-8ddd-000000000002';
var ENDS = Date.parse('2026-11-11T22:36:20.000Z');

/* the leaderboard VIEW, as the database defines it: the sum of points_awarded per player per game. Refreshed on every read. */
var realQuery = query;
query = function (table, qs) {
  if (table === 'v_vp_trivia_leaderboard') {
    var sums = {};
    (DB.vp_trivia_answers || []).forEach(function (a) {
      var k = a.game_id + '|' + a.player_id;
      sums[k] = sums[k] || { game_id: a.game_id, player_id: a.player_id, points: 0 };
      sums[k].points += (a.points_awarded || 0);
    });
    DB.v_vp_trivia_leaderboard = Object.keys(sums).map(function (k) {
      var r = sums[k];
      r.display_name = (DB.vp_players.filter(function (p) { return p.id === r.player_id; })[0] || {}).display_name;
      return r;
    });
  }
  return realQuery(table, qs);
};

DB.vp_sessions = [{ id: SESSION, venue_id: VENUE, status: 'running' }];
DB.vp_games = [
  { id: GAME1, session_id: SESSION, format: 'trivia', status: 'finished', config: { base_points: 100, time_limit_s: 20, speed_bonus: true } },
  { id: GAME2, session_id: SESSION, format: 'trivia', status: 'running', config: { base_points: 100, time_limit_s: 20, speed_bonus: true, question_count: 3 } },
];
DB.vp_players = [
  { id: DEAN, session_id: SESSION, token_hash: 'h-dean', display_name: 'Dean', kicked: false, device_id: 'osbl9tjd' },
  { id: CLAUDE, session_id: SESSION, token_hash: 'h-claude', display_name: 'Claude Test', kicked: false, device_id: '6llxh99l' },
];
DB.vp_questions = [
  { id: 'q18', set_id: SET, seq: 1, options: ['a', 'b', 'c', 'd'], correct_index: 2, points: 100, time_limit_s: 20 },
  { id: 'q7', set_id: SET, seq: 2, options: ['a', 'b', 'c', 'd'], correct_index: 1, points: 100, time_limit_s: 20 },
  { id: 'q5', set_id: SET, seq: 3, options: ['a', 'b', 'c', 'd'], correct_index: 0, points: 100, time_limit_s: 20 },
];
DB.vp_trivia_games = [{ game_id: GAME2, question_set_id: SET, current_seq: 1, phase: 'asking', question_ends_at: new Date(ENDS).toISOString() }];
/* game 1 of the morning: already scored, Dean 135 and Claude 558 (A3 of the findings), in the same session */
DB.vp_trivia_answers = [
  { id: 'g1a', game_id: GAME1, question_id: 'old1', player_id: DEAN, answer_index: 0, is_correct: true, points_awarded: 135, answered_at: '2026-11-11T22:30:00.000Z' },
  { id: 'g1b', game_id: GAME1, question_id: 'old2', player_id: CLAUDE, answer_index: 0, is_correct: true, points_awarded: 139, answered_at: '2026-11-11T22:30:00.000Z' },
  { id: 'g1c', game_id: GAME1, question_id: 'old3', player_id: CLAUDE, answer_index: 0, is_correct: true, points_awarded: 145, answered_at: '2026-11-11T22:30:30.000Z' },
  { id: 'g1d', game_id: GAME1, question_id: 'old4', player_id: CLAUDE, answer_index: 0, is_correct: true, points_awarded: 137, answered_at: '2026-11-11T22:31:00.000Z' },
  { id: 'g1e', game_id: GAME1, question_id: 'old5', player_id: CLAUDE, answer_index: 0, is_correct: true, points_awarded: 137, answered_at: '2026-11-11T22:31:30.000Z' },
];

var seq = 0;
function answer(pid, qid, idx, fractionLeft) {   // answered with fractionLeft of the 20 s still to go
  DB.vp_trivia_answers.push({ id: 'ans' + (++seq), game_id: GAME2, question_id: qid, player_id: pid, answer_index: idx,
    is_correct: null, points_awarded: null, answered_at: new Date(ENDS - fractionLeft * 20000).toISOString() });
}
function ask(tok, game, q) {
  return handlePlayerScore({ url: 'https://w/player/score?game=' + game + '&q=' + q, headers: { get: function (k) { return k === 'X-Player-Token' ? tok : ''; } } }, ENV, json);
}
function reveal() { BODY = { game_id: GAME2 }; return handleHostReveal({}, ENV, json); }
function boardReply() { BODY = { game_id: GAME2 }; return handleHostTriviaBoard({}, ENV, json); }
function stored(game, pid) { return DB.vp_trivia_answers.filter(function (a) { return a.game_id === game && a.player_id === pid; }).reduce(function (s, a) { return s + (a.points_awarded || 0); }, 0); }
function row(list, name) { var r = list.filter(function (x) { return x.name === name; })[0]; return r ? r.points : undefined; }
function lastEvent(type) { var e = (DB.__events || []).filter(function (x) { return x.type === type; }); return e[e.length - 1]; }

/* ONE check of all the places a total is read, for one player, at one moment */
async function sameEverywhere(label, name, pid, tok, q, want) {
  var rv = lastEvent('trivia.reveal').payload.leaderboard;
  var b = (await boardReply()).body.leaderboard;
  var ph = (await ask(tok, GAME2, q)).body;
  var podium = row(LASTREV, name), tv = row(rv, name), reload = row(b, name), sum = stored(GAME2, pid);
  show(label + ': ' + name + ' is ' + want + ' on the phone, the podium, the TV event, a reloaded console and in the stored rows',
       ph.total === want && podium === want && tv === want && reload === want && sum === want,
       JSON.stringify({ phone: ph.total, podium: podium, tv: tv, reload: reload, stored: sum }));
  return ph;
}
var LASTREV = [];

(async function () {
  print('the replay of 12 Nov, one reveal at a time');
  /* Q18: Claude Test right at 72 percent of the time left (+36 = 136), Dean wrong */
  answer(CLAUDE, 'q18', 2, 0.72); answer(DEAN, 'q18', 0, 0.5);
  var r = await reveal(); LASTREV = r.body.leaderboard;
  await sameEverywhere('after Q18', 'Claude Test', CLAUDE, 'claude', 1, 136);
  await sameEverywhere('after Q18', 'Dean', DEAN, 'dean', 1, 0);

  /* Q7: both wrong */
  DB.vp_trivia_games[0].current_seq = 2; DB.vp_trivia_games[0].phase = 'asking';
  answer(CLAUDE, 'q7', 0, 0.5); answer(DEAN, 'q7', 0, 0.5);
  r = await reveal(); LASTREV = r.body.leaderboard;
  await sameEverywhere('after Q7', 'Claude Test', CLAUDE, 'claude', 2, 136);
  await sameEverywhere('after Q7', 'Dean', DEAN, 'dean', 2, 0);

  /* Q5: Dean right at 80 percent left (+40 = 140), Claude wrong */
  DB.vp_trivia_games[0].current_seq = 3; DB.vp_trivia_games[0].phase = 'asking';
  answer(DEAN, 'q5', 0, 0.8); answer(CLAUDE, 'q5', 3, 0.5);
  r = await reveal(); LASTREV = r.body.leaderboard;
  var dean = await sameEverywhere('after Q5, the last', 'Dean', DEAN, 'dean', 3, 140);
  var claude = await sameEverywhere('after Q5, the last', 'Claude Test', CLAUDE, 'claude', 3, 136);
  show('and the places agree: Dean 1st on the phone and first on the podium, Claude Test 2nd on both',
       dean.rank === 1 && claude.rank === 2 && LASTREV[0].name === 'Dean' && LASTREV[1].name === 'Claude Test',
       JSON.stringify({ dean: dean.rank, claude: claude.rank, podium: LASTREV }));
  show('a second reveal of the same question changes nobody\'s total (a double tap)',
       (await reveal()).body.leaderboard.every(function (x) { return x.points === (x.name === 'Dean' ? 140 : 136); }) &&
       (await ask('dean', GAME2, 3)).body.total === 140, '');

  print('the first quiz of the morning, same session, same phones, is not mixed in');
  var d1 = (await ask('dean', GAME1, 'x')).body, c1 = (await ask('claude', GAME1, 'x')).body;
  show('each phone asked about game 1 gets game 1\'s own total (135 and 558), not the replay\'s',
       d1.total === 135 && c1.total === 558 && stored(GAME1, DEAN) === 135 && stored(GAME1, CLAUDE) === 558, JSON.stringify([d1.total, c1.total]));
  var d2 = (await ask('dean', GAME2, 'y')).body;
  show('and the same phone asked about the replay still says 140', d2.total === 140, JSON.stringify(d2.total));

  print('two players on the same total share a place, on the phone and on the board');
  var GAME3 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', TA = 'dddddddd-dddd-4ddd-8ddd-000000000003', TB = 'dddddddd-dddd-4ddd-8ddd-000000000004', TC = 'dddddddd-dddd-4ddd-8ddd-000000000005';
  DB.vp_games.push({ id: GAME3, session_id: SESSION, format: 'trivia', status: 'finished', config: { base_points: 100, time_limit_s: 20, speed_bonus: true } });
  [[TA, 'Tie A', 'h-ta'], [TB, 'Tie B', 'h-tb'], [TC, 'Tie C', 'h-tc']].forEach(function (x) { DB.vp_players.push({ id: x[0], session_id: SESSION, token_hash: x[2], display_name: x[1], kicked: false }); });
  [[TA, 120], [TB, 120], [TC, 90]].forEach(function (x, i) { DB.vp_trivia_answers.push({ id: 'tie' + i, game_id: GAME3, question_id: 'qt' + i, player_id: x[0], answer_index: 0, is_correct: true, points_awarded: x[1], answered_at: '2026-11-11T22:40:00.000Z' }); });
  var ra = (await ask('ta', GAME3, 't')).body, rb = (await ask('tb', GAME3, 't')).body, rc = (await ask('tc', GAME3, 't')).body;
  BODY = { game_id: GAME3 }; var tb = (await handleHostTriviaBoard({}, ENV, json)).body.leaderboard;
  show('both players on 120 are 1st on their phones (and show 120), the one on 90 is 3rd',
       ra.total === 120 && rb.total === 120 && ra.rank === 1 && rb.rank === 1 && rc.total === 90 && rc.rank === 3, JSON.stringify([ra, rb, rc].map(function (x) { return [x.total, x.rank]; })));
  show('and the board shows the same totals for the same two players (120, 120, 90)',
       row(tb, 'Tie A') === 120 && row(tb, 'Tie B') === 120 && row(tb, 'Tie C') === 90, JSON.stringify(tb));

  print('the pages: no second source for a total');
  var PLAY = readFile('venueplay/app/trivia/play.html'), HOST = readFile('venueplay/app/trivia/host.html'), LHN = readFile('venueplay/live-here-now.html');
  var demoAt = PLAY.indexOf('P.pid="demo"');
  show('trivia/play.html: the demo marker the check relies on is there', demoAt > 0, demoAt);
  var strange = [], re = /P\.total\s*(\+?=)(?!=)\s*([^;,)}]*)/g, m;
  while ((m = re.exec(PLAY))) {
    var v = m[2].trim();
    if (m[1] === '=' && (v === '0' || /^r\.total$/.test(v))) continue;   // a reset, or the server's total
    if (m.index > demoAt) continue;                                      // the solo demo and the demo night, which have no server
    strange.push(m[0]);
  }
  show('trivia/play.html: P.total is only ever 0 or r.total (the server\'s), outside the demo', strange.length === 0, JSON.stringify(strange));
  var paints = (PLAY.match(/textContent\s*=\s*P\.total\s*\+\s*" points"/g) || []).length;
  show('trivia/play.html: the running total and the final score are painted from P.total', paints >= 4, paints + ' paints');
  var badBoard = [], re2 = /G\.board\s*=\s*([^;]*)/g;
  while ((m = re2.exec(HOST))) {
    var w = m[1].trim();
    if (w === '[]' || /^r\.leaderboard(\|\|\[\])?$/.test(w)) continue;
    badBoard.push(m[0]);
  }
  show('trivia/host.html: G.board is only ever emptied or the server\'s leaderboard reply', badBoard.length === 0, JSON.stringify(badBoard));
  show('trivia/host.html: nothing adds to a board row\'s points on the console', !/\.points\s*\+=|\.points\s*=\s*[^=]/.test(HOST.replace(/\/\*[\s\S]*?\*\//g, '')), '');
  var tot = [], re3 = /(?:^|[^\w.$])total\s*(\+?=)(?!=)\s*([^;,)}]*)/g;
  while ((m = re3.exec(LHN))) {
    var z = m[2].trim();
    if (m[1] === '=' && (z === '0' || z === 'd.total')) continue;
    tot.push(m[0]);
  }
  show('live-here-now.html (Coaster Trivia): the phone\'s total is only ever 0 or the server\'s d.total', tot.length === 0, JSON.stringify(tot));
  var others = ['venueplay/app/musical/play.html', 'venueplay/app/musical/host.html', 'venueplay/app/raffle/host.html', 'venueplay/app/members/host.html'];
  var leak = others.filter(function (f) { try { return /player\/score|v_vp_trivia_leaderboard/.test(readFile(f)); } catch (e) { return false; } });
  show('the other games keep no per-player score to part from a podium (none reads /player/score)', leak.length === 0, JSON.stringify(leak));

  finished = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + e.stack); bad++; });
drainMicrotasks();
if (!finished) { print('  FAIL the test did not run to the end'); bad++; }
if (bad) throw new Error('phone total vs board: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
