/* AN HQ STAFF LOGIN CANNOT READ PLAYER CONTACTS FROM THE BROWSER (22 Dec 2026, builds INBOX 1321, migration 272).

   Live checks B to D (INBOX 1321): vp_is_admin() is true for ANY HQ login, staff included, and it alone let that login read
   seven tables (vp_players, vp_marketing_optins, vp_raffle_entries, vp_member_draw_results, vp_optin_exports,
   vp_admin_audit, vp_platform_admins) from the browser console; the two views v_vp_host_players and
   v_vp_trivia_leaderboard carried every write right for authenticated. Migration 272 puts the seven on owner/accounts
   (vp_is_hq_owner_or_accounts(), migration 259), keeps a staff login's own Team row and the 13 audit marks the staff
   panes draw, and leaves the views SELECT only.

   No database here, so this suite:
     1. reads the migration as text (comments stripped): one transaction, lock_timeout, idempotent (every create policy has
        its drop policy if exists first), every one of the seven tables' admin read on owner/accounts, the views SELECT
        only, no table left on plain vp_is_admin(), the venue's own host reads untouched, nothing else created
     2. RUNS the policies it parsed: a small evaluator turns each USING expression into a function (an expression it does
        not know throws, so it fails closed) and reads a fixture of every table as owner, accounts, staff and a venue login
     3. scans every page of the site (jsc cannot list a folder: PAGES below is git ls-files 'venueplay/*.html|js', vendor
        and email templates out, 22 Dec 2026; a new page goes in this list) for each read of the nine names, and requires
        that what a STAFF login reads is still readable under 2, and that every other read is a pane HQ already keeps
        from staff (named below, with the line that keeps it)

   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-hq-staff-db-scope-22dec.js */
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); fails++; } }
function read(p) { try { return readFile(p); } catch (e) { return null; } }
function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

var MIG = 'venueplay-backend/supabase/venueplay-272-hq-staff-no-player-contacts.sql';
var CONTACT = ['vp_players', 'vp_marketing_optins', 'vp_raffle_entries', 'vp_member_draw_results', 'vp_optin_exports'];
var SEVEN = CONTACT.concat(['vp_admin_audit', 'vp_platform_admins']);
var VIEWS = ['v_vp_host_players', 'v_vp_trivia_leaderboard'];
var HOST_SELECT = ['vp_players', 'vp_raffle_entries', 'vp_member_draw_results'];
var OWNER_FN = '(select public.vp_is_hq_owner_or_accounts())';
/* Review S1 (22 Dec): the Gflam website's sign-ups and contact messages (name, email, mobile, postcode) were readable by any HQ
   login too, through "Auth read signups" / "Auth read contacts" using vp_is_platform_admin(). Same fix, same file. */
var WEB = ['signups', 'contacts'];
var WEB_POL = { signups: 'Auth read signups', contacts: 'Auth read contacts' };
var WEB_INSERT = { signups: 'Website forms add a signup', contacts: 'Public insert contacts' };
var ALL9 = SEVEN.concat(WEB);
var PRIVATE = CONTACT.concat(WEB);

/* PAGES: git ls-files 'venueplay/*.html' 'venueplay/*.js', less vendor/ and the email templates, 22 Dec 2026. */
var PAGES = (
'404.html 80s-90s-trivia.html add-card.html app/billing.html app/go.html app/host-plan.html app/hq.html app/index.html app/marketing.html ' +
' app/members/host.html app/members/screen.html app/musical/host.html app/musical/play.html app/musical/screen.html app/onboard.html ' +
' app/play-quick.html app/purchase-raffle/index.html app/raffle/host.html app/raffle/screen.html app/report.html app/settings.html ' +
' app/sound-help.html app/topanswers/pr-board.js app/topanswers/pr-game.js app/topanswers/pr-phone.js app/topanswers/screen.html ' +
' app/topanswers/ta-boards.js app/topanswers/ta-match.js app/trivia/builder.html app/trivia/host.html app/trivia/mark.html ' +
' app/trivia/play.html app/trivia/screen.html app/try.html app/vp-about-you.js app/vp-account-manager-hq.js app/vp-analytics.js ' +
' app/vp-ask.js app/vp-buzzer.js app/vp-celebrate.js app/vp-change-mobile.js app/vp-channel.js app/vp-checkout-guard.js ' +
' app/vp-coaster-hq.js app/vp-connbar.js app/vp-consent.js app/vp-contact-guard.js app/vp-countdown.js app/vp-counts.js ' +
' app/vp-demo-clock.js app/vp-demo-venue.js app/vp-demo.js app/vp-details.js app/vp-draw.js app/vp-drawcount.js app/vp-drawrecord.js ' +
' app/vp-drawstyle.js app/vp-endshow.js app/vp-env.js app/vp-fade.js app/vp-feedback-hq.js app/vp-feedback.js app/vp-firstrun.js ' +
' app/vp-fit.js app/vp-follow.js app/vp-fresh.js app/vp-gamesetup.js app/vp-gaming.js app/vp-help-sw.js app/vp-help.js ' +
' app/vp-helpdesk-hq.js app/vp-hold.js app/vp-host-signup.js app/vp-hostedby.js app/vp-hosts-hq.js app/vp-hostway.js app/vp-hostwiz.js ' +
' app/vp-hq-home.js app/vp-hq-menu.js app/vp-insights-hq.js app/vp-journey-hq.js app/vp-known.js app/vp-lobby.js app/vp-logins-hq.js ' +
' app/vp-logo.js app/vp-loved.js app/vp-memberscsv.js app/vp-musical-try.js app/vp-no-contact-hq.js app/vp-offer.js app/vp-oldtv.js ' +
' app/vp-oneclick.js app/vp-onetab.js app/vp-outage.js app/vp-paper-style.js app/vp-papercheck.js app/vp-paperphoto.js app/vp-papersheet.js ' +
' app/vp-permits.js app/vp-phonead.js app/vp-phonekey.js app/vp-pickup.js app/vp-pixel.js app/vp-player-delete-hq.js app/vp-podium.js ' +
' app/vp-presshold.js app/vp-print.js app/vp-prospects-hq.js app/vp-puzzles.js app/vp-qr.js app/vp-qring.js app/vp-quick-config.js ' +
' app/vp-quick.js app/vp-rename-hq.js app/vp-reports-hq.js app/vp-room.js app/vp-sametab.js app/vp-screen-router.js app/vp-session.js ' +
' app/vp-setup-help.js app/vp-setupuse.js app/vp-sheetread.js app/vp-sign.js app/vp-songsafe.js app/vp-start.js app/vp-sting.js ' +
' app/vp-subscribe.js app/vp-subscribers-hq.js app/vp-supabase-oldtv.js app/vp-tonight.js app/vp-track.js app/vp-trial-ads.js ' +
' app/vp-trivia-finale.js app/vp-trusted.js app/vp-try-slot.js app/vp-trynow.js app/vp-tvack.js app/vp-tvapp.js app/vp-tvclaim.js ' +
' app/vp-tvgame.js app/vp-tvhold.js app/vp-tvpaired.js app/vp-tvtype.js app/vp-unclaimed.js app/vp-updates-optin.js app/vp-venue-find.js ' +
' app/vp-venue-hq.js app/vp-venuelogo.js app/vp-venuepick.js app/vp-venueurl.js app/vp-videoslide.js app/vp-waitwatch.js app/vp-weekly.js ' +
' app/vp-whatsnew-hq.js app/vp-whatsnew.js app/vp-whatson-css.js app/vp-whatson-edit.js app/vp-whatson.js app/vp-winpin.js ' +
' aussie-trivia.html c.html christmas-trivia.html christmas.html function-nights.html go-venue.html help.html host-signup.html hosts.html ' +
' index.html kids.html leave-behind-club.html leave-behind-pub.html leave-behind-rsl.html leave-behind.html live-here-now.html look.html ' +
' music-trivia.html not-our-host.html nsw.html play.html privacy.html prospect/cancel/index.html quick.html rate/index.html s.html ' +
' screen-check.html see-a-night.html signage.html sports-trivia.html terms.html training.html trivia-themes.html tv.html unsubscribe.html ').trim().split(/\s+/);

