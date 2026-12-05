-- =====================================================================
-- Migration 247: ONE BILLING PARENT, WITH THE HOST PLAN AS THE THIRD KIND (1 Dec 2026; INBOX 1000;
-- builds/HOST-BILLING-PARENT-DESIGN-1DEC.md; branch queue/host-billing-parent)
-- ---------------------------------------------------------------------
-- WHY. The rule vp_venues_one_billing_parent (made by hand long ago, never in a migration) says a venue is billed by
-- founding_id (its own venueplay account) XOR group_id (a group): exactly one, never both, never neither. The host plan
-- (migration 235) needs a venue that has neither: /admin/host-plan/venue-link refuses any venue with an account or a
-- group (a venue is never billed twice). So on TEST and on LIVE no venue can ever be linked to a host plan
-- (reports/staging-host-night-1dec-RESULTS.md, FINDING 1).
--
-- WHAT. The host plan becomes the THIRD kind of billing parent, so the protection is kept, not loosened:
--   1. a new nullable column vp_venues.host_account_id (references vp_host_accounts, on delete restrict): the host
--      whose plan bills this venue. Null on every venue today, so nothing existing moves.
--   2. the rule, same name, becomes: EXACTLY ONE of founding_id, group_id, host_account_id.
--      Every venue still has exactly one payer: never two (no double billing), never none (no free venue).
--   3. trigger vp_host_venues_billing_parent: an ACTIVE host plan link is only allowed at a venue whose
--      host_account_id is that same host (so never at a venue its own account or a group pays for).
--   4. trigger vp_venues_billing_parent_guard: while a venue has an active host plan link, who bills it cannot change
--      (no founding_id, group_id or other host put in under a live link). End the link first.
--   The two trigger functions are SECURITY DEFINER with a fixed search_path (HQ's group tick-box writes vp_venues from
--   the browser, and the browser roles cannot read vp_host_venues), and no browser role may call them.
--   The old rule's exact text is kept in the new rule's COMMENT ("REPLACED-247: ..."), and the ROLLBACK below puts that
--   exact text back.
--
-- NOT TOUCHED. No row is changed. No player data. No Stripe. No policy, no grant on a table. The game Worker never names
-- the new column. A venue with its own account or a group reads, plays and is billed exactly as before.
--
-- ORDER. 235 must have run (this file refuses otherwise). Either order with the Worker: before 247 the new Worker's
-- venue-link answers "needs database change 247" (503, nothing written); an older Worker after 247 never names the
-- column and every venue it makes has a founding_id or a group_id, which the new rule still accepts.
--
-- WRITTEN, NOT RUN: not on TEST, not on LIVE. The file as committed carries the VP-STAGING-GUARD block, which REFUSES on
-- the live project: the LIVE run is the statements between the guard's END marker and the end of the file.
-- TEST first (python3 tools/staging/run-on-test.py run venueplay-backend/supabase/venueplay-247-host-billing-parent.sql),
-- twice (safe twice), then the TEST-only proof tools/staging/proof-247-billing-parent.sql (writes, then undoes them all).
-- After the LIVE run: python3 venueplay-backend/tools/dump-rls-baseline.py (two new definer functions) and the COLUMNS
-- dump (vp_venues gains host_account_id); commit both on this branch.
--
-- READ FIRST (read only, paste ALONE first; the block below checks the same things and REFUSES if any is wrong):
--   select (select pg_get_constraintdef(c.oid) from pg_constraint c
--            where c.conrelid = 'public.vp_venues'::regclass and c.conname = 'vp_venues_one_billing_parent') as rule_now,
--          (select c.convalidated from pg_constraint c
--            where c.conrelid = 'public.vp_venues'::regclass and c.conname = 'vp_venues_one_billing_parent') as rule_validated,
--          (select count(*) from public.vp_venues)                                                   as venues,
--          (select count(*) from public.vp_venues where num_nonnulls(founding_id, group_id) <> 1)   as venues_breaking_old_rule,
--          to_regclass('public.vp_host_venues') is not null                                         as host_plan_235_ran,
--          case when to_regclass('public.vp_host_venues') is null then null
--               else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.vp_host_venues where status = ''active''', false, true, '')))[1]::text::int
--          end                                                                                       as active_host_links;
--   expects: rule_now = the founding_id / group_id rule (write it down: it is what the rollback restores),
--            rule_validated = true, venues_breaking_old_rule = 0, host_plan_235_ran = true, active_host_links = 0.
--   HARD STOP: if venues_breaking_old_rule or active_host_links is not 0, do not run this; tell the build session.
--
-- ROLLBACK (only after every host plan venue is gone: the old rule has no place for a venue billed by a host, so this
-- refuses while any venue has host_account_id; end those links in HQ > Hosts and delete or re-parent those venues first.
-- Either order with the Worker.) Paste as one piece:
--   begin;
--   do $rb247$
--   declare v_old text; v_n bigint;
--   begin
--     select count(*) into v_n from public.vp_venues where host_account_id is not null;
--     if v_n > 0 then
--       raise exception 'ROLLBACK REFUSED: % venue(s) are billed by a host plan (host_account_id). Nothing was changed.', v_n;
--     end if;
--     select substring(obj_description(c.oid, 'pg_constraint') from 'REPLACED-247: (CHECK .*)$') into v_old
--       from pg_constraint c where c.conrelid = 'public.vp_venues'::regclass and c.conname = 'vp_venues_one_billing_parent';
--     if v_old is null then
--       raise exception 'ROLLBACK REFUSED: the old rule text is not on the rule''s comment. Nothing was changed.';
--     end if;
--     drop trigger if exists vp_venues_billing_parent_guard on public.vp_venues;
--     drop trigger if exists vp_host_venues_billing_parent on public.vp_host_venues;
--     drop function if exists public.vp_venues_billing_parent_guard();
--     drop function if exists public.vp_host_venues_billing_parent();
--     alter table public.vp_venues drop constraint vp_venues_one_billing_parent;
--     execute 'alter table public.vp_venues add constraint vp_venues_one_billing_parent ' || v_old;
--     drop index if exists public.vp_venues_host_account_idx;
--     alter table public.vp_venues drop column if exists host_account_id;
--     raise notice '247 ROLLED BACK: the rule is again %', v_old;
--   end
--   $rb247$;
--   commit;
--   Read back after it: select pg_get_constraintdef(oid) from pg_constraint where conname = 'vp_venues_one_billing_parent';
--   (must equal rule_now from the READ FIRST above, character for character).
-- =====================================================================
-- live-probe: vp_venues?select=host_account_id&limit=1
-- rollback-safe: an older Worker keeps working after this runs (it never names host_account_id, and every venue it makes has a founding_id or a group_id, which the new rule still accepts).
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

-- ONE block: the read-first, the hard stops, the change and the after-check run as one statement, so a refusal anywhere
-- changes nothing.
do $m247$
declare
  v_def   text;
  v_valid boolean;
  v_bad   bigint;
  v_links bigint;
  v_done  boolean;
  v_note  text;
begin
  -- vp_venues is read by every game: never queue behind a long transaction (review S1). Over 3 s waiting = refused,
  -- nothing changed; run it again a minute later.
  perform set_config('lock_timeout', '3s', true);
  -- 0. READ FIRST + HARD STOPS.
  if to_regclass('public.vp_venues') is null or to_regclass('public.vp_host_accounts') is null
     or to_regclass('public.vp_host_venues') is null then
    raise exception 'REFUSED: vp_venues, or migration 235''s vp_host_accounts / vp_host_venues, is missing. Run 235 first. Nothing was changed.';
  end if;
  select pg_get_constraintdef(c.oid), c.convalidated into v_def, v_valid
    from pg_constraint c
   where c.conrelid = 'public.vp_venues'::regclass and c.conname = 'vp_venues_one_billing_parent' and c.contype = 'c';
  if v_def is null then
    raise exception 'REFUSED: the check rule vp_venues_one_billing_parent is not on vp_venues, so there is no rule to keep. Tell the build session. Nothing was changed.';
  end if;
  raise notice '247 READ FIRST: the rule now: % (validated: %)', v_def, v_valid;
  raise notice '247 READ FIRST: the rule''s comment now (247 replaces it; write it down): %',
    coalesce((select obj_description(c.oid, 'pg_constraint') from pg_constraint c
               where c.conrelid = 'public.vp_venues'::regclass and c.conname = 'vp_venues_one_billing_parent'), '(none)');
  v_done := v_def ~ 'host_account_id';
  if not v_done then
    -- First run: the rule must be the founding_id / group_id one, validated, and every venue must keep it today.
    if v_def !~ 'founding_id' or v_def !~ 'group_id' then
      raise exception 'REFUSED: the rule does not name founding_id and group_id (it says: %). Tell the build session. Nothing was changed.', v_def;
    end if;
    if not v_valid then
      raise exception 'REFUSED: the rule is not validated (NOT VALID), so old rows may break it. Tell the build session. Nothing was changed.';
    end if;
    if exists (select 1 from pg_attribute where attrelid = 'public.vp_venues'::regclass and attname = 'host_account_id' and not attisdropped) then
      raise exception 'REFUSED: vp_venues.host_account_id is already there but the rule does not name it (made by hand?). Tell the build session. Nothing was changed.';
    end if;
    select count(*) into v_bad from public.vp_venues where num_nonnulls(founding_id, group_id) <> 1;
    raise notice '247 READ FIRST: venues breaking the old rule: %', v_bad;
    if v_bad > 0 then
      raise exception 'REFUSED (HARD STOP): % venue(s) have neither or both of founding_id and group_id. Tell the build session. Nothing was changed.', v_bad;
    end if;
    select count(*) into v_links from public.vp_host_venues where status = 'active';
    raise notice '247 READ FIRST: active host plan links: %', v_links;
    if v_links > 0 then
      raise exception 'REFUSED (HARD STOP): % active host plan link(s) sit at venues billed by their own account or a group (the only venues there are today). End them in HQ > Hosts, or tell the build session. Nothing was changed.', v_links;
    end if;
  else
    raise notice '247 READ FIRST: already run once (the rule names host_account_id); checking it again.';
  end if;

  -- 1. THE THIRD KIND OF PAYER: the host whose plan bills this venue. Null on every venue today.
  alter table public.vp_venues add column if not exists host_account_id uuid references public.vp_host_accounts(id) on delete restrict;
  create index if not exists vp_venues_host_account_idx on public.vp_venues (host_account_id) where host_account_id is not null;

  -- 2. THE RULE, same name: exactly one payer of the three. The old text goes in the comment for the rollback.
  if not v_done then
    alter table public.vp_venues drop constraint vp_venues_one_billing_parent;
    alter table public.vp_venues add constraint vp_venues_one_billing_parent
      check (num_nonnulls(founding_id, group_id, host_account_id) = 1);
    execute format('comment on constraint vp_venues_one_billing_parent on public.vp_venues is %L',
      'Migration 247 (1 Dec 2026): every venue is billed by exactly one of its own venueplay account (founding_id), a group '
      || '(group_id) or a host plan (host_account_id). REPLACED-247: ' || v_def);
  end if;

  -- 3. AN ACTIVE HOST PLAN LINK ONLY WHERE THAT HOST BILLS THE VENUE. The venue row is locked (for share) so a change of
  --    payer and a new link cannot pass each other.
  create or replace function public.vp_host_venues_billing_parent() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $fn$
  declare v_host uuid; v_found boolean;
  begin
    if new.status is distinct from 'active' then
      return new;
    end if;
    select v.host_account_id, true into v_host, v_found from public.vp_venues v where v.id = new.venue_id for share;
    if v_found is null then
      return new;   -- no such venue: the foreign key answers that
    end if;
    if v_host is distinct from new.host_id then
      raise exception 'VP_BILLING_PARENT: venue % is not billed by host % (its own account, a group or another host bills it). A host plan link needs vp_venues.host_account_id to be that host.', new.venue_id, new.host_id
        using errcode = 'check_violation';
    end if;
    return new;
  end
  $fn$;
  revoke all on function public.vp_host_venues_billing_parent() from public, anon, authenticated;
  drop trigger if exists vp_host_venues_billing_parent on public.vp_host_venues;
  create trigger vp_host_venues_billing_parent before insert or update of status, venue_id, host_id on public.vp_host_venues
    for each row execute function public.vp_host_venues_billing_parent();

  -- 4. WHILE A VENUE HAS AN ACTIVE HOST PLAN LINK, WHO BILLS IT CANNOT CHANGE.
  create or replace function public.vp_venues_billing_parent_guard() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $fn$
  begin
    if exists (select 1 from public.vp_host_venues l
                where l.venue_id = new.id and l.status = 'active' and l.host_id is distinct from new.host_account_id) then
      raise exception 'VP_BILLING_PARENT: venue % has an active host plan link, so who bills it cannot change. End the link first (HQ > Hosts).', new.id
        using errcode = 'check_violation';
    end if;
    return new;
  end
  $fn$;
  revoke all on function public.vp_venues_billing_parent_guard() from public, anon, authenticated;
  drop trigger if exists vp_venues_billing_parent_guard on public.vp_venues;
  create trigger vp_venues_billing_parent_guard before update of founding_id, group_id, host_account_id on public.vp_venues
    for each row
    when (old.founding_id is distinct from new.founding_id or old.group_id is distinct from new.group_id
          or old.host_account_id is distinct from new.host_account_id)
    execute function public.vp_venues_billing_parent_guard();

  comment on column public.vp_venues.host_account_id is
    'Migration 247: the host whose host plan bills this venue (vp_host_accounts.id). Exactly one of founding_id, group_id, host_account_id (vp_venues_one_billing_parent).';

  -- 5. AFTER-CHECK, in the same statement: anything wrong undoes the lot.
  select pg_get_constraintdef(c.oid), c.convalidated, obj_description(c.oid, 'pg_constraint') into v_def, v_valid, v_note
    from pg_constraint c
   where c.conrelid = 'public.vp_venues'::regclass and c.conname = 'vp_venues_one_billing_parent' and c.contype = 'c';
  if v_def is null or v_def !~ 'num_nonnulls\(founding_id, group_id, host_account_id\) = 1' or not v_valid then
    raise exception 'REFUSED: after the change the rule reads % (validated %). Nothing was changed.', v_def, v_valid;
  end if;
  if v_note is null or v_note !~ 'REPLACED-247: CHECK ' then
    raise exception 'REFUSED: the old rule text is not on the comment, so a rollback could not restore it. Nothing was changed.';
  end if;
  if (select count(*) from pg_trigger t where not t.tgisinternal and t.tgenabled = 'O'
        and ((t.tgrelid = 'public.vp_host_venues'::regclass and t.tgname = 'vp_host_venues_billing_parent')
          or (t.tgrelid = 'public.vp_venues'::regclass and t.tgname = 'vp_venues_billing_parent_guard'))) <> 2 then
    raise exception 'REFUSED: the two billing parent triggers are not both there and enabled. Nothing was changed.';
  end if;
  if (select format_type(a.atttypid, a.atttypmod) from pg_attribute a
       where a.attrelid = 'public.vp_venues'::regclass and a.attname = 'host_account_id' and not a.attisdropped) is distinct from 'uuid'
     or not exists (select 1 from pg_constraint c
                     where c.conrelid = 'public.vp_venues'::regclass and c.contype = 'f' and c.confrelid = 'public.vp_host_accounts'::regclass
                       and c.confdeltype = 'r'
                       and c.conkey = array[(select attnum from pg_attribute where attrelid = 'public.vp_venues'::regclass and attname = 'host_account_id')]) then
    raise exception 'REFUSED: vp_venues.host_account_id is not a uuid referencing vp_host_accounts on delete restrict. Nothing was changed.';
  end if;
  if has_function_privilege('anon', 'public.vp_venues_billing_parent_guard()', 'execute')
     or has_function_privilege('authenticated', 'public.vp_venues_billing_parent_guard()', 'execute')
     or has_function_privilege('anon', 'public.vp_host_venues_billing_parent()', 'execute')
     or has_function_privilege('authenticated', 'public.vp_host_venues_billing_parent()', 'execute') then
    raise exception 'REFUSED: a browser role can call a billing parent function. Nothing was changed.';
  end if;
  select count(*) into v_bad from public.vp_venues where num_nonnulls(founding_id, group_id, host_account_id) <> 1;
  if v_bad > 0 then
    raise exception 'REFUSED: % venue(s) break the new rule. Nothing was changed.', v_bad;
  end if;
  raise notice '247 DONE: the rule is now %', v_def;
end
$m247$;

-- Read back (read only, counts and rules only, never a row):
select (select pg_get_constraintdef(c.oid) from pg_constraint c
         where c.conrelid = 'public.vp_venues'::regclass and c.conname = 'vp_venues_one_billing_parent')          as rule_now,
       (select obj_description(c.oid, 'pg_constraint') from pg_constraint c
         where c.conrelid = 'public.vp_venues'::regclass and c.conname = 'vp_venues_one_billing_parent')          as rule_comment,
       (select count(*) from pg_trigger t where not t.tgisinternal and t.tgenabled = 'O'
         and t.tgname in ('vp_host_venues_billing_parent', 'vp_venues_billing_parent_guard'))                       as triggers_on,
       (select count(*) from public.vp_venues)                                                                       as venues,
       (select count(*) from public.vp_venues where host_account_id is not null)                                    as host_billed_venues,
       (select count(*) from public.vp_venues where num_nonnulls(founding_id, group_id, host_account_id) <> 1)      as venues_breaking_rule;
-- expects: rule_now = CHECK ((num_nonnulls(founding_id, group_id, host_account_id) = 1)); rule_comment ends with
--          "REPLACED-247: " + the READ FIRST rule_now; triggers_on = 2; venues = the READ FIRST count (nothing moved);
--          host_billed_venues = 0; venues_breaking_rule = 0.
-- The rule working (a host link refused at a venue that pays for itself, allowed at a venue billed by that host) is
-- proved on TEST only, by tools/staging/proof-247-billing-parent.sql: it writes, checks and then undoes every row.
