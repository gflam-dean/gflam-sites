-- =====================================================================
-- Migration 242: only the venue OWNER (or HQ, or the Worker) can create a venue's settings row
-- ---------------------------------------------------------------------
-- Browser-writes scope check 26 Nov 2026 (reports/browser-writes-scope-26nov.md, "vp_venue_settings"), INBOX 847 add.
-- The SQL below is the report's own written fix, verbatim in logic; this file adds the guard, a preflight, a read-back
-- and a rollback. Notes: ~/venue-enrich/builds/db-access-845-26nov.md
--
-- NOT RUN. WRITTEN ONLY. Not run on TEST, not run on LIVE. Ships only on Dean's yes. Safe to run more than once
-- (create or replace, drop trigger if exists). Branch fix/db-access-845-26nov. NUMBER: 242 (taken by hand).
-- The file as committed carries the VP-STAGING-GUARD block, which REFUSES on the live project: the live run is the
-- statements between the guard's END marker and the end of the file.
--
-- THE GAP. Two BEFORE UPDATE triggers guard vp_venue_settings (77, owner test rewritten by 80: a non-owner cannot change name_display or the six collect_*
-- columns; 193: a manager with draws/advertising ticked off cannot move five columns). Both fire on UPDATE only. If a venue has
-- NO settings row yet, a manager's save (VP.saveSettings upserts) is a plain INSERT and the policy vp_venue_settings_manager_insert
-- lets it through: the manager could create the row with ANY collect_* values (what players are asked, including the
-- marketing opt-in) and any tick-guarded columns. Venue creation through the Worker writes a default row
-- (venueplay-api-FULL.js:2606), so this only bites a venue that somehow has none.
--
-- WHAT THIS DOES. A BEFORE INSERT trigger that refuses with 42501 unless: the caller is the Worker (no auth.uid()), HQ
-- (vp_is_platform_admin()), the venue ALREADY has a row (an upsert onto it: the UPDATE guards 77 and 193 take over), or the
-- caller is the venue's OWNER by the same test migrations 80 and 193 use: a vp_venue_staff row for that venue with role 'owner', or role 'manager' with permissions null (on 12 Sep 13 of 17 real owners were stored as 'manager'; a manager with permissions SET is a restricted manager and is refused; a host has a role of its own and is refused). Nothing already stored changes; an owner's first save works
-- as before; a manager's save onto an existing row works as before.
--
-- WHAT A MANAGER NOW SEES. If a venue has no row and a manager (not owner) saves Game settings, the save is refused ("Only the
-- venue owner can create venue settings") until the owner saves once or HQ creates the row. The read-only query below lists
-- such venues FIRST: expect none. Run it alone before pasting; the preflight prints the count as a notice too.
--   select v.id, v.slug from public.vp_venues v
--     left join public.vp_venue_settings s on s.venue_id = v.id where s.venue_id is null;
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
  v_missing int;
  v_n       int;
begin
  -- the two guards this one sits beside are there, and the helper it calls exists
  select count(*) into v_n from pg_trigger t
   where t.tgrelid = 'public.vp_venue_settings'::regclass and not t.tgisinternal
     and t.tgname in ('vp_venue_settings_owner_only', 'vp_venue_settings_manager_ticks');
  if v_n <> 2 then
    raise exception 'REFUSED: expected triggers 77 (vp_venue_settings_owner_only) and 193 (vp_venue_settings_manager_ticks) on vp_venue_settings, found %. Re-read this file against what is live. Nothing was changed.', v_n;
  end if;
  if to_regprocedure('public.vp_is_platform_admin()') is null then
    raise exception 'REFUSED: public.vp_is_platform_admin() does not exist here. Nothing was changed.';
  end if;
  select count(*) into v_missing from public.vp_venues v
   where not exists (select 1 from public.vp_venue_settings s where s.venue_id = v.id);
  raise notice 'PREFLIGHT ok: % venue(s) have no settings row yet (expect 0; each would need its owner or HQ to create the row once).', v_missing;
end
$pre$;

create or replace function public.vp_settings_insert_owner_only()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.vp_is_platform_admin() then return new; end if;
  if exists (select 1 from public.vp_venue_settings where venue_id = new.venue_id) then
    return new;  -- upsert onto an existing row: the UPDATE guards (77, 193) take over
  end if;
  if exists (select 1 from public.vp_venue_staff s where s.venue_id = new.venue_id
              and s.auth_user_id = auth.uid()
              and (s.role = 'owner' or (s.role = 'manager' and s.permissions is null))) then
    return new;
  end if;
  raise exception 'Only the venue owner can create venue settings' using errcode = '42501';
end $$;
revoke all on function public.vp_settings_insert_owner_only() from public, anon, authenticated;
drop trigger if exists vp_venue_settings_insert_owner_only on public.vp_venue_settings;
create trigger vp_venue_settings_insert_owner_only before insert on public.vp_venue_settings
  for each row execute function public.vp_settings_insert_owner_only();

do $post$
declare
  v_ok boolean;
begin
  select exists (select 1 from pg_trigger t
                  where t.tgrelid = 'public.vp_venue_settings'::regclass and t.tgname = 'vp_venue_settings_insert_owner_only'
                    and not t.tgisinternal and (t.tgtype & 2) = 2 and (t.tgtype & 4) = 4)   -- BEFORE (2), INSERT (4)
    into v_ok;
  if not v_ok then
    raise exception 'READ-BACK FAILED: the BEFORE INSERT trigger is not there. Rolled back.';
  end if;
  if has_function_privilege('anon', 'public.vp_settings_insert_owner_only()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.vp_settings_insert_owner_only()', 'EXECUTE') then
    raise exception 'READ-BACK FAILED: a browser role can execute the trigger function directly. Rolled back.';
  end if;
  raise notice 'READ-BACK ok: BEFORE INSERT guard installed; the function is closed to the browser roles.';
end
$post$;

commit;

-- WHAT DEAN SEES (last statement): expect one row, trigger present, BEFORE INSERT.
select t.tgname as trigger_name, (t.tgtype & 2) = 2 as is_before, (t.tgtype & 1) = 1 as is_row, (t.tgtype & 4) = 4 as on_insert
  from pg_trigger t
 where t.tgrelid = 'public.vp_venue_settings'::regclass and t.tgname = 'vp_venue_settings_insert_owner_only';

-- TEST CLICK AFTER IT RUNS (cannot be done in SQL: it needs a signed-in login): on a TEST venue delete its vp_venue_settings
-- row, sign in as a MANAGER, Account > Game settings > Save: expect it refused; sign in as the OWNER and save: expect it saved
-- (then a manager's save onto that row works). Put the TEST row back after.

-- =====================================================================
-- ROLLBACK (one paste; nothing else in the database depends on it):
--   drop trigger if exists vp_venue_settings_insert_owner_only on public.vp_venue_settings;
--   drop function if exists public.vp_settings_insert_owner_only();

