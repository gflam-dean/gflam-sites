-- =====================================================================
-- Migration 254: "Don't contact" on any venue (NOT RUN)
-- ---------------------------------------------------------------------
-- Jobs row 248, Tue 15 Dec 2026. Branch queue/main-248-7dec.
-- WRITTEN, NOT RUN: not on TEST, not on LIVE. The file as committed carries the VP-STAGING-GUARD block, which REFUSES on
-- the live project: the LIVE run is everything after the guard's END marker.
--
-- WHAT IT IS FOR. HQ > Venues > Details gets one switch per venue, "Don't contact". On, it stops EVERY AUTOMATIC email
-- and text to the venue (the billing Worker's sweeps and Stripe emails, and everything the Mac sends by itself); the
-- venue's own account keeps working and anything a person sends from HQ still goes. Only a person in HQ ever turns it
-- on: no sweep, webhook or failed card writes it (Dean, 2 Dec 2026: a failed card is "paused, bill owing", never this).
--
-- Four columns on vp_venues, the same shape as vp_prospects.no_contact* (already live since 12 Nov, prospects only;
-- the Worker reads either one as on):
--   no_contact         true: no automatic email or text to this venue
--   no_contact_at      when it was turned on
--   no_contact_by      who turned it on (HQ's label, e.g. Dean)
--   no_contact_reason  why, in plain words (500 characters at most)
-- Turning it off clears all four; the audit (venue_no_contact_on / venue_no_contact_off) keeps the history.
--
-- Additive only. ORDER: either order with the billing Worker. Before this runs the Worker reads the missing column
-- (PostgREST 42703) as "nobody switched on here" (the prospect flag still counts), and HQ's switch answers "Run
-- migration 254 first ... Nothing was changed."
--
-- RLS: no new table, policy, grant or function. vp_venues keeps its policies (migration 145: no venue login can write
-- its own row), so a venue can never turn this off. RLS-BASELINE.json does not change; after the LIVE run, the
-- COLUMNS dump gains the four columns.
--
-- NUMBER 254: 252 and 253 are taken on branches (help-faq-player-contact, player-delete); 254 checked free on every
-- branch and worktree on 7 Dec 2026.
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
-- A column with a constant default is metadata only (no table rewrite), but it needs a short lock on vp_venues. If the
-- lock is not free in 3 s this stops with "canceling statement due to lock timeout": paste again later (safe twice).

alter table public.vp_venues
  add column if not exists no_contact boolean not null default false;
alter table public.vp_venues
  add column if not exists no_contact_at timestamptz;
alter table public.vp_venues
  add column if not exists no_contact_by text;
alter table public.vp_venues
  add column if not exists no_contact_reason text;
do $c254$
begin
  if not exists (select 1 from pg_constraint where conname = 'vp_venues_no_contact_by_len') then
    alter table public.vp_venues add constraint vp_venues_no_contact_by_len
      check (no_contact_by is null or char_length(no_contact_by) <= 120);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'vp_venues_no_contact_reason_len') then
    alter table public.vp_venues add constraint vp_venues_no_contact_reason_len
      check (no_contact_reason is null or char_length(no_contact_reason) <= 500);
  end if;
end
$c254$;

comment on column public.vp_venues.no_contact is
  'Don''t contact: no automatic email or text to this venue (sweeps, Stripe emails, the Mac). Account, status, billing and logins unchanged. Only HQ sets it. migration 254, Jobs row 248.';
comment on column public.vp_venues.no_contact_at is 'When Don''t contact was turned on. migration 254.';
comment on column public.vp_venues.no_contact_by is 'Who turned Don''t contact on (HQ label). migration 254.';
comment on column public.vp_venues.no_contact_reason is 'Why Don''t contact was turned on, plain words. migration 254.';

reset lock_timeout;

-- READ BACK (expect four rows: no_contact boolean NO false, no_contact_at timestamp with time zone YES,
-- no_contact_by text YES, no_contact_reason text YES; then flagged 0):
--   select column_name, data_type, is_nullable, column_default from information_schema.columns
--    where table_schema = 'public' and table_name = 'vp_venues' and column_name like 'no_contact%' order by column_name;
--   select count(*) filter (where no_contact) as flagged, count(*) as venues from public.vp_venues;
-- ROLLBACK (the Worker then reads every venue as not switched on, except prospects flagged on vp_prospects):
--   alter table public.vp_venues drop constraint if exists vp_venues_no_contact_reason_len;
--   alter table public.vp_venues drop constraint if exists vp_venues_no_contact_by_len;
--   alter table public.vp_venues drop column if exists no_contact_reason;
--   alter table public.vp_venues drop column if exists no_contact_by;
--   alter table public.vp_venues drop column if exists no_contact_at;
--   alter table public.vp_venues drop column if exists no_contact;
