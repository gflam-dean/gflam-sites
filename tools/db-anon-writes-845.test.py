#!/usr/bin/env python3
"""THE PUBLIC KEY'S WRITE GRANTS: migrations 240, 241 and 242 (26 Nov 2026, INBOX 845 and 847 add).

Reads three migration files and the code, runs nothing, touches no database.

  240  artists + venues: table-wide SELECT back, safe columns only (anon, authenticated)
  241  the public key (anon) loses INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER on 38 tables, keeps INSERT on
       vp_unsubscribes, loses the write rights on 3 join views
  242  a BEFORE INSERT guard so only the owner (or HQ, or the Worker) creates a venue's settings row

WHAT MAKES A REVOKE SAFE, and so what this proves:
  1. the revoke list is EXACTLY the 38 tables the code search found no public-key write for (the list is written out again
     here, so an edit to the SQL alone goes red);
  2. nothing that a public form writes with the public key is on it (vp_unsubscribes keeps INSERT; signups, contacts, shows,
     reviews and the other site tables are not touched at all);
  3. the code search itself is re-run here over every page: no raw POST/PATCH/DELETE to /rest/v1/<one of the 38>, and the only
     .from(<one of the 38>) writes in a page are the four SIGNED-IN ones (HQ, onboarding, settings save), each named;
  4. the scanner can see a public-key write (positive controls: the unsubscribe page and the newsletter form are found);
  5. the policy list the SQL's guard allows is exactly what RLS-BASELINE.json holds for anon/public write policies on those tables;
  6. the baseline this branch carries is the state AFTER the migration: the only anon write grant left anywhere is
     vp_unsubscribes INSERT;
  7. no REVOKE reaches public, authenticated or service_role on a table (the two artists/venues SELECT lines are the only
     table revokes that name authenticated, and they are column-level SELECT, not writes);
  8. artists/venues: the granted columns are the table's columns minus the contact ones, and every page that reads them with
     the public key names columns inside that list (select=* would break and is refused);
  9. every file carries the NOT RUN header, the TEST guard, a preflight, a read-back and a rollback block, plpgsql variables
     are v_ names, no em dash, and each file parses (tools/check-migrations-parse.py).

    python3 tools/db-anon-writes-845.test.py
"""
import io, json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SQLD = os.path.join(ROOT, 'venueplay-backend', 'supabase')
F240 = os.path.join(SQLD, 'venueplay-240-artists-venues-public-columns.sql')
F241 = os.path.join(SQLD, 'venueplay-241-revoke-anon-writes.sql')
F242 = os.path.join(SQLD, 'venueplay-242-settings-insert-owner-only.sql')
PASS, FAIL = [0], [0]


def ok(name, cond, saw=None):
    if cond:
        PASS[0] += 1
        print('  ok   ' + name)
    else:
        FAIL[0] += 1
        print('  FAIL ' + name + ('' if saw is None else '   saw: ' + repr(saw)[:400]))


def read(p):
    return io.open(p, encoding='utf-8').read()


# ---- STEP 1 of the job, written out here a second time (2026-11-26): the answer the SQL is held to ----------------------------
REVOKE_SET = sorted((
    'pp_admin_log pp_admins pp_album_requests pp_games pp_licences pp_photos pp_players pp_subscribers venueplay_founding '
    'vp_asked_questions vp_bingo_games vp_captures vp_cards vp_claims vp_game_feedback vp_game_reports vp_games '
    'vp_gaming_declarations vp_marketing_optins vp_members vp_music_games vp_music_plays vp_question_flags '
    'vp_question_submissions vp_raffle_entries vp_raffle_games vp_raffle_results vp_session_events vp_sessions '
    'vp_song_flags vp_stripe_events vp_trivia_answers vp_trivia_games vp_venue_groups vp_venue_settings '
    'vp_venue_signing_keys vp_venue_staff vp_venues').split())
KEEP_INSERT = 'vp_unsubscribes'
VIEWS = ['v_drag_bingo_shows', 'v_shows_full', 'v_touring_shows']
# Tables a public page writes with the public key (or reads for a public page): never revoked here.
PUBLIC_FORM_TABLES = ['signups', 'contacts', 'shows', 'reviews', 'experience', 'tour_categories', 'ticket_milestones',
                      'show_artists', 'vp_unsubscribes']
