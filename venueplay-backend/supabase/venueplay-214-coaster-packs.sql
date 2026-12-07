-- =====================================================================
-- Migration 214: coaster packs sent (HQ > Prospects > Coaster leads, Jobs row 451)
-- ---------------------------------------------------------------------
-- Dean, 16 November 2026: "coaster packs to venues that have not signed up. ONE QR on every coaster ... HQ
-- Prospects: a one-tap 'Coasters sent' (date + how many) on the prospect; then per venue since that date:
-- players, rounds, how many ticked 'Send me offers from {venue}', how many joined venueplay's own list, last
-- played. PLUS a second list 'Played here, no coasters sent'."
--
-- One row per pack HQ marks as sent. The place is the coaster board's own key, so it covers every kind of place a
-- coaster round can be played at:
--   'v:<venue uuid>'   a venueplay venue (a prospect, usually)
--   'c:<uuid>'         a coaster venue Dean added, or a venue a player added (vp_coaster_venues)
--   'l:<id>'           a venue from our licensed list (vp_licensed_venues)
-- When a coaster venue is made a normal prospect, the billing Worker moves its packs from 'c:<id>' to 'v:<venue id>'
-- with its board (vpaCoasterSwitch); removing a coaster venue removes its packs.
--
--   - service role only (RLS on, no policies, revoked from public, anon and authenticated), like the other coaster tables
--   - no player details at all: a date, a number, who pressed the button
-- Additive only: one new table, one index. Nothing else changes. Safe to run twice.
-- Until it has run, HQ says "Run migration 214" in the Coaster leads box and everything else works as before.
-- RLS-BASELINE.json: one new table with RLS on and no grants; dump the baseline after it runs on live.
-- =====================================================================

create table if not exists public.vp_coaster_packs (
  id            uuid primary key default gen_random_uuid(),
  board         text not null check (board ~ '^([vc]:[0-9a-f-]{36}|l:[1-9][0-9]{0,11})$'),
  sent_on       date not null,
  how_many      integer not null check (how_many between 1 and 100000),
  created_at    timestamptz not null default now(),
  created_label text check (created_label is null or char_length(created_label) <= 120)
);

create index if not exists vp_coaster_packs_board_idx on public.vp_coaster_packs (board, sent_on);

alter table public.vp_coaster_packs enable row level security;
revoke all on public.vp_coaster_packs from public, anon, authenticated;
grant select, insert, update, delete on public.vp_coaster_packs to service_role;

comment on table public.vp_coaster_packs is
  'Coaster packs HQ marked as sent, per coaster board (v:/c:/l:): the date and how many. No player details. Service role only. Migration 214, Jobs row 451.';

-- Read back (read-only):
--   select relrowsecurity from pg_class where oid = 'public.vp_coaster_packs'::regclass;   expects true
--   select count(*) from information_schema.role_table_grants
--    where table_schema = 'public' and table_name = 'vp_coaster_packs' and grantee in ('anon', 'authenticated');   expects 0
