#!/usr/bin/env python3
"""Every column the code names, asked of the live database. Including the ones
only ever WRITTEN, and the ones inside an order= clause.

WHY THIS EXISTS, and why the tool it supersedes was not enough.

Three faults found on 5 Sep 2026 were all one thing: a column name the database
does not have. PostgREST rejects the WHOLE statement when a name is unknown, and
the code around it turns that error into an empty list or swallows it, so nothing
looks broken:

  pp_licences.activated_days   PATCHed by POST /licence/start in the same body as
                               activated_at. The write failed, activated_at was
                               never set, and NOBODY COULD START A PARTY THEY HAD
                               PAID FOR. Silent for as long as it stood.
  vp_member_draw_results.created_at   an order= clause. The select was rejected,
                               the catch swallowed it, and the members draw
                               announced the RESET jackpot: a room told the winner
                               took $2,400 watched the screen count up to $500.
  vp_games.created_at          HQ's retention panel. vpaSelect turned the
                               rejection into [], so every night ever recorded
                               read "games: 0, abandoned: true".

check-schema.py existed and could not see any of them. Its own docstring says so:
it skips write bodies and runtime-built selects, and it only looks at
venueplay-backend, so PartyPlay was never covered. It also was not wired into the
release gate, so it never ran unless somebody remembered.

WHAT THIS READS
  select=a,b,c            in a query string, however it is concatenated
  order=col.desc          the clause that broke the members draw
  on=col / eq / filters   col=eq.x, col=in.(...), col=is.null and the rest
  WRITE BODIES            object literals handed to sbInsert / sbPatch / sbUpsert
                          and to PartyPlay's sb(env, 't', {method, body})
  supabase-js             .from('t').select('a,b')

A column the probe cannot reach is SKIPPED and counted separately. A skip is not a
pass. It means nobody asked.

  check-columns.py            probe with the public key
  check-columns.py --list     print what it extracted and probe nothing
  check-columns.py --local    no network: check the same pairs against the schema written down

THE LOCAL HALF (12 Nov 2026, INBOX 278). The members list download a left venue sees shipped
asking vp_members for "number" (the column is member_number). This tool, run by the LIVE half,
caught it after the push; nothing in --local looked. --local checks the very same extracted
pairs against venueplay-backend/supabase/COLUMNS-BASELINE.json (every public table and view
and its columns, written from the live database by venueplay-backend/tools/dump-rls-baseline.py)
PLUS what this repo's migrations add (create table, alter table add column), because a branch
may name a column its own migration has not yet put live. A view a migration creates and the
baseline does not list is accepted whole and named as a note. On 12 Nov it read 651 pairs
across the Workers, the pages and PartyPlay with no false alarm.
"""
import sys as _sys_help  # Jobs row 307: --help / -h prints the usage and stops before anything runs
if __name__ == '__main__' and {'-h', '--help'} & set(_sys_help.argv[1:]):
    print(__doc__ or 'no usage written: read the top of ' + _sys_help.argv[0]); _sys_help.exit(0)
import io
import json
import os
import re
import sys
import urllib.error
import urllib.request
import concurrent.futures as cf
import glob

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SUPA = "https://ijkzgmdtwtgfkedqspxm.supabase.co"
GRN, RED, YEL, DIM, OFF = '\033[32m', '\033[31m', '\033[33m', '\033[2m', '\033[0m'

# Not a secret: it is printed in every page on the site.
# THE PUBLIC KEY HAS TWO SHAPES NOW.
# Singapore issued a JWT starting eyJ. Sydney issues the newer publishable format,
# sb_publishable_..., which is not a JWT and does not start with eyJ. This search was
# written for the old one only, so the morning the project moved BOTH checkers that use it
# stopped being able to find a key and reported "the checker itself could not run" - which
# is the one outcome this repo treats as worse than a failure, because the line is not green
# and not red and is easy to scroll past. Found during the cut-over, 12 Sep 2026.
PUBLIC_KEY_RE = r'(?:eyJ[A-Za-z0-9_.-]{80,}|sb_publishable_[A-Za-z0-9_-]{20,})'

def anon_key():
    for p in ('venueplay/play.html', 'partyplay/play.html'):
        try:
            m = re.search(PUBLIC_KEY_RE, io.open(os.path.join(ROOT, p), encoding='utf-8').read())
            if m:
                return m.group(0)
        except Exception:
            pass
    sys.exit("cannot find the anon key in any page")

SKIP_KEYS = {'method', 'body', 'headers', 'signal', 'select', 'order', 'limit', 'offset',
             'apikey', 'authorization', 'prefer', 'content-type', 'on_conflict'}
