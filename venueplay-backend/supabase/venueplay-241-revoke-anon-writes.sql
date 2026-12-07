-- =====================================================================
-- Migration 241: take the public key's write grants off 38 tables and 3 join views (defence in depth)
-- ---------------------------------------------------------------------
-- Database access sweep 26 Nov 2026 (reports/db-access-sweep-26nov.md, fixes F3 and F4), INBOX 845.
-- Notes and the table-by-table evidence: ~/venue-enrich/builds/db-access-845-26nov.md
--
-- NOT RUN. WRITTEN ONLY. Not run on TEST, not run on LIVE. Ships only on Dean's yes. Safe to run more than once
-- (REVOKE changes nothing the second time). Branch fix/db-access-845-26nov.
-- NUMBER: 241 (240 = artists/venues columns, 242 = settings insert guard; all three taken by hand in
-- builds/MIGRATION-NUMBERS.md on 26 Nov; 235 stays reserved for the host schema).
-- The file as committed carries the VP-STAGING-GUARD block, which REFUSES on the live project: the live run is the
-- statements between the guard's END marker and the end of the file (as for 208, 217 and 218). Paste on TEST FIRST.
--
-- WHAT IS OPEN TODAY. The public key (the sb_publishable_ key every page ships, role "anon") still holds INSERT,
-- UPDATE, DELETE, TRUNCATE, REFERENCES and TRIGGER at table level on the 38 tables below (plus 3 join views). Row level
-- security is the only thing in the way: no policy lets the public key write any of them, so a write gets refused. One
-- careless policy written for "public" or "anon" would open a table that holds players, billing or staff. Migration
-- 228 already took the stricter line for the onboarding tables, and 218 for 17 more.
--
-- WHAT THIS CHANGES. For anon only: revoke insert, update, delete, truncate, references, trigger on each of the 38
-- tables; on vp_unsubscribes (the unsubscribe page, INSERT by design) revoke everything EXCEPT insert; on the 3 views
-- revoke the write rights. SELECT is NOT touched anywhere (reads are not the subject of this file: Realtime and the
-- pages read some of these with the public key and an empty answer is not the same as a refusal). authenticated, public
-- and service_role are NOT touched. No column, row, policy or function changes.
--
-- WHY IT CANNOT BREAK A FORM OR A GAME (checked in code 26 Nov 2026, table by table in the notes file):
--   * Every page and script in venueplay/, partyplay/, touring/, vending/, theminibar/, group/ and drag-bingo/ was
--     searched for a write that uses the public key: .from(<t>).insert/update/upsert/delete, raw fetch to
--     /rest/v1/<t> with POST/PATCH/DELETE, and .rpc(). The ONLY public-key write to any table in this file is
--     venueplay/unsubscribe.html:104 -> vp_unsubscribes (plain INSERT, Prefer return=minimal), which keeps INSERT.
--     (The public forms that do write with the public key write other tables, signups and contacts, which are NOT
--     in this file: touring/index.html:297, drag-bingo/drag-bingo-at-the-bowlo.html:349, group/index.html:381.)
--   * The browser writes that do exist (vp_venue_settings, vp_venue_staff, vp_venue_groups, vp_venues) are made with
--     the SIGNED-IN person's token, which is the role "authenticated", not "anon", and are refused by RLS without one.
--   * Every Worker (venueplay-api-FULL.js, venueplay-game.js, venueplay-room.js, venueplay-sms-hook.js, the PartyPlay
--     and Touring Workers) sends SUPABASE_SERVICE_KEY on every Supabase call: no Worker uses the public key.
--   * The guard below also asks the LIVE database the question the code cannot: is there any policy that lets anon
--     or public write these tables, and any column-level anon grant? If either exists it STOPS and changes nothing.
--
-- TEST CLICKS AFTER IT RUNS ON TEST (each must still work; list in the notes file): the unsubscribe page; a phone
-- joins a game and a night of trivia, musical bingo, bingo and a raffle is played; a venue signs up and signs in;
-- HQ opens; PartyPlay joins; the touring newsletter, group and drag bingo forms (signups, not touched here).
--
-- ORDER. 1) run the read-only BEFORE query below on its own and keep the answer. 2) paste on TEST, read the final
-- table. 3) click the list. 4) paste the live part (after the guard's END marker). 5) THEN release the branch that
-- carries the new RLS-BASELINE.json: release.py step 5 (dump-rls-baseline.py --check) compares live with the
-- branch's baseline, which already carries the state after this file, so it is RED if 241 is not live yet.
-- Rollback-safe for any build: no build ever wrote these tables with the public key, so no code needs undoing.
--
-- READ-ONLY BEFORE QUERY (run alone first; expect 39 tables with anon grants listed, 3 views):
--   select table_name, string_agg(privilege_type, ', ' order by privilege_type) as anon_has
--     from information_schema.role_table_grants
--    where table_schema = 'public' and grantee in ('anon', 'PUBLIC')
--      and table_name in ('pp_admin_log', 'pp_admins', 'pp_album_requests', 'pp_games', 'pp_licences', 'pp_photos', 'pp_players', 'pp_subscribers', 'venueplay_founding', 'vp_asked_questions', 'vp_bingo_games', 'vp_captures', 'vp_cards', 'vp_claims', 'vp_game_feedback', 'vp_game_reports', 'vp_games', 'vp_gaming_declarations', 'vp_marketing_optins', 'vp_members', 'vp_music_games', 'vp_music_plays', 'vp_question_flags', 'vp_question_submissions', 'vp_raffle_entries', 'vp_raffle_games', 'vp_raffle_results', 'vp_session_events', 'vp_sessions', 'vp_song_flags', 'vp_stripe_events', 'vp_trivia_answers', 'vp_trivia_games', 'vp_venue_groups', 'vp_venue_settings', 'vp_venue_signing_keys', 'vp_venue_staff', 'vp_venues', 'vp_unsubscribes', 'v_drag_bingo_shows', 'v_shows_full', 'v_touring_shows')
--    group by table_name order by table_name;
--   (A PUBLIC row would also reach anon; the baseline shows none. The guard below stops if one is left after the revokes.)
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

begin;

-- PREFLIGHT (read only, inside the transaction). Stops, and so changes nothing, if the live database is not the one
-- this file was written against.
do $pre$
declare
  v_tables text[] := array[
    'pp_admin_log',
    'pp_admins',
    'pp_album_requests',
    'pp_games',
    'pp_licences',
    'pp_photos',
    'pp_players',
    'pp_subscribers',
    'venueplay_founding',
    'vp_asked_questions',
    'vp_bingo_games',
    'vp_captures',
    'vp_cards',
    'vp_claims',
    'vp_game_feedback',
    'vp_game_reports',
    'vp_games',
    'vp_gaming_declarations',
    'vp_marketing_optins',
    'vp_members',
    'vp_music_games',
    'vp_music_plays',
    'vp_question_flags',
    'vp_question_submissions',
    'vp_raffle_entries',
    'vp_raffle_games',
    'vp_raffle_results',
    'vp_session_events',
    'vp_sessions',
    'vp_song_flags',
    'vp_stripe_events',
    'vp_trivia_answers',
    'vp_trivia_games',
    'vp_venue_groups',
    'vp_venue_settings',
    'vp_venue_signing_keys',
    'vp_venue_staff',
    'vp_venues',
    'vp_unsubscribes',
    'v_drag_bingo_shows',
    'v_shows_full',
    'v_touring_shows'
  ];
  v_known  text[] := array[
    'vp_game_feedback.vp_game_feedback_no_anon',
    'vp_unsubscribes.vp_unsub_insert_anon',
    'vp_venue_groups.vp_venue_groups_admin_all',
    'vp_venue_settings.vp_venue_settings_admin_all',
    'vp_venue_settings.vp_venue_settings_admin_insert',
    'vp_venue_settings.vp_venue_settings_admin_write',
    'vp_venue_staff.vp_venue_staff_admin_all',
    'vp_venues.vp_venues_admin_all',
    'vp_venues.vp_venues_admin_write'
  ];
  v_missing text;
  v_bad     text;
  v_cols    text;
  v_n       int;
begin
  -- 1. every table and view named here exists (a missing name would abort the first revoke anyway; say so plainly)
  select string_agg(x.t, ', ') into v_missing
    from unnest(v_tables) as x(t)
   where to_regclass('public.' || x.t) is null;
  if v_missing is not null then
    raise exception 'REFUSED: these are not in public here: %. This is not the database the file was written for. Nothing was changed.', v_missing;
  end if;

  -- 2. no policy lets anon or public write any of them, except the 9 the 21 Nov baseline lists (the unsubscribe insert, the
  --    anon-false feedback policy, and 7 whose test is vp_is_platform_admin(), false for the public key). A NEW policy since
  --    the baseline could mean a table has started to be written with the public key: stop and ask main.
  select string_agg(p.tablename || '.' || p.policyname, ', ') into v_bad
    from pg_policies p
   where p.schemaname = 'public'
     and p.tablename = any(v_tables)
     and p.cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
     and p.roles && array['anon'::name, 'public'::name]
     and (p.tablename || '.' || p.policyname) <> all (v_known);
  if v_bad is not null then
    raise exception 'REFUSED: a policy that could let the public key write has appeared since the baseline: %. Send this line to main before anything is revoked. Nothing was changed.', v_bad;
  end if;

  -- 3. no COLUMN-level anon insert/update grant (the baseline only records table-level grants, so it cannot see these)
  select string_agg(c.relname || '.' || a.attname, ', ') into v_cols
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
   where c.relname = any(v_tables)
     and a.attacl is not null
     and exists (select 1 from aclexplode(a.attacl) as x
                  where x.grantee in ('anon'::regrole::oid, 0::oid) and x.privilege_type in ('INSERT', 'UPDATE'));
  if v_cols is not null then
    raise exception 'REFUSED: the public key holds a column-level write grant (to anon or PUBLIC) on: %. A form may be using it. Send this line to main. Nothing was changed.', v_cols;
  end if;

  -- 4. say what anon holds now (the BEFORE record; also in the rollback block below)
  select count(*) into v_n
    from information_schema.role_table_grants g
   where g.table_schema = 'public' and g.grantee = 'anon' and g.table_name = any(v_tables)
     and g.privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER');
  raise notice 'PREFLIGHT ok: the public key holds % write-type grants on the % tables and views in this file; no policy or column grant lets it write.', v_n, array_length(v_tables, 1);
end
$pre$;

-- THE 38 TABLES: revoke every write-type right from the public key. One line each; the reason is the comment.
revoke insert, update, delete, truncate, references, trigger on public.pp_admin_log from anon;  -- Worker, service key only (DEPLOY-partyplay-api.js:1908)
revoke insert, update, delete, truncate, references, trigger on public.pp_admins from anon;  -- Worker, service key only (DEPLOY-partyplay-api.js:490)
revoke insert, update, delete, truncate, references, trigger on public.pp_album_requests from anon;  -- Worker, service key only (DEPLOY-partyplay-api.js:1223)
revoke insert, update, delete, truncate, references, trigger on public.pp_games from anon;  -- Worker, service key only (DEPLOY-partyplay-api.js:868)
revoke insert, update, delete, truncate, references, trigger on public.pp_licences from anon;  -- Worker, service key only (DEPLOY-partyplay-api.js:937)
revoke insert, update, delete, truncate, references, trigger on public.pp_photos from anon;  -- Worker, service key only (DEPLOY-partyplay-api.js:902)
revoke insert, update, delete, truncate, references, trigger on public.pp_players from anon;  -- Worker, service key only (DEPLOY-partyplay-api.js:1573)
revoke insert, update, delete, truncate, references, trigger on public.pp_subscribers from anon;  -- Worker, service key only (DEPLOY-partyplay-api.js:988)
revoke insert, update, delete, truncate, references, trigger on public.venueplay_founding from anon;  -- Worker, service key only (venueplay-api-FULL.js:1593)
revoke insert, update, delete, truncate, references, trigger on public.vp_asked_questions from anon;  -- Worker, service key only (venueplay-game.js:6961)
revoke insert, update, delete, truncate, references, trigger on public.vp_bingo_games from anon;  -- no writer anywhere (the unused 90-ball draw, venueplay-game.js:12699)
revoke insert, update, delete, truncate, references, trigger on public.vp_captures from anon;  -- Worker, service key only (venueplay-game.js:941, venueplay-api-FULL.js:11018)
revoke insert, update, delete, truncate, references, trigger on public.vp_cards from anon;  -- Worker, service key only (venueplay-game.js:7360)
revoke insert, update, delete, truncate, references, trigger on public.vp_claims from anon;  -- Worker, service key only (venueplay-game.js:11949)
revoke insert, update, delete, truncate, references, trigger on public.vp_game_feedback from anon;  -- Worker, service key only (venueplay-game.js:2417)
revoke insert, update, delete, truncate, references, trigger on public.vp_game_reports from anon;  -- Worker, service key only (venueplay-game.js:6308)
revoke insert, update, delete, truncate, references, trigger on public.vp_games from anon;  -- Worker, service key only (venueplay-game.js:310)
revoke insert, update, delete, truncate, references, trigger on public.vp_gaming_declarations from anon;  -- Worker, service key only (venueplay-game.js:8470)
revoke insert, update, delete, truncate, references, trigger on public.vp_marketing_optins from anon;  -- no writer in any page, Worker or tool in the repo
revoke insert, update, delete, truncate, references, trigger on public.vp_members from anon;  -- Worker, service key only (venueplay-game.js:8680)
revoke insert, update, delete, truncate, references, trigger on public.vp_music_games from anon;  -- Worker, service key only (venueplay-game.js:7336)
revoke insert, update, delete, truncate, references, trigger on public.vp_music_plays from anon;  -- Worker, service key only (venueplay-game.js:10098)
revoke insert, update, delete, truncate, references, trigger on public.vp_question_flags from anon;  -- written only inside the SECURITY DEFINER vp_park_flagged (migration 32)
revoke insert, update, delete, truncate, references, trigger on public.vp_question_submissions from anon;  -- Worker, service key only (venueplay-game.js:9666)
revoke insert, update, delete, truncate, references, trigger on public.vp_raffle_entries from anon;  -- no writer in any page or Worker in the repo
revoke insert, update, delete, truncate, references, trigger on public.vp_raffle_games from anon;  -- Worker, service key only (venueplay-game.js:7504)
revoke insert, update, delete, truncate, references, trigger on public.vp_raffle_results from anon;  -- Worker, service key only (venueplay-game.js:7605)
revoke insert, update, delete, truncate, references, trigger on public.vp_session_events from anon;  -- the Worker emits it with the service key (venueplay-game.js:21, :14805)
revoke insert, update, delete, truncate, references, trigger on public.vp_sessions from anon;  -- Worker, service key only (venueplay-game.js:198, venueplay-api-FULL.js:15707)
revoke insert, update, delete, truncate, references, trigger on public.vp_song_flags from anon;  -- Worker, service key only (venueplay-game.js:10015)
revoke insert, update, delete, truncate, references, trigger on public.vp_stripe_events from anon;  -- Worker, service key only (venueplay-api-FULL.js:1163)
revoke insert, update, delete, truncate, references, trigger on public.vp_trivia_answers from anon;  -- Worker, service key only (venueplay-game.js:10456)
revoke insert, update, delete, truncate, references, trigger on public.vp_trivia_games from anon;  -- Worker, service key only (venueplay-game.js:6964)
revoke insert, update, delete, truncate, references, trigger on public.vp_venue_groups from anon;  -- browser writes are HQ only, signed-in token (app/hq.html:4044, :4218, :4277); anon never
revoke insert, update, delete, truncate, references, trigger on public.vp_venue_settings from anon;  -- browser save is the signed-in upsert (app/vp-session.js:626); Worker service key (venueplay-api-FULL.js:2606)
revoke insert, update, delete, truncate, references, trigger on public.vp_venue_signing_keys from anon;  -- Worker, service key only (venueplay-game.js:3278)
revoke insert, update, delete, truncate, references, trigger on public.vp_venue_staff from anon;  -- browser insert is HQ only, signed-in token (app/onboard.html:388); Worker service key (venueplay-api-FULL.js:2635)
revoke insert, update, delete, truncate, references, trigger on public.vp_venues from anon;  -- browser update is HQ only, signed-in token (app/hq.html:4260); Worker service key (venueplay-api-FULL.js:2605)

-- vp_unsubscribes: the unsubscribe page inserts one row with the public key (venueplay/unsubscribe.html:104, policy vp_unsub_insert_anon).
-- INSERT stays. Nothing may update, delete, truncate or add a trigger or reference as the public key.
revoke update, delete, truncate, references, trigger on public.vp_unsubscribes from anon;  -- keeps INSERT

-- THE 3 JOIN VIEWS (fix F4): tidy only, a join view cannot be written through; nothing in any page or Worker writes a v_ view.
revoke insert, update, delete, truncate on public.v_drag_bingo_shows from anon;  -- public show listing, read only
revoke insert, update, delete, truncate on public.v_shows_full from anon;  -- public show listing, read only
revoke insert, update, delete, truncate on public.v_touring_shows from anon;  -- public show listing, read only

-- READ-BACK, inside the transaction: if anything is still writable by the public key (including through a grant to PUBLIC,
-- which has_table_privilege sees and a REVOKE FROM anon does not remove), this raises and the whole file rolls back.
do $post$
declare
  v_tables text[] := array[
    'pp_admin_log',
    'pp_admins',
    'pp_album_requests',
    'pp_games',
    'pp_licences',
    'pp_photos',
    'pp_players',
    'pp_subscribers',
    'venueplay_founding',
    'vp_asked_questions',
    'vp_bingo_games',
    'vp_captures',
    'vp_cards',
    'vp_claims',
    'vp_game_feedback',
    'vp_game_reports',
    'vp_games',
    'vp_gaming_declarations',
    'vp_marketing_optins',
    'vp_members',
    'vp_music_games',
    'vp_music_plays',
    'vp_question_flags',
    'vp_question_submissions',
    'vp_raffle_entries',
    'vp_raffle_games',
    'vp_raffle_results',
    'vp_session_events',
    'vp_sessions',
    'vp_song_flags',
    'vp_stripe_events',
    'vp_trivia_answers',
    'vp_trivia_games',
    'vp_venue_groups',
    'vp_venue_settings',
    'vp_venue_signing_keys',
    'vp_venue_staff',
    'vp_venues'
  ];
  v_views text[] := array[
    'v_drag_bingo_shows',
    'v_shows_full',
    'v_touring_shows'
  ];
  v_left text;
  v_colleft text;
begin
  select string_agg(x.t || ':' || pr.priv, ', ') into v_left
    from unnest(v_tables || v_views || array['vp_unsubscribes']) as x(t)
    cross join unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) as pr(priv)
   where has_table_privilege('anon', 'public.' || x.t, pr.priv)
     and not (x.t = 'vp_unsubscribes' and pr.priv = 'INSERT')
     and not (x.t = any(v_views) and pr.priv in ('REFERENCES', 'TRIGGER'));
  -- column-level too: has_any_column_privilege sees a column grant to anon OR to PUBLIC, which has_table_privilege does not
  select string_agg(x.t || ':' || pr.priv, ', ') into v_colleft
    from unnest(v_tables || v_views || array['vp_unsubscribes']) as x(t)
    cross join unnest(array['INSERT', 'UPDATE']) as pr(priv)
   where has_any_column_privilege('anon', 'public.' || x.t, pr.priv)
     and not (x.t = 'vp_unsubscribes' and pr.priv = 'INSERT');
  if v_colleft is not null then
    raise exception 'READ-BACK FAILED: the public key still holds a column-level right: %. Rolled back. Send this line to main.', v_colleft;
  end if;
  if v_left is not null then
    raise exception 'READ-BACK FAILED: the public key can still do: %. Rolled back. A grant to PUBLIC may be the reason: send this line to main.', v_left;
  end if;
  if not has_table_privilege('anon', 'public.vp_unsubscribes', 'INSERT') then
    raise exception 'READ-BACK FAILED: the public key lost INSERT on vp_unsubscribes, which would break the unsubscribe page. Rolled back.';
  end if;
  raise notice 'READ-BACK ok: the public key can write nothing in this file except INSERT on vp_unsubscribes.';
