/* A RAFFLE NEVER ENDS ANOTHER GAME WITHOUT ASKING, AND A CONSOLE'S CLOSE NEVER ENDS ANOTHER CONSOLE'S GAME
   (games breaker, 20 Dec 2026, full-audit-20dec/games-breaker.md M1 and M2).

   M1. A trivia night's rounds are ONE running game. The meat tray raffle at the round break opened its session
       (POST /session, format raffle) and started its game (POST /host/game): both ended the running quiz, scores and
       all, with no word to anybody; back on the trivia console Next question said "This game is not running".
   M2. The raffle and bingo consoles close the night on End game. One left open on the bar tablet after the quiz
       started on the host's tablet ended the quiz mid-question, closed the night and billed it.

   The real game Worker runs on tools/rig-game-worker.js (network and database are fakes); the raffle console's
   gameOnAsk and closeNight, the bingo console's close, and vp-session.js closeSession / closeOpenSessions are lifted
   from the shipped pages and run with stubs.

   Run: jsc tools/test-raffle-keeps-game-20dec.js   (from the repo root) */
load('tools/rig-game-worker.js');

var S = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', G = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', SET = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
function world(fmt) {
  DB = { vp_venues: [{ id: VENUE, name: 'Test Pub', slug: 'test-pub', status: 'active', join_code: 'ACDEFG', au_state: 'QLD', max_players: 100 }],
         vp_venue_groups: [], vp_venue_settings: [],
         vp_sessions: [{ id: S, venue_id: VENUE, status: 'running', join_code: 'ACDEFG', lobby_format: fmt || 'trivia', state_version: 5,
                         opened_at: new Date(NOWMS - 3600e3).toISOString(), created_at: new Date(NOWMS - 3600e3).toISOString(), plan_cap_at_start: 100 }],
         vp_players: [], vp_games: [], vp_trivia_games: [], vp_questions: [], vp_trivia_answers: [], vp_admin_audit: [],
         vp_raffle_games: [], vp_raffle_results: [], vp_session_events: [], vp_bingo_draws: [], __events: [] };
  if (fmt) DB.vp_games.push({ id: G, session_id: S, seq: 1, format: fmt, status: 'running', started_at: new Date(NOWMS - 1800e3).toISOString(),
                              config: { question_seqs: [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20], round_size: 10 } });
  if (fmt === 'trivia') {
    DB.vp_trivia_games.push({ game_id: G, question_set_id: SET, current_seq: 10, phase: 'revealed' });
    for (var i = 1; i <= 20; i++) DB.vp_questions.push({ id: 'dddddddd-dddd-4ddd-8ddd-' + ('00000000000' + i).slice(-12), set_id: SET, seq: i, question: 'Q' + i, options: ['a','b','c','d'], correct_index: 0 });
  }
}
function game() { return DB.vp_games.filter(function (g) { return g.id === G; })[0]; }
function sess() { return DB.vp_sessions[0]; }
var RAFFLE = { session_id: S, format: 'raffle', range_min: 1, range_max: 200, winners: 1, time_to_present: 60, spin_seconds: 4, allow_redraw: false,
               leading_zeros: true, jackpot_on: false, prize: 'Meat tray', prize_type: 'other' };
function body(extra) { var o = {}; for (var k in RAFFLE) o[k] = RAFFLE[k]; for (var x in (extra || {})) o[x] = extra[x]; return o; }
var charged = 0, _charge = chargeNightOverage;
chargeNightOverage = async function () { charged++; };

