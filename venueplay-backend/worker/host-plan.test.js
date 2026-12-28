/* THE HOST PLAN, RUN AND NOT WORD-SEARCHED (INBOX 854, migration 235; host-launch-readiness-30nov.md jobs 1, 2, 5).

   A trivia host pays $2.50 a team a month for the venues it runs that are NOT on venueplay; HQ bills hosts BY HAND to
   start with (Dean, 27 Nov 2026, A233). Runs the REAL billing Worker (tools/rig-billing-worker.js: a fake PostgREST that
   honours offset then limit) through its REAL router, plus migration 235 as text:

     1. SWITCH OFF (VPH_HOST_PLAN not set, which is live today): every host plan route answers exactly what an unknown
        route answers, and reads or writes NOTHING, for a host, an HQ owner and nobody at all
     2. the migration: four new tables, service role only (RLS on, no policy, revoked from browser roles), manual billing
        only, the TEST guard identical to guard.sql, no existing table altered, no Stripe
     3. switch ON, the host side: a host sees only their OWN account; another host's link id matches nothing; games,
        nights and team counts are checked; a team count UP applies now and DOWN waits for the next bill; a venue login
        (staff, no host account) is refused; a failed read is a 503, never "no host account"
     4. switch ON, HQ: owner/accounts only (a 'staff' admin is refused); a venue with its own venueplay account or group is
        never linked (never charge twice for one venue night); one active host per venue; a bill needs the host's plan_on;
        the bill is for the month AHEAD (Dean, 30 Nov 2026): active venues at the count asked for (a waiting decrease is
        the month ahead's), the amount must be the server's own, cannot be recorded twice for a period, applies the
        waiting decreases it billed at; nothing anywhere in the host plan calls Stripe
     5. scoped: every read or write of the four tables in the Worker is inside a vph function

   Run from the repo root:  jsc venueplay-backend/worker/host-plan.test.js */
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
  /* When the plan started (13 Dec 2026, the free month): every host switched on started on 1 Sep 2026, so its bill day is the
     1st and its free month (to 1 Oct) is long over: the calendar-month bills below are its bills. */
  DB.vp_host_accounts.forEach(function (h) { if (h.plan_on === true) DB.vp_host_events.push({ id: 'plan-on-' + h.id, host_id: h.id, action: 'host_manual_billing', detail: { from: false, to: true, status: 'active' }, at: '2026-08-31T14:30:00Z' }); });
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
function ev(action) { return DB.vp_host_events.filter(function (e) { return e.action === action; }); }

var ROUTES = ['/host-plan/me', '/host-plan/venue-save', '/host-plan/brand-save', '/admin/host-plan/list', '/admin/host-plan/host-save',
  '/admin/host-plan/venue-link', '/admin/host-plan/venue-end', '/admin/host-plan/bill-preview', '/admin/host-plan/bill-record', '/admin/host-plan/bill-status'];

