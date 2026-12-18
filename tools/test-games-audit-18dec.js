/* THE LIVE GAMES AUDIT, 18 DEC 2026 (builds/full-audit-18dec/A-live-games.md, faults F1 to F7, S2 to S4).

   1. Bingo (F1), raffle and members draw (S4): "<- All games" while a game is on asks the same question Release 11 gave
      trivia and musical bingo ("The game is still on. To finish it, use End game", Leave / Stay). Stay keeps the host on
      the console; Leave goes to all games. At setup, in a lobby, or with the game won it is the plain way back.
      Bingo's way back keeps the game: showGameSelect and selectGame("bingo") never touch the game itself, so a tap on
      Bingo brings it back.
   2. Change setup (S2): every console tells Change setup when its game is on (busy), so a save never reloads the page
      under a running game. The click itself is held in tools/test-change-setup-17dec.js section 9.
   3. Player Leave game (F2): play.html's finishLeaving forgets the names the trivia and musical pages kept for this room
      too, so the next join asks for a name (siblingName finds nothing). The tokens stay: the Worker renames the same seat.
   4. TV members draw card (F3): a jackpot of $0 shows no amount (as What's on already does), never "$0" in gold.
   5. TV live check (S3): the 30 s /play/live answer naming a BINGO night on a wall that is on the ads pokes the realtime
      line and says hello, so a live console answers with the game. A trivia or musical answer, a quiet venue, an HQ hold,
      a suspended venue, or a wall already off the ads: nothing.
   6. Low (F6, F5): the code box says why 0, 1, 8, B, I, L and O do nothing; the light screen's week strip is light with
      dark words.

   Runs the REAL functions lifted from the pages. Run from the repo root:  jsc tools/test-games-audit-18dec.js */
var ran = 0, bad = 0;
function ok(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 300) : '')); } }
function lift(src, name) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) return null;
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k) + '\n';
}
function between(src, a, b) { var i = src.indexOf(a); if (i < 0) return ''; var j = src.indexOf(b, i + a.length); return j < 0 ? '' : src.slice(i, j + b.length); }
var IDX = readFile('venueplay/app/index.html');
var RA = readFile('venueplay/app/raffle/host.html');
var ME = readFile('venueplay/app/members/host.html');
var MU = readFile('venueplay/app/musical/host.html');
var TR = readFile('venueplay/app/trivia/host.html');
var PLAY = readFile('venueplay/play.html');
var TV = readFile('venueplay/tv.html');
var TON = readFile('venueplay/app/vp-tonight.css');
var ASK_RE = /^Leave the (game|raffle|draw) for all games\?\n\nThe (game|raffle|draw) is still on\. To finish it, use End game\.$/;
function asker(answer, log) { return function (m, o) { log.push([m, o]); return { then: function (cb) { cb(answer); } }; }; }

