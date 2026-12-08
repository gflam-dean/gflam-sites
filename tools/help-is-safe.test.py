#!/usr/bin/env python3
"""--help AND -h NEVER DO THE REAL THING (Jobs row 307, 8 Dec 2026).

On 18 Nov `release.py --help` ran a real release, and agents kept running other tools with --help "to see the usage":
release-check, check-suite-ledger, lifecycle-run and gate-hygiene all started real work that way. Ten release tools
were fixed by hand on 18 Nov; the other ~90 scripts under tools/ still read --help as a word they did not know and
carried on. Every one now stops first. This suite holds that line for every Python script under tools/ (not *.test.py):

  STATIC (every script, read with ast, nothing run):
    guarded    the standard three-line guard (GUARD below) is the FIRST statement after the docstring and any
               __future__ import, word for word: --help / -h print the docstring and exit 0 before even an import.
    own        the script parses its own command line (argparse or a hand check, listed in OWN): no module-level
               statement before the parse calls anything but path/regex/constant builders, the __main__ block's
               first statement reaches the parse, and inside the function that parses nothing runs before it.
    library    imported only (LIBRARIES): no __main__ block and no module-level call that does anything.
    exempt     EXEMPT, each with its reason.
    A script on disk in none of these is red: a new tool must take the guard (or argparse) before it lands.

  RUN (only scripts whose static check passed, so a broken guard is never executed): `python3 SCRIPT --help` and
    `python3 SCRIPT -h` with a scrubbed environment (throwaway HOME, so no ~/.gflam-migrate.env keys; every proxy
    pointed at a dead port), a fake bin directory first on PATH whose git, curl, npx, node, wrangler, ssh, scp, rsync,
    psql, open and osascript write a marker file and exit 99, and, on a Mac outside another sandbox, under
    sandbox-exec with the network denied and writes allowed only in the temp dir. Each must exit 0, print something,
    leave no marker, and change no file under tools/.

    python3 tools/help-is-safe.test.py            all of it
    python3 tools/help-is-safe.test.py --static   the ast checks only (runs nothing)
"""
import sys as _sys_help  # Jobs row 307: --help / -h prints the usage and stops before anything runs
if __name__ == '__main__' and {'-h', '--help'} & set(_sys_help.argv[1:]):
    print(__doc__ or 'no usage written: read the top of ' + _sys_help.argv[0]); _sys_help.exit(0)
import ast, os, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))

GUARD = ("import sys as _sys_help  # Jobs row 307: --help / -h prints the usage and stops before anything runs\n"
         "if __name__ == '__main__' and {'-h', '--help'} & set(_sys_help.argv[1:]):\n"
         "    print(__doc__ or 'no usage written: read the top of ' + _sys_help.argv[0]); _sys_help.exit(0)\n")
# The same guard for a tool whose own suite forbids a bare print() (set-worker-secret.py prints only through say()).
GUARD_WRITE = GUARD.replace("print(__doc__ or 'no usage written: read the top of ' + _sys_help.argv[0])",
                            "_sys_help.stdout.write((__doc__ or 'no usage written: read the top of ' + _sys_help.argv[0]) + '\\n')")

# Scripts that read their own command line first (18 Nov flag audit and earlier). Checked by shape, then run.
OWN = {
    'release.py', 'gate-server.py', 'verify-live.py', 'release-check.py', 'real-night-free.py', 'deploy-worker.py',
    'canary-night.py', 'check-mockups.py', 'check-suite-ledger.py', 'console-round3-shots.py', 'daily-venue-audit.py',
    'gate-record.py', 'health-switches.py', 'kogan-shot.py', 'make-journey-codes.py', 'make-lead-codes.py',
    'paper-photo-check.py', 'prove-checks.py', 'stamp_workers.py', 'stamp-workers.py', 'suite-impact.py',
    'switched-on.py', 'staging/run-on-test.py',
}
# Imported by other tools, never run: nothing at module level may do anything.
LIBRARIES = {
    'gatelib.py', 'livenorm.py', 'nolive.py', 'pagesim.py', 'phonelogo.py',
    'browser-rig/rig.py', 'browser-rig/waits.py', 'browser-rig/admin_site.py', 'browser-rig/hq_scenario.py',
}
EXEMPT = {
    'jsc_sandbox.py': 'a drop-in for the jsc binary: every argument belongs to jsc (jsc -h is jsc\'s own help), and '
                      'it runs jsc under sandbox-exec with no file writes and no network',
}

