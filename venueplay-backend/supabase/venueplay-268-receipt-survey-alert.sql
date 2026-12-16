-- =====================================================================
-- Migration 268: WHO GETS AN EMAIL WHEN A VENUE ANSWERS THE RECEIPT SURVEY (17 Dec 2026; Dean: "Ship it. All HQ staff
-- can see it. But I want to select alerts venueplay <venue name> feedback"; Jobs row 237 v2;
-- builds/row-237-on-r9-16dec.md, v2 section)
-- ---------------------------------------------------------------------
-- WHAT. ONE new column, nothing else: vp_platform_admins.alert_receipt_survey boolean not null default false. One tick
-- per HQ login; true = this login is emailed every new or changed receipt survey answer (subject "venueplay <venue name>
-- feedback"). Every existing and future login starts OFF. No row is changed, no policy, grant, function or trigger.
--
-- WHY A COLUMN HERE. HQ had no per-person email alert setting to reuse: the help desk's only one is per DEVICE, for phone
-- pushes (vp_help_push_subs). The tick belongs to the HQ login, so it sits on the login's own row.
--
-- WHO CAN READ OR WRITE. Unchanged (migration 217): an HQ login reads every row from the browser (SELECT policy); nobody
-- writes from the browser. Only the billing Worker (service role) writes the tick, through POST
-- /admin/venue-rating-alerts: a login changes its own, an owner anyone's, each change one vp_admin_audit row.
-- vp_hq_team_change (217) names only role and label, so adding or changing a login leaves the tick alone.
--
-- EITHER ORDER WITH THE WORKER. Before this runs the new Worker reads a column that is not there (400): nobody is
-- emailed, HQ > Reports says "Run migration 268 first", a tick answers 503 and changes nothing; every answer is still
-- kept. An older Worker after this never names the column.
--
-- NUMBER 268: 264 and 265 are on branches; 266 (venueplay-266-monthly-email.sql) and 267
-- (venueplay-267-host-round-drive-hold.sql) are held by desk patches in builds/ (15 Dec 2026). No file had 268 on 17 Dec.
-- WRITTEN, NOT RUN: not run on TEST, not run on LIVE. The file as committed carries the VP-STAGING-GUARD block, which
-- REFUSES on the live project: the LIVE run is the statements between the guard's END marker and the end of the file.
-- TEST first (python3 tools/staging/run-on-test.py run venueplay-backend/supabase/venueplay-268-receipt-survey-alert.sql),
-- twice (it is safe twice), with the read-back after each.
-- LOCK LIMIT: the block's first statement sets a 3 s lock_timeout. Refused after 3 s = nothing changed; paste again.
-- After it runs on LIVE: python3 venueplay-backend/tools/dump-rls-baseline.py and the COLUMNS dump (one column); commit both.
--
-- ROLLBACK (loses only the ticks; the Worker then says "Run migration 268 first" and emails nobody):
--   alter table public.vp_platform_admins drop column if exists alert_receipt_survey;
-- =====================================================================

-- rollback-safe: an older Worker keeps working after this runs (it never names the new column).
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

-- ONE block: the check, the column and the after-check run as one statement, so a refusal changes nothing.
do $m268$
begin
  perform set_config('lock_timeout', '3s', true);
  if to_regclass('public.vp_platform_admins') is null then
    raise exception 'REFUSED: vp_platform_admins is missing. This is not the database this file was written for. Nothing was changed.';
  end if;
  alter table public.vp_platform_admins add column if not exists alert_receipt_survey boolean not null default false;
  comment on column public.vp_platform_admins.alert_receipt_survey is
    'Migration 268 (17 Dec 2026): true = this HQ login is emailed each receipt survey answer. Written only by the billing Worker.';
  if has_table_privilege('anon', 'public.vp_platform_admins', 'update') or has_table_privilege('authenticated', 'public.vp_platform_admins', 'update') then
    raise exception 'REFUSED: a browser role can write vp_platform_admins (migration 217 not in force). Nothing was changed.';
  end if;
end
$m268$;

-- Read back (read-only, counts only, never a row):
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'vp_platform_admins'
         and column_name = 'alert_receipt_survey' and data_type = 'boolean' and is_nullable = 'NO')  as tick_column,
       (select count(*) from public.vp_platform_admins where alert_receipt_survey)                      as ticked;
-- expects: tick_column 1, ticked 0 (until someone ticks in HQ > Reports).
