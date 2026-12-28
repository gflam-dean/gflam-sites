-- =====================================================================
-- Migration 277: A HOST PLAN LOGIN WHOSE PLAN IS NOT RUNNING AT A PUB READS NO MEMBER NAMES THERE (Jobs row 856 leftover,
-- 28 Dec 2026; ~/venue-enrich/builds/row-856-paused-host-members-28dec.md). Branch r16/paused-host-members-28dec.
-- ---------------------------------------------------------------------
-- NOT RUN. WRITTEN ONLY. Not run on TEST, not run on LIVE. Ships only on Dean's yes. Safe to run more than once.
-- NUMBER 277: 276 is reserved by r16/monthly-email-28dec; 274/275 are on other branches; 277 is free on origin/main
-- dfe492151, every local and remote branch, every zz-* worktree and builds/ (28 Dec 2026).
-- The file as committed carries the VP-STAGING-GUARD block, which REFUSES on the live project: the live run is the
-- statements between the guard's END marker and the end of the file (as for 208, 231, 260 and 272).
--
-- WHAT WAS OPEN. A host plan login has a role 'host' staff row at every pub on its plan (vphStaffEnsure at link time; a
-- team host's at the pubs its owner gave it). The row stays while the plan is paused (no card at the end of the first
-- month, a failed payment, HQ's plan_on switch off, setting up): only ENDING a link removes it (vphStaffRelease). The
-- game Worker refuses such a login the pub's draws (venueHostPubGameHold, row 856: 'host_plan_not_running' /
-- 'host_pub_not_on_plan'), but two reads never pass the Worker; the browser makes them with its own token:
--   * v_vp_members_list (migration 208): number, first and last name, status of every member at the login's staff
--     venues (vp_staff_venue_ids(), any role). The members console (members/host.html loadAllMembers) reads it first.
--   * vp_member_draw_results, policy vp_member_draw_results_host_select: every members draw result at those venues,
--     member_number and winner_name included (no page reads it; a token can).
-- So a paused or lapsed host could keep reading a club's member names.
--
-- WHAT THIS CHANGES. THREE THINGS, nothing else:
--   1. NEW definer helper public.vp_host_plan_held_venue_ids(): the caller's venues where it is held as a host plan
--      login, the SAME rule as the game Worker's venueHostPubGameHold (venueplay-game.js), on the database's side:
--        the caller holds a 'host' staff row at the venue AND no owner or manager row there (the pub's own login keeps
--        everything) AND the venue has no venueplay account or group of its own (founding_id and group_id null) AND
--        the caller IS a host plan login (it owns a vp_host_accounts row or sits on a vp_host_team) AND there is no
--        ACTIVE link (vp_host_venues) at the venue to a host that is status 'active' with plan_on true whose own login
--        is the caller, or whose team row for the caller lists this venue.
--      A host-role login that is no host plan's (HQ added it), an ordinary venue's own host, an owner, a manager and HQ
--      are never in it. Unlike the Worker it cannot "fail open": a read inside one SQL statement either runs or the
--      whole read errors. TWO PLACES IT IS NARROWER THAN THE WORKER, on purpose (it only ever reads LESS):
--        * the switch. The Worker never holds while its VPH_HOST_PLAN switch is off (a Worker variable the database
--          cannot see); this helper holds whatever the switch says. With the switch off a paused host plan login still
--          reads no names, which only narrows.
--        * the Worker's mid-night carry-on (review 856 S2: a members draw picked from in the last 6 hours may be picked
--          from again by a paused host). The helper does NOT copy it: the names stay off. The draw still works, because
--          the pick is the Worker's on the service key and the console asks it (see "THE DRAW BUTTON" below).
--      It can be called by any signed-in login over PostgREST (/rest/v1/rpc/vp_host_plan_held_venue_ids). That is
--      harmless: it reads auth.uid() only, so it answers the caller's OWN held venue ids and nothing about anyone else.
--      An HQ staffer who is not HQ's owner or accounts and ALSO holds a held host plan row at a pub reads no draw results
--      there (272's admin policy is owner and accounts only). The Worker holds that login the same way (its members draw
--      gate reads the staff row, not HQ), so the two agree; left as it is.
--   2. v_vp_members_list (create or replace, the SAME seven columns, security_barrier kept, grants re-said as 208):
--      staff venues MINUS the held ones; HQ (vp_is_platform_admin()) unchanged.
--   3. vp_member_draw_results_host_select (dropped and made again, same command and role): staff venues MINUS the held
--      ones. vp_member_draw_results_admin_select (272) is not touched.
--
-- WHO READS WHAT AFTER IT RUNS (names view v_vp_members_list / vp_member_draw_results through the host policy):
--   account owner, manager (any tick)                names / results     (as before)
--   ordinary venue's host or marketing login         names / results     (as before)
--   host plan login, plan RUNNING at this pub         names / results     (as before: the draw console works)
--   host plan team host given this pub, owner running names / results     (as before)
--   host plan login, plan paused/pending/ended or plan_on false at this pub   NOTHING / NOTHING   <- the fix
--   host plan login at a pub whose active link is another host's, or no link  NOTHING / NOTHING   <- the fix
--   team host NOT given this pub, or its team owner paused                    NOTHING / NOTHING   <- the fix
--   a person who is a held host here AND the pub's owner or manager           names / results     (owner rights win)
--   HQ admin (no staff row)                          names / (admin policy as 272 left it)       (as before)
--   anon                                             nothing / nothing   (as before)
--   service_role (both Workers: the draw, the record download)  every row (bypasses row security, as before)
-- THE DRAW BUTTON (members/host.html startDraw, the same commit). A held host's console loads an empty list. Before this
-- commit the page stopped an empty list itself with "No active members to draw from. Enable at least one member", which
-- a host cannot do, so a paused host never saw the paused words, and a host paused mid-night lost the Worker's 6-hour
-- carry-on once the page reloaded (a winner already on screen still resolved). Now a HOST's empty list goes to the
-- Worker, which answers with its own words: HOST_PUB_PAUSED_MSG, 'No valid members to draw from', or tonight's winner
-- within the carry-on (the pick is the Worker's own read on the service key). Nothing goes to the TV first. An owner,
-- a manager or HQ still gets the page's words. The carry-on is unchanged and stays the Worker's alone.
-- NOT CHANGED: vp_member_rosters (list headings only, no person), vp_member_draws (draw settings, no person), the table
-- vp_members (owner and ticked managers only since 231/260), vp_players (no table grant to authenticated).
--
-- ORDER. Needs 208 (the view), 235 (vp_host_accounts, vp_host_venues) and 262 (vp_host_team); the preflight refuses
-- without them. Any order with any page or Worker build: no Worker read changes, and the console's draw button
-- change (above) is right before and after it. Paste in DAYTIME, never
-- on a members draw night (the view replace and the policy swap take short locks; lock_timeout 5s gives up cleanly).
-- After it runs main re-dumps RLS-BASELINE.json (one policy text changed, one definer function added).
-- rollback-safe: the ROLLBACK at the end puts back 208's view text and the policy text RLS-BASELINE.json records.
-- =====================================================================
-- VP-STAGING-GUARD-BEGIN
do $guard$
declare n bigint;
begin
  if to_regclass('vp_staging.vp_staging_marker') is null then
    raise exception 'REFUSED: no TEST marker here. This is not the venueplay TEST project (rkfaftxgzpsmmrzudlqy), or 01-mark-this-as-test.sql was not run. Nothing was changed.';
  end if;
  execute 'select count(*) from vp_staging.vp_staging_marker where project_ref = ''rkfaftxgzpsmmrzudlqy''' into n;
  if n <> 1 then
    raise exception 'REFUSED: the TEST marker does not name rkfaftxgzpsmmrzudlqy. Nothing was changed.';
  end if;
  select count(*) into n from auth.users
   where greatest(coalesce(last_sign_in_at, 'epoch'::timestamptz), coalesce(created_at, 'epoch'::timestamptz)) >= '2026-10-01'
     and not (coalesce(email, '') like '%@example.invalid' or coalesce(phone, '') like '6149157%');
  if n > 0 then
    raise exception 'REFUSED: % real person(s) signed in here since 1 Oct 2026. The TEST project only ever has fake users. Is this LIVE? Nothing was changed.', n;
  end if;
end
$guard$;
-- VP-STAGING-GUARD-END

begin;

-- A lock wait must not queue every members read behind this paste: give up after 5s, nothing changed.
set local lock_timeout = '5s';

-- 0. Refuse unless every table and column the helper reads is there, the names view names ONLY its seven columns, and
--    the view carries no setting but security_barrier (CREATE OR REPLACE VIEW replaces the whole list: a setting made
--    by hand, say security_invoker, would be silently taken off).
do $pre$
declare extra text;
begin
  if to_regclass('public.v_vp_members_list') is null then
    raise exception 'REFUSED: v_vp_members_list (migration 208) is missing. Nothing was changed.';
  end if;
  if to_regclass('public.vp_host_accounts') is null or to_regclass('public.vp_host_venues') is null then
    raise exception 'REFUSED: vp_host_accounts or vp_host_venues (migration 235) is missing. Nothing was changed.';
  end if;
  if to_regclass('public.vp_host_team') is null then
    raise exception 'REFUSED: vp_host_team (migration 262) is missing. Nothing was changed.';
  end if;
  if to_regclass('public.vp_member_draw_results') is null or to_regclass('public.vp_member_draws') is null then
    raise exception 'REFUSED: vp_member_draws or vp_member_draw_results is missing. Nothing was changed.';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'public'
         and ((table_name = 'vp_host_accounts' and column_name in ('id', 'auth_user_id', 'status', 'plan_on'))
           or (table_name = 'vp_host_venues' and column_name in ('host_id', 'venue_id', 'status'))
           or (table_name = 'vp_host_team' and column_name in ('host_id', 'auth_user_id', 'venue_ids'))
           or (table_name = 'vp_venues' and column_name in ('id', 'founding_id', 'group_id'))
           or (table_name = 'vp_venue_staff' and column_name in ('venue_id', 'auth_user_id', 'role')))) <> 16 then
    raise exception 'REFUSED: a host plan or staff column this helper reads is missing. Nothing was changed.';
  end if;
  select string_agg(a.attname::text, ', ' order by a.attname::text) into extra
    from pg_attribute a
   where a.attrelid = 'public.v_vp_members_list'::regclass and a.attnum > 0 and not a.attisdropped
     and a.attname::text not in ('id', 'roster_id', 'member_number', 'first_name', 'last_name', 'status', 'updated_at');
  if extra is not null then
    raise exception 'REFUSED: v_vp_members_list names more than the names columns (%). Nothing was changed.', extra;
  end if;
  select string_agg(o, ', ' order by o) into extra
    from pg_class c, unnest(coalesce(c.reloptions, '{}'::text[])) o
   where c.oid = 'public.v_vp_members_list'::regclass and o not like 'security\_barrier=%';
  if extra is not null then
    raise exception 'REFUSED: v_vp_members_list has a setting (%) that no migration made; this migration would take it off. Tell Dean. Nothing was changed.', extra;
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'vp_member_draw_results'
                  and policyname = 'vp_member_draw_results_host_select') then
    raise exception 'REFUSED: vp_member_draw_results_host_select is not there to narrow (RLS-BASELINE.json records it). Nothing was changed.';
  end if;
