/* TRIVIA, THE FAULTS THE 14 OCT 2026 AUDIT FOUND BY PLAYING. Each one is RUN from the shipped file:
   the real function is lifted out of the page (or the real Worker is driven on the rig) and given
   stubs, never grepped for a word.

     1. the JOIN NOW card, the VenuePlay corner and the venue's logo sat over the wall (vp-fit keep-outs)
     2. a console reloaded mid-question had an empty Leaderboard panel; a healed phone showed
        "CORRECT! 0" and an old total; a re-joined phone said "NO ANSWER" for a question it answered
     3. a bingo phone's join counted as a trivia team; two teams with one name were indistinguishable
     4. lobby text, "You're back in" to a new joiner, YOUR OWN miscount, two identical theme chips,
        a paper score above the round quietly cut, "Not a trivia game" to a stranger, the podium
        dropped to the ads by "Start a new round", and paper carried into every later round

   Run: jsc tools/test-trivia-15-oct.js   (from the repo root) */
load('tools/rig-game-worker.js');   // the REAL Worker, network swapped for a fake PostgREST; gives show/ran/bad

function lift(text, name, label) {
  var i = text.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' in ' + label + ' - a test that cannot find its subject cannot fail');
  var d = 0, k = text.indexOf('{', i);
  do { if (text[k] === '{') d++; else if (text[k] === '}') d--; k++; } while (d > 0 && k < text.length);
  return text.slice(i, k) + '\n';
}
function liftAll(text, names, label) { return names.map(function (n) { return lift(text, n, label); }).join('\n'); }
async function flush() { for (var i = 0; i < 30; i++) await null; }

var FIT = readFile('venueplay/app/vp-fit.js');
var SCREEN = readFile('venueplay/app/trivia/screen.html');
var HOSTP = readFile('venueplay/app/trivia/host.html');
var DEMO = '';   // the console's try-it demo switch (?demo=), off: these are a real night's functions lifted out of the page
var PLAY = readFile('venueplay/app/trivia/play.html');
var BUILDER = readFile('venueplay/app/trivia/builder.html');

/* A tiny DOM: elements by id, made on first ask. */
function makeDom() {
  var els = {};
  function mk(id) {
    var cls = {};
    return { id: id, textContent: '', innerHTML: '', value: '', style: {}, hidden: false, checked: false, disabled: false,
      classList: { add: function (c) { cls[c] = 1; }, remove: function (c) { delete cls[c]; }, contains: function (c) { return !!cls[c]; },
                   toggle: function (c, on) { if (on === undefined) on = !cls[c]; if (on) cls[c] = 1; else delete cls[c]; } },
      appendChild: function () {}, addEventListener: function () {}, setAttribute: function () {}, removeAttribute: function () {}, getAttribute: function () { return null; } };
  }
  return { $: function (id) { return els[id] || (els[id] = mk(id)); }, els: els };
}

