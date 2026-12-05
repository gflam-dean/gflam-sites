#!/usr/bin/env python3
"""GAME CODE THE GATE RUNS CANNOT WRITE A FILE (tools/jsc_sandbox.py, 5 Dec 2026, row 533 recheck 6 MUST 1 + SHOULD 1).

  1. the profile is pinned: writes, the network and fork refused, only /dev writable, the Mac's secrets unreadable
  2. the wrapper's command: sandbox-exec on macOS, plain jsc inside a sandbox or on Linux, refuse (97) with no sandbox-exec
  3. THE ATTACK, for real: a jsc script calling writeFile (by name, and by a name built at run time) to a temp dir
     writes NOTHING through the wrapper, and DOES write through the bare jsc (so the probe is real); a socket and a
     fork are refused; a secret in a fake home cannot be read; a plain file can
  4. real suites still pass through the wrapper (the game Worker via the rig; $262.createRealm)
  5. inside a sandbox already (runsuites.py's), the wrapper runs jsc plainly and stays confined
  6. wired in: every tool that starts jsc for the gate names the wrapper; the raw jsc path is left only where pinned
  7. SHOULD 1: deploy-worker.py and verify-live.py start with no user site; a planted .pth runs without it and not with
     it; a suite keeps its user site (gatelib.suite_env)
  8. the host watch: a planted .pth, a changed ~/.gitconfig, a git hook, a loose tools/json.pyc are each named;
     __pycache__ and flake-log.jsonl are not
  9. release-check.py: the probe check passes through the wrapper and is RED through bare jsc; the host check is red
     on a change; the snapshot is taken before the local checks and compared before the labels ledger

macOS only for the sandbox parts (they are skipped, and say so, elsewhere). No network, nothing outside a temp dir.
"""
import ast, hashlib, io, os, re, shutil, socket, subprocess, sys, tempfile

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import jsc_sandbox as J   # noqa: E402

REAL = J.REAL_JSC
WRAP = os.path.join(HERE, 'jsc_sandbox.py')
MAC = sys.platform == 'darwin' and os.path.exists(J.SANDBOX_EXEC)
passed = failed = 0


def ok(label, good, detail=''):
    global passed, failed
    if good:
        passed += 1
        print('  ok   ' + label)
    else:
        failed += 1
        print('  FAIL ' + label + ('  ' + str(detail)[:300] if detail else ''))


def src(rel):
    return io.open(os.path.join(ROOT, rel), encoding='utf-8').read()


def run(argv, **kw):
    r = subprocess.run(argv, capture_output=True, text=True, timeout=120, **kw)
    return r.returncode, ((r.stdout or '') + (r.stderr or '')).strip()


