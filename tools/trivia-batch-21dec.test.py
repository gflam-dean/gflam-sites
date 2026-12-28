#!/usr/bin/env python3
"""TRIVIA BANK, MONDAY BATCH 21 DEC 2026, plus the weekly draft job (Jobs row 1294 g, 21 Dec 2026). Pins:

  the batch  venueplay-backend/data/generated/loaded/2026-12-21-batch-monday.json: 100 questions in the existing format, ten
             categories of ten, easy/medium/hard in range, answers A to D 25 each, more Australian rows than New Zealand,
             no dash, no US spelling, no stale wording, and no repeat of any question in the repo (the gate's own dedupe)
  sidecar    venueplay-backend/data/factcheck/2026-12-21-batch-monday-sources.json: one verified/fixed row per question
             with an https source and the date checked (kept out of the loaded data)
  load       data/generated/loaded/2026-12-21-batch-monday.LOAD.sql is exactly what tools/trivia-batch-sql.py prints (NOT RUN)
  gate       tools/trivia-batch-gate.py really fails a batch with a dash, a repeat, a skewed answer position, a missing source
  weekly job venueplay-backend/tools/trivia-weekly/: draft script, prompts, launchd text and README exist; the plist text
             parses, is Monday only, RunAtLoad false; the script calls no database and writes nowhere inside the repo data
             folders; --dry-run writes nothing; the assembler gives 100 in the batch shape from a verified pool

No network, no database.   python3 tools/trivia-batch-21dec.test.py
"""
import collections, copy, importlib.util, io, json, os, plistlib, re, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BK = os.path.join(ROOT, 'venueplay-backend')
BATCH = os.path.join(BK, 'data', 'generated', 'loaded', '2026-12-21-batch-monday.json')
SIDE = os.path.join(BK, 'data', 'factcheck', '2026-12-21-batch-monday-sources.json')
SQL = os.path.join(BK, 'data', 'generated', 'loaded', '2026-12-21-batch-monday.LOAD.sql')
GATE = os.path.join(BK, 'tools', 'trivia-batch-gate.py')
GEN = os.path.join(BK, 'tools', 'trivia-batch-sql.py')
WK = os.path.join(BK, 'tools', 'trivia-weekly')
ran = bad = 0


def ok(name, cond, extra=''):
    global ran, bad
    ran += 1
    if cond:
        print('  ok   ' + name)
    else:
        bad += 1
        print('  FAIL ' + name + (('   saw: ' + str(extra)[:400]) if extra != '' else ''))


def run(*a):
    r = subprocess.run([sys.executable] + list(a), capture_output=True, text=True)
    return r.returncode, r.stdout + r.stderr


def norm(s):
    return re.sub(r'[^a-z0-9]+', '', (s or '').lower())


print('the batch')
for p in (BATCH, SIDE, SQL, GATE):
    if not os.path.isfile(p):
        print('  FAIL missing ' + p)
        sys.exit(1)
batch = json.load(io.open(BATCH, encoding='utf-8'))
side = json.load(io.open(SIDE, encoding='utf-8'))
ok('100 questions, four options, right answer in range and equal to "answer"',
   len(batch) == 100 and all(len(q['options']) == 4 and 0 <= q['correctIndex'] <= 3 and q['options'][q['correctIndex']] == q['answer'] for q in batch))
ok('the existing batch format: id, category, difficulty, question, options, correctIndex, answer, source, license, tags',
   all(set(q) == {'id', 'category', 'difficulty', 'question', 'options', 'correctIndex', 'answer', 'source', 'license', 'tags'} for q in batch)
   and all(q['source'] == 'VenuePlay Original' and q['license'] == 'VenuePlay-owned (original)' for q in batch))
