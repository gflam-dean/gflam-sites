-- venueplay-271-keep-basics.sql
-- KEEP THE BASICS, THE REAL PLAN (Dean, 21 Dec 2026, builds INBOX 1310 (b); price $10 a month, INBOX 133 to 135).
--
--   vp_venues.basics_from   timestamptz, null by default. Set by the billing Worker (/account/keep-plan, only while
--                           VPB_KEEP_PLAN = '1') to the end of the period the venue has already paid for, the moment its
--                           Stripe price moves to Keep the basics. From then the game Worker refuses to START trivia,
--                           musical bingo and bingo at that venue (venueKeepBasicsHold); raffles, members draws, the TV
--                           slides and the members list carry on. Null = the full plan, as every venue is today.
--
-- Run BEFORE the game Worker is switched on with VPB_KEEP_PLAN = '1'. Before this runs, both Workers fail safe:
--   billing: the write of basics_from fails, HQ gets an urgent help desk note to set it by hand (the bill is already right)
--   game:    the read fails, the hold says nothing, games run as today
--
-- A venue's own login can never set or clear it (vp_venues_basics_guard, the same shape as migration 107's weekly_limit_off
-- guard): only the Workers (service role), the SQL editor and a platform admin.
--
-- Read back (read-only):
--   select column_name, data_type from information_schema.columns where table_name = 'vp_venues' and column_name = 'basics_from';
--   select count(*) filter (where basics_from is not null) as on_basics from public.vp_venues;
--
-- Rollback (only if no venue is on Keep the basics, see the count above):
--   drop trigger if exists vp_venues_basics_guard on public.vp_venues;
--   drop function if exists public.vp_venues_basics_guard();
--   alter table public.vp_venues drop column if exists basics_from;

begin;

-- Give up after 3 seconds instead of queueing behind a long transaction on vp_venues (the trigger create needs a lock).
set local lock_timeout = '3s';

alter table public.vp_venues
  add column if not exists basics_from timestamptz;

comment on column public.vp_venues.basics_from is
  'Migration 271. When this venue moves to Keep the basics ($10 a month): from then trivia, musical bingo and bingo do not '
  'start (game Worker venueKeepBasicsHold). Written by the billing Worker /account/keep-plan (audited keep_plan_started); '
  'vp_venues_basics_guard keeps a venue login off it.';

create or replace function public.vp_venues_basics_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') not in ('anon', 'authenticated') or public.vp_is_platform_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.basics_from := null;
  else
    new.basics_from := old.basics_from;
  end if;
  return new;
end;
$$;

revoke all on function public.vp_venues_basics_guard() from public, anon, authenticated;

drop trigger if exists vp_venues_basics_guard on public.vp_venues;
create trigger vp_venues_basics_guard
  before insert or update of basics_from on public.vp_venues
  for each row execute function public.vp_venues_basics_guard();

commit;
