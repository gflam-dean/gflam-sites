/* VP-DRAW-1.1: THE REVIEW OF VP-DRAW-1.0 (19 Oct 2026), EACH FINDING RUN AS AN ATTACK OR A REAL OUTAGE.

   3  the server's record of a failed ball: written only after a REAL failure, only for a host who is staff
      at the venue, only for exactly the next place, never on the 4 second hold. A forged ordinal of 90
      unlocks nothing.
   4  a SLOW server, not a dead one: the console gives up on a ball after four seconds and calls it from
      the tablet; the server's ball lands later in the same place. The room's ball must stand and the
      server's be kept as VOID with its reason, so a claim is judged on the balls the room heard. The same
      for a deal: the tablet's tickets stand, the server's unseen ones are voided, in either order.
   5  vp_bingo_draws.finished_at is written by Finish game, End game, a new game and the session closing,
      never set by hand here, and a finished draw takes nothing more.

   The REAL console and phones (tools/rig-bingo-room.js) and the REAL Worker (tools/rig-game-worker.js)
   over a fake database. Run from the repo root:  jsc tools/test-vp-draw-11.js */
load('tools/rig-game-worker.js');
load('tools/rig-bingo-room.js');
var PASS = 0, FAILN = 0;
function check(name, cond, saw) {
  if (cond) { PASS++; print('  ok   ' + name); }
  else { FAILN++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + JSON.stringify(saw).slice(0, 400) : '')); }
}
/* A random source that mixes every bit (the rig's LCG has weak low bits, and randInt reads them). */
/* FORCE_NO (a hand switch, null in the file): the NEXT ticket-number draw (freshCardNo: 100 + randInt(900); the strip's own draws are left alone) lands exactly on it, then the
   source is random again. Used once, to force the 1-in-900 collision between a server top-up number and the number of the
   tablet ticket the phone already holds (Jobs 798.B), instead of leaving it to luck. */
var FORCE_NO = null, FORCED_N = 0;
globalThis.crypto.getRandomValues = function (b) {
  for (var i = 0; i < b.length; i++) b[i] = (b instanceof Uint32Array) ? Math.floor(Math.random() * 4294967296) : Math.floor(Math.random() * 256);
  if (FORCE_NO !== null && b instanceof Uint32Array && b.length === 1 && /freshCardNo/.test(String(new Error().stack))) { b[0] = FORCE_NO - 100; FORCE_NO = null; FORCED_N++; }
  return b;
};

/* ---- one clock for both rigs ---- */
Date = function (v) { return arguments.length ? new _D(v) : new _D(NOWMS + NOW); };
Date.now = function () { return NOWMS + NOW; }; Date.parse = _D.parse; Date.UTC = _D.UTC; Date.prototype = _D.prototype;
// The real Worker awaits many times per request. Give every tick enough turns that a request finishes at the
// virtual moment it was made, not at the next timer (a ball stamped late reads as the Worker's 4 second hold).
drain = async function () { for (var r = 0; r < 12; r++) { for (var i = 0; i < 400; i++) await Promise.resolve(); pump(); } };
sha256Hex = async function (s) { return 'h-' + s; };
readJson = async function (req) { return (req && req._body) || {}; };

/* ---- the database: the rig's PostgREST, plus table defaults and vp_bingo_next_ball ---- */
var _rigFetch = fetch, FAILDEAL = false, FAILBALL = false;
fetch = async function (url, opts) {
  var u = String(url), m = String((opts && opts.method) || 'GET').toUpperCase();
  if (m === 'POST' && /\/rest\/v1\/rpc\/vp_bingo_next_ball/.test(u)) {
    if (FAILBALL) return resp(500, { message: 'database unavailable' });
    var p = JSON.parse(opts.body).p_draw, d = DB.vp_bingo_draws.filter(function (x) { return x.id === p; })[0];
    if (!d || d.draw_index >= d.draw_order.length) return resp(200, []);
    d.draw_index++;
    var n = d.draw_order[d.draw_index - 1];
    DB.vp_bingo_draw_balls.push({ draw_id: p, ordinal: d.draw_index, number: n, source: 'server', drawn_at: new Date().toISOString(), withdrawn_at: null });
    return resp(200, [{ number: n, new_index: d.draw_index }]);
  }
  if (FAILDEAL && m === 'POST' && /\/rest\/v1\/vp_bingo_tickets/.test(u)) return resp(500, { message: 'database unavailable' });
  if (m === 'POST' && /\/rest\/v1\/(vp_players|vp_bingo_draws|vp_bingo_tickets|vp_bingo_claims|vp_bingo_draw_balls)(\?|$)/.test(u)) {
    var b = JSON.parse(opts.body), t = /\/rest\/v1\/(\w+)/.exec(u)[1];
    (Array.isArray(b) ? b : [b]).forEach(function (r) {
      if (t === 'vp_players' && r.kicked == null) r.kicked = false;
      if (t === 'vp_bingo_draws') { if (r.mode == null) r.mode = 'server'; if (r.finished_at === undefined) r.finished_at = null; if (r.created_at == null) r.created_at = new Date().toISOString(); }
      if (t === 'vp_bingo_tickets') { if (r.voided_at === undefined) r.voided_at = null; if (r.dealt_at === undefined) r.dealt_at = null; if (r.card_no === undefined) r.card_no = null; }
      if (t === 'vp_bingo_claims') { if (r.status == null) r.status = 'pending'; if (r.claimed_at == null) r.claimed_at = new Date().toISOString(); }
      if (t === 'vp_bingo_draw_balls') { if (r.withdrawn_at === undefined) r.withdrawn_at = null; if (r.drawn_at == null) r.drawn_at = new Date().toISOString(); }
    });
    opts = Object.assign({}, opts, { body: JSON.stringify(b) });
  }
  return _rigFetch(url, opts);
};

CODE = fnvVenueCode('test-pub');
DB = { vp_venues: [{ id: VENUE, name: 'Test Pub', slug: 'test-pub', status: 'active', join_code: CODE, au_state: 'QLD' }],
       vp_venue_groups: [], vp_venue_settings: [], vp_sessions: [], vp_players: [], vp_games: [], vp_cards: [], vp_claims: [],
       vp_game_reports: [], vp_gaming_declarations: [], vp_bingo_draws: [], vp_bingo_draw_balls: [], vp_bingo_tickets: [], vp_bingo_claims: [] };
