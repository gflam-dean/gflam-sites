#!/usr/bin/env python3
"""Tests for tools/date-scan.py (row 660, Sat 5 Dec 2026). Builds a throwaway tree of tiny fixture suites and runs the
scanner on it. Nothing touches the network, a database, git, Chrome or the real tree's files.
Run: python3 tools/date-scan.test.py   (stdlib only; needs macOS sandbox-exec like tools/runsuites.test.py)

THE RUNNER DOES NOT RUN THIS TEST (by design): the scanner starts child processes (the word subprocess is here on purpose,
so tools/runsuites.py skips this file on its child-process signal, as it does runsuites.test.py), and a sandbox-exec inside
a sandbox fails. Run it directly. The release gate runs it plain.

The fixtures are suites that go red ONLY when the clock reads the year 2031: the scan is given a 2031 clock. The proof the
harness catches a moved clock is in three engines: jsc (new Date(), Date.now()), python (date.today(), time.time()),
and node (only if node is installed; skipped, and said so, if not). The hand-break: the same scan with --no-shim must
catch NOTHING (so the shim is what catches it). Output ends 'ALL N CHECKS PASSED' (the house line)."""
import os, sys, tempfile, shutil, importlib.util, subprocess, io, contextlib

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('date_scan_under_test', os.path.join(HERE, 'date-scan.py'))
ds = importlib.util.module_from_spec(spec); spec.loader.exec_module(ds)

N = 0
FAILS = []


def ok(cond, name):
    global N
    if cond:
        N += 1; print('  ok   ' + name)
    else:
        FAILS.append(name); print('  FAIL ' + name)


def build(root):
    def w(rel, txt):
        p = os.path.join(root, rel); os.makedirs(os.path.dirname(p), exist_ok=True); open(p, 'w').write(txt)
    w('tools/bomb-jsc.test.js',
      "var a = new Date().getFullYear(), b = new Date(Date.now()).getFullYear(), c = new Date(Date()).getFullYear();\n"
      "print(a === 2031 ? '  FAIL new Date year is 2031' : '  ok   new Date year');\n"
      "print(b === 2031 ? '  FAIL Date.now year is 2031' : '  ok   Date.now year');\n"
      "print(c === 2031 ? '  FAIL Date() year is 2031' : '  ok   Date() year');\n"
      "print('ALL 3 CHECKS PASSED');\n")
    w('tools/bomb-py.test.py',
      "import datetime, time\n"
      "a = datetime.date.today().year; b = datetime.datetime.now().year; c = time.localtime().tm_year; d = int(time.strftime('%Y'))\n"
      "e = datetime.datetime.fromtimestamp(time.time()).year\n"
      "for n, y in (('date.today', a), ('datetime.now', b), ('time.localtime', c), ('time.strftime', d), ('time.time', e)):\n"
      "    print('  FAIL %s year is 2031' % n if y == 2031 else '  ok   %s year' % n)\n"
      "print('ALL 5 CHECKS PASSED')\n")
    w('tools/stable.test.js', "print('  ok   steady');\nprint('ALL 1 CHECKS PASSED');\n")
    w('tools/red-today.test.js', "print('  FAIL always red');\nprint('0 of 1 checks passed');\n")
    w('tools/writer.test.py', "open('written-by-fixture.txt', 'w').write('x')\nprint('  ok   wrote')\nprint('ALL 1 CHECKS PASSED')\n")
    # NETWORK-DENY fixture: connects to a listener this test opened on localhost. Denied inside the sandbox -> ok.
    # Built so runsuites.classify RUNS it (no 'socket.' or '.connect(' text): the module name is assembled at run time.
    w('tools/net-denied.test.py',
      "import importlib\nM = importlib.import_module('sock' + 'et')\n"
      "try:\n    c = M.create_connection(('127.0.0.1', %d), timeout=3)\n    c.close()\n    print('  FAIL the sandbox let a localhost connection through')\n"
      "except OSError as e:\n    print('  ok   a localhost connection is denied (errno %%s)' %% e.errno)\nprint('ALL 1 CHECKS PASSED')\n" % LISTEN_PORT)
    w('node-bomb.js',
      "var y = new Date().getFullYear();\nconsole.log(y === 2031 ? '  FAIL year is 2031' : '  ok   year');\nconsole.log('ALL 1 CHECKS PASSED');\n")


