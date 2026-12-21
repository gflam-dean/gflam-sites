-- venueplay-272-hq-staff-no-player-contacts.sql
-- AN HQ 'STAFF' LOGIN CAN NO LONGER READ PLAYER CONTACTS, OPT-INS, ENTRIES, DRAW RESULTS, EXPORTS, THE FULL AUDIT LOG, THE
-- TEAM LIST, OR THE GFLAM WEBSITE'S SIGN-UPS AND CONTACT MESSAGES FROM THE BROWSER. HQ owner and accounts read exactly what
-- they read today. (Builds INBOX 1321, 22 Dec 2026; signups and contacts added after review S1,
-- builds/full-audit-20dec/review-272-hq-staff-22dec.md.)
--
-- WRITTEN, NOT RUN. Not run on TEST, not run on LIVE. Ships only on Dean's yes. Safe to run more than once.
-- Branch r13/hq-staff-db-scope-22dec (base 30d576202). NUMBER 272 (271 is the newest file on every local ref, 22 Dec 2026).
-- Rehearsal on TEST first: ~/venue-enrich/builds/rehearse-272-22dec.md (owner login and staff login, read-backs).
-- NEEDS migration 259 (live since 11 Dec): it made public.vp_is_hq_owner_or_accounts(). The preflight refuses without it.
--
-- WHAT WAS OPEN (live checks B to D, INBOX 1321; RLS-BASELINE.json of 13 Dec says the same):
--   B. authenticated holds INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES on the views v_vp_host_players and
--      v_vp_trivia_leaderboard. No code writes either: the Workers read them with the service key, no page reads them.
--   C. vp_is_admin() is SECURITY DEFINER and true for ANY login on the HQ Team list (vp_platform_admins): staff too.
--   D. each of these seven tables has a SELECT policy "<table>_admin_select ... to authenticated using (vp_is_admin())":
--        vp_players  vp_marketing_optins  vp_raffle_entries  vp_member_draw_results  vp_optin_exports  vp_admin_audit
--        vp_platform_admins
--      so an HQ staff login could read every venue's player contacts and opt-ins straight from the browser console with
--      its own token, unaudited, past HQ's owner/accounts-only tabs (hq.html hides Audit, Flagged and Players & privacy
--      from staff, and the Workers keep contacts to owner/accounts, but the database did not).
--      (vp_players has no table grant to authenticated in the 13 Dec baseline, so its policy may already be unreachable;
--      it is changed anyway so the policy says the rule. Read-back (e) shows which.)
--   S1 (review, 22 Dec). signups ("Auth read signups": first_name, last_name, email, phone, mobile, postcode, state from the
--      Gflam website forms) and contacts ("Auth read contacts": first_name, last_name, email, message) have a SELECT policy
--      to authenticated using vp_is_platform_admin() (any HQ login) and an authenticated SELECT grant: same hole.
--
-- WHAT THE BROWSER READS OF THESE TODAY (grep of venueplay/**/*.html and every app .js, vendor excluded, 30d576202):
--   vp_players, vp_marketing_optins, vp_raffle_entries, vp_member_draw_results, vp_optin_exports,
--   v_vp_host_players, v_vp_trivia_leaderboard: NO page reads any of them (the Workers do, with the service key).
--   signups, contacts: NO page reads either (git grep of the whole repo, 22 Dec). The Gflam website forms only POST to
--                       /rest/v1/signups with the public key (drag-bingo, group, touring pages, return=minimal), through
--                       "Website forms add a signup" (anon INSERT) and "Public insert contacts": NOT touched here.
--   vp_platform_admins: vp-session.js:196 resolveRole, EVERY login, its OWN row only (role,label eq auth_user_id = uid):
--                       this is how HQ learns its role. KEPT for every login by the new self policy (2b).
--                       hq.html:1488 and :5271 the whole Team list (Team tab, HQ home search of staff logins):
--                       owner and accounts keep it; a staff login now sees only its own row there.
--   vp_admin_audit:     hq.html, as a staff login:
--                         :1511 test and house marks (venue_marked_test / _unmarked_test / _marked_house / _unmarked_house):
--                               keeps test venues out of every count a staff login sees.
--                         :2016 tab badge, :2322 Cancelled tab (CX_ACTIONS: venue_cancel_scheduled, venue_cancel_undone,
--                               venue_cancel_alert, venue_archived, venue_cancel_contacted, venue_cancel_uncontacted,
--                               venue_cancel_note): the Cancelled tab is open to staff.
--                         :2028 quiet marks (venue_quiet_contacted / _uncontacted): staff may write them (/admin/audit).
--                       KEPT for staff by the new marks policy (2a): exactly those 13 actions, nothing else.
--                       Owner/accounts only already in the page: :1489/:4886/:5577 the 250 newest rows (Audit tab),
--                       :1530/:4889 flagged sign-ups and opt-in approvals, :3286 group nights billed, :5455 paper play.
--                       A staff login's read of those now returns only marks rows (no error): it never shows them.
--
-- WHAT THIS CHANGES (no column, no row, no function):
--   1. Five contact tables: <table>_admin_select becomes owner/accounts only (vp_is_hq_owner_or_accounts()). The venue's own
--      host_select policies (vp_players, vp_raffle_entries, vp_member_draw_results) are NOT touched.
--   2. vp_admin_audit: vp_admin_audit_admin_select becomes owner/accounts only, and NEW vp_admin_audit_staff_marks_select
--      lets any HQ login (vp_is_admin()) read ONLY the 13 mark actions listed above (venue names, cancel reasons and HQ's
--      own notes; no player or venue contact is written into those rows by any Worker path, checked 22 Dec).
--      vp_platform_admins: vp_platform_admins_admin_select becomes owner/accounts only, and NEW
--      vp_platform_admins_self_select lets every signed-in login read its own row (auth_user_id = auth.uid()).
--   3. signups and contacts: "Auth read signups" / "Auth read contacts" become owner/accounts only. Their website INSERT
--      policies and every grant on them are NOT touched (the forms keep posting).
--   4. Grants: authenticated keeps SELECT on both views and loses every other right. All seven tables lose INSERT, UPDATE,
--      DELETE, TRUNCATE, REFERENCES, TRIGGER from public, anon and authenticated (review N5: no page writes any of them,
--      grep 22 Dec; on five of them 218/217 already took these, so it is a no-op there; TRUNCATE ignores row security).
--      service_role (both Workers) is not touched. SELECT grants are not touched.
--   5. A self-check that refuses to commit unless all of the above is true, and that both views are still security_invoker.
--   LOCK ORDER (review N1): the views first, then the quiet tables, then vp_raffle_entries and vp_players LAST, so the game
--   tables are held for the shortest time (a lock wait still gives up after 3s and rolls everything back).
--
-- WHO CAN READ WHAT FROM A BROWSER AFTER IT RUNS:
--                              HQ owner / accounts     HQ staff                          venue logins
--   five contact tables        every row               nothing                           own venue's rows (unchanged)
--   vp_admin_audit             every row               the 13 mark actions only          nothing (unchanged)
--   vp_platform_admins         every row               its own row                       nothing (own row: no row exists)
--   signups, contacts          every row               nothing                           nothing (the forms still insert)
--   the two views              read                    read (row security of the tables underneath, security_invoker)
--
-- WHAT AN HQ STAFF LOGIN NOTICES: the Team tab lists only itself (the "Add a login" form was already owner only), and the
--   HQ home search finds no other staff login by name. Nothing else: the panes that showed audit rows to staff still do.
--
-- ORDER. Paste any time in DAYTIME with no game running (the policy changes take a short lock on every table here, the
--   game tables last; lock_timeout 3s makes a busy table refuse instead of queueing: paste again). No page or Worker
--   change ships with it. After the paste main re-dumps RLS-BASELINE.json (dump-rls-baseline.py) and, in the SAME commit,
--   moves the two baseline tests that pin the old predicates (tools/test-admin-forall-lockdown.js: vp_admin_audit,
--   vp_member_draw_results, vp_optin_exports use vp_is_admin(); tools/test-platform-admins-no-browser-write.js: one
--   policy on vp_platform_admins, using vp_is_admin()). The live gate's locks line is RED between the paste and that
--   commit: EXPECTED, do not roll back for it.
-- rollback-safe: every page build reads the same rows as before for owner and accounts, and for staff the only reads that
--   change are the Team list and the owner/accounts panes it never shows.
--
-- Read back (read-only), after it runs:
--   a) the policies (expect exactly these 16 rows; any other row is a policy this file did not expect: send it to main):
--   select tablename, policyname, cmd, array_to_string(roles, ',') as roles, qual from pg_policies
--    where schemaname = 'public' and tablename in ('vp_players','vp_marketing_optins','vp_raffle_entries',
--      'vp_member_draw_results','vp_optin_exports','vp_admin_audit','vp_platform_admins','signups','contacts') order by 1, 2;
--     contacts                Auth read contacts                       SELECT authenticated  (owner/accounts)
--     contacts                Public insert contacts                   INSERT public         (unchanged)
--     signups                 Auth read signups                        SELECT authenticated  (owner/accounts)
--     signups                 Website forms add a signup               INSERT anon           (unchanged)
--     vp_admin_audit          vp_admin_audit_admin_select              SELECT authenticated  (owner/accounts)
--     vp_admin_audit          vp_admin_audit_staff_marks_select        SELECT authenticated  vp_is_admin() and action in 13
--     vp_marketing_optins     vp_marketing_optins_admin_select         SELECT authenticated  (owner/accounts)
--     vp_member_draw_results  vp_member_draw_results_admin_select      SELECT authenticated  (owner/accounts)
--     vp_member_draw_results  vp_member_draw_results_host_select       SELECT authenticated  (unchanged)
--     vp_optin_exports        vp_optin_exports_admin_select            SELECT authenticated  (owner/accounts)
--     vp_platform_admins      vp_platform_admins_admin_select          SELECT authenticated  (owner/accounts)
--     vp_platform_admins      vp_platform_admins_self_select           SELECT authenticated  auth_user_id = auth.uid()
--     vp_players              vp_players_admin_select                  SELECT authenticated  (owner/accounts)
--     vp_players              vp_players_host_select                   SELECT authenticated  (unchanged)
--     vp_raffle_entries       vp_raffle_entries_admin_select           SELECT authenticated  (owner/accounts)
--     vp_raffle_entries       vp_raffle_entries_host_select            SELECT authenticated  (unchanged)
--   b) the view grants (expect two rows, each 'SELECT' only):
--   select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
--    where table_schema = 'public' and grantee in ('anon','authenticated','PUBLIC')
--      and table_name in ('v_vp_host_players','v_vp_trivia_leaderboard') group by 1, 2 order by 1, 2;
--   c) the seven tables (expect SELECT only, for anon and authenticated, if anything):
--   select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
--    where table_schema = 'public' and grantee in ('anon','authenticated','PUBLIC')
--      and table_name in ('vp_players','vp_marketing_optins','vp_raffle_entries','vp_member_draw_results','vp_optin_exports',
--                         'vp_admin_audit','vp_platform_admins') group by 1, 2 order by 1, 2;
--   d) BEHAVIOUR: the do-block in builds/rehearse-272-22dec.md step 4 (staff and owner, counted per table, writes nothing).
--   e) select has_table_privilege('authenticated', 'public.vp_players', 'SELECT') as players_grant;
--
-- Rollback (puts back exactly the 13 Dec baseline; this RE-OPENS the hole):
--   begin;
--   set local lock_timeout = '3s';
--   drop policy if exists vp_admin_audit_staff_marks_select on public.vp_admin_audit;
--   drop policy if exists vp_platform_admins_self_select on public.vp_platform_admins;
--   drop policy if exists vp_players_admin_select on public.vp_players;
--   create policy vp_players_admin_select on public.vp_players for select to authenticated using (public.vp_is_admin());
--   drop policy if exists vp_marketing_optins_admin_select on public.vp_marketing_optins;
--   create policy vp_marketing_optins_admin_select on public.vp_marketing_optins for select to authenticated using (public.vp_is_admin());
--   drop policy if exists vp_raffle_entries_admin_select on public.vp_raffle_entries;
--   create policy vp_raffle_entries_admin_select on public.vp_raffle_entries for select to authenticated using (public.vp_is_admin());
--   drop policy if exists vp_member_draw_results_admin_select on public.vp_member_draw_results;
--   create policy vp_member_draw_results_admin_select on public.vp_member_draw_results for select to authenticated using (public.vp_is_admin());
--   drop policy if exists vp_optin_exports_admin_select on public.vp_optin_exports;
--   create policy vp_optin_exports_admin_select on public.vp_optin_exports for select to authenticated using (public.vp_is_admin());
--   drop policy if exists vp_admin_audit_admin_select on public.vp_admin_audit;
--   create policy vp_admin_audit_admin_select on public.vp_admin_audit for select to authenticated using (public.vp_is_admin());
--   drop policy if exists vp_platform_admins_admin_select on public.vp_platform_admins;
--   create policy vp_platform_admins_admin_select on public.vp_platform_admins for select to authenticated using (public.vp_is_admin());
--   drop policy if exists "Auth read signups" on public.signups;
--   create policy "Auth read signups" on public.signups for select to authenticated using (public.vp_is_platform_admin());
--   drop policy if exists "Auth read contacts" on public.contacts;
--   create policy "Auth read contacts" on public.contacts for select to authenticated using (public.vp_is_platform_admin());
--   (the view and table write grants are NOT put back: nothing used them.)
--   commit;
--   notify pgrst, 'reload schema';

