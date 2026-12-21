/* THE PUB'S OWN LOGIN CANNOT PRINT THE HOST'S ANSWER SHEETS OR CHANGE THE HOST'S SPEED BONUS CHOICE (15 Dec 2026, Jobs row 851;
   builds/paper-speed-sheets-holds-15dec.md, the open item of builds/review-pub-overage-paper-holds-15dec.md SHOULD 2).

   pub-overage-paper-holds-15dec v2 held the host's paper night (team, print, round, mark, score, handoff) but left two venue
   level routes open:
     1. /host/paper/sheets: prints a stack of trivia answer sheets, moves the venue's sheet counter (paper_next) and sets
        its "has printed" flag
     2. /host/paper/speed: remembers the speed bonus pop-up's answer (paper_speed) for the venue's paper trivia nights
   At a pub whose host link covers trivia the pub's own login cannot start trivia (the lock), so every paper trivia night
   there is the host's. Both now ask the same rule as v2 (venueHostPlanHeldFormats, so venueHostPlanHeld) for 'trivia':
   the pub login gets 403 host_plan_paper with v2's words and nothing is written; the host, the host's team there and HQ
   View as get the SAME status, body and write as at a venue with no host plan; a link for musical bingo only leaves both
   the pub's; a failed or slow lock read lets the pub through as before (fails open, like v2), logged with no id.
   Drives the REAL shipped game Worker on the rig (tools/rig-game-worker.js).

   Section 9 (all-trivia-keys-hold-15dec, the open question of Jobs row 853): at such a pub the pub's own login may not change
   ANY trivia key through /host/game-prefs (403 host_plan_trivia, the trivia night words), with the same real-change test and
   fail open; musical bingo's saves untouched.

   Run from the repo root:  jsc venueplay-backend/worker/paper-speed-sheets-holds-15dec.test.js */
load('tools/rig-game-worker.js');

var HOSTLOGIN = '55555555-5555-4555-8555-555555555555', HOSTID = '66666666-6666-4666-8666-666666666666';
var PUBLOGIN = '77777777-7777-4777-8777-777777777777', MATE = '88888888-8888-4888-8888-888888888888', ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
var OTHER = '99999999-9999-4999-8999-999999999990';   // another venue the host's team login is NOT picked for
ENV.PAPER_CARD_KEY = 'unit-test-key';
/* The Worker's words, read from the shipped file (its consts live inside the rig's eval, not on the global). */
function wordsOf(name) { var m = new RegExp('const ' + name + " = ('(?:[^'\\\\]|\\\\.)*');").exec(SRC); if (!m) return '(no ' + name + ' in the Worker)'; return (0, eval)(m[1]); }
var PAPER_MSG = wordsOf('HOST_PLAN_PAPER_MSG');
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
console = { log: function () {}, warn: function () {}, error: function () { ERRS.push(Array.prototype.join.call(arguments, ' ')); } };
var rigFetch = fetch;
fetch = async function (url, opts) {
  var u = String(url);
  if (DOWN && u.indexOf('/rest/v1/' + DOWN) >= 0) return resp(503, { message: 'down' });
  if (/\/rest\/v1\/rpc\/vp_set_game_prefs$/.test(u)) {   // the venue's game prefs, merged as the SQL function does
    LOG.push('RPC vp_set_game_prefs');
    var a = JSON.parse(opts.body), row = DB.vp_venue_settings.filter(function (r) { return r.venue_id === a.p_venue_id; })[0];
    if (!row) { row = { venue_id: a.p_venue_id, game_prefs: {} }; DB.vp_venue_settings.push(row); }
    var gp = Object.assign({}, row.game_prefs || {}); gp[a.p_game] = Object.assign({}, gp[a.p_game] || {}, a.p_prefs); row.game_prefs = gp;
    return resp(200, gp);
  }
  return rigFetch(url, opts);
};
function reset(noPlan) {
  DB = {
    vp_venues: [{ id: VENUE, name: 'Shell Tavern', status: 'active', founding_id: null, group_id: null, created_at: '2026-01-01T00:00:00Z' },
                { id: OTHER, name: 'Other Arms', status: 'active', founding_id: null, group_id: null, created_at: '2026-01-01T00:00:00Z' }],
    vp_venue_settings: [{ venue_id: VENUE, game_prefs: { trivia: { paper_photo: true, paper_next: 41, paper_printed: true, paper_speed: 'keep' } } }],
    vp_venue_screen: [{ venue_id: VENUE, logo_url: 'https://example.com/logo.png' }],
    vp_admin_audit: [],
    vp_host_venues: noPlan ? [] : [{ id: 'l1', host_id: HOSTID, venue_id: VENUE, games: ['trivia', 'musical'], status: 'active' }],
    vp_host_accounts: [{ id: HOSTID, auth_user_id: HOSTLOGIN, status: 'active', plan_on: true }],
    vp_host_team: [{ id: 't1', host_id: HOSTID, auth_user_id: MATE, venue_ids: [VENUE] }]
  };
  LOG = []; ERRS = []; DOWN = null; ENV.VPH_HOST_PLAN = '1'; WHO = PUBLOGIN; _seed = 12345; _id = 0;
}
function req() { return { url: 'https://game.example/x', method: 'POST', headers: { get: function (h) { return /authorization/i.test(h) ? 'Bearer host-jwt' : null; } } }; }
async function call(fn, body, as) {
  if (as) WHO = as; BODY = body;
  try { return await fn(req(), ENV, json); }
  catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; }
}
function prefs() { var r = DB.vp_venue_settings.filter(function (x) { return x.venue_id === VENUE; })[0]; return (r && r.game_prefs && r.game_prefs.trivia) || {}; }
function hostReads() { return LOG.filter(function (l) { return /vp_host_/.test(l); }); }
var SHEETS = { venue_id: VENUE, count: 3, layouts: ['A', 'B'], host: 'Sam' };
var SPEED = { venue_id: VENUE, choice: 'off' };
/* [name, handler, body, written(): the route's write landed] */
var ROUTES = [
  ['/host/paper/sheets', handlePaperSheets, SHEETS, function () { return prefs().paper_next === 44 && DB.vp_admin_audit.some(function (a) { return a.action === 'paper_sheets_printed'; }); }],
  ['/host/paper/speed', handlePaperSpeed, SPEED, function () { return prefs().paper_speed === 'off'; }]
];
function link(f) { if (DB.vp_host_venues[0]) f(DB.vp_host_venues[0]); }   // a venue with no host plan has no link to change
function setup(noPlan, tweak) { reset(noPlan); if (tweak) tweak(); }
/* Everything these routes could write: the venue's game prefs and the audit rows. */
function snap() { return JSON.stringify([DB.vp_venue_settings, DB.vp_admin_audit]); }
async function answer(rt, as, noPlan, tweak) { setup(noPlan, tweak); var r = await call(rt[1], rt[2], as); return JSON.stringify([r.status, r.body, DB.vp_venue_settings, DB.vp_admin_audit]); }

