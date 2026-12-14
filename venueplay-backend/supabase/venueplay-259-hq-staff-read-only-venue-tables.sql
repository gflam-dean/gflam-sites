-- =====================================================================
-- Migration 259: an HQ 'staff' login can no longer write venue staff rows, venues or venue groups from the browser.
-- HQ owner and accounts keep exactly the browser writes the pages make today. Nobody deletes these four tables'
-- rows from a browser any more.
-- ---------------------------------------------------------------------
-- Break test Thu 10 Dec 2026, MUST 3 (~/venue-enrich/builds/break-test-10dec/security.md, row 3). Notes, the page
-- check and the pre-check: ~/venue-enrich/builds/break-test-10dec/fix-sql.md.
--
-- NOT RUN. WRITTEN ONLY. Not run on TEST, not run on LIVE. Ships only on Dean's yes. Safe to run more than once.
-- Branch fix/bt-sql-10dec (on f231afe52). NUMBER: 259 (258 is the newest file on every local ref, 10 Dec 2026;
-- builds/migration-register.json stops at 223 and was not touched).
-- RUN FIRST (read only, live SQL editor): PRECHECK-bt-rls-259-260-READ-ONLY.sql, sections A to F. If its answers do
-- not match what it says to expect, STOP and send them to main.
-- The file as committed carries the VP-STAGING-GUARD block, which REFUSES on the live project: the live run is the
-- statements between the guard's END marker and the end of the file (as for 208, 217, 218 and 231).
--
-- WHAT WAS OPEN (RLS-BASELINE.json, live dump of 8 Dec). Migration 218 locked 17 tables to read-only for HQ but left
-- these four out on purpose, because a browser page writes them (218 header, "LEFT OUT ON PURPOSE"):
--   vp_venue_staff     vp_venue_staff_admin_all     FOR ALL to public, vp_is_platform_admin()
--   vp_venues          vp_venues_admin_all          FOR ALL to public, vp_is_platform_admin()
--                      vp_venues_admin_write        UPDATE  to public, vp_is_platform_admin()
--   vp_venue_groups    vp_venue_groups_admin_all    FOR ALL to public, vp_is_platform_admin()
--   vp_venue_settings  vp_venue_settings_admin_all  FOR ALL to public, vp_is_platform_admin()
-- plus INSERT/DELETE (and on three of them UPDATE) grants to authenticated. vp_is_platform_admin() is true for ANY
-- HQ login (218's own words: "ANY HQ login, staff included"; HQ roles are owner, accounts and staff, migration 217).
-- So an HQ 'staff' login could, with its own token:
--   POST   /rest/v1/vp_venue_staff  {venue_id: any, auth_user_id: <self>, role: "owner"}   -> it is now that venue's
--          owner to the billing Worker through the normal staff path (card, Stripe portal, opt-in export, cancel),
--          which the Workers keep to HQ owner and accounts only;
--   DELETE /rest/v1/vp_venues?id=eq.<any>   (and insert venues, groups and settings rows; delete groups and settings).
--
-- THE BROWSER WRITES TODAY (grep of venueplay/**/*.html and every app .js, vendor excluded, f231afe52, 10 Dec 2026;
-- the two non-literal .from(rel) calls, billing.html:4049 and members/host.html:1255, are vp_members selects; no page
-- posts to /rest/v1/<these tables>; both Workers write with the service key, which RLS does not touch):
--   onboard.html:388        vp_venue_staff INSERT  first manager "by UID" (role manager, a ticks object with
--                           players_optin false). Runs only after POST /admin/venue succeeded, and that Worker route is
--                           owner/accounts only (vpaHandleVenue: vpaRequireAdmin(['owner','accounts'])). KEPT.
--   hq.html:4683            vp_venue_groups INSERT  Groups > Create group.            KEPT for owner and accounts.
--   hq.html:4450, :4624     vp_venue_groups UPDATE  rename, billing term.             KEPT for owner and accounts.
--   hq.html:4666            vp_venues UPDATE (group_id, the only column authenticated may update, migration 145)
--                           Groups > venue tick.                                       KEPT for owner and accounts.
--   vp-session.js:634       vp_venue_settings UPSERT (saveSettings: settings.html, play-quick.html, vp-gamesetup.js,
--                           vp-firstrun.js). Venues through the manager policies (not touched); HQ through View as,
--                           which every HQ role may open (vp-session.js isAdmin). KEPT FOR EVERY HQ ROLE: see below.
--   Nothing in any page DELETES a row of these four tables, INSERTS a venue, or UPDATES a staff row.
--
-- WHAT THIS CHANGES (no column, no row; one new function):
--   0. NEW public.vp_is_hq_owner_or_accounts(): true when the signed-in login is on the HQ Team list as owner or
--      accounts. SECURITY DEFINER (vp_platform_admins is read-protected since 217), STABLE, search_path '', EXECUTE for
--      authenticated and service_role only. The same role list the Workers use (vpaRequireAdmin(['owner','accounts']),
--      migration 86's vp_host_staff).
--   1. vp_venue_staff: admin_all goes. vp_venue_staff_admin_select (SELECT to public, vp_is_platform_admin(): HQ reads
--      exactly what it read). vp_venue_staff_hq_insert_manager (INSERT to authenticated): an HQ owner or accounts login
--      may add a PLAIN MANAGER only: role 'manager', is_account_owner false, never its own login, never another HQ
--      login, a ticks object with players_optin false (onboard.html:388 sends exactly this; the shape is the reviewed
--      interim lock of 18 Nov, builds/venue-staff-interim-18nov). No UPDATE or DELETE from any browser.
--   2. vp_venues: admin_all and admin_write go. vp_venues_admin_select (SELECT to public, vp_is_platform_admin()).
--      vp_venues_hq_update (UPDATE to authenticated, owner or accounts). The column grant (group_id only) is unchanged,
--      so the only browser write left is HQ owner/accounts moving a grouped venue. No INSERT or DELETE from a browser.
--   3. vp_venue_groups: admin_all goes. vp_venue_groups_admin_select (SELECT to public, vp_is_platform_admin()),
--      vp_venue_groups_hq_insert and vp_venue_groups_hq_update (to authenticated, owner or accounts). No DELETE.
--   4. vp_venue_settings: admin_all goes (it only added DELETE: admin_insert and admin_write already cover INSERT and
--      UPDATE for HQ). vp_venue_settings_admin_select (SELECT to public, vp_is_platform_admin()). admin_insert and
--      admin_write are KEPT AS THEY ARE, for every HQ role: an HQ 'staff' login helping a venue through View as saves
--      that venue's settings with its own token (VP.saveSettings), and taking that away would break the page for
--      them. A settings row cannot make anybody an owner, open billing or delete a venue. If Dean wants HQ staff
--      read-only here too, that needs a Worker route for View as saves first (the same as the Groups note below).
--   5. Grants (public, anon and authenticated lose; service_role is untouched; SELECT stays where it was):
--      all four:          DELETE, TRUNCATE, REFERENCES, TRIGGER
--      vp_venue_staff:    also UPDATE; authenticated keeps INSERT (onboard), anon and public lose it
--      vp_venues:         also INSERT (table UPDATE went in 145; the group_id column grant stays)
--      vp_venue_groups:   authenticated keeps INSERT and UPDATE (Groups pane), anon and public lose them
--      vp_venue_settings: authenticated keeps INSERT and UPDATE (venues and View as), anon and public lose them
--
-- WHO CAN DO WHAT FROM A BROWSER AFTER IT RUNS:
--                         HQ owner / accounts             HQ staff                 venue logins
--   vp_venue_staff        read all; add a plain manager   read all                 own venue's rows (unchanged)
--   vp_venues             read all; group_id              read all                 own venues (unchanged)
--   vp_venue_groups       read all; create, rename, term  read all                 nothing (unchanged)
--   vp_venue_settings     read all; insert, update        read all; insert, update own venue (unchanged policies)
--   delete anything here  no                              no                       no
--
-- WHAT AN HQ 'STAFF' LOGIN NOTICES (the intended loss; hq.html is NOT changed by this file):
--   Groups pane. Create group now says "Could not create group: new row violates row-level security policy ...".
--   Rename, Save term and the venue tick send an UPDATE that matches no row the login may write: PostgREST answers
--   success with nothing changed, so the page shows the change until the next reload. Follow-up (page, not SQL): show
--   those Groups controls only when canBilling() (hq.html:1143), as the billing buttons already are.
--   onboard.html is unchanged for staff: they never reached the insert (the Worker refuses /admin/venue for them).
--
-- ORDER (read this).
--   1. Dean runs PRECHECK-bt-rls-259-260-READ-ONLY.sql on live (read only) and main reads it against its expectations.
--   2. Dean pastes this file (the statements after the guard's END marker) in DAYTIME, and reads back (end of file).
--   3. main re-dumps RLS-BASELINE.json (dump-rls-baseline.py) and commits it in the SAME commit as the two tests that
--      pin the old state of these tables: tools/test-admin-forall-lockdown.js (LEFT_OUT, and the baseline lines it
--      expects) and the matching tools/prove-checks.py entries (find by the text vp_venue_staff.vp_venue_staff_admin_all).
--      This branch does NOT change RLS-BASELINE.json: the baseline is the live dump, and a hand-written one would turn
--      the live gate RED from now until the paste.
--   Either order with any page build: no page changes ship with it. The live gate's locks line is RED between the
--   paste and step 3: EXPECTED, do not roll back for it.
--   tools/check-migrations-live.py looks for /rpc/vp_is_hq_owner_or_accounts in the live schema, so a push that adds
--   this file before the paste stops red at step 0: paste first.
-- rollback-safe: an older page build (efc35a34 or later; an onboard.html from before 3 Nov wrote no ticks object, so its by-UID manager add would be refused) loses nothing the current build keeps. No build deletes these rows, inserts a venue or updates a staff row from a browser; onboard's manager insert and the Groups writes stay open to HQ owner/accounts in every build; View as settings saves stay open to every HQ role; the Workers use the service key.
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

-- A lock wait must not queue every venue read behind this paste: give up after 5s, nothing changed (paste again).
set local lock_timeout = '5s';

-- 0. PREFLIGHT (read only). Refuse, changing nothing, unless the database is the one this was written for.
do $pre$
declare
  v_known text[] := array[
    'vp_venue_staff.vp_venue_staff_admin_all',
    'vp_venue_staff.vp_venue_staff_admin_select',
    'vp_venue_staff.vp_venue_staff_hq_insert_manager',
    'vp_venue_staff.vp_venue_staff_host_select',
    'vp_venues.vp_venues_admin_all',
    'vp_venues.vp_venues_admin_write',
    'vp_venues.vp_venues_admin_select',
    'vp_venues.vp_venues_hq_update',
    'vp_venues.vp_venues_host_select',
    'vp_venue_groups.vp_venue_groups_admin_all',
    'vp_venue_groups.vp_venue_groups_admin_select',
    'vp_venue_groups.vp_venue_groups_hq_insert',
    'vp_venue_groups.vp_venue_groups_hq_update',
    'vp_venue_settings.vp_venue_settings_admin_all',
    'vp_venue_settings.vp_venue_settings_admin_select',
    'vp_venue_settings.vp_venue_settings_admin_insert',
    'vp_venue_settings.vp_venue_settings_admin_write',
    'vp_venue_settings.vp_venue_settings_host_select',
    'vp_venue_settings.vp_venue_settings_manager_insert',
    'vp_venue_settings.vp_venue_settings_manager_update'
  ];
  v_bad text;
begin
  if to_regclass('public.vp_venue_staff') is null or to_regclass('public.vp_venues') is null
     or to_regclass('public.vp_venue_groups') is null or to_regclass('public.vp_venue_settings') is null
     or to_regclass('public.vp_platform_admins') is null then
    raise exception 'REFUSED: one of vp_venue_staff, vp_venues, vp_venue_groups, vp_venue_settings, vp_platform_admins is missing. This is not the database this was written for. Nothing was changed.';
  end if;
  if to_regprocedure('public.vp_is_platform_admin()') is null then
    raise exception 'REFUSED: vp_is_platform_admin() is missing. Nothing was changed.';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'public' and table_name = 'vp_venue_staff'
         and column_name in ('role', 'auth_user_id', 'permissions', 'is_account_owner')) <> 4 then
    raise exception 'REFUSED: vp_venue_staff lacks role, auth_user_id, permissions or is_account_owner (migration 146). Nothing was changed.';
  end if;
  -- A policy on these tables that the 8 Dec baseline does not list (and this file does not make) means somebody
  -- changed them since: stop and ask main rather than write over it.
  select string_agg(p.tablename || '.' || p.policyname, ', ') into v_bad
    from pg_policies p
   where p.schemaname = 'public'
     and p.tablename in ('vp_venue_staff', 'vp_venues', 'vp_venue_groups', 'vp_venue_settings')
     and (p.tablename || '.' || p.policyname) <> all (v_known);
  if v_bad is not null then
    raise exception 'REFUSED: a policy that the 8 Dec baseline does not list is on these tables: %. Send this line to main. Nothing was changed.', v_bad;
  end if;
  -- Every HQ Team login must be owner, accounts or staff (217). Another role word would fall outside both sides.
  select string_agg(distinct coalesce(a.role::text, '(null)'), ', ') into v_bad
    from public.vp_platform_admins a
   where a.role is null or a.role::text not in ('owner', 'accounts', 'staff');
  if v_bad is not null then
    raise exception 'REFUSED: vp_platform_admins holds a role other than owner, accounts or staff: %. Send this line to main. Nothing was changed.', v_bad;
  end if;
end
$pre$;

-- 1. The helper: is the signed-in login on the HQ Team list as owner or accounts?
create or replace function public.vp_is_hq_owner_or_accounts()
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select exists (select 1
                   from public.vp_platform_admins a
                  where a.auth_user_id = auth.uid()
                    and a.role in ('owner', 'accounts'))
$fn$;

revoke all on function public.vp_is_hq_owner_or_accounts() from public, anon, authenticated;
grant execute on function public.vp_is_hq_owner_or_accounts() to authenticated;
grant execute on function public.vp_is_hq_owner_or_accounts() to service_role;

comment on function public.vp_is_hq_owner_or_accounts() is
  'True when the signed-in login is on the HQ Team list (vp_platform_admins) as owner or accounts. Gates the browser writes HQ still makes to vp_venue_staff, vp_venues and vp_venue_groups (migration 259, break test 10 Dec 2026 MUST 3). HQ staff read only.';

-- 2. vp_venue_staff: HQ reads all; HQ owner/accounts may add a plain manager (onboard.html:388); nothing else.
drop policy if exists vp_venue_staff_admin_all on public.vp_venue_staff;
drop policy if exists vp_venue_staff_admin_select on public.vp_venue_staff;
create policy vp_venue_staff_admin_select on public.vp_venue_staff
  for select to public
  using (public.vp_is_platform_admin());
drop policy if exists vp_venue_staff_hq_insert_manager on public.vp_venue_staff;
create policy vp_venue_staff_hq_insert_manager on public.vp_venue_staff
  for insert to authenticated
  with check (
        public.vp_is_hq_owner_or_accounts()
    and role = 'manager'
    and coalesce(is_account_owner, false) = false
    and auth_user_id is not null
    and auth_user_id <> auth.uid()
    and not exists (select 1 from public.vp_platform_admins pa where pa.auth_user_id = vp_venue_staff.auth_user_id)
    and jsonb_typeof(permissions) = 'object'
    and permissions -> 'players_optin' = 'false'::jsonb
  );
revoke update, delete, truncate, references, trigger on public.vp_venue_staff from public, anon, authenticated;
revoke insert on public.vp_venue_staff from public, anon;

-- 3. vp_venues: HQ reads all; HQ owner/accounts may update (the column grant leaves group_id only); no insert or delete.
drop policy if exists vp_venues_admin_all on public.vp_venues;
drop policy if exists vp_venues_admin_write on public.vp_venues;
drop policy if exists vp_venues_admin_select on public.vp_venues;
create policy vp_venues_admin_select on public.vp_venues
  for select to public
  using (public.vp_is_platform_admin());
drop policy if exists vp_venues_hq_update on public.vp_venues;
create policy vp_venues_hq_update on public.vp_venues
  for update to authenticated
  using (public.vp_is_hq_owner_or_accounts())
  with check (public.vp_is_hq_owner_or_accounts());
revoke insert, delete, truncate, references, trigger on public.vp_venues from public, anon, authenticated;

-- 4. vp_venue_groups: HQ reads all; HQ owner/accounts create, rename and set the term (hq.html); no delete.
drop policy if exists vp_venue_groups_admin_all on public.vp_venue_groups;
drop policy if exists vp_venue_groups_admin_select on public.vp_venue_groups;
create policy vp_venue_groups_admin_select on public.vp_venue_groups
  for select to public
  using (public.vp_is_platform_admin());
drop policy if exists vp_venue_groups_hq_insert on public.vp_venue_groups;
create policy vp_venue_groups_hq_insert on public.vp_venue_groups
  for insert to authenticated
  with check (public.vp_is_hq_owner_or_accounts());
drop policy if exists vp_venue_groups_hq_update on public.vp_venue_groups;
create policy vp_venue_groups_hq_update on public.vp_venue_groups
  for update to authenticated
  using (public.vp_is_hq_owner_or_accounts())
  with check (public.vp_is_hq_owner_or_accounts());
revoke delete, truncate, references, trigger on public.vp_venue_groups from public, anon, authenticated;
revoke insert, update on public.vp_venue_groups from public, anon;

-- 5. vp_venue_settings: only the FOR ALL goes (it added DELETE). HQ's insert and update policies, every role, stay
--    for View as saves; the venue's manager policies and the guard triggers (193, 229, 242) are not touched.
drop policy if exists vp_venue_settings_admin_all on public.vp_venue_settings;
drop policy if exists vp_venue_settings_admin_select on public.vp_venue_settings;
create policy vp_venue_settings_admin_select on public.vp_venue_settings
  for select to public
  using (public.vp_is_platform_admin());
revoke delete, truncate, references, trigger on public.vp_venue_settings from public, anon, authenticated;
revoke insert, update on public.vp_venue_settings from public, anon;

-- 6. SELF-CHECK: refuse to commit unless every lock is as written above.
do $check$
declare
  v_bad text;
  t text;
begin
  -- no FOR ALL and no DELETE policy left on any of the four
  select string_agg(p.tablename || '.' || p.policyname, ', ') into v_bad
    from pg_policies p
   where p.schemaname = 'public'
     and p.tablename in ('vp_venue_staff', 'vp_venues', 'vp_venue_groups', 'vp_venue_settings')
     and p.cmd in ('ALL', 'DELETE');
  if v_bad is not null then
    raise exception 'Migration 259 self-check: a FOR ALL or DELETE policy is still there: %', v_bad;
  end if;
  -- every write policy on staff, venues and groups is gated on owner/accounts, never on any HQ login
  select string_agg(p.tablename || '.' || p.policyname, ', ') into v_bad
    from pg_policies p
   where p.schemaname = 'public'
     and p.tablename in ('vp_venue_staff', 'vp_venues', 'vp_venue_groups')
     and p.cmd in ('INSERT', 'UPDATE')
     and (coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '')) !~ 'vp_is_hq_owner_or_accounts\(\)';
  if v_bad is not null then
    raise exception 'Migration 259 self-check: a write policy not gated on vp_is_hq_owner_or_accounts(): %', v_bad;
  end if;
  -- the staff insert keeps its manager-only shape
  if not exists (select 1 from pg_policies p
                  where p.schemaname = 'public' and p.tablename = 'vp_venue_staff'
                    and p.policyname = 'vp_venue_staff_hq_insert_manager' and p.cmd = 'INSERT'
                    and p.with_check ~ 'manager' and p.with_check ~ 'players_optin'
                    and p.with_check ~ 'is_account_owner' and p.with_check ~ 'auth\.uid\(\)') then
    raise exception 'Migration 259 self-check: vp_venue_staff_hq_insert_manager is missing or lost its manager-only test';
  end if;
  -- HQ still reads every row of the four (same test as before)
  foreach t in array array['vp_venue_staff', 'vp_venues', 'vp_venue_groups', 'vp_venue_settings'] loop
    if not exists (select 1 from pg_policies p
                    where p.schemaname = 'public' and p.tablename = t and p.policyname = t || '_admin_select'
                      and p.cmd = 'SELECT' and p.qual ~ 'vp_is_platform_admin\(\)') then
      raise exception 'Migration 259 self-check: %_admin_select is missing, so HQ would lose its read of %', t, t;
    end if;
    if has_table_privilege('authenticated', 'public.' || t, 'DELETE') or has_table_privilege('anon', 'public.' || t, 'DELETE')
       or has_table_privilege('authenticated', 'public.' || t, 'TRUNCATE') or has_table_privilege('anon', 'public.' || t, 'TRUNCATE') then
      raise exception 'Migration 259 self-check: a browser key can still delete or truncate %', t;
    end if;
    if has_table_privilege('anon', 'public.' || t, 'INSERT') or has_table_privilege('anon', 'public.' || t, 'UPDATE') then
      raise exception 'Migration 259 self-check: the public key can still write %', t;
    end if;
    if not has_table_privilege('authenticated', 'public.' || t, 'SELECT') then
      raise exception 'Migration 259 self-check: signed-in logins lost SELECT on %', t;
    end if;
  end loop;
  if has_table_privilege('authenticated', 'public.vp_venue_staff', 'UPDATE') then
    raise exception 'Migration 259 self-check: signed-in logins can still update vp_venue_staff';
  end if;
  if has_table_privilege('authenticated', 'public.vp_venues', 'INSERT') then
    raise exception 'Migration 259 self-check: signed-in logins can still insert vp_venues';
  end if;
  -- the pages' kept writes still have their grants
  if not has_table_privilege('authenticated', 'public.vp_venue_staff', 'INSERT')
     or not has_column_privilege('authenticated', 'public.vp_venues', 'group_id', 'UPDATE')
     or not has_table_privilege('authenticated', 'public.vp_venue_groups', 'INSERT')
     or not has_table_privilege('authenticated', 'public.vp_venue_groups', 'UPDATE')
     or not has_table_privilege('authenticated', 'public.vp_venue_settings', 'INSERT')
     or not has_table_privilege('authenticated', 'public.vp_venue_settings', 'UPDATE') then
    raise exception 'Migration 259 self-check: a grant a page still needs is gone (onboard insert, group tick, Groups create/rename, settings save)';
  end if;
  -- View as settings saves for every HQ role, and the venue's own settings policies, are still there
  if (select count(*) from pg_policies p
       where p.schemaname = 'public' and p.tablename = 'vp_venue_settings'
         and p.policyname in ('vp_venue_settings_admin_insert', 'vp_venue_settings_admin_write',
                              'vp_venue_settings_manager_insert', 'vp_venue_settings_manager_update')) <> 4 then
    raise exception 'Migration 259 self-check: a vp_venue_settings write policy a page needs is missing';
  end if;
  -- the helper: definer, pinned path, signed-in logins may run it, the public key may not
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'vp_is_hq_owner_or_accounts'
                    and p.prosecdef and p.provolatile = 's'
                    and exists (select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) c where c like 'search_path=%')) then
    raise exception 'Migration 259 self-check: vp_is_hq_owner_or_accounts() is not a stable definer function with a pinned search_path';
  end if;
  if has_function_privilege('anon', 'public.vp_is_hq_owner_or_accounts()', 'execute')
     or not has_function_privilege('authenticated', 'public.vp_is_hq_owner_or_accounts()', 'execute') then
    raise exception 'Migration 259 self-check: wrong EXECUTE grants on vp_is_hq_owner_or_accounts()';
  end if;