begin;

-- Give up after 3 seconds instead of queueing every player read behind this paste (policy changes lock the table).
set local lock_timeout = '3s';

-- 0. PREFLIGHT (read only). Refuse, changing nothing, unless the database is the one this was written for.
do $pre$
declare
  v_known text[] := array[
    'vp_players.vp_players_admin_select',
    'vp_players.vp_players_host_select',
    'vp_marketing_optins.vp_marketing_optins_admin_select',
    'vp_raffle_entries.vp_raffle_entries_admin_select',
    'vp_raffle_entries.vp_raffle_entries_host_select',
    'vp_member_draw_results.vp_member_draw_results_admin_select',
    'vp_member_draw_results.vp_member_draw_results_host_select',
    'vp_optin_exports.vp_optin_exports_admin_select',
    'vp_admin_audit.vp_admin_audit_admin_select',
    'vp_admin_audit.vp_admin_audit_staff_marks_select',
    'vp_platform_admins.vp_platform_admins_admin_select',
    'vp_platform_admins.vp_platform_admins_self_select',
    'signups.Auth read signups',
    'signups.Website forms add a signup',
    'contacts.Auth read contacts',
    'contacts.Public insert contacts'
  ];
  t text;
  v_bad text;
begin
  if to_regclass('public.vp_players') is null or to_regclass('public.vp_marketing_optins') is null
     or to_regclass('public.vp_raffle_entries') is null or to_regclass('public.vp_member_draw_results') is null
     or to_regclass('public.vp_optin_exports') is null or to_regclass('public.vp_admin_audit') is null
     or to_regclass('public.vp_platform_admins') is null
     or to_regclass('public.signups') is null or to_regclass('public.contacts') is null
     or to_regclass('public.v_vp_host_players') is null or to_regclass('public.v_vp_trivia_leaderboard') is null then
    raise exception 'REFUSED: one of the nine tables or the two views is missing. This is not the database this was written for. Nothing was changed.';
  end if;
  -- The two views must run with the reader's own row security (security_invoker), or reading one skips every policy here.
  foreach t in array array['v_vp_host_players', 'v_vp_trivia_leaderboard'] loop
    if not exists (select 1 from pg_class c, unnest(coalesce(c.reloptions, '{}'::text[])) as o(opt)
                    where c.oid = ('public.' || t)::regclass and o.opt in ('security_invoker=true', 'security_invoker=on', 'security_invoker=1')) then
      raise exception 'REFUSED: the view % is not security_invoker, so it reads player rows past every policy. Send this line to main. Nothing was changed.', t;
    end if;
  end loop;
  if to_regprocedure('public.vp_is_hq_owner_or_accounts()') is null then
    raise exception 'REFUSED: vp_is_hq_owner_or_accounts() is missing: run migration 259 first. Nothing was changed.';
  end if;
  if to_regprocedure('public.vp_is_admin()') is null then
    raise exception 'REFUSED: vp_is_admin() is missing. Nothing was changed.';
  end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'vp_is_hq_owner_or_accounts' and p.prosecdef) then
    raise exception 'REFUSED: vp_is_hq_owner_or_accounts() is not SECURITY DEFINER, so it could not read the Team list. Nothing was changed.';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'public' and table_name = 'vp_admin_audit' and column_name = 'action') <> 1
     or (select count(*) from information_schema.columns
       where table_schema = 'public' and table_name = 'vp_platform_admins' and column_name in ('auth_user_id', 'role')) <> 2 then
    raise exception 'REFUSED: vp_admin_audit.action or vp_platform_admins.auth_user_id/role is missing. Nothing was changed.';
  end if;
  -- Every HQ Team login must be owner, accounts or staff (217). Another role word would fall outside both sides.
  select string_agg(distinct coalesce(a.role::text, '(null)'), ', ') into v_bad
    from public.vp_platform_admins a
   where a.role is null or a.role::text not in ('owner', 'accounts', 'staff');
  if v_bad is not null then
    raise exception 'REFUSED: vp_platform_admins holds a role other than owner, accounts or staff: %. Send this line to main. Nothing was changed.', v_bad;
  end if;
  -- Somebody must still be able to read everything afterwards.
  if not exists (select 1 from public.vp_platform_admins a where a.role::text = 'owner') then
    raise exception 'REFUSED: there is no owner on the HQ Team list, so nobody could read these tables afterwards. Nothing was changed.';
  end if;
  -- A policy on these tables that the 13 Dec baseline does not list (and this file does not make) means somebody changed
  -- them since: stop and ask main rather than write over it.
  select string_agg(p.tablename || '.' || p.policyname || ' (' || p.cmd || ')', ', ') into v_bad
    from pg_policies p
   where p.schemaname = 'public'
     and p.tablename in ('vp_players', 'vp_marketing_optins', 'vp_raffle_entries', 'vp_member_draw_results',
                         'vp_optin_exports', 'vp_admin_audit', 'vp_platform_admins', 'signups', 'contacts')
     and ((p.tablename || '.' || p.policyname) <> all (v_known) or (p.cmd <> 'SELECT' and p.tablename not in ('signups', 'contacts')));
  if v_bad is not null then
    raise exception 'REFUSED: a policy that the 13 Dec baseline does not list is on these tables: %. Send this line to main. Nothing was changed.', v_bad;
  end if;
