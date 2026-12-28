#!/usr/bin/env python3
"""TRIVIA BANK, MONDAY BATCH 16 NOV 2026, READY TO LOAD (Jobs row 344, 20 Dec 2026).

The batch (venueplay-backend/data/generated/loaded/2026-11-16-batch-monday.json, c1960076) was fact-checked and never
loaded. Earlier batches went in through venueplay-backend/add-trivia.py (service key in a Terminal, REST appends
to each theme's library set, seq continued, question_count bumped; then the files moved to data/generated/loaded/
and the master library appended: commit e151a98d4, 26 Oct). This pins a paste-once SQL file that does the same
thing in the Supabase SQL editor, so Dean needs no service key in a Terminal:

  - the SQL is exactly what venueplay-backend/tools/trivia-batch-sql.py makes from the batch (no hand edits)
  - one insert row per batch question, words, options, right answer, fine category and difficulty unchanged
  - each row goes to the theme set add-trivia.py would pick (trivia_themes.theme), library sets only
  - safe to run twice: a question whose words are already in a library set is skipped, and question_count goes up
    by what was really added
  - refuses (nothing changed) if a theme has two library sets; makes a missing theme set the way add-trivia.py does
  - no delete, no drop, no update except question_count; one transaction; no em dashes
  - the batch is still clean (check-trivia.py) and still has no repeat of the current master library

No network, no database.   python3 tools/trivia-batch-sql.test.py
"""
import collections, io, json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BK = os.path.join(ROOT, 'venueplay-backend')
BATCH = os.path.join(BK, 'data', 'generated', 'loaded', '2026-11-16-batch-monday.json')
SQL = os.path.join(BK, 'data', 'generated', 'loaded', '2026-11-16-batch-monday.LOAD.sql')
GEN = os.path.join(BK, 'tools', 'trivia-batch-sql.py')
LIB = os.path.join(BK, 'data', 'trivia-library.json')
ran = bad = 0


def ok(name, cond, extra=''):
    global ran, bad
    ran += 1
    if cond:
        print('  ok   ' + name)
    else:
        bad += 1
        print('  FAIL ' + name + (('   saw: ' + str(extra)[:400]) if extra != '' else ''))


def norm(s):
    return re.sub(r'\s+', ' ', (s or '').strip().lower())


sys.path.insert(0, BK)
from trivia_themes import theme  # noqa: E402

batch = json.load(io.open(BATCH, encoding='utf-8'))
print('the batch is still sound')
ok('100 questions, four options each, right answer in range and matching "answer"',
   len(batch) == 100 and all(len(q['options']) == 4 and 0 <= q['correctIndex'] <= 3 and q['options'][q['correctIndex']] == q['answer'] for q in batch))
r = subprocess.run([sys.executable, os.path.join(BK, 'tools', 'check-trivia.py'), BATCH], capture_output=True, text=True)
ok('check-trivia.py on the batch: nothing wrong', 'nothing wrong with any of them' in r.stdout, r.stdout[-300:])
lib = json.load(io.open(LIB, encoding='utf-8'))['questions']
seen = set(norm(q.get('question')) for q in lib)
ok('loaded live: every batch question is in the master library exactly once (appended after the paste)', all(sum(1 for q2 in lib if norm(q2.get('question')) == norm(q['question'])) == 1 for q in batch),
   [q['question'] for q in batch if norm(q['question']) not in seen][:3])

print('the load file exists and is exactly what the generator makes')
ok('generator venueplay-backend/tools/trivia-batch-sql.py exists', os.path.isfile(GEN))
ok('load file data/generated/loaded/2026-11-16-batch-monday.LOAD.sql exists', os.path.isfile(SQL))
if not (os.path.isfile(GEN) and os.path.isfile(SQL)):
    print('\n%d of %d checks failed' % (bad, ran))
    sys.exit(1)
