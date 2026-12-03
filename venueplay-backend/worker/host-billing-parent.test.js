/* ONE BILLING PARENT: THE HOST PLAN AS THE THIRD KIND OF PAYER (migration 247; INBOX 1000; builds/HOST-BILLING-PARENT-DESIGN-1DEC.md).

   The staging host night (reports/staging-host-night-1dec-RESULTS.md, FINDING 1) found that the database rule
   vp_venues_one_billing_parent (founding_id XOR group_id) leaves no venue that /admin/host-plan/venue-link can link, so
   no venue could ever join a host plan. Every host suite before this one used "shell" venues with neither id, rows the
   real database refuses, so none of them could see it. This suite's fake database ENFORCES the rule as 247 writes it:

     the CHECK      every vp_venues row has exactly one of founding_id, group_id, host_account_id (23514)
     trigger 1      an ACTIVE vp_host_venues row only where vp_venues.host_account_id is that host (VP_BILLING_PARENT)
     trigger 2      a venue with an active link cannot change who bills it (VP_BILLING_PARENT)
     before 247     a read naming vp_venues.host_account_id is a 400 (42703), as PostgREST answers

   Then it runs the REAL billing Worker (tools/rig-billing-worker.js) through its REAL router:
     1. the migration as text: TEST guard identical to guard.sql, the read-first hard stops, the new rule, both triggers
        (security definer, fixed search_path, no browser role), the old rule kept for the rollback, the rollback itself,
        and the TEST-only proof file
     2. the fake database refuses what the real one will (so the rig cannot pass a link the database would refuse)
     3. venue-link: a venue billed by this host links; one billed by its own account or a group is a 409 with the plain
        sentence and the next step (never a raw database error), nothing written; one another host runs is refused;
        one whose other host's link has ended moves to this host; twice is refused; unlink then link again works; a
        refusal from the database itself (a race) is a friendly 409; before 247, a 503 that says 247 is needed
     4. HQ > Hosts shows the refusal with its next step

   Run from the repo root:  jsc venueplay-backend/worker/host-billing-parent.test.js */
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
var SQL = readFile('venueplay-backend/supabase/venueplay-247-host-billing-parent.sql');
var PROOF = readFile('tools/staging/proof-247-billing-parent.sql');
var GUARD = readFile('tools/staging/guard.sql');

