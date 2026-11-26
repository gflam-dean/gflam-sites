-- =====================================================================
-- Migration 229: venues can ask players for a DATE OF BIRTH (Jobs 529, Sunday 29 Nov 2026)
-- ---------------------------------------------------------------------
-- Dean 21 Nov 2026: "DOB this week". A venue switches "Date of birth" on in its join settings exactly like the postcode; the
-- player's phone shows an optional date box; what they give is kept on THAT venue's own player row and nowhere else. The
-- privacy page (final 21 Nov) already says: a venue may ask for it, it is optional for the player, only that venue and the
-- people it gives access to get it, and we may use it ourselves only to put the player into an age group for audience summaries.
--
-- WRITTEN, NOT RUN. Not run on TEST, not run on LIVE. Branch fix/venue-asks-dob-23nov. Safe to run twice.
-- NUMBER: 229 (228 is onboarding-stop-list on another branch; 227 is the highest on main; checked 23 Nov 2026 over every branch).
-- The file as committed carries the VP-STAGING-GUARD block, which REFUSES on the live project: the live run is the statements
-- between the guard's END marker and the end of the file (as for 215). Run it on TEST first (tools/staging/run-on-test.py) twice.
--
-- WHAT IT ADDS (additive only; nothing existing is dropped; the three functions and the one view below are each the live body
-- with the new column added, nothing else changed):
--   vp_venue_settings.collect_date_of_birth   boolean not null default false (OFF for every venue, new and existing).
--   vp_players.date_of_birth, vp_captures.date_of_birth   date, null unless the venue asked and the player gave it.
--                                    Not in vp_known_players: it is never a known-phone field (asked and kept per venue).
--   v_vp_player_optins (58)        the same view with date_of_birth added as the LAST column of both halves, so the Worker's
--                                  existing selects are unchanged. The view is Worker-only (service role): no grant to anon or
--                                  authenticated, checked below. It is read ONLY by the venue's own opt-in download.
--   vp_gate_marketing_collect()    (82)  an account not approved to hold customer data has the switch forced off, as the postcode's.
--   vp_settings_owner_only_guard() (80)  a non-owner's save keeps the owner's value for the switch, as the postcode.
--   vp_join_context(text, text)    (132) returns the switch in 'settings' so POST /join still joins in one trip.
--
-- WHO SEES IT. The venue only: through its own opt-in download (Account page), only for players who ticked the offers box,
-- and only in the venue's own login (never HQ's download, never HQ View as). No console page, report, HQ screen or other view
-- reads it. HQ staff logins: vp_players and vp_captures have no table grant to the browser roles (RLS-BASELINE.json: no
-- vp_players grant at all; vp_captures has RLS on and no policy), so no browser login of any kind reads the column; the guard
-- below REFUSES TO RUN if that is ever not true when this is pasted, and if the export view is readable by anon/authenticated.
--
-- ORDER: either order is safe with the Worker. Before this runs the Worker reads the switch without the new column (a venue's
-- other switches keep working), Settings hides the row and never sends the column, the phone shows no date box, the 90 day
-- sweep and remove-a-person forgive the missing column, and the export file is the file it always was. After it runs nothing
-- changes for a venue until its owner switches the field on.
--
-- After it runs: python3 venueplay-backend/tools/dump-rls-baseline.py (three function bodies and one view changed; no new
-- table or policy) and the COLUMNS dump for COLUMNS-BASELINE.json (vp_venue_settings, vp_players, vp_captures, v_vp_player_optins).
--
-- STANDS ALONE (26 Nov 2026). The sex + birth year work (Jobs 456, migration 206, branch feat/sex-birthyear-sun29, NOT live, not in
-- release/30nov) redefines the SAME three functions. This file does not depend on 206: its three function bodies are the LIVE
-- bodies (migrations 82, 80, 132 on main 0c8b80eb4) plus the one date-of-birth line each, and nothing from 206. If 206 has run
-- first, the comparison guard below REFUSES (nothing changed). 206 must be REBASED on 229 later (its three functions rebuilt from
-- the 229 bodies, with its own two columns added) before it is ever run.
-- =====================================================================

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

