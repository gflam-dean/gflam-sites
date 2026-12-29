/* TRIVIA AND MUSICAL BINGO ASK BEFORE ENDING A RUNNING GAME (Dean YES, 22 Dec 2026, INBOX 1318 t20).
   A raffle started over a running game of another kind already asks "... still on. Starting the raffle now ends it"
   (games breaker, 20 Dec, gameOnAsk on the raffle console). Starting trivia or musical bingo ended it with no word.
   Now the trivia and musical consoles send ask_first:true on their Open lobby (POST /session) and Start (POST /host/game);
   the Worker refuses 409 game_on while a game of ANOTHER kind runs in that night, the console asks, Yes sends the same
   call again with end_game:true (old game ended once, new one started once), No or closing the box changes nothing.
   A call with no ask_first (any older console, any direct call) behaves exactly as before: it ends the running game.
   A second round of the SAME game (trivia round 2, musical New game) is never asked.

   The real game Worker runs on tools/rig-game-worker.js; the consoles' gameOnAsk is lifted from the shipped pages and
   its apiPost is the real Worker handler.

   Run: jsc tools/test-ask-before-ending-22dec.js   (from the repo root) */
load('tools/rig-game-worker.js');

var S = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', G = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', SET = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
function world(fmt) {
  DB = { vp_venues: [{ id: VENUE, name: 'Test Pub', slug: 'test-pub', status: 'active', join_code: 'ACDEFG', au_state: 'QLD', max_players: 100, created_at: '2026-01-01T00:00:00Z' }],
         vp_venue_groups: [], vp_venue_settings: [],
         vp_sessions: [{ id: S, venue_id: VENUE, status: 'running', join_code: 'ACDEFG', lobby_format: fmt || 'trivia', state_version: 5, paper: null,
                         opened_at: new Date(NOWMS - 3600e3).toISOString(), created_at: new Date(NOWMS - 3600e3).toISOString(), plan_cap_at_start: 100 }],
         vp_players: [], vp_games: [], vp_trivia_games: [], vp_questions: [], vp_trivia_answers: [], vp_admin_audit: [],
         vp_raffle_games: [], vp_raffle_results: [], vp_session_events: [], vp_bingo_draws: [], vp_cards: [], vp_claims: [], vp_music_games: [], vp_music_plays: [],
         vp_playlists: [], vp_playlist_songs: [], vp_bingo_games: [], vp_asked_questions: [], v_vp_trivia_leaderboard: [],
         vp_question_sets: [{ id: SET, title: 'Set', owner_venue_id: null, visibility: 'library', question_count: 20 }], __events: [] };
  for (var i = 1; i <= 20; i++) DB.vp_questions.push({ id: 'dddddddd-dddd-4ddd-8ddd-' + ('00000000000' + i).slice(-12), set_id: SET, seq: i, question: 'Q' + i, options: ['a','b','c','d'], correct_index: 0, points: 100, time_limit_s: 20 });
  if (fmt) DB.vp_games.push({ id: G, session_id: S, seq: 1, format: fmt, status: 'running', started_at: new Date(NOWMS - 1800e3).toISOString(),
                              config: { question_seqs: [1,2,3,4,5,6,7,8,9,10], round_size: 10 } });
  if (fmt === 'trivia') DB.vp_trivia_games.push({ game_id: G, question_set_id: SET, current_seq: 3, phase: 'revealed' });
}
venueInFreeMonth = async function () { return false; };
checkWeeklyFormatLimit = async function () { return null; };
stampWeeklyFormat = async function () {};
var charged = 0, _charge = chargeNightOverage;
chargeNightOverage = async function () { charged++; };
function songs(n) { var a = []; for (var i = 1; i <= n; i++) a.push({ title: 'Song ' + i, artist: 'Band ' + i }); return a; }
function row(id) { return DB.vp_games.filter(function (g) { return g.id === id; })[0]; }
function running() { return DB.vp_games.filter(function (g) { return g.status === 'running'; }); }
var TRIVIA = { session_id: S, format: 'trivia', question_set_id: SET, question_count: 10, round_size: 10, time_limit_s: 20, base_points: 100 };
var MUSICAL = { session_id: S, format: 'musical', pattern: 'one', prize: 'Meat tray', paper_count: 0, playlist: { name: 'Pub Classics', songs: songs(60) } };
function copy(o, x) { var r = {}; for (var k in o) r[k] = o[k]; for (var y in (x || {})) r[y] = x[y]; return r; }
async function call(fn, body) { BODY = body; try { return await fn(null, ENV, json); } catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; } }

