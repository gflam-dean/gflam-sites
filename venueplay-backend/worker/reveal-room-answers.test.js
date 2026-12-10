/* A REVEAL NEVER SCORES WITHOUT THE ANSWERS THE ROOM SAID WERE IN (break test 10 Dec 2026, games.md MUST 4).

   Phones on the room server send their trivia answer over the socket, get "Answer in!" and never
   post it to the Worker. At Reveal the Worker takes them from the room (flushRoomAnswers) and
   writes them in one insert, then scores. That flush was wrapped in a catch: one 503 on the insert,
   or a room slower than ROOM_TAKE_MS, and the reveal scored what the database had (0 of 30), and
   nothing ever came back for that question. Now the flush is tried twice and, if it still fails,
   the reveal is REFUSED before the phase moves, with words the console shows; the room still holds
   every unacked answer for the next tap.

   This RUNS the real hostTriviaRpc + flushRoomAnswers from venueplay-game.js with a scripted
   database and room.

   Run: jsc venueplay-backend/worker/reveal-room-answers.test.js
*/
function find(rel) {
  var tries = [rel, '../' + rel, '../../' + rel];
  for (var i = 0; i < tries.length; i++) {
    try { var t = readFile(tries[i]); if (t && t.length > 5000) return t; } catch (e) {}
  }
  throw new Error('cannot open ' + rel);
}
var src = find('venueplay-backend/worker/venueplay-game.js');
function lift(n) {
  var i = src.indexOf('async function ' + n + '('); if (i < 0) i = src.indexOf('function ' + n + '(');
  if (i < 0) throw new Error('cannot find ' + n + ' - a test that cannot find its subject cannot fail');
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k) + '\n';
}
var EXPECT = 18;
var bad = 0, ran = 0;
function ok(n, c, extra) {
  ran++;
  if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (extra ? '   ' + extra : '')); }
}

/* ---- a scripted room and database ---- */
var W;   // the world one scenario runs in
function world(o) {
  W = { held: [], acked: 0, inserted: 0, failInsert: o.failInsert || 0, failTake: o.failTake || 0, roomOff: !!o.roomOff,
        log: [], rpc: 0, phase: o.phase || 'asking' };
  for (var k = 0; k < (o.answers === undefined ? 30 : o.answers); k++) {
    W.held.push({ h: ('0000000000000000000000000000000000000000000000000000000000000000' + k.toString(16)).slice(-64), i: 2, at: 1000 + k });
  }
}
var stubs = {
  verifyHostJwt: async function () { return 'host-1'; },
  readJson: async function (r) { return r._b; },
  assertUuid: function (x) { return x; },
  roomOff: function () { return W.roomOff; },
  sbGet: async function (env, t) {
    if (t === 'vp_trivia_games') return [{ question_set_id: 'set1', current_seq: 1, phase: W.phase, question_ends_at: new Date(999999).toISOString() }];
    return [];
  },
  roomAnswersTake: async function (env, g, qseq) {
    W.log.push('take');
    if (W.failTake-- > 0) return null;               // the room did not answer inside ROOM_TAKE_MS
    return W.held.slice();                           // the room keeps them until they are acked
  },
  roomGameContext: async function () { return { session_id: 's1' }; },
  roomQuestion: async function () { return { id: 'q1', n: 4 }; },
  roomPlayerMap: async function () { var m = new Map(); W.held.forEach(function (a, n) { m.set(a.h, { id: 'p' + n, session_id: 's1', kicked: false }); }); return m; },
  roomInsertAnswers: async function (env, rows) {
    W.log.push('insert');
    if (W.failInsert-- > 0) throw new Error('PostgREST 503');
    W.inserted = rows.length;                        // on_conflict ignore: a repeat insert is the same rows
  },
  roomAnswersAck: async function (env, g, q, hs) { W.acked += hs.length; W.held = []; },
  fetch: async function () { W.rpc++; W.log.push('rpc(inserted=' + W.inserted + ')'); return { status: 200, ok: true, json: async function () { return { status: 'ok' }; } }; },
  sbHeaders: function () { return {}; },
  enc: function (v) { return encodeURIComponent(String(v)); },
  dbError: function (a, b, c) { return new Error(c); },
  console: { warn: function () {} },
};
var names = Object.keys(stubs);
var code = 'let hostTriviaRpcMissing=false; const HOST_TRIVIA_STATUS={};\n' + lift('flushRoomAnswers') + '\n' + lift('hostTriviaRpc') + '\nreturn hostTriviaRpc;';
var hostTriviaRpc = new Function(names.join(','), code).apply(null, names.map(function (n) { return stubs[n]; }));
var env = { ROOM: {}, SUPABASE_URL: 'https://db.invalid' };
function json(o, s) { return { o: o, s: s || 200 }; }
function reveal() { return hostTriviaRpc({ _b: { game_id: 'g1' } }, env, json, 'vp_host_reveal'); }

