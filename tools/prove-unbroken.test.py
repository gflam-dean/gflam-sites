#!/usr/bin/env python3
"""PROVE-CHECKS RUNS EACH SUITE UNBROKEN FIRST, and refuses the rows of a suite that is already red (5 Dec 2026).

A proof is "the suite went red after the break". A suite that is red BEFORE any break (a FAIL line, a crash,
a last line the pass judge refuses, fewer checks than its pin) made every row of its label read "ok": seven
suites' rows were hollow for weeks (review-tue15-a2-prove-real S1). tools/prove-checks.py now runs the suite
(or the gate, for a gate-check label) once UNBROKEN in the same copy, judges it with tools/passwording.py and
holds it to its pin with the ledger's own count; red means every row it judges is UNPROVEN-SUITE-RED and the
run exits 4. The unbroken result is kept for the whole run: one unbroken run per suite, however many rows.

No network, no Chrome, no real suite: prove-checks.main() runs here against a throwaway repo of fake suites
(and a fake release-check.py for the gate labels), with its own pin file.

    python3 tools/prove-unbroken.test.py
"""
import contextlib, importlib.util, io, json, os, re, shutil, sys, tempfile, textwrap

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS = os.path.join(ROOT, 'tools')
sys.path.insert(0, TOOLS)
import gatelib

ran = bad = 0


def ok(name, cond, saw=None):
    global ran, bad
    ran += 1
    if cond:
        print('  ok   ' + name)
    else:
        bad += 1
        print('  FAIL ' + name + ('' if saw is None else '   saw: ' + str(saw)[-400:]))


def load_pc():
    spec = importlib.util.spec_from_file_location('pc_unbroken', os.path.join(TOOLS, 'prove-checks.py'))
    m = importlib.util.module_from_spec(spec)
    saved = sys.argv
    sys.argv = ['prove-checks.py', '--list']
    try:
        spec.loader.exec_module(m)
    finally:
        sys.argv = saved
    return m


pc = load_pc()
TMP = tempfile.mkdtemp(prefix='prove-unbroken-')

# Every suite run prove-checks makes goes through gatelib.run_suite: counted here by file name.
RUNS = {}
_real_run_suite = gatelib.run_suite


def counting_run_suite(cmd, *a, **k):
    name = os.path.basename(cmd[-1])
    RUNS[name] = RUNS.get(name, 0) + 1
    return _real_run_suite(cmd, *a, **k)


gatelib.run_suite = counting_run_suite

# A suite that reads tools/target.txt and passes while it says GOOD. `end` is how it ends when it passes.
GREEN = '''
import sys
t = open('tools/target.txt').read()
if t.count('GOOD') == 3:
    print('  ok   the target says GOOD')
    print(%r)
    sys.exit(0)
print('  FAIL the target lost GOOD')
print('0 of 1 checks passed')
sys.exit(1)
'''
# The gate: one check per marker file, FAIL when the file says BAD; prints the gate's own closing words.
FAKE_GATE = '''
import os, sys
open(%r, 'a').write(' '.join(sorted(os.listdir('gatecheck'))) + '\\n')   # one line per gate run
for name in sorted(os.listdir('gatecheck')):
    t = open(os.path.join('gatecheck', name)).read()
    print(('  FAIL ' if 'BAD' in t else '  ok   ') + 'gate check ' + name)
if os.path.exists('gatecheck-crash-once') and not os.path.exists(%r):
    open(%r, 'w').write('crashed once'); print('Traceback: the gate fell over once'); sys.exit(1)
if os.path.exists('gatecheck-crash'):
    print('Traceback: the gate fell over'); sys.exit(1)
print('12 checks in total')
'''


