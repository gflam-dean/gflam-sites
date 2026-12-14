-- =====================================================================
-- Migration 260: a members list's full rows (email, mobile, postcode, birth month, offers consent) are read by the
-- account OWNER and by managers TICKED for "Players and opt-in export" only, the same people the billing Worker lets
-- export them. A manager with the tick off reads names through v_vp_members_list, like a host.
-- ---------------------------------------------------------------------
-- Break test Thu 10 Dec 2026, MUST 4 (~/venue-enrich/builds/break-test-10dec/security.md, row 4). Notes, the page
-- check and the pre-check: ~/venue-enrich/builds/break-test-10dec/fix-sql.md.
--
-- NOT RUN. WRITTEN ONLY. Not run on TEST, not run on LIVE. Ships only on Dean's yes. Safe to run more than once.
-- Branch fix/bt-sql-10dec (on f231afe52). NUMBER: 260 (259 is this branch's other file; 258 is the newest on every
-- local ref, 10 Dec 2026).
-- RUN FIRST (read only, live SQL editor): PRECHECK-bt-rls-259-260-READ-ONLY.sql, sections A, B and G. Section G lists,
-- per venue, how many owner and manager logins read the full rows today and how many still will: every login that
-- drops out is a manager without the tick. Main reads that list before the paste.
-- The file as committed carries the VP-STAGING-GUARD block, which REFUSES on the live project: the live run is the
-- statements between the guard's END marker and the end of the file (as for 208, 217, 218 and 231).
--
-- WHAT WAS OPEN. Migration 231's policy vp_members_owner_manager_select reads the rows of rosters at
-- vp_owner_manager_venue_ids(), and that helper tests the staff ROLE only (owner or manager), never the ticks. So a
-- manager whose owner left "Players and opt-in export" (permissions.players_optin) off could, with their own token:
--   GET /rest/v1/vp_members?select=first_name,last_name,email,mobile,postcode,marketing_optin&roster_id=in.(...)
-- while the billing Worker refuses the same manager the export (venueplay-api-FULL.js:28403-28427: the account owner,
-- or players_optin === true; "absent" is NOT a yes).
--
-- WHAT THIS CHANGES. ONE THING: the body of public.vp_owner_manager_venue_ids() (create or replace; same name, same
-- arguments, same return type, still SECURITY DEFINER, STABLE, search_path ''). It now returns the caller's venues
-- where it holds an owner or manager row AND, on that venue's account (venues sharing vp_venues.founding_id, or the
-- venue itself when founding_id is null), either
--   (a) it is the account OWNER: any of its owner/manager rows on the account has role 'owner' or is_account_owner
--       (the Worker's vpbIsOwner, migration 146), or
--   (b) it is TICKED: one of its owner/manager rows on the account has permissions.players_optin = true, and none has
--       players_optin = false (the Worker merges the rows of an account and false wins).
-- The policy on vp_members is NOT touched (231's text stays word for word), no grant changes, so RLS-BASELINE.json
-- does not move (it records policies, grants and which definer functions anon/authenticated may run, never a body).
-- The preflight refuses if any OTHER policy calls this helper (today only vp_members_owner_manager_select does), so the
-- narrower answer cannot reach another table.
--
-- WHO READS WHAT AFTER IT RUNS (table vp_members / view v_vp_members_list, the view is unchanged):
--   account owner                         every column / names       (as before)
--   manager, players_optin ticked         every column / names       (as before)
--   manager, tick off or never set        NOTHING / names            (was: every column)  <- the fix
--   host, marketing                       nothing / names            (as after 231)
--   HQ admin (no staff row)               nothing / names            (as after 208)
--   anon                                  nothing / nothing          (as before)
--   service_role (both Workers)           every column / every row   (bypasses row security, as before)
--
-- PAGES (checked f231afe52, 10 Dec 2026; every browser read of vp_members):
--   members/host.html:1253  the members console reads v_vp_members_list FIRST (names); the table only when the view
--                           errors or answers nobody. A manager without the tick keeps the names and can run a draw
--                           (the draw itself is the game Worker on the service key). Unchanged.
--   billing.html:4049-4052  the members count: the table, then the view when the table says 0. Same number. Unchanged.
--   billing.html:2229-2260  "Download the members list" (left-venue card): owner and ticked managers get the CSV as
--                           before. A manager WITHOUT the tick now gets "There is nobody on your members list."
--                           That is the intended refusal (the Worker refuses them the opt-in export already), but the
--                           words are wrong for them. Follow-up (page, not SQL): hide or explain the button when the
--                           login is a manager without players_optin.
--
-- ORDER. Any order with any page build (no page change ships with it; every page since the 208 pages reads names
--   through the view). Paste in DAYTIME, never during a members draw night (the replace takes a short lock on the
--   function only; vp_members is not locked). tools/check-migrations-live.py sees the function already live, so this
--   file does not stop a push. RLS-BASELINE.json needs no re-dump.
-- rollback-safe: every page build since the 208 pages (b292c86e1) reads names through the view, so a page rollback keeps working; the ROLLBACK below restores 231's body exactly.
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

set local lock_timeout = '5s';

-- 0. PREFLIGHT (read only). Refuse, changing nothing, unless the database is the one this was written for.
do $pre$
declare v_bad text;
begin
  if to_regprocedure('public.vp_owner_manager_venue_ids()') is null then
    raise exception 'REFUSED: vp_owner_manager_venue_ids() is missing: migration 231 is not on this database. Nothing was changed.';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'public' and table_name = 'vp_venue_staff'
         and column_name in ('venue_id', 'auth_user_id', 'role', 'permissions', 'is_account_owner')) <> 5 then
    raise exception 'REFUSED: vp_venue_staff lacks venue_id, auth_user_id, role, permissions or is_account_owner (migration 146). Nothing was changed.';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'vp_venues' and column_name = 'founding_id') then
    raise exception 'REFUSED: vp_venues.founding_id is missing. Nothing was changed.';
  end if;
  -- the members policy is 231's, and it calls this helper (else changing the helper would fix nothing)
  if not exists (select 1 from pg_policies p
                  where p.schemaname = 'public' and p.tablename = 'vp_members'
                    and p.policyname = 'vp_members_owner_manager_select' and p.cmd = 'SELECT'
                    and p.qual ~ 'vp_owner_manager_venue_ids\(\)') then
    raise exception 'REFUSED: vp_members_owner_manager_select (231) is missing or no longer calls vp_owner_manager_venue_ids(). Send this to main. Nothing was changed.';
  end if;
  select string_agg(p.tablename || '.' || p.policyname, ', ') into v_bad
    from pg_policies p
   where p.schemaname = 'public' and p.tablename = 'vp_members' and p.policyname <> 'vp_members_owner_manager_select';
  if v_bad is not null then
    raise exception 'REFUSED: vp_members has another policy beside 231''s (%): it would still let the unticked manager in. Send this to main. Nothing was changed.', v_bad;
  end if;
  -- no other policy may lean on this helper: its answer gets narrower
  select string_agg(p.tablename || '.' || p.policyname, ', ') into v_bad
    from pg_policies p
   where (coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '')) ~ 'vp_owner_manager_venue_ids'
     and not (p.schemaname = 'public' and p.tablename = 'vp_members' and p.policyname = 'vp_members_owner_manager_select');
  if v_bad is not null then
    raise exception 'REFUSED: other policies call vp_owner_manager_venue_ids() (%), and this file narrows it. Send this to main. Nothing was changed.', v_bad;
  end if;
