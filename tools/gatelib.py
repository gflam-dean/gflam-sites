"""THE PARTS OF THE GATE THAT EVERY TOOL ON THIS SHARED MAC NEEDS TO AGREE ON.

release-check.py, deploy-worker.py, prove-checks.py and check-suite-ledger.py all start
Chrome, all share one Mac with other agents, and until 27 Oct 2026 each did these things
its own way or not at all. Since 25 Oct every release stalled for hours behind the test
system, not the product: two deploys in a row were refused by ONE Chrome check each that
had passed minutes earlier; 50 to 70 leaked headless Chromes pushed the load past 10 and
made the next suites time out; and a timed-out suite left its Chrome behind because
subprocess.run only kills the Python it started.

So, in one place:

  heavy lock    /tmp/vp-heavy.lock, one heavy Chrome run at a time. Held by a LIVE pid
                (kill -0) or it is stale and may be cleared; a tool whose own ancestor holds
                it (deploy-worker runs release-check runs a suite) is not refused by itself.
  quiet wait    wait until the 1-minute load average is under 4, or 60 s, before a retry
  run_suite     a suite runs in its own process group; on timeout the WHOLE group is
                killed, Chrome included; any headless Chrome still in the group afterwards
                is counted as a leak, killed, and reported
  flake retry   a CHROME suite that fails is run once more on a quiet machine before it is
                called red; both runs are written to tools/flake-log.jsonl with the load at
                the time; a suite that fails twice is red, as before. jsc and Worker suites
                are deterministic and are never retried.
  suite env     (27 Oct 2026, the "three" incident) every suite runs with GIT_DIR, GIT_WORK_TREE
                and GIT_INDEX_FILE removed from its environment (git push exports them to the
                pre-push hook, the hook runs the gate, and a test's git init re-initialised the
                real checkout through them) and with tools/git-shim/git first on its PATH: a
                push, fetch, pull, clone or ls-remote to anything but a path on this disk is
                refused and written to GIT_SHIM_LOG, which release-check.py reads and goes red on.

Everything here is plain Python 3.9, no third party modules, like the rest of tools/.
"""
import io, json, os, re, shutil, signal, subprocess, sys, tempfile, time, atexit

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HEAVY_LOCK = '/tmp/vp-heavy.lock'
FLAKE_LOG = os.path.join(ROOT, 'tools', 'flake-log.jsonl')
QUIET_LOAD = 4.0
QUIET_WAIT_S = 60
JSC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'jsc_sandbox.py')   # jsc under sandbox-exec: no file writes, no network (tools/jsc_sandbox.py, 5 Dec 2026)

FLAKES = []            # every retry this process made, for the one-line summary at the end
_LOCK_TAKEN_BY_ME = False


# ---------------------------------------------------------------- load

def load_avg():
    try:
        return os.getloadavg()[0]
    except Exception:
        return 0.0


def wait_quiet(below=QUIET_LOAD, max_wait=QUIET_WAIT_S, say=None):
    """Wait until the 1-minute load average is under `below`, or `max_wait` seconds.
    Returns (load now, seconds waited)."""
    t0 = time.time()
    load = load_avg()
    while load >= below and time.time() - t0 < max_wait:
        if say and int(time.time() - t0) % 15 == 0:
            say('  waiting for a quiet machine: load %.1f (want under %.0f)' % (load, below))
        time.sleep(3)
        load = load_avg()
    return load, time.time() - t0


# ---------------------------------------------------------------- the heavy lock

