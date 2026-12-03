-- =====================================================================
-- Migration 235: the HOST PLAN schema (30 Nov 2026; INBOX 854 Job A, host-launch-readiness-30nov.md job 1)
-- ---------------------------------------------------------------------
-- WHAT. Four NEW tables, nothing else. No existing table, column, policy, grant, view or function is changed, so every
-- venue on venueplay today reads and plays exactly as before (memory: defaults never move existing venues).
--
--   vp_host_accounts  one row per trivia host / trivia company login: trading name, contact, status, and HQ's
--                     per-host switch plan_on (false by default). billing_mode can only be 'manual' (Dean, 27 Nov,
--                     A233: launching with host billing done by hand is OK). Card billing for hosts is a LATER
--                     migration that widens the check; until then the database itself refuses any other mode.
--   vp_host_venues    the venues a host runs on the host plan: which games (trivia, musical only: Q2 default, the
--                     regulated games stay with the venue), the nights, and the TEAM COUNT (teams per venue, counted per
--                     phone; memory trivia-host-pricing). A lower count waits in pending_team_count until the next bill
--                     (group billing rule: a decrease takes effect from the next cycle). ONE active host per venue.
--   vp_host_bills     what HQ billed a host BY HAND for one period: teams, the rate, the amount, the invoice reference
--                     and a snapshot of the venues and team counts it covered. One live (not void) bill per host per
--                     period start, so a period cannot be billed twice. Amounts are GST INCLUSIVE, the same as every
--                     venueplay price (memory stripe-manages-gst): there is no GST column on purpose.
--   vp_host_events    the host plan's audit trail (host added, venue linked/ended, games/team count changed, bill
--                     recorded): append only, the database refuses an update or delete.
--
-- WHO CAN READ OR WRITE. Nobody but the service role (the billing Worker). Each table: row level security ON, NO policy,
-- every grant revoked from public, anon and authenticated (Supabase's default privileges hand new tables to anon and
-- authenticated: the 24 Nov finding on 228, so the revoke is explicit), and select/insert/update/delete granted to
-- service_role. A venue login, a host login or the public key cannot read a host's account, bills or team counts
-- directly; the Worker decides who sees what. The tables hold NO player data (no player names, phones or emails). They do
-- hold the host's own contact details, which is why they are service role only.
--
-- EITHER ORDER WITH THE WORKER. The Worker's host plan routes sit behind VPH_HOST_PLAN (OFF, the variable is not set):
-- while it is off every route answers 404 and none of these tables is read. With the switch on before this runs, the
-- routes answer "not switched on yet" (503), never a wrong answer. Running this file changes nothing anyone can see.
--
-- NUMBER 235: reserved for the host schema since 26 Nov (MIGRATION-NUMBERS.md row 240, INBOX 845/854); 236 to 239 free,
-- 243 held (staff-join), 244 junk, 245 (915 index), 246 opt-in view. No ref has a 235 file (checked 30 Nov over every
-- local and remote branch). Branch feature/host-account-30nov.
-- WRITTEN, NOT RUN: not run on TEST, not run on LIVE. The file as committed carries the VP-STAGING-GUARD block, which
-- REFUSES on the live project: the LIVE run is the statements between the guard's END marker and the end of the file.
-- TEST first (python3 tools/staging/run-on-test.py run venueplay-backend/supabase/venueplay-235-host-plan.sql), twice
-- (it is safe twice), with the read-back after each.
-- NO ROW PROBE on purpose (review 3 Dec, M1): vp_host_accounts is empty until the host night, and release step 0 reads an
-- empty answer to a row probe as "not live". The four tables are asked for by name, which proves this ran.
-- LOCK LIMIT (review 3 Dec, M2): the block's first statement sets a 3 s lock_timeout (the foreign keys lock auth.users and
-- vp_venues). Refused after 3 s = nothing changed; paste again a minute later.
-- After it runs on LIVE: python3 venueplay-backend/tools/dump-rls-baseline.py (four tables, RLS on, no policy, no grant)
-- and commit RLS-BASELINE.json + COLUMNS-BASELINE.json on this branch.
--
-- ROLLBACK (only once the Worker's VPH_HOST_PLAN is off or the Worker without host plan routes is live; drops host plan
-- data, so export the four tables first if any real host is on it):
--   begin;
--   drop table if exists public.vp_host_events;
--   drop table if exists public.vp_host_bills;
--   drop table if exists public.vp_host_venues;
--   drop table if exists public.vp_host_accounts;
--   drop function if exists public.vp_host_events_append_only();
--   commit;
-- =====================================================================

