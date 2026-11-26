/* A NEW GAME THAT REPLACES A RUNNING ONE WRITES game.ended FOR THE OLD ONE (INBOX 857 answer 12, 26 Nov 2026).
   Before: finishOtherRunningGames flipped the old game to finished and noted the trivia night, but the night's
   event log got no game.ended for it (the 12 Nov replay: ended_at 22:38:22, no event). Ending a game any other
   way (the End button, the idle sweep) writes one. Now the replace path writes the same event, once per game
   it actually finished, and nothing else changes: no billing call, no session change, a failed event never
   stops the new game. The real game Worker runs on tools/rig-game-worker.js (network and database are fakes).

   Run: jsc tools/test-game-replaced-emits-ended.js   (from the repo root) */
load('tools/rig-game-worker.js');

var S2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
var G1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', G2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', GM = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', GN = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4';
function events(type) { return (DB.__events || []).filter(function (e) { return e.type === type; }); }
function world() {
  DB = { vp_venues: [{ id: VENUE, name: 'Test Pub', slug: 'test-pub', status: 'active', join_code: 'ACDEFG', au_state: 'QLD' }],
         vp_venue_groups: [], vp_venue_settings: [],
         vp_sessions: [{ id: S2, venue_id: VENUE, status: 'running', join_code: 'ACDEFG', lobby_format: 'trivia', state_version: 5 }],
         vp_players: [],
         vp_games: [{ id: G1, session_id: S2, seq: 1, format: 'trivia', status: 'finished', config: {} },
                    { id: G2, session_id: S2, seq: 2, format: 'trivia', status: 'running', config: { question_seqs: [1] } },
                    { id: GM, session_id: S2, seq: 3, format: 'musical_bingo', status: 'running', config: {} },
                    { id: GN, session_id: S2, seq: 4, format: 'trivia', status: 'running', config: {} }],
         vp_trivia_games: [], vp_trivia_answers: [], vp_admin_audit: [], __events: [] };
}
var charged = 0, _charge = chargeNightOverage;
chargeNightOverage = async function () { charged++; };
function sess() { return { id: S2, venue_id: VENUE, state_version: 5 }; }

var finished = false;
(async function () {
  print('A new game replaces two running ones');
  world(); LOG.length = 0;
    await finishOtherRunningGames(ENV, S2, GN, sess());
  var st = function (id) { return DB.vp_games.filter(function (g) { return g.id === id; })[0]; };
  show('a. the two old running games are finished', st(G2).status === 'finished' && st(GM).status === 'finished', st(G2).status + ' ' + st(GM).status);
  show('b. the new game is still running', st(GN).status === 'running', st(GN).status);
  var ev = events('game.ended');
  show('c. the night is told game.ended once for each old game', ev.length === 2 && [G2, GM].every(function (g) { return ev.filter(function (e) { return e.payload && e.payload.game_id === g; }).length === 1; }), JSON.stringify(ev.map(function (e) { return e.payload; })));
  show('d. same payload shape as the End button: game_id only', ev.length === 2 && ev.every(function (e) { return Object.keys(e.payload).filter(function (k) { return k !== 'state_version'; }).join() === 'game_id'; }), JSON.stringify(ev.map(function (e) { return e.payload; })));
  show('e. no game.ended for the new game, nor for a game that was already finished', ev.every(function (e) { return e.payload.game_id !== GN && e.payload.game_id !== G1; }));

  print('Nothing else moves (billing, session, stats)');
  show('f. chargeNightOverage was not called', charged === 0, String(charged));
  show('g. the session row is not touched and no session.closed is written', !LOG.some(function (l) { return /^PATCH vp_sessions/.test(l); }) && events('session.closed').length === 0, LOG.filter(function (l) { return /vp_sessions/.test(l) && /^PATCH/.test(l); }).join('|'));
  var before = events('game.ended').length;
  await finishOtherRunningGames(ENV, S2, GN, sess());
  show('i. IDEMPOTENT: a second call finds nothing running and writes no second game.ended', before === 2 && events('game.ended').length === before, before + ' then ' + events('game.ended').length);

  show('m. the flip is one compare-and-set asking for ids only (&select=id)', LOG.some(function (l) { return /^PATCH vp_games\?session_id=eq\.[^&]*&status=eq\.running&id=neq\.[^&]*&select=id$/.test(l); }), LOG.filter(function (l) { return /^PATCH/.test(l); }).join('|'));
  print('A failed event never stops the new game');
  world();
  var _emit = emitEvent;
  emitEvent = async function () { throw new Error('events down'); };
  var threw = false;
  try { await finishOtherRunningGames(ENV, S2, GN, sess()); } catch (e) { threw = true; }
  emitEvent = _emit;
  show('j. the old games are still finished and the call does not throw', !threw && st(G2).status === 'finished' && st(GM).status === 'finished', 'threw ' + threw);
  world();
  await finishOtherRunningGames(ENV, S2, GN);
  show('k. CONTROL: a caller that passes no session (old call shape) still finishes the games and writes the events', st(G2).status === 'finished' && events('game.ended').length === 2, events('game.ended').length + ' events');

  print('The three start handlers pass their session');
  var src = readFile('venueplay-backend/worker/venueplay-game.js');
  var calls = src.match(/await finishOtherRunningGames\([^)]*\)/g) || [];
  show('l. all three start paths call finishOtherRunningGames(env, session.id, game.id, session)', calls.length === 3 && calls.every(function (c) { return /session\.id, game\.id, session\)/.test(c); }), JSON.stringify(calls));
  finished = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + e.stack); bad++; });
drainMicrotasks();
chargeNightOverage = _charge;
if (!finished) { print('  FAIL the test did not run to the end'); bad++; }
if (bad) throw new Error('game replaced emits ended: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