def is_live_pid(pid):
    try:
        os.kill(int(pid), 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except Exception:
        return False


def my_ancestors():
    """This process and every parent above it, so a tool run BY the lock holder is not
    refused by its own parent's lock."""
    pids, pid = [], os.getpid()
    for _ in range(40):
        pids.append(pid)
        try:
            out = subprocess.run(['ps', '-o', 'ppid=', '-p', str(pid)], capture_output=True, text=True).stdout.strip()
            pid = int(out)
        except Exception:
            break
        if pid <= 1:
            pids.append(pid)
            break
    return pids


def lock_holder():
    """(pid or None, owner text) for /tmp/vp-heavy.lock, or (None, '') when it is free.

    The owner file is free text written by whoever took the lock. Ours say pid=<n>; older
    ones wrote the pid loose between words and dates ("main session deploy venueplay-game
    retry 64387 Tue 27 Oct 2026 08:41:05 AEST"), so the fallback takes the first number
    that could be a pid (100 to 99999, not a year) and asks the kernel whether it is alive."""
    if not os.path.isdir(HEAVY_LOCK):
        return None, ''
    text = ''
    for name in ('owner', 'pid'):
        p = os.path.join(HEAVY_LOCK, name)
        if os.path.isfile(p):
            try:
                text += io.open(p, encoding='utf-8', errors='replace').read().strip() + ' '
            except Exception:
                pass
    m = re.search(r'pid=(\d+)', text)
    if m:
        return int(m.group(1)), text.strip()
    for tok in re.findall(r'\b(\d{3,5})\b', text):
        n = int(tok)
        if 2000 <= n <= 2100:
            continue
        return n, text.strip()
    return None, text.strip() or '(no owner file)'


LOCK_GRACE_S = 10


def _lock_age():
    try:
        return time.time() - os.stat(HEAVY_LOCK).st_mtime
    except Exception:
        return None


def _owner_text(d):
    try:
        return io.open(os.path.join(d, 'owner'), encoding='utf-8', errors='replace').read().strip()
    except Exception:
        return ''


def _take_atomically(tool):
    """The lock appears WITH its owner file or not at all: the owner is written into a private
    directory first, which is then renamed onto the lock path. Returns True only when the lock
    on disk names this process afterwards."""
    tmp = '%s.taking-%d-%d' % (HEAVY_LOCK, os.getpid(), int(time.time() * 1000))
    try:
        os.mkdir(tmp)
        with io.open(os.path.join(tmp, 'owner'), 'w', encoding='utf-8') as fh:
            fh.write('pid=%d %s %s\n' % (os.getpid(), tool, time.strftime('%a %d %b %Y %H:%M:%S')))
    except Exception:
        shutil.rmtree(tmp, ignore_errors=True)
        return False
    try:
        # rename() replaces an EMPTY directory, which would be a hand taker between its mkdir and
        # its owner write: never rename onto anything that exists.
        if os.path.lexists(HEAVY_LOCK):
            raise OSError('exists')
        os.rename(tmp, HEAVY_LOCK)
    except OSError:
        shutil.rmtree(tmp, ignore_errors=True)
        return False
    return _owner_text(HEAVY_LOCK).startswith('pid=%d ' % os.getpid())


def _clear_stale(judged_text):
    """Clear a stale lock so that only ONE clearer wins, and never a lock somebody took after we
    looked: the directory is renamed to a private grave first (atomic), and if the owner in the grave
    is not the one we judged dead it is put back. Returns True when the lock path is free."""
    grave = '%s.stale-%d-%d' % (HEAVY_LOCK, os.getpid(), int(time.time() * 1000))
    try:
        os.rename(HEAVY_LOCK, grave)
    except OSError:
        return not os.path.lexists(HEAVY_LOCK)     # somebody else cleared (or retook) it first
    now = _owner_text(grave)
    if now and now != judged_text.strip() and now != '(no owner file)':
        try:
            if not os.path.lexists(HEAVY_LOCK):
                os.rename(grave, HEAVY_LOCK)
                return False
        except OSError:
            pass
    shutil.rmtree(grave, ignore_errors=True)
    return True


def lock_state():
    """'free', 'mine' (held by this process or an ancestor), 'stale' (owner pid is dead or
    unreadable) or 'held' (a live pid that is not ours)."""
    pid, text = lock_holder()
    if not os.path.isdir(HEAVY_LOCK):
        return 'free', pid, text
    if pid is None:
        # AN OWNERLESS LOCK IS NOT STALE UNTIL IT HAS HAD TIME TO GET ITS OWNER (3 Nov 2026). A taker
        # that makes the directory and then writes the owner file (a hand-taken lock, or gatelib before
        # this fix) leaves a moment with no owner; reading that as stale cleared a live lock and let a
        # second heavy run start beside the first ("STALE, its owner (pid None) is gone").
        age = _lock_age()
        if age is not None and age < LOCK_GRACE_S:
            return 'starting', pid, text
        return 'stale', pid, text
    if pid in my_ancestors():
        return 'mine', pid, text
    if not is_live_pid(pid):
        return 'stale', pid, text
    return 'held', pid, text


def _release_lock():
    global _LOCK_TAKEN_BY_ME
    if _LOCK_TAKEN_BY_ME:
        # Only a lock that still names us: if ours was ever taken from under us, the one on disk now
        # belongs to somebody else's live run and is theirs to remove.
        if _owner_text(HEAVY_LOCK).startswith('pid=%d ' % os.getpid()):
            grave = '%s.done-%d-%d' % (HEAVY_LOCK, os.getpid(), int(time.time() * 1000))
            try:
                os.rename(HEAVY_LOCK, grave)
                shutil.rmtree(grave, ignore_errors=True)
            except Exception:
                pass
        _LOCK_TAKEN_BY_ME = False


def hold_lock_or_refuse(tool, say=print, wait_s=0):
    """Before any Chrome run. Takes /tmp/vp-heavy.lock for this process (released at exit),
    passes if an ancestor already holds it, clears a stale one and says so, and REFUSES when a
    live pid that is not ours holds it, naming the holder. With wait_s > 0 it waits that long
    for the holder to finish before refusing.

    Returns True when this process may run Chrome. On refusal it prints why and returns False;
    the caller exits non-zero. It never removes another live process's lock."""
    global _LOCK_TAKEN_BY_ME
    deadline = time.time() + wait_s
    said = False
    misses = 0
    while True:
        state, pid, text = lock_state()
        if state == 'mine':
            say('  heavy lock: held by our own run (pid %s), carrying on' % pid)
            return True
        if state == 'stale':
            say('  heavy lock: STALE, its owner (pid %s) is gone: "%s". Clearing it.' % (pid, text[:100]))
            if not _clear_stale(text):
                continue        # somebody took it between the look and the clear; look again
            state = 'free'
        if state == 'free':
            if not _take_atomically(tool):
                misses += 1
                if misses > 50 and not os.path.lexists(HEAVY_LOCK):
                    say('  could not take /tmp/vp-heavy.lock (nobody holds it, the take keeps failing); refusing')
                    return False
                time.sleep(0.05)
                continue        # somebody took it between the look and the take; look again
            _LOCK_TAKEN_BY_ME = True
            atexit.register(_release_lock)
            say('  heavy lock: taken by %s (pid %d)' % (tool, os.getpid()))
            return True
        # held by a live pid that is not ours
        if time.time() < deadline:
            if not said:
                say('  heavy lock: held by pid %s ("%s"), waiting up to %ds' % (pid, text[:100], wait_s))
                said = True
            time.sleep(5)
            continue
        say('  REFUSED: %s will not start Chrome while /tmp/vp-heavy.lock is held by a live process.' % tool)
        say('  holder: pid %s, "%s" (load %.1f). Wait for it, or run with VP_WAIT_LOCK=<seconds>.' % (pid, text[:120], load_avg()))
        return False


# ---------------------------------------------------------------- running a suite

SUITE_NAME = re.compile(r'(\.test\.(js|py)$|^test-[\w.-]+\.js$)')


# A suite that LOADS another suite's module (importlib's spec_from_file_location on a *.test.py) drives whatever that
# suite drives: phone-lobby-fit-in-chrome and trivia-live-fixes-in-chrome reuse trivia-newlook-in-chrome's rig and were
# read as plain suites, so --skip-chrome still opened Chrome for them (16 Nov 2026).
SUITE_LOAD = re.compile(r"""spec_from_file_location\([^)]*?['"]([\w.-]+\.test\.py)['"]""")


def uses_chrome(path, _seen=None):
    """Does this SUITE drive a real Chrome? Judged by what it imports, not by its name:
    touring-cards.test.py, touring-signups.test.py and help-desk-pages.test.py all open
    Chrome and none of them says in-chrome. Only a suite file can say yes: release-check.py
    and prove-checks.py mention verify-live in prose and start no Chrome of their own.
    A suite that loads another suite's module (SUITE_LOAD) is Chrome when that suite is."""
    if not SUITE_NAME.search(os.path.basename(path)):
        return False
    try:
        src = io.open(path, encoding='utf-8', errors='replace').read()
    except Exception:
        return False
    if 'GATELIB_NO_CHROME' in src:        # a suite that talks ABOUT Chrome without starting one says so
        return False
    if 'verify-live.py' in src or 'browser-rig' in src or 'browser_rig' in src or '--headless' in src:
        return True
    seen = (_seen or set()) | {os.path.abspath(path)}
    for name in SUITE_LOAD.findall(src):
        other = os.path.abspath(os.path.join(os.path.dirname(path), name))
        if other not in seen and uses_chrome(other, seen):
            return True
    return False


def headless_chrome(pgid=None):
    """[(pid, pgid, etime)] of every 'Google Chrome --headless' process, or only those in one
    process group. Other agents' Chromes are in other groups, so a group count is ours alone."""
    try:
        out = subprocess.run(['ps', '-axo', 'pid=,pgid=,etime=,command='], capture_output=True, text=True).stdout
    except Exception:
        return []
    found = []
    for line in out.splitlines():
        parts = line.split(None, 3)
        if len(parts) < 4:
            continue
        pid, pg, et, cmd = parts
        if 'Google Chrome' in cmd and '--headless' in cmd:
            if pgid is None or int(pg) == int(pgid):
                found.append((int(pid), int(pg), et))
    return found


def kill_group(pgid, sig=signal.SIGKILL):
    try:
        os.killpg(int(pgid), sig)
        return True
    except Exception:
        return False


# ---------------------------------------------------------------- the suite's git
GIT_SHIM_DIR = os.path.join(ROOT, 'tools', 'git-shim')
# What git exports to a hook, and what a suite must never inherit: with any of these set, a "git init"
# in a temp folder is a re-init of the REAL gitdir, and every commit after it lands on the real branch.
GIT_LEAK_VARS = ('GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_PREFIX',
                 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_NAMESPACE',
                 'GIT_IMPLICIT_WORK_TREE', 'GIT_CONFIG_PARAMETERS')
# One log per gate. A gate started by another gate (deploy-worker runs release-check runs a suite)
# writes to the outer one's log, so an attempt anywhere underneath turns the outer gate red too.
GIT_SHIM_LOG = os.environ.get('VP_GIT_SHIM_LOG') or os.path.join(tempfile.gettempdir(), 'gate-git-shim-%d.log' % os.getpid())


def _path_without_shim(path):
    shim = os.path.realpath(GIT_SHIM_DIR)
    return [d for d in (path or os.defpath).split(os.pathsep) if d and os.path.realpath(d) != shim]


def real_git(path=None):
    """The git the shim hands over to: the first git on PATH that is not the shim."""
    return shutil.which('git', path=os.pathsep.join(_path_without_shim(path if path is not None else os.environ.get('PATH')))) or 'git'


def suite_env(base=None):
    """The environment every suite gets: the caller's (or base), minus what git exports to a hook,
    plus tools/git-shim/git first on PATH, the real git named for it, and the log it writes to."""
    env = dict(os.environ if base is None else base)
    for k in GIT_LEAK_VARS:
        env.pop(k, None)
    env.pop('PYTHONNOUSERSITE', None)   # a suite keeps the user site (pglast, esprima, PIL) even under deploy-worker.py
    env['PATH'] = os.pathsep.join([GIT_SHIM_DIR] + _path_without_shim(env.get('PATH')))
    env['VP_GIT_REAL'] = real_git(env['PATH'])
    env['VP_GIT_SHIM_LOG'] = GIT_SHIM_LOG
    return env


def git_shim_attempts(path=None):
    """Every push/fetch/pull/clone/ls-remote the shim refused this gate, one line each."""
    try:
        with io.open(path or GIT_SHIM_LOG, encoding='utf-8', errors='replace') as fh:
            return [l.rstrip() for l in fh if l.strip()]
    except (IOError, OSError):
        return []


class SuiteRun(object):
    def __init__(self, rc, out, timed_out, leaked, seconds):
        self.rc, self.out, self.timed_out, self.leaked, self.seconds = rc, out, timed_out, leaked, seconds

    @property
    def lines(self):
        return self.out.strip().splitlines()

    @property
    def last(self):
        return self.lines[-1] if self.lines else ''

    @property
    def fails(self):
        return [l.strip() for l in self.lines if l.strip().startswith('FAIL')]


def run_suite(cmd, cwd=ROOT, timeout=None, env=None):
    """Run one suite in a process group of its own and wait. On timeout the whole group is
    killed (the suite AND the Chrome it started: subprocess.run's timeout kills only the
    Python and left the Chrome behind, 24 to 26 Oct 2026). Any headless Chrome still in the
    group when the suite has ended is a leak: counted, killed, and reported in .leaked."""
    import threading
    t0 = time.time()
    p = subprocess.Popen(cmd, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                         start_new_session=True, env=suite_env(env))
    # The output is read on a thread and the SUITE is what is waited for. communicate() waits for
    # the pipe to close instead, and a child the suite left behind holds the pipe open: a leaked
    # Chrome would have made the gate sit out the whole timeout after the suite had ended.
    chunks = []
    reader = threading.Thread(target=lambda: chunks.append(p.stdout.read()), daemon=True)
    reader.start()
    timed_out = False
    try:
        p.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        timed_out = True
        kill_group(p.pid, signal.SIGTERM)
        try:
            p.wait(timeout=10)
        except subprocess.TimeoutExpired:
            kill_group(p.pid, signal.SIGKILL)
            p.wait()
    leaked = headless_chrome(pgid=p.pid)
    if leaked:
        kill_group(p.pid, signal.SIGKILL)
        time.sleep(0.5)
    reader.join(timeout=10)
    if reader.is_alive():                     # something else in the group still holds the pipe
        kill_group(p.pid, signal.SIGKILL)
        reader.join(timeout=5)
    out = ''.join(chunks) if chunks else ''
    if timed_out:
        out += '\nTIMED OUT after %ds; the suite and its Chrome were killed\n' % timeout
    return SuiteRun(p.returncode if not timed_out else 124, out, timed_out, leaked, time.time() - t0)


def log_flake(record, path=FLAKE_LOG):
    record = dict(record)
    record.setdefault('time', time.strftime('%Y-%m-%dT%H:%M:%S%z'))
    try:
        with io.open(path, 'a', encoding='utf-8') as fh:
            fh.write(json.dumps(record, sort_keys=True) + '\n')
    except Exception:
        pass
    FLAKES.append(record)


def run_suite_with_retry(cmd, suite, passed, cwd=ROOT, timeout=None, chrome=True, say=print, log_path=FLAKE_LOG):
    """Run a suite; if it is a CHROME suite and it fails, wait for a quiet machine and run it
    once more. `passed(SuiteRun) -> bool` is the caller's own judgement of a pass, so the gate
    judges a retry exactly as it judges a first run. Returns (SuiteRun, flake record or None).

    Never for jsc or Worker suites: pass chrome=False and a failure is red first time."""
    first = run_suite(cmd, cwd=cwd, timeout=timeout)
    if passed(first) or not chrome:
        return first, None
    load1 = load_avg()
    say('  %s failed (load %.1f): %s. Retrying once on a quiet machine ...'
        % (suite, load1, (first.fails[:1] or [first.last])[0][:110]))
    load2, waited = wait_quiet(say=say)
    second = run_suite(cmd, cwd=cwd, timeout=timeout)
    rec = {'suite': suite, 'check': (first.fails[:1] or [first.last])[0][:200], 'load_at_fail': round(load1, 2),
           'load_at_retry': round(load2, 2), 'waited_s': round(waited), 'first_seconds': round(first.seconds),
           'retry_seconds': round(second.seconds), 'timed_out': first.timed_out,
           'outcome': 'passed on retry' if passed(second) else 'failed twice',
           'retry_check': (second.fails[:1] or [second.last])[0][:200]}
    log_flake(rec, log_path)
    say('  %s on retry: %s (load %.1f, waited %ds)' % (suite, rec['outcome'], load2, waited))
    return second, rec


def flake_summary_line():
    if not FLAKES:
        return 'FLAKES: none (no Chrome suite needed a retry)'
    soft = [f for f in FLAKES if f['outcome'] == 'passed on retry']
    hard = [f for f in FLAKES if f['outcome'] != 'passed on retry']
    bits = []
    if soft:
        bits.append('%d passed on retry (%s)' % (len(soft), ', '.join('%s: %s' % (f['suite'], f['check'][:60]) for f in soft)))
    if hard:
        bits.append('%d failed twice, RED (%s)' % (len(hard), ', '.join(f['suite'] for f in hard)))
    return 'FLAKES: ' + '; '.join(bits) + '. Logged to tools/flake-log.jsonl'


# ---------------------------------------------------------------------------------------------
# SUITES READ THE PAGE ROBUSTLY (4 Nov 2026). The 4 Nov gate went red on four Chrome suites for
# three shapes of fragile reading, none a product fault. Each shape is named here, found by its
# text in every tools/*.test.py, and the gate has a red line for it, so the shape cannot come back
# in a new suite. The robust forms live in tools/browser-rig/waits.py.
HYGIENE_RULES = (
    # json.loads() around a raw rig answer: when the page's expression throws the rig answers a
    # dict, json.loads raises a TypeError about its own argument, and the page's reason is lost.
    ('rig-json', re.compile(r'json\.loads\(\s*\w+\.(js|ask|until|eval|evaluate)\('),
     'json.loads() around a raw rig answer: use <rig>.json(sid, expr[, default]) (waits.as_json), which keeps the page\'s reason when it threw'),
    # the TV paints "------" where the lobby code goes; six characters long is not a code yet.
    ('lobby-placeholder', re.compile(r'^(?![\s\S]*------)[\s\S]*lobbyCode[\s\S]*\.length\s*={2,3}\s*6'),
     'a lobby code read without excluding the "------" placeholder: add && c.textContent!=="------", or use <rig>.until_text(sid, "lobbyCode")'),
    # a control pinned by its neighbours or its parent's class name breaks on every intended
    # re-order of the header (3 Nov: Help moved; the HQ menu restructure is queued).
    ('neighbour-pin', re.compile(r'(next|previous)ElementSibling\s*(===|\.textContent|\.innerText)|parent(Node|Element)\.className\s*==='),
     'a control pinned by its neighbour or its parent\'s className: assert what it means (<rig>.header_control, closest(".hactions"), a data-* hook)'),
)

# Files allowed one named shape for a while, because another branch is editing them and two
# agents in one file is the worse fault. DATED: past the date the line is red, and says so.
HYGIENE_GRANDFATHER = {
    ('help-desk-pages.test.py', 'neighbour-pin'): ('2026-11-09',
        'fix/gate-reds-4nov and fix/site-polish-6nov both edit it this week; replace the five neighbour pins with header_control '
        '(~/venue-enrich/reports/tests-futureproof-6nov/NOTES-help-desk-pages.md)'),
}


def suite_hygiene(tools_dir=None, today=None):
    """Read every tools/*.test.py and name each line that reads the page the fragile way.
    Returns {'files': n, 'bad': [..human lines..], 'grandfathered': [..]}. Comment lines are
    skipped (a rule may be TALKED about); a line is judged once per rule."""
    tools_dir = tools_dir or os.path.join(ROOT, 'tools')
    today = today or time.strftime('%Y-%m-%d')
    out = {'files': 0, 'bad': [], 'grandfathered': []}
    for f in sorted(os.listdir(tools_dir)):
        if not f.endswith('.test.py'):
            continue
        out['files'] += 1
        try:
            lines = io.open(os.path.join(tools_dir, f), encoding='utf-8', errors='replace').read().splitlines()
        except (IOError, OSError):
            continue
        for i, line in enumerate(lines, 1):
            if line.strip().startswith('#'):
                continue
            for name, rx, fix in HYGIENE_RULES:
                if not rx.search(line):
                    continue
                g = HYGIENE_GRANDFATHER.get((f, name))
                if g and today <= g[0]:
                    out['grandfathered'].append('%s:%d %s (until %s: %s)' % (f, i, name, g[0], g[1]))
                else:
                    out['bad'].append('%s:%d %s: %s%s' % (f, i, name, fix, (' [grandfather ended %s]' % g[0]) if g else ''))
    return out


def looks_like_homepage(status, content_type, body):
    """IS THIS PAGES' HOMEPAGE-INSTEAD-OF-THE-FILE FALLBACK? (4 Nov 2026)

    Cloudflare Pages answers a path it does not have with the site's index and a 200. Until today the
    gate spotted that with `'<html' in body[:2000]`, which called venueplay/app/vp-tvhold.js the homepage
    on LIVE because line 21 of its header comment says "<html". Judged now by what the server SAYS it
    sent (Content-Type text/html is the homepage; nothing else is) and, when it says nothing, by what
    the body STARTS with after whitespace and a BOM: <!doctype or <html. A script that merely mentions
    a tag inside a comment is a script. A non-200 is not the fallback (it is its own fault, named by
    the caller)."""
    if status != 200:
        return False
    ct = (content_type or '').lower()
    if 'text/html' in ct:
        return True
    if 'javascript' in ct or 'ecmascript' in ct or 'text/css' in ct or 'json' in ct:
        return False
    head = (body or '').lstrip('\ufeff \t\r\n')[:200].lower()
    return head.startswith('<!doctype') or head.startswith('<html')
