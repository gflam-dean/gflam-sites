-- =====================================================================
-- Migration 279: A STAFF LOGIN READS ITS OWN STAFF ROW; THE PUB'S OWNER AND MANAGERS READ THE PUB'S ROWS (audit 28 Dec 2026,
-- ~/venue-enrich/builds/audit-28dec/A21-worker-security-r1.md S4; ~/venue-enrich/builds/held-host-reads-28dec.md).
-- Branch r16/held-host-reads-28dec, on r16/paused-host-members-28dec.
-- ---------------------------------------------------------------------
-- NOT RUN. WRITTEN ONLY. A DRAFT. Not run on TEST, not run on LIVE. Ships only on Dean's yes. Safe to run more than once.
-- NUMBER 279: 278 is this branch's other file; no local or remote branch and no worktree has a 279 (28 Dec 2026).
-- The file as committed carries the VP-STAGING-GUARD block, which REFUSES on the live project: the live run is the
-- statements between the guard's END marker and the end of the file (as for 208, 231, 260, 272, 277 and 278).
--
-- WHAT WAS OPEN. vp_venue_staff_host_select let ANY staff row at a venue, any role, read EVERY staff row there: names, auth
-- ids, permission ticks, pin_hash, notify_email. That is every host plan login at a pub (a paused one keeps its row) and
-- every marketing login.
--
-- WHAT THIS CHANGES:
--   1. new helper public.vp_staff_manage_venue_ids(): the venues where the caller's own row says owner or manager. SECURITY
--      DEFINER, because a policy on vp_venue_staff that reads vp_venue_staff directly would call itself for ever;
--   2. vp_venue_staff_host_select goes; vp_venue_staff_own_or_manage_select comes: the caller's own rows, or every row at a
--      venue the helper names. No grant changes. HQ's read and HQ's insert policy are not touched.
-- NOT vp_owner_manager_venue_ids(): since 260 that one also asks for the players_optin tick (a manager without it would lose
-- the rows), and 260's preflight refuses when any second policy calls it.
--
-- WHO READS WHAT AFTER IT RUNS (vp_venue_staff):
--   owner, manager                every row at that venue     (as before)
--   host, marketing, paused host  their own row only          (was: every row)  <- the fix
--   HQ admin                      every row                   (as before, vp_venue_staff_admin_select)
--   anon                          nothing                     (as before)
--   service_role (both Workers)   every row                   (bypasses row security, as before)
--
-- WHY NOTHING NEEDS MORE (28 Dec 2026). Every browser read of the table in the repo filters to the caller's own auth_user_id:
--   vp-session.js:197 (who am I, at every sign-in), settings.html:520 and vp-gamesetup.js:2213 (my own permissions). onboard.html:387
--   is an HQ insert that asks for no row back. Team lists and people pages come from the Workers (service key). So owners and
--   managers do not need the pub's rows in a browser today either; they keep them because that was asked for. Dropping the
--   helper and keeping only "auth_user_id = auth.uid()" would be tighter still and break no page.
--   Policies on other tables: vp_venue_settings_manager_insert/_update read the caller's OWN row; vp_staff_venue_ids() (about
--   40 policies) is SECURITY DEFINER, so it does not pass through this policy. The insert trigger vp_staff_mark_account_owner
--   (146) runs as the caller and reads the account's rows: the only browser that may insert is HQ, which reads all.
--   A view or function made by hand on live would not be in the repo, so the preflight LOOKS, and refuses.
--
-- ORDER. Any order with 277, 278 and any page or Worker build. Daytime. After it runs main re-dumps RLS-BASELINE.json (one
-- policy swapped, one definer function added).
-- rollback-safe: the ROLLBACK at the end puts back the policy RLS-BASELINE.json records and removes the helper.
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

-- Every sign-in reads this table: give up after 3s, nothing changed.
set local lock_timeout = '3s';

