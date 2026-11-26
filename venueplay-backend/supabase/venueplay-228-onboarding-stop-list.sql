-- =====================================================================
-- Migration 228: the ONBOARDING STOP LIST (Dean, 23 Nov 2026)
-- ---------------------------------------------------------------------
-- WHAT. A person who taps "Stop these reminders" (or replies STOP to one) on an onboarding reminder, the day-3
-- "you have not signed in" one or the free-month-ending one, by email or by text, goes on THIS list. Nothing else.
--
-- WHY A SEPARATE LIST. vp_unsubscribes is the cold-email / marketing opt-out list. Somebody who asked us for an
-- account and says "no more reminders" has NOT said "no more marketing", and a cold-email STOP is not a refusal of an
-- account they asked for. So the two never mix: this list is read only by the reminder routes (and the Mac's reminder
-- tool), it never writes to vp_unsubscribes, and it never touches account, billing or sign-in emails.
--
-- ONE ROW PER VENUE (unique venue_id). email and mobile are the venue's login email and mobile at the time, lower-cased /
-- +61 form, so a reminder to either is refused even if the venue row is later renamed. venue_id is null only for a
-- reply STOP from an address we could not match to a venue (matched by email then).
--
-- RLS: on, NO policies. Only the service role (the billing Worker) reads or writes it. The public page posts to the
-- Worker, never to this table, so an outsider cannot ask "is this venue on the list".
--
-- RUN LIVE (per commit f4dd30597): the tables went live with the 23 Nov release, and the revoke lines (the revoke / grant pairs below) were run live by Dean on 24 Nov
-- (per the commit message of f4dd30597: "Dean ran 228 fix 24 Nov, count 0"; no other record of it was found, so the
-- read-back at the end of this file proves it). Not checked: whether TEST has it. The Worker refuses every reminder until
-- the tables exist (fail closed). NUMBER: 228 is taken (the only 228 file on any branch). Safe to run twice: the revoke
-- re-run is safe twice, and re-running the whole file changes nothing that is already in place.
-- =====================================================================
create table if not exists public.vp_onboarding_stops (
  id          uuid primary key default gen_random_uuid(),
  venue_id    uuid,
  email       text,
  mobile      text,
  source      text,                        -- 'link', 'one-click', 'email-reply', 'sms-reply', 'mac-cold-stop'
  stop_at     timestamptz,                 -- for 'mac-cold-stop': the date of the cold-list STOP that put the venue here
  created_at  timestamptz not null default now()
);

create unique index if not exists vp_onboarding_stops_venue_uniq on public.vp_onboarding_stops (venue_id);
-- A 228 pasted earlier (before stop_at existed) is brought up to date by this, so a re-run is always safe.
alter table public.vp_onboarding_stops add column if not exists stop_at timestamptz;

create index if not exists vp_onboarding_stops_email_idx on public.vp_onboarding_stops (lower(email));
create index if not exists vp_onboarding_stops_mobile_idx on public.vp_onboarding_stops (mobile);

alter table public.vp_onboarding_stops enable row level security;
-- Service role only (24 Nov 2026: the live check found Supabase's default anon grants on this table). Safe to run twice.
revoke all on public.vp_onboarding_stops from public, anon, authenticated;
grant select, insert, update, delete on public.vp_onboarding_stops to service_role;

-- THE SYNC HEARTBEAT (23 Nov 2026): the Mac posts here every sync run, even with nothing to change. The Worker's reminders (card reminders, nudge,
-- nudge text) send only while it is under 26 hours old, and otherwise hold (not drop) until the Mac has checked its cold lists again.
create table if not exists public.vp_onboarding_sync (
  id           int primary key default 1 check (id = 1),
  last_sync_at timestamptz not null default now()
);
-- stop_alert_at: the marker that Dean was told about THIS outage (one alert per outage); the next fresh heartbeat clears it.
alter table public.vp_onboarding_sync add column if not exists stale_alert_at timestamptz;
alter table public.vp_onboarding_sync enable row level security;
revoke all on public.vp_onboarding_sync from public, anon, authenticated;
grant select, insert, update, delete on public.vp_onboarding_sync to service_role;

comment on table public.vp_onboarding_stops is
  'Onboarding reminder opt-outs (day-3 and free-month-ending, email and text). Separate from vp_unsubscribes (cold/marketing). Service role only.';

-- READ-BACK (read only; paste after the file). Expect: every anon_*, authenticated_* and public_* column false,
-- service_role_insert_update_delete true on both tables, and rls_on true on both.
--   select c.relname as table_name,
--          has_table_privilege('anon', c.oid, 'select,insert,update,delete')          as anon_any,
--          has_table_privilege('authenticated', c.oid, 'select,insert,update,delete') as authenticated_any,
--          has_table_privilege('public', c.oid, 'select,insert,update,delete')        as public_any,
--          has_table_privilege('service_role', c.oid, 'select')                       as service_role_select,
--          has_table_privilege('service_role', c.oid, 'insert')                       as service_role_insert,
--          has_table_privilege('service_role', c.oid, 'update')                       as service_role_update,
--          has_table_privilege('service_role', c.oid, 'delete')                       as service_role_delete,
--          c.relrowsecurity                                                           as rls_on
--     from pg_class c join pg_namespace n on n.oid = c.relnamespace
--    where n.nspname = 'public' and c.relname in ('vp_onboarding_stops', 'vp_onboarding_sync')
--    order by c.relname;
-- Note: has_table_privilege with a list returns true if ANY of them is held, so anon_any, authenticated_any and public_any
-- must be false (none held).
--
-- NO ROLLBACK NEEDED. Nothing in a browser reads either table (the Worker reads them with the service key), so an older build
-- still works with the revoke in place. Re-granting anon would only reopen the table. Re-running this file is idempotent.
