-- =====================================================================
-- Migration 254: "Don't contact" on any venue, HQ only (NOT RUN)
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
-- ONE NEW TABLE, HQ ONLY: public.vp_venue_no_contact, one row per venue that is switched ON (no row = off; turning it
-- off deletes the row, and the audit keeps the history: venue_no_contact_on / venue_no_contact_off):
--   venue_id      the venue (deleted with it)
--   set_at        when it was turned on
--   set_by        who turned it on (HQ's label, e.g. Dean), 120 characters at most
--   set_by_admin  that HQ login's auth user id
--   reason        why, in plain words, 500 characters at most
-- WHY NOT COLUMNS ON vp_venues (independent review, 7 Dec 2026): a venue's own login reads its vp_venues row (policy
-- vp_venues_host_select; the venue app selects *), so the flag, who set it and HQ's reason would reach the venue's
-- browser. This table has RLS ON, NO policy, and every privilege revoked from public, anon and authenticated: the
-- service role (the Worker) only, like vp_prospects. The older prospect-only flag vp_prospects.no_contact* (live since
-- 12 Nov, HQ only) still counts as on.
--
-- Prerequisite: public.vp_venues (the file REFUSES, "Nothing was changed.", without it). Additive only; nothing existing
-- changes. ORDER: either order with the billing Worker. Before this runs the Worker reads the missing table as "nobody
-- switched on here" (the prospect flag still counts), and HQ's switch answers "Run migration 254 first ... Nothing was
-- changed." After the LIVE run: python3 venueplay-backend/tools/dump-rls-baseline.py (one new locked table) and the
-- COLUMNS dump. Safe to run twice.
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
-- The foreign key takes a short lock on vp_venues (venue writes wait, reads do not). If it is not free in 3 s this stops
-- with "canceling statement due to lock timeout": paste again later (safe twice).

do $pre254$
begin
  if to_regclass('public.vp_venues') is null then
    raise exception 'REFUSED: public.vp_venues is not here. Nothing was changed.';
  end if;
end
$pre254$;

create table if not exists public.vp_venue_no_contact (
  venue_id      uuid primary key references public.vp_venues(id) on delete cascade,
  set_at        timestamptz not null default now(),
  set_by        text check (set_by is null or char_length(set_by) <= 120),
  set_by_admin  uuid,
  reason        text check (reason is null or char_length(reason) <= 500)
);

alter table public.vp_venue_no_contact enable row level security;
revoke all on public.vp_venue_no_contact from public, anon, authenticated;
grant select, insert, update, delete on public.vp_venue_no_contact to service_role;

comment on table public.vp_venue_no_contact is
  'Don''t contact (HQ only): a row = no automatic email or text to this venue (sweeps, Stripe emails, the Mac). Account, status, billing and logins unchanged. Only HQ''s switch writes it. migration 254, Jobs row 248.';

reset lock_timeout;

-- READ BACK (read only; expect ONE row: rls_on true, policies 0, anon_any false, authenticated_any false, public_any false,
-- service_role_all true, switched_on 0):
--   select c.relrowsecurity as rls_on,
--          (select count(*) from pg_policies where schemaname = 'public' and tablename = 'vp_venue_no_contact') as policies,
--          has_table_privilege('anon', 'public.vp_venue_no_contact', 'select') as anon_any,
--          has_table_privilege('authenticated', 'public.vp_venue_no_contact', 'select') as authenticated_any,
--          exists (select 1 from information_schema.role_table_grants where table_schema = 'public' and table_name = 'vp_venue_no_contact' and grantee = 'PUBLIC') as public_any,
--          has_table_privilege('service_role', 'public.vp_venue_no_contact', 'insert,select,delete') as service_role_all,
--          (select count(*) from public.vp_venue_no_contact) as switched_on
--     from pg_class c where c.oid = 'public.vp_venue_no_contact'::regclass;
-- ROLLBACK (the Worker then reads every venue as off, except prospects flagged on vp_prospects):
--   drop table if exists public.vp_venue_no_contact;