sql = io.open(SQL, encoding='utf-8').read()
g = subprocess.run([sys.executable, GEN, BATCH], capture_output=True, text=True)
ok('the generator prints the committed file byte for byte (no hand edits)', g.returncode == 0 and g.stdout == sql, g.stderr[-300:])

print('every question, unchanged, into the set add-trivia.py would pick')
rows = re.findall(r"^\((\d+), \$vpq\$(.*?)\$vpq\$, \$vpq\$(.*?)\$vpq\$, '(\[.*?\])'::jsonb, (\d), \$vpq\$(.*?)\$vpq\$, '(easy|medium|hard)'\)[,;]?$", sql, re.M)
ok('100 value rows', len(rows) == 100, len(rows))
by = {q['question']: q for q in batch}
bad_rows = []
for ordn, th, qtext, opts, ci, cat, diff in rows:
    q = by.get(qtext)
    o = json.loads(opts.replace("''", "'"))
    if not q or o != q['options'] or int(ci) != q['correctIndex'] or cat != q['category'] or th != theme(q['category']) \
            or diff != (q['difficulty'] if q['difficulty'] in ('easy', 'medium', 'hard') else 'medium'):
        bad_rows.append(qtext)
ok('each row: same words, same options in the same order, same right answer, fine category, add-trivia theme, difficulty', not bad_rows, bad_rows[:3])
ok('the batch order is kept (ord 1..100)', [int(x[0]) for x in rows] == list(range(1, 101)))
ok('theme split is the add-trivia.py split', collections.Counter(x[1] for x in rows) == collections.Counter(theme(q['category']) for q in batch),
   collections.Counter(x[1] for x in rows))
ok('no text contains the $vpq$ quote', not any('$vpq$' in json.dumps(q) for q in batch))

print('safe to paste')
body = re.sub(r'--[^\n]*', '', sql)
low = body.lower()
ok('one transaction: begin; ... commit;', low.count('begin;') == 1 and low.count('commit;') == 1 and low.index('begin;') < low.index('commit;'))
ok('no delete from a real table, no drop of a real table, no truncate, no alter',
   not re.search(r'\bdelete\s+from\s+(public\.)?vp_', low) and not re.search(r'\bdrop\s+(table|column|policy|function)\s+(if\s+exists\s+)?(public\.)?vp_', low)
   and 'truncate' not in low and not re.search(r'\balter\s+table', low))
ok('the only update is question_count on library sets', re.findall(r'\bupdate\s+(\S+)', low) == ['vp_question_sets'] and 'set question_count' in low)
ok('library sets only (visibility library, no owner)', "s.visibility = 'library'" in low and 's.owner_venue_id is null' in low)
ok('skips a question already in a library set (normalised words, as add-trivia.py)', "regexp_replace(btrim(" in low and 'not exists' in low)
ok('refuses on two library sets with one title, nothing changed', 'raise exception' in low and 'nothing was changed' in low)
ok('makes a missing theme set the way add-trivia.py does (library, no owner, active, count 0)',
   re.search(r"insert into vp_question_sets \(title, visibility, owner_venue_id, status, question_count\)", low) is not None)
ok('seq continues after the set\'s current highest', 'max(q.seq)' in low and 'row_number() over (partition by' in low)
ok('question_count goes up by what was really inserted', 'question_count = coalesce(s.question_count, 0) + n.added' in low)
ok('read-back at the end: per theme, how many batch questions are now in the library', low.rstrip().endswith('order by 1;'))
ok('no em dash anywhere in the file', '\u2014' not in sql)
ok('the file says NOT RUN and who runs it', 'NOT RUN' in sql and 'Dean' in sql)

print('each clause is in its own statement (the generator output, not just the file text)')


