-- =====================================================================
-- Migration 256: ONE CANCEL CONFIRMATION PER CANCELLATION, HELD BY THE DATABASE (7 Dec 2026; Jobs row 450;
-- branch queue/main-450-7dec)
-- ---------------------------------------------------------------------
-- WHY. Row 450 sends a venue ONE confirmation email when it cancels (free month or paid), behind the billing Worker
-- variable CANCEL_CONFIRM_EMAIL (off unless 'on'). Before sending, the Worker writes a claim row in vp_admin_audit
-- (action venue_cancel_confirm_claimed, detail.cancel_key = which cancellation). Without this index the Worker reads the
-- claims back and the earliest one sends, which leaves a hair-thin race (two inserts committing out of order). With it,
-- the database refuses a second claim for the same venue and key outright (23505), and the Worker reads that refusal as
-- "already sent": nothing is written, nothing is sent.
--
-- WHAT. One partial unique index on vp_admin_audit. No table, column, row, policy or grant is changed.
--   Covers only rows whose action is venue_cancel_confirm_claimed / _emailed / _NOT_emailed and that carry a cancel_key.
--   Every other audit row (millions of other actions) is outside it and unaffected. A claim the Worker gives up on is moved
--   to venue_cancel_confirm_unsent or _duplicate, which leaves the index, so a venue is never locked out of a later try.
--
-- ORDER. Either order with the Worker. Before 256 the Worker's read-back lock works alone; an older Worker never writes a
-- cancel_key. Nothing can already break the index: the rows it covers are only written while CANCEL_CONFIRM_EMAIL is on,
-- and the pre-check below refuses (changing nothing) if a duplicate exists anyway.
--
-- COST. Building the index reads vp_admin_audit once and holds a write lock on it for that time (the audit table only;
-- venues keep playing; an audit write waits). lock_timeout 3s: if the table is busy the paste gives up and changes
-- nothing; paste it again. statement_timeout 60s.
--
-- WRITTEN, NOT RUN: not on TEST, not on LIVE. The file as committed carries the VP-STAGING-GUARD block, which REFUSES
-- on the live project: the LIVE run is everything after the guard's END marker. TEST first, twice (safe twice), then
-- the READ-BACK below.
--
-- READ-BACK (read only). Expect ONE row: is_unique true, is_valid true, and the predicate naming the three actions.
--   select i.indexrelid::regclass as index_name, i.indisunique as is_unique, i.indisvalid as is_valid,
--          pg_get_expr(i.indpred, i.indrelid) as predicate
--     from pg_index i
--    where i.indexrelid = to_regclass('public.vp_admin_audit_cancel_confirm_once');
--
-- ROLLBACK (either order with the Worker; the read-back lock carries on alone):
--   drop index if exists public.vp_admin_audit_cancel_confirm_once;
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
set statement_timeout = '60s';

do $pre256$
declare d bigint;
begin
  if to_regclass('public.vp_admin_audit') is null then
    raise exception 'REFUSED: public.vp_admin_audit is not here, so this is not the venueplay database. Nothing was changed.';
  end if;
  select count(*) into d from (
    select target, detail->>'cancel_key'
      from public.vp_admin_audit
     where action in ('venue_cancel_confirm_claimed', 'venue_cancel_confirm_emailed', 'venue_cancel_confirm_NOT_emailed')
       and (detail->>'cancel_key') is not null
     group by 1, 2 having count(*) > 1) x;
  if d > 0 then
    raise exception 'REFUSED: % cancellation(s) already have two confirmation rows. Nothing was changed. Ask the builder before going on.', d;
  end if;
end
$pre256$;

create unique index if not exists vp_admin_audit_cancel_confirm_once
  on public.vp_admin_audit (target, (detail->>'cancel_key'))
  where action in ('venue_cancel_confirm_claimed', 'venue_cancel_confirm_emailed', 'venue_cancel_confirm_NOT_emailed')
    and (detail->>'cancel_key') is not null;

reset statement_timeout;
reset lock_timeout;
