-- =====================================================================
-- Migration 278: NO BROWSER LOGIN READS THE GAME EVENT LOG, vp_session_events (audit 28 Dec 2026, finding B1;
-- ~/venue-enrich/builds/held-host-reads-28dec.md). Branch r16/held-host-reads-28dec, on r16/paused-host-members-28dec.
-- ---------------------------------------------------------------------
-- NOT RUN. WRITTEN ONLY. Not run on TEST, not run on LIVE. Ships only on Dean's yes. Safe to run more than once.
-- NUMBER 278: 277 is r16/paused-host-members-28dec, 276 is r16/monthly-email-28dec; 278 is free on every local and remote
-- branch and every worktree (28 Dec 2026).
-- The file as committed carries the VP-STAGING-GUARD block, which REFUSES on the live project: the live run is the
-- statements between the guard's END marker and the end of the file (as for 208, 231, 260, 272 and 277).
--
-- WHAT WAS OPEN. vp_session_events keeps every game event of every night: player.joined (the name typed), claims, the
-- trivia top 50 with names and points, paper team names. The policy vp_session_events_host_select let any staff row at the
-- venue read them, any role, and authenticated holds SELECT. A host plan login keeps its staff row while its plan is
-- paused, setting up or not billed, so with its own token it could read the names from every night at that pub, nights run
-- by somebody else included. Names only: no mobile and no email is written there. Marketing logins could do the same.
--
-- WHAT THIS CHANGES. TWO THINGS, nothing else:
--   1. every right on public.vp_session_events is taken from public, anon and authenticated (RLS-BASELINE.json: anon had
--      SELECT, authenticated had SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES and TRIGGER);
--   2. the policy vp_session_events_host_select is dropped, so a SELECT granted back by mistake opens nothing to a venue.
-- vp_session_events_admin_select (HQ) is left where it is; with no grant it lets nobody in. Row security stays on.
-- Not narrowed to "staff minus held venues" as 277 does for members, because nobody reads it from a browser at all:
--
-- WHY NOTHING NEEDS THE BROWSER READ (80a91b4f6, 28 Dec 2026):
--   * Pages: no file outside the Workers, tests and SQL names the table (git grep of the whole repo, TV apps included),
--     and nothing listens for database changes: "postgres_changes" is only inside the vendored supabase-js files. The
--     table is in the supabase_realtime publication in the staging fixtures; no page subscribes to it.
--   * The realtime trigger: vp_broadcast_session_event() is SECURITY DEFINER (RLS-BASELINE.json), so it runs as its owner
--     and never on the caller's grant. The row is put in by vp_emit_event (definer, service_role only).
--   * The Workers: both use the service key. The game Worker reads created_at (the idle sweep, the stale host game). Kept.
--   * Views and other policies: none in the repo reads it. A view or function made by hand on live would not be in the
--     repo, so the preflight LOOKS, and refuses if a view a login can read with its own rights, a function a login can
--     run with its own rights, or another table's policy names this table.
--
-- ORDER. Any order with 277 and with any page or Worker build. DAYTIME, not on a games night: the policy drop takes a short
-- lock on a table every running game writes (lock_timeout 3s gives up cleanly, nothing changed; paste it again).
-- After it runs main re-dumps RLS-BASELINE.json (eight grants and one policy gone).
-- rollback-safe: the ROLLBACK at the end puts back the policy and the grants RLS-BASELINE.json records.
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

-- Every running game writes this table: never queue its events behind this paste. Give up after 3s, nothing changed.
set local lock_timeout = '3s';