end
$pre$;

-- 1. The helper, narrowed to the Worker's export rule. Same signature, same return type, so the policy keeps calling it.
create or replace function public.vp_owner_manager_venue_ids()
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
     and s.role in ('owner', 'manager')
     and (
           -- (a) the account owner: an owner row, or is_account_owner, on any venue of this account
           exists (select 1
                     from public.vp_venue_staff o
                     join public.vp_venues ov on ov.id = o.venue_id
                    where o.auth_user_id = s.auth_user_id
                      and o.role in ('owner', 'manager')
                      and (o.role = 'owner' or o.is_account_owner)
                      and (ov.id = v.id or ov.founding_id = v.founding_id))
        or (
           -- (b) a manager ticked for "Players and opt-in export" on this account ...
               exists (select 1
                         from public.vp_venue_staff o
                         join public.vp_venues ov on ov.id = o.venue_id
                        where o.auth_user_id = s.auth_user_id
                          and o.role in ('owner', 'manager')
                          and (ov.id = v.id or ov.founding_id = v.founding_id)
                          and o.permissions -> 'players_optin' = 'true'::jsonb)
           -- ... and not refused on any of their rows on this account (the Worker: false wins)
           and not exists (select 1
                             from public.vp_venue_staff o
                             join public.vp_venues ov on ov.id = o.venue_id
                            where o.auth_user_id = s.auth_user_id
                              and o.role in ('owner', 'manager')
                              and (ov.id = v.id or ov.founding_id = v.founding_id)
                              and o.permissions -> 'players_optin' = 'false'::jsonb)
        )
     )
