-- =====================================================================
-- Migration 210: a prospect we must not contact (NOT RUN)
-- ---------------------------------------------------------------------
-- Dean, 7 November 2026, Revolver Upstairs said no: "stop every
-- automatic email and text to her, but leave her account on, she might
-- get curious". Until now the only marker every automatic sender honours
-- is vp_prospects.cancelled_at, and setting it makes HQ and her own pages
-- say "Cancelled". This is the proper marker: it stops the automatic
-- emails and texts and changes NOTHING else (the status HQ shows, the
-- venue's active state, logins and sign-in links all stay as they are).
--
-- Four columns on vp_prospects:
--   no_contact         true: no automatic email or text goes to them
--                      (card reminders, Mac nudges and thread replies,
--                      queued sign-in texts). HQ's own buttons still
--                      work, after "This venue said no: send anyway?"
--   no_contact_at      when it was set
--   no_contact_by      who set it (HQ's label, e.g. Dean)
--   no_contact_reason  why, in plain words (500 characters at most)
--
-- Additive only. The Worker reads the columns with select=* and filters
-- in code, so it works either order: before this runs nobody has the
-- flag and every sender behaves as today; HQ's toggle answers "run
-- migration 210 first".
--
-- RLS: vp_prospects keeps its row security and grants (service role
-- only, migration 125). No new table, policy, grant or function, so
-- RLS-BASELINE.json does not change.
--
-- NUMBER: 170 to 181 are all used on branches (180 player-phone-type,
-- 181 hosted-by), checked 7 Nov 2026. Branch fix/no-contact-12nov.
-- =====================================================================

alter table public.vp_prospects
  add column if not exists no_contact boolean not null default false;
alter table public.vp_prospects
  add column if not exists no_contact_at timestamptz;
alter table public.vp_prospects
  add column if not exists no_contact_by text
  check (no_contact_by is null or char_length(no_contact_by) <= 120);
alter table public.vp_prospects
  add column if not exists no_contact_reason text
  check (no_contact_reason is null or char_length(no_contact_reason) <= 500);

comment on column public.vp_prospects.no_contact is
  'Said no: no automatic email or text (reminders, nudges, thread replies, queued texts). Status, venue and logins unchanged. migration 210, Dean 7 Nov 2026.';
comment on column public.vp_prospects.no_contact_at is 'When no_contact was set. migration 210.';
comment on column public.vp_prospects.no_contact_by is 'Who set no_contact (HQ label). migration 210.';
comment on column public.vp_prospects.no_contact_reason is 'Why no_contact was set, plain words. migration 210.';

-- READ BACK (expect four rows: no_contact boolean NO false, no_contact_at timestamp with time zone YES,
-- no_contact_by text YES, no_contact_reason text YES):
--   select column_name, data_type, is_nullable, column_default from information_schema.columns
--    where table_schema = 'public' and table_name = 'vp_prospects' and column_name like 'no_contact%' order by column_name;
--   select count(*) filter (where no_contact) as flagged, count(*) as prospects from public.vp_prospects;   -- flagged 0
-- ROLLBACK (the Worker then treats everyone as contactable, as before; put cancelled_at back on anyone
-- flagged FIRST if they must stay excluded):
--   alter table public.vp_prospects drop column if exists no_contact_reason;
--   alter table public.vp_prospects drop column if exists no_contact_by;
--   alter table public.vp_prospects drop column if exists no_contact_at;
--   alter table public.vp_prospects drop column if exists no_contact;