var SESS = [];
function openSession() {
  DB.vp_sessions.forEach(function (s) { if (s.status !== 'finished') s.status = 'finished'; });
  var id = 'aaaaaaaa-aaaa-4aaa-8aaa-' + ('000000000000' + (SESS.length + 1)).slice(-12);
  DB.vp_sessions.push({ id: id, venue_id: VENUE, status: 'lobby', join_code: CODE, lobby_format: 'bingo90', plan_cap_at_start: 100,
                        overage_approved: false, created_at: new Date().toISOString(), state_version: 1 });
  SESS.push(id);
  return { status: 200, body: { session_id: id, join_code: CODE, plan_cap: 100 } };
}
var CALLS = [];
async function worker(path, body, headers, who) {
  var q = path.indexOf('?'), p = q < 0 ? path : path.slice(0, q), h = headers || {};
  var req = { _body: body || {}, url: 'https://game.test' + path, headers: { get: function (k) { return h[k] == null ? '' : h[k]; } } };
  if (who === 'host') CALLS.push(p);
  try {
    if (p === '/join') return await handleJoin(req, ENV, json);
    if (p === '/join/info') return await handleJoinInfo(req, ENV, json);
    if (p === '/play/live') return await handlePlayLive(req, ENV, json);
    if (p === '/player/alive') return await handlePlayerAlive(req, ENV, json);
    if (p === '/report') return await handleReport(req, ENV, json);
    if (p === '/session') return openSession();
    if (p === '/session/close') return await handleSessionClose(req, ENV, json);
    if (p === '/snapshot') return await handleSnapshot(req, ENV, json);
    if (p === '/host/overage/ack') return await handleOverageAck(req, ENV, json);
    if (p === '/host/bingo/seat') return await handleBingoSeat(req, ENV, json);
    if (p === '/host/bingo/draw') return await handleBingoDrawStart(req, ENV, json);
    if (p === '/host/bingo/ball') return await handleBingoBall(req, ENV, json);
    if (p === '/host/bingo/fallback') return await handleBingoFallback(req, ENV, json);
    if (p === '/host/bingo/deal') return await handleBingoDeal(req, ENV, json);
    if (p === '/host/bingo/claim') return await handleBingoClaim(req, ENV, json);
    if (p === '/host/bingo/claim/resolve') return await handleBingoClaimResolve(req, ENV, json);
    if (p === '/host/bingo/finish') return await handleBingoFinish(req, ENV, json);
    return { status: 404, body: { error: 'not routed: ' + p } };
  } catch (e) { return { status: (e && e.status) || 500, body: { error: String(e && e.message) } }; }
}
/* A SLOW route answers after that many ms. Past the caller's own timeout it is an outage: the
   console's request is aborted, as vp-session.js gameApiCall aborts it, and the Worker never sees it. */
var SLOW = {}, DEAD = 1e9;
function pageFetch(who) {
  return function (url, opts) {
    var path = String(url).replace(/^https?:\/\/[^\/]+/, ''), o = opts || {};
    var body = o.body ? JSON.parse(o.body) : {};
    return worker(path, body, o.headers, who).then(function (r) { return { ok: r.status >= 200 && r.status < 300, status: r.status, json: function () { return Promise.resolve(r.body); } }; });
  };
}
function bootHost3() {
  var dom = makeDom(""), sb = baseSandbox(dom, "host");
  var ctx = { authed: true, scope: "staff", role: "owner", isAdmin: false, currentVenueId: VENUE, user: { user_metadata: { name: "Dean" } },
              venue: { id: VENUE, slug: "test-pub", name: "Test Pub", status: "active", max_players: 100, created_at: "2026-01-01T00:00:00Z" }, staff: [{ venue_id: VENUE }] };
  var VP = { useClient: function () {}, ready: function () { return Promise.resolve(ctx); }, refresh: function () { return Promise.resolve(ctx); }, suspensionBanner: function () {},
    venueCode: function () { return CODE; }, venueJoinCode: function () { return Promise.resolve(null); },
    getClient: function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: 'tok' } } }); } } }; },
    gameApiPost: function (path, body) { if ((SLOW[path] || 0) >= DEAD) return Promise.resolve(null); return worker(path, body, {}, 'host').then(function (r) { return r.body; }); },
    gameApiCall: function (path, body, timeoutMs) {
      var ms = timeoutMs || 4000, slow = SLOW[path] || 0, done = false;
      return new Promise(function (res, rej) {
        fSetTimeout(function () { if (!done) { done = true; rej(new Error('timed out')); } }, ms);
        // SLOW means slow, not lost: the Worker still does the work at `slow` ms, even after the console gave up on the answer.
        if (slow < DEAD) fSetTimeout(function () { worker(path, body, {}, 'host').then(function (r) { if (!done) { done = true; res({ status: r.status, json: r.body }); } }); }, slow);
      });
    },
    setGameActive: function () {}, enforceShift: function () {}, noteOpenSession: function () {}, closeOpenSessions: function () {}, listVenues: function () { return Promise.resolve([]); }, signOut: function () {},
    homeHref: function () { return "index.html"; } };
  sb.VP = VP; dom.window.VP = VP;
  var HOLD = { busy: function () { return false; }, hold: function () {}, release: function () {} };
  sb.VP_HOLD = HOLD; dom.window.VP_HOLD = HOLD;
  sb.fetch = pageFetch('host-page');
  var toasts = [];
  var ex = runPage(consoleScript(), sb, ["G", "startGame", "openLobby", "newGame", "endGame", "onMsg", "nextBall",
    "hostConfirm", "hostReject", "keepPlaying", "finishGame", "dealSoon", "checkPattern", "renderClaimQueue", "showToast"]);
  ex.dom = dom; ex.sb = sb; ex.$ = function (id) { return dom.document.getElementById(id); };
  return ex;
}
function bootPhone3(name) {
  var dom = makeDom("?room=" + CODE), sb = baseSandbox(dom, "phone:" + name);
  sb.fetch = pageFetch(name);
  var ex = runPage(inlineScript("venueplay/play.html"), sb, ["P", "onMsg", "pressBingo", "join", "route"]);
  ex.dom = dom; ex.sb = sb; ex.$ = function (id) { return dom.document.getElementById(id); }; ex.name = name;
  return ex;
}

