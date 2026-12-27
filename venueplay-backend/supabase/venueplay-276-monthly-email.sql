-- =====================================================================
-- Migration 276: THE MONTHLY EMAIL THE WEBSITE PROMISES, SENT FROM HQ (15 Dec 2026, put on r16/monthly-email-28dec 28 Dec;
-- Jobs row 677; builds/monthly-email-15dec.md)
-- ---------------------------------------------------------------------
-- WHAT. TWO new tables, nothing else. No existing table, column, policy, grant, view or function is changed.
--   vp_monthly_emails        one row per month ('YYYY-MM', Brisbane): the subject and body Dean wrote in HQ, who saved
--                            it, and the owner's Send press that approved it (approved_by / approved_at), how many went.
--     status                 draft (can be changed) -> sending (approved, locked, batches going) -> sent (none left)
--   vp_monthly_email_sends   one row per person per month, written BEFORE their email as the claim, UNIQUE on
--                            (month, lower(email)): the database itself refuses a second email to one person in a month.
--     accepted               what Resend said (accepted, not delivered); sent_at when it was asked
--   Only addresses from vp_subscribers (the website form) are ever written here. No player data.
--
-- WHO CAN READ OR WRITE. Nobody but the service role (the billing Worker): row level security ON, NO policy, every grant
-- revoked from public, anon and authenticated. HQ reads and writes through POST /admin/monthly-email only.
--
-- EITHER ORDER WITH THE WORKER, but nothing works until it is run. Before it, POST /admin/monthly-email answers
-- "Run migration 276 first" (503) for every action and keeps and sends nothing. The switch MONTHLY_EMAIL stays off
-- until Dean says.
--
-- NUMBER 276 (was 266 in the 15 Dec patch; 266 has since gone elsewhere): highest on origin/main dfe492151 is 273, 274 is
-- r14/seasonal-switch-24dec (not run) and 275 is r14/helpdesk-junk-own-25dec; no branch claims 276 (checked 28 Dec 2026).
-- WRITTEN, NOT RUN: not run on TEST, not run on LIVE. The file carries the VP-STAGING-GUARD block, which REFUSES on the
-- live project: the LIVE run is the statements after the guard's END marker. TEST first
-- (python3 tools/staging/run-on-test.py run venueplay-backend/supabase/venueplay-276-monthly-email.sql), twice (safe
-- twice), with the read-back after each. After it runs on LIVE: dump-rls-baseline.py (two new locked tables) and the
-- COLUMNS dump.
--
-- ROLLBACK (only with MONTHLY_EMAIL off; loses the record of who was sent which month):
--   drop table if exists public.vp_monthly_email_sends; drop table if exists public.vp_monthly_emails;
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

-- ONE block: the tables, the locks and the after-check run as one statement, so a refusal anywhere changes nothing.
do $m276$
begin
  perform set_config('lock_timeout', '3s', true);
  if to_regclass('public.vp_subscribers') is null then
    raise exception 'REFUSED: vp_subscribers (migration 134) is missing. Nothing was changed.';
  end if;

  create table if not exists public.vp_monthly_emails (
    id           uuid primary key default gen_random_uuid(),
    month        text not null,
    subject      text not null,
    body         text not null,
    status       text not null default 'draft',
    saved_by     text,
    saved_at     timestamptz,
    approved_by  text,
    approved_at  timestamptz,
    finished_at  timestamptz,
    sent_count   integer not null default 0,
    created_at   timestamptz not null default now(),
    updated_at   timestamptz not null default now()
  );
  if not exists (select 1 from pg_constraint where conname = 'vp_monthly_emails_shape') then
    alter table public.vp_monthly_emails add constraint vp_monthly_emails_shape check (
          month ~ '^[0-9]{4}-[0-9]{2}$'
      and status in ('draft', 'sending', 'sent')
      and char_length(subject) between 1 and 120
      and char_length(body) between 1 and 5000
      and (status = 'draft' or approved_at is not null)
    );
  end if;
  create unique index if not exists vp_monthly_emails_one_a_month on public.vp_monthly_emails (month);

  create table if not exists public.vp_monthly_email_sends (
    id             uuid primary key default gen_random_uuid(),
    month          text not null,
    email          text not null,
    subscriber_id  uuid references public.vp_subscribers(id) on delete set null,
    claimed_by     text,
    accepted       boolean,
    sent_at        timestamptz,
    created_at     timestamptz not null default now()
  );
  if not exists (select 1 from pg_constraint where conname = 'vp_monthly_email_sends_shape') then
    alter table public.vp_monthly_email_sends add constraint vp_monthly_email_sends_shape check (
          month ~ '^[0-9]{4}-[0-9]{2}$' and char_length(email) between 3 and 254 and email = lower(email)
    );
  end if;
  -- NEVER TWICE TO ONE PERSON IN A MONTH, held by the database.
  create unique index if not exists vp_monthly_email_sends_once on public.vp_monthly_email_sends (month, lower(email));

  -- THE LOCKS: RLS on, no policy, service role only.
  alter table public.vp_monthly_emails enable row level security;
  alter table public.vp_monthly_email_sends enable row level security;
  revoke all on public.vp_monthly_emails from public, anon, authenticated;
  revoke all on public.vp_monthly_email_sends from public, anon, authenticated;
  grant select, insert, update, delete on public.vp_monthly_emails to service_role;
  grant select, insert, update, delete on public.vp_monthly_email_sends to service_role;
  if exists (select 1 from pg_policy where polrelid in ('public.vp_monthly_emails'::regclass, 'public.vp_monthly_email_sends'::regclass)) then
    raise exception 'REFUSED: a monthly email table has a row level security policy; this file expects none (service role only). Nothing was changed.';
  end if;
  if has_table_privilege('anon', 'public.vp_monthly_emails'::regclass, 'select,insert,update,delete')
     or has_table_privilege('authenticated', 'public.vp_monthly_emails'::regclass, 'select,insert,update,delete')
     or has_table_privilege('anon', 'public.vp_monthly_email_sends'::regclass, 'select,insert,update,delete')
     or has_table_privilege('authenticated', 'public.vp_monthly_email_sends'::regclass, 'select,insert,update,delete') then
    raise exception 'REFUSED: a browser role can still reach a monthly email table. Nothing was changed.';
  end if;

  comment on table public.vp_monthly_emails is
    'The monthly email the website promises (migration 276): one row a month, Dean''s words, and the owner''s Send press that approved it. Service role only.';
  comment on table public.vp_monthly_email_sends is
    'Who was sent the monthly email which month (migration 276), claimed before each email; unique on (month, lower(email)). Service role only.';
end
$m276$;

-- Read back (read-only, counts and locks only, never a row):
select c.relname                                                                          as table_name,
       c.relrowsecurity                                                                   as rls_on,
       (select count(*) from pg_policy p where p.polrelid = c.oid)                        as policies,
       has_table_privilege('anon', c.oid, 'select,insert,update,delete')                  as anon_any,
       has_table_privilege('authenticated', c.oid, 'select,insert,update,delete')         as authenticated_any
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relname in ('vp_monthly_emails', 'vp_monthly_email_sends')
 order by 1;
-- expects 2 rows: rls_on = true, policies = 0, anon_any = false, authenticated_any = false.
