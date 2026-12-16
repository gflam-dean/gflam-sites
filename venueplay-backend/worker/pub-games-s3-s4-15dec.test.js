/* THE PUB'S OWN GAMES AT A HOST-PLAN PUB, ROUND 2 (review-pub-games-15dec S3, S4, N1; review-pub-login-holds-15dec round 2
   S1, N1, N2; 15 Dec 2026).

   Drives the REAL shipped game Worker on the rig (tools/rig-game-worker.js) with VPH_HOST_PLAN '1', a pub with no account of
   its own and a host (active, plan_on, with a login) whose link covers trivia and musical bingo, and the REAL vp-session.js
   and index.html console code in a small fake page:
     1. the bingo console's start report never puts bingo on air in the host's running night (round 2 S1), and the report
        asks the lock before it reads the live night (round 2 N1)
     2. Open lobby by the pub in the host's own lobby before the first round does not rewrite the lobby (round 2 N2)
     3. a busy night that is only the pub's own bingo writes no host_busy_night_not_billed alert; every host night that is
        not billed still does (S4)
     4. a hold missing from the Worker says so in the log (N1 of review-pub-games-15dec)
     5. the consoles: a pub_terms_first answer puts the Terms card at the top with the tick and says where; the bingo
        console goes back to its setup instead of halting (S3)
     6. review-r8-whole-15dec S3: the start report never puts bingo on the host's waiting lobby
     7. review-r8-whole-15dec S4: the host's lobby reusing a night the pub opened makes the host its owner (created_by)
     8. review-r8-whole-15dec S2: the bingo console shows the Worker's words for host_plan_running and holds Start

   Run from the repo root:  jsc venueplay-backend/worker/pub-games-s3-s4-15dec.test.js */
load('tools/rig-game-worker.js');

var HOSTLOGIN = '55555555-5555-4555-8555-555555555555', HOSTID = '66666666-6666-4666-8666-666666666666';
var MATE7 = '88888888-8888-4888-8888-888888888888';
var PUBLOGIN = '77777777-7777-4777-8777-777777777777', ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
var S_HOST = '33333333-3333-4333-8333-333333333301', S_LOBBY = '33333333-3333-4333-8333-333333333302', S_PUB = '33333333-3333-4333-8333-333333333303';
var G_TRIV = '44444444-4444-4444-8444-444444444401', G_MUS = '44444444-4444-4444-8444-444444444402';
function wordsOf(name) { var m = new RegExp('const ' + name + " = ('(?:[^'\\\\]|\\\\.)*');").exec(SRC); if (!m) return '(no ' + name + ' in the Worker)'; return (0, eval)(m[1]); }
var HOST_PLAN_LOBBY_MSG = wordsOf('HOST_PLAN_LOBBY_MSG'), HOST_PLAN_RAFFLE_MSG = wordsOf('HOST_PLAN_RAFFLE_MSG');
var STAFF = {};
STAFF[HOSTLOGIN] = { id: 'host-1', role: 'host' };
STAFF[PUBLOGIN] = { id: 'pub-1', role: 'manager' };
var WHO = PUBLOGIN, ERRS = [], LOGS = [];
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
console = { log: function () { LOGS.push(Array.prototype.join.call(arguments, ' ')); }, warn: function () {}, error: function () { ERRS.push(Array.prototype.join.call(arguments, ' ')); } };
var DOWN = null, rigFetch = fetch;
fetch = async function (url, opts) {
  if (DOWN && DOWN.test(String(url))) return resp(503, { message: 'down' });
  return rigFetch(url, opts);
};
function reset() {
  DB = {
    vp_venues: [{ id: VENUE, name: 'Shell Tavern', status: 'active', founding_id: null, group_id: null, created_at: '2026-01-01T00:00:00Z' }],
    vp_sessions: [
      { id: S_HOST, venue_id: VENUE, join_code: 'ACDEFG', status: 'running', created_by: 'host-1', lobby_format: 'trivia', plan_cap_at_start: 0, paper: null, console_holders: null, opened_at: new Date(NOWMS).toISOString(), created_at: new Date(NOWMS).toISOString() }],
    vp_games: [
      { id: G_TRIV, session_id: S_HOST, seq: 1, format: 'trivia', status: 'running', config: {} },
      { id: G_MUS, session_id: S_HOST, seq: 2, format: 'musical_bingo', status: 'running', config: {} }],
    vp_trivia_games: [], vp_players: [], vp_venue_settings: [], vp_asked_questions: [], vp_admin_audit: [], vp_host_events: [], vp_game_reports: [],
    vp_host_venues: [{ id: 'l1', host_id: HOSTID, venue_id: VENUE, games: ['trivia', 'musical'], status: 'active' }],
    vp_host_accounts: [{ id: HOSTID, auth_user_id: HOSTLOGIN, status: 'active', plan_on: true }],
    vp_host_team: []
  };
  LOG = []; ERRS = []; LOGS = []; DOWN = null; ENV.VPH_HOST_PLAN = '1'; WHO = PUBLOGIN;
}
async function call(fn, body, as) {
  if (as) WHO = as; BODY = body;
  try { return await fn({ url: 'https://game.example/x', headers: { get: function () { return ''; } } }, ENV, json); }
  catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; }
}
function game(id) { return DB.vp_games.filter(function (g) { return g.id === id; })[0]; }
function sess(id) { return DB.vp_sessions.filter(function (s) { return s.id === id; })[0]; }
function bingoOnAir(sid) { return DB.vp_games.some(function (g) { return g.session_id === sid && g.format === 'bingo90' && g.status === 'running'; }); }
function hostLobby() {   // the host's own trivia lobby, opened by the host, no round yet
  DB.vp_sessions = [{ id: S_LOBBY, venue_id: VENUE, join_code: 'ACDEFH', status: 'lobby', created_by: 'host-1', lobby_format: 'trivia', plan_cap_at_start: 0, paper: null, console_holders: null, opened_at: new Date(NOWMS).toISOString(), created_at: new Date(NOWMS).toISOString() }];
  DB.vp_games = [];
}
var REPORT = { code: 'ACDEFG', format: 'bingo', players: 5 };

