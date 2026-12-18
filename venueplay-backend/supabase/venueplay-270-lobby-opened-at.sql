-- =====================================================================
-- Migration 270: WHEN THE HOST OPENED THE LOBBY (18 Dec 2026; Release 12, audit S1, Jobs row 1257b)
-- ---------------------------------------------------------------------
-- WRITTEN, NOT RUN: not run on TEST, not run on LIVE. MAIN or Dean runs it, TEST first, then LIVE. The TV rescue for round 2
-- and later lobbies works ONLY once this column exists; until then /play/live answers lobby_at 0 and the TV behaves as before.
--
-- WHAT. ONE new column, nothing else: vp_sessions.lobby_opened_at timestamptz (null). The game Worker stamps it when a NEW
-- trivia or musical lobby opens (never on Start round, print, paper team or reload) and /play/live answers it to the TV as
-- lobby_at, so a TV that went back to the ads after round 1's podium can tell round 2's lobby from round 1's and put the
-- screen up again even with a deaf realtime socket. No row is changed, no policy, grant, function or trigger.
--
-- EITHER ORDER WITH THE WORKER. Before this runs the Worker's read of the column fails, is tolerated, nothing is written and
-- /play/live answers lobby_at 0. An older Worker after this never names the column.
--
-- NUMBER 270: main's highest file is 268; 269 (venueplay-269-platform-notice.sql) is held by branch r12/outage-notice-18dec.
-- TEST first (python3 tools/staging/run-on-test.py run venueplay-backend/supabase/venueplay-270-lobby-opened-at.sql), twice
-- (safe twice). The file carries the VP-STAGING-GUARD block, which REFUSES on the live project: the LIVE run is the statements
-- after the guard's END marker.
--
-- ROLLBACK (loses only the stamps; the rescue goes back to the first lobby only):
--   alter table public.vp_sessions drop column if exists lobby_opened_at;
-- =====================================================================

-- rollback-safe: an older Worker keeps working after this runs (it never names the new column).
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

do $m270$
begin
  perform set_config('lock_timeout', '3s', true);
  if to_regclass('public.vp_sessions') is null then
    raise exception 'REFUSED: vp_sessions is missing. This is not the database this file was written for. Nothing was changed.';
  end if;
  alter table public.vp_sessions add column if not exists lobby_opened_at timestamptz;
  comment on column public.vp_sessions.lobby_opened_at is
    'Migration 270 (18 Dec 2026): when the host last opened a NEW trivia or musical lobby. Written only by the game Worker; /play/live hands it to the TV as lobby_at.';
end
$m270$;

-- Read back (read-only, counts only, never a row):
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'vp_sessions'
         and column_name = 'lobby_opened_at' and data_type = 'timestamp with time zone')  as stamp_column,
       (select count(*) from public.vp_sessions where lobby_opened_at is not null)         as stamped;
-- expects: stamp_column 1, stamped 0 (until a host opens a lobby after the Worker is live).