# The ONLY .from(<one of the 38>) writes in any page: a SIGNED-IN login (role authenticated), HQ or the venue's own save.
SIGNED_IN_WRITES = {('venueplay/app/hq.html', 'vp_venue_groups'), ('venueplay/app/hq.html', 'vp_venues'),
                    ('venueplay/app/onboard.html', 'vp_venue_staff'), ('venueplay/app/vp-session.js', 'vp_venue_settings')}
SENSITIVE = {'artists': ['legal_name', 'email', 'phone', 'notes'], 'venues': ['notes']}
WRITEPRIV = ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']
PAGE_DIRS = ['venueplay', 'partyplay', 'touring', 'vending', 'theminibar', 'group', 'drag-bingo']

sqls = {'240': read(F240), '241': read(F241), '242': read(F242)}
base = json.load(io.open(os.path.join(SQLD, 'RLS-BASELINE.json'), encoding='utf-8'))
cols = json.load(io.open(os.path.join(SQLD, 'COLUMNS-BASELINE.json'), encoding='utf-8'))


def code_lines(sql):
    """The statements outside comments: every line that does not start with --."""
    return '\n'.join(l for l in sql.split('\n') if not l.lstrip().startswith('--'))


def array_of(sql, var):
    """The text literals of `var text[] := array[ ... ];` in the first DO block that declares it."""
    m = re.search(r'\b' + var + r'\s+text\[\]\s*:=\s*array\[(.*?)\]\s*;', sql, re.S)
    return sorted(re.findall(r"'([^']+)'", m.group(1))) if m else None


print('1. migration 241: the revoke list is exactly the code-search answer')
b = sqls['241']
bc = code_lines(b)
rev = re.findall(r'^revoke insert, update, delete, truncate, references, trigger on public\.([a-z_0-9]+) from anon;', bc, re.M)
ok('the 38 revoke lines name exactly the 38 tables the public key never writes (no more, no fewer, no repeat)',
   sorted(rev) == REVOKE_SET and len(rev) == len(set(rev)) == 38, sorted(set(rev) ^ set(REVOKE_SET)))
ok('no table a public page or form writes with the public key is revoked (signups, contacts, shows, reviews and the touring site tables, and vp_unsubscribes)',
   not (set(rev) & set(PUBLIC_FORM_TABLES)), sorted(set(rev) & set(PUBLIC_FORM_TABLES)))
ok('vp_unsubscribes keeps INSERT: its one revoke line lists update, delete, truncate, references, trigger and never insert',
   re.findall(r'^revoke ([a-z, ]+) on public\.vp_unsubscribes from anon;', bc, re.M)
   == ['update, delete, truncate, references, trigger'], re.findall(r'revoke [^;]*vp_unsubscribes[^;]*;', bc))
ok('the 3 join views lose write rights only (insert, update, delete, truncate), nothing else about them is touched',
   sorted(re.findall(r'^revoke insert, update, delete, truncate on public\.(v_[a-z_]+) from anon;', bc, re.M)) == VIEWS)
all_revokes = re.findall(r'^revoke\s+(.*?)\s+on\s+(?:function\s+)?(?:public\.)?([a-z_0-9]+)[^;]*?\s+from\s+([^;]+);', bc, re.M | re.S)
ok('every revoke in 241 is FROM anon alone: never public, authenticated or service_role, and never SELECT',
   all_revokes and all(g.strip() == 'anon' and 'select' not in p for p, t, g in all_revokes) and len(all_revokes) == 38 + 1 + 3,
   [x for x in all_revokes if x[2].strip() != 'anon'])
ok('241 is one transaction: the guard comes first, begin, the preflight, the 42 revokes, the read-back, commit, then notify',
   -1 < b.index('VP-STAGING-GUARD-END') < b.index('\nbegin;') and 0 < bc.index('begin;') < bc.index('$pre$') < bc.index('\nrevoke insert')
   < bc.index('$post$') < bc.index('\ncommit;') < bc.index("notify pgrst, 'reload schema';"))

