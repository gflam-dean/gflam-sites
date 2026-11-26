-- =====================================================================
-- Migration 230: where a website lead came from (job list 25 Nov 2026, Dean on Hotel Cecil ticket 1058)
-- ---------------------------------------------------------------------
-- WHAT. One new column on the help desk ticket a website enquiry becomes:
--   vp_help_tickets.lead_source  jsonb   the page, the utm_ tags, the referrer HOST, the offer code and the form name
--                                        the enquiry came from. Example:
--   {"form":"contact","page":"/offer-nov","utm_source":"facebook","utm_medium":"paid-social","utm_campaign":"nov-offer",
--    "referrer_host":"l.facebook.com","offer_code":"OFFER-NOV-2026"}
-- Marketing attribution only. Never an IP address, a user agent, a full address with its query, or anything typed into
-- the form. The Worker checks and caps every field before it is written; the CHECK below is the second wall.
-- NUMBER 230: 228 (onboarding stop list) is on main, 229 is date of birth (fix/venue-asks-dob-23nov), nothing above 229 on
-- any branch (checked 26 Nov). Claimed by hand in builds/MIGRATION-NUMBERS.md.
-- WHO READS IT. The HQ help desk ticket panel ("Came from" line) and the staff enquiry email, both read only. No export.
-- RLS. No new table, policy or grant. vp_help_tickets already has RLS on with no browser read for the public; HQ reads
-- it through the Worker (helpAdmin). So RLS-BASELINE.json does not change.
-- ORDER. Either order is safe. If the Worker is deployed first, a ticket insert the database refuses for the unknown column
-- is retried without it (the other lead fields are kept) and the staff email still carries the "Came from" line.
-- Safe to run twice. WRITTEN, NOT RUN: not run on TEST, not run on LIVE. After it runs: dump the COLUMNS baseline.
-- The file as committed carries the VP-STAGING-GUARD block, which REFUSES on the live project: the live run is the statements
-- between the guard's END marker and the end of the file (as for 215). Run it on TEST first, twice.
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

alter table public.vp_help_tickets
  add column if not exists lead_source jsonb;

alter table public.vp_help_tickets drop constraint if exists vp_help_tickets_lead_source_chk;
alter table public.vp_help_tickets add constraint vp_help_tickets_lead_source_chk
  check (lead_source is null or (jsonb_typeof(lead_source) = 'object' and char_length(lead_source::text) <= 900 and not (lead_source ? 'ip')));

commit;

-- ---------------------------------------------------------------------
-- Rollback (the Worker keeps working without the column: see ORDER above):
--   begin;
--   alter table public.vp_help_tickets drop constraint if exists vp_help_tickets_lead_source_chk;
--   alter table public.vp_help_tickets drop column if exists lead_source;
--   commit;
-- ---------------------------------------------------------------------
