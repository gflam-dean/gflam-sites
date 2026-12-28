/* ONE TAP, ONE STEP ON THE BINGO AND MUSICAL BINGO CONSOLES (28 Dec 2026, INBOX 1417;
   venue-enrich/builds/tapguard-bingo-musical-28dec-plan.md). The trivia console has had /app/vp-tapguard.js since 27 Dec
   (tools/test-host-double-tap.js); this is the same guard on the other two consoles.

   This RUNS the real /app/vp-tapguard.js over a small fake DOM, with each console's REAL step function (tapStep, lifted out of
   the page) reading a fake G, and reads the pages for what cannot run here (the script tag, the install line and its areas,
   the touch-action CSS). The touches themselves are replayed in Chrome by tools/tapguard-bingo-musical-in-chrome.test.py.

     1. both consoles load the guard and install it on the right areas, with their own step
     2. bingo's step: a new step on each real change (a claim in, a confirm, Winner!, Confirm win, the game done), the same on a
        repaint, NOT on a ball (a real-balls caller taps a number and then Winner! straight away)
     3. musical's step: the same for its claims, the carry-on box and the pattern
     4. a step that throws falls back to the labels (fail open)
     5. the real sequences: real balls Confirm win -> Keep playing for Two lines in its place; musical Not this one -> Not this
        one; Open lobby -> Start game; Confirm winner -> the carry-on box's pattern
     6. what is left out stays out: Next number, Play song, the real-balls grid, the carry-on prize chips, End game
     8. review 28 Dec MUST 1: a step that changes with NO repaint (a draw id landing, a saved pattern applied at load) never eats
        a later tap: the guard looks on a 150 ms tick. These checks never call g.relook() inside a handler.
     9. review 28 Dec SHOULD 1: bingo End game with a claim waiting, double tap 90 ms: the night is NOT ended; 0.6 s later it is
    10. review 28 Dec SHOULD 2: Undo, then the right number 300 to 550 ms later: called; Undo's own double tap: one number back
    11. review 28 Dec SHOULD 4: in a tie, the held buttons carry their final words (no label swap at 700 ms)
   12. Jobs row 892: the claim leaves with no tap on the console: the label and the arming go with it

   Run from the repo root:  jsc tools/test-tapguard-bingo-musical.js
*/
var GUARD = readFile('venueplay/app/vp-tapguard.js');
var BINGO = readFile('venueplay/app/index.html');
var MUSIC = readFile('venueplay/app/musical/host.html');
var ran = 0, bad = 0;
function show(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (extra !== undefined && !c ? '   -> ' + extra : '')); if (!c) bad++; }
function liftFrom(src, name, where) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' in ' + where + ' - a test that cannot find its subject cannot fail');
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k) + '\n';
}
function stepOf(src, where) { return (new Function('G', liftFrom(src, 'tapStep', where) + 'return tapStep;')); }

var window = {};
(new Function('window', GUARD))(window);
var VPTapGuard = window.VPTapGuard;
show('vp-tapguard.js defines VPTapGuard (install, 600 ms)', !!VPTapGuard && typeof VPTapGuard.install === 'function' && VPTapGuard.MS === 600);

/* ---- 1. the pages ---- */
print('\n1. both consoles load the guard and install it on their action areas');
var BIDS = ['startBar', 'claimQueue', 'callerWinBar', 'callerWinBtn'], MIDS = ['startBar', 'claimQueue', 'carryPats', 'carryEnd'];
function installIds(src) {
  var m = /\n  if\(window\.VPTapGuard\) G\.tapGuard=VPTapGuard\.install\(document, (\[[^\]]*\]), \{ moment:tapStep, quiet:(\[[^\]]*\]), follow:(\[[^\]]*\]) \}\);/.exec(src);
  return m ? JSON.parse(m[1]).concat(['|quiet'], JSON.parse(m[2]), ['|follow'], JSON.parse(m[3])) : null;
}
show('bingo (/app/index.html) loads /app/vp-tapguard.js', /\n<script src="\/app\/vp-tapguard\.js"><\/script>/.test(BINGO));
show('musical loads /app/vp-tapguard.js', /\n<script src="\/app\/vp-tapguard\.js"><\/script>/.test(MUSIC));
var BQ = ['nextBtn', 'vpAsk', 'vpTakeover'], BF = ['callerGrid', 'callerUndoBtn', 'cancelLobbyBtn', 'downloadRecordBtn'], MQ0 = ['vpAsk', 'vpTakeover'], MF = ['playNextBtn', 'cancelLobbyBtn'];
var bi = installIds(BINGO), mi = installIds(MUSIC);
show('bingo installs it on the start bar, the claim queue and the real-balls winner bar and Winner! button, with its step', JSON.stringify(bi) === JSON.stringify(BIDS.concat(['|quiet'], BQ, ['|follow'], BF)), JSON.stringify(bi));
show('musical installs it on the start bar, the claim queue and the carry-on box\'s patterns and End game, with its step', JSON.stringify(mi) === JSON.stringify(MIDS.concat(['|quiet'], MQ0, ['|follow'], MF)), JSON.stringify(mi));
show('bingo: Next number and the vp-ask prompt are guarded QUIET (both rules, their words never looked at: the countdown); the 1 to 90 grid and Undo FOLLOW (a tap there never starts a window)', !!bi);
show('musical: the vp-ask prompt QUIET, Play song FOLLOWS (its 20 s countdown never makes anything inert)', !!mi);
show('bingo: the armed End game label wraps on a phone, never cut off', BINGO.indexOf('  #endBar .resolve>#endGameBtn{white-space:normal;line-height:1.2}') >= 0);
show('the install runs AFTER the page has wired its own click handlers (bingo: after the claim queue\'s)', bi && BINGO.indexOf('G.tapGuard=VPTapGuard.install') > BINGO.indexOf('$("claimQueue").addEventListener("click"'));
show('musical: after the claim queue\'s and the carry-on box\'s', mi && MUSIC.indexOf('G.tapGuard=VPTapGuard.install') > MUSIC.indexOf('$("carryEnd").addEventListener("click", endGameNow);'));
show('bingo: the guarded buttons skip the double-tap zoom wait (touch-action:manipulation)', BINGO.indexOf('#startBar button,#claimQueue button,#callerWinBar button,#callerWinBtn{touch-action:manipulation}') >= 0);
show('musical: the same', MUSIC.indexOf('#startBar button,#claimQueue button,#carryPats button,#carryEnd{touch-action:manipulation}') >= 0);
/* the guarded areas hold what the plan says, and the left-out buttons sit outside them */
function blockOf(src, id) { var i = src.indexOf('id="' + id + '"'); if (i < 0) return ''; var s = src.lastIndexOf('<', i), tag = /^<(\w+)/.exec(src.slice(s))[1], d = 0, k = s;
  var re = new RegExp('<(/?)' + tag + '\\b', 'g'); re.lastIndex = s; var m; while ((m = re.exec(src))) { d += m[1] ? -1 : 1; if (d === 0) { k = src.indexOf('>', m.index) + 1; break; } } return src.slice(s, k); }
