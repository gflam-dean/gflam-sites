-- =====================================================================
-- PRECHECK for migrations 259 and 260 (break test 10 Dec 2026, MUST 3 and MUST 4). READ ONLY: every statement below
-- is a SELECT. Nothing here changes anything. Dean runs it on LIVE first, one section at a time, and sends the
-- answers to main, who compares them with the EXPECT lines (taken from RLS-BASELINE.json, live dump of 8 Dec, and
-- the repo's SQL). Any difference: STOP, do not paste 259 or 260 until main has read it.
-- Notes: ~/venue-enrich/builds/break-test-10dec/fix-sql.md.
-- =====================================================================

-- A. The HQ test functions. Their bodies are NOT in the repo (security.md U2): read them.
--    EXPECT vp_is_platform_admin(): SECURITY DEFINER, true for ANY row of public.vp_platform_admins for auth.uid()
--    (owner, accounts AND staff; that is the hole 259 closes). If it already tests role in ('owner','accounts'),
--    259 is still safe to run but MUST 3 was smaller than written: tell main.
--    EXPECT vp_is_admin(): the same shape (217 reads the Team list through it).
--    EXPECT vp_owner_manager_venue_ids(): 231's body (role in ('owner','manager') only, no players_optin): the MUST 4 hole.
--    EXPECT vp_staff_venue_ids(): as REFERENCE-vp-staff-venue-ids-READ-ONLY.sql.
select p.proname, p.prosecdef, p.provolatile, p.proconfig, pg_get_functiondef(p.oid) as definition
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('vp_is_platform_admin', 'vp_is_admin', 'vp_owner_manager_venue_ids', 'vp_staff_venue_ids',
                     'vp_is_hq_owner_or_accounts')
 order by p.proname;
--    EXPECT 4 rows. A 5th row named vp_is_hq_owner_or_accounts means 259 has already run.

-- B. The policies today on the five tables.
--    EXPECT exactly these 13 rows (cmd, roles, and the test in qual / with_check):
--      vp_members         vp_members_owner_manager_select    SELECT {authenticated}  roster_id in rosters at vp_owner_manager_venue_ids()
--      vp_venue_groups    vp_venue_groups_admin_all          ALL    {public}         vp_is_platform_admin() / vp_is_platform_admin()
--      vp_venue_settings  vp_venue_settings_admin_all        ALL    {public}         vp_is_platform_admin() / vp_is_platform_admin()
--      vp_venue_settings  vp_venue_settings_admin_insert     INSERT {public}         - / vp_is_platform_admin()
--      vp_venue_settings  vp_venue_settings_admin_write      UPDATE {public}         vp_is_platform_admin() / vp_is_platform_admin()
--      vp_venue_settings  vp_venue_settings_host_select      SELECT {authenticated}  venue_id in vp_staff_venue_ids()
--      vp_venue_settings  vp_venue_settings_manager_insert   INSERT {authenticated}  - / owner or manager staff row at the venue
--      vp_venue_settings  vp_venue_settings_manager_update   UPDATE {authenticated}  owner or manager staff row / same
--      vp_venue_staff     vp_venue_staff_admin_all           ALL    {public}         vp_is_platform_admin() / vp_is_platform_admin()
--      vp_venue_staff     vp_venue_staff_host_select         SELECT {authenticated}  venue_id in vp_staff_venue_ids()
--      vp_venues          vp_venues_admin_all                ALL    {public}         vp_is_platform_admin() / vp_is_platform_admin()
--      vp_venues          vp_venues_admin_write              UPDATE {public}         vp_is_platform_admin() / vp_is_platform_admin()
--      vp_venues          vp_venues_host_select              SELECT {authenticated}  id in vp_staff_venue_ids()
--    (13 rows with the vp_members one; any other name, or a 'permissive' that is not PERMISSIVE: STOP.)
select tablename, policyname, permissive, cmd, roles, qual, with_check
  from pg_policies
 where schemaname = 'public'
   and tablename in ('vp_venue_staff', 'vp_venues', 'vp_venue_groups', 'vp_venue_settings', 'vp_members')
 order by tablename, policyname;

-- C. The grants today (table level), and the vp_venues column grant.
--    EXPECT anon: SELECT only on each of the five.
--    EXPECT authenticated: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on vp_members,
--      vp_venue_groups, vp_venue_settings and vp_venue_staff; on vp_venues the same WITHOUT UPDATE (migration 145).
--    SAVE THIS ANSWER: the 259 rollback is checked against it.
select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) as privileges
  from information_schema.role_table_grants
 where table_schema = 'public' and grantee in ('anon', 'authenticated', 'PUBLIC')
   and table_name in ('vp_venue_staff', 'vp_venues', 'vp_venue_groups', 'vp_venue_settings', 'vp_members')
 group by table_name, grantee
 order by table_name, grantee;
