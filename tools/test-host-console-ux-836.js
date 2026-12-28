/* HOST CONSOLES: THE FOUR GAPS FROM THE 26 NOV 2026 USABILITY READ (INBOX 836, reports/host-console-usability-26nov.md).
   Every check RUNS the shipped function, lifted out of the page by name, against a fake page. None
   reads the source for a word, except the few wiring lines marked "wired".

     1. Bingo End game: one tap used to end the night when no claim was waiting. The first tap now only arms
        the button ("Tap again to end game", 15 s), a second tap ends it, and a double tap (under 0.6 s) is not a
        second thought. With a claim waiting the console's own two step (endGame) still runs, unchanged.
     2. Members draw "Not here" rolled the jackpot over on one tap. It is armed for 4 s now, like the raffle's
        "Not here, draw again". The roll over request itself (onRollover) is untouched.
     3. Lost signal: bingo, raffle and members say "Lost the connection to the players' phones. Reconnecting: hold
        off on the next ..." only when a drop lasts 8 s, take it down when the channel is back, and say nothing
        while all is well. Same shape as trivia and musical (LOST_MSG), same 8 s.
     4. Screen wake lock (vp-session.js, loaded by all five host pages): held while a game is live, asked again
        when the tab comes back, let go when the game ends, silent when the phone has no API or refuses.

   Run from the repo root:  jsc tools/test-host-console-ux-836.js */
var PASS = 0, FAIL = 0;
function check(name, cond, saw) {
  if (cond) { PASS++; print('  ok   ' + name); }
  else { FAIL++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + JSON.stringify(saw) : '')); }
}
function section(t) { print(''); print(t); }
function read(p) { var t = readFile(p); if (!t || t.length < 2000) throw new Error('cannot read ' + p); return t; }
var BINGO = read('venueplay/app/index.html');
var MEMBERS = read('venueplay/app/members/host.html');
var RAFFLE = read('venueplay/app/raffle/host.html');
var SESSION = read('venueplay/app/vp-session.js');

/* lift a named function out of a page; a missing one is a FAIL, not a crash, so every check reports */
function lift(text, name, label) {
  var i = text.indexOf('function ' + name + '(');
  if (i < 0) { check(label + ' has ' + name + '()', false); return ''; }
  var d = 0, k = text.indexOf('{', i);
  do { if (text[k] === '{') d++; else if (text[k] === '}') d--; k++; } while (d > 0 && k < text.length);
  return text.slice(i, k) + '\n';
}
function constLine(text, re) { var m = re.exec(text); return m ? m[0] + '\n' : ''; }

/* a tiny fake clock and DOM */
function clock() {
  var C = { now: 1000000, timers: [], nextId: 1 };
  C.setTimeout = function (f, ms) { var id = C.nextId++; C.timers.push({ id: id, at: C.now + ms, f: f }); return id; };
  C.clearTimeout = function (id) { C.timers = C.timers.filter(function (t) { return t.id !== id; }); };
  C.advance = function (ms) {
    var end = C.now + ms;
    var guard = 0;
    for (;;) {
      if (++guard > 5000) throw new Error('runaway timers (a timer that re-arms at zero)');
      var due = C.timers.filter(function (t) { return t.at <= end; }).sort(function (a, b) { return a.at - b.at; })[0];
      if (!due) break;
      C.timers = C.timers.filter(function (t) { return t !== due; }); C.now = due.at; due.f();
    }
    C.now = end;
  };
  return C;
}
function el(id) {
  var cls = {};
  var e = { id: id, textContent: '', disabled: false, children: [],
    classList: { add: function (c) { cls[c] = 1; }, remove: function (c) { delete cls[c]; }, contains: function (c) { return !!cls[c]; }, toggle: function (c, on) { if (on) cls[c] = 1; else delete cls[c]; } },
    setAttribute: function () {}, style: {} };
  return e;
}

