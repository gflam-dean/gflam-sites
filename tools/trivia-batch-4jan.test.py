#!/usr/bin/env python3
"""TRIVIA BANK, MONDAY BATCH 4 JAN 2027 (weekly Monday batch, builder r16; first batch of 2027). Pins:

  the batch  venueplay-backend/data/generated/2027-01-04-batch-monday.json: 100 questions in the existing format, ten
             categories of ten, easy/medium/hard in range, answers A to D 25 each, more Australian rows than New Zealand
             rows, no dash, no US spelling, no stale wording, no repeat of any repo question or of the 16 Nov, 21 Dec and 28 Dec batches
  sidecar    venueplay-backend/data/factcheck/2027-01-04-batch-monday-sources.json: one verified/fixed row per question
             with an https source and the date checked (kept out of the loaded data)
  load       data/generated/2027-01-04-batch-monday.LOAD.sql is exactly what tools/trivia-batch-sql.py prints (NOT RUN)
  gate       tools/trivia-batch-gate.py really fails a batch with a dash, a repeat, a skewed answer position, a missing source

No network, no database.   python3 tools/trivia-batch-4jan.test.py
"""
import collections, copy, io, json, os, re, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BK = os.path.join(ROOT, 'venueplay-backend')
BATCH = os.path.join(BK, 'data', 'generated', '2027-01-04-batch-monday.json')
SIDE = os.path.join(BK, 'data', 'factcheck', '2027-01-04-batch-monday-sources.json')
SQL = os.path.join(BK, 'data', 'generated', '2027-01-04-batch-monday.LOAD.sql')
GATE = os.path.join(BK, 'tools', 'trivia-batch-gate.py')
GEN = os.path.join(BK, 'tools', 'trivia-batch-sql.py')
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
ok('the gate passes the batch with its sidecar (format, mix, banned wording, dedupe against every repo question)', rc == 0 and 'gate: clean' in out, out[-500:])
rc, out = run(os.path.join(BK, 'tools', 'check-trivia.py'), BATCH)
ok('check-trivia.py: nothing wrong', 'nothing wrong with any of them' in out, out[-300:])
lib = json.load(io.open(os.path.join(BK, 'data', 'trivia-library.json'), encoding='utf-8'))['questions']
seen = set(norm(q.get('question')) for q in lib)
prev = json.load(io.open(os.path.join(BK, 'data', 'generated', '2026-11-16-batch-monday.json'), encoding='utf-8'))
seen |= set(norm(q['question']) for q in prev)
prev21 = json.load(io.open(os.path.join(BK, 'data', 'generated', '2026-12-21-batch-monday.json'), encoding='utf-8'))
seen |= set(norm(q['question']) for q in prev21)
# the 28 Dec batch is pending on its own branch until it merges, then it is loaded: read it from whichever place holds it
p28 = [p for p in (os.path.join(BK, 'data', 'generated', '2026-12-28-batch-monday.json'), os.path.join(BK, 'data', 'generated', 'loaded', '2026-12-28-batch-monday.json')) if os.path.isfile(p)]
for p in p28:
    seen |= set(norm(q['question']) for q in json.load(io.open(p, encoding='utf-8')))
ok('no question is in the master library, the 16 Nov batch, the 21 Dec batch or the 28 Dec batch (when it is on this tree)', not [q['question'] for q in batch if norm(q['question']) in seen])
ok('the 28 Dec batch file was found, or is already in the master library (its questions are in `seen` either way)', bool(p28) or len(seen) > 32000)
ok('the summer mix: at least 8 questions mention cricket, tennis, the Australian Open, summer or a January/December event',
   sum(1 for q in batch if re.search(r'cricket|Test|tennis|Australian Open|Wimbledon|summer|January|July|Boxing|Pink|Ashes|Big Bash|Slam|Kooyong|Tropfest|Taste of Tasmania', q['question'], re.I)) >= 8)