--    EXPECT one row: group_id (HQ's group tick, migration 145).
select column_name
  from information_schema.column_privileges
 where table_schema = 'public' and table_name = 'vp_venues' and grantee = 'authenticated' and privilege_type = 'UPDATE';

-- D. The HQ Team roles. EXPECT only owner, accounts and staff (259 refuses otherwise). Counts only.
select role::text as role, count(*) as logins from public.vp_platform_admins group by 1 order by 1;

-- E. Nothing outside the pages writes these four tables under the caller's rights (the repo cannot see live-only
--    functions). EXPECT 0 rows. A row here is a function (not SECURITY DEFINER) that inserts, updates or deletes one
--    of them: send its name to main before pasting 259.
select p.proname
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and not p.prosecdef
   and p.prosrc ~* '(insert\s+into|update|delete\s+from)\s+(public\.)?(vp_venue_staff|vp_venues|vp_venue_groups|vp_venue_settings)\M'
 order by 1;

-- F. Has anybody used the MUST 3 hole? HQ Team logins that hold an OWNER or account-owner staff row at a venue.
--    EXPECT only rows Dean recognises (for example his own login on a test venue). An HQ 'staff' login here, or a row
--    created by nobody's onboarding: tell main straight away, before anything else.
select v.name as venue, a.role::text as hq_role, s.role as staff_role, s.is_account_owner, s.created_at
  from public.vp_venue_staff s
  join public.vp_platform_admins a on a.auth_user_id = s.auth_user_id
  join public.vp_venues v on v.id = s.venue_id
 where s.role = 'owner' or s.is_account_owner
 order by s.created_at desc;

-- G. Who loses the members list's full rows with 260 (MUST 4). Per venue with members: owner/manager logins that
--    read the full rows today (231's rule), and how many still will (260's rule, written out here as a SELECT).
--    EXPECT every venue's owner to stay: keeps >= 1 wherever today >= 1. Each login that drops out is a manager whose
--    players_optin is not true (or is false on another venue of the same account). Read the dropped list with Dean:
--    any manager there who SHOULD see contacts gets the tick on the Account page (People) after, not before.
--    GROUPED venues (founding_id null) have no Account page (the billing Worker answers 404 with no account), and every
--    manager there was added with the tick off: after 260 only their owner reads full rows. If one SHOULD, main writes a
--    one-row SQL tick for Dean to paste; never guess it.
with staff as (
  select s.venue_id, s.auth_user_id, s.role, v.founding_id
    from public.vp_venue_staff s join public.vp_venues v on v.id = s.venue_id
   where s.role in ('owner', 'manager') and s.auth_user_id is not null
),
judged as (
  select st.*,
         exists (select 1 from public.vp_venue_staff o join public.vp_venues ov on ov.id = o.venue_id
                  where o.auth_user_id = st.auth_user_id and o.role in ('owner', 'manager')
                    and (o.role = 'owner' or o.is_account_owner)
                    and (ov.id = st.venue_id or ov.founding_id = st.founding_id)) as is_owner,
         exists (select 1 from public.vp_venue_staff o join public.vp_venues ov on ov.id = o.venue_id
                  where o.auth_user_id = st.auth_user_id and o.role in ('owner', 'manager')
                    and (ov.id = st.venue_id or ov.founding_id = st.founding_id)
                    and o.permissions -> 'players_optin' = 'true'::jsonb) as ticked,
         exists (select 1 from public.vp_venue_staff o join public.vp_venues ov on ov.id = o.venue_id
                  where o.auth_user_id = st.auth_user_id and o.role in ('owner', 'manager')
                    and (ov.id = st.venue_id or ov.founding_id = st.founding_id)
                    and o.permissions -> 'players_optin' = 'false'::jsonb) as refused
    from staff st
)
select v.name as venue,
       (select count(*) from public.vp_members m join public.vp_member_rosters r on r.id = m.roster_id
         where r.venue_id = v.id) as members,
       count(distinct j.auth_user_id) as reads_today,
       count(distinct j.auth_user_id) filter (where j.is_owner or (j.ticked and not j.refused)) as reads_after_260,
       count(distinct j.auth_user_id) filter (where j.is_owner) as owners_after
  from judged j join public.vp_venues v on v.id = j.venue_id
 where exists (select 1 from public.vp_member_rosters r join public.vp_members m on m.roster_id = r.id where r.venue_id = v.id)
 group by v.id, v.name
 order by v.name;
--    For the 260 read-back block you need one OWNER and one UNTICKED MANAGER at a venue with members: this lists them
--    (ids only, no contact data).
-- select v.name as venue, s.venue_id, s.auth_user_id, s.role, s.is_account_owner, s.permissions -> 'players_optin' as players_optin
--   from public.vp_venue_staff s join public.vp_venues v on v.id = s.venue_id
--  where s.role in ('owner', 'manager')
--    and exists (select 1 from public.vp_member_rosters r join public.vp_members m on m.roster_id = r.id where r.venue_id = s.venue_id)
--  order by v.name, s.role;