end
$pre$;

-- 1. The views: SELECT only (no lock on a table).
revoke insert, update, delete, truncate, references, trigger on public.v_vp_host_players from public, anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.v_vp_trivia_leaderboard from public, anon, authenticated;

-- 2. The Gflam website's sign-ups and contact messages: owner and accounts read; nobody else. The website INSERT policies and
--    every grant on these two are not touched.
drop policy if exists "Auth read signups" on public.signups;
create policy "Auth read signups" on public.signups
  for select to authenticated
  using ((select public.vp_is_hq_owner_or_accounts()));
drop policy if exists "Auth read contacts" on public.contacts;
create policy "Auth read contacts" on public.contacts
  for select to authenticated
  using ((select public.vp_is_hq_owner_or_accounts()));

-- 3. The quiet contact tables: owner and accounts read every row; HQ staff none; no browser write right. The venue's own reads
--    (host_select) are untouched.
revoke insert, update, delete, truncate, references, trigger on public.vp_optin_exports from public, anon, authenticated;
drop policy if exists vp_optin_exports_admin_select on public.vp_optin_exports;
create policy vp_optin_exports_admin_select on public.vp_optin_exports
  for select to authenticated
  using ((select public.vp_is_hq_owner_or_accounts()));

revoke insert, update, delete, truncate, references, trigger on public.vp_marketing_optins from public, anon, authenticated;
drop policy if exists vp_marketing_optins_admin_select on public.vp_marketing_optins;
create policy vp_marketing_optins_admin_select on public.vp_marketing_optins
  for select to authenticated
  using ((select public.vp_is_hq_owner_or_accounts()));