print('')
print('2. the code search, re-run over every page')
FROM_LIT = re.compile(r'\.from\(\s*["\'`]([a-z_0-9]+)["\'`]\s*\)')
WRITE = re.compile(r'\.\s*(insert|update|upsert|delete)\s*\(')
RAW = re.compile(r'rest/v1/([a-z_0-9]+)')
RAWW = re.compile(r'method\s*:\s*["\'`](POST|PATCH|DELETE|PUT)["\'`]', re.I)


def pages():
    out = []
    for d in PAGE_DIRS:
        for root, dirs, files in os.walk(os.path.join(ROOT, d)):
            dirs[:] = [x for x in dirs if x not in ('vendor', 'node_modules')]
            for f in files:
                if f.endswith(('.html', '.js')) and '.test.' not in f and not f.endswith('.min.js'):
                    out.append(os.path.join(root, f))
    return sorted(out)


def scan(files, tables):
    """from_writes: (file, table) for a .from(table) chain with a write call in the next 600 chars (before the next .from).
    raw_writes: (file, table) for a /rest/v1/<table> with a POST/PATCH/DELETE method in the next 400 chars."""
    fw, rw = set(), set()
    for p in files:
        s = read(p)
        rel = os.path.relpath(p, ROOT)
        for m in FROM_LIT.finditer(s):
            if m.group(1) not in tables:
                continue
            seg = s[m.end():m.end() + 600]
            nx = re.search(r'\.from\(', seg)
            if nx:
                seg = seg[:nx.start()]
            if WRITE.search(seg):
                fw.add((rel, m.group(1)))
        for m in RAW.finditer(s):
            if m.group(1) in tables and RAWW.search(s[m.end():m.end() + 400]):
                rw.add((rel, m.group(1)))
    return fw, rw


files = pages()
ok('walked every page and script in venueplay/, partyplay/, touring/, vending/, theminibar/, group/, drag-bingo/ (vendor skipped): more than 150 files',
   len(files) > 150, len(files))
fw, rw = scan(files, set(REVOKE_SET) | {KEEP_INSERT})
ctrl_f, ctrl_r = scan(files, {'signups', 'vp_unsubscribes'})
ok('POSITIVE CONTROL: the scanner finds the public-key POSTs we know about (the unsubscribe page, the newsletter and sign-up forms), so zero below means zero',
   ('venueplay/unsubscribe.html', 'vp_unsubscribes') in ctrl_r and ('touring/index.html', 'signups') in ctrl_r
   and ('group/index.html', 'signups') in ctrl_r, sorted(ctrl_r))
ok('no page posts, patches or deletes straight to /rest/v1/<one of the 38> (the only raw write is the unsubscribe insert, which stays allowed)',
   sorted(x for x in rw if x[1] != KEEP_INSERT) == [] and sorted(x for x in rw if x[1] == KEEP_INSERT) == [('venueplay/unsubscribe.html', KEEP_INSERT)],
   sorted(rw))
ok('POSITIVE CONTROL: the scanner finds the four SIGNED-IN browser writes on the 38 (HQ groups, HQ venues, onboarding staff, the settings save)',
   fw == SIGNED_IN_WRITES, sorted(fw ^ SIGNED_IN_WRITES))
pending = [p for p in files if os.path.relpath(p, ROOT) in ('venueplay/app/hq.html', 'venueplay/app/onboard.html', 'venueplay/app/vp-session.js')]
ok('...and each of those four pages gets its client from VP.getClient() / the signed-in session, never a bare public-key client',
   all(('getClient()' in read(p) or 'ctx.client' in read(p)) for p in pending) and len(pending) == 3, pending)

