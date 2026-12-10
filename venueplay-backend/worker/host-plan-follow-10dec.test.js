/* HOST PLAN, BREAK TEST 10 DEC 2026: HOSTED BY FOLLOWS THE GAMES, AND THE SHELL HAS NO ONCE-A-WEEK RULE
   (builds/break-test-10dec/hosts.md M2, M3, M4; the proofs were hosts-tests/api-break.test.js B1 and B3).

   M4: Hosted by was switched on per game on the host's staff row ONCE, at link time (vphStaffEnsure). A game the host
   ticked later on their own page (/host-plan/venue-save) got no card on the TV, and HQ Give access answered "had" and
   changed nothing. Now vphHostedByFollow sets the host's OWN role='host' row hosted_by trivia/musical to the games on,
   at venue-save when the games change and at Give access on a row the host already had. Never another staff row, never
   another venue, never a venue with its own account, any other key on hosted_by kept, a nights-only save writes nothing.
   M2/M3: a pub the venue shell makes (/admin/host-plan/venue-shell) is made with weekly_limit_off true (a host pays by
   the team, not the night). The game Worker side is host-weekly-limit-10dec.test.js.

   The REAL billing Worker (tools/rig-billing-worker.js) through its REAL router. Red on f231afe52, green after.
   Run from the repo root:  jsc venueplay-backend/worker/host-plan-follow-10dec.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function section(t) { print(''); print(t); }

URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };

load('tools/rig-billing-worker.js');
vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };

var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var SQL = readFile('venueplay-backend/supabase/venueplay-235-host-plan.sql');
var GUARD = readFile('tools/staging/guard.sql');
var HOST_TABLES = ['vp_host_accounts', 'vp_host_venues', 'vp_host_bills', 'vp_host_events'];

/* THE DATABASE'S OWN RULES that the rig does not model: return=representation on PATCH, and the unique keys of 235
   (one host account per login, one ACTIVE host per venue, one live bill per host per period start). Only for the four
   new tables, so every other suite's rig answers are untouched. */
var LOG = [], DOWN = {}, BEFORE_PATCH = null, FK409 = null;
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  LOG.push({ url: u, method: method });
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u);
  var t = m && m[1];
  if (t && DOWN[t]) return RS(503, 'down');
  if (t && FK409 === t && method === 'POST') return RS(409, { code: '23503', message: 'insert or update violates foreign key constraint' });
  if (t === 'vp_host_venues' && method === 'PATCH' && BEFORE_PATCH) { var bp = BEFORE_PATCH; BEFORE_PATCH = null; bp(); }
  if (t && HOST_TABLES.indexOf(t) >= 0 && method === 'POST') {
    var o = JSON.parse(opts.body), dup = false;
    if (t === 'vp_host_accounts') dup = tbl(t).some(function (r) { return r.auth_user_id === o.auth_user_id; });
    if (t === 'vp_host_venues') dup = tbl(t).some(function (r) { return r.venue_id === o.venue_id && r.status === 'active'; });
    if (t === 'vp_host_bills') dup = tbl(t).some(function (r) { return r.host_id === o.host_id && r.period_start === o.period_start && r.status !== 'void'; });
    if (dup) return RS(409, { code: '23505', message: 'duplicate key' });
    if (t === 'vp_host_venues') { o.status = o.status || 'active'; o.started_at = o.started_at || new Date().toISOString(); o.pending_team_count = o.pending_team_count == null ? null : o.pending_team_count; }
    if (t === 'vp_host_bills') o.status = o.status || 'recorded';
    if (t === 'vp_host_accounts') { o.status = o.status || 'pending'; o.plan_on = o.plan_on === true; o.billing_mode = 'manual'; }
    opts = Object.assign({}, opts, { body: JSON.stringify(o) });
  }
  if (t && HOST_TABLES.indexOf(t) >= 0 && method === 'PATCH' && /return=representation/.test(((opts && opts.headers) || {}).Prefer || '')) {
    var q = parseQ(m[2]), o2 = JSON.parse(opts.body), hit = tbl(t).filter(function (r) { return match(r, q); });
    hit.forEach(function (r) { for (var k in o2) r[k] = o2[k]; });
    return RS(200, hit);
  }
  /* The real database answers with a COPY: a row the Worker holds must not change under it when the table does. */
  if (t && HOST_TABLES.indexOf(t) >= 0 && method === 'GET') return rigFetch(url, opts).then(function (r) { return r.json().then(function (b) { return RS(r.status, JSON.parse(JSON.stringify(b))); }); });
  return rigFetch(url, opts);
};