/* ------------------------------------------------------------------ 1. the migration, as text */
print('1. migration 272 as text');
var SQL = read(MIG);
check('the migration file is there (' + MIG + ')', SQL !== null);
SQL = SQL || '';
var body = SQL.replace(/--[^\n]*/g, '');
var doBodies = [];
var outside = body.replace(/\bdo\s+\$(pre|check)\$([\s\S]*?)\$\1\$/g, function (_, tag, b) { doBodies.push({ tag: tag, body: b }); return 'do $' + tag + '$'; });
var STMTS = outside.split(';').map(function (s) { return s.replace(/\s+/g, ' ').trim(); }).filter(function (s) { return s; });
var NM = '("[A-Za-z ]+"|[a-z_0-9]+)';
function unq(n) { return n.charAt(0) === '"' ? n.slice(1, -1) : n; }
check('one transaction: begin, then set local lock_timeout = 3s, ... commit, then the schema reload',
      STMTS[0] === 'begin' && STMTS[1] === "set local lock_timeout = '3s'" &&
      STMTS[STMTS.length - 2] === 'commit' && STMTS[STMTS.length - 1] === "notify pgrst, 'reload schema'", STMTS.slice(0, 2).concat(STMTS.slice(-2)));
var OKST = new RegExp("^(begin|commit|set local lock_timeout = '3s'|do \\$(pre|check)\\$|drop policy if exists " + NM + " on public\\.[a-z_0-9]+|revoke insert, update, delete, truncate, references, trigger on public\\.[a-z_0-9]+ from public, anon, authenticated|notify pgrst, 'reload schema')$");
var odd = STMTS.filter(function (s) { return !OKST.test(s) && !/^create policy /.test(s); });
check('every statement is one of: begin/commit, lock_timeout, the two checks, drop policy if exists, create policy, a write revoke, the reload (no table, view, function, column, grant or row change)', odd.length === 0, odd);
var pre = (doBodies.filter(function (d) { return d.tag === 'pre'; })[0] || {}).body || '';
var self = (doBodies.filter(function (d) { return d.tag === 'check'; })[0] || {}).body || '';
check('a preflight runs first and refuses without vp_is_hq_owner_or_accounts() (migration 259)',
      STMTS[2] === 'do $pre$' && /to_regprocedure\('public\.vp_is_hq_owner_or_accounts\(\)'\) is null then\s+raise exception 'REFUSED/.test(pre));
check('...refuses a Team role other than owner, accounts or staff, and a Team list with no owner',
      /not in \('owner', 'accounts', 'staff'\)/.test(pre) && /role::text = 'owner'/.test(pre) && /there is no owner/.test(pre));
check('...and refuses a policy on the nine it does not know, and any write policy on the seven (signups and contacts keep their website INSERT policies)',
      /<> all \(v_known\)/.test(pre) && /p\.cmd <> 'SELECT' and p\.tablename not in \('signups', 'contacts'\)/.test(pre) &&
      /p\.tablename in \([^)]*'signups', 'contacts'\)/.test(pre));
