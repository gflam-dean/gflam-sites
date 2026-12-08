#!/usr/bin/env python3
"""date-scan.py: run the non-Chrome suites with the clock MOVED, and list the ones that go red only at a moved clock.

WHY (Sat 5 Dec 2026, job-list row 660): tests with fixed months or years go red on the 1st. On Tue 1 Dec 2026
console-hq-5nov (hard-coded 'October'), hq-insights (fixed dates) and the release-check offer line went red on every
tree, and look-page would have gone red on 1 Jan 2027. The scan that found the rest was a one-off harness kept in
builds/ (scratch fakerun.py + pyshim/sitecustomize.py, written up in builds/row-date-hardcodes-1dec.md). THIS FILE is
that harness, brought into the repo as a tool so the release routine can run it every release. Same method, same
clocks, same shims; the runner it borrows from is tools/runsuites.py (the suite list, the skip rules, the judge, the
sandbox profile), so the list of suites is exactly the list the runner runs.

WHAT IT DOES
  1. Takes the runner's own plan (runsuites.discover + runsuites.classify): the non-Chrome suites it would run.
  2. Runs each suite ONCE at today's real clock (the control), then once per moved clock.
  3. Prints a short table: suites that are GREEN at the control and RED (FAIL or CRASH) at a moved clock. That is a
     date bomb. Suites that are already red at the control are listed apart ('not a date finding': fix them as usual).
  4. Exit 0 when no bomb, 1 when there is one, 2 for a usage mistake, 3 when the sandbox is missing.

HOW THE CLOCK IS MOVED (no real clock is touched)
  jsc suites:    a Date shim is loaded first (jsc SHIM.js suite.js): new Date(), Date.now() and Date() move; Date.UTC and
                 Date.parse do not. Intl formatting with no date given is NOT moved.
  python suites: a sitecustomize.py on PYTHONPATH moves time.time/time_ns/localtime/gmtime/strftime/ctime and
                 datetime.now/utcnow/today and date.today. The shim files are written to the scratch dir at run time.
  node suites:   the same Date shim via node -r (only if node is on PATH; today the repo has no node suites: the
                 runner runs jsc and python only. Kept so the self-test proves all three engines).
  Process timezone is left as the machine's (the Mac is Brisbane, and the server runs Chrome with TZ=Australia/Brisbane).

THE CLOCKS (Brisbane local, UTC+10 all year, no daylight saving: the same 7 moved clocks the 1 Dec scan used, plus the control)
  control   today's real clock, not shimmed
  1  Fri  4 Dec 2026 23:30  Friday gate night; UTC still the 4th
  2  Sun 13 Dec 2026 12:00  mid month
  3  Fri  1 Jan 2027 01:00  year turn in Brisbane, UTC still 31 Dec
  4  Fri  1 Jan 2027 12:00  year turn, both zones
  5  Sun 31 Jan 2027 23:00  end of month, UTC already 1 Feb
  6  Mon  1 Mar 2027 01:30  night of 28 Feb (after a 28-day February)
  7  Mon  1 Mar 2027 12:00  first day of March
  --extra adds 4 more: Thu 31 Dec 2026 23:30, Mon 1 Feb 2027 02:00, Fri 30 Jun 2028 23:00 (financial year end, 2028 leap year),
  Wed 29 Feb 2028 23:00 (leap day).  --clock "YYYY-MM-DD HH:MM" (Brisbane, repeatable) replaces the default list.

NON-DESTRUCTIVE
  Every suite runs in macOS sandbox-exec with the network denied and file writes allowed ONLY to this run's scratch dir
  (a suite that writes into the tree fails at every clock including the control, so it lands in 'red at the control').
  The tree is only read. No database, no live data, no git, no release tool. The scratch dir is removed at the end.
  Refuses to start while /tmp/vp-heavy.lock is held by somebody else's live run (main's heavy-run lock), read the way
  tools/gatelib.py reads it: a lock held by THIS process or one of its ANCESTORS ('mine': the release gate holds the lock
  and runs date-scan.test.py, which runs this file as a child) is ours and the scan goes on; a lock whose owner pid is
  gone ('stale') is not a run in progress, so the scan goes on and says so (it never clears or takes the lock: that is
  for the lock takers in gatelib); a live foreign holder, a lock still getting its owner, or a lock path that is not
  a directory (no owner to read) refuses with exit 2. Refuses a full run without --full.

KNOWN FALSE-RED RISK: a suite that compares real file modification times (or any real-world timestamp, e.g. a file's mtime
  or a cache age) with the shifted clock can read red at a moved clock without being a date bomb in the product. Read the
  failing line in the table before fixing; a suite red only through a file time is a harness artefact, not a finding.
  The scan does NOT take /tmp/vp-heavy.lock: run it only when no other heavy run is going.
  Exit 3 (and scan() raises SandboxMissing with the same plain line) when /usr/bin/sandbox-exec is missing: the suites
  would run with the network not denied, so nothing is run.

USAGE (python3 tools/date-scan.py ...; stdlib only; run it from anywhere)
  python3 tools/date-scan.py --list                          show the plan and the clocks, run nothing
  python3 tools/date-scan.py --only tools/a.test.py,tools/b.test.js    just those suites (light)
  python3 tools/date-scan.py --full                          THE FULL SCAN: every runnable suite x (1 + 7 clocks)
  Options: --tree DIR (default: the tree this file is in), --extra, --clock "...", --jobs N (default 4),
           --out FILE.json (default: nothing written), --no-shim (SELF-TEST ONLY: runs the clocks without the shim, so
           a bomb must NOT be caught; proves the shim is what catches it).
  Time: the whole 1 Dec job (scan of 505 suites at control + 7 clocks, plus the two fixes) ran 22:02 to 22:25, so the scan
  itself took under 23 minutes with 4 jobs on the Mac. Plan on 15 to 25 minutes for --full, and about 2 to 3 minutes
  more per --extra clock. Run it with nothing else heavy on the Mac. Check: it prints one line per clock as it goes.
  Tests: python3 tools/date-scan.test.py (fixture only, a few seconds, ends 'ALL N CHECKS PASSED').

Where this came from: builds/row-date-hardcodes-1dec.md (Tue 1 Dec 2026), scratch fakerun.py + shim files + pyshim/
sitecustomize.py; reviewed in builds/review-date-hardcodes-1dec.md. Row 660, built Sat 5 Dec 2026.
"""
import sys as _sys_help  # Jobs row 307: --help / -h prints the usage and stops before anything runs
if __name__ == '__main__' and {'-h', '--help'} & set(_sys_help.argv[1:]):
    print(__doc__ or 'no usage written: read the top of ' + _sys_help.argv[0]); _sys_help.exit(0)