/* ---- reading the record ---- */
function lastDraw() { return DB.vp_bingo_draws[DB.vp_bingo_draws.length - 1]; }
function ticketsOf(drawId, pid, all) { return DB.vp_bingo_tickets.filter(function (t) { return t.draw_id === drawId && t.pid === pid && (all || (t.dealt_at && !t.voided_at)); })
  .sort(function (a, b) { return (a.book - b.book) || (a.page - b.page); }); }
function rows3(c) { return [c.slice(0, 9), c.slice(9, 18), c.slice(18, 27)]; }
function nums(cells) { var o = []; (Array.isArray(cells[0]) ? [].concat(cells[0], cells[1], cells[2]) : cells).forEach(function (v) { if (v) o.push(v); }); return o; }
function claimsFor(pid) { return DB.vp_bingo_claims.filter(function (c) { return c.pid === pid; }); }
function lastClaim(pid) { var l = claimsFor(pid); return l[l.length - 1] || null; }
function phoneMatchesRecord(ph, drawId) {
  var rec = ticketsOf(drawId, ph.P.pid);
  return rec.length === ph.P.cards.length && rec.length > 0 && rec.every(function (t, i) {
    return ph.P.cards[i].cardNo === t.card_no && JSON.stringify(ph.P.cards[i].cells) === JSON.stringify(rows3(t.cells)); });
}
/* An independent judge of a ticket and a strip, written here from the rules of housie, not lifted
   from the code under test. */
function COLR(c) { return c === 0 ? [1, 9] : (c === 8 ? [80, 90] : [c * 10, c * 10 + 9]); }
function goodTicket(cells) {
  if (!Array.isArray(cells) || cells.length !== 27) return false;
  for (var r = 0; r < 3; r++) { var n = 0; for (var c = 0; c < 9; c++) if (cells[r * 9 + c]) n++; if (n !== 5) return false; }
  for (var c2 = 0; c2 < 9; c2++) { var last = 0, k = 0, rg = COLR(c2);
    for (var r2 = 0; r2 < 3; r2++) { var v = cells[r2 * 9 + c2]; if (!v) continue; if (v < rg[0] || v > rg[1] || v <= last) return false; last = v; k++; }
    if (k < 1) return false; }
  return true;
}
function coversOnce(list) { var seen = {}, n = 0; for (var i = 0; i < list.length; i++) { var a = nums(list[i]); for (var j = 0; j < a.length; j++) { if (seen[a[j]]) return false; seen[a[j]] = 1; n++; } } return n === 90; }
function hostSaid(t, test) { return LOG.filter(function (l) { return l && l.from === 'host' && l.p && l.p.t === t && (!test || test(l.p)); }); }
function queueHtml(host) { return host.$('claimQueue').innerHTML; }
function confirmDisabled(host) { var m = /<button class="btn win" data-act="confirm"[^>]*>/.exec(queueHtml(host)); return !!m && / disabled/.test(m[0]); }
/* drain() first: the rig only runs pending promise work after the next TIMER, by which time its clock
   has jumped, so a tap's request would otherwise reach the Worker seconds late in virtual time. */
async function callBalls(host, n) { for (var i = 0; i < n; i++) { host.nextBall(); await drain(); await advance(6000); } }
// Put these numbers at the front of the server's own order for the game, so the test knows what comes out.
function frontOfDraw(numbers) {
  var d = lastDraw(), rest = d.draw_order.slice(d.draw_index).filter(function (x) { return numbers.indexOf(x) < 0; });
  d.draw_order = d.draw_order.slice(0, d.draw_index).concat(numbers.filter(function (x) { return d.draw_order.slice(0, d.draw_index).indexOf(x) < 0; }), rest);
}


function ballsOn(id, all) { return DB.vp_bingo_draw_balls.filter(function (b) { return b.draw_id === id && (all || !b.withdrawn_at); }).sort(function (a, b) { return a.ordinal - b.ordinal; }); }
function drawRow(id) { return DB.vp_bingo_draws.filter(function (d) { return d.id === id; })[0]; }
async function W(path, body) { return worker(path, body || {}, {}, 'direct'); }
function ballAt(id, n) { return { draw_id: id, ordinal: n, number: 0 }; }

