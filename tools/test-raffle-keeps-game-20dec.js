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
  show('f. the words carry no em dash', !/—/.test(gameOnWords(['trivia', 'musical'])) && gameOnWords(['trivia', 'musical']).indexOf('Trivia and musical bingo are still on.') === 0, gameOnWords(['trivia', 'musical']));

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
  print('Release 12 gate (tv-takeover R3): a bingo the host FINISHED (Finish this game, winner on the TV) is not "still on"');
  function draw(sid, fin, ago) { DB.vp_bingo_draws.push({ id: 'eeeeeeee-eeee-4eee-8eee-' + ('00000000000' + DB.vp_bingo_draws.length).slice(-12), venue_id: VENUE, session_id: sid,
    created_at: new Date(NOWMS - ago * 1000).toISOString(), finished_at: fin ? new Date(NOWMS - 60e3).toISOString() : null }); }
  world('bingo90'); draw(S, true, 900);
  BODY = body();
  r = await handleHostGame(null, ENV, json);
  show('k2. bingo finished on the record (its draw finished): the raffle starts with no question, the finished bingo ends as before', r.status === 200 && r.body.format === 'raffle' && game().status === 'finished', JSON.stringify(r).slice(0, 200) + ' ' + game().status);
  world('bingo90'); draw(S, true, 900);
  BODY = { venue_id: VENUE, format: 'raffle', road: 'room' };
  r = await handleCreateSession(null, ENV, json);
  show('k3. ...and the raffle Open (POST /session) the same', r.status === 200 && r.body.session_id === S, JSON.stringify(r).slice(0, 200));
  world('bingo90'); draw(S, true, 900); draw(S, false, 60);
  BODY = body();
  r = await handleHostGame(null, ENV, json);
  show('k4. a New game after it (a fresh draw, not finished): asked again, bingo running', r.status === 409 && r.body.code === 'game_on' && game().status === 'running', JSON.stringify(r).slice(0, 200));
  world('bingo90'); draw('ffffffff-ffff-4fff-8fff-fffffffffff9', true, 900);
  BODY = body();
  r = await handleHostGame(null, ENV, json);
  show('k5. a finished draw from another night proves nothing: asked', r.status === 409 && r.body.code === 'game_on', JSON.stringify(r).slice(0, 200));
  world('bingo90'); draw(S, true, 900); _get = sbGet;
  sbGet = async function (env, table) { if (table === 'vp_bingo_draws') throw new Error('db down'); return _get.apply(this, arguments); };
  BODY = body(); r = await handleHostGame(null, ENV, json); sbGet = _get;
  show('k6. the draw read failing keeps the question (never ends a game unasked)', r.status === 409 && r.body.code === 'game_on' && game().status === 'running', JSON.stringify(r).slice(0, 200));
  world('trivia'); draw(S, true, 900);
  BODY = body();
  r = await handleHostGame(null, ENV, json);
  show('k7. CONTROL: a finished bingo draw never lets a running quiz go unasked', r.status === 409 && /^Trivia is still on\./.test(r.body.error), JSON.stringify(r).slice(0, 200));
  world('bingo90'); game().started_at = new Date(NOWMS - 120e3).toISOString(); draw(S, true, 900);
  DB.vp_bingo_draws[0].finished_at = new Date(NOWMS - 600e3).toISOString();
  BODY = body();
  r = await handleHostGame(null, ENV, json);
  show('k8. New game after Finish whose draw never opened (its bingo row started after the last draw finished): asked, bingo running (review r1 M1)', r.status === 409 && r.body.code === 'game_on' && game().status === 'running', JSON.stringify(r).slice(0, 200) + ' ' + game().status);
  world('bingo90'); draw(S, true, 900); _get = sbGet;
  sbGet = async function (env, table, q) { if (table === 'vp_games' && /select=format,started_at$/.test(q)) throw new Error('db down'); return _get.apply(this, arguments); };
  BODY = body(); r = await handleHostGame(null, ENV, json); sbGet = _get;
  show('k6b. the running-games read failing keeps the question (review r2 L1)', r.status === 409 && r.body.code === 'game_on' && game().status === 'running', JSON.stringify(r).slice(0, 200));

  print('Review r2 M1b: a real-balls New game whose end report, draw open and start report were ALL lost (wifi at the tap)');
  var ixh = readFile('venueplay/app/index.html');
  var netUp = false, opens = 0;
  var Gs = { caller: true, status: 'running', drawId: null, drawOpening: null, drawRefused: false, halt: false, undo: null, gen: 7, sessionId: S };
  var callerDrawAgain = (function () {
    var G = Gs, __ctx = { venue: { id: VENUE } }, DRAW_CALL_MS = 4000, saveGame = function () {}, showRoundPin = function () {}, oursNow = function () {};
    var pubTermsAnswer = function () { return false; }, pubTermsUndo = function () {}, isRefusal = function (r) { return !!r && r.status >= 400 && r.status < 500; }, serverRefused = function () {};
    var window = { VP: { gameApiCall: function (path, b) {
      opens++;
      if (!netUp) return Promise.reject(new Error('offline'));
      BODY = b; return handleBingoDrawStart(null, ENV, json).then(function (x) { return { status: x.status, json: x.body }; });
    } } }, VP = window.VP;
    return eval('(' + liftFrom(ixh, 'callerDrawAgain') + ')');
  })();
  world('bingo90'); draw(S, true, 900);                       // game 1's row and its finished draw: all game 2 left on the record
  callerDrawAgain(); await Gs.drawOpening;
  show('m1. the next number with the wifi still down: one open tried, no draw, nothing broken', opens === 1 && Gs.drawId === null && Gs.drawOpening === null && DB.vp_bingo_draws.length === 1, 'opens ' + opens + ' draws ' + DB.vp_bingo_draws.length);
  netUp = true;
  callerDrawAgain(); callerDrawAgain();                       // two numbers tapped quickly: one open in flight at a time
  await Gs.drawOpening;
  show('m2. the wifi back, the next number opens game 2\'s draw: ONE open, the draw unfinished', opens === 2 && !!Gs.drawId && DB.vp_bingo_draws.filter(function (d) { return !d.finished_at; }).length === 1 && DB.vp_bingo_draws.length === 2, 'opens ' + opens + ' ' + JSON.stringify(DB.vp_bingo_draws.map(function (d) { return [d.session_id === S, !!d.finished_at]; })));
  callerDrawAgain();
  show('m3. ...and the numbers after it open nothing more', opens === 2, 'opens ' + opens);
  BODY = body();
  r = await handleHostGame(null, ENV, json);
  show('m4. the meat tray raffle now ASKS "Bingo is still on", and game 2 keeps running', r.status === 409 && r.body.code === 'game_on' && game().status === 'running', JSON.stringify(r).slice(0, 200));
  var o0 = opens; Gs.drawId = null; Gs.undo = { snap: 1 }; callerDrawAgain();
  Gs.undo = null; Gs.caller = false; callerDrawAgain();
  Gs.caller = true; Gs.drawRefused = true; callerDrawAgain();
  Gs.drawRefused = false; Gs.status = 'won'; callerDrawAgain();
  show('m5. never in the undo window (its first number opens the draw), never on a phone night (ensureDraw), never after a refusal or once the game is over', opens === o0, 'opens ' + (opens - o0));
  show('m6. callerCall asks again AFTER commitBall (so the undo window\'s own open is in flight first)', /commitBall\(n, false\);[^\n]*\n\s*callerDrawAgain\(\);/.test(liftFrom(ixh, 'callerCall')), '');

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
  show('u. a bingo game in play on another tablet holds a raffle close too (review r1 S1: a raffle START already protects it)', r.status === 200 && r.body.status === 'kept' && game().status === 'running' && sess().status === 'running', JSON.stringify(r));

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
  show('aa. bingo End game (through VP.closeSession, so its record goes with the answer) and Close lobby close the night as bingo', /if\(VP\.closeSession\) VP\.closeSession\(G\.sessionId, "bingo"\); else VP\.gameApiPost\("\/session\/close", \{ session_id: G\.sessionId, format: "bingo" \}\)/.test(ix) && /VP\.closeSession\(_sid, "bingo"\)/.test(liftFrom(ix, 'cancelLobby')), '');
  show('ab. bingo and raffle note the night they open with their format (every noteOpenSession on both pages)', (ix.match(/VP\.noteOpenSession\([^)]*\)/g) || []).length === 3 && (ix.match(/VP\.noteOpenSession\([^)]*\)/g) || []).every(function (c) { return /, "bingo", bingoCid\(\)$/.test(c); }) && /VP\.noteOpenSession\(r\.session_id, G\.venueId, "raffle"\)/.test(rh), JSON.stringify(ix.match(/VP\.noteOpenSession\([^)]*\)/g)));
  show('ac. the raffle question focuses Not now (Enter is the safe answer)', /no:"Not now", focusNo:true/.test(liftFrom(rh, 'gameOnAsk')) && /else if \(opts\.focusNo && no\) no\.focus\(\);/.test(readFile('venueplay/app/vp-ask.js')), '');
  var sd = liftFrom(rh, 'startDraw');
  show('ad. the raffle asks BEFORE it takes the TV or spins: ensureRaffleGame runs before the TV claim, the announce and the spin', sd.indexOf('    if(!startDraw._ready && !(G.gameId && G.gameSig===raffleSig())){\n      G.busy=true; drawBtnBusy();\n      ensureRaffleGame().then(function(){ G.busy=false; drawBtnIdle(); startDraw._ready=true;') > 0 && sd.indexOf('ensureRaffleGame().then(function(){ G.busy=false;') < sd.indexOf('TVC.whenShowing') && sd.indexOf('TVC.whenShowing') < sd.indexOf('sendDrawing()'), '');

  // vp-session.js: closeSession(id, format) sends the format; with none, the body is as before.
  var store = {}, sent = [];
  var localStorage = { getItem: function (k) { return store[k] == null ? null : store[k]; }, setItem: function (k, v) { store[k] = String(v); }, removeItem: function (k) { delete store[k]; } };
  var OPEN_KEY = 'vpOpenSessions', LEGACY_KEY = 'vpOpenSession', GAME_API = 'https://game', HELD_FOR_MS = 60000, _mine = {}, _ctx = null;
  var getClient = function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: 't', user: { id: 'u' } } } }); } } }; };
  var fetch = function (u, o) { sent.push([u, JSON.parse(o.body)]); return Promise.resolve({ status: 200 }); };
  var _devId = '', consoleDevice, closeBody, STAMP_EVERY_MS = 20000, _stampIv = 1;
  ['readOpenSessions', 'writeOpenSessions', 'currentUid', 'heldByAnotherPage', 'consoleDevice', 'closeBody', 'noteOpenSession', 'closeOpenSessions', 'closeSession'].forEach(function (n) { eval(liftFrom(vs, n).replace(/^function (\w+)/, '$1 = function')); });
  closeSession('S-1', 'raffle'); drainMicrotasks();
  show('bb. VP.closeSession(id, "raffle") posts { session_id, format: "raffle" }', sent.length === 1 && sent[0][1].session_id === 'S-1' && sent[0][1].format === 'raffle', JSON.stringify(sent));
  sent = []; closeSession('S-2'); drainMicrotasks();
  show('cc. CONTROL: VP.closeSession(id) posts exactly { session_id } as before', sent.length === 1 && JSON.stringify(sent[0][1]) === '{"session_id":"S-2"}', JSON.stringify(sent));

  print('Review r1 M1: the bar tablet signs out (or its 4 hour shift ends) after its End game was kept');
  async function closeAsSent() { BODY = sent[sent.length - 1][1]; return await handleSessionClose(null, ENV, json); }
  world('trivia'); charged = 0; store = {}; sent = []; _mine = {};
  noteOpenSession(S, VENUE, 'bingo');                    // the bingo lobby earlier on the bar tablet
  closeOpenSessions(); drainMicrotasks();                 // sign-out (endShift / VP.signOut) with the record still there
  r = await closeAsSent();
  show('dd. bingo tablet sign-out posts format bingo and the quiz on the host tablet survives, not billed', sent.length === 1 && sent[0][1].format === 'bingo' && r.body.status === 'kept' && game().status === 'running' && sess().status === 'running' && charged === 0, JSON.stringify(sent) + ' ' + JSON.stringify(r.body));
  world('trivia'); charged = 0; store = {}; sent = []; _mine = {};
  noteOpenSession(S, VENUE, 'raffle'); closeOpenSessions(); drainMicrotasks();
  r = await closeAsSent();
  show('ee. a raffle console left open, then signed out: kept, the quiz running', sent[0][1].format === 'raffle' && r.body.status === 'kept' && game().status === 'running', JSON.stringify(sent));
  // The 4 hour forced sign-out: the shipped checkShift, past SHIFT_MAX, on a page with no game on it.
  world('trivia'); charged = 0; store = {}; sent = []; _mine = {};
  noteOpenSession(S, VENUE, 'bingo');
  var SHIFT_KEY = 'vpShiftStart', SHIFT_MAX = 4 * 3600 * 1000, SHIFT_WARN = 15 * 60 * 1000, _shiftIv = null, _shiftSignOutOnly = false, signedOut = 0;
  var gameIsLive = function () { return false; }, shiftNotice = function () {}, signOut = function () { signedOut++; }, setTimeout = function () { return 0; }, clearInterval = function () {};
  store[SHIFT_KEY] = String(Date.now() - SHIFT_MAX - 1000);
  eval(liftFrom(vs, 'checkShift').replace(/^function (\w+)/, '$1 = function'));
  checkShift(); drainMicrotasks();
  r = await closeAsSent();
  show('ff. the 4 hour forced sign-out on the bar tablet closes as bingo: kept, the quiz running, signed out', sent.length === 1 && sent[0][1].format === 'bingo' && r.body.status === 'kept' && game().status === 'running' && signedOut === 1, JSON.stringify(sent) + ' signed out ' + signedOut);
  store = {}; sent = []; _mine = {};
  noteOpenSession('S-9', VENUE, 'raffle'); noteOpenSession('S-9', VENUE);
  closeOpenSessions(); drainMicrotasks();
  show('gg. a record reused by a console that names no format (trivia) loses the old one: closes as before', sent.length === 1 && JSON.stringify(sent[0][1]) === '{"session_id":"S-9"}', JSON.stringify(sent));
  world('trivia'); charged = 0; store = {}; sent = []; _mine = {};
  noteOpenSession(S, VENUE); closeOpenSessions(); drainMicrotasks();
  r = await closeAsSent();
  show('hh. CONTROL: a record with no format (trivia, musical, older pages) closes the night as before', sent[0][1].format === undefined && r.body.status === 'finished' && charged === 1, JSON.stringify(r.body));
  done = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + e.stack); bad++; });
drainMicrotasks();
chargeNightOverage = _charge;
if (!done) { print('  FAIL the test did not run to the end'); bad++; }
if (bad) throw new Error('raffle keeps game: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