end
$post$;

commit;

notify pgrst, 'reload schema';

-- WHAT DEAN SEES (last statement): one row per table. Expect write_rights = 'none' on every row except vp_unsubscribes = 'INSERT'.
select c.relname as table_name,
       coalesce(nullif(concat_ws(', ',
         case when has_table_privilege('anon', c.oid, 'INSERT') then 'INSERT' end,
         case when has_table_privilege('anon', c.oid, 'UPDATE') then 'UPDATE' end,
         case when has_table_privilege('anon', c.oid, 'DELETE') then 'DELETE' end,
         case when has_table_privilege('anon', c.oid, 'TRUNCATE') then 'TRUNCATE' end), ''), 'none') as write_rights
  from pg_class c
 where c.relnamespace = 'public'::regnamespace
   and c.relname = any(array[
     'pp_admin_log',
     'pp_admins',
     'pp_album_requests',
     'pp_games',
     'pp_licences',
     'pp_photos',
     'pp_players',
     'pp_subscribers',
     'venueplay_founding',
     'vp_asked_questions',
     'vp_bingo_games',
     'vp_captures',
     'vp_cards',
     'vp_claims',
     'vp_game_feedback',
     'vp_game_reports',
     'vp_games',
     'vp_gaming_declarations',
     'vp_marketing_optins',
     'vp_members',
     'vp_music_games',
     'vp_music_plays',
     'vp_question_flags',
     'vp_question_submissions',
     'vp_raffle_entries',
     'vp_raffle_games',
     'vp_raffle_results',
     'vp_session_events',
     'vp_sessions',
     'vp_song_flags',
     'vp_stripe_events',
     'vp_trivia_answers',
     'vp_trivia_games',
     'vp_venue_groups',
     'vp_venue_settings',
     'vp_venue_signing_keys',
     'vp_venue_staff',
     'vp_venues',
     'vp_unsubscribes',
     'v_drag_bingo_shows',
     'v_shows_full',
     'v_touring_shows'
   ])
 order by (c.relname <> 'vp_unsubscribes'), c.relname;

