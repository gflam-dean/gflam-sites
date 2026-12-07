-- =====================================================================
-- venueplay 253: DELETE A PLAYER ON REQUEST, THEIR PROFILE AND THEIR NAME ON EVERY VENUE LIST, IN ONE STEP
-- (Jobs sheet row 624; Dean said YES 27 Nov 2026, INBOX 923: "player-profile delete tool + blank from venue lists")
-- ---------------------------------------------------------------------
-- The privacy page (venueplay/privacy.html section 9 and 2) promises: "with the mobile number on it ... we will delete
-- it", "we will remove their details from that venue's list", "Coming off a venue's list and deleting a player profile
-- are separate: ask for both and we will do both", raffle entry details "are deleted on request", and Coaster Trivia
-- "a player can ask us to delete their details at any time". This makes all of them one HQ step.
--
-- WRITTEN, NOT RUN. Not on TEST, not on live. Branch queue/row624-player-delete-5dec (7 Dec: queue/row624-delete-optins-7dec). SUPERSEDES migration 216
-- (venueplay-216-delete-player-profile.sql on feature/delete-player-profile-hq-screen-sun29, never run anywhere and
-- not carried): the same audit table, now also blanking the venue copies. Run order: builds/row-624-5dec.md.
-- The TEST copy (with the VP-STAGING-GUARD block) and the LIVE copy are in builds/row-624-5dec/.
--
-- ONE MOBILE (+614xxxxxxxx). A venue row matches when its digits are that mobile in an Australian shape (412345678,
-- 0412345678, 61412345678, 610412345678, 0061412345678, 001161412345678: spaces and + ignored), stricter than HQ's Find (the last nine digits, which also
-- matches an overseas number ending the same, review S3), plus every venue row the profile itself made (known_id, 215).
--   DELETED   vp_known_players (202)        the profile: names, email, mobile, postcode, notice, shared, key hash
--             vp_player_consents (202)      its consent rows (known_id)
--             vp_number_changes (215)       its "Not my number" rows, and any request TO this number
--             vp_coaster_contacts (198)     venueplay's own Coaster Trivia first name + mobile
--             vp_marketing_optins           the old opt-in list (Dean 7 Dec 2026: "Delete them too"): her rows go, name,
--                                           email and mobile with them. A row is hers when its mobile is her mobile in an
--                                           Australian shape (au_rule, the same exact match as the venue lists) OR its
--                                           player_id is one of her player rows or her profile. NEVER on email alone: two
--                                           people can share one email, so a row that matches her email only is KEPT and
--                                           counted ('old_optins_shared') for HQ to check by hand.
--             vp_purchase_raffle_entrants   in a raffle that is DRAWN or ARCHIVED only (115). Name, phone are NOT NULL
--                                           with a +614 check, so the row cannot be blanked: it goes (its entries go
--                                           with it, cascade; a draw keeps its row, entrant_id becomes null)
--   BLANKED   vp_players                    names, email, mobile, postcode, opt-in, device and ip fields, date of birth,
--             (row KEPT)                    member and profile links; display_name becomes 'Player'. The row stays:
--                                           the night's head count is a billing record and the scores stay as "Player"
--                                           on every leaderboard (the same fields the 90-day sweep blanks)
--             vp_captures (row KEPT)        the venue's sign-up list: the same blank as HQ's Remove a player (live)
--             vp_coaster_plays              first name becomes 'Player' (points kept) for the plays their contact made
--   KEPT, COUNTED, NAMED IN THE ANSWER (decisions for Dean, builds/row-624-5dec.md):
--             a raffle that is still OPEN   the venue cannot close it early: deleting an entrant mid-raffle changes
--                                           who can win. Run the delete again after it is drawn
--             raffle and members draw winner names (winner_name, phone_last3): the record of a prize (lawyer question)
--             the club's own members list (vp_members, 200): the club's file; ask the club
--             vp_help_tickets               the ticket that carried the request (our record of it)
--   NEVER TOUCHED: game records with no contact detail (answers, scores, tickets), billing, the venues' downloaded files
--   (the Worker emails each venue that downloaded a list since the player opted in, as Remove a player does).
--
-- RUNNING THIS FILE DELETES NOTHING: it only creates the table and the functions. Each delete happens later, one player
-- at a time, from HQ, and only after a look (vp_player_delete_preview = the dry run: counts only, writes nothing) whose
-- fingerprint binds the delete to exactly the rows the look counted. A DELETE CANNOT BE UNDONE: there is no rollback for
-- a player once deleted, and no copy of their details is kept on purpose (a copy would break the promise).
--
-- WHAT IT ADDS (additive only: one table, three functions; nothing existing is altered or dropped)
--   vp_profile_deletions         one row per delete: when, a REASON CODE (never free text), the HQ login, the counts.
--                                NO phone, NO hash of the phone, NO name, NO email, NO venue: nothing that finds them.
--   vp_player_delete_scan(m)     internal: every row id that holds the number, and a FINGERPRINT (md5 of those ids,
--                                ids only, never a value). No grant: only the two functions below call it.
--   vp_player_delete_preview(m)  READ ONLY: counts, per venue, what is kept and why, the fingerprint, and whether the
--                                player is in a game that is on now. Writes nothing.
--   vp_player_delete(m, reason, fingerprint, actor, label)
--                                THE DELETE, in ONE transaction: refuses (nothing written) a bad number, a bad reason,
--                                no fingerprint, a player in a game that is on now, or a fingerprint that no longer
--                                matches (something changed since the preview). Then blanks, deletes, READS BACK inside
--                                the transaction (anything left raises, and the raise undoes every step), and writes the
--                                audit row in the same transaction. A second call finds nothing and writes a zero line.
--
-- PRIVACY. The table: RLS on, no policies, all revoked from public, anon, authenticated. The functions: security
-- definer, pinned search_path; preview and delete EXECUTE for service_role only; scan for nobody. The API Worker's
-- owner-only POST /admin/player-delete is the only caller. RLS-BASELINE.json: dump after it runs on live.
--
-- ORDER: run BEFORE the API Worker that calls it (before it runs, the route answers "not set up yet", nothing changed).
-- Safe to run twice. Rollback (after the Worker is rolled back):
--   drop function if exists public.vp_player_delete(text, text, text, uuid, text);
--   drop function if exists public.vp_player_delete_preview(text);
--   drop function if exists public.vp_player_delete_scan(text);
--   (keep vp_profile_deletions: it is the record that deletes were done. A rollback cannot bring a player back.)
-- =====================================================================
-- rollback-safe: an older build keeps working after this runs. It only adds one table and three functions that no older build calls; nothing an older build reads or writes is changed or dropped.
-- ONE TRANSACTION (7 Dec): all of it lands or none of it does. Safe to run twice (if not exists / create or replace).

