/* THE PUB'S OWN LOGIN CANNOT TAKE OVER THE HOST'S NIGHT (review-pub-games-15dec M1, 15 Dec 2026).

   host-plan.html tells the host that the pub's own login (vphPubLoginAdd: a role manager row at the pub) never sees their
   bills, cannot pick up, end or close their games, and cannot change the trivia nights they saved there. Before this the
   game Worker's running-game routes asked only requireStaff, so the pub login could do all of that. Drives the REAL
   shipped game Worker on the rig (tools/rig-game-worker.js), with VPH_HOST_PLAN '1', a pub with no account of its own,
   and a host (active, plan_on, with a login) whose link covers trivia and musical bingo:
     1. /host/running/take: the pub login is refused the host's trivia and musical games (403 host_plan_running), and
        nothing is recorded; the host, the host's team at that pub and HQ View as pick them up as before
     2. /host/game/end: the pub login cannot end the host's running game; the host can; the pub ends its own bingo
     3. /session/close: the pub login cannot close a night with the host's game running, nor the host's own lobby before
        the first round; it closes its own bingo night as before
     4. a raffle: the pub's raffle would end the host's running game (finishOtherRunningGames), so it waits (409); with no
        host game running the pub's raffle starts exactly as before. The same for Open lobby on the host's live night
        (endOtherRunningGames); the bingo console's start report is written but never ends the host's game; a claim in
        the host's musical bingo is judged by the host only (a confirm finishes the game). Once the host's games are
        over, the pub closes the night
     5. question sets: the pub login cannot make, rename, archive or delete, add to, edit or remove from the trivia nights
        at the pub; it can still read them and search the library; the host can change them
     6. the same rule as the lock (venueHostPlanHeld), so it lets go exactly where the lock lets go: switch off, host paused,
        plan_on off, a venue with its own account, a link without that game; and it FAILS OPEN (a failed read changes
        nothing from before 15 Dec), logged with no id
     7. the host page's words say only what the Worker does

   Run from the repo root:  jsc venueplay-backend/worker/pub-login-holds-15dec.test.js */
load('tools/rig-game-worker.js');

