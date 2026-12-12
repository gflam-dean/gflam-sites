/* HOST PLAN, 11 DEC 2026: SEVERAL HOSTS UNDER ONE HOST COMPANY (Dean: "a host company can have several hosts running
   different venues"; migration 262; builds/host-remove-carryon-team-11dec.md piece 3).

   The owner of a host account adds TEAM HOSTS by mobile on their host page (/host-plan/team-add, -save, -remove). Each
   signs in with a text code, gets a role 'host' staff row at each venue the owner picks (only where they had none; only
   those are ever removed), and sees only those venues. The bill stays the company's: a team host cannot see the bills or
   change a team count, or take a venue off, unless the owner ticks it; never the TV name, logo or the team. A venue coming
   off the plan takes the team's access there too. Nothing is texted to them. Before migration 262 runs: nobody is on a
   team and every answer is as before. Migration 262 itself: one new table, service role only, the TEST guard.

   The REAL billing Worker (tools/rig-billing-worker.js) through its REAL router. Red on 4fde43e38, green after.
   Run from the repo root:  jsc venueplay-backend/worker/host-team-11dec.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }

URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
var seed = 7; globalThis.crypto = { getRandomValues: function (b) { for (var i = 0; i < b.length; i++) { seed = (seed * 131 + 17) % 251; b[i] = seed; } return b; } };

load('tools/rig-billing-worker.js');
vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };
var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var HQSRC = readFile('venueplay/app/vp-hosts-hq.js');

var HOST_TABLES = ['vp_host_accounts', 'vp_host_venues', 'vp_host_bills', 'vp_host_events', 'vp_host_team'];
var NO262 = false;
var LOG = [];
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  LOG.push({ url: u, method: method, body: opts && opts.body });
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u), t = m && m[1];
  if (/\/auth\/v1\/admin\/users\?/.test(u) && /[?&]page=([2-9]|\d\d)/.test(u)) return RS(200, { users: [] });   // the last page is an empty one
  if (t === 'vp_host_team' && NO262) return RS(404, { code: 'PGRST205', message: 'Could not find the table public.vp_host_team' });
  if (t === 'vp_host_team' && method === 'POST') {
    var nt = JSON.parse(opts.body);
    if (tbl(t).some(function (r) { return r.auth_user_id === nt.auth_user_id; })) return RS(409, { code: '23505', message: 'duplicate key value violates unique constraint "vp_host_team_one_per_login"' });
  }
  if (t && (HOST_TABLES.indexOf(t) >= 0 || t === 'vp_venues') && method === 'PATCH' && /return=representation/.test(((opts && opts.headers) || {}).Prefer || '')) {
    var q = parseQ(m[2]), o2 = JSON.parse(opts.body), hit = tbl(t).filter(function (r) { return match(r, q); });
    hit.forEach(function (r) { for (var k in o2) r[k] = o2[k]; });
    return RS(200, JSON.parse(JSON.stringify(hit)));
  }
  if (t && HOST_TABLES.indexOf(t) >= 0 && method === 'GET') return rigFetch(url, opts).then(function (r) { return r.json().then(function (b) { return RS(r.status, JSON.parse(JSON.stringify(b))); }); });
  return rigFetch(url, opts);
};

var SQL = readFile('venueplay-backend/supabase/venueplay-262-host-team.sql');
var GUARD = readFile('tools/staging/guard.sql');
var PAGE = readFile('venueplay/app/host-plan.html');
function U(n) { return '38000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(1), HOSTA = U(10), HOSTB = U(11), MATE = U(12), OTHERMGR = U(13);
var V1 = U(101), V2 = U(102), V3 = U(103), VB = U(104);
var HA = U(201), HB = U(202), LA1 = U(301), LA2 = U(302), LA3 = U(303), LB1 = U(304);
var MATE_MOBILE = '0491 570 555';
function world() {
  Date.now = (function (t) { return function () { return t; }; })(Date.parse('2026-12-11T02:00:00Z'));
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; LOG = []; NO262 = false;
  ENV.VPH_HOST_PLAN = '1';
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }];
  DB.auth = [{ id: HOSTA, phone: '61491570001' }, { id: HOSTB, phone: '61491570002' }, { id: OTHERMGR, phone: '61491570013', email: 'mgr@three.example' }];
  DB.vp_venues = [V1, V2, V3, VB].map(function (id, i) { return { id: id, name: ['Tavern One', 'Hotel Two', 'Arms Three', 'Bee Bar'][i], slug: 's' + i, founding_id: null, group_id: null,
    host_account_id: i === 3 ? HB : HA, status: 'active', max_players: 10, created_at: '2026-11-01T00:00:00Z' }; });
  DB.vp_venue_staff = [{ id: 'a1', venue_id: V1, auth_user_id: HOSTA, role: 'host' }, { id: 'a2', venue_id: V2, auth_user_id: HOSTA, role: 'host' },
    { id: 'a3', venue_id: V3, auth_user_id: HOSTA, role: 'host' }, { id: 'b1', venue_id: VB, auth_user_id: HOSTB, role: 'host' }];
  DB.vp_venue_signing_keys = [V1, V2, V3, VB].map(function (v) { return { venue_id: v, k: 'key' }; });
  DB.vp_host_accounts = [{ id: HA, auth_user_id: HOSTA, trading_name: 'Quiz Co A', contact_name: 'Ann', status: 'active', plan_on: true, billing_mode: 'manual' },
    { id: HB, auth_user_id: HOSTB, trading_name: 'Quiz Co B', contact_name: 'Bob', status: 'active', plan_on: true, billing_mode: 'manual' }];
  DB.vp_host_venues = [[LA1, HA, V1], [LA2, HA, V2], [LA3, HA, V3], [LB1, HB, VB]].map(function (x) { return { id: x[0], host_id: x[1], venue_id: x[2], games: ['trivia'], nights: [],
    team_count: 10, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z', ended_at: null }; });
  DB.vp_host_events = [[LA1, HA, V1], [LA2, HA, V2], [LA3, HA, V3], [LB1, HB, VB]].map(function (x, i) { return { id: 'e' + i, host_id: x[1], venue_id: x[2], action: 'host_venue_linked', detail: { staff_made: true, link_id: x[0] }, at: '2026-11-01T00:00:00Z' }; });
  DB.vp_host_bills = [{ id: 'b1', host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', teams: 30, rate_cents: 250, amount_cents: 7500, status: 'recorded', reference: 'INV-1', venues: [] }];
  DB.vp_host_brands = [{ auth_user_id: HOSTA, name: 'Quiz Co A', logo_url: null }];
  DB.vp_host_team = []; DB.vp_admin_audit = []; DB.vp_sessions = []; DB.vp_help_tickets = [];
}
function req(path, body, headers) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = body === undefined ? '' : JSON.stringify(body);
  return { method: 'POST', url: 'https://venueplay-api.example' + path,
    headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
async function call(path, body, who) {
  var res = await _d.fetch(req(path, body, who ? { Authorization: 'Bearer ' + who } : {}), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {}, raw: res.body };
}
function staff(uid, v) { return DB.vp_venue_staff.filter(function (s) { return s.auth_user_id === uid && s.venue_id === v; }); }
function mate() { return DB.vp_host_team[0]; }
function mateUid() { var u = DB.auth.filter(function (x) { return x.phone === '61491570555'; })[0]; return u && u.id; }
function link(id) { return DB.vp_host_venues.filter(function (l) { return l.id === id; })[0]; }
function texts() { return LOG.filter(function (l) { return /mobilemessage|api\.resend\.com/.test(l.url); }); }

(async function () {
  section('1. Migration 262: one new table, service role only, the TEST guard');
  var body = SQL.replace(/--[^\n]*/g, '');
  var gb = function (t) { var mm = /-- VP-STAGING-GUARD-BEGIN\n[\s\S]*?-- VP-STAGING-GUARD-END/.exec(t); return mm ? mm[0] : ''; };
  check('262 carries the TEST guard, identical to tools/staging/guard.sql', gb(SQL) !== '' && gb(SQL) === gb(GUARD));
  check('262 creates vp_host_team and touches no other table', /create table if not exists public\.vp_host_team \(/.test(body) && (body.match(/alter table public\.([a-z_]+)/g) || []).every(function (a) { return /vp_host_team$/.test(a); }) && !/add\s+column/i.test(body));
  check('262: RLS on, revoked from public/anon/authenticated, granted to service_role only, no policy, refuses if a browser role can reach it',
    /alter table public\.vp_host_team enable row level security;/.test(body) && /revoke all on public\.vp_host_team from public, anon, authenticated;/.test(body)
    && /grant select, insert, update, delete on public\.vp_host_team to service_role;/.test(body) && !/grant[^;]*\bto\s+(anon|authenticated|public)\b/i.test(body)
    && !/create\s+policy/i.test(body) && /REFUSED: a browser role can still reach vp_host_team/.test(body));
  check('262: one login on one team (unique auth_user_id); the owner login rule of 235 is untouched', /create unique index if not exists vp_host_team_one_per_login on public\.vp_host_team \(auth_user_id\);/.test(body) && !/vp_host_accounts_auth_user_id|drop\s+(index|constraint)/i.test(body));
  check('262: permissions are off by default; a read-back, a rollback, a 3 s lock limit first, no row probe',
    /can_see_bills\s+boolean not null default false/.test(body) && /can_remove_venues\s+boolean not null default false/.test(body) && /-- Read back/.test(SQL) && /-- ROLLBACK/.test(SQL)
    && /do \$m262\$\nbegin\n  perform set_config\('lock_timeout', '3s', true\);/.test(SQL) && !/^\s*--\s*live-probe:/mi.test(SQL));
  var cols = []; /create table if not exists public\.vp_host_team \(([\s\S]*?)\n  \);/.exec(SQL)[1].split('\n').forEach(function (l) { var w = /^\s*([a-z_]+)\s+[a-z]/.exec(l); if (w) cols.push(w[1]); });
  var named = []; var rx = /'vp_host_team', '([^']*)'/g, x; while ((x = rx.exec(SRC))) named.push(x[1]);
  var colsUsed = /const VPH_TEAM_COLS = 'select=([a-z_,]+)'/.exec(SRC)[1].split(',');
  check('every column the Worker selects is one 262 makes (12 columns)', cols.length === 12 && colsUsed.every(function (c) { return cols.indexOf(c) >= 0; }), [cols, colsUsed]);

  section('2. The owner adds a team host by mobile, at the venues they pick; nothing is texted');
  world();
  var add = await call('/host-plan/team-add', { name: 'Sam Quizmaster', mobile: MATE_MOBILE, venue_ids: [V1], can_see_bills: false, can_remove_venues: false }, HOSTA);
  check('added: 200, the member back, and the sign-in words for the owner to pass on', add.status === 200 && add.body.member.name === 'Sam Quizmaster' && add.body.member.mobile === '0491 570 555' && /sign in at venueplay\.com\.au\/app with that mobile/.test(add.body.signin), add.body);
  check('a login on that mobile was made (text-code sign-in), never the owner\'s', !!mateUid() && mateUid() !== HOSTA);
  check('the team row: the company, the login, V1 only, both permissions off', mate().host_id === HA && mate().auth_user_id === mateUid() && JSON.stringify(mate().venue_ids) === JSON.stringify([V1]) && mate().can_see_bills === false && mate().can_remove_venues === false, mate());
  check('a role "host" staff row at V1 only (never manager), remembered as ours', staff(mateUid(), V1).length === 1 && staff(mateUid(), V1)[0].role === 'host' && staff(mateUid(), V2).length === 0 && JSON.stringify(mate().staff_made) === JSON.stringify([V1]), DB.vp_venue_staff);
  check('nothing texted or emailed to them', texts().length === 0 && sent.length === 0, texts());
  check('one host trail row host_team_added', DB.vp_host_events.filter(function (e) { return e.action === 'host_team_added'; }).length === 1);
  var again = await call('/host-plan/team-add', { name: 'Sam', mobile: MATE_MOBILE, venue_ids: [V1] }, HOSTA);
  check('the same mobile again: 409 already on your team, nothing more', again.status === 409 && /already on your team/.test(again.body.error) && DB.vp_host_team.length === 1, again.body);
  var other = await call('/host-plan/team-add', { name: 'Sam', mobile: MATE_MOBILE, venue_ids: [VB] }, HOSTB);
  check('another host adding them: 409, one plain answer that never says whose the mobile is (review S4)', other.status === 409 && other.body.code === 'cannot_add' && !/another host|own host plan/.test(other.body.error), other.body);
  var own = await call('/host-plan/team-add', { name: 'Me', mobile: '0491 570 001', venue_ids: [] }, HOSTA);
  check('the owner\'s own mobile: refused', own.status === 409 && /your own mobile/.test(own.body.error), own.body);
  var oh = await call('/host-plan/team-add', { name: 'Bob', mobile: '0491 570 002', venue_ids: [] }, HOSTA);
  check('a mobile that has its own host plan: refused with the same plain answer', oh.status === 409 && oh.body.code === 'cannot_add' && oh.body.error === other.body.error, oh.body);
  var notMine = await call('/host-plan/team-add', { name: 'Kim', mobile: '0491 570 666', venue_ids: [VB] }, HOSTA);
  check('a venue that is not on the owner\'s plan: 400, no login made, nothing written', notMine.status === 400 && !DB.auth.some(function (u) { return u.phone === '61491570666'; }) && DB.vp_host_team.length === 1, notMine.body);
  var land = await call('/host-plan/team-add', { name: 'Kim', mobile: '07 5555 1234', venue_ids: [] }, HOSTA);
  check('a landline: refused (they sign in by text code)', land.status === 400 && land.body.field === 'mobile', land.body);

  section('3. What a team host sees and may do');
  var me = await call('/host-plan/me', { terms_shown: true }, mateUid());
  check('their host page: role team, only V1, the company\'s name, no bills, no team list', me.status === 200 && me.body.me.role === 'team' && me.body.venues.length === 1 && me.body.venues[0].venue_id === V1
    && me.body.host.trading_name === 'Quiz Co A' && me.body.bills === undefined && me.body.team === undefined && me.body.left_on_bill.length === 0, me.body);
  check('...and their page records no Terms acceptance as the company', DB.vp_host_events.filter(function (e) { return e.action === 'host_terms_accepted'; }).length === 0);
  var sv = await call('/host-plan/venue-save', { link_id: LA1, games: ['trivia', 'musical'], nights: [], team_count: 10 }, mateUid());
  check('they change the games at their venue (the count sent unchanged is fine)', sv.status === 200 && link(LA1).games.indexOf('musical') >= 0, sv.body);
  var tc = await call('/host-plan/venue-save', { link_id: LA1, team_count: 14 }, mateUid());
  check('...but not the team count (the bill): 403, unchanged', tc.status === 403 && tc.body.code === 'team_host' && link(LA1).team_count === 10, tc.body);
  var nv = await call('/host-plan/venue-save', { link_id: LA2, games: ['trivia'] }, mateUid());
  check('a venue the owner did not pick: 404', nv.status === 404, nv.body);
  var br = await call('/host-plan/brand-save', { name: 'Sams Quiz' }, mateUid());
  var lg = await call('/host-plan/logo-remove', {}, mateUid());
  check('never the TV name or logo: 403', br.status === 403 && br.body.code === 'team_host' && lg.status === 403 && DB.vp_host_brands[0].name === 'Quiz Co A', [br.body, lg.body]);
  var ta = await call('/host-plan/team-add', { name: 'X', mobile: '0491 570 777', venue_ids: [] }, mateUid());
  check('never the team: 403', ta.status === 403 && ta.body.code === 'team_host', ta.body);
  var rm = await call('/host-plan/venue-remove', { link_id: LA1 }, mateUid());
  check('take a venue off: 403 unless the owner allows; still active', rm.status === 403 && link(LA1).status === 'active', rm.body);

  section('4. The owner changes what they may do and where');
  var ts = await call('/host-plan/team-save', { team_id: mate().id, venue_ids: [V2, V3], can_see_bills: true, can_remove_venues: true }, HOSTA);
  check('saved: V2 and V3 now, both permissions on', ts.status === 200 && JSON.stringify(ts.body.member.venue_ids) === JSON.stringify([V2, V3]) && ts.body.member.can_see_bills && ts.body.member.can_remove_venues, ts.body);
  check('their row at V1 is gone (we made it) and V1\'s screen key rotated; rows made at V2 and V3', staff(mateUid(), V1).length === 0 && !DB.vp_venue_signing_keys.some(function (k) { return k.venue_id === V1; })
    && staff(mateUid(), V2).length === 1 && staff(mateUid(), V3).length === 1, DB.vp_venue_staff.filter(function (s) { return s.auth_user_id === mateUid(); }));
  var me2 = await call('/host-plan/me', {}, mateUid());
  check('with the bills allowed they see the bills', me2.body.bills && me2.body.bills.length === 1 && me2.body.me.can_see_bills === true, me2.body);
  var meO = await call('/host-plan/me', {}, HOSTA);
  check('the owner\'s page lists the team (name, mobile, venues, permissions) and every venue', meO.body.me.role === 'owner' && meO.body.team.length === 1 && meO.body.team[0].name === 'Sam Quizmaster' && meO.body.venues.length === 3, meO.body.team);
  var hq = await call('/admin/host-plan/list', {}, ADMIN);
  var hqA = (hq.body.hosts || []).filter(function (h) { return h.id === HA; })[0] || {};
  check('HQ\'s list shows the team on the host', Array.isArray(hqA.team) && hqA.team.length === 1 && hqA.team[0].mobile === '0491 570 555', hqA.team);
  var other2 = await call('/host-plan/team-save', { team_id: mate().id, can_see_bills: false }, HOSTB);
  check('another host cannot change them: 404', other2.status === 404, other2.body);

  section('5. A venue coming off the plan takes the team\'s access there too; the team host is never told as the pub');
  DB.vp_venue_staff.push({ id: 'm3', venue_id: V3, auth_user_id: mateUid(), role: 'manager' });
  DB.auth.forEach(function (u) { if (u.id === mateUid()) u.email = 'sam@quiz.example'; });
  var off3 = await call('/host-plan/venue-remove', { link_id: LA3 }, mateUid());
  check('allowed now, the team host takes V3 off: 200, ended', off3.status === 200 && link(LA3).status === 'ended', off3.body);
  check('their host row at V3 is gone and V3 left their list; their manager row there (not ours) is kept', staff(mateUid(), V3).filter(function (s) { return s.role === 'host'; }).length === 0
    && staff(mateUid(), V3).filter(function (s) { return s.role === 'manager'; }).length === 1 && JSON.stringify(mate().venue_ids) === JSON.stringify([V2]), [mate(), staff(mateUid(), V3)]);
  check('the pub is not "told" through the team host\'s own address', !sent.some(function (m) { return m.to[0] === 'sam@quiz.example'; }), sent.map(function (m) { return m.to; }));
  var end2 = await call('/admin/host-plan/venue-end', { link_id: LA2 }, ADMIN);
  check('HQ\'s Take off the plan does the same: their row at V2 gone, V2 off their list', end2.status === 200 && staff(mateUid(), V2).length === 0 && mate().venue_ids.length === 0, [end2.body, mate()]);

  section('6. The owner takes them off the team');
  world();
  await call('/host-plan/team-add', { name: 'Sam', mobile: MATE_MOBILE, venue_ids: [V1, V2] }, HOSTA);
  DB.vp_venue_staff.push({ id: 'pre', venue_id: V3, auth_user_id: mateUid(), role: 'host', display_name: 'by hand' });
  await call('/host-plan/team-save', { team_id: mate().id, venue_ids: [V1, V2, V3] }, HOSTA);
  check('a host row they ALREADY had at V3 is not remembered as ours', mate().staff_made.indexOf(V3) < 0 && mate().venue_ids.indexOf(V3) >= 0, mate());
  var uid6 = mateUid(), tid6 = mate().id;
  var gone = await call('/host-plan/team-remove', { team_id: tid6 }, HOSTA);
  check('removed: the rows we made are gone, the one they had by hand stays, the team row is gone, their login is not deleted',
    gone.status === 200 && staff(uid6, V1).length === 0 && staff(uid6, V2).length === 0 && staff(uid6, V3).length === 1 && DB.vp_host_team.length === 0 && DB.auth.some(function (u) { return u.id === uid6; }), [gone.body, DB.vp_venue_staff]);
  var after6 = await call('/host-plan/me', {}, uid6);
  check('their login no longer reaches the host plan (403)', after6.status === 403, after6.body);

  section('7. Before migration 262: nobody is on a team, everything else as before');
  world(); NO262 = true;
  var meN = await call('/host-plan/me', {}, HOSTA);
  check('the owner\'s page works, team null (the page shows no team card)', meN.status === 200 && meN.body.team === null && meN.body.venues.length === 3, meN.body);
  var addN = await call('/host-plan/team-add', { name: 'Sam', mobile: MATE_MOBILE, venue_ids: [V1] }, HOSTA);
  check('adding: 503 not switched on yet, no login made', addN.status === 503 && !mateUid(), addN.body);
  var strangerN = await call('/host-plan/me', {}, OTHERMGR);
  check('a login with no host account: 403 as before (never 503)', strangerN.status === 403 && /no host account/.test(strangerN.body.error), strangerN.body);
  var endN = await call('/admin/host-plan/venue-end', { link_id: LA1 }, ADMIN);
  check('HQ\'s Take off the plan still works', endN.status === 200 && link(LA1).status === 'ended', endN.body);
  var hqN = await call('/admin/host-plan/list', {}, ADMIN);
  check('HQ\'s list still loads, with no team key', hqN.status === 200 && hqN.body.hosts.every(function (h) { return !('team' in h); }), hqN.body.hosts && hqN.body.hosts.map(function (h) { return Object.keys(h); }));

  section('7b. HQ Take over: the team loses access there; a pub with its own account is never touched by a team change (review S2)');
  world();
  var FID = U(901), OWNER = U(902), VO = U(903);
  DB.venueplay_founding = [{ id: FID, status: 'active' }];
  DB.vp_venues.push({ id: VO, name: 'Owner Home Pub', slug: 'oh', founding_id: FID, group_id: null, status: 'active' });
  DB.vp_venue_staff.push({ id: 'own', venue_id: VO, auth_user_id: OWNER, role: 'owner', is_account_owner: true });
  await call('/host-plan/team-add', { name: 'Sam', mobile: MATE_MOBILE, venue_ids: [V1, V2] }, HOSTA);
  var keysBefore = DB.vp_venue_signing_keys.length;
  var tk = await call('/admin/host-plan/venue-takeover', { venue_id: V1, host_id: HA, founding_id: FID, reason: 'owner signed up' }, ADMIN);
  check('Take over: moved, and the team host\'s host row at V1 is gone, V1 off their list', tk.status === 200 && tk.body.moved === true && staff(mateUid(), V1).length === 0 && mate().venue_ids.indexOf(V1) < 0, [tk.body, mate()]);
  check('...the team host keeps V2', staff(mateUid(), V2).length === 1 && mate().venue_ids.indexOf(V2) >= 0);
  // V2 gets its own account by some other road while still on the team's list: a team change must leave it alone.
  DB.vp_venues.filter(function (v) { return v.id === V2; })[0].founding_id = FID;
  var k2 = DB.vp_venue_signing_keys.filter(function (k) { return k.venue_id === V2; }).length;
  var drop2 = await call('/host-plan/team-remove', { team_id: mate().id }, HOSTA);
  check('a pub with its own account now: the row is left for its owner, its screen key not rotated', drop2.status === 200 && staff(mateUid(), V2).length === 1
    && DB.vp_venue_signing_keys.filter(function (k) { return k.venue_id === V2; }).length === k2 && k2 > 0, [drop2.body, staff(mateUid(), V2)]);

  section('8. The host page');
  var posts = (PAGE.match(/api\("([^"]+)"/g) || []).map(function (x) { return x.slice(5, -1); });
  check('the page posts to team-add, team-save and team-remove', ['/host-plan/team-add', '/host-plan/team-save', '/host-plan/team-remove'].every(function (p) { return posts.indexOf(p) >= 0; }), posts);
  check('the team card only for the owner, only once the Worker sends a team', /var team = ME\.role === "team";/.test(PAGE) && /if \(!team && Array\.isArray\(j\.team\)\) body\.appendChild\(teamCard\(/.test(PAGE));
  check('a team host sees no TV name card, and the count read-only without the bills', /if \(!team\) body\.appendChild\(brandCard\(j\.brand, j\.host\)\);/.test(PAGE) && /if \(canEdit && !fresh && !team\) body\.appendChild\(addCard\(\)\);/.test(PAGE) && /var countOk = ME\.can_see_bills === true;/.test(PAGE) && /if \(countOk\) sv\.team_count = count;/.test(PAGE));
  /* RELEASE 3 MERGE (13 Dec 2026): the host's own Add a venue (12 Dec) came after the team; a team host's login passes
     vphRequireHost, so each of the three routes refuses a team host before anything else. */
  check('a team host cannot look up or add a venue: venue-find, venue-add and pub-new are owner only', ['vphSelfFind', 'vphSelfAdd', 'vphSelfPubNew'].every(function (fn) {
    var i = SRC.indexOf('async function ' + fn + '('); if (i < 0) return false;
    var head = SRC.slice(i, SRC.indexOf('\n', SRC.indexOf('\n', SRC.indexOf('\n', i) + 1) + 1));
    return /vphRequireHost\(request, env\)/.test(head) && /vphOwnerOnly\(h, json, /.test(head);
  }));
  check('taking someone off is asked on the page first (vpAsk)', /window\.vpAsk\(TEAM_REMOVE_ASK/.test(PAGE));
  check('the bill stays the company\'s, said on the card', /The bill stays yours\./.test(PAGE));

  print('');
  print(bad ? bad + ' of ' + ran + ' CHECKS FAILED' : 'ALL ' + ran + ' CHECKS PASSED');
  if (bad) throw new Error(bad + ' failed');
})().catch(function (e) { print('  FAIL ' + e + (e && e.stack ? ' @' + String(e.stack).split('\n')[0] : '')); throw e; });
drainMicrotasks();