begin;

create table if not exists public.vp_profile_deletions (
  id                uuid primary key default gen_random_uuid(),
  created_at        timestamptz not null default now(),
  reason            text not null check (reason in ('player_request', 'carer_request', 'legal_request', 'test')),
  actor_admin       uuid,
  actor_label       text check (actor_label is null or char_length(actor_label) <= 80),
  profiles          int not null default 0 check (profiles >= 0),
  consents          int not null default 0 check (consents >= 0),
  number_changes    int not null default 0 check (number_changes >= 0),
  coaster_contacts  int not null default 0 check (coaster_contacts >= 0),
  venues_keeping    int not null default 0 check (venues_keeping >= 0)
);
-- 253's own columns (also added when an earlier 216 table exists on TEST).
alter table public.vp_profile_deletions add column if not exists players_blanked          int not null default 0;
alter table public.vp_profile_deletions add column if not exists signups_blanked          int not null default 0;
alter table public.vp_profile_deletions add column if not exists raffle_entrants_deleted  int not null default 0;
alter table public.vp_profile_deletions add column if not exists coaster_plays_blanked    int not null default 0;
alter table public.vp_profile_deletions add column if not exists venues_touched           int not null default 0;
alter table public.vp_profile_deletions add column if not exists raffles_open_kept        int not null default 0;
alter table public.vp_profile_deletions add column if not exists members_kept             int not null default 0;
alter table public.vp_profile_deletions add column if not exists winner_names_kept        int not null default 0;
alter table public.vp_profile_deletions add column if not exists optins_deleted           int not null default 0;   -- 7 Dec
alter table public.vp_profile_deletions add column if not exists optins_shared_kept       int not null default 0;   -- 7 Dec
create index if not exists vp_profile_deletions_at_idx on public.vp_profile_deletions (created_at desc);

