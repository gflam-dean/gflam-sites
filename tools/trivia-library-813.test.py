#!/usr/bin/env python3
"""TRIVIA LIBRARY FACT-CHECK, 26 Nov 2026 (INBOX 813 + 815 + 816, one library commit).

Three fact-check batches (reports/trivia-factcheck-batch-26nov.md, batch2, batch3) flagged library questions that were
wrong, stale or garbled. Each change was checked against two reliable sources by the builder (table in
~/venue-enrich/builds/trivia-library-813-26nov.md). This test pins the result in venueplay-backend/data/trivia-library.json:

  - every changed question carries its new wording, options and answer (table-driven, from
    venueplay-backend/data/factcheck/2026-11-26-trivia-813.json, which also keeps every OLD row as history)
  - the answer changed in exactly ONE question (the 2023 World Cup runs record: Kohli, 765); every other change is a
    reword that keeps the same right answer text
  - the six retired questions are gone from the library (so they are not served or seeded), and nothing else left
  - the nine questions the reports could not verify (or that are not the duplicates the report said) are untouched
  - the stale phrases the reports flagged are gone; no em dashes, four options, answer matches
  - ids unique, the bank has exactly 32,787 questions (32,793 before, minus 6 retired), and tools/check-trivia.py is clean

No network, no database.   python3 tools/trivia-library-813.test.py [--lib PATH]
"""
import collections, io, json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BK = os.path.join(ROOT, 'venueplay-backend')
LIB = os.path.join(BK, 'data', 'trivia-library.json')
if '--lib' in sys.argv:
    LIB = sys.argv[sys.argv.index('--lib') + 1]
REC = os.path.join(BK, 'data', 'factcheck', '2026-11-26-trivia-813.json')
ran = bad = 0


def ok(name, cond, extra=''):
    global ran, bad
    ran += 1
    if cond:
        print('  ok   ' + name)
    else:
        bad += 1
        print('  FAIL ' + name + (('   saw: ' + str(extra)[:400]) if extra != '' else ''))


Q = json.load(io.open(LIB, encoding='utf-8'))['questions']
BY = {q['id']: q for q in Q if q.get('id')}
BYQ = {q['question']: q for q in Q}
rec = json.load(io.open(REC, encoding='utf-8'))
CH, RET = rec['changed'], rec['retired']

print('the record of the change')
ok('44 rewords and 1 answer change are recorded (34 on the first pass, 11 from INBOX 822), 6 retirements', len(CH) == 45 and len(RET) == 6, (len(CH), len(RET)))
ANS = [c['id'].rsplit('-', 1)[1] for c in CH if c['kind'] == 'answer-change']
ok('exactly one answer change, and it is the 2023 World Cup runs question', ANS == ['953b6e'], ANS)

print('every changed question has its new words, options and answer')
for c in CH:
    n = c['new']
    q = BY.get(c['id']) if c['id'] else BYQ.get(n['question'])   # a few live rows have no id: found by their new words
    short = c['id'].rsplit('-', 1)[1] if c['id'] else 'no-id ' + n['question'][:28]
    ok('%s is in the library' % short, q is not None)
    if q is None:
        continue
    ok('%s wording' % short, q['question'] == n['question'], q['question'])
    ok('%s options and right option' % short, q['options'] == n['options'] and q['correctIndex'] == n['correctIndex'] and q['options'][q['correctIndex']] == n['answer'] == q.get('answer', n['answer']), (q['options'], q['correctIndex']))

print('a reword keeps the same right answer; only the Kohli row changes its answer')
same = [c for c in CH if c['kind'] == 'reword']
ok('every reword has the old options and the old right answer text (%d rewords)' % len(same), all(c['old']['options'] == c['new']['options'] and c['old']['options'][c['old']['correctIndex']] == c['new']['options'][c['new']['correctIndex']] for c in same))
k = [c for c in CH if c['kind'] == 'answer-change'][0]
ok('Kohli: old answer Tendulkar, new answer Virat Kohli (765 runs, 2023)', k['old']['answer'] == 'Sachin Tendulkar' and k['new']['answer'] == 'Virat Kohli' and '765' in k['new']['question'])
ok('Kohli: Tendulkar stays as a wrong option, Ponting makes way for Kohli', sorted(k['new']['options']) == sorted(['Sachin Tendulkar', 'Virat Kohli', 'Runny McTournament', 'Matthew Hayden']))

print('the six retired questions are gone, and nothing else left')
for r in RET:
    ok('%s is not in the library' % r['id'].rsplit('-', 1)[1], r['id'] not in BY)
ok('the bank has exactly 32,787 questions (32,793 before, 6 retired)', len(Q) == 32787, len(Q))
ok('the twin of each retired duplicate is still in the bank',
   all(i in BY for i in ('what-is-the-highest-mountain-on-the-australian-m-37e58c', 'what-is-the-largest-desert-in-australia-8e7ab8', 'lake-eyre-australia-s-largest-lake-lies-in-which-state-25d4a5', 'the-millau-viaduct-one-of-the-tallest-bridges-in-the-world-s-d63edd')))