def scan(text):
    """Split SQL into statements on ; outside quotes. Dollar-quoted text and the $chk$ block are folded to a token.
    Single quotes use the SQL rule: '' is a quote inside a string. Returns (statements, jsonb literals, ok)."""
    t = re.sub(r'(?m)^\s*--[^\n]*\n', '', text)
    t = re.sub(r'\$vpq\$.*?\$vpq\$', '$Q$', t, flags=re.S)
    t = re.sub(r'\$chk\$.*?\$chk\$', '$CHK$', t, flags=re.S)
    stmts, cur, lits, i, n = [], [], [], 0, len(t)
    while i < n:
        c = t[i]
        if c == "'":
            j = i + 1
            while j < n:
                if t[j] == "'":
                    if j + 1 < n and t[j + 1] == "'":
                        j += 2
                        continue
                    break
                j += 1
            if j >= n:
                return stmts, lits, False
            body = t[i + 1:j]
            if t[j + 1:j + 8] == '::jsonb':
                lits.append(body)
            cur.append(t[i:j + 1])
            i = j + 1
            continue
        if c == ';':
            stmts.append(re.sub(r'\s+', ' ', ''.join(cur)).strip())
            cur = []
        else:
            cur.append(c)
        i += 1
    if ''.join(cur).strip():
        stmts.append(re.sub(r'\s+', ' ', ''.join(cur)).strip())
    return stmts, lits, True


stmts, lits, closed = scan(g.stdout)
ok('every quote closes: the file scans to the end with no lone quote left open', closed)
good_lits = 0
for lit in lits:
    try:
        v = json.loads(lit.replace("''", "'"))
        good_lits += isinstance(v, list) and len(v) == 4 and "'" not in lit.replace("''", '')
    except ValueError:
        pass
ok('all 100 options literals are jsonb with every apostrophe doubled (no lone quote)', len(lits) == 100 and good_lits == 100, (len(lits), good_lits))
ok('the two real apostrophes (Th\' Dudes, World\'s Fastest Indian) are doubled in the file',
   "Th'' Dudes" in g.stdout and "World''s Fastest Indian" in g.stdout)
fresh = [x for x in stmts if x.startswith('with fresh as')]
ok('one statement holds the load (with fresh as ... update question_count)', len(fresh) == 1 and 'insert into vp_questions' in fresh[0], len(fresh))
F = fresh[0] if fresh else ''
cte_fresh = F.split('), numbered as')[0]
NORM = "lower(regexp_replace(btrim(%s.question), '\\s+', ' ', 'g'))"
ok('dedupe is not exists in the fresh CTE, never "true or"', 'where not exists (' in cte_fresh and ' true ' not in cte_fresh and ' or ' not in cte_fresh.replace('order by', ''), cte_fresh[-300:])
ok('dedupe compares lower(...) on BOTH sides, the stored question and the batch question',
   (NORM % 'q') + ' = ' + (NORM % 'b') in cte_fresh, cte_fresh[-300:])
ok('dedupe looks only in library sets (visibility, no owner) inside the fresh CTE',
   "where ls.visibility = 'library' and ls.owner_venue_id is null" in cte_fresh)
ok("the fresh join to the theme set is library only (visibility = 'library', no owner, title = theme)",
   "join vp_question_sets s on s.visibility = 'library' and s.owner_venue_id is null and s.title = b.theme where not exists" in cte_fresh, cte_fresh[:300])
ok('seq expression exactly: the set\'s max seq (0 if none) + row_number() per set in batch order',
   'coalesce((select max(q.seq) from vp_questions q where q.set_id = f.set_id), 0) + row_number() over (partition by f.set_id order by f.ord) as seq' in F)
lock = [x for x in stmts if x.startswith('select s.id from vp_question_sets s')]
ok('the theme sets are locked: select ... for update, library sets of the batch themes',
   len(lock) == 1 and lock[0].endswith('for update') and "s.visibility = 'library'" in lock[0] and 'vp_trivia_batch' in lock[0], lock)
ok('the lock comes before the load', stmts.index(lock[0]) < stmts.index(F) if lock and fresh else False)

print('\n%s' % ('ALL %d CHECKS PASSED' % ran if not bad else '%d of %d checks failed' % (bad, ran)))
sys.exit(1 if bad else 0)