begin;

alter table public.vp_venue_settings
  add column if not exists collect_date_of_birth boolean not null default false;

alter table public.vp_players  add column if not exists date_of_birth date;
alter table public.vp_captures add column if not exists date_of_birth date;

do $chk$
declare t text;
begin
  foreach t in array array['vp_players', 'vp_captures'] loop
    if not exists (select 1 from pg_constraint where conname = t || '_date_of_birth_chk') then
      -- a wide sanity bound only: the Worker keeps 1900-01-01 up to today minus 13 years (DOB_MIN_AGE)
      execute format('alter table public.%I add constraint %I check (date_of_birth is null or date_of_birth >= date ''1900-01-01'')', t, t || '_date_of_birth_chk');
    end if;
  end loop;
end
$chk$;

-- COMPARISON GUARD. This file rewrites three live functions and one live view with ONE line each added. If the live ones are not
-- the ones this file was copied from (82, 80, 132, 58), for instance because migration 206 (sex + birth year) ran first, running
-- it would quietly put OLD text over somebody's newer columns. So it REFUSES, changing nothing. A prosrc cannot be compared
-- byte for byte from here (the live text was never read back), so each function must still carry the lines of its source and
-- must NOT already carry another job's switches; the view must have exactly its known columns.
do $cmp$
declare g text; o text; c text; cols text;
begin
  select prosrc into g from pg_proc where oid = 'public.vp_gate_marketing_collect()'::regprocedure;
  select prosrc into o from pg_proc where oid = 'public.vp_settings_owner_only_guard()'::regprocedure;
  select prosrc into c from pg_proc where oid = 'public.vp_join_context(text, text)'::regprocedure;
  if g is null or o is null or c is null then
    raise exception 'REFUSED: one of vp_gate_marketing_collect, vp_settings_owner_only_guard or vp_join_context is missing. Nothing was changed.';
  end if;
  if g ~ 'collect_sex|collect_birth_year' or o ~ 'collect_sex|collect_birth_year' or c ~ 'collect_sex|collect_birth_year' then
    raise exception 'REFUSED: migration 206 (sex and birth year) has already changed these functions. Merge the two files into one before running either. Nothing was changed.';
  end if;
  if g !~ 'new\.collect_postcode := false' or g !~ 'edomain' or g !~ 'new\.collect_marketing_optin := false'
     or o !~ 'permissions is null' or o !~ 'new\.collect_postcode\s+:= old\.collect_postcode' or o !~ 'new\.collect_marketing_optin := old\.collect_marketing_optin'
     or c !~ 'prior_id' or c !~ 'collect_marketing_optin' or c !~ 'running' then
    raise exception 'REFUSED: a live function is not the text this file was copied from (82, 80, 132). Read it back with pg_get_functiondef and update this file first. Nothing was changed.';
  end if;
  select string_agg(a.attname, ',' order by a.attnum) into cols
    from pg_attribute a where a.attrelid = to_regclass('public.v_vp_player_optins') and a.attnum > 0 and not a.attisdropped;
  if cols is null or cols not in ('venue_id,first_name,last_name,email,mobile,postcode,opted_in_at', 'venue_id,first_name,last_name,email,mobile,postcode,opted_in_at,date_of_birth') then
    raise exception 'REFUSED: v_vp_player_optins does not have the columns this file expects (%). Nothing was changed.', cols;
  end if;
end
$cmp$;

-- PRIVACY GUARD (player data is tier one). Refuse, and change nothing, if any browser role could read the new column.
do $priv$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.vp_captures'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.vp_players'::regclass) then
    raise exception 'REFUSED: row security is OFF on vp_players or vp_captures (vp_captures has grants to the browser roles, so only row security keeps it closed). Nothing was changed.';
  end if;
  if has_table_privilege('anon', 'public.vp_players', 'select') or has_table_privilege('authenticated', 'public.vp_players', 'select') then
    raise exception 'REFUSED: a browser role can read vp_players, so a date of birth would be readable. Nothing was changed.';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'vp_captures'
              and cmd in ('SELECT', 'ALL') and roles && array['anon', 'authenticated', 'public']::name[]) then
    raise exception 'REFUSED: vp_captures has a read policy for a browser role, so a date of birth would be readable. Nothing was changed.';
  end if;