$fn$;

revoke all on function public.vp_owner_manager_venue_ids() from public, anon, authenticated;
grant execute on function public.vp_owner_manager_venue_ids() to authenticated;
grant execute on function public.vp_owner_manager_venue_ids() to service_role;

comment on function public.vp_owner_manager_venue_ids() is
  'Venues whose members list''s full rows (contacts, birth month) the signed-in login may read: an owner or manager row there, AND on that account it is the owner (role owner or is_account_owner) or is ticked players_optin true with no row ticked false. The billing Worker''s opt-in export rule. Used by vp_members_owner_manager_select (migration 231; narrowed by 260, break test 10 Dec 2026 MUST 4).';

-- 2. SELF-CHECK: refuse to commit unless the helper is the narrowed one and the policy is untouched.
do $check$
declare v_def text;
begin
  select pg_get_functiondef(p.oid) into v_def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'vp_owner_manager_venue_ids' and p.prosecdef and p.provolatile = 's';
  if v_def is null then
    raise exception 'Migration 260 self-check: vp_owner_manager_venue_ids() is not a stable definer function';
  end if;
  if v_def !~ 'players_optin' or v_def !~ 'is_account_owner' or v_def !~ 'founding_id'
     or v_def !~* 'search_path' or v_def !~ '''true''::jsonb' or v_def !~ '''false''::jsonb' then
    raise exception 'Migration 260 self-check: vp_owner_manager_venue_ids() is not the narrowed body (owner or players_optin, false wins, per account)';
  end if;
  if has_function_privilege('anon', 'public.vp_owner_manager_venue_ids()', 'execute')
     or not has_function_privilege('authenticated', 'public.vp_owner_manager_venue_ids()', 'execute') then
    raise exception 'Migration 260 self-check: wrong EXECUTE grants on vp_owner_manager_venue_ids()';
  end if;
  if (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'vp_members') <> 1
     or not exists (select 1 from pg_policies p
                     where p.schemaname = 'public' and p.tablename = 'vp_members'
                       and p.policyname = 'vp_members_owner_manager_select' and p.cmd = 'SELECT'
                       and p.qual ~ 'vp_owner_manager_venue_ids\(\)' and p.qual !~ 'vp_staff_venue_ids') then
    raise exception 'Migration 260 self-check: vp_members no longer has exactly 231''s one policy';
  end if;
end
$check$;

commit;

notify pgrst, 'reload schema';

