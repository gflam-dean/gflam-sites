/* TRIVIA, THE FIXES FROM DEAN'S LIVE PLAY AT TEST ALPHA (Fri 6 Nov 2026, 04:00 to 04:30).

   This RUNS the real functions lifted out of venueplay/app/trivia/host.html and play.html:
     - AUTO REVEAL: autoRevealWait() is never earlier than the clock closing plus the host's delay, is off when
       switched off, and never fires for a question that is not open ("That didn't even give me time to answer").
     - THE WINNERS, ONE TAP A PLACE: finishNow() puts up third place only, nextPlace() second, then the winner (the only
       message the TV and phones celebrate); "All at once" goes straight to the winner; the leaderboard 60 s after the
       winner or on "Show the leaderboard", then the ads 2 minutes later; never before the winner.
     - THE PHONE IS QUIET until first place is announced: showFinal(true) never celebrates, showFinal() for a
       first-place team does; an idle (End game) paints the quiet final screen, not "You're in / Good luck".
     - the +10 seconds button is gone from the console, with the function behind it.
     - the TV's Join now card is off the winners and the leaderboard behind a one-line switch.

   Run from the repo root:  jsc tools/test-trivia-live-fixes-6nov.js
*/
var HOST = readFile('venueplay/app/trivia/host.html');
var PLAY = readFile('venueplay/app/trivia/play.html');
var SCREEN = readFile('venueplay/app/trivia/screen.html');
function liftFrom(text, name) {
  var i = text.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' - a test that cannot find its subject cannot fail');
  var d = 0, k = text.indexOf('{', i);
  do { if (text[k] === '{') d++; else if (text[k] === '}') d--; k++; } while (d > 0 && k < text.length);
  return text.slice(i, k) + '\n';
}
var ran = 0, bad = 0;
function ok(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (c || !extra ? '' : '   saw: ' + extra)); if (!c) bad++; }

print('AUTO REVEAL (never before the clock closes)');
var wait = eval(liftFrom(HOST, 'autoRevealWait') + ';autoRevealWait');
var NOW = 1000000;
ok('20 s left on the clock, 10 s delay: 30 s from now, not 10', wait(true, 'question', NOW + 20000, NOW, 10) === 30000, wait(true, 'question', NOW + 20000, NOW, 10));
ok('a clock that closed long ago still waits the full delay', wait(true, 'question', NOW - 50000, NOW, 10) === 10000, wait(true, 'question', NOW - 50000, NOW, 10));
ok('never less than the delay, whatever the clock', [0, 5000, 30000, -9000].every(function (d) { return wait(true, 'question', NOW + d, NOW, 10) >= 10000; }));
ok('never earlier than the close', [1000, 12345, 30000].every(function (d) { return wait(true, 'question', NOW + d, NOW, 10) >= d; }));
ok('switched off: never', wait(false, 'question', NOW + 5000, NOW, 10) === -1);
ok('not on a question (reveal, ready, ended, setup): never', ['reveal', 'ready', 'ended', 'setup'].every(function (s) { return wait(true, s, NOW + 5000, NOW, 10) === -1; }));
ok('no deadline known: never', wait(true, 'question', 0, NOW, 10) === -1);
ok('a silly delay is held to 3 to 60 seconds', wait(true, 'question', NOW, NOW, 0) === 10000 && wait(true, 'question', NOW, NOW, 1) === 3000 && wait(true, 'question', NOW, NOW, 999) === 60000,
   [wait(true, 'question', NOW, NOW, 0), wait(true, 'question', NOW, NOW, 1), wait(true, 'question', NOW, NOW, 999)]);
