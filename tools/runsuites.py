#!/usr/bin/env python3
"""runsuites.py TREE OUT.json [--list-only]

Runs every non-Chrome suite of a repo tree (*.test.js, *.test.py, tools/test-*.js) and says, for EVERY suite,
what happened: RAN (pass), FAIL, CRASH, WARN (ran, no pass line found) or SKIP(reason). A skipped suite is never silent.

v2, 26 Nov 2026 (INBOX 880). v1 skipped any file whose text matched SUPABASE_ / STRIPE_SECRET / chrome (as a word),
so a suite that only names those env variables as stand-ins (test-outbox-guard.js) never ran on any tree.

WHAT IS SKIPPED NOW (precise, by what a suite really does, never by a word in a comment):
  DENY      hard-coded names that must never run: release tools, their tests, the suite ledger check, the purge
            test, prove-checks, verify-live, deploy/stamp tools, anything *-in-chrome (real Chrome suites).
  .js       run under jsc (JavaScriptCore shell: no fetch, no XMLHttpRequest, no WebSocket, no require, no process,
            no child process: a jsc suite cannot reach a network, a database, Chrome or git). Skipped only when it
            calls writeFile( or names vp-heavy/Chrome launch tokens as code. Mentions of SUPABASE_, STRIPE_SECRET,
            release-check, verify-live or the word chrome in a jsc suite are stand-ins or comments: RUN.
  .py       Python CAN do real I/O, so a python suite is skipped when it contains a real-I/O signal: urlopen,
            urllib.request, requests, http.client, socket, http.server, psql/psycopg, subprocess/os.system/Popen,
            git push, wrangler/curl/vercel, a release tool or ledger name, vp-heavy, verify-live, a Chrome launcher
            (puppeteer, playwright, selenium, chromedriver, remote-debugging, Google Chrome, a chromium binary) or an
            import of the browser rig without GATELIB_NO_CHROME. A short READ_OK list holds python suites that
            carry a flagged token but were READ and are safe (each with the reason).
EVERY SUITE THAT RUNS gets: a scrubbed environment (only PATH, a throwaway HOME and TMPDIR, LANG; every DB, API,
STRIPE, RESEND, TURNSTILE, SUPABASE, TWILIO, VP_ and proxy variable is gone), NO_NETWORK=1, GATELIB_NO_CHROME=1,
PYTHONDONTWRITEBYTECODE=1, and it runs inside macOS sandbox-exec with network denied and file writes allowed only
under the tree, the temp dirs and /dev. If sandbox-exec is missing the runner says so and still runs with the
scrubbed env (the no-network flag is then a request, nothing enforces it).

JUDGING is by output text, not exit code (jsc exits 0 on failures and on crashes): a line starting FAIL, a
"N failed"/"N of M checks failed"/FAILED line with N > 0, or a nonzero exit = FAIL; ReferenceError / TypeError /
SyntaxError / "is not defined" / "Can't find variable" / Traceback / "Could not open file" / Unhandled / CRASH /
TIMEOUT = CRASH (known harmless harness noise lines are listed in NOISE and shown, not counted).

Exit code 0 only when nothing FAILed or CRASHed. Unknown flags are refused WITHOUT running anything.
"""
import sys as _sys_help  # Jobs row 307: --help / -h prints the usage and stops before anything runs
if __name__ == '__main__' and {'-h', '--help'} & set(_sys_help.argv[1:]):
    print(__doc__ or 'no usage written: read the top of ' + _sys_help.argv[0]); _sys_help.exit(0)
import sys, os, re, glob, subprocess, json, shutil, tempfile, concurrent.futures as cf

JSC = '/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc'
SANDBOX = os.environ.get('RUNSUITES_SANDBOX_EXEC', '/usr/bin/sandbox-exec')   # env override is for the runner's own test only
import site, pwd
REAL_HOME = os.environ.get('RUNSUITES_DENY_HOME') or pwd.getpwuid(os.getuid()).pw_dir   # env override: the runner's own test only
USERBASE = site.getuserbase()