# Module-level calls that only build values (paths, regexes, constants, argparse parsers).
SAFE_CALL_PREFIXES = ('os.path.', 're.compile', 'os.environ.get', 'Path', 'dict', 'set', 'list', 'tuple', 'frozenset',
                      'sorted', 'len', 'str', 'int', 'range', 'getattr', 'sys.path.insert', 'datetime.timezone',
                      'datetime.timedelta', 'threading.Lock', 'collections.namedtuple', 'namedtuple',
                      'argparse.ArgumentParser', 'ap.add_argument', 'sys.argv.index', 'datetime.datetime.now',
                      'tempfile.gettempdir', 'os.getpid',
                      # loading a sibling under tools/: that file is checked here on its own
                      'importlib.util.spec_from_file_location', 'importlib.util.module_from_spec')
SAFE_CALL_SUFFIXES = ('.join', '.format', '.split', '.strip', '.lower', '.upper', '.splitlines', '.replace', '.items',
                      '.keys', '.values', '.add_argument', '.add_mutually_exclusive_group', '.add_argument_group',
                      '.add_subparsers', '.add_parser', '.set_defaults', '.startswith', '.endswith',
                      '.partition', '.rstrip', '.lstrip',
                      '.error',            # argparse's own refusal: prints and exits 2
                      '.loader.exec_module')
PARSE_WORDS = ('parse_args', 'parse_cmdline', 'cmdline(', "'--help'", "'-h'")
# Named module-level calls in OWN scripts that were read and do nothing before the parse matters.
READ_OK = {('browser-rig/hq_scenario.py', 'gid'): 'formats a fixed test uuid string',
           ('browser-rig/hq_scenario.py', 'vid'): 'formats a fixed test uuid string',
           ('verify-live.py', 'nolive.on_exit_close'): 'registers an exit hook that closes Chrome tabs it opened; '
                                                        'nothing is opened before main() parses'}

STUB_NAMES = ('git', 'curl', 'npx', 'node', 'wrangler', 'ssh', 'scp', 'rsync', 'psql', 'open', 'osascript')

results = []


def check(ok, label, why=''):
    results.append(ok)
    print(('ok   ' if ok else 'FAIL ') + label + ('' if ok or not why else ': ' + why))
    return ok


def scripts():
    out = []
    for dp, dn, fn in os.walk(HERE):
        dn[:] = sorted(d for d in dn if d not in ('node_modules', '__pycache__'))
        for f in sorted(fn):
            if f.endswith('.py') and not f.endswith('.test.py'):
                out.append(os.path.relpath(os.path.join(dp, f), HERE))
    return sorted(out)


def unsafe_calls(node, rel):
    bad = []
    for c in ast.walk(node):
        if isinstance(c, ast.Lambda):
            continue
        if isinstance(c, ast.Call):
            n = ast.unparse(c.func)
            if n.startswith(SAFE_CALL_PREFIXES) or n.endswith(SAFE_CALL_SUFFIXES) or (rel, n) in READ_OK:
                continue
            bad.append(n)
    # calls inside a lambda are not run at module level
    lam = set()
    for c in ast.walk(node):
        if isinstance(c, ast.Lambda):
            lam |= {ast.unparse(x.func) for x in ast.walk(c) if isinstance(x, ast.Call)}
    return [b for b in bad if b not in lam]


def is_main_block(n):
    return isinstance(n, ast.If) and '__main__' in ast.unparse(n.test)