end
$pre$;

-- 1. The held venues: the game Worker's venueHostPubGameHold rule, for reads.
create or replace function public.vp_host_plan_held_venue_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $fn$
  select s.venue_id
    from public.vp_venue_staff s
    join public.vp_venues v on v.id = s.venue_id
   where s.auth_user_id = auth.uid()
     and s.role = 'host'
     and v.founding_id is null
     and v.group_id is null
     and not exists (select 1 from public.vp_venue_staff o
                      where o.auth_user_id = s.auth_user_id and o.venue_id = s.venue_id and o.role in ('owner', 'manager'))
     and (exists (select 1 from public.vp_host_accounts a where a.auth_user_id = s.auth_user_id)
          or exists (select 1 from public.vp_host_team t where t.auth_user_id = s.auth_user_id))
     and not exists (select 1
                       from public.vp_host_venues l
                       join public.vp_host_accounts h on h.id = l.host_id
                      where l.venue_id = s.venue_id
                        and l.status = 'active'
                        and h.status = 'active'
                        and h.plan_on is true
                        and (h.auth_user_id = s.auth_user_id
                             or exists (select 1 from public.vp_host_team t
                                         where t.host_id = h.id and t.auth_user_id = s.auth_user_id
                                           and s.venue_id = any (t.venue_ids))))
