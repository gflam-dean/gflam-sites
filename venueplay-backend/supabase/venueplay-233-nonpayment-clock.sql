-- =====================================================================
-- Migration 233: a clock for a failed card that never came back (INBOX 843, 26 Nov 2026)
-- ---------------------------------------------------------------------
-- WHAT. One new column and a careful backfill:
--   vp_venues.nonpayment_since  timestamptz   when the venue was switched off for a failed card (suspended_reason 'nonpayment').
-- WHY. The 90-day deletion of player data (game Worker sweepRetention) starts from closed_at. A venue switched off for a failed
-- card has no closed_at ON PURPOSE (it would turn Your account into the "left" view and stop the venue updating its card), so
-- if Stripe leaves the subscription unpaid instead of ending it, nothing ever starts the 90 days and the players' details stay
-- for ever, against the privacy promise. The billing Worker now stamps this column when it switches a venue off for non-payment
-- and clears it when a payment brings the venue back; the nightly sweep purges a venue that is STILL suspended for non-payment
-- 90 days after the stamp, with the same purge as a closed venue. A venue that paid in between is active, so the sweep cannot
-- name it. closed_at is not touched by any of this.
-- BACKFILL. Venues ALREADY suspended for non-payment get the date of their latest 'venue_suspended_nonpayment' audit row
-- (the billing Worker wrote one each time), only when it is the account's latest billing row of the two kinds. A venue with no
-- such row is left null and is NOT purged by the sweep: it is counted in the closing notice for HQ to look at by hand.
-- Nothing here deletes or blanks anything; the first purge by this clock can only happen at the nightly sweep, and only for a venue
-- still suspended for non-payment 90 days after its stamp. LOOK at the list in step 1 before the Worker that reads this column
-- is deployed: the backfilled dates decide which already-off venues come due on the first night.
-- ORDER. Run this BEFORE the Worker deploy. Either order is safe for billing: a Worker that cannot write the column switches the
-- venue off anyway, and a sweep that cannot read it logs one line and carries on with the closed venues.
-- NUMBER 233: 232 is the help claims file (fix/player-data-faq-26nov); claimed by hand in builds/MIGRATION-NUMBERS.md.
-- plpgsql names carry a v_ prefix so they never clash with a column name.
-- WRITTEN, NOT RUN: not run on TEST, not run on LIVE. After it runs: dump the COLUMNS baseline.
-- The file as committed carries the VP-STAGING-GUARD block, which REFUSES on the live project: the live run is the statements
-- between the guard's END marker and the end of the file (as for 215 and 230). Run it on TEST first, twice.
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

alter table public.vp_venues
  add column if not exists nonpayment_since timestamptz;

comment on column public.vp_venues.nonpayment_since is
  'When the venue was switched off for a failed card (suspended_reason nonpayment). Starts the 90-day player-data clock for a failed card that never came back. Not closed_at, on purpose.';

-- Backfill, guarded: only when the audit table has a created_at to date the rows by.
do $backfill$
declare
  v_has_created boolean;
  v_filled integer := 0;
begin
  select exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'vp_admin_audit' and column_name = 'created_at')
    into v_has_created;
  if not v_has_created then
    raise notice 'vp_admin_audit has no created_at: nothing backfilled, venues already off for non-payment have no clock until HQ sets one by hand.';
    return;
  end if;
  with latest_off as (
    select a.target, max(a.created_at) as off_at
      from public.vp_admin_audit a
     where a.action = 'venue_suspended_nonpayment' and a.target like 'account:%'
     group by a.target
  ), latest_on as (
    select a.target, max(a.created_at) as on_at
      from public.vp_admin_audit a
     where a.action = 'venue_reactivated_on_payment' and a.target like 'account:%'
     group by a.target
  )
  update public.vp_venues v
     set nonpayment_since = o.off_at
    from latest_off o
    left join latest_on r on r.target = o.target
   where o.target = 'account:' || v.founding_id::text
     and v.status = 'suspended' and v.suspended_reason = 'nonpayment'
     and v.nonpayment_since is null
     and (r.on_at is null or r.on_at < o.off_at);
  get diagnostics v_filled = row_count;
  raise notice 'nonpayment_since backfilled for % venue(s).', v_filled;
end
$backfill$;

-- Closing count check (read only): every venue suspended for non-payment, with its clock. LOOK at this list.
do $check$
declare
  v_off integer;
  v_clocked integer;
begin
  select count(*), count(*) filter (where nonpayment_since is not null)
    into v_off, v_clocked
    from public.vp_venues where status = 'suspended' and suspended_reason = 'nonpayment';
  raise notice 'venues suspended for non-payment: %, with a clock: %, without (left alone by the sweep, HQ to look): %', v_off, v_clocked, v_off - v_clocked;
end
$check$;

commit;

select name, status, suspended_reason, nonpayment_since,
       (now() - nonpayment_since) as off_for
  from public.vp_venues
 where status = 'suspended' and suspended_reason = 'nonpayment'
 order by nonpayment_since nulls first;

-- ---------------------------------------------------------------------
-- Rollback (the Workers keep working without the column: see ORDER above):
--   begin;
--   alter table public.vp_venues drop column if exists nonpayment_since;
--   commit;
-- ---------------------------------------------------------------------
-- ###################################################################
-- NOT RUN. NOT RUN ON TEST. NOT RUN ON LIVE. Written 26 Nov 2026 on fix/old-cancel-link-843-26nov.
-- Dean pastes it by hand, on TEST first, then live early (before the Worker deploy).
-- ###################################################################
