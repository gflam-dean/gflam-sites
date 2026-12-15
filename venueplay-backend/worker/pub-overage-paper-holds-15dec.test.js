/* THE PUB'S OWN LOGIN CANNOT SAY YES TO THE HOST'S EXTRA PLAYERS OR CHANGE THE HOST'S PAPER NIGHT (15 Dec 2026;
   builds/pub-round-holds-15dec.md "Left open", builds/pub-overage-paper-holds-15dec.md).

   At a pub on a host plan (a pub with no venueplay account of its own, a host active with plan_on and a login, a link for
   trivia and musical bingo) the pub's own login (a role manager row at the pub) could still:
     1. /host/overage/ack: say yes to extra players on the night, and at a host-plan pub those extras are billed to the
        HOST (vphBusyNightPayer, billed_to 'host')
     2. /host/paper/team: add a paper team to the host's trivia night (also by a phone pass the pub login made)
     3. /host/paper/print: change the shape of the host's trivia sheets, or deal the host's musical bingo cards
     4. (v2, review S1) /host/paper/round close, drop, undrop: put a round's answers up, or change which teams count
     5. (v2) /host/paper/mark with commit, and /host/paper/score: mark the host's paper teams onto the board
     6. (v2) /host/paper/handoff: hand a phone a four hour pass to the host's paper night
   Each now asks the lock's own rule (venueHostPlanHeldFormats, so venueHostPlanHeld) exactly as /host/running/take does
   (pub-login-holds-15dec): the pub login gets 403 with words; the host, the host's team there and HQ View as get the
   SAME status and body as at a venue with no host plan; a venue with no host plan is unchanged; a failed or slow lock read
   lets the pub through as before (fails open), logged with no id; a demo round is never held.
   Drives the REAL shipped game Worker on the rig (tools/rig-game-worker.js).

   Run from the repo root:  jsc venueplay-backend/worker/pub-overage-paper-holds-15dec.test.js */
load('tools/rig-game-worker.js');

