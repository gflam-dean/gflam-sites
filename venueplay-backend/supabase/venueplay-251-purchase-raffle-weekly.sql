-- =====================================================================
-- venueplay 251: PURCHASE RAFFLE, A WEEKLY PRIZE DRAW PLUS A GRAND PRIZE AT THE END
-- (Stewart, Deepwater Hotel; Dean 2 Dec 2026, INBOX 1038 point 5)
-- ---------------------------------------------------------------------
-- One raffle, one set of entries. Each week, on the day and at the time the venue chose at set-up,
-- one weekly prize is drawn from every entry made from the start up to that moment; at the end the
-- grand prize(s) are drawn as before. Weekly winners stay in for later weeks and the grand prize
-- unless the venue said otherwise (weekly_winners_stay_in, default true).
--
-- WHAT MOVES FOR EXISTING ROWS: nothing. Every raffle reads shape 'single' (the default) and every
-- draw row reads round 'grand' (the default), which is exactly what they are today. No stored terms
-- are rewritten. The one-winner index of migration 147 becomes one winner per (raffle, round,
-- prize): for rows that are all 'grand' that is the same rule.
--
-- The game Worker reads these columns best effort, so it works before and after this runs; a weekly
-- raffle cannot be saved until it has run. Run it EARLY (before the release that carries the
-- weekly screens).
-- =====================================================================

begin;

alter table public.vp_purchase_raffles
  add column if not exists shape text not null default 'single',
  add column if not exists weekly_dow smallint,
  add column if not exists weekly_time text,
  add column if not exists weekly_prize jsonb,
  add column if not exists weekly_winners_stay_in boolean not null default true;

do $c$
begin
  if not exists (select 1 from pg_constraint where conname = 'vp_purchase_raffles_shape_check') then
    alter table public.vp_purchase_raffles add constraint vp_purchase_raffles_shape_check
      check (shape in ('single', 'weekly_grand'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'vp_purchase_raffles_weekly_check') then
    alter table public.vp_purchase_raffles add constraint vp_purchase_raffles_weekly_check
      check (shape = 'single'
             or (weekly_dow between 0 and 6
                 and weekly_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
                 and jsonb_typeof(weekly_prize) = 'object'
                 and char_length(coalesce(weekly_prize->>'title', '')) between 1 and 120));
  end if;
end;
$c$;

alter table public.vp_purchase_raffle_draws
  add column if not exists round text not null default 'grand',
  add column if not exists pool_cut_at timestamptz;

do $c$
begin
  if not exists (select 1 from pg_constraint where conname = 'vp_purchase_raffle_draws_round_check') then
    alter table public.vp_purchase_raffle_draws add constraint vp_purchase_raffle_draws_round_check
      check (round = 'grand' or round ~ '^w:[0-9]{4}-[0-9]{2}-[0-9]{2}$');
  end if;
end;
$c$;

-- One winner per prize per round (was per prize, migration 147). Built before the old one is dropped,
-- so there is no moment with neither.
create unique index if not exists vp_purchase_raffle_draws_one_winner_round
  on public.vp_purchase_raffle_draws (raffle_id, round, prize_index)
  where outcome = 'drawn';
drop index if exists public.vp_purchase_raffle_draws_one_winner;

-- SELF-CHECK
do $check$
begin
  if not exists (select 1 from pg_indexes where schemaname = 'public'
                  and tablename = 'vp_purchase_raffle_draws' and indexname = 'vp_purchase_raffle_draws_one_winner_round') then
    raise exception 'Migration 251 self-check: the one-winner-per-round index is missing';
  end if;
  if exists (select 1 from public.vp_purchase_raffles where shape <> 'single') then
    raise exception 'Migration 251 self-check: an existing raffle is not single (nothing should have moved)';
  end if;
  if exists (select 1 from public.vp_purchase_raffle_draws where round <> 'grand') then
    raise exception 'Migration 251 self-check: an existing draw is not grand (nothing should have moved)';
  end if;
end;
$check$;

commit;

-- READ BACK (READ ONLY):
--   select column_name, data_type, column_default from information_schema.columns
--    where table_name in ('vp_purchase_raffles', 'vp_purchase_raffle_draws')
--      and column_name in ('shape', 'weekly_dow', 'weekly_time', 'weekly_prize', 'weekly_winners_stay_in', 'round', 'pool_cut_at');
--   expect 7 rows; shape default 'single'; round default 'grand'; weekly_winners_stay_in default true.
--   select indexdef from pg_indexes where indexname like 'vp_purchase_raffle_draws_one_winner%';
--   expect ONE row: ... (raffle_id, round, prize_index) WHERE (outcome = 'drawn'::text)

-- Rollback (only while no weekly raffle exists):
--   begin;
--   create unique index if not exists vp_purchase_raffle_draws_one_winner on public.vp_purchase_raffle_draws (raffle_id, prize_index) where outcome = 'drawn';
--   drop index if exists public.vp_purchase_raffle_draws_one_winner_round;
--   alter table public.vp_purchase_raffle_draws drop constraint if exists vp_purchase_raffle_draws_round_check, drop column if exists round, drop column if exists pool_cut_at;
--   alter table public.vp_purchase_raffles drop constraint if exists vp_purchase_raffles_weekly_check, drop constraint if exists vp_purchase_raffles_shape_check,
--     drop column if exists shape, drop column if exists weekly_dow, drop column if exists weekly_time, drop column if exists weekly_prize, drop column if exists weekly_winners_stay_in;
--   commit;
