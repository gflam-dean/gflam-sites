#!/usr/bin/env python3
"""tools/brisbane_today.py: the gate's date is Brisbane's, on a UTC machine, with a frozen clock (19 Dec 2026).

Each case runs in its own process with TZ=UTC so time.tzset really changes the machine's zone. The OLD code
(datetime.date.today(), which reads the machine's zone) is run beside the new one so the red is shown, not claimed.
Also checks release-check.py no longer calls date.today(), and that its date line uses the helper.

Run: python3 tools/brisbane-today.test.py
"""
import calendar, datetime, io, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
bad = 0
ran = 0


def check(name, cond, detail=''):
    global bad, ran
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + (('   ' + str(detail)) if detail else ''))
    if not cond:
        bad += 1


CHILD = r'''
import sys, datetime, time
sys.path.insert(0, %r)
from brisbane_today import brisbane_today
now = %d
old = datetime.date.fromtimestamp(now)   # what date.today() answers at that instant on this machine
time.time = lambda: now   # the machine clock, frozen: the no-argument path must read it, in Brisbane's zone
print(old.isoformat(), brisbane_today(now).isoformat(), brisbane_today().isoformat())
'''


def ask(tz, y, mo, d, h):
    now = calendar.timegm((y, mo, d, h, 0, 0))
    env = dict(os.environ, TZ=tz)
    r = subprocess.run([sys.executable, '-I', '-c', CHILD % (os.path.join(ROOT, 'tools'), now)],
                       env=env, capture_output=True, text=True)
    return r.stdout.split() if r.returncode == 0 else [r.stderr.strip()[-200:], '', '']


old, new, live = ask('UTC', 2026, 12, 31, 15)
check('UTC machine, 01:00 Brisbane 1 Jan: the old machine-local date is the WRONG day', old == '2026-12-31', old)
check('UTC machine, 01:00 Brisbane 1 Jan: the new date is 2027-01-01', new == '2027-01-01', new)
old, new, _live = ask('UTC', 2027, 1, 1, 3)
check('no argument: the frozen machine clock at 01:00 Brisbane 1 Jan is read in Brisbane (breaks if the helper uses datetime.now())', live == '2027-01-01', live)
check('UTC machine, 13:00 Brisbane 1 Jan: the new date is 2027-01-01', new == '2027-01-01', new)
check('UTC machine, 13:00 Brisbane 1 Jan: old and new agree (the wrong window is 00:00 to 10:00 Brisbane only)', old == new, old)
old, new, _live = ask('UTC', 2026, 12, 31, 13)
check('UTC machine, 23:00 Brisbane 31 Dec: still 2026-12-31', new == '2026-12-31', new)
old, new, _live = ask('America/Los_Angeles', 2026, 12, 31, 15)
check('a Los Angeles machine gets Brisbane\'s day too', new == '2027-01-01', new)
old, new, _live = ask('Australia/Brisbane', 2026, 12, 31, 15)
check('a Brisbane machine agrees with itself', old == new == '2027-01-01', (old, new))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
from brisbane_today import brisbane_today
check('with no argument it answers a date', isinstance(brisbane_today(), datetime.date))

rc = io.open(os.path.join(ROOT, 'tools', 'release-check.py'), encoding='utf-8').read()
check('release-check.py never asks the machine for today (date.today)', 'date.today()' not in rc)
check('the offer-deadline gate takes its date from brisbane_today()', '    today = brisbane_today()' in rc)
check('release-check.py imports the helper', 'from brisbane_today import brisbane_today' in rc)

print('')
print(('%d OF %d FAILED' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
sys.exit(1 if bad else 0)