/* ROUND 2 (v2 review SHOULD 1): /host/paper/check and /host/paper/scan on the host's running musical bingo. A night with
   the host's printed musical cards (printed by the host's login, as v2 allows) and a running musical bingo game on that
   playlist, with row 1 of card 1 played, so a check or scan of card 1 is a WIN: a paper player, a card and a claim. */
var S_M = '33333333-3333-4333-8333-3333333333a1', G_MUS = '44444444-4444-4444-8444-4444444444a1', G_TRI = '44444444-4444-4444-8444-4444444444a2';
var CARD = {};
function songs(n) { var a = []; for (var i = 1; i <= n; i++) a.push({ title: 'Song ' + i, artist: 'Band ' + i }); return a; }
async function setupM(noPlan, tweak) {
  reset(noPlan);
  DB.vp_sessions = [{ id: S_M, venue_id: VENUE, join_code: 'ACDEFH', status: 'running', created_by: 'host-1', lobby_format: 'musical_bingo', plan_cap_at_start: 20, paper: null, opened_at: new Date(NOWMS).toISOString(), created_at: new Date(NOWMS).toISOString() }];
  DB.vp_venues[0].timezone = 'Australia/Brisbane';
  DB.vp_players = []; DB.vp_games = []; DB.vp_cards = []; DB.vp_claims = []; DB.vp_music_games = []; DB.vp_music_plays = []; DB.vp_playlists = []; DB.vp_playlist_songs = [];
  WHO = HOSTLOGIN; BODY = { session_id: S_M, kind: 'musical', count: 4, playlist: { name: 'Pub Classics', songs: songs(60) } };
  var pr = await handlePaperPrint(req(), ENV, json);
  if (pr.status !== 200) throw new Error('fixture print failed ' + JSON.stringify(pr).slice(0, 200));
  var m = DB.vp_sessions[0].paper.musical;
  DB.vp_games.push({ id: G_MUS, session_id: S_M, seq: 1, format: 'musical_bingo', status: 'running', config: { playlist_id: m.playlist_id, playlist_name: m.playlist_name } });
  DB.vp_games.push({ id: G_TRI, session_id: S_M, seq: 2, format: 'trivia', status: 'running', config: {} });
  DB.vp_music_games.push({ game_id: G_MUS, pattern: 'one_line' });
  var cells = m.cards[0].cells;
  for (var q = 0; q < 5; q++) if (q !== 12) DB.vp_music_plays.push({ game_id: G_MUS, song_id: cells[q].song_id, played_at: '2026-09-19T09:3' + q + ':00Z', seq: q + 1 });
  CARD.code = pvCodeUrl(pvMakeCode(pvKey(ENV), m.set, 1, m.tag));
  LOG = []; ERRS = []; WHO = PUBLOGIN;
  if (tweak) tweak();
}
function mWritten() { return JSON.stringify([DB.vp_players, DB.vp_cards, DB.vp_claims, DB.__events || [], DB.vp_admin_audit]); }
function claimed() { return DB.vp_claims.length === 1 && DB.vp_claims[0].status === 'pending'; }
var MROUTES = [
  ['/host/paper/check', function () { return handlePaperCheck; }, function () { return { game_id: G_MUS, card_no: 1 }; }, function (r) { return r.body.auto_verdict === 'valid'; }],
  ['/host/paper/scan', function () { return handlePaperScan; }, function () { return { game_id: G_MUS, code: CARD.code }; }, function (r) { return r.body.state === 'win'; }]
];
async function mCall(rt, as) { return await call(rt[1](), rt[2](), as); }
async function mAnswer(rt, as, noPlan, tweak) { await setupM(noPlan, tweak); var r = await mCall(rt, as); return JSON.stringify([r.status, r.body, mWritten()]); }

