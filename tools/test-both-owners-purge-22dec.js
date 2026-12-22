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
var DB, patches, failTrail, venueReads = [];
function world() {
  failTrail = false; patches = [];
  var old = '2026-08-01T00:00:00Z';
  DB = {
    vp_venues: [V_HELD, V_GONE, V_PLAIN, V_REMOVED, V_DONE].map(function (id) { return { id: id, name: id, closed_at: old }; }),
    vp_sessions: [V_HELD, V_GONE, V_PLAIN, V_REMOVED, V_DONE].map(function (id) { return { id: 's-' + id, venue_id: id }; }),
    vp_host_accounts: [{ id: 'h1', auth_user_id: 'u-host1', status: 'active' }, { id: 'h2', auth_user_id: 'u-host2', status: 'active' }],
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
  if (table === 'vp_venues') {
    if (/nonpayment_since=lt\./.test(q)) return Promise.resolve([]);
    var notIn = /(?:^|&)id=not\.in\.\(([^)]*)\)/.exec(q), ex = notIn ? decodeURIComponent(notIn[1]).split(',') : [];
    var lim0 = /(?:^|&)limit=(\d+)/.exec(q), off0 = /(?:^|&)offset=(\d+)/.exec(q), from0 = off0 ? +off0[1] : 0;
    venueReads.push(q);
    return Promise.resolve(DB.vp_venues.filter(function (v) { return ex.indexOf(v.id) < 0; }).slice(from0, from0 + (lim0 ? +lim0[1] : 1000)));
  }
  var off = /(?:^|&)offset=(\d+)/.exec(q), lim = /(?:^|&)limit=(\d+)/.exec(q), from = off ? +off[1] : 0;
  return Promise.resolve(JSON.parse(JSON.stringify(filt(DB[table] || [], q).slice(from, from + Math.min(lim ? +lim[1] : 1000, 1000)))));   // offset then limit, as PostgREST
};
sbCount = function () { return Promise.resolve(0); };
sbDelete = function () { return Promise.resolve(); };
sbPatch = function (env, table, q, body) { patches.push({ table: table, q: q }); return Promise.resolve({}); };
fetch = function () { return Promise.resolve({ ok: true, status: 200, text: function () { return Promise.resolve(''); }, json: function () { return Promise.resolve([]); } }); };
function run() { venueReads = []; var out = null; sweepRetention({}).then(function (r) { out = r; }).catch(function (e) { out = { threw: String(e) }; }); drainMicrotasks(); return out; }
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

section('4. REVIEW r1 S4: a host account that has closed holds nothing; held pubs never block the 200-venue read');
world(); DB.vp_host_accounts[0].status = 'ended';
var r4 = run();
check('the co-owner\'s host account has closed: the pub is purged like any other (no hold)', r4 && r4.venues === 5 && touched(V_HELD) && !r4.co_owner_held, r4);
world(); DB.vp_host_accounts[0].status = 'paused';
var r4p = run();
check('a paused host account still holds it', r4p && r4p.co_owner_held === 1 && !touched(V_HELD), r4p);
world();
DB.vp_venues = []; DB.vp_sessions = []; DB.vp_host_events = []; DB.vp_venue_staff = [];
for (var k = 0; k < 205; k++) { var hv = 'h-' + k; DB.vp_venues.push({ id: hv, name: hv, closed_at: '2026-08-01T00:00:00Z' });
  DB.vp_host_events.push({ host_id: 'h1', venue_id: hv, action: 'host_venue_taken_over', detail: { host_access: 'kept_co_owner' }, at: '2026-07-01T00:00:00Z' });
  DB.vp_venue_staff.push({ venue_id: hv, auth_user_id: 'u-host1', role: 'host' }); }
DB.vp_venues.push({ id: V_PLAIN, name: V_PLAIN, closed_at: '2026-08-01T00:00:00Z' }); DB.vp_sessions.push({ id: 's-' + V_PLAIN, venue_id: V_PLAIN });
var r5 = run();
check('205 held pubs ahead of a plain closed venue in the read: the plain one is still purged tonight', r5 && touched(V_PLAIN) && !touched('h-0') && r5.venues === 1, r5);
check('REVIEW r2 NIT: the reads never carry the held pubs\' ids (no URL that grows with every co-owned pub)', venueReads.every(function (q) { return !/not\.in/.test(q); }), venueReads.map(function (q) { return q.slice(-80); }));

section('5. REVIEW r2 P1: a host that ENDED its account holds the pub for 90 days from when it left');
world(); DB.vp_host_accounts[0].status = 'ended'; DB.vp_host_accounts[0].ended_at = '2026-12-10T00:00:00Z';
var r6 = run();
check('ended 10 days ago: still held', r6 && r6.co_owner_held === 1 && !touched(V_HELD), r6);
world(); DB.vp_host_accounts[0].status = 'ended'; DB.vp_host_accounts[0].ended_at = '2026-08-01T00:00:00Z';
var r7 = run();
check('ended more than 90 days ago: purged', r7 && touched(V_HELD) && !r7.co_owner_held, r7);

section('3. the host trail cannot be read: nothing purged anywhere');
world(); failTrail = true;
var r2 = run();
check('the night stops with an error and writes nothing', r2 && r2.error && patches.length === 0, [r2, patches.length]);

print('');
print(bad ? bad + ' of ' + ran + ' CHECKS FAILED' : 'ALL ' + ran + ' CHECKS PASSED');