-- =====================================================================
-- ROLLBACK (one paste puts back exactly what the 21 Nov baseline (RLS-BASELINE.json before this branch) had for the public key.
-- This RE-OPENS the grants only; RLS still refuses every write that has no policy, as it does today. Nothing needs rolling back in any build.)
-- Un-comment and run:
--   begin;
--   grant insert, update, delete, truncate, references, trigger on public.pp_admin_log to anon;
--   grant insert, update, delete, truncate, references, trigger on public.pp_admins to anon;
--   grant insert, update, delete, truncate, references, trigger on public.pp_album_requests to anon;
--   grant insert, update, delete, truncate, references, trigger on public.pp_games to anon;
--   grant insert, update, delete, truncate, references, trigger on public.pp_licences to anon;
--   grant insert, update, delete, truncate, references, trigger on public.pp_photos to anon;
--   grant insert, update, delete, truncate, references, trigger on public.pp_players to anon;
--   grant insert, update, delete, truncate, references, trigger on public.pp_subscribers to anon;
--   grant insert, update, delete, truncate, references, trigger on public.venueplay_founding to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_asked_questions to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_bingo_games to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_captures to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_cards to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_claims to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_game_feedback to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_game_reports to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_games to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_gaming_declarations to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_marketing_optins to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_members to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_music_games to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_music_plays to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_question_flags to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_question_submissions to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_raffle_entries to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_raffle_games to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_raffle_results to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_session_events to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_sessions to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_song_flags to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_stripe_events to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_trivia_answers to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_trivia_games to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_venue_groups to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_venue_settings to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_venue_signing_keys to anon;
--   grant insert, update, delete, truncate, references, trigger on public.vp_venue_staff to anon;
--   grant insert, delete, truncate, references, trigger on public.vp_venues to anon;
--   grant update, delete, truncate, references, trigger on public.vp_unsubscribes to anon;
--   grant insert, update, delete, truncate on public.v_drag_bingo_shows to anon;
--   grant insert, update, delete, truncate on public.v_shows_full to anon;
--   grant insert, update, delete, truncate on public.v_touring_shows to anon;
--   commit;
--   notify pgrst, 'reload schema';
-- BEFORE state of the 21 Nov baseline for these 42 relations: anon held SELECT + every write-type right listed above;
-- vp_venues had no UPDATE; the 3 views had INSERT, UPDATE, DELETE, TRUNCATE (also REFERENCES, TRIGGER, which this file leaves alone).
