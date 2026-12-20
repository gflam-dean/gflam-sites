/* THE RAFFLE AND MEMBERS DRAW JOURNEY, FOUR FAULTS FROM THE 26 NOV 2026 REVIEW (INBOX 844).

   1. A claim that did not save made the next Draw show the SAME winner again. The console now keeps
      the claim as UNSAVED, tries three times, says so, and holds the Draw button until it lands.
      The winner is never re-drawn or dropped: the server hands the same round back, as it always did.
   2. /host/draw/resolve took whatever the request said. A late "claimed" from a second tablet could
      turn a redrawn (no_show) ticket back into a winner, and a late "no_show" could overwrite a
      claimed prize. It is host-only already (host login, staff at the game's own venue); now the
      record also moves only from "drawn", and a repeat of what is already recorded is a no-op.
   3. A TV whose host phone dropped mid-draw spun for ever. Both draw TVs now go to a neutral screen.
   4. A purchase raffle's early Draw said "Close entries first", a button venues no longer have.

   Runs the REAL Worker handlers on tools/rig-game-worker.js, and the REAL console and TV functions
   lifted out of the shipped pages by their text (if a marker moves, a check goes red, nothing is
   tested from a copy). Nothing here touches the VP-DRAW regulated block.

   Run from the repo root:  jsc venueplay-backend/worker/draw-journey-844.test.js */
load('tools/rig-game-worker.js');
var finished = false;

var HOSTPAGE = readFile('venueplay/app/raffle/host.html');
var RAFFLETV = readFile('venueplay/app/raffle/screen.html');
var MEMBERSTV = readFile('venueplay/app/members/screen.html');
var WORKER = readFile('venueplay-backend/worker/venueplay-game.js');

/* The text of one function out of a page, by name, counting braces. null when it is not there. */
function cut(src, name) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) return null;
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k);
}
function req() { return { url: 'https://w/x', headers: { get: function () { return ''; } } }; }
async function call(fn, body) {
  BODY = body || {};
  try { return await fn(req(), ENV, json); }
  catch (e) { return { status: (e && e.status) || 500, body: { error: String(e && e.message) } }; }
}
var realVerify = verifyHostJwt, realStaff = requireStaff;