(async function () {
  print('3. the record of a failed ball cannot be forged');
  var D = (await W('/host/bingo/draw', { venue_id: VENUE })).body.draw_id;
  var r = await W('/host/bingo/ball', { draw_id: D, ordinal: 1 });
  check('CONTROL: a ball served normally leaves no outage record', r.status === 200 && drawRow(D).ball_asked_ordinal == null, [r.status, drawRow(D).ball_asked_ordinal]);
  await advance(6000);   // past the 4 second hold, so the next request really reaches the draw
  FAILBALL = true;
  r = await W('/host/bingo/ball', { draw_id: D, ordinal: 90 });
  check('ATTACK: a failing ball asked for at place 90 records nothing (only the next place counts)', r.status >= 500 && drawRow(D).ball_asked_ordinal == null, [r.status, drawRow(D).ball_asked_ordinal]);
  var f = await W('/host/bingo/fallback', { draw_id: D, number: 50, ordinal: 90, reason: 'forged' });
  var f2 = await W('/host/bingo/fallback', { draw_id: D, number: 50, ordinal: 2, reason: 'forged' });
  check('and unlocks nothing: neither place 90 nor the next place takes a tablet ball', f.status === 409 && f2.status === 409 && drawRow(D).mode === 'server' && ballsOn(D).length === 1, [f.status, f2.status, drawRow(D).mode]);
  /* Live, the staff check for a ball is inside the database call (vp_bingo_ball). When that call fails,
     nobody has checked the caller, so the failure record's own staff check is the only one. Modelled
     here: the draw path lets the caller through and the failure record's check refuses them. */
  var realStaff = requireStaff, staffCalls = 0;
  requireStaff = async function (env, uid, venueId) { if (++staffCalls === 1) return realStaff(env, uid, venueId); var e = new Error('Not authorised'); e.status = 403; throw e; };
  r = await W('/host/bingo/ball', { draw_id: D, ordinal: 2 });
  requireStaff = realStaff;
  check('ATTACK: a failing ball asked for by someone who is not staff at the venue records nothing', r.status >= 500 && staffCalls === 2 && drawRow(D).ball_asked_ordinal == null, [r.status, staffCalls, drawRow(D).ball_asked_ordinal]);
  FAILBALL = false;
  r = await W('/host/bingo/ball', { draw_id: D, ordinal: 2 });   // ball 2 is served...
  var r3 = await W('/host/bingo/ball', { draw_id: D, ordinal: 3 });   // ...and ball 3 asked for at once: the hold
  check('ATTACK: a ball asked for during the 4 second hold is answered "wait", and that is not an outage', r.status === 200 && r3.status === 429 && drawRow(D).ball_asked_ordinal == null, [r.status, r3.status, drawRow(D).ball_asked_ordinal]);
  f = await W('/host/bingo/fallback', { draw_id: D, number: 50, ordinal: 3, reason: 'hold' });
  check('so the tablet cannot take place 3 on the back of it', f.status === 409 && drawRow(D).mode === 'server', f.status);
  await advance(6000); FAILBALL = true;
  r = await W('/host/bingo/ball', { draw_id: D, ordinal: 3 });
  FAILBALL = false;
  check('CONTROL: a staff host whose ball for the next place FAILED is on the record, for exactly that place', drawRow(D).ball_asked_ordinal === 3, drawRow(D).ball_asked_ordinal);
  f = await W('/host/bingo/fallback', { draw_id: D, number: 50, ordinal: 4, reason: 'not this one' });
  check('a different place is still refused (the match is exact, not "at or below")', f.status === 409, f.status);
  var used = ballsOn(D).map(function (b) { return b.number; }), pick = 1; while (used.indexOf(pick) >= 0) pick++;
  f = await W('/host/bingo/fallback', { draw_id: D, number: pick, ordinal: 3, reason: 'ball failed' });
  check('CONTROL: the place it failed is taken from the tablet and the draw goes to the tablet', f.status === 200 && drawRow(D).mode === 'local' && ballsOn(D).length === 3, f.status);

  print('\n4. a slow server, asked directly');
  var S = (await W('/host/bingo/draw', { venue_id: VENUE })).body.draw_id;
  r = await W('/host/bingo/ball', { draw_id: S, ordinal: 1 });
  var serverBall = r.body.number, tabletBall = serverBall === 7 ? 8 : 7;
  f = await W('/host/bingo/fallback', { draw_id: S, number: tabletBall, ordinal: 1, reason: 'ball failed: timed out' });
  var all = ballsOn(S, true);
  check('the server ball the room never saw is VOID with its reason, the room\'s ball stands in its place, and the draw is the tablet\'s',
        f.status === 200 && ballsOn(S).length === 1 && ballsOn(S)[0].number === tabletBall && ballsOn(S)[0].source === 'local' &&
        all.some(function (b) { return b.number === serverBall && b.source === 'server' && b.withdrawn_at && /never seen by the room/.test(b.void_reason || ''); }) && drawRow(S).mode === 'local', all);
  var S2 = (await W('/host/bingo/draw', { venue_id: VENUE })).body.draw_id;
  r = await W('/host/bingo/ball', { draw_id: S2, ordinal: 1 });
  NOW += 31000;
  f = await W('/host/bingo/fallback', { draw_id: S2, number: r.body.number === 7 ? 8 : 7, ordinal: 1, reason: 'too late' });
  check('ATTACK: a ball the room has had half a minute to see is never undone', f.status === 409 && ballsOn(S2).length === 1 && ballsOn(S2)[0].source === 'server', f.status);
  print('   ...and a slow deal, both ways round');
  var T = (await W('/host/bingo/draw', { venue_id: VENUE, session_id: null })).body.draw_id;
  var dr = await W('/host/bingo/deal', { draw_id: T, hands: [{ pid: 'k1_slowann', did: 'device-slow-1', want: 1 }] });
  var tab = [{ cells: generateStrip()[0], card_no: 555, dealt_at: new Date(Date.now() - 2000).toISOString() }];
  dr = await W('/host/bingo/deal', { draw_id: T, hands: [{ pid: 'k1_slowann', did: 'device-slow-1', tablet: tab }] });
  var tk = ticketsOf(T, 'k1_slowann'), allT = ticketsOf(T, 'k1_slowann', true);
  check('server deal first, the tablet\'s later: the tablet ticket stands, the unseen server ticket is VOID with its reason',
        tk.length === 1 && tk[0].source === 'tablet' && allT.some(function (t) { return t.source === 'server' && t.voided_at && /never reached the phone/.test(t.void_reason || ''); }), allT);
  /* VP-DRAW-1.3 (28 Oct 2026): the voided server ticket and the tablet ticket can carry the SAME number
     (both random, 100 to 999). The record used to treat the tablet ticket as "already recorded" and drop
     it, so a BINGO on the ticket the player holds found nothing. Forced here on every run, not 1 in 900. */
  var TC = (await W('/host/bingo/draw', { venue_id: VENUE, session_id: null })).body.draw_id;
  await W('/host/bingo/deal', { draw_id: TC, hands: [{ pid: 'k1_samenum', did: 'device-same-1', want: 1 }] });
  var srvNo = ticketsOf(TC, 'k1_samenum')[0].card_no;
  var tabSame = [{ cells: generateStrip()[0], card_no: srvNo, dealt_at: new Date(Date.now() - 2000).toISOString() }];
  await W('/host/bingo/deal', { draw_id: TC, hands: [{ pid: 'k1_samenum', did: 'device-same-1', tablet: tabSame }] });
  var tkc = ticketsOf(TC, 'k1_samenum'), allc = ticketsOf(TC, 'k1_samenum', true);
  check('SAME NUMBER: a tablet ticket that shares its number with the voided server ticket is still recorded, and stands',
        tkc.length === 1 && tkc[0].source === 'tablet' && tkc[0].card_no === srvNo &&
        allc.some(function (t) { return t.source === 'server' && t.voided_at && t.card_no === srvNo; }), allc);
  await W('/host/bingo/deal', { draw_id: TC, hands: [{ pid: 'k1_samenum', did: 'device-same-1', tablet: tabSame }] });
  check('... and sending the same hand again records it once, not twice', ticketsOf(TC, 'k1_samenum', true).filter(function (t) { return t.source === 'tablet'; }).length === 1,
        ticketsOf(TC, 'k1_samenum', true));
  var T2 = (await W('/host/bingo/draw', { venue_id: VENUE })).body.draw_id;
  await W('/host/bingo/deal', { draw_id: T2, hands: [{ pid: 'k1_slowbob', did: 'device-slow-2', tablet: tab }] });
  await W('/host/bingo/deal', { draw_id: T2, hands: [{ pid: 'k1_slowbob', did: 'device-slow-2', want: 1 }] });
  tk = ticketsOf(T2, 'k1_slowbob');
  check('the tablet\'s first, the server\'s deal later: the server deals nothing over the ticket the phone holds', tk.length === 1 && tk[0].source === 'tablet', tk.map(function (t) { return t.source; }));
  DB.vp_bingo_draw_balls.push({ draw_id: T2, ordinal: 1, number: 5, source: 'server', withdrawn_at: null, drawn_at: new Date().toISOString() });
  dr = await W('/host/bingo/deal', { draw_id: T2, hands: [{ pid: 'k1_slowcat', did: 'device-slow-3', tablet: tab }] });
  check('ATTACK: once a ball is on the record, no tablet ticket is taken', dr.body.refused.indexOf('k1_slowcat') >= 0 && ticketsOf(T2, 'k1_slowcat', true).length === 0, dr.body);

  print('\n4. a slow server, with the real console and phone');
  var host = bootHost3(); await advance(50);
  var ann = bootPhone3('Ann'), bob = bootPhone3('Bob'); await advance(50);
  ann.$('nameIn').value = 'Ann'; ann.join(); bob.$('nameIn').value = 'Bob'; bob.join(); await advance(6000);
  host.$('prizeInput').value = 'Meat tray'; host.$('patternSel').value = 'one'; host.$('cardsSel').value = '1'; host.$('paidSel').value = '';
  host.openLobby(); await advance(9000);
  host.startGame(); await advance(3000);
  var G1 = lastDraw().id;
  var row = nums(ann.P.cards[0].cells[0]);
  frontOfDraw(row.slice(0, 4).concat([row[4] === 90 ? 89 : 90]));   // the server's 5th ball is NOT Ann's last number
  await callBalls(host, 4);
  SLOW['/host/bingo/ball'] = 6000;   // slow, not dead: the server answers after the console has given up
  var k = host.G.draw.length + 1;
  host.nextBall(); await drain(); await advance(5000);
  var tabletN = host.G.draw[host.G.draw.length - 1];
  check('the console gave up after four seconds and called ball 5 from the tablet', host.G.draw.length === 5 && host.G.drawMode === 'local', [host.G.draw, host.G.drawMode]);
  await advance(2000); SLOW = {};
  check('CONTROL: the server answered late and its own ball 5 landed on the record', ballsOn(G1, true).filter(function (b) { return b.ordinal === k && b.source === 'server'; }).length === 1);
  await advance(10000);
  var at5 = ballsOn(G1).filter(function (b) { return b.ordinal === k; })[0];
  /* The tablet draws at random, so about one night in 86 it calls the very number the server's unseen
     ball holds. Then nothing differs between what the room heard and the record: the server's ball
     stands, nothing is voided. Either way the record at place 5 must be the number the room heard. */
  var sameN = ballsOn(G1, true).some(function (b) { return b.ordinal === k && b.source === 'server' && b.number === tabletN; });
  check('then the tablet\'s ball 5, asked again, takes its place on the record and the server\'s is VOID with its reason',
        !!at5 && at5.number === tabletN && (sameN ? (at5.source === 'server' && !at5.withdrawn_at) :
        (at5.source === 'local' && ballsOn(G1, true).some(function (b) { return b.ordinal === k && b.source === 'server' && b.withdrawn_at && /never seen/.test(b.void_reason || ''); }))),
        ballsOn(G1, true).map(function (b) { return [b.ordinal, b.number, b.source, !!b.withdrawn_at]; }));
  // Make the room's ball 5 Ann's last number if it was not (the tablet drew at random): call on until her row is out.
  for (var guard = 0; guard < 85 && !row.every(function (n) { return host.G.called[n]; }); guard++) { host.nextBall(); await drain(); await advance(6000); }
  await advance(12000);
  ann.pressBingo(); await drain(); await advance(1500);
  var cl = lastClaim(ann.P.pid);
  check('a win on the balls the room heard is judged a win by the server, from its own record', !!cl && cl.verdict === 'win' && cl.decided_on === 'server', cl);
  host.hostConfirm(0); await advance(1000);
  check('and the host\'s Confirm is on the record (not refused with 409)', lastClaim(ann.P.pid).status === 'confirmed', lastClaim(ann.P.pid));

  print('\n5. a game that is over is over on the record');
  host.finishGame(); await advance(1000);
  check('Finish game finishes the draw on the server (nothing set by hand)', !!drawRow(G1).finished_at, drawRow(G1));
  f = await W('/host/bingo/fallback', { draw_id: G1, number: 33, ordinal: host.G.draw.length + 1, reason: 'after' });
  dr = await W('/host/bingo/deal', { draw_id: G1, hands: [{ pid: bob.P.pid, did: bob.dom.localStorage.getItem('vpDeviceId'), want: 3 }] });
  check('and a finished draw takes no ball and deals no ticket', f.status === 409 && dr.status === 409, [f.status, dr.status]);
  var deals0 = CALLS.filter(function (c) { return c === '/host/bingo/deal'; }).length;
  var cat = bootPhone3('Cat'); await advance(50); cat.$('nameIn').value = 'Cat'; cat.join(); await advance(8000);
  check('a phone arriving after Finish game is not dealt (the server would refuse), and the console is not stopped',
        CALLS.filter(function (c) { return c === '/host/bingo/deal'; }).length === deals0 && !host.G.halt, [CALLS.filter(function (c) { return c === '/host/bingo/deal'; }).length - deals0, host.G.halt]);
  host.newGame(); await advance(4000);
  var G2 = lastDraw().id;
  var fin0 = CALLS.filter(function (c) { return c === '/host/bingo/finish'; }).length;
  host.endGame(); await advance(3000);
  /* End game also closes the session, which finishes the draw on its own. The console asks for the
     draw itself as well, so a session close that never lands still leaves the draw finished. */
  check('End game finishes the next game\'s draw too, and the console asked for it itself', G2 !== G1 && !!drawRow(G2).finished_at &&
        CALLS.filter(function (c) { return c === '/host/bingo/finish'; }).length === fin0 + 1, [drawRow(G2).finished_at, CALLS.filter(function (c) { return c === '/host/bingo/finish'; }).length - fin0]);
  var sid = openSession().body.session_id;
  var other = (await W('/host/bingo/draw', { venue_id: VENUE, session_id: sid })).body.draw_id;
  var newer = (await W('/host/bingo/draw', { venue_id: VENUE, session_id: sid })).body.draw_id;
  check('a new game finishes any earlier draw at the venue left open', !!drawRow(other).finished_at && !drawRow(newer).finished_at);
  await W('/session/close', { session_id: sid });
  check('and closing the session finishes its draws', !!drawRow(newer).finished_at, drawRow(newer));

  /* 6 to 9 (20 Oct 2026): after the first ball the tablet NEVER deals. A phone whose server deal has not
     answered waits for the server, asked again until it answers, says "Getting your ticket", and the host
     sees it waiting. Before the first ball a slow server is given 15 seconds, not 8. A win checked on the
     tablet that the server cannot confirm is not reported to the host as a wrong winner. */
  function toastsFor(ms) { var seen = []; return (async function () { for (var t = 0; t < ms; t += 250) { var s = host.$('greetToast').textContent; if (s && seen.indexOf(s) < 0) seen.push(s); await advance(250); } return seen; })(); }
  async function lateJoin(name) {
    var ph = bootPhone3(name); await advance(50); ph.$('nameIn').value = name; ph.join();
    for (var w = 0; w < 80 && !host.G.dealSince; w++) await advance(250);   // until the console has asked the server to deal it
    return ph;
  }
  function tabletTickets(drawId) { return DB.vp_bingo_tickets.filter(function (t) { return t.draw_id === drawId && t.source === 'tablet'; }); }

  print('\n6. a phone joining after the first ball, with the server slow: it waits for the server, never a tablet ticket');
  host.$('cardsSel').value = '1'; host.$('paidSel').value = '';
  host.openLobby(); await advance(9000);
  host.startGame(); await advance(3000);
  var G6 = lastDraw().id;
  check('CONTROL: the opening hands came from the server', host.G.dealMode === 'server' && [ann, bob].every(function (ph) { return phoneMatchesRecord(ph, G6); }));
  await callBalls(host, 2);
  SLOW['/host/bingo/deal'] = 20000;   // slow, not lost: the Worker deals 20 s after each ask, long after the console stopped listening
  var dee = await lateJoin('Dee');
  check('CONTROL: the console asked the server to deal the late phone', !!host.G.dealSince && host.G.idx === 1, [host.G.dealSince, host.G.idx]);
  await advance(6000);
  host.nextBall(); await drain(); await advance(11000);   // 17 s in: past the 15 s budget, when a tablet would stand in before ball 1
  check('17 seconds with no answer and a ball called meanwhile: the tablet dealt that phone NOTHING, and the game went on',
        dee.P.cards.length === 0 && !(host.G.players[dee.P.pid].cards || []).length && host.G.dealMode === 'server' && tabletTickets(G6).length === 0 && host.G.draw.length === 3,
        { phone: dee.P.cards.length, console: (host.G.players[dee.P.pid].cards || []).length, mode: host.G.dealMode, tablet: tabletTickets(G6).length, balls: host.G.draw.length });
  check('the phone says it is getting its ticket, not a dead screen', /Getting your ticket/.test(dee.$('waitNote').innerHTML), dee.$('waitNote').innerHTML);
  check('the host sees that phone waiting for its ticket, on its chip and in the coach line',
        /Dee <span class="pget">getting ticket/.test(host.$('playerList').innerHTML) && /1 phone is still getting a ticket/.test(host.$('coach').innerHTML),
        [host.$('playerList').innerHTML.slice(0, 300), host.$('coach').innerHTML]);
  await advance(4000); SLOW = {};
  await advance(12000);
  var deeRec = ticketsOf(G6, dee.P.pid, true).filter(function (t) { return t.dealt_at; });
  check('when the server answers, the phone gets the SERVER\'s ticket, exactly the one on the record (none voided), dealt after the first ball',
        phoneMatchesRecord(dee, G6) && deeRec.length === 1 && deeRec[0].source === 'server' && !deeRec[0].voided_at && deeRec[0].balls_at_deal >= 2,
        deeRec.map(function (t) { return [t.source, t.balls_at_deal, !!t.voided_at]; }));
  check('and the waiting message and chip are gone', !/getting ticket/.test(host.$('playerList').innerHTML) && !/still getting a ticket/.test(host.$('coach').innerHTML) && dee.P.dealWait === false,
        [host.$('playerList').innerHTML.slice(0, 200), host.$('coach').innerHTML]);
  frontOfDraw(nums(dee.P.cards[0].cells[0]));
  await callBalls(host, 5);
  dee.pressBingo(); await drain(); await advance(1500);
  var cl6 = lastClaim(dee.P.pid);
  check('her win is judged by the server, on its own ticket', !!cl6 && cl6.verdict === 'win' && cl6.decided_on === 'server' && cl6.card_no === dee.P.cards[0].cardNo, cl6);
  host.hostConfirm(0); await advance(1000);
  check('and the host\'s Confirm is on the record (the failure this fixes: it was refused with 409)', lastClaim(dee.P.pid).status === 'confirmed', lastClaim(dee.P.pid));
  host.finishGame(); await advance(300); host.endGame(); await advance(3000);

  print('\n7. a game the tablet dealt before the first ball: after it, the server deals, never the tablet');
  host.openLobby(); await advance(9000);
  SLOW['/host/bingo/deal'] = DEAD;
  host.startGame(); await advance(17000);
  var G7 = lastDraw().id;
  check('CONTROL: with no answer in 15 seconds the tablet dealt the opening hands, before ball 1',
        host.G.dealMode === 'tablet' && [ann, bob, dee].every(function (ph) { return ph.P.cards.length === 1 && host.G.players[ph.P.pid].cards[0].src === 'tablet'; }),
        { mode: host.G.dealMode, cards: [ann, bob, dee].map(function (ph) { return ph.P.cards.length; }) });
  host.nextBall(); await drain(); await advance(6000);
  var eve = await lateJoin('Eve');
  await advance(17000);
  check('a phone joining after ball 1 is dealt nothing by the tablet, though the tablet dealt this game, and is told its ticket is coming',
        eve.P.cards.length === 0 && !(host.G.players[eve.P.pid].cards || []).length && /Getting your ticket/.test(eve.$('waitNote').innerHTML),
        { phone: eve.P.cards.length, console: host.G.players[eve.P.pid].cards, note: eve.$('waitNote').innerHTML });
  SLOW = {}; await advance(12000);   // the try in flight is given up on (at most 10 s), then the next is answered
  var eveRec = ticketsOf(G7, eve.P.pid);
  check('the server deals it when it answers, and the phone holds exactly the record', phoneMatchesRecord(eve, G7) && eveRec[0].source === 'server' && eveRec[0].balls_at_deal === 1,
        eveRec.map(function (t) { return [t.source, t.balls_at_deal]; }));
  await advance(16000);   // the tablet's opening tickets are offered to the record, and refused: a ball is out
  var annTab = host.G.players[ann.P.pid].cards[0];
  check('CONTROL: the tablet\'s opening tickets were refused by the record (a ball was out)', annTab.src === 'tablet' && annTab.rec === 'refused' && tabletTickets(G7).length === 0, [annTab.src, annTab.rec]);
  // A second ticket each, mid-game (the free-night count is the lever here): it comes from the server.
  FORCE_NO = annTab.cardNo;   // the server's first draw for the top-up is EXACTLY the number she holds (the 1-in-900 case, forced)
  host.G.defaultCards = 2; host.dealSoon(0); await advance(3000);
  var forcedUsed = FORCED_N; FORCE_NO = null;
  var annRec = ticketsOf(G7, ann.P.pid);
  check('a top-up after ball 1 on a hand the tablet dealt: the server deals the one extra, and the tablet ticket she holds stays put',
        ann.P.cards.length === 2 && ann.P.cards[0].cardNo === annTab.cardNo && annRec.length === 1 && annRec[0].source === 'server' && ann.P.cards[1].cardNo === annRec[0].card_no &&
        tabletTickets(G7).length === 0 && Object.keys(host.G.players).every(function (pid) { return (host.G.players[pid].cards || []).slice(1).every(function (c) { return c.src === 'server'; }); }),
        { phone: ann.P.cards.map(function (c) { return c.cardNo; }), rec: annRec.map(function (t) { return [t.source, t.card_no]; }), tablet: annTab.cardNo });

  check('CONTROL: the forced number really was the server\'s first draw for the top-up, and the number she holds is not on the new server ticket',
        forcedUsed === 1 && annRec.length === 1 && annRec[0].card_no !== annTab.cardNo, { forced: forcedUsed, held: annTab.cardNo, rec: annRec.map(function (t) { return t.card_no; }) });
  check('nobody else lost the tablet ticket they hold either, and no phone holds two tickets with one number',
        [ann, bob, dee].every(function (ph) { var c = host.G.players[ph.P.pid].cards, ns = c.map(function (x) { return x.cardNo; }); return c[0].src === 'tablet' && ph.P.cards[0].cardNo === c[0].cardNo && ns.every(function (n, i) { return ns.indexOf(n) === i; }); }),
        [ann, bob, dee].map(function (ph) { return host.G.players[ph.P.pid].cards.map(function (x) { return [x.src, x.cardNo]; }); }));

  print('\n8. a win checked on the tablet that the server cannot confirm: the host is told plainly');
  frontOfDraw(nums(annTab.card[0]));
  await callBalls(host, 5);
  ann.pressBingo(); await drain(); await advance(1500);
  check('CONTROL: her BINGO on the tablet ticket is checked on this tablet (the record does not hold it)', host.G.claims.length === 1 && host.G.claims[0].by === 'tablet' && host.G.claims[0].valid === true,
        host.G.claims.map(function (c) { return [c.by, c.valid]; }));
  host.hostConfirm(0);
  var said = await toastsFor(3000);
  var cl8 = lastClaim(ann.P.pid);
  check('the server will not confirm it, and the host is told it was checked on this tablet and noted, not that the winner was wrong',
        said.some(function (t) { return t === 'That win was checked on this tablet and the server could not confirm it, so the claim is noted on the record as unconfirmed.'; }) &&
        !said.some(function (t) { return /its own check says it is not one/.test(t); }), said);
  check('and the claim stays on the record, unconfirmed, with the tablet\'s check', !!cl8 && cl8.status === 'pending' && cl8.decided_on === 'tablet' && cl8.tablet_verdict === 'win', cl8);
  host.finishGame(); await advance(300); host.endGame(); await advance(3000);
  host.G.defaultCards = 1;

  print('\n9. before the first ball, a server slower than the old 8 seconds is waited for, not replaced');
  host.$('cardsSel').value = '1';
  host.openLobby(); await advance(9000);
  SLOW['/host/bingo/deal'] = 9000;   // every answer takes 9 s
  host.startGame(); await advance(6500);
  check('Start calling waits, and the console says why and for how long', host.$('nextBtn').textContent === 'Dealing tickets...' && /waits up to 15 seconds/.test(host.$('coach').innerHTML) &&
        host.G.dealMode === 'server' && [ann, bob, dee, eve].every(function (ph) { return ph.P.cards.length === 0; }),
        { btn: host.$('nextBtn').textContent, coach: host.$('coach').innerHTML, mode: host.G.dealMode });
  await advance(9500);
  var G9 = lastDraw().id;
  check('the slow server\'s tickets arrive inside the budget: every phone holds the record, and the tablet dealt nothing',
        host.G.dealMode === 'server' && [ann, bob, dee, eve].every(function (ph) { return phoneMatchesRecord(ph, G9); }) && tabletTickets(G9).length === 0 && host.$('nextBtn').textContent === 'Start calling',
        { mode: host.G.dealMode, ok: [ann, bob, dee, eve].map(function (ph) { return phoneMatchesRecord(ph, G9); }), btn: host.$('nextBtn').textContent });
  SLOW = {};
  host.endGame(); await advance(3000);

  print('\n9. the console\'s held ticket numbers (Jobs 798.B), straight at the Worker');
  var TH = (await W('/host/bingo/draw', { venue_id: VENUE, session_id: null })).body.draw_id;
  FORCE_NO = 543; FORCED_N = 0;
  dr = await W('/host/bingo/deal', { draw_id: TH, hands: [{ pid: 'k9_heldann', did: 'device-held-1', want: 1, held: [543] }] });
  var hk = ticketsOf(TH, 'k9_heldann'); FORCE_NO = null;
  check('a number the phone says it holds is never dealt to it: the draw that landed on it is rolled again', dr.status === 200 && hk.length === 1 && hk[0].card_no !== 543 && FORCED_N === 1, [dr.status, hk.map(function (t) { return t.card_no; }), FORCED_N]);
  var junk = [null, 'x', '543', 543.5, -5, 0, 99, 100000, 1e12, NaN, Infinity, {}, [], [543], true, 4294967296];
  var big = []; for (var q = 0; q < 5000; q++) big.push(100 + (q % 900));
  var junkCases = [junk, 'not a list', 7, {}, null, big, [].concat(junk, junk, junk, junk, junk, junk), undefined];
  var allOk = true, seenJunk = [];
  for (var jc = 0; jc < junkCases.length; jc++) {
    var jd = await W('/host/bingo/deal', { draw_id: TH, hands: [{ pid: 'k9_junk' + jc, did: 'device-junk-' + jc, want: 1, held: junkCases[jc] }] });
    var jt = ticketsOf(TH, 'k9_junk' + jc);
    if (!(jd.status === 200 && jt.length === 1 && jd.body.hands['k9_junk' + jc].length === 1)) { allOk = false; seenJunk.push([jc, jd.status]); }
  }
  check('ATTACK: junk in held (not a list, strings, floats, negatives, out of range, nested, thousands of entries, oversized) never fails the deal and the phone still gets its ticket', allOk, seenJunk);
  var od = await W('/host/bingo/deal', { draw_id: TH, hands: [{ pid: 'k9_old', did: 'device-held-old', want: 2 }] });
  check('an old console (no held at all) is dealt exactly as before', od.status === 200 && ticketsOf(TH, 'k9_old').length === 2, [od.status, ticketsOf(TH, 'k9_old').length]);
  var cap = []; for (var q2 = 100; q2 < 125; q2++) cap.push(q2);
  var tabs = [{ cells: generateStrip()[0], card_no: 611, dealt_at: new Date(Date.now() - 2000).toISOString() }];
  await W('/host/bingo/deal', { draw_id: TH, hands: [{ pid: 'k9_rec', did: 'device-held-rec', tablet: tabs }] });
  FORCE_NO = 611; FORCED_N = 0;
  await W('/host/bingo/deal', { draw_id: TH, hands: [{ pid: 'k9_rec', did: 'device-held-rec', want: 2 }] });
  FORCE_NO = null;
  var recT = ticketsOf(TH, 'k9_rec');
  check('a tablet ticket the record already holds for the phone is never matched by a new server ticket either', recT.length === 2 && recT.filter(function (t) { return t.card_no === 611; }).length === 1, recT.map(function (t) { return [t.source, t.card_no]; }));
  var TK = (await W('/host/bingo/draw', { venue_id: VENUE, session_id: null })).body.draw_id;   // its own draw: no earlier ticket can already hold 124
  FORCE_NO = 124; FORCED_N = 0;
  var cd = await W('/host/bingo/deal', { draw_id: TK, hands: [{ pid: 'k9_cap', did: 'device-held-cap', want: 1, held: cap }] });
  FORCE_NO = null;
  check('only the first 24 held numbers are read (a phone holds 24 tickets at most); a 25th is ignored, never an error', cd.status === 200 && ticketsOf(TK, 'k9_cap').length === 1 && ticketsOf(TK, 'k9_cap')[0].card_no === 124, [cd.status, ticketsOf(TK, 'k9_cap').map(function (t) { return t.card_no; })]);
  // held is per phone: a list sent for one phone does not narrow the draw for the phone after it in the same request.
  var TP = (await W('/host/bingo/draw', { venue_id: VENUE, session_id: null })).body.draw_id;
  FORCE_NO = 300; FORCED_N = 0;
  var pd = await W('/host/bingo/deal', { draw_id: TP, hands: [{ pid: 'k9_pa', did: 'device-held-pa', want: 0, held: [300] }, { pid: 'k9_pb', did: 'device-held-pb', want: 1 }] });
  FORCE_NO = null;
  check('held belongs to its own phone: the next phone in the same request may be dealt that number (it is not a number the second phone holds)', pd.status === 200 && ticketsOf(TP, 'k9_pb').length === 1 && ticketsOf(TP, 'k9_pb')[0].card_no === 300, [pd.status, ticketsOf(TP, 'k9_pb').map(function (t) { return t.card_no; })]);
  // A live server ticket the phone never saw, with the number of the ticket the phone holds: voided and dealt afresh.
  var TS = (await W('/host/bingo/draw', { venue_id: VENUE, session_id: null })).body.draw_id;
  FORCE_NO = 777; FORCED_N = 0;
  await W('/host/bingo/deal', { draw_id: TS, hands: [{ pid: 'k9_unseen', did: 'device-held-un', want: 1 }] });
  FORCE_NO = null;
  var sBefore = ticketsOf(TS, 'k9_unseen')[0];
  var ud = await W('/host/bingo/deal', { draw_id: TS, hands: [{ pid: 'k9_unseen', did: 'device-held-un', want: 1, held: [777] }] });
  var sLive = ticketsOf(TS, 'k9_unseen'), sAll = ticketsOf(TS, 'k9_unseen', true);
  check('a live server ticket the phone never saw that carries the number of a ticket it holds is voided and replaced, never kept beside it',
        sBefore.card_no === 777 && ud.status === 200 && sLive.length === 1 && sLive[0].card_no !== 777 && sAll.some(function (t) { return t.id === sBefore.id && t.voided_at; }), [sBefore.card_no, ud.status, sLive.map(function (t) { return t.card_no; }), sAll.length]);

  print('\n' + PASS + ' of ' + (PASS + FAILN) + ' checks passed');
  if (FAILN) throw new Error(FAILN + ' VP-DRAW-1.1 checks failed');
})().catch(function (e) { print('CRASH ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
