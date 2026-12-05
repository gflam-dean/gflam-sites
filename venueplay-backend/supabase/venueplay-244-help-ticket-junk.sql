-- =====================================================================
-- Migration 244: help desk JUNK SORTING (row 581, 27 Nov 2026)
-- ---------------------------------------------------------------------
-- WHAT. One nullable column on vp_help_tickets: junk text.
--   null      = never sorted (every existing ticket, and every ordinary new one)
--   a code    = the Worker sorted this email as junk: auto_reply, bounce, report, bulk, spam_flag
--   ''        = a person tapped "Not junk" in HQ: never sorted again
-- Nothing else: no table, no policy, no grant, no default, no backfill. Existing rows stay null, so every
-- existing ticket stays exactly where it is in HQ. Only the HQ help desk reads it (Junk tab).
-- RLS: unchanged (vp_help_tickets is already service role only); COLUMNS-BASELINE.json gains this column.
-- ORDER: safe in either order with the Worker. Before this runs, the Worker's insert with junk is refused
-- and it inserts the same email as an ordinary ticket (as today). Paste BEFORE the Worker for it to take effect.
-- WRITTEN, NOT RUN (not on TEST, not on LIVE). NUMBER: 244 (229-234 and 240-242 are on branches; 243 is held
-- as queue A's fallback; check no other branch took 244 before pasting). Safe to run twice.
-- ROLLBACK (only after the Worker that writes it is rolled back):
--   alter table public.vp_help_tickets drop column if exists junk;
-- =====================================================================
alter table public.vp_help_tickets add column if not exists junk text;
alter table public.vp_help_tickets drop constraint if exists vp_help_tickets_junk_check;
alter table public.vp_help_tickets add constraint vp_help_tickets_junk_check
  check (junk is null or junk in ('', 'auto_reply', 'bounce', 'report', 'bulk', 'spam_flag'));
comment on column public.vp_help_tickets.junk is 'Row 581: help desk junk sort. null never sorted, a reason code = sorted as junk (HQ Junk tab), empty = a person said not junk.';
notify pgrst, 'reload schema';
-- READ-BACK (expect one row: junk | text | YES, then the count of junk tickets, 0 straight after):
select column_name, data_type, is_nullable from information_schema.columns
 where table_schema = 'public' and table_name = 'vp_help_tickets' and column_name = 'junk';
select count(*) filter (where junk is not null) as sorted_rows, count(*) as all_rows from public.vp_help_tickets;
