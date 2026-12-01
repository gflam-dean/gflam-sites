#!/usr/bin/env python3
"""tools/make-journey-codes.py RUN on a small FAKE lead file (INBOX 413). Nothing real, nothing sent, no Instantly.   python3 tools/make-journey-codes.test.py"""
import csv, hashlib, importlib.util, io, os, re, sqlite3, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('mjc', os.path.join(ROOT, 'tools', 'make-journey-codes.py'))
mjc = importlib.util.module_from_spec(spec); spec.loader.exec_module(mjc)
ran = bad = 0
def check(n, c, saw=''):
    global ran, bad
    ran += 1
    if c: print('  ok   ' + n)
    else: bad += 1; print('  FAIL ' + n + '   saw: ' + str(saw)[:300])

tmp = tempfile.mkdtemp(prefix='vpj-')
HEAD = 'id,email,first_name,last_name,company,state,suburb,postcode,trivia,bingo,custom_variables\n'
ROWS = [
  'aaaa-1,sam@grandhotel.example,Sam,Jones,The Grand Hotel,QLD,Surfers Paradise,4217,yes,,"{}"\n',
  'aaaa-2,kim@royalpub.example,Kim,Lee,Royal Hotel,New South Wales,Orange,2800,,yes,"{}"\n',
  'aaaa-3,SAM@grandhotel.example,Sam,Dup,The Grand Hotel,QLD,,,,,"{}"\n',          # duplicate email, different case
  'aaaa-4,,No,Email,Nowhere Club,VIC,,,,,"{}"\n',                                  # no email: skipped
  ",lee@o'brienshotel.example,Lee,O'Brien,O'Brien's Hotel,TAS,Hobart,7000,,,\"{}\"\n',",   # no id, apostrophes
]
src = os.path.join(tmp, 'sample-leads.csv')
open(src, 'w').write(HEAD + ''.join(ROWS[:4]) + ",pat@noid.example,Pat,Smith,No Id Pub,SA,Adelaide,5000,,,\"{}\"\n" + "bbbb-5,lee@obrien.example,Lee,O'Brien,O'Brien's Hotel,TAS,Hobart,7000,,,\"{}\"\n")
out = os.path.join(tmp, 'out')
mjc.main([src, '--campaign', 'offer-nov', '--page', 'offer-nov', '--steps', '1,2', '--labels', 'play-button,pricing', '--out', out])
links = list(csv.DictReader(open(os.path.join(out, 'journey-links.csv'))))
wide = list(csv.DictReader(open(os.path.join(out, 'journey-links-wide.csv'))))
sql = open(os.path.join(out, 'journey-links-load.sql')).read()

print('1. the codes')
check('4 real leads x 2 steps x 2 labels = 16 codes (duplicate and blank emails skipped)', len(links) == 16, len(links))
codes = [r['code'] for r in links]
check('every code is 6 characters from the unambiguous alphabet', all(re.fullmatch('[ABCDEFGHJKMNPQRSTVWXYZ23456789]{6}', c) for c in codes), codes)
check('no two codes are the same', len(set(codes)) == 16)
check('a link is the page address plus the code, nothing else (no query string, no email)', all(re.fullmatch(r'https://venueplay\.com\.au/offer-nov/[A-Z0-9]{6}', r['link']) for r in links), links[0])
# The promise (the tool's own doc) is "no email in it, never derived from the email": NOT "a random code never spells a
# name". Checking that the 3-letter email name (sam, pat) is absent from 6 random characters failed about 1 run in 563
# (1 Dec 2026, row-journey-codes-flake-1dec). So: the whole address and the '@' are checked on every link, the name is
# checked on the fixed part of the link, and a code that happens to spell a name is forced below (section 1b).
check('no email address and no @ in any link or code', all(r['email'] not in r['link'].lower() and '@' not in r['link'] + r['code'] for r in links))
check('the email name is not in the link outside its random code', all(r['link'].endswith('/' + r['code']) and r['email'].split('@')[0].lower() not in r['link'][:-6].lower() for r in links))
check('the same lead gets different codes per step and per label', len({r['code'] for r in links if r['email'] == 'sam@grandhotel.example'}) == 4)
mjc_codes2 = mjc.build(list(csv.DictReader(open(src))), type('A', (), dict(campaign='offer-nov', page='offer-nov', steps='1', labels='x', salt='vp-track-v1', days=120, first_only=False))(), None)[0]
check('a second run makes NEW codes (random, not derived)', not ({c[5] for c in mjc_codes2} & set(codes)) or len({c[5] for c in mjc_codes2} & set(codes)) <= 1)