print('1a. bingo: "All games" asks while a game is running');
var gbt = lift(IDX, 'gamesBackTap');
ok('bingo: gamesBackTap is on the page', !!gbt);
ok('bingo: the back button is wired to it (and nothing else)', /\$\("gamesBack"\)\.addEventListener\("click", gamesBackTap\);/.test(IDX) && !/\$\("gamesBack"\)\.addEventListener\("click", function\(\)\{ _hostPicked=false; showGameSelect\(\); \}\);/.test(IDX));
function bingoTap(G, answer) {
  var log = [], W = { picked: true, menu: 0 };
  var fn = new Function('G', 'vpAsk', 'showGameSelect', 'W', 'var _hostPicked=W.picked;\n' + (gbt || 'function gamesBackTap(){}') + '\ngamesBackTap(); W.picked=_hostPicked; return W;');
  fn(G, asker(answer, log), function () { W.menu++; }, W);
  return { log: log, menu: W.menu, picked: W.picked };
}
var r1 = bingoTap({ status: 'running', won: false }, false);
ok('bingo, game running: tapping asks "Leave the game for all games?" (Leave / Stay), and Stay keeps the console', r1.log.length === 1 && ASK_RE.test(r1.log[0][0]) && /^Leave the game/.test(r1.log[0][0]) && r1.log[0][1].yes === 'Leave' && r1.log[0][1].no === 'Stay' && r1.menu === 0 && r1.picked === true, r1);
var r2 = bingoTap({ status: 'running', won: false }, true);
ok('bingo, game running: Leave goes to all games', r2.log.length === 1 && r2.menu === 1 && r2.picked === false, r2);
['setup', 'lobby'].forEach(function (s) {
  var r = bingoTap({ status: s, won: false }, true);
  ok('bingo, ' + s + ': straight to all games, no question', r.log.length === 0 && r.menu === 1 && r.picked === false, r);
});
var r3 = bingoTap({ status: 'running', won: true }, true);
ok('bingo, game won (Finish game pressed): straight to all games, no question', r3.log.length === 0 && r3.menu === 1, r3);
ok('bingo: the question uses the same words, word for word, as musical bingo',
  (gbt || '').indexOf('vpAsk("Leave the game for all games?\\n\\nThe game is still on. To finish it, use End game.", { yes:"Leave", no:"Stay" })') > 0 &&
  MU.indexOf('vpAsk("Leave the game for all games?\\n\\nThe game is still on. To finish it, use End game.", { yes:"Leave", no:"Stay" })') > 0);
var sgs = lift(IDX, 'showGameSelect') || '', sel = lift(IDX, 'selectGame') || '';
ok('bingo: going to all games leaves the game alone (showGameSelect changes no G.*), so a tap on Bingo brings it back',
  sgs.length > 0 && !/\bG\.[a-zA-Z]+\s*=[^=]/.test(sgs) && !/\bG\.[a-zA-Z]+\s*=[^=]/.test(sel) && /if\(G\.status==="running" \|\| G\.status==="lobby"\)\{ selectGame\("bingo"\); \}/.test(IDX));

print('\n1b. raffle and members draw: the same question while a draw is on');
var MU_WIRE = '(function(){ var pl=document.querySelector(".bar>.vp-navlink"); if(pl) pl.addEventListener("click", function(e){ playLinkTap(e, pl); }); })();';
function FakeLink() { this.l = []; }
FakeLink.prototype.addEventListener = function (t, f) { if (t === 'click') this.l.push(f); };
FakeLink.prototype.getAttribute = function (a) { return a === 'href' ? '/app' : null; };
FakeLink.prototype.tap = function () { var ev = { stopped: 0, preventDefault: function () { this.stopped++; } }; this.l.forEach(function (f) { f(ev); }); return ev; };
function drawPage(label, src, onName, G, CD, answer) {
  var body = (lift(src, 'playLinkTap') || 'function playLinkTap(){}\n') + (lift(src, onName) || '');
  var log = [], LOC = { href: '' }, lk = new FakeLink();
  var doc = { querySelector: function (s) { return s === '.bar>.vp-navlink' ? lk : null; } };
  new Function('G', 'CD', 'vpAsk', 'location', 'document', body + '\n' + MU_WIRE)(G, CD, asker(answer, log), LOC, doc);
  var ev = lk.tap();
  return { log: log, href: LOC.href, stopped: ev.stopped };
}
[['raffle', RA, 'raffleOn', 'raffle'], ['members', ME, 'drawOn', 'draw']].forEach(function (p) {
  var label = p[0], src = p[1], on = p[2], word = p[3];
  ok(label + ': playLinkTap and ' + on + ' are on the page, and the header link is wired like musical bingo', !!lift(src, 'playLinkTap') && !!lift(src, on) && src.indexOf(MU_WIRE) > 0);
  ok(label + ': the page loads vp-ask.js (the question is asked on the page, never confirm())', /<script src="\/app\/vp-ask\.js"><\/script>/.test(src));
  var busyG = label === 'raffle' ? { busy: false, round: null, sessionId: 'S1', gameId: 'G1', drawn: { 7: 1 } } : { busy: false, round: { seq: 1 } };
  var a = drawPage(label, src, on, busyG, null, false);
  ok(label + ', a draw on: tapping "All games" asks "Leave the ' + word + ' for all games?" (Leave / Stay), and Stay keeps the console',
    a.stopped === 1 && a.log.length === 1 && ASK_RE.test(a.log[0][0]) && a.log[0][0].indexOf('Leave the ' + word) === 0 && a.log[0][1].yes === 'Leave' && a.log[0][1].no === 'Stay' && a.href === '', a);
  var b = drawPage(label, src, on, busyG, null, true);
  ok(label + ', a draw on: Leave goes to /app', b.stopped === 1 && b.log.length === 1 && b.href === '/app', b);
  var c = drawPage(label, src, on, { busy: true, round: null, sessionId: '', gameId: '', drawn: {} }, null, false);
  ok(label + ', a draw in the air (busy): asks too', c.log.length === 1, c);
  var cd = drawPage(label, src, on, { busy: false, round: null, sessionId: '', gameId: '', drawn: {} }, { running: function () { return true; } }, false);
  ok(label + ', the countdown before a draw: asks too', cd.log.length === 1, cd);
  var d = drawPage(label, src, on, { busy: false, round: null, sessionId: '', gameId: '', drawn: {} }, { running: function () { return false; } }, true);
  ok(label + ', nothing on: a plain link, no question (the browser follows it)', d.log.length === 0 && d.stopped === 0, d);
});
var rEnded = drawPage('raffle', RA, 'raffleOn', { busy: false, round: null, sessionId: '', gameId: 'G1', drawn: { 7: 1 } }, null, true);
ok('raffle, after End game (the night closed): a plain link', rEnded.log.length === 0 && rEnded.stopped === 0, rEnded);

