/* ERICA HOTEL, LIVE DEMO 17 DEC 2026 (Dean: "End game wasn't working when he held it down and pressing play went back to
   the Home Screen"; "How many rounds to questions ... where's it gone for Erica").

   1. End game in the menu is a plain button once nothing is live (the winners up after End round, a round's board), yet it
      still reads "Press and hold". A touch held past the long-press time gets no click on Chrome for Android (and may not
      on iOS), so the old button, which waited for that click, did nothing. It now acts on the release.
   2. While End game failed, the console stayed on the winners (status "ended"), where the setup ("Questions this round",
      Advanced settings) is hidden. End game from there puts the console back at setup.
   3. "<- Play" right under End game left the console for the /app home screen in one tap mid-game. It asks first now.

   RUNS the real /app/vp-presshold.js with fake timers and a fake button, and the real playLinkTap and endGameToAds lifted
   out of venueplay/app/trivia/host.html. Run from the repo root:  jsc tools/test-trivia-erica-17dec.js
*/
var HOST = readFile('venueplay/app/trivia/host.html');
var HOLD = readFile('venueplay/app/vp-presshold.js');
var ran = 0, bad = 0;
function show(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (extra !== undefined && !c ? '   -> ' + JSON.stringify(extra) : '')); if (!c) bad++; }
function lift(name) {
  var i = HOST.indexOf('function ' + name + '(');
  if (i < 0) return null;
  var d = 0, k = HOST.indexOf('{', i);
  do { if (HOST[k] === '{') d++; else if (HOST[k] === '}') d--; k++; } while (d > 0 && k < HOST.length);
  return HOST.slice(i, k) + '\n';
}

