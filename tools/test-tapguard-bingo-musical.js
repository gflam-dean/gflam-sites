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
var BQ = ['nextBtn', 'callerUndoBtn', 'vpAsk'], BF = ['callerGrid'], MQ0 = ['vpAsk'], MF = ['playNextBtn'];
var bi = installIds(BINGO), mi = installIds(MUSIC);
show('bingo installs it on the start bar, the claim queue and the real-balls winner bar and Winner! button, with its step', JSON.stringify(bi) === JSON.stringify(BIDS.concat(['|quiet'], BQ, ['|follow'], BF)), JSON.stringify(bi));
show('musical installs it on the start bar, the claim queue and the carry-on box\'s patterns and End game, with its step', JSON.stringify(mi) === JSON.stringify(MIDS.concat(['|quiet'], MQ0, ['|follow'], MF)), JSON.stringify(mi));
show('bingo: Next number, Undo and the vp-ask prompt are guarded QUIET (both rules, their words never looked at: the countdown, "Undo 23"); the 1 to 90 grid FOLLOWS (a tap there never starts a window)', !!bi);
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
  var els = {}, cap = []; ids.concat(extra || []).forEach(function (id) { els[id] = new El(['callerWinBtn', 'carryEnd', 'nextBtn', 'callerUndoBtn', 'playNextBtn'].indexOf(id) >= 0 ? 'button' : 'div', id); });
  var doc = { getElementById: function (id) { return els[id] || null; }, addEventListener: function (t, f, c) { if (t === 'click' && c === true) cap.push(f); } };
  return { els: els, doc: doc, click: function (b, detail) { var ev = { target: b, detail: detail === undefined ? 1 : detail, stopped: false };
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
var ub = W6.els.callerUndoBtn, undos = 0; ub.textContent = 'Undo 23'; ub.addEventListener('click', function () { undos++; ub.textContent = 'Undo 17'; });
NOW += 2000; W6.click(ub); NOW += 90; W6.click(ub);
show('Undo last double tap (90 ms): ONE number taken back', undos === 1, undos);
NOW += 700; W6.click(ub); show('...a later tap takes back the next', undos === 2, undos);
var grid = W6.els.callerGrid, calls = []; function cell(n) { var b = btn(String(n), '', function () { calls.push(n); }); grid.appendChild(b); return b; }
var c23 = cell(23), c24 = cell(24), c56 = cell(56);
NOW += 2000; W6.click(c23); NOW += 250; W6.click(c24); NOW += 90; W6.click(c56);
show('the grid: numbers tapped 250 ms and then 90 ms apart are ALL called (a grid tap never starts a window)', calls.join() === '23,24,56', calls.join());
var notw = btn('Not a win, keep playing', 'callerNotWinBtn', function () { S6.callerWin = null; LOG6.push('notwin'); g6.relook(); });
W6.els.callerWinBar.appendChild(notw); S6.callerWin = { step: 'check' }; g6.relook();
NOW += 2000; W6.click(notw); NOW += 90; var eg = W6.click(c56);
show('Not a win, then 90 ms later the finger on a number (the grid slid up under it): swallowed, no stray number', calls.join() === '23,24,56' && eg.stopped && LOG6[LOG6.length - 1] === 'notwin', calls.join());
NOW += 700; W6.click(c56); show('...a number tapped once the 600 ms are over is called', calls.join() === '23,24,56,56', calls.join());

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

print('\n' + (bad ? bad + ' FAILED, ' + ran + ' run' : 'ALL ' + ran + ' CHECKS PASSED'));