alter table public.vp_profile_deletions enable row level security;
revoke all on public.vp_profile_deletions from public, anon, authenticated;

comment on table public.vp_profile_deletions is
  'One line per player delete (privacy page section 9): when, reason code, who ran it, counts. Never the phone, a hash of it, a name, an email or a venue. Service role only. Migrations 216/253.';

-- ---------------------------------------------------------------------
-- SCAN (internal). p_mobile is checked by the callers. Returns ids only, never a value.
-- ---------------------------------------------------------------------
create or replace function public.vp_player_delete_scan(p_mobile text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  tail      text := substr(p_mobile, 4);                 -- '+61412345678' -> '412345678'
  k_ids     uuid[] := '{}';
  con_ids   uuid[] := '{}';
  chg_ids   uuid[] := '{}';
  cc_ids    uuid[] := '{}';
  cp_ids    uuid[] := '{}';
  pl_ids    uuid[] := '{}';
  cap_ids   uuid[] := '{}';
  re_ids    uuid[] := '{}';
  all_re    uuid[] := '{}';
  mem_ids   uuid[] := '{}';
  opt_ids   text[] := '{}';                               -- vp_marketing_optins ids, as text (no repo migration names the type)
  own_ids   text[] := '{}';
  her_mail  text[] := '{}';
  n_shared  int := 0;
  n_play    int := 0;
  n_open    int := 0;
  n_rwin    int := 0;
  n_mwin    int := 0;
  pl_known  boolean;
  cap_known boolean;
  venues    jsonb := '[]'::jsonb;
  fp        text;
  digits    constant text := $q$regexp_replace(coalesce(%1$s.mobile, ''), '\D', '', 'g')$q$;
  -- An Australian mobile only, in the shapes it is stored in: 412345678, 0412345678, 61412345678, 610412345678, and dialled
  -- from overseas 0061412345678 or 001161412345678 (re-check SHOULD 1) (review S3:
  -- "the last nine digits" also matched +1 541 234 5678, another person).
  au_rule   constant text := $q$(%1$s in ($1, '0' || $1, '61' || $1, '610' || $1, '0061' || $1, '001161' || $1))$q$;
  match_p   text;
  match_c   text;
begin
  pl_known  := exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'vp_players'  and column_name = 'known_id');
  cap_known := exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'vp_captures' and column_name = 'known_id');

  select coalesce(array_agg(id order by id), '{}') into k_ids from public.vp_known_players where mobile = p_mobile;
  select coalesce(array_agg(id order by id), '{}') into con_ids from public.vp_player_consents where known_id = any(k_ids);
  if to_regclass('public.vp_number_changes') is not null then                                      -- 215
    execute 'select coalesce(array_agg(id order by id), ''{}'') from public.vp_number_changes where known_id = any($1) or new_mobile = $2'
      into chg_ids using k_ids, p_mobile;
  end if;
  if to_regclass('public.vp_coaster_contacts') is not null then                                    -- 198
    execute 'select coalesce(array_agg(id order by id), ''{}'') from public.vp_coaster_contacts where mobile = $1' into cc_ids using p_mobile;
    execute 'select coalesce(array_agg(p.id order by p.id), ''{}'') from public.vp_coaster_plays p
              where p.id in (select c.play_id from public.vp_coaster_contacts c where c.id = any($1) and c.play_id is not null)
                and p.first_name <> ''Player''' into cp_ids using cc_ids;
  end if;

  -- The venue lists: the mobile in an Australian shape (au_rule), or made by the profile.
  match_p := format(au_rule, format(digits, 'p'));
  match_c := format(au_rule, format(digits, 'c'));
  execute 'select coalesce(array_agg(p.id order by p.id), ''{}'') from public.vp_players p where ' || match_p
          || case when pl_known then ' or p.known_id = any($2)' else '' end
    into pl_ids using tail, k_ids;
  execute 'select coalesce(array_agg(c.id order by c.id), ''{}'') from public.vp_captures c where ' || match_c
          || case when cap_known then ' or c.known_id = any($2)' else '' end
    into cap_ids using tail, k_ids;

  -- A game on now (lobby, running or paused, and begun in the last 12 hours: an older one is a game left open).
  select count(*) into n_play
    from public.vp_players p join public.vp_sessions s on s.id = p.session_id
   where p.id = any(pl_ids) and s.status in ('lobby', 'running', 'paused')
     and coalesce(s.started_at, s.opened_at, s.created_at) > now() - interval '12 hours';

  -- Purchase raffles (115): closed ones are deleted, open ones kept and counted.
  select coalesce(array_agg(e.id order by e.id), '{}') into all_re from public.vp_purchase_raffle_entrants e where e.phone = p_mobile;
  select coalesce(array_agg(e.id order by e.id), '{}') into re_ids
    from public.vp_purchase_raffle_entrants e join public.vp_purchase_raffles r on r.id = e.raffle_id
   where e.id = any(all_re) and r.status in ('drawn', 'archived');
  n_open := coalesce(array_length(all_re, 1), 0) - coalesce(array_length(re_ids, 1), 0);
  select count(*) into n_rwin from public.vp_purchase_raffle_draws d where d.entrant_id = any(all_re) and d.winner_name is not null;

  -- The club's own members list (200 adds mobile): kept, counted. Its draw winner names: kept, counted.
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'vp_members' and column_name = 'mobile') then
    execute 'select coalesce(array_agg(id order by id), ''{}'') from public.vp_members where mobile = $1' into mem_ids using p_mobile;
    select count(*) into n_mwin from public.vp_member_draw_results r where r.member_id = any(mem_ids) and r.winner_name is not null;
  end if;

  -- The old opt-in list (Dean 7 Dec 2026: "Delete them too"). Hers: her mobile in an Australian shape (au_rule), or a
  -- player_id that is one of her player rows or her profile (uuids: no other person's row can carry one). NEVER on email
  -- alone (two people can share one): a row that matches only her email is counted in n_shared and kept.
  if to_regclass('public.vp_marketing_optins') is not null then
    own_ids := array(select x::text from unnest(pl_ids || k_ids) x);
    execute 'select coalesce(array_agg(o.id::text order by o.id::text), ''{}'') from public.vp_marketing_optins o where '
            || case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'vp_marketing_optins' and column_name = 'mobile')
                    then format(au_rule, format(digits, 'o')) else 'false' end
            || case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'vp_marketing_optins' and column_name = 'player_id')
                    then ' or o.player_id::text = any($2)' else '' end
      into opt_ids using tail, own_ids;
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'vp_marketing_optins' and column_name = 'email') then
      her_mail := array(select distinct lower(btrim(z.e)) from (
                    select kp.email as e from public.vp_known_players kp where kp.id = any(k_ids)
                    union all select p.email from public.vp_players p where p.id = any(pl_ids)
                    union all select c.email from public.vp_captures c where c.id = any(cap_ids)) z
                   where coalesce(btrim(z.e), '') <> '');
      execute 'select count(*) from public.vp_marketing_optins o where not (o.id::text = any($1)) and lower(btrim(o.email)) = any($2)'
        into n_shared using opt_ids, her_mail;
    end if;
  end if;

  -- Per venue: what is blanked or deleted there, and what is kept there. Venue id, name and whole numbers only.
  select coalesce(jsonb_agg(jsonb_build_object('venue_id', v.id, 'venue', coalesce(v.name, ''), 'players', x.p, 'signups', x.c,
                                               'raffles', x.r, 'raffles_open', x.ro, 'members', x.m) order by v.name, v.id), '[]'::jsonb)
    into venues
    from (select u.venue_id, sum(u.p)::int as p, sum(u.c)::int as c, sum(u.r)::int as r, sum(u.ro)::int as ro, sum(u.m)::int as m
            from (select s.venue_id, count(*) as p, 0 as c, 0 as r, 0 as ro, 0 as m
                    from public.vp_players p join public.vp_sessions s on s.id = p.session_id where p.id = any(pl_ids) group by s.venue_id
                  union all
                  select c.venue_id, 0, count(*), 0, 0, 0 from public.vp_captures c where c.id = any(cap_ids) group by c.venue_id
                  union all
                  select e.venue_id, 0, 0, count(*), 0, 0 from public.vp_purchase_raffle_entrants e where e.id = any(re_ids) group by e.venue_id
                  union all
                  select e.venue_id, 0, 0, 0, count(*), 0 from public.vp_purchase_raffle_entrants e
                   where e.id = any(all_re) and not (e.id = any(re_ids)) group by e.venue_id
                  union all
                  select ro.venue_id, 0, 0, 0, 0, count(*) from public.vp_members m join public.vp_member_rosters ro on ro.id = m.roster_id
                   where m.id = any(mem_ids) group by ro.venue_id) u
           where u.venue_id is not null
           group by u.venue_id) x
    join public.vp_venues v on v.id = x.venue_id;

  -- THE FINGERPRINT: every id this would change, in a fixed order. Ids only.
  select md5(coalesce(string_agg(t, ',' order by t), '')) into fp
    from (select 'k' || unnest(k_ids)::text as t union all select 'n' || unnest(con_ids)::text union all select 'h' || unnest(chg_ids)::text
          union all select 'x' || unnest(cc_ids)::text union all select 'y' || unnest(cp_ids)::text union all select 'p' || unnest(pl_ids)::text
          union all select 'c' || unnest(cap_ids)::text union all select 'r' || unnest(re_ids)::text
          union all select 'o' || unnest(opt_ids)) z;

  return jsonb_build_object('known', to_jsonb(k_ids), 'consents', to_jsonb(con_ids), 'changes', to_jsonb(chg_ids),
    'contacts', to_jsonb(cc_ids), 'plays', to_jsonb(cp_ids), 'players', to_jsonb(pl_ids), 'captures', to_jsonb(cap_ids),
    'raffle_closed', to_jsonb(re_ids), 'in_play', n_play, 'raffles_open', n_open, 'members', coalesce(array_length(mem_ids, 1), 0),
    'winner_names', n_rwin + n_mwin, 'optins', to_jsonb(opt_ids), 'old_optins_shared', n_shared, 'venues', venues, 'fingerprint', fp);
end
$fn$;

revoke all on function public.vp_player_delete_scan(text) from public, anon, authenticated, service_role;

-- A count of one id list in the scan.
create or replace function public.vp_player_delete_n(sc jsonb, k text)
returns int language sql immutable set search_path = public, pg_temp
as $fn$ select coalesce(jsonb_array_length(sc -> k), 0) $fn$;
revoke all on function public.vp_player_delete_n(jsonb, text) from public, anon, authenticated, service_role;

-- The answer both functions give: counts, kept, venues, fingerprint. Never an id list.
create or replace function public.vp_player_delete_counts(sc jsonb)
returns jsonb language sql immutable set search_path = public, pg_temp
as $fn$
  select jsonb_build_object(
    'profiles', public.vp_player_delete_n(sc, 'known'), 'consents', public.vp_player_delete_n(sc, 'consents'),
    'number_changes', public.vp_player_delete_n(sc, 'changes'), 'coaster_contacts', public.vp_player_delete_n(sc, 'contacts'),
    'coaster_plays', public.vp_player_delete_n(sc, 'plays'), 'players', public.vp_player_delete_n(sc, 'players'),
    'signups', public.vp_player_delete_n(sc, 'captures'), 'raffle_entrants', public.vp_player_delete_n(sc, 'raffle_closed'),
    'in_play', coalesce((sc ->> 'in_play')::int, 0), 'raffles_open', coalesce((sc ->> 'raffles_open')::int, 0),
    'members', coalesce((sc ->> 'members')::int, 0), 'winner_names', coalesce((sc ->> 'winner_names')::int, 0),
    'old_optins', public.vp_player_delete_n(sc, 'optins'), 'old_optins_shared', coalesce((sc ->> 'old_optins_shared')::int, 0), 'venues', coalesce(sc -> 'venues', '[]'::jsonb),
    'fingerprint', sc ->> 'fingerprint')
$fn$;
revoke all on function public.vp_player_delete_counts(jsonb) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- PREVIEW (read only)
-- ---------------------------------------------------------------------
create or replace function public.vp_player_delete_preview(p_mobile text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if p_mobile is null or p_mobile !~ '^\+614[0-9]{8}$' then
    return jsonb_build_object('ok', false, 'why', 'bad_mobile');
  end if;
  return jsonb_build_object('ok', true) || public.vp_player_delete_counts(public.vp_player_delete_scan(p_mobile));
end
$fn$;

revoke all on function public.vp_player_delete_preview(text) from public, anon, authenticated;
grant execute on function public.vp_player_delete_preview(text) to service_role;

-- ---------------------------------------------------------------------
-- THE DELETE (one transaction)
-- ---------------------------------------------------------------------
create or replace function public.vp_player_delete(p_mobile text, p_reason text, p_fingerprint text,
                                                   p_actor_admin uuid default null, p_actor_label text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  sc      jsonb;
  back    jsonb;
  ids     uuid[];
  tids    text[];
  setp    text;
  setc    text;
  cnt     jsonb;
  n_venue int;
  n_keep  int;
  audit   uuid;
  left_n  int;
begin
  if p_mobile is null or p_mobile !~ '^\+614[0-9]{8}$' then
    return jsonb_build_object('ok', false, 'why', 'bad_mobile');
  end if;
  if p_reason is null or p_reason not in ('player_request', 'carer_request', 'legal_request', 'test') then
    return jsonb_build_object('ok', false, 'why', 'bad_reason');
  end if;
  if p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{32}$' then
    return jsonb_build_object('ok', false, 'why', 'no_preview');
  end if;

  -- Two deletes of one number wait for each other.
  perform pg_advisory_xact_lock(hashtextextended('vp_player_delete:' || p_mobile, 0));
  sc := public.vp_player_delete_scan(p_mobile);
  if coalesce((sc ->> 'in_play')::int, 0) > 0 then
    return jsonb_build_object('ok', false, 'why', 'in_play');
  end if;
  if sc ->> 'fingerprint' <> p_fingerprint then
    return jsonb_build_object('ok', false, 'why', 'changed');
  end if;
  cnt := public.vp_player_delete_counts(sc);

  -- 1. THE VENUE LISTS. Rows kept, every personal field blanked (only the columns this database has).
  select string_agg(format('%I = %s', c.column_name, case c.column_name when 'display_name' then '''Player'''
                                                                         when 'marketing_optin' then 'false' else 'null' end), ', ')
    into setp
    from information_schema.columns c
   where c.table_schema = 'public' and c.table_name = 'vp_players'
     and c.column_name in ('first_name', 'last_name', 'email', 'mobile', 'postcode', 'marketing_optin', 'marketing_optin_at', 'display_name',
                           'ip_hash', 'device_id', 'device_hint', 'date_of_birth', 'member_id', 'known_id');
  select string_agg(format('%I = %s', c.column_name, case c.column_name when 'marketing_optin' then 'false' else 'null' end), ', ')
    into setc
    from information_schema.columns c
   where c.table_schema = 'public' and c.table_name = 'vp_captures'
     and c.column_name in ('first_name', 'last_name', 'email', 'mobile', 'postcode', 'marketing_optin', 'marketing_optin_at',
                           'source_ip_hash', 'date_of_birth', 'member_id', 'known_id');
  ids := array(select jsonb_array_elements_text(sc -> 'players')::uuid);
  if coalesce(array_length(ids, 1), 0) > 0 then
    execute 'update public.vp_players set ' || setp || ' where id = any($1)' using ids;
  end if;
  ids := array(select jsonb_array_elements_text(sc -> 'captures')::uuid);
  if coalesce(array_length(ids, 1), 0) > 0 then
    execute 'update public.vp_captures set ' || setc || ' where id = any($1)' using ids;
  end if;
  ids := array(select jsonb_array_elements_text(sc -> 'raffle_closed')::uuid);
  delete from public.vp_purchase_raffle_entrants where id = any(ids);

  -- 1b. THE OLD OPT-IN LIST (Dean 7 Dec 2026: "Delete them too"): her rows deleted, the exact ids the look counted.
  tids := array(select jsonb_array_elements_text(sc -> 'optins'));
  if coalesce(array_length(tids, 1), 0) > 0 then
    execute 'delete from public.vp_marketing_optins where id::text = any($1)' using tids;
  end if;

  -- 2. COASTER TRIVIA: the name on the plays first (the contact's link goes null when it is deleted), then the contact.
  ids := array(select jsonb_array_elements_text(sc -> 'plays')::uuid);
  if coalesce(array_length(ids, 1), 0) > 0 then
    execute 'update public.vp_coaster_plays set first_name = ''Player'' where id = any($1)' using ids;
  end if;
  ids := array(select jsonb_array_elements_text(sc -> 'contacts')::uuid);
  if coalesce(array_length(ids, 1), 0) > 0 then
    execute 'delete from public.vp_coaster_contacts where id = any($1)' using ids;
  end if;

  -- 3. THE PROFILE, last.
  ids := array(select jsonb_array_elements_text(sc -> 'changes')::uuid);
  if coalesce(array_length(ids, 1), 0) > 0 then
    execute 'delete from public.vp_number_changes where id = any($1)' using ids;
  end if;
  ids := array(select jsonb_array_elements_text(sc -> 'consents')::uuid);
  delete from public.vp_player_consents where id = any(ids);
  ids := array(select jsonb_array_elements_text(sc -> 'known')::uuid);
  delete from public.vp_known_players where id = any(ids);

  -- 4. READ BACK, inside the transaction. Anything still holding the number undoes every step above.
  back := public.vp_player_delete_scan(p_mobile);
  left_n := public.vp_player_delete_n(back, 'known') + public.vp_player_delete_n(back, 'consents') + public.vp_player_delete_n(back, 'changes')
          + public.vp_player_delete_n(back, 'contacts') + public.vp_player_delete_n(back, 'plays') + public.vp_player_delete_n(back, 'players')
          + public.vp_player_delete_n(back, 'captures') + public.vp_player_delete_n(back, 'raffle_closed')
          + public.vp_player_delete_n(back, 'optins');
  if left_n > 0 then
    raise exception 'VP_PLAYER_DELETE_READBACK: % row(s) still hold the number after the delete, so nothing was changed.', left_n;
  end if;

  -- 5. THE RECORD, in the same transaction. Counts only.
  n_venue := jsonb_array_length(cnt -> 'venues');
  select count(*) into n_keep from jsonb_array_elements(cnt -> 'venues') v
   where coalesce((v ->> 'raffles_open')::int, 0) + coalesce((v ->> 'members')::int, 0) > 0;
  insert into public.vp_profile_deletions (reason, actor_admin, actor_label, profiles, consents, number_changes, coaster_contacts, venues_keeping,
                                           players_blanked, signups_blanked, raffle_entrants_deleted, coaster_plays_blanked, venues_touched,
                                           raffles_open_kept, members_kept, winner_names_kept, optins_deleted, optins_shared_kept)
  values (p_reason, p_actor_admin, left(p_actor_label, 80), (cnt ->> 'profiles')::int, (cnt ->> 'consents')::int, (cnt ->> 'number_changes')::int,
          (cnt ->> 'coaster_contacts')::int, n_keep, (cnt ->> 'players')::int, (cnt ->> 'signups')::int, (cnt ->> 'raffle_entrants')::int,
          (cnt ->> 'coaster_plays')::int, n_venue, (cnt ->> 'raffles_open')::int, (cnt ->> 'members')::int, (cnt ->> 'winner_names')::int,
          (cnt ->> 'old_optins')::int, (cnt ->> 'old_optins_shared')::int)
  returning id into audit;

  return jsonb_build_object('ok', true, 'id', audit) || (cnt - 'fingerprint');
end
$fn$;

revoke all on function public.vp_player_delete(text, text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.vp_player_delete(text, text, text, uuid, text) to service_role;

comment on function public.vp_player_delete(text, text, text, uuid, text) is
  'Delete a player on request by mobile (+614xxxxxxxx): the venueplay profile, its consents, number changes and Coaster contacts deleted; every venue player and sign-up row blanked (row kept, name Player); her rows on the old opt-in list (vp_marketing_optins) deleted (mobile or player link, never email alone); closed purchase raffle entrants deleted; open raffles, members lists and winner names kept and counted. One transaction, read back inside it, a vp_profile_deletions line with counts only. Needs the fingerprint from vp_player_delete_preview. Service role only. Migration 253.';
comment on function public.vp_player_delete_preview(text) is
  'Read only: what vp_player_delete would change for one mobile, per venue, what is kept, and the fingerprint to confirm with. Service role only. Migration 253.';

commit;