/* fake button and clock */
function Btn() { this.listeners = {}; this.children = []; this.classList = { s: {}, add: function (c) { this.s[c] = 1; }, contains: function (c) { return !!this.s[c]; } }; this.style = {}; this._t = ''; this.isConnected = true; }
Btn.prototype.addEventListener = function (t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); };
Btn.prototype.fire = function (t, ev) { ev = ev || {}; ev.preventDefault = ev.preventDefault || function () {}; (this.listeners[t] || []).slice().forEach(function (f) { f(ev); }); };
Btn.prototype.querySelector = function () { return null; };
Btn.prototype.getBoundingClientRect = function () { return { left: 0, right: 200, top: 0, bottom: 60 }; };
var NOW = 1000, TIMERS = [], TID = 0;
function st(f, ms) { TID++; TIMERS.push({ id: TID, at: NOW + (ms || 0), f: f, every: 0 }); return TID; }
function si(f, ms) { TID++; TIMERS.push({ id: TID, at: NOW + ms, f: f, every: ms }); return TID; }
function clr(id) { TIMERS = TIMERS.filter(function (t) { return t.id !== id; }); }
function advance(ms) { var end = NOW + ms; for (;;) { var d = TIMERS.filter(function (t) { return t.at <= end; }).sort(function (a, b) { return a.at - b.at; })[0]; if (!d) break; NOW = d.at; if (d.every) d.at += d.every; else clr(d.id); d.f(); } NOW = end; }
var WIN = { document: { hidden: false, addEventListener: function () {} }, addEventListener: function () {} };
(new Function('window', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date', HOLD))(WIN, st, si, clr, clr, { now: function () { return NOW; } });
var PH = WIN.VPPressHold;
function mk(holding) {
  var b = new Btn(), log = { done: 0, ask: 0 };
  PH.attach(b, { label: 'End game', holding: holding, done: function () { log.done++; }, ask: function () { log.ask++; } });
  return { b: b, log: log };
}
var notLive = function () { return false; }, live = function () { return true; };

print('\n1. End game with nothing live, pressed and HELD on a touch screen (no click after a long press)');
var A = mk(notLive);
A.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(1600); A.b.fire('pointerup', { clientX: 10, clientY: 10 }); advance(400);
show('held 1.6 s and let go, no click follows (Chrome on Android): End game still ends the game', A.log.done === 1 && A.log.ask === 0, A.log);
var B = mk(notLive);
B.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(800); B.b.fire('pointerup'); B.b.fire('click', { detail: 1 }); advance(400);
show('held 0.8 s and a click does follow: it ends once, never twice', B.log.done === 1 && B.log.ask === 0, B.log);
var C = mk(notLive);
C.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(150); C.b.fire('pointerup'); C.b.fire('click', { detail: 1 }); advance(400);
show('a quick tap still ends it once, on its click', C.log.done === 1, C.log);
var D = mk(notLive);
D.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(900); D.b.fire('pointermove', { clientX: 400, clientY: 300 }); D.b.fire('pointerup'); advance(400);
show('held, then the finger slides off the button before letting go: nothing ends', D.log.done === 0, D.log);
var E = mk(notLive);
E.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(900); E.b.fire('pointercancel'); E.b.fire('pointerup'); advance(400);
show('the browser takes the touch (pointercancel): nothing ends', E.log.done === 0, E.log);
var E2 = mk(notLive);
E2.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(900); E2.b.isConnected = false; E2.b.fire('pointerup'); advance(400);
show('the button left the page while held: nothing ends', E2.log.done === 0, E2.log);
var F = mk(live);
F.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(1000); F.b.fire('pointerup'); advance(400);
show('with a quiz running it is still a 1.5 s hold: let go at 1 s ends nothing', F.log.done === 0 && F.log.ask === 0, F.log);
var F2 = mk(live);
F2.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(1600); F2.b.fire('pointerup'); F2.b.fire('click', { detail: 1 }); advance(400);
show('with a quiz running a 1.5 s hold ends it once', F2.log.done === 1, F2.log);
var G0 = mk(notLive);
G0.b.fire('click', { detail: 0 });
show('a keyboard click with nothing live ends it at once, as before', G0.log.done === 1, G0.log);

print('\n2. End game from the winners (status "ended") puts the console back at setup, where "Questions this round" is');
var src = lift('endGameToAds');
show('endGameToAds is on the page', !!src);
if (src) {
  var G = { status: 'ended', board: [1], current: {}, gameId: 'g', podiumHoldT: 0, podiumHeld: true }, sent = [], rendered = 0;
  var f = new Function('G', 'endRound', 'clearTick', 'clearTimeout', 'stopFinale', 'clearTrivia', 'bcast', 'renderConsole', 'closeNight', src + 'return endGameToAds;')(
    G, function () { throw new Error('endRound on a night that is over'); }, function () {}, function () {}, function () {}, function () {},
    function (m) { sent.push(m.t); }, function () { rendered++; }, function () {});
  f();
  show('the console is back at setup and repainted, and the TV goes back to the ads', G.status === 'setup' && rendered === 1 && sent.indexOf('to_ads') >= 0, [G.status, rendered, sent]);
}
show('the setup block (Questions this round, Advanced settings) shows only at setup and in the lobby', /var live=\(G\.status!=="setup" && G\.status!=="lobby"\);[\s\S]{0,80}placeSettings\(live\);\s*\$\("setupBlock"\)\.classList\.toggle\("hidden", live\);/.test(HOST));
show('End game counts the winners as nothing live (a plain button there, so the fix in part 1 is what makes it work)', /function liveNow\(\)\{ return G\.status==="question" \|\| G\.status==="reveal" \|\| G\.status==="ready"; \}/.test(HOST));

print('\n3. "<- Play" in the menu asks before leaving a quiz that is on');
var pt = lift('playLinkTap');
show('playLinkTap is on the page', !!pt);
show('the menu\'s Play link is wired to it', /var pl=document\.querySelector\("#hostMenu \.vp-navlink"\);\s*if\(pl\) pl\.addEventListener\("click", function\(e\)\{ playLinkTap\(e, pl\); \}\);/.test(HOST));
show('the link is the same link, now "All games" in the menu head (Dean, 17 Dec 2026; was "Play" under End game)', /<a class="vp-navlink" href="\/app" title="Back to all games">&#8592; All games<\/a>/.test(HOST));
if (pt) {
  ['question', 'reveal', 'ready', 'ended', 'roundboard', 'handin'].forEach(function (s) {
    var G = { status: s }, asked = [], prevented = 0, went = null, LOC = { href: '' };
    var ok = true;
    var fn = new Function('G', 'vpAsk', 'closeMenu', 'location', pt + 'return playLinkTap;')(G,
      function (m, o) { asked.push([m, o]); return { then: function (cb) { cb(ok); } }; }, function () {}, LOC);
    fn({ preventDefault: function () { prevented++; } }, { getAttribute: function () { return '/app'; } });
    show('status ' + s + ': the tap is stopped and the host is asked (Leave / Stay); Leave goes home', prevented === 1 && asked.length === 1 && asked[0][1].yes === 'Leave' && asked[0][1].no === 'Stay' && LOC.href === '/app', [prevented, asked.length, LOC.href]);
    ok = false; LOC.href = ''; asked = []; prevented = 0;
    fn({ preventDefault: function () { prevented++; } }, { getAttribute: function () { return '/app'; } });
    show('status ' + s + ': Stay keeps the host on the console', prevented === 1 && LOC.href === '', LOC.href);
  });
  ['setup', 'lobby'].forEach(function (s) {
    var asked = 0, prevented = 0;
    var fn = new Function('G', 'vpAsk', 'closeMenu', 'location', pt + 'return playLinkTap;')({ status: s }, function () { asked++; return { then: function () {} }; }, function () {}, {});
    fn({ preventDefault: function () { prevented++; } }, { getAttribute: function () { return '/app'; } });
    show('status ' + s + ': a plain link, no question', asked === 0 && prevented === 0, [asked, prevented]);
  });
}

if (bad) { print('\n' + (ran - bad) + ' of ' + ran + ' checks pass'); throw new Error(bad + ' check(s) failed'); }
print('\nALL ' + ran + ' CHECKS PASSED');
