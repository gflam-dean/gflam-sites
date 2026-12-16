/* THE PUB'S OWN GAMES STOP ONCE ITS HOST IS GONE (Dean's pick A, 15 Dec 2026; builds/agreed-but-off-15dec.md "pub games
   after the host leaves"; review-pub-games-15dec M2, S1, D1; builds/pub-games-13dec.md item 3, never built before).

   Drives the REAL shipped game Worker on the rig (tools/rig-game-worker.js) with VPH_HOST_PLAN '1' and a pub with no
   venueplay account of its own, through the REAL start routes: Open lobby (handleCreateSession), /host/game (a raffle),
   the bingo draw's start (handleBingoDrawStartForVenue) and the members draw's gate (membersRulesGate):
     1. the host left (link ended, no active one) or the whole host plan ended: every new start refused, code
        pub_host_gone, words that point the pub to its own venueplay plan; nothing written
     2. the host paused, or HQ switched its billing off: refused with the paused words; the host's own login and its team
        there are not the pub and are not held; a host still setting up (pending) changes nothing
     3. never held: a pub with its own venueplay account or group (nothing read), HQ View as (nothing read), a venue that
        never had a host, a new host running nights there (the newest link wins), the switch off (nothing read)
     4. while a host runs it, the tick rule is as before (pub_terms_first until ticked; ticked: plays)
     5. fails open on a failed read, and the log says why (no id)
     6. a running game is never cut: only the four start routes ask; a game already running stays running
     7. the words: plain, lowercase venueplay, no em or en dash, never "section 6"
     8. the bingo console treats pub_host_gone like the tick answer (back to the setup, never a halt) with the Worker's
        words and no Terms card; every other console shows the Worker's words through hostRefusal

   Run from the repo root:  jsc venueplay-backend/worker/pub-games-option-a-15dec.test.js */
load('tools/rig-game-worker.js');

