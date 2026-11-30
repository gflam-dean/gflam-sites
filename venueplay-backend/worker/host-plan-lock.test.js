/* THE HOST PLAN'S VENUE LOCK, RUN AND NOT WORD-SEARCHED (builds/host-build-30nov.md Job 4; migration 235).

   At a venue on a host's host plan (vp_host_venues, active), the host's games (trivia and/or musical bingo) start only
   from the host's own login. Drives the REAL shipped game Worker's /host/game (handleHostGame) on the rig
   (tools/rig-game-worker.js):
     1. OFF (VPH_HOST_PLAN not set, which is live today): nothing is read, every venue starts exactly as before
     2. ON: another login at the venue is refused trivia with words that say why; the host's own login starts it;
        a game not on the link (musical when the link is trivia only), a venue with no link or an ENDED link, bingo-free
        raffles and the demo are never held; an HQ admin (View as) is never held
     3. FAILS OPEN: a read that fails never stops a night, and the log carries no id
     4. scoped: only the exact value '1' switches it on; two reads, by key, limited

   Run from the repo root:  jsc venueplay-backend/worker/host-plan-lock.test.js */
load('tools/rig-game-worker.js');

var SESSION = '33333333-3333-4333-8333-333333333333';
var SET = '44444444-4444-4444-8444-444444444444';
var HOSTLOGIN = '55555555-5555-4555-8555-555555555555', HOSTID = '66666666-6666-4666-8666-666666666666';
var DOWN = null, ERRS = [];
function reset() {
  DB = { vp_sessions: [{ id: SESSION, venue_id: VENUE, join_code: 'ACDEFG', status: 'lobby', plan_cap_at_start: 0, paper: null }],
         vp_venues: [{ id: VENUE, name: 'Shell Tavern', status: 'active', created_at: '2026-01-01T00:00:00Z' }],
         vp_players: [], vp_games: [], vp_trivia_games: [], vp_trivia_answers: [], vp_questions: [], vp_venue_settings: [],
         vp_asked_questions: [], vp_admin_audit: [], v_vp_trivia_leaderboard: [],
         vp_question_sets: [{ id: SET, title: 'Set', owner_venue_id: null, visibility: 'library', question_count: 6 }],
         vp_host_venues: [{ id: 'l1', host_id: HOSTID, venue_id: VENUE, games: ['trivia'], status: 'active' }],
         vp_host_accounts: [{ id: HOSTID, auth_user_id: HOSTLOGIN, status: 'active' }] };
  for (var i = 1; i <= 6; i++) DB.vp_questions.push({ id: 'q-' + i, set_id: SET, seq: i, question: 'Q' + i, options: ['A', 'B', 'C', 'D'], correct_index: i % 4, points: 100, time_limit_s: 20 });
  LOG = []; ERRS = []; DOWN = null; delete ENV.VPH_HOST_PLAN; WHO = HOST; ADMINSTAFF = false;
}
var WHO = HOST, ADMINSTAFF = false;
verifyHostJwt = async function () { return WHO; };
requireStaff = async function (env, uid, venueId) { return ADMINSTAFF ? { id: null, role: 'owner', venue_id: venueId, is_admin: true, auth_user_id: uid } : { id: 'staff-1', role: 'host', venue_id: venueId, auth_user_id: uid }; };
venueInFreeMonth = async function () { return false; };
checkWeeklyFormatLimit = async function () { return null; };
stampWeeklyFormat = async function () {};
console = { log: function () {}, warn: function () {}, error: function () { ERRS.push(Array.prototype.join.call(arguments, ' ')); } };
var rigFetch = fetch;
fetch = async function (url, opts) {
  if (DOWN && String(url).indexOf('/rest/v1/' + DOWN) >= 0) return resp(503, { message: 'down' });
  /* PostgREST hands back ONLY the selected columns: modelled for the host plan tables, so a column the lock forgets to
     select reads as missing, as it would on the real database (the rig returns whole rows). */
  var sel = /\/rest\/v1\/(vp_host_[a-z_]+)\?[^#]*?[?&]?select=([a-z_,]+)/.exec(String(url));
  if (sel && sel[2] !== '*') {
    var keep = sel[2].split(',');
    return rigFetch(url, opts).then(function (r) { return r.json().then(function (rows) {
      if (!Array.isArray(rows)) return resp(r.status, rows);
      return resp(r.status, rows.map(function (row) { var o = {}; keep.forEach(function (k) { if (k in row) o[k] = row[k]; }); return o; }));
    }); });
  }
  return rigFetch(url, opts);
};
async function call(fn, body) { BODY = body; try { return await fn({}, ENV, json); } catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; } }
function trivia() { return call(handleHostGame, { session_id: SESSION, format: 'trivia', question_set_id: SET, question_count: 6 }); }
function hostReads() { return LOG.filter(function (l) { return /vp_host_(venues|accounts)/.test(l); }); }
function started() { return DB.vp_games.some(function (g) { return g.status === 'running'; }); }

