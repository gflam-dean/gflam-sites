/* THE SERVER DEALS THE BINGO TICKETS AND DECIDES THE BINGO (Dean, 19 Oct 2026: "Lets go the server").

   Until 19 Oct 2026 the console on the host's tablet made every phone ticket and checked every
   BINGO against its own copy. Now the game Worker deals each phone's tickets into its own table
   (/host/bingo/deal, migration 104), the console only carries them to the phones, and a BINGO is
   decided by the Worker from its own ticket and its own record of the balls (/host/bingo/claim).
   The night must still survive the Worker going quiet: a slow answer is waited for, a dead one
   hands that game's deal (or that claim's check) to the tablet, labelled, and the record is filled
   in when the Worker is back.

   This RUNS it, end to end: the REAL bingo console (app/index.html) and REAL phone pages
   (play.html) on one channel (tools/rig-bingo-room.js), against the REAL game Worker handlers
   (tools/rig-game-worker.js: /host/bingo/draw, ball, fallback, seat, deal, claim, claim/resolve,
   /join and friends) over a fake database. Only the network and the database are fakes; the one
   database function it stands in for is vp_bingo_next_ball (migration 70), which the rig's
   PostgREST cannot run.

   Run from the repo root:  jsc tools/test-bingo-server-tickets.js */
load('tools/rig-game-worker.js');
load('tools/rig-bingo-room.js');
var PASS = 0, FAILN = 0;
function check(name, cond, saw) {
  if (cond) { PASS++; print('  ok   ' + name); }
  else { FAILN++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + JSON.stringify(saw).slice(0, 400) : '')); }
}
/* A random source that mixes every bit (the rig's LCG has weak low bits, and randInt reads them). */
globalThis.crypto.getRandomValues = function (b) { for (var i = 0; i < b.length; i++) b[i] = (b instanceof Uint32Array) ? Math.floor(Math.random() * 4294967296) : Math.floor(Math.random() * 256); return b; };

/* ---- one clock for both rigs ---- */
Date = function (v) { return arguments.length ? new _D(v) : new _D(NOWMS + NOW); };
Date.now = function () { return NOWMS + NOW; }; Date.parse = _D.parse; Date.UTC = _D.UTC; Date.prototype = _D.prototype;
// The real Worker awaits many times per request. Give every tick enough turns that a request finishes at the
// virtual moment it was made, not at the next timer (a ball stamped late reads as the Worker's 4 second hold).
drain = async function () { for (var r = 0; r < 12; r++) { for (var i = 0; i < 400; i++) await Promise.resolve(); pump(); } };
sha256Hex = async function (s) { return 'h-' + s; };
readJson = async function (req) { return (req && req._body) || {}; };

/* ---- the database: the rig's PostgREST, plus table defaults and vp_bingo_next_ball ---- */
var _rigFetch = fetch, FAILDEAL = false;
fetch = async function (url, opts) {
  var u = String(url), m = String((opts && opts.method) || 'GET').toUpperCase();
  if (m === 'POST' && /\/rest\/v1\/rpc\/vp_bingo_next_ball/.test(u)) {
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
       vp_game_reports: [], vp_gaming_declarations: [], vp_bingo_draws: [], vp_bingo_draw_balls: [], vp_bingo_tickets: [], vp_bingo_claims: [], vp_bingo_patterns: [] };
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
    if (p === '/host/bingo/patterns') return await handleBingoPatternsList(req, ENV, json);
    if (p === '/host/bingo/patterns/save') return await handleBingoPatternSave(req, ENV, json);
    if (p === '/host/bingo/patterns/delete') return await handleBingoPatternDelete(req, ENV, json);
    return { status: 404, body: { error: 'not routed: ' + p } };
  } catch (e) { return { status: (e && e.status) || 500, body: { error: String(e && e.message) } }; }
}
/* A SLOW route answers after that many ms. Past the caller's own timeout it is an outage: the
   console's request is aborted, as vp-session.js gameApiCall aborts it, and the Worker never sees it. */
var SLOW = {}, DEAD = 1e9;
/* A LATE route is what a busy night really does (16 Nov 2026): the Worker DOES the work, that many ms after it was
   asked, whether or not the console is still listening. The console's own timeout decides only whether it hears it. */
var LATE = {};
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
        if (LATE[path]) fSetTimeout(function () { worker(path, body, {}, 'host').then(function (r) { if (!done) { done = true; res({ status: r.status, json: r.body }); } }); }, LATE[path]);
        else if (slow < DEAD) fSetTimeout(function () { if (done) return; worker(path, body, {}, 'host').then(function (r) { if (!done) { done = true; res({ status: r.status, json: r.body }); } }); }, slow);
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
    "hostConfirm", "hostReject", "keepPlaying", "finishGame", "dealSoon", "checkPattern", "renderClaimQueue", "showToast", "loadCustomPatterns", "CUSTOM"]);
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

