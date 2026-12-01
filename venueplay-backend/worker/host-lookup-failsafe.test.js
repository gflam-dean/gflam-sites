/* THE HOST PLAN'S LOOKUP AT GAME START NEVER SLOWS OR STOPS A NIGHT (INBOX 1006 item 1, builds/HOST-LOOKUP-PROOF-1dec.md).

   The host chain adds ONE lookup on the game-start path: the venue lock (venueHostPlanHeld in the game Worker), asked by
   POST /host/game for trivia and musical bingo and by GET /host/hosted-by when the console loads (the Hosted by card and
   the greyed button ride on that answer). This suite drives the REAL shipped game Worker on the rig
   (tools/rig-game-worker.js) with a virtual clock (setTimeout/clearTimeout are swapped for a queue this file runs, so a
   10 s hang costs no real time) and a fake database that can throw, hang, answer late or answer garbage, and proves:
     1. flag OFF (VPH_HOST_PLAN not exactly '1'): zero host-plan reads, zero timers, 1,000 starts
     2. flag ON at a normal venue (not hosted): exactly ONE host-plan read per start (no cache), the game starts
     3. flag ON and the lookup THROWS / answers 503 / answers garbage / names a host for a venue that pays for itself:
        the game starts (fail-open for the game), 1,000 runs each
     4. flag ON and the lookup HANGS (10 s, or for ever): every start answers within the bound and starts as not hosted
     5. the console's /host/hosted-by: the same bound, and the Hosted by card still comes back
     7. PER MODE at a normal venue (review F2): hang, never-answer, throw, 503, garbage and a slow-but-ok 700 ms read are
        EACH held to VPH_HOLD_READ_MS (750 ms) plus a 50 ms margin, and the log line says which kind of failure it was
        (review F1: timeout / non-ok / garbage / error, never an id or a name)
   Numbers (virtual ms the lookup adds, real CPU ms per start) are printed as NUM lines for the proof page.

   Run from the repo root:  jsc venueplay-backend/worker/host-lookup-failsafe.test.js */
load('tools/rig-game-worker.js');

var SESSION = '33333333-3333-4333-8333-333333333333';
var SET = '44444444-4444-4444-8444-444444444444';
var HOSTLOGIN = '55555555-5555-4555-8555-555555555555', HOSTID = '66666666-6666-4666-8666-666666666666';
/* review F2: the limits are per mode, not one loose global. A normal venue makes ONE read, and a linked venue whose
   first read fails stops there, so either may add at most one read's limit (750 ms) plus a small margin. Only a linked
   venue whose reads all answer (slowly) can add up to three reads' worth. */
var READ_MS = 750, MARGIN_MS = 50;
var NORMAL_BOUND_MS = READ_MS + MARGIN_MS;        // 800: one read's limit, the most any failure adds at a normal venue
var LINKED_BOUND_MS = 3 * READ_MS + MARGIN_MS;    // 2,300: three slow-but-answering reads at a linked venue
var RUNS = 1000;

/* ---- the virtual clock ---- */
var VT = 0, TIMERS = [], TSEQ = 0, TIMERS_MADE = 0;
setTimeout = function (fn, ms) { var id = ++TSEQ; TIMERS_MADE++; TIMERS.push({ id: id, at: VT + (+ms || 0), fn: fn }); return id; };
clearTimeout = function (id) { TIMERS = TIMERS.filter(function (t) { return t.id !== id; }); };
async function settle(p) {
  var done = false, val;
  p.then(function (v) { done = true; val = v; }, function (e) { done = true; val = { status: 'THREW', body: { error: String((e && e.message) || e) } }; });
  for (var guard = 0; guard < 100000; guard++) {
    for (var k = 0; k < 4000 && !done; k++) await null;   // every microtask a start chains (dozens of awaited fake reads) runs before the clock moves
    if (done) return val;
    if (!TIMERS.length) return { status: 'HUNG', body: {} };
    TIMERS.sort(function (a, b) { return a.at - b.at || a.id - b.id; });
    var t = TIMERS.shift(); VT = Math.max(VT, t.at); t.fn();
  }
  return { status: 'HUNG', body: {} };
}