print('\n2. Change setup knows when a game is on (it never reloads the page under one)');
[['bingo (index.html)', IDX, 'bingoAdv', 'bingo'], ['musical', MU, 'musicalAdv', 'musical'], ['trivia', TR, 'triviaAdv', 'trivia'], ['raffle', RA, 'raffleAdv', 'raffles'], ['members', ME, 'membersAdv', 'members']].forEach(function (c) {
  var re = new RegExp('VPGameSetup\\.changeLink\\(document\\.querySelector\\("#' + c[2] + ' \\.vp-adv-body"\\), "' + c[3] + '", \\{ onSaved:function\\(\\)\\{ location\\.reload\\(\\); \\}, busy:([A-Za-z]+|function\\(\\)\\{[^\\n]*?\\}) \\}\\);');
  var m = re.exec(c[1]);
  ok(c[0] + ': Change setup is told when the game is on (busy)', !!m, c[2]);
});
/* each console's busy answer, run */
function runBusy(src, name, G, extra) { var b = lift(src, name); if (!b) return 'missing:' + name; return new Function('G', 'CD', 'VP_ONETAB', 'oneTabOn', b + '\nreturn ' + name + '();')(G, extra || null, null, function () { return false; }); }
ok('bingo busy: a lobby or a running game is busy, setup and a won game are not',
  runBusy(IDX, 'bingoBusy', { status: 'lobby', won: false, claimQueue: [] }) === true && runBusy(IDX, 'bingoBusy', { status: 'running', won: false, claimQueue: [] }) === true &&
  runBusy(IDX, 'bingoBusy', { status: 'setup', won: false, claimQueue: [] }) === false && runBusy(IDX, 'bingoBusy', { status: 'running', won: true, claimQueue: [] }) === false);