/* ------------------------------------------ a small DOM, for the consoles ------------------------------------------ */
function El(tag) {
  this.tagName = (tag || 'div').toUpperCase(); this.id = ''; this.className = ''; this.children = [];
  this.parentNode = null; this.style = {}; this.attrs = {}; this.textContent = ''; this.handlers = {};
  this.value = ''; this.checked = false; this.disabled = false;
}
Object.defineProperty(El.prototype, 'firstChild', { get: function () { return this.children[0] || null; } });
El.prototype.appendChild = function (k) { if (k.parentNode) k.parentNode.removeChild(k); this.children.push(k); k.parentNode = this; return k; };
El.prototype.insertBefore = function (k, ref) {
  if (k.parentNode) k.parentNode.removeChild(k);
  var i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(k); else this.children.splice(i, 0, k);
  k.parentNode = this; return k;
};
El.prototype.removeChild = function (k) { var i = this.children.indexOf(k); if (i >= 0) this.children.splice(i, 1); k.parentNode = null; return k; };
El.prototype.setAttribute = function (k, v) { this.attrs[k] = String(v); if (k === 'style') this.style.cssText = String(v); };
El.prototype.getAttribute = function (k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; };
El.prototype.removeAttribute = function (k) { delete this.attrs[k]; };
El.prototype.addEventListener = function (ev, fn) { (this.handlers[ev] = this.handlers[ev] || []).push(fn); };
El.prototype.click = function () { if (this.disabled) return; (this.handlers.click || []).forEach(function (f) { f({ preventDefault: function () {} }); }); };
function walk(el, fn) { if (fn(el)) return el; for (var i = 0; i < el.children.length; i++) { var r = walk(el.children[i], fn); if (r) return r; } return null; }
function allText(el) { var t = el.textContent || ''; el.children.forEach(function (c) { t += ' ' + allText(c); }); return t.replace(/\s+/g, ' ').trim(); }
var SESSION_JS = readFile('venueplay/app/vp-session.js');
var PCALLS = [];
function page() {
  var body = new El('body');
  var wrap = new El('div'); wrap.className = 'wrap'; body.appendChild(wrap);
  var view = new El('div'); view.id = 'console'; wrap.appendChild(view);
  var document = {
    body: body,
    createElement: function (t) { return new El(t); },
    getElementById: function (id) { return walk(body, function (e) { return e.id === id; }); },
    querySelector: function (sel) { var c = sel.replace(/^\./, ''); return walk(body, function (e) { return (' ' + e.className + ' ').indexOf(' ' + c + ' ') >= 0; }); },
    querySelectorAll: function () { return []; }, addEventListener: function () {}
  };
  var client = { auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: 'TOKEN-1', user: { id: 'u1' } } } }); } },
                 from: function () { var b = { select: function () { return b; }, eq: function () { return b; }, maybeSingle: function () { return Promise.resolve({ data: null }); }, then: function (r) { return Promise.resolve({ data: [] }).then(r); } }; return b; } };
  var store = {};
  var window = { location: { pathname: '/app/raffle/host.html', search: '' }, supabase: { createClient: function () { return client; } },
    localStorage: { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { store[k] = v; }, removeItem: function (k) { delete store[k]; } },
    sessionStorage: { getItem: function () { return null; }, setItem: function () {}, removeItem: function () {} },
    setTimeout: function () { return 0; }, clearTimeout: function () {} };
  var pfetch = function (url, opts) {
    PCALLS.push({ url: String(url), body: opts && opts.body ? JSON.parse(opts.body) : null });
    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ ok: true, compliance_accepted_at: '2026-12-15T02:00:00.000Z', compliance_accepted_by: 'Pat Pub' }); } });
  };
  (new Function('window', 'document', 'localStorage', 'sessionStorage', 'location', 'fetch', SESSION_JS))
    (window, document, window.localStorage, window.sessionStorage, window.location, pfetch);
  return { VP: window.VP, document: document, body: body, wrap: wrap, view: view };
}
function pubCtx(role) { return { role: role, currentVenueId: 'V1', staff: [{ venue_id: 'V1', role: role, display_name: 'Pat Pub' }],
  venue: { id: 'V1', name: 'Shell Tavern', status: 'active', compliance_accepted_at: null, compliance_accepted_by: null } }; }
function lift(src, name) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ': a test that cannot find its subject cannot fail');
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k);
}