end
$priv$;

-- The venue's opt-in export view: the same view as migration 58 with date_of_birth added LAST in both halves.
create or replace view public.v_vp_player_optins as
select
  s.venue_id            as venue_id,
  p.first_name          as first_name,
  p.last_name           as last_name,
  p.email               as email,
  p.mobile              as mobile,
  p.postcode            as postcode,
  p.marketing_optin_at  as opted_in_at,
  p.date_of_birth       as date_of_birth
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
  c.date_of_birth       as date_of_birth
from vp_captures c
where c.marketing_optin = true
  and c.during_game is distinct from false;

do $view$
begin
  if has_table_privilege('anon', 'public.v_vp_player_optins', 'select') or has_table_privilege('authenticated', 'public.v_vp_player_optins', 'select') then
    raise exception 'REFUSED: a browser role can read v_vp_player_optins, so a date of birth would be readable. Nothing was changed.';
  end if;
end
$view$;

create or replace function vp_gate_marketing_collect()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  fid       uuid;
  approved  boolean;
  cemail    text;
  edomain   text;
begin
  select founding_id into fid from vp_venues where id = new.venue_id;
  if fid is null then
    return new;                   -- operator-group venue (Gflam-created): not gated here
  end if;

  select optin_release_approved, contact_email into approved, cemail
    from venueplay_founding where id = fid;

  -- Everything after the LAST @, lowercased. No @ means no domain to trust.
  edomain := lower(split_part(coalesce(cemail, ''), '@', 2));

  if approved is not true
     and edomain <> ''
     -- not a free mailbox: those say nothing about who owns the customers
     and edomain !~ '^(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|mac|aol|proton|protonmail|gmx|bigpond|optusnet|tpg|iinet|internode|westnet|dodo|exemail)\.'
     and edomain !~ '^(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|mac|aol|proton|protonmail|gmx)\.com$'
     and (
       -- the DOMAIN reads like a venue (unchanged from migration 43)
       edomain ~ '(hotel|tavern|rsl|club|pub|bowls|bowlo|bowling|leagues|surf|golf|hospitality|inn|arms|brewery|brewhouse|sportsclub)'
       -- ...or ends a label with one of the words that needs anchoring, so
       -- barossa and barbershop do not let themselves in
       or edomain ~ '(bar|lounge|bistro|cellars?|winery|taphouse|alehouse)([^a-z]|$)'
     )
  then
    approved := true;
  end if;

  if approved is not true then
    new.collect_email := false;
    new.collect_mobile := false;
    new.collect_postcode := false;
    new.collect_date_of_birth := false;
    new.collect_marketing_optin := false;
  end if;

  return new;
end;
$fn$;

create or replace function public.vp_settings_owner_only_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_owner boolean;
begin
  -- service_role (the Worker) and a platform admin are not restricted: the Worker is
  -- how HQ fixes a venue, and it does its own authorisation before it ever gets here.
  if auth.uid() is null or public.vp_is_platform_admin() then
    return new;
  end if;

  select exists (
    select 1 from public.vp_venue_staff s
    where s.venue_id = new.venue_id
      and s.auth_user_id = auth.uid()
      /* THE SAME QUESTION THE WORKER ASKS. See vpbOwnerOnly in venueplay-api-FULL.js:
         `o.perms` truthy means a RESTRICTED manager, and anything else is the owner. So
         an owner-side role AND nothing taken away.
         BOTH HALVES ARE NEEDED. A HOST also has no permissions object, so testing only
         "no permissions" would hand every host the ability to turn a venue's privacy
         settings back on. Two such rows exist live today. Both halves, or neither. */
      and s.role in ('owner', 'manager')
      and s.permissions is null
  ) into is_owner;

  if is_owner then
    return new;
  end if;

  -- Not an owner: the owner-only columns keep whatever they already were.
  -- These are exactly the toggles behind the .owneronly cards in settings.html plus
  -- the name display, which decides how a winner's name appears on the TV.
  new.name_display            := old.name_display;
  new.collect_first_name      := old.collect_first_name;
  new.collect_last_name       := old.collect_last_name;
  new.collect_postcode        := old.collect_postcode;
  new.collect_date_of_birth   := old.collect_date_of_birth;
  new.collect_email           := old.collect_email;
  new.collect_mobile          := old.collect_mobile;
  new.collect_marketing_optin := old.collect_marketing_optin;
  return new;
