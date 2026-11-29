/* THE COUNTDOWN SOUND AND THE DOUBLE POINTS ROUND, RUN, not read (Dean, 7 Nov 2026, feedback 9 items 11 and 26).

   11: "a question countdown sound, like a TikTok-style tick, then a buzz at time up. Only the LAST 10 SECONDS
       ticks". A venue setting, OFF for every venue that has not switched it on (new venues are asked in setup).
   26: "a Double points round instead of the last N questions. The host picks which round (default: the last
       round). On phone-only nights, a round is 10 questions. The TV and phones show Double points round."
       A venue that already set up "the last N questions" keeps exactly that.

   Runs the REAL code: the shipped game Worker on the rig (which questions double, the score, the saved keys,
   the phone's reload), the TV's own countdown functions lifted from app/trivia/screen.html with the real
   /app/vp-countdown.js and /app/vp-buzzer.js on a recording AudioContext, and the console's own functions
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
  var over = { G:C.G, effectiveCount:function(){ return C.n; }, dblRoundLen:function(){ return 10; } };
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
  show('the console saves the countdown switch, the mode and the round for the venue', prefs.countdown === true && prefs.double_mode === 'round' && prefs.double_round === 2 && prefs.double_points === true, JSON.stringify(prefs));
  PG.countdown = false; PG.doubleMode = 'last';
  prefs = runLifted(liftFrom(H, 'triviaPrefs'), { G:PG, $:function(){ return null; } })();
  show('OFF and "last" are saved as such (the saved keys merge, so leaving one out would keep the old value)', prefs.countdown === false && prefs.double_mode === 'last', JSON.stringify(prefs));

  var sent = [], AG = { status:'setup', countdown:false, doubleMode:'round', doubleRound:0, doublePoints:false, doubleLast:10 };
  var apply = runLifted(liftFrom(H, 'applyTriviaPrefs'), { G:AG, $:function(){ return null; }, send:function(m){ sent.push(m); },
    tvCountdown:function(){ return AG.countdown === true; }, doubleModeOf:modeOf, paintDouble:function(){}, paintCountdown:function(){}, paintBuzzer:function(){}, setFromUrl:function(){ return true; } });
  apply({ double_points:true, double_last:4 });
  show('an existing venue with "last 4 questions" saved opens on exactly that', AG.doubleMode === 'last' && AG.doubleLast === 4 && AG.doublePoints === true, JSON.stringify(AG));
  show('and its countdown stays OFF: nothing was saved, so nothing is switched on', AG.countdown === false && !sent.some(function(m){ return m.t === 'countdown' && m.on; }), JSON.stringify(sent));
  apply({ countdown:true, double_points:true, double_mode:'round', double_round:2 });
  show('a venue that switched it on: the countdown is on and the TV is told at once', AG.countdown === true && sent.some(function(m){ return m.t === 'countdown' && m.on === true; }), JSON.stringify(sent));
  show('and round 2 is the round', AG.doubleMode === 'round' && AG.doubleRound === 2);

  var dR = runLifted(liftFrom(H, 'dRound'), { G:{ doubleRoundNo:3 }, isDouble:function(q){ return q === 21; } });
  show('every doubled question goes out with its round number; others with 0', dR(21) === 3 && dR(5) === 0);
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
  show('a demo console never asks the TV to tick', tvc() === false && runLifted(liftFrom(H, 'tvCountdown'), { G:{ countdown:true }, DEMO:false })() === true);

  /* ------------------------------------------------------------------ the TV */
  print('\nthe TV (app/trivia/screen.html): the last 10 seconds tick, then a buzz');
  var S = readFile('venueplay/app/trivia/screen.html');
  window = {};
  load('venueplay/app/vp-countdown.js'); load('venueplay/app/vp-buzzer.js');
  var OSC = [];
  function LOGR(){ if (window.VPCountdown) window.VPCountdown.log.length = 0; }
  function Param(){ this.value = 0; } Param.prototype.setValueAtTime = function(v){ this.value = this.value || v; }; Param.prototype.exponentialRampToValueAtTime = function(){}; Param.prototype.linearRampToValueAtTime = function(){};
  function Node(){ this.gain = new Param(); this.frequency = new Param(); this.Q = new Param(); } Node.prototype.connect = function(){}; Node.prototype.start = function(){}; Node.prototype.stop = function(){};
  var CTX = { state:'running', currentTime:0, sampleRate:8000, destination:{},
    createGain:function(){ return new Node(); }, createBiquadFilter:function(){ return new Node(); },
    createOscillator:function(){ var o = new Node(); OSC.push(o); return o; },
    createBuffer:function(c, n){ return { getChannelData:function(){ return new Float32Array(n); } }; },
    createBufferSource:function(){ return new Node(); }, resume:function(){ return Promise.resolve(); } };
  var TVS = { said:[] };
  var tvText = 'var curQ=null, BUZZ={on:false,said:""}, COUNT={on:false}, VP_DEMO=false, state={phase:"question"}, _ac=CTX, ringTimer=null;' +
    'function unlockAudio(){} function buzzSay(s){ TVS.said.push(s); } function stopRing(){ ringTimer=null; } function tickRing(){}' +
    liftFrom(S, 'timesUp') + liftFrom(S, 'countdownTick') + liftFrom(S, 'setCountdown') + liftFrom(S, 'dblWords') +
    'return { set:function(k,v){ if(k==="q") curQ=v; else if(k==="demo") VP_DEMO=v; else if(k==="phase") state.phase=v; else if(k==="buzz") BUZZ.on=v; },' +
    ' countdown:setCountdown, tick:countdownTick, timesUp:timesUp, words:dblWords, on:function(){ return COUNT.on; } };';
  var TV = (new Function('window', 'CTX', 'TVS', 'setInterval', tvText))(window, CTX, TVS, function(){ return 1; });
  function freqs(){ return OSC.map(function(o){ return Math.round(o.frequency.value); }); }
  function run(from, to, step){ for (var ms = from; ms >= to; ms -= (step || 100)) { TV.tick(ms); if (ms <= 0) TV.timesUp(); } }
  /* What the TV asked the countdown to play, from the sound file's own log (9 Nov 2026: three sounds to pick from,
     so the checks count ticks and stings, not one sound's frequencies). */
  function ticks(){ return window.VPCountdown.log.filter(function(e){ return e.k === 'tick'; }).length; }
  function buzzes(){ return window.VPCountdown.log.filter(function(e){ return e.k === 'end'; }).length; }
  function notes(){ return OSC.filter(function(o){ return Math.round(o.frequency.value) === 587; }).length; }

  show('OFF unless switched on', TV.on() === false);
  TV.set('q', { live:true, buzzed:false, lastTick:0 }); OSC = []; LOGR();
  run(20000, -300);
  show('OFF: a whole question goes by in silence', OSC.length === 0, JSON.stringify(freqs()));
  TV.countdown(true); TV.set('q', { live:true, buzzed:false, lastTick:0 }); OSC = []; LOGR();
  run(20000, 10100);
  show('ON: nothing from 20 seconds down to 10.1', OSC.length === 0, JSON.stringify(freqs()));
  run(10000, 100);
  show('then exactly ten ticks, one for each of the last ten seconds', ticks() === 10, ticks() + ' ' + JSON.stringify(freqs()));
  run(0, -500);
  await Promise.resolve();
  show('then one buzz at 0', buzzes() === 1, JSON.stringify(freqs()));
  show('the buzz is the countdown\'s own: the time\'s-up buzzer\'s two notes do not play on top', notes() === 0);
  show('the console hears the TV\'s sound worked', TVS.said.indexOf('on') >= 0);

  TV.set('buzz', true); TV.set('q', { live:true, buzzed:false, lastTick:0 }); OSC = []; LOGR();
  run(3000, -200);
  show('with the time\'s-up buzzer on as well, still ONE buzz at 0', buzzes() === 1 && notes() === 0, JSON.stringify(freqs()));
  TV.countdown(false); TV.set('q', { live:true, buzzed:false, lastTick:0 }); OSC = []; LOGR();
  run(3000, -200); TV.timesUp();
  show('control: buzzer only: no ticks, its own two notes, once', ticks() === 0 && buzzes() === 0 && notes() === 1, JSON.stringify(freqs()));
  TV.set('buzz', false); TV.countdown(true);

  var q = { live:true, buzzed:false, lastTick:0 }; TV.set('q', q); OSC = []; LOGR();
  run(10000, 6100);
  q.buzzed = true;   // what renderReveal does when the host reveals early
  run(6000, -300);
  show('revealed early with 6 seconds left: the ticks stop and no buzz', ticks() === 4 && buzzes() === 0, ticks() + ' ' + JSON.stringify(freqs()));
  TV.set('q', { live:false, buzzed:false, lastTick:0 }); OSC = []; LOGR();
  run(9000, -300);
  show('a TV that came back after the clock had run out stays quiet', OSC.length === 0);
  TV.set('q', { live:true, buzzed:false, lastTick:0 }); TV.set('demo', true); OSC = []; LOGR();
  run(9000, -300);
  show('a demo (a sales page on somebody\'s laptop) never ticks', OSC.length === 0);
  TV.set('demo', false); TV.set('phase', 'reveal'); TV.set('q', { live:true, buzzed:false, lastTick:0 }); OSC = []; LOGR();
  run(9000, -300);
  show('nothing ticks once the room is on the reveal', OSC.length === 0);
  TV.set('phase', 'question');

  q = { live:true, buzzed:false, lastTick:0 }; TV.set('q', q); OSC = []; LOGR();
  run(10000, 4100);
  run(18000, 10100);   // the host added 14 seconds
  var before = ticks();
  run(10000, 100);
  show('time added: quiet again until the last 10 seconds, then all ten tick', before === 6 && ticks() === 16, before + ' then ' + ticks());
  q = { live:true, buzzed:false, lastTick:0 }; TV.set('q', q); OSC = []; LOGR();
  run(10000, 9100);    // "10" has ticked
  run(15000, 10100);   // the host added 5 seconds
  run(10000, 100);
  show('time added just after "10" ticked: the clock comes back to 10 and it ticks again', ticks() === 11, ticks());
  show('a slow clock (one look a second) still ticks every second, never twice', (function(){ TV.set('q', { live:true, buzzed:false, lastTick:0 }); OSC = []; LOGR(); run(10000, 1, 1000); return ticks() === 10; })(), ticks());
  OSC = []; LOGR(); TV.set('q', { live:true, buzzed:false, lastTick:0 });
  run(10000, 100, 30);
  show('a fast clock (every 30 ms) ticks once a second, never twice', ticks() === 10, ticks());

  print('\nthe sound file');
  show('due(): seconds 10 to 1 tick, 11 and 0 do not, the same second never twice',
       window.VPCountdown.due(10000, 0) === 10 && window.VPCountdown.due(10001, 0) === 0 && window.VPCountdown.due(0, 0) === 0 && window.VPCountdown.due(9500, 10) === 0 && window.VPCountdown.due(900, 2) === 1);
  var C = window.VPCountdown;
  show('three sounds to pick from (Dean, 9 Nov 2026), and the TV plays one until he picks', C.STYLES.join() === 'pulse,clock,drums' && C.STYLES.indexOf(C.STYLE) >= 0, C.STYLES + ' / ' + C.STYLE);
  C.STYLES.forEach(function(st){
    OSC = []; LOGR(); C.tick(CTX, 7, st); var calm = OSC.length, calmTop = Math.max.apply(null, freqs());
    OSC = []; C.tick(CTX, 2, st); var hot = OSC.length, hotTop = Math.max.apply(null, freqs());
    show(st + ': the last three seconds build (more going on, or higher)', hot > calm || hotTop > calmTop * 1.1, calm + '/' + calmTop + ' then ' + hot + '/' + hotTop);
    OSC = []; C.tick(CTX, 3, st); var t3 = Math.max.apply(null, freqs()); OSC = []; C.tick(CTX, 1, st); var t1 = Math.max.apply(null, freqs());
    show(st + ': and keep rising to the last second', t1 >= t3, t3 + ' then ' + t1);
    function voices(left){ OSC = []; C.tick(CTX, left, st); return OSC.length; }
    function top(left){ OSC = []; C.tick(CTX, left, st); return Math.round(OSC[0].frequency.value); }   // the beat's own voice, the first one each second
    var v10 = voices(10), v6 = voices(6), v4 = voices(4), v2 = voices(2), v1 = voices(1);
    show(st + ': URGENCY (Dean, 9 Nov 2026): more and more going on as the seconds run out (10, 6, 4, 2, 1)', v10 <= v6 && v6 < v4 && v4 < v2 && v2 < v1, [v10, v6, v4, v2, v1].join(','));
    show(st + ': and the beat climbs in pitch across the ten seconds', top(1) > top(10) * 1.3, top(10) + ' then ' + top(1));
    OSC = []; C.end(CTX, st);
    show(st + ': the end is a musical sting (a chord, several notes), not the old buzz', OSC.length >= 4 && freqs().indexOf(150) < 0, JSON.stringify(freqs()));
  });
  OSC = []; LOGR(); C.tick(CTX, 5, 'nonsense');
  show('a sound name it does not know plays the chosen one', C.log.length === 1 && C.log[0].style === C.STYLE);
  var said = [];
  window.VPCountdown.play(null, window.VPCountdown.buzz, function(s){ said.push(s); });
  show('no sound card: it says "off" and never throws', said[0] === 'off');
  var blocked = { state:'suspended', resume:function(){ return Promise.reject(new Error('blocked')); } };
  said = [];
  window.VPCountdown.play(blocked, window.VPCountdown.buzz, function(s){ said.push(s); });
  await Promise.resolve(); await Promise.resolve();
  show('sound blocked until the remote is pressed: "off", so the console can say so', said[0] === 'off', JSON.stringify(said));

  print('\nthe badge words');
  show('the badge keeps Dean\'s words of 11 Nov (INBOX 168/170 item 4b), a whole round or the last N questions: "Last round counts double"', TV.words(true) === 'Last round counts double' && TV.words(false) === 'Last round counts double');

  print('');
  if (bad) { print(bad + ' FAILED, ' + ran + ' run'); throw new Error(bad + ' countdown / double points round checks failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function(e){ print('CRASH ' + e + ' ' + (e && e.stack)); throw e; });
