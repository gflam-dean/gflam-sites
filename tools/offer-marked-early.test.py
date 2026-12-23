#!/usr/bin/env python3
"""AN OFFER ROW MARKED ENDED BEFORE ITS MONTH IS OUT, driven with fixed clocks (5 Dec 2026).

WHY THIS FILE EXISTS. The independent review of row 659 (builds/review-row659-5dec.md) found that nothing stopped
`dec` being marked `ended: true` in December: "no founding page has outlived its own deadline" only goes red for a
month that is over and NOT marked. Released in December, /gflam and /coaster would tell every venue "This offer ended
on 31 October". The guard is release-check.offer_rows_marked_early(src, today), called by the gate right after that
check with the same `today`. The gate reads the real clock, so it can never be seen red in a month nobody marked early;
this hands the function fixed dates instead, including the 31 Dec 23:59 / 1 Jan 00:00 Brisbane boundary.

Run: python3 tools/offer-marked-early.test.py
"""
import datetime as dt, importlib.util, io, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('rc', os.path.join(ROOT, 'tools', 'release-check.py'))
rc = importlib.util.module_from_spec(spec)
sys.argv = ['release-check.py', '--no-run']          # importing must not run the gate
try:
    spec.loader.exec_module(rc)
except SystemExit:
    pass

bad = 0
ran = 0


def check(name, cond, detail=''):
    global bad, ran
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + (('   ' + str(detail)) if detail else ''))
    if not cond:
        bad += 1


early = rc.offer_rows_marked_early
UTC = dt.timezone.utc
D = dt.date

# The rows as this tree has them, with `dec` and `jan` put back to unmarked whatever this tree says (row 659 marks `dec`
# for the 1 Jan 2027 release; the fixtures below must not change meaning when it lands). Oct and nov stay marked.
REAL = io.open(os.path.join(ROOT, 'venueplay', 'app', 'vp-offer.js'), encoding='utf-8').read()
UNMARK = lambda row: re.sub(r",\s*ended:\s*true\s*\}", " }", row)
DEC_ROW = re.search(r"\n\s*dec: \{[^\n]*\}", REAL).group(0)
JAN_ROW = re.search(r"\n\s*jan: \{[^\n]*\}", REAL).group(0)
BASE = REAL.replace(DEC_ROW, UNMARK(DEC_ROW)).replace(JAN_ROW, UNMARK(JAN_ROW))
DEC_ROW, JAN_ROW = UNMARK(DEC_ROW), UNMARK(JAN_ROW)
check('this tree has a dec and a jan row, read here unmarked', 'ended' not in DEC_ROW and 'ended' not in JAN_ROW
      and DEC_ROW in BASE and JAN_ROW in BASE, DEC_ROW.strip() + ' / ' + JAN_ROW.strip())
check('october and november are marked in the fixture (both months over by December)',
      re.search(r"oct: \{[^\n]*ended: true", BASE) is not None and re.search(r"nov: \{[^\n]*ended: true", BASE) is not None)
DEC_MARKED = BASE.replace(DEC_ROW, DEC_ROW[:-1].rstrip() + ', ended: true }')       # what row 659 does
JAN_MARKED = BASE.replace(JAN_ROW, JAN_ROW[:-1].rstrip() + ', ended: true }')
check('the two marked copies really differ from the fixture', DEC_MARKED != BASE and JAN_MARKED != BASE)

# 1. The fixture is green: only October and November are marked, and both months are over.
check('the fixture on Sat 5 Dec 2026: nothing marked early', early(BASE, D(2026, 12, 5)) == [], early(BASE, D(2026, 12, 5)))
check('the fixture on 1 Dec 2026: October and November marked, both months over', early(BASE, D(2026, 12, 1)) == [],
      early(BASE, D(2026, 12, 1)))
check('the fixture on 30 Nov 2026: November marked on its own last day IS early (the mark is a 1st-of-next-month duty)',
      early(BASE, D(2026, 11, 30)) == ['OFFER-NOV-2026 marked ended, its month runs to 2026-11-30'],
      early(BASE, D(2026, 11, 30)))

