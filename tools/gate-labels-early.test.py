#!/usr/bin/env python3
"""THE EARLY LABEL CHECK (tools/gate-labels-early.py, Jobs 533) judges a scratch tree, never the real release.

    python3 tools/gate-labels-early.test.py

Scratch trees in a temp folder: complete ledger = green; a ledger missing one suite = red naming it and the fix line;
tools/staging suites count; a RUN_BY_HAND suite does not; a missing or broken ledger refuses; the real tree is green;
release.py calls the check in step 0 BEFORE the stamp check (read from its source, release.py is never run)."""
import importlib.util, io, json, os, shutil, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('gate_labels_early', os.path.join(ROOT, 'tools', 'gate-labels-early.py'))
E = importlib.util.module_from_spec(spec); spec.loader.exec_module(E)
PASS, FAIL = [0], [0]


def ok(label, good, detail=''):
    (PASS if good else FAIL)[0] += 1
    print('  %s  %s%s' % ('PASS' if good else 'FAIL', label, ('  (%s)' % (detail,)) if detail and not good else ''))


TMP = tempfile.mkdtemp(prefix='gate-labels-early-')


def tree(name, suites, labels, hand=(), staging=()):
    r = os.path.join(TMP, name); os.makedirs(os.path.join(r, 'tools', 'staging'))
    for s in suites:
        io.open(os.path.join(r, 'tools', s), 'w').write('# suite\n')
    for s in staging:
        io.open(os.path.join(r, 'tools', 'staging', s), 'w').write('# suite\n')
    io.open(os.path.join(r, 'tools', 'release-check.py'), 'w').write(
        'RUN_BY_HAND = {\n%s}\n' % ''.join("    %r: 'why',\n" % h for h in hand))
    if labels is not None:
        io.open(os.path.join(r, 'tools', 'gate-labels.json'), 'w').write(json.dumps({'labels': labels}))
    return r


S = ['a.test.py', 'b-in-chrome.test.py', 'c.test.py']
t = tree('complete', S, S + ['some other check'], staging=['s.test.py'])
io.open(os.path.join(t, 'tools', 'gate-labels.json'), 'w').write(json.dumps({'labels': S + ['s.test.py', 'x']}))
good, lines = E.report(t)
ok('a complete ledger is green', good and E.unpinned_suites(t) == [], lines)

t = tree('missing', S, ['a.test.py', 'c.test.py'])
good, lines = E.report(t)
ok('the fix line is correct for a name that sorts last (comma above, none after) and for the middle', 'sorts LAST' in E.FIX and 'none after it' in E.FIX and 'in sorted place' in E.FIX)
ok('a ledger missing one suite is red and names it', not good and 'b-in-chrome.test.py' in '\n'.join(lines) and 'a.test.py' not in '\n'.join(lines[1:-2]), lines)
ok('the exact fix line is printed', lines[-2].startswith('Fix: add the name(s) above') and 'tools/gate-labels.json' in lines[-2] and lines[-1] == 'JSON lines to insert: "b-in-chrome.test.py",', lines[-2:])

t = tree('staging', ['a.test.py'], ['a.test.py'], staging=['s.test.py'])
ok('a tools/staging suite that is not pinned is red', E.unpinned_suites(t) == ['s.test.py'], E.unpinned_suites(t))

t = tree('hand', ['a.test.py', 'purge.test.py'], ['a.test.py'], hand=['purge.test.py'])
ok('a RUN_BY_HAND suite inside tools/ IS asked for (the gate runs and labels it, as it does every tools/*.test.py)', E.unpinned_suites(t) == ['purge.test.py'], E.unpinned_suites(t))

# venueplay-backend/tools/*.test.py (5 Dec 2026, A5 R2/R3): the gate runs and labels them, less a RUN_BY_HAND name there.
t = tree('backend', ['a.test.py'], ['a.test.py'], hand=['purge.test.py'])
os.makedirs(os.path.join(t, 'venueplay-backend', 'tools'))
for s in ('payers.test.py', 'purge.test.py', 'helper.py'):
    io.open(os.path.join(t, 'venueplay-backend', 'tools', s), 'w').write('# suite\n')
ok('a venueplay-backend/tools suite that is not pinned is red, named alone', E.unpinned_suites(t) == ['payers.test.py'], E.unpinned_suites(t))
io.open(os.path.join(t, 'tools', 'gate-labels.json'), 'w').write(json.dumps({'labels': ['a.test.py', 'payers.test.py']}))
ok('pinned, it is green; the RUN_BY_HAND suite beside it is never asked for (the gate does not run it there)', E.unpinned_suites(t) == [], E.unpinned_suites(t))

t = tree('noledger', S, None)
good, lines = E.report(t)
ok('no ledger refuses (never "nothing pinned" read as green)', not good and lines[0].startswith('REFUSED'), lines)
io.open(os.path.join(t, 'tools', 'gate-labels.json'), 'w').write('{not json')
good, lines = E.report(t)
ok('a broken ledger refuses', not good and lines[0].startswith('REFUSED'), lines)
r = subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'gate-labels-early.py'), t], capture_output=True, text=True)
ok('as a command: exit 3 on a refusal', r.returncode == 3, r.returncode)
t = tree('cmdmissing', S, ['a.test.py'])
r = subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'gate-labels-early.py'), t], capture_output=True, text=True)
ok('as a command: exit 1 when a suite is unpinned, the name in the output', r.returncode == 1 and 'c.test.py' in r.stdout, (r.returncode, r.stdout[-200:]))

good, lines = E.report(ROOT)
ok('this tree: every suite the gate runs is pinned', good, lines[:4])

src = io.open(os.path.join(ROOT, 'tools', 'release.py'), encoding='utf-8').read()
s0 = src.index("step(0, 'the tree is clean")
ok('release.py loads and calls the check in step 0, before the stamp check, and stops on it',
   'gate-labels-early.py' in src and 'report(ROOT)' in src[s0:] and src.index('report(ROOT)', s0) < src.index("stamp-workers.py', '--check'", s0)
   and 'if not good_labels:\n        stop(' in src[src.index('report(ROOT)', s0):src.index("stamp-workers.py', '--check'", s0)])
ok('the plan RUNS the read-only check, not only says it would', "report(ROOT)" in src[src.index('if plan:'):src.index("step(0, 'the tree is clean")])

shutil.rmtree(TMP, ignore_errors=True)
print('\n%d passed, %d failed' % (PASS[0], FAIL[0]))
print('All %d checks passed' % PASS[0] if not FAIL[0] else '%d FAILED' % FAIL[0])
sys.exit(1 if FAIL[0] else 0)
