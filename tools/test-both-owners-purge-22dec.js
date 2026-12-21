/* BOTH OWNERS, THE 90-DAY PURGE (Dean, t11, 22 Dec 2026, INBOX 1318: "if the pub cancels, the host gets everything").
   The game Worker's nightly sweepRetention, the real source, over a fake database that applies the filters this check needs.

     1. a closed pub whose co-owner host (kept at HQ's takeover) still holds its login there: HELD, not one player touched,
        and the night says how many (co_owner_held)
     2. the other closed venues that night are purged as before: a plain venue, a co-owned pub whose host's login has gone,
        a pub whose takeover recorded the host as removed, a pub whose co-owner was taken off (co_owner_change_done)
     3. a host trail read that fails stops the whole night: nothing purged anywhere

   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-both-owners-purge-22dec.js */
var src = readFile('venueplay-backend/worker/venueplay-game.js')
  .replace(/^export default/m, 'var _d =')
  .replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '')
  .replace(/^export\s*\{[^}]*\}\s*;?/mg, '');
console = { log: function () {} };
(0, eval)(src);

var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + JSON.stringify(saw).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }

var V_HELD = 'v-held', V_GONE = 'v-gone', V_PLAIN = 'v-plain', V_REMOVED = 'v-removed', V_DONE = 'v-done';
var DB, patches, failTrail;
function world() {
  failTrail = false; patches = [];
  var old = '2026-08-01T00:00:00Z';
  DB = {
    vp_venues: [V_HELD, V_GONE, V_PLAIN, V_REMOVED, V_DONE].map(function (id) { return { id: id, name: id, closed_at: old }; }),
    vp_sessions: [V_HELD, V_GONE, V_PLAIN, V_REMOVED, V_DONE].map(function (id) { return { id: 's-' + id, venue_id: id }; }),
    vp_host_accounts: [{ id: 'h1', auth_user_id: 'u-host1' }, { id: 'h2', auth_user_id: 'u-host2' }],
    vp_host_events: [
      { host_id: 'h1', venue_id: V_HELD, action: 'host_venue_taken_over', detail: { host_access: 'kept_co_owner' }, at: '2026-07-01T00:00:00Z' },
      { host_id: 'h2', venue_id: V_GONE, action: 'host_venue_taken_over', detail: {}, at: '2026-07-01T00:00:00Z' },
      { host_id: 'h1', venue_id: V_REMOVED, action: 'host_venue_taken_over', detail: { host_access: 'removed' }, at: '2026-07-01T00:00:00Z' },
      { host_id: 'h1', venue_id: V_DONE, action: 'host_venue_taken_over', detail: { host_access: 'kept_co_owner' }, at: '2026-07-01T00:00:00Z' },
      { host_id: 'h1', venue_id: V_DONE, action: 'co_owner_change_done', detail: { login: 'u-host1' }, at: '2026-07-20T00:00:00Z' }],
    vp_venue_staff: [
      { venue_id: V_HELD, auth_user_id: 'u-host1', role: 'host' },
      { venue_id: V_REMOVED, auth_user_id: 'u-host1', role: 'host' },
      { venue_id: V_DONE, auth_user_id: 'u-host1', role: 'host' }]   // re-added later as a plain free host: no longer the co-owner
  };
}
function filt(rows, q) {
  var parts = q.split('&');
  return rows.filter(function (r) {
    return parts.every(function (p) {
      var i = p.indexOf('='), col = p.slice(0, i), v = decodeURIComponent(p.slice(i + 1));
      if (/^(select|limit|order|offset|or)$/.test(col)) return true;
      var m = /^([a-z]+)\.(.*)$/.exec(v); if (!m) return true;
      if (!(col in r)) return m[1] === 'is' ? true : false;
      if (m[1] === 'eq') return String(r[col]) === m[2];
      if (m[1] === 'in') return m[2].replace(/^\(|\)$/g, '').split(',').indexOf(String(r[col])) >= 0;
      return true;
    });
  });
}
sbGet = function (env, table, q) {
  if (table === 'vp_host_events' && failTrail) return Promise.reject(new Error('read vp_host_events 503'));
  if (table === 'vp_venues') return Promise.resolve(/nonpayment_since=lt\./.test(q) ? [] : DB.vp_venues.slice());
  var off = /(?:^|&)offset=(\d+)/.exec(q), lim = /(?:^|&)limit=(\d+)/.exec(q), from = off ? +off[1] : 0;
  return Promise.resolve(JSON.parse(JSON.stringify(filt(DB[table] || [], q).slice(from, from + Math.min(lim ? +lim[1] : 1000, 1000)))));   // offset then limit, as PostgREST
};
sbCount = function () { return Promise.resolve(0); };
sbDelete = function () { return Promise.resolve(); };
sbPatch = function (env, table, q, body) { patches.push({ table: table, q: q }); return Promise.resolve({}); };
fetch = function () { return Promise.resolve({ ok: true, status: 200, text: function () { return Promise.resolve(''); }, json: function () { return Promise.resolve([]); } }); };
function run() { var out = null; sweepRetention({}).then(function (r) { out = r; }).catch(function (e) { out = { threw: String(e) }; }); drainMicrotasks(); return out; }
function touched(v) { return patches.some(function (p) { return p.q.indexOf(enc(v)) >= 0 || p.q.indexOf(enc('s-' + v)) >= 0; }); }

section('1 + 2. one night with five closed venues');
world();
var r = run();
check('the night ran: four venues purged, one held (co_owner_held 1)', r && r.venues === 4 && r.co_owner_held === 1, r);
check('the co-owned pub whose host still holds its login: NOT ONE write (players, captures, members, the stamp)', !touched(V_HELD), patches.filter(function (p) { return p.q.indexOf(V_HELD) >= 0; }));
check('a plain closed venue is purged and stamped as before', touched(V_PLAIN) && patches.some(function (p) { return p.table === 'vp_venues' && p.q.indexOf(V_PLAIN) >= 0; }));
check('a co-owned pub whose host\'s login has gone is purged', touched(V_GONE));
check('a pub whose takeover recorded the host as removed is purged', touched(V_REMOVED));
check('a pub whose co-owner was taken off (finished) is purged, even with that login added back later', touched(V_DONE));

section('3. the host trail cannot be read: nothing purged anywhere');
world(); failTrail = true;
var r2 = run();
check('the night stops with an error and writes nothing', r2 && r2.error && patches.length === 0, [r2, patches.length]);

print('');
print(bad ? bad + ' of ' + ran + ' CHECKS FAILED' : 'ALL ' + ran + ' CHECKS PASSED');