['newGameBtn', 'endGameBtn'].forEach(function (id) {
  var inside = BIDS.some(function (a) { return blockOf(BINGO, a).indexOf('id="' + id + '"') >= 0 && a !== id; });
  show('bingo: #' + id + ' is outside every guarded area (left out on purpose)', BINGO.indexOf('id="' + id + '"') >= 0 && !inside);
});
['playPauseBtn', 'revealBtn', 'newGameBtn', 'endGameBtn', 'carryPrize'].forEach(function (id) {
  var inside = MIDS.some(function (a) { return blockOf(MUSIC, a).indexOf('id="' + id + '"') >= 0 && a !== id; });
  show('musical: #' + id + ' is outside every guarded area (left out on purpose)', MUSIC.indexOf('id="' + id + '"') >= 0 && !inside);
});
show('bingo: Confirm win and the what-next buttons are inside #callerWinBar', /id="callerConfirmBtn"/.test(blockOf(BINGO, 'callerWinBar')) && /id="cwNextBtns"/.test(blockOf(BINGO, 'callerWinBar')));

/* ---- 2. bingo's step ---- */
print('\n2. bingo: the step');
var bstep = stepOf(BINGO, 'index.html');
var BG = { status: 'running', drawId: 'd1', idx: 4, claims: [], lastWins: [], callerWin: null, won: false };
var sb = bstep(BG), k0 = sb(); BG.idx = 5;
show('a ball (or a number on the real-balls grid) is NOT a new step: Winner! is not dead after every call', sb() === k0, k0 + ' / ' + sb());
BG.claims = [{ pid: 'p1', seq: 3 }]; var k1 = sb();
show('a claim in is a new step', k1 !== k0, k1);
BG.claims = [{ pid: 'p2', seq: 4 }]; var k1b = sb();
show('a different claim in its place is a new step', k1b !== k1, k1b);
BG.claims = []; BG.lastWins = [{ pid: 'p2' }]; var k2 = sb();
show('Confirm winner (the claim moves to the confirmed list: Keep playing / Finish game drawn) is a new step', k2 !== k1b && k2 !== k0, k2);
BG.lastWins = []; BG.callerWin = { step: 'check' }; var k3 = sb();
show('real balls: Winner! is a new step', k3 !== k0, k3);
BG.callerWin = { step: 'won' }; var k4 = sb();
show('real balls: Confirm win (Confirm win becomes Keep playing for ... in the same place) is a new step', k4 !== k3, k4);
show('the same state read again is the same step (a repaint makes nothing inert)', sb() === k4);
BG.callerWin = null; BG.won = true; show('the game done is a new step', sb() !== k0);
BG.status = 'lobby'; BG.won = false; show('the lobby is a new step', sb() !== k0);
show('a G with nothing on it does not throw', (function () { try { bstep({})(); return true; } catch (e) { return false; } })());

/* ---- 3. musical's step ---- */
print('\n3. musical: the step');
var mstep = stepOf(MUSIC, 'musical/host.html');
var MG = { status: 'running', gameId: 'g1', claims: [], _nextPat: '', pattern: 'one', qIdx: 2 };
var sm = mstep(MG), m0 = sm(); MG.qIdx = 3;
show('a song played is NOT a new step', sm() === m0);
MG.claims = [{ claimId: 'a' }, { claimId: 'b' }]; var m1 = sm();
show('two claims in is a new step', m1 !== m0);
MG.claims = [{ claimId: 'b' }]; var m2 = sm();
show('Not this one on the first (the second claim moves up into its place) is a new step', m2 !== m1, m1 + ' / ' + m2);
MG.claims = []; MG._nextPat = 'two'; var m3 = sm();
show('Confirm winner (the carry-on box opens) is a new step', m3 !== m2 && m3 !== m0);
MG._nextPat = ''; MG.pattern = 'two'; show('carried on to a new pattern is a new step', sm() !== m0 && sm() !== m3);
MG.status = 'lobby'; show('the lobby is a new step', sm() !== m0);
MG.status = 'running'; MG.pattern = 'one'; MG.claims = [{ claimId: 'a' }]; var m4 = sm(); MG.claims = [{ claimId: 'c' }];
show('a different claim in the same place (the same count) is a new step', sm() !== m4);
MG.claims = []; MG._nextPat = ''; var m5 = sm(); MG._nextPat = 'two';
show('the carry-on box opening, with nothing else changed, is a new step', sm() !== m5);
MG._nextPat = '';
show('the same state read again is the same step', sm() === sm());
show('a G with nothing on it does not throw', (function () { try { mstep({})(); return true; } catch (e) { return false; } })());

/* ---- fake DOM ---- */
function El(tag, id) { this.tagName = tag.toUpperCase(); this.id = id || ''; this.children = []; this.parentNode = null; this.style = {}; this._t = ''; this.cls = {}; this.listeners = {}; this.attrs = {};
  var self = this; this.classList = { contains: function (c) { return !!self.cls[c]; }, add: function (c) { self.cls[c] = 1; } }; }
Object.defineProperty(El.prototype, 'textContent', { get: function () { return this.children.length ? this.children.map(function (c) { return c.textContent; }).join('') : this._t; }, set: function (v) { this._t = String(v); this.children = []; } });
El.prototype.appendChild = function (c) { c.parentNode = this; this.children.push(c); return c; };
El.prototype.clear = function () { this.children.forEach(function (c) { c.parentNode = null; }); this.children = []; };
El.prototype.querySelectorAll = function () { var out = []; (function w(n) { n.children.forEach(function (c) { if (c.tagName === 'BUTTON') out.push(c); w(c); }); })(this); return out; };
El.prototype.closest = function () { for (var n = this; n; n = n.parentNode) if (n.tagName === 'BUTTON') return n; return null; };
El.prototype.addEventListener = function (t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); };
function btn(text, id, onclick) { var b = new El('button', id); b.textContent = text; if (onclick) b.addEventListener('click', onclick); return b; }
function world(ids, extra) {
  var els = {}, cap = [], keys = []; ids.concat(extra || []).forEach(function (id) { els[id] = new El(['callerWinBtn', 'carryEnd', 'nextBtn', 'callerUndoBtn', 'playNextBtn', 'cancelLobbyBtn', 'downloadRecordBtn'].indexOf(id) >= 0 ? 'button' : 'div', id); });
  var doc = { getElementById: function (id) { return els[id] || null; }, addEventListener: function (t, f, c) { if (t === 'click' && c === true) cap.push(f); if (t === 'keydown' && c === true) keys.push(f); } };
  return { els: els, doc: doc, key: function (b, repeat) { var ev = { target: b, key: 'Enter', repeat: !!repeat, stopped: false, preventDefault: function () {}, stopImmediatePropagation: function () { ev.stopped = true; } };
    keys.forEach(function (f) { if (!ev.stopped) f(ev); }); return ev; }, click: function (b, detail) { var ev = { target: b, detail: detail === undefined ? 1 : detail, stopped: false };
    ev.preventDefault = function () { ev.prevented = true; }; ev.stopImmediatePropagation = function () { ev.stopped = true; };
    cap.forEach(function (f) { if (!ev.stopped) f(ev); }); if (!ev.stopped) (b.listeners.click || []).forEach(function (f) { f(ev); }); return ev; } };
}
var NOW = 100000;
function clock() { return NOW; }

/* ---- 4. fail open ---- */
print('\n4. a step that throws falls back to the labels');
var W0 = world(['startBar']); var thrown = 0;
var g0 = VPTapGuard.install(W0.doc, ['startBar'], { now: clock, moment: function () { thrown++; throw new Error('G not there yet'); } });
var b0 = btn('Open lobby', 'startBtn'); var hits0 = 0; b0.addEventListener('click', function () { hits0++; }); W0.els.startBar.appendChild(b0); g0.relook();
NOW += 2000; var e0 = W0.click(b0);
show('the step threw, the tap still goes through (the guard runs on the labels alone)', thrown > 0 && hits0 === 1 && !e0.stopped, [thrown, hits0]);