/* ---- THE FAKE DATABASE'S RULES (247), on top of the rig ---- */
var LOG = [], MIG247 = true, BEFORE_VENUE_PATCH = null, BEFORE_LINK_POST = null;
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
function payers(r) { return (r.founding_id != null ? 1 : 0) + (r.group_id != null ? 1 : 0) + (r.host_account_id != null ? 1 : 0); }
function activeLink(venueId) { return tbl('vp_host_venues').filter(function (l) { return l.venue_id === venueId && l.status === 'active'; })[0] || null; }
var CHECK_FAIL = { code: '23514', message: 'new row for relation "vp_venues" violates check constraint "vp_venues_one_billing_parent"' };
function parentFail(what) { return { code: '23514', message: 'VP_BILLING_PARENT: ' + what }; }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  LOG.push({ url: u, method: method });
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u);
  var t = m && m[1], q = m ? parseQ(m[2]) : {};
  if (t === 'vp_venues') {
    var named = (q.select || '') + ',' + Object.keys(q).join(',') + ',' + (opts && opts.body ? Object.keys(JSON.parse(opts.body)).join(',') : '');
    if (!MIG247 && /host_account_id/.test(named)) return RS(400, { code: '42703', message: 'column vp_venues.host_account_id does not exist' });
  }
  if (t === 'vp_venues' && method === 'PATCH') {
    if (BEFORE_VENUE_PATCH) { var bv = BEFORE_VENUE_PATCH; BEFORE_VENUE_PATCH = null; bv(); }
    var patch = JSON.parse(opts.body), hit = tbl(t).filter(function (r) { return match(r, q); });
    for (var i = 0; i < hit.length; i++) {
      var after = Object.assign({}, hit[i], patch);
      var moved = ['founding_id', 'group_id', 'host_account_id'].some(function (k) { return (hit[i][k] || null) !== (after[k] || null); });
      var al = activeLink(after.id);
      if (MIG247 && moved && al && al.host_id !== (after.host_account_id || null)) return RS(400, parentFail('venue ' + after.id + ' has an active host plan link'));
      if (MIG247 && payers(after) !== 1) return RS(400, CHECK_FAIL);
    }
  }
  if (t === 'vp_venues' && method === 'POST') {
    var nv = JSON.parse(opts.body);
    if (MIG247 && payers(nv) !== 1) return RS(400, CHECK_FAIL);
  }
  if (t === 'vp_host_venues' && (method === 'POST' || method === 'PATCH')) {
    if (method === 'POST' && BEFORE_LINK_POST) { var bl = BEFORE_LINK_POST; BEFORE_LINK_POST = null; bl(); }
    var o = JSON.parse(opts.body);
    var rows = method === 'POST' ? [Object.assign({ status: 'active' }, o)] : tbl(t).filter(function (r) { return match(r, q); }).map(function (r) { return Object.assign({}, r, o); });
    for (var j = 0; j < rows.length; j++) {
      if (rows[j].status !== 'active' || !MIG247) continue;
      var v = tbl('vp_venues').filter(function (x) { return x.id === rows[j].venue_id; })[0];
      if (v && (v.host_account_id || null) !== rows[j].host_id) return RS(400, parentFail('venue ' + v.id + ' is not billed by host ' + rows[j].host_id));
      if (method === 'POST' && activeLink(rows[j].venue_id)) return RS(409, { code: '23505', message: 'duplicate key value violates unique constraint "vp_host_venues_one_active_per_venue"' });
    }
    if (method === 'POST') { o.status = o.status || 'active'; o.started_at = o.started_at || new Date().toISOString(); o.pending_team_count = o.pending_team_count == null ? null : o.pending_team_count; opts = Object.assign({}, opts, { body: JSON.stringify(o) }); }
    if (method === 'PATCH' && /return=representation/.test(((opts && opts.headers) || {}).Prefer || '')) {
      var hit2 = tbl(t).filter(function (r) { return match(r, q); });
      hit2.forEach(function (r) { for (var k in o) r[k] = o[k]; });
      return RS(200, hit2);
    }
  }
  if (t === 'vp_host_accounts' && method === 'PATCH' && /return=representation/.test(((opts && opts.headers) || {}).Prefer || '')) {
    var o3 = JSON.parse(opts.body), hit3 = tbl(t).filter(function (r) { return match(r, q); });
    hit3.forEach(function (r) { for (var k3 in o3) r[k3] = o3[k3]; });
    return RS(200, hit3);
  }
  return rigFetch(url, opts);
};
/* A write the way the database would take it, for section 2 (the rule itself, no Worker in between). */
async function rawWrite(method, table, query, body) {
  var r = await globalThis.fetch('https://db/rest/v1/' + table + (query ? '?' + query : ''), { method: method, headers: { Prefer: 'return=representation' }, body: JSON.stringify(body) });
  return { status: r.status, text: await r.text() };
}

