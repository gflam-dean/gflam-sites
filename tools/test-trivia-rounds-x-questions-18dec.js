/* ROUNDS A NIGHT GO THROUGH: ONE MEANING FOR TRIVIA'S ROUNDS AND QUESTIONS (Mick, Erica Hotel; Dean, 18 Dec 2026).

   THE FAULT. The setup wizard and Change setup ask "Rounds a night" (game_prefs.trivia.rounds) and "Questions a round"
   (game_prefs.trivia.count). The trivia console read count as the WHOLE phone night, a round every 10, so a venue that answered
   3 rounds of 10 got a 10-question night, no rounds 2 and 3, no board between rounds. Picking a category wrote over the saved
   number, and Change setup never saved an untouched "Rounds a night".

   THE RULE NOW. count = questions a round, rounds = rounds a night, everywhere.
     - rounds saved: a phone night plays min(100, the category, rounds x count), a round break every count, and the Worker is told
       phone_round_size = count (the double points last round is the last count questions).
     - no rounds saved (an older venue): exactly as before (count is the whole night, a round every 10).
     - the console never saves rounds for a venue with none (the photo panel's "Rounds tonight" stays on the device), and the
       setup screens save rounds and count together (a default is never half a pair).

   RUNS the real code: app/trivia/host.html's functions lifted and run against a fake page, startRound's /host/game body handed
   to the REAL game Worker (tools/rig-game-worker.js, handleHostGame), and vp-setup-help.js + vp-gamesetup.js loaded whole.

   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-trivia-rounds-x-questions-18dec.js */
load('tools/rig-game-worker.js');
var window = globalThis;
load('venueplay/app/vp-paper-style.js');
load('venueplay/app/vp-papersheet.js');
var HOST = readFile('venueplay/app/trivia/host.html');
var HELP = readFile('venueplay/app/vp-setup-help.js'), GS = readFile('venueplay/app/vp-gamesetup.js');
var ran = 0, bad = 0;
function check(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (extra !== undefined && !c ? '   -> ' + JSON.stringify(extra).slice(0, 400) : '')); if (!c) bad++; }
function liftFrom(src, name) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) return '';
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k) + '\n';
}
var NAMES = ['roundsSet', 'perWant', 'nightTotal', 'phoneRoundSize', 'gameQs', 'shapeWords', 'effectiveCount', 'paintRoundQs', 'syncSetCount',
  'paperKey', 'paperTeams', 'paperPrintedInfo', 'paperThisRound', 'renderPaperSetup', 'ptRounds', 'ptRoundSize', 'ptRoundsKey', 'ptSetRounds', 'readSettings',
  'triviaPrefs', 'applyTriviaPrefs', 'doubleModeOf', 'dblRoundLen', 'dblRoundsTonight', 'dblRange', 'doubleWords', 'paperNight', 'paperLayouts',
  'sheetShape', 'roundEnds', 'roundOf', 'startRound', 'gameOnAsk'];
check('every console function this suite runs is in host.html', NAMES.every(function (n) { return liftFrom(HOST, n); }), NAMES.filter(function (n) { return !liftFrom(HOST, n); }));
var LIFTED = NAMES.map(function (n) { return liftFrom(HOST, n); }).join('');

/* ---------------------------------------------------------------- the Worker ---------------------------------------------------------------- */
var SESSION = '33333333-3333-4333-8333-333333333333', VENUE = '55555555-5555-4555-8555-555555555555';
var SET = '44444444-4444-4444-8444-444444444444';
venueInFreeMonth = async function () { return false; };
checkWeeklyFormatLimit = async function () { return null; };
stampWeeklyFormat = async function () {};
function wreset(setSize) {
  DB = {
    vp_sessions: [{ id: SESSION, venue_id: VENUE, join_code: 'ACDEFG', status: 'lobby', plan_cap_at_start: 0, paper: null, created_at: '2026-12-18T08:00:00Z' }],
    vp_venues: [{ id: VENUE, name: 'Erica Hotel', slug: 'erica-hotel', timezone: 'Australia/Brisbane', status: 'active', created_at: '2026-01-01T00:00:00Z' }],
    vp_venue_settings: [{ venue_id: VENUE, game_prefs: { trivia: {} } }],
    vp_venue_screen: [], vp_players: [], vp_games: [], vp_trivia_games: [], vp_trivia_answers: [], vp_questions: [], vp_admin_audit: [], vp_asked_questions: [],
    v_vp_trivia_leaderboard: [], vp_question_sets: [{ id: SET, title: 'Set', owner_venue_id: null, visibility: 'library', question_count: setSize }]
  };
  for (var i = 1; i <= setSize; i++) DB.vp_questions.push({ id: 'q-' + i, set_id: SET, seq: i, question: 'Q' + i, options: ['A', 'B', 'C', 'D'], correct_index: i % 4, points: 100, time_limit_s: 20 });
}
async function call(fn, body) { BODY = body; try { return await fn({ url: 'https://x.test/', method: 'POST', headers: { get: function () { return null; } } }, ENV, json); } catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; } }
function game() { return DB.vp_games[DB.vp_games.length - 1]; }
async function flush() { for (var i = 0; i < 60; i++) await Promise.resolve(); }