print('\n3. the player: Leave game, then the same code, asks for a name again');
var fl = lift(PLAY, 'finishLeaving'), sib = lift(PLAY, 'siblingName');
ok('play.html: finishLeaving and siblingName are on the page', !!fl && !!sib);
(function () {
  var store = { 'vp-name-ACDEFG': 'Audit Two', 'vp-tname-ACDEFG': 'Audit Two', 'vp-mname-ACDEFG': 'Audit Two',
    'vp-token-ACDEFG': 'a'.repeat(64), 'vp-ttoken-ACDEFG': 'a'.repeat(64), 'vp-mtoken-ACDEFG': 'a'.repeat(64), 'vp-name-OTHER2': 'Keep' };
  var ss = { 'vp-name-ACDEFG': 'Audit Two', vpHopName: 'Audit Two' };
  function S(o) { return { getItem: function (k) { return o[k] == null ? null : o[k]; }, setItem: function (k, v) { o[k] = String(v); }, removeItem: function (k) { delete o[k]; } }; }
  var shown = [], P = { room: 'ACDEFG', joined: true, cards: [1] };
  var out = new Function('P', 'localStorage', 'sessionStorage', 'show', 'setConn', 'window', 'ch', 'subscribed',
    (fl || '') + (sib || '') + '\nfinishLeaving(); return siblingName("ACDEFG");')(P, S(store), S(ss), function (v) { shown.push(v); }, function () {}, { location: { replace: function () {} } }, null, true);
  ok('after Leave game no name is left for this room on this phone (bingo, trivia, musical): the next join shows the name box',
    out === '' && !store['vp-name-ACDEFG'] && !store['vp-tname-ACDEFG'] && !store['vp-mname-ACDEFG'] && !ss['vp-name-ACDEFG'] && !ss.vpHopName, [out, store, ss]);
  ok('the seat tokens stay (the same seat is renamed by the Worker), and another room is not touched',
    store['vp-token-ACDEFG'] && store['vp-ttoken-ACDEFG'] && store['vp-mtoken-ACDEFG'] && store['vp-name-OTHER2'] === 'Keep', store);
})();

print('\n4. the TV members draw card never says "$0"');
var jl = /jackpot:([^\n]*?),(?:\s*\/\/[^\n]*)?\n\s*time:x\.draw_time/.exec(TV);
ok('tv.html: the draw card\'s jackpot line is there', !!jl);
if (jl) {
  var jf = new Function('x', 'return ' + jl[1] + ';');
  ok('a $0 jackpot shows no amount', jf({ current_jackpot_cents: 0 }) === '', jf({ current_jackpot_cents: 0 }));
  ok('no jackpot at all, and 30 cents (rounds to $0): no amount', jf({}) === '' && jf({ current_jackpot_cents: null }) === '' && jf({ current_jackpot_cents: 30 }) === '', [jf({}), jf({ current_jackpot_cents: 30 })]);
  ok('a real jackpot still shows: $1,250', jf({ current_jackpot_cents: 125000 }) === '$1,250', jf({ current_jackpot_cents: 125000 }));
}

print('\n5. the TV\'s 30 s live check covers bingo');
var nudge = lift(TV, 'liveBingoNudge');
ok('tv.html: liveBingoNudge is on the page, and the poll hands it every answer',
  !!nudge && /\.then\(function\(d\)\{ liveAsking=false; livePollAnswer\(d\); liveBingoNudge\(d\); \}\)/.test(TV));
function tvRun(d, over) {
  over = over || {};
  var W = { pokes: [], sent: [] };
  var VPC = { pokeAll: function (w) { W.pokes.push(w); } };
  new Function('window', 'tvSend', 'tvMode', 'adsHoldUntil', 'embedRetry', 'Date', 'VPChannel', (nudge || 'function liveBingoNudge(){}') + '\nliveBingoNudge(arguments[7]);')(
    { VPChannel: VPC }, function (m) { W.sent.push(m); }, over.mode || 'ads', over.hold || 0, over.retry || null, { now: function () { return 1000; } }, VPC, d);
  return W;
}
var bL = tvRun({ exists: true, live: true, format: '', join_code: 'X' });
ok('a bingo lobby (format "") on a wall on the ads: the line is poked and the wall says hello', bL.pokes.length === 1 && bL.sent.length === 1 && bL.sent[0].t === 'tv_here' && bL.sent[0].hello === true, bL);
var bR = tvRun({ exists: true, live: true, format: 'bingo' });
ok('a running bingo game (format "bingo"): the same', bR.pokes.length === 1 && bR.sent.length === 1, bR);
[['trivia', { exists: true, live: true, format: 'trivia' }], ['musical bingo', { exists: true, live: true, format: 'musical_bingo' }], ['a quiet venue', { exists: true, live: false }],
 ['a suspended venue', { exists: true, live: true, format: '', suspended: true }], ['no answer', null], ['no such venue', { exists: false }]].forEach(function (c) {
  var w = tvRun(c[1]);
  ok(c[0] + ': nothing (trivia and musical have their own screen, see test-tv-qr-fallback-17dec.js)', w.pokes.length === 0 && w.sent.length === 0, w);
});
var bH = tvRun({ exists: true, live: true, format: '' }, { hold: 5000 });
ok('HQ holds the ads: nothing', bH.pokes.length === 0 && bH.sent.length === 0, bH);
var bM = tvRun({ exists: true, live: true, format: '' }, { mode: 'bingo' });
ok('the wall is already on the game: nothing', bM.pokes.length === 0 && bM.sent.length === 0, bM);

