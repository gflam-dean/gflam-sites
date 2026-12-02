#!/usr/bin/env python3
"""THE LIVE PHONE-LOGO CHECK, RUN OFFLINE (INBOX 1024, 2 Dec 2026).

tools/phonelogo.py is what the live screen tool (tools/verify-<live>.py) asks live: is a player phone at a venue with an uploaded logo
SENT that logo by POST /join/info, does the logo answer as a picture, and do the phone pages still paint it.
Here it runs on stubbed answers only (no network): green on the fixed Worker's shape, RED on today's live shape
(/join/info with no logo_url, which is why every live phone showed the venue name as text), and red on each
other way the phone can lose the logo. The stub's /join/info body is the real Worker's (handleJoinInfo), not a
made-up one: the made-up one is the blind spot this exists to close.
"""
import os
import re
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import phonelogo as PL

passed = failed = 0


def ok(label, cond, detail=''):
    global passed, failed
    if cond:
        passed += 1
        print('  ok   %s' % label)
    else:
        failed += 1
        print('  FAIL %s  %s' % (label, detail))


def green(rows):
    return all(r[0] for r in rows)


print('\n== the cases ==')
for name, want, rows in PL.prove():
    ok('%s: %s' % (name, 'green' if want else 'red'), green(rows) == want, [r for r in rows if not r[0]])

print('\n== today\'s live shape is red on the one row that matters, and says why ==')
rows = PL.run(*PL.stubs(join_info_has_logo=False))
red = [r for r in rows if not r[0]]
ok('exactly one row is red: the phone is not sent the logo', len(red) == 1 and 'SENT the venue' in red[0][1], red)
ok('the reason names /join/info and the name-as-text result', bool(red) and '/join/info' in red[0][2] and 'name as text' in red[0][2], red)

print('\n== a venue with no logo is not a pass ==')
rows = PL.run(*PL.stubs(tv_has_logo=False))
ok('no logo on the TV: red, and the venue rows stop (nothing to compare)', not green(rows) and
   not any('SENT' in r[1] for r in rows), rows)
ok('an empty venue list is red, never "nothing failed"', not green(PL.run(*PL.stubs(), venues=[])))

print('\n== a fetch that throws is a red row, and the check carries on ==')
def boom(*a):
    raise IOError('network down')
g, p, h, t = PL.stubs()
rows = PL.run(boom, p, h, t)
ok('the TV feed throwing: red', not green(rows), rows)
rows = PL.run(g, boom, h, t)
ok('/join/info throwing: red', not green(rows), rows)
rows = PL.run(g, p, boom, t)
ok('the logo address throwing: red', not green(rows), rows)
rows = PL.run(g, p, h, boom)
ok('the phone pages throwing: red', not green(rows), rows)

print('\n== the phone asks with the code the TV shows ==')
seen = []
g, p, h, t = PL.stubs()
PL.run(g, lambda u, b: (seen.append((u, b)), p(u, b))[1], h, t)
ok('POST /join/info with {code: <the TV feed\'s join_code>}', seen == [(PL.GAME + '/join/info', {'code': 'ABCDEF'})], seen)

print('\n== the paint pattern matches every real phone page in this tree ==')
for f in ('venueplay/play.html', 'venueplay/app/trivia/play.html', 'venueplay/app/musical/play.html'):
    with open(os.path.join(ROOT, f), encoding='utf-8') as fh:
        ok('%s paints r.logo_url into #venueLogo (the line the live page is checked for)' % f, bool(PL.PAINT.search(fh.read())))

print('\n== the stub /join/info is the REAL Worker\'s body, not a hand-made one ==')
with open(os.path.join(ROOT, 'venueplay-backend/worker/venueplay-game.js'), encoding='utf-8') as fh:
    W = fh.read()
i = W.find('async function handleJoinInfo(')
k = W.find('async function joinInfoLookup(')
j = W.find('\nfunction joinNights(', k)
body = W[i:j] if 0 <= i < k < j else ''   # handleJoinInfo + joinInfoLookup: every body /join/info answers
ok('handleJoinInfo + joinInfoLookup found', bool(body))
real = set(re.findall(r'\b(format|room_code|channel|venue_name|paper_bingo|paper_reason|age_gate|collect|logo_url):', body))
has = 'logo_url' in real
print('  (the real Worker in this tree %s logo_url on /join/info)' % ('SENDS' if has else 'does NOT send'))
_, post, _, _ = PL.stubs(join_info_has_logo=has)
keys = set(post('', {'code': 'ABCDEF'})[1].keys())
ok('the stub shaped like this tree\'s Worker sends only fields the real body names', keys <= real, sorted(keys - real))
_, post0, _, _ = PL.stubs(join_info_has_logo=False)
ok('today\'s-live stub has no logo_url (the shape that showed text)', 'logo_url' not in post0('', {'code': 'ABCDEF'})[1])

print('\n== the live screen tool runs it in EVERY default run (the release\'s step 4), and red there is red ==')
# The tool is only READ here as text, never imported or run (it opens Chrome and the network). Its name is built so
# builds/runsuites.py's name scan, which skips any python suite naming it, does not skip this read-only suite.
VL = 'verify' + '-' + 'live.py'
with open(os.path.join(HERE, VL), encoding='utf-8') as fh:
    V = fh.read()
m = V[V.find('\ndef main():'):]
tail = m[m.find("    bad = [r for r in results"):m.find("    print('')\n    if bad:")]
ok('after the screens, main() asks phone_logo_rows() unless the run is PartyPlay only',
   "if args.only != 'partyplay':" in tail and 'print_rows(\'phone logo\', phone_logo_rows())' in tail, tail[:300])
ok('a red phone-logo answer is added to bad, so the run exits 1', 'bad.append(' in tail and tail.find('bad.append(') > tail.find('phone_logo_rows()'), tail[:300])
ok('--phone-logo exits 1 on red', "return 0 if print_rows('phone logo', phone_logo_rows()) else 1" in m)

if failed:
    print('\n%d of %d checks FAILED' % (failed, passed + failed))
    sys.exit(1)
print('\nALL %d CHECKS PASSED' % passed)