# 2. Row 659 (dec marked) is red all December, and green from 1 Jan 2027.
got = early(DEC_MARKED, D(2026, 12, 5))
check('dec marked on 5 Dec: red, naming the code and the last day of its month',
      got == ['OFFER-DEC-2026 marked ended, its month runs to 2026-12-31'], got)
check('dec marked on 31 Dec: still red', len(early(DEC_MARKED, D(2026, 12, 31))) == 1)
check('dec marked on 1 Jan 2027: green', early(DEC_MARKED, D(2027, 1, 1)) == [], early(DEC_MARKED, D(2027, 1, 1)))
check('the countdown row shares the code (OFFER-DEC-2026, endsOn) and, unmarked, is not read as a mark',
      re.search(r"'dec-countdown':\s*\{\s*code:\s*'OFFER-DEC-2026'[^\n]*endsOn", BASE) is not None and early(BASE, D(2026, 12, 5)) == [])

# 3. The Brisbane boundary. Brisbane is UTC+10 all year: 31 Dec 23:59 Brisbane is 13:59 UTC, 1 Jan 00:00 is 14:00 UTC.
b2359 = dt.datetime(2026, 12, 31, 13, 59, 59, 999000, tzinfo=UTC)
b0000 = dt.datetime(2026, 12, 31, 14, 0, 0, tzinfo=UTC)
check('31 Dec 23:59:59.999 Brisbane (13:59:59.999 UTC): dec marked is red', len(early(DEC_MARKED, b2359)) == 1,
      early(DEC_MARKED, b2359))
check('1 Jan 00:00 Brisbane (14:00 UTC on 31 Dec): dec marked is green', early(DEC_MARKED, b0000) == [],
      early(DEC_MARKED, b0000))
check('the same instants written in Brisbane time agree',
      len(early(DEC_MARKED, b2359.astimezone(dt.timezone(dt.timedelta(hours=10))))) == 1 and
      early(DEC_MARKED, b0000.astimezone(dt.timezone(dt.timedelta(hours=10)))) == [])
check('a plain (naive) datetime is read as the Mac clock: 31 Dec 23:59 red, 1 Jan 00:00 green',
      len(early(DEC_MARKED, dt.datetime(2026, 12, 31, 23, 59))) == 1 and
      early(DEC_MARKED, dt.datetime(2027, 1, 1, 0, 0)) == [])

# 4. jan marked early: the 1 Feb duty done too soon is caught the same way.
check('jan marked on 5 Dec 2026: red', early(JAN_MARKED, D(2026, 12, 5)) ==
      ['OFFER-JAN-2027 marked ended, its month runs to 2027-01-31'], early(JAN_MARKED, D(2026, 12, 5)))
check('jan marked on 31 Jan 2027: red', len(early(JAN_MARKED, D(2027, 1, 31))) == 1)
check('jan marked on 31 Jan 23:59 Brisbane: red', len(early(JAN_MARKED, dt.datetime(2027, 1, 31, 13, 59, tzinfo=UTC))) == 1)
check('jan marked on 1 Feb 00:00 Brisbane: green', early(JAN_MARKED, dt.datetime(2027, 1, 31, 14, 0, tzinfo=UTC)) == [])
both = DEC_MARKED.replace(JAN_ROW, JAN_ROW[:-1].rstrip() + ', ended: true }')
check('dec and jan both marked on 5 Dec: two lines, one per row', len(early(both, D(2026, 12, 5))) == 2,
      early(both, D(2026, 12, 5)))
check('a February row in a leap year runs to the 29th', early("x: { code: 'OFFER-FEB-2028', ended: true }",
      D(2028, 2, 29)) == ['OFFER-FEB-2028 marked ended, its month runs to 2028-02-29'])
check('ended: false is not a mark', early("x: { code: 'OFFER-DEC-2026', ended: false }", D(2026, 12, 5)) == [])
check('no table at all (a tree with no vp-offer.js) is not red', early('', D(2026, 12, 5)) == [])