ok('it is ON by default, 10 seconds', /autoReveal:true, autoSecs:10/.test(HOST));
ok('the timer fires reveal() only once the clock has closed or every team is in (a guard in the callback itself)', /if\(remainingSecs\(\)>0 && !allAnswered\(\)\)\{ scheduleAutoReveal\(\); return; \}/.test(HOST));
print('EVERY TEAM IN: the auto reveal may go early, still after the delay (Dean, 6 Nov 2026 10:00)');
ok('all in 5 s from now with 20 s on the clock: 15 s from now (all in + 10), not 30', wait(true, 'question', NOW + 20000, NOW, 10, NOW + 5000) === 15000, wait(true, 'question', NOW + 20000, NOW, 10, NOW + 5000));
ok('all in just now: exactly the delay', wait(true, 'question', NOW + 20000, NOW, 10, NOW) === 10000);
ok('all in AFTER the close changes nothing: the close counts', wait(true, 'question', NOW + 2000, NOW, 10, NOW + 9000) === 12000, wait(true, 'question', NOW + 2000, NOW, 10, NOW + 9000));
ok('updateLive starts the early wait the moment the last team answers, once', /if\(G\.status==="question" && p>0 && a>=p && !G\.allInAt\)\{ G\.allInAt=Date\.now\(\); if\(G\.autoReveal\) scheduleAutoReveal\(\); \}/.test(HOST));
ok('a new question starts with nobody in', (HOST.match(/G\.allInAt=0;/g) || []).length >= 2);

print('THE HOST\'S REVEAL NEEDS TWO TAPS WHILE THE CLOCK RUNS');
function makeTap(rem, all) {
  var revealed = 0, timers = [];
  function remainingSecs() { return rem; } function allAnswered() { return all; } function reveal() { revealed++; }
  function setTimeout(f, ms) { timers.push({ f: f, ms: ms }); return timers.length; } function clearTimeout() {}
  var attrs = {}, btn = { textContent: 'Reveal answer', getAttribute: function (k) { return attrs[k] || null; }, setAttribute: function (k, v) { attrs[k] = v; }, removeAttribute: function (k) { delete attrs[k]; } };
  var REVEAL_ARM_MS = 4000;
  eval(liftFrom(HOST, 'revealTap'));
  return { tap: function () { revealTap(btn); }, btn: btn, n: function () { return revealed; }, timers: timers };
}
var t1 = makeTap(12, false); t1.tap();
ok('time running: the first tap does not reveal, it asks "Tap again to reveal now"', t1.n() === 0 && t1.btn.textContent === 'Tap again to reveal now', t1.btn.textContent);
t1.tap();
ok('and the second tap reveals', t1.n() === 1);
var t2 = makeTap(12, false); t2.tap(); t2.timers[0].f(); t2.tap();
ok('after 4 seconds unanswered the button goes back, and a lone tap asks again', t2.n() === 0 && t2.btn.textContent === 'Tap again to reveal now' && t2.timers[0].ms === 4000);
var t3 = makeTap(0, false); t3.tap();
ok('the clock has closed: one tap reveals, as before', t3.n() === 1);
var t4 = makeTap(9, true); t4.tap();
ok('every team is in: one tap reveals', t4.n() === 1);
ok('the Reveal button goes through the two-tap guard', /rv\.addEventListener\("click", function\(\)\{ revealTap\(rv\); \}\)/.test(HOST));


/* THE WINNERS, the 60 s leaderboard and the 1:30 auto reveal were rebuilt on 10 Nov 2026 (INBOX 77-79, Dean): the host taps ONCE and the TV runs
   3rd, 2nd, the winner, the leaderboard and the slides by itself. Those checks live in tools/test-trivia-endnight.js now. */