function U(n) { return '47000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(1), HOSTA = U(10), HOSTB = U(11);
var HA = U(201), HB = U(202);
var VSHELL = U(101), VLINKED = U(102), VENDED = U(103), VPAY = U(104), VGRP = U(105), VSHELL2 = U(106);
var LB = U(301), LBOLD = U(302);
function onDay(d) { var t0 = Date.parse(d + 'T02:00:00Z'); Date.now = function () { return t0; }; }
function world() {
  onDay('2026-12-02');
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; LOG = []; MIG247 = true; BEFORE_VENUE_PATCH = null; BEFORE_LINK_POST = null;
  ENV.VPH_HOST_PLAN = '1';
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }];
  DB.auth = [{ id: HOSTA, phone: '61491570001' }, { id: HOSTB, phone: '61491570002' }];
  // Every row obeys 247: exactly one payer each.
  DB.vp_venues = [
    { id: VSHELL, name: 'Shell Tavern', founding_id: null, group_id: null, host_account_id: HA, status: 'active' },
    { id: VLINKED, name: 'Linked Hotel', founding_id: null, group_id: null, host_account_id: HB, status: 'active' },
    { id: VENDED, name: 'Ended Arms', founding_id: null, group_id: null, host_account_id: HB, status: 'active' },
    { id: VPAY, name: 'Paying Pub', founding_id: 'f-1', group_id: null, host_account_id: null, status: 'active' },
    { id: VGRP, name: 'Group Pub', founding_id: null, group_id: 'g-1', host_account_id: null, status: 'active' },
    { id: VSHELL2, name: 'Second Shell', founding_id: null, group_id: null, host_account_id: HA, status: 'active' }];
  DB.vp_venue_staff = [];
  DB.vp_host_accounts = [
    { id: HA, auth_user_id: HOSTA, trading_name: 'Quiz Co A', status: 'active', plan_on: true, billing_mode: 'manual' },
    { id: HB, auth_user_id: HOSTB, trading_name: 'Quiz Co B', status: 'active', plan_on: true, billing_mode: 'manual' }];
  DB.vp_host_venues = [
    { id: LB, host_id: HB, venue_id: VLINKED, games: ['trivia'], nights: [], team_count: 8, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z' },
    { id: LBOLD, host_id: HB, venue_id: VENDED, games: ['trivia'], nights: [], team_count: 5, pending_team_count: null, status: 'ended', started_at: '2026-10-01T00:00:00Z', ended_at: '2026-11-20T00:00:00Z' }];
  DB.vp_host_bills = []; DB.vp_host_events = []; DB.vp_host_brands = []; DB.vp_admin_audit = [];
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
  return { status: res.status, body: parsed || {}, raw: String(res.body || '') };
}
function link(host, venue, n) { return call('/admin/host-plan/venue-link', { host_id: host, venue_id: venue, games: ['trivia'], team_count: n || 6 }, ADMIN); }
function venue(id) { return DB.vp_venues.filter(function (v) { return v.id === id; })[0]; }
function active(id) { return DB.vp_host_venues.filter(function (l) { return l.venue_id === id && l.status === 'active'; }); }
function ev(action) { return DB.vp_host_events.filter(function (e) { return e.action === action; }); }
function writes() { return LOG.filter(function (l) { return l.method !== 'GET' && /\/rest\/v1\/(vp_venues|vp_host_venues|vp_venue_staff|vp_host_brands)\b/.test(l.url); }); }
function noRaw(r) { return !/VP_BILLING_PARENT|23514|42703|check constraint|violates/.test(r.raw); }

