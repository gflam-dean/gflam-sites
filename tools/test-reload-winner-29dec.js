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
El.prototype.focus = El.prototype.appendChild = El.prototype.scrollIntoView = function () {};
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
    "function fetch(u){ P.fetches++; return Promise.resolve(w.snap===undefined ? { ok:false } : { ok:true, json:function(){ return Promise.resolve(clone(w.snap)); } }); }\n" +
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
  var src = "var VP_GAME_API='https://g', LIB={byTitle:{},byTitleArtist:{}}, _claimSeq=0, _revealTimer=null, _roomLast=0, MUSIC_SAVE_MAX_AGE=21600000, subscribed=true;\n" +
    "var window={ VPSetupUse:{ round:function(){ return { index:0, next:function(){ P.nexts++; } }; }, roundPrize:function(){ return null; }, prizeButtons:function(){} } }, VPSetupUse=window.VPSetupUse, document={}, VP_HOLD={ release:function(){} };\n" +
    /var WORKER_TO_PAT=\{[^}]*\};/.exec(UH)[0] + "\nvar PATTERN_NAMES={ one:'One line across', two:'Two lines across', full:'Full house', any:'Any line' };\n" +
    "var G={ venueId:'v1', consoleId:'c1', status:'setup', pattern:'one', prize:'Bar tab', songs:[], played:{}, playedOrder:[], claims:[], claim:null, busy:false, won:false, prizesWon:[], setupPrefs:{prize:'Bar tab'} };\n" +
    "function send(m){ P.tv.push(clone(m)); } function gsend(m){ P.room.push(clone(m)); } function bcast(m){ send(m); gsend(m); } function apiPost(p,b){ P.calls.push([p,b]); return w.api(p,b,P); }\n" +
    "function fetch(){ return Promise.resolve({ ok:true, json:function(){ return Promise.resolve(clone(w.snap)); } }); }\n" +
    "function setTimeout(f,ms){ P.timers.push({f:f,ms:ms}); return P.timers.length; } function clearTimeout(){}\n" +
    "function hostError(m){ P.errs.push(m); } function clearErrForAction(){}\n" +
    ['clearLobby', 'openGameChannel', 'syncPlayBtn', 'armRevealMirror', 'syncRevealBtn', 'endBtnHold', 'endBtnReset', 'postMusicReport', 'closeNight', 'fillRoundPrize', 'stopAudio', 'pauseForClaim', 'resumeAfterClaim', 'renderClaimQueue', 'touchGame', 'sendPlayers', 'renderJoinCounts', 'sendState'].map(function (n) { return 'function ' + n + '(){}'; }).join(' ') + "\n" +
    "function renderConsole(){ syncCarry(); } function musicalPrizeCap(s){ return String(s||''); } function wallPrize(s){ return s; } function playedArray(){ return []; } function playerCount(){ return 3; } function shuffledQueue(){ return []; } function esc(s){ return String(s); } function songKey(s){ return s.song_id||s.title; } function taKey(a,b){ return a+'|'+b; } function normTitle(s){ return s; } function findSong(){ return null; } function playedMsg(){ return { t:'played', replay:1 }; } function rosterJoin(){ return true; }\n" +
    ['clearClaims', 'sortClaims', 'claimPendingMsg', 'musicKey', 'saveMusic', 'clearMusic', 'readMusicSave', 'revealedAfterRestore', 'restoreMusicFrom', 'nextPat', 'nextPatOptions', 'syncCarry', 'joinNames', 'afterWin', 'hostConfirm', 'hostConfirmAll', 'carryOn', 'endGameNow', 'reassertToTv'].map(function (n) { return lift(UH, n); }).join('') +
    ['confirmClaim', 'holdWin', 'backToWin', 'replayWin'].map(function (n) { return lift(UH, n, true); }).join('') +
    "function claimIn(m){ " + claimBranch() + " }\n" +
    "P.G=G; P.confirm=hostConfirm; P.confirmAll=hostConfirmAll; P.carry=carryOn; P.claim=claimIn; P.save=saveMusic; P.reassert=reassertToTv; P.end=endGameNow; P.boot=function(){ return restoreMusicFrom(readMusicSave()); }; return P;";
  return new Function('P', 'w', '$', 'localStorage', 'clone', 'Promise', src)(P, w, P.$, ls, clone, Promise);
}
function claimBranch() { var i = UH.indexOf('    else if(m.t==="claim"){'); if (i < 0) throw new Error('no claim branch'); return UH.slice(i + '    else '.length, toClose(UH, i)); }
function never() { return new Promise(function () {}); }
function no(status, extra) { var e = new Error('refused'); e.status = status; for (var k in (extra || {})) e[k] = extra[k]; return Promise.reject(e); }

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
  show('g. reloaded before the answer came back: the console says a draw was running and what Draw does', r === false && /draw was running/.test(Q.$('drawNote').textContent) && /nobody new/.test(Q.$('drawNote').textContent), Q.$('drawNote').textContent);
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

  done = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + e.stack); bad++; });
drainMicrotasks();
if (!done) { print('  FAIL the test did not run to the end'); bad++; }
if (bad) throw new Error('reload winner: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
