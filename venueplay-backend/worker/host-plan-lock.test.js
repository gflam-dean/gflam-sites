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
     2c. plan_on (review 30 Nov M-a): an active host whose plan HQ has switched off (plan_on not exactly true) holds
        nothing, on the same row already read; the console and the game start agree; a running room is never ended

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
         vp_host_accounts: [{ id: HOSTID, auth_user_id: HOSTLOGIN, status: 'active', plan_on: true }] };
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
/* THE LOCK ALONE. Since Dean's pick A (15 Dec 2026) the pub's own hold (venuePubGameHold, asked just before this lock on
   /host/game) also refuses a no-account venue's own starts once its host is gone: link ended, host paused, ended or with
   plan_on not true. This suite's venue is such a pub, and every check here is about the HOST'S LOCK, so the pub's hold is
   set aside (nothing held, nothing read, nothing kept for the lock) and judged in pub-games-option-a-15dec.test.js, which
   runs both together. Where they meet is still checked here: the wiring regex in section 4. */
venuePubGameHold = async function () { return null; };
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
  print('\n2c. THE LOCK LETS GO when HQ has switched the host\'s plan off (plan_on not true; review 30 Nov M-a)');
  var po = {};
  var poCases = [['true', true], ['false', false], ['null', null], ['missing', undefined], ['the string "true"', 'true'], ['the number 1', 1]];
  for (var pi = 0; pi < poCases.length; pi++) {
    reset(); ENV.VPH_HOST_PLAN = '1';
    if (poCases[pi][1] === undefined) delete DB.vp_host_accounts[0].plan_on; else DB.vp_host_accounts[0].plan_on = poCases[pi][1];
    r = await trivia();
    po[poCases[pi][0]] = r.status === 403 && r.body.code === 'host_plan_game' ? 'held' : (r.status === 200 && started() ? 'starts' : 'other ' + r.status);
  }
  show('plan_on true: another login is held', po['true'] === 'held', po);
  show('plan_on false (HQ switched hand billing off): the venue\'s own login starts trivia', po['false'] === 'starts', po);
  show('plan_on null or missing: not held', po['null'] === 'starts' && po['missing'] === 'starts', po);
  show('...only exactly true holds (the string "true" or the number 1 is not true)', po['the string "true"'] === 'starts' && po['the number 1'] === 'starts', po);
  reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_accounts[0].plan_on = false; DB.vp_host_venues[0].games = ['trivia', 'musical'];
  r = await call(handleHostGame, { session_id: SESSION, format: 'musical', pattern: 'one', prize: 'Tab', paper_count: 0, playlist: { name: 'Pub', songs: songs(60) } });
  show('plan_on false: musical bingo on the link is not held either', r.status === 200 && r.body.code !== 'host_plan_game', JSON.stringify(r.body).slice(0, 120));
  var combo = {};
  [['paused', function () { DB.vp_host_accounts[0].status = 'paused'; }],
   ['pending', function () { DB.vp_host_accounts[0].status = 'pending'; }],
   ['no login', function () { DB.vp_host_accounts[0].auth_user_id = null; }],
   ['own account', function () { DB.vp_venues[0].founding_id = 'f-own'; }]].forEach(function (c) { combo[c[0]] = c[1]; });
  var comboOut = {};
  for (var ck in combo) {
    reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_accounts[0].plan_on = true; combo[ck]();
    var on1 = await trivia();
    reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_accounts[0].plan_on = false; combo[ck]();
    var off1 = await trivia();
    comboOut[ck] = [on1.status, off1.status].join('/');
  }
  show('with plan_on true or false, a paused, pending or no-login host and an own-account venue all start (200/200)',
    Object.keys(comboOut).every(function (k) { return comboOut[k] === '200/200'; }), comboOut);
  reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_accounts[0].plan_on = false; DB.vp_host_accounts[0].auth_user_id = null;
  venueHostPlanHold = (0, eval)('(function () {' + holdSrc.replace('const VPH_LOCK_WITHOUT_LOGIN = false;', 'const VPH_LOCK_WITHOUT_LOGIN = true;') + '; return venueHostPlanHold; })()');
  r = await trivia();
  venueHostPlanHold = realHold;
  show('VPH_LOCK_WITHOUT_LOGIN flipped true still lets go when plan_on is false (plan off beats no-login hold)', r.status === 200 && started(), JSON.stringify(r.body).slice(0, 120));
  reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_accounts[0].plan_on = false;
  await trivia();
  show('plan_on false costs no extra read: the same host row (select names plan_on), never the vp_venues own-account read',
    hostReads().length === 2 && /vp_host_accounts\?[^ ]*select=auth_user_id,status,plan_on&limit=1/.test(hostReads()[1]) && LOG.filter(function (l) { return /select=founding_id,group_id/.test(l); }).length === 0, LOG.join(' | '));
  reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_accounts[0].plan_on = false;
  DB.vp_games.push({ id: 'g-running', session_id: SESSION, venue_id: VENUE, format: 'trivia', status: 'running', seq: 1, config: {} });
  DB.vp_host_accounts[0].plan_on = true;
  r = await trivia();
  var stillRunning = DB.vp_games.filter(function (g) { return g.id === 'g-running'; })[0];
  show('a refused start (plan on, another login) never ends the room already running', r.status === 403 && stillRunning && stillRunning.status === 'running', JSON.stringify(stillRunning));
  var lockSrc = /\nasync function venueHostPlanHeld\([\s\S]*?\nasync function venueHostPlanHold\([\s\S]*?\n\}\n/.exec(SRC)[0];
  /* 15 Dec 2026 (review-pub-games-15dec M1): the same rule also keeps the host's RUNNING game and trivia nights from the pub's
     own login (venueHostPlanHeldFormats, triviaSetForVenue; pub-login-holds-15dec.test.js judges them). Still never a write. */
  show('the lock never writes, and is asked only by /host/game, /host/hosted-by and (15 Dec) the host\'s running game and trivia nights',
    (SRC.match(/await venueHostPlanHold\(/g) || []).length === 1 && (SRC.match(/await venueHostPlanHeld\(/g) || []).length === 5 && !lockSrc.match(/sbPatch|sbPost|sbDelete|sbUpsert|sbRpc|method: '(PATCH|POST|DELETE)'/) &&
    /\nasync function venueHostPlanHeldFormats\(env, venueId, authUserId, staff, why\) \{\n  const held = await venueHostPlanHeld\(/.test(SRC) &&
    /\nasync function triviaSetForVenue\([^\n]*\n(?:[^\n]*\n){7,9}      await venueHostPlanHeld\(env, set\.owner_venue_id, \['trivia'\]/.test(SRC) &&
    /The pub's own login makes no trivia night at a host-plan pub[^\n]*\n  if \(env && String\(env\.VPH_HOST_PLAN \|\| ''\) === '1' && await venueHostPlanHeld\(env, venueId, \['trivia'\], authUserId, staff\)\)/.test(SRC),
    [(SRC.match(/await venueHostPlanHold\(/g) || []).length, (SRC.match(/await venueHostPlanHeld\(/g) || []).length]);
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
  show('the lock sits after the staff check, the terms check and the pub\'s own section 6 check (13 Dec), before the weekly limit',
    /const staff = await requireStaff\(env, authUserId, session\.venue_id, 'host'\);[^\n]*\n  const _vrow = \{\};\n[^\n]*venueTermsPending[^\n]*\n[^\n]*venuePubGameHold[^\n]*\n  if \(!isDemoSession\(session\) && isRaffle\) \{ const hp = await venueHostPubGameHold[^\n]*\n[^\n]*\n  if \(!isDemoSession\(session\) && \(isTrivia \|\| isMusical\)\) \{\n    const held = await venueHostPlanHold\(env, session\.venue_id, isTrivia \? 'trivia' : 'musical', authUserId, staff\);/.test(SRC));

  print('\n5. THE CONSOLE IS TOLD FIRST (queue/host-locks, Job 4 UI): /host/hosted-by carries the same answer, so the console greys the held game');
  var HOST_PLAN_HOLD_MSG = /\nconst HOST_PLAN_HOLD_MSG = '([^'\n]+)';\n/.exec(SRC)[1];   // the one named constant (Dean's yes pending)
  function hb() { return call(function (rq, env, j) { return handleHostedBy({ method: 'GET', url: 'https://game.test/host/hosted-by?venue_id=' + VENUE, headers: { get: function () { return ''; } } }, env, j); }, {}); }
  reset();
  var off = await hb();
  show('OFF: the answer carries no held key and reads no host plan table', off.status === 200 && !('held' in off.body) && hostReads().length === 0, JSON.stringify(off.body) + ' ' + hostReads().join(' | '));
  reset(); ENV.VPH_HOST_PLAN = 'yes';
  var offY = await hb();
  show('...and "yes" is still off: byte for byte the same answer', JSON.stringify(offY.body) === JSON.stringify(off.body) && hostReads().length === 0, JSON.stringify(offY.body));
  reset(); ENV.VPH_HOST_PLAN = '1';
  r = await hb();
  show('ON, another login at a host-plan venue (link: trivia): held.trivia is the lock\'s own words, held.musical null',
    r.status === 200 && r.body.held && r.body.held.trivia === HOST_PLAN_HOLD_MSG && r.body.held.musical === null, JSON.stringify(r.body));
  show('...and the answer is otherwise as before (the Hosted by keys still there)', 'trivia' in r.body && 'musical' in r.body && r.body.trivia === null, JSON.stringify(r.body));
  reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_venues[0].games = ['trivia', 'musical'];
  r = await hb();
  show('a link with both games: both held, the same words', r.body.held && r.body.held.trivia === HOST_PLAN_HOLD_MSG && r.body.held.musical === HOST_PLAN_HOLD_MSG, JSON.stringify(r.body));
  /* THE SAME DECISION: every fixture asked both ways, the console's answer must match the game start's. */
  var fx = [
    ['another login', function () {}],
    ['the host\'s own login', function () { WHO = HOSTLOGIN; }],
    ['host has no login', function () { DB.vp_host_accounts[0].auth_user_id = null; }],
    ['host paused', function () { DB.vp_host_accounts[0].status = 'paused'; }],
    ['plan off (plan_on false)', function () { DB.vp_host_accounts[0].plan_on = false; }],
    ['plan_on null', function () { DB.vp_host_accounts[0].plan_on = null; }],
    ['plan_on missing', function () { delete DB.vp_host_accounts[0].plan_on; }],
    ['plan off and host paused', function () { DB.vp_host_accounts[0].plan_on = false; DB.vp_host_accounts[0].status = 'paused'; }],
    ['venue has its own account', function () { DB.vp_venues[0].founding_id = 'f-own'; }],
    ['venue in a group', function () { DB.vp_venues[0].group_id = 'g-own'; }],
    ['link ended', function () { DB.vp_host_venues[0].status = 'ended'; }],
    ['no link', function () { DB.vp_host_venues = []; }],
    ['HQ View as', function () { ADMINSTAFF = true; }],
    ['link read fails', function () { DOWN = 'vp_host_venues'; }],
    ['switch off', function () { delete ENV.VPH_HOST_PLAN; }]
  ];
  var agree = [], heldSaw = {};
  for (var fi = 0; fi < fx.length; fi++) {
    reset(); ENV.VPH_HOST_PLAN = '1'; fx[fi][1]();
    var h1 = await hb();
    reset(); ENV.VPH_HOST_PLAN = '1'; fx[fi][1]();
    var g1 = await trivia();
    var says = !!(h1.body && h1.body.held && h1.body.held.trivia), refused = g1.status === 403 && g1.body.code === 'host_plan_game';
    heldSaw[fx[fi][0]] = says;
    if (says !== refused || (says && h1.body.held.trivia !== g1.body.error)) agree.push(fx[fi][0] + ': console ' + says + ', start ' + refused);
  }
  show('the console\'s answer and the game start\'s agree in all ' + fx.length + ' cases (same words when held)', agree.length === 0, agree.join(' | '));
  show('...held only for another login at an active host-plan venue', heldSaw['another login'] === true && Object.keys(heldSaw).filter(function (k) { return heldSaw[k]; }).length === 1, JSON.stringify(heldSaw));
  reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_accounts[0].auth_user_id = null;
  r = await hb();
  show('the host has no login: nothing held, the answer has no held key (buttons normal)', r.status === 200 && !('held' in r.body), JSON.stringify(r.body));
  reset(); ENV.VPH_HOST_PLAN = '1'; DOWN = 'vp_host_venues';
  r = await hb();
  show('a failed host plan read: the answer still comes, nothing held, no ids logged', r.status === 200 && !('held' in r.body) && ERRS.every(function (e) { return e.indexOf(VENUE) < 0 && e.indexOf(HOST) < 0; }), JSON.stringify(r.body) + ' ' + ERRS.join(' | '));
  reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_venues[0].venue_id = '77777777-7777-4777-8777-777777777777';
  await hb();
  show('a venue not on any host plan: link reads only, by venue, limited; never the host account', hostReads().length >= 1 && hostReads().every(function (l) { return /vp_host_venues\?venue_id=eq\./.test(l) && /limit=1(&|$)/.test(l); }), hostReads().join(' | '));
  /* Jobs row 657 (8 Dec 2026): venueOnHostPlan reads vp_host_venues for the CONSENT rule (no host box at a host venue),
     not the lock; tools/test-host-plan-no-host-box.js judges it. It is cut out here so this count still means "the lock
     rule has one copy", and it must exist exactly once (a cut that matched nothing would hide nothing). */
  var CONSENT_FN = /\nasync function venueOnHostPlan\([\s\S]*?\n\}\n/.exec(SRC);
  var LOCK_SRC = CONSENT_FN ? SRC.replace(CONSENT_FN[0], '\n') : SRC;
  /* Break test 10 Dec 2026 (M2/M3): venueHostPlanUnlimited reads vp_host_venues for the ONCE-A-WEEK rule, not the lock;
     host-weekly-limit-10dec.test.js judges it. Cut out the same way, and it too must exist exactly once. */
  var WEEKLY_FN = /\nasync function venueHostPlanUnlimited\([\s\S]*?\n\}\n/.exec(LOCK_SRC);
  if (WEEKLY_FN) LOCK_SRC = LOCK_SRC.replace(WEEKLY_FN[0], '\n');
  /* 13 Dec 2026 (pub-games-13dec): venuePubGameHold reads vp_host_venues for the PUB's own games (section 6 first), not the
     host's lock; pub-games-13dec.test.js judges it. Cut out the same way, and it too must exist exactly once. */
  var PUB_FN = /\nasync function venuePubGameHold\([\s\S]*?\n\}\n/.exec(LOCK_SRC);
  if (PUB_FN) LOCK_SRC = LOCK_SRC.replace(PUB_FN[0], '\n');
  /* 17 Dec 2026 (row 856): venueHostPubGameHold reads vp_host_venues for the HOST running the pub's raffles and members draws,
     not the host's lock; host-raffles-draws-856-17dec.test.js judges it. Cut out the same way, and it too must exist exactly once. */
  var HPUB_FN = /\nasync function venueHostPubGameHold\([\s\S]*?\n\}\n/.exec(LOCK_SRC);
  if (HPUB_FN) LOCK_SRC = LOCK_SRC.replace(HPUB_FN[0], '\n');
  /* 28 Dec 2026 (audit B2): vphNightOpenAtHold reads vp_host_venues for WHEN a held host's hold began, not who may start a game;
     held-host-reads-278.test.js judges it. Cut out the same way, and it too must exist exactly once. */
  var NIGHT_FN = /\nasync function vphNightOpenAtHold\([\s\S]*?\n\}\n/.exec(LOCK_SRC);
  if (NIGHT_FN) LOCK_SRC = LOCK_SRC.replace(NIGHT_FN[0], '\n');
  show('the route calls the one lock function (never its own copy of the rule)',
    !!CONSENT_FN && !!WEEKLY_FN && !!PUB_FN && !!HPUB_FN && !!NIGHT_FN && (SRC.match(/\nasync function vphNightOpenAtHold\(/g) || []).length === 1 && (SRC.match(/\nasync function venuePubGameHold\(/g) || []).length === 1 && (SRC.match(/\nasync function venueHostPubGameHold\(/g) || []).length === 1 && (SRC.match(/\nasync function venueOnHostPlan\(/g) || []).length === 1 && (SRC.match(/\nasync function venueHostPlanUnlimited\(/g) || []).length === 1 && /const heldG = await venueHostPlanHeld\(env, venueId, \['trivia', 'musical'\], authUserId, staff\);[^\n]*\n  const heldT = \(heldG && heldG\.indexOf\('trivia'\) >= 0\) \? HOST_PLAN_HOLD_MSG : null;\n  const heldM = \(heldG && heldG\.indexOf\('musical'\) >= 0\) \? HOST_PLAN_HOLD_MSG : null;/.test(SRC) && (LOCK_SRC.match(/(?:sbGet|vphHoldGet)\(env, 'vp_host_venues'/g) || []).length === 1, (LOCK_SRC.match(/(?:sbGet|vphHoldGet)\(env, 'vp_host_venues'/g) || []).length);
  /* review-host-locks S2: ONE read of the venue's link per console load (it was one per game). */
  reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_venues[0].venue_id = '77777777-7777-4777-8777-777777777777';
  await hb();
  show('a venue not on any host plan, switch on: exactly ONE read (the link, by venue, limited) per console load', hostReads().length === 1 && /vp_host_venues\?venue_id=eq\./.test(hostReads()[0]), hostReads().join(' | '));
  reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_venues[0].games = ['trivia', 'musical'];
  r = await hb();
  var vReads = LOG.filter(function (l) { return /vp_venues\?[^ ]*select=founding_id,group_id/.test(l); });
  show('a held plan venue, both games: one link read, one host read, one venue read (was two of each), both held',
    hostReads().length === 2 && vReads.length === 1 && r.body.held && r.body.held.trivia === HOST_PLAN_HOLD_MSG && r.body.held.musical === HOST_PLAN_HOLD_MSG, LOG.join(' | '));
  reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_venues[0].games = ['musical'];
  r = await hb();
  show('link musical only, one read: musical held, trivia not', r.body.held && r.body.held.trivia === null && r.body.held.musical === HOST_PLAN_HOLD_MSG && hostReads().length === 2, JSON.stringify(r.body));
  reset(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_venues[0].games = ['musical'];
  await trivia();
  show('/host/game still reads only the link when its game is not on it (trivia start, link musical only)', hostReads().length === 1, hostReads().join(' | '));

  print('\n6. THE CONSOLE\'S HALF (/app/vp-hostedby.js held(), trivia/host.html, musical/host.html)');
  var LIB = readFile('venueplay/app/vp-hostedby.js');
  async function libWith(answer) {
    var w = { addEventListener: function () {}, innerWidth: 1920, innerHeight: 1080 };
    var d = { getElementById: function () { return null; }, createElement: function () { return {}; } };
    var lib = (new Function('window', 'document', 'fetch', LIB + '; return window.VPHostedBy;'))(w, d,
      function () { return Promise.resolve({ ok: true, json: function () { return Promise.resolve(answer); } }); });
    await lib.load('https://game', VENUE, function () { return 'tok'; }, 'trivia', null);
    return lib;
  }
  var L0 = await libWith({ trivia: null, musical: null });
  show('no held key (the switch off, or nothing held): held() is empty for both games', typeof L0.held === 'function' && L0.held('trivia') === '' && L0.held('musical') === '');
  var L1 = await libWith({ trivia: null, musical: null, held: { trivia: HOST_PLAN_HOLD_MSG, musical: null } });
  show('held trivia: the Worker\'s words, musical empty', L1.held('trivia') === HOST_PLAN_HOLD_MSG && L1.held('musical') === '', L1.held('trivia'));
  var L2 = await libWith({ trivia: null, musical: null, held: { trivia: 'Run <img src=x onerror=1> here', musical: 7 } });
  show('...as text only: markup characters dropped, a non-string is nothing', !/[<>]/.test(L2.held('trivia')) && L2.held('musical') === '', L2.held('trivia'));
  var TH = readFile('venueplay/app/trivia/host.html'), MH = readFile('venueplay/app/musical/host.html');
  [['trivia', TH], ['musical', MH]].forEach(function (pg) {
    var t = pg[1], n = pg[0];
    show(n + ': the words sit INSIDE the start bar, under the button (the bar rides the screen bottom, so they are always seen)',
      /<div class="vp-actionbar" id="startBar"><button class="btn pink big" id="startBtn">Open lobby<\/button><p class="vp-planhold" id="planHold" role="status" style="display:none;[^"]*"><\/p><\/div>/.test(t));
    show(n + ': greyed from the Worker\'s answer, written as text (never innerHTML)', /ph\.textContent=G\.planHold;/.test(t) && !/planHold[^\n]*innerHTML/.test(t) && t.indexOf('VPHostedBy.held("' + n + '")') > 0);
    show(n + ': a tap on the greyed button starts nothing', new RegExp('\\$\\("startBtn"\\)\\.addEventListener\\("click", function\\(\\)\\{\\s*if\\(G\\.planHold').test(t));
    show(n + ': the console asks no new route (it reads the /host/hosted-by answer it already asks for)', !/host-plan|\/host\/hold/.test(t.replace(/queue\/host-locks/g, '')));
  });
  var ABC = readFile('venueplay/app/vp-actionbar.css');
  show('held: both consoles pin the start bar to the window bottom (vp-held), and the shared bar CSS pins it and makes room at the page end (review-host-locks S1, 320x568)',
    /var sb=\$\("startBar"\); if\(sb\) sb\.classList\.toggle\("vp-held", on\);/.test(TH) && /var sb=\$\("startBar"\); if\(sb\) sb\.classList\.add\("vp-held"\);/.test(MH)
    && /\.vp-actionbar\.vp-held\{position:fixed;left:0;right:0;bottom:0;/.test(ABC) && /body:has\(#setupBlock:not\(\.hidden\) \.vp-actionbar\.vp-held\)\{padding-bottom:\d+px\}/.test(ABC));
  // review-host-followups A S-A1/S-A2: the pin and the room only on a phone or small tablet in portrait (under 768 wide), and
  // the room only while the set-up block shows (never the live console). Each rule must sit INSIDE that one media block.
  var SMALL = (ABC.match(/@media \(max-width:767px\)\{([\s\S]*?)\n\}/) || [])[1] || '';
  show('held: the bar is pinned only under 768 wide (a 1024x768 iPad keeps it in the set-up column), and the room at the page end is the set-up screen\'s only (S-A1, S-A2)',
    /\.vp-actionbar\.vp-held\{position:fixed;/.test(SMALL) && /body:has\(#setupBlock:not\(\.hidden\) \.vp-actionbar\.vp-held\)\{padding-bottom:220px\}/.test(SMALL)
    && (ABC.match(/position:fixed/g) || []).length === 1 && (ABC.match(/padding-bottom:220px/g) || []).length === 1);
  show('musical: New game is greyed too, and the song library finishing loading never un-greys Open lobby',
    /ng\.disabled=true;/.test(MH) && /fillPlaylists\(\); \$\("startBtn"\)\.disabled=!!G\.planHold;/.test(MH) && /function newGame\(\)\{\n    if\(G\.busy\) return;\n    if\(G\.planHold\)/.test(MH));
  show('trivia: the demo is never greyed (a demo start is never held), and Punters Reckon is left alone (it never calls /host/game)',
    /\(!DEMO && VPHostedBy\.held\)/.test(TH) && /var on=!!G\.planHold && G\.roundType!=="pr";/.test(TH));

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });

function songs(n) { var out = []; for (var i = 1; i <= n; i++) out.push({ title: 'Song ' + i, artist: 'Artist ' + i }); return out; }
