/* THE DEVICE THAT WAS REPLACED LETS GO OF THE ROOM (audit G round 1, B8 and B9, 29 Dec 2026; builds/audit-28dec/G-games-rig-r1.md).

   A bingo night runs on device 1. Device 2 opens the lobby ("Open the lobby here"), starts and calls. The server finishes
   device 1's draw there and then, but device 1 never asked:
     B8. reloading device 1 (or waking its screen) put its dead game back on the TV and dealt every phone its OLD ticket
     B9. End game on device 1 sent the TV and every phone away from the live game and closed the night under device 2

   This RUNS two real consoles (app/index.html), a real phone page (play.html) and the REAL game Worker handlers over the
   fake database of tools/test-bingo-server-tickets.js (its set-up is read out of that file, so there is one copy).

   Run from the repo root:  jsc tools/test-bingo-old-device-29dec.js */
(function () {
  var src = readFile('tools/test-bingo-server-tickets.js'), end = src.indexOf('/* An independent judge of a ticket');
  if (end < 0) throw new Error('the set-up of test-bingo-server-tickets.js has moved - a test that cannot find its rig cannot fail');
  (0, eval)(src.slice(0, end));
})();
/* One live session a venue, reused, as the real /session does (the borrowed set-up mints a new one each time). */
var mintSession = openSession;
openSession = function () {
  var live = DB.vp_sessions.filter(function (s) { return s.status !== 'finished'; })[0];
  return live ? { status: 200, body: { session_id: live.id, join_code: CODE, plan_cap: 100, reused: true } } : mintSession();
};
var _makeDom = makeDom, STORE = null, VP_ONETAB;
makeDom = function (q, st) { var d = _makeDom(q, st || STORE); if (VP_ONETAB && STORE) d.window.VP_ONETAB = VP_ONETAB; return d; };
var _runPage = runPage; runPage = function (s, sb, names) { return _runPage(s, sb, names.concat(['tapEndGame', 'commitBall', 'reassertOnReturn'])); };
/* what a tap started is asked at once, before the clock moves on to the next timer */
var _advance = advance; advance = async function (ms) { await drain(); await _advance(ms); };
var _makeSupabase = makeSupabase, WHO = ''; makeSupabase = function (w) { return _makeSupabase(w === 'host' ? WHO : w); };

/* a device: its own storage, which outlives a reload. gone() is the page being thrown away. */
function device(name) { return { name: name, store: {} }; }
async function boot(d) { WHO = d.name; STORE = d.store; d.h = bootHost3(); d.h.sb.VP.forgetSession = function (id) { d.forgot = id; };
  d.q = []; d.h.dom.window.vpAsk = function (words, o) { return new Promise(function (ok) { d.q.push({ words: words, o: o || {}, ok: ok }); }); };
  STORE = null; WHO = ''; await advance(50); return d; }
function gone(d) { (BUS['vp-' + CODE] || []).forEach(function (s) { if (s.who === d.name) s.live = false; }); }
/* the question on the page, and its answer: true is Let go, false is Keep playing here */
function asked(d) { return d.q.length === 1 && /another device/i.test(d.q[0].words) && d.q[0].o.yes === 'Let go' && d.q[0].o.no === 'Keep playing here'; }
async function answer(d, v) { await advance(700); var q = d.q.shift(); if (q) q.ok(v); await advance(1000); }
function saved(d) { var k = Object.keys(d.store).filter(function (x) { return /^vpHostGame-/.test(x); })[0]; return k ? JSON.parse(d.store[k]) : null; }
async function wakeUp(d) { await advance(3000); (d.h.dom.document._on.visibilitychange || []).forEach(function (f) { f({}); }); await advance(4000); }
async function reload(d) { gone(d); await boot(d); await advance(3000); return d; }
function said(name, from) { return LOG.slice(from || 0).filter(function (x) { return x.from === name; }).map(function (x) { return x.p; }); }
function kinds(name, from) { return said(name, from).map(function (p) { return p.t; }); }
function liveNight() { return DB.vp_sessions.filter(function (s) { return s.status !== 'finished'; }).length; }
var ROOMTALK = ['mode', 'state', 'cards', 'rollcall', 'idle', 'started', 'ball', 'players', 'claim_pending'];
function roomTalk(name, from) { return kinds(name, from).filter(function (t) { return ROOMTALK.indexOf(t) >= 0; }); }
function errBar(d) { return d.h.$('hostErrBar').classList.contains('show') ? d.h.$('hostErrText').textContent : ''; }