/* ---------------------------------------------------------------- the console ---------------------------------------------------------------- */
function Elt(id) { var v = ''; Object.defineProperty(this, 'value', { get: function () { return v; }, set: function (x) { v = String(x); } });   // a real input keeps a string
  this.id = id; this.textContent = ''; this.innerHTML = ''; this.style = {}; this.checked = false; this.options = []; this.selectedIndex = 0; this.disabled = false;
  var cls = {}; this.classList = { add: function (c) { cls[c] = 1; }, remove: function (c) { delete cls[c]; }, toggle: function (c, on) { if (on) cls[c] = 1; else delete cls[c]; }, contains: function (c) { return !!cls[c]; } }; }
Elt.prototype.getAttribute = function () { return null; };
function Opt(id, n, own) { return { value: id, getAttribute: function (k) { return k === 'data-count' ? String(n) : k === 'data-own' ? (own ? '1' : '0') : k === 'data-title' ? 'Set' : null; } }; }
/* o: { prefs, set (category size), own, count (the box before prefs), photoTeams, printed (typed sheets' info), worker: true } */
function Console(o) {
  o = o || {};
  var C = { els: {}, posts: [], errors: [], LS: {}, queued: 0 };
  var $ = function (id) { return C.els[id] || (C.els[id] = new Elt(id)); };
  $('cfgCount').value = String(o.count || 10); $('cfgTime').value = '30'; $('cfgBase').value = '100'; $('cfgDoubleLast').value = '10';
  var sel = $('setSel'); sel.options = [Opt(SET, o.set == null ? 2720 : o.set, !!o.own)]; sel.value = SET; sel.selectedIndex = 0;
  var G = { venueId: VENUE, sessionId: '', status: 'setup', prefRounds: 0, prefCount: 0, questionCount: 0, paperPhoto: false, nightRounds: 4, speedBonus: true,
    doublePoints: !!o.double, doubleMode: 'round', doubleRound: 0, doubleLast: 10, colour: true, roundType: 'trivia', busy: false, board: [], gameId: '' };
  var ls = { getItem: function (k) { return C.LS[k] == null ? null : C.LS[k]; }, setItem: function (k, v) { C.LS[k] = String(v); } };
  if (o.printed) C.LS['vpPaperT-' + SESSION] = JSON.stringify(o.printed);
  var PH = { teamCount: function () { return o.photoTeams || 0; }, plan: function () { return {}; }, paintSetup: function () {}, refresh: function () {} };
  var win = { VPPaperSheet: VPPaperSheet, VPPaperPhoto: PH };
  var over = {
    G: G, $: $, DEMO: false, window: win, vpAsk: function () { return Promise.resolve(false); }, localStorage: ls, VPPaperSheet: VPPaperSheet, VPPaperPhoto: PH,
    queueTriviaPrefs: function () { C.queued++; }, hostError: function (m) { C.errors.push(m); },
    openSession: function () { G.sessionId = SESSION; return Promise.resolve(); },
    apiPost: function (path, body) {
      C.posts.push({ path: path, body: JSON.parse(JSON.stringify(body)) });
      if (path === '/host/game' && o.worker) return (C.pending = call(handleHostGame, body).then(function (r) { C.reply = r; if (r.status !== 200) throw new Error(r.body.error); return r.body; }));
      return (C.pending = Promise.resolve({ game_id: 'g1', question_count: body.question_count, round_size: body.round_size, paper: !!body.paper }));
    },
    setFromUrl: function () { return ''; }
  };
  function spy() { return function () { return undefined; }; }
  var scope = new Proxy({}, {
    has: function (t, k) { if (typeof k === 'symbol') return false; if (k in over) return true; return !(k in globalThis); },
    get: function (t, k) { if (k === Symbol.unscopables) return undefined; return (k in over) ? over[k] : spy(); },
    set: function (t, k, v) { over[k] = v; return true; }
  });
  C.f = (new Function('__scope', 'with(__scope){ ' + LIFTED + ' return { ' + NAMES.map(function (n) { return n + ':' + n; }).join(',') + ' }; }'))(scope);
  C.G = G; C.$ = $;
  // as the real page does: the categories load (syncSetCount), then the venue's saved setup (applyTriviaPrefs)
  C.f.syncSetCount();
  if (o.prefs) C.f.applyTriviaPrefs(o.prefs);
  C.box = function (n) { $('cfgCount').value = String(n); C.f.paintRoundQs(); };
  C.start = async function () { G.sessionId = SESSION; C.f.startRound(); await flush(); if (C.pending) { try { await C.pending; } catch (e) {} } await flush(); return C.posts.filter(function (p) { return p.path === '/host/game'; }).pop(); };
  return C;
}
function breaks(G) { var out = []; for (var qi = 1; qi <= G.qtotal; qi++) { var Rf = new Function('G', liftFrom(HOST, 'roundEnds') + 'return roundEnds;')(G); if (Rf(qi)) out.push(qi); } return out; }