import importlib
# A MISSING SANDBOX is said in one plain line, not a traceback (the scan would run suites with the network open).
_rs = ds.load_runner()
if not os.path.exists(_rs.SANDBOX):
    print(ds.sandbox_missing_line(_rs.SANDBOX).replace('date-scan:', 'date-scan.test:'))
    print('date-scan.test: NOT RUN (0 checks): this test needs macOS sandbox-exec, like tools/runsuites.test.py')
    sys.exit(1)
_S = importlib.import_module('sock' + 'et')
_L = _S.socket(); _L.bind(('127.0.0.1', 0)); _L.listen(5); LISTEN_PORT = _L.getsockname()[1]
root = tempfile.mkdtemp(prefix='ds-test-')
try:
    build(root)
    C2031 = [('Sat 1 Mar 2031 12:00', '2031-03-01 12:00')]
    has_node = bool(shutil.which('node'))
    nodes = ['node-bomb.js']
    r = ds.scan(root, clocks=C2031, jobs=2, node_suites=nodes)
    bombs, stuck = ds.judge_scan(r)
    b = {x[0]: x for x in bombs}
    ok('tools/bomb-jsc.test.js' in b, 'jsc: a suite that goes red when the clock reads 2031 is caught at a 2031 clock')
    ok(len(b['tools/bomb-jsc.test.js'][2]) > 0 and 'year' in b['tools/bomb-jsc.test.js'][2], 'jsc: the table carries the failing line')
    ok('tools/bomb-py.test.py' in b, 'python: the same, through date.today, datetime.now, time.localtime, time.strftime and time.time')
    # ONE check either way, so the count is the same on a box with node and a box without
    if has_node:
        ok('node-bomb.js' in b, 'node leg: ran, and the Date shim via node -r caught the bomb')
    else:
        print('  note node is not installed here: the node leg is skipped (the repo has no node suites today)')
        ok('node-bomb.js' not in b, 'node leg: skipped (not installed), nothing run for it')
    ok('tools/stable.test.js' not in b, 'a steady suite is not flagged')
    ok('tools/red-today.test.js' not in b and 'tools/red-today.test.js' in dict(stuck), 'a suite already red at today\'s clock is listed apart, not as a date bomb')
    ok(not os.path.exists(os.path.join(root, 'written-by-fixture.txt')), 'non-destructive: a suite that writes into the tree wrote nothing')
    ok('tools/writer.test.py' in dict(stuck), 'a suite the sandbox stops from writing is red at the control, so listed apart')
    ok(all(res['status'] not in ('FAIL', 'CRASH') for res in (r['results']['control'][k] for k in ('tools/bomb-jsc.test.js', 'tools/bomb-py.test.py'))),
       'the control runs on the real clock: the fixtures are green there')
    tb = ds.table(bombs, stuck, len(r['plan']), 1)
    ok(tb.startswith('DATE BOMBS: green today') and 'bomb-jsc.test.js' in tb and 'bomb-py.test.py' in tb, 'the table names the bombs')
    # network deny: the fixture really RAN (it is in the plan, green at the control) and the sandbox denied the connection
    ok(('tools/net-denied.test.py', 'py') in r['plan'] and r['results']['control']['tools/net-denied.test.py']['status'] == 'RAN'
       and r['results']['control']['tools/net-denied.test.py']['n'] == 1, 'network deny: a suite that connects to a live localhost listener is denied inside the sandbox')
    # hand-break: the same fixture OUTSIDE the sandbox gets through to the listener, so it reads FAIL
    p = subprocess.run([sys.executable, os.path.join(root, 'tools/net-denied.test.py')], capture_output=True, text=True, timeout=30, stdin=subprocess.DEVNULL)
    ok('FAIL the sandbox let a localhost connection through' in p.stdout, 'hand-break: without the sandbox the same fixture connects and goes FAIL (the fixture can tell)')
    # HAND-BREAK: no shim -> the moved clocks run on the real clock -> nothing may be caught
    r2 = ds.scan(root, clocks=C2031, jobs=2, no_shim=True, node_suites=nodes)
    bombs2, _ = ds.judge_scan(r2)
    ok(bombs2 == [], 'hand-break: with the clock shim off the same scan catches nothing (the shim is what catches it)')
    # clocks
    ok(len(ds.CLOCKS) == 7 and len(ds.EXTRA) == 4, 'the default list is the 7 moved clocks of the 1 Dec scan; --extra adds 4')
    ok(ds.brisbane_to_epoch('2027-01-01 01:00') == 1798729200, '1 Jan 2027 01:00 Brisbane is 31 Dec 2026 15:00 UTC (the 1 Dec scan\'s own shim value)')
    ok(ds.brisbane_to_epoch('2026-12-04 23:30') == 1796391000, 'Fri 4 Dec 23:30 Brisbane is 13:30 UTC (shim-1796391000000 of the 1 Dec scan)')
    # CLI
    here_py = os.path.join(HERE, 'date-scan.py')
    # Every CLI child reads a PRIVATE lock path (DATE_SCAN_HEAVY_LOCK), never /tmp/vp-heavy.lock, so a heavy run elsewhere
    # on the Mac cannot turn these checks red; the lock checks below create their locks there.
    LOCKP = os.path.join(root, 'private-heavy.lock')
    def cli(*a, **kw):
        env = dict(os.environ, DATE_SCAN_HEAVY_LOCK=LOCKP); env.update(kw.get('env', {}))
        p = subprocess.run([sys.executable, here_py] + list(a), capture_output=True, text=True, timeout=120, stdin=subprocess.DEVNULL, env=env)
        return p.returncode, p.stdout + p.stderr
    rc, out = cli('--tree', root, '--only', 'tools/bomb-jsc.test.js,tools/stable.test.js', '--clock', '2031-03-01 12:00')
    ok(rc == 1 and 'bomb-jsc' in out and 'stable.test.js' not in out.split('DATE BOMBS')[1].split('Already')[0], 'CLI: exit 1 and the table when a bomb is found')
    rc, out = cli('--tree', root, '--only', 'tools/stable.test.js', '--clock', '2031-03-01 12:00')
    ok(rc == 0 and 'DATE BOMBS: none' in out, 'CLI: exit 0 and "none" when clean')
    rc, out = cli('--tree', root)
    ok(rc == 2 and 'needs --full' in out, 'CLI: no --only and no --full refuses and runs nothing')
    rc, out = cli('--tree', root, '--wat')
    ok(rc == 2 and 'unknown option' in out, 'CLI: an unknown option is refused, nothing runs')
    rc, out = cli('--tree', root, '--only', 'x', '--clock', 'not a date')
    ok(rc == 2, 'CLI: a bad clock is refused')
    rc, out = cli('--tree', root, '--list')
    ok(rc == 0 and 'bomb-jsc.test.js' in out and 'writer.test.py' in out and 'node-bomb' not in out, 'CLI: --list shows the plan and runs nothing')
    # heavy lock respected (the module's lock path is pointed at a temp file; the real lock is never touched)
    lock = os.path.join(root, 'fake.lock'); open(lock, 'w').write('x')
    old = ds.HEAVY_LOCK; ds.HEAVY_LOCK = lock
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        rc = ds.main(['date-scan.py', '--tree', root, '--only', 'tools/stable.test.js'])
    ds.HEAVY_LOCK = old
    ok(rc == 2 and 'heavy run' in buf.getvalue(), 'a heavy-run lock stops the scan before anything runs')
    # THE GATE CASE (review 5 Dec): release-check.py holds the lock (gatelib.hold_lock_or_refuse), then runs this test,
    # which runs date-scan.py as a child. The lock names an ANCESTOR of the child, so the scan must run.
    def make_lock(owner):
        shutil.rmtree(LOCKP, ignore_errors=True); os.mkdir(LOCKP)
        if owner is not None:
            open(os.path.join(LOCKP, 'owner'), 'w').write(owner)
    one = ('--tree', root, '--only', 'tools/stable.test.js', '--clock', '2031-03-01 12:00')
    make_lock('pid=%d release-check.py Sat 05 Dec 2026 23:59:00\n' % os.getpid())
    rc, out = cli(*one)
    ok(rc == 0 and 'DATE BOMBS: none' in out and 'our own run' in out,
       'gate case: a lock held by the parent (the gate) does not stop the scan it runs (exit 0, the table)')
    # a LIVE holder that is not an ancestor (somebody else's heavy run) still refuses
    other = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'], stdin=subprocess.DEVNULL)
    try:
        make_lock('pid=%d prove-checks Sat 05 Dec 2026 23:59:00\n' % other.pid)
        rc, out = cli(*one)
        ok(rc == 2 and 'heavy run' in out and ('pid %d' % other.pid) in out and 'DATE BOMBS' not in out,
           'a lock held by a live pid that is not ours refuses (exit 2, names the holder), nothing runs')
    finally:
        other.kill(); other.wait()
    # STALE: the owner pid is gone (the sleeper above, now dead): not a run in progress, so the scan runs; left in place
    make_lock('pid=%d prove-checks Sat 05 Dec 2026 23:59:00\n' % other.pid)
    rc, out = cli(*one)
    ok(rc == 0 and 'DATE BOMBS: none' in out and 'stale' in out and os.path.isdir(LOCKP),
       'a stale lock (owner gone) does not stop the scan, and the scan does not clear it (lock takers do)')
    # a lock still getting its owner (ownerless, under 10 s old: gatelib's 'starting') refuses
    make_lock(None)
    rc, out = cli(*one)
    ok(rc == 2 and 'heavy run' in out, 'a fresh ownerless lock (a taker between mkdir and owner) refuses, as gatelib waits')
    shutil.rmtree(LOCKP, ignore_errors=True)
    # sandbox-exec missing: one plain line, never a traceback (CLI exit 3; scan() raises SandboxMissing with the same line)
    rc, out = cli(*one, env={'RUNSUITES_SANDBOX_EXEC': os.path.join(root, 'no-sandbox-exec')})
    old_env = os.environ.get('RUNSUITES_SANDBOX_EXEC')
    os.environ['RUNSUITES_SANDBOX_EXEC'] = os.path.join(root, 'no-sandbox-exec')
    try:
        ds.scan(root, only={'tools/stable.test.js'}, clocks=C2031); msg = 'no raise'
    except ds.SandboxMissing as e:
        msg = str(e)
    except Exception as e:            # anything else (e.g. FileNotFoundError from inside a thread) is the traceback case
        msg = 'other error: %r' % (e,)
    finally:
        if old_env is None: os.environ.pop('RUNSUITES_SANDBOX_EXEC', None)
        else: os.environ['RUNSUITES_SANDBOX_EXEC'] = old_env
    ok(rc == 3 and 'cannot run' in out and 'Traceback' not in out and 'cannot run' in msg,
       'sandbox-exec missing: exit 3 with one plain "cannot run" line, and scan() says the same (no traceback)')
    # the tool never names a release tool to run
    src = open(here_py).read()
    code = src.split('"""', 2)[2]
    ok('release.py' not in code and 'prove-checks' not in code and 'curl' not in code and 'urlopen' not in code, 'the tool code starts no release tool and has no network call')
finally:
    shutil.rmtree(root, ignore_errors=True)

print()
if FAILS:
    print('%d FAILED: %s' % (len(FAILS), '; '.join(FAILS)))
    sys.exit(1)
print('ALL %d CHECKS PASSED' % N)