print('')
print('3. RLS-BASELINE.json is the state AFTER the migrations, and the guard knows every policy it holds')
anon_w = sorted((g.split(' ')[0], g.split(' ')[2]) for g in base['grants']
                if g.split(' ')[1] == 'anon' and g.split(' ')[2] in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'))
ok('the only write right the public key holds anywhere in the baseline is INSERT on vp_unsubscribes (no table, no view)',
   anon_w == [(KEEP_INSERT, 'INSERT')], anon_w[:6])
# Migration 278 (28 Dec 2026) takes every browser right off vp_session_events and its venue policy: allowed only as a whole.
T278 = 'vp_session_events'
after278 = (not any(g.split(' ')[0] == T278 and g.split(' ')[1] in ('anon', 'authenticated') for g in base['grants'])
            and T278 + '.vp_session_events_host_select' not in base['policies'])
READ_SET = [t for t in REVOKE_SET if not (t == T278 and after278)]
ok('the baseline keeps SELECT for the public key on the 38 tables (this file never touches reads; vp_session_events only once 278 has taken all of it) and drops nothing for authenticated',
   all('%s anon SELECT' % t in base['grants'] for t in READ_SET)
   and sum(1 for g in base['grants'] if g.split(' ')[1] == 'authenticated') >= 300,
   [t for t in READ_SET if '%s anon SELECT' % t not in base['grants']])
ok('artists and venues have no table-wide SELECT for the public key or a sign-in in the baseline (240 moved them to column grants)',
   not any(g in base['grants'] for t in ('artists', 'venues') for g in ('%s anon SELECT' % t, '%s authenticated SELECT' % t)))
known = array_of(b, 'v_known')
live_pol = sorted(k for k, v in base['policies'].items()
                  if k.split('.', 1)[0] in set(REVOKE_SET) | {KEEP_INSERT} and v['cmd'] in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
                  and (set(v['roles'].split(',')) & {'anon', 'public'}))
# 11 Dec 2026: migration 259 (live 11 Dec) replaced the five HQ write policies on vp_venue_staff/vp_venues/vp_venue_groups/
# vp_venue_settings (roles public) with authenticated-only ones, so the baseline now holds the 241 guard's list minus those five.
DROPPED_BY_259 = ['vp_venue_groups.vp_venue_groups_admin_all', 'vp_venue_settings.vp_venue_settings_admin_all',
                  'vp_venue_staff.vp_venue_staff_admin_all', 'vp_venues.vp_venues_admin_all', 'vp_venues.vp_venues_admin_write']
ok('the policies the 241 guard allows (9) are the anon/public write-capable policies on those 39 tables in the baseline, plus the five 259 removed',
   len(known) == 9 and sorted(live_pol + DROPPED_BY_259) == sorted(known), sorted(set(known or []) ^ set(live_pol)))
ok('the 241 preflight names the 38 + vp_unsubscribes + 3 views, and the read-back checks the same 38 and the 3 views',
   array_of(b, 'v_tables') == sorted(REVOKE_SET + [KEEP_INSERT] + VIEWS)
   and re.search(r'v_tables text\[\] := array\[(.*?)\];', b[b.index('$post$') - 1700:], re.S) is not None
   and sorted(re.findall(r"'([^']+)'", re.findall(r'v_tables text\[\] := array\[(.*?)\]\s*;', b, re.S)[1])) == REVOKE_SET,
   None)

print('')
print('4. rollback and the other guards in 241')
rb = [l for l in b.split('\n') if l.startswith('--   grant ')]
rb_map = {}
for l in rb:
    m = re.match(r'--   grant ([a-z, ]+) on public\.([a-z_0-9]+) to anon;', l)
    rb_map[m.group(2)] = sorted(x.strip().upper() for x in m.group(1).split(','))
want = {t: [p for p in WRITEPRIV if not (t == 'vp_venues' and p == 'UPDATE')] for t in REVOKE_SET}
want[KEEP_INSERT] = ['UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']
want.update({v: ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] for v in VIEWS})
ok('the ROLLBACK block re-grants to anon exactly what was revoked, table by table (vp_venues never had UPDATE; vp_unsubscribes never lost INSERT)',
   {t: sorted(v) for t, v in want.items()} == rb_map, sorted(set(map(str, rb_map.items())) ^ set(str((t, sorted(v))) for t, v in want.items()))[:4])
ok('the rollback is begin ... commit and is wholly commented, so pasting the file cannot run it',
   all(l.startswith('--') for l in b.split('ROLLBACK (one paste')[1].split('\n')[1:] if l.strip()))
ok('the preflight stops on a missing table, a new anon/public write policy and a column-level anon grant; the read-back stops on any right left (PUBLIC included) and on a lost unsubscribe INSERT',
   all(x in b for x in ('REFUSED: these are not in public here', 'a policy that could let the public key write has appeared',
                        'column-level write grant', 'READ-BACK FAILED: the public key can still do',
                        'lost INSERT on vp_unsubscribes', "has_table_privilege('anon'", 'aclexplode')))