print('THE PHONE');
function makePhone(rank) {
  var els = {}, counts = { celebrate: 0, confetti: 0, ask: 0 };
  function $(id) { return els[id] || (els[id] = { id: id, textContent: '', innerHTML: '', classList: { add: function () {}, remove: function () {} } }); }
  var P = { total: 790, rank: rank, gameId: '', ended: false, joined: true };
  function show() {} function playerGet() { return Promise.resolve({}); }
  function celebrate() { counts.celebrate++; } function confettiBurst() { counts.confetti++; } function askHowItWent() { counts.ask++; }
  var document = { querySelector: function (s) { return $('note'); } };
  function ordinal(n) { var s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  eval(['setBig', 'decorateFinal', 'showFinal', 'quietFinal', 'endedFinal'].map(function (n) { return liftFrom(PLAY, n); }).join('\n'));
  return { P: P, $: $, counts: counts, showFinal: showFinal };
}
var p1 = makePhone(1);
p1.showFinal(true, 'The winners are going up on the big screen.');
ok('third or second on the TV, first-place phone: no celebration, no confetti, no rating prompt', p1.counts.celebrate === 0 && p1.counts.confetti === 0 && p1.counts.ask === 0, JSON.stringify(p1.counts));
ok('and it does not say YOU WON yet', p1.$('finalBig').textContent !== 'YOU WON!' && p1.$('finalRank').textContent === '', p1.$('finalBig').textContent);
ok('it still shows the score', p1.$('finalScore').textContent === '790 points');
var p2 = makePhone(1);
p2.showFinal();
ok('the winner revealed, first-place phone: the celebration fires, once', p2.counts.celebrate === 1 && p2.$('finalBig').textContent === 'YOU WON!', JSON.stringify(p2.counts));
var p3 = makePhone(5);
p3.showFinal(true, 'The host has ended this game.');
ok('End game: the quiet final-score screen with the points, never "You\'re in"', p3.$('finalScore').textContent === '790 points' && p3.$('finalBig').textContent === "That's a wrap" && p3.counts.celebrate === 0);
/* THE HOST ENDED IT (INBOX 282.5, Dean 12 Nov 2026): every game's end asks "How was that?", and the end screen says the place. */
var p4 = makePhone(2);
p4.showFinal('ended', 'The host has ended this game.');
ok('host ended the game, a phone with points: its place ("You finished 2nd"), no celebration, and "How was that?" is asked', p4.$('finalRank').textContent === 'You finished 2nd' && p4.counts.celebrate === 0 && p4.counts.confetti === 0 && p4.counts.ask === 1, [p4.$('finalRank').textContent, JSON.stringify(p4.counts)]);
var p5 = makePhone(1); p5.P.total = 0;
p5.showFinal('ended', 'The host has ended this game.');
ok('and a phone with no points yet: asked too, but no "1st place" for nothing', p5.$('finalRank').textContent === '' && p5.counts.ask === 1, [p5.$('finalRank').textContent, JSON.stringify(p5.counts)]);
ok('the podium message on the phone is gated on what is revealed', /if\(m\.reveal>1\)\{ if\(!P\.celebrated\) showFinal\(true,/.test(PLAY) && /else \{ P\.celebrated=true; showFinal\(\); \}/.test(PLAY));
var idle = PLAY.slice(PLAY.indexOf('else if(m.t==="idle"){'), PLAY.indexOf('else if(m.t==="idle"){') + 1800);
ok('idle (End game) never routes to the "You\'re in" screen for a player who has a score', idle.indexOf('else if(P.total>0 || P.ended || sawAny()) showFinal("ended", "The host has ended this game.");') > 0 && !/showWait\("Thanks for playing\. Sit tight/.test(idle), idle.slice(0, 300));


print('A STALE NIGHT IS "NO GAME ON RIGHT NOW", NEVER "NEXT QUESTION COMING UP" (Dean, live, 6 Nov 2026, room 4NJPNQ)');
function makeNoGamePhone() {
  var els = {}, timers = [], painted = [];
  function $(id) { return els[id] || (els[id] = { id: id, textContent: '', classList: { add: function () {}, remove: function () {}, toggle: function () {} } }); }
  var P = { name: 'Pint Sized', joined: true, q: null, ended: false, total: 131, rank: 2, playersCount: 3, hostAt: 0, noGameT: null };
  function show() {} function stopCd() {} function rankText() { return ''; }
  function setTimeout(f, ms) { timers.push({ f: f, ms: ms }); return timers.length; } function clearTimeout() {}
  var Date = { now: function () { return 1000; } };
  eval(['showWait', 'showNoGame', 'armNoGame'].map(function (n) { return liftFrom(PLAY, n); }).join('\n') + ';var NO_GAME_MSG=' + JSON.stringify((PLAY.match(/var NO_GAME_MSG="([^"]+)"/) || [])[1]) + ';var NO_HOST_MS=75000;');
  return { P: P, $: $, timers: timers, showNoGame: showNoGame, armNoGame: armNoGame };
}
var ng = makeNoGamePhone();
ng.showNoGame();
ok('the no-game screen says so plainly', ng.$('waitHead').textContent === 'No game on right now' && /Ask the host, or scan the code when the next game starts/.test(ng.$('waitMsg').textContent), ng.$('waitHead').textContent + ' / ' + ng.$('waitMsg').textContent);
ok('with no score, no place and no "next question coming up"', ng.P.total === 0 && ng.P.rank === 0 && !/next question/i.test(ng.$('waitMsg').textContent));
var ng2 = makeNoGamePhone();
ng2.armNoGame();
ok('a returning phone waits 75 s for any host, then says there is no game', ng2.timers.length === 1 && ng2.timers[0].ms === 75000);
ng2.timers[0].f();
ok('and it does, when no host was heard', ng2.$('waitHead').textContent === 'No game on right now');
var ng3 = makeNoGamePhone();
ng3.armNoGame(); ng3.P.hostAt = 2000; ng3.timers[0].f();
ok('but not when a host was heard on the channel (a live game or lobby)', ng3.$('waitHead').textContent !== 'No game on right now');
ok('a night the Worker says is not live, whose re-join fails, lands on the no-game screen', /if\(!P\.token\)\{ showNoGame\(\); return; \}/.test(PLAY));
ok('the returning phone is never told "Next question coming up" or "You\'re back in"', PLAY.indexOf('"You\'re back in. Next question coming up on the big screen."') < 0);
ok('any host message clears the no-game timer', /if\(HOST_WORDS\[m\.t\]\)\{ P\.hostAt=Date\.now\(\);/.test(PLAY));


print('THE WAIT AND END SCREENS FOLLOW THE LATEST MOCK-UPS (newlook-musical-5nov/final/13-phone-youre-in.png), not the old look');
var wait = PLAY.slice(PLAY.indexOf('id="vWait"'), PLAY.indexOf('id="vQ"'));
ok('the waiting screen is the shared new-look lobby: ring tick, YOU\'RE IN in the display font, name, "Up first" chip, the lobby line',
   /class="vp-in"/.test(wait) && /class="vp-tick"/.test(wait) && /class="vp-h" id="waitHead"/.test(wait) && /class="vp-name" id="waitName"/.test(wait) && /Up first/.test(wait) && /class="vp-wait" id="waitMsg">The game will start here when the host is ready\./.test(wait), wait.slice(0, 200));
ok('no emoji tick and no "Good luck" on it', wait.indexOf('&#9989;') < 0 && !/Good luck/.test(wait));
ok('the venue\'s ad has its one slot above our logo, and its script is loaded', PLAY.indexOf('<div id="vpAd" hidden></div>') > 0 && PLAY.indexOf('<script src="/app/vp-phonead.js">') > 0);
ok('the ad shows on the waits and the end of the night only, and the venue\'s slides are asked for', /VPPhoneAd\.show\(which==="vWait" \|\| which==="vFinal"\)/.test(PLAY) && /\{ code:P\.room, ad:1 \}/.test(PLAY) && /VPPhoneAd\.set\(/.test(PLAY));
ok('a heading for any other moment (no game, welcome back, game ended) hides the tick and the chip', /\$\("waitTiles"\)\.classList\.toggle\("hidden", !!head\)/.test(PLAY) && /\$\("waitIcon"\)\.classList\.toggle\("hidden", !!head\)/.test(PLAY));



print('THE +10 SECONDS BUTTON IS GONE (Dean, 6 Nov 2026)');
ok('no "+10 seconds" button on the console', HOST.indexOf('+10 seconds') < 0 && HOST.indexOf('addTimeBtn') < 0);
ok('no addTime() function and no call to the add-time route from the console', HOST.indexOf('function addTime(') < 0 && HOST.indexOf('/host/question/add-time') < 0);

print('THE TV: no Join now card on the winners or the leaderboard');
ok('one line switch, off', /var JOIN_ON_RESULTS=false;/.test(SCREEN));
ok('show() hides the card on the board unless it is on, and on the podium always', /which==="tvPodium" \|\| VP_PREVIEW \|\| \(!JOIN_ON_RESULTS && which==="tvBoard"\)/.test(SCREEN));
ok('the TV covers each place not yet revealed with the pink step and a question mark, and plays the fanfare only on the winner (the finale engine)', /\.pcol\.hid \.medal/.test(SCREEN) && /if\(stage==="winner"\)\{ celebrate\(9000\)/.test(SCREEN));
ok('the TV no longer holds the leaderboard behind the podium on a timer', SCREEN.indexOf('_hold') < 0);

print('ALL IN, THE ANSWER IS UP: its own sound slot, never a synth (INBOX 282.5, FINDINGS T7)');
function makeWall(buzzOn, live, endsIn) {
  var played = [];
  var VP_DEMO = false, VP_PREVIEW = false, SND = { where: buzzOn ? 'tv' : 'device' }, T = 5000000;   // buzzOn now means: the venue's Game sounds play on the TV (13 Nov 2026)
  var curQ = { qseq: 4, live: live, buzzed: false, endsAt: T + endsIn };
  function hostNow() { return T; } function unlockAudio() {}
  var window = { VPCelebrate: { sound: function (n, o) { played.push([n, !!(o && o.wall)]); return true; } } };
  var VPCelebrate = window.VPCelebrate;
  var f = eval(liftFrom(SCREEN, 'answerUp') + ';answerUp');
  return { up: f, played: played, curQ: curQ };
}
var w1 = makeWall(true, true, 12000); w1.up(); w1.up();
ok('the answer goes up with 12 s still on the clock: the wall asks for the "answerup" slot, as the wall, once', JSON.stringify(w1.played) === '[["answerup",true]]', JSON.stringify(w1.played));
var w2 = makeWall(true, true, 0); w2.up();
ok('the clock already reached 0: nothing (that is the time\'s-up buzzer\'s moment)', w2.played.length === 0, JSON.stringify(w2.played));
var w3 = makeWall(false, true, 12000); w3.up();
ok('the sounds set to play on the host\'s device: nothing on the wall', w3.played.length === 0);
ok('the TV asks for it on a reveal of the question it is showing, before drawing the answer', /if\(state\.phase==="question" && curQ && m\.qseq!=null && String\(curQ\.qseq\)===String\(m\.qseq\)\) answerUp\(\);/.test(SCREEN));
ok('and the console plays the same slot when the buzzer plays on the host\'s device', /if\(early && !G\.defer\) hostAnswerUp\(\);/.test(HOST) && /VPCelebrate\.sound\("answerup", \{ wall:true \}\)/.test(liftFrom(HOST, 'hostAnswerUp')) && HOST.indexOf('<script src="/app/vp-celebrate.js"></script>') > 0);
function makeHost(sounds, where) {
  var played = [], G = { sounds: sounds, buzzWhere: where };
  var window = { VPCelebrate: { sound: function (n, o) { played.push([n, !!(o && o.wall)]); return true; }, setGameSounds: function (g, on) { played.push(['set', g, on]); } } };
  var VPCelebrate = window.VPCelebrate;
  var f = eval(liftFrom(HOST, 'hostAnswerUp') + ';hostAnswerUp');
  f(); return played;
}
ok('the console plays the answer chime only with Game sounds ON and set to play on this device', JSON.stringify(makeHost(true, 'device')) === '[["set","trivia",true],["answerup",true]]' && makeHost(true, 'tv').length === 0 && makeHost(false, 'device').length === 0, [makeHost(true, 'device'), makeHost(true, 'tv'), makeHost(false, 'device')]);
ok('no synth stand-in: answerUp never touches the buzzer or a tone', !/VPBuzzer|oscillator|createOscillator/i.test(liftFrom(SCREEN, 'answerUp')));

print('THE TOP OF EVERY NEW SCREEN IS NEVER UNDER THE HEADER (Dean\'s real night, Sun 6 Dec 2026: Q2 showed only "secs" of the ring, the lobby "COOLEST")');
/* RUNS the page's own show() and toTop() with a page scrolled 120px down, a sticky header that would cover it, and an
   iPhone that may refuse scrollTo's options form. */
function makeScreens(opts) {
  opts = opts || {};
  var els = {}, calls = [], y = opts.y == null ? 120 : opts.y;
  function mk(id) { var cls = { hidden: 1 }; return { id: id, tagName: 'DIV', kids: [], contains: function (n) { return this.kids.indexOf(n) >= 0; },
    classList: { toggle: function (c, on) { if (on) cls[c] = 1; else delete cls[c]; }, contains: function (c) { return !!cls[c]; } } }; }
  function $(id) { return els[id] || (els[id] = mk(id)); }
  var VIEWS = ['vNoRoom', 'vJoin', 'vWait', 'vQ', 'vRes', 'vFinal', 'vPR', 'vDemoEnd', 'vCall'];
  /* opts.body: the real trivia page (Chrome on 5i, 7 Dec): html{overflow-x:clip} + body{overflow-x:hidden} at height:100% make the
     BODY the scroll box, so window.pageYOffset and the scrollingElement (html) stay 0 and window.scrollTo moves nothing.
     by is the body's own scrollTop; y stays the window's. */
  var by = opts.body ? (opts.by == null ? 120 : opts.by) : 0;
  if (opts.body) y = opts.y == null ? 0 : opts.y;
  var se = { get scrollTop() { return y; }, set scrollTop(n) { calls.push('html=' + n); y = n; } };
  var body = { tagName: 'BODY', get scrollTop() { return by; }, set scrollTop(n) { calls.push('body=' + n); by = n; } };
  var document = { activeElement: null, scrollingElement: se, documentElement: se, body: body };
  var window = { get pageYOffset() { return y; },
    scrollTo: function (a, b) { if (typeof a === 'object') { if (opts.oldSafari) throw new TypeError('not a number'); calls.push(JSON.stringify(a)); y = a.top; } else { calls.push(a + ',' + b); y = b; } } };
  var VPPhoneAd = null;
  eval((opts.code || (liftFrom(PLAY, 'toTop') + liftFrom(PLAY, 'show'))) + ';var shownView="";');
  return { show: show, $: $, calls: calls, doc: document, y: function () { return y; }, by: function () { return by; }, scroll: function (n) { y = n; }, scrollBody: function (n) { by = n; } };
}
var sc = makeScreens();
sc.show('vRes'); sc.scroll(120); var before = sc.calls.length; sc.show('vQ');
ok('the result of Q1 scrolled 120px, then Q2: the page is back at the top, at once (behavior instant, never smooth)', sc.y() === 0 && sc.calls.length === before + 1 && /"behavior":"instant"/.test(sc.calls[sc.calls.length - 1]), JSON.stringify(sc.calls));
ok('and Q2 is the only screen showing', !sc.$('vQ').classList.contains('hidden') && sc.$('vRes').classList.contains('hidden') && sc.$('vWait').classList.contains('hidden'));
var sj = makeScreens(); sj.show('vJoin'); sj.scroll(200); sj.show('vWait');
ok('the join screen Safari scrolled for its keyboard, then the lobby: the lobby starts at the top (the team name never cut to "COOLEST")', sj.y() === 0, sj.y());
sc.scroll(120); before = sc.calls.length; sc.show('vQ');
ok('the same screen painted again (a score, a tick) is left where the player scrolled it', sc.y() === 120 && sc.calls.length === before, JSON.stringify(sc.calls));
sc.show('vQ', true);
ok('a new question on the question screen (show("vQ", true)) goes back to the top too', sc.y() === 0);
var s0 = makeScreens({ y: 0 }); s0.show('vWait'); s0.show('vQ');
ok('a page already at the top is not scrolled at all (no needless scroll call)', s0.calls.length === 0, JSON.stringify(s0.calls));
var sf = makeScreens(); var box = { tagName: 'INPUT' }; sf.$('vJoin').kids.push(box); sf.doc.activeElement = box; sf.show('vJoin');
ok('never while someone is typing in a box on the screen being shown', sf.y() === 120 && sf.calls.length === 0, JSON.stringify(sf.calls));
var sh = makeScreens(); var box2 = { tagName: 'INPUT' }; sh.$('vJoin').kids.push(box2); sh.doc.activeElement = box2; sh.show('vJoin'); sh.show('vWait');
ok('a box left focused on the join screen does not hold the lobby down', sh.y() === 0, sh.y());
var so = makeScreens({ oldSafari: true }); so.show('vRes'); so.show('vQ');
ok('an older iPhone that refuses scrollTo({...}) still goes to the top (scrollTo(0,0))', so.y() === 0 && so.calls.join() === '0,0', JSON.stringify(so.calls));
print('THE BODY IS THE SCROLL BOX on the real page (Chrome on trial-merge 5i, Mon 7 Dec 2026: body 120 on Q1 stayed 120 on the result and Q2)');
var sb = makeScreens({ body: true, by: 0 }); sb.show('vQ'); var sbSeen = [sb.by()];
sb.scrollBody(120); sb.show('vRes'); sbSeen.push(sb.by()); sb.scrollBody(120); sb.show('vQ', true); sbSeen.push(sb.by());
ok('the body scrolled 120px on Q1, then the result, then Q2 (window and html at 0 all along): the body is at 0 on each', sbSeen.join() === '0,0,0' && sb.y() === 0, sbSeen.join() + ' ' + JSON.stringify(sb.calls));
ok('and the body is put back at once (scrollTop=0 straight away, never a smooth scroll of the body)', sb.calls.filter(function (c) { return c === 'body=0'; }).length === 2 && !/smooth/.test(sb.calls.join()), JSON.stringify(sb.calls));
var sbw = makeScreens({ body: true, y: 0, by: 0 }); sbw.show('vRes'); sbw.scroll(120); sbw.show('vQ');
ok('only the window scrolled (a browser where the window is the scroller): still back at the top, the body never touched', sbw.y() === 0 && sbw.by() === 0 && sbw.calls.indexOf('body=0') < 0, JSON.stringify(sbw.calls));
var sbf = makeScreens({ body: true }); var box3 = { tagName: 'INPUT' }; sbf.$('vJoin').kids.push(box3); sbf.doc.activeElement = box3; sbf.show('vJoin');
ok('the body scrolled but someone is typing in a box on the screen being shown: the body is left alone', sbf.by() === 120 && sbf.calls.length === 0, JSON.stringify(sbf.calls));
var sb0 = makeScreens({ body: true, by: 0 }); sb0.show('vWait'); sb0.show('vQ'); sb0.show('vRes');
ok('nothing scrolled anywhere (window, html and body at 0): no call at all', sb0.calls.length === 0, JSON.stringify(sb0.calls));
var oldToTop = 'function toTop(which){ try{ var a=document.activeElement, v=$(which); if(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName||"") && v && v.contains && v.contains(a)) return; ' +
  'var se=document.scrollingElement||document.documentElement; if(!((window.pageYOffset||0)>0 || (se && se.scrollTop>0))) return; ' +
  'try{ window.scrollTo({ top:0, left:0, behavior:"instant" }); }catch(e){ window.scrollTo(0,0); } if((window.pageYOffset||0)>0) window.scrollTo(0,0); }catch(e){} }';
var sbo = makeScreens({ body: true, code: oldToTop + liftFrom(PLAY, 'show') }); sbo.show('vQ'); sbo.scrollBody(120); sbo.show('vRes'); var sboSeen = [sbo.by()]; sbo.show('vQ', true); sboSeen.push(sbo.by());
ok('this check can fail: the 5i toTop() (window and html only) leaves the body at 120 on the result and Q2, as Chrome saw', sboSeen.join() === '120,120' && sbo.calls.length === 0, sboSeen.join() + ' ' + JSON.stringify(sbo.calls));
/* renderQuestion tells show() whether the question is new: run it with stand-ins and read what it asked for. */
var rqShow = [], rqP = { colour: true };
var rqStub = function () { var cls = {}; return { textContent: '', innerHTML: '', style: {}, className: '', appendChild: function () {}, setAttribute: function () {}, removeAttribute: function () {}, addEventListener: function () {},
  classList: { add: function (c) { cls[c] = 1; }, remove: function (c) { delete cls[c]; }, toggle: function () {}, contains: function (c) { return !!cls[c]; } } }; };
var rq = new Function('P', '$', 'el', 'esc', 'LETTERS', 'stopCd', 'useGame', 'show', 'loadAns', 'paintPicked', 'tickCd', 'setInterval', 'document', 'phoneQClass', 'phoneAnsClass', 'answer',
  liftFrom(PLAY, 'renderQuestion') + '; return renderQuestion;')(rqP, function () { return rqStub(); }, function () { return rqStub(); }, String, ['A', 'B', 'C', 'D'], function () {}, function () {},
  function (w, f) { rqShow.push(w + ':' + f); }, function () { return null; }, function () {}, function () {}, function () { return 0; }, { createElement: function () { return rqStub(); } },
  function () { return 'pq-text'; }, function () { return ''; }, function () {});
rq({ qseq: 1, options: ['a', 'b'], endsAt: 9e12 }); rq({ qseq: 1, options: ['a', 'b'], endsAt: 9e12 }); rq({ qseq: 2, options: ['a', 'b'], endsAt: 9e12 });
ok('renderQuestion: Q1 is new (top), Q1 painted again is not (left alone), Q2 straight after is new (top)', rqShow.join() === 'vQ:true,vQ:false,vQ:true', rqShow.join());
ok('the trivia phone is the visible height (100dvh) like the bingo and musical phones, so a short question leaves nothing to scroll', /\.app\{min-height:100vh;min-height:100dvh\}/.test(PLAY));

print('');
print(bad ? (bad + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