var HOSTLOGIN = '55555555-5555-4555-8555-555555555555', HOSTID = '66666666-6666-4666-8666-666666666666', HOST2 = '66666666-6666-4666-8666-666666666667';
var PUBLOGIN = '77777777-7777-4777-8777-777777777777', ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', MATE = '88888888-8888-4888-8888-888888888888';
var S_LOBBY = '33333333-3333-4333-8333-333333333311', S_RUN = '33333333-3333-4333-8333-333333333312', G_RUN = '44444444-4444-4444-8444-444444444411';
var MDRAW = '99999999-9999-4999-8999-999999999901', SET = '44444444-4444-4444-8444-444444444499';
function wordsOf(name) { var m = new RegExp('const ' + name + " = ('(?:[^'\\\\]|\\\\.)*')( \\+ VP_SUPPORT_HOURS_LINE)?;").exec(SRC); if (!m) return '(no ' + name + ' in the Worker)'; return (0, eval)(m[1]) + (m[2] ? wordsOf('VP_SUPPORT_HOURS_LINE') : ''); }
var LEFT = wordsOf('PUB_HOST_LEFT_MSG'), PAUSED = wordsOf('PUB_HOST_PAUSED_MSG'), TERMS = wordsOf('PUB_TERMS_MSG');
var STAFF = {};
STAFF[HOSTLOGIN] = { id: 'host-1', role: 'host' };
STAFF[PUBLOGIN] = { id: 'pub-1', role: 'manager' };
STAFF[MATE] = { id: 'mate-1', role: 'host' };
var WHO = PUBLOGIN, ERRS = [];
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
var DOWN = null, rigFetch = fetch;
fetch = async function (url, opts) {
  if (DOWN && DOWN.test(String(url))) return resp(503, { message: 'down' });
  return rigFetch(url, opts);
};
/* The pub ticked while its host ran nights (compliance_accepted_at set), then the host left: the hole review M2 found. */
function reset(linkStatus) {
  DB = {
    vp_venues: [{ id: VENUE, name: 'Shell Tavern', status: 'active', au_state: 'QLD', founding_id: null, group_id: null, terms_required: false,
      compliance_accepted_at: '2026-12-13T01:00:00Z', compliance_accepted_by: 'Pat Pub', created_at: '2026-01-01T00:00:00Z' }],
    vp_sessions: [{ id: S_LOBBY, venue_id: VENUE, join_code: 'ACDEFG', status: 'lobby', created_by: 'pub-1', lobby_format: 'bingo90', plan_cap_at_start: 0, paper: null,
      console_holders: null, opened_at: new Date(NOWMS).toISOString(), created_at: new Date(NOWMS).toISOString() }],
    vp_games: [], vp_trivia_games: [], vp_players: [], vp_venue_settings: [], vp_asked_questions: [], vp_admin_audit: [], vp_host_events: [], vp_game_reports: [],
    vp_bingo_draws: [], vp_member_draws: [{ id: MDRAW, venue_id: VENUE }], vp_gaming_declarations: [],
    vp_host_venues: [{ id: 'l1', host_id: HOSTID, venue_id: VENUE, games: ['trivia'], status: linkStatus || 'ended', started_at: '2026-11-01T00:00:00Z',
      ended_at: (linkStatus || 'ended') === 'ended' ? '2026-12-14T00:00:00Z' : null }],
    vp_host_accounts: [{ id: HOSTID, auth_user_id: HOSTLOGIN, status: 'active', plan_on: true }],
    vp_host_team: [{ host_id: HOSTID, auth_user_id: MATE, venue_ids: [VENUE] }]
  };
  LOG = []; ERRS = []; DOWN = null; ENV.VPH_HOST_PLAN = '1'; WHO = PUBLOGIN;
}
function hostReads() { return LOG.filter(function (l) { return /^GET vp_host_/.test(l); }); }
function hostLinkAndAccountReads() { return LOG.filter(function (l) { return /^GET vp_host_(venues|accounts)\?/.test(l); }); }
/* This hold's own link read (the host's lock and the Hosted by card read the link their own way, status=eq.active). */
function pubReads() { return LOG.filter(function (l) { return /^GET vp_host_venues\?venue_id=eq\.[^&]+&select=host_id,status,games&order=/.test(l); }); }
async function call(fn, body, as) {
  if (as) WHO = as; BODY = body;
  try { return await fn({ url: 'https://game.example/x', headers: { get: function () { return ''; } } }, ENV, json); }
  catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; }
}
async function gate(as) { WHO = as || WHO; try { return await membersRulesGate(ENV, json, WHO, MDRAW); } catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; } }
/* The four new-start routes, each one call, as the pub's login (or who). Each answers { status, body }. */
async function starts(who) {
  var out = {};
  out.lobby = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' }, who);
  out.raffle = await call(handleHostGame, { session_id: S_LOBBY, format: 'raffle' }, who);
  out.draw = await call(handleBingoDrawStartForVenue, { venue_id: VENUE }, who);
  out.members = (await gate(who)) || { status: 200, body: {} };
  return out;
}
function allGone(o, words) { return ['lobby', 'raffle', 'draw', 'members'].every(function (k) { return o[k].status === 403 && o[k].body.code === 'pub_host_gone' && o[k].body.error === words; }); }
function noneGone(o) { return ['lobby', 'raffle', 'draw', 'members'].every(function (k) { return !(o[k].body && /^pub_/.test(String(o[k].body.code || ''))); }); }
function brief(o) { return JSON.stringify(Object.keys(o).map(function (k) { return k + ':' + o[k].status + ':' + (o[k].body && (o[k].body.code || o[k].body.error || '')); })).slice(0, 400); }