(async function () {
  print('the server deals and judges: the generator and the rule');
  (function () {
    var bad = 0;
    for (var i = 0; i < 300; i++) { var s = generateStrip(); if (!(s.length === 6 && s.every(goodTicket) && coversOnce(s))) bad++; }
    check('300 strips from the server: every ticket a valid housie ticket, every strip 1 to 90 exactly once', bad === 0, bad + ' bad');
    // The tablet's claim rule, from the shipped /app/vp-draw.js the console loads, against the server's rule, on the same tickets.
    var box = {}; (new Function('window', 'crypto', readFile('venueplay/app/vp-draw.js')))(box, globalThis.crypto);
    var G = { called: {}, pattern: 'one' };
    var consoleCheck = function (card) { return box.VPDraw.cardWins(card, G.called, G.pattern); }, disagree = [], wins = 0;
    ['one', 'two', 'full', 'top', 'middle', 'bottom', 'corners'].forEach(function (pat) {
      for (var k = 0; k < 400; k++) {
        var t = generateStrip()[k % 6], set = new Set(), take = 10 + Math.floor(Math.random() * 70);
        G.called = {}; G.pattern = pat;
        var pool = []; for (var n = 1; n <= 90; n++) pool.push(n);
        // half the time, make sure the ticket's own rows are in the called set, so wins are common
        if (k % 2) nums(t).forEach(function (v) { if (Math.random() < 0.85) { set.add(v); G.called[v] = true; } });
        for (var z = 0; z < take; z++) { var v2 = pool[Math.floor(Math.random() * pool.length)]; set.add(v2); G.called[v2] = true; }
        var s1 = bingoTicketWins(t, set, pat).win, s2 = !!consoleCheck(rows3(t));
        if (s1) wins++;
        if (s1 !== s2 && disagree.length < 3) disagree.push({ pat: pat, t: t, server: s1, console: s2 });
      }
    });
    check('the server and the console agree on all seven patterns over 2,800 tickets (and wins are not rare: ' + wins + ')', !disagree.length && wins > 400, disagree);
  })();

  var host = bootHost3(); await advance(50);
  var ann = bootPhone3('Ann'), bob = bootPhone3('Bob'), cat = bootPhone3('Cat');
  var stranger = bootPhone3('Stranger'); stranger.sb.fetch = function () { return Promise.reject(new Error('off-site')); };
  await advance(50);
  [[ann, 'Ann'], [bob, 'Bob'], [cat, 'Cat'], [stranger, 'Dazza']].forEach(function (x) { x[0].$('nameIn').value = x[1]; x[0].join(); });
  await advance(6000);
  var phones = [ann, bob, cat];

  print('GAME ONE: three tickets each, dealt by the server');
  host.$('prizeInput').value = 'Meat tray'; host.$('patternSel').value = 'one'; host.$('cardsSel').value = '3'; host.$('paidSel').value = '';
  host.openLobby(); await advance(9000);
  host.startGame(); await advance(3000);
  var D1 = lastDraw().id;
  check('the server opened a draw and dealt every phone three tickets on it',
        phones.every(function (ph) { return ticketsOf(D1, ph.P.pid).length === 3 && ticketsOf(D1, ph.P.pid).every(function (t) { return t.source === 'server'; }); }),
        phones.map(function (ph) { return ticketsOf(D1, ph.P.pid).length; }));
  check('each phone shows exactly the server\'s tickets: the same numbers, the same cells', phones.every(function (ph) { return phoneMatchesRecord(ph, D1); }),
        phones.map(function (ph) { return [ph.P.cards.length, ph.P.cards[0] && ph.P.cards[0].cardNo]; }));
  check('the tablet made none of them: nothing on the record is the tablet\'s, and the console\'s copies say server',
        DB.vp_bingo_tickets.filter(function (t) { return t.source === 'tablet'; }).length === 0 &&
        phones.every(function (ph) { return host.G.players[ph.P.pid].cards.every(function (c) { return c.src === 'server'; }); }));
  check('a hand is three pages of one strip, and that strip holds 1 to 90 exactly once',
        phones.every(function (ph) { var all = ticketsOf(D1, ph.P.pid, true); return all.length === 6 && all.every(function (t) { return t.book === 0; }) && coversOnce(all.map(function (t) { return t.cells; })); }));
  var nos = DB.vp_bingo_tickets.filter(function (t) { return t.draw_id === D1 && t.card_no != null; }).map(function (t) { return t.card_no; });
  check('every ticket number in the game is different, so "ticket 437" names one ticket', nos.length === 9 && nos.every(function (n, i) { return nos.indexOf(n) === i; }), nos);
  var undealt = DB.vp_bingo_tickets.filter(function (t) { return t.draw_id === D1 && !t.dealt_at; });
  var sentCells = hostSaid('cards').map(function (l) { return JSON.stringify(l.p.cards.map(function (c) { return c.cells; })); }).join('|');
  check('the pages nobody was dealt never left the server', undealt.length === 9 && undealt.every(function (t) { return sentCells.indexOf(JSON.stringify(rows3(t.cells))) < 0; }), undealt.length);
  check('the stranger with no server identity was dealt nothing, by the server or the tablet',
        stranger.P.cards.length === 0 && DB.vp_bingo_tickets.filter(function (t) { return t.pid === stranger.P.pid; }).length === 0);

  // The server's order is shuffled; put Ann's first ticket's top row at the front of it.
  var annTop = nums(ann.P.cards[0].cells[0]), annMid = nums(ann.P.cards[0].cells[1]);
  frontOfDraw(annTop.concat(annMid));
  await callBalls(host, 5);
  check('the five balls came from the server\'s order, on its record as server balls',
        JSON.stringify(host.G.draw) === JSON.stringify(annTop) && DB.vp_bingo_draw_balls.filter(function (b) { return b.draw_id === D1 && b.source === 'server'; }).length === 5,
        host.G.draw);

  print('a rigged ticket: the tablet\'s copy and the phone both edited to show a line that is not on the server\'s ticket');
  var catCard = [annTop.slice(0, 5).concat([0, 0, 0, 0]), [0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0]];
  host.G.players[cat.P.pid].cards[0].card = catCard; cat.P.cards[0].cells = catCard;
  SLOW['/host/bingo/claim'] = 1500;
  cat.pressBingo(); await drain(); await advance(600);
  check('the claim shows at once, says the server is checking, and Confirm is greyed out', /Cat/.test(queueHtml(host)) && /Checking with venueplay/.test(queueHtml(host)) && confirmDisabled(host),
        queueHtml(host).slice(0, 200));
  var drawn = host.G.draw.length; host.nextBall(); await advance(100);
  check('and no ball can be called past it', host.G.draw.length === drawn);
  await advance(2000);
  check('the SERVER\'s verdict overrules the tablet: not a win, off the queue', !/Cat/.test(queueHtml(host)) && host.G.claims.length === 0, queueHtml(host).slice(0, 200));
  check('her phone is released, told not yet', cat.P.claimPending === false && /not yet/i.test(cat.$('pMsg').innerHTML), cat.$('pMsg').innerHTML);
  check('and the false claim is on the record: not a win, rejected', !!lastClaim(cat.P.pid) && lastClaim(cat.P.pid).verdict === 'not_yet' && lastClaim(cat.P.pid).status === 'rejected', lastClaim(cat.P.pid));
  SLOW = {};

  print('a phone that lies about the numbers called');
  var bobRows = nums(bob.P.cards[0].cells[0]);
  bob.P.called = bob.P.called.concat(bobRows);
  var pendingBefore = hostSaid('claim_pending').length;
  SLOW['/host/bingo/claim'] = 1500;
  bob.pressBingo(); await drain(); await advance(300);
  var drawn2 = host.G.draw.length; host.nextBall(); await advance(100);
  check('while the server checks it, out of sight, no ball can be called past it', host.G.draw.length === drawn2, host.G.draw.length - drawn2);
  await advance(2500); SLOW = {};
  check('the server says not yet, and the room never sees it: no claim card, nothing on the TV', host.G.claims.length === 0 && hostSaid('claim_pending').length === pendingBefore && bob.P.claimPending === false,
        { claims: host.G.claims.length, pending: hostSaid('claim_pending').length - pendingBefore, phone: bob.P.claimPending });
  check('and it is on the record as not a win, on the five balls actually out', !!lastClaim(bob.P.pid) && lastClaim(bob.P.pid).verdict === 'not_yet' && lastClaim(bob.P.pid).balls === 5, lastClaim(bob.P.pid));

  print('a real win');
  await advance(2500);
  ann.pressBingo(); await drain(); await advance(800);
  var annClaim = lastClaim(ann.P.pid);
  check('Ann\'s BINGO is decided by the server: a win, on its ticket, on five balls', !!annClaim && annClaim.verdict === 'win' && annClaim.balls === 5 && annClaim.card_no === ann.P.cards[0].cardNo && annClaim.decided_on === 'server', annClaim);
  check('the host is told the server checked it, and Confirm is live', /checked by venueplay/.test(queueHtml(host)) && !confirmDisabled(host), queueHtml(host).slice(0, 300));
  host.hostConfirm(0); await advance(500);
  check('the host\'s Confirm goes on the record', lastClaim(ann.P.pid).status === 'confirmed' && !!lastClaim(ann.P.pid).resolved_at, lastClaim(ann.P.pid));
  host.$('nextPatternSel').value = 'two'; host.$('nextPrizeIn').value = '$50'; host.keepPlaying(); await advance(300);

  print('the server goes quiet while Ann claims two lines');
  await callBalls(host, 5);
  SLOW['/host/bingo/claim'] = DEAD; SLOW['/host/bingo/claim/resolve'] = DEAD;
  ann.pressBingo(); await drain(); await advance(1000);
  check('for the first seconds the host is told it is being checked, and cannot confirm', /Checking with venueplay/.test(queueHtml(host)) && confirmDisabled(host));
  await advance(3500);
  check('after four seconds the TABLET\'s check stands in, says so, and Confirm comes back', /Valid on this tablet/.test(queueHtml(host)) && /venueplay could not check this one/.test(queueHtml(host)) && !confirmDisabled(host),
        queueHtml(host).slice(0, 400));
  var before = claimsFor(ann.P.pid).length;
  host.hostConfirm(0); await advance(500);
  check('the host confirms; with the server down nothing is on its record yet', claimsFor(ann.P.pid).length === before && (host.G.claimLog || []).length === 1, (host.G.claimLog || []).length);
  SLOW = {};
  await advance(20000);
  var late = lastClaim(ann.P.pid);
  check('when it is back, the claim goes on the record: decided on the tablet, the server\'s own check agrees, confirmed',
        claimsFor(ann.P.pid).length === before + 1 && late.decided_on === 'tablet' && late.tablet_verdict === 'win' && late.verdict === 'win' && late.status === 'confirmed' && late.pattern === 'two',
        late);
  host.finishGame(); await advance(300);
  print('New game, same night, the server slow to deal');
  var oldNos = ann.P.cards.map(function (c) { return c.cardNo; }).join(',');
  SLOW['/host/bingo/deal'] = 2000;
  host.newGame(); await advance(400);
  check('the phones put last game\'s tickets away at once and say the new ones are on the way',
        phones.every(function (ph) { return ph.P.cards.length === 0; }) && /on the way/.test(ann.$('waitNote').innerHTML), { cards: phones.map(function (ph) { return ph.P.cards.length; }), note: ann.$('waitNote').innerHTML });
  await advance(3000);
  var DN = lastDraw().id;
  check('then the server\'s new tickets arrive, on the new game\'s draw', DN !== D1 && phones.every(function (ph) { return phoneMatchesRecord(ph, DN); }) && ann.P.cards.map(function (c) { return c.cardNo; }).join(',') !== oldNos);
  SLOW = {};

  /* PLAY ON KEEPS EVERY NUMBER (Dean, 1 Nov 2026, Test Alpha: "when you play on the first numbers don't seem to
     be recognised when the same player wins"). Two of the numbers Ann needs for her SECOND line come out
     before she wins the first; the host keeps playing for two lines; the rest of that line comes out. The
     numbers called before the play on must count, on her phone, on the console and on the server. */
  print('play on: a line, then two lines made with numbers called BEFORE the play on');
  host.newGame({ pattern: 'one', prize: 'Meat tray' }); await advance(4000);
  check('CONTROL: a fresh game for One line, every phone dealt by the server', host.G.pattern === 'one' && phones.every(function (ph) { return ph.P.cards.length > 0; }), host.G.pattern);
  var poTop = nums(ann.P.cards[0].cells[0]), poMid = nums(ann.P.cards[0].cells[1]);
  frontOfDraw([poMid[0], poMid[1]].concat(poTop, poMid.slice(2)));
  var poBall0 = host.G.draw.length;
  await callBalls(host, 7);
  ann.pressBingo(); await drain(); await advance(800);
  var poLine = lastClaim(ann.P.pid);
  check('CONTROL: her line is a win on the server, on seven balls', !!poLine && poLine.verdict === 'win' && poLine.pattern === 'one' && poLine.balls === poBall0 + 7, poLine);
  host.hostConfirm(0); await advance(500);
  var setupPrize = host.$('prizeInput').value;
  host.$('nextPatternSel').value = 'two'; host.$('nextPrizeIn').value = '$50 meat tray'; host.keepPlaying(); await advance(300);
  check('Keep playing: the phone is told two lines, and still holds every number called', ann.P.pattern === 'two' && poMid.slice(0, 2).every(function (n) { return ann.P.called.indexOf(n) >= 0; }) && ann.P.called.length === poBall0 + 7,
        { pattern: ann.P.pattern, called: ann.P.called.length });
  check('the setup prize box keeps the prize the game opened on, not the stage prize', host.$('prizeInput').value === setupPrize && host.G.prize === '$50 meat tray', [host.$('prizeInput').value, host.G.prize]);
  await callBalls(host, 1);
  function missedCount() { var m = /Missed (\d+) called numbers|Missed ([\d, ]+)\./.exec(ann.$('tension').innerHTML || ''); return !m ? 0 : (m[1] ? +m[1] : m[2].split(',').length); }
  var mBefore = missedCount();
  // Ann marks one of the numbers called BEFORE the play on, the way a finger does: a tap on its square.
  var sq = ann.dom.document.createElement('div'); sq.setAttribute('data-card', '0'); sq.setAttribute('data-n', String(poMid[0]));
  ann.$('cardStack')._on.click[0]({ target: { closest: function (q) { return q === '.cc' ? sq : null; } } });
  check('CONTROL: two away, the phone names the called numbers she has not marked', mBefore >= 2, ann.$('tension').innerHTML);
  check('marking one of them takes it off the "Missed" list at once, not at the next ball', ann.P.cards[0].daubs[poMid[0]] === true && missedCount() === mBefore - 1, [mBefore, ann.$('tension').innerHTML]);
  await callBalls(host, 2);
  ann.pressBingo(); await drain(); await advance(800);
  var poTwo = lastClaim(ann.P.pid);
  check('two lines, using two numbers from before the play on, is a WIN on the server', !!poTwo && poTwo.verdict === 'win' && poTwo.pattern === 'two' && poTwo.balls === poBall0 + 10, poTwo);
  check('and the host sees it valid, checked by the server, with Confirm live', host.G.claims.length === 1 && host.G.claims[0].valid === true && host.G.claims[0].by === 'server' && !confirmDisabled(host),
        host.G.claims.map(function (c) { return { v: c.valid, by: c.by }; }));
  host.endGame(); await advance(100);
  check('End game with that claim unchecked: the game stays up, and the BUTTON says the next tap ends it', host.G.status === 'running' && host.$('endGameBtn').textContent === 'Tap again to end without checking',
        [host.G.status, host.$('endGameBtn').textContent]);
  await advance(16000);
  check('fifteen seconds later the button reads End game again', host.$('endGameBtn').textContent === 'End game / Back to ads', host.$('endGameBtn').textContent);
  host.hostConfirm(0); await advance(500);
  check('the host\'s Confirm of the two lines goes on the record', lastClaim(ann.P.pid).status === 'confirmed', lastClaim(ann.P.pid));
  host.finishGame(); await advance(300);
  host.endGame(); await advance(3000);

  /* DEAN'S GAME, Test Alpha, 1 Nov 2026: two tickets each, early calls allowed, "Any 1 number" then "Any 2
     numbers". Any 1 was won on his SECOND ticket; for Any 2 the next number landed on his FIRST ticket, so his
     phone showed two marks, on two tickets, and the claim was rightly not a win. Nothing said a win has to be
     on one ticket, and the console's card named one ticket. */
  print('two tickets: a pattern has to be on ONE ticket, and every screen says so');
  var DA1 = 'dddd0001-0000-4000-8000-000000000001', DA2 = 'dddd0002-0000-4000-8000-000000000002';
  DB.vp_bingo_patterns.push({ id: DA1, venue_id: VENUE, name: 'Any 1 Numbers', rule: { type: 'any', n: 1 }, deleted_at: null, created_at: '2026-11-01T00:00:00Z' });
  DB.vp_bingo_patterns.push({ id: DA2, venue_id: VENUE, name: 'Any 2 Numbers', rule: { type: 'any', n: 2 }, deleted_at: null, created_at: '2026-11-01T00:00:01Z' });
  host.loadCustomPatterns(); await drain(); await advance(500);
  host.G.allowEarly = true;
  host.$('prizeInput').value = 'Tab'; host.$('patternSel').value = 'c:' + DA1; host.$('cardsSel').value = '2'; host.$('paidSel').value = '';
  host.openLobby(); await advance(9000); host.startGame(); await advance(3000);
  ann.P.assist = true;   // Easy mode
  var dt1 = nums(ann.P.cards[0].cells), dt2 = nums(ann.P.cards[1].cells);
  var only1 = dt1.filter(function (n) { return dt2.indexOf(n) < 0; }), only2 = dt2.filter(function (n) { return dt1.indexOf(n) < 0; });
  frontOfDraw([only2[0], only1[0], only2[1]]);
  await callBalls(host, 1);
  ann.pressBingo(); await drain(); await advance(800);
  var d1 = lastClaim(ann.P.pid);
  check('CONTROL: Any 1 on her SECOND ticket is a win: the phone claims that ticket and the server agrees', !!d1 && d1.verdict === 'win' && d1.card_no === ann.P.cards[1].cardNo && d1.card_no_called === ann.P.cards[1].cardNo, d1);
  host.hostConfirm(0); await advance(500);
  host.$('nextPatternSel').value = 'c:' + DA2; host.keepPlaying(); await advance(300);
  check('the phone says the pattern has to be on one ticket', /one of your tickets|on one ticket/.test(ann.$('pMsg').innerHTML) && /do not add up/.test(ann.$('pMsg').innerHTML), ann.$('pMsg').innerHTML);
  await callBalls(host, 1);
  ann.pressBingo(); await drain(); await advance(800);
  var d2 = lastClaim(ann.P.pid);
  check('CONTROL: one number on each ticket is not Any 2: the server says not yet', !!d2 && d2.verdict === 'not_yet', d2);
  var qh = queueHtml(host).replace(/<[^>]+>/g, ' ');
  check('the console\'s card says she holds two tickets and how far each is, not just "not complete on card #"', /not complete on any of their tickets/.test(qh) &&
        qh.indexOf('2 tickets: #' + ann.P.cards[0].cardNo + ' needs 1 more, #' + ann.P.cards[1].cardNo + ' needs 1 more') >= 0 && /A win has to be on one ticket/.test(qh), qh.slice(0, 500));
  /* PLAY ON MUST RELEASE THE PHONE, EVEN IF ITS MESSAGE IS LOST (Dean, Test Alpha, 1 Nov 2026: after Play on
     his phone stayed on "the host is checking your ticket" with BINGO greyed out, through a real win on his
     other ticket). The answer is dropped on the way to her phone here, twice: once the next state message
     must free her, once the next number. */
  function dropFor(ph, type) {
    var held = [];
    Object.keys(BUS).forEach(function (k) { BUS[k].forEach(function (sb) { if (sb.who === 'phone:' + ph.name) { var cb = sb.cb; held.push([sb, cb]); sb.cb = function (e) { if (e && e.payload && e.payload.t === type) return; cb(e); }; } }); });
    return function () { held.forEach(function (x) { x[0].cb = x[1]; }); };
  }
  var undrop = dropFor(ann, 'resume');
  host.hostReject(0); await advance(300);
  check('CONTROL: the Play on never reaches her phone, which still says the host is checking', ann.P.claimPending === true && ann.$('bingoBtn').disabled === true, ann.$('pMsg').innerHTML);
  undrop(); await advance(4500);
  host.$('allowEarlyLive')._on.change.forEach(function (f) { f.call({ checked: true }); }); await drain(); await advance(300); await drain(); await advance(300);   // any state message from the console
  check('the console\'s next state message names no claim of hers, so her phone lets BINGO go and says not a win yet',
        ann.P.claimPending === false && ann.$('bingoBtn').disabled === false && /Not a win yet/.test(ann.$('pMsg').innerHTML), [ann.P.claimPending, ann.$('pMsg').innerHTML]);
  ann.pressBingo(); await drain(); await advance(800);   // early again: still one number on each ticket
  check('CONTROL: she can call again, and it is held for the host', ann.P.claimPending === true && host.G.claims.length === 1, host.G.claims.length);
  undrop = dropFor(ann, 'resume');
  host.hostReject(0); await advance(3000);
  undrop();
  await callBalls(host, 1);
  check('PLAY ON THAT NEVER ARRIVED: the next number unlocks BINGO, says not a win yet, and lights the real win', ann.P.claimPending === false && ann.$('bingoBtn').disabled === false &&
        /Not a win yet/.test(ann.$('pMsg').innerHTML), [ann.P.claimPending, ann.$('bingoBtn').disabled, ann.$('pMsg').innerHTML]);
  ann.pressBingo(); await drain(); await advance(800);
  var d3 = lastClaim(ann.P.pid);
  check('the second number on her SECOND ticket: Any 2 on ticket 2 is a win', !!d3 && d3.verdict === 'win' && d3.card_no === ann.P.cards[1].cardNo, d3);
  check('and the console\'s card says which ticket has it', queueHtml(host).replace(/<[^>]+>/g, ' ').indexOf('#' + ann.P.cards[1].cardNo + ' has it') >= 0, queueHtml(host).replace(/<[^>]+>/g, ' ').slice(0, 400));
  host.hostConfirm(0); await advance(500); host.finishGame(); await advance(300);
  host.endGame(); await advance(3000);
  host.G.allowEarly = false; ann.P.assist = false; host.$('cardsSel').value = '3'; host.$('patternSel').value = 'one'; host.$('prizeInput').value = 'Meat tray';
  // Leave the venue as the later scenes expect it: none of its own patterns yet.
  DB.vp_bingo_patterns = DB.vp_bingo_patterns.filter(function (r) { return r.id !== DA1 && r.id !== DA2; });
  host.CUSTOM.list = []; host.CUSTOM.loaded = false; host.CUSTOM.available = false; host.CUSTOM.canEdit = false;

  print('GAME TWO: a paid night, tickets bought one at a time');
  host.$('paidSel').value = 'ticket'; host.$('paidSel')._on.change && host.$('paidSel')._on.change.forEach(function (f) { f(); });
  host.openLobby(); await advance(9000);
  host.startGame(); await advance(3000);
  var D2 = lastDraw().id;
  check('nobody has paid yet, so nobody is dealt', phones.every(function (ph) { return ph.P.cards.length === 0; }) && DB.vp_bingo_tickets.filter(function (t) { return t.draw_id === D2; }).length === 0);
  var heldNos = [];
  for (var k = 1; k <= 6; k++) {
    host.G.players[ann.P.pid].paid = k; host.dealSoon(0); await advance(1500);
    heldNos.push(ann.P.cards.map(function (c) { return c.cardNo; }).join(','));
  }
  check('each purchase keeps the tickets already held: nothing she was marking is re-dealt',
        heldNos.every(function (s, i) { return i === 0 || s.indexOf(heldNos[i - 1]) === 0; }) && ann.P.cards.length === 6, heldNos);
  check('six tickets bought one at a time are ONE strip from the server: 1 to 90 exactly once', coversOnce(ann.P.cards.map(function (c) { return c.cells; })) && phoneMatchesRecord(ann, D2));
  host.G.players[ann.P.pid].paid = 4; host.dealSoon(0); await advance(1500);
  var voided = ticketsOf(D2, ann.P.pid, true).filter(function (t) { return t.voided_at; });
  check('a sale taken back voids the newest two on the server, and the rows stay', ann.P.cards.length === 4 && voided.length === 2 && phoneMatchesRecord(ann, D2),
        { phone: ann.P.cards.length, voided: voided.length });
  SLOW['/host/bingo/deal'] = 2000;
  host.G.players[bob.P.pid].paid = 1; host.dealSoon(0); await advance(1000);
  check('a slow server: the ticket is not there yet, and the tablet has not made one', bob.P.cards.length === 0);
  await advance(2500);
  check('a moment later the server deals it', bob.P.cards.length === 1 && phoneMatchesRecord(bob, D2), bob.P.cards.length);
  SLOW = {};
  host.endGame(); await advance(3000);

  print('GAME THREE: the server cannot deal at all');
  host.$('paidSel').value = ''; host.$('paidSel')._on.change && host.$('paidSel')._on.change.forEach(function (f) { f(); });
  host.$('cardsSel').value = '1';
  host.openLobby(); await advance(9000);
  SLOW['/host/bingo/deal'] = DEAD;
  host.startGame(); await advance(500);
  check('a new game takes last game\'s tickets off the phone, which says its tickets are on the way',
        ann.P.cards.length === 0 && /on the way/.test(ann.$('waitNote').innerHTML), ann.$('waitNote').innerHTML);
  await advance(2500);
  host.nextBall(); await advance(100);
  check('for a few seconds the server is asked again, and Start calling waits, saying why', host.G.draw.length === 0 && host.$('nextBtn').textContent === 'Dealing tickets...' && phones.every(function (ph) { return ph.P.cards.length === 0; }),
        { balls: host.G.draw.length, btn: host.$('nextBtn').textContent });
  await advance(14000);   // DEAL_BUDGET_MS is 15 s since 20 Oct 2026 (a slow server is waited for)
  check('then the tablet deals every phone, and the console is usable again', phones.every(function (ph) { return ph.P.cards.length === 1; }) && host.G.dealMode === 'tablet' && host.$('nextBtn').textContent === 'Start calling',
        { cards: phones.map(function (ph) { return ph.P.cards.length; }), mode: host.G.dealMode, btn: host.$('nextBtn').textContent });
  var D3 = lastDraw().id;
  SLOW = {};
  await advance(20000);
  /* The deal never REACHED the server. Before the first ball no ticket is worth more than another, so
     the tablet's tickets still go on the record (VP-DRAW-1.1; 1.0 refused them without a failure the
     server had recorded, which a slow server can never record in time). */
  check('a deal that never reached the server: the tablet\'s tickets still go on the record, before the first ball',
        phones.every(function (ph) { var r = ticketsOf(D3, ph.P.pid); return r.length === 1 && r[0].source === 'tablet' && r[0].balls_at_deal === 0 && host.G.players[ph.P.pid].cards[0].rec === true; }),
        phones.map(function (ph) { return [ticketsOf(D3, ph.P.pid, true).length, host.G.players[ph.P.pid].cards[0].rec]; }));
  frontOfDraw(nums(ann.P.cards[0].cells[0]));
  await callBalls(host, 5);
  ann.pressBingo(); await drain(); await advance(800);
  check('a win on that tablet ticket is decided by the server, from its record', /checked by venueplay/.test(queueHtml(host)) && !confirmDisabled(host), queueHtml(host).slice(0, 300));
  host.hostConfirm(0); await advance(2000);
  var c3a = lastClaim(ann.P.pid);
  check('and the host\'s Confirm is on the record', !!c3a && c3a.draw_id === D3 && c3a.decided_on === 'server' && c3a.verdict === 'win' && c3a.status === 'confirmed', c3a);
  host.finishGame(); await advance(300);
  host.endGame(); await advance(3000);

  print('GAME THREE B: the server is up but its deal fails');
  host.openLobby(); await advance(9000);
  FAILDEAL = true;
  host.startGame(); await advance(1500);
  var D3b = lastDraw();
  check('the server records its own failed deal, and the tablet deals at once (it does not wait out the budget)',
        !!D3b.deal_failed_at && phones.every(function (ph) { return ph.P.cards.length === 1; }) && host.G.dealMode === 'tablet', { failed: D3b.deal_failed_at, cards: phones.map(function (ph) { return ph.P.cards.length; }) });
  FAILDEAL = false;
  await advance(20000);
  check('those tablet tickets go on the record, marked the tablet\'s, dealt before any ball, with the tablet\'s own time',
        phones.every(function (ph) { var r = ticketsOf(D3b.id, ph.P.pid); return r.length === 1 && r[0].source === 'tablet' && r[0].balls_at_deal === 0 && !!r[0].tablet_dealt_at && r[0].card_no === ph.P.cards[0].cardNo && JSON.stringify(rows3(r[0].cells)) === JSON.stringify(ph.P.cards[0].cells); }),
        phones.map(function (ph) { return ticketsOf(D3b.id, ph.P.pid); }));
  frontOfDraw(nums(ann.P.cards[0].cells[0]));
  await callBalls(host, 5);
  ann.pressBingo(); await drain(); await advance(800);
  check('a claim on a recorded tablet ticket is still decided by the server', !!lastClaim(ann.P.pid) && lastClaim(ann.P.pid).verdict === 'win' && lastClaim(ann.P.pid).decided_on === 'server' && /checked by venueplay/.test(queueHtml(host)),
        lastClaim(ann.P.pid));
  host.hostConfirm(0); await advance(300); host.finishGame(); await advance(300);
  host.endGame(); await advance(3000);

  print('GAME THREE C: the tablet\'s tickets reach the server only after a ball is out');
  host.openLobby(); await advance(9000);
  SLOW['/host/bingo/deal'] = DEAD;
  host.startGame(); await advance(17000);   // past DEAL_BUDGET_MS (15 s)
  var D3c = lastDraw().id;
  host.nextBall(); await drain(); await advance(6000);   // balls still reach the server; deals do not
  check('CONTROL: the tablet dealt every phone and a ball is on the record', phones.every(function (ph) { return ph.P.cards.length === 1; }) && host.G.dealMode === 'tablet' && DB.vp_bingo_draw_balls.filter(function (b) { return b.draw_id === D3c && !b.withdrawn_at; }).length === 1,
        { cards: phones.map(function (ph) { return ph.P.cards.length; }), mode: host.G.dealMode, balls: DB.vp_bingo_draw_balls.filter(function (b) { return b.draw_id === D3c; }).length, draw: host.G.draw });
  SLOW = {};
  await advance(20000);
  check('the server refuses those tablet tickets (a ball was out), and the console knows they are refused, not on the record',
        phones.every(function (ph) { return ticketsOf(D3c, ph.P.pid, true).filter(function (r) { return r.source === 'tablet'; }).length === 0 && host.G.players[ph.P.pid].cards[0].rec === 'refused'; }),
        phones.map(function (ph) { return [ticketsOf(D3c, ph.P.pid, true).length, host.G.players[ph.P.pid].cards[0].rec]; }));
  host.finishGame(); await advance(300);
  host.endGame(); await advance(3000);

  print('GAME FOUR: real balls, the room plays paper books');
  host.$('callerChk').checked = true;
  var dealCalls = CALLS.filter(function (p) { return p === '/host/bingo/deal'; }).length;
  host.openLobby(); await advance(9000); host.startGame(); await advance(5000);
  check('the server is never asked to deal, and the console holds no ticket for anybody', CALLS.filter(function (p) { return p === '/host/bingo/deal'; }).length === dealCalls &&
        Object.keys(host.G.players).every(function (pid) { return !(host.G.players[pid].cards || []).length; }));
  host.endGame(); await advance(3000);
  host.$('callerChk').checked = false;

  print('GAME FIVE: phones play the venue\'s own pattern, "Any 3 numbers"');
  DB.vp_bingo_patterns.push({ id: 'cccccccc-0000-4000-8000-000000000003', venue_id: VENUE, name: 'Any 3 & up', rule: { type: 'any', n: 3 }, deleted_at: null, created_at: '2026-10-24T00:00:00Z' });
  /* SAVED PATTERNS COME BACK (Dean, 1 Nov 2026: he saved two and "they don't seem to save"). The list was asked
     for once, when Bingo opened; an answer that never came left the picker without them all session. */
  SLOW['/host/bingo/patterns'] = DEAD;
  host.loadCustomPatterns(); await drain(); await advance(6500);
  check('CONTROL: the server does not answer, so the venue\'s patterns are not in the list yet', host.CUSTOM.loaded === false && host.CUSTOM.list.length === 0, host.CUSTOM);
  SLOW = {};
  await advance(6000); await drain(); await advance(500);
  check('A LIST THAT DID NOT ARRIVE IS ASKED FOR AGAIN: seconds later the venue\'s saved pattern is in the list, without a reload', host.CUSTOM.loaded === true && host.CUSTOM.list.length === 1 && host.CUSTOM.list[0].name === 'Any 3 & up', host.CUSTOM);
  host.loadCustomPatterns(); await drain(); await advance(500);
  check('the console loads the venue\'s patterns and may edit them', host.CUSTOM.available === true && host.CUSTOM.canEdit === true && host.CUSTOM.list.length === 1, host.CUSTOM);
  var K3 = 'c:cccccccc-0000-4000-8000-000000000003';
  host.$('prizeInput').value = 'Jug'; host.$('patternSel').value = K3; host.$('cardsSel').value = '1'; host.$('paidSel').value = '';
  host.openLobby(); await advance(9000);
  host.startGame(); await advance(3000);
  var D6 = lastDraw().id;
  check('every phone is told the pattern by its key, with its name, and shows the name', phones.every(function (ph) { return ph.P.pattern === K3; }) &&
        ann.$('cardPat').textContent === 'Any 3 & up', [ann.P.pattern, ann.$('cardPat').textContent]);
  var started = hostSaid('started').pop();
  check('the start message carries the name and rule, so a phone or TV needs nothing else', !!(started && started.p.pats && started.p.pats[K3] && started.p.pats[K3].name === 'Any 3 & up' && started.p.pats[K3].rule.n === 3), started && started.p);
  var annNums = nums(ann.P.cards[0].cells), bobNums = nums(bob.P.cards[0].cells);
  var pick = annNums.filter(function (n) { return bobNums.indexOf(n) < 0; }).slice(0, 3);
  frontOfDraw(pick);
  await callBalls(host, 2);
  bob.P.allowEarly = true;   // early calls on: his phone presses anyway, so the server is asked
  bob.pressBingo(); await drain(); await advance(3000);
  var bobClaim = lastClaim(bob.P.pid);
  check('Bob presses BINGO with none of the three: the server says not yet, on the custom rule', bobClaim && bobClaim.draw_id === D6 && bobClaim.pattern === 'custom' && bobClaim.verdict === 'not_yet', bobClaim);
  host.G.claims.slice().forEach(function () { host.hostReject(0); }); await advance(500); bob.P.allowEarly = false;
  await callBalls(host, 1);
  ann.pressBingo(); await drain(); await advance(3000);
  var annClaim = lastClaim(ann.P.pid);
  check('Ann has three called: the server judges it a win on "Any 3 & up" and the console offers Confirm',
        annClaim && annClaim.draw_id === D6 && annClaim.pattern === 'custom' && annClaim.verdict === 'win' && annClaim.custom_pattern.name === 'Any 3 & up' && /Ann/.test(queueHtml(host)) && !confirmDisabled(host),
        [annClaim, queueHtml(host).slice(0, 200)]);
  check('the claim card names the pattern, escaped', /Any 3 &amp; up/.test(queueHtml(host)) && !/Any 3 & up/.test(queueHtml(host)), queueHtml(host).slice(0, 300));
  host.hostConfirm(0); await advance(300);
  host.finishGame(); await advance(500);
  var win = hostSaid('winner').pop();
  check('the winner message names the custom pattern and carries its name', win && win.p.pattern === K3 && win.p.pats && win.p.pats[K3].name === 'Any 3 & up', win && win.p);
  (host.$('newGameBtn')._on.click || []).forEach(function (f) { f.call(host.$('newGameBtn'), {}); });
  check('PHONE BINGO, ARE YOU SURE: New game after a game that finished on a custom pattern warns it never reached a full house',
        host.$('ngWarn').style.display === '' && host.$('ngWarn').textContent === 'This game has not reached a full house yet. It finished on Any 3 & up.' && host.$('ngGo').textContent === 'Yes, start a new game',
        [host.$('ngWarn').textContent, host.$('ngGo').textContent]);
  host.$('ngModal').classList.add('hidden');
  host.endGame(); await advance(3000);

  /* A SLOW SEAT CHECK MUST NOT LEAVE A PHONE ON "YOUR TICKETS ARE ON THE WAY" ALL GAME (16 Nov 2026). The full gate's
     real-settings suite went red under load: a phone that came in before the lobby sat on that line through the game,
     the Worker had dealt it nothing, and the server was working. Played here: the seat check (the only way the console
     learns a phone's deal key) answered in 7 s, past the console's 6 s; the console fell back to "everybody seated",
     the deal refused a phone it named without its key, and nothing ever asked again. */
  print('GAME SIX: the seat check answers in 7 s on a busy night (the Worker does it; the console stopped listening at 6 s)');
  var eve = bootPhone3('Eve'); await advance(50);
  eve.$('nameIn').value = 'Eve'; eve.join(); await advance(3000);
  host.$('patternSel').value = 'one'; host.$('cardsSel').value = '2';
  LATE['/host/bingo/seat'] = 7000;
  host.openLobby(); await advance(4000);
  host.startGame(); await advance(25000);
  var D7 = lastDraw().id, room6 = phones.concat([eve]);
  check('the phone that came in before the lobby is dealt the SERVER\'s two tickets inside 25 s of Start, not left "on the way"',
        eve.P.cards.length === 2 && phoneMatchesRecord(eve, D7), { cards: eve.P.cards.length, server: ticketsOf(D7, eve.P.pid).length, note: eve.$('waitNote').innerHTML.slice(0, 80) });
  check('and so is everybody else in the room, from the server, none from the tablet',
        room6.every(function (ph) { return ph.P.cards.length === 2 && phoneMatchesRecord(ph, D7); }) && host.G.dealMode === 'server' &&
        DB.vp_bingo_tickets.filter(function (t) { return t.draw_id === D7 && t.source === 'tablet'; }).length === 0,
        { cards: room6.map(function (ph) { return [ph.P.cards.length, ticketsOf(D7, ph.P.pid).length]; }), mode: host.G.dealMode });
  LATE = {};
  host.endGame(); await advance(3000);

  print('GAME SIX B: the deal answers in 5 s, past the 4 s first try (the Worker deals it anyway)');
  LATE['/host/bingo/deal'] = 5000;
  host.openLobby(); await advance(9000);
  host.startGame(); await advance(15000);
  var D8 = lastDraw().id;
  check('every phone gets the tickets the Worker dealt, one hand each: the late answer is heard on the next try, nothing dealt twice',
        room6.every(function (ph) { return ph.P.cards.length === 2 && phoneMatchesRecord(ph, D8) && ticketsOf(D8, ph.P.pid).length === 2; }) && host.G.dealMode === 'server',
        { cards: room6.map(function (ph) { return [ph.P.cards.length, ticketsOf(D8, ph.P.pid).length]; }), mode: host.G.dealMode });
  LATE = {};
  host.endGame(); await advance(3000);

  /* THE KEY LANDS WHILE THE REFUSED DEAL IS OUT (gate red, 15 Dec 2026, Release 7: real-settings-in-chrome went red with four
     suites at once, green alone). A phone in before the lobby; the seat check is slow, so the console falls back to "everybody
     seated" and asks the deal for that phone by its public id. The seat check's retry lands with the phone's real deal key
     while that deal is still out, and THEN the deal's refusal arrives. The console held the phone off under the key it had
     just been given, so the next seat answer (the same key) never lifted the hold, and nothing asked again when it ran out:
     a phone alone in the room sat on "Your tickets are on the way" all game. Here the other phones' later seat checks
     rescue it once the 10 s hold is over; in the gate's one-phone room nothing did. */
  print('GAME SIX C: the seat check gives the console a phone\'s key while the deal that named it by its public id is still out');
  /* What the console HEARD, and when (an answer that lands after it stopped listening is not heard). The deal is slow on
     this night: its answer reaches the console only once the seat check has handed over Fay's key, as it did in the gate,
     and never past the deal's own 4 s first try. */
  var TR6 = [], HOLD6 = [], VPh = host.sb.VP, _call6 = VPh.gameApiCall, fkey6 = null;
  function heard6(path, body, r) {
    TR6.push({ at: NOW, path: path, body: body, resp: r && r.json });
    /* What the console did with a refusal: its hold on each refused phone, read 10 ms after the answer was heard (the
       console's applyDeal has run by then; the re-deal it asks for waits 50 ms). */
    var no = path === '/host/bingo/deal' && r && r.json && r.json.refused || [];
    if (no.length) fSetTimeout(function () { no.forEach(function (pid) { var q = host.G.players[pid];
      HOLD6.push({ pid: pid, asked: ((body.hands || []).filter(function (h) { return h.pid === pid; })[0] || {}).did || null,
                   hold: q && q.dealNo ? q.dealNo - Date.now() : 0 }); }); }, 10);
    return r;
  }
  VPh.gameApiCall = function (path, body, ms) {
    var t0 = NOW, p = _call6.apply(this, arguments);
    if (path === '/host/bingo/seat') return p.then(function (r) { return heard6(path, body, r); });
    if (path !== '/host/bingo/deal') return p;
    return p.then(function (r) {
      return new Promise(function (res) {
        (function wait() {
          var got = fkey6 && TR6.some(function (t) { return t.path === '/host/bingo/seat' && t.resp && t.resp.keys && Object.keys(t.resp.keys).some(function (k) { return t.resp.keys[k] === fkey6; }); });
          if (got || NOW - t0 >= 3900) res(heard6(path, body, r)); else fSetTimeout(wait, 50);
        })();
      });
    });
  };
  var fay = bootPhone3('Fay'); await advance(50);
  fay.$('nameIn').value = 'Fay'; fay.join(); await advance(3000);
  host.$('patternSel').value = 'one'; host.$('cardsSel').value = '2';
  LATE['/host/bingo/seat'] = 6500; LATE['/host/bingo/deal'] = 1000;
  host.openLobby(); await advance(12000);
  fkey6 = (DB.vp_players.filter(function (r) { return r.session_id === SESS[SESS.length - 1] && r.display_name === 'Fay'; })[0] || {}).device_id || null;
  var go6 = NOW;
  host.startGame(); await advance(10000);
  var D9 = lastDraw().id, fpid = fay.P.pid, fkey = fkey6;
  var keyAt = TR6.filter(function (t) { return t.path === '/host/bingo/seat' && t.resp && t.resp.keys && fkey && Object.keys(t.resp.keys).some(function (k) { return t.resp.keys[k] === fkey; }); }).map(function (t) { return TR6.indexOf(t); });
  var noAt = TR6.filter(function (t) { return t.path === '/host/bingo/deal' && t.resp && (t.resp.refused || []).indexOf(fpid) >= 0 &&
    (t.body.hands || []).some(function (h) { return h.pid === fpid && h.did !== fkey; }); }).map(function (t) { return TR6.indexOf(t); });
  check('the race is played: the deal named Fay by her public id, and her key reached the console before that deal\'s refusal did',
        !!fkey && keyAt.length > 0 && noAt.length > 0 && keyAt[0] < noAt[0], { key: !!fkey, keyAt: keyAt, refusedAt: noAt, heard: TR6.map(function (t) { return [t.at - go6, t.path.slice(12)]; }) });
  var held6 = HOLD6.filter(function (h) { return h.pid === fpid && h.asked !== fkey; });
  check('the console does not hold Fay off after the deal refused her public id (her hold is 0 right after that refusal)',
        held6.length > 0 && held6.every(function (h) { return h.hold === 0; }), { held: held6 });
  check('Fay is dealt the SERVER\'s two tickets inside 10 s of Start, not held off under the key she was just given',
        fay.P.cards.length === 2 && phoneMatchesRecord(fay, D9), { cards: fay.P.cards.length, server: ticketsOf(D9, fpid).length, hold: host.G.players[fpid].dealNo ? host.G.players[fpid].dealNo - Date.now() : 0 });
  await advance(30000);
  check('and every other phone in the room holds the server\'s two, none from the tablet',
        room6.every(function (ph) { return ph.P.cards.length === 2 && phoneMatchesRecord(ph, D9); }) && host.G.dealMode === 'server' &&
        DB.vp_bingo_tickets.filter(function (t) { return t.draw_id === D9 && t.source === 'tablet'; }).length === 0,
        { cards: room6.map(function (ph) { return [ph.P.cards.length, ticketsOf(D9, ph.P.pid).length]; }), mode: host.G.dealMode });
  VPh.gameApiCall = _call6; LATE = {};
  host.endGame(); await advance(3000);

  print('the Worker\'s own rules, asked directly');
  var D5 = (await worker('/host/bingo/draw', { venue_id: VENUE, session_id: SESS[SESS.length - 1] }, {}, 'direct')).body.draw_id;
  var annDid = ann.dom.localStorage.getItem('vpDeviceId');
  DB.vp_players.filter(function (p) { return p.device_id === annDid; }).forEach(function (p) { p.session_id = SESS[SESS.length - 1]; p.kicked = false; });
  var r1 = await worker('/host/bingo/deal', { draw_id: D5, hands: [{ pid: ann.P.pid, did: annDid, want: 2 }, { pid: 'k1_nobodyhere', did: 'nobody-device', want: 2 }] }, {}, 'direct');
  var r2 = await worker('/host/bingo/deal', { draw_id: D5, hands: [{ pid: ann.P.pid, did: annDid, want: 2 }] }, {}, 'direct');
  check('a phone that is not in the session is refused tickets by the server', r1.status === 200 && r1.body.refused.indexOf('k1_nobodyhere') >= 0 && !r1.body.hands.k1_nobodyhere, r1.body.refused);
  check('the same deal asked twice deals nothing new and answers the same hand', r2.status === 200 && JSON.stringify(r2.body.hands[ann.P.pid]) === JSON.stringify(r1.body.hands[ann.P.pid]) &&
        DB.vp_bingo_tickets.filter(function (t) { return t.draw_id === D5; }).length === 6, DB.vp_bingo_tickets.filter(function (t) { return t.draw_id === D5; }).length);
  var t0 = r1.body.hands[ann.P.pid][0], row0 = nums(t0.cells[0]);
  var c1 = await worker('/host/bingo/claim', { draw_id: D5, ref: 'ref-direct-1', pid: ann.P.pid, card_no: t0.card_no, pattern: 'top', balls: 5, called: row0 }, {}, 'direct');
  check('on a draw the server is calling, the tablet cannot add numbers to make a claim win', c1.status === 200 && c1.body.verdict === 'not_yet' && !!c1.body.note &&
        DB.vp_bingo_draw_balls.filter(function (b) { return b.draw_id === D5; }).length === 0, c1.body);
  var c2 = await worker('/host/bingo/claim', { draw_id: D5, ref: 'ref-direct-1', pid: ann.P.pid, card_no: t0.card_no, pattern: 'top', balls: 5, called: row0 }, {}, 'direct');
  check('the same claim sent twice is one claim on the record', c2.body.claim_id === c1.body.claim_id && DB.vp_bingo_claims.filter(function (c) { return c.ref === 'ref-direct-1'; }).length === 1);
  // The server was asked for ball 1 on this draw and never filled it (what bingoRecordAsk writes): its own outage.
  DB.vp_bingo_draws.filter(function (d) { return d.id === D5; })[0].ball_asked_ordinal = 1;
  var c3 = await worker('/host/bingo/claim', { draw_id: D5, ref: 'ref-direct-2', pid: ann.P.pid, card_no: t0.card_no, pattern: 'top', balls: 5, called: row0, tablet_draw: true, tablet_why: 'test' }, {}, 'direct');
  var balls5 = DB.vp_bingo_draw_balls.filter(function (b) { return b.draw_id === D5; });
  check('on a draw the tablet has taken over, its unreported balls go on the record in order, and the claim is judged on them',
        c3.body.verdict === 'win' && balls5.length === 5 && balls5.every(function (b, i) { return b.source === 'local' && b.number === row0[i] && b.ordinal === i + 1; }) &&
        DB.vp_bingo_draws.filter(function (d) { return d.id === D5; })[0].mode === 'local', c3.body);
  var c4 = await worker('/host/bingo/claim', { draw_id: D5, ref: 'ref-direct-3', pid: ann.P.pid, card_no: 99999, pattern: 'top', balls: 5 }, {}, 'direct');
  check('a claim on a number they do not hold is checked on the ticket of theirs that wins, and says so', c4.body.verdict === 'win' && c4.body.swapped === true && c4.body.card_no === t0.card_no, c4.body);


  print('A VENUE\'S OWN PATTERNS (24 Oct 2026): the rule, the same on the server and the tablet');
  (function () {
    var box = {}; (new Function('window', 'crypto', readFile('venueplay/app/vp-draw.js')))(box, globalThis.crypto);
    var disagree = [], wins = 0, losses = 0;
    for (var k = 0; k < 1500; k++) {
      var t = generateStrip()[k % 6], set = new Set(), called = {}, rule;
      if (k % 2) rule = { type: 'any', n: 1 + (k % 15) };
      else { var cs = []; for (var i = 0; i < 27; i++) if (Math.random() < 0.25) cs.push(i); if (!cs.length) cs.push(k % 27); rule = { type: 'shape', cells: cs }; }
      nums(t).forEach(function (v) { if (Math.random() < 0.7) { set.add(v); called[v] = true; } });
      var s1 = bingoTicketWins(t, set, 'custom', rule).win, s2 = !!box.VPDraw.cardWins(rows3(t), called, 'custom', rule);
      if (s1) wins++; else losses++;
      if (s1 !== s2 && disagree.length < 3) disagree.push({ rule: rule, t: t, server: s1, console: s2 });
    }
    check('the server and the console agree on custom any-N and shape rules over 1,500 tickets (wins ' + wins + ', not yet ' + losses + ')', !disagree.length && wins > 200 && losses > 200, disagree);
    var tk = generateStrip()[0], five = nums(tk).slice(0, 5), s5 = new Set(five);
    check('any 5: exactly five of the ticket\'s numbers called is a win, four is not', bingoTicketWins(tk, s5, 'custom', { type: 'any', n: 5 }).win === true &&
          bingoTicketWins(tk, new Set(five.slice(0, 4)), 'custom', { type: 'any', n: 5 }).win === false);
    var top = []; for (var c = 0; c < 9; c++) if (tk[c]) top.push(c);
    var topNums = top.map(function (i) { return tk[i]; });
    check('a shape is every number in its squares; a blank square in the shape counts as done', bingoTicketWins(tk, new Set(topNums), 'custom', { type: 'shape', cells: [0, 1, 2, 3, 4, 5, 6, 7, 8] }).win === true &&
          bingoTicketWins(tk, new Set(topNums.slice(1)), 'custom', { type: 'shape', cells: [0, 1, 2, 3, 4, 5, 6, 7, 8] }).win === false);
    var blanks = []; for (var b = 0; b < 27; b++) if (!tk[b]) blanks.push(b);
    check('a shape that falls only on blank squares of a ticket never wins on it', bingoTicketWins(tk, new Set(nums(tk)), 'custom', { type: 'shape', cells: blanks }).win === false &&
          box.VPDraw.cardWins(rows3(tk), {}, 'custom', { type: 'shape', cells: blanks }) === false);
    check('a rule outside the two shapes is never a win (any 0, any 16, an empty shape, a square off the ticket)',
          [{ type: 'any', n: 0 }, { type: 'any', n: 16 }, { type: 'shape', cells: [] }, { type: 'shape', cells: [27] }, { type: 'line' }, null].every(function (r) {
            return bingoTicketWins(tk, new Set(nums(tk)), 'custom', r).win === false && box.VPDraw.cardWins(rows3(tk), {}, 'custom', r) === false; }));
    var calledAll = {}; nums(tk).forEach(function (v) { calledAll[v] = true; });
    check('BUILT-INS UNCHANGED: a full ticket still wins all seven, and a custom rule passed beside a built-in is ignored',
          ['one', 'two', 'full', 'top', 'middle', 'bottom', 'corners'].every(function (p) { return bingoTicketWins(tk, new Set(nums(tk)), p, { type: 'any', n: 1 }).win === true; }) &&
          bingoTicketWins(tk, new Set([tk[top[0]]]), 'one', { type: 'any', n: 1 }).win === false);
  })();

  print('saving, listing and deleting a venue\'s patterns');
  var sv = await worker('/host/bingo/patterns/save', { venue_id: VENUE, name: '  Any 5   numbers ', rule: { type: 'any', n: 5 } }, {}, 'direct');
  var PAT5 = sv.body && sv.body.pattern;
  check('an owner saves "Any 5 numbers": tidied name, the rule as saved, on the venue\'s own row', sv.status === 200 && PAT5 && PAT5.name === 'Any 5 numbers' && PAT5.rule.type === 'any' && PAT5.rule.n === 5 &&
        DB.vp_bingo_patterns.filter(function (r) { return r.id === PAT5.id && r.venue_id === VENUE; }).length === 1, sv);
  var lst = await worker('/host/bingo/patterns', { venue_id: VENUE }, {}, 'direct');
  var NPAT = DB.vp_bingo_patterns.length;
  check('the list gives it back, and says custom patterns are on and this login may edit them', lst.status === 200 && lst.body.available === true && lst.body.can_edit === true &&
        lst.body.patterns.length === NPAT && lst.body.patterns.some(function (x) { return x.id === PAT5.id && x.name === 'Any 5 numbers'; }), lst.body);
  var bads = [
    [{ venue_id: VENUE, name: '', rule: { type: 'any', n: 5 } }, 400, 'no name'],
    [{ venue_id: VENUE, name: 'x'.repeat(31), rule: { type: 'any', n: 5 } }, 400, 'a 31 character name'],
    [{ venue_id: VENUE, name: 'one LINE', rule: { type: 'any', n: 5 } }, 400, 'a built-in name'],
    [{ venue_id: VENUE, name: 'Sixteen', rule: { type: 'any', n: 16 } }, 400, 'any 16'],
    [{ venue_id: VENUE, name: 'Empty', rule: { type: 'shape', cells: [] } }, 400, 'an empty shape'],
    [{ venue_id: VENUE, name: 'any 5 NUMBERS', rule: { type: 'any', n: 3 } }, 409, 'a name already saved'] ];
  var badOut = [];
  for (var bi = 0; bi < bads.length; bi++) { var rb = await worker('/host/bingo/patterns/save', bads[bi][0], {}, 'direct'); if (rb.status !== bads[bi][1]) badOut.push([bads[bi][2], rb.status]); }
  check('refused, each with its reason: no name, over 30 characters, a built-in name, any 16, an empty shape, a name already saved', !badOut.length && DB.vp_bingo_patterns.length === NPAT, badOut);
  var _rs = requireStaff;
  requireStaff = async function (env, uid, venueId) { return { id: 'staff-2', role: 'host', venue_id: venueId, auth_user_id: uid }; };
  var hs = await worker('/host/bingo/patterns/save', { venue_id: VENUE, name: 'Host made', rule: { type: 'any', n: 2 } }, {}, 'direct');
  var hl = await worker('/host/bingo/patterns', { venue_id: VENUE }, {}, 'direct');
  var hd = await worker('/host/bingo/patterns/delete', { venue_id: VENUE, id: PAT5.id }, {}, 'direct');
  requireStaff = async function (env, uid, venueId) { return { id: 'staff-3', role: 'manager', venue_id: venueId, auth_user_id: uid, permissions: { draws_raffles: false } }; };
  var ms = await worker('/host/bingo/patterns/save', { venue_id: VENUE, name: 'Manager made', rule: { type: 'any', n: 2 } }, {}, 'direct');
  requireStaff = _rs;
  check('a host can pick a saved pattern but not save or delete one; nor can a manager whose owner switched games rights off',
        hs.status === 403 && hd.status === 403 && hl.status === 200 && hl.body.can_edit === false && hl.body.patterns.length === NPAT && ms.status === 403 && DB.vp_bingo_patterns.length === NPAT && DB.vp_bingo_patterns.every(function (x) { return !x.deleted_at; }),
        [hs.status, hd.status, hl.body && hl.body.can_edit, ms.status]);

  print('custom claims, judged by the server on the venue\'s saved rule');
  var CV = '55555555-5555-4555-8555-555555555555';
  var shapeTop = [], shapeMid = [];
  for (var q = 0; q < 9; q++) { if (t0.cells[0][q]) shapeTop.push(q); if (t0.cells[1][q]) shapeMid.push(9 + q); }
  DB.vp_bingo_patterns.push({ id: 'cccccccc-0000-4000-8000-000000000006', venue_id: VENUE, name: 'Any 6 numbers', rule: { type: 'any', n: 6 }, deleted_at: null },
                           { id: 'cccccccc-0000-4000-8000-000000000001', venue_id: VENUE, name: 'Top shape', rule: { type: 'shape', cells: shapeTop }, deleted_at: null },
                           { id: 'cccccccc-0000-4000-8000-000000000002', venue_id: VENUE, name: 'Top and one more', rule: { type: 'shape', cells: shapeTop.concat([shapeMid[0]]) }, deleted_at: null },
                           { id: 'cccccccc-0000-4000-8000-000000000009', venue_id: CV, name: 'Elsewhere', rule: { type: 'any', n: 1 }, deleted_at: null });
  async function cclaim(ref, id, extra) {
    return worker('/host/bingo/claim', Object.assign({ draw_id: D5, ref: ref, pid: ann.P.pid, card_no: t0.card_no, pattern: 'custom', custom_id: id, balls: 5 }, extra || {}), {}, 'direct');
  }
  var k1 = await cclaim('ref-cust-001', PAT5.id);
  var k1row = DB.vp_bingo_claims.filter(function (c) { return c.ref === 'ref-cust-001'; })[0] || {};
  check('any 5 numbers: the five called on the ticket win, and the claim keeps the name and rule it was judged on', k1.status === 200 && k1.body.verdict === 'win' && k1.body.winning_cells.length === 5 &&
        k1row.pattern === 'custom' && k1row.custom_pattern_id === PAT5.id && k1row.custom_pattern && k1row.custom_pattern.name === 'Any 5 numbers' && k1row.custom_pattern.rule.n === 5, [k1.body, k1row]);
  var k2 = await cclaim('ref-cust-002', 'cccccccc-0000-4000-8000-000000000006');
  check('any 6 numbers on the same five balls: not yet', k2.status === 200 && k2.body.verdict === 'not_yet', k2.body);
  var k3 = await cclaim('ref-cust-003', 'cccccccc-0000-4000-8000-000000000001');
  check('a shape over the top row: every number in it called, a win', k3.status === 200 && k3.body.verdict === 'win' && k3.body.winning_cells.length === 5, k3.body);
  var k4 = await cclaim('ref-cust-004', 'cccccccc-0000-4000-8000-000000000002');
  check('the same shape plus one middle-row square not called: not yet', k4.status === 200 && k4.body.verdict === 'not_yet', k4.body);
  var k5 = await cclaim('ref-cust-005', 'cccccccc-0000-4000-8000-000000000006', { custom_rule: { type: 'any', n: 1 } });
  var k5row = DB.vp_bingo_claims.filter(function (c) { return c.ref === 'ref-cust-005'; })[0] || {};
  check('A STALE OR DOCTORED CONSOLE: it says the rule is any 1; the server judges any 6 as saved, not yet, and notes the disagreement',
        k5.status === 200 && k5.body.verdict === 'not_yet' && /different rule/.test(k5row.record_note || ''), [k5.body, k5row.record_note]);
  var k6 = await cclaim('ref-cust-006', 'cccccccc-0000-4000-8000-000000000009');
  var k7 = await cclaim('ref-cust-007', '');
  check('another venue\'s pattern, or none named, is refused and nothing is recorded', k6.status === 400 && k7.status === 400 &&
        DB.vp_bingo_claims.filter(function (c) { return c.ref === 'ref-cust-006' || c.ref === 'ref-cust-007'; }).length === 0, [k6, k7]);
  var c1row = DB.vp_bingo_claims.filter(function (c) { return c.ref === 'ref-direct-1'; })[0] || {};
  check('BUILT-INS UNCHANGED: a claim on a built-in pattern writes no custom fields at all', !('custom_pattern' in c1row) && !('custom_pattern_id' in c1row) && c1row.pattern === 'top', Object.keys(c1row));
  var dl = await worker('/host/bingo/patterns/delete', { venue_id: VENUE, id: PAT5.id }, {}, 'direct');
  var lst2 = await worker('/host/bingo/patterns', { venue_id: VENUE }, {}, 'direct');
  var k8 = await cclaim('ref-cust-008', PAT5.id);
  check('delete takes it off the list, and a game still playing it is judged on it', dl.status === 200 && dl.body.deleted === true &&
        lst2.body.patterns.every(function (p) { return p.id !== PAT5.id; }) && k8.body.verdict === 'win', [dl.body, lst2.body.patterns.length, k8.body]);

  print('before migration 118 is run');
  var _f2 = fetch;
  fetch = async function (url, opts) { if (/\/rest\/v1\/vp_bingo_patterns/.test(String(url))) return resp(404, { code: 'PGRST205', message: 'Could not find the table public.vp_bingo_patterns in the schema cache' }); return _f2(url, opts); };
  var nl = await worker('/host/bingo/patterns', { venue_id: VENUE }, {}, 'direct');
  var ns = await worker('/host/bingo/patterns/save', { venue_id: VENUE, name: 'Too soon', rule: { type: 'any', n: 2 } }, {}, 'direct');
  fetch = _f2;
  check('the list answers "not on yet" (not an error) and nothing can be saved', nl.status === 200 && nl.body.available === false && nl.body.can_edit === false && nl.body.patterns.length === 0 && ns.status === 409, [nl, ns.status]);

  print('where bingo is played on paper');
  var VIC = '44444444-4444-4444-8444-444444444444';
  DB.vp_venues.push({ id: VIC, name: 'Vic Pub', slug: 'vic-pub', status: 'active', join_code: 'VICVIC', au_state: 'VIC' });
  var DV = (await worker('/host/bingo/draw', { venue_id: VIC }, {}, 'direct')).body.draw_id;
  var rv = await worker('/host/bingo/deal', { draw_id: DV, hands: [{ pid: 'k1_vicphone', did: 'vic-device-1', want: 1 }] }, {}, 'direct');
  check('in Victoria the server deals no phone ticket, and says so per phone rather than as an outage',
        rv.status === 200 && rv.body.paper === true && rv.body.refused.indexOf('k1_vicphone') >= 0 && DB.vp_bingo_tickets.filter(function (t) { return t.draw_id === DV; }).length === 0, rv.body);
  var DC = (await worker('/host/bingo/draw', { venue_id: VENUE, caller: true }, {}, 'direct')).body.draw_id;
  var rc = await worker('/host/bingo/deal', { draw_id: DC, hands: [{ pid: ann.P.pid, did: annDid, want: 1 }] }, {}, 'direct');
  check('on a real-balls night the server deals no phone ticket in any state', rc.status === 200 && rc.body.paper === true && DB.vp_bingo_tickets.filter(function (t) { return t.draw_id === DC; }).length === 0, rc.body);

  print('\n' + PASS + ' of ' + (PASS + FAILN) + ' checks passed');
  if (FAILN) throw new Error(FAILN + ' server ticket checks failed');
})().catch(function (e) { print('CRASH ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
