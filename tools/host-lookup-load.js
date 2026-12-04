/* THE HOST PLAN LOOKUP UNDER LOAD, IN THE FAKE (INBOX 1006 item 1, builds/HOST-LOOKUP-PROOF-1dec.md). Not a gate suite:
   a repeatable number. N simulated trivia starts through the REAL shipped game Worker's /host/game on the rig
   (tools/rig-game-worker.js), flag OFF then flag ON, with the host-plan reads answering on a virtual clock drawn from a
   fixed spread (seeded, so every run prints the same virtual numbers):
     88%  15 to 40 ms     a normal read
     10%  40 to 200 ms    a busy moment
      1.5% 200 to 1,500 ms a slow database
      0.5% never          a hung read
   It prints, for each, how many started, the wait the lookup added (virtual ms: p50, p99, max) and the real CPU the
   start cost here (ms: p50, p99). The real-server number is a separate run on vp-tests-1 (the proof page has the command).

   Run from the repo root:  jsc tools/host-lookup-load.js            (N = 5,000)
                            jsc tools/host-lookup-load.js -- 20000   (any N) */
load('tools/rig-game-worker.js');
var N = (typeof arguments !== 'undefined' && +arguments[0] > 0) ? +arguments[0] : 5000;
var SESSION = '33333333-3333-4333-8333-333333333333', SET = '44444444-4444-4444-8444-444444444444';
var VT = 0, TIMERS = [], TSEQ = 0;
setTimeout = function (fn, ms) { var id = ++TSEQ; TIMERS.push({ id: id, at: VT + (+ms || 0), fn: fn }); return id; };
clearTimeout = function (id) { TIMERS = TIMERS.filter(function (t) { return t.id !== id; }); };
async function settle(p) {
  var done = false, val;
  p.then(function (v) { done = true; val = v; }, function (e) { done = true; val = { status: 'THREW' }; });
  for (var g = 0; g < 100000; g++) {
    for (var k = 0; k < 4000 && !done; k++) await null;
    if (done) return val;
    if (!TIMERS.length) return { status: 'HUNG' };
    TIMERS.sort(function (a, b) { return a.at - b.at || a.id - b.id; });
    var t = TIMERS.shift(); VT = Math.max(VT, t.at); t.fn();
  }
  return { status: 'HUNG' };
}
var seed = 20261201;
function rnd() { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; }
function draw() {
  var u = rnd();
  if (u < 0.88) return 15 + rnd() * 25;
  if (u < 0.98) return 40 + rnd() * 160;
  if (u < 0.995) return 200 + rnd() * 1300;
  return -1;   // never answers
}
verifyHostJwt = async function () { return HOST; };
requireStaff = async function (env, uid, venueId) { return { id: 'staff-1', role: 'host', venue_id: venueId, auth_user_id: uid }; };
venueInFreeMonth = async function () { return false; };
checkWeeklyFormatLimit = async function () { return null; };
stampWeeklyFormat = async function () {};
console = { log: function () {}, warn: function () {}, error: function () {} };
var rigFetch = fetch, READS = 0;
fetch = async function (url, opts) {
  if (!/\/rest\/v1\/vp_host_(venues|accounts)\?/.test(String(url))) return rigFetch(url, opts);
  READS++;
  var ms = draw(), r = await rigFetch(url, opts);
  if (ms < 0) return new Promise(function () {});
  return new Promise(function (res) { setTimeout(function () { res(r); }, Math.round(ms)); });
};
function reset() {
  DB = { vp_sessions: [{ id: SESSION, venue_id: VENUE, join_code: 'ACDEFG', status: 'lobby', plan_cap_at_start: 0, paper: null }],
         vp_venues: [{ id: VENUE, name: 'A Pub', status: 'active', created_at: '2026-01-01T00:00:00Z', founding_id: 'f-own' }],
         vp_players: [], vp_games: [], vp_trivia_games: [], vp_trivia_answers: [], vp_questions: [], vp_venue_settings: [],
         vp_asked_questions: [], vp_admin_audit: [], v_vp_trivia_leaderboard: [], vp_host_venues: [], vp_host_accounts: [],
         vp_question_sets: [{ id: SET, title: 'Set', owner_venue_id: null, visibility: 'library', question_count: 6 }] };
  for (var i = 1; i <= 6; i++) DB.vp_questions.push({ id: 'q-' + i, set_id: SET, seq: i, question: 'Q' + i, options: ['A', 'B', 'C', 'D'], correct_index: i % 4, points: 100, time_limit_s: 20 });
  LOG = []; TIMERS = []; VT = 0;
}
function pct(a, p) { var s = a.slice().sort(function (x, y) { return x - y; }); return s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))]; }
function r3(x) { return (Math.round(x * 1000) / 1000).toFixed(3); }
async function run(flag) {
  var ok = 0, virt = [], cpu = [], codes = {}; READS = 0; seed = 20261201;
  for (var i = 0; i < N; i++) {
    reset(); if (flag) ENV.VPH_HOST_PLAN = '1'; else delete ENV.VPH_HOST_PLAN;
    BODY = { session_id: SESSION, format: 'trivia', question_set_id: SET, question_count: 6 };
    var t0 = preciseTime();
    var r = await settle(handleHostGame({}, ENV, json));
    cpu.push((preciseTime() - t0) * 1000); virt.push(VT);
    codes[r.status] = (codes[r.status] || 0) + 1;
    if (r.status === 200 && DB.vp_games.some(function (g) { return g.status === 'running'; })) ok++;
  }
  delete ENV.VPH_HOST_PLAN;
  print('  ' + (flag ? 'ON ' : 'OFF') + ' N=' + N + ': started ' + ok + ', answers ' + JSON.stringify(codes) + ', host reads ' + READS +
        ', added wait p50 ' + Math.round(pct(virt, 50)) + ' ms p99 ' + Math.round(pct(virt, 99)) + ' ms max ' + Math.round(pct(virt, 100)) +
        ' ms (virtual), cpu/start p50 ' + r3(pct(cpu, 50)) + ' ms p99 ' + r3(pct(cpu, 99)) + ' ms');
}
(async function () {
  print('host plan lookup load, ' + N + ' trivia starts at a normal venue (not hosted)');
  await run(false);
  await run(true);
})();
