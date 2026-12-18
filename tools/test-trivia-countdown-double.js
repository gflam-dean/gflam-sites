/* THE COUNTDOWN SOUND AND THE DOUBLE POINTS ROUND, RUN, not read (Dean, 7 Nov 2026, feedback 9 items 11 and 26).

   11: "a question countdown sound, like a TikTok-style tick, then a buzz at time up. Only the LAST 10 SECONDS
       ticks". A venue setting, OFF for every venue that has not switched it on (new venues are asked in setup).
   26: "a Double points round instead of the last N questions. The host picks which round (default: the last
       round). On phone-only nights, a round is 10 questions. The TV and phones show Double points round."
       A venue that already set up "the last N questions" keeps exactly that.

   Runs the REAL code: the shipped game Worker on the rig (which questions double, the score, the saved keys,
   the phone's reload), the TV's own countdown functions lifted from app/trivia/screen.html with the real
   /app/vp-countdown.js (a REAL RECORDING since 30 Nov 2026) and /app/vp-buzzer.js on a recording AudioContext and a
   fake network, and the console's own functions
   lifted from app/trivia/host.html.

   Run: jsc tools/test-trivia-countdown-double.js   (from the repo root) */
load('tools/rig-game-worker.js');

var SESSION = '33333333-3333-4333-8333-333333333333';
var SET = '44444444-4444-4444-8444-444444444444';
function reset(n){
  DB = { vp_sessions:[{ id:SESSION, venue_id:VENUE, join_code:'ACDEFG', status:'lobby', plan_cap_at_start:0, paper:null }],
         vp_venues:[{ id:VENUE, name:'Test Venue', status:'active', created_at:'2026-01-01T00:00:00Z' }],
         vp_players:[], vp_games:[], vp_trivia_games:[], vp_trivia_answers:[], vp_questions:[], vp_venue_settings:[],
         vp_asked_questions:[], vp_admin_audit:[], v_vp_trivia_leaderboard:[],
         vp_question_sets:[{ id:SET, title:'Set', owner_venue_id:null, visibility:'library', question_count:n }] };
  for (var i=1;i<=n;i++) DB.vp_questions.push({ id:'q-'+i, set_id:SET, seq:i, question:'Q'+i, options:['A','B','C','D'], correct_index:i % 4, points:100, time_limit_s:20 });
}
venueInFreeMonth = async function(){ return false; };
checkWeeklyFormatLimit = async function(){ return null; };
stampWeeklyFormat = async function(){};
async function call(fn, body){ BODY = body; try { return await fn({}, ENV, json); } catch(e){ return { status:e.status||500, body:{ error:String(e.message||e) } }; } }
function game(){ return DB.vp_games[DB.vp_games.length-1]; }
function same(a, b){ return JSON.stringify(a) === JSON.stringify(b); }
async function start(n, extra){
  reset(n);
  var b = { session_id:SESSION, format:'trivia', question_set_id:SET, question_count:n, time_limit_s:20, base_points:100, speed_bonus:false, double_points:true, double_last:2 };
  for (var k in extra) b[k] = extra[k];
  return await call(handleHostGame, b);
}

function liftFrom(src, name) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ': a test that cannot find its subject cannot fail');
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k);
}
/* Run lifted code with every free name answered: the ones given, or a spy that does nothing. */
function runLifted(fnText, over) {
  function spy() { var f = function () { return spy(); }; return new Proxy(f, { get: function (t, k) { if (k === Symbol.toPrimitive) return function () { return ''; }; if (typeof k === 'symbol') return undefined; return spy(); }, set: function () { return true; } }); }
  var scope = new Proxy({}, {
    has: function (t, k) { if (typeof k === 'symbol') return false; if (k in over) return true; return !(k in globalThis); },
    get: function (t, k) { if (k === Symbol.unscopables) return undefined; return (k in over) ? over[k] : spy(); },
    set: function (t, k, v) { over[k] = v; return true; }
  });
  return (new Function('__scope', 'with(__scope){ return (' + fnText + '); }'))(scope);
}

