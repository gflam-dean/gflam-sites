/* THE MUSICAL BINGO TRIAL IN "PLAY A QUICK GAME" (Jobs 411, 27 Nov 2026): /app/vp-musical-try.js, the ?demo=try round on the
   real musical phone (/app/musical/play.html), and its switch and wiring in the quick game (vp-quick-config.js, play-quick.html).
   Runs the round's rules, the phone's try block and the quick page's musical step for real (fake page, fake clock).
   Run from the repo root:  jsc tools/test-musical-try.js */
var bad = 0, ran = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 300) : '')); } }
function section(t) { print(''); print(t); }
function rd(p) { try { return readFile(p); } catch (e) { return readFile('../' + p); } }
var MT = rd('venueplay/app/vp-musical-try.js'), MP = rd('venueplay/app/musical/play.html'), CONFIG = rd('venueplay/app/vp-quick-config.js'),
    QP = rd('venueplay/app/play-quick.html'), LIB = JSON.parse(rd('venueplay/data/musical-library.json'));
var win = this; (0, eval)(MT); var T = win.VPMusicalTry;
/* a seeded random, so every run deals the same 500 rounds */
function seeded(seed) { var x = seed >>> 0 || 1; return function () { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }

section('1. The songs: from the venueplay library, titles and artists only, no sound');
var libById = {}; (LIB.songs || LIB).forEach(function (s) { libById[s.id] = s; });
check('30 songs, each one in the library with the same title and artist (the ids the real card uses)', T.SONGS.length === 30 && T.SONGS.every(function (s) { var l = libById[s[2]]; return l && l.title === s[0] && l.artist === s[1]; }), T.SONGS.filter(function (s) { var l = libById[s[2]]; return !(l && l.title === s[0] && l.artist === s[1]); }));
check('no two songs share a title or an id', (function () { var t = {}, i = {}; return T.SONGS.every(function (s) { if (t[s[0]] || i[s[2]]) return false; t[s[0]] = i[s[2]] = 1; return true; }); })());
check('the round plays nothing: no clip address, no Audio, no fetch, no network in the rules file', !/previewUrl|https?:|new Audio|fetch\(|XMLHttpRequest|\.mp3|\.m4a/.test(MT));
check('the phone\'s try block plays nothing either (no Audio, no previewUrl, no clip)', (function () { var b = MP.slice(MP.indexOf('var VP_TRY ='), MP.indexOf('/* ?demo=1 : THE REAL')); return b.length > 500 && !/new Audio|previewUrl|playSong|\.play\(/.test(b); })());

section('2. The deal: a real card, and a line always there to be called inside the first 9 songs');
var okCard = true, okLine = true, okCalls = true, worst = 0, firstAt = [], sawRow = 0, sawCol = 0, sawDiag = 0;
for (var s = 1; s <= 500; s++) {
  var d = T.deal(seeded(s * 7919));
  var ids = d.cells.filter(function (c) { return c !== 'FREE'; }).map(function (c) { return c.song_id; });
  if (d.cells.length !== 25 || d.cells[12] !== 'FREE' || ids.length !== 24 || ids.some(function (id, k) { return ids.indexOf(id) !== k || !T.artist(id); })) okCard = false;
  var cids = d.calls.map(function (c) { return c.song_id; });
  if (T.CALLS !== 12 || d.calls.length !== 12 || cids.some(function (id, k) { return cids.indexOf(id) !== k || !T.artist(id); })) okCalls = false;
  var at = -1; for (var k = 0; k < cids.length; k++) { if (T.lineDone(d.cells, cids.slice(0, k + 1))) { at = k; break; } }
  if (at < 0 || at >= T.LINE_BY) okLine = false; if (at > worst) worst = at; firstAt.push(at);
  if (!d.line.every(function (i) { return i === 12 || cids.slice(0, T.LINE_BY).indexOf(d.cells[i].song_id) >= 0; })) okLine = false;
  var L = d.line.join(','); if (/^(0,1,2,3,4|5,6|10,11|15,16|20,21)/.test(L)) sawRow++; else if (L === '0,6,12,18,24' || L === '4,8,12,16,20') sawDiag++; else sawCol++;
}
check('500 deals: 25 squares, FREE in the middle, 24 different songs from the list', okCard);
check('500 deals: 12 calls, no song called twice, every call a song from the list', okCalls);
check('500 deals: a full line (row, column or diagonal) is covered by call 9 at the latest', okLine, worst);
check('the guaranteed line is sometimes a row, sometimes a column, sometimes a diagonal (not the same card every time)', sawRow > 0 && sawCol > 0 && sawDiag > 0, [sawRow, sawCol, sawDiag]);
check('two different visits get different cards', JSON.stringify(T.deal(seeded(1)).cells) !== JSON.stringify(T.deal(seeded(2)).cells));
check('lineDone: nothing called is no line; only the free square is no line', !T.lineDone(T.deal(seeded(3)).cells, []));

section('3. The clock: about two minutes on a phone');
check('the first song comes in under 3 s, then one every 8 s', T.callAt(0) <= 3000 && T.callAt(1) - T.callAt(0) === 8000);
check('the line is callable within 70 s (song 9) and the whole round ends in two minutes', T.callAt(T.LINE_BY - 1) <= 70000 && T.endAt() <= 120000, [T.callAt(T.LINE_BY - 1), T.endAt()]);

section('4. The phone\'s try block, run for real (fake page, fake clock): joined to nothing');
var TRYSRC = MP.slice(MP.indexOf('  var VP_TRY ='), MP.indexOf('  /* ?demo=1 : THE REAL'));
/* the page's own claim rule, run on the dealt card */
function fnSrc(h) { var i = MP.indexOf('  ' + h), nl = MP.indexOf('\n', i), line = MP.slice(i, nl); if (/\}\s*$/.test(line.replace(/\/\/.*$/, ''))) return line; return MP.slice(i, MP.indexOf('\n  }\n', i) + 4); }
var RULES = ['function cellTitle(i)', 'function cellId(i)', 'function playedSet()', 'function isCovered(set,i)', 'function checkPattern()'].map(fnSrc).join('\n');
var ANY = MP.slice(MP.indexOf('  var ANY_LINES='), MP.indexOf('  function lineMarks(line)'));
/* the page's ONE framed ?demo=try test (top of the page), run for real on a fake window */
var FRAMED_SRC = MP.slice(MP.indexOf('  const VP_TRY_FRAMED ='), MP.indexOf('\n', MP.indexOf('  const VP_TRY_FRAMED =')));
function framedTest(win) { return new Function('location', 'window', FRAMED_SRC + '\nreturn VP_TRY_FRAMED;')(win.location, win); }
function runPhone(opts) {
  var timers = [], now = 0, msgs = [], posted = [], routes = [], notYet = 0, els = {}, docEl = { attrs: {}, setAttribute: function (k, v) { this.attrs[k] = v; } };
  function el(id) { if (!els[id]) els[id] = { id: id, textContent: '', listeners: {}, classList: { set: {}, add: function (c) { this.set[c] = 1; }, remove: function (c) { delete this.set[c]; }, contains: function (c) { return !!this.set[c]; } }, addEventListener: function (t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }, removeEventListener: function (t, f) { this.listeners[t] = (this.listeners[t] || []).filter(function (g) { return g !== f; }); }, parentNode: null }; return els[id]; }
  var pressBingo = function () { throw new Error('the real claim (Worker) ran'); };
  el('bingoBtn').addEventListener('click', pressBingo);
  var fakeWin = { location: { search: '?demo=try', origin: 'https://venueplay.com.au' }, VPFeedback: { ask: function () { throw new Error('feedback posted'); } } };
  fakeWin.parent = opts.direct ? fakeWin : { postMessage: function (m, o) { posted.push([m, o]); } };   // direct visit: no frame, the window is its own parent
  var fakeDoc = { documentElement: docEl, querySelector: function (q) { return el('q:' + q); } };
  var P = {};
  function onMsg(m) { msgs.push(m); if (m.t === 'played') { P.played = m.played; P.playedIds = m.played_ids; } if (m.t === 'winner') { if (m.pids.indexOf(P.pid) >= 0) P.won = true; } }
  var body = RULES + '\n' + ANY + '\n' + 'H.checkPattern = checkPattern;\n' + TRYSRC;
  var f = new Function('P', '$', 'window', 'document', 'VPMusicalTry', 'onMsg', 'route', 'paintHint', 'sayNotYet', 'pressBingo', 'setTimeout', 'clearTimeout', 'location', 'fetch', 'H', 'VP_TRY_FRAMED',
    body);
  var tid = 0, api = {};
  f(P, el, fakeWin, fakeDoc, opts.T, onMsg, function () { routes.push(P.won ? 'won' : P.ended ? 'ended' : 'card'); }, function () {}, function () { notYet++; }, pressBingo,
    function (fn, ms) { var t = { id: ++tid, fn: fn, at: ms, dead: false }; timers.push(t); return t; }, function (t) { if (t) t.dead = true; }, fakeWin.location,
    function () { throw new Error('fetch called'); }, api, framedTest(fakeWin));
  function advance(to) { timers.sort(function (a, b) { return a.at - b.at; }).forEach(function (t) { if (!t.dead && !t.done && t.at <= to) { t.done = true; t.fn(); } }); now = to; }
  function tap() { (el('bingoBtn').listeners.click || []).forEach(function (g) { g(); }); }
  return { P: P, api: api, advance: advance, tap: tap, msgs: msgs, posted: posted, routes: routes, notYet: function () { return notYet; }, els: els, docEl: docEl, fakeWin: fakeWin, timers: timers };
}
var fixedT = {}; for (var kk in T) fixedT[kk] = T[kk];
var DEAL = T.deal(seeded(42)); fixedT.deal = function () { return DEAL; };
var firstLine = -1; for (var q = 0; q < DEAL.calls.length; q++) { if (T.lineDone(DEAL.cells, DEAL.calls.slice(0, q + 1).map(function (c) { return c.song_id; }))) { firstLine = q; break; } }
var ph = runPhone({ T: fixedT });
check('it is a demonstration page (no fanfare out of a laptop) and the rating is switched off', ph.docEl.attrs['data-vp-demo'] === '1' && ph.fakeWin.VPFeedback === null);
check('the card is the dealt card, pattern Any line, active from the start, the real claim button is unhooked', JSON.stringify(ph.P.cells) === JSON.stringify(DEAL.cells) && ph.P.pattern === 'any' && ph.P.active === true && ph.P.daubs[12] === true && ph.els.bingoBtn.listeners.click.length === 1);
check('the card shows before the first song (one route, no message yet)', ph.routes.length === 1 && ph.msgs.length === 0);
ph.advance(T.callAt(0));
check('song 1: a "played" message with its title and song id, and the line under the card names it with the artist', ph.msgs.length === 1 && ph.msgs[0].t === 'played' && ph.msgs[0].played_ids[0] === DEAL.calls[0].song_id && ph.P.tryNow === 'Now playing: ' + DEAL.calls[0].title + ', ' + T.artist(DEAL.calls[0].song_id), ph.P.tryNow);
ph.tap();
check('"I\'ve got a line" before a line is there: the page\'s own "not yet", no win, nothing posted', ph.notYet() === 1 && !ph.P.won && ph.posted.length === 0);
ph.advance(T.callAt(firstLine));
check('the line is there by song ' + (firstLine + 1) + ' and the page\'s own checkPattern agrees', firstLine >= 0 && firstLine < T.LINE_BY && ph.api.checkPattern() === true);
ph.tap();
check('the claim wins: a winner message for this phone, and the quick page is told once (same origin)', ph.P.won === true && ph.msgs.filter(function (m) { return m.t === 'winner'; }).length === 1 && ph.posted.length === 1 && ph.posted[0][0].vpDemo === true && ph.posted[0][0].game === 'musical' && ph.posted[0][0].status === 'done' && ph.posted[0][0].game && ph.posted[0][1] === 'https://venueplay.com.au');
check('the win screen does not ask them to find a host or show a card number', /At your venue, the winner shows this screen to the host\./.test(ph.els.wonSub.textContent) && ph.els['q:#vWon .wcard'].classList.contains('hidden'));
var nPlayed = ph.msgs.length; ph.advance(T.endAt() + 1); ph.tap();
check('after the win no more songs are called, no second message, a second tap does nothing', ph.msgs.length === nPlayed && ph.posted.length === 1);
var ph2 = runPhone({ T: fixedT }); ph2.advance(T.endAt() + 1);
check('nobody claims: all 12 songs called, then time\'s up, the quick page is told once', ph2.msgs.filter(function (m) { return m.t === 'played'; }).length === T.CALLS && ph2.P.ended === true && ph2.P.noWinner === true && ph2.posted.length === 1);
check('the time\'s up screen says so in its own words (no "the host may start another round")', ph2.els.lostName.textContent === "Time's up." && ph2.els.lostWhat.textContent === 'Nobody called a line this time.' && ph2.els['q:#vLost .vp-wait'].classList.contains('hidden'));
check('the try block calls no Worker: no fetch, playerPost, send, fetchCard, askPin, joinCode or room channel', !/fetch\(|playerPost|\bsend\(|fetchCard|askPin\(|connect\(|VPFollow|loadJoinInfo|localStorage/.test(TRYSRC));
check('only ?demo=try inside a frame opens it (the one framed test), and only with the rules file loaded', /\n  const VP_TRY_FRAMED = \/\[\?&\]demo=try\\b\/\.test\(location\.search\) && window\.parent!==window;/.test(MP) && /\n  var VP_TRY = VP_TRY_FRAMED && typeof VPMusicalTry==="object";/.test(MP) && /<script src="\/app\/vp-musical-try\.js"><\/script>/.test(MP));
check('the try page never loads the realtime library and the stand-in client is used (as the watch demo), inside the quick page\'s frame only', /\n  if\(\/\[\?&\]demo=1\\b\/\.test\(location\.search\) \|\| VP_TRY_FRAMED\)\{/.test(MP) && /<script>if\(!\(\/\[\?&\]demo=1\\b\/\.test\(location\.search\) \|\| VP_TRY_FRAMED\)\)\{ document\.write/.test(MP) && MP.indexOf('const VP_TRY_FRAMED =') < MP.indexOf('<script>if(!(/[?&]demo=1'));
check('the framed test is written once: one demo=try regexp on the page, no unframed demo=(1|try) guard left', (MP.match(/demo=try\\b\//g) || []).length === 1 && MP.indexOf('demo=(1|try)') < 0 && (MP.match(/const VP_TRY_FRAMED =/g) || []).length === 1);
/* each guard run for real: a framed trial skips it; ?demo=try&room=CODE typed in directly (no frame) is the normal page and does not */
function guardSkips(head, framed) {
  var i = MP.indexOf(head), k = MP.indexOf('if(', i), line = MP.slice(k, MP.indexOf('\n', k)), m = /^if\((.*?)\) return;/.exec(line);
  var fw = { location: { search: '?demo=try&room=AB12' }, VPWinPin: {} }; fw.parent = framed ? {} : fw;
  return i >= 0 && !!m && new Function('P', 'window', 'location', '_alive', 'VP_TRY_FRAMED', 'return !!(' + m[1] + ');')({ gameId: 'g1', cardNo: 3, token: 't' }, fw, fw.location, false, framedTest(fw));
}
check('marks: the framed trial keeps none; ?demo=try&room= typed in directly keeps them (normal page)', guardSkips('  function saveMarks(', true) === true && guardSkips('  function saveMarks(', false) === false && /\|\| \/\[\?&\]demo=1\/\.test\(location\.search\) \|\| VP_TRY_FRAMED\) return;/.test(MP));
check('PIN: the framed trial is never asked for one; typed in directly a winner is asked for the PIN', guardSkips('    if(!P.token || !P.gameId || !window.VPWinPin', true) === true && guardSkips('    if(!P.token || !P.gameId || !window.VPWinPin', false) === false);
check('alive ping: the framed trial never reports itself alive (billable); typed in directly the phone does', guardSkips('  function sayAlive(){', true) === true && guardSkips('  function sayAlive(){', false) === false);
check('the watch demo (?demo=1) is still there, untouched in its own branch', /var VP_DEMO = \/\[\?&\]demo=1\/\.test/.test(MP) && MP.indexOf('var VP_TRY =') < MP.indexOf('var VP_DEMO ='));
check('the try block ends in return before the watch demo, so the normal start-up (connect, a real room from &room=, VPFollow) never runs after it', /\}\);\s*\n\s*return;\s*\n\s*\}\s*$/.test(TRYSRC));
check('the trial shows no prize of ours: "the prize" (the page\'s own no-prize wording), never "Meat tray"', ph.P.prize === 'the prize' && !/Meat tray/.test(TRYSRC));
var phD = runPhone({ T: fixedT, direct: true });
check('opened directly (no frame) the trial does not run: no timers, no card dealt, no demo flag, the real claim button stays hooked', phD.timers.length === 0 && phD.P.joined === undefined && phD.P.cells === undefined && !phD.docEl.attrs['data-vp-demo'] && phD.fakeWin.VPFeedback && phD.msgs.length === 0 && phD.posted.length === 0);
check('framed (the quick page\'s frame) the same page does run the trial: timers set, card dealt, demo flag on', ph.timers.length > 0 && ph.P.joined === true && ph.docEl.attrs['data-vp-demo'] === '1');
check('the line under the card shows the called song in the trial and the usual hint otherwise', /\(P\.tryNow \|\| "Tap a song when you hear it\."\)/.test(MP));
check('the called song is never hidden behind the first 30 s text size row', /szOn=!noteOn && _sizeNowOn && !P\.tryNow;/.test(MP));

section('5. The quick game: OFF until Dean says yes, one word to switch on');
(0, eval)(CONFIG); var Q = win.VPQuick;
check('MUSICAL_TRY is false: musical bingo stays Coming soon and is not a demo game', Q.cfg.MUSICAL_TRY === false && Q.cfg.TRY_GAMES[1][2] === 'soon' && JSON.stringify(Q.cfg.DEMO_GAMES) === '["trivia"]');
win.VPQuick = null; (0, eval)(CONFIG.replace('MUSICAL_TRY: false,', 'MUSICAL_TRY: true,')); var Qon = win.VPQuick;
check('switched on: musical bingo is live in the list (still second, after trivia) and a demo game, so Play another game shows', Qon.cfg.TRY_GAMES[0][0] === 'trivia' && Qon.cfg.TRY_GAMES[1][0] === 'musical' && Qon.cfg.TRY_GAMES[1][2] === 'live' && JSON.stringify(Qon.cfg.DEMO_GAMES) === '["trivia","musical"]');
(0, eval)(CONFIG);   // back to the shipped config for anything after
/* the quick page's musical step, run for real */
var seg = QP.slice(QP.indexOf('  function playMusical(){'), QP.indexOf('  $("qpSkip").addEventListener'));
var stage = { className: '', innerHTML: '', kids: [], appendChild: function (c) { this.kids.push(c); } }, bodyCls = {};
var Sq = {}, frames = [];
var pm = new Function('S', 'stage', 'document', 'frame', '$', 'VPQuick', 'var driver; ' + seg + ' return playMusical;')(Sq, stage,
  { body: { classList: { add: function (c) { bodyCls[c] = 1; } } } }, function (src, cls, title) { var f = { src: src, cls: cls, title: title }; frames.push(f); return f; }, function () { return { hidden: true }; }, Q);
pm();
check('the trial is one frame: the musical phone on ?demo=try, phone wide, no hidden console, no TV, no room code', frames.length === 1 && frames[0].src === '/app/musical/play.html?demo=try' && stage.className === 'mu' && stage.kids.length === 1 && Sq.plan && Sq.plan.musical === true && bodyCls.playing === 1);
check('no skip link over the card (at the foot of a phone it would cover "I\'ve got a line")', !/qpSkip/.test(seg));
check('picking musical bingo goes straight to its trial, never the "Where would you like to play?" chooser', /if\(step==="demo" && S\.tryGame==="musical"\) return playMusical\(\);\s*\/\/[^\n]*\n\s*if\(step==="demo"\) return needsChoice\(\)/.test(QP) && /S\.tryGame=g\[0\];/.test(QP));
check('the end of the trial moves on once, 8 s later (the win first), and is not counted as the trivia podium', /if\(d\.game==="musical"\)\{ if\(d\.status==="done" && S\.plan && S\.plan\.musical\)\{ S\.plan=null; setTimeout\(endDemo, 8000\); \} return; \}/.test(QP));
check('the frame is phone width on a laptop and fills a phone', /#qpStage\.mu iframe\.screen\{[^}]*width:min\(100vw, 480px\); height:100%; \}/.test(QP));
check('the quick page still calls no new route (no billing, no text message) for the trial', (QP.match(/bill\("[^"]+"/g) || []).sort().join('|') === 'bill("/account/card-link"|bill("/quick/more-info"' && !/bill\(|fetch\(/.test(seg));

section('6. House rules on the new words');
var WORDS = ['Now playing: ', 'The first song is on its way.', 'At your venue, the winner shows this screen to the host.', "Time's up.", 'Nobody called a line this time.'];
check('the new words are in the page', WORDS.every(function (w) { return MP.indexOf(w) >= 0; }));
check('no em or en dash, no "bingo!" shout, no price, no "free" offer in the new words', WORDS.join(' ').indexOf('—') < 0 && WORDS.join(' ').indexOf('–') < 0 && !/bingo|\$|\bfree\b/i.test(WORDS.join(' ')) && MT.indexOf('—') < 0 && TRYSRC.indexOf('—') < 0);
check('venueplay stays lowercase in the new file', !/VenuePlay|Venueplay/.test(MT));
check('the claim words stay the musical ones (I\'ve got a line), never BINGO', !/BINGO/.test(TRYSRC));

print('');
if (bad) print(bad + ' of ' + ran + ' checks FAILED'); else print('ALL ' + ran + ' CHECKS PASSED');