$fn$;

revoke all on function public.vp_host_plan_held_venue_ids() from public, anon, authenticated;
grant execute on function public.vp_host_plan_held_venue_ids() to authenticated;
grant execute on function public.vp_host_plan_held_venue_ids() to service_role;

comment on function public.vp_host_plan_held_venue_ids() is
  'Venues where the signed-in login is held as a host plan login: a host staff row only, at a venue with no account or group of its own, and no running plan (active link, host active, plan_on true, own login or team host given the venue). The game Worker''s venueHostPubGameHold rule, for reads. The names view and the members draw results policy leave these venues out (migration 277, Jobs row 856).';

-- 2. The names view: the same seven columns; staff venues minus the held ones; HQ as before.
create or replace view public.v_vp_members_list with (security_barrier = true) as
  select m.id, m.roster_id, m.member_number, m.first_name, m.last_name, m.status, m.updated_at
    from public.vp_members m
    join public.vp_member_rosters r on r.id = m.roster_id
   where (r.venue_id in (select public.vp_staff_venue_ids())
          and r.venue_id not in (select public.vp_host_plan_held_venue_ids()))
      or public.vp_is_platform_admin();

revoke all on public.v_vp_members_list from public, anon, authenticated;
grant select on public.v_vp_members_list to authenticated;
grant select on public.v_vp_members_list to service_role;