(async function () {
  print('\n1. an older venue (no rounds saved) plays exactly as before');
  var L = Console({ prefs: { count: 30 }, set: 2720 });
  check('no rounds saved: not a rounds night', L.f.roundsSet() === false);
  check('Questions 30 is the whole night: 30 questions, a round every 10', L.f.gameQs() === 30 && L.f.phoneRoundSize() === 10, [L.f.gameQs(), L.f.phoneRoundSize()]);
  check('the box keeps its whole-night words, and tonight\'s shape says so', L.$('cfgCountLabel').textContent === 'Number of questions' && L.$('cfgShape').textContent === '30 questions tonight, a round every 10.' && L.$('setupQs').innerHTML.indexOf('30 ') === 0, [L.$('cfgCountLabel').textContent, L.$('cfgShape').textContent]);
  check('the console never saves rounds for it', !('rounds' in L.f.triviaPrefs()) && L.f.triviaPrefs().count === 30, L.f.triviaPrefs());
  wreset(40);
  var LW = Console({ prefs: { count: 30 }, set: 40, worker: true });
  var lp = await LW.start();
  check('Start round asks the Worker for 30 questions with rounds of 10, as before', lp && lp.body.question_count === 30 && lp.body.phone_round_size === 10, lp && lp.body);
  check('the Worker\'s game: 30 questions, round 10; the console breaks at 10, 20, 30', game().config.round_size === 10 && LW.G.qtotal === 30 && LW.G.rs === 10 && breaks(LW.G).join() === '10,20,30', [game().config.round_size, LW.G.qtotal, LW.G.rs]);
  var L10 = Console({ prefs: { count: 10 } });
  check('Questions 10, nothing else saved: 10 questions, one round', L10.f.gameQs() === 10 && L10.$('cfgShape').textContent === '10 questions tonight, one round.', L10.$('cfgShape').textContent);
  var LP = Console({ set: 40 });
  check('picking a 40-question library set fills the box with 40, as before', LP.$('cfgCount').value === '40' && LP.f.gameQs() === 40);
  var LB = Console({ set: 2720, count: 25 });
  check('picking a big bank starts the box at 10, as before', LB.$('cfgCount').value === '10');

  print('\n2. a wizard venue: 3 rounds of 10 is 30 questions, a break at 10 and 20');
  var W = Console({ prefs: { rounds: 3, count: 10 }, set: 2720 });
  check('rounds saved: a rounds night', W.f.roundsSet() === true && W.G.prefRounds === 3);
  check('30 questions, a round every 10', W.f.gameQs() === 30 && W.f.phoneRoundSize() === 10, [W.f.gameQs(), W.f.phoneRoundSize()]);
  check('the box says "Questions a round", and tonight\'s shape "3 rounds of 10 = 30 questions."', W.$('cfgCountLabel').textContent === 'Questions a round' && W.$('cfgShape').textContent === '3 rounds of 10 = 30 questions.' && W.$('cfgShape').style.display === '', [W.$('cfgCountLabel').textContent, W.$('cfgShape').textContent]);
  check('the Questions box shows the night: 30 of the bank', /^30 <small/.test(W.$('setupQs').innerHTML), W.$('setupQs').innerHTML);
  check('the words have no em or en dashes', !/[–—]/.test(W.$('cfgShape').textContent + W.$('cfgCountNote').textContent + W.$('cfgCountLabel').textContent));
  check('the console saves questions a round, never the rounds it merely loaded (Change setup elsewhere is not undone)', !('rounds' in W.f.triviaPrefs()) && W.f.triviaPrefs().count === 10, W.f.triviaPrefs());
  W.$('cfgTime').value = '45';
  check('touching another setting (time) still sends no rounds', !('rounds' in W.f.triviaPrefs()) && W.f.triviaPrefs().time_s === 45);
  wreset(40);
  var WW = Console({ prefs: { rounds: 3, count: 10 }, set: 40, worker: true });
  var wp = await WW.start();
  check('Start round asks the Worker for 30 questions, phone_round_size 10', wp && wp.body.question_count === 30 && wp.body.phone_round_size === 10 && wp.body.paper === false, wp && wp.body);
  check('the Worker\'s game is 30 questions in rounds of 10', game().config.question_seqs.length === 30 && game().config.round_size === 10 && WW.reply.body.round_size === 10, [game().config.question_seqs.length, game().config.round_size]);
  check('the console\'s round breaks (podium and board): after 10, 20 and the end at 30', WW.G.qtotal === 30 && WW.G.rs === 10 && breaks(WW.G).join() === '10,20,30', breaks(WW.G));
  var WR = new Function('G', liftFrom(HOST, 'roundOf') + 'return roundOf;')(WW.G);
  check('question 11 is round 2, question 21 round 3', WR(10) === 1 && WR(11) === 2 && WR(21) === 3 && WR(30) === 3);
  var W12 = Console({ prefs: { rounds: 4, count: 12 } });
  check('4 rounds of 12: 48 questions, a round every 12', W12.f.gameQs() === 48 && W12.f.phoneRoundSize() === 12 && W12.$('cfgShape').textContent === '4 rounds of 12 = 48 questions.');
  W12.box(15);
  check('the host changes the box to 15 tonight: 4 rounds of 15 = 60', W12.f.gameQs() === 60 && W12.$('cfgShape').textContent === '4 rounds of 15 = 60 questions.' && W12.f.triviaPrefs().count === 15 && !('rounds' in W12.f.triviaPrefs()));

  print('\n3. a category smaller than the night');
  var Sm = Console({ prefs: { rounds: 3, count: 10 }, set: 24 });
  check('24 questions in the category: 24 play, a round every 10', Sm.f.gameQs() === 24 && Sm.f.phoneRoundSize() === 10);
  check('and the shape says why', Sm.$('cfgShape').textContent === '3 rounds of 10 = 30 questions. This category has 24, so 24 play, a round every 10.', Sm.$('cfgShape').textContent);
  wreset(24);
  var SmW = Console({ prefs: { rounds: 3, count: 10 }, set: 24, worker: true });
  await SmW.start();
  check('the Worker plays all 24, rounds of 10: breaks at 10, 20, 24', game().config.question_seqs.length === 24 && SmW.G.rs === 10 && breaks(SmW.G).join() === '10,20,24', breaks(SmW.G));
  var S8 = Console({ prefs: { rounds: 3, count: 10 }, set: 8, own: true });
  check('an 8-question night of their own: 8 play, one round of 8', S8.f.gameQs() === 8 && S8.f.phoneRoundSize() === 8 && S8.$('cfgShape').textContent === '3 rounds of 10 = 30 questions. This category has 8, so 8 play, a round every 8.', S8.$('cfgShape').textContent);
  var Big = Console({ prefs: { rounds: 4, count: 15 }, set: 2720 });
  check('4 rounds of 15 is 60: a rounds night still (the guard stops above 15 a round)', Big.f.roundsSet() === true && Big.f.gameQs() === 60 && Big.f.phoneRoundSize() === 15 && Big.$('cfgShape').textContent === '4 rounds of 15 = 60 questions.', [Big.f.gameQs(), Big.$('cfgShape').textContent]);

  print('\n4. picking a category never writes over the venue\'s questions a round');
  var P = Console({ prefs: { rounds: 3, count: 12 }, set: 2720 });
  check('the saved 12 is in the box', P.$('cfgCount').value === '12');
  P.$('setSel').options = [Opt(SET, 40, false)]; P.f.syncSetCount();
  check('picking a 40-question library set keeps 12 (it used to fill 40)', P.$('cfgCount').value === '12' && P.f.gameQs() === 36, [P.$('cfgCount').value, P.f.gameQs()]);
  P.$('setSel').options = [Opt(SET, 2720, false)]; P.f.syncSetCount();
  check('picking a big bank keeps 12 (it used to reset to 10)', P.$('cfgCount').value === '12' && P.f.gameQs() === 36);
  P.$('setSel').options = [Opt(SET, 9, true)]; P.f.syncSetCount();
  check('picking their own 9-question night keeps 12 in the box and plays the 9 (capped at play time)', P.$('cfgCount').value === '12' && P.f.gameQs() === 9 && P.f.triviaPrefs().count === 12);
  check('the line that fills the box is skipped only for a rounds night', /if\(\$\("cfgCount"\) && G\.questionCount>0 && !roundsSet\(\)\)\{ \$\("cfgCount"\)\.value = /.test(liftFrom(HOST, 'syncSetCount')));

  print('\n5. double points: the last round is the last "questions a round"');
  var D = Console({ prefs: { rounds: 3, count: 12, double_points: true, double_mode: 'round', double_round: 0 }, set: 2720 });
  check('the console says the last round is questions 25 to 36', D.f.doubleWords() === 'The last round (questions 25 to 36) scores double, speed bonus included. A round is 12 questions.', D.f.doubleWords());
  wreset(40);
  var DW = Console({ prefs: { rounds: 3, count: 12, double_points: true, double_mode: 'round', double_round: 0 }, set: 40, worker: true });
  var dp = await DW.start();
  check('the Worker is told 36 questions, phone_round_size 12, the last round', dp.body.question_count === 36 && dp.body.phone_round_size === 12 && dp.body.double_round === 0 && dp.body.double_points === true, dp.body);
  var sq = game().config.question_seqs;
  check('the Worker doubles questions 25 to 36 (the last 12)', JSON.stringify(game().config.double_seqs) === JSON.stringify(sq.slice(24, 36)) && DW.reply.body.double_first_qi === 25 && DW.reply.body.double_round === 3, [DW.reply.body.double_first_qi, DW.reply.body.double_round]);
  wreset(40);
  var DL = Console({ prefs: { count: 30, double_points: true, double_mode: 'round', double_round: 0 }, set: 40, worker: true });
  check('an older venue: the console still says 21 to 30', DL.f.doubleWords() === 'The last round (questions 21 to 30) scores double, speed bonus included. A round is 10 questions.', DL.f.doubleWords());
  await DL.start();
  check('and the Worker still doubles 21 to 30', DL.reply.body.double_first_qi === 21 && game().config.double_seqs.length === 10);
  var D2 = Console({ prefs: { rounds: 3, count: 12, double_points: true, double_mode: 'round', double_round: 2 } });
  check('round 2 picked: questions 13 to 24', /^Round 2 \(questions 13 to 24\)/.test(D2.f.doubleWords()), D2.f.doubleWords());

  print('\n6. sheets marked by photo');
  var PL = Console({ prefs: { count: 40, paper_photo: true }, photoTeams: 3 });
  check('an older photo venue (no rounds): its 40 split into the 4 rounds tonight, 10 a round, as before', PL.G.paperPhoto === true && PL.f.gameQs() === 40 && PL.f.ptRoundSize() === 10 && PL.f.ptRounds() === 4, [PL.f.gameQs(), PL.f.ptRoundSize()]);
  PL.f.ptSetRounds(5);
  check('its "Rounds tonight" 5 stays on this device: never saved as trivia.rounds (its phone nights do not multiply)', PL.G.prefRounds === 0 && PL.f.roundsSet() === false && !('rounds' in PL.f.triviaPrefs()) && PL.LS['vpPtRounds:' + VENUE] === '5' && PL.queued === 0, [PL.G.prefRounds, PL.f.triviaPrefs(), PL.LS]);
  check('40 in 5 rounds: 8 a round', PL.f.ptRoundSize() === 8 && PL.f.gameQs() === 40);
  var PL2 = Console({ prefs: { count: 40, paper_photo: true }, photoTeams: 3 });
  PL2.LS['vpPtRounds:' + VENUE] = '5'; PL2.f.applyTriviaPrefs({ count: 40, paper_photo: true });
  check('the next load on that device reads its 5 back', PL2.G.nightRounds === 5);
  var PR = Console({ prefs: { rounds: 3, count: 10, paper_photo: true }, photoTeams: 3 });
  check('a photo venue with rounds saved: 3 rounds of 10 = 30, a round of 10', PR.G.nightRounds === 3 && PR.f.ptRoundSize() === 10 && PR.f.gameQs() === 30 && PR.$('cfgShape').textContent === '3 rounds of 10 = 30 questions.', [PR.G.nightRounds, PR.f.ptRoundSize(), PR.f.gameQs()]);
  PR.f.ptSetRounds(4);
  check('its "Rounds tonight" 4, changed on this console, IS its rounds a night: saved, with count', PR.G.prefRounds === 4 && PR.queued === 1 && PR.f.triviaPrefs().rounds === 4 && PR.f.triviaPrefs().count === 10 && PR.f.gameQs() === 40, PR.f.triviaPrefs());
  var P12 = Console({ prefs: { rounds: 12, count: 10, paper_photo: true }, photoTeams: 3 });
  check('rounds 12 saved: the photo panel shows 12 (not 4), and the night is 12 x 10 capped at 100', P12.G.nightRounds === 12 && P12.f.ptRounds() === 12 && P12.f.gameQs() === 100 && /^12 rounds of 10 = 120 questions\./.test(P12.$('cfgShape').textContent), [P12.G.nightRounds, P12.$('cfgShape').textContent]);
  P12.$('cfgTime').value = '40'; P12.box(12);
  check('touching another setting never writes the photo panel\'s rounds over the saved 12', !('rounds' in P12.f.triviaPrefs()) && P12.G.prefRounds === 12 && P12.queued === 0, P12.f.triviaPrefs());
  var P20 = Console({ prefs: { rounds: 20, count: 10, paper_photo: true }, photoTeams: 3 });
  check('rounds 20 saved: 20 shown; past what the sheets hold, so the plan (and the Worker, pt_too_long) refuses it', P20.G.nightRounds === 20 && /if\(_pl\.error\)\{ hostError\(_pl\.error\); return; \}/.test(liftFrom(HOST, 'startRound')));
  var pp = await PR.start();
  check('Start round: 40 questions, the photo round of 10, on paper', pp && pp.body.question_count === 40 && pp.body.round_size === 10 && pp.body.paper === true, pp && pp.body);
  var PN = Console({ prefs: { rounds: 3, count: 10, paper_photo: true }, photoTeams: 0 });
  check('photo marking on but no paper team tonight: a phone night of 3 rounds of 10', PN.f.gameQs() === 30 && PN.f.phoneRoundSize() === 10);

  print('\n7. typed paper sheets (photo marking off)');
  var printed = { teams: 2, roundSize: 10, questions: 10, rounds: 3, layouts: ['A'], sheets: [], played: [] };
  var TP = Console({ prefs: { rounds: 3, count: 10 }, printed: printed });
  TP.G.sessionId = SESSION;
  check('this round is on paper; each round is its own game of 10, on sheets of 3 rounds of 10', TP.f.paperThisRound() === true && TP.f.gameQs() === 10 && JSON.stringify(TP.f.paperNight()) === '{"rounds":3,"per":10}');
  check('the sheet words are as before', TP.f.sheetShape() === 'Each team gets one sheet for rounds 1 to 3 (10 questions a round).', TP.f.sheetShape());
  TP.f.paintRoundQs();
  check('tonight\'s shape says to start each round on its own', TP.$('cfgShape').textContent === '3 rounds of 10 = 30 questions. With paper sheets, start each round on its own.', TP.$('cfgShape').textContent);
  var tp = await TP.start();
  check('Start round: 10 questions, round 10, on paper', tp && tp.body.question_count === 10 && tp.body.round_size === 10 && tp.body.paper === true, tp && tp.body);
  var TL = Console({ prefs: { count: 10 }, printed: printed }); TL.G.sessionId = SESSION;
  check('an older venue on paper: one round of 10, sheets of the wizard\'s 3 rounds, as before', TL.f.gameQs() === 10 && JSON.stringify(TL.f.paperNight()) === '{"rounds":3,"per":10}');

  print('\n8. the setup screens save rounds and questions a round together');
  var W8 = {}; (new Function('window', HELP))(W8); (new Function('window', GS))(W8);
  var GSX = W8.VPGameSetup;
  var tq = W8.VPSetupHelp.byKey('trivia').settings.filter(function (s) { return s.key === 'rounds' || s.key === 'count'; });
  check('the wizard asks "Rounds a night" (3) and "Questions a round" (10)', tq.length === 2 && tq[0].label === 'Rounds a night' && tq[0].def === 3 && tq[1].label === 'Questions a round' && tq[1].def === 10);
  var dfl = W8.VPSetupHelp.defaults('trivia', {});
  check('the defaults hold both', dfl.rounds === 3 && dfl.count === 10);
  check('defaults for a venue with neither: both written', JSON.stringify(GSX.triviaPair('trivia', {}, { rounds: 3, count: 10, time_s: 30 })) === '{"rounds":3,"count":10,"time_s":30}');
  check('defaults for a venue with a count of its own (Questions 30, the whole night): rounds is NOT written beside it', JSON.stringify(GSX.triviaPair('trivia', { count: 30 }, { rounds: 3, time_s: 30 })) === '{"time_s":30}');
  check('and never half a pair the other way', JSON.stringify(GSX.triviaPair('trivia', { rounds: 4 }, { count: 10 })) === '{}');
  check('other games untouched', JSON.stringify(GSX.triviaPair('musical', { count: 30 }, { rounds: 3 })) === '{"rounds":3}');
  check('savePrefsAnswer\'s "only what is missing" runs the pair rule', /Object\.keys\(prefs\)\.forEach\(function \(k\) \{ if \(!Object\.prototype\.hasOwnProperty\.call\(have, k\)\) out\[k\] = prefs\[k\]; \}\);\s*triviaPair\(gkey, have, out\);\s*return send\(out\);/.test(GS));
  var d30 = GSX.haveDraft('trivia', { count: 30 }), d8 = GSX.haveDraft('trivia', { count: 8 }), d25 = GSX.haveDraft('trivia', { count: 25 }), dw = GSX.haveDraft('trivia', { rounds: 3, count: 12 });
  check('Change setup shows an older venue its night as it plays: Questions 30 -> 3 rounds of 10', d30.rounds === 3 && d30.count === 10, d30);
  check('Questions 8 -> 1 round of 8; 25 -> 3 rounds of 10', d8.rounds === 1 && d8.count === 8 && d25.rounds === 3 && d25.count === 10, [d8, d25]);
  check('a venue with rounds saved sees its own 3 and 12', dw.rounds === 3 && dw.count === 12);
  var SAVEL = (/\n(\s*var hadRounds = [^\n]*\n\s*if \(gkey === "trivia" && base && !hadRounds[^\n]*)/.exec(GS) || [])[1] || '';
  check('the Save button has the pair line', !!SAVEL, SAVEL);
  function saveSends(have, vals, send) { var opts = { have: have }, gkey = 'trivia', base = {}; (new Function('opts', 'gkey', 'vals', 'send', 'base', SAVEL))(opts, gkey, vals, send, base); return send; }
  check('rounds saved, only questions changed: just { count } (a count the console saved is not undone)', JSON.stringify(saveSends({ rounds: 3, count: 12 }, { rounds: 3, count: 20 }, { count: 20 })) === '{"count":20}');
  check('rounds saved, only rounds changed: just { rounds }', JSON.stringify(saveSends({ rounds: 3, count: 12 }, { rounds: 5, count: 12 }, { rounds: 5 })) === '{"rounds":5}');
  check('rounds saved, nothing changed: nothing sent (clicking through changes nothing)', JSON.stringify(saveSends({ rounds: 3, count: 12 }, { rounds: 3, count: 12 }, {})) === '{}');
  check('no rounds saved, count 25, only the prizes changed: rounds and count are NOT sent (25 is never made 3 x 10)', JSON.stringify(saveSends({ count: 25 }, { rounds: 3, count: 10, prizes: ['Jug'] }, { prizes: ['Jug'] })) === '{"prizes":["Jug"]}');
  check('no rounds saved, count 25, nothing changed: nothing sent', JSON.stringify(saveSends({ count: 25 }, { rounds: 3, count: 10 }, {})) === '{}');
  check('no rounds saved, rounds changed to 4: both sent, 4 x 10 (never 4 beside the stored 30)', JSON.stringify(saveSends({ count: 30 }, { rounds: 4, count: 10 }, { rounds: 4 })) === '{"rounds":4,"count":10}');
  check('no rounds saved, questions changed to 12: both sent, 3 x 12', JSON.stringify(saveSends({ count: 30 }, { rounds: 3, count: 12 }, { count: 12 })) === '{"count":12,"rounds":3}');
  check('a first run (nothing to compare with) sends every answer as before', (new Function('opts', 'gkey', 'vals', 'send', 'base', SAVEL + '; return send;'))({ have: null }, 'trivia', { rounds: 3, count: 10 }, { rounds: 3, count: 10 }, null).rounds === 3);

  print('\n9. the console reads the venue\'s rounds, and the Worker keeps them');
  var AP = liftFrom(HOST, 'applyTriviaPrefs');
  check('applyTriviaPrefs reads rounds (1 to 20) and count (1 to 100)', /var _pr=parseInt\(p\.rounds,10\); G\.prefRounds=\(_pr>=1 && _pr<=20\) \? _pr : 0;/.test(AP) && /var _pc=parseInt\(p\.count,10\); G\.prefCount=\(_pc>=1 && _pc<=100\) \? _pc : 0;/.test(AP));
  check('startRound sends question_count:gameQs() and phone_round_size:phoneRoundSize()', /question_count:gameQs\(\),/.test(liftFrom(HOST, 'startRound')) && /phone_round_size:phoneRoundSize\(\),/.test(liftFrom(HOST, 'startRound')));
  check('the Worker keeps rounds (1 to 20) and count (1 to 100) for trivia', cleanGamePrefs('trivia', { rounds: 3, count: 10 }).rounds === 3 && cleanGamePrefs('trivia', { rounds: 3, count: 10 }).count === 10 && !('rounds' in cleanGamePrefs('trivia', { rounds: 21 })));
  var DM = Console({ prefs: { rounds: 3, count: 10 } }); DM.f = DM.f;
  check('a demo is never a rounds night', (new Function('G', 'DEMO', liftFrom(HOST, 'roundsSet') + 'return roundsSet();'))({ prefRounds: 3 }, 'auto') === false);


  print('\n10. THE GUARD (audit M2): a box over 15 is a whole night, never read as rounds x questions');
  var G1 = Console({ prefs: { rounds: 3, count: 30 }, set: 2720 });
  check('rounds 3 beside count 30 (the console saved the night): 30 questions, a round every 10, not 90', G1.f.roundsSet() === false && G1.f.gameQs() === 30 && G1.f.phoneRoundSize() === 10 && G1.$('cfgShape').textContent === '30 questions tonight, a round every 10.', [G1.f.gameQs(), G1.$('cfgShape').textContent]);
  check('and its words are the whole-night words', G1.$('cfgCountLabel').textContent === 'Number of questions');
  var G2 = Console({ prefs: { rounds: 4, count: 40 }, set: 2720 });
  check('rounds 4 beside count 40: 40 questions, not 100', G2.f.gameQs() === 40 && G2.f.phoneRoundSize() === 10, [G2.f.gameQs(), G2.f.phoneRoundSize()]);
  wreset(60);
  var G1W = Console({ prefs: { rounds: 3, count: 30 }, set: 60, worker: true });
  var g1p = await G1W.start();
  check('Start round (3 x 30): the Worker is asked for 30, phone_round_size 10, and plays 30 with breaks at 10, 20, 30', g1p && g1p.body.question_count === 30 && g1p.body.phone_round_size === 10 && game().config.question_seqs.length === 30 && breaks(G1W.G).join() === '10,20,30', g1p && g1p.body);
  wreset(60);
  var G2W = Console({ prefs: { rounds: 4, count: 40 }, set: 60, worker: true });
  var g2p = await G2W.start();
  check('Start round (4 x 40): 40 questions, phone_round_size 10, breaks every 10', g2p && g2p.body.question_count === 40 && g2p.body.phone_round_size === 10 && game().config.question_seqs.length === 40 && breaks(G2W.G).join() === '10,20,30,40', g2p && g2p.body);
  var G3 = Console({ prefs: { rounds: 3, count: 10 }, set: 2720 });
  check('3 x 10 stays 30, a round every 10', G3.f.roundsSet() === true && G3.f.gameQs() === 30 && G3.f.phoneRoundSize() === 10);
  var G4 = Console({ prefs: { rounds: 5, count: 15 }, set: 2720 });
  check('5 x 15 (the edge) stays 75, a round every 15', G4.f.roundsSet() === true && G4.f.gameQs() === 75 && G4.f.phoneRoundSize() === 15);
  var G5 = Console({ prefs: { rounds: 20, count: 10 }, set: 2720 });
  check('20 x 10 stays 100 (capped) (a big rounds count is not a whole-night count)', G5.f.roundsSet() === true && G5.f.gameQs() === 100);
  var G6 = Console({ prefs: { rounds: 3, count: 10 }, set: 2720 });
  G6.box(16);
  check('a host who types 16 into the box tonight: whole night of 16, a round every 10', G6.f.roundsSet() === false && G6.f.gameQs() === 16 && G6.f.phoneRoundSize() === 10);
  check('and that save never re-sends rounds', !('rounds' in G6.f.triviaPrefs()) && G6.f.triviaPrefs().count === 16);
  G6.box(15);
  check('back to 15: a rounds night again, 3 x 15 = 45', G6.f.roundsSet() === true && G6.f.gameQs() === 45);
  var G7 = Console({ prefs: { rounds: 4, count: 40, paper_photo: true }, photoTeams: 3 });
  check('photo venue, rounds 4 beside count 40: 40 questions, a round of 10, 4 rounds tonight', G7.f.gameQs() === 40 && G7.f.ptRoundSize() === 10 && G7.f.ptRounds() === 4, [G7.f.gameQs(), G7.f.ptRoundSize(), G7.f.ptRounds()]);
  var G8 = Console({ prefs: { rounds: 3, count: 30, double_points: true, double_mode: 'round', double_round: 0 }, set: 2720 });
  check('double points last round for 3 x 30: questions 21 to 30 (a round is 10)', G8.f.doubleWords() === 'The last round (questions 21 to 30) scores double, speed bonus included. A round is 10 questions.', G8.f.doubleWords());
  check('the guard is the one function roundsSet, and its readers are not changed', /perWant\(\)<=15/.test(liftFrom(HOST, 'roundsSet')) && !/perWant\(\)<=15/.test(liftFrom(HOST, 'gameQs')));

  if (bad) { print('\n' + (ran - bad) + ' of ' + ran + ' checks pass'); throw new Error(bad + ' check(s) failed'); }
  print('\nALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('\nCRASH ' + (e && e.stack || e)); throw e; });