var done = false;
(async function () {
  print('M1. The raffle at the trivia round break (round 1 of 2 revealed, the quiz still running)');
  world('trivia');
  BODY = { venue_id: VENUE, format: 'raffle', road: 'room' };
  var r = await handleCreateSession(null, ENV, json);
  show('a. raffle Open (POST /session) over a running quiz: refused 409 game_on, saying trivia ends', r.status === 409 && r.body.code === 'game_on' && /^Trivia is still on\./.test(r.body.error) && JSON.stringify(r.body.running) === '["trivia"]', JSON.stringify(r));
  show('b. ...and the quiz is still running, the lobby still trivia', game().status === 'running' && sess().lobby_format === 'trivia', game().status + ' ' + sess().lobby_format);
  BODY = body();
  r = await handleHostGame(null, ENV, json);
  show('c. raffle start (POST /host/game) on the night it already holds: refused 409 game_on', r.status === 409 && r.body.code === 'game_on', JSON.stringify(r).slice(0, 200));
  show('d. ...the quiz still running, no raffle game written', game().status === 'running' && DB.vp_games.length === 1 && DB.vp_raffle_games.length === 0, game().status + ' games ' + DB.vp_games.length);
  BODY = { game_id: G, from_seq: 10 };
  r = await handleHostQuestion(null, ENV, json);
  show('e. back on the trivia console, Next question opens round 2 (Q11)', r.status === 200 && r.body.qseq === 11, JSON.stringify(r).slice(0, 160));
  show('f. the words carry no em dash', !/—/.test(gameOnWords(['trivia', 'musical'])) && gameOnWords(['trivia', 'musical']).indexOf('Trivia and Musical bingo are still on.') === 0, gameOnWords(['trivia', 'musical']));

  print('The host said yes: the raffle ends it, as a raffle always did');
  world('trivia');
  BODY = { venue_id: VENUE, format: 'raffle', road: 'room', end_game: true };
  r = await handleCreateSession(null, ENV, json);
  show('g. end_game:true opens the raffle night and the quiz ends', r.status === 200 && r.body.session_id === S && game().status === 'finished', JSON.stringify(r).slice(0, 120) + ' ' + game().status);
  BODY = body({ end_game: true });
  r = await handleHostGame(null, ENV, json);
  show('h. ...and the raffle game starts', r.status === 200 && r.body.format === 'raffle', JSON.stringify(r).slice(0, 160));
  world('trivia');
  BODY = body({ end_game: true });
  r = await handleHostGame(null, ENV, json);
  show('i. /host/game with end_game:true: the raffle starts and the quiz is finished', r.status === 200 && game().status === 'finished', r.status + ' ' + game().status);

  print('Musical bingo and bingo are asked about the same way; nothing else changes');
  world('musical_bingo');
  BODY = { venue_id: VENUE, format: 'raffle', road: 'room' };
  r = await handleCreateSession(null, ENV, json);
  show('j. musical bingo running: refused, "Musical bingo is still on", still running', r.status === 409 && /^Musical bingo is still on\./.test(r.body.error) && game().status === 'running', JSON.stringify(r).slice(0, 200));
  world('bingo90');
  BODY = body();
  r = await handleHostGame(null, ENV, json);
  show('k. a bingo night running: refused, "Bingo is still on"', r.status === 409 && /^Bingo is still on\./.test(r.body.error) && game().status === 'running', JSON.stringify(r).slice(0, 200));
  world('raffle');
  BODY = { venue_id: VENUE, format: 'raffle', road: 'room' };
  r = await handleCreateSession(null, ENV, json);
  show('l. CONTROL: a raffle running (its own reload) is never refused', r.status === 200 && game().status === 'running', JSON.stringify(r).slice(0, 120));
  world(null);
  BODY = body();
  r = await handleHostGame(null, ENV, json);
  show('m. CONTROL: nothing else on: the raffle starts as before', r.status === 200 && r.body.format === 'raffle', JSON.stringify(r).slice(0, 120));
  world('musical_bingo');
  BODY = { venue_id: VENUE, format: 'trivia', road: 'room' };
  r = await handleCreateSession(null, ENV, json);
  show('n. CONTROL: trivia opened over musical bingo is the one-game rule, unchanged (musical ends)', r.status === 200 && game().status === 'finished', r.status + ' ' + game().status);
  world('trivia'); var _get = sbGet;
  sbGet = async function (env, table, q) { if (table === 'vp_games' && /status=eq\.running&select=id,format$/.test(q)) throw new Error('db down'); return _get.apply(this, arguments); };
  BODY = body(); r = await handleHostGame(null, ENV, json); sbGet = _get;
  show('o. a failed read refuses nothing: the start goes ahead as before', r.status === 200, String(r.status));

  print('M2. A console\'s close never ends another console\'s game');
  world('trivia'); charged = 0;
  BODY = { session_id: S, format: 'raffle' };
  r = await handleSessionClose(null, ENV, json);
  show('p. the raffle console\'s End game while the quiz runs: night kept (200 kept), quiz running, nothing billed', r.status === 200 && r.body.status === 'kept' && game().status === 'running' && sess().status === 'running' && !sess().ended_at && charged === 0, JSON.stringify(r) + ' ' + game().status + ' charged ' + charged);
  BODY = { session_id: S, format: 'bingo' };
  r = await handleSessionClose(null, ENV, json);
  show('q. the bingo console\'s End game the same', r.status === 200 && r.body.status === 'kept' && game().status === 'running', JSON.stringify(r));
  BODY = { session_id: S, format: 'trivia' };
  r = await handleSessionClose(null, ENV, json);
  show('r. CONTROL: the trivia console closing its own night closes it (as before)', r.status === 200 && r.body.status === 'finished' && sess().status === 'finished' && charged === 1, JSON.stringify(r) + ' charged ' + charged);
  world('trivia'); charged = 0;
  BODY = { session_id: S };
  r = await handleSessionClose(null, ENV, json);
  show('s. CONTROL: a close with no format (an older page, a sign-out) is exactly as before', r.status === 200 && r.body.status === 'finished' && game().status === 'finished' && charged === 1, JSON.stringify(r));
  world('raffle'); charged = 0;
  BODY = { session_id: S, format: 'raffle' };
  r = await handleSessionClose(null, ENV, json);
  show('t. CONTROL: the raffle console closing a night with only its raffle closes it', r.status === 200 && r.body.status === 'finished' && sess().status === 'finished', JSON.stringify(r));
  world('bingo90');
  BODY = { session_id: S, format: 'raffle' };
  r = await handleSessionClose(null, ENV, json);
  show('u. CONTROL: a bingo row left running does not hold a raffle close (only trivia and musical do)', r.status === 200 && r.body.status === 'finished', JSON.stringify(r));

  print('The pages');
  var rh = readFile('venueplay/app/raffle/host.html'), ix = readFile('venueplay/app/index.html'), vs = readFile('venueplay/app/vp-session.js');
  function liftFrom(text, name) {
    var m = new RegExp('function ' + name + '\\s*\\(').exec(text); if (!m) throw new Error('no ' + name);
    var i = text.indexOf('{', m.index), d = 0, j, q = null;
    for (j = i; j < text.length; j++) { var c = text[j], n = text[j + 1];
      if (q) { if (c === '\\') { j++; continue; } if (c === q) q = null; continue; }
      if (c === '/' && n === '/') { j = text.indexOf('\n', j); continue; }
      if (c === '/' && n === '*') { j = text.indexOf('*/', j + 2) + 1; continue; }
      if (c === '"' || c === "'") { q = c; continue; }
      if (c === '{') d++; else if (c === '}') { d--; if (!d) break; } }
    return text.slice(m.index, j + 1);
  }
  var calls = [], asked = [], answer = true, first = true;
  var apiPost = function (p, b) { calls.push([p, b]); if (first) { first = false; var e = new Error('Trivia is still on. x'); e.status = 409; e.code = 'game_on'; return Promise.reject(e); } return Promise.resolve({ ok: true }); };
  var vpAsk = function (m, o) { asked.push([m, o]); return Promise.resolve(answer); };
  var gameOnAsk = eval('(' + liftFrom(rh, 'gameOnAsk') + ')');
  var got = null, err = null;
  gameOnAsk('/session', { venue_id: 'v', format: 'raffle' }).then(function (x) { got = x; }, function (e) { err = e; }); drainMicrotasks();
  show('v. raffle console: a game_on refusal asks the host with the Worker\'s words, then sends again with end_game:true', asked.length === 1 && asked[0][0] === 'Trivia is still on. x' && calls.length === 2 && calls[1][1].end_game === true && calls[0][1].end_game === undefined && got && got.ok, JSON.stringify([calls, asked]));
  calls = []; asked = []; answer = false; first = true; got = null; err = null;
  gameOnAsk('/host/game', { session_id: 's', format: 'raffle' }).then(function (x) { got = x; }, function (e) { err = e; }); drainMicrotasks();
  show('w. ...Not now: nothing is sent again and the draw stops with words', calls.length === 1 && err && /has not started/.test(err.message), JSON.stringify(calls) + ' ' + (err && err.message));
  show('x. raffle console: Open and Start both go through gameOnAsk', /return gameOnAsk\("\/session",\{ venue_id:G\.venueId, format:"raffle"/.test(rh) && /return gameOnAsk\("\/host\/game",\{\s*session_id:G\.sessionId, format:"raffle"/.test(rh), '');
  show('y. raffle readApi carries the Worker\'s code', /e\.status=res\.status; e\.code=\(d&&d\.code\)\|\|"";/.test(liftFrom(rh, 'readApi')), '');
  var cn = liftFrom(rh, 'closeNight');
  show('z. raffle End game closes the night as the raffle', /VP\.closeSession\(sid, "raffle"\)/.test(cn), cn);
  show('aa. bingo End game and Close lobby close the night as bingo', /gameApiPost\("\/session\/close", \{ session_id: G\.sessionId, format: "bingo" \}\)/.test(ix) && /VP\.closeSession\(_sid, "bingo"\)/.test(liftFrom(ix, 'cancelLobby')), '');

  // vp-session.js: closeSession(id, format) sends the format; with none, the body is as before.
  var store = {}, sent = [];
  var localStorage = { getItem: function (k) { return store[k] == null ? null : store[k]; }, setItem: function (k, v) { store[k] = String(v); }, removeItem: function (k) { delete store[k]; } };
  var OPEN_KEY = 'vpOpenSessions', LEGACY_KEY = 'vpOpenSession', GAME_API = 'https://game', HELD_FOR_MS = 60000, _mine = {}, _ctx = null;
  var getClient = function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: 't', user: { id: 'u' } } } }); } } }; };
  var fetch = function (u, o) { sent.push([u, JSON.parse(o.body)]); return Promise.resolve({ status: 200 }); };
  ['readOpenSessions', 'writeOpenSessions', 'currentUid', 'heldByAnotherPage', 'closeOpenSessions', 'closeSession'].forEach(function (n) { eval(liftFrom(vs, n).replace(/^function (\w+)/, '$1 = function')); });
  closeSession('S-1', 'raffle'); drainMicrotasks();
  show('bb. VP.closeSession(id, "raffle") posts { session_id, format: "raffle" }', sent.length === 1 && sent[0][1].session_id === 'S-1' && sent[0][1].format === 'raffle', JSON.stringify(sent));
  sent = []; closeSession('S-2'); drainMicrotasks();
  show('cc. CONTROL: VP.closeSession(id) posts exactly { session_id } as before', sent.length === 1 && JSON.stringify(sent[0][1]) === '{"session_id":"S-2"}', JSON.stringify(sent));
  done = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + e.stack); bad++; });
drainMicrotasks();
chargeNightOverage = _charge;
if (!done) { print('  FAIL the test did not run to the end'); bad++; }
if (bad) throw new Error('raffle keeps game: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
