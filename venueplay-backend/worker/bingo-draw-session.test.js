/* A BINGO DRAW CAN ONLY BE FILED UNDER THIS VENUE'S OWN OPEN NIGHT (break test 10 Dec 2026, security.md MUST 2).

   POST /host/bingo/draw checked the caller was staff at the body's venue_id and then saved the
   body's session_id as sent. Staff at venue A could file a draw under venue B's session (B's
   session id is in its public join snapshot), and /player/winner-pin {bingo:true}, which reads the
   newest draw for the session, then resolved B's real winners to A's draw. The route now reads the
   session and refuses (403) another venue's; this venue's own night is saved as sent and a missing id is dropped (reviews 10 Dec). The check sits in front of
   the regulated handler (handleBingoDrawStart, a byte copy of vp-draw.js), which is unchanged.

   This RUNS the real route handler (handleBingoDrawStartForVenue) and the regulated handler lifted
   from venueplay-game.js, with a scripted database.

   Run: jsc venueplay-backend/worker/bingo-draw-session.test.js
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
function constLine(n) {
  var m = new RegExp('const ' + n + ' = [^;]+;').exec(src);
  if (!m) throw new Error('cannot find ' + n);
  return m[0] + '\n';
}
var EXPECT = 9;
var bad = 0, ran = 0;
function ok(n, c, extra) {
  ran++;
  if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (extra ? '   ' + extra : '')); }
}

var VENUE_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', VENUE_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
var SESS_A = 'a5a5a5a5-aaaa-4aaa-8aaa-aaaaaaaaaaaa', SESS_B = 'b5b5b5b5-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
var SESS_A_CLOSED = 'acacacac-aaaa-4aaa-8aaa-aaaaaaaaaaaa', SESS_A_FINISHED = 'afafafaf-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
var SESS_GONE = '00000000-0000-4000-8000-000000000000';
var SESSIONS = {};
SESSIONS[SESS_A] = { id: SESS_A, venue_id: VENUE_A, status: 'open', ended_at: null };
SESSIONS[SESS_B] = { id: SESS_B, venue_id: VENUE_B, status: 'open', ended_at: null };
SESSIONS[SESS_A_CLOSED] = { id: SESS_A_CLOSED, venue_id: VENUE_A, status: 'open', ended_at: '2026-12-09T13:00:00Z' };
SESSIONS[SESS_A_FINISHED] = { id: SESS_A_FINISHED, venue_id: VENUE_A, status: 'finished', ended_at: null };
var inserted;
function httpError(s, m) { var e = new Error(m); e.status = s; return e; }
var stubs = {
  verifyHostJwt: async function () { return '11111111-1111-4111-8111-111111111111'; },
  readJson: async function (r) { return r.json(); },
  httpError: httpError,
  requireStaff: async function (env, uid, vid) { if (vid !== VENUE_A) throw httpError(403, 'not staff'); return { role: 'host' }; },
  assertVenueActive: async function () {},
  numberBingoHiddenFor: function () { return false; },
  venueRulesRow: async function () { return {}; },
  venueTermsPending: async function () { return false; },
  termsFirstReply: function (json) { return json({ error: 'terms' }, 403); },
  NO_PUB_BINGO_MSG: 'no',
  sbGet: async function (env, t, q) {
    if (t !== 'vp_sessions') return [];
    var m = /id=eq\.([^&]+)/.exec(q); var s = m && SESSIONS[decodeURIComponent(m[1])];
    return s ? [s] : [];
  },
  sbInsert: async function (env, t, row) { inserted = row; return [{ id: 'draw-1' }]; },
  CALLER_NO_SEED: 'x', CALLER_REASON: 'caller',
  randomTokenHex: function () { return 'seed'; }, shuffle1to90: function () { return [1]; },
  bingoFinishDraws: async function () {}, venueState: async function () { return {}; },
  tabletFallbackOk: function () { return true; }, fallbackOffList: function () { return []; },
  enc: encodeURIComponent,
  /* The pub's own games hold (pub-games-13dec) is not this suite's subject: an ordinary venue, never held. Stubbed since 15 Dec
     (pub-games-s3-s4-15dec): a hold missing from the Worker is now logged (vphHoldFnMissing), not silently skipped. */
  venuePubGameHold: async function () { return null; },
  venueHostPubGameHold: async function () { return null; },   // row 856: the host's own rule at a host-plan pub, not this suite's subject (host-raffles-draws-856-17dec judges it)
};
var names = Object.keys(stubs);
var code = constLine('UUID_RE') + lift('assertUuid') + lift('consoleIdOf') + lift('handleBingoDrawStart') + lift('handleBingoDrawStartForVenue') +
  'return handleBingoDrawStartForVenue;';
var route = new Function(names.join(','), code).apply(null, names.map(function (n) { return stubs[n]; }));
function json(o, s) { return { body: o, status: s || 200 }; }
async function draw(body) {
  inserted = null;
  try { return await route({ method: 'POST', url: 'https://g/host/bingo/draw', headers: {}, json: async function () { return body; } }, {}, json); }
  catch (e) { return { status: e.status || 500, body: { error: e.message } }; }
}

(async function () {
  var r = await draw({ venue_id: VENUE_A, session_id: SESS_B });
  ok('staff at A filing a draw under B\'s session: 403', r.status === 403, JSON.stringify(r));
  ok('and nothing is written', inserted === null, JSON.stringify(inserted));

  r = await draw({ venue_id: VENUE_A, session_id: SESS_A });
  ok('staff at A, A\'s own open night: the draw opens (200)', r.status === 200 && r.body.draw_id === 'draw-1', JSON.stringify(r));
  ok('saved under that session', inserted && inserted.session_id === SESS_A && inserted.venue_id === VENUE_A, JSON.stringify(inserted));

  r = await draw({ venue_id: VENUE_A, session_id: SESS_A_CLOSED });
  ok('A\'s own night, already closed (ended_at): the draw opens under it, as before the break test (never a halt)', r.status === 200 && inserted && inserted.session_id === SESS_A_CLOSED, JSON.stringify(r) + ' ' + JSON.stringify(inserted));
  r = await draw({ venue_id: VENUE_A, session_id: SESS_A_FINISHED });
  ok('A\'s own night, status finished: the draw opens under it, as before the break test', r.status === 200 && inserted && inserted.session_id === SESS_A_FINISHED, JSON.stringify(r) + ' ' + JSON.stringify(inserted));
  r = await draw({ venue_id: VENUE_A, session_id: SESS_GONE });
  ok('a session id that does not exist: the draw opens with NO session', r.status === 200 && inserted && inserted.session_id === null, JSON.stringify(r) + ' ' + JSON.stringify(inserted));

  r = await draw({ venue_id: VENUE_A });
  ok('no session_id at all: unchanged, the draw opens with no session', r.status === 200 && inserted && inserted.session_id === null, JSON.stringify(inserted));
  r = await draw({ venue_id: VENUE_B, session_id: SESS_B });
  ok('not staff at B, B\'s own session: still refused by the staff check', r.status === 403 && inserted === null, JSON.stringify(r));
})().catch(function (e) {
  bad++; print('  FAIL a chain rejected: ' + (e && (e.message + ' ' + e.stack) || e));
}).then(function () {
  print('');
  if (ran !== EXPECT) { bad++; print('  FAIL ' + ran + ' checks ran, ' + EXPECT + ' expected'); }
  if (bad) { print(bad + ' OF ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
});
