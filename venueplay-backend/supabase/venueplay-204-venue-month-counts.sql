-- =====================================================================
-- Migration 204: a venue's monthly counts, written BEFORE the sweep blanks anybody
-- ---------------------------------------------------------------------
-- WRITTEN 16 Nov 2026 on fix/retention-sweep-16nov (b98af030). PORTED ON ITS OWN 18 Nov 2026 to branch
-- fix/counts-before-blanking, so the counts can ship ahead of the new privacy policy (migrations 201 and 203,
-- which change what is kept per person, stay on the retention branch). Run on TEST only (18 Nov), NOT on live.
-- Additive: one table, two functions (the second, vp_coaster_month_rollup, added 18 Nov 2026 on
-- fix/coaster-counts-before-delete). Needs no other new migration (no 201, 202, 203 table or column is read).
--
-- Dean, 16 Nov 2026: before the 90-day sweep blanks anything at a closed venue it writes that venue's
-- monthly counts, so nothing useful is lost. The game Worker (sweepRetention) counts EVERY venue due that
-- night first and blanks NOBODY that night if any count fails. So until this runs, the sweep blanks nobody
-- and says why in the Worker log every night. The first venue reaches its 90 days in mid December 2026:
-- run this before then, and before (or with) the game Worker that calls it.
--
-- ONE ROW PER VENUE, MONTH AND METRIC, so a new count is a new metric name, never a new column. Months are
-- the venue's own calendar month (its timezone, Brisbane if none). NO PERSON IN ANY ROW: venue, month, a
-- metric name built only from fixed words plus a game format or a sign-up source, and a number.
--
-- NEVER SMALLER (18 Nov 2026, changed from b98af030, which deleted and rewrote the venue's history): a
-- re-run keeps the larger of the number already kept and the number counted now. Blanking turns the offers
-- tick to false and the coaster sweep removes old rounds, so a count taken after a partial or later blanking
-- would be smaller; it can only ever raise a number, never lower it. Re-running is safe and repeatable.
--
-- Metrics written:
--   nights                       sessions opened
--   games.<format>               games started, by format (trivia, musical_bingo, raffle, ...)
--   players                      players who joined
--   players_per_game.<format>    the players in the room for each game, added up, by format
--   raffle_tickets               raffle tickets (vp_raffle_entries)
--   purchase_raffle_entries      purchase raffle entries not voided
--   members_draw_results         members draw results
--   bingo_tickets                90-ball tickets dealt
--   coaster_rounds               Coaster Trivia rounds on the venue's own board  } vp_coaster_month_rollup, also run
--   coaster_players              different first names a night, added up          } by the 35-day coaster sweep
--   signups.<source>             details left (vp_captures), by source
--   optins.<source>              of those, the ones that ticked offers
--   help_tickets                 help desk tickets about the venue
-- =====================================================================

create table if not exists public.vp_venue_month_counts (
  venue_id  uuid not null,              -- no foreign key on purpose: the counts outlive anything done to the venue row
  month     date not null,              -- the first day of the month
  metric    text not null check (char_length(metric) between 1 and 80),
  n         bigint not null check (n >= 0),
  made_at   timestamptz not null default now(),
  primary key (venue_id, month, metric)
);
alter table public.vp_venue_month_counts enable row level security;
revoke all on public.vp_venue_month_counts from public, anon, authenticated;