NOT_A_COLUMN = re.compile(r'^(and|or|not|count|sum|avg|min|max|\*|)$', re.I)


def files():
    out = []
    for base in ('venueplay', 'venueplay-backend', 'partyplay', 'partyplay-backend'):
        d = os.path.join(ROOT, base)
        if not os.path.isdir(d):
            continue
        for dirpath, _, names in os.walk(d):
            if 'node_modules' in dirpath or 'emails' in dirpath:
                continue
            for n in names:
                if n.endswith('.test.js'):
                    continue
                if n.endswith('.js') or n.endswith('.html'):
                    out.append(os.path.join(dirpath, n))
    # ONLY FILES THIS REPO SHIPS. venueplay/worker/ holds three untracked
    # leftovers from the 18 Aug move to venueplay-backend/. They are a month
    # behind the Workers that actually deploy, and on 7 Sep they were the sole
    # reason this tool reported vp_venue_staff.label missing: the live Worker
    # writes display_name and always has. A column named only by dead code is
    # not a missing column, it is a false alarm that outranks the real ones.
    try:
        import subprocess
        r = subprocess.run(['git', 'ls-files', '--others', '--exclude-standard'],
                           capture_output=True, text=True, cwd=ROOT)
        loose = {os.path.abspath(os.path.join(ROOT, l.strip()))
                 for l in r.stdout.splitlines() if l.strip()}
        if loose:
            skipped = [f for f in out if os.path.abspath(f) in loose]
            out = [f for f in out if os.path.abspath(f) not in loose]
            if skipped:
                print('  note  %d untracked file(s) skipped, git does not track them: %s'
                      % (len(skipped), ', '.join(os.path.relpath(f, ROOT) for f in skipped[:4])))
    except Exception:
        pass
    return out


def balanced(src, i):
    """The text inside the parens starting at src[i] == '(', or None."""
    if i >= len(src) or src[i] != '(':
        return None
    d = 0
    for j in range(i, len(src)):
        if src[j] == '(':
            d += 1
        elif src[j] == ')':
            d -= 1
            if d == 0:
                return src[i + 1:j]
    return None


def obj_keys(src, i):
    """Keys of the object literal starting at src[i] == '{'. One level only."""
    if i >= len(src) or src[i] != '{':
        return []
    d, j, keys = 0, i, []
    while j < len(src):
        c = src[j]
        if c == '{':
            d += 1
            if d == 1:
                seg_start = j + 1
        elif c == '}':
            d -= 1
            if d == 0:
                seg = src[seg_start:j]
                # top-level keys only: drop nested braces
                flat, dd = [], 0
                for ch in seg:
                    if ch in '{[(':
                        dd += 1
                    elif ch in '}])':
                        dd -= 1
                    flat.append(ch if dd == 0 else ' ')
                for m in re.finditer(r"(?:^|,)\s*(?:'([A-Za-z_]\w*)'|\"([A-Za-z_]\w*)\"|([A-Za-z_]\w*))\s*:", ''.join(flat)):
                    keys.append(m.group(1) or m.group(2) or m.group(3))
                return keys
        j += 1
    return keys


