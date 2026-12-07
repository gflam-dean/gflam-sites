-- =====================================================================
-- Migration 257: MUSICAL BINGO, ONE PLAY ROW PER SONG PER GAME, HELD BY THE DATABASE (7 Dec 2026; INBOX 1201 / main 1203 (d);
-- the Tue 15 line queue/tue15-trial-merge-5l-7dec)
-- ---------------------------------------------------------------------
-- WHY. Dean's real night 6 Dec: a song played again. The game Worker already ignores a repeat (handleHostPlay reads
-- vp_music_plays for (game_id, song_id) first and answers replayed:true with no row and no event), so a replay never
-- counted twice. The one hole left: two taps on the same song at the same instant both read "not played yet" and both
-- insert, so the song is logged twice and the count moves by two. With this index the database refuses the second insert
-- (23505; PostgREST answers 409) and the Worker reads that refusal as "played again" (replayed:true, no row, no event).
--
-- WHAT. One UNIQUE index vp_music_plays_one_per_song on vp_music_plays (game_id, song_id). No table, column, row, policy or
-- grant is changed. RLS-BASELINE.json does not list indexes, so it does not move.
--
-- DUPLICATES ALREADY THERE. Deleting play rows would be a data change (they are what claims are judged on), so this file
-- NEVER deletes. If any (game_id, song_id) pair already has two rows, the index is NOT created: the DO block below raises a
-- NOTICE with the count and changes nothing, and the last statement says "NOT CREATED". Then tell main; nothing breaks: the
-- Worker works the same with or without the index.
--
-- PRE-CHECK (read only; main runs it on LIVE first and keeps the answer). Expect 0.
--   select count(*) as duplicate_groups from (
--     select game_id, song_id from public.vp_music_plays group by 1, 2 having count(*) > 1) d;
-- To see them (read only):
--   select game_id, song_id, count(*) as rows, min(seq) as first_seq, max(seq) as last_seq
--     from public.vp_music_plays group by 1, 2 having count(*) > 1 order by 3 desc limit 50;
--
-- ORDER. Either order with the game Worker. The 5l Worker (handleHostPlay: a 409 on the insert with the song's row present
-- = replayed:true) is safe before and after 257. An OLDER Worker with 257 in place answers the second of two same-instant
-- taps with "That was already starting. Please try again." (sbInsert's 409); the host's retry is then a normal replay. So
-- deploy the Worker first if you can; nothing is lost either way.
--
-- COST. vp_music_plays is small (one row per song played). Building the index reads it once and holds a write lock on it
-- for that time (a host tapping play waits). lock_timeout 3s: if the table is busy the paste gives up and changes nothing;
-- paste it again. statement_timeout 60s. Paste at a quiet hour (no musical bingo on air).
--
-- WRITTEN, NOT RUN: not on TEST, not on LIVE. The file as committed carries the VP-STAGING-GUARD block, which REFUSES on the
-- live project: the LIVE run is everything after the guard's END marker. TEST first, twice (safe twice), then the READ-BACK.
--
-- READ-BACK (read only). Expect ONE row: is_unique true, is_valid true, columns game_id, song_id.
--   select i.indexrelid::regclass as index_name, i.indisunique as is_unique, i.indisvalid as is_valid,
--          pg_get_indexdef(i.indexrelid) as definition
--     from pg_index i
--    where i.indexrelid = to_regclass('public.vp_music_plays_one_per_song');
--
-- ROLLBACK (either order with the Worker; its repeat read carries on alone):
--   drop index if exists public.vp_music_plays_one_per_song;
-- =====================================================================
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
set lock_timeout = '3s';
set statement_timeout = '60s';

do $m257$
declare d bigint;
begin
  if to_regclass('public.vp_music_plays') is null then
    raise exception 'REFUSED: public.vp_music_plays is not here, so this is not the venueplay database. Nothing was changed.';
  end if;
  if to_regclass('public.vp_music_plays_one_per_song') is not null then
    raise notice '257: the index is already there. Nothing was changed.';
    return;
  end if;
  select count(*) into d from (
    select game_id, song_id from public.vp_music_plays group by 1, 2 having count(*) > 1) x;
  if d > 0 then
    raise notice '257 NOT CREATED: % song(s) are already logged twice in one game. Nothing was changed and nothing was deleted. Tell main (run the PRE-CHECK list in the file header).', d;
  else
    create unique index if not exists vp_music_plays_one_per_song on public.vp_music_plays (game_id, song_id);
  end if;
end
$m257$;

reset statement_timeout;
reset lock_timeout;

-- WHAT DEAN SEES (last statement, read only): one row. "CREATED" (unique and valid) or "NOT CREATED" with the count.
select case when i.indexrelid is not null and i.indisunique and i.indisvalid then 'CREATED: one row per song per game'
            else 'NOT CREATED: ' || (select count(*) from (select game_id, song_id from public.vp_music_plays
                                                            group by 1, 2 having count(*) > 1) x) || ' duplicate song(s); tell main'
       end as verdict_257
  from (select 1) one
  left join pg_index i on i.indexrelid = to_regclass('public.vp_music_plays_one_per_song');