async function start(d, prize, ph) {
  var h = d.h; h.$('prizeInput').value = prize; h.$('patternSel').value = 'one'; h.$('cardsSel').value = '1'; h.$('paidSel').value = '';
  h.openLobby(); await advance(1500);
  if (ph) { ph.join(); await advance(3000); }   // the phone follows the new lobby
  h.startGame(); await advance(4000);
}
async function call(d, n) { for (var i = 0; i < n; i++) { d.h.nextBall(); await advance(6000); } }
/* device 1 runs a game with one phone in it; device 2 takes over, starts and calls three numbers */
async function takeover(opts) {
  opts = opts || {};
  BUS = {}; QUEUE = []; TIMERS = []; LOG = []; CALLS = []; SLOW = {}; LATE = {};
  ['vp_sessions', 'vp_players', 'vp_games', 'vp_game_reports', 'vp_bingo_draws', 'vp_bingo_draw_balls', 'vp_bingo_tickets', 'vp_bingo_claims'].forEach(function (t) { DB[t] = []; });
  if (opts.blank) return;   // an empty night, for a case that builds its own
  var one = await boot(device('one')), two = device('two');
  var ann = bootPhone3('Ann'); await advance(300);
  one.h.$('prizeInput').value = '$50'; one.h.$('patternSel').value = 'one'; one.h.$('cardsSel').value = '1'; one.h.$('paidSel').value = '';
  one.h.openLobby(); await advance(1500);
  ann.$('nameIn').value = 'Ann'; ann.join(); await advance(3000);
  one.h.startGame(); await advance(4000); await call(one, 2);
  if (opts.finish) { one.h.G.lastWins = [{ pid: ann.P.pid, name: 'Ann', cardNo: 1, pattern: 'one' }]; one.h.finishGame(); await advance(500); }
  if (opts.asleep) gone(one);
  if (!opts.only) { await boot(two); await advance(500); await start(two, '$99', ann); await call(two, 3); }
  return { one: one, two: two, ann: ann };
}
function ticket(ph) { return (ph.P.cards || []).map(function (c) { return c.cardNo; }).join(); }

