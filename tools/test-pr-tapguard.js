/* PUNTERS RECKON: ONE TAP, ONE STEP (touch run 2, 28 Dec 2026, Jobs row 890, INBOX 1433; builds/pr-tapguard-28dec-plan.md).

   The Punters Reckon round lives in the trivia host console (?pr=1). Its buttons change under the finger: Start Punters
   Reckon -> First board, End this board now -> Next board -> End this board now. This RUNS the real /app/vp-tapguard.js with
   a fake clock and fake buttons, and the real tapMoment() of trivia/host.html (the step the console is on, which now knows
   the Punters Reckon round and whether a board is up), and reads the page for what cannot run here.

     1. every PR button: a double tap (90 and 220 ms) is ONE step, a tap 700 ms later is a step, the Finish hold is left alone
     2. the step key moves with the round and the board, and falls back (fail open) when the game object throws
     3. the console installs the guard with tapMoment, and the PR buttons live inside the guarded areas

   Run from the repo root:  jsc tools/test-pr-tapguard.js
*/
var GUARD = readFile('venueplay/app/vp-tapguard.js');
var HOST = readFile('venueplay/app/trivia/host.html');
var ran = 0, bad = 0;
function show(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (extra !== undefined && !c ? '   -> ' + extra : '')); if (!c) bad++; }
function liftFrom(src, name, where) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' in ' + where + ' - a test that cannot find its subject cannot fail');
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k) + '\n';
}
var window = {};
(new Function('window', GUARD))(window);
var VPTapGuard = window.VPTapGuard;

/* ---- the real tapMoment, on a stand-in G ---- */
var G = { status: 'setup', gameId: '', current: null, pr: null, roundType: 'trivia' };
var tapMoment = (new Function('G', liftFrom(HOST, 'tapMoment', 'trivia/host.html') + 'return tapMoment;'))(G);

print('1. every Punters Reckon button: one double tap, one step');
function El(id) { this.id = id || ''; this.children = []; this.parentNode = null; this.style = {}; this.listeners = {}; this.textContent = ''; this.classList = { contains: function () { return false; } }; }
El.prototype.appendChild = function (c) { c.parentNode = this; this.children.push(c); return c; };
El.prototype.clear = function () { this.children = []; };
El.prototype.querySelectorAll = function (s) { var o = []; (function w(n) { n.children.forEach(function (c) { if (c.isBtn) o.push(c); w(c); }); })(this); return o; };
El.prototype.closest = function (s) { return this.isBtn ? this : null; };
function btn(txt, id, press) { var b = new El(id); b.isBtn = true; b.textContent = txt; if (press) b.classList = { contains: function (c) { return c === 'vp-press'; } }; return b; }
var NOW = 100000, CAP = [];
var BODY = new El('runBody'), BAR = new El('startBar');
var DOC = { getElementById: function (id) { return { runBody: BODY, startBar: BAR }[id] || null; }, addEventListener: function (t, f, cap) { if (cap === true && t === 'click') CAP.push(f); } };
var gi = VPTapGuard.install(DOC, ['runBody', 'startBar'], { now: function () { return NOW; }, moment: tapMoment });
function click(b, detail) { var ev = { target: b, detail: detail === undefined ? 1 : detail, stopped: false }; ev.preventDefault = function () {}; ev.stopImmediatePropagation = function () { ev.stopped = true; };
  CAP.forEach(function (f) { if (!ev.stopped) f(ev); }); if (!ev.stopped) (b.listeners.click || []).forEach(function (f) { f(ev); }); return ev; }
function on(b, f) { (b.listeners.click = b.listeners.click || []).push(f); }

