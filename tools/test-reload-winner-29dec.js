/* A CONSOLE RELOAD AT A WINNER MOMENT NEVER LOSES THE WINNER, AND A SECOND DEVICE NEVER DRAWS OVER A RUNNING RAFFLE
   UNASKED (rig game play audit, builds/audit-28dec/G-games-rig-r1.md, faults M1, M3, R1, R11, D1, 29 Dec 2026).

   R1   raffle: a reload while the TV spins sent to_ads (the round is only on the page once the spin lands). On the second
        prize or later the TV first played its goodbye, was handed the winner by the reloaded console, and then went to
        the ads over it.
   D1   members draw: the same to_ads, and the drawn member was only saved on the tablet once the spin landed.
   M1   musical bingo: the phone said its claim once. A console that came back never heard it.
   M3   musical bingo: the "won" box (pick what to play for next) lived in memory only. After a reload nobody could win.
   R11  a raffle start on a second device ended the running raffle with no question, and the first console's next tap
        then wiped the second one's winner off the TV.

   The shipped functions are lifted out of the pages by name and run against a fake page, a fake channel and a fake
   localStorage; a "reload" is a new page on the same localStorage. The Worker half runs the real Worker on
   tools/rig-game-worker.js.

   Run: jsc tools/test-reload-winner-29dec.js   (from the repo root) */
load('tools/rig-game-worker.js');

var RH = readFile('venueplay/app/raffle/host.html'), MH = readFile('venueplay/app/members/host.html'),
    UH = readFile('venueplay/app/musical/host.html'), UP = readFile('venueplay/app/musical/play.html'),
    US = readFile('venueplay/app/musical/screen.html');

