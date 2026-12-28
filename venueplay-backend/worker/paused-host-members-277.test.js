/* A PAUSED OR LAPSED HOST PLAN LOGIN READS NO MEMBER NAMES (Jobs row 856 leftover, migration 277, 28 Dec 2026;
   ~/venue-enrich/builds/row-856-paused-host-members-28dec.md).

   The game Worker already refuses a host plan login whose plan is not running at a pub its draws, the draw record and the
   purchase raffle (venueHostPubGameHold, row 856). But the browser reads two things straight from the database with its
   own token, never through a Worker: the names view v_vp_members_list (migration 208; the members console reads it) and
   vp_member_draw_results (policy vp_member_draw_results_host_select: member_number and winner_name). Both filtered on
   vp_staff_venue_ids() only, and a paused host keeps its staff row, so it kept reading names. Migration 277 adds the
   definer helper vp_host_plan_held_venue_ids() (the Worker's rule, for reads) and takes those venues out of both.

   This suite:
     1. reads migration 277: guard, one transaction, lock_timeout, the refusals, the helper (definer, stable, pinned
        search_path, grants: never anon), the view (the same seven columns, security_barrier, HQ unchanged), the ONE
        policy, the rollback, NOT RUN;
     2. RUNS a row-security model built FROM 277's SQL TEXT (each condition of the helper is on only while its line is in
        the file, and the view and policy subtract the held venues only while their text says so) for every login:
        the host's own login running / paused / setting up / ended / HQ billing off, a host at another host's pub,
        a team host given or not given the pub, a team host whose owner is paused, a host at a venue with its own
        account, a host-role login that is no host plan's, a held host who is also the pub's owner, the pub's owner,
        HQ, anon, the service role; with 208's text as the CONTROL (the paused host must read names there);
     3. AGREEMENT: for every host staff row in the fixture, the database's "held" equals the REAL game Worker's
        venueHostPubGameHold (tools/rig-game-worker.js) refusing it (host_plan_not_running or host_pub_not_on_plan);
     4. RUNS the shipped loadAllMembers out of members/host.html against the 277 model, and the shipped startDraw: a
        host's empty list asks the REAL membersRulesGate (the paused words, or tonight's pick inside the 6-hour carry-on),
        with nothing sent to the TV first; an owner's empty list keeps the page's words;
     5. RUNS the Worker's host routes that answer member or winner names (members draw gate, draw record download,
        purchase raffle gate for state / entrants / draw, purchase raffle record) for a paused host, a running host,
        the pub's owner and HQ, and reads the api Worker's /account/draw-log and /account/nights owner gate.
   Run from the repo root:  jsc venueplay-backend/worker/paused-host-members-277.test.js */
load('tools/rig-game-worker.js');

var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }
function strip(sql) { return sql.replace(/--[^\n]*/g, ''); }
function norm(s) { return String(s).replace(/\s+/g, ' ').trim(); }

var SQL = readFile('venueplay-backend/supabase/venueplay-277-paused-host-no-member-names.sql');
var SQL208 = readFile('venueplay-backend/supabase/venueplay-208-hq-no-member-contacts.sql');
var HOSTPAGE = readFile('venueplay/app/members/host.html');
var API = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var BASE = JSON.parse(readFile('venueplay-backend/supabase/RLS-BASELINE.json'));
var NAMES = ['id', 'roster_id', 'member_number', 'first_name', 'last_name', 'status', 'updated_at'];

/* ---------------------------------------------------------------- 1. the migration */
section('1. migration 277');
var body = strip(SQL);
var g0 = SQL.indexOf('-- VP-STAGING-GUARD-BEGIN'), g1 = SQL.indexOf('-- VP-STAGING-GUARD-END');
check('the TEST guard block comes before any statement, and names the TEST project',
  g0 > 0 && g1 > g0 && SQL.slice(g0, g1).indexOf("project_ref = ''rkfaftxgzpsmmrzudlqy''") > 0 && strip(SQL.slice(0, g0)).trim() === '');
check('the header says NOT RUN and names its number', /^-- NOT RUN\. WRITTEN ONLY\./m.test(SQL) && /^-- NUMBER 277:/m.test(SQL));
var live = body.slice(body.indexOf('$guard$;') + 8).trim();
check('the pasted part is one transaction, lock_timeout first, schema reload after commit, then the view\'s settings shown',
  /^begin;\s*set local lock_timeout = '5s';\s*do \$pre\$/.test(live)
  && /commit;\s*notify pgrst, 'reload schema';\s*select c\.relname, c\.reloptions from pg_class c where c\.oid = 'public\.v_vp_members_list'::regclass;\s*$/.test(live), live.slice(-200));
var pre = /do \$pre\$([\s\S]*?)\$pre\$;/.exec(live);
check('a refusal block runs before any change', !!pre && live.indexOf(pre[0]) < live.indexOf('create or replace function'));
check('it refuses without the names view, the host plan tables (235, 262) or the draw tables',
  !!pre && /to_regclass\('public\.v_vp_members_list'\) is null/.test(pre[1]) && /to_regclass\('public\.vp_host_accounts'\) is null or to_regclass\('public\.vp_host_venues'\) is null/.test(pre[1])
  && /to_regclass\('public\.vp_host_team'\) is null/.test(pre[1]) && /to_regclass\('public\.vp_member_draw_results'\) is null/.test(pre[1]));
check('it refuses unless all 16 columns the helper reads are there', !!pre && /\) <> 16 then\s*raise exception 'REFUSED/.test(pre[1]));
check('it refuses if the names view names more than the seven names columns', !!pre && /a\.attname::text not in \('id', 'roster_id', 'member_number', 'first_name', 'last_name', 'status', 'updated_at'\)/.test(pre[1]));
/* SHOULD-2 (review 28 Dec): CREATE OR REPLACE VIEW replaces the view's whole settings list, so a security_invoker set on
   live by hand would be silently taken off. The preflight refuses any setting but security_barrier, BEFORE the replace. */