end
$check$;

commit;

notify pgrst, 'reload schema';

-- READ-BACK (read only, after it runs):
--   a) the policies (expect exactly these 15 rows):
--   select tablename, policyname, cmd, array_to_string(roles, ',') as roles from pg_policies
--    where schemaname = 'public' and tablename in ('vp_venue_staff', 'vp_venues', 'vp_venue_groups', 'vp_venue_settings')
--    order by 1, 2;
--     vp_venue_groups    vp_venue_groups_admin_select        SELECT public
--     vp_venue_groups    vp_venue_groups_hq_insert           INSERT authenticated
--     vp_venue_groups    vp_venue_groups_hq_update           UPDATE authenticated
--     vp_venue_settings  vp_venue_settings_admin_insert      INSERT public
--     vp_venue_settings  vp_venue_settings_admin_select      SELECT public
--     vp_venue_settings  vp_venue_settings_admin_write       UPDATE public
--     vp_venue_settings  vp_venue_settings_host_select       SELECT authenticated
--     vp_venue_settings  vp_venue_settings_manager_insert    INSERT authenticated
--     vp_venue_settings  vp_venue_settings_manager_update    UPDATE authenticated
--     vp_venue_staff     vp_venue_staff_admin_select         SELECT public
--     vp_venue_staff     vp_venue_staff_host_select          SELECT authenticated
--     vp_venue_staff     vp_venue_staff_hq_insert_manager    INSERT authenticated
--     vp_venues          vp_venues_admin_select              SELECT public
--     vp_venues          vp_venues_host_select               SELECT authenticated
--     vp_venues          vp_venues_hq_update                 UPDATE authenticated
--   b) the grants (expect anon: SELECT only on each; authenticated: SELECT on each, plus INSERT on vp_venue_staff,
--      INSERT and UPDATE on vp_venue_groups and vp_venue_settings, and nothing else):
--   select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
--    where table_schema = 'public' and grantee in ('anon', 'authenticated', 'PUBLIC')
--      and table_name in ('vp_venue_staff', 'vp_venues', 'vp_venue_groups', 'vp_venue_settings') group by 1, 2 order by 1, 2;
--   c) the group tick's column grant is still there (expect one row: group_id):
--   select column_name from information_schema.column_privileges
--    where table_schema = 'public' and table_name = 'vp_venues' and grantee = 'authenticated' and privilege_type = 'UPDATE';
--   d) BEHAVIOUR (one block; WRITES NOTHING: it always ends in its own raise, which rolls the statement back). Put a
--      real HQ STAFF login and a real HQ OWNER or ACCOUNTS login in the two lines (select auth_user_id, role from
--      public.vp_platform_admins order by role;), and any venue id. Verdict OK = staff refused, owner allowed.
--   do $rb$
--   declare
--     staff_id text := '<HQ STAFF auth_user_id>';
--     boss_id  text := '<HQ OWNER or ACCOUNTS auth_user_id>';
--     venue    uuid := '<any vp_venues.id>';
--     staff_ins text := 'allowed'; staff_del text := 'allowed'; staff_read bigint; boss_read bigint; boss_ins text := 'allowed';
--   begin
--     perform set_config('request.jwt.claims', json_build_object('sub', staff_id, 'role', 'authenticated')::text, true);
--     perform set_config('request.jwt.claim.sub', staff_id, true);
--     execute 'set local role authenticated';
--     begin
--       execute format('insert into public.vp_venue_staff (venue_id, auth_user_id, role, display_name) values (%L, %L, ''owner'', ''readback'')', venue, staff_id);
--     exception when others then staff_ins := 'refused:' || sqlstate; end;
--     begin
--       execute format('delete from public.vp_venues where id = %L', venue);
--     exception when others then staff_del := 'refused:' || sqlstate; end;
--     execute 'select count(*) from public.vp_venues' into staff_read;
--     perform set_config('request.jwt.claims', json_build_object('sub', boss_id, 'role', 'authenticated')::text, true);
--     perform set_config('request.jwt.claim.sub', boss_id, true);
--     execute 'select count(*) from public.vp_venues' into boss_read;
--     begin
--       execute format('insert into public.vp_venue_staff (venue_id, auth_user_id, role, display_name) values (%L, %L, ''owner'', ''readback'')', venue, boss_id);
--     exception when others then boss_ins := 'refused:' || sqlstate; end;
--     raise exception 'READ-BACK d (nothing changed): %. staff owner-row insert=% (expect refused:42501) staff venue delete=% (expect refused:42501) staff reads % venues, owner/accounts reads % (expect equal, all) owner/accounts self-owner insert=% (expect refused:42501)',
--       case when staff_ins = 'refused:42501' and staff_del = 'refused:42501' and boss_ins = 'refused:42501' and staff_read = boss_read and staff_read > 0
--            then 'OK' else 'WRONG: send this line to main' end,
--       staff_ins, staff_del, staff_read, boss_read, boss_ins;
--   end
--   $rb$;
--   e) main re-dumps RLS-BASELINE.json (ORDER step 3).
--
-- ROLLBACK (puts back exactly what RLS-BASELINE.json had on 8 Dec; this RE-OPENS the hole):
--   begin;
--   drop policy if exists vp_venue_staff_admin_select on public.vp_venue_staff;
--   drop policy if exists vp_venue_staff_hq_insert_manager on public.vp_venue_staff;
--   create policy vp_venue_staff_admin_all on public.vp_venue_staff for all to public
--     using (public.vp_is_platform_admin()) with check (public.vp_is_platform_admin());
--   drop policy if exists vp_venues_admin_select on public.vp_venues;
--   drop policy if exists vp_venues_hq_update on public.vp_venues;
--   create policy vp_venues_admin_all on public.vp_venues for all to public
--     using (public.vp_is_platform_admin()) with check (public.vp_is_platform_admin());
--   create policy vp_venues_admin_write on public.vp_venues for update to public
--     using (public.vp_is_platform_admin()) with check (public.vp_is_platform_admin());
--   drop policy if exists vp_venue_groups_admin_select on public.vp_venue_groups;
--   drop policy if exists vp_venue_groups_hq_insert on public.vp_venue_groups;
--   drop policy if exists vp_venue_groups_hq_update on public.vp_venue_groups;
--   create policy vp_venue_groups_admin_all on public.vp_venue_groups for all to public
--     using (public.vp_is_platform_admin()) with check (public.vp_is_platform_admin());
--   drop policy if exists vp_venue_settings_admin_select on public.vp_venue_settings;
--   create policy vp_venue_settings_admin_all on public.vp_venue_settings for all to public
--     using (public.vp_is_platform_admin()) with check (public.vp_is_platform_admin());
--   grant insert, update, delete, truncate, references, trigger on public.vp_venue_staff to authenticated;
--   grant insert, delete, truncate, references, trigger on public.vp_venues to authenticated;
--   grant insert, update, delete, truncate, references, trigger on public.vp_venue_groups to authenticated;
--   grant insert, update, delete, truncate, references, trigger on public.vp_venue_settings to authenticated;
--   drop function if exists public.vp_is_hq_owner_or_accounts();
--   commit;
--   notify pgrst, 'reload schema';
--   (anon's write grants went in 241 and are not put back. Check the PRECHECK section C answer, saved before the paste,
--   against information_schema after a rollback.)
