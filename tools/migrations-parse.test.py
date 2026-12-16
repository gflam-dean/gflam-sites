#!/usr/bin/env python3
"""EVERY MIGRATION PARSES AS POSTGRES BEFORE DEAN IS HANDED IT.

19 Oct 2026: migration 106 failed in the Supabase editor (42601 at line 294) on a stray
duplicate line of FAQ text. No test had ever PARSED a migration; Dean found it by running it.

This hands every VenuePlay and PartyPlay migration to libpg_query (pglast), the parser
Postgres itself uses, statement by statement, and every plpgsql function body to the
plpgsql parser as well. It cannot say a migration is RIGHT (there is no database here), only
that Postgres will read it. Then it checks the shape of migration 107 (the unlimited nights
switch) from the parse tree rather than by word search:
  - the column is a boolean, not null, default false, on public.vp_venues
  - the guard trigger is BEFORE, FOR EACH ROW, on INSERT and on UPDATE OF weekly_limit_off
  - the guard function lets the service role and a platform admin through, and puts the old
    value back for anybody else (assignment new.weekly_limit_off := old.weekly_limit_off)
  - it is NOT security definer (RLS-BASELINE.json lists definer functions; this adds none)
And the same of migration 110 (the one-night pass): its seven vp_venues columns and
vp_sessions.console_holders, a guard trigger on INSERT and UPDATE OF every pass column, a guard
that puts every one back for a venue login, and no security definer.
And migration 111 (HQ chooses the website logos, 20 Oct 2026): default false, the two venues
Dean chose and nobody else, an audit row per change, and the same guard.

    python3 tools/migrations-parse.test.py
"""
import glob, io, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PASS, FAIL = [0], [0]


def ok(label, good, detail=''):
    if good:
        PASS[0] += 1
        print('  PASS  %s%s' % (label, ('  (%s)' % detail) if detail else ''))
    else:
        FAIL[0] += 1
        print('  FAIL  %s%s' % (label, ('  (%s)' % detail) if detail else ''))


try:
    import pglast
    from pglast.stream import RawStream
except Exception as e:  # pragma: no cover
    print('  FAIL  pglast is not installed (python3 -m pip install --user pglast): %s' % e)
    print('0 of 1 checks passed')
    sys.exit(1)

files = sorted(glob.glob(os.path.join(ROOT, 'venueplay-backend', 'supabase', '*.sql'))) + \
        sorted(glob.glob(os.path.join(ROOT, 'partyplay-backend', 'supabase', '*.sql')))
bad_sql, bad_pl, funcs = [], [], 0
trees = {}
for f in files:
    src = io.open(f, encoding='utf-8').read()
    try:
        stmts = pglast.parse_sql(src)
    except Exception as e:
        bad_sql.append('%s: %s' % (os.path.basename(f), str(e)[:120]))
        continue
    trees[os.path.basename(f)] = stmts
    for x in stmts:
        n = x.stmt
        if type(n).__name__ != 'CreateFunctionStmt':
            continue
        lang = [o.arg.sval for o in (n.options or ()) if o.defname == 'language']
        if lang and lang[0] == 'plpgsql':
            funcs += 1
            try:
                pglast.parse_plpgsql(RawStream()(x))
            except Exception as e:
                bad_pl.append('%s: %s' % (os.path.basename(f), str(e)[:120]))
ok('every migration parses as Postgres SQL', not bad_sql and len(files) > 100,
   '; '.join(bad_sql[:3]) if bad_sql else '%d files' % len(files))
ok('every plpgsql function body parses', not bad_pl and funcs > 10,
   '; '.join(bad_pl[:3]) if bad_pl else '%d function bodies' % funcs)

# ---- migration 107 -----------------------------------------------------------------
M = 'venueplay-107-unlimited-nights-switch.sql'
st = trees.get(M)
ok('migration 107 is present and parses', st is not None)
st = st or []


def kind(x):
    return type(x.stmt).__name__


col = None
for x in st:
    if kind(x) == 'AlterTableStmt' and x.stmt.relation.relname == 'vp_venues':
        for c in x.stmt.cmds:
            d = getattr(c, 'def_', None)
            if d is not None and type(d).__name__ == 'ColumnDef' and d.colname == 'weekly_limit_off':
                col = d
tname = '.'.join(n.sval for n in col.typeName.names) if col else ''
cons = [type(c).__name__ + ':' + str(c.contype) for c in (col.constraints or ())] if col else []
default_false = False
if col:
    for c in col.constraints or ():
        if 'DEFAULT' in str(c.contype) and c.raw_expr is not None:
            default_false = 'false' in RawStream()(c.raw_expr).lower() or getattr(getattr(c.raw_expr, 'val', None), 'boolval', None) is False
