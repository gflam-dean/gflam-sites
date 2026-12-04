-- =====================================================================
-- Migration 248: ACCOUNT MANAGER PER VENUE, AND THE HQ TEAM'S SENDING NAMES WITHOUT A LOGIN (2 Dec 2026; INBOX 1016-1019;
-- branch queue/account-manager-2dec; builds/row-1016-account-manager-2dec.md)
-- ---------------------------------------------------------------------
-- WHY. Dean: an 'Account manager' dropdown on every prospect and venue in HQ. Every automatic email and text in the
-- prospect process signs with that person's name. The dropdown lists the HQ TEAM: every HQ login (read LIVE from
-- vp_platform_admins by the billing Worker, never copied here) plus the SENDING NAMES Harry, Kayla and Sarah, who are
-- NOT HQ logins and must never become one.
--
-- WHAT. Two new tables. Nothing existing is changed: no column added to any existing table, no row touched, no policy
-- or grant on an existing table.
--   1. vp_hq_team_names: a sending name with NO LOGIN. A display name and the mailboxes it signs for. There is no
--      auth_user_id, no email login, no mobile, no password and no role column, so a row here can never sign in: the
--      Worker's HQ check (vpaRequireAdmin) reads only vp_platform_admins. kind is always 'sender' (HQ logins are never
--      copied in: the Worker reads them live, so a new HQ login is in the dropdown at once). Rows are switched off
--      (active false), never deleted, so the audit log and old choices keep the name.
--   2. vp_account_managers: the choice, ONE ROW PER VENUE (a prospect is a venue: vp_prospects is keyed by venue_id), so
--      the Prospects row and the venue's Details write the same one. manager_kind 'admin' = manager_id is an HQ login's
--      auth_user_id; 'sender' = a vp_hq_team_names id. Who changed it and when: changed_by (the HQ login),
--      changed_label (its name then), changed_at. No row = not set = the Mac signs with whoever has been emailing them.
--      Deleted with its venue (on delete cascade).
--   Both: RLS on with NO policies, every privilege revoked from public, anon and authenticated; service_role only. HQ
--   reads and writes them through Worker routes (owner/accounts; the sending names owner only), never from the browser.
--
-- WHY NOT COLUMNS ON vp_prospects AND vp_venues. A prospect and its venue are the same venue_id, so two columns would be
-- two answers that can disagree; and venue logins read their own vp_venues row from the browser, which would hand every
-- venue the internal id of the HQ person managing it. One service-role table answers both pages.
--
-- ORDER. No earlier numbered migration is needed beyond what live already has (vp_venues, vp_platform_admins): this file
-- REFUSES if vp_venues is missing. Either order with the Worker: before 248 the new Worker's reads list the HQ logins only
-- (senders_ready false) and every write answers 503 'Run migration 248 first. Nothing was changed.'; an older Worker after
-- 248 never names either table.
--
-- WRITTEN, NOT RUN: not on TEST, not on LIVE. The file as committed carries the VP-STAGING-GUARD block, which REFUSES on
-- the live project: the LIVE run is everything between the guard's END marker and the end of the file
-- (builds/row-1016-am-2dec/248-LIVE-paste.sql is exactly that). TEST first (main:
-- python3 tools/staging/run-on-test.py run venueplay-backend/supabase/venueplay-248-account-managers.sql), twice (safe
-- twice), then the READ-BACK below. After the LIVE run: python3 venueplay-backend/tools/dump-rls-baseline.py and the
-- COLUMNS dump (two new tables); commit both on this branch.
--
-- READ-BACK (read only; paste after the file). Expect: two rows; rls_on true, policies 0, anon_any / authenticated_any /
-- public_any false, service_role_all true on both; senders_kind_check true; sender_login_columns 0 (no way to sign in).
--   select c.relname as table_name,
--          c.relrowsecurity as rls_on,
--          (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as policies,
--          has_table_privilege('anon', c.oid, 'select,insert,update,delete')          as anon_any,
--          has_table_privilege('authenticated', c.oid, 'select,insert,update,delete') as authenticated_any,
--          has_table_privilege('public', c.oid, 'select,insert,update,delete')        as public_any,
--          (has_table_privilege('service_role', c.oid, 'select') and has_table_privilege('service_role', c.oid, 'insert')
--           and has_table_privilege('service_role', c.oid, 'update') and has_table_privilege('service_role', c.oid, 'delete')) as service_role_all,
--          exists (select 1 from pg_constraint k where k.conrelid = 'public.vp_hq_team_names'::regclass and k.conname = 'vp_hq_team_names_kind') as senders_kind_check,
--          (select count(*) from information_schema.columns i where i.table_schema = 'public' and i.table_name = 'vp_hq_team_names'
--             and i.column_name in ('auth_user_id', 'email', 'mobile', 'phone', 'password', 'role')) as sender_login_columns
--     from pg_class c join pg_namespace n on n.oid = c.relnamespace
--    where n.nspname = 'public' and c.relname in ('vp_hq_team_names', 'vp_account_managers')
--    order by c.relname;
--
-- ROLLBACK (either order with the Worker; loses only the choices and sending names made since): paste as one piece:
--   drop table if exists public.vp_account_managers;
--   drop table if exists public.vp_hq_team_names;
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
set lock_timeout = '3s';
-- LOCK LIMIT (review 3 Dec, S1): the foreign key on vp_account_managers locks vp_venues (venue writes wait, reads do not).
-- If that lock is not free within 3 s this stops with "canceling statement due to lock timeout": paste again later (safe
-- twice). reset lock_timeout at the end, so the limit does not outlive this paste.

do $pre248$
begin
  if to_regclass('public.vp_venues') is null then
    raise exception 'REFUSED: public.vp_venues is not here, so this is not the venueplay database. Nothing was changed.';
  end if;
  if to_regclass('public.vp_platform_admins') is null then
    raise exception 'REFUSED: public.vp_platform_admins is not here, so this is not the venueplay database. Nothing was changed.';
  end if;
end
$pre248$;

create table if not exists public.vp_hq_team_names (
  id             uuid primary key default gen_random_uuid(),
  kind           text not null default 'sender',
  display_name   text not null,
  mailboxes      text[] not null default '{}'::text[],
  active         boolean not null default true,
  created_by     uuid,                      -- the HQ login that added it (no foreign key: a removed login keeps the history)
  created_label  text,                      -- that login's name at the time
  created_at     timestamptz not null default now()
);
do $c248$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.vp_hq_team_names'::regclass and conname = 'vp_hq_team_names_kind') then
    alter table public.vp_hq_team_names add constraint vp_hq_team_names_kind check (kind = 'sender');
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.vp_hq_team_names'::regclass and conname = 'vp_hq_team_names_name') then
    alter table public.vp_hq_team_names add constraint vp_hq_team_names_name check (length(btrim(display_name)) between 1 and 40);
  end if;
end
$c248$;
-- One ACTIVE sending name per name (case and spaces ignored); a switched-off one may share it.
create unique index if not exists vp_hq_team_names_active_name_uniq on public.vp_hq_team_names (lower(btrim(display_name))) where active;

create table if not exists public.vp_account_managers (
  venue_id       uuid primary key references public.vp_venues(id) on delete cascade,
  manager_kind   text not null,
  manager_id     uuid not null,             -- 'admin': vp_platform_admins.auth_user_id; 'sender': vp_hq_team_names.id
  changed_by     uuid,                      -- the HQ login that made the choice
  changed_label  text,                      -- its name at the time
  changed_at     timestamptz not null default now()
);
do $k248$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.vp_account_managers'::regclass and conname = 'vp_account_managers_kind') then
    alter table public.vp_account_managers add constraint vp_account_managers_kind check (manager_kind in ('admin', 'sender'));
  end if;
end
$k248$;
create index if not exists vp_account_managers_manager_idx on public.vp_account_managers (manager_id);

alter table public.vp_hq_team_names enable row level security;
alter table public.vp_account_managers enable row level security;
-- Service role only (the billing Worker). Safe to run twice.
revoke all on public.vp_hq_team_names from public, anon, authenticated;
revoke all on public.vp_account_managers from public, anon, authenticated;
grant select, insert, update, delete on public.vp_hq_team_names to service_role;
grant select, insert, update, delete on public.vp_account_managers to service_role;

comment on table public.vp_hq_team_names is
  'HQ team SENDING NAMES with NO LOGIN (migration 248): display name + mailboxes it signs for. Never a sign-in. HQ logins are read live from vp_platform_admins, never copied here. Service role only.';
comment on table public.vp_account_managers is
  'Account manager per venue (migration 248): who signs its automatic emails and texts. manager_kind admin = vp_platform_admins.auth_user_id, sender = vp_hq_team_names.id. No row = not set. Service role only.';

reset lock_timeout;
