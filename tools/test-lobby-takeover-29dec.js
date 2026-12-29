/* A NEW LOBBY BELONGS TO THE DEVICE THAT OPENED IT (review of r16/bingo-device-29dec, point 2; 29 Dec 2026;
   builds/lobby-takeover-29dec.md).

   Device 1 runs the bingo. Device 2 taps "Open the lobby here" and has only the LOBBY open: nothing on the server said so, so
     - End game on device 1 closed the night under the new lobby (device 2 could call, but no phone could hold a ticket)
     - reloading device 1 took the TV and the phones back
   The same with a game device 1 had already WON, and with device 1's own lobby. The night now keeps which console opened it
   (vp_sessions.console_holders, migration 110) and a console asks before it speaks for the night or ends it.

   Two REAL consoles, a REAL phone page and the REAL Worker handlers, /session and /session/close included.
   The rig is tools/test-bingo-old-device-29dec.js's, read out of it, so there is one copy.

   Run from the repo root:  jsc tools/test-lobby-takeover-29dec.js */
(function () {
  var src = readFile('tools/test-bingo-old-device-29dec.js'), end = src.indexOf('\n(async function () {');
  if (end < 0) throw new Error('the rig in test-bingo-old-device-29dec.js has moved');
  (0, eval)(src.slice(0, end));
})();
/* ---- the real routes the older rig stands in for ---- */
var NOHOLD = false, OLDPAGE = '', _w = worker, BODIES = [];
worker = async function (path, body, headers, who) {
  var p = path.split('?')[0], h = headers || {};
  var req = { _body: body || {}, url: 'https://game.test' + path, headers: { get: function (k) { return h[k] == null ? '' : h[k]; } } };
  var real = { '/session': handleCreateSession, '/host/bingo/draw': handleBingoDrawStartForVenue, '/host/bingo/finish': handleBingoFinish, '/host/running': handleHostRunning,
    '/host/night': (typeof handleHostNight === 'function') ? handleHostNight : null }[p];
  if (p === '/session' || p === '/session/close' || p === '/host/night') BODIES.push({ p: p, b: body });
  if (!real) return _w(path, body, headers, who);
  if (who === 'host') CALLS.push(p);
  try { return await real(req, ENV, json); } catch (e) { return { status: (e && e.status) || 500, body: { error: String(e && e.message) } }; }
};
readJson = async function (req) { return (req && req._body) || (req && req.json ? await req.json() : {}); };   // the draw's front door hands its body on
var _dbFetch = fetch;
fetch = async function (url, opts) {   // a database from before migration 110
  if (NOHOLD && /vp_sessions/.test(String(url)) && /console_holders/.test(String(url) + String((opts && opts.body) || ''))) return resp(400, { code: '42703', message: 'no such column' });
  return _dbFetch(url, opts);
};
/* ---- the real vp-session.js functions, each device with its own storage ---- */
var VS = readFile('venueplay/app/vp-session.js'), VL = readFile('venueplay/app/vp-lobby.js');
function lift1(name) { var i = VS.indexOf('  function ' + name + '('); return i < 0 ? 'var ' + name + ';' : VS.slice(i, VS.indexOf('\n  }\n', i) + 5); }
function realNight(d) {
  var store = d.store, ls = { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { if (d.nostore) throw new Error('blocked'); store[k] = String(v); }, removeItem: function (k) { delete store[k]; } };
  var client = { auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: 'tok', user: { id: 'u' } } } }); } } };
  var f = function (url, o) { return worker(String(url).replace(/^https?:\/\/[^\/]+/, ''), JSON.parse(o.body), {}, 'host').then(function (r) { return { status: r.status, ok: r.status < 300, json: function () { return Promise.resolve(r.body); } }; }); };
  return new Function('localStorage', 'getClient', 'fetch', 'gameApiCall', 'root', 'setInterval', 'clearInterval', 'setTimeout',
    'var GAME_API="https://game.test", OPEN_KEY="vpOpenSessions", LEGACY_KEY="vpOpenSession", _ctx=null, _mine={}, _stampIv=null, _devId="", HELD_FOR_MS=60000, STAMP_EVERY_MS=20000;' +
    ['readOpenSessions', 'writeOpenSessions', 'currentUid', 'heldByAnotherPage', 'stampMine', 'consoleDevice', 'nightHold', 'nightSay', 'closeBody', 'noteOpenSession', 'closeOpenSessions', 'closeSession', 'closeNotStored', 'forgetSession', 'nightWords', 'nightHeld'].map(lift1).join('\n') +
    'return { consoleDevice:consoleDevice, nightHold:nightHold, nightSay:nightSay, noteOpenSession:noteOpenSession, closeOpenSessions:closeOpenSessions, closeSession:closeSession, forgetSession:forgetSession, nightWords:nightWords, nightHeld:nightHeld };')(
    ls, function () { return client; }, f, function (p) { return (HUNG && p === '/host/night') ? new Promise(function () {}) : d.VP.gameApiCall.apply(null, arguments); }, { crypto: globalThis.crypto }, function () { return 0; }, function () {}, fSetTimeout);
}
var HUNG = false;   // the sign-in token never comes back: no request, no error, no time limit of its own
var DEV = null, _runPage2 = runPage;
runPage = function (s, sb, names) {
  if (DEV && sb.VP) {
    var d = DEV, n = realNight(d); d.VP = sb.VP; d.night = n;
    Object.keys(n).forEach(function (k) { if (typeof n[k] === 'function' && !(d.old && (k === 'consoleDevice' || k === 'nightHold'))) sb.VP[k] = n[k]; });
    var w = sb.VP === undefined ? {} : (d.win || {});
    w.localStorage = { getItem: function () { return null; }, setItem: function () {}, removeItem: function () {} };
    w.fetch = function (url) { return worker(String(url).replace(/^https?:\/\/[^\/]+/, ''), {}, {}, d.name).then(function (r) { return { status: r.status, ok: r.status < 300, json: function () { return Promise.resolve(r.body); } }; }); };
    new Function('window', VL)(w); if (d.win) d.win.VP_LOBBY = w.VP_LOBBY;
    names = names.concat(['cancelLobby', 'tapCloseLobby'].filter(function (x) { return s.indexOf('function ' + x + '(') >= 0; }));
  }
  return _runPage2(s, sb, names);
};
var _md = makeDom; makeDom = function (q, st) { var d = _md(q, st); if (DEV) DEV.win = d.window; return d; };
var _boot = boot;
boot = async function (d) { DEV = d; try { await _boot(d); } finally { DEV = null; } d.h.sb.VP.forgetSession = function (id) { d.forgot = id; if (d.night.forgetSession) d.night.forgetSession(id); }; return d; };
function closeLobbyTap(d) { (d.h.tapCloseLobby || d.h.cancelLobby)(); }
function wake(name) { (BUS['vp-' + CODE] || []).forEach(function (s) { if (s.who === name) s.live = true; }); }
function night() { return DB.vp_sessions[DB.vp_sessions.length - 1]; }
function holder() { var c = night() && night().console_holders; return (c && c.bingo90 && c.bingo90.id) || ''; }