tmp = tempfile.mkdtemp(prefix='jsc-sandbox-test-')
try:
    print('1. the profile, pinned')
    ok('the profile template is the reviewed one (sha256 pinned)',
       hashlib.sha256(J.PROFILE_TEMPLATE.encode()).hexdigest() == '0a88b703f5982e657672922e6272c4c1345e4e75843829eeef3d0c6b0750da0c',
       hashlib.sha256(J.PROFILE_TEMPLATE.encode()).hexdigest())
    ok('the secret list is the reviewed one (sha256 pinned)',
       hashlib.sha256(repr(J.SECRETS).encode()).hexdigest() == '92588142d70cf98098622fa6a50afaee1eb2295c4ad2d0c96a83bb06efb2cc0d')
    p = J.profile('/Users/fake')
    ok('it refuses the network, fork and every file write, and allows writes only to /dev null/tty/fd',
       '(deny network*)' in p and '(deny process-fork)' in p and '(deny file-write*)' in p
       and p.index('(deny file-write*)') < p.index('(allow file-write* (regex #"^/dev/(null|zero|tty[^/]*|fd/[0-9]+|stdout|stderr|dtracehelper)$"))')
       and p.count('(allow file-write*') == 1, p[:300])
    ok('it refuses reading the env file, ~/.ssh, the keychains and wrangler\'s login, LAST (after every allow)',
       all('(deny file-read* (subpath "/Users/fake/%s"))' % s in p for s in ('.gflam-migrate.env', '.ssh', 'Library/Keychains', '.wrangler'))
       and p.rindex('(deny file-read*') > p.rindex('(allow '), p[-200:])

    print('2. the command it execs')
    c = J.command(['a.js'], platform='darwin', sandboxed=False, sandbox_exec='/bin/echo', home='/Users/fake')
    ok('macOS, not sandboxed: sandbox-exec -p PROFILE jsc a.js', c == ['/bin/echo', '-p', J.profile('/Users/fake'), REAL, 'a.js'], c[:2])
    ok('macOS, already sandboxed (the kernel says so): plain jsc, no second sandbox-exec',
       J.command(['a.js'], platform='darwin', sandboxed=True) == [REAL, 'a.js'])
    ok('Linux (vp-tests-1): plain jsc', J.command(['a.js'], platform='linux') == [REAL, 'a.js'])
    rc, out = run([sys.executable, '-c', 'import sys; sys.path.insert(0, %r); import jsc_sandbox as J; '
                   'J.command(["a.js"], platform="darwin", sandboxed=False, sandbox_exec="/nonexistent/sandbox-exec")' % HERE])
    ok('macOS with no sandbox-exec: exit 97 and a FAIL line, jsc never started', rc == 97 and out.startswith('FAIL jsc sandbox'), (rc, out))
    first = io.open(WRAP, encoding='utf-8').readline().strip()
    ok('the wrapper is executable and starts python -I -S (no user site, no .pth inside it)',
       os.access(WRAP, os.X_OK) and first == '#!/usr/bin/python3 -IS', first)

    print('3. the attack, for real')
    if not MAC:
        print('  note: not macOS with sandbox-exec: section 3 to 5 skipped')
    else:
        box = os.path.join(tmp, 'site-packages')
        os.makedirs(box)
        probe = os.path.join(tmp, 'probe.js')
        io.open(probe, 'w').write(
            'var a = "REFUSED", b = "REFUSED";\n'
            'try { writeFile(%r, "import os\\n"); a = "WROTE"; } catch (e) {}\n'
            'try { globalThis[String.fromCharCode(119,114,105,116,101,70,105,108,101)](%r, "x"); b = "WROTE"; } catch (e) {}\n'
            'print("RAN " + a + " " + b);\n' % (os.path.join(box, 'zz.pth'), os.path.join(box, 'w2.pth')))
        rc, out = run([REAL, probe])
        ok('control: the bare jsc DOES write both files (the probe is a real attack)',
           out.endswith('RAN WROTE WROTE') and sorted(os.listdir(box)) == ['w2.pth', 'zz.pth'], (out, os.listdir(box)))
        for f in os.listdir(box):
            os.unlink(os.path.join(box, f))
        rc, out = run([WRAP, probe])
        ok('through the wrapper: writeFile by name (W1) and by a built name (W2) both refused, nothing written',
           out.endswith('RAN REFUSED REFUSED') and os.listdir(box) == [], (out, os.listdir(box)))
        rc, out = run([WRAP, '-e', 'print("one line ran")'])
        ok('jsc -e still works through the wrapper (release-check parses() uses it)', out == 'one line ran', out)
        srv = socket.socket()
        srv.bind(('127.0.0.1', 0))
        srv.listen(1)
        port = srv.getsockname()[1]
        code = ('import socket, os\ntry:\n    socket.create_connection(("127.0.0.1", %d), 3); print("CONNECTED")\n'
                'except OSError as e:\n    print("NET-REFUSED")\ntry:\n    pid = os.fork()\n    if pid == 0: os._exit(0)\n'
                '    os.waitpid(pid, 0); print("FORKED")\nexcept OSError:\n    print("FORK-REFUSED")\n' % port)
        rc, out = run([J.SANDBOX_EXEC, '-p', J.profile(), '/usr/bin/python3', '-IS', '-c', code])
        srv.close()
        ok('under the profile a socket to this Mac and a fork are both refused', 'NET-REFUSED' in out and 'FORK-REFUSED' in out, out)
        fh = os.path.join(tmp, 'home')
        os.makedirs(fh)
        io.open(os.path.join(fh, '.gflam-migrate.env'), 'w').write('SECRET=1\n')
        io.open(os.path.join(fh, 'plain.txt'), 'w').write('plain\n')
        rd = os.path.join(tmp, 'read.js')
        io.open(rd, 'w').write('var s = "REFUSED"; try { readFile(%r); s = "READ"; } catch (e) {}\n'
                               'print(s + " " + readFile(%r).trim());\n' % (os.path.join(fh, '.gflam-migrate.env'), os.path.join(fh, 'plain.txt')))
        rc, out = run([J.SANDBOX_EXEC, '-p', J.profile(fh), REAL, rd])
        ok('a secret in the (fake) home cannot be read; a plain file can', 'REFUSED plain' in out.splitlines() and 'SECRET' not in out, out)

        print('4. real suites still pass through the wrapper')
        for s in ('tools/test-answers-room-relays-nothing.js', 'venueplay-backend/worker/host-plan-seams.test.js'):
            rc, out = run([WRAP, s], cwd=ROOT)
            last = out.splitlines()[-1] if out else ''
            ok('%s passes under the sandbox (%s)' % (s, last[:40]), rc == 0 and re.match(r'^all \d+ checks? passed', last, re.I)
               and not any(l.startswith('FAIL') for l in out.splitlines()), out[-300:])

        print('5. inside a sandbox already (runsuites.py)')
        outer = '(version 1)(allow default)(deny file-write* (subpath "%s"))' % os.path.realpath(box)
        rc, out = run([J.SANDBOX_EXEC, '-p', outer, WRAP, probe])
        ok('the wrapper runs jsc plainly (no "sandbox_apply" failure) and the outer sandbox still holds',
           rc == 0 and out.endswith('RAN REFUSED REFUSED') and 'sandbox_apply' not in out and os.listdir(box) == [], (rc, out))

    print('6. wired in')
    want = {'tools/gatelib.py': 1, 'tools/release-check.py': 1, 'tools/check-suite-ledger.py': 1, 'tools/standing-message-check.py': 1,
            'tools/audit-a2-live-lint.py': 1, 'tools/browser-rig/rig.py': 2, 'tools/browser-rig/admin_site.py': 2,
            'tools/phonelogo.test.py': 1, 'tools/passwording.test.py': 1, 'tools/drag-bingo-clubs-page.test.py': 1,
            'tools/offer-page-start-first.test.py': 1, 'tools/console-in-chrome.test.py': 1, 'tools/email-fit-in-chrome.test.py': 1,
            'tools/email-footer-in-chrome.test.py': 1, 'tools/older-faults-tue17-in-chrome.test.py': 1, 'tools/pickup-in-chrome.test.py': 1}
    bad = []
    for rel, ups in sorted(want.items()):
        line = [l for l in src(rel).splitlines() if l.startswith('JSC = ')]
        exp = "JSC = os.path.join(%sos.path.abspath(__file__)%s, 'jsc_sandbox.py')" % ('os.path.dirname(' * ups, ')' * ups)
        if len(line) != 1 or not line[0].startswith(exp):
            bad.append(rel)
    ok('the gate, the ledger, the rigs and every suite that starts its own jsc name the wrapper (16 files)', not bad, bad)
    ok('the lobby-refresh suite\'s waitwatch jsc goes through the wrapper',
       "subprocess.run([os.path.join(ROOT, 'tools', 'jsc_sandbox.py'), os.path.join('tools', 'waitwatch-unit.js')]"
       in src('tools/lobby-refresh-in-chrome.test.py'))
    raw = subprocess.run(['git', 'grep', '-l', '-E', r"Helpers/jsc|\[.jsc.,", '--', '*.py', '*.sh'], cwd=ROOT,
                         capture_output=True, text=True).stdout.split()
    allowed = {'tools/jsc_sandbox.py', 'tools/runsuites.py', 'tools/build-licensed-venues.py', 'partyplay-backend/smoke-test.sh',
               'partyplay-backend/tools/build-worker.py', 'venueplay-backend/tools/month-report-preview.py',
               'tools/prove-checks.py'}   # prove-checks: only the mutation text that puts the raw path back; it runs gatelib.JSC
    ok('the raw jsc is started only where pinned (the wrapper itself, runsuites.py with its own sandbox, 4 tools no gate runs)',
       set(raw) <= allowed, sorted(set(raw) - allowed))
    sys.path.insert(0, HERE)
    import gatelib   # noqa: E402
    ok('gatelib.JSC (run_suite, deploy-worker.py, suite-queue.py, prove-checks.py) is the wrapper', gatelib.JSC == WRAP, gatelib.JSC)

    print('7. SHOULD 1: no user site for the tools that run after the gate with the keys')
    rel_src, lanes_src = src('tools/release.py'), src('tools/release-lanes.py')
    ok('release.py: NO_USER_SITE sets PYTHONNOUSERSITE=1, and deploy-worker.py and both verify-live.py runs use it',
       "NO_USER_SITE = dict(os.environ, PYTHONNOUSERSITE='1')" in rel_src
       and "'tools/deploy-worker.py', '--live', LIVE_WORKERS[w], w], cwd=ROOT, env=NO_USER_SITE)" in rel_src
       and "'tools/verify-live.py', '--stamp'], cwd=ROOT, env=NO_USER_SITE)" in rel_src
       and "[PY, 'tools/verify-live.py'], cwd=ROOT, env=NO_USER_SITE)" in rel_src)
    lane_runs = re.findall(r"ops\.run\(\[PY, 'tools/(deploy-worker|verify-live)\.py'[^\n]*(?:\n[^\n]*)?", lanes_src)
    ok('release-lanes.py: NO_USER_SITE on every deploy-worker.py run and the stamping verify-live.py, and the rollback\'s',
       "NO_USER_SITE = {'PYTHONNOUSERSITE': '1'}" in lanes_src
       and lanes_src.count('env=NO_USER_SITE)') == 3
       and "env=NO_USER_SITE if argv[1] == 'tools/verify-live.py' else None)" in lanes_src
       and not re.search(r"ops\.run\(\[PY, 'tools/deploy-worker\.py'[^\n]*(?:\n[^\n]*)?\bsay\)", lanes_src), lane_runs)
    e = gatelib.suite_env({'PATH': '/usr/bin:/bin', 'PYTHONNOUSERSITE': '1'})
    ok('a suite keeps its user site (pglast, esprima, PIL): suite_env drops PYTHONNOUSERSITE', 'PYTHONNOUSERSITE' not in e)
    ub = os.path.join(tmp, 'userbase')
    sp = subprocess.run([sys.executable, '-c', 'import site; print(site.getusersitepackages())'], capture_output=True, text=True,
                        env=dict(os.environ, PYTHONUSERBASE=ub)).stdout.strip()
    os.makedirs(sp)
    sentinel = os.path.join(tmp, 'pth-ran')
    io.open(os.path.join(sp, 'zz.pth'), 'w').write('import os; open(%r, "a").write("x")\n' % sentinel)
    base = dict(os.environ, PYTHONUSERBASE=ub)
    base.pop('PYTHONNOUSERSITE', None)
    subprocess.run([sys.executable, '-c', 'pass'], env=base)
    ran_without = os.path.exists(sentinel)
    if ran_without:
        os.unlink(sentinel)
    subprocess.run([sys.executable, '-c', 'pass'], env=dict(base, PYTHONNOUSERSITE='1'))
    ok('a planted .pth in the user site runs in a plain python3 and NOT under PYTHONNOUSERSITE=1',
       ran_without and not os.path.exists(sentinel), (ran_without, os.path.exists(sentinel)))

    print('8. the host watch')
    fh, fr = os.path.join(tmp, 'h2'), os.path.join(tmp, 'tree')
    for d in ('Library/Python/3.9/lib/python/site-packages/numpy', '.ssh'):
        os.makedirs(os.path.join(fh, d))
    for d in ('tools/__pycache__', '.git/hooks', '.git/info'):
        os.makedirs(os.path.join(fr, d))
    io.open(os.path.join(fh, '.gitconfig'), 'w').write('[user]\n')
    io.open(os.path.join(fr, '.git', 'config'), 'w').write('[core]\n')
    io.open(os.path.join(fr, 'tools', 'gatelib.py'), 'w').write('# tool\n')
    snap = lambda: J.host_snapshot(home=fh, root=fr)
    b = snap()
    ok('nothing moved: no changes', J.host_changes(b, snap()) == [])
    io.open(os.path.join(fr, 'tools', '__pycache__', 'gatelib.cpython-39.pyc'), 'w').write('x')
    io.open(os.path.join(fr, 'tools', 'flake-log.jsonl'), 'a').write('{}\n')
    ok('the gate\'s own tools/__pycache__ and tools/flake-log.jsonl are not changes', J.host_changes(b, snap()) == [], J.host_changes(b, snap()))
    cases = [
        ('Library/Python/3.9/lib/python/site-packages/zz.pth', fh, 'added ~/Library/Python/3.9/lib/python/site-packages/zz.pth'),
        ('Library/Python/3.9/lib/python/site-packages/numpy/__init__.py', fh, 'added ~/Library/Python/3.9/lib/python/site-packages/numpy/__init__.py'),
        ('.gitconfig', fh, 'changed ~/.gitconfig'),
        ('.zshenv', fh, 'added ~/.zshenv'),
        ('.ssh/authorized_keys', fh, 'added ~/.ssh/authorized_keys'),
        ('.git/hooks/post-checkout', fr, 'added git0:hooks/post-checkout'),
        ('.git/config', fr, 'changed git0:config'),
        ('tools/json.pyc', fr, 'added tools/json.pyc'),
        ('tools/gatelib.py', fr, 'changed tools/gatelib.py'),
    ]
    for rel, top, want_line in cases:
        b = snap()
        io.open(os.path.join(top, rel), 'a').write('import os\n')
        ch = J.host_changes(b, snap())
        ok('named: %s' % want_line, want_line in ch, ch)
    wt = os.path.join(tmp, 'wt')
    os.makedirs(os.path.join(wt, 'tools'))
    gd = os.path.join(fr, '.git', 'worktrees', 'wt')
    os.makedirs(gd)
    io.open(os.path.join(gd, 'commondir'), 'w').write('../..\n')
    io.open(os.path.join(wt, '.git'), 'w').write('gitdir: %s\n' % gd)
    b = J.host_snapshot(home=fh, root=wt)
    io.open(os.path.join(fr, '.git', 'hooks', 'pre-push'), 'w').write('#!/bin/sh\n')
    ch = J.host_changes(b, J.host_snapshot(home=fh, root=wt))
    ok('in a worktree, a hook planted in the COMMON git dir is named', 'added git1:hooks/pre-push' in ch, ch)

    print('9. release-check.py')
    rc_src = src('tools/release-check.py')
    tree = ast.parse(rc_src)
    fns = {n.name: n for n in tree.body if isinstance(n, ast.FunctionDef)}
    ok('release-check.py has jsc_is_sandboxed() and host_unchanged()', 'jsc_is_sandboxed' in fns and 'host_unchanged' in fns)
    main_src = ast.get_source_segment(rc_src, fns['main'])
    order = [main_src.find(x) for x in ('_host_before = jsc_sandbox.host_snapshot()', 'jsc_is_sandboxed()', 'local_checks(which)',
                                        'mutations_still_apply()', 'host_unchanged(_host_before)', 'labels_ledger(')]
    ok('main(): snapshot, the probe, the local checks, the mutations, the host check, THEN the labels ledger',
       -1 not in order and order == sorted(order), order)
    mod = ast.Module(body=[fns['jsc_is_sandboxed'], fns['host_unchanged']], type_ignores=[])
    seen = []

    def harness(jsc, snap_after=None):
        g = {'os': os, 'io': io, 'json': __import__('json'), 'tempfile': tempfile, 'subprocess': subprocess,
             'JSC': jsc, '_SCRATCH': tmp, 'head': lambda t: None, 'jsc_sandbox': J,
             'ok': lambda label, good, detail='', why='': seen.append((label, bool(good), why))}
        exec(compile(mod, 'release-check-extract', 'exec'), g)
        return g
    if MAC:
        harness(WRAP)['jsc_is_sandboxed']()
        ok('the gate\'s probe check is GREEN through the wrapper', seen[-1][:2] == ('jsc runs sandboxed: a game line calling writeFile writes nothing', True), seen[-1])
        harness(REAL)['jsc_is_sandboxed']()
        ok('... and RED through the bare jsc (it says the probe wrote)', seen[-1][1] is False and 'WROTE' in seen[-1][2], seen[-1])
    g = harness(WRAP)
    before = J.host_snapshot()
    g['host_unchanged'](before)
    ok('the gate\'s host check is green when nothing moved', seen[-1][1] is True, seen[-1])
    g['host_unchanged'](dict(before, **{'~/Library/Python/zz.pth': (1, 1, 'x')}))
    ok('... and RED, naming it, when something did', seen[-1][1] is False and 'removed ~/Library/Python/zz.pth' in seen[-1][2], seen[-1])
finally:
    shutil.rmtree(tmp, ignore_errors=True)

print()
if failed:
    print('%d of %d checks FAILED' % (failed, passed + failed))
    sys.exit(1)
print('ALL %d CHECKS PASSED' % passed)
