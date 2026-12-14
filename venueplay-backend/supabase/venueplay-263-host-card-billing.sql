-- =====================================================================
-- Migration 263: THE HOST PAYS BY CARD, LIKE A VENUE (11 Dec 2026; Dean: "host pays a bill by credit card, it's the same
-- as a normal account"; memory host-plan-decisions-11dec; builds/host-card-billing-11dec.md; branch
-- fix/host-card-billing-11dec)
-- ---------------------------------------------------------------------
-- WHAT. New nullable columns only, and one check widened. No row is changed, nothing is dropped.
--   vp_host_accounts  the card the HOST added themselves on their host page (Stripe Checkout in setup mode, the same
--                     Stripe the venue card uses): stripe_customer_id, card_pm_id, card_brand, card_last4, card_exp,
--                     card_added_at, card_added_by (the host's own login; the Worker charges only when it equals
--                     auth_user_id), and nonpayment_paused_at (set only when the Worker pauses a host whose card did
--                     not go through, the venue rule; cleared when that bill is paid or HQ sets the status by hand).
--   vp_host_bills     stripe_invoice_id (the Stripe invoice that collects a card bill), card_attempts (Stripe's own
--                     count of tries on it) and card_failed_at. The shape check's "method = 'manual'" becomes
--                     "method in ('manual', 'card')": a 'card' bill is one the Worker made and charged on its bill day.
--                     Every other rule of vp_host_bills_shape is kept word for word. One live bill per host per month
--                     (vp_host_bills_one_per_period, 235) is untouched: it is what stops a month being charged twice.
--   billing_mode on vp_host_accounts is NOT widened: hand billing and card billing both need plan_on, and the card is
--   told apart by card_pm_id, so nothing that reads billing_mode today changes.
--
-- WHO CAN READ OR WRITE. Unchanged: the two tables stay service role only (235). No card number is stored (Stripe holds
-- it); only the brand, the last four digits and the expiry, as the venue Account page shows them.
--
-- EITHER ORDER WITH THE WORKER. The Worker's card code sits behind VPH_HOST_CARD (unset = off, which is today) inside
-- VPH_HOST_PLAN. Off, no route, page or sweep names these columns. On before this runs, the card routes and the sweep
-- read a column the database does not have (400), and answer "not switched on yet" (503): nothing is written, nothing
-- charged. Running this file changes nothing anyone can see.
--
-- NUMBER 263: 259 and 260 are fix/bt-sql-10dec's, 261 is fix/next-question-once-11dec's, 262 is held for
-- fix/host-remove-carryon-team-11dec (coordinator, 11 Dec 2026); no ref or scratchpad worktree had a 263 file then.
-- WRITTEN, NOT RUN: not run on TEST, not run on LIVE. The file as committed carries the VP-STAGING-GUARD block, which
-- REFUSES on the live project: the LIVE run is the statements between the guard's END marker and the end of the file.
-- TEST first (python3 tools/staging/run-on-test.py run venueplay-backend/supabase/venueplay-263-host-card-billing.sql),
-- twice (it is safe twice), with the read-back after each.
-- LOCK LIMIT: the block's first statement sets a 3 s lock_timeout. Refused after 3 s = nothing changed; paste again.
-- After it runs on LIVE: python3 venueplay-backend/tools/dump-rls-baseline.py and the COLUMNS dump (two tables gain
-- columns, no lock changes); commit both.
--
-- ROLLBACK (only once VPH_HOST_CARD is unset on the Worker, and only while no card bill exists; it refuses otherwise):
--   begin;
--   do $rb263$ begin
--     if exists (select 1 from public.vp_host_bills where method = 'card') then
--       raise exception 'REFUSED: card bills exist; they would break the old check. Nothing was changed.';
--     end if;
--   end $rb263$;
--   alter table public.vp_host_bills drop constraint if exists vp_host_bills_shape;
--   alter table public.vp_host_bills add constraint vp_host_bills_shape check (
--         period_end > period_start and teams between 0 and 100000 and rate_cents between 1 and 10000
--     and amount_cents between 0 and 100000000 and method = 'manual' and status in ('recorded', 'invoiced', 'paid', 'void')
--     and (reference is null or char_length(reference) <= 120) and jsonb_typeof(venues) = 'array' and length(venues::text) <= 20000
--     and (note is null or char_length(note) <= 1000) and (created_label is null or char_length(created_label) <= 80)
--     and (status <> 'void' or voided_at is not null));
--   drop index if exists public.vp_host_bills_stripe_invoice;
--   alter table public.vp_host_bills drop constraint if exists vp_host_bills_card_shape;
--   alter table public.vp_host_bills drop column if exists stripe_invoice_id, drop column if exists card_attempts, drop column if exists card_failed_at;
--   alter table public.vp_host_accounts drop constraint if exists vp_host_accounts_card_shape;
--   alter table public.vp_host_accounts drop column if exists stripe_customer_id, drop column if exists card_pm_id,
--     drop column if exists card_brand, drop column if exists card_last4, drop column if exists card_exp,
--     drop column if exists card_added_at, drop column if exists card_added_by, drop column if exists nonpayment_paused_at;
--   commit;
-- =====================================================================

-- rollback-safe: an older Worker keeps working after this runs (it never names the new columns, and every bill it writes is method 'manual', which the widened check still accepts).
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