revoke insert, update, delete, truncate, references, trigger on public.vp_member_draw_results from public, anon, authenticated;
drop policy if exists vp_member_draw_results_admin_select on public.vp_member_draw_results;
create policy vp_member_draw_results_admin_select on public.vp_member_draw_results
  for select to authenticated
  using ((select public.vp_is_hq_owner_or_accounts()));

-- 3a. The audit log: owner and accounts read every row; any HQ login reads the 13 marks the staff panes draw.
revoke insert, update, delete, truncate, references, trigger on public.vp_admin_audit from public, anon, authenticated;
drop policy if exists vp_admin_audit_admin_select on public.vp_admin_audit;
create policy vp_admin_audit_admin_select on public.vp_admin_audit
  for select to authenticated
  using ((select public.vp_is_hq_owner_or_accounts()));
drop policy if exists vp_admin_audit_staff_marks_select on public.vp_admin_audit;
create policy vp_admin_audit_staff_marks_select on public.vp_admin_audit
  for select to authenticated
  using ((select public.vp_is_admin()) and action in (
    'venue_marked_test', 'venue_unmarked_test', 'venue_marked_house', 'venue_unmarked_house',
    'venue_cancel_scheduled', 'venue_cancel_undone', 'venue_cancel_alert', 'venue_archived',
    'venue_cancel_contacted', 'venue_cancel_uncontacted', 'venue_cancel_note',
    'venue_quiet_contacted', 'venue_quiet_uncontacted'));