import os, sys, re, json, shutil, tempfile, subprocess, calendar, time, importlib.util
import concurrent.futures as cf

HERE = os.path.dirname(os.path.abspath(__file__))
BRISBANE = 10 * 3600   # UTC+10, no daylight saving
CLOCKS = [
    ('Fri 4 Dec 2026 23:30', '2026-12-04 23:30'),
    ('Sun 13 Dec 2026 12:00', '2026-12-13 12:00'),
    ('Fri 1 Jan 2027 01:00', '2027-01-01 01:00'),
    ('Fri 1 Jan 2027 12:00', '2027-01-01 12:00'),
    ('Sun 31 Jan 2027 23:00', '2027-01-31 23:00'),
    ('Mon 1 Mar 2027 01:30', '2027-03-01 01:30'),
    ('Mon 1 Mar 2027 12:00', '2027-03-01 12:00'),
]
EXTRA = [
    ('Thu 31 Dec 2026 23:30', '2026-12-31 23:30'),
    ('Mon 1 Feb 2027 02:00', '2027-02-01 02:00'),
    ('Wed 29 Feb 2028 23:00', '2028-02-29 23:00'),
    ('Fri 30 Jun 2028 23:00', '2028-06-30 23:00'),
]
HEAVY_LOCK = os.environ.get('DATE_SCAN_HEAVY_LOCK') or '/tmp/vp-heavy.lock'   # env override is for date-scan.test.py only
# Lock states (tools/gatelib.py lock_state) in which the scan may run: free, ours (this process or an ancestor holds it,
# e.g. the release gate that runs date-scan.test.py), or stale (owner gone). 'held' and 'starting' refuse.
RUN_STATES = ('free', 'mine', 'stale')