# --- hard-coded: never run, whatever their content says -------------------------------------------------------
DENY_NAMES = [
    r'(^|/)release[^/]*\.py$',                 # release.py, release-check.py, release-push.test.py, release-lanes.test.py
    r'(^|/)check-suite-ledger[^/]*$',
    r'(^|/)purge-closed-player-data[^/]*$',
    r'(^|/)prove-checks[^/]*$',
    r'(^|/)verify-live[^/]*$',
    r'(^|/)stamp-workers[^/]*$',               # stamp-workers.test.py loads release.py in process
    r'(^|/)deploy[^/]*$',
    r'(^|/)set-worker-secret[^/]*$',
    r'-in-chrome[^/]*$',                       # real Chrome suites
    r'(^|/)gate-[^/]*\.test\.py$',             # release gate tests (git, release tools)
    r'(^|/)git-shim[^/]*$',
    r'(^|/)real-night[^/]*$',
    r'(^|/)canary-night[^/]*$',
    r'(^|/)cmdline-guards[^/]*$',
    r'(^|/)nolive[^/]*$', r'(^|/)no-live[^/]*$',
    r'(^|/)migrations-live[^/]*$',
    r'(^|/)redirect-verdict[^/]*$',            # imports release-check.py as a module
]
DENY = [re.compile(p, re.I) for p in DENY_NAMES]
BY_HAND = {'venueplay-backend/tools/purge-closed-player-data.test.py'}   # same as v1, kept out of discovery

# --- js: code-level signals that keep even a jsc suite out -----------------------------------------------------
JS_SKIP = [
    ('writes files (writeFile)', re.compile(r'\bwriteFile\s*\(')),
    ('names vp-heavy lock', re.compile(r'/tmp/vp-heavy|vp-heavy\.lock')),
    ('Chrome launcher', re.compile(r'puppeteer|playwright|selenium|chromedriver|--remote-debugging|Google Chrome\.app', re.I)),
]
# a fetch( / XMLHttpRequest open to a REAL host (not .test/.invalid/.example/example.*/localhost/127.*) with no stand-in
# fetch defined anywhere in the file (fetch = ..., fetch: ..., function fetch). A suite that replaces fetch is a stand-in.
REAL_FETCH = re.compile(r'''\bfetch\(\s*['"`]https?://(?![^'"`/]*(?:\.test|\.invalid|\.example|\.localhost)\b)(?!(?:www\.)?example\.)(?!localhost|127\.)''')
FETCH_STANDIN = re.compile(r'\bfetch\s*[=:]|function\s+fetch\b|\.fetch\s*=|\bfetch\s*\(\s*(?:input|url|u|req|request)\b[^)]*\)\s*\{')
# --- py: real-I/O signals ---------------------------------------------------------------------------------------
PY_SKIP = [
    ('network (urlopen/urllib.request/requests/http.client)', re.compile(r'urlopen|urllib\.request|\brequests\b|\bhttpx\b|\baiohttp\b|http\.client|urllib3')),
    ('sockets / local server', re.compile(r'\bsocket\.|import socket|http\.server|socketserver|ThreadingHTTPServer|\bftplib\b|telnetlib|smtplib|asyncio\.open_connection|open_connection\(|start_server\(|paramiko|\bboto3?\b|botocore|import ssl|xmlrpc|imaplib|poplib')),
    ('database client (psql/psycopg)', re.compile(r'\bpsql\b|psycopg|pg8000')),
    ('real database / API host or connect()', re.compile(r'run-on-test|import ssl|\bssl\.|\.connect\(|rkfaftxgzpsmmrzudlqy|ijkzgmdtwtgfkedqspxm|supabase\.co|api\.stripe\.com|api\.resend\.com')),
    ('child process (subprocess/os.system/Popen)', re.compile(r'\bsubprocess\b|os\.system|os\.popen|Popen|os\.exec|os\.spawn|\bctypes\b|\bcffi\b|pty\.spawn|os\.fork')),
    ('git push / deploy / curl / wrangler', re.compile(r'git[\'", ]+push|\bwrangler\b|\bvercel\b|\bcurl\b|\bnpx\b')),
    ('release tool / ledger / purge / prove-checks', re.compile(r'release\.py|release-check|check-suite-ledger|purge-closed-player-data|prove-checks\.py')),
    ('vp-heavy / verify-live', re.compile(r'vp-heavy|verify-live')),
    ('Chrome launcher', re.compile(r'puppeteer|playwright|selenium|chromedriver|remote-debugging|Google Chrome|chromium(?:-browser)?\s+--|/Chromium\.app|bin/chromium', re.I)),
]
RIG_IMPORT = re.compile(r'^\s*import rig\b|browser-rig', re.M)
# python suites that carry a flagged token but were READ in full for the flagged line and are safe
READ_OK = {
    'tools/audit-a2-live-lint.test.py': 'the socket functions are REPLACED at the top with ones that record and raise (the suite proves --dir makes no network call); http.client.HTTPSConnection is replaced by a fake that records headers; the only child process is jsc reading vp-offer.js (4 Dec audit tools; reviewed READY-with-SHOULDs review-audit-tools-4dec.md)',
    'tools/passwording.test.py': 'subprocess only runs jsc on test-try-demo-billing.js; release-check.py is only read as text',
    'tools/pinned-cdn.test.py': 'names prove-checks.py only to exclude it from a file scan; reads files only',
    'tools/never-again.test.py': 'reads tools/prove-checks.py as text; no process',
    'tools/drag-bingo-clubs-page.test.py': 'subprocess only runs jsc on a temp file; the https strings are page text',
    'tools/offer-page-start-first.test.py': 'subprocess only runs jsc on a temp file',
    'tools/phonelogo.test.py': 'subprocess only runs jsc on tools/phonelogo-realbody.js (real Worker, fake PostgREST); verify-live.py is only read as text (GATELIB_NO_CHROME)',
    'tools/make-journey-codes.test.py': 'sqlite3.connect on a local temp db; the test asserts the script imports no network library',
    'tools/prefs-shapes.test.py': 'subprocess runs tools/prefs-shapes.py (imports io/json/os/sys only)',
    'tools/staging/staging-site.test.py': 'stubs socket connect to raise; module only runs git rev-parse HEAD; refs are strings',
    'tools/staging/tv-test-build.test.py': 'stubs socket connect to raise; builds a zip in a temp dir',
    'tools/stripe-fields-detector.test.py': 'docstring says no subprocess; the word is the only hit',
    'tools/touring-lock.test.py': 'project refs are strings compared to files; no connection',
    'tools/standing-message-check.test.py': 'runs jsc on tools/standing-message-render.js (no network in jsc) and python3 on its own --mac-child with every socket refused; the socket words are a fake Mac file checking that refusal (INBOX 1051)',
    'tools/trivia-library-813.test.py': 'subprocess runs venueplay-backend/tools/check-trivia.py (stdlib only) on a library file',
}

