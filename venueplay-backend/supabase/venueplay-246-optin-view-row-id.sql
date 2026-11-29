-- =====================================================================
-- Migration 246: the opt-in export view gets a unique row key, so its paged read has a TOTAL order (30 Nov 2026)
-- ---------------------------------------------------------------------
-- WHY. The venue's opt-in download (venueplay-api-FULL.js vpaOptinCsv, optinQ) reads v_vp_player_optins in pages of up to
-- 1000 rows by OFFSET, ordered opted_in_at.desc,email.asc,mobile.asc. The view is a UNION ALL of vp_players and vp_captures
-- with no id column, so two rows with the same opt-in time, email and mobile (the same person as a player and as a capture,
-- or at two venues in one multi-venue download, or two people who gave neither an email nor a mobile) TIE. Postgres may
-- return tied rows in a different order on each page's query, so at a page boundary one can be REPEATED and the other
-- SKIPPED. Found by the independent review of final4 (builds/review-localhalf-final4-30nov.md section 2). Pre-existing, narrow.
--
-- WHAT IT DOES. Re-creates the view with the SAME eight columns, same names, same order, same types, same two halves and the
-- same WHERE clauses as migration 229, and appends TWO columns at the END:
--   src      text  'player' for the vp_players half, 'capture' for the vp_captures half
--   row_id   uuid  that half's own primary key (vp_players.id, vp_captures.id)
-- (src, row_id) is unique over the whole view: each half yields one row per source row (the player half joins vp_sessions on
-- its primary key, so it cannot fan out) and the two halves are told apart by src. The Worker's order becomes
-- opted_in_at.desc,email.asc,mobile.asc,src.asc,row_id.asc: a strict total order, so offset paging can neither repeat nor skip.
-- NO NEW PERSONAL DATA: two row ids and a word. The view stays Worker-only (service role), checked below.
--
-- WHY create or replace IS SAFE HERE. Postgres lets CREATE OR REPLACE VIEW add columns at the end when every existing column
-- keeps its name, type and position; this file's first eight select items are migration 229's, character for character.
-- What it keeps: the view's grants (the ACL is not touched by a replace), its owner, its comment (migration 58). What a replace
-- does NOT keep is the view's WITH (...) options: they are replaced by the (empty) list given here. Migrations 19, 58 and 229
-- never set any (no security_invoker, no security_barrier on this view), so the guard below REFUSES if the live view has any,
-- rather than silently dropping one. No other view or function depends on this view (grep of the repo, 30 Nov).
--
-- ORDER. Run this BEFORE the billing Worker (venueplay-api-FULL.js) that orders by src and row_id is deployed. Until it runs, that
-- Worker's opt-in download is REFUSED by the database ("column does not exist") and the venue sees an error, never a short list.
-- The old Worker keeps working after this runs (it never names the new columns): rollback-safe.
-- Needs migration 229 (date_of_birth) live first: the guard REFUSES if the view does not have 229's eight columns.
--
-- NUMBER 246. 244 is row 581 (help ticket junk); 243 is held for the staff-join spec; 245 is named "at the earliest" by the 915
-- unique-index proposal (builds/migration-915-unique-index-28nov), so it is left to that. No ref has a 245..249 file (checked
-- 30 Nov 2026 over every local and remote branch and worktree).
-- WRITTEN, NOT RUN: not run on TEST, not run on LIVE. The file as committed carries the VP-STAGING-GUARD block, which REFUSES on
-- the live project: the live run is the statements between the guard's END marker and the end of the file. TEST first, twice.
-- After it runs on LIVE: python3 venueplay-backend/tools/dump-rls-baseline.py (one view changed) and the COLUMNS dump for
-- COLUMNS-BASELINE.json (v_vp_player_optins gains src, row_id).
-- ROLLBACK (only after the Worker that orders by src,row_id has been rolled back first): re-run migration 229's
--   create or replace view block is NOT enough (a replace cannot drop columns); instead, in one transaction:
--   begin; drop view public.v_vp_player_optins; <migration 229's create view statement>; revoke all on public.v_vp_player_optins
--   from anon, authenticated; <migration 58's comment on view statement>; commit;
-- =====================================================================
-- live-probe: v_vp_player_optins?select=src,row_id&limit=1

-- rollback-safe: an older Worker keeps working after this runs (it never names the new columns).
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