def first_stmt_index(body):
    i = 0
    if body and isinstance(body[0], ast.Expr) and isinstance(body[0].value, ast.Constant) \
            and isinstance(body[0].value.value, str):
        i = 1
    while i < len(body) and isinstance(body[i], ast.ImportFrom) and body[i].module == '__future__':
        i += 1
    return i


def check_guarded(rel, src, tree):
    i = first_stmt_index(tree.body)
    if i + 1 >= len(tree.body):
        return 'no guard: the file has no statements after its docstring'
    lines = src.splitlines(True)
    a, b = tree.body[i], tree.body[i + 1]
    text = ''.join(lines[a.lineno - 1:b.end_lineno])
    if text not in (GUARD, GUARD_WRITE):
        return 'the first statement after the docstring is not the --help guard (line %d)' % a.lineno
    return None


def parses(stmt_src):
    return any(w in stmt_src for w in PARSE_WORDS)


def check_function_parses_first(rel, funcs, name, depth=0):
    fn = funcs.get(name)
    if fn is None:
        return 'the __main__ block calls %s(), which is not defined here' % name
    for st in fn.body:
        s = ast.unparse(st)
        if parses(s):
            return None
        if isinstance(st, ast.Expr) and isinstance(st.value, ast.Constant):
            continue
        bad = unsafe_calls(st, rel)
        if bad:
            return '%s() calls %s (line %d) before it reads the command line' % (name, bad[0], st.lineno)
    return '%s() never reads --help' % name


def check_own(rel, src, tree):
    funcs = {n.name: n for n in tree.body if isinstance(n, ast.FunctionDef)}
    for n in tree.body:
        if isinstance(n, (ast.Import, ast.ImportFrom, ast.FunctionDef, ast.ClassDef)):
            continue
        if isinstance(n, ast.Expr) and isinstance(n.value, ast.Constant):
            continue
        s = ast.unparse(n)
        if is_main_block(n):
            first = n.body[0]
            calls = [ast.unparse(c.func) for c in ast.walk(first) if isinstance(c, ast.Call)]
            local = [c for c in calls if c in funcs]
            if not local:
                return 'the first __main__ statement calls nothing of this file: %s' % ast.unparse(first)[:80]
            target = local[-1] if len(local) > 1 else local[0]   # sys.exit(main()) -> main
            why = check_function_parses_first(rel, funcs, target)
            if why:
                return why
            fs = ast.unparse(funcs[target])
            if 'argparse' not in src and "'--help'" not in fs and "'-h'" not in fs \
                    and not any("'--help'" in ast.unparse(f) for f in funcs.values()):
                return 'no argparse and no --help check anywhere'
            return None
        if '.parse_args(' in s:            # module-level argparse (console-round3-shots.py)
            return None
        bad = unsafe_calls(n, rel)
        if bad:
            return 'module level calls %s (line %d) before the command line is read' % (bad[0], n.lineno)
    return 'no __main__ block and no module-level parse_args'


def check_library(rel, src, tree):
    for n in tree.body:
        if is_main_block(n):
            return 'has a __main__ block: it is a script, give it the guard and move it out of LIBRARIES'
        if isinstance(n, (ast.Import, ast.ImportFrom, ast.FunctionDef, ast.ClassDef)):
            continue
        bad = unsafe_calls(n, rel)
        if bad:
            return 'module level calls %s (line %d)' % (bad[0], n.lineno)
    return None


def static_all(names):
    passed = []
    for rel in names:
        p = os.path.join(HERE, rel)
        src = open(p, encoding='utf-8').read()
        try:
            tree = ast.parse(src)
        except SyntaxError as e:
            check(False, 'static %s' % rel, 'does not parse: %s' % e)
            continue
        if rel in EXEMPT:
            check(True, 'static %s: exempt (%s)' % (rel, EXEMPT[rel][:60]))
            continue
        if rel in LIBRARIES:
            why = check_library(rel, src, tree)
            check(why is None, 'static %s: library, does nothing when run' % rel, why or '')
            continue
        if rel in OWN:
            why = check_own(rel, src, tree)
            if check(why is None, 'static %s: reads its own command line before anything runs' % rel, why or ''):
                passed.append(rel)
            continue
        why = check_guarded(rel, src, tree)
        if check(why is None, 'static %s: --help guard is the first statement' % rel,
                 (why or '') + ' (new tool? paste GUARD from this file under its docstring)'):
            passed.append(rel)
    return passed