-- 3b. The Team list: owner and accounts read every row; every signed-in login reads its own row (vp-session.js resolveRole).
revoke insert, update, delete, truncate, references, trigger on public.vp_platform_admins from public, anon, authenticated;
drop policy if exists vp_platform_admins_admin_select on public.vp_platform_admins;
create policy vp_platform_admins_admin_select on public.vp_platform_admins
  for select to authenticated
  using ((select public.vp_is_hq_owner_or_accounts()));
drop policy if exists vp_platform_admins_self_select on public.vp_platform_admins;
create policy vp_platform_admins_self_select on public.vp_platform_admins
  for select to authenticated
  using (auth_user_id = (select auth.uid()));

-- 3c. LAST, the two tables a running game reads (review N1): their locks are held for the shortest time.
revoke insert, update, delete, truncate, references, trigger on public.vp_raffle_entries from public, anon, authenticated;
drop policy if exists vp_raffle_entries_admin_select on public.vp_raffle_entries;
create policy vp_raffle_entries_admin_select on public.vp_raffle_entries
  for select to authenticated
  using ((select public.vp_is_hq_owner_or_accounts()));

revoke insert, update, delete, truncate, references, trigger on public.vp_players from public, anon, authenticated;
drop policy if exists vp_players_admin_select on public.vp_players;
create policy vp_players_admin_select on public.vp_players
  for select to authenticated
  using ((select public.vp_is_hq_owner_or_accounts()));