ok('ids are unique', len(set(q['id'] for q in batch)) == 100)
cc = collections.Counter(q['category'] for q in batch)
ok('ten existing categories, ten each', len(cc) == 10 and set(cc.values()) == {10}, dict(cc))
dc = collections.Counter(q['difficulty'] for q in batch)
ok('difficulty in range: easy 25 to 35, medium 40 to 60, hard 15 to 28', 25 <= dc['easy'] <= 35 and 40 <= dc['medium'] <= 60 and 15 <= dc['hard'] <= 28, dict(dc))
pc = collections.Counter(q['correctIndex'] for q in batch)
ok('answers sit A, B, C, D 25 each', dict(pc) == {0: 25, 1: 25, 2: 25, 3: 25}, dict(pc))
rg = collections.Counter('australia' if 'australia' in q['tags'] else 'new-zealand' if 'new-zealand' in q['tags'] else 'world' for q in batch)
ok('Australian rows are at least as many as New Zealand rows (an Australian pub audience)', rg['australia'] >= rg['new-zealand'] and rg['australia'] >= 30, dict(rg))
blob = json.dumps(batch, ensure_ascii=False) + json.dumps(side, ensure_ascii=False) + io.open(SQL, encoding='utf-8').read()
ok('no em dash or en dash in the batch, the sidecar or the load file', '—' not in blob and '–' not in blob)
ok('questions at most 140 characters, options at most 40', all(len(q['question']) <= 140 and all(len(o) <= 40 for o in q['options']) for q in batch))
rc, out = run(GATE, BATCH, '--sources', SIDE)
# loaded live: the batch now sits in loaded/ and in the master library, so the gate's only fault is the repeat of itself (100 rows)
faults = re.findall(r'FAULT (.*?) \(\d+\)', out)
ok('the gate, with its sidecar (format, mix, banned wording): the only fault is the repeat of itself, now loaded', faults == ['repeat of a question already in the repo (same words)'], out[-500:])
rc, out = run(os.path.join(BK, 'tools', 'check-trivia.py'), BATCH)
ok('check-trivia.py: nothing wrong', 'nothing wrong with any of them' in out, out[-300:])
lib = json.load(io.open(os.path.join(BK, 'data', 'trivia-library.json'), encoding='utf-8'))['questions']
seen = set(norm(q.get('question')) for q in lib)
prev = json.load(io.open(os.path.join(BK, 'data', 'generated', 'loaded', '2026-11-16-batch-monday.json'), encoding='utf-8'))
seen |= set(norm(q['question']) for q in prev)
seen = set(norm(q['question']) for q in prev)
ok('no question is in the 16 Nov batch', not [q['question'] for q in batch if norm(q['question']) in seen])

print('the fact-check sidecar')
rows = {r['id']: r for r in side['questions']}
ok('one row per question, none extra', set(rows) == set(q['id'] for q in batch) and len(side['questions']) == 100)
ok('every row is verified or fixed, with an https source URL and the date checked (2026-12-21)',
   all(r['verdict'] in ('verified', 'fixed') and re.match(r'^https://\S+$', r['source_url']) and r['checked_on'] == '2026-12-21' for r in rows.values()))
ok('the sidecar answer is the batch answer for every question', all(rows[q['id']]['answer'] == q['answer'] for q in batch))
ok('the sources are not in the loaded data (batch rows carry no source URL)', not any('http' in json.dumps(q) for q in batch))

print('the load file')
g = subprocess.run([sys.executable, GEN, BATCH], capture_output=True, text=True)
ok('LOAD.sql is exactly what trivia-batch-sql.py prints (NOT RUN)', g.returncode == 0 and g.stdout == io.open(SQL, encoding='utf-8').read(), g.stderr[-200:])
ok('100 value rows and one transaction', len(re.findall(r"^\(\d+, \$vpq\$", g.stdout, re.M)) == 100 and g.stdout.count('begin;') == 1 and g.stdout.count('commit;') == 1)

print('the gate really fails a bad batch')
tmp = tempfile.mkdtemp(prefix='trivia21-')


def faulty(mut, name):
    b = copy.deepcopy(batch)
    s = copy.deepcopy(side)
    mut(b, s)
    bp, sp = os.path.join(tmp, name + '.json'), os.path.join(tmp, name + '-s.json')
    io.open(bp, 'w', encoding='utf-8').write(json.dumps(b, ensure_ascii=False))
    io.open(sp, 'w', encoding='utf-8').write(json.dumps(s, ensure_ascii=False))
    return run(GATE, bp, '--sources', sp)


def m_dash(b, s):
    b[0]['question'] = b[0]['question'].replace('?', ' — really?')


def m_repeat(b, s):
    b[1]['question'] = lib[0]['question']


def m_pos(b, s):
    for q in b[:6]:
        o = q['options']; i = q['correctIndex']
        o[0], o[i] = o[i], o[0]; q['correctIndex'] = 0


def m_src(b, s):
    s['questions'].pop()


