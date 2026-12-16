-- =====================================================================
-- Migration 161: the receipt survey's answers (vp_venue_ratings)
-- ---------------------------------------------------------------------
--   NOT RUN. Dean confirms it at the gate. Safe to run any number of times.
--   Either order with the billing Worker: until this is run, POST /venue-rating
--   answers "not ready" (503) and keeps nothing, so the /rate/ page hands the
--   answer to the venue's mail app, addressed to support@, exactly as it does
--   today; HQ > Reports says "Run migration 161 first".
--   Number 161: 152 to 154 are on branches, 155 is the security fix, 160 is
--   account-review, 162 is offer grace (confirmed by the coordinator, 5 Nov 2026).
--   After running: python3 venueplay-backend/tools/dump-rls-baseline.py and
--   commit RLS-BASELINE.json (one new table, RLS on, no policies, no grants to
--   anon or authenticated).
--
-- WHY (Dean, 5 Nov 2026). Every receipt asks "Let us know how we're going" with
-- three faces: Loving it (3), Good (2), Not quite (1). Each face opens
-- venueplay.com.au/rate/ with a token signed for THAT invoice; the page sends
-- only when its Send button is tapped. This table keeps the answer.
--
-- ONE ROW PER INVOICE. A second answer for the same invoice UPDATES the row (the
-- last answer wins; created_at keeps the first time, updated_at the latest,
-- answers counts them), so a venue that taps a face and then changes its mind
-- is not counted twice.
--
-- WHO SEES IT. HQ only (owner, accounts, staff), through the billing Worker.
-- Venues never see these. A "Not quite" (could be better) opens a help desk
-- ticket for follow-up; help_ticket_id points at it.
--
-- LOCKED. Only the service role (the billing Worker) reaches a row: RLS on,
-- no policies, and anon/authenticated named in the revoke (migration 32).
-- =====================================================================

create table if not exists public.vp_venue_ratings (
  id                  uuid primary key default gen_random_uuid(),
  invoice_id          text not null check (invoice_id ~ '^in_[A-Za-z0-9]{3,64}$'),
  invoice_number      text check (invoice_number is null or char_length(invoice_number) <= 40),
  rating              smallint not null check (rating in (1, 2, 3)),
  comment             text check (comment is null or char_length(comment) <= 1000),
  founding_id         uuid,
  venue_id            uuid references public.vp_venues(id) on delete set null,
  venue_name          text check (venue_name is null or char_length(venue_name) <= 200),
  stripe_customer_id  text check (stripe_customer_id is null or char_length(stripe_customer_id) <= 64),
  answers             integer not null default 1 check (answers >= 1),
  help_ticket_id      uuid references public.vp_help_tickets(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create unique index if not exists vp_venue_ratings_invoice_uniq on public.vp_venue_ratings (invoice_id);
create index if not exists vp_venue_ratings_updated_idx on public.vp_venue_ratings (updated_at desc);
create index if not exists vp_venue_ratings_founding_idx on public.vp_venue_ratings (founding_id, updated_at desc);

alter table public.vp_venue_ratings enable row level security;
revoke all on public.vp_venue_ratings from public, anon, authenticated;
grant select, insert, update, delete on public.vp_venue_ratings to service_role;

comment on table public.vp_venue_ratings is
  'The receipt survey (migration 161): one answer per Stripe invoice, written only by the billing Worker (POST /venue-rating), read only by HQ.';

-- Read back (as the service role it answers 200 with []; with the anon key it is refused):
--   GET /rest/v1/vp_venue_ratings?select=id&limit=1

-- Rollback:
--   drop table if exists public.vp_venue_ratings;