/* ---- 5. the real sequences ---- */
print('\n5a. bingo, real balls: Confirm win -> Keep playing for Two lines in its place');
var WB = world(BIDS), LOGB = [];
var BGS = { status: 'running', drawId: 'd1', idx: 4, claims: [], lastWins: [], callerWin: null, won: false };
var gb = VPTapGuard.install(WB.doc, BIDS, { now: clock, moment: bstep(BGS) });
/* the bar always holds BOTH sets of buttons; a class shows one (as the page's cwCheck / cwNext): the words never change */
var cwYes = btn('Confirm win', 'callerConfirmBtn', function () { if (BGS.callerWin && BGS.callerWin.step === 'check') { BGS.callerWin.step = 'won'; LOGB.push('confirm'); } gb.relook(); });   // relook: the page's MutationObserver sees renderCallerWin's text
var cwNot = btn('Not a win, keep playing', 'callerNotWinBtn');
var cwTwo = btn('Keep playing for Two lines', '', function () { if (BGS.callerWin && BGS.callerWin.step === 'won') { BGS.callerWin = null; LOGB.push('two'); } gb.relook(); });
WB.els.callerWinBar.appendChild(cwYes); WB.els.callerWinBar.appendChild(cwNot); WB.els.callerWinBar.appendChild(cwTwo);
var winner = WB.els.callerWinBtn; winner.textContent = 'Winner!'; winner.addEventListener('click', function () { BGS.callerWin = { step: 'check' }; LOGB.push('winner'); gb.relook(); });
gb.relook();
NOW += 3000; BGS.idx = 5; NOW += 200; WB.click(winner);
show('Winner! 200 ms after a number was called goes through (a ball is not a step)', LOGB.join() === 'winner', LOGB.join());
NOW += 1500; WB.click(cwYes);
show('Confirm win confirms', LOGB.join() === 'winner,confirm', LOGB.join());
NOW += 90; var eb = WB.click(cwTwo);
show('the second tap of a 90 ms double tap lands on Keep playing for Two lines and is swallowed: the host\'s choice still waits', LOGB.join() === 'winner,confirm' && eb.stopped, LOGB.join());
NOW += 700; WB.click(cwTwo);
show('a deliberate tap 700 ms later goes through', LOGB.join() === 'winner,confirm,two', LOGB.join());

print('\n5b. bingo, the claim queue: Confirm winner -> Keep playing / Finish game');
var CQ = WB.els.claimQueue, LOGQ = [];
function paintClaim() { CQ.clear(); CQ.appendChild(btn('Confirm winner', '', function () { BGS.claims = []; BGS.lastWins = [{ pid: 'p1' }]; LOGQ.push('confirm'); paintWon(); })); CQ.appendChild(btn('Play on', '')); gb.relook(); }
function paintWon() { CQ.clear(); CQ.appendChild(btn('Keep playing', '', function () { BGS.lastWins = []; LOGQ.push('keepplaying'); })); CQ.appendChild(btn('Finish game', '')); gb.relook(); }
NOW += 5000; BGS.claims = [{ pid: 'p1', seq: 1 }]; paintClaim();
NOW += 1500; WB.click(CQ.children[0]); NOW += 120; WB.click(CQ.children[0]);
show('Confirm winner double tap (120 ms): one confirm, Keep playing not pressed', LOGQ.join() === 'confirm', LOGQ.join());
NOW += 800; WB.click(CQ.children[0]);
show('...and Keep playing works on a later tap', LOGQ.join() === 'confirm,keepplaying', LOGQ.join());

print('\n5c. bingo: Open lobby -> Start calling numbers');
var SB = btn('Open lobby', 'startBtn'), LOGS = [];
SB.addEventListener('click', function () { if (SB.textContent === 'Open lobby') { BGS.status = 'lobby'; LOGS.push('lobby'); SB.textContent = 'Start calling numbers'; } else { BGS.status = 'running'; LOGS.push('start'); } gb.relook(); });
WB.els.startBar.appendChild(SB); gb.relook();
NOW += 3000; WB.click(SB); NOW += 90; WB.click(SB);
show('Open lobby double tap: the lobby opens, the game does not start', LOGS.join() === 'lobby', LOGS.join());
NOW += 1000; WB.click(SB); show('Start calling numbers works on a later tap', LOGS.join() === 'lobby,start', LOGS.join());
NOW += 2000; var ek = WB.click(cwYes, 0);
show('a keyboard / script click (detail 0) is never held back', !ek.stopped);

print('\n5d. musical: Not this one -> Not this one, Confirm winner -> the carry-on box');
var WM = world(MIDS, ['carryPrizeBtns']), LOGM = [];
var MGS = { status: 'running', gameId: 'g1', claims: [{ claimId: 'ann' }, { claimId: 'ben' }], _nextPat: '', pattern: 'one' };
var gm = VPTapGuard.install(WM.doc, MIDS, { now: clock, moment: mstep(MGS) });
var MQ = WM.els.claimQueue;
function paintM() { MQ.clear(); MGS.claims.forEach(function (c, i) {
  MQ.appendChild(btn(MGS.claims.length > 1 ? 'Confirm just ' + c.claimId : 'Confirm winner', '', function () { LOGM.push('confirm ' + c.claimId); MGS.claims = []; MGS._nextPat = 'two'; paintM(); paintCarry(); }));
  MQ.appendChild(btn(MGS.claims.length > 1 ? 'Not this one' : 'Not a winner, play on', '', function () { LOGM.push('reject ' + c.claimId); MGS.claims.splice(i, 1); paintM(); })); });
  gm.relook(); }
var CP = WM.els.carryPats;
function paintCarry() { CP.clear(); CP.appendChild(btn('Two lines across', '', function () { LOGM.push('carry two'); MGS._nextPat = ''; MGS.pattern = 'two'; })); gm.relook(); }
NOW += 5000; paintM();
NOW += 1500; WM.click(MQ.children[1]); NOW += 90; WM.click(MQ.children[1]);
show('Not this one on Ann, 90 ms double tap: Ann waved off once, Ben (now in her place) is NOT', LOGM.join() === 'reject ann', LOGM.join());
NOW += 900; WM.click(MQ.children[0]); NOW += 150; var ec = WM.click(CP.children[0]);
show('Confirm winner on Ben, then a tap 150 ms later on the carry-on box\'s pattern: swallowed, the box waits for the host', LOGM.join() === 'reject ann,confirm ben' && ec.stopped, LOGM.join());
var chip = btn('$50 bar tab', ''), chipHits = 0; chip.addEventListener('click', function () { chipHits++; }); WM.els.carryPrizeBtns.appendChild(chip);
NOW += 100; WM.click(chip);
show('the carry-on box\'s prize chips are not guarded: a chip tapped straight after is taken', chipHits === 1, chipHits);
NOW += 700; WM.click(CP.children[0]);
show('the pattern taps through once its 600 ms are over', LOGM.join() === 'reject ann,confirm ben,carry two', LOGM.join());

print('\n5e. musical: Open lobby -> Start game');
var MSB = btn('Open lobby', 'startBtn'), LOGMS = [];
MSB.addEventListener('click', function () { if (MGS.status !== 'lobby') { MGS.status = 'lobby'; LOGMS.push('/session'); MSB.textContent = 'Start game'; } else { MGS.status = 'running'; LOGMS.push('/host/game'); } gm.relook(); });
MGS.status = 'setup'; WM.els.startBar.appendChild(MSB); gm.relook();
NOW += 3000; WM.click(MSB); NOW += 90; WM.click(MSB);
show('Open lobby double tap: one /session, no /host/game', LOGMS.join() === '/session', LOGMS.join());
NOW += 1000; WM.click(MSB); show('Start game works on a later tap', LOGMS.join() === '/session,/host/game', LOGMS.join());