(async function () {
  section('1. MIGRATION 247 AS TEXT: guard, read-first hard stops, the rule, the triggers, the rollback, the TEST proof');
  var body = SQL.replace(/--[^\n]*/g, '');
  var gb = function (t) { var mm = /-- VP-STAGING-GUARD-BEGIN\n[\s\S]*?-- VP-STAGING-GUARD-END/.exec(t); return mm ? mm[0] : ''; };
  check('247 carries the TEST guard, identical to tools/staging/guard.sql, before anything else runs',
    gb(SQL) !== '' && gb(SQL) === gb(GUARD) && SQL.indexOf('-- VP-STAGING-GUARD-BEGIN') < SQL.indexOf('do $m247$'));
  check('247 has a live probe for the new column and says why an older Worker is safe after it',
    /^-- live-probe: vp_venues\?select=host_account_id&limit=1$/m.test(SQL) && /^-- rollback-safe: \S/m.test(SQL));
  check('247 refuses unless migration 235 has run', /to_regclass\('public\.vp_host_venues'\) is null[\s\S]*?raise exception 'REFUSED: vp_venues, or migration 235/.test(body));
  check('READ FIRST hard stop: the rule must be there, name founding_id and group_id, and be validated',
    /raise exception 'REFUSED: the check rule vp_venues_one_billing_parent is not on vp_venues/.test(body)
    && /if v_def !~ 'founding_id' or v_def !~ 'group_id' then/.test(body) && /if not v_valid then\s+raise exception 'REFUSED: the rule is not validated/.test(body));
  check('READ FIRST hard stop: no venue may break the old rule (count must be 0)',
    /select count\(\*\) into v_bad from public\.vp_venues where num_nonnulls\(founding_id, group_id\) <> 1;\s+raise notice[^;]*;\s+if v_bad > 0 then\s+raise exception 'REFUSED \(HARD STOP\)/.test(body));
  check('READ FIRST hard stop: no active host plan link may exist before the first run',
    /select count\(\*\) into v_links from public\.vp_host_venues where status = 'active';\s+raise notice[^;]*;\s+if v_links > 0 then\s+raise exception 'REFUSED \(HARD STOP\)/.test(body));
  check('the READ FIRST query for the SQL editor is written out with what it must say',
    /-- READ FIRST \(read only, paste ALONE first/.test(SQL) && /venues_breaking_old_rule = 0, host_plan_235_ran = true, active_host_links = 0/.test(SQL) && /-- {3}HARD STOP:/.test(SQL));
  check('the rule keeps its name and becomes exactly one payer of the three',
    /alter table public\.vp_venues drop constraint vp_venues_one_billing_parent;\s+alter table public\.vp_venues add constraint vp_venues_one_billing_parent\s+check \(num_nonnulls\(founding_id, group_id, host_account_id\) = 1\);/.test(body));
  check('the new column references the host account and never cascades a delete',
    /alter table public\.vp_venues add column if not exists host_account_id uuid references public\.vp_host_accounts\(id\) on delete restrict;/.test(body));
  check('the old rule text is kept on the comment for the rollback (REPLACED-247)', /'\(group_id\) or a host plan \(host_account_id\)\. REPLACED-247: ' \|\| v_def/.test(body));
  check('trigger 1: an active link only where the venue is billed by that host, locked against a change of payer',
    /if v_host is distinct from new\.host_id then\s+raise exception 'VP_BILLING_PARENT:/.test(body) && /where v\.id = new\.venue_id for share;/.test(body)
    && /create trigger vp_host_venues_billing_parent before insert or update of status, venue_id, host_id on public\.vp_host_venues/.test(body));
  check('trigger 2: who bills a venue cannot change under an active link',
    /l\.venue_id = new\.id and l\.status = 'active' and l\.host_id is distinct from new\.host_account_id\) then\s+raise exception 'VP_BILLING_PARENT:/.test(body)
    && /create trigger vp_venues_billing_parent_guard before update of founding_id, group_id, host_account_id on public\.vp_venues/.test(body));
  check('both trigger functions: security definer, a fixed search_path, and no browser role may call them',
    (body.match(/language plpgsql security definer set search_path = public, pg_temp as \$fn\$/g) || []).length === 2
    && /revoke all on function public\.vp_host_venues_billing_parent\(\) from public, anon, authenticated;/.test(body)
    && /revoke all on function public\.vp_venues_billing_parent_guard\(\) from public, anon, authenticated;/.test(body));
  check('the after-check undoes everything unless the new rule, the comment and both triggers are there',
    /v_def !~ 'num_nonnulls\\\(founding_id, group_id, host_account_id\\\) = 1'/.test(body) && /v_note !~ 'REPLACED-247: CHECK '/.test(body) && /<> 2 then\s+raise exception 'REFUSED: the two billing parent triggers/.test(body));
  check('247 grants nothing to a browser role, makes no policy, names no player table and no Stripe',
    !/\bgrant\b/i.test(body) && !/create\s+policy/i.test(body) && !/vp_players|vp_captures|vp_members|stripe/i.test(body));
  var rb = (/-- ROLLBACK[\s\S]*?-- =====/.exec(SQL) || [''])[0];
  check('the ROLLBACK refuses while any venue is billed by a host, and puts the old rule back from the comment',
    /if v_n > 0 then\s+--\s+raise exception 'ROLLBACK REFUSED/.test(rb) && /substring\(obj_description\(c\.oid, 'pg_constraint'\) from 'REPLACED-247: \(CHECK \.\*\)\$'\)/.test(rb)
    && /execute 'alter table public\.vp_venues add constraint vp_venues_one_billing_parent ' \|\| v_old;/.test(rb));
  check('...and drops both triggers, both functions, the index and the column',
    ['drop trigger if exists vp_venues_billing_parent_guard', 'drop trigger if exists vp_host_venues_billing_parent', 'drop function if exists public.vp_venues_billing_parent_guard()',
      'drop function if exists public.vp_host_venues_billing_parent()', 'drop index if exists public.vp_venues_host_account_idx', 'alter table public.vp_venues drop column if exists host_account_id'].every(function (s) { return rb.indexOf(s) >= 0; }));
  check('the TEST proof carries the guard identical to guard.sql, undoes every row, and wants all twelve answers',
    gb(PROOF) === gb(GUARD) && /raise exception 'vp-247-proof-undo';/.test(PROOF) && /v_want := '1:ok 2:ok 3:ok 4:ok 5:ok 6:ok 7:ok 8:ok 9:ok 10:ok 11:ok 12:ok ';/.test(PROOF));
  check('the proof is not named like a migration (check-migrations-live would treat it as one)', !/^venueplay-\d+-/.test('proof-247-billing-parent.sql'));

  section('2. THE FAKE DATABASE REFUSES WHAT 247 REFUSES (or the rig could pass a link the real one refuses)');
  world();
  var w1 = await rawWrite('POST', 'vp_venues', '', { id: U(900), name: 'Nobody Pays', founding_id: null, group_id: null, host_account_id: null });
  check('a venue billed by nobody is refused by the rule', w1.status === 400 && /vp_venues_one_billing_parent/.test(w1.text), w1);
  var w2 = await rawWrite('PATCH', 'vp_venues', 'id=eq.' + VSHELL, { founding_id: 'f-9' });
  check('its own account on top of a host is refused by the rule (two payers)', w2.status === 400 && /vp_venues_one_billing_parent/.test(w2.text) && venue(VSHELL).founding_id === null, w2);
  var w3 = await rawWrite('PATCH', 'vp_venues', 'id=eq.' + VLINKED, { founding_id: 'f-9', host_account_id: null });
  check('a venue with an active host link cannot take its own account (trigger 2)', w3.status === 400 && /VP_BILLING_PARENT/.test(w3.text) && venue(VLINKED).host_account_id === HB, w3);
  var w4 = await rawWrite('POST', 'vp_host_venues', '', { host_id: HA, venue_id: VPAY, games: ['trivia'], team_count: 3 });
  check('a host link at a venue its own account pays for is refused (trigger 1)', w4.status === 400 && /VP_BILLING_PARENT/.test(w4.text) && active(VPAY).length === 0, w4);

  section('3. venue-link UNDER THE RULE');
  world(); LOG = [];
  var ok1 = await link(HA, VSHELL, 7);
  check('a venue billed by this host is linked', ok1.status === 200 && active(VSHELL).length === 1 && active(VSHELL)[0].host_id === HA && active(VSHELL)[0].team_count === 7, ok1);
  check('...its payer is untouched (no write to vp_venues) and no move is recorded', venue(VSHELL).host_account_id === HA && !LOG.some(function (l) { return l.method === 'PATCH' && /\/vp_venues\?/.test(l.url); }) && ev('host_venue_billing_taken').length === 0);
  LOG = [];
  var own = await link(HA, VPAY);
  check('a venue billed by its own account: 409 with the plain sentence', own.status === 409 && own.body.code === 'own_billing'
    && own.body.error === 'Paying Pub is already billed by its own venueplay account, so it cannot be on a host plan as well (a venue is never billed twice). Not linked.', own);
  check('...and the next step, and no database words', /Account > People/.test(own.body.next) && /ask Dean/.test(own.body.next) && noRaw(own), own);
  check('...and nothing was written anywhere', writes().length === 0 && active(VPAY).length === 0 && venue(VPAY).founding_id === 'f-1' && venue(VPAY).host_account_id === null, writes());
  LOG = [];
  var grp = await link(HA, VGRP);
  check('a venue billed through a group: 409 group_billing with its sentence, nothing written', grp.status === 409 && grp.body.code === 'group_billing'
    && /^Group Pub is billed through its group, so it cannot be on a host plan as well/.test(grp.body.error) && /group/.test(grp.body.next) && writes().length === 0 && noRaw(grp), grp);
  LOG = [];
  var busy = await link(HA, VLINKED);
  check('a venue another host is running: refused, its payer stays that host', busy.status === 409 && /already has a host on the host plan/.test(busy.body.error)
    && venue(VLINKED).host_account_id === HB && active(VLINKED)[0].host_id === HB && writes().length === 0, busy);
  var twice = await link(HA, VSHELL);
  check('the same venue linked twice: refused, still one active link', twice.status === 409 && /already has a host/.test(twice.body.error) && active(VSHELL).length === 1, twice);
  var mv = await link(HA, VENDED, 4);
  check('a venue whose other host\'s link has ENDED moves to this host and is linked', mv.status === 200 && venue(VENDED).host_account_id === HA && active(VENDED).length === 1 && active(VENDED)[0].host_id === HA, mv);
  check('...and the move is recorded with who billed it before', ev('host_venue_billing_taken').length === 1 && ev('host_venue_billing_taken')[0].detail.from_host === HB && ev('host_venue_billing_taken')[0].actor === ADMIN, ev('host_venue_billing_taken'));
  var lid = active(VSHELL)[0].id;
  var end = await call('/admin/host-plan/venue-end', { link_id: lid, reason: 'left' }, ADMIN);
  check('UNLINK: the link ends and the venue is still billed by that host (never by nobody, never by two)', end.status === 200 && active(VSHELL).length === 0 && venue(VSHELL).host_account_id === HA && payers(venue(VSHELL)) === 1, end);
  var again = await link(HA, VSHELL, 5);
  check('...and linking it again works (same host, nothing to move)', again.status === 200 && active(VSHELL).length === 1 && active(VSHELL)[0].team_count === 5, again);
  await call('/admin/host-plan/venue-end', { link_id: active(VSHELL)[0].id, reason: 'moving' }, ADMIN);
  var toB = await link(HB, VSHELL, 9);
  check('...or by another host once it has ended (moves to that host)', toB.status === 200 && venue(VSHELL).host_account_id === HB && active(VSHELL)[0].host_id === HB, toB);
  check('every venue still has exactly one payer after all of it', DB.vp_venues.every(function (v) { return payers(v) === 1; }), DB.vp_venues);

  // A RACE: between the read and the move, another host links the venue. The database's trigger refuses the move.
  world();
  await call('/admin/host-plan/venue-end', { link_id: LB, reason: 'x' }, ADMIN);
  BEFORE_VENUE_PATCH = function () { DB.vp_host_venues.push({ id: U(399), host_id: HB, venue_id: VLINKED, games: ['trivia'], nights: [], team_count: 3, status: 'active', started_at: new Date().toISOString() }); };
  var race = await link(HA, VLINKED);
  check('a race the database refuses (another host linked it a moment ago): a friendly 409, no database words, payer unchanged',
    race.status === 409 && /already has a host on the host plan/.test(race.body.error) && noRaw(race) && venue(VLINKED).host_account_id === HB && active(VLINKED)[0].host_id === HB, race);
  // A RACE: between the read and the link, the venue's payer changes. The database's trigger refuses the link itself.
  world();
  BEFORE_LINK_POST = function () { var v = venue(VSHELL2); v.host_account_id = null; v.founding_id = 'f-late'; };
  var race2 = await link(HA, VSHELL2);
  check('the payer changed under the link: the database refuses, the answer is a friendly 409 (billing_parent), no link',
    race2.status === 409 && race2.body.code === 'billing_parent' && /Refresh and try again/.test(race2.body.error) && noRaw(race2) && active(VSHELL2).length === 0, race2);
  // A RACE: between the read and the move, the venue moved to a third host (no link yet). The move is conditional on the
  // payer it was read with, so it changes nothing, and the read-back says so.
  world();
  BEFORE_VENUE_PATCH = function () { venue(VENDED).host_account_id = U(203); };
  var race3 = await link(HA, VENDED);
  check('a venue moved to another host meanwhile is never taken from it: "changed while you were looking", no link',
    race3.status === 409 && /changed while you were looking/.test(race3.body.error) && venue(VENDED).host_account_id === U(203) && active(VENDED).length === 0
    && DB.vp_venues.every(function (v) { return payers(v) === 1; }) && ev('host_venue_billing_taken').length === 0, race3);
  // BEFORE 247: the column is not there.
  world(); MIG247 = false; LOG = [];
  var pre = await link(HA, VSHELL);
  check('before 247 has run: 503 "needs database change 247", and nothing written', pre.status === 503 && pre.body.error === 'Linking a venue needs database change 247 (one billing parent) first. Nothing was changed.' && writes().length === 0, pre);
  MIG247 = true;
  check('the Worker maps the database\'s own refusal (VP_BILLING_PARENT or the rule\'s name) on every host plan write', /e\.parent = \/VP_BILLING_PARENT\|vp_venues_one_billing_parent\/\.test\(text\);/.test(SRC));

  section('4. HQ > HOSTS SHOWS THE REFUSAL AND ITS NEXT STEP');
  world();
  var HQSRC = readFile('venueplay/app/vp-hosts-hq.js');
  var ELS = { vphTab: { hidden: true }, vphBody: { innerHTML: '' } };
  globalThis.document = { readyState: 'complete', getElementById: function (id) { return ELS[id] || null; }, querySelector: function () { return null; } };
  globalThis.VP = { getClient: function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: ADMIN } } }); } } }; } };
  globalThis.VP_HOSTS_API = 'https://hq.example';
  var underFetch = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    var u = String(url);
    if (u.indexOf('https://hq.example/') !== 0) return underFetch(url, opts);
    var h = (opts && opts.headers) || {};
    return _d.fetch(req(u.slice('https://hq.example'.length), JSON.parse(opts.body), h.Authorization ? { Authorization: h.Authorization } : {}), ENV).then(function (r) {
      return { ok: r.status >= 200 && r.status < 300, status: r.status, json: function () { return Promise.resolve(JSON.parse(r.body)); } };
    });
  };
  (0, eval)(HQSRC);
  var T = VPHostsHQ._t;
  await VPHostsHQ.load();
  var hq1 = await T.act(HA, T.ACT.link(HA, VPAY, ['trivia'], 4));
  check('HQ shows the plain sentence AND the next step, in red', hq1.error && T.S.msg[HA].bad === true
    && T.S.msg[HA].text === hq1.error + ' ' + hq1.next && /already billed by its own venueplay account/.test(T.S.msg[HA].text) && /Account > People/.test(T.S.msg[HA].text), T.S.msg[HA]);
  var hq2 = await T.act(HA, T.ACT.link(HA, VSHELL2, ['trivia'], 4));
  check('...and a link that works says Done, the venue on the plan', !hq2.error && /^Done\./.test(T.S.msg[HA].text) && active(VSHELL2).length === 1, [hq2, T.S.msg[HA]]);
  var hq3 = await T.act(HA, T.ACT.link(HA, VLINKED, ['trivia'], 4));
  check('...a refusal with no next step shows the sentence alone', hq3.error && T.S.msg[HA].text === hq3.error && hq3.next === undefined, T.S.msg[HA]);
  check('the page asks nothing with the browser\'s own dialogs', !/\b(confirm|alert|prompt)\s*\(/.test(HQSRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')));

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