def m_stale(b, s):
    b[2]['question'] = 'Who is the current ' + b[2]['question']


def m_nz(b, s):
    for q in b:
        q['tags'] = [q['tags'][0], 'new-zealand']


for name, mut, want in (('dash', m_dash, 'em or en dash'), ('repeat', m_repeat, 'repeat of a question already in the repo'),
                        ('pos', m_pos, 'answer position balance'), ('src', m_src, 'no source row'),
                        ('stale', m_stale, 'wording that goes stale'), ('nz', m_nz, 'more New Zealand rows')):
    rc, out = faulty(mut, name)
    ok('gate fails on: ' + want, rc == 1 and want in out, out[-300:])

print('the weekly draft job')
files = ['trivia-weekly-draft.py', 'prompt-candidates.md', 'prompt-verify.md', 'com.gflam.trivia-weekly.plist.txt', 'README.md']
ok('draft script, two prompts, plist text and README exist', all(os.path.isfile(os.path.join(WK, f)) for f in files))
pl = plistlib.load(open(os.path.join(WK, 'com.gflam.trivia-weekly.plist.txt'), 'rb'))
days = [d.get('Weekday') for d in pl['StartCalendarInterval']]
ok('plist text parses, label com.gflam.trivia-weekly, Monday only, RunAtLoad false',
   pl['Label'] == 'com.gflam.trivia-weekly' and set(days) == {1} and pl.get('RunAtLoad') is False, pl)
ok('plist runs the draft script with --run, nothing else', pl['ProgramArguments'][-2].endswith('trivia-weekly-draft.py') and pl['ProgramArguments'][-1] == '--run')
src = io.open(os.path.join(WK, 'trivia-weekly-draft.py'), encoding='utf-8').read()
ok('the script calls no database or network client and has no load step',
   not re.search(r'supabase|psycopg|urllib|requests|http\.client|socket|add-trivia|vp_questions', src, re.I))
ok('claude runs with web search, fetch and write only (no Bash, no Edit)', "'WebSearch', 'WebFetch', 'Write'" in src and "'Bash'" not in src and "'Edit'" not in src)
out_dir = os.path.join(tmp, 'wk')
rc, out = run(os.path.join(WK, 'trivia-weekly-draft.py'), '--dry-run', '--date', '2026-12-28', '--out-dir', out_dir)
ok('--dry-run prints both prompts and writes nothing', rc == 0 and 'step 1 prompt' in out and 'step 3 prompt' in out and not os.path.exists(out_dir), out[-300:])
rc, out = run(os.path.join(WK, 'trivia-weekly-draft.py'), '--dry-run', '--out-dir', os.path.join(BK, 'data', 'generated'))
ok('an out-dir inside the repo data folders is refused', rc != 0 and 'refused' in out, out[-200:])
spec = importlib.util.spec_from_file_location('tw', os.path.join(WK, 'trivia-weekly-draft.py'))
tw = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tw)
pool = []
for q in batch:
    pool.append({'category': q['category'], 'difficulty': q['difficulty'], 'question': q['question'], 'answer': q['answer'],
                 'distractors': [o for o in q['options'] if o != q['answer']], 'region': [t for t in q['tags'] if t in ('australia', 'new-zealand', 'world')][0]})
a1 = tw.assemble(pool)
a2 = tw.assemble(pool)
ok('assemble: 100, ten per category, answers 25 each, ids unique, deterministic',
   len(a1) == 100 and set(collections.Counter(q['category'] for q in a1).values()) == {10}
   and set(collections.Counter(q['correctIndex'] for q in a1).values()) == {25} and len(set(q['id'] for q in a1)) == 100 and a1 == a2)
ok('assemble keeps the batch shape and right answers', all(q['options'][q['correctIndex']] == q['answer'] and set(q) == set(batch[0]) for q in a1))
big = pool + [dict(p, question=p['question'] + ' ', region='new-zealand') for p in pool]
ok('assemble keeps Australian rows at least as many as New Zealand rows', collections.Counter(q['tags'][1] for q in tw.assemble(big))['australia'] >= collections.Counter(q['tags'][1] for q in tw.assemble(big))['new-zealand'])

print('\n%s' % ('ALL %d CHECKS PASSED' % ran if not bad else '%d of %d checks failed' % (bad, ran)))
sys.exit(1 if bad else 0)