/* ---- 6. touch run 2 (28 Dec 2026): the prompt, Undo, Not a win, the grid ---- */
print('\n6. bingo: Stay -> Next number, Undo last, Not a win -> the grid');
var W6 = world(BIDS, BQ.concat(BF)), LOG6 = [];
var S6 = { status: 'running', drawId: 'd1', idx: 4, claims: [], lastWins: [], callerWin: null, won: false };
var g6 = VPTapGuard.install(W6.doc, BIDS, { now: clock, moment: bstep(S6), quiet: BQ, follow: BF });
var nb = W6.els.nextBtn; nb.textContent = 'Next number'; nb.addEventListener('click', function () { LOG6.push('ball'); nb.textContent = 'Next number in 5s'; });
var askBox = W6.els.vpAsk, stay = btn('Stay', 'vpAskCancel', function () { LOG6.push('stay'); askBox.clear(); });
askBox.appendChild(stay); g6.relook();
NOW += 5000; W6.click(stay); NOW += 90; var e6 = W6.click(nb);
show('Stay in the "Leave the game?" prompt, then 90 ms later the same finger on Next number underneath: swallowed, no ball', LOG6.join() === 'stay' && e6.stopped, LOG6.join());
NOW += 700; W6.click(nb); show('...a deliberate Next number after it works', LOG6.join() === 'stay,ball', LOG6.join());
NOW += 1000; nb.textContent = 'Next number in 4s'; NOW += 1000; nb.textContent = 'Next number in 3s'; NOW += 100; var en = W6.click(nb);
show('the countdown on Next number never makes it inert (its words are not looked at): a tap 100 ms after a tick goes through to the page', !en.stopped);
/* Undo's own bounce is the page's callerUndoTap (lifted), with a fake clock */
var UG = { _undoTapAt: 0 }, undos = 0;
var undoTap = (new Function('G', 'Date', 'UNDO_BOUNCE_MS', 'callerUndo', liftFrom(BINGO, 'callerUndoTap', 'index.html') + 'return callerUndoTap;'))(UG, { now: clock }, 600, function () { undos++; return true; });
show('bingo: Undo last is wired to callerUndoTap (its own 600 ms bounce)', BINGO.indexOf('    if(ub) ub.addEventListener("click", callerUndoTap);') >= 0 && /var UNDO_BOUNCE_MS=600;/.test(BINGO));
var ub = W6.els.callerUndoBtn; ub.textContent = 'Undo 23'; ub.addEventListener('click', function (e) { if (undoTap(e)) ub.textContent = 'Undo 17'; });
NOW += 2000; W6.click(ub); NOW += 90; W6.click(ub);
show('Undo last double tap (90 ms): ONE number taken back', undos === 1, undos);
NOW += 700; W6.click(ub); show('...a later tap takes back the next', undos === 2, undos);
NOW += 2000; W6.click(ub, 0); NOW += 90; W6.click(ub, 0); show('...two keyboard / script Undos (detail 0) are never held back', undos === 4, undos);
var grid = W6.els.callerGrid, calls = []; function cell(n) { var b = btn(String(n), '', function () { calls.push(n); }); grid.appendChild(b); return b; }
var c23 = cell(23), c24 = cell(24), c56 = cell(56);
NOW += 2000; W6.click(c23); NOW += 250; W6.click(c24); NOW += 90; W6.click(c56);
show('the grid: numbers tapped 250 ms and then 90 ms apart are ALL called (a grid tap never starts a window)', calls.join() === '23,24,56', calls.join());
var notw = btn('Not a win, keep playing', 'callerNotWinBtn', function () { S6.callerWin = null; LOG6.push('notwin'); g6.relook(); });
W6.els.callerWinBar.appendChild(notw); S6.callerWin = { step: 'check' }; g6.relook();
NOW += 2000; W6.click(notw); NOW += 90; var eg = W6.click(c56);
show('Not a win, then 90 ms later the finger on a number (the grid slid up under it): swallowed, no stray number', calls.join() === '23,24,56' && eg.stopped && LOG6[LOG6.length - 1] === 'notwin', calls.join());
NOW += 700; W6.click(c56); show('...a number tapped once the 600 ms are over is called', calls.join() === '23,24,56,56', calls.join());

/* THE TAKEOVER QUESTION (audit 28 Dec 2026, B10; 29 Dec). "Open the lobby here" sits over Close lobby on an iPad, and over
   Download draw record on a phone: the second tap of a double tap closed the lobby the first had just opened, and with it the
   night. The page's OWN lists are used here (read off its install line). */
var PQ0 = bi ? bi.slice(bi.indexOf('|quiet') + 1, bi.indexOf('|follow')) : [], PF0 = bi ? bi.slice(bi.indexOf('|follow') + 1) : [];
print('\n6a. bingo: "Open the lobby here", then the finger on what is underneath');
[['cancelLobbyBtn', 'Close lobby'], ['downloadRecordBtn', 'Download draw record']].forEach(function (u) {
  var W = world(BIDS, PQ0.concat(PF0, ['vpTakeover', u[0]]).filter(function (x, i, a) { return a.indexOf(x) === i; })), L = [], S = { status: 'setup', claims: [], lastWins: [], callerWin: null, won: false };
  var g = VPTapGuard.install(W.doc, BIDS, { now: clock, moment: bstep(S), quiet: PQ0, follow: PF0, every: function () {} });
  var under = W.els[u[0]]; under.textContent = u[1]; under.addEventListener('click', function () { L.push(u[1]); });
  var box = W.els.vpTakeover, yes = btn('Open the lobby here', 'vpTakeoverGo', function () { L.push('open'); box.clear(); S.status = 'lobby'; });
  box.appendChild(yes); g.relook();
  NOW += 3000; W.click(yes); NOW += 90; var e2 = W.click(under);
  show('a double tap (90 ms) opens the lobby and never presses ' + u[1], L.join() === 'open' && e2.stopped, L.join());
  NOW += 700; W.click(under); show('...a deliberate ' + u[1] + ' after 600 ms works', L.join() === 'open,' + u[1], L.join());
});
show('the question the page asks is the box the guard knows (id vpTakeover, vp-session.js askOnPage)', /id: "vpTakeover"/.test(readFile('venueplay/app/vp-session.js')) && PQ0.indexOf('vpTakeover') >= 0, PQ0.join());

print('\n6c. musical: "Open the lobby here", then the finger on Close lobby (the same fault as bingo B10)');
var MQ1 = mi ? mi.slice(mi.indexOf('|quiet') + 1, mi.indexOf('|follow')) : [], MF1 = mi ? mi.slice(mi.indexOf('|follow') + 1) : [];
(function () {
  var W = world(MIDS, MQ1.concat(MF1, ['vpTakeover', 'cancelLobbyBtn']).filter(function (x, i, a) { return a.indexOf(x) === i; })), L = [];
  var S = { status: 'setup', claims: [], pattern: 'one' };
  var g = VPTapGuard.install(W.doc, MIDS, { now: clock, moment: mstep(S), quiet: MQ1, follow: MF1, every: function () {} });
  var under = W.els.cancelLobbyBtn; under.textContent = 'Close lobby'; under.addEventListener('click', function () { L.push('closed'); });
  var box = W.els.vpTakeover, yes = btn('Open the lobby here', 'vpTakeoverGo', function () { L.push('open'); box.clear(); S.status = 'lobby'; });
  box.appendChild(yes); g.relook();
  NOW += 3000; W.click(yes); NOW += 90; var e2 = W.click(under);
  show('a double tap (90 ms) opens the lobby and never presses Close lobby', L.join() === 'open' && e2.stopped, L.join());
  NOW += 700; W.click(under); show('...a deliberate Close lobby after 600 ms works', L.join() === 'open,closed', L.join());
})();
show('musical: the takeover question is the box the guard knows (id vpTakeover)', MQ1.indexOf('vpTakeover') >= 0, MQ1.join());