/* A small page for vp-session.js (hostRefusal), as pub-games-s3-s4-15dec.test.js has it. */
function El(tag) { this.tagName = (tag || 'div').toUpperCase(); this.id = ''; this.className = ''; this.children = []; this.parentNode = null; this.style = {}; this.attrs = {}; this.textContent = ''; this.handlers = {}; }
El.prototype.appendChild = function (k) { this.children.push(k); k.parentNode = this; return k; };
El.prototype.insertBefore = function (k) { this.children.unshift(k); k.parentNode = this; return k; };
El.prototype.removeChild = function (k) { var i = this.children.indexOf(k); if (i >= 0) this.children.splice(i, 1); return k; };
El.prototype.setAttribute = function (k, v) { this.attrs[k] = String(v); };
El.prototype.getAttribute = function (k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; };
El.prototype.removeAttribute = function (k) { delete this.attrs[k]; };
El.prototype.addEventListener = function () {};
Object.defineProperty(El.prototype, 'firstChild', { get: function () { return this.children[0] || null; } });
function walk(el, fn) { if (fn(el)) return el; for (var i = 0; i < el.children.length; i++) { var r = walk(el.children[i], fn); if (r) return r; } return null; }
function page() {
  var body = new El('body'), wrap = new El('div'); wrap.className = 'wrap'; body.appendChild(wrap);
  var document = { body: body, createElement: function (t) { return new El(t); }, getElementById: function (id) { return walk(body, function (e) { return e.id === id; }); },
    querySelector: function (sel) { var c = sel.replace(/^\./, ''); return walk(body, function (e) { return (' ' + e.className + ' ').indexOf(' ' + c + ' ') >= 0; }); },
    querySelectorAll: function () { return []; }, addEventListener: function () {} };
  var client = { auth: { getSession: function () { return Promise.resolve({ data: { session: null } }); } } };
  var window = { location: { pathname: '/app/raffle/host.html', search: '' }, supabase: { createClient: function () { return client; } },
    localStorage: { getItem: function () { return null; }, setItem: function () {}, removeItem: function () {} },
    sessionStorage: { getItem: function () { return null; }, setItem: function () {}, removeItem: function () {} }, setTimeout: function () { return 0; }, clearTimeout: function () {} };
  (new Function('window', 'document', 'localStorage', 'sessionStorage', 'location', 'fetch', readFile('venueplay/app/vp-session.js')))
    (window, document, window.localStorage, window.sessionStorage, window.location, function () { return Promise.reject(new Error('no network')); });
  return { VP: window.VP, document: document };
}
function lift(src, name) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ': a test that cannot find its subject cannot fail');
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k);
}