-- ONE block: the checks, the columns, the check and the after-check run as one statement, so a refusal changes nothing.
do $m263$
begin
  perform set_config('lock_timeout', '3s', true);
  if to_regclass('public.vp_host_accounts') is null or to_regclass('public.vp_host_bills') is null then
    raise exception 'REFUSED: the host plan tables (migration 235) are missing. Nothing was changed.';
  end if;
  if not exists (select 1 from pg_constraint where conname = 'vp_host_bills_shape' and conrelid = 'public.vp_host_bills'::regclass) then
    raise exception 'REFUSED: vp_host_bills_shape (235) is missing, so the check this widens is not the one expected. Nothing was changed.';
  end if;

  -- 1. THE HOST'S OWN CARD (never the number: Stripe holds it).
  alter table public.vp_host_accounts add column if not exists stripe_customer_id text;
  alter table public.vp_host_accounts add column if not exists card_pm_id text;
  alter table public.vp_host_accounts add column if not exists card_brand text;
  alter table public.vp_host_accounts add column if not exists card_last4 text;
  alter table public.vp_host_accounts add column if not exists card_exp text;
  alter table public.vp_host_accounts add column if not exists card_added_at timestamptz;
  alter table public.vp_host_accounts add column if not exists card_added_by uuid;
  alter table public.vp_host_accounts add column if not exists nonpayment_paused_at timestamptz;
  if not exists (select 1 from pg_constraint where conname = 'vp_host_accounts_card_shape') then
    alter table public.vp_host_accounts add constraint vp_host_accounts_card_shape check (
          (stripe_customer_id is null or stripe_customer_id ~ '^cus_[A-Za-z0-9]{1,250}$')
      and (card_pm_id is null or card_pm_id ~ '^pm_[A-Za-z0-9]{1,250}$')
      and (card_brand is null or char_length(card_brand) <= 20)
      and (card_last4 is null or card_last4 ~ '^[0-9]{4}$')
      and (card_exp is null or card_exp ~ '^[0-9]{2}/[0-9]{2}$')
      and ((card_pm_id is null) = (card_added_by is null))
      and (card_pm_id is null or (stripe_customer_id is not null and card_added_at is not null))
    );
  end if;

  -- 2. THE CARD BILL.
  alter table public.vp_host_bills add column if not exists stripe_invoice_id text;
  alter table public.vp_host_bills add column if not exists card_attempts integer not null default 0;
  alter table public.vp_host_bills add column if not exists card_failed_at timestamptz;
  if not exists (select 1 from pg_constraint where conname = 'vp_host_bills_card_shape') then
    alter table public.vp_host_bills add constraint vp_host_bills_card_shape check (
          (stripe_invoice_id is null or stripe_invoice_id ~ '^in_[A-Za-z0-9]{1,250}$')
      and card_attempts between 0 and 100
      and (stripe_invoice_id is null or method = 'card')
    );
  end if;
  create unique index if not exists vp_host_bills_stripe_invoice on public.vp_host_bills (stripe_invoice_id) where stripe_invoice_id is not null;

  -- 3. 235's shape check, with method widened to 'manual' or 'card'. Every other rule word for word.
  alter table public.vp_host_bills drop constraint vp_host_bills_shape;
  alter table public.vp_host_bills add constraint vp_host_bills_shape check (
        period_end > period_start
    and teams between 0 and 100000
    and rate_cents between 1 and 10000
    and amount_cents between 0 and 100000000
    and method in ('manual', 'card')
    and status in ('recorded', 'invoiced', 'paid', 'void')
    and (reference is null or char_length(reference) <= 120)
    and jsonb_typeof(venues) = 'array' and length(venues::text) <= 20000
    and (note is null or char_length(note) <= 1000)
    and (created_label is null or char_length(created_label) <= 80)
    and (status <> 'void' or voided_at is not null)
  );

  -- The locks are 235's and stay so: still RLS on, no policy, service role only.
  if exists (select 1 from pg_policy where polrelid in ('public.vp_host_accounts'::regclass, 'public.vp_host_bills'::regclass)) then
    raise exception 'REFUSED: a host plan table has a row level security policy; this file expects none. Nothing was changed.';
  end if;
  if has_table_privilege('anon', 'public.vp_host_accounts', 'select') or has_table_privilege('authenticated', 'public.vp_host_accounts', 'select')
     or has_table_privilege('anon', 'public.vp_host_bills', 'select') or has_table_privilege('authenticated', 'public.vp_host_bills', 'select') then
    raise exception 'REFUSED: a browser role can read a host plan table. Nothing was changed.';
  end if;
end
$m263$;

-- Read back (read-only, counts and names only, never a row):
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'vp_host_accounts'
         and column_name in ('stripe_customer_id', 'card_pm_id', 'card_brand', 'card_last4', 'card_exp', 'card_added_at', 'card_added_by', 'nonpayment_paused_at')) as host_card_columns,
       (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'vp_host_bills'
         and column_name in ('stripe_invoice_id', 'card_attempts', 'card_failed_at'))                                  as bill_card_columns,
       (select pg_get_constraintdef(oid) like '%''card''%' from pg_constraint where conname = 'vp_host_bills_shape')   as card_method_allowed,
       (select count(*) from public.vp_host_bills where method = 'card')                                                as card_bills,
       (select count(*) from public.vp_host_accounts where card_pm_id is not null)                                      as hosts_with_card;
-- expects: host_card_columns 8, bill_card_columns 3, card_method_allowed true, card_bills 0, hosts_with_card 0.