# --- judging ---------------------------------------------------------------------------------------------------
OK = re.compile(r'^\s*(ok|pass)\b(?!\w)', re.I)
SUM = re.compile(r'^\s*(pass\s+\d+\s+checks|passed\b|pass$)', re.I)
BAD_LINE = re.compile(r'^\s*FAIL\b')
BAD_COUNT = re.compile(r'(?:\b([1-9]\d*)\s+(?:of\s+\d+\s+)?(?:checks?\s+)?FAILED\b)|(?:\bFAILED\b\s*[:=]?\s*([1-9]\d*))|(?:\bfailures?\s*[:=]\s*([1-9]\d*))|(?:\b[1-9]\d*\s+failures?\b)', re.I)
CRASH = re.compile(r"ReferenceError|TypeError|SyntaxError|RangeError|is not defined|Can't find variable|Traceback \(most recent|Could not open file|\bUnhandled\b|\bCRASH\b|\bTIMEOUT\b|EvalError|URIError", re.I)
NOISE = [re.compile(r'^\[onMsg threw in '),    # caught harness noise printed by test-bingo-server-tickets / test-vp-draw-11
         # jsc prints this bare line on stderr for EVERY readFile/load of a missing path, caught or not (15 Dec 2026):
         # pp-guest-connection, test-one-bingo-path, test-platform-15-oct, test-room-dropout-formats and test-room-formats
         # probe for files inside try/catch and pass. An UNCAUGHT miss still reads red: jsc then also prints
         # "Exception: Error: Could not open file..." (CRASH) and exits 3 (FAIL). The gate judges by the last line.
         re.compile(r'^Could not open file: /')]


def judge(out):
    L = out.splitlines()
    n = len([l for l in L if OK.match(l) and not SUM.match(l)])
    if n == 0:
        for l in L:
            m = re.match(r'^\s*(?:ALL (\d+) CHECKS PASSED|(\d+) of \d+ checks? passed)', l, re.I)
            if m:
                n += int(m.group(1) or m.group(2))
    fails, crashes, noise = [], [], []
    for l in L:
        s = l.strip()
        if any(p.match(s) for p in NOISE):
            noise.append(s[:110]); continue
        if OK.match(l) and not BAD_LINE.match(l):
            continue                                   # a passing line that merely names failure
        if BAD_LINE.match(l) or BAD_COUNT.search(l):
            fails.append(s[:110])
        elif CRASH.search(l):
            crashes.append(s[:110])
    return n, fails, crashes, noise