/* ---- the database and what it does to the host plan's tables ---- */
var MODE = 'ok', HOSTREADS = 0;
function reset(linked) {
  DB = { vp_sessions: [{ id: SESSION, venue_id: VENUE, join_code: 'ACDEFG', status: 'lobby', plan_cap_at_start: 0, paper: null }],
         vp_venues: [{ id: VENUE, name: 'Shell Tavern', status: 'active', created_at: '2026-01-01T00:00:00Z', founding_id: 'f-own' }],
         vp_players: [], vp_games: [], vp_trivia_games: [], vp_trivia_answers: [], vp_questions: [], vp_venue_settings: [],
         vp_asked_questions: [], vp_admin_audit: [], v_vp_trivia_leaderboard: [],
         vp_venue_staff: [{ id: 'staff-1', auth_user_id: HOST, venue_id: VENUE, role: 'host', hosted_by: { trivia: true } }],
         vp_host_brands: [{ auth_user_id: HOST, name: 'Quiz Crew', logo_url: '' }],
         vp_question_sets: [{ id: SET, title: 'Set', owner_venue_id: null, visibility: 'library', question_count: 6 }],
         vp_host_venues: linked ? [{ id: 'l1', host_id: HOSTID, venue_id: VENUE, games: ['trivia', 'musical'], status: 'active' }] : [],
         vp_host_accounts: [{ id: HOSTID, auth_user_id: HOSTLOGIN, status: 'active', plan_on: true }] };
  for (var i = 1; i <= 6; i++) DB.vp_questions.push({ id: 'q-' + i, set_id: SET, seq: i, question: 'Q' + i, options: ['A', 'B', 'C', 'D'], correct_index: i % 4, points: 100, time_limit_s: 20 });
  LOG = []; HOSTREADS = 0; TIMERS = []; TIMERS_MADE = 0; VT = 0; MODE = 'ok';
}
verifyHostJwt = async function () { return HOST; };
requireStaff = async function (env, uid, venueId) { return { id: 'staff-1', role: 'host', venue_id: venueId, auth_user_id: uid }; };
venueInFreeMonth = async function () { return false; };
checkWeeklyFormatLimit = async function () { return null; };
stampWeeklyFormat = async function () {};
var ERRS = [];
console = { log: function () {}, warn: function () {}, error: function () { ERRS.push(Array.prototype.join.call(arguments, ' ')); } };
function later(ms, v) { return new Promise(function (res) { setTimeout(function () { res(v); }, ms); }); }
var rigFetch = fetch;
fetch = async function (url, opts) {
  var u = String(url);
  if (!/\/rest\/v1\/vp_host_(venues|accounts)\?/.test(u)) return rigFetch(url, opts);
  HOSTREADS++;
  if (MODE === 'throw') throw new TypeError('network connection lost');
  if (MODE === 'down') return resp(503, { message: 'down' });
  if (MODE === 'hang10') return later(10000, resp(200, []));
  if (MODE === 'hangever') return new Promise(function () {});
  if (MODE === 'slow200') return later(200, await rigFetch(url, opts));
  if (MODE === 'slow700') return later(700, await rigFetch(url, opts));
  if (MODE === 'garbage-object') return resp(200, { rows: 'not a list' });
  if (MODE === 'garbage-string') return resp(200, 'trivia');
  if (MODE === 'garbage-json') return { ok: true, status: 200, json: async function () { throw new SyntaxError('Unexpected token < in JSON'); }, text: async function () { return '<html>'; }, headers: { get: function () { return null; } } };
  if (MODE === 'garbage-games') return resp(200, [{ host_id: HOSTID, games: 'trivia' }]);
  if (MODE === 'garbage-null') return resp(200, null);
  /* a host named for a venue that is NOT hosted: the link read ignores its filter and answers another venue's row, and
     the host row says active; the venue here pays for itself (founding_id), as every normal venue does */
  if (MODE === 'stray-host') {
    if (/vp_host_venues/.test(u)) return resp(200, [{ host_id: HOSTID, games: ['trivia', 'musical'] }]);
    return resp(200, [{ auth_user_id: HOSTLOGIN, status: 'active', plan_on: true }]);
  }
  return rigFetch(url, opts);
};
async function call(fn, body, req) { BODY = body; try { return await fn(req || {}, ENV, json); } catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; } }
function startTrivia() { return call(handleHostGame, { session_id: SESSION, format: 'trivia', question_set_id: SET, question_count: 6 }); }
function startBingoFree() { return call(handleHostGame, { session_id: SESSION, format: 'musical', pattern: 'one', prize: 'Tab', paper_count: 0, playlist: { name: 'Pub', songs: songs(60) } }); }
function hostedBy() { return call(handleHostedBy, {}, { url: 'https://g.example/host/hosted-by?venue_id=' + VENUE, headers: { get: function () { return 'Bearer x'; } } }); }
function started() { return DB.vp_games.some(function (g) { return g.status === 'running'; }); }
function pct(a, p) { var s = a.slice().sort(function (x, y) { return x - y; }); return s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))]; }
function f3(x) { return (Math.round(x * 1000) / 1000).toFixed(3); }

