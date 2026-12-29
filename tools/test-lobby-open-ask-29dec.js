/* OPEN LOBBY ON A TABLET THAT STILL REMEMBERS THE NIGHT ASKS TOO (third review of r16/lobby-takeover-29dec, 29 Dec 2026;
   builds/lobby-open-ask-29dec.md).

   A quiz (or musical) tablet between rounds keeps its night, so its Open lobby skipped every question a fresh tablet is asked:
   it posted /session at once and the Worker ended the bingo another device was calling. Now it asks who holds the night, and what
   is running in it, first. Nobody else there, or no answer in 3 seconds: straight on, as before.

   The rig is tools/test-lobby-takeover-29dec.js's, read out of it: real consoles, real pages' functions, real Worker handlers.
   Run from the repo root:  jsc tools/test-lobby-open-ask-29dec.js */
(function () {
  var src = readFile('tools/test-lobby-takeover-29dec.js'), end = src.indexOf('\n(async function () {\n  var r, at, how;');
  if (end < 0) throw new Error('the rig in test-lobby-takeover-29dec.js has moved');
  (0, eval)(src.slice(0, end));
})();
var GID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
/* Q: a tablet whose round is over, on setup, still holding its night (its last game id too, as the page keeps it).
   o.by: what another device does since: 'bingo' (calling), 'bingolobby', 'same' (its own lobby of the same game). o.fresh: Q's night was closed and that is a new one. */