var HOSTLOGIN = '55555555-5555-4555-8555-555555555555', HOSTID = '66666666-6666-4666-8666-666666666666';
var PUBLOGIN = '77777777-7777-4777-8777-777777777777', MATE = '88888888-8888-4888-8888-888888888888', ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
var S_HOST = '33333333-3333-4333-8333-333333333301', S_LOBBY = '33333333-3333-4333-8333-333333333302', S_PUB = '33333333-3333-4333-8333-333333333303';
var G_TRIV = '44444444-4444-4444-8444-444444444401', G_MUS = '44444444-4444-4444-8444-444444444402', G_BINGO = '44444444-4444-4444-8444-444444444403';
var CLAIM = '15151515-1515-4515-8515-151515151515';
var SET = '12121212-1212-4212-8212-121212121212', Q1 = '13131313-1313-4313-8313-131313131301';
/* The Worker's words, read from the shipped file (its consts live inside the rig's eval, not on the global). */
function wordsOf(name) { var m = new RegExp('const ' + name + " = ('(?:[^'\\\\]|\\\\.)*');").exec(SRC); if (!m) return '(no ' + name + ' in the Worker)'; return (0, eval)(m[1]); }   // missing: every check that needs them goes red, one by one
var HOST_PLAN_RUNNING_MSG = wordsOf('HOST_PLAN_RUNNING_MSG'), HOST_PLAN_RAFFLE_MSG = wordsOf('HOST_PLAN_RAFFLE_MSG'), HOST_PLAN_SET_MSG = wordsOf('HOST_PLAN_SET_MSG'), HOST_PLAN_NIGHT_MSG = wordsOf('HOST_PLAN_NIGHT_MSG');
var STAFF = {};
STAFF[HOSTLOGIN] = { id: 'host-1', role: 'host' };
STAFF[PUBLOGIN] = { id: 'pub-1', role: 'manager', permissions: { advertising: true, draws_raffles: true, players_optin: false, add_hosts: false } };
STAFF[MATE] = { id: 'mate-1', role: 'host' };
var WHO = PUBLOGIN, DOWN = null, ERRS = [];
verifyHostJwt = async function () { return WHO; };
requireStaff = async function (env, uid, venueId) {
  if (uid === ADMIN) return { id: null, role: 'owner', venue_id: venueId, is_admin: true, auth_user_id: uid };
  var s = STAFF[uid]; if (!s) throw httpError(403, 'Not authorised: you are not staff at this venue');
  return Object.assign({ venue_id: venueId, auth_user_id: uid }, s);
};
venueInFreeMonth = async function () { return false; };
checkWeeklyFormatLimit = async function () { return null; };
stampWeeklyFormat = async function () {};
chargeNightOverage = async function () {};
venueByCode = async function () { return VENUE; };
abuseIpHash = async function () { return null; };
console = { log: function () {}, warn: function () {}, error: function () { ERRS.push(Array.prototype.join.call(arguments, ' ')); } };
var rigFetch = fetch;
fetch = async function (url, opts) {
  if (DOWN && String(url).indexOf('/rest/v1/' + DOWN) >= 0) return resp(503, { message: 'down' });
  return rigFetch(url, opts);
};
function reset() {
  DB = {
    vp_venues: [{ id: VENUE, name: 'Shell Tavern', status: 'active', founding_id: null, group_id: null, created_at: '2026-01-01T00:00:00Z' }],
    vp_sessions: [
      { id: S_HOST, venue_id: VENUE, join_code: 'ACDEFG', status: 'running', created_by: 'host-1', lobby_format: 'trivia', plan_cap_at_start: 0, paper: null, console_holders: null, opened_at: new Date(NOWMS).toISOString() },
      { id: S_LOBBY, venue_id: VENUE, join_code: 'ACDEFH', status: 'lobby', created_by: 'host-1', lobby_format: 'trivia', plan_cap_at_start: 0, paper: null, console_holders: null, opened_at: new Date(NOWMS).toISOString() },
      { id: S_PUB, venue_id: VENUE, join_code: 'ACDEFJ', status: 'running', created_by: 'pub-1', lobby_format: 'bingo90', plan_cap_at_start: 0, paper: null, console_holders: null, opened_at: new Date(NOWMS).toISOString() }],
    vp_games: [
      { id: G_TRIV, session_id: S_HOST, seq: 1, format: 'trivia', status: 'running', config: {} },
      { id: G_MUS, session_id: S_HOST, seq: 2, format: 'musical_bingo', status: 'running', config: {} },
      { id: G_BINGO, session_id: S_PUB, seq: 1, format: 'bingo90', status: 'running', config: {} }],
    vp_trivia_games: [], vp_trivia_answers: [], vp_players: [], vp_venue_settings: [], vp_asked_questions: [], vp_admin_audit: [],
    vp_bingo_draws: [], vp_question_submissions: [],
    vp_question_sets: [{ id: SET, title: 'Ann\'s Tuesday', owner_venue_id: VENUE, visibility: 'private', status: 'active', question_count: 1 }],
    vp_questions: [{ id: Q1, set_id: SET, seq: 1, question: 'Q one', options: ['A', 'B', 'C', 'D'], correct_index: 1, category: 'General' }],
    vp_host_venues: [{ id: 'l1', host_id: HOSTID, venue_id: VENUE, games: ['trivia', 'musical'], status: 'active' }],
    vp_host_accounts: [{ id: HOSTID, auth_user_id: HOSTLOGIN, status: 'active', plan_on: true }],
    vp_host_team: [{ id: 't1', host_id: HOSTID, auth_user_id: MATE, venue_ids: [VENUE] }]
  };
  LOG = []; ERRS = []; DOWN = null; ENV.VPH_HOST_PLAN = '1'; WHO = PUBLOGIN;
}
async function call(fn, body, as, url) {
  if (as) WHO = as; BODY = body;
  try { return await fn({ url: url || 'https://game.example/x' }, ENV, json); }
  catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; }
}
function game(id) { return DB.vp_games.filter(function (g) { return g.id === id; })[0]; }
function sess(id) { return DB.vp_sessions.filter(function (s) { return s.id === id; })[0]; }
function setRow() { return DB.vp_question_sets.filter(function (s) { return s.id === SET; })[0]; }
function take(g, as) { return call(handleHostRunningTake, { venue_id: VENUE, game_id: g, console_id: 'cCONSOLE0001' }, as); }
function refused(r, st) { return r.status === (st || 403) && r.body.code === 'host_plan_running' && r.body.error === HOST_PLAN_RUNNING_MSG; }
var RAFFLE = { session_id: S_HOST, format: 'raffle', range_min: 1, range_max: 100, winners: 1, prize: 'Meat tray' };