/* the page's gameOnAsk, lifted out of the shipped file and run */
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
var asked, answer, sent;
var vpAsk = function (m, o) { asked.push([m, o]); return Promise.resolve(answer); };
/* the console's apiPost over the REAL Worker: same error shape as the page's readApi (status, code, message) */
var apiPost = function (path, b) {
  sent.push([path, b]);
  var fn = path === '/session' ? handleCreateSession : handleHostGame;
  return call(fn, b).then(function (r) {
    if (r.status >= 400) { var e = new Error(r.body.error || 'x'); e.status = r.status; e.code = (r.body && r.body.code) || ''; throw e; }
    return r.body;
  });
};
async function tap(ask, path, body) { asked = []; sent = []; var out = { ok: null, err: null }; try { out.ok = await ask(path, body); } catch (e) { out.err = e; } return out; }

var th = readFile('venueplay/app/trivia/host.html'), mh = readFile('venueplay/app/musical/host.html');
var TASK = th.indexOf('function gameOnAsk') >= 0 ? eval('(' + liftFrom(th, 'gameOnAsk') + ')') : function () { return Promise.reject(new Error('no gameOnAsk on the trivia console')); };
var MASK = mh.indexOf('function gameOnAsk') >= 0 ? eval('(' + liftFrom(mh, 'gameOnAsk') + ')') : function () { return Promise.reject(new Error('no gameOnAsk on the musical console')); };