/* a PR night: lobby -> ready -> board -> over -> board, with the same repaint the console does (the button under the finger changes) */
var LOG = [];
G.roundType = 'pr'; G.pr = { round: 0, board: null };
var PRS = { round: 0, board: false };
G.pr = { get round() { return PRS.round; }, get board() { return PRS.board ? {} : null; } };
function paintRun() {
  BODY.clear(); var fin = btn('Finish Punters Reckon', '', true); on(fin, function () { LOG.push('finish-click'); });
  if (PRS.board) { var e = btn('End this board now'); on(e, function () { LOG.push('end'); PRS.board = false; G.status = 'ready'; paintRun(); }); BODY.appendChild(e); }
  else { var n = btn(PRS.round ? 'Next board' : 'First board'); on(n, function () { LOG.push('board'); PRS.round++; PRS.board = true; G.status = 'question'; paintRun(); }); BODY.appendChild(n); }
  BODY.appendChild(fin); gi.relook();
}
var sb = btn('Open lobby', 'startBtn'); BAR.appendChild(sb);
on(sb, function () {
  if (sb.textContent === 'Open lobby') { LOG.push('lobby'); sb.textContent = 'Start Punters Reckon'; G.status = 'lobby'; }
  else { LOG.push('start'); G.status = 'ready'; BAR.clear(); paintRun(); }
  gi.relook();
});
function reset(extra) { NOW += 5000; }
[90, 220].forEach(function (gap) {
  LOG = []; PRS = { round: 0, board: false }; G.status = 'setup'; sb.textContent = 'Open lobby'; BAR.clear(); BAR.appendChild(sb); BODY.clear(); gi.relook();
  NOW += 5000; click(sb); NOW += gap; click(sb);
  show(gap + ' ms: Open lobby double tap opens the lobby once and does not start the night', LOG.join() === 'lobby', LOG.join());
  NOW += 1000; click(sb); NOW += gap; click(sb);
  show(gap + ' ms: Start Punters Reckon double tap starts once and does not put a board up (First board waits)', LOG.join() === 'lobby,start' && !PRS.board && PRS.round === 0, LOG.join());
  NOW += 1000; click(BODY.children[0]); NOW += gap; click(BODY.children[0]);
  show(gap + ' ms: First board double tap puts board 1 up once and does not end it', LOG.join() === 'lobby,start,board' && PRS.board && PRS.round === 1, LOG.join() + ' ' + PRS.round + PRS.board);
  NOW += 1000; click(BODY.children[0]); NOW += gap; click(BODY.children[0]);
  show(gap + ' ms: End this board now double tap ends the board once and does not put the next one up', LOG.join() === 'lobby,start,board,end' && !PRS.board && PRS.round === 1, LOG.join());
  NOW += 1000; click(BODY.children[0]); NOW += gap; click(BODY.children[0]);
  show(gap + ' ms: Next board double tap puts board 2 up once and does not end it', LOG.join() === 'lobby,start,board,end,board' && PRS.board && PRS.round === 2, LOG.join());
  NOW += 700; click(BODY.children[0]); NOW += 700; click(BODY.children[0]);
  show(gap + ' ms: deliberate taps 700 ms apart both land (End, then Next board: board 3 up)', LOG.join() === 'lobby,start,board,end,board,end,board' && PRS.round === 3 && PRS.board, LOG.join());
});
/* the clock ends the board as the host taps: a script path (no pointer) ends it, the finger lands on the new Next board */
LOG = []; PRS = { round: 4, board: true }; G.status = 'question'; paintRun();
NOW += 3000; var endB = BODY.children[0]; endB.listeners.click[0]({});
NOW += 150; click(BODY.children[0]);
show('the clock ends the board and the finger taps 150 ms later on the new Next board: swallowed (no board 5)', LOG.join() === 'end' && !PRS.board && PRS.round === 4, LOG.join());
NOW += 700; click(BODY.children[0]);
show('...and a tap once the 600 ms are over puts board 5 up', LOG.join() === 'end,board' && PRS.round === 5, LOG.join());
/* a slow repaint (a busy tablet: the console repaints 400 ms after the tap): the buttons have not changed yet when the second tap lands */
LOG = []; PRS = { round: 6, board: false }; G.status = 'ready'; paintRun();
NOW += 3000; var slowB = BODY.children[0], slowFn = slowB.listeners.click[0];
slowB.listeners.click = [function () { LOG.push('board'); PRS.round++; PRS.board = true; G.status = 'question'; }];   // the step happens, the repaint is late
click(slowB); NOW += 220; click(slowB);
show('a double tap (220 ms) before a late repaint: the first tap is the only step (the same button is still under the finger)', LOG.join() === 'board' && PRS.round === 7, LOG.join());
NOW += 180; paintRun();
/* Finish is a hold: the guard leaves it alone */
NOW += 3000; var fin2 = BODY.children[1]; NOW += 5; click(BODY.children[0]); NOW += 20; var ef = click(fin2);
show('Finish Punters Reckon (.vp-press) is left alone: its click reaches it even 20 ms after another tap', !ef.stopped && LOG[LOG.length - 1] === 'finish-click', LOG.join());

print('\n2. the step key knows the Punters Reckon round and board');
G.status = 'ready'; G.pr = { round: 2, board: null }; var k1 = tapMoment();
G.pr = { round: 2, board: {} }; var k2 = tapMoment();
G.pr = { round: 3, board: {} }; var k3 = tapMoment();
show('a board going up changes the step key', k1 !== k2, k1 + ' | ' + k2);
show('the next round, board up again, changes it too', k2 !== k3, k2 + ' | ' + k3);
G.pr = { round: 3, board: {} }; show('the same round and board gives the same key (a repaint changes nothing)', tapMoment() === k3);
G.pr = null; G.roundType = 'trivia'; G.status = 'question'; G.gameId = 'g1'; G.current = { qseq: 4 };
show('a trivia round keeps its old key: status:game:question', tapMoment() === 'question:g1:4', tapMoment());
G.pr = { get round() { throw new Error('boom'); }, board: null }; G.status = 'ready'; G.gameId = ''; G.current = null; var kf;
try { kf = tapMoment(); } catch (e) { kf = 'THROWN'; }
show('a game object that throws never breaks the guard: the key falls back to status:game:question (fail open)', kf === 'ready::0', kf);
G.pr = { round: 1, board: {} }; var gm = VPTapGuard.make({ now: function () { return NOW; } });
gm.look(['@' + k2]); NOW += 5000; gm.look(['@' + k3, ':End this board now']);
show('a new board with the SAME button words is a new step: a tap right after it is swallowed', gm.allow({ detail: 1 }) === false);

print('\n3. the console');
show('trivia/host.html installs the guard on #runBody and #startBar with tapMoment as its moment', /VPTapGuard\.install\(document, \["runBody","startBar"\], \{ moment:tapMoment \}\)/.test(HOST));
show('the Punters Reckon buttons are built into #runBody (renderPRRun) and the Start button is in #startBar', /function renderPRRun\(body\)/.test(HOST) && /id="startBar"><button class="btn pink big" id="startBtn"/.test(HOST) && /if\(G\.roundType==="pr" && G\.pr\) return renderPRRun\(body\)/.test(HOST));
show('Finish Punters Reckon is the hold button (endBtn -> holdToEnd -> VPPressHold), never a click one', /body\.appendChild\(endBtn\("Finish Punters Reckon"\)\)/.test(HOST) && /VPPressHold\.attach\(b/.test(HOST));

print('\n' + (bad ? bad + ' of ' + ran + ' CHECKS FAILED' : 'ALL ' + ran + ' CHECKS PASSED'));
if (bad) throw new Error(bad + ' failed');
