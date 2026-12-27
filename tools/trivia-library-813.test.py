#!/usr/bin/env python3
"""TRIVIA LIBRARY FACT-CHECK, 26 Nov 2026: THE LIVE FIX LIST (main's order 823), one library branch.

Main's work list is reports/trivia-live-fixes-26nov.csv (60 live rows: 50 reword, 10 retire) plus the decisions in
reports/trivia-live-disagreements-26nov.md. It supersedes INBOX 813/815/816/820-822. This test pins the result in
venueplay-backend/data/trivia-library.json, table-driven from venueplay-backend/data/factcheck/2026-11-26-trivia-813.json
(which also keeps every OLD row as history):

  - every reworded question carries its new words; options, order and the right answer are UNCHANGED
  - the ONE answer change (2023 World Cup runs: Tendulkar to Kohli, 765 runs; two reliable sources agree; INBOX 828) is applied, with the options and index consistent
  - every retired question is gone (so it is not served or seeded), and nothing else left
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
CH, RET = rec['changed'], rec['retired']


def short(c):
    return (c['id'] or 'no-id').rsplit('-', 1)[-1] + '/' + (c['live_id'] or 'none')


print("the record of the change (main's 823 list)")
KINDS = collections.Counter(c['kind'] for c in CH)
ok('137 changed rows (135 rewords incl. option swaps, 1 whole-row replacement, 1 answer change) and 23 retirements are recorded', len(CH) == 137 and KINDS == {'reword': 135, 'replace-row': 1, 'answer-change': 1} and len(RET) == 23, (len(CH), dict(KINDS), len(RET)))
ok("main's list is covered: 48 CSV rewords + 2 note rewords (the 50th CSV reword, Kohli, became the answer change), 10 CSV retires + 1 note retire + 1 branch extra",
   sum(1 for c in CH if c['kind'] == 'reword' and (c['source'] == '823 csv' or c['source'] == '823 disagreements note')) == 50
   and sum(1 for r in RET if r['source'] == '823 csv') == 10 and sum(1 for r in RET if r['source'] == '823 disagreements note') == 1
   and sum(1 for r in RET if r['source'].startswith('branch extra')) == 1)
ok('exactly one answer change, and it is the 2023 World Cup runs row (live e1313638)', [c['live_id'] for c in CH if c['kind'] == 'answer-change'] == ['e1313638'])

print('every reworded question has its new words, with the options and the right answer untouched')
for c in [c for c in CH if c['kind'] in ('reword', 'replace-row')]:
    n, o = c['new'], c['old']
    q = BY.get(c['id']) if c['id'] else BYQ.get(n['question'])
    ok('%s is in the library with its new words' % short(c), q is not None and q['question'] == n['question'], q and q['question'])
    if q is None:
        continue
    oc = c.get('options_changed')
    if c['kind'] == 'replace-row':
        # a whole-row replacement (Tyson Fury): new question, four new options, new index; the old words are gone
        ok('%s: replaced whole: new options, index and answer' % short(c), q['options'] == n['options'] and q['correctIndex'] == n['correctIndex'] == n['options'].index(n['answer']) and q.get('answer', n['answer']) == n['answer'], (q['options'], q['correctIndex']))
        ok('%s: the old question words are gone' % short(c), o['question'] not in BYQ)
    elif oc is None:
        ok('%s options, order and right answer are the old ones' % short(c),
           q['options'] == o['options'] == n['options'] and q['correctIndex'] == o['correctIndex'] == n['correctIndex']
           and q['options'][q['correctIndex']] == o['answer'] == n['answer'] and q.get('answer', o['answer']) == o['answer'], (q['options'], q['correctIndex']))
    else:
        # a row whose options were swapped in place (a second option could be defended, or an option was crude/unsafe).
        # The right answer keeps its POSITION. Its words are the same, except when the record says the answer's own words were swapped (Eskimo roll).
        exp_ans = oc['replaced'].get(o['answer'], o['answer'])
        ok('%s: only the options named in the record changed, in place, and the right answer kept its position' % short(c),
           q['options'] == oc['new_options'] == n['options'] and q['correctIndex'] == o['correctIndex'] == n['correctIndex']
           and [oc['replaced'].get(x, x) for x in o['options']] == q['options'] and q['options'][q['correctIndex']] == n['answer'] == exp_ans
           and q.get('answer', exp_ans) == exp_ans, (q['options'], q['correctIndex']))
        ok('%s: the replaced options are gone and at least one source is recorded' % short(c), not (set(oc['replaced']) & set(q['options'])) and len(oc['sources']) >= 1 and oc['reason'])

print('the six INBOX 831 rows: wrong options replaced (a second option could be defended); pinned exactly')
SIX = ['7767e8b5', '2163b52a', 'f96d76da', '7c101c02', 'b8d882b0', 'd535116e']
OPTROWS = sorted(c['live_id'] for c in CH if 'options_changed' in c and c['live_id'] in SIX)
ok('the six INBOX 831 rows are fish 7767e8b5, macadamia 2163b52a, volcano f96d76da, owls 7c101c02 + b8d882b0, Tour de France d535116e', OPTROWS == sorted(SIX), OPTROWS)
EXPECT = {
    'Which fish is traditionally named as the fastest in the ocean?': ['Sailfish', 'Clownfish', 'The turbo trout', 'Barracuda'],
    'Macadamias are native to Australia. Which country is among the biggest producers today?': ['The Moon', 'South Africa', 'Brazil', 'Iceland'],
    'A volcano that has erupted recently and is likely to erupt again is called what?': ['Extinct', 'Active', 'Sneezy', 'Grumpy'],
    'Which owl is among the largest in the world?': ['Elf owl', 'The jumbo hoot owl', 'Northern pygmy owl', 'Eurasian eagle-owl'],
    "What is the name of one of the world's largest owls, found across parts of Europe and Asia?": ['The mega hoot', 'Burrowing owl', 'Elf owl', 'Eurasian eagle-owl'],
    'Which cyclists are among the five-time Tour de France winners, alongside Miguel Indurain?': ['Bernard Hinault and Greg LeMond', 'Eddy Merckx and Greg LeMond', 'Both Merckx and Hinault', 'Greg LeMond and Chris Froome'],
}
for qt, opts in EXPECT.items():
    ok('pinned options: ' + qt[:50], qt in BYQ and BYQ[qt]['options'] == opts and BYQ[qt].get('answer', opts[BYQ[qt]['correctIndex']]) == opts[BYQ[qt]['correctIndex']], BYQ.get(qt, {}).get('options'))

print('the retired questions are gone, and nothing else left')
for r in RET:
    ok('%s is not in the library' % short(r), (r['id'] not in BY) if r['id'] else (r['old']['question'] not in BYQ))
ok('the bank has exactly 33,170 questions (32,793 before, 23 retired, then the 16 Nov, 21 Dec, 28 Dec and 4 Jan batches of 100 each loaded live and appended)', len(Q) == 33170, len(Q))
ok('the twin of each retired duplicate is still in the bank',
   all(i in BY for i in ('what-is-the-highest-mountain-on-the-australian-m-37e58c', 'what-is-the-largest-desert-in-australia-8e7ab8',
                         'lake-eyre-australia-s-largest-lake-lies-in-which-state-25d4a5', 'piz-bernina-is-the-highest-peak-of-which-section-of-the-alps-acdf4a',
                         'the-millau-viaduct-one-of-the-tallest-bridges-in-the-world-s-d63edd')))

print('THE ANSWER CHANGE: Kohli, 765 runs, 2023 (INBOX 828: two reliable sources agree)')
K = [c for c in CH if c['kind'] == 'answer-change'][0]
kq = BY.get(K['id'])
ok('the row carries the 765-run wording, Virat Kohli at correctIndex 1 and the answer field agrees',
   kq is not None and kq['question'] == K['new']['question'] and '765' in kq['question'] and kq['options'] == K['new']['options']
   and kq['correctIndex'] == 1 and kq['options'][1] == 'Virat Kohli' and kq.get('answer') == 'Virat Kohli', kq)
ok('the old answer was Sachin Tendulkar and Ricky Ponting was the replaced option',
   K['old']['answer'] == 'Sachin Tendulkar' and 'Ricky Ponting' in K['old']['options'] and 'Ricky Ponting' not in K['new']['options'])
ok('the three other options are still there and still wrong (Tendulkar 673 in 2003, Hayden 659 in 2007, the joke option)',
   sorted(K['new']['options']) == sorted(['Sachin Tendulkar', 'Virat Kohli', 'Runny McTournament', 'Matthew Hayden']))
ok('two reliable sources are recorded (ICC and Wikipedia, plus Guinness)', len(K['sources']) >= 2 and any('icc-cricket.com' in x for x in K['sources']) and any('wikipedia.org' in x for x in K['sources']))
ok("main's earlier 673-run wording is superseded: no question says it", not [x for x in Q if x['question'] == K['main_reword_superseded']])

print('INBOX 857 (36): ONE Millau question, and the Fury row is kept (every claim has two sources)')
MIL = [q['question'] for q in Q if 'Millau Viaduct,' in q['question'] and "world's tallest" in q['question']]
ok("exactly one Millau row says \"one of the world's tallest bridges\" and none says \"tallest bridge structure\"", MIL == ["The Millau Viaduct, one of the world's tallest bridges, is located in which country?"] and not [q for q in Q if 'tallest bridge structure' in q['question']], MIL)
ok('the second Millau row (live 2765c55b) is retired and gone', any(r['live_id'] == '2765c55b' for r in RET) and "The Millau Viaduct, the world's tallest bridge, is in which country?" not in BYQ)
FURY = BYQ.get('Which British heavyweight boxer beat Wladimir Klitschko in 2015?')
ok('Fury row kept: Fury right, Joshua (2017), Lewis (retired 2003) and Haye (lost 2011) clearly wrong', FURY is not None and FURY['options'] == ['Anthony Joshua', 'Tyson Fury', 'Lennox Lewis', 'David Haye'] and FURY['correctIndex'] == 1, FURY)
OPT = rec['optional_retire']
ok('six repo-only tragedy-joke rows are recorded as OPTIONAL retires, default OFF, and every one is still in the library', len(OPT['rows']) == 6 and 'OFF' in OPT['status'] and all((r['id'] in BY) if r['id'] else (r['old']['question'] in BYQ) for r in OPT['rows']), [r['id'] for r in OPT['rows']])
ok('the optional rows are not in the retired list', not [r for r in RET if r['id'] in [o['id'] for o in OPT['rows'] if o['id']]])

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

chg = [x for x in ((BY.get(c['id']) if c['id'] else BYQ.get(c['new']['question'])) for c in CH) if x]
print('INBOX 823 add and 835: the extra right options and the crude or unsafe words are gone (every changed row)')
AMBGONE = ['A caffeinated barn owl named Steve', 'Owl-on-a-swivel', 'A pig with big dreams and no thumbs', 'A pig who dreams of being a duck', 'A rat with a Michelin obsession',
           "An elephant with a pilot's licence", 'A lion who thinks he is a supermodel', 'A pawn that thought it had gotten away', '13 plus a bloke who wandered on from the bar',
           '13 plus a mate who wandered on', 'Both Rod Laver and Margaret Court have arenas named after them', 'A ton-up', 'Bugology', 'The Republic of Glowington']
ALLOPTS = collections.Counter(o for q in Q for o in q['options'])
for g in AMBGONE:
    ok('no question offers the joke option "%s" (it was also a right answer)' % g[:40], ALLOPTS.get(g, 0) == 0, ALLOPTS.get(g))
VADER = BYQ.get("Which line does Darth Vader say to Luke in 'The Empire Strikes Back'?")
ok('Vader: exactly one option says "I am your father" and it is the right one', VADER is not None and sum('I am your father' in o for o in VADER['options']) == 1 and VADER['options'][VADER['correctIndex']] == 'No, I am your father', VADER and VADER['options'])
MONO = BYQ.get('In the game Monopoly, which colour are the two most expensive properties on the standard board?')
ok('Monopoly: Dark blue is right and Blue is gone', MONO is not None and MONO['options'][MONO['correctIndex']] == 'Dark blue' and 'Blue' not in MONO['options'], MONO and MONO['options'])
CRUDE = re.compile(r"bitch|bastard|shits|piss|buggery|bollocks|redskin|eskimo|fifty shade|kaboom|suicide|playboy|gypsy|ocean of tears|godzilla|horoscope hooligan|jack the (nipper|kipper)", re.I)
crude = [(q['question'][:50], o) for q in chg for o in [q['question']] + q['options'] if CRUDE.search(o)]
ok('no changed row still carries a crude, slur, disaster-joke or adult-novel word', not crude, crude[:3])
for r in RET:
    ok('retired %s is not served under its old words' % short(r), r['old']['question'] not in BYQ)
CHERN = BYQ.get('The 1986 nuclear disaster at Chernobyl occurred in which country (as it was then)?')
ok('Chernobyl (as it was then): Norway replaces the joke, The Soviet Union is the only right option, and no option is a Soviet republic', CHERN is not None and CHERN['options'][CHERN['correctIndex']] == 'The Soviet Union' and 'Norway' in CHERN['options'] and 'Lithuania' not in CHERN['options'], CHERN and CHERN['options'])
ok('the two king rows say "without a moustache" and have different words', BYQ.get('Which king in a standard deck is the only one without a moustache?') is not None and BYQ.get('In a standard deck, which king is drawn without a moustache?') is not None)
ok('Austin Powers: Number Two replaces Mini-Me', BYQ.get('In the Austin Powers films, what is the name of the bald villain with the fluffy white cat?', {}).get('options') == ['Dr Evil', 'Number Two', 'Goldmember', 'Dr Naughty'])
ok('Redskins is gone from the question and option text of the whole library', not [q['question'] for q in Q if re.search('redskin', q['question'] + ' '.join(q['options']), re.I)])
ok('the Allen\'s lolly questions now say Red Ripper and the garbled third one is retired', BYQ.get("Red Ripper and Party Mix are made by which Aussie lolly brand?") is not None and BYQ.get('Which famous Australian lolly brand makes Red Ripper?') is not None and not [q for q in Q if re.search(r'makes?[^?]*(Fantales|Snakes Alive)', q['question'])])

print('the stale wording is gone')
STALE = ['still governs', 'in development', 'currently orbiting', 'record 19 weeks', 'holds a record 19', 'Name the current lead singer',
         'In 2021, which HBO', 'a record number of times in the 2000s', 'now present', 'bursts over 100 km/h', 'now host radio and TV',
         "the world's tallest bridge, is", 'tallest bridge structure', 'history (as of 2022)', 'in the region of 90 or more', 'Billie Eilish won a record-tying', 'retiring in 2018',
         'set a world record for the fastest drinking', 'ran his world-record time', 'most of the 20th and early 21st', 'the oldest known European artefact',
         'Red Ripper and Fantales', "asks 'What's up' repeatedly", 'sword behind his', 'officially renamed from Mount McKinley', 'surname of the current British royal family', 'is the second-largest city in Australia by population']
allq = ' || '.join(q['question'] for q in Q)
for s in STALE:
    ok('no question says "%s"' % s, s not in allq)
ok('no question says Old Town Road holds a record', not [q['id'] for q in Q if 'Old Town Road' in q['question'] and 'record' in q['question']])

print('house rules on the changed rows')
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
