-- =====================================================================
-- Migration 240: artists and venues (touring) no longer show their contact columns to the public key
-- ---------------------------------------------------------------------
-- Database access sweep 26 Nov 2026 (reports/db-access-sweep-26nov.md, fixes F1 HIGH and F2 LOW), INBOX 845.
-- Notes: ~/venue-enrich/builds/db-access-845-26nov.md
--
-- NOT RUN. WRITTEN ONLY. Not run on TEST, not run on LIVE. Ships only on Dean's yes. Safe to run more than once
-- (REVOKE and GRANT are idempotent). Branch fix/db-access-845-26nov. NUMBER: 240 (taken by hand, builds/MIGRATION-NUMBERS.md).
-- The file as committed carries the VP-STAGING-GUARD block, which REFUSES on the live project: the live run is the
-- statements between the guard's END marker and the end of the file. Paste on TEST first.
--
-- WHAT IS OPEN. The policy "Public can read artists" lets the public key read the whole row, and the table grants SELECT on
-- every column to anon AND authenticated (any sign-in at all). artists has email, phone, legal_name and notes: all four are
-- EMPTY in the 5 rows today, so nothing personal is out yet; the first time a performer's phone is typed into the show
-- manager it would be public. venues (the touring venues list) shows notes and capacity the same way (notes empty today).
--
-- WHAT THIS DOES. Column-level privileges: table-wide SELECT is revoked from anon and authenticated, and SELECT is granted
-- back on the safe columns only. The RLS policy is untouched. service_role (the Touring Worker) is untouched.
--   artists: id, name, type, bio, location, website, facebook, instagram, tiktok, spotify_id, spotify_url, active, created_at
--            (NOT legal_name, email, phone, notes)
--   venues:  id, name, address, suburb, state, capacity, created_at   (NOT notes)
--
-- WHY IT CANNOT BREAK A PAGE (checked in code 26 Nov 2026): the only code that reads these two tables with the public key is
-- touring/manage.html:345-346, and it names its columns: artists?select=name and venues?select=name,suburb (the pick
-- lists). Nothing in any page asks for select=* on them or embeds them in another select. The Touring Worker
-- (touring-backend/worker/DEPLOY-touring-api.js:191,201) reads and writes them with the service key. The three join views
-- v_touring_shows, v_shows_full, v_drag_bingo_shows run with the view owner's rights; the guard below STOPS if any view over
-- artists or venues is security_invoker (it would then read with the caller's column rights and could break). A page that
-- asks for select=* on either table after this would get "permission denied": tools/db-anon-writes-845.test.py fails if one is added.
--
-- ORDER. Paste on TEST, open touring/manage.html on TEST and check the queen/host/venue pick lists still fill, then live.
-- Then release the branch (its RLS-BASELINE.json drops the four table-wide SELECT lines this file removes).
--
-- READ-ONLY BEFORE QUERY (run alone first):
--   select table_name, grantee, privilege_type from information_schema.role_table_grants
--    where table_schema = 'public' and table_name in ('artists', 'venues') and grantee in ('anon', 'authenticated', 'PUBLIC')
--    order by 1, 2, 3;
--   select count(*) as artists_rows, count(*) filter (where coalesce(email, phone, legal_name, notes) is not null) as with_contact from public.artists;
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

do $pre$
declare
  v_art text[] := array[
    'id',
    'name',
    'type',
    'bio',
    'location',
    'website',
    'facebook',
    'instagram',
    'tiktok',
    'spotify_id',
    'spotify_url',
    'active',
    'created_at'
  ];
  v_ven text[] := array[
    'id',
    'name',
    'address',
    'suburb',
    'state',
    'capacity',
    'created_at'
  ];
  v_n    int;
  v_inv  text;
begin
  -- 1. every column we are about to grant exists (a rename would make the grant fail halfway: say so first)
  select count(*) into v_n from information_schema.columns k
   where k.table_schema = 'public' and k.table_name = 'artists' and k.column_name = any(v_art);
  if v_n <> array_length(v_art, 1) then
    raise exception 'REFUSED: artists has % of the % safe columns this file names. The table is not the one it was written for. Nothing was changed.', v_n, array_length(v_art, 1);
  end if;
  select count(*) into v_n from information_schema.columns k
   where k.table_schema = 'public' and k.table_name = 'venues' and k.column_name = any(v_ven);
  if v_n <> array_length(v_ven, 1) then
    raise exception 'REFUSED: venues has % of the % safe columns this file names. The table is not the one it was written for. Nothing was changed.', v_n, array_length(v_ven, 1);
  end if;

  -- 2. no view over artists or venues reads with the caller's own rights (it would lose the columns taken away here)
  select string_agg(distinct vc.relname, ', ') into v_inv
    from pg_class vc
    join pg_rewrite r on r.ev_class = vc.oid
    join pg_depend d on d.objid = r.oid and d.classid = 'pg_rewrite'::regclass and d.refclassid = 'pg_class'::regclass
    join pg_class tc on tc.oid = d.refobjid
   where vc.relkind = 'v' and vc.relnamespace = 'public'::regnamespace
     and tc.relnamespace = 'public'::regnamespace and tc.relname in ('artists', 'venues')
     and coalesce(vc.reloptions::text, '') like '%security_invoker%';
  if v_inv is not null then
    raise exception 'REFUSED: these views over artists or venues are security_invoker and would break: %. Send this line to main. Nothing was changed.', v_inv;
  end if;
  raise notice 'PREFLIGHT ok: all safe columns exist, no security_invoker view over artists or venues.';
end
$pre$;

-- artists: take the table-wide SELECT back from the public key and from every sign-in, then give back the safe columns only.
revoke select on public.artists from anon, authenticated;
grant select (id, name, type, bio, location, website, facebook, instagram, tiktok, spotify_id, spotify_url, active, created_at) on public.artists to anon, authenticated;

-- venues (fix F2): the same, keeping notes private.
revoke select on public.venues from anon, authenticated;
grant select (id, name, address, suburb, state, capacity, created_at) on public.venues to anon, authenticated;

-- READ-BACK, inside the transaction: raises (and rolls everything back) if a contact column is still readable or a page column is not.
do $post$
declare
  v_bad text;
begin
  select string_agg(x2.r || ':' || x.t || '.' || x.c, ', ') into v_bad
    from (values ('artists', 'legal_name'), ('artists', 'email'), ('artists', 'phone'), ('artists', 'notes'), ('venues', 'notes')) as x(t, c)
    cross join (values ('anon'), ('authenticated')) as x2(r)
   where has_column_privilege(x2.r::name, 'public.' || x.t, x.c, 'SELECT');
  if v_bad is not null then
    raise exception 'READ-BACK FAILED: still readable: %. Rolled back.', v_bad;
  end if;
  if not (has_column_privilege('anon', 'public.artists', 'name', 'SELECT') and has_column_privilege('anon', 'public.venues', 'suburb', 'SELECT')
          and has_column_privilege('anon', 'public.venues', 'name', 'SELECT')) then
    raise exception 'READ-BACK FAILED: the touring pick-list columns (artists.name, venues.name, venues.suburb) are not readable. Rolled back.';
  end if;
  raise notice 'READ-BACK ok: contact columns hidden, pick-list columns readable.';
end
$post$;

commit;

notify pgrst, 'reload schema';

-- WHAT DEAN SEES (last statement): expect false on the first four rows and the venues notes row, true on the last three.
select x.t as table_name, x.c as column_name,
       has_column_privilege('anon', 'public.' || x.t, x.c, 'SELECT') as public_key_can_read
  from (values ('artists', 'legal_name', 1), ('artists', 'email', 2), ('artists', 'phone', 3), ('artists', 'notes', 4), ('venues', 'notes', 5),
               ('artists', 'name', 6), ('venues', 'name', 7), ('venues', 'suburb', 8)) as x(t, c, o)
 order by x.o;

-- =====================================================================
-- ROLLBACK (one paste puts the table-wide SELECT back, which is what the 21 Nov baseline had: anon and authenticated each SELECT):
--   grant select on public.artists to anon, authenticated;
--   grant select on public.venues to anon, authenticated;
--   notify pgrst, 'reload schema';
-- (Column-level grants left behind are harmless: a table-wide grant covers them.)