def deny_reason(rel):
    if rel in BY_HAND:
        return 'DENY: purge test (by hand only)'
    for p in DENY:
        if p.search(rel):
            return 'DENY list (%s)' % p.pattern
    return None


def classify(rel, txt):
    """Return (None, note) to run, or (reason, '') to skip. Pure function: used by the tests."""
    d = deny_reason(rel)
    if d:
        return d, ''
    if rel.endswith('.js'):
        for why, rx in JS_SKIP:
            if rx.search(txt):
                return why, ''
        if REAL_FETCH.search(txt) and not FETCH_STANDIN.search(txt):
            return 'fetch() to a real host with no stand-in fetch defined', ''
        return None, 'jsc: no network/db/process/Chrome possible'
    if rel in READ_OK:
        return None, 'READ_OK: ' + READ_OK[rel]
    for why, rx in PY_SKIP:
        m = rx.search(txt)
        if m:
            return '%s: "%s"' % (why, m.group(0)), ''
    if RIG_IMPORT.search(txt) and 'GATELIB_NO_CHROME' not in txt:
        return 'imports the browser rig without GATELIB_NO_CHROME', ''
    return None, 'python, no real-I/O signal'


def discover(root):
    s = set()
    for pat in ('**/*.test.js', '**/*.test.py', 'tools/test-*.js'):
        for f in glob.glob(os.path.join(root, pat), recursive=True):
            r = os.path.relpath(f, root)
            if r.startswith('.') or '/node_modules/' in r or '/.claude/' in r:
                continue
            s.add(r)
    return sorted(s)


def clean_env(home):
    env = {'PATH': '/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin', 'HOME': home, 'TMPDIR': home + '/',
           'LANG': 'en_AU.UTF-8', 'NO_NETWORK': '1', 'VP_NO_NETWORK': '1', 'GATELIB_NO_CHROME': '1',
           'PYTHONDONTWRITEBYTECODE': '1', 'PYTHONUSERBASE': USERBASE}   # user site kept (esprima, pglast), read-only
    return env


def deny_read_paths():
    h = REAL_HOME
    subs = ['.gflam-migrate.env', '.ssh', '.aws', '.config', 'Library/Keychains', '.netrc', '.claude', '.claude-second',
            '.claude.json', 'venue-enrich/prospects']
    return [os.path.join(h, x) for x in subs]


def sandbox_profile(root, home):
    q = lambda p: '(subpath "%s")' % os.path.realpath(p)
    reads = ''.join('(deny file-read* (subpath "%s"))' % os.path.realpath(x) if os.path.isdir(x) or not os.path.exists(x)
                    else '(deny file-read* (literal "%s"))' % os.path.realpath(x) for x in deny_read_paths())
    reads += '(deny file-read* (regex #"^%s/venue-enrich/[^/]*\\.env"))' % re.escape(os.path.realpath(REAL_HOME))
    # writes: ONLY the tree under test, this run's own temp dir, /dev. Then an explicit last-word deny for the lock family.
    return ('(version 1)(allow default)(deny network*)(deny file-write*)'
            '(allow file-write* %s %s (regex #"^/dev/"))' % (q(root), q(home))
            # the /usr/bin/python3 stub (xcrun) writes its cache in the user temp dir and, when refused, prints
            # "python3: error: couldn't create cache file" on stderr; tools/jsc_sandbox.py starts with #!/usr/bin/python3,
            # so that line became the LAST line of every [JSC, ...] run inside a suite (15 Dec 2026: passwording.test.py
            # section 5 read red here, green in the gate). Only that cache file is let through.
            + '(allow file-write* (regex #"^/private/var/folders/[^/]+/[^/]+/T/xcrun_db"))'
            + '(deny file-write* (regex #"^/(private/)?tmp/vp-"))' + reads)