print('\n6b. musical: Play song follows');
var W6m = world(MIDS, MQ0.concat(MF)), plays = 0;
var S6m = { status: 'running', gameId: 'g1', claims: [], _nextPat: 'two', pattern: 'one' };
var g6m = VPTapGuard.install(W6m.doc, MIDS, { now: clock, moment: mstep(S6m), quiet: MQ0, follow: MF });
var pnb = W6m.els.playNextBtn; pnb.textContent = 'Play song'; pnb.addEventListener('click', function () { plays++; pnb.textContent = 'Next song ready in 19s'; });
var cpat = btn('Two lines across', '', function () { S6m._nextPat = ''; g6m.relook(); }); W6m.els.carryPats.appendChild(cpat); g6m.relook();
NOW += 3000; W6m.click(cpat); NOW += 120; W6m.click(pnb);
show('musical: a carry-on pattern, then 120 ms later the finger on Play song under the closing box: swallowed', plays === 0, plays);
NOW += 700; W6m.click(pnb); NOW += 90; W6m.click(pnb);
show('musical: Play song taps themselves never hold each other back (its own 20 s hold decides; the guard lets both through)', plays === 2, plays);

/* ---- 7. End game disarms on any other tap ---- */
print('\n7. End game: any other tap disarms it');
function endWorld(src, names, where, G) {
  var lab = { textContent: '' }, cleared = [];
  var f = new Function('G', '$', 'clearTimeout', 'END_LABEL', names.map(function (n) { return liftFrom(src, n, where); }).join('') + 'return { other: endArmOther, lab: lab };'.replace('lab: lab', 'x: 0'));
  return { run: f(G, function (id) { return id === 'endGameBtn' ? lab : null; }, function (t) { cleared.push(t); }, 'End game'), lab: lab };
}
function tgt(inEnd) { return { target: { closest: function (sel) { return (inEnd && sel === '#endGameBtn') ? {} : null; } } }; }
var GB = { _endArmed: 0, _endAsked: Date.now(), _endBtnT: 7 };
var eb = endWorld(BINGO, ['endArmReset', 'endArmOther'], 'index.html', GB); eb.lab.textContent = 'Tap again to end without checking';
eb.run.other(tgt(true));
show('bingo: a tap on End game itself keeps the claim-waiting arming', GB._endAsked > 0 && eb.lab.textContent === 'Tap again to end without checking');
eb.run.other(tgt(false));
show('bingo: armed with a claim waiting, then Play on (another tap): disarmed and the label is back', GB._endAsked === 0 && eb.lab.textContent === 'End game' && !GB._endBtnT, [GB._endAsked, eb.lab.textContent]);
GB._endArmed = Date.now(); eb.lab.textContent = 'Tap again to end game'; eb.run.other(tgt(false));
show('bingo: the plain arming still disarms on another tap', GB._endArmed === 0 && eb.lab.textContent === 'End game');
var GM = { _endAsked: Date.now(), _endBtnT: 9 };
var em = endWorld(MUSIC, ['endBtnReset', 'endArmOther'], 'musical/host.html', GM); em.lab.textContent = 'Tap again to end the game';
em.run.other(tgt(true));
show('musical: a tap on End game itself keeps it armed', GM._endAsked > 0 && em.lab.textContent === 'Tap again to end the game');
em.run.other(tgt(false));
show('musical: armed, then Settings or Play song (another tap): disarmed, the label back to End game', GM._endAsked === 0 && em.lab.textContent === 'End game' && !GM._endBtnT, [GM._endAsked, em.lab.textContent]);
show('musical: the disarm listens to every click on the page (capture)', MUSIC.indexOf('  document.addEventListener("click", endArmOther, true);') >= 0);

/* ---- 8. MUST 1: a step change with NO repaint (the jsc fakes below never call relook in a handler) ---- */
print('\n8. a step that changes with no repaint never eats a later tap (the 150 ms tick)');
function ticker() { var fns = []; return { every: function (f, ms) { fns.push({ f: f, ms: ms }); }, tick: function () { fns.forEach(function (x) { x.f(); }); }, fns: fns }; }
var W8 = world(['area8'], ['q8', 'f8']), T8 = ticker(), step8 = 'a';
var g8 = VPTapGuard.install(W8.doc, ['area8'], { now: clock, moment: function () { return step8; }, quiet: ['q8'], follow: ['f8'], every: T8.every });
show('install starts a tick of 150 ms or less', T8.fns.length === 1 && T8.fns[0].ms > 0 && T8.fns[0].ms <= 150, JSON.stringify(T8.fns.map(function (x) { return x.ms; })));
var fb8 = btn('7', ''), fh8 = 0; fb8.addEventListener('click', function () { fh8++; }); W8.els.f8.appendChild(fb8);
var qb8 = W8.els.q8, qh8 = 0; qb8.textContent = 'Next number'; qb8.addEventListener('click', function () { qh8++; });
NOW += 3000; step8 = 'b'; NOW += 150; T8.tick(); NOW += 2000;
var e8f = W8.click(fb8); NOW += 700; var e8q = W8.click(qb8);
show('the step changed with no repaint, 2 s later a FOLLOW tap goes through', fh8 === 1 && !e8f.stopped, fh8);
show('...and a QUIET tap 700 ms after it goes through', qh8 === 1 && !e8q.stopped, qh8);
NOW += 3000; step8 = 'c'; NOW += 150; T8.tick(); NOW += 100; var e8s = W8.click(fb8);
show('CONTROL: a tap 250 ms after such a change is still swallowed (the tick dated it, the rule still holds)', e8s.stopped && fh8 === 1, fh8);
var T8x = ticker(); VPTapGuard.install(W8.doc, ['area8'], { now: clock, moment: function () { throw new Error('x'); }, every: T8x.every });
show('a tick over a step that throws does not throw', (function () { try { T8x.tick(); return true; } catch (e) { return false; } })());
show('the real guard uses setInterval when no stand-in is given', /typeof setInterval === "function" \? setInterval/.test(GUARD) && /every\(function \(\) \{ try \{ look\(\); \} catch \(e\) \{\} \}, TICK_MS\)/.test(GUARD));

