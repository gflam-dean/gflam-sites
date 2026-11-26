-- =====================================================================
-- Migration 234: no two venues may have the same letters and numbers in their TV address (INBOX 846, 26 Nov 2026)
-- ---------------------------------------------------------------------
-- WHY. A venue's rooms (its own, trivia, musical, raffle, members) are named from a hash of its slug with every character that is
-- not a letter or a number REMOVED. So royalhotel and royal-hotel get the SAME rooms. The billing Worker now refuses such an
-- address at sign-up and at HQ "Move TV address" (builds/slug-collision-846-26nov.md). This index is the second lock, in the
-- database, so no other route (a hand-made row, a later code path, two sign-ups racing) can create the same pair.
-- WHAT IT DOES NOT COVER (only the Worker's exact room-overlap check does): old addresses (vp_venue_slug_aliases), the format-word
-- case (trivia-royal-hotel vs royal-hotel), and two unrelated names that meet by chance in the 6 character room code
-- (the-pub-4uxoy vs royal-hotel). It is a cheap extra lock, not the guard.
-- NO EXISTING ROOM NAME CHANGES. Nothing is renamed or rewritten here: it adds one index and nothing else.
-- RUN ONLY AFTER builds/slug-clash-live-check-26nov.sql queries 1, 2 and 3 return ZERO rows on LIVE. If two venues already clash, the index
-- cannot be built; the block below REFUSES first and lists them, changing nothing. Main decides what to do with a real pair
-- (rename one venue and re-key its TVs); do not force this file past a refusal.
-- ORDER. Independent of the Worker: either order is safe (the Worker guard works without the index).
-- NUMBER 234: next free after 233 (claimed by hand in builds/MIGRATION-NUMBERS.md).
-- WRITTEN, NOT RUN: not run on TEST, not run on LIVE. The file as committed carries the VP-STAGING-GUARD block, which REFUSES on
-- the live project: the live run is the statements between the guard's END marker and the end of the file. Run it on TEST first, twice.
-- ROLLBACK: drop index if exists public.vp_venues_slug_letters_uniq;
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

do $clash$
declare
  v_pairs text;
begin
  select string_agg(a.slug || ' / ' || b.slug, ', ' order by a.slug) into v_pairs
    from public.vp_venues a
    join public.vp_venues b
      on a.id < b.id
     and regexp_replace(lower(a.slug), '[^a-z0-9]', '', 'g') = regexp_replace(lower(b.slug), '[^a-z0-9]', '', 'g')
   where a.slug is not null and b.slug is not null;
  if v_pairs is not null then
    raise exception 'REFUSED: these venues already have the same letters and numbers in their TV address: %. Nothing was changed. Ask main: rename one venue (its TVs must be re-keyed).', v_pairs;
  end if;
end
$clash$;

create unique index if not exists vp_venues_slug_letters_uniq
  on public.vp_venues (regexp_replace(lower(slug), '[^a-z0-9]', '', 'g'))
  where slug is not null;

commit;

-- Read-back (read only): expect one row.
--   select indexname from pg_indexes where schemaname = 'public' and indexname = 'vp_venues_slug_letters_uniq';