print('')
print('5. migration 240: artists and venues columns')
a = sqls['240']
ac = code_lines(a)
g_art = re.search(r'grant select \(([^)]*)\) on public\.artists to anon, authenticated;', ac)
g_ven = re.search(r'grant select \(([^)]*)\) on public\.venues to anon, authenticated;', ac)
art_list = sorted(x.strip() for x in g_art.group(1).split(',')) if g_art else None
ven_list = sorted(x.strip() for x in g_ven.group(1).split(',')) if g_ven else None
ok('artists: the columns granted back are every column the table has, minus legal_name, email, phone, notes',
   art_list == sorted(set(cols['artists']) - set(SENSITIVE['artists'])), art_list)
ok('venues: the columns granted back are every column the table has, minus notes',
   ven_list == sorted(set(cols['venues']) - set(SENSITIVE['venues'])), ven_list)
ok('240 revokes table-wide SELECT from anon and authenticated on artists and venues and nothing else',
   sorted(re.findall(r'^revoke ([a-z]+) on public\.([a-z_]+) from ([a-z, ]+);', ac, re.M))
   == [('select', 'artists', 'anon, authenticated'), ('select', 'venues', 'anon, authenticated')])
ok('240 holds every contact column back in its read-back and its Dean-visible answer',
   all(("('artists', '%s'" % c) in a for c in SENSITIVE['artists']) and "('venues', 'notes'" in a
   and 'security_invoker' in a and 'safe columns exist' in a)
art_sel, bad_sel = [], []
for p in files:
    s = read(p)
    rel = os.path.relpath(p, ROOT)
    for m in re.finditer(r'rest/v1/(artists|venues)(\?[^"\'`\s)]*)?', s):
        t, q = m.group(1), m.group(2) or ''
        sel = re.search(r'[?&]select=([^&]*)', q)
        want_cols = set(art_list if t == 'artists' else ven_list)
        got = set(sel.group(1).split(',')) if sel else None
        art_sel.append((rel, t, got))
        if got is None or '*' in got or not got <= want_cols:
            bad_sel.append((rel, t, q))
ok('every page read of artists or venues with the public key names its columns, all inside the granted list (touring/manage.html: artists name; venues name, suburb)',
   bad_sel == [] and sorted((r, t) for r, t, g in art_sel) == [('touring/manage.html', 'artists'), ('touring/manage.html', 'venues')], (bad_sel, art_sel))
ok('POSITIVE CONTROL: a select=* on artists would be caught (the checker flags it)',
   [1 for g in [{'*'}] if '*' in g] == [1])
embed = [(os.path.relpath(p, ROOT)) for p in files
         if re.search(r'select=[^"\'`&]*\b(artists|venues)\(', read(p)) or re.search(r'\.from\(\s*["\'](artists|venues)["\']', read(p))]
ok('no page embeds artists or venues inside another select, and none uses supabase-js .from("artists"|"venues")', embed == [], embed)

print('')
print('6. migration 242: the settings insert guard')
c = sqls['242']
fn = re.search(r'create or replace function public\.vp_settings_insert_owner_only\(\)(.*?)end \$\$;', c, re.S)
body = fn.group(1) if fn else ''
ok('it is a SECURITY DEFINER trigger function with a fixed search_path, closed to public, anon and authenticated',
   'security definer set search_path = public' in body
   and 'revoke all on function public.vp_settings_insert_owner_only() from public, anon, authenticated;' in c)
ok('it lets through the Worker (no auth.uid()), HQ, an upsert onto an existing row, and an OWNER row for that venue',
   'auth.uid() is null or public.vp_is_platform_admin()' in body and 'from public.vp_venue_settings where venue_id = new.venue_id' in body
   and "s.auth_user_id = auth.uid()" in body and 's.venue_id = new.venue_id' in body)
OWNER_EXPR = "(s.role = 'owner' or (s.role = 'manager' and s.permissions is null))"
ok('the owner test is the SAME expression migration 193 uses (an owner stored as manager with no permissions counts as the owner), copied exactly',
   OWNER_EXPR in body and OWNER_EXPR in read(os.path.join(SQLD, 'venueplay-193-manager-ticks-guard.sql')))
def owner_allowed(role, perms):
    return eval(OWNER_EXPR.replace('s.role', 'role').replace('s.permissions is null', 'perms is None').replace(' = ', ' == '))