-- 0. Refuse unless the database is the one this was written for, and nothing a login uses reads the table.
do $pre$
declare found text;
begin
  if to_regclass('public.vp_session_events') is null then
    raise exception 'REFUSED: vp_session_events is missing. Nothing was changed.';
  end if;
  if not (has_table_privilege('service_role', 'public.vp_session_events', 'select')
          and has_table_privilege('service_role', 'public.vp_session_events', 'insert')) then
    raise exception 'REFUSED: service_role (the Workers) cannot read and write vp_session_events by itself. Nothing was changed.';
  end if;
  select string_agg(p.oid::regprocedure::text, ', ') into found
    from pg_trigger t join pg_proc p on p.oid = t.tgfoid
   where t.tgrelid = 'public.vp_session_events'::regclass and not t.tgisinternal and not p.prosecdef;
  if found is not null then
    raise exception 'REFUSED: a trigger on vp_session_events (%) runs with the caller''s rights. Nothing was changed.', found;
  end if;
  select string_agg(p.oid::regprocedure::text, ', ') into found
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname not in ('pg_catalog', 'information_schema') and not p.prosecdef
     and p.prosrc ilike '%vp_session_events%' and has_function_privilege('authenticated', p.oid, 'execute');
  if found is not null then
    raise exception 'REFUSED: a function a login can run reads vp_session_events with the login''s rights (%). Nothing was changed.', found;
  end if;
  select string_agg(c.oid::regclass::text, ', ') into found
    from pg_class c
   where c.relkind = 'v' and pg_get_viewdef(c.oid) ilike '%vp_session_events%'
     and has_table_privilege('authenticated', c.oid, 'select')
     and coalesce(array_to_string(c.reloptions, ','), '') ~* 'security_invoker=(true|on|yes|1)';
  if found is not null then
    raise exception 'REFUSED: a view a login can read uses vp_session_events with the login''s rights (%). Nothing was changed.', found;
  end if;
  select string_agg(schemaname || '.' || tablename || '.' || policyname, ', ') into found
    from pg_policies
   where not (schemaname = 'public' and tablename = 'vp_session_events')
     and (coalesce(qual, '') || coalesce(with_check, '')) ilike '%vp_session_events%';
  if found is not null then
    raise exception 'REFUSED: another table''s policy reads vp_session_events (%). Nothing was changed.', found;
  end if;
end
$pre$;

-- 1. No browser role holds any right on the event log.
revoke all on table public.vp_session_events from public, anon, authenticated;

-- 2. No venue login has a policy on it.
drop policy if exists vp_session_events_host_select on public.vp_session_events;

-- 3. Check, before it is kept: anon and authenticated have nothing (columns included), the Workers still do.
do $post$
begin
  if has_any_column_privilege('anon', 'public.vp_session_events', 'select')
     or has_any_column_privilege('authenticated', 'public.vp_session_events', 'select')
     or has_table_privilege('authenticated', 'public.vp_session_events', 'insert, update, delete, truncate') then
    raise exception 'REFUSED: a browser role still holds a right on vp_session_events (granted by another role?). Nothing was changed.';
  end if;
  if not (has_table_privilege('service_role', 'public.vp_session_events', 'select')
          and has_table_privilege('service_role', 'public.vp_session_events', 'insert')) then
    raise exception 'REFUSED: service_role lost its rights on vp_session_events. Nothing was changed.';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.vp_session_events'::regclass) then
    raise exception 'REFUSED: row security is off on vp_session_events. Nothing was changed.';
  end if;
end
$post$;

commit;

notify pgrst, 'reload schema';

-- Shown when the paste finishes (expect anon false, authenticated false, service_role true):
select has_table_privilege('anon', 'public.vp_session_events', 'select') as anon,
       has_table_privilege('authenticated', 'public.vp_session_events', 'select') as authenticated,
       has_table_privilege('service_role', 'public.vp_session_events', 'select') as service_role;

-- READ-BACK (read only, after it runs):
--   a) the policies left (expect vp_session_events_admin_select only):
--   select policyname, cmd, roles, qual from pg_policies where schemaname = 'public' and tablename = 'vp_session_events';
--   b) the trigger is still there and definer (expect vp_broadcast_session_event, true):
--   select t.tgname, p.proname, p.prosecdef from pg_trigger t join pg_proc p on p.oid = t.tgfoid
--    where t.tgrelid = 'public.vp_session_events'::regclass and not t.tgisinternal;
--   c) events still arrive (run it during or after a TEST game; expect a time from that game):
--   select max(created_at) from public.vp_session_events;
--   d) NOT part of this migration, for the audit: can a login read player names straight from vp_players or its view?
--      (expect false; true would mean a column grant the baseline does not list, and a held host could read them there)
--   select has_any_column_privilege('authenticated', 'public.vp_players', 'select');
--
-- ROLLBACK (puts back what RLS-BASELINE.json records):
--   begin;
--   set local lock_timeout = '3s';
--   grant select on public.vp_session_events to anon;
--   grant select, insert, update, delete, truncate, references, trigger on public.vp_session_events to authenticated;
--   drop policy if exists vp_session_events_host_select on public.vp_session_events;
--   create policy vp_session_events_host_select on public.vp_session_events for select to authenticated
--     using (session_id in (select vp_sessions.id from public.vp_sessions
--                            where vp_sessions.venue_id in (select public.vp_staff_venue_ids())));
--   commit;
--   notify pgrst, 'reload schema';