var done = false;
(async function () {
  var r, o;
  print('Trivia: another game is running (musical bingo)');
  world('musical_bingo'); answer = true;
  o = await tap(TASK, '/host/game', copy(TRIVIA));
  show('a. tap Start: the host is asked once, naming musical bingo and trivia', asked.length === 1 && /^Musical bingo is still on\./.test(asked[0][0]) && /start trivia/.test(asked[0][0]), JSON.stringify(asked));
  show('b. the first call carried ask_first:true and the second end_game:true', sent.length === 2 && sent[0][1].ask_first === true && sent[0][1].end_game === undefined && sent[1][1].end_game === true, JSON.stringify(sent.map(function (s) { return [s[0], s[1].ask_first, s[1].end_game]; })));
  show('c. Yes: the old game is ended once and the new one started once', o.ok && o.ok.format === 'trivia' && row(G).status === 'finished' && running().length === 1 && running()[0].format === 'trivia' && DB.vp_games.length === 2, o.err ? o.err.message : JSON.stringify(DB.vp_games.map(function (g) { return g.format + ':' + g.status; })));
  world('musical_bingo'); answer = false;
  o = await tap(TASK, '/host/game', copy(TRIVIA));
  show('d. No: nothing is sent again, the host sees words, the musical game still runs, no trivia game exists', asked.length === 1 && sent.length === 1 && o.err && /Trivia has not started/.test(o.err.message) && row(G).status === 'running' && DB.vp_games.length === 1, o.err ? o.err.message : '');
  show('e. closing the box (the page answers no) is the same as No', asked[0] && asked[0][1] && asked[0][1].no === 'Not now' && asked[0][1].focusNo === true, JSON.stringify(asked[0] && asked[0][1]));
  world('musical_bingo'); answer = true;
  o = await tap(TASK, '/session', { venue_id: VENUE, format: 'trivia', road: 'room' });
  show('f. Open lobby for trivia over the running musical game asks too, Yes opens it and ends the old game', asked.length === 1 && /start trivia/.test(asked[0][0]) && o.ok && row(G).status === 'finished', o.err ? o.err.message : JSON.stringify(asked));
  world('musical_bingo'); answer = false;
  o = await tap(TASK, '/session', { venue_id: VENUE, format: 'trivia', road: 'room' });
  show('g. ...No on Open lobby: musical still running, lobby format untouched', o.err && row(G).status === 'running' && DB.vp_sessions[0].lobby_format === 'musical_bingo', DB.vp_sessions[0].lobby_format);
  world('bingo90'); answer = true;
  o = await tap(TASK, '/host/game', copy(TRIVIA));
  show('h. a running bingo game is named too: "Bingo is still on"', asked.length === 1 && /^Bingo is still on\./.test(asked[0][0]), JSON.stringify(asked[0]));
  world('raffle'); answer = true;
  o = await tap(TASK, '/host/game', copy(TRIVIA));
  show('h2. a running raffle is named too: "The raffle is still on"', asked.length === 1 && /^The raffle is still on\./.test(asked[0][0]), JSON.stringify(asked[0]));

  print('Trivia: nothing else running, or only trivia');
  world(); answer = true;
  o = await tap(TASK, '/host/game', copy(TRIVIA));
  show('i. no running game: it starts straight away, no question, one call', asked.length === 0 && sent.length === 1 && o.ok && o.ok.format === 'trivia' && running().length === 1, o.err ? o.err.message : '');
  world('trivia');
  o = await tap(TASK, '/host/game', copy(TRIVIA));
  show('j. round 2 of the same night (trivia running): no question, the old round ends as it always did', asked.length === 0 && sent.length === 1 && o.ok && row(G).status === 'finished' && running().length === 1, o.err ? o.err.message : '');
  world('musical_bingo');
  r = await call(handleHostGame, copy(TRIVIA));
  show('k. SAFETY NET: a direct call with no ask_first behaves as today: the musical game ends, trivia starts', r.status === 200 && row(G).status === 'finished' && running().length === 1 && running()[0].format === 'trivia', r.status + ' ' + JSON.stringify(r.body).slice(0, 120));
  world('musical_bingo');
  r = await call(handleHostGame, copy(TRIVIA, { ask_first: true }));
  show('l. the Worker refuses ask_first over another game: 409 game_on, running: ["musical"], nothing ended', r.status === 409 && r.body.code === 'game_on' && JSON.stringify(r.body.running) === '["musical"]' && row(G).status === 'running' && DB.vp_games.length === 1, JSON.stringify(r).slice(0, 220));
  world('musical_bingo');
  r = await call(handleHostGame, copy(TRIVIA, { ask_first: true, end_game: true }));
  show('m. ask_first with end_game:true goes ahead', r.status === 200 && row(G).status === 'finished', r.status);

  print('Musical bingo: another game is running (trivia)');
  world('trivia'); answer = true;
  o = await tap(MASK, '/host/game', copy(MUSICAL));
  show('n. tap Start: asked once, "Trivia is still on ... start musical bingo", nothing started yet', asked.length === 1 && /^Trivia is still on\./.test(asked[0][0]) && /start musical bingo/.test(asked[0][0]) && sent[0][1].ask_first === true, JSON.stringify(asked));
  show('o. Yes: the call is sent again with end_game:true, the quiz is ended once and musical bingo started once', sent.length === 2 && sent[1][1].end_game === true && o.ok && row(G).status === 'finished' && running().length === 1 && /^musical/.test(running()[0].format) && DB.vp_games.length === 2, o.err ? o.err.message : JSON.stringify(DB.vp_games.map(function (g) { return g.format + ':' + g.status; })));
  world('trivia'); answer = false;
  o = await tap(MASK, '/host/game', copy(MUSICAL));
  show('p. No: nothing starts, the quiz still runs, the host sees words', asked.length === 1 && sent.length === 1 && o.err && /Musical bingo has not started/.test(o.err.message) && row(G).status === 'running' && DB.vp_games.length === 1, o.err ? o.err.message : '');
  world('trivia'); answer = true;
  o = await tap(MASK, '/session', { venue_id: VENUE, format: 'musical', road: 'room' });
  show('q. Open lobby for musical bingo over a running quiz asks too, Yes ends it', asked.length === 1 && o.ok && row(G).status === 'finished', o.err ? o.err.message : JSON.stringify(asked));
  world('trivia'); answer = false;
  o = await tap(MASK, '/session', { venue_id: VENUE, format: 'musical', road: 'room' });
  show('r. ...No on Open lobby changes nothing', o.err && row(G).status === 'running' && DB.vp_sessions[0].lobby_format === 'trivia', DB.vp_sessions[0].lobby_format);
  world(); answer = true;
  o = await tap(MASK, '/host/game', copy(MUSICAL));
  show('s. no running game: starts straight away, no question', asked.length === 0 && sent.length === 1 && o.ok && running().length === 1, o.err ? o.err.message : '');
  world('musical_bingo');
  o = await tap(MASK, '/host/game', copy(MUSICAL));
  show('t. New game of the same musical night: no question', asked.length === 0 && sent.length === 1 && o.ok && row(G).status === 'finished' && running().length === 1, o.err ? o.err.message : '');
  world('trivia');
  r = await call(handleHostGame, copy(MUSICAL));
  show('u. SAFETY NET: a direct musical call with no ask_first behaves as today: the quiz ends, musical starts', r.status === 200 && row(G).status === 'finished' && running().length === 1, r.status + ' ' + JSON.stringify(r.body).slice(0, 100));
  world('bingo90');
  r = await call(handleHostGame, copy(MUSICAL, { ask_first: true }));
  show('v. a running bingo game is asked about before musical bingo starts', r.status === 409 && JSON.stringify(r.body.running) === '["bingo"]', JSON.stringify(r).slice(0, 160));
  world('trivia');
  var demo = DB.vp_sessions[0]; demo.is_demo = true;
  r = await call(handleHostGame, copy(TRIVIA, { ask_first: true }));
  show('w. a demo night is never asked (the demo is its own night)', r.status !== 409 || r.body.code !== 'game_on', r.status + ' ' + JSON.stringify(r.body).slice(0, 100));

  print('The raffle is unchanged; the pages carry the same component');
  show('x. the raffle words with two games on: plural all through, a name capitalised only at the start (R13 words, 23 Dec 2026)', gameOnWords(['trivia', 'musical']) === 'Trivia and musical bingo are still on. Starting the raffle now ends them. Finish them with End game first, or end them and start the raffle.', gameOnWords(['trivia', 'musical']));
  show('y. trivia console: Open lobby and Start both go through gameOnAsk', /return gameOnAsk\("\/session",(?:sayWho\()?\{ venue_id:G\.venueId, format:"trivia"/.test(th) && /return gameOnAsk\("\/host\/game",\{\s*session_id:G\.sessionId, format:"trivia"/.test(th), '');
  show('z. musical console: Open lobby and Start both go through gameOnAsk', /return gameOnAsk\("\/session",(?:sayWho\()?\{ venue_id:G\.venueId, format:"musical"/.test(mh) && /return gameOnAsk\("\/host\/game",\{\s*session_id:G\.sessionId, format:"musical"/.test(mh), '');
  show('aa. both consoles carry the Worker\'s code on the error (e.code)', /e\.status=res\.status; e\.code=\(data&&data\.code\)\|\|"";/.test(th) && /e\.status=res\.status; e\.code=\(data&&data\.code\)\|\|"";/.test(mh), '');
  show('ab. the "already ours" re-say of the format (fire and forget) stays a plain apiPost: it must never raise a box on its own', (th.match(/apiPost\("\/session",(?:sayWho\()?\{ venue_id:G\.venueId, format:"trivia"/g) || []).length === 1 && (mh.match(/apiPost\("\/session",(?:sayWho\()?\{ venue_id:G\.venueId, format:"musical"/g) || []).length === 1, '');
  done = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + e.stack); bad++; });
drainMicrotasks();
chargeNightOverage = _charge;
if (!done) { print('  FAIL the test did not run to the end'); bad++; }
if (bad) throw new Error('ask before ending: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