-- rollback-safe: an older Worker keeps working after this runs (it never names these tables).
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

-- ONE block: the checks, the tables, the locks and the after-check run as one statement, so a refusal anywhere changes nothing.
do $m235$
declare t text;
begin
  perform set_config('lock_timeout', '3s', true);   -- auth.users and vp_venues: never queue sign-ins behind a long transaction
  if to_regclass('public.vp_venues') is null or to_regclass('public.vp_host_brands') is null then
    raise exception 'REFUSED: vp_venues or vp_host_brands (migration 181) is missing. Nothing was changed.';
  end if;
  if (select format_type(atttypid, atttypmod) from pg_attribute
       where attrelid = 'public.vp_venues'::regclass and attname = 'id' and not attisdropped) is distinct from 'uuid' then
    raise exception 'REFUSED: vp_venues.id is not uuid. Nothing was changed.';
  end if;

  -- 1. THE HOST ACCOUNT, one per host login.
  create table if not exists public.vp_host_accounts (
    id            uuid primary key default gen_random_uuid(),
    auth_user_id  uuid unique references auth.users(id) on delete set null,
    trading_name  text not null,
    contact_name  text,
    email         text,
    mobile        text,
    status        text not null default 'pending',
    plan_on       boolean not null default false,
    billing_mode  text not null default 'manual',
    bill_day      smallint,
    src           text,
    notes         text,
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now(),
    created_by    uuid,
    ended_at      timestamptz
  );
  if not exists (select 1 from pg_constraint where conname = 'vp_host_accounts_shape') then
    alter table public.vp_host_accounts add constraint vp_host_accounts_shape check (
          char_length(btrim(trading_name)) between 1 and 80
      and (contact_name is null or char_length(contact_name) <= 80)
      and (email is null or char_length(email) <= 200)
      and (mobile is null or char_length(mobile) <= 20)
      and status in ('pending', 'active', 'paused', 'ended')
      and billing_mode = 'manual'
      and (bill_day is null or bill_day between 1 and 28)
      and (src is null or char_length(src) <= 40)
      and (notes is null or char_length(notes) <= 2000)
      and (status <> 'ended' or ended_at is not null)
    );
  end if;

  -- 2. THE HOST'S VENUES on the host plan.
  create table if not exists public.vp_host_venues (
    id                  uuid primary key default gen_random_uuid(),
    host_id             uuid not null references public.vp_host_accounts(id) on delete restrict,
    venue_id            uuid not null references public.vp_venues(id) on delete cascade,
    games               text[] not null default '{}',
    nights              jsonb not null default '[]'::jsonb,
    team_count          integer not null,
    pending_team_count  integer,
    status              text not null default 'active',
    started_at          timestamptz not null default now(),
    ended_at            timestamptz,
    ended_reason        text,
    created_at          timestamptz not null default now(),
    updated_at          timestamptz not null default now(),
    created_by          uuid
  );
  if not exists (select 1 from pg_constraint where conname = 'vp_host_venues_shape') then
    alter table public.vp_host_venues add constraint vp_host_venues_shape check (
          games <@ array['trivia', 'musical']::text[]
      and jsonb_typeof(nights) = 'array' and length(nights::text) <= 2000
      and team_count between 1 and 500
      and (pending_team_count is null or (pending_team_count between 1 and 500 and pending_team_count < team_count))
      and status in ('active', 'ended')
      and (status = 'active') = (ended_at is null)
      and (ended_reason is null or char_length(ended_reason) <= 200)
    );
  end if;
  -- One active host per venue (launch rule: the locks and the bill each have one owner). A later migration can relax it.
  create unique index if not exists vp_host_venues_one_active_per_venue on public.vp_host_venues (venue_id) where status = 'active';
  create index if not exists vp_host_venues_host_idx on public.vp_host_venues (host_id);

  -- 3. WHAT HQ BILLED BY HAND.
  create table if not exists public.vp_host_bills (
    id             uuid primary key default gen_random_uuid(),
    host_id        uuid not null references public.vp_host_accounts(id) on delete restrict,
    period_start   date not null,
    period_end     date not null,
    teams          integer not null,
    rate_cents     integer not null,
    amount_cents   integer not null,
    method         text not null default 'manual',
    status         text not null default 'recorded',
    reference      text,
    venues         jsonb not null default '[]'::jsonb,
    note           text,
    created_at     timestamptz not null default now(),
    created_by     uuid,
    created_label  text,
    paid_at        timestamptz,
    voided_at      timestamptz
  );
  if not exists (select 1 from pg_constraint where conname = 'vp_host_bills_shape') then
    alter table public.vp_host_bills add constraint vp_host_bills_shape check (
          period_end > period_start
      and teams between 0 and 100000
      and rate_cents between 1 and 10000
      and amount_cents between 0 and 100000000
      and method = 'manual'
      and status in ('recorded', 'invoiced', 'paid', 'void')
      and (reference is null or char_length(reference) <= 120)
      and jsonb_typeof(venues) = 'array' and length(venues::text) <= 20000
      and (note is null or char_length(note) <= 1000)
      and (created_label is null or char_length(created_label) <= 80)
      and (status <> 'void' or voided_at is not null)
    );
  end if;
  create unique index if not exists vp_host_bills_one_per_period on public.vp_host_bills (host_id, period_start) where status <> 'void';

  -- 4. THE AUDIT TRAIL, append only.
  create table if not exists public.vp_host_events (
    id           uuid primary key default gen_random_uuid(),
    host_id      uuid references public.vp_host_accounts(id) on delete set null,
    venue_id     uuid,
    action       text not null,
    detail       jsonb not null default '{}'::jsonb,
    actor        uuid,
    actor_label  text,
    at           timestamptz not null default now()
  );
  if not exists (select 1 from pg_constraint where conname = 'vp_host_events_shape') then
    alter table public.vp_host_events add constraint vp_host_events_shape check (
          char_length(action) between 1 and 60
      and jsonb_typeof(detail) = 'object' and length(detail::text) <= 4000
      and (actor_label is null or char_length(actor_label) <= 80)
    );
  end if;
  create index if not exists vp_host_events_host_idx on public.vp_host_events (host_id, at);

  -- Append only: a row once written is never changed or removed (an on delete set null from vp_host_accounts is the one
  -- update allowed, so a host row can be cleared without losing its history).
  create or replace function public.vp_host_events_append_only() returns trigger
  language plpgsql set search_path = public as $fn$
  begin
    if tg_op = 'UPDATE' and new.host_id is null and old.host_id is not null
       and new.id = old.id and new.action = old.action and new.detail = old.detail and new.at = old.at then
      return new;
    end if;
    raise exception 'vp_host_events is append only';
  end
  $fn$;
  revoke all on function public.vp_host_events_append_only() from public, anon, authenticated;
  drop trigger if exists vp_host_events_append_only on public.vp_host_events;
  create trigger vp_host_events_append_only before update or delete on public.vp_host_events
    for each row execute function public.vp_host_events_append_only();

  -- THE LOCKS, the same on all four: RLS on, no policy, service role only.
  foreach t in array array['vp_host_accounts', 'vp_host_venues', 'vp_host_bills', 'vp_host_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
    if exists (select 1 from pg_policy where polrelid = ('public.' || t)::regclass) then
      raise exception 'REFUSED: % has a row level security policy; this file expects none (service role only). Nothing was changed.', t;
    end if;
    if has_table_privilege('anon', ('public.' || t)::regclass, 'select,insert,update,delete')
       or has_table_privilege('authenticated', ('public.' || t)::regclass, 'select,insert,update,delete') then
      raise exception 'REFUSED: a browser role can still reach %. Nothing was changed.', t;
    end if;
  end loop;

  comment on table public.vp_host_accounts is
    'Host plan (migration 235): one row per trivia host login. plan_on is HQ''s per-host switch; billing_mode manual only (HQ bills by hand). Service role only.';
  comment on table public.vp_host_venues is
    'Host plan (migration 235): venues a host runs on the host plan, games (trivia/musical), nights, team_count (teams per venue). One active host per venue. Service role only.';
  comment on table public.vp_host_bills is
    'Host plan (migration 235): what HQ billed a host by hand for one period (GST inclusive). One live bill per host per period start. Service role only.';
  comment on table public.vp_host_events is
    'Host plan (migration 235): audit trail, append only. Service role only.';
end
$m235$;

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
 where n.nspname = 'public' and c.relname in ('vp_host_accounts', 'vp_host_venues', 'vp_host_bills', 'vp_host_events')
 order by c.relname;
-- expects 4 rows: rls_on = true, policies = 0, anon_any = false, authenticated_any = false, service_role_all = true;
--          columns: vp_host_accounts 16, vp_host_bills 17, vp_host_events 8, vp_host_venues 14.
-- And nothing existing moved (run before AND after; the two answers must match):
--   select count(*) as venues, count(*) filter (where status = 'active') as active_venues from public.vp_venues;
--   select count(*) as staff_rows from public.vp_venue_staff;
