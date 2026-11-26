#!/usr/bin/env python3
"""TRIVIA LIBRARY FACT-CHECK, 26 Nov 2026: THE LIVE FIX LIST (main's order 823), one library branch.

Main's work list is reports/trivia-live-fixes-26nov.csv (60 live rows: 50 reword, 10 retire) plus the decisions in
reports/trivia-live-disagreements-26nov.md. It supersedes INBOX 813/815/816/820-822. This test pins the result in
venueplay-backend/data/trivia-library.json, table-driven from venueplay-backend/data/factcheck/2026-11-26-trivia-813.json
(which also keeps every OLD row as history):

  - every reworded question carries its new words; options, order and the right answer are UNCHANGED (no answer changes)
  - every retired question is gone (so it is not served or seeded), and nothing else left
  - the ONE answer change we propose (2023 World Cup runs: Kohli, 765) is NOT in the library: main's list rewords that row
    and keeps Tendulkar; the proposal sits in the record file as its own labelled block for Dean to decide
  - the questions the reports could not verify are untouched
  - the stale phrases the reports flagged are gone; no em dashes, four options, answer matches; ids unique; check-trivia clean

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
CH, RET, PROP = rec['changed'], rec['retired'], rec['proposed_answer_change']


def short(c):
    return (c['id'] or 'no-id').rsplit('-', 1)[-1] + '/' + (c['live_id'] or 'none')


print("the record of the change (main's 823 list)")
ok('52 rewords and 12 retirements are recorded', len(CH) == 52 and len(RET) == 12, (len(CH), len(RET)))
ok("main's list is covered: 50 CSV rewords + 2 note rewords, 10 CSV retires + 1 note retire + 1 branch extra",
   sum(1 for c in CH if c['source'] == '823 csv' or c['source'] == '823 disagreements note') == 52
   and sum(1 for r in RET if r['source'] == '823 csv') == 10 and sum(1 for r in RET if r['source'] == '823 disagreements note') == 1
   and sum(1 for r in RET if r['source'].startswith('branch extra')) == 1)
ok('every record entry is a reword (there are NO answer changes in the library)', all(c['kind'] == 'reword' for c in CH))

print('every reworded question has its new words, with the options and the right answer untouched')
for c in CH:
    n, o = c['new'], c['old']
    q = BY.get(c['id']) if c['id'] else BYQ.get(n['question'])
    ok('%s is in the library with its new words' % short(c), q is not None and q['question'] == n['question'], q and q['question'])
    if q is None:
        continue
    ok('%s options, order and right answer are the old ones' % short(c),
       q['options'] == o['options'] == n['options'] and q['correctIndex'] == o['correctIndex'] == n['correctIndex']
       and q['options'][q['correctIndex']] == o['answer'] == n['answer'] and q.get('answer', o['answer']) == o['answer'], (q['options'], q['correctIndex']))

print('the retired questions are gone, and nothing else left')
for r in RET:
    ok('%s is not in the library' % short(r), (r['id'] not in BY) if r['id'] else (r['old']['question'] not in BYQ))
ok('the bank has exactly 32,781 questions (32,793 before, 12 retired)', len(Q) == 32781, len(Q))
ok('the twin of each retired duplicate is still in the bank',
   all(i in BY for i in ('what-is-the-highest-mountain-on-the-australian-m-37e58c', 'what-is-the-largest-desert-in-australia-8e7ab8',
                         'lake-eyre-australia-s-largest-lake-lies-in-which-state-25d4a5', 'piz-bernina-is-the-highest-peak-of-which-section-of-the-alps-acdf4a',
                         'the-millau-viaduct-one-of-the-tallest-bridges-in-the-world-s-d63edd')))

print('THE ONE PROPOSED ANSWER CHANGE is outside main list and is not in the library file')
k = PROP['old']
kq = BY.get(PROP['id'])
ok('the Kohli row carries main\'s reword and still answers Sachin Tendulkar', kq is not None and kq['question'] == PROP['main_reword'] and kq['options'][kq['correctIndex']] == 'Sachin Tendulkar', kq and kq['question'])
ok('the proposal says needs Dean and is not applied', 'needs Dean' in PROP['status'] and 'NOT applied' in PROP['status'])
ok('the proposal: Tendulkar to Virat Kohli (765 runs, 2023), Ponting replaced by Kohli, other options kept',
   PROP['new']['answer'] == 'Virat Kohli' and '765' in PROP['new']['question'] and PROP['new']['options'][PROP['new']['correctIndex']] == 'Virat Kohli'
   and sorted(PROP['new']['options']) == sorted(['Sachin Tendulkar', 'Virat Kohli', 'Runny McTournament', 'Matthew Hayden']) and k['answer'] == 'Sachin Tendulkar')
ok('the proposal names at least two reliable sources', len(PROP['sources']) >= 2 and any('icc-cricket.com' in s for s in PROP['sources']) and any('wikipedia.org' in s or 'guinness' in s for s in PROP['sources']))
ok('no library question says Virat Kohli scored 765 (it is not applied)', not [q['id'] for q in Q if q['question'] == PROP['new']['question']])

print('questions left alone on purpose')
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
}
for i, text in LEFT.items():
    ok('%s untouched' % i.rsplit('-', 1)[1], i in BY and BY[i]['question'] == text, BY.get(i, {}).get('question'))
ok('the Northern Territory speed limit question is untouched (unverified, no id)', 'What is the highest posted speed limit in the Northern Territory as of recent years?' in BYQ)

print('the stale wording is gone')
STALE = ['still governs', 'in development', 'currently orbiting', 'record 19 weeks', 'holds a record 19', 'Name the current lead singer',
         'In 2021, which HBO', 'a record number of times in the 2000s', 'now present', 'bursts over 100 km/h', 'now host radio and TV',
         "the world's tallest bridge, is", 'history (as of 2022)', 'in the region of 90 or more', 'Billie Eilish won a record-tying', 'retiring in 2018',
         'set a world record for the fastest drinking', 'ran his world-record time', 'most of the 20th and early 21st', 'the oldest known European artefact',
         'officially renamed from Mount McKinley', 'surname of the current British royal family', 'is the second-largest city in Australia by population']
allq = ' || '.join(q['question'] for q in Q)
for s in STALE:
    ok('no question says "%s"' % s, s not in allq)
ok('no question says Old Town Road holds a record', not [q['id'] for q in Q if 'Old Town Road' in q['question'] and 'record' in q['question']])

print('house rules on the changed rows')
chg = [x for x in ((BY.get(c['id']) if c['id'] else BYQ.get(c['new']['question'])) for c in CH) if x]
ok('no em dash or en dash in a changed row', not [q['question'] for q in chg if re.search(u'[–—]', json.dumps(q, ensure_ascii=False))])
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