/* N starts in one mode: how many started, the most virtual ms any took, host reads per start, real CPU ms */
async function many(n, mode, flag, linked, fn) {
  var ok = 0, worst = 0, reads = 0, timers = 0, cpu = [], virt = [], codes = {};
  for (var i = 0; i < n; i++) {
    reset(linked); MODE = mode; if (flag === null) delete ENV.VPH_HOST_PLAN; else ENV.VPH_HOST_PLAN = flag;
    var t0 = preciseTime();
    var r = await settle((fn || startTrivia)());
    cpu.push((preciseTime() - t0) * 1000);
    virt.push(VT); worst = Math.max(worst, VT); reads += HOSTREADS; timers += TIMERS_MADE;
    codes[r.status] = (codes[r.status] || 0) + 1;
    if (r.status === 200 && (fn ? true : started())) ok++;
  }
  delete ENV.VPH_HOST_PLAN;
  return { ok: ok, worst: worst, readsPer: reads / n, timers: timers, cpu50: pct(cpu, 50), cpu99: pct(cpu, 99), v50: pct(virt, 50), v99: pct(virt, 99), codes: JSON.stringify(codes) };
}
function num(label, m) { print('  NUM ' + label + ': started ' + m.ok + '/' + RUNS + ', added wait p50 ' + m.v50 + ' ms p99 ' + m.v99 + ' ms max ' + m.worst + ' ms (virtual), host reads/start ' + m.readsPer + ', cpu/start p50 ' + f3(m.cpu50) + ' ms p99 ' + f3(m.cpu99) + ' ms, answers ' + m.codes); }