(async function () {
  /* 1. one 503 on the batch insert: the retry gets them in, THEN it scores */
  world({ failInsert: 1 });
  var r = await reveal();
  ok('one 503 on the insert: the reveal scores with all 30 room answers in the database', W.rpc === 1 && W.log.indexOf('rpc(inserted=30)') >= 0, W.log.join(' > '));
  ok('and the room lets them go only after they are in', W.acked === 30, 'acked ' + W.acked);

  /* 2. the database keeps failing: refused, the phase is not moved, nothing is lost */
  world({ failInsert: 99 });
  r = await reveal();
  ok('the insert keeps failing: the reveal is REFUSED (nothing scored, the phase not flipped)', W.rpc === 0 && r.reply && r.reply.s === 503, JSON.stringify(r) + ' ' + W.log.join(' > '));
  ok('the refusal says so in words the console shows', r.reply && /tap reveal again/i.test(r.reply.o.error || ''), JSON.stringify(r.reply));
  ok('it tried twice before refusing', W.log.filter(function (l) { return l === 'insert'; }).length === 2, W.log.join(' > '));
  ok('the room still holds every answer (nothing acked)', W.acked === 0 && W.held.length === 30, 'acked ' + W.acked);
  W.failInsert = 0; W.log = [];
  r = await reveal();
  ok('the host taps Reveal again with the database back: 30 in, then it scores', W.rpc === 1 && W.log.indexOf('rpc(inserted=30)') >= 0 && !r.reply, W.log.join(' > '));

  /* 3. the room is slower than ROOM_TAKE_MS */
  world({ failTake: 1 });
  r = await reveal();
  ok('the room misses its 1.5 s once: the second take gets them and it scores with 30', W.rpc === 1 && W.log.indexOf('rpc(inserted=30)') >= 0, W.log.join(' > '));
  world({ failTake: 99 });
  r = await reveal();
  ok('the room never answers: "unknown" is not "none", the reveal is refused', W.rpc === 0 && r.reply && r.reply.s === 503, W.log.join(' > '));
  W.failTake = 0; W.log = [];
  r = await reveal();
  ok('and the next tap, with the room back, scores all 30', W.rpc === 1 && W.inserted === 30, W.log.join(' > '));

  /* 4. what must not change */
  world({ answers: 0 });
  r = await reveal();
  ok('a room holding no answers: the reveal goes straight ahead', W.rpc === 1 && !r.reply, W.log.join(' > '));
  world({ roomOff: true });
  r = await reveal();
  ok('ROOM_OFF (the deliberate way out of a dead room): the reveal goes ahead without asking it', W.rpc === 1 && W.log[0] !== 'take', W.log.join(' > '));
  world({ failInsert: 99 });
  r = await hostTriviaRpc({ _b: { game_id: 'g1' } }, env, json, 'vp_host_question');
  ok('Next question never touches the room answers', W.rpc === 1 && W.log.indexOf('take') < 0, W.log.join(' > '));
  /* 5. review 10 Dec: the way on, and a question already scored */
  world({ failTake: 99 });
  r = await hostTriviaRpc({ _b: { game_id: 'g1', partial_ok: true } }, env, json, 'vp_host_reveal');
  ok('the room is down and the console sends partial_ok (third tap): the reveal goes ahead on what the database has', W.rpc === 1 && !r.reply, JSON.stringify(r) + ' ' + W.log.join(' > '));
  ok('and it says so (partial)', r.partial === true, JSON.stringify(r));
  world({ failTake: 99, phase: 'revealed' });
  r = await reveal();
  ok('a question already revealed (the board rebuild, the finale): never refused while the room is down', W.rpc === 1 && !r.reply && r.partial !== true, JSON.stringify(r) + ' ' + W.log.join(' > '));
  world({ failTake: 99, phase: 'locked' });
  r = await reveal();
  ok('a locked question (not scored yet) is still refused', W.rpc === 0 && r.reply && r.reply.s === 503, W.log.join(' > '));
  world({});
  r = await reveal();
  ok('a healthy room: one take, one insert, then the score', W.log.join(' > ') === 'take > insert > rpc(inserted=30)', W.log.join(' > '));
})().catch(function (e) {
  bad++; print('  FAIL a chain rejected: ' + (e && (e.message + ' ' + e.stack) || e));
}).then(function () {
  print('');
  if (ran !== EXPECT) { bad++; print('  FAIL ' + ran + ' checks ran, ' + EXPECT + ' expected'); }
  if (bad) { print(bad + ' OF ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
});