check('...and refuses unless both views are security_invoker (the read table below rests on it; review N2)',
      /security_invoker/.test(pre) && /v_vp_host_players', 'v_vp_trivia_leaderboard'/.test(pre) && /REFUSED: the view % is not security_invoker/.test(pre));
check('a self-check runs last, before commit', STMTS[STMTS.length - 3] === 'do $check$' && (self.match(/raise exception/g) || []).length >= 12);
check('the header says WRITTEN, NOT RUN, carries read-backs, a rollback and a rollback-safe line',
      /WRITTEN, NOT RUN/.test(SQL) && /^-- Read back \(read-only\)/m.test(SQL) && /^-- Rollback \(/m.test(SQL) && /^-- rollback-safe:\s*\S/m.test(SQL));
check("the header's who-can-read table names signups and contacts (Gflam website sign-ups and messages)",
      /^--   signups, contacts\s+every row\s+nothing\s+nothing/m.test(SQL));

function tidy(e) { return String(e).replace(/\s+/g, ' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').trim(); }
var CREATES = [], DROPS = [], REVOKES = [];
STMTS.forEach(function (s, i) {
  var c = new RegExp('^create policy ' + NM + ' on public\\.([a-z_0-9]+) for (select|insert|update|delete|all) to ([a-z]+) using \\(([\\s\\S]*)\\)$').exec(s);
  if (/^create policy /.test(s)) CREATES.push(c ? { i: i, name: unq(c[1]), table: c[2], cmd: c[3], to: c[4], using: tidy(c[5]), raw: s } : { i: i, bad: s });
  var d = new RegExp('^drop policy if exists ' + NM + ' on public\\.([a-z_0-9]+)$').exec(s);
  if (d) DROPS.push({ i: i, name: unq(d[1]), table: d[2] });
  var r = /^revoke insert, update, delete, truncate, references, trigger on public\.([a-z_0-9]+) from public, anon, authenticated$/.exec(s);
  if (r) REVOKES.push({ i: i, table: r[1] });
});
check('every create policy parses (for select to authenticated using (...), nothing else)',
      CREATES.length > 0 && CREATES.every(function (c) { return !c.bad && c.cmd === 'select' && c.to === 'authenticated'; }), CREATES.filter(function (c) { return c.bad || c.cmd !== 'select'; }));
check('IDEMPOTENT: every create policy has its own drop policy if exists just before it (safe to paste twice)',
      CREATES.every(function (c) { return DROPS.some(function (d) { return d.name === c.name && d.table === c.table && d.i === c.i - 1; }); }),
      CREATES.filter(function (c) { return !DROPS.some(function (d) { return d.name === c.name && d.table === c.table && d.i === c.i - 1; }); }).map(function (c) { return c.name; }));
check('every drop is followed by the create of the same policy (nothing is dropped and left gone)',
      DROPS.every(function (d) { return CREATES.some(function (c) { return c.name === d.name && c.table === d.table && c.i === d.i + 1; }); }), DROPS.map(function (d) { return d.name; }));
var touchedT = [];
CREATES.concat(DROPS).forEach(function (x) { if (touchedT.indexOf(x.table) === -1) touchedT.push(x.table); });
check('policies change on the seven tables plus signups and contacts, and nothing else', touchedT.slice().sort().join(',') === ALL9.slice().sort().join(','), touchedT);
SEVEN.forEach(function (t) {
  var c = CREATES.filter(function (x) { return x.table === t && x.name === t + '_admin_select'; });
  check(t + ': ' + t + '_admin_select is re-made FOR SELECT using owner/accounts only ' + OWNER_FN,
        c.length === 1 && c[0].using === OWNER_FN, c.map(function (x) { return x.using; }));
});
WEB.forEach(function (t) {
  var c = CREATES.filter(function (x) { return x.table === t; });
  check(t + ' (review S1): "' + WEB_POL[t] + '" is re-made FOR SELECT using owner/accounts only; it is the only policy made on ' + t,
        c.length === 1 && c[0].name === WEB_POL[t] && c[0].using === OWNER_FN, c.map(function (x) { return x.name + ': ' + x.using; }));
  check(t + ': the website form policy "' + WEB_INSERT[t] + '" is never dropped or re-made, and no right is revoked (the forms keep posting)',
        SQL.replace(/--[^\n]*/g, '').indexOf('"' + WEB_INSERT[t] + '"') === -1 ? (pre.indexOf(t + '.' + WEB_INSERT[t]) !== -1 && REVOKES.every(function (r) { return r.table !== t; }) &&
          new RegExp("'" + esc(t + '.' + WEB_INSERT[t]) + "'").test(self)) : false);
});
var anyAdmin = CREATES.filter(function (c) { return /vp_is_(platform_)?admin\(\)/.test(c.using); });
check('NO TABLE IS LEFT ON PLAIN vp_is_admin(): the only policy naming any-HQ-login is the audit marks one, and it is an action list',
      anyAdmin.length === 1 && anyAdmin[0].name === 'vp_admin_audit_staff_marks_select' &&
      /^\(select public\.vp_is_admin\(\)\) and action in \('[a-z_]+'(, '[a-z_]+')*\)$/.test(anyAdmin[0].using), anyAdmin.map(function (c) { return c.name + ': ' + c.using; }));
function listOf(s) { var out = []; String(s).replace(/['"]([a-z_]+)['"]/g, function (_, w) { out.push(w); }); return out; }
var MARKS = anyAdmin.length ? listOf(/action in \(([^)]*)\)/.exec(anyAdmin[0].using)[1]) : [];
var WANT_MARKS = ['venue_marked_test', 'venue_unmarked_test', 'venue_marked_house', 'venue_unmarked_house',
  'venue_cancel_scheduled', 'venue_cancel_undone', 'venue_cancel_alert', 'venue_archived', 'venue_cancel_contacted',
  'venue_cancel_uncontacted', 'venue_cancel_note', 'venue_quiet_contacted', 'venue_quiet_uncontacted'];
check('the staff marks are exactly the 13 the staff panes read (test and house marks, the Cancelled tab, the Quiet marks)',
      MARKS.slice().sort().join(',') === WANT_MARKS.slice().sort().join(','), MARKS);
var marksPol = CREATES.filter(function (c) { return c.name === 'vp_admin_audit_staff_marks_select'; })[0];
var marksNames = marksPol ? (marksPol.using.match(/'[a-z_]+'/g) || []) : [];
check('NO OR in the staff marks policy: it is vp_is_admin() AND the action list (an OR would hand every HQ login the whole audit log); no action name holds the word or',
      !!marksPol && !/\bor\b/i.test(marksPol.using.replace(/'[a-z_]+'/g, "''")) && !/\btrue\b/i.test(marksPol.using) &&
      (marksPol.using.match(/\band\b/gi) || []).length === 1 && /^\(select public\.vp_is_admin\(\)\) and action in \(/.test(marksPol.using) &&
      marksNames.every(function (w) { return !/(^'|_)or(_|'$)/.test(w); }), marksPol && marksPol.using);
var selfPol = CREATES.filter(function (c) { return c.name === 'vp_platform_admins_self_select'; });
check('vp_platform_admins_self_select: every login reads its OWN Team row only (vp-session.js resolveRole)',
      selfPol.length === 1 && selfPol[0].table === 'vp_platform_admins' && selfPol[0].using === 'auth_user_id = (select auth.uid())', selfPol);
check('NO OR in the own-row Team policy: auth_user_id = auth.uid() alone (no or, and, true; one comparison)',
      selfPol.length === 1 && !/\b(or|and|true)\b/i.test(selfPol[0].using) && (selfPol[0].using.match(/=/g) || []).length === 1, selfPol[0] && selfPol[0].using);
check("the self-check reads both stored predicates back and refuses an OR (marks: vp_is_admin() AND the 13 names; own row: one comparison)",
      /v_bad !~ 'vp_is_admin\\\(\\\)' or v_bad !~\* '\\mand\\M' or v_bad ~\* '\\mor\\M'/.test(self) &&
      /regexp_matches\(v_bad, '''\[a-z_\]\+''', 'g'\)\) <> 13/.test(self) &&
      /v_bad ~\* '\\m\(or\|and\|true\)\\M'/.test(self) && /not auth_user_id = auth\.uid\(\) alone/.test(self));
check('the self-check refuses an owner/accounts read that grew an or, and or true (review N6)',
      /x\.policyname = t \|\| '_admin_select'\s+and x\.cmd = 'SELECT' and x\.qual ~ 'vp_is_hq_owner_or_accounts\\\(\\\)' and x\.qual !~\* '\\m\(or\|and\|true\)\\M'/.test(self) &&
      /x\.policyname\) = t and x\.cmd = 'SELECT'\s+and x\.qual ~ 'vp_is_hq_owner_or_accounts\\\(\\\)' and x\.qual !~\* '\\m\(or\|and\|true\)\\M'/.test(self));
check('exactly eleven policies are made (seven admin reads, signups, contacts, the marks, the own row)', CREATES.length === 11, CREATES.map(function (c) { return c.name; }));
check("the venue's own reads are not touched (no drop of any _host_select)", !/drop policy if exists [a-z_]+_host_select/.test(body));
var knownRaw = ((/v_known text\[\] := array\[([\s\S]*?)\];/.exec(pre) || [])[1] || '').match(/'[A-Za-z_. ]+'/g) || [];
check('a second paste passes its own preflight: every policy it makes, the three host reads and the two website inserts are in its known list (table.policy)',
      CREATES.every(function (c) { return knownRaw.indexOf("'" + c.table + '.' + c.name + "'") !== -1; }) &&
      HOST_SELECT.every(function (t) { return knownRaw.indexOf("'" + t + '.' + t + "_host_select'") !== -1; }) &&
      WEB.every(function (t) { return knownRaw.indexOf("'" + t + '.' + WEB_INSERT[t] + "'") !== -1; }) && knownRaw.length === 16, knownRaw);
VIEWS.forEach(function (v) {
  check(v + ': authenticated (and public, anon) lose insert, update, delete, truncate, references, trigger; SELECT is never revoked',
        REVOKES.some(function (r) { return r.table === v; }) && !new RegExp('revoke [^;]*\\bselect\\b[^;]* on public\\.' + esc(v) + '\\b').test(body));
});
check('every one of the seven loses every browser write right, so the self-check can always pass (review N5: no page writes them)',
      SEVEN.every(function (t) { return REVOKES.filter(function (r) { return r.table === t; }).length === 1; }) && REVOKES.length === 9,
      REVOKES.map(function (r) { return r.table; }));
function firstAt(t) { var a = CREATES.concat(DROPS, REVOKES).filter(function (x) { return x.table === t; }).map(function (x) { return x.i; }); return a.length ? Math.min.apply(null, a) : -1; }
function lastAt(t) { var a = CREATES.concat(DROPS, REVOKES).filter(function (x) { return x.table === t; }).map(function (x) { return x.i; }); return a.length ? Math.max.apply(null, a) : -1; }
var others = ALL9.concat(VIEWS).filter(function (t) { return t !== 'vp_players' && t !== 'vp_raffle_entries'; });
check('LOCK ORDER (review N1): the busy game tables are locked LAST, vp_raffle_entries then vp_players, after every other table and view',
      firstAt('vp_players') > lastAt('vp_raffle_entries') && others.every(function (t) { return lastAt(t) < firstAt('vp_raffle_entries'); }) &&
      VIEWS.every(function (v) { return lastAt(v) < firstAt('signups'); }),
      ALL9.concat(VIEWS).map(function (t) { return t + ':' + firstAt(t) + '-' + lastAt(t); }));
check('the two views stay readable and invoker: the self-check refuses a commit that took SELECT from authenticated or lost security_invoker',
      /has_table_privilege\('authenticated', 'public\.' \|\| t, 'SELECT'\)/.test(self) && /'v_vp_host_players', 'v_vp_trivia_leaderboard'/.test(self) &&
      /security_invoker'\)\) then\s+raise exception 'Migration 272 self-check: the view % is not security_invoker', t;/.test(self.replace(/'security_invoker=1'/g, "'security_invoker'")));
check('nothing is GRANTed anywhere in the file', !/\bgrant\s+[a-z, ]+\s+on\b/i.test(body));
check('the self-check refuses any policy on the nine that still lets every HQ login read (except the marks one)',
      /~ 'vp_is_\(platform_\)\?admin\\\(\\\)'\s+and not \(x\.tablename = 'vp_admin_audit' and x\.policyname = 'vp_admin_audit_staff_marks_select'\);\s+if v_bad is not null then\s+raise exception 'Migration 272 self-check: a policy still lets every HQ login read/.test(self) &&
      /x\.tablename in \([^)]*'signups', 'contacts'\)\s+and \(coalesce\(x\.qual/.test(self));

/* ------------------------------------------------------------------ 2. the policies, run */
print('2. the policies, run against a fixture (owner, accounts, staff, a venue login)');
var BASE = JSON.parse(read('venueplay-backend/supabase/RLS-BASELINE.json') || '{"policies":{}}');
function compile(name, using) {
  var e = tidy(using);
  if (/_host_select$/.test(name)) return function (who, row) { return !!who.venue && row.venue === who.venue; };
  if (e === OWNER_FN || e === 'vp_is_hq_owner_or_accounts()') return function (who) { return who.hq === 'owner' || who.hq === 'accounts'; };
  if (e === 'vp_is_admin()' || e === 'public.vp_is_admin()' || e === '(select public.vp_is_admin())' ||
      e === 'vp_is_platform_admin()' || e === 'public.vp_is_platform_admin()') return function (who) { return !!who.hq; };
  var m = /^\(select public\.vp_is_admin\(\)\) and action in \(([^)]*)\)$/.exec(e);
  if (m) { var L = listOf(m[1]); return function (who, row) { return !!who.hq && L.indexOf(row.action) !== -1; }; }
  if (e === 'auth_user_id = (select auth.uid())') return function (who, row) { return !!who.uid && row.auth_user_id === who.uid; };
  /* The same three predicates as Postgres stores them (pg_policies.qual, the live dump of 25 Dec after 272). Each is matched
     whole, so a deparsed OR, a 14th name or a second comparison falls through to the throw below. */
  if (e === DEP_OWNER) return function (who) { return who.hq === 'owner' || who.hq === 'accounts'; };
  var dm = DEP_MARKS.exec(e);
  if (dm) { var DL = listOf(dm[1]); return function (who, row) { return !!who.hq && DL.indexOf(row.action) !== -1; }; }
  if (e === DEP_SELF) return function (who, row) { return !!who.uid && row.auth_user_id === who.uid; };
  throw new Error('a USING this suite does not know (fails closed): ' + name + ': ' + e);
}
var DEP_OWNER = '(SELECT vp_is_hq_owner_or_accounts() AS vp_is_hq_owner_or_accounts)';
var DEP_MARKS = /^\(\(SELECT vp_is_admin\(\) AS vp_is_admin\) AND \(action = ANY \(ARRAY\[((?:'[a-z_]+'::text, )*'[a-z_]+'::text)\]\)\)\)$/;
var DEP_SELF = '(auth_user_id = (SELECT auth.uid() AS uid))';
function compileAll(policies) {
  var P = {};
  ALL9.forEach(function (t) { P[t] = {}; });
  Object.keys(policies).forEach(function (k) {
    var t = k.split('.')[0], n = k.slice(t.length + 1), p = policies[k];
    if (P[t] && p.cmd === 'SELECT') P[t][n] = compile(n, p.using);
  });
  return P;
}
function baseline() { return compileAll(BASE.policies); }
/* BEFORE 272: the nine tables' SELECT policies as the 13 Dec live dump stored them (RLS-BASELINE.json at 543af042c). The
   committed baseline is the 25 Dec dump, AFTER 272 (Dean ran it on LIVE 25 Dec), so the hole is kept here as a fixture:
   the migration is run over it, and the live baseline must then read exactly what the migration leaves. */
var HOSTQ = '(venue IN (SELECT vp_staff_venue_ids() AS vp_staff_venue_ids))';
var BEFORE_13DEC = {};
SEVEN.forEach(function (t) { BEFORE_13DEC[t + '.' + t + '_admin_select'] = { cmd: 'SELECT', using: 'vp_is_admin()' }; });
WEB.forEach(function (t) { BEFORE_13DEC[t + '.' + WEB_POL[t]] = { cmd: 'SELECT', using: 'vp_is_platform_admin()' }; });
HOST_SELECT.forEach(function (t) { BEFORE_13DEC[t + '.' + t + '_host_select'] = { cmd: 'SELECT', using: HOSTQ }; });
function applyMigration(P) {   // the statements in order, as Postgres would: create over an existing name is an error
  STMTS.forEach(function (s) {
    var d = new RegExp('^drop policy if exists ' + NM + ' on public\\.([a-z_0-9]+)$').exec(s);
    if (d && P[d[2]]) delete P[d[2]][unq(d[1])];
    var c = new RegExp('^create policy ' + NM + ' on public\\.([a-z_0-9]+) for select to authenticated using \\(([\\s\\S]*)\\)$').exec(s);
    if (c) { var n = unq(c[1]); if (P[c[2]] && P[c[2]][n]) throw new Error('policy "' + n + '" for table "' + c[2] + '" already exists'); P[c[2]] = P[c[2]] || {}; P[c[2]][n] = compile(n, c[3]); }
  });
  return P;
}
var ALL_ACTIONS = WANT_MARKS.concat(['signup_flagged', 'optin_approved', 'optin_revoked', 'player_deleted', 'optin_export', 'view_as',
                                     'group_night_billed', 'paper_declared', 'staff_added', 'venue_suspended']);
var FIX = {};
PRIVATE.forEach(function (t) { FIX[t] = [{ venue: 'A', id: t + '1' }, { venue: 'A', id: t + '2' }, { venue: 'B', id: t + '3' }]; });
FIX.vp_admin_audit = ALL_ACTIONS.map(function (a, i) { return { action: a, id: 'au' + i }; });
FIX.vp_platform_admins = [{ auth_user_id: 'u-owner', role: 'owner' }, { auth_user_id: 'u-acc', role: 'accounts' }, { auth_user_id: 'u-staff', role: 'staff' }, { auth_user_id: 'u-staff2', role: 'staff' }];
var WHO = { owner: { hq: 'owner', uid: 'u-owner' }, accounts: { hq: 'accounts', uid: 'u-acc' }, staff: { hq: 'staff', uid: 'u-staff' }, venue: { hq: null, uid: 'u-pub', venue: 'A' } };
function visible(P, t, who) { var fns = Object.keys(P[t] || {}).map(function (n) { return P[t][n]; }); return FIX[t].filter(function (r) { return fns.some(function (f) { return f(who, r); }); }); }
var before = null, after = null, twice = null, live = null, err = null;
try { before = compileAll(BEFORE_13DEC); after = applyMigration(compileAll(BEFORE_13DEC)); live = baseline(); } catch (e) { err = String(e); }
check('the 13 Dec fixture, the migration and the live baseline compile (every USING is one this suite knows)', !err && !!after && !!live, err);
var err2 = null;
try { twice = applyMigration(applyMigration(compileAll(BEFORE_13DEC))); applyMigration(baseline()); } catch (e) { err2 = String(e); }
check('pasted TWICE it runs (no "already exists") and leaves the same policies; pasted again over the live baseline it runs too', !err2 && !!twice && !!after &&
      ALL9.every(function (t) { return Object.keys(twice[t]).sort().join(',') === Object.keys(after[t]).sort().join(','); }), err2);
if (after && live) {
  var diffs = [];
  ALL9.forEach(function (t) {
    if (Object.keys(live[t]).sort().join(',') !== Object.keys(after[t]).sort().join(',')) diffs.push(t + ': policies ' + Object.keys(live[t]).sort().join(','));
    ['owner', 'accounts', 'staff', 'venue'].forEach(function (w) {
      var a = visible(after, t, WHO[w]).map(function (r) { return JSON.stringify(r); }).join('|'), l = visible(live, t, WHO[w]).map(function (r) { return JSON.stringify(r); }).join('|');
      if (a !== l) diffs.push(t + ' as ' + w);
    });
  });
  check('LIVE (RLS-BASELINE.json, 25 Dec dump): the nine tables carry exactly the policies 272 leaves, and owner, accounts, staff and a venue login each read exactly the rows the migration says',
        diffs.length === 0, diffs);
}
if (before && after) {
  check('BEFORE 272 (the 13 Dec baseline): a staff login reads every row of the five contact tables and of signups and contacts (the hole is in the fixture)',
        PRIVATE.every(function (t) { return visible(before, t, WHO.staff).length === FIX[t].length; }));
  PRIVATE.forEach(function (t) {
    check(t + ' AFTER: staff reads 0 rows; owner and accounts read every row' + (HOST_SELECT.indexOf(t) !== -1 ? '; a venue login still reads its own venue\'s rows' : '; a venue login reads none'),
          visible(after, t, WHO.staff).length === 0 && visible(after, t, WHO.owner).length === FIX[t].length && visible(after, t, WHO.accounts).length === FIX[t].length &&
          visible(after, t, WHO.venue).length === (HOST_SELECT.indexOf(t) !== -1 ? 2 : 0),
          { staff: visible(after, t, WHO.staff).length, owner: visible(after, t, WHO.owner).length, venue: visible(after, t, WHO.venue).length });
  });
  var sa = visible(after, 'vp_admin_audit', WHO.staff).map(function (r) { return r.action; });
  check('vp_admin_audit AFTER: staff reads exactly the 13 marks and no flagged sign-up, opt-in, player removal, export, billing or paper row',
        sa.slice().sort().join(',') === WANT_MARKS.slice().sort().join(','), sa);
  check('vp_admin_audit AFTER: owner and accounts read every row; a venue login none',
        visible(after, 'vp_admin_audit', WHO.owner).length === FIX.vp_admin_audit.length && visible(after, 'vp_admin_audit', WHO.accounts).length === FIX.vp_admin_audit.length &&
        visible(after, 'vp_admin_audit', WHO.venue).length === 0);
  var sp = visible(after, 'vp_platform_admins', WHO.staff);
  check('vp_platform_admins AFTER: staff reads its own row only (its role still reaches HQ); owner and accounts the whole Team list; a venue login none',
        sp.length === 1 && sp[0].auth_user_id === 'u-staff' && visible(after, 'vp_platform_admins', WHO.owner).length === 4 &&
        visible(after, 'vp_platform_admins', WHO.accounts).length === 4 && visible(after, 'vp_platform_admins', WHO.venue).length === 0, sp);
  check('every one of the nine has NO policy left that any HQ login passes on every row',
        ALL9.every(function (t) { return Object.keys(after[t]).every(function (n) { return !FIX[t].every(function (r) { return after[t][n](WHO.staff, r); }); }); }));
}
/* THE BASELINE IS BEFORE OR AFTER, NEVER HALF (review N7). Today RLS-BASELINE.json is the 13 Dec live dump: BEFORE 272. After
   the paste main re-dumps it: it must then read exactly AFTER, as Postgres stores the policies (deparsed text). A baseline with
   some tables moved and some not, or a predicate back on vp_is_admin(), is red. */
var PIN_OWNER = /^\( SELECT vp_is_hq_owner_or_accounts\(\) AS vp_is_hq_owner_or_accounts\)$/;
var BEFORE_PIN = {}, AFTER_PIN = {};
SEVEN.forEach(function (t) { BEFORE_PIN[t + '.' + t + '_admin_select'] = /^vp_is_admin\(\)$/; AFTER_PIN[t + '.' + t + '_admin_select'] = PIN_OWNER; });
WEB.forEach(function (t) { BEFORE_PIN[t + '.' + WEB_POL[t]] = /^vp_is_platform_admin\(\)$/; AFTER_PIN[t + '.' + WEB_POL[t]] = PIN_OWNER; });
/* Review r2 R2-1: Postgres stores the marks list one of two ways, by the type of vp_admin_audit.action (not made in this repo):
     text:    (( SELECT vp_is_admin() AS vp_is_admin) AND (action = ANY (ARRAY['a'::text, ...])))
     varchar: (( SELECT vp_is_admin() AS vp_is_admin) AND ((action)::text = ANY ((ARRAY['a'::character varying, ...])::text[])))
   Both are AFTER; anything else (an OR, a 14th name) is neither. */
AFTER_PIN['vp_admin_audit.vp_admin_audit_staff_marks_select'] = /^\(\( SELECT vp_is_admin\(\) AS vp_is_admin\) AND \((?:action = ANY \(ARRAY\[(?:'[a-z_]+'::text(?:, )?){13}\]\)|\(action\)::text = ANY \(\(ARRAY\[(?:'[a-z_]+'::character varying(?:, )?){13}\]\)::text\[\]\))\)\)$/;
var MARKS_PIN = AFTER_PIN['vp_admin_audit.vp_admin_audit_staff_marks_select'];
function storedMarks(kind) {
  return kind === 'text'
    ? "(( SELECT vp_is_admin() AS vp_is_admin) AND (action = ANY (ARRAY[" + WANT_MARKS.map(function (a) { return "'" + a + "'::text"; }).join(', ') + "])))"
    : "(( SELECT vp_is_admin() AS vp_is_admin) AND ((action)::text = ANY ((ARRAY[" + WANT_MARKS.map(function (a) { return "'" + a + "'::character varying"; }).join(', ') + "])::text[])))";
}
check('the AFTER pin takes the marks policy as Postgres stores it when action is TEXT', MARKS_PIN.test(storedMarks('text')), storedMarks('text'));
check('the AFTER pin takes the marks policy as Postgres stores it when action is VARCHAR ((action)::text = ANY ((ARRAY[...])::text[]))', MARKS_PIN.test(storedMarks('varchar')), storedMarks('varchar'));
check('...and refuses either form with an OR in place of the AND, or a 14th name',
      !MARKS_PIN.test(storedMarks('text').replace(' AND ', ' OR ')) && !MARKS_PIN.test(storedMarks('varchar').replace(' AND ', ' OR ')) &&
      !MARKS_PIN.test(storedMarks('text').replace("ARRAY['", "ARRAY['signup_flagged'::text, '")));
AFTER_PIN['vp_platform_admins.vp_platform_admins_self_select'] = /^\(auth_user_id = \( SELECT auth\.uid\(\) AS uid\)\)$/;
function pinState(PIN) {
  var got = Object.keys(BASE.policies).filter(function (k) { var t = k.split('.')[0]; return ALL9.indexOf(t) !== -1 && BASE.policies[k].cmd === 'SELECT' && !/_host_select$/.test(k); });
  if (got.slice().sort().join('|') !== Object.keys(PIN).sort().join('|')) return false;
  return got.every(function (k) { var p = BASE.policies[k]; return p.roles === 'authenticated' && p.permissive === 'PERMISSIVE' && p.with_check === '' && PIN[k].test(p.using.replace(/\s+/g, ' ')); });
}
var isBefore = pinState(BEFORE_PIN), isAfter = pinState(AFTER_PIN);
check('RLS-BASELINE.json is exactly AFTER 272 (Dean ran it on LIVE 25 Dec; main re-dumped): the nine SELECT policies carry the 272 predicates as Postgres stores them, none is back on vp_is_admin() (BEFORE ' +
      (isBefore ? 'now' : 'not now') + ', AFTER ' + (isAfter ? 'now' : 'not now') + ')',
      isAfter && !isBefore);

/* ------------------------------------------------------------------ 3. what the pages read */
print('3. every read of the eleven names in the site, and what a STAFF login still gets');
var NINE = ALL9.concat(VIEWS), READS = [], restHits = [], missing = [];
function actionsOf(chain, src) {
  var m = /\.in\(\s*["']action["']\s*,\s*(\[[^\]]*\]|[A-Za-z_][A-Za-z_0-9]*)\s*\)/.exec(chain);
  if (!m) return null;
  if (m[1].charAt(0) === '[') return listOf(m[1]);
  var v = new RegExp('var\\s+' + esc(m[1]) + '\\s*=\\s*(\\[[^\\]]*\\])').exec(src);
  return v ? listOf(v[1]) : ['UNRESOLVED:' + m[1]];
}
PAGES.forEach(function (rel) {
  var src = read('venueplay/' + rel);
  if (src === null) { missing.push(rel); return; }
  var re = /\.from\(\s*["']([a-z_0-9]+)["']\s*\)/g, m;
  while ((m = re.exec(src))) {
    if (NINE.indexOf(m[1]) === -1) continue;
    var rest = src.slice(m.index + m[0].length, m.index + m[0].length + 600), cut = rest.length;
    ['.then(', ';', '.maybeSingle(', '.limit(', '.from('].forEach(function (k) { var i = rest.indexOf(k); if (i !== -1 && i < cut) cut = i; });
    var chain = rest.slice(0, cut);
    READS.push({ file: rel, line: src.slice(0, m.index).split('\n').length, table: m[1], chain: chain.replace(/\s+/g, ' '),
                 actions: actionsOf(chain, src), self: /\.eq\(\s*["']auth_user_id["']\s*,\s*uid\s*\)/.test(chain) });
  }
  NINE.forEach(function (t) { if (src.indexOf('rest/v1/' + t) !== -1) restHits.push(rel + ': rest/v1/' + t); });
});
check('every page in the list is there (' + PAGES.length + ' pages; a page that moved means this list moves too)', missing.length === 0 && PAGES.length >= 190, missing);
check('the scan finds the reads it must (hq.html reads the audit log and the Team list, vp-session.js its own Team row): not checked against nothing',
      READS.filter(function (r) { return r.file === 'app/hq.html' && r.table === 'vp_admin_audit'; }).length >= 8 &&
      READS.some(function (r) { return r.file === 'app/vp-session.js' && r.table === 'vp_platform_admins'; }));
var contactReads = READS.filter(function (r) { return PRIVATE.indexOf(r.table) !== -1 || VIEWS.indexOf(r.table) !== -1; });
check('NO page reads the five contact tables, signups, contacts or the two views (staff lose nothing a page used)', contactReads.length === 0 && restHits.length === 0,
      contactReads.map(function (r) { return r.file + ':' + r.line + ' ' + r.table; }).concat(restHits));
/* The Gflam website forms outside venueplay/ that touch signups (git grep, 22 Dec 2026): each only POSTs, with the public key
   ("Website forms add a signup", anon, untouched by 272), and never reads one back. */
var FORM_PAGES = ['drag-bingo/drag-bingo-at-the-bowlo.html', 'group/index.html', 'touring/drag-bingo-at-the-bowlo.html',
                  'touring/drag-bingo-at-the-bowlo/clubs.html', 'touring/index.html', 'touring/nextevent/index.html'];
var formBad = [];
FORM_PAGES.forEach(function (f) {
  var src = read(f); if (src === null) { formBad.push(f + ': missing'); return; }
  var hits = src.split(/rest\/v1\/signups/).length - 1;
  var posts = (src.match(/rest\/v1\/signups[`'"]\s*,\s*\{[^}]{0,40}method\s*:\s*["']POST["']/g) || []).length;
  if (!hits || hits !== posts) formBad.push(f + ': ' + hits + ' uses, ' + posts + ' POSTs');
  if (/rest\/v1\/contacts|\.from\(\s*["'](signups|contacts)["']/.test(src)) formBad.push(f + ': reads');
});
check('the six Gflam website pages that send sign-ups only POST them with the public key (272 does not touch that path), and none reads signups or contacts',
      formBad.length === 0, formBad);
var unresolved = READS.filter(function (r) { return r.actions && r.actions.some(function (a) { return /^UNRESOLVED/.test(a); }); });
check('every audit read with an action filter names a list this suite can read', unresolved.length === 0, unresolved.map(function (r) { return r.file + ':' + r.line; }));
var STAFF_USES = [], OWNER_PANES = [], TEAM = [];
READS.forEach(function (r) {
  if (r.table === 'vp_platform_admins') { (r.self ? STAFF_USES : TEAM).push(r); return; }
  if (r.table === 'vp_admin_audit') {
    if (r.actions && r.actions.every(function (a) { return MARKS.indexOf(a) !== -1; })) STAFF_USES.push(r); else OWNER_PANES.push(r);
  }
});
var self1 = READS.filter(function (r) { return r.file === 'app/vp-session.js' && r.table === 'vp_platform_admins'; });
check("vp-session.js reads its OWN Team row only (select role,label, eq auth_user_id uid): what the self policy keeps",
      self1.length === 1 && self1[0].self && /\.select\("role,label"\)/.test(self1[0].chain), self1);
if (after) {
  var lost = [];
  STAFF_USES.forEach(function (r) {
    if (r.table === 'vp_platform_admins') {
      var got = visible(after, 'vp_platform_admins', WHO.staff).filter(function (x) { return x.auth_user_id === WHO.staff.uid; });
      if (got.length !== 1) lost.push(r.file + ':' + r.line);
    } else {
      var asked = FIX.vp_admin_audit.filter(function (x) { return r.actions.indexOf(x.action) !== -1; });
      var got2 = visible(after, 'vp_admin_audit', WHO.staff).filter(function (x) { return r.actions.indexOf(x.action) !== -1; });
      if (!asked.length || got2.length !== asked.length) lost.push(r.file + ':' + r.line);
    }
  });
  check('EVERY read a staff login makes for a pane it sees still returns every row it asks for under 272 (' + STAFF_USES.length + ' reads)',
        STAFF_USES.length >= 5 && lost.length === 0, lost);
}
var used = [];
STAFF_USES.forEach(function (r) { (r.actions || []).forEach(function (a) { if (used.indexOf(a) === -1) used.push(a); }); });
check('...and the 13 staff marks are no wider than what those reads ask for (the marks policy hands staff nothing unused)',
      used.slice().sort().join(',') === MARKS.slice().sort().join(','), { used: used, marks: MARKS });
var CX = /var CX_ACTIONS = (\[[^\]]*\])/.exec(read('venueplay/app/hq.html') || '');
check("hq.html's CX_ACTIONS (the Cancelled tab, open to staff) is inside the marks", !!CX && listOf(CX[1]).length === 7 && listOf(CX[1]).every(function (a) { return MARKS.indexOf(a) !== -1; }), CX && CX[1]);
function sig(r) { return r.actions ? r.actions.join(',') : 'ALL'; }
var paneSigs = OWNER_PANES.map(sig).sort();
var WANT_PANES = ['ALL', 'ALL', 'ALL', 'group_night_billed,group_night_unbilled', 'paper_suspect_trivia,paper_declared',
                  'signup_flagged,optin_approved,optin_revoked', 'signup_flagged,optin_approved,optin_revoked'].sort();
check('the audit reads outside the marks are exactly the known owner/accounts panes (Audit tab x3, Flagged x2, group nights billed, paper play): a new one fails here until it is placed',
      paneSigs.join('|') === WANT_PANES.join('|') && OWNER_PANES.every(function (r) { return r.file === 'app/hq.html'; }), OWNER_PANES.map(function (r) { return r.file + ':' + r.line + ' ' + sig(r); }));
var HQ = read('venueplay/app/hq.html') || '';
check('...each of which hq.html already keeps from staff: Audit, Flagged and Players & privacy hidden and the paper list off for any role but owner/accounts',
      HQ.indexOf('if(!(S.adminRole==="owner"||S.adminRole==="accounts")){ [\'audit\',\'flagged\',\'privacy\'].forEach(') !== -1 &&
      /\[\'audit\',\'flagged\',\'privacy\'\][^\n]*show\("paperWrap", false\); \}/.test(HQ));
check('...and the group nights billed marks are read only behind canBilling()',
      HQ.indexOf('function loadGroupUnbilledBadge(){\n    if(!canBilling()) return') !== -1 && HQ.indexOf('function runGroupOverage(){\n    if(!canBilling()) return;') !== -1);
check('the whole Team list is read in two places only (loadAll, after Add): the one staff loss, named in the migration header',
      TEAM.length === 2 && TEAM.every(function (r) { return r.file === 'app/hq.html' && !r.self; }) && /a staff login now sees only its own row there/.test(SQL),
      TEAM.map(function (r) { return r.file + ':' + r.line; }));

print('');
if (fails) { print(fails + ' FAILED'); print((ran - fails) + ' of ' + ran + ' checks passed'); }
else print('ALL ' + ran + ' CHECKS PASSED');
