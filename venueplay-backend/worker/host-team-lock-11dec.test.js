/* HOST PLAN, 11 DEC 2026: A TEAM HOST STARTS THE HOST'S GAMES AT THE VENUES THE OWNER PICKED (migration 262, piece 3 of
   builds/host-remove-carryon-team-11dec.md). The REAL shipped game Worker's /host/game (handleHostGame) on the rig
   (tools/rig-game-worker.js), the same set-up as host-plan-lock.test.js:
     - a team host of THAT host at a venue on their list starts trivia (the lock lets go), and only then is the team read;
     - the same login at a venue NOT on their list, or on ANOTHER host's team, is held as any other login;
     - the venue's own login is still held; the host's own login and an ordinary venue never read the team table;
     - migration 262 not run (the table missing, 404) is "not on the team": held, exactly as before 262;
     - any other failure of the team read (a 5xx, a down database) fails OPEN like the lock's other reads (break test
       13 Dec 2026, S5): the team host's night starts. Red before the S5 fix (held), green after.
   Red on 4fde43e38 (the lock has no team read: the team host is held), green after.
   Run from the repo root:  jsc venueplay-backend/worker/host-team-lock-11dec.test.js */
load('tools/rig-game-worker.js');

var SESSION = '33333333-3333-4333-8333-333333333333';
var SET = '44444444-4444-4444-8444-444444444444';
var HOSTLOGIN = '55555555-5555-4555-8555-555555555555', HOSTID = '66666666-6666-4666-8666-666666666666';
var TEAMLOGIN = '88888888-8888-4888-8888-888888888888', OTHERHOST = '99999999-9999-4999-8999-999999999999';
var DOWN = null, DOWN_STATUS = 404;
function reset() {
  DB = { vp_sessions: [{ id: SESSION, venue_id: VENUE, join_code: 'ACDEFG', status: 'lobby', plan_cap_at_start: 0, paper: null }],
         vp_venues: [{ id: VENUE, name: 'Shell Tavern', status: 'active', created_at: '2026-01-01T00:00:00Z' }],
         vp_players: [], vp_games: [], vp_trivia_games: [], vp_trivia_answers: [], vp_questions: [], vp_venue_settings: [],
         vp_asked_questions: [], vp_admin_audit: [], v_vp_trivia_leaderboard: [],
         vp_question_sets: [{ id: SET, title: 'Set', owner_venue_id: null, visibility: 'library', question_count: 6 }],
         vp_host_venues: [{ id: 'l1', host_id: HOSTID, venue_id: VENUE, games: ['trivia'], status: 'active' }],
         vp_host_accounts: [{ id: HOSTID, auth_user_id: HOSTLOGIN, status: 'active', plan_on: true }],
         vp_host_team: [{ id: 't1', host_id: HOSTID, auth_user_id: TEAMLOGIN, venue_ids: [VENUE] }] };
  for (var i = 1; i <= 6; i++) DB.vp_questions.push({ id: 'q-' + i, set_id: SET, seq: i, question: 'Q' + i, options: ['A', 'B', 'C', 'D'], correct_index: i % 4, points: 100, time_limit_s: 20 });
  LOG = []; DOWN = null; DOWN_STATUS = 404; ENV.VPH_HOST_PLAN = '1'; WHO = HOST;
}
var WHO = HOST;
verifyHostJwt = async function () { return WHO; };
requireStaff = async function (env, uid, venueId) { return { id: 'staff-1', role: 'host', venue_id: venueId, auth_user_id: uid }; };
venueInFreeMonth = async function () { return false; };
checkWeeklyFormatLimit = async function () { return null; };
stampWeeklyFormat = async function () {};
console = { log: function () {}, warn: function () {}, error: function () {} };
var rigFetch = fetch;
fetch = async function (url, opts) {
  if (DOWN && String(url).indexOf('/rest/v1/' + DOWN) >= 0) return resp(DOWN === 'vp_host_team' ? DOWN_STATUS : 503, { message: 'down' });
  return rigFetch(url, opts);
};
async function call(fn, body) { BODY = body; try { return await fn({}, ENV, json); } catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; } }
function trivia() { return call(handleHostGame, { session_id: SESSION, format: 'trivia', question_set_id: SET, question_count: 6 }); }
function teamReads() { return LOG.filter(function (l) { return /vp_host_team/.test(l); }); }
function started() { return DB.vp_games.some(function (g) { return g.status === 'running'; }); }