end;
$$;

create or replace function public.vp_join_context(p_code text, p_device text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with s as (
    select * from public.vp_sessions
     where join_code = p_code and status in ('lobby', 'running', 'paused')
     limit 1
  ), v as (
    select vv.id, vv.status, vv.group_id, vv.slug
      from public.vp_venues vv join s on vv.id = s.venue_id
  )
  select case when not exists (select 1 from s) then jsonb_build_object('session', null)
  else jsonb_build_object(
    'session',  (select to_jsonb(s) from s),
    'venue',    (select jsonb_build_object('status', v.status, 'group_id', v.group_id, 'slug', v.slug) from v),
    'group',    (select jsonb_build_object('status', g.status)
                   from public.vp_venue_groups g join v on g.id = v.group_id limit 1),
    'settings', (select jsonb_build_object(
                   'collect_first_name', st.collect_first_name, 'collect_last_name', st.collect_last_name,
                   'collect_postcode', st.collect_postcode, 'collect_email', st.collect_email,
                   'collect_mobile', st.collect_mobile, 'collect_marketing_optin', st.collect_marketing_optin,
                   'collect_date_of_birth', st.collect_date_of_birth)
                   from public.vp_venue_settings st join s on st.venue_id = s.venue_id limit 1),
    'prior_id', (select p.id from public.vp_players p join s on p.session_id = s.id
                  where p_device <> '' and p.device_id = p_device and p.kicked = false
                  order by p.joined_at asc limit 1),
    'running',  coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'seq', g.seq, 'format', g.format,
                                                              'config', g.config, 'status', g.status)
                                           order by g.seq desc)
                            from public.vp_games g join s on g.session_id = s.id
                           where g.status = 'running'), '[]'::jsonb)
  ) end
$$;

revoke all on function public.vp_join_context(text, text) from public, anon, authenticated;
grant execute on function public.vp_join_context(text, text) to service_role;

commit;

-- Read back (read-only):
--   select table_name, column_name from information_schema.columns where table_schema = 'public'
--    and column_name in ('date_of_birth', 'collect_date_of_birth') order by 1, 2;      expects 4 rows: vp_captures.date_of_birth, vp_players.date_of_birth, vp_venue_settings.collect_date_of_birth, v_vp_player_optins.date_of_birth (counted from the statements above, not checked against a database)
--   select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'vp_known_players'
--    and column_name = 'date_of_birth';                                                 expects 0
--   select count(*) from vp_venue_settings where collect_date_of_birth;                  expects 0
--   select has_table_privilege('authenticated', 'public.vp_players', 'select');          expects false
--   select has_table_privilege('authenticated', 'public.v_vp_player_optins', 'select');  expects false
-- Rollback (run in this order; the ORDER matters: a venue whose switch is on while the date column is gone would refuse
-- nothing now (the Worker drops the date and the player still joins) but its date box would keep being drawn):
--   1. update public.vp_venue_settings set collect_date_of_birth = false;     (every venue stops asking FIRST)
--   2. re-run migrations 82, 80 and 132 to put the three functions back (they must stop naming collect_date_of_birth
--      BEFORE the switch column goes, or the settings trigger fails on every settings save)
--   3. create or replace view public.v_vp_player_optins as (migration 58's text, without date_of_birth);
--   4. alter table public.vp_captures drop column date_of_birth;
--      alter table public.vp_players drop column date_of_birth;
--   5. alter table public.vp_venue_settings drop column collect_date_of_birth;