def extract(path):
    """[(table, column, why)] for one file."""
    src = io.open(path, encoding='utf-8', errors='replace').read()
    src = re.sub(r'/\*.*?\*/', '', src, flags=re.S)
    src = re.sub(r'^\s*//.*$', '', src, flags=re.M)
    found = []

    # 1. Worker helpers, bounded to their OWN call.
    #
    # The first version scanned a fixed window past each call, so it swallowed the
    # NEXT call's columns and filed them under this table: 288 "missing" columns,
    # nearly all of them real columns on a different table
    # (vp_venues.stripe_customer_id belongs to venueplay_founding). A check with a
    # 45% false-positive rate buries the three real ones. So walk to the matching
    # close paren and look only inside.
    for m in re.finditer(r"\b(?:sbGet|sbInsert|sbPatch|sbUpsert|sbDelete|vpaSelect|vpaInsert|vpaPatch|sb)\s*\(", src):
        call = balanced(src, src.index('(', m.start()))
        if call is None:
            continue
        tm = re.match(r"\s*env\s*,\s*['\"]([a-z_]+)(\?[^'\"]*)?['\"]", call)
        if not tm:
            continue
        table = tm.group(1)
        if tm.group(2):
            found += from_query(table, tm.group(2))
        rest = call[tm.end():]
        for q in re.findall(r"['\"]([^'\"]*(?:select=|order=|=eq\.|=in\.|=is\.|=neq\.|=lt\.|=gt\.)[^'\"]*)['\"]", rest):
            found += from_query(table, q)
        # a write body inside THIS call only
        for bm in re.finditer(r"\{", rest):
            keys = obj_keys(rest, bm.start())
            if keys:
                for k in keys:
                    if k.lower() not in SKIP_KEYS:
                        found.append((table, k, 'write body'))
                break
        # PartyPlay wraps the body: sb(env,'t',{method:'PATCH', body: JSON.stringify({...})})
        jm = re.search(r"JSON\.stringify\(\s*\[?\s*(\{)", rest)
        if jm:
            for k in obj_keys(rest, jm.start(1)):
                if k.lower() not in SKIP_KEYS:
                    found.append((table, k, 'write body'))

    # 2b. helpJunkSeen(env, 'table', 'col=' + x + '&or=(a.' + x + ',b.' + x + ')&select=id'):
    # the query is built from several string pieces, so read the column names out of the pieces
    # (a leading `col=`, `or=(col.` and `,col.` forms, and `select=`). It was blind to these (27 Nov).
    for m in re.finditer(r"\bhelpJunkSeen\s*\(", src):
        call = balanced(src, src.index('(', m.start()))
        if call is None:
            continue
        tm = re.match(r"\s*env\s*,\s*'([a-z_]+)'", call)
        if not tm:
            continue
        table = tm.group(1)
        for lit in re.findall(r"'((?:[^'\\]|\\.)*)'", call[tm.end():]):
            for sm in re.finditer(r'select=([^&]*)', lit):
                found += select_cols(table, sm.group(1))
            for cm in re.finditer(r'(?:^|&)([A-Za-z_]\w*)=', lit):
                if cm.group(1) not in ('select', 'limit', 'order', 'or', 'and'):
                    found.append((table, cm.group(1), 'filter'))
            for cm in re.finditer(r'(?:or=\(|^,)([A-Za-z_]\w*)\.', lit):
                found.append((table, cm.group(1), 'filter'))

    # 3. supabase-js .from('t').select('a,b')
    #
    # Bounded to THIS chain. A fixed 300-char tail ran into the next .from() in an
    # array of queries and filed its columns under the wrong table: it reported
    # vp_venue_groups.period_month when the code says
    # .from("vp_billing_usage").order("period_month"). Stop at the next .from( or
    # the end of the statement, whichever comes first.
    for m in re.finditer(r"\.from\(\s*['\"]([a-z_]+)['\"]\s*\)", src):
        table = m.group(1)
        tail = src[m.end():m.end() + 400]
        for stop in (tail.find('.from('), tail.find(';')):
            if stop > 0:
                tail = tail[:stop]
        sel = re.search(r"\.select\(\s*['\"]([^'\"]*)['\"]", tail)
        if sel:
            found += from_query(table, 'select=' + sel.group(1))
        for om in re.finditer(r"\.(?:order|eq|neq|gt|lt|gte|lte|is|in)\(\s*['\"]([A-Za-z_]\w*)['\"]", tail):
            found.append((table, om.group(1), 'filter'))

    # 4. Raw REST urls: /rest/v1/table?select=...
    for m in re.finditer(r"/rest/v1/([a-z_]+)\?([^'\"`\s]*)", src):
        found += from_query(m.group(1), m.group(2))

    out = []
    for t, c, why in found:
        c = c.strip()
        if not c or NOT_A_COLUMN.match(c) or c.lower() in SKIP_KEYS:
            continue
        if not re.match(r'^[A-Za-z_]\w*$', c):
            continue
        out.append((t, c, why))
    return out


def top_level(sel):
    """Split a PostgREST select on the commas that are not inside brackets."""
    parts, depth, cur = [], 0, ''
    for ch in sel:
        if ch == '(':
            depth += 1
        elif ch == ')':
            depth -= 1
        if ch == ',' and depth == 0:
            parts.append(cur); cur = ''
        else:
            cur += ch
    parts.append(cur)
    return parts


def select_cols(table, sel):
    """Columns a select names, table by table. `vp_questions(seq)` is an EMBEDDED table, not a
    column: it was read as vp_trivia_answers.vp_questions and reported missing (15 Oct 2026),
    while the columns inside it went unchecked. Now the inner columns are checked against the
    embedded table. An alias (q:vp_questions) and a foreign-key hint (vp_questions!fk) are stripped."""
    got = []
    for part in top_level(sel):
        part = part.strip()
        if not part or part == '*':
            continue
        if '(' in part and part.endswith(')'):
            head, inner = part[:part.index('(')], part[part.index('(') + 1:-1]
            embedded = head.split(':')[-1].split('!')[0].strip()
            if embedded:
                got.extend(select_cols(embedded, inner))
            continue
        col = part.split('!')[0].split(':')[-1].split('::')[0].strip()
        if col and col != '*':
            got.append((table, col, 'select'))
    return got