def run_one(root, rel, txt, home, have_sb):
    cmd = [sys.executable, rel] if rel.endswith('.py') else [JSC, rel]
    if have_sb:
        cmd = [SANDBOX, '-p', sandbox_profile(root, home)] + cmd
    try:
        p = subprocess.run(cmd, cwd=root, capture_output=True, text=True, timeout=240, env=clean_env(home),
                           stdin=subprocess.DEVNULL, errors='replace')
        out = (p.stdout or '') + (p.stderr or '')
    except subprocess.TimeoutExpired:
        return {'status': 'CRASH', 'rc': -9, 'n': 0, 'fails': [], 'crashes': ['TIMEOUT after 240s'], 'noise': [], 'last': ''}
    n, fails, crashes, noise = judge(out)
    if p.returncode != 0 and not fails:
        fails = ['exit code %d' % p.returncode]
    status = 'FAIL' if fails else 'CRASH' if crashes else ('RAN' if n > 0 else 'WARN')
    lines = out.strip().splitlines()
    return {'status': status, 'rc': p.returncode, 'n': n, 'fails': fails[:6], 'crashes': crashes[:6], 'noise': noise[:3],
            'last': lines[-1][:120] if lines else ''}


def main(argv):
    args = [a for a in argv[1:] if not a.startswith('--')]
    flags = [a for a in argv[1:] if a.startswith('--')]
    if [f for f in flags if f not in ('--list-only', '--no-sandbox-jsc-only')]:
        print('runsuites: unknown flag: refusing, nothing was run. Usage: runsuites.py TREE OUT.json [--list-only] [--no-sandbox-jsc-only]')
        return 2
    if len(args) != 2:
        print('runsuites: usage: runsuites.py TREE OUT.json [--list-only] [--no-sandbox-jsc-only]; nothing was run')
        return 2
    root = os.path.abspath(args[0]); out_json = args[1]
    list_only = '--list-only' in flags
    have_sb = os.path.exists(SANDBOX)
    jsc_only = '--no-sandbox-jsc-only' in flags
    if not have_sb and not jsc_only and not list_only:
        print('runsuites: %s is missing, so python suites could run with the network NOT denied. Refusing; nothing was run.\n'
              'Pass --no-sandbox-jsc-only to run the jsc suites only (python suites then SKIP).' % SANDBOX)
        return 3
    home = tempfile.mkdtemp(prefix='runsuites-home-')
    plan, R = [], {}
    for rel in discover(root):
        txt = open(os.path.join(root, rel), errors='replace').read()
        why, note = classify(rel, txt)
        if not why and not have_sb and rel.endswith('.py'):
            why = 'no sandbox-exec: python suites not run (jsc only)'
        if why:
            R[rel] = {'status': 'SKIP', 'reason': why}
        else:
            R[rel] = {'status': 'PLAN', 'note': note}
            plan.append((rel, txt))
    try:
        if not list_only:
            with cf.ThreadPoolExecutor(4) as ex:
                futs = {rel: ex.submit(run_one, root, rel, txt, home, have_sb) for rel, txt in plan}
                for rel, f in futs.items():
                    note = R[rel].get('note', '')
                    R[rel] = f.result(); R[rel]['note'] = note
    finally:
        shutil.rmtree(home, ignore_errors=True)
    json.dump(R, open(out_json, 'w'), indent=1)
    for rel in sorted(R):
        r = R[rel]; s = r['status']
        if s == 'SKIP':
            print('SKIP  %s  (%s)' % (rel, r['reason']))
        elif s == 'PLAN':
            print('PLAN  %s' % rel)
        else:
            extra = '; '.join(r['fails'][:2] + r['crashes'][:2])
            print('%-5s %s  n=%d%s' % (s, rel, r['n'], ('  ' + extra) if extra else ''))
    sk = [k for k, v in R.items() if v['status'] == 'SKIP']
    ran = [v for v in R.values() if v['status'] not in ('SKIP', 'PLAN')]
    cnt = lambda st: sum(1 for v in ran if v['status'] == st)
    print('\nSUMMARY: %d suites; %d run; %d pass(RAN); %d FAIL; %d CRASH; %d WARN(no pass line); %d SKIPPED; checks counted %d; sandbox(no network)=%s'
          % (len(R), len(ran), cnt('RAN'), cnt('FAIL'), cnt('CRASH'), cnt('WARN'), len(sk), sum(v['n'] for v in ran), 'ON' if have_sb else 'OFF (scrubbed env only)'))
    by = {}
    for k in sk:
        by.setdefault(R[k]['reason'].split(':')[0], []).append(k)
    print('SKIPPED, by reason (no skipped suite is silent):')
    for why, ks in sorted(by.items(), key=lambda x: -len(x[1])):
        print('  %4d  %s' % (len(ks), why))
        for k in ks:
            print('          %s' % k)
    return 0 if not (cnt('FAIL') or cnt('CRASH')) else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv))