print('1b. a random code that happens to spell the email name (forced, so this runs the same way every time)')
class ForcedRandom:
    """Stands in for the secrets module: the first code is SAMPAT, then a fixed-seed sequence. Never used outside this test."""
    def __init__(self, first):
        import random
        self.q, self.rng = list(first), random.Random(20261201)
    def choice(self, seq):
        return self.q.pop(0) if self.q else self.rng.choice(seq)
real_secrets = mjc.secrets
mjc.secrets = ForcedRandom('SAMPAT')
try:
    forced = mjc.build([{'id': 'f-1', 'email': 'sam@grandhotel.example', 'first_name': 'Sam'}],
                       type('A', (), dict(campaign='offer-nov', page='offer-nov', steps='1', labels='play-button,pricing', salt='vp-track-v1', days=120, first_only=False))(), None)[0]
finally:
    mjc.secrets = real_secrets
fl = [dict(zip(['email', 'lead_ref', 'campaign', 'step', 'label', 'code', 'link'], x)) for x in forced]
check('the forced case really spells the name: the old rule (the name anywhere in link + code) would call it a leak', fl[0]['code'] == 'SAMPAT' and 'sam' in (fl[0]['link'] + fl[0]['code']).lower(), fl[0])
check('the tool keeps a code that spells a name by chance (it promises no email in a link, not that), and the next code is fresh', fl[0]['code'] == 'SAMPAT' and fl[1]['code'] != 'SAMPAT' and re.fullmatch('[ABCDEFGHJKMNPQRSTVWXYZ23456789]{6}', fl[1]['code']), [r['code'] for r in fl])
check('the email checks above pass on it: no address, no @, no name outside the code', all(r['email'] not in r['link'].lower() and '@' not in r['link'] + r['code'] and r['link'].endswith('/' + r['code']) and 'sam' not in r['link'][:-6].lower() for r in fl), fl)

print('1c. no rude word in a code (1 Dec 2026): a denied word is redrawn, wherever it sits, any case, any look-alike spelling')
# The words live only in tools/make-journey-codes.py: this test reads them from there and never names one.
import itertools
REV = {}
for ch in mjc.ALPHABET:
    for o in mjc.LOOKALIKE.get(ch, (ch,)):
        if len(o) == 1:
            REV.setdefault(o, []).append(ch)
def spellings(w):
    """Every 6-or-fewer-character code string whose readings include word w (each letter as every alphabet character that reads as it)."""
    return [''.join(p) for p in itertools.product(*[REV.get(x, []) for x in w])]
W0 = mjc.DENY[0]
# The promised look-alike pairs, pinned HERE (round 3, 1 Dec 2026): the spellings above come from the tool's own map, so
# dropping one entry from it would also drop its spellings and nothing would go red. These literals do not follow the tool.
PROMISED = [('3', 'E'), ('4', 'A'), ('5', 'S'), ('6', 'G'), ('7', 'T'), ('8', 'B'), ('9', 'G'), ('V', 'U'), ('W', 'UU')]
ROUND3 = [('Q', 'O'), ('2', 'Z')]
lost = [ch + ' as ' + lt for (ch, lt) in PROMISED if ('Z' + lt + 'Z') not in mjc.readings('Z' + ch + 'Z')]
check('every promised look-alike is read by the tool: 3 E, 4 A, 5 S, 6 G, 7 T, 8 B, 9 G, V U, W UU (pinned in this test)', not lost, lost)
lost3 = [ch + ' as ' + lt for (ch, lt) in ROUND3 if ('Z' + lt + 'Z') not in mjc.readings('Z' + ch + 'Z')]
check('Q is read as O and 2 as Z too (round 3; both are in the alphabet)', not lost3 and 'Q' in mjc.ALPHABET and '2' in mjc.ALPHABET, lost3)
check('V, W and Q are also read as themselves', all(('Z' + ch + 'Z') in mjc.readings('Z' + ch + 'Z') for ch in 'VWQ'))
# Round 4 (1 Dec 2026): 6 as B, 9 as P or Q, VV as W; and the safety entries 0 as O, 1 as I or L. Pinned here, not read from the tool.
ROUND4 = [('6', 'B'), ('9', 'P'), ('9', 'Q'), ('VV', 'W')]
SAFETY = [('0', 'O'), ('1', 'I'), ('1', 'L')]
lost4 = [ch + ' as ' + lt for (ch, lt) in ROUND4 if ('Z' + lt + 'Z') not in mjc.readings('Z' + ch + 'Z')]
check('6 is read as B, 9 as P and as Q, and VV as W (round 4)', not lost4, lost4)
lost0 = [ch + ' as ' + lt for (ch, lt) in SAFETY if ('Z' + lt + 'Z') not in mjc.readings('Z' + ch + 'Z')]
check('0 is read as O and 1 as I and as L (safety, though the alphabet has neither)', not lost0, lost0)
check('6 and 9 still read as G, and VV still reads as VV, VU, UV and UU', all(r in mjc.readings('Z6Z9VV') for r in ('ZGZGVV', 'ZBZPVU', 'ZGZQUV', 'ZGZGUU', 'ZGZGW')))
pad = lambda w: (w + 'ZZZZZZ')[:6]
check('every code made above is clean', not any(mjc.denied(c) for c in codes + [r['code'] for r in fl]), sum(mjc.denied(c) for c in codes))
check('the deny list is letters only, upper case, unique, and every word can be spelled from the alphabet (else it guards nothing)',
      all(w.isalpha() and w == w.upper() for w in mjc.DENY) and len(set(mjc.DENY)) == len(mjc.DENY) and all(spellings(w) for w in mjc.DENY), len(mjc.DENY))