print('\n8b. bingo, real balls: the first number of the game (the draw id lands after the start tap, nothing repaints)');
var W8b = world(BIDS, BQ.concat(BF)), T8b = ticker(), C8 = [];
var S8 = { status: 'lobby', startedAt: 'night-0', gen: 3, drawId: null, idx: -1, claims: [], lastWins: [], callerWin: null, won: false };
var g8b = VPTapGuard.install(W8b.doc, BIDS, { now: clock, moment: bstep(S8), quiet: BQ, follow: BF, every: T8b.every });
var st8 = btn('Start calling numbers', 'startBtn', function () { S8.status = 'running'; S8.startedAt = 'game-1'; S8.gen++; S8.drawId = null; });   // startGame: openServerDraw inside the tap
W8b.els.startBar.appendChild(st8);
var cells8 = {}; [5, 17, 42].forEach(function (n) { var b = btn(String(n), '', function () { C8.push(n); }); W8b.els.callerGrid.appendChild(b); cells8[n] = b; });
var wb8 = W8b.els.callerWinBtn, wins8 = 0; wb8.textContent = 'Winner!'; wb8.addEventListener('click', function () { wins8++; });
NOW += 5000; W8b.click(st8); NOW += 150; T8b.tick(); NOW += 150; T8b.tick();
NOW += 250; S8.drawId = 'draw-abc';   // the /host/bingo/draw reply: saveGame, showRoundPin; nothing in the four areas
NOW += 150; T8b.tick(); NOW += 5000; var e8n = W8b.click(cells8[5]);
show('real balls: the FIRST number, tapped 5 s after Start, is called (review 28 Dec MUST 1)', C8.join() === '5' && !e8n.stopped, C8.join());
NOW += 1500; W8b.click(cells8[17]); show('...and the second', C8.join() === '5,17', C8.join());
S8.drawId = null; NOW += 2000; S8.drawId = 'draw-again'; NOW += 8000; var e8w = W8b.click(wb8);   // ensureDraw / callerDrawAgain mid-game
show('a draw reopened mid-game (wifi): Winner! 8 s later goes through', wins8 === 1 && !e8w.stopped, wins8);
show('bingo\'s step holds the game as G.startedAt, never the draw id or G.gen', /return G\.status\+":"\+\(G\.startedAt\|\|""\)\+":"/.test(liftFrom(BINGO, 'tapStep', 'index.html')) && !/drawId|G\.gen/.test(liftFrom(BINGO, 'tapStep', 'index.html')));
var k8 = bstep(S8)(); S8.drawId = 'other'; S8.gen++;
show('the draw id and G.gen are not in the step (they land or move with no repaint)', bstep(S8)() === k8);
S8.startedAt = 'game-2'; show('a new game (G.startedAt) is a new step', bstep(S8)() !== k8);

print('\n8c. bingo, real balls: New game, then the first two numbers 250 ms apart (G.gen moves at the first number)');
var C8c = [];
var ng8 = btn('New game', '', function () { S8.startedAt = 'game-3'; S8.undo = { at: 1 }; });
var cA = btn('8', '', function () { C8c.push(8); if (S8.undo) { S8.undo = null; S8.gen++; S8.drawId = null; } });   // commitNewGame: openServerDraw at the first number
var cB = btn('9', '', function () { C8c.push(9); });
W8b.els.startBar.appendChild(ng8); W8b.els.callerGrid.appendChild(cA); W8b.els.callerGrid.appendChild(cB);
NOW += 150; T8b.tick(); NOW += 5000;   // 8b left a step change (game-2) that nothing has looked at: the tick dates it first, so the New game tap is not its victim
var eng8 = W8b.click(ng8); show('the New game tap itself goes through (not swallowed by the step change 8b left)', !eng8.stopped && !!S8.undo, [eng8.stopped, !!S8.undo]);
NOW += 150; T8b.tick(); NOW += 3000; W8b.click(cA); NOW += 150; T8b.tick(); NOW += 100; W8b.click(cB);
show('New game, then numbers 8 and 9 tapped 250 ms apart: BOTH called', C8c.join() === '8,9', C8c.join());