def from_query(table, q):
    got = []
    for m in re.finditer(r'select=([^&\'"]*)', q):
        got.extend(select_cols(table, m.group(1)))
    for m in re.finditer(r'order=([A-Za-z_]\w*)', q):
        got.append((table, m.group(1), 'order'))
    for m in re.finditer(r'(?:^|&)([A-Za-z_]\w*)=(?:eq|neq|gt|gte|lt|lte|is|in|like|ilike|not)\.', q):
        got.append((table, m.group(1), 'filter'))
    return got


def probe(key, table, col):
    url = '%s/rest/v1/%s?select=%s&limit=1' % (SUPA, table, col)
    req = urllib.request.Request(url, headers={'apikey': key, 'authorization': 'Bearer ' + key})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            json.loads(r.read().decode('utf-8', 'replace'))
            return 'ok', ''
    except urllib.error.HTTPError as e:
        try:
            d = json.loads(e.read().decode('utf-8', 'replace'))
        except Exception:
            return 'skip', 'HTTP %s' % e.code
        code, msg = d.get('code'), str(d.get('message') or '')
        if code == '42703' or 'does not exist' in msg:
            return 'missing', msg[:90]
        if code == '42P01' or 'not exist' in msg and 'relation' in msg:
            return 'notable', msg[:90]
        if code == '42501' or 'permission denied' in msg:
            return 'skip', 'no grant for the public key'
        return 'skip', ('%s %s' % (code, msg))[:90]
    except Exception as e:
        return 'skip', str(e)[:60]


def migration_schema():
    """{table: set(columns)} that the repo's migrations create or add, and the views they create."""
    add, views = {}, set()
    for f in sorted(glob.glob(os.path.join(ROOT, 'venueplay-backend', 'supabase', '*.sql')) +
                    glob.glob(os.path.join(ROOT, 'partyplay-backend', '**', '*.sql'), recursive=True)):
        sql = io.open(f, encoding='utf-8', errors='replace').read()
        sql = re.sub(r'--[^\n]*', '', sql)
        sql = re.sub(r'/\*.*?\*/', '', sql, flags=re.S)
        for m in re.finditer(r'create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?\s*\(', sql, re.I):
            body = balanced(sql, m.end() - 1) or ''
            cols = add.setdefault(m.group(1).lower(), set())
            for part in top_level(body):
                w = re.match(r'\s*"?([a-z_][a-z0-9_]*)"?', part, re.I)
                if w and w.group(1).lower() not in ('constraint', 'primary', 'unique', 'foreign', 'check', 'exclude', 'like'):
                    cols.add(w.group(1).lower())
        for m in re.finditer(r'alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?([^;]*);', sql, re.I):
            for c in re.finditer(r'add\s+column\s+(?:if\s+not\s+exists\s+)?"?([a-z_][a-z0-9_]*)"?', m.group(2), re.I):
                add.setdefault(m.group(1).lower(), set()).add(c.group(1).lower())
        for m in re.finditer(r'create\s+(?:or\s+replace\s+)?(?:materialized\s+)?view\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?', sql, re.I):
            views.add(m.group(1).lower())
    return add, views