(async function () {
  print('\n1. The pub login cannot print the host\'s sheets or change the host\'s speed bonus choice, and nothing is written');
  for (var i = 0; i < ROUTES.length; i++) {
    var rt = ROUTES[i];
    setup(); var before = snap();
    var r = await call(rt[1], rt[2], PUBLOGIN);
    show(rt[0] + ': the pub login gets 403 host_plan_paper with v2\'s paper words, the venue\'s prefs and audit unchanged',
      r.status === 403 && r.body.code === 'host_plan_paper' && r.body.error === PAPER_MSG && snap() === before && !rt[3](), JSON.stringify(r).slice(0, 200));
  }
  setup(); r = await call(handlePaperSheets, { venue_id: VENUE, count: 0, layouts: ['A'] }, PUBLOGIN);
  show('/host/paper/sheets: a held pub login is refused before the counts are judged (no hint about the host\'s stack)', r.status === 403 && r.body.code === 'host_plan_paper', JSON.stringify(r).slice(0, 160));
  setup(); r = await call(handlePaperSpeed, { venue_id: VENUE, choice: 'keep' }, PUBLOGIN);
  show('/host/paper/speed: the pub login cannot turn the host\'s choice back on either (keep)', r.status === 403 && prefs().paper_speed === 'keep', JSON.stringify(r).slice(0, 160));
  setup(); r = await call(handlePaperSheetState, { venue_id: VENUE }, PUBLOGIN);
  show('/host/paper/sheet-state only reads: the pub login still sees the venue\'s paper state, nothing of the host plan asked', r.status === 200 && r.body.next === 41 && r.body.speed_choice === 'keep' && hostReads().length === 0, JSON.stringify(r).slice(0, 160));

  print('\n2. The host, their team there and HQ View as: the same status, body and write as at a venue with no host plan');
  var who = [['the host', HOSTLOGIN], ['the host\'s team', MATE], ['HQ View as', ADMIN]];
  for (i = 0; i < ROUTES.length; i++) {
    for (var w = 0; w < who.length; w++) {
      var a = await answer(ROUTES[i], who[w][1]), b0 = await answer(ROUTES[i], who[w][1], true);
      setup(); var rw = await call(ROUTES[i][1], ROUTES[i][2], who[w][1]);
      show(ROUTES[i][0] + ': ' + who[w][0] + ' as before (same answer, same write)', a === b0 && rw.status === 200 && ROUTES[i][3](), a.slice(0, 160) + ' VS ' + b0.slice(0, 160));
    }
  }
  var hqReads = [];
  for (i = 0; i < ROUTES.length; i++) { setup(); await call(ROUTES[i][1], ROUTES[i][2], ADMIN); hqReads = hqReads.concat(hostReads()); }
  show('HQ View as: nothing of the host plan is read, on either route', hqReads.length === 0, hqReads.join(' | '));
  var tr = [];
  for (i = 0; i < ROUTES.length; i++) { setup(false, function () { DB.vp_host_team[0].venue_ids = [OTHER]; }); var tt = await call(ROUTES[i][1], ROUTES[i][2], MATE); tr.push(tt.status + ' ' + (tt.body.code || '')); }
  show('a team host the owner did NOT pick for this pub is held like the pub login (the lock\'s own team rule)', tr.every(function (x) { return x === '403 host_plan_paper'; }), tr.join(', '));

  print('\n3. A venue with no host plan, the switch off: the pub login as before');
  for (i = 0; i < ROUTES.length; i++) {
    var np = await answer(ROUTES[i], PUBLOGIN, true);
    setup(true); await call(ROUTES[i][1], ROUTES[i][2], PUBLOGIN); var npWrote = ROUTES[i][3]();
    show(ROUTES[i][0] + ': a venue with no host plan, the pub login goes ahead (200, written)', JSON.parse(np)[0] === 200 && npWrote, np.slice(0, 160));
    var off = await answer(ROUTES[i], PUBLOGIN, false, function () { delete ENV.VPH_HOST_PLAN; });
    show(ROUTES[i][0] + ': switch off, the pub login exactly as at a venue with no host plan, nothing of the host plan read', off === np && hostReads().length === 0, off.slice(0, 120));
  }

  print('\n4. Lets go where the lock lets go');
  var lets = [
    ['host paused', function () { DB.vp_host_accounts[0].status = 'paused'; }],
    ['plan_on off', function () { DB.vp_host_accounts[0].plan_on = false; }],
    ['link ended', function () { link(function (l) { l.status = 'ended'; }); }],
    ['the venue has its own account', function () { DB.vp_venues[0].founding_id = 'f-1'; }],
    ['the venue is in a group', function () { DB.vp_venues[0].group_id = 'g-1'; }],
    ['host has no login yet', function () { DB.vp_host_accounts[0].auth_user_id = null; }],
    ['a link for musical bingo only (the sheets and the speed bonus are the pub\'s own trivia)', function () { link(function (l) { l.games = ['musical']; }); }]
  ];
  for (var k = 0; k < lets.length; k++) {
    var same = [];
    for (i = 0; i < ROUTES.length; i++) {
      var lp = await answer(ROUTES[i], PUBLOGIN, false, lets[k][1]), ln = await answer(ROUTES[i], PUBLOGIN, true, lets[k][1]);
      if (!(lp === ln && JSON.parse(lp)[0] === 200)) same.push(ROUTES[i][0]);
    }
    show(lets[k][0] + ': the pub login prints sheets and sets the speed bonus exactly as at a venue with no host plan', same.length === 0, same.join(', '));
  }
  var to = [];
  for (i = 0; i < ROUTES.length; i++) { setup(false, function () { DB.vp_host_venues[0].games = ['trivia']; }); var t1 = await call(ROUTES[i][1], ROUTES[i][2], PUBLOGIN); to.push(t1.status + ' ' + (t1.body.code || '')); }
  show('a link for trivia only: both still held for the pub login', to.every(function (x) { return x === '403 host_plan_paper'; }), to.join(', '));

  print('\n5. Fails open, like v2: a failed or slow lock read lets the pub through as before, logged with no id');
  var downs = ['vp_host_venues', 'vp_host_accounts', 'vp_host_team'];
  for (var d = 0; d < downs.length; d++) {
    for (i = 0; i < ROUTES.length; i++) {
      setup(); DOWN = downs[d]; r = await call(ROUTES[i][1], ROUTES[i][2], PUBLOGIN);
      var errs = ERRS.slice(); DOWN = null;
      show(ROUTES[i][0] + ': ' + downs[d] + ' read failing, the pub login goes ahead as before (200, written), logged with no id',
        r.status === 200 && ROUTES[i][3]() && errs.length >= 1 && errs.every(function (x) { return x.indexOf(VENUE) < 0 && x.indexOf(PUBLOGIN) < 0 && x.indexOf(HOSTID) < 0; }),
        [r.status, errs.join(' | ')].join(' ').slice(0, 200));
    }
  }
  var realGet = vphHoldGet, late = 0;
  vphHoldGet = async function () { late++; var e = new Error('late'); e.vphTimeout = true; throw e; };
  for (i = 0; i < ROUTES.length; i++) {
    setup(); late = 0; r = await call(ROUTES[i][1], ROUTES[i][2], PUBLOGIN);
    show(ROUTES[i][0] + ': a lock read that is late (the 750 ms limit): the pub login goes ahead as before, logged as a timeout',
      late >= 1 && r.status === 200 && ROUTES[i][3]() && ERRS.some(function (x) { return /timeout/.test(x); }), [late, r.status, ERRS.join(' | ')].join(' ').slice(0, 200));
  }
  vphHoldGet = realGet;

  print('\n6. One rule, not a second copy; held before the write; the words');
  function body(f) { var a = SRC.indexOf('async function ' + f + '('), z = SRC.indexOf('\nasync function ', a + 10); return a < 0 ? '' : SRC.slice(a, z); }
  var ok = [['handlePaperSheets', 'Sheets'], ['handlePaperSpeed', 'Speed']].every(function (p) {
    var s = body(p[0]), h = s.indexOf('venueHostPlanHeldFormats(env, venueId, authUserId, staff)'), w = s.indexOf("sbRpc(env, 'vp_set_game_prefs'");
    return h > 0 && w > h && new RegExp("fmts" + p[1] + " && fmts" + p[1] + "\\.indexOf\\('trivia'\\) >= 0\\) return json\\(\\{ error: HOST_PLAN_PAPER_MSG, code: 'host_plan_paper' \\}, 403\\)").test(s) &&
      (s.match(/vphHoldGet|vp_host_venues|vp_host_accounts/g) || []).length === 0;
  });
  show('sheets and speed ask venueHostPlanHeldFormats (the lock itself) for trivia before the prefs write, with v2\'s words and code, never a read of their own', ok);
  show('the words: lowercase venueplay, no dash, no phone number', /venueplay/.test(PAPER_MSG) && !/[\u2013\u2014]/.test(PAPER_MSG) && !/VenuePlay|Venueplay/.test(PAPER_MSG) && !/\d{4}\s?\d{3}/.test(PAPER_MSG), PAPER_MSG);

  print('\n7. Round 2: /host/paper/check and /host/paper/scan on the host\'s musical bingo (v2 review SHOULD 1)');
  for (i = 0; i < MROUTES.length; i++) {
    var mr = MROUTES[i];
    await setupM(); var mb = mWritten();
    r = await mCall(mr, PUBLOGIN);
    show(mr[0] + ': the pub login gets 403 host_plan_paper with v2\'s words; no paper player, card, claim or event on the host\'s console',
      r.status === 403 && r.body.code === 'host_plan_paper' && r.body.error === PAPER_MSG && mWritten() === mb && DB.vp_claims.length === 0, JSON.stringify(r).slice(0, 200));
    for (w = 0; w < who.length; w++) {
      var ma = await mAnswer(mr, who[w][1]), mn = await mAnswer(mr, who[w][1], true);
      await setupM(); var mw = await mCall(mr, who[w][1]);
      show(mr[0] + ': ' + who[w][0] + ' as before (same answer, same claim)', ma === mn && mw.status === 200 && mr[3](mw) && claimed(), ma.slice(0, 140) + ' VS ' + mn.slice(0, 140));
    }
    var mnp = await mAnswer(mr, PUBLOGIN, true);
    show(mr[0] + ': a venue with no host plan, the pub login checks the card as before (a win, a claim)', JSON.parse(mnp)[0] === 200 && mr[3]({ body: JSON.parse(mnp)[1] }), mnp.slice(0, 140));
    var moff = await mAnswer(mr, PUBLOGIN, false, function () { delete ENV.VPH_HOST_PLAN; });
    show(mr[0] + ': switch off, exactly as at a venue with no host plan, nothing of the host plan read', moff === mnp && hostReads().length === 0, moff.slice(0, 120));
    var mdemo = await mAnswer(mr, PUBLOGIN, false, function () { DB.vp_sessions[0].is_demo = true; }), mdemoN = await mAnswer(mr, PUBLOGIN, true, function () { DB.vp_sessions[0].is_demo = true; });
    show(mr[0] + ': a demo round is the venue\'s own, the pub login as before', mdemo === mdemoN && JSON.parse(mdemo)[0] === 200, mdemo.slice(0, 120));
    var mt = await mAnswer(mr, PUBLOGIN, false, function () { link(function (l) { l.games = ['trivia']; }); });
    show(mr[0] + ': a link for trivia only: musical bingo is the pub\'s own, checked exactly as at a venue with no host plan', mt === mnp, mt.slice(0, 120));
    await setupM(false, function () { link(function (l) { l.games = ['musical']; }); }); r = await mCall(mr, PUBLOGIN);
    show(mr[0] + ': a link for musical bingo only: held (it follows the game\'s format, not trivia)', r.status === 403 && r.body.code === 'host_plan_paper' && DB.vp_claims.length === 0, JSON.stringify(r).slice(0, 120));
    var mlets = [];
    for (k = 0; k < lets.length - 1; k++) { var lp2 = await mAnswer(mr, PUBLOGIN, false, lets[k][1]), ln2 = await mAnswer(mr, PUBLOGIN, true, lets[k][1]); if (!(lp2 === ln2 && JSON.parse(lp2)[0] === 200)) mlets.push(lets[k][0]); }
    show(mr[0] + ': every let-go of the lock (paused, plan off, link ended, own account, group, no login): the pub as before', mlets.length === 0, mlets.join(', '));
    for (d = 0; d < downs.length; d++) {
      await setupM(); DOWN = downs[d]; r = await mCall(mr, PUBLOGIN); var merrs = ERRS.slice(); DOWN = null;
      show(mr[0] + ': ' + downs[d] + ' read failing, the pub login goes ahead as before (a claim), logged with no id',
        r.status === 200 && claimed() && merrs.length >= 1 && merrs.every(function (x) { return x.indexOf(VENUE) < 0 && x.indexOf(PUBLOGIN) < 0 && x.indexOf(HOSTID) < 0; }), [r.status, merrs.join(' | ')].join(' ').slice(0, 200));
    }
  }
  await setupM(); r = await call(handlePaperScan, { session_id: S_M, code: CARD.code }, PUBLOGIN);
  show('/host/paper/scan with no game only says what the card is: the pub login sees it, nothing written, nothing of the host plan asked',
    r.status === 200 && r.body.state === 'no_game' && DB.vp_claims.length === 0 && DB.vp_players.length === 0 && hostReads().length === 0, JSON.stringify(r).slice(0, 160));
  await setupM(false, function () { link(function (l) { l.games = ['musical']; }); }); r = await call(handlePaperScan, { game_id: G_TRI, code: CARD.code }, PUBLOGIN);
  show('/host/paper/scan against a trivia game with a musical-only link: not held (the pub\'s own trivia), it only reads, as before', r.status === 200 && r.body.state === 'no_game' && DB.vp_claims.length === 0, JSON.stringify(r).slice(0, 160));
  await setupM(); r = await call(handlePaperScan, { game_id: G_TRI, code: CARD.code }, PUBLOGIN);
  show('/host/paper/scan naming the host\'s trivia game: held by that game\'s format', r.status === 403 && r.body.code === 'host_plan_paper', JSON.stringify(r).slice(0, 160));
  var cb = body('handlePaperCheck'), sb = body('handlePaperScan');
  show('check and scan ask venueHostPlanHeldFormats (the lock) with v2\'s words before any write (check: musical_bingo; scan: the game\'s format)',
    /heldCard && heldCard\.indexOf\('musical_bingo'\) >= 0\) return json\(\{ error: HOST_PLAN_PAPER_MSG, code: 'host_plan_paper' \}, 403\)/.test(cb) && cb.indexOf('venueHostPlanHeldFormats(') < cb.indexOf('paperCheckCore(') &&
    /heldCard && heldCard\.indexOf\(game\.format\) >= 0\) return json\(\{ error: HOST_PLAN_PAPER_MSG, code: 'host_plan_paper' \}, 403\)/.test(sb) && sb.indexOf('venueHostPlanHeldFormats(') < sb.indexOf("sbInsert(env, 'vp_admin_audit'") && sb.indexOf('venueHostPlanHeldFormats(') < sb.indexOf('paperCheckCore('));

  print('\n8. Round 3 (Jobs row 853, review S1): /host/game-prefs and the host\'s paper trivia keys');
  function gp(prefs, game) { return { venue_id: VENUE, game: game || 'trivia', prefs: prefs }; }
  function triv() { return JSON.stringify(prefs()); }
  function T30() { DB.vp_venue_settings[0].game_prefs.trivia.time_s = 30; }
  async function gpAnswer(body, as, noPlan, tweak) { setup(noPlan, tweak); var g = await call(handleGamePrefs, body, as); return JSON.stringify([g.status, g.body, DB.vp_venue_settings]); }
  var OFF = gp({ paper_photo: false }), TICK = gp({ paper_mark: 'tick' }), BOTH = gp({ paper_photo: false, time_s: 30 });
  var HELD = [['switch paper photo marking off', OFF], ['change the marking style', TICK]];
  for (i = 0; i < HELD.length; i++) {
    setup(); var gb0 = triv(); r = await call(handleGamePrefs, HELD[i][1], PUBLOGIN);
    show('the pub login cannot ' + HELD[i][0] + ' for the host\'s paper trivia: 403 host_plan_paper with v2\'s words, nothing saved',
      r.status === 403 && r.body.code === 'host_plan_paper' && r.body.error === PAPER_MSG && triv() === gb0, JSON.stringify(r).slice(0, 160));
  }
  setup(); var gb1 = triv(); r = await call(handleGamePrefs, BOTH, PUBLOGIN);
  show('a save that changes a paper key AND another key is refused whole: nothing saved, never half a save (the timer is not saved either)', r.status === 403 && triv() === gb1 && prefs().time_s === undefined, JSON.stringify(r).slice(0, 160));
  /* time_s is saved as 30 first in the next four: every other trivia key is the host's too (section 9,
     all-trivia-keys-hold-15dec), so these send it unchanged and judge the paper keys alone. */
  setup(false, T30); r = await call(handleGamePrefs, gp({ time_s: 30 }), PUBLOGIN);
  show('a trivia save with no paper key and nothing changed: saved as before, never the paper words (the other keys: section 9)', r.status === 200 && prefs().time_s === 30 && r.body.code !== 'host_plan_paper', JSON.stringify(r).slice(0, 160));
  setup(false, T30); DB.vp_venue_settings[0].game_prefs.trivia.paper_mark = 'tick'; r = await call(handleGamePrefs, gp({ paper_mark: 'tick', time_s: 30 }), PUBLOGIN);
  show('a paper key sent with the value already saved is not a change: the rest of the save goes through', r.status === 200 && prefs().time_s === 30 && prefs().paper_mark === 'tick', JSON.stringify(r).slice(0, 160));
  setup(false, T30); r = await call(handleGamePrefs, gp({ paper_mark: 'fill', time_s: 30 }), PUBLOGIN);
  show('a mark of fill where none is saved is the same mark (fill is the default): saved', r.status === 200 && prefs().time_s === 30, JSON.stringify(r).slice(0, 160));
  setup(false, T30); DB.vp_venue_settings[0].game_prefs.trivia.paper_photo = undefined; r = await call(handleGamePrefs, gp({ paper_photo: false, time_s: 30 }), PUBLOGIN);
  show('switch off where it was never switched on is the same switch: saved', r.status === 200 && prefs().time_s === 30, JSON.stringify(r).slice(0, 160));
  setup(); r = await call(handleGamePrefs, gp({ prize: 'Meat tray', pattern: 'one' }, 'musical'), PUBLOGIN);
  show('the pub login\'s musical bingo prefs are their own save, never asked here: saved as before, nothing of the host plan read', r.status === 200 && hostReads().length === 0 && (DB.vp_venue_settings[0].game_prefs.musical || {}).prize === 'Meat tray', JSON.stringify(r).slice(0, 160));
  setup(); var gq = { url: 'https://game.example/host/game-prefs?venue_id=' + VENUE + '&game=trivia', method: 'GET', headers: req().headers }; WHO = PUBLOGIN;
  r = await handleGamePrefs(gq, ENV, json);
  show('reading the prefs (GET) is never held: the pub login sees the paper switch, nothing of the host plan asked', r.status === 200 && r.body.prefs.paper_photo === true && hostReads().length === 0, JSON.stringify(r).slice(0, 160));
  for (i = 0; i < HELD.length; i++) {
    for (w = 0; w < who.length; w++) {
      var ga = await gpAnswer(HELD[i][1], who[w][1]), gn = await gpAnswer(HELD[i][1], who[w][1], true);
      show('/host/game-prefs ' + HELD[i][0] + ': ' + who[w][0] + ' as before (same answer, same save)', ga === gn && JSON.parse(ga)[0] === 200, ga.slice(0, 120) + ' VS ' + gn.slice(0, 120));
    }
    var gnp = await gpAnswer(HELD[i][1], PUBLOGIN, true);
    var goff = await gpAnswer(HELD[i][1], PUBLOGIN, false, function () { delete ENV.VPH_HOST_PLAN; });
    show('/host/game-prefs ' + HELD[i][0] + ': no host plan, or the switch off: the pub login as before', JSON.parse(gnp)[0] === 200 && goff === gnp && hostReads().length === 0, goff.slice(0, 120));
    var gm = await gpAnswer(HELD[i][1], PUBLOGIN, false, function () { link(function (l) { l.games = ['musical']; }); });
    show('/host/game-prefs ' + HELD[i][0] + ': a link for musical bingo only, the pub\'s own trivia: as before', gm === gnp, gm.slice(0, 120));
    var glets = [];
    for (k = 0; k < lets.length - 1; k++) { var glp = await gpAnswer(HELD[i][1], PUBLOGIN, false, lets[k][1]), gln = await gpAnswer(HELD[i][1], PUBLOGIN, true, lets[k][1]); if (!(glp === gln && JSON.parse(glp)[0] === 200)) glets.push(lets[k][0]); }
    show('/host/game-prefs ' + HELD[i][0] + ': every let-go of the lock, the pub as before', glets.length === 0, glets.join(', '));
    var gdowns = downs.concat(['vp_venue_settings']);
    for (d = 0; d < gdowns.length; d++) {
      setup(); DOWN = gdowns[d]; r = await call(handleGamePrefs, HELD[i][1], PUBLOGIN); var gerrs = ERRS.slice(); DOWN = null;
      var saved = HELD[i][1].prefs.paper_photo === false ? prefs().paper_photo === false : prefs().paper_mark === 'tick';
      show('/host/game-prefs ' + HELD[i][0] + ': ' + gdowns[d] + ' read failing, the save goes ahead as before (fails open), logged with no id',
        r.status === 200 && saved && gerrs.length >= 1 && gerrs.every(function (x) { return x.indexOf(VENUE) < 0 && x.indexOf(PUBLOGIN) < 0 && x.indexOf(HOSTID) < 0; }), [r.status, gerrs.join(' | ')].join(' ').slice(0, 200));
    }
  }
  var gpb = body('handlePaperSheets') && SRC.slice(SRC.indexOf('async function handleGamePrefs('), SRC.indexOf('\nfunction withHostPlanHeld('));
  show('/host/game-prefs asks the paper hold (the lock, for trivia, v2\'s words) before the save, and the held keys are photo marking and the marking style',
    /if \(game === 'trivia' && await gpPaperHeld\(env, venueId, authUserId, staff, clean, gpAsk\)\) return json\(\{ error: HOST_PLAN_PAPER_MSG, code: 'host_plan_paper' \}, 403\)/.test(gpb) &&
    gpb.indexOf('gpPaperHeld(') < gpb.indexOf("sbRpc(env, 'vp_set_game_prefs'") && /const GP_PAPER_KEYS = \['paper_photo', 'paper_mark'\];/.test(SRC) &&
    /const fm = await venueHostPlanHeldFormats\(env, venueId, authUserId, staff\); ask\.held = !!\(fm && fm\.indexOf\('trivia'\) >= 0\);/.test(SRC));
  show('sheets and speed say they have no demo exemption on purpose (review S2)', (body('handlePaperSheets').match(/NO DEMO EXEMPTION, ON\n     PURPOSE/g) || []).length === 1 && (body('handlePaperSpeed').match(/NO DEMO EXEMPTION, ON\n     PURPOSE/g) || []).length === 1);

  print('\n9. Every other trivia key is the host\'s too (all-trivia-keys-hold-15dec, the open question of Jobs row 853)');
  var SET_MSG = wordsOf('HOST_PLAN_SET_MSG'), U1 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  /* a real change for every key of GAME_PREFS_KEYS.trivia but the two paper keys (section 8's) */
  var TKEYS = {
    set_id: U1, count: 25, time_s: 30, base_points: 500, speed_bonus: true, double_points: true, double_last: 5,
    double_mode: 'round', double_round: 2, countdown: true, buzzer: true, sounds: true, buzzer_where: 'device',
    set_mode: 'pick', set_ids: [U1], theme_nights: ['Eighties night'], prize_list: ['Meat tray'], rounds: 4,
    prize_weekly: true, prizes: ['Bar tab'], prize_same: true, prize_none: [2], prize_swaps: [{ week: '2026-12-21', prizes: ['Wine'] }],
    picture_round: true, end_suspense: false, round_board: false
  };
  var srcKeys = (function () { var a = SRC.indexOf('  trivia: {', SRC.indexOf('const GAME_PREFS_KEYS = {')), z = SRC.indexOf('\n  raffle: {', a);
    return (SRC.slice(a, z).match(/^    ([a-z_]+): /gm) || []).map(function (x) { return x.trim().replace(/:$/, ''); }).filter(function (k) { return k !== 'paper_photo' && k !== 'paper_mark' && k !== 'double_sweep'; }).sort(); })();   // double_sweep (the pink sweep, Jobs row 290) is a TV look, proved on its own in tools/test-double-points-sweep-21dec.js; its UNSET value is pinned below with the others
  show('the keys below are every trivia key the route keeps (read from GAME_PREFS_KEYS.trivia), each value a real one the route saves',
    JSON.stringify(srcKeys) === JSON.stringify(Object.keys(TKEYS).sort()) && Object.keys(cleanGamePrefs('trivia', TKEYS)).length === srcKeys.length, srcKeys.join(','));
  var tk = Object.keys(TKEYS);
  for (i = 0; i < tk.length; i++) {
    var one = {}; one[tk[i]] = TKEYS[tk[i]];
    setup(); var tb = triv(); r = await call(handleGamePrefs, gp(one), PUBLOGIN);
    show('the pub login cannot change ' + tk[i] + ' at a pub whose host link covers trivia: 403 host_plan_trivia with the trivia night words, nothing saved',
      r.status === 403 && r.body.code === 'host_plan_trivia' && r.body.error === SET_MSG && triv() === tb, JSON.stringify(r).slice(0, 160));
  }
  function SAVED() { var t = DB.vp_venue_settings[0].game_prefs.trivia; t.time_s = 20; t.prizes = ['A', 'B']; t.speed_bonus = true; t.prize_swaps = [{ week: '2026-12-21', prizes: ['Wine'] }]; }
  setup(false, SAVED); r = await call(handleGamePrefs, gp({ time_s: 20, prizes: ['A', 'B'], speed_bonus: true, prize_swaps: [{ week: '2026-12-21', prizes: ['Wine'] }] }), PUBLOGIN);
  show('keys sent back with the values already saved are not a change: saved (a console that sends its whole setup back is not refused)', r.status === 200 && prefs().time_s === 20, JSON.stringify(r).slice(0, 160));
  setup(false, SAVED); tb = triv(); r = await call(handleGamePrefs, gp({ time_s: 20, prizes: ['B', 'A'] }), PUBLOGIN);
  show('the same prizes in another order is a change: refused, nothing saved', r.status === 403 && r.body.code === 'host_plan_trivia' && triv() === tb, JSON.stringify(r).slice(0, 160));
  setup(false, SAVED); tb = triv(); r = await call(handleGamePrefs, gp({ time_s: 20, count: 30 }), PUBLOGIN);
  show('one unchanged key and one changed: the whole save refused, the unchanged one not saved over either', r.status === 403 && triv() === tb && prefs().count === undefined, JSON.stringify(r).slice(0, 160));
  setup(); r = await call(handleGamePrefs, gp({ countdown: false, buzzer: false, sounds: false, end_suspense: true, round_board: true }), PUBLOGIN);
  show('never saved, sent as what never saved means (the sounds off, the end of the night on): not a change, saved', r.status === 200 && prefs().end_suspense === true, JSON.stringify(r).slice(0, 160));
  setup(); tb = triv(); r = await call(handleGamePrefs, gp({ speed_bonus: false }), PUBLOGIN);
  show('never saved, and the Worker says nothing of what unset means (speed bonus off): a change, refused', r.status === 403 && r.body.code === 'host_plan_trivia' && triv() === tb, JSON.stringify(r).slice(0, 160));
  setup(); tb = triv(); r = await call(handleGamePrefs, gp({ paper_photo: false, time_s: 30 }), PUBLOGIN);
  show('a real change to a paper key and another key: the paper words come first (section 8), nothing saved', r.status === 403 && r.body.code === 'host_plan_paper' && triv() === tb, JSON.stringify(r).slice(0, 160));
  setup(false, T30); tb = triv(); r = await call(handleGamePrefs, gp({ paper_photo: true, time_s: 31 }), PUBLOGIN);
  show('a paper key unchanged and another key changed: the trivia night words, nothing saved', r.status === 403 && r.body.code === 'host_plan_trivia' && triv() === tb, JSON.stringify(r).slice(0, 160));
  setup(); r = await call(handleGamePrefs, gp({ prize: 'Meat tray', rounds: 3 }, 'musical'), PUBLOGIN);
  show('the pub login\'s musical bingo prefs: saved as before, nothing of the host plan read', r.status === 200 && hostReads().length === 0 && (DB.vp_venue_settings[0].game_prefs.musical || {}).rounds === 3, JSON.stringify(r).slice(0, 160));
  setup(); var gq9 = { url: 'https://game.example/host/game-prefs?venue_id=' + VENUE + '&game=trivia', method: 'GET', headers: req().headers }; WHO = PUBLOGIN;
  r = await handleGamePrefs(gq9, ENV, json);
  show('reading the trivia prefs (GET) is never held', r.status === 200 && r.body.prefs.paper_photo === true && hostReads().length === 0, JSON.stringify(r).slice(0, 160));
  var TCH = gp({ time_s: 30, prizes: ['Bar tab'] });
  for (w = 0; w < who.length; w++) {
    var ta = await gpAnswer(TCH, who[w][1]), tn = await gpAnswer(TCH, who[w][1], true);
    show('a trivia setup change: ' + who[w][0] + ' as before (same answer, same save)', ta === tn && JSON.parse(ta)[0] === 200, ta.slice(0, 120) + ' VS ' + tn.slice(0, 120));
  }
  setup(false, function () { DB.vp_host_team[0].venue_ids = [OTHER]; }); r = await call(handleGamePrefs, TCH, MATE);
  show('a team host the owner did NOT pick for this pub is held like the pub login', r.status === 403 && r.body.code === 'host_plan_trivia', JSON.stringify(r).slice(0, 160));
  var tnp = await gpAnswer(TCH, PUBLOGIN, true), toff = await gpAnswer(TCH, PUBLOGIN, false, function () { delete ENV.VPH_HOST_PLAN; });
  show('no host plan, or the switch off: the pub login saves its trivia setup as before', JSON.parse(tnp)[0] === 200 && toff === tnp && hostReads().length === 0, toff.slice(0, 120));
  var tlets = [];
  for (k = 0; k < lets.length; k++) { var tlp = await gpAnswer(TCH, PUBLOGIN, false, lets[k][1]), tln = await gpAnswer(TCH, PUBLOGIN, true, lets[k][1]); if (!(tlp === tln && JSON.parse(tlp)[0] === 200)) tlets.push(lets[k][0]); }
  show('every let-go of the lock, a musical-only link included: the pub saves its trivia setup as before', tlets.length === 0, tlets.join(', '));
  setup(false, function () { DB.vp_host_venues[0].games = ['trivia']; }); r = await call(handleGamePrefs, TCH, PUBLOGIN);
  show('a link for trivia only: held', r.status === 403 && r.body.code === 'host_plan_trivia', JSON.stringify(r).slice(0, 160));
  var tdowns = downs.concat(['vp_venue_settings']);
  for (d = 0; d < tdowns.length; d++) {
    setup(); DOWN = tdowns[d]; r = await call(handleGamePrefs, TCH, PUBLOGIN); var terrs = ERRS.slice(); DOWN = null;
    show('a trivia setup change: ' + tdowns[d] + ' read failing, the save goes ahead as before (fails open), logged with no id',
      r.status === 200 && prefs().time_s === 30 && terrs.length >= 1 && terrs.every(function (x) { return x.indexOf(VENUE) < 0 && x.indexOf(PUBLOGIN) < 0 && x.indexOf(HOSTID) < 0; }), [r.status, terrs.join(' | ')].join(' ').slice(0, 200));
  }
  setup(); var realGet9 = vphHoldGet; vphHoldGet = async function () { var e = new Error('late'); e.vphTimeout = true; throw e; };
  r = await call(handleGamePrefs, TCH, PUBLOGIN); vphHoldGet = realGet9;
  show('a trivia setup change: a lock read that is late (750 ms): the save goes ahead as before, logged as a timeout', r.status === 200 && prefs().time_s === 30 && ERRS.some(function (x) { return /timeout/.test(x); }), JSON.stringify(r).slice(0, 160));
  /* review S3: one lock answer and one prefs read per save, and the prefs read under the lock's 750 ms limit */
  function reads(t) { return LOG.filter(function (l) { return l.indexOf('GET ' + t + '?') === 0; }).length; }
  setup(false, T30); r = await call(handleGamePrefs, gp({ paper_photo: true, time_s: 31 }), PUBLOGIN);
  show('a save with a paper key and another key at a held pub: the lock\'s link read once and the saved prefs read once (never twice)',
    r.status === 403 && r.body.code === 'host_plan_trivia' && reads('vp_host_venues') === 1 && reads('vp_host_accounts') === 1 && reads('vp_venue_settings') === 1,
    [r.status, reads('vp_host_venues'), reads('vp_host_accounts'), reads('vp_venue_settings')].join(' '));
  setup(); var realGet9b = vphHoldGet;
  vphHoldGet = async function (env, table, q, rd) { if (table === 'vp_venue_settings') { var e = new Error('late'); e.vphTimeout = true; throw e; } return realGet9b(env, table, q, rd); };
  r = await call(handleGamePrefs, TCH, PUBLOGIN); vphHoldGet = realGet9b;
  show('the saved prefs read is late (the lock\'s 750 ms limit): the save goes ahead as before, logged once as a timeout, no id',
    r.status === 200 && prefs().time_s === 30 && ERRS.filter(function (x) { return /prefs read failed \(timeout\)/.test(x); }).length === 1 && ERRS.every(function (x) { return x.indexOf(VENUE) < 0; }), [r.status, ERRS.join(' | ')].join(' ').slice(0, 200));
  setup(); DOWN = 'vp_venue_settings'; r = await call(handleGamePrefs, gp({ paper_photo: false, time_s: 30 }), PUBLOGIN); var e9 = ERRS.slice(); DOWN = null;
  show('the saved prefs read failing with a paper key and another key: logged once (not once per hold), the save goes ahead',
    r.status === 200 && e9.filter(function (x) { return /prefs read failed/.test(x); }).length === 1, e9.join(' | ').slice(0, 200));
  var gpb9 = SRC.slice(SRC.indexOf('async function handleGamePrefs('), SRC.indexOf('\nfunction withHostPlanHeld('));
  show('/host/game-prefs asks the trivia hold (the lock, for trivia, the trivia night words) after the paper hold and before the save',
    /if \(game === 'trivia' && await gpTriviaHeld\(env, venueId, authUserId, staff, clean, gpAsk\)\) return json\(\{ error: HOST_PLAN_SET_MSG, code: 'host_plan_trivia' \}, 403\)/.test(gpb9) &&
    gpb9.indexOf('gpPaperHeld(') < gpb9.indexOf('gpTriviaHeld(') && gpb9.indexOf('gpTriviaHeld(') < gpb9.indexOf("sbRpc(env, 'vp_set_game_prefs'") &&
    /const GP_TRIVIA_UNSET = \{ countdown: false, buzzer: false, sounds: false, double_sweep: false, end_suspense: true, round_board: true \};/.test(SRC));

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