class SandboxMissing(RuntimeError):
    pass


def sandbox_missing_line(path):
    return 'date-scan: cannot run: %s is missing, so suites would run with the network NOT denied. Nothing was run.' % path


def heavy_lock_state(path):
    """(state, pid, owner text) for the heavy lock at path, read by tools/gatelib.py's own lock_state (a private copy
    of the module, pointed at path; nothing is written, taken or cleared)."""
    if not os.path.lexists(path):
        return 'free', None, ''
    if not os.path.isdir(path):
        return 'held', None, '(not a directory: no owner to read)'
    spec = importlib.util.spec_from_file_location('gatelib_for_datescan', os.path.join(HERE, 'gatelib.py'))
    gl = importlib.util.module_from_spec(spec); spec.loader.exec_module(gl)
    gl.HEAVY_LOCK = path
    return gl.lock_state()

JS_SHIM = '''(function(){var R=Date,off=%d-R.now();
function D(){ if(!(this instanceof D)) return new R(R.now()+off).toString();
  return arguments.length===0 ? new R(R.now()+off) : Reflect.construct(R, arguments); }
D.prototype=R.prototype; D.now=function(){return R.now()+off}; D.UTC=R.UTC; D.parse=R.parse;
Object.defineProperty(R.prototype,"constructor",{value:D,writable:true,configurable:true});
Date=D; globalThis.Date=D;})();
'''

PY_SHIM = '''import os
_F = os.environ.get('FAKE_NOW_S')
if _F:
    import time as _t, datetime as _d
    _real = _t.time
    _off = float(_F) - _real()
    _t.time = lambda: _real() + _off
    _rns = _t.time_ns
    _t.time_ns = lambda: _rns() + int(_off * 1e9)
    _lt, _gt, _sf, _ct = _t.localtime, _t.gmtime, _t.strftime, _t.ctime
    _t.localtime = lambda s=None: _lt(_t.time() if s is None else s)
    _t.gmtime = lambda s=None: _gt(_t.time() if s is None else s)
    _t.strftime = lambda f, tt=None: _sf(f, _t.localtime() if tt is None else tt)
    _t.ctime = lambda s=None: _ct(_t.time() if s is None else s)
    class _DT(_d.datetime):
        @classmethod
        def now(cls, tz=None): return cls.fromtimestamp(_t.time(), tz)
        @classmethod
        def utcnow(cls): return cls.utcfromtimestamp(_t.time())
        @classmethod
        def today(cls): return cls.fromtimestamp(_t.time())
    class _D(_d.date):
        @classmethod
        def today(cls): return cls.fromtimestamp(_t.time())
    _d.datetime = _DT
    _d.date = _D
'''


def load_runner():
    spec = importlib.util.spec_from_file_location('runsuites_for_datescan', os.path.join(HERE, 'runsuites.py'))
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    return m


def brisbane_to_epoch(s):
    return calendar.timegm(time.strptime(s, '%Y-%m-%d %H:%M')) - BRISBANE


def run_one(rs, root, rel, kind, scratch, fake_s, shim_js, node_path, timeout):
    """One suite, one clock (fake_s None = the control). Returns {'status','n','fails','crashes'}."""
    home = tempfile.mkdtemp(prefix='ds-home-', dir=scratch)
    if rel.endswith('.py'):
        cmd = [sys.executable, rel]
    elif kind == 'node':
        cmd = [node_path] + (['-r', shim_js] if fake_s is not None else []) + [rel]
    else:
        cmd = [rs.JSC] + ([shim_js] if fake_s is not None else []) + [rel]
    # writes: ONLY the scratch home (the runner's profile also allows the tree; the last deny below removes that)
    prof = rs.sandbox_profile(root, home) + '(deny file-write* (subpath "%s"))' % os.path.realpath(root) \
        + '(allow file-write* (subpath "%s"))' % os.path.realpath(home)
    cmd = [rs.SANDBOX, '-p', prof] + cmd
    env = rs.clean_env(home)
    if fake_s is not None:
        env['PYTHONPATH'] = os.path.join(scratch, 'pyshim'); env['FAKE_NOW_S'] = str(fake_s)
    try:
        p = subprocess.run(cmd, cwd=root, capture_output=True, text=True, timeout=timeout, env=env,
                           stdin=subprocess.DEVNULL, errors='replace')
        out = (p.stdout or '') + (p.stderr or ''); rc = p.returncode
    except subprocess.TimeoutExpired:
        return {'status': 'CRASH', 'n': 0, 'fails': [], 'crashes': ['TIMEOUT']}
    finally:
        shutil.rmtree(home, ignore_errors=True)
    n, fails, crashes, noise = rs.judge(out)
    if rc != 0 and not fails:
        fails = ['exit code %d' % rc]
    return {'status': 'FAIL' if fails else 'CRASH' if crashes else ('RAN' if n > 0 else 'WARN'),
            'n': n, 'fails': fails[:4], 'crashes': crashes[:3]}