(async function(){
  /* ------------------------------------------------------------------ the Worker */
  print('\nwhich questions double: the Worker decides');
  show('a round asked for: 0 is the last round, 1 to 20 a round', triviaDoubleRound(0) === 0 && triviaDoubleRound('3') === 3 && triviaDoubleRound(20) === 20);
  show('anything else is not a round (the old "last N questions")', triviaDoubleRound(null) === null && triviaDoubleRound(undefined) === null && triviaDoubleRound('') === null && triviaDoubleRound(21) === null && triviaDoubleRound(-1) === null && triviaDoubleRound('x') === null);
  var rr = doubleRoundRange(30, null, 0);
  show('30 questions, the last round: questions 21 to 30 (a round is 10)', rr.round === 3 && rr.from === 20 && rr.to === 30 && rr.size === 10, JSON.stringify(rr));
  rr = doubleRoundRange(30, null, 2);
  show('round 2: questions 11 to 20', rr.round === 2 && rr.from === 10 && rr.to === 20, JSON.stringify(rr));
  rr = doubleRoundRange(25, null, 0);
  show('25 questions: the last round is the short one, 21 to 25', rr.round === 3 && rr.from === 20 && rr.to === 25, JSON.stringify(rr));
  rr = doubleRoundRange(20, null, 5);
  show('round 5 on a 2-round night is the last round', rr.round === 2 && rr.from === 10 && rr.to === 20, JSON.stringify(rr));
  rr = doubleRoundRange(6, null, 0);
  show('6 questions is one round: all of it', rr.round === 1 && rr.from === 0 && rr.to === 6, JSON.stringify(rr));
  rr = doubleRoundRange(30, 15, 0);
  show('paper sheets in rounds of 15: the last round is questions 16 to 30', rr.size === 15 && rr.from === 15 && rr.to === 30, JSON.stringify(rr));
  rr = doubleRoundRange(30, 30, 0);
  show('one paper strip for the whole night is not a round of 30: rounds stay 10', rr.size === 10 && rr.from === 20, JSON.stringify(rr));
  // a PHOTO night's round is the host's round, even the whole game (review games-sun6dec 30 Nov 2026, S1 and S3)
  rr = doubleRoundRange(20, 20, 0, null, true);
  show('one photo round of 20: the last round is all 20, round 1 of 1', rr.round === 1 && rr.rounds === 1 && rr.from === 0 && rr.to === 20, JSON.stringify(rr));
  rr = doubleRoundRange(15, 20, 0, null, true);
  show('a photo round of 20 with 15 asked: all 15 double', rr.round === 1 && rr.from === 0 && rr.to === 15, JSON.stringify(rr));
  rr = doubleRoundRange(40, 20, 0, null, true);
  show('two photo rounds of 20: the last is 21 to 40 (as before)', rr.round === 2 && rr.from === 20 && rr.to === 40, JSON.stringify(rr));

  var r = await start(25, { double_round:0 });
  var cfg = game().config, seqs = cfg.question_seqs;
  show('a night of 25 with the last round double: exactly questions 21 to 25', r.status === 200 && same(cfg.double_seqs, seqs.slice(20)), JSON.stringify(cfg.double_seqs));
  show('the game remembers it is round 3, and the console is told', cfg.double_round === 3 && r.body.double_round === 3 && same(r.body.double_seqs, cfg.double_seqs), cfg.double_round + ' ' + r.body.double_round);
  show('and which question the round starts on (21), for the round intro', cfg.double_first_qi === 21 && r.body.double_first_qi === 21, cfg.double_first_qi + ' ' + r.body.double_first_qi);
  show('by id as well, for paper scoring', cfg.double_ids.length === 5 && cfg.double_ids[0] === 'q-' + seqs[20]);
  r = await start(25, { double_round:1 });
  cfg = game().config;
  show('round 1 picked: questions 1 to 10', same(cfg.double_seqs, cfg.question_seqs.slice(0, 10)) && r.body.double_round === 1, JSON.stringify(cfg.double_seqs));
  r = await start(25, { double_round:null });
  cfg = game().config;
  show('no round sent (a venue on "the last N questions", or an older console): the last double_last, as before',
       same(cfg.double_seqs, cfg.question_seqs.slice(-2)) && cfg.double_round === undefined && r.body.double_round === null, JSON.stringify(cfg.double_seqs));
  r = await start(25, { double_round:2, double_points:false });
  show('control: off is off, whichever round is picked', !game().config.double_seqs && r.body.double_round === null);

  print('\nscoring follows the round');
  r = await start(12, { double_round:0 });
  cfg = game().config;
  var G = r.body.game_id;
  function asking(seq){
    DB.vp_sessions[0].status = 'running';
    DB.vp_trivia_games = [{ game_id:G, question_set_id:SET, current_seq:seq, phase:'asking', question_ends_at:new Date(NOWMS + 10000).toISOString() }];
    DB.vp_trivia_answers = [{ id:'a'+seq, game_id:G, question_id:'q-'+seq, player_id:'p1', answer_index:seq % 4, answered_at:new Date(NOWMS).toISOString(), is_correct:null, points_awarded:null }];
  }
  function pts(seq){ var a = DB.vp_trivia_answers.filter(function(x){ return x.question_id === 'q-'+seq; })[0]; return a ? a.points_awarded : null; }
  var inRound = cfg.question_seqs[11], outRound = cfg.question_seqs[9];
  asking(inRound); r = await call(handleHostRevealManyTrips, { game_id:G });
  show('a right answer in the double points round (question 12 of 12) scores 200', pts(inRound) === 200 && r.body.double === true, String(pts(inRound)));
  asking(outRound); r = await call(handleHostRevealManyTrips, { game_id:G });
  show('control: question 10, round 1, scores 100', pts(outRound) === 100 && r.body.double === false, String(pts(outRound)));

  print('\na reloaded phone or console is told the round');
  DB.vp_trivia_games = [{ game_id:G, question_set_id:SET, current_seq:inRound, phase:'asking', question_ends_at:new Date(NOWMS + 10000).toISOString() }];
  var sn = await getPublicSnapshot(ENV, SESSION);
  show('the snapshot carries double_round 2 beside double_seqs', sn && sn.game && sn.game.double_round === 2 && same(sn.game.double_seqs, cfg.double_seqs), JSON.stringify(sn && sn.game && { r:sn.game.double_round, s:sn.game.double_seqs }));
  r = await start(12, { double_round:null });
  sn = await getPublicSnapshot(ENV, SESSION);
  show('control: "the last N questions" carries no round, so the badge says "Double points"', sn && sn.game && sn.game.double_round === null, JSON.stringify(sn && sn.game && sn.game.double_round));

  print('\npaper teams: a whole round on double');
  reset(6);
  await call(handlePaperPrint, { session_id:SESSION, kind:'trivia', count:2, round_size:6, questions:6 });
  r = await call(handleHostGame, { session_id:SESSION, format:'trivia', question_set_id:SET, question_count:6, base_points:100, speed_bonus:false, double_points:true, double_round:0 });
  G = r.body.game_id; game().status = 'finished';
  r = await call(handlePaperScore, { game_id:G, round:1, teams:[{ no:1, name:'Oldies', correct:4, double:0 }] });
  var p1 = DB.vp_players.filter(function(x){ return x.device_id === 'paper-t-1'; })[0];
  var tot = DB.vp_trivia_answers.filter(function(a){ return p1 && a.player_id === p1.id; }).reduce(function(t,a){ return t + (a.points_awarded||0); }, 0);
  show('4 right on a round that is all double, with no "of those" box filled: 800', r.status === 200 && tot === 800, r.status + ' ' + tot);

  /* ------------------------------------------------------------------ scoring risks (review, 30 Nov 2026) */
  print('\nscoring risks: a doubled question never counts twice, never doubles the wrong game');
  /* (1) speed bonus ON: the double is the whole single score times 2, the bonus inside it once */
  r = await start(12, { double_round:0, speed_bonus:true });
  cfg = game().config; G = r.body.game_id;
  var sbIn = cfg.question_seqs[11], sbOut = cfg.question_seqs[0];
  asking(sbIn); await call(handleHostRevealManyTrips, { game_id:G });
  var dblPts = pts(sbIn);
  asking(sbOut); await call(handleHostRevealManyTrips, { game_id:G });
  var oneP = pts(sbOut);
  show('speed bonus on: the doubled answer is exactly 2 x the same answer in round 1 (bonus doubled once, not twice)', oneP > 100 && oneP <= 150 && dblPts === 2 * oneP, oneP + ' / ' + dblPts);
  /* (2) a second reveal call on a doubled question scores nothing again */
  asking(sbIn); await call(handleHostRevealManyTrips, { game_id:G });
  var firstP = pts(sbIn);
  DB.vp_trivia_games[0].phase = 'revealed';
  await call(handleHostRevealManyTrips, { game_id:G });
  show('a second reveal of a doubled question leaves the answer at its first score (no 4x)', firstP === dblPts && pts(sbIn) === firstP, firstP + ' then ' + pts(sbIn));
  /* (3) a demo session never doubles, whichever round is picked */
  reset(12); DB.vp_sessions[0].is_demo = true;
  r = await call(handleHostGame, { session_id:SESSION, format:'trivia', question_set_id:SET, question_count:12, base_points:100, speed_bonus:false, double_points:true, double_round:1 });
  show('a demo night never doubles, even with a round picked', !(game() && game().config && game().config.double_seqs) && (r.body.double_seqs || []).length === 0 && r.body.double_round === null, r.status + ' ' + JSON.stringify(r.body.double_seqs));
  /* (4) junk from a console is not a round: it falls back to "the last N", never the whole night */
  r = await start(30, { double_round:'abc', double_last:3 });
  show('a junk round ("abc") from a console doubles the last double_last only, not a round', same(game().config.double_seqs, game().config.question_seqs.slice(27)) && r.body.double_round === null, JSON.stringify(game().config.double_seqs));
  r = await start(30, { double_round:21, double_last:3 });
  show('round 21 (past the 20 the console offers) is not a round either', same(game().config.double_seqs, game().config.question_seqs.slice(27)) && r.body.double_round === null);
  /* (5) one paper strip for the whole night (round_size = 30): the last round of 10 inside it doubles,
     and the paper box can neither over-double nor under-double */
  reset(30);
  await call(handlePaperPrint, { session_id:SESSION, kind:'trivia', count:2, round_size:30, questions:30 });
  r = await call(handleHostGame, { session_id:SESSION, format:'trivia', question_set_id:SET, question_count:30, base_points:100, speed_bonus:false, double_points:true, double_round:0 });
  G = r.body.game_id; game().status = 'finished';
  show('one strip of 30: questions 21 to 30 double (a round is 10)', game().config.double_seqs.length === 10 && same(game().config.double_seqs, game().config.question_seqs.slice(20)), JSON.stringify(game().config.double_seqs));
  function teamTot(no){ var p = DB.vp_players.filter(function(x){ return x.device_id === 'paper-t-' + no; })[0];
    return DB.vp_trivia_answers.filter(function(a){ return p && a.player_id === p.id; }).reduce(function(t,a){ return t + (a.points_awarded||0); }, 0); }
  r = await call(handlePaperScore, { game_id:G, round:1, teams:[{ no:1, name:'Blank box', correct:25 }] });
  show('25 right of 30, double box blank: at least 5 were doubled, so 3000 (never 2500)', r.status === 200 && teamTot(1) === 3000, r.status + ' ' + teamTot(1));
  r = await call(handlePaperScore, { game_id:G, round:1, teams:[{ no:1, name:'Too many', correct:20, double:11 }] });
  show('11 right in the double questions when only 10 doubled is refused, not scored', r.status === 400, r.status + ' ' + JSON.stringify(r.body));
  /* (6) the new saved keys never reach another game */
  var mk = cleanGamePrefs('musical', { countdown:true, double_mode:'round', double_round:2, double_points:true });
  var rk = cleanGamePrefs('raffle', { countdown:true, double_mode:'round', double_round:2 });
  show('musical bingo and raffle keep none of countdown / double_mode / double_round / double_points', !('countdown' in mk) && !('double_mode' in mk) && !('double_round' in mk) && !('double_points' in mk) && !('countdown' in rk) && !('double_round' in rk), JSON.stringify(mk) + ' ' + JSON.stringify(rk));

  print('\nthe saved keys');
  var kept = cleanGamePrefs('trivia', { countdown:true, double_mode:'round', double_round:3, double_points:true, junk:1 });
  show('countdown, double_mode and double_round are kept for the venue', kept.countdown === true && kept.double_mode === 'round' && kept.double_round === 3 && kept.double_points === true && !('junk' in kept), JSON.stringify(kept));
  kept = cleanGamePrefs('trivia', { countdown:'yes', double_mode:'first', double_round:21 });
  show('and nothing else gets in under those names', !('countdown' in kept) && !('double_mode' in kept) && !('double_round' in kept), JSON.stringify(kept));
  kept = cleanGamePrefs('trivia', { double_mode:'last', double_round:0, countdown:false });
  show('"last", round 0 (the last round) and OFF are all real answers', kept.double_mode === 'last' && kept.double_round === 0 && kept.countdown === false, JSON.stringify(kept));

  /* ------------------------------------------------------------------ the console */
  print('\nthe console (app/trivia/host.html)');
  var H = readFile('venueplay/app/trivia/host.html');
  var modeOf = runLifted(liftFrom(H, 'doubleModeOf'), {});
  show('a venue with nothing saved gets rounds (the new default)', modeOf({}) === 'round' && modeOf(null) === 'round');
  show('a venue that had double points ON before rounds keeps "the last N questions"', modeOf({ double_points:true, double_last:5 }) === 'last');
  show('a venue that had it OFF gets rounds when it turns it on (off stays off)', modeOf({ double_points:false, double_last:5 }) === 'round');
  show('a choice once made is kept, either way', modeOf({ double_points:true, double_mode:'round' }) === 'round' && modeOf({ double_points:false, double_mode:'last' }) === 'last');

  var C = { G:{ doublePoints:true, doubleMode:'round', doubleRound:0, doubleLast:10 }, n:30 };
  var over = { G:C.G, effectiveCount:function(){ return C.n; }, gameQs:function(){ return C.n; }, roundsSet:function(){ return false; }, dblRoundLen:function(){ return 10; } };   // gameQs: the night's questions (18 Dec 2026)
  over.dblRoundsTonight = runLifted(liftFrom(H, 'dblRoundsTonight'), over);
  over.dblRange = runLifted(liftFrom(H, 'dblRange'), over);
  var words = runLifted(liftFrom(H, 'doubleWords'), over);
  show('the last round of 30, in words', words() === 'The last round (questions 21 to 30) scores double, speed bonus included. A round is 10 questions.', words());
  C.G.doubleRound = 2;
  show('round 2 of 30', words() === 'Round 2 (questions 11 to 20) scores double, speed bonus included. A round is 10 questions.', words());
  C.n = 12; C.G.doubleRound = 3;
  show('round 3 picked on a 12-question night: the last round, and it says so', /^The last round \(questions 11 to 12\)/.test(words()) && /This game has 2 rounds, so the last one doubles\./.test(words()), words());
  C.n = 10; C.G.doubleRound = 0;
  show('10 questions is one round: every question doubles', words() === 'This game is one round of 10 questions, so every question scores double, speed bonus included.', words());
  C.G.doubleMode = 'last'; C.G.doubleLast = 5;
  show('a venue on "the last N questions" reads exactly that', words() === 'The last 5 questions of this game score double, speed bonus included.', words());
  C.G.doublePoints = false;
  show('off says off', /^Off\./.test(words()), words());

  var PG = { speedBonus:true, buzzer:false, buzzWhere:'tv', doublePoints:true, doubleLast:10, doubleMode:'round', doubleRound:2, countdown:true };
  var prefs = runLifted(liftFrom(H, 'triviaPrefs'), { G:PG, $:function(){ return null; } })();
  show('the console saves the mode and the round for the venue, and no countdown sound key at all (no switch; a saved value is left alone, Dean 3 Dec 2026)', !('countdown' in prefs) && prefs.double_mode === 'round' && prefs.double_round === 2 && prefs.double_points === true, JSON.stringify(prefs));
  PG.countdown = false; PG.doubleMode = 'last';
  prefs = runLifted(liftFrom(H, 'triviaPrefs'), { G:PG, $:function(){ return null; } })();
  show('"last" is saved as such (the saved keys merge, so leaving one out would keep the old value), and still no countdown key', !('countdown' in prefs) && prefs.double_mode === 'last', JSON.stringify(prefs));

  var sent = [], AG = { status:'setup', countdown:false, doubleMode:'round', doubleRound:0, doublePoints:false, doubleLast:10 };
  var apply = runLifted(liftFrom(H, 'applyTriviaPrefs'), { G:AG, $:function(){ return null; }, send:function(m){ sent.push(m); },
    tvCountdown:function(){ return AG.countdown === true; }, doubleModeOf:modeOf, paintDouble:function(){}, paintCountdown:function(){}, paintBuzzer:function(){}, setFromUrl:function(){ return true; } });
  apply({ double_points:true, double_last:4 });
  show('an existing venue with "last 4 questions" saved opens on exactly that', AG.doubleMode === 'last' && AG.doubleLast === 4 && AG.doublePoints === true, JSON.stringify(AG));
  show('and its countdown stays OFF: nothing was saved, so nothing is switched on', AG.countdown === false && !sent.some(function(m){ return m.t === 'countdown' && m.on; }), JSON.stringify(sent));
  apply({ countdown:true, double_points:true, double_mode:'round', double_round:2 });
  show('a venue that had saved the countdown ON (none can: it was never live): it stays OFF, the TV is never told on, and round 2 still reads', AG.countdown === false && !sent.some(function(m){ return m.t === 'countdown' && m.on === true; }), JSON.stringify(sent));
  show('and round 2 is the round', AG.doubleMode === 'round' && AG.doubleRound === 2);

  var dR = runLifted(liftFrom(H, 'dRound'), { G:{ doubleRoundNo:3 }, isDouble:function(q){ return q === 21; }, dRoundIsLast:function(){ return false; } });
  show('every doubled question of a round other than the last goes out with its round number; others with 0', dR(21) === 3 && dR(5) === 0);
  show('every question the console sends carries the round and the countdown switch',
       (H.match(/double:isDouble\(([^)]*)\), dround:dRound\(\1\)/g) || []).length === 4 && (H.match(/countdown:tvCountdown\(\)/g) || []).length === 4);
  print('\nthe round intro: once, just before the round\'s first question');
  var IG = { doubleRoundNo:3, doubleFirstQi:21, roundIntroFor:'', gameId:'g1', current:{ qi:20 } };
  var due = runLifted(liftFrom(H, 'introDue'), { G:IG });
  show('after question 20, with round 3 starting on 21: the intro is due', due() === true);
  IG.current = { qi:19 };
  show('after question 19: not yet', due() === false);
  IG.current = { qi:21 };
  show('after question 21 (inside the round): no intro, even on a console that was reloaded and lost track', due() === false);
  IG.current = { qi:20 }; IG.roundIntroFor = 'g1';
  show('once shown for this game, never again (a second tap on Next asks the question)', due() === false);
  IG.roundIntroFor = ''; IG.doubleRoundNo = 0;
  show('"the last N questions" (no round) gets no intro', due() === false);
  var IG1 = { doubleRoundNo:1, doubleFirstQi:1, roundIntroFor:'', gameId:'g2', current:null };
  show('round 1 double: the intro comes before the first question', runLifted(liftFrom(H, 'introDue'), { G:IG1 })() === true);
  var sentI = [], timers = [], asked = 0, NQ = { G:{ busy:false, gameId:'g1', doubleRoundNo:3, doubleFirstQi:21, roundIntroFor:'', current:{ qi:20 } },
    send:function(m){ sentI.push(m); }, bcast:function(m){ sentI.push(m); }, setTimeout:function(f, ms){ timers.push([f, ms]); return 1; },
    clearTick:function(){}, clearErrForAction:function(){}, apiPost:function(){ asked++; return new Promise(function(){}); } };
  NQ.introDue = runLifted(liftFrom(H, 'introDue'), NQ);
  NQ.ROUND_INTRO_MS = 2600;
  var nq = runLifted(liftFrom(H, 'nextQuestion'), NQ); NQ.nextQuestion = nq;
  nq();
  show('Next: the TV gets "Round 3, Double points" and the question is NOT asked yet (no clock runs)', sentI.length === 1 && sentI[0].t === 'roundintro' && sentI[0].round === 3 && sentI[0].words === 'Double points' && asked === 0, JSON.stringify(sentI));
  show('the question is asked about 2.6 seconds later', timers.length === 1 && timers[0][1] >= 2000 && timers[0][1] <= 3500, JSON.stringify(timers.map(function(t){ return t[1]; })));
  timers[0][0]();
  show('and then it is asked, once', asked === 1, String(asked));

  /* R5 (review 30 Nov 2026): the 2.6 s timer belongs to the game and the moment it was armed in */
  function introRig(status){
    var o = { sent:[], timers:[], asked:0 };
    o.NQ = { G:{ busy:false, gameId:'g1', status:status, doubleRoundNo:3, doubleFirstQi:21, roundIntroFor:'', current:{ qi:20 } },
      send:function(m){ o.sent.push(m); }, bcast:function(m){ o.sent.push(m); }, setTimeout:function(f, ms){ o.timers.push([f, ms]); return 1; },
      clearTick:function(){}, clearErrForAction:function(){}, apiPost:function(){ o.asked++; return new Promise(function(){}); }, ROUND_INTRO_MS:2600 };
    o.NQ.introDue = runLifted(liftFrom(H, 'introDue'), o.NQ);
    o.NQ.nextQuestion = runLifted(liftFrom(H, 'nextQuestion'), o.NQ);
    o.NQ.nextQuestion();
    return o;
  }
  var ir = introRig('reveal');
  ir.timers[0][0]();
  show('normal intro after a reveal: the question is asked once, and Next is free again', ir.asked === 1 && ir.timers.length === 1 && ir.NQ.G.introOn === false, ir.asked + ' ' + ir.timers.length);
  ir = introRig('reveal');
  ir.NQ.G.status = 'setup';   // what endRound() does (End round, and End game while a game runs)
  ir.timers[0][0]();
  show('End round tapped during the intro: no question goes to the TV or phones of the ended game', ir.asked === 0 && ir.NQ.G.busy === false && ir.NQ.G.introOn === false, ir.asked + ' busy ' + ir.NQ.G.busy);
  ir = introRig('reveal');
  ir.NQ.G.status = 'setup'; ir.NQ.G.gameId = '';   // End game outside a live game clears the game
  ir.timers[0][0]();
  show('End game during the intro: nothing asked, no "This game is not running"', ir.asked === 0, String(ir.asked));
  ir = introRig('reveal');
  var G2 = ir.NQ.G; G2.gameId = 'g2'; G2.status = 'ready'; G2.busy = false; G2.current = null; G2.doubleRoundNo = 0; G2.doubleFirstQi = 0;   // a new game started inside the old 2.6 s, its lobby still filling
  var sentB = ir.sent.length;
  ir.timers[0][0]();
  show('a new game started during the old intro: the old timer does nothing to it (no question 1 before its show)', ir.asked === 0 && ir.sent.length === sentB && G2.gameId === 'g2' && G2.status === 'ready', ir.asked + ' ' + JSON.stringify(ir.sent.slice(sentB)));
  ir = introRig('roundboard');   // a paper night: "Start round 3" from the round's board
  ir.timers[0][0]();
  show('a paper night starting the round from its board still gets its question after the intro', ir.asked === 1, String(ir.asked));

  print('\na game of one round: no round intro');
  var I1 = { doubleRoundNo:1, doubleFirstQi:1, roundIntroFor:'', gameId:'g3', current:null, qtotal:10, doubleSeqs:[1,2,3,4,5,6,7,8,9,10] };
  var due1 = runLifted(liftFrom(H, 'introDue'), { G:I1 });
  show('10 questions, all of them double (one round): no "Round 1 / Double points" before question 1', due1() === false);
  I1.qtotal = 6; I1.doubleSeqs = [1,2,3,4,5,6];
  show('6 questions (one short round): no intro either', due1() === false);
  I1.qtotal = 25; I1.doubleSeqs = [1,2,3,4,5,6,7,8,9,10];
  show('control: round 1 of a 25-question game still gets its intro', due1() === true);
  var ir1 = introRig('ready');
  ir1.NQ.G.doubleRoundNo = 1; ir1.NQ.G.doubleFirstQi = 1; ir1.NQ.G.current = null; ir1.NQ.G.qtotal = 10; ir1.NQ.G.doubleSeqs = [1,2,3,4,5,6,7,8,9,10];
  ir1.sent.length = 0; ir1.timers.length = 0; ir1.asked = 0; ir1.NQ.G.busy = false; ir1.NQ.G.roundIntroFor = '';
  ir1.NQ.nextQuestion();
  show('Next on a one-round game asks question 1 at once (no intro sent, no 2.6 s wait)', ir1.asked === 1 && ir1.timers.length === 0 && !ir1.sent.some(function(m){ return m.t === 'roundintro'; }), ir1.asked + ' ' + JSON.stringify(ir1.sent));
  var tvc = runLifted(liftFrom(H, 'tvCountdown'), { G:{ countdown:true }, DEMO:true });
  show('a demo console never asks the TV to tick, and neither does a real one, even with a saved ON (Dean, 3 Dec 2026: kind of annoying, off for every venue)', tvc() === false && runLifted(liftFrom(H, 'tvCountdown'), { G:{ countdown:true }, DEMO:false })() === false);
  print('\nTHE COUNTDOWN SOUND SWITCH IS GONE (Dean, 3 Dec 2026, INBOX 1076 (1) and 1080)');
  show('the console renders no countdown sound switch: no field, group, label, note, painter or click handler left behind',
       !/countdownField|cfgCountdown|countdownNote|Countdown sound|paintCountdown|setCountdown/.test(H) && (H.match(/class="seg"/g) || []).length >= 1 && H.indexOf('id="cfgSpeed"') > 0 && H.indexOf('id="cfgDouble"') > 0);
  var sentOn = [], SG = { status:'question', countdown:true, doubleMode:'round', doubleRound:0, doublePoints:false, doubleLast:10 };
  var applyOn = runLifted(liftFrom(H, 'applyTriviaPrefs'), { G:SG, $:function(){ return null; }, send:function(m){ sentOn.push(m); },
    tvCountdown:runLifted(liftFrom(H, 'tvCountdown'), { G:SG, DEMO:false }), doubleModeOf:modeOf, paintDouble:function(){}, paintBuzzer:function(){}, setFromUrl:function(){ return true; } });
  applyOn({ countdown:true, double_points:true });
  show('a stored countdown ON (even mid-quiz) tells the TV nothing and starts no sound: no countdown message goes out, tvCountdown() is false',
       !sentOn.some(function(m){ return m.t === 'countdown'; }) && runLifted(liftFrom(H, 'tvCountdown'), { G:SG, DEMO:false })() === false, JSON.stringify(sentOn));
  var Sx = readFile('venueplay/app/trivia/screen.html');
  show('the TV never reads a countdown on a question or from a message: COUNT.on is only ever set from setCountdown(false) and the starting false; no sound starts even if a console says on',
       !/COUNT\.on\s*=\s*m\./.test(Sx) && /setCountdown\(false\)/.test(Sx) && !/setCountdown\(m\.on\)/.test(Sx) && /COUNT=\{ on:false \}/.test(Sx));


  /* ------------------------------------------------------------------ the TV */
  /* A REAL RECORDING (Dean, 30 Nov 2026, main INBOX 978: "the countdown sounds ... are not real"): the TV fetches and
     decodes Dean's pick when the question starts, starts it inside the last 10 seconds in step with the clock so its
     hit lands on 0, and stops it when the question ends early. Run on a recording AudioContext and a fake network. */
  print('\nthe TV (app/trivia/screen.html): a real recording over the last 10 seconds');
  var S = readFile('venueplay/app/trivia/screen.html');
  window = {};
  var XHR = [], HOLD = false, HELD = [], FAIL = {};
  window.XMLHttpRequest = function(){ this.status = 0; };
  window.XMLHttpRequest.prototype.open = function(m, u){ this.u = u; };
  window.XMLHttpRequest.prototype.send = function(){ XHR.push(this.u); var x = this;
    function go(){ if (FAIL[x.u]) { x.onerror(); return; } x.status = 200; x.response = { file:x.u }; x.onload(); }
    if (HOLD) HELD.push(go); else go(); };
  load('venueplay/app/vp-countdown.js'); load('venueplay/app/vp-buzzer.js');
  var C = window.VPCountdown;
  var LEN = { '/app/sounds/countdown-1-clock-ticking.mp3':8.098, '/app/sounds/countdown-2-time-pressure-bed.mp3':11.976, '/app/sounds/countdown-3-tension-bed-stinger.mp3':11.976,
              '/app/sounds/countdown-4-drumroll-into-crash.mp3':11.468, '/app/sounds/countdown-5-drumroll-hit.mp3':7.993, '/app/sounds/countdown-6-dramatic-riser.mp3':8.986, '/app/sounds/times-up.mp3':1.228 };
  var OSC = [], SRC = [], GAINS = [];
  function LOGR(){ C.log.length = 0; }
  function Param(){ this.value = 0; this.ramps = []; this.sets = []; } Param.prototype.setValueAtTime = function(v, t){ this.value = this.value || v; this.sets.push([v, t]); };
  Param.prototype.cancelScheduledValues = function(t){ this.ramps = this.ramps.filter(function(r){ return r[1] < t; }); this.sets = this.sets.filter(function(r){ return r[1] < t; }); }; Param.prototype.exponentialRampToValueAtTime = function(){}; Param.prototype.linearRampToValueAtTime = function(v, t){ this.ramps.push([v, t]); };
  function Node(){ this.gain = new Param(); this.frequency = new Param(); this.Q = new Param(); } Node.prototype.connect = function(){}; Node.prototype.start = function(){}; Node.prototype.stop = function(){};
  var CTX = { state:'running', currentTime:0, sampleRate:8000, destination:{},
    createGain:function(){ var g = new Node(); GAINS.push(g); return g; }, createBiquadFilter:function(){ return new Node(); },
    createOscillator:function(){ var o = new Node(); OSC.push(o); return o; },
    createBuffer:function(c, n){ return { getChannelData:function(){ return new Float32Array(n); } }; },
    createBufferSource:function(){ var n = new Node(); n.started = null; n.stopped = null;
      n.start = function(w, off){ this.started = { offset:off }; }; n.stop = function(t){ this.stopped = (t === undefined ? 0 : t); }; SRC.push(n); return n; },
    decodeAudioData:function(ab, ok){ ok({ duration:LEN[ab.file], file:ab.file }); },
    resume:function(){ return Promise.resolve(); } };
  var TVS = { said:[], rem:0 };   // rem: the time left the clock shows now (hostNow is endsAt minus it)
  var tvText = 'var curQ=null, BUZZ={on:false,said:""}, COUNT={on:false}, VP_DEMO=false, VP_PREVIEW=false, state={phase:"question"}, _ac=CTX, ringTimer=null;' +
    'function unlockAudio(){} function hostNow(){ return curQ ? curQ.endsAt - TVS.rem : 0; } function buzzSay(s){ TVS.said.push(s); } function stopRing(){ ringTimer=null; } function tickRing(){}' +
    liftFrom(S, 'timesUp') + liftFrom(S, 'countdownPreload') + liftFrom(S, 'countdownStop') + liftFrom(S, 'countdownTick') + liftFrom(S, 'setCountdown') + liftFrom(S, 'dblWords') +
    'return { set:function(k,v){ if(k==="q") curQ=v; else if(k==="demo") VP_DEMO=v; else if(k==="preview") VP_PREVIEW=v; else if(k==="phase") state.phase=v; else if(k==="buzz") BUZZ.on=v; },' +
    ' countdown:setCountdown, preload:countdownPreload, stop:countdownStop, tick:countdownTick, timesUp:timesUp, words:dblWords, on:function(){ return COUNT.on; } };';
  var TV = (new Function('window', 'CTX', 'TVS', 'setInterval', tvText))(window, CTX, TVS, function(){ return 1; });
  function Q(){ return { live:true, buzzed:false, endsAt:1000 }; }
  function run(from, to, step){ for (var ms = from; ms >= to; ms -= (step || 100)) { TVS.rem = ms; TV.tick(ms); if (ms <= 0) TV.timesUp(); } }
  function fresh(){ C.stop(CTX); OSC = []; SRC = []; XHR = []; GAINS = []; LOGR(); }   // C.stop: what renderQuestion does before each new question
  function starts(){ return C.log.filter(function(e){ return e.k === 'start'; }); }
  function ends(){ return C.log.filter(function(e){ return e.k === 'end'; }).length; }
  function stops(){ return C.log.filter(function(e){ return e.k === 'stop'; }).length; }
  function rec(){ return SRC.filter(function(s){ return s.started && s.buffer && /countdown-/.test(s.buffer.file); }); }
  function notes(){ return OSC.filter(function(o){ return Math.round(o.frequency.value) === 587; }).length; }
  function near(a, b){ return Math.abs(a - b) < 0.11; }

  show('OFF unless switched on', TV.on() === false);
  TV.set('q', Q()); fresh(); TV.preload();
  run(20000, -300);
  show('OFF: a whole question goes by in silence, and nothing is even downloaded', SRC.length === 0 && OSC.length === 0 && XHR.length === 0, JSON.stringify(XHR));
  fresh(); TV.countdown(true);
  show('ON: Dean\'s pick (default 1, the clock ticking) is fetched straight away, with the time\'s-up recording it ends on',
       XHR[0] === '/app/sounds/countdown-1-clock-ticking.mp3' && XHR.indexOf('/app/sounds/times-up.mp3') > 0 && C.ready(), JSON.stringify(XHR));
  TV.set('q', Q()); fresh(); TV.preload();
  show('a question starting again does not download it again (decoded once, kept for the night)', XHR.length === 0, JSON.stringify(XHR));
  run(20000, 8100);
  show('ON: nothing plays before the last 10 seconds (20 s down to 8.1 s: the clock\'s start point is 8 s)', SRC.length === 0, JSON.stringify(starts()));
  run(9000, 100);
  show('then the recording starts ONCE, at its start point, from its beginning', rec().length === 1 && starts().length === 1 && near(rec()[0].started.offset, 0), JSON.stringify(starts()));
  show('a real recording, not a made-up sound: no oscillator played', OSC.length === 0, OSC.length);
  run(0, -500);
  await Promise.resolve();
  show('at 0: the clock has no hit of its own, so the time\'s-up recording follows, once', ends() === 1 && SRC.filter(function(s){ return s.started && s.buffer && /times-up/.test(s.buffer.file); }).length === 1, JSON.stringify(C.log));
  show('the buzzer\'s two code-made notes do not play on top', notes() === 0 && OSC.length === 0);
  show('the console hears the TV\'s sound worked', TVS.said.indexOf('on') >= 0);

  TV.set('buzz', true); TV.set('q', Q()); fresh();
  run(3000, -200);
  show('with the time\'s-up buzzer on as well, still ONE end at 0 and no code-made notes', ends() === 1 && notes() === 0, JSON.stringify(C.log));
  TV.countdown(false); TV.set('q', Q()); fresh();
  run(3000, -200); TV.timesUp();
  show('control: buzzer only: no recording, the buzzer\'s own two notes, once', rec().length === 0 && ends() === 0 && notes() === 1, JSON.stringify(C.log));
  TV.set('buzz', false); TV.countdown(true);

  var q = Q(); TV.set('q', q); fresh();
  run(9000, 6100);
  q.buzzed = true; TV.stop();   // what renderReveal does when the host reveals early (everyone answered, or the host)
  run(6000, -300);
  show('revealed early with 6 seconds left: the recording stops (a short fade, no click) and nothing plays at 0',
       rec().length === 1 && rec()[0].stopped > 0 && stops() === 1 && ends() === 0, JSON.stringify(C.log));
  show('  the fade: the level ramps to 0, and the stop comes after the ramp', GAINS.length === 1 && GAINS[0].gain.ramps.length === 1 && GAINS[0].gain.ramps[0][0] === 0 && rec()[0].stopped >= GAINS[0].gain.ramps[0][1], JSON.stringify(GAINS.map(function(g){ return g.gain.ramps; })));
  TV.set('q', { live:false, buzzed:false, endsAt:1000 }); fresh();
  run(9000, -300);
  show('a TV that came back after the clock had run out stays quiet', SRC.length === 0 && OSC.length === 0);
  TV.set('q', Q()); TV.set('demo', true); fresh(); TV.preload();
  run(9000, -300);
  show('a demo (a sales page on somebody\'s laptop) never plays it', SRC.length === 0 && OSC.length === 0);
  TV.set('demo', false);
  /* THE CONSOLE'S PREVIEW (review 30 Nov 2026, S5): the host tablet frames the TV page (?preview=1) and feeds it every
     message, so on game 2 of a night it would play the countdown and the bell in step with the TV. It never sounds. */
  TV.set('buzz', true); TV.set('preview', true); TV.set('q', Q()); fresh(); TV.preload();
  run(9000, -300); TV.timesUp();
  show('the console\'s preview of the TV never plays the countdown, its end or the buzzer', SRC.length === 0 && OSC.length === 0 && starts().length === 0 && ends() === 0, JSON.stringify(C.log));
  TV.set('buzz', false); TV.set('preview', false);
  TV.set('phase', 'reveal'); TV.set('q', Q()); fresh();
  run(9000, -300);
  show('nothing starts once the room is on the reveal', SRC.length === 0);
  TV.set('phase', 'question');

  q = Q(); TV.set('q', q); fresh();
  run(9000, 4100);
  q.endsAt = 15000;                    // the host added 14 seconds
  run(18000, 9100);
  var mid = { st:starts().length, sp:stops() };
  run(9000, 100);
  show('time added while it plays: it stops, stays quiet over 10 s, then starts again in step', mid.st === 1 && mid.sp === 1 && starts().length === 2 && near(starts()[1].offset, 0), JSON.stringify(mid) + ' ' + JSON.stringify(starts()));
  q = Q(); TV.set('q', q); fresh();
  run(9000, 5100);
  q.endsAt = 3000;                     // 2 seconds added inside the window: 5 s left becomes 7
  run(7000, 6900);
  show('time added inside the last 10 seconds: it starts again at the new point (7 s left = 1 s into the clock)', starts().length === 2 && stops() === 1 && near(starts()[1].offset, 1.0), JSON.stringify(starts()));
  q = Q(); TV.set('q', q); fresh();
  run(4000, 3900);
  show('a TV that joins at 4 s left starts mid-recording, in step (4 s in)', starts().length === 1 && near(starts()[0].offset, 4.0), JSON.stringify(starts()));
  TV.set('q', Q()); fresh(); run(9000, 100, 1000);
  show('a slow clock (one look a second) starts it once', starts().length === 1, JSON.stringify(starts()));
  TV.set('q', Q()); fresh(); run(9000, 100, 30);
  show('a fast clock (every 30 ms) starts it once', starts().length === 1, JSON.stringify(starts()));
  q = Q(); TV.set('q', q); fresh(); run(9000, 6000); TV.countdown(false); run(5900, -300);
  show('switched off mid-countdown: it stops, and nothing at 0', stops() === 1 && ends() === 0, JSON.stringify(C.log));
  TV.countdown(true);

  /* SOUND HELD BY THE BROWSER (review 30 Nov 2026, S1): until the remote is pressed, the start waits on resume(). */
  var REL = [];
  function held(){ CTX.state = 'suspended'; CTX.resume = function(){ return new Promise(function(r){ REL.push(function(){ CTX.state = 'running'; r(); }); }); }; }
  async function allow(){ while (REL.length) REL.shift()(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); }
  var sAt = C.startAt() * 1000;
  held(); q = Q(); TV.set('q', q); fresh(); run(sAt, sAt);
  q.buzzed = true; TV.stop();          // revealed early while the TV still waits for its sound
  await allow();
  show('revealed early while the TV waits for its sound to be allowed: the recording never starts on the answer screen', rec().length === 0 && starts().length === 0, JSON.stringify(C.log));
  held(); q = Q(); TV.set('q', q); fresh(); run(sAt, sAt);
  TV.set('phase', 'reveal');           // the room moved on (the answer is up) while it waited
  await allow();
  show('the room moved on while it waited: nothing starts', starts().length === 0, JSON.stringify(C.log));
  TV.set('phase', 'question');
  held(); q = Q(); TV.set('q', q); fresh(); run(sAt, sAt);
  TVS.rem = sAt - 1500;                // 1.5 s went by before the sound was allowed
  await allow();
  show('allowed 1.5 s late: it starts from the time left then, so the hit still lands on 0', starts().length === 1 && near(starts()[0].offset, C.SOUNDS[C.COUNTDOWN_SOUND].hit - (sAt - 1500) / 1000), JSON.stringify(starts()));
  CTX.state = 'running'; CTX.resume = function(){ return Promise.resolve(); }; fresh();

  print('\nthe sound file (app/vp-countdown.js)');
  var keys = Object.keys(C.SOUNDS);
  show('six real recordings to pick from (Dean\'s 9 Nov shortlist), the setting COUNTDOWN_SOUND, default 1 until he picks',
       keys.join() === '1,2,3,4,5,6' && C.COUNTDOWN_SOUND === '1' && C.pick('') === '1' && C.pick(null) === '1', keys + ' / ' + C.COUNTDOWN_SOUND);
  show('the clock (1) ticks every second, so it starts 8 s before time up: ticks on 8 down to 1, the bell on 0 (review 30 Nov 2026, S2)', C.SOUNDS['1'].hit === 8 && C.startAt('1') === 8 && C.due(8000, '1') && !C.due(8100, '1'), C.SOUNDS['1'].hit);
  var LIC = readFile('venueplay/app/sounds/LICENSES.txt');
  show('the credits file is served to the public: titles, authors, links and licences, but no home-folder paths and nobody on our side named (review 30 Nov 2026, S4)',
       /Pixabay Content License/.test(LIC) && /Mixkit Sound Effects Free License/.test(LIC) && /SOURCES\.md/.test(LIC) && !/~\/|\/Users\/|venue-enrich|Dean/i.test(LIC), (LIC.match(/.*(~\/|\/Users\/|venue-enrich|Dean).*/i) || [''])[0]);
  show('a sound name it does not know plays the chosen one', C.pick('nonsense') === '1' && C.pick('7') === '1' && C.pick('constructor') === '1' && C.pick(4) === '4');
  var allOk = true, why = [];
  keys.forEach(function(k){
    var s = C.SOUNDS[k], f = null;
    try { f = readFile('venueplay' + s.file, 'binary'); } catch (e) {}
    var mp3 = !!f && f.length > 1000 && f[0] === 0xFF && (f[1] & 0xE0) === 0xE0;
    if (!mp3 || f.length > 400000 || !(C.startAt(k) <= 10) || (s.own && !(s.hit <= LEN[s.file]))) { allOk = false; why.push(k + ':' + (f ? f.length : 'missing')); }
  });
  show('every recording is in the repo, an MP3 (every TV browser decodes it), under 400 KB, and its hit lies inside it', allOk, why.join(' '));
  var stepOk = true, sw = [];
  keys.forEach(function(k){
    if (!C.due(Math.min(10, C.SOUNDS[k].hit) * 1000, k) || C.due(10001, k) || C.due(0, k)) { stepOk = false; sw.push(k + ' due'); }
    fresh(); C.preload(CTX, k);
    C.begin(CTX, 6000, k);
    var st = starts()[0], s = C.SOUNDS[k];
    if (!st || !near(st.offset, Math.max(0, s.hit - 6))) { stepOk = false; sw.push(k + ' ' + JSON.stringify(st)); }
    C.stop(CTX); C.end(CTX, k);
    if (OSC.length) { stepOk = false; sw.push(k + ' osc'); }
  });
  show('for all six: never before 10 s, never at 0; started in step so the hit lands on 0; no oscillator anywhere', stepOk, sw.join(' '));
  fresh(); C.end(CTX, '4');
  show('a recording with its own hit (4, the crash) adds nothing at 0', SRC.length === 0 && ends() === 1);
  fresh(); C.preload(CTX, '4'); C.begin(CTX, 6000, '4');
  var tg = GAINS[0] && GAINS[0].gain, left = LEN['/app/sounds/countdown-4-drumroll-into-crash.mp3'] - 4;
  show('the files are cut with no fade of their own, so its last 0.3 s fades to silence as it ends (no click; review 30 Nov 2026, S3)',
       !!tg && tg.ramps.length === 1 && tg.ramps[0][0] === 0 && Math.abs(tg.ramps[0][1] - left) < 0.01 && tg.sets.some(function(v){ return v[0] === 0.8 && Math.abs(v[1] - (left - 0.3)) < 0.01; }), JSON.stringify(tg && [tg.sets, tg.ramps]));
  C.stop(CTX);
  show('  an early stop drops that planned fade, then fades out at once', !!tg && tg.ramps.length === 1 && tg.ramps[0][0] === 0 && tg.ramps[0][1] <= 0.151, JSON.stringify(tg && tg.ramps));
  fresh(); HOLD = true; HELD = []; FAIL = {};
  var C2w = { XMLHttpRequest:window.XMLHttpRequest }; load('venueplay/app/vp-countdown.js');   // a fresh copy: nothing decoded yet
  C = window.VPCountdown; C2w = null;
  TV = (new Function('window', 'CTX', 'TVS', 'setInterval', tvText))(window, CTX, TVS, function(){ return 1; });
  XHR = []; TV.set('preview', true); TV.countdown(true); TV.preload();
  show('the console\'s preview of the TV never even downloads it (nothing decoded yet, switch on)', XHR.length === 0, JSON.stringify(XHR));
  TV.set('preview', false); TV.countdown(false);
  XHR = []; TV.set('demo', true); TV.countdown(true); TV.preload();
  show('a demo never even downloads it (nothing decoded yet, switch on; review 30 Nov 2026, S6)', XHR.length === 0, JSON.stringify(XHR));
  TV.set('demo', false); TV.countdown(false);
  TV.countdown(true); q = Q(); TV.set('q', q); fresh();
  run(9000, 7100);
  show('the file not decoded yet when the window opens: nothing plays, nothing breaks', SRC.length === 0 && starts().length === 0);
  while (HELD.length) HELD.shift()(); HOLD = false;
  run(7000, 6900);
  show('decoded at 7 s left: it starts then, in step (1 s in), not from its beginning', starts().length === 1 && near(starts()[0].offset, 1.0), JSON.stringify(starts()));
  FAIL['/app/sounds/countdown-3-tension-bed-stinger.mp3'] = true; fresh(); C.preload(CTX, '3'); C.preload(CTX, '3');
  show('a file that fails to load: asked for once, never again, and begin() says no', XHR.length === 1 && C.begin(CTX, 5000, '3') === false && !C.ready('3'), JSON.stringify(XHR));
  var said = [];
  C.play(null, C.buzz, function(s){ said.push(s); });
  show('no sound card: it says "off" and never throws', said[0] === 'off');
  var blocked = { state:'suspended', resume:function(){ return Promise.reject(new Error('blocked')); } };
  said = [];
  C.play(blocked, C.buzz, function(s){ said.push(s); });
  await Promise.resolve(); await Promise.resolve();
  show('sound blocked until the remote is pressed: "off", so the console can say so', said[0] === 'off', JSON.stringify(said));
  var PH = readFile('venueplay/app/trivia/play.html');
  show('the phones never load the countdown (TV only)', PH.indexOf('vp-countdown') < 0 && readFile('venueplay/play.html').indexOf('vp-countdown') < 0);

  print('\nthe TV stops it when the question ends early');
  var calls = [];
  var spyStop = function(){ calls.push('stop'); }, spyPre = function(){ calls.push('preload'); };
  var showFn = runLifted(liftFrom(S, 'show'), { countdownStop:spyStop, LAYERS:[], $:function(){ return { classList:{ toggle:function(){} } }; } });
  ['tvBoard', 'tvLobby', 'tvPodium'].forEach(function(w){ try { showFn(w); } catch (e) {} });
  var nOther = calls.length; calls = [];
  ['tvQ', 'tvReveal'].forEach(function(w){ try { showFn(w); } catch (e) {} });
  show('End game, the board, the lobby or the podium stop it; the question and its answer do not', nOther === 3 && calls.length === 0, nOther + ' / ' + calls.length);
  calls = [];
  var NOW = 0, cq = { endsAt:10000, qseq:1, options:[] };
  var revFn = runLifted(liftFrom(S, 'renderReveal'), { countdownStop:spyStop, curQ:cq, hostNow:function(){ return NOW; }, show:function(){} });
  NOW = 4000; try { revFn({ qseq:1 }); } catch (e) {}
  var early = calls.length; calls = [];
  cq.endsAt = 10000; NOW = 10100; try { revFn({ qseq:1 }); } catch (e) {}
  show('revealed early (everyone answered, or the host): stopped; revealed after 0: the hit rings out', early === 1 && calls.length === 0, early + ' / ' + calls.length);
  calls = [];
  var rqFn = runLifted(liftFrom(S, 'renderQuestion'), { countdownStop:spyStop, countdownPreload:spyPre, show:function(){} });
  try { rqFn({ qseq:2, secs:20, options:[] }); } catch (e) {}
  show('a new question (the host skips on): the last one\'s recording stops and this one\'s is fetched in time', calls[0] === 'stop' && calls[1] === 'preload', JSON.stringify(calls));

  print('\nthe console opens with both switches OFF (review G2 r9fri, S1)');
  var GDEF = (H.match(/\n    autoReveal:true,[^\n]*/) || [''])[0];
  show('the console\'s own starting state: double points OFF and the countdown OFF (a venue with nothing saved hears and doubles nothing)',
       / doublePoints:false,/.test(GDEF) && / countdown:false,/.test(GDEF) && !/doublePoints:true|countdown:true/.test(GDEF), GDEF.slice(0, 60));
  print('\nthe badge words (Dean, 30 Nov 2026: "Double points round" on the TV and console for a round OTHER than the last; the phone keeps "Counts double")');
  show('TV: a doubled ROUND reads exactly "Double points round"', TV.words(2) === 'Double points round' && TV.words(true) === 'Double points round');
  show('TV: the last round and "the last N questions" keep Dean\'s 11 Nov words "Last round counts double"', TV.words(false) === 'Last round counts double' && TV.words(0) === 'Last round counts double');
  /* the console decides which: dRound() is the round number for a round other than the last, 0 for the last round */
  var DG = { doubleRoundNo:0, doubleFirstQi:0, doubleSeqs:[], qtotal:0 };
  var seqsFrom = function(a, b){ var o = []; for (var i = a; i <= b; i++) o.push(i); return o; };
  var dRoundFn = runLifted(liftFrom(H, 'dRound'), { G:DG, isDouble:function(q){ return DG.doubleSeqs.indexOf(q) >= 0; },
                                                   dRoundIsLast:runLifted(liftFrom(H, 'dRoundIsLast'), { G:DG }) });
  DG.doubleRoundNo = 2; DG.doubleFirstQi = 11; DG.doubleSeqs = seqsFrom(11, 20); DG.qtotal = 30;
  var mid = [dRoundFn(11), dRoundFn(20), dRoundFn(21)];
  DG.qtotal = 20;
  var lastOf2 = [dRoundFn(11), dRoundFn(20)];
  DG.doubleRoundNo = 3; DG.doubleFirstQi = 21; DG.doubleSeqs = seqsFrom(21, 25); DG.qtotal = 25;
  var shortLast = dRoundFn(25);
  DG.doubleRoundNo = 1; DG.doubleFirstQi = 1; DG.doubleSeqs = seqsFrom(1, 10); DG.qtotal = 10;
  var oneRound = dRoundFn(5);
  DG.doubleRoundNo = 0; DG.doubleFirstQi = 0; DG.doubleSeqs = seqsFrom(21, 30); DG.qtotal = 30;
  var lastN = dRoundFn(25);
  show('console: round 2 of a 30-question game is a round other than the last: dRound 2 on its questions, 0 outside it', mid[0] === 2 && mid[1] === 2 && mid[2] === 0, JSON.stringify(mid));
  show('console: round 2 of a 20-question game IS the last round: dRound 0, so the TV keeps "Last round counts double"', lastOf2[0] === 0 && lastOf2[1] === 0, JSON.stringify(lastOf2));
  show('console: a short last round (21 to 25 of 25), a one-round game and "the last N" all say 0', shortLast === 0 && oneRound === 0 && lastN === 0, [shortLast, oneRound, lastN].join(','));
  var tagFn = runLifted(liftFrom(H, 'dblTag'), { isDouble:function(q){ return q === 21 || q === 9; }, dRound:function(q){ return q === 21 ? 3 : 0; } });
  show('console: a doubled round other than the last reads "Double points round"; the last round and "last N" keep COUNTS DOUBLE; others nothing',
       />Double points round</.test(tagFn(21)) && />COUNTS DOUBLE</.test(tagFn(9)) && tagFn(5) === '', tagFn(21) + ' | ' + tagFn(9));
  show('console: every question line uses that one badge (asking, revealed, held back)', (H.match(/dblTag\(q2?\.qseq\)/g) || []).length === 3 && H.indexOf("isDouble(q.qseq)?' &middot;") < 0);
  var made = [];
  var PS = { show:function(){}, $:function(id){ return { appendChild:function(n){ made.push(n.textContent); }, classList:{ add:function(){}, remove:function(){} }, textContent:'' }; },
             document:{ createElement:function(){ return { className:'', textContent:'' }; } } };
  prq = runLifted(liftFrom(PH, 'renderQuestion'), PS);
  try { prq({ qseq:1, double:true, dround:2, options:[], endsAt:9e12 }); } catch (e) {}
  try { prq({ qseq:2, double:true, dround:0, options:[], endsAt:9e12 }); } catch (e) {}
  try { prq({ qseq:3, double:false, dround:0, options:[], endsAt:9e12 }); } catch (e) {}
  show('phone: "Counts double" on a doubled round and on "the last N" alike, never "Double points round"; nothing on a single question', made.length === 2 && made[0] === 'Counts double' && made[1] === 'Counts double', JSON.stringify(made));
  show('phone: its script never paints the words "Double points round"', !/[=?:]\s*"Double points round"/.test(PH) && PH.indexOf('dp.textContent="Counts double"') > 0);

  print('\nthe label never flashes white, and the phone looks like the TV (Dean, 3 Dec 2026, INBOX 1076 (2))');
  /* the TV's own paintDouble, run on a pretend slot, as a question goes up (live) and on the answer screen */
  var slotKids = [], cls = [];
  var fakeSlot = { innerHTML:'x', appendChild:function(n){ slotKids.push(n); } };
  var pdFn = runLifted(liftFrom(S, 'paintDouble'), { dblWords:function(r){ return r ? 'Double points round' : 'Last round counts double'; },
    document:{ createElement:function(){ var n = { className:'', textContent:'', classList:{ add:function(c){ cls.push(c); n.className += ' ' + c; } } }; return n; } } });
  pdFn(fakeSlot, true, 2, true); pdFn(fakeSlot, true, 0, false);
  show('TV: a question going up paints the label steady: class dblpts only, nothing added to make it flash', slotKids.length === 2 && slotKids[0].className === 'dblpts' && slotKids[1].className === 'dblpts' && cls.length === 0,
       JSON.stringify([slotKids.map(function(k){ return k.className; }), cls]));
  /* every CSS rule that names the label, on the TV and the phone */
  function rulesFor(src, sel){ var out = [], re = /([^{}]*)\{([^{}]*)\}/g, m; src = src.replace(/\/\*[\s\S]*?\*\//g, '');
    while ((m = re.exec(src))) if (m[1].indexOf(sel) >= 0) out.push({ sel:m[1].trim(), body:m[2] }); return out; }
  function baseRule(src){ var r = rulesFor(src, '.dblpts').filter(function(x){ return /(^|\})\s*\.dblpts$/.test(x.sel) || x.sel === '.dblpts'; }); return r.length === 1 ? r[0].body : null; }
  function prop(body, k){ var m = new RegExp('(^|;)\\s*' + k + '\\s*:\\s*([^;]+)').exec(body || ''); return m ? m[2].trim() : null; }
  var tvRules = rulesFor(S, '.dblpts'), phRules = rulesFor(PH, '.dblpts');
  show('TV: no rule gives the label an animation (the 3 white flashes are gone), and no keyframes turn it white',
       tvRules.length > 0 && tvRules.every(function(r){ return !/animation\s*:\s*(?!none)/.test(r.body); }) && S.indexOf('dblflash') < 0 && S.indexOf('dp.classList.add("flash")') < 0,
       JSON.stringify(tvRules.filter(function(r){ return /animation/.test(r.body); })));
  var TB = baseRule(S), PB = baseRule(PH);
  function hex(v, src){ v = (v || '').toLowerCase(); if (v === 'var(--pink)') { var m = /--pink:\s*(#[0-9a-f]{6})/i.exec(src); v = m ? m[1].toLowerCase() : v; } return v === '#fff' ? '#ffffff' : v; }
  var look = function(B, src){ return { bg:hex(prop(B, 'background'), src), fg:hex(prop(B, 'color'), src), w:prop(B, 'font-weight'), tt:prop(B, 'text-transform'), ff:(prop(B, 'font-family') || '').split(',')[0].replace(/'/g, '') }; };
  var TL = look(TB, S), PL = look(PB, PH);
  show('TV: the label is venueplay pink #ff1f8e with white words, Hanken Grotesk 800, sentence case', TL.bg === '#ff1f8e' && TL.fg === '#ffffff' && TL.w === '800' && TL.tt === 'none' && TL.ff === 'Hanken Grotesk', JSON.stringify(TL));
  show('phone: the same look as the TV: pink, white words, the same font, weight and case', JSON.stringify(PL) === JSON.stringify(TL), JSON.stringify(PL) + ' vs TV ' + JSON.stringify(TL));
  show('phone: a plain rectangle like the TV (corners under 12px, no pill), and no animation on any phone label rule',
       parseFloat(prop(PB, 'border-radius')) < 12 && phRules.every(function(r){ return !/animation\s*:\s*(?!none)/.test(r.body); }), prop(PB, 'border-radius'));
  /* white on #FF1F8E is about 3.6 to 1: readable as LARGE text only (WCAG AA 3:1 at 18.66px bold and over) */
  function lum(h){ var c = [1, 3, 5].map(function(i){ var v = parseInt(h.substr(i, 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
  var ratio = (lum('#ffffff') + 0.05) / (lum(PL.bg || '#000000') + 0.05), pfs = parseFloat(prop(PB, 'font-size'));
  show('phone: white on pink (' + ratio.toFixed(2) + ' to 1) passes as large bold text: at least 18.66px and weight 700 or more', ratio >= 3 && pfs >= 18.66 && +PL.w >= 700, pfs + 'px, weight ' + PL.w);

  print('');
  if (bad) { print(bad + ' FAILED, ' + ran + ' run'); throw new Error(bad + ' countdown / double points round checks failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function(e){ print('CRASH ' + e + ' ' + (e && e.stack)); throw e; });
