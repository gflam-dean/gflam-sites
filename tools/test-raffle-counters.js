/* THE RAFFLE'S PRIZE COUNTERS SAY WHAT THIS RAFFLE HAS DRAWN (real night, Your Local, 30 Nov 2026).

   Before raffle 1's first draw, with only "Meat Tray" picked, the console said "1 won, 1 left" and the TV
   "Prize 2 of 2"; after that one draw, "2 won, 0 left" beside "1 draw". The cause: the console keeps
   tonight's prize list in this browser so a reload can carry on. When the raffle that list belonged to had
   already finished (ended on the server, or never started), the reload still brought back HOW FAR THROUGH it
   was (prizeIdx), so a prize won in a finished raffle counted as won in the new one. Only the counters were
   wrong: the next prize drawn was Meat Tray either way, and nothing here touches the draw or the record.

   The expected values (prizes = the list, idx = prizes already won in THIS raffle):
     one prize, before the draw      host "1 prize. First: Meat Tray"      TV no "Prize n of m" (one prize)
     one prize, after the draw       host "1 won, 0 left."
     two prizes, before any draw     host "2 prizes. First: ..."           TV "Prize 1 of 2"
     two prizes, after the first     host "1 won, 1 left. Next: ..."       TV "Prize 2 of 2" on the next draw
     two prizes, after the second    host "2 won, 0 left."
     "Start a new raffle"            counters back to the first row, whatever the last raffle reached
     a reload while the raffle is still RUNNING keeps its place (the control: that is what the stash is for)

   Every check RUNS the shipped functions, lifted out of the page by name, against a fake page.

   Run:  jsc tools/test-raffle-counters.js
         jsc tools/test-raffle-counters.js -- /path/to/other/host.html   (to prove it goes red)
*/
var PAGE = (typeof arguments !== 'undefined' && arguments.length) ? arguments[0] : 'venueplay/app/raffle/host.html';
var H = readFile(PAGE);
if (!H || H.length < 5000) throw new Error('could not read ' + PAGE);

var PASS = 0, FAIL = 0;
function check(name, cond, saw) {
  if (cond) { PASS++; print('  ok   ' + name); }
  else { FAIL++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + JSON.stringify(saw) : '')); }
}
function lift(name) {
  var i = H.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' in ' + PAGE + ': a test that cannot find its subject cannot fail');
  var d = 0, k = H.indexOf('{', i);
  do { if (H[k] === '{') d++; else if (H[k] === '}') d--; k++; } while (d > 0 && k < H.length);
  return H.slice(i, k) + '\n';
}
function section(t) { print(''); print(t); }

/* ---------------- a fake page ---------------- */
function Cls() { this.s = {}; }
Cls.prototype.add = function (c) { this.s[c] = 1; };
Cls.prototype.remove = function (c) { delete this.s[c]; };
Cls.prototype.contains = function (c) { return !!this.s[c]; };
Cls.prototype.toggle = function (c, on) { if (on === undefined) on = !this.s[c]; if (on) this.s[c] = 1; else delete this.s[c]; };
function El(id) { this.id = id; this.value = ''; this.checked = false; this.textContent = ''; this.innerHTML = ''; this.classList = new Cls(); this.style = {}; }
var els = {};
function $(id) { if (!els[id]) els[id] = new El(id); return els[id]; }
function show(id, on) { $(id).classList.toggle('hidden', !on); }
var store = {};
var localStorage = { getItem: function (k) { return store.hasOwnProperty(k) ? store[k] : null; },
                     setItem: function (k, v) { store[k] = String(v); }, removeItem: function (k) { delete store[k]; } };
var snapshot = null;   // what the Worker's /snapshot answers
function fetch(url) { return Promise.resolve({ ok: !!snapshot, json: function () { return Promise.resolve(snapshot); } }); }
var VP_GAME_API = 'https://game.example';

var sent = [];
function send(o) { sent.push(o); }
function renderPrizeList() {} function renderRafflePick() {} function renderRange() {} function renderResults() {}
function hostStatus() {} function revealServer() {} function readInputs() {} function raffleSig() { return 'sig'; }
function clearTimers() {} function clearHostErrorIf() {} function drawBtnIdle() {} function sendIdle() {}
function apiPost() { return Promise.resolve({}); }
function dollarsText(c) { return String(c / 100); }
function money(n) { return '$' + n; }
function esc(s) { return String(s); }
function styleKey() { return 'ticket'; } function raffleTitle() { return ''; } function drawSecsNow() { return 9; }
var G = { venueId: 'v1', sessionId: '', gameId: '', prizes: [], prizeIdx: 0, raffles: [], raffleId: '', results: [],
          drawn: {}, jackOn: false, jackAmt: 0, round: null, lastWin: null, claimUnsaved: null };
$('winnerCard'); $('claimBtn');