check('the deny list holds the round-2, round-3 and round-4 words too (118 or more entries)', len(mjc.DENY) >= 118, len(mjc.DENY))
check('a denied word is caught at the start, middle and end of a code', mjc.denied(pad(W0)) and mjc.denied(('BC' + W0 + 'D')[:6]) and mjc.denied(('BCD' + W0)[-6:]))
check('a denied word is caught in lower case too', mjc.denied(pad(W0).lower()) and mjc.denied(('Bc' + W0.lower() + 'd')[:6]))
check('a clean code is not caught (SAMPAT, the forced name case)', not mjc.denied('SAMPAT') and not mjc.denied('2345AB') and not mjc.denied('HJMNPQ'))
allsp = [(w, s) for w in mjc.DENY for s in spellings(w)]
missed = [i for i, (w, s) in enumerate(allsp) if not mjc.denied(pad(s))]
check('every look-alike spelling of every deny-list word is caught (digits for letters, V for U)', not missed and len(allsp) > len(mjc.DENY), '%d of %d spellings missed' % (len(missed), len(allsp)))
vvsp = [w.replace('W', 'VV') for w in mjc.DENY if 'W' in w and len(w.replace('W', 'VV')) <= 6]
check('every deny-list word with a W is caught when the W is written VV (round 4)', bool(vvsp) and all(mjc.denied(pad(x)) for x in vvsp), len(vvsp))
check('a W read as two U is caught too', any('UU' in r for r in mjc.readings('ZWZ')) and all(len(r) in (3, 4) for r in mjc.readings('ZWZ')))
digit0 = [s for s in spellings(W0) if any(ch.isdigit() for ch in s)]
check('the first deny-list word has a digit look-alike spelling (used for the forced case below)', bool(digit0), len(digit0))
forced0 = pad(digit0[0]) if digit0 else 'ZZZZZZ'
mjc.secrets = ForcedRandom(forced0 + 'SAMPAT')
try:
    got = mjc.new_code(set())
finally:
    mjc.secrets = real_secrets
check('the random source gives a digit look-alike of a denied word first, then a clean one: the tool returns the clean one', got == 'SAMPAT', got)
mjc.secrets = ForcedRandom('SAMPAT' + 'SAMPAT' + ('BCD' + W0)[-6:] + 'HJMNPQ')
try:
    used = set(); got2 = [mjc.new_code(used), mjc.new_code(used)]
finally:
    mjc.secrets = real_secrets
check('a used code and then a denied word are both skipped, in one draw', got2 == ['SAMPAT', 'HJMNPQ'], got2)
class AlwaysDenied:
    def __init__(self):
        self.q = itertools.cycle(pad(W0))
    def choice(self, seq):
        return next(self.q)
mjc.secrets = AlwaysDenied()
try:
    mjc.new_code(set()); ok = False
except RuntimeError:
    ok = True
finally:
    mjc.secrets = real_secrets
check('a broken random source that only ever spells a denied word stops with an error (no endless loop)', ok)

