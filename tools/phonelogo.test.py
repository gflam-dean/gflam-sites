#!/usr/bin/env python3
"""THE LIVE PHONE-LOGO CHECK, RUN OFFLINE (INBOX 1024, 2 Dec 2026). GATELIB_NO_CHROME.

GATELIB_NO_CHROME: this suite starts no Chrome and touches no network. It READS tools/verify-live.py as text (never
imports or runs it) and runs jsc on tools/phonelogo-realbody.js (the real game Worker on the fake PostgREST of
tools/rig-game-worker.js; jsc has no network). builds/runsuites.py lists it in READ_OK for those two reasons.

tools/phonelogo.py is what the live screen tool (tools/verify-live.py) asks live: is a player phone at a venue with an uploaded logo
SENT that logo by POST /join/info, does the logo answer as a picture, and do the phone pages still paint it.
Here it runs on stubbed answers only (no network): green on the fixed Worker's shape, RED on today's live shape
(/join/info with no logo_url, which is why every live phone showed the venue name as text), and red on each
other way the phone can lose the logo. The stub's /join/info and /screen field sets are checked against the REAL
Worker's answers, made by running handleJoinInfo (-> joinInfoWithLogo) and handleScreen under jsc, not a hand-made
or text-scanned copy: the made-up one is the blind spot this exists to close.
"""
import json
import os
import subprocess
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
        ok('%s hands r.logo_url to VPVenueLogo.phoneHeader for #venueLogo (the line the live page is checked for)' % f,
           len(PL.PAINT.findall(fh.read())) == 1)
with open(os.path.join(ROOT, 'venueplay/play.html'), encoding='utf-8') as fh:
    ok('the stub page line is a real line of play.html, word for word, and it matches the pattern',
       PL.PAINT_LINE in fh.read().splitlines() and bool(PL.PAINT.search(PL.PAINT_LINE)))
ok('harmless formatting still matches (spaces, single quotes)', bool(PL.PAINT.search(
    "VPVenueLogo.phoneHeader( $('venueLogo'), $('hdrVenueName'), r && r.logo_url, r && r.venue_name )")))
ok('a call that passes the venue NAME where the logo goes does not match',
   not PL.PAINT.search('VPVenueLogo.phoneHeader($("venueLogo"), $("hdrVenueName"), r&&r.venue_name, r&&r.venue_name)'))
ok('the old inline line alone (before INBOX 1023) does not match',
   not PL.PAINT.search('var lg=$("venueLogo"); if(lg){ if(r&&r.logo_url){ lg.src=r.logo_url; } }'))

print('\n== the stubs answer with the REAL Worker\'s fields: handleJoinInfo and handleScreen RUN under jsc ==')
# Runs the real handlers in this tree (tools/phonelogo-realbody.js loads venueplay-game.js through the rig, the way
# tools/test-phone-logo.js does), for a venue whose screen row holds an uploaded logo. Before INBOX 1023 the real
# answer had no logo_url, so the "SENDS" check below was red on that tree; it must be green on any tree that ships
# this check (the two ship together).
JSC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'jsc_sandbox.py')   # jsc under sandbox-exec: no file writes, no network (tools/jsc_sandbox.py, 5 Dec 2026)
try:
    r = subprocess.run([JSC if os.path.exists(JSC) else 'jsc', 'tools/phonelogo-realbody.js'], cwd=ROOT,
                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT, universal_newlines=True, timeout=120)
    txt = r.stdout
except Exception as e:
    txt = 'could not run jsc: %s' % e
line = [l for l in txt.splitlines() if l.startswith('@@')]
REAL = json.loads(line[-1][2:]) if line else {'error': txt[-400:]}
ok('the real Worker ran under jsc and answered (no crash)', 'error' not in REAL and all(
   (REAL.get(k) or {}).get('status') == 200 for k in ('plain', 'ad', 'screen', 'none')), REAL.get('error') or REAL)
plain = (REAL.get('plain') or {}).get('body') or {}
ad = (REAL.get('ad') or {}).get('body') or {}
screen = (REAL.get('screen') or {}).get('body') or {}
none = (REAL.get('none') or {}).get('body') or {}
has = bool(plain.get('logo_url'))
print('  (the real Worker in this tree %s logo_url on /join/info)' % ('SENDS' if has else 'does NOT send'))
ok('the real Worker SENDS the stored logo on /join/info, to a bingo phone and to a trivia/musical phone (ad:1)',
   has and plain.get('logo_url') == REAL.get('logo') and ad.get('logo_url') == REAL.get('logo'),
   [plain.get('logo_url'), ad.get('logo_url')])
ok('the real /screen shows the TV the SAME logo the phone is sent (what the check compares)',
   bool(screen.get('logo_url')) and screen.get('logo_url') == plain.get('logo_url'), [screen.get('logo_url'), plain.get('logo_url')])
_, post, _, _ = PL.stubs()
keys = set(post('', {'code': 'ABCDEF'})[1].keys())
ok('the fixed stub /join/info has exactly the real answer\'s fields (no made-up field, none missing)',
   keys == set(plain.keys()), [sorted(keys - set(plain.keys())), sorted(set(plain.keys()) - keys)])
g, _, _, _ = PL.stubs()
skeys = set(g('')[1].keys())
ok('the stub /screen names only fields the real /screen answers', skeys <= set(screen.keys()), sorted(skeys - set(screen.keys())))
ok('a venue with no logo: the real answer has no logo (an empty logo_url), as the "no logo" stub has none',
   not none.get('logo_url') and 'logo_url' not in PL.stubs(join_info_has_logo=False)[1]('', {'code': 'ABCDEF'})[1], none.get('logo_url'))

print('\n== the live screen tool runs it in EVERY default run (the release\'s step 4), and red there is red ==')
# verify-live.py is only READ here as text, never imported or run (it opens Chrome and the network): GATELIB_NO_CHROME.
with open(os.path.join(HERE, 'verify-live.py'), encoding='utf-8') as fh:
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