check('it refuses if the names view carries any setting but security_barrier, before the view is replaced',
  !!pre && /select string_agg\(o, ', ' order by o\) into extra\s+from pg_class c, unnest\(coalesce\(c\.reloptions, '\{\}'::text\[\]\)\) o\s+where c\.oid = 'public\.v_vp_members_list'::regclass and o not like 'security\\_barrier=%';\s+if extra is not null then\s+raise exception 'REFUSED: /.test(pre[1])
  && live.indexOf(pre[0]) < live.indexOf('create or replace view'), pre && pre[1].slice(-600));
var opts = /do \$opts\$([\s\S]*?)\$opts\$;/.exec(live);
check('after the replace, inside the transaction: the view must come back with security_barrier and nothing else, or the paste is undone',
  !!opts && /if \(select c\.reloptions from pg_class c where c\.oid = 'public\.v_vp_members_list'::regclass\) is distinct from array\['security_barrier=true'\] then\s+raise exception 'REFUSED: /.test(opts[1])
  && live.indexOf('create or replace view') < live.indexOf(opts[0]) && live.indexOf(opts[0]) < live.indexOf('commit;'), opts && opts[1]);
var fn = /create or replace function public\.vp_host_plan_held_venue_ids\(\)\s*returns setof uuid\s*language sql\s*stable\s*security definer\s*set search_path = ''\s*as \$fn\$([\s\S]*?)\$fn\$;/.exec(live);
check('the helper: setof uuid, sql, stable, security definer, search_path pinned empty', !!fn);
var FN = fn ? fn[1] : '';
check('the helper reads the signed-in login only (auth.uid()), every table schema-qualified',
  /where s\.auth_user_id = auth\.uid\(\)/.test(FN) && !/\bfrom (?!public\.)\w+/.test(FN) && !/\bjoin (?!public\.)\w+/.test(FN), FN.slice(0, 120));
check('the helper never says "or true", "union" or a bare "true" join', !/\bor true\b|\bunion\b|on true\b/i.test(FN));
var grants = live.match(/(grant|revoke)[^;]*vp_host_plan_held_venue_ids[^;]*;/g) || [];
check('the helper: revoked from public, anon, authenticated; run by authenticated and service_role only; never anon',
  grants.length === 3 && /^revoke all on function public\.vp_host_plan_held_venue_ids\(\) from public, anon, authenticated;$/.test(grants[0])
  && grants[1] === 'grant execute on function public.vp_host_plan_held_venue_ids() to authenticated;' && grants[2] === 'grant execute on function public.vp_host_plan_held_venue_ids() to service_role;', grants);
var view = /create or replace view public\.v_vp_members_list with \(security_barrier = true\) as\s*select ([\s\S]*?)\s+from public\.vp_members m([\s\S]*?);/.exec(live);
check('the view is made again with security_barrier', !!view);
var VCOLS = view ? view[1].split(',').map(function (c) { return c.trim().replace(/^m\./, ''); }) : [];
check('the view names exactly the seven names columns, in 208\'s order', VCOLS.join(',') === NAMES.join(','), VCOLS);
var VWHERE = view ? norm(view[2]) : '';
var v208 = /create or replace view public\.v_vp_members_list[^;]*?\bas\s+select([\s\S]*?)\bfrom public\.vp_members m([\s\S]*?);/i.exec(strip(SQL208));
check('208\'s view had the same seven columns (nothing added by 277)', !!v208 && v208[1].split(',').map(function (c) { return c.trim().replace(/^m\./, ''); }).join(',') === NAMES.join(','));
check('HQ is unchanged: "or public.vp_is_platform_admin()" stays the view\'s last clause', /\) or public\.vp_is_platform_admin\(\)$/.test(VWHERE), VWHERE);
var vg = live.match(/(grant|revoke)[^;]*v_vp_members_list[^;]*;/g) || [];
check('the view\'s grants re-said as 208: revoke all, select to authenticated and service_role, never anon',
  vg.length === 3 && vg[0] === 'revoke all on public.v_vp_members_list from public, anon, authenticated;' && vg[1] === 'grant select on public.v_vp_members_list to authenticated;' && vg[2] === 'grant select on public.v_vp_members_list to service_role;', vg);
var pols = live.match(/create policy [^;]*;/g) || [];
check('exactly one policy is made, the draw results host read, and the old one is dropped first',
  pols.length === 1 && /^create policy vp_member_draw_results_host_select on public\.vp_member_draw_results\s+for select to authenticated\s+using/.test(pols[0])
  && live.indexOf('drop policy if exists vp_member_draw_results_host_select on public.vp_member_draw_results;') >= 0
  && live.indexOf('drop policy if exists vp_member_draw_results_host_select') < live.indexOf('create policy'), pols);
var PUSING = pols.length ? norm(pols[0]) : '';
check('the admin policy (272) is not touched', live.indexOf('vp_member_draw_results_admin_select') < 0);
check('no other table, grant or policy is changed', (live.match(/\b(alter table|create table|drop table|drop view|drop function)\b/g) || []).length === 0);
check('the rollback puts back 208\'s view and drops the helper',
  /--   drop function if exists public\.vp_host_plan_held_venue_ids\(\);/.test(SQL) && /--      where r\.venue_id in \(select public\.vp_staff_venue_ids\(\)\)\n--         or public\.vp_is_platform_admin\(\);/.test(SQL));