print('\n6. low: the code box hint, and the light week strip');
var inl = between(PLAY, 'roomIn.addEventListener("input", function(){', '});');
ok('play.html: the code box\'s input handler is there', !!inl);
if (inl) {
  function typeCode(v) {
    var roomIn = { value: v }, err = { textContent: 'old' };
    new Function('roomIn', '$', 'paintCode', inl.replace(/^roomIn\.addEventListener\("input", function\(\)\{/, '').replace(/\}\);$/, ''))(roomIn, function (id) { return id === 'roomErr' ? err : null; }, function () {});
    return { value: roomIn.value, err: err.textContent };
  }
  var t1 = typeCode('ac1');
  ok('typing 1 after "ac": kept "AC", and a short line says codes never use 0, 1, 8, B, I, L or O',
    t1.value === 'AC' && /0, 1, 8, B, I, L (or|and) O/.test(t1.err) && !/[–—]/.test(t1.err), t1);
  ['0', '8', 'b', 'I', 'l', 'O'].forEach(function (ch) { var t = typeCode('AC' + ch); ok('typing ' + ch + ': the same line', t.value === 'AC' && t.err === t1.err, t); });
  var t2 = typeCode('acd');
  ok('a good letter clears the line', t2.value === 'ACD' && t2.err === '', t2);
}
function hex(s) { s = s.replace('#', ''); if (s.length === 3) s = s.split('').map(function (c) { return c + c; }).join(''); return [0, 2, 4].map(function (i) { return parseInt(s.substr(i, 2), 16) / 255; }); }
function lum(c) { var a = hex(c).map(function (v) { return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; }
function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
var ld = /body\.light \.vpt-week \.d\{background:(#[0-9A-Fa-f]{3,6});color:(#[0-9A-Fa-f]{3,6})\}/.exec(TON);
var lon = /body\.light \.vpt-week \.d\.on,body\.light \.vpt-week \.d\.ev\{background:(#[0-9A-Fa-f]{3,6});color:(#[0-9A-Fa-f]{3,6})\}/.exec(TON);
ok('light screen: a plain day is a light chip with words at 4.5:1 or better', !!ld && lum(ld[1]) > 0.6 && contrast(ld[1], ld[2]) >= 4.5, ld && [ld[1], ld[2], ld && contrast(ld[1], ld[2])]);
ok('light screen: a day with something on is a light chip with dark words at 7:1 or better', !!lon && lum(lon[1]) > 0.5 && contrast(lon[1], lon[2]) >= 7, lon && [lon[1], lon[2], contrast(lon[1], lon[2])]);
ok('light screen: today and the picked day keep an outline you can see on white', /body\.light \.vpt-week \.d\.now\{outline-color:rgba\(25,20,32,\.[3-9]\d*\)\}/.test(TON) && /body\.light \.vpt-week \.d\.picked\{outline-color:#191420\}/.test(TON));

if (bad) { print('\n' + (ran - bad) + ' of ' + ran + ' checks pass'); throw new Error(bad + ' check(s) failed'); }
print('\nALL ' + ran + ' CHECKS PASSED');