/* from the opening brace at or after i to its match, skipping strings and comments */
function toClose(t, i) {
  var d = 0, q = null, j = t.indexOf('{', i);
  for (; j < t.length; j++) { var c = t[j], n = t[j + 1];
    if (q) { if (c === '\\') { j++; continue; } if (c === q) q = null; continue; }
    if (c === '/' && n === '/') { j = t.indexOf('\n', j); continue; }
    if (c === '/' && n === '*') { j = t.indexOf('*/', j + 2) + 1; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (!d) return j + 1; } }
  throw new Error('no closing brace');
}
function lift(t, name, optional) {
  var i = t.indexOf('  function ' + name + '(');
  if (i < 0) { if (optional) return ''; throw new Error('cannot find ' + name + ': a test that cannot find its subject cannot fail'); }
  return t.slice(i, toClose(t, i)) + '\n';
}
/* the pagehide handler that hands the TV back */
function liftLeave(t) {
  var at = -1, re = /window\.addEventListener\("pagehide", function\(\)\{/g, m;
  while ((m = re.exec(t))) { var f = t.slice(m.index + 'window.addEventListener("pagehide", '.length, toClose(t, m.index)); if (/to_ads/.test(f)) return 'function leavePage' + f.slice('function'.length) + '\n'; }
  throw new Error('no pagehide handler sends to_ads');
}
function store() { var s = {}; return { s: s, getItem: function (k) { return s[k] == null ? null : s[k]; }, setItem: function (k, v) { s[k] = String(v); }, removeItem: function (k) { delete s[k]; } }; }
function El(id) { this.id = id; this.value = ''; this.textContent = ''; this.innerHTML = ''; this.disabled = false; this.checked = false; this.style = {}; var c = this.c = {};
  this.classList = { add: function () { for (var i = 0; i < arguments.length; i++) c[arguments[i]] = 1; }, remove: function () { for (var i = 0; i < arguments.length; i++) delete c[arguments[i]]; },
    toggle: function (k, on) { if (on === undefined) on = !c[k]; if (on) c[k] = 1; else delete c[k]; }, contains: function (k) { return !!c[k]; } }; }
El.prototype.setAttribute = El.prototype.focus = El.prototype.appendChild = El.prototype.scrollIntoView = function () {};
function dom() { var e = {}; return function (id) { return e[id] || (e[id] = new El(id)); }; }
async function flush() { for (var i = 0; i < 60; i++) await null; }
function types(l) { return l.map(function (m) { return m.t; }); }
function clone(o) { return JSON.parse(JSON.stringify(o)); }

/* ---- the raffle console ---- */
function raffle(ls, w) {
  w = w || {};
  var P = { sent: [], raw: [], calls: [], errs: [], timers: [], tvWaits: [], fetches: 0 };
  var src = "var VP_GAME_API='https://g', window={}, _leaving=false, CD=null, _suppressIdle=false, _errKey='', _redrawArm=null, RAFFLE_SAVE_MAX_AGE=21600000, CLAIM_DEFAULT_S=180, ANNOUNCE_MS=4000, REDRAW_NOTICE_MS=3000, startDrawFlags=0;\n" +
    "var G={ venueId:'v1', code:'ABCDEF', sessionId:'', gameId:'', gameSig:'', prize:'', prizes:['Meat tray','Bar tab'], prizeIdx:0, min:1, max:150, winnersCount:1, time:180, drawLength:4, jackOn:false, jackAmt:0, allowRedraw:true, savedPrizes:[], serverPad:null, drawn:{}, round:null, results:[], raffles:[], raffleId:'', busy:false, lastWin:null };\n" +
    "var TVC={ onAir:function(){ return w.onAir!==false; }, whenShowing:function(fn){ if(w.tvSlow) P.tvWaits.push(fn); else fn(true); }, heard:function(){}, release:function(){}, claim:function(){} }, TVA={ heard:function(){} };\n" +
    "function send(m){ P.sent.push(clone(m)); } function rawSend(m){ P.raw.push(clone(m)); }\n" +
    "function apiPost(p,b){ P.calls.push([p,b]); return w.api(p,b,P); } function gameOnAsk(p,b){ return apiPost(p,b); }\n" +
    "function fetch(u){ P.fetches++; if(P.hang) return new Promise(function(){}); return Promise.resolve(w.snap===undefined ? { ok:false } : { ok:true, json:function(){ return Promise.resolve(clone(w.snap)); } }); }\n" +
    "function setTimeout(f,ms){ P.timers.push({f:f,ms:ms}); return P.timers.length; } function clearTimeout(){} function setInterval(){ return 1; } function clearInterval(){}\n" +
    "function hostError(m){ P.errs.push(m); } function hostStatus(){} function clearHostErrorIf(){} function clearHostError(){}\n" +
    ['renderJackWarn', 'renderPrizeList', 'renderResults', 'renderRafflePick', 'drawBtnIdle', 'drawBtnNext', 'drawBtnBusy', 'drawBtnWaiting', 'startLocalSpin', 'stopSpin', 'stopCountdown', 'clearTimers', 'updateCd', 'disarmRedraw', 'rulesAgain', 'addPrize', 'syncStep', 'logResults', 'finalizeSimple', 'sendPick', 'show', 'onCount'].map(function (n) { return 'function ' + n + '(){}'; }).join(' ') + "\n" +
    "function skipsProblem(){ return ''; } function parseSkips(){ return []; } function validRange(){ return true; } function remainingCount(){ return 9; } function liquorBlocked(){ return false; } function readInputs(){ if(+$('rfStart').value>0) G.min=+$('rfStart').value; if(+$('rfEnd').value>0) G.max=+$('rfEnd').value; }\n" +
    "function padWidth(){ return 3; } function drawMs(){ return 9000; } function announcing(){ return false; } function drawingPrize(){ return G.prizes[G.prizeIdx]||''; } function prizeLabel(){ return drawingPrize(); } function pad(n){ return ('00'+n).slice(-3); } function money(n){ return '$'+n; } function dollarsText(n){ return String(n/100); } function esc(s){ return String(s); } function lower(s){ return s; } function celebrating(){ return false; }\n" +
    "function sendDrawing(){ send({t:'drawing'}); } function sendIdle(){ if(_suppressIdle||celebrating()) return; send({t:'idle'}); } function sendState(){ send({t:'state'}); } function renderRange(){ if(!G.round && !G.busy) sendIdle(); }\n" +
    "function winnerMsg(t){ return { t:'winner', numbers:G.round.numbers, prizeLabel:G.round.prize, time:t }; } function vpAsk(){ return Promise.resolve(true); } function drawBody(){ return { game_id:G.gameId }; }\n" +
    ['raffleKey', 'saveRaffle', 'clearRaffle', 'restorePrizes', 'restoreRaffle', 'raffleSig', 'openSession', 'ensureRaffleGame', 'startDraw', 'revealServer', 'onRedraw', 'onPair'].map(function (n) { return lift(RH, n); }).join('') +
    lift(RH, 'ifOurs', true) + liftLeave(RH) +
    "P.G=G; P.start=startDraw; P.redraw=onRedraw; P.leave=leavePage; P.restore=restoreRaffle; P.pair=onPair; P.reveal=revealServer; P.ensure=ensureRaffleGame; P.save=saveRaffle; P.sig=raffleSig; return P;";
  return new Function('P', 'w', '$', 'localStorage', 'clone', 'Promise', 'VP', src)(P, w, dom(), ls, clone, Promise, { noteOpenSession: function () {} });
}
/* ---- the members console ---- */
function members(ls, w) {
  w = w || {};
  var P = { sent: [], raw: [], calls: [], errs: [], timers: [], tvWaits: [], asks: 0 };
  P.$ = dom();
  var src = "var VP_GAME_API='https://g', _roomSlug='', window={}, _leaving=false, CD=null, subscribed=true, _drawAgainOk=false, MD_SAVE_MAX_AGE=21600000, NO_PRESENT_NOTE='', LOAD_FAIL_MSG='';\n" +
    "var G={ venueId:'v1', draws:[{ id:'d1', name:'Badge draw', current_jackpot_cents:20000, last_drawn_date:w.drawnToday?new Date().toISOString().slice(0,10):'' }], currentDrawId:'d1', members:[{id:'m7',member_number:7}], round:null, busy:false, canManage:true };\n" +
    "var TVC={ onAir:function(){ return true; }, whenShowing:function(fn){ if(w.tvSlow) P.tvWaits.push(fn); else fn(true); } };\n" +
    "function send(m){ P.sent.push(clone(m)); } function rawSend(m){ P.raw.push(clone(m)); } function apiPost(p,b){ P.calls.push([p,b]); return w.api(p,b,P); }\n" +
    "function setTimeout(f,ms){ P.timers.push({f:f,ms:ms}); return P.timers.length; } function clearTimeout(){} function setInterval(){ return 1; } function clearInterval(){}\n" +
    "function hostError(m){ P.errs.push(m); } function askDrawAgain(){ P.asks++; } function curDraw(){ for(var i=0;i<G.draws.length;i++) if(G.draws[i].id===G.currentDrawId) return G.draws[i]; return null; } function activeMembers(){ return G.members; } function noPresent(){ return false; } function sendState(){ send({t:'state'}); } function sendIdle(){ send({t:'idle'}); }\n" +
    ['renderStats', 'renderMembers', 'renderSettings', 'updateClaimCd', 'syncStep', 'applyPresentRule', 'clearTimers', 'hideWinnerCard', 'stopClaimTimer', 'drawBtnIdle', 'rulesAgain', 'clearHostErrorIf'].map(function (n) { return 'function ' + n + '(){}'; }).join(' ') + "\n" +
    "function winnerMsg(){ return { t:'winner', number:G.round.number, name:G.round.name }; }\n" +
    ['mdKey', 'saveRound', 'clearRound', 'restoreRound', 'alreadyDrawnTonight', 'startDraw', 'revealWinner'].map(function (n) { return lift(MH, n); }).join('') + lift(MH, 'roundOf', true) + lift(MH, 'saveDrawing', true) + (/  var MD_OPEN_MAX_AGE=.*/.exec(MH) || [''])[0] + '\n' + liftLeave(MH) +
    "P.G=G; P.start=startDraw; P.leave=leavePage; P.restore=restoreRound; return P;";
  return new Function('P', 'w', '$', 'localStorage', 'clone', 'Promise', src)(P, w, P.$, ls, clone, Promise);
}
/* ---- the musical bingo console ---- */
function musical(ls, w) {
  w = w || {};
  var P = { tv: [], room: [], calls: [], errs: [], timers: [], nexts: 0 };
  P.$ = dom();
  var src = "var VP_GAME_API='https://g', LIB={byTitle:{},byTitleArtist:{}}, _claimSeq=0, _revealTimer=null, _roomLast=0, lastGameTouch=Date.now(), STALE_GAME_MS=1e9, MUSIC_SAVE_MAX_AGE=21600000, subscribed=true;\n" +
    "var window={}; (function(window){ " + readFile('venueplay/app/vp-setupuse.js') + "\n})(window); var VPSetupUse=window.VPSetupUse, _round=VPSetupUse.round; VPSetupUse.prizeButtons=function(){}; VPSetupUse.round=function(){ var r=_round.apply(this, arguments), n=r.next; r.next=function(){ P.nexts++; return n(); }; return r; }; var document={}, VP_HOLD={ release:function(){} };\n" +
    /var WORKER_TO_PAT=\{[^}]*\};/.exec(UH)[0] + "\nvar PATTERN_NAMES={ one:'One line across', two:'Two lines across', full:'Full house', any:'Any line' };\n" +
    "var G={ venueId:'v1', consoleId:'c1', status:'setup', pattern:'one', prize:'Bar tab', songs:[], played:{}, playedOrder:[], claims:[], claim:null, busy:false, won:false, prizesWon:[], setupPrefs:{ rounds:3, prizes:['Bar tab','Seafood platter','Gold pass'] } };\n" +
    "function send(m){ P.tv.push(clone(m)); } function gsend(m){ P.room.push(clone(m)); } function bcast(m){ send(m); gsend(m); } function apiPost(p,b){ P.calls.push([p,b]); return w.api(p,b,P); }\n" +
    "function fetch(){ return Promise.resolve({ ok:true, json:function(){ return Promise.resolve(clone(w.snap)); } }); }\n" +
    "function setTimeout(f,ms){ P.timers.push({f:f,ms:ms}); return P.timers.length; } function clearTimeout(){}\n" +
    "function hostError(m){ P.errs.push(m); } function clearErrForAction(){}\n" +
    ['clearLobby', 'openGameChannel', 'syncPlayBtn', 'armRevealMirror', 'syncRevealBtn', 'endBtnHold', 'endBtnReset', 'postMusicReport', 'closeNight', 'fillRoundPrize', 'stopAudio', 'pauseForClaim', 'resumeAfterClaim', 'renderClaimQueue', 'touchGame', 'sendPlayers', 'renderJoinCounts', 'sendState'].map(function (n) { return 'function ' + n + '(){}'; }).join(' ') + "\n" +
    "var ch=null, client={ channel:function(){ return { on:function(){}, subscribe:function(f){ P.tvUp=f; } }; } }, TVA={ heard:function(){}, pair:function(){} }, _hboost=1, _tvApp='', _leaving=false; function noteTvAudio(){} function syncMonitorBtn(){} function flushQueue(){} function syncRoomCode(){} function onMsg(){}\n" +
    "function renderConsole(){ syncCarry(); } function musicalPrizeCap(s){ return String(s||''); } function wallPrize(s){ return s; } function playedArray(){ return []; } function playerCount(){ return 3; } function shuffledQueue(){ return []; } function esc(s){ return String(s); } function songKey(s){ return s.song_id||s.title; } function taKey(a,b){ return a+'|'+b; } function normTitle(s){ return s; } function findSong(){ return null; } function playedMsg(){ return { t:'played', replay:1 }; } function rosterJoin(){ return true; }\n" +
    ['clearClaims', 'sortClaims', 'claimPendingMsg', 'musicKey', 'saveMusic', 'clearMusic', 'readMusicSave', 'revealedAfterRestore', 'restoreMusicFrom', 'nextPat', 'nextPatOptions', 'syncCarry', 'joinNames', 'afterWin', 'hostConfirm', 'hostConfirmAll', 'carryOn', 'hostReject', 'endGameNow', 'reassertToTv', 'tvHere', 'connect'].map(function (n) { return lift(UH, n); }).join('') +
    ['confirmClaim', 'holdWin', 'backToWin', 'replayWin', 'winnerMsg', 'showWonBox', 'sayCarryOn', 'notePaid', 'isPaid', 'tellWhere', 'dropAnswered', 'landed', 'confirmFailed'].map(function (n) { return lift(UH, n, true); }).join('') +
    "function claimIn(m){ " + claimBranch() + " }\n" +
    "P.G=G; P.confirm=hostConfirm; P.confirmAll=hostConfirmAll; P.carry=carryOn; P.reject=hostReject; P.claim=claimIn; P.save=saveMusic; P.reassert=reassertToTv; P.end=endGameNow; P.tvHere=tvHere; P.pair=connect; P.boot=function(){ return restoreMusicFrom(readMusicSave()); }; return P;";
  return new Function('P', 'w', '$', 'localStorage', 'clone', 'Promise', src)(P, w, P.$, ls, clone, Promise);
}
function claimBranch() { var i = UH.indexOf('    else if(m.t==="claim"){'); if (i < 0) throw new Error('no claim branch'); return UH.slice(i + '    else '.length, toClose(UH, i)); }
function never() { return new Promise(function () {}); }
function no(status, extra) { var e = new Error('refused'); e.status = status; for (var k in (extra || {})) e[k] = extra[k]; return Promise.reject(e); }

/* the Worker's database: one night, one raffle running with ticket 16 drawn */
var S = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', G1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
function world() {
  DB = { vp_venues: [{ id: VENUE, name: 'Test Pub', slug: 'test-pub', status: 'active', join_code: 'ACDEFG', au_state: 'QLD', max_players: 100 }], vp_venue_groups: [], vp_venue_settings: [],
    vp_sessions: [{ id: S, venue_id: VENUE, status: 'running', join_code: 'ACDEFG', lobby_format: 'raffle', state_version: 5, opened_at: new Date(NOWMS - 3600e3).toISOString(), created_at: new Date(NOWMS - 3600e3).toISOString(), plan_cap_at_start: 100 }],
    vp_players: [], vp_games: [{ id: G1, session_id: S, seq: 1, format: 'raffle', status: 'running', started_at: new Date(NOWMS - 1800e3).toISOString(), config: {} }], vp_trivia_games: [], vp_questions: [], vp_trivia_answers: [], vp_admin_audit: [],
    vp_raffle_games: [{ game_id: G1, range_min: 1, range_max: 150, allow_redraw: true }], vp_raffle_results: [{ id: 'r1', game_id: G1, seq: 1, ticket_number: 16, outcome: 'drawn', drawn_at: new Date(NOWMS - 60e3).toISOString() }], vp_session_events: [], vp_bingo_draws: [], __events: [] };
}
function g1() { return DB.vp_games[0]; }
var done = false;
(async function () {
  var r, P, Q, ls, i;
  print('R1. Raffle: the console is reloaded while the TV spins the second prize');
  ls = store();
  var DREW = { seq: 2, tickets: [16], pad: 3, allow_redraw: true, time_to_present: 180, prize: 'Bar tab' };
  var SNAP = { status: 'running', session_id: 's1', game: { game_id: 'g1', format: 'raffle', range_min: 1, range_max: 150, pad: 3, allow_redraw: true, time_to_present: 180, last_seq: 2, last_tickets: [16], all_tickets: [90, 16],
    results: [{ seq: 1, ticket: 90, outcome: 'claimed', prize_text: 'Meat tray' }, { seq: 2, ticket: 16, outcome: 'drawn', prize_text: 'Bar tab' }] } };
  P = raffle(ls, { api: function () { return Promise.resolve(DREW); } });
  P.G.sessionId = 's1'; P.G.gameId = 'g1'; P.G.prizeIdx = 1; P.G.gameSig = P.sig(); P.save();
  P.start(); await flush();
  show('a. the draw is on the server and the TV is spinning (no winner on the console yet)', P.calls.length === 1 && P.calls[0][0] === '/host/draw' && types(P.sent).indexOf('drawing') >= 0 && !P.G.round, JSON.stringify([P.calls, types(P.sent)]));
  P.leave();
  show('b. leaving now does NOT send the TV to the ads', types(P.raw).indexOf('to_ads') < 0, JSON.stringify(P.raw));
  Q = raffle(ls, { snap: SNAP, api: never });
  r = await Q.restore();
  show('c. the reloaded console has the winner back: ticket 16, the Bar tab, waiting on the host', r === true && Q.G.round && Q.G.round.numbers[0] === 16 && Q.G.round.prize === 'Bar tab' && Q.G.round.seq === 2, JSON.stringify(Q.G.round));
  show('d. the TV is sent the winner, and nothing before it (no "next prize" card, which can also start the TV\'s goodbye)', types(Q.sent).join() === 'winner' && Q.sent[0].numbers[0] === 16, types(Q.sent).join());
  show('e. nothing was drawn again by the reload', Q.calls.length === 0, JSON.stringify(Q.calls));
  P.timers.filter(function (t) { return t.ms === 9000; }).forEach(function (t) { t.f(); }); await flush();
  show('f. CONTROL: with no reload the spin lands on the same ticket', P.G.round && P.G.round.numbers[0] === 16, JSON.stringify(P.G.round));
  P.G.round = null; P.leave();
  show('g. CONTROL: once the round is over, leaving hands the TV back as before', types(P.raw).join() === 'to_ads', types(P.raw).join());
  P = raffle(store(), { api: never, tvSlow: 1 }); P.G.gameId = 'g1'; P.G.sessionId = 's1'; P.G.gameSig = P.sig();
  P.start(); P.leave();
  show('h. CONTROL: still waiting for the TV, nothing drawn: leaving hands the TV back', P.calls.length === 0 && types(P.raw).join() === 'to_ads', JSON.stringify([P.calls, types(P.raw)]));
  P = raffle(store(), { api: function () { return no(500); } }); P.G.gameId = 'g1'; P.G.sessionId = 's1'; P.G.gameSig = P.sig();
  P.start(); await flush(); P.leave();
  show('i. CONTROL: a draw that failed is not a spin: leaving hands the TV back', types(P.raw).join() === 'to_ads', types(P.raw).join());
  P = raffle(store(), { api: function () { return Promise.resolve(DREW); } }); P.G.gameId = 'g1'; P.G.sessionId = 's1'; P.G.gameSig = P.sig();
  P.reveal({ seq: 1, tickets: [90], allow_redraw: true, time_to_present: 0 }); P.redraw(false); await flush(); P.leave();
  show('j. "Not here, draw again" is a spin too: leaving leaves the TV alone', types(P.raw).indexOf('to_ads') < 0, types(P.raw).join());
  P = raffle(store(), { api: function () { return no(500); } }); P.G.gameId = 'g1'; P.G.sessionId = 's1'; P.G.gameSig = P.sig();
  P.reveal({ seq: 1, tickets: [90], allow_redraw: true, time_to_present: 0 }); P.redraw(false); await flush(); P.leave();
  show('k. CONTROL: a redraw that failed is not a spin: leaving hands the TV back', types(P.raw).join() === 'to_ads', types(P.raw).join());

  print('R11. A second device starts a raffle over the running one');
  function start(x) { BODY = { session_id: S, format: 'raffle', range_min: 1, range_max: 200, winners: 1, time_to_present: 60, spin_seconds: 4, allow_redraw: true, leading_zeros: true, jackpot_on: false, prize: 'Seafood tray', prize_type: 'other' }; for (var k in (x || {})) BODY[k] = x[k]; return handleHostGame(null, ENV, json); }
  world(); r = await start();
  show('a. refused, 409 game_on: the console asks the host', r.status === 409 && r.body.code === 'game_on' && JSON.stringify(r.body.running) === '["raffle"]', JSON.stringify(r));
  show('b. the running raffle still runs, its winner untouched, no new raffle written', g1().status === 'running' && DB.vp_games.length === 1 && DB.vp_raffle_results[0].outcome === 'drawn', g1().status + ' ' + DB.vp_games.length);
  show('c. the words say another raffle is on and what starting does; no dash', r.body && /^A raffle is already running at this venue/.test(r.body.error) && /ends it/.test(r.body.error) && !/[\u2013\u2014]| - /.test(r.body.error), r.body && r.body.error);
  world(); r = await start({ end_game: true });
  show('d. the host says yes: it starts and the first one ends', r.status === 200 && g1().status === 'finished', r.status + ' ' + g1().status);
  world(); r = await start({ replaces: G1 });
  show('e. CONTROL: the console running that raffle changes its settings: no second question', r.status === 200 && g1().status === 'finished', r.status + ' ' + g1().status);
  world(); r = await start({ replaces: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb9' });
  show('f. replacing some OTHER raffle is still asked', r.status === 409 && g1().status === 'running', r.status + ' ' + g1().status);
  world(); g1().status = 'finished'; r = await start();
  show('g. CONTROL: the last raffle finished: starts with no question', r.status === 200, String(r.status));
  world(); var _get = sbGet; sbGet = async function (env, table, q) { if (table === 'vp_games' && /format=eq\.raffle/.test(q)) throw new Error('db down'); return _get.apply(this, arguments); };
  r = await start(); sbGet = _get;
  show('h. a failed read never stops a raffle', r.status === 200, String(r.status));
  P = raffle(store(), { api: function () { return Promise.resolve({ game_id: 'g2' }); } }); P.G.sessionId = 's1'; P.G.gameId = 'g1'; P.G.gameSig = 'old'; await P.ensure();
  show('i. the console names the raffle it is replacing', P.calls[0][0] === '/host/game' && P.calls[0][1].replaces === 'g1', JSON.stringify(P.calls));
  function first(snap) { var p = raffle(store(), { snap: snap, api: function () { return no(409); } }); p.G.sessionId = 's1'; p.G.gameId = 'g1'; p.G.gameSig = p.sig(); return p; }
  var OTHER = clone(SNAP); OTHER.game.game_id = 'g2';
  P = first(OTHER); P.pair({ t: 'winner', numbers: [99994] }); P.start(); await flush();
  show('j. the first console, after another console drew: its Draw sends NOTHING to the TV (that winner stays up) and draws nothing', P.sent.length === 0 && P.calls.length === 0, JSON.stringify([types(P.sent), P.calls]));
  show('k. ...and says why', P.errs.length === 1 && /another device/.test(P.errs[0]) && P.G.busy === false, JSON.stringify(P.errs));
  P = first(OTHER); P.reveal({ seq: 1, tickets: [90], allow_redraw: true, time_to_present: 0 }); P.sent.length = 0; P.pair({ t: 'drawing' }); P.redraw(false); await flush();
  show('l. "Not here, draw again" the same, and its own winner stays on its card', P.sent.length === 0 && P.calls.length === 0 && P.G.round && P.G.round.numbers[0] === 90 && !P.G.round.resolved, JSON.stringify([types(P.sent), P.calls, P.G.round]));
  P = first(OTHER); P.pair({ t: 'winner', numbers: [99994] }); P.leave();
  show('l2. leaving or reloading the first console does not send the TV to the ads over the other device\'s winner', types(P.raw).indexOf('to_ads') < 0, types(P.raw).join());
  P = first(SNAP); P.pair({ t: 'drawing' }); P.start(); await flush();
  show('m. CONTROL: the raffle is still this one (two consoles on it): the draw goes ahead', P.calls.length === 1 && P.calls[0][0] === '/host/draw', JSON.stringify(P.calls));
  show('m2. CONTROL: once this console has drawn again it is the one on the TV', P.G.elsewhere === false, String(P.G.elsewhere));
  P = first(SNAP); P.hang = 1; P.pair({ t: 'drawing' }); P.start(); await flush(); i = P.calls.length;
  P.timers.filter(function (t) { return t.ms === 4000; }).forEach(function (t) { t.f(); }); await flush();
  show('m3. an answer that never comes holds the draw 4 seconds, not for good', i === 0 && P.calls.length === 1, i + ' ' + P.calls.length);
  P = first(undefined); P.pair({ t: 'drawing' }); P.start(); await flush();
  show('n. CONTROL: could not tell (no answer): the draw goes ahead', P.calls.length === 1, JSON.stringify(P.calls));
  P = first(SNAP); P.start(); await flush();
  show('o. CONTROL: nobody else drew: nothing extra is asked', P.fetches === 0 && P.calls.length === 1, P.fetches + ' ' + P.calls.length);

  print('D1. Members draw: the console is reloaded while the TV spins');
  ls = store();
  var WON = { draw_id: 'd1', member_id: 'm7', member_number: 7, winner_name: 'Mia W', jackpot_cents: 20000 };
  P = members(ls, { api: function () { return Promise.resolve(WON); } });
  P.start(); await flush();
  show('a. the member is drawn on the server, the TV is spinning, no winner on the console yet', P.calls.length === 1 && types(P.sent).indexOf('drawing') >= 0 && !P.G.round, JSON.stringify([P.calls, types(P.sent)]));
  P.leave();
  show('b. leaving now does NOT send the TV to the ads', types(P.raw).indexOf('to_ads') < 0, types(P.raw).join());
  Q = members(ls, { api: never, drawnToday: 1 }); r = Q.restore();
  show('c. the reloaded console has the winner back: #7 Mia W, $200, waiting on the host', r === true && Q.G.round && Q.G.round.number === 7 && Q.G.round.memberId === 'm7' && Q.G.round.drawId === 'd1' && Q.G.round.prizeCents === 20000, JSON.stringify(Q.G.round));
  show('d. the winner goes to the TV and nobody is drawn again', types(Q.sent).join() === 'winner' && Q.sent[0].number === 7 && Q.calls.length === 0, JSON.stringify([Q.sent, Q.calls]));
  P.timers.forEach(function (t) { t.f(); }); await flush();
  show('e. CONTROL: with no reload the spin lands on the same member', P.G.round && P.G.round.number === 7 && P.G.round.prizeCents === 20000, JSON.stringify(P.G.round));
  P.G.round = null; P.leave();
  show('f. CONTROL: once it is paid, leaving hands the TV back as before', types(P.raw).join() === 'to_ads', types(P.raw).join());
  ls = store(); P = members(ls, { api: never }); P.start(); await flush();
  Q = members(ls, { api: function () { return Promise.resolve(WON); }, drawnToday: 1 }); r = Q.restore();
  show('g. reloaded before the answer came back: the console says a draw was running and what Draw does', r === false && /draw was running/.test(Q.$('drawNote').textContent) && /another device has already settled/.test(Q.$('drawNote').textContent) && !/nobody new/.test(Q.$('drawNote').textContent), Q.$('drawNote').textContent);
  Q.start(); await flush();
  show('h. ...and Draw goes straight to the server (which hands back the waiting member), not "draw again?"', Q.asks === 0 && Q.calls.length === 1, Q.asks + ' ' + Q.calls.length);
  Q = members(store(), { api: never, drawnToday: 1 }); Q.restore(); Q.start();
  show('i. CONTROL: an ordinary second draw tonight still asks', Q.asks === 1 && Q.calls.length === 0, Q.asks + ' ' + Q.calls.length);
  ls = store(); P = members(ls, { api: function () { return no(409); } }); P.start(); await flush(); P.leave();
  show('j. CONTROL: a draw the server refused leaves nothing saved and hands the TV back', Object.keys(ls.s).length === 0 && types(P.raw).join() === 'to_ads', JSON.stringify(ls.s) + types(P.raw).join());
  P = members(store(), { api: never, tvSlow: 1 }); P.start(); P.leave();
  show('k. CONTROL: still waiting for the TV: leaving hands the TV back', P.calls.length === 0 && types(P.raw).join() === 'to_ads', types(P.raw).join());

  ls = store(); P = members(ls, { api: function () { return no(0); } }); P.start(); await flush();
  Q = members(ls, { api: never, drawnToday: 1 }); Q.restore(); Q.start(); await flush();
  show('l. the answer never came (wifi), then a reload: the draw may have landed, so Draw finishes it with no question', Q.asks === 0 && Q.calls.length === 1, Q.asks + ' ' + Q.calls.length);
  i = Object.keys(ls.s)[0]; r = JSON.parse(ls.s[i]); r.ts -= 11 * 60 * 1000; ls.s[i] = JSON.stringify(r);
  Q = members(ls, { api: never, drawnToday: 1 }); Q.restore(); Q.start();
  show('m. CONTROL: ten minutes on, that note is too old to trust: Draw asks as usual', Q.asks === 1 && Q.calls.length === 0, Q.asks + ' ' + Q.calls.length);

  ls = store(); P = members(ls, { api: never }); P.start(); await flush();
  Q = members(ls, { api: function () { return no(429); }, drawnToday: 1 }); Q.restore(); Q.start(); await flush(); Q.start(); await flush();
  show('n. a quick Draw after that reload is told to wait (429): the note stays, and the next Draw still does not ask "draw again?" (review S-1)', Q.asks === 0 && Q.calls.length === 2 && Object.keys(ls.s).length === 1, Q.asks + ' ' + Q.calls.length + ' ' + JSON.stringify(ls.s));
  P = members(ls, { api: never, drawnToday: 1 }); P.restore(); P.start(); await flush();
  show('n2. ...and after another reload too', P.asks === 0 && P.calls.length === 1, P.asks + ' ' + P.calls.length);
  ls = store(); Q = members(ls, { api: function () { return no(429); } }); Q.start(); await flush();
  show('n3. CONTROL: a 429 with no cut off draw of our own leaves no note', Object.keys(ls.s).length === 0 && !Q.G.drawOpen, JSON.stringify(ls.s));
  ls = store(); P = members(ls, { api: never }); P.start(); await flush();
  Q = members(ls, { api: function () { return no(429); }, drawnToday: 1 }); Q.restore(); NOWMS += 11 * 60 * 1000; Q.start(); await flush();
  show('n4. the page sat for over ten minutes: Draw asks (review S-5)', Q.asks === 1 && Q.calls.length === 0, Q.asks + ' ' + Q.calls.length); NOWMS -= 11 * 60 * 1000;
  ls = store(); P = members(ls, { api: never }); P.start(); await flush(); NOWMS += 6 * 60 * 1000;
  Q = members(ls, { api: function () { return no(429); }, drawnToday: 1 }); Q.restore(); Q.start(); await flush(); NOWMS += 6 * 60 * 1000;
  P = members(ls, { api: never, drawnToday: 1 }); P.restore(); P.start(); await flush(); Q.start(); await flush();
  show('n5. a wait does not make the note young again, on this page or after another reload', Q.asks === 1 && Q.calls.length === 1 && P.asks === 1 && P.calls.length === 0, [Q.asks, Q.calls.length, P.asks, P.calls.length].join()); NOWMS -= 12 * 60 * 1000;

  print('M1. Musical bingo: the console is reloaded with a claim waiting');
  function phone(o) {
    var X = { sent: [] }, src = "var P={ joined:true, pid:'p1', name:'Mia', cells:[1], room:'ABCDEF', claimPending:false, won:false, ended:false };for(var k in o) P[k]=o[k];\n" +
      "function send(m){ X.sent.push(clone(m)); } function vpPublicId(){ return 'pub'; } function fetchCard(){} var window={};\n" + lift(UP, 'onMsg') + 'X.on=onMsg; X.P=P; return X;';
    return new Function('X', 'o', 'clone', src)(X, o, clone);
  }
  var CL = { t: 'claim', claim_id: 'k1', pid: 'p1', name: 'Mia', cardNo: 17, cells: [1] };
  i = phone({ claimPending: true, claimId: 'k1', claimMsg: CL }); i.on({ t: 'rollcall' });
  show('a. the phone hears the console come back (rollcall) and says its claim again', types(i.sent).join() === 'join,claim' && i.sent[1].claim_id === 'k1', JSON.stringify(i.sent));
  i = phone({ claimPending: true, claimId: 'k1', claimMsg: CL }); i.on({ t: 'host_here' });
  show('b. CONTROL: not on the 30 second heartbeat', types(i.sent).join() === 'join', types(i.sent).join());
  i = phone({ claimPending: false, claimId: 'k1', claimMsg: CL }); i.on({ t: 'rollcall' });
  show('c. CONTROL: a claim the host has already answered is not said again', types(i.sent).join() === 'join', types(i.sent).join());
  i = phone({ claimPending: true, claimId: '', claimMsg: CL }); i.on({ t: 'rollcall' });
  show('d. CONTROL: a new claim still at the server does not send the last one', types(i.sent).join() === 'join', types(i.sent).join());
  var MS = { status: 'running', session_id: 's1', join_code: 'ABCDEF', game: { game_id: 'm1', format: 'musical_bingo', pattern: 'one_line', prize: 'Bar tab', all_songs: [{ song_id: 'a', title: 'A' }], played_songs: [{ song_id: 'a', title: 'A' }] } };
  function live(ls, w) { var p = musical(ls, w); p.G.status = 'running'; p.G.gameId = 'm1'; p.G.sessionId = 's1'; p.save(); return p; }
  ls = store(); P = live(ls, { api: never }); P.claim(CL);
  Q = musical(ls, { snap: MS, api: never }); await Q.boot(); Q.claim(CL); Q.claim(CL);
  show('e. the reloaded console lists the claim once and the TV says it is being checked', Q.G.claims.length === 1 && Q.G.claims[0].claimId === 'k1' && Q.tv.filter(function (m) { return m.t === 'claim_pending'; }).length === 1, JSON.stringify([Q.G.claims, types(Q.tv)]));

  print('M3. Musical bingo: the console is reloaded on the "won" box');
  function box(p) { return p.$('carryModal').classList.contains('hidden') ? '' : p.$('carryTitle').innerHTML; }
  function ok() { return Promise.resolve({ ok: true }); }
  ls = store(); P = live(ls, { api: ok }); P.claim(CL); P.confirm(0); await flush();
  show('a. CONTROL: Confirm winner puts the box up and tells the room', /Mia won!/.test(box(P)) && types(P.room).indexOf('winner') >= 0, box(P));
  Q = musical(ls, { snap: MS, api: ok }); await Q.boot(); await flush();
  show('b. after the reload the box is back, with the same winner', /Mia won!/.test(box(Q)) && /Bar tab/.test(Q.$('carryBody').innerHTML), box(Q) + ' ' + Q.$('carryBody').innerHTML);
  show('c. it offers Two lines and Full house', JSON.stringify(Q.G._nextPats) === '["two","full"]', JSON.stringify(Q.G._nextPats));
  show('d. nothing is confirmed or announced to the phones twice, and the prize list does not move on twice', Q.calls.length === 0 && types(Q.room).indexOf('winner') < 0 && Q.nexts === 0, JSON.stringify([Q.calls, types(Q.room), Q.nexts]));
  show('d2. the prize box offers the NEXT round\'s prize from the setup wizard, before the reload and after it', P.$('carryPrize').value === 'Seafood platter' && Q.$('carryPrize').value === 'Seafood platter', P.$('carryPrize').value + ' / ' + Q.$('carryPrize').value);
  Q.tv.length = 0; Q.reassert();
  show('e. the TV is told the winner again (a TV that reloaded too), and the old song is not put over it', types(Q.tv).indexOf('winner') >= 0 && types(Q.tv).indexOf('played') < 0, types(Q.tv).join());
  var R = musical(ls, { snap: MS, api: ok }); await R.boot(); await flush();
  show('f. a second reload brings it back too', /Mia won!/.test(box(R)), box(R));
  R.carry('full'); await flush();
  show('g. Full house can be picked: the phones are told to carry on', R.G.pattern === 'full' && types(R.room).indexOf('carryon') >= 0 && box(R) === '', R.G.pattern + ' ' + types(R.room).join());
  var MF = clone(MS); MF.game.pattern = 'full_house';
  Q = musical(ls, { snap: MF, api: ok }); await Q.boot(); await flush();
  show('h. CONTROL: a reload after that is the running round, no old box', box(Q) === '' && !Q.G._nextPat && Q.room.length === 0, box(Q) + ' ' + types(Q.room).join());

  ls = store(); P = live(ls, { api: never }); P.claim(CL); P.confirm(0);
  Q = musical(ls, { snap: MS, api: function () { return no(409, { already: 'confirmed', ago: 0 }); } }); await Q.boot(); await flush();
  show('i. the page went before the Confirm was answered (it had landed): the box, and now the phones are told', /Mia won!/.test(box(Q)) && types(Q.room).indexOf('winner') >= 0 && Q.calls.length === 1 && Q.calls[0][1].continue === true, JSON.stringify([box(Q), types(Q.room), Q.calls]));
  Q = musical(ls = store(), {}); P = live(ls, { api: never }); P.claim(CL); P.confirm(0);
  Q = musical(ls, { snap: MS, api: ok }); await Q.boot(); await flush();
  show('j. ...or had not landed: it is finished now, once', /Mia won!/.test(box(Q)) && Q.calls.length === 1, JSON.stringify([box(Q), Q.calls]));
  ls = store(); P = live(ls, { api: never }); P.claim(CL); P.confirm(0);
  Q = musical(ls, { snap: MS, api: function () { return no(409, { already: 'rejected' }); } }); await Q.boot(); await flush();
  show('k. ...or another console said not a winner: no box, nobody told they won', box(Q) === '' && types(Q.room).indexOf('winner') < 0, box(Q) + types(Q.room).join());
  ls = store(); P = live(ls, { api: never }); P.claim(CL); P.confirm(0);
  Q = musical(ls, { snap: MS, api: function () { return no(0); } }); await Q.boot(); await flush(); Q.claim(CL);
  show('l. ...or the wifi is down: no box, and the claim can land in the list for the host', box(Q) === '' && Q.G.busy === false && Q.G.claims.length === 1, box(Q) + Q.G.claims.length);

  ls = store(); P = live(ls, { api: function (p) { return p === '/host/claim/resolve' ? ok() : never(); } }); P.claim(CL); P.confirm(0); await flush(); P.carry('two');
  var MT = clone(MS); MT.game.pattern = 'two_lines'; MT.game.prize = 'Meat tray';
  Q = musical(ls, { snap: MT, api: ok }); await Q.boot(); await flush();
  show('m. the page went after the pick reached the server and before the phones were told: they are told to carry on', box(Q) === '' && Q.room.filter(function (m) { return m.t === 'carryon' && m.pattern === 'two' && m.prize === 'Meat tray'; }).length === 1, JSON.stringify(Q.room));
  ls = store(); P = live(ls, { api: ok }); P.claim(CL); P.claim({ t: 'claim', claim_id: 'k2', pid: 'p2', name: 'Bob', cardNo: 3, cells: [1] }); P.confirmAll(); await flush();
  Q = musical(ls, { snap: MS, api: ok }); await Q.boot(); await flush(); Q.tv.length = 0; Q.reassert();
  i = Q.tv.filter(function (m) { return m.t === 'winner'; })[0] || {};
  show('n. a split comes back as a split: both names, both cards', /Mia and Bob won!/.test(box(Q)) && i.split === true && (i.pids || []).join() === 'p1,p2' && (i.cardNos || []).join() === '17,3', box(Q) + JSON.stringify(i));
  ls = store(); P = live(ls, { api: never }); P.claim(CL); P.claim({ t: 'claim', claim_id: 'k2', pid: 'p2', name: 'Bob', cardNo: 3, cells: [1] }); P.confirmAll();
  R = musical(ls, { snap: MS, api: ok }); await R.boot(); await flush();
  show('n2. a split caught while Confirm is out: both are finished, both are winners', R.calls.length === 2 && /Mia and Bob won!/.test(box(R)), box(R) + R.calls.length);
  Q.tv.length = 0; Q.tvHere({ hello: true }); i = types(Q.tv).indexOf('winner') >= 0 && types(Q.tv).indexOf('played') < 0;
  Q.tv.length = 0; Q.pair('V1'); Q.tvUp('SUBSCRIBED');
  show('n3. a TV that opens now, and the TV link coming back, are both told the winner, not the last song', i && types(Q.tv).indexOf('winner') >= 0 && types(Q.tv).indexOf('played') < 0, i + ' ' + types(Q.tv).join());
  var NEW = clone(MS); NEW.game.game_id = 'm2';
  Q = musical(ls, { snap: NEW, api: ok }); await Q.boot(); await flush();
  show('o. CONTROL: a different game never shows the old box', box(Q) === '' && Q.calls.length === 0, box(Q));
  var tries = 0; P = live(store(), { api: function () { tries++; return tries === 1 ? no(0) : no(409, { already: 'confirmed', ago: 0 }); } }); P.claim(CL); P.confirm(0); await flush();
  show('p. Confirm lost its answer: an error, the claim still listed', P.errs.length === 1 && P.G.claims.length === 1 && box(P) === '', JSON.stringify([P.errs, P.G.claims.length]));
  P.confirm(0); await flush();
  show('q. ...Confirm again, already on the record as confirmed: it is a win, not "already resolved"', /Mia won!/.test(box(P)), box(P) + ' ' + JSON.stringify(P.errs));
  P = live(store(), { api: function () { return no(409, { already: 'rejected' }); } }); P.claim(CL); P.confirm(0); await flush();
  show('r. already waved off on another console: never a win, off the list, and that phone is told not yet', box(P) === '' && P.errs.length === 1 && P.G.claims.length === 0 && P.room.filter(function (m) { return m.t === 'resume' && m.pid === 'p1'; }).length === 1, box(P) + P.G.claims.length + types(P.room).join());
  P = live(store(), { api: function () { return no(409, { already: 'rejected' }); } }); P.claim(CL); P.reject(0); await flush();
  show('r2. Not a winner on one already waved off: off the list, that phone told', P.G.claims.length === 0 && P.errs.length === 0 && P.room.filter(function (m) { return m.t === 'resume' && m.pid === 'p1'; }).length === 1, JSON.stringify([P.G.claims.length, types(P.room)]));

  print('M-1. A claim already paid never wins the next round (review, 29 Dec 2026)');
  function server() { var done = {}; return function (p, b) { if (p !== '/host/claim/resolve') return ok(); if (done[b.claim_id]) return no(409, { already: done[b.claim_id].s, ago: (NOWMS - done[b.claim_id].at) / 1000 }); done[b.claim_id] = { s: b.decision === 'confirm' ? 'confirmed' : 'rejected', at: NOWMS }; return ok(); }; }
  function wins(p) { return p.room.concat(p.tv).filter(function (m) { return m.t === 'winner' && !m.only; }).length; }
  function toMia(p) { return p.room.filter(function (m) { return m.only === 'p1'; }); }
  async function round1(ls, pick) { var p = live(ls, { api: server() }); p.claim(CL); p.confirm(0); await flush(); if (pick) { p.$('carryPrize').value = 'Seafood platter'; p.carry(pick); await flush(); } NOWMS += 60000; p.tv.length = p.room.length = p.errs.length = 0; return p; }
  var picks = ['two', 'full'];
  for (var pk = 0; pk < 2; pk++) {
    P = await round1(store(), picks[pk]); P.claim(CL); var listed = P.G.claims.length; P.confirm(0); await flush();
    show('a' + (pk + 1) + '. ' + picks[pk] + ': the paid claim said again, Confirm: no winner, no box, no new prize row, no end timer', wins(P) === 0 && box(P) === '' && P.G.prizesWon.length === 1 && !P.timers.some(function (t) { return t.ms === 9000; }), JSON.stringify([wins(P), box(P), P.G.prizesWon.length]));
    show('b' + (pk + 1) + '. ...it is not even listed, the TV is left alone, and that phone alone is told the round being played', listed === 0 && P.tv.length === 0 && toMia(P).length === 1 && toMia(P)[0].t === 'carryon' && toMia(P)[0].pattern === picks[pk] && P.room.length === 1, JSON.stringify([listed, types(P.tv), P.room]));
  }
  ls = store(); await round1(ls, 'two'); Q = musical(ls, { snap: MT, api: ok }); await Q.boot(); await flush(); Q.claim(CL);
  show('c. the same after a reload in the next round', Q.G.claims.length === 0 && toMia(Q).length === 1 && toMia(Q)[0].t === 'carryon', JSON.stringify([Q.G.claims.length, types(Q.room)]));
  P = await round1(store()); P.claim(CL);
  show('d. the box still up (review S-2): not listed, the TV keeps the winner, and that phone alone is told it won', P.G.claims.length === 0 && P.tv.length === 0 && P.room.length === 1 && toMia(P)[0].t === 'winner' && toMia(P)[0].pid === 'p1' && /Mia won!/.test(box(P)), JSON.stringify([P.G.claims.length, types(P.tv), P.room]));
  P = live(store(), { api: server() }); P.G.pattern = 'full'; P.claim(CL); P.confirm(0); await flush(); P.room.length = 0; P.claim(CL);
  show('e. the same in the 9 seconds after a full house', P.G.claims.length === 0 && P.room.length === 1 && toMia(P)[0].t === 'winner', JSON.stringify(P.room));
  function stale(ago) { return live(store(), { api: function () { return no(409, { already: 'confirmed', ago: ago }); } }); }
  P = stale(300); P.claim(CL); P.confirm(0); await flush();
  show('f. a claim another console already paid: Confirm gives no win, says so, and takes it off the list and off the TV', wins(P) === 0 && box(P) === '' && P.errs.length === 1 && P.G.claims.length === 0 && types(P.tv).pop() === 'resume' && toMia(P).length === 1, JSON.stringify([box(P), P.errs, P.G.claims.length, types(P.tv)]));
  show('g. ...and that phone is not told its winning card was no good', !P.room.some(function (m) { return m.t === 'resume'; }), types(P.room).join());
  P = stale(2); P.claim(CL); P.confirm(0); await flush();
  show('g2. ...paid a moment ago on the other console: the same', wins(P) === 0 && P.G.claims.length === 0, wins(P) + ' ' + P.G.claims.length);
  P = stale(300); P.claim(CL); P.reject(0); await flush();
  show('h. Not a winner on it: off the list too', P.G.claims.length === 0 && !P.room.some(function (m) { return m.t === 'resume'; }) && toMia(P).length === 1, P.G.claims.length + types(P.room).join());
  var n = 0; P = live(store(), { api: function () { return n++ ? no(409, { already: 'confirmed', ago: 300 }) : no(0); } }); P.claim(CL); P.confirm(0); await flush(); NOWMS += 20000; P.confirm(0); await flush();
  show('i. a first try that got no answer, but the claim was paid long before that try: not a win', wins(P) === 0 && P.G.claims.length === 0, wins(P) + ' ' + P.G.claims.length);
  ls = store(); n = 0; var lost = function () { return n++ ? no(409, { already: 'confirmed', ago: 19 }) : no(0); }; P = live(ls, { api: lost }); P.claim(CL); P.confirm(0); await flush(); NOWMS += 20000;
  Q = musical(ls, { snap: MS, api: lost }); await Q.boot(); await flush(); Q.claim(CL); Q.confirm(0); await flush();
  show('j. CONTROL: Confirm landed, its answer was lost, the page reloaded, Confirm again: a win', /Mia won!/.test(box(Q)), box(Q) + JSON.stringify(Q.errs));
  n = 0; P = live(store(), { api: lost }); P.claim(CL); P.confirm(0); await flush(); NOWMS += 20000; P.errs.length = 0; P.reject(0); await flush();
  show('k. Confirm landed with no answer, then Not a winner: it stays listed and the host is told to tap Confirm winner', P.G.claims.length === 1 && /Confirm winner/.test(P.errs[0]) && P.room.every(function (m) { return m.t !== 'resume'; }), JSON.stringify([P.G.claims.length, P.errs]));
  P = live(store(), { api: function (p, b) { return b.claim_id === 'k1' ? no(409, { already: 'confirmed', ago: 300 }) : ok(); } }); P.claim(CL); P.claim({ t: 'claim', claim_id: 'k2', pid: 'p2', name: 'Bob', cardNo: 3, cells: [1] }); P.confirmAll(); await flush();
  show('l. Confirm all with one already paid: no split with it, it goes, Bob stays for the host', wins(P) === 0 && P.G.claims.length === 1 && P.G.claims[0].pid === 'p2' && P.G.claim.pid === 'p2', JSON.stringify([wins(P), P.G.claims.length]));
  ls = store(); P = live(ls, { api: function (p, b) { return b.claim_id === 'k2' ? no(409, { already: 'confirmed', ago: 300 }) : ok(); } }); P.claim(CL); P.confirm(0); await flush(); P.claim({ t: 'claim', claim_id: 'k2', pid: 'p2', name: 'Bob', cardNo: 3, cells: [1] }); P.tv.length = 0; P.confirm(0); await flush();
  Q = musical(ls, { snap: MS, api: ok }); await Q.boot(); await flush();
  show('l2. an answered claim tapped while the box is up: the TV goes back to the winner, and the box still survives a reload', types(P.tv).pop() === 'winner' && /Mia won!/.test(box(P)) && /Mia won!/.test(box(Q)), JSON.stringify([types(P.tv), box(Q)]));
  function ph(o) { var X = { sent: [], got: [] }, src = "var P={ joined:true, pid:'p1', cells:[1], active:true, claimPending:true };for(var k in o) P[k]=o[k];\nvar window={}; function hideBingoNote(){} function closePlayedSheet(){} function askPin(){} function route(){ X.got.push('route'); } function celebrate(){} function autoDaub(){} function renderCard(){} function show(){} function flashPrizeStrip(){} function noPrize(p){ return p; } function $(){ return {}; }\n" + lift(UP, 'onMsg') + 'X.on=onMsg; X.P=P; return X;'; return new Function('X', 'o', src)(X, o || {}); }
  i = ph(); i.on({ t: 'winner', pid: 'p9', only: 'p9' }); i.on({ t: 'carryon', pattern: 'two', only: 'p9' });
  show('m. a phone ignores a word meant for another phone: its own claim still waits', i.P.claimPending === true && !i.P.ended && i.P.pattern !== 'two', JSON.stringify(i.P));
  i = ph(); i.on({ t: 'winner', pid: 'p1', only: 'p1' }); r = i.P.won; i.on({ t: 'carryon', pattern: 'two', only: 'p1' });
  show('n. the phone it is for takes it: won, or on to the next round with its claim cleared', r === true && i.P.claimPending === false && i.P.won === false && i.P.pattern === 'two', JSON.stringify(i.P));

  print('S-6. A One line claim that arrives late never wins Two lines (review, 29 Dec 2026)');
  /* the real Worker (player claim, confirm, next pattern) behind the real console functions */
  var _rj = readJson, _vt = verifyPlayerToken, _sg = sbGet; readJson = async function (q) { return q; };
  sbGet = async function () { return clone(await _sg.apply(this, arguments)); };   // a row read is a copy, as it is from the real database
  var PL = { Bob: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', Ann: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2' };
  verifyPlayerToken = async function (q) { return { id: PL[q.who], session_id: S, display_name: q.who }; };
  function cardId(who) { return PL[who].replace(/d/g, 'e'); }
  async function real(h, b) { var a = await h(b, ENV, json); if (a.status === 200) return a.body; var e = new Error(a.body.error); e.status = a.status; e.already = a.body.already || ''; e.ago = a.body.resolved_ago; throw e; }
  /* wins() counts the TV and the room, so one win is 2 */
  function hall(pattern) {
    NOWMS += 61000;   // a new minute: 20 claims a minute a phone is the Worker's limit (p)
    world(); DB.vp_games = [{ id: G1, session_id: S, seq: 1, format: 'musical_bingo', status: 'running', config: {} }]; DB.vp_music_games = [{ game_id: G1, pattern: pattern }]; DB.vp_music_plays = []; DB.vp_claims = [];
    DB.vp_players = ['Bob', 'Ann'].map(function (n) { return { id: PL[n], session_id: S, display_name: n }; });
    DB.vp_cards = ['Bob', 'Ann'].map(function (n, k) { var c = []; for (var x = 0; x < 25; x++) c.push(x === 12 ? null : { song_id: n + x, title: n + x }); return { id: cardId(n), game_id: G1, player_id: PL[n], card_no: k + 1, cells: c }; });
  }
  function hear(who, a, b) { for (var x = a; x <= b; x++) if (x !== 12) DB.vp_music_plays.push({ game_id: G1, song_id: who + x, played_at: '2026-09-19T09:00:00Z' }); }
  async function press(who) { NOWMS += 1000; var a = await handlePlayerClaim({ who: who, game_id: G1 }, ENV, json); return a.body; }
  function desk(pat) { var p = live(store(), { api: function (u, b) { return real(u === '/host/claim/resolve' ? handleClaimResolve : handleMusicPattern, b); } }); p.G.pattern = pat; p.G.gameId = G1; return p; }
  async function settle() { for (var x = 0; x < 6; x++) await flush(); }
  function said(who, c) { return { t: 'claim', claim_id: c.claim_id, pid: who, name: who, cardNo: c.card_no, cells: [1] }; }
  function row(id) { return DB.vp_claims.filter(function (x) { return x.id === id; })[0]; }
  function next(p) { return handleMusicPattern({ game_id: G1, pattern: p }, ENV, json); }

  hall('one_line'); hear('Bob', 0, 4); var bob = await press('Bob'); await next('two');
  P = desk('two'); P.claim(said('Bob', bob)); P.confirm(0); await settle();
  show('a. Bob\'s line is confirmed in the Two lines round: refused, no win on any screen, the claim still waiting, the game still on',
    bob.auto_verdict === 'valid' && wins(P) === 0 && box(P) === '' && P.G.claims.length === 1 && row(bob.claim_id).status === 'pending' && g1().status === 'running' && !DB.__events.some(function (e) { return e.type === 'music.claim_result'; }), JSON.stringify([wins(P), row(bob.claim_id).status]));
  show('b. the host is told whose card and what to tap', /^Bob's card/.test(P.errs[0]) && /Not a winner/.test(P.errs[0]) && /Not this one/.test(P.errs[0]), JSON.stringify(P.errs));
  P.reject(0); await settle();
  show('c. Not a winner then takes it off the list and that phone plays on', P.G.claims.length === 0 && row(bob.claim_id).status === 'rejected' && P.room.some(function (m) { return m.t === 'resume' && m.pid === 'Bob'; }), JSON.stringify([P.G.claims.length, row(bob.claim_id).status]));
  hear('Bob', 5, 9); bob = await press('Bob'); P.claim(said('Bob', bob)); P.confirm(0); await settle();
  show('d. ...and when his second line comes up he wins Two lines, once', wins(P) === 2 && row(bob.claim_id).status === 'confirmed', JSON.stringify([wins(P), P.errs]));

  hall('one_line'); hear('Bob', 0, 4); bob = await press('Bob'); await next('two'); hear('Bob', 15, 19); var again = await press('Bob');
  P = desk('two'); P.claim(said('Bob', again)); P.confirm(0); await settle();
  show('e. the late claim was never answered and Bob now HAS two lines: the same claim wins, and the record holds both lines (the winner PIN reads them)',
    again.claim_id === bob.claim_id && wins(P) === 2 && row(bob.claim_id).status === 'confirmed' && winPinMusicCellsAre('two', row(bob.claim_id).winning_cells) && winPinMusicCellsAre('two', DB.__events[DB.__events.length - 1].payload.winning_cells), JSON.stringify([wins(P), P.errs, row(bob.claim_id).winning_cells]));

  var ways = [['one_line', 0, 4], ['any_line', 0, 4], ['two_lines', 0, 9], ['four_corners', 0, 24], ['full_house', 0, 24]], lostOut = [];
  for (var wy = 0; wy < ways.length; wy++) {
    hall(ways[wy][0]); hear('Ann', ways[wy][1], ways[wy][2]); var ann = await press('Ann');
    DB.vp_music_plays = []; DB.vp_cards = [];   // the squares were checked when she claimed: her win never waits on these again
    r = await handleClaimResolve({ claim_id: ann.claim_id, decision: 'confirm' }, ENV, json); if (r.status !== 200) lostOut.push(ways[wy][0]);
  }
  show('f. a winner claimed in the round being played is confirmed on every pattern, on the squares already checked', lostOut.length === 0, lostOut.join());
  hall('two_lines'); hear('Ann', 0, 9); ann = await press('Ann'); await next('one');
  r = await handleClaimResolve({ claim_id: ann.claim_id, decision: 'confirm', continue: true }, ENV, json);
  show('g. a card with more than the round needs is confirmed', r.status === 200, JSON.stringify(r));
  hall('one_line'); hear('Ann', 0, 4); ann = await press('Ann'); DB.vp_music_games = [];
  r = await handleClaimResolve({ claim_id: ann.claim_id, decision: 'confirm' }, ENV, json);
  show('h. the round\'s pattern is not on the record: confirmed as before, never refused on a guess', r.status === 200, JSON.stringify(r));
  hall('one_line'); hear('Bob', 0, 4); bob = await press('Bob'); await next('full');
  r = await handleClaimResolve({ claim_id: bob.claim_id, decision: 'reject' }, ENV, json);
  show('i. Not a winner is never held up by the check', r.status === 200 && row(bob.claim_id).status === 'rejected', JSON.stringify(r));

  hall('one_line'); hear('Bob', 0, 4); bob = await press('Bob'); await next('two'); hear('Ann', 0, 9); ann = await press('Ann');
  P = desk('two'); P.claim(said('Ann', ann)); P.claim(said('Bob', bob)); P.confirmAll(); await settle();
  var first = wins(P), who = P.errs[0]; NOWMS += 8000; P.reject(1); await settle(); P.confirm(0); await settle();
  show('j. Confirm all with Ann\'s two lines and Bob\'s late line: no split, Bob is named, and once he is waved off Ann still wins alone',
    first === 0 && /^Bob's card/.test(who) && wins(P) === 2 && P.G.wonNow.w.length === 1 && P.G.wonNow.w[0].pid === 'Ann' && row(bob.claim_id).status === 'rejected', JSON.stringify([first, P.errs, wins(P)]));
  print('A card once told "not yet" can still win (29 Dec 2026)');
  function filed() { return DB.__events.filter(function (e) { return e.type === 'music.claim_submitted'; }).length; }
  hall('one_line'); hear('Bob', 0, 3); var early = await press('Bob'); hear('Bob', 4, 4); bob = await press('Bob');
  show('k. told not yet, then the line comes up: the next claim is a win, with its own time', early.auto_verdict === 'invalid' && bob.auto_verdict === 'valid' && winPinMusicCellsAre('one', bob.winning_cells) && row(bob.claim_id).claimed_at === new Date(NOWMS).toISOString(), JSON.stringify([early, bob]));
  P = desk('one'); P.claim(said('Bob', bob)); P.confirm(0); await settle();
  show('l. ...and Confirm pays him', wins(P) === 2 && row(bob.claim_id).status === 'confirmed', JSON.stringify([wins(P), P.errs]));
  hall('two_lines'); hear('Bob', 0, 4); early = await press('Bob'); hear('Bob', 5, 9); bob = await press('Bob');
  show('m. the same for a phone that missed "now playing Two lines" and claimed on one line', early.auto_verdict === 'invalid' && bob.auto_verdict === 'valid', JSON.stringify([early, bob]));
  hall('one_line'); hear('Bob', 0, 3); var ids = {}; for (var tp = 0; tp < 10; tp++) ids[(await press('Bob')).claim_id] = 1;
  show('n. ten early taps are one claim on the record and one message to the room, not ten', DB.vp_claims.length === 1 && filed() === 1 && Object.keys(ids).length === 1, JSON.stringify([DB.vp_claims.length, filed()]));
  hear('Bob', 4, 4); ids = {}; for (tp = 0; tp < 5; tp++) ids[(await press('Bob')).claim_id] = 1;
  show('o. a win tapped five times is one more claim and one more message', DB.vp_claims.length === 2 && filed() === 2 && Object.keys(ids).length === 1, JSON.stringify([DB.vp_claims.length, filed()]));
  var stopped = 0; for (tp = 0; tp < 40; tp++) { r = await handlePlayerClaim({ who: 'Ann', game_id: G1 }, ENV, json); if (r.status === 429) stopped++; }
  show('p. the limit on taps a minute still stands', stopped > 0 && DB.vp_claims.length === 3, JSON.stringify([stopped, DB.vp_claims.length]));
  print('S-1. A claim from the last game never wins the new game\'s prize (review, 29 Dec 2026)');
  var G2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  /* the host ended game 1 and started game 2 on this pattern: new cards, no songs yet */
  function newGame(pattern) {
    g1().status = 'finished'; DB.vp_games.push({ id: G2, session_id: S, seq: 2, format: 'musical_bingo', status: 'running', config: {} }); DB.vp_music_games.push({ game_id: G2, pattern: pattern });
    ['Bob', 'Ann'].forEach(function (n) { DB.vp_cards.push(Object.assign({}, DB.vp_cards.filter(function (c) { return c.player_id === PL[n]; })[0], { id: cardId(n).replace(/1$/, '3').replace(/2$/, '4'), game_id: G2 })); });
  }
  async function press2(who) { NOWMS += 1000; return (await handlePlayerClaim({ who: who, game_id: G2 }, ENV, json)).body; }
  function hear2(who, a, b) { for (var x = a; x <= b; x++) if (x !== 12) DB.vp_music_plays.push({ game_id: G2, song_id: who + x, played_at: '2026-09-19T09:20:00Z' }); }
  function desk2(pat) { var p = desk(pat); p.G.gameId = G2; return p; }
  var newPats = [['one_line', 'one'], ['full_house', 'full']];
  for (var np2 = 0; np2 < newPats.length; np2++) {
    hall('one_line'); hear('Bob', 0, 4); bob = await press('Bob'); newGame(newPats[np2][0]);
    P = desk2(newPats[np2][1]); P.claim(said('Bob', bob)); P.confirm(0); await settle();
    show('q' + (np2 + 1) + '. the new game is on ' + newPats[np2][0] + ': the old claim is refused, no win on any screen, the new game still on', wins(P) === 0 && box(P) === '' && row(bob.claim_id).status === 'pending' && DB.vp_games[1].status === 'running', JSON.stringify([wins(P), row(bob.claim_id).status]));
  }
  show('r. the host is told whose claim, why, and what to tap', /^Bob's claim is from the last game/.test(P.errs[0]) && /Not a winner/.test(P.errs[0]) && /Not this one/.test(P.errs[0]), JSON.stringify(P.errs));
  P.reject(0); await settle();
  show('s. Not a winner takes it off the list', P.G.claims.length === 0 && row(bob.claim_id).status === 'rejected', JSON.stringify([P.G.claims.length, row(bob.claim_id).status]));
  hall('one_line'); hear('Bob', 0, 4); bob = await press('Bob'); newGame('full_house'); hear2('Ann', 0, 24); ann = await press2('Ann');
  P = desk2('full'); P.claim(said('Ann', ann)); P.claim(said('Bob', bob)); P.confirmAll(); await settle(); first = wins(P); P.reject(1); await settle(); P.confirm(0); await settle();
  show('t. Confirm all, Ann\'s full house then Bob\'s old claim: her Confirm finishes the new game and Bob\'s is still refused; waved off, Ann wins alone', first === 0 && row(bob.claim_id).status === 'rejected' && row(ann.claim_id).status === 'confirmed' && wins(P) === 2, JSON.stringify([first, row(bob.claim_id).status, wins(P), P.errs]));
  hall('one_line'); newGame('one_line'); g1().status = 'running'; hear2('Ann', 0, 4); ann = await press2('Ann');
  r = await handleClaimResolve({ claim_id: ann.claim_id, decision: 'confirm', continue: true }, ENV, json);
  show('u. a winner in the new game is confirmed even if the last one was never closed on the record', r.status === 200, JSON.stringify(r));
  hall('one_line'); hear('Ann', 0, 4); ann = await press('Ann'); DB.vp_games.push({ id: G2, session_id: S, seq: 2, format: 'raffle', status: 'running', config: {} }, { id: 'other', session_id: 'another-night', seq: 9, format: 'musical_bingo', status: 'running', config: {} });
  r = await handleClaimResolve({ claim_id: ann.claim_id, decision: 'confirm', continue: true }, ENV, json);
  show('v. a raffle started since, or another night\'s musical game, never holds up a winner', r.status === 200, JSON.stringify(r));
  print('S-2. A winner already paid for a round is not paid for it again (review, 29 Dec 2026)');
  hall('one_line'); hear('Ann', 0, 4); ann = await press('Ann'); P = desk('one'); P.claim(said('Ann', ann)); P.confirm(0); await settle(); var had = filed(); P.room.length = 0;
  again = await press('Ann'); P.claim(said('Ann', again));
  show('w. her phone missed "winner" and she taps again with the won box up: the claim already paid, so nothing new is listed or filed', again.auto_verdict === 'valid' && again.claim_id === ann.claim_id && P.G.claims.length === 0 && DB.vp_claims.length === 1 && filed() === had && /Ann won!/.test(box(P)), JSON.stringify([again, P.G.claims.length, DB.vp_claims.length]));
  show('x. ...and her phone alone is told she won', P.room.length === 1 && P.room[0].t === 'winner' && P.room[0].only === 'Ann', JSON.stringify(P.room));
  await next('two'); hear('Ann', 5, 9); again = await press('Ann'); P = desk('two'); P.claim(said('Ann', again)); P.confirm(0); await settle();
  show('y. the line she was paid for never stops her winning Two lines', again.claim_id !== ann.claim_id && again.auto_verdict === 'valid' && wins(P) === 2 && row(again.claim_id).status === 'confirmed', JSON.stringify([again, P.errs]));
  await next('full'); hear('Ann', 10, 24); again = await press('Ann'); r = await handleClaimResolve({ claim_id: again.claim_id, decision: 'confirm' }, ENV, json);
  show('z. ...nor the Full house after that', r.status === 200, JSON.stringify([again, r]));
  hall('one_line'); hear('Ann', 0, 4); hear('Bob', 0, 4); ann = await press('Ann'); await handleClaimResolve({ claim_id: ann.claim_id, decision: 'confirm', continue: true }, ENV, json); bob = await press('Bob');
  show('z2. somebody else paid for the round is no reason to hold back Bob\'s claim', bob.auto_verdict === 'valid' && row(bob.claim_id).status === 'pending', JSON.stringify(bob));
  hall('one_line'); hear('Ann', 0, 4); ann = await press('Ann'); await handleClaimResolve({ claim_id: ann.claim_id, decision: 'reject' }, ENV, json); again = await press('Ann');
  show('z3. waved off by mistake: she can claim the same line again', again.auto_verdict === 'valid' && again.claim_id !== ann.claim_id && row(again.claim_id).status === 'pending', JSON.stringify(again));
  hall('one_line'); hear('Ann', 0, 4); var _sg2 = sbGet; sbGet = async function (e, t, q) { if (t === 'vp_claims' && /status=eq\.confirmed/.test(q)) throw new Error('read failed'); return _sg2.apply(this, arguments); };
  ann = await press('Ann'); sbGet = _sg2;
  show('z4. if the look at paid claims fails, the claim goes to the host as before', ann.auto_verdict === 'valid' && row(ann.claim_id).status === 'pending', JSON.stringify(ann));
  readJson = _rj; verifyPlayerToken = _vt; sbGet = _sg;

  print('The Worker says what an answered claim was answered with');
  var CID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
  world(); DB.vp_games = [{ id: G1, session_id: S, seq: 1, format: 'musical_bingo', status: 'running', config: {} }]; DB.vp_cards = [];
  DB.vp_claims = [{ id: CID, game_id: G1, player_id: 'p', card_id: 'c', status: 'pending' }];
  BODY = { claim_id: CID, decision: 'confirm', continue: true };
  r = await handleClaimResolve(null, ENV, json); var r2 = await handleClaimResolve(null, ENV, json);
  show('s. confirm, then confirm again: 409 with already "confirmed", the game still running', r.status === 200 && r2.status === 409 && r2.body.already === 'confirmed' && r2.body.resolved_ago === 0 && g1().status === 'running', JSON.stringify([r, r2]));
  world(); DB.vp_games = [{ id: G1, session_id: S, seq: 1, format: 'musical_bingo', status: 'running', config: {} }]; DB.vp_claims = [{ id: CID, game_id: G1, player_id: 'p', card_id: 'c', status: 'pending' }];
  var _pr = sbPatchReturning; sbPatchReturning = async function (env, t, q, o) { if (t === 'vp_claims') { DB.vp_claims[0].status = 'rejected'; DB.vp_claims[0].resolved_at = new Date(NOWMS - 7000).toISOString(); return []; } return _pr.apply(this, arguments); };
  r = await handleClaimResolve(null, ENV, json); sbPatchReturning = _pr;
  show('s2. another console answers in the same moment: 409 with what it said', r.status === 409 && r.body.already === 'rejected' && r.body.resolved_ago === 7 && LOG.some(function (l) { return /^GET vp_claims\?.*select=status,resolved_at/.test(l); }), JSON.stringify(r));
  r = await new Function('window', 'getToken', 'fetch', 'VP_GAME_API', 'AbortController', 'setTimeout', 'clearTimeout', lift(UH, 'apiPost') + (lift(UH, 'readApi', true)) + 'return apiPost("/x",{}).then(function(){ return null; }, function(e){ return e; });')(
    {}, function () { return Promise.resolve('t'); }, function () { return Promise.resolve({ ok: false, status: 409, json: function () { return Promise.resolve({ error: 'x', already: 'confirmed', resolved_ago: 12 }); } }); }, '', undefined, function () { return 0; }, function () {});
  show('t. the musical console\'s error carries it', r && r.status === 409 && r.already === 'confirmed' && r.ago === 12, r && JSON.stringify([r.status, r.already]));

  print('The musical TV');
  function tv() {
    var X = { cele: 0, wins: [] }, a = US.indexOf('    else if(m.t==="winner"){'), src = "var state={phase:'run',prize:'Bar tab'}, _endWins=X.wins, el={appendChild:function(){}}; function $(){ return el; } var document={ createTextNode:function(){}, createElement:function(){ return {}; } };\n" +
      "function stopClip(){} function show(){} function shownPrize(p){ return p; } function paintWinPrize(){} function celebrate(){ X.cele++; }\nX.on=function(m){ " + US.slice(a + '    else '.length, toClose(US, a)) + " }; X.state=state; return X;";
    return new Function('X', src)(X);
  }
  i = tv(); i.on({ t: 'winner', name: 'Mia', cardNo: 17 }); i.on({ t: 'winner', name: 'Mia', cardNo: 17, replay: 1 });
  show('u. a TV already on the winner ignores the replay (no second fanfare, one name in the goodbye)', i.cele === 1 && i.wins.length === 1, i.cele + ' ' + i.wins.length);
  i = tv(); i.on({ t: 'winner', name: 'Mia', cardNo: 17, replay: 1 });
  show('v. a TV that reloaded paints it', i.state.phase === 'win' && i.cele === 1 && i.wins.length === 1, i.state.phase);

  done = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + e.stack); bad++; });
drainMicrotasks();
if (!done) { print('  FAIL the test did not run to the end'); bad++; }
if (bad) throw new Error('reload winner: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