(async function () {
  var r, o, n;
  print('\n1. The host left: the pub\'s own games stop until it takes its own venueplay plan');
  reset(); n = DB.vp_sessions.length;
  o = await starts();
  show('the pub (ticked while the host ran it): Open lobby, a raffle, the bingo draw and the members draw are each refused 403 pub_host_gone with the left words', allGone(o, LEFT), brief(o));
  show('...nothing written: no session, no game, no draw', DB.vp_sessions.length === n && DB.vp_games.length === 0 && DB.vp_bingo_draws.length === 0, JSON.stringify([DB.vp_sessions.length, DB.vp_games.length, DB.vp_bingo_draws.length]));
  reset(); DB.vp_venues[0].compliance_accepted_at = null; o = await starts();
  show('a pub that never ticked: the same left words (not the tick words: the tick cannot open with no host)', allGone(o, LEFT), brief(o));
  reset('active'); DB.vp_host_accounts[0].status = 'ended'; o = await starts();
  show('the whole host plan ended with its link still active: refused with the left words', allGone(o, LEFT), brief(o));
  reset('active'); DB.vp_host_accounts[0].status = 'ended'; o = await starts(HOSTLOGIN);
  show('the whole host plan ended: the host\'s own login there is refused too (checked before its own-login pass, review N1)', allGone(o, LEFT), brief(o));
  reset(); o = await starts(HOSTLOGIN);
  show('the old host\'s login, if it were still there: refused too (the host is gone from this pub)', allGone(o, LEFT), brief(o));

  print('\n2. The host paused, or HQ switched its billing off');
  reset('active'); DB.vp_host_accounts[0].status = 'paused'; o = await starts();
  show('a paused host: the pub\'s starts refused 403 pub_host_gone with the paused words', allGone(o, PAUSED), brief(o));
  reset('active'); DB.vp_host_accounts[0].plan_on = false; o = await starts();
  show('a host whose billing HQ switched off (plan_on false): refused the same', allGone(o, PAUSED), brief(o));
  reset('active'); DB.vp_host_accounts[0].status = 'paused'; o = await starts(HOSTLOGIN);
  show('...the host\'s own login there is not the pub: not held by this', noneGone(o), brief(o));
  reset('active'); DB.vp_host_accounts[0].status = 'paused'; o = await starts(MATE);
  show('...nor the host\'s team at that pub', noneGone(o), brief(o));
  reset('active'); DB.vp_host_accounts[0].status = 'paused'; DB.vp_host_team[0].venue_ids = ['22222222-2222-4222-8222-000000000000']; o = await starts(MATE);
  show('...a team host picked for another venue only: held like the pub', allGone(o, PAUSED), brief(o));
  reset('active'); DB.vp_host_accounts[0].status = 'pending'; DB.vp_host_accounts[0].plan_on = false; o = await starts();
  show('a host still setting up (pending, billing not on): nothing changes, as before', noneGone(o), brief(o));

  print('\n3. Never held');
  reset(); DB.vp_venues[0].founding_id = 'f-own'; o = await starts();
  show('a pub with its OWN venueplay account (the carry-on done): every start goes ahead, and this hold reads nothing', noneGone(o) && pubReads().length === 0, brief(o) + ' ' + pubReads().join(' | '));
  reset(); DB.vp_venues[0].group_id = 'g-1'; o = await starts();
  show('a grouped venue: the same, this hold reads nothing', noneGone(o) && pubReads().length === 0, pubReads().join(' | '));
  reset(); o = await starts(ADMIN);
  show('HQ View as: never held', noneGone(o), brief(o));
  reset(); r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' }, ADMIN);
  show('...and at Open lobby (staff in hand) nothing of the host plan is read for it', r.status === 200 && hostReads().length === 0, hostReads().join(' | '));
  reset(); DB.vp_host_venues = []; o = await starts();
  show('a venue with no account that never had a host: not held; one read of its links, by venue, limited', noneGone(o) &&
    pubReads().length === 4 && pubReads().every(function (l) { return /&order=status\.asc,started_at\.desc&limit=1$/.test(l); }) && !LOG.some(function (l) { return /^GET vp_host_(accounts|team)\?/.test(l); }), hostReads().join(' | '));
  reset(); DB.vp_host_venues.push({ id: 'l2', host_id: HOST2, venue_id: VENUE, games: ['trivia'], status: 'active', started_at: '2026-12-14T02:00:00Z', ended_at: null });
  DB.vp_host_accounts.push({ id: HOST2, auth_user_id: '55555555-5555-4555-8555-000000000002', status: 'active', plan_on: true });
  o = await starts();
  show('a new host runs nights there now (an old ended link and a new active one): the newest wins, the ticked pub plays', noneGone(o), brief(o));
  reset(); delete ENV.VPH_HOST_PLAN; o = await starts();
  show('switch off: nothing held, nothing of the host plan read', noneGone(o) && hostReads().length === 0, hostReads().join(' | '));

  print('\n4. While a host runs it, the tick rule is as before');
  reset('active'); r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('ticked, host active: Open lobby goes ahead; one read of the link and one of the host in all: the host\'s lock in the same start uses them, never reads them again',
    r.status === 200 && hostLinkAndAccountReads().length === 2 && pubReads().length === 1 && /^GET vp_host_accounts\?id=eq\.[^&]+&select=auth_user_id,status,plan_on&limit=1$/.test(hostLinkAndAccountReads()[1]), JSON.stringify(r).slice(0, 200) + ' ' + hostReads().join(' | '));
  reset('active'); DB.vp_question_sets = [{ id: SET, title: 'Set', owner_venue_id: null, visibility: 'library', question_count: 6 }];
  r = await call(handleHostGame, { session_id: S_LOBBY, format: 'trivia', question_set_id: SET, question_count: 6 });
  show('...and the host\'s lock still holds the host\'s trivia from the pub\'s login, on those same two reads (403 host_plan_game; its own team check is its only other read)',
    r.status === 403 && r.body.code === 'host_plan_game' && hostLinkAndAccountReads().length === 2 && pubReads().length === 1, JSON.stringify(r.body).slice(0, 160) + ' ' + hostReads().join(' | '));
  reset(); r = await call(handleHostGame, { session_id: S_LOBBY, format: 'trivia', question_set_id: SET, question_count: 6 });
  show('the host left: the pub\'s own trivia is refused too, by this hold (pub_host_gone), not by the host\'s lock', r.status === 403 && r.body.code === 'pub_host_gone' && r.body.error === LEFT, JSON.stringify(r.body).slice(0, 160));
  reset('active'); DB.vp_venues[0].compliance_accepted_at = null; o = await starts();
  show('not ticked, host active: pub_terms_first with the tick words, as before', ['lobby', 'raffle', 'draw', 'members'].every(function (k) { return o[k].status === 403 && o[k].body.code === 'pub_terms_first' && o[k].body.error === TERMS; }), brief(o));
  reset('active'); DB.vp_venues[0].compliance_accepted_at = null; o = await starts(HOSTLOGIN);
  show('...the host\'s own login never held', noneGone(o), brief(o));

  print('\n5. Fails open, and says why');
  reset(); DOWN = /\/rest\/v1\/vp_host_venues\?/; r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('the link read fails: Open lobby goes ahead as before', r.status === 200 && !(r.body && r.body.code), JSON.stringify(r).slice(0, 200));
  var PE = ERRS.filter(function (x) { return /pub games/.test(x); });
  show('...one log line from this hold with the reason (non-ok) and no id', PE.length === 1 && /^pub games read failed \(non-ok\); the game starts as before$/.test(PE[0]) && ERRS.every(function (x) { return x.indexOf(VENUE) < 0 && x.indexOf(PUBLOGIN) < 0; }), ERRS.join(' | '));
  reset('active'); DB.vp_host_accounts[0].status = 'paused'; DOWN = /\/rest\/v1\/vp_host_accounts\?/; r = await call(handleBingoDrawStartForVenue, { venue_id: VENUE });
  show('the host read fails at a paused host\'s pub: the bingo draw opens as before, logged', r.status === 200 && !!r.body.draw_id && ERRS.filter(function (x) { return /pub games read failed/.test(x); }).length === 1, JSON.stringify(r).slice(0, 200));
  reset('active'); DB.vp_host_accounts[0].status = 'paused'; DOWN = /\/rest\/v1\/vp_host_team\?/; r = await gate(MATE);
  show('the team read fails: the team host\'s members draw is not refused by this (fails open)', !(r && r.body && r.body.code === 'pub_host_gone') && ERRS.filter(function (x) { return /pub games read failed/.test(x); }).length === 1, JSON.stringify(r).slice(0, 200));
  reset(); DB.vp_host_venues[0].status = 'active'; DB.vp_host_venues[0].ended_at = null; DB.vp_host_accounts = [];
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('an active link whose host row cannot be found: not known, so not held', r.status === 200, JSON.stringify(r).slice(0, 200));

  print('\n6. A running game is never cut');
  reset('active');
  DB.vp_sessions.push({ id: S_RUN, venue_id: VENUE, join_code: 'ACDEFH', status: 'running', created_by: 'pub-1', lobby_format: 'bingo90', plan_cap_at_start: 0, paper: null, console_holders: null, opened_at: new Date(NOWMS).toISOString(), created_at: new Date(NOWMS).toISOString() });
  DB.vp_games.push({ id: G_RUN, session_id: S_RUN, seq: 1, format: 'bingo90', status: 'running', config: {} });
  DB.vp_sessions = DB.vp_sessions.filter(function (s) { return s.id !== S_LOBBY; });
  DB.vp_host_venues[0].status = 'ended'; DB.vp_host_venues[0].ended_at = '2026-12-15T09:00:00Z';   // the host leaves mid-game
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('the host leaves mid-game: a console re-asking Open lobby is refused, and the running game and its night are untouched',
    r.status === 403 && r.body.code === 'pub_host_gone' && DB.vp_games[0].status === 'running' && DB.vp_sessions[0].status === 'running', JSON.stringify([r.status, DB.vp_games[0].status, DB.vp_sessions[0].status]));
  var sites = [], re = /\nasync function ([A-Za-z0-9_]+)\(|venuePubGameHold\(env/g, fn = '', mm;
  while ((mm = re.exec(SRC))) { if (mm[1]) fn = mm[1]; else if (fn !== 'venuePubGameHold') sites.push(fn); }
  show('only the four start routes ask it (Open lobby, /host/game, the bingo draw start, the members draw): never a ball, question, claim, end or close',
    JSON.stringify(sites.slice().sort()) === JSON.stringify(['handleBingoDrawStartForVenue', 'handleCreateSession', 'handleHostGame', 'membersRulesGate']), JSON.stringify(sites));
  show('...and a started raffle is still drawn on its end date (the raffle draw never asks it)', !/venuePubGameHold/.test(lift(SRC, 'handlePraffleDraw') + lift(SRC, 'handlePraffleDrawWeek') || ''));

  print('\n7. The words');
  var W = LEFT + ' ' + PAUSED;
  show('both point the pub to its own venueplay account (as the carry-on email and Account line say) and to us once, with the support hours, and name its trivia too (review S4, S6, N2)', [LEFT, PAUSED].every(function (x) { return /carry on with your own venueplay account and we will set it up with you\. Need a hand\? Call us on /.test(x) && /bingo, raffles, members draws and the pub's own trivia/.test(x) && /07 5228 3667, Monday to Friday, 9am to 5pm \(Brisbane time\)\.$/.test(x); }), W);
  show('the left words say the host no longer runs nights here and everything is kept; the paused words say the games start again with the host\'s plan',
    /no longer runs nights here/.test(LEFT) && /Everything here is kept\./.test(LEFT) && /They start again when the host's plan does\./.test(PAUSED), W);
  show('plain words: lowercase venueplay, no em or en dash, never "section 6"', !/[–—]/.test(W) && !/VenuePlay|Venueplay/.test(W) && !/section 6/i.test(W), W);

  print('\n8. The consoles');
  var INDEX = readFile('venueplay/app/index.html');
  var a = INDEX.indexOf('  var pubTermsWait=null'), e = INDEX.indexOf('  function openServerSession(){');
  var block = (a >= 0 && e > a) ? INDEX.slice(a, e) : '';
  var T = [], SENT = [], REP = [], REFUSED = [], OPENED = 0, NIGHTX = { games: 2 }, GX = {};
  var KP = page();
  var K = (new Function('window', 'VP', '__ctx', 'G', 'NIGHT', 'showToast', 'postReport', 'send', 'sendState', 'saveGame', 'renderConsole', 'syncNextBtn', 'setCoach', 'serverRefused', 'freshPool', 'openServerSession',
    block + '\nreturn { answer: pubTermsAnswer, held: pubTermsHeld, undo: pubTermsUndo, wait: function () { return pubTermsWait; } };'))(
    { VP: KP.VP }, KP.VP, { role: 'manager', currentVenueId: 'V1', staff: [{ venue_id: 'V1', role: 'manager' }], venue: { id: 'V1', name: 'Shell Tavern', status: 'active', compliance_accepted_at: '2026-12-13T01:00:00Z' } },
    GX, NIGHTX, function (m) { T.push(m); }, function (open, src) { REP.push([open, src]); }, function (m) { SENT.push(m); },
    function () {}, function () {}, function () {}, function () {}, function () {}, function (rr) { REFUSED.push(rr); GX.halt = { msg: rr.json.error }; }, function () { return [1, 2, 3]; }, function () { OPENED++; });
  var GONE = { error: LEFT, code: 'pub_host_gone' };
  Object.assign(GX, { status: 'running', idx: -1, won: false, startedAt: '2026-12-15T09:00:00Z', reportId: 'rep-1', peak: 4, halt: null, drawId: null });
  show('the bingo console takes a 403 pub_host_gone for the pub hold', K.answer({ status: 403, json: GONE }) === true && K.answer({ status: 403, json: { code: 'other' } }) === false);
  K.undo(GONE);
  show('the draw start refused that way: back to the setup, never a halt, TV back to the ads', GX.status === 'setup' && GX.halt === null && REFUSED.length === 0 && SENT.some(function (m) { return m.t === 'idle'; }), JSON.stringify(GX));
  show('...with the Worker\'s own words, and no Terms card put up', T.length >= 1 && T[T.length - 1] === LEFT && !KP.document.getElementById('vpTermsCard'), T.join(' | '));
  OPENED = 0; T = [];
  show('Start game while it stands: the words again, and Open lobby asked again (a carry-on done elsewhere counts from the next tap)', K.held() === true && OPENED === 1 && T[0] === LEFT, [OPENED, T.join(' | ')]);
  function runningAt(idx, caller) { for (var k in GX) delete GX[k]; Object.assign(GX, { status: 'running', idx: idx, won: false, caller: !!caller, startedAt: '2026-12-15T09:00:00Z', reportId: 'rep-2', peak: 4, halt: null, drawId: null }); }
  runningAt(7, false); REFUSED = []; SENT = []; T = [];
  K.undo(GONE);
  show('the host goes DURING a game (a deal\'s retry hears pub_host_gone with 8 balls out): the game is never cut: no halt, still running, no more asking, the words shown (review M1)',
    GX.status === 'running' && GX.halt === null && REFUSED.length === 0 && GX.drawRefused === true && GX.idx === 7 && !SENT.some(function (m) { return m.t === 'idle'; }) && T[T.length - 1] === LEFT, JSON.stringify(GX));
  runningAt(0, true); REFUSED = []; SENT = [];
  K.undo(GONE);
  show('a real-balls night refused at its first number (the draw opens with ball 1): that is the new start, so back to the setup, never a halt (review S2)',
    GX.status === 'setup' && GX.halt === null && REFUSED.length === 0 && SENT.some(function (m) { return m.t === 'idle'; }), JSON.stringify(GX));
  runningAt(4, false); REFUSED = [];
  K.undo({ error: TERMS, code: 'pub_terms_first' });
  show('...the tick\'s answer with a ball out still stops as before (unchanged)', REFUSED.length === 1 && GX.halt !== null, JSON.stringify(GX));
  var oss = lift(INDEX, 'openServerSession');
  show('Open lobby keeps a pub_host_gone answer too (both the fresh and the reused session)', (oss.match(/if\(r && \(r\.code==="pub_terms_first" \|\| r\.code==="pub_host_gone"\)\)\{ pubTermsSeen\(r\); return; \}/g) || []).length === 2 && /function pubHeldCode\(c\)\{ return c==="pub_terms_first" \|\| c==="pub_host_gone"; \}/.test(INDEX));
  var R = page();
  show('every other console (hostRefusal in readApi): the Worker\'s words as they are, no Terms card', R.VP.hostRefusal(403, LEFT, GONE) === LEFT && R.VP.hostRefusal(403, PAUSED, { error: PAUSED, code: 'pub_host_gone' }) === PAUSED && !R.document.getElementById('vpTermsCard'));

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
