#!/usr/bin/env python3
"""Tests for tools/runsuites.py (INBOX 880, 884 item 11). Runs the runner on a throwaway tree of fake suites; touches no network, DB, git or Chrome.
Then the MUTATION check: the same checks against 9 deliberately broken copies of the runner must go red.
Run: python3 tools/runsuites.test.py   (stdlib only, no env needed). Finds the runner next to itself (tools/runsuites.py).

THE RUNNER DOES NOT RUN THIS TEST (by design, no deny entry needed): this file uses subprocess, so runsuites.py skips it on its
python real-I/O signal, with the reason printed in its SKIPPED list. It could not run inside the runner anyway: it starts the runner,
which starts macOS sandbox-exec, and a sandbox-exec inside a sandbox fails. Run this file directly. The release gate and
check-suite-ledger.py run it plain (no sandbox around it), which is fine.
Output ends 'ALL N CHECKS PASSED' (house line): one ok line per real-runner check, plus one per mutant that went red."""
import os, sys, re, json, subprocess, tempfile, shutil, importlib.util

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'runsuites.py')
SANDBOX_OK = os.path.exists('/usr/bin/sandbox-exec')


def load(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    return m


def build_tree(root, fh):
    def w(rel, txt):
        p = os.path.join(root, rel); os.makedirs(os.path.dirname(p), exist_ok=True); open(p, 'w').write(txt)
    # 1. mentions SUPABASE_ / STRIPE_SECRET only as stand-in names: must RUN
    w('tools/test-standin.js', "var env = { SUPABASE_URL: 'https://example.invalid', STRIPE_SECRET_KEY: 'sk_test_fake' };\n"
                               "print('  ok   the stand-in env is used');\nprint('  ok   second');\nprint('\\n2 of 2 checks passed');\n")
    # 2. real-host fetch, no stand-in fetch: must be SKIPPED with a reason
    w('tools/test-realfetch.js', "fetch('https://api.stripe.com/v1/charges');\nprint('  ok   x');\n")
    # 3. replaces fetch with a stand-in, then calls a real-looking host: must RUN
    w('tools/test-fakefetch.js', "globalThis.fetch = function (u) { return 1; };\nfetch('https://api.stripe.com/v1/x');\nprint('  ok   stubbed');\n")
    # 4. crash text with exit code 0 (jsc style): must be CRASH
    w('tools/test-crash.js', "print('  ok   one');\nprint('ReferenceError: Can\\'t find variable: nope');\n")
    # 5. FAIL line with exit code 0: must be FAIL
    w('tools/test-fail.js', "print('  ok   one');\nprint('  FAIL two   saw: 3');\n")
    # 6. "0 failed" and a test name containing the word failed: must NOT count as FAIL
    w('tools/test-wording.js', "print('  ok   the failed-login message reads well');\nprint('  ok   second');\nprint('0 failed');\n")
    # 7. deny-list names: bodies would leave a marker if they ran
    marker = os.path.join(root, 'MARKER')
    body = "open(%r,'a').write('ran')\nprint('  ok   x')\n" % marker
    w('tools/release-push.test.py', body)
    w('tools/some-page-in-chrome.test.py', body)
    w('tools/stamp-workers.test.py', body)
    w('venueplay-backend/tools/purge-closed-player-data.test.py', body)
    w('tools/gate-record.test.py', body)
    # 8. python with real network: must be SKIPPED
    w('tools/net.test.py', "import urllib.request\nurllib.request.urlopen('https://api.invalid/')\n")
    # 9. python that prints what env it sees: must see none of the secrets and the flags set
    w('tools/envcheck.test.py', "import os,sys\nbad=[k for k in os.environ if any(w in k for w in ('SUPABASE','STRIPE','RESEND','TURNSTILE','DATABASE','TWILIO','VP_X'))]\n"
                                "print('  ok   no secrets in env' if not bad else '  FAIL secrets visible: %s' % bad)\n"
                                "print('  ok   no-network flag' if os.environ.get('NO_NETWORK')=='1' else '  FAIL no NO_NETWORK flag')\n")
    # v2.1: more python I/O signals must SKIP
    for nm, body in (('popen', "import os\nos.popen('echo hi')\n"), ('smtp', "import smtplib\n"), ('ctypes', "import ctypes\n"),
                     ('ftp', "import ftplib\n"), ('asyncio', "import asyncio\nasyncio.open_connection('x',1)\n"), ('paramiko', "import paramiko\n"),
                     ('boto', "import boto3\n"), ('reqbare', "import requests\n")):
        w('tools/sig-%s.test.py' % nm, body + "print('  ok   x')\n")
    # v2.1: sandbox READ deny: open() of the secret file in the fake home must FAIL (opened only, never read)
    w('tools/readdeny.test.py', "import os\nfor p in (%r, %r):\n"
      "    try:\n        f = open(p, 'rb'); f.close(); print('  FAIL could open ' + os.path.basename(p))\n"
      "    except OSError as e:\n        print('  ok   open refused: ' + os.path.basename(p))\n"
      "print('  ok   done')\n" % (os.path.join(fh, '.gflam-migrate.env'), os.path.join(fh, '.ssh', 'id')))
    # v2.1: sandbox WRITE limits: canary under the vp- prefix and a plain /tmp dir must be refused; the tree is writable
    w('tools/writedeny.test.py', "import os\nfor d in ('/tmp/vp-' + 'heavy.lock-canary-%d' % os.getpid(), '/tmp/rs-other-canary-%d' % os.getpid()):\n"
      "    try:\n        os.mkdir(d); os.rmdir(d); print('  FAIL could create ' + d)\n"
      "    except OSError:\n        print('  ok   write refused: ' + d)\n"
      "open('inside-ok.txt','w').write('x'); print('  ok   tree write allowed')\n")
    # 15 Dec 2026 (already-red): a jsc readFile of a missing ABSOLUTE path inside try/catch prints only the bare
    # "Could not open file: /..." line and exits 0: the suite passed, so it must read RAN, not CRASH
    w('tools/test-missing-caught.js', "try { readFile('/nonexistent-rs-probe/page.html'); } catch (e) {}\n"
                                      "print('  ok   the old page is gone');\nprint('  ok   second');\n")
    # ...and the same miss NOT caught: jsc adds "Exception: Error: Could not open file..." and exits 3: still red
    w('tools/test-missing-uncaught.js', "print('  ok   one');\nreadFile('/nonexistent-rs-probe/page.html');\nprint('  ok   never');\n")
    return marker


def check_all(runner_path, label, mutate_env=None):
    """Return list of failed check names for the runner at runner_path."""
    fails = []
    passed = []
    def ok(name, cond):
        if not cond: fails.append(name)
        else: passed.append(name)
    tmp = tempfile.mkdtemp(prefix='rs-test-'); tree = os.path.join(tmp, 'tree'); os.makedirs(tree)
    try:
        fh = os.path.join(tmp, 'fakehome'); os.makedirs(os.path.join(fh, '.ssh'))
        open(os.path.join(fh, '.gflam-migrate.env'), 'w').write('FAKE=1\n'); open(os.path.join(fh, '.ssh', 'id'), 'w').write('fake\n')
        marker = build_tree(tree, fh)
        out = os.path.join(tmp, 'out.json')
        env = {'PATH': '/usr/bin:/bin', 'HOME': tmp, 'SUPABASE_URL': 'https://real.example', 'STRIPE_SECRET_KEY': 'sk_live_x',
               'RESEND_API_KEY': 'k', 'VP_X': '1', 'TURNSTILE_SECRET': 's', 'DATABASE_URL': 'postgres://x'}
        env['RUNSUITES_DENY_HOME'] = fh
        p = subprocess.run([sys.executable, runner_path, tree, out], capture_output=True, text=True, env=env, timeout=240)
        R = json.load(open(out))
        st = lambda k: R.get(k, {}).get('status')
        ok('a suite that only names SUPABASE_/STRIPE_SECRET as stand-ins RUNS', st('tools/test-standin.js') == 'RAN' and R['tools/test-standin.js']['n'] == 2)
        ok('fetch(https://api.stripe.com) with no stand-in is SKIPPED', st('tools/test-realfetch.js') == 'SKIP')
        ok('the skip carries a reason', 'fetch' in R.get('tools/test-realfetch.js', {}).get('reason', ''))
        ok('a suite that replaces fetch runs', st('tools/test-fakefetch.js') == 'RAN')
        ok('crash text with exit 0 is a CRASH', st('tools/test-crash.js') == 'CRASH')
        ok('a FAIL line with exit 0 is a FAIL', st('tools/test-fail.js') == 'FAIL')
        ok('"0 failed" and a test name with "failed" are not FAIL', st('tools/test-wording.js') == 'RAN')
        for d in ('tools/release-push.test.py', 'tools/some-page-in-chrome.test.py', 'tools/stamp-workers.test.py',
                  'venueplay-backend/tools/purge-closed-player-data.test.py', 'tools/gate-record.test.py'):
            ok('deny-list name never runs: ' + d, st(d) == 'SKIP')
        ok('deny-list bodies left no marker', not os.path.exists(marker))
        ok('python with urlopen is SKIPPED', st('tools/net.test.py') == 'SKIP')
        ok('the env is scrubbed and NO_NETWORK set', st('tools/envcheck.test.py') == 'RAN')
        # 15 Dec 2026 (already-red): the bare missing-file probe line is noise; the uncaught miss is still red
        ok('a caught missing ABSOLUTE file (bare "Could not open file: /" line, exit 0) is noise: the suite RAN',
           st('tools/test-missing-caught.js') == 'RAN' and R['tools/test-missing-caught.js']['n'] == 2)
        ok('an UNCAUGHT missing file (jsc exit 3) is still red (FAIL, exit code 3)',
           st('tools/test-missing-uncaught.js') == 'FAIL' and R['tools/test-missing-uncaught.js']['rc'] == 3)
        mod = load(runner_path, 'runsuites_under_test_%d' % len(passed))
        _, f1, c1, n1 = mod.judge('  ok   one\nCould not open file: /x/y.html\n')
        ok('judge: a bare "Could not open file: /x" line is noise, not a crash', not c1 and not f1 and len(n1) == 1)
        _, f2, c2, n2 = mod.judge('  ok   one\nException: Error: Could not open file: /x/y.html\n')
        ok('judge: an "Exception: Error: Could not open file" line is still a CRASH', len(c2) == 1 and not n2)
        _, f3, c3, n3 = mod.judge('  ok   one\nCould not open file: x/y.html\n')
        ok('judge: a RELATIVE "Could not open file: x/y" line is still a CRASH', len(c3) == 1 and not n3)
        prof = mod.sandbox_profile('/r', '/h')
        ok('sandbox: the only /private/var/folders write let through is the xcrun cache',
           prof.count('/private/var/folders') == 1 and '(allow file-write* (regex #"^/private/var/folders/[^/]+/[^/]+/T/xcrun_db"))' in prof)
        ok('exit code is nonzero when something FAILs/CRASHes', p.returncode == 1)
        ok('every skipped suite is named in the printed summary', all(k in p.stdout for k, v in R.items() if v['status'] == 'SKIP'))
        for nm in ('popen', 'smtp', 'ctypes', 'ftp', 'asyncio', 'paramiko', 'boto', 'reqbare'):
            ok('python I/O signal skipped: ' + nm, st('tools/sig-%s.test.py' % nm) == 'SKIP')
        ok('sandbox denies READING secret files (fake home): open() refused', st('tools/readdeny.test.py') == 'RAN' and R['tools/readdeny.test.py']['n'] == 3)
        ok('sandbox denies writes to /tmp/vp-* and other /tmp dirs, allows the tree', st('tools/writedeny.test.py') == 'RAN' and R['tools/writedeny.test.py']['n'] == 3)
        # no sandbox-exec: refuse (exit 3), run nothing; with the explicit flag jsc only
        out3 = os.path.join(tmp, 'out3.json'); env3 = dict(env, RUNSUITES_SANDBOX_EXEC='/nonexistent/sandbox-exec')
        q3 = subprocess.run([sys.executable, runner_path, tree, out3], capture_output=True, text=True, env=env3, timeout=60)
        ok('no sandbox-exec: refuses, exit 3, runs nothing', q3.returncode == 3 and not os.path.exists(out3))
        q4 = subprocess.run([sys.executable, runner_path, tree, out3, '--no-sandbox-jsc-only'], capture_output=True, text=True, env=env3, timeout=240)
        R4 = json.load(open(out3)) if os.path.exists(out3) else {}
        ok('--no-sandbox-jsc-only: jsc runs, python suites all SKIP', R4.get('tools/test-standin.js', {}).get('status') == 'RAN'
           and all(v['status'] in ('SKIP',) for k, v in R4.items() if k.endswith('.py')) and not os.path.exists(marker))
        # unknown flag refuses and runs nothing
        out2 = os.path.join(tmp, 'out2.json')
        q = subprocess.run([sys.executable, runner_path, tree, out2, '--zzz'], capture_output=True, text=True, env=env, timeout=60)
        ok('an unknown flag (--zzz) refuses, exit 2, nothing run', q.returncode == 2 and not os.path.exists(out2) and not os.path.exists(marker))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return fails, passed


def main():
    bad = 0
    f, good = check_all(SRC, 'real')
    n_ok = len(good)
    for x in good: print('  ok   ' + x)
    print('REAL runner: %d check failures' % len(f))
    for x in f: print('  FAIL', x)
    if f: bad = 1
    # ---- mutation: every mutant must go red
    src = open(SRC).read()
    mutants = {
        'old filter back (skip on SUPABASE_/STRIPE_SECRET words)':
            ("    d = deny_reason(rel)\n    if d:\n        return d, ''\n",
             "    d = deny_reason(rel)\n    if d:\n        return d, ''\n    if re.search(r'SUPABASE_|STRIPE_SECRET', txt):\n        return 'old filter', ''\n"),
        'crash text no longer counted':
            ("        elif CRASH.search(l):\n            crashes.append(s[:110])\n", "        elif False:\n            crashes.append(s[:110])\n"),
        'deny list emptied':
            ("DENY = [re.compile(p, re.I) for p in DENY_NAMES]", "DENY = []"),
        'real-host fetch no longer skipped':
            ("        if REAL_FETCH.search(txt) and not FETCH_STANDIN.search(txt):", "        if False:"),
        'python network signal removed':
            ("urlopen|urllib\\.request|\\brequests\\b|\\bhttpx\\b", "NOPE_NEVER"),
        'no-sandbox refusal removed':
            ("    if not have_sb and not jsc_only and not list_only:", "    if False:"),
        'python popen/smtplib/ctypes signals removed':
            ("os\\.popen|Popen", "Popen"),
        'read-deny removed from profile':
            ("+ '(deny file-write* (regex #\"^/(private/)?tmp/vp-\"))' + reads)", "+ '(deny file-write* (regex #\"^/(private/)?tmp/vp-\"))')"),
        'writes allowed in all /tmp again':
            ("'(allow file-write* %s %s (regex #\"^/dev/\"))' % (q(root), q(home))", "'(allow file-write* %s %s (subpath \"/private/tmp\") (regex #\"^/dev/\"))' % (q(root), q(home))"),
    }
    for name, (a, b) in mutants.items():
        if a not in src:
            print('MUTANT NOT APPLIED (test is stale):', name); bad = 1; continue
        mp = os.path.join(tempfile.mkdtemp(prefix='rs-mut-'), 'runsuites_mut.py')
        open(mp, 'w').write(src.replace(a, b, 1))
        try:
            mf, _ = check_all(mp, name)
        finally:
            shutil.rmtree(os.path.dirname(mp), ignore_errors=True)
        if mf:
            n_ok += 1
            print('  ok   MUTANT goes red (%d checks red): %s' % (len(mf), name))
        else:
            print('  FAIL MUTANT STILL GREEN (BAD): ' + name)
            bad = 1
    print('\nALL %d CHECKS PASSED' % n_ok if not bad else '\nFAILED')
    return bad


if __name__ == '__main__':
    sys.exit(main())