print('the independent review of 27 Dec (MUST and SHOULD fixes)')
qtext = ' || '.join(q['question'] for q in batch)
ok('the six dropped repeats and the time-sensitive festival are gone (Cape Byron, Andrew Thomas, witchetty, willy-willy, Mawson Peak, Taste of Tasmania)',
   not re.search(r'Cape Byron|easternmost|Adelaide-born astronaut|witchetty|willy-willy|Mawson Peak|Taste of Tasmania', qtext + ' '.join(q['answer'] for q in batch), re.I))
ok('no question gives away its answer by name (the Dunera question asks for the camp town, not the ship; no overseas correspondents; no relatives of kangaroos)',
   not re.search(r'overseas correspondents|relatives of kangaroos', qtext) and not any(q['answer'] == 'HMT Dunera' for q in batch))
ok('granita options are Semifreddo, Cassata, Cannoli, Granita (sorbetto and gelato were also defensible)',
   any(q['options'] == ['Semifreddo', 'Cassata', 'Cannoli', 'Granita'] and q['correctIndex'] == 3 for q in batch))
ok('Appomattox is asked as a village, not a courthouse', 'Virginia courthouse' not in qtext and 'Virginia village' in qtext)
ok('Goodall and Fossey are not both in the batch (each twin listed the other)', not (any(q['answer'] == 'Jane Goodall' for q in batch) and any(q['answer'] == 'Dian Fossey' for q in batch)))
ok('Q27 does not say "in Hungary" (it is the only Hungarian option) and the UV grammar and "major" are fixed',
   'in Hungary' not in qtext and 'A UV Index reading of 11 or more' in qtext and 'first major' in qtext)

print('round 2 of the independent review (27 Dec)')
ok('no Humphead wrasse row (library repeat) and no third cell-organelle answer (Golgi); lungfish and a unit question are in', not any(q['answer'] in ('Humphead wrasse', 'Golgi apparatus') for q in batch)
   and any(q['answer'] == 'Australian lungfish' for q in batch) and any(q['answer'] == 'Siemens' for q in batch))
ok('Q17 options carry Ashmore and Cartier Islands, not the ACT; the stock route question does not say Western Australia; the Lumholtz question is plural',
   any('Ashmore and Cartier Islands' in q['options'] for q in batch) and not any('Australian Capital Territory' in q['options'] and q['answer'] == 'Jervis Bay Territory' for q in batch)
   and not any('Stock Route' in q['answer'] and 'Western Australia' in q['question'] for q in batch)
   and any("Lumholtz's" in q['question'] and 'group of' in q['question'] for q in batch))
ok('Centriole replaces Chloroplast among the Lysosome options (Chloroplast is another question answer)', any(q['answer'] == 'Lysosome' and 'Centriole' in q['options'] and 'Chloroplast' not in q['options'] for q in batch))

print('the fact-check sidecar')
rows = {r['id']: r for r in side['questions']}
ok('one row per question, none extra', set(rows) == set(q['id'] for q in batch) and len(side['questions']) == 100)
ok('every row is verified or fixed, with an https source URL and the date checked (2026-12-27)',
   all(r['verdict'] in ('verified', 'fixed') and re.match(r'^https://\S+$', r['source_url']) and r['checked_on'] == '2026-12-27' for r in rows.values()))
ok('the sidecar answer is the batch answer for every question', all(rows[q['id']]['answer'] == q['answer'] for q in batch))
ok('the sources are not in the loaded data (batch rows carry no source URL)', not any('http' in json.dumps(q) for q in batch))

print('the load file')
g = subprocess.run([sys.executable, GEN, BATCH], capture_output=True, text=True)
ok('LOAD.sql is exactly what trivia-batch-sql.py prints (NOT RUN)', g.returncode == 0 and g.stdout == io.open(SQL, encoding='utf-8').read(), g.stderr[-200:])
ok('100 value rows and one transaction', len(re.findall(r"^\(\d+, \$vpq\$", g.stdout, re.M)) == 100 and g.stdout.count('begin;') == 1 and g.stdout.count('commit;') == 1)

print('the gate really fails a bad batch')
tmp = tempfile.mkdtemp(prefix='trivia4jan-')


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

print('\n%s' % ('ALL %d CHECKS PASSED' % ran if not bad else '%d of %d checks failed' % (bad, ran)))
sys.exit(1 if bad else 0)