def plan_for(rs, root, only, kinds_extra=()):
    plan = []
    for rel in rs.discover(root):
        if only is not None and rel not in only:
            continue
        txt = open(os.path.join(root, rel), errors='replace').read()
        why, note = rs.classify(rel, txt)
        if not why:
            plan.append((rel, 'py' if rel.endswith('.py') else 'jsc'))
    return plan


def scan(root, only=None, clocks=None, jobs=4, no_shim=False, timeout=240, node_suites=(), log=None):
    """Return dict: {'control':{rel:res}, 'clocks':[(label,{rel:res})], 'plan':[...]}. Importable for the self-test."""
    rs = load_runner()
    if not os.path.exists(rs.SANDBOX):
        raise SandboxMissing(sandbox_missing_line(rs.SANDBOX))
    root = os.path.abspath(root)
    clocks = clocks if clocks is not None else CLOCKS
    plan = plan_for(rs, root, only)
    for rel in node_suites:
        if only is None or rel in only:
            plan.append((rel, 'node'))
    scratch = tempfile.mkdtemp(prefix='date-scan-')
    node_path = shutil.which('node')
    try:
        os.makedirs(os.path.join(scratch, 'pyshim'))
        open(os.path.join(scratch, 'pyshim', 'sitecustomize.py'), 'w').write(PY_SHIM)
        runs = [('control', None)] + [(lab, brisbane_to_epoch(s)) for lab, s in clocks]
        results = {}
        for lab, fake_s in runs:
            shim_js = None
            if fake_s is not None and not no_shim:
                shim_js = os.path.join(scratch, 'shim-%d.js' % fake_s)
                open(shim_js, 'w').write(JS_SHIM % (fake_s * 1000))
            with cf.ThreadPoolExecutor(jobs) as ex:
                futs = {}
                for rel, kind in plan:
                    if kind == 'node' and not node_path:
                        continue
                    fs = None if no_shim and fake_s is not None else fake_s
                    # --no-shim: moved clocks run exactly like the control (self-test only)
                    futs[rel] = ex.submit(run_one, rs, root, rel, kind, scratch, fs, shim_js, node_path, timeout)
                results[lab] = {rel: f.result() for rel, f in futs.items()}
            if log:
                c = {}
                for v in results[lab].values():
                    c[v['status']] = c.get(v['status'], 0) + 1
                log('%-24s %s' % (lab, ' '.join('%s=%d' % kv for kv in sorted(c.items()))))
    finally:
        shutil.rmtree(scratch, ignore_errors=True)
    return {'plan': plan, 'results': results, 'node_missing': bool(node_suites) and not node_path}


def bad(res):
    return res['status'] in ('FAIL', 'CRASH')


def judge_scan(r):
    """bombs: green at the control, red at >=1 moved clock. stuck: already red at the control."""
    ctl = r['results']['control']
    labels = [l for l in r['results'] if l != 'control']
    bombs, stuck = [], []
    for rel in sorted(ctl):
        if bad(ctl[rel]):
            stuck.append((rel, (ctl[rel]['fails'] + ctl[rel]['crashes'] or [''])[0]))
            continue
        red = [l for l in labels if rel in r['results'][l] and bad(r['results'][l][rel])]
        if red:
            first = r['results'][red[0]][rel]
            bombs.append((rel, red, (first['fails'] + first['crashes'] or [''])[0],
                          [l for l in labels if l not in red]))
    return bombs, stuck


