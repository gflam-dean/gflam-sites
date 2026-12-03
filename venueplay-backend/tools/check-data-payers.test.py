#!/usr/bin/env python3
"""THE DATA GATE KNOWS THE THIRD PAYER (review-host-venue-shell-1dec S3, migration 247).

check-data.py is the gate run before any live figure is quoted. Before this it knew two payers (founding_id, group_id),
so every pub HQ makes for a trivia host on HQ > Hosts (billed by host_account_id, no owner by design) was flagged three
ways: "no billing parent at all", "hosts but no manager/owner", and, before the host has access, "NOBODY can sign in"
(HIGH). This reads the gate's own two rules out of the file (no database, nothing run at the top of it) and checks them on
made-up rows:

  python3 venueplay-backend/tools/check-data-payers.test.py

  1. a venue with any ONE of the three payers has a billing parent; with none it has not
  2. a host-billed venue with only the host's staff row is NOT "hosts but no manager/owner"
  3. a host-billed venue with no staff row is "no sign-in yet" (LOW), not "NOBODY can sign in" (HIGH)
  4. a venue with its own account or a group is judged exactly as before (no login = HIGH, host only = MED)
  5. the venue read asks for host_account_id, and falls back without it before 247 (never an empty, silent gate)
"""
import ast, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = open(os.path.join(HERE, 'check-data.py'), encoding='utf-8').read()

passed = failed = 0
def ok(label, good, detail=''):
    global passed, failed
    if good: passed += 1; print('  ok   ' + label)
    else: failed += 1; print('  FAIL ' + label + ('   saw: %s' % (detail,) if detail != '' else ''))

tree = ast.parse(SRC)
want = ('has_billing_parent', 'sign_in_findings')
defs = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in want]
ns = {}
exec(compile(ast.Module(body=defs, type_ignores=[]), 'check-data.py', 'exec'), ns)
ok('the gate defines both rules as functions (so they can be read without a database)', all(w in ns for w in want), sorted(ns))
hbp, sif = ns.get('has_billing_parent'), ns.get('sign_in_findings')

print('\n1. three payers')
OWN = {'id': 'v1', 'slug': 'own-pub', 'founding_id': 'f1', 'group_id': None, 'host_account_id': None}
GRP = {'id': 'v2', 'slug': 'group-pub', 'founding_id': None, 'group_id': 'g1', 'host_account_id': None}
SHELL = {'id': 'v3', 'slug': 'shell-pub', 'founding_id': None, 'group_id': None, 'host_account_id': 'h1'}
SHELL2 = {'id': 'v4', 'slug': 'test-shell-pub', 'founding_id': None, 'group_id': None, 'host_account_id': 'h2'}
NONE = {'id': 'v5', 'slug': 'nobody-pub', 'founding_id': None, 'group_id': None, 'host_account_id': None}
PRE247 = {'id': 'v6', 'slug': 'old-pub', 'founding_id': None, 'group_id': None}
ok('own account, group, host: each a billing parent', hbp(OWN) and hbp(GRP) and hbp(SHELL))
ok('no payer at all (or a row read before 247 with neither): no billing parent', not hbp(NONE) and not hbp(PRE247))

print('\n2-4. who can sign in')
staff = [{'venue_id': 'v1', 'role': 'host'}, {'venue_id': 'v2', 'role': 'manager'}, {'venue_id': 'v3', 'role': 'host'}]
OWN_NOBODY = {'id': 'v7', 'slug': 'own-empty', 'founding_id': 'f2', 'group_id': None, 'host_account_id': None}
r = sif([OWN, GRP, SHELL, SHELL2, OWN_NOBODY], staff)
slugs = lambda k: [v['slug'] for v in r[k]]
ok('a host-billed venue with the host\'s staff row only: not "hosts but no manager/owner"', 'shell-pub' not in slugs('no_owner'), r)
ok('a host-billed venue with no staff row: "no sign-in yet" (LOW), not "NOBODY can sign in" (HIGH)',
   slugs('host_no_login') == ['test-shell-pub'] and 'test-shell-pub' not in slugs('no_login'), r)
ok('its own account with a host only: still "hosts but no manager/owner" (as before)', slugs('no_owner') == ['own-pub'], r)
ok('its own account with nobody: still "NOBODY can sign in" (HIGH, as before)', slugs('no_login') == ['own-empty'], r)
ok('a group venue with a manager: nothing', 'group-pub' not in slugs('no_login') + slugs('no_owner') + slugs('host_no_login'), r)
r2 = sif([PRE247], [])
ok('a row read before 247 (no host_account_id): judged exactly as before', slugs('no_login') == ['own-empty'] and [v['slug'] for v in r2['no_login']] == ['old-pub'], r2)

print('\n5. the read')
ok('the venue read asks for host_account_id', '",host_account_id&limit=2000"' in SRC.replace("VENUE_COLS + ", ''))
ok('...and reads again without it when that fails (before 247), saying so in the notes',
   'VENUE_COLS + "&limit=2000"' in SRC and 'migration 247 not run' in SRC)
ok('the gate uses the two rules (not a copy of the old two-payer test)',
   'orphans = [v for v in active if not has_billing_parent(v)]' in SRC and 'sign_in_findings(active, staff)' in SRC
   and 'not v.get("founding_id") and not v.get("group_id")]' not in SRC)

print('')
if failed: print('%d of %d CHECKS FAILED' % (failed, passed + failed)); sys.exit(1)
print('ALL %d CHECKS PASSED' % passed)
