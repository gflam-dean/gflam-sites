/* THE PINK SWEEP, DOUBLE POINTS LOOK C (Jobs row 290; Dean picked it, INBOX 1295, 21 Dec 2026), BY DESK STATIC ANALYSIS + LIFTED CODE.
   No browser: the numbers come from the CSS text the TV page ships and the real functions lifted out of trivia/screen.html and
   trivia/host.html (the same lifting as tools/test-trivia-countdown-double.js).

   THE SETTING: game_prefs.trivia.double_sweep, "Double points: pink sweep", in Account settings > Trivia (beside the paper photo switch),
   OFF unless switched on. A LOOK ONLY: the Worker's double points scoring, the doubled questions and the phones never read it.
     1. The game Worker keeps the key (true/false only), says "never saved" means OFF for the host lock, and never writes it onto a
        game (double_seqs, double_round and the scores are the same with it on and off).
     2. The console: G.doubleSweep is a real true only; OFF the round intro message and its 2.6 s wait are exactly what they were
        (four fields, no look, no sub); ON it adds look:"sweep" and the line, and holds the question 3.6 s.
     3. The TV, OFF: the same calls in the same order as before (an exact log), the markup and the old CSS rules byte-for-byte as shipped.
        ON: class sweep, one line under the words, and a later plain intro drops it again.
     4. The look: deeper pink band, white words 4.5:1 or better, plays once (no repeat, nothing flashes), the words inside the 5% safe
        margin, no text under the TV's smallest size, reduced motion is a still band with the words, and the cascade order holds.
   Run from the repo root:  python3 tools/jsc_sandbox.py test-double-points-sweep-21dec.js   (or jsc tools/test-double-points-sweep-21dec.js) */
load('tools/rig-game-worker.js');

var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw))); } }
function lum(h) { h = h.replace('#', ''); var v = [0, 2, 4].map(function (i) { var x = parseInt(h.substr(i, 2), 16) / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }
function ratio(a, b) { var x = lum(a), y = lum(b); if (x < y) { var t = x; x = y; y = t; } return (x + 0.05) / (y + 0.05); }
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function liftFrom(src, name) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ': a test that cannot find its subject cannot fail');
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k);
}
function runLifted(fnText, over) {
  function spy() { var f = function () { return spy(); }; return new Proxy(f, { get: function (t, k) { if (k === Symbol.toPrimitive) return function () { return ''; }; if (typeof k === 'symbol') return undefined; return spy(); }, set: function () { return true; } }); }
  var scope = new Proxy({}, {
    has: function (t, k) { if (typeof k === 'symbol') return false; if (k in over) return true; return !(k in globalThis); },
    get: function (t, k) { if (k === Symbol.unscopables) return undefined; return (k in over) ? over[k] : spy(); },
    set: function (t, k, v) { over[k] = v; return true; }
  });
  return (new Function('__scope', 'with(__scope){ return (' + fnText + '); }'))(scope);
}
function blocks(css) {              // every rule { selector, body } with its enclosing @media / @keyframes name (flat is enough here)
  var out = [], re = /([^{}]+)\{([^{}]*)\}/g, m;
  while ((m = re.exec(css))) out.push({ sel: m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim(), body: m[2], at: m.index });
  return out;
}
function rulesFor(css, sel) { return blocks(css).filter(function (b) { return b.sel === sel; }); }
function lastBody(css, sel) { var r = rulesFor(css, sel); return r.length ? r[r.length - 1].body : null; }

var TV = readFile('venueplay/app/trivia/screen.html');
var H = readFile('venueplay/app/trivia/host.html');
var SET = readFile('venueplay/app/settings.html');
var W = readFile('venueplay-backend/worker/venueplay-game.js');
var STYLE = TV.slice(TV.indexOf('<style>'), TV.indexOf('</style>'));