-- The view's settings after the replace: security_barrier and nothing else, or the whole paste is undone.
do $opts$
begin
  if (select c.reloptions from pg_class c where c.oid = 'public.v_vp_members_list'::regclass) is distinct from array['security_barrier=true'] then
    raise exception 'REFUSED: v_vp_members_list did not come back with security_barrier and nothing else. Nothing was changed.';
  end if;
end
$opts$;

comment on view public.v_vp_members_list is
  'A members list WITHOUT contact details: number, names, status. A venue''s own staff see their own venues, except a host plan login whose plan is not running there (migration 277); an HQ admin sees every venue. Never email, mobile, postcode or consent (migration 208).';

-- 3. The members draw results, host read: staff venues minus the held ones.
drop policy if exists vp_member_draw_results_host_select on public.vp_member_draw_results;
create policy vp_member_draw_results_host_select on public.vp_member_draw_results
  for select to authenticated
  using (draw_id in (select d.id from public.vp_member_draws d
                      where d.venue_id in (select public.vp_staff_venue_ids())
                        and d.venue_id not in (select public.vp_host_plan_held_venue_ids())));

commit;

notify pgrst, 'reload schema';

-- The view's settings, shown when the paste finishes (expect {security_barrier=true}, nothing else):
select c.relname, c.reloptions from pg_class c where c.oid = 'public.v_vp_members_list'::regclass;

-- READ-BACK (read only, after it runs):
--   a) the helper (expect prosecdef true, provolatile s, search_path ''):
--   select prosecdef, provolatile, proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.proname = 'vp_host_plan_held_venue_ids';
--   b) who may run it (expect anon false, authenticated true, service_role true):
--   select has_function_privilege('anon', 'public.vp_host_plan_held_venue_ids()', 'execute') as anon,
--          has_function_privilege('authenticated', 'public.vp_host_plan_held_venue_ids()', 'execute') as authenticated,
--          has_function_privilege('service_role', 'public.vp_host_plan_held_venue_ids()', 'execute') as service_role;
--   c) the view: the same seven columns, and its text names vp_host_plan_held_venue_ids:
--   select column_name from information_schema.columns where table_schema = 'public' and table_name = 'v_vp_members_list'
--    order by ordinal_position;
--   select pg_get_viewdef('public.v_vp_members_list'::regclass) ~ 'vp_host_plan_held_venue_ids' as narrowed;
--   select reloptions from pg_class where oid = 'public.v_vp_members_list'::regclass;   (expect {security_barrier=true})
--   d) the draw results policies (expect two: admin_select unchanged, host_select naming vp_host_plan_held_venue_ids):
--   select policyname, cmd, roles, qual from pg_policies where schemaname = 'public' and tablename = 'vp_member_draw_results';
--   e) who is held today (read only, the service role sees every row; one row per held host login and pub):
--   select s.auth_user_id, s.venue_id, h.status, h.plan_on, l.status as link
--     from public.vp_venue_staff s
--     join public.vp_venues v on v.id = s.venue_id and v.founding_id is null and v.group_id is null
--     left join public.vp_host_venues l on l.venue_id = s.venue_id and l.status = 'active'
--     left join public.vp_host_accounts h on h.id = l.host_id
--    where s.role = 'host'
--      and (exists (select 1 from public.vp_host_accounts a where a.auth_user_id = s.auth_user_id)
--           or exists (select 1 from public.vp_host_team t where t.auth_user_id = s.auth_user_id))
--    order by h.status nulls first, s.venue_id;
--
-- ROLLBACK (puts back 208's view and the host policy RLS-BASELINE.json records; then drops the helper):
--   begin;
--   create or replace view public.v_vp_members_list with (security_barrier = true) as
--     select m.id, m.roster_id, m.member_number, m.first_name, m.last_name, m.status, m.updated_at
--       from public.vp_members m
--       join public.vp_member_rosters r on r.id = m.roster_id
--      where r.venue_id in (select public.vp_staff_venue_ids())
--         or public.vp_is_platform_admin();
--   drop policy if exists vp_member_draw_results_host_select on public.vp_member_draw_results;
--   create policy vp_member_draw_results_host_select on public.vp_member_draw_results for select to authenticated
--     using (draw_id in (select vp_member_draws.id from public.vp_member_draws
--                         where vp_member_draws.venue_id in (select public.vp_staff_venue_ids())));
--   drop function if exists public.vp_host_plan_held_venue_ids();
--   commit;
--   notify pgrst, 'reload schema';