def table(bombs, stuck, nsuites, nclocks):
    out = []
    if bombs:
        out.append('DATE BOMBS: green today, red at a moved clock (fix before the cut)')
        out.append('%-52s %-24s %-5s %s' % ('suite', 'first red clock', 'reds', 'first failing line'))
        for rel, red, line, ok in bombs:
            out.append('%-52s %-24s %-5s %s' % (rel[-52:], red[0], '%d/%d' % (len(red), nclocks), line[:90]))
    else:
        out.append('DATE BOMBS: none')
    if stuck:
        out.append('')
        out.append('Already red at today\'s clock (not a date finding; fix as usual): %d' % len(stuck))
        for rel, line in stuck:
            out.append('  %s  %s' % (rel, line[:90]))
    out.append('')
    out.append('date-scan: %d suites x (today + %d moved clocks); %d date bomb(s); %d already red today' % (nsuites, nclocks, len(bombs), len(stuck)))
    return '\n'.join(out)


def main(argv):
    tree = os.path.dirname(HERE)
    only, clocks, extra, jobs, out_json, no_shim, full, list_only = None, None, False, 4, None, False, False, False
    args = list(argv[1:]); i = 0
    try:
        while i < len(args):
            a = args[i]
            if a == '--tree': tree = args[i + 1]; i += 1
            elif a == '--only': only = set(x for x in args[i + 1].split(',') if x); i += 1
            elif a == '--clock': clocks = (clocks or []) + [(args[i + 1] + ' (given)', args[i + 1])]; i += 1
            elif a == '--jobs': jobs = max(1, min(8, int(args[i + 1]))); i += 1
            elif a == '--out': out_json = args[i + 1]; i += 1
            elif a == '--extra': extra = True
            elif a == '--no-shim': no_shim = True
            elif a == '--full': full = True
            elif a == '--list': list_only = True
            else:
                print('date-scan: unknown option %r: refusing, nothing was run. See the top of tools/date-scan.py.' % a); return 2
            i += 1
        if clocks:
            for _, s in clocks: brisbane_to_epoch(s)
    except (IndexError, ValueError):
        print('date-scan: bad option value: refusing, nothing was run. See the top of tools/date-scan.py.'); return 2
    if clocks is None:
        clocks = CLOCKS + (EXTRA if extra else [])
    elif extra:
        clocks = clocks + EXTRA
    if only is None and not full and not list_only:
        print('date-scan: a run over every suite needs --full (heavy: about 20 to 30 minutes). '
              'Use --only a,b for a few suites or --list to see the plan. Nothing was run.'); return 2
    rs = load_runner()
    root = os.path.abspath(tree)
    if list_only:
        plan = plan_for(rs, root, only)
        print('date-scan plan: %d runnable suites in %s' % (len(plan), root))
        print('clocks (Brisbane): control = today, then ' + '; '.join(l for l, _ in clocks))
        for rel, kind in plan: print('  %s  %s' % (kind, rel))
        return 0
    if not os.path.exists(rs.SANDBOX):
        print(sandbox_missing_line(rs.SANDBOX)); return 3
    state, pid, text = heavy_lock_state(HEAVY_LOCK)
    if state not in RUN_STATES:
        print('date-scan: %s is held by pid %s, "%s" (a heavy run is in progress). Refusing; nothing was run.'
              % (HEAVY_LOCK, pid, (text or '')[:100])); return 2
    if state == 'mine':
        print('date-scan: %s is held by our own run (pid %s, this process or its parent): carrying on.' % (HEAVY_LOCK, pid))
    elif state == 'stale':
        print('date-scan: %s is stale (its owner pid %s is gone): not a run in progress, carrying on (left in place).'
              % (HEAVY_LOCK, pid))
    r = scan(root, only=only, clocks=clocks, jobs=jobs, no_shim=no_shim, log=lambda s: print('  ' + s, flush=True))
    bombs, stuck = judge_scan(r)
    print(table(bombs, stuck, len(r['plan']), len(clocks)))
    if out_json:
        json.dump({'bombs': [[a, b, c] for a, b, c, d in bombs], 'stuck': stuck, 'results': r['results']}, open(out_json, 'w'), indent=1)
    return 1 if bombs else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
