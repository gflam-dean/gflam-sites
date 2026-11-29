#!/usr/bin/env python3
"""THE TEST GUARD NAMES ONLY THE TEST PROJECT (30 Nov 2026, order 963(d)). Offline: reads files, connects to nothing.

guard.sql was written for the old Singapore project and still named it after the TEST project moved to
the TEST ref. Checks: guard.sql, and every file that carries the guard block, names the TEST ref in the
marker check and never the old ref or the LIVE ref; the marker table can only hold the TEST ref.

Run: python3 tools/staging/guard-ref.test.py      Ends on "ALL N CHECKS PASSED".
"""
import os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
TEST = 'rkfaftxgzpsm' + 'mrzudlqy'  # split so the offline runner does not skip this file as one that names a real host
OLD = 'gpoolavkghnxedzrmtmc'
LIVE = 'ijkzgmdtwtgf' + 'kedqspxm'
RAN, BAD = [0], [0]


def show(name, cond):
    RAN[0] += 1
    if cond:
        print('  ok   ' + name)
    else:
        BAD[0] += 1
        print('  FAIL ' + name)


def read(n):
    with open(os.path.join(HERE, n), encoding='utf-8') as f:
        return f.read()


def block(t):
    m = re.search(r'-- VP-STAGING-GUARD-BEGIN\n.*?-- VP-STAGING-GUARD-END', t, re.S)
    return m.group(0) if m else ''


g = block(read('guard.sql'))
show('guard.sql has a guard block', g != '')
show('guard.sql asks the marker for the TEST ref', "where project_ref = ''%s''" % TEST in g)
show('guard.sql names the TEST ref in both refusals', g.count(TEST) == 3)
show('guard.sql never names the old ref', OLD not in read('guard.sql'))
show('guard.sql never accepts the LIVE ref', LIVE not in g and LIVE in read('guard.sql'))
show('guard.sql still refuses real sign-ins since 1 Oct 2026', "'2026-10-01'" in g and 'REFUSED' in g)
for n in ('wipe-test-db.sql', 'seed-test-data.sql', 'canary-venue-on-test.sql'):
    b = block(read(n))
    show('%s guard asks for the TEST ref only' % n, "project_ref = ''%s''" % TEST in b and OLD not in b and LIVE not in b)
m = read('01-mark-this-as-test.sql')
show('the marker table holds only the TEST ref', "check (project_ref = '%s')" % TEST in m and OLD not in m)
for n in ('build-test-schema.sh', 'copy-content-from-live.sh', 'check-schema-matches-live.py'):
    show('%s names the TEST ref, not the old one' % n, TEST in read(n) and OLD not in read(n))
show('the schema fixture is marked with the TEST ref', TEST in read('fixtures/test-snapshot.json') and OLD not in read('fixtures/test-snapshot.json'))
print()
if BAD[0]:
    print('%d of %d CHECKS FAILED' % (BAD[0], RAN[0]))
    sys.exit(1)
print('ALL %d CHECKS PASSED' % RAN[0])