(async function () {
  print('\n1. flag OFF: zero added work (counted)');
  var off = await many(RUNS, 'ok', null, true);
  num('OFF, linked venue', off);
  show('1,000 trivia starts with the flag unset: every one starts', off.ok === RUNS, off.codes);
  show('...zero host-plan reads in 1,000 starts', off.readsPer === 0, String(off.readsPer));
  show('...zero timers made (nothing waits, nothing raced)', off.timers === 0, String(off.timers));
  show('...zero added wait', off.worst === 0, String(off.worst));
  var offYes = await many(50, 'ok', 'yes', true);
  show('"yes", "true" are not the switch: still zero reads', offYes.readsPer === 0 && offYes.ok === 50);
  var offBingo = await many(50, 'ok', null, true, startBingoFree);
  show('flag OFF musical bingo: zero host-plan reads', offBingo.readsPer === 0 && offBingo.ok === 50, offBingo.codes);

  print('\n2. flag ON, a normal venue (not hosted): one read, no cache');
  var norm = await many(RUNS, 'ok', '1', false);
  num('ON, normal venue', norm);
  show('1,000 starts at a venue with no host plan link: every one starts', norm.ok === RUNS, norm.codes);
  show('...exactly ONE host-plan read per start (the link, by its unique active-per-venue index; not cached)', norm.readsPer === 1, String(norm.readsPer));
  show('...no added wait in the fake (the read answers at once)', norm.worst === 0, String(norm.worst));
  reset(false); ENV.VPH_HOST_PLAN = '1';
  var one = await settle(startTrivia());
  show('...and the lock\'s timer is cleared when the read answers (nothing left to fire later)', one.status === 200 && TIMERS_MADE >= 1 && TIMERS.length === 0, TIMERS_MADE + ' made, ' + TIMERS.length + ' left');
  delete ENV.VPH_HOST_PLAN;
  var slow = await many(RUNS, 'slow200', '1', false);
  num('ON, normal venue, every host read 200 ms', slow);
  show('a 200 ms database read adds 200 ms and the start goes ahead', slow.ok === RUNS && slow.worst === 200, slow.worst + ' ms');

  print('\n3. flag ON and the lookup fails: the game still starts (fail-open for the game)');
  ERRS = []; reset(true);
  var modes = ['throw', 'down', 'garbage-object', 'garbage-string', 'garbage-json', 'garbage-games', 'garbage-null', 'stray-host'];
  for (var mi = 0; mi < modes.length; mi++) {
    ERRS = [];
    var m = await many(RUNS, modes[mi], '1', true);
    num('ON, ' + modes[mi], m);
    show(modes[mi] + ': 1,000 of 1,000 trivia starts go ahead, never a 403 or 500', m.ok === RUNS, m.codes);
    show(modes[mi] + ': no added wait beyond one read\'s limit (' + NORMAL_BOUND_MS + ' ms; the first read fails, nothing more is read)', m.worst <= NORMAL_BOUND_MS, m.worst + ' ms');
    show(modes[mi] + ': any log line carries no id and no venue name', ERRS.every(function (l) { return !/[0-9a-f]{8}-[0-9a-f]{4}/.test(l) && l.indexOf('Shell Tavern') < 0; }), ERRS.slice(0, 1).join(''));
    show(modes[mi] + ': the lock\'s log line names the kind: ' + (KIND[modes[mi]] || 'no line (not a failure)'), kindOk(modes[mi]), lockLines().slice(0, 1).join('') || 'no lock line');
  }

  print('\n4. flag ON and the lookup HANGS: a time limit, then "not hosted"');
  var h10 = await many(RUNS, 'hang10', '1', true);
  num('ON, host read hangs 10 s', h10);
  show('a 10 s hang: every start goes ahead', h10.ok === RUNS, h10.codes);
  show('...within one read\'s limit (' + NORMAL_BOUND_MS + ' ms), not after 10 s', h10.worst <= NORMAL_BOUND_MS, h10.worst + ' ms');
  var hev = await many(RUNS, 'hangever', '1', true);
  num('ON, host read never answers', hev);
  show('a read that never answers: every start goes ahead (none hung)', hev.ok === RUNS, hev.codes);
  show('...within one read\'s limit', hev.worst <= NORMAL_BOUND_MS, hev.worst + ' ms');
  var hevM = await many(200, 'hangever', '1', true, startBingoFree);
  show('musical bingo, read never answers: starts within one read\'s limit', hevM.ok === 200 && hevM.worst <= NORMAL_BOUND_MS, hevM.worst + ' ms ' + hevM.codes);
  reset(true); MODE = 'hang10'; ENV.VPH_HOST_PLAN = '1';
  var tm = await settle(startTrivia());
  show('...and the lock\'s own timer is spent: the only timer left is the fake database\'s late 10 s answer', tm.status === 200 && VT === 750 && TIMERS.length === 1 && TIMERS[0].at === 10000, VT + ' ms, ' + TIMERS.map(function (t) { return t.at; }).join(','));
  delete ENV.VPH_HOST_PLAN;

  print('\n5. the console\'s /host/hosted-by (Hosted by card on the TV, the greyed button)');
  var hbOk = await many(RUNS, 'ok', '1', false, hostedBy);
  num('ON, hosted-by, normal venue', hbOk);
  show('normal venue: one host-plan read, card comes back', hbOk.readsPer === 1 && hbOk.ok === RUNS, hbOk.codes);
  reset(false); ENV.VPH_HOST_PLAN = '1';
  var card = await settle(hostedBy());
  show('...the card is the host\'s name', card.status === 200 && card.body.trivia && card.body.trivia.name === 'Quiz Crew', JSON.stringify(card.body));
  var hbHang = await many(RUNS, 'hangever', '1', true, hostedBy);
  num('ON, hosted-by, host read never answers', hbHang);
  show('a host read that never answers: hosted-by still answers, within one read\'s limit', hbHang.ok === RUNS && hbHang.worst <= NORMAL_BOUND_MS, hbHang.worst + ' ms ' + hbHang.codes);
  reset(true); ENV.VPH_HOST_PLAN = '1'; MODE = 'hangever';
  card = await settle(hostedBy());
  show('...the Hosted by card still comes back and nothing is held', card.status === 200 && card.body.trivia && card.body.trivia.name === 'Quiz Crew' && !card.body.held, JSON.stringify(card.body));
  var hbOff = await many(200, 'ok', null, true, hostedBy);
  show('flag OFF hosted-by: zero host-plan reads, zero timers', hbOff.readsPer === 0 && hbOff.timers === 0 && hbOff.ok === 200);
  delete ENV.VPH_HOST_PLAN;

  print('\n6. still a lock when the database is well (the time limit does not open it)');
  reset(true); ENV.VPH_HOST_PLAN = '1'; DB.vp_venues[0].founding_id = null;
  var held = await settle(startTrivia());
  show('a hosted venue, another login: still refused, 403 host_plan_game', held.status === 403 && held.body.code === 'host_plan_game', JSON.stringify(held.body).slice(0, 120));
  show('...two host-plan reads and the venue, answered at once, no wait', HOSTREADS === 2 && VT === 0, HOSTREADS + ' host reads, ' + VT + ' ms');
  delete ENV.VPH_HOST_PLAN;

  print('\n7. per mode at a NORMAL venue (not hosted): each held to ' + READ_MS + ' ms + ' + MARGIN_MS + ' ms margin, kind logged');
  var perMode = ['hang10', 'hangever', 'throw', 'down', 'garbage-json', 'garbage-object', 'garbage-null', 'slow700'];
  for (var pi = 0; pi < perMode.length; pi++) {
    ERRS = [];
    var pm = await many(RUNS, perMode[pi], '1', false);
    num('ON, normal venue, ' + perMode[pi], pm);
    show('normal venue, ' + perMode[pi] + ': 1,000 of 1,000 start, worst added wait <= ' + NORMAL_BOUND_MS + ' ms', pm.ok === RUNS && pm.worst <= NORMAL_BOUND_MS, pm.worst + ' ms ' + pm.codes);
    show('normal venue, ' + perMode[pi] + ': log line kind ' + (KIND[perMode[pi]] || 'none'), kindOk(perMode[pi]), lockLines().slice(0, 1).join('') || 'no lock line');
  }
  ERRS = [];
  var s7 = await many(RUNS, 'slow700', '1', false);
  show('slow but answering (700 ms, under the limit): the read is USED, not cut off: exactly 700 ms added, no timeout logged', s7.ok === RUNS && s7.worst === 700 && s7.v50 === 700 && lockLines().length === 0, s7.worst + ' ms, ' + lockLines().length + ' lock lines');
  reset(true); ENV.VPH_HOST_PLAN = '1'; MODE = 'slow700'; DB.vp_venues[0].founding_id = null; ERRS = [];
  var heldSlow = await settle(startTrivia());
  show('a hosted venue whose two host reads each take 700 ms: still held (403), 1,400 ms, within ' + LINKED_BOUND_MS + ' ms', heldSlow.status === 403 && heldSlow.body.code === 'host_plan_game' && VT === 1400 && VT <= LINKED_BOUND_MS && lockLines().length === 0, heldSlow.status + ' ' + VT + ' ms');
  reset(false); ENV.VPH_HOST_PLAN = '1'; MODE = 'hang10'; ERRS = [];
  var once = await settle(startTrivia());
  show('one hang at a normal venue logs ONE line, word for word: host plan lock read failed (timeout); the game starts as before', once.status === 200 && ERRS.length === 1 && ERRS[0] === 'host plan lock read failed (timeout); the game starts as before', JSON.stringify(ERRS));
  delete ENV.VPH_HOST_PLAN;

  print('');
  if (bad) { print('  FAIL ' + bad + ' of ' + ran + ' CHECKS FAILED'); return; }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
/* review F1: the kind each mode must log (a mode not listed is not a failure and logs no lock line) */
var KIND = { 'throw': 'error', 'down': 'non-ok', 'garbage-json': 'garbage', 'hang10': 'timeout', 'hangever': 'timeout' };
function lockLines() { return ERRS.filter(function (l) { return l.indexOf('host plan lock read failed') === 0; }); }
function kindOk(mode) {
  var lines = lockLines(), want = KIND[mode];
  if (!want) return lines.length === 0;
  return lines.length > 0 && lines.every(function (l) { return l === 'host plan lock read failed (' + want + '); the game starts as before'; });
}
function songs(n) { var out = []; for (var i = 1; i <= n; i++) out.push({ title: 'Song ' + i, artist: 'Artist ' + i }); return out; }
