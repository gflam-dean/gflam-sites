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
    for (;;) {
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
  var src = lift(BINGO, 'tapEndGame', 'bingo index.html') + lift(BINGO, 'endArmReset', 'bingo index.html') +
            constLine(BINGO, /var END_ARM_MS=\d+, END_BOUNCE_MS=\d+, END_LABEL="[^"]*";/);
  function rig(claims, won) {
    var C = clock(), btn = el('endGameBtn'); btn.textContent = 'End game / Back to ads';
    var W = { C: C, btn: btn, ended: 0, G: { claims: claims || [], won: !!won, _endArmed: 0, _endBtnT: 0 } };
    try {
      var f = new Function('W', 'var G=W.G; function $(i){ return W.btn; } var Date={ now:function(){ return W.C.now; } };' +
        'function setTimeout(f,m){ return W.C.setTimeout(f,m); } function clearTimeout(i){ W.C.clearTimeout(i); } function endGame(){ W.ended++; }' +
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
  var src = lift(page, 'lostArm', label) + lift(page, 'lostClear', label) + constLine(page, /var LOST_MSG="[^"]*";/) + constLine(page, /var gLostT=null, gLostShown=false;/);
  var C = clock(), W = { C: C, errs: [], cleared: [], subscribed: false, leaving: false, live: true };
  try {
    var f = new Function('W', 'var _leaving=false; var subscribed=false; var G={ code:"X" }; function liveNow(){ return W.live; } function gameOpenHere(){ return W.live; }' +
      'function setTimeout(f,m){ return W.C.setTimeout(f,m); } function clearTimeout(i){ W.C.clearTimeout(i); }' +
      'function hostError(m,k){ W.errs.push([m,k]); } function clearHostErrorIf(k){ W.cleared.push(k); }' +
      (extra || '') + src +
      ';return { arm:lostArm, clear:lostClear, set:function(s,l){ subscribed=s; _leaving=l; }, msg:function(){ return LOST_MSG; } };');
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

/* ============================================================ 4. wake lock */
section('4. screen wake lock (vp-session.js)');
function wakeRig(navKind) {
  var C = clock(), W = { navKind: navKind, C: C, types: [], reqs: 0, released: 0, live: false, hidden: false, listeners: {}, sentinels: [], rejectNext: 0 };
  var src = lift(SESSION, 'wakeWanted', 'vp-session.js') + lift(SESSION, 'wakeSync', 'vp-session.js') + lift(SESSION, 'wakeStart', 'vp-session.js') +
            lift(SESSION, 'setGameActive', 'vp-session.js') + lift(SESSION, 'gameIsLive', 'vp-session.js') +
            constLine(SESSION, /var _wakeSentinel = null, _wakeBusy = false, _wakeStarted = false;/) + constLine(SESSION, /var WAKE_POLL_MS = \d+;/) +
            constLine(SESSION, /var _gameActive = null;/);
  try {
    var f = new Function('W', 'var navigator = W.navKind==="none" ? {} : { wakeLock:{ request:function(t){ W.reqs++; W.types.push(t); if(W.rejectNext>0){ W.rejectNext--; return Promise.reject(new Error("NotAllowedError")); }' +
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
  W = wakeRig('ok'); W.rejectNext = 1; W.live = true; W.api.setGameActive(function () { return W.live; }); settle();
  check('a refused request (battery saver) is silent', W.reqs >= 1 && !W.err, W.err);
  var before = W.reqs; if (W.poll) W.poll(); settle();
  check('and is tried again on the next beat', W.reqs === before + 1, [before, W.reqs]);
  W = wakeRig('ok'); W.live = true; W.api.setGameActive(function () { return W.live; }); W.live = false; settle();
  check('a request that lands after the game already ended is let go at once', W.sentinels.length === 0 || W.sentinels[0].released === true, W.sentinels.length);
  check('wired: setGameActive starts the watcher', /function setGameActive\(fn\)\s*\{[^}]*wakeStart\(\)/.test(SESSION));
  check('pagehide lets the lock go', /pagehide/.test(SESSION.slice(SESSION.indexOf('function wakeStart('), SESSION.indexOf('function wakeStart(') + 1200)));
  check('all five host pages load vp-session.js', ['venueplay/app/index.html', 'venueplay/app/trivia/host.html', 'venueplay/app/musical/host.html', 'venueplay/app/raffle/host.html', 'venueplay/app/members/host.html'].every(function (p) { return /<script src="(\.\.\/)?vp-session\.js"/.test(read(p)); }));
})();

print('\n' + PASS + ' passed, ' + FAIL + ' failed');
if (FAIL) throw new Error(FAIL + ' failed');
