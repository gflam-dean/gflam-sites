/* A HOST'S GAME LEFT RUNNING ON A DEAD TABLET: THE PUB MAY END IT (Jobs row 850, Dean said yes 17 Dec 2026;
   review-r8-whole-15dec S1).

   The pub-login holds (pub-login-holds-15dec.test.js) stop the pub's own login picking up, ending or closing the host's
   running game. A host whose tablet died mid-game left the pub unable to start its own night until HQ ended it. Now the
   pub's login may END the host's game, and only once it is stale: nothing on the night for HOST_GAME_STALE_MS (20 minutes).
   Drives the REAL shipped game Worker on the rig (tools/rig-game-worker.js), with VPH_HOST_PLAN '1', a pub with no account,
   and a host (active, plan_on, with a login) whose link covers trivia and musical bingo:
     1. stale: the pub's End is answered with the line (code host_game_stale) and nothing ends; with stale_end it ends that
        game, an audit row names the pub's login and the game, config.ended_by_venue is kept, billing is not touched
     2. fresh: a recent start, question, answer, song, pickup or night event keeps it the host's, stale_end or not
     3. fails closed: any read that fails, a start that cannot be read, or a failed audit write: the game stays the host's
     4. the pub still cannot pick it up or change the host's trivia nights, stale or not; another venue's login cannot end it
     5. Open lobby offers it (stale_game) only when stale; the pub's bingo opens once it is ended
     6. /host/running tells the host's console coming back "Ended by the venue after 20 minutes with no activity."
     7. the pages: an on-page question (vpAsk, never confirm()), the console's words from the Worker

   Run from the repo root:  jsc venueplay-backend/worker/stale-host-game-850-17dec.test.js */
load('tools/rig-game-worker.js');