-- COASTER TRIVIA, COUNTED BEFORE ITS 35-DAY DELETE (18 Nov 2026, fix/coaster-counts-before-delete).
-- The game Worker's nightly sweepCoasterPlays deletes rounds 35 days after they started, so by a venue's 90 days
-- (above) its coaster rounds are long gone. So the coaster sweep calls this FIRST, every night, for every venue
-- board ('v:<venue id>'), and deletes NOTHING that night if it fails or answers anything but a number.
--
-- WHY COUNTING WHAT STILL EXISTS IS ENOUGH (no per-round key, no running total):
--   * Each night it recounts every month from the rounds still there and keeps the greater (never smaller, above),
--     so counting the same round twice cannot double it: greatest(x, x) = x. Re-runs, retries and the venue's own
--     90-day count (vp_venue_month_rollup calls this) all agree.
--   * A month's rounds start to be deleted only once its FIRST round is 35 days old. A month is at most 31 days,
--     and the venue's own month is at most 14 hours off UTC, so by then the month ended at least 3 days earlier
--     and no round can be added to it (started_at is the insert time). The count taken that night, BEFORE the
--     delete, is the whole month; greatest() then holds it for good as the month's rounds go.
--   * A night the count fails deletes nothing, so the next good night still counts the whole month first.
--   * Only months whose rounds were deleted before this ran (before it reached live) are partial, and only once.
--
-- Metrics (venue's own calendar month by started_at, the same clock as the counts above):
--   coaster_rounds    rounds started on the venue's board
--   coaster_players   different first names (any case) a night, added up over the month: the same "players"
--                     HQ's coaster list shows. ONLY A NUMBER is kept; the name is never written anywhere.
-- p_venue null = every venue board (the nightly sweep); a venue id = that venue only (the 90-day count).
create or replace function public.vp_coaster_month_rollup(p_venue uuid default null) returns integer
language plpgsql security definer set search_path = public as $$
declare
  wrote integer;
begin
  with r as (
    select x.venue_id, x.night, x.nm,
           date_trunc('month', x.started_at at time zone coalesce(nullif(v.timezone, ''), 'Australia/Brisbane'))::date as month
      from (select case when c.board ~ '^v:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                        then substr(c.board, 3)::uuid end as venue_id,
                   c.started_at, c.night, lower(c.first_name) as nm
              from vp_coaster_plays c
             where c.board like 'v:%' and (p_venue is null or c.board = 'v:' || p_venue::text)) x
      left join vp_venues v on v.id = x.venue_id
     where x.venue_id is not null
  )
  insert into vp_venue_month_counts (venue_id, month, metric, n, made_at)
  select m.venue_id, m.month, m.metric, m.n, now() from (
    select r.venue_id, r.month, 'coaster_rounds' as metric, count(*) as n from r group by 1, 2
    union all
    select r.venue_id, r.month, 'coaster_players', count(distinct (r.night, r.nm)) from r group by 1, 2
  ) m
  where m.month is not null
  on conflict (venue_id, month, metric) do update
     set n = greatest(vp_venue_month_counts.n, excluded.n),
         made_at = case when excluded.n > vp_venue_month_counts.n then excluded.made_at else vp_venue_month_counts.made_at end;
  get diagnostics wrote = row_count;
  return wrote;
end $$;
revoke all on function public.vp_coaster_month_rollup(uuid) from public, anon, authenticated;
grant execute on function public.vp_coaster_month_rollup(uuid) to service_role;

create or replace function public.vp_venue_month_rollup(p_venue uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  tz text;
  wrote integer;
begin
  select coalesce(nullif(timezone, ''), 'Australia/Brisbane') into tz from vp_venues where id = p_venue;
  if tz is null then raise exception 'no venue %', p_venue; end if;
  -- No delete: see NEVER SMALLER above.
  insert into vp_venue_month_counts (venue_id, month, metric, n, made_at)
  select p_venue, m.month, m.metric, sum(m.n), now() from (
  select date_trunc('month', coalesce(s.opened_at, s.created_at) at time zone tz)::date, 'nights', count(*)
    from vp_sessions s where s.venue_id = p_venue group by 1
  union all
  select date_trunc('month', coalesce(g.started_at, s.created_at) at time zone tz)::date, 'games.' || g.format, count(*)
    from vp_games g join vp_sessions s on s.id = g.session_id where s.venue_id = p_venue group by 1, 2
  union all
  select date_trunc('month', p.joined_at at time zone tz)::date, 'players', count(*)
    from vp_players p join vp_sessions s on s.id = p.session_id where s.venue_id = p_venue group by 1
  union all
  select date_trunc('month', coalesce(g.started_at, s.created_at) at time zone tz)::date, 'players_per_game.' || g.format, count(p.id)
    from vp_games g join vp_sessions s on s.id = g.session_id join vp_players p on p.session_id = s.id
   where s.venue_id = p_venue group by 1, 2
  union all
  select date_trunc('month', e.created_at at time zone tz)::date, 'raffle_tickets', count(*)
    from vp_raffle_entries e join vp_games g on g.id = e.game_id join vp_sessions s on s.id = g.session_id
   where s.venue_id = p_venue group by 1
  union all
  select date_trunc('month', e.created_at at time zone tz)::date, 'purchase_raffle_entries', count(*)
    from vp_purchase_raffle_entries e where e.venue_id = p_venue and e.voided_at is null group by 1
  union all
  select date_trunc('month', r.drawn_at at time zone tz)::date, 'members_draw_results', count(*)
    from vp_member_draw_results r join vp_member_draws d on d.id = r.draw_id where d.venue_id = p_venue group by 1
  union all
  select date_trunc('month', coalesce(t.dealt_at, t.created_at) at time zone tz)::date, 'bingo_tickets', count(*)
    from vp_bingo_tickets t join vp_bingo_draws d on d.id = t.draw_id where d.venue_id = p_venue and t.voided_at is null group by 1
  union all
  select date_trunc('month', c.created_at at time zone tz)::date, 'signups.' || coalesce(nullif(c.source, ''), 'unknown'), count(*)
    from vp_captures c where c.venue_id = p_venue group by 1, 2
  union all
  select date_trunc('month', c.created_at at time zone tz)::date, 'optins.' || coalesce(nullif(c.source, ''), 'unknown'), count(*)
    from vp_captures c where c.venue_id = p_venue and c.marketing_optin is true group by 1, 2
  union all
  select date_trunc('month', h.created_at at time zone tz)::date, 'help_tickets', count(*)
    from vp_help_tickets h where h.venue_id = p_venue group by 1
  ) m(month, metric, n)
  where m.month is not null
  group by m.month, m.metric
  on conflict (venue_id, month, metric) do update
     set n = greatest(vp_venue_month_counts.n, excluded.n),
         made_at = case when excluded.n > vp_venue_month_counts.n then excluded.made_at else vp_venue_month_counts.made_at end;
  get diagnostics wrote = row_count;
  -- Coaster Trivia rounds and players: ONE definition, shared with the coaster sweep (vp_coaster_month_rollup below).
  return wrote + vp_coaster_month_rollup(p_venue);
end $$;
revoke all on function public.vp_venue_month_rollup(uuid) from public, anon, authenticated;
grant execute on function public.vp_venue_month_rollup(uuid) to service_role;

-- After running: dump COLUMNS-BASELINE.json and RLS-BASELINE.json (one new table, RLS on, no grants; two new
-- SECURITY DEFINER functions).
--
-- Read back (read-only):
--   select relrowsecurity from pg_class where oid = 'public.vp_venue_month_counts'::regclass;         expects true
--   select count(*) from information_schema.routines where routine_schema = 'public'
--      and routine_name in ('vp_venue_month_rollup', 'vp_coaster_month_rollup');                     expects 2