ok('107 adds vp_venues.weekly_limit_off boolean not null default false',
   col is not None and tname.endswith('bool') and any('NOTNULL' in c for c in cons) and default_false,
   '%s %s' % (tname, cons))

trig = [x.stmt for x in st if kind(x) == 'CreateTrigStmt' and x.stmt.trigname == 'vp_venues_weekly_limit_guard']
t = trig[0] if trig else None
cols = [c.sval for c in (t.columns or ())] if t else []
# pg trigger bits: ROW=1, BEFORE=2, INSERT=4, DELETE=8, UPDATE=16
ok('107 guard trigger is BEFORE, FOR EACH ROW, on vp_venues',
   t is not None and t.relation.relname == 'vp_venues' and t.row and (t.timing & 2) == 2,
   t and ('timing=%s row=%s' % (t.timing, t.row)))
ok('...and fires on INSERT and on UPDATE OF weekly_limit_off',
   t is not None and (t.events & 4) and (t.events & 16) and cols == ['weekly_limit_off'],
   t and ('events=%s columns=%s' % (t.events, cols)))

fn = [x for x in st if kind(x) == 'CreateFunctionStmt' and x.stmt.funcname[-1].sval == 'vp_venues_weekly_limit_guard']
body = ''
definer = None
if fn:
    for o in fn[0].stmt.options or ():
        if o.defname == 'as':
            body = ''.join(a.sval for a in o.arg)
        if o.defname == 'security':
            definer = bool(o.arg.boolval)
low = ' '.join(body.lower().split())
ok('107 guard lets the service role and a platform admin through',
   "coalesce(auth.role(), '') not in ('anon', 'authenticated') or public.vp_is_platform_admin()" in low, low[:160])
ok('...and puts the old value back for a venue login',
   'new.weekly_limit_off := old.weekly_limit_off;' in low and "new.weekly_limit_off := false;" in low, low[-200:])
ok('...and is not security definer (no change to the RLS baseline)', fn and not definer, definer)

# ---- migration 110 (Dean, 20 Oct 2026): the one-night pass, and picking up a running game ----------
M = 'venueplay-110-night-pass-and-console-pickup.sql'
st = trees.get(M)
ok('migration 110 is present and parses', st is not None)
st = st or []
PASS_COLS = ['night_pass_format', 'night_pass_until', 'night_pass_granted_at', 'night_pass_granted_by',
             'night_pass_used_at', 'night_pass_used_format', 'night_pass_used_session']
added = {}
for x in st:
    if kind(x) == 'AlterTableStmt':
        for c in x.stmt.cmds:
            d = getattr(c, 'def_', None)
            if d is not None and type(d).__name__ == 'ColumnDef':
                added[(x.stmt.relation.relname, d.colname)] = '.'.join(n.sval for n in d.typeName.names)
ok('110 adds the seven pass columns to vp_venues and console_holders (jsonb) to vp_sessions',
   all(('vp_venues', c) in added for c in PASS_COLS) and added.get(('vp_sessions', 'console_holders'), '').endswith('jsonb'),
   sorted(added.items()))
trig = [x.stmt for x in st if kind(x) == 'CreateTrigStmt' and x.stmt.trigname == 'vp_venues_night_pass_guard']
t = trig[0] if trig else None
cols = sorted(c.sval for c in (t.columns or ())) if t else []
ok('110 guard trigger is BEFORE, FOR EACH ROW, on INSERT and on UPDATE OF every pass column',
   t is not None and t.relation.relname == 'vp_venues' and t.row and (t.timing & 2) == 2 and (t.events & 4) and (t.events & 16)
   and cols == sorted(PASS_COLS), t and ('timing=%s events=%s columns=%s' % (t.timing, t.events, cols)))
fn = [x for x in st if kind(x) == 'CreateFunctionStmt' and x.stmt.funcname[-1].sval == 'vp_venues_night_pass_guard']
body, definer = '', None
if fn:
    for o in fn[0].stmt.options or ():
        if o.defname == 'as':
            body = ''.join(a.sval for a in o.arg)
        if o.defname == 'security':
            definer = bool(o.arg.boolval)
low = ' '.join(body.lower().split())
ok('110 guard lets only the service role and a platform admin set a pass',
   "coalesce(auth.role(), '') not in ('anon', 'authenticated') or public.vp_is_platform_admin()" in low, low[:160])
missing = [c for c in PASS_COLS if ('new.%s := old.%s;' % (c, c)) not in low or ('new.%s := null;' % c) not in low]
ok('...and puts back (or empties) every pass column for a venue login', not missing, missing)
ok('...and is not security definer (no change to the RLS baseline)', fn and not definer, definer)