check('the baseline still records the policy 277 narrows (live today)', !!BASE.policies['vp_member_draw_results.vp_member_draw_results_host_select']);

/* ---------------------------------------------------------------- 2. the row-security model, from 277's text */
/* Each condition of the helper is applied only while its line is in the file, so a line taken out or loosened changes
   what the model lets through (and the agreement in part 3 goes red). */
var C = {
  uid: /where s\.auth_user_id = auth\.uid\(\)/.test(FN),
  hostRole: /and s\.role = 'host'\n/.test(FN),
  noFounding: /and v\.founding_id is null\n/.test(FN),
  noGroup: /and v\.group_id is null\n/.test(FN),
  notOwnerMgr: /and not exists \(select 1 from public\.vp_venue_staff o\s+where o\.auth_user_id = s\.auth_user_id and o\.venue_id = s\.venue_id and o\.role in \('owner', 'manager'\)\)/.test(FN),
  planLogin: /and \(exists \(select 1 from public\.vp_host_accounts a where a\.auth_user_id = s\.auth_user_id\)\s+or exists \(select 1 from public\.vp_host_team t where t\.auth_user_id = s\.auth_user_id\)\)/.test(FN),
  linkHere: /where l\.venue_id = s\.venue_id\n/.test(FN),
  linkActive: /and l\.status = 'active'\n/.test(FN),
  hostActive: /and h\.status = 'active'\n/.test(FN),
  planOn: /and h\.plan_on is true\n/.test(FN),
  own: /and \(h\.auth_user_id = s\.auth_user_id\n/.test(FN),
  team: /or exists \(select 1 from public\.vp_host_team t\s+where t\.host_id = h\.id and t\.auth_user_id = s\.auth_user_id\s+and s\.venue_id = any \(t\.venue_ids\)\)\)\)/.test(FN),
  // MUST-1 (review 28 Dec): the hold is "NO running link". Flipped to "and exists", every running host is held and every
  // paused host reads names; the model then holds the running ones (below), and part 3 disagrees with the Worker.
  notRunning: /\n     and not exists \(select 1\s+from public\.vp_host_venues l\n/.test(FN)
};
var RUNNING_HOLDS = /\n     and exists \(select 1\s+from public\.vp_host_venues l\n/.test(FN);   // the rule inverted
var VIEW_MINUS = /\(r\.venue_id in \(select public\.vp_staff_venue_ids\(\)\) and r\.venue_id not in \(select public\.vp_host_plan_held_venue_ids\(\)\)\)/.test(VWHERE);
var POL_MINUS = /where d\.venue_id in \(select public\.vp_staff_venue_ids\(\)\) and d\.venue_id not in \(select public\.vp_host_plan_held_venue_ids\(\)\)/.test(PUSING);
check('the model found every condition of the helper in the file', Object.keys(C).every(function (k) { return C[k]; }), C);
check('the model found the held venues taken out of the view and of the policy', VIEW_MINUS && POL_MINUS, [VIEW_MINUS, POL_MINUS]);

function U(n) { var h = ('000000000000' + n.toString(16)).slice(-12); return 'aaaaaaaa-0000-4000-8000-' + h; }
var OWNER = U(1), ADMIN_U = U(2), H_RUN = U(10), H_PAUSE = U(11), H_PEND = U(12), H_END = U(13), H_OFF = U(14), H_B = U(15), H_Q = U(16);
var MATE = U(20), MATE_NOT = U(21), MATE_P = U(22), PLAIN = U(30);
var A_RUN = U(110), A_PAUSE = U(111), A_PEND = U(112), A_END = U(113), A_OFF = U(114), A_B = U(115), A_Q = U(116);
var V_RUN = U(210), V_PAUSE = U(211), V_PEND = U(212), V_END = U(213), V_OFF = U(214), V_B = U(215), V_OWN = U(216), V_Q = U(217), V_RUN2 = U(218);
var V_GRP = U(219), V_MKT = U(220);   // NIT-3: a venue in a group of its own; a pub where a host plan login is the pub's marketing login
var ALLV = [V_RUN, V_PAUSE, V_PEND, V_END, V_OFF, V_B, V_OWN, V_Q, V_RUN2, V_GRP, V_MKT];
var LOGINNAME = {};
LOGINNAME[OWNER] = 'the pub owner'; LOGINNAME[ADMIN_U] = 'HQ'; LOGINNAME[H_RUN] = 'running host'; LOGINNAME[H_PAUSE] = 'paused host'; LOGINNAME[H_PEND] = 'setting-up host';
LOGINNAME[H_END] = 'ended host'; LOGINNAME[H_OFF] = 'host, HQ billing off'; LOGINNAME[H_B] = 'host B'; LOGINNAME[H_Q] = 'paused host who also owns its pub';
LOGINNAME[MATE] = 'team host given'; LOGINNAME[MATE_NOT] = 'team host not given'; LOGINNAME[MATE_P] = 'team host of the paused host'; LOGINNAME[PLAIN] = 'host-role login, no plan';
function venueName(v) { return ({})[v] || ['V_RUN', 'V_PAUSE', 'V_PEND', 'V_END', 'V_OFF', 'V_B', 'V_OWN', 'V_Q', 'V_RUN2', 'V_GRP', 'V_MKT'][ALLV.indexOf(v)]; }
function fixture() {
  var venues = ALLV.map(function (v) { return { id: v, name: venueName(v), slug: venueName(v).toLowerCase(), status: 'active', au_state: 'NSW', postcode: '2000', timezone: 'Australia/Sydney',
    founding_id: v === V_OWN ? U(900) : null, group_id: v === V_GRP ? U(901) : null, terms_required: false, compliance_accepted_at: '2026-09-10T01:00:00Z', purchase_raffle_on: true, created_at: '2026-01-01T00:00:00Z' }; });
  var staff = [];
  ALLV.forEach(function (v, i) { staff.push({ id: 'own-' + i, venue_id: v, auth_user_id: OWNER, role: 'owner' }); });
  function hs(uid, v) { staff.push({ id: 'h-' + staff.length, venue_id: v, auth_user_id: uid, role: 'host' }); }
  hs(H_RUN, V_RUN); hs(H_RUN, V_RUN2); hs(H_RUN, V_B);                       // V_B: a stale row at host B's pub
  hs(H_PAUSE, V_PAUSE); hs(H_PAUSE, V_OWN);                                   // V_OWN: a venue with its own account
  hs(H_PEND, V_PEND); hs(H_END, V_END); hs(H_RUN, V_END);   // V_END: the running host's own link there ENDED, the row left behind
  hs(H_OFF, V_OFF); hs(H_B, V_B);
  hs(H_Q, V_Q); staff.push({ id: 'q-own', venue_id: V_Q, auth_user_id: H_Q, role: 'manager' });
  hs(MATE, V_RUN); hs(MATE_NOT, V_RUN2); hs(MATE_P, V_PAUSE); hs(PLAIN, V_RUN);
  hs(H_PAUSE, V_GRP);                                                         // V_GRP: a venue in a group (its own people)
  staff.push({ id: 'mkt', venue_id: V_MKT, auth_user_id: H_PEND, role: 'marketing' });   // V_MKT: no link; the pub's own marketing role
  var accts = [{ id: A_RUN, auth_user_id: H_RUN, status: 'active', plan_on: true }, { id: A_PAUSE, auth_user_id: H_PAUSE, status: 'paused', plan_on: true },
    { id: A_PEND, auth_user_id: H_PEND, status: 'pending', plan_on: false }, { id: A_END, auth_user_id: H_END, status: 'ended', plan_on: true },
    { id: A_OFF, auth_user_id: H_OFF, status: 'active', plan_on: false }, { id: A_B, auth_user_id: H_B, status: 'active', plan_on: true },
    { id: A_Q, auth_user_id: H_Q, status: 'paused', plan_on: true }];
  var links = [[A_RUN, V_RUN, 'active'], [A_RUN, V_RUN2, 'active'], [A_PAUSE, V_PAUSE, 'active'], [A_PAUSE, V_OWN, 'active'], [A_PEND, V_PEND, 'active'],
    [A_END, V_END, 'ended'], [A_RUN, V_END, 'ended'], [A_OFF, V_OFF, 'active'], [A_B, V_B, 'active'], [A_Q, V_Q, 'active']].map(function (x, i) { return { id: 'l' + i, host_id: x[0], venue_id: x[1], status: x[2], games: ['trivia'] }; });
  var team = [{ host_id: A_RUN, auth_user_id: MATE, venue_ids: [V_RUN] }, { host_id: A_RUN, auth_user_id: MATE_NOT, venue_ids: [V_RUN] }, { host_id: A_PAUSE, auth_user_id: MATE_P, venue_ids: [V_PAUSE] }];
  var rosters = ALLV.map(function (v, i) { return { id: 'r' + i, venue_id: v, name: 'Members' }; });
  var members = [];
  rosters.forEach(function (r, i) { for (var k = 1; k <= 3; k++) members.push({ id: 'm' + i + '-' + k, roster_id: r.id, member_number: k, first_name: 'F' + i + k, last_name: 'L' + i + k, status: 'valid', updated_at: '2026-12-01T00:00:00Z', email: 'm' + i + k + '@example.invalid', mobile: '+6149157' + i + k }); });
  var draws = ALLV.map(function (v, i) { return { id: U(300 + i), venue_id: v, roster_id: 'r' + i, name: 'Thursday draw' }; });
  var results = draws.map(function (d, i) { return { id: 'dr' + i, draw_id: d.id, member_id: 'm' + i + '-1', member_number: 1, winner_name: 'F' + i + '1 L', outcome: 'claimed', drawn_at: '2026-09-01T09:00:00.000Z' }; });
  return { vp_venues: venues, vp_venue_staff: staff, vp_host_accounts: accts, vp_host_venues: links, vp_host_team: team, vp_member_rosters: rosters, vp_members: members,
    vp_member_draws: draws, vp_member_draw_results: results, vp_gaming_declarations: ALLV.map(function (v) { return { venue_id: v, format: 'members', declared_at: '2026-09-19T08:00:00.000Z', category_claimed: 'members draw' }; }),
    vp_purchase_raffles: [], vp_purchase_raffle_draws: [], vp_purchase_raffle_entrants: [], vp_venue_settings: [], vp_admin_audit: [], vp_platform_admins: [{ auth_user_id: ADMIN_U, role: 'owner' }] };
}
var F = fixture();
function staffVenueIds(uid) { return F.vp_venue_staff.filter(function (s) { return s.auth_user_id === uid; }).map(function (s) { return s.venue_id; }); }
function heldVenueIds(uid) {   // 277's helper, condition by condition from the text
  return F.vp_venue_staff.filter(function (s) {
    if (C.uid && s.auth_user_id !== uid) return false;
    if (!C.uid) return false;
    if (C.hostRole && s.role !== 'host') return false;
    var v = F.vp_venues.filter(function (x) { return x.id === s.venue_id; })[0];
    if (!v) return false;
    if (C.noFounding && v.founding_id != null) return false;
    if (C.noGroup && v.group_id != null) return false;
    if (C.notOwnerMgr && F.vp_venue_staff.some(function (o) { return o.auth_user_id === s.auth_user_id && o.venue_id === s.venue_id && (o.role === 'owner' || o.role === 'manager'); })) return false;
    if (C.planLogin && !(F.vp_host_accounts.some(function (a) { return a.auth_user_id === s.auth_user_id; }) || F.vp_host_team.some(function (t) { return t.auth_user_id === s.auth_user_id; }))) return false;
    var running = F.vp_host_venues.some(function (l) {
      if (C.linkHere && l.venue_id !== s.venue_id) return false;
      if (C.linkActive && l.status !== 'active') return false;
      var h = F.vp_host_accounts.filter(function (x) { return x.id === l.host_id; })[0];
      if (!h) return false;
      if (C.hostActive && h.status !== 'active') return false;
      if (C.planOn && h.plan_on !== true) return false;
      var own = C.own ? h.auth_user_id === s.auth_user_id : false;
      var team = C.team ? F.vp_host_team.some(function (t) { return t.host_id === h.id && t.auth_user_id === s.auth_user_id && t.venue_ids.indexOf(s.venue_id) >= 0; }) : false;
      return (C.own || C.team) ? (own || team) : true;
    });
    return C.notRunning ? !running : (RUNNING_HOLDS ? running : true);
  }).map(function (s) { return s.venue_id; });
}
function isAdmin(uid) { return uid === ADMIN_U; }
function visibleVenues(uid, minus) {
  var held = minus ? heldVenueIds(uid) : [];
  return staffVenueIds(uid).filter(function (v) { return held.indexOf(v) < 0; });
}
function viewRead(uid, minus) {   // v_vp_members_list as this login: names only
  if (uid === 'anon') return null;
  if (uid === 'service') return F.vp_members.slice();
  var vs = visibleVenues(uid, minus);
  return F.vp_members.filter(function (m) {
    var r = F.vp_member_rosters.filter(function (x) { return x.id === m.roster_id; })[0];
    return vs.indexOf(r.venue_id) >= 0 || isAdmin(uid);
  }).map(function (m) { var o = {}; VCOLS.forEach(function (c) { o[c] = m[c]; }); return o; });
}
function resultsRead(uid, minus) {   // vp_member_draw_results through the host policy only (HQ's admin policy is 272's)
  if (uid === 'anon' || uid === 'service') return uid === 'service' ? F.vp_member_draw_results.slice() : [];
  var vs = visibleVenues(uid, minus);
  var ids = F.vp_member_draws.filter(function (d) { return vs.indexOf(d.venue_id) >= 0; }).map(function (d) { return d.id; });
  return F.vp_member_draw_results.filter(function (r) { return ids.indexOf(r.draw_id) >= 0; });
}
function venuesOf(rows) { var out = []; rows.forEach(function (m) { var r = F.vp_member_rosters.filter(function (x) { return x.id === m.roster_id; })[0]; if (out.indexOf(r.venue_id) < 0) out.push(r.venue_id); }); return out.sort(); }
function resVenues(rows) { var out = []; rows.forEach(function (x) { var d = F.vp_member_draws.filter(function (y) { return y.id === x.draw_id; })[0]; if (out.indexOf(d.venue_id) < 0) out.push(d.venue_id); }); return out.sort(); }
function same(a, b) { return a.slice().sort().join(',') === b.slice().sort().join(','); }

section('2. who reads which pub\'s member names (277 model; 208 as the control)');
check('CONTROL, 208: the paused host reads its pub\'s member names (the hole)', venuesOf(viewRead(H_PAUSE, false)).indexOf(V_PAUSE) >= 0);
check('CONTROL, 208: the paused host reads its pub\'s draw winners\' names', resVenues(resultsRead(H_PAUSE, false)).indexOf(V_PAUSE) >= 0);
var MIN = VIEW_MINUS, PMIN = POL_MINUS;
var cases = [
  // login, venues it must read names at, why
  [H_RUN, [V_RUN, V_RUN2], 'the running host reads its two pubs, never host B\'s pub where it has a stale row, never a pub whose link to it ended'],
  [H_PAUSE, [V_OWN, V_GRP], 'the PAUSED host reads nothing at its plan\'s pub; only the venue with its own account and the venue in a group (their owners decide)'],
  [H_PEND, [V_MKT], 'a host still setting up reads nothing as a host; only the pub where it is the pub\'s own marketing login'],
  [H_END, [], 'an ended host whose staff row was left behind reads nothing'],
  [H_OFF, [], 'a host with HQ billing off (plan_on false) reads nothing'],
  [H_B, [V_B], 'host B reads its own running pub'],
  [H_Q, [V_Q], 'a paused host who is also the pub\'s manager keeps the pub\'s own rights'],
  [MATE, [V_RUN], 'a team host given the pub, owner running: reads it'],
  [MATE_NOT, [], 'a team host NOT given the pub reads nothing there'],
  [MATE_P, [], 'a team host whose owner is paused reads nothing'],
  [PLAIN, [V_RUN], 'a host-role login that is no host plan\'s reads as before'],
  [OWNER, ALLV, 'the pub owner reads every one of its pubs, as before']
];
cases.forEach(function (c) {
  var got = venuesOf(viewRead(c[0], MIN));
  check('names view: ' + LOGINNAME[c[0]] + ': ' + c[2], same(got, c[1]), got.map(venueName));
  var gr = resVenues(resultsRead(c[0], PMIN));
  check('draw results: ' + LOGINNAME[c[0]] + ': the same pubs', same(gr, c[1]), gr.map(venueName));
});
var hq = viewRead(ADMIN_U, MIN);
check('names view: HQ reads names at every venue (unchanged)', same(venuesOf(hq), ALLV), venuesOf(hq).length);
check('names view: nobody ever gets a contact column', [H_RUN, OWNER, ADMIN_U].every(function (u) { return viewRead(u, MIN).every(function (r) { return !('email' in r) && !('mobile' in r); }); }));
check('names view: anon refused, service role every row', viewRead('anon', MIN) === null && viewRead('service', MIN).length === F.vp_members.length);

/* ---------------------------------------------------------------- 3. the database agrees with the Worker */
section('3. the database\'s "held" equals the real game Worker\'s venueHostPubGameHold, for every host and marketing staff row');
var chain = (async function () {
  DB = fixture(); ENV.VPH_HOST_PLAN = '1';
  var rows = F.vp_venue_staff.filter(function (s) { return s.role === 'host' || s.role === 'marketing'; });
  var disagree = [], heldN = 0;
  for (var i = 0; i < rows.length; i++) {
    var s = rows[i];
    var hp = await venueHostPubGameHold(ENV, s.venue_id, s.auth_user_id, null, null, { tick: false });
    var w = !!(hp && (hp.code === 'host_plan_not_running' || hp.code === 'host_pub_not_on_plan'));
    var d = heldVenueIds(s.auth_user_id).indexOf(s.venue_id) >= 0;
    if (d) heldN++;
    if (w !== d) disagree.push(LOGINNAME[s.auth_user_id] + ' at ' + venueName(s.venue_id) + ': worker ' + (hp ? hp.code : 'null') + ', database ' + (d ? 'held' : 'reads'));
  }
  check('every one of the ' + rows.length + ' host and marketing staff rows: the same answer', disagree.length === 0, disagree);
  check('the fixture has a group venue and a marketing row (NIT-3)', rows.some(function (s) { return s.venue_id === V_GRP; }) && rows.some(function (s) { return s.role === 'marketing'; }));
  check('and the fixture holds some and lets some read (it can tell)', heldN >= 6 && heldN <= rows.length - 4, heldN);

  /* ---------------------------------------------------------------- 4. the members console */
  section('4. members/host.html loadAllMembers against the 277 model');
  var mHost = /function loadAllMembers\(ids\)\{[\s\S]*?\n  \}/.exec(HOSTPAGE);
  check('loadAllMembers is in host.html', !!mHost);
  function client(uid, log) {
    return { from: function (rel) {
      var cols = '*', ids = [], lo = 0, hi = 1e9;
      var q = { select: function (c) { cols = c; return q; }, in: function (k, v) { ids = v; return q; }, order: function () { return q; }, range: function (a, b) { lo = a; hi = b; return q; },
        then: function (ok, bad) {
          log.push(rel);
          var rows = rel === 'v_vp_members_list' ? viewRead(uid, MIN) : (rel === 'vp_members' ? (uid === OWNER ? F.vp_members.slice() : []) : null);
          var res = rows ? { data: rows.filter(function (m) { return ids.indexOf(m.roster_id) >= 0; }).slice(lo, hi + 1), error: null } : { error: { message: 'unexpected ' + rel } };
          return Promise.resolve(res).then(ok, bad);
        } };
      return q;
    } };
  }
  function loadFail(what) { return new Error('could not load ' + what); }
  async function runConsole(uid, venue) {
    var log = [];
    var loadAllMembers = (0, eval)('(function (client, loadFail) { ' + mHost[0] + '\n  return loadAllMembers; })')(client(uid, log), loadFail);
    var r = F.vp_member_rosters.filter(function (x) { return x.venue_id === venue; }).map(function (x) { return x.id; });
    try { return { rows: await loadAllMembers(r), log: log }; } catch (e) { return { error: String(e), log: log }; }
  }
  var x = await runConsole(H_PAUSE, V_PAUSE);
  check('the paused host\'s console gets nobody, and no load error', x.rows && x.rows.length === 0 && !x.error, x);
  x = await runConsole(H_RUN, V_RUN);
  check('the running host\'s console gets the pub\'s three members by name', x.rows && x.rows.length === 3 && !('email' in x.rows[0]), x.rows && x.rows.length);
  x = await runConsole(OWNER, V_PAUSE);
  check('the pub owner\'s console at the paused host\'s pub still gets its members', x.rows && x.rows.length === 3, x.rows && x.rows.length);
  x = await runConsole(MATE_P, V_PAUSE);
  check('the paused host\'s team host gets nobody', x.rows && x.rows.length === 0, x);

  /* ---------------------------------------------------------------- 4b. the Draw button with an empty list */
  /* SHOULD-1 (review 28 Dec): the console stopped an empty list itself with "Enable at least one member" before asking the
     Worker, so after 277 a paused host never saw the paused words, and a host paused mid-night lost the Worker's 6-hour
     carry-on after a reload. The SHIPPED startDraw runs here; its "/host/members/draw" goes to the REAL membersRulesGate. */
  section('4b. members/host.html startDraw: a host\'s empty list asks the Worker; nothing reaches the TV first');
  function liftFn(src, name) {
    var i = src.indexOf('function ' + name + '(');
    if (i < 0) throw new Error('cannot find ' + name + ' in host.html');
    var dd = 0, k = src.indexOf('{', i);
    do { if (src[k] === '{') dd++; else if (src[k] === '}') dd--; k++; } while (dd > 0 && k < src.length);
    return src.slice(i, k);
  }
  var SD = ['startDraw', 'saveDrawing', 'roundOf', 'mdKey', 'clearRound'].map(function (n) { return liftFn(HOSTPAGE, n); }).join('\n');   // the winner is saved on the device as the answer lands (29 Dec 2026); no localStorage here, which both allow for
  var PAGE_EMPTY = 'No active members to draw from. Enable at least one member.';
  var GAMESRC = readFile('venueplay-backend/worker/venueplay-game.js');
  var pm = /\nconst HOST_PUB_PAUSED_MSG = '((?:[^'\\]|\\.)*)';/.exec(GAMESRC);
  var PAUSED_WORDS = pm ? pm[1].replace(/\\'/g, "'") : '(HOST_PUB_PAUSED_MSG not found in venueplay-game.js)';
  async function console2(uid, venue, canManage) {
    WHO = uid; DB = fixture(); ENV.VPH_HOST_PLAN = '1';
    var drawRow = DB.vp_member_draws.filter(function (x) { return x.venue_id === venue; })[0];
    var members = (await (async function () { var q = await runConsole(uid, venue); return q.rows || []; })());
    var T = { sent: [], errors: [], api: [], won: null, tvClaimed: 0, order: [] };
    var factory = (0, eval)('(function (T, G, apiPost) {' +
      ' var $ = function (id) { return T[id] || (T[id] = { disabled: false, textContent: "", classList: { toggle: function () {}, add: function () {}, remove: function () {} } }); };' +
      ' var setTimeout = function (fn) { Promise.resolve().then(fn); return 1; };' +
      ' var _drawAgainOk = false, subscribed = true, CD = undefined, VPDrawStyle = undefined, VPRoom = undefined, VP_GAME_API = "", _roomSlug = "", LOAD_FAIL_MSG = "load failed";' +
      ' var TVC = { whenShowing: function (fn) { T.tvClaimed++; T.order.push("claim"); T.busyAtClaim = G.busy && !G.tvWait; fn(true); } };' +
      ' function alreadyDrawnTonight() { return false; } function askDrawAgain() {}' +
      ' function curDraw() { return G.draws[0]; } function activeMembers() { return G.members.filter(function (m) { return m.status === "valid"; }); }' +
      ' function hostError(m) { T.errors.push(m); } function send(m) { T.sent.push(m); } function sendState() { T.sent.push({ t: "state" }); } function sendIdle() { T.sent.push({ t: "idle" }); }' +
      ' function clearTimers() {} function hideWinnerCard() {} function syncStep() {} function drawBtnIdle() {} function rulesAgain() {}' +
      ' function revealWinner(r) { T.order.push("reveal"); T.won = r; G.busy = false; }\n' + SD + '\n return startDraw; })');
    var G2 = { busy: false, round: null, loadFailed: false, canManage: canManage, draws: [drawRow], members: members };
    var startDraw = factory(T, G2, function (path, body) {
      T.api.push(path); T.order.push('api');
      return (async function () {
        var g = await membersRulesGate(ENV, json, uid, body.draw_id);
        if (g) { var e = new Error(g.body.error); e.status = g.status; throw e; }
        return { draw_id: body.draw_id, member_number: 1, winner_name: 'tonight\'s pick' };   // the Worker's own pick (not modelled)
      })();
    });
    return { T: T, G: G2, DBref: DB, startDraw: startDraw, members: members };
  }
  async function settle() { for (var i = 0; i < 2000; i++) await Promise.resolve(); }
  var k1 = await console2(H_PAUSE, V_PAUSE, false);
  k1.startDraw(); await settle();
  check('the paused host\'s list is empty after 277 (the starting point)', k1.members.length === 0, k1.members.length);
  check('the paused host taps Draw on an empty list: the Worker is asked', k1.T.api.indexOf('/host/members/draw') >= 0, k1.T.api);
  check('and the host sees the Worker\'s paused words, never "Enable at least one member"',
    k1.T.errors.length === 1 && k1.T.errors[0] === PAUSED_WORDS, k1.T.errors);
  check('and nothing took the TV: no claim, no spin, no state, no idle; only count_off, so a countdown at 0:00 leaves the wall',
    k1.T.sent.length === 1 && k1.T.sent[0].t === 'count_off' && k1.T.tvClaimed === 0, k1.T.sent);
  /* Paused mid-night: tonight's draw was picked from an hour ago. The Worker's carry-on (review 856 S2) lets the pick go on. */
  var k2 = await console2(H_PAUSE, V_PAUSE, false);
  var dV = k2.DBref.vp_member_draws.filter(function (x) { return x.venue_id === V_PAUSE; })[0].id;
  k2.DBref.vp_member_draw_results.push({ id: 'late', draw_id: dV, member_id: 'm1-2', member_number: 2, winner_name: 'F12 L', outcome: 'rolled_over', drawn_at: new Date(Date.now() - 3600000).toISOString() });
  k2.startDraw(); await settle();
  check('a host paused mid-night, page reloaded, list empty: the Worker\'s carry-on still lets tonight\'s draw pick', !!k2.T.won && k2.T.errors.length === 0, [k2.T.errors, k2.T.won]);
  check('and the TV is claimed once, AFTER the Worker\'s yes and before the winner is shown', k2.T.tvClaimed === 1 && k2.T.order.join() === 'api,claim,reveal', k2.T.order);
  check('while the TV comes over the picked draw counts as running (busy, not tvWait): End game cannot drop the winner', k2.T.busyAtClaim === true, k2.T.busyAtClaim);
  var k3 = await console2(OWNER, V_PAUSE, true);
  k3.G.members = [];
  k3.startDraw(); await settle();
  check('CONTROL: the pub owner with an empty list gets the page\'s words (it can enable members), and the Worker is not asked',
    k3.T.errors.length === 1 && k3.T.errors[0] === PAGE_EMPTY && k3.T.api.length === 0, [k3.T.errors, k3.T.api]);
  var k4 = await console2(H_RUN, V_RUN, false);
  k4.startDraw(); await settle();
  check('CONTROL: the running host with its members: the TV is claimed and the spin is sent, then the draw goes ahead',
    k4.members.length === 3 && k4.T.tvClaimed === 1 && k4.T.sent.some(function (m) { return m.t === 'drawing'; }) && !!k4.T.won, [k4.T.tvClaimed, k4.T.sent.map(function (m) { return m.t; }), k4.T.won]);

  /* ---------------------------------------------------------------- 5. the Worker routes */
  section('5. the Worker routes that answer member or winner names: paused host, running host, pub owner, HQ');
  var STAFFROW = function (uid, venueId) { return DB.vp_venue_staff.filter(function (s) { return s.auth_user_id === uid && s.venue_id === venueId; }).sort(function (a, b) { return a.role === 'host' ? 1 : -1; })[0]; };
  var WHO = null;
  verifyHostJwt = async function () { return WHO; };
  requireStaff = async function (env, uid, venueId) {
    if (uid === ADMIN_U) return { id: null, role: 'owner', venue_id: venueId, is_admin: true, auth_user_id: uid };
    var s = STAFFROW(uid, venueId); if (!s) throw httpError(403, 'Not authorised: you are not staff at this venue');
    return Object.assign({ permissions: {} }, s);
  };
  async function tryIt(f) { try { var r = await f(); return r && r.status ? r : { status: 200, body: r || {} }; } catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; } }
  function req(url) { return { url: url, headers: { get: function () { return ''; } } }; }
  var MD = function (v) { return DB.vp_member_draws.filter(function (d) { return d.venue_id === v; })[0].id; };
  async function routes(uid, venue) {
    WHO = uid; DB = fixture(); ENV.VPH_HOST_PLAN = '1';
    var o = {};
    o.gate = await tryIt(async function () { return (await membersRulesGate(ENV, json, uid, MD(venue))) || { status: 200, body: { gate: 'passed' } }; });
    o.export = await tryIt(function () { return handleDrawsExport(req('https://game.example/host/draws/export?venue_id=' + venue + '&format=csv'), ENV, json, {}); });
    o.pstate = await tryIt(function () { return praffleGate(ENV, uid, venue, false); });
    o.pentrants = await tryIt(function () { return praffleGate(ENV, uid, venue, true); });
    o.pdraw = await tryIt(function () { return praffleGate(ENV, uid, venue, 'draw'); });
    o.precord = await tryIt(function () { return praffleRecordGate(ENV, uid, venue); });
    return o;
  }
  var PAUSEDCODE = function (r) { return r.status === 403; };
  var p = await routes(H_PAUSE, V_PAUSE);
  check('paused host: members draw start refused, the paused words', p.gate.status === 403 && p.gate.body.code === 'host_plan_not_running', p.gate);
  check('paused host: draw record download (names) refused', p.export.status === 403 && p.export.body.code === 'host_plan_not_running', p.export);
  check('paused host: purchase raffle state, entrants and draw refused', PAUSEDCODE(p.pstate) && PAUSEDCODE(p.pentrants) && PAUSEDCODE(p.pdraw), [p.pstate.status, p.pentrants.status, p.pdraw.status]);
  check('paused host: purchase raffle record refused', p.precord.status === 403, p.precord);
  var t = await routes(MATE_P, V_PAUSE);
  check('the paused host\'s team host: draw start and draw record refused', t.gate.status === 403 && t.export.status === 403, [t.gate.status, t.export.status]);
  var r = await routes(H_RUN, V_RUN);
  check('running host: members draw start passes the host rule', r.gate.status !== 403, r.gate);
  check('running host: draw record download goes ahead', r.export.status === 200, r.export.status);
  check('running host: purchase raffle draw allowed, entrants (contacts) still the pub\'s only', r.pdraw.status === 200 && r.pentrants.status === 403, [r.pdraw.status, r.pentrants.status]);
  check('running host: purchase raffle record (contacts) still the pub\'s only', r.precord.status === 403, r.precord);
  var w = await routes(OWNER, V_PAUSE);
  check('the pub owner at the paused host\'s pub: names and records as before (draw record, purchase raffle state, entrants, record)',
    w.export.status === 200 && w.pstate.status === 200 && w.pentrants.status === 200 && w.precord.status === 200, [w.export.status, w.pstate.status, w.pentrants.status, w.precord.status]);
  check('the pub owner\'s members draw START there is the pub\'s own rule (pub_host_gone: games that came with the host plan pause with it), never the host rule',
    w.gate.status === 403 && w.gate.body.code === 'pub_host_gone', w.gate.body.code);
  var w2 = await routes(OWNER, V_RUN);
  check('the pub owner at the running host\'s pub: members draw start passes', w2.gate.status !== 403, w2.gate);
  var a = await routes(ADMIN_U, V_PAUSE);
  check('HQ at the paused host\'s pub: every route as before', a.gate.status !== 403 && a.export.status === 200 && a.pstate.status === 200 && a.precord.status === 200,
    [a.gate.status, a.export.status, a.pstate.status, a.precord.status]);
  var ow = /\nasync function vpbRequireOwner\([\s\S]*?\n\}\n/.exec(API);
  check('api Worker: /account/draw-log and /account/nights go through vpbRequireOwner, which reads owner and manager rows only (never a host)',
    !!ow && /&role=in\.\(manager,owner\)&select=venue_id,role/.test(ow[0]) && /\nasync function vpbDrawLog\(request, env, json\) \{\n  const o = await vpbRequireOwner\(request, env\);/.test(API)
    && /\nasync function vpbNights\(request, env, json\) \{\n  const o = await vpbRequireOwner\(request, env\);/.test(API));
})().catch(function (e) { bad++; print('  FAIL crashed: ' + e + '\n' + (e && e.stack)); }).then(function () {
  print('');
  if (bad) print(bad + ' of ' + ran + ' CHECKS FAILED'); else print('ALL ' + ran + ' CHECKS PASSED');
});