async function setQ(fmt, o) {
  o = o || {}; await takeover({ blank: true }); BODIES = []; NOHOLD = !!o.nohold;
  var F = fmt === 'trivia' ? 'trivia' : 'musical_bingo', Q = page(fmt, device('Q')), B = null, P2 = null;
  Q.openLobby(); await advance(500); Q.arm(); Q.G.gameId = GID; Q.G.status = 'setup'; await advance(20000);
  if (o.fresh) { await worker('/session/close', { session_id: night().id }, {}, 'host'); }
  if (/bingo/.test(o.by || '')) {
    B = await boot(device('one')); await advance(500); B.h.$('prizeInput').value = '$50'; B.h.$('patternSel').value = 'one'; B.h.$('cardsSel').value = '1'; B.h.openLobby(); await advance(1500);
    if (o.by === 'bingo') { B.h.startGame(); await advance(4000); await call(B, 2); row(night().id, 'bingo90'); }
  }
  if (o.by === 'same') { P2 = page(fmt, device('P')); P2.openLobby(); await advance(500); P2.arm(); }
  Q.said = []; Q.err = ''; BODIES = [];
  return { Q: Q, B: B, P2: P2, F: F };
}
function row(sid, fmt) { var g = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', session_id: sid, seq: 9, format: fmt, status: 'running', started_at: new Date().toISOString() }; DB.vp_games = DB.vp_games.filter(function (x) { return x.id !== g.id; }); DB.vp_games.push(g); return g; }
function running(fmt) { return DB.vp_games.some(function (g) { return g.format === fmt && g.status === 'running'; }); }
function posts() { return BODIES.filter(function (b) { return b.p === '/session'; }).length; }

(async function () {
  var z, q, g, w1;
  for (var fmt of ['trivia', 'musical']) {
    var N = fmt + ': ', named = fmt === 'trivia' ? /trivia/i : /musical bingo/i;
    print('\n' + N + 'Open lobby between rounds while another device is calling bingo');
    z = await setQ(fmt, { by: 'bingo' }); q = z.Q; q.answer = false; q.openLobby(); await advance(4000);
    check(N + 'it asks, and names the bingo', q.asked === 1 && /^Bingo is/.test(q.words || ''), [q.asked, q.words]);
    check(N + 'Leave it on: nothing posted, nothing sent, the bingo still running, its draw open', posts() === 0 && !q.said.length && running('bingo90') && !lastDraw().finished_at, [posts(), q.said, running('bingo90'), lastDraw().finished_at]);
    check(N + '...this tablet stays on setup and says why, the button works again', q.G.status === 'setup' && /Left as it is/.test(q.err || '') && !q.G.busy, [q.G.status, q.err, q.G.busy]);
    await call(z.B, 1); check(N + '...and the bingo calls its next number', z.B.h.G.idx === 2 && !z.B.h.G.halt, z.B.h.G.idx);
    q.answer = true; q.openLobby(); await advance(4000);
    check(N + 'Yes: the lobby opens here and holds the night, the bingo is over: never locked out', q.asked === 2 && q.G.status === 'lobby' && !running('bingo90') && night().console_holders[z.F].id === q.G.consoleId && liveNight() === 1, [q.asked, q.G.status, running('bingo90'), night().console_holders]);
    q.asked = 0; q.tapClose(); await advance(4000); check(N + '...and its Close lobby closes it with no question', q.asked === 0 && liveNight() === 0, [q.asked, liveNight()]);

    print('\n' + N + 'the other device has only a lobby');
    z = await setQ(fmt, { by: 'bingolobby' }); q = z.Q; q.answer = false; q.openLobby(); await advance(4000);
    check(N + 'a bingo lobby: asked, No leaves it alone', q.asked === 1 && posts() === 0 && night().lobby_format === 'bingo90', [q.asked, posts(), night().lobby_format]);
    z = await setQ(fmt, { by: 'same' }); q = z.Q; q.answer = false; q.openLobby(); await advance(4000);
    check(N + 'a lobby of the same game: asked, named, left alone', q.asked === 1 && named.test(q.words || '') && night().console_holders[z.F].id === z.P2.G.consoleId, [q.asked, q.words]);

    print('\n' + N + 'the old night was closed and the other device has a new one');
    z = await setQ(fmt, { by: 'bingo', fresh: true }); q = z.Q; q.answer = false; q.openLobby(); await advance(4000);
    check(N + 'asked; No leaves the new night alone', q.asked === 1 && posts() === 0 && running('bingo90'), [q.asked, posts()]);
    q.answer = true; q.openLobby(); await advance(4000);
    check(N + 'Yes: this tablet runs the night that is really open, not the closed one', q.G.sessionId === night().id && q.G.status === 'lobby' && liveNight() === 1, [q.G.sessionId, night().id, q.G.status]);

    print('\n' + N + 'a game running that no device is on the record for (an older page, or before migration 110)');
    z = await setQ(fmt, { by: 'bingo', nohold: true }); q = z.Q; q.answer = false; q.openLobby(); await advance(4000);
    check(N + 'the running bingo is still asked about', q.asked === 1 && running('bingo90') && posts() === 0, [q.asked, running('bingo90')]); NOHOLD = false;
    z = await setQ(fmt, {}); q = z.Q; row(night().id, 'raffle'); q.answer = false; q.openLobby(); await advance(4000);
    check(N + 'a raffle still on tonight, on this tablet or another: asked, named, left running', q.asked === 1 && /raffle/.test(q.words || '') && running('raffle'), [q.asked, q.words, running('raffle')]);

    print('\n' + N + 'nobody else: exactly as before');
    for (var m of ['normal', 'before migration 110', 'the server not answering', 'the sign-in token never coming back']) {
      z = await setQ(fmt, { nohold: m === 'before migration 110' }); q = z.Q; q.answer = false; if (m === 'the server not answering') SLOW['/host/night'] = DEAD; HUNG = /token/.test(m);
      q.openLobby(); await advance(4000);
      check(N + m + ': Open lobby opens, no question', q.asked === 0 && q.G.status === 'lobby' && liveNight() === 1, [q.asked, q.G.status]); SLOW = {}; HUNG = false; NOHOLD = false;
    }
    z = await setQ(fmt, {}); q = z.Q; g = row(night().id, z.F); q.answer = false; q.openLobby(); await advance(4000);
    check(N + 'its own game still marked running is not "another game"', q.asked === 0 && q.G.status === 'lobby', [q.asked, q.words]);

    print('\n' + N + 'a reload that was already asked is not asked twice');
    z = await setQ(fmt, {}); q = z.Q; q.openLobby(); await advance(500); z.P2 = page(fmt, device('P')); z.P2.openLobby(); await advance(500); var q2 = page(fmt, q.d, q); q2.answer = true;
    var w9 = worker, drop = true; worker = function (p, b, h, w) { return drop && p === '/host/night' && b.take ? Promise.resolve({ status: 503, body: {} }) : w9(p, b, h, w); };   // the take is lost on the way: the record still says the other device
    q2.restore(); await advance(4000); worker = w9;
    check(N + 'one question, and the lobby is back', q2.asked === 1 && q2.G.status === 'lobby' && night().console_holders[z.F].id === q2.G.consoleId, [q2.asked, q2.G.status]);
  }
  print('\nTwo taps, and a venue that refuses');
  z = await setQ('trivia', { by: 'bingo' }); q = z.Q; var res; q.answer = new Promise(function (ok) { res = ok; });
  var oa = q.PK.openHere(q.G.sessionId, q.G.consoleId, 'trivia', 'trivia'), ob = q.PK.openHere(q.G.sessionId, q.G.consoleId, 'trivia', 'trivia'); await advance(1500); res(false);
  check('two taps: one question, both get its answer', (await oa) === 'no' && (await ob) === 'no' && q.asked === 1, q.asked);
  for (fmt of ['trivia', 'musical']) {
  z = await setQ(fmt, { by: 'bingo' }); q = z.Q; var w0 = worker; worker = function (p, b, h, w) { return p === '/session' ? Promise.resolve({ status: 409, body: { error: 'The host is running a game here.' } }) : w0(p, b, h, w); };
  q.openLobby(); await advance(4000); worker = w0;
  check(fmt + ': Yes, but the venue refuses: the host is told, and no lobby opens on this tablet alone', q.G.status === 'setup' && /host is running/.test(q.err || '') && running('bingo90'), [q.G.status, q.err]);
  }

  /* ---- review of 29 Dec ---- */
  for (fmt of ['trivia', 'musical']) {
    N = fmt + ': ';
    print('\nMUST 1. ' + N + 'Leave it on, the bingo finishes and closes the night, then Open lobby again');
    for (var how of ['', ', the first question getting no answer']) {
      z = await setQ(fmt, { by: 'bingo' }); q = z.Q; q.answer = false; q.openLobby(); await advance(4000); q.asked = 0; var was = q.G.sessionId;
      await worker('/session/close', { session_id: night().id }, {}, 'host'); gone(z.B); await advance(2000); if (how) SLOW['/host/night'] = DEAD;
      q.openLobby(); await advance(5000); SLOW = {};
      check(N + 'the lobby is on the night that is open, so Start can start it' + how, q.asked === 0 && q.G.status === 'lobby' && q.G.sessionId === night().id && q.G.sessionId !== was && night().status !== 'finished' && liveNight() === 1, [q.asked, q.G.status, q.G.sessionId, was, night().status]);
      if (how) { q = page(fmt, q.d, q); q.restore(); await advance(2000); check(N + '...and a reload comes back to that night', q.asked === 0 && q.G.status === 'lobby' && q.G.sessionId === night().id, [q.asked, q.G.status, q.G.sessionId]); }
      q.tapClose(); await advance(4000); check(N + '...and its Close lobby closes that one' + how, liveNight() === 0, liveNight());
    }
    z = await setQ(fmt, {}); q = z.Q; await worker('/session/close', { session_id: night().id }, {}, 'host'); w1 = worker; worker = function (p, b, h, w) { return p === '/session' ? Promise.resolve({ status: 503, body: { error: 'Something went wrong. Try again.' } }) : w1(p, b, h, w); };
    q.openLobby(); await advance(4000); worker = w1;
    check(N + 'the night is closed and a new one cannot be opened: said, no lobby on a dead night', q.G.status === 'setup' && /Something went wrong/.test(q.err || ''), [q.G.status, q.err]);
    q.err = ''; q.openLobby(); await advance(4000); check(N + '...and the next tap opens it', q.G.status === 'lobby' && q.G.sessionId === night().id && liveNight() === 1, [q.G.status, q.err]);
    for (var st of fmt === 'trivia' ? ['question', 'reveal', 'ready', 'ptwait', 'ptanswers', 'handin', 'paperscore', 'roundboard'] : ['running']) {
      z = await setQ(fmt, {}); q = z.Q; was = q.G.sessionId; await worker('/session/close', { session_id: was }, {}, 'host'); q.G.status = st;
      q.openLobby(); await advance(4000); check(N + 'a round really running here (' + st + ') is never swapped to another night by itself', q.G.sessionId === was, [q.G.sessionId, was]);
    }

    print('\nSHOULD 2. ' + N + 'Yes, then the server fails');
    z = await setQ(fmt, { by: 'bingo' }); q = z.Q; w1 = worker; worker = function (p, b, h, w) { return p === '/session' ? Promise.resolve({ status: 503, body: { error: 'Something went wrong. Try again.' } }) : w1(p, b, h, w); };
    q.openLobby(); await advance(4000); worker = w1;
    check(N + 'said, and no lobby here while the bingo runs on', q.asked === 1 && q.G.status === 'setup' && /Something went wrong/.test(q.err || '') && running('bingo90'), [q.asked, q.G.status, q.err]);
  }

  print('\nSHOULD 1. The print tab, while a question waits on the console');
  var ticks = [], qUp = false, wait = null, ptab = { closed: false, document: { open: function () {}, close: function () {}, body: {}, write: function (h) { wait = /id="vpWait"/.test(h) ? { textContent: />([^<]*)<\/div>/.exec(h)[1] } : null; this.html = h; }, getElementById: function (i) { return i === 'vpWait' ? wait : null; } }, focus: function () {} };
  var pw = { open: function () { return ptab; } }, stopped = 0;
  new Function('window', 'document', 'setInterval', 'clearInterval', 'setTimeout', readFile('venueplay/app/vp-print.js'))(pw, { querySelector: function (s) { return qUp && /alertdialog/.test(s) ? {} : null; } }, function (f) { ticks.push(f); return 1; }, function () { stopped++; }, function () {});
  function tick() { ticks.forEach(function (f) { f(); }); } function said() { return wait ? wait.textContent : ptab.document.html; }
  var pt = pw.VPPrint.open('Trivia answer sheets'); tick(); check('no question: Getting your sheets ready', /Getting your trivia answer sheets ready/.test(said()), said());
  qUp = true; tick(); check('a question on the console: the print tab says to go back and answer it', /question/.test(said()) && /Go back/.test(said()), said());
  qUp = false; tick(); check('answered: getting ready again', /Getting your trivia answer sheets ready/.test(said()), said());
  wait = null; tick(); check('the sheets (or a failure) are on the page: it stops watching', stopped === 1, stopped);

  print('\nThe Worker');
  z = await setQ('trivia', { by: 'bingo' }); var b0 = { session_id: night().id, console_id: 'cAAAAAAAAAAAA', format: 'trivia' };
  var a1 = await worker('/host/night', Object.assign({ ask: true }, b0), {}, 'host'), a2 = await worker('/host/night', b0, {}, 'host');
  check('ask:true names what an Open lobby would end; without it nothing extra is said', JSON.stringify(a1.body.on) === '["bingo"]' && a2.body.on === undefined, [a1.body, a2.body]);
  lastDraw().session_id = night().id; lastDraw().finished_at = new Date(Date.now() + 1000).toISOString();
  a1 = await worker('/host/night', Object.assign({ ask: true }, b0), {}, 'host');
  check('a bingo game its host has finished is not "still on"', JSON.stringify(a1.body.on) === '[]', a1.body);

  print('');
  print(PASS + ' passed, ' + FAILN + ' failed');
  if (FAILN) throw new Error(FAILN + ' check(s) failed');
  print('ALL ' + PASS + ' CHECKS PASSED');
})().catch(function (e) { print('RIG ERROR ' + e + '\n' + (e && e.stack)); throw e; });