def local(pairs):
    """The --local half: the same pairs, against the schema written down. No network."""
    bpath = os.path.join(ROOT, 'venueplay-backend', 'supabase', 'COLUMNS-BASELINE.json')
    try:
        base = json.load(io.open(bpath, encoding='utf-8'))
    except Exception as e:
        print('  %sSTOP%s cannot read %s (%s). Write it: python3 venueplay-backend/tools/dump-rls-baseline.py'
              % (RED, OFF, os.path.relpath(bpath, ROOT), type(e).__name__))
        return 2
    add, views = migration_schema()
    # PROVE THE SCHEMA BEFORE BELIEVING A CLEAN RUN: the shipped mistake must read missing, and
    # the real column present. Without this an empty or unreadable baseline passes everything.
    if 'member_number' not in base.get('vp_members', []) or 'number' in base.get('vp_members', []) or len(base) < 50:
        print('  %sSTOP%s the column baseline does not look like the database (vp_members.member_number '
              'missing, a "number" column there, or under 50 tables). Every result would be meaningless.' % (RED, OFF))
        return 2
    print('  %sschema verified%s  %d tables and views from the baseline, %d table(s) touched by migrations\n'
          % (DIM, OFF, len(base), len(add)))
    missing, notable, viewed, okc = [], [], [], 0
    for (t, c) in sorted(pairs):
        have = set(base.get(t, [])) | add.get(t, set())
        if c in have:
            okc += 1
        elif t not in base and t not in add and t in views:
            viewed.append((t, c)); okc += 1
        elif t not in base and t not in add:
            notable.append((t, c))
        else:
            missing.append((t, c))
    for t, c in missing:
        print('  %sMISSING%s %s.%s' % (RED, OFF, t, c))
        for w, why in sorted(pairs[(t, c)])[:3]:
            print('           %s  (%s)' % (w, why))
    for t, c in notable:
        print('  %sNO TABLE%s %s (asked for %s)' % (RED, OFF, t, c))
        for w, why in sorted(pairs[(t, c)])[:2]:
            print('           %s  (%s)' % (w, why))
    if viewed:
        print('  %snote%s %d column(s) of view(s) a migration creates, accepted whole: %s'
              % (DIM, OFF, len(viewed), ', '.join(sorted({t for t, _ in viewed}))))
    print('\n  %d present, %s%d MISSING%s, %d no such table, 0 skipped (local: against the schema written down)'
          % (okc, RED if missing else DIM, len(missing), OFF, len(notable)))
    return 1 if (missing or notable) else 0


def main():
    pairs = {}
    for f in files():
        for t, c, why in extract(f):
            pairs.setdefault((t, c), set()).add((os.path.relpath(f, ROOT), why))
    pairs = {k: v for k, v in pairs.items() if k[0].startswith(('vp_', 'pp_', 'venueplay_', 'v_vp_', 'reviews', 'shows', 'venues', 'signups', 'contacts', 'experience', 'tour_categories', 'ticket_milestones'))}
    print('\n%sCOLUMNS THE CODE NAMES%s  %d pair(s) across %d table(s)'
          % (YEL, OFF, len(pairs), len({t for t, _ in pairs})))
    if '--list' in sys.argv:
        for (t, c), where in sorted(pairs.items()):
            print('   %-34s %-28s %s' % (t, c, sorted(where)[0][1]))
        return 0
    if '--local' in sys.argv:
        return local(pairs)

    key = anon_key()
    # PROVE THE PROBE WORKS BEFORE BELIEVING A CLEAN RUN. A name that cannot exist
    # must come back missing, and one that does must come back ok. Without this the
    # whole run could be a wall of false passes.
    bad_state, _ = probe(key, 'vp_venues', 'a_column_that_cannot_exist')
    good_state, _ = probe(key, 'vp_venues', 'id')
    if bad_state != 'missing' or good_state != 'ok':
        print('  %sSTOP%s the probe itself is not working: a nonsense column came back "%s" '
              'and a real one came back "%s". Every result below would be meaningless.'
              % (RED, OFF, bad_state, good_state))
        return 2
    print('  %sprobe verified%s  a nonsense column reads missing, a real one reads ok\n' % (DIM, OFF))

    results = {}
    with cf.ThreadPoolExecutor(max_workers=12) as ex:
        futs = {ex.submit(probe, key, t, c): (t, c) for (t, c) in pairs}
        for fu in cf.as_completed(futs):
            results[futs[fu]] = fu.result()

    missing = [(k, v) for k, v in results.items() if v[0] == 'missing']
    notable = [(k, v) for k, v in results.items() if v[0] == 'notable']
    skipped = [(k, v) for k, v in results.items() if v[0] == 'skip']
    okc = sum(1 for v in results.values() if v[0] == 'ok')

    for (t, c), (_, msg) in sorted(missing):
        where = sorted(pairs[(t, c)])
        print('  %sMISSING%s %s.%s' % (RED, OFF, t, c))
        for w, why in where[:3]:
            print('           %s  (%s)' % (w, why))
    for (t, c), (_, msg) in sorted(notable):
        print('  %sNO TABLE%s %s (asked for %s)' % (RED, OFF, t, c))

    print('\n  %d present, %s%d MISSING%s, %d no such table, %d skipped'
          % (okc, RED if missing else DIM, len(missing), OFF, len(notable), len(skipped)))
    if skipped:
        tt = sorted({t for (t, _), _ in skipped})
        print('  %sskipped is not a pass. The public key cannot reach: %s%s'
              % (DIM, ', '.join(tt[:8]), OFF))
    return 1 if (missing or notable) else 0


sys.exit(main())