(async function () {
  print('\n1. A team host at a venue the owner picked starts the host\'s game');
  reset(); WHO = TEAMLOGIN;
  var r = await trivia();
  show('the team host starts trivia at their venue', r.status === 200 && started(), JSON.stringify(r.body).slice(0, 160));
  show('...one team read, by login AND host, limited', teamReads().length === 1 && teamReads()[0].indexOf('auth_user_id=eq.' + TEAMLOGIN) >= 0 && teamReads()[0].indexOf('host_id=eq.' + HOSTID) >= 0 && /limit=1/.test(teamReads()[0]), teamReads().join(' | '));

  print('\n2. Everyone else is held as before');
  reset(); WHO = TEAMLOGIN; DB.vp_host_team[0].venue_ids = ['77777777-7777-4777-8777-777777777777'];
  r = await trivia();
  show('the team host at a venue NOT on their list is held', r.status === 403 && r.body.code === 'host_plan_game' && !started(), JSON.stringify(r.body));
  reset(); WHO = TEAMLOGIN; DB.vp_host_team[0].host_id = OTHERHOST;
  r = await trivia();
  show('on ANOTHER host\'s team: held', r.status === 403 && r.body.code === 'host_plan_game', JSON.stringify(r.body));
  reset();
  r = await trivia();
  show('the venue\'s own login: still held', r.status === 403 && r.body.code === 'host_plan_game', JSON.stringify(r.body));
  reset(); WHO = HOSTLOGIN;
  r = await trivia();
  show('the host\'s own login starts it and never reads the team table', r.status === 200 && started() && teamReads().length === 0);
  reset(); WHO = TEAMLOGIN; DB.vp_host_venues[0].status = 'ended';
  r = await trivia();
  /* Dean's pick A (15 Dec 2026, pub-games-option-a-15dec.test.js): at a pub with no account of its own, once its host is gone
     the pub's own new starts wait for its own venueplay plan (pub_host_gone). The host's lock itself still holds nothing here. */
  show('no active link: the host\'s lock holds nobody and never reads the team table (the pub hold answers pub_host_gone: the host is gone)',
    r.body.code !== 'host_plan_game' && r.status === 403 && r.body.code === 'pub_host_gone' && teamReads().length === 0, JSON.stringify(r.body).slice(0, 120));

  print('\n2b. A team host who signed up for their own host plan too (Dean 14 Dec, S4 "Allow, keep both"): right at both hosts\' venues');
  reset(); WHO = TEAMLOGIN; DB.vp_host_accounts.push({ id: OTHERHOST, auth_user_id: TEAMLOGIN, status: 'active', plan_on: true });
  r = await trivia();
  show('at the team owner\'s venue: their own host account does not matter, the team row lets them start', r.status === 200 && started() && teamReads().length === 1, JSON.stringify(r.body).slice(0, 160));
  reset(); WHO = TEAMLOGIN; DB.vp_host_accounts.push({ id: OTHERHOST, auth_user_id: TEAMLOGIN, status: 'active', plan_on: true }); DB.vp_host_venues[0].host_id = OTHERHOST;
  r = await trivia();
  show('at their own plan\'s venue: the host\'s own login, started, the team table never read', r.status === 200 && started() && teamReads().length === 0, JSON.stringify(r.body).slice(0, 160));
  reset(); WHO = TEAMLOGIN; DB.vp_host_accounts.push({ id: OTHERHOST, auth_user_id: TEAMLOGIN, status: 'active', plan_on: true }); DB.vp_host_team[0].venue_ids = ['77777777-7777-4777-8777-777777777777'];
  r = await trivia();
  show('at an owner\'s venue NOT on their team list: still held, their own plan gives nothing there', r.status === 403 && r.body.code === 'host_plan_game' && !started(), JSON.stringify(r.body));

  print('\n3. The team table missing is "not on the team" (held, as before migration 262); any other failure fails open (S5)');
  reset(); WHO = TEAMLOGIN; DOWN = 'vp_host_team';
  r = await trivia();
  show('the table missing (262 not run): the team host is held, the night is not stopped for anyone else', r.status === 403 && r.body.code === 'host_plan_game' && !started(), JSON.stringify(r.body));
  reset(); WHO = TEAMLOGIN; DOWN = 'vp_host_team'; DOWN_STATUS = 503;
  r = await trivia();
  show('S5: the team read answers 503 (a down database, not a missing table): the team host\'s night starts (fails open)', r.status === 200 && started(), JSON.stringify(r.body).slice(0, 160));
  reset(); WHO = TEAMLOGIN; DOWN = 'vp_host_team'; DOWN_STATUS = 500;
  r = await trivia();
  show('S5: the team read answers 500: started too', r.status === 200 && started(), JSON.stringify(r.body).slice(0, 160));
  reset(); delete ENV.VPH_HOST_PLAN; WHO = TEAMLOGIN;
  r = await trivia();
  show('switch off: started, nothing of the host plan read', r.status === 200 && teamReads().length === 0);

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