# ---- migration 111 (HQ chooses the website logos, 20 Oct 2026) ------------------------
M = 'venueplay-111-hq-chooses-trusted-logos.sql'
st = trees.get(M)
ok('migration 111 is present and parses', st is not None)
st = st or []
dflt = None
for x in st:
    if kind(x) == 'AlterTableStmt' and x.stmt.relation.relname == 'vp_venues':
        for c in x.stmt.cmds:
            if c.name == 'show_logo_on_site' and c.def_ is not None:
                dflt = RawStream()(c.def_).lower()
ok('111 makes show_logo_on_site default false (a new venue is not on the website until HQ chooses it)',
   dflt == 'false', dflt)
# The data step sits in a DO block that runs only while the guard trigger does not exist yet (the
# first run), so re-running 111 can never undo a venue HQ switched on or off since (26 Oct 2026).
upd = ''
for x in st:
    if kind(x) == 'DoStmt':
        for o in x.stmt.args or ():
            if o.defname == 'as':
                upd = ' '.join(o.arg.sval.lower().split())
ok('111 sets the switch to (slug is deepwater-hotel or the-mini-bar) for EVERY venue, with an audit row each, on the FIRST run only',
   "set show_logo_on_site = (slug in ('deepwater-hotel', 'the-mini-bar'))" in upd and ' where show_logo_on_site is distinct from ' in upd
   and 'insert into public.vp_admin_audit' in upd and 'venue_logo_on_site_on' in upd and 'venue_logo_on_site_off' in upd
   and "if not exists (select 1 from pg_trigger where tgrelid = 'public.vp_venues'::regclass and tgname = 'vp_venues_logo_on_site_guard') then" in upd
   and not [x for x in st if kind(x) in ('UpdateStmt', 'InsertStmt')],
   upd[:300])
trig = [x.stmt for x in st if kind(x) == 'CreateTrigStmt' and x.stmt.trigname == 'vp_venues_logo_on_site_guard']
t = trig[0] if trig else None
cols = [c.sval for c in (t.columns or ())] if t else []
ok('111 guard trigger is BEFORE, FOR EACH ROW, on INSERT and UPDATE OF show_logo_on_site',
   t is not None and t.relation.relname == 'vp_venues' and t.row and (t.timing & 2) == 2
   and (t.events & 4) and (t.events & 16) and cols == ['show_logo_on_site'],
   t and ('timing=%s events=%s columns=%s' % (t.timing, t.events, cols)))
fn = [x for x in st if kind(x) == 'CreateFunctionStmt' and x.stmt.funcname[-1].sval == 'vp_venues_logo_on_site_guard']
body, definer = '', None
if fn:
    for o in fn[0].stmt.options or ():
        if o.defname == 'as':
            body = ''.join(a.sval for a in o.arg)
        if o.defname == 'security':
            definer = bool(o.arg.boolval)
low = ' '.join(body.lower().split())
ok('111 guard lets only the service role and a platform admin set it, and puts the old value back for a venue login',
   "coalesce(auth.role(), '') not in ('anon', 'authenticated') or public.vp_is_platform_admin()" in low
   and 'new.show_logo_on_site := old.show_logo_on_site;' in low and 'new.show_logo_on_site := false;' in low, low[:200])
ok('...and is not security definer (no change to the RLS baseline)', fn and not definer, definer)

# ---- migrations run on LIVE are in this folder (15 Dec 2026, Jobs row 670) ----------------
# The 22 Aug rule at the top of MIGRATIONS.md: a migration run on the live database is copied into this folder
# UNCHANGED, or the folder reads as if the database never had it. Three broke it: 204 (Dean pasted it 19 Nov),
# 210 (its columns live since 12 Nov, see below) and 220 (pasted 19 Nov) are in COLUMNS-BASELINE.json and RLS-BASELINE.json
# (both dumped from live) but were only ever on branches. The billing Worker reads vp_prospects.no_contact on every prospect list.
# Each file below is held at the sha256 builds/migration-register.json and MIGRATION-NUMBERS.md recorded (204 = 5decd6a0's
# file, 210 = 76569bb3's, 220 = 289bb6c87's). 220 is the file pasted 19 Nov. 204 is the 796ca974 version by evidence (only it
# has vp_coaster_month_rollup, which 389ba54c7's live dump has; the 18 Nov paste box recomputed to 796ca974). 210 is NOT
# byte for byte what ran: the columns were live by 12 Nov (first COLUMNS dump 565746f6b) from the same statements under
# number 182 (26227255f); 210's header and column comments say 210 where live's say 182. MIGRATIONS.md says the same.
import hashlib, json, re
SUP = os.path.join(ROOT, 'venueplay-backend', 'supabase')
LIVE_RUN_FILES = {
    'venueplay-204-venue-month-counts.sql': '796ca9747fe3ef49a40176b4fc15b0b60b8a94c1aca32afe64b21119c8c2c4b6',
    'venueplay-210-prospect-no-contact.sql': 'fa1ff90274a8fef06a54f308ab43f20715ec6a4f9db88a11914e37d290eca32a',
    'venueplay-220-platform-notice.sql': '911a6738630254e9820e2583a0239ef09b7196f8d56b5b307ab7c5688b5afa8c',
    # 161 (Jobs row 237, 16 Dec 2026): run on LIVE Thu 5 Nov 2026 from fix/venue-rating-8nov 034250161, the file's only
    # version (committed 19:13, read back by 20:50); in this list's before-the-folder names until the route came to main.
    'venueplay-161-venue-ratings.sql': '55538f6b34cb8899c27cd01d38512792506ffa8eee8cc8424ab94d4503e9f401',
}
for name, want in sorted(LIVE_RUN_FILES.items()):
    fp = os.path.join(SUP, name)
    got = hashlib.sha256(open(fp, 'rb').read()).hexdigest() if os.path.isfile(fp) else None
    ok('%s (run on LIVE) is in the folder, as registered' % name[:13], got == want,
       'missing' if got is None else ('sha256 %s, ran as %s' % (got[:8], want[:8]) if got != want else ''))

