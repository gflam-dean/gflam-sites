/* "FIRST GAME IN 60 SECONDS", CHANGE 4: THE DEMO STARTS WITH NOBODY JOINED (INBOX 850, 26 Nov 2026), RUN.

   /app/trivia/host.html?demo=auto&n=1 used to wait in the lobby for a phone (joined >= 1): a new venue that had the TV up but
   had not scanned or typed anything yet saw a lobby and nothing else. Now, in the demo only:

     - one player expected and nobody joined: after a 6 second "watch" hold the round starts by itself, so the TV shows
       question 1 on its own; a phone that joins later still plays (the normal rules take over the moment it is in);
     - nobody joined and nobody answering: each question is shown for 10 seconds, not 30, so five questions are not four
       minutes of nothing. The moment a player is in, the normal 30 seconds or everyone answered rule applies again.

   NOTHING CHANGES FOR A REAL CONSOLE. The loop that does this (demoStep) is only started when the address says
   ?demo=auto (and the demo helper loaded); a console opened without it, or as the host demo (?demo=host), never runs it,
   and a lobby with nobody in still waits for the host. This runs the real demoStep with the console's own pieces faked.

   Run from the repo root:  jsc tools/test-first60-850-4-watch.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + JSON.stringify(saw) : '')); } }
var window = { location: { origin: 'https://venueplay.com.au', hash: '', pathname: '/app/trivia/host.html', search: '?demo=auto&n=1' }, history: null };
load('venueplay/app/vp-demo.js');
var D = window.VPDemo, HOST = readFile('venueplay/app/trivia/host.html'), TRYP = readFile('venueplay/app/try.html');

print('1. The two rules, on their own');
check('VPDemo.watchStart and watchReveal exist', typeof D.watchStart === 'function' && typeof D.watchReveal === 'function');
if (typeof D.watchStart !== 'function') throw new Error('first game in 60s change 4: the watch rules do not exist yet');
check('the hold is 6 seconds and the nobody-here question is 10 seconds', D.WATCH_START_MS === 6000 && D.WATCH_QUESTION_MS === 10000, [D.WATCH_START_MS, D.WATCH_QUESTION_MS]);
check('one expected, nobody in, 5.9 s in the lobby: still holding', D.watchStart(5900, 0, 1) === false);
check('one expected, nobody in, 6 s: start', D.watchStart(6000, 0, 1) === true);
check('one expected, a player in: not the watch rule (the normal rule starts it)', D.watchStart(9000, 1, 1) === false);
check('three expected, nobody in, a long time: never starts by itself (the host demo and bigger rooms wait for people)', D.watchStart(60000, 0, 3) === false && D.watchStart(60000, 0, 10) === false);
check('junk is not a start: NaN time, no player count', D.watchStart(NaN, 0, 1) === false && D.watchStart(7000, 0, undefined) === false && D.watchStart(7000, 0, 0) === false);
check('a question with nobody in: reveal at 10 s, not before', D.watchReveal(9900, 0, 1) === false && D.watchReveal(10000, 0, 1) === true);
check('a question with a player in: never the watch rule (30 s or all answered, as before)', D.watchReveal(60000, 1, 1) === false && D.watchReveal(60000, 3, 3) === false);
check('three expected and nobody in: the 10 s still applies (nobody is watching)', D.watchReveal(10000, 0, 3) === true);
check('the hold can be longer: 20 s on a phone route (hold given), still 6 s with none', D.watchStart(6000, 0, 1, 20000) === false && D.watchStart(19900, 0, 1, 20000) === false && D.watchStart(20000, 0, 1, 20000) === true && D.watchStart(6000, 0, 1) === true);
check('holdMs reads &hold= in seconds, only 6 to 30 honoured, else 6 s', D.holdMs('?demo=auto&n=1&hold=20') === 20000 && D.holdMs('?demo=auto&n=1') === 6000 && D.holdMs('?hold=2') === 6000 && D.holdMs('?hold=99') === 6000 && D.holdMs('?hold=abc') === 6000 && D.holdMs('?hold=30') === 30000 && D.holdMs('?hold=6') === 6000);
check('the phone routes ask for 20 s and the laptop route does not: try.html adds &hold only when the player is on this screen', D.WATCH_PHONE_S === 20 && /"&hold="\+VPDemo\.WATCH_PHONE_S/.test(TRYP) && /p\.player \? "&hold="/.test(TRYP));
check('the normal rules did not move: 30 s, up to 10, reveal when all answered', D.SECONDS === 30 && D.MAX === 10 && D.shouldReveal(20, 0, 1, 1) === false && D.shouldReveal(20, 1, 1, 1) === true);

print('');
print('2. The console\'s own loop, run');
var m = /function demoStep\(\)\{[\s\S]*?\n  \}\n  function demoDrive/.exec(HOST);
check('demoStep found in host.html', !!m);
var body = m[0].replace(/\n  function demoDrive$/, '');
function run(o) {   // o: status, joined, since, n -> what the loop did
  var calls = [], clock = 1000000;
  var G = { status: o.status, busy: false, questionCount: 5, lobbyN: 0, qtotal: 5, current: { qi: 1 }, board: [] };
  var _demo = { last: o.status, at: clock - o.since, start: !!o.start, told: false, closed: false, opened: true };
  var stubs = { G: G, _demo: _demo, DEMO_N: o.n, DEMO_HOLD: o.hold || 6000, VPDemo: D, Date: { now: function () { return clock; } },
    playerCount: function () { return o.joined; }, answeredCount: function () { return o.answered || 0; }, remainingSecs: function () { return o.left == null ? 30 : o.left; },
    demoSay: function () {}, $: function () { return null; },
    startRound: function () { calls.push('start'); }, openLobby: function () { calls.push('open'); }, firstQuestion: function () { calls.push('first'); },
    reveal: function () { calls.push('reveal'); }, nextQuestion: function () { calls.push('next'); }, finish: function () { calls.push('finish'); }, closeNight: function () { calls.push('close'); } };
  var names = Object.keys(stubs);
  new Function(names.join(','), body + '; demoStep();').apply(null, names.map(function (k) { return stubs[k]; }));
  return calls.join(',');
}
check('lobby, one expected, nobody in, 3 s: waits', run({ status: 'lobby', joined: 0, since: 3000, n: 1 }) === '');
check('lobby, one expected, nobody in, 6 s: starts the round on its own', run({ status: 'lobby', joined: 0, since: 6000, n: 1 }) === 'start');
check('lobby, one expected, nobody in, phone route (20 s hold): still waiting at 6 s and 19 s, starts at 20 s', run({ status: 'lobby', joined: 0, since: 6000, n: 1, hold: 20000 }) === '' && run({ status: 'lobby', joined: 0, since: 19000, n: 1, hold: 20000 }) === '' && run({ status: 'lobby', joined: 0, since: 20000, n: 1, hold: 20000 }) === 'start');
check('...and a phone that joins during the hold starts it at once', run({ status: 'lobby', joined: 1, since: 8000, n: 1, hold: 20000 }) === 'start');
check('lobby, one expected, a phone is in: starts at once, as before', run({ status: 'lobby', joined: 1, since: 100, n: 1 }) === 'start');
check('lobby, three expected, one in, no "start now": waits, as before', run({ status: 'lobby', joined: 1, since: 60000, n: 3 }) === '');
check('lobby, three expected, one in, "start now" tapped: starts, as before', run({ status: 'lobby', joined: 1, since: 100, n: 3, start: true }) === 'start');
check('lobby, three expected, nobody in, a minute: waits (only a one-player demo starts alone)', run({ status: 'lobby', joined: 0, since: 60000, n: 3 }) === '');
check('question, nobody in, 5 s: waits', run({ status: 'question', joined: 0, since: 5000, n: 1, left: 25 }) === '');
check('question, nobody in, 10 s: the answer goes up', run({ status: 'question', joined: 0, since: 10000, n: 1, left: 20 }) === 'reveal');
check('question, a phone joined late and has not answered, 12 s in: waits for it (30 s rule)', run({ status: 'question', joined: 1, since: 12000, n: 1, left: 18, answered: 0 }) === '');
check('question, that phone answered: the answer goes up at once', run({ status: 'question', joined: 1, since: 12000, n: 1, left: 18, answered: 1 }) === 'reveal');
check('question, the 30 s are up: reveal, as before', run({ status: 'question', joined: 1, since: 30000, n: 1, left: 0 }) === 'reveal');
check('ready: the first question after 3 s, as before', run({ status: 'ready', joined: 0, since: 3000, n: 1 }) === 'first' && run({ status: 'ready', joined: 0, since: 1000, n: 1 }) === '');

print('');
print('3. A real console never runs it');
check('demoDrive (which starts the loop) is only called when DEMO is "auto" and a same-origin page frames the console', /if\(DEMO==="auto" && demoFramed\(\)\) demoDrive\(\);/.test(HOST) && (HOST.match(/demoDrive\(\)/g) || []).length === 2, (HOST.match(/demoDrive\(\)/g) || []).length);
check('DEMO is only set by ?demo=auto or ?demo=host in the address', /var DEMO=\(function\(\)\{ var m=\/\[\?&\]demo=\(auto\|host\)\(&\|\$\)\/\.exec\(window\.location\.search\|\|""\); return \(m && window\.VPDemo\) \? m\[1\] : ""; \}\)\(\);/.test(HOST));
check('the console reads its hold from its own address (DEMO_HOLD), 6 s by default', /var DEMO_HOLD=window\.VPDemo \? VPDemo\.holdMs\(window\.location\.search\|\|""\) : 6000;/.test(HOST) && /VPDemo\.watchStart\(since, joined, DEMO_N, DEMO_HOLD\)/.test(HOST));
check('the watch rules are called from demoStep only, nowhere else in the console', (HOST.match(/VPDemo\.watch(Start|Reveal)\(/g) || []).length === 2 && body.indexOf('VPDemo.watchStart(') > 0 && body.indexOf('VPDemo.watchReveal(') > 0);
check('startRound itself is unchanged: it still needs a category and still opens its own session', /function startRound\(\)\{[\s\S]*?if\(!G\.setId\)\{ hostError\("Pick a category first"\); return; \}/.test(HOST));
check('a console with no ?demo= keeps its Start round button as the only way to start (no timer outside the demo)', !/setTimeout\([^)]*startRound/.test(HOST) && !/setInterval\([^)]*startRound/.test(HOST));
print('');
print('4. Typed straight into the address bar, it is not a demo that runs itself (review S1)');
var fm = /function demoFramed\(\)\{[^\n]*\}\n/.exec(HOST);
check('demoFramed found in host.html', !!fm);
function framed(win) { return new Function('window', fm[0] + '; return demoFramed();')(win); }
var topWin = { location: { origin: 'https://venueplay.com.au' } }; topWin.parent = topWin;
check('the console as the top page (typed in the address bar): not framed, so it does not run itself', framed(topWin) === false);
check('framed by a page of the same site (try.html, the quick demo): runs itself', framed({ location: { origin: 'https://venueplay.com.au' }, parent: { location: { origin: 'https://venueplay.com.au' } } }) === true);
check('framed by another site (the parent\'s address cannot be read, or differs): does not run itself',
  framed({ location: { origin: 'https://venueplay.com.au' }, parent: { get location() { throw new Error('cross-origin'); } } }) === false &&
  framed({ location: { origin: 'https://venueplay.com.au' }, parent: { location: { origin: 'https://example.com' } } }) === false);
check('no em dash in the new words', !/—/.test(readFile('venueplay/app/vp-demo.js')));

if (bad) throw new Error('first game in 60s change 4: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
