/* A STAFF LOGIN READS ITS OWN STAFF ROW, AN OWNER OR MANAGER THE VENUE'S (audit 28 Dec 2026, A21 S4; migration 279, a draft,
   NOT RUN; ~/venue-enrich/builds/held-host-reads-28dec.md).
     1. reads migration 279: guard, one transaction, the refusals, exactly these changes, the check after, the rollback;
     2. a MODEL of who reads which row, built from the file's own policy and helper text (not Postgres); the old policy is the CONTROL;
     3. every page that reads the table asks for the caller's own row, so nobody loses a page.
   Run from the repo root:  python3 tools/jsc_sandbox.py venueplay-backend/worker/staff-own-row-279.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + JSON.stringify(saw).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }
function strip(sql) { return sql.replace(/--[^\n]*/g, ''); }
function flat(x) { return x.replace(/\s+/g, ' ').trim(); }
var SQL = readFile('venueplay-backend/supabase/venueplay-279-staff-read-own-row.sql'), BASE = JSON.parse(readFile('venueplay-backend/supabase/RLS-BASELINE.json'));

section('1. migration 279');
var g0 = SQL.indexOf('-- VP-STAGING-GUARD-BEGIN'), g1 = SQL.indexOf('-- VP-STAGING-GUARD-END');
check('the TEST guard comes before any statement and names the TEST project', g0 > 0 && g1 > g0 && SQL.slice(g0, g1).indexOf("project_ref = ''rkfaftxgzpsmmrzudlqy''") > 0 && strip(SQL.slice(0, g0)).trim() === '');
check('the header says NOT RUN and names its number', /^-- NOT RUN\. WRITTEN ONLY\./m.test(SQL) && /^-- NUMBER 279:/m.test(SQL));
var live = strip(SQL.slice(g1)).trim();
var pre = (/do \$pre\$([\s\S]*?)\$pre\$;/.exec(live) || [])[1] || '', post = (/do \$post\$([\s\S]*?)\$post\$;/.exec(live) || [])[1] || '';
var mid = live.slice(live.indexOf('$pre$;') + 6, live.indexOf('do $post$'));
check('one transaction: lock_timeout, refusals, the changes, the check, commit, schema reload', /^begin;\s*set local lock_timeout = '3s';\s*do \$pre\$/.test(live) && mid.length > 0 && /\$post\$;\s*commit;\s*notify pgrst, 'reload schema';$/.test(live));
check('it refuses when vp_staff_venue_ids() is not a definer function', /to_regprocedure\('public\.vp_staff_venue_ids\(\)'\) and prosecdef\) then\s*raise exception 'REFUSED/.test(pre));
check('it refuses on an unknown read policy, another table\'s policy, a function or a view that leans on the wide read', (pre.match(/if found is not null then\s*raise exception 'REFUSED/g) || []).length === 4);
var fn = flat((/as \$fn\$([\s\S]*?)\$fn\$;/.exec(mid) || [])[1] || '');
check('the helper is a stable definer function with an empty search_path, for signed-in logins only', /returns setof uuid\s+language sql\s+stable\s+security definer\s+set search_path = ''/.test(mid) && /revoke all on function public\.vp_staff_manage_venue_ids\(\) from public, anon, authenticated;/.test(mid) && !/to anon/.test(mid));
var pol = flat((/create policy vp_venue_staff_own_or_manage_select on public\.vp_venue_staff\s+for select to authenticated\s+using \(([\s\S]*?)\);\s*$/.exec(mid) || [])[1] || '');
var rest = mid.replace(/as \$fn\$[\s\S]*?\$fn\$/, '').split(';').map(flat).filter(Boolean).map(function (x) { return x.split(' ').slice(0, 2).join(' '); });
check('exactly these changes: the helper, its grants and comment, two drops, one policy', rest.join('|') === 'create or|revoke all|grant execute|grant execute|comment on|drop policy|drop policy|create policy', rest);
check('HQ\'s read and insert policies are not named by a change', !/vp_venue_staff_(admin_select|hq_insert)/.test(mid));
check('after the change, inside the transaction: the any-staff read is gone, HQ\'s read and the new one are there, anon may not run the helper', (post.match(/raise exception 'REFUSED/g) || []).length === 3 && /qual ~ 'vp_staff_venue_ids'/.test(post) && /<> 2 then/.test(post));
var back = SQL.slice(SQL.indexOf('-- ROLLBACK'));
check('the rollback puts back the old policy and removes the helper', /create policy vp_venue_staff_host_select on public\.vp_venue_staff for select to authenticated\n--     using \(venue_id in \(select public\.vp_staff_venue_ids\(\)\)\);/.test(back) && /drop function if exists public\.vp_staff_manage_venue_ids\(\);/.test(back));

section('2. who reads which row (a model of the policy text)');
var ROWS = [['owner', 'pub', 'owner'], ['manager', 'pub', 'manager'], ['host', 'pub', 'host'], ['paused host', 'pub', 'host'], ['marketing', 'pub', 'marketing'], ['paused host', 'pub2', 'host'], ['manager', 'pub3', 'host'], ['other', 'pub3', 'owner']]
  .map(function (r) { return { who: r[0], venue: r[1], role: r[2] }; });
var roles = ((/s\.role in \(([^)]*)\)/.exec(fn) || ['', ''])[1].match(/\w+/g)) || [], mineOnly = /where s\.auth_user_id = auth\.uid\(\)/.test(fn);
var own = /(^|or )auth_user_id = \(select auth\.uid\(\)\)/.test(pol), manage = /or venue_id in \(select public\.vp_staff_manage_venue_ids\(\)\)$/.test(pol), wide = /vp_staff_venue_ids/.test(pol);
function venues(who, rs) { return ROWS.filter(function (r) { return (!mineOnly || r.who === who) && (!rs || !rs.length || rs.indexOf(r.role) >= 0); }).map(function (r) { return r.venue; }); }
function sees(who, old) { return ROWS.filter(function (r) { return (old || wide) ? venues(who, null).indexOf(r.venue) >= 0 : (own && r.who === who) || (manage && venues(who, roles).indexOf(r.venue) >= 0); }).map(function (r) { return r.who + '@' + r.venue; }).join(', '); }
var ALL = 'owner@pub, manager@pub, host@pub, paused host@pub, marketing@pub';
check('CONTROL, the old policy: a paused host reads every row at the pub (the hole)', sees('paused host', true) === ALL + ', paused host@pub2', sees('paused host', true));
check('a paused host: its own rows only', sees('paused host') === 'paused host@pub, paused host@pub2', sees('paused host'));
check('a host: its own row only', sees('host') === 'host@pub', sees('host'));
check('a marketing login: its own row only', sees('marketing') === 'marketing@pub', sees('marketing'));
check('the owner: every row at the pub', sees('owner') === ALL, sees('owner'));
check('a manager: every row where it manages, its own row where it only hosts', sees('manager') === ALL + ', manager@pub3', sees('manager'));
check('a login with no staff row: nothing', sees('stranger') === '', sees('stranger'));

section('3. no page needs more');
var READS = { 'venueplay/app/vp-session.js': 1, 'venueplay/app/settings.html': 1, 'venueplay/app/vp-gamesetup.js': 1 };
Object.keys(READS).forEach(function (p) {
  var s = readFile(p), at = s.split('.from("vp_venue_staff")').slice(1).map(function (x) { return x.slice(0, 220); });
  check(p + ': its read of the table is the caller\'s own row', at.length === READS[p] && at.every(function (x) { return /^\s*\.select\("[a-z_,]+"\)\s*\.eq\("auth_user_id", (uid|ctx\.user\.id)\)/.test(x); }), at);
});
var ob = readFile('venueplay/app/onboard.html').split('.from("vp_venue_staff")').slice(1);
check('onboard.html (HQ) only inserts, and asks for no row back', ob.length === 1 && /^\.insert\(\{[\s\S]*?\}\)\.then\(/.test(ob[0]));
var others = ['venueplay/app/index.html', 'venueplay/app/hq.html', 'venueplay/app/billing.html', 'venueplay/app/host-plan.html', 'venueplay/app/trivia/host.html', 'venueplay/app/musical/host.html', 'venueplay/app/raffle/host.html', 'venueplay/app/members/host.html']
  .filter(function (p) { return readFile(p).indexOf('from("vp_venue_staff")') >= 0; });
check('the home, HQ, billing, host plan and game consoles never read it', others.length === 0, others);
var P = BASE.policies, set = Object.keys(P).filter(function (k) { return k.indexOf('vp_venue_staff.') !== 0 && /vp_venue_staff/.test(P[k].using + P[k].with_check); });
check('the two other policies that read it (venue settings) read the caller\'s own row', set.sort().join() === 'vp_venue_settings.vp_venue_settings_manager_insert,vp_venue_settings.vp_venue_settings_manager_update' && set.every(function (k) { return /s\.auth_user_id = auth\.uid\(\)/.test(P[k].using + P[k].with_check); }), set);
check('vp_staff_venue_ids() is a definer function on live, so the policies on it do not pass through this one', !!BASE.security_definer_functions['vp_staff_venue_ids()']);
print(''); print(bad ? bad + ' of ' + ran + ' CHECKS FAILED' : 'ALL ' + ran + ' CHECKS PASSED');
if (bad) throw new Error('failed');