var HOSTLOGIN = '55555555-5555-4555-8555-555555555555', HOSTID = '66666666-6666-4666-8666-666666666666';
var PUBLOGIN = '77777777-7777-4777-8777-777777777777', MATE = '88888888-8888-4888-8888-888888888888', ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
var S_HOST = '33333333-3333-4333-8333-333333333301';
var G_TRIV = '44444444-4444-4444-8444-444444444401';
function qid(i) { return 'bbbbbbbb-bbbb-4bbb-8bbb-' + ('000000000000' + i).slice(-12); }
ENV.PAPER_CARD_KEY = 'unit-test-key';
var KEY = pvKey(ENV);
/* The Worker's words, read from the shipped file (its consts live inside the rig's eval, not on the global). */
function wordsOf(name) { var m = new RegExp('const ' + name + " = ('(?:[^'\\\\]|\\\\.)*');").exec(SRC); if (!m) return '(no ' + name + ' in the Worker)'; return (0, eval)(m[1]); }   // missing: every check that needs them goes red
var OVERAGE_MSG = wordsOf('HOST_PLAN_OVERAGE_MSG'), PAPER_MSG = wordsOf('HOST_PLAN_PAPER_MSG');
var STAFF = {};
STAFF[HOSTLOGIN] = { id: 'host-1', role: 'host' };
STAFF[PUBLOGIN] = { id: 'pub-1', role: 'manager', permissions: { advertising: true, draws_raffles: true, players_optin: false, add_hosts: false } };
STAFF[MATE] = { id: 'mate-1', role: 'host' };
var WHO = PUBLOGIN, DOWN = null, ERRS = [], AUTH = 'Bearer host-jwt';
verifyHostJwt = async function () { return WHO; };
requireStaff = async function (env, uid, venueId) {
  if (uid === ADMIN) return { id: null, role: 'owner', venue_id: venueId, is_admin: true, auth_user_id: uid };
  var s = STAFF[uid]; if (!s) throw httpError(403, 'Not authorised: you are not staff at this venue');
  return Object.assign({ venue_id: venueId, auth_user_id: uid }, s);
};
venueInFreeMonth = async function () { return false; };
console = { log: function () {}, warn: function () {}, error: function () { ERRS.push(Array.prototype.join.call(arguments, ' ')); } };
var rigFetch = fetch;
fetch = async function (url, opts) {
  if (DOWN && String(url).indexOf('/rest/v1/' + DOWN) >= 0) return resp(503, { message: 'down' });
  return rigFetch(url, opts);
};
function reset(noPlan) {
  DB = {
    vp_venues: [{ id: VENUE, name: 'Shell Tavern', status: 'active', founding_id: null, group_id: null, created_at: '2026-01-01T00:00:00Z' }],
    vp_sessions: [{ id: S_HOST, venue_id: VENUE, join_code: 'ACDEFG', status: 'running', created_by: 'host-1', lobby_format: 'trivia', plan_cap_at_start: 20, paper: null, console_holders: null, opened_at: new Date(NOWMS).toISOString(), created_at: new Date(NOWMS).toISOString() }],
    vp_games: [{ id: G_TRIV, session_id: S_HOST, seq: 1, format: 'trivia', status: 'running', config: {} }],
    vp_trivia_games: [], vp_questions: [], vp_venue_staff: [{ id: 'host-1', display_name: 'Sam' }],
    vp_players: [], vp_venue_settings: [{ venue_id: VENUE, game_prefs: { trivia: { paper_photo: true } } }], vp_admin_audit: [],
    vp_trivia_answers: [], vp_cards: [], vp_claims: [], vp_playlists: [], vp_playlist_songs: [],
    vp_host_venues: noPlan ? [] : [{ id: 'l1', host_id: HOSTID, venue_id: VENUE, games: ['trivia', 'musical'], status: 'active' }],
    vp_host_accounts: [{ id: HOSTID, auth_user_id: HOSTLOGIN, status: 'active', plan_on: true }],
    vp_host_team: [{ id: 't1', host_id: HOSTID, auth_user_id: MATE, venue_ids: [VENUE] }]
  };
  var ids = [], seqs = [];
  for (var q = 1; q <= 20; q++) { DB.vp_questions.push({ id: qid(q), correct_index: q % 4 }); ids.push(qid(q)); seqs.push(q); }
  DB.vp_games[0].config = { question_ids: ids, question_seqs: seqs, round_size: 10, defer_reveal: true, paper_photo: true, paper_closed: [], base_points: 100, paper_teams: 10 };
  DB.vp_trivia_games = [{ game_id: G_TRIV, current_seq: 10, phase: 'revealed' }];   // round 1's last question is shut
  for (var i = 1; i <= 25; i++) DB.vp_players.push({ id: 'p' + i, session_id: S_HOST, device_id: 'dev-' + i, kicked: false, played_at: new Date(NOWMS).toISOString(), joined_at: new Date(NOWMS).toISOString() });
  LOG = []; ERRS = []; DOWN = null; ENV.VPH_HOST_PLAN = '1'; WHO = PUBLOGIN; _seed = 12345; _id = 0;
}
function req(auth) { return { url: 'https://game.example/x', method: 'POST', headers: { get: function (h) { return /authorization/i.test(h) ? (auth || AUTH) : null; } } }; }
async function call(fn, body, as, auth) {
  if (as) WHO = as; BODY = body;
  try { return await fn(req(auth), ENV, json); }
  catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; }
}
function sess() { return DB.vp_sessions[0]; }
function game() { return DB.vp_games[0]; }
/* A paper team already in tonight's night (sheet 3, rounds 1 to 4 on layout A), for the routes that work on one. */
function withTeam(dropped) { sess().paper = { trivia: { pt: { v: 1, teams: { '1': { name: 'Table Three', no: 3, sheets: ['003A'], from_round: 1 } }, dropped: dropped ? { '1': ['1'] } : {} } } }; }
function dropped1() { var st = sess().paper && sess().paper.trivia && sess().paper.trivia.pt; return !!(st && st.dropped && st.dropped['1'] && st.dropped['1'].indexOf('1') >= 0); }
function marked() { return DB.vp_trivia_answers.length > 0; }
function right1() { var a = []; for (var i = 1; i <= 10; i++) a.push({ q: i, pick: i % 4 }); return a; }
function hostReads() { return LOG.filter(function (l) { return /vp_host_/.test(l); }); }
function songs(n) { var a = []; for (var i = 1; i <= n; i++) a.push({ title: 'Song ' + i, artist: 'Band ' + i }); return a; }
var ACK = { session_id: S_HOST };
var TEAM = { session_id: S_HOST, no: 7, layout: 'A', name: 'Quiz Wizards' };
var PRINT_T = { session_id: S_HOST, kind: 'trivia', count: 6, round_size: 10, questions: 40 };
var PRINT_M = { session_id: S_HOST, kind: 'musical', count: 4, playlist: { name: 'Pub Classics', songs: songs(60) } };
var CLOSE = { game_id: G_TRIV, round: 1, action: 'close' };
var DROP = { game_id: G_TRIV, round: 1, action: 'drop', team: '1' };
var UNDROP = { game_id: G_TRIV, round: 1, action: 'undrop', team: '1' };
var MARK = { game_id: G_TRIV, round: 1, no: 3, picks: right1(), commit: true };
var SCORE = { game_id: G_TRIV, round: 1, teams: [{ no: 2, name: 'Table Two', correct: 6 }] };
var HANDOFF = { session_id: S_HOST };
/* [name, handler, body, code, words, written(), prep()]: written() says the route's write landed. */
var ROUTES = [
  ['/host/overage/ack', handleOverageAck, ACK, 'host_plan_overage', OVERAGE_MSG, function () { return sess().overage_approved === true; }],
  ['/host/paper/team', handlePaperTeam, TEAM, 'host_plan_paper', PAPER_MSG, function () { return !!(sess().paper && sess().paper.trivia && sess().paper.trivia.pt && sess().paper.trivia.pt.teams); }],
  ['/host/paper/print (trivia)', handlePaperPrint, PRINT_T, 'host_plan_paper', PAPER_MSG, function () { return !!(sess().paper && sess().paper.trivia && sess().paper.trivia.teams === 6); }],
  ['/host/paper/print (musical)', handlePaperPrint, PRINT_M, 'host_plan_paper', PAPER_MSG, function () { return !!(sess().paper && sess().paper.musical && sess().paper.musical.cards); }],
  ['/host/paper/round (close)', handlePaperRound, CLOSE, 'host_plan_paper', PAPER_MSG, function () { return (game().config.paper_closed || []).indexOf(1) >= 0; }],
  ['/host/paper/round (drop)', handlePaperRound, DROP, 'host_plan_paper', PAPER_MSG, function () { return dropped1(); }, function () { withTeam(false); }],
  ['/host/paper/round (undrop)', handlePaperRound, UNDROP, 'host_plan_paper', PAPER_MSG, function () { return !dropped1(); }, function () { withTeam(true); }],
  ['/host/paper/mark (commit)', handlePaperMark, MARK, 'host_plan_paper', PAPER_MSG, marked, function () { withTeam(false); }],
  ['/host/paper/score', handlePaperScore, SCORE, 'host_plan_paper', PAPER_MSG, marked],
  ['/host/paper/handoff', handlePaperHandoff, HANDOFF, 'host_plan_paper', PAPER_MSG, function () { return !!(sess().paper && sess().paper.trivia && sess().paper.trivia.pt && sess().paper.trivia.pt.handoff); }]
];
function setup(rt, noPlan, tweak) { reset(noPlan); if (rt[6]) rt[6](); if (tweak) tweak(); }
/* Everything a route could write: the session, the game, the answers, the players. */
function written() { return [DB.vp_sessions, DB.vp_games, DB.vp_trivia_answers, DB.vp_players]; }
function snap() { return JSON.stringify(written()); }
/* The same login, the same request, at a venue with no host plan: what the route answered before 15 Dec. */
async function noPlanAnswer(rt, as, tweak) { setup(rt, true, tweak); var r = await call(rt[1], rt[2], as); return JSON.stringify([r.status, r.body, written()]); }
async function planAnswer(rt, as, tweak) { setup(rt, false, tweak); var r = await call(rt[1], rt[2], as); return JSON.stringify([r.status, r.body, written()]); }