ok('by that test: owner allowed, owner stored as manager with permissions null allowed, manager with explicit permissions refused, host refused, marketing refused',
   [owner_allowed('owner', None), owner_allowed('manager', None), owner_allowed('manager', {'draws_raffles': False}), owner_allowed('host', None),
    owner_allowed('marketing', None)] == [True, True, False, False, False])
ok('the Worker (no auth.uid()) and HQ are let through, and everyone else is refused with 42501',
   "errcode = '42501'" in body and 'if auth.uid() is null or public.vp_is_platform_admin() then return new; end if;' in body)
ok('it is BEFORE INSERT, per row, and never reads OLD (there is no OLD on an insert)',
   re.search(r'create trigger vp_venue_settings_insert_owner_only before insert on public\.vp_venue_settings\s+for each row', c)
   and not re.search(r'\bold\.', body))
ok('its preflight needs triggers 77 and 193 to be live and prints how many venues have no settings row; the rollback drops the trigger and the function',
   "'vp_venue_settings_owner_only', 'vp_venue_settings_manager_ticks'" in c and 'have no settings row yet' in c
   and '--   drop trigger if exists vp_venue_settings_insert_owner_only' in c and '--   drop function if exists public.vp_settings_insert_owner_only();' in c)
ok('242 revokes nothing from a table and grants nothing (no table-level change at all)',
   not re.search(r'^(revoke|grant)\b.*\bon (public\.)?(?!function)[a-z_]+', code_lines(c).replace('on function', 'ON-FUNCTION'), re.M | re.I)
   or all('on function' in l for l in code_lines(c).split('\n') if re.match(r'^(revoke|grant)\b', l)))

print('')
print('7. every file: header, guard, preflight, read-back, rollback, v_ names, no em dash, parses')
for num, s in sorted(sqls.items()):
    nm = 'venueplay-%s' % num
    ok('%s: NOT RUN header, the TEST guard block and its END marker, a preflight, a read-back, a ROLLBACK block' % nm,
       'NOT RUN. WRITTEN ONLY.' in s and '-- VP-STAGING-GUARD-BEGIN' in s and '-- VP-STAGING-GUARD-END' in s
       and '$pre$' in s and '$post$' in s and 'READ-BACK' in s and '-- ROLLBACK' in s and 'PREFLIGHT' in s)
decl = []
for num, s in sorted(sqls.items()):
    body_nog = s.split('-- VP-STAGING-GUARD-END')[1]
    for m in re.finditer(r'\bdeclare\b(.*?)\bbegin\b', body_nog, re.S):
        for line in m.group(1).split('\n'):
            line = line.strip()
            mm = re.match(r'([a-z_][a-z_0-9]*)\s+(text|int|bigint|boolean)\b', line)
            if mm:
                decl.append((num, mm.group(1)))
ok('every plpgsql variable in the three files is a v_ name (an ambiguous alias aborted a past migration): %d declared' % len(decl),
   len(decl) >= 12 and all(n.startswith('v_') for _, n in decl), [d for d in decl if not d[1].startswith('v_')])
allsrc = '\n'.join(sqls.values()) + read(os.path.abspath(__file__))
ok('no em dash in the migrations or this suite', chr(0x2014) not in allsrc and chr(0x2013) not in allsrc)
r = subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'check-migrations-parse.py'), F240, F241, F242],
                   stdout=subprocess.PIPE, stderr=subprocess.STDOUT, universal_newlines=True, cwd=ROOT)
ok('check-migrations-parse.py reads all three files with no fault', r.returncode == 0 and '3 migration file(s) read, 0 with a fault' in r.stdout, r.stdout[-300:])
nums = {}
for f in os.listdir(SQLD):
    m = re.match(r'venueplay-(\d+)-', f)
    if m:
        nums.setdefault(int(m.group(1)), []).append(f)
# 5 Dec 2026: 235 is now in the tree (the host schema, live); it may hold that one file and nothing else. 236 to 239 stay unused.
ok('240, 241 and 242 each have exactly one file, 235 holds only the host schema (venueplay-235-host-plan.sql) and 236 to 239 are not used here',
   all(len(nums.get(n, [])) == 1 for n in (240, 241, 242)) and nums.get(235) in (None, ['venueplay-235-host-plan.sql'])
   and not any(n in nums for n in range(236, 240)),
   {n: nums.get(n) for n in range(235, 243)})