function U(n) { return '35000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(1), ACCTS = U(2), STAFFADM = U(3), HOSTA = U(10), HOSTB = U(11), VENUELOGIN = U(12), NOBODY = U(13);
var V1 = U(101), V2 = U(102), V3 = U(103), VPAY = U(104), VGRP = U(105);
var HA = U(201), HB = U(202), LA1 = U(301), LB1 = U(302);
/* A FIXED CLOCK (review 30 Nov, M4: only next month can be billed). Never the real clock: onDay('YYYY-MM-DD') is noon
   Brisbane that day. world() starts on 20 Nov 2026, so December is the month that can be billed. */
function onDay(d) { var t = Date.parse(d + 'T02:00:00Z'); Date.now = function () { return t; }; }
function world() {
  onDay('2026-11-20');
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; LOG = []; DOWN = {};
  delete ENV.VPH_HOST_PLAN; BEFORE_PATCH = null; FK409 = null;
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }, { auth_user_id: ACCTS, label: 'Accounts', role: 'accounts' }, { auth_user_id: STAFFADM, label: 'Helper', role: 'staff' }];
  DB.auth = [{ id: HOSTA, phone: '61491570001' }, { id: HOSTB, phone: '61491570002' }, { id: VENUELOGIN, phone: '61491570003' }, { id: NOBODY, phone: '61491570004' }];
  DB.vp_venues = [
    { id: V1, name: 'Shell Tavern One', founding_id: null, group_id: null, status: 'active' },
    { id: V2, name: 'Shell Hotel Two', founding_id: null, group_id: null, status: 'active' },
    { id: V3, name: 'Shell Arms Three', founding_id: null, group_id: null, status: 'active' },
    { id: VPAY, name: 'Paying Pub', founding_id: 'f-1', group_id: null, status: 'active' },
    { id: VGRP, name: 'Group Pub', founding_id: null, group_id: 'g-1', status: 'active' }];
  DB.vp_venue_staff = [{ id: 's1', venue_id: VPAY, auth_user_id: VENUELOGIN, role: 'owner', is_account_owner: true }];
  DB.vp_host_accounts = [
    { id: HA, auth_user_id: HOSTA, trading_name: 'Quiz Co A', contact_name: 'Ann', status: 'active', plan_on: true, billing_mode: 'manual' },
    { id: HB, auth_user_id: HOSTB, trading_name: 'Quiz Co B', contact_name: 'Bob', status: 'active', plan_on: false, billing_mode: 'manual' }];
  DB.vp_host_venues = [
    { id: LA1, host_id: HA, venue_id: V1, games: ['trivia'], nights: [{ day: 'wed', time: '19:00', game: 'trivia' }], team_count: 12, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z' },
    { id: LB1, host_id: HB, venue_id: V2, games: ['musical'], nights: [], team_count: 8, pending_team_count: null, status: 'active', started_at: '2026-11-02T00:00:00Z' }];
  DB.vp_host_bills = []; DB.vp_host_events = []; DB.vp_host_brands = []; DB.vp_admin_audit = [];
}
function req(path, body, headers, method) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = body === undefined ? '' : JSON.stringify(body);
  return { method: method || 'POST', url: 'https://venueplay-api.example' + path,
    headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
async function call(path, body, who, method) {
  var res = await _d.fetch(req(path, body, who ? { Authorization: 'Bearer ' + who } : {}, method), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {}, raw: res.body };
}
function hostTableCalls() { return LOG.filter(function (l) { return HOST_TABLES.some(function (t) { return l.url.indexOf('/rest/v1/' + t) >= 0; }); }); }
function staffOf(uid, venue) { return DB.vp_venue_staff.filter(function (s) { return s.venue_id === venue && s.auth_user_id === uid; })[0]; }
function staffPatches() { return LOG.filter(function (l) { return l.method === 'PATCH' && l.url.indexOf('/rest/v1/vp_venue_staff') >= 0; }); }
function linkOf(venue) { return DB.vp_host_venues.filter(function (l) { return l.venue_id === venue && l.status === 'active'; })[0]; }

(async function () {
  /* ---- 1. the host adds musical bingo on their own page: the card follows ---- */
  section('1. A game the host ADDS on their own page gets the Hosted by card at that pub');
  world(); ENV.VPH_HOST_PLAN = '1';
  DB.vp_venues.forEach(function (v) { if (v.id === V3) v.host_account_id = HA; });
  var lk = await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  check('HQ links V3 to host A with trivia only', lk.status === 200 && lk.body.ok === true, lk);
  var srow = staffOf(HOSTA, V3);
  check('the host staff row is made with Hosted by trivia ON, musical OFF (as before)', srow && srow.role === 'host' && srow.hosted_by && srow.hosted_by.trivia === true && srow.hosted_by.musical === false, srow);
  // somebody else's row at the same pub (a helper HQ added), and host A's own row at ANOTHER pub: neither may change
  DB.vp_venue_staff.push({ id: 'other-at-v3', venue_id: V3, auth_user_id: NOBODY, role: 'host', hosted_by: { trivia: false, musical: false } });
  DB.vp_venue_staff.push({ id: 'a-at-v1', venue_id: V1, auth_user_id: HOSTA, role: 'host', hosted_by: { trivia: true, musical: false } });
  var link3 = linkOf(V3);
  LOG = [];
  var sv = await call('/host-plan/venue-save', { link_id: link3.id, games: ['trivia', 'musical'] }, HOSTA);
  check('the host ticks musical bingo on their own page: saved', sv.status === 200 && sv.body.ok === true && linkOf(V3).games.indexOf('musical') >= 0, sv);
  srow = staffOf(HOSTA, V3);
  check('Hosted by for musical bingo is now ON at that pub, trivia still ON', srow.hosted_by.musical === true && srow.hosted_by.trivia === true, srow);
  var other = DB.vp_venue_staff.filter(function (s) { return s.id === 'other-at-v3'; })[0];
  check('another login\'s row at the same pub is untouched', other.hosted_by.trivia === false && other.hosted_by.musical === false, other);
  var atV1 = DB.vp_venue_staff.filter(function (s) { return s.id === 'a-at-v1'; })[0];
  check('the host\'s own row at another pub is untouched', atV1.hosted_by.trivia === true && atV1.hosted_by.musical === false, atV1);
  var pt = staffPatches();
  check('one staff write, filtered by the host\'s login, the venue and role=eq.host',
    pt.length === 1 && pt[0].url.indexOf('auth_user_id=eq.' + HOSTA) >= 0 && pt[0].url.indexOf('venue_id=eq.' + V3) >= 0 && pt[0].url.indexOf('role=eq.host') >= 0, pt);

  section('2. The host takes a game off; other keys kept; a nights-only save writes nothing');
  srow.hosted_by.bingo = true;   // a key the host plan does not own
  LOG = [];
  var off = await call('/host-plan/venue-save', { link_id: link3.id, games: ['musical'] }, HOSTA);
  srow = staffOf(HOSTA, V3);
  check('trivia taken off: Hosted by trivia OFF, musical ON', off.status === 200 && srow.hosted_by.trivia === false && srow.hosted_by.musical === true, [off, srow]);
  check('...any other key on hosted_by is kept', srow.hosted_by.bingo === true, srow);
  LOG = [];
  var nn = await call('/host-plan/venue-save', { link_id: link3.id, nights: [{ day: 'thu', time: '19:00', game: 'musical' }] }, HOSTA);
  check('a nights-only save: saved, and no staff write at all', nn.status === 200 && staffPatches().length === 0, [nn, staffPatches()]);
  LOG = [];
  var same = await call('/host-plan/venue-save', { link_id: link3.id, games: ['musical'] }, HOSTA);
  check('the same games again: saved, no staff write (nothing to change)', same.status === 200 && staffPatches().length === 0, [same, staffPatches()]);

  section('3. Give access fixes a row saved before the fix (the link has musical, the row says off)');
  world(); ENV.VPH_HOST_PLAN = '1';
  DB.vp_venue_staff = [{ id: 'stale', venue_id: V1, auth_user_id: HOSTA, role: 'host', hosted_by: { trivia: true, musical: false } },
    { id: 'v1-other', venue_id: V1, auth_user_id: NOBODY, role: 'marketing', hosted_by: null }];
  DB.vp_venues.forEach(function (v) { if (v.id === V1) v.host_account_id = HA; });
  DB.vp_host_venues[0].games = ['trivia', 'musical'];
  var ga = await call('/admin/host-plan/venue-access', { link_id: LA1 }, ADMIN);
  var st = DB.vp_venue_staff.filter(function (s) { return s.id === 'stale'; })[0];
  check('Give access answers "had" and switches musical ON on the host\'s own row', ga.status === 200 && ga.body.access === 'had' && st.hosted_by.musical === true && st.hosted_by.trivia === true, [ga.body, st]);
  check('...the other row at that pub is untouched', DB.vp_venue_staff.filter(function (s) { return s.id === 'v1-other'; })[0].hosted_by === null);

  section('4. A venue with its own account is its owner\'s to switch: never touched');
  world(); ENV.VPH_HOST_PLAN = '1';
  DB.vp_host_venues.push({ id: U(303), host_id: HA, venue_id: VPAY, games: ['trivia'], nights: [], team_count: 4, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z' });
  DB.vp_venue_staff.push({ id: 'pay-host', venue_id: VPAY, auth_user_id: HOSTA, role: 'host', hosted_by: { trivia: false, musical: false } });
  LOG = [];
  var ps = await call('/host-plan/venue-save', { link_id: U(303), games: ['trivia', 'musical'] }, HOSTA);
  var ph = DB.vp_venue_staff.filter(function (s) { return s.id === 'pay-host'; })[0];
  check('the link saves, but the host row at the paying pub keeps the owner\'s switch (off), no staff write', ps.status === 200 && ph.hosted_by.trivia === false && ph.hosted_by.musical === false && staffPatches().length === 0, [ps, ph]);

  section('5. A staff write that fails never undoes the save');
  world(); ENV.VPH_HOST_PLAN = '1';
  DB.vp_venue_staff = [{ id: 'a-v1', venue_id: V1, auth_user_id: HOSTA, role: 'host', hosted_by: { trivia: true, musical: false } }];
  DOWN.vp_venue_staff = true;
  var fs = await call('/host-plan/venue-save', { link_id: LA1, games: ['trivia', 'musical'] }, HOSTA);
  check('the staff table is down: the games still save (200) and the answer is the saved venue', fs.status === 200 && fs.body.ok === true && DB.vp_host_venues[0].games.indexOf('musical') >= 0, fs);
  DOWN = {};

  section('6. The venue shell makes the pub with no once-a-week rule (M2/M3)');
  world(); ENV.VPH_HOST_PLAN = '1';
  var sh = await call('/admin/host-plan/venue-shell', { host_id: HA, name: 'The Weekly Tavern', suburb: 'Miami', state: 'QLD', postcode: '4220', kind: 'pub', real: true,
    games: ['trivia'], team_count: 8, request_id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' }, ADMIN);
  var made = DB.vp_venues.filter(function (v) { return v.name === 'The Weekly Tavern'; })[0];
  check('venue-shell: 200 and the pub is made', sh.status === 200 && sh.body.ok === true && !!made, sh);
  check('...with weekly_limit_off true (a host pays by the team, not the night)', made && made.weekly_limit_off === true, made);
  check('...and nowhere else in the Worker does a host-plan route set weekly_limit_off (the HQ switch stays the only other writer)',
    (SRC.match(/weekly_limit_off: true/g) || []).length === 1);

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
