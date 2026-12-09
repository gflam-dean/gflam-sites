-- =====================================================================
-- Migration 258 (PROPOSED NUMBER: claim it before commit; 258 was free on every local and remote ref, Wed 9 Dec 2026 07:30):
-- the venue FAQ "Adding hosts and managers" names the new + Add someone button (People page changed Tue 8 Dec 2026,
-- 40e83790d; main's AUDIT NOTE, AUDIT-PLAN-MON7DEC.md:400).
-- ---------------------------------------------------------------------
--   NOT RUN. Written as a file for main. Words only: no table, column, policy or grant; RLS-BASELINE.json unchanged.
--   Safe to run any number of times: the update matches the words migration 106 seeded (no later migration changed
--   this row), so a row Dean has edited in HQ since is left exactly as he wrote it, and the DO block then RAISES so it
--   is never a silent no-op (then change it by hand in HQ; the new words are in venueplay/data/help-faq.json).
--   Run AFTER 106. Ships WITH the help-faq.json change in the same commit (tools/help-seed-matches-faq.test.py holds
--   the JSON equal to 106 + every later guarded update).
-- =====================================================================

update public.vp_help_faq
   set answer = 'On your Account page, open People, choose + Add someone and put in their name and mobile number. They sign in with a text code, so there is no password to share. A host runs games on the night; a manager can also look after your members list, draws, raffles and advertising if you allow it.',
       updated_at = now(),
       updated_by = 'migration 258'
 where id = 'cf93b70d-90d3-5877-9b97-55d3276726bb'
   and answer = 'On your Account page, choose Add a host and put in their mobile number. They sign in with a text code, so there is no password to share. A host runs games on the night; a manager can also look after your members list, draws, raffles and advertising if you allow it.';

do $$
begin
  if not exists (
    select 1 from public.vp_help_faq
     where id = 'cf93b70d-90d3-5877-9b97-55d3276726bb'
       and answer = 'On your Account page, open People, choose + Add someone and put in their name and mobile number. They sign in with a text code, so there is no password to share. A host runs games on the night; a manager can also look after your members list, draws, raffles and advertising if you allow it.'
  ) then
    raise exception 'Migration 258 changed nothing: the live "Adding hosts and managers" answer (vp_help_faq cf93b70d-90d3-5877-9b97-55d3276726bb) is neither migration 106''s words nor the new words. Change it by hand in HQ.';
  end if;
end $$;

-- READ BACK (read only; expect updated_by = 'migration 258'):
--   select id, updated_by, answer from public.vp_help_faq where id = 'cf93b70d-90d3-5877-9b97-55d3276726bb';
-- ROLLBACK (only if the answer is still this one's):
--   update public.vp_help_faq set answer = 'On your Account page, choose Add a host and put in their mobile number. They sign in with a text code, so there is no password to share. A host runs games on the night; a manager can also look after your members list, draws, raffles and advertising if you allow it.',
--          updated_at = now(), updated_by = 'migration 258 rollback'
--    where id = 'cf93b70d-90d3-5877-9b97-55d3276726bb'
--      and answer like 'On your Account page, open People, choose + Add someone%';