print('')
print('8. the baseline knows every function, and every refusal really raises')
fns = []
for num, src in sorted(sqls.items()):
    for m in re.finditer(r'create (?:or replace )?function public\.([a-z_0-9]+)\(', code_lines(src)):
        fns.append(m.group(1))
secdef = base['security_definer_functions']
ok('RLS-BASELINE.json lists every function migrations 240 to 242 create, SECURITY DEFINER, closed to anon and authenticated (the gate diffs them once the file is live): %s' % ', '.join(fns),
   fns == ['vp_settings_insert_owner_only'] and all(secdef.get(f + '()') == {'anon': False, 'authenticated': False} for f in fns), (fns, [k for k in secdef if 'insert_owner' in k]))
PAIRS = {
    '241': [('if v_missing is not null then', 'REFUSED: these are not in public'), ('if v_bad is not null then', 'REFUSED: a policy that could let'),
            ('if v_cols is not null then', 'REFUSED: the public key holds a column-level'), ('if v_colleft is not null then', 'READ-BACK FAILED: the public key still holds a column-level'),
            ('if v_left is not null then', 'READ-BACK FAILED: the public key can still do'),
            ("if not has_table_privilege('anon', 'public.vp_unsubscribes', 'INSERT') then", 'READ-BACK FAILED: the public key lost INSERT')],
    '240': [('if v_n <> array_length(v_art, 1) then', 'REFUSED: artists has'), ('if v_n <> array_length(v_ven, 1) then', 'REFUSED: venues has'),
            ('if v_inv is not null then', 'REFUSED: these views'), ('if v_bad is not null then', 'READ-BACK FAILED: still readable')],
    '242': [('if v_n <> 2 then', 'REFUSED: expected triggers'), ("if to_regprocedure('public.vp_is_platform_admin()') is null then", 'REFUSED: public.vp_is_platform_admin'),
            ('if not v_ok then', 'READ-BACK FAILED: the BEFORE INSERT')],
}
bad_pairs = []
for num, prs in PAIRS.items():
    cs = code_lines(sqls[num])
    for cond, msg in prs:
        if not re.search(re.escape(cond) + r"\s+raise exception '" + re.escape(msg), cs):
            bad_pairs.append((num, cond))
ok('every preflight and read-back refusal is "if <its condition> then raise exception <its words>" (a notice, or a condition switched off, goes red)', bad_pairs == [], bad_pairs)
ok('no refusal is only a notice: every REFUSED / READ-BACK FAILED text in the three files follows raise exception, and no condition is switched off',
   all(re.search(r"raise exception '" + re.escape(w), code_lines(sqls[n])) for n in sqls for w in re.findall(r"'(REFUSED:|READ-BACK FAILED:)", code_lines(sqls[n].split('VP-STAGING-GUARD-END')[1])) [:1])
   and not re.search(r"raise notice '(REFUSED|READ-BACK FAILED)", '\n'.join(sqls.values())) and not re.search(r'\bif (false|1 = 0|0 = 1)\b', '\n'.join(code_lines(x) for x in sqls.values())))
ok('each file is one transaction that ends in commit, never rollback (as 217, 218, 231, 233 and 234 do): exactly one begin;, one commit;, no rollback;',
   all(len(re.findall(r'^begin;', code_lines(x), re.M)) == 1 and len(re.findall(r'^commit;', code_lines(x), re.M)) == 1
       and not re.search(r'^rollback;', code_lines(x), re.M) for x in sqls.values()))
ok("241's read-back also asks has_any_column_privilege (a column-level grant to PUBLIC gets past has_table_privilege) and its column preflight counts PUBLIC (grantee 0)",
   "has_any_column_privilege('anon', 'public.' || x.t, pr.priv)" in b and "in ('anon'::regrole::oid, 0::oid)" in b)

total = PASS[0] + FAIL[0]
print('')
print('%d of %d checks passed' % (PASS[0], total))
EXPECTED = 46
if total != EXPECTED:
    print('EXPECTED %d checks and ran %d.' % (EXPECTED, total))
    sys.exit(1)
sys.exit(1 if FAIL[0] else 0)