def repo(suites, gatechecks=None, crash=False, pins=None, crash_once=False):
    """A throwaway repo: tools/<name> for each suite body, tools/target.txt, a fake gate, a pin file."""
    d = tempfile.mkdtemp(dir=TMP)
    os.makedirs(os.path.join(d, 'tools'))
    os.makedirs(os.path.join(d, 'gatecheck'))
    io.open(os.path.join(d, 'tools', 'target.txt'), 'w').write('GOOD one\nGOOD two\nGOOD three\n')
    for name, body in suites.items():
        io.open(os.path.join(d, 'tools', name), 'w').write(textwrap.dedent(body))
    io.open(os.path.join(d, 'tools', 'release-check.py'), 'w').write(FAKE_GATE % (os.path.join(d, 'gate-runs.log'), os.path.join(d, 'crashed-once'), os.path.join(d, 'crashed-once')))
    for name, body in (gatechecks or {}).items():
        io.open(os.path.join(d, 'gatecheck', name), 'w').write(body)
    if crash:
        io.open(os.path.join(d, 'gatecheck-crash'), 'w').write('x')
    if crash_once:
        io.open(os.path.join(d, 'gatecheck-crash-once'), 'w').write('x')
    ledger = os.path.join(d, 'pins.json')
    json.dump(pins or {}, io.open(ledger, 'w'))
    return d, ledger


def run(root, ledger, rows, label=''):
    """prove-checks.main() on `root` with `rows` as its table. (exit code, output, suite runs, unbroken runs)."""
    RUNS.clear()
    pc.ROOT, pc.LEDGER, pc.MUTATIONS = root, ledger, rows
    pc.UNBROKEN.clear()
    del pc.UNBROKEN_RUNS[:]
    del pc.UNBROKEN_RETRIES[:]
    del pc.FLAKY[:]
    pc._SUITE_INDEX.clear()
    saved = sys.argv
    sys.argv = ['prove-checks.py'] + ([label] if label else [])
    buf = io.StringIO()
    try:
        with contextlib.redirect_stdout(buf):
            code = pc.main()
    finally:
        sys.argv = saved
    return code, re.sub(r'\x1b\[[0-9;]*m', '', buf.getvalue()), dict(RUNS), list(pc.UNBROKEN_RUNS)


def gate_runs(d):
    p = os.path.join(d, 'gate-runs.log')
    return io.open(p).read().splitlines() if os.path.exists(p) else []


def row(label, find, repl='BROKEN', rel='tools/target.txt'):
    return (label, rel, find, repl, 'breaks ' + find)