/* ============================================================ 1. bingo End game */
section('1. bingo console: End game asks first');
(function () {
  var src = lift(BINGO, 'tapEndGame', 'bingo index.html') + lift(BINGO, 'endIfOurs', 'bingo index.html') + lift(BINGO, 'endArmReset', 'bingo index.html') +
            constLine(BINGO, /var END_ARM_MS=\d+, END_BOUNCE_MS=\d+, END_LABEL="[^"]*";/);
  function rig(claims, won) {
    var C = clock(), btn = el('endGameBtn'); btn.textContent = 'End game / Back to ads';
    var W = { C: C, btn: btn, ended: 0, G: { claims: claims || [], won: !!won, _endArmed: 0, _endBtnT: 0 } };
    try {
      var f = new Function('W', 'var G=W.G; function $(i){ return W.btn; } var Date={ now:function(){ return W.C.now; } };' +
        'function setTimeout(f,m){ return W.C.setTimeout(f,m); } function clearTimeout(i){ W.C.clearTimeout(i); } function endGame(){ W.ended++; } var OURS_ASK_MS=3000; function ifStillOurs(f){ f(); }' +   // the server says yes: tools/test-bingo-old-device-29dec.js runs the no
        src + ';return { tap:tapEndGame };');
      W.api = f(W);
    } catch (e) { W.api = { tap: function () { throw e; } }; W.err = String(e); }
    return W;
  }
  var W = rig();
  try { W.api.tap(); } catch (e) { }
  check('first tap with no claim does NOT end the night', W.ended === 0, W.ended);
  check('the button says what the next tap does', /^Tap again to end game$/.test(W.btn.textContent), W.btn.textContent);
  W.C.advance(300); try { W.api.tap(); } catch (e) { }
  check('a double tap (0.3 s) is not a second thought: still not ended', W.ended === 0, W.ended);
  W.C.advance(1000); try { W.api.tap(); } catch (e) { }
  check('a second tap a second later ends the night, once', W.ended === 1, W.ended);
  check('and the label is back', W.btn.textContent === 'End game / Back to ads', W.btn.textContent);
  W = rig(); try { W.api.tap(); } catch (e) { } W.C.advance(15100);
  check('left alone for 15 s the button goes back to its label and nothing ended', W.ended === 0 && W.btn.textContent === 'End game / Back to ads', [W.ended, W.btn.textContent]);
  try { W.api.tap(); } catch (e) { }
  check('a tap after it timed out arms again rather than ending', W.ended === 0 && /^Tap again/.test(W.btn.textContent), [W.ended, W.btn.textContent]);
  W = rig([{ pid: 'p1', name: 'Sam' }]); try { W.api.tap(); } catch (e) { }
  check('a claim waiting: the tap goes straight to endGame(), which keeps its own warning step', W.ended === 1, W.ended);
  check('wired: the End game button calls tapEndGame, not endGame', /\$\("endGameBtn"\)\.addEventListener\("click", tapEndGame\)/.test(BINGO) && !/\$\("endGameBtn"\)\.addEventListener\("click", endGame\)/.test(BINGO));
  check('no browser dialog in the End game path', !/function tapEndGame\([^]*?\bconfirm\(/.test(BINGO.slice(BINGO.indexOf('function tapEndGame('), BINGO.indexOf('function tapEndGame(') + 1500)) && BINGO.indexOf('function tapEndGame(') > 0);
})();

/* ============================================================ 2. members Not here */
section('2. members draw: Not here asks first');
(function () {
  var src = lift(MEMBERS, 'tapRoll', 'members host.html') + lift(MEMBERS, 'disarmRoll', 'members host.html') + lift(MEMBERS, 'updateClaimCd', 'members host.html') +
            constLine(MEMBERS, /var ROLL_ARM_MS=\d+, ROLL_BOUNCE_MS=\d+, _rollArm=null, _rollAt=0;/);
  function rig(locked) {
    var C = clock(), rb = el('rollBtn'), cb = el('claimBtn'), cd = el('wcCd'), row = el('wcCdRow'), bar = el('wcBar');
    var W = { C: C, rb: rb, rolled: 0, G: { round: { remaining: locked ? 20 : 0, total: 30, locked: !!locked, prizeCents: 5000, number: 7 } } };
    try {
      var f = new Function('W', 'var G=W.G; var els={ rollBtn:W.rb, claimBtn:el("claimBtn"), wcCd:el("wcCd"), wcCdRow:el("wcCdRow"), wcBar:el("wcBar") };' +
        'function el(i){ return { id:i, style:{}, textContent:"", innerHTML:"", className:"", classList:{ add:function(){}, remove:function(){}, contains:function(){ return false; } } }; }' +
        'function $(i){ return els[i] || el(i); } var Date={ now:function(){ return W.C.now; } };' +
        'function setTimeout(f,m){ return W.C.setTimeout(f,m); } function clearTimeout(i){ W.C.clearTimeout(i); }' +
        'function onRollover(){ W.rolled++; } function mmss(s){ return "0:"+(s<10?"0":"")+s; } function noPresent(){ return false; } function money(c){ return "$"+(c/100); }' +
        src + ';return { tap:tapRoll, cd:updateClaimCd, disarm:disarmRoll };');
      W.api = f(W);
    } catch (e) { W.api = { tap: function () { throw e; }, cd: function () {}, disarm: function () {} }; }
    return W;
  }
  var W = rig(false); W.rb.textContent = 'Not here';
  try { W.api.tap(); } catch (e) { }
  check('first tap does NOT roll the jackpot over', W.rolled === 0, W.rolled);
  check('the button says what the next tap does', /^Tap again to roll over$/.test(W.rb.textContent), W.rb.textContent);
  check('and goes red (armed)', W.rb.classList.contains('armed'));
  try { W.api.cd(); } catch (e) { }
  check('the claim clock tick does not wipe the armed words', /^Tap again/.test(W.rb.textContent), W.rb.textContent);
  W.C.advance(200); try { W.api.tap(); } catch (e) { }
  check('a double tap (0.2 s) is not a second thought', W.rolled === 0, W.rolled);
  W.C.advance(800); try { W.api.tap(); } catch (e) { }
  check('a second tap inside 4 s rolls over, once', W.rolled === 1, W.rolled);
  check('and the button is back to Not here, not red', W.rb.textContent === 'Not here' && !W.rb.classList.contains('armed'), W.rb.textContent);
  W = rig(false); W.rb.textContent = 'Not here'; try { W.api.tap(); } catch (e) { } W.C.advance(4100);
  check('left for 4 s it disarms and nothing rolled', W.rolled === 0 && W.rb.textContent === 'Not here' && !W.rb.classList.contains('armed'), [W.rolled, W.rb.textContent]);
  W = rig(true); W.rb.disabled = true; try { W.api.tap(); } catch (e) { }
  check('while the claim clock is locked (button disabled) a tap arms nothing', W.rolled === 0 && !W.rb.classList.contains('armed'), W.rb.textContent);
  check('wired: the Not here button calls tapRoll, not onRollover', /\$\("rollBtn"\)\.addEventListener\("click", tapRoll\)/.test(MEMBERS) && !/\$\("rollBtn"\)\.addEventListener\("click", onRollover\)/.test(MEMBERS));
  check('the winner card closing disarms it (hideWinnerCard)', /function hideWinnerCard\(\)\{[^\n]*disarmRoll\(\)/.test(MEMBERS));
  check('the pay button disarms it (onClaim)', /function onClaim\(\)\{[^]{0,200}disarmRoll\(\)/.test(MEMBERS));
  check('onRollover still posts outcome:"rollover" and is not changed to ask anything', /function onRollover\(\)\{[^]{0,700}outcome:"rollover"/.test(MEMBERS));
})();

/* ============================================================ 3. lost signal */
section('3. lost signal on bingo, raffle and members (silent unless a real drop)');
function lostRig(page, label, extra) {
  var src = lift(page, 'lostArm', label) + lift(page, 'lostClear', label) + (page === BINGO ? '' : lift(page, 'lostBarBusy', label)) + constLine(page, /var LOST_MSG="[^"]*";/) + constLine(page, /var gLostT=null, gLostShown=false;/);
  var C = clock(), W = { C: C, errs: [], cleared: [], subscribed: false, leaving: false, live: true };
  try {
    var f = new Function('W', 'var _leaving=false; var subscribed=false; var G={ code:W.code === undefined ? "X" : W.code }; var _errKey=""; function $(){ return { classList:{ contains:function(){ return !!W.barShowing; } } }; } function liveNow(){ return W.live; } function gameOpenHere(){ return W.live; }' +
      'function setTimeout(f,m){ return W.C.setTimeout(f,m); } function clearTimeout(i){ W.C.clearTimeout(i); }' +
      'function hostError(m,k){ W.errs.push([m,k]); } function clearHostErrorIf(k){ W.cleared.push(k); }' +
      (extra || '') + src +
      ';return { arm:lostArm, clear:lostClear, set:function(s,l){ subscribed=s; _leaving=l; }, setErr:function(k){ _errKey=k; }, msg:function(){ return LOST_MSG; } };');
    W.api = f(W);
  } catch (e) { W.api = { arm: function () {}, clear: function () {}, set: function () {}, msg: function () { return ''; } }; W.err = String(e); }
  return W;
}
[['raffle', RAFFLE, 'raffle host.html', /next draw/], ['members', MEMBERS, 'members host.html', /next draw/], ['bingo', BINGO, 'bingo index.html', /next number/]].forEach(function (p) {
  var name = p[0], W = lostRig(p[1], p[2]);
  W.api.set(false, false); W.api.arm(); W.C.advance(5000); W.api.set(true, false); W.api.clear(); W.C.advance(10000);
  check(name + ': a blip that heals inside 8 s says nothing', W.errs.length === 0, W.errs);
  W = lostRig(p[1], p[2]); W.api.set(false, false); W.api.arm(); W.api.arm(); W.api.arm(); W.C.advance(8100);
  check(name + ': a drop that lasts 8 s says so once, under the key "lost"', W.errs.length === 1 && W.errs[0][1] === 'lost', W.errs);
  check(name + ': the words are the trivia and musical ones, for this game', /^Lost the connection to the players' phones\. Reconnecting: hold off on/.test(W.api.msg()) && p[3].test(W.api.msg()), W.api.msg());
  W.api.set(true, false); W.api.clear();
  check(name + ': when the channel is back the message comes down (only ours)', W.cleared.length === 1 && W.cleared[0] === 'lost', W.cleared);
  if (name !== 'bingo') { W = lostRig(p[1], p[2]); W.api.set(false, true); W.api.arm(); W.C.advance(9000);
  check(name + ': leaving the page is not a drop', W.errs.length === 0, W.errs); }
  if (name !== 'bingo') { W = lostRig(p[1], p[2]); W.api.set(false, false); W.api.arm(); W.api.set(false, true); W.C.advance(9000);
  check(name + ': the page starts to be left while the timer runs: nothing shown', W.errs.length === 0, W.errs); }
  W = lostRig(p[1], p[2]); W.api.set(false, false); W.api.arm(); W.api.set(true, false); W.C.advance(9000);
  check(name + ': healed by the time the timer fires: nothing shown', W.errs.length === 0, W.errs);
});
(function () {
  var W = lostRig(BINGO, 'bingo index.html'); W.live = false; W.api.set(false, false); W.api.arm(); W.C.advance(9000);
  check('bingo: a console with no game open (nothing to hold off on) stays quiet', W.errs.length === 0, W.errs);
  check('wired: raffle and members call lostClear when SUBSCRIBED and lostArm on a drop', [RAFFLE, MEMBERS].every(function (t) {
    var i = t.indexOf('ch.subscribe(function(status){'), j = t.indexOf('THE HOST IS TOLD WHEN THE LINK', i);
    var s = t.slice(i, j), k = s.indexOf('} else if(status==="CHANNEL_ERROR"');
    return i > 0 && j > i && k > 0 && /lostClear\(\)/.test(s.slice(0, k)) && /lostArm\(\)/.test(s.slice(k));
  }));
  check('wired: bingo arms on both roads (room and supabase) and clears in connQuiet', (BINGO.replace('function lostArm(', '').match(/lostArm\(\)/g) || []).length === 2 && /function connQuiet\(state\)\{[^]{0,400}lostClear\(\)/.test(BINGO));
  check('bingo has the error bar element and hostError', /id="hostErrBar"/.test(BINGO) && /function hostError\(/.test(BINGO) && /function clearHostErrorIf\(/.test(BINGO));
})();


(function () {
  [['raffle', RAFFLE], ['members', MEMBERS]].forEach(function (p) {
    var name = p[0];
    // the G.code guard: a console that never connected says nothing
    var R = (function () {
      var src = lift(p[1], 'lostArm', name) + lift(p[1], 'lostClear', name) + lift(p[1], 'lostBarBusy', name) + constLine(p[1], /var LOST_MSG="[^"]*";/) + constLine(p[1], /var gLostT=null, gLostShown=false;/);
      var C = clock(), X = { C: C, errs: [] };
      var f = new Function('X', 'var _leaving=false, subscribed=false, G={ code:"" }, _errKey=""; function $(){ return { classList:{ contains:function(){ return false; } } }; } function setTimeout(f,m){ return X.C.setTimeout(f,m); } function clearTimeout(i){ X.C.clearTimeout(i); } function hostError(m,k){ X.errs.push(k); } function clearHostErrorIf(){}' + src + ';return { arm:lostArm };');
      X.api = f(X); return X;
    })();
    R.api.arm(); R.C.advance(9000);
    check(name + ': a console with no code (never connected) says nothing about a lost link', R.errs.length === 0, R.errs);
  });
})();
section('3b. the lost bar never wipes another message (review M1) and never moves the page (S1)');
function barRig(page, label) {
  var names = ['hostError', 'clearHostError', 'clearHostErrorIf', 'lostBarBusy', 'lostArm', 'lostClear'];
  var src = names.map(function (n) { return lift(page, n, label); }).join('') + constLine(page, /var _errKey="";/) + constLine(page, /var LOST_MSG="[^"]*";/) + constLine(page, /var gLostT=null, gLostShown=false;/);
  var C = clock(), els = {}, X = { C: C, scrolls: 0, els: els };
  function E(id) { if (!els[id]) { els[id] = el(id); } return els[id]; }
  try {
    var f = new Function('X', 'var _leaving=false, subscribed=false, G={ code:"X", claimUnsaved:null }; function $(i){ return X.E(i); } var window={ scrollTo:function(){ X.scrolls++; } };' +
      'function setTimeout(f,m){ return X.C.setTimeout(f,m); } function clearTimeout(i){ X.C.clearTimeout(i); }' + src +
      ';return { err:hostError, clearIf:clearHostErrorIf, clear:clearHostError, arm:lostArm, lclear:lostClear, set:function(s){ subscribed=s; }, key:function(){ return _errKey; } };');
    X.E = E; X.api = f(X);
  } catch (e) { X.E = E; X.api = { err: function () {}, clearIf: function () {}, clear: function () {}, arm: function () {}, lclear: function () {}, set: function () {}, key: function () { return ''; } }; X.bad = String(e); }
  return X;
}
[['raffle', RAFFLE, 'Ticket 089 is not saved as claimed yet. Tap the button at the bottom to save it again.', 'claimsave'], ['members', MEMBERS, 'venueplay did not answer. Check the venue wifi and try again.', '']].forEach(function (p) {
  var name = p[0], X = barRig(p[1], name + ' host.html'), bar = function () { return X.E('hostErrBar'); }, txt = function () { return X.E('hostErrText').textContent; };
  X.api.set(false); X.api.err(p[2], p[3]);
  var scr0 = X.scrolls; X.api.arm(); X.C.advance(8100);
  check(name + ': another message is in the bar when the link has been down 8 s: the lost words do NOT replace it', txt() === p[2], txt());
  X.api.set(true); X.api.lclear();
  check(name + ': the link comes back: the other message is still there', bar().classList.contains('show') && txt() === p[2], txt());
  X.api.set(false); X.api.arm(); X.C.advance(8100); X.api.clear(); X.C.advance(8100);
  check(name + ': dismissed while still down: the lost message turns up on the next beat', /^Lost the connection/.test(txt()) && bar().classList.contains('show'), txt());
  check(name + ': the lost bar hangs over the page (overlay class) and does not scroll it', bar().classList.contains('overlay') && X.scrolls === scr0, [bar().classList.contains('overlay'), X.scrolls, scr0]);
  X.api.err(p[2], p[3]);
  check(name + ': a real error arriving after it takes the bar back as a normal bar (no overlay) and scrolls to it', !bar().classList.contains('overlay') && txt() === p[2] && X.scrolls === scr0 + 1, [bar().classList.contains('overlay'), X.scrolls]);
  X.api.set(true); X.api.lclear();
  check(name + ': and the link coming back does not take that message down', bar().classList.contains('show') && txt() === p[2], txt());
  var Y = barRig(p[1], name + ' host.html'); Y.api.set(false); Y.api.arm(); Y.C.advance(8100); Y.api.set(true); Y.api.lclear();
  check(name + ': the lost bar alone comes down when the link is back', !Y.E('hostErrBar').classList.contains('show'));
});
check('raffle and members: the lost bar is an overlay in CSS, and hostError skips the scroll for it', [RAFFLE, MEMBERS].every(function (t) { return /\.errbar\.overlay\{position:absolute/.test(t) && /if\(_errKey==="lost"\) return;\s*\n\s*try\{ window\.scrollTo/.test(t); }));

section('3c. bingo End game: any other tap disarms it (review S2)');
(function () {
  var src = lift(BINGO, 'endArmOther', 'bingo index.html') + lift(BINGO, 'endArmReset', 'bingo index.html') + constLine(BINGO, /var END_ARM_MS=\d+, END_BOUNCE_MS=\d+, END_LABEL="[^"]*";/);
  var btn = el('endGameBtn'); btn.textContent = 'Tap again to end game';
  var G = { _endArmed: 1000, _endBtnT: 0 }, resets = 0;
  var api;
  try {
    var f = new Function('W', 'var G=W.G; function $(){ return W.btn; } function clearTimeout(){}' + src + ';return { other:endArmOther };');
    api = f({ G: G, btn: btn });
  } catch (e) { api = { other: function () {} }; }
  api.other({ target: { closest: function (q) { return q === '#endGameBtn' ? null : null; } } });
  check('a tap on Next number (or anything else) disarms End game', G._endArmed === 0 && btn.textContent === 'End game / Back to ads', [G._endArmed, btn.textContent]);
  G._endArmed = 1000; btn.textContent = 'Tap again to end game';
  api.other({ target: { closest: function (q) { return q === '#endGameBtn' ? {} : null; } } });
  check('a tap on End game itself leaves it armed', G._endArmed === 1000 && btn.textContent === 'Tap again to end game', [G._endArmed, btn.textContent]);
  check('wired: a capturing click listener on the document calls endArmOther', /document\.addEventListener\("click", endArmOther, true\)/.test(BINGO));
  check('endGame() clears the arm when the night ends (the claim path too)', /G\._endAsked=0; G\._endArmed=0;/.test(BINGO));
})();

section('3d. raffle Not here: red when armed (S3) and a double tap is not a second thought (S4)');
(function () {
  var src = lift(RAFFLE, 'tapRedraw', 'raffle host.html') + lift(RAFFLE, 'disarmRedraw', 'raffle host.html') + lift(RAFFLE, 'redrawLabelIdle', 'raffle host.html') +
            constLine(RAFFLE, /var REDRAW_ARM_MS=\d+, REDRAW_BOUNCE_MS=\d+, _redrawArm=null, _redrawAt=0;/);
  var C = clock(), els = { redrawBtn: el('redrawBtn'), claimBtn: el('claimBtn') }, W = { C: C, redraws: 0 };
  els.redrawBtn.textContent = 'Not here, draw again';
  var api;
  try {
    var f = new Function('W', 'var els=W.els; var G={ round:{ resolved:false, locked:false, numbers:[89], remaining:0 }, busy:false }; function $(i){ return els[i]; } var Date={ now:function(){ return W.C.now; } };' +
      'function setTimeout(f,m){ return W.C.setTimeout(f,m); } function clearTimeout(i){ W.C.clearTimeout(i); } function pad(n){ return "0"+n; } function secsToClock(s){ return s; } function onRedraw(){ W.redraws++; }' + src + ';return { tap:tapRedraw };');
    W.els = els; api = f(W);
  } catch (e) { api = { tap: function () {} }; }
  api.tap();
  check('first tap arms and names the ticket, no redraw', W.redraws === 0 && /^Tap again to void ticket/.test(els.redrawBtn.textContent), [W.redraws, els.redrawBtn.textContent]);
  C.advance(200); api.tap();
  check('a double tap (0.2 s) does not void the ticket', W.redraws === 0, W.redraws);
  C.advance(900); api.tap();
  check('a second tap a second later redraws, once', W.redraws === 1, W.redraws);
  check('raffle armed Not here is red in CSS (the button is btn ghost second, so the rule names #redrawBtn)', /#redrawBtn\.armed\{background:#d9342b/.test(RAFFLE) && /<button[^>]*id="redrawBtn"/.test(RAFFLE));
  check('members armed Not here is red in CSS', /#rollBtn\.armed\{background:#d9342b/.test(MEMBERS));
})();

section('3e. no tap on a lost bar can fall through to a draw control (second review N1)');
(function () {
  function rule(text, sel) { var i = text.indexOf(sel + '{'); if (i < 0) return null; return text.slice(i, text.indexOf('}', i) + 1); }
  [['raffle', RAFFLE], ['members', MEMBERS]].forEach(function (p) {
    var r = rule(p[1], '.errbar.overlay');
    check(p[0] + ': the overlay bar rule exists and does NOT ignore taps (pointer-events:none would let a tap reach Claimed / Pay under it)', !!r && !/pointer-events\s*:\s*none/.test(r), r);
    check(p[0] + ': the overlay bar has no Dismiss button (it comes down by itself)', /\.errbar\.overlay \.ex\{display:none\}/.test(p[1]));
    check(p[0] + ': no rule anywhere gives .errbar pointer-events:none', !/\.errbar[^{}]*\{[^}]*pointer-events\s*:\s*none/.test(p[1]));
    // The Dismiss must STAY hidden: no other rule may show an .ex again (a later display, or !important, beats display:none).
    var shows = [], m, re = /([^{}]+)\{([^{}]*)\}/g;
    while ((m = re.exec(p[1]))) {
      var sels = m[1].split(',').map(function (x) { return x.trim(); }), body = m[2];
      if (!sels.some(function (x) { return /\.ex(?![\w-])/.test(x); })) continue;
      if (!/(^|;)\s*display\s*:/.test(body) && !/!important/.test(body)) continue;
      if (m[1].trim() === '.errbar.overlay .ex' && /^\s*display\s*:\s*none\s*;?\s*$/.test(body)) continue;
      shows.push(m[1].trim() + '{' + body + '}');
    }
    check(p[0] + ': no later rule shows the Dismiss on the lost bar again (only .errbar.overlay .ex{display:none} sets its display)', shows.length === 0, shows);
  });
  var b = rule(BINGO, '.errbar');
  check('bingo: the lost bar does not ignore taps either (it sits under the header over the console)', !!b && !/pointer-events\s*:\s*none/.test(b), b);
  check('bingo: the lost bar has no button in it', !/<div class="errbar"[^>]*>[^]*?<button/.test(BINGO.slice(BINGO.indexOf('<div class="errbar"'), BINGO.indexOf('</header>'))));
})();

/* ============================================================ 4. wake lock */
section('4. screen wake lock (vp-session.js)');
function wakeRig(navKind) {
  var C = clock(), W = { navKind: navKind, C: C, types: [], reqs: 0, released: 0, live: false, hidden: false, listeners: {}, sentinels: [], rejectNext: 0 };
  var src = lift(SESSION, 'wakeWanted', 'vp-session.js') + lift(SESSION, 'wakeSync', 'vp-session.js') + lift(SESSION, 'wakeStart', 'vp-session.js') +
            lift(SESSION, 'setGameActive', 'vp-session.js') + lift(SESSION, 'gameIsLive', 'vp-session.js') +
            constLine(SESSION, /var _wakeSentinel = null, _wakeBusy = false, _wakeStarted = false;/) + constLine(SESSION, /var WAKE_POLL_MS = \d+;/) +
            constLine(SESSION, /var _gameActive = null;/);
  try {
    var f = new Function('W', 'var navigator = W.navKind==="none" ? {} : { wakeLock:{ request:function(t){ W.reqs++; W.types.push(t); if(W.throwNext>0){ W.throwNext--; throw new Error("sync"); } if(W.rejectNext>0){ W.rejectNext--; return Promise.reject(new Error("NotAllowedError")); }' +
      ' var s={ type:t, released:false, _l:{}, addEventListener:function(n,f){ s._l[n]=f; }, release:function(){ W.released++; s.released=true; if(s._l.release) s._l.release(); return Promise.resolve(); } }; W.sentinels.push(s); return Promise.resolve(s); } } };' +
      'var document = { get visibilityState(){ return W.hidden ? "hidden" : "visible"; }, addEventListener:function(n,f){ (W.listeners[n]=W.listeners[n]||[]).push(f); } };' +
      'var window = { addEventListener:function(n,f){ (W.listeners[n]=W.listeners[n]||[]).push(f); } };' +
      'function setInterval(f,m){ W.poll=f; return 1; } function setTimeout(f,m){ return W.C.setTimeout(f,m); } function clearTimeout(i){ W.C.clearTimeout(i); }' +
      src + ';return { setGameActive:setGameActive };');
    W.navKind = navKind; W.api = f(W);
  } catch (e) { W.navKind = navKind; W.api = { setGameActive: function () {} }; W.err = String(e); }
  return W;
}
function settle() { for (var i = 0; i < 30; i++) drainMicrotasks(); }
function fire(W, n) { (W.listeners[n] || []).forEach(function (f) { f(); }); }
(function () {
  var W = wakeRig('none'); var threw = false;
  try { W.live = true; W.api.setGameActive(function () { return W.live; }); settle(); if (W.poll) W.poll(); settle(); } catch (e) { threw = true; }
  check('a phone with no wake lock API: no error, nothing happens', !threw && W.reqs === 0, W.err);
  W = wakeRig('ok'); W.api.setGameActive(function () { return W.live; }); settle(); if (W.poll) W.poll(); settle();
  check('no game running: no lock asked for', W.reqs === 0, W.reqs);
  W.live = true; if (W.poll) W.poll(); settle();
  check('a game goes live: the screen lock is asked for once', W.reqs === 1, W.reqs);
  if (W.poll) W.poll(); if (W.poll) W.poll(); settle();
  check('the lock asked for is the screen lock', W.types.length === 1 && W.types[0] === 'screen', W.types);
  check('polling again while held asks for nothing more', W.reqs === 1, W.reqs);
  W.hidden = true; W.sentinels[0] && W.sentinels[0].release(); W.released = 0; fire(W, 'visibilitychange'); settle();
  check('tab hidden (the browser lets the lock go): nothing asked while hidden', W.reqs === 1, W.reqs);
  W.hidden = false; fire(W, 'visibilitychange'); settle();
  check('tab visible again: the lock is asked for again', W.reqs === 2, W.reqs);
  W.live = false; if (W.poll) W.poll(); settle();
  check('the game ends: the lock is released', W.released === 1, W.released);
  if (W.poll) W.poll(); settle();
  check('and stays released (not asked again for an ended game)', W.reqs === 2, W.reqs);
  W = wakeRig('ok'); W.throwNext = 1; W.live = true; W.api.setGameActive(function () { return W.live; }); settle(); var thr = W.reqs; if (W.poll) W.poll(); settle();
  check('a request() that throws at once does not stop later tries', W.reqs === thr + 1 && W.sentinels.length === 1, [thr, W.reqs, W.sentinels.length]);
  W = wakeRig('ok'); W.rejectNext = 1; W.live = true; W.api.setGameActive(function () { return W.live; }); settle();
  check('a refused request (battery saver) is silent', W.reqs >= 1 && !W.err, W.err);
  var before = W.reqs; if (W.poll) W.poll(); settle();
  check('and is tried again on the next beat', W.reqs === before + 1, [before, W.reqs]);
  W = wakeRig('ok'); W.live = true; W.api.setGameActive(function () { return W.live; }); W.live = false; settle();
  check('a request that lands after the game already ended is let go at once', W.sentinels.length === 0 || W.sentinels[0].released === true, W.sentinels.length);
  W = wakeRig('ok'); W.live = true; W.api.setGameActive(function () { return W.live; }); settle();
  var caught = 0, relCalls = 0;
  W.sentinels[0].release = function () { relCalls++; return { catch: function (f) { caught++; } }; };
  var phThrew = false; try { fire(W, 'pagehide'); } catch (e) { phThrew = true; }
  check('pagehide lets the lock go and swallows a refused release (no unhandled rejection)', !phThrew && relCalls === 1 && caught === 1, [phThrew, relCalls, caught]);
  check('wired: setGameActive starts the watcher', /function setGameActive\(fn\)\s*\{[^}]*wakeStart\(\)/.test(SESSION));
  check('pagehide lets the lock go', /pagehide/.test(SESSION.slice(SESSION.indexOf('function wakeStart('), SESSION.indexOf('function wakeStart(') + 1200)));
  check('all five host pages load vp-session.js', ['venueplay/app/index.html', 'venueplay/app/trivia/host.html', 'venueplay/app/musical/host.html', 'venueplay/app/raffle/host.html', 'venueplay/app/members/host.html'].every(function (p) { return /<script src="(\.\.\/)?vp-session\.js"/.test(read(p)); }));
})();

print('\n' + PASS + ' passed, ' + FAIL + ' failed');
if (FAIL) throw new Error(FAIL + ' failed');
print('ALL ' + PASS + ' CHECKS PASSED');