(async function () {
  print('\n1. /host/running/take: the pub login cannot pick up the host\'s game');
  reset();
  var r = await take(G_TRIV);
  show('the pub login, the host\'s trivia: 403 host_plan_running with the words, nothing recorded', refused(r) && !sess(S_HOST).console_holders, JSON.stringify(r));
  r = await take(G_MUS);
  show('the pub login, the host\'s musical bingo: 403, nothing recorded', refused(r) && !sess(S_HOST).console_holders, JSON.stringify(r));
  reset(); r = await take(G_TRIV, HOSTLOGIN);
  show('the host\'s own login picks it up (held:true)', r.status === 200 && r.body.held === true && sess(S_HOST).console_holders.trivia.id === 'cCONSOLE0001', JSON.stringify(r));
  reset(); r = await take(G_TRIV, MATE);
  show('the host\'s team at that pub picks it up', r.status === 200 && r.body.held === true, JSON.stringify(r));
  reset(); r = await take(G_TRIV, ADMIN);
  show('HQ View as picks it up, and nothing of the host plan is read', r.status === 200 && r.body.held === true && !LOG.some(function (l) { return /vp_host_/.test(l); }), JSON.stringify(r));

  print('\n2. /host/game/end: the pub login cannot end the host\'s running game');
  reset(); r = await call(handleGameEnd, { game_id: G_TRIV });
  show('the pub login: 403 host_plan_running, the game still running, no game.ended', refused(r) && game(G_TRIV).status === 'running' && !LOG.some(function (l) { return l === 'EVENT game.ended'; }), JSON.stringify(r));
  reset(); r = await call(handleGameEnd, { game_id: G_MUS });
  show('...nor the host\'s musical bingo', refused(r) && game(G_MUS).status === 'running', JSON.stringify(r));
  reset(); r = await call(handleGameEnd, { game_id: G_TRIV }, HOSTLOGIN);
  show('the host ends it', r.status === 200 && game(G_TRIV).status === 'finished', JSON.stringify(r));
  reset(); r = await call(handleGameEnd, { game_id: G_BINGO });
  show('the pub ends its OWN bingo game, as before', r.status === 200 && game(G_BINGO).status === 'finished', JSON.stringify(r));
  reset(); game(G_TRIV).status = 'finished'; LOG = []; r = await call(handleGameEnd, { game_id: G_TRIV });
  show('an End for the host\'s game that has already finished: answered as before (already), nothing of the host plan read', r.status === 200 && r.body.already === true && !LOG.some(function (l) { return /vp_host_/.test(l); }), JSON.stringify(r));

  /* The try-it demo is the venue's own trivia round (the lock never holds it), so the pub ends, picks up and closes its demo. */
  function demo() { sess(S_HOST).is_demo = true; sess(S_HOST).created_by = 'pub-1'; }
  reset(); demo(); var dt = await take(G_TRIV);
  reset(); demo(); var de = await call(handleGameEnd, { game_id: G_TRIV });
  reset(); demo(); sess(S_HOST).created_by = 'host-1'; var dc = await call(handleSessionClose, { session_id: S_HOST });
  show('a demo round at the pub: the pub picks it up, ends it and closes it, as before', dt.status === 200 && de.status === 200 && dc.status === 200, [dt.status, de.status, dc.status].join(' '));

  print('\n3. /session/close: the pub login cannot close the host\'s night');
  reset(); r = await call(handleSessionClose, { session_id: S_HOST });
  show('the host\'s game running: 403 with the night words, the night and its games still running', r.status === 403 && r.body.code === 'host_plan_running' && r.body.error === HOST_PLAN_NIGHT_MSG && sess(S_HOST).status === 'running' && game(G_TRIV).status === 'running', JSON.stringify(r));
  reset(); r = await call(handleSessionClose, { session_id: S_LOBBY });
  show('the host\'s own trivia lobby, before the first round: 403 with the night words, still open', r.status === 403 && r.body.code === 'host_plan_running' && r.body.error === HOST_PLAN_NIGHT_MSG && sess(S_LOBBY).status === 'lobby', JSON.stringify(r));
  reset(); game(G_TRIV).status = 'finished'; game(G_MUS).status = 'finished'; r = await call(handleSessionClose, { session_id: S_HOST });
  show('the host\'s games all finished and the host gone without closing: the pub closes the night (review S3)', r.status === 200 && sess(S_HOST).status === 'finished', JSON.stringify(r));
  reset(); sess(S_PUB).lobby_format = 'trivia'; r = await call(handleSessionClose, { session_id: S_PUB });
  show('the pub closes its OWN night (even one it labelled trivia), as before', r.status === 200 && sess(S_PUB).status === 'finished' && game(G_BINGO).status === 'finished', JSON.stringify(r));
  reset(); r = await call(handleSessionClose, { session_id: S_HOST }, HOSTLOGIN);
  show('the host closes their own night', r.status === 200 && sess(S_HOST).status === 'finished', JSON.stringify(r));
  reset(); r = await call(handleSessionClose, { session_id: S_HOST }, MATE);
  show('the host\'s team closes it too', r.status === 200 && sess(S_HOST).status === 'finished', JSON.stringify(r));
  reset(); r = await call(handleSessionClose, { session_id: S_HOST }, ADMIN);
  show('HQ View as closes it', r.status === 200 && sess(S_HOST).status === 'finished', JSON.stringify(r));

  print('\n4. A pub raffle that would end the host\'s game waits for it');
  reset(); r = await call(handleHostGame, RAFFLE);
  show('the pub login, the host\'s trivia running: 409 host_plan_running with words, no raffle, the host\'s games untouched',
    r.status === 409 && r.body.code === 'host_plan_running' && r.body.error === HOST_PLAN_RAFFLE_MSG && !DB.vp_games.some(function (g) { return g.format === 'raffle'; }) && game(G_TRIV).status === 'running' && game(G_MUS).status === 'running', JSON.stringify(r));
  var rw = String(r.body.error || '');
  show('...the words: lowercase, no dash, no phone number', !/[–—]/.test(rw + HOST_PLAN_RUNNING_MSG + HOST_PLAN_SET_MSG) && !/VenuePlay/.test(HOST_PLAN_RUNNING_MSG + HOST_PLAN_SET_MSG) && !/\d{4}\s?\d{3}/.test(rw + HOST_PLAN_RUNNING_MSG + HOST_PLAN_SET_MSG));
  reset(); game(G_TRIV).status = 'finished'; game(G_MUS).status = 'finished'; r = await call(handleHostGame, RAFFLE);
  show('no host game running: the pub\'s raffle starts exactly as before', r.status === 200 && DB.vp_games.some(function (g) { return g.format === 'raffle' && g.status === 'running'; }), JSON.stringify(r).slice(0, 200));
  /* Since the games breaker (20 Dec 2026) a raffle asks before it ends another game (code game_on); the host's yes is end_game. */
  reset(); r = await call(handleHostGame, RAFFLE, HOSTLOGIN);
  show('the host starting a raffle over their own running games is ASKED first (409 game_on), nothing ended', r.status === 409 && r.body.code === 'game_on' && game(G_TRIV).status === 'running' && game(G_MUS).status === 'running' && !DB.vp_games.some(function (g) { return g.format === 'raffle'; }), JSON.stringify(r).slice(0, 200));
  reset(); r = await call(handleHostGame, Object.assign({}, RAFFLE, { end_game: true }), HOSTLOGIN);
  show('the host starts a raffle in their own night (their games end, as always)', r.status === 200 && game(G_TRIV).status === 'finished', JSON.stringify(r).slice(0, 200));

  /* Two more ways another game's start ends the host's (endOtherRunningGames): Open lobby on the live night, and the
     bingo console's start report. Review 15 Dec M1 and M2. */
  function onlyHostNight() { DB.vp_sessions = DB.vp_sessions.filter(function (x) { return x.id === S_HOST; }); DB.vp_games = DB.vp_games.filter(function (g) { return g.session_id === S_HOST; }); }
  reset(); onlyHostNight(); r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('Open lobby (bingo) by the pub on the host\'s live night: 409 with the words, the host\'s games and lobby untouched',
    r.status === 409 && r.body.code === 'host_plan_running' && r.body.error === HOST_PLAN_RAFFLE_MSG && game(G_TRIV).status === 'running' && game(G_MUS).status === 'running' && sess(S_HOST).lobby_format === 'trivia', JSON.stringify(r).slice(0, 200));
  reset(); onlyHostNight(); game(G_TRIV).status = 'finished'; game(G_MUS).status = 'finished'; r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('...once the host\'s games are over the pub opens its bingo on that night as before', r.status === 200 && r.body.reused === true, JSON.stringify(r).slice(0, 200));
  reset(); onlyHostNight(); r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' }, HOSTLOGIN);
  show('...and the host is never held there', r.status === 200 && r.body.reused === true, JSON.stringify(r).slice(0, 200));
  reset(); onlyHostNight(); var nrep = (DB.vp_game_reports || []).length;
  r = await call(handleReport, { code: 'ACDEFG', format: 'bingo', players: 5 });
  show('the pub\'s bingo start report: written, and the host\'s games are NOT ended', r.status === 200 && r.body.ok === true && (DB.vp_game_reports || []).length === nrep + 1 && game(G_TRIV).status === 'running' && game(G_MUS).status === 'running', JSON.stringify(r));
  reset(); onlyHostNight(); r = await call(handleReport, { code: 'ACDEFG', format: 'bingo', players: 5 }, HOSTLOGIN);
  show('...the host\'s own report ends the other games as before', r.status === 200 && game(G_TRIV).status === 'finished', JSON.stringify(r));
  /* A confirmed claim finishes the host's musical bingo (review 15 Dec S1). */
  reset(); DB.vp_claims = [{ id: CLAIM, game_id: G_MUS, player_id: 'p1', status: 'pending' }];
  r = await call(handleClaimResolve, { claim_id: CLAIM, decision: 'confirm' });
  show('the pub login cannot judge a claim in the host\'s musical bingo: 403, the claim pending, the game running', refused(r) && DB.vp_claims[0].status === 'pending' && game(G_MUS).status === 'running', JSON.stringify(r));
  reset(); DB.vp_claims = [{ id: CLAIM, game_id: G_MUS, player_id: 'p1', status: 'pending' }];
  r = await call(handleClaimResolve, { claim_id: CLAIM, decision: 'confirm' }, HOSTLOGIN);
  show('...the host confirms it and the game finishes, as before', r.status === 200 && DB.vp_claims[0].status === 'confirmed' && game(G_MUS).status === 'finished', JSON.stringify(r).slice(0, 200));

  print('\n5. The host\'s trivia nights saved at the pub');
  var edits = [
    ['rename', handleTriviaSet, { set_id: SET, title: 'Mine now' }],
    ['delete or archive', handleTriviaSetDelete, { set_id: SET }],
    ['add a question', handleTriviaAdd, { set_id: SET, questions: [{ question: 'New?', options: ['a', 'b', 'c', 'd'], correct_index: 0 }] }],
    ['edit a question', handleTriviaUpdate, { question_id: Q1, question: 'Changed', options: ['a', 'b', 'c', 'd'], correct_index: 2 }],
    ['remove a question', handleTriviaRemove, { question_id: Q1 }]
  ];
  for (var i = 0; i < edits.length; i++) {
    reset(); var before = JSON.stringify([DB.vp_question_sets, DB.vp_questions]);
    r = await call(edits[i][1], edits[i][2]);
    show('the pub login cannot ' + edits[i][0] + ': 403 with the words, nothing changed', r.status === 403 && r.body.error === HOST_PLAN_SET_MSG && JSON.stringify([DB.vp_question_sets, DB.vp_questions]) === before, JSON.stringify(r));
  }
  reset(); r = await call(handleTriviaSetQuestions, null, PUBLOGIN, 'https://game.example/host/trivia/set/questions?set=' + SET);
  show('the pub login can still READ the list (read only)', r.status === 200, JSON.stringify(r).slice(0, 200));
  reset(); r = await call(handleTriviaSearch, { set_id: SET, query: 'Q one' });
  show('the pub login can still search the library for a set (read only)', r.body.error !== HOST_PLAN_SET_MSG && r.status !== 403, JSON.stringify(r).slice(0, 200));
  reset(); var nsets = DB.vp_question_sets.length; r = await call(handleTriviaSet, { venue_id: VENUE, title: 'Pub night' });
  show('the pub login makes no new trivia night there (it could neither fill nor delete it): 403, nothing written', r.status === 403 && r.body.error === HOST_PLAN_SET_MSG && DB.vp_question_sets.length === nsets, JSON.stringify(r));
  reset(); r = await call(handleTriviaSet, { venue_id: VENUE, title: 'Ann new' }, HOSTLOGIN);
  show('...the host makes one', r.status === 200 && DB.vp_question_sets.length === 2, JSON.stringify(r));
  reset(); r = await call(handleTriviaSet, { set_id: SET, title: 'Ann renamed' }, HOSTLOGIN);
  show('the host renames it', r.status === 200 && setRow().title === 'Ann renamed', JSON.stringify(r));
  reset(); r = await call(handleTriviaSetDelete, { set_id: SET }, MATE);
  show('the host\'s team there deletes it', r.status === 200 && !setRow(), JSON.stringify(r));

  print('\n6. The lock\'s own rule: lets go where the lock lets go, and fails open');
  var lets = [
    ['switch off', function () { delete ENV.VPH_HOST_PLAN; }],
    ['host paused', function () { DB.vp_host_accounts[0].status = 'paused'; }],
    ['plan_on off', function () { DB.vp_host_accounts[0].plan_on = false; }],
    ['link ended', function () { DB.vp_host_venues[0].status = 'ended'; }],
    ['the venue has its own account', function () { DB.vp_venues[0].founding_id = 'f-1'; }],
    ['host has no login yet', function () { DB.vp_host_accounts[0].auth_user_id = null; }]
  ];
  for (var k = 0; k < lets.length; k++) {
    reset(); lets[k][1](); var t = await take(G_TRIV);
    reset(); lets[k][1](); var e = await call(handleGameEnd, { game_id: G_TRIV });
    reset(); lets[k][1](); var c = await call(handleSessionClose, { session_id: S_HOST });
    reset(); lets[k][1](); var s = await call(handleTriviaSet, { set_id: SET, title: 'X' });
    show(lets[k][0] + ': take, end, close and rename all go ahead as before', t.status === 200 && e.status === 200 && c.status === 200 && s.status === 200, [t.status, e.status, c.status, s.status].join(' '));
  }
  reset(); DB.vp_host_venues[0].games = ['trivia'];
  r = await take(G_MUS);
  show('a link for trivia only: the pub picks up a musical game there as before', r.status === 200, JSON.stringify(r));
  r = await take(G_TRIV);
  show('...but not the host\'s trivia', refused(r), JSON.stringify(r));
  reset(); DB.vp_host_venues[0].games = ['trivia']; DB.vp_claims = [{ id: CLAIM, game_id: G_MUS, player_id: 'p1', status: 'pending' }];
  r = await call(handleClaimResolve, { claim_id: CLAIM, decision: 'reject' });
  show('...and the pub judges a claim in a musical game its host does not run', r.status === 200 && DB.vp_claims[0].status === 'rejected', JSON.stringify(r).slice(0, 200));
  reset(); DOWN = 'vp_host_venues';
  t = await take(G_TRIV); e = await call(handleGameEnd, { game_id: G_TRIV });
  show('the link read failing: take and end go ahead as before (fails open), logged with no id',
    t.status === 200 && e.status === 200 && ERRS.length >= 1 && ERRS.every(function (x) { return x.indexOf(VENUE) < 0 && x.indexOf(PUBLOGIN) < 0; }), [t.status, e.status, ERRS.join(' | ')].join(' '));
  reset(); DOWN = 'vp_games';
  var held = (typeof venueHostPlanRunningHeld === 'function') ? await venueHostPlanRunningHeld(ENV, sess(S_HOST), PUBLOGIN, STAFF[PUBLOGIN], false) : 'no such function';
  show('the running-game read failing: not held (fails open), logged with no id', held === false && ERRS.length === 1 && ERRS[0].indexOf(S_HOST) < 0, ERRS.join(' | '));
  reset(); LOG = []; r = await take(G_TRIV, HOSTLOGIN);
  show('the host\'s own login: two host-plan reads at most (the link, the host), no team read', LOG.filter(function (l) { return /vp_host_/.test(l); }).length === 2, LOG.filter(function (l) { return /vp_host_/.test(l); }).join(' | '));
  reset(); delete ENV.VPH_HOST_PLAN; LOG = []; await take(G_TRIV); await call(handleGameEnd, { game_id: G_TRIV }); await call(handleTriviaSet, { set_id: SET, title: 'X' });
  show('switch off: nothing of the host plan is read on any of these routes', !LOG.some(function (l) { return /vp_host_/.test(l); }), LOG.join(' | '));
  show('one rule, not two: the new checks ask venueHostPlanHeld itself',
    /async function venueHostPlanHeldFormats\(env, venueId, authUserId, staff, why\) \{\n  const held = await venueHostPlanHeld\(env, venueId, \['trivia', 'musical'\], authUserId, staff, why\);/.test(SRC) &&
    /await venueHostPlanHeld\(env, set\.owner_venue_id, \['trivia'\], authUserId, staff\)\) throw httpError\(403, HOST_PLAN_SET_MSG\);/.test(SRC));

  print('\n7. The host page says only what the Worker does');
  var PAGE = readFile('venueplay/app/host-plan.html');
  var pw = (/var PUB_WORDS = "([^"]*)";/.exec(PAGE) || [])[1] || '';
  show('the pub login row: never sees bills, cannot pick up, end or close the host\'s games, cannot change the trivia nights saved there',
    /they never see your bills, they cannot pick up or close your games, and they cannot change the trivia nights you saved here\. The pub can't end your games, unless one has had no activity for 20 minutes \(a tablet that died\)\. Paper nights are never ended\./.test(pw), pw);
  show('...and no longer the wider "change your nights", no dash, venueplay in lowercase', pw.indexOf('change your nights') < 0 && !/[–—]/.test(pw) && !/VenuePlay/.test(pw), pw);

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