(async function () {
  /* ---------- 2. who can call /host/draw/resolve, and what it may change ---------- */
  print('resolve: host login, staff at the game\'s own venue');
  var SESSION = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', GAME = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  var OTHER = '33333333-3333-4333-8333-333333333333';
  function world() {
    DB.vp_sessions = [{ id: SESSION, venue_id: VENUE, status: 'running', state_version: 1, join_code: 'ACDEFG' }];
    DB.vp_venues = [{ id: VENUE, slug: 'test-pub', status: 'active' }];
    DB.vp_players = [];
    DB.vp_games = [{ id: GAME, session_id: SESSION, seq: 1, format: 'raffle', status: 'running', config: { leading_zeros: true, spin_seconds: 4 } }];
    DB.vp_raffle_games = [{ game_id: GAME, range_min: 1, range_max: 500, draws_count: 1, allow_redraw: true, time_to_claim_seconds: 180 }];
    DB.vp_raffle_results = [];
    DB.vp_gaming_declarations = [{ id: 'decl-r', venue_id: VENUE, format: 'raffle', category_claimed: 'Free entry.', declared_at: new Date(NOWMS - 3600000).toISOString() }];
    DB.__events = [];
  }
  world();
  BODY = { game_id: GAME, prize: 'Meat tray', prize_type: 'other' };
  var d1 = await handleHostDraw({}, ENV, json);
  var seq1 = d1.body.seq;
  function row() { return DB.vp_raffle_results.filter(function (r) { return r.seq === seq1; })[0]; }
  function resultEvents() { return DB.__events.filter(function (e) { return e.type === 'raffle.result'; }).length; }

  verifyHostJwt = async function () { throw httpError(401, 'Not signed in'); };
  var un = await call(handleDrawResolve, { game_id: GAME, seq: seq1, outcome: 'claimed' });
  show('no host login: refused, nothing recorded', un.status === 401 && row().outcome !== 'claimed', 'status ' + un.status + ' outcome ' + row().outcome);
  verifyHostJwt = realVerify;

  var asked = [];
  requireStaff = async function (env, uid, venueId) {
    asked.push(venueId);
    if (venueId !== OTHER) throw httpError(403, 'Not authorised: you are not staff at this venue');   // this login is staff at OTHER only
    return { id: 'staff-9', role: 'host', venue_id: venueId, auth_user_id: uid };
  };
  var wv = await call(handleDrawResolve, { game_id: GAME, seq: seq1, outcome: 'claimed', venue_id: OTHER });
  show('a host from another venue: refused, even if the request names their own venue', wv.status === 403 && row().outcome !== 'claimed', 'status ' + wv.status);
  show('the staff check is made against the GAME\'S venue, never one the request names', asked.length === 1 && asked[0] === VENUE, JSON.stringify(asked));
  requireStaff = realStaff;

  var ok1 = await call(handleDrawResolve, { game_id: GAME, seq: seq1, outcome: 'claimed' });
  show('the venue\'s own host: recorded as claimed', ok1.status === 200 && row().outcome === 'claimed' && row().status === 'winner', 'status ' + ok1.status);
  show('and the wall is told once', resultEvents() === 1, resultEvents() + ' events');

  print('resolve: the record moves only from drawn');
  var late = await call(handleDrawResolve, { game_id: GAME, seq: seq1, outcome: 'no_show' });
  show('a late "not here" cannot overwrite a claimed prize', late.status === 409 && row().outcome === 'claimed' && row().status === 'winner', 'status ' + late.status + ' outcome ' + row().outcome);
  show('and says so, in words the console can show', late.status === 409 && /already recorded/i.test(String(late.body.error)), JSON.stringify(late.body));
  var again = await call(handleDrawResolve, { game_id: GAME, seq: seq1, outcome: 'claimed' });
  show('the same claim sent again (a lost reply, a retry) is accepted and changes nothing', again.status === 200 && again.body.already === true && row().outcome === 'claimed', JSON.stringify(again.body));
  show('and does not tell the wall a second time', resultEvents() === 1, resultEvents() + ' events');

  NOWMS += 60000;
  BODY = { game_id: GAME, prize: 'Bar voucher', prize_type: 'other' };
  var d2 = await handleHostDraw({}, ENV, json);
  var seq2 = d2.body.seq;
  function row2() { return DB.vp_raffle_results.filter(function (r) { return r.seq === seq2; })[0]; }
  var ns = await call(handleDrawResolve, { game_id: GAME, seq: seq2, outcome: 'no_show' });
  show('a round still drawn can be marked not here', ns.status === 200 && row2().outcome === 'no_show', 'status ' + ns.status);
  var lateClaim = await call(handleDrawResolve, { game_id: GAME, seq: seq2, outcome: 'claimed' });
  show('a late "claimed" from a second tablet cannot turn a redrawn ticket back into a winner', lateClaim.status === 409 && row2().outcome === 'no_show' && row2().status === 'no_show', 'status ' + lateClaim.status + ' outcome ' + row2().outcome);
  var gone = await call(handleDrawResolve, { game_id: GAME, seq: 999, outcome: 'claimed' });
  show('a round that does not exist is still a 404', gone.status === 404, 'status ' + gone.status);
  var resolveSrc = cut(WORKER, 'handleDrawResolve') || '';
  show('the change itself is a compare and set on the stored outcome, not a read then a blind write', /sbPatchReturning\(env, 'vp_raffle_results'/.test(resolveSrc) && /outcome=eq\.drawn/.test(resolveSrc), 'handleDrawResolve');

  print('resolve: losing the race with the SAME outcome is success, not a conflict');
  NOWMS += 60000;
  BODY = { game_id: GAME, prize: 'Gift card', prize_type: 'other' };
  var d3 = await handleHostDraw({}, ENV, json);
  var realPR = sbPatchReturning;
  var racer = function (res) { return async function () { var rr = DB.vp_raffle_results.filter(function (r) { return r.seq === d3.body.seq; })[0]; rr.outcome = res; rr.status = res === 'claimed' ? 'winner' : 'no_show'; return []; }; };
  sbPatchReturning = racer('claimed');
  var same = await call(handleDrawResolve, { game_id: GAME, seq: d3.body.seq, outcome: 'claimed' });
  show('a retry that races the first save and finds the same claim gets 200 already', same.status === 200 && same.body.already === true, 'status ' + same.status + ' ' + JSON.stringify(same.body));
  NOWMS += 60000;
  BODY = { game_id: GAME, prize: 'Gift card 2', prize_type: 'other' };
  sbPatchReturning = realPR;   // the draw itself claims its round with a compare-and-set (games breaker 20 Dec): the racer stub is for the resolve only
  var d4 = await handleHostDraw({}, ENV, json);
  racer = function (res) { return async function () { var rr = DB.vp_raffle_results.filter(function (r) { return r.seq === d4.body.seq; })[0]; rr.outcome = res; rr.status = 'no_show'; return []; }; };
  sbPatchReturning = racer('no_show');
  var diff = await call(handleDrawResolve, { game_id: GAME, seq: d4.body.seq, outcome: 'claimed' });
  show('but a race lost to a DIFFERENT outcome is still a 409 and the record stands', diff.status === 409 && DB.vp_raffle_results.filter(function (r) { return r.seq === d4.body.seq; })[0].outcome === 'no_show', 'status ' + diff.status);
  sbPatchReturning = realPR;

  /* ---------- 1. the console: a claim that did not save ---------- */
  print('console: a claim that did not save is kept, retried, and holds the next Draw');
  var saveSrc = cut(HOSTPAGE, 'saveClaim'), retrySrc = cut(HOSTPAGE, 'retryClaimSave'), labelSrc = cut(HOSTPAGE, 'drawLabel');
  show('the console has saveClaim and retryClaimSave', !!saveSrc && !!retrySrc, 'raffle/host.html');
  var CLAIM_TRIES = (/var CLAIM_SAVE_TRIES=(\d+)/.exec(HOSTPAGE) || [0, 0])[1] | 0;
  show('three tries, then it says so', CLAIM_TRIES === 3, 'tries ' + CLAIM_TRIES);
  if (saveSrc && retrySrc && labelSrc) {
    var calls, replies, errs, G, btn, gids;
    var env2 = function () {
      calls = []; gids = []; errs = []; btn = { disabled: false, textContent: '' };
      G = { gameId: 'g1', claimUnsaved: null, savingClaim: false };
    };
    var mk = new Function('apiPost', 'hostError', 'clearHostErrorIf', 'drawBtnNext', 'G', '$', 'setTimeout', 'CLAIM_SAVE_TRIES', 'CLAIM_SAVE_GAP_MS', 'ticketWords', 'pad',
      saveSrc + '\n' + retrySrc + '\nreturn { saveClaim: saveClaim, retryClaimSave: retryClaimSave };');
    function build() {
      return mk(function (path, body) { calls.push(body.seq + ':' + body.outcome); gids.push(body.game_id); var r = replies.shift(); return r === 'ok' ? Promise.resolve({}) : Promise.reject(r); },
        function (m, k) { errs.push((k || '') + '|' + m); }, function (k) { errs = errs.filter(function (e) { return e.indexOf(k + '|') !== 0; }); },
        function () { btn.disabled = false; }, G, function () { return btn; }, function (f) { f(); return 1; }, 3, 0,
        function (n) { return 'Ticket ' + n.join(', '); }, function (x) { return String(x); });
    }
    var flush = async function () { for (var i = 0; i < 20; i++) await Promise.resolve(); };
    var net = function () { var e = new Error('venueplay did not answer'); e.status = 0; return e; };

    env2(); replies = [net(), net(), 'ok']; var C = build(); G.claimUnsaved = { gameId: 'g1', seq: 7, nums: [87] };
    C.saveClaim('g1', 7, [87], 3); await flush();
    show('two blips then it lands: three calls, nothing left unsaved, no error', calls.join() === '7:claimed,7:claimed,7:claimed' && G.claimUnsaved === null && errs.length === 0, calls.join() + ' ' + JSON.stringify(G.claimUnsaved) + ' ' + errs.join());

    env2(); replies = [net(), net(), net()]; C = build(); G.claimUnsaved = { gameId: 'g1', seq: 7, nums: [87] };
    C.saveClaim('g1', 7, [87], 3); await flush();
    show('three failures: still unsaved, and the host is told in plain words', calls.length === 3 && !!G.claimUnsaved && G.claimUnsaved.seq === 7 && errs.length === 1 && /^claimsave\|/.test(errs[0]) && /not saved/i.test(errs[0]), calls.length + ' calls; ' + errs.join());
    show('the winner is kept, never dropped or redrawn', G.claimUnsaved && G.claimUnsaved.seq === 7 && G.claimUnsaved.nums[0] === 87, JSON.stringify(G.claimUnsaved));

    replies = ['ok']; calls = [];
    C.retryClaimSave(); await flush();
    show('the Draw button then saves THE SAME round again (same seq), not a new one', calls.join() === '7:claimed' && G.claimUnsaved === null, calls.join() + ' ' + JSON.stringify(G.claimUnsaved));
    show('and the unsaved warning is taken down', errs.length === 0, errs.join());

    env2(); var conflict = new Error('This draw is already recorded as not here.'); conflict.status = 409; replies = [conflict]; C = build(); G.claimUnsaved = { gameId: 'g1', seq: 7, nums: [87] };
    C.saveClaim('g1', 7, [87], 3); await flush();
    show('a 409 (another tablet recorded it) is not retried and does not trap the host', calls.length === 1 && G.claimUnsaved === null && errs.length === 1 && /already recorded/.test(errs[0]), calls.length + ' calls; ' + errs.join());

    env2(); replies = []; C = build(); G.claimUnsaved = { gameId: 'g1', seq: 7, nums: [87] }; G.savingClaim = true;
    C.retryClaimSave(); await flush();
    show('a second tap while it is saving sends nothing', calls.length === 0, calls.length + ' calls');

    G.gameId = 'a-different-game'; G.savingClaim = false; replies = ['ok']; calls = []; gids = []; G.claimUnsaved = { gameId: 'g1', seq: 7, nums: [87] };
    C.retryClaimSave(); await flush();
    show('after the console moved on to another game, the retry still posts the ORIGINAL game and seq', gids.join() === 'g1' && calls.join() === '7:claimed' && G.claimUnsaved === null, gids.join() + ' ' + calls.join());

    var lbl = new Function('G', 'lower', 'drawingPrize', labelSrc + '\nreturn drawLabel;')({ claimUnsaved: { seq: 7 }, savingClaim: false, lastWin: null, prizeIdx: 0, prizes: [] }, function (s) { return s; }, function () { return ''; });
    show('the Draw button says what it will do while a claim is unsaved', /save the claim/i.test(lbl()), lbl());
  } else { show('(console checks need the functions above)', false); }
  var onClaimSrc = cut(HOSTPAGE, 'onClaim') || '';
  show('onClaim marks the claim unsaved BEFORE the save, and hands the save to saveClaim', onClaimSrc.indexOf('G.claimUnsaved=') > 0 && onClaimSrc.indexOf('G.claimUnsaved=') < onClaimSrc.indexOf('saveClaim('), 'onClaim');
  show('onClaim saves it, whenever there is a claim to save', /if\(G\.claimUnsaved\)\{ drawBtnNext\(\); saveClaim\(G\.claimUnsaved\.gameId, seq, nums, CLAIM_SAVE_TRIES\); \}/.test(onClaimSrc), 'onClaim');
  show('onClaim no longer posts and forgets', onClaimSrc.indexOf('apiPost("/host/draw/resolve"') < 0, 'onClaim');
  show('the unsaved claim carries its game id', /G\.claimUnsaved=\{ gameId:G\.gameId, seq:seq, nums:nums \}/.test(onClaimSrc), 'onClaim');
  var pickSrc = cut(HOSTPAGE, 'pickRaffle') || '', newSrc = cut(HOSTPAGE, 'newRaffle') || '';
  show('changing raffle is refused while a claim is unsaved', /if\(G\.claimUnsaved\)\{ hostError\("Save the claim first, then change raffle\.", "claimsave"\); return; \}/.test(pickSrc), 'pickRaffle');
  show('Start a new raffle is refused while a claim is unsaved, before it asks or clears anything', /^[^]*?if\(G\.claimUnsaved\)\{ hostError\("Save the claim first, then start a new raffle\.", "claimsave"\); return; \}/.test(newSrc) && newSrc.indexOf('G.claimUnsaved') < newSrc.indexOf('vpAsk') && newSrc.indexOf('G.claimUnsaved') < newSrc.indexOf('newRaffleNow()'), 'newRaffle');
  if (newSrc) {
    var cleared = 0, shown = [];
    new Function('G', 'hostError', 'newRaffleNow', 'vpAsk', newSrc + '\nnewRaffle();')({ claimUnsaved: { gameId: 'g1', seq: 7, nums: [87] }, gameId: 'g1', drawn: {} }, function (m) { shown.push(m); }, function () { cleared++; }, function () { cleared++; return { then: function () {} }; });
    show('run: with an unsaved claim nothing is cleared and the host is told why', cleared === 0 && shown.length === 1 && /Save the claim first/.test(shown[0]), cleared + ' ' + shown.join());
  }
  show('a countdown cannot be started while a claim is unsaved', /button\[data-cdm\]"\); if\(!b \|\| !CD \|\| G\.busy\) return;\s*if\(G\.claimUnsaved\)\{ hostError\("Save the claim first, then start the countdown\.", "claimsave"\); return; \}/.test(HOSTPAGE), 'cdMins');
  var saveRSrc = cut(HOSTPAGE, 'saveRaffle');
  if (saveRSrc) {
    var stored = null;
    new Function('G', 'localStorage', 'raffleKey', 'Date', saveRSrc + '\nsaveRaffle();')({ gameId: 'g1', prizes: ['A', 'B'], prizeIdx: 1, claimUnsaved: { gameId: 'g1', seq: 7, nums: [87] }, sessionId: 's' },
      { setItem: function (k, v) { stored = JSON.parse(v); }, removeItem: function () {} }, function () { return 'k'; }, { now: function () { return 1; } });
    show('the saved raffle remembers which claim was unsaved', stored && stored.unsavedSeq === 7 && stored.prizeIdx === 1, JSON.stringify(stored));
  } else { show('(saveRaffle found)', false); }
  show('a recovered round for that same claim is marked as already advanced', /p\.unsavedSeq!=null && p\.unsavedSeq===g\.last_seq\) G\.round\.advanced=true;/.test(HOSTPAGE), 'restoreRaffle');
  show('and claiming it does not move the prize list on a second time', /var _advanced=!!G\.round\.advanced;/.test(onClaimSrc) && /if\(!_advanced\) advancePrize\(\);/.test(onClaimSrc), 'onClaim');
  var startDrawSrc = cut(HOSTPAGE, 'startDraw') || '';
  show('startDraw refuses while a claim is unsaved', /if\(G\.claimUnsaved\) return;/.test(startDrawSrc) && startDrawSrc.indexOf('G.claimUnsaved') < startDrawSrc.indexOf('readInputs()'), 'startDraw');
  show('the Draw button retries the save first, and stops there', /\$\("drawBtn"\)\.addEventListener\("click", function\(e\)\{\s*if\(G\.claimUnsaved\)\{ e\.stopImmediatePropagation\(\); retryClaimSave\(\); return; \}/.test(HOSTPAGE), 'drawBtn click');

  /* ---------- 3. the TVs: a host that goes quiet mid-draw ---------- */
  print('TV: a draw with no pick or winner for a long time goes to a neutral screen');
  var rd = cut(RAFFLETV, 'renderDrawing');
  show('the raffle TV has renderDrawing', !!rd, 'raffle/screen.html');
  if (rd) {
    var sched;
    var runRd = function (S, styled) {
      sched = [];
      new Function('S', 'cancelAdsReturn', 'clearRedraw', 'clearHold', 'stopCountdown', 'stopCelebrate', 'styleOn', 'stopSpin', 'showLayer', 'makeStage', '$', 'startSpin', 'scheduleAdsReturn',
        rd + '\nrenderDrawing();')(S, function () {}, function () {}, function () {}, function () {}, function () {}, function () { return styled; }, function () {}, function () {},
        function () { return { start: function () {}, setPick: function () {} }; }, function () { return {}; }, function () {}, function (ms) { sched.push(ms); });
    };
    runRd({ spinSecs: 4, styleSecs: 9, prizeLabel: 'Meat tray', pick: null }, false);
    show('plain spin: the return to the venue\'s screen is armed, a spin plus 45 seconds out', sched.length === 1 && sched[0] === 49000, JSON.stringify(sched));
    runRd({ spinSecs: 4, styleSecs: 9, prizeLabel: 'Meat tray', pick: null }, true);
    show('styled draw: the same, sized by its own draw time', sched.length === 1 && sched[0] === 54000, JSON.stringify(sched));
  }
  show('the winner screen still re-arms it for the claim window (a late winner is shown as normal)', /scheduleAdsReturn\(Math\.max\(60000, \(time\|\|0\)\*1000 \+ 30000\)\)/.test(RAFFLETV), 'renderWinner');
  show('the raffle TV adds no words for this: no error text is written by the change', !/drawing.*(went wrong|error|lost|disconnect)/i.test(rd || ''), 'renderDrawing');

  var guardSrc = cut(MEMBERSTV, 'armDrawGuard');
  show('the members TV has armDrawGuard', !!guardSrc, 'members/screen.html');
  if (guardSrc) {
    var timers, st, log;
    var runGuard = function (phase, styled) {
      timers = []; log = []; st = { phase: phase, spinSecs: 4, styleSecs: 9, styleKey: styled ? 'flip' : '' };
      var f = new Function('state', 'setTimeout', 'clearTimeout', 'styleOn', 'startAds', 'scheduleBackToAds', 'var _drawGuardT=null;\n' + guardSrc + '\nreturn armDrawGuard;')(
        st, function (fn, ms) { timers.push({ fn: fn, ms: ms }); return timers.length; }, function () {}, function () { return styled; }, function () { log.push('ads'); }, function () { log.push('back'); });
      f();
    };
    runGuard('drawing', false);
    show('members plain spin: armed a spin plus 45 seconds out', timers.length === 1 && timers[0].ms === 49000, JSON.stringify(timers.map(function (t) { return t.ms; })));
    timers[0].fn();
    show('and if nothing came, the wall goes to the venue\'s own screen, no words', st.phase === 'idle' && log.join() === 'ads,back', st.phase + ' ' + log.join());
    runGuard('drawing', true); show('members styled draw: sized by its draw time', timers[0].ms === 54000, timers[0].ms);
    runGuard('winner', false); timers[0].fn();
    show('if the winner arrived in time the timer does nothing', st.phase === 'winner' && log.length === 0, st.phase + ' ' + log.join());
  }
  show('the members TV arms it when it hears "drawing"', /state\.phase="drawing";\s*armDrawGuard\(\);/.test(MEMBERSTV), 'message handler');

  /* ---------- 4. the purchase raffle's early Draw ---------- */
  print('purchase raffle: an early Draw is told the rule, not sent to a button that is not there');
  NOWMS = Date.parse('2026-10-23T02:00:00.000Z');
  DB = { vp_venues: [{ id: VENUE, name: 'Deepwater Hotel', slug: 'deepwater-hotel', status: 'active', timezone: 'Australia/Sydney', purchase_raffle_on: true }],
         vp_venue_settings: [{ venue_id: VENUE, collect_first_name: true, collect_last_name: true, collect_email: true, collect_postcode: false, collect_marketing_optin: true }],
         vp_captures: [], vp_venue_groups: [], vp_venue_staff: [{ id: 'staff-1', display_name: 'Sarah' }],
         vp_purchase_raffles: [], vp_purchase_raffle_entrants: [], vp_purchase_raffle_entries: [], vp_purchase_raffle_draws: [],
         vp_admin_audit: [], vp_member_draws: [], vp_sessions: [], vp_bingo_draws: [] };
  var sv = await call(handlePraffleSave, { venue_id: VENUE, name: 'Summer Purchase Raffle', starts_on: '2026-10-23', ends_on: '2027-04-23', draw_on: '2027-04-24',
    draw_time: '19:30', draw_place: 'the front bar', prizes: [{ title: 'A trip for two to Fiji', value_cents: 500000 }] });
  show('(setup) a purchase raffle is saved', sv.status === 200 && DB.vp_purchase_raffles.length === 1, 'status ' + sv.status);
  var early = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: DB.vp_purchase_raffles[0].id });
  var em = String(early.body && early.body.error);
  show('an early Draw is still refused (409)', early.status === 409, 'status ' + early.status);
  show('it says when entries close', /Entries are still open until/.test(em), em);
  show('it no longer tells the venue to close entries first', !/close entries first/i.test(em), em);
  show('it says a started raffle runs to its end date', /runs to its end date/.test(em), em);
  show('and that closing early is a call to venueplay, the support number once (the help line carries it)', /To close it early, contact venueplay\. Need a hand\? Call us on 07 5228 3667, Monday to Friday/.test(em) && em.split('5228 3667').length === 2, em);
  show('plain words: no dash, no price', !/[–—]/.test(em) && !/\$/.test(em), em);
  show('the Worker keeps no other "Close entries first" line', WORKER.indexOf('Close entries first') < 0, 'venueplay-game.js');

  finished = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + (e && e.stack)); bad++; });
drainMicrotasks();
if (!finished) { print('  FAIL the test did not run to the end'); bad++; }
if (bad) throw new Error('draw journey: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