# 5. THE WIRING. The function is no guard unless the gate calls it with the gate's own `today`, right after
# "no founding page has outlived its own deadline", under a label of its own.
src = io.open(os.path.join(ROOT, 'tools', 'release-check.py'), encoding='utf-8').read()
i_gate = src.find("ok('no founding page has outlived its own deadline'")
i_today = src.rfind('today = brisbane_today()', 0, i_gate)
i_call = src.find('early = offer_rows_marked_early(offer_table_source(), today)', i_gate)
i_ok = src.find("ok('no offer row is marked ended before its month is out', not early,", i_gate)
nxt = src.find('\n    ok(', i_gate + 10)
check('the gate takes today from brisbane_today() before the outlived check', 0 < i_today < i_gate)
check('the gate calls offer_rows_marked_early with offer_table_source() and that same today, after the outlived check',
      i_call > i_gate and i_call - i_gate < 1500, (i_gate, i_call))
check('the next ok() after the outlived check is the new label, red when anything is early',
      i_ok > i_call and nxt + 5 == i_ok, (nxt, i_ok))
check('no `today =` is reassigned between the outlived check and the call', 'today =' not in src[i_gate:i_call])

# 6. MARKED AHEAD, ENDED BY THE DATE (row 659 / review M1, 19 Dec 2026). The real tree's dec row carries
# `endsWithMonth: true`: never early, counted as marked by the outlived gate (and the live check) only from 1 Jan 2027.
marked = getattr(rc, 'offer_codes_marked_ended', None)
check('release-check has offer_codes_marked_ended(src, today)', callable(marked))
marked = marked or (lambda s, t: {'NO offer_codes_marked_ended'})
check('this tree\'s dec row is marked endsWithMonth (the 1 Jan 2027 duty, by the date)',
      re.search(r"\n\s*dec: \{[^\n]*\bendsWithMonth: true \}", REAL) is not None)
check('the real tree in December: nothing marked early (endsWithMonth is never early)',
      early(REAL, D(2026, 12, 20)) == [] and early(REAL, b2359) == [], early(REAL, D(2026, 12, 20)))
check('the real tree on Sun 20 Dec 2026: only October and November count as marked',
      marked(REAL, D(2026, 12, 20)) == {'OFFER-OCT-2026', 'OFFER-NOV-2026'}, marked(REAL, D(2026, 12, 20)))
check('...and at 31 Dec 23:59:59.999 Brisbane, still only those two',
      marked(REAL, b2359) == {'OFFER-OCT-2026', 'OFFER-NOV-2026'}, marked(REAL, b2359))
check('from 1 Jan 2027 00:00 Brisbane (14:00 UTC on 31 Dec) December counts as marked too',
      marked(REAL, b0000) == {'OFFER-OCT-2026', 'OFFER-NOV-2026', 'OFFER-DEC-2026'}, marked(REAL, b0000))
check('the same on the plain dates 31 Dec 2026 and 1 Jan 2027',
      'OFFER-DEC-2026' not in marked(REAL, D(2026, 12, 31)) and 'OFFER-DEC-2026' in marked(REAL, D(2027, 1, 1)))
check('the marked set from 1 Jan equals what `ended: true` on the dec row (row 659 as first written) gives',
      marked(REAL, D(2027, 1, 1)) == marked(REAL.replace("month: 'December', endsWithMonth: true }", "month: 'December', ended: true }"), D(2027, 1, 1)))
check('endsWithMonth: false is not a mark', marked("x: { code: 'OFFER-DEC-2026', endsWithMonth: false }", D(2027, 1, 5)) == set())
check('the outlived gate and the live founding check both read offer_codes_marked_ended',
      '_ended_rows = offer_codes_marked_ended(offer_table_source(), today)' in src and
      'ended_rows = offer_codes_marked_ended(offer_table_source(), brisbane_today())' in src)   # Brisbane's day in both (R12 assembly, 19 Dec 2026)

print('')
print(('%d OF %d FAILED' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
sys.exit(1 if bad else 0)