-- 0. Refuse unless the database is the one this was written for, and nothing else leans on the wide read.
do $pre$
declare found text;
begin
  if to_regclass('public.vp_venue_staff') is null then
    raise exception 'REFUSED: vp_venue_staff is missing. Nothing was changed.';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.vp_venue_staff'::regclass) then
    raise exception 'REFUSED: row security is off on vp_venue_staff. Nothing was changed.';
  end if;
  if not exists (select 1 from pg_proc where oid = to_regprocedure('public.vp_staff_venue_ids()') and prosecdef) then
    raise exception 'REFUSED: vp_staff_venue_ids() is missing or runs with the caller''s rights, so about 40 policies would pass through this one. Nothing was changed.';
  end if;
  select string_agg(policyname, ', ') into found
    from pg_policies
   where schemaname = 'public' and tablename = 'vp_venue_staff' and cmd in ('SELECT', 'ALL')
     and policyname not in ('vp_venue_staff_admin_select', 'vp_venue_staff_host_select', 'vp_venue_staff_own_or_manage_select');
  if found is not null then
    raise exception 'REFUSED: vp_venue_staff has a read policy this file does not know (%). Nothing was changed.', found;
  end if;
  select string_agg(schemaname || '.' || tablename || '.' || policyname, ', ') into found
    from pg_policies
   where not (schemaname = 'public' and tablename = 'vp_venue_staff')
     and (coalesce(qual, '') || coalesce(with_check, '')) ilike '%vp_venue_staff%'
     and policyname not in ('vp_venue_settings_manager_insert', 'vp_venue_settings_manager_update');
  if found is not null then
    raise exception 'REFUSED: another table''s policy reads vp_venue_staff (%). Nothing was changed.', found;
  end if;
  select string_agg(p.oid::regprocedure::text, ', ') into found
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname not in ('pg_catalog', 'information_schema') and not p.prosecdef
     and p.prosrc ilike '%vp_venue_staff%' and has_function_privilege('authenticated', p.oid, 'execute');
  if found is not null then
    raise exception 'REFUSED: a function a login can run reads vp_venue_staff with the login''s rights (%). Nothing was changed.', found;
  end if;
  select string_agg(c.oid::regclass::text, ', ') into found
    from pg_class c
   where c.relkind = 'v' and pg_get_viewdef(c.oid) ilike '%vp_venue_staff%'
     and has_table_privilege('authenticated', c.oid, 'select')
     and coalesce(array_to_string(c.reloptions, ','), '') ~* 'security_invoker=(true|on|yes|1)';
  if found is not null then
    raise exception 'REFUSED: a view a login can read uses vp_venue_staff with the login''s rights (%). Nothing was changed.', found;
  end if;
end
$pre$;

-- 1. The venues this login owns or manages, by its own staff row.
create or replace function public.vp_staff_manage_venue_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $fn$
  select s.venue_id
    from public.vp_venue_staff s
   where s.auth_user_id = auth.uid()
     and s.role in ('owner', 'manager')
$fn$;

revoke all on function public.vp_staff_manage_venue_ids() from public, anon, authenticated;
grant execute on function public.vp_staff_manage_venue_ids() to authenticated;
grant execute on function public.vp_staff_manage_venue_ids() to service_role;

comment on function public.vp_staff_manage_venue_ids() is
  'Venues where the signed-in login''s own vp_venue_staff row says owner or manager. Used by vp_venue_staff_own_or_manage_select (migration 279).';

-- 2. A login reads its own rows; an owner or manager reads the venue's.
drop policy if exists vp_venue_staff_host_select on public.vp_venue_staff;
drop policy if exists vp_venue_staff_own_or_manage_select on public.vp_venue_staff;
create policy vp_venue_staff_own_or_manage_select on public.vp_venue_staff
  for select to authenticated
  using (auth_user_id = (select auth.uid())
         or venue_id in (select public.vp_staff_manage_venue_ids()));

-- 3. Check, before it is kept.
do $post$
begin
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'vp_venue_staff' and qual ~ 'vp_staff_venue_ids') then
    raise exception 'REFUSED: the any-staff read is still on vp_venue_staff. Nothing was changed.';
  end if;
  if (select count(*) from pg_policies where schemaname = 'public' and tablename = 'vp_venue_staff'
       and policyname in ('vp_venue_staff_admin_select', 'vp_venue_staff_own_or_manage_select')) <> 2 then
    raise exception 'REFUSED: HQ''s read or the new read is missing on vp_venue_staff. Nothing was changed.';
  end if;
  if has_function_privilege('anon', 'public.vp_staff_manage_venue_ids()', 'execute')
     or not has_function_privilege('authenticated', 'public.vp_staff_manage_venue_ids()', 'execute') then
    raise exception 'REFUSED: wrong EXECUTE grants on vp_staff_manage_venue_ids(). Nothing was changed.';
  end if;
end
$post$;

commit;

notify pgrst, 'reload schema';

-- READ-BACK (read only, after it runs):
--   a) the policies (expect vp_venue_staff_admin_select, _hq_insert_manager, _own_or_manage_select):
--   select policyname, cmd, roles, qual, with_check from pg_policies where schemaname = 'public' and tablename = 'vp_venue_staff';
--   b) what one login sees (put a host's auth id in; expect only that login's rows; then a manager's: every row at its venue):
--   begin; set local role authenticated;
--   select set_config('request.jwt.claims', '{"sub":"<auth id>","role":"authenticated"}', true);
--   select venue_id, role, auth_user_id = auth.uid() as mine from public.vp_venue_staff; rollback;
--   c) sign in on a page as a host, a manager and HQ: each lands on its venue as before.
--
-- ROLLBACK (puts back what RLS-BASELINE.json records):
--   begin;
--   set local lock_timeout = '3s';
--   drop policy if exists vp_venue_staff_own_or_manage_select on public.vp_venue_staff;
--   drop policy if exists vp_venue_staff_host_select on public.vp_venue_staff;
--   create policy vp_venue_staff_host_select on public.vp_venue_staff for select to authenticated
--     using (venue_id in (select public.vp_staff_venue_ids()));
--   drop function if exists public.vp_staff_manage_venue_ids();
--   commit;
--   notify pgrst, 'reload schema';