(async function () {
  print('\n1. OFF: nothing read, nothing held');
  reset();
  var r = await trivia();
  show('another login starts trivia at a host-plan venue exactly as before', r.status === 200 && started(), JSON.stringify(r.body).slice(0, 160));
  show('...and no host plan table was read', hostReads().length === 0, hostReads().join(' | '));
  reset(); ENV.VPH_HOST_PLAN = 'yes';
  r = await trivia();
  show('only the exact value 1 switches it on ("yes" is still off, nothing read)', r.status === 200 && hostReads().length === 0);

  print('\n2. ON: the host\'s games start from the host\'s own login');
  reset(); ENV.VPH_HOST_PLAN = '1';
  r = await trivia();
  show('another login is refused trivia, 403 host_plan_game, with words that say why', r.status === 403 && r.body.code === 'host_plan_game' && /trivia host/.test(r.body.error) && !started(), JSON.stringify(r.body));
  var hw = String(r.body.error || '');
  show('...the words carry no phone number, no em dash, and say venueplay in lowercase', r.status === 403 && !/\d{4}\s?\d{3}/.test(hw) && hw.indexOf(String.fromCharCode(8212)) < 0 && /venueplay/.test(hw) && !/VenuePlay/.test(hw), hw);
  reset(); ENV.VPH_HOST_PLAN = '1'; WHO = HOSTLOGIN;
  r = await trivia();
  show('the host\'s own login starts it', r.status === 200 && started(), JSON.stringify(r.body).slice(0, 160));
  reset(); ENV.VPH_HOST_PLAN = '1';
  r = await call(handleHostGame, { session_id: SESSION, format: 'musical', pattern: 'one', prize: 'Tab', paper_count: 0, playlist: { name: 'Pub', songs: songs(60) } });
  show('a game not on the link (musical bingo, the link is trivia only) is the venue\'s own: not held', r.status === 200 && r.body.code !== 'host_plan_game', JSON.stringify(r.body).slice(0, 160));
  reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_venues[0].games = ['trivia', 'musical'];
  r = await call(handleHostGame, { session_id: SESSION, format: 'musical', pattern: 'one', prize: 'Tab', paper_count: 0, playlist: { name: 'Pub', songs: songs(60) } });
  show('musical bingo on the link is held for another login too', r.status === 403 && r.body.code === 'host_plan_game', JSON.stringify(r.body));
  reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_venues[0].status = 'ended';
  r = await trivia();
  show('an ENDED link holds nothing: the venue is free of the host the same day', r.status === 200 && started(), JSON.stringify(r.body).slice(0, 160));
  reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_venues[0].venue_id = '77777777-7777-4777-8777-777777777777';
  r = await trivia();
  show('a venue with no host-plan link is never held', r.status === 200 && started());
  reset(); ENV.VPH_HOST_PLAN = '1'; ADMINSTAFF = true;
  r = await trivia();
  show('an HQ admin (View as) is never held', r.status === 200 && started(), JSON.stringify(r.body).slice(0, 160));
  reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_accounts[0].auth_user_id = null;
  r = await trivia();
  show('a host account with NO login yet does not hold (VPH_LOCK_WITHOUT_LOGIN false): the venue starts its own night as today',
    r.status === 200 && started() && /\nconst VPH_LOCK_WITHOUT_LOGIN = false;\n/.test(SRC), JSON.stringify(r.body).slice(0, 160));
  var realHold = venueHostPlanHold;
  // The shipped block (the constant, the words and the function) with ONLY that one line flipped.
  var holdSrc = /\nconst VPH_LOCK_WITHOUT_LOGIN = false;\n[\s\S]*?\nasync function venueHostPlanHold\([\s\S]*?\n\}\n/.exec(SRC)[0];
  venueHostPlanHold = (0, eval)('(function () {' + holdSrc.replace('const VPH_LOCK_WITHOUT_LOGIN = false;', 'const VPH_LOCK_WITHOUT_LOGIN = true;') + '; return venueHostPlanHold; })()');
  reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_accounts[0].auth_user_id = null;
  r = await trivia();
  show('...with the one line flipped to true, a host with no login holds the host\'s games (nobody else starts them)', r.status === 403 && r.body.code === 'host_plan_game' && !started(), JSON.stringify(r.body).slice(0, 160));
  reset(); ENV.VPH_HOST_PLAN = '1';
  r = await trivia();
  show('...and flipped, a host WITH a login still holds as before', r.status === 403 && r.body.code === 'host_plan_game');
  venueHostPlanHold = realHold;

  print('\n2b. THE LOCK LETS GO when the venue has its own account, or the host is not active (review 30 Nov, M2 + M3)');
  reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_venues[0].founding_id = 'f-own';
  r = await trivia();
  show('the venue took its own venueplay account (founding_id) with the link still active: its owner starts trivia', r.status === 200 && started(), JSON.stringify(r.body).slice(0, 160));
  reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_venues[0].group_id = 'g-own';
  r = await trivia();
  show('the venue joined a group (group_id): not held', r.status === 200 && started(), JSON.stringify(r.body).slice(0, 160));
  var st = {};
  for (var si = 0, sl = ['paused', 'ended', 'pending']; si < sl.length; si++) {
    reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_accounts[0].status = sl[si];
    r = await trivia(); st[sl[si]] = r.status === 200 && started();
  }
  show('a paused, ended or pending host holds nothing: the venue\'s own logins start the night', st.paused && st.ended && st.pending, st);
  reset(); ENV.VPH_HOST_PLAN = '1';
  await trivia();
  var vr = LOG.filter(function (l) { return /vp_venues\?[^ ]*select=founding_id,group_id/.test(l); });
  show('the own-account read is one vp_venues row by id, limited, and only when the lock would hold', vr.length === 1 && /id=eq\./.test(vr[0]) && /limit=1(&|$)/.test(vr[0]), LOG.join(' | '));
  reset(); ENV.VPH_HOST_PLAN = '1'; WHO = HOSTLOGIN;
  await trivia();
  show('...the host\'s own login never needs it', LOG.filter(function (l) { return /select=founding_id,group_id/.test(l); }).length === 0);
  reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_sessions[0].is_demo = true;
  r = await trivia();
  show('the try-it demo is never held', r.status !== 403 && r.body.code !== 'host_plan_game', JSON.stringify(r.body).slice(0, 160));

  print('\n3. FAILS OPEN: a failed read never stops a night');
  reset(); ENV.VPH_HOST_PLAN = '1'; DOWN = 'vp_host_venues';
  r = await trivia();
  show('vp_host_venues cannot be read (or 235 not run): the game starts as before', r.status === 200 && started(), JSON.stringify(r.body).slice(0, 160));
  show('...and the log line carries no venue, session or login id', ERRS.length === 1 && ERRS.every(function (e) { return e.indexOf(VENUE) < 0 && e.indexOf(SESSION) < 0 && e.indexOf(HOST) < 0; }), ERRS.join(' | '));
  reset(); ENV.VPH_HOST_PLAN = '1'; DOWN = 'vp_host_accounts';
  r = await trivia();
  show('the host account cannot be read: the game starts as before', r.status === 200 && started());

  print('\n4. SCOPED');
  reset(); ENV.VPH_HOST_PLAN = '1';
  await trivia();
  show('two reads, each limited to one row, by key', hostReads().length === 2 && hostReads().every(function (l) { return /limit=1(&|$)/.test(l) && /(venue_id|id)=eq\./.test(l); }), hostReads().join(' | '));
  show('the lock sits after the staff check and the terms check, before the weekly limit',
    /const staff = await requireStaff\(env, authUserId, session\.venue_id, 'host'\);[^\n]*\n[^\n]*venueTermsPending[^\n]*\n[^\n]*\n  if \(!isDemoSession\(session\) && \(isTrivia \|\| isMusical\)\) \{\n    const held = await venueHostPlanHold\(env, session\.venue_id, isTrivia \? 'trivia' : 'musical', authUserId, staff\);/.test(SRC));

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });

function songs(n) { var out = []; for (var i = 1; i <= n; i++) out.push({ title: 'Song ' + i, artist: 'Artist ' + i }); return out; }
