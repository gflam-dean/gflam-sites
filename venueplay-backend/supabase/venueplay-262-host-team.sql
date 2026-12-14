-- =====================================================================
-- Migration 262: SEVERAL HOSTS UNDER ONE HOST COMPANY (11 Dec 2026; Dean: "a host company can have several hosts running
-- different venues"; memory host-plan-decisions-11dec; builds/host-remove-carryon-team-11dec.md piece 3; branch
-- fix/host-remove-carryon-team-11dec)
-- ---------------------------------------------------------------------
-- WHAT. ONE new table, nothing else. No existing table, column, policy, grant, view or function is changed.
--   vp_host_team   one row per TEAM HOST: a login (by mobile, the same text-code sign-in as everyone) that the host
--                  account's OWNER added to their company. The owner stays vp_host_accounts.auth_user_id (still UNIQUE,
--                  one owner login per host account, as 235 made it); a team host is never that login.
--     host_id            the host company (deleted with it)
--     auth_user_id       the team host's login; UNIQUE: one login is on at most one host company's team
--     display_name       the name the owner typed (80 at most)
--     mobile             as shown (0400 111 222), 20 at most
--     venue_ids          the venues the owner picked for them (the Worker only accepts the company's own active ones)
--     staff_made         the venues where the Worker MADE their host staff row, so taking them off removes only those
--     can_see_bills      the owner let them see the bills and change team counts (off by default)
--     can_remove_venues  the owner let them take a venue off the plan (off by default)
--   THE BILL STAYS THE COMPANY'S: nothing here is billed; vp_host_bills and the bill rules are untouched.
--
-- WHO CAN READ OR WRITE. Nobody but the service role (the billing Worker), exactly as 235's four host tables: row level
-- security ON, NO policy, every grant revoked from public, anon and authenticated, select/insert/update/delete granted to
-- service_role. No policy is added or widened anywhere, so vp_is_hq_owner_or_accounts() is not needed: HQ reads the team
-- through the Worker's /admin/host-plan/list (owner or accounts), and only the owner's own login writes it through
-- /host-plan/team-*. A team host's own browser can never read the table. No player data.
--
-- EITHER ORDER WITH THE WORKER. The Worker's team code sits behind VPH_HOST_PLAN like every host plan route. Before this
-- runs the Worker reads the missing table (404/400) as "nobody is on a team": the owner's Your team card answers
-- "not switched on yet" (503) and adds nobody, every other host plan answer is as before, and the game Worker's lock
-- holds exactly as before (a team read that fails is "not on the team").
--
-- NUMBER 262: held for fix/host-remove-carryon-team-11dec by the coordinator on 11 Dec 2026 (259/260 fix/bt-sql-10dec,
-- 261 fix/next-question-once-11dec, 263 fix/host-card-billing-11dec); checked free on every branch and scratchpad worktree.
-- WRITTEN, NOT RUN: not run on TEST, not run on LIVE. The file as committed carries the VP-STAGING-GUARD block, which
-- REFUSES on the live project: the LIVE run is the statements after the guard's END marker. TEST first
-- (python3 tools/staging/run-on-test.py run venueplay-backend/supabase/venueplay-262-host-team.sql), twice (safe twice),
-- with the read-back after each. NO ROW PROBE (an empty table would hold release step 0 red, as 235).
-- After it runs on LIVE: python3 venueplay-backend/tools/dump-rls-baseline.py (one new locked table) and the COLUMNS dump.
--
-- ROLLBACK (only with VPH_HOST_PLAN off or a Worker without the team code live; drops every team host's place, not their
-- login or their staff rows, which the Worker would no longer know it made; take each team host off first):
--   drop table if exists public.vp_host_team;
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

-- ONE block: the checks, the table, the locks and the after-check run as one statement, so a refusal anywhere changes nothing.
do $m262$
begin
  perform set_config('lock_timeout', '3s', true);   -- auth.users and vp_host_accounts: never queue sign-ins behind a long transaction
  if to_regclass('public.vp_host_accounts') is null then
    raise exception 'REFUSED: vp_host_accounts (migration 235) is missing. Nothing was changed.';
  end if;

  create table if not exists public.vp_host_team (
    id                 uuid primary key default gen_random_uuid(),
    host_id            uuid not null references public.vp_host_accounts(id) on delete cascade,
    auth_user_id       uuid not null references auth.users(id) on delete cascade,
    display_name       text,
    mobile             text,
    venue_ids          uuid[] not null default '{}',
    staff_made         uuid[] not null default '{}',
    can_see_bills      boolean not null default false,
    can_remove_venues  boolean not null default false,
    created_at         timestamptz not null default now(),
    updated_at         timestamptz not null default now(),
    created_by         uuid
  );
  if not exists (select 1 from pg_constraint where conname = 'vp_host_team_shape') then
    alter table public.vp_host_team add constraint vp_host_team_shape check (
          (display_name is null or char_length(display_name) <= 80)
      and (mobile is null or char_length(mobile) <= 20)
      and cardinality(venue_ids) <= 200
      and cardinality(staff_made) <= 200
    );
  end if;
  -- One host company per login, and one place per login on it.
  create unique index if not exists vp_host_team_one_per_login on public.vp_host_team (auth_user_id);
  create index if not exists vp_host_team_host_idx on public.vp_host_team (host_id);

  -- THE LOCKS, the same as 235's four: RLS on, no policy, service role only.
  alter table public.vp_host_team enable row level security;
  revoke all on public.vp_host_team from public, anon, authenticated;
  grant select, insert, update, delete on public.vp_host_team to service_role;
  if exists (select 1 from pg_policy where polrelid = 'public.vp_host_team'::regclass) then
    raise exception 'REFUSED: vp_host_team has a row level security policy; this file expects none (service role only). Nothing was changed.';
  end if;
  if has_table_privilege('anon', 'public.vp_host_team'::regclass, 'select,insert,update,delete')
     or has_table_privilege('authenticated', 'public.vp_host_team'::regclass, 'select,insert,update,delete') then
    raise exception 'REFUSED: a browser role can still reach vp_host_team. Nothing was changed.';
  end if;

  comment on table public.vp_host_team is
    'Host plan (migration 262): team hosts a host account owner added (login by mobile), the venues they may run, and whether they may see bills or take venues off. The bill stays the company''s. Service role only.';
end
$m262$;

-- Read back (read-only, counts and locks only, never a row):
select c.relname                                                                          as table_name,
       c.relrowsecurity                                                                   as rls_on,
       (select count(*) from pg_policy p where p.polrelid = c.oid)                        as policies,
       has_table_privilege('anon', c.oid, 'select,insert,update,delete')                  as anon_any,
       has_table_privilege('authenticated', c.oid, 'select,insert,update,delete')         as authenticated_any,
       has_table_privilege('service_role', c.oid, 'select')
         and has_table_privilege('service_role', c.oid, 'insert')
         and has_table_privilege('service_role', c.oid, 'update')
         and has_table_privilege('service_role', c.oid, 'delete')                         as service_role_all,
       (select count(*) from information_schema.columns k
         where k.table_schema = 'public' and k.table_name = c.relname)                   as columns
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relname = 'vp_host_team';
-- expects 1 row: rls_on = true, policies = 0, anon_any = false, authenticated_any = false, service_role_all = true, columns = 12.
-- And 235's tables are unchanged (run before AND after; the answers must match):
--   select count(*) from public.vp_host_accounts;  select count(*) from public.vp_venue_staff;