try:
    print('1. a suite that is red unbroken is refused: exit 4, UNPROVEN-SUITE-RED, no break applied')
    d, led = repo({'red.test.py': "import sys\nprint('  FAIL always')\nprint('0 of 1 checks passed')\nsys.exit(1)\n"})
    code, out, runs, unb = run(d, led, [row('red.test.py', 'GOOD one'), row('red.test.py', 'GOOD two')], 'red.test.py')
    ok('a red suite exits 4 (non-zero)', code == 4, (code, out))
    ok('it says the suite is red unbroken, its rows prove nothing, fix the suite first',
       'red.test.py is red unbroken: its rows prove nothing: fix the suite first' in out, out)
    ok('each of its 2 rows is UNPROVEN-SUITE-RED, none proven, none BLIND',
       out.count('UNPROVEN-SUITE-RED red.test.py') == 2
       and '0 proven, 0 BLIND, 0 mutation(s) that no longer apply, 2 UNPROVEN-SUITE-RED' in out, out)
    ok('the full refusal is printed once for the suite, not once per row', out.count('REFUSED suite red.test.py is red unbroken') == 1, out)
    ok('the red suite ran TWICE unbroken (one retry) and never under a break', runs.get('red.test.py') == 2, runs)
    ok('the refusal says it was red twice', 'red twice: once more on the retry' in out, out)

    print('\n2. the pass judge\'s last-line rule is the rule: an unaccepted last line is red even at exit 0')
    d, led = repo({'words.test.py': "print('  ok   the target says GOOD')\nprint('done, all good')\n"})
    code, out, runs, unb = run(d, led, [row('words.test.py', 'GOOD one')], 'words.test.py')
    ok('a suite ending "done, all good" (exit 0, no FAIL) is refused, exit 4', code == 4 and '1 UNPROVEN-SUITE-RED' in out, out)
    ok('the refusal names the judge\'s reason (the last line is not a pass line)', 'the last line is not a pass line' in out, out)
    for end in ('1 of 1 checks passed', 'PASS 1 checks', 'All 1 checks passed'):
        d, led = repo({'fmt.test.py': GREEN % end})
        code, out, runs, unb = run(d, led, [row('fmt.test.py', 'GOOD one')], 'fmt.test.py')
        ok('a suite ending "%s" (a format the judge accepts) proceeds and is proven' % end,
           code == 0 and '1 proven, 0 BLIND' in out and 'UNPROVEN' not in out.replace('0 UNPROVEN-SUITE-RED', ''), out)
    d, led = repo({'pair.test.py': GREEN.replace("print(%r)", "print('1 passed, 0 failed'); print('PASS')")})
    code, out, runs, unb = run(d, led, [row('pair.test.py', 'GOOD one')], 'pair.test.py')
    ok('the older jsc pair "1 passed, 0 failed / PASS" proceeds and is proven', code == 0 and '1 proven, 0 BLIND' in out, out)
    d, led = repo({'crash.test.py': "raise SystemExit('Could not open file')\n"})
    code, out, runs, unb = run(d, led, [row('crash.test.py', 'GOOD one')], 'crash.test.py')
    ok('a suite that crashes unbroken is refused, exit 4', code == 4 and 'crash.test.py is red unbroken' in out, out)

    print('\n3. a green suite proceeds, and its unbroken run is made ONCE for all its rows')
    d, led = repo({'green.test.py': GREEN % 'ALL 1 CHECKS PASSED'},
                  pins={'tools/green.test.py': {'checks': 1, 'counted_by': 'lines'}})
    rows = [row('green.test.py', 'GOOD one\nGOOD two\nGOOD three'), row('green.test.py', '<<ALL:GOOD>>'), row('green.test.py', '<<EMPTY>>')]
    code, out, runs, unb = run(d, led, rows, 'green.test.py')
    ok('a green suite at its pin proceeds: 3 proven, 0 refused, exit 0',
       code == 0 and '3 proven, 0 BLIND, 0 mutation(s) that no longer apply, 0 UNPROVEN-SUITE-RED' in out, out)
    ok('3 rows ran the suite 4 times: once unbroken, once per break', runs.get('green.test.py') == 4, runs)
    ok('exactly one unbroken run was made', len(unb) == 1 and unb[0][0] == 'suite', unb)
    # A row whose mutation no longer applies runs nothing at all, unbroken included.
    code, out, runs, unb = run(d, led, [row('green.test.py', 'NOT IN THE FILE')], 'green.test.py')
    ok('a row that no longer applies runs no suite (no unbroken run for nothing)', not runs and not unb and code == 0, (runs, unb, out))

    print('\n4. a suite under its pin in suite-counts.json is red unbroken')
    d, led = repo({'thin.test.py': GREEN % 'ALL 1 CHECKS PASSED'}, pins={'tools/thin.test.py': {'checks': 5, 'counted_by': 'lines'}})
    code, out, runs, unb = run(d, led, [row('thin.test.py', 'GOOD one')], 'thin.test.py')
    ok('1 check against a pin of 5 is refused, exit 4, naming the pin',
       code == 4 and 'it ran 1 checks and its pin in suite-counts.json says 5' in out, out)
    d, led = repo({'total.test.py': "print('ALL 3 CHECKS PASSED')\n"}, pins={'tools/total.test.py': {'checks': 3, 'counted_by': 'lines'}})
    code, out, runs, unb = run(d, led, [row('total.test.py', 'GOOD one')], 'total.test.py')
    ok('a suite pinned by lines that now prints only a total is refused, exit 4',
       code == 4 and 'printed only a total' in out, out)
    d, led = repo({'total.test.py': GREEN.replace("print('  ok   the target says GOOD')\n    ", '') % 'ALL 1 CHECKS PASSED'},
                  pins={'tools/total.test.py': {'checks': 1, 'counted_by': 'total'}})
    code, out, runs, unb = run(d, led, [row('total.test.py', 'GOOD one')], 'total.test.py')
    ok('a suite pinned by its total, at its total, proceeds', code == 0 and '1 proven' in out, out)

    print('\n5. a whole run with a red and a green suite: green rows proven, red rows refused, exit 4')
    d, led = repo({'green.test.py': GREEN % 'ALL 1 CHECKS PASSED',
                   'red.test.py': "import sys\nprint('  FAIL always')\nprint('0 of 1 checks passed')\nsys.exit(1)\n"})
    rows = [row('green.test.py', 'GOOD one'), row('red.test.py', 'GOOD one'), row('green.test.py', 'GOOD two'), row('red.test.py', 'GOOD two')]
    code, out, runs, unb = run(d, led, rows, '.test.py')
    ok('2 proven, 2 UNPROVEN-SUITE-RED, exit 4', code == 4 and '2 proven, 0 BLIND, 0 mutation(s) that no longer apply, 2 UNPROVEN-SUITE-RED' in out, out)
    ok('one unbroken decision per suite, two in all (the red one retried once)', len(unb) == 2 and runs == {'green.test.py': 3, 'red.test.py': 2}, (unb, runs))

    print('\n6. a gate-check label: the gate runs once unbroken; a label it already fails, or a crashed gate, is refused')
    d, led = repo({}, gatechecks={'alpha': 'fine', 'beta': 'BAD already'})
    rows = [row('gate check alpha', 'fine', 'BAD', rel='gatecheck/alpha'), row('gate check alpha', '<<ALL:fine>>', 'BAD', rel='gatecheck/alpha'),
            row('gate check beta', 'BAD already', 'BAD still', rel='gatecheck/beta')]
    code, out, runs, unb = run(d, led, rows, 'gate check')
    ok('the alpha rows are proven, the beta row (FAIL unbroken) is refused, exit 4',
       code == 4 and '2 proven, 0 BLIND, 0 mutation(s) that no longer apply, 1 UNPROVEN-SUITE-RED' in out, out)
    ok('the refusal quotes the gate\'s own FAIL line', 'it already says FAIL for this label unbroken: FAIL gate check beta' in out, out)
    ok('the gate ran unbroken ONCE for the three rows', len(unb) == 1 and unb[0] == ('gate', ('--skip-chrome',), False), unb)
    ok('the gate ran 4 times in all: unbroken, once per alpha break, the retry for beta; never broken for beta', len(gate_runs(d)) == 4, gate_runs(d))
    d, led = repo({}, gatechecks={'alpha': 'fine'}, crash=True)
    code, out, runs, unb = run(d, led, [row('gate check alpha', 'fine', rel='gatecheck/alpha')], 'gate check')
    ok('a gate that crashes unbroken refuses its labels, exit 4', code == 4 and 'it crashed unbroken' in out, out)
    d, led = repo({}, gatechecks={'beta': 'BAD already'})
    code, out, runs, unb = run(d, led, [('gate check beta', 'gatecheck/beta', '<<COPYTO:gatecheck/gamma>>', None, 'a second file')], 'gate check')
    ok('a <<COPYTO:>> row is held to the same rule: refused, and the second file never written',
       code == 4 and '1 UNPROVEN-SUITE-RED' in out and gate_runs(d) == ['beta', 'beta'], (gate_runs(d), out))

    print('\n7. one retry: red twice is refused; red once then green is FLAKY, proven on the green run, and said')
    flag = os.path.join(TMP, 'flaky-once')
    once = ("import os, sys\nif not os.path.exists(%r):\n    open(%r, 'w').write('x'); print('  FAIL a loaded Mac'); print('0 of 1 checks passed'); sys.exit(1)\n" % (flag, flag)
            + GREEN % 'ALL 1 CHECKS PASSED')
    d, led = repo({'flaky.test.py': once})
    code, out, runs, unb = run(d, led, [row('flaky.test.py', 'GOOD one'), row('flaky.test.py', 'GOOD two')], 'flaky.test.py')
    ok('a suite red once then green proceeds: 2 proven, 0 refused, exit 0',
       code == 0 and '2 proven, 0 BLIND, 0 mutation(s) that no longer apply, 0 UNPROVEN-SUITE-RED' in out, out)
    ok('it is named FLAKY once as it happens and counted in the summary',
       out.count('FLAKY suite flaky.test.py was red unbroken once') == 1 and '1 FLAKY unbroken (red once, green on the retry' in out, out)
    ok('red, retry, then one run per break: 4 runs, one decision, one retry',
       runs.get('flaky.test.py') == 4 and len(unb) == 1 and len(pc.UNBROKEN_RETRIES) == 1, (runs, unb, pc.UNBROKEN_RETRIES))
    d, led = repo({'green.test.py': GREEN % 'ALL 1 CHECKS PASSED'})
    code, out, runs, unb = run(d, led, [row('green.test.py', 'GOOD one')], 'green.test.py')
    ok('a green suite is never retried and says nothing of FLAKY', runs.get('green.test.py') == 2 and not pc.UNBROKEN_RETRIES and 'FLAKY' not in out, (runs, out))
    d, led = repo({}, gatechecks={'alpha': 'fine'}, crash_once=True)
    code, out, runs, unb = run(d, led, [row('gate check alpha', 'fine', 'BAD', rel='gatecheck/alpha')], 'gate check')
    ok('a gate that crashes once unbroken and runs on the retry: FLAKY, the label proven, exit 0',
       code == 0 and '1 proven' in out and 'FLAKY the gate --local --skip-chrome, label gate check alpha' in out and len(gate_runs(d)) == 3, (gate_runs(d), out))

    print('\n8. a suite the ledger counts 0 checks in is red, pinned or not (check-suite-ledger "ran no checks at all")')
    d, led = repo({'bare.test.py': "print('PASS 3 checks')\n"})
    code, out, runs, unb = run(d, led, [row('bare.test.py', 'GOOD one')], 'bare.test.py')
    ok('no pin, "PASS 3 checks" alone (the judge accepts it, the ledger counts 0): refused, exit 4',
       code == 4 and 'it ran no checks at all' in out, out)

    print('\n9. --list and the command line are unchanged; there is no way to skip the unbroken run')
    d, led = repo({}, gatechecks={'beta': 'BAD already'})
    RUNS.clear()
    pc.ROOT = d
    pc.MUTATIONS, pc.MUTATIONS_LIVE = [row('gate check beta', 'BAD already', 'BAD x', rel='gatecheck/beta')], []
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        lc = pc.check_mutations_still_apply()
    ok('--list (check_mutations_still_apply) runs no suite and no unbroken run', lc == 0 and not RUNS and 'All 1 apply' in buf.getvalue(), buf.getvalue())
    for flag in ('--skip-unbroken-check', '--no-unbroken', '--force'):
        try:
            with contextlib.redirect_stderr(io.StringIO()):
                pc.parse_cmdline([flag, 'x.test.py'])
            code = 0
        except SystemExit as e:
            code = e.code
        ok('%s is refused (exit 2): no escape hatch' % flag, code == 2, code)
    pc_src = io.open(os.path.join(TOOLS, 'prove-checks.py'), encoding='utf-8').read()
    ok('the tool exits with main()\'s code', 'sys.exit(main())' in pc_src)
finally:
    gatelib.run_suite = _real_run_suite
    shutil.rmtree(TMP, ignore_errors=True)

print('')
print(('%d of %d checks passed' % (ran - bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
sys.exit(1 if bad else 0)