var mAge = /var RAFFLE_SAVE_MAX_AGE=[^;]+;/.exec(H); if (!mAge) throw new Error('cannot find RAFFLE_SAVE_MAX_AGE in ' + PAGE); eval(mAge[0]);
eval(lift('raffleKey')); eval(lift('saveRaffle')); eval(lift('restorePrizes')); eval(lift('clearRaffle')); eval(lift('restoreRaffle'));
eval(lift('drawingPrize')); eval(lift('lower')); eval(lift('prizesLeft')); eval(lift('renderFoldSums'));
eval(lift('advancePrize')); eval(lift('newRaffleNow')); eval(lift('addLookFields'));

function hostSays() { renderFoldSums(1); return $('prizesSum').textContent; }
/* What the TV is told for the next draw: "Prize n of m" is painted only when prizeOf > 1 (vp-drawstyle.js). */
function tvSays() { var m = addLookFields({ t: 'drawing' }); return (m.prizeOf > 1 && m.prizeNo > 0) ? ('Prize ' + m.prizeNo + ' of ' + m.prizeOf) : ''; }
function freshPage() { G.prizes = []; G.prizeIdx = 0; G.sessionId = ''; G.gameId = ''; G.results = []; G.lastWin = null; $('rfPrize').value = ''; sent = []; }
function pick(label) { G.prizes.push(label); saveRaffle(); }   // addPrize's own effect on the list (its draw-free part)
function drawAndClaim() { G.lastWin = { prize: G.prizes[G.prizeIdx] }; advancePrize(); }
function stash(o) { store[raffleKey()] = JSON.stringify(o); }

/* jsc runs promise jobs at the end of the script; chain the scenarios so each runs after the last settles. */
var steps = [];
function step(fn) { steps.push(fn); }
function runSteps(i) { if (i >= steps.length) { finish(); return; } Promise.resolve().then(function () { return steps[i](); }).then(function () { runSteps(i + 1); }, function (e) { check('scenario ' + (i + 1) + ' ran: ' + e, false); runSteps(i + 1); }); }

section('1. One prize: before and after its draw');
step(function () {
  freshPage(); store = {}; pick('Meat Tray');
  check('before the draw the host reads "1 prize. First: Meat Tray"', hostSays() === '1 prize. First: Meat Tray', hostSays());
  check('and the TV has no "Prize n of m" (there is one prize)', tvSays() === '', tvSays());
  drawAndClaim();
  check('after its draw: "1 won, 0 left."', hostSays() === '1 won, 0 left.', hostSays());
});

step(function () {
  print(''); print('2. THE FAULT: the last raffle finished, the page reloads, the host picks Meat Tray');
  freshPage(); store = {};
  stash({ v: 2, ts: Date.now(), sessionId: 'old-sess', prizes: ['Steak Pack'], prizeIdx: 1, raffleId: '' });
  snapshot = { status: 'finished', session_id: 'old-sess', game: { format: 'raffle' } };
  return restoreRaffle().then(function () {
    check('the finished raffle\'s won prize is not brought back as won', G.prizeIdx === 0, { prizes: G.prizes, idx: G.prizeIdx });
    pick('Meat Tray');
    check('before the first draw the host reads "1 prize. First: Meat Tray" (Monday: "1 won, 1 left")', hostSays() === '1 prize. First: Meat Tray', hostSays());
    check('the TV has no "Prize 2 of 2" (Monday: it said Prize 2 of 2)', tvSays() === '', tvSays());
    check('the prize drawn next is still Meat Tray', drawingPrize() === 'Meat Tray', drawingPrize());
    drawAndClaim();
    check('after one draw: "1 won, 0 left." (Monday: "2 won, 0 left")', hostSays() === '1 won, 0 left.', hostSays());
  });
});

step(function () {
  print(''); print('3. A finished raffle with prizes still to come brings those back, from prize 1');
  freshPage(); store = {};
  stash({ v: 2, ts: Date.now(), sessionId: 'old-sess', prizes: ['Steak Pack', 'Meat Tray', 'Bottle of Whisky'], prizeIdx: 1, raffleId: '' });
  snapshot = { status: 'finished', session_id: 'old-sess', game: { format: 'raffle' } };
  return restoreRaffle().then(function () {
    check('the two still to come are tonight\'s list, the won one is not', JSON.stringify(G.prizes) === '["Meat Tray","Bottle of Whisky"]' && G.prizeIdx === 0, { prizes: G.prizes, idx: G.prizeIdx });
    check('host: "2 prizes. First: Meat Tray"', hostSays() === '2 prizes. First: Meat Tray', hostSays());
    check('TV on the first draw: "Prize 1 of 2"', tvSays() === 'Prize 1 of 2', tvSays());
    check('the prize drawn next is Meat Tray, as it was before this fix', drawingPrize() === 'Meat Tray', drawingPrize());
    drawAndClaim();
    check('after the first: "1 won, 1 left. Next: Bottle of Whisky"', hostSays() === '1 won, 1 left. Next: Bottle of Whisky', hostSays());
    check('TV on the second draw: "Prize 2 of 2"', tvSays() === 'Prize 2 of 2', tvSays());
    drawAndClaim();
    check('after the second: "2 won, 0 left."', hostSays() === '2 won, 0 left.', hostSays());
  });
});