(async function () {
  section('1. SWITCH OFF: nothing changes for anyone');
  world();
  var unknown = await call('/no-such-route-at-all', {}, ADMIN);
  check('an unknown route answers 404 not found (the baseline)', unknown.status === 404 && unknown.body.error === 'not found', unknown);
  for (var i = 0; i < ROUTES.length; i++) {
    var who = [HOSTA, ADMIN, null];
    for (var w = 0; w < who.length; w++) {
      LOG = [];
      var r = await call(ROUTES[i], { link_id: LA1, host_id: HA, venue_id: V3, games: ['trivia'], team_count: 3, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 1 }, who[w]);
      check('OFF ' + ROUTES[i] + ' as ' + (who[w] === HOSTA ? 'a host' : who[w] === ADMIN ? 'HQ owner' : 'nobody') + ': the unknown-route answer, and no request at all',
        r.status === 404 && r.raw === unknown.raw && LOG.length === 0, [r, LOG.length]);
    }
  }
  check('OFF: the host plan tables were never touched', DB.vp_host_venues[0].team_count === 12 && DB.vp_host_events.filter(function (e) { return e.id.indexOf('plan-on-') !== 0; }).length === 0 && DB.vp_host_bills.length === 0);
  ENV.VPH_HOST_PLAN = 'yes';
  LOG = [];
  var almost = await call('/host-plan/me', {}, HOSTA);
  check('only the exact value 1 switches it on ("yes" is still off)', almost.status === 404 && LOG.length === 0, almost);
  delete ENV.VPH_HOST_PLAN;
  LOG = [];
  var acct = await call('/account/my-venues', {}, VENUELOGIN);
  check('OFF: an existing venue route reads no host plan table', acct.status === 200 && hostTableCalls().length === 0, [acct.status, hostTableCalls()]);

  section('2. MIGRATION 235: four new tables, service role only, manual billing only');
  var body = SQL.replace(/--[^\n]*/g, '');
  HOST_TABLES.forEach(function (t) {
    check('235 creates ' + t, new RegExp('create table if not exists public\\.' + t + ' \\(').test(body));
  });
  check('235 enables row level security on all four, in one loop', /foreach t in array array\['vp_host_accounts', 'vp_host_venues', 'vp_host_bills', 'vp_host_events'\] loop/.test(body)
    && /execute format\('alter table public\.%I enable row level security', t\);/.test(body));
  check('235 revokes all four from public, anon and authenticated', /execute format\('revoke all on public\.%I from public, anon, authenticated', t\);/.test(body));
  check('235 grants the four to service_role and nobody else', /execute format\('grant select, insert, update, delete on public\.%I to service_role', t\);/.test(body)
    && !/grant[^;]*\bto\s+(anon|authenticated|public)\b/i.test(body));
  check('235 refuses if a browser role can still reach a table', /has_table_privilege\('anon', \('public\.' \|\| t\)::regclass/.test(body) && /REFUSED: a browser role can still reach %/.test(body));
  check('235 creates no row level security policy', !/create\s+policy/i.test(body) && /REFUSED: % has a row level security policy/.test(body));
  check('235 alters no existing table (only its own four)', (body.match(/alter table public\.([a-z_]+)/g) || []).every(function (a) { return /vp_host_(accounts|venues|bills|events)$/.test(a); }), body.match(/alter table public\.([a-z_]+)/g));
  check('235 adds no column to an existing table', !/add\s+column/i.test(body));
  check('235 allows ONLY manual billing (the database refuses any other mode)', /and billing_mode = 'manual'/.test(body) && /and method = 'manual'/.test(body));
  check('235: the host plan is OFF per host by default', /plan_on\s+boolean not null default false/.test(body));
  check('235: one active host per venue', /create unique index if not exists vp_host_venues_one_active_per_venue on public\.vp_host_venues \(venue_id\) where status = 'active';/.test(body));
  check('235: one live bill per host per period', /create unique index if not exists vp_host_bills_one_per_period on public\.vp_host_bills \(host_id, period_start\) where status <> 'void';/.test(body));
  check('235: games are trivia and musical only', /games <@ array\['trivia', 'musical'\]::text\[\]/.test(body));
  check('235: the audit trail is append only', /create trigger vp_host_events_append_only before update or delete on public\.vp_host_events/.test(body) && /raise exception 'vp_host_events is append only'/.test(body));
  check('235: the trigger function is not callable by a browser role', /revoke all on function public\.vp_host_events_append_only\(\) from public, anon, authenticated;/.test(body));
  check('235 names no player table and no Stripe', !/vp_players|vp_captures|vp_members|stripe/i.test(body));
  var gb = function (t) { var mm = /-- VP-STAGING-GUARD-BEGIN\n[\s\S]*?-- VP-STAGING-GUARD-END/.exec(t); return mm ? mm[0] : ''; };
  check('235 carries the TEST guard, identical to tools/staging/guard.sql', gb(SQL) !== '' && gb(SQL) === gb(GUARD));
  // NO row probe (review 3 Dec, M1): release step 0 (tools/check-migrations-live.py) passes a live-probe only on HTTP 200
  // with at least one row, and vp_host_accounts is empty until the host night, which is after the push. A probe here would
  // hold step 0 red after a correct paste. The four tables are asked for by name, which proves 235 ran.
  // M2 rides on the same check (so the suite count stays): the 3 s lock limit is the first statement of the one block,
  // because the foreign keys lock auth.users and vp_venues and a queued 235 would queue every sign-in behind it.
  check('235 has a read-back and a rollback, no row probe (an empty table would hold release step 0 red), and a 3 s lock limit first', !/^\s*--\s*live-probe:/mi.test(SQL) && /-- Read back/.test(SQL) && /-- ROLLBACK/.test(SQL) && /do \$m235\$\ndeclare t text;\nbegin\n  perform set_config\('lock_timeout', '3s', true\);/.test(SQL));

  section('3. SWITCH ON: the host side');
  world(); ENV.VPH_HOST_PLAN = '1';
  var me = await call('/host-plan/me', {}, HOSTA);
  check('a host sees their own account and venue', me.status === 200 && me.body.host.trading_name === 'Quiz Co A' && me.body.venues.length === 1 && me.body.venues[0].venue_id === V1 && me.body.total_teams === 12, me);
  check('...and nothing of the other host', JSON.stringify(me.body).indexOf('Quiz Co B') < 0 && JSON.stringify(me.body).indexOf(V2) < 0);
  check('...and no other account\'s billing fields', JSON.stringify(me.body).indexOf('founding') < 0 && JSON.stringify(me.body).indexOf('billing_mode') < 0);
  var vl = await call('/host-plan/me', {}, VENUELOGIN);
  check('a venue owner login (no host account) is refused', vl.status === 403 && /no host account/.test(vl.body.error), vl);
  var nob = await call('/host-plan/me', {}, null);
  check('no sign-in is refused', nob.status === 401, nob);
  DOWN.vp_host_accounts = true;
  var dn = await call('/host-plan/me', {}, HOSTA);
  check('a failed read of the host account is a 503 (fails closed), never "no host account"', dn.status === 503, dn);
  DOWN = {};
  var cross = await call('/host-plan/venue-save', { link_id: LB1, team_count: 50 }, HOSTA);
  check('host A cannot change host B\'s venue by its id', cross.status === 404 && DB.vp_host_venues[1].team_count === 8, cross);
  var up = await call('/host-plan/venue-save', { link_id: LA1, team_count: 15 }, HOSTA);
  check('team count UP applies now', up.status === 200 && DB.vp_host_venues[0].team_count === 15 && DB.vp_host_venues[0].pending_team_count === null, [up, DB.vp_host_venues[0]]);
  var down = await call('/host-plan/venue-save', { link_id: LA1, team_count: 10 }, HOSTA);
  check('team count DOWN waits for the next bill', down.status === 200 && DB.vp_host_venues[0].team_count === 15 && DB.vp_host_venues[0].pending_team_count === 10, [down, DB.vp_host_venues[0]]);
  var same = await call('/host-plan/venue-save', { link_id: LA1, team_count: 15 }, HOSTA);
  check('setting it back to the current count clears the waiting decrease', same.status === 200 && DB.vp_host_venues[0].pending_team_count === null, DB.vp_host_venues[0]);
  var zero = await call('/host-plan/venue-save', { link_id: LA1, team_count: 0 }, HOSTA);
  var big = await call('/host-plan/venue-save', { link_id: LA1, team_count: 501 }, HOSTA);
  var frac = await call('/host-plan/venue-save', { link_id: LA1, team_count: 2.5 }, HOSTA);
  check('team counts of 0, 501 and 2.5 are refused and change nothing', zero.status === 400 && big.status === 400 && frac.status === 400 && DB.vp_host_venues[0].team_count === 15);
  var bingo = await call('/host-plan/venue-save', { link_id: LA1, games: ['bingo'], nights: [] }, HOSTA);
  check('a host cannot pick bingo (trivia and musical only)', bingo.status === 400 && DB.vp_host_venues[0].games.join() === 'trivia', bingo);
  var g2 = await call('/host-plan/venue-save', { link_id: LA1, games: ['trivia', 'musical'], nights: [{ day: 'wed', time: '19:00', game: 'trivia' }, { day: 'fri', time: '20:30', game: 'musical' }] }, HOSTA);
  check('games and nights save together', g2.status === 200 && DB.vp_host_venues[0].games.join() === 'trivia,musical' && DB.vp_host_venues[0].nights.length === 2, g2);
  var badn = await call('/host-plan/venue-save', { link_id: LA1, nights: [{ day: 'wed', time: '25:00', game: 'trivia' }] }, HOSTA);
  check('a night at 25:00 is refused', badn.status === 400, badn);
  var drop = await call('/host-plan/venue-save', { link_id: LA1, games: ['trivia'] }, HOSTA);
  check('dropping a game that still has a night is refused (no orphan nights)', drop.status === 400 && DB.vp_host_venues[0].games.length === 2, drop);
  check('each host save is audited with the before', ev('host_venue_saved').length === 4 && ev('host_venue_saved')[0].detail.before.team_count === 12, ev('host_venue_saved'));
  var br = await call('/host-plan/brand-save', { name: '  Quiz <b>Co</b> A  ' }, HOSTA);
  check('a host saves their OWN Hosted by name (cleaned)', br.status === 200 && DB.vp_host_brands.length === 1 && DB.vp_host_brands[0].auth_user_id === HOSTA && DB.vp_host_brands[0].name === 'Quiz bCo/b A', [br, DB.vp_host_brands]);
  var brv = await call('/host-plan/brand-save', { name: 'Hijack' }, VENUELOGIN);
  check('a venue login cannot write a Hosted by card here', brv.status === 403 && DB.vp_host_brands.length === 1);
  DB.vp_host_accounts[0].status = 'paused';
  var pz = await call('/host-plan/venue-save', { link_id: LA1, team_count: 40 }, HOSTA);
  var pzb = await call('/host-plan/brand-save', { name: 'Paused Name' }, HOSTA);
  var pzm = await call('/host-plan/me', {}, HOSTA);
  check('a paused host can look but not change team counts or the TV name', pz.status === 403 && pzb.status === 403 && pzm.status === 200 && DB.vp_host_venues[0].team_count === 15 && DB.vp_host_brands[0].name === 'Quiz bCo/b A', [pz, pzb]);
  DB.vp_host_accounts[0].status = 'active';
  DB.vp_host_accounts[1].status = 'ended';
  var ended = await call('/host-plan/me', {}, HOSTB);
  check('an ended host account is refused', ended.status === 403, ended);

  section('4. SWITCH ON: HQ');
  world(); ENV.VPH_HOST_PLAN = '1';
  var st = await call('/admin/host-plan/list', {}, STAFFADM);
  check('a Gflam staff admin (not owner or accounts) is refused', st.status === 403, st);
  var hostCall = await call('/admin/host-plan/list', {}, HOSTA);
  check('a host is refused on HQ routes', hostCall.status === 403, hostCall);
  var lst = await call('/admin/host-plan/list', {}, ACCTS);
  check('accounts sees every host with venues and teams', lst.status === 200 && lst.body.hosts.length === 2 && lst.body.hosts[0].total_teams === 12 && lst.body.rate_cents === 250, lst);
  var lp = await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: VPAY, games: ['trivia'], team_count: 5 }, ADMIN);
  check('a venue with its own venueplay account is NEVER linked (never charge twice)', lp.status === 409 && DB.vp_host_venues.length === 2, lp);
  var lg = await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: VGRP, games: ['trivia'], team_count: 5 }, ADMIN);
  check('a venue in a group is never linked', lg.status === 409 && DB.vp_host_venues.length === 2, lg);
  var l2 = await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V2, games: ['trivia'], team_count: 5 }, ADMIN);
  check('a venue that already has an active host is not linked twice', l2.status === 409 && DB.vp_host_venues.length === 2, l2);
  var l3 = await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6, nights: [{ day: 'thu', time: '19:30', game: 'trivia' }] }, ADMIN);
  check('a shell venue is linked', l3.status === 200 && DB.vp_host_venues.length === 3 && DB.vp_host_venues[2].team_count === 6 && ev('host_venue_linked').length === 1, l3);
  var nb = await call('/admin/host-plan/bill-record', { host_id: HB, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 2000 }, ADMIN);
  check('a bill needs the host\'s plan_on (host B is off)', nb.status === 409 && DB.vp_host_bills.length === 0, nb);
  DB.vp_host_venues[0].pending_team_count = 9;
  var pv = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01' }, ADMIN);
  check('the ADVANCE preview bills each active venue at the count asked for: the waiting decrease (9) is the month ahead\'s ($2.50 x 15 teams = $37.50), and writes nothing',
    pv.status === 200 && pv.body.bill_timing === 'advance' && pv.body.teams === 15 && pv.body.total_cents === 3750 && pv.body.venues.length === 2 && pv.body.part_month.length === 0 && DB.vp_host_bills.length === 0, pv);
  var bdate = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-31', period_end: '2026-12-01', amount_cents: 4500 }, ADMIN);
  check('a period that ends before it starts is refused', bdate.status === 400 && DB.vp_host_bills.length === 0, bdate);
  var bamt = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: '4500' }, ADMIN);
  check('an amount that is not whole cents is refused', bamt.status === 400 && DB.vp_host_bills.length === 0, bamt);
  stripeCalls.length = 0; LOG = [];
  var rec = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3750, reference: 'INV-0001' }, ACCTS);
  check('HQ records the hand bill for the month ahead: teams and venues snapshot from the server, method manual',
    rec.status === 200 && DB.vp_host_bills.length === 1 && DB.vp_host_bills[0].teams === 15 && DB.vp_host_bills[0].method === 'manual' && DB.vp_host_bills[0].venues.length === 2 && DB.vp_host_bills[0].amount_cents === 3750, rec);
  check('...and the waiting decrease it billed at is applied with it', DB.vp_host_venues[0].team_count === 9 && DB.vp_host_venues[0].pending_team_count === null, DB.vp_host_venues[0]);
  check('...and nothing went to Stripe', stripeCalls.length === 0 && !LOG.some(function (l) { return /stripe/.test(l.url); }), stripeCalls);
  var twice = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3750 }, ADMIN);
  check('the same period cannot be billed twice', twice.status === 409 && DB.vp_host_bills.length === 1, twice);
  var bid = DB.vp_host_bills[0].id;
  var paid = await call('/admin/host-plan/bill-status', { bill_id: bid, status: 'paid' }, ADMIN);
  var back = await call('/admin/host-plan/bill-status', { bill_id: bid, status: 'invoiced' }, ADMIN);
  check('a bill moves to paid, and never back from paid to invoiced', paid.status === 200 && DB.vp_host_bills[0].status === 'paid' && back.status === 409 && DB.vp_host_bills[0].status === 'paid', [paid, back]);
  var vd = await call('/admin/host-plan/bill-status', { bill_id: bid, status: 'void', reason: 'invoice sent to the wrong host' }, ADMIN);
  var again = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3750 }, ADMIN);
  check('a void bill can be re-recorded', vd.status === 200 && again.status === 200 && DB.vp_host_bills.length === 2, [vd, again]);
  var odd = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-15', period_end: '2027-01-15', amount_cents: 3750 }, ADMIN);
  check('a period that is not a bill period (15 Dec to 15 Jan for a host whose bill day is the 1st) is refused, nothing recorded (review 30 Nov, M3; 13 Dec: bill day to bill day)', odd.status === 400 && /A bill runs from one bill day to the next \(the 1st of each month\)/.test(odd.body.error) && DB.vp_host_bills.length === 2, odd);
  // An older live bill of another shape (made by hand before the 1st-to-the-1st rule) still blocks any month it touches:
  // 13 Dec 2026, the next bill now starts the day it ends (15 to 31 January), so January is not the bill that can be made.
  DB.vp_host_bills.push({ id: 'b-old-shape', host_id: HA, period_start: '2026-12-15', period_end: '2027-01-15', status: 'recorded', amount_cents: 1, teams: 1, venues: [] });
  onDay('2026-12-20');
  var ovp = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01' }, ADMIN);
  var ov = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01', amount_cents: ovp.body.total_cents }, ADMIN);
  check('a period that overlaps a live bill is refused (no day billed twice): the next bill starts where it ends, 15 to 31 January', ov.status === 409 && ovp.status === 409 && /bill that can be made for Quiz Co A is 15 to 31 January 2027 \(2027-01-15 to 2027-02-01\)/.test(ov.body.error) && DB.vp_host_bills.length === 3, ov);
  DB.vp_host_bills.pop();
  var adj = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01', amount_cents: 3750 }, ADMIN);
  check('the next period, starting the day the last one ends, is fine', adj.status === 200 && DB.vp_host_bills.length === 3, adj);
  DB.vp_host_venues[0].pending_team_count = 5;
  BEFORE_PATCH = function () { DB.vp_host_venues[0].team_count = 20; DB.vp_host_venues[0].pending_team_count = null; };
  onDay('2027-01-20');
  var race = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01', amount_cents: 2750 }, ADMIN);
  check('a host who raised the count while the bill was recorded keeps the raise (the decrease is not forced over it)',
    race.status === 200 && DB.vp_host_venues[0].team_count === 20 && race.body.decreases_not_applied.length === 1 && race.body.decreases_applied.length === 0, [race, DB.vp_host_venues[0]]);
  DB.vp_venues[0].founding_id = 'f-new';
  onDay('2027-02-20');
  var gone = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-03-01', period_end: '2027-04-01', amount_cents: 4000 }, ADMIN);
  var gonep = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-03-01', period_end: '2027-04-01' }, ADMIN);
  check('a linked venue that took its own venueplay account since is never billed to the host too', gone.status === 409 && gonep.status === 409 && DB.vp_host_bills.length === 4 && /Shell Tavern One/.test(gone.body.error), gone);
  DB.vp_venues[0].founding_id = null;
  var endh = await call('/admin/host-plan/host-save', { id: HA, status: 'ended' }, ADMIN);
  check('a host with active venues cannot be ended', endh.status === 409 && DB.vp_host_accounts[0].status === 'active', endh);
  var ve = await call('/admin/host-plan/venue-end', { link_id: LA1, reason: 'left' }, ADMIN);
  check('HQ ends a venue link: the venue is free of the host the same day', ve.status === 200 && DB.vp_host_venues[0].status === 'ended' && !!DB.vp_host_venues[0].ended_at, ve);
  var nh = await call('/admin/host-plan/host-save', { auth_user_id: NOBODY, trading_name: 'New Quiz' }, ADMIN);
  check('HQ makes a host account for an existing login: pending, plan OFF', nh.status === 200 && DB.vp_host_accounts.length === 3 && DB.vp_host_accounts[2].plan_on === false && DB.vp_host_accounts[2].status === 'pending', nh);
  var nh2 = await call('/admin/host-plan/host-save', { auth_user_id: NOBODY, trading_name: 'New Quiz again' }, ADMIN);
  check('one host account per login', nh2.status === 409 && DB.vp_host_accounts.length === 3, nh2);
  var longn = new Array(1990).join('x');
  var ln = await call('/admin/host-plan/host-save', { id: DB.vp_host_accounts[2].id, notes: longn }, ADMIN);
  var ln2 = await call('/admin/host-plan/host-save', { id: DB.vp_host_accounts[2].id, notes: longn + 'y' }, ADMIN);
  var lev = ev('host_saved');
  check('long HQ notes go in the audit by length only, so the row stays under the 4,000 character check',
    ln.status === 200 && ln2.status === 200 && lev.length === 2 && JSON.stringify(lev[1].detail).length < 4000 && lev[1].detail.change.notes_chars === 1990 && lev[1].detail.before.notes_chars === 1989, lev[1] && JSON.stringify(lev[1].detail).length);
  DB.vp_venues[2].closed_at = '2026-11-20T00:00:00Z';
  DB.vp_host_venues = DB.vp_host_venues.filter(function (l) { return l.venue_id !== V3; });
  var cl = await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 4 }, ADMIN);
  check('a closed venue is not linked', cl.status === 409 && /closed/.test(cl.body.error), cl);
  DB.vp_venues[2].closed_at = null;
  FK409 = 'vp_host_venues';
  var fk = await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 4 }, ADMIN);
  check('a missing linked row (409 foreign key) is not reported as "already has a host"', fk.status !== 200 && !/already has a host/.test(String(fk.body.error)), fk);
  FK409 = null;
  var ghost = await call('/admin/host-plan/host-save', { auth_user_id: U(999), trading_name: 'Ghost' }, ADMIN);
  check('a login that does not exist gets no host account', ghost.status === 404 && DB.vp_host_accounts.length === 3, ghost);
  check('every HQ change is audited, with who did it', ev('host_venue_linked')[0].actor === ADMIN && ev('host_bill_recorded').length === 4 && ev('host_venue_ended').length === 1 && ev('host_created').length === 1);

  section('5. SCOPED: the host plan tables are read and written only inside the host plan code');
  var fnRx = /\n(?:async )?function ([A-Za-z0-9_]+)\s*\(/g, starts = [], mm;
  while ((mm = fnRx.exec(SRC))) starts.push({ name: mm[1], at: mm.index });
  function owner(at) { var o = null; for (var k = 0; k < starts.length; k++) { if (starts[k].at < at) o = starts[k].name; else break; } return o; }
  var outside = [];
  /* 20 Dec 2026 (Release 12, r13/host-login-takeover-20dec, a live security fix): the billing Worker's Edit mobile route asks
     vpbIsHostPlanLogin whether a login is a host plan's (its own account or its team) and refuses it. That is a READ, by
     name, of the host tables outside vph*; it is the one allowed, and it may never write (no POST, PATCH or DELETE in it). */
  var READ_ONLY_OUTSIDE = { vpbIsHostPlanLogin: 1 };
  HOST_TABLES.forEach(function (t) { var rx = new RegExp("'" + t + "'", 'g'), x; while ((x = rx.exec(SRC))) { var f = owner(x.index); if (!f || (f.indexOf('vph') !== 0 && !READ_ONLY_OUTSIDE[f])) outside.push(t + ' in ' + f); } });
  check('the four tables are named only inside vph* functions (and one read-only guard)', outside.length === 0, outside);
  var roSrc = Object.keys(READ_ONLY_OUTSIDE).map(function (n) { var s0 = starts.filter(function (z) { return z.name === n; })[0]; if (!s0) return ''; var nx = starts.filter(function (z) { return z.at > s0.at; })[0]; return SRC.slice(s0.at, nx ? nx.at : SRC.length); }).join('\n');
  check('the read-only guard outside vph* exists and never writes', roSrc.length > 200 && !/method\s*:\s*['"`](POST|PATCH|DELETE|PUT)|sbPatch|sbPost|vph(Event)?Write|vpa(Patch|Insert|Post)/i.test(roSrc), roSrc.length);
  var vphSrc = starts.filter(function (s) { return s.name.indexOf('vph') === 0; }).map(function (s) { var nx = starts.filter(function (z) { return z.at > s.at; })[0]; return SRC.slice(s.at, nx ? nx.at : SRC.length); }).join('\n');
  /* Since 11 Dec 2026 (migration 263, builds/host-card-billing-11dec.md) the host's CARD is charged like a venue's, and
     that code is the vphCard* functions only (behind VPH_HOST_CARD). Every other host plan function still never names
     Stripe, and the card ones reach it only through the billing Worker's own vpbStripeGet / vpbStripePost. */
  var vphNoCard = starts.filter(function (s) { return s.name.indexOf('vph') === 0 && s.name.indexOf('vphCard') !== 0; }).map(function (s) { var nx = starts.filter(function (z) { return z.at > s.at; })[0]; return SRC.slice(s.at, nx ? nx.at : SRC.length); }).join('\n');
  var vphCardSrc = starts.filter(function (s) { return s.name.indexOf('vphCard') === 0; }).map(function (s) { var nx = starts.filter(function (z) { return z.at > s.at; })[0]; return SRC.slice(s.at, nx ? nx.at : SRC.length); }).join('\n');
  var strip = function (t) { return t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, ''); };
  /* 19 Dec 2026 (Release 12, r12/host-nudges-18dec): the charge heads-up sweep reads the host's stripe_customer_id COLUMN to
     skip a host the card charge would hold; a column name is not a call. It is the one word taken out before the test. */
  check('no host plan function calls Stripe (the card functions apart)', vphNoCard.length > 5000 && !/stripe/i.test(strip(vphNoCard).replace(/\bstripe_customer_id\b/g, '')), vphNoCard.length);
  check('the card functions reach Stripe only through vpbStripeGet / vpbStripePost', vphCardSrc.length > 3000 && /vpbStripePost\(/.test(vphCardSrc) && !/api\.stripe\.com/.test(strip(vphCardSrc)) && !/STRIPE_SECRET_KEY/.test(strip(vphCardSrc)), vphCardSrc.length);
  check('the switch is the exact value 1 of VPH_HOST_PLAN', /function vphOn\(env\) \{ return !!\(env && String\(env\.VPH_HOST_PLAN \|\| ''\) === '1'\); \}/.test(SRC));
  check('the route answers the unknown-route 404 first when off, before anything is read', /async function vphRoute\(request, env, json, path\) \{\n  \/\/ OFF: exactly the unknown-route answer, before anything is read\.\n  if \(!vphOn\(env\) \|\| request\.method !== 'POST'\) return json\(\{ error: 'not found' \}, 404\);/.test(SRC));

  section('6. THE HOST PAGE (venueplay/app/host-plan.html): the host\'s own routes only, nothing the venue pages send');
  var PAGE = readFile('venueplay/app/host-plan.html');
  var posts = (PAGE.match(/api\("([^"]+)"/g) || []).map(function (x) { return x.slice(5, -1); });
  check('the page calls only /host-plan/ routes (13 Dec 2026: + pub-login, the pub\'s own login, and card-link, the host\'s own card, migration 263; 12 Dec: + venue-find, venue-add and pub-new, the host\'s own Add a venue; 11 Dec: + venue-remove and the three team-* routes)', posts.length === 14 && posts.indexOf('/host-plan/card-link') >= 0 && posts.every(function (x) { return x.indexOf('/host-plan/') === 0; })
    && ['/host-plan/pub-login', '/host-plan/venue-find', '/host-plan/venue-add', '/host-plan/pub-new', '/host-plan/venue-remove', '/host-plan/team-add', '/host-plan/team-save', '/host-plan/team-remove'].every(function (x) { return posts.indexOf(x) >= 0; }) && posts.indexOf('/host-plan/not-our-host') < 0, posts);
  check('the page never names an HQ route or a venue header', PAGE.indexOf('/admin/') < 0 && PAGE.indexOf('X-VP-Venue') < 0 && PAGE.indexOf('vpImpersonate') < 0);
  check('the page writes no HTML from data (textContent only)', !/innerHTML|insertAdjacentHTML|document\.write/.test(PAGE));
  check('the page is kept out of search', /<meta name="robots" content="noindex, nofollow">/.test(PAGE));
  check('a 404 (switch off) reads "not available yet", never an error', /\(j\._status === 404\) \? "The host plan is not available yet\."/.test(PAGE));

  /* 7. THE HOST'S OWN TERMS RECORD ON THE HOST PAGE (Jobs row 656 slice, INBOX 1090 (3), 3 Dec 2026;
     builds/row-host-terms-record-3dec.md). A host HQ added never saw the Terms and nothing recorded any host's agreement.
     Now the host page shows one line and tells /host-plan/me so (terms_shown); the Worker writes ONE host_terms_accepted
     row (vphEventWrite, read back) the first time, never a second; the console's {} ask never records; a failed write
     or read never stops the page and is logged; HQ's list carries the earliest record per host. */
  section('7. The host\'s own Terms record: first host page records once, never blocks, HQ sees it');
  function k7(name) { var m = new RegExp('\\nconst ' + name + " = '([^']*)';").exec(SRC); return m ? m[1] : null; }
  var EFF7 = k7('VPA_TERMS_EFFECTIVE'), VER7 = k7('VPH_TERMS_VERSION'), PW7 = k7('VPH_TERMS_PAGE_WORDS'), SW7 = k7('VPH_TERMS_SIGNUP_WORDS');
  function terms7() { return DB.vp_host_events.filter(function (e) { return e.action === 'host_terms_accepted'; }); }
  var ERR7 = [], err7Was = console.error; console.error = function () { ERR7.push([].slice.call(arguments).join(' ')); };
  try {
    world(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_accounts[0].src = 'hq';
    var ask7 = await call('/host-plan/me', {}, HOSTA);
    check('the console\'s "is this a host?" ask ({}) never records', ask7.status === 200 && terms7().length === 0, terms7());
    var me7 = await call('/host-plan/me', { terms_shown: true }, HOSTA);
    var t7 = terms7(), d7 = t7[0] && t7[0].detail;
    check('an HQ-added host\'s first host page (terms_shown) records exactly ONE host_terms_accepted row, and the page loads as before',
      me7.status === 200 && me7.body.host.trading_name === 'Quiz Co A' && me7.body.venues.length === 1 && t7.length === 1 && t7[0].host_id === HA && t7[0].actor === HOSTA && t7[0].venue_id === null, [me7, t7]);
    check('the record: source hq_added, where host_page, the Terms effective date and version, the page\'s words, when, the host\'s name',
      !!EFF7 && d7 && d7.source === 'hq_added' && d7.where === 'host_page' && d7.terms_effective === EFF7 && d7.terms_version === VER7 && d7.words === PW7 &&
      /^\d{4}-\d\d-\d\dT/.test(String(d7.accepted_at)) && t7[0].actor_label === 'Ann', t7);
    var me7b = await call('/host-plan/me', { terms_shown: true }, HOSTA);
    check('a second host page load (and every load after a Save) writes NO second record', me7b.status === 200 && terms7().length === 1, terms7());
    var other7 = await call('/host-plan/me', { terms_shown: true }, HOSTB);
    check('another host gets their OWN record (source self_signup when they did not come from HQ)', other7.status === 200 && terms7().length === 2 && terms7()[1].host_id === HB && terms7()[1].detail.source === 'self_signup', terms7());

    world(); ENV.VPH_HOST_PLAN = '1';
    DB.vp_host_events.push({ id: 'e-old', host_id: HA, action: 'host_terms_accepted', detail: { accepted_at: '2026-11-02T01:00:00Z', source: 'self_signup' }, at: '2026-11-02T01:00:00Z' });
    var have7 = await call('/host-plan/me', { terms_shown: true }, HOSTA);
    check('a host with a sign-up record already: the host page reads it and writes nothing', have7.status === 200 && terms7().length === 1, terms7());
    world(); ENV.VPH_HOST_PLAN = '1';
    var pre7 = { id: 'e-pre', host_id: HA, action: 'host_terms_accepted', detail: { accepted_at: '2026-12-05T01:00:00Z', source: 'self_signup', where: 'signup_page', words: 'By starting you agree to the Terms and Conditions and Privacy Policy.' }, at: '2026-12-05T01:00:00Z' };
    DB.vp_host_events.push(pre7); var pre7was = JSON.stringify(pre7);
    var pre7a = await call('/host-plan/me', { terms_shown: true }, HOSTA), pre7b = await call('/host-plan/me', {}, HOSTA);
    check('row 719, an OLD host (signed up before the tick, the old "By starting" words, no ticked): the host page and the console ask load as before, nothing written, the record untouched',
      pre7a.status === 200 && pre7a.body.venues.length === 1 && pre7b.status === 200 && terms7().length === 1 && JSON.stringify(terms7()[0]) === pre7was, [pre7a.status, pre7b.status, terms7()]);

    world(); ENV.VPH_HOST_PLAN = '1'; DB.vp_host_accounts[0].contact_name = 'N'.repeat(100);
    await call('/host-plan/me', { terms_shown: true }, HOSTA);
    check('actor_label is cut to 80 (235\'s actor_label rule), the whole record still written', terms7().length === 1 && terms7()[0].actor_label === 'N'.repeat(80), terms7()[0]);

    world(); ENV.VPH_HOST_PLAN = '1'; ERR7 = []; FAIL['vp_host_events:POST'] = 1;
    var wf7 = await call('/host-plan/me', { terms_shown: true }, HOSTA);
    check('the write fails: the page still loads (200, venues), NO record, and it is LOGGED with the host id (not swallowed)',
      wf7.status === 200 && wf7.body.venues.length === 1 && terms7().length === 0 && ERR7.some(function (l) { return /^\[host-terms\] NOT RECORDED/.test(l) && l.indexOf(HA) >= 0; }), [wf7.status, ERR7]);
    var wf7b = await call('/host-plan/me', { terms_shown: true }, HOSTA);
    check('...and the next host page load records it', wf7b.status === 200 && terms7().length === 1, terms7());

    world(); ENV.VPH_HOST_PLAN = '1'; ERR7 = []; FAIL['vp_host_events:GET'] = 1;
    var rf7 = await call('/host-plan/me', { terms_shown: true }, HOSTA);
    check('the record cannot be READ: nothing is written (a failed read is never "none"), the page loads, it is logged',
      rf7.status === 200 && terms7().length === 0 && ERR7.some(function (l) { return /^\[host-terms\] NOT RECORDED/.test(l); }), [rf7.status, terms7(), ERR7]);

    world(); ENV.VPH_HOST_PLAN = '1';
    DB.vp_host_events.push({ id: 'e-2', host_id: HA, action: 'host_terms_accepted', detail: { accepted_at: '2026-11-05T01:00:00Z', source: 'hq_added' }, at: '2026-11-05T01:00:00Z' });
    DB.vp_host_events.push({ id: 'e-1', host_id: HA, action: 'host_terms_accepted', detail: { accepted_at: '2026-11-03T01:00:00Z', source: 'self_signup' }, at: '2026-11-03T01:00:00Z' });
    DB.vp_host_events.push({ id: 'e-3', host_id: HB, action: 'host_terms_accepted', detail: { accepted_at: '2026-11-04T01:00:00Z', source: 'self_signup', where: 'host_page' }, at: '2026-11-04T01:00:00Z' });
    var hq7w = await call('/admin/host-plan/list', {}, ADMIN);
    var hb7w = (hq7w.body.hosts || []).filter(function (h) { return h.id === HB; })[0];
    check('HQ\'s host list passes WHERE the Terms were recorded (new-04 S2): host_page here, null for an older row without it',
      hq7w.status === 200 && hb7w && hb7w.terms_accepted && hb7w.terms_accepted.where === 'host_page' && hb7w.terms_accepted.source === 'self_signup', hb7w);
    DB.vp_host_events = DB.vp_host_events.filter(function (e) { return e.id !== 'e-3'; });
    var hq7 = await call('/admin/host-plan/list', {}, ADMIN);
    var ha7 = (hq7.body.hosts || []).filter(function (h) { return h.id === HA; })[0], hb7 = (hq7.body.hosts || []).filter(function (h) { return h.id === HB; })[0];
    check('HQ\'s host list: the EARLIEST record per host (two racing rows never change it), null for a host with none',
      hq7.status === 200 && ha7 && ha7.terms_accepted && ha7.terms_accepted.at === '2026-11-03T01:00:00Z' && ha7.terms_accepted.source === 'self_signup' && ha7.terms_accepted.where === null && hb7 && hb7.terms_accepted === null, [ha7, hb7]);
    FAIL['vp_host_events:GET'] = 1;
    var hq7d = await call('/admin/host-plan/list', {}, ADMIN);
    check('the record cannot be read for HQ: the list still loads, with terms_accepted LEFT OUT (never shown as "not on record")',
      hq7d.status === 200 && (hq7d.body.hosts || []).length === 2 && (hq7d.body.hosts || []).every(function (h) { return !('terms_accepted' in h); }), hq7d.body.hosts);
  } finally { console.error = err7Was; }

  /* The words: the record names exactly what each page shows, and the version is the Terms page's own date. */
  function plain7(html) { return String(html).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(); }
  var HP7 = /<p class="note" id="hpTerms"[^>]*>([\s\S]*?)<\/p>/.exec(PAGE);
  var SU7 = readFile('venueplay/host-signup.html'), SL7 = /<label class="st-legal hs-terms" for="hTerms"><input type="checkbox" id="hTerms"[^>]*> <span id="hTermsWords">([\s\S]*?)<\/span><\/label>/.exec(SU7);   // row 719: the tick's label (was the "By starting" line)
  var TP7 = readFile('venueplay/terms.html'), TD7 = /Effective date: (\d+ [A-Za-z]+ \d{4})/.exec(TP7);
  var MON7 = { January: '01', February: '02', March: '03', April: '04', May: '05', June: '06', July: '07', August: '08', September: '09', October: '10', November: '11', December: '12' };
  function iso7(d) { var p = String(d || '').split(' '); return p.length === 3 ? p[2] + '-' + MON7[p[1]] + '-' + ('0' + p[0]).slice(-2) : null; }
  check('the host page shows VPH_TERMS_PAGE_WORDS word for word, with the Terms and Privacy links, and only sends terms_shown while it does',
    !!PW7 && HP7 && plain7(HP7[1]) === PW7 && /href="\/terms"/.test(HP7[1]) && /href="\/privacy"/.test(HP7[1]) &&
    /var ME_ASK = \{ terms_shown: !!document\.getElementById\("hpTerms"\) \};/.test(PAGE) && /api\("\/host-plan\/me", ME_ASK\)/.test(PAGE), HP7 && plain7(HP7[1]));
  check('the sign-up page\'s TICK label is VPH_TERMS_SIGNUP_WORDS word for word, with the Terms and Privacy links (row 719)', !!SW7 && SL7 && plain7(SL7[1]) === SW7 && /href="\/terms"/.test(SL7[1]) && /href="\/privacy"/.test(SL7[1]), SL7 && plain7(SL7[1]));
  check('the version and effective date are the Terms page\'s own (' + (TD7 && TD7[1]) + ')', TD7 && EFF7 === TD7[1] && VER7 === 'terms-' + iso7(TD7[1]), [EFF7, VER7, TD7 && TD7[1]]);
  check('no em dash and lowercase venueplay in the new words', !/\u2014/.test(PW7 + SW7 + (HP7 ? HP7[1] : '')) && !/VenuePlay|Venueplay/.test(PW7 + (HP7 ? HP7[1] : '')));

  /* HQ's card line, the function itself run on the three states (cut from vp-hosts-hq.js). */
  var HQJS7 = readFile('venueplay/app/vp-hosts-hq.js');
  var TL7 = /\n  function termsLine\(h\) \{[\s\S]*?\n  \}\n/.exec(HQJS7);
  /* new-04 (4 Dec): the card also uses the file's own Brisbane-day helper and the where-words table; cut both too. */
  var BT7 = /\n  function brisToday\(now\) \{[^\n]*\n/.exec(HQJS7), TW7 = /\n  var TERMS_WHERE = \{[^\n]*\n/.exec(HQJS7);
  var termsLine7 = null;
  try { termsLine7 = TL7 && BT7 && TW7 ? (new Function('esc', 'MONTHS', BT7[0] + TW7[0] + TL7[0] + ' return termsLine;'))(
    function (x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); },
    ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']) : null; } catch (e) { termsLine7 = null; }
  var l7a = termsLine7 && termsLine7({ terms_accepted: { at: '2026-11-03T01:00:00Z', source: 'hq_added' } }), l7b = termsLine7 && termsLine7({ terms_accepted: null }), l7c = termsLine7 && termsLine7({});
  check('HQ\'s host card: "Terms accepted 3 November 2026", "not on record yet", or "could not check" (a failed read is never "not on record")',
    !!termsLine7 && /data-vph-terms="yes"[^>]*>Terms accepted 3 November 2026 \(added by HQ, on their host page\)/.test(l7a) && /data-vph-terms="none"[^>]*>Terms: not on record yet/.test(l7b) &&
    /data-vph-terms="unknown"[^>]*>Terms: could not check just now/.test(l7c) && /\+ termsLine\(h\) \+/.test(HQJS7), [l7a, l7b, l7c]);
  /* new-04 S1: the BRISBANE day. A sign-up at 09:30 Brisbane on 3 Nov is 23:30 UTC on 2 Nov; 23:59 Brisbane is 13:59 UTC. */
  function tl7(t) { return termsLine7 ? termsLine7({ terms_accepted: t }) : ''; }
  var d7a = tl7({ at: '2026-11-02T23:30:00.000Z', source: 'self_signup', where: 'signup_page' }), d7b = tl7({ at: '2026-11-03T13:59:00Z', source: 'self_signup', where: 'signup_page' }),
    d7c = tl7({ at: '2026-11-03T14:00:00Z', source: 'self_signup', where: 'signup_page' }), d7d = tl7({ at: '2026-11-02 23:30:00.123456+00', source: 'hq_added', where: 'host_page' }),
    d7e = tl7({ at: 'soon', source: 'hq_added', where: 'host_page' }), d7f = tl7({ at: '2026-12-31T22:15:00Z', source: 'self_signup', where: 'host_page' });
  check('HQ\'s host card shows the BRISBANE day: 09:30 Brisbane (23:30 UTC the day before) reads 3 November, 23:59 Brisbane still 3 November, 00:00 Brisbane reads 4 November',
    /Terms accepted 3 November 2026 \(/.test(d7a) && /Terms accepted 3 November 2026 \(/.test(d7b) && /Terms accepted 4 November 2026 \(/.test(d7c), [d7a, d7b, d7c]);
  check('the database\'s own time shape (space, microseconds, +00) reads the Brisbane day too; a time that is not a time says "(no date)"; a New Year\'s Eve UTC time is New Year\'s Day',
    /Terms accepted 3 November 2026 \(added by HQ/.test(d7d) && /Terms accepted \(no date\) \(added by HQ/.test(d7e) && /Terms accepted 1 January 2027 \(/.test(d7f), [d7d, d7e, d7f]);
  /* new-04 S2: the words in brackets say WHERE, from detail.where; an unknown place gets neutral words, never the code. */
  var w7a = tl7({ at: '2026-11-03T01:00:00Z', source: 'self_signup', where: 'signup_page' }), w7b = tl7({ at: '2026-11-03T01:00:00Z', source: 'self_signup', where: 'host_page' }),
    w7c = tl7({ at: '2026-11-03T01:00:00Z', source: 'hq_added', where: 'host_page' }), w7d = tl7({ at: '2026-11-03T01:00:00Z', source: 'self_signup' }),
    w7e = tl7({ at: '2026-11-03T01:00:00Z', source: 'self_signup', where: 'kiosk' }), w7f = tl7({ at: '2026-11-03T01:00:00Z', source: 'robot', where: null }),
    w7g = tl7({ at: '2026-11-03T01:00:00Z', source: 'hq_added', where: 'signup_page' }), w7h = tl7({ at: '2026-11-03T01:00:00Z', source: 'self_signup', where: 'hasOwnProperty' });
  check('the place words: "at sign-up", "on their host page" (a self sign-up recorded on the host page is NOT "their own sign-up"), "added by HQ, on their host page"',
    /3 November 2026 \(at sign-up\)<\/div>$/.test(w7a) && /3 November 2026 \(on their host page\)<\/div>$/.test(w7b) && /3 November 2026 \(added by HQ, on their host page\)<\/div>$/.test(w7c) &&
    !/their own sign-up/.test(w7a + w7b + w7c), [w7a, w7b, w7c]);
  check('an unknown or missing place reads "(where not recorded)", never a code (kiosk, robot, signup_page, host_page, hasOwnProperty) and never a guess',
    [w7d, w7e, w7f, w7h].every(function (l) { return /3 November 2026 \(where not recorded\)<\/div>$/.test(l) && !/kiosk|robot|_page|hasOwnProperty|undefined|null/.test(l); }) &&
    /3 November 2026 \(at sign-up\)<\/div>$/.test(w7g), [w7d, w7e, w7f, w7g, w7h]);
  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