(async function () {

/* ======================================================================================= 1 */
print('\n== 1. nothing on the wall sits under the JOIN NOW card, the corner mark or the logo ==');
(function () {
  var w = {};
  eval(lift(FIT, 'solveFit', 'vp-fit.js'));
  // 1920x1080. The card: x 38-318, y 899-1042. The corner: x 1745-1874, y 38-102.
  var JOIN = { l: 38, t: 899, r: 318, b: 1042 }, CORNER = { l: 1745, t: 38, r: 1874, b: 102 };
  function hits(rects, fit) {
    var n = 0;
    rects.forEach(function (c) {
      var o = { l: 960 + fit.s * (c.l - 960), r: 960 + fit.s * (c.r - 960), t: 540 + fit.s * (c.t - 540) + fit.ty, b: 540 + fit.s * (c.b - 540) + fit.ty };
      [JOIN, CORNER].forEach(function (a) { if (o.l < a.r && o.r > a.l && o.t < a.b && o.b > a.t) n++; });
      if (o.t < 0 || o.b > 1080) n++;
    });
    return n;
  }
  // The reveal at 1920x1080 as measured on 14 Oct: the 5-row board ran to y 1010, columns 335-1585.
  var reveal = [{ l: 700, t: 90, r: 1220, b: 125 }, { l: 176, t: 160, r: 1745, b: 425 }, { l: 335, t: 470, r: 1585, b: 1010 }];
  ok0 = solveFit(reveal, [JOIN, CORNER], 1920, 1080, 960, 540, 1, 12, 15);
  show('the reveal board is moved and scaled clear of the card (it ran under it at 1920x1080)', hits(reveal, ok0) === 0, JSON.stringify(ok0));
  show('control: the same board with no keep-outs is left at full size', JSON.stringify(solveFit(reveal, [], 1920, 1080, 960, 540, 1, 12, 15)) === '{"s":1,"ty":0}');
  show('and it is not shrunk further than it needs to be (no smaller than 0.85)', ok0.s >= 0.85, String(ok0.s));
  // A two-line question at 1600x900-in-1920 terms: the wide line runs under the corner mark.
  var q = [{ l: 860, t: 20, r: 1060, b: 40 }, { l: 150, t: 60, r: 1770, b: 150 }, { l: 220, t: 200, r: 1700, b: 820 }, { l: 760, t: 860, r: 1160, b: 1060 }];
  var fq = solveFit(q, [JOIN, CORNER], 1920, 1080, 960, 540, 1, 12, 15);
  show('a two-line question is kept out from under the VenuePlay corner and on the screen', hits(q, fq) === 0, JSON.stringify(fq));
  // Something narrow in the middle shares no columns with either corner, so nothing moves.
  var mid = [{ l: 800, t: 300, r: 1120, b: 900 }];
  show('a wall that shares no columns with a corner is not touched', JSON.stringify(solveFit(mid, [JOIN, CORNER], 1920, 1080, 960, 540, 1, 12, 15)) === '{"s":1,"ty":0}');
})();
var ok0;
(function () {
  show('the JOIN NOW card is marked as a keep-out', /<div class="tv-join hidden" id="tvJoinCorner" data-fit-avoid>/.test(SCREEN));
  show('so is the VenuePlay corner, by what its children paint', /<div class="tv-corner" data-fit-avoid="kids">/.test(SCREEN));
  // The logo is created at run time: run the real paintVenueLogo and look at what it made.
  var made = null, document = { getElementById: function () { return null; },
    createElement: function () { made = { style: {}, attrs: {}, setAttribute: function (k, v) { this.attrs[k] = v; } }; return made; },
    body: { appendChild: function () {} } };
  eval(lift(SCREEN, 'paintVenueLogo', 'trivia/screen.html'));
  paintVenueLogo('/logos/x.png');
  show('the venue logo the screen paints is marked as a keep-out', made && made.attrs['data-fit-avoid'] === '', made && JSON.stringify(made.attrs));
  // 837 (26 Nov 2026): the join card grew to the .qrmini clamp(44px,9.5cqw,400px); #tvPR's reservation follows the same clamp
  show('Punters Reckon (a full-wall board) stops above the card instead', /#tvPR\{bottom:calc\(4\.6cqw \+ clamp\(44px,9\.5cqw,400px\) \+ 2px\)\}/.test(SCREEN) && /id="tvPR" data-fit-self/.test(SCREEN));
  show('vp-fit only fits a data-fit-self layer to the screen', /layer\.hasAttribute\("data-fit-self"\) \? \[\] : avoidRects\(layer\)/.test(FIT));
})();

/* ======================================================================================= 2 */
print('\n== 2. the console refills its board mid-question; the phone believes the server ==');
await (async function () {
  var calls = [], G = { gameId: 'g1', board: [] }, painted = 0;
  function apiPost(path, body) { calls.push(path); return Promise.resolve({ leaderboard: [{ name: 'A', points: 300 }] }); }
  function renderBoard() { painted++; }
  eval(lift(HOSTP, 'readBoard', 'trivia/host.html'));
  readBoard(); await flush();
  show('a mid-question reload reads the board from /host/trivia/board, NOT /host/reveal', calls.join() === '/host/trivia/board', calls.join());
  show('and paints it', G.board.length === 1 && painted === 1);
  // and restoreTrivia's "asking" branch is what calls it
  var called = 0, sent = [];
  var G2 = { venueId: 'v', questionCount: 0, qtotal: 0, board: [] };
  // The snapshot half of the restore (restoreTriviaFrom since 20 Oct 2026: the same restore, whether the
  // pointer came from this tablet's save or from a pickup on another device).
  var src = lift(HOSTP, 'restoreTriviaFrom', 'trivia/host.html');
  var snap = { status: 'running', session_id: 's', join_code: 'ACDEFG', game: { format: 'trivia', game_id: 'g1', phase: 'asking', question_count: 10,
    question: { qseq: 3, qi: 3, text: 'Q', options: ['a', 'b', 'c', 'd'], ends_at: new Date(NOWMS + 20000).toISOString() } } };
  var f = new Function('G', 'localStorage', 'fetch', 'readBoard', 'send', 'openGameChannel', 'loadPaperRound', 'isDouble', 'remainingSecs', 'setInterval',
    'updateLive', 'clearTick', 'rebuildBoard', '$', 'renderConsole', 'clearTrivia', 'triviaKey', 'TRIVIA_SAVE_MAX_AGE', 'VP_GAME_API', 'dRound', 'tvCountdown',
    src + '; var saveTrivia = function () {}; var phoneRoundSize = function () { return 10; }; return restoreTriviaFrom({ v: 1, ts: NOWMS, sessionId: "s" });');   // phoneRoundSize: a phone night's round (17 Dec 2026)
  var p = f(G2, { getItem: function () { return JSON.stringify({ v: 1, ts: NOWMS, sessionId: 's' }); } },
    function () { return Promise.resolve({ ok: true, json: function () { return Promise.resolve(snap); } }); },
    function () { called++; }, function (o) { sent.push(o.t); }, function () {}, function () {}, function () { return false; }, function () { return 20; },
    function () { return 0; }, function () {}, function () {}, function () {}, function () { return { textContent: '' }; }, function () {}, function () {},
    function () { return 'k'; }, 6 * 3600 * 1000, 'https://x', function () { return 0; }, function () { return false; });
  await p; await flush();
  show('restoreTrivia asks for the board when it recovers an open question', called === 1 && sent.indexOf('question') >= 0, called + ' ' + sent.join(','));
})();

function phone(opts) {
  var dom = makeDom(), P = { gameId: 'g1', choice: opts.choice, q: { qseq: 3, options: ['a', 'b', 'c', 'd'], restored: !!opts.restored }, total: opts.total || 0, rank: 0, playersCount: 0, token: 'tok' };
  dom.$('vRes').classList.add('hidden');
  var gets = 0, rejoins = 0, urls = [];
  function playerGet(url) {
    gets++; urls.push(url);
    var r = opts.replies[gets - 1];
    if (r && r.status) { var e = new Error('x'); e.status = r.status; P.token = ''; return Promise.reject(e); }
    return Promise.resolve(r);
  }
  function rejoinNow() { rejoins++; P.token = 'tok2'; return Promise.resolve(); }
  var src = liftAll(PLAY, ['showResult', 'rankText', 'ordinal'], 'trivia/play.html');
  var f = new Function('P', '$', 'show', 'stopCd', 'esc', 'LETTERS', 'playerGet', 'rejoinNow', 'setTimeout',
    src + '; return showResult;');
  var showResult = f(P, dom.$, function (v) { dom.$(v).classList.remove('hidden'); }, function () {}, function (s) { return String(s); }, ['A', 'B', 'C', 'D'],
    playerGet, rejoinNow, function (fn) { fn(); });
  return { run: function (m) { showResult(m); }, dom: dom, P: P, urls: urls, gets: function () { return gets; }, rejoins: function () { return rejoins; } };
}
await (async function () {
  var reveal = { t: 'reveal', qseq: 3, correctIndex: 1, options: ['a', 'b', 'c', 'd'] };
  // a. healed token: the first read is a 401, the heal runs, the second read has the server's numbers
  var a = phone({ choice: 1, total: 290, replies: [{ status: 401 }, { total: 580, rank: 2, players_count: 3, last: { answered: true, is_correct: true, points_awarded: 290, qseq: 3 } }] });
  a.run(reveal); await flush();
  var d = a.dom.$;
  show('a 401 is healed and the score asked again with the new token', a.rejoins() === 1 && a.gets() === 2, a.rejoins() + ' ' + a.gets());
  show('the card shows the server\'s +290, 580 and 2nd, never "2nd of 3" (no player counts anywhere, Dean 4 Nov 2026)',
       d('pResTag').textContent === 'Correct!' && d('pResPts').textContent === '+290' && d('pResTot').textContent === 580 && d('pResRank').textContent === '2nd',
       [d('pResTag').textContent, d('pResPts').textContent, d('pResTot').textContent, d('pResRank').textContent].join(' | '));
  // b. never reached the server at all: no number rather than a wrong 0
  var b = phone({ choice: 1, total: 290, replies: [{ status: 401 }, { status: 401 }] });
  b.run(reveal); await flush();
  show('if the server cannot be asked, a right answer shows no points rather than "+0"', b.dom.$('pResPts').textContent === '' && b.dom.$('pResTag').textContent === 'Correct!', b.dom.$('pResPts').textContent);
  // c. re-joined phone with no local note: the server says its last answer IS this question
  var c = phone({ choice: null, restored: true, replies: [{ total: 290, rank: 1, players_count: 2, last: { answered: true, answer_index: 1, is_correct: true, points_awarded: 290, qseq: 3 } }] });
  c.run(reveal); await flush();
  show('a re-joined phone that answered this question is told so, not "NO ANSWER"', c.dom.$('pResTag').textContent === 'Correct!' && c.dom.$('pResPts').textContent === '+290', c.dom.$('pResTag').textContent + ' ' + c.dom.$('pResPts').textContent);
  // d. control: its last answer was an EARLIER question, so this one really was not answered
  show('   it asked for its last answer (no last=0) because it came back into the question', c.urls.length === 1 && c.urls[0].indexOf('last=0') < 0, c.urls.join());
  var e = phone({ choice: null, restored: true, replies: [{ total: 290, rank: 1, players_count: 2, last: { answered: true, answer_index: 1, is_correct: true, points_awarded: 290, qseq: 2 } }] });
  e.run(reveal); await flush();
  show('control: an earlier question\'s answer is not passed off as this one', e.dom.$('pResTag').textContent === 'No answer' && e.dom.$('pResPts').textContent === '0', e.dom.$('pResTag').textContent);
  // what makes a phone "came back into it": the real renderQuestion marks P.q
  var rq = (function () {
    var dom = makeDom(), P = { colour: true };
    var f = new Function('P', '$', 'el', 'esc', 'LETTERS', 'stopCd', 'useGame', 'show', 'loadAns', 'paintPicked', 'tickCd', 'setInterval', 'document',
      lift(PLAY, 'renderQuestion', 'trivia/play.html') + '; return renderQuestion;');
    var r = f(P, dom.$, function () { return dom.$('x' + Math.random()); }, String, ['A', 'B', 'C', 'D'], function () {}, function () {}, function () {},
      function () { return null; }, function () {}, function () {}, function () { return 0; }, { createElement: function () { return dom.$('dp'); } });
    return function (m) { r(m); return P.q.restored; };
  })();
  show('   a question from a snapshot or a replay aimed at the phone is "came back"; a live one is not',
       rq({ qseq: 3, options: ['a'], ends_at: new Date(NOWMS + 9000).toISOString() }) === true && rq({ qseq: 3, options: ['a'], endsAt: NOWMS + 9000, to: 'p1' }) === true &&
       rq({ qseq: 3, options: ['a'], endsAt: NOWMS + 9000 }) === false);
  var live = phone({ choice: null, replies: [{ total: 0, rank: 2, players_count: 2, last: { answered: false } }] });
  live.run(reveal); await flush();
  show('   and a phone that watched the question live and did not tap still skips the lookup (last=0)', live.urls.length === 1 && /&last=0$/.test(live.urls[0]) && live.dom.$('pResTag').textContent === 'No answer', live.urls.join());
})();

/* ======================================================================================= 3 */
print('\n== 3. only trivia phones are trivia teams, and two of one name are told apart ==');
(function () {
  var G = { players: {}, order: [], status: 'lobby', roundType: 'trivia' }, gs = [], bc = [];
  var f = new Function('G', 'gsend', 'send', 'bcast', 'renderJoinCounts', 'playerCount', '$',
    liftAll(HOSTP, ['onMsg', 'replayState', 'uniqueTeamName'], 'trivia/host.html') + '; return onMsg;');
  var onMsg = f(G, function (o) { gs.push(o); }, function () {}, function (o) { bc.push(o); }, function () {}, function () { return G.order.length; },
    function () { return { classList: { add: function () {} }, textContent: '' }; });
  onMsg({ t: 'join', pid: 'bingo1', name: 'Bingo Betty', cards: 1 });
  show('a bingo phone answering the rollcall is not a trivia team', G.order.length === 0, G.order.join());
  onMsg({ t: 'join', pid: 'm1', name: 'Hummers' });
  show('nor is an untagged join from another page', G.order.length === 0);
  onMsg({ t: 'join', pid: 'p1', name: 'Quiz Kids', fmt: 'trivia' });
  show('control: a trivia phone is', G.order.length === 1 && G.players.p1.name === 'Quiz Kids');
  onMsg({ t: 'join', pid: 'p2', name: 'quiz kids', fmt: 'trivia' });
  show('a second "Quiz Kids" (any capitals) is "quiz kids 2" on the console', G.players.p2.name === 'quiz kids 2', G.players.p2.name);
  var rn = gs.filter(function (o) { return o.t === 'rename'; });
  show('and that phone, and only that phone, is told its name', rn.length === 1 && rn[0].to === 'p2' && rn[0].name === 'quiz kids 2', JSON.stringify(rn));
  gs = [];
  onMsg({ t: 'join', pid: 'p1', name: 'Quiz Kids', fmt: 'trivia' });
  show('the first one re-announcing keeps its name and is not renamed', G.players.p1.name === 'Quiz Kids' && gs.filter(function (o) { return o.t === 'rename'; }).length === 0);
  onMsg({ t: 'join', pid: 'p2', name: 'quiz kids 2', fmt: 'trivia' });
  show('the renamed phone coming back under its new name stays as it is', G.players.p2.name === 'quiz kids 2' && G.order.length === 2);
})();
await (async function () {
  // The phone: its join is tagged, and a rename re-registers it under the new name on the SAME device id.
  var sent = [], posts = [], dom = makeDom(), P = { pid: 'p2', name: 'Quiz Kids', room: 'ACDEFG', joined: true, token: 't1' }, AR = { hash: 'h' }, saved = {};
  dom.$('vWait');
  var f = new Function('P', 'AR', '$', 'send', 'playerPost', 'deviceId', 'saveName', 'saveToken', 'ansHash', 'window',
    liftAll(PLAY, ['announce', 'takeName', 'onMsg', 'vpPubSha', 'vpPublicId', 'vpHeldTokens'], 'trivia/play.html') + '; return { announce: announce, onMsg: onMsg };');
  var api = f(P, AR, dom.$, function (o) { sent.push(o); }, function (path, body) { posts.push([path, body]); return Promise.resolve({ token: 't2' }); },
    function () { return 'dev-123456'; }, function (r, n) { saved.name = n; }, function (r, t) { saved.token = t; }, function () {}, { location: { search: '' } });
  api.announce();
  show('a trivia phone\'s join says fmt:"trivia"', sent[0] && sent[0].t === 'join' && sent[0].fmt === 'trivia', JSON.stringify(sent[0]));
  sent = [];
  api.onMsg({ t: 'rename', to: 'someone-else', name: 'Nope' });
  show('a rename aimed at another phone is ignored', P.name === 'Quiz Kids' && posts.length === 0);
  api.onMsg({ t: 'rename', to: 'p2', name: 'Quiz Kids 2' });
  await flush();
  show('its own rename is taken, saved and re-registered with /join on the same device id',
       P.name === 'Quiz Kids 2' && saved.name === 'Quiz Kids 2' && posts.length === 1 && posts[0][0] === '/join' && posts[0][1].name === 'Quiz Kids 2' && posts[0][1].pid === 'dev-123456',
       JSON.stringify(posts));
  show('the fresh token is kept and the phone re-announces under the new name', P.token === 't2' && saved.token === 't2' && sent.length === 1 && sent[0].name === 'Quiz Kids 2' && sent[0].fmt === 'trivia');
})();

/* ======================================================================================= 4 */
print('\n== 4. the smaller ones ==');
(function () {
  // a. lobby text
  var G = { status: 'lobby', order: ['a', 'b', 'c'] }, el = { style: {}, textContent: '' };
  var f = new Function('G', '$', 'playerCount', lift(HOSTP, 'paintLobbyWait', 'trivia/host.html') + '; return paintLobbyWait;');
  var paint = f(G, function () { return el; }, function () { return G.order.length; });
  paint(3);
  show('a. with the names already listed it no longer says "they pick a team name when you start"', !/pick a team name/.test(el.textContent) && /3 phones have scanned in/.test(el.textContent), el.textContent);
})();
await (async function () {
  // b. a brand-new joiner is "in", not "back in", and gets no "1st of 1"
  globalThis.clearAuto = function () {}; globalThis.clearAutoFinish = function () {}; globalThis.armAutoFinish = function () {}; globalThis.clearEndTimers = function () {}; globalThis.armNoGame = function () {};   // the "no host heard" timer is tested in test-trivia-live-fixes-6nov.js
  var dom = makeDom(), msgs = [], P = { joined: true, gameId: 'g1', q: null, ended: false, total: 0, rank: 0, pendingScore: true, name: 'New' };
  var f = new Function('P', '$', 'show', 'playerGet', 'renderQuestion', 'stopCd', 'lockOut', 'refreshTotals',
    liftAll(PLAY, ['applyPending', 'pullScore', 'showWait', 'rankText', 'ordinal'], 'trivia/play.html') + '; return applyPending;');
  var applyPending = f(P, dom.$, function () {}, function () { return Promise.resolve({ total: 0, rank: 1, players_count: 1 }); }, function () {}, function () {}, function () {}, function () {});
  applyPending(true); await flush();
  show('b. a phone that has just typed its name is told "You’re in", not "You\'re back in"', /^You’re in\./.test(dom.$('waitMsg').textContent), dom.$('waitMsg').textContent);
  show('   and is not told "1st of 1" before it has scored', dom.$('waitRank').classList.contains('hidden') && dom.$('waitScore').classList.contains('hidden'));
  P.pendingScore = true; applyPending(); await flush();
  show('   control: a phone coming back is welcomed back, and promised no next question (6 Nov 2026)', dom.$('waitHead').textContent === 'Welcome back' && !/next question coming up/i.test(dom.$('waitMsg').textContent), dom.$('waitHead').textContent + ' / ' + dom.$('waitMsg').textContent);
  P.pendingScore = true; P.total = 0; f(P, dom.$, function () {}, function () { return Promise.resolve({ total: 450, rank: 2, players_count: 5 }); }, function () {}, function () {}, function () {}, function () {})();
  await flush();
  show('   and a phone with points still sees its place', !dom.$('waitRank').classList.contains('hidden') && dom.$('waitRank').textContent === '2nd', dom.$('waitRank').textContent);   // never "2nd of 5" (Dean, 4 Nov 2026)
})();
(function () {
  // c. YOUR OWN counts what the server says the host wrote
  var dom = makeDom(), G = { questions: [{ own: true }, { own: false, category: 'Movies & TV' }, { own: false, category: 'World History' }], libraryTitles: { 'Film & TV': true }, title: 'N', setId: 's' };
  dom.$('runBtn').style = {};
  var f = new Function('G', '$', lift(BUILDER, 'renderReady', 'trivia/builder.html') + '; return renderReady;');
  f(G, dom.$)();
  show('c. one written, two from the library: YOUR OWN 1 (it said 3)', dom.$('sumOwn').textContent === 1, String(dom.$('sumOwn').textContent));
  G.questions = [{ category: 'Movies & TV' }, { category: 'Film & TV' }];
  f(G, dom.$)();
  show('   an older Worker that sends no "own" falls back to the old guess', dom.$('sumOwn').textContent === 1, String(dom.$('sumOwn').textContent));
  // d. one chip per library title
  var themes = (new Function(lift(BUILDER, 'libraryThemes', 'trivia/builder.html') + '; return libraryThemes;'))()(
    [{ title: 'General Knowledge', question_count: 477 }, { title: 'General Knowledge', question_count: 1158 }, { title: 'Geography', question_count: 2720 }]);
  show('d. two "General Knowledge" library sets are one theme with 1,635 questions', themes.length === 2 && themes[0].title === 'General Knowledge' && themes[0].question_count === 1635, JSON.stringify(themes));
  show('   and the chips and category list are built from the merged list', /var rows=libraryThemes\(\(r&&r\.data\)\|\|\[\]\)/.test(BUILDER));
  // e. the console stops a score the round cannot hold
  var pp = (new Function(lift(HOSTP, 'paperScoreProblem', 'trivia/host.html') + '; return paperScoreProblem;'))();
  show('e. "9 right" on a 5-question round is stopped with words for the host', /9 right, but this round had 5 questions/.test(pp([{ no: 1, name: 'Oldies', correct: 9, double: 0 }], 5, 0)));
  show('   more doubled than right is stopped', /more right in the double points/.test(pp([{ no: 2, name: '', correct: 1, double: 2 }], 5, 5)));
  show('   control: 4 of 5, and a blank (no sheet), are fine', pp([{ no: 1, name: 'A', correct: 4, double: 0 }, { no: 2, name: 'B', correct: '', double: 0 }], 5, 0) === '');
})();
await (async function () {
  // g. "Start a new round" after the podium does not send the wall to the ads; the next lobby takes it
  var G = { status: 'ended', gameId: 'g1', pr: null }, bc = [], sent = [], timers = [];
  var f = new Function('G', 'bcast', 'send', 'clearTick', 'clearTrivia', 'renderConsole', 'apiPost', 'hostError', 'setTimeout', 'clearTimeout',
    'var PODIUM_HOLD_MS=600000; function stopFinale(){}\n' + liftAll(HOSTP, ['holdPodium', 'releasePodium', 'endRound'], 'trivia/host.html') + '; return { endRound: endRound, releasePodium: releasePodium };');
  var api = f(G, function (o) { bc.push(o.t); }, function (o) { sent.push(o); }, function () {}, function () {}, function () {},
    function () { return Promise.resolve({}); }, function () {}, function (fn, ms) { timers.push([fn, ms]); return timers.length; }, function () {});
  api.endRound();
  show('g. "Start a new round" after the podium sends no idle (idle is /tv\'s "back to the ads")', bc.indexOf('idle') < 0, bc.join());
  api.releasePodium();
  show('   opening the next lobby puts the trivia wall on it, on the pairing channel only', sent.length === 1 && sent[0].t === 'state' && sent[0].phase === 'lobby' && bc.indexOf('state') < 0, JSON.stringify(sent));
  var G2 = { status: 'question', gameId: 'g1', pr: null }; bc = [];
  f(G2, function (o) { bc.push(o.t); }, function () {}, function () {}, function () {}, function () {}, function () { return Promise.resolve({}); }, function () {}, function () { return 0; }, function () {}).endRound();
  show('   control: ending mid-round still sends idle', bc.indexOf('idle') >= 0);
  var G3 = { status: 'ended', gameId: 'g1', pr: null }; bc = []; timers = [];
  var api3 = f(G3, function (o) { bc.push(o.t); }, function () {}, function () {}, function () {}, function () {}, function () { return Promise.resolve({}); }, function () {}, function (fn, ms) { timers.push([fn, ms]); return 1; }, function () {});
  api3.endRound(); timers[0][0]();
  show('   and if no lobby follows, the ads come back after the hold (' + (timers[0][1] / 60000) + ' minutes)', bc.indexOf('idle') >= 0 && timers[0][1] === 600000);
  show('   openLobby releases the hold', /releasePodium\(\);\s+\/\/ the last round's winners give way to this lobby/.test(HOSTP));
})();
(function () {
  // h. paper is decided per round
  var G = { gameId: '', paperRound: null }, info = { teams: 3, questions: 10 };
  var f = new Function('G', 'paperPrintedInfo', 'effectiveCount', lift(HOSTP, 'paperThisRound', 'trivia/host.html') + '; return paperThisRound;');
  var p = f(G, function () { return info; }, function () { return 10; });
  show('h. fresh sheets that match the round: this round is on paper', p() === true);
  info.usedBy = 'g-old';
  show('   sheets already played in an earlier round: not on paper unless the host ticks it', p() === false);
  G.paperRound = true;
  show('   the host ticking it is honoured', p() === true);
  G.paperRound = null; delete info.usedBy;
  var p20 = f(G, function () { return info; }, function () { return 20; });
  show('   sheets printed for 10 and a 20-question round: not on paper by default', p20() === false);
  show('   the console sends the choice with every round it starts', /paper:paperThisRound\(\)/.test(HOSTP));
})();

/* ======================================================================================= Worker */
print('\n== the Worker (driven on the rig) ==');
var SESSION = '33333333-3333-4333-8333-333333333333', OTHER = '55555555-5555-4555-8555-555555555555';
var SET = '44444444-4444-4444-8444-444444444444', GT = '66666666-6666-4666-8666-666666666666', GB = '77777777-7777-4777-8777-777777777777';
sha256Hex = async function (s) { return 'h-' + s; };
venueInFreeMonth = async function () { return false; };
checkWeeklyFormatLimit = async function () { return null; };
stampWeeklyFormat = async function () {};
function reset() {
  DB = { vp_sessions: [{ id: SESSION, venue_id: VENUE, join_code: 'ACDEFG', status: 'running', plan_cap_at_start: 0, paper: null },
                       { id: OTHER, venue_id: 'other-venue', join_code: 'HJKMNP', status: 'running', plan_cap_at_start: 0, paper: null }],
         vp_venues: [{ id: VENUE, name: 'Test Venue', status: 'active', created_at: '2026-01-01T00:00:00Z' }, { id: 'other-venue', name: 'Other', status: 'active' }],
         vp_players: [{ id: 'p-own', session_id: SESSION, token_hash: 'h-own', kicked: false, display_name: 'Own' },
                      { id: 'p-stranger', session_id: OTHER, token_hash: 'h-stranger', kicked: false, display_name: 'Stranger' }],
         vp_games: [{ id: GT, session_id: SESSION, seq: 1, format: 'trivia', status: 'running', config: { question_seqs: [1, 2, 3] } },
                    { id: GB, session_id: SESSION, seq: 2, format: 'bingo', status: 'running', config: {} }],
         vp_trivia_games: [{ game_id: GT, question_set_id: SET, current_seq: 3, phase: 'asking', question_ends_at: new Date(NOWMS + 10000).toISOString() }],
         vp_trivia_answers: [], vp_questions: [], vp_venue_settings: [], vp_asked_questions: [], vp_admin_audit: [],
         v_vp_trivia_leaderboard: [{ game_id: GT, player_id: 'p-own', display_name: 'Own', points: 580 }],
         vp_question_sets: [{ id: SET, title: 'General Knowledge', owner_venue_id: null, visibility: 'library', question_count: 6 }] };
  for (var i = 1; i <= 6; i++) DB.vp_questions.push({ id: 'q-' + i, set_id: SET, seq: i, question: 'Library question ' + i + ', with "quotes"', options: ['A', 'B', 'C', 'D'], correct_index: i % 4, points: 100, time_limit_s: 20 });
}
async function call(fn, body) { BODY = body; try { return await fn({}, ENV, json); } catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; } }
function req(token, url) { return { url: url || 'https://w/x', headers: { get: function (h) { return h === 'X-Player-Token' ? token : null; } } }; }
async function callR(fn, request, body) { BODY = body || {}; try { return await fn(request, ENV, json); } catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; } }

// The fake PostgREST takes an in-list of plain values; the Worker now sends quoted ones for question texts.
var rigFetch = fetch, RPC = null;
fetch = async function (url, opts) {
  var u = String(url);
  if (RPC && u.indexOf('/rpc/vp_player_answer') >= 0) return resp(200, RPC);
  u = u.replace(/question=in\.\(([^)]*)\)/, function (all, list) {
    return 'question=in.(' + list.split(',').map(function (x) { var v = decodeURIComponent(x); if (/^".*"$/.test(v)) v = v.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\'); return encodeURIComponent(v); }).join(',') + ')';
  });
  return rigFetch(u, opts);
};

reset();
var r = await callR(handlePlayerScore, req('stranger', 'https://w/player/score?game=' + GB));
show('/player/score: a phone from another venue asking about a BINGO game is told it is not in the game, not "Not a trivia game"', r.status === 403 && /not in this game/.test(r.body.error), r.status + ' ' + r.body.error);
r = await callR(handlePlayerScore, req('own', 'https://w/player/score?game=' + GB));
show('   control: a phone in that session still hears "Not a trivia game"', r.status === 400 && /Not a trivia game/.test(r.body.error));
DB.vp_trivia_answers.push({ id: 'a1', game_id: GT, question_id: 'q-3', player_id: 'p-own', answer_index: 3, answered_at: new Date(NOWMS).toISOString(), is_correct: true, points_awarded: 290, vp_questions: { seq: 3 } });
LOG = [];
r = await callR(handlePlayerScore, req('own', 'https://w/player/score?game=' + GT + '&q=3'));
show('/player/score says which question its last answer was (qseq 3), in the same one read', r.status === 200 && r.body.last && r.body.last.qseq === 3 && r.body.total === 580 &&
     LOG.some(function (l) { return /vp_trivia_answers\?.*select=answer_index,is_correct,points_awarded,answered_at,vp_questions\(seq\)/.test(l); }), JSON.stringify(r.body.last));

reset();
// The one-trip path first: the first 404 from the rig's rpc makes the Worker stop asking for good.
RPC = [{ status: 'not_trivia', player_id: 'p-stranger', session_id: OTHER }];
r = await callR(handlePlayerAnswer, req('stranger'), { game_id: GB, answer_index: 0 });
show('/player/answer (the one-trip path, before migration 99): the same stranger is told it is not in the game', r.status === 403 && /not in this game/.test(r.body.error), r.status + ' ' + JSON.stringify(r.body));
RPC = [{ status: 'not_trivia', player_id: 'p-own', session_id: SESSION }];
r = await callR(handlePlayerAnswer, req('own'), { game_id: GB, answer_index: 0 });
show('   control: a phone in the game\'s own session still hears "Not a trivia game"', r.status === 400 && /Not a trivia game/.test(r.body.error), r.status + ' ' + JSON.stringify(r.body));
RPC = null;
r = await callR(handlePlayerAnswer, req('stranger'), { game_id: GB, answer_index: 0 });
show('/player/answer (the slow path): a stranger posting a bingo game id is told it is not in the game', r.status === 403 && /not in this game/.test(r.body.error), r.status + ' ' + JSON.stringify(r.body));
var M99 = readFile('venueplay-backend/supabase/venueplay-99-answer-membership-first.sql');
var step2 = M99.slice(M99.indexOf('-- 2. the game'), M99.indexOf('-- 3. the session'));
show('migration 99 tests membership (wrong_game) before format (not_trivia)', step2.indexOf("'wrong_game'") > 0 && step2.indexOf("'wrong_game'") < step2.indexOf("'not_trivia'"));

reset();
r = await callR(handleHostTriviaBoard, {}, { game_id: GT });
show('/host/trivia/board returns the running totals', r.status === 200 && r.body.leaderboard.length === 1 && r.body.leaderboard[0].points === 580, JSON.stringify(r.body));
show('   and changes nothing: the open question is still open', DB.vp_trivia_games[0].phase === 'asking');
show('   it is a routed /host/ route', /path === '\/host\/trivia\/board'\)\s+return await handleHostTriviaBoard/.test(SRC));

// paper: per round
function paperNight(paperFlag) {
  reset();
  DB.vp_sessions[0].status = 'lobby'; DB.vp_games = []; DB.vp_trivia_games = [];
  DB.vp_sessions[0].paper = { trivia: { teams: 2, round_size: 6, questions: 6 } };
  var b = { session_id: SESSION, format: 'trivia', question_set_id: SET, question_count: 6, base_points: 100, speed_bonus: false };
  if (paperFlag !== undefined) b.paper = paperFlag;
  return b;
}
r = await call(handleHostGame, paperNight(false));
show('h. sheets printed tonight but the host says this round is NOT on paper: answers are not held back', r.status === 200 && r.body.paper === false && !DB.vp_games[DB.vp_games.length - 1].config.defer_reveal, JSON.stringify(r.body).slice(0, 120));
r = await call(handleHostGame, paperNight(true));
show('   paper:true is a paper round', r.status === 200 && r.body.paper === true);
r = await call(handleHostGame, paperNight(undefined));
show('   an older console that says nothing keeps the old rule', r.status === 200 && r.body.paper === true);

// paper score above the round
reset();
DB.vp_sessions[0].paper = { trivia: { teams: 2, round_size: 3, questions: 3 } };
DB.vp_games = [{ id: GT, session_id: SESSION, seq: 1, format: 'trivia', status: 'finished', config: { defer_reveal: true, round_size: 3, paper_teams: 2, question_ids: ['q-1', 'q-2', 'q-3'], question_seqs: [1, 2, 3], base_points: 100 } }];
r = await call(handlePaperScore, { game_id: GT, round: 1, teams: [{ no: 1, name: 'Oldies', correct: 2, double: 0 }, { no: 2, name: 'Quiet', correct: 9, double: 0 }] });
show('e. "9 right" on a 3-question round is refused with the team named, and NO team is scored', r.status === 400 && /Quiet: 9 right, but round 1 had 3 questions/.test(r.body.error) && DB.vp_trivia_answers.length === 0, r.status + ' ' + JSON.stringify(r.body));
r = await call(handlePaperScore, { game_id: GT, round: 1, teams: [{ no: 1, name: 'Oldies', correct: 2, double: 0 }] });
show('   control: 2 right is scored', r.status === 200 && DB.vp_trivia_answers.length === 2, r.status + ' ' + DB.vp_trivia_answers.length);

/* ---- A PHONE LEFT ON THE FINAL SCREEN ANSWERS THE NEXT NIGHT'S QUIZ (live play at Test Charlie, 27 Oct 2026) ----
   The quiz ended, End game closed the session, Open lobby and Start round opened a NEW session on the same
   code. The phone, still connected, heard "started" and the questions, kept the closed night's token,
   answered, and the room acked it; at Reveal the Worker found a token of another session and dropped
   it. Phone: "Correct!" with no points. Console: "Scores could not be loaded". Wall: "No scores yet".
   RUN the real onMsg, nightChanged, dropStaleJoin, rejoinNow and answer out of play.html, and the real
   startRound, nextQuestion and replayState out of host.html. */
print('\nA NEW NIGHT ON THE SAME CODE: the phone drops the closed night\'s token and re-joins before it answers');
await (async function () {
  var store = { 'vp-ttoken-72USMR': 'old-token', 'vp-tsess-72USMR': 's-old' };
  var ls = { getItem: function (k) { return store[k] == null ? null : store[k]; }, setItem: function (k, v) { store[k] = String(v); }, removeItem: function (k) { delete store[k]; } };
  var P = { room: '72USMR', pid: 'p1', prPid: '', name: 'Test team', joined: true, token: 'old-token', sessionId: 's-old', gameId: 'g-old',
            colour: true, total: 148, rank: 1, playersCount: 1, q: null, choice: null, locked: false, lastPts: 0, cdTimer: null, ended: true };
  var AR = { room: null, hash: 'oldhash', gameId: '', waiting: {}, n: 0, off: true, asking: false };
  var joins = 0, finishJoin = null, games = [], answers = [], waits = [], dom = makeDom();
  function ensureJoined() {
    joins++;
    return new Promise(function (res) { finishJoin = function () { P.token = 'new-token'; P.sessionId = 's-new'; store['vp-ttoken-72USMR'] = 'new-token'; store['vp-tsess-72USMR'] = 's-new'; res(); }; });
  }
  var src = 'var _prPhone=null, _rejoinP=null;\n' + liftAll(PLAY, ['onMsg', 'nightChanged', 'dropStaleJoin', 'rejoinNow', 'answer'], 'trivia/play.html') +
            '\n; return { onMsg: onMsg, answer: answer, changed: nightChanged };';
  var env = { P: P, AR: AR, $: dom.$, window: {}, localStorage: ls, ensureJoined: ensureJoined,
              prForMe: function () { return true; }, announce: function () {}, takeName: function () {}, useGame: function (id) { if (id) { P.gameId = id; games.push(id); } },
              showWait: function (m) { waits.push(m); }, sayAlive: function () {}, stopCd: function () {}, lockOut: function () {}, unpick: function () {}, tickCd: function () {},
              showResult: function () {}, pullScore: function () {}, showFinal: function () {}, paintPicked: function () {}, send: function () {},
              renderQuestion: function (m) { P.q = { qseq: m.qseq, options: m.options || [], endsAt: m.endsAt, restored: false }; P.choice = null; P.locked = false; },
              sendAnswer: function (gameId, i, qseq) { answers.push({ game: gameId, i: i, qseq: qseq, token: P.token }); return Promise.resolve({ ok: true, recorded: true }); },
              loadAns: function () { return null; }, saveAns: function () {}, setTimeout: function (f) { f(); return 0; } };
  var names = Object.keys(env);
  var phone = new Function(names.join(','), src).apply(null, names.map(function (k) { return env[k]; }));

  phone.onMsg({ t: 'started', fmt: 'trivia', game_id: 'g-new', session_id: 's-new', question_count: 3, colour: true });
  show('a. "started" for a night this phone did not join: the closed night\'s token and session are dropped and a re-join is under way',
       joins === 1 && P.token === '' && P.sessionId === '' && AR.hash === '' && store['vp-ttoken-72USMR'] == null && store['vp-tsess-72USMR'] == null && P.gameId === 'g-new',
       JSON.stringify({ joins: joins, token: P.token, sess: P.sessionId, game: P.gameId }));
  phone.onMsg({ t: 'question', fmt: 'trivia', game_id: 'g-new', session_id: 's-new', qseq: 1, qi: 1, qtotal: 3, text: 'Q1', options: ['A', 'B', 'C', 'D'], endsAt: Date.now() + 20000 });
  show('b. the first question arrives while the re-join is still in flight: shown, and NOT a second join', joins === 1 && !!P.q && P.q.qseq === 1, JSON.stringify({ joins: joins, q: P.q }));
  phone.answer(2);
  await flush();
  show('c. a tap before the re-join lands is held, not sent with no token', answers.length === 0 && P.locked === true, JSON.stringify(answers));
  if (finishJoin) finishJoin();   // null when the phone never re-joined: c and d then fail on their own terms
  await flush();
  show('d. once the re-join lands the answer goes out with TONIGHT\'s token, to the new game', answers.length === 1 && answers[0].token === 'new-token' && answers[0].game === 'g-new' && answers[0].i === 2 && answers[0].qseq === 1, JSON.stringify(answers));
  show('e. and the phone says "Answer in!"', dom.$('pStatus').textContent === 'Answer in! Good luck.', dom.$('pStatus').textContent);
  phone.onMsg({ t: 'question', fmt: 'trivia', game_id: 'g-new', session_id: 's-new', qseq: 2, qi: 2, qtotal: 3, text: 'Q2', options: ['A', 'B', 'C', 'D'], endsAt: Date.now() + 20000 });
  show('f. CONTROL: the next question of the SAME night does not re-join again', joins === 1 && P.token === 'new-token' && P.sessionId === 's-new', JSON.stringify({ joins: joins, token: P.token }));
  phone.onMsg({ t: 'started', fmt: 'trivia', game_id: 'g-new2', session_id: 's-new', question_count: 3, colour: true });
  show('g. CONTROL: another round of the same night ("started", same session) keeps the token', joins === 1 && P.token === 'new-token' && P.gameId === 'g-new2', JSON.stringify({ joins: joins, token: P.token }));
  phone.onMsg({ t: 'started', fmt: 'trivia', game_id: 'g-new3', question_count: 3, colour: true });
  show('h. CONTROL: an older console that does not say which night it is leaves the phone exactly as before', joins === 1 && P.token === 'new-token' && P.sessionId === 's-new', JSON.stringify({ joins: joins, token: P.token }));
  P.joined = false; P.token = '';
  show('i. CONTROL: a phone that has not joined is not joined by a "started" (it is on the name screen)', phone.changed({ t: 'started', session_id: 's-other' }) === false && joins === 1, joins);

  /* THE CONSOLE'S SIDE: the night id rides on "started", on every question and on a replay to one phone. */
  var G = { venueId: 'v1', sessionId: 's-new', joinCode: '72USMR', gameId: '', status: 'lobby', busy: false, roundType: 'trivia', setId: 'set1', setTitle: 'Anime', colour: true,
            timePerQ: 20, base: 100, speedBonus: 50, count: 3, roundSize: 3, doublePoints: false, doubleLast: false, board: [], current: null, qtotal: 3, split: [], answeredPids: {}, pr: null };
  var sent = [], ticks = [];
  function apiPost(path) {
    if (path === '/host/game') return Promise.resolve({ game_id: 'g-new', question_count: 3, double_seqs: [], paper: false, round_size: 3 });
    if (path === '/host/question') return Promise.resolve({ qseq: 1, qi: 1, qtotal: 3, text: 'Q1', options: ['A', 'B', 'C', 'D'], ends_at: new Date(Date.now() + 20000).toISOString(), secs: 20 });
    return Promise.reject(new Error('unexpected ' + path));
  }
  var hsrc = liftAll(HOSTP, ['startRound', 'gameOnAsk', 'nextQuestion', 'replayState'], 'trivia/host.html') + '\n; return { start: startRound, next: nextQuestion, replay: replayState };';
  var henv = { G: G, apiPost: apiPost, vpAsk: function () { return Promise.resolve(false); }, bcast: function (m) { sent.push(m); }, gsend: function (m) { sent.push(m); }, send: function (m) { sent.push(m); },
               clearErrForAction: function () {}, stopLobbyWatch: function () {}, startPR: function () {}, readSettings: function () {}, hostError: function (e) { throw new Error('hostError: ' + e); },
               $: dom.$, openSession: function () { return Promise.resolve({ session_id: G.sessionId, join_code: G.joinCode }); }, paperThisRound: function () { return false; },
               savePaperRound: function () {}, paperPrintedInfo: function () { return {}; }, localStorage: ls, playerCount: function () { return 1; }, renderConsole: function () {},
               saveTrivia: function () {}, clearTick: function () {}, finish: function () {}, renderRun: function () {}, isDouble: function () { return false; }, dRound: function () { return 0; }, tvCountdown: function () { return false; }, introDue: function () { return false; }, remainingSecs: function () { return 20; },
               setInterval: function (f) { ticks.push(f); return 1; }, updateLive: function () {}, LETTERS: ['A', 'B', 'C', 'D'], phoneRoundSize: function () { return 10; }, gameQs: function () { return G.count; } };
  var hn = Object.keys(henv);
  var console_ = new Function(hn.join(','), hsrc).apply(null, hn.map(function (k) { return henv[k]; }));
  console_.start(); await flush();
  var started = sent.filter(function (m) { return m.t === 'started'; });
  show('j. the console\'s "started" says which night it is (session_id), to the phones', started.length === 1 && started[0].session_id === 's-new' && started[0].game_id === 'g-new', JSON.stringify(started));
  console_.next(); await flush();
  var qs = sent.filter(function (m) { return m.t === 'question'; });
  show('k. and so does every question', qs.length === 1 && qs[0].session_id === 's-new' && qs[0].game_id === 'g-new', JSON.stringify(qs));
  console_.replay('p9');
  var rp = sent.filter(function (m) { return m.t === 'question' && m.to === 'p9'; });
  show('l. and the question replayed to one phone that announced itself', rp.length === 1 && rp[0].session_id === 's-new', JSON.stringify(rp));
})();

/* ---- A NEW LOBBY ON THE SAME CODE, WHILE THE PHONE SITS ON LAST NIGHT'S FINAL SCREEN (queued fault, 1 Nov 2026) ----
   The block above re-joins on "started" and on a question. Before either, the host taps Open lobby: a NEW
   session, and the console's rollcall pulls the phones still on the channel back onto its Players box. The
   phone answered that rollcall with the closed night's token still in hand and its old final screen still
   up, so through the whole lobby it was not a player of tonight's session: the console's "N phones have
   scanned in" (read from the server) left it out, and the phone still read last night's podium. The bingo
   phone joins a new session the moment a message names one (play.html joinServerSession); this is the same
   rule. RUN the real openLobby out of host.html, feed every message it sends to the real onMsg out of
   play.html, and look at the phone. */
print('\nA NEW LOBBY ON THE SAME CODE: the phone re-joins tonight\'s session while the lobby is open, and leaves last night\'s final screen');
await (async function () {
  var store = { 'vp-ttoken-72USMR': 'old-token', 'vp-tsess-72USMR': 's-old' };
  var ls = { getItem: function (k) { return store[k] == null ? null : store[k]; }, setItem: function (k, v) { store[k] = String(v); }, removeItem: function (k) { delete store[k]; } };
  var P = { room: '72USMR', pid: 'p1', prPid: '', name: 'Test team', joined: true, token: 'old-token', sessionId: 's-old', gameId: 'g-old',
            colour: true, total: 148, rank: 1, playersCount: 1, q: null, choice: null, locked: false, lastPts: 0, cdTimer: null, ended: true };
  var AR = { room: null, hash: 'oldhash', gameId: '', waiting: {}, n: 0, off: true, asking: false };
  var joins = 0, joinedTo = [], announced = 0, waits = [], dom = makeDom(), H = { sid: 's-new' };
  function ensureJoined() {
    joins++;
    return Promise.resolve().then(function () { P.token = 'tok-' + H.sid; P.sessionId = H.sid; joinedTo.push(H.sid); store['vp-ttoken-72USMR'] = P.token; store['vp-tsess-72USMR'] = H.sid; });
  }
  var src = 'var _prPhone=null, _rejoinP=null;\n' + liftAll(PLAY, ['onMsg', 'nightChanged', 'dropStaleJoin', 'rejoinNow'], 'trivia/play.html') +
            '\n; return { onMsg: onMsg };';
  var env = { P: P, AR: AR, $: dom.$, window: {}, localStorage: ls, ensureJoined: ensureJoined,
              prForMe: function () { return true; }, announce: function () { announced++; }, takeName: function () {}, useGame: function (id) { if (id) P.gameId = id; },
              showWait: function (m) { waits.push(m); }, sayAlive: function () {}, stopCd: function () {}, lockOut: function () {}, unpick: function () {}, tickCd: function () {},
              showResult: function () {}, pullScore: function () {}, showFinal: function () {}, paintPicked: function () {}, send: function () {},
              renderQuestion: function () {}, setTimeout: function (f) { f(); return 0; } };
  var names = Object.keys(env);
  var phone = new Function(names.join(','), src).apply(null, names.map(function (k) { return env[k]; }));

  // The console: the real openLobby, its session opened by a stub that does what openSession does.
  var G = { venueId: 'v1', sessionId: '', joinCode: '', status: 'setup', busy: false, setTitle: 'Anime', colour: true };
  var toPhones = [];
  /* openLobby also calls saveLobby() since 13 Nov 2026 (fix/lobby-refresh-13nov: the lobby pointer, /app/vp-lobby.js). The REAL
     lobbyKey / saveLobby / clearLobby come out of the page with it; no VP_LOBBY on this window, so they do nothing, as on a
     page that never loaded vp-lobby.js. */
  show('trivia/host.html still defines lobbyKey, saveLobby and clearLobby (openLobby calls saveLobby)',
       ['lobbyKey', 'saveLobby', 'clearLobby'].every(function (n) { return HOSTP.indexOf('function ' + n + '(') >= 0; }));
  var hsrc = liftAll(HOSTP, ['lobbyKey', 'saveLobby', 'clearLobby', 'openLobby'], 'trivia/host.html') + '\n; return openLobby;';
  var henv = { window: {}, G: G, $: dom.$, clearErrForAction: function () {}, readSettings: function () {}, hostError: function (e) { throw new Error('hostError: ' + e); },
               openSession: function () { G.sessionId = H.sid; G.joinCode = '72USMR'; return Promise.resolve({ session_id: G.sessionId, join_code: G.joinCode }); },
               bcast: function (m) { toPhones.push(m); }, gsend: function (m) { toPhones.push(m); }, send: function () {},
               releasePodium: function () {}, startLobbyWatch: function () {}, playerCount: function () { return 0; }, renderConsole: function () {} };
  var hn = Object.keys(henv);
  var openLobby = new Function(hn.join(','), hsrc).apply(null, hn.map(function (k) { return henv[k]; }));
  openLobby(); await flush();
  var rc = toPhones.filter(function (m) { return m.t === 'rollcall'; });
  show('a. Open lobby\'s rollcall to the phones says which night the lobby is for (session_id)', rc.length === 1 && rc[0].session_id === 's-new', JSON.stringify(rc));
  toPhones.forEach(function (m) { phone.onMsg(m); });
  await flush();
  show('b. the phone on last night\'s final screen re-joins TONIGHT\'s session during the lobby, once, before any "started"',
       joins === 1 && JSON.stringify(joinedTo) === '["s-new"]' && P.token === 'tok-s-new' && P.sessionId === 's-new' && AR.hash === '',
       JSON.stringify({ joins: joins, to: joinedTo, token: P.token, sess: P.sessionId }));
  show('c. and leaves last night\'s final screen for the lobby wait, its old total and place cleared',
       P.ended === false && P.total === 0 && P.rank === 0 && waits.length === 1 && /Watch the big screen/.test(waits[0]), JSON.stringify({ ended: P.ended, total: P.total, rank: P.rank, waits: waits }));
  show('d. it still answers the rollcall, so the console\'s Players box has it', announced === 1, announced);
  phone.onMsg({ t: 'host_here', fmt: 'trivia', cid: 'c1', session_id: 's-new' });
  phone.onMsg({ t: 'rollcall', fmt: 'trivia', session_id: 's-new' });
  await flush();
  show('e. CONTROL: the console\'s heartbeat and a second rollcall for the SAME night re-join nothing', joins === 1 && P.token === 'tok-s-new' && waits.length === 1, JSON.stringify({ joins: joins, waits: waits.length }));
  phone.onMsg({ t: 'rollcall', fmt: 'trivia' });
  await flush();
  show('f. CONTROL: an older console\'s rollcall that names no night leaves the phone exactly as it is', joins === 1 && P.token === 'tok-s-new' && announced === 4, JSON.stringify({ joins: joins, announced: announced }));
  // The heartbeat is how a phone that missed the rollcall learns of the new night.
  H.sid = 's-third';
  phone.onMsg({ t: 'host_here', fmt: 'trivia', cid: 'c1', session_id: 's-third' });
  await flush();
  show('g. the console\'s heartbeat naming another night is enough on its own to re-join it', joins === 2 && P.sessionId === 's-third', JSON.stringify({ joins: joins, sess: P.sessionId }));
  // A token this phone holds with no record of which night it came from (written by another page).
  P.sessionId = ''; store['vp-tsess-72USMR'] = undefined; delete store['vp-tsess-72USMR']; P.token = 'from-another-page'; H.sid = 's-fourth';
  phone.onMsg({ t: 'started', fmt: 'trivia', game_id: 'g-4', session_id: 's-fourth', question_count: 3, colour: true });
  await flush();
  show('h. a token held with no night on record is re-joined when the console names its night, not kept on trust', joins === 3 && P.token === 'tok-s-fourth' && P.sessionId === 's-fourth',
       JSON.stringify({ joins: joins, token: P.token, sess: P.sessionId }));
  P.joined = false; P.token = ''; P.sessionId = '';
  phone.onMsg({ t: 'rollcall', fmt: 'trivia', session_id: 's-fifth' });
  await flush();
  show('i. CONTROL: a phone on the name screen (not joined) is not joined by a rollcall', joins === 3, joins);
})();

/* ---- NOT TOLD THE NIGHT CHANGED: THE WORKER SAYS SO, AND THE PHONE HEALS (job list row 39, 3 Nov 2026) ----
   The blocks above heal when the console names the night. A phone that was NOT told (a console page older
   than those messages, a "started" it missed) still answered with the closed night's token: straight to the
   Worker it was refused "Player is not in this game" and said so for the rest of the quiz; through the
   answers room it was told "Answer in!" and dropped at Reveal. RUN the real answer, ansRoom, nightChanged,
   dropStaleJoin and rejoinNow out of play.html against a Worker stub that refuses last night's token the
   way the real one now does (403, rejoin:true; tools/test-stale-phone-and-end-once.js runs that half). */
print('\nNOT TOLD THE NIGHT CHANGED: a refused stale token re-joins and the same tap goes again; the answers room is not used with one');
await (async function () {
  var store = { 'vp-ttoken-72USMR': 'old-token', 'vp-tsess-72USMR': 's-old' };
  var ls = { getItem: function (k) { return store[k] == null ? null : store[k]; }, setItem: function (k, v) { store[k] = String(v); }, removeItem: function (k) { delete store[k]; } };
  var P = { room: '72USMR', pid: 'p1', prPid: '', name: 'Test team', joined: true, token: 'old-token', sessionId: 's-old', gameId: 'g-new',
            colour: true, total: 0, rank: 0, playersCount: 1, q: null, choice: null, locked: false, lastPts: 0, cdTimer: null, ended: false };
  var AR = { room: null, hash: 'oldhash', gameId: '', waiting: {}, n: 0, off: false, asking: false };
  var joins = 0, posts = [], dom = makeDom(), kicked = false, presenceAsked = [], connects = [], closed = 0;
  function ensureJoined() {
    joins++;
    return Promise.resolve().then(function () { P.token = 'new-token'; P.sessionId = 's-new'; store['vp-ttoken-72USMR'] = 'new-token'; store['vp-tsess-72USMR'] = 's-new'; });
  }
  // The Worker, as it now answers: last night's token is refused with rejoin:true, tonight's is recorded.
  function sendAnswer(gameId, i, qseq) {
    posts.push({ game: gameId, i: i, qseq: qseq, token: P.token });
    if (kicked) { var k = new Error('You have been removed from this game'); k.status = 403; return Promise.reject(k); }
    if (P.token !== 'new-token') { var e = new Error('Player is not in this game'); e.status = 403; e.rejoin = true; return Promise.reject(e); }
    return Promise.resolve({ ok: true, recorded: true });
  }
  var presence = { s_new: true };
  function fetch(url) {
    presenceAsked.push(url);
    var s = (/[?&]s=([^&]+)/.exec(url) || [])[1];
    var body = { answers: true };
    if (s) body.session_ok = (s === 's-new');
    return Promise.resolve({ ok: true, json: function () { return Promise.resolve(body); } });
  }
  var VPRoom = { connect: function (api, name) { connects.push({ name: name, token: P.token }); return { close: function () { closed++; }, state: function () { return 'open'; } }; } };
  var src = 'var _prPhone=null, _rejoinP=null;\n' + liftAll(PLAY, ['onMsg', 'nightChanged', 'dropStaleJoin', 'rejoinNow', 'answer', 'ansRoom'], 'trivia/play.html') +
            '\n; return { onMsg: onMsg, answer: answer, ansRoom: ansRoom };';
  var env = { P: P, AR: AR, $: dom.$, window: { VPRoom: VPRoom }, VPRoom: VPRoom, VP_GAME_API: 'https://game.test', fetch: fetch, localStorage: ls, ensureJoined: ensureJoined,
              ansHash: function () { if (P.token) AR.hash = 'h-' + P.token; },
              prForMe: function () { return true; }, announce: function () {}, takeName: function () {}, useGame: function (id) { if (id) P.gameId = id; },
              showWait: function () {}, sayAlive: function () {}, stopCd: function () {}, lockOut: function () {}, unpick: function () {}, tickCd: function () {},
              showResult: function () {}, pullScore: function () {}, showFinal: function () {}, paintPicked: function () {}, send: function () {},
              renderQuestion: function (m) { P.q = { qseq: m.qseq, options: m.options || [], endsAt: m.endsAt, restored: false }; P.choice = null; P.locked = false; },
              sendAnswer: sendAnswer, loadAns: function () { return null; }, saveAns: function () {}, setTimeout: function (f) { f(); return 0; } };
  var names = Object.keys(env);
  var phone = new Function(names.join(','), src).apply(null, names.map(function (k) { return env[k]; }));

  // An older console: no session_id on "started" or the question, so nightChanged cannot fire.
  phone.onMsg({ t: 'started', fmt: 'trivia', game_id: 'g-new', question_count: 3, colour: true });
  phone.onMsg({ t: 'question', fmt: 'trivia', game_id: 'g-new', qseq: 1, qi: 1, qtotal: 3, text: 'Q1', options: ['A', 'B', 'C', 'D'], endsAt: Date.now() + 20000 });
  show('a. CONTROL: an older console\'s messages leave the closed night\'s token in place (nothing told the phone)', joins === 0 && P.token === 'old-token', JSON.stringify({ joins: joins, token: P.token }));
  phone.answer(2);
  await flush();
  show('b. the Worker refuses last night\'s token, the phone re-joins tonight\'s session ONCE (same pid)', joins === 1 && P.token === 'new-token' && P.sessionId === 's-new', JSON.stringify({ joins: joins, token: P.token, sess: P.sessionId }));
  show('c. and the SAME tap goes again with tonight\'s token: two posts, the second recorded', posts.length === 2 && posts[0].token === 'old-token' && posts[1].token === 'new-token' && posts[1].i === 2 && posts[1].qseq === 1 && posts[1].game === 'g-new',
       JSON.stringify(posts));
  show('d. and the phone says "Answer in!", not "Player is not in this game"', dom.$('pStatus').textContent === 'Answer in! Good luck.', dom.$('pStatus').textContent);

  // A second refusal of the same kind is shown, not looped on.
  P.token = 'old-token'; P.sessionId = 's-old'; posts = [];
  phone = new Function(names.join(','), src).apply(null, names.map(function (k) { return k === 'ensureJoined' ? function () { joins++; P.token = 'still-old'; return Promise.resolve(); } : env[k]; }));
  phone.onMsg({ t: 'question', fmt: 'trivia', game_id: 'g-new', qseq: 2, qi: 2, qtotal: 3, text: 'Q2', options: ['A', 'B', 'C', 'D'], endsAt: Date.now() + 20000 });
  var j0 = joins;
  phone.answer(1);
  await flush();
  show('e. a re-join that does not cure it is tried ONCE: two posts, one re-join, then the refusal is shown', posts.length === 2 && joins === j0 + 1 && dom.$('pStatus').textContent === 'Player is not in this game',
       JSON.stringify({ posts: posts.length, joins: joins - j0, said: dom.$('pStatus').textContent }));
  kicked = true; posts = []; P.token = 'new-token'; P.sessionId = 's-new'; j0 = joins;
  phone.onMsg({ t: 'question', fmt: 'trivia', game_id: 'g-new', qseq: 3, qi: 3, qtotal: 3, text: 'Q3', options: ['A', 'B', 'C', 'D'], endsAt: Date.now() + 20000 });
  phone.answer(0);
  await flush();
  show('f. CONTROL: a removed player is NOT re-joined (one post, no join, "removed" shown)', posts.length === 1 && joins === j0 && /removed/.test(dom.$('pStatus').textContent), JSON.stringify({ posts: posts.length, said: dom.$('pStatus').textContent }));
  kicked = false;

  // THE ROOM ROAD: the phone names its night when it asks the answers room; a stale one re-joins first.
  phone = new Function(names.join(','), src).apply(null, names.map(function (k) { return env[k]; }));   // env.ensureJoined: the real-shaped re-join to s-new
  P.token = 'old-token'; P.sessionId = 's-old'; P.gameId = 'g-new'; AR.room = null; AR.gameId = ''; AR.off = false; AR.asking = false; AR.staleFor = undefined; presenceAsked = []; connects = [];
  var jr = joins;
  phone.ansRoom();
  await flush();
  show('g. the answers room is asked with the night this phone\'s token came from (s=s-old)', /[?&]s=s-old\b/.test(presenceAsked[0] || '') && /room=vpa-g-new/.test(presenceAsked[0] || ''), JSON.stringify(presenceAsked));
  show('h. told that is not this game\'s night, it does NOT take the room with the stale token, and re-joins', connects.every(function (c) { return c.token !== 'old-token'; }) && joins === jr + 1 && P.token === 'new-token',
       JSON.stringify({ connects: connects, joins: joins - jr, token: P.token }));
  show('i. then asks again as tonight\'s night (s=s-new) and takes the room with tonight\'s token', presenceAsked.length === 2 && /[?&]s=s-new\b/.test(presenceAsked[1]) && connects.length === 1 && connects[0].token === 'new-token' && AR.gameId === 'g-new',
       JSON.stringify({ asked: presenceAsked, connects: connects }));
  // A socket open under the old token goes when the token goes (the room keeps a socket to its first hash).
  var c0 = closed;
  phone.onMsg({ t: 'started', fmt: 'trivia', game_id: 'g-next', session_id: 's-third', question_count: 3 });
  await flush();
  show('j. a night change closes the socket the old token answered on', closed === c0 + 1, closed - c0);
})();

// YOUR OWN: the set's questions say which came from the library
reset();
var MINE = '88888888-8888-4888-8888-888888888888';
DB.vp_question_sets.push({ id: MINE, title: 'Our night', owner_venue_id: VENUE, visibility: 'venue', question_count: 3 });
DB.vp_questions.push({ id: 'm1', set_id: MINE, seq: 1, question: 'Library question 2, with "quotes"', options: ['A', 'B', 'C', 'D'], correct_index: 0, category: 'Movies & TV' });
DB.vp_questions.push({ id: 'm2', set_id: MINE, seq: 2, question: 'Library question 5, with "quotes"', options: ['A', 'B', 'C', 'D'], correct_index: 0, category: 'World History' });
DB.vp_questions.push({ id: 'm3', set_id: MINE, seq: 3, question: 'Who pours the best schooner in town?', options: ['A', 'B', 'C', 'D'], correct_index: 0, category: 'Local' });
r = await callR(handleTriviaSetQuestions, req('', 'https://w/host/trivia/set/questions?set=' + MINE));
var own = r.body.questions ? r.body.questions.map(function (q) { return q.own; }) : null;
show('c. the set\'s questions say which the host wrote: library, library, own', JSON.stringify(own) === '[false,false,true]', JSON.stringify(own));

/* ---- END GAME FROM THE PODIUM (live play at Test Charlie, 27 Oct 2026) ----
   The quiz was over (status "ended", winners on the wall). End game sent idle and to_ads, the TV said
   tv_here back, and reassertToTv() answered with the podium again: the wall stayed on WINNERS TONIGHT
   for ever. RUN the real endGameToAds() and then the real reassertToTv() against it. */
print('\nEND GAME FROM THE PODIUM resets the console, so the TV is not handed the podium straight back');
(function () {
  var sent = [], b = [], closed = [];
  var G = { status: 'ended', board: [{ name: 'Test team', score: 148 }], current: null, gameId: 'g1', podiumHeld: true, podiumHoldT: 7, tick: null, setTitle: 'Anime' };
  var src = 'function stopFinale(){}\n' + lift(HOSTP, 'endGameToAds', 'trivia/host.html') + '\n' + lift(HOSTP, 'reassertToTv', 'trivia/host.html') + '\n; return { end: endGameToAds, reassert: reassertToTv };';
  var fx = new Function('G', 'bcast', 'send', 'closeNight', 'endRound', 'clearTick', 'clearTimeout', 'clearTrivia', 'renderConsole', 'playerCount', 'remainingSecs', 'isDouble', src)(
    G, function (m) { b.push(m.t); }, function (m) { sent.push(m.t); }, function (e) { closed.push(e); }, function () { throw new Error('endRound must not run: no round in progress'); },
    function () {}, function () {}, function () { G.cleared = true; }, function () { G.rendered = true; }, function () { return 1; }, function () { return 0; }, function () { return false; });
  var live = fx.end();
  show('a. End game with the quiz over: no round to end, idle then to_ads to the room, the night closed', live === false && JSON.stringify(b) === '["idle","to_ads"]' && closed.length === 1, [live, b, closed.length]);
  show('b. the console is back at setup, the podium hold dropped, the board and the saved quiz cleared', G.status === 'setup' && G.board.length === 0 && G.podiumHeld === false && G.gameId === '' && G.cleared === true && G.rendered === true, G);
  fx.reassert();
  show('c. so when the TV says tv_here a moment later, the console does NOT put the podium back on the wall', sent.length === 0, sent);
  /* and the same call mid-question ends the round the old way */
  var G2 = { status: 'question', board: [], current: {}, gameId: 'g2' }, ended = 0;
  var fx2 = new Function('G', 'bcast', 'send', 'closeNight', 'endRound', 'clearTick', 'clearTimeout', 'clearTrivia', 'renderConsole', 'playerCount', 'remainingSecs', 'isDouble', src)(
    G2, function () {}, function () {}, function () {}, function () { ended++; G2.status = 'setup'; return 'p'; }, function () {}, function () {}, function () {}, function () {}, function () { return 0; }, function () { return 0; }, function () { return false; });
  show('d. CONTROL: End game mid-question still ends the round through endRound()', fx2.end() === true && ended === 1, [ended, G2.status]);
})();

/* ---- COMING BACK TO THE CONSOLE DURING THE ROUND INTRO (review 30 Nov 2026) ----
   The status stays "reveal" for the 2.6 s "Round N Double points" card. A host who left the console tab and
   came back inside it made reassertToTv() re-send the old answer with no board:false: the TV cut the intro
   short, painted the answer again and armed its own roll to the board. RUN the real reassertToTv(). */
print('\nCOMING BACK DURING THE ROUND INTRO: the console never puts the old answer over the intro');
(function () {
  var src = lift(HOSTP, 'reassertToTv', 'trivia/host.html') + '\n; return reassertToTv;';
  function run(G) {
    var sent = [];
    var fn = new Function('G', 'send', 'withFin', 'playerCount', 'remainingSecs', 'tvCountdown', 'isDouble', 'dRound', 'sendFinale', src)(
      G, function (m) { sent.push(m); }, function (o) { return o; }, function () { return 3; }, function () { return 12; },
      function () { return true; }, function () { return true; }, function () { return 2; }, function () {});
    fn();
    return sent;
  }
  var cur = { qseq: 10, qi: 10, correctIndex: 1, options: ['A', 'B', 'C', 'D'], text: 'Q10', endsAt: 0 };
  var board = [{ display_name: 'Quiz Kids', points: 30 }];
  var a = run({ status: 'reveal', introOn: true, current: cur, board: board, setTitle: 'Night' });
  var ts = a.map(function (m) { return m.t; });
  show('a. during the round intro the old answer is NOT sent again (the intro is not cut short)', ts.indexOf('reveal') < 0 && ts.indexOf('question') < 0, JSON.stringify(ts));
  var b = run({ status: 'reveal', introOn: false, current: cur, board: board, setTitle: 'Night' });
  var rv = b.filter(function (m) { return m.t === 'reveal'; });
  show('b. outside the intro the answer is sent again, once, the board left under it', rv.length === 1 && rv[0].qseq === 10 && rv[0].leaderboard === board, JSON.stringify(b));
  show('c. and with board:false, so the TV never rolls to the board by itself (as the TV\'s hello path)', rv.length === 1 && rv[0].board === false, JSON.stringify(rv));
  var q = run({ status: 'question', introOn: false, current: cur, board: board, setTitle: 'Night', qtotal: 20 });
  var qq = q.filter(function (m) { return m.t === 'question'; });
  show('d. CONTROL: mid-question the question is still put back, unchanged, with no board:false on it', qq.length === 1 && qq[0].qseq === 10 && !('board' in qq[0]) && q.filter(function (m) { return m.t === 'reveal'; }).length === 0, JSON.stringify(q.map(function (m) { return m.t; })));
  var s = run({ status: 'setup', introOn: false, current: null, board: [] });
  show('e. CONTROL: at setup nothing is sent', s.length === 0, JSON.stringify(s));
})();

/* ---- NO EMPTY-STATE WORDS ON THE WALL (Dean, 3 Nov 2026) ----
   "We also shouldn't have something saying no scores yet on our screen." The reveal strip and the full
   leaderboard both painted "No scores yet" when the board was empty. RUN the real renderRows and
   renderBoardPaged out of screen.html with an empty board and read every word they paint. */
print('\nNO EMPTY-STATE WORDS: an empty board paints nothing on the venue TV');
(function () {
  function node(tag, cls, html) {
    return { tag: tag, className: cls || '', innerHTML: html == null ? '' : String(html), textContent: '', kids: [],
      classList: { add: function () {}, remove: function () {} }, appendChild: function (k) { this.kids.push(k); } };
  }
  function words(n) { var t = (n.innerHTML || '') + ' ' + (n.textContent || ''); n.kids.forEach(function (k) { t += ' ' + words(k); }); return t.replace(/\s+/g, ' ').trim(); }
  var els = {};
  function $(id) { return els[id] || (els[id] = node('div', '', '')); }
  function el(tag, cls, html) { return node(tag, cls, html); }
  function esc(s) { return String(s); }
  var timers = [];
  var f = new Function('$', 'el', 'esc', 'TV_BOARD_ROWS', 'setInterval', 'clearInterval',
    'var boardPageTimer=null;\n' + liftAll(SCREEN, ['sharedRanks', 'renderRows', 'stopBoardPaging', 'boardPages', 'renderBoardPaged'], 'trivia/screen.html') +
    '; return { rows: renderRows, board: renderBoardPaged };');
  var fx = f($, el, esc, 6, function (fn) { timers.push(fn); return timers.length; }, function () {});
  var strip = node('div', '', 'old');
  fx.rows(strip, [], 5);
  show('a. the reveal strip under the answers paints no words when nobody has scored', words(strip) === '' && strip.kids.length === 0, JSON.stringify(words(strip)));
  fx.board('Leaderboard', []);
  show('b. the full leaderboard paints no rows and no words under its title when nobody has scored', words($('tvBoardRows')) === '' && $('tvBoardRows').kids.length === 0, JSON.stringify(words($('tvBoardRows'))));
  show('c. the title still reads Leaderboard', $('tvBoardTitle').textContent === 'Leaderboard', $('tvBoardTitle').textContent);
  show('d. no "scores yet" wording anywhere in the shipped trivia TV screen', !/scores yet/i.test(SCREEN));
  var strip2 = node('div', '', '');
  fx.rows(strip2, [{ name: 'Quizzly Bears', points: 300 }, { name: 'Team B', points: 100 }], 5);
  show('e. CONTROL: with scores the strip paints both teams', strip2.kids.length === 2 && /Quizzly Bears/.test(words(strip2)), words(strip2));
  fx.board('Leaderboard', [{ name: 'Quizzly Bears', points: 300 }]);
  show('f. CONTROL: with scores the leaderboard paints the team', $('tvBoardRows').kids.length === 1 && /Quizzly Bears/.test(words($('tvBoardRows'))), words($('tvBoardRows')));
})();

/* ---- THE REVEAL (tv-audit, 3 Nov 2026) RETIRED in release/4nov: trivia's new look (feature/newlook-trivia-4nov,
   Dean's 3 Nov mock-ups) replaces that reveal with ONE GRID for question and reveal, so the question stays in the
   same place, and lights the right card green. tools/test-trivia-newlook.js and trivia-newlook-in-chrome.test.py
   check it now. ---- */

/* ---- THE PUNTERS RECKON BOARD CARRIES THE PLAIN VENUEPLAY CORNER (Dean, 3 Nov 2026) ---- */
print('\nPUNTERS RECKON: the plain venueplay corner, never "tv"');
(function () {
  var PR = readFile('venueplay/app/topanswers/screen.html');
  var body = PR.replace(/<!--[\s\S]*?-->/g, '');
  var m = /<div class="tv-corner-wrap">\s*<div class="tv-corner">\s*<span class="vn"><svg class="vp-wm"[^>]*data-vp-mark="wordmark"/.test(body);
  show('a. the board page carries the venueplay wordmark in the corner, from the one mark file', m);
  show('b. in its own full-screen layer above the board', /\.tv-corner-wrap\{position:fixed;inset:0;container-type:inline-size;pointer-events:none;z-index:6\}/.test(body) && /\.tv-corner\{position:absolute;top:2cqw;right:1\.2cqw/.test(body));
  show('c. a live game never says tv in the corner', !/<div class="tv-corner">[\s\S]{0,4000}?>\s*tv\s*</.test(body.slice(body.indexOf('<div class="tv-corner-wrap">'), body.indexOf('<div class="tv-corner-wrap">') + 4000)));
})();

print('\n' + (bad ? 'FAIL ' + bad + ' of ' + ran : 'ALL ' + ran + ' CHECKS PASSED'));
if (bad) throw new Error(bad + ' failed');
})().catch(function (e) { print('FAIL the suite threw: ' + e + '\n' + (e && e.stack)); throw e; });