def tools_snapshot():
    snap = {}
    for dp, dn, fn in os.walk(HERE):
        dn[:] = [d for d in dn if d not in ('node_modules', '__pycache__')]
        for f in fn:
            p = os.path.join(dp, f)
            try:
                st = os.lstat(p)
            except OSError:
                continue
            snap[p] = (st.st_size, st.st_mtime_ns)
    return snap


def sandbox_profile(tmp):
    return ('(version 1)(allow default)(deny network*)(allow network* (remote unix-socket))'
            '(deny file-write*)(allow file-write* (subpath "%s") (literal "/dev/null") (literal "/dev/tty")'
            ' (regex #"^/dev/fd/") (regex #"^/dev/ttys"))' % tmp)


def run_all(names):
    tmp = os.path.realpath(tempfile.mkdtemp(prefix='help-is-safe-'))
    try:
        fake = os.path.join(tmp, 'fakebin')
        home = os.path.join(tmp, 'home')
        work = os.path.join(tmp, 'work')
        for d in (fake, home, work):
            os.makedirs(d)
        marker = os.path.join(tmp, 'MARKER')
        for n in STUB_NAMES:
            sp = os.path.join(fake, n)
            with open(sp, 'w') as fh:
                fh.write('#!/bin/sh\necho "%s $*" >> "%s"\necho "help-is-safe: %s was called" >&2\nexit 99\n'
                         % (n, marker, n))
            os.chmod(sp, 0o755)
        env = {'PATH': fake + ':/usr/bin:/bin', 'HOME': home, 'TMPDIR': tmp, 'LANG': 'en_AU.UTF-8',
               'NO_NETWORK': '1', 'GATELIB_NO_CHROME': '1', 'PYTHONDONTWRITEBYTECODE': '1', 'PYTHONNOUSERSITE': '1'}
        for k in ('http_proxy', 'https_proxy', 'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'all_proxy'):
            env[k] = 'http://127.0.0.1:9'
        prefix = []
        sbx = '/usr/bin/sandbox-exec'
        if os.path.exists(sbx):
            prof = sandbox_profile(tmp)
            try:
                probe = subprocess.run([sbx, '-p', prof, '/usr/bin/true'], capture_output=True, timeout=20)
                if probe.returncode == 0:
                    prefix = [sbx, '-p', prof]
            except Exception:
                pass
        print('     run mode: %s' % ('sandbox-exec (no network, writes only in the temp dir) + fake bin'
                                     if prefix else 'fake bin + scrubbed env only (no sandbox-exec here)'))
        # The harness itself: a decoy that ignores --help and runs `git push` must be caught by the marker.
        decoy = os.path.join(tmp, 'decoy.py')
        with open(decoy, 'w') as fh:
            fh.write('import subprocess, sys\nprint("usage")\nsys.exit(subprocess.run(["git", "push"]).returncode)\n')
        r = subprocess.run(prefix + [sys.executable, decoy, '--help'], cwd=work, env=env, stdin=subprocess.DEVNULL,
                           capture_output=True, timeout=60)
        caught = os.path.exists(marker) and open(marker).read().startswith('git push') and r.returncode == 99
        check(caught, 'self-test: a decoy that runs git push on --help is caught (marker written, exit 99)',
              'rc %s, marker %s' % (r.returncode, os.path.exists(marker)))
        if os.path.exists(marker):
            os.remove(marker)
        before = tools_snapshot()
        for rel in names:
            for flag in ('--help', '-h'):
                if os.path.exists(marker):
                    os.remove(marker)
                try:
                    r = subprocess.run(prefix + [sys.executable, os.path.join(HERE, rel), flag], cwd=work, env=env,
                                       stdin=subprocess.DEVNULL, capture_output=True, timeout=60)
                    rc, out, err = r.returncode, r.stdout.decode('utf-8', 'replace'), r.stderr.decode('utf-8', 'replace')
                except subprocess.TimeoutExpired:
                    rc, out, err = 'timeout', '', 'still running after 60 s'
                called = open(marker).read().strip() if os.path.exists(marker) else ''
                left = os.listdir(work)
                why = []
                if rc != 0:
                    why.append('exit %s' % rc)
                if not out.strip():
                    why.append('printed no usage')
                if called:
                    why.append('CALLED %s' % called.splitlines()[0][:80])
                if left:
                    why.append('wrote %s in its working dir' % left[:3])
                if why and err.strip():
                    why.append('stderr: ' + err.strip().splitlines()[-1][:120])
                check(not why, 'run %s %s: exit 0, usage printed, nothing called' % (rel, flag), '; '.join(why))
                for x in left:
                    xp = os.path.join(work, x)
                    shutil.rmtree(xp, ignore_errors=True) if os.path.isdir(xp) else os.remove(xp)
        after = tools_snapshot()
        moved = sorted(os.path.relpath(p, HERE) for p in set(before) | set(after) if before.get(p) != after.get(p))
        check(not moved, 'no file under tools/ changed while the scripts ran with --help', ', '.join(moved[:5]))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def self_test():
    """The checker itself: a script without the guard, with the guard second, and an OWN-shaped script that does
    work before parsing are all refused."""
    bare = '"""doc"""\nimport os\nos.system("echo hi")\n'
    late = '"""doc"""\nimport os\n' + GUARD
    good = '#!/usr/bin/env python3\n"""doc"""\nfrom __future__ import annotations\n' + GUARD + 'import os\n'
    check(check_guarded('x.py', bare, ast.parse(bare)) is not None, 'self-test: a script with no guard is refused')
    check(check_guarded('x.py', late, ast.parse(late)) is not None, 'self-test: a guard after an import is refused')
    check(check_guarded('x.py', good, ast.parse(good)) is None, 'self-test: the guard after docstring + __future__ passes')
    own_bad = ('import argparse, subprocess\ndef main():\n    subprocess.run(["git", "push"])\n'
               '    ap = argparse.ArgumentParser()\n    ap.parse_args()\nif __name__ == "__main__":\n    main()\n')
    own_mod = ('import subprocess\nsubprocess.run(["git", "push"])\ndef main():\n    import argparse\n'
               '    argparse.ArgumentParser().parse_args()\nif __name__ == "__main__":\n    main()\n')
    own_ok = ('import argparse\nROOT = "x"\ndef main(argv=None):\n    argv = list(argv or [])\n'
              '    ap = argparse.ArgumentParser()\n    ap.add_argument("--go")\n    a = ap.parse_args(argv)\n'
              'if __name__ == "__main__":\n    main()\n')
    check(check_own('x.py', own_bad, ast.parse(own_bad)) is not None, 'self-test: work before parse_args in main() is refused')
    check(check_own('x.py', own_mod, ast.parse(own_mod)) is not None, 'self-test: work at module level is refused')
    check(check_own('x.py', own_ok, ast.parse(own_ok)) is None, 'self-test: parse_args first passes')


def main(argv):
    names = scripts()
    listed = OWN | LIBRARIES | set(EXEMPT)
    check(not (listed - set(names)), 'every script named in OWN, LIBRARIES and EXEMPT exists',
          ', '.join(sorted(listed - set(names))))
    self_test()
    passed = static_all(names)
    if '--static' not in argv:
        run_all(passed)
    fails = results.count(False)
    if fails:
        print('%d of %d checks failed' % (fails, len(results)))
        return 1
    print('ALL %d CHECKS PASSED' % len(results))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
