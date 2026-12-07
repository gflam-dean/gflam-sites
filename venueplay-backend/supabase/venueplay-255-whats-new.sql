-- =====================================================================
-- Migration 255: WHAT'S NEW, BY GAME: THE WORDS DEAN APPROVES IN HQ (7 Dec 2026; Jobs rows 286 + 343;
-- INBOX 137, 177, 180; branch queue/main-286-343-7dec)
-- ---------------------------------------------------------------------
-- WHY. New game features ship switched off and say nothing. Dean (INBOX 177.3, 180): an HQ page where he sees the
-- What's new items grouped by game, edits the words and taps Approve, with no code change or release needed. An
-- approved item shows ONCE in a pop-up at each host's next sign-in on the console (never mid-game, never to a venue
-- already using it, at most one pop-up a week per login) and straight away in the account's What's new list.
--
-- WHAT. One new table. Nothing existing is changed: no column, row, policy or grant on any other table.
--   vp_whats_new: one row per item. id is the item's name from vwnCatalogue() in the billing Worker (the builders' list of
--   new things, with the draft words and how we tell a venue already uses it); this row holds Dean's own words for it
--   (title, body), the game it belongs to, and approved_at: null = not approved (no venue sees it), set = approved at
--   that moment (the pop-up shows it only to logins made before then). approved_by / updated_by are the HQ login's name.
--   Nothing about any venue or player.
--
-- LOCKED. RLS on with NO policies, every privilege revoked from public, anon and authenticated; service_role only.
-- HQ writes through POST /admin/whats-new (owner or accounts); venues read the approved rows through
-- POST /account/whats-new, both on the billing Worker. Neither route says anything to a venue unless the Worker
-- variable WHATS_NEW is 'on' (off by default).
--
-- ORDER. Either order with the Worker: before 255 HQ says "migration 255 is not run yet" and saves nothing, and venues
-- see nothing; an older Worker after 255 never names the table.
--
-- WRITTEN, NOT RUN: not on TEST, not on LIVE. The file as committed carries the VP-STAGING-GUARD block, which REFUSES
-- on the live project: the LIVE run is everything after the guard's END marker. TEST first, twice (safe twice), then
-- the READ-BACK below. After the LIVE run: python3 venueplay-backend/tools/dump-rls-baseline.py and the COLUMNS dump
-- (one new table); commit both.
--
-- READ-BACK (read only). Expect ONE row: rls_on true, policies 0, anon_any / authenticated_any / public_any false,
-- service_role_all true, game_check true.
--   select c.relname as table_name,
--          c.relrowsecurity as rls_on,
--          (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as policies,
--          has_table_privilege('anon', c.oid, 'select,insert,update,delete')          as anon_any,
--          has_table_privilege('authenticated', c.oid, 'select,insert,update,delete') as authenticated_any,
--          has_table_privilege('public', c.oid, 'select,insert,update,delete')        as public_any,
--          (has_table_privilege('service_role', c.oid, 'select') and has_table_privilege('service_role', c.oid, 'insert')
--           and has_table_privilege('service_role', c.oid, 'update') and has_table_privilege('service_role', c.oid, 'delete')) as service_role_all,
--          exists (select 1 from pg_constraint k where k.conrelid = c.oid and k.conname = 'vp_whats_new_game') as game_check
--     from pg_class c join pg_namespace n on n.oid = c.relnamespace
--    where n.nspname = 'public' and c.relname = 'vp_whats_new';
--
-- ROLLBACK (either order with the Worker; loses only Dean's words and approvals):
--   drop table if exists public.vp_whats_new;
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

do $pre255$
begin
  if to_regclass('public.vp_venues') is null then
    raise exception 'REFUSED: public.vp_venues is not here, so this is not the venueplay database. Nothing was changed.';
  end if;
end
$pre255$;

create table if not exists public.vp_whats_new (
  id           text primary key,
  game         text not null,
  title        text not null,
  body         text not null default '',
  shipped      date,
  approved_at  timestamptz,
  approved_by  text,
  updated_at   timestamptz not null default now(),
  updated_by   text
);
do $c255$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.vp_whats_new'::regclass and conname = 'vp_whats_new_id') then
    alter table public.vp_whats_new add constraint vp_whats_new_id check (id ~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$');
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.vp_whats_new'::regclass and conname = 'vp_whats_new_game') then
    alter table public.vp_whats_new add constraint vp_whats_new_game check (game in ('trivia', 'musical', 'bingo', 'raffle', 'members'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.vp_whats_new'::regclass and conname = 'vp_whats_new_words') then
    alter table public.vp_whats_new add constraint vp_whats_new_words check (char_length(btrim(title)) between 1 and 80 and char_length(body) <= 400
      and char_length(coalesce(approved_by, '')) <= 200 and char_length(coalesce(updated_by, '')) <= 200);
  end if;
end
$c255$;

alter table public.vp_whats_new enable row level security;
revoke all on public.vp_whats_new from public, anon, authenticated;
grant select, insert, update, delete on public.vp_whats_new to service_role;