print('questions left alone on purpose')
LEFTQ = ['What is the highest posted speed limit in the Northern Territory as of recent years?',
         'What is the name of the largest city in Australia by population?', "What is Australia's largest city by population?"]
LEFT = {
    'who-is-the-youngest-person-ever-to-achieve-egot-status-winni-11a353': 'Who is the youngest person ever to achieve EGOT status, winning all four major awards?',
    'who-is-the-youngest-person-ever-to-achieve-egot-status-1d7a90': 'Who is the youngest person ever to achieve EGOT status?',
    'which-retired-boxer-finished-his-professional-ca-7b8473': 'Which retired boxer finished his professional career with an undefeated 50-0 record?',
    'which-animated-series-holds-the-record-as-the-longest-runnin-b99c5f': 'Which animated series holds the record as the longest-running American primetime scripted television series?',
    'which-wicketkeeper-holds-the-record-for-the-most-test-dismis-2751cf': 'Which wicketkeeper holds the record for the most Test dismissals for Australia?',
    'the-1856-british-guiana-one-cent-magenta-the-world-s-most-va-101d61': "The 1856 British Guiana 'One-Cent Magenta', the world's most valuable stamp, is famously the only known what?",
    'which-spaniard-has-won-the-french-open-a-record-number-of-ti-d23ab8': 'Which Spaniard has won the French Open a record number of times?',
    'roger-federer-won-a-record-number-of-men-s-wimbledon-singles-d2f707': "Roger Federer won a record number of men's Wimbledon singles titles. How many?",
    'bushrangers-most-commonly-targeted-which-type-of-coach-carry-b2c308': 'Bushrangers most commonly targeted which type of coach carrying valuables between goldfields and towns?',
    'the-football-world-cup-trophy-is-currently-known-by-what-nam-66344b': 'The football World Cup trophy is currently known by what name?',
    'how-many-years-is-a-single-term-for-a-president-of-the-unite-06ab87': 'How many years is a single term for a President of the United States?',
    'piz-bernina-the-highest-peak-of-the-eastern-alps-lies-mainly-7b569d': 'Piz Bernina, the highest peak of the eastern Alps, lies mainly in which country?',
}
for i, text in LEFT.items():
    ok('%s untouched' % i.rsplit('-', 1)[1], i in BY and BY[i]['question'] == text, BY.get(i, {}).get('question'))

for t in LEFTQ:
    ok('left alone (unverified or watch): ' + t[:50], t in BYQ, t)

print('the stale wording is gone')
STALE = ['still governs', 'in development', 'currently orbiting', 'record 19 weeks', 'holds a record 19', 'Name the current lead singer',
         'In 2021, which HBO', 'a record number of times in the 2000s', 'now present', 'bursts over 100 km/h', 'now host radio and TV', 'the tallest bridge in the world', 'most Emmy wins by a scripted series',
         'history (as of 2022)', 'in the region of 90 or more', 'Billie Eilish won a record-tying', 'retiring in 2018', 'set a world record for the fastest drinking',
         'ran his world-record time', 'most of the 20th and early 21st', 'the oldest known European artefact']
allq = ' || '.join(q['question'] for q in Q)
for s in STALE:
    ok('no question says "%s"' % s, s not in allq)
ok('no question says Old Town Road holds a record', not [q['id'] for q in Q if 'Old Town Road' in q['question'] and 'record' in q['question']])

print('house rules on the changed rows')
chg = [x for x in ((BY.get(c['id']) if c['id'] else BYQ.get(c['new']['question'])) for c in CH) if x]
ok('no em dash or en dash in a changed row', not [q['id'] for q in chg if re.search(u'[–—]', json.dumps(q, ensure_ascii=False))])
ok('four options each, the answer is the option at correctIndex', all(len(q['options']) == 4 and q['options'][q['correctIndex']] == q.get('answer', q['options'][q['correctIndex']]) for q in chg))
ok('no two identical options', all(len(set(o.strip().lower() for o in q['options'])) == 4 for q in chg))

print('the bank as a whole')
ids = [q['id'] for q in Q if q.get('id')]
ok('every id is unique', len(ids) == len(set(ids)))
keys = collections.Counter(re.sub(r'\W+', '', q['question'].lower()) for q in Q)
ok('no question appears twice (the changed rows did not collide with another)', not [k for k, n in keys.items() if n > 1], [k for k, n in keys.items() if n > 1][:3])
r = subprocess.run([sys.executable, '-I', os.path.join(BK, 'tools', 'check-trivia.py'), LIB], capture_output=True, text=True)
ok('tools/check-trivia.py finds nothing wrong', r.returncode == 0 and 'nothing wrong with any of them' in r.stdout, r.stdout[-300:])

if bad:
    print('%d FAILED, %d run' % (bad, ran))
    sys.exit(1)
print('ALL %d CHECKS PASSED' % ran)