-- 4. SELF-CHECK: refuse to commit unless every lock is as written above.
do $check$
declare
  v_bad text;
  t text;
  p text;
begin
  -- no policy on the seven lets ANY HQ login read a row, except the marks policy (13 actions) and the own-row policy
  select string_agg(x.tablename || '.' || x.policyname, ', ') into v_bad
    from pg_policies x
   where x.schemaname = 'public'
     and x.tablename in ('vp_players', 'vp_marketing_optins', 'vp_raffle_entries', 'vp_member_draw_results',
                         'vp_optin_exports', 'vp_admin_audit', 'vp_platform_admins', 'signups', 'contacts')
     and (coalesce(x.qual, '') || ' ' || coalesce(x.with_check, '')) ~ 'vp_is_(platform_)?admin\(\)'
     and not (x.tablename = 'vp_admin_audit' and x.policyname = 'vp_admin_audit_staff_marks_select');
  if v_bad is not null then
    raise exception 'Migration 272 self-check: a policy still lets every HQ login read: %', v_bad;
  end if;
  -- the marks policy is the action list, never the whole log
  if not exists (select 1 from pg_policies x
                  where x.schemaname = 'public' and x.tablename = 'vp_admin_audit'
                    and x.policyname = 'vp_admin_audit_staff_marks_select' and x.cmd = 'SELECT'
                    and x.qual ~ 'venue_marked_test' and x.qual ~ 'venue_cancel_note' and x.qual ~ 'action') then
    raise exception 'Migration 272 self-check: vp_admin_audit_staff_marks_select is missing or lost its action list';
  end if;
  -- ...and it is vp_is_admin() AND the action list, never OR (an OR would hand every HQ login the whole audit log).
  -- None of the 13 action names holds the word "or" (they are joined by underscores), so any \mor\M is an OR.
  select x.qual into v_bad from pg_policies x
   where x.schemaname = 'public' and x.tablename = 'vp_admin_audit' and x.policyname = 'vp_admin_audit_staff_marks_select';
  if v_bad is null or v_bad !~ 'vp_is_admin\(\)' or v_bad !~* '\mand\M' or v_bad ~* '\mor\M' or v_bad ~* '\mtrue\M' then
    raise exception 'Migration 272 self-check: vp_admin_audit_staff_marks_select is not vp_is_admin() AND the action list: %', v_bad;
  end if;
  foreach p in array array['venue_marked_test', 'venue_unmarked_test', 'venue_marked_house', 'venue_unmarked_house',
                           'venue_cancel_scheduled', 'venue_cancel_undone', 'venue_cancel_alert', 'venue_archived',
                           'venue_cancel_contacted', 'venue_cancel_uncontacted', 'venue_cancel_note',
                           'venue_quiet_contacted', 'venue_quiet_uncontacted'] loop
    if strpos(v_bad, '''' || p || '''') = 0 then
      raise exception 'Migration 272 self-check: vp_admin_audit_staff_marks_select lost the action %', p;
    end if;
  end loop;
  if (select count(*) from regexp_matches(v_bad, '''[a-z_]+''', 'g')) <> 13 then
    raise exception 'Migration 272 self-check: vp_admin_audit_staff_marks_select names other than the 13 actions: %', v_bad;
  end if;
  -- the own-row policy is the login's own row only
  if not exists (select 1 from pg_policies x
                  where x.schemaname = 'public' and x.tablename = 'vp_platform_admins'
                    and x.policyname = 'vp_platform_admins_self_select' and x.cmd = 'SELECT'
                    and x.qual ~ 'auth_user_id' and x.qual ~ 'auth\.uid\(\)') then
    raise exception 'Migration 272 self-check: vp_platform_admins_self_select is missing or is not the own row';
  end if;
  -- ...and it is that one comparison only: no OR, no AND, no true.
  select x.qual into v_bad from pg_policies x
   where x.schemaname = 'public' and x.tablename = 'vp_platform_admins' and x.policyname = 'vp_platform_admins_self_select';
  if v_bad ~* '\m(or|and|true)\M' or (select count(*) from regexp_matches(v_bad, '=', 'g')) <> 1 then
    raise exception 'Migration 272 self-check: vp_platform_admins_self_select is not auth_user_id = auth.uid() alone: %', v_bad;
  end if;
  -- every one of the seven still has its owner/accounts read, SELECT only
  foreach t in array array['vp_players', 'vp_marketing_optins', 'vp_raffle_entries', 'vp_member_draw_results',
                           'vp_optin_exports', 'vp_admin_audit', 'vp_platform_admins'] loop
    if not exists (select 1 from pg_policies x
                    where x.schemaname = 'public' and x.tablename = t and x.policyname = t || '_admin_select'
                      and x.cmd = 'SELECT' and x.qual ~ 'vp_is_hq_owner_or_accounts\(\)' and x.qual !~* '\m(or|and|true)\M') then
      raise exception 'Migration 272 self-check: %_admin_select is missing, not owner/accounts, or carries an or/and/true', t;
    end if;
    if exists (select 1 from pg_policies x where x.schemaname = 'public' and x.tablename = t and x.cmd <> 'SELECT') then
      raise exception 'Migration 272 self-check: a write policy is on %', t;
    end if;
    foreach p in array array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] loop
      if has_table_privilege('anon', 'public.' || t, p) or has_table_privilege('authenticated', 'public.' || t, p) then
        raise exception 'Migration 272 self-check: a browser key still holds % on %', p, t;
      end if;
    end loop;
  end loop;
  -- the venue's own reads are still there
  if (select count(*) from pg_policies x
       where x.schemaname = 'public'
         and (x.tablename || '.' || x.policyname) in ('vp_players.vp_players_host_select',
                                                      'vp_raffle_entries.vp_raffle_entries_host_select',
                                                      'vp_member_draw_results.vp_member_draw_results_host_select')) <> 3 then
    raise exception 'Migration 272 self-check: a venue host_select policy is missing';
  end if;
  -- signups and contacts: owner/accounts read only (no or/and/true), and the website INSERT policies are still there
  foreach t in array array['signups.Auth read signups', 'contacts.Auth read contacts'] loop
    if not exists (select 1 from pg_policies x
                    where x.schemaname = 'public' and (x.tablename || '.' || x.policyname) = t and x.cmd = 'SELECT'
                      and x.qual ~ 'vp_is_hq_owner_or_accounts\(\)' and x.qual !~* '\m(or|and|true)\M') then
      raise exception 'Migration 272 self-check: % is missing, not owner/accounts, or carries an or/and/true', t;
    end if;
  end loop;
  if (select count(*) from pg_policies x
       where x.schemaname = 'public'
         and (x.tablename || '.' || x.policyname) in ('signups.Website forms add a signup', 'contacts.Public insert contacts')
         and x.cmd = 'INSERT') <> 2 then
    raise exception 'Migration 272 self-check: a website form INSERT policy on signups or contacts is missing';
  end if;
  -- the two views: authenticated reads, nobody in the browser writes, and they still read as the reader (security_invoker)
  foreach t in array array['v_vp_host_players', 'v_vp_trivia_leaderboard'] loop
    if not exists (select 1 from pg_class c, unnest(coalesce(c.reloptions, '{}'::text[])) as o(opt)
                    where c.oid = ('public.' || t)::regclass and o.opt in ('security_invoker=true', 'security_invoker=on', 'security_invoker=1')) then
      raise exception 'Migration 272 self-check: the view % is not security_invoker', t;
    end if;
    if not has_table_privilege('authenticated', 'public.' || t, 'SELECT') then
      raise exception 'Migration 272 self-check: signed-in logins lost SELECT on %', t;
    end if;
    foreach p in array array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] loop
      if has_table_privilege('anon', 'public.' || t, p) or has_table_privilege('authenticated', 'public.' || t, p) then
        raise exception 'Migration 272 self-check: a browser key still holds % on the view %', p, t;
      end if;
    end loop;
  end loop;
end
$check$;

commit;

notify pgrst, 'reload schema';