print('\n8c2. the tick is stopped when the page goes (pagehide)');
(function () {
  var listeners = {}, cleared = [], win = { addEventListener: function (t, f) { (listeners[t] = listeners[t] || []).push(f); } };
  var Wp = world(['areaP']);
  VPTapGuard.install(Wp.doc, ['areaP'], { now: clock, every: function () { return 77; }, clear: function (id) { cleared.push(id); }, win: win });
  show('install listens for pagehide', !!listeners.pagehide && listeners.pagehide.length === 1);
  show('nothing is cleared before the page goes', cleared.length === 0);
  listeners.pagehide.forEach(function (f) { f(); });
  show('pagehide clears the timer the tick returned', cleared.join() === '77', cleared.join());
  var Wq = world(['areaQ']), l2 = 0;
  VPTapGuard.install(Wq.doc, ['areaQ'], { now: clock, every: function () { return null; }, clear: function () { throw new Error('x'); }, win: { addEventListener: function () { l2++; } } });
  show('no timer id (the stand-in returns nothing): no pagehide listener, nothing to clear', l2 === 0, l2);
  var Wr = world(['areaR']);
  var okThrow = (function () { try { VPTapGuard.install(Wr.doc, ['areaR'], { now: clock, every: function () { return 5; }, clear: function () { throw new Error('x'); }, win: { addEventListener: function (t, f) { f(); } } }); return true; } catch (e) { return false; } })();
  show('a clear that throws, or a window that throws, never breaks install', okThrow);
  var okWin = (function () { try { VPTapGuard.install(world(['areaS']).doc, ['areaS'], { now: clock, every: function () { return 5; }, clear: function () {}, win: { addEventListener: function () { throw new Error('y'); } } }); return true; } catch (e) { return false; } })();
  show('...nor a window whose addEventListener throws', okWin);
  show('the page code has the pagehide stop in ES5 (no arrow, no let)', /addEventListener\("pagehide"/.test(GUARD) && !/=>|\blet\b|\bconst\b/.test(GUARD.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')));
})();

print('\n8c3. TRIVIA (shipped 27 Dec) with the 150 ms tick on: the tick only dates a change EARLIER');
(function () {
  var TIDS = ['runBody', 'startBar'];
  function tmoment(T) { return function () { return T.status + ':' + (T.gameId || '') + ':' + ((T.current && T.current.qseq) || 0); }; }   // trivia/host.html:2604
  function mk(withTick) {
    var W = world(TIDS), T = { status: 'running', gameId: 'g1', current: { qseq: 1 } }, tk = ticker(), log = [];
    var g = VPTapGuard.install(W.doc, TIDS, withTick ? { now: clock, moment: tmoment(T), every: tk.every } : { now: clock, moment: tmoment(T), every: function () {} });
    return { W: W, T: T, tk: tk, log: log, g: g };
  }
  /* the shipped trivia behaviours, replayed with the tick on (the 59 in test-host-double-tap.js run with no tick: jsc has no setInterval) */
  var X = mk(true), body = X.W.els.runBody;
  function paintQ() { body.clear(); var b = btn('Reveal answer', 'revealBtn', function () { X.log.push('reveal'); paintR(); }); body.appendChild(b); X.g.relook(); return b; }
  function paintR() { body.clear(); var b = btn('Next question', '', function () { X.log.push('next'); paintQ(); }); body.appendChild(b); X.g.relook(); return b; }
  var rv = paintQ(); NOW += 5000; X.tk.tick(); X.W.click(rv); var nx = body.children[0]; NOW += 90; X.tk.tick(); var e2 = X.W.click(nx);
  show('tick on: Reveal answer double tap (90 ms): the second tap on Next question is swallowed', X.log.join() === 'reveal' && e2.stopped, X.log.join());
  NOW += 130; X.tk.tick(); X.W.click(nx); show('tick on: a 220 ms tap is swallowed too', X.log.join() === 'reveal', X.log.join());
  NOW += 700; X.tk.tick(); X.W.click(nx); show('tick on: a deliberate tap after 600 ms goes through', X.log.join() === 'reveal,next', X.log.join());
  var hold = btn('End round', '', function () { X.log.push('end'); }); hold.classList.add('vp-press'); body.appendChild(hold);
  NOW += 5; X.tk.tick(); X.W.click(hold); show('tick on: the hold to end (.vp-press) is left alone', X.log[X.log.length - 1] === 'end');
  var kb = body.children[0]; NOW += 10; X.tk.tick(); var ek = X.W.click(kb, 0); show('tick on: a keyboard / script click (detail 0) is never held back', !ek.stopped);
  /* paper round: same words, a new step (review 28 Dec SHOULD 1) */
  var P = mk(true), pb = P.W.els.runBody, plog = [];
  function paperNext() { pb.clear(); var b = btn('Next question', '', function () { plog.push('q' + P.T.current.qseq); }); pb.appendChild(b); P.g.relook(); return b; }
  var pn = paperNext(); NOW += 5000; P.tk.tick(); P.W.click(pn); NOW += 900; P.tk.tick(); P.T.current = { qseq: 2 }; pn = paperNext(); NOW += 50; P.tk.tick();
  var e950 = P.W.click(pn); show('tick on: paper round, reply at 900 ms, tap at 950 ms on the same words is swallowed', plog.length === 1 && e950.stopped, plog.join());
  NOW += 700; P.tk.tick(); P.W.click(pn); show('tick on: ...and a tap after its 600 ms goes through', plog.join() === 'q1,q2', plog.join());
  /* the property */
  var A = mk(true), Ab = btn('Next question', '', function () { A.log.push('n'); }); A.W.els.runBody.appendChild(Ab); A.g.relook();
  NOW += 5000; A.tk.tick(); A.T.current = { qseq: 2 };   // a step change with NO repaint (a moment id moves; nothing in the area repaints)
  NOW += 50; A.tk.tick(); NOW += 50; var eA = A.W.click(Ab);
  show('PROPERTY: a change with no repaint, tick 50 ms later, tap 100 ms after the change on a guarded trivia button: swallowed', eA.stopped && A.log.length === 0, A.log.join());
  var B = mk(false), Bb = btn('Next question', '', function () { B.log.push('n'); }); B.W.els.runBody.appendChild(Bb); B.g.relook();
  NOW += 5000; B.T.current = { qseq: 2 }; NOW += 100; var eB = B.W.click(Bb);
  show('PROPERTY: the same with NO tick (the shipped guard): swallowed too (dated at the tap), so the tick gives the same answer', eB.stopped && B.log.length === 0, B.log.join());
  var C = mk(true), Cb = btn('Next question', '', function () { C.log.push('n'); }); C.W.els.runBody.appendChild(Cb); C.g.relook();
  NOW += 5000; C.T.current = { qseq: 2 }; NOW += 100; C.tk.tick(); NOW += 650; C.tk.tick(); var eC = C.W.click(Cb);
  show('PROPERTY: the tick dated the change 100 ms in, so a tap 750 ms after the change goes through (the no-tick guard would have swallowed it: dated at the tap)', !eC.stopped && C.log.length === 1, C.log.join());
  var D = mk(false), Db = btn('Next question', '', function () { D.log.push('n'); }); D.W.els.runBody.appendChild(Db); D.g.relook();
  NOW += 5000; D.T.current = { qseq: 2 }; NOW += 750; var eD = D.W.click(Db);
  show('...and with no tick that same tap is swallowed (the change is only seen at the tap): the tick only ever shortens a window', eD.stopped, D.log.join());
})();

print('\n8d. bingo, a drawn night: the first Next number after the draw opened');
var W8d = world(BIDS, BQ.concat(BF)), T8d = ticker(), balls8 = 0;
var S8d = { status: 'lobby', startedAt: 'n0', drawId: null, claims: [], lastWins: [], callerWin: null, won: false };
VPTapGuard.install(W8d.doc, BIDS, { now: clock, moment: bstep(S8d), quiet: BQ, follow: BF, every: T8d.every });
var sd8 = btn('Start calling numbers', 'startBtn', function () { S8d.status = 'running'; S8d.startedAt = 'g1'; }); W8d.els.startBar.appendChild(sd8);
var nb8 = W8d.els.nextBtn; nb8.textContent = 'Start calling'; nb8.addEventListener('click', function () { balls8++; });
NOW += 4000; W8d.click(sd8); NOW += 150; T8d.tick(); NOW += 300; S8d.drawId = 'd-9'; NOW += 150; T8d.tick(); NOW += 6000;
var e8d = W8d.click(nb8); show('drawn: the first Next number 6 s after the draw opened calls a ball', balls8 === 1 && !e8d.stopped, balls8);

print('\n8e. musical: a saved pattern applied at load (applyMusicalPrefs, no repaint), then Open lobby');
var W8e = world(MIDS, MQ0.concat(MF)), T8e = ticker(), lob8 = 0;
var S8e = { status: 'setup', gameId: '', claims: [], _nextPat: '', pattern: 'one' };
VPTapGuard.install(W8e.doc, MIDS, { now: clock, moment: mstep(S8e), quiet: MQ0, follow: MF, every: T8e.every });
var ol8 = btn('Open lobby', 'startBtn', function () { lob8++; }); W8e.els.startBar.appendChild(ol8);
NOW += 1000; S8e.pattern = 'full'; NOW += 150; T8e.tick(); NOW += 2000;
var e8e = W8e.click(ol8); show('musical: Open lobby 2 s after the saved pattern was applied goes through', lob8 === 1 && !e8e.stopped, lob8);
show('musical: applyMusicalPrefs sets G.pattern (the tick is what dates it)', /G\.pattern=p\.pattern; used=true;/.test(liftFrom(MUSIC, 'applyMusicalPrefs', 'musical/host.html')));
NOW += 3000; S8e.gameId = 'g-77'; S8e.status = 'running'; NOW += 150; T8e.tick(); NOW += 3000; var pl8 = 0; W8e.els.playNextBtn.addEventListener('click', function () { pl8++; });
var e8p = W8e.click(W8e.els.playNextBtn); show('musical: the game id landing with no repaint, then Play song 3 s later goes through', pl8 === 1 && !e8p.stopped, pl8);

/* ---- 9. SHOULD 1: bingo End game with a claim waiting ---- */
print('\n9. bingo: End game with a claim waiting, double tap');
var EG_SRC = (function () { var a = BINGO.indexOf('    if(G.claims.length && !G.won){\n      var _now=Date.now();'); if (a < 0) throw new Error('cannot find the claim-waiting block of endGame');
  var d = 0, k = BINGO.indexOf('{', a); do { if (BINGO[k] === '{') d++; else if (BINGO[k] === '}') d--; k++; } while (d > 0); return BINGO.slice(a, k); })();
var DROPS = [];
function endRun(G) { return new Function('G', 'Date', '$', 'showToast', 'renderClaimQueue', 'setTimeout', 'clearTimeout', 'send', 'recordDecision', 'END_BOUNCE_MS',
  EG_SRC + ' return "ended";')(G, { now: clock }, function () { return { textContent: '' }; }, function () {}, function () {}, function () { return 1; }, function () {}, function (m) { if (m && m.t === 'claim_dropped') DROPS.push(m.pid); }, function () {}, 600); }
var G9 = { claims: [{ pid: 'p-ann', name: 'Ann' }], won: false, _endAsked: 0 };
NOW += 5000; var r1 = endRun(G9); NOW += 90; var r2 = endRun(G9);
show('tap 1 arms ("Tap again to end without checking"); tap 2, 90 ms later, does NOT end the night or drop Ann\'s claim', r1 !== 'ended' && r2 !== 'ended' && DROPS.length === 0, [r1, r2, DROPS]);
NOW += 600; var r3 = endRun(G9);
show('...a deliberate second tap 0.69 s after the first ends it, and Ann\'s phone is told', r3 === 'ended' && DROPS.join() === 'p-ann', [r3, DROPS]);
DROPS = []; var G9b = { claims: [{ pid: 'p-ben', name: 'Ben' }], won: false, _endAsked: 0 };
NOW += 5000; endRun(G9b); NOW += 16000; var r4 = endRun(G9b);
show('CONTROL: a tap after the 15 s run out arms again (does not end)', r4 !== 'ended' && DROPS.length === 0, [r4, DROPS]);

/* ---- 10. SHOULD 2: Undo, then the right number ---- */
print('\n10. bingo real balls: Undo, then the right number straight away');
var W10 = world(BIDS, BQ.concat(BF)), T10 = ticker(), C10 = [], U10 = { _undoTapAt: 0 }, und10 = 0;
var S10 = { status: 'running', startedAt: 'g1', claims: [], lastWins: [], callerWin: null, won: false };
/* the page's OWN quiet and follow lists (read off its install line), so this follows the page, not this file's copy */
var PQ = bi ? bi.slice(bi.indexOf('|quiet') + 1, bi.indexOf('|follow')) : [], PF = bi ? bi.slice(bi.indexOf('|follow') + 1) : [];
VPTapGuard.install(W10.doc, BIDS, { now: clock, moment: bstep(S10), quiet: PQ, follow: PF, every: T10.every });
var ut10 = (new Function('G', 'Date', 'UNDO_BOUNCE_MS', 'callerUndo', liftFrom(BINGO, 'callerUndoTap', 'index.html') + 'return callerUndoTap;'))(U10, { now: clock }, 600, function () { und10++; return true; });
var ub10 = W10.els.callerUndoBtn; ub10.textContent = 'Undo 23'; ub10.addEventListener('click', function (e) { ut10(e); });
var c32 = btn('32', '', function () { C10.push(32); }); W10.els.callerGrid.appendChild(c32);
[300, 400, 550].forEach(function (gap) { NOW += 3000; W10.click(ub10); NOW += gap; W10.click(c32); });
show('Undo 23, then 32 tapped 300, 400 and 550 ms later: each time Undo works AND 32 is called', und10 === 3 && C10.join() === '32,32,32', [und10, C10.join()]);
var nw10 = btn('Not a win, keep playing', 'callerNotWinBtn', function () { S10.callerWin = null; }); W10.els.callerWinBar.appendChild(nw10);
S10.callerWin = { step: 'check' }; NOW += 150; T10.tick(); NOW += 3000; W10.click(nw10); NOW += 90; var e10 = W10.click(ub10);
show('CONTROL: Not a win, then the finger on Undo 90 ms later: swallowed (Undo still follows the guard)', e10.stopped && und10 === 3, und10);
var k10a = W10.key(ub10, false), k10b = W10.key(ub10, true), k10c = W10.key(c32, true);
show('Enter HELD on Undo (a key repeat) is swallowed, so a held key never takes back one number per repeat; one press is not', !k10a.stopped && k10b.stopped && k10c.stopped, [k10a.stopped, k10b.stopped, k10c.stopped]);

/* ---- 11. SHOULD 4: the tie's held buttons carry their final words ---- */
print('\n11. bingo tie: no label swap when the 700 ms hold ends');
var RCQ = liftFrom(BINGO, 'renderClaimQueue', 'index.html');
function claimLabels(hold) {
  var q = { innerHTML: '' };
  var G11 = { _resolveAt: hold ? Date.now() : 0, lastWins: [], won: false, claimIdx: 0, idx: 0, draw: [12], pattern: 'one', players: {},
    claims: [{ pid: 'a', name: 'Ann', valid: true, by: 'server', cardNo: 1, balls: 1 }, { pid: 'b', name: 'Ben', valid: false, by: 'server', cardNo: 2, balls: 1 }] };
  var f = new Function('G', '$', 'esc', 'patName', 'handProgress', 'renderClaimCard', 'syncNextBtn', 'winnerNames', 'setTimeout', 'clearTimeout', RCQ + 'return renderClaimQueue;');
  f(G11, function (id) { return id === 'claimQueue' ? q : null; }, String, function (p) { return p; }, function () { return ''; }, function () {}, function () {}, function () { return ''; }, function () { return 0; }, function () {})();
  var out = [], re = /<button[^>]*>([^<]*)<\/button>/g, m; while ((m = re.exec(q.innerHTML))) out.push(m[1]); return { labels: out.join('|'), disabled: (q.innerHTML.match(/ disabled/g) || []).length };
}
var h11 = claimLabels(true), l11 = claimLabels(false);
show('during the hold the buttons already read what they will read live (Ben\'s "Not a win yet"), only disabled differs', h11.labels === l11.labels && h11.labels.indexOf('Not a win yet') >= 0 && h11.disabled > l11.disabled, [h11, l11]);

/* ---- 12. row 892: the claim goes away with no tap on the console ---- */
print('\n12. bingo: armed with a claim waiting, then the claim leaves by itself (the player taps Leave)');
/* The page's REAL renderClaimQueue and endArmReset: every road that takes a claim off the queue redraws it. */
function leftWorld(G) {
  var q = { innerHTML: '' }, lab = { textContent: 'Tap again to end without checking' };
  var f = new Function('G', '$', 'esc', 'patName', 'handProgress', 'renderClaimCard', 'syncNextBtn', 'winnerNames', 'setTimeout', 'clearTimeout', 'END_LABEL',
    liftFrom(BINGO, 'endArmReset', 'index.html') + RCQ + 'return renderClaimQueue;');
  var draw = f(G, function (id) { return id === 'claimQueue' ? q : id === 'endGameBtn' ? lab : null; }, String, function (p) { return p; }, function () { return ''; }, function () {}, function () {}, function () { return ''; }, function () { return 0; }, function () {}, 'End game');
  return { draw: draw, lab: lab };
}
function G12(claims, wait) { return { claims: claims, lastWins: [], won: false, claimIdx: 0, idx: 0, draw: [12], pattern: 'one', players: {}, _endAsked: NOW, _endArmed: 0, _endBtnT: 7, _endWait: wait || 0 }; }
var cl12 = { pid: 'a', name: 'Ann', valid: false, by: 'server', cardNo: 1, balls: 1 };
var A12 = G12([cl12]), w12 = leftWorld(A12); w12.draw();
show('CONTROL: a redraw with the claim still there keeps the arming and its label', A12._endAsked > 0 && w12.lab.textContent === 'Tap again to end without checking', [A12._endAsked, w12.lab.textContent]);
A12.claims = []; w12.draw();
show('the last claim leaves: the label goes back at once, not after 15 s', w12.lab.textContent === 'End game' && !A12._endBtnT, [w12.lab.textContent, A12._endBtnT]);
show('...and the arming is gone, so a claim that arrives next is not dropped by one tap', A12._endAsked === 0, A12._endAsked);
DROPS = []; NOW += 5000; A12.claims = [{ pid: 'p-cat', name: 'Cat' }]; var r12 = endRun(A12);
show('......the first End game tap with Cat waiting only warns (Cat is not dropped)', r12 !== 'ended' && DROPS.length === 0, [r12, DROPS]);
var B12 = G12([], NOW), x12 = leftWorld(B12); x12.lab.textContent = 'Ending...'; x12.draw();
show('CONTROL: a second tap already waiting for the server is left alone', x12.lab.textContent === 'Ending...' && B12._endAsked > 0, [x12.lab.textContent, B12._endAsked]);

print('\n' + (bad ? bad + ' FAILED, ' + ran + ' run' : 'ALL ' + ran + ' CHECKS PASSED'));