(async function () {
  print('Control: the takeover itself, and a plain reload');
  var r = await takeover({ only: true }), had = ticket(r.ann);
  check('control: device 1 is running and the phone has its ticket', r.one.h.G.status === 'running' && r.one.h.G.idx === 1 && had !== '', [r.one.h.G.status, r.one.h.G.idx, had]);
  var at = LOG.length; await reload(r.one);
  check('a host who reloads his own live game gets it back, on the TV and the phones', r.one.h.G.status === 'running' && r.one.h.G.idx === 1 && kinds('one', at).indexOf('mode') >= 0 && kinds('one', at).indexOf('rollcall') >= 0, [r.one.h.G.status, kinds('one', at)]);
  check('with the same ticket on the phone', ticket(r.ann) === had, [had, ticket(r.ann)]);
  await call(r.one, 1);
  check('and the next number goes up', r.one.h.G.idx === 2, r.one.h.G.idx);
  SLOW['/host/bingo/deal'] = DEAD; at = LOG.length; await reload(r.one); await advance(3000);
  check('the server not answering: the game still comes back (a room never waits on a server)', r.one.h.G.status === 'running' && kinds('one', at).indexOf('mode') >= 0, r.one.h.G.status);
  SLOW = {};

  print('\nB8. Device 1 reloads while device 2 runs the room');
  r = await takeover({ asleep: true }); var live = ticket(r.ann);
  check('control: device 2 is running the room and the phone holds its ticket', r.two.h.G.status === 'running' && r.two.h.G.idx === 2 && live !== '', [r.two.h.G.status, r.two.h.G.idx, live]);
  check('control: the server finished device 1\'s draw when device 2 started', DB.vp_bingo_draws.length === 2 && !!DB.vp_bingo_draws[0].finished_at && !DB.vp_bingo_draws[1].finished_at);
  at = LOG.length; await reload(r.one); await advance(35000);
  check('it says nothing about its old game to the TV or the phones', roomTalk('one', at).length === 0, roomTalk('one', at));
  check('the phone keeps the live game\'s ticket', ticket(r.ann) === live, [live, ticket(r.ann)]);
  check('it asks the host, and the saved game is still there', asked(r.one) && !!saved(r.one) && saved(r.one).idx === 1, [r.one.q, saved(r.one) && saved(r.one).idx]);
  at = LOG.length; await reload(r.one);
  check('a second reload, unanswered, is as quiet and asks again', roomTalk('one', at).length === 0 && asked(r.one), [roomTalk('one', at), r.one.q.length]);
  await answer(r.one, true);
  check('Let go: back on the setup screen, says so, and still sends nothing', r.one.h.G.status === 'setup' && /let go/.test(errBar(r.one)) && roomTalk('one', at).length === 0, [r.one.h.G.status, errBar(r.one), roomTalk('one', at)]);
  at = LOG.length; await reload(r.one);
  check('and a reload after that is quiet and asks nothing', roomTalk('one', at).length === 0 && r.one.q.length === 0 && r.one.h.G.status === 'setup', [roomTalk('one', at), r.one.q.length]);
  await call(r.two, 1);
  check('device 2 calls on, and the night is still open', r.two.h.G.idx === 3 && !r.two.h.G.halt && liveNight() === 1, [r.two.h.G.idx, r.two.h.G.halt, liveNight()]);
  at = LOG.length; (r.one.h.dom.window._on.pagehide || []).forEach(function (f) { f({}); }); await advance(50);
  check('closing device 1\'s page does not put the ads up over the live game', kinds('one', at).indexOf('to_ads') < 0, kinds('one', at));
  at = LOG.length; await start(r.one, '$20');
  check('it can still take the room back on purpose: Open lobby, Start', r.one.h.G.status === 'running' && kinds('one', at).indexOf('started') >= 0 && errBar(r.one) === '', [r.one.h.G.status, errBar(r.one)]);

  /* a browser with BroadcastChannel (every current one): the saved game comes back through the one-tab claim,
     here after the room has connected */
  VP_ONETAB = { available: function () { return true; }, live: function () { return true; }, state: function () { return 'live'; }, claim: function () { return new Promise(function (ok) { TIMERS.push({ at: NOW + 600, fn: ok, id: -1 }); }); },
    watch: function () { return Promise.resolve(false); }, release: function () {}, notice: function () { return false; } };
  r = await takeover({ asleep: true }); live = ticket(r.ann); at = LOG.length; await reload(r.one);
  check('the same through the one-tab claim: quiet, and it asks', roomTalk('one', at).length === 0 && asked(r.one) && ticket(r.ann) === live, [roomTalk('one', at), r.one.h.G.status, errBar(r.one)]);
  at = LOG.length; await reload(r.two);
  check('CONTROL: and the device running the game gets it back', r.two.h.G.status === 'running' && r.two.h.G.idx === 2 && kinds('two', at).indexOf('rollcall') >= 0, [r.two.h.G.status, kinds('two', at)]);
  VP_ONETAB = undefined;

  var bare = readFile('venueplay/app/index.html').split('\n').filter(function (l) { return /reassertToTv\(\)/.test(l) && !/function reassertToTv|ifStillOurs\(function\(\)\{|asked and answered/.test(l); });
  check('no road puts a running game back on the TV unasked (the room server\'s reconnect is the one this rig does not run)', bare.length === 0, bare);

  print('\nB8 again, with no reload: device 1 slept through the takeover and is picked up');
  r = await takeover({ asleep: true }); live = ticket(r.ann);
  (BUS['vp-' + CODE] || []).forEach(function (s) { if (s.who === 'one') s.live = true; });
  at = LOG.length; await advance(1300); (r.one.h.dom.document._on.visibilitychange || []).forEach(function (f) { f({}); }); await advance(3000);
  check('waking it does not put the old numbers back on the TV', kinds('one', at).indexOf('state') < 0 && kinds('one', at).indexOf('mode') < 0, kinds('one', at));
  check('it asks', asked(r.one), r.one.q);
  at = LOG.length; r.two.h.G.idx; await advance(1300); (r.two.h.dom.document._on.visibilitychange || []).forEach(function (f) { f({}); }); await advance(3000);
  check('CONTROL: waking the device that IS running the game puts it back on the TV', kinds('two', at).indexOf('mode') >= 0 && kinds('two', at).indexOf('state') >= 0, kinds('two', at));

  print('\nB8 with device 1 awake: it hears device 2 call');
  r = await takeover(); live = ticket(r.ann);
  check('device 1 asked, once, when device 2 called', asked(r.one), r.one.q.length);
  at = LOG.length; r.ann.join(); await advance(3000);
  check('and until it is answered a phone that joins hears nothing from it', roomTalk('one', at).length === 0, roomTalk('one', at));
  at = LOG.length; await answer(r.one, false);
  check('Keep playing here, on the replaced device: the host took the room back on purpose', r.one.h.G.status === 'running' && kinds('one', at).indexOf('mode') >= 0 && kinds('one', at).indexOf('rollcall') >= 0, kinds('one', at));
  check('device 2 did not', r.two.h.G.status === 'running', r.two.h.G.status);

  print('\nB9. End game on device 1 while device 2 runs the room');
  function wake1() { (BUS['vp-' + CODE] || []).forEach(function (s) { if (s.who === 'one') s.live = true; }); }
  r = await takeover({ asleep: true }); live = ticket(r.ann); wake1();
  check('control: device 1 still shows its old game', r.one.h.G.status === 'running', r.one.h.G.status);
  at = LOG.length; r.one.h.tapEndGame(); await advance(1000); if (r.one.h.G.status === 'running') r.one.h.tapEndGame(); await advance(2000);
  check('nothing is sent to the TV or the phones', roomTalk('one', at).length === 0, roomTalk('one', at));
  check('the night stays open on the server, and device 2\'s draw is not finished', liveNight() === 1 && !DB.vp_bingo_draws[1].finished_at, [liveNight(), DB.vp_bingo_draws[1].finished_at]);
  check('device 1 asks instead', asked(r.one), r.one.q);
  await answer(r.one, true);
  check('Let go: its setup screen, nothing sent, the night still open', r.one.h.G.status === 'setup' && roomTalk('one', at).length === 0 && liveNight() === 1, [r.one.h.G.status, roomTalk('one', at), liveNight()]);
  check('the phone still holds the live ticket', ticket(r.ann) === live, [live, ticket(r.ann)]);
  check('signing out on device 1 later cannot close the live night: its record of the night is dropped', r.one.forgot === DB.vp_sessions[0].id, r.one.forgot);
  (function () {
    var src = readFile('venueplay/app/vp-session.js'), i = src.indexOf('  function forgetSession('), list = [{ id: 'a' }, { id: 'b', closing: true }], mine = { a: true, b: true };
    if (i < 0) { check('vp-session.js forgets one night and leaves the rest', false, 'no forgetSession'); return; }
    var fn = src.slice(i, src.indexOf('\n  }\n', i) + 5);
    new Function('_mine', 'readOpenSessions', 'writeOpenSessions', fn + 'forgetSession("a");')(mine, function () { return list; }, function (l) { list = l; });
    check('vp-session.js forgets one night and leaves the rest', JSON.stringify([list, mine]) === '[[{"id":"b","closing":true}],{"b":true}]' && /\n    forgetSession: forgetSession,/.test(src), [list, mine]);
  })();
  await call(r.two, 1);
  check('device 2 calls the next number', r.two.h.G.idx === 3 && !r.two.h.G.halt, [r.two.h.G.idx, r.two.h.G.halt]);

  r = await takeover({ asleep: true }); wake1();
  SLOW['/host/bingo/deal'] = 1500; at = LOG.length; r.one.h.tapEndGame(); await advance(700); r.one.h.tapEndGame(); await advance(3000); SLOW = {};
  check('a slow answer: the second tap waits for it, and still ends nothing', roomTalk('one', at).length === 0 && liveNight() === 1 && asked(r.one), [roomTalk('one', at), liveNight(), r.one.q.length]);
  r = await takeover({ asleep: true }); wake1();
  r.one.h.G.claims = [{ pid: 'p', name: 'Bob', cardNo: 1 }]; SLOW['/host/bingo/deal'] = 1500; at = LOG.length; r.one.h.tapEndGame(); await advance(1000); r.one.h.tapEndGame(); await advance(3000); SLOW = {};
  check('the same with a claim waiting on device 1', roomTalk('one', at).length === 0 && liveNight() === 1 && asked(r.one), [roomTalk('one', at), liveNight(), r.one.h.G.status]);

  r = await takeover({ only: true }); at = LOG.length; r.one.h.tapEndGame(); await advance(1000);
  check('CONTROL: his own live game: the first tap on End game only arms it', r.one.h.G.status === 'running' && kinds('one', at).indexOf('idle') < 0 && /Tap again/.test(r.one.h.$('endGameBtn').textContent), [r.one.h.G.status, r.one.h.$('endGameBtn').textContent]);
  r.one.h.tapEndGame(); await advance(1000);
  check('CONTROL: the second ends it: ads on the TV, night closed', r.one.h.G.status === 'setup' && kinds('one', at).indexOf('idle') >= 0 && liveNight() === 0, [r.one.h.G.status, liveNight()]);
  r = await takeover({ only: true }); r.one.h.G.claims = [{ pid: 'p', name: 'Bob', cardNo: 1 }]; at = LOG.length; r.one.h.tapEndGame(); await advance(1000);
  var warned = r.one.h.G.status === 'running'; r.one.h.tapEndGame(); await advance(1000);
  check('CONTROL: his own live game with a claim waiting: warned, then ended', warned && r.one.h.G.status === 'setup' && kinds('one', at).indexOf('idle') >= 0, [warned, r.one.h.G.status]);
  r = await takeover({ only: true, finish: true }); at = LOG.length; r.one.h.tapEndGame(); await advance(1000); r.one.h.tapEndGame(); await advance(1000);
  check('CONTROL: a game he finished himself (its draw is finished too) still ends the night', kinds('one', at).indexOf('idle') >= 0 && liveNight() === 0 && errBar(r.one) === '', [kinds('one', at), liveNight(), errBar(r.one)]);
  r = await takeover({ only: true, finish: true }); await reload(r.one);
  check('CONTROL: and comes back after a reload', r.one.h.G.status === 'running' && r.one.h.G.won === true && errBar(r.one) === '', [r.one.h.G.status, r.one.h.G.won]);
  r = await takeover({ only: true }); SLOW['/host/bingo/deal'] = DEAD; at = LOG.length; r.one.h.tapEndGame(); await advance(700); r.one.h.tapEndGame(); await advance(5000); SLOW = {};
  check('CONTROL: the server not answering: End game still ends', r.one.h.G.status === 'setup' && kinds('one', at).indexOf('idle') >= 0, [r.one.h.G.status, kinds('one', at)]);

  print('\nREVIEW MUST 1. The ONLY device, and its draw was finished under it');
  /* a slow open: the page gives up at 4 s and opens a second draw; the first open lands late and finishes the second */
  for (var late of [5000, 12000]) {
    await takeover({ only: true, blank: true });
    var solo = await boot(device('one')), ann = bootPhone3('Ann'); await advance(300);
    var h = solo.h; h.$('prizeInput').value = '$50'; h.$('patternSel').value = 'one'; h.$('cardsSel').value = '1'; h.$('paidSel').value = '';
    h.openLobby(); await advance(1500); ann.$('nameIn').value = 'Ann'; ann.join(); await advance(3000);
    LATE['/host/bingo/draw'] = late; h.startGame(); await advance(3000); LATE = {}; await advance(12000); await call(solo, 3);
    var mine = DB.vp_bingo_draws.filter(function (d) { return d.id === h.G.drawId; })[0], tk = ticket(ann);
    check('control (' + late / 1000 + ' s): the game plays on, and the draw it holds is finished', h.G.status === 'running' && h.G.idx === 2 && !!mine && !!mine.finished_at, [h.G.status, h.G.idx, mine]);
    at = LOG.length; await wakeUp(solo);
    check('waking the screen wipes nothing: the game and its save are there, and it asks', h.G.status === 'running' && h.G.idx === 2 && !!saved(solo) && saved(solo).idx === 2 && !solo.forgot && asked(solo), [h.G.status, h.G.idx, solo.q.length, solo.forgot]);
    check('and it says nothing to the room while it asks', roomTalk('one', at).length === 0, roomTalk('one', at));
    at = LOG.length; await answer(solo, false);
    check('Keep playing here: back on the TV and the phones, same ticket', h.G.idx === 2 && kinds('one', at).indexOf('mode') >= 0 && kinds('one', at).indexOf('rollcall') >= 0 && ticket(ann) === tk, [h.G.idx, kinds('one', at), tk, ticket(ann)]);
    await call(solo, 1); await wakeUp(solo);
    check('the next number goes up, and it is not asked again', h.G.idx === 3 && solo.q.length === 0, [h.G.idx, solo.q.length]);
    await reload(solo);
    check('nor after a reload', solo.h.G.status === 'running' && solo.h.G.idx === 3 && solo.q.length === 0, [solo.h.G.status, solo.h.G.idx, solo.q.length]);
    at = LOG.length; solo.h.tapEndGame(); await advance(1000); solo.h.tapEndGame(); await advance(1000);
    check('and End game ends the night', solo.h.G.status === 'setup' && kinds('one', at).indexOf('idle') >= 0 && liveNight() === 0, [solo.h.G.status, liveNight()]);
  }
  /* real balls, and the 3 am sweep or a sign-out elsewhere finishes the draw */
  r = await takeover({ only: true, blank: true }); solo = await boot(device('one')); h = solo.h;
  h.$('prizeInput').value = '$50'; h.$('patternSel').value = 'one'; h.$('callerChk').checked = true; h.openLobby(); await advance(1500); h.startGame(); await advance(4000);
  h.commitBall(7); await advance(2000); h.commitBall(8); await advance(2000);
  DB.vp_bingo_draws.forEach(function (d) { d.finished_at = new Date().toISOString(); });
  check('control: a real-balls game is running on this device', h.G.caller === true && h.G.status === 'running' && h.G.idx === 1 && !!h.G.drawId, [h.G.caller, h.G.status, h.G.idx, h.G.drawId]);
  await wakeUp(solo);
  check('real balls: nothing wiped, and it asks', h.G.status === 'running' && h.G.idx === 1 && !!saved(solo) && asked(solo), [h.G.status, h.G.idx, solo.q.length]);
  /* the question comes up under a tap meant for something else */
  r = await takeover({ asleep: true }); (BUS['vp-' + CODE] || []).forEach(function (s) { if (s.who === 'one') s.live = true; });
  r.one.h.tapEndGame(); await advance(100); var qq = r.one.q.shift(); if (qq) qq.ok(true); await advance(50);
  check('an answer within 0.6 s of the question coming up is not an answer: it asks again', r.one.h.G.status === 'running' && asked(r.one), [r.one.h.G.status, r.one.q.length]);

  print('\nREVIEW MUST 2 and SHOULD 1. End game while the server is slow');
  for (var ms of [0, 300, 900, DEAD]) {
    r = await takeover({ only: true }); r.one.h.G.claims = [{ pid: 'p', name: 'Bob', cardNo: 1 }]; SLOW['/host/bingo/deal'] = ms; await advance(3000);
    at = LOG.length; r.one.h.tapEndGame(); await advance(90); r.one.h.tapEndGame(); await advance(5000); SLOW = {};
    check('a claim waiting, a 90 ms double tap, the server ' + (ms >= DEAD ? 'not answering' : 'taking ' + ms + ' ms') + ': the night does not end', r.one.h.G.status === 'running' && liveNight() === 1 && kinds('one', at).indexOf('idle') < 0 && kinds('one', at).indexOf('claim_dropped') < 0, [r.one.h.G.status, liveNight(), kinds('one', at)]);
  }
  r = await takeover({ only: true }); await advance(3000); SLOW['/host/bingo/deal'] = 2500;
  var end = r.one.h.$('endGameBtn'), else1 = { closest: function () { return null; } };
  r.one.h.tapEndGame(); await advance(700); r.one.h.tapEndGame();
  check('while the second tap waits the button says Ending...', end.textContent === 'Ending...', end.textContent);
  (r.one.h.dom.document._on.click || []).forEach(function (f) { f({ target: else1 }); }); r.one.h.nextBall(); await advance(5000); SLOW = {};
  check('a tap on anything else calls it off: the number goes up, the game plays on, the label is back', r.one.h.G.status === 'running' && r.one.h.G.idx === 2 && liveNight() === 1 && /^End game/.test(end.textContent), [r.one.h.G.status, r.one.h.G.idx, end.textContent]);
  r.one.h.tapEndGame(); await advance(1000); r.one.h.tapEndGame(); await advance(1000);
  check('and End game still works after that', r.one.h.G.status === 'setup' && liveNight() === 0, [r.one.h.G.status, liveNight()]);

  print('');
  print(PASS + ' passed, ' + FAILN + ' failed');
  if (FAILN) throw new Error(FAILN + ' check(s) failed');
  print('ALL ' + PASS + ' CHECKS PASSED');
})().catch(function (e) { print('RIG ERROR ' + e + '\n' + (e && e.stack)); throw e; });