(async function () {
  print('\n1. The pub login is refused every one for the host\'s night, and nothing is written');
  for (var i = 0; i < ROUTES.length; i++) {
    var rt = ROUTES[i];
    setup(rt); var before = snap(), wasWritten = rt[5]();
    var r = await call(rt[1], rt[2], PUBLOGIN);
    show(rt[0] + ': the pub login gets 403 ' + rt[3] + ' with the words, the night unchanged',
      r.status === 403 && r.body.code === rt[3] && r.body.error === rt[4] && snap() === before && rt[5]() === wasWritten, JSON.stringify(r).slice(0, 200));
  }
  reset(); r = await call(handlePaperRound, { game_id: G_TRIV, round: 1, action: 'status' }, PUBLOGIN);
  show('/host/paper/round (status) only reads: the pub login sees who is in, nothing of the host plan asked', r.status === 200 && r.body.state === 'open' && hostReads().length === 0, JSON.stringify(r).slice(0, 160));
  reset(); withTeam(false); r = await call(handlePaperMark, Object.assign({}, MARK, { commit: false }), PUBLOGIN);
  show('/host/paper/mark without commit only reads the sheet: the pub login sees it, nothing written', r.status === 200 && r.body.state === 'read' && !marked(), JSON.stringify(r).slice(0, 160));

  print('\n2. The host, their team there and HQ View as: the same status and body as at a venue with no host plan');
  var who = [['the host', HOSTLOGIN], ['the host\'s team', MATE], ['HQ View as', ADMIN]];
  for (i = 0; i < ROUTES.length; i++) {
    for (var w = 0; w < who.length; w++) {
      var a = await planAnswer(ROUTES[i], who[w][1]), b0 = await noPlanAnswer(ROUTES[i], who[w][1]);
      setup(ROUTES[i]); var rw = await call(ROUTES[i][1], ROUTES[i][2], who[w][1]);
      show(ROUTES[i][0] + ': ' + who[w][0] + ' as before (same answer, same write)', a === b0 && rw.status === 200 && ROUTES[i][5](), a.slice(0, 160) + ' VS ' + b0.slice(0, 160));
    }
  }
  var hqReads = [];
  for (i = 0; i < ROUTES.length; i++) { setup(ROUTES[i]); await call(ROUTES[i][1], ROUTES[i][2], ADMIN); hqReads = hqReads.concat(hostReads()); }
  show('HQ View as: nothing of the host plan is read, on any of the routes', hqReads.length === 0, hqReads.join(' | '));

  print('\n3. A venue with no host plan, the switch off, a demo: the pub login as before');
  for (i = 0; i < ROUTES.length; i++) {
    var np = await noPlanAnswer(ROUTES[i], PUBLOGIN);
    show(ROUTES[i][0] + ': a venue with no host plan, the pub login goes ahead (status 200)', JSON.parse(np)[0] === 200, np.slice(0, 160));
    var off = await planAnswer(ROUTES[i], PUBLOGIN, function () { delete ENV.VPH_HOST_PLAN; });
    show(ROUTES[i][0] + ': switch off, the pub login exactly as at a venue with no host plan, nothing of the host plan read', off === np && hostReads().length === 0, off.slice(0, 120));
    var demo = await planAnswer(ROUTES[i], PUBLOGIN, function () { sess().is_demo = true; });
    var demoNp = await noPlanAnswer(ROUTES[i], PUBLOGIN, function () { sess().is_demo = true; });
    show(ROUTES[i][0] + ': a demo round is the venue\'s own, the pub login as before', demo === demoNp && JSON.parse(demo)[0] === 200, demo.slice(0, 120));
  }

  print('\n4. Lets go where the lock lets go');
  var lets = [
    ['host paused', function () { DB.vp_host_accounts[0].status = 'paused'; }],
    ['plan_on off', function () { DB.vp_host_accounts[0].plan_on = false; }],
    ['link ended', function () { DB.vp_host_venues[0].status = 'ended'; }],
    ['the venue has its own account', function () { DB.vp_venues[0].founding_id = 'f-1'; }],
    ['host has no login yet', function () { DB.vp_host_accounts[0].auth_user_id = null; }]
  ];
  for (var k = 0; k < lets.length; k++) {
    var sts = [];
    for (i = 0; i < ROUTES.length; i++) { setup(ROUTES[i], false, lets[k][1]); var rr = await call(ROUTES[i][1], ROUTES[i][2], PUBLOGIN); sts.push(rr.status); }
    show(lets[k][0] + ': the pub login does every route as before', sts.every(function (s) { return s === 200; }), sts.join(' '));
  }
  reset(); DB.vp_host_venues[0].games = ['trivia'];
  var m1 = await call(handlePaperPrint, PRINT_M, PUBLOGIN);
  var m1b = JSON.stringify([m1.status, m1.body]);
  var m1n = await noPlanAnswer(ROUTES[3], PUBLOGIN);
  show('a link for trivia only: the pub prints musical bingo cards exactly as at a venue with no host plan', m1.status === 200 && JSON.stringify([JSON.parse(m1n)[0], JSON.parse(m1n)[1]]) === m1b, m1b.slice(0, 160));
  reset(); DB.vp_host_venues[0].games = ['trivia'];
  r = await call(handlePaperPrint, PRINT_T, PUBLOGIN);
  show('...but not the host\'s trivia sheets', r.status === 403 && r.body.code === 'host_plan_paper', JSON.stringify(r).slice(0, 160));
  reset(); DB.vp_host_venues[0].games = ['musical'];
  r = await call(handlePaperTeam, TEAM, PUBLOGIN);
  show('a link for musical bingo only: the pub adds a paper trivia team as before', r.status === 200 && r.body.state === 'added', JSON.stringify(r).slice(0, 160));
  var mo = [];
  for (i = 4; i < ROUTES.length; i++) {
    var mp = await planAnswer(ROUTES[i], PUBLOGIN, function () { DB.vp_host_venues[0].games = ['musical']; }), mn = await noPlanAnswer(ROUTES[i], PUBLOGIN);
    if (!(mp === mn && JSON.parse(mp)[0] === 200)) mo.push(ROUTES[i][0]);
  }
  show('...and closes, drops, marks, scores and hands off its own paper trivia night exactly as at a venue with no host plan', mo.length === 0, mo.join(', '));
  reset(); DB.vp_host_venues[0].games = ['musical'];
  r = await call(handleOverageAck, ACK, PUBLOGIN);
  show('...but cannot say yes to extra players: one yes covers the whole night, the host\'s games included', r.status === 403 && r.body.code === 'host_plan_overage' && !sess().overage_approved, JSON.stringify(r).slice(0, 160));

  print('\n5. A phone pass carries the login that made it');
  var exp = Math.floor(NOWMS / 1000) + 3600;
  reset(); r = await call(handlePaperTeam, TEAM, HOSTLOGIN, 'Bearer ' + ptMarkToken(KEY, S_HOST, PUBLOGIN, exp));
  show('a phone pass the pub login made: refused the host\'s paper team, nothing written', r.status === 403 && r.body.code === 'host_plan_paper' && !sess().paper, JSON.stringify(r).slice(0, 160));
  reset(); r = await call(handlePaperTeam, TEAM, PUBLOGIN, 'Bearer ' + ptMarkToken(KEY, S_HOST, HOSTLOGIN, exp));
  show('a phone pass the host made: the team joins as before', r.status === 200 && r.body.state === 'added', JSON.stringify(r).slice(0, 160));
  reset(); withTeam(false); r = await call(handlePaperMark, MARK, HOSTLOGIN, 'Bearer ' + ptMarkToken(KEY, S_HOST, PUBLOGIN, exp));
  show('a phone pass the pub login made: refused saving marks on the host\'s night, nothing written', r.status === 403 && r.body.code === 'host_plan_paper' && !marked(), JSON.stringify(r).slice(0, 160));
  reset(); withTeam(false); r = await call(handlePaperMark, MARK, PUBLOGIN, 'Bearer ' + ptMarkToken(KEY, S_HOST, HOSTLOGIN, exp));
  show('a phone pass the host made: the marks are saved as before', r.status === 200 && r.body.state === 'saved' && marked(), JSON.stringify(r).slice(0, 160));
  reset(); withTeam(false); r = await call(handlePaperMark, MARK, PUBLOGIN, 'Bearer ' + ptMarkToken(KEY, S_HOST, MATE, exp));
  show('a phone pass the host\'s team made: the marks are saved as before', r.status === 200 && r.body.state === 'saved' && marked(), JSON.stringify(r).slice(0, 160));

  print('\n6. Fails open: a failed or slow lock read lets the pub through as today, logged with no id');
  var downs = ['vp_host_venues', 'vp_host_accounts', 'vp_venues'];
  for (var d = 0; d < downs.length; d++) {
    for (i = 0; i < ROUTES.length; i++) {
      if (downs[d] === 'vp_venues' && i > 0 && i !== 4) continue;   // the paper routes do not need the venue row themselves; one route is enough for the third read
      setup(ROUTES[i]); DOWN = downs[d]; r = await call(ROUTES[i][1], ROUTES[i][2], PUBLOGIN);
      var errs = ERRS.slice(); DOWN = null;
      show(ROUTES[i][0] + ': ' + downs[d] + ' read failing, the pub login goes ahead as before (200, written), logged with no id',
        r.status === 200 && ROUTES[i][5]() && errs.length >= 1 && errs.every(function (x) { return x.indexOf(VENUE) < 0 && x.indexOf(PUBLOGIN) < 0 && x.indexOf(S_HOST) < 0; }),
        [r.status, errs.join(' | ')].join(' ').slice(0, 200));
    }
  }
  reset(); var late = 0;
  vphHoldGet = (function (real) { return async function () { late++; var e = new Error('late'); e.vphTimeout = true; throw e; }; })(vphHoldGet);
  r = await call(handleOverageAck, ACK, PUBLOGIN);
  show('a lock read that is late (the 750 ms limit): the pub login\'s yes is recorded as before, logged as a timeout',
    late >= 1 && r.status === 200 && sess().overage_approved === true && ERRS.some(function (x) { return /timeout/.test(x); }), [late, r.status, ERRS.join(' | ')].join(' '));

  print('\n7. One rule, not a second copy; the words');
  show('the seven routes ask venueHostPlanHeldFormats (the lock itself), never a read of their own',
    /HOST_PLAN_OVERAGE_MSG, code: 'host_plan_overage' \}, 403\)/.test(SRC) &&
    (SRC.match(/venueHostPlanHeldFormats\(env, session\.venue_id, (authUserId|staff\.uid), staff\);\n    if \(fmts[^\n]*HOST_PLAN_(PAPER|OVERAGE)_MSG/g) || []).length === 7);
  show('the paper routes signed in by ptAuth (team, round, mark) ask with the caller\'s login, staff.uid',
    ['handlePaperTeam', 'handlePaperRound', 'handlePaperMark'].every(function (f) { var a = SRC.indexOf('async function ' + f + '('), z = SRC.indexOf('\nasync function ', a + 10); return /venueHostPlanHeldFormats\(env, session\.venue_id, staff\.uid, staff\)/.test(SRC.slice(a, z)); }));
  var all = OVERAGE_MSG + ' ' + PAPER_MSG;
  show('the words: lowercase venueplay, no dash, no phone number', /venueplay/.test(OVERAGE_MSG) && /venueplay/.test(PAPER_MSG) && !/[–—]/.test(all) && !/VenuePlay|Venueplay/.test(all) && !/\d{4}\s?\d{3}/.test(all), all);

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