-- ONE block: the checks, the replace and the after-check run as one statement, so a refusal anywhere changes nothing.
do $m246$
declare cols text; opts text[]; kp text; kc text;
begin
  select string_agg(a.attname, ',' order by a.attnum) into cols
    from pg_attribute a where a.attrelid = to_regclass('public.v_vp_player_optins') and a.attnum > 0 and not a.attisdropped;
  if cols is null or cols not in ('venue_id,first_name,last_name,email,mobile,postcode,opted_in_at,date_of_birth',
                                  'venue_id,first_name,last_name,email,mobile,postcode,opted_in_at,date_of_birth,src,row_id') then
    raise exception 'REFUSED: v_vp_player_optins does not have the columns this file expects (%). Run migration 229 first. Nothing was changed.', cols;
  end if;
  select c.reloptions into opts from pg_class c where c.oid = 'public.v_vp_player_optins'::regclass;
  if opts is not null then
    raise exception 'REFUSED: v_vp_player_optins has view options (%) that a replace would drop. Add them to this file first. Nothing was changed.', opts;
  end if;
  select format_type(atttypid, atttypmod) into kp from pg_attribute where attrelid = 'public.vp_players'::regclass and attname = 'id' and not attisdropped;
  select format_type(atttypid, atttypmod) into kc from pg_attribute where attrelid = 'public.vp_captures'::regclass and attname = 'id' and not attisdropped;
  if kp is distinct from 'uuid' or kc is distinct from 'uuid' then
    raise exception 'REFUSED: vp_players.id is % and vp_captures.id is %; this file expects uuid for both. Nothing was changed.', kp, kc;
  end if;
  if not exists (select 1 from pg_index where indrelid = 'public.vp_players'::regclass and indisunique
                   and indkey::text = (select attnum::text from pg_attribute where attrelid = 'public.vp_players'::regclass and attname = 'id'))
     or not exists (select 1 from pg_index where indrelid = 'public.vp_captures'::regclass and indisunique
                   and indkey::text = (select attnum::text from pg_attribute where attrelid = 'public.vp_captures'::regclass and attname = 'id')) then
    raise exception 'REFUSED: vp_players.id or vp_captures.id is not unique, so (src, row_id) would not be a unique key. Nothing was changed.';
  end if;

  -- The view of migration 229, unchanged, with src and row_id appended LAST in both halves.
  execute $view$
create or replace view public.v_vp_player_optins as
select
  s.venue_id            as venue_id,
  p.first_name          as first_name,
  p.last_name           as last_name,
  p.email               as email,
  p.mobile              as mobile,
  p.postcode            as postcode,
  p.marketing_optin_at  as opted_in_at,
  p.date_of_birth       as date_of_birth,
  'player'::text        as src,
  p.id                  as row_id
from vp_players p
join vp_sessions s on s.id = p.session_id
where p.marketing_optin = true

union all

select
  c.venue_id            as venue_id,
  c.first_name          as first_name,
  c.last_name           as last_name,
  c.email               as email,
  c.mobile              as mobile,
  c.postcode            as postcode,
  c.marketing_optin_at  as opted_in_at,
  c.date_of_birth       as date_of_birth,
  'capture'::text       as src,
  c.id                  as row_id
from vp_captures c
where c.marketing_optin = true
  and c.during_game is distinct from false
$view$;

  if has_table_privilege('anon', 'public.v_vp_player_optins', 'select') or has_table_privilege('authenticated', 'public.v_vp_player_optins', 'select') then
    raise exception 'REFUSED: a browser role can read v_vp_player_optins. Nothing was changed.';
  end if;
end
$m246$;

-- Read back (read-only, counts and column names only, never a row):
select
  (select string_agg(column_name::text, ',' order by ordinal_position) from information_schema.columns
    where table_schema = 'public' and table_name = 'v_vp_player_optins')                           as view_columns,
  (select count(*) from public.v_vp_player_optins)                                                as view_rows,
  (select count(*) from (select distinct src, row_id from public.v_vp_player_optins) k)           as distinct_keys,
  (select count(*) from public.v_vp_player_optins where src is null or row_id is null)            as null_keys,
  has_table_privilege('anon', 'public.v_vp_player_optins', 'select')                              as anon_can_read,
  has_table_privilege('authenticated', 'public.v_vp_player_optins', 'select')                     as authenticated_can_read,
  (select reloptions is null from pg_class where oid = 'public.v_vp_player_optins'::regclass)     as no_view_options;
-- expects: view_columns = venue_id,first_name,last_name,email,mobile,postcode,opted_in_at,date_of_birth,src,row_id;
--          distinct_keys = view_rows; null_keys = 0; anon_can_read = false; authenticated_can_read = false; no_view_options = true