var HOSTLOGIN = '55555555-5555-4555-8555-555555555555', HOSTID = '66666666-6666-4666-8666-666666666666';
var PUBLOGIN = '77777777-7777-4777-8777-777777777777', MATE = '88888888-8888-4888-8888-888888888888', ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
var OTHERPUB = '99999999-9999-4999-8999-999999999990', OTHERVENUE = '22222222-2222-4222-8222-2222222222ff';
var S_HOST = '33333333-3333-4333-8333-333333333301', S_OTHER = '33333333-3333-4333-8333-333333333309';
var G_TRIV = '44444444-4444-4444-8444-444444444401', G_MUS = '44444444-4444-4444-8444-444444444402', G_OTHER = '44444444-4444-4444-8444-444444444409';
var SET = '12121212-1212-4212-8212-121212121212', Q1 = '13131313-1313-4313-8313-131313131301';
function wordsOf(name) { var m = new RegExp('const ' + name + " = ('(?:[^'\\\\]|\\\\.)*');").exec(SRC); if (!m) return '(no ' + name + ' in the Worker)'; return (0, eval)(m[1]); }
var HOST_PLAN_RUNNING_MSG = wordsOf('HOST_PLAN_RUNNING_MSG'), HOST_PLAN_RAFFLE_MSG = wordsOf('HOST_PLAN_RAFFLE_MSG'), HOST_PLAN_SET_MSG = wordsOf('HOST_PLAN_SET_MSG');
var STALE_LINE = 'Your host\'s game has had no activity for 20 minutes. End it so you can start your own night?';
var ENDED_LINE = 'Ended by the venue after 20 minutes with no activity.';
var STAFF = {};
STAFF[HOSTLOGIN] = { id: 'host-1', role: 'host' };
STAFF[PUBLOGIN] = { id: 'pub-1', role: 'manager', permissions: { advertising: true, draws_raffles: true, players_optin: false, add_hosts: false } };
STAFF[MATE] = { id: 'mate-1', role: 'host' };
var WHO = PUBLOGIN, DOWN = null, ERRS = [], CHARGED = 0;
verifyHostJwt = async function () { return WHO; };
requireStaff = async function (env, uid, venueId) {
  if (uid === ADMIN) return { id: null, role: 'owner', venue_id: venueId, is_admin: true, auth_user_id: uid };
  if (uid === OTHERPUB) { if (venueId === OTHERVENUE) return { id: 'other-1', role: 'manager', venue_id: venueId, auth_user_id: uid }; throw httpError(403, 'Not authorised: you are not staff at this venue'); }
  var s = venueId === VENUE ? STAFF[uid] : null; if (!s) throw httpError(403, 'Not authorised: you are not staff at this venue');
  return Object.assign({ venue_id: venueId, auth_user_id: uid }, s);
};
venueInFreeMonth = async function () { return false; };
checkWeeklyFormatLimit = async function () { return null; };
stampWeeklyFormat = async function () {};
chargeNightOverage = async function () { CHARGED++; };
venueByCode = async function () { return VENUE; };
abuseIpHash = async function () { return null; };
console = { log: function () {}, warn: function () {}, error: function () { ERRS.push(Array.prototype.join.call(arguments, ' ')); } };
var rigFetch = fetch;
fetch = async function (url, opts) {
  if (DOWN && String(url).indexOf('/rest/v1/' + DOWN) >= 0) return resp(503, { message: 'down' });
  return rigFetch(url, opts);
};
function ago(min) { return new Date(NOWMS - min * 60000).toISOString(); }
function reset() {
  DB = {
    vp_venues: [{ id: VENUE, name: 'Shell Tavern', status: 'active', founding_id: null, group_id: null, created_at: '2026-01-01T00:00:00Z' }],
    vp_sessions: [
      { id: S_HOST, venue_id: VENUE, join_code: 'ACDEFG', status: 'running', created_by: 'host-1', lobby_format: 'trivia', plan_cap_at_start: 0, paper: null, console_holders: null, opened_at: ago(90) }],
    vp_games: [
      { id: G_TRIV, session_id: S_HOST, seq: 1, format: 'trivia', status: 'running', config: { points: 100 }, started_at: ago(45) },
      { id: G_MUS, session_id: S_HOST, seq: 2, format: 'musical_bingo', status: 'running', config: {}, started_at: ago(45) }],
    vp_trivia_games: [{ game_id: G_TRIV, question_set_id: SET, current_seq: 4, phase: 'revealed', question_ends_at: ago(40) }],
    vp_trivia_answers: [{ game_id: G_TRIV, question_id: Q1, player_id: 'p1', answered_at: ago(41) }],
    vp_music_plays: [{ game_id: G_MUS, seq: 3, played_at: ago(39) }],
    vp_session_events: [{ session_id: S_HOST, seq: 9, created_at: ago(38) }],
    vp_players: [], vp_venue_settings: [], vp_asked_questions: [], vp_admin_audit: [], vp_bingo_draws: [], vp_question_submissions: [],
    vp_question_sets: [{ id: SET, title: 'Ann\'s Tuesday', owner_venue_id: VENUE, visibility: 'private', status: 'active', question_count: 1 }],
    vp_questions: [{ id: Q1, set_id: SET, seq: 1, question: 'Q one', options: ['A', 'B', 'C', 'D'], correct_index: 1, category: 'General' }],
    vp_host_venues: [{ id: 'l1', host_id: HOSTID, venue_id: VENUE, games: ['trivia', 'musical'], status: 'active' }],
    vp_host_accounts: [{ id: HOSTID, auth_user_id: HOSTLOGIN, status: 'active', plan_on: true }],
    vp_host_team: [{ id: 't1', host_id: HOSTID, auth_user_id: MATE, venue_ids: [VENUE] }]
  };
  LOG = []; ERRS = []; DOWN = null; ENV.VPH_HOST_PLAN = '1'; WHO = PUBLOGIN; CHARGED = 0;
}
async function call(fn, body, as, url) {
  if (as) WHO = as; BODY = body;
  try { return await fn({ url: url || 'https://game.example/x' }, ENV, json); }
  catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; }
}
function game(id) { return DB.vp_games.filter(function (g) { return g.id === id; })[0]; }
function sess(id) { return DB.vp_sessions.filter(function (s) { return s.id === id; })[0]; }
function audits() { return DB.vp_admin_audit.filter(function (a) { return a.action === 'host_game_ended_stale'; }); }
function ended() { return LOG.filter(function (l) { return l === 'EVENT game.ended'; }).length; }
function held(r) { return r.status === 403 && r.body.code === 'host_plan_running' && r.body.error === HOST_PLAN_RUNNING_MSG; }
function endIt(g, as) { return call(handleGameEnd, { game_id: g, stale_end: true }, as); }