-- READ-BACK (read only, after it runs):
--   a) the helper (expect prosecdef true, provolatile s, and the body above: players_optin, is_account_owner, founding_id):
--   select prosecdef, provolatile, pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.proname = 'vp_owner_manager_venue_ids';
--   b) the members policy is unchanged (expect ONE row: vp_members_owner_manager_select, SELECT, {authenticated}):
--   select policyname, cmd, roles, qual from pg_policies where schemaname = 'public' and tablename = 'vp_members';
--   c) BEHAVIOUR (one block; WRITES NOTHING: it always ends in its own raise). Pick from PRECHECK section G an account
--      OWNER and an UNTICKED MANAGER at one venue with members (and, if there is one, a TICKED manager), put their
--      auth_user_ids below. Verdict OK = owner and ticked manager read every row, the unticked manager reads none of
--      the table and the same names count through the view.
--   do $rb$
--   declare
--     owner_id   text := '<OWNER auth_user_id>';
--     unticked   text := '<MANAGER without players_optin auth_user_id>';
--     ticked     text := '';   -- optional: a manager with players_optin true, or leave ''
--     venue      uuid := '<the venue id>';
--     n_all bigint; o_t bigint; u_t bigint; u_v bigint; k_t bigint := null;
--   begin
--     select count(*) into n_all from public.vp_members m join public.vp_member_rosters r on r.id = m.roster_id where r.venue_id = venue;
--     execute 'set local role authenticated';
--     perform set_config('request.jwt.claims', json_build_object('sub', owner_id, 'role', 'authenticated')::text, true);
--     perform set_config('request.jwt.claim.sub', owner_id, true);
--     execute format('select count(*) from public.vp_members m join public.vp_member_rosters r on r.id = m.roster_id where r.venue_id = %L', venue) into o_t;
--     perform set_config('request.jwt.claims', json_build_object('sub', unticked, 'role', 'authenticated')::text, true);
--     perform set_config('request.jwt.claim.sub', unticked, true);
--     execute format('select count(*) from public.vp_members m join public.vp_member_rosters r on r.id = m.roster_id where r.venue_id = %L', venue) into u_t;
--     execute format('select count(*) from public.v_vp_members_list l join public.vp_member_rosters r on r.id = l.roster_id where r.venue_id = %L', venue) into u_v;
--     if ticked <> '' then
--       perform set_config('request.jwt.claims', json_build_object('sub', ticked, 'role', 'authenticated')::text, true);
--       perform set_config('request.jwt.claim.sub', ticked, true);
--       execute format('select count(*) from public.vp_members m join public.vp_member_rosters r on r.id = m.roster_id where r.venue_id = %L', venue) into k_t;
--     end if;
--     raise exception 'READ-BACK c (nothing changed): %. members=% owner_table=% (expect %) unticked_table=% (expect 0) unticked_view=% (expect %) ticked_table=% (expect % or null)',
--       case when n_all = 0 then 'NOT A TEST: pick a venue with members'
--            when o_t = n_all and u_t = 0 and u_v = n_all and (k_t is null or k_t = n_all) then 'OK'
--            else 'WRONG: run the ROLLBACK now and tell main' end,
--       n_all, o_t, n_all, u_t, u_v, n_all, k_t, n_all;
--   end
--   $rb$;
--
-- ROLLBACK (restores 231's helper body exactly; this RE-OPENS the unticked manager's read of contacts):
--   begin;
--   create or replace function public.vp_owner_manager_venue_ids()
--   returns setof uuid
--   language sql
--   stable
--   security definer
--   set search_path = ''
--   as $fn$
--     select s.venue_id
--       from public.vp_venue_staff s
--      where s.auth_user_id = auth.uid()
--        and s.role in ('owner', 'manager')
--   $fn$;
--   revoke all on function public.vp_owner_manager_venue_ids() from public, anon, authenticated;
--   grant execute on function public.vp_owner_manager_venue_ids() to authenticated;
--   grant execute on function public.vp_owner_manager_venue_ids() to service_role;
--   commit;
--   notify pgrst, 'reload schema';