# Tables and views live had before this folder kept every change (the 22 Aug note): no file here makes them.
# A NEW name in COLUMNS-BASELINE.json with no file that makes it is a migration someone ran on live and kept on a branch.
MADE_BEFORE_THE_FOLDER = set("""
artists contacts experience gflam_customers ops_approvals ops_priorities ops_questions reviews show_artists shows signups
ticket_milestones tour_categories v_drag_bingo_shows v_shows_full v_signups_all v_signups_drag_bingo v_signups_party_hire
v_signups_touring v_signups_vending v_touring_shows v_vp_host_players v_vp_monthly_metering v_vp_session_metering
v_vp_trivia_leaderboard venueplay_founding venues vp_admin_audit vp_billing_usage vp_bingo_games vp_cards vp_claims
vp_discounts vp_games vp_group_invoice_lines vp_group_invoices vp_marketing_optins vp_member_draw_results vp_member_draws
vp_member_rosters vp_members vp_music_games vp_music_plays vp_optin_exports vp_platform_admins vp_players vp_playlist_songs
vp_playlists vp_question_sets vp_questions vp_raffle_entries vp_raffle_games vp_raffle_prizes vp_raffle_results
vp_raffle_schedules vp_screen_slides vp_screens vp_session_events vp_sessions vp_trivia_answers vp_trivia_games
vp_venue_groups vp_venue_settings vp_venue_staff vp_venues
""".split())
baseline = json.load(io.open(os.path.join(SUP, 'COLUMNS-BASELINE.json'), encoding='utf-8'))
all_sql = '\n'.join(io.open(f, encoding='utf-8', errors='replace').read().lower()
                    for f in sorted(glob.glob(os.path.join(ROOT, '*-backend', 'supabase', '*.sql'))))


def made_here(t):
    return re.search(r'create\s+(?:or\s+replace\s+)?(?:materialized\s+)?(?:table|view)\s+(?:if\s+not\s+exists\s+)?'
                     r'(?:"?public"?\.)?"?' + re.escape(t) + r'"?[\s(]', all_sql) is not None


orphans = sorted(t for t in baseline if t not in MADE_BEFORE_THE_FOLDER and not made_here(t))
ok('every table and view live has (COLUMNS-BASELINE.json) is made by a migration file here, or was there before the folder',
   not orphans and len(baseline) > 100, ', '.join(orphans[:6]) if orphans else '%d names' % len(baseline))
stale = sorted(t for t in MADE_BEFORE_THE_FOLDER if t not in baseline or made_here(t))
ok('...and the before-the-folder list names only tables live still has and no file makes', not stale, ', '.join(stale[:6]))
nc = [c for c in baseline.get('vp_prospects', []) if c.startswith('no_contact')]
nc_missing = [c for c in nc if not re.search(r'add\s+column\s+(?:if\s+not\s+exists\s+)?' + c + r'\b', all_sql)]
ok("vp_prospects' four no_contact columns (210, read by the billing Worker) are each added by a file here",
   len(nc) == 4 and not nc_missing, 'live has %s; no file adds %s' % (nc, nc_missing) if nc_missing or len(nc) != 4 else '')

total = PASS[0] + FAIL[0]
print('')
print('%d of %d checks passed' % (PASS[0], total))
EXPECTED = 28   # 28: + 161 (Jobs row 237, 16 Dec 2026)
if total != EXPECTED:
    print('EXPECTED %d checks and ran %d.' % (EXPECTED, total))
    sys.exit(1)
sys.exit(1 if FAIL[0] else 0)