print('1. the game Worker keeps the key and never lets it near the scoring');
(function () {
  var c = cleanGamePrefs('trivia', { double_sweep: true, double_points: true });
  show('double_sweep true is kept for trivia, beside double_points', c.double_sweep === true && c.double_points === true, c);
  show('false is kept too (a venue that switches it back off)', cleanGamePrefs('trivia', { double_sweep: false }).double_sweep === false);
  var junk = cleanGamePrefs('trivia', { double_sweep: 'yes' }), junk2 = cleanGamePrefs('trivia', { double_sweep: 1 });
  show('only a real true/false is kept (anything else is dropped, so it can never read as on)', !('double_sweep' in junk) && !('double_sweep' in junk2), [junk, junk2]);
  show('no other game keeps the key', !('double_sweep' in cleanGamePrefs('musical', { double_sweep: true })) && !('double_sweep' in cleanGamePrefs('raffle', { double_sweep: true })));
  show('"never saved" is OFF for the host lock (GP_TRIVIA_UNSET), so saving OFF on a fresh venue is not a change a pub is refused for', /const GP_TRIVIA_UNSET = \{[^}]*double_sweep: false/.test(W));
  show('the Worker has no other mention of the setting (scoring, double_seqs and the game row never read it)', (W.match(/double_sweep/g) || []).length === 2, (W.match(/double_sweep/g) || []).length);
})();
(async function () {
  var SESSION = '33333333-3333-4333-8333-333333333333', SETID = '44444444-4444-4444-8444-444444444444';
  function reset(prefs) {
    DB = { vp_sessions: [{ id: SESSION, venue_id: VENUE, join_code: 'ACDEFG', status: 'lobby', plan_cap_at_start: 0, paper: null }],
      vp_venues: [{ id: VENUE, name: 'Test Venue', status: 'active', created_at: '2026-01-01T00:00:00Z' }],
      vp_players: [], vp_games: [], vp_trivia_games: [], vp_trivia_answers: [], vp_questions: [], vp_venue_settings: prefs ? [{ venue_id: VENUE, game_prefs: { trivia: prefs } }] : [],
      vp_asked_questions: [], vp_admin_audit: [], v_vp_trivia_leaderboard: [],
      vp_question_sets: [{ id: SETID, title: 'Set', owner_venue_id: null, visibility: 'library', question_count: 25 }] };
    for (var i = 1; i <= 25; i++) DB.vp_questions.push({ id: 'q-' + i, set_id: SETID, seq: i, question: 'Q' + i, options: ['A', 'B', 'C', 'D'], correct_index: i % 4, points: 100, time_limit_s: 20 });
  }
  venueInFreeMonth = async function () { return false; };
  checkWeeklyFormatLimit = async function () { return null; };
  stampWeeklyFormat = async function () {};
  async function startGame(prefs) {
    reset(prefs); BODY = { session_id: SESSION, format: 'trivia', question_set_id: SETID, question_count: 25, time_limit_s: 20, base_points: 100, speed_bonus: false, double_points: true, double_last: 2, double_round: 0 };
    var r; try { r = await handleHostGame({}, ENV, json); } catch (e) { r = { status: e.status || 500, body: { error: String(e.message || e) } }; }
    return { r: r, cfg: DB.vp_games.length ? DB.vp_games[DB.vp_games.length - 1].config : null };
  }
  var off = await startGame(null), on = await startGame({ double_sweep: true });
  show('control: a game starts (200) with the setting off and on', off.r.status === 200 && on.r.status === 200, [off.r.status, on.r.status]);
  show('the doubled questions, the round and its first question are the same with the setting on and off',
       off.cfg && on.cfg && off.cfg.double_seqs.length === 5 && on.cfg.double_seqs.length === 5 && off.cfg.double_round === 3 && on.cfg.double_round === 3 && off.cfg.double_first_qi === 21 && on.cfg.double_first_qi === 21,
       [off.cfg && off.cfg.double_seqs, off.cfg.double_round, off.cfg.double_first_qi, on.cfg.double_round, on.cfg.double_first_qi]);
  show('the game row carries no trace of the look (the whole config is identical, key for key)', same(Object.keys(off.cfg).sort(), Object.keys(on.cfg).sort()) && !/sweep/.test(JSON.stringify(on.cfg)), Object.keys(on.cfg));
  show('the start answer the console and phones get has the same fields (the questions drawn are random; the look is not among them)', same(Object.keys(off.r.body).sort(), Object.keys(on.r.body).sort()) && !/sweep/.test(JSON.stringify(on.r.body)), Object.keys(on.r.body));
  show('double points scoring in the Worker is the existing x2 (reused, not copied): doubled questions come from double_seqs only', /config\.double_seqs = /.test(W) && W.indexOf('double_sweep') < W.indexOf('const GP_TRIVIA_UNSET') && W.indexOf('double_sweep') > W.indexOf('const GAME_PREFS_KEYS'));

  print('2. the console sends the old message OFF, the sweep message ON');
  function applyRig(g, p) { var f = runLifted(liftFrom(H, 'applyTriviaPrefs'), { G: g, DEMO: false, VPTriviaFinale: { prefs: function () { return { end_suspense: true, round_board: true }; } } }); f(p); return g; }
  show('console: G starts with the sweep off', /doubleSweep:false/.test(H));
  show('console: a saved real true switches it on', applyRig({ status: 'live' }, { double_sweep: true }).doubleSweep === true);
  show('console: false, missing, "true" and 1 all leave it off', [{ double_sweep: false }, {}, { double_sweep: 'true' }, { double_sweep: 1 }].every(function (p) { return applyRig({ status: 'live' }, p).doubleSweep === false; }));
  show('console: switched off again mid-quiz, it goes back off', applyRig(applyRig({ status: 'live' }, { double_sweep: true }), { double_sweep: false }).doubleSweep === false);
  function introRig(sweep, last) {
    var o = { sent: [], timers: [], asked: 0 };
    o.NQ = { G: { busy: false, gameId: 'g1', status: 'reveal', doubleRoundNo: 3, doubleFirstQi: 21, roundIntroFor: '', current: { qi: 20 }, qtotal: last ? 30 : 40, doubleSeqs: [21, 22, 23, 24, 25, 26, 27, 28, 29, 30] },
      send: function (m) { o.sent.push(m); }, bcast: function (m) { o.sent.push(m); }, setTimeout: function (f, ms) { o.timers.push([f, ms]); return 1; },
      clearTick: function () {}, clearErrForAction: function () {}, apiPost: function () { o.asked++; return new Promise(function () {}); }, ROUND_INTRO_MS: 2600, ROUND_INTRO_SWEEP_MS: 3600 };
    if (sweep !== undefined) o.NQ.G.doubleSweep = sweep;
    o.NQ.dRoundIsLast = runLifted(liftFrom(H, 'dRoundIsLast'), o.NQ);
    o.NQ.sweepWords = runLifted(liftFrom(H, 'sweepWords'), o.NQ);
    o.NQ.introDue = runLifted(liftFrom(H, 'introDue'), o.NQ);
    o.NQ.nextQuestion = runLifted(liftFrom(H, 'nextQuestion'), o.NQ);
    o.NQ.nextQuestion();
    return o;
  }
  var a = introRig(false, false), b = introRig(undefined, false);
  show('OFF: the round intro message is exactly the four fields it always was (no look, no sub)', same(a.sent, [{ t: 'roundintro', game_id: 'g1', round: 3, words: 'Double points' }]) && same(b.sent, a.sent), a.sent);
  show('OFF: the question is asked 2.6 s later, as before', a.timers.length === 1 && a.timers[0][1] === 2600 && b.timers[0][1] === 2600, a.timers.map(function (t) { return t[1]; }));
  var c = introRig(true, false);
  show('ON: the same message plus look "sweep" and the line under the words', c.sent.length === 1 && c.sent[0].t === 'roundintro' && c.sent[0].round === 3 && c.sent[0].words === 'Double points' && c.sent[0].look === 'sweep' && c.sent[0].sub === 'This round counts double', c.sent);
  show('ON: the question waits the sweep\'s 3.6 s, not 2.6', c.timers.length === 1 && c.timers[0][1] === 3600, c.timers.map(function (t) { return t[1]; }));
  c.timers[0][0]();
  show('ON: and then it is asked, once, as ever', c.asked === 1, c.asked);
  var d = introRig(true, true);
  show('ON, the last round of the game: the line says "Last round counts double" (Dean\'s 11 Nov words)', d.sent[0].sub === 'Last round counts double', d.sent[0]);
  var one = introRig(true, false); one.NQ.G.doubleFirstQi = 1; one.NQ.G.current = null; one.NQ.G.roundIntroFor = ''; one.NQ.G.busy = false; one.NQ.G.qtotal = 10; one.NQ.G.doubleSeqs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]; one.sent.length = 0; one.timers.length = 0; one.asked = 0;
  one.NQ.nextQuestion();
  show('ON, a game of one round: still no intro at all (the sweep never plays before question 1 of a one-round game)', one.asked === 1 && one.timers.length === 0 && one.sent.length === 0, [one.asked, one.sent]);
  show('ON: the question is never double-asked if the sweep message is replayed (once a game, the same guard)', (function () { var r = introRig(true, false); r.NQ.G.busy = false; r.sent.length = 0; r.NQ.nextQuestion(); return r.sent.length === 0 || r.sent.every(function (m) { return m.t !== 'roundintro'; }); })());

  print('3. the TV, setting off: the very same intro');
  function domRig() {
    var ops = [], els = {};
    function mk(id) {
      var cls = {};
      var e = { id: id, className: '', classList: {
        add: function (n) { cls[n] = 1; ops.push(id + ' +' + n); }, remove: function (n) { delete cls[n]; ops.push(id + ' -' + n); },
        contains: function (n) { return !!cls[n]; }, toggle: function () { ops.push('toggle'); } },
        appendChild: function (c) { ops.push(id + ' append ' + c.id); els[c.id] = c; return c; } };
      Object.defineProperty(e, 'textContent', { get: function () { return e._t; }, set: function (v) { e._t = v; ops.push(id + ' text ' + v); } });
      Object.defineProperty(e, 'offsetWidth', { get: function () { ops.push(id + ' reflow'); return 1; } });
      return e;
    }
    ['tvRiRound', 'tvRiSub', 'tvRoundIntro'].forEach(function (i) { els[i] = mk(i); });
    var timers = [];
    var over = { stopRing: function () { ops.push('stopRing'); }, boardRollTimer: null, state: {}, $: function (i) { return els[i] || null; },
      document: { createElement: function () { var e = mk('new'); return e; } }, _riT: null,
      setTimeout: function (f, ms) { ops.push('timer ' + ms); timers.push(f); return 7; }, clearTimeout: function () {}, hideRoundIntro: function () {} };
    var f = runLifted(liftFrom(TV, 'showRoundIntro'), over);
    return { f: f, ops: ops, els: els, over: over, timers: timers };
  }
  var t1 = domRig(); t1.f({ t: 'roundintro', round: 3, words: 'Double points' });
  var OLD = ['stopRing', 'tvRiRound text Round 3', 'tvRiSub text Double points', 'tvRoundIntro -show', 'tvRoundIntro reflow', 'tvRoundIntro +show', 'timer 4000'];
  show('OFF: the intro does exactly the calls it did before the setting (same order, nothing added, no sweep class, no extra line)', same(t1.ops, OLD), t1.ops);
  var t2 = domRig(); t2.f({ t: 'roundintro', round: 3, words: 'Double points', look: 'flash' });
  show('an unknown look is the plain intro too (only the word "sweep" turns it on)', same(t2.ops, OLD), t2.ops);
  var t3 = domRig(); t3.f({ t: 'roundintro', round: 3, words: 'Double points', look: 'sweep', sub: 'This round counts double' });
  show('ON: the intro gets class sweep and one line under the words', t3.ops.indexOf('tvRoundIntro +sweep') > 0 && t3.ops.indexOf('tvRoundIntro append tvRiLine') > 0 && t3.els.tvRiLine && t3.els.tvRiLine._t === 'This round counts double', t3.ops);
  show('ON: the failsafe is 3.6 s + 1.5 s = 5.1 s (a late or lost question never leaves the overlay up), the plain intro keeps its 4 s', t3.ops.indexOf('timer 5100') > 0 && t3.ops.indexOf('timer 4000') < 0 && t1.ops.indexOf('timer 4000') > 0 && t1.ops.indexOf('timer 5100') < 0, t3.ops);
  show('ON: the failsafe really clears the overlay: running the timer callback calls hideRoundIntro once, and a later question\'s show() path (hideRoundIntro) removes show', (function () { var t = domRig(); var calls = 0; t.over.hideRoundIntro = function () { calls++; }; t.f({ round: 3, look: 'sweep', sub: 'x' }); t.timers[t.timers.length - 1](); return calls === 1; })() && /function hideRoundIntro\(\)\{ if\(_riT\)\{ clearTimeout\(_riT\); _riT=null; \} var ri=\$\("tvRoundIntro"\); if\(ri\) ri\.classList\.remove\("show"\); \}/.test(TV) && /hideRoundIntro\(\);\s*\/\/ whatever the wall shows next/.test(TV));
  show('ON: the sweep overlay is dark like the old intro once the band has left (no previous screen showing through while the question is late)', (function () { var o = lastBody(STYLE, '.rintro'), sw2 = lastBody(STYLE, '.rintro.sweep'); var bo = /background\s*:\s*(#[0-9A-Fa-f]{6})/.exec(o || ''), bs = /background\s*:\s*(#[0-9A-Fa-f]{6})/.exec(sw2 || ''); return !!bo && !!bs && bo[1].toUpperCase() === bs[1].toUpperCase() && !/transparent/.test(sw2 || ''); })());
  show('ON: the sweep sets no background of its own that fades away (the backdrop stays until hide: no animation on .rintro.sweep)', !/animation/.test(lastBody(STYLE, '.rintro.sweep') || '') && !/animation/.test(lastBody(STYLE, '.rintro.sweep.show') || ''));
  show('ON: the sweep class is on BEFORE the show class (the first frame is the band, not the plain intro)', t3.ops.indexOf('tvRoundIntro +sweep') < t3.ops.indexOf('tvRoundIntro +show'), t3.ops);
  show('ON: the line falls back to "Last round counts double" and is cut at 40 characters', (function () { var t = domRig(); t.f({ round: 2, look: 'sweep' }); var t4 = domRig(); t4.f({ round: 2, look: 'sweep', sub: new Array(80).join('x') }); return t.els.tvRiLine._t === 'Last round counts double' && t4.els.tvRiLine._t.length === 40; })());
  show('ON then a plain intro on the same wall: the sweep class comes off again (a later game is not stuck in the new look)', (function () {
    var t = domRig(); t.f({ round: 3, look: 'sweep', sub: 'x' }); t.ops.length = 0; t.f({ round: 3, words: 'Double points' });
    return t.ops.indexOf('tvRoundIntro -sweep') > 0 && t.ops.indexOf('tvRoundIntro +sweep') < 0; })());
  show('the round number is still 1 to 20 only (a bad round shows nothing, sweep or not)', (function () { var t = domRig(); t.f({ round: 99, look: 'sweep' }); var t5 = domRig(); t5.f({ round: 0 }); return t.ops.length === 0 && t5.ops.length === 0; })());
  show('the intro still ends on any other screen and after 4 s, or 5.1 s for the sweep (3.6 s whole, then 1.5 s of failsafe)', /hideRoundIntro\(\);\s*\/\/ whatever the wall shows next/.test(TV) && /_riT=setTimeout\(hideRoundIntro, \(m && m\.look=="sweep"\) \? 5100 : 4000\)/.test(TV));
  show('the markup of the intro is byte-for-byte what shipped', TV.indexOf('<div class="rintro" id="tvRoundIntro" aria-live="polite"><div class="ri-round" id="tvRiRound">Round 1</div><div class="ri-sub" id="tvRiSub">Double points</div></div>') > 0);
  show('no static markup for the line: it is made only when the sweep plays', TV.indexOf('<div class="ri-line"') < 0 && (TV.match(/class="ri-line"/g) || []).length === 0 && /createElement\("div"\); ln\.className="ri-line"/.test(TV));
  ['.rintro{position:absolute;inset:0;z-index:40;background:#0A0A0B;display:flex;align-items:center;justify-content:center;visibility:hidden}',
   '.rintro.show{visibility:visible}',
   ".rintro .ri-round{font-family:'Anton',sans-serif;font-size:17cqw;line-height:1;color:#fff;letter-spacing:0;text-transform:none}",
   ".rintro .ri-sub{position:absolute;left:0;right:0;bottom:7cqw;text-align:center;font-family:'Hanken Grotesk',sans-serif;font-weight:800;font-size:5.2cqw;line-height:1.1;color:var(--pink);letter-spacing:0;text-transform:none}",
   '.rintro.show .ri-round{animation:riPunch .45s cubic-bezier(.2,1.4,.4,1) both}',
   '.rintro.show .ri-sub{animation:riUp .4s .3s cubic-bezier(.22,1,.36,1) both}',
   '@media (prefers-reduced-motion:reduce){.rintro.show .ri-round,.rintro.show .ri-sub,.ringwrap.urgent{animation:none}}'
  ].forEach(function (rule) { show('today\'s intro rule is untouched: ' + rule.slice(0, 60) + '...', STYLE.indexOf(rule) > 0, null); });

  print('4. the look: pink band, plays once, nothing flashes, safe, readable');
  var band = lastBody(STYLE, '.rintro.sweep::before'), bandGo = lastBody(STYLE, '.rintro.sweep.show::before');
  var bg = /background\s*:\s*(#[0-9A-Fa-f]{6})/.exec(band || '');
  show('the band is the deeper venueplay pink #C70F69 and starts off the left edge', !!bg && bg[1].toUpperCase() === '#C70F69' && /translateX\(-101%\)/.test(band), band);
  show('white words on it are 4.5:1 or better (WCAG AA for text)', !!bg && ratio('#FFFFFF', bg[1]) >= 4.5, bg && ratio('#FFFFFF', bg[1]));
  show('the band takes 3.6 s, once (no repeat count, no infinite)', /riSweepBand 3\.6s/.test(bandGo || '') && !/infinite|\b[2-9]\b\s*(;|$|both)/.test((bandGo || '').replace(/cubic-bezier\([^)]*\)/, '')), bandGo);
  var anim = blocks(STYLE).filter(function (r) { return /^\.rintro\.sweep\.show/.test(r.sel) && /animation/.test(r.body); });
  show('all four sweep animations run 3.6 s, once, and none repeats', anim.length === 4 && anim.every(function (r) { return /3\.6s/.test(r.body) && !/infinite/.test(r.body); }), anim.map(function (r) { return r.sel; }));
  var kfs = ['riSweepBand', 'riSweepIn', 'riSweepIn2', 'riSweepIn3'].map(function (n) { var i = STYLE.indexOf('@keyframes ' + n + '{'); return STYLE.slice(i, STYLE.indexOf('\n', i)); });
  var steps = kfs.map(function (k) { return (k.match(/\d+(\.\d+)?%/g) || []).length; });
  show('every keyframe set is found, and each fades or slides in and out ONCE (at most 8 stops over 3.6 s: no strobing)', kfs.every(function (k) { return k.length > 20; }) && steps.every(function (n) { return n <= 8; }), steps);
  var opacityFlips = kfs.slice(1).map(function (k) { var m = k.match(/opacity:([01])/g) || []; var flips = 0; for (var i = 1; i < m.length; i++) if (m[i] !== m[i - 1]) flips++; return flips; });
  show('the words go 0 to 1 to 0 once: at most 2 opacity changes in 3.6 s (a flash would need 6 in a second)', opacityFlips.every(function (n) { return n <= 2; }), opacityFlips);
  show('the band sweeps across and off the other side (in at 0 to 14%, held to 82%, out to +101%)', /0%\{transform:translateX\(-101%\)\}14%,82%\{transform:translateX\(0\)\}100%\{transform:translateX\(101%\)\}/.test(kfs[0]), kfs[0]);
  var sw = lastBody(STYLE, '.rintro.sweep');
  show('the words sit inside the 5% title-safe margin (padding 5%, border-box), centred in a column', /padding\s*:\s*5%/.test(sw || '') && /box-sizing\s*:\s*border-box/.test(sw || '') && /flex-direction\s*:\s*column/.test(sw || '') && /overflow\s*:\s*hidden/.test(sw || ''), sw);
  show('the words are capped at the safe width (max-width:100% of the padded box)', /max-width\s*:\s*100%/.test(lastBody(STYLE, '.rintro.sweep .ri-round,.rintro.sweep .ri-sub,.rintro.sweep .ri-line') || ''));
  var sizes = [lastBody(STYLE, '.rintro.sweep .ri-round'), lastBody(STYLE, '.rintro.sweep .ri-sub'), lastBody(STYLE, '.rintro.sweep .ri-line')].map(function (b) { var m = /font-size\s*:\s*([\d.]+)cqw/.exec(b || ''); return m ? parseFloat(m[1]) : NaN; });
  show('no text on the sweep is under 3cqw (57px on a 1080p TV; the smallest label on the wall is 1.6cqw, the "Question 3 of 10" line)', sizes.every(function (n) { return n >= 3; }) && same(sizes, [8, 12, 3.2]), sizes);
  show('"DOUBLE POINTS" fits the safe width: 13 characters of Anton at 12cqw is under 90cqw (Anton is about .5em a letter)', 13 * 0.5 * sizes[1] < 90, 13 * 0.5 * sizes[1]);
  show('the line under it fits one row: 40 characters at 3.2cqw, .55em a letter, is under 90cqw', 40 * 0.55 * sizes[2] < 90, 40 * 0.55 * sizes[2]);
  show('the words are white and sit above the band (relative, after the ::before in paint order)', /color\s*:\s*#fff/.test(lastBody(STYLE, '.rintro.sweep .ri-round,.rintro.sweep .ri-sub,.rintro.sweep .ri-line') || '') && /position\s*:\s*relative/.test(lastBody(STYLE, '.rintro.sweep .ri-round,.rintro.sweep .ri-sub,.rintro.sweep .ri-line') || '') && /position\s*:\s*absolute/.test(band));
  show('the brand name appears nowhere in the look (and where it does elsewhere it is lowercase): the sweep says only Round, Double points and the line', !/VenuePlay|Venueplay|VENUEPLAY/.test(TV.slice(TV.indexOf('THE PINK SWEEP'), TV.indexOf('</style>'))));

  print('5. reduced motion, and the cascade order');
  var mediaStart = STYLE.lastIndexOf('@media (prefers-reduced-motion:reduce){\n    .rintro.sweep::before'), mediaEnd = STYLE.indexOf('\n  }', mediaStart);
  var rm = mediaStart > 0 ? STYLE.slice(mediaStart, mediaEnd) : '';
  show('reduced motion has its own block for the sweep', mediaStart > 0, mediaStart);
  show('reduced motion: the band is a still full band (no animation, transform none)', /\.rintro\.sweep::before,\.rintro\.sweep\.show::before\{animation:none;transform:none\}/.test(rm), rm);
  show('reduced motion: the words are there at once, no animation, no movement (opacity 1)', /\.rintro\.sweep \.ri-round[^{]*\{animation:none;opacity:1;transform:none\}/.test(rm) && /\.rintro\.sweep\.show \.ri-line\{|\.rintro\.sweep\.show \.ri-line,/.test(rm) || /\.rintro\.sweep\.show \.ri-line\{animation:none;opacity:1;transform:none\}/.test(rm), rm);
  show('CASCADE: the reduced-motion block comes AFTER every sweep animation rule it overrides (equal weight, the later wins)',
       mediaStart > STYLE.indexOf('.rintro.sweep.show .ri-line{animation') && mediaStart > STYLE.indexOf('.rintro.sweep.show::before{animation') && mediaStart > STYLE.indexOf('@keyframes riSweepIn3'), mediaStart);
  show('CASCADE: the sweep rules come AFTER the base intro rules they beat (font-size, position, colour of .ri-round and .ri-sub)', STYLE.indexOf('.rintro.sweep .ri-round{') > STYLE.indexOf('.rintro .ri-round{') && STYLE.indexOf('.rintro.sweep .ri-sub{') > STYLE.indexOf('.rintro .ri-sub{') && STYLE.indexOf('.rintro.sweep{') > STYLE.indexOf('.rintro{position'));
  show('CASCADE: .rintro.sweep.show .ri-round (4 classes) outweighs .rintro.show .ri-round (3): the sweep animation, not the punch, runs', /\.rintro\.sweep\.show \.ri-round\{animation:riSweepIn /.test(STYLE) && /\.rintro\.show \.ri-round\{animation:riPunch/.test(STYLE));
  show('the plain intro with the class missing hides its line (display none), so a stale line never shows', /\.rintro:not\(\.sweep\) \.ri-line\{display:none\}/.test(STYLE));
  show('no flashing anywhere else was added: the new CSS has no infinite animation', !/infinite/.test(TV.slice(TV.indexOf('THE PINK SWEEP'), TV.indexOf('</style>'))));

  print('6. the switch in Account settings');
  show('the page has the switch row, OFF as shipped (no "on" class, aria-checked false), with its own words', /<div class="sw" data-tk="double_sweep" role="switch" tabindex="0" aria-checked="false" aria-label="Double points: pink sweep"><\/div>/.test(SET) && /Switched off until you choose it\./.test(SET.slice(SET.indexOf('trSweepRow'), SET.indexOf('trSweepRow') + 700)));
  show('it is saved only once flipped, so a venue that never touches it saves exactly the two end-of-night keys it always did', /if\(sweepTouched\) o\.double_sweep=doubleSweep===true;/.test(SET) && /var o=\{ end_suspense:triviaShow\.end_suspense, round_board:triviaShow\.round_board \}; if\(paperTouched\)/.test(SET));
  show('it is read back as a real true only', /doubleSweep=!!\(p && p\.double_sweep===true\)/.test(SET));
  show('a refused save puts the switch back (undo carries it)', /doubleSweep=was\.sweep; sweepTouched=was\.sweepT/.test(SET));
  show('flipping it saves it and cannot change the two end-of-night switches', /if\(k==="double_sweep"\)\{ doubleSweep=!doubleSweep; sweepTouched=true; paintTriviaShow\(\); saveTriviaShow\(undo\); return; \}/.test(SET) && SET.indexOf('k==="double_sweep"){') < SET.indexOf('if(k!=="end_suspense" && k!=="round_board") return;'));
  show('the phones are untouched: no phone page mentions the setting', !/double_sweep|doubleSweep|sweep/i.test(readFile('venueplay/app/trivia/play.html')));
  show('the venueplay brand is lowercase in the new settings words (no "VenuePlay")', !/VenuePlay/.test(SET.slice(SET.indexOf('trSweepRow'), SET.indexOf('trSweepRow') + 700)));

  print('\n' + (bad ? 'FAILED: ' + bad + ' of ' + ran + ' checks failed' : 'ALL ' + ran + ' CHECKS PASSED'));
  if (bad) throw new Error(bad + ' failed');
})().catch(function (e) { print('  FAIL the suite stopped: ' + (e && e.message)); throw e; });
