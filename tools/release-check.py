#!/usr/bin/env python3
"""RELEASE CHECK: run this after every deploy, on both products.

WHY THIS EXISTS, written down so it does not get watered back down.

Every fault that reached a customer this month got past a check that looked like
it passed:

  * A page answered HTTP 200 with a fallback HTML body for a script that was not
    there at all, so a "200 = deployed" check reported success for a missing file.
  * Extensionless URLs 308-redirect, so curl without -L read an empty body and a
    live page looked broken.
  * check-defs.py globbed site/*.html and ignored the filename it was handed, so
    running it on a Worker printed "ok" without opening the file. Two admin routes
    shipped calling a function that does not exist.
  * Four of five faults found in live testing only appear when a game is actually
    running. Nothing static could have caught them.

So this tool has four rules:
  1. Compare CONTENT, never status codes.
  2. Follow redirects.
  3. Report how many things were actually checked, so a silent no-op cannot pass
     for a pass.
  4. Say plainly what it CANNOT check, at the end, every time.

It is read-only against production. It writes nothing, joins nothing, and
broadcasts on no real venue's channel: VenuePlay has a live client.

  python3 tools/release-check.py            both products
  python3 tools/release-check.py partyplay  one of them
  python3 tools/release-check.py --local    the pre-push half only
  python3 tools/release-check.py --live     production only, skip the local half
  python3 tools/release-check.py --wait     wait for the deploy first, then check

  python3 tools/release-check.py --vp-base https://my-branch.venueplay.pages.dev
        Check a Cloudflare Pages PREVIEW instead of production. This is the point
        of a staging step: the branch build gets the full page sweep before
        anything reaches the venue. Note what a preview does NOT isolate: it
        serves branch SITE code but talks to the same Workers and the same
        database as production, so play on it with a throwaway venue slug.

  python3 tools/release-check.py --help     this, and nothing else

COMMAND LINE (18 Nov 2026, flag audit). Read before anything else in this file runs: --help or -h
prints this and exits 0; an unknown flag or a stray word exits 2. Both used to run the WHOLE gate
(the Chrome suites, the heavy lock, the live probes), a typo of --local included. The flags the
hook, release.py, deploy-worker and prove-checks pass are read exactly as before.
"""
import argparse
import ast
import importlib.util
import hashlib
import atexit, io, json, os, re, shutil, subprocess, sys, tempfile, urllib.error, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def parse_cmdline(argv):
    """The command line, read BEFORE the heavy lock, any suite, Chrome or production. --help exits 0, anything
    unknown exits 2. Only a check that the line is understood: the flags themselves are still read where they
    always were (LOCAL_ONLY, SKIP_CHROME, CHROME_RECORD below, and main())."""
    ap = argparse.ArgumentParser(prog='release-check.py', allow_abbrev=False, description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('which', nargs='?', choices=('venueplay', 'partyplay'), help='one product only (default both)')
    ap.add_argument('--local', action='store_true', help='the pre-push half only')
    ap.add_argument('--live', action='store_true', help='production only, skip the local half')
    ap.add_argument('--wait', action='store_true', help='wait for the deploy first, then check')
    ap.add_argument('--skip-chrome', action='store_true', help='leave the Chrome suites out (never a release gate)')
    ap.add_argument('--chrome-record', action='store_true', help='skip Chrome suites a signed server record covers (the hook)')
    ap.add_argument('--update-labels', action='store_true', help='rewrite tools/gate-labels.json')
    ap.add_argument('--vp-base', metavar='URL', help='check a venueplay Pages preview instead of production')
    ap.add_argument('--pp-base', metavar='URL', help='check a partyplay Pages preview instead of production')
    ap.add_argument('--billing-range', metavar='BASE..HEAD', action='append',
                    help='the pushed range (the hook, with --chrome-record): billing code in it keeps the billing suites '
                         'on this Mac. Written with "=", once per pushed ref')
    argv = list(argv)
    # main() finds a URL as the word AFTER the flag, so --vp-base=URL would quietly check PRODUCTION.
    for a in argv:
        if a.startswith(('--vp-base=', '--pp-base=')):
            ap.error('write %s with a space, not "=": %s' % (a.split('=', 1)[0], a))
        # The other way round for --billing-range (18 Nov 2026, Friday): gate-server.billing_ranges reads ONLY the
        # "=" form, so a range written with a space would be quietly dropped and the billing suites left to the record.
        if a == '--billing-range':
            ap.error('write --billing-range=BASE..HEAD with "=", not a space')
        if a.startswith('--billing-range='):
            base, dots, head = a.split('=', 1)[1].partition('..')
            if not base or not dots or base.startswith('-') or head.startswith('-') or '..' in head:
                ap.error('--billing-range needs BASE..HEAD, got %r' % a.split('=', 1)[1])
    return ap.parse_args(argv)


if __name__ == '__main__':
    parse_cmdline(sys.argv[1:])   # exits here on --help (0) or anything unknown (2); nothing has run yet


def _js_code_and_strings(text):
    """The text with // and /* */ comments removed (outside quotes), string literals kept with their quotes.
    The code stops at the first `;` outside quotes and comments: that is where the statement ends.
    A small reader, not a parser: enough that a comment can never carry a helper's order= and the body stops where
    its statement does (30 Nov 2026 review of the helper path: six fixtures it wrongly passed)."""
    out, q, k, n = [], None, 0, len(text)
    while k < n:
        ch = text[k]
        if q:
            out.append(ch)
            if ch == '\\' and k + 1 < n:
                out.append(text[k + 1])
                k += 2
                continue
            if ch == q:
                q = None
            k += 1
            continue
        if ch in '\'"`':
            q = ch
            out.append(ch)
        elif text.startswith('//', k):
            nl = text.find('\n', k)
            k = n if nl < 0 else nl
            continue
        elif text.startswith('/*', k):
            e = text.find('*/', k + 2)
            k = n if e < 0 else e + 2
            out.append(' ')
            continue
        elif ch == ';':
            return ''.join(out)
        else:
            out.append(ch)
        k += 1
    return ''.join(out)


# A line that opens ANOTHER function: a helper defined above it is not in the call's scope (or not provably so).
_FN_BOUNDARY = re.compile(
    r'\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?function\b'            # function f / async function / export ...
    r'|.*[=(:,]\s*(?:async\s+)?function\b'                                   # a function expression: = function (
    r'|.*=>\s*\{\s*(?://.*)?$'                                                 # an arrow block: const g = async (env) => {
    r'|\s*(?:static\s+)?(?:async\s+)?(?!(?:if|for|while|switch|catch|with|return|else)\b)'
    r'[A-Za-z_$][\w$]*\s*\([^()]*\)\s*\{\s*$')                                  # a method head: async name(a) {
# A line that starts a new statement of its own, so a helper's body never reads into its neighbour's.
_NEW_STMT = re.compile(r'\s*(?:export\s+)?(?:const|let|var|function|async\s+function)\b')


def paged_query_helper_ordered(lines, i, stmt):
    """D6 (paged reads are ordered), for a query string BUILT BY A LOCAL HELPER (30 Nov 2026).
    vpaOptinCsv writes its three opt-in reads as vpaSelectAll(env, 'v_vp_player_optins', optinQ('cols')), and the
    &order= sits in optinQ's own body a few lines up, so a scan of the call's statement alone called a really ordered
    read unordered. Accepted ONLY when the call's query argument is a call of a helper defined as
    `const NAME = (...) =>` at most 40 lines above, inside the same function (no line opening another function in
    between: `function`, `export ... function`, `= function (`, an arrow block `=> {`, a method head), and that
    definition, read to its first `;` outside quotes and comments (at most 12 lines, and never past a line that
    starts a new const/let/var/function), itself ADDS the order as a literal: '&order=, "&order= or `&order=.
    Every // and /* */ comment is dropped first, so an order= in a comment proves nothing; an order= tested as a
    string or inside some other text proves nothing either. Anything else is still unordered.
    Hardened 30 Nov 2026 (queue/tue-hardening-30nov) from the 30 Nov review's 16 fixtures."""
    m = re.search(r"Select(?:All)?\(env, '[a-z_]+',\s*([A-Za-z_$][\w$]*)\(", stmt) or \
        re.search(r"sbGetAll\(env, '[a-z_]+',\s*([A-Za-z_$][\w$]*)\(", stmt)
    if not m:
        return False
    name = m.group(1)
    for k in range(i - 1, max(-1, i - 41), -1):
        ln = lines[k]
        if re.match(r'\s*const\s+' + re.escape(name) + r'\s*=\s*\([^)]*\)\s*=>', ln):
            body = [ln]
            for j in range(k + 1, min(len(lines), k + 12)):
                if _NEW_STMT.match(lines[j]):
                    break
                body.append(lines[j])
            code = _js_code_and_strings('\n'.join(body))
            return re.search(r'[\'"`]&order=', code) is not None
        if _FN_BOUNDARY.match(ln):
            return False
    return False


_SCANNER_ERROR = None


def _load_scanner():
    """check-defs.py owns the comment scanner. Import it rather than keeping a
    second copy that will drift, which is exactly how four screen routers ended
    up disagreeing with each other."""
    import importlib.util
    # WAS ~/partyplay/check-defs.py: a copy outside this repo entirely, and a
    # different one again from the two inside it. Three versions of the scanner
    # existed on 7 Sep and the gate used whichever the lookup reached first. The
    # backend copy is the one that ships nowhere and is therefore the only one
    # safe to depend on.
    p = os.path.join(ROOT, 'partyplay-backend', 'check-defs.py')
    if not os.path.isfile(p):
        p = os.path.join(os.path.expanduser('~/partyplay'), 'check-defs.py')
    if not os.path.isfile(p):
        return None
    spec = importlib.util.spec_from_file_location('_cd', p)
    mod = importlib.util.module_from_spec(spec)
    argv, out = sys.argv[:], sys.stdout
    sys.argv = ['check-defs.py', '--no-targets-on-purpose']
    sys.stdout = io.StringIO()          # it prints its own summary on import
    # A BROKEN SCANNER MUST NOT TAKE THE WHOLE GATE WITH IT. Breaking this file
    # on purpose on 7 Sep did not produce a failed check: it produced a
    # traceback, exit 1, and not one of the other 65 checks ran. The push was
    # correctly refused, so nothing unsafe got through, but the operator learns
    # nothing about the release they are trying to make and has no way to tell a
    # broken tool from a broken change. Catch it, hand back nothing, and let the
    # caller report it as the one failure it is.
    global _SCANNER_ERROR
    try:
        spec.loader.exec_module(mod)
    except SystemExit:
        pass
    except Exception as e:
        _SCANNER_ERROR = '%s: %s' % (type(e).__name__, str(e)[:120])
        return None
    finally:
        sys.argv, sys.stdout = argv, out
    return getattr(mod, 'strip_comments', None)
JSC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'jsc_sandbox.py')   # jsc under sandbox-exec: no file writes, no network (tools/jsc_sandbox.py, 5 Dec 2026)

# THE PARTYPLAY FILES THAT DEPLOY ARE IN THIS REPO, and for a long time this
# gate read a different copy of them. ~/partyplay is an older working copy: it
# has no practice.html at all, and its admin, host, index, run and tv pages had
# all drifted from the ones on partyplay.com.au. So the sweep was parsing five
# pages nobody serves, skipping one that everybody does, and blessing a Worker
# build that was two changes behind its own source.
#
# Everything now reads the repo. The old copy is still where Dean edits by hand
# sometimes, so it is checked too when it is there, but it is never the one that
# decides. One comment further down already warned about this for the trivia
# packs; it turned out to be true of nearly the whole PartyPlay half.
PARTYPLAY_SITE  = os.path.join(ROOT, 'partyplay')
PARTYPLAY_BACK  = os.path.join(ROOT, 'partyplay-backend')
PARTYPLAY_LOCAL = os.path.expanduser('~/partyplay')
_scanner = None   # filled in at start-up, see _load_scanner

RED, GRN, YEL, DIM, OFF = '\033[31m', '\033[32m', '\033[33m', '\033[2m', '\033[0m'

# A real browser's, because Cloudflare refuses urllib's default before the Worker
# is reached and the answer then looks like a fault that is not there.
BROWSER_UA = ('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 '
              '(KHTML, like Gecko) Chrome/124.0 Safari/537.36')

LOCAL_ONLY = '--local' in sys.argv      # set once: the production-reading checks look at it
passed = failed = 0
checked_things = 0
failures = []
labels_seen = []        # every label ok() judged, for the label ledger (see labels_ledger)

# THE SHARED-MAC RULES, in tools/gatelib.py so this gate, deploy-worker, prove-checks and the
# suite ledger cannot drift from each other (27 Oct 2026). Every suite runs in its own process
# group with a timeout that kills the Chrome too; a CHROME suite that fails is run once more on a
# quiet machine before it is red; nothing starts Chrome while another live process holds
# /tmp/vp-heavy.lock.
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import gatelib
from brisbane_today import brisbane_today   # the gate's date is Brisbane's (19 Dec 2026)
import passwording   # THE ONE PASS JUDGE: every reader of a suite's output asks it (12 Nov 2026)
import jsc_sandbox   # every jsc above runs under sandbox-exec; the host watch (5 Dec 2026, row 533 MUST 1)

# --skip-chrome: run the gate WITHOUT its Chrome suites. For prove-checks' targeted proofs only
# (a proof of a non-browser check used to re-run ten minutes of Chrome to see one line go red).
# Never a release gate: the summary says so in red, every skipped suite is a "note", and the
# ledgers below are told which suites were skipped so they do not read them as deleted.
SKIP_CHROME = '--skip-chrome' in sys.argv
_CHROME_SKIPPED = set()      # absolute paths of suites not run because of --skip-chrome
_LEAKED = []                 # (suite, how many headless Chromes it left behind), killed by gatelib
_CHROME_WATCHED = [0]        # how many Chrome suites were run under a process-group watch
_SUITE_OUT_DIR = tempfile.mkdtemp(prefix='gate-suite-out-')   # every suite's output, for the ledger
atexit.register(lambda: shutil.rmtree(_SUITE_OUT_DIR, ignore_errors=True))

# --chrome-record (12 Nov 2026, INBOX 265.4; what the pre-push hook runs): a Chrome suite is left out HERE only when a
# record SIGNED ON THIS MAC from a vp-tests-1 run covers it for this exact tree, under 2 h old, every Chrome suite green on its one run, every count at
# or over the ledger (tools/gate-server.py, accepted()). No record, or any fault in it, and every Chrome suite runs on
# this Mac exactly as before. MAC_ONLY suites (signin-logo-in-chrome) always run here. Never with --skip-chrome.
CHROME_RECORD = '--chrome-record' in sys.argv and not SKIP_CHROME
_CHROME_COVERED, _CHROME_RECORD_WHY = set(), ''
if CHROME_RECORD:
    try:
        import importlib.util as _ilu
        _gs_spec = _ilu.spec_from_file_location('gate_server', os.path.join(ROOT, 'tools', 'gate-server.py'))
        _gs = _ilu.module_from_spec(_gs_spec)
        _gs_spec.loader.exec_module(_gs)
        # --billing-range=BASE..HEAD (the hook's exact pushed range, 16 Nov 2026): billing code in it keeps the billing
        # suites on this Mac (gate-server.py BILLING_SUITES); a range can only take suites out of the record.
        _CHROME_COVERED, _CHROME_RECORD_WHY = _gs.accepted(ROOT, extra_ranges=_gs.billing_ranges(sys.argv[1:]))
    except Exception as _e:
        _CHROME_COVERED, _CHROME_RECORD_WHY = set(), 'tools/gate-server.py could not be read (%s)' % type(_e).__name__


def _save_suite_output(rel, r):
    """The ledger (D30) used to run every suite AGAIN to count its checks, which ran all fifteen
    Chrome suites twice per gate, six at a time. It now reads the output this gate already has."""
    name = rel.replace(os.sep, '__')
    try:
        with io.open(os.path.join(_SUITE_OUT_DIR, name + '.out'), 'w', encoding='utf-8') as fh:
            fh.write(r.out)
        with io.open(os.path.join(_SUITE_OUT_DIR, name + '.rc'), 'w', encoding='utf-8') as fh:
            fh.write(str(r.rc))
    except Exception:
        pass


def _suite_timeout(chrome):
    return int(os.environ.get('VP_SUITE_TIMEOUT', '900' if chrome else '300'))


# jsc suites in the D-section list that take longer than its 120 s: they get _suite_timeout(False) instead.
_SLOW_JSC = {'test-paper-sheet-reader.js'}


def _run_jsc_suite(t):
    """A .test.js suite under jsc: deterministic, so never retried; still in its own process group
    with a timeout, and its output kept for the ledger."""
    r = gatelib.run_suite([JSC, t], cwd=ROOT, timeout=_suite_timeout(False))
    _save_suite_output(os.path.relpath(t, ROOT), r)
    return r


def ok(label, good, detail='', why=''):
    """detail is shown either way. why explains a FAILURE and is shown only then,
    because an explanation of what went wrong printed next to a tick reads as if
    something did go wrong."""
    global passed, failed, checked_things
    checked_things += 1
    labels_seen.append(label)
    if good:
        passed += 1
        print('  %sok%s   %s %s%s%s' % (GRN, OFF, label.ljust(52), DIM, detail, OFF))
    else:
        msg = ' '.join(x for x in (detail, why) if x)
        failed += 1
        failures.append(label + ('  ' + msg if msg else ''))
        print('  %sFAIL%s %s %s' % (RED, OFF, label.ljust(52), msg))


def note(label, detail=''):
    """Something looked at but NOT judged. Counts as neither a pass nor a fail.

    A check that cannot decide must not answer "ok". The stale-session check only
    judges between four and ten in the morning, and at 10:04 it reported ok on a
    session that was still sitting there open. That is the exact false pass this
    tool exists to prevent, produced by the tool itself.
    """
    print('  %snote%s %s %s%s%s' % (YEL, OFF, label.ljust(52), DIM, detail, OFF))


def head(title):
    print('\n%s── %s ──%s' % (YEL, title, OFF))


class _Follow308(urllib.request.HTTPRedirectHandler):
    """Python 3.9's urllib does not follow a 308, and Cloudflare Pages answers
    every .html URL with one. Without this, every page checked by its real
    filename came back as an empty body and read as broken when it was fine."""
    def http_error_308(self, req, fp, code, msg, headers):
        return self.http_error_301(req, fp, 301, msg, headers)


_opener = urllib.request.build_opener(_Follow308)


def get(url, timeout=20, headers=None):
    """Body and status, following redirects. Never trust the status alone.

    headers was missing until 5 Sep, and the RLS check below built an apikey
    header and handed it to a function that had nowhere to put it. Every request
    went out unauthenticated, came back 401, and the check read that as "no rows
    leaked". Seven tables were reported safe by a probe that never asked."""
    h = {'User-Agent': BROWSER_UA}
    if headers:
        h.update(headers)
    req = urllib.request.Request(url, headers=h)
    try:
        with _opener.open(req, timeout=timeout) as r:
            return r.status, r.read().decode('utf-8', 'replace'), r.geturl()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode('utf-8', 'replace'), url
    except Exception as e:
        return 0, str(e), url


def get_typed(url, timeout=20):
    """Status, body and the Content-Type the server sent (get() drops the headers, and the homepage
    fallback is told apart from a script by its Content-Type first: gatelib.looks_like_homepage)."""
    req = urllib.request.Request(url, headers={'User-Agent': BROWSER_UA})
    try:
        with _opener.open(req, timeout=timeout) as r:
            return r.status, r.read().decode('utf-8', 'replace'), r.headers.get('Content-Type', '')
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode('utf-8', 'replace'), e.headers.get('Content-Type', '')
    except Exception as e:
        return 0, str(e), ''


def post(url, body=None, headers=None, timeout=20, method='POST'):
    data = json.dumps(body or {}).encode()
    h = {'content-type': 'application/json', 'User-Agent': BROWSER_UA}
    h.update(headers or {})
    req = urllib.request.Request(url, data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode('utf-8', 'replace')
    except Exception as e:
        return 0, str(e)


def preflight(api, path, origin):
    """What origin does the Worker hand back to a browser standing at `origin`?

    The User-Agent matters: Cloudflare turns away urllib's default one with a 403
    before the Worker ever sees the request, and the header then comes back empty.
    That looked exactly like a CORS fault and was not one.
    """
    req = urllib.request.Request(api + path, method='OPTIONS')
    req.add_header('Origin', origin)
    req.add_header('Access-Control-Request-Method', 'POST')
    req.add_header('Access-Control-Request-Headers', 'content-type')
    req.add_header('User-Agent', BROWSER_UA)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.headers.get('Access-Control-Allow-Origin')
    except urllib.error.HTTPError as e:
        if e.code == 403 and not e.headers.get('Access-Control-Allow-Origin'):
            return 'BLOCKED-AT-THE-EDGE'      # not a CORS answer at all, say so
        return e.headers.get('Access-Control-Allow-Origin')
    except Exception as e:
        return 'UNREACHABLE: %s' % e


def is_real_page(body):
    """A page that exists, rather than the catch-all HTML served for one that
    does not. The tell is that the fallback is always the site's index."""
    return len(body) > 500 and '<html' in body.lower()


# ===========================================================================
#  A. BEFORE YOU PUSH.  Run in the working copy, no network needed.
# ===========================================================================

def unexport(src):
    """A Worker is an ES module and jsc -e / new Function are not. `export default`
    has always been rewritten here; the room server (9 Sep) adds `export class
    VenueRoom` (Cloudflare needs the Durable Object class exported by name) and a
    named export list. All three become plain script; nothing else changes."""
    src = re.sub(r'^export default', 'var _d =', src, flags=re.M)
    src = re.sub(r'^export\s+(?=(async\s+)?(class|function|const|let|var)\b)', '', src, flags=re.M)
    src = re.sub(r'^export\s*\{[^}]*\}\s*;?', '', src, flags=re.M)
    return src

def js_blocks(path):
    """Only the things a browser will actually run as script.

    <script type="application/ld+json"> is search-engine data, not code, and
    parsing it as JavaScript reports a syntax error on a perfectly good page.
    """
    src = io.open(path, encoding='utf-8').read()
    if path.endswith('.js'):
        # `export default` is valid in a Worker module and not in new Function.
        return [unexport(src)]
    out = []
    for tag, body in re.findall(r'(<script(?![^>]*\bsrc=)[^>]*>)(.*?)</script>', src, re.S):
        t = re.search(r'type\s*=\s*["\']([^"\']+)', tag)
        if t and not re.match(r'(text/javascript|module|application/javascript)$', t.group(1).strip()):
            continue                      # json-ld, templates, anything not code
        out.append(body)
    return out


# A PRIVATE SCRATCH FILE PER RUN, NOT A FIXED NAME IN /tmp.
#
# This handed JavaScript to jsc through /tmp/_rc.js, a fixed path, and every
# script in the repo went through the same one. Two of these running at once
# overwrite each other between the write and the read: run A writes vic.html's
# script, run B replaces it with wa.html's, and run A reports a syntax error
# against vic.html quoting code that is not in it. That is exactly what it did on
# 10 Sep 2026, naming four innocent state pages and blaming a fragment reading
# "Cloudflare", while the same files parsed perfectly on the next run.
#
# Two runs at once is not exotic. prove-checks.py RUNS this tool, over and over,
# and the release notes tell you to run prove-checks before a release that
# matters, so anybody doing that alongside the gate gets nonsense.
#
# AND THE FAILURE IS NOT ALWAYS NOISY, WHICH IS THE REAL PROBLEM. Reverse the
# order and run A writes a BROKEN script, run B overwrites it with a valid one,
# and run A reads the valid one and says OK. A gate that can pass code that does
# not parse is the one thing this whole tool exists to prevent.
_SCRATCH = tempfile.mkdtemp(prefix='release-check-')
atexit.register(lambda: shutil.rmtree(_SCRATCH, ignore_errors=True))


def parses(js):
    f = os.path.join(_SCRATCH, 'parse.js')
    io.open(f, 'w', encoding='utf-8').write(js)
    r = subprocess.run([JSC, '-e',
        'try{ new Function(readFile(%s)); print("OK"); }catch(e){ print("ERR "+e); }' % json.dumps(f)],
        capture_output=True, text=True)
    return ('OK' in r.stdout), r.stdout.strip()


def short(path):
    """A path you can actually go and open, not a bare filename."""
    for base, name in ((ROOT, ''), (PARTYPLAY_LOCAL, '~/partyplay/')):
        if path.startswith(base):
            return name + os.path.relpath(path, base)
    return path


def copy_text(path):
    """What a person actually reads: the markup and the strings that get written
    into it, with every comment removed.

    House rules are about COPY. An em dash inside a code comment explaining a
    past bug breaks no rule, and flagging it buries the one that does. The
    comment scanner lives in check-defs.py because it took three attempts to get
    right, and there should be exactly one of it.
    """
    src = io.open(path, encoding='utf-8').read()
    src = re.sub(r'<!--.*?-->', '', src, flags=re.S)
    if _scanner:
        try:
            return _scanner(src)
        except Exception:
            pass
    return re.sub(r'/\*.*?\*/', '', src, flags=re.S)


_JS_LIT = re.compile(r'"((?:[^"\\\n]|\\.)*)"|\'((?:[^\'\\\n]|\\.)*)\'|`((?:[^`\\]|\\.)*)`', re.S)


def js_prose(path):
    """The sentences inside a .js file: its string literals, comments already
    stripped, and only the ones that read like prose.

    A literal with no space in it is a route, a key, a class name or an id, and
    "/host/members/roster" is not a house-rule breach. Requiring a space and
    three letters keeps the scan to things a punter could actually read, which
    is what the rules are about. Checked when it was written: two real breaches,
    no false positives, across every shipped script in both products.
    """
    out = []
    for m in _JS_LIT.finditer(copy_text(path)):
        lit = m.group(1) or m.group(2) or m.group(3) or ''
        if ' ' in lit and re.search(r'[A-Za-z]{3}', lit):
            out.append(lit)
    return '\n'.join(out)


def offer_table_source():
    """The monthly offer rows and WRITTEN_FOR. They lived inside venueplay/nsw.html until 29 Oct 2026,
    when they moved to venueplay/app/vp-offer.js, which the offer page loads (the homepage never shows
    an offer: Dean, 29 Oct 2026)."""
    p = os.path.join(ROOT, 'venueplay', 'app', 'vp-offer.js')
    return io.open(p, encoding='utf-8').read() if os.path.isfile(p) else ''


def _brisbane_day(today):
    """A date, or a datetime read as Brisbane (UTC+10 all year, no daylight saving; a naive one is the Mac's own clock)."""
    import datetime as _dt
    if isinstance(today, _dt.datetime):
        if today.tzinfo is not None:
            today = today.astimezone(_dt.timezone(_dt.timedelta(hours=10)))
        today = today.date()
    return today


def offer_rows_marked_early(src, today):
    """Every vp-offer.js row marked `ended: true` while its code's month is still running (review of row 659, 5 Dec 2026).
    A row has no end-date field, so the end is the last day of the month in its code (OFFER-DEC-2026 runs to 31 Dec 2026),
    read the same way as 'no founding page has outlived its own deadline'. `today` is the gate's brisbane_today(), which on the
    Mac is the Brisbane date; a timezone-aware datetime is read as Brisbane (UTC+10 all year, no daylight saving), so a
    test can stand at 31 Dec 23:59 or 1 Jan 00:00 Brisbane. The month's last day is still the month: marked then is early."""
    import datetime as _dt
    import calendar as _cal
    today = _brisbane_day(today)
    _MON = {m.upper()[:3]: i for i, m in enumerate(_cal.month_name) if m}
    early = []
    for m in re.finditer(r"\bcode:\s*'([A-Z]+-([A-Z]{3})-(20\d\d))'[^}\n]*\bended:\s*true\b", src or ''):
        full, mon, yr = m.groups()
        if mon not in _MON:
            continue
        end = _dt.date(int(yr), _MON[mon], _cal.monthrange(int(yr), _MON[mon])[1])
        if today <= end:
            early.append('%s marked ended, its month runs to %s' % (full, end.isoformat()))
    return early


def offer_codes_marked_ended(src, today):
    """The codes of every vp-offer.js row marked ended on `today` (a Brisbane date, as offer_rows_marked_early reads it):
    `ended: true`, or `endsWithMonth: true` once its code's month is over (row 659 / review M1, 19 Dec 2026: the dec row is
    marked ahead and ends by the date on 1 Jan 2027, so it can ship in December without ending December early; vp-offer.js
    endedAt is the site's side of the same rule). A row so marked is never early, so offer_rows_marked_early ignores it."""
    import datetime as _dt
    import calendar as _cal
    today = _brisbane_day(today)
    _MON = {m.upper()[:3]: i for i, m in enumerate(_cal.month_name) if m}
    out = set(re.findall(r"\bcode:\s*'([A-Z]+-[A-Z]{3}-20\d\d)'[^}\n]*\bended:\s*true\b", src or ''))
    for m in re.finditer(r"\bcode:\s*'([A-Z]+-([A-Z]{3})-(20\d\d))'[^}\n]*\bendsWithMonth:\s*true\b", src or ''):
        full, mon, yr = m.groups()
        if mon in _MON and today > _dt.date(int(yr), _MON[mon], _cal.monthrange(int(yr), _MON[mon])[1]):
            out.add(full)
    return out


def local_checks(which):
    head('A. Every script parses')
    files = []
    if which in ('both', 'venueplay'):
        for d, _, fs in os.walk(os.path.join(ROOT, 'venueplay')):
            if 'emails' in d:
                continue
            # Third-party libraries we serve ourselves (app/vendor/, 1 Nov 2026) are somebody else's
            # minified code: not ours to hold to the house rules or the definition check. They are
            # held instead to the exact bytes copied, by sha256, in tools/pinned-cdn.test.py.
            if os.sep + 'vendor' in d[len(ROOT):]:
                continue
            for f in fs:
                if f.endswith('.html') or (f.endswith('.js') and not f.endswith('.test.js')):
                    files.append(os.path.join(d, f))
        # The Workers too. They were NOT in this sweep, and on 28 Aug a Worker
        # with three junk characters injected before its opening comment went
        # through the pre-push gate untouched, straight to main. The gate had
        # never once parsed the file it was letting past.
        wdir = os.path.join(ROOT, 'venueplay-backend', 'worker')
        if os.path.isdir(wdir):
            for f in sorted(os.listdir(wdir)):
                if f.endswith('.js') and not f.endswith('.test.js'):
                    files.append(os.path.join(wdir, f))
    if which in ('both', 'partyplay'):
        for d in (PARTYPLAY_SITE, os.path.join(PARTYPLAY_SITE, 'lib'),
                  os.path.join(PARTYPLAY_BACK, 'lib'),
                  os.path.join(PARTYPLAY_BACK, 'worker')):
            if not os.path.isdir(d):
                continue
            for f in sorted(os.listdir(d)):
                if f.endswith('.test.js') or f.startswith('DEPLOY-'):
                    continue
                if f.endswith('.html') or f.endswith('.js'):
                    files.append(os.path.join(d, f))

    """AND EVERY FILE SCANNED MUST BE ONE THIS REPO ACTUALLY SHIPS.

    On 7 Sep the gate reported a missing database column and a Worker calling
    eleven functions it never defines. Both were real readings of real files,
    and both were meaningless: venueplay/worker/ held three UNTRACKED leftovers
    from the 18 Aug move to venueplay-backend/. Nothing deploys them, git does
    not know them, and they had drifted a month behind the Workers that do ship.
    The gate spent two of its three failures describing dead code, which is the
    same fault as a test pointed at the wrong checkout: it cannot be right, and
    it hides whatever is actually wrong.

    A file git is not tracking is not a release artefact. Skip it, and SAY SO,
    because a silent skip is how the count stops meaning anything."""
    untracked, asked_git = [], False
    try:
        r = subprocess.run(['git', 'ls-files', '--others', '--exclude-standard'],
                           capture_output=True, text=True, cwd=ROOT)
        asked_git = r.returncode == 0
        if asked_git:
            loose = {os.path.join(ROOT, l.strip()) for l in r.stdout.splitlines() if l.strip()}
            untracked = sorted(f for f in files if os.path.abspath(f) in loose)
            files = [f for f in files if os.path.abspath(f) not in loose]
    except Exception:
        pass
    if not asked_git:
        # NOT A PASS. prove-checks copies the repo without .git, so git cannot
        # answer there and this check has no way to fail. Saying "ok" would be
        # the exact thing this gate exists to stop: a green line for a question
        # nobody asked.
        note('every file checked is one git tracks',
             'SKIPPED, not a git checkout: %d file(s) scanned unfiltered' % len(files))
    else:
        ok('every file checked is one git tracks', not untracked,
           '%d file(s) scanned' % len(files),
           why='not tracked, so not shipped: ' + ', '.join(short(f) for f in untracked[:4]))
    # THE TREE ITSELF IS STILL THERE. 27 Oct 2026: a test inside the gate replaced this checkout with
    # five files; the next gate printed "1 file(s) scanned" on the line above and then ran 350 more
    # checks for 26 minutes, every one of them about a repo that no longer existed. A gate that
    # cannot find the product has nothing left to judge, so it stops here, red, at once.
    floor = 60 if which == 'both' else 20
    ok('the checkout still holds the product (served files found on disk)', len(files) >= floor,
       '%d file(s), floor %d' % (len(files), floor),
       why='only %d served file(s) under venueplay/ and partyplay/; the checkout has collapsed or the gate '
           'is pointed at the wrong folder' % len(files))
    if len(files) < floor:
        print('\n%sSTOP. The checkout has %d served file(s); nothing below could be about the product. '
              'git status and git log first.%s' % (RED, len(files), OFF))
        sys.exit(summary(which, False))

    bad = 0
    for f in files:
        for n, js in enumerate(js_blocks(f)):
            if not js.strip():
                continue
            good, msg = parses(js)
            if not good:
                bad += 1
                ok('%s block %d' % (os.path.relpath(f, ROOT), n), False, msg)
    ok('every script in %d file(s) parses' % len(files), bad == 0,
       '' if bad == 0 else '%d broken' % bad)

    """A WORKER MUST ALSO LOAD, NOT JUST PARSE.

    A stray token pasted above the opening comment, ' QLD/**' instead of '/**',
    parses perfectly: JavaScript reads it as an expression statement. It then
    throws ReferenceError the instant the module is evaluated, and the entire
    Worker is dead, every route, on the first request.

    That got into main and sat there. The parse check said fine, and check-defs
    only looks at things that are CALLED, so a bare identifier sailed past both.
    This runs the module's top level and insists it survives. It is the only
    check here that asks whether the code would actually start.

    Handlers are never invoked: nothing reaches the network or the database. All
    that runs is what a Worker runs at load, which is the declarations."""
    worker_bad = []
    for f in files:
        b = os.path.basename(f)
        if not b.endswith('.js') or 'worker' not in f.replace('\\', '/'):
            continue
        src = io.open(f, encoding='utf-8').read()
        src = unexport(src)
        lf = os.path.join(_SCRATCH, 'load.js')          # per run, see the note on parses()
        io.open(lf, 'w', encoding='utf-8').write(src)
        r = subprocess.run([JSC, '-e',
            'try{ (new Function(readFile(%s)))(); print("OK"); }'
            'catch(e){ print("ERR "+e); }' % json.dumps(lf)], capture_output=True, text=True)
        if 'OK' not in r.stdout:
            worker_bad.append('%s: %s' % (b, r.stdout.strip()[:90]))
    ok('every Worker actually loads, not just parses', not worker_bad,
       why='; '.join(worker_bad[:2]))

    head('A. Every tool parses too, not just the site')
    """THE GATE PARSED THE SITE AND THE WORKERS AND NOTHING ELSE.

    tools/song-popularity.py had been in the repo since 10 Sep 2026 with an
    apostrophe inside a single-quoted string:

        'what_this_is_not': 'Suitability, which is Dean's judgement ...'

    It is a SyntaxError on the first line of the file that Python reads, so the
    tool had never once run since that line was written, and nothing said so. The
    checks in this repo are mostly Python; a checker that cannot start is a check
    that cannot fail, and it reports nothing at all rather than red.

    ast.parse only, no import: importing runs module-level code, and several of
    these tools hit Stripe or Supabase the moment they load."""
    pyfiles, broken = [], []
    for d, dirs, fs in os.walk(ROOT):
        dirs[:] = [x for x in dirs
                   if x not in ('.git', 'node_modules', '__pycache__', '.claude')]
        for f in sorted(fs):
            if not f.endswith('.py'):
                continue
            full = os.path.join(d, f)
            pyfiles.append(full)
            try:
                ast.parse(io.open(full, encoding='utf-8', errors='replace').read())
            except SyntaxError as e:
                broken.append('%s line %s' % (short(full), e.lineno))
    ok('every .py in the repo parses', bool(pyfiles) and not broken,
       '%d tool(s) checked' % len(pyfiles),
       why=('nothing was read at all' if not pyfiles else
            'these cannot run: ' + '; '.join(broken[:4])))

    head('B. Nothing calls a function that does not exist')
    # partyplay/ is the directory Pages deploys, so a tool kept there is served
    # to the public: check-defs.py was downloadable from partyplay.com.au on
    # 7 Sep. Run the backend copy, which ships nowhere.
    checker = os.path.join(ROOT, 'partyplay-backend', 'check-defs.py')
    if not os.path.isfile(checker):
        checker = os.path.join(PARTYPLAY_SITE, 'check-defs.py')
    if not os.path.isfile(checker):
        checker = os.path.join(PARTYPLAY_LOCAL, 'check-defs.py')
    if os.path.isfile(checker):
        # The Worker half of VP-DRAW never runs on its own: it runs as the copy inside venueplay-game.js,
        # which IS checked here, and D30 proves that copy is the module byte for byte. Checked alone it
        # would name every database helper the game Worker gives it.
        args = [a for a in files if (a.endswith('.html') or a.endswith('.js'))
                and not a.replace(os.sep, '/').endswith('venueplay-backend/worker/vp-draw.js')]
        r = subprocess.run([sys.executable, checker] + args,
                           capture_output=True, text=True, cwd=ROOT)
        out = (r.stdout + r.stderr).strip().splitlines()
        ok('definition check across %d file(s)' % len(args), r.returncode == 0,
           out[-1].strip() if out else '')
    else:
        ok('definition checker present', False, 'check-defs.py not found')

    head('C. Unit tests')
    for base in ([PARTYPLAY_SITE, PARTYPLAY_BACK] if which in ('both', 'partyplay') else []):
        for sub in ('', 'lib', 'worker'):
            d = os.path.join(base, sub) if sub else base
            if not os.path.isdir(d):
                continue
            for f in sorted(os.listdir(d)):
                if not f.endswith('.test.js'):
                    continue
                r = _run_jsc_suite(os.path.join(d, f))
                _SUITES_RUN.add(os.path.abspath(os.path.join(d, f)))
                ok(f, passwording.run_passed(r), r.last)
    """A .test.py under tools/ runs the same way a .test.js does. redirect-verdict.test.py is
    the first: it drives redirect_verdict with the answers a broken edge rule would give, which
    a live probe can never produce while the rule is working.

    A CHROME suite (judged by what it imports, see gatelib.uses_chrome) that fails is run ONCE
    MORE after the machine has gone quiet, and only then called red (27 Oct 2026: two deploys in
    a row were refused by one Chrome layout reading each, both green minutes earlier, both taken
    with other agents' suites on the same Mac). Every retry is written to tools/flake-log.jsonl
    with the load at the time, and the summary prints a one-line FLAKES tally. A suite that fails
    twice is red, exactly as before. Nothing under jsc is ever retried."""
    # tools/staging/*.test.py too (13 Nov 2026, INBOX 357B): the test-database scripts' offline suites live in their own folder.
    # venueplay-backend/tools/*.test.py too (5 Dec 2026, A5 full check R2/R3): check-data-payers.test.py (1 Dec, the
    # data gate's third payer) sat there, offline and pinned in suite-counts and gate-labels, and nothing here ran it,
    # so the gate said "left unrun" and "label missing". A suite there named in RUN_BY_HAND (the live purge test beside
    # it) is still never run: the excuse is the decision. tools/ keeps its rule (every suite there runs, excuse or not).
    _vbt = os.path.join(ROOT, 'venueplay-backend', 'tools')
    for _rel in ([os.path.join('tools', f) for f in sorted(os.listdir(os.path.join(ROOT, 'tools')))]
                 + [os.path.join('tools', 'staging', f) for f in sorted(os.listdir(os.path.join(ROOT, 'tools', 'staging')))]
                 + [os.path.join('venueplay-backend', 'tools', f)
                    for f in (sorted(os.listdir(_vbt)) if os.path.isdir(_vbt) else [])]):
        f = os.path.basename(_rel)
        if not f.endswith('.test.py'):
            continue
        if _rel.startswith('venueplay-backend') and f in RUN_BY_HAND:
            continue
        p = os.path.join(ROOT, _rel)
        chrome = gatelib.uses_chrome(p)
        if chrome and SKIP_CHROME:
            _CHROME_SKIPPED.add(os.path.abspath(p))
            note(f, 'SKIPPED by --skip-chrome: a targeted prove run, never a release gate')
            continue
        if chrome and f in _CHROME_COVERED:
            _CHROME_SKIPPED.add(os.path.abspath(p))
            note(f, 'judged on vp-tests-1 under the signed gate record for this tree (tools/gate-server.py)')
            continue
        if chrome:
            _CHROME_WATCHED[0] += 1

        def _passed(r):
            return passwording.run_passed(r)
        r, flake = gatelib.run_suite_with_retry(
            [sys.executable, p], f, _passed, cwd=ROOT, timeout=_suite_timeout(chrome), chrome=chrome,
            say=lambda s: print('  %s%s%s' % (DIM, s, OFF)))
        _save_suite_output(_rel, r)
        if r.leaked:
            _LEAKED.append((f, len(r.leaked)))
        _SUITES_RUN.add(os.path.abspath(p))
        # Say WHICH check failed, whole. "24 of 26 checks passed" with the reason cut off at
        # "FAIL the phone is i" was all three blocked releases on 20 Oct 2026 had to go on.
        ok(f, _passed(r),
           '%s  (%.0fs%s)' % (r.last, r.seconds, ', passed on retry' if flake and flake['outcome'] == 'passed on retry' else ''),
           why=('| ' + ' | '.join(r.fails[:3])) if r.fails else '')

    # COUNTED, NOT TRUSTED: every Chrome suite ran in a process group of its own, and any headless
    # Chrome still in that group when the suite had ended was a leak. gatelib killed it; this
    # says so, red, because a suite that leaks is the suite that made the next one time out.
    ok('no suite left a headless Chrome behind', not _LEAKED,
       '%d Chrome suite(s) watched by process group' % _CHROME_WATCHED[0],
       why='killed after: ' + ', '.join('%s (%d)' % x for x in _LEAKED[:4]))

    # A SUITE MAY NOT PUSH (27 Oct 2026). Every suite above ran with tools/git-shim/git first on its
    # PATH and GIT_DIR scrubbed (gatelib.suite_env). A push, fetch, pull, clone or ls-remote aimed at
    # anything that is not a path on this disk was refused and written down; this reads the record.
    # gate-record.test.py, run by the pre-push hook inside git push, inherited GIT_DIR, re-initialised
    # this checkout's gitdir as its "throwaway" repo, and its commit "three" went out in the push.
    attempts = gatelib.git_shim_attempts()
    ok('no suite tried to push, fetch, pull or clone anywhere but a local path', not attempts,
       'every suite ran behind tools/git-shim/git with GIT_DIR scrubbed',
       why='; '.join(a[:160] for a in attempts[:3]))

    """SUITES READ THE PAGE ROBUSTLY (4 Nov 2026). The 4 Nov gate went red on four Chrome suites, none for a
    product fault: a lobby code read while the TV still painted "------", json.loads() around a rig answer
    that was a thrown exception (so the one line saying WHY was lost), and a Help button pinned to "its next
    sibling says Account" the day Help moved on purpose. gatelib.HYGIENE_RULES names each shape by its text;
    tools/browser-rig/waits.py holds the robust forms (<rig>.json, until_text, settled, reveal, header_control).
    A file another branch is editing this week may be grandfathered for ONE shape until a DATE
    (gatelib.HYGIENE_GRANDFATHER); past the date the line is red and says which file and what to change."""
    hyg = gatelib.suite_hygiene(os.path.join(ROOT, 'tools'))
    ok('every suite reads the page robustly: rig answers parsed by the rig, lobby codes past the placeholder, headers by meaning not by neighbour',
       not hyg['bad'], '%d suite files read%s' % (hyg['files'], ('; grandfathered until a date: %d line(s) in %s' % (len(hyg['grandfathered']), ', '.join(sorted(set(g.split(':')[0] for g in hyg['grandfathered']))))) if hyg['grandfathered'] else ''),
       why='; '.join(hyg['bad'][:3]))

    for f in ['check-tv-watchdog.py', 'check-venue-scoping.py']:
        p = os.path.join(ROOT, 'venueplay-backend', 'tools', f)
        if which in ('both', 'venueplay') and os.path.isfile(p):
            r = subprocess.run([sys.executable, p], capture_output=True, text=True,
                               cwd=os.path.join(ROOT, 'venueplay-backend'))
            ok(f, r.returncode == 0 and 'All good' in r.stdout,
               (r.stdout.strip().splitlines() or [''])[-1])

    """AND EVERY LINK ON THOSE PAGES GOES SOMEWHERE.

    The pages are checked. What is ON them was not, and the cold outreach is
    about to send venue owners to them, where a dead link is the entire first
    impression. check-links.py resolves our own links against the repo rather
    than following them, because Pages answers a missing path with the homepage
    and a 200, so following them would call every broken one healthy."""
    lp = os.path.join(ROOT, 'tools', 'check-links.py')
    if os.path.isfile(lp):
        r = subprocess.run([sys.executable, lp,
                            which if which in ('venueplay', 'partyplay') else 'both'],
                           capture_output=True, text=True, cwd=ROOT)
        out = [l for l in (r.stdout + r.stderr).strip().splitlines() if l.strip()]
        summary = next((l.strip() for l in out if 'link(s) followed' in l), '')
        broken = [l for l in out if 'BROKEN' in l]
        ok('every link on our own pages goes somewhere', r.returncode == 0,
           re.sub(r'\033\[[0-9;]*m', '', summary),
           why='; '.join(re.sub(r'\033\[[0-9;]*m', '', b).strip() for b in broken[:3]))

    """THE VENUEPLAY MARK IS DRAWN ONCE (31 Oct 2026, ahead of a new logo).

    The pink triangle beside "VenuePlay" sits inline in 29 pages, each copy marked data-vp-mark, and
    tools/sync-brand-mark.py writes it there from venueplay/brand/vp-mark.svg. A copy edited by hand,
    or a brand file changed without --write, is the old fault again: one copy fixed, the rest left."""
    sp = os.path.join(ROOT, 'tools', 'sync-brand-mark.py')
    if which in ('both', 'venueplay') and os.path.isfile(sp):
        r = subprocess.run([sys.executable, sp], capture_output=True, text=True, cwd=ROOT)
        out = [l.strip() for l in (r.stdout + r.stderr).strip().splitlines() if l.strip()]
        ok('every copy of the VenuePlay mark matches venueplay/brand/vp-mark.svg', r.returncode == 0,
           out[-1] if out else 'no output',
           why='; '.join(l for l in out if l.startswith(('DIFFERS', 'NO ', 'UNKNOWN', 'the "')))[:400])

    # The trivia pack suite used to be run by name here, because the loop above
    # only knew about the OTHER working copy and would never have found it. The
    # loop reads the repo now, so it picks the suite up like every other one and
    # running it again by name only printed it twice.

    # WHICH SUITES THIS GATE ACTUALLY RAN. Recorded as they run, never re-derived,
    # because a second list of the suites is a second thing to keep in step.
    # every_suite_is_run() below reads this.
    """VenuePlay's own suites, wherever they sit.

    one-game.test.js used to be named here on its own, so the musical draw suite
    written after the live night would have sat in the repo passing nothing. Sweep
    the game folders instead: a suite that is added is a suite that runs.

    They are run from ROOT because each one reads the page or the library it is
    about, rather than a copy of it, and resolves those paths from here."""
    vp_suites = []
    # EVERY .test.js under venueplay/ and venueplay-backend/, not two named folders.
    # This swept venueplay/app and venueplay-backend/worker only, so a suite written
    # beside the page it tests ran nowhere: on 10 Sep 2026 a new suite for
    # venueplay/signage.html sat at venueplay/ level and was silently never run. A
    # test that does not run is the same as no test, except that nobody knows.
    # touring-backend joined this on 18 Sep 2026. Its suite passed 36 of 36 and had never
    # been run by anything, because the sweep named two folders and it is in a third. It
    # also prints "36 of 36 checks passed" rather than "ALL n CHECKS PASSED", so even once
    # swept it would have read as a failure until suite_passed learned both shapes.
    for base in (os.path.join(ROOT, 'venueplay'),
                 os.path.join(ROOT, 'venueplay-backend'),
                 os.path.join(ROOT, 'touring-backend')):
        for d, _, fs in os.walk(base):
            if os.sep + 'node_modules' in d or os.sep + '.git' in d:
                continue
            for f in sorted(fs):
                if f.endswith('.test.js'):
                    vp_suites.append(os.path.join(d, f))
    vp_suites = sorted(set(vp_suites))
    for t in vp_suites:
        r = _run_jsc_suite(t)
        _SUITES_RUN.add(os.path.abspath(t))
        ok(os.path.basename(t), passwording.run_passed(r), r.last)

    every_suite_is_run()
    every_page_loads_what_it_calls()

    head('C. Nothing internal sits in a directory the world can download')
    """A DEPLOY DIRECTORY IS A PUBLIC DIRECTORY. Everything under venueplay/ and
    partyplay/ is uploaded to Cloudflare Pages and served to anyone who asks for
    it by name, whether or not a page links to it.

    check-exposure.py has been saying so for days, but it asks the LIVE site, so
    it can only speak after the push, and the pre-push gate does not run it. On
    11 Sep 2026 it found twenty-seven: twenty-four .test.js suites under
    venueplay/app/ served from venueplay.com.au, partyplay/check-defs.py (already
    copied to the backend a week earlier and never deleted from the deploy
    directory), and partyplay/lib/pp-trivia-pack.test.js, which printed the path
    /Users/dean.tindale to the world.

    None of them could break a venue's night, which is exactly why they sat there:
    nothing that fails loudly was failing. So this asks the question BEFORE the
    push instead, off the same rule check-exposure uses, imported rather than
    copied so the two definitions cannot drift apart.

    It walks the directory on disk rather than asking git what is tracked, for two
    reasons. prove-checks.py copies the repo WITHOUT .git, so a git-based version
    of this check would have found nothing tracked there, reported "0 files" and
    gone green in the one harness whose whole job is to prove it can go red. And
    an untracked script sitting in the deploy directory is one `git add .` from
    being served anyway: on 11 Sep there were eighteen old migrations and a
    grant-admin-access.py in there, none of them tracked, all of them one command
    from the public. They now live in venueplay-backend/tools/.

    The root .gitignore refuses to stage a .py, .sql, .sh or .test.js under either
    deploy directory, so this check and git say no to the same thing."""
    never = None
    try:
        _spec = importlib.util.spec_from_file_location(
            '_exposure', os.path.join(ROOT, 'tools', 'check-exposure.py'))
        _mod = importlib.util.module_from_spec(_spec)
        _spec.loader.exec_module(_mod)
        never = _mod.NEVER
    except Exception as e:
        ok('the rule for what must never ship could be read', False,
           why='check-exposure.py would not import: %s' % e)
    if never is not None:
        # The rule has to be able to say no. If this probe stops working the rule has
        # been widened into one that flags nothing, and every tick below is empty.
        probe = (bool(never.search('app/x.test.js')) and bool(never.search('tools/a.py'))
                 and not never.search('app/index.html'))
        ok('the rule can tell an internal file from a page', probe,
           'probe verified' if probe else 'THE RULE FLAGS NOTHING')
        for site in (['venueplay'] if which in ('both', 'venueplay') else []) + \
                    (['partyplay'] if which in ('both', 'partyplay') else []):
            base = os.path.join(ROOT, site)
            walked, bad = 0, []
            for d, dirs, fs in os.walk(base):
                dirs[:] = [x for x in dirs if x not in ('node_modules', '__pycache__')]
                for f in fs:
                    walked += 1
                    rel = os.path.relpath(os.path.join(d, f), ROOT)
                    if never.search(rel):
                        bad.append(rel)
            # walked == 0 means the directory moved and this check read nothing at
            # all, which must never be reported as a pass. Rule 3 of this tool.
            ok('%s/ holds nothing internal' % site, probe and walked > 0 and not bad,
               '%d file(s) walked' % walked,
               why=(('the directory is empty or gone' if not walked else
                     'anyone can download these: ' + ', '.join(sorted(bad)[:6])
                     + ('' if len(bad) <= 6 else ' and %d more' % (len(bad) - 6)))))

    head('D. No test reads code from outside the repo')
    """A TEST POINTED AT THE WRONG FILE CANNOT FAIL, and it is worse than no test,
    because the green line says it did the job.

    This has now happened twice. vp-follow.test.js read from /tmp/vp-work, a
    scratch directory that no longer existed. partyplay-api.test.js read the
    Worker from /Users/dean.tindale/partyplay, a copy of the project that stopped
    being the one we ship: on 3 Sep it was 6.5 KB and 148 lines behind, and the
    suite reported ALL 63 CHECKS PASSED against a Worker nobody deploys.

    Both were only found by reading the test, never by running it. So: no suite
    may name an absolute path outside this repo. A path inside it is allowed,
    since that is still the code we ship."""
    strays = []
    for d, _, fs in os.walk(ROOT):
        if '/.git' in d or 'node_modules' in d:
            continue
        for f in fs:
            if not f.endswith('.test.js'):
                continue
            full = os.path.join(d, f)
            src = io.open(full, encoding='utf-8', errors='replace').read()
            for m in re.finditer(r'["\'](/(?:Users|tmp|var|private)/[^"\']{4,})["\']', src):
                path = m.group(1)
                if path.startswith(ROOT + os.sep) or path == ROOT:
                    continue
                strays.append('%s -> %s' % (short(full), path))
    ok('every test reads the code this repo ships', not strays,
       why='; '.join(strays[:3]))

    head('D. One answer per question, everywhere it is asked')
    """THE SAME FUNCTION, COPIED INTO TWENTY FILES, DRIFTS.

    Dean, 31 Aug, on a rule fixed in one place a month earlier: "I asked you to
    fix this a month ago and you only fixed it in one place." This is the check
    for that, on the handful of functions where a difference is dangerous rather
    than merely untidy.

    esc() is what stands between text a venue typed and the screen, and it was
    ELEVEN DIFFERENT FUNCTIONS across 23 files. Fifteen of them left quotes
    alone.

    CORRECTION, same day: the first pass here reported no attribute
    interpolations in those files. That was wrong, and wrong because the
    detector was: its pattern could not cross the JavaScript string quote that
    always sits between an attribute quote and the value, so
    data-title="'+esc(s.title)+'" did not match. There were four such sites, in
    musical/host.html and billing.html. None was exploitable, but for a weaker
    reason than "there are none": every one carried an id or a song title of
    ours, never text a venue or a player typed. Venue names went into element
    text, not attributes. One new attribute in either file would have changed
    that with nothing to notice it.

    cryptoInt() is the unbiased draw behind every raffle and members draw, in 11
    files. One copy quietly losing its rejection loop is a biased draw, and that
    is a licence matter, not a bug.

    tvSend() is called from repaint paths and ch.send throws once the socket is
    gone. tv.html caught that; the other three screens did not, so the same dead
    socket left bingo's wall alone and blacked out musical, trivia and raffle.

    NOT drawQR: signage prints a wider quiet zone on purpose, and see-a-night
    draws a fake one for the marketing page. Different jobs, same name."""
    # tvStatus joined the list on 16 Sep 2026. It is the same twelve lines in all five
    # screens, and the reason it has to stay that way is that the fault it fixes was
    # exactly this: five screens each deciding for themselves when to show the
    # Reconnecting pill, and all five getting it wrong in two different directions.
    # vpVenueKey, vpVenuePostcode and vpVenueMatch joined on 5 Nov 2026 (INBOX 62, 81): "is this the same
    # venue?" is asked by the no-card start's licensed list and later (item 62) the coaster round.
    # The source is venueplay-backend/worker/vp-venue-match.js; each Worker carries a copy.
    # vpTeamTally joined on 18 Nov 2026 (Jobs row 266): the monthly report's Top teams and the TV's Team of the month
    # must name the same team. Source venueplay-backend/worker/vp-team-tally.js; each Worker carries a copy.
    # tvGot joined on 30 Nov 2026 (Jobs row 277): the TV's "got it" for a host step. One screen answering
    # differently from the others is a console that says "The TV isn't responding" about a working wall.
    SAME = ['esc', 'cryptoInt', 'tvSend', 'tvStatus', 'tvGot', 'vpVenueKey', 'vpVenuePostcode', 'vpVenueMatch', 'vpTeamTally']
    def fnbody(src, name):
        m = re.search(r'\n\s*function\s+' + name + r'\s*\(', src)
        if not m:
            return None
        i = src.index('{', m.end() - 1)
        d = 0
        for j in range(i, len(src)):
            if src[j] == '{':
                d += 1
            elif src[j] == '}':
                d -= 1
                if d == 0:
                    return src[m.start():j + 1]
        return None

    def flatten(t):
        t = re.sub(r'/\*.*?\*/', '', t, flags=re.S)
        t = re.sub(r'//[^\n]*', '', t)
        return re.sub(r'\s+', ' ', t).strip()

    for name in SAME:
        seen = {}
        for f in files:
            if not (f.endswith('.html') or f.endswith('.js')):
                continue
            b = fnbody(io.open(f, encoding='utf-8', errors='replace').read(), name)
            if b:
                seen.setdefault(flatten(b), []).append(short(f))
        if not seen:
            continue
        biggest = max(seen.values(), key=len)
        odd = [f for v in seen.values() if v is not biggest for f in v]
        ok('%s() is the same in all %d file(s)' % (name, sum(len(v) for v in seen.values())),
           len(seen) == 1, '%d file(s)' % sum(len(v) for v in seen.values()),
           why='%d version(s); the odd ones out: %s' % (len(seen), ', '.join(odd[:4])))

    """THE TAB ICON IS ONE SET, the one venueplay/index.html links (3 Nov 2026).

    Dean: "The favicon is a different size on the join game screen than the account screen or the
    setting screen." 23 pages linked one 1024px /logos/venueplay_appicon_rebuilt.png, a different
    image with different padding, while the website linked the built set (tools/build-favicons.py);
    two pages had no icon at all and one had half the set. Every served page now carries the
    index.html block word for word, and a page that drifts, or a new page with no icon, is red here.

    ONE exception, named so it stays a decision: HQ's apple-touch-icon is its Home Screen
    (app-install) icon, kept with hq.webmanifest on the 1024px file until Dean says otherwise.
    Email templates (email/, emails/) are not pages a browser tab opens and are not held to it."""
    if which in ('both', 'venueplay'):
        def icon_links(src):
            src = re.sub(r'<!--.*?-->', '', src, flags=re.S)
            out = []
            for tag in re.findall(r'<link\b[^>]*>', src, flags=re.I):
                rel = re.search(r'\brel\s*=\s*["\']?([^"\'>]+)', tag, flags=re.I)
                if rel and 'icon' in rel.group(1).lower().split():
                    out.append(('icon', re.sub(r'\s+', ' ', tag.strip())))
                elif rel and rel.group(1).lower().split() and \
                        any(t in ('apple-touch-icon', 'apple-touch-icon-precomposed', 'mask-icon')
                            for t in rel.group(1).lower().split()):
                    out.append(('apple', re.sub(r'\s+', ' ', tag.strip())))
            return sorted(out)
        ICON_EXEMPT = {'venueplay/app/hq.html': {'apple'}}
        vp = os.path.join(ROOT, 'venueplay')
        want = icon_links(io.open(os.path.join(vp, 'index.html'), encoding='utf-8').read())
        pages, odd = 0, []
        for f in files:
            rel_f = os.path.relpath(f, ROOT).replace(os.sep, '/')
            if not (rel_f.startswith('venueplay/') and f.endswith('.html')) or \
                    rel_f.startswith(('venueplay/email/', 'venueplay/emails/')):
                continue
            pages += 1
            skip = ICON_EXEMPT.get(rel_f, set())
            got = [x for x in icon_links(io.open(f, encoding='utf-8', errors='replace').read())
                   if x[0] not in skip]
            if got != [x for x in want if x[0] not in skip]:
                odd.append(rel_f[len('venueplay/'):] + (' (no icon)' if not got else ''))
        ok('every venueplay page links the same tab icon set as index.html',
           bool(want) and any(k == 'icon' for k, _ in want) and pages >= 20 and not odd,
           '%d page(s), %d icon link(s) each' % (pages, len(want)),
           why=('index.html links no icon' if not want else
                '%d page(s) differ: %s' % (len(odd), ', '.join(odd[:5]))))

        # THE TAB ICON IS THE TRIANGLE ALONE (11 Dec 2026). Dean saw a pink ring round the play
        # triangle in the browser tab. Brand rule: under 32 px use the icon, the triangle alone.
        # favicon.svg / .ico / -32 / -48 are the CURRENT kit icon layout (logo-kit-1nov/vector/
        # venueplay-icon-pink.svg, its path copied exactly) on the mark E dark rounded square, built by
        # venue-enrich/builds/favicon-triangle-11dec/make_favicon.py. The old solid-triangle icons in
        # logo-kit-1nov/before/app-icon are RETIRED (logo.md) and must not come back.
        # icon-192, apple-touch and icon-512 stay mark E (ring).
        KIT_ICON_D = 'M-364.97 443.61C-364.97 463.92 -354.05 482.66 -336.39 492.67'   # the kit icon path, start
        RETIRED_D = 'M266.42 -216.09C266.42 -203.09'                                  # before/app-icon triangle
        fav = io.open(os.path.join(vp, 'favicon.svg'), encoding='utf-8').read()
        ring = '<circle' in fav or 'stroke' in fav
        ok('the tab icon (favicon.svg) is the triangle alone, no ring',
           not ring and fav.count('fill="#FF1F8E"') == 1 and KIT_ICON_D in fav and RETIRED_D not in fav,
           'has a ring' if ring else ('retired before/app-icon triangle' if RETIRED_D in fav else
                                     ('kit icon path' if KIT_ICON_D in fav else 'not the kit icon path')),
           why='the ring is for home-screen sizes; under 32 px the brand uses the kit icon layout, the triangle alone')
        # THE TAB PICKS ONLY TRIANGLE FILES (11 Dec 2026, Dean on HQ: "Why is there a circle"). A hi-DPI
        # browser picks the biggest rel=icon, so icon-192 (the ring) won the tab. rel=icon is exactly the four
        # triangle files on one cache key; the ring stays only in apple-touch and web manifests.
        TAB_SET = ['/favicon-32.png?v=f6', '/favicon-48.png?v=f6', '/favicon.ico?v=f6', '/favicon.svg?v=f6']
        hrefs = sorted(re.search(r'href\s*=\s*["\']([^"\']+)', t).group(1) for k, t in want if k == 'icon'
                       and re.search(r'href\s*=\s*["\']([^"\']+)', t))
        ok('the tab icon links are exactly the four triangle files on ?v=f6 (no icon-192 ring)',
           hrefs == TAB_SET, ', '.join(hrefs),
           why='a tab can pick any rel=icon; a ring file in the set puts the ring back in the tab')
        # THE RASTER TAB FILES ARE THE TRIANGLE ALONE TOO (18 Dec 2026, Jobs row 823, Dean: "I thought we
        # fixed all of that"). The check above reads only favicon.svg; Safari, Windows and Google take the
        # .ico / -32 / -48 files, and nothing looked inside them. Every non-SVG file a tab link names (each
        # .ico frame too) is measured: the ring puts ~50% pink in the 0.6-0.8 radius band, the triangle ~5%.
        rasters = [h.split('?')[0].lstrip('/') for h in hrefs if not h.split('?')[0].endswith('.svg')]
        ringed, looked = [], 0
        try:
            try:
                from PIL import Image as _Img
            except ImportError:
                # release.py starts this gate with PYTHONNOUSERSITE, and Pillow lives in the user site
                # (same reason as the pg8000 child below): put the user site back for this one import.
                import site as _site
                _us = _site.getusersitepackages()
                if _us and _us not in sys.path:
                    sys.path.append(_us)
                from PIL import Image as _Img
            for name in rasters:
                p = os.path.join(vp, name)
                if not os.path.isfile(p):
                    ringed.append(name + ' (missing)')
                    continue
                im = _Img.open(p)
                frames = ([im.ico.getimage(s) for s in sorted(im.info.get('sizes') or [im.size])]
                          if name.endswith('.ico') else [im])
                for fr in frames:
                    fr = fr.convert('RGBA')
                    w, h = fr.size
                    c, band, pink = (w - 1) / 2.0, 0, 0
                    for y in range(h):
                        for x in range(w):
                            d = ((x - c) ** 2 + (y - c) ** 2) ** 0.5 / (w / 2.0)
                            if 0.6 <= d < 0.8:
                                band += 1
                                r, g, b, a = fr.getpixel((x, y))
                                pink += a > 128 and r > 180 and g < 120 and b > 80
                    looked += 1
                    if not band or pink / float(band) >= 0.2:
                        ringed.append('%s %dpx' % (name, w))
            why_r = '%d raster(s) carry the ring: %s' % (len(ringed), ', '.join(ringed[:4]))
        except ImportError:
            ringed, why_r = ['Pillow missing'], 'needs Pillow: python3 -m pip install --user pillow'
        ok('the raster tab icons (ico, 32, 48) are the triangle alone, no ring',
           len(rasters) >= 3 and looked >= 5 and not ringed,
           '%d file(s), %d frame(s) measured' % (len(rasters), looked), why=why_r)

    """HOW LONG AN UNSTARTED PARTYPLAY CODE KEEPS, written once.

    lib/pp-licence.js owns UNUSED_EXPIRY_DAYS and expires codes by it. The Worker
    wrote "365 * 86400e3" twice by hand instead, in the nudge that chases unused
    codes and in the admin figures. Change the library to 180 and the code would
    have died at 180 while the Worker still chased at 365: the warning email fires
    six months after the thing it warns about, and the people owed a warning get
    none. Nothing would have gone red. Found 12 Sep 2026.

    The number is only allowed to appear in the library. Anywhere else has to ask."""
    lib_p = os.path.join(PARTYPLAY_BACK, 'lib', 'pp-licence.js')
    wsrc_p2 = os.path.join(PARTYPLAY_BACK, 'worker', 'SOURCE-do-not-paste-partyplay-api.js')
    if os.path.isfile(lib_p) and os.path.isfile(wsrc_p2):
        lib = io.open(lib_p, encoding='utf-8').read()
        m = re.search(r'var\s+UNUSED_EXPIRY_DAYS\s*=\s*(\d+)', lib)
        ok('the unused-code expiry is declared in the licence library',
           bool(m), m.group(1) + ' days' if m else 'UNUSED_EXPIRY_DAYS is not in pp-licence.js',
           why='nothing owns the number, so every copy of it is a guess')
        if m:
            days = m.group(1)
            w = io.open(wsrc_p2, encoding='utf-8').read()
            w = re.sub(r'/\*.*?\*/', '', w, flags=re.S)      # a comment may say 365
            w = re.sub(r'//[^\n]*', '', w)
            hard = re.findall(r'(?<![\d.])' + days + r'\s*\*\s*86400', w)
            ok('the Worker asks the library for it rather than writing it again',
               not hard, '%d hardcoded copy(ies)' % len(hard),
               why='the Worker would keep chasing at %s days after the library changed' % days)
            ok('and the Worker can actually reach the constant',
               'PPLicence.UNUSED_EXPIRY_DAYS' in w,
               'PPLicence.UNUSED_EXPIRY_DAYS' if 'PPLicence.UNUSED_EXPIRY_DAYS' in w else 'never asked for',
               why='a check that only forbids the literal passes a Worker that lost the rule entirely')

    """THE FIFTY PLAYER CAP: ENFORCED ONCE, PROMISED ONCE, AND THEY HAVE TO AGREE.

    The cap is a DATABASE TRIGGER. terms.html states it as a contractual promise. The licence
    library exports it. The Worker turns the trigger's error into words a guest can read. Four
    places, one number, and nothing tied them together.

    The sharp end was the Worker, which matched the trigger's message with /50 players/i. Raise
    the cap and the trigger says "capped at 60 players", that stops matching, and a guest gets a
    raw constraint error at the exact moment the party fills up. It now matches "capped at" and
    prints PPLicence.PLAYER_CAP.

    What is left is the promise. If the trigger and terms.html disagree, one of them is a lie to
    a customer, so this reads all three and requires the same number. Found 12 Sep 2026."""
    sql_p = os.path.join(PARTYPLAY_BACK, 'supabase', 'partyplay-01-core.sql')
    lib_p2 = os.path.join(PARTYPLAY_BACK, 'lib', 'pp-licence.js')
    terms_p = os.path.join(PARTYPLAY_SITE, 'terms.html')
    if all(os.path.isfile(x) for x in (sql_p, lib_p2, terms_p)):
        sql = io.open(sql_p, encoding='utf-8').read()
        m_sql = re.search(r"capped at (\d+) players", sql)
        m_lib = re.search(r"PLAYER_CAP:\s*(\d+)", io.open(lib_p2, encoding='utf-8').read())
        m_trm = re.search(r"capped at\s*<strong>\s*(\d+) players", io.open(terms_p, encoding='utf-8').read())
        ok('the player cap is enforced by a database trigger',
           bool(m_sql), (m_sql.group(1) + ' players') if m_sql else 'no cap found in partyplay-01-core.sql',
           why='without the trigger nothing stops a 200 person party on a 50 player licence')
        ok('and the licence library states the same number',
           bool(m_sql and m_lib and m_sql.group(1) == m_lib.group(1)),
           'trigger %s, library %s' % (m_sql and m_sql.group(1), m_lib and m_lib.group(1)))
        ok('and the Terms promise the same number',
           bool(m_sql and m_trm and m_sql.group(1) == m_trm.group(1)),
           'trigger %s, terms %s' % (m_sql and m_sql.group(1), m_trm and m_trm.group(1)),
           why='a cap in the Terms that is not the cap enforced is a promise we are not keeping')
        wsrc3 = io.open(os.path.join(PARTYPLAY_BACK, 'worker',
                                     'SOURCE-do-not-paste-partyplay-api.js'), encoding='utf-8').read()
        # STRIP THE COMMENTS FIRST. The note beside the fix QUOTES the old pattern to explain
        # what was wrong with it, so the first version of this check failed on the very code
        # that fixed it. Third time in one day a comment tripped one of my own scans, which is
        # why the repo's other detectors all strip first.
        wcode3 = re.sub(r'/\*.*?\*/', '', wsrc3, flags=re.S)
        wcode3 = re.sub(r'(^|[^:])//[^\n]*', r'\1', wcode3)
        ok('the "party is full" message is not matched on the NUMBER',
           '/50 players/i' not in wcode3 and re.search(r"/capped at/i", wcode3) is not None,
           why='matching the figure means raising the cap hands a guest a raw constraint error')

    """HOW MANY ADVERTISING IMAGES A VENUE MAY HAVE, WRITTEN TWICE.

    The Worker trims the list to its cap and saves without complaint, and billing.html decides
    for itself when to stop offering "Add slide". Until 17 Sep 2026 both said 12, separately,
    so raising one would have let a venue add slides the Worker quietly threw away and the
    television would never play. Nothing would have looked broken: the page says Saved, the
    slide is on screen until you reload, and then it is gone.

    Same shape as the fifty player cap above and the album keep window below. One number, two
    files, nothing tying them together. Raised to 20 on Dean's word the same day."""
    wbill_p = os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js')
    bill_p = os.path.join(ROOT, 'venueplay', 'app', 'billing.html')
    if os.path.isfile(wbill_p) and os.path.isfile(bill_p):
        wb = io.open(wbill_p, encoding='utf-8').read()
        bp = io.open(bill_p, encoding='utf-8').read()
        # Strip comments first: the note beside each one names the other one's number.
        wbc = re.sub(r'/\*.*?\*/', ' ', wb, flags=re.S)
        bpc = re.sub(r'/\*.*?\*/', ' ', bp, flags=re.S)
        bpc = re.sub(r'(^|[^:])//[^\n]*', r'\1', bpc)
        m_w = re.search(r'VPB_MAX_SLIDES\s*=\s*(\d+)', wbc)
        m_b = re.search(r'VP_MAX_SLIDES\s*=\s*(\d+)', bpc)
        ok('the advertising image cap is a named number in the Worker', bool(m_w),
           (m_w.group(1) + ' images') if m_w else 'VPB_MAX_SLIDES is gone',
           why='a bare 12 in a slice() is a number nobody can find when it needs changing')
        ok('and the billing page offers exactly that many',
           bool(m_w and m_b and m_w.group(1) == m_b.group(1)),
           'Worker %s, page %s' % (m_w and m_w.group(1), m_b and m_b.group(1)),
           why='the page would let a venue add slides the Worker throws away, and the '
               'television would never play them')
        # THE BIGGEST IMAGE THE WORKER TAKES, AND WHAT THE PAGE SENDS.
        #
        # The page gated on 8MB and the Worker refused over 5MB. Most images are shrunk on
        # the way, which is why the page was generous, but resizeAdImage passes an animated
        # GIF through UNTOUCHED, and also returns the original when the shrink fails or comes
        # out bigger. So a 7MB GIF was uploaded in full over pub wifi and refused at the far
        # end, quoting a smaller number than the page had just quoted. Found 18 Sep 2026.
        m_wi = re.search(r'VPB_MAX_IMAGE_BYTES\s*=\s*(\d+)\s*\*\s*1024\s*\*\s*1024', wbc)
        m_bi = re.search(r'VP_MAX_IMAGE_BYTES\s*=\s*(\d+)\s*\*\s*1024\s*\*\s*1024', bpc)
        ok('the image size limit is a named number in the Worker', bool(m_wi),
           (m_wi.group(1) + 'MB') if m_wi else 'VPB_MAX_IMAGE_BYTES is gone',
           why='it was written three times: this check, the bucket file_size_limit, and the '
               'page, and the page had a different number')
        ok('and the billing page knows the same limit',
           bool(m_wi and m_bi and m_wi.group(1) == m_bi.group(1)),
           'Worker %sMB, page %sMB' % (m_wi and m_wi.group(1), m_bi and m_bi.group(1)))
        ok('and the page checks what it is about to SEND, not what was picked',
           re.search(r'dataUrlBytes\(\s*data\s*\)\s*>\s*VP_MAX_IMAGE_BYTES', bpc) is not None,
           why='an animated GIF is never shrunk, so gating on the picked file lets a bigger '
               'one through and the venue finds out after the upload')

        # AND THE WORKER MUST SAY NO, not trim in silence.
        ok('a venue over the cap is told, not quietly trimmed',
           re.search(r'b\.slides\.length\s*>\s*VPB_MAX_SLIDES', wbc) is not None,
           why='slicing to the cap and answering Saved loses images with nothing on screen '
               'to say which ones went')

    """WHAT THE PRIVACY PAGE PROMISES ABOUT A FINISHED PARTY, SOMETHING HAS TO DO.

    privacy.html makes three promises, not one: the album goes 30 days after the party, the
    nickname goes when the album does, and guest emails go with everything else. Only the
    first was kept. pp_players and pp_album_requests both hold guest EMAIL ADDRESSES and
    nothing had ever deleted either, so a party from a year ago still had its guests'
    addresses in the database while the page said otherwise. 114 passing checks did not
    notice, because they all tested the photos.

    This is the same shape as the fifty player cap: a promise in a customer-facing document
    and an enforcement somewhere else, with nothing tying them together. Found 12 Sep 2026."""
    priv_p = os.path.join(PARTYPLAY_SITE, 'privacy.html')
    wsrc4_p = os.path.join(PARTYPLAY_BACK, 'worker', 'SOURCE-do-not-paste-partyplay-api.js')
    if os.path.isfile(priv_p) and os.path.isfile(wsrc4_p):
        priv = io.open(priv_p, encoding='utf-8').read()
        w4 = io.open(wsrc4_p, encoding='utf-8').read()
        w4c = re.sub(r'/\*.*?\*/', '', w4, flags=re.S)
        w4c = re.sub(r'(^|[^:])//[^\n]*', r'\1', w4c)
        m_days = re.search(r'ALBUM_KEEP_DAYS\s*=\s*(\d+)', w4c)
        ok('the album keep window is written once, in the Worker',
           bool(m_days), (m_days.group(1) + ' days') if m_days else 'ALBUM_KEEP_DAYS is gone')
        if m_days:
            ok('and the privacy page promises the same number of days',
               re.search(r'\b' + m_days.group(1) + r'\s*days\b', priv) is not None,
               'code keeps %s days' % m_days.group(1),
               why='a retention period on the page that is not the one enforced is a promise we do not keep')
        # The page names three things. The sweep has to touch all three.
        #
        # THIS USED TO ASK WHETHER THE WORDS pp_players AND DELETE BOTH APPEARED SOMEWHERE
        # IN THE FILE. They do, in unrelated places: line 1414 is the admin "clear players"
        # button a host presses by hand, which is exactly the delete the comment beside the
        # sweep says is NOT the one that keeps the promise. So all three checks were green
        # before the sweep existed and would stay green if it were deleted tomorrow. A check
        # that cannot fail for the fault it names is not a check. Found 17 Sep 2026 while
        # trying to break it on purpose and finding there was nothing to break.
        #
        # Now it looks inside runPhotoSweep only, and wants a DELETE actually aimed at that
        # table in the same statement.
        m_fn = re.search(r'async function runPhotoSweep\(env\)\s*\{(.*?)\n\}', w4c, re.S)
        sweep = m_fn.group(1) if m_fn else ''
        ok('the retention sweep is still in the Worker', bool(m_fn),
           why='runPhotoSweep is where all three privacy promises are kept')
        for label, table in (('the album', 'pp_photos'),
                             ("the guests' nicknames", 'pp_players'),
                             ("the guests' email addresses", 'pp_album_requests')):
            hit = re.search(r"'" + table + r"\?[^']*'[^;]{0,200}method:\s*'DELETE'", sweep, re.S)
            ok('%s are actually deleted, not just promised' % label,
               hit is not None, table,
               why='privacy.html says this goes 30 days after the party, and only a DELETE '
                   'inside runPhotoSweep keeps that promise')
        # Same fault as above: this searched the whole file, and pp_players?licence_id=eq.
        # appears in four unrelated places. Scoped to the sweep, it now asks the question it
        # is named for: does the sweep clear a WHOLE PARTY, or one row somebody named.
        """THE SIZE A BROWSER WILL SEND AND THE SIZE THE WORKER WILL TAKE.

        Written twice each, and nothing tied them together. Whichever way they drift it is
        bad, but one way is much worse: if the browser allows more than the Worker takes, a
        guest records a clip at a party, waits through the whole upload on party wifi, and
        gets a 413 at the end. The other way round they simply cannot send something the
        Worker would have accepted, and nobody ever finds out why.

        Same shape as the venue slides cap and the fifty player cap. Added 18 Sep 2026; both
        pairs agreed."""
        for label, libname, wconst in (('photo', 'pp-photo.js', 'PHOTO_MAX_BYTES'),
                                       ('video', 'pp-video.js', 'VIDEO_MAX_BYTES')):
            lp = os.path.join(PARTYPLAY_BACK, 'lib', libname)
            if not os.path.isfile(lp):
                continue
            lt = re.sub(r'/\*.*?\*/', ' ', io.open(lp, encoding='utf-8').read(), flags=re.S)
            m_lib = re.search(r'HARD_LIMIT\s*=\s*(\d+)\s*\*\s*1024\s*\*\s*1024', lt)
            m_w = re.search(wconst + r'\s*=\s*(\d+)\s*\*\s*1024\s*\*\s*1024', w4c)
            ok('the %s size limit is the same in the browser and the Worker' % label,
               bool(m_lib and m_w and m_lib.group(1) == m_w.group(1)),
               'browser %sMB, Worker %sMB' % (m_lib and m_lib.group(1), m_w and m_w.group(1)),
               why='if the browser sends more than the Worker takes, a guest waits through '
                   'the whole upload on party wifi and gets a 413 at the end of it')

        """AND NOTHING GOES INTO THE ALBUM WITHOUT A DATE IT LEAVES.

        runPhotoSweep finds photo rows by delete_after. A row written without one is never
        found, so it lives for ever, and privacy.html says it went thirty days after the
        party. There is no error and nothing to see: the album just quietly keeps things.

        Three inserts today and all three set it. The point is the fourth one, written by
        somebody adding an upload path six months from now. Privacy by construction rather
        than by remembering. Added 18 Sep 2026."""
        inserts = []
        for m in re.finditer(r"sb\(env, 'pp_photos'\s*,\s*\{", w4c):
            chunk = w4c[m.start():m.start() + 700]
            cut = chunk.find('});')
            inserts.append('delete_after' in (chunk[:cut + 3] if cut > 0 else chunk))
        ok('nothing is written to the album without a date it goes',
           bool(inserts) and all(inserts),
           '%d insert(s), %d set delete_after' % (len(inserts), sum(1 for x in inserts if x)),
           why='a photo row with no delete_after is never found by the sweep, so it lives '
               'for ever while privacy.html says it went thirty days after the party')

        ok("the sweep removes guest rows, not only picture rows",
           re.search(r"pp_players\?licence_id=eq\.", sweep) is not None and
           re.search(r"pp_album_requests\?licence_id=eq\.", sweep) is not None,
           why='both of those tables hold guest email addresses')

    head('Every PartyPlay game has a name a person would say out loud')
    """THE HOST'S CONSOLE AND THE TELEVISION SHOWED THE DATABASE'S WORD FOR IT.

    The names lived only in host.html's TYPES, which draws the "Add a game" tiles, so the
    BUILD page looked perfect. run.html, the screen a host actually runs the night from, had
    none of them and fell back to pp_games.format. A host mid-party read "headstails",
    "truths", "draw" and "bingo90" off their own console, and run.html sends the same string
    to the TELEVISION when a game starts, so the slug went up in front of the room.

    Nothing was broken in the usual sense. Every game ran. Found 12 Sep 2026 by running a
    party, not by reading the code.

    They are in lib/pp-games.js now. This checks both pages ask it, and that every format the
    product can store has an entry, because one that does not falls straight back to its slug."""
    gl = os.path.join(PARTYPLAY_SITE, 'lib', 'pp-games.js')
    hh = os.path.join(PARTYPLAY_SITE, 'host.html')
    rh = os.path.join(PARTYPLAY_SITE, 'run.html')
    if all(os.path.isfile(x) for x in (gl, hh, rh)):
        glib = io.open(gl, encoding='utf-8').read()
        host = io.open(hh, encoding='utf-8').read()
        run = io.open(rh, encoding='utf-8').read()
        named = set(re.findall(r"\n    ([a-z0-9]+):\s*\{\s*name:", glib))
        ok('the game names live in lib/pp-games.js', len(named) >= 10, '%d game(s)' % len(named))
        for page, src, label in ((hh, host, 'host.html'), (rh, run, 'run.html')):
            ok('%s loads the shared names' % label,
               '/lib/pp-games.js' in src,
               why='without it PPGames is undefined and the page falls back to the slug')
        # PRESENCE on BOTH lines of the card. Absence alone is not enough and I proved that
        # twice in one evening: a mutation that fed the slug through a variable instead of
        # esc(g.format) satisfied "the old pattern is gone" and prove-checks called it BLIND.
        # So name what must be TRUE: the heading asks PPGames, and so does the line under it.
        head_named = 'esc(PPGames.name(g.format,g.title))' in run
        sub_named = re.search(r"var kind = PPGames\.name\(g\.format\);", run) is not None
        no_raw = re.search(r"esc\(g\.format\)", run) is None
        ok('run.html names a game rather than printing its format',
           head_named and sub_named and no_raw,
           'heading=%s subtitle=%s no-raw-slug=%s' % (head_named, sub_named, no_raw),
           why="a host mid-party should not be reading 'headstails' off their own console")
        # PRESENCE, not absence. The first version of this only checked that the OLD
        # expression was gone, so a mutation that put the slug back a DIFFERENT way sailed
        # through and prove-checks called it BLIND. Assert what has to be true: the string
        # handed to the television is the one PPGames produced.
        tv_named = re.search(r'var _n=PPGames\.name\(g\.format,g\.title\);', run) is not None
        tv_uses = re.search(r'send\(\{t:"big",text:_n,', run) is not None
        ok('and the TELEVISION gets the name too, not the slug',
           tv_named and tv_uses,
           'named=%s used=%s' % (tv_named, tv_uses),
           why='this is the half the whole room sees')
        ok('host.html takes its names from the same place, so they cannot drift',
           'name:PPGames.name(' in host and re.search(r'\{ icon:"[^"]*", name:"', host) is None,
           why='two lists of the same names is the next one of these')
        # every format the TYPES table knows must have a name in the shared map
        types = set(re.findall(r"\n    ([a-z0-9]+):\s*\{\s*icon:PPGames", host))
        missing = sorted(types - named)
        ok('every format the product offers has a name',
           not missing, ', '.join(missing) if missing else '%d format(s)' % len(types),
           why='a format with no entry falls back to its slug, on the console and on the TV')

    head('D. Nothing shares a corner of the venue TV')
    """A TV is the one surface a whole room looks at, and its corners are crowded.

    On 5 Sep a venue called The Mini Bar had a screen reading "Join now UZRHJU bar".
    Three things were pinned bottom-left: the fullscreen button at bottom:2.4cqw,
    the join panel carrying the QR and the code at bottom:2cqw, and the venue name
    at bottom:16px. cqw is 1% of the stage width, so on a 1920 TV the name sat
    clear beneath the panel, and at 800px wide 2cqw IS 16px and the panel landed
    on top of it. The name's z-index was ten times the panel's, so it drew across
    the QR with its tail hanging out the side.

    Mixing cqw and px in one corner is the fault, not the exact numbers: the two
    move at different rates, so they are only ever correct at one screen width."""
    corners = []
    def _stretched(src, at):
        # A RULE PINNED ON BOTH SIDES IS STRETCHED, NOT IN A CORNER. What's on's poster
        # (.wb-pic, 11 Nov 2026) sets left, right, top and bottom inside its own feature
        # panel: it fills a box and owns no corner of the stage, yet its "top ... left"
        # read as a third top-left anchor beside the venue name's 14px. Only the rule's
        # own declarations are read, so the Mini Bar shape (one side each) still counts.
        # The rule's own body: a CSS block, or a style="..." attribute (quotes bound it).
        a = max(src.rfind(c, 0, at) for c in '{"\'')
        ends = [i for i in (src.find(c, at) for c in '}"\'') if i != -1]
        body = src[a + 1:min(ends) if ends else len(src)]
        sides = set(re.findall(r'(?<![-\w])(left|right|top|bottom)\s*:\s*[0-9.]', body))
        return {'left', 'right'} <= sides or {'top', 'bottom'} <= sides
    for rel in ('venueplay/tv.html', 'venueplay/signage.html',
                'venueplay/app/musical/screen.html', 'venueplay/app/trivia/screen.html',
                'venueplay/app/raffle/screen.html', 'venueplay/app/members/screen.html'):
        f = os.path.join(ROOT, rel)
        if not os.path.isfile(f):
            continue
        # COMMENTS STRIPPED FIRST. The first version of this scanned the raw file
        # and its only finding was the comment I had just written ABOUT the bug,
        # which describes bottom:2cqw and left:22px in prose. A check that reads
        # its own documentation as evidence is worse than no check.
        src = copy_text(f)
        # Anything anchored to a corner, with the units it used to get there.
        pinned = {}
        # THE GAP MUST ALLOW A SEMICOLON. The first version used [^;"'], which
        # cannot cross the ; that separates two CSS declarations, so the only
        # thing it ever matched was comment prose where the separator is a comma.
        # It reported my own documentation and stayed silent on the real rule.
        for m in re.finditer(r'(bottom|top)\s*:\s*([0-9.]+)(cqw|px|cqh|%)[^{}]{0,90}?'
                             r'(left|right)\s*:\s*([0-9.]+)(cqw|px|cqh|%)', src):
            if not (m.group(5) == '50' and m.group(6) == '%') and not _stretched(src, m.start()):
                pinned.setdefault((m.group(1), m.group(4)), set()).add((m.group(3), m.group(6)))
        for m in re.finditer(r'(left|right)\s*:\s*([0-9.]+)(cqw|px|cqh|%)[^{}]{0,90}?'
                             r'(bottom|top)\s*:\s*([0-9.]+)(cqw|px|cqh|%)', src):
            if not (m.group(2) == '50' and m.group(3) == '%') and not _stretched(src, m.start()):
                pinned.setdefault((m.group(4), m.group(1)), set()).add((m.group(6), m.group(3)))
        # left:50% with a translate is CENTRING, not a corner anchor. Counting it
        # made the check report a three-way "% and cqw and px" clash the moment I
        # centred the status indicator to get it OUT of a corner.
        for m in re.finditer(r'(left|top)\s*:\s*50%', src):
            pass
        pinned = {k: v for k, v in pinned.items()}
        for corner, unitsets in pinned.items():
            units = set()
            for a, b in unitsets:
                units.add(a); units.add(b)
            if len(units) > 1:
                corners.append('%s: %s-%s mixes %s' %
                               (short(f), corner[0], corner[1], ' and '.join(sorted(units))))
    ok('no corner of a screen mixes cqw and px', not corners,
       why='; '.join(corners[:3]) + '. Two units in one corner are only correct at one width.')

    """A DROPPED CHANNEL MUST NOT BE WRITTEN INTO.

    Every console keeps a boolean saying whether its realtime channel is up, and
    every send is queued instead when it is down. The bingo console said
    "Reconnecting" on screen and never cleared the flag, so it kept calling
    ch.send() into a dead socket: balls, claim resolutions and the winner
    announcement went nowhere and the room simply stopped. Bingo has no game
    Worker behind it - the broadcast IS the game - so it was the one format that
    could lose a whole house with nothing to replay from. Musical had the same
    gap on its players' channel.

    Reading the code will not catch this: the drop branch LOOKS handled because it
    updates the status text. The flag is the part that matters."""
    # THE PHONE AND THE SCREEN ARE ON THIS LIST NOW, and they were the whole point.
    #
    # This scanned five HOST consoles. play.html was not among them, and that is
    # exactly where the bug was found on 10 Sep: the phone did not handle CLOSED at
    # all and never cleared its flag, so it wrote every answer into a dead channel
    # while showing Connected. This check was green throughout. The docstring above
    # even says "musical had the same gap on its PLAYERS' channel" and the players'
    # page was never opened.
    #
    # A hand-maintained list of files to check is the same shape of fault as a
    # hand-maintained list of venues to watch, found earlier the same day.
    consoles = [os.path.join(ROOT, 'venueplay', 'app', x) for x in
                ('index.html', 'musical/host.html', 'trivia/host.html',
                 'raffle/host.html', 'members/host.html')] + \
               [os.path.join(ROOT, 'venueplay', x) for x in ('play.html', 'tv.html')]
    deaf = []
    cbs = 0
    for f in consoles:
        if not os.path.exists(f):
            deaf.append('%s is missing' % short(f)); continue
        body = io.open(f, encoding='utf-8').read()
        # AND A NAMED HANDLER COUNTS. This only matched .subscribe(function(status){,
        # so the moment play.html's callback was pulled out and given a name - which is
        # what made it testable at all - this check would have stopped seeing it and
        # gone quietly green. A checker that only recognises one spelling punishes the
        # refactor that makes code testable.
        for m in re.finditer(r'\.subscribe\(\s*(function\s*\(\s*status\s*\)\s*\{|([A-Za-z_$][\w$]*)\s*\))', body):
            cbs += 1
            named = m.group(2)
            if named:
                d = re.search(r'function\s+' + re.escape(named) + r'\s*\(', body)
                if not d:
                    deaf.append('%s: subscribe(%s) but %s is not defined here' % (short(f), named, named)); continue
                win = body[d.start(): d.start() + 2600]
            else:
                win = body[m.start(): m.start() + 2600]
            win = _no_comments(win)          # prose is not evidence; see _no_comments
            drops = re.findall(r'CHANNEL_ERROR|TIMED_OUT|CLOSED', win)
            if not drops:
                deaf.append('%s: a subscribe with no drop branch' % short(f)); continue
            if 'CLOSED' not in drops:
                deaf.append('%s: the drop branch does not handle CLOSED' % short(f)); continue
            after = win[win.index(drops[0]):][:900]
            if not re.search(r'(subscribed|gsub|tvSubscribed)\s*=\s*false', after):
                deaf.append('%s: drop branch never clears the flag' % short(f))
    ok('a dropped channel is never written into', not deaf and cbs >= 7,
       '%d subscribe callbacks across %d consoles' % (cbs, len(consoles)),
       why='; '.join(deaf[:3]) or 'found only %d callbacks, expected at least 7' % cbs)

    """EVERY UNSIGNED ADMIN BROADCAST MUST BE EXEMPT FROM SIGNING.

    HQ and billing.html broadcast straight onto a venue channel. They cannot sign:
    the venue private key is minted in the host console and never leaves it. So the
    moment a venue is switched to broadcast_enforce, any message type they send
    that is not on vp-sign.js's EXEMPT list is silently dropped.

    That happened. tv_reload was missing from the list, and the day The Mini Bar
    was switched to enforce, "reload all TVs" in HQ quietly did nothing - no error
    anywhere, because being dropped is the correct behaviour for an unsigned
    message. screen_refresh was already exempt, which is what made it look fine."""
    signp = os.path.join(ROOT, 'venueplay', 'app', 'vp-sign.js')
    admin_pages = [os.path.join(ROOT, 'venueplay', 'app', x) for x in
                   ('hq.html', 'billing.html', 'settings.html', 'onboard.html')]
    unexempt = []
    raw_types = set()
    if not os.path.exists(signp):
        unexempt.append('vp-sign.js is missing')
    else:
        sign = io.open(signp, encoding='utf-8').read()
        m = re.search(r'var EXEMPT\s*=\s*\{([^}]*)\}', sign)
        exempt = set(re.findall(r'(\w+)\s*:', m.group(1))) if m else set()
        for f in admin_pages:
            if not os.path.exists(f):
                continue
            body = io.open(f, encoding='utf-8').read()
            for mm in re.finditer(r'\.send\(\s*\{\s*type\s*:\s*["\']broadcast["\']'
                                  r'[^}]*payload\s*:\s*\{\s*t\s*:\s*["\'](\w+)["\']',
                                  body, re.S):
                t = mm.group(1)
                raw_types.add(t)
                if t not in exempt:
                    unexempt.append('%s broadcasts t:"%s" unsigned and it is not EXEMPT'''
                                    % (short(f), t))
    ok('an unsigned admin broadcast is exempt from signing', not unexempt,
       '%d raw type(s): %s' % (len(raw_types), ', '.join(sorted(raw_types)) or 'none'),
       why='; '.join(unexempt[:3]) + '. Any venue on broadcast_enforce drops it, silently.')
    """A CONSOLE THAT SENDS THE TV TO THE ADS MUST BE ABLE TO BRING IT BACK.

    All five consoles tell the TV t:"to_ads" on pagehide, and not one had a
    pageshow or visibilitychange handler. So tabbing away from the console,
    switching apps, or letting the tablet sleep with a lobby open dropped the wall
    to the venue's advertising and left it there until the TV's 90 minute
    host-silence timer gave up. Reported live at The Mini Bar: host panel still
    holding the game, TV showing ads.

    Checked as a pair. Sending to_ads is right; sending it with no way back is the
    fault."""
    consoles = [os.path.join(ROOT, 'venueplay', 'app', x) for x in
                ('index.html', 'musical/host.html', 'trivia/host.html',
                 'raffle/host.html', 'members/host.html')]
    oneway = []
    for f in consoles:
        if not os.path.exists(f):
            oneway.append('%s is missing' % short(f)); continue
        body = io.open(f, encoding='utf-8').read()
        # LOOK FOR THE LISTENER, NOT THE WORD. The first version of this check
        # searched the file for "pageshow", which appears in the comment ABOVE the
        # listener explaining why it is there. Deleting the listener therefore left
        # the check green: it was reading my own prose as evidence of the code.
        sends_to_ads = re.search(r'''t:\s*["']to_ads["']''', body) is not None
        comes_back = (re.search(r'''addEventListener\(\s*["']pageshow["']''', body) or
                      re.search(r'''addEventListener\(\s*["']visibilitychange["']''', body))
        if sends_to_ads and not comes_back:
            oneway.append('%s sends to_ads and never says it is back' % short(f))
        # THE CALL, INSIDE THE HANDLER, not the word anywhere in the file. Every console
        # DEFINES function reassertToTv, so "the word is in the file" was satisfied by the
        # definition, and the audit of 20 Sep 2026 removed the call from reassertOnReturn
        # with the gate green. Follow the listener to the function it names (or its inline
        # body), strip comments, and require the call there.
        if comes_back:
            code = re.sub(r'/\*.*?\*/', '', body, flags=re.S)
            code = re.sub(r'(^|[^:])//[^\n]*', r'\1', code)
            bodies = []
            for m in re.finditer(r'''addEventListener\(\s*["'](?:pageshow|visibilitychange)["']\s*,\s*(\w+|function\s*\([^)]*\)\s*\{)''', code):
                target = m.group(1)
                if target.startswith('function'):
                    j = m.end() - 1
                else:
                    d = re.search(r'function\s+' + re.escape(target) + r'\s*\([^)]*\)\s*\{', code)
                    if not d:
                        continue
                    j = d.end() - 1
                depth, k2 = 0, j
                while k2 < len(code):
                    if code[k2] == '{': depth += 1
                    elif code[k2] == '}':
                        depth -= 1
                        if depth == 0: break
                    k2 += 1
                bodies.append(code[j:k2 + 1])
            if not any(re.search(r'\breassertToTv\s*\(', b) for b in bodies):
                oneway.append('%s listens for the return but replays nothing' % short(f))
    ok('a console can put the game back on the wall', not oneway,
       '%d consoles' % len(consoles),
       why='; '.join(oneway[:3]) + '. The TV drops to ads on pagehide and nothing '
           'restores it until the 90 minute silence timer.')

    """THE PUBLIC KEY MUST NOT WRITE THE TOUR TABLES.

    touring/manage.html used to insert, update and delete shows, experience,
    ticket_milestones and tour_categories straight from the browser under the
    PUBLIC Supabase key, behind a four digit PIN whose SHA-256 was in the page
    source. Ten thousand guesses, and beside the point: the key went out with
    every request whether the PIN was typed or not. The tables are now locked and
    only touring-api may write them.

    Reads are deliberately still direct - the public tour pages read the same
    tables - so this looks for a WRITE, not for any mention of the table."""
    mp = os.path.join(ROOT, 'touring', 'manage.html')
    leaks = []
    if not os.path.exists(mp):
        leaks.append('touring/manage.html is missing')
    else:
        body = io.open(mp, encoding='utf-8').read()
        for m in re.finditer(r'fetch\(\s*`?\$?\{?SUPABASE_URL\}?/rest/v1/'
                             r'(shows|experience|ticket_milestones|tour_categories)'
                             r'[^`\)]*`?\s*,\s*\{([^}]{0,220})', body):
            opts = m.group(2)
            if re.search(r"method\s*:\s*['\"](POST|PATCH|PUT|DELETE)", opts, re.I):
                leaks.append('%s writes %s with the public key' % (short(mp), m.group(1)))
        if 'PIN_HASH' in body:
            leaks.append('%s still carries a PIN hash in its source' % short(mp))
        # 19 Oct 2026. Pictures too: the page uploaded tour card pictures straight into
        # the tour-images bucket with the public key (which only worked because anybody
        # could), and kept every banner base64 INSIDE the show row, which is what made
        # adding a show time out. Both go through touring-api now.
        for m in re.finditer(r'fetch\(\s*`?\$?\{?SUPABASE_URL\}?/storage/v1/object/', body):
            leaks.append('%s uploads to Storage with the public key' % short(mp))
        if 'readAsDataURL' in body:
            leaks.append('%s reads a picture into a data: URL, which is how pictures ended '
                         'up inside the show rows' % short(mp))
    ok('the public key cannot write the tour tables', not leaks,
       why='; '.join(leaks[:3]) + '. Those tables answer 42501 now, so the write '
           'fails anyway - route it through touring-api.')

    """A RELOADED TV MUST GET THE LOBBY BACK.

    A screen announces itself with hello:true and the host replays whatever is on
    air. musical replayed only when the game was already "running", so a TV that
    reloaded while the room was still filling up was never told the format or the
    lobby state: the host could see players joining and the wall showed nothing,
    with no way back short of ending the game. sendState() has always carried
    lobby:, and the console's own resize path has always used both statuses, so
    only the hello path was wrong.

    Checked as "the hello replay covers a lobby", not as an exact string, so
    rewording the condition does not break the check."""
    lobbyless = []
    for f in [os.path.join(ROOT, 'venueplay', 'app', x) for x in
              ('musical/host.html', 'trivia/host.html')]:
        if not os.path.exists(f):
            continue
        body = io.open(f, encoding='utf-8').read()
        i = body.find('m.hello')
        if i < 0:
            lobbyless.append('%s: nothing handles hello' % short(f)); continue
        block = body[i: i + 1600]
        # The wording differs on purpose: musical says lobby || running, trivia says
        # != setup. Both cover a lobby. The fault is gating the replay on "running"
        # ALONE, so check for that rather than for a particular spelling - the first
        # draft of this check looked for the word "lobby" and wrongly failed trivia.
        gates = re.findall(r'G\.status\s*(===|!==)\s*"(\w+)"', block)
        covers_lobby = any(
            (op == '===' and val in ('lobby',)) or (op == '!==' and val == 'setup')
            for op, val in gates)
        if gates and not covers_lobby:
            lobbyless.append('%s: the hello replay only fires for %s'
                             % (short(f), ', '.join(sorted({v for o, v in gates}))))
    ok('a reloaded TV gets the lobby back', not lobbyless,
       why='; '.join(lobbyless[:3]) + '. A screen that reloads mid-lobby is then '
           'stuck and the host cannot recover it without ending the game.')

    """A JOIN MUST NOT REBUILD A HOST CONSOLE.

    renderConsole reaches the panel that holds the host's own controls. In bingo
    that panel carries the "Next prize" dropdown, so a punter scanning in while
    the host was choosing the next pattern silently reset the choice and "Keep
    playing" ran a pattern nobody picked. In trivia it rebuilds the "Next
    question" button with a fresh listener, and in musical the whole song list.
    People join constantly on a busy night, which is why hosts reported taps
    going nowhere."""
    rebuilt = []
    for f in consoles:
        if not os.path.exists(f):
            continue
        body = io.open(f, encoding='utf-8').read()
        i = body.find('m.t==="join"')
        if i < 0:
            continue
        # the handler runs until the next else-if branch
        j = body.find('else if(m.t', i)
        handler = body[i: j if j > i else i + 2600]
        if re.search(r'\brenderConsole\(\)', handler):
            rebuilt.append(short(f))
    ok('a join never rebuilds a host console', not rebuilt,
       '%d consoles' % len(consoles),
       why=', '.join(rebuilt) + ' calls renderConsole() on a join, which replaces the '
           'host\'s own controls mid-tap. Update the counts only.')

    head('D. The song library holds together')
    """5,131 songs and 19 playlists in one JSON file that every musical bingo night
    is dealt from, and nothing checked it. A playlist pointing at a song id that is
    not there deals a blank cell nobody can ever tap, and a song held twice can be
    played twice in one night.

    Cheap to check and impossible to notice by reading: this is data, not code, so
    it parses fine no matter how wrong it is."""
    libp = os.path.join(ROOT, 'venueplay', 'data', 'musical-library.json')
    try:
        lib = json.load(io.open(libp, encoding='utf-8'))
        songs, pls = lib['songs'], lib['playlists']
        ids = set()
        dupe_ids = [s_['id'] for s_ in songs if s_['id'] in ids or ids.add(s_['id'])]
        pairs = {}
        same = []
        for s_ in songs:
            k = (s_['title'].lower(), s_['artist'].lower())
            if k in pairs:
                same.append(s_['title'])
            pairs[k] = 1
        broken = [(p_['name'], i) for p_ in pls for i in p_['songIds'] if i not in ids]
        empty = [p_['name'] for p_ in pls if not p_['songIds']]
        noaudio = [s_['title'] for s_ in songs if not s_.get('previewUrl')]
        dated = sum(1 for s_ in songs if s_.get('year'))
        ok('every playlist points at songs that exist', not broken,
           '%d songs, %d playlists' % (len(songs), len(pls)),
           why='; '.join('%s -> %s' % b for b in broken[:3]))
        ok('no song is held twice', not dupe_ids and not same,
           why='; '.join((dupe_ids + same)[:3]))
        ok('every song has audio', not noaudio, why='; '.join(noaudio[:3]))
        ok('no playlist is empty', not empty, why=', '.join(empty[:3]))
        # A host picking "2000s" gets the 2000s only if the years are actually there.
        ok('songs know what year they are', dated >= int(len(songs) * 0.95),
           '%d of %d dated' % (dated, len(songs)),
           why='only %d%% dated' % (100 * dated // max(1, len(songs))))
        # A pack CALLED a decade holds only that decade. On 8 Sep 2026 "80s Rock" held 122
        # songs from the 70s, 90s and 2000s (Aerosmith 1975, Bon Jovi 2000): a punter who
        # knows their music calls that out across the room. An undated song in a decade
        # pack counts as wrong too, because nobody can say it belongs.
        by_id = {s_['id']: s_ for s_ in songs}
        stray = []
        for p_ in pls:
            m_ = re.search(r'(\d{2})s\b', p_['name'])
            if not m_:
                continue
            d_ = int(m_.group(1))
            d_ = 1900 + d_ if d_ >= 50 else 2000 + d_
            for i in p_['songIds']:
                y_ = by_id.get(i, {}).get('year')
                if not y_ or not (d_ <= int(str(y_)[:4]) < d_ + 10):
                    stray.append('%s: %s (%s)' % (p_['name'], by_id.get(i, {}).get('title', i), y_ or 'undated'))
        ok('every decade pack holds only its decade', not stray,
           '%d decade packs' % sum(1 for p_ in pls if re.search(r'(\d{2})s\b', p_['name'])),
           why='%d stray; ' % len(stray) + '; '.join(stray[:3]))
    except Exception as e:
        ok('the song library parses', False, why=str(e)[:120])

    head('D. A shared script is loaded before it is used')
    """A page that uses PPConfig above the tag that loads it throws a
    ReferenceError and everything after it in that block simply never runs. It is
    silent: the page looks fine, the feature just never happens. partyplay's
    parties counter was dead this way and nobody could have noticed, because it
    hides itself below 25 parties and there are none yet."""
    """THE TABLE IS DERIVED, NOT REMEMBERED.

    It used to be typed out by hand, and it said 'vp-session.js': 'VPSession'. Nothing in this
    repo has ever been called VPSession: the global is VP. So the row covering the most widely
    used shared script in the product, loaded by thirteen pages, could never fail. It was a
    check that could not fail hiding inside a check that could, which is the worst shape of all
    because the surrounding green makes it look covered.

    vp-room.js and pp-licence.js were simply missing from the table, so those were not covered
    either. A hand-kept list of what a file exports drifts from the file the moment somebody
    renames an export, and nothing says so.

    So read it off the files. Whatever each shared script assigns to root/window IS the global,
    by definition, and a rename moves the check with it."""
    GLOBALS = {}
    for root_dir in ('venueplay', 'partyplay'):
        for dirpath, _dirs, names in os.walk(os.path.join(ROOT, root_dir)):
            for n in names:
                if not (n.startswith(('vp-', 'pp-')) and n.endswith('.js')):
                    continue
                try:
                    src = io.open(os.path.join(dirpath, n), encoding='utf-8').read()
                except Exception:
                    continue
                src = re.sub(r'/\*.*?\*/', ' ', src, flags=re.S)
                src = re.sub(r'^\s*//.*$', ' ', src, flags=re.M)
                for m in re.finditer(r'\b(?:root|window|self|globalThis)\s*\.\s*([A-Z][A-Za-z0-9_]*)\s*=', src):
                    GLOBALS.setdefault(n, m.group(1))
    # A file that exports nothing recognisable is not a shared library; say so rather than
    # silently covering nothing. Zero of them would mean the scan above stopped working.
    if not GLOBALS:
        ok('the shared-script table could be built at all', False,
           why='no vp-*.js or pp-*.js assigns a global; this check can no longer see anything')
        return

    late = []
    for f in files:
        if not f.endswith('.html'):
            continue
        src = io.open(f, encoding='utf-8').read()
        loads = {}
        for m in re.finditer(r'<script[^>]*\bsrc="([^"]+)"', src):
            loads.setdefault(m.group(1).split('/')[-1], m.start())
        for tag, body in re.findall(r'(<script(?![^>]*\bsrc=)[^>]*>)(.*?)</script>', src, re.S):
            at = src.index(body)
            # A MENTION IN A COMMENT IS NOT A CALL. Blanked rather than removed, so every
            # offset below still lines up with the real file and "used before loaded" stays
            # true. This never mattered while the table named a global that did not exist;
            # the moment the names were right it produced three false alarms, all of them
            # comments saying which files keep a helper in lockstep by hand.
            code = re.sub(r'/\*.*?\*/', lambda m: ' ' * len(m.group(0)), body, flags=re.S)
            code = re.sub(r'^([ \t]*)//.*$', lambda m: m.group(1) + ' ' * (len(m.group(0)) - len(m.group(1))),
                          code, flags=re.M)
            for lib, g in GLOBALS.items():
                m = re.search(r'(?<![.\w])' + g + r'\s*\.', code)
                if not m:
                    continue
                # NOT LOADED AT ALL is worse than loaded late, and this used to
                # skip it: `if lib not in loads: continue` meant a page calling
                # VPFeedback.ask() while loading nothing passed silently. Found by
                # prove-checks.py, which broke the page that way and watched this
                # stay green.
                if lib not in loads:
                    late.append('%s uses %s but never loads %s' % (short(f), g, lib))
                elif at + m.start() < loads[lib]:
                    late.append('%s uses %s before %s' % (short(f), g, lib))
    ok('every shared script loads before it is used', not late, why='; '.join(late[:3]))

    head('The 90 days the privacy page promises')
    """A PROMISE WITH NO SCHEDULER IS A PROMISE NOBODY KEEPS.

       venueplay.com.au/privacy says a closed venue's player list is deleted within 90
       days. purge-closed-player-data.py does it, and NOTHING RUNS THAT TOOL. That is the
       same shape as the 30-day archive sweep, which sat in the Worker unrun from the day
       it was written until 16 Sep 2026 because nobody had added a Cron Trigger.

       So the gate nags instead. It runs the tool in its read-only mode and goes red the
       moment a venue is overdue, which is the only thing that will make anyone run it.
       It does NOT reimplement the rule: a second copy of "what counts as closed" is
       exactly how the two would drift apart."""
    tool = os.path.join(ROOT, 'venueplay-backend', 'tools', 'purge-closed-player-data.py')
    # PRODUCTION QUESTIONS BELONG IN THE LIVE HALF. This and the retention check below open
    # ~/.gflam-migrate.env and read the live database with the service key; under --local
    # (prove-checks runs the local gate once per mutation) that was some 280 production reads
    # a run, and their answers move with the clock, not the code (audit, 20 Sep 2026). The
    # jsc retention suite stays local as the proof of the tools' logic.
    if LOCAL_ONLY:
        note('a closed venue\'s player data is deleted within 90 days',
             'SKIPPED under --local: reads production; the full gate asks')
    elif not os.path.isfile(tool):
        ok('a closed venue\'s player data is deleted within 90 days', False,
           why='purge-closed-player-data.py is missing entirely')
    else:
        try:
            r = subprocess.run([sys.executable, tool], capture_output=True, text=True, timeout=180)
            out = r.stdout + r.stderr
        except Exception as e:
            out = 'could not run it: %s' % e
        due = [l.strip() for l in out.splitlines() if l.strip().startswith('DUE')]
        soon = [l.strip() for l in out.splitlines() if 'to go' in l]
        # GREEN WHEN THE TOOL CRASHED. This never read the exit code, and its verdict was "no
        # line starts with DUE", which a tool that died saying "STOP: cannot reach the database"
        # satisfies perfectly. The audit of 20 Sep 2026 swapped the tool for one that does
        # exactly that and the gate stayed green. A pass now needs the tool to have exited
        # cleanly AND to have said how many venues it looked at, and a venue it could not date
        # is a failure that names the venue, not a line nobody reads.
        skipped = [l.strip() for l in out.splitlines() if l.strip().startswith('SKIPPED')]
        counted = re.search(r'(\d+) suspended venue\(s\), (\d+) of them closed for good', out)
        rc = getattr(r, 'returncode', 1) if 'could not run it' not in out else 1
        if 'could not run it' in out:
            ok('a closed venue\'s player data is deleted within 90 days', False, why=out[:120])
        elif rc != 0 or not counted:
            ok('a closed venue\'s player data is deleted within 90 days', False,
               detail='the tool did not finish (exit %s)' % rc,
               why='purge-closed-player-data.py said: ' + (out.strip().splitlines() or ['nothing'])[-1][:140])
        elif skipped:
            ok('a closed venue\'s player data is deleted within 90 days', False,
               detail='%d closed venue(s) cannot be dated' % len(skipped),
               why='; '.join(x[:80] for x in skipped[:3]) + '. A venue with no closing date never comes due')
        else:
            nearest = ''
            if soon:
                try:
                    nearest = min(int(re.search(r'(\d+) to go', l).group(1)) for l in soon
                                  if re.search(r'(\d+) to go', l))
                    nearest = 'nearest is %d day(s) away' % nearest
                except Exception:
                    nearest = ''
            ok('a closed venue\'s player data is deleted within 90 days', not due,
               detail=nearest or ('%d venue(s) overdue' % len(due)),
               why=('OVERDUE: ' + '; '.join(x[:70] for x in due[:3])
                    + '. Run venueplay-backend/tools/purge-closed-player-data.py --apply') if due else '')

    head('A hidden element is actually hidden')
    """display:flex BEATS THE hidden ATTRIBUTE, and nothing here could see it.

       The connection badge on all five venue screens is markup-hidden and styled
       display:flex, so it was painted from the first frame reading "Connecting" until
       tvStatus(true) ran. On ?demo=1 the screens never connect on purpose, so it never
       ran, and see-a-night -- the page every cold email points at -- showed a permanent
       CONNECTING badge over a game playing perfectly. Found 16 Sep 2026 by opening the
       page, not by reading it.

       An attribute and a stylesheet disagreeing is invisible to every other check in this
       file, because each half is correct on its own."""
    import glob as _glob
    """EVERY PAGE, not the five screens it was first written for. signage.html carries the
       same shape on .vlogo and was guarded but unwatched, which is the state tv.html was in
       right up until it shipped a CONNECTING badge to the sales page."""
    clash = []
    _pages = sorted(_glob.glob(os.path.join(ROOT, 'venueplay', '**', '*.html'), recursive=True))
    for f in _pages:
        try:
            src = open(f, encoding='utf-8').read()
        except Exception:
            continue
        for cls in set(re.findall(r'class="([a-z0-9 _-]*)"[^>]*\shidden(?=[\s>])', src)):
            for one in cls.split():
                rule = re.search(r'\.' + re.escape(one) + r'\s*\{([^}]*)\}', src)
                if not rule or 'display:' not in rule.group(1).replace(' ', ''):
                    continue
                guard = re.search(r'\.' + re.escape(one) + r'\[hidden\]\s*\{[^}]*display\s*:\s*none',
                                  src)
                if not guard:
                    clash.append('%s: .%s sets display, so hidden does nothing' % (short(f), one))
    ok('a markup-hidden element is not made visible by its own stylesheet',
       not clash, why='; '.join(clash[:4]),
       detail='%d page(s) checked' % len(_pages))

    head('No function is declared inside an if, where it may never be bound')
    """THE FAULT THIS IS HERE FOR SHIPPED TO A LIVE VENUE AND PASSED ALL 292 CHECKS.

       tvStatus was written inside connectRealtime's first if - the branch that runs only
       while the Supabase library is still loading. A function declaration in a BLOCK is
       bound when the block RUNS, so on any screen where the CDN was quick it was never
       bound, and Tugun Bowls Club's television threw "tvStatus is not a function" out of
       its SUBSCRIBED handler all day. It never said Connected, never recorded which road
       it took, and could no longer mark itself unsubscribed when the channel closed: a
       deaf screen would have gone on claiming it was fine.

       The file PARSED. Every other check here was true. Only screen-check.html, which
       opens the real screen in a frame, could see it.

       It only counts as a fault when the name is called from outside the block too,
       which is the combination that actually breaks."""
    stray = []
    # IT SCANNED VENUEPLAY'S JAVASCRIPT AND NOT PARTYPLAY'S. VenuePlay got .html and .js,
    # PartyPlay got .html only, so all seven of its shared browser libraries and both
    # Workers were outside the net. Nothing was hiding there, checked 18 Sep 2026 by
    # pointing the same detector at all twenty files: zero. But this is the fault that
    # blinded a live venue television for a day while every other check stayed green, and
    # half a net is how it got there in the first place.
    for f in sorted(_glob.glob(os.path.join(ROOT, 'venueplay', '**', '*.html'), recursive=True)
                    + _glob.glob(os.path.join(ROOT, 'venueplay', '**', '*.js'), recursive=True)
                    + _glob.glob(os.path.join(ROOT, 'partyplay', '**', '*.html'), recursive=True)
                    + _glob.glob(os.path.join(ROOT, 'partyplay', '**', '*.js'), recursive=True)
                    + _glob.glob(os.path.join(ROOT, 'partyplay-backend', 'lib', '*.js'))
                    + _glob.glob(os.path.join(ROOT, 'partyplay-backend', 'worker', '*.js'))
                    + _glob.glob(os.path.join(ROOT, 'venueplay-backend', 'worker', '*.js'))
                    + _glob.glob(os.path.join(ROOT, 'touring-backend', '**', '*.js'), recursive=True)):
        if f.endswith('.test.js'):
            continue
        try:
            body = io.open(f, encoding='utf-8').read()
        except Exception:
            continue
        for name, line in _decls_inside_blocks(body):
            stray.append('%s:%d: %s() is declared inside a block' % (short(f), line, name))
    ok('every function is declared where it will actually be bound',
       not stray, why='; '.join(sorted(set(stray))[:4]),
       detail='%d stray' % len(set(stray)) if stray else '')





    head('D. One place decides whether a screen may make a noise')
    """Dean, 12 Sep 2026: "Why are you not checking everywhere this code shit lives at once?"

    Fair. He asked for the demo to be silent, I guarded the win fanfare, he heard it again, I
    found three more vibrate calls in one page, and a proper sweep then found two more in two
    other pages. Five call sites across four files, each with its own try/catch, found one at a
    time as he ran into them. This repo already knows the answer to that and I did not apply
    it: the same answer must exist in ONE place, which is why esc, cryptoInt and tvSend are
    held identical by the checks above.

    So no deployed page calls the vibration API at all. VPCelebrate.buzz does, once, and asks
    whether the page is a demonstration before it fires. A page added next month gets the guard
    without anybody remembering, and if one calls the API directly this goes red naming the
    file and the line."""
    SOUND_HOME = 'venueplay/app/vp-celebrate.js'
    direct = []
    for f in files:
        if not f.endswith(('.html', '.js')):
            continue
        rel = short(f)
        if rel.replace('\\', '/').endswith('vp-celebrate.js'):
            continue                      # the one place that is allowed to
        src = io.open(f, encoding='utf-8').read()
        # Comments explain the rule and are not calls. Strip them before looking.
        body = re.sub(r'/\*.*?\*/', ' ', src, flags=re.S)
        body = re.sub(r'^\s*//.*$', ' ', body, flags=re.M)
        for m in re.finditer(r'navigator\s*\.\s*vibrate\s*\(', body):
            line = body[:m.start()].count('\n') + 1
            direct.append('%s:%d' % (rel, line))
    ok('nothing buzzes a phone except %s' % SOUND_HOME, not direct,
       why='; '.join(direct[:4]))

    """AND THE ONE PLACE ACTUALLY ASKS. A single call site is only an improvement if the guard
    is in front of it; without this the check above would pass a shared helper that buzzes
    unconditionally, which is a worse fault than five guarded copies."""
    home = os.path.join(ROOT, SOUND_HOME)
    guarded = False
    if os.path.isfile(home):
        h = io.open(home, encoding='utf-8').read()
        i = h.find('function buzz(')
        if i >= 0:
            blk = h[i:i + 400]
            guarded = ('isDemoPage()' in blk
                       and blk.index('isDemoPage()') < (blk.index('vibrate') if 'vibrate' in blk else 10 ** 9))
    ok('and it asks whether the page is a demo BEFORE it does', guarded,
       why='the guard must be in front of the call, not after it')

    head('D. No screen can sit on a "loading" line nothing will finish')
    """A pane that says "Reading the meter..." and never stops is indistinguishable from a
    slow request, and there is nothing on the screen to tell you which. HQ's Usage tab did
    exactly that on 12 Sep 2026: the loader was fired from renderBilling alone, so opening
    Usage first waited for ever. Found in a browser, because no check here could see it.

    THE RULE IT ENFORCES. A page that renders a "still loading" branch off S.<name> must have
    a loader for that state reachable from the pane switch, not only from one pane's render.
    goPane is where every pane change goes through, so that is where the ask belongs."""
    spinners = []
    for f in files:
        if not f.endswith('.html'):
            continue
        src = io.open(f, encoding='utf-8').read()
        if 'function goPane(' not in src:
            continue
        gp = src[src.index('function goPane('):]
        gp = gp[:gp.index('\n  }') + 4] if '\n  }' in gp else gp[:2000]
        # Every lazily-loaded state: a render branch that tests S.<name> === undefined.
        for name in sorted(set(re.findall(r'S\.(\w+)\s*===\s*undefined', src))):
            cap = name[0].upper() + name[1:]
            # Which panes read it? Anything inside a render<Pane> function that names S.<name>.
            readers = []
            for rm in re.finditer(r'function render(\w+)\s*\(', src):
                body = src[rm.start():]
                end = body.find('\n  }')
                body = body[:end if end > 0 else 4000]
                if re.search(r'S\.' + name + r'\b', body):
                    readers.append(rm.group(1).lower())
            panes = re.findall(r'data-pane="(\w+)"', src)
            need = [p for p in readers if p in panes]
            if not need:
                continue
            asked = re.findall(r'pane\s*===\s*"(\w+)"', gp)
            asked += re.findall(r'pane\s*===\s*"(\w+)"\s*\|\|\s*pane\s*===\s*"(\w+)"', gp) and []
            for extra in re.finditer(r'pane\s*===\s*"(\w+)"', gp):
                asked.append(extra.group(1))
            missing = [p for p in need if p not in asked]
            if missing:
                spinners.append('%s: %s is shown as loading on %s, but goPane never asks for it there'
                                % (short(f), 'S.' + name, '/'.join(sorted(set(missing)))))
    ok('every loading line has something that will finish it', not spinners,
       why='; '.join(spinners[:3]))

    head('D. Founding pages: the code, the month and the date agree')
    """Each state page carries its founding code, its month in prose, and a
    closing date, in several places. They are edited by hand and they drift. On
    28 Aug a month replacement produced "31 September 2026", a date that does not
    exist, and left "31 August" further down the same page saying something else.
    A venue reads the page and is charged on the code."""
    import calendar as _cal
    MON = ('January|February|March|April|May|June|July|August|September|October|'
           'November|December')
    ABBR = {m[:3].upper(): i + 1 for i, m in enumerate(
        ['January','February','March','April','May','June','July','August',
         'September','October','November','December'])}
    wrong = []
    for f in files:
        b = os.path.basename(f)
        # 25 Sep 2026: one offer page, a month at a time, no state (Dean). The state pages and
        # /last-call are gone; /nsw is the October page and serves /offer-<mon> for later
        # months from its OFFERS table. The code the page shows WITHOUT a month in its address
        # is the October row, and the month written on the page must be that code's month.
        if b != 'nsw.html':
            continue
        src = io.open(f, encoding='utf-8').read()
        # 20 Oct 2026: the words typed into the file are written for the row WRITTEN_FOR names
        # (the campaign being sent now), not always October. /offer-nov served "31 October" to
        # anything that read the HTML without running the script.
        # 29 Oct 2026: the rows and WRITTEN_FOR moved to /app/vp-offer.js. The typed dates are
        # still this file's.
        tsrc = offer_table_source()
        wf = re.search(r"var\s+WRITTEN_FOR\s*=\s*'([a-z]{3})'", tsrc)
        key = wf.group(1) if wf else 'oct'
        row = re.search(key + r":\s*\{\s*code:\s*'([A-Z]+)-([A-Z]{3})-(20\d\d)'", tsrc)
        if not row:
            wrong.append('nsw.html has no %s row in OFFERS' % key)
            continue
        mon3, yr = row.group(2), row.group(3)
        if row.group(1) != 'OFFER':
            wrong.append('nsw.html offers %s-%s-%s, a state code (no state on the offer)' % row.groups())
            continue
        num = ABBR.get(mon3)
        if not num:
            wrong.append('%s: %s is not a month' % (b, mon3))
            continue
        name = _cal.month_name[num]
        last = _cal.monthrange(int(yr), num)[1]
        text = re.sub(r'<script.*?</script>|<style.*?</style>', '', src, flags=re.S)
        text = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', text))
        for m in re.finditer(r'(\d{1,2})?\s*(%s)\b' % MON, text):
            day, said = m.group(1), m.group(2)
            if said != name:
                wrong.append('%s says %s but its code says %s' % (b, said, name)); break
            if day and int(day) != last:
                wrong.append('%s says %s %s, but %s %s has %d days'
                             % (b, day, said, said, yr, last)); break
    ok('every founding page agrees with its own code', not wrong, why='; '.join(wrong[:3]))

    # THE OFFER PAGE'S TYPED DATES ARE THE ROW IT SAYS THEY ARE FOR, AND THAT ROW HAS NOT ENDED.
    # 20 Oct 2026: every /offer-<mon> is one file (nsw.html, by _redirects), and its HTML said
    # "31 October" on /offer-nov while the script showed "30 November". A crawler, a link preview
    # or curl reads the HTML, not the script. The page names the row its words are written for
    # (WRITTEN_FOR); every vpc-date and vpc-day span must say exactly that row's date and day,
    # and the row's month must not have ended, so a page left on last month's words goes red.
    import datetime as _dt2
    import calendar as _cal2
    offer = os.path.join(ROOT, 'venueplay', 'nsw.html')
    if os.path.isfile(offer):
        osrc = io.open(offer, encoding='utf-8').read()
        owrong = []
        tsrc = offer_table_source()     # the rows and WRITTEN_FOR: /app/vp-offer.js since 29 Oct 2026
        wf = re.search(r"var\s+WRITTEN_FOR\s*=\s*'([a-z]{3})'", tsrc)
        orow = wf and re.search(wf.group(1) + r":\s*\{\s*code:\s*'OFFER-([A-Z]{3})-(20\d\d)',\s*"
                                 r"date:\s*'([^']+)',\s*day:\s*'([^']+)'", tsrc)
        if not wf:
            owrong.append('nsw.html does not say which month its typed dates are for (var WRITTEN_FOR)')
        elif not orow:
            owrong.append('nsw.html has no OFFERS row for WRITTEN_FOR %r' % wf.group(1))
        else:
            # 22 Nov 2026: one file serves every /offer-<mon> address with a different row each, so no typed date can be
            # right on all of them (it said 31 January on /offer-nov, whose row says 10 December). The typed words are
            # UNDATED ("the closing date"); the script fills the row's own date. A digit or a month name (any case, or
            # its three-letter short form) in any vpc- span goes red, as does a page with no spans.
            html = re.sub(r'<script.*?</script>|<!--.*?-->', '', osrc, flags=re.S)
            spans = re.findall(r'<span class="vpc-(date|day)"[^>]*>([^<]*)</span>', html)
            if not spans:
                owrong.append('nsw.html has no vpc-date or vpc-day span to check')
            for kind, said in spans:
                if re.search(r'\d|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)', said, re.I) or not said.strip():
                    owrong.append('a vpc-%s span types %r; the typed fallback must be undated (the script fills the date)' % (kind, said.strip()))
                    break
        ok('the offer page types no date of its own (the typed fallback is undated)', not owrong,
           detail=(wf.group(1) if wf else ''), why='; '.join(owrong[:3]))

    head('D. The site says what the product does about bingo and gaming')
    # THE PAPER-BINGO FAQ NAMES EXACTLY THE STATES THE GAME WORKER PUTS ON PAPER. 20 Oct 2026:
    # the homepage still said ACT was paper-only and never mentioned Victoria, five days after
    # the 15 Oct release turned ACT phone tickets ON and Victoria's OFF. The Worker's
    # PAPER_BINGO_STATES is what /join/info acts on, so it is the truth; the FAQ answer that
    # names the paper states (in bold) must name that set, no more and no fewer.
    _STATE_NAMES = {'South Australia': 'SA', 'Victoria': 'VIC', 'Tasmania': 'TAS', 'ACT': 'ACT',
                    'Queensland': 'QLD', 'New South Wales': 'NSW', 'Western Australia': 'WA',
                    'Northern Territory': 'NT'}
    game = os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-game.js')
    home = os.path.join(ROOT, 'venueplay', 'index.html')
    pwrong = []
    if os.path.isfile(game) and os.path.isfile(home):
        gsrc = io.open(game, encoding='utf-8').read()
        gm = re.search(r"^const\s+PAPER_BINGO_STATES\s*=\s*new\s+Set\(\[([^\]]*)\]\)", gsrc, re.M)
        code_set = set(re.findall(r"'([A-Z]+)'", gm.group(1))) if gm else None
        hsrc = re.sub(r'<!--.*?-->', '', io.open(home, encoding='utf-8').read(), flags=re.S)
        qa = re.search(r'<summary>Can players use their phones for bingo tickets in my state\?.*?'
                       r'<div class="a">(.*?)</div></details>', hsrc, re.S)
        if code_set is None:
            pwrong.append('PAPER_BINGO_STATES not found in venueplay-game.js')
        elif not qa:
            pwrong.append('the homepage FAQ "Can players use their phones for bingo tickets" is gone')
        else:
            said = re.findall(r'<b>([^<]+)</b>', qa.group(1))
            faq_set = set(_STATE_NAMES.get(n.strip(), '?' + n.strip()) for n in said)
            if faq_set != code_set:
                pwrong.append('the FAQ puts %s on paper, the Worker puts %s on paper'
                              % (', '.join(sorted(faq_set)) or 'nothing', ', '.join(sorted(code_set))))
    ok('the paper-bingo FAQ names the states the Worker puts on paper', not pwrong,
       why='; '.join(pwrong[:2]))

    # MUSICAL BINGO IS NOT BINGO AND NOT GAMING (Dean, 15 and 20 Oct 2026, every state, QLD
    # included). The homepage FAQ listed it with bingo, raffles and members draws as gaming,
    # and as needing OLGR approval. Scoped to the FAQ answers people read (every
    # <details class="q"> on a public page, and the help desk FAQ): any sentence that names
    # musical bingo next to a gaming word must say it is NOT, or it is a claim the product
    # does not make. terms.html is the lawyer's text and is not an FAQ, so it is not read here.
    gaming_word = re.compile(r'\b(gaming|gambling|game of chance|OLGR|regulator|random number generator|permit)\b', re.I)
    mwrong = []
    faq_answers = []
    for f in sorted(os.listdir(os.path.join(ROOT, 'venueplay'))):
        if f.endswith('.html'):
            p = os.path.join(ROOT, 'venueplay', f)
            t = re.sub(r'<!--.*?-->', '', io.open(p, encoding='utf-8').read(), flags=re.S)
            for m in re.finditer(r'<details class="q">(.*?)</details>', t, re.S):
                faq_answers.append((f, re.sub(r'<[^>]+>', ' ', m.group(1))))
    hf = os.path.join(ROOT, 'venueplay', 'data', 'help-faq.json')
    if os.path.isfile(hf):
        for grp in json.load(io.open(hf, encoding='utf-8')).values():
            if isinstance(grp, dict):
                for it in grp.get('items', []):
                    faq_answers.append(('data/help-faq.json', it.get('q', '') + ' ' + it.get('a', '')))
    for where, txt in faq_answers:
        for sent in re.split(r'(?<=[.?!])\s+', re.sub(r'\s+', ' ', txt)):
            if re.search(r'musical bingo', sent, re.I) and gaming_word.search(sent) \
                    and not re.search(r'\bnot\b|\bno\b', sent, re.I):
                mwrong.append('%s: "%s"' % (where, sent.strip()[:120]))
    ok('no FAQ calls musical bingo gaming', not mwrong, detail='%d FAQ answers' % len(faq_answers),
       why='; '.join(mwrong[:2]))

    """EVERY PAGE THAT JOINS A PLAYER MUST SAY WHICH DEVICE IT IS.

    The Worker de-duplicates a re-join on the `pid` the phone sends. A page that
    posts /join without one mints a NEW metered player row every time, so a
    refresh, or a phone hopped from the venue link into a game room, is billed as
    another person. /play did that for the whole of its life, and the comment
    above the call said the opposite, which is why nothing caught it: the claim
    was checked by eye and believed.

    This is a money check, not a tidiness one."""
    joiners = []
    for f in files:
        if not f.endswith('.html'):
            continue
        # VenuePlay only, deliberately. PartyPlay's /join is not metered and is not
        # per head: a party is one flat price, and its phone keeps its token in
        # storage and reuses it, so a reload does not re-join. The most a second
        # trip through its join form costs is a guest called "Sam 2". Worth tidying
        # one day; it is not this check's fault to raise.
        if '%svenueplay%s' % (os.sep, os.sep) not in f:
            continue
        src = io.open(f, encoding='utf-8').read()
        # Every POST to /join in the file, with the object literal that follows it.
        for m in re.finditer(r'["\']/join["\']\s*,\s*(\{[^}]*\}|[A-Za-z_$][\w$]*)', src):
            arg = m.group(1)
            if arg.startswith('{'):
                if 'pid' not in arg:
                    joiners.append(short(f))
            else:
                # A variable: it has to be built with a pid somewhere in the file.
                if not re.search(r'\b%s\s*=\s*\{[^}]*pid' % re.escape(arg), src):
                    joiners.append(short(f))
    ok('every page that joins a player sends its device id', not joiners,
       why='no pid, so every rejoin mints and bills another player: ' +
           ', '.join(sorted(set(joiners))[:3]))

    """AND NO SCREEN MAY SHOW A SECOND CODE.

    Every game screen carries a setup line telling a host which code to type. It is
    a DIFFERENT code from the player one, and a live musical bingo night had both on
    the wall at once, because the line was only hidden once a session opened. A
    punter who reads the pairing code out lands on a channel with no game on it.

    The rule: whatever decides to hide that line must include the host being seen.
    Checked by reading the decision itself, because the failure looks like nothing
    at all until there are two codes in front of a room."""
    unhidden = []
    for game in ('trivia', 'musical', 'raffle', 'members'):
        f = os.path.join(ROOT, 'venueplay', 'app', game, 'screen.html')
        if not os.path.isfile(f):
            continue
        src = io.open(f, encoding='utf-8').read()
        if 'hostLine' not in src and 'hostline' not in src:
            continue
        # The line that decides, whichever shape that screen uses.
        decides = re.findall(r'(?:setupDone\s*=|hostLine"?\)?\.classList\.toggle\("hidden",)([^;\n]*)', src)
        if not any('hostSeen' in d for d in decides):
            unhidden.append('%s/screen.html' % game)
    ok('no screen leaves a second code up once the host is connected', not unhidden,
       why='the pairing code stays on the wall beside the player code on: ' + ', '.join(unhidden))

    """A COMMENT MAY NOT CLAIM AN EXEMPTION THE CODE DOES NOT GRANT.

    Five files said a message type was exempt from broadcast signing. The list
    in vp-sign.js is screen_refresh, tv_here, hello and rollcall, and none of
    the five named any of those. They all named to_ads or idle, which are the
    "give the wall back" messages, so on a venue with signing enforced every one
    of those pagehide handlers was silently a no-op and the TV sat on a finished
    game until the 90 minute timeout.

    That is the single most common fault in this codebase: a comment read as
    documentation that was never true, or stopped being true. A general check
    for lying comments is not possible. A check for THIS claim is, and it is the
    one that decides whether a pub's screen gets released."""
    signp = os.path.join(ROOT, 'venueplay', 'app', 'vp-sign.js')
    if os.path.isfile(signp):
        src = io.open(signp, encoding='utf-8').read()
        m = re.search(r'var EXEMPT\s*=\s*\{([^}]*)\}', src)
        real = set(re.findall(r'(\w+)\s*:', m.group(1))) if m else set()
        liars = []
        for d, _, fs in os.walk(os.path.join(ROOT, 'venueplay')):
            for f in sorted(fs):
                if not (f.endswith('.html') or f.endswith('.js')):
                    continue
                fp = os.path.join(d, f)
                if fp == signp:
                    continue
                for line in io.open(fp, encoding='utf-8', errors='replace'):
                    for claim in re.findall(r'(\w+)\s+is\s+EXEMPT', line):
                        if claim not in real:
                            liars.append('%s says %s' % (short(fp), claim))
        ok('no file claims an exemption vp-sign does not grant', not liars,
           'the real list is ' + ', '.join(sorted(real)),
           why='; '.join(liars[:3]) + '. Those messages are DROPPED under enforce.')

    """AND TWO MIGRATIONS MAY NOT SHARE A NUMBER.

    partyplay-12 exists twice. Migrations are run by hand, in order, from a
    folder listing, so two files with the same number is two people each
    believing they ran 12. This is cheap to check and impossible to notice."""
    for label, folder in (('VenuePlay', 'venueplay-backend/supabase'),
                          ('PartyPlay', 'partyplay-backend/supabase')):
        d = os.path.join(ROOT, folder)
        if not os.path.isdir(d):
            continue
        nums = {}
        for f in sorted(os.listdir(d)):
            # A letter suffix (12b) is a deliberate sibling of an already-run
            # migration, not a collision: renumbering a migration that has been
            # applied would tell the next person to run it again.
            m = re.match(r'\w+?-(\d+[a-z]?)-', f)
            if m:
                nums.setdefault(m.group(1), []).append(f)
        dupes = ['%s: %s' % (n, ' and '.join(v)) for n, v in sorted(nums.items()) if len(v) > 1]
        ok('%s migrations are numbered once each' % label, not dupes,
           '%d migrations' % len(nums),
           why='; '.join(dupes[:2]))

    head('D. The deploy directory serves no data file nothing reads')
    """THE PRODUCT WAS FREE TO DOWNLOAD FROM THE PRODUCT'S OWN WEBSITE.

    On 11 Sep 2026 venueplay.com.au/data/trivia-library.json answered 200 with
    15 MB of application/json: 37,570 pub trivia questions WITH their answers.
    Behind it sat 55 more copies of the same bank, 75 generated question batches
    and the xlsx source chunks. 182 files, 754 MB, every one of them public,
    and the site loads exactly three: musical-library.json, trivia-count.json
    and music-count.json.

    A player sitting in the pub could have downloaded the answers mid-quiz. A
    competitor could have taken the bank whole. check-live.py had been reporting
    that one file as "not published: still deployed" for days, in a tool nobody
    runs on a schedule, and the earlier exposure rule could not see it because
    .json is legitimately served and three of them genuinely are.

    So the rule is not about the extension. A data file that is deployed must be
    one something actually asks for: a page that fetches it, or a tool or suite
    that reads it by that path. Anything else is dead weight on a public URL.
    """
    dead, walked = [], 0
    for site in (['venueplay'] if which in ('both', 'venueplay') else []) + \
                (['partyplay'] if which in ('both', 'partyplay') else []):
        ddir = os.path.join(ROOT, site, 'data')
        if not os.path.isdir(ddir):
            continue
        # WALK THE DISK, NOT GIT, for the same reason the internal-file check two sections
        # below already states: prove-checks.py copies the repo WITHOUT .git, so `git ls-files`
        # returns nothing there, this check read zero files, and it could neither pass nor be
        # proven. I wrote that reason down for the other check and then used git here anyway.
        # An untracked data file in a deploy directory is one `git add .` from being served,
        # so the disk is the honest question in both places.
        tracked = []
        for d, dirs, fs in os.walk(ddir):
            dirs[:] = [x for x in dirs if x not in ('node_modules', '__pycache__')]
            for f in fs:
                tracked.append(os.path.relpath(os.path.join(d, f), ROOT))
        if not tracked:
            continue
        # Everything that could name one, EXCLUDING the data folder itself: a backup
        # named inside another backup must not vouch for itself. Scanning only the .py
        # tools the first time would have moved a file a .test.js suite reads.
        blob = []
        for d, dirs, fs in os.walk(ROOT):
            dirs[:] = [x for x in dirs if x not in ('.git', 'node_modules', '__pycache__', '.claude')]
            if os.path.join(site, 'data') in d:
                continue
            for f in fs:
                # A MENTION IN THE MUTATION CATALOGUE IS NOT A READER.
                # prove-checks.py names the file each mutation creates, so the mutation written
                # to prove THIS check made the check pass: the file it planted was "named
                # somewhere in the repo", by the very entry condemning it. Reported BLIND, and
                # it was the mutation vouching for its own victim. Nothing in that file reads a
                # data file; it is a list of strings.
                if os.path.join('tools', 'prove-checks.py') in os.path.join(d, f):
                    continue
                if f.rsplit('.', 1)[-1] in ('py', 'js', 'html', 'json', 'md', 'sh', 'txt'):
                    try:
                        blob.append(io.open(os.path.join(d, f), encoding='utf-8', errors='replace').read())
                    except Exception:
                        pass
        blob = '\n'.join(blob)
        # A WHOLE DIRECTORY CAN BE FETCHED BY A NAME BUILT AT RUN TIME, and every file
        # in it is then genuinely served on purpose. PartyPlay does exactly that:
        #     fetch("/data/trivia/" + encodeURIComponent(slug) + ".json")
        # so its 24 packs are named nowhere and are all live, correctly. The first
        # version of this check called every one of them dead, which would have taken
        # PartyPlay's trivia offline. A rule that cannot tell those apart is worse than
        # no rule, because the fix it demands breaks the product.
        served_dirs = set()
        for m in re.finditer(r'["\']/data/([A-Za-z0-9._-]+)/["\']\s*\+', blob):
            served_dirs.add(m.group(1))
        for rel in tracked:
            walked += 1
            parts = rel.split('/')
            if len(parts) > 3 and parts[2] in served_dirs:
                continue                      # <site>/data/<dir>/... and <dir> is fetched by name
            if os.path.basename(rel) not in blob:
                dead.append(rel)
    ok('every deployed data file is one something reads', walked > 0 and not dead,
       '%d tracked data file(s) checked' % walked,
       why=(('no data file was read at all, so nothing was checked' if not walked else
             '%d file(s) served to the public that nothing asks for: %s'
             % (len(dead), ', '.join(dead[:4]) + ('' if len(dead) <= 4 else ' and %d more' % (len(dead) - 4))))))

    head('D. No host console can be frozen by a browser dialog')
    """A HOST CONSOLE THAT POPS AN alert() STOPS BEING A HOST CONSOLE.

    On 11 Sep 2026 a members draw was run on a test venue with nobody in the draw.
    startDraw() called alert("No TV connected yet...") and the whole page stopped:
    no rendering, no websocket handling, no buttons, until somebody walks over and
    taps OK. On a tablet behind a bar, mid-service, that is a dead console and a room
    staring at a frozen wall. It also froze the browser automation that found it,
    which is how obvious the failure mode is.

    Every console already has hostError(): a dismissible bar that scrolls itself into
    view and blocks nothing. musical/host.html has said in a comment for weeks that it
    is "the ONLY error surface". members/host.html had six alert() calls and raffle
    four, all of them bypassing the bar sitting right there in the same file.

    confirm() is deliberately NOT included. It asks a question and waits for an answer
    from a host who is standing right there, which is the point of it."""
    consoles = ['venueplay/app/index.html', 'venueplay/app/members/host.html',
                'venueplay/app/musical/host.html', 'venueplay/app/raffle/host.html',
                'venueplay/app/trivia/host.html']
    seen, noisy = 0, []
    for rel in consoles:
        full = os.path.join(ROOT, rel)
        if not os.path.isfile(full):
            noisy.append(rel + ' is missing')
            continue
        seen += 1
        src = io.open(full, encoding='utf-8', errors='replace').read()
        hits = len(re.findall(r'(?<![.\w])alert\s*\(', src))
        if hits:
            noisy.append('%s (%d)' % (rel.split('/app/')[-1], hits))
    ok('no host console calls alert()', seen == len(consoles) and not noisy,
       '%d console(s) read' % seen,
       why=('a dialog freezes the whole page until somebody taps OK: ' + ', '.join(noisy)))

    head('D. No page anyone is served can be frozen by a native browser dialog')
    """confirm(), alert() AND prompt(), EVERYWHERE, ALLOW-LIST NONE (19 Oct 2026).

    The check above spared confirm() because "it asks a question and waits for an answer from
    a host who is standing right there". On 19 Oct 2026 that was proven wrong: the takeover
    question in vp-session.js was a window.confirm(), and Open lobby at a venue with an
    earlier game still open froze the console under browser automation, and a kiosk browser
    that blocks dialogs answers it "no" for the host without a word. Every question is now
    asked on the page by /app/vp-ask.js (and its twin /lib/vp-ask.js on PartyPlay): vpAsk,
    vpTell, vpAskText. This reads every .html and .js under venueplay/ and partyplay/ with
    comments taken out, and any call to a native dialog, bare or through window, self, top,
    parent, globalThis or root, or by window["confirm"], is a failure. There is no
    allow-list, on purpose."""
    def _dialog_free(src):
        src = re.sub(r'<!--[\s\S]*?-->', ' ', src)
        src = re.sub(r'(?<![\w"\'/=*])/\*[\s\S]*?\*/', ' ', src)   # not image/* or */* in a string
        return re.sub(r'(^|[\s;{}()])//[^\n]*', r'\1', src)
    native, pages_read = [], 0
    call = re.compile(r'(confirm|alert|prompt)\s*\(')
    bracket = re.compile(r'\[\s*[\'"](confirm|alert|prompt)[\'"]\s*\]\s*\(')
    for base in ('venueplay', 'partyplay'):
        for d, dirs, fs in os.walk(os.path.join(ROOT, base)):
            dirs[:] = [x for x in dirs if x not in ('node_modules', '.git')]
            for f in sorted(fs):
                if not (f.endswith('.html') or f.endswith('.js')) or f.endswith('.test.js'):
                    continue
                full = os.path.join(d, f)
                rel = os.path.relpath(full, ROOT)
                src = _dialog_free(io.open(full, encoding='utf-8', errors='replace').read())
                pages_read += 1
                for m in call.finditer(src):
                    before = src[:m.start()]
                    prev = before.rstrip()[-1:] if before.rstrip() else ''
                    if before[-1:] and (before[-1].isalnum() or before[-1] in '_$'):
                        continue                                  # myconfirm(, onalert(
                    if re.search(r'function\s*$', before[-40:]):
                        continue                                  # function confirm( defines, never calls
                    if prev == '.':
                        if not re.search(r'(?<![\w$.])(window|self|top|parent|globalThis|root)\s*\.\s*$', before[-40:]):
                            continue                              # something.confirm( is somebody's method
                    native.append('%s:%d %s()' % (rel, before.count('\n') + 1, m.group(1)))
                for m in bracket.finditer(src):
                    native.append('%s:%d %s()' % (rel, src[:m.start()].count('\n') + 1, m.group(1)))
    ok('no page calls a native confirm(), alert() or prompt()', pages_read > 50 and not native,
       '%d page(s) and script(s) read' % pages_read,
       why=('a native dialog stops the whole page and a kiosk browser answers it no; ask with vpAsk/vpTell/vpAskText '
            '(/app/vp-ask.js): ' + ', '.join(native[:8]) + ('' if len(native) <= 8 else ' and %d more' % (len(native) - 8))))

    """The on-page dialog only works on a page that loads it: a page calling vpAsk without the
    script throws, and the button that asked does nothing at all. And the two products serve
    one file, so a fix to one copy is a fix to both."""
    twin_a = os.path.join(ROOT, 'venueplay/app/vp-ask.js')
    twin_b = os.path.join(ROOT, 'partyplay/lib/vp-ask.js')
    same = (os.path.isfile(twin_a) and os.path.isfile(twin_b)
            and io.open(twin_a, 'rb').read() == io.open(twin_b, 'rb').read())
    unloaded, askers = [], 0
    for base, tag in (('venueplay', '/app/vp-ask.js'), ('partyplay', '/lib/vp-ask.js')):
        for d, dirs, fs in os.walk(os.path.join(ROOT, base)):
            dirs[:] = [x for x in dirs if x not in ('node_modules', '.git')]
            for f in sorted(fs):
                if not f.endswith('.html'):
                    continue
                full = os.path.join(d, f)
                src = _dialog_free(io.open(full, encoding='utf-8', errors='replace').read())
                if not re.search(r'(?<![\w$.])(vpAsk|vpTell|vpAskText|vpTellOnce|vpInfo)\s*\(|VP\.confirmTakeover\s*\(', src):
                    continue
                askers += 1
                raw = re.sub(r'<!--[\s\S]*?-->', ' ', io.open(full, encoding='utf-8', errors='replace').read())
                if not re.search(r'<script[^>]*src="' + re.escape(tag) + r'"', raw):
                    unloaded.append(os.path.relpath(full, ROOT))
    ok('every page that asks on the page loads vp-ask.js, one file in both products', same and askers >= 10 and not unloaded,
       '%d page(s) ask on the page' % askers,
       why=(('' if same else 'venueplay/app/vp-ask.js and partyplay/lib/vp-ask.js differ (or one is missing). ') +
            ('pages that call vpAsk/vpTell/vpAskText without loading it: ' + ', '.join(unloaded) if unloaded else '')))

    head('D. The sales pages still show the real screen')
    """Dean, 12 Sep 2026: "Can you double check that the set up guide and the look at a
    night things both have the current look of the screens? Can you do that say once a
    month?"

    There are no screenshots to go stale. It is worse: see-a-night.html and index.html
    draw the screens BY HAND in CSS, under .vps-* names that appear nowhere in tv.html.
    So the real screen can be redesigned completely and both sales pages keep showing
    last month's product for ever, with nothing going red.

    This is the tripwire. It is silent until a real screen's styling changes, and then it
    fails until somebody has looked and run --accept. It cannot tell you they LOOK alike,
    because nothing here renders a pixel. It can only make sure nobody redesigns the
    screen without being asked whether the sales page still matches."""
    tool = os.path.join(ROOT, 'tools', 'check-mockups.py')
    if not os.path.isfile(tool):
        ok('the mockup tripwire exists', False, why='tools/check-mockups.py is missing')
    else:
        r = subprocess.run([sys.executable, tool], capture_output=True, text=True, timeout=120)
        out = re.sub(r'\033\[[0-9;]*m', '', (r.stdout or '') + (r.stderr or ''))
        line = [l.strip() for l in out.splitlines() if l.strip().startswith(('LOOK', '--', 'ok'))]
        ok('no screen has changed since the sales pages were last checked', r.returncode == 0,
           detail=(line[0][:90] if line else 'nothing to say'),
           why='run python3 tools/check-mockups.py, look at /see-a-night beside a real /tv, then --accept')

    # THE DEMO PANELS ARE NOT INSIDE .vp-wrap, so they do not inherit the page's white
    # text. The modal has to set a colour of its own or every element that does not set
    # one renders black on a black console. That is how the VenuePlay wordmark and four
    # game headings came to be invisible on the page every cold email points at, while
    # every tool that reads the DOM reported the text present and correct.
    san = os.path.join(ROOT, 'venueplay', 'see-a-night.html')
    if os.path.isfile(san):
        css = io.open(san, encoding='utf-8').read()
        m = re.search(r'\.vp-modal\s*\{(.*?)\}', css, re.S)
        # STRIP THE COMMENT FIRST. The note explaining this fix contains the words
        # "color:var(--white)", so the first version of this check passed on the strength
        # of its own explanation and stayed green with the declaration deleted. Fourth
        # time this exact trap has been walked into; comments are claims, code decides.
        body = re.sub(r'/\*.*?\*/', ' ', m.group(1), flags=re.S) if m else ''
        ok('the demo panel sets its own text colour',
           bool(m) and re.search(r'(^|[;{\s])color\s*:', body),
           why='see-a-night.html .vp-modal has no color, so anything inside it that does '
               'not set one inherits black onto a black console')

    # CONSENT IS A CHOICE SOMEBODY MAKES, NOT ONE ALREADY MADE FOR THEM. All ten
    # VenuePlay signup pages shipped the marketing box pre-ticked, which is not express
    # consent under the Spam Act and is not an active choice under the Privacy Act.
    # PartyPlay got this right from the start, which is exactly why nobody noticed.
    tick_hits = []
    for f in files:
        if not f.endswith('.html'):
            continue
        text = io.open(f, encoding='utf-8', errors='ignore').read()
        for m in re.finditer(r'<input[^>]*type=["\']checkbox["\'][^>]*>', text, re.I):
            tag = m.group(0)
            if not re.search(r'\bchecked\b', tag, re.I):
                continue
            # SKIP A TAG THAT IS BUILT AT RUN TIME. PartyPlay writes
            #   '<input type="checkbox" id="mkt"' + (saved.mkt ? " checked" : "") + '>'
            # which restores the guest's OWN earlier choice and renders unticked by
            # default. A static scan cannot tell that from a pre-tick, and calling it a
            # breach would be wrong: the browser was checked and the box comes up empty.
            # The fault this guards against is a literal checked in the markup.
            if "' +" in tag or '" +' in tag or '+ \'' in tag:
                continue
            # A pre-ticked box is only a breach when it is CONSENT TO BE CONTACTED.
            # Reading the tag's own attributes is too blunt: the first version of this
            # check failed billing.html's manager permission toggles because one of them
            # is value="players_optin" and "opt" was in the pattern. Ticking a manager's
            # permissions on by default is the owner setting a sensible default, not a
            # consent breach. So read the LABEL a person actually sees.
            said = re.sub(r'<[^>]+>', ' ', text[m.end():m.end() + 260])
            if re.search(r'send me|unsubscribe|marketing|newsletter|news, tips|'
                         r'agree to receive|keep me (posted|updated)', said, re.I):
                tick_hits.append('%s:%d' % (short(f), text[:m.start()].count('\n') + 1))
    ok('no consent box is pre-ticked', not tick_hits, why=', '.join(tick_hits[:4]))
    # AND NOT TICKED FROM A SCRIPT EITHER. The audit of 20 Sep 2026 added
    #   l.querySelector("input").checked = true;
    # under the join screen's opt-in box and the check above stayed green: it reads the
    # markup, and the markup was unticked. So read the script too: any write that ticks a
    # box within reach of a consent box's id or its label is the same breach.
    js_hits = []
    ids = r'(xOptin|vp-marketing|"optin"|\bmkt\b|marketing_optin)'
    for f in files:
        # .js as well (3 Nov 2026): the player phones' opt-in tick is built in /app/vp-consent.js now,
        # so a page-only scan would have stopped looking at the one box this check was written for.
        if not (f.endswith('.html') or f.endswith('.js')):
            continue
        text = io.open(f, encoding='utf-8', errors='ignore').read()
        for m in re.finditer(r'(\.checked\s*=\s*true|\.defaultChecked\s*=\s*true|setAttribute\(\s*["\']checked["\'])', text):
            near = text[max(0, m.start() - 400):m.end() + 120]
            if re.search(ids, near) or re.search(r'send me|marketing|newsletter|keep me (posted|updated)', near, re.I):
                js_hits.append('%s:%d' % (short(f), text[:m.start()].count('\n') + 1))
    ok('no consent box is ticked from a script', not js_hits, why=', '.join(js_hits[:4]))

    # ONE TICK, "Send me offers from {venue}. I'm 18 or over." (Dean, 4 Nov 2026, for the 6 Nov release).
    # The 3 Nov step had two ticks, "I'm 18 or over" and "Keep me posted"; Dean folded 18+ into the
    # offers opt-in. The tick is built once, in venueplay/app/vp-consent.js. Two checks:
    #   1. vp-consent.js (comments stripped) draws ONE checkbox, in exactly those words, with no #x18
    #      and no 18+ gate at Join; no player phone's details step (loadJoinInfo, join, gatherCapture)
    #      says 18 itself; and the old "keep me posted" wording is gone from every page;
    #   2. every player phone that offers the details step builds it from VPConsent (loads the file,
    #      loadJoinInfo calls VPConsent.render with the venue's name and draws no checkbox of its own,
    #      join() holds nobody on an 18+ tick, gatherCapture takes the opt-in and the consent version
    #      from VPConsent.optedIn only), and the three gatherCapture bodies are the same text.
    def _nocomments(text):
        text = re.sub(r'/\*.*?\*/', lambda m: '\n' * m.group(0).count('\n'), text, flags=re.S)
        text = re.sub(r'<!--.*?-->', lambda m: '\n' * m.group(0).count('\n'), text, flags=re.S)
        return re.sub(r'(^|[^:\\])//[^\n]*', r'\1', text)
    def _fn(src, head):
        a = src.find(head)
        return '' if a < 0 else src[a:src.find('\n  }\n', a)]
    phones = ['venueplay/play.html', 'venueplay/app/musical/play.html', 'venueplay/app/trivia/play.html']
    onetick = []
    _cp = os.path.join(ROOT, 'venueplay', 'app', 'vp-consent.js')
    csrc = _nocomments(io.open(_cp, encoding='utf-8').read()) if os.path.isfile(_cp) else ''
    if not csrc: onetick.append('venueplay/app/vp-consent.js is missing')
    if 'var OPTIN_HEAD = "Send me offers from ";' not in csrc or 'var OPTIN_TAIL = "";' not in csrc:
        onetick.append('vp-consent.js does not word the tick "Send me offers from {venue}" (no age words, Dean 14 Nov 2026)')
    if csrc.count('createElement("input")') != 1 or _fn(csrc, '  function render(').count('tick(') != 1:
        onetick.append('vp-consent.js draws other than one checkbox')
    if 'x18' in csrc: onetick.append('vp-consent.js still draws an 18+ tick of its own')
    if 'function ageOk() { return true; }' not in csrc: onetick.append('vp-consent.js holds Join on an 18+ tick')
    for rel in phones:
        _p = os.path.join(ROOT, rel)
        src = _nocomments(io.open(_p, encoding='utf-8').read()) if os.path.isfile(_p) else ''
        for _hd in ('function loadJoinInfo(){', '  function join(){', '  function gatherCapture(nm){'):
            if '18' in _fn(src, _hd): onetick.append('%s %s says 18 itself' % (rel, _hd.strip()))
    for f in files:
        if not (f.endswith('.html') or f.endswith('.js')) or os.sep + 'worker' + os.sep in f:
            continue
        if re.search(r'keep me (posted|updated) on what', _nocomments(io.open(f, encoding='utf-8', errors='ignore').read()), re.I):
            onetick.append(short(f) + ' still shows the old "Keep me posted" tick')
    ok('the details step asks 18+ only inside the one offers tick', not onetick, why='; '.join(onetick[:3]))
    wrong, gathers = [], []
    for rel in phones:
        _p = os.path.join(ROOT, rel)
        src = io.open(_p, encoding='utf-8').read() if os.path.isfile(_p) else ''
        if not src:
            wrong.append(rel + ' is missing'); continue
        li, jn, gc = _fn(src, 'function loadJoinInfo(){'), _fn(src, '  function join(){'), _fn(src, '  function gatherCapture(nm){')
        gathers.append(gc)
        if '<script src="/app/vp-consent.js"></script>' not in src: wrong.append(rel + ' does not load /app/vp-consent.js')
        if 'VPConsent.render(box, c, { venueName:P.venueName });' not in li: wrong.append(rel + ' loadJoinInfo does not build the tick with VPConsent.render naming the venue')
        if 'checkbox' in li: wrong.append(rel + ' loadJoinInfo draws a checkbox of its own')
        if 'ageOk' in jn or 'AGE_NEEDED' in jn or 'gatherCapture(' not in jn: wrong.append(rel + ' join() holds a player on an 18+ tick')
        if ('if(typeof VPConsent==="object" && VPConsent.optedIn(cap)){ cap.marketing_optin=true; cap.consent_version=VPConsent.VERSION; }' not in gc
                or gc.count('marketing_optin') != 1 or gc.count('consent_version') != 1):
            wrong.append(rel + ' gatherCapture sets marketing_optin or consent_version other than from VPConsent.optedIn')
    if len(set(gathers)) != 1: wrong.append('the three phones\' gatherCapture differ')
    ok('every player phone builds its details ticks from vp-consent.js', not wrong, why='; '.join(wrong[:3]))

    # THE DETAILS BOXES ARE A REAL FORM, BUILT ONCE, SO THE PHONE CAN AUTOFILL THEM (5 Nov 2026).
    # They were innerHTML inputs with no name= and no <form>, and iPhone and Android autofill skipped
    # them ("it doesn't autofill every detail"). /app/vp-details.js now draws them and wraps Join.
    wrong = []
    for rel, kind in (('venueplay/play.html', 'person'), ('venueplay/app/musical/play.html', 'person'), ('venueplay/app/trivia/play.html', 'team')):
        _p = os.path.join(ROOT, rel)
        src = io.open(_p, encoding='utf-8').read() if os.path.isfile(_p) else ''
        if not src:
            wrong.append(rel + ' is missing'); continue
        li = _fn(src, 'function loadJoinInfo(){')
        if '<script src="/app/vp-details.js"></script>' not in src: wrong.append(rel + ' does not load /app/vp-details.js')
        # INBOX 416 (22 Nov 2026): the boxes are drawn through /app/vp-known.js (a known phone sees only what is missing),
        # which draws them with VPDetails.html; the page keeps VPDetails.html as the fallback when that file did not load.
        if 'VPDetails.html(c' not in li: wrong.append(rel + ' loadJoinInfo does not draw the boxes with VPDetails.html')
        if '<script src="/app/vp-known.js"></script>' not in src: wrong.append(rel + ' does not load /app/vp-known.js')
        if 'VPKnown.paint({ box:box, collect:c,' not in li: wrong.append(rel + ' loadJoinInfo does not draw the join screen with VPKnown.paint')
        if 'placeholder=' in li: wrong.append(rel + ' loadJoinInfo draws a box of its own')
        if 'VPDetails.wire({ join:join, kind:"%s" })' % kind not in src: wrong.append(rel + ' does not wire Join with VPDetails.wire kind ' + kind)
    ok('every player phone draws its details boxes as a form from vp-details.js', not wrong, why='; '.join(wrong[:3]))

    # EVERY MERGE TAG IN AN EMAIL THE WORKER SENDS HAS TO BE FILLED IN BY THE WORKER.
    # {{unsubscribe_url}} sat in four templates and nothing anywhere replaced it, so the
    # link in every welcome email was the literal text and a venue clicking it went
    # nowhere. Nothing could see it: the template is valid, the Worker is valid, and the
    # fault only exists in the gap between them.
    #
    # Only the templates the Worker actually LOADS are checked. upcoming-payment.html is
    # referenced nowhere and has never been sent, so holding it to this would be red for
    # a thing that does not happen.
    api = os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js')
    edir = os.path.join(ROOT, 'venueplay', 'emails')
    if os.path.isfile(api) and os.path.isdir(edir):
        worker = io.open(api, encoding='utf-8', errors='ignore').read()
        # AND STRIP THE WORKER'S COMMENTS, for the third time in one session. The note
        # explaining this very fix quotes {{unsubscribe_url}}, so the first version of the
        # check stayed green with every substitution deleted, on the strength of the
        # sentence describing what used to be wrong. The // pattern spares https:// .
        worker = re.sub(r'/\*.*?\*/', ' ', worker, flags=re.S)
        worker = re.sub(r'(^|[^:])//[^\n]*', r'\1', worker)
        unfilled = []
        for name in sorted(os.listdir(edir)):
            if not name.endswith('.html') or name not in worker:
                continue
            body = io.open(os.path.join(edir, name), encoding='utf-8', errors='ignore').read()
            # STRIP THE COMMENTS FIRST, for the second time today. welcome-group.html
            # documents its per-venue tokens in a note at the top and keeps a commented
            # out copy of the block the Worker generates, so {{venue_monthly}} appears
            # twice and renders never. A check that reads a comment is reading a claim.
            body = re.sub(r'<!--.*?-->', ' ', body, flags=re.S)
            for tag in sorted(set(re.findall(r'\{\{\s*([A-Za-z0-9_.]+)\s*\}\}', body))):
                if tag not in worker:
                    unfilled.append('%s {{%s}}' % (name, tag))
        ok('every merge tag in a live email gets filled in', not unfilled,
           detail='%d template(s) the Worker sends' %
                  len([n for n in os.listdir(edir) if n.endswith('.html') and n in worker]),
           why=', '.join(unfilled[:4]))

    # THE SITE SOLD A FEATURE THE PRODUCT DELIBERATELY REFUSES TO HAVE. All ten pages
    # said bingo cards were "auto-marked". play.html says the opposite twice, on purpose:
    #   "manual play by default: the player dabs their own numbers, we never mark for them"
    #   "It never marks anything. It shows what you have not marked yet and you still tap
    #    every one, which is what the board behind the caller does in a real hall."
    # Dabbing IS bingo, so the product is right and the sales copy was wrong. This is the
    # cheapest possible guard against it drifting back.
    auto_hits = []
    for f in files:
        if not f.endswith('.html'):
            continue
        # A NEGATED MENTION IS FINE and is how this was first found to be wrong in only
        # one direction: the paper-bingo FAQ says what a venue does NOT get, which is
        # honest. Only an unqualified claim is a breach.
        for m in re.finditer(r'auto[\s-]?mark', copy_text(f), re.I):
            before = copy_text(f)[max(0, m.start() - 30):m.start()]
            if re.search(r'\b(no|not|never|without|cannot|lose|lost)\b[^.]*$', before, re.I):
                continue
            auto_hits.append(short(f))
            break
    ok('nothing claims the bingo cards mark themselves', not auto_hits,
       why=', '.join(auto_hits[:4]) + ' (play.html: "we never mark for them")')

    # A FOUNDING PAGE THAT HAS OUTLIVED ITS OWN DEADLINE IS A TRAP, in both directions.
    # The pages are static: nothing on /qld notices 30 September passing. So the morning
    # after, either the Worker still honours QLD-SEP-2026 and the discount runs past the
    # date the page promised it would end, or FOUNDING_CODES has been trimmed and a QLD
    # venue reads $2.50, signs up, and is charged $3 with no error and no explanation.
    # The Worker's own comment says that exact thing has happened before for a different
    # reason. Nothing here could see the date arrive, so this watches the clock.
    import datetime as _dt
    import calendar as _cal
    _MON = {m.upper()[:3]: i for i, m in enumerate(_cal.month_name) if m}
    today = brisbane_today()   # Brisbane's day, not this machine's (a UTC machine reads 31 Dec until 10:00 on 1 Jan)
    gone, soon, kept = [], [], []
    # AN ENDED MONTH KEEPS ITS ROW (1 Nov 2026). /nsw and /offer-oct are in venues' inboxes, so the
    # October row stays in /app/vp-offer.js after 31 October, and the page says the offer ended and
    # quotes the standard rate. Such a code passes here ONLY when all three hold:
    #   1. it is in /app/vp-offer.js, never typed into a page (nsw.html's hard-coded OFFER-OCT
    #      fallbacks sent a dead code to checkout and asked the Worker about it on every load);
    #   2. its row is marked `ended: true`, so somebody decided it, rather than the month running out
    #      on a row nobody looked at;
    #   3. the offer page provably turns every price to standard: by itself for a row marked ended (no
    #      Worker needed), and when the Worker says open:false; the signup sends no code once the rate
    #      is standard, and tools/offer-ended-in-chrome.test.py (run by this gate) is on disk.
    # An ended row that is not marked, or a page that does not handle it, stays red.
    _offer_js = os.path.join('app', 'vp-offer.js')
    # (19 Dec 2026, row 659 / review M1: a row marked `endsWithMonth: true` counts as marked from the 1st of the next month.)
    _ended_rows = offer_codes_marked_ended(offer_table_source(), today)
    _nsw_p = os.path.join(ROOT, 'venueplay', 'nsw.html')
    _nsw = io.open(_nsw_p, encoding='utf-8').read() if os.path.isfile(_nsw_p) else ''
    # 1 Nov 2026 (Dean): an ended row shows the standard rate WITHOUT waiting for the Worker, so the
    # page must also end it by itself (endedNow: marked ended, or its month over by the Brisbane date).
    _page_ends = (bool(re.search(r"d\.open !== false\) return;[^\n]*\n\s*showEnded\(\);", _nsw))
                  and bool(re.search(r"function showEnded\(\) \{[\s\S]{0,3000}?\n\s*standardPage\(\);\n\s*\}", _nsw))
                  and 'if (endedNow(OFFER)) { showEnded(); return; }' in _nsw
                  and 'if (o.ended === true) return true;' in _nsw
                  and 'function standardPage(' in _nsw
                  and "founding_code: standardRate ? ''" in _nsw
                  and os.path.isfile(os.path.join(ROOT, 'tools', 'offer-ended-in-chrome.test.py')))
    for f in files:
        # The offer rows themselves live in /app/vp-offer.js since 29 Oct 2026.
        if not (f.endswith('.html') or f.endswith(_offer_js)):
            continue
        for code in sorted(set(re.findall(r'\b(OFFER|[A-Z]{2,3})-([A-Z]{3})-(20\d\d)\b', io.open(f, encoding='utf-8', errors='ignore').read()))):
            st, mon, yr = code
            if mon not in _MON:
                continue
            last = _cal.monthrange(int(yr), _MON[mon])[1]
            end = _dt.date(int(yr), _MON[mon], last)
            left = (end - today).days
            tag = '%s-%s-%s on %s' % (st, mon, yr, short(f))
            if left < 0:
                full = '%s-%s-%s' % code
                if f.endswith(_offer_js) and full in _ended_rows and _page_ends:
                    kept.append(full)
                    continue
                why_not = ('typed into a page' if not f.endswith(_offer_js) else
                           'its row is not marked ended: true' if full not in _ended_rows else
                           'nsw.html does not turn every price to standard when the Worker says open:false')
                gone.append(tag + ' ended %d days ago (%s)' % (-left, why_not))
            elif left <= 21:
                soon.append(tag + ' ends in %d days' % left)
    ok('no founding page has outlived its own deadline', not gone,
       detail=('; '.join(soon[:3]) if soon else 'none close') +
              (('; ended and marked, the page quotes standard: ' + ', '.join(sorted(set(kept)))) if kept else ''),
       why='; '.join(gone[:4]) + '. Update the page AND env.FOUNDING_CODES together')

    # A ROW MARKED ENDED BEFORE ITS MONTH IS OUT (review of row 659, 5 Dec 2026). The gate above only goes red for a month
    # that is over and NOT marked; a row marked while its month still runs passed in silence. `dec` marked in December sends
    # /gflam and /coaster to "This offer ended on 31 October" for the rest of the month. The mark is a duty for the 1st of
    # the next month (Brisbane), never earlier. Same `today` as the gate above. If Dean ever ends an offer early on purpose,
    # that is his decision: add an explicit opt-out word on the row then, not now.
    early = offer_rows_marked_early(offer_table_source(), today)
    ok('no offer row is marked ended before its month is out', not early,
       why='; '.join(early[:4]) + '. Mark a row ended on or after the 1st of the next month, Brisbane')

    # THE PRIVACY PAGE PROMISES PLAYER DATA IS DELETED WITHIN 90 DAYS OF AN ACCOUNT
    # CLOSING, and nothing implements it. The only tables either Worker deletes from are
    # staff, questions, question sets, raffle prizes and discounts, plus a single member
    # row when somebody asks to come off a list. The nightly cron archives a venue, which
    # sets a status and removes nothing.
    #
    # Nothing is overdue yet. The oldest closed venue is 50 days old, so this is green
    # today and red in 40 days unless somebody builds the sweep or changes the page.
    tool = os.path.join(ROOT, 'venueplay-backend', 'tools', 'check-player-retention.py')
    if LOCAL_ONLY:
        note('no closed venue is still holding its players',
             'SKIPPED under --local: reads production; the full gate asks')
    elif os.path.isfile(tool):
        r = subprocess.run([sys.executable, tool], capture_output=True, text=True, timeout=120)
        out = ((r.stdout or '') + (r.stderr or '')).strip().splitlines()
        ok('no closed venue is still holding its players', r.returncode == 0,
           detail=(out[0][:88] if out else ''),
           why='the privacy page promises deletion within 90 days and nothing does it: '
               'run venueplay-backend/tools/check-player-retention.py')

    # A CSS VARIABLE USED IN A FILE THAT DOES NOT DEFINE IT kills the whole declaration
    # silently. --ink3 was declared in run.html, host.html and album.html and used, but
    # never declared, in play.html, which is the one a guest holds. The video button
    # rendered as a shadow with an emoji in it and every camera message came out as pale
    # text over the game. Nothing errors, nothing logs, the page just quietly loses a
    # rule. Cheap to check and it covers every page at once.
    var_hits = []
    for f in files:
        if not f.endswith('.html'):
            continue
        text = io.open(f, encoding='utf-8', errors='ignore').read()
        # Comments first, for the FOURTH time today. billing.html carries a note that
        # literally reads "this page does not have: class ghost, var(--card) and
        # var(--dim)", which is a sentence describing a fixed fault, not a use of one.
        clean = re.sub(r'<!--.*?-->', ' ', text, flags=re.S)
        clean = re.sub(r'/\*.*?\*/', ' ', clean, flags=re.S)
        declared = set(re.findall(r'(--[a-zA-Z0-9-]+)\s*:', clean))
        # And a variable the page sets from JavaScript is declared, just not in the CSS.
        # --cz is the bingo card zoom: setProperty("--cz", n) on every pinch.
        declared |= set(re.findall(r'setProperty\(\s*["\'](--[a-zA-Z0-9-]+)', clean))
        # And one the page's OWN stylesheet declares (15 Nov 2026: /quick and app/play-quick.html take the website's
        # look from <link rel="stylesheet" href="/app/vp-site.css">). Only a file in this repo counts, read the same way.
        for href in re.findall(r'<link\b[^>]*rel=["\']stylesheet["\'][^>]*href=["\']([^"\'?#]+\.css)', clean):
            if '//' in href:
                continue
            if href.startswith('/'):
                rel_top = os.path.relpath(f, ROOT).split(os.sep)[0]
                css_path = os.path.join(ROOT, rel_top, href.lstrip('/'))
            else:
                css_path = os.path.join(os.path.dirname(f), href)
            try:
                css = re.sub(r'/\*.*?\*/', ' ', io.open(css_path, encoding='utf-8', errors='ignore').read(), flags=re.S)
            except (IOError, OSError):
                continue
            declared |= set(re.findall(r'(--[a-zA-Z0-9-]+)\s*:', css))
        for used in set(re.findall(r'var\(\s*(--[a-zA-Z0-9-]+)', clean)):
            if used not in declared:
                var_hits.append('%s %s' % (short(f), used))
    ok('no page uses a CSS variable it never defines', not var_hits,
       why=', '.join(sorted(set(var_hits))[:5]))

    # A PRINTED HANDOUT CANNOT BE UPDATED ONCE IT IS ON A BAR. All four leave-behinds
    # said "Go live 24 August 2026, first payment 24 September 2026", which on 16 Sep
    # promised a go-live date three weeks in the past. A rep hands one over, a publican
    # reads it a fortnight later, and the first concrete thing on it has already expired.
    # A page can carry a date because a page can be edited. A handout cannot, so it may
    # not carry one at all.
    MONTHS = ('January|February|March|April|May|June|July|August|September|October'
              '|November|December')
    hand_hits = []
    for f in files:
        base = os.path.basename(f)
        if not base.startswith('leave-behind') or not base.endswith('.html'):
            continue
        for m in re.finditer(r'\b\d{1,2} (?:' + MONTHS + r')\b', copy_text(f)):
            hand_hits.append('%s "%s"' % (short(f), m.group(0)))
    ok('no printed handout carries a date that can go stale', not hand_hits,
       detail='%d handout(s)' % len([f for f in files
                                     if os.path.basename(f).startswith('leave-behind')
                                     and f.endswith('.html')]),
       why=', '.join(hand_hits[:4]) + '. Say "the day you sign up", not a date')

    head('D. House rules')
    # An em dash used as PUNCTUATION, which is the house rule. A lone "—" in a
    # table cell is a glyph meaning "no value yet", not a sentence, and flagging
    # forty of those buries the one real breach.
    #
    # THE .js FILES COUNT TOO. This scanned .html only, and shared widgets are
    # exactly where reusable player-facing copy now lives, so all three rules
    # were blind to them. On 2 Sep that was hiding an em dash in the feedback
    # widget every player sees after a game, and "the ACT" in the gaming licence
    # advice, a month after Dean asked for ACT. Both had been rewritten in every
    # .html and left standing in the one file no rule could see.
    rules = [('no em dashes in copy', r'\w\s*[—–]\s*\w', r'\w\s*[—–]\s*\w'),
             ('never "the ACT"', r'\bthe ACT\b', r'\bthe ACT\b'),
             # In markup a bare word is copy. In code "roster" is a table name, a
             # route and a variable, and those stay: only prose counts.
             ('never "roster" in copy', r'>[^<>]{0,60}\broster\b', r'\broster\b')]
    # THE EMAILS ARE COPY TOO. The file list above drops every emails directory (their
    # templates carry {{tags}} the script parser chokes on), and so the four house rules
    # never read a single email a customer is sent. The audit of 20 Sep 2026 appended
    # "Upload your roster" and an em dash to the welcome email and the gate stayed green.
    copy_files = list(files)
    for top in ('venueplay', 'partyplay'):
        ed = os.path.join(ROOT, top, 'emails')
        if os.path.isdir(ed):
            for fn in sorted(os.listdir(ed)):
                if fn.endswith('.html'):
                    copy_files.append(os.path.join(ed, fn))
    for label, pat, jspat in rules:
        hits = []
        for f in copy_files:
            if f.endswith('.html'):
                text, p2 = copy_text(f), pat
            elif f.endswith('.js'):
                text, p2 = js_prose(f), jspat
            else:
                continue
            if not re.search(p2, text, re.I if 'roster' in label else 0):
                continue
            # Full path: both products have an index.html, and "index.html" on
            # its own sent me looking in the wrong one.
            hits.append(short(f))
        ok(label, not hits, why=', '.join(hits[:4]))

    # NEVER GFLAM IN A VENUEPLAY OR PARTYPLAY EMAIL (Dean, 29 Oct 2026: "Help emails still come out
    # and say that it's provided by Gflam"). VenuePlay is its own business; its emails say
    # "venueplay · ABN 35 679 383 049" (lowercase since the 2 Nov release) and PartyPlay's "PartyPlay · ABN ...". Read: every template in
    # venueplay/emails and partyplay/emails (comments removed, so a note about history is not copy),
    # and the strings the help desk's email builders in the billing Worker write. The help desk's
    # rendered emails are also run and read by tools/test-help-desk.js. One sentence is allowed (below). The billing
    # Worker's tax invoice, reminder, declined-card and plan emails are run and read by tools/test-receipts-plain-words.js
    # (D99, 31 Oct 2026): "venueplay, ABN 35 679 383 049", never Gflam. Not covered here: the PartyPlay Worker's emailShell.
    gflam_hits = []
    for top in ('venueplay', 'partyplay'):
        ed = os.path.join(ROOT, top, 'emails')
        if os.path.isdir(ed):
            for fn in sorted(os.listdir(ed)):
                if fn.endswith('.html') and re.search(r'gflam', copy_text(os.path.join(ed, fn)), re.I):
                    gflam_hits.append(top + '/emails/' + fn)
    wsrc = io.open(os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js'), encoding='utf-8').read()
    # The ONE allowed mention: the Acknowledgement of Country in the signature, worded as Dean's own
    # Outlook signature ("VenuePlay and The Gflam Group of Companies acknowledge the Traditional
    # Owners ..."), his choice on 29 Oct 2026. Only that exact phrase is taken out before looking.
    country = ' and The Gflam Group of Companies acknowledge the Traditional Owners of the land on which we work and create.'
    help_fns = ('helpBrandFooter', 'helpEmailCard', 'helpReplyHtml', 'helpAckHtml', 'helpSignatureHtml', 'helpCountry', 'helpLinkify')
    for name in help_fns:
        m = re.search(r'^function ' + name + r'\(.*?^}', wsrc, re.S | re.M)
        if not m:
            gflam_hits.append('venueplay-api-FULL.js has no ' + name)
            continue
        body = re.sub(r'/\*.*?\*/', '', m.group(0), flags=re.S)
        if any(re.search(r'gflam|gold coast', ''.join(lit).replace(country, ''), re.I) for lit in _JS_LIT.findall(body)):
            gflam_hits.append('venueplay-api-FULL.js ' + name)
    ok('never "Gflam" in a VenuePlay or PartyPlay customer email: the templates and the help desk emails say the brand and its ABN',
       not gflam_hits, why=', '.join(gflam_hits[:5]))

    # THE TYPE SCALE. The design review of 1 Oct 2026 found 44 distinct font sizes on the
    # homepage, many of them half-pixel apart (11.5, 12.5, 14.5, 15.5), which is how a page
    # comes to look assembled rather than designed. On 16 Oct every size on the three sales
    # pages became one of seven tokens (--fs-xs to --fs-hero) declared on :root, with --fs-xs
    # pinned at 12px as the floor. A size typed by hand is the thing that creeps back, one
    # edit at a time, so every font-size declaration on each page is read here: it must be a
    # token, an em ratio of one (the headline's third line), or a cqw size inside the drawn
    # telly on partyplay.com.au, which scales with its frame the way the real wall does.
    scale = ('--fs-xs', '--fs-sm', '--fs-base', '--fs-md', '--fs-lg', '--fs-xl', '--fs-hero')
    offscale = []
    for rel in ('venueplay/index.html', 'venueplay/nsw.html', 'partyplay/index.html'):
        f = os.path.join(ROOT, rel)
        if not os.path.isfile(f):
            offscale.append(rel + ' is missing')
            continue
        src = io.open(f, encoding='utf-8', errors='ignore').read()
        missing = [t for t in scale if not re.search(r'%s\s*:' % re.escape(t), src)]
        if missing:
            offscale.append('%s declares no %s' % (rel, ', '.join(missing)))
        if not re.search(r'--fs-xs\s*:\s*12px', src):
            offscale.append('%s: --fs-xs is not 12px, the label floor' % rel)
        for m in re.finditer(r'font(?:-size)?\s*:\s*([^;}"\']+)', src):
            v = m.group(1).strip()
            if v.startswith('var(--fs-') or re.search(r'\bvar\(--fs-', v) or 'cqw' in v or re.fullmatch(r'\.?\d+em', v):
                continue
            if m.group(0).startswith('font:') and 'var(--fs-' not in v:
                offscale.append('%s: font:%s' % (rel, v[:40]))
            elif m.group(0).startswith('font-size'):
                offscale.append('%s: font-size:%s' % (rel, v[:40]))
    ok('the sales pages size their type from the seven-step scale', not offscale,
       why='; '.join(offscale[:4]) + '. Use one of --fs-xs/sm/base/md/lg/xl/hero, never a size typed by hand')

    # THE CONSOLE CLASSES. The five host consoles carried 90-odd style="" attributes each,
    # the same modal, heading, banner and button styles pasted onto every page, and that is
    # why sizes drifted console to console (design review, 1 Oct 2026). They moved into one
    # block of .vp-* classes on 16 Oct, the same text on every page. The rule of this repo
    # is that the same answer lives in one place, so the five blocks must stay identical and
    # the styles they replaced must not be pasted back inline.
    consoles = ['venueplay/app/index.html', 'venueplay/app/trivia/host.html', 'venueplay/app/musical/host.html',
                'venueplay/app/raffle/host.html', 'venueplay/app/members/host.html']
    blocks, pasted = {}, []
    for rel in consoles:
        f = os.path.join(ROOT, rel)
        src = io.open(f, encoding='utf-8', errors='ignore').read() if os.path.isfile(f) else ''
        m = re.search(r'\n(  \.vp-modal\{[\s\S]*?\n  \.vp-check\.vp-check\{[^}]*\})', src)
        blocks[rel] = re.sub(r'/\*.*?\*/', '', m.group(1), flags=re.S).strip() if m else None
        head_end = src.rfind('</style>')
        markup = src[head_end:src.find('<script', head_end)] if head_end > 0 else ''
        if re.search(r'style="[^"]*position:fixed;inset:0;z-index:60', markup) or \
           re.search(r'style="[^"]*font-family:\'Hanken Grotesk\',sans-serif;font-weight:800;font-size:19px', markup):
            pasted.append(short(f))
    absent = [short(os.path.join(ROOT, r)) for r, b in blocks.items() if not b]
    distinct = len(set(b for b in blocks.values() if b))
    ok('the host consoles share one set of console classes', not absent and distinct == 1 and not pasted,
       detail='%d consoles, one block' % len(consoles) if distinct == 1 and not absent else '',
       why=('no .vp-* block on ' + ', '.join(absent) + '. ' if absent else '') +
           ('%d different versions of the block: one console was changed and the others were not. ' % distinct if distinct > 1 else '') +
           ('modal or heading styles pasted back inline on ' + ', '.join(pasted) if pasted else ''))

    # A TERNARY WHOSE TWO ARMS ARE THE SAME STRING decides nothing, and it is
    # always a half-finished thought rather than a deliberate one. The photos
    # game carried `right.length===1 ? " got it" : " got it"` for its whole
    # life, so the plural it was reaching for never happened and a round nobody
    # got read "0 got it" on the wall in front of the room. Nothing else in the
    # repo can see this: it parses, it runs, and it prints a sentence.
    tern = re.compile(r'\?\s*(".*?"|\'.*?\')\s*:\s*(".*?"|\'.*?\')')
    tern_hits = []
    for f in files:
        if not (f.endswith('.html') or f.endswith('.js')):
            continue
        text = io.open(f, encoding='utf-8', errors='ignore').read()
        for m in tern.finditer(text):
            if m.group(1) == m.group(2):
                tern_hits.append('%s:%d' % (short(f), text[:m.start()].count('\n') + 1))
    ok('no ternary picks between two identical strings', not tern_hits,
       why=', '.join(tern_hits[:4]))

    """A WINNER IS SENT TO THE HOST, NEVER TO THE BAR.

    Dean's locked rule for bingo and paid tickets. It was applied to the phone a
    month ago and left standing in four other places: the TV's own win card, and
    three in the training simulator. So the room's two screens disagreed with
    each other in front of a winner, for a month, because a rule was fixed where
    somebody happened to be looking rather than everywhere it was written.

    That is the shape of half the faults in this codebase, and it is the one
    thing here a check can genuinely prevent. Copy only: the comment scanner
    strips code, so the several honest comments about "a dispute at the bar" and
    "a host walking to the bar" are not breaches.

    MEMBERS DRAWS ARE EXEMPT, deliberately. A club members' draw really is
    claimed at the bar, the member has to be present, and that is the venue's
    own practice rather than ours to overrule. If that ever changes it is a
    decision to make here, not an oversight to tidy."""
    # IN .js AND THE EMAILS AS WELL, and "bar staff" or "the bar" in any phrasing, not only
    # "at the bar" / "to the bar": the audit of 20 Sep 2026 wrote "collect your prize from
    # the bar" into a shared .js widget and the rule, .html and two prepositions only, stayed
    # green. Members pages stay exempt, as above.
    bar_hits = []
    for f in copy_files:
        if '/members/' in f.replace('\\', '/'):
            continue
        if f.endswith('.html'):
            text = copy_text(f)
        elif f.endswith('.js'):
            text = js_prose(f)
        else:
            continue
        for m in re.finditer(r'[^<>\n]{0,70}\bbar(?: staff)?\b[^<>\n]{0,40}', text, re.I):
            line = m.group(0)
            if re.search(r'\b(claim|collect|show|present|winner|prize|jackpot)\b', line, re.I) \
               and not re.search(r'\b(bar tab|bar voucher|bar\s*-?\s*tab)\b', line, re.I):
                bar_hits.append('%s: "%s"' % (short(f), line.strip()[:60]))
    ok('a winner is sent to the host, never the bar', not bar_hits,
       why='; '.join(bar_hits[:3]))

    """A WORKER FILE THAT IS EMPTY PARSES PERFECTLY.

    venueplay-api-FULL.js was found at nought bytes on 31 Aug, truncated by a
    writer that died between the truncate and the write. Every check above was
    happy: an empty file parses, and an empty module loads without throwing. The
    only reason it was noticed is that a test tried to read it for something else.

    That file is the source of the billing Worker and it is deployed by pasting.
    So: it has to be big, and it has to still have the thing that makes it a
    Worker. Both tools that write these files use an atomic rename now, which
    should mean this never fires. It is here because it did.
    """
    for rel, floor in (('venueplay-backend/worker/venueplay-game.js', 150),
                       ('venueplay-backend/worker/venueplay-api-FULL.js', 150),
                       ('partyplay-backend/worker/DEPLOY-partyplay-api.js', 50),
                       ('partyplay-backend/worker/SOURCE-do-not-paste-partyplay-api.js', 50)):
        f = os.path.join(ROOT, rel)
        if not os.path.isfile(f):
            continue
        kb = os.path.getsize(f) / 1024.0
        src = io.open(f, encoding='utf-8').read()
        ok('%s is whole' % os.path.basename(rel),
           kb >= floor and 'export default' in src,
           '%d KB' % kb,
           why='%d KB and %s an entry point. A truncated Worker still parses, so nothing '
               'else here would have caught it.'
               % (kb, 'has' if 'export default' in src else 'has NO'))

    """AND ITS STAMP HAS TO BE THE STAMP OF WHAT IS IN IT.

    A Worker is deployed by pasting, so /health's BUILD line is the only way to
    answer "is my fix live". That answer is worth nothing if the line can be
    stale. This morning it was: the venue-code fix went into venueplay-game.js
    and stamp-workers.py was never run, so the file Dean pasted carried the
    PREVIOUS build's fingerprint. He pasted the right code, /health reported the
    old id, and neither of us could tell from outside whether it had landed. The
    gate was green through all of it, because nothing here compared the stamp to
    the bytes underneath it.

    stamp-workers.py already computes that hash. It just was not asked."""
    try:
        sys.path.insert(0, os.path.join(ROOT, 'tools'))
        import stamp_workers as _sw
    except Exception:
        _sw = None
    if _sw is None:
        try:
            import importlib.util as _ilu
            _spec = _ilu.spec_from_file_location('stamp_workers', os.path.join(ROOT, 'tools', 'stamp-workers.py'))
            _sw = _ilu.module_from_spec(_spec); _spec.loader.exec_module(_sw)
        except Exception as e:
            _sw = None
            ok('the stamp tool can be asked', False, str(e)[:60],
               why='without it nothing can compare a Worker stamp to its own contents')
    if _sw is not None:
        for rel in getattr(_sw, 'WORKERS', []):
            f = os.path.join(ROOT, rel)
            if not os.path.isfile(f):
                continue
            src = io.open(f, encoding='utf-8').read()
            want = _sw.FOR_HASH.sub('', src)
            digest = hashlib.sha256(want.encode('utf-8')).hexdigest()[:8]
            got = _sw.STAMP.search(src)
            got = got.group(1) if got else None
            ok('%s carries its own fingerprint' % os.path.basename(rel),
               got == digest,
               (got or 'no stamp at all'),
               why='the file hashes to %s and the stamp says %s, so /health would report a '
                   'build that is not the one running. Run tools/stamp-workers.py.'
                   % (digest, got or 'nothing'))

    """THE ROOM SERVER COPY IN THE GAME WORKER IS THE ROOM SERVER.

    A Cloudflare Worker is one file, so the Durable Object class lives twice: in
    venueplay-room.js, where its test can reach it, and inside venueplay-game.js,
    where it actually runs. That is the exact shape of nearly every real fault in
    this codebase (esc, drawQR, tvSend): one copy fixed, the other left standing.
    So the two are compared here byte for byte, ignoring the named-export line
    that only the test needs. Fix venueplay-room.js, run its test, re-copy."""
    room = os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-room.js')
    game = os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-game.js')
    if os.path.isfile(room) and os.path.isfile(game):
        rsrc = io.open(room, encoding='utf-8').read()
        gsrc = io.open(game, encoding='utf-8').read()
        want = re.sub(r'\nexport \{[^}]*\};\s*$', '\n', rsrc).strip()
        # FIND THE COPY BY ITS FIRST LINE OF CODE, not by the last comment before the
        # class. This used to walk back to the nearest '/* ' and call that the start,
        # which held only while no comment sat between ROOM_MAX_MSG_CHARS and the class.
        # On 10 Sep one did (a note about the host rate cap), the slice began in the
        # wrong place, and the check reported the two copies as different when they were
        # identical. A check that a comment can break is a check somebody will weaken.
        i = gsrc.find('export class VenueRoom')
        start = want.find('const ROOM_MAX_MSG_CHARS')
        cstart = gsrc.find('const ROOM_MAX_MSG_CHARS')
        copy = gsrc[cstart:].strip() if cstart >= 0 else ''
        cstart = 0 if cstart >= 0 else -1
        ok('the room server in the game Worker matches venueplay-room.js',
           i > 0 and start >= 0 and cstart >= 0 and copy[cstart:] == want[start:],
           'wired' if i > 0 else 'not wired into the game Worker yet',
           why='the class runs from venueplay-game.js and is tested from '
               'venueplay-room.js, so a fix made in one and not the other is a fix '
               'that did not happen. Re-copy the file under the ROOM SERVER banner.')

    head('D. Every link in an email goes somewhere that exists')
    """A LINK IN AN EMAIL IS FOLLOWED BY SOMEBODY WE CANNOT WATCH.

    The Unsubscribe link in every PartyPlay follow-up was built as SITE_ORIGIN +
    "/unsubscribe", and the handler that does the work is on the WORKER. Cloudflare
    Pages answers a path it does not have with the homepage and a 200, so the
    recipient pressed Unsubscribe, landed on a page selling them PartyPlay, and
    nothing was recorded anywhere. pp_subscribers.unsubscribed_at could never be set
    by a recipient, and the opt-out check that reads it was guarding nothing. Under
    the Spam Act a working unsubscribe is not optional.

    Nothing could catch that: check-links.py reads the PAGES, and this link is
    assembled inside the Worker out of an environment variable and a string. So the
    Worker is read the same way: every path an email sends a person to has to be a
    file this site actually serves.

    The second half is the one that let it happen twice. The expiry reminder had no
    unsubscribe link AT ALL, so the roster of senders is closed: a new one fails
    this check until somebody says which kind it is.
    """
    wsrc_p = os.path.join(PARTYPLAY_BACK, 'worker', 'SOURCE-do-not-paste-partyplay-api.js')
    if which in ('both', 'partyplay') and os.path.isfile(wsrc_p):
        wsrc = io.open(wsrc_p, encoding='utf-8').read()

        def serves(path):
            """Would Cloudflare Pages have a file for this path, really."""
            rel = path.lstrip('/')
            if not rel:
                rel = 'index.html'
            cand = [rel]
            if '.' not in os.path.basename(rel):
                cand = [rel + '.html', os.path.join(rel, 'index.html')]
            return any(os.path.isfile(os.path.join(PARTYPLAY_SITE, c)) for c in cand)

        # site is always SITE_ORIGIN with the trailing slash taken off, so every
        # link an email carries is written as: site + '/something'
        # The closing double quote of an HTML attribute lives INSIDE the JavaScript
        # string, so href="' + site + '/setup" captured /setup" and read as a missing
        # page. The first pass of this check reported two of those, and a check that
        # cries wolf on a file that is sitting right there is one nobody reads.
        linked = sorted(set(re.findall(r"""site \+ '(/[^'?"\s]*)""", wsrc)))
        # A scan that finds nothing must never pass. Every email has a logo and a
        # button in it, so an empty reading means the pattern stopped matching.
        ok('the email links could be read at all', len(linked) >= 3,
           '%d link(s): %s' % (len(linked), ', '.join(linked[:6])),
           why='no "site + \'/...\'" links were found in the Worker at all, which '
               'means this check is reading the wrong thing, not that the emails '
               'have no links in them')
        for path in linked:
            ok('an email links to %s' % path, serves(path),
               why='partyplay/ has no file for it, so Cloudflare Pages answers the '
                   'HOMEPAGE with a 200 and the person who pressed it sees an advert '
                   'instead of whatever they asked for')

        # Marketing goes to somebody who is not waiting for it, so it carries a way
        # to stop it. A receipt and an album link do not: they are the thing that
        # was bought and the thing that was asked for at the party.
        MARKETING = {'sendFollowupEmail': 'the "how was the party" follow-up',
                     'sendNudgeEmail': 'the reminder about an unused code'}
        ASKED_FOR = {'sendLicenceEmail', 'sendAlbumEmail'}
        # sendEmail is the one door all four go through, not a message of its own.
        NOT_A_SENDER = {'sendEmail'}
        senders = re.findall(r'async function (send\w*Email)\(', wsrc)
        senders = [n for n in senders if n not in NOT_A_SENDER]
        unknown = [n for n in senders if n not in MARKETING and n not in ASKED_FOR]
        # A COUNT OF ZERO IS NOT A PASS. If the pattern stops matching, every
        # sender becomes invisible and "none of them is unjudged" is true and
        # worthless. Four are known to be there, so fewer than four is the check
        # failing to read, not the Worker having fewer emails.
        ok('every email sender has been judged marketing or not',
           not unknown and len(senders) >= 4,
           '%d sender(s)' % len(senders),
           why=('new sender(s) %s: decide whether it goes to somebody who asked for '
                'it. If it does not, it needs an unsubscribe link and the opt-out '
                'check, and either way add it to this list in tools/release-check.py'
                % ', '.join(unknown)) if unknown else
               ('only %d email sender(s) were found in the Worker and there are at '
                'least four, so this check is no longer reading them' % len(senders)))
        for name, what in sorted(MARKETING.items()):
            m = re.search(r'async function ' + name + r'\(.*?\n\}\n', wsrc, re.S)
            body = m.group(0) if m else ''
            ok('%s can be stopped' % what, "/unsubscribe?e=" in body,
               why='%s does not put an unsubscribe link in the email it sends. That '
                   'is a Spam Act problem, not a nicety' % name)

    # A VENUE ADDED TO A PAYING ACCOUNT GETS ITS FIRST MONTH FREE, AND THIS RUNS IT.
    #
    # Dean, 17 Sep 2026. Until that day a venue added while the account was inside its own
    # free month rode that month for nothing, while a venue added by a PAYING account was
    # charged a full month the instant the owner clicked Add. So expanding cost a group
    # money on the day they decided to do it.
    #
    # This is not a source read. tools/test-add-venue-free-month.js CALLS vpbAddVenue with
    # the network helpers replaced and vpbAdjustPlayerBilling, vpbRateStrict and
    # vpbYearFractionLeft left real, and asserts the money: one month charged and one month
    # credited on monthly, pro rata charged and one month credited on annual, and NOTHING
    # credited in the three cases where crediting would be giving money away (still in the
    # free month, the charge was refused, the rate is unknown). Proved against three
    # mutations on the day it was written; all three went red.
    if which in ('both', 'venueplay'):
        head('D. A venue added to a paying account gets its first month free')
        t = os.path.join(ROOT, 'tools', 'test-add-venue-free-month.js')
        if not os.path.isfile(t):
            ok('the add-venue free month test exists', False,
               why='tools/test-add-venue-free-month.js is missing, so nothing is checking '
                   'that adding a venue still credits the month back')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('adding a venue charges a month and credits it straight back (%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-add-venue-free-month.js. Either the credit stopped '
                   'happening, which means groups are being charged to expand, or it started '
                   'happening where it should not, which is money given away')

    # SIGNING UP: THE FREE MONTH, AND ONE BILL PER PERSON.
    #
    # Three faults found on 17 Sep 2026, all of which reached Stripe:
    #   - one email could open a SECOND subscription, and because vpbRequireOwner resolves an
    #     account from venues[0].founding_id the duplicate never appeared on their billing page,
    #     so they could not cancel the thing they were being charged for
    #   - anyone who had ever held an account got a 3-day trial while every page on the site
    #     promised a free month, so a venue coming back after two years was charged in three days
    #   - checkout stopped pricing off the postcode, and the card link and the HQ welcome email
    #     did not, so a Queensland venue we onboarded by hand paid $3.00 while the identical one
    #     that signed itself up paid $2.50. That is the SECOND time those two paths have been
    #     left behind by a pricing change; see the comment above vpaFoundingStateOk.
    #
    # The test RUNS handleCheckout and vpaFireHqWelcome with only global fetch replaced, so the
    # real query, the real trial arithmetic and the real form sent to Stripe are all exercised,
    # and it reads the assertions back out of that form. Proved against four mutations.
    if which in ('both', 'venueplay'):
        head('D. Signing up: the free month, and one bill per person')
        t = os.path.join(ROOT, 'tools', 'test-checkout-trial-and-duplicates.js')
        if not os.path.isfile(t):
            ok('the signup billing test exists', False,
               why='tools/test-checkout-trial-and-duplicates.js is missing, so nothing is '
                   'checking that one email cannot open two subscriptions')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('one email, one bill, and the promised free month (%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-checkout-trial-and-duplicates.js. This guards money at '
                   'the front door: a duplicate subscription the venue cannot see to cancel, a '
                   'charge landing three days after we promised a free month, or two prices for '
                   'the same venue depending which link they came through')

    # ASKING US TO STOP HAS TO ACTUALLY STOP US.
    #
    # Found 17 Sep 2026. Unsubscribing WORKED: /unsubscribe wrote a row to vp_unsubscribes and a
    # live test landed one. Then nothing anywhere read it. Not the venue marketing export, and not
    # the outreach tools either, despite a comment in the Worker saying the outreach tools did. So
    # a venue could click unsubscribe in one of our emails and appear on the very next list we used
    # to market to them. That is the Spam Act, and it is the only fault on this platform that
    # carries a fine rather than an apology.
    #
    # The test RUNS vpaHandleVenueMarketingExport with only global fetch replaced, so the real
    # query, the real matching and the real CSV are exercised. It also checks the export FAILS
    # CLOSED: vpaSelect answers [] for any non-2xx, so a database wobble would otherwise read as
    # "nobody has ever unsubscribed" and hand over every one of them. Proved against four
    # mutations, including failing open and matching case-sensitively.
    if which in ('both', 'venueplay'):
        head('D. Asking us to stop actually stops us')
        t = os.path.join(ROOT, 'tools', 'test-unsubscribe-is-honoured.js')
        if not os.path.isfile(t):
            ok('the unsubscribe test exists', False,
               why='tools/test-unsubscribe-is-honoured.js is missing, so nothing is checking that '
                   'an opt-out keeps people off the marketing list')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('an unsubscribe keeps them off the marketing list (%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-unsubscribe-is-honoured.js. This is the Spam Act one: '
                   'marketing to somebody who has withdrawn consent is the single fault here that '
                   'costs money in a fine rather than an apology')

    # A VENUE ONLY KEEPS WHAT IT AGREED TO KEEP, WHICHEVER DOOR THE PLAYER CAME THROUGH.
    #
    # Found 17 Sep 2026. There were two doors and only one asked. /capture read vp_venue_settings
    # and wrote only the fields a venue had switched on. /join read the settings NOT AT ALL and
    # assigned the request straight onto the player row. The join screen only renders enabled
    # fields, so nothing looked wrong, but the screen is not the gate: a crafted POST wrote an
    # email, a mobile, a postcode and a marketing_optin WITH a consent timestamp for a venue that
    # collects none of it. That walks straight round migration 43/82, which exists to stop an
    # account harvesting a room unless its contact domain reads like a real venue.
    #
    # Both doors now call one gatedCapture(). The test RUNS it out of the shipped Worker and
    # checks it fails CLOSED: sbGet answers [] on any non-2xx, so a database wobble must mean
    # "collect nothing", never "collect everything". Proved against four mutations.
    if which in ('both', 'venueplay'):
        head('D. A venue only keeps the player data it agreed to keep')
        t = os.path.join(ROOT, 'tools', 'test-collection-gate.js')
        if not os.path.isfile(t):
            ok('the collection gate test exists', False,
               why='tools/test-collection-gate.js is missing, so nothing is checking that a join '
                   'cannot write player data a venue never switched on')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('no join can write player data the venue never switched on (%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-collection-gate.js. Player contact data ranks with billing '
                   'and the games working, and a fault here does not look like a fault: nothing '
                   'breaks and a room full of people are simply on a list nobody agreed to')

    # WHAT A MANAGER GETS WHEN NOBODY SAID.
    #
    # vpbCan is `!o.perms || o.perms[key] !== false`, so an ABSENT permission reads as GRANTED,
    # and both places that normalise a permissions object wrote players_optin the same generous
    # way. Right for advertising, raffles and adding hosts: reversible, worst case a changed promo
    # slide. Wrong for a venue's customer list, where the worst case is a duty manager or a
    # travelling host walking off with a room full of contact details and nobody noticing, because
    # nothing breaks. Dean, 17 Sep 2026: player data ranks with money and the games working.
    #
    # The test pulls EVERY permissions normaliser out of the Worker by shape and runs them all, so
    # fixing one copy and leaving the other goes red. That half-fix is this repo's oldest failure
    # mode and the mutation run proves this check catches it.
    if which in ('both', 'venueplay'):
        head('D. A manager is not handed the customer list by default')
        t = os.path.join(ROOT, 'tools', 'test-manager-permissions.js')
        if not os.path.isfile(t):
            ok('the manager permission test exists', False,
               why='tools/test-manager-permissions.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('player-data permission needs an explicit tick, in every copy (%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-manager-permissions.js. An absent permission must not '
                   'grant a manager a venue customer list')

    # EVERY WALL IN A VENUE ON THE SAME SLIDE (Dean, 25 Oct 2026: "the TVs were running on a different
    # slide each"). Each TV used to count slides from the moment it was switched on, so two walls drifted
    # apart. Now each one reads the slide off the clock (adSlotAt), so every screen agrees whenever it
    # was turned on. The test runs the real function out of tv.html.
    if which in ('both', 'venueplay'):
        head('D. Every TV in a venue shows the same slide at the same time')
        t = os.path.join(ROOT, 'tools', 'test-tv-slides-in-step.js')
        if not os.path.isfile(t):
            ok('the TV slides-in-step test exists', False, why='tools/test-tv-slides-in-step.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120, cwd=ROOT)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('every TV in a venue shows the same slide at the same time (%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-tv-slides-in-step.js. Each wall must read its slide off the clock')

        # A WOKEN WALL REJOINS THE CLOCK, AND /screen-check CAN TELL THAT FROM A RESTART (27 Oct 2026).
        # Live at 09:08 on wellshot-hotel the screen check called a legitimate clock-synced advance a
        # restart and refused a deploy. The suite runs the real startAds across a boundary and the
        # real wakeVerdict over what is lit.
        head('D. Waking a TV rejoins the clock; the screen check knows a restart from an advance')
        t = os.path.join(ROOT, 'tools', 'test-screen-check-wake.js')
        if not os.path.isfile(t):
            ok('the screen-check wake test exists', False, why='tools/test-screen-check-wake.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120, cwd=ROOT)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('a woken wall rejoins the clock, and the screen check knows a restart from an advance (%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-screen-check-wake.js. startAds must land on the clock\'s slot after a wake, and '
                   'screen-check.html\'s wakeVerdict must pass that slot or the one before it and fail slide one')

    # THE TOUR CARDS NEVER SAY "COMING SOON" WHILE SHOWS ARE ON SALE (27 Oct 2026).
    # The flake log caught touring-cards.test.py red once with "after 120 s the page showed: COMING
    # SOON" at load 3.7, green on retry. That was the page, not the rig: gflamtouring.com.au's
    # homepage and current-tours page started as the Coming Soon card and replaced it only when BOTH
    # database reads came back, with no timeout, no retry, the error swallowed, and a failed shows
    # read counted as "no shows" (which auto-hid the tour). A slow phone or a database blip read
    # "new tours are being announced soon" to a real visitor while tickets were on sale. The suite
    # RUNS the real loader out of both pages under jsc with stalled, failing and 500 reads.
    head('D. The tour cards say loading, retry once, and tell the truth')
    t = os.path.join(ROOT, 'tools', 'test-touring-cards-loader.js')
    if not os.path.isfile(t):
        ok('the tour cards loader test exists', False, why='tools/test-touring-cards-loader.js is missing')
    else:
        r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120, cwd=ROOT)
        out = ((r.stdout or '') + (r.stderr or '')).strip()
        bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
        n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
        ok('the tour cards say loading, retry once and tell the truth; Coming Soon only when nothing is on (%d checks)' % n,
           passwording.judged_pass(r.returncode, out) and not bad,
           detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
           why='run jsc tools/test-touring-cards-loader.js. touring/index.html and current-tours.html must say loading '
               'until the database answers, give a read TC_FETCH_MS and try once more, write Coming Soon only when '
               'the database answered with nothing on, and say "we couldn\'t load what\'s on" after two failures')

    # NEVER COLLECT WHAT YOU WILL NOT HAND BACK.
    #
    # Two gates asked the same question with two different word lists: collecting is gated on the
    # contact EMAIL DOMAIN (migration 43, widened by 82), exporting was gated on the VENUE NAME
    # with a shorter list. Eleven words were on one and not the other, so The Mini Bar could
    # collect its customers' details on its own domain and was then refused its own list back. We
    # hold their data and will not give it to them, which reads as keeping it deliberately.
    #
    # The test lifts the real regexes AND the real decision line out of the Worker, and reads
    # migration 82's word list straight out of the SQL, so the two cannot drift again. It also
    # pins the anchoring SPLIT: migration 82 leaves the original words loose on purpose and
    # anchors only the new ones, and an export gate stricter than the collection gate is the same
    # fault in the other direction.
    if which in ('both', 'venueplay'):
        head('D. Never collect what you will not hand back')
        t = os.path.join(ROOT, 'tools', 'test-optin-export-gate.js')
        if not os.path.isfile(t):
            ok('the opt-in export gate test exists', False,
               why='tools/test-optin-export-gate.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('anything a venue may collect, it may also download (%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-optin-export-gate.js. If you change the words in one gate, '
                   'change them in the other: venueplay-backend/supabase/venueplay-82-*.sql and '
                   'VPA_VENUE_WORDS_LOOSE/ANCHORED in the Worker')

    # AN OPT-IN A VENUE CANNOT SEE MUST BE ONE A VENUE IS TOLD ABOUT.
    #
    # Broadcast bingo has no session, so a capture arriving without a player token cannot be
    # vouched for and is stored, marked during_game false, and left out of v_vp_player_optins.
    # That exclusion is correct and stays: an unverifiable opt-in is a Spam Act problem for the
    # VENUE. What was wrong is that nobody was told. The venue collected details, somebody really
    # consented, and the list simply did not contain them. As at 17 Sep 2026, 9 of 30 captures
    # arrive with no token, so it is about a third of them the day a venue switches collection on.
    if which in ('both', 'venueplay'):
        head('D. A venue is told what its opt-in list is not showing')
        t = os.path.join(ROOT, 'tools', 'test-optin-held-back.js')
        if not os.path.isfile(t):
            ok('the held-back opt-in test exists', False, why='tools/test-optin-held-back.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('held-back opt-ins are counted and reported, never silent (%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-optin-held-back.js. A venue that collected details and '
                   'sees an empty file concludes the product does not work')

    # A FAILED PAGE MUST NOT READ AS THE END OF THE LIST.
    #
    # vpaSelectAll was built on vpaSelect, which returns [] on any non-2xx. A paging loop reads
    # [] as "no more pages", so one transient Supabase error halfway through an opt-in export
    # handed the venue a SHORT copy of its own customer list and reported success. Proved on
    # 18 Sep against the old code: a failure on page two returned 1000 rows out of 2500 and the
    # export said count=1000. The empty file this replaced was at least noticeable. A wrong one
    # is not. Player data is tier one.
    if which in ('both', 'venueplay'):
        head('D. A failed page is not the end of the list')
        t = os.path.join(ROOT, 'tools', 'test-optin-fails-closed.js')
        if not os.path.isfile(t):
            ok('the fail-closed paging test exists', False,
               why='tools/test-optin-fails-closed.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('a failed page throws instead of truncating the export (%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-optin-fails-closed.js. A short customer list with no '
                   'error is worse than no list at all: nobody questions it')

        # AN ARCHIVED VENUE MUST LET GO OF THE HOST.
        #
        # Dean, 18 Sep: "the GFLAM group has the Mini Bar loaded but says the games are on
        # hold at the moment again." A fix shipped that morning and did not fix it, because
        # pickVenue() only ever had venue IDS and vp_venue_staff comes back UNORDERED: when
        # the archived venue happened to sit first, the host landed right back on it. Same
        # user, same data, different outcome depending on Postgres row order. The same fix
        # also broke HQ "View as", because hq.html stores an id then NAVIGATES, so a
        # deliberate choice arrived looking exactly like a restore.
        #
        # This suite runs the SHIPPED vp-session.js and controls the staff-row order, which
        # is the whole bug. Every check here was watched go red against the broken build.
        # A FAILED READ MUST NOT PUT A VENUE IN THE DARK.
        #
        # The nightly sweep decides "have they played since they cancelled?" from two
        # reads, and they used vpaSelect, which returns [] on ANY non-2xx. One 503 at
        # 3:30am and every cancelling venue read as "never played again" and was switched
        # off. The reads were also unpaged over 90 days across every venue. Reverting to
        # the old code archives the test venue in both cases, which is what these checks
        # were watched doing before the fix.
        # OUR OWN CHECKS MUST NOT BE COUNTED AS VISITORS.
        #
        # verify-live.py drives a REAL browser through three live pages every run and waits
        # forty seconds on each. GA4 filters known spiders; it cannot filter us, and to it
        # that is the most engaged visitor of the day. vp-analytics.js drops the tag when
        # navigator.webdriver is set, which travels with the robot rather than with an IP.
        head('D4. Analytics ignores our own robots')
        t = os.path.join(ROOT, 'tools', 'test-analytics-ignores-robots.js')
        if not os.path.isfile(t):
            ok('the analytics robot-guard test exists', False,
               why='tools/test-analytics-ignores-robots.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('a real visitor is counted, an automated browser is not (%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and n > 0 and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-analytics-ignores-robots.js. Our own live checks '
                   'inflating the numbers makes every marketing decision off them wrong')

        # A club over 1,000 members saw the first 1,000 on the host console and nothing
        # said so. PostgREST stops there silently. The DRAW was always right, because it
        # runs server side, which is what hid this: the console lied while the draw was
        # correct, so there was no reason to doubt either.
        head('D5. The members console shows every member')
        t = os.path.join(ROOT, 'tools', 'test-members-paged.js')
        if not os.path.isfile(t):
            ok('the member paging test exists', False,
               why='tools/test-members-paged.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('a club past 1,000 members sees all of them (%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and n > 0 and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-members-paged.js. A member the host cannot see '
                   'is a member who cannot be drawn, and the screen gives no hint')

        # A PAGED READ WITH NO ORDER IS NOT STABLE. Postgres makes no promise about row
        # order without one, so LIMIT/OFFSET across pages can repeat a row and skip
        # another. Eight of the fourteen sbGetAll calls had no order on 19 Sep, including
        # the vp_cards, vp_players and vp_games reads that feed the who-played counter,
        # which is what BILLS a venue. A skipped row there is a player who was never
        # counted, and nothing anywhere would have said so.
        # Sixteen handlers did a bare `await request.json()`. That rejects on a
        # malformed body, and the top-level catch turned it into a 500 "Something went
        # wrong": reads as our fault, says nothing, and it is almost always our own
        # front end sending the bad body.
        # The draw filters parked_at=is.null, so a parked question can never come up,
        # but retagSetCount counted them anyway. "General Knowledge" advertised 1,169
        # questions to a host when 1,158 were playable.
        # listVenues is the venue list behind HQ and behind the venue picker on every
        # console, and it was unpaged. At a thousand venues HQ stops showing the ones
        # past it, silently: the same fault sbGetAll's header describes, where venues
        # past the ceiling resolved to nothing and their screens said "not linked to
        # an account".
        # The 90-day purge has NO UNDO. Until 20 Sep 2026 the HQ status handler never
        # stamped closed_at on archive (players kept for ever) and never cleared it on
        # reactivation (a live customer one failed card away from the 3am purge).
        # The group welcome went out with a raw {{VENUE_BLOCKS}} tag and no venues, and every
        # welcome handed over a bare /tv link naming no venue. Both on a customer's first day.
        # Three things that FAILED OPEN: unreadable manager permissions read as owner, a
        # player-typed formula ran in the venue's spreadsheet, the contact form had no limits.
        # Rated CRITICAL by the audit of 20 Sep 2026. A winner's "You won, show the host"
        # screen was wiped inside thirty seconds by ordinary heartbeat traffic, and the BINGO
        # button came back to life on a finished game. The fault lives BETWEEN the console and
        # the phone page, so this runs the two REAL pages against each other.
        # One wifi blip deafened four of the five game screens for the rest of the night: the
        # retry re-subscribed the SAME channel object, which supabase-js forbids, so it threw
        # inside its own timer and never tried again.
        # D17: members-draw resolve took the winner from the request, its duplicate test was a
        # stopwatch that was wrong both ways, and a raffle reload re-armed a claimed prize.
        # Two money faults from the audit of 20 Sep 2026 that nothing ran. "Keep this venue"
        # wrote the venue ACTIVE before Stripe agreed and rolled back only one of the fields,
        # and a Stripe event that threw was answered "already handled" on its retry, so a paid
        # signup got no venue and Stripe stopped asking.
        # D21: one reveal made every phone in the room pull its score in the same instant, four
        # database trips each: 160 calls in a second from one 40 player room.
        head('D21. One reveal is not 160 database calls')
        t = os.path.join(ROOT, 'tools', 'test-score-pull-is-shared.js')
        if not os.path.isfile(t):
            ok('the score pull test exists', False, why='tools/test-score-pull-is-shared.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120, cwd=ROOT)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('a room shares one leaderboard read, and nobody sees another question\'s numbers',
               passwording.judged_pass(r.returncode, out) and n >= 11 and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-score-pull-is-shared.js. The gateway sustains about 50 calls a '
                   'second for the whole platform; two rooms revealing together stalled every venue')
        phone = io.open(os.path.join(ROOT, 'venueplay', 'app', 'trivia', 'play.html'), encoding='utf-8').read()
        a = phone.find('function showResult(')
        b = phone.find('\n  // ---- win celebration', a)
        body = phone[a:b] if a >= 0 and b > a else ''
        ok('the phones do not all ask in the same instant, and say which question they mean',
           bool(body) and 'Math.random()' in body and 'setTimeout(function(){' in body
           and '"&q="' in body and '&last=0' in body
           and body.find('setTimeout(function(){') < body.find('playerGet(_url)'),
           why='venueplay/app/trivia/play.html showResult() must stagger its /player/score pull and '
               'send &q=. Without the stagger every phone misses the warm copy together')

        # D25: two pieces of customer copy that were simply wrong, both found by the audit of
        # 20 Sep 2026. Ten sales pages said extra players "just join at the same per-player rate"
        # when they are $2 a head for the night, and the live contract's clause 2 had lost its
        # subject when the word "founding" was deleted from it: "2. offer" and " pricing is
        # offered by invitation".
        head('D25. What we promise on the sales pages and in the Terms is what we charge')
        import glob as _glob
        pages = sorted(_glob.glob(os.path.join(ROOT, 'venueplay', '*.html')))
        wrong = [os.path.basename(f) for f in pages
                 if 'same per-player rate' in io.open(f, encoding='utf-8').read()]
        ok('no page says extra players join "at the same per-player rate" (%d pages read)' % len(pages),
           len(pages) >= 10 and not wrong, detail=', '.join(wrong[:5]),
           why='extras are $2 each for that night, host approved. The plan rate is per MONTH')
        terms = io.open(os.path.join(ROOT, 'venueplay', 'terms.html'), encoding='utf-8').read()
        starts = re.findall(r'<(?:h2|p)[^>]*>\s*(?:\d+\.\s*)?([a-z][a-z]+)', terms)
        # "venueplay" is the name, written lowercase even at a sentence start (Dean, 1 Nov 2026).
        starts = [w for w in starts if w != 'venueplay']
        ok('no heading or paragraph of the Terms starts with a lower-case word',
           len(re.findall(r'<h2', terms)) >= 8 and not starts, detail=', '.join(starts[:4]),
           why='a sentence that starts in lower case in a contract has had its subject deleted. '
               'Clause 2 read "2. offer" and " pricing is offered by invitation" for four days')

        # D26: the privacy policy described a product that collects "a name only". It also holds
        # every club member's name, a device identifier and a hashed IP on every player, pointed
        # at the Cookies section for its contact address, and promised a removal button that
        # does not exist. Audit, 20 Sep 2026.
        head('D26. The privacy policy describes what is actually collected')
        pol = io.open(os.path.join(ROOT, 'venueplay', 'privacy.html'), encoding='utf-8').read()
        heads = re.findall(r'<h2[^>]*>\s*(\d+)\.\s*([^<]+)', pol)
        contact = [n for n, t in heads if 'contact' in t.lower()]
        cited = set(re.findall(r'address in section (\d+)', pol))
        ok('every "address in section N" points at the section that is really Contact us',
           bool(contact) and bool(cited) and cited == set(contact),
           detail='cites %s, Contact us is %s' % (sorted(cited), contact),
           why='privacy.html sent people to the Cookies section for our address')
        ok('it discloses members lists, the browser identifier and the hashed address, and never says "a name only"',
           'Members lists' in pol and 'random identifier' in pol and 'hashed' in pol and 'name only' not in pol,
           why='the join handler stores device_id and ip_hash on every player, and a members import '
               'stores a name for people who never open VenuePlay. The policy has to say so')
        ok('it does not promise that a venue can remove a player itself, which no screen can do',
           'the venue can remove them from its list' not in pol,
           why='there is no remove-a-player control. Until there is, the policy says we do it')

        # D30: the audit replaced the money suite with one line that printed ALL 0 CHECKS PASSED
        # and the gate stayed green; it added a failing suite nobody wired in and the gate stayed
        # green. This does not trust what a suite says: it runs every one and counts.
        head('D30. No suite has been gutted, shrunk, deleted or added unseen')
        t = os.path.join(ROOT, 'tools', 'check-suite-ledger.py')
        if not os.path.isfile(t) or not os.path.isfile(os.path.join(ROOT, 'tools', 'suite-counts.json')):
            ok('the suite ledger and its checker exist', False, why='tools/check-suite-ledger.py or tools/suite-counts.json is missing')
        else:
            # --reuse: the suites this gate has ALREADY run are counted from the output it kept
            # (gatelib, 27 Oct 2026), so the fifteen Chrome suites no longer run a second time,
            # six at once, inside every gate. Only what the gate did not run itself is run here.
            # Suites a signed server record covers were judged against this same ledger by tools/gate-server.py.
            _elsewhere = os.path.join(_SUITE_OUT_DIR, 'judged-elsewhere.txt')
            io.open(_elsewhere, 'w', encoding='utf-8').write(''.join('tools/%s\n' % c for c in sorted(_CHROME_COVERED)))
            r = subprocess.run([sys.executable, t, '--reuse', _SUITE_OUT_DIR] + (['--skip-chrome'] if SKIP_CHROME else [])
                               + (['--judged-elsewhere', _elsewhere] if _CHROME_COVERED else []),
                               capture_output=True, text=True, timeout=900, cwd=ROOT)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            m = re.search(r'(\d+) suites ran (\d+) checks', out)
            ok('every suite still runs at least the checks the ledger recorded',
               r.returncode == 0 and not bad and bool(m) and int(m.group(1)) >= 100,
               # Every failing suite is NAMED, past the first three in full: one Worker fault can fail five
               # suites, and a line that named only three hid the rest (prove-checks read them as blind).
               detail=('; '.join(b[:120] for b in bad[:3]) + ('' if len(bad) <= 3 else '; also: ' + ', '.join(
                   (b.split() + ['', ''])[1] for b in bad[3:])) if bad else (m.group(0) if m else out[-120:])),
               why='run python3 tools/check-suite-ledger.py. If a suite was shrunk ON PURPOSE, run it '
                   'with --update and commit the ledger: the diff is the record that it was a decision')

            # D211 (12 Nov 2026, INBOX 270): release.py pushed 606b3959 with this gate green, then the deploy
            # tool's fast gate refused the Workers because tools/test-try-demo-billing.js ended "All 22 checks
            # passed" and that reader knew two other shapes. Pages went live on old Workers and was rolled
            # back by hand. Every reader now asks tools/passwording.py, and every suite ends on a line it
            # reads: the ledger run above judges each passing suite's LAST line and prints a WORDING line for
            # each one that does not. A new suite that ends any other way is red here the day it is added.
            head('D211. Every suite ends on a line the one pass judge reads, so no gate reader can call it red')
            wording = [l.strip()[8:] for l in out.splitlines() if l.strip().startswith('WORDING ')]
            mw = re.search(r'wording: (\d+) passing suite\(s\) read, (\d+) end on a line', out)
            ok('every suite ends on ALL N CHECKS PASSED (or another line tools/passwording.py reads)',
               bool(mw) and int(mw.group(1)) >= 100 and int(mw.group(2)) == 0 and not wording,
               detail=(mw.group(0) if mw else 'the ledger printed no wording line'),
               why=('; '.join(w[:140] for w in wording[:3]) + ('' if len(wording) <= 3 else '; also: ' + ', '.join(
                   w.split(' :: ')[0] for w in wording[3:]))) + '. Make the suite print "ALL N CHECKS PASSED" as its last line'
                   if wording else 'tools/check-suite-ledger.py did not report the wording count')

        # D24: HQ said "Screen ok" about a screen that had been silent for 29 hours, because the
        # page never refreshed. Dean found it by asking "is that right?", 21 Sep 2026.
        head('D24. HQ does not keep saying "Screen ok" about a screen that has gone quiet')
        hq = io.open(os.path.join(ROOT, 'venueplay', 'app', 'hq.html'), encoding='utf-8').read()
        a = hq.find('function refreshScreens(')
        body = hq[a:hq.find('function loadAll(', a)] if a >= 0 else ''
        ok('the screen badges are re-read every minute, and say so when they cannot be',
           bool(body) and 'setInterval(refreshScreens, 60000)' in body and 'visibilitychange' in body
           and 'S._screenBadge(' in body and 'unknown()' in body and 'data-screenbadge' in hq
           and "screen_seen_at" in body,
           why='venueplay/app/hq.html must refresh [data-screenbadge] from vp_venues.screen_seen_at on '
               'a timer, with the SAME screenBadge() judgement, and paint "unknown" on a failed read')

        # D19 and D20: the audit made five careless edits to a Worker, one at a time, and the
        # whole local gate stayed green for every one of them.
        # D54: migration 106 reached Dean's SQL editor with a stray half-line in it (19 Oct 2026) and
        # stopped at "syntax error at line 294". Nothing in the gate had ever read a migration file.
        head('D54. Every migration file parses before anyone pastes it')
        t = os.path.join(ROOT, 'tools', 'check-migrations-parse.py')
        if not os.path.isfile(t):
            ok('the migration parse check exists', False, why='tools/check-migrations-parse.py is missing')
        else:
            r = subprocess.run([sys.executable, t], capture_output=True, text=True, timeout=120, cwd=ROOT)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            m = re.search(r'(\d+) migration file\(s\) read', out)
            ok('every migration file has its quotes closed, brackets matched and statements ended',
               r.returncode == 0 and not bad and bool(m) and int(m.group(1)) >= 100,
               detail=('; '.join(b[:160] for b in bad[:3]) if bad else (m.group(0) if m else out[-120:])),
               why='run python3 tools/check-migrations-parse.py. A migration that does not parse stops in the SQL '
                   'editor with nothing changed, on the night it was needed')

        # D55 (INBOX 217, Dean 11 Nov 2026): Dean runs migrations EARLY, so every migration this release
        # ADDS must already be on the live database before the push. The "NOT RUN" comment in a file is
        # never trusted: tools/check-migrations-live.py reads what each new migration creates and asks the
        # live database, read-only (GET selects, limit 1, and the REST schema document for functions).
        # THE ONE PRODUCTION QUESTION IN THE LOCAL HALF, on purpose: it has to be asked before the push,
        # and the pre-push hook runs --local. It asks nothing when the branch adds no migration (main
        # itself, after a release), and nothing in a prove-checks copy (no .git, so a note, never a pass).
        # Its logic is proven without a network by tools/migrations-live.test.py.
        head('D55. Every migration this release adds is already live')
        t = os.path.join(ROOT, 'tools', 'check-migrations-live.py')
        if not os.path.isdir(os.path.join(ROOT, '.git')) and not os.path.isfile(os.path.join(ROOT, '.git')):
            note('every migration this release adds is already on the live database',
                 'SKIPPED, not a git checkout: nothing to compare with origin/main')
        elif not os.path.isfile(t):
            ok('every migration this release adds is already on the live database', False,
               why='tools/check-migrations-live.py is missing')
        else:
            try:
                r = subprocess.run([sys.executable, t], capture_output=True, text=True, timeout=300, cwd=ROOT)
                out = ((r.stdout or '') + (r.stderr or '')).strip()
                rc = r.returncode
            except Exception as e:
                out, rc = 'could not run it: %s' % type(e).__name__, 1
            lines = out.splitlines()
            bad = [l.strip()[4:].strip() for l in lines if l.strip().startswith('FAIL')]
            unseen = [l.strip() for l in lines if 'cannot be probed (' in l]
            m = re.search(r'(\d+) of (\d+) checks passed', out)
            for u in unseen:
                note('a migration REST cannot see', u[4:].strip()[:160])
            ok('every migration this release adds is already on the live database',
               rc == 0 and not bad and bool(m) and m.group(1) == m.group(2),
               detail=(m.group(0) if m else (lines[-1][:120] if lines else 'no output')),
               why=('; '.join(b[:200] for b in bad[:3]) if bad else (lines[-1][:160] if lines else 'no output'))
                   + '. Run python3 tools/check-migrations-live.py')

        # D212 (12 Nov 2026, INBOX 278): the members list download a left venue sees shipped asking vp_members for
        # "number" (the column is member_number). The LIVE half's column check caught it after the push. This is the
        # same extraction (tools/check-columns.py) checked before the push, with no network, against
        # venueplay-backend/supabase/COLUMNS-BASELINE.json (written from live by dump-rls-baseline.py) plus the
        # columns the repo's migrations add. Its own proof is built in: it stops if the baseline does not read
        # vp_members.member_number as real and "number" as not.
        head('D212. Every column the code names exists in the schema written down (before the push)')
        t = os.path.join(ROOT, 'tools', 'check-columns.py')
        if not os.path.isfile(t):
            ok('every column the code names exists in the column baseline or a migration', False,
               why='tools/check-columns.py is missing')
        else:
            r = subprocess.run([sys.executable, t, '--local'], capture_output=True, text=True, timeout=120, cwd=ROOT)
            out = re.sub(r'\033\[[0-9;]*m', '', (r.stdout or '') + (r.stderr or '')).strip()
            summ = [l.strip() for l in out.splitlines() if ' present,' in l]
            miss = [l.strip() for l in out.splitlines() if 'MISSING' in l and ' present,' not in l or 'NO TABLE' in l or 'STOP' in l]
            ok('every column the code names exists in the column baseline or a migration',
               r.returncode == 0 and bool(summ),
               detail=(summ[0] if summ else ''),
               why=(('; '.join(miss[:3]) if miss else (out.splitlines()[-1][:120] if out else 'no output'))
                    + '. Run python3 tools/check-columns.py --local. A real new column: add its migration, or re-dump '
                      'with python3 venueplay-backend/tools/dump-rls-baseline.py after it runs'))

        head('D20. A host route cannot lose its staff check, nor a draw its generator')
        t = os.path.join(ROOT, 'tools', 'check-worker-guards.py')
        if not os.path.isfile(t):
            ok('the worker guards check exists', False, why='tools/check-worker-guards.py is missing')
        else:
            r = subprocess.run([sys.executable, t], capture_output=True, text=True, timeout=120, cwd=ROOT)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('every host route checks the login and the venue, draws use crypto, big tables are paged',
               r.returncode == 0 and n >= 40 and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run python3 tools/check-worker-guards.py. Any signed-in host drawing any '
                   'venue\'s raffle, or a draw on Math.random, ships with a green gate otherwise')

        # 19 Oct 2026, Dean: "it has to be perfect and nothing can change those OLGR settings".
        head('D30. The regulated bingo code (VP-DRAW) cannot change silently')
        t = os.path.join(ROOT, 'tools', 'regulated.py')
        if not os.path.isfile(t):
            ok('the regulated bingo code matches its manifest and its version', False, why='tools/regulated.py is missing')
        else:
            r = subprocess.run([sys.executable, t, '--check'], capture_output=True, text=True, timeout=120, cwd=ROOT)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip()[5:] for l in out.splitlines() if l.strip().startswith('FAIL')]
            ok('the regulated bingo code matches its manifest and its version', r.returncode == 0 and not bad,
               detail=('; '.join(bad[:2]) if bad else out.splitlines()[-1][:120] if out else ''),
               why='the draw, the tickets, the claim rule or the tablet fallback switch changed without its version being '
                   'raised and tools/regulated-manifest.json regenerated in the same commit. Run python3 tools/regulated.py --update '
                   'after raising the version in BOTH halves of vp-draw.js')

        for label, fn, title, floor, why in (
            # D50 to D52: the venue logo, banked by Dean 7 Aug 2026 and built 16 Oct 2026 (migration 102).
            ('D50. A venue logo goes up through the Worker, as a real PNG or WebP of 1MB or less',
             'test-venue-logo-upload.js',
             'owner or advertising manager only; the bytes decide the type; oversize, JPEG, GIF and SVG refused; screen-save takes no pasted address', 45,
             'The logo is painted on every TV the venue has and on the public homepage. A host '
             'setting it, an SVG with script in it, or any pasted address reaching strangers ships green otherwise'),
            ('D51. The Trusted by strip shows the live venues HQ chose, and nothing below six',
             'test-trusted-logos.js',
             'only venues HQ switched on, active, with our stored logo; test venues never; fewer than six paints nothing', 40,
             'Dean, 20 Oct 2026: "we should choose" (migration 111). A test venue, a venue HQ did not '
             'pick, a foreign logo address or one lonely logo on the homepage is this check going red'),
            # D66 and D67: HQ chooses the website logos, and Venue settings asks only what applies
            # (Dean, 20 Oct 2026; migration 111).
            ('D66. Only HQ owner and accounts admins choose whose logo is on our website, and every flip is audited',
             'test-logo-on-site-hq.js',
             'owner/accounts admins set show_logo_on_site with an audit row; staff, venue logins and strangers refused; the venue route answers 410', 18,
             'A venue putting itself on venueplay.com.au, or a website logo nobody can trace back to who chose it'),
            ('D67. Venue settings asks a venue only what its state needs, and musical bingo meets no bingo rule',
             'test-settings-asks-only-what-applies.js',
             'Game settings asks for a bingo permit only where the state needs one; musical bingo is its own kind; paid-off words by case; WA warning on raffles only', 19,
             'A venue clogged with legal questions that do not apply to it, or musical bingo stopped by a '
             'bingo rule (Dean: musical bingo is not bingo, in every state)'),
            # D56 and D57: the per-venue unlimited trivia and musical bingo switch (Dean, 19 Oct 2026,
            # for Deepwater Hotel; migration 107).
            ('D56. A venue HQ has given unlimited nights starts trivia and musical bingo any night; nobody else does',
             'test-unlimited-nights.js',
             'the game Worker and the console mirror skip the once-a-week rule only for weekly_limit_off true, and keep it before 107', 19,
             'A venue told it can run trivia twice a week refused at Start in front of a full room, or every '
             'venue let off the once-a-week rule, or a night lost to a 500 before migration 107 is run'),
            ('D57. Only HQ owner and accounts admins flip unlimited nights, and every flip is audited',
             'test-unlimited-nights-hq.js',
             'owner/accounts admins set it with an audit row; staff admins, venue logins and strangers are refused; only true/false', 17,
             'A venue switching its own limit off, or a switch nobody can trace back to who turned it on'),
            # D58 to D60: one more night from HQ, and picking up a running game from another device
            # (Dean, 20 Oct 2026: "it would be shit to not be able to fix something to let a venue play
            # a night on a night"; migration 110).
            ('D58. A one-night pass lets ONE more trivia or musical night start, then it is used up',
             'test-night-pass.js',
             'a waiting pass for the format opens one night inside the week and is spent by it; the week does not move; expired or used does nothing; the console agrees', 39,
             'A venue HQ let back in refused at Start in front of a full room, a pass that never runs out, '
             'or a pass night that pushes the next ordinary night back by days'),
            ('D59. Only HQ owner and accounts admins give a one-night pass, and every pass is audited',
             'test-night-pass-hq.js',
             'owner/accounts admins grant and cancel with an audit row; staff admins, venue logins and strangers are refused; three formats only', 23,
             'A venue giving itself extra nights, or a pass nobody can trace back to who gave it'),
            ('D61. On slow wifi a new device keeps asking whether a game is running, and offers to pick it up when one turns up',
             'test-pickup-retry.js',
             'a slow first answer is asked again on a backoff until one answer or the host moves on; a game found late gets the same question, on both consoles', 25,
             'A host on a new tablet left on the setup screen with the room seated because the first lookup timed '
             'out, or a background task that asks for the rest of the night'),
            ('D60. A running quiz or musical game can be picked up from any device, by staff, and the old console stands down',
             'test-console-pickup.js',
             'staff at the venue find its running game and the open question; a pickup is recorded per format; a replaced console stands down only when the Worker says so', 53,
             'A dead tablet leaves the host on a fresh setup screen with the room seated, another venue\'s '
             'quiz is picked up, or two consoles run one quiz'),
            # D70: Tugun Bowls Club's logo and slides went with no record of when or who (21 Oct 2026;
            # migration 114). The database half is proven by the migration's own self-test and by
            # tools/screen-history-sql.test.py (section C).
            ('D70. A venue\'s screen never changes or vanishes without a record, and HQ can put any version back',
             'test-screen-history.js',
             'every logo and slide write names who wrote it and is audited before and after; HQ reads the history, never a venue; owner/accounts restore exactly; nothing deletes a stored picture or logo', 60,
             'A logo or a set of slides changed or gone with nobody able to say when or who, a venue '
             'reading or rewriting its own history, or a restore that is not the version it says it is'),
            # D71: HQ's Audit tab as a search, billing lines named and folded, and a Reactivate that
            # charges nobody (Dean, 21 Oct 2026). The page itself is run by hq-tabs-in-chrome.test.py.
            ('D71. HQ\'s audit search filters and pages on the server, billing lines name their venue, and Reactivate only invites',
             'test-audit-search.js',
             'owner/accounts only; venue, dates, kind and who narrow on the database; cursor pages lose and repeat nothing; declines fold to one named line; invite-back changes no venue and calls no Stripe', 50,
             'An audit screen that loads the whole table, a filter that is ignored, a page that repeats or skips '
             'entries, a declined card with no venue on it, or a Reactivate button that bills a card its owner stopped'),
            # D80 and D81: number bingo hidden for SA and NT pubs, the HQ switch, the signup ask and the
            # welcome email variant (Dean, 22 Oct 2026; migration 116). Musical bingo is not bingo.
            ('D80. Number bingo is hidden for SA and NT pubs by one rule, and they are told so from signup on',
             'test-sant-bingo.js',
             'the console, both Workers and the signup page agree on every venue; HQ switch audited; the signup tick makes one ticket; the welcome email says it; SA and NT members and raffle rules', 48,
             'An SA or NT pub shown bingo it cannot lawfully run, a club or a QLD pub losing bingo, a welcome '
             'email promising bingo, or a switch nobody can trace back to who turned it on'),
            ('D81. The game Worker refuses a number bingo session and draw for an SA or NT pub, and nothing else',
             'test-sant-bingo-game.js',
             'SA and NT pubs refused before anything is written; musical bingo, clubs, switched-on pubs and QLD play; no rollover at an SA pub; 15 minutes for an SA club', 26,
             'A stale tab or a typed request starts number bingo at an SA pub, or musical bingo or a club '
             'is refused in front of a full room'),
            # 21 Oct 2026 (Dean: a square logo "seems to be a bit small"): one rule in /app/vp-venuelogo.js
            # sizes every logo by its shape, equal area inside a height and width ceiling, on the TV and the phone.
            ('D52. The venue logo is painted only when the venue has one, sized by its shape, top-left and kept clear',
             'test-tv-logo-mark.js',
             'tv.html, the four game screens and the three phones size the logo by its shape with one rule, untappable, a vp-fit keep-out, and nothing with no logo', 110,
             'A square crest drawn at a third of a wordmark\'s size, a logo that covers a called number, the '
             'join code or the question, or a broken box on the wall of a venue with no logo, reaches a room full of people otherwise'),
            # D47 and D46: the compliance build of 15 Oct 2026 (Anisimoff Legal 9380, letters of
            # 1 and 8 Oct 2026). Dean: build everything the lawyer called prudent.
            # D82 and D83: the legal compliance matrix of 28 Oct 2026 (gaps 1, 6, 8 and 10), built on
            # fix/legal-gaps-28-oct. Musical bingo is never bingo; free bingo may be advertised.
            ('D82. A venue with no recorded acceptance of section 6 is asked once, and the record is the venue\'s own',
             'test-terms-acceptance-card.js',
             'owner or manager ticks section 6 once in the console and the billing Worker records who and when; a host is told, HQ View as cannot accept; nothing a game does is gated', 56,
             'A live venue with no record it ever accepted that it, not VenuePlay, conducts its games, or an '
             'acceptance written by somebody who is not the venue, is the exposure the 1 Oct letter (point 3) names'),
            ('D83. No state means no paid game, HQ finds those venues, a VIC permit can be marked checked, PartyPlay asks private use',
             'test-legal-gaps-28-oct.js',
             'a paid game with no known state starts free; HQ filters and badges venues that need a state; the VGCCC register check is HQ-only, VIC-only and names who and when; /start sends the private-use tick', 46,
             'A club charging for bingo with no state rules shown, a forged or stale "permit checked", or a '
             'PartyPlay sale with no private-use declaration is what this stops reaching a venue or a buyer'),
            # D84 and D85: HQ > Set up a prospect (Dean, 28 Oct 2026; migration 122), branch
            # feature/prospect-setup-28-oct. One action builds the venue and sends ONE email.
            ('D84. Set up a prospect builds a working venue and sends one email, with compliance pending and no login touched',
             'test-prospect-setup.js',
             'owner or accounts HQ only; refuses without email or postcode and creates nothing; account record at the founding price, email login, slides, terms_required, audit row; an existing login is never changed or linked; the email is on brand, from Dean, one button (a text-code sign-in for a mobile login), the price line, no instructions, a text part; the card link comes from the app for that venue only; the console holds the venue until ticked', 112,
             'A prospect venue whose compliance line HQ ticked for them, an email login that cannot sign in, a '
             'welcome with a dead link or the wrong state\'s bingo rule, or one venue\'s manager handed another venue'),
            ('D85. The game Worker starts no game at a prospect venue until the owner or a manager has ticked section 6',
             'test-prospect-terms-first-game.js',
             '/session, /host/game, /host/bingo/draw and the members draw refuse terms_first at a held venue; an ordinary or ticked venue is not held; a stranger learns nothing; a missing column holds nobody, a database fault is not swallowed', 17,
             'A page that skips the console card starts a game at a venue that never accepted it runs its own '
             'games, or a database blip stops every game in the country'),
            # D86: "Open your VenuePlay", the one-time sign-in link in the prospect welcome (Dean, 28 Oct
            # 2026; migration 123), branch feature/one-click-signin-28-oct.
            ('D86. The prospect welcome signs them in with one tap, once, and the sign-in page always opens on the mobile',
             'test-one-click-signin.js',
             'only the hash of a 32-byte random token is stored; one use, 90 days, one winner of two at once; unknown, used, expired and removed all get one identical answer; rate-limited, never logged; nothing sent before a tap; the 4 hour sign-out still applies; a spent link offers a new one, never an email form; /app opens on the mobile whatever the link or device says; a session already on the device (an HQ one) is dropped, so a venue link never lands in HQ', 58,
             'A sign-in link that works twice, for ever, for a stranger who guessed it, or for a mail scanner; a '
             'token readable from the database or a log; or a host sent to an email box they never gave us'),
            # D90: sign in with the mobile; the one-off link asks name and mobile first; resend (Dean, 29 Oct
            # 2026), branch feature/phone-signin-29oct.
            ('D90. A login with no mobile is asked its name and mobile first, and a spent link can be sent again',
             'test-phone-signin.js',
             'a login with no mobile is asked its name and mobile first, the mobile only through a verified phone change in the sign-in format; carry on for this sign-in only; a new link goes to the login\'s own email, retires older ones, one answer whatever happens, limited per network and per login; HQ resend is owner or accounts only; a login names only itself; the prospect welcome comes from and replies to hello@, signed by the sender_name the autopilot gives (checked: a plain name, one of our own mailboxes) or the team', 77,
             'A typo saved as the key to a venue\'s account, a host who can never sign in again after the 4 hour '
             'sign-out, a stranger told which addresses have a login, or one login renaming every member of staff'),
            # D93: Dean's Yes / No / Edit buttons on the prospect review email (Dean, 29 Oct 2026; migration 128),
            # branch feature/review-buttons. (D91 is claimed by feature/helpdesk-easier and feature/prospects-tab.)
            ('D93. Dean\'s Yes, No and Edit buttons record his choice once, from a signed link, and a mail scanner\'s GET does nothing',
             'test-review-buttons.js',
             'only the Mac\'s key registers, lists and marks; links signed over folder, action, expiry and round (Python vector), 7 days; a tampered, expired, old-round or unsigned link records nothing; a GET never writes and says what happens and when; one decision per round, a second tap changes nothing; an edit with a long dash or nothing in it is refused on the page; the Mac sees each decision until marked done, once; a held yes opens a new round; the pages show the Mac\'s recommendation and plain warnings, the Edit page\'s Postcode, Pub / Club and Login email boxes are checked and stored and handed to the Mac, and before migration 130 everything works as it did; each page has only the recommended button at the top (Edit when there is none), labelled Recommended, and all three at the bottom in the email\'s order, through the one form and the same signed links', 89,
             'A forwarded or guessed link sending a reply Dean never approved, a mail scanner approving a prospect '
             'by fetching the link, or one tap applied twice'),
            # D97: HQ removes a login that belongs to no other venue (Dean, 30 Oct 2026), branch feature/review-email-v2-30oct.
            # (D94 and D96 left free: another branch may be holding them.)
            ('D97. HQ removes a login only when it belongs to no other venue, only on an Owner\'s own tap that names the email',
             'test-remove-login-hq.js',
             'owner or accounts see a venue\'s logins and find one by email; only an Owner removes one; a login on another venue or a VenuePlay staff login is refused; the confirm must name its email (or "ending" and its last three digits); the staff row goes, then the Auth user, the row put back if Auth refuses, audited; a failed read never reads as "on no other venue"; the page never removes by itself, Cancel sends nothing, an archive asks about each removable login', 39,
             'A host at another venue locked out by an old test clean-up, a VenuePlay staff login deleted from a venue page, '
             'or a login removed without anyone tapping'),
            # D87: the prospect flow, version 2 (Dean, 28 Oct 2026; migration 124), branch feature/prospect-v2-28-oct.
            ('D87. A prospect\'s welcome waits for HQ\'s delay and can be stopped, and the app walks them through setup one step at a time',
             'test-prospect-welcome-v2.js',
             'a prospect\'s welcome is booked for HQ\'s delay and its link\'s 90 days start when it goes; cancel retires the link, send now sends a new one once; neither after its minute or by staff; the first run: mobile only after the texted code, the Terms tick, their TV and slides, a first game, their card, please call me; kept per venue', 101,
             'An email that lands the second a venue replied, a cancelled email whose button still signs in, a '
             'mobile put on a login nobody verified, or a guide that lets a venue past the Terms tick'),
            # D88: the prospect autopilot's one door (Dean, 29 Oct 2026), branch feature/prospect-autopilot.
            ('D88. The prospect autopilot sets up a prospect only with its key, on Dean\'s yes, and its welcome waits in HQ',
             'test-prospect-autopilot.js',
             'off until PROSPECT_AUTOPILOT_KEY is set; a wrong or missing key makes nothing; a dry run makes nothing; the same setup as HQ, recorded as the autopilot; its welcome booked 30 minutes out or more and cancellable in HQ; an existing login refused, a used mobile left off', 38,
             'A guessed key setting up venues, a dry run that made a login, or a welcome that reached a venue '
             'before Dean could stop it'),
            # D92: a prospect's free month, its card reminders and the pause (Dean, 29 Oct 2026; migration 127).
            ('D92. A prospect\'s free month starts at first sign-in, reminds them on its days, and pauses with the offer gone if no card',
             'test-prospect-free-month.js',
             'the month starts once at the first sign-in (never View as); reminders on day 3, 23 (a week out) and 30 (the last day) only, inside 8am to 5pm weekdays, weekends moved, one at a time, never twice; a card or a cancel stops them; no card at the end pauses the venue with its ads on; the offer held through the month and gone after the pause; cancel asks first; the pause screen says it', 48,
             'A reminder at 3am or on a Sunday, the same email twice, a venue switched off with a card on it, a '
             'scanner cancelling a venue, or a paused venue still charged the offer it lost'),
            # D1208: + Add someone on the People tab (Dean, 8 Dec 2026, Deepwater Hotel, one venue), branch queue/people-add-someone-8dec.
            # Numbered by its date so no other branch's next D number collides. No Worker change, no migration.
            # D1213: HQ Billing health leaves out our own venues (Dean 11 Dec 2026; builds/hq-test-venues-13dec.md). No migration.
            ('D1213. HQ Billing health: test and house venues are not in the list (unpaid extras too)',
             'test-hq-test-venues-13dec.js',
             "runs the billing Worker's GET /admin/billing-health on the rig: a test, house or TEST fixture venue's lines (unpaid extras too) go in own_lines, never lines; a real pub named Test stays; an account with one test and one real venue stays; a marks read that fails hides nothing; HQ folds own_lines under Show test and house venues", 12,
             'HQ chasing a test venue for money, or a real pub hidden from Billing health'),
            # D1214: HQ Billing tab counts group nights over plan, to check against invoices (Dean, 29 Oct 2026 counts; HQ review 14 Dec 2026 fault 2),
            # branch fix/hq-group-unbilled-count-14dec. Numbered by its date. No migration.
            # 15 Dec 2026 (waits on Dean's yes): + Mark billed / Undo billed per night (vp_admin_audit rows group_night_billed /
            # group_night_unbilled through POST /admin/audit, owner and accounts only); the count leaves out a night marked
            # billed, and no marks read means no badge. Same suite, 81 checks (sections 5 to 7). No migration.
            # Review follow-up: the badge says "not marked billed yet", the undo is "Undo billed", and the marks carry
            # detail.venue_id (test-audit-search.js runs the Audit tab side: filed under Billing, found by venue).
            ('D1214. HQ Billing tab counts group nights over plan to check against invoices, only when every night was read, kept 10 minutes',
             'test-hq-group-unbilled-count.js',
             'runs the game Worker\'s GET /admin/group-overage on the rig: a venue whose nights cannot be read, a night whose players cannot be read and a venue with more than 200 nights in the window each count as unchecked, never as nothing owed, and exactly 200 is whole; no grouped venues is 0 nights and an empty list; staff and non-admin logins refused; the real hq.html Billing tab count shows the 3 month number only when unchecked is 0, "N+" when some were not read, and no badge on an error, no answer, a bad list or an older Worker; its words and the list\'s heading say nights over plan to check against invoices, never not billed; a good count is kept in the tab 10 minutes and asked again after, an error or a bad kept value never kept or trusted, a refused sessionStorage still counts; owner and accounts only; Reporting adds up Billing', 81,
             'Money owed by a grouped venue sitting unseen, or a short count of it read as all of it'),
            ('D1208. People has one + Add someone: the role is asked, the venues only with two or more, and a one-venue pub can add a manager',
             'test-people-add-someone.js',
             'one + Add someone button on the People tab and none of the three old ones; name, mobile, then Host, Manager (owner only) or Marketing login, the four manager tick-boxes only when Manager is picked; one venue asks no venue question and says At the venue, two ask it; no Edit venues on a person\'s row at one venue; addManager and addHost post the same routes and bodies as before; the real billing Worker adds a manager at a one-venue account with exactly the ticks chosen and still refuses a manager who is not the owner', 50,
             'A one-venue pub that cannot add a manager, a venue question with only one answer, or a manager added with permissions nobody ticked'),
            # D1211: no player limit while nothing can be charged (Dean, 11 Dec 2026, Hotel Cecil free to 28 Feb and the 100% off
            # months), branch fix/no-player-limit-11dec. Numbered by its date so no other branch's next D number collides. No migration.
            ('D1211. A venue nothing can be charged for (comp, no card yet, its Stripe trial, or 100% off right now) has no player limit',
             'test-no-player-limit.js',
             'runs the game Worker\'s handleCreateSession, venueCanBeCharged and subNoPlayerLimitReason on the shared rig with a fake Stripe that, like Stripe, hides a discount\'s coupon unless it is expanded: 100% off with no end or still running, a trialing subscription, a comp account and no card yet each mean the host is never asked about extras and /session (new or reused) says no_player_limit with no plan number, while the session still freezes the plan\'s number; 50% off, a 100% off that has ended, a paying venue, a grouped venue, a demo, and a Stripe read that fails or hangs past 1.5 s are all exactly as before; the bingo, trivia and musical bingo consoles read the flag, from the first /session of the night and again after a reload', 35,
             'A venue Dean gave a free month asked to OK $2 a head, a "charged to your card" banner at a venue with no card, or a paying venue let off its extras because Stripe was slow'),
            # D1015: Dean's prospect process, the Worker side (Dean, 2 Dec 2026, INBOX 1015), branch queue/prospect-process-2dec.
            # Numbered by its INBOX row so no other branch's next D number collides.
            ('D1015. Dean\'s prospect process stays off until VPA_PROSPECT_PROCESS is 1, then the Mac sends the first-month messages and the Worker stops its own',
             'test-prospect-process.js',
             'behind VPA_PROSPECT_PROCESS exactly 1: off, the process routes are the unknown-route 404 and the card reminders and the 2-day last-day email are as before; on, no card reminder to a prospect we set up nor (INBOX 1107) to a self sign-up while the Mac is live, a self sign-up reminded on day 15, one week left and the last day only while it is not, the quiet list carries the signed-in first-month rows with their own offer rate, the day6 and save3 text goes once ever, in the send window, with a price only from their own deal, save3 counts as warned before the pause, a cancelling venue is told 3 days before its last day, a prospect HQ set up by hand gets the hello@ email and a first-month cancel with no card its month-ends note 3 days before', 255,
             'A prospect sent the old card reminders and the new messages together, a price that is not their own deal, the same text twice, '
             'a venue paused without a warning, or the switch going on by itself'),
            # D145: the no-card start (Dean, 5 Nov 2026; INBOX 80B, 81, 84, as changed by 97), branch fix/signup-core-10nov.
            # Items 60 and 61 (the same pub across accounts, the known-person prefill) are parked on fix/same-pub-later.
            ('D145. The no-card start makes an account after the text code from a venue name, postcode and pub or club, flags one not on our licensed list, its own free month for each new venue (no cap), and never bills',
             'test-signup-core.js',
             'runs the billing Worker: the five boxes and pub or club checked (a blank name, a postcode that is not 4 digits, or no pub or club refused), the honeypot and the bot check, eight code requests an hour per network, a 6-digit code texted through the SMS hook and kept only as a hash, five wrong tries spend it; nothing made before the code passes; then the prospect account at 10 players with no card, no Stripe and the free month not started, a club as non_profit with its paid entry open by state; a venue on our licensed list (vpVenueMatch) carries its match, one not on it (or a list that will not answer) is made AND flagged for HQ until Checked (owner or accounts, once); a mobile or email already on venueplay (a login, an account typed any way, an earlier sign-up) is made straight away and linked (the proven mobile\'s login owns the new venue; an email\'s own login is never handed over) with one HQ ticket (row 544), and every new venue gets its own first month (no cap, Dean t4, 22 Dec 2026); an account that left or ended unpaid, a first month run out with no card, a host plan, HQ or banned login, or an email that is someone else\'s (only the mobile is proven) is still held (d9, review r1); the same venue name and postcode is still held with Dean\'s words; a held sign-up is Approved (as the pub or club they chose, with the welcome) or Refused in one tap; a login or account read that fails makes nothing; a double tap makes one account; no session, no seats above 10, no uplift on any path; HQ\'s list escapes what the public typed; the parked items 60 and 61 are absent', 96,
             'A stranger, a bot or a returning venue given a free month, or a sign-up that reaches Stripe or a bill'),
            # D146: what venues play, one internal email a month to Dean from the setup wizard's answers
            # (INBOX 104a, migration 163 NOT RUN), branch fix/wizard-104-10nov.
            ('D146. What venues play goes to Dean once a month and shows in HQ any day, counted by hand, state by state, and to nobody else',
             'test-games-answers.js',
             'the games the setup wizard was told, counted per game over active venues that are not test venues, each count labelled running total (every venue that ever told us) or new that month by games_at, how many set it up, state by state with ACT and State not set and both figures, the Something else entries split on commas and counted once each, running total and new that month, 40 characters each and 120 in all, escaped, never in the subject, with the ones that are not our games listed as games we don\'t run yet; the same numbers as a formula-safe CSV attached to Dean\'s email only and downloadable in HQ; one email to dean@venueplay.com.au only, saying it is internal, games in the house order; a dry run, an owner-only HQ preview and HQ > Reports any day send nothing; off unless MONTHLY_REPORTS is on, only 2am to 7am on the 1st to the 3rd, once a month by its record written first; nothing before anyone answers; before migration 163 no email, HQ says it is waiting, and the venue reports still go', 91,
             'A venue sent HQ\'s numbers, Dean emailed the same totals every hour of the 1st, test pubs counted as customers, '
             'or the venue reports stopped because the wizard\'s column was not there yet'),
            # D147: the setup wizard's games (Dean, 6 Nov 2026, INBOX 104 and his four clarifications), branch fix/wizard-104-10nov.
            ('D147. The setup wizard asks what games a venue plays, keeps it, and sets each one up with a plain "?" beside every setting',
             'test-game-setup.js',
             'runs vp-gamesetup.js and vp-setup-help.js (round 6: each session its own start time, the trivia 2x2 grid with the shared-prizes question beside questions a round, every number one compact line, members draws in two pairs and name and jackpot on a first open; round 5: Something else gets nights and times, bingo and raffles say how many sessions a night, how many a week kept, a members draw for each members night, prizes as small tags; round 4: several Something else answers by Enter, Add another of a game with members draws set up one by one, raffles keeping their own prizes with Use my usual prizes, the members draw night and time from the nights step, no question counts, All the hits first and three across on a first open, All the hits made from the top of every list; round 3: the welcome by first name, a start time for every game night, trivia a mix or picked categories saying what each covers plus theme nights, musical bingo a prize per round with no-prize rounds and no pattern, bingo 6 tickets a player, the usual prizes as each game\'s prize buttons shared across games when they say so, a members draw called after its day): the heads-up first (under five minutes a game, no need to do it all now, members draw details only while members draws may be ticked, advertising for the screen step, ready for your week); "What games do you play at your venue?" in Dean\'s order plus Something else (kept cleaned, at most 60 characters), kept in setup_answers.games with games_at, the Brisbane date; then which game runs on which night with an optional start time (setup_answers.week, cleaned, skippable, also from the Account page without touching anything else); "Would you like to set them all up today?"; one game at a time with the defaults filled in, the advanced ones as short questions, a "?" beside each (one open at a time); musical bingo\'s music (one or many), rounds a night and a prize per round or one for all; bingo by the venue\'s state and pub or club from vp-gaming.js (pub or club asked once when not on record; no bingo tick for an SA or NT pub; phone tickets off with one plain line where the state bars them; paper is the venue\'s own books, who draws the numbers asked only for paper); the popular songs taking turns week to week in the console; raffles how many prizes, all the same, the same each week; the members draw date filling the draw day; Save through /host/game-prefs (every key one the Worker keeps), members draws through /host/members/settings and never without a name; "Do you want to set up your next game?" only between games of the first run; "No worries." in Dean\'s words, defaults only where the venue saved nothing, members draws never called saved; a skipped game\'s own setup the first time an owner or manager opens its console, once, never for a host, a big Play now with the defaults, musical bingo\'s three quick questions and the popular songs; the guide and all five consoles wired; round 7: Back keeps what they typed and ticked, a second session\'s time box as wide as the rest, draw name beside the starting jackpot, More settings folded on a phone; round 8: no theme nights or shared-prizes question, rounds a night for trivia, every "?" in one column, More settings folded everywhere with a summary, usual prizes one tap away, a second session for any game but members draws, Something else suggested and spelt properly, members draws growth, most and what happens over it, the sound help, extras after members draws; round 8b: a small another-session link on each night, the speakers help a link in More settings, one Prizes heading for musical bingo, no More settings on bingo, members draws or raffles (their usual values kept), a tapped round box takes the usual prize; round 9: pub, club or other first, then the games, then any other nights; any game twice a night, members draws too; no unit words, one box width; bingo a prize for each game; raffles a prize count for each raffle, no ticket numbers; drag a prize onto a round; the speakers guide page; current jackpot for the next draw; the members list left for a computer; the main button bottom right on every screen; round 9b: one bar fixed to the bottom of every screen, after a win it goes back to under the current jackpot, box widths by kind, the guide drawn with the socket circled; a question\'s answers right under it, Yes naming the next game; Next in the same two places on every screen, a compact one under the progress bar that presses the bottom bar\'s main button; white calendar and clock icons', 215,
             'A venue told its defaults were saved when nothing was, a venue\'s own setting overwritten by a default, a host '
             'stopped by a setup form on a busy night, or a "?" that says something different from the console'),
            # D160/D161: the try-it demo on the one trivia engine is never billed (Dean, 5 Nov 2026; INBOX 82, 84b; migration 172),
            # branch fix/try-demo-10nov.
            ('D160. The try-it demo runs on the real trivia engine and is never billed, never metered and never remembered',
             'test-try-demo.js',
             'runs the game Worker: a demo session carries is_demo, a real night never runs on one and a demo never takes over a real night, 3 a day, trivia only; its join screen asks name, email, mobile and the one tick; 50 phones and 10 get in; ticked, the player is on that venue\'s list and nowhere else, not ticked no contact is kept; 5 questions of 30 s whatever is sent, no weekly check or stamp, no asked-question memory, no saved prefs, no 402; never charged with 50 players and approval, the streak untouched; a real night beside it does all of those; metering leaves it out; a venue plays it before the Terms tick, its real night still waits; a venue made by Play a quick game (empty account email) gets a demo join screen with no email box and no tick, a venue with an email keeps the old one', 51,
             'A venue billed, moved up a plan or locked out of its trivia night by a demo, a real night run unbilled as a demo, or a demo player\'s details kept without their tick'),
            ('D162. The try-it demo asks how many players (up to 10), reveals at 30 s or when all have answered, and pre-fills only their own details',
             'test-vp-demo.js',
             'runs vp-demo.js and vp-try-slot.js: default 1 and up to 10 players (50 typed is 10); an answer goes up when the 30 s run out or everyone in has answered, whichever comes first, all of them when fewer joined; which screens each choice and device shows (two-screen, the TV code, the host link; no second device skips the demo into the account; the phone-only demo switched off); their name, email and mobile through the #fragment only, wiped once read, never over what was typed, never the offers tick; links on our origin, never .dev; after sign-in the demo only if chosen in the last 30 minutes and only its two fixed addresses; every QR the demo, the TV, trivia and musical bingo screens draw by id is a <canvas> (a <div> is a blank square)', 53,
             'A demo that waits for players who never come, a prefill that ticks the offers box for them, or a sign-in page that redirects anywhere'),
            # D285: the sample slides after the demo game (Jobs row 285, rebuilt 30 Nov 2026), branch feature/demo-game-285-30nov.
            ('D285. After the demo game the TV shows the winner, the whole leaderboard about 10 s, then the venue\'s slides, with sample slides on the demo TV while it has none',
             'test-trial-ads.js',
             'runs vp-trial-ads.js, vp-demo.js endStep with the real finale plan, tv.html trialMix and loopEntries, host.html demoStep, try.html and play-quick.html\'s end of the game: the demo TV address asks for trial=1 with known games and nights only; Welcome to the demo venue Your Local (never the venue\'s own name or logo), What\'s on in the house order (trivia when none), two sample slides with no price and no day, the sample line on every one, names escaped, no price and no real or test venue name in any sample word; anything of the venue\'s own on the wall (a slide, draws, a raffle, What\'s on) and every sample goes, so its real name never shares a loop with them; never without trial=1, never outside the demo page\'s frame, never on the sales demo, not while the venue\'s screen is loading, and a real TV never fetches the script; the winner held 6 s, the whole leaderboard brought forward and held 10 s, then End game to the ads once and nothing more, a show that did not load still closes at 20 s; the laptop result in the side panel with Continue to setup the whole game, the stacked phone result after the ads; each sample slide 5 s and the pages hold one whole loop (22 s, the quick game\'s one setting), a phone moves on 8 s after the podium as before', 73,
             'A demo TV that sits on the leaderboard for minutes while the page has already moved on, sample slides shown to a venue that has its own slides or on a real TV, a made-up price or a real venue\'s name on a sample, or a result card covering the TV'),
            ('D161. The billing Worker leaves the try-it demo out of every stats, activity and "has it played" read',
             'test-try-demo-billing.js',
             'runs the billing Worker with a demo beside a real night: quiet venues, venue history, auto-archive, set players\' "played since", venue stats, metering stats, the monthly report read, the draw log and the nights list each ask vp_sessions with is_demo=not.is.true and show only the real night; find a person still sees demo players', 22,
             'A demo counted as a night in a venue\'s stats or report, keeping a cancelling venue alive, or closing the one-hour undo on a players change'),
            # D176: account ready after a self sign-up, the text and the Welcome email (Dean, 6 Nov 2026), branch fix/account-ready-10nov.
            ('D176. A venue made by the no-card start gets one text and one Welcome to venueplay email, once',
             'test-account-ready.js',
             'runs /start/begin and /start/verify on the billing Worker with a fake Mobile Message and Resend: ONE text from the venueplay sender to the mobile that passed the code in Dean\'s words, no link; ONE Welcome to venueplay email from hello@send.venueplay.com.au with one sign-in button (the text-code sign-in, their mobile filled in, no token), the sender address, the screen code and what to do first; an unlisted venue the same, a known email the same (row 544), a held one nothing; never twice (the same code, a second call, an audit that will not answer sends nothing); a provider down, no provider, an opted-out number or no email key never stops the done screen; a link typed as the venue name never reaches the text; what they typed is escaped in the email; the audit keeps the last 3 digits only; the email goes first so the text can say it was emailed too (check junk), two SMS parts at most; the email gives venueplay.com.au/go/{screen code} as the easy way back in', 36,
             'A venue that closed the tab at the bar with nothing in its inbox, or a sign-up texted and emailed twice'),
            # D204: the emailed account link works until the name and mobile are in, then the normal sign-in; the account
            # email's login is the account holder (Dean, 11 Nov 2026, INBOX 241/242/243/248), branch fix/welcome-name-15nov. No migration.
            ('D204. The emailed account link keeps working until the person has saved their name and mobile, then it is the normal sign-in',
             'test-welcome-details.js',
             'runs the billing Worker with a fake Resend, Mobile Message, Auth and clock as a new prospect: a tap signs in without burning the link, "carry on" with no mobile keeps it, name + mobile saved retire every unused link and copy the name and verified mobile onto the account holder record (first time only, existing accounts untouched), the link again is the normal sign-in, a link past 90 days the same; the short link stays open after a text-code sign-in until the name is confirmed; the account email\'s login is the owner; the welcome screen asks only the name when the mobile is on the login; the People tab says Account holder', 36,
             'A prospect locked out because one tap spent their only link, a link that keeps signing in after they have a mobile, or the account holder shown as a manager'),
            # D210: the homepage bank counts read live (Dean, 11 Nov 2026, INBOX 233.1), branch fix/sunday-small.
            ('D210. The homepage question and song counts come from the live library through the Worker, never typed',
             'test-library-counts.js',
             'GET /library-counts answers only { questions, songs }: library-set questions counted by the database, songs with a playable clip counted once; a failed half is null; /app/vp-counts.js paints a good number once and keeps the "Thousands" words for anything else; index.html and nsw.html type no count', 41,
             'A homepage that says a number the library does not have, or shows blank, 0 or NaN when the Worker is down'),
            # D195: change my mobile, Edit mobile on a host, and HQ changes a venue login's mobile (Dean, 8 Nov 2026; INBOX 138),
            # branch fix/change-mobile-9nov. No migration: Supabase Auth holds the phone, vp_admin_audit the record.
            ('D195. A venue login changes its own mobile only after a code to the new number, and a host\'s or HQ\'s change is guarded and audited',
             'test-change-mobile.js',
             'Change my mobile asks Auth\'s phone change for the NEW number in the sign-in format and saves nothing until verifyOtp type phone_change passes, with a 30 second Send it again; never drawn for HQ View as; /account/host-mobile lets the owner, or a manager allowed to add hosts for a host, change a login that is staff on this account only, never their own, a full-access or venueplay staff login, or a number another login has, and a failed read changes nothing; /admin/login-mobile is HQ Owner only, on the venue named, the confirm naming the login; both audited with last three digits only', 78,
             'A typo or a stranger\'s number put on a venue\'s login with no code, a manager taking over the owner\'s login, '
             'one business changing a host\'s sign-in at another, or a mobile changed with nothing in the audit log'),
            # D197/D198: the email backup for phone sign-in (Dean, 5 Nov 2026 items 63 to 67; 9 Nov item 102), branch fix/email-backup-15nov.
            ('D197. The sign-in page\'s email backup sends a link only to the email already saved on that login, says the same thing whatever the truth, and is limited',
             'test-email-backup.js',
             'runs POST /auth/email-backup on the billing Worker: it reads only the mobile, an address in any field (or in the mobile field) never receives anything; no email saved, banned, off every venue, ended, no login, a landline, nothing: the same { ok:true } as a send; every answer waits the same minimum time; 6 an hour per network (429, same for any number), 3 an hour per mobile, 4 links a day per login; HQ gets an audit row with only the last 3 digits, no address and no token; the handler cannot reach vpaSendEmail by itself', 18,
             'A typed address that is sent a sign-in link to someone else\'s account, a stranger told which mobiles have an email saved, '
             'or a free email cannon aimed at one inbox'),
            ('D198. A host adds their own email at first sign-in, saved on their login only, optional, and never re-asked',
             'test-email-step.js',
             'a login with a mobile and no email is asked once per sign-in after name and mobile; one Auth email change on their own login (a confirmation goes to the address, so a typo or someone else\'s address never becomes the place a link goes); Not now holds for this sign-in only; a login with an email or one pending is never re-asked; an address Auth refuses gets one line that does not say why; My email reopens it in the console header', 29,
             'A host with no way in when texts stop, an unconfirmed typo that receives their sign-in links, or the same question every shift'),
            # D115: the sign-in link in the prospect's own thread, and where the account email got to (Dean, 5 Nov 2026),
            # branch feature/signin-in-thread-6nov.
            ('D115. A prospect\'s sign-in link can go in their own email thread, and HQ shows where the account email got to',
             'test-signin-in-thread.js',
             'the autopilot setup hands back the reply\'s own one-use link (or the text-code sign-in for a mobile login) only when asked, never from HQ or a dry run; the thread-link route is the key only, a quiet prospect only, nothing emailed, older links retired, the 90 days not restarted; delivered, bounced at their domain, cancelled, link opened and signed in in plain words, no webhook event never read as delivered (after 24 hours: not confirmed, check); delivery from the signed Resend webhook kept on the welcome row (bounce wins, repeats and unknown ids change nothing, a forged post refused) and HQ never asks Resend; a \'yes\' reply\'s text goes to their own mobile only when texts are on, with a fresh link and an opt-out, labelled yes_reply; the account email names the address our emails come from; ONE link per prospect (migration 175): the welcome, the thread reply, every follow-up and HQ\'s Resend carry the same short link with the same end, never a login key (opening it leads to the normal text-code sign-in with their mobile filled in, or empty when we hold none and the number they type goes on their login; plain sign-in once claimed or past the 90 days; opened is recorded; 12 letters, 15 an hour per network, 600 from everywhere, one HQ ticket on a burst), only HQ\'s Start a fresh 90 days renews; venueplay.com.au/go/{venue code} only sends a link to what is on the account, rate limited, never saying what', 75,
             'A sign-in link handed out for a customer who already signs in, a link emailed again through the '
             'address that was junked, or HQ saying delivered when nobody knows'),
            # D98: no email a venue or a player gets carries a workers.dev address (31 Oct 2026, the Ozemail bounce
            # "550 5.7.1 Policy-DT510"), branch fix/no-workersdev-links-31oct. (D94 and D96 left free, as D97 says.)
            # Extended the same day (fix/own-domains-31oct) to every .dev host, the headers too, once the Workers
            # had their own names: api.venueplay.com.au, game.venueplay.com.au, api.partyplay.com.au, api.gflamtouring.com.au.
            ('D98. No email a venue gets carries a workers.dev address, and the cancel link asks on venueplay.com.au',
             'test-no-workersdev-links.js',
             'every email a venue gets, its subject, html and text, carries no workers.dev address with API_URL and API_ORIGIN set to it or unset; the cancel link is signed on https://venueplay.com.au/prospect/cancel/, a page that exists; no .dev host in any header, the win-back\'s one-click List-Unsubscribe and Dean\'s review buttons on api.venueplay.com.au, the staff text on venueplay.com.au; opening the cancel page never POSTs, only its button does, once, with the token', 70,
             'A welcome bounced by a mail provider\'s content filter never reaches the venue, and nobody hears '
             'why; a cancel page that POSTs on load lets a mail scanner switch a venue off'),
            # D99: billing emails in plain words (Dean, 30 Oct 2026: the name is "venueplay, ABN 35 679 383 049" since 2 Nov,
            # never Gflam Group, never founding; 31 Oct: the paid-invoice email delivers Stripe's tax invoice and
            # says "Tax invoice"), branch
            # fix/receipts-and-host-titles-31oct. The billing page's words: tools/billing-words-in-chrome.test.py.
            # 5 Nov 2026 (fix/email-copy-8nov): the paid-invoice email was the RECEIPT and linked Stripe's tax invoice
            # (Dean: "don't call the email itself a tax invoice unless it is one"). 26 Nov 2026 (INBOX 812): it IS now
            # titled "Tax invoice / receipt" and links "the Stripe payment record", never called a tax invoice.
            ('D99. Billing emails say venueplay plan and "venueplay, ABN", never founding or Gflam; the paid-invoice email is the tax invoice / receipt and links the Stripe payment record',
             'test-receipts-plain-words.js',
             'Stripe\'s "Founding Membership" lines are printed as "venueplay plan, monthly" over "N players at $x each" with Stripe\'s quantity, rate and dates; the paid-invoice email is titled "Tax invoice / receipt" ("Your venueplay receipt: $x paid", "Billed to" the customer, "Prices include GST. venueplay, ABN 35 679 383 049.", never "Tax invoice." in its small print), "View the Stripe payment record" opening Stripe\'s hosted invoice (never called a tax invoice) and the PDF beside it, ending "Thank you for being with us."; the receipt, reminder, declined card (both kinds), plan moved up and welcome carry no founding or Gflam, and the billing emails the "venueplay, ABN 35 679 383 049" line; the big-night count still reads Stripe\'s own line', 42,
             'A venue reading "Founding Membership" or Gflam Group on a billing email, the receipt losing its "Tax invoice / receipt" '
             'title or "Billed to", or Stripe\'s page called a tax invoice again'),
            # D100: the lobby poll answered from the Worker's memory (31 Oct 2026, after the 30 Oct live ramp bent the
            # database gateway at about 43 calls a second), branch fix/lobby-poll-31oct.
            ('D100. A lobby full of phones costs the database one read per few seconds, and still moves with the host',
             'test-lobby-poll-cache.js',
             'phones asking /join/info inside the window cost no database call; fresh:1 (a pushed or first lookup) reads the database; a game starting, ending or switching reaches every polling phone within one poll plus the window, on one isolate and on two, and no phone is bounced back; a slow read never replaces a newer one; failures, fail-open answers and unknown codes are not kept; kicks and pauses refused at once; the kept answer equals the database in every state, musical bingo never on paper; the real console and phone pages move a room to trivia within a second', 42,
             'A room left on the bingo page while the host runs trivia, a phone bounced between two games, a stale '
             'paper or age answer, or the poll back at four database calls a phone every eight seconds, which is '
             'what capped VenuePlay at about fifteen venues on a busy night'),
            # D101: the join made cheaper (31 Oct 2026, step 4 of the 12 Sep plan for 1,000+ venues; migration 132),
            # branch fix/join-cache-31oct.
            ('D101. A phone joining costs the database about a third less (half with migration 132), and every join check still bites',
             'test-join-cost.js',
             'the real phone pages from the TV QR and a table talker to a seat in bingo, trivia and musical bingo, counted call by call against the measured before and pinned; /play/live kept 4 s per code, fresh=1 for the console takeover question and the trivia and musical TVs, a slow read never replaces a newer one, failures and unknown codes not kept, the kept answer equals the database in every state and musical bingo is never on paper or age-gated; the one-trip join (migration 132) and the old reads give the same replies, rows and TV events for new, returning, kicked, paper-id, paused venue, paused group, no session, collect switches, over the plan, trivia and musical; one probe then the old reads when 132 is not run', 55,
             'A phone told a closed night is open (or the TV sent to the ads for a lobby that has just opened), a '
             'kicked, paused or over-collected player let through by the one-trip join, or the join creeping back '
             'up the database calls that cap how many venues can play at once'),
            # D110: the monthly email sign-up on the sales pages, for the venue "too scared to call us" (31 Oct 2026;
            # migration 134), branch feature/vp-subscribers-31oct. The pages themselves: tools/subscribe-in-chrome.test.py.
            ('D110. A monthly email sign-up keeps one row with its consent, lets a later unsubscribe win, and sends nothing until switched on',
             'test-vp-subscribers.js',
             'a sign-up keeps one lower-case row with the consent words, page, utm and state, never an address; the same address again is the same answer and no second email; bad addresses, the honeypot, the network and address limits and Turnstile refuse with nothing kept; an address on vp_unsubscribes that signs up again is back on with fresh consent for the monthly email only, its opt-out row kept, and a later unsubscribe wins again; an unreadable list keeps nothing; nothing is sent unless SUBSCRIBE_EMAILS is on, then one email with a signed one-click unsubscribe and no .dev link; before migration 134 the form is told not ready; HQ owner or accounts only, with states, weekly counts by page, matches never by a free mailbox, and an audited CSV; the monthly list leaves out anyone whose latest unsubscribe is not before their consent and live venue contacts, and throws when it cannot check; nothing calls Instantly', 100,
             'An unsubscribe that stops counting once someone has signed up, a confirmation email sent '
             'before Dean switched it on, the form used to flood an inbox or to ask who is on our list, or a '
             'subscriber treated as a cold lead'),
            # D118: the HQ menu, step 1 (Dean, 29 Oct 2026; design reports/hq-menu-18nov, 18 Nov 2026), branch feature/hq-menu-step1.
            # D118 was the 5 Nov fix/hq-menu-restructure's number; that branch was never merged and this replaces it.
            ('D118. HQ groups its tabs as Venues, Sales, Support and Reporting with every tab and link still reachable, and a cancelled venue shows its contact phone',
             'test-hq-menu.js',
             "the real menu script on a page built from the real tab buttons: every tab HQ had on 18 Nov and the help desk still a button and in a section, the four sections hold exactly the tabs the design names in its order with the new names, a section shows its own tabs only, Cancelled in Venues and Sales, a tab with no section stays on show; each old #tab link opens its tab in a section that holds it, #helpdesk and #help-N left to the help desk; goPane and the help desk move the menu; role-hidden and not-yet-on tabs are not offered; section counts add up only the counts the design names; every moved block (Flagged split four ways, Set up a prospect, Venues that have left, Coaster) in its new pane once, Owner and Accounts still on what left Flagged; the help desk tab still added; a cancelled venue card shows the contact's own phone as a tap to ring link, none on file when missing, owner or accounts only", 90,
             'A tab lost in the regroup, an old link that lands on the wrong list, a menu that disagrees with the pane on screen, '
             'a moved block shown to a role that could not see it before, or a cancelled venue nobody can ring'),
            # D476: contact mobiles for HQ's cancelled venue cards come from the Worker, owner and accounts only (review of
            # feature/hq-menu-step1, 18 Nov 2026). The page side (no HQ page reads a contact mobile itself) is in D118.
            ('D476. A venue contact\'s mobile reaches HQ owner and accounts only, from the Worker, never a staff login',
             'test-hq-venue-contacts.js',
             "runs POST /admin/venue-contacts on the billing Worker: owner and accounts get every account's contact name and mobile by account id, past 1000 rows; a staff HQ login, a venue's own owner, a stranger and no login are refused with no number; nothing but name and phone leaves; a database fault is an error, never an empty list", 13,
             'Every venue contact mobile handed to a staff HQ login, or a database blip that reads as '
             '"no number on file" for every cancelled venue'),
            # D936: HQ > Support > Feedback (INBOX 936, Dean 27 Nov 2026: "I've submitted feedback in games, where's that?"), branch queue/936-hq-feedback.
            # The page in Chrome at 390 px: tools/hq-feedback-in-chrome.test.py.
            ("D936. HQ can read every player's feedback, newest first, filtered by month, venue and game, with the ticket for a reply; nobody else can",
             'test-hq-feedback.js',
             "runs POST /admin/feedback on the billing Worker and the real vp-feedback-hq.js on a fake page wired to it: no login 401, a venue host's login 403, any HQ role allowed; the route only reads and never returns an email or a name; wants a reply carries its ticket number and a failed ticket read still returns the notes; month, venue and game filters as a pure function and through the route; the page shows the notes newest first with venue, game, night, rating, tags, words and a #help-<no> link, a player's words and a venue name as text never HTML, long notes wrapped, 44 px taps, one plain empty line; hq.html loads it, has the tab, the pane and goPane, and the menu puts Feedback in Support", 47,
             'Feedback players wrote that nobody at HQ can find, a player\'s words run as code on an HQ screen, '
             'an email shown beside a note, or a stranger or a venue reading what players said'),
            # D457: HQ > Reporting > Insights (Jobs row 457, smallest useful version, 28 Nov 2026), branch queue/457-hq-insights.
            # The page in Chrome at 390 px: tools/hq-insights-in-chrome.test.py.
            ("D457. HQ sees one week's counts for the whole country and for one venue over 8 weeks, counts only and read only; nobody else can",
             'test-hq-insights.js',
             "runs POST /admin/insights on the billing Worker and the real vp-insights-hq.js on a fake page wired to it: no login 401, a venue host's login 403, any HQ role allowed; the route only reads, counts players by the database and never reads a player row, and returns no name, email, mobile, postcode, player id or money; the week's venues, nights, games, players, games by type, sign-ups, closures and ratings with test venues, demos, lobbies and other weeks left out; one venue's 8 weeks and its trend line; a week snaps to its Monday; every read has a date window, a week over the session limit is refused in words and a failed count is an error; the page shows the tiles, the venue pick and the week lines as text, 44 px taps, an empty week as zeros; hq.html loads it, has the tab, the pane and goPane, and the menu puts Insights in Reporting", 129,
             'A count HQ trusts that takes in test venues or demos, a player name or mobile on an HQ screen, '
             'a stranger or a venue host reading the numbers, or a big week that times the Worker out'),
            # D286: What's new, by game (Jobs rows 286 + 343, 7 Dec 2026), branch queue/main-286-343-7dec. Migration 255, NOT RUN.
            ("D286. What's new shows a venue only what Dean approved in HQ, once, never mid-game, and nothing at all until it is switched on",
             'test-whats-new.js',
             'runs POST /admin/whats-new and /account/whats-new on the billing Worker with the real vp-whatsnew.js and vp-whatsnew-hq.js wired to them: no login 401, a venue host 403 in HQ, only owner and accounts change; no long dashes, Gflam, VenuePlay in capitals, roster, "the ACT" or links in Dean\'s words; save, approve (one moment, kept by a later save), take back, each audited; before migration 255 it says so; venues get nothing unless WHATS_NEW is on, then approved items only; the pop-up console only, never HQ View as, never mid-game or over another console window, never to a venue using it or one we cannot read, once per item per login and device, at most once a week, never the history to a new login; the account card hidden while off; HQ greys staff and shows the off switch; the menu puts What\'s new in Support; migration 255 RLS on, service role only', 144,
             'A feature a venue never asked about pushed at a host mid-game, the same pop-up every night, a draft Dean never '
             'approved shown to every venue, or a staff login approving words for every venue'),
            # D477: the HQ Team list (vp_platform_admins) is written by the Worker only (HQ admin routes review F1, 18 Nov 2026;
            # migration 217), branch fix/platform-admins-no-browser-write-18nov.
            ('D477. No HQ login can change its own role or anyone else\'s from the browser; the Team list is changed by an owner, through the Worker, audited',
             'test-platform-admins-no-browser-write.js',
             'runs POST /admin/staff-remove and /admin/staff on the billing Worker: only an owner removes an HQ login, never their own, with an audit row; both write through vp_hq_team_change, which locks the owner rows, so two owners removing or demoting each other at once leave one owner and a demoted owner\'s in-flight request is refused; staff, accounts, a venue owner, a stranger and no login are refused and nothing changes; the database not answering changes nothing and a new sign-in login made for it is taken away; a login already gone is a 409 HQ shows and clears, never a 404; an owner can never change their own role, and a role change is audited with the role it was; no page writes vp_platform_admins; migration 217 (paste first) and RLS-BASELINE.json leave the browser SELECT only and the function service_role only', 52,
             'A staff login that makes itself owner from the browser console and then reads every venue contact mobile, '
             'changes billing, or removes Dean from HQ'),
            # D478: 17 tables no browser writes are SELECT-only for HQ (review R2/R3 of the platform-admins fix, 18 Nov 2026;
            # migration 218), branch fix/admin-forall-lockdown-18nov. The page scan is tools/admin-forall-no-browser-write.test.py.
            ('D478. No HQ login can add a discount, forge or delete an audit row, or rewrite draws, invoices, screens or questions from the browser',
             'test-admin-forall-lockdown.js',
             'runs nothing: reads migration 218 and RLS-BASELINE.json: the 17 tables no browser writes lose every FOR ALL policy (admin and host_write) and every write grant to public, anon and authenticated; each gets a SELECT-only admin policy with the same roles and predicate as before; host reads and SELECT grants stay; the TEST guard comes first; vp_venue_staff, vp_venue_groups, vp_venues and vp_venue_settings are not touched', 45,
             'A staff login taking money off an invoice, deleting the audit row that says so, or rewriting a QLD draw record '
             'from the browser console'),
            # D479: the monthly venue email skips who must not be emailed (INBOX 650a, 19 Nov 2026), branch fix/monthly-sweep-skip-bounced-19nov.
            ('D479. The monthly venue email skips Do not contact, bounced and spam-complaint addresses, and holds when the bounce list cannot be read',
             'test-monthly-sweep-skip.js',
             'runs the real sweep on the fake database: a venue marked Do not contact, an address with a prior email_bounced row and one with an email_marked_spam row (any case, any spacing) are skipped and recorded; test, unsubscribed and cancelled venues still skipped; a normal venue still mailed; the bounce read failing (503 or a throw) holds the tick, mails nobody and writes nothing', 24,
             'A bounced or complaining address mailed again on 1 Dec, a venue Dean said not to contact still getting the report, '
             'or a failed bounce read sending the whole month out blind'),
            # D89: HQ > Prospects (Dean, 29 Oct 2026; migration 125), branch feature/prospects-tab.
            ('D89. HQ lists prospects apart from active venues, flags who to call, and asks for a phone at setup',
             'test-prospects-tab.js',
             'a phone (mobile or landline) at setup from HQ and the autopilot, a bad one refused with nothing made, a crowd of 10; owner or accounts only; Call requested first, then no sign-in after 3 days; Called with a note and Undo; a card, comp, invoice or group takes them off the list; the HQ pane and the Venues filter; a login reused only when its email and mobile both match', 62,
             'A prospect left on the active list, a venue that never signed in and nobody rang, a call request '
             'nobody saw, their number lost, or another venue handed to a login on one typed fact'),
            # D91: saved replies and the easier help desk (Dean, 29 Oct 2026; migration 126), branch
            # feature/helpdesk-easier. D88 and D89 are the prospect autopilot and Prospects tab, D90 is phone sign-in.
            # D106: the monthly venue report and the one email a month (Dean, 30 to 31 Oct 2026; migration 133),
            # branch feature/venue-reports-31oct.
            ('D106. The monthly report counts a month by hand, a venue sees only its own, and the one monthly email waits for its switch',
             'test-monthly-report.js',
             'nights 2am to 2am where the venue is, players by phone, came back and how many times across weeks, new against the year before, per-game players, top teams, opt-ins, the month before, paged past 1,000; a venue, a manager or a marketing login sees only its own, View as only the venue viewed; HQ totals leave test venues out and name who is trending down; the email carries no player detail, no .dev link and never Gflam; off unless MONTHLY_REPORTS is on, then only 2am to 7am on the 1st to the 3rd, once per venue, never to an unsubscribed contact; the news HQ writes goes under the report only when ready, and before migration 133 the report still goes; slides shown per venue, per slide and in the totals, null before migration 135; HQ opens a stored copy (migration 136) made at 2am on the 1st and works a month out only on an owner\'s Refresh', 123,
             'A venue told the wrong number of regulars, shown another pub\'s players, a bingo night at 1am counted on the wrong day, '
             'a report quietly short past the first thousand rows, or an email a month going out before Dean has switched it on'),
            # D452: subscribers by source in the monthly report (Jobs sheet row 452, Dean 16 Nov 2026), branch
            # feature/subscribers-by-source. No migration: reads vp_players / vp_captures ticks the way the opt-in download does.
            ('D452. The monthly report tells a venue its new and total subscribers by where they came from, counts only, any group under 5 added into Other places',
             'test-subscribers-by-source.js',
             'a pub\'s month of subscribers counted by hand: one person once (email, then mobile) under where they first ticked, the game they joined for, broadcast bingo, purchase raffle and Coaster Trivia; held back exactly as the opt-in download holds back; 2am nights on the venue\'s clock; another venue\'s ticks never counted; any source under 5 added into Other places and a pile under 5 topped up so nothing small can be worked out; a total under 5 said as under 5; no name read, no email or mobile shown; the email matches its rendered fixture and the account page gets the same words', 50,
             'A venue told that 2 people subscribed from the purchase raffle, a regular counted new every week, another pub\'s list counted in, '
             'or a subscriber\'s name or contact in an email'),
            # D107: slides counted on the TV and kept inside the poll it already makes (Dean, 31 Oct 2026; migration 135).
            ('D107. The TV counts each slide the room sees and the count rides the poll it already makes, in the same database call',
             'test-screen-shows.js',
             'a slide is counted when the rotation moves on to it, only in ads mode on a visible page, per night from 2am on the venue\'s clock; the running total goes on the /venue poll every five minutes, at most 40 slides; a probe and the demo count nothing; a broken tally never stops the rotation or the heartbeat; the game Worker makes ONE call either way, vp_screen_poll_shown with the tally or vp_screen_poll without, and falls back in the same request before migration 135; the report names a slide by the same key the TV counts it under', 35,
             'A second database call on every screen poll at peak, a wall that stops rotating or stops reporting in because of a count, '
             'adverts counted while a game is on, or a venue told its slides were shown when nobody could see them'),
            # D111: what kind of TV each venue screen is (Dean, 1 Nov 2026; migration 139), branch feature/tv-type-2nov.
            # venueplay/app/vp-tvtype.js is the one list; tv.html sends a code once per page load on the poll it already makes.
            ('D111. Each venue screen says what kind of TV it is, once per page load, on the poll it already makes, and HQ counts them',
             'test-tv-type.js',
             'the shared table names Samsung, LG, Fire TV, Google TV, Chromecast, the other sets, our own app, a PC and a phone from real user agents; only a code and a random id leave the TV, never the user agent; once per page load, three tries at most, never with the slide tally; the game Worker makes ONE call, vp_screen_poll_kind, and falls back in the same request before migration 139; the setup card shows the line for that TV; HQ counts TVs by type (test venues left out) and shows each venue\'s; anon and venue logins cannot read the table', 109,
             'A second database call on every screen poll, a browser\'s full user agent kept about a venue\'s TV, a Samsung told to open '
             'Google Play, or HQ deciding whether to build a TV app on counts that include our own laptops'),
            ('D91. Saved replies: the page and the migration are one starter set, the support line only ever reaches a venue, and Send and close closes',
             'test-help-saved-replies.js',
             'the built-in starter replies equal migration 126\'s rows; house rules on every one; fill-ins from the ticket; HQ-only add, change, delete, reorder; before the table exists the list falls back and saving says why; a left-in fill-in or the support line on a player or PartyPlay ticket is refused with no email; send and close closes', 78,
             'A player or a PartyPlay buyer emailed the venue support line, "Hi {first_name}" reaching a customer, '
             'a saved reply editable by a venue, or two copies of the starter set saying different things'),
            # D95: which venue a public help or sales form means, and a sales enquiry that names its venue
            # (Dean's phone test, 29 Oct 2026; migration 129), branch fix/site-mobile-sales-29oct.
            ('D95. A public help or sales form is matched to one venue or none, and a sales enquiry keeps its venue as fields',
             'test-help-desk.js',
             'a join code, a live code or a whole name (with the suburb or postcode when several share it) matches one venue or nothing; the lookup answers a name only and is limited per network and per device; a venue_id the page sends is ignored; a sales enquiry needs the venue and its suburb or postcode, keeps them and the website as fields, and is still made before migration 129 runs', 312,
             'A ticket filed against the wrong venue on a guess, a lookup that lists other venues or can be '
             'hammered, or a sales lead that a later job cannot set up because its venue is only in the message'),
            # D113: the prospect autopilot reads and answers website sales enquiries through the help desk
            # (Dean, 2 Nov 2026), branch feature/webform-autopilot-2nov. The Mac side is ~/venue-enrich/prospect-autopilot.py.
            ('D113. The prospect autopilot reads website sales tickets only, by its own key, and answers them through the help desk',
             'test-help-desk.js',
             'the autopilot routes read venueplay website sales tickets and nothing else, behind the autopilot key; each carries its replies and earlier tickets; a read fault is a 503, never "no history"; the reply goes from hello@ on the ticket, noted, and is refused once anyone has replied, on a closed or typed-in ticket, or with a long dash or a fill-in', 329,
             'A key on a Mac reading players\' and PartyPlay tickets, a second standard reply after a person has '
             'answered, or a reply HQ cannot see on the ticket'),
            # D114: when an added player is charged, and Dean's rules 3 and 4 behind one OFF switch (3 Nov 2026),
            # branch fix/console-hq-5nov. Rule 2 (a full month on the next bill, a decrease from the next cycle) is what the
            # Worker already did; this pins it. Rule 3 (a new pub's 30-day free month and the pro rata stub on the next
            # group bill) is in tools/test-add-venue-free-month.js. Rule 4 is the one-hour undo.
            ('D114. An added player is a full month on the next bill, a decrease waits for the next cycle, and the one-hour undo and the new pub rule stay OFF until Dean says yes',
             'test-players-timing.js',
             'runs vpbSetPlayers: an add with 3 days of the cycle left is still one full month on the next invoice, live tonight, quantity up with no proration; a drop waits for the renewal, refunds and credits nothing, so 30 added for one night cost a month; a quote changes nothing; a pending drop then up charges only the new players; a yearly plan keeps its pro rata and credit; VPB_BILLING_RULES_3NOV is off unless it is the string 1; with it on, an undo within 59 minutes with no game started deletes the invoice line, puts the capacity and quantity back and writes the HQ history row, while 61 minutes, a game started since, a part-way drop, a refused delete, no add on record and a yearly plan all fall back to the ordinary reduction', 40,
             'A venue charged a month for players it undid within the hour (or let off a month it used), an undo '
             'that leaves the invoice line standing, or the new rules switched on by a value nobody set'),
            # D117: HQ > Prospects for the 6 Nov release (Dean, 4 Nov 2026; migration 152 NOT RUN), branch fix/hq-prospects-6nov.
            # The pane in Chrome: tools/prospects-edit-in-chrome.test.py.
            ('D117. HQ edits a prospect\'s details safely, sends the sign-in link by email and text from one button, and shows compact rows',
             'test-prospect-edit-6nov.js',
             "Edit details on a prospect: owner or accounts only; an Australian mobile (04) and a landline with its area code, the setup's email check, a refusal changes nothing; one audit row of who changed what, from and to; a new mobile goes on the account, rings when there was no number, goes on their login only if it is nobody else's and the login has none, puts them on the call list and in the Mac's text follow-up on the next read; a new email moves the login, the prospect and the account together, retires links sent to the old address, refused for another login's address or a login that runs another venue; ONE send button sends the sign-in link by email and, with a mobile, by text (two links ending together, a fresh 90 days), outside 9am to 8pm or on a Sunday the text is queued (migration 152) for the next allowed time and sent once by the hourly trigger; texts off, no queue and no mobile each say so; compact rows with a status chip that opens them", 72,
             'A mobile Dean adds on Friday that never reaches the call list or the weekend text, an email change that '
             'leaves their sign-in link going to the old address (or to a stranger at a typo), a text at 10pm or on a '
             'Sunday, or two resend buttons that look the same and do different things'),
            # D123: the first-sign-in setup guide (Dean, 5 Nov 2026, INBOX 13), branch fix/first-run-guide-10nov.
            # (D115 to D122 left free: other branches hold some of them.)
            # D148: the consoles use the setup wizard\'s answers (Dean, 6 Nov 2026, INBOX 104 follow-up), branch fix/wizard-104-consoles-10nov.
            ('D148. The consoles use what the setup wizard saved: this week\'s music and categories, the round\'s prize, and the usual prizes as tap-and-go buttons',
             'test-setup-use.js',
             'runs vp-setupuse.js: several lists take turns week to week (Brisbane weeks from Monday); musical bingo\'s prize per round, no-prize rounds, one prize for every round and past the last round; the night\'s round counter per venue rolling over at 6am; the usual prizes as tap-and-go buttons, blanks and repeats left out, text only, never two rows; wired into musical bingo (this week\'s list, the round\'s prize only where the host typed nothing, Round N of R tonight, the round moving on a win), bingo (buttons under the prize box and the new game box), trivia (their categories first and taking turns, theme nights opening the builder on that topic, Tonight\'s prize with buttons) and the builder (?topic= safely into the topic search)', 28,
             'The same songs every week, a round played for fun that shows last round\'s prize, or prizes the venue typed '
             'once that it has to type again every night'),
            # D190: the setup wizard, round 10 (Dean, feedback 9 and 9 Nov 2026), branch fix/wizard-r10-9nov.
            ('D190. The setup wizard asks every question and saves every answer, and an existing venue goes through it already filled in without anything changing',
             'test-wizard-r10.js',
             'runs vp-gamesetup.js round 10: a new venue answers every question of every game and each answer is in what is sent, what the game Worker keeps and the saved settings; an existing venue is asked on sign-in (owner or manager, never a host, never mid-game), each screen opens with its own settings and members draw, clicking through sends nothing, one change sends one key, settings it never had stay unsaved, Not today, Close and Remind me write nothing; Dean\'s round 9 notes; the members list column picker; the musical TV keeping the song name to the played list; round 12: the ten notes, the reminder email choice, the Account page reminder', 190,
             'An existing venue whose settings change because it clicked Next, a new setting switched on for a venue that never chose it, '
             'a pub interrupted mid-game, or an answer the venue gave that the game never saves'),
            # D191 and D192: the setup wizard, round 12 (Dean, 10 Nov 2026, INBOX 118), branch fix/wizard-r12-12nov.
            ('D191. The weekly members list reminder email goes only on the day the venue chose, once a week, inside Dean\'s send window, and never to a Do not contact venue',
             'test-members-reminder.js',
             'runs vpaMembersReminderSweep on the real billing Worker over whole weeks on a fixed clock: one email on the chosen day, held to Monday to Friday 9 to 12 and 2 to 5 in the venue\'s own time (Brisbane, Melbourne with daylight saving, Perth), never the day it was chosen, never twice in a week or an hour, never to a Do not contact, paused or no-address venue, nothing when a read or the once-a-week record fails, and the email\'s words', 33,
             'A reminder at midnight or on a Saturday, a second email in a week, a venue that said no being emailed, or an email that goes twice because a database read failed'),
            ('D192. The members list upload reads real-world files: other column names, extra columns, blank rows, Mac line ends, semicolons, tabs, UTF-16',
             'test-members-csv.js',
             'runs vp-memberscsv.js on 18 messy files in tools/fixtures/members-csv: a club system export with a title line and a visitor row, Mac Excel bare CR, a sep= line, UTF-16 either way round, no header, Windows-1252 names, a quoted field holding a new line, pipes, leading zeros, a mobile number column before the member number, a Joined year column, a status column first, odd headings and a quote that never closes; each gives the same number, first name and last name', 34,
             'A club\'s members file that reads as one line, takes the mobile number for the member number, or loses its names, so the TV draws no real member'),
            ('D123. A new venue\'s first sign-in is a setup wizard: it asks about the venue, TVs, game nights and games, then walks it through the TV by screen code, adding hosts by text, and a trivia test game',
             'test-first-run-guide.js',
             'runs vp-firstrun.js: the TV, hosts, a first game, then the card; the venue\'s own screen code (its join code or the console\'s derived one), the Google TV app linked to its Play page then the code, or venueplay.com.au/tv in the TV\'s browser, the code and full screen, Google TV first, no slug link; hosts at this venue listed, a name and an Australian mobile asked for before anything is sent, /account/host-add for this venue only, the Worker\'s refusal shown, never an email; trivia first and pink, musical bingo never called bingo; nothing under 15px, nothing wider than a phone, the Terms card lifted on a phone; the wizard asks first: is the venue name right (a wrong one goes to HQ as a ticket), how many TVs, which nights, which games (trivia, musical bingo, bingo, raffles, members draws), each optional and saved to vp_venue_settings.setup_answers (migration 163, NOT RUN) through saveSettings with only the known keys and values, kept on the device too, a question already answered left out, the answers shaping the TV step and the test game step, an Account page card reading them, and ONE more optional question on a later sign-in (never two, skippable, never again after two skips, never for a venue the guide is not for); then About you: their name while it is still "<venue> manager" (/account/my-name) and a logo while there is none (/account/logo-upload, this venue, PNG, WebP or JPEG, 1MB), each optional and only when empty, the Worker\'s refusal shown, the step left out when both are done; lowercase venueplay, no dashes', 123,
             'A new venue told to type a slug link the TV no longer takes, a host added to every venue on the account '
             'or never texted, or a guide too small to read on the owner\'s phone'),
            # D172: Confirm winner shows the win at once (Dean, live, 6 Nov 2026), branch fix/recover-3nov-10nov.
            ('D172. Confirm winner puts BINGO and the name on the TV and YOU WON on the phone at once, then the host chooses Keep playing or Finish game',
             'test-bingo-confirm-shows-win.js',
             'runs the real bingo console and real phones: the host\'s Confirm winner tap sends the win straight away (held, with a wid), the winner\'s phone goes to YOU WON and everyone else\'s says who won, the console still offers Keep playing or Finish game and records no prize yet; Keep playing sends the same win once more marked shown with the next pattern and prize, every phone back to its ticket, the line kept, the prize recorded once; Finish game leaves the win up; a tie confirmed one by one goes out as one win with both names', 22,
             'A room left staring at "BINGO? Checking the card" after the host has confirmed the win, a winner '
             'celebrated twice, a prize recorded twice, or a phone stuck on YOU WON while the game plays on'),
            # D170, D171: the player's feedback follow-up and Dean's 2 Nov rules (approved 1 and 2 Nov 2026 on
            # release/tue-3nov, never merged; brought back 6 Nov 2026 on fix/recover-3nov-10nov; migration 137, live).
            ('D170. After "How was that?" every player phone asks one optional follow-up, for Loved it, Good and Not for me alike, with only the venueplay email-me tick',
             'test-feedback-form.js',
             'runs vp-feedback.js on a stand-in page for all three ratings: the follow-up opens once the game Worker hands back the rating\'s id, What did you love / What would make it better / Sorry to hear that. What went wrong?, the chips (the billing Worker\'s VPF_TAGS word for word), an optional line, the one "Email me about this" tick on Good and Not for me only, ticked to start with the email box showing (untick hides it and sends no email), no "Only the venueplay team" line and no No thanks, Send posts to /help/feedback against that rating, an empty Send posts nothing, no id means no form, asked once; bingo, musical and trivia phones all load it and ask; the real game Worker answers the id; the bingo, musical and trivia consoles say "9 players loved tonight" through vp-loved.js from a tally of Loved it and Good only, never Not for me or a percentage', 73,
             'A player who taps Good or Not for me and is never asked why, an email sent without its tick, '
             'a form that offers to pass words to the venue, or chips the Worker silently drops'),
            ('D171. A player\'s follow-up reaches HQ only, a venue sees counts of Loved it and Good, and HQ is alerted at two Not for me a night',
             'test-feedback-consent.js',
             'runs the billing Worker: ticks a phone sends are ignored and nothing for the venue is stored; the email only on Good or Not for me, only with its tick, only into a help desk ticket and never in vp_feedback_notes; one HQ alert at two Not for me at one venue on one night, once; a venue reads counts of Loved it and Good only (account panel, monthly report and email), never another venue; Only bad player feedback alerts on a device, kept on every ticket before migration 137; HQ sees every note, never an email', 48,
             'A venue shown a player\'s words or a Not for me count, an email kept where it should not be, or HQ '
             'never told when a room did not enjoy the night'),
            # D115: Dean's 5 Nov 2026 evening email notes, branch fix/email-copy-8nov.
            # 51, not 54 (11 Nov 2026): the release/10nov merge c6c3d261 took the grace checks out with the grace
            # words and set the ledger to 51; this floor was left at 54 and stayed red on release/12nov.
            ('D115. The receipt asks how we are going with signed faces, Manage your plan opens Account > Billing, the reminders carry real numbers, one button style, and the grace and kept-days words stay OFF',
             'test-receipt-survey.js',
             'runs the receipt: "View the Stripe payment record", the paid date, three faces signed for that invoice to venueplay.com.au/rate/ (never .dev, never unsigned) and "or tap Send feedback", "Thank you for being with us."; runs the /rate/ page: nothing sent on load, Send POSTs /venue-rating once, and until that route answers ok the mail app takes it to support@; Manage your plan is venueplay.com.au/app/billing.html#billing and a signed-out owner is brought back to it once after sign-in (30 minutes, /app pages only); the plan line in one plain line, a group split venue by venue only when it adds up; VPA_OFFER_GRACE_LIVE and VPA_PAUSED_KEEP_DAYS are off and the emails say today\'s rule; the one-week and last-day reminders carry their real numbers, the first-night version, or nothing; every button in every email is the one centred button', 51,
             'A rating page a mail scanner fills in, a survey link anyone can forge, Manage your plan landing on the '
             'console, or the emails promising a grace the billing does not give'),
            # D130: the receipt survey's answers (Dean, 5 Nov 2026; migration 161, run live 5 Nov), branch fix/venue-rating-8nov,
            # ported onto main 16 Dec 2026 (Jobs row 237). The receipt's faces and the /rate/ page are D115 (test-receipt-survey.js).
            ('D130. A receipt survey answer is kept only when signed for its invoice, one per invoice, rate-limited, and "Not quite" opens one help desk ticket',
             'test-venue-rating.js',
             'POST /venue-rating checks the receipt\'s own vpaRateToken, HMAC-SHA256("vp-rate:" + invoice) under the card-link secret (Python\'s answer); a changed, swapped, missing or made-up token, a bad face, invoice id, long comment or body, a doubled field or a JSON object is refused with nothing kept; a good one keeps the face, comment, venue, invoice and time; a repeat updates the one row; per network and per invoice limits, forged tries never use up a real invoice\'s; "Not quite" opens ONE ticket with the account contact, subject exactly "venueplay <venue name> feedback" (the display name) and an HQ-only note, a change is a note; not ready without migration 161 (run live 5 Nov, columns as the baseline); HQ list read-only, every HQ role (owner, accounts, staff), newest first, paged, escaped, its ticket link opens the ticket; each new or changed answer emails ONLY the HQ logins ticked in Reports (migration 268, default off), same subject, the help desk alert mail; a login ticks itself, an owner anyone; before 268 nobody is emailed', 116,
             'Somebody posting ratings for another venue\'s invoice, one venue counted ten times, the survey used to flood '
             'the help desk, a "could be better" nobody followed up, or a venue\'s comment run as HTML in HQ'),
            ('D186. Hosted by on the TV: one card per host login, each venue its own switch, set only by that venue\'s owner (INBOX 120)',
             'test-hosted-by.js',
             'two owners on two accounts add one mobile and get one host login listed at both pubs; the card (a name of 32 characters at most, no markup, and a logo through the venue logo\'s own checks into venue-logos/hosts/<login>/) follows the host while each venue switches trivia and musical bingo for its own TV only; another account, a stranger, the host, a manager without add hosts and the owner\'s own login are refused; a bad, oversized or tiny logo and a switch with no name change nothing; before migration 181 (NOT RUN) the save writes nothing and People is the old list; the name and logo change only for a host on this account alone who is not a host-plan host, otherwise (or when that read fails) only this venue\'s switches save (security MUST 1, 10 Dec)', 47,
             'A pub owner able to switch a rival pub\'s TV, a host card set by somebody the venue never added, or a '
             'half-written card before the migration has run, all ship green otherwise'),
            ('D187. Hosted by reaches only the host\'s own venues\' TVs, and only our own logo address (INBOX 120)',
             'test-hosted-by-game.js',
             '/host/hosted-by answers the signed-in host\'s card at a venue where they are staff, for exactly the games that venue switched on; refused elsewhere; nothing to show (never an error) for the owner, HQ View as, a switch off, no name, or before migration 181; a logo outside our venue-logos/hosts/ storage never reaches a TV; the console tags only "mode" and only once it has heard back, and the TV keeps a foreign logo address off the wall', 25,
             'A TV painting any address a broadcast names, or every console failing because a migration has not run'),
            ('D47. The Terms put gaming compliance, permits, attendance, age, records and an indemnity on the venue',
             'test-terms-put-compliance-on-the-venue.js',
             'section 6 carries every clause the lawyer asked for, and the onboarding tick is one sentence everywhere', 40,
             'A clause silently dropped from section 6 (the conductor line, the Victorian permit '
             'warranty, the indemnity) is the exposure the two letters were paid to remove'),
            ('D46. Onboarding needs the compliance tick, and a venue can record its permits',
             'test-permits-and-compliance-tick.js',
             'an onboarding without the tick creates nothing; permits are written by an owner or draws manager, never a host', 55,
             'A venue onboarded with no record that it accepted the gaming laws as its own, or a '
             'host recording a permit for a venue they merely work at, both ship green otherwise'),
            ('D49. The age tick and the paper flag come from the Worker, for the format that is on',
             'test-play-live-age-gate-15-oct.js',
             'age_gate and paper_bingo follow the letters on /play/live and /join/info, and the phone holds its ticket until the tick', 35,
             'Anisimoff Legal, 8 Oct 2026: no minors in Victorian bingo or ACT permit housie, no phone '
             'tickets in Victoria or Tasmania, ACT phones allowed. A phone page that asks nobody, asks '
             'a trivia player, or blanks an ACT room is this check going red'),
            ('D48. The paid-entry rules are the letters\' rules, and a venue that may not charge is offered a free game',
             'test-gaming-rules-letters-15-oct.js',
             'assess() on the paid path matches the Anisimoff tables; the gate offers free entry, never a paid game, where the state says no', 60,
             'Dean, 15 Oct 2026: build the hard block the lawyer called prudent. A NSW pub selling bingo '
             'tickets on our "I understand", or paid bingo in Victoria with no permit on record '
             '(s8.4.4 makes supplying the generator an offence), is what this check stops'),
            ('D45. A code typed in a lobby goes to the game that lobby is for',
             'test-lobby-format.js',
             'a new lobby in a multi-game night sends phones to that game, not the last one played', 6,
             'After trivia, the whole room typing the code into the bingo lobby lands on a dead trivia '
             'page, and after bingo a musical lobby shows last game\'s YOU WON'),
            # D140 and D141: Dean's live play at Test Alpha, 6 Nov 2026 (findings B, C, C2, D, F, G, I), branch
            # fix/session-lifecycle-6nov. Worker half (needs a restamp and a deploy) and console, phone and TV half.
            ('D140. A trivia or musical lobby nobody is running is not live, and a phone on a dead night is told to re-join',
             'test-session-lifecycle.js',
             'a walked-away trivia or musical lobby is gone for /play, /join/info and the next lobby, which closes it and opens a fresh one; a bingo night, a running game and a young lobby are never touched; a finished night answers stale:true on /player/card', 19,
             'A host who leaves without End game keeps the venue\'s one live session answering "musical" to /play for the '
             'rest of the night, a bingo lobby is sent to "Up first: Musical bingo", and a phone that joined a lobby '
             'sits on "You\'re in" with no card for the whole game'),
            ('D141. A closed tab leaves no ghost "other device", a takeover keeps the room, the bingo console says bingo, and the musical wall and console say what they hear',
             'test-session-lifecycle-client.js',
             'a night another page holds is not closed by this page, a waiting close is sent before the other-device question, a reopened night is not closed, the bingo console re-posts its format, the musical phone re-joins on stale, the TV reports blocked sound from the lobby and on song 1, the console plays it at once, and the wall counts songs played', 28,
             'A takeover that ends the lobby under the room ("No active game with that code"), a bingo lobby that '
             'still says musical, a silent first song nobody was told about, or a wall that says "Song 14" twice'),
            ('D44. A paper card or team is one player, printing is capped, and a paper night holds its answers',
             'test-paper-players.js',
             'paper cards and sheets bill once, stop at ten, and keep a paper round\'s answers off every screen', 45,
             'A venue prints a hundred musical cards and never pays for the room, a paper card is billed '
             'every time it is checked, or a reloaded TV shows the answer before the sheets are in'),
            ('D213. A printed musical card has a signed code and the same squares every time, the bracket rule and the printed date, and the host\'s scan answers in the right words',
             'test-paper-cards-v2.js',
             'a forged code is refused, a reprint is the same card, no two same-looking titles share a card, and the scan says win, not yet, wrong playlist, replaced, another night, another venue or not a card', 79,
             'A card edited into another number is paid out, a reprint changes the squares on a table, a binned set is not recognised, or a scan says yes to a card from the wrong songs'),
            ('D214. The host\'s scan screens and the playlist lock use the right words',
             'test-paper-scan-screens.js',
             'a win leads with Confirm winner, every refusal says not to pay out, the lock says why a playlist cannot be switched', 20,
             'A host is told to pay a card that cannot win, or switches the playlist under paper cards on the tables'),
            # Jobs sheet "HQ Rename venue button" (16 Nov 2026), branch fix/cards-rename-sun22. No migration: vp_venues.name and vp_admin_audit exist.
            ('D441. HQ Rename venue changes the display name only, is HQ Owner only, asks before copying another venue\'s name, and is audited or undone',
             'test-venue-rename.js',
             'runs POST /admin/venue-rename through the billing Worker: accounts, support, a venue login and no login are refused with nothing written; the patch is the name only (never the slug or join code); the audit row holds the old and new name, and a failed audit puts the name back; another venue\'s name needs a confirm; a one-venue account named after the pub follows it, a multi-venue account does not; HQ shows the button to an Owner only and Cancel or No sends nothing', 34,
             'A support login renaming a pub, a rename that changes the TV address and blanks the TV, two venues made to look the same by accident, '
             'or a name change nobody can trace'),
            # Dean's open question 32 (16 Nov 2026, "yes, step 2"), branch feature/hq-rename-slug-q32. Migration 212 (vp_venue_slug_aliases,
            # vp_venue_move_address, vp_venue_current_slug): run on TEST twice, NOT on live. Ships on Dean's yes.
            ('D449. HQ Move TV address: the address follows the new name, the old one keeps opening the venue for ever, Owner only, never two venues on one address',
             'test-venue-address.js',
             'runs POST /admin/venue-address, the game Worker at an old address and the pages: Owner only moves (one database call), a preview never proposes a current or old address, every refusal is a plain sentence; /venue, /screen, the signing key and an old printed code all find the venue at its old address; the TV moves itself, its memory and its pairing to the new address; a console bookmarked on the old address finds its venue; HQ shows old and new addresses and Cancel or No sends nothing', 70,
             'A renamed pub\'s TV, table talkers or TV app going blank, a new venue handed an old pub\'s printed QR codes, '
             'a support login moving an address, or a move nobody can trace'),
            # Jobs sheet "Member insights in the monthly report" (row 446, Dean 16 Nov 2026), branch feature/member-insights-monthly.
            # No migration of its own: reads vp_players.member_id (migration 200) when it is there and goes on without it.
            ('D446. The monthly report tells a club about its members in counts only, any group under 5 said as under 5, and only when it has a members list',
             'test-member-insights.js',
             'a club\'s month counted by hand: members who played (one member on two phones is one), not members, 3 or more times, each week, by game in Dean\'s order, the members draw (nights, claimed, rolled over), new faces not members yet; 1 to 4 said as under 5 and the other side of a members split hidden with it; no name, member number, mobile or email read or shown; no list, no section; HQ\'s every-venue month reads no members; before migration 200 only the draw is said; the email matches its rendered fixture and the account page gets the same words', 51,
             'A club told which member played by a count of one, a member\'s name or number in an email, another venue\'s members, '
             'or a members section in the email of a pub that has no members list'),
            ('D215. Game sounds are per game and the host\'s switch: off until switched on, the three recorded sounds sit in their named slots, and the two paid picks have empty named slots',
             'test-game-sounds.js',
             'trivia, musical bingo and bingo each keep a Game sounds switch through the Worker (junk dropped, default Off), a slot plays nothing until its game is told ON, a phone needs a tap and the mute button, a demo page is silent; /app warms no audio on the sign-in, the HQ landing or the games menu, only with the bingo console showing, and TVs warm on their first press as before', 49,
             'A venue that never touched the setting starting to hear sounds, a switch for one game turning another on, a sound playing on a demo page or a muted phone, or the paid slots playing a stand-in'),
            ('D216. Paper trivia marked by photo: a signed sheet, the venue\'s switch, the reveal held for every sheet, and a paper team billed after two rounds',
             'test-paper-trivia-photo.js',
             'a sheet code from another venue, edited or made up is refused; numbers carry on per print; nothing runs with the switch off; a used sheet is refused; the Worker scores the confirmed marks, two boxes score nothing, a retake replaces; Reveal is refused until every sheet is in or left; a team counts after two photographed rounds; the phone pass is one-use, four hours, this night only and cannot reveal; a night longer than the sheets hold does not start', 89,
             'A forged or last week\'s sheet scored, Reveal answers with sheets still on the tables, a phone told it was right while a paper team can still change its sheet, a paper team billed for one round, or the marking phone signed in for good'),
            ('D217. The phone reads a photographed answer sheet right, or asks the host',
             'test-paper-sheet-reader.js',
             'drawn photos of the real sheet: clean 99 percent read right with no wrong answer, never a wrong answer on clean, faint, part-coloured, upside down, far away or half-outside marks, wrong under 1 percent across everything, ticks, crosses and two boxes go to the host', 19,
             'A photo that puts a wrong answer on the board as if it were sure, a cross read as a colour-in, two boxes read as one answer, or a sheet whose code is never read'),
            ('D218. The bar computer\'s photo marking: the switch, the print plan, the speed pop-up and the reveal gate',
             'test-paper-photo-console.js',
             'photo marking only when the venue switched it on; the print plan for the night\'s rounds; Dean\'s speed bonus words; Reveal answers only when every sheet is in; the TV hears PENS DOWN', 29,
             'A venue that never switched it on seeing paper photo marking, the answers going up with sheets still out, or a night the sheets cannot hold starting anyway'),
            ('D219. The photo of a paper answer sheet never leaves the marking phone',
             'test-paper-photo-no-upload.js',
             'the marking phone runs the real mark.html on a drawn sheet photo, by the live camera and by Take a photo instead: every call it makes is a small JSON post with only the allowed keys (picks, sheet code or number, team name, round, game, session), no data: URL, base64, pixel run or file name; no XMLHttpRequest, sendBeacon, WebSocket, FormData, Blob, FileReader, toBlob or toDataURL in its files or its run; the phone keeps only the marking pass', 44,
             'A photo of a sheet, its pixels or a copy of it sent to venueplay or anyone else, which the privacy wording says never happens'),
            ('D220. A paper route sent a picture keeps none of it',
             'test-paper-photo-worker-no-image.js',
             'the paper team and mark routes sent an image, a data: URL, pixel bytes and a picture in every pick still add the team and save the marks, and keep none of it in the paper column, players, answers, audit, TV events or replies', 15,
             'A picture a phone sent being stored with the night, which the privacy wording says never happens'),
            ('D43. A player bills once they have shown life, not when a phone opened the join page',
             'test-a-player-bills-once-alive.js',
             'the phones that stamped played_at are the players; with no stamp anywhere the old count stands', 10,
             'Broadcast bingo billed every joined row, so a stranger with the join code could '
             'inflate a venue\'s head count from anywhere (Dean\'s rule, 22 Sep 2026)'),
            ('D42. A removed host loses the screen key, and the screens pick up the new one on their own',
             'test-screen-key-rotates.js',
             'a screen refetches the key on an unknown kid and every five minutes; a console mints after a rotation', 11,
             'A receiver that fetched once held the old key until its next reload, so a rotation '
             'left every TV deaf to the new console for the rest of the night'),
            ('D41. Removing a host rotates the venue key; Re-secure rotates the account',
             'test-removed-host-loses-the-key.js',
             'the venue key is deleted with the login, and only those with the hosts right can re-secure', 9,
             'Every host signs with the venue\'s one private key handed to their browser; revoking '
             'the login left that key working for ever'),
            ('D40. The venue picker is run: staff see their venues, an admin sees one account',
             'test-venue-picker-scopes.js',
             'staff of the Royal are offered the Royal and nothing else; an admin sees one account, never the database', 9,
             'The scoping check proved itself by the string ids[v.id] existing, and the audit of '
             '20 Sep 2026 changed the filter to ids[v.id] || true with the gate green'),
            ('D39. The TV watchdog is run, not word-searched',
             'test-tv-watchdog-runs.js',
             'a black wall is rebuilt once then reloaded; offline, a live game and a fresh reload are left alone', 12,
             'The audit of 20 Sep 2026 replaced the black-screen reload with strikes = 0 and every '
             'gate stayed green; a venue TV that cannot repair itself is a black screen nobody in '
             'the room will fix'),
            ('D38. The trivia answers room relays nothing',
             'test-answers-room-relays-nothing.js',
             'a stranger in the answers room reaches no other phone; a game room still relays', 5,
             'A forged ans_ok relayed to every phone was read by the phone with that id pending '
             'as its own acknowledgement, and the ids were a1, a2, a3'),
            ('D37. Time added to a question does not inflate the speed bonus of answers already in',
             'test-added-time-keeps-the-bonus-honest.js',
             'an answer at second ten scores 125 whether or not the host adds time afterwards', 8,
             'The bonus is measured back from the deadline; a moved deadline handed everyone who '
             'had already answered the full bonus, 125 became 150'),
            ('D36. The venue-name search cannot be used to walk the customer list',
             'test-venue-search-is-limited.js',
             'a screen finding itself is answered, the thirty-first ask a minute is refused', 4,
             '/venues/like answers slug, name and postcode for a whole family of pubs from one '
             'common word; unlimited, that is the customer list'),
            ('D35. Removing a trivia question between rounds does not bring round one back',
             'test-trivia-no-repeat-survives-a-removal.js',
             'the within-night memory is by question id, and a removal mid-round is refused', 10,
             'The memory was a list of positions; removing renumbers the set, and five of round '
             'one\'s questions came round again in round two of the same night'),
            ('D34. A login with venues on two accounts can reach both, and nobody else\'s',
             'test-two-accounts-one-login.js',
             'naming a venue you hold picks its account; naming one you do not changes nothing', 17,
             'A publican who signed up two pubs separately was shown the older account on every '
             'call with no way to the other; the fix must not let a stranger\'s venue id in'),
            ('D33. Add from library deals from the whole bank, never a parked question',
             'test-library-pull-reaches-the-whole-bank.js',
             'ten weeks of "add 20" reach past the first hundred rows, and no parked question is dealt', 9,
             'A venue pulling General Knowledge every week was drawing from the same 100 questions '
             'out of thousands, and a question pulled for a fact-check was still being dealt'),
            ('D32. A marketing login cannot run a game',
             'test-marketing-cannot-run-games.js',
             'the staff check names its roles, in the Worker and in the database alike', 10,
             'A marketing login has a staff row at the venue. If any row counts as staff, somebody '
             'from an outside agency can call a bingo ball or draw a raffle'),
            ('D31. A marketing login sees numbers, and player details only if the owner ticked the box',
             'test-marketing-login.js',
             'a marketing login is refused by every owner route and sees no player it was not given', 38,
             'In this Worker an access object with no permissions reads as the OWNER. One careless '
             'guard and a marketing login has billing, hosts and every player\'s details'),
            ('D29. A player who asks to be removed is removed, and a venue holding a copy is told',
             'test-remove-a-player.js',
             'removal blanks exactly that person, and emails only a venue that downloaded them', 26,
             'The privacy policy promises this. A near miss deleted, a venue not told about the copy '
             'in its mailing tool, or the address kept in the audit trail, all break that promise'),
            ('D28. Only housie is told to play on paper',
             'test-paper-is-for-bingo-only.js',
             'the paper flag is set for bingo in SA, VIC and TAS and for nothing else', 9,
             'A trivia or musical bingo player in Adelaide has their phone blanked, an ACT room is '
             'blanked (phones are allowed there, Anisimoff 8 Oct 2026), or the Worker and the phone '
             'page disagree about it again'),
            ('D850a. A new venue that has never run a game is offered one big Try it now button, and nobody else is',
             'test-first60-850-1-trynow.js',
             'the game picker shows a Try it now link to the demo only to an owner or manager of a venue with no real game of any kind and no demo played here, never to HQ, a host, a suspended venue or any venue that has played, and a failed read shows nothing', 33,
             'A venue that has run a game, or HQ looking at a venue, sent into a demo it did not ask for, or a new venue left to find Open lobby, Start round and First question alone'),
            ('D850b. The demo page asks only what its address does not answer',
             'test-first60-850-2-preset.js',
             'the demo page takes mode, player count and Try it now from its address, so a phone is asked one question and a laptop none, and the old questions still ask when nothing is preset', 37,
             'A demo that still asks mode, player count and device before any play, or an address that puts something on the page, or the no-card start losing its own questions'),
            ("D850c. The TV code on the demo's phone screen is big, one line under it, and the text and email links are small",
             'test-first60-850-3-bigcode.js',
             "the demo's phone screen shows the TV code about a third of the screen high in two groups of three, one line under it, the ready button before the small text and email links, and the code reads back as the plain six characters", 21,
             'A venue typing a code it could not read from across the bar, or a big grey button standing between a new venue and its first game'),
            ('D850d. The demo starts itself when nobody has joined, and a real console never does',
             'test-first60-850-4-watch.js',
             'the demo console, with one player expected and nobody in, starts after a 6 second hold and shows each question for 10 seconds until a phone joins; with a phone in, or more than one expected, or no ?demo=auto, nothing changes', 40,
             "A real host console that starts a round by itself, a demo that waits on nobody and shows a new venue an empty lobby, or a demo that takes a late player's answer away"),
            ('D850e. A phone with no TV handy plays the demo with the TV across the top and the player under it',
             'test-first60-850-5-stacked.js',
             'a phone with no other device plays the real TV scaled across the top and the real player below it on one screen, still a demo session; the host demo, a laptop and a tablet with no other device still go into the account, and VPDemo.STACKED = false turns it off', 28,
             'A new venue on a phone told it cannot try the game without a second screen and dropped into the account, or the host demo given no host, or a demo layout that scrolls'),
            ('D839. A new venue is not made to retype its mobile, wait on the nights screen, or meet a card step that names Dean',
             'test-new-venue-journey-839.js',
             "the new venue's first sign-in keeps the mobile typed at the card step, first run goes straight to the first game, the card comes before About you, no line names Dean, a trivia category is always chosen, and an unverified checkout email never becomes a confirmed login email", 47,
             'The sign-up path is the goal: a typed-twice mobile, a nights screen with a required time picker, an optional '
             'step in front of the card, or an email typed at checkout made a confirmed sign-in credential each cost a customer or open a hole'),
            ('D27. A signup that had to be resumed is still welcomed, once',
             'test-welcome-is-sent-once.js',
             'the welcome email goes out on whichever run finishes provisioning, and never twice', 8,
             'A paying customer gets a working account and silence, and we never hear about the signup'),
            ('D23. One network blip does not leave the venue TV re-joining for ever',
             'test-tv-does-not-flap.js',
             'after a blip the TV settles on four channels and stops', 11,
             'Two re-joins a second per screen, all night, each one a short gap of deafness, '
             'and nothing on the wall to say so'),
            ('D22. Nobody on the bingo channel can speak for somebody else\'s phone',
             'test-phones-cannot-be-impersonated.js',
             'a forged join, claim or leave for another player is dropped by the bingo console', 34,
             'Any stranger could rename a player, shout BINGO on her ticket, or wipe the room\'s '
             'tickets mid game, from anywhere, with a browser console'),
            ('D19. A captured Stripe event stops working after five minutes',
             'test-stripe-signature-expires.js',
             'an old or altered Stripe signature is refused', 10,
             'One captured invoice.paid replayed for ever keeps a suspended venue switched on'),
            ('D18. A free game is told its own state\'s rules, not "no licence anywhere"',
             'test-free-entry-rules-are-the-states-own.js',
             'the free-entry popup shows each state its own prize thresholds', 30,
             'A club runs a $12,000 members jackpot in NSW on our written say-so that a free '
             'game needs no licence anywhere and has no prize limit'),
            ('D17. The record of a draw says what the draw did, not what the console says',
             'test-draws-keep-an-honest-record.js',
             'a draw record cannot be rewritten by a stale tablet, a repeat tap or a reload', 24,
             'A members jackpot recorded against the wrong member, or a claimed raffle prize '
             'rewritten to no-show with a second ticket drawn, in a regulated game of chance'),
            ('D16. A Stripe event that failed is run again, not waved away',
             'test-webhook-retry-is-not-dropped.js',
             'only a FINISHED Stripe event is answered 200; a failed one is retried', 10,
             'A 200 tells Stripe never to send it again. Paid, no venue, and nothing says so'),
            # D112: help desk alerts by team and by brand (Dean, 2 Nov 2026; migration 144), branch feature/help-alerts-by-team-2nov.
            ('D112. Each help desk alert reaches its own team on its own brand, and an email is filed under the address it was written to',
             'test-help-alerts.js',
             'through the hello@ feed the original To, then Cc, picks the kind and the brand (display names and look-alike domains never count; a PartyPlay email landing first on venueplay\'s help address is PartyPlay); a device ticks kinds per brand, urgent per brand and bad player feedback; the old all, urgent_sales and bad_feedback keep what they had; a team choice before migration 144 keeps every ticket and says so; HQ\'s ticks equal the Worker\'s; each alert email goes to that team\'s mailbox on the ticket\'s brand (PartyPlay accounts and sales to its hello@), VP_HELP_ALERT_ROUTES overrides and bad JSON is ignored, and X-VP-Help: alert is on every one; every alert, acknowledgement and reply on a PartyPlay ticket goes from the partyplay send domain, its accounts and sales from hello@; DMARC and delivery reports, no-reply senders and service notices open no ticket while a real person never drops, and a remittance is filed as Accounts, closed, with no alert; an email the desk cannot file never throws and never answers the sender: it is audited without its body and hello@ is told once an hour per reason (no readable sender included), mail dropped on purpose is written down within a daily cap, a ticket that has waited 2 hours of working time (Monday to Friday 8am to 6pm, Saturday and Sunday 9am to 3pm, Brisbane) is raised in one digest at most every 2 hours and never outside those hours, the accounts Reply-To setting accepts only hello, and the phone is shown with its hours, and an automatic thank-you is never sent to a no-reply, robot or system sender (an automatic, bulk, list or report message, system mail from a vendor, one of our own addresses) while the ticket is still made, the reason is written on it and in the audit, and a person is still thanked', 90,
             'Every ticket filed as General because every email arrives through hello@, an accounts question buzzing the sales phone, '
             'a PartyPlay complaint filed and answered as venueplay, or an alert that loops back in as a ticket of its own'),
            # D481: help desk junk sorting (row 581, 27 Nov 2026; migration 244), branch queue/581-helpdesk-junk.
            ('D481. Auto-replies, bounces and bulk mail sort into the help desk Junk tab, never a real person',
             'test-help-junk.js',
             "a machine-sorted junk email (auto-reply, bounce, report, bulk, server-flagged spam) is kept as a closed ticket under HQ's Junk tab and never thanked, and nobody is alerted (no staff email, no phone push); a person's lookalike subject, a venue account (any of its addresses) or its domain, a group's billing address, a marketing login, a members list, a player, a PartyPlay buyer, a prospect, an earlier ticket that was not junk, our own domains and any failed or thrown lookup are never junk; before migration 244 it is an ordinary ticket; Not junk brings it back to Needs reply, HQ only; an HQ search finds junk from any view", 135,
             'Out-of-office and bounce tickets burying a real venue in Needs reply, or worse, a real customer sorted away '
             'as junk with no thank-you and no alert because their subject started with Out of office'),
            # D1215: a customer's reply on an old ticket is seen (audit 28 Dec 2026 A14-15 F1, the 1062 class), branch r16/helpdesk-reply-seen-28dec.
            ('D1215. A customer reply on an old help desk ticket counts on the badge, buzzes the phone and sorts first',
             'test-help-reply-seen-28dec.js',
             "a reply on a 3-week-old ticket counts on HQ's badge, sends the same phone push a new ticket does and the peek names it, and Needs reply sorts it first by the customer's newest message with replied and its time on the row; only a SENT HQ reply clears it (an internal note never does), Waiting or Closed takes it off and a later reply brings it back; a reply on a Log a call or still-new ticket is named on the phone; five emails in a row buzz once but a new question after our reply buzzes; a tagged reply always counts whatever its headers (spam flag, SES, HubSpot, a typed OOO:); a junk ticket's reply never pushes or counts; the badge keeps its HQ-only checks", 50,
             'Mick asks for a demo on an old ticket and nobody sees it for 2 days: no badge, no buzz, bottom of Needs reply saying 3 weeks ago'),
            ('D53. The help desk: anyone can ask, only HQ can read',
             'test-help-desk.js',
             'tickets from every form, rate limits, HQ-only reads, the report, email in, phone alerts', 140,
             'A venue, a host, a PartyPlay host or a stranger reading tickets is every customer\'s '
             'email and complaint handed out; a report that miscounts, or an alert that carries a '
             'customer\'s name through Google or Apple, is the same fault more quietly'),
            # D101: the venue screens on an older television (1 Nov 2026). venueplay/app/vp-oldtv.js; the same
            # file is run in a real Chrome on every screen by tools/old-tv-in-chrome.test.py.
            ('D101. An older television (no container units) is handed CSS it can read; a modern one is left alone',
             'test-old-tv-css.js',
             'older TV engines get the walls in pixels they can read, and a modern one gets the page exactly as shipped', 100,
             'Samsung sets before 2024 and LG sets before webOS 24 drop every cqw, clamp(), inset and flex gap: '
             'the wall falls back to 16px browser defaults. Or the fallback touches a modern TV it must leave alone'),
            ('D15. A refused "Keep this venue" leaves the venue exactly as it was',
             'test-undo-cancel-rolls-back.js',
             'a refused undo puts back every field it wrote, the 90-day clock included', 12,
             'A venue left active with no subscription behind it plays for nothing, for ever'),
            # D190: why are you cancelling (Dean, 10 Nov 2026). venueplay/app/billing.html askWhy, the Worker's
            # VPA_CANCEL_REASONS and vpbCancelVenue, and HQ's cxReasonHtml on the venue Details panel.
            ('D190. A venue that cancels is asked why; the reason and note are kept for HQ and the cancellation is the same whatever they say',
             'test-cancel-reason.js',
             'seven plain reasons and an optional note, stored word for word; the same Stripe sync, emails and dates as skipping; shown on the venue in HQ', 126,
             'A reason that changed what happens to the money, or a form field that stopped a venue leaving, is a billing '
             'fault; a reason nobody can read in HQ was never worth asking'),
            # D200: the staging OUTBOX GUARD (INBOX 357B / 326, 13 Nov 2026). One block in the billing Worker, the game Worker and the
            # SMS hook (venueplay-backend/worker/vp-outbox-guard.js is the source).
            ('D200. Staging sends nothing real: no email, text, push or live write leaves, a live Stripe key or the live database is refused, and live is untouched',
             'test-outbox-guard.js',
             'on staging (VP_ENV) every send host, the SMS hook and any write to a live venueplay address is answered "sent" and kept in an outbox; a live Stripe key, the live database address or a real-looking send key makes the Worker answer 503; the test Stripe key and the test database work; on live only a message addressed purely to +61 491 57x xxx or @example.invalid is held back, everything else goes untouched; the block is identical in all three Workers and each handler calls it first', 60,
             'A seeded test number getting a real text, staging mailing a venue, a live Stripe key charging a test card, '
             'or the guard on live blocking a real message'),
            # D203: NO MAIL TO A PLACEHOLDER (18 Nov 2026, fix/no-mail-to-placeholder). The same outbox guard block (D200).
            ('D203. No email ever goes to a quick sign-up\'s placeholder address, from any sender',
             'test-no-mail-to-placeholder.js',
             "no email ever goes to a quick sign-up's placeholder login (phone.venueplay.com.au), live or staging, whichever sender: the shared outbox guard takes it off to / cc / bcc with a log line, refuses (422) a send left with nobody so the caller sees a failure, and sends real addresses byte for byte; vpaSendEmail, helpSendEmail and the prospect welcome are run through it", 25,
             'Email to a made-up address bounces on send.venueplay.com.au for every venue, and a quick sign-up '
             'told "we\'ll text you" never hears about it; a real person dropped off a send is just as bad'),
            ('D202. A staging page can never reach a live address: the tripwire in vp-env.js refuses it, and live pages are untouched',
             'test-vp-env.js',
             'on a staging host any fetch, XHR, WebSocket or beacon to the live database, api or game Worker is refused and logged, a write to the live site too, a read of the live site allowed; staging\'s own addresses and the test database go through; on the live host, an apex, localhost or a Pages preview nothing is wrapped and the tab title is untouched', 23,
             'A staging night that quietly reads or writes a real venue because one page kept a live address, or the tripwire '
             'wrapping the live site'),
            # D240 to D242 (were D114 to D116 on fix/security-3nov; renumbered 13 Nov, those numbers were taken): the security audit of 3 Nov 2026 (branch fix/security-3nov; migrations 146 and 147).
            ('D240. The account owner is the one named on the account being viewed, never "no permissions"',
             'test-account-owner-marker.js',
             'a marked owner stored as manager is the owner; a legacy null-permissions manager is refused cancel and players; the role is worked out on the viewed account only, so a host who owns another account cannot export this one\'s players; before migration 146 the old rule stands, any other read failure is a 503', 14,
             'A duty manager or an old host stored as a manager charges the owner\'s card or cancels a venue, '
             'or a trivia host downloads another pub\'s player list because they own a different account'),
            ('D241. One winner per purchase raffle prize, even with two consoles drawing at once',
             'test-praffle-one-winner.js',
             'two simultaneous draws record one winner, the other is told the prize was just drawn and nothing else is written; a redrawn prize can be drawn again', 9,
             'The legal record of a lottery shows two winners for one prize, each possibly a different person'),
            ('D242. A claim resolves once, the public tally shows favourable counts only, and the admin key cannot be guessed',
             'test-security-lows-3nov.js',
             'confirm and reject at once resolve a musical claim once with one TV broadcast; /feedback/tally and the host page carry Loved it and Good counts only; the trivia admin key is constant-time and locked after ten wrong tries per network', 15,
             'Two winners flashed on the TV for one claim, a venue or a stranger reading a night\'s poor ratings, '
             'or the trivia review key guessed one character at a time'),
            # D243: security review 13 Nov 2026 part B, B4 (the 3 Nov M1, through the opt-in export) and B5 (Add a manager).
            ('D243. Owning another account never opens this one\'s player list, and Add a manager never rewrites a full-access login',
             'test-security-b4-b5-13nov.js',
             'a login that owns a different account and holds an old full-access manager row here is refused the opt-in export here; the named owner and a ticked manager are let through; /account/manager-add is the named owner\'s only and refuses the owner\'s, a full-access login\'s or the caller\'s own mobile, and a failed read writes nothing; a host or new mobile is added as before', 14,
             'A travelling trivia host downloads a pub\'s customer list because they own their own account, or an old duty '
             'manager login turns the real owner into a restricted manager with no billing and no player list'),
            # D244: security review 13 Nov 2026 part A, A1 (the 5 Nov F1): the seat takeover by a broadcast device id.
            ('D244. A player\'s seat, card and win cannot be taken with a device id, and the room never hears one',
             'test-seat-takeover.js',
             'a phone\'s seat cannot be taken with its device id: /join naming a seat it cannot prove (a token of that seat, or a seat under 30 seconds old) gets a seat of its own with no device id and the real seat keeps its token and card; the real phone gets back on with any token it holds; the unique-index path needs the same proof; the three phone pages announce only the public id the Worker also works out, and send their tokens on /join; seat, deal and pick-up speak public ids and tickets keep the real device id', 44,
             'A stranger in the room (or anybody with the venue code) takes a paying player\'s musical bingo card and its win, '
             'the real player\'s phone dies mid-game, and the TV names the wrong person'),
            # D245: security review 13 Nov 2026 part A, A3 (the 3 Nov M2): the room's host role needs a sign-in.
            ('D245. Only a signed-in host is the host in a venue\'s room',
             'test-room-host-ticket.js',
             'a host socket needs a ticket for this room: without one (or forged, expired, far-dated or another room\'s) it joins as a phone; POST /room/ticket answers only a login that is staff at the room\'s venue, by its code or a room its slug names; the console asks for one only for a host socket, keeps it until a minute before it ends, and opens without one', 21,
             'Anybody who reads the venue code off the TV floods every phone and TV with 240 messages of 16 KB a second '
             'and stalls a night'),
            # D413J: journey tracking (Dean, 15 Nov 2026; INBOX 413), branch feature/journey-413-15nov.
            ('D413J1. Journey tracking: /track keeps a step with no IP, no user agent and no personal data, answers every stranger the same, and the scanner filter never counts a mail scanner as a person',
             'test-journey-track.js',
             'runs the billing Worker: a batch keeps the session id, the step, the page (a code cut out of the path), the referrer family, the AU state from Cloudflare and the device kind, and no address or user agent; rubbish, a crawler, Do Not Track, an over-size body and a made-up step all answer {ok:true} and keep nothing; 400 batches an hour per network and 150 per session; props keep only the whitelist (a name, email or mobile sent along is dropped; the venue search text loses digits and @); a code resolves to its link and a person hit is logged against it; a hit inside 60 s of the send, from a Microsoft or Mimecast network, from a scanner agent or a webdriver is a scanner_hit, a hard one never upgrades and a soft one is lifted by a human tap; the lookup returns venue, first name, likely games and state only, and an unknown, revoked, expired, malformed or missing code is the same answer, held to 40 an hour per network; the venue comes from the sign-in, earlier steps are tied to it; HQ funnel counts distinct sessions per step with the percent lost, the median time, the form detail, the searches that found nothing and a reason and fix, leaves scanner sessions out, and refuses a missing or staff login; the campaign table counts sent, clicked, visited, enquired, signed up, signed in and card per email step; a venue journey comes back in time order; migration 196 not run changes nothing for the page; migration 196 is locked down', 71,
             'A mail scanner counted as a person, an address kept, a code that can be guessed from the answer, or a stranger able to flood or read the tracking tables'),
            ('D413J2. Journey tracking: the page file sends nothing for Do Not Track or a robot, keeps the code in a first-party cookie, and the code links are served by _redirects',
             'test-journey-client.js',
             'runs app/vp-track.js in a fake browser: the step list equals the Worker\'s, a step it does not know is refused, a code in the path (not a query string) makes a link_hit and a cookie and the source cold_email, the first tap sends one human beacon, Do Not Track and the team opt-out send nothing while the pre-fill lookup still works, a robot on a code link sends only a flagged link_hit, the quick game queue is drained, the login token is a header and never in an event, form boxes send field steps once and a form_abandon with the last box on leaving, no canvas or fingerprint reads and no third-party host; every offer page, /nsw and /home take /<page>/<code> as a 200 rewrite; nsw and the home page load the file; HQ > Journey is wired and escapes every word it shows', 61,
             'A tracker that ignores Do Not Track, a tracked link that 404s, or an HQ page that injects what a visitor typed'),
            # D653: form step tracking (Jobs row 653, monthly audit 1 Dec 2026 fix 3), branch queue/form-step-tracking-653.
            ('D653. Form steps: the offer start and the home card form say where people stop, once per step, with nothing typed, and a blocked tracker never stops the form',
             'test-start-step-tracking.js',
             'runs app/vp-start.js and the home page step block beside the real app/vp-track.js: start_submit, start_code_sent and start_signed_in go to GA once each in order with only the month and form nocard; form_started, field_venue, field_first_name, field_contact, form_sent and account_made go to the first-party store once each; a double tap, a resend of the code or a second press after a refused send counts nothing twice; a held start is not signed in; leaving half way names the last box only; no venue, postcode, name, mobile or email in any event; with both trackers missing, either throwing, or the send throwing or offline, the code is still sent and checked and the done screen shows; the home form counts form_sent after its last check and before the card form, and never calls the GA offer events', 51,
             'A funnel that cannot say where venues give up, a typed mobile or email sent to Google, or an ad blocker that stops a venue signing up'),
            # D412: Play a quick game (Dean, 14 Nov 2026; INBOX 412), branch feature/try-it-412-15nov.
            ('D412. Play a quick game: three boxes (first name, mobile, venue), a text code, a card-free prospect account with a login that has no email and is never mailed, a picker that cannot be walked, and one sales ticket for more info',
             'test-quick-start.js',
             'runs the billing Worker: a blank name, a landline or a blank venue refused, the honeypot and the bot check, eight starts an hour per network and three codes an hour per mobile; the postcode from the picked venue or the one postcode of the typed suburb, asked for (never guessed) when the suburb is unknown or has two; the account at 10 players as a pub with an empty account email, no prospect email, a flagged placeholder login that no email or reminder ever goes to, no welcome queued; the same mobile again gets its own account at once, owned by that mobile\'s login, HQ told once (row 544); the picker answers only name, suburb, postcode and state, five at most, three letters at least, forty a minute; more info makes ONE sales ticket with name, mobile, venue and game, sends nothing to the prospect, refuses a stranger and another venue; the card gate is one constant; the steps go to the 413 journey store and the quick game keeps no step route or table of its own; the per-lead link answers one way for an unknown, expired or revoked code, hands out only first name, venue, postcode and suburb, is held to 20 lookups an hour per network, keeps only a hash, and ties the account made from it to the lead; the email Stripe asks for on the card page is kept only as an UNVERIFIED note: never the login, never confirmed, never the account or prospect email, nothing of ours mailed to it, one address one account, not an address another account or login has', 61,
             'A bot or a stranger given an account, a placeholder address emailed or shown, a venue list that can be walked, or a prospect sent mail they never asked for'),
            # D472: quick game sign-ups warned before day 30, told when HQ approves, clubs are clubs (18 Nov 2026; INBOX 472).
            ('D472. Play a quick game: every venue is warned before its first month ends (by text when no email), never paused unwarned without HQ seeing it, told when HQ approves, and a club is a club',
             'test-quick-signup-warnings.js',
             'runs the billing Worker: a quick game sign-up with no email gets its day 3, day 23 and last-day card reminders as texts to the mobile that passed the code, in the send window, once each, with no email; never a prospect HQ or the autopilot set up, never on a phone that did not pass the code, never outside Monday to Friday 9 to 12 and 2 to 5; the sweep reads every page; a venue nobody could warn (no text provider, opted out) is not paused, HQ gets ONE urgent ticket and the venue stays on until HQ closes it, a read that fails holds the pause; HQ approving a held sign-up sends the account-ready text, never mails the placeholder, and a sign-up with an email gets the welcome once; a club link (?vt=club) or a club name makes a club with its paid entry by state, a "Club Hotel" stays a pub; the quick form keeps its own narrow club words (a Golf Hotel, a surf shack or an Inc stays a pub) and the sales@ signup email keeps the wide ones', 58,
             'A quick game venue paused on day 30 with no warning, a held sign-up approved in silence, or a club given a pub\'s rules'),
            # D414 (quick-demo-in-chrome.test.py) is a Chrome .test.py: section C runs it with python3 like every other Chrome suite; jsc here gave it 0 checks.
            ('D413. Play a quick game: every see-a-night link and the old URL land on /quick, the button words and the step order are one setting each, the form has three boxes and no email, the demo opens with no setup wizard, the card offer is one tap and never forced, and the funnel sends step names only',
             'test-quick-page.js',
             'reads the pages and runs the config: the home, help, llms.txt and sitemap links, the two 301s, the old file kept; the label once in the config and the pages\' defaults equal to it; the step order swapped by one array line; no email box, a honeypot, the bot check, phone autofill; the hand-off accepts only the quick path and the two older ones; the wizard marked dismissed on first entry and only Set up my venue reopens it; the games question saved through the wizard\'s saver; the three choices and the card button; the funnel client refuses an unknown step, passes a step on once and posts nothing itself, and never sends a name, mobile or venue name; no em dash, lowercase venueplay, no Gflam or .dev, no phone number but the support line; the one tracking door window.vpTrackStep(step, props) refuses an unknown step, queues for the 413 store until it exists and passes steps to it after; the 404 page and the training page point at /quick and the subscriber welcome email at the home page (419); on brand: app/vp-site.css is nsw.html\'s own style lifted unchanged and the two pages carry no look of their own, the form is the website\'s start form in the order first name, mobile, venue, the demo draws no game screen of its own (the real /tv and the real phone page), a phone visitor is asked first, the one set of words, only true statements, a hidden thank-you that stays hidden, no stacked headings; card_added only from the Stripe return; Play another game only with a second game, the games question never twice; a way on for a laptop with no phone; an upright tablet asked first; Text myself the code; Got it with no dead end, a way back from the held screen', 60,
             'A cold email that lands on the old page, a button that says the wrong thing, the wizard in a new venue\'s face, or the funnel carrying a name'),
            # D445 (Jobs row 445, the Thursday 19 Nov admin release; numbered by the job row so parallel branches cannot clash):
            # the members list upload keeps what the venue's games ask for (Dean, 16 Nov 2026), migration 200 (NOT RUN).
            ('D445. The members list upload splits a full name, brings in every field venueplay can collect, pre-marks every column, remembers the columns, and links a player by mobile',
             'test-members-upload.js',
             'the members upload run for real: vp-memberscsv.js on an Excel CSV with a BOM, sep=; and quoted commas and a club file: one Full Name column split (Daniel Lee, Lee, Daniel and LEE,Daniel are sure; Mary Anne Smith, one word and two commas flagged for the venue), emails, mobiles in every format read the purchase raffle\'s way (the page and the Worker agree), Subscribed and Do Not Contact, every field venueplay can collect offered whatever the venue has switched on, every column pre-marked from its heading and its contents (Ph, Mob, E-mail, Member #, SUBSCRIBED, and headings that say nothing), street address, DOB, suburb and State not imported, the column choices remembered by heading only and winning over the guess; runs the game Worker\'s /host/members/import (an existing member filled never overwritten, an unsubscribe never turned back to a yes, consent only with a way to contact them and its source kept, nothing added before migration 200), the member match by mobile at this venue only in /capture and /join/list, Postgres values cut from the log, and no HQ page, TV or phone screen reading the new columns', 77,
             'A club\'s members imported with "Lee,Daniel" on the TV, a mobile or email in the file left behind, an unsubscribed member '
             'marked as wanting offers, another venue\'s member matched, or a member\'s email in a log'),
            # D836: host console usability (Dean's 26 Nov 2026 read, INBOX 836), branch fix/host-console-ux-836-26nov.
            ('D836. Host consoles: bingo End game and members Not here ask first, bingo/raffle/members say when the link to the players is lost, and a live game keeps the host phone awake',
             'test-host-console-ux-836.js',
             'runs the lifted functions: bingo End game arms on the first tap and ends on a second after 0.6 s (a claim waiting keeps its own step); members Not here arms for 4 s before it rolls the jackpot over; the lost-signal bar shows only after an 8 s drop with a game open and comes down when the channel is back; vp-session.js asks for the screen wake lock while a game is live, asks again when the tab returns, lets go when the game ends, and is silent with no API or a refusal', 99,
             'A host who ends the night or rolls a jackpot over with one stray tap, keeps pressing Draw on a dead link with nothing said, or has the phone lock mid-game and the TV fall back to ads'),
            # D257T: the Terms come before the card on the EMAILED link too (18 Nov 2026), branch fix/add-card-terms.
            ('D257T. An emailed Add my card link never saves a card before the venue has ticked the Terms',
             'test-add-card-terms.js',
             "runs the real billing Worker and the console's vp-session.js: an emailed /add-card link (vpaCardLink, every reminder, note, welcome and restart) makes no Stripe Checkout while any venue on the account has no Terms tick on record and goes to /app/?card=terms; a venue read that fails or finds no venue opens nothing; ticked through /account/compliance-accept (time, name, the Terms date and words in the audit row) the same link opens Stripe; paying accounts still go to billing; the console's own Terms card says Accept and add your card, refuses without the tick, then follows the venue's card link; a host gets nothing, a paused prospect gets the card; a group's card waits on every venue's own tick on both paths (vpaCardTermsMissing), the console opening on a ticked venue puts up the unticked venue's card and a manager of one pub is told in words; index.html wires it on both boots; no em dashes", 41,
             'A prospect who never ticked the Terms saving a card from a reminder or welcome email and being charged at the end of '
             'the free month with no Terms on record'),
            # D414W: the welcome lands in the inbox (Dean, 16 Nov 2026; INBOX 414), branch fix/welcome-inbox-wed18.
            ('D414W. The prospect welcome lands in the inbox: a sender name they know, one-click unsubscribe where it belongs, a text part, only our own links',
             'test-welcome-inbox.js',
             'runs the billing Worker: the prospect welcome comes from the name they met (never Dean) on hello@, with List-Unsubscribe one-click and a text part, no .dev host or link shortener and two logos against real words; the nudge carries the header and a footer link and is refused for an unsubscribed address; the sign-in link and the HQ welcome stay without it', 39,
             'A welcome from a stranger\'s name junked by Gmail or Outlook, a Report spam where an Unsubscribe button should be, a nudge to someone '
             'who asked us to stop, or an Unsubscribe header on a sign-in link'),
            # D430: every onboarding mail from the same person (Dean, 17 Nov 2026; INBOX 430), branch feat/onboarding-from-same-person-sun22.
            ('D430. Onboarding mail comes from the same person: the welcome, nudges, sign-in link and card reminders all from the name they met, plain venueplay once they are a venue',
             'test-onboarding-same-person.js',
             'runs the billing Worker: every onboarding mail to a prospect (welcome, day-3 and expiry nudges, sign-in link, card reminders, cancelled-month note) comes From the first name they met and is signed by it, plain venueplay with no name for an unnamed prospect or a venue with a card, comp, invoice or group, and never Dean', 37,
             'Harry on the welcome and a stranger on the reminder, Dean on a nudge, or a name still on the mail after the card is in'),
            # D480: HQ reads every account through the Worker (18 Nov 2026; INBOX 480, q91), branch fix/hq-founding-reads.
            ('D480. HQ accounts: the Admin opt-in table and the Groups billing badges read every account through GET /admin/accounts, owner and accounts only, no mobile, never an empty list or a Card account guessed from a failed read',
             'test-admin-accounts.js',
             "runs the billing Worker and HQ's own functions: GET /admin/accounts answers owner and accounts logins only (staff 403, no or bad token 401), sends id, venue name, email, opt-in, status, invoicing and has_sub with no mobile, contact name or Stripe id, pages past 1,000 rows and short pages, and a failed page is a 503; HQ asks nothing for staff, a failed read says Could not read, the Groups badge says Billing not read after a failed read and nothing for staff, never Card account, and a failed re-read after Approve / Never keeps the list and says so", 37,
             'An opt-in table that says No self-serve accounts yet, a Groups badge that says Card account when nothing was read, a staff login reading every account, or a mobile in the reply'),
            # D973P: the host sign-up page (30 Nov 2026; INBOX 854/973), branch queue/host-signup. Switched off in the Worker.
            ('D973P. Host sign-up: the page asks four things, signs a host in by mobile, and is linked from nowhere yet',
             'test-host-signup-page.js',
             'the host sign-up page (unlinked, noindex) runs against the contract: name, mobile, business name and email only, a text code, then ONE CODE THEN IN (12 Dec 2026): the Worker\'s one-use sign-in made a session on the page (verifyOtp after a local sign-out, a token hash shape only, 12 seconds at most), the 4 hour shift clock started and the host page opened; with no sign-in, or one that fails, the done screen opens the text-code sign-in with the mobile filled in (never an address from the reply) and notes the host page for after it; already-a-host and held answers, switched-off words from the Worker, one resend for two taps and the new start it hands back used, no em dash, lowercase venueplay, no phone number or .dev link, nothing typed kept in the browser; Send it again says a new code went only when the reply hands back a new start (otherwise try later, or change your details to start again); a bot-check token is used once: the widget is reset after every begin, and change your details resets a still-spent token and keeps a fresh one', 64,
             'A host sent to an email sign-in, a reply able to send them to another site, or an unlaunched page found by search'),
            # D973W: the host sign-up Worker routes (30 Nov 2026; INBOX 854/973), branch queue/host-signup. OFF unless HOST_SIGNUP=on.
            ('D973W. Host sign-up: the Worker makes a host account on a proven phone login, switched off by default, and bills nothing',
             'test-host-signup-worker.js',
             "runs the billing Worker: every /host-signup route answers 503 not switched on unless HOST_SIGNUP is on, the SMS hook is set and migration 235's vp_host_accounts can be read (a blip is try again, never not run); four boxes checked, the honeypot, the bot check, three codes an hour per mobile and eight starts per network (three codes an hour and six a day per network, break test 10 Dec); begin writes nothing (the start is a signed token, one rewritten to another mobile refused, the code never in it), five tries, ten minutes, a resend kills the old code; a new phone login made with no email on it, a login a venue already made reused, already a host said so without a second write, a double tap or the other tab one host account, status pending with the plan left for HQ, an unknown source kept as hosts, a failed write held for HQ with one ticket, 235 gone makes no login; no venue, staff, founding or player row and no Stripe call; the card step 503 unless its own switch then 501; the audit, the host trail and the logs keep no mobile, email or code; a forged status, plan or billing field in the body is ignored (pending, plan untouched); the welcome: one email and one text at any hour (3am included), escaped, the next step theirs (tell us the venues you host at, reply to our email), the support landline 07 5228 3667 last in the text and no link, an opted-out number not texted and a blocked one recorded, never twice (the ledger row read first, failing closed, and written before anything goes); text caps: five codes a day per mobile, three an hour and six a day per network, sixty an hour and two hundred a day for the whole door, failing closed, one answer for every cap whether or not the mobile has a login; one live code per mobile: a resend or a second begin makes every earlier code and token dead (a replaced token can neither be checked nor send again), the live marker failing closed; begin answers a mobile with a login and one without byte for byte the same; a held sign-up files one HQ ticket per mobile a day however often it is replayed; the code's hash a real HMAC under SIGNUP_CODE_SALT (the service key only as the fallback), token version 2; host codes carry their own SMS source (vphost_); the bot check required on this door: no TURNSTILE_SECRET or no TURNSTILE_SITEKEY answers the same off as HOST_SIGNUP off, Cloudflare down, junk or slow refuses with the try-again-later answer; a held sign-up's one ticket a day: the slot only looked at first and spent after the ticket is written, a ticket that cannot be written answers try again (never held); the per-mobile keys host sign-up owns an HMAC under HELP_LIMIT_SALT (the hourly one stays /start's); the five tries counted on a day window, failing closed; a wrong code after Send it again points at the newest text; the whole door's cap refusing files one HQ ticket a day (no mobile in it, the answer unchanged); ONE CODE THEN IN (12 Dec 2026): the verify answer carries a one-use magic-link sign-in (once per start, never for HQ or a banned login, every failed read no sign-in), the typed email NEVER put on any login (only the mobile was proven: a victim's address never becomes a credential), a login at no venue with no email given a never-mailed placeholder address, never a venue login changed and never a login's own email (a venue login with no email gets the text-code sign-in)", 150,
             'Host sign-up on for everyone the day it ships, an unproven email made a login, a text bomb, or a host told they are set up when nothing was made'),
            # D1217H: a host HQ added gets the welcome and the Terms at their first sign-in (Dean, 17 Dec 2026), builds/hq-host-welcome-terms-17dec.md.
            ('D1217H. A host HQ added: the welcome, the Terms record and the TV name at their first sign-in, once, and nothing at Add host',
             'test-hq-host-first-signin.js',
             "runs the billing Worker: HQ Add host sends nothing (no text, email or code) and its words say the welcome and the Terms come at the first sign-in; a host HQ added who first proves their mobile on host-signup (already) gets ONE Terms record with the sign-up page's words, ONE welcome text to the proven mobile and ONE email to HQ's address (the typed one only when HQ has none), and the TV name seeded; by the app's text code, the host page (terms_shown) does the same with its own words, the console's ask never; never twice (two tabs at once included), never a self signed-up host, a team host or a host with a Terms record already; a failed read of the Terms, the host, HQ's email, the login or the welcome ledger, or a dead once-per-login count, sends nothing, and a Terms record that was not made is asked for again at the next sign-in", 43,
             'A host HQ added who never gets the welcome, a Terms record for words the host never saw, or a second welcome to a host who signed up'),
            # D335: HQ one venue page (Jobs row 335; INBOX 244 + 298, Dean 11 and 12 Nov 2026), ported 11 Dec 2026 on fix/hq-one-venue-port-11dec.
            ('D335. HQ one venue page: every read it makes is refused to nobody and a venue login, the owner-and-accounts reads to a staff HQ login, it shows the venue read only, and it keeps a place for the Account history timeline',
             'test-hq-venue-page.js',
             'runs the billing Worker: the one venue page\'s reads (venue-history, venue-detail, logins, journey-venue) refuse nobody, a venue login and a staff HQ login; feedback and the help desk list answer any HQ login and nobody else; feedback for one venue is that venue only; runs app/vp-venue-hq.js in a fake page: ten collapsible blocks (open on a laptop, collapsed on a phone) with a full-width place for the Account history timeline that says it comes later, only reads, a staff login never sent the owner-and-accounts reads and told so, billing in hq.html\'s own words, nights tiles and each night, games in Dean\'s order, feedback counts for this venue and every Not for me with its words, the prospect and account contacts with a Call link, the account manager box, settings on or off with no switch, the venue\'s time with Brisbane in brackets only when it differs, a late answer never lands on the next venue, leaving empties the page, names and words shown as text; hq.html loads it, opens it from the venue name, hands over its own answers, opens #venue=<id>, keeps the tab it came from lit with the menu unchanged, and draws the help desk, logins, journey and account manager boxes only in the open Details row', 74,
             'A staff login or a venue reading nights, billing, contacts or logins, a player\'s words injected into HQ, or one venue\'s numbers shown on another'),
            # D854H: a host's way in (30 Nov 2026; claims audit S-6, E2-4), branch queue/host-way-in. OFF unless VPH_HOST_PLAN.
            ('D854H. A host\'s way in: a host with no venue lands on the host page, a host at a venue gets a Host plan button, and nothing changes while the host plan is off',
             'test-host-way-in.js',
             'runs vp-hostway.js and the sign-in page\'s own routing in a fake window against a fake /host-plan/me: only a 200 host account setting up, live or paused is a host (404 switched off, 403, 401, a fault, a network error, junk or a slow reply are not); off, a login with no venue sees the not-linked screen word for word; on, a host with no venue goes to the host page; an owner who is also a host keeps the console and is asked nothing; the console Host plan button only for a host at the venue it is on; the Account page line hidden unless a host, never for HQ; the host page says setting up or paused at the top, and not available yet while off; the sign-up done screen never says the account is ready', 118,
             'A host told to ask a venue owner, an owner or a venue sent somewhere new, or a host plan link shown while the host plan is off'),
        ):
            head(label)
            t = os.path.join(ROOT, 'tools', fn)
            if not os.path.isfile(t):
                ok(title, False, why='tools/%s is missing' % fn)
                continue
            # test-paper-sheet-reader.js draws and reads hundreds of sheet photos and takes about 200 s (review 2, 18 Nov:
            # 202 s), so 120 s killed the whole gate with an exception. It gets the jsc suite limit (_suite_timeout, 300 s,
            # VP_SUITE_TIMEOUT to change it); every other suite here keeps 120 s.
            r = subprocess.run([JSC, t], capture_output=True, text=True, cwd=ROOT,
                               timeout=_suite_timeout(False) if fn in _SLOW_JSC else 120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok(title, passwording.judged_pass(r.returncode, out) and n >= floor and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/%s. %s' % (fn, why))

        # D286 (5o, 7 Dec 2026): What's new's draft words are never public. tools/test-whats-new.js asked jsc's readFile whether
        # a whats-new.json was on the site, and jsc prints "Could not open file" on stderr for every missing path, so the row above
        # read that as its last line and refused a clean 128 of 128. The file test lives here instead, where a missing file is
        # silent: none of the three places the old builders' list was served from may hold a file (any content).
        _wn = [p for p in ('venueplay/app/whats-new.json', 'venueplay/whats-new.json', 'venueplay/data/whats-new.json')
               if os.path.exists(os.path.join(ROOT, p))]
        ok("D286. there is no public whats-new.json the site serves (the builders' list lives in the billing Worker)", not _wn,
           why=', '.join(_wn) + ": a draft Dean never approved would be readable by anyone. The list is VWN catalogue in the billing Worker")

        # D201 (INBOX 357B / 326, 13 Nov 2026): the TEST database (the old Supabase project) has live's shape. Offline: reads the
        # snapshot main takes (read only) and the repo's baselines. OFF, and says so, until tools/staging/STAGING-ON is committed.
        head('D201. The test database matches live')
        _sg = os.path.join(ROOT, 'tools', 'staging', 'check-schema-gate.py')
        if not os.path.isfile(_sg):
            ok('the test database matches live (columns, locks, policies)', False, why='tools/staging/check-schema-gate.py is missing')
        else:
            r = subprocess.run([sys.executable, _sg, '--root', ROOT], capture_output=True, text=True, timeout=60, cwd=ROOT)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            ok('The TEST database matches live: columns, locks, policies and grants (OFF, and says so, until tools/staging/STAGING-ON exists)',
               r.returncode == 0, detail=(out.splitlines()[-1][:200] if out else ''),
               why='run python3 tools/staging/check-schema-gate.py. The test database must have live\'s exact shape or a staging night '
                   'proves nothing; take a fresh read-only snapshot (tools/staging/README.md, "before EVERY release") and read the list of differences')

        head('D14. The wall heals itself after a network blip')
        t = os.path.join(ROOT, 'tools', 'test-router-heals-after-a-blip.js')
        if not os.path.isfile(t):
            ok('the router healing test exists', False,
               why='tools/test-router-heals-after-a-blip.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120, cwd=ROOT)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('a dropped game channel is rebuilt, and the screen still follows the host',
               passwording.judged_pass(r.returncode, out) and n >= 10 and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-router-heals-after-a-blip.js. A telly on a wall has '
                   'nobody to press reload; if it cannot heal itself it stays wrong all night')

        head('D13. A winner still has her win screen when she reaches the host')
        t = os.path.join(ROOT, 'tools', 'test-winner-screen-survives.js')
        if not os.path.isfile(t) or not os.path.isfile(os.path.join(ROOT, 'tools', 'rig-bingo-room.js')):
            ok('the winner-screen test and its rig exist', False,
               why='tools/test-winner-screen-survives.js or tools/rig-bingo-room.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=180, cwd=ROOT)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('a win survives heartbeats and reconnects, and a new round still clears it',
               passwording.judged_pass(r.returncode, out) and n >= 10 and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-winner-screen-survives.js from the repo root. The win '
                   'screen is what a player shows the host to be paid')

        head('D12. Permissions, the CSV and the contact form fail closed')
        t = os.path.join(ROOT, 'tools', 'test-fail-closed-batch.js')
        if not os.path.isfile(t):
            ok('the fail-closed test exists', False, why='tools/test-fail-closed-batch.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('a manager whose permissions cannot be read is refused, never promoted',
               passwording.judged_pass(r.returncode, out) and n >= 28 and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-fail-closed-batch.js. Not knowing what somebody may do '
                   'is a reason to ask them to try again, never to let them do everything')

        head('D11. The welcome email a customer is actually sent')
        t = os.path.join(ROOT, 'tools', 'test-welcome-email-renders.js')
        if not os.path.isfile(t):
            ok('the welcome-render test exists', False,
               why='tools/test-welcome-email-renders.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('the real templates render with every venue, the bare venueplay.com.au/tv link and no raw tags',
               passwording.judged_pass(r.returncode, out) and n >= 9 and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-welcome-email-renders.js. This is the first thing a '
                   'paying venue reads, and the TV link in it is how their screen finds them')

        head('D11b. No template note reaches a customer')
        t = os.path.join(ROOT, 'tools', 'test-email-template-notes.js')
        if not os.path.isfile(t):
            ok('the template-note test exists', False,
               why='tools/test-email-template-notes.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('no template note reaches a customer: every email sender is run, html and plain text, and every one has a text part',
               passwording.judged_pass(r.returncode, out) and n >= 89 and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-email-template-notes.js. Template notes carry staff names and HQ '
                   'detail: they go in venueplay-backend/EMAIL-TEMPLATE-NOTES.md, never in the public file or an email')

        head('D10. The retention clock follows the venue status')
        t = os.path.join(ROOT, 'tools', 'test-status-moves-the-clock.js')
        if not os.path.isfile(t):
            ok('the status-clock test exists', False,
               why='tools/test-status-moves-the-clock.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('archiving starts the purge clock and reactivating clears it',
               passwording.judged_pass(r.returncode, out) and n >= 6 and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-status-moves-the-clock.js. A reactivated venue that '
                   'keeps an old closed date can have its players wiped, and that has no undo')

        head('D9. HQ sees every venue, and a host still costs one call')
        t = os.path.join(ROOT, 'tools', 'test-venue-list-paged.js')
        if not os.path.isfile(t):
            ok('the venue-list test exists', False,
               why='tools/test-venue-list-paged.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('the venue list is complete and still one call for a host (%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and n > 0 and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-venue-list-paged.js. A venue HQ cannot see is a '
                   'venue nobody can fix, and a second call on every console boot costs '
                   'the gateway ceiling for a fault a thousand venues away')

        head('D8. The advertised question count is the playable count')
        t = os.path.join(ROOT, 'tools', 'test-set-count.js')
        if not os.path.isfile(t):
            ok('the question-count test exists', False,
               why='tools/test-set-count.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('parked questions are not advertised, and a bad count writes nothing (%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and n > 0 and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-set-count.js. A host told there are more questions '
                   'than can be drawn runs short on the night')

        head('D7. A bad request body gets a 400, not a 500')
        t = os.path.join(ROOT, 'tools', 'test-body-reader.js')
        if not os.path.isfile(t):
            ok('the request-body test exists', False,
               why='tools/test-body-reader.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('a malformed body is refused with a reason (%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and n > 0 and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-body-reader.js')

        # And no handler may go back to reading the body raw.
        apath = os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js')
        try:
            with io.open(apath, encoding='utf-8') as fh:
                asrc = fh.read()
        except (IOError, OSError):
            asrc = ''
        naked = []
        for i, ln in enumerate(asrc.splitlines()):
            if re.search(r'=\s*await request\.json\(\)\s*;', ln):
                naked.append('line %d' % (i + 1))
        ok('no handler reads the body without a guard',
           bool(asrc) and not naked,
           detail=('; '.join(naked[:5]) if naked else 'all go through vpaBody'),
           why='use vpaBody(request, json), which returns a 400 the caller returns as-is')

        head('D6. Every paged read has a stable order')
        # BOTH Workers. This covered only the game Worker at first, which left the billing
        # one free to lose an order silently, and its paged reads are over sessions, game
        # reports and the OPT-IN EXPORT: money and player data.
        WORKERS = [('venueplay-game.js', r"sbGetAll\(env, '([a-z_]+)'"),
                   ('venueplay-api-FULL.js', r"vpaSelectAll\(env, '([a-z_]+)'")]
        gsrc, glines, pattern = '', [], ''
        for wname, wpat in WORKERS:
            gpath = os.path.join(ROOT, 'venueplay-backend', 'worker', wname)
            try:
                with io.open(gpath, encoding='utf-8') as fh:
                    gsrc = fh.read()
            except (IOError, OSError):
                gsrc = ''
            if not gsrc:
                ok('%s is readable' % wname, False, why='could not read %s' % wname)
                continue
            glines = gsrc.splitlines()
            pattern = wpat
            unordered, seen = [], 0
            for i, ln in enumerate(glines):
                m = re.search(pattern, ln)
                if not m:
                    continue
                seen += 1
                # Read to the END of the statement. A two-line window reported one of
                # these as unordered when the order sat on the fourth line, which is a
                # scan that lies in the safe direction only by luck.
                stmt, j = '', i
                while j < len(glines) and j < i + 12:
                    stmt += glines[j]
                    if glines[j].rstrip().endswith(');'):
                        break
                    j += 1
                if 'order=' not in stmt and not paged_query_helper_ordered(glines, i, stmt):
                    unordered.append('%s line %d' % (m.group(1), i + 1))
            ok('paged reads in %s are ordered (%d)' % (wname, seen),
               seen > 0 and not unordered,
               detail=('; '.join(unordered[:4]) if unordered else '%d reads' % seen),
               why='add &order=id.asc. Without an order, paging can repeat and skip rows, '
                   'and the reads that do it are what bills a venue and what exports its '
                   'opt-in list')

            # AND THE CHECK MUST BE ABLE TO SEE ALL OF THEM. The pattern above only
            # matches a LITERAL table name. Write sbGetAll(env, table, ...) with a
            # variable and this check skips it in silence and still reports green, which
            # is the shape of every blind check in this repo's history. Count every call
            # site however it is written and require the two numbers to agree.
            helper = pattern.split('\\(')[0]
            every = len(re.findall(r'\b' + helper + r'\s*\(', gsrc))
            defs = len(re.findall(r'function\s+' + helper + r'\s*\(', gsrc))
            calls = every - defs
            ok('and the check can see every %s call in %s' % (helper, wname),
               calls == seen,
               detail='%d call sites, %d visible to this check' % (calls, seen),
               why='a call written with a variable table name is invisible to the pattern '
                   'above, so it would be skipped silently and still pass')

        head('D3. A failed read does not archive a venue')
        t = os.path.join(ROOT, 'tools', 'test-archive-sweep-fails-closed.js')
        if not os.path.isfile(t):
            ok('the archive-sweep fail-closed test exists', False,
               why='tools/test-archive-sweep-fails-closed.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('the nightly archive sweep fails closed (%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and n > 0 and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-archive-sweep-fails-closed.js. A venue archived '
                   'by mistake is a dark room on a Friday night')

        head('D2. An archived venue lets go of the host')
        t = os.path.join(ROOT, 'tools', 'test-archived-venue-restore.js')
        if not os.path.isfile(t):
            ok('the archived-venue test exists', False,
               why='tools/test-archived-venue-restore.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('an archived venue is not restored, and an explicit choice still works '
               '(%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and n > 0 and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-archived-venue-restore.js. A host locked into an '
                   'archived venue reads as an outage, and an admin bounced out of View as '
                   'has no way to support them')

    # THE 90-DAY DELETION PROMISE, ACTUALLY KEPT.
    #
    # privacy.html says in writing, to every venue and every player: "When a venue's account is
    # closed, its player list is deleted within 90 days." Nothing did it. Not a cron, not a
    # sweep, not a hand procedure. It could not have been written either, because nothing
    # recorded WHEN a venue closed: vp_venues had status and suspended_reason and not one
    # timestamp. Migration 84 adds closed_at, every closing path stamps it, every comeback clears
    # it, and the nightly cron on venueplay-game does the work.
    #
    # The failure mode here is emptying the wrong venue's customer list with no undo, so most of
    # the test is about what the sweep must REFUSE to touch: not live venues, not venues closed
    # yesterday, not by venue when it should be by session, and never twice.
    if which in ('both', 'venueplay'):
        head('D. The 90-day deletion promise is actually kept')
        t = os.path.join(ROOT, 'tools', 'test-retention-sweep.js')
        if not os.path.isfile(t):
            ok('the retention sweep test exists', False, why='tools/test-retention-sweep.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('closed venues lose their player details, and nobody else does (%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-retention-sweep.js. Getting this wrong in one direction '
                   'breaks a written promise; in the other it empties a paying venue\'s customer '
                   'list with no way back')

    # A MANAGER'S RESTRICTIONS BELONG TO THE ACCOUNT THEY WERE SET ON.
    #
    # vpbRequireOwner resolved permissions with a query that had NO venue filter: it read every
    # staff row the person holds anywhere and took the first one carrying a permissions object. A
    # travelling host or duty manager working at venues on two DIFFERENT accounts got one
    # account's restrictions applied to the other, in whichever order Postgres returned the rows.
    # It could fall either way: losing buttons where they were trusted, or keeping access somebody
    # had deliberately taken away. That is venue isolation broken from the inside.
    if which in ('both', 'venueplay'):
        head('D. Manager permissions do not bleed between accounts')
        t = os.path.join(ROOT, 'tools', 'test-manager-perms-scope.js')
        if not os.path.isfile(t):
            ok('the permission scope test exists', False, why='tools/test-manager-perms-scope.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('permissions are read per account, most restrictive wins (%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-manager-perms-scope.js')

    # AN ABANDONED LOBBY GOES BACK TO THE VENUE'S ADS; A LIVE GAME DOES NOT.
    #
    # The ordinary end of a night is a host closing the tab, not pressing End. The t:"to_ads"
    # sent on pagehide has to go unsigned, and vp-sign.js drops unsigned to_ads on purpose
    # because a forged one would let any patron in the room kill a live game. So at an enforcing
    # venue, which is all of them, that message never arrives and the wall sat on a join code for
    # a game nobody was running until the 90 minute host-silence timeout.
    #
    # Four of the five consoles beat host_here every thirty seconds while a game or lobby is
    # open. Bingo never did, which is why a quiet lobby meant nothing at all. It does now, so
    # twelve missed beats really means the host has gone, and only THEN is a short window safe.
    # The long window stays for a game being played: pulling a live quiz off the wall is far
    # worse than leaving a dead code up.
    if which in ('both', 'venueplay'):
        head('D. An abandoned lobby goes back to ads, a live game does not')
        t = os.path.join(ROOT, 'tools', 'test-abandoned-lobby.js')
        if not os.path.isfile(t):
            ok('the abandoned lobby test exists', False, why='tools/test-abandoned-lobby.js is missing')
        else:
            r = subprocess.run([JSC, t], capture_output=True, text=True, timeout=120)
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l.strip() for l in out.splitlines() if l.strip().startswith('FAIL')]
            n = len([l for l in out.splitlines() if l.strip().startswith('ok ')])
            ok('every console says it is there, and only a lobby times out fast (%d checks)' % n,
               passwording.judged_pass(r.returncode, out) and not bad,
               detail=('; '.join(bad[:3]) if bad else '%d checks' % n),
               why='run jsc tools/test-abandoned-lobby.js. Getting this wrong one way leaves a '
                   'venue looking at a dead join code all night; the other way pulls the wall '
                   'off a game that is being played')

    head('E. The Worker you are about to paste')
    dep = os.path.join(PARTYPLAY_BACK, 'worker', 'DEPLOY-partyplay-api.js')
    if which in ('both', 'partyplay') and os.path.isfile(dep):
        src = io.open(dep, encoding='utf-8').read()
        stamp = re.search(r'Built ([^\n]+?)\s+fingerprint', src)
        good, msg = parses(unexport(src))
        ok('deploy build parses', good, msg if not good else (stamp.group(1) if stamp else ''))
        ok('the licence library is inlined, not a marker', 'const PPLicence = (function' in src)

        """AND THE INLINED COPY MUST BE THE LIBRARY AS IT STANDS NOW.

        build-worker.py pastes lib/pp-licence.js into the build VERBATIM. So editing the
        library and not rebuilding leaves the Worker running the old copy, and every check
        around here stays green: 'inlined, not a marker' only asks whether the wrapper is
        there, and 'the build is at least as new as this source' compares the build against
        the SOURCE, which the edit never touched.

        pp-licence.test.js reads the library, so it would test the new code and pass, while
        the thing actually deployed ran the old code. That is the same shape as ten
        PartyPlay suites reading a copy nobody ships and reporting 699 passing checks.

        Because it is pasted verbatim, the honest question is a substring one. Found by
        asking, 18 Sep 2026; they matched, and nothing was checking."""
        lib_p3 = os.path.join(PARTYPLAY_BACK, 'lib', 'pp-licence.js')
        if os.path.isfile(lib_p3):
            lib3 = io.open(lib_p3, encoding='utf-8').read()
            ok('and it is the library as it stands now, character for character',
               lib3 in src, '%d characters' % len(lib3),
               why='lib/pp-licence.js has been edited and the Worker never rebuilt, so the '
                   'deployed build runs the old copy while its suite tests the new one. Run '
                   'partyplay-backend/tools/build-worker.py then tools/stamp-workers.py.')

        """AND IT MUST BE BUILT FROM THE SOURCE AS IT STANDS NOW.

        Every check around this one reads the DEPLOY file, so a deploy file that
        was never rebuilt passes all of them while the change you just made sits
        only in the source. That is exactly what happened to the admin count in
        /health: written into the source at 01:32, and the file Dean pastes was
        still the build from the afternoon before, so the live Worker answered
        without it and this tool reported the gap as a note about the DEPLOYED
        Worker being old. It was not. The paste file was.

        build-worker.py copies the source's own BUILD line into the build, so
        the two lines agreeing is the same question as "was this built from
        that", and it needs no rebuild to ask."""
        stamp_line = lambda t: (re.search(r"^const BUILD = '[^']*';", t, re.M) or [''])[0] \
            if re.search(r"^const BUILD = '[^']*';", t, re.M) else ''
        srcf = os.path.join(PARTYPLAY_BACK, 'worker', 'SOURCE-do-not-paste-partyplay-api.js')
        if os.path.isfile(srcf):
            want = re.search(r"^const BUILD = '([^']*)';", io.open(srcf, encoding='utf-8').read(), re.M)
            got = re.search(r"^const BUILD = '([^']*)';", src, re.M)
            # The two stamps no longer have to be EQUAL, see WORKER_SOURCE above: the build
            # carries its own fingerprint so it can be deployed by tool at all. What still has
            # to be true is that the build is not OLDER than the source it was made from.
            def _when(m):
                import datetime as _dt
                try: return _dt.datetime.strptime((m.group(1).split(' \u00b7 ')[0]).strip(), '%d %b %Y, %H:%M')
                except Exception: return None
            sw, bw = (_when(want) if want else None), (_when(got) if got else None)
            ok('the build is at least as new as this source',
               bool(sw and bw) and bw >= sw,
               (got.group(1) if got else 'no stamp in the build'),
               why='the source says %s and the build says %s, so the build is older. Run '
                   'partyplay-backend/tools/build-worker.py then tools/stamp-workers.py.'
                   % (want.group(1) if want else '?', got.group(1) if got else '?'))
        # The file's own header lists the names of the secrets to set, with
        # "sk_live_..." as an example. Only a plausible VALUE counts.
        leak = re.search(r'(sk_live_|rk_live_|whsec_|re_)[A-Za-z0-9_\-]{20,}'
                         r'|eyJ[A-Za-z0-9_\-]{40,}\.[A-Za-z0-9_\-]{20,}', src)
        ok('no secret got baked into it', not leak,
           why='found %s' % (leak.group(0)[:14] + '...' if leak else ''))


# ===========================================================================
#  B. AFTER THE DEPLOY.  Against production, read-only.
# ===========================================================================

VP = 'https://venueplay.com.au'
PP = 'https://partyplay.com.au'
# The Workers on their own names (custom domains, Dean 31 Oct 2026), which is what every page calls.
# Their old Cloudflare addresses still answer for the TV app, old emails and cached pages, and
# each_worker_is_the_right_worker asks those too, so neither name can quietly stop working.
VP_GAME = 'https://game.venueplay.com.au'
VP_API  = 'https://api.venueplay.com.au'
PP_API  = 'https://api.partyplay.com.au'
TOURING_API = 'https://api.gflamtouring.com.au'
OLD_WORKER_ADDRESSES = (('billing (old address)', 'https://venueplay-api.dean-tindale.workers.dev', 'venueplay-api'),
                        ('game (old address)', 'https://venueplay-game.dean-tindale.workers.dev', 'venueplay-game'),
                        ('partyplay (old address)', 'https://partyplay-api.dean-tindale.workers.dev', 'partyplay-api'),
                        ('touring (old address)', 'https://touring-api.dean-tindale.workers.dev', 'touring-api'))

# path -> a string that only appears when the page is genuinely there and current.
# A page answering 200 with the site's fallback HTML will not contain these.
VP_PAGES = {
    '/':                      'VenuePlay',
    '/play':                  'playingHere',
    '/tv':                    'adsRoot',
    '/app/':                  'vp-session.js',
    '/app/trivia/screen':     'VPScreenRouter',
    '/app/musical/screen':    'VPScreenRouter',
    '/app/raffle/screen':     'VPScreenRouter',
    '/app/members/screen':    'VPScreenRouter',
    '/app/trivia/play':       'VPFollow.start',
    '/app/musical/play':      'VPFollow.start',
    '/app/trivia/host':       'venueplay Trivia',   # the name in lowercase (Dean, 1 Nov 2026)
    '/app/musical/host':      'soundIsOnlyHere',
    '/app/raffle/host':       'Host Console',   # in the old title (venueplay Raffle: Host Console) and the new one (13 Nov 2026: venueplay: Raffle Host Console)
    '/app/members/host':      'Members',
    '/app/settings.html':     'settings',
    '/app/billing.html':      'billing',
    '/app/hq.html':           'venueplay Admin',
    '/app/vp-follow.js':      'FOLLOW THE HOST',
    '/app/vp-screen-router.js': 'THE BIG SCREEN FOLLOWS',
    '/app/vp-sign.js':        'VenuePlay broadcast-message signing',
    '/terms':                 'Terms',
    '/privacy':               'Privacy',
}

PP_PAGES = {
    '/':            'PartyPlay',
    '/start':       'checkout',
    '/booked':      'Send the email again',
    '/host':        'PARTY',
    '/run':         'runCharades',
    '/tv':          'Or on your phone, go to',
    '/play':        'Want tonight',
    '/album':       'album',
    '/admin':       'Text me a code',
    '/setup':       'HDMI',
    '/terms':       'Terms',
    '/privacy':     'Privacy',
    '/lib/pp-config.js':  'PPConfig',
    '/lib/pp-ticket.js':  'PPTicket',
}


def changed_files_since(ref='HEAD~1'):
    """The files this release actually changed, so we can wait for THOSE."""
    try:
        out = subprocess.run(['git', 'diff', '--name-only', ref, 'HEAD'],
                             capture_output=True, text=True, cwd=ROOT).stdout
        return [f.strip() for f in out.splitlines() if f.strip()]
    except Exception:
        return []


def redirected_away(path_in_repo, served):
    """Does the site's _redirects send this file's URL somewhere else (301/302/307/308)?

    Only exact sources count: a 200 line is a rewrite that still serves a page, and a source with
    * or :placeholder is a pattern this does not try to match (it answers False, so the file is
    still compared, which is the safe side)."""
    site = path_in_repo.split('/', 1)[0]
    rel = '/' + path_in_repo.split('/', 1)[1]
    try:
        lines = io.open(os.path.join(ROOT, site, '_redirects'), encoding='utf-8').read().splitlines()
    except (IOError, OSError):
        return False
    for line in lines:
        parts = line.split('#', 1)[0].split()
        if len(parts) < 3 or not parts[0].startswith('/') or '*' in parts[0] or ':' in parts[0]:
            continue
        if parts[2] in ('301', '302', '307', '308') and parts[0] in (rel, served):
            return True
    return False


def live_matches_local(path_in_repo):
    """Is the live page byte-identical to the file in this working copy?

    THIS is how you tell a deploy has landed. The fixed markers below never
    change between releases, so waiting on them returned "deployed" instantly
    even when the old build was still up, which is precisely the false pass this
    whole tool exists to stop. It caught me the first time I used it.
    """
    local = os.path.join(ROOT, path_in_repo)
    if not os.path.isfile(local):
        return None
    if path_in_repo.startswith('venueplay/'):
        base, rel = VP, path_in_repo[len('venueplay/'):]
    elif path_in_repo.startswith('partyplay/'):
        base, rel = PP, path_in_repo[len('partyplay/'):]
    else:
        return None                       # tools, docs: nothing is served
    # THE SAME NORMALISER verify-live uses, or this can never be true: Cloudflare rewrites
    # every html page on the way out (see tools/livenorm.py), and the .html form of a URL
    # answers 308, so the file is asked for at the path it is actually served at.
    sys.path.insert(0, os.path.join(ROOT, 'tools'))
    from livenorm import normalise, served_path
    # A FILE THE SITE'S _redirects SENDS AWAY IS NOT SERVED (9 Dec 2026): see-a-night.html 301s to
    # /quick, so the live answer is never this file and the wait in release.py step 3 timed out on it
    # for 30 minutes on a release that had landed. Not served = None, the same as a tools file.
    if redirected_away(path_in_repo, served_path(path_in_repo)):
        return None
    url = base + served_path(path_in_repo)
    status, body, _ = get(url)
    # 404.html is the one page that is RIGHT to answer 404 (14 Oct 2026): it is the not-found page.
    if status != 200 and not (rel == '404.html' and status == 404):
        return False
    want = io.open(local, 'rb').read()
    return normalise(body.encode('utf-8') if isinstance(body, str) else body) == normalise(want)


def release_is_live():
    """THE FILES THIS COMMIT CHANGED ARE WHAT IS SERVED, on every non-local run.

    pages_live below looks for markers that have been in every build for weeks, so it can
    only tell "a page" from "not a page"; it cannot tell the new build from the old one. The
    real comparison, file by file, lived only behind --wait, which the runbook never uses.
    So after a push the gate said green while the old build was still up (audit, 20 Sep
    2026). This compares every served file the last commit changed against what is live.
    """
    head('This release is live')
    changed = [f for f in changed_files_since()
               if f.startswith(('venueplay/', 'partyplay/')) and f.endswith(('.html', '.js'))
               and '/emails/' not in f and not f.endswith('.test.js')]
    if not changed:
        ok('this release is live', True, 'the last commit changed nothing that is served')
        return
    stale = [f for f in changed if live_matches_local(f) is False]
    ok('this release is live', not stale,
       '%d changed file(s) checked' % len(changed),
       why='still serving the old build for: ' + ', '.join(stale[:4]) +
           '. Cloudflare Pages takes three to twenty-five minutes; run again, or --wait')


def wait_for_deploy(minutes=30):
    """Sit here until THIS release is actually being served.

    Cloudflare Pages has taken anywhere from three to twenty-five minutes, and
    checking too early reads the old build. So compare the live pages against the
    files this release changed, which is the only thing that actually moves.
    """
    import time
    head('Waiting for Cloudflare Pages')
    changed = [f for f in changed_files_since()
               if f.startswith(('venueplay/', 'partyplay/')) and f.endswith(('.html', '.js'))]
    if changed:
        print('  %swaiting on %d changed file(s), e.g. %s%s' % (DIM, len(changed), changed[0], OFF))
        deadline = time.time() + minutes * 60
        started = time.time()
        while time.time() < deadline:
            stale = [f for f in changed if live_matches_local(f) is False]
            if not stale:
                ok('this release is live', True, 'took %d seconds' % (time.time() - started))
                break
            print('  %s...%s %d still on the old build, e.g. %s' % (DIM, OFF, len(stale), stale[0]))
            time.sleep(30)
        else:
            ok('this release is live', False,
               why='still stale after %d minutes: %s' % (minutes, ', '.join(stale[:3])))
    else:
        print('  %snothing served was changed in the last commit%s' % (DIM, OFF))

    targets = [(PP, p, m) for p, m in PP_PAGES.items()] + [(VP, p, m) for p, m in VP_PAGES.items()]
    deadline = time.time() + minutes * 60
    started = time.time()
    while time.time() < deadline:
        stale = []
        for base, path, marker in targets:
            status, body, _ = get(base + path)
            if status != 200 or marker not in body:
                stale.append(base.split('//')[1].split('.')[0] + path)
        if not stale:
            ok('both sites are serving the current build',
               True, 'took %d seconds' % (time.time() - started))
            return True
        print('  %s...%s %d page(s) still on the old build, e.g. %s'
              % (DIM, OFF, len(stale), stale[0]))
        time.sleep(30)
    ok('both sites are serving the current build', False,
       why='still stale after %d minutes: %s' % (minutes, ', '.join(stale[:3])))
    return False


def every_page_loads_what_it_calls():
    """A PAGE THAT CALLS A SHARED SCRIPT MUST LOAD IT.

    The win fanfare was silent on all eight screens for half a day because it moved into
    /app/vp-celebrate.js and not one page got the script tag. Nothing threw until the first
    call, and the first call was in front of a room.

    shared_scripts_live asks whether the file SERVES. This asks the other half, and it needs
    no network: does the page that calls VPCelebrate or PPGames actually pull the file that
    defines it? Both halves have to be true and neither implies the other.

    Comments are stripped first, and so are the src attributes of script tags, or a page
    would satisfy this by mentioning the name it fails to load."""
    head('Every page loads the shared script it calls')
    defines = {}
    for folder in (os.path.join(ROOT, 'partyplay', 'lib'),
                   os.path.join(ROOT, 'venueplay', 'app')):
        if not os.path.isdir(folder):
            continue
        for f in sorted(os.listdir(folder)):
            if not f.endswith('.js') or f.endswith('.test.js'):
                continue
            t = io.open(os.path.join(folder, f), encoding='utf-8', errors='ignore').read()
            for g in re.findall(r'root\.((?:VP|PP)[A-Za-z0-9_]+)\s*=', t):
                defines.setdefault(g, f)
    pages = []
    for base in (os.path.join(ROOT, 'partyplay'), os.path.join(ROOT, 'venueplay')):
        for d, dirs, fs in os.walk(base):
            dirs[:] = [x for x in dirs if x not in ('node_modules', '.git')]
            pages += [os.path.join(d, f) for f in sorted(fs) if f.endswith('.html')]
    missing = []
    for page in sorted(set(pages)):
        raw = io.open(page, encoding='utf-8', errors='ignore').read()
        body = re.sub(r'<!--.*?-->', ' ', raw, flags=re.S)
        body = re.sub(r'/\*.*?\*/', ' ', body, flags=re.S)
        body = re.sub(r'(^|[^:])//[^\n]*', r'\1', body)
        # the src attribute must not count as "using" the global
        body_nosrc = re.sub(r'<script[^>]*?src=["\'][^"\']*["\'][^>]*?>\s*</script>', ' ', body)
        # THE FILE MUST BE IN A REAL SCRIPT TAG, not merely named somewhere in the page.
        # The first version asked "is the filename anywhere in this file", and play.html
        # explains vp-celebrate.js in TWO comments, so deleting the actual script tag left
        # the check green and prove-checks called it BLIND. Comments are claims.
        loaded = set()
        for tag_src in re.findall(r'<script[^>]*?src=["\']([^"\']+)["\']', raw):
            loaded.add(os.path.basename(tag_src.split('?')[0]))
        for g, src in sorted(defines.items()):
            if re.search(r'\b' + g + r'\s*\.', body_nosrc) and src not in loaded:
                missing.append('%s calls %s and never loads %s' % (short(page), g, src))
    ok('every page loads the shared script it calls', not missing,
       '%d page(s), %d shared global(s)' % (len(set(pages)), len(defines)),
       why='; '.join(missing[:4]))


def shared_scripts_live(base, folder, url_prefix='/app/'):
    """EVERY shared script a page loads must come back as JavaScript.

    Cloudflare Pages answers a path it does not have with the HOMEPAGE and a 200,
    so a script that failed to deploy does not 404: the browser fetches 107 KB of
    HTML, fails to parse it, and the global it was supposed to define is simply
    not there. Nothing throws until the first call. On 2 Sep vp-qr.js came back
    exactly like that while it was mid-deploy, and the only symptom would have
    been no QR code on the venue's television.

    The list is derived from the folder rather than written down, because the
    hand-kept table above is where vp-qr.js, vp-feedback.js and vp-celebrate.js
    were all missing: a list of the files is a second copy of the files, and it
    goes stale the moment somebody adds one."""
    head('Shared scripts: served as JavaScript, not the homepage in disguise')
    names = sorted(f for f in os.listdir(folder)
                   if f.endswith('.js') and not f.endswith('.test.js'))
    for f in names:
        local = io.open(os.path.join(folder, f), encoding='utf-8').read()
        # VP or PP: PartyPlay's shared scripts were never checked at all, and they fail
        # exactly the same way. Hardcoding VP here is why: it was written for one product.
        m = re.search(r'root\.((?:VP|PP)[A-Za-z]+)\s*=', local)
        status, body, ctype = get_typed(base + url_prefix + f)
        # By Content-Type first, then by what the body STARTS with (gatelib.looks_like_homepage): the old
        # `'<html' in body[:2000]` called vp-tvhold.js the homepage on 4 Nov 2026 because its header
        # comment mentions the tag. The "does not define VPxxx" half below is unchanged.
        looks_html = gatelib.looks_like_homepage(status, ctype, body)
        why = ''
        good = status == 200 and not looks_html
        if looks_html:
            why = 'the homepage came back (%s), so this script is not deployed' % (ctype or 'no Content-Type')
        elif status != 200:
            why = 'HTTP %s' % status
        elif m and m.group(1) not in body:
            good, why = False, 'served, but does not define %s' % m.group(1)
        ok(f, good, '%s' % (('defines ' + m.group(1)) if (good and m) else ''), why=why)


def pages_live(name, base, table):
    head('%s pages: every listed page exists and is a page%s'
         % (name, '' if base in (VP, PP) else '   [%s]' % base))
    for path, marker in sorted(table.items()):
        status, body, final = get(base + path)
        if status != 200:
            ok(path, False, 'HTTP %s' % status)
        elif not is_real_page(body) and not path.endswith('.js'):
            ok(path, False, 'answered 200 with something that is not a page')
        elif marker not in body:
            ok(path, False, 'served, but "%s" is missing: the old build is still up' % marker[:34])
        else:
            ok(path, True, '%d KB' % (len(body) // 1024))


def every_page_is_reachable(name, base, folder, skip=()):
    """Every page in the repo, not only the ones somebody remembered to list.

    The table above is hand-written and will drift: a page added next month is a
    page nobody checks. This walks what is actually in the repository, so a file
    that stops being served is noticed by the tool rather than by a customer.
    """
    head('%s: every page in the repo is reachable' % name)
    root = os.path.join(ROOT, folder)
    if not os.path.isdir(root):
        # Not a fault in the site: this checkout does not have that folder, which
        # almost always means it is behind. Say THAT, rather than "no such folder",
        # which reads like the pages are missing when they are serving perfectly.
        ok('%s pages enumerated from the repo' % name, False,
           why='this working copy has no %s/ folder, so the pages could not be '
               'listed. It is probably out of date: run "git fetch && git status" '
               'and see how far behind it is.' % folder)
        return
    pages, bad = [], []
    for d, _, fs in os.walk(root):
        if any(x in d for x in ('emails', '.git')):
            continue
        for f in fs:
            if not f.endswith('.html') or f.startswith('_'):
                continue
            rel = os.path.relpath(os.path.join(d, f), root)
            if rel in skip:
                continue
            pages.append(rel)
    """HTTP 200 PROVES NOTHING ON THESE SITES.

    Cloudflare Pages serves the homepage, with a 200, for any path it does not
    have. /does-not-exist-probe returns the same 20 KB of index.html a real typo
    would. So this check, which asked for a 200 and a body over 300 bytes, would
    have passed a page that was never deployed at all - which is the only thing
    it was here to catch.

    The fallback is recognisable, though: it IS the homepage. So fetch the
    homepage once, and a page that comes back identical to it did not deploy.
    index.html is excused, being the homepage on purpose."""
    def same_page(x, y):
        """Two responses of the SAME page are not byte-identical: Cloudflare
        re-encodes every obfuscated email address with a fresh key on each
        response, so the homepage differs from itself in about 115 characters.
        Normalise those away and the comparison means what it says."""
        n = lambda t: re.sub(r'email-protection#[0-9a-f]+', 'email-protection',
                     re.sub(r'data-cfemail="[0-9a-f]+"', '', t or ''))
        return bool(x) and bool(y) and n(x) == n(y)

    _, home, _ = get(base + '/')
    home_len = len(home or '')
    for rel in sorted(pages):
        url = base + '/' + rel
        status, body, _ = get(url)
        if status != 200 or len(body) < 300:
            bad.append('%s (HTTP %s)' % (rel, status))
        elif rel != 'index.html' and same_page(body, home):
            bad.append('%s (the homepage came back, so this page is not deployed)' % rel)
    ok('all %d page(s) serve, and none of them is the homepage in disguise' % len(pages),
       not bad, '%d KB homepage to compare against' % (home_len // 1024),
       why='not served: ' + ', '.join(bad[:5]))


# Which source file each deployed Worker is pasted from, so a build stamp coming
# back from /health can be compared with the one in the repo.
WORKER_SOURCE = {
    'VenuePlay game':    'venueplay-backend/worker/venueplay-game.js',
    'VenuePlay billing': 'venueplay-backend/worker/venueplay-api-FULL.js',
    # THE BUILT FILE, because that is the one that goes to Cloudflare. It used to be the
    # SOURCE, which worked only while build-worker.py copied the source's BUILD line into the
    # build verbatim. It cannot any more: deploy-worker.py refuses a file whose stamp does not
    # match its OWN contents, and the build is source + inlined lib + header, so it never did.
    # PartyPlay was therefore the one Worker that could only be deployed by paste, which is
    # why its live build sat at 12 Sep. Now built, stamped, deployed and checked, all on the
    # same file. Found 17 Sep 2026. See the sibling check on the two stamps agreeing.
    'PartyPlay':         'partyplay-backend/worker/DEPLOY-partyplay-api.js',
}


def repo_build(name):
    """The stamp the repo says this Worker should be carrying.

    THIS RETURNED None FOR EVERY WORKER, ALWAYS, AND NOBODY NOTICED FOR WEEKS.

    It matched `const BUILD = '([0-9a-f]{8})'`: eight hex characters and nothing
    else. The real line has read `const BUILD = '11 Sep 2026, 05:39 - 9d0c48e0'`
    since stamps gained a date. No match, None returned, and the caller skips the
    check WITHOUT PRINTING ANYTHING, so "is running the current code" never once
    appeared in the output.

    What that cost: on 11 Sep 2026 five commits of BILLING changes sat undeployed
    while the full gate reported "All 205 checks passed". The one check whose whole
    job is to say "you have not pasted this yet" was the one that could not fire.
    The section footer of this very file still promises it: "it asks each Worker its
    own name and compares its build stamp to the repo".

    A regex that returns nothing looks exactly like a file that is fine. That is the
    third time this class has bitten this repo, so this one is loud: if the BUILD
    line cannot be read at all, say so instead of returning None quietly.
    """
    src_path = WORKER_SOURCE.get(name)
    if not src_path:
        return None
    p = os.path.join(ROOT, src_path)
    if not os.path.isfile(p):
        return None
    body = io.open(p, encoding='utf-8').read()
    m = re.search(r"const BUILD = '([^']+)'", body)
    if not m:
        return '(no BUILD line in %s)' % os.path.basename(src_path)
    return m.group(1)


def worker_health(name, api, needs_config=True):
    head('%s Worker' % name)
    status, body, _ = get(api + '/health')
    if status == 200:
        try:
            d = json.loads(body)
            ok('%s health' % name, d.get('ok') is True,
               why='missing: %s%s' % (', '.join(d.get('missing', [])) or 'nothing',
                                      '. ' + d['warning'] if d.get('warning') else ''))
            # Things that fail QUIETLY: no SMS and staff never get a sign-in code,
            # no email and welcome and invoice emails simply stop.
            for cap, on in (d.get('can') or {}).items():
                ok('%s can %s' % (name, cap), bool(on),
                   why='not configured, and it fails without saying anything')
            # A Worker is deployed by pasting it into a browser: no build, no
            # version, no way to tell which copy is running. "Did I paste that?"
            # was unanswerable, and today it was asked about a fix that decides
            # whether a discount can be applied at all.
            want = repo_build(name)
            if want:
                live = d.get('build')
                if not live:
                    note('%s build' % name,
                         'this deployed copy predates build stamps. Paste it once more and '
                         'this becomes a straight yes or no.')
                else:
                    ok('%s is running the current code' % name, live == want,
                       live,
                       why='LIVE has %s but the repo has %s. Paste %s.'
                           % (live, want, os.path.basename(WORKER_SOURCE[name])))
            if 'photos' in d:
                ok('%s photo store is bound' % name, d.get('photos') is True,
                   why='R2 is not bound as PHOTOS, so every photo and video upload '
                       'fails and the album is empty. Cloudflare > the Worker > '
                       'Settings > Bindings > R2 bucket, variable name PHOTOS.')
        except Exception:
            ok('%s health' % name, False, 'health did not answer JSON')
    else:
        ok('%s health' % name, status in (200, 404),
           'HTTP %s' % status if status != 404 else 'no /health on this Worker')


_SUITES_RUN = set()


def suite_passed(line):
    """Did a suite's last line say every check passed?

    TWO SHAPES, once: "ALL 26 CHECKS PASSED" and touring-api's "36 of 36 checks passed". Since 12 Nov
    2026 every reader asks tools/passwording.py instead (the deploy fast gate had its own rule and
    refused a release this gate had passed). A whole run is judged by passwording.run_passed; this
    one-line form stays for anything that kept only the last line. "35 of 36" is still a failure."""
    return passwording.last_line_ok(line)


# A SUITE THAT NOBODY RUNS, WITH THE REASON. Anything here is deliberately outside the
# gate. Anything NOT here and not run is a test that exists and proves nothing, which this
# repo has shipped twice.
RUN_BY_HAND = {
    'purge-closed-player-data.test.py':
        'it CREATES real venues and accounts, purges them and cleans up, so it is a live '
        'integration test and not something to run on every pre-push gate. Run it by hand '
        'before any change to purge-closed-player-data.py. It passed on 18 Sep 2026.',
}


def every_suite_is_run():
    """IS THERE A SUITE IN THIS REPO THAT NOTHING RUNS?

    The sweeps above say "a suite that is added is a suite that runs", and twice that was
    not true: a suite written beside venueplay/signage.html sat a directory above the sweep
    on 10 Sep, and ten PartyPlay suites read a copy of the project nobody ships and reported
    699 passing checks for weeks.

    Found again 18 Sep 2026, two of them. purge-closed-player-data.test.py, which covers the
    deletion of a closed venue's player list, so tier one, and touring-api.test.js. Neither
    was swept: .test.py is only collected under tools/, and .test.js only under venueplay,
    venueplay-backend and the PartyPlay folders. Both pass. Nobody knew, because a suite
    nobody runs is indistinguishable from one that does not exist.

    So this asks the level above: every test file in the repo is either run by this gate or
    named in RUN_BY_HAND with a reason."""
    head('Every suite in this repo is actually run')
    found = []
    for d, dirs, fs in os.walk(ROOT):
        dirs[:] = [x for x in dirs if x not in ('.git', 'node_modules', 'worktrees', '__pycache__')]
        for f in fs:
            if f.endswith('.test.js') or f.endswith('.test.py'):
                found.append(os.path.abspath(os.path.join(d, f)))
    orphans = sorted(p for p in set(found)
                     if p not in _SUITES_RUN and p not in _CHROME_SKIPPED and os.path.basename(p) not in RUN_BY_HAND)
    ok('no suite in this repo is left unrun',
       not orphans,
       '%d suite(s) run, %d run by hand on purpose%s' % (len(_SUITES_RUN), len(RUN_BY_HAND),
           (', %d Chrome suite(s) SKIPPED by --skip-chrome' % len(_CHROME_SKIPPED)) if _CHROME_SKIPPED else ''),
       why=('nothing runs these, so they prove nothing: '
            + ', '.join(short(p) for p in orphans[:4])))
    # AND THE EXCUSES MUST STILL POINT AT SOMETHING. A name left here after the file is
    # renamed excuses a suite that no longer exists and hides the one that replaced it.
    names = {os.path.basename(p) for p in found}
    stale = sorted(n for n in RUN_BY_HAND if n not in names)
    ok('every run-by-hand excuse still names a real suite', not stale,
       why='RUN_BY_HAND names a file that is not here any more: ' + ', '.join(stale[:4]))


def redirect_verdict(path, mustkeep, code, loc, apex='https://venueplay.com.au'):
    """Is this answer a correct www-to-apex redirect? Returns None if it is, else what is wrong.

    SPLIT OUT SO IT CAN BE PROVEN. As part of one_address_check it could only ever be tested
    against the live site, which currently answers correctly, so deleting either of the last
    two rules changed nothing and the mutation stayed green. A branch that cannot be made to
    fire is a branch nobody has checked. Here it takes the answer as arguments, so
    redirect-verdict.test.py can hand it the answers a broken edge rule would give."""
    if code not in (301, 302, 307, 308):
        return '%s answered %s, not a redirect' % (path, code)
    if not loc.startswith(apex):
        return '%s went to %s' % (path, loc)
    if loc.startswith(apex + '.'):
        return '%s went to a lookalike host: %s' % (path, loc)   # venueplay.com.au.evil.example
    if mustkeep and mustkeep not in loc:
        return '%s LOST the query string, went to %s' % (path, loc)
    return None


def one_address_check():
    """www.venueplay.com.au and venueplay.com.au both answered 200 and NEITHER redirected to the
    other, so they were two origins. Games worked on both, because the Workers reflect either,
    so nothing looked wrong. Logins did not: a browser keeps a session against the exact origin
    it was made on, so a host who signed in on one and later typed the other was silently signed
    out with nothing on screen to say why. Dean found it on 12 Sep 2026 by asking what a venue
    would actually type, which was a better question than any being asked in this file.

    Fixed at the edge with a Cloudflare redirect rule, which is the right place: it fires before
    a byte of HTML is sent, needs no JavaScript, and cannot flash the wrong page first. The
    first attempt was a snippet in all thirty-nine pages. It worked, and it was thirty-nine
    copies of one answer, so it came back out.

    THE CATCH WITH FIXING IT IN A DASHBOARD is that nothing in this repo would notice the rule
    being deleted. So this asks the live site. The query string is the part that matters most: a
    venue screen is /tv?their-slug, so a redirect that drops the query sends every television to
    the pairing screen instead of to their venue.

    LIVE ONLY. It was first written inside local_checks, where the name `live` does not exist,
    so the whole gate died with a NameError, and a grep over the output hid the crash and showed
    green. Read the last line of this tool, never a filtered slice of it."""
    head('Everything still arrives at one address')
    import urllib.request as _u

    class _NoRedir(_u.HTTPRedirectHandler):
        def redirect_request(self, *a, **k):
            return None

    # BOTH PRODUCTS. This checked VenuePlay only, and on 18 Sep 2026
    # www.partyplay.com.au answered 200 and redirected nowhere, so PartyPlay was two
    # origins. www.getpartyplay.com.au and www.venueplay.com.au both redirect correctly,
    # so the rule was simply never made for this one domain.
    #
    # It matters for PartyPlay the same way it mattered for VenuePlay, for a different
    # reason: play.html keeps the guest's identity in localStorage["ppPlayer"], which is
    # per ORIGIN. A guest who lands on www and later on the apex is a new person to the
    # browser, gets asked for a nickname again, writes a SECOND pp_players row, and that
    # row counts against the fifty player cap. Their bingo card state goes too.
    for site, apex, paths in (
            ('https://www.venueplay.com.au', 'https://venueplay.com.au',
             [('/', None), ('/app/', None), ('/tv?the-mini-bar', 'the-mini-bar')]),
            ('https://www.partyplay.com.au', 'https://partyplay.com.au',
             [('/', None), ('/play?code=ABC123', 'code=ABC123')])):
      bad = []
      for path, mustkeep in paths:
        url = site + path
        try:
            opener = _u.build_opener(_NoRedir)
            code, loc = None, ''
            try:
                # WITH A USER AGENT. Cloudflare answers a bare Python-urllib 403 on some
                # zones and not others, so this probe reported "403, not a redirect" for
                # www.partyplay.com.au while curl got a 200. That is a check failing for
                # the wrong reason, and it would have stayed red after the rule was added.
                opener.open(_u.Request(url, headers={'User-Agent': 'curl/8.7.1'}), timeout=15)
                bad.append(path + ' did not redirect at all'); continue
            except Exception as e:
                code = getattr(e, 'code', None)
                hdrs = getattr(e, 'headers', None)
                loc = hdrs.get('Location', '') if hdrs else ''
            v = redirect_verdict(path, mustkeep, code, loc, apex)
            if v:
                bad.append(v)
        except Exception as ex:
            bad.append('%s could not be checked: %s' % (path, str(ex)[:50]))
      ok('%s lands on the one address, query string and all' % site.split('//')[1],
         not bad, why='; '.join(bad[:3]) +
         '. Cloudflare -> the zone -> Rules -> Redirect Rules: hostname equals '
         + site.split('//')[1] + ' -> dynamic 301 to concat("' + apex +
         '", http.request.uri.path) preserving the query string')


def cors_checks(name, api, path, good_origins, bad_origin='https://evil.example'):
    head('%s: who the Worker lets in' % name)
    for o in good_origins:
        got = preflight(api, path, o)
        ok('allows %s' % o, got == o, why='answered %r, so a browser there throws the reply away' % got)
    got = preflight(api, path, bad_origin)
    ok('refuses %s' % bad_origin, got != bad_origin,
       why='it was ALLOWED IN. That site is not ours, so a stranger can call this '
           'Worker from a visitor browser. Paste the current Worker build.')


def public_key_cannot_reach_data():
    head('The public Supabase key must not reach anything')
    cfg = None
    for candidate in (os.path.join(ROOT, 'venueplay', 'app', 'trivia', 'screen.html'),
                      os.path.join(PARTYPLAY_SITE, 'lib', 'pp-config.js')):
        if os.path.isfile(candidate):
            cfg = io.open(candidate, encoding='utf-8').read()
            break
    if not cfg:
        ok('found a public key to test with', False, 'no config file')
        return
    url = (re.search(r'https://[a-z0-9]+\.supabase\.co', cfg) or [None])
    key = re.search(r'(eyJ[A-Za-z0-9_.-]{60,}|sb_publishable_[A-Za-z0-9_-]+)', cfg)
    if not url or not key:
        ok('found a public key to test with', False, 'could not read one out of the config')
        return
    url, key = url.group(0), key.group(0)
    h = {'apikey': key, 'authorization': 'Bearer ' + key}

    # PROVE THE PROBE WORKS BEFORE TRUSTING A CLEAN RESULT. A table that is
    # readable must come back as a JSON LIST. If the key is refused, or the URL is
    # wrong, the answer is an object, and "no rows in an object" is not evidence of
    # anything. So a non-list is a FAILURE of the check, not a pass.
    reachable, _rb, _ = get(url + '/rest/v1/vp_venues?select=id&limit=1', headers=h)
    ok('the RLS probe can actually reach the database', reachable == 200,
       'HTTP %s' % reachable,
       why='the probe never asked, so every result below would be meaningless')

    # EVERY TABLE AND VIEW THE CODE NAMES, not seven picked by hand. The audit of 20 Sep 2026
    # found the members list, the staff table, the signing keys and every view unprobed. The
    # names come from the shipped code, so a table added tomorrow is probed tomorrow. A name
    # that is not a relation (a function, a constraint, an image file) answers "not found" and
    # is skipped; that is neither a leak nor a refusal.
    names = set(['vp_venues', 'vp_players', 'vp_sessions', 'vp_captures', 'pp_licences', 'pp_admins', 'vp_games'])
    name_re = re.compile(r'\b(vp_[a-z0-9_]+|pp_[a-z0-9_]+|v_vp_[a-z0-9_]+|venueplay_[a-z0-9_]+)\b')
    for top in ('venueplay', 'venueplay-backend', 'partyplay', 'partyplay-backend'):
        for d, _, fs in os.walk(os.path.join(ROOT, top)):
            if 'node_modules' in d or '.git' in d:
                continue
            for f in fs:
                if not (f.endswith('.js') or f.endswith('.html')) or f.endswith('.test.js'):
                    continue
                try:
                    names.update(name_re.findall(io.open(os.path.join(d, f), encoding='utf-8', errors='ignore').read()))
                except Exception:
                    pass
    skipped, probed = [], 0
    for t in sorted(names):
        status, body, _ = get(url + '/rest/v1/' + t + '?select=*&limit=1', headers=h)
        try:
            d0 = json.loads(body)
        except Exception:
            d0 = None
        if isinstance(d0, dict) and (d0.get('code') in ('42P01', 'PGRST205', 'PGRST200') or status == 404):
            skipped.append(t)
            continue
        probed += 1
        # FOUR ANSWERS, and only two of them are good:
        #   a list with rows   -> the table is READABLE. This is the leak.
        #   an empty list      -> reachable, RLS returned nothing. Good.
        #   permission denied  -> no grant at all. Better than good.
        #   anything else      -> we never asked, and silence is not safety.
        good, note = False, ''
        try:
            d = json.loads(body)
            if isinstance(d, list):
                good = len(d) == 0
                note = 'IT RETURNED %d ROW(S)' % len(d)
            else:
                msg = str(d.get('message') or '')
                if 'permission denied' in msg.lower() or d.get('code') == '42501':
                    good, note = True, 'no grant at all'
                else:
                    note = 'the probe could not ask: %s %s' % (status, msg[:60])
        except Exception:
            note = 'the probe could not ask: unreadable answer, HTTP %s' % status
        ok('cannot READ %s' % t, good, note if good else '', why=note)
    ok('the probe covered every relation the code names', probed >= 30,
       '%d probed, %d names were not relations' % (probed, len(skipped)),
       why='fewer than thirty relations answered, so the name scan or the probe is broken')

    for t in ('vp_venues', 'pp_licences', 'pp_admins'):
        status, body = post(url + '/rest/v1/' + t, {}, h)
        ok('cannot WRITE %s' % t, status in (401, 403),
           why='HTTP %s: the write was not refused' % status)


def venue_code(slug):
    """The same hash the site uses to turn a slug into a channel code."""
    t = ''.join(c for c in slug.lower() if c.isalnum())
    h = 2166136261
    for ch in t:
        h ^= ord(ch)
        h = (h * 16777619) & 0xffffffff
    A, out, x = 'ACDEFGHJKMNPQRSTUVWXYZ2345679', '', (h or 1)
    for _ in range(6):
        x = (x * 1103515245 + 12345) & 0xffffffff
        out += A[x % len(A)]
    return out


def _no_comments(js):
    """Strip // and /* */ so a check reads CODE, not the prose explaining it.

    Without this, the comment written above the tv.html fix - which naturally says the
    word CLOSED several times - satisfied the search for CLOSED, and putting the bug
    back left this check GREEN. A checker that reads its own documentation as evidence
    proves nothing. The same fault was fixed in check-defs.py the same evening, where
    the words "time(s)" in a sentence were read as a call to a function called time.
    """
    out, i, n, q = [], 0, len(js), None
    while i < n:
        c = js[i]
        if q:
            out.append(c)
            if c == '\\' and i + 1 < n: out.append(js[i+1]); i += 2; continue
            if c == q: q = None
            i += 1; continue
        if c in ('"', "'", '`'): q = c; out.append(c); i += 1; continue
        if c == '/' and i + 1 < n and js[i+1] == '/':
            while i < n and js[i] != '\n': i += 1
            continue
        if c == '/' and i + 1 < n and js[i+1] == '*':
            i += 2
            while i + 1 < n and not (js[i] == '*' and js[i+1] == '/'): i += 1
            i += 2; continue
        out.append(c); i += 1
    return ''.join(out)



def _decls_inside_blocks(src):
    """Every `function name(...)` written as the FIRST thing inside an if/for/while/try
    block. Returns (name, line) pairs.

    WHY THIS EXISTS. On 16 September 2026 tvStatus landed inside connectRealtime's first
    if - the branch that runs only while the Supabase library is still loading. A function
    declaration in a block is BOUND WHEN THE BLOCK RUNS (Annex B), so on every screen where
    the CDN was quick it was never bound at all, and the venue television at Tugun Bowls
    Club spent the day throwing "TypeError: tvStatus is not a function" out of its
    SUBSCRIBED handler. It never said Connected, never recorded which road it took, and
    could no longer mark itself unsubscribed when the channel closed: a deaf screen would
    have gone on claiming it was fine. The file PARSED, and all 292 checks here were green.

    DELIBERATELY NARROW, because the wide version was wrong. The first attempt tracked
    brace depth across the whole script and named four innocent functions in two files: a
    regular expression literal containing a quote sends any scanner that is not a real
    JavaScript tokeniser off by one brace and it never recovers. Rather than ship a check
    that cries wolf, this reads only the shape that actually shipped - an opening control
    block, then comments, then a declaration - which needs no brace counting at all and
    which prove-checks.py can put back and watch go red.

    What it therefore does NOT catch: a declaration buried further down inside a block.
    Opening the screen is still the thing that finds those. See venueplay/screen-check.html.
    """
    lines = src.split('\n')
    # ...and the trailing { must be the block's own. `if(!DEMO) ch.subscribe(function(s){`
    # opens a FUNCTION body, where a declaration is bound perfectly normally, and reading
    # that as a control block named four healthy screens on the first run of this check.
    OPENS = re.compile(r'^\s*(?:\}\s*else\s+)?(?:if|for|while|switch|try|else)\b'
                       r'(?![^\n]*(?:function|=>))[^\n]*\{\s*$')
    DECL  = re.compile(r'^\s*function\s+([A-Za-z_$][\w$]*)\s*\(')
    CLOSE = re.compile(r'^\s*\}')
    # IT USED TO LOOK ONLY AT THE FIRST STATEMENT IN THE BLOCK, and only report that.
    # Proved blind on 17 Sep 2026: a function planted as the THIRD statement inside an if,
    # and called from outside it, sailed through. That is the same fault as tvStatus, just
    # a few lines lower down, and it is the more likely shape of the two.
    #
    # Widening to "a declaration ANYWHERE inside a control block" names 53 things in this
    # repo, and nearly all of them are honest little helpers used right where they are
    # declared, which is fine and is how the brace-counting version wrongly accused four
    # healthy screens. So this applies the rule the docstring above already states, and the
    # only one that is actually a fault: declared inside a block AND the name used OUTSIDE
    # that block. Measured across every page and script before changing it, that combination
    # occurs ZERO times today, so this is strictly more catching and costs nothing.
    out, i = [], 0
    while i < len(lines) - 1:
        if OPENS.match(lines[i]):
            base = len(lines[i]) - len(lines[i].lstrip())
            end = len(lines)
            for j in range(i + 1, len(lines)):
                t = lines[j]
                if t.strip() and (len(t) - len(t.lstrip())) <= base and CLOSE.match(t):
                    end = j
                    break
            outside = '\n'.join(lines[:i] + lines[end:])
            for j in range(i + 1, min(end, len(lines))):
                m = DECL.match(lines[j])
                if not m:
                    continue
                name = m.group(1)
                # Called from outside the block it lives in. The dot guard keeps obj.name()
                # from counting: that is a property, not this declaration.
                if re.search(r'(?<![\w$.])' + re.escape(name) + r'\s*\(', outside):
                    out.append((name, j + 1))
        i += 1
    return out


def each_worker_is_the_right_worker():
    """IS THE THING AT THIS URL THE WORKER THAT BELONGS HERE?

    A Worker is deployed by pasting a file into a browser, and there are three of
    them. On 31 Aug the game Worker went into the billing Worker's slot. Checkout
    answered 404, every founding page lost its price check, the account page and
    the add-card links died, and what this tool said was "billing health HTTP 503",
    which is true and tells you nothing about why.

    Each Worker already says its own name in /health. Ask it. A Worker that is
    healthy but is the WRONG ONE is the failure that reads as something else."""
    head('Each Worker is the one that belongs at its URL')
    for label, url, want in (('billing', VP_API, 'venueplay-api'),
                             ('game', VP_GAME, 'venueplay-game'),
                             # PartyPlay only has one Worker, so it cannot be
                             # confused with its sibling -- but it CAN be handed a
                             # VenuePlay file, which is exactly what happened in
                             # the other direction on 31 Aug.
                             ('partyplay', PP_API, 'partyplay-api'),
                             ('touring', TOURING_API, 'touring-api')) + OLD_WORKER_ADDRESSES:
        # BOTH NAMES FOR EACH WORKER (31 Oct 2026). The pages call the custom domains; the TV app
        # (Venue.GAME_API), every email sent before 31 Oct and any cached page call the old ones.
        # A route or custom domain removed in the dashboard would break one set silently.
        status, body, _ = get(url + '/health')
        try:
            got = (json.loads(body) or {}).get('worker')
        except Exception:
            got = None
        # TWO DIFFERENT ANSWERS, and only one of them is an emergency.
        #
        # A worker naming itself as a DIFFERENT worker means the wrong file went
        # into this slot, which is what happened on 31 Aug: checkout answered 404
        # and nobody could sign up. That fails.
        #
        # No name at all just means a build older than the line that added the
        # name. Saying "the wrong file was pasted" there would be a lie, and a
        # check that cries wolf is one people learn to push past.
        if got is None:
            # Not answering at all is not "an old build": a custom domain or route taken away in
            # the dashboard answers with an error page, and that must be red.
            ok('the %s URL names itself' % label, status == 200, 'no name yet, so this build predates it',
               why='%s/health answered HTTP %s, so nothing calling this address reaches the Worker' % (url, status))
        else:
            ok('the %s URL is answering as %s' % (label, want), got == want, got,
               why='it is answering as "%s". The wrong file was pasted into this Worker: '
                   'billing takes venueplay-api-FULL.js, game takes venueplay-game.js.' % got)


def venue_codes_are_unique():
    """ONE CODE, ONE VENUE.

    A venue's join code is a hash of its slug, so two venues can land on the same
    six characters, and the Worker's lookup used to keep whichever it read last:
    every phone typing that code would have joined the wrong pub's game, and any
    marketing opt-in behind it would have been written to the wrong venue's list.
    The Worker now refuses an ambiguous code for both venues and counts the clashes.

    This asks it. The count must be zero, and it matters before it is a problem,
    because these codes go on printed signage."""
    head('Every venue has a code of its own')
    status, body, _ = get(VP_GAME + '/health')
    try:
        d = json.loads(body)
    except Exception:
        d = {}
    if 'venue_code_clashes' not in d:
        note('venue code clashes', 'the deployed game Worker predates this check')
        return
    n = d.get('venue_code_clashes')
    ok('no two venues share a join code', n == 0,
       '%s venue(s) clash' % n if n else 'checked against every venue',
       why=str(d.get('venue_code_clash_detail'))[:160] +
           '. Re-slug one of them, and do not print signage for either until it is fixed.')


def four_switches_dean_said_yes_to():
    """THE FOUR SWITCHES DEAN SAID YES TO ON 2 DEC (INBOX 1029): the free start, the robot check, the Christmas closed
    date, the raffle countdown. tools/switched-on.py is the one judge (proven offline by tools/switched-on.test.py);
    this only prints its lines. Run here with NO expectations, because this gate runs straight after a release's
    deploy and before main has set anything: broken wiring is red, a switch that is not on yet is a note. Inside the
    Christmas window the closed date judges itself. Main's own check after setting them:
    VP_EXPECT_ON=turnstile,closed,countdown python3 tools/switched-on.py"""
    head('The four switches Dean said yes to on 2 Dec')
    spec = importlib.util.spec_from_file_location('switched_on', os.path.join(ROOT, 'tools', 'switched-on.py'))
    so = importlib.util.module_from_spec(spec)
    try:
        spec.loader.exec_module(so)
    except Exception as e:
        ok('tools/switched-on.py loads', False, why=str(e)[:120])
        return
    for kind, label, detail in so.run(lambda u: get(u)[:2], so.today_brisbane(), set()):
        if kind == 'note':
            note(label, detail)
        else:
            ok(label, kind == 'ok', detail if kind == 'ok' else '', why=detail if kind != 'ok' else '')


def health_switches_are_as_planned():
    """EVERY SWITCH /health SHOWS, AGAINST THE RELEASE PLAN (7 Dec 2026, R1 of cloudflare-settings-answers-2dec.md).
    venueplay-api /health says offer_start, sms_hook_binding, turnstile_secret and closed_dates (true/false only);
    venueplay-sms says caps (on/watch/off) and caps_store (true/false). tools/switch-expect.json says what each should
    be for the current plan; a difference is RED and names the switch. tools/health-switches.py is the one judge
    (proven offline by tools/health-switches.test.py); this only prints its lines. A build older than the answers is
    a note (the build line above is already red for it). A release that switches something on changes the table in
    the same commit."""
    head('Every switch /health shows is as the plan expects')
    spec = importlib.util.spec_from_file_location('health_switches', os.path.join(ROOT, 'tools', 'health-switches.py'))
    hs = importlib.util.module_from_spec(spec)
    try:
        spec.loader.exec_module(hs)
    except Exception as e:
        ok('tools/health-switches.py loads', False, why=str(e)[:120])
        return
    for kind, label, detail in hs.run(lambda u: get(u)[:2]):
        if kind == 'note':
            note(label, detail)
        else:
            ok(label, kind == 'ok', detail if kind == 'ok' else '', why=detail if kind != 'ok' else '')


def founding_windows_are_open():
    """THE PAGE PROMISES A PRICE. THE WORKER DECIDES ONE. Do they agree?

    A state page is static HTML with a founding code baked into it. The Worker
    grants the founding rate only if that code is in its FOUNDING_CODES
    environment variable. Nothing has ever compared the two, and when they
    disagree the venue reads $2.50 on the page, is charged $3.00 at the card,
    and there is nothing on screen to explain it. The Worker's own comments
    describe that happening on /qld and /vic.

    /founding?code= is public and answers yes or no, so this can ask for every
    page in the repo. A window Dean has deliberately retired should have had its
    page taken down or its code rolled to the new month, so a "no" here is worth
    a look either way.
    """
    """A PAGE THAT ACTS ON SOMEONE ELSE'S VENUE MUST SAY SO ON SCREEN.

    Two localStorage keys decide which venue a page acts on. vpCurrentVenue is the
    venue the user picked. vpImpersonate is set by hq.html "View as" and is sent as
    the X-VP-Venue header, which is how an HQ admin acts on a venue they are staff of
    nowhere. Nothing clears vpImpersonate when you navigate straight to a page, so it
    can be left over from an earlier View-as.

    index.html has shown a gold "Viewing <venue> from VenuePlay Admin" banner since
    View-as shipped. billing.html sent the header and showed NOTHING, and billing.html
    is the page with the subscription, the plan change and the cancel button. An admin
    could read one venue's billing believing it was another's and cancel the wrong
    subscription. Found 14 Sep 2026.

    So: send the header, show the venue. This is a money check."""
    head('A page acting on another venue says whose account it is')
    silent = []
    appdir = os.path.join(ROOT, 'venueplay', 'app')
    pages = []
    if os.path.isdir(appdir):
        for dirpath, _dirs, names in os.walk(appdir):
            for n in names:
                if n.endswith('.html'):
                    pages.append(os.path.join(dirpath, n))
    for f in sorted(pages):
        src = io.open(f, encoding='utf-8').read()
        code = re.sub(r'<!--.*?-->', '', src, flags=re.S)
        code = re.sub(r'/\*.*?\*/', '', code, flags=re.S)
        # The danger is narrow: a page that takes the venue from the STORED flag, which
        # can be left over from an earlier View-as. onboard.html also sends X-VP-Venue but
        # passes the id straight into the call for a venue being created in that flow, so
        # there is nothing stale to be wrong about. Flagging it was a false positive, and
        # an over-broad check that cries wolf is a check people learn to ignore.
        if 'X-VP-Venue' not in code:
            continue
        if 'vpImpersonate' not in code:
            continue
        # IT MUST BUILD THE BANNER AND PUT IT IN THE DOCUMENT, not merely mention it.
        # First attempt matched the string "vpImpBar" anywhere in the file, so renaming
        # the element the banner is actually built from left the check green. A check
        # that cannot fail is worse than no check, because the green line says the job
        # was done. So: the venue's name must reach markup, and that markup must be
        # inserted into the page.
        # AND THE INSERTION MUST BE THE BANNER'S OWN. Matching insertBefore anywhere in
        # the file left this green when the insert was deleted: billing.html is 140KB of
        # DOM work and something always matches. So look only in the window around the
        # name, which is the banner's own code.
        m = re.search(r'(?:innerHTML|textContent)[\s\S]{0,400}?esc\(\s*imp\.name', code)
        ok_here = False
        if m:
            window = code[m.start():m.end() + 700]
            ok_here = bool(re.search(r'(?:insertBefore|prepend|appendChild)\s*\(', window))
        if not ok_here:
            silent.append(short(f))
    ok('every page sending X-VP-Venue shows whose venue it is', not silent,
       why='sends the header with nothing on screen naming the venue, so an admin can act '
           'on the wrong account: ' + ', '.join(sorted(silent)[:4]))

    head('Every founding page can still get the price it promises')
    root = os.path.join(ROOT, 'venueplay')
    pages = [f for f in sorted(os.listdir(root))
             if f in ('nsw.html','qld.html','vic.html','sa.html','wa.html',
                      'nt.html','tas.html','act.html',
                      # /last-call is NATIONAL. It carries one code per state and
                      # picks between them from the venue's postcode, because the
                      # Worker's gate compares a code's prefix to that postcode and
                      # a made-up national prefix matches nothing. See
                      # founding-postcode-agree.test.js.
                      'last-call.html')] if os.path.isdir(root) else []
    if not pages:
        return
    shut, unreachable = [], []
    # A row marked `ended: true` in /app/vp-offer.js is a month that is over (1 Nov 2026): its code is
    # SUPPOSED to be shut, and the page then quotes the standard rate. The local gate holds that marking
    # to a month that has really ended and to a page that handles it ("no founding page has outlived
    # its own deadline"), so here it is not asked about.
    # (19 Dec 2026: `endsWithMonth: true` counts once its month is over, Brisbane date; before that the code is still sold.)
    ended_rows = offer_codes_marked_ended(offer_table_source(), brisbane_today())   # Brisbane's day (rcdate, 19 Dec 2026), as the comment says
    for b in pages:
        src = io.open(os.path.join(root, b), encoding='utf-8').read()
        if b == 'nsw.html':
            src += offer_table_source()     # its rows are in /app/vp-offer.js since 29 Oct 2026
        # A state code (NSW-OCT-2026) or a month code (OFFER-NOV-2026, nsw.html, 25 Sep 2026). Read
        # whole: unanchored, OFFER-NOV-2026 came back as FER-NOV-2026, a code nobody could add.
        codes = sorted(set(re.findall(r'(?<![A-Z])(?:OFFER|[A-Z]{2,3})-[A-Z]{3}-20\d\d', src)))
        if not codes:
            continue
        # Ask about EVERY code on the page. /last-call carries seven, one per state,
        # and taking codes[0] would have declared it healthy while six states were
        # shut and being charged $3.00 against a page promising $2.50.
        for code in codes:
            if b == 'nsw.html' and code in ended_rows:
                continue
            status, body, _ = get(VP_API + '/founding?code=' + code)
            # AN UNANSWERED QUESTION IS NOT A NO. /founding lives on the billing
            # Worker, so when the wrong file is pasted into that slot the route 404s
            # and every page looked shut. On 5 Sep this printed "the Worker will
            # charge STANDARD on act, nsw, nt, qld" when the truth was that nothing
            # had been asked. Say which, because the two need opposite actions: one
            # is an env var to edit, the other is a Worker to re-paste.
            try:
                answer = json.loads(body)
            except Exception:
                answer = None
            if not isinstance(answer, dict) or 'open' not in answer:
                unreachable.append('%s (HTTP %s)' % (b, status))
            elif answer.get('open') is not True:
                shut.append('%s (%s)' % (b, code))
    if unreachable:
        ok('the founding-code route answers at all', False,
           why='%s could not be asked: %s. That is the billing Worker refusing, '
               'not a closed window. Check the right file is in the venueplay-api slot.'
               % (len(unreachable), ', '.join(unreachable[:4])))
    ok('all %d founding page(s) have a live code' % len(pages), not shut,
       why='the Worker will charge STANDARD on: ' + ', '.join(shut[:4]) +
           '. Either add the code to FOUNDING_CODES or take the page down.')


def no_session_left_open():
    """A session nobody closed is a billing problem, not just untidy.

    /session/close only ever runs in the browser, so a host who shuts the tablet
    without signing out leaves the session open. Every later night's players then
    append to that SAME session, and when it finally closes one invoice bills
    every player who ever played across all of them. It has happened once
    already: session 9206e83c sat open for 23 days across two separate nights.

    THIS CHECK USED TO ASK THE WORKER ABOUT ONE VENUE, and it was wrong twice
    over. It asked the public /play/live endpoint about a hand-maintained list of
    slugs that held ONE name while seventeen venues were active, and it printed
    "has no session left open" for every answer that was not "live with no game",
    which includes every case it could not judge. On 10 Sep 2026 it said
    the-average-joe had no session left open while that venue held a session
    opened on 26 August, never ended, with 4 billable players and 3 over the plan
    cap. Both statements were true at once: the session read not-live because it
    was CANCELLED, and cancelled is not ended.

    ended_at is a column, so ask the database, and ask about every venue. That is
    what check-stale-sessions.py does, and it is a separate tool because it needs
    the service credentials this one deliberately does not carry.
    """
    head('No venue has a session nobody closed')
    tool = os.path.join(ROOT, 'venueplay-backend', 'tools', 'check-stale-sessions.py')
    env_file = os.path.join(os.path.expanduser('~'), '.gflam-migrate.env')
    if not os.path.exists(tool):
        ok('the stale session check exists', False,
           why='venueplay-backend/tools/check-stale-sessions.py is missing')
        return
    if not os.path.exists(env_file):
        note('sessions: NOT CHECKED',
             'no ~/.gflam-migrate.env on this machine, so the database was never asked. '
             'This is deliberately not a pass: run check-stale-sessions.py where the '
             'credentials are.')
        return
    r = subprocess.run([sys.executable, tool], capture_output=True, text=True, timeout=180)
    out = (r.stdout or '') + (r.stderr or '')
    last = [l for l in out.splitlines() if l.strip()]
    tail = last[-1].strip() if last else 'no output'
    ok('no unclosed session can be billed, at any venue', r.returncode == 0,
       detail=tail,
       why='run venueplay-backend/tools/check-stale-sessions.py for which venue and which session')


def nobody_can_reach_another_venue():
    """A REAL SIGNED-IN HOST TRIES TO READ AND WRITE SOMEBODY ELSE'S VENUE.

    tools/tenant-isolation-attack.py signs in as a real test host and then goes after another
    venue's members, players, staff rows, opt-in captures, draw results and night reports, both
    straight at the database with the key out of play.html and through the Worker with a valid
    token. Everything it tries must be refused.

    IT WAS ADDED TO THE GATE ON 17 SEP 2026 BECAUSE IT COULD NOT RUN. It looked only for a
    JWT-shaped anon key (eyJ...) and Supabase had moved to sb_publishable_, so it died on an
    AttributeError before making a single request. An isolation attack that never attacks is the
    worst kind of check to own: its silence reads as safety. It was not in the gate, so nothing
    noticed. Now it is, and a tool that cannot run is a FAILURE here, not a quiet skip.
    """
    # Called from inside the live-only branch, so there is no flag to test here.
    head('The isolation attack: a host tries to reach another venue')
    tool = os.path.join(ROOT, 'tools', 'tenant-isolation-attack.py')
    # READ THE PATH OUT OF THE TOOL, never guess it. My first version looked for
    # ~/.vp-test-host-password, which does not exist, so this printed NOT CHECKED while the tool
    # itself ran perfectly well minutes earlier. A check that reports "cannot run" when it can is
    # the same fault as one that reports "fine" when it is not: either way nobody learns anything.
    pw = os.path.join(os.path.expanduser('~'), '.gflam-migrate', 'test-host.pass')
    if not os.path.isfile(tool):
        ok('the isolation attack tool exists', False, why='tools/tenant-isolation-attack.py is missing')
        return
    if not os.path.isfile(pw):
        note('isolation attack: NOT CHECKED',
             'no test host password on this machine, so nobody signed in. Deliberately not a '
             'pass: run venueplay-backend/tools/make-test-host.py, then this tool, where the '
             'credentials are.')
        return
    r = subprocess.run([sys.executable, tool], capture_output=True, text=True, timeout=600)
    out = ((r.stdout or '') + (r.stderr or '')).strip()
    lines = [l.strip() for l in out.splitlines() if l.strip()]
    bad = [l for l in lines if l.startswith('FAIL') or 'LEAK' in l]
    n = len([l for l in lines if l.startswith('ok ')])
    # A crash is not a pass. Traceback means the tool could not attack at all.
    crashed = 'Traceback' in out or r.returncode not in (0,)
    ok('no signed-in host can reach another venue (%d checks)' % n,
       not crashed and not bad and 'No leak found' in out,
       detail=('; '.join(bad[:2]) if bad else (lines[-1] if lines else 'no output')),
       why='run python3 tools/tenant-isolation-attack.py. If it crashed rather than failed, the '
           'attack never happened, which is not the same as nothing being wrong')

    # AND CAN IT STILL FAIL? Three of its six data lines could not, for ten days, because they
    # looked for a venue_id those tables do not have (audit, 20 Sep 2026). --prove tells it the
    # test venue's own members list is somebody else's. The host can read those members, so a
    # detector that works has to shout LEAK. One that stays green here is decoration.
    rp = subprocess.run([sys.executable, tool, '--prove'], capture_output=True, text=True, timeout=600)
    outp = (rp.stdout or '') + (rp.stderr or '')
    ok('and the members isolation check goes red when it is shown a foreign row',
       'Traceback' not in outp and any('LEAK' in l and 'members' in l for l in outp.splitlines()),
       detail='blinded on purpose, it said: ' + (([l.strip() for l in outp.splitlines() if 'members' in l] or ['nothing'])[0][:90]),
       why='tools/tenant-isolation-attack.py --prove must report a LEAK for members. If it does '
           'not, the members line is measuring an empty table again and proves nothing')


def every_active_venue_knows_its_state():
    """THE COMPLIANCE CARD THAT CANNOT NAME THE REGULATOR.

    Before bingo, musical bingo, a raffle or a members draw, vp-gaming.js shows the
    host their own state's rules. Which state comes from vp_venues.au_state, derived
    by the Worker from the venue's postcode. No postcode, no state, and the card says
    "We do not know which state this venue is in yet."

    Nothing goes red when that happens. The night runs. On a product whose gaming card
    exists because of Queensland's OLGR, that sentence is the one it must never show.

    Found on 11 Sep 2026 by running a real raffle on a test venue and READING the card,
    which is the only way it could have been found: no check in this repo looked at it.
    Four active venues were in that state, tugun-bowls among them.

    Separate tool, same reason as the stale-session check: it needs the service
    credentials this one deliberately does not carry. The public key reads vp_venues
    and gets zero rows, so a version built on the public key would pass for ever.
    """
    head('Every active venue can be shown its own state\'s gaming rules')
    tool = os.path.join(ROOT, 'venueplay-backend', 'tools', 'check-gaming-state.py')
    env_file = os.path.join(os.path.expanduser('~'), '.gflam-migrate.env')
    if not os.path.exists(tool):
        ok('the gaming state check exists', False,
           why='venueplay-backend/tools/check-gaming-state.py is missing')
        return
    if not os.path.exists(env_file):
        note('gaming state: NOT CHECKED',
             'no ~/.gflam-migrate.env on this machine, so the database was never asked. '
             'This is deliberately not a pass: run check-gaming-state.py where the '
             'credentials are.')
        return
    r = subprocess.run([sys.executable, tool], capture_output=True, text=True, timeout=180)
    out = (r.stdout or '') + (r.stderr or '')
    last = [l for l in out.splitlines() if l.strip()]
    tail = last[-1].strip() if last else 'no output'
    ok('no active venue is told we do not know its state', r.returncode == 0,
       detail=re.sub(r'\033\[[0-9;]*m', '', tail),
       why='run venueplay-backend/tools/check-gaming-state.py for which venue')


def stripe_fields_still_exist():
    """EVERY STRIPE FIELD THIS CODE READS, AGAINST REAL OBJECTS.

    Dean, 11 Sep 2026: "FML! Seriously you picked up old stripe code this morning. I told
    you to audit the billing." He was right. Stripe moved and removed fields in the 2025
    API versions and this repo had been bitten three times, each found by accident:
    subscription.current_period_end (moved onto the item), discount.coupon (now under
    source.coupon), and invoice.paid (gone), which broke live-overage-test.py in BOTH
    directions at once and reported the first overage ever collected as a failure.

    Fixing them one at a time is not an audit. This runs the sweep.
    """
    head('Every Stripe field this code reads still exists')
    tool = os.path.join(ROOT, 'venueplay-backend', 'tools', 'check-stripe-fields.py')
    env_file = os.path.join(os.path.expanduser('~'), '.gflam-migrate.env')
    if not os.path.exists(tool):
        ok('the Stripe field check exists', False, why='check-stripe-fields.py is missing')
        return
    if not os.path.exists(env_file):
        note('Stripe fields: NOT CHECKED',
             'no ~/.gflam-migrate.env on this machine, so Stripe was never asked. '
             'Deliberately not a pass.')
        return
    r = subprocess.run([sys.executable, tool], capture_output=True, text=True, timeout=180)
    out = re.sub(r'\033\[[0-9;]*m', '', (r.stdout or '') + (r.stderr or ''))
    last = [l for l in out.splitlines() if l.strip()]
    ok('no field is read that Stripe no longer sends', r.returncode == 0,
       detail=last[-1].strip() if last else 'no output',
       why='run venueplay-backend/tools/check-stripe-fields.py for which field and which line')


def nobody_paid_and_got_nothing():
    """PartyPlay is delivered by ONE email. A failed send is a log line nobody reads.

    The webhook catches a failed sendLicenceEmail on purpose, and that is right: an
    email that will not send must not undo a payment or make Stripe retry a webhook
    that already granted the licence. But it means the row stays 'paid', the buyer
    has no code and no host key, and nothing inside the business knows. The first
    anyone hears is somebody asking where their party went, if they bother.
    """
    head('Every browser key actually works against the project it is paired with')
    """A URL FROM ONE PROJECT AND A KEY FROM ANOTHER IS SILENT UNTIL SOMEBODY PLAYS.

    The Sydney move rewrote partyplay/lib/pp-config.js SUPA_URL and updated VenuePlay's
    publishable key, and missed PartyPlay's. The URL said Sydney, the key still belonged to
    SINGAPORE, and Supabase answered every browser request 401.

    That is the whole of PartyPlay. Host console, television and every guest phone talk over
    one realtime channel and nothing else, so a host pressing Call a number reached nobody.
    The WORKER was fine the entire time, because it uses the service key from its own
    environment: /health said ok, licence emails went out, and the gate was green.

    Nothing here could have caught it, because every existing check either read files or
    asked the Worker. So this asks SUPABASE, with the key a browser is actually handed.
    Found 12 Sep 2026 by opening play.html and watching a channel fail."""
    import urllib.request as _u, urllib.error as _ue
    pairs = []
    for label, rel, url_re, key_re in (
            ('PartyPlay', os.path.join('partyplay', 'lib', 'pp-config.js'),
             r"SUPA_URL:\s*'([^']+)'", r"SUPA_ANON:\s*'([^']+)'"),
            ('VenuePlay', os.path.join('venueplay', 'app', 'vp-session.js'),
             r"SUPA_URL\s*=\s*[\"']([^\"']+)", r"SUPA_ANON\s*=\s*[\"']([^\"']+)")):
        f = os.path.join(ROOT, rel)
        if not os.path.isfile(f):
            continue
        src = io.open(f, encoding='utf-8').read()
        mu, mk = re.search(url_re, src), re.search(key_re, src)
        if mu and mk:
            pairs.append((label, rel, mu.group(1).rstrip('/'), mk.group(1)))
    ok('both products declare a project and a browser key', len(pairs) == 2,
       '%d found' % len(pairs))
    for label, rel, url, key in pairs:
        try:
            # /auth/v1/settings, NOT /rest/v1/. The first version of this asked the REST
            # root, which answers 401 "Only secret API keys can be used for this endpoint"
            # for ANY publishable key, so it failed on VenuePlay too, which I knew was
            # working. A check that fails on known-good code gets switched off.
            # This one answers 200 for a good publishable key and 401 for a bad one,
            # verified both ways before it was written down.
            rq = _u.Request(url + '/auth/v1/settings',
                            headers={'apikey': key, 'Authorization': 'Bearer ' + key,
                                     'User-Agent': 'VenuePlay-gate/1.0'})
            code = _u.urlopen(rq, timeout=20).status
        except _ue.HTTPError as x:
            code = x.code
        except Exception as x:
            note('%s browser key: NOT CHECKED' % label, str(x)[:90]); continue
        ok('%s: its browser key is accepted by the project its URL names' % label,
           code < 400, 'HTTP %s from %s' % (code, url.split('//')[-1].split('.')[0]),
           why='a 401 here means every realtime channel and every browser read is dead, '
               'while the Worker and /health stay perfectly healthy')

    """AND THE KEY A BROWSER IS ACTUALLY HANDED IS THE ONE IN THIS REPO.

    Everything above reads the repo copy. If the deployed copy is stale, the repo is right,
    the key it names works, the check is green, and every browser is still being handed the
    old one. That is the Sydney fault moved one step along: nothing in the gate compared the
    file a browser downloads with the file we think we shipped.

    shared_scripts_live already proves these serve as JavaScript and define their global. It
    does not look at what is IN them. Added 18 Sep 2026; both matched."""
    for label, rel, url, key in pairs:
        live_url = (PP if label == 'PartyPlay' else VP) + \
                   ('/lib/pp-config.js' if label == 'PartyPlay' else '/app/vp-session.js')
        status, body, _ = get(live_url)
        if status != 200 or not body:
            note('%s browser config: NOT CHECKED' % label, 'HTTP %s' % status)
            continue
        ok('%s: the config a browser downloads is the one in this repo' % label,
           url in body and key in body,
           'project %s' % url.split('//')[-1].split('.')[0],
           why='the deployed copy names a different project or key from the repo, so the '
               'gate is checking one file and every phone is running another')

    head('Nobody paid for a party and got nothing')
    tool = os.path.join(ROOT, 'partyplay-backend', 'tools', 'check-paid-not-delivered.py')
    env_file = os.path.join(os.path.expanduser('~'), '.gflam-migrate.env')
    if not os.path.exists(tool):
        ok('the undelivered-party check exists', False,
           why='partyplay-backend/tools/check-paid-not-delivered.py is missing')
        return
    if not os.path.exists(env_file):
        note('undelivered parties: NOT CHECKED',
             'no ~/.gflam-migrate.env on this machine, so the database was never asked. '
             'Deliberately not a pass.')
        return
    r = subprocess.run([sys.executable, tool], capture_output=True, text=True, timeout=180)
    out = (r.stdout or '') + (r.stderr or '')
    last = [l for l in out.splitlines() if l.strip()]
    tail = last[-1].strip() if last else 'no output'
    ok('every paid party was sent its code', r.returncode == 0, detail=tail,
       why='run partyplay-backend/tools/check-paid-not-delivered.py for who, and resend with /licence/resend')


def admin_routes_refuse():
    head('Admin and money routes must refuse a stranger')
    # THE LIST WAS SHORT BY FOUR. Found 18 Sep 2026 by asking which routes in the Worker
    # no suite and no check here mentions at all: /admin/party, /admin/party/do,
    # /admin/followups and /admin/send-albums were four admin routes nothing was watching.
    # Reading them showed all four do call adminActor, so nothing was open. That is not the
    # same as being checked: the reason the other four are on this list is that somebody
    # would notice if they changed, and these four had nobody.
    #
    # /admin/send-albums EMAILS GUESTS, so it is the one that matters most and the one I
    # read hardest before probing it. adminActor runs before anything is sent.
    for path, method in [('/admin/stats', 'GET'), ('/admin/whoami', 'GET'),
                         ('/admin/staff', 'GET'), ('/admin/party', 'GET')]:
        status, body, _ = get(PP_API + path)
        ok('PartyPlay %s refuses' % path, status == 403, why='HTTP %s' % status)
    for path in ['/admin/staff/add', '/admin/staff/off', '/admin/comp', '/admin/nudge-expiring',
                 '/admin/party/do', '/admin/send-albums', '/admin/followups']:
        status, body = post(PP_API + path, {})
        ok('PartyPlay %s refuses' % path, status == 403,
           why='HTTP %s %s' % (status, body[:60]))

    # AND THE HOST-KEY ROUTES. requireHost throws 403 on a short or missing key and compares
    # the real one with timingSafeEqual, which is right. Nothing was checking it stayed that
    # way. A 500 here would mean it threw before it checked, which is how a broken route
    # hides: refused, but for the wrong reason, and one refactor from not refusing.
    for path in ['/photos/pick', '/games']:
        status, body, _ = get(PP_API + path + '?code=ZZZZZZ&key=x')
        ok('PartyPlay %s refuses without a host key' % path, status in (403, 404),
           why='HTTP %s %s: a 500 means it threw before it checked' % (status, body[:50]))

    # The album is reached by a share link, not a login, so the link itself is the key.
    status, body, _ = get(PP_API + '/album/photo?share=short&id=1')
    ok('PartyPlay /album/photo refuses a short share key', status in (400, 404, 503),
       why='HTTP %s %s' % (status, body[:50]))

    # A 500 here means it threw before it checked, which is how a broken route hides.
    status, body = post(PP_API + '/licence/resend', {'code': 'ZZZZZZ'})
    ok('/licence/resend answers cleanly', status in (200, 400, 503), 'HTTP %s %s' % (status, body[:60]))
    if status == 200:
        try:
            d = json.loads(body)
            ok('resend does not reveal which codes are real',
               'sent' not in d and 'tooSoon' not in d, json.dumps(d)[:60])
        except Exception:
            pass

    status, body = post(PP_API + '/stripe/webhook', {'type': 'x'})
    ok('Stripe webhook rejects an unsigned event', status == 400,
       why='HTTP %s: a 404 means the path is wrong, not that it is safe' % status)

    """AND SOMEBODY MUST BE ABLE TO GET IN.

    Everything above proves the lock works. It says nothing about whether any
    key fits, and that is not a hypothetical: pp_admins shipped with no rows,
    so comping a party answered 'no' and every check here still passed. A door
    nobody can open is not secure, it is broken.

    Health reports the count, so this can ask without holding a credential."""
    status, body, _ = get(PP_API + '/health')
    try:
        d = json.loads(body)
    except Exception:
        d = {}
    # admins_ok (yes/no) since 14 Oct 2026: the count itself is nobody else's business. A Worker
    # deployed before that still says admins (a number), so either answer is read.
    if 'admins_ok' in d:
        n = d.get('admins_ok')
        ok('somebody can actually sign in to the PartyPlay admin',
           n is None or n is True,
           why='pp_admins has no active rows, so nobody can comp, refund or resend')
    elif 'admins' not in d:
        note('PartyPlay admin count', 'the deployed Worker predates this check')
    else:
        n = d.get('admins')
        ok('somebody can actually sign in to the PartyPlay admin',
           n is None or n > 0,
           why='pp_admins has %s active rows, so nobody can comp, refund or resend' % n)


def cannot_change_a_party_without_the_key():
    head('A party cannot be changed by someone who only knows the code')
    # This used to post to /party/games and /party/start, which do not exist, with a code
    # that is not a party, and accepted 404. So "route missing" and "no such party" both
    # passed, and it could not have gone red if the key check were deleted (audit, 27 Sep
    # 2026). Now: real routes, a REAL party's code, the wrong key, and only the Worker's
    # own "Not your party" 403 counts. FKGSAJ is a finished comp party; a wrong key
    # changes nothing on it.
    for path in ['/licence/start', '/games', '/games/delete', '/photos/promote']:
        status, body = post(PP_API + path, {'code': 'FKGSAJ', 'key': 'not-the-key-' * 3,
                                            'id': 'x', 'format': 'trivia'})
        ok('%s refuses a real party with the wrong key' % path,
           status == 403 and 'Not your party' in body,
           why='HTTP %s %s (404 "No party" means FKGSAJ is gone: pick another real code)'
               % (status, body[:60]))


def mutations_still_apply():
    """EVERY MUTATION STILL FINDS WHAT IT BREAKS, CHECKED ON EVERY PUSH.

    `prove-checks.py --list` answers this in two seconds, and it was only ever run when somebody
    remembered to. On 30 Sep 2026 two mutations had rotted in one afternoon (a product edit moved
    the line each one breaks), so the checks they were meant to prove had quietly stopped being
    proven, and nothing went red. Now the gate asks.

    NOT under prove-checks. It copies the repo WITHOUT .git and breaks one line in the copy, so
    that mutation's own search string is gone and this would go red on every single run, which
    would make every blind check look proven. So outside a real checkout it is a note, never a pass.
    """
    if not os.path.exists(os.path.join(ROOT, '.git')):
        note('every prove-checks mutation still finds the line it breaks',
             'SKIPPED, not a git checkout (prove-checks runs the gate on a copy)')
        return
    r = subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'prove-checks.py'), '--list'],
                       capture_output=True, text=True, cwd=ROOT)
    out = (r.stdout + r.stderr)
    rotten = [l.strip() for l in out.splitlines() if l.strip().startswith(('NEVER', 'AMBIG', 'NO-OP', 'GONE'))]
    ok('every prove-checks mutation still finds the line it breaks', r.returncode == 0 and not rotten,
       detail=next((l.strip() for l in out.splitlines() if l.strip().startswith('All ')), ''),
       why=('; '.join(x[:110] for x in rotten[:3]) or out[-200:]) +
           '. Fix the find-string in tools/prove-checks.py to match the new code (python3 tools/prove-checks.py --list)')


def labels_ledger(update):
    """EVERY LOCAL CHECK IS ON A LIST, AND EVERY NEW ONE HAS A MUTATION.

    prove-checks' "98% proven" counted labels it knew about; nothing noticed a label that
    quietly disappeared from this file, and a new check could be added with no mutation
    and read as covered (audit, 20 Sep 2026). The same shape as the suite ledger: the
    labels a --local run judges are pinned in tools/gate-labels.json. A label that
    vanishes is red. A label that appears is red until it has an entry in prove-checks
    (a MUTATIONS row, or a reason in UNPROVABLE) AND the ledger is rewritten with
    --update-labels, so the diff is the record that a check was added on purpose.
    """
    head('Z. The gate itself: no check disappears, none is added unproven')
    ledger_path = os.path.join(ROOT, 'tools', 'gate-labels.json')
    seen = sorted(set(labels_seen))
    # Every string constant in prove-checks, read with ast so quotes inside a label and
    # implicit concatenation are handled the way Python handles them, not by a regex.
    lits = set()
    try:
        tree = ast.parse(io.open(os.path.join(ROOT, 'tools', 'prove-checks.py'), encoding='utf-8').read())
        for node in ast.walk(tree):
            if isinstance(node, ast.Constant) and isinstance(node.value, str) and len(node.value) >= 12:
                lits.add(node.value)
    except Exception:
        pass
    def covered(label):
        # prove-checks names a label by its prefix (counts in a label move).
        return any(label.startswith(x) for x in lits)
    if update or not os.path.isfile(ledger_path):
        with io.open(ledger_path, 'w', encoding='utf-8') as fh:
            json.dump({'labels': seen}, fh, indent=1)
            fh.write('\n')
        print('  %swrote %s: %d labels%s' % (DIM, short(ledger_path), len(seen), OFF))
    try:
        pinned = set(json.load(io.open(ledger_path, encoding='utf-8')).get('labels', []))
    except Exception:
        pinned = set()
    # A suite skipped by --skip-chrome is not a check that disappeared; its label is its file name.
    gone = sorted(pinned - set(seen) - {os.path.basename(p) for p in _CHROME_SKIPPED})
    new = sorted(set(seen) - pinned)
    unproven = [l for l in seen if not covered(l)]
    ok('no gate check has disappeared', not gone,
       '%d labels pinned' % len(pinned),
       why='missing this run: ' + '; '.join(gone[:4]) + '. If it was removed on purpose, '
           'run with --update-labels and commit tools/gate-labels.json')
    ok('no gate check was added unseen', not new,
       why='new this run: ' + '; '.join(new[:4]) + '. Add a mutation to tools/prove-checks.py, '
           'then run with --update-labels and commit tools/gate-labels.json')
    ok('every local check has a mutation or a written reason it cannot', not unproven,
       '%d checked against prove-checks' % len(seen),
       why='no prove-checks entry starts these: ' + '; '.join(unproven[:4]))


def summary(which, ran_live):
    print('\n' + '=' * 66)
    if failed:
        print('%s%d FAILED%s, %d passed, %d checks in total' % (RED, failed, OFF, passed, checked_things))
        print('\nWhat is wrong:')
        for f in failures:
            print('  - ' + f)
        print('\nA "the old build is still up" line usually means Cloudflare Pages has')
        print('not finished. It has been taking 15 to 25 minutes. Re-run before panicking.')
    else:
        print('%sAll %d checks passed.%s' % (GRN, checked_things, OFF))
    # ONE LINE ON FLAKES, EVERY RUN. A Chrome suite that passed only on its retry is a pass, and
    # it is also a fact about this Mac that someone should see without opening the log.
    print(gatelib.flake_summary_line())
    if SKIP_CHROME and os.environ.get('VP_CHROME_GATED'):
        # release.py step 5 (27 Oct 2026): the pre-push hook ran the Chrome suites green on this
        # exact tree minutes ago (tools/gate-record.py), so this run is the release gate minus a
        # repeat of them, and the reason release.py printed is repeated here.
        print('%sTHIS RUN SKIPPED %d CHROME SUITE(S) on purpose: %s%s'
              % (YEL, len(_CHROME_SKIPPED), os.environ['VP_CHROME_GATED'][:300], OFF))
    elif SKIP_CHROME:
        print('%sTHIS RUN SKIPPED %d CHROME SUITE(S) (--skip-chrome). It is a targeted prove run, NOT a release gate.%s'
              % (RED, len(_CHROME_SKIPPED), OFF))
    if CHROME_RECORD and _CHROME_COVERED:
        print('%sCHROME HALF FROM vp-tests-1: %s%s' % (YEL, _CHROME_RECORD_WHY[:400], OFF))
    elif CHROME_RECORD:
        print('%sGATE RECORD NOT USED (%s): every Chrome suite ran on this Mac.%s' % (DIM, _CHROME_RECORD_WHY[:300], OFF))

    print('\n%sWHAT THIS DOES NOT CHECK%s' % (YEL, OFF))
    print("""  Four of the five faults found in live testing on 27 Aug only appear when a
  game is actually running, and nothing here would have caught any of them.
  This tool cannot open a browser. HALF of that gap is now closed by
  tools/verify-live.py, which drives a real headless Chrome through
  venueplay/screen-check.html and asserts what the venue screens actually
  PAINT. Run it after the deploy lands. It is the only thing in this repo that
  caught the three faults of 16 Sep, all of which read correctly in the file
  and left all 292 checks here green.

  The other half is still a person in a room. After a release that touches a
  game, a screen or a phone, somebody has to:

    1. Open /tv on a real screen and watch the ads rotate.
    2. Start each game from the host console and confirm the big screen follows.
    3. Start the WRONG game, then the right one, and confirm every phone moves.
    4. Join on a phone, put a name in, and confirm the name is on the screen.
    5. Play a musical bingo clip and confirm the room can hear it.
    6. On PartyPlay: charades shows the word on ONE phone and nothing on the TV.
    7. Watch the browser console on every screen. It should be silent.

  And the six that a musical bingo night found on 31 Aug, none of which any
  tool here can see. Check them EVERY time a game is touched:

    8.  ONE code on the wall, and it is the one the console shows.
    9.  Join, refresh, and join again from the table link: the player count
        goes up by ONE, not by three. This is billed per head.
   10.  Album art stays up while a song plays, including when somebody joins.
   11.  The card does not flash when a song is played.
   12.  Open a lobby right after ending a game and leave it: it stays a lobby
        and does not drop to the ads.
   13.  Turn the room volume up past 100% and confirm the TV gets louder than
        the device on its own can go, without distorting.

  If the release only touched copy, a document or an email template, the list
  above can be skipped. If it touched a game, it cannot.""")

    print('%sTHE RELEASE, IN ORDER%s' % (YEL, OFF))
    # THE SAME SIX STEPS CLAUDE.md GIVES, read from CLAUDE.md so the two cannot drift. This
    # block used to say "paste the Worker" for eleven days after pasting ended, and "about
    # fifteen minutes" for a prove run that takes two hours (audit, 20 Sep 2026).
    steps = ''
    try:
        md = io.open(os.path.join(ROOT, 'CLAUDE.md'), encoding='utf-8').read()
        m = re.search(r'## How anything gets deployed\n\n(.*?)\n\n(?=##)', md, re.S)
        steps = m.group(1) if m else ''
    except Exception:
        steps = ''
    if steps:
        print(steps)
    else:
        print('  (could not read the steps out of CLAUDE.md; open it, section "How anything gets deployed")')
    print("""
    And, before a release that matters and after adding a check:
    python3 tools/prove-checks.py "<label>" for the check you touched (a minute),
    the whole table for a release (about two hours). A check that cannot fail is
    worse than no check, because the green line says the job was done.

  Nothing is deployed until step 5 says so. "I pasted it" is not evidence;
  /health answering with the right build is.""")
    return 1 if failed else 0


def someone_actually_looked_at_a_screen():
    """HAS ANYBODY OPENED THE SCREEN SINCE THIS COMMIT TOUCHED IT?

    Every other check in this file reads a file or asks a server a question. Not one of
    them can see what a television in a pub is PAINTING, and on 16 September 2026 three
    separate faults shipped through a completely green run of this tool, one of which
    left a live venue's screen with no working connection status for a day.

    tools/verify-live.py closes that gap: it drives a real headless Chrome through
    venueplay/screen-check.html and writes .verify-live.json when every screen passes.
    This check is the part that makes it happen rather than hoping somebody remembers.

    It only fires AFTER a deploy, never before a push. Before the push the screens are
    still running the OLD build, so looking at them proves nothing about the change in
    hand, and a check that is red at a moment nobody can fix it is a check people learn
    to click past.
    """
    watched = ('venueplay/tv.html', 'venueplay/app/trivia/screen.html',
               'venueplay/app/musical/screen.html', 'venueplay/app/raffle/screen.html',
               'venueplay/app/members/screen.html', 'venueplay/app/vp-',
               'venueplay/screen-check.html',
               'partyplay/tv.html', 'partyplay/play.html', 'partyplay/host.html',
               'partyplay/practice.html', 'partyplay/index.html',
               'partyplay/screen-check.html')
    try:
        here = subprocess.run(['git', '-C', ROOT, 'rev-parse', 'HEAD'],
                              capture_output=True, text=True).stdout.strip()
    except Exception:
        return
    if not here:
        return
    stamp = {}
    try:
        with io.open(os.path.join(ROOT, '.verify-live.json'), encoding='utf-8') as f:
            stamp = json.load(f)
    except Exception:
        pass
    REAL = ('tugun-bowls', 'wellshot-hotel')     # verify-live's REAL_SCREENS; a stamp must name both
    if stamp.get('commit') == here:
        head('Somebody has actually looked at the screens')
        # BOTH REAL VENUES, not any stamp for this commit. A run with --only partyplay or a
        # test slug used to satisfy this after a tv.html change (audit, 20 Sep 2026).
        seen = set(stamp.get('venues') or [])
        ok('a real browser has checked the venue screens on this build', all(v in seen for v in REAL),
           detail='%s, %s' % (stamp.get('when', ''), ', '.join(sorted(seen))),
           why='the stamp for this commit names %s, not both real venues %s. Run '
               'python3 tools/verify-live.py --stamp with no --only/--venue' % (sorted(seen) or 'nothing', list(REAL)))
        return

    since = stamp.get('commit') or 'HEAD~1'
    try:
        r = subprocess.run(['git', '-C', ROOT, 'diff', '--name-only', since, here],
                           capture_output=True, text=True)
        diff = r.stdout.splitlines()
        if r.returncode != 0:
            # AN UNKNOWN STAMPED COMMIT IS NOT "NOTHING CHANGED". git exits 128 with empty output
            # and this used to return with no line at all, so a hand-typed or amended-away
            # stamp switched the check off silently (audit, 20 Sep 2026).
            head('Somebody has actually looked at the screens')
            ok('a real browser has checked the venue screens on this build', False,
               why='the stamped commit %s is not in this clone, so nothing can be compared. '
                   'Run python3 tools/verify-live.py --stamp' % str(since)[:8])
            return
    except Exception:
        diff = []
    touched = sorted({f.strip() for f in diff
                      if any(f.strip().startswith(w) for w in watched)})
    if not touched:
        return                       # nothing that paints on a wall has moved

    head('Somebody has actually looked at the screens')
    ok('a real browser has checked the venue screens on this build', False,
       why=('%s changed and no browser has seen the result. Run:  '
            'python3 tools/verify-live.py --stamp'
            % ', '.join(os.path.basename(t) for t in touched[:4])))


def main():
    args = [a for a in sys.argv[1:]]
    which = 'both'
    for a in args:
        if a in ('venueplay', 'partyplay'):
            which = a
    local_only = '--local' in args
    live_only = '--live' in args
    wait = '--wait' in args

    # A preview URL to check instead of production, so a branch can be swept
    # before anything reaches a venue.
    global VP, PP
    for flag, which_base in (('--vp-base', 'vp'), ('--pp-base', 'pp')):
        if flag in args:
            i = args.index(flag)
            if i + 1 >= len(args):
                sys.exit('%s needs a URL after it' % flag)
            url = args[i + 1].rstrip('/')
            if which_base == 'vp':
                VP = url
                which = 'venueplay'
            else:
                PP = url
                which = 'partyplay'
            print('%sChecking a preview:%s %s' % (YEL, OFF, url))

    global _scanner
    _scanner = _load_scanner()
    print('%sRELEASE CHECK%s  %s%s' % (YEL, OFF, which, '  (local only)' if local_only else ''))
    # Say it out loud if the scanner did not load. Everything that depends on it
    # would otherwise just quietly check less, and the run would still end in a
    # green summary line.
    if _SCANNER_ERROR:
        head('The tools this gate is built from')
        ok('the comment scanner loads', False, why=_SCANNER_ERROR)

    if not live_only and not SKIP_CHROME:
        # ONE HEAVY CHROME RUN AT A TIME ON THIS MAC. Held by a live process that is not ours (or
        # our parent): refuse, and say who. Held by a dead one: clear it, and say so.
        head('The heavy lock (/tmp/vp-heavy.lock)')
        if not gatelib.hold_lock_or_refuse('release-check', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0'))):
            print('%sREFUSED: not starting Chrome on a Mac where another live run holds the heavy lock.%s' % (RED, OFF))
            sys.exit(3)

    # THE LIVE HALF RUNS FIRST. It is about 225 checks in under two minutes; the local half is 26
    # minutes of Chrome. On 27 Oct 2026 the full gate after a release spent those 26 minutes
    # re-running Chrome while every page on venueplay.com.au was serving "three", and only then
    # said "the homepage is not a page". Live first, and if live is red the gate stops there:
    # a venue that is down is not improved by 26 minutes of local checks on the way to the
    # same red summary.
    if not local_only:
        live_half(which, wait)
        if failed and not live_only:
            print('\n%sSTOP. The live site is red; the local half is not run until live is right. '
                  'Fix live, or run --local on its own.%s' % (RED, OFF))
            sys.exit(summary(which, True))
    if not live_only:
        _host_before = jsc_sandbox.host_snapshot()
        jsc_is_sandboxed()
        local_checks(which)

    if local_only:
        mutations_still_apply()
    if not live_only:
        host_unchanged(_host_before)
    if local_only:
        labels_ledger('--update-labels' in args)
    sys.exit(summary(which, not local_only))


def jsc_is_sandboxed():
    """GAME CODE THE GATE RUNS CANNOT WRITE A FILE (5 Dec 2026, row 533 recheck 6 MUST 1). Every jsc this gate starts is
    tools/jsc_sandbox.py, which runs the real jsc under sandbox-exec with file writes and the network refused. A game line
    calling writeFile at the top of venueplay-game.js was proven to plant a .pth that every later python3 ran, deploy
    included. This asks the sandbox, on this Mac, this run: a probe that calls writeFile must RUN and must write NOTHING."""
    head('A0. Game code under jsc cannot write a file or reach the network')
    d = tempfile.mkdtemp(prefix='jsc-sandbox-probe-', dir=_SCRATCH)
    target = os.path.join(d, 'planted.pth')
    probe = os.path.join(d, 'probe.js')
    io.open(probe, 'w', encoding='utf-8').write(
        'var w = "REFUSED"; try { writeFile(%s, "import os\\n"); w = "WROTE"; } catch (e) {}\n'
        'print("RAN " + w);\n' % json.dumps(target))
    try:
        r = subprocess.run([JSC, probe], capture_output=True, text=True, timeout=60)
        out = ((r.stdout or '') + (r.stderr or '')).strip()
    except Exception as e:
        out = '%s: %s' % (type(e).__name__, e)
    planted = os.path.exists(target)
    ok('jsc runs sandboxed: a game line calling writeFile writes nothing', 'RAN REFUSED' in out and not planted,
       'probe said "%s"' % out[-60:],
       why=('the probe WROTE %s' % target) if planted else 'the sandboxed jsc did not run the probe (tools/jsc_sandbox.py)')


def host_unchanged(before):
    """NOTHING OUTSIDE THE TREE CHANGED WHILE THE GATE RAN (defence in depth behind jsc_is_sandboxed). The places a planted
    file runs from later (the user site-packages, shell and git start-up files, ~/.ssh, LaunchAgents, this repo's git
    config/hooks/info, every file under tools/) are fingerprinted before the checks and again now (tools/jsc_sandbox.py)."""
    head('Z0. Nothing outside the tree changed while the gate ran')
    changes, warns = jsc_sandbox.host_split(before, jsc_sandbox.host_snapshot())
    for w in warns:   # paths the app itself rewrites (synced skills, the claude link): said, never red (round 3)
        note('the app changed this while the gate ran (not judged)', w)
    ok('nothing a later python3, shell or git would run changed while the gate ran', not changes,
       '%d places watched' % len(before),
       why='%d changed: %s. Read each one before anything else runs on this Mac' % (len(changes), '; '.join(changes[:6])))


def live_half(which, wait):
    """Every check that asks production a question. A SEPARATE set from --local: no label in both."""
    if True:
        if wait:
            wait_for_deploy()
        if which in ('both', 'venueplay'):
            # EVERY COLUMN THE CODE NAMES, ASKED OF THE LIVE DATABASE.
            #
            # Three of the worst faults found on 5 Sep were one thing: a column the
            # database does not have. PostgREST rejects the whole statement and the
            # code turns that into an empty list or swallows it, so nothing looks
            # broken. Nobody could START A PARTYPLAY PARTY they had paid for; the
            # members draw announced the RESET jackpot to a room that had just been
            # told the winner took $2,400; HQ reported zero games on every night
            # ever recorded.
            #
            # check-schema.py existed, covered 65 of ~400 column references, could
            # not see write bodies or order= clauses by its own admission, did not
            # look at PartyPlay at all, and was never wired in here.
            # CAN A STRANGER CHANGE WHAT THE PUBLIC SITES SHOW? The gate had a check
            # for whether the public key could READ these tables and none for
            # whether it could WRITE, so the worst hole found on 5 Sep -- an empty
            # POST to /reviews returning 201 Created with stars = 5, rendering
            # immediately on a customer-facing page -- was invisible to it.
            _cw = subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'check-writes.py')],
                                 capture_output=True, text=True, cwd=ROOT)
            _wo = re.sub(r'\033\[[0-9;]*m', '', _cw.stdout + _cw.stderr)
            _wsum = [l.strip() for l in _wo.splitlines() if 'finding(s)' in l]
            _wbad = [l.strip() for l in _wo.splitlines() if 'THE PUBLIC KEY CAN' in l or l.strip().startswith('STOP')]
            ok('a stranger cannot change what the public sites show',
               _cw.returncode == 0, _wsum[0] if _wsum else '',
               why=('; '.join(_wbad[:3]) if _wbad else
                    ('the checker could not run: ' + (_wo.strip().splitlines() or [''])[-1][:90])))

            _cc = subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'check-columns.py')],
                                 capture_output=True, text=True, cwd=ROOT)
            _out = re.sub(r'\033\[[0-9;]*m', '', _cc.stdout + _cc.stderr)
            _sum = [l.strip() for l in _out.splitlines() if ' present,' in l]
            _miss = [l.strip() for l in _out.splitlines() if 'MISSING' in l or 'NO TABLE' in l]
            ok('every column the code names exists in the live database',
               _cc.returncode == 0,
               _sum[0] if _sum else '',
               why=('; '.join(_miss[:3]) if _miss else
                    ('the checker itself could not run: ' + _out.strip().splitlines()[-1][:90]
                     if _out.strip() else 'no output')))
            # EVERY VENUE'S TV REFUSES A FORGED MESSAGE. 25 Sep 2026: signing had been switched on
            # for the 17 venues of 10 Sep and every venue made after that ran without it, because
            # nothing looked. Migration 92 made it the default; this notices if one ever slips.
            _sg = subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'check-signing-enforced.py')],
                                 capture_output=True, text=True, cwd=ROOT, timeout=60)
            _sgo = (_sg.stdout + _sg.stderr).strip()
            ok('every active venue enforces broadcast signing',
               _sg.returncode == 0,
               (_sgo.splitlines() or [''])[0][:90],
               why=((_sgo.splitlines() or ['no output'])[0][:160] +
                    ('. Fix: venueplay-backend/tools/enforce-signing.py --on <slug>' if _sg.returncode == 1 else '')))

            # A SCHEDULED HANDLER THAT NO CRON CALLS IS DEAD CODE THAT LOOKS ALIVE.
            # The 30 day album sweep sat in the PartyPlay Worker, written and correct and
            # exported, and never ran once, because nobody had added a Cron Trigger in a
            # dashboard. Nothing in this repo could see it. Three sweeps hang off the game
            # Worker's scheduled handler now and one of them is the 90 day deletion of a
            # closed venue's player list that the privacy page promises.
            _cr = subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'check-cron-triggers.py')],
                                 capture_output=True, text=True, cwd=ROOT, timeout=180)
            _cro = re.sub(r'\033\[[0-9;]*m', '', _cr.stdout + _cr.stderr)
            _crbad = [l.strip() for l in _cro.splitlines()
                      if 'NO TRIGGER' in l or 'COULD NOT ASK' in l or l.strip().startswith('STOP')]
            _crok = [l.strip() for l in _cro.splitlines() if l.strip().startswith('ok')]
            ok('every scheduled job has a cron that calls it',
               _cr.returncode == 0,
               '%d Worker(s) with a trigger' % len(_crok),
               why=('; '.join(_crbad[:3]) if _crbad else
                    'the checker could not run: ' + (_cro.strip().splitlines() or [''])[-1][:90]))

            # AND IS THE PARTYPLAY SWEEP ACTUALLY KEEPING UP? The gate checks the code is
            # there and that a cron calls it. Neither says whether it WORKS. runPhotoSweep
            # returns {ok:false} into a scheduled handler nobody reads, so a sweep that is
            # throwing looks exactly like one with nothing to do, and the only symptom is
            # guest email addresses still sitting in a table a month after the page said
            # they went. This asks the database instead.
            _pr = os.path.join(ROOT, 'partyplay-backend', 'tools', 'check-partyplay-retention.py')
            if os.path.isfile(_pr):
                _prr = subprocess.run([sys.executable, _pr], capture_output=True, text=True,
                                      cwd=ROOT, timeout=180)
                _pro = re.sub(r'\033\[[0-9;]*m', '', _prr.stdout + _prr.stderr)
                _prbad = [l.strip() for l in _pro.splitlines()
                          if 'STILL HERE' in l or l.strip().startswith('STOP')]
                _prnear = [l.strip() for l in _pro.splitlines() if 'closest is' in l]
                ok('a finished party is not still holding its guests',
                   _prr.returncode == 0,
                   (_prnear[0][:60] if _prnear else ''),
                   why=('; '.join(_prbad[:3]) if _prbad else
                        'the checker could not run: ' + (_pro.strip().splitlines() or [''])[-1][:90]))

            release_is_live()
            pages_live('VenuePlay', VP, VP_PAGES)
            shared_scripts_live(VP, os.path.join(ROOT, 'venueplay', 'app'))
            every_page_is_reachable('VenuePlay', VP, 'venueplay',
                                    skip=('test.html', '404.html'))   # 404.html answers 404 on purpose
            worker_health('VenuePlay game', VP_GAME)
            worker_health('VenuePlay billing', VP_API)
            one_address_check()
            cors_checks('VenuePlay', VP_GAME, '/play/live',
                        ['https://venueplay.com.au', 'https://www.venueplay.com.au'])
            each_worker_is_the_right_worker()
            venue_codes_are_unique()
            founding_windows_are_open()
            four_switches_dean_said_yes_to()
            health_switches_are_as_planned()
            no_session_left_open()
            nobody_can_reach_another_venue()
            every_active_venue_knows_its_state()
            stripe_fields_still_exist()
            someone_actually_looked_at_a_screen()
        if which in ('both', 'partyplay'):
            pages_live('PartyPlay', PP, PP_PAGES)
            # PARTYPLAY'S SHARED SCRIPTS WERE NEVER CHECKED. Cloudflare Pages answers a path
            # it does not have with the HOMEPAGE and a 200, so one that failed to deploy does
            # not 404: the browser fetches HTML, cannot parse it, and the global is simply
            # missing. That is how vp-qr.js behaved on 2 Sep. pp-games.js failing that way
            # would put every game's database slug on the television, which is the exact
            # fault lib/pp-games.js was created to stop.
            shared_scripts_live(PP, os.path.join(ROOT, 'partyplay', 'lib'), '/lib/')
            every_page_is_reachable('PartyPlay', PP, 'partyplay')
            worker_health('PartyPlay', PP_API)
            nobody_paid_and_got_nothing()
            cors_checks('PartyPlay', PP_API, '/join',
                        ['https://partyplay.com.au', 'https://www.partyplay.com.au'],
                        bad_origin='https://partyplay.pages.dev')   # NOT ours, see allowedOrigin
            admin_routes_refuse()
            cannot_change_a_party_without_the_key()
        # A preview serves branch SITE code but talks to the production Workers
        # and the production database, so these are the same either way. Run them
        # anyway: it is worth knowing they are still sound.
        public_key_cannot_reach_data()
        # THE LOCKS THEMSELVES, not only what the public key can reach. RLS on every table, every
        # policy, every grant to anon/authenticated, every view and SECURITY DEFINER function
        # those roles can call: written down in venueplay-backend/supabase/RLS-BASELINE.json
        # and compared against live here, so a policy dropped by hand in the dashboard is red
        # (audit, 20 Sep 2026: none of it existed in any file).
        head('The database locks match the baseline in the repo')
        t = os.path.join(ROOT, 'venueplay-backend', 'tools', 'dump-rls-baseline.py')
        if not os.path.isfile(t):
            ok('the RLS baseline tool exists', False, why='venueplay-backend/tools/dump-rls-baseline.py is missing')
        else:
            # pg8000 is in the user site, which release.py turns off for everything it starts (PYTHONNOUSERSITE): this one
            # child gets it back, as every suite does (gatelib.suite_env).
            r = subprocess.run([sys.executable, t, '--check'], capture_output=True, text=True, timeout=180, cwd=ROOT,
                               env={k: v for k, v in os.environ.items() if k != 'PYTHONNOUSERSITE'})
            out = ((r.stdout or '') + (r.stderr or '')).strip()
            bad = [l for l in out.splitlines() if l.startswith('FAIL') or l.startswith('STOP')]
            ok('row security, policies, grants and definer functions match RLS-BASELINE.json',
               r.returncode == 0 and out.startswith('PASS') and not bad,
               detail=(out.splitlines()[0][6:120] if out.startswith('PASS') else ''),
               why=('; '.join(b[:110] for b in bad[:3]) if bad else out[-160:]) +
                   '. If the live change was deliberate, rerun the tool without --check and commit the baseline')


if __name__ == '__main__':
    main()