(async function () {
  print('\n1. The bingo console\'s start report never puts bingo on air in the host\'s running night (round 2 S1, N1)');
  reset(); var nrep = DB.vp_game_reports.length;
  var r = await call(handleReport, REPORT);
  show('the pub\'s report: written, the host\'s games still running, and NO running bingo90 row in the host\'s night',
    r.status === 200 && DB.vp_game_reports.length === nrep + 1 && game(G_TRIV).status === 'running' && game(G_MUS).status === 'running' && !bingoOnAir(S_HOST),
    JSON.stringify(DB.vp_games.map(function (g) { return g.format + ':' + g.status; })));
  reset(); r = await call(handleReport, REPORT, HOSTLOGIN);
  show('the host\'s own report: the other games end and bingo goes on air, as before', r.status === 200 && game(G_TRIV).status === 'finished' && bingoOnAir(S_HOST),
    JSON.stringify(DB.vp_games.map(function (g) { return g.format + ':' + g.status; })));
  reset(); game(G_TRIV).status = 'finished'; game(G_MUS).status = 'finished';
  r = await call(handleReport, REPORT);
  show('the pub\'s report with no host game running: bingo goes on air, as before', r.status === 200 && bingoOnAir(S_HOST));
  reset(); DB.vp_host_venues = []; LOG = [];
  r = await call(handleReport, REPORT);
  var holdReads = LOG.filter(function (l) { return /^GET vp_sessions\?.*select=id,is_demo,lobby_format,created_by&/.test(l); });
  show('a venue with no host link: the lock is asked first and the hold reads no session (round 2 N1); bingo on air as before',
    r.status === 200 && holdReads.length === 0 && bingoOnAir(S_HOST), JSON.stringify(LOG));
  reset(); delete ENV.VPH_HOST_PLAN; LOG = [];
  r = await call(handleReport, REPORT);
  show('switch off: nothing of the host plan read, bingo on air as before', r.status === 200 && !LOG.some(function (l) { return /vp_host_/.test(l); }) && bingoOnAir(S_HOST));
  reset(); DOWN = /\/rest\/v1\/vp_sessions\?venue_id=.*select=id,is_demo,lobby_format,created_by&/;
  r = await call(handleReport, REPORT);
  show('the held caller\'s night read fails: it fails open (the report goes on as before 15 Dec)', r.status === 200 && game(G_TRIV).status === 'finished', JSON.stringify(r));

  print('\n2. Open lobby by the pub in the host\'s lobby before the first round (round 2 N2)');
  reset(); hostLobby();
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('the pub login: 409 host_plan_running with the lobby words, the host\'s lobby still trivia',
    r.status === 409 && r.body.code === 'host_plan_running' && r.body.error === HOST_PLAN_LOBBY_MSG && sess(S_LOBBY).lobby_format === 'trivia', JSON.stringify(r).slice(0, 220));
  show('...the words: lowercase venueplay, no dash, not the running-game words', !/[–—]/.test(HOST_PLAN_LOBBY_MSG) && !/VenuePlay/.test(HOST_PLAN_LOBBY_MSG) && HOST_PLAN_LOBBY_MSG !== HOST_PLAN_RAFFLE_MSG && /trivia host/.test(HOST_PLAN_LOBBY_MSG), HOST_PLAN_LOBBY_MSG);
  reset(); hostLobby(); r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' }, HOSTLOGIN);
  show('the host is never held there', r.status === 200 && r.body.reused === true, JSON.stringify(r).slice(0, 200));
  reset(); hostLobby(); r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' }, ADMIN);
  show('HQ View as is never held there', r.status === 200 && r.body.reused === true, JSON.stringify(r).slice(0, 200));
  reset(); hostLobby(); sess(S_LOBBY).created_by = 'pub-1'; r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('the pub\'s OWN lobby, even one it labelled trivia (its Punters Reckon night): reused as before, now bingo', r.status === 200 && r.body.reused === true && sess(S_LOBBY).lobby_format === 'bingo90', JSON.stringify(r).slice(0, 200));
  reset(); hostLobby(); DB.vp_games.push({ id: G_TRIV, session_id: S_LOBBY, seq: 1, format: 'trivia', status: 'finished', config: {} });
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('the host\'s lobby once its games are over: the pub opens its bingo there as before', r.status === 200 && r.body.reused === true, JSON.stringify(r).slice(0, 200));
  reset(); hostLobby(); delete ENV.VPH_HOST_PLAN; LOG = []; r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('switch off: reused as before, nothing of the host plan read', r.status === 200 && r.body.reused === true && !LOG.some(function (l) { return /vp_host_/.test(l); }), JSON.stringify(r).slice(0, 200));
  reset(); hostLobby(); sess(S_LOBBY).lobby_format = 'bingo90'; LOG = []; r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('a lobby that is not trivia or musical: no lobby read and no second lock read (only the running check before it)', r.status === 200 &&
    LOG.filter(function (l) { return /^GET vp_host_venues/.test(l); }).length === 1 && !LOG.some(function (l) { return /^GET vp_games\?session_id=[^&]*&format=in\./.test(l); }), JSON.stringify(LOG));
  reset(); r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('the host\'s RUNNING game still gets the running words (pub-login-holds, unchanged)', r.status === 409 && r.body.error === HOST_PLAN_RAFFLE_MSG, JSON.stringify(r).slice(0, 200));

  print('\n3. A busy night of only the pub\'s own bingo is not the host\'s, so no HQ alert (S4)');
  var SX = '33333333-3333-4333-8333-3333333333a1';
  async function busy(state, formats, extra) {
    reset(); DB.vp_games = (formats || []).map(function (f, k) { return { id: SX.slice(0, -2) + 'g' + k, session_id: SX, seq: k + 1, format: f, status: 'finished' }; });
    var h = Object.assign({ state: state, host_id: HOSTID, link_id: 'l1', session_id: SX }, state === 'bill' ? { games: ['trivia'], teams: 10 } : { reason: state === 'not_billing' ? 'hand_billing_off' : 'timeout' }, extra || {});
    if (state === 'unreadable') { h.host_id = null; h.link_id = null; }
    await vphBusyNightCharge(ENV, { id: VENUE, name: 'Shell Tavern' }, { host: h, approved: true, idemKey: 'overage_' + SX, openedAt: '2026-09-19T09:00:00.000Z' }, 6);
    return { alerts: DB.vp_admin_audit.filter(function (a) { return a.action === 'host_busy_night_not_billed'; }), rows: DB.vp_host_events.filter(function (e) { return e.action === 'host_busy_night'; }) };
  }
  var b = await busy('bill', ['bingo90']);
  show('a billing host, a night of only the pub\'s bingo90: no alert, nothing on the host', b.alerts.length === 0 && b.rows.length === 0, JSON.stringify(b));
  show('...one log line says why (the overage log\'s usual source key)', LOGS.some(function (l) { return /venue's own bingo night/.test(l); }));
  b = await busy('bill', ['bingo75', 'raffle', 'bingo']);
  show('bingo75, a raffle and bingo: still only the pub\'s, no alert', b.alerts.length === 0 && b.rows.length === 0, JSON.stringify(b));
  b = await busy('bill', ['trivia', 'bingo75']);
  show('the host\'s trivia AND the pub\'s bingo in one session: still an alert (not_host_games), as before', b.alerts.length === 1 && b.alerts[0].detail.reason === 'not_host_games' && b.rows.length === 0, JSON.stringify(b));
  b = await busy('bill', ['musical_bingo']);
  show('musical bingo at a trivia-only link: still an alert, as before', b.alerts.length === 1 && b.rows.length === 0, JSON.stringify(b));
  b = await busy('bill', []);
  show('a session with no game at all: still an alert, as before', b.alerts.length === 1, JSON.stringify(b));
  b = await busy('bill', ['trivia']);
  show('the host\'s own trivia: billed to the host, no alert, as before', b.alerts.length === 0 && b.rows.length === 1, JSON.stringify(b));
  b = await busy('not_billing', ['bingo90']);
  show('a host not billing, a night of only the pub\'s bingo: no alert', b.alerts.length === 0 && b.rows.length === 0, JSON.stringify(b));
  b = await busy('not_billing', ['trivia']);
  show('a host not billing, the host\'s trivia: still an alert with its reason (hand_billing_off)', b.alerts.length === 1 && b.alerts[0].detail.reason === 'hand_billing_off', JSON.stringify(b));
  reset(); DB.vp_games = [{ id: 'gx', session_id: SX, seq: 1, format: 'bingo90', status: 'finished' }];
  DOWN = /\/rest\/v1\/vp_games\?session_id=/;
  await vphBusyNightCharge(ENV, { id: VENUE, name: 'Shell Tavern' }, { host: { state: 'not_billing', reason: 'host_paused', host_id: HOSTID, link_id: 'l1', session_id: SX }, approved: true, idemKey: 'overage_x' }, 6);
  var al = DB.vp_admin_audit.filter(function (a) { return a.action === 'host_busy_night_not_billed'; });
  show('a host not billing and the games cannot be read: an alert with its reason, as before', al.length === 1 && al[0].detail.reason === 'host_paused', JSON.stringify(al));
  reset(); DB.vp_games = [{ id: 'gx', session_id: SX, seq: 1, format: 'bingo90', status: 'finished' }]; LOG = [];
  await vphBusyNightCharge(ENV, { id: VENUE, name: 'Shell Tavern' }, { host: { state: 'unreadable', reason: 'timeout', host_id: null, link_id: null, session_id: SX }, approved: true, idemKey: 'overage_x' }, 6);
  al = DB.vp_admin_audit.filter(function (a) { return a.action === 'host_busy_night_not_billed'; });
  show('the payer read failed (unreadable): an alert as before, and the games are not read', al.length === 1 && !LOG.some(function (l) { return /^GET vp_games/.test(l); }), JSON.stringify([al, LOG]));
  reset(); DB.vp_games = [{ id: 'gy', session_id: SX, seq: 1, format: 'bingo90', status: 'finished' }];
  await vphBusyNightCharge(ENV, { id: VENUE, name: 'Shell Tavern' }, { host: { state: 'bill', games: ['trivia'], teams: 10, host_id: HOSTID, link_id: 'l1', session_id: SX }, approved: false, idemKey: 'overage_x' }, 6);
  show('no OK on the screen: nothing, as before', DB.vp_admin_audit.length === 0 && DB.vp_host_events.length === 0);

  print('\n4. A hold missing from the Worker says so (review N1)');
  ERRS = [];
  var miss = vphHoldFnMissing('venuePubGameHold');
  show('it answers null (the game goes ahead, fail open) and logs one line naming the hold, with no id', miss === null && ERRS.length === 1 && /venuePubGameHold is missing/.test(ERRS[0]) && !/[0-9a-f]{8}-[0-9a-f]{4}/.test(ERRS[0]), ERRS.join(' | '));
  var sites = SRC.match(/\(typeof venuePubGameHold === 'function'\) \? await venuePubGameHold\([^)]*\) : ([^;]*);/g) || [];
  show('both guarded call sites (the bingo draw start, the members draw) use it, none silently answers null',
    sites.length === 2 && sites.every(function (x) { return /: vphHoldFnMissing\('venuePubGameHold'\);$/.test(x); }), JSON.stringify(sites));

  print('\n5. The consoles: the pub\'s Terms tick first (S3)');
  var P = page(), ctx = pubCtx('manager');
  var PUB = { error: wordsOf('PUB_TERMS_MSG'), code: 'pub_terms_first' };
  show('vp-session.js exports pubTermsFirst', typeof P.VP.pubTermsFirst === 'function');
  var w = P.VP.pubTermsFirst ? P.VP.pubTermsFirst(PUB, ctx) : '';
  var card = P.document.getElementById('vpTermsCard'), ct = card ? allText(card) : '';
  show('a manager of the pub: the Terms card goes up at the TOP of the console, in its "before your first game" form',
    !!card && P.wrap.children[0] === card && card.getAttribute('data-mode') === 'block-accept' && /One tick and your games are ready, Shell Tavern/.test(ct), ct.slice(0, 200));
  show('...with the tick, the name and Accept, and nothing saying the games run as normal', !!P.document.getElementById('vpTermsTick') && !!P.document.getElementById('vpTermsGo') && !/run as normal/.test(ct));
  show('...and the words name that card and the steps', /At the top of this page is the card "One tick and your games are ready": tick the box to accept the Terms, type your name and tap Accept, then start your game again\./.test(w), w);
  P.document.getElementById('vpTermsTick').checked = true; P.document.getElementById('vpTermsGo').click();
  for (var z = 0; z < 6; z++) await null;
  show('Accept records it through the billing Worker for that pub', PCALLS.length === 1 && /\/account\/compliance-accept$/.test(PCALLS[0].url) && PCALLS[0].body.venue_id === 'V1' && PCALLS[0].body.by === 'Pat Pub', JSON.stringify(PCALLS));
  var H = page(), hw = H.VP.pubTermsFirst ? H.VP.pubTermsFirst(PUB, pubCtx('host')) : '';
  show('a host-role login at the pub: told the owner or a manager ticks it, where, and the card\'s name at sign-in',
    /the pub's owner or a manager ticks one box/.test(hw) && /venueplay\.com\.au\/app/.test(hw) && /"Please accept the updated Terms"/.test(hw), hw);
  var R = page();
  var hr = R.VP.hostRefusal ? R.VP.hostRefusal(403, PUB.error, PUB) : '';
  show('hostRefusal (every console\'s readApi) answers the pub words for code pub_terms_first', hr && hr !== PUB.error && /accept the Terms/.test(hr), hr);
  show('...and any other answer exactly as before', R.VP.hostRefusal(403, 'Nope.', { code: 'other' }) === 'Nope.' && R.VP.hostRefusal(409, 'Busy.') === 'Busy.' && R.VP.pubTermsFirst({ code: 'terms_first' }) === '');
  var allW = w + hw;
  show('the words: lowercase venueplay, no dash, no "section 6" jargon (Dean, 11 Nov 2026)', !/[–—]/.test(allW) && !/VenuePlay/.test(allW) && !/section 6/i.test(allW), allW);
  var READAPI = ['raffle/host.html', 'members/host.html', 'trivia/host.html', 'musical/host.html'].filter(function (f) {
    return readFile('venueplay/app/' + f).indexOf('VP.hostRefusal(res.status,d&&d.error,d)') < 0; });
  show('the raffle, members draw, trivia and musical consoles hand the whole answer to hostRefusal', READAPI.length === 0, READAPI.join(', '));
  var APIPOST = ['trivia/host.html', 'musical/host.html'].filter(function (f) { var t = readFile('venueplay/app/' + f);
    return t.indexOf('VP.hostRefusal(res.status,data&&data.error,data)') < 0 || (t.match(/VP\.hostRefusal\(/g) || []).length !== 2; });
  show('...and the trivia and musical consoles\' own apiPost (their /session and /host/game) too', APIPOST.length === 0, APIPOST.join(', '));

  /* The bingo console (index.html), its own code lifted and run with a fake console around it. */
  var INDEX = readFile('venueplay/app/index.html');
  var a = INDEX.indexOf('  var pubTermsWait=null'), e = INDEX.indexOf('  function openServerSession(){');
  var block = (a >= 0 && e > a) ? INDEX.slice(a, e) : '';
  var T = [], SENT = [], REP = [], REFUSED = [], OPENED = 0, NIGHTX = { games: 2 }, GX = {};
  var KP = page(), kctx = pubCtx('manager');   // a pub that has not ticked (the page above has)
  var K = (new Function('window', 'VP', '__ctx', 'G', 'NIGHT', 'showToast', 'postReport', 'send', 'sendState', 'saveGame', 'renderConsole', 'syncNextBtn', 'setCoach', 'serverRefused', 'freshPool', 'openServerSession',
    block + '\nreturn { answer: pubTermsAnswer, seen: pubTermsSeen, held: pubTermsHeld, undo: pubTermsUndo, late: pubTermsLateReport, wait: function () { return pubTermsWait; } };'))(
    { VP: KP.VP }, KP.VP, kctx, GX, NIGHTX, function (m) { T.push(m); }, function (open, src) { REP.push([open, src]); NIGHTX.games++; }, function (m) { SENT.push(m); },
    function () {}, function () {}, function () {}, function () {}, function () {}, function (r, what) { REFUSED.push(r); GX.halt = { msg: r.json.error }; }, function () { return [1, 2, 3]; }, function () { OPENED++; });
  function running() { for (var k in GX) delete GX[k]; Object.assign(GX, { status: 'running', idx: -1, won: false, startedAt: '2026-12-15T09:00:00Z', reportId: 'rep-1', peak: 4, halt: null, drawId: null }); }
  running(); T = [];
  K.undo(PUB);
  show('the draw start refused with pub_terms_first: the game goes back to the setup, no halt', GX.status === 'setup' && GX.halt === null && REFUSED.length === 0, JSON.stringify(GX));
  show('...the TV back to the ads, the start report closed, the night card not counting it',
    SENT.some(function (m) { return m.t === 'idle'; }) && REP.length === 1 && REP[0][0] === false && REP[0][1].reportId === 'rep-1' && NIGHTX.games === 2, JSON.stringify([SENT, REP, NIGHTX]));
  show('...and the words say where the tick is', T.length >= 1 && /One tick and your games are ready/.test(T[T.length - 1]), T.join(' | '));
  REFUSED = []; var nrep2 = REP.length, nsent2 = SENT.length, nt2 = T.length; K.undo(PUB);
  show('a second refusal (the deal\'s retry of the draw start) after the undo: quiet (no second toast, TV send or report), no halt',
    GX.status === 'setup' && GX.halt === null && REFUSED.length === 0 && REP.length === nrep2 && SENT.length === nsent2 && T.length === nt2 && GX.drawRefused === true, JSON.stringify([GX, T.length - nt2, SENT.length - nsent2]));
  running(); GX.reportId = null; REP = []; K.undo(PUB);
  show('the start report\'s id not back yet: nothing sent at the undo', REP.length === 0);
  K.late('2026-12-15T09:00:00Z', 'rep-late'); K.late('2026-12-15T09:00:00Z', 'rep-late');
  show('...and when it comes back, THAT report is closed, once, and the night card still does not count it', REP.length === 1 && REP[0][0] === false && REP[0][1].reportId === 'rep-late' && NIGHTX.games === 2, JSON.stringify([REP, NIGHTX]));
  show('the bingo console hands a late start report id to pubTermsLateReport', /else if\(open && j && j\.id && typeof pubTermsLateReport==="function"\) pubTermsLateReport\(mine, j\.id\);/.test(INDEX));
  OPENED = 0; T = [];
  show('Start game while the answer stands: refused with the words, and /session asked again', K.held() === true && OPENED === 1 && T.length === 1, [OPENED, T.length]);
  running(); GX.idx = 4; REFUSED = []; K.undo(PUB);
  show('a ball already out: stopped as before (never undone mid-game), with the pub words', REFUSED.length === 1 && GX.status === 'running' && /accept the Terms/.test(REFUSED[0].json.error), JSON.stringify(GX));
  show('a 403 for anything else is not taken for it', K.answer({ status: 403, json: { code: 'terms_first' } }) === false && K.answer({ status: 403, json: PUB }) === true);
  var osd = lift(INDEX, 'openServerDraw'), ens = lift(INDEX, 'ensureDraw');
  show('the draw start and its retry (ensureDraw) send pub_terms_first to pubTermsUndo before the halt',
    /else if\(pubTermsAnswer\(r\)\)\{ pubTermsUndo\(r\.json\); \}[^\n]*\n\s*else if\(isRefusal\(r\)\)\{ G\.drawRefused=true; serverRefused/.test(osd) &&
    /if\(pubTermsAnswer\(r\)\)\{ pubTermsUndo\(r\.json\); return \{ hard:true, refused:true \}; \}[^\n]*\n\s*if\(isRefusal\(r\)\)/.test(ens));
  show('Start game asks pubTermsHeld before anything starts', /function startGame\(\)\{\n    if\(blockedByHold\(\) \|\| drawRulesMissing\(\)\) return;\n    if\(pubTermsHeld\(\)\) return;/.test(INDEX));
  var oss = lift(INDEX, 'openServerSession');
  /* pick A (15 Dec 2026): the same two lines also keep pub_host_gone (pub-games-option-a-15dec.test.js). */
  show('Open lobby keeps the pub_terms_first answer (both the fresh and the reused session) and a good answer clears it',
    (oss.match(/if\(r && \(r\.code==="pub_terms_first" \|\| r\.code==="pub_host_gone"\)\)\{ pubTermsSeen\(r\); return; \}/g) || []).length === 2 && (oss.match(/pubTermsWait=null;/g) || []).length === 2);


  print('\n6. The bingo start report never puts bingo on the host\'s waiting lobby (review-r8-whole S3)');
  /* pubNightHostLobby: the night the PUB opened first (its bar computer), then the host's trivia lobby reused it */
  async function pubNightHostLobby() {
    hostLobby(); sess(S_LOBBY).created_by = 'pub-1'; sess(S_LOBBY).lobby_format = 'bingo90';
    var h = await call(handleCreateSession, { venue_id: VENUE, format: 'trivia' }, HOSTLOGIN); WHO = PUBLOGIN; return h;
  }
  reset(); hostLobby(); var nrep6 = DB.vp_game_reports.length;
  r = await call(handleReport, Object.assign({}, REPORT, { code: 'ACDEFH' }));
  show('the pub\'s start report in the host\'s trivia lobby (no round yet): written, NO bingo90 row, the lobby still trivia',
    r.status === 200 && DB.vp_game_reports.length === nrep6 + 1 && !bingoOnAir(S_LOBBY) && sess(S_LOBBY).lobby_format === 'trivia', JSON.stringify(DB.vp_games));
  show('...and the answer tells the console, in the lobby words (S2: Start after a clean Open lobby)', r.body.ok === true && !!r.body.id && r.body.code === 'host_plan_running' && r.body.error === HOST_PLAN_LOBBY_MSG, JSON.stringify(r.body));
  reset(); var h6 = await pubNightHostLobby();
  r = await call(handleReport, Object.assign({}, REPORT, { code: 'ACDEFH' }));
  show('...the same when the pub opened the night first and the host\'s lobby reused it (S4)', h6.status === 200 && r.status === 200 && !bingoOnAir(S_LOBBY) && r.body.code === 'host_plan_running', JSON.stringify([h6.status, DB.vp_games]));
  reset(); hostLobby(); r = await call(handleReport, Object.assign({}, REPORT, { code: 'ACDEFH' }), HOSTLOGIN);
  show('the host\'s own report there: bingo on air, as before, and no code in the answer', r.status === 200 && bingoOnAir(S_LOBBY) && r.body.code === undefined, JSON.stringify(r.body));
  reset(); hostLobby(); r = await call(handleReport, Object.assign({}, REPORT, { code: 'ACDEFH' }), ADMIN);
  show('HQ View as: bingo on air, as before', r.status === 200 && bingoOnAir(S_LOBBY), JSON.stringify(DB.vp_games));
  reset(); hostLobby(); DB.vp_games.push({ id: G_TRIV, session_id: S_LOBBY, seq: 1, format: 'trivia', status: 'finished', config: {} });
  r = await call(handleReport, Object.assign({}, REPORT, { code: 'ACDEFH' }));
  show('the host\'s lobby once its games are over: the pub\'s bingo goes on air as before', r.status === 200 && bingoOnAir(S_LOBBY) && r.body.code === undefined, JSON.stringify(DB.vp_games));
  reset(); hostLobby(); sess(S_LOBBY).created_by = 'pub-1';
  r = await call(handleReport, Object.assign({}, REPORT, { code: 'ACDEFH' }));
  show('the pub\'s own trivia lobby (its Punters Reckon night): bingo on air as before', r.status === 200 && bingoOnAir(S_LOBBY), JSON.stringify(DB.vp_games));
  reset(); hostLobby(); DOWN = /\/rest\/v1\/vp_games\?session_id=/;
  r = await call(handleReport, Object.assign({}, REPORT, { code: 'ACDEFH' }));
  show('the lobby\'s game read fails: fails open (the report goes on as before 15 Dec)', r.status === 200 && r.body.code === undefined, JSON.stringify(r));

  print('\n7. The host\'s lobby is the host\'s, whoever opened the night (review-r8-whole S4)');
  reset(); var h7 = await pubNightHostLobby();
  show('the host\'s trivia lobby reuses the night the pub opened first: reused, trivia, and the night\'s owner is now the host',
    h7.status === 200 && h7.body.reused === true && sess(S_LOBBY).lobby_format === 'trivia' && sess(S_LOBBY).created_by === 'host-1', JSON.stringify([h7.status, sess(S_LOBBY)]).slice(0, 260));
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('...the pub\'s next Open lobby (a reload) is refused with the lobby words, the lobby still trivia', r.status === 409 && r.body.code === 'host_plan_running' && r.body.error === HOST_PLAN_LOBBY_MSG && sess(S_LOBBY).lobby_format === 'trivia', JSON.stringify(r).slice(0, 200));
  r = await call(handleSessionClose, { session_id: S_LOBBY });
  show('...and the pub cannot close it (403), still open', r.status === 403 && r.body.code === 'host_plan_running' && sess(S_LOBBY).status === 'lobby', JSON.stringify(r).slice(0, 200));
  r = await call(handleSessionClose, { session_id: S_LOBBY }, HOSTLOGIN);
  show('...the host closes it as before', r.status === 200 && sess(S_LOBBY).status === 'finished', JSON.stringify(r).slice(0, 200));
  reset(); hostLobby(); sess(S_LOBBY).created_by = 'pub-1'; sess(S_LOBBY).lobby_format = 'bingo90';
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'musical' }, HOSTLOGIN);
  show('musical bingo too: the owner moves to the host', r.status === 200 && sess(S_LOBBY).created_by === 'host-1' && sess(S_LOBBY).lobby_format === 'musical_bingo', JSON.stringify(sess(S_LOBBY)).slice(0, 200));
  reset(); hostLobby(); sess(S_LOBBY).created_by = 'pub-1'; sess(S_LOBBY).lobby_format = 'bingo90';
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'trivia' });
  show('the pub opening its own trivia (Punters Reckon) on its own night: as before, the night stays the pub\'s', r.status === 200 && sess(S_LOBBY).created_by === 'pub-1' && sess(S_LOBBY).lobby_format === 'trivia', JSON.stringify(r).slice(0, 200));
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('...its bingo after it: as before', r.status === 200 && sess(S_LOBBY).lobby_format === 'bingo90', JSON.stringify(r).slice(0, 200));
  reset(); DB.vp_sessions = []; DB.vp_games = [];
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'trivia' });
  show('a fresh Punters Reckon night by the pub opens as before, and the pub closes it', r.status === 200 && (await call(handleSessionClose, { session_id: r.body.session_id })).status === 200, JSON.stringify(r).slice(0, 200));
  reset(); hostLobby(); sess(S_LOBBY).created_by = 'pub-1'; sess(S_LOBBY).lobby_format = 'bingo90';
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'trivia' }, ADMIN);
  show('HQ View as: reused as before, the owner unchanged (no staff row)', r.status === 200 && sess(S_LOBBY).created_by === 'pub-1', JSON.stringify(sess(S_LOBBY)).slice(0, 200));
  reset(); hostLobby(); sess(S_LOBBY).created_by = 'pub-1'; sess(S_LOBBY).lobby_format = 'bingo90'; DB.vp_host_venues = [];
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'trivia' }, HOSTLOGIN);
  show('a venue with no host link: the owner unchanged (its Hosted by box never moves)', r.status === 200 && sess(S_LOBBY).created_by === 'pub-1', JSON.stringify(sess(S_LOBBY)).slice(0, 200));
  reset(); hostLobby(); sess(S_LOBBY).created_by = 'pub-1'; sess(S_LOBBY).lobby_format = 'bingo90'; DB.vp_host_venues[0].games = ['trivia'];
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'musical' }, HOSTLOGIN);
  show('a game the link does not cover (musical at a trivia-only link): the owner unchanged', r.status === 200 && sess(S_LOBBY).created_by === 'pub-1', JSON.stringify(sess(S_LOBBY)).slice(0, 200));
  reset(); hostLobby(); sess(S_LOBBY).created_by = 'pub-1'; sess(S_LOBBY).lobby_format = 'bingo90'; delete ENV.VPH_HOST_PLAN; LOG = [];
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'trivia' }, HOSTLOGIN);
  show('switch off: the owner unchanged, nothing of the host plan read', r.status === 200 && sess(S_LOBBY).created_by === 'pub-1' && !LOG.some(function (l) { return /vp_host_/.test(l); }), JSON.stringify(LOG));
  reset(); hostLobby(); sess(S_LOBBY).created_by = 'pub-1'; sess(S_LOBBY).lobby_format = 'bingo90'; DOWN = /\/rest\/v1\/vp_host_venues/; ERRS = [];
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'trivia' }, HOSTLOGIN);
  show('the link read fails: the host\'s lobby opens as before and the owner is unchanged (a fail open never reads as the host)', r.status === 200 && sess(S_LOBBY).created_by === 'pub-1', JSON.stringify([r.status, ERRS]));
  reset(); hostLobby(); DOWN = /\/rest\/v1\/vp_host_accounts/;
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'trivia' });
  show('the lock late or failing while the PUB reuses the host\'s lobby (Punters Reckon): the owner stays the host', sess(S_LOBBY).created_by === 'host-1', JSON.stringify([r.status, sess(S_LOBBY)]).slice(0, 220));
  reset(); hostLobby(); DOWN = /\/rest\/v1\/vp_host_team/;
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'trivia' });
  show('...the same when the lock\'s LAST read (the team) fails for the pub: the owner stays the host', sess(S_LOBBY).created_by === 'host-1', JSON.stringify([r.status, sess(S_LOBBY)]).slice(0, 220));
  DOWN = null; r = await call(handleSessionClose, { session_id: S_LOBBY });
  show('...so once the reads are back the pub still cannot close the host\'s lobby', r.status === 403 && sess(S_LOBBY).status === 'lobby', JSON.stringify(r).slice(0, 200));
  reset(); hostLobby(); sess(S_LOBBY).created_by = 'pub-1'; sess(S_LOBBY).lobby_format = 'bingo90'; DB.vp_venues[0].founding_id = 'f-own';
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'trivia' }, HOSTLOGIN);
  show('a venue with its own account (and a link): the owner unchanged (no Hosted by box or consent party moves)', r.status === 200 && sess(S_LOBBY).created_by === 'pub-1', JSON.stringify(sess(S_LOBBY)).slice(0, 200));
  reset(); hostLobby(); sess(S_LOBBY).created_by = 'pub-1'; sess(S_LOBBY).lobby_format = 'bingo90'; DB.vp_host_accounts[0].plan_on = false;
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'trivia' }, HOSTLOGIN);
  show('the host\'s plan off: the owner unchanged', r.status === 200 && sess(S_LOBBY).created_by === 'pub-1', JSON.stringify(sess(S_LOBBY)).slice(0, 200));
  reset(); hostLobby(); sess(S_LOBBY).created_by = 'pub-1'; sess(S_LOBBY).lobby_format = 'bingo90';
  STAFF[MATE7] = { id: 'mate-1', role: 'host' }; DB.vp_host_team = [{ auth_user_id: MATE7, host_id: HOSTID, venue_ids: [VENUE] }];
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'trivia' }, MATE7);
  show('the host\'s team there: the owner moves to the team member', r.status === 200 && sess(S_LOBBY).created_by === 'mate-1', JSON.stringify(sess(S_LOBBY)).slice(0, 200));
  r = await call(handleSessionClose, { session_id: S_LOBBY }, PUBLOGIN);
  show('...and the pub cannot close it', r.status === 403 && sess(S_LOBBY).status === 'lobby', JSON.stringify(r).slice(0, 200));
  reset(); hostLobby(); DB.vp_host_team = [{ auth_user_id: PUBLOGIN, host_id: HOSTID, venue_ids: ['someplace-else'] }];
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'trivia' });
  show('a pub login the lock holds (on the host\'s team elsewhere only) reusing the host\'s lobby for its own trivia: the owner stays the host', sess(S_LOBBY).created_by === 'host-1', JSON.stringify([r.status, sess(S_LOBBY)]).slice(0, 200));
  reset(); hostLobby(); sess(S_LOBBY).created_by = 'pub-2'; sess(S_LOBBY).lobby_format = 'bingo90';
  r = await call(handleCreateSession, { venue_id: VENUE, format: 'trivia' });
  show('a pub login the lock holds, on a night another pub login opened: never taken for the host\'s team, the owner unchanged', r.status === 200 && sess(S_LOBBY).created_by === 'pub-2', JSON.stringify([r.status, sess(S_LOBBY)]).slice(0, 200));
  reset(); hostLobby(); LOG = []; r = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' });
  show('ONE lock read for the pub\'s Open lobby (the running check and the lobby check share it)', r.status === 409 && LOG.filter(function (l) { return /^GET vp_host_venues/.test(l); }).length === 1, JSON.stringify(LOG));
  reset(); DB.vp_sessions = []; DB.vp_games = []; LOG = []; r = await call(handleCreateSession, { venue_id: VENUE, format: 'trivia', demo: true });
  show('the pub\'s trivia demo: nothing of the host plan read', r.status === 200 && r.body.demo === true && !LOG.some(function (l) { return /vp_host_/.test(l); }), JSON.stringify(r).slice(0, 200));
  /* pick A (15 Dec 2026): the pub's own hold now reads the link and the host at every start of a venue with no account of
     its own, so this check gives the venue its own account: the pub's hold then reads nothing, and any vp_host_ read left
     could only be the host's lock (which reads the link before it looks at the venue). */
  reset(); DB.vp_sessions = []; DB.vp_games = []; DB.vp_venues[0].founding_id = 'f-own'; LOG = []; r = await call(handleCreateSession, { venue_id: VENUE });
  show('no format asked: no lock read at all', !LOG.some(function (l) { return /vp_host_/.test(l); }), JSON.stringify(LOG));

  print('\n8. The bingo console says why when the host\'s night is on (review-r8-whole S2)');
  var HP = { error: HOST_PLAN_RAFFLE_MSG, code: 'host_plan_running' };
  var T8 = [], SENT8 = [], REP8 = [], REF8 = [], OPEN8 = 0, NIGHT8 = { games: 2 }, G8 = {};
  var K8 = (new Function('window', 'VP', '__ctx', 'G', 'NIGHT', 'showToast', 'postReport', 'send', 'sendState', 'saveGame', 'renderConsole', 'syncNextBtn', 'setCoach', 'serverRefused', 'freshPool', 'openServerSession',
    block + '\nreturn { seen: pubTermsSeen, held: pubTermsHeld, undo: pubTermsUndo, words: pubTermsWords, wait: function () { return pubTermsWait; }, host: (typeof hostNightAnswer === "function" ? hostNightAnswer : null) };'))(
    { VP: KP.VP }, KP.VP, kctx, G8, NIGHT8, function (m) { T8.push(m); }, function (open, src) { REP8.push([open, src]); NIGHT8.games++; }, function (m) { SENT8.push(m); },
    function () {}, function () {}, function () {}, function () {}, function () {}, function (r2) { REF8.push(r2); G8.halt = { msg: r2.json.error }; }, function () { return [1, 2, 3]; }, function () { OPEN8++; });
  show('the console knows the answer host_plan_running', !!K8.host && K8.host(HP) === true && K8.host({ code: 'pub_terms_first' }) === false);
  K8.seen(HP);
  show('the answer at Open lobby: the Worker\'s own words on the screen, not the Terms words', T8.length === 1 && T8[0] === HOST_PLAN_RAFFLE_MSG, T8.join(' | '));
  OPEN8 = 0; T8 = [];
  show('Start game while it stands: held with the same words, and /session asked again', K8.held() === true && OPEN8 === 1 && T8.length === 1 && T8[0] === HOST_PLAN_RAFFLE_MSG, [OPEN8, T8.join(' | ')]);
  for (var k8 in G8) delete G8[k8]; Object.assign(G8, { status: 'running', idx: -1, won: false, startedAt: '2026-12-15T09:00:00Z', reportId: 'rep-8', peak: 4, halt: null, drawId: null });
  T8 = []; K8.undo({ error: HOST_PLAN_LOBBY_MSG, code: 'host_plan_running' });
  show('Start tapped before the answer came back: back to the setup, no halt, TV to the ads, the start report closed, the lobby words shown',
    G8.status === 'setup' && G8.halt === null && REF8.length === 0 && SENT8.some(function (m) { return m.t === 'idle'; }) && REP8.length === 1 && REP8[0][1].reportId === 'rep-8' && NIGHT8.games === 2 && T8[T8.length - 1] === HOST_PLAN_LOBBY_MSG, JSON.stringify([G8, T8]));
  show('an answer with no words still says something', /trivia host/.test(K8.words({ code: 'host_plan_running' })));
  var oss8 = lift(INDEX, 'openServerSession');
  show('Open lobby keeps the host_plan_running answer, on the reused session and the fresh one (the fresh one undoes a started game)',
    (oss8.match(/if\(r && r\.code==="host_plan_running"\)\{ pubTermsSeen\(r\); return; \}/g) || []).length === 1 &&
    /if\(r && r\.code==="host_plan_running"\)\{[^\n]*\n\s*if\(G\.status==="running"\)\{ pubTermsUndo\(r\); return; \}\n\s*if\(G\.status==="lobby"\)\{ G\.status="setup"; send\(\{ t:"idle" \}\);[^\n]*\n\s*pubTermsSeen\(r\); return;/.test(oss8) &&
    oss8.indexOf('r.code==="host_plan_running"') < oss8.lastIndexOf('if(!r || r.error || !r.session_id) return;'), oss8.length);
  var prt = lift(INDEX, 'postReport');
  show('the start report\'s host_plan_running answer sends THIS game back to the setup (S2 after a clean Open lobby)',
    /if\(open && j && j\.code==="host_plan_running" && G\.startedAt===mine && typeof pubTermsUndo==="function"\) pubTermsUndo\(j\);/.test(prt), prt.length);

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