/* device 1: how = 'running' | 'won' | 'lobby'. Then device 2 opens the lobby, and nothing more. */
async function setup(how, o) {
  o = o || {}; NOHOLD = !!o.nohold; BODIES = [];
  await takeover({ blank: true });
  var one = device('one'), two = device('two'); one.old = o.old1; two.old = o.old2;
  await boot(one); var ann = bootPhone3('Ann'); await advance(300);
  one.h.$('prizeInput').value = '$50'; one.h.$('patternSel').value = 'one'; one.h.$('cardsSel').value = '1'; one.h.$('paidSel').value = '';
  one.h.openLobby(); await advance(1500); ann.$('nameIn').value = 'Ann'; ann.join(); await advance(3000);
  if (how !== 'lobby') { one.h.startGame(); await advance(4000); await call(one, 2); }
  if (how === 'won') { one.h.G.lastWins = [{ pid: ann.P.pid, name: 'Ann', cardNo: 1, pattern: 'one' }]; one.h.finishGame(); await advance(500); }
  if (!o.awake) gone(one);
  if (!o.only) {
    if (o.stay) await advance(o.stay); await boot(two); await advance(o.stay ? 5000 : 500);
    two.h.$('prizeInput').value = '$99'; two.h.$('patternSel').value = 'one'; two.h.$('cardsSel').value = '1'; two.h.$('paidSel').value = '';
    two.h.openLobby(); if (o.stay) return { one: one, two: two, ann: ann }; await advance(1500); ann.join(); await advance(3000);
  }
  return { one: one, two: two, ann: ann };
}
/* device 2 presses Start and calls: does the room really have a game? */
async function goesOn(label, r) {
  r.two.h.startGame(); await advance(4000); await call(r.two, 2);
  var t = lastDraw() ? ticketsOf(lastDraw().id, r.ann.P.pid) : [];
  check(label + ': device 2 starts, calls, and the phone holds a ticket from ITS game', r.two.h.G.status === 'running' && r.two.h.G.idx === 1 && !r.two.h.G.halt && t.length === 1 && ticket(r.ann) === String(t[0].card_no),
    [r.two.h.G.status, r.two.h.G.idx, r.two.h.G.halt, t.length, ticket(r.ann)]);
}
/* a trivia or musical console: the page's own functions, the real vp-pickup.js and vp-lobby.js, over the real Worker */
var PAGES = { trivia: readFile('venueplay/app/trivia/host.html'), musical: readFile('venueplay/app/musical/host.html') }, PICK = readFile('venueplay/app/vp-pickup.js');
function liftP(src, name) { var i = src.indexOf('\n  function ' + name + '('); if (i < 0) return ''; var j = src.indexOf('\n  }\n', i), l = src.indexOf('\n', i + 1); return /\}\s*(\/\/.*|\/\*.*)?$/.test(src.slice(i + 1, l)) ? src.slice(i, l) : src.slice(i, j + 5); }
function page(fmt, d, was) {
  var src = PAGES[fmt], P = { d: d, said: [], moved: 0, asked: 0, answer: true };
  d.VP = { gameApiCall: function (path, b, ms) { return new Promise(function (ok, no) { fSetTimeout(function () { no(new Error('timed out')); }, ms || 4000); if (!((SLOW[path] || 0) >= DEAD)) worker(path, b, {}, 'host').then(function (r) { ok({ status: r.status, json: r.body }); }); }); } };
  P.night = realNight(d);
  P.post = function (path, b) { if ((SLOW[path] || 0) >= DEAD) return new Promise(function (ok, no) { fSetTimeout(function () { no(new Error('no answer')); }, 15000); }); return worker(path, b, {}, 'host').then(function (r) { if (r.status >= 300) { var e = new Error(r.body.error); e.status = r.status; throw e; } return r.body; }); };
  var win = { crypto: globalThis.crypto, setTimeout: fSetTimeout, addEventListener: function () {}, document: { addEventListener: function () {} }, localStorage: { getItem: function (k) { return k in d.store ? d.store[k] : null; }, setItem: function (k, v) { d.store[k] = String(v); }, removeItem: function (k) { delete d.store[k]; } },
    fetch: function (u) { return worker(String(u).replace(/^https?:\/\/[^\/]+/, ''), {}, {}, 'x').then(function (r) { return { status: r.status, ok: r.status < 300, json: function () { return Promise.resolve(r.body); } }; }); } };
  win.window = win; win.VP = Object.assign({}, P.night, { askOnPage: function (t, x) { P.asked++; P.words = t + ' ' + x; return Promise.resolve(P.answer); } });
  new Function('window', 'setInterval', PICK)(win, function () { return 1; }); new Function('window', VL)(win); P.PK = win.VP_PICKUP;
  var G = P.G = { venueId: VENUE, venue: { slug: '' }, slug: '', status: 'setup', sessionId: '', joinCode: '', gameId: '', consoleId: P.PK.newId(), board: [], players: {} };
  var say = function (m) { P.said.push(m.t); }, no = function () {}, el = { value: '', options: [], style: {}, querySelector: function () { return null; } };
  var env = { window: win, VP: win.VP, VP_PICKUP: win.VP_PICKUP, VP_LOBBY: win.VP_LOBBY, VP_GAME_API: 'https://game.test', G: G, DEMO: '', $: function () { return el; }, _roomSlug: '',
    apiPost: P.post, gameOnAsk: P.post, bcast: say, send: say, gsend: say, sendState: no, renderConsole: no, renderJoinCounts: no, openGameChannel: no, hostError: function (w) { P.err = w; }, clearErrForAction: no, stopLobbyWatch: no, startLobbyWatch: no,
    setsReady: function () { return Promise.resolve(); }, syncSetCount: no, renderPaperSetup: no, paintRoundQs: no, readSettings: no, releasePodium: no, playerCount: function () { return 0; }, saveTrivia: no, clearTrivia: no, PL_OPTS: [], selectPlaylist: no, libLoaded: true, _fbSid: '' };
  var names = ['sayWho', 'nightGuard', 'openSession', 'lobbyKey', 'saveLobby', 'clearLobby', 'restoreTriviaLobby', 'restoreMusicLobby', 'openLobby', 'cancelLobby', 'closeNight'], ks = Object.keys(env);
  var ex = new Function(ks.join(','), names.map(function (n) { return liftP(src, n); }).join('\n') + '\nreturn { openLobby:openLobby, cancelLobby:cancelLobby, closeNight:closeNight, restore:' + (fmt === 'trivia' ? 'restoreTriviaLobby' : 'restoreMusicLobby') + ', guard:(typeof nightGuard==="function" ? nightGuard : function(f){ f(); }) };').apply(null, ks.map(function (k) { return env[k]; }));
  /* the buttons as the page wires them, and what the page hands vp-pickup.js */
  var close = /\$\("cancelLobbyBtn"\)\.addEventListener\("click", ([\s\S]*?)\);\n/.exec(src)[1];
  P.tapClose = new Function('cancelLobby', 'nightGuard', 'return (' + close + ')')(ex.cancelLobby, ex.guard);
  P.tapEnd = function () { var end = function () { say({ t: 'idle' }); G.status = 'setup'; ex.closeNight(null); }; if (fmt === 'trivia' ? /function toAds\(\)\{ nightGuard\(function\(\)\{\n\s*endGameToAds\(\)/.test(src) : /nightGuard\(endGameAsked\);/.test(src)) ex.guard(end); else end(); };
  var nid = /nightId:(function\([a-z]*\)\{.*?\}),\s*(?:\/\/.*)?\n/.exec(src), sid = /sessionId:(function\(\)\{ return \(G\.gameId.*?\}),\n/.exec(src);
  P.arm = function () { P.PK.arm({ post: P.post, venueId: VENUE, format: fmt === 'trivia' ? 'trivia' : 'musical_bingo', cid: function () { return G.consoleId; }, onMoved: function () { P.moved++; },
    sessionId: new Function('G', 'return ' + sid[1])(G), nightId: nid ? new Function('G', 'DEMO', 'return ' + nid[1])(G, '') : undefined }); };
  P.openLobby = ex.openLobby; P.restore = ex.restore;
  return P;
}
async function endTwice(d) { d.h.tapEndGame(); await advance(1000); if (!d.q.length) d.h.tapEndGame(); await advance(4000); }

(async function () {
  var r, at, how;
  for (how of ['running', 'won']) {
    print('\nDevice 1\'s game is ' + how + '. Device 2 has only the lobby open');
    r = await setup(how);
    check('control: device 2 is in its lobby on the same night, the phone is in it', r.two.h.G.status === 'lobby' && liveNight() === 1 && r.two.h.G.sessionId === night().id && Object.keys(r.two.h.G.players).length === 1, [r.two.h.G.status, liveNight()]);
    wake('one'); at = LOG.length; await endTwice(r.one);
    check('End game on device 1 sends nothing to the TV or the phones', roomTalk('one', at).length === 0, roomTalk('one', at));
    check('the night stays open, and device 1 asks the host', liveNight() === 1 && asked(r.one), [liveNight(), r.one.q.length]);
    await answer(r.one, true);
    check('Let go: setup, nothing sent', r.one.h.G.status === 'setup' && roomTalk('one', at).length === 0 && liveNight() === 1, [r.one.h.G.status, roomTalk('one', at)]);
    await goesOn('after that', r);

    r = await setup(how); at = LOG.length; await reload(r.one); await advance(35000);
    check('reloading device 1 takes nothing back: no mode, no old numbers, no roll call', roomTalk('one', at).length === 0, roomTalk('one', at));
    check('it asks, and its save is still there', asked(r.one) && !!saved(r.one), [r.one.q.length, !!saved(r.one)]);
    await goesOn('after the reload', r);

    r = await setup(how); wake('one'); at = LOG.length; await r.one.night.closeOpenSessions(); await advance(500);
    check('signing out on device 1, never asked, leaves the night open', liveNight() === 1, liveNight());
    await goesOn('after the sign-out', r);
    r = await setup(how); wake('one'); await advance(3000); at = LOG.length; (r.one.h.$('signoutBtn')._on.click || []).forEach(function (f) { f({}); }); await advance(4000);
    check('the Sign out button on device 1 sends the room nothing, and asks', roomTalk('one', at).length === 0 && liveNight() === 1 && asked(r.one), [roomTalk('one', at), liveNight(), r.one.q.length]);
  }
  r = await setup('running', { awake: true }); await advance(35000);
  check('device 1 awake beside it: hears the new lobby and asks inside a minute, with no tap', asked(r.one) && r.two.q.length === 0, [r.one.q.length, r.two.q.length]);

  print('\nDevice 1 had only a lobby too');
  r = await setup('lobby'); at = LOG.length; await reload(r.one); await advance(3000);
  check('reload: quiet, and it asks', roomTalk('one', at).length === 0 && asked(r.one), [roomTalk('one', at), r.one.q.length]);
  await answer(r.one, true); await advance(500);
  check('Let go: setup, the night still open', r.one.h.G.status === 'setup' && liveNight() === 1 && roomTalk('one', at).length === 0, [r.one.h.G.status, liveNight()]);
  await goesOn('after that', r);
  r = await setup('lobby'); wake('one'); at = LOG.length; closeLobbyTap(r.one); await advance(4000);
  check('Close lobby on device 1: nothing sent, the night stays open, it asks', roomTalk('one', at).length === 0 && liveNight() === 1 && asked(r.one), [roomTalk('one', at), liveNight(), r.one.q.length]);
  r = await setup('lobby'); r.two.h.startGame(); await advance(4000); await call(r.two, 1); at = LOG.length; await reload(r.one); await advance(3000);
  check('device 2 has already started: device 1\'s reloaded lobby does not send the live game to the ads', roomTalk('one', at).length === 0, roomTalk('one', at));

  print('\nNobody is ever locked out');
  r = await setup('running'); await reload(r.one); await advance(1000); at = LOG.length; await answer(r.one, false);
  check('Keep playing here takes the TV and phones back', r.one.h.G.status === 'running' && kinds('one', at).indexOf('mode') >= 0 && kinds('one', at).indexOf('rollcall') >= 0, kinds('one', at));
  await advance(3000); await wakeUp(r.one);
  check('and it is not asked again', r.one.q.length === 0, r.one.q.length);
  await advance(35000);
  check('device 2 is asked now, and can say Keep playing here too', asked(r.two), r.two.q.length);
  await answer(r.two, false); await goesOn('device 2 kept it', r);
  r = await setup('running'); gone(r.two); await reload(r.one); await answer(r.one, false); await advance(1000); at = LOG.length; await endTwice(r.one);
  check('device 2 died in its lobby: device 1 keeps playing and its End game ends the night', r.one.h.G.status === 'setup' && kinds('one', at).indexOf('idle') >= 0 && liveNight() === 0, [r.one.h.G.status, liveNight(), r.one.q.length]);
  r = await setup('running'); gone(r.two); await reload(r.one); SLOW['/host/night'] = DEAD; await answer(r.one, false); await advance(5000); SLOW = {}; await wakeUp(r.one); at = LOG.length; await endTwice(r.one);
  check('Keep playing here while the server is not answering counts too: not asked again, End game ends the night', r.one.q.length === 0 && r.one.h.G.status === 'setup' && liveNight() === 0, [r.one.q.length, r.one.h.G.status, liveNight()]);
  r = await setup('lobby'); await reload(r.one); await answer(r.one, false); await advance(1500);
  r.ann.join(); await advance(3000); r.one.h.startGame(); await advance(4000); await call(r.one, 1);
  check('a kept lobby starts and plays, and the phone gets its ticket', r.one.h.G.status === 'running' && r.one.h.G.idx === 0 && ticketsOf(lastDraw().id, r.ann.P.pid).length === 1, [r.one.h.G.status, r.one.h.G.idx]);

  print('\nOne device, nobody else: exactly as before, and never asked');
  for (var mode of ['normal', 'before migration 110', 'the server not answering', 'storage blocked']) {
    var o = { only: true, awake: true, nohold: mode === 'before migration 110' };
    r = await setup('lobby', o); if (mode === 'storage blocked') r.one.nostore = true; if (mode === 'the server not answering') SLOW['/host/night'] = DEAD;
    at = LOG.length; await reload(r.one); await advance(4000);
    check(mode + ': a reloaded lobby comes back to the TV and phones', r.one.h.G.status === 'lobby' && kinds('one', at).indexOf('mode') >= 0 && kinds('one', at).indexOf('rollcall') >= 0 && !r.one.q.length, [r.one.h.G.status, kinds('one', at), r.one.q.length]);
    r.one.h.startGame(); await advance(4000); await call(r.one, 2); await reload(r.one); await advance(4000); await call(r.one, 1);
    check(mode + ': a reloaded game comes back and calls on', r.one.h.G.status === 'running' && r.one.h.G.idx === 2 && !r.one.q.length, [r.one.h.G.status, r.one.h.G.idx, r.one.q.length]);
    at = LOG.length; await endTwice(r.one);
    check(mode + ': End game ends the night', r.one.h.G.status === 'setup' && kinds('one', at).indexOf('idle') >= 0 && liveNight() === 0, [r.one.h.G.status, liveNight()]);
    r.one.h.openLobby(); await advance(1500); closeLobbyTap(r.one); await advance(4000);
    check(mode + ': Close lobby closes the night', r.one.h.G.status === 'setup' && liveNight() === 0 && !r.one.q.length, [r.one.h.G.status, liveNight()]);
    SLOW = {}; NOHOLD = false;
  }
  r = await setup('running', { only: true, awake: true }); at = LOG.length; closeLobbyTap(r.one); await advance(500);
  check('Close lobby landing on a running game does nothing', r.one.h.G.status === 'running' && kinds('one', at).indexOf('idle') < 0, [r.one.h.G.status, kinds('one', at)]);
  /* the lobby's own /session is slow: nobody else is here, and hearing a console meanwhile must not ask */
  r = await setup('running'); await answer(r.one, true); gone(r.two); var slowTwo = r.two;
  var w0 = worker; worker = function (p, b, h, w) { if (p === '/session' && w === 'host') return new Promise(function (ok) { fSetTimeout(function () { w0(p, b, h, w).then(ok); }, 9000); }); return w0(p, b, h, w); };
  await reload(r.one); await answer(r.one, false); await advance(25000); wake('two'); slowTwo.h.openLobby(); await advance(500); slowTwo.h.onMsg({ t: 'host_here' }); await advance(6000);
  check('device 2 taps Open lobby again on slow wifi: not asked about the night it is just taking', slowTwo.q.length === 0, slowTwo.q.length);
  worker = w0; await advance(6000);
  check('...and it has it once the server answers', holder() === slowTwo.h.sb.VP.consoleDevice() && slowTwo.q.length === 0, [holder(), slowTwo.q.length]);
  r = await setup('won', { only: true, awake: true }); await r.one.night.closeOpenSessions(); await advance(300);
  check('signing out on the only device closes the night', liveNight() === 0, liveNight());

  print('\nA page from before this release');
  r = await setup('running', { old2: true, awake: true }); await advance(35000);
  check('an old page opens the lobby: the record of device 1 is taken off, so device 2 is never told it was replaced', holder() === '' && r.two.q.length === 0, [holder(), r.two.q.length]);
  await goesOn('an old page', r);
  r = await setup('running', { old1: true }); at = LOG.length; wake('one'); await endTwice(r.one);
  check('control: an old page on device 1 still ends the night (it cannot be told apart)', liveNight() === 0, liveNight());

  print('\nThe Worker\'s answers');
  async function ask(b) { return worker('/host/night', b, {}, 'host'); }
  function S(x) { return Object.assign({ session_id: night().id, format: 'bingo' }, x); }
  var X = 'cAAAAAAAAAAAA', Y = 'cBBBBBBBBBBBB';
  r = await setup('running', { only: true, awake: true }); var me = r.one.h.sb.VP.consoleDevice ? r.one.h.sb.VP.consoleDevice() : '';
  check('the opener holds it, another console does not', (await ask(S({ console_id: me }))).body.hold === 'mine' && (await ask(S({ console_id: X }))).body.hold === 'other', holder());
  check('asking changes nothing', holder() === me && me !== '', [holder(), me]);
  check('the same DEVICE on another console page is not another device', (await ask(S({ console_id: X, device: me }))).body.hold === 'mine');
  check('a take is written', (await ask(S({ console_id: X, take: true }))).body.hold === 'mine' && holder() === X, holder());
  var c = await worker('/session/close', { session_id: night().id, format: 'bingo', console_id: Y }, {}, 'host');
  check('/session/close from the replaced console: kept, night open, draw open', c.body.status === 'kept' && liveNight() === 1 && !lastDraw().finished_at, c.body);
  await worker('/session', { venue_id: VENUE, format: 'trivia', console_id: Y, take: true }, {}, 'host');
  check('a trivia lobby on another device is the newest: the bingo console no longer holds the night', (await ask(S({ console_id: X }))).body.hold === 'other');
  check('no console id, or a silly one: 400, nothing written', (await ask(S({}))).status === 400 && (await ask(S({ console_id: '<b>' }))).status === 400);
  var keep = requireStaff; requireStaff = async function () { throw httpError(403, 'Not authorised'); };
  check('not staff at that venue: 403', (await ask(S({ console_id: X, take: true }))).status === 403); requireStaff = keep;
  c = await worker('/session/close', { session_id: night().id }, {}, 'host');
  check('a close that names no console is exactly as before', c.body.status === 'finished' && liveNight() === 0, c.body);
  check('a closed night with nothing else on: closed', (await ask(S({ console_id: X }))).body.hold === 'closed');
  var oldId = night().id; await worker('/session', { venue_id: VENUE, format: 'bingo', console_id: Y, take: true }, {}, 'host');
  check('a closed night, and another console has a new one open: new_night', (await ask({ session_id: oldId, format: 'bingo', console_id: X })).body.hold === 'new_night');
  check('...unless this console opened that one', (await ask({ session_id: oldId, format: 'bingo', console_id: Y })).body.hold === 'mine');
  c = await worker('/session', { venue_id: VENUE, format: 'bingo', console_id: X }, {}, 'host');
  check('/session from a replaced console that is only coming back: told so, and nothing is rewritten', c.body.hold === 'other' && c.body.session_id === night().id && holder() === Y, [c.body, holder()]);

  for (var fmt of ['trivia', 'musical']) {
    print('\nThe same on the ' + fmt + ' console (the real vp-pickup.js, and the page\'s own open, close and restore)');
    var F = fmt === 'trivia' ? 'trivia' : 'musical_bingo', A, B;
    var two = async function (o) {   // A opens a lobby; B opens the lobby over it (o.game: A's round is running; o.only: no B)
      o = o || {}; await takeover({ blank: true }); NOHOLD = !!o.nohold;
      A = page(fmt, device('A')); A.openLobby(); await advance(500); A.arm();
      if (o.game) DB.vp_games.push({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', session_id: night().id, seq: 1, format: F, status: 'running', started_at: new Date().toISOString() });
      if (o.game) { A.G.gameId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'; A.G.status = fmt === 'trivia' ? 'question' : 'running'; }
      if (!o.only) { B = page(fmt, device('B')); await advance(1000); B.openLobby(); await advance(500); B.arm(); }
      A.said = []; };
    await two(); check('control: both lobbies are on the one night, and it is B\'s', B.G.sessionId === A.G.sessionId && liveNight() === 1 && B.PK.isDown() === false && ((night().console_holders || {})[F] || {}).id === B.G.consoleId, night().console_holders);
    A.answer = false; A.tapClose(); await advance(4000);
    check('Close lobby on A: it asks; No: nothing sent, the night open', !A.said.length && liveNight() === 1 && A.asked === 1, [A.said, liveNight(), A.asked]);
    await two({ game: true }); A.answer = false; A.tapEnd(); await advance(4000);
    check('End game on A with its round still on: the same', !A.said.length && liveNight() === 1 && A.asked === 1, [A.said, liveNight(), A.moved]);
    await two(); A.PK.heard(B.G.consoleId); await advance(1000);
    check('A hears B\'s console: it stands down, B does not', A.moved === 1 && !A.said.length && B.moved === 0, [A.moved, B.moved]);
    await two(); await A.night.closeOpenSessions(); await advance(300);
    check('A signs out, never asked: the night stays open', liveNight() === 1, liveNight());
    await two(); A = page(fmt, A.d, A); A.answer = false; A.restore(); await advance(1000);
    check('A reloads: asked, Leave it: a setup screen, nothing sent, the night still B\'s', A.asked === 1 && A.G.status === 'setup' && !A.said.length && night().console_holders[F].id === B.G.consoleId, [A.asked, A.G.status, A.said]);
    await two(); A = page(fmt, A.d, A); A.answer = true; A.restore(); await advance(1000); A.arm();
    check('A reloads: Open the lobby here: its lobby is back and the night is A\'s', A.asked === 1 && A.G.status === 'lobby' && A.said.indexOf('mode') >= 0 && night().console_holders[F].id === A.G.consoleId, [A.asked, A.G.status, A.said]);
    await two(); A = page(fmt, A.d, A); SLOW['/session'] = DEAD; A.restore(); await advance(1000); A.arm(); A.PK.check(); await advance(1000); SLOW = {};
    check('...and is not stood down again while its own /session is still on its way', A.G.status === 'lobby' && A.moved === 0, [A.G.status, A.moved]);
    A.tapClose(); await advance(4000);
    check('...and its Close lobby closes the night: never locked out', liveNight() === 0 && A.moved === 0, [liveNight(), A.moved]);
    for (var m2 of ['normal', 'before migration 110', 'the server not answering']) {
      await two({ only: true, nohold: m2 === 'before migration 110' }); if (m2 === 'the server not answering') SLOW['/host/night'] = SLOW['/host/running'] = DEAD;
      A = page(fmt, A.d, A); A.restore(); await advance(4000); A.arm(); A.PK.check(); await advance(16000);
      check(m2 + ', one device: a reloaded lobby comes back with no question', A.asked === 0 && A.G.status === 'lobby' && A.moved === 0, [A.asked, A.G.status, A.moved]);
      A.tapClose(); await advance(4000);
      check(m2 + ', one device: Close lobby closes the night, once', liveNight() === 0 && A.said.filter(function (t) { return t === 'idle'; }).length === 1, [liveNight(), A.said]); SLOW = {}; NOHOLD = false;
    }
    /* a reload with a round on, whose new page has a new console id: the same device is never "another device" */
    await two({ only: true, game: true }); var run = null; A = page(fmt, A.d, A);
    A.PK.find(A.post, VENUE, F).then(function (x) { run = x; }); await advance(500);
    check('one device, a reload mid-round under a new console id: restored, not asked', !!run && run.holder !== A.G.consoleId && A.PK.decide({ sessionId: night().id, cid: A.G.consoleId }, run) === 'restore', run);
    var other = page(fmt, device('C'));
    check('CONTROL: on another device it is asked', other.PK.decide({ sessionId: night().id, cid: 'cZZZZZZZZZ' }, run) === 'ask');
  }

  /* ---- review of 29 Dec: MUST 1 and SHOULD 1 to 4 ---- */
  async function quizOver(fmt, how) {   // B's bingo (how: 'game' | 'lobby'), then the quiz host's lobby and round on Q, then B: Keep playing here
    await takeover({ blank: true }); BODIES = []; var B = await boot(device('one')), F = fmt === 'trivia' ? 'trivia' : 'musical_bingo'; await advance(300);
    B.h.$('prizeInput').value = '$50'; B.h.$('patternSel').value = 'one'; B.h.$('cardsSel').value = '1'; B.h.openLobby(); await advance(1500);
    if (how === 'game') { B.h.startGame(); await advance(4000); await call(B, 1); }
    gone(B); await advance(1000); var Q = page(fmt, device('Q')); Q.openLobby(); await advance(500); Q.arm();
    var g = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', session_id: night().id, seq: 9, format: F, status: 'running', started_at: new Date().toISOString() }; DB.vp_games.push(g);
    Q.G.gameId = g.id; Q.G.status = fmt === 'trivia' ? 'question' : 'running'; await advance(1000);
    await reload(B); var words = (B.q[0] || {}).words || ''; await answer(B, false); await advance(3000); Q.said = [];
    return { B: B, Q: Q, g: g, words: words };
  }
  for (fmt of ['trivia', 'musical']) for (how of ['game', 'lobby']) {
    var lab = fmt + ', a leftover bingo ' + how + ' kept, its tablet then flat: ';
    print('\nMUST 1. ' + lab);
    var z = await quizOver(fmt, how);
    check(lab + 'the box said a quiz is on', (fmt === 'trivia' ? /Trivia is running/ : /Musical bingo is running/).test(z.words), z.words.slice(-160));
    check(lab + 'Keep playing here did not end the running round', z.g.status === 'running', z.g.status);
    gone(z.B); z.Q.answer = false; z.Q.tapEnd(); await advance(4000);
    check(lab + 'End game asks the quiz host; No leaves everything alone', z.Q.asked === 1 && !z.Q.said.length && liveNight() === 1 && z.Q.moved === 0, [z.Q.asked, z.Q.said, liveNight(), z.Q.moved]);
    z.Q.answer = true; z.Q.tapEnd(); await advance(4000);
    check(lab + 'Yes: End game ends the night', z.Q.asked === 2 && z.Q.said.indexOf('idle') >= 0 && liveNight() === 0, [z.Q.asked, z.Q.said, liveNight()]);
    z = await quizOver(fmt, how); gone(z.B); SLOW['/host/night'] = DEAD; z.Q.tapEnd(); await advance(8000); SLOW = {};
    check(lab + 'nobody can say whose night it is: End game still ends it', liveNight() === 0 && z.Q.asked === 0, [liveNight(), z.Q.asked]);
    z = await quizOver(fmt, how); gone(z.B); await z.Q.night.closeOpenSessions(); await advance(300);
    check(lab + 'signing out where the round is running ends the night, as the page says it will', liveNight() === 0, liveNight());
  }
  await quizOver('trivia', 'lobby'); z = await quizOver('trivia', 'lobby'); z.g.status = 'finished'; z.Q.PK.check(); await advance(1000);
  check('a quiz the other device has really ended: its console is told', z.Q.moved === 1, z.Q.moved);
  r = await setup('running'); SLOW['/host/night'] = DEAD; await reload(r.one); await advance(4000); await endTwice(r.one); await advance(5000); SLOW = {};
  check('bingo: the same, a host who is told nothing is not refused in silence', r.one.h.G.status === 'setup' && liveNight() === 0, [r.one.h.G.status, liveNight()]);
  for (fmt of ['trivia', 'musical']) {   // replaced, no round of its own running, and the server not saying whose night it is
    await takeover({ blank: true }); A = page(fmt, device('A')); A.openLobby(); await advance(500); A.arm(); B = page(fmt, device('B')); await advance(1000); B.openLobby(); await advance(500);
    SLOW['/host/night'] = DEAD; A.tapClose(); await advance(8000); SLOW = {};
    check(fmt + ': Close lobby with nobody able to say whose night it is closes it, never kept in silence', A.G.status === 'setup' && liveNight() === 0, [A.G.status, liveNight()]);
  }
  /* a picture round has no game row on the server, so nobody can say it has ended */
  z = await quizOver('trivia', 'lobby'); z.g.status = 'finished'; z.Q.G.gameId = ''; z.Q.PK.check(); await advance(1000);
  check('a picture round is not stood down in the middle by a leftover bingo tablet', z.Q.moved === 0, z.Q.moved);
  gone(z.B); z.Q.tapEnd(); await advance(4000);
  check('...and its End game asks, and ends the night', z.Q.asked === 1 && liveNight() === 0, [z.Q.asked, liveNight()]);
  /* a close that waited: tapped before the other device came, sent after */
  await takeover({ blank: true }); A = page('trivia', device('A')); A.openLobby(); await advance(500); SLOW = {}; var w1 = worker, lost = true;
  worker = function (p, b, h, w) { return lost && p === '/session/close' ? Promise.resolve({ status: 503, body: {} }) : w1(p, b, h, w); };
  A.tapClose(); await advance(4000); lost = false; await advance(5000); B = page('trivia', device('B')); B.openLobby(); await advance(500);
  await A.night.closeOpenSessions(true); await advance(300); worker = w1;
  check('a lost Close lobby, retried after another device opened its own: that lobby is not closed', liveNight() === 1, liveNight());

  print('\nSHOULD 4. A round started with its /session lost');
  await takeover({ blank: true }); A = page('trivia', device('A')); A.openLobby(); await advance(500); A.arm(); B = page('trivia', device('B')); B.openLobby(); await advance(500);
  DB.vp_games.push({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', session_id: night().id, seq: 9, format: 'trivia', status: 'running', started_at: new Date().toISOString() }); A.G.gameId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'; A.G.status = 'question'; A.said = [];
  A.tapEnd(); await advance(4000);
  check('End game asks, and ends the night', A.asked === 1 && liveNight() === 0 && A.moved === 0, [A.asked, liveNight(), A.moved]);

  print('\nSHOULD 1. Keep playing here that reached nobody, and then another device took the night');
  r = await setup('running'); await reload(r.one); SLOW['/host/night'] = DEAD; await answer(r.one, false); await advance(5000);
  await advance(3000); r.two.h.startGame(); await advance(5000); SLOW = {}; var had2 = holder(); await wakeUp(r.one); await advance(1000);
  check('the old tap does not take the night from the device that has started since', had2 === r.two.h.sb.VP.consoleDevice() && holder() === had2 && r.two.q.length === 0, [had2, holder(), r.two.q.length]);
  check('...and device 1 is asked again', asked(r.one), r.one.q.length);

  print('\nSHOULD 2. Let go never takes');
  r = await setup('running'); await reload(r.one); at = LOG.length; r.one.h.G.drawId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'; await answer(r.one, true);
  check('the draw id changed under the box: Let go still lets go', r.one.h.G.status === 'setup' && roomTalk('one', at).length === 0 && holder() === r.two.h.sb.VP.consoleDevice(), [r.one.h.G.status, roomTalk('one', at), holder()]);

  print('\nSHOULD 3. Two guarded taps close together');
  await takeover({ blank: true }); A = page('trivia', device('A')); A.openLobby(); await advance(500); A.arm(); var ran = [];
  A.PK.guard(function () { ran.push(1); }); await advance(2800); SLOW['/host/night'] = SLOW['/host/running'] = DEAD; A.PK.guard(function () { ran.push(2); }); await advance(4000); SLOW = {};
  check('each runs its own action, once', ran.join() === '1,2', ran.join());

  /* ---- re-review of 29 Dec: MUST 2, SHOULD 1 and 2, the words ---- */
  print('\nMUST 2. The quiz tablet is between rounds, on setup, and another device is calling bingo');
  async function between(o) {   // the quiz round is over and "Start a new round" tapped; then (o.bingo) another device opens, starts and calls bingo
    await takeover({ blank: true }); var Q = page('trivia', device('Q')); Q.openLobby(); await advance(500); Q.arm(); Q.G.status = 'setup'; await advance(20000); var B = null;
    if (o.bingo) { B = await boot(device('one')); await advance(500); B.h.$('prizeInput').value = '$50'; B.h.$('patternSel').value = 'one'; B.h.$('cardsSel').value = '1'; B.h.openLobby(); await advance(1500); B.h.startGame(); await advance(4000); await call(B, 2); }
    Q.said = []; return { Q: Q, B: B };
  }
  z = await between({ bingo: true }); z.Q.answer = false; z.Q.tapEnd(); await advance(4000);
  check('End game asks; Leave it on: nothing sent, the bingo plays on', z.Q.asked === 1 && !z.Q.said.length && liveNight() === 1 && !lastDraw().finished_at, [z.Q.asked, z.Q.said, liveNight(), lastDraw().finished_at]);
  check('the question names the game: Bingo', /^Bingo is open on another device too/.test(z.Q.words || ''), z.Q.words);
  await call(z.B, 1); check('...and calls its next number', z.B.h.G.idx === 2 && !z.B.h.G.halt, z.B.h.G.idx);
  z.Q.PK.check(); await advance(1000); check('the setup screen is not stood down for it', z.Q.moved === 0, z.Q.moved);
  z.Q.answer = true; z.Q.tapEnd(); await advance(4000);
  check('End it here still ends the night: never locked out', liveNight() === 0 && z.Q.said.indexOf('idle') >= 0, [liveNight(), z.Q.said]);
  z = await between({}); z.Q.tapEnd(); await advance(4000);
  check('nobody else here: End game between rounds ends the night with no question', z.Q.asked === 0 && liveNight() === 0, [z.Q.asked, liveNight()]);

  print('\nSHOULD 1. Stood down while the End game question is up');
  z = await quizOver('trivia', 'lobby'); var res; z.Q.answer = new Promise(function (ok) { res = ok; }); z.Q.tapEnd(); await advance(1500); z.g.status = 'finished'; z.Q.PK.check(); await advance(1000);
  var was2 = JSON.stringify(night().console_holders); res(true); await advance(4000);
  check('End it here after that takes nothing from the device that has it', z.Q.moved === 1 && JSON.stringify(night().console_holders) === was2 && liveNight() === 1 && !z.Q.said.length, [z.Q.moved, night().console_holders, liveNight(), z.Q.said]);

  print('\nSHOULD 2. Sign out on a tablet whose night another device holds');
  async function hubOut(o) {   // the quiz tablet is back on the bingo page, nothing running on it, and Sign out is tapped
    var z = await between({ bingo: !o.only }), d = z.Q.d; if (z.B) gone(z.B); await boot(d); await advance(65000); if (o.dead) SLOW['/host/night'] = DEAD; HUNG = !!o.hung;
    (d.h.$('signoutBtn')._on.click || []).forEach(function (f) { f({}); }); await advance(4000); return d; }
  var hb = await hubOut({});
  check('it asks, and names the game', hb.q.length === 1 && /Bingo is open on another device too/.test(hb.q[0].words) && liveNight() === 1, [hb.q.length, (hb.q[0] || {}).words, liveNight()]);
  await answer(hb, true); await advance(2000); check('End it here: the night is closed', liveNight() === 0, liveNight());
  hb = await hubOut({}); await answer(hb, false); await advance(2000);
  check('Leave it on: signed out, the night is left to the other device', liveNight() === 1 && hb.q.length === 0 && !/"id"/.test(hb.store.vpOpenSessions || ''), [liveNight(), hb.store.vpOpenSessions]);
  hb = await hubOut({ only: true }); check('nobody else: no question, the night closes', hb.q.length === 0 && liveNight() === 0, [hb.q.length, liveNight()]);
  hb = await hubOut({ dead: true }); check('no answer from the server: no question, signed out', hb.q.length === 0 && !/"id"/.test(hb.store.vpOpenSessions || ''), [hb.q.length, hb.store.vpOpenSessions]); SLOW = {};
  hb = await hubOut({ hung: true }); check('the sign-in token never comes back: signed out all the same, inside 4 seconds', hb.q.length === 0 && !/"id"/.test(hb.store.vpOpenSessions || ''), [hb.q.length, hb.store.vpOpenSessions]); HUNG = false;
  z = await quizOver('trivia', 'lobby'); z.Q.answer = new Promise(function (ok) { res = ok; }); z.Q.tapEnd(); await advance(1500); HUNG = true; res(true); await advance(4000); HUNG = false;
  check('...nor does End it here wait for ever', z.Q.asked === 1 && liveNight() === 0, [z.Q.asked, liveNight()]);

  print('\nThe words');
  z = await quizOver('trivia', 'lobby'); check('the bingo box says what Keep playing here does to the TV', /Keep playing here puts bingo back on the TV/.test(z.words), z.words.slice(-200));
  z.Q.answer = false; z.Q.tapEnd(); await advance(4000); check('a quiz host is told it is bingo', /^Bingo is open/.test(z.Q.words || ''), z.Q.words);
  z = await quizOver('musical', 'game'); z.Q.answer = false; z.Q.tapEnd(); await advance(4000); check('a musical host too', /^Bingo is open/.test(z.Q.words || ''), z.Q.words);
  await takeover({ blank: true }); A = page('trivia', device('A')); A.openLobby(); await advance(500); A.arm(); B = page('musical', device('B')); await advance(500); B.openLobby(); await advance(500); A.answer = false; A.tapClose(); await advance(4000);
  check('musical bingo is named as musical bingo', /^Musical bingo is open/.test(A.words || ''), A.words);

  /* 30 Dec 2026, builds/two-device-30dec fault 2: every case above had the phone join again by hand. Here nobody touches it. */
  print('\nThe phone is already in the room, and nobody touches it');
  for (how of ['running', 'lobby']) {
    r = await setup(how, { stay: 25000, awake: true }); at = LOG.length; await advance(12000);
    check(how + ': device 2 counts the phone in its lobby', r.two.h.G.status === 'lobby' && Object.keys(r.two.h.G.players).length === 1, [r.two.h.G.status, Object.keys(r.two.h.G.players).length]);
    var roll = LOG.slice(at).map(function (x) { return x.from + ':' + (x.p || {}).t; }).indexOf('two:rollcall'), late = LOG.slice(at + Math.max(0, roll)).filter(function (x) { return x.from === 'one' && ROOMTALK.indexOf((x.p || {}).t) >= 0; });
    check(how + ': device 1 is asked first, so it does not answer the phones with its old game', roll >= 0 && asked(r.one) && !late.length, [roll, r.one.q.length, late.map(function (x) { return x.p.t; })]);
    await goesOn(how + ', phone untouched', r);
  }
  r = await setup('running', { stay: 1, awake: true }); await advance(1500); await goesOn('Start tapped straight away', r);

  print('');
  print(PASS + ' passed, ' + FAILN + ' failed');
  if (FAILN) throw new Error(FAILN + ' check(s) failed');
  print('ALL ' + PASS + ' CHECKS PASSED');
})().catch(function (e) { print('RIG ERROR ' + e + '\n' + (e && e.stack)); throw e; });
