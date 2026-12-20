-- =====================================================================
-- Migration 265: WHICH PLAYER LEFT A PIECE OF FEEDBACK, FOR HQ ONLY (Dean, 16 Nov 2026, Jobs row 458; HQ fault #4 in
-- builds/hq-gap-faults-14dec.md; branch fix/feedback-player-id-14dec, a fresh port of feat/feedback-player-id-sun29's
-- migration 205, which was never run and whose number is long taken)
-- ---------------------------------------------------------------------
-- WHAT. One new nullable column on two tables, and one partial index on each. No row is changed, nothing is dropped.
--   vp_game_feedback.player_id   the vp_players row of the phone that tapped the rating. The game Worker keeps it only when
--                                the phone's own X-Player-Token is real and belongs to that night's session (or a session at
--                                that venue). Older rows, host ratings and signed-out phones stay NULL.
--   vp_feedback_notes.player_id  the same id, copied from the rating when the player adds words (billing Worker).
--   ON DELETE SET NULL: when the 90-day sweep or HQ's remove-a-person deletes the player, the feedback stays as a plain,
--   anonymous rating.
--   The 90-day sweep BLANKS player rows rather than deleting them, so it also nulls this column itself on a closed venue's
--   ratings and notes (game Worker blankFeedbackPlayerIds, 21 Dec 2026). It skips quietly before this migration runs.
--
-- WHO CAN READ IT. Unchanged: vp_game_feedback keeps its RLS and no-anon policy (migration 60); vp_feedback_notes stays
-- service role only (migration 137). No grant, no policy, no view. Only HQ > Support > Feedback (/admin/feedback, any
-- Gflam admin) returns the id, and only the id: no name, no contact detail. No venue-facing read names the column.
--
-- EITHER ORDER WITH THE WORKERS. Before this runs, the game Worker's insert with player_id is refused (400) and it keeps the
-- rating without it; the billing Worker reads the notes without it and HQ says "Player IDs show here once migration 265 is
-- run". After it runs, nothing changes for venues or players.
--
-- NUMBER 265: 263 is on main (host card billing), 264 is fix/hq-signin-record-14dec's (sign-in log). Check again before
-- running in case another branch took 265 since 14 Dec.
-- RUN STEPS, IN THIS ORDER (review 14 Dec 2026, S2 and S3):
--   1. DEAN'S YES TO THE PRIVACY LINE FIRST (see PRIVACY below). The Workers already carry the code and fail open, so
--      collection starts the moment this runs on LIVE: no yes, no LIVE run.
--   2. Run OUTSIDE GAME HOURS (not Thursday to Sunday evening): adding a column that references vp_players takes a
--      SHARE ROW EXCLUSIVE lock on vp_players for the moment the block runs, and player joins wait behind it (up to the
--      3 s lock limit).
-- WRITTEN, NOT RUN: not run on TEST, not run on LIVE. NEEDS DEAN'S RUN. The file as committed carries the VP-STAGING-GUARD
-- block, which REFUSES on the live project: the LIVE run is the statements between the guard's END marker and the end of
-- the file. TEST first (python3 tools/staging/run-on-test.py run venueplay-backend/supabase/venueplay-265-feedback-player-id.sql),
-- twice (it is safe twice), with the read-back after each.
-- LOCK LIMIT: the block's first statement sets a 3 s lock_timeout. Refused after 3 s = nothing changed; paste again.
-- After it runs on LIVE: python3 venueplay-backend/tools/dump-rls-baseline.py and the COLUMNS dump (two tables gain one
-- column each, no lock changes); commit both.
-- PRIVACY: privacy.html says a rating "holds no name or contact details". Still true (the id is not a name), but the line
-- proposed 16 Nov in NEEDS-DEAN (row 458) needs Dean's yes before the Workers carrying this go live.
--
-- ROLLBACK:
--   begin;
--   drop index if exists public.vp_feedback_notes_player_idx;
--   drop index if exists public.vp_game_feedback_player_idx;
--   alter table public.vp_feedback_notes drop column if exists player_id;
--   alter table public.vp_game_feedback drop column if exists player_id;
--   commit;
-- =====================================================================

-- rollback-safe: an older Worker keeps working after this runs (it never names the new column, which is nullable).
-- VP-STAGING-GUARD-BEGIN
do $guard$
declare n bigint;
begin
  if to_regclass('vp_staging.vp_staging_marker') is null then
    raise exception 'REFUSED: no TEST marker here. This is not the venueplay TEST project (rkfaftxgzpsmmrzudlqy), or 01-mark-this-as-test.sql was not run. Nothing was changed.';
  end if;
  execute 'select count(*) from vp_staging.vp_staging_marker where project_ref = ''rkfaftxgzpsmmrzudlqy''' into n;
  if n <> 1 then
    raise exception 'REFUSED: the TEST marker does not name rkfaftxgzpsmmrzudlqy. Nothing was changed.';
  end if;
  select count(*) into n from auth.users
   where greatest(coalesce(last_sign_in_at, 'epoch'::timestamptz), coalesce(created_at, 'epoch'::timestamptz)) >= '2026-10-01'
     and not (coalesce(email, '') like '%@example.invalid' or coalesce(phone, '') like '6149157%');
  if n > 0 then
    raise exception 'REFUSED: % real person(s) signed in here since 1 Oct 2026. The TEST project only ever has fake users. Is this LIVE? Nothing was changed.', n;
  end if;
end
$guard$;
-- VP-STAGING-GUARD-END

-- ONE block: the checks, the columns and the indexes run as one statement, so a refusal changes nothing.
do $m265$
begin
  perform set_config('lock_timeout', '3s', true);
  if to_regclass('public.vp_game_feedback') is null or to_regclass('public.vp_feedback_notes') is null or to_regclass('public.vp_players') is null then
    raise exception 'REFUSED: vp_game_feedback, vp_feedback_notes (137) or vp_players is missing. Nothing was changed.';
  end if;

  alter table public.vp_game_feedback
    add column if not exists player_id uuid references public.vp_players(id) on delete set null;
  alter table public.vp_feedback_notes
    add column if not exists player_id uuid references public.vp_players(id) on delete set null;

  create index if not exists vp_game_feedback_player_idx on public.vp_game_feedback (player_id) where player_id is not null;
  create index if not exists vp_feedback_notes_player_idx on public.vp_feedback_notes (player_id) where player_id is not null;
end
$m265$;

-- Read back (read only):
select (select count(*) from information_schema.columns where table_schema = 'public'
         and table_name in ('vp_game_feedback', 'vp_feedback_notes') and column_name = 'player_id')                   as player_id_columns,
       (select count(*) from pg_indexes where schemaname = 'public'
         and indexname in ('vp_game_feedback_player_idx', 'vp_feedback_notes_player_idx'))                             as player_indexes;
-- expects: player_id_columns 2, player_indexes 2.