(async function () {
  print('\n0. The set time is one named constant, 20 minutes, and the words come from it');
  show('HOST_GAME_STALE_MS is 20 minutes, the minutes in the words come from it', /\nconst HOST_GAME_STALE_MS = 20 \* 60 \* 1000;/.test(SRC) &&
    /\nconst HOST_GAME_STALE_MIN = Math\.round\(HOST_GAME_STALE_MS \/ 60000\);/.test(SRC) && (SRC.match(/HOST_GAME_STALE_MIN \+ ' minutes/g) || []).length === 2);
  show('...no dash, no VenuePlay in the lines', !/[–—]/.test(STALE_LINE + ENDED_LINE) && !/VenuePlay/.test(STALE_LINE + ENDED_LINE));
  show('...no other copy of 20 minutes in the rule (one constant)', (SRC.match(/20 \* 60 \* 1000/g) || []).length === 1, (SRC.match(/20 \* 60 \* 1000/g) || []).length);

  print('\n1. Stale (nothing for 38 minutes): the pub\'s login may end it, on its confirm');
  reset(); var r = await call(handleGameEnd, { game_id: G_TRIV });
  show('End with no confirm: 403 host_game_stale with the line and the game, nothing ended, no audit row',
    r.status === 403 && r.body.code === 'host_game_stale' && r.body.error === STALE_LINE && r.body.stale_game && r.body.stale_game.game_id === G_TRIV &&
    r.body.stale_game.idle_minutes === 38 && game(G_TRIV).status === 'running' && !audits().length && !ended(), JSON.stringify(r));
  reset(); r = await call(handleGameEnd, { game_id: G_TRIV, stale_end: 'true' });
  show('stale_end that is not exactly true: the same, nothing ended', r.status === 403 && r.body.code === 'host_game_stale' && game(G_TRIV).status === 'running', JSON.stringify(r));
  reset(); r = await endIt(G_TRIV);
  var a = audits()[0] || {};
  show('stale_end true: ended (200, ended_by_venue), only that game: the host\'s musical bingo still running',
    r.status === 200 && r.body.status === 'finished' && r.body.ended_by_venue === true && game(G_TRIV).status === 'finished' && game(G_MUS).status === 'running', JSON.stringify(r));
  show('one audit row host_game_ended_stale naming the pub\'s login and the game',
    audits().length === 1 && a.target === 'game:' + G_TRIV && a.detail && a.detail.by === PUBLOGIN && a.detail.staff_id === 'pub-1' && a.detail.game_id === G_TRIV &&
    a.detail.venue_id === VENUE && a.detail.session_id === S_HOST && a.detail.idle_minutes === 38 && a.detail.stale_after_minutes === 20, JSON.stringify(a));
  show('the audit row is written BEFORE the end', LOG.findIndex(function (l) { return /^POST vp_admin_audit/.test(l); }) < LOG.findIndex(function (l) { return /^PATCH vp_games/.test(l); }), JSON.stringify(LOG));
  show('the game keeps config.ended_by_venue, and its own config', game(G_TRIV).config.ended_by_venue && game(G_TRIV).config.ended_by_venue.by === 'pub-1' && game(G_TRIV).config.points === 100, JSON.stringify(game(G_TRIV).config));
  show('one game.ended, saying ended_by_venue', ended() === 1 && DB.__events.some(function (e) { return e.type === 'game.ended' && e.payload.ended_by_venue === true && e.payload.game_id === G_TRIV; }));
  show('nothing about billing: no charge, the night still open, no billing table touched', CHARGED === 0 && sess(S_HOST).status === 'running' &&
    !LOG.some(function (l) { return /^(POST|PATCH) (vp_host_charges|vp_billing|vp_overage|vp_sessions|vp_host_accounts|vp_venues)/.test(l); }), JSON.stringify(LOG));
  r = await endIt(G_TRIV);
  show('a second End: already, no second row or event', r.status === 200 && r.body.already === true && audits().length === 1 && ended() === 1, JSON.stringify(r));
  reset(); r = await endIt(G_MUS);
  show('the host\'s musical bingo, stale: ended the same way, with its row', r.status === 200 && game(G_MUS).status === 'finished' && audits().length === 1 && audits()[0].detail.format === 'musical_bingo', JSON.stringify(r));

  print('\n2. Fresh: anything from the last 20 minutes keeps it the host\'s, confirm or not');
  var fresh = [
    ['started 5 minutes ago', function () { game(G_TRIV).started_at = ago(5); }],
    ['a question asked (its deadline) 10 minutes ago', function () { DB.vp_trivia_games[0].question_ends_at = ago(10); }],
    ['a question still open (deadline ahead)', function () { DB.vp_trivia_games[0].question_ends_at = ago(-1); }],
    ['an answer in 19 minutes ago', function () { DB.vp_trivia_answers[0].answered_at = ago(19); }],
    ['an event on the night 2 minutes ago', function () { DB.vp_session_events.push({ session_id: S_HOST, seq: 10, created_at: ago(2) }); }],
    ['the console picked up 3 minutes ago', function () { sess(S_HOST).console_holders = { trivia: { id: 'cX', at: ago(3), game_id: G_TRIV } }; }]];
  for (var i = 0; i < fresh.length; i++) {
    reset(); fresh[i][1](); r = await endIt(G_TRIV);
    show(fresh[i][0] + ': 403 host_plan_running, still running, no row', held(r) && game(G_TRIV).status === 'running' && !audits().length && !ended(), JSON.stringify(r));
  }
  reset(); DB.vp_music_plays[0].played_at = ago(1); r = await endIt(G_MUS);
  show('musical bingo, a song played 1 minute ago: held', held(r) && game(G_MUS).status === 'running', JSON.stringify(r));
  reset(); DB.vp_trivia_games[0].question_ends_at = ago(19.9); r = await endIt(G_TRIV);
  show('19.9 minutes: held (the line is the set time, not before)', held(r), JSON.stringify(r));
  reset(); DB.vp_trivia_games[0].question_ends_at = ago(20); DB.vp_session_events = []; DB.vp_trivia_answers = []; r = await endIt(G_TRIV);
  show('exactly 20 minutes: stale, ended', r.status === 200 && game(G_TRIV).status === 'finished', JSON.stringify(r));

  print('\n2b. A paper night is never stale');
  reset(); sess(S_HOST).paper = { trivia: { teams: 4, round_size: 10 } }; r = await endIt(G_TRIV);
  show('a paper trivia night, nothing for 38 minutes: 403 host_plan_running, still running, no row', held(r) && game(G_TRIV).status === 'running' && !audits().length, JSON.stringify(r));
  reset(); sess(S_HOST).paper = { trivia: { teams: 4 } }; r = await endIt(G_MUS);
  show('...nor the musical bingo in that paper night', held(r) && game(G_MUS).status === 'running', JSON.stringify(r));
  reset(); sess(S_HOST).paper = { musical: { playlist_id: 'x' } }; r = await endIt(G_MUS);
  show('printed musical bingo cards on the night: held', held(r) && game(G_MUS).status === 'running', JSON.stringify(r));
  reset(); sess(S_HOST).paper = { trivia: { teams: 4 } }; r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('a paper night: Open lobby offers nothing', r.status === 409 && r.body.code === 'host_plan_running' && !r.body.stale_game, JSON.stringify(r).slice(0, 200));
  reset(); delete sess(S_HOST).paper; r = await endIt(G_TRIV);
  show('a night whose paper cannot be read (no paper column): held (fails closed)', held(r) && game(G_TRIV).status === 'running', JSON.stringify(r));
  reset(); sess(S_HOST).paper = { bingo: { caller: true } }; r = await endIt(G_TRIV);
  show('only the pub\'s bingo caller on the night (no paper trivia or cards): stale as before, ended', r.status === 200 && game(G_TRIV).status === 'finished', JSON.stringify(r));

  print('\n3. Fails closed: if the staleness cannot be read, the pub cannot end it');
  var downs = ['vp_session_events', 'vp_trivia_games', 'vp_trivia_answers'];
  for (var d = 0; d < downs.length; d++) {
    reset(); DOWN = downs[d]; r = await endIt(G_TRIV);
    show(downs[d] + ' fails: 403 host_plan_running, still running, no row, logged with no id', held(r) && game(G_TRIV).status === 'running' && !audits().length &&
      ERRS.some(function (e) { return /staleness read failed/.test(e) && e.indexOf(G_TRIV) < 0; }), JSON.stringify(r) + ERRS.join('|'));
  }
  reset(); DOWN = 'vp_music_plays'; r = await endIt(G_MUS);
  show('vp_music_plays fails: musical bingo held', held(r) && game(G_MUS).status === 'running', JSON.stringify(r));
  reset(); delete game(G_TRIV).started_at; r = await endIt(G_TRIV);
  show('no start time on the game: held', held(r) && game(G_TRIV).status === 'running', JSON.stringify(r));
  reset(); game(G_TRIV).started_at = 'garbage'; r = await endIt(G_TRIV);
  show('a start time that cannot be read: held', held(r), JSON.stringify(r));
  reset(); DB.vp_trivia_games[0].question_ends_at = 'not a time'; r = await endIt(G_TRIV);
  show('a question time that cannot be read: held', held(r), JSON.stringify(r));
  reset(); DOWN = 'vp_admin_audit'; r = await endIt(G_TRIV);
  show('the audit row cannot be written: 503, the game still running, no event', r.status === 503 && r.body.code === 'host_game_stale_retry' && game(G_TRIV).status === 'running' && !ended(), JSON.stringify(r));

  print('\n4. Never a takeover or an edit; never another venue\'s login');
  reset(); r = await call(handleHostRunningTake, { venue_id: VENUE, game_id: G_TRIV, console_id: 'cCONSOLE0001' });
  show('stale, the pub picks it up: 403 host_plan_running, nothing recorded', held(r) && !sess(S_HOST).console_holders, JSON.stringify(r));
  reset(); r = await call(handleHostRunningTake, { venue_id: VENUE, game_id: G_TRIV, console_id: 'cCONSOLE0001', stale_end: true });
  show('...even with stale_end in the body', held(r) && !sess(S_HOST).console_holders, JSON.stringify(r));
  reset(); r = await call(handleTriviaSet, { set_id: SET, title: 'Mine now', stale_end: true });
  show('stale, the pub renames the host\'s trivia night: 403, unchanged', r.status === 403 && DB.vp_question_sets[0].title === 'Ann\'s Tuesday', JSON.stringify(r));
  reset(); r = await call(handleTriviaUpdate, { question_id: Q1, question: 'Changed', options: ['a', 'b', 'c', 'd'], correct_index: 2, stale_end: true });
  show('stale, the pub edits a question: 403, unchanged', r.status === 403 && DB.vp_questions[0].question === 'Q one', JSON.stringify(r));
  reset(); r = await call(handleSessionClose, { session_id: S_HOST, stale_end: true });
  show('stale, the pub closes the host\'s night while the game runs: still 403 (it ends the game, not the night)', r.status === 403 && sess(S_HOST).status === 'running' && CHARGED === 0, JSON.stringify(r));
  reset(); r = await endIt(G_TRIV, OTHERPUB);
  show('another venue\'s pub login, stale_end true: 403 not staff here, still running, no row', r.status === 403 && game(G_TRIV).status === 'running' && !audits().length, JSON.stringify(r));
  reset(); DB.vp_sessions.push({ id: S_OTHER, venue_id: OTHERVENUE, join_code: 'ACDEFK', status: 'running', created_by: 'x', lobby_format: 'trivia', console_holders: null, opened_at: ago(90) });
  DB.vp_games.push({ id: G_OTHER, session_id: S_OTHER, seq: 1, format: 'trivia', status: 'running', config: {}, started_at: ago(45) });
  r = await endIt(G_OTHER, PUBLOGIN);
  show('this pub\'s login on a stale game at another venue: 403, still running', r.status === 403 && game(G_OTHER).status === 'running' && !audits().length, JSON.stringify(r));
  reset(); r = await endIt(G_TRIV, HOSTLOGIN);
  show('the host ends their own stale game: as before, no stale row, no ended_by_venue', r.status === 200 && !audits().length && !game(G_TRIV).config.ended_by_venue && r.body.ended_by_venue === undefined, JSON.stringify(r));
  reset(); r = await endIt(G_TRIV, MATE);
  show('the host\'s team the same', r.status === 200 && !audits().length, JSON.stringify(r));
  reset(); r = await endIt(G_TRIV, ADMIN);
  show('HQ View as the same', r.status === 200 && !audits().length, JSON.stringify(r));
  reset(); delete ENV.VPH_HOST_PLAN; LOG = []; r = await call(handleGameEnd, { game_id: G_TRIV });
  show('switch off: the pub ends it as before 15 Dec, no staleness read, no row', r.status === 200 && !audits().length && !LOG.some(function (l) { return /vp_session_events|vp_trivia_answers/.test(l); }), JSON.stringify(LOG));

  print('\n5. Open lobby offers it only when stale; the pub\'s bingo opens once it is ended');
  reset(); r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('stale: 409 host_plan_running with the words, and stale_game (the line, the newest held game)',
    r.status === 409 && r.body.code === 'host_plan_running' && r.body.error === HOST_PLAN_RAFFLE_MSG && r.body.stale_game && r.body.stale_game.words === STALE_LINE &&
    r.body.stale_game.game_id === G_MUS && game(G_TRIV).status === 'running', JSON.stringify(r).slice(0, 300));
  reset(); DB.vp_music_plays[0].played_at = ago(2); r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('one held game live (a song 2 minutes ago): no offer at all', r.status === 409 && r.body.code === 'host_plan_running' && !r.body.stale_game, JSON.stringify(r).slice(0, 300));
  reset(); DOWN = 'vp_session_events'; r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('the staleness read fails: no offer', r.status === 409 && !r.body.stale_game, JSON.stringify(r).slice(0, 300));
  reset(); await endIt(G_MUS); await endIt(G_TRIV); r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('both ended by the pub: its bingo opens on that night (reused), two rows', r.status === 200 && r.body.reused === true && audits().length === 2, JSON.stringify(r).slice(0, 300));

  print('\n6. The host\'s console coming back is told');
  reset(); await endIt(G_TRIV); r = await call(handleHostRunning, { venue_id: VENUE, format: 'trivia', session_id: S_HOST }, HOSTLOGIN);
  show('/host/running with its saved night: running null and ended_by_venue with the words', r.status === 200 && r.body.running === null && r.body.ended_by_venue &&
    r.body.ended_by_venue.words === ENDED_LINE && r.body.ended_by_venue.game_id === G_TRIV, JSON.stringify(r));
  r = await call(handleHostRunning, { venue_id: VENUE, format: 'trivia' }, HOSTLOGIN);
  show('...without a saved night: the plain answer', r.status === 200 && r.body.running === null && !r.body.ended_by_venue, JSON.stringify(r));
  r = await call(handleHostRunning, { venue_id: VENUE, format: 'musical_bingo', session_id: S_HOST }, HOSTLOGIN);
  show('...musical bingo still running: the running game, no ended_by_venue', r.status === 200 && r.body.running && r.body.running.game_id === G_MUS && !r.body.ended_by_venue, JSON.stringify(r).slice(0, 200));
  reset(); await endIt(G_TRIV, HOSTLOGIN); r = await call(handleHostRunning, { venue_id: VENUE, format: 'trivia', session_id: S_HOST }, HOSTLOGIN);
  show('a game the host ended: no ended_by_venue', r.status === 200 && r.body.running === null && !r.body.ended_by_venue, JSON.stringify(r));
  reset(); await endIt(G_TRIV); DB.vp_sessions[0].venue_id = OTHERVENUE; r = await call(handleHostRunning, { venue_id: VENUE, format: 'trivia', session_id: S_HOST }, HOSTLOGIN);
  show('a night at another venue: never read out', r.status === 200 && !r.body.ended_by_venue, JSON.stringify(r));
  reset(); r = await call(handleHostRunning, { venue_id: VENUE, format: 'trivia', session_id: 'not-a-uuid' }, HOSTLOGIN);
  show('a session_id that is not an id: the plain answer', r.status === 200 && r.body.running && !r.body.ended_by_venue, JSON.stringify(r).slice(0, 200));

  print('\n7. The pages');
  var HP = readFile('venueplay/app/host-plan.html'), hpw = (/var PUB_WORDS = "([^"]*)";/.exec(HP) || [])[1] || '';
  show('the host page tells the truth: the pub can\'t end their games unless one has had no activity for 20 minutes; paper nights never',
    hpw.indexOf("they cannot pick up or close your games") >= 0 && hpw.indexOf("The pub can't end your games, unless one has had no activity for 20 minutes (a tablet that died). Paper nights are never ended.") >= 0 &&
    hpw.indexOf('pick up, end or close') < 0 && !/[\u2013\u2014]/.test(hpw) && !/VenuePlay/.test(hpw), hpw);
  var IDX = readFile('venueplay/app/index.html'), PICK = readFile('venueplay/app/vp-pickup.js');
  var TH = readFile('venueplay/app/trivia/host.html'), MH = readFile('venueplay/app/musical/host.html');
  var offer = (/function staleHostOffer\(j\)\{[\s\S]*?\n  \}/.exec(IDX) || [''])[0];
  show('the bingo console asks on the page (vpAsk), never confirm(), and sends stale_end true for that game',
    /vpAsk\(/.test(offer) && !/confirm\(/.test(offer) && /"\/host\/game\/end", \{ game_id: sg\.game_id, stale_end: true \}/.test(offer), offer.length);
  show('...only for a host_plan_running answer that carries stale_game, and from pubTermsSeen', /var sg=j && hostNightAnswer\(j\) && j\.stale_game;/.test(offer) &&
    /function pubTermsSeen\(j\)\{[^\n]*staleHostOffer\(pubTermsWait\);/.test(IDX));
  show('...its words: no dash, no VenuePlay', !/[–—]/.test(offer) && !/VenuePlay/.test(offer));
  show('vp-pickup.js sends the saved night and reads ended_by_venue; endedWords only for that night',
    /body\.session_id = String\(sessionId\)/.test(PICK) && /r\.ended_by_venue/.test(PICK) && /lastEnded\.session_id !== save\.sessionId/.test(PICK) && /endedWords: endedWords/.test(PICK));
  if (typeof setInterval === 'undefined') globalThis.setInterval = function () { return 1; };
  load('venueplay/app/vp-pickup.js');
  var sent = [], pk = globalThis.VP_PICKUP;
  var fakePost = function (path, body) { sent.push(body); return Promise.resolve({ running: null, ended_by_venue: { game_id: G_TRIV, session_id: S_HOST, words: ENDED_LINE } }); };
  var run1 = await pk.find(fakePost, VENUE, 'trivia', S_HOST);
  var w1 = pk.endedWords({ sessionId: S_HOST }), w2 = pk.endedWords({ sessionId: S_OTHER }), w3 = pk.endedWords(null);
  await pk.find(fakePost, VENUE, 'trivia');
  show('vp-pickup.find sends the saved night, nothing running, and endedWords gives the words for that night only',
    run1 === null && sent[0].session_id === S_HOST && w1 === ENDED_LINE && w2 === '' && w3 === '' && !('session_id' in sent[1]), JSON.stringify([sent, w1, w2]));
  var told = [];
  pk.arm({ post: fakePost, venueId: VENUE, format: 'trivia', sessionId: function () { return S_HOST; }, cid: function () { return 'cMINE'; }, onEnded: function (w) { told.push(w); } });
  await pk.check(); await pk.check();
  show('a console that wakes on a game the venue ended is told once (onEnded), and sends its night', told.length === 1 && told[0] === ENDED_LINE && sent[sent.length - 1].session_id === S_HOST, JSON.stringify(told));
  show('both consoles show onEnded\'s words', /onEnded:function\(w\)\{ hostError\(w, true\); \}/.test(TH) && /onEnded:function\(w\)\{ hostError\(w\); \}/.test(MH));
  show('both consoles pass their saved night and show the Worker\'s words on "nothing running"',
    /VP_PICKUP\.find\(apiPost, G\.venueId, "trivia", p && p\.sessionId\)/.test(TH) && /VP_PICKUP\.endedWords\(p\)/.test(TH) &&
    /VP_PICKUP\.find\(apiPost, G\.venueId, "musical_bingo", p && p\.sessionId\)/.test(MH) && /VP_PICKUP\.endedWords\(p\)/.test(MH));

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