step(function () {
  print(''); print('4. Saved before a draw (no session yet): the list comes back as it was');
  freshPage(); store = {};
  stash({ v: 2, ts: Date.now(), sessionId: '', prizes: ['Meat Tray', 'Voucher'], prizeIdx: 0, raffleId: '' });
  return restoreRaffle().then(function () {
    check('both prizes back, nothing counted as won', JSON.stringify(G.prizes) === '["Meat Tray","Voucher"]' && G.prizeIdx === 0 && hostSays() === '2 prizes. First: Meat Tray', { p: G.prizes, i: G.prizeIdx, s: hostSays() });
    freshPage(); store = {};
    stash({ v: 2, ts: Date.now(), sessionId: '', prizes: ['Steak Pack', 'Meat Tray'], prizeIdx: 1, raffleId: '' });   // a session already let go of (End game, sign-out)
    return restoreRaffle();
  }).then(function () {
    check('a list saved with no session never counts a prize as won: "1 prize. First: Meat Tray"', G.prizeIdx === 0 && hostSays() === '1 prize. First: Meat Tray', { p: G.prizes, i: G.prizeIdx, s: hostSays() });
  });
});

step(function () {
  print(''); print('5. CONTROL: a reload while the raffle is still RUNNING keeps its place');
  freshPage(); store = {};
  stash({ v: 2, ts: Date.now(), sessionId: 'live-sess', prizes: ['Meat Tray', 'Bottle of Whisky'], prizeIdx: 1, raffleId: '' });
  snapshot = { status: 'running', session_id: 'live-sess', game: { format: 'raffle', game_id: 'g9', all_tickets: [43], results: [{ seq: 1, ticket: 43, prize_text: 'Meat Tray', outcome: 'claimed' }], last_seq: 1, last_tickets: [43] } };
  return restoreRaffle().then(function () {
    check('the running raffle carries on: "1 won, 1 left. Next: Bottle of Whisky"', G.prizeIdx === 1 && hostSays() === '1 won, 1 left. Next: Bottle of Whisky', { i: G.prizeIdx, s: hostSays() });
    check('and the TV says "Prize 2 of 2" for its next draw', tvSays() === 'Prize 2 of 2', tvSays());
  });
});

step(function () {
  print(''); print('6. "Start a new raffle" straight after raffle 1: the counters start again');
  freshPage(); store = {}; pick('Meat Tray'); drawAndClaim();
  check('raffle 1 ends on "1 won, 0 left."', hostSays() === '1 won, 0 left.', hostSays());
  newRaffleNow();
  check('the new raffle starts with no prizes ("None yet")', hostSays() === 'None yet', hostSays());
  check('and nothing is left in this browser to bring raffle 1 back', !store.hasOwnProperty(raffleKey()), store);
  pick('Bottle of Whisky');
  check('raffle 2 before its draw: "1 prize. First: Bottle of Whisky"', hostSays() === '1 prize. First: Bottle of Whisky', hostSays());
  check('and the TV has no "Prize n of m"', tvSays() === '', tvSays());
  drawAndClaim();
  check('raffle 2 after its draw: "1 won, 0 left."', hostSays() === '1 won, 0 left.', hostSays());
});

step(function () {
  print(''); print('7. Saved while running, the page reloads after End game elsewhere: every prize had been won');
  freshPage(); store = {};
  stash({ v: 2, ts: Date.now(), sessionId: 'old-sess', prizes: ['Meat Tray', 'Bottle of Whisky'], prizeIdx: 2, raffleId: '' });
  snapshot = null;   // the snapshot is gone
  return restoreRaffle().then(function () {
    check('nothing from the finished raffle is counted: "None yet"', G.prizes.length === 0 && G.prizeIdx === 0 && hostSays() === 'None yet', { p: G.prizes, i: G.prizeIdx, s: hostSays() });
    pick('Meat Tray');
    check('then the first prize picked reads "1 prize. First: Meat Tray"', hostSays() === '1 prize. First: Meat Tray', hostSays());
  });
});

function finish() {
  print('');
  if (FAIL) { print((PASS) + ' of ' + (PASS + FAIL) + ' checks passed'); throw new Error(FAIL + ' check(s) failed'); }
  print('ALL ' + PASS + ' CHECKS PASSED');
}
runSteps(0);