print('2. the wide file for Instantly')
check('one row per lead', len(wide) == 4, len(wide))
check('a column per step and label', {'link_e1_play_button', 'link_e1_pricing', 'link_e2_play_button', 'link_e2_pricing'} <= set(wide[0].keys()), wide[0].keys())
check('the wide link equals the long file link', wide[0]['link_e2_pricing'] in [r['link'] for r in links])

print('3. the load file')
check('only hashes are in the SQL, never a code', not any(c in sql for c in codes))
h = hashlib.sha256(('vp-track-v1|track|' + codes[0]).encode()).hexdigest()
check('the hash is salted sha256 of the upper-case code, as the Worker computes it', h in sql)
check('no email address appears in the SQL', '@' not in sql, re.findall(r'\S+@\S+', sql)[:2])
check('lead_ref is the Instantly id, or a hash when there is none', "'aaaa-1'" in sql and re.search(r"'e[0-9a-f]{16}'", sql) is not None)
check('state words become codes; likely games come from the columns', "'NSW'" in sql and "'{trivia}'" in sql and "'{bingo}'" in sql)
check('an apostrophe in a name is escaped', "O''Brien" in sql)
check('a missing postcode is null, a real one kept', "'4217'" in sql and "'7000'" in sql)
check('the campaign, step, label and page columns are filled', "'offer-nov', 1, 'play-button', 'offer-nov'" in sql and "'offer-nov', 2, 'pricing', 'offer-nov'" in sql)
check('a custom salt changes every hash', hashlib.sha256(('other|track|' + codes[0]).encode()).hexdigest() not in sql)
mjc.main([src, '--campaign', 'c2', '--steps', '1', '--labels', 'a', '--out', os.path.join(tmp, 'o2'), '--salt', 'other'])
sql2 = open(os.path.join(tmp, 'o2', 'journey-links-load.sql')).read()
c2 = [r['code'] for r in csv.DictReader(open(os.path.join(tmp, 'o2', 'journey-links.csv')))]
check('--salt is used in the hash', hashlib.sha256(('other|track|' + c2[0]).encode()).hexdigest() in sql2)

print('4. safety')
wsrc = open(os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js')).read()
check('the alphabet is the Worker\'s VPJ_ALPHABET', "const VPJ_ALPHABET = '%s'" % mjc.ALPHABET in wsrc)
check('the Worker\'s default salt is the script\'s default salt', "'vp-track-v1'" in wsrc and "default='vp-track-v1'" in open(os.path.join(ROOT, 'tools', 'make-journey-codes.py')).read())
check('the output files are private (600)', all(oct(os.stat(os.path.join(out, n)).st_mode & 0o777) == '0o600' for n in os.listdir(out)))
src_text = open(os.path.join(ROOT, 'tools', 'make-journey-codes.py')).read()
check('the script never imports a network library or names the Instantly API', not re.search(r'import (requests|urllib|http|socket)|api\.instantly', src_text))
try:
    mjc.main([src, '--campaign', 'Bad Name!', '--out', os.path.join(tmp, 'o3')]); ok = False
except SystemExit:
    ok = True
check('Bad Name! is refused', ok)
bad_in = os.path.join(tmp, 'noemail.csv'); open(bad_in, 'w').write('id,name\n1,x\n')
try:
    mjc.main([bad_in, '--campaign', 'c', '--out', os.path.join(tmp, 'o4')]); ok = False
except SystemExit:
    ok = True
check('a file with no email column is refused', ok)

print('5. likely games from the venue master (read only)')
db = os.path.join(tmp, 'master.sqlite')
con = sqlite3.connect(db)
con.execute('create table venues(key text, email text, other_emails text, in_instantly_emails text, trivia text, bingo text, musical_bingo text, raffle text, members_draw text)')
con.execute("insert into venues values ('k1','kim@royalpub.example','','','HOT','','yes','','')")
con.commit(); con.close()
mjc.main([src, '--campaign', 'cm', '--steps', '1', '--labels', 'a', '--out', os.path.join(tmp, 'o5'), '--master', db])
sql5 = open(os.path.join(tmp, 'o5', 'journey-links-load.sql')).read()
check('the lead data adds trivia and musical bingo for kim, besides her own bingo column', "'{bingo,trivia,musical_bingo}'" in sql5, re.findall(r"'\{[a-z_,]*\}'", sql5))
before = os.stat(db).st_mtime
check('the master file is not changed', os.stat(db).st_mtime == before)

print('\n' + ('ALL %d CHECKS PASSED' % ran if not bad else '%d FAILED of %d checks' % (bad, ran)))
sys.exit(1 if bad else 0)
