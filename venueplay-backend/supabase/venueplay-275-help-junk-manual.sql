-- =====================================================================
-- Migration 275: help desk junk code 'manual' (INBOX 1362b, 25 Dec 2026)
-- ---------------------------------------------------------------------
-- WHAT. Migration 244's CHECK on vp_help_tickets.junk allows null, '' and the five codes the Worker sorts by
-- (auto_reply, bounce, report, bulk, spam_flag). HQ's new "Mark as junk" (a spoof of one of our own addresses,
-- ticket #1085) writes junk = 'manual', which that CHECK refuses. This drops and re-adds the same constraint
-- with 'manual' added. Nothing else: no column, no table, no policy, no grant, no backfill. Existing rows are untouched.
-- NEEDS 244 FIRST. Until this runs the Mark as junk button answers a plain "needs migration 275" and changes nothing.
-- ORDER: safe in either order with the Worker. Safe to run twice.
-- WRITTEN, NOT RUN (not on TEST, not on LIVE). NUMBER: 275 (273 is on the R14 assembly, 274 is reserved by r14/seasonal-switch-24dec).
-- BASELINES: if the constraint text shows in a dumped schema baseline, re-dump it after this runs.
-- ROLLBACK (only after no ticket has junk = 'manual'; first: update public.vp_help_tickets set junk = null where junk = 'manual';):
--   alter table public.vp_help_tickets drop constraint if exists vp_help_tickets_junk_check;
--   alter table public.vp_help_tickets add constraint vp_help_tickets_junk_check
--     check (junk is null or junk in ('', 'auto_reply', 'bounce', 'report', 'bulk', 'spam_flag'));
-- =====================================================================
begin;
alter table public.vp_help_tickets drop constraint if exists vp_help_tickets_junk_check;
alter table public.vp_help_tickets add constraint vp_help_tickets_junk_check
  check (junk is null or junk in ('', 'auto_reply', 'bounce', 'report', 'bulk', 'spam_flag', 'manual'));
commit;
notify pgrst, 'reload schema';
-- READ-BACK (expect the constraint text to list manual):
select pg_get_constraintdef(oid) from pg_constraint where conname = 'vp_help_tickets_junk_check';
