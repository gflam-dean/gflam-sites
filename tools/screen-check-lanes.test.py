#!/usr/bin/env python3
"""THE LIVE SCREEN CHECK, TWO AT A TIME (tools/verify-live.py --two, Jobs row 304, 7 Dec 2026). RUN, not read.

    python3 tools/screen-check-lanes.test.py

Two at a time must give EXACTLY the pass/fail one at a time gives, never lose a red, never file one screen's rows under
another, keep the .verify-live.json stamp format, and never run more than two. Everything outside this process is a
fake: the Browser is a stand-in that serves each screen-check page's rows from a script (no Chrome, no network, no
port), the phone-logo check, deploy_has_landed and git HEAD are stubs, the stamp goes to a temp file. The REAL
check_one and the REAL main() run (check_one's 5 s poll is scaled down to milliseconds). Nothing here reaches live.
GATELIB_NO_CHROME: it loads verify-live.py but swaps its Browser for the fake before anything runs; no Chrome starts.
"""
import contextlib, importlib.util, io, json, os, re, shutil, sys, tempfile, threading, time, types

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ran = bad = 0


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:400]))
    sys.stdout.flush()
    if not cond:
        bad += 1


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


VL = load('verify_live_lanes_test', os.path.join(ROOT, 'tools', 'verify-live.py'))
FR = load('rn_free_for_lanes_test', os.path.join(ROOT, 'tools', 'real-night-free.py'))
TMP = tempfile.mkdtemp(prefix='vl-lanes-')
VL.STAMP = os.path.join(TMP, 'stamp.json')
VL.head = lambda: 'c0ffee12' + '0' * 32
VL.deploy_has_landed = lambda: (True, [])
VL.phone_logo_rows = lambda fetchers=None: [(True, 'the phone is sent the logo (stub)', '')]
_real_sleep, _real_time = time.sleep, time.time
VL.time = types.SimpleNamespace(sleep=lambda s: _real_sleep(s / 250.0), time=_real_time,
                                strftime=time.strftime)   # check_one's 5 s poll becomes 20 ms

# ------------------------------------------------------------------------------------------------ the fake browser
# SCRIPT[slug] = dict(polls=n running answers before the verdict, red=[texts of red rows], broke=never finishes,
#                     crash=raise on open_tab, wrong=hand back this other slug's page)
SCRIPT = {}
STATE = {'alive': 0, 'max_alive': 0, 'made': 0, 'fail_on': None, 'busy': 0, 'max_busy': 0, 'lane_of': {},
         'shared': [], 'closed': 0}
LOCK = threading.Lock()


class FakeBrowser(object):
    def __init__(self, extra_args=(), live=None):
        with LOCK:
            STATE['made'] += 1
            n = STATE['made']
            if STATE['fail_on'] == n:
                raise SystemExit('Chrome would not open its debug port. Nothing was checked.')
            STATE['alive'] += 1
            STATE['max_alive'] = max(STATE['max_alive'], STATE['alive'])
        self.id, self.live, self.tabs, self.thread, self.closed = n, live, {}, None, False

    def _mine(self):
        t = threading.current_thread().ident
        if self.thread is None:
            self.thread = t
        elif self.thread != t:
            STATE['shared'].append(self.id)        # one Chrome driven from two threads: what --two must never do

    def open_tab(self, url):
        self._mine()
        slug = url.split('venue=', 1)[1] if 'venue=' in url else 'partyplay'
        sc = SCRIPT.get(slug, {})
        if sc.get('crash'):
            raise IOError('Target.createTarget: Chrome went away (scripted for %s)' % slug)
        with LOCK:
            STATE['busy'] += 1
            STATE['max_busy'] = max(STATE['max_busy'], STATE['busy'])
            STATE['lane_of'][slug] = self.id
        sid = 'tab-%d-%s' % (self.id, slug)
        self.tabs[sid] = {'slug': sc.get('wrong') or slug, 'polls': 0}
        return 'target-' + sid, sid

    def eval(self, sid, expr):
        self._mine()
        tab = self.tabs[sid]
        slug = tab['slug']
        sc = SCRIPT.get(slug, {})
        tab['polls'] += 1
        rows = [{'kind': 'ok', 'tag': 'ok', 'text': 'row %d of %s' % (k, slug), 'why': ''} for k in range(3)]
        if tab['polls'] <= sc.get('polls', 1) or sc.get('broke'):
            return json.dumps({'verdict': 'running...', 'rows': rows[:1]})
        reds = [{'kind': 'bad', 'tag': 'FAIL', 'text': '%s: %s' % (slug, t), 'why': 'why for %s' % slug}
                for t in sc.get('red', [])]
        n = len(rows) + len(reds)
        verdict = ('%d of %d checks failed' % (len(reds), n)) if reds else ('all %d checks passed' % n)
        return json.dumps({'verdict': verdict, 'rows': rows + reds})

    def close_tab(self, tid):
        with LOCK:
            STATE['busy'] -= 1

    def close(self):
        with LOCK:
            if not self.closed:
                self.closed = True
                STATE['alive'] -= 1
                STATE['closed'] += 1


VL.Browser = FakeBrowser


def reset(script, fail_on=None):
    SCRIPT.clear()
    SCRIPT.update(script)
    for k in ('alive', 'max_alive', 'made', 'busy', 'max_busy', 'closed'):
        STATE[k] = 0
    STATE['fail_on'] = fail_on
    STATE['lane_of'] = {}
    STATE['shared'] = []


def run(argv, script, env=None, fail_on=None):
    """main() with this argv: (exit code or 'raised: ...', plain output, seconds, lanes used per slug)."""
    reset(script, fail_on)
    if os.path.exists(VL.STAMP):
        os.remove(VL.STAMP)
    old_env = os.environ.get('VP_VERIFY_LIVE_LANES')
    os.environ.pop('VP_VERIFY_LIVE_LANES', None)
    if env is not None:
        os.environ['VP_VERIFY_LIVE_LANES'] = env
    buf = io.StringIO()
    old_argv = sys.argv
    sys.argv = ['verify-live.py'] + argv
    t0 = _real_time()
    try:
        with contextlib.redirect_stdout(buf):
            try:
                rc = VL.main()
            except SystemExit as e:
                rc = 'exit: %s' % e.code
            except Exception as e:
                rc = 'raised: %s: %s' % (type(e).__name__, e)
    finally:
        sys.argv = old_argv
        os.environ.pop('VP_VERIFY_LIVE_LANES', None)
        if old_env is not None:
            os.environ['VP_VERIFY_LIVE_LANES'] = old_env
    plain = FR.ANSI.sub('', buf.getvalue())
    return rc, plain, _real_time() - t0, dict(STATE['lane_of'])


def passed(rc):
    return rc == 0


def blocks(plain):
    """{slug: the lines printed for that screen}, read from the output the way a person reads it."""
    out, cur = {}, None
    for line in plain.splitlines():
        m = re.match(r'^  (\S+) \.\.\. ', line)
        if m:
            cur = m.group(1)
            out.setdefault(cur, []).append(line)
        elif cur and line.startswith('      '):
            out[cur].append(line)
        else:
            cur = None
    return out


def same_shape(plain):
    """The output with the per-screen seconds and the 'one/two at a time' line taken out: what must be identical."""
    s = re.sub(r'\(\d+s\)', '(Ns)', plain)
    return '\n'.join(l for l in s.splitlines() if 'at a time' not in l)


def fr_judge(rc, plain):
    d = tempfile.mkdtemp(dir=TMP)
    return FR.verify_live(d, lambda timeout: (rc if isinstance(rc, int) else 1, plain), say=lambda *a: None)


SIX = ['v-a', 'v-b', 'v-c', 'v-d', 'v-e', 'v-f']
VEN = sum((['--venue', s] for s in SIX), [])

# ------------------------------------------------------------------------------------------------ 1. lanes: 1 or 2, never more
print('\n1. how many lanes: TWO by default (R15, 25 Dec), one on --one or VP_VERIFY_LIVE_LANES=1, never more than two')
ok('no flag, no env: two at a time (the default)', VL.lanes_wanted(False, {}) == 2)
ok('empty VP_VERIFY_LIVE_LANES: two', VL.lanes_wanted(False, {'VP_VERIFY_LIVE_LANES': ''}) == 2)
ok('--two: still two', VL.lanes_wanted(True, {}) == 2)
ok('--one: one at a time', VL.lanes_wanted(False, {}, True) == 1)
ok('VP_VERIFY_LIVE_LANES=2: two', VL.lanes_wanted(False, {'VP_VERIFY_LIVE_LANES': '2'}) == 2)
ok('VP_VERIFY_LIVE_LANES=1: one', VL.lanes_wanted(False, {'VP_VERIFY_LIVE_LANES': '1'}) == 1)
ok('--one beats VP_VERIFY_LIVE_LANES=2', VL.lanes_wanted(False, {'VP_VERIFY_LIVE_LANES': '2'}, True) == 1)
ok('--two beats VP_VERIFY_LIVE_LANES=1', VL.lanes_wanted(True, {'VP_VERIFY_LIVE_LANES': '1'}) == 2)
try:
    VL.lanes_wanted(True, {}, True)
    got = 'accepted'
except SystemExit as e:
    got = str(e)
ok('--one with --two refuses', 'pick one' in got, got)
for v in ('3', '4', '0', 'two', '-1', '2.0'):
    try:
        VL.lanes_wanted(False, {'VP_VERIFY_LIVE_LANES': v})
        got = 'accepted'
    except SystemExit as e:
        got = str(e)
    ok('VP_VERIFY_LIVE_LANES=%s refuses (never more than two, never a guess)' % v, 'only 1 or 2' in got, got)
try:
    VL.run_jobs([('a', 'u'), ('b', 'u')], 5, 3)
    got = 'accepted'
except SystemExit as e:
    got = str(e)
ok('run_jobs itself refuses three lanes', 'must be 1 or 2' in got, got)
rc, plain, _, _ = run(['--prove', '--two'], {})
ok('--two with --prove refuses (it runs alone)', isinstance(rc, str) and 'run alone' in rc, rc)
rc, plain, _, _ = run(['--one', '--prove'], {})
ok('--one with --prove refuses (it runs alone)', isinstance(rc, str) and 'run alone' in rc, rc)
rc, plain, _, _ = run(['--one', '--two', '--venue', 'v-a', '--venue', 'v-b'], {})
ok('--one --two together refuses before any Chrome starts', isinstance(rc, str) and 'pick one' in rc and STATE['made'] == 0, (rc, STATE['made']))
rc, plain, _, _ = run(['--venue', 'v-a', '--venue', 'v-a'], {})
ok('the DEFAULT run with a screen listed twice refuses before any Chrome starts', isinstance(rc, str) and 'listed twice' in rc
   and STATE['made'] == 0, (rc, STATE['made']))
rc, plain, _, _ = run(['--one', '--venue', 'v-a', '--venue', 'v-a'], {})
ok('--one with a screen listed twice is allowed (one Chrome, as it always was)', rc == 0 and STATE['made'] == 1, (rc, STATE['made']))

# ------------------------------------------------------------------------------------------------ 2. all green
print('\n2. six green screens: the same green both ways, and two at a time really is two at a time')
rc1, p1, t1, _ = run(VEN + ['--one'], {})
m1 = dict(STATE)
rc2, p2, t2, lanes2 = run(VEN + ['--two'], {})
m2 = dict(STATE)
rcd, pd, _, lanesd = run(VEN, {})
md = dict(STATE)
ok('NO FLAG at all is two at a time: exit 0, two Chromes, two screens at once, same output as --two',
   rcd == 0 and md['made'] == 2 and md['max_busy'] == 2 and set(lanesd.values()) == {1, 2} and same_shape(pd) == same_shape(p2), (rcd, md, lanesd))
rcd, pd, _, _ = run([], {})
ok('the bare default run (what release.py calls, no flags) uses two Chromes and passes', rcd == 0 and STATE['made'] == 2, (rcd, STATE))
ok('one at a time: exit 0', rc1 == 0, (rc1, p1[-300:]))
ok('two at a time: exit 0', rc2 == 0, (rc2, p2[-300:]))
ok('the output is identical apart from the seconds and the one/two line', same_shape(p1) == same_shape(p2),
   (same_shape(p1)[-400:], same_shape(p2)[-400:]))
ok('each screen printed once, in job order, both ways', [k for k in blocks(p2)] == SIX and [k for k in blocks(p1)] == SIX,
   (list(blocks(p1)), list(blocks(p2))))
ok('one at a time: one Chrome, one screen at a time', m1['made'] == 1 and m1['max_busy'] == 1, m1)
ok('two at a time: two Chromes, two screens at once, never three', m2['made'] == 2 and m2['max_alive'] == 2 and m2['max_busy'] == 2, m2)
ok('two at a time: both lanes checked screens', set(lanes2.values()) == {1, 2}, lanes2)
ok('no Chrome was ever driven from two threads', not m1['shared'] and not m2['shared'], (m1['shared'], m2['shared']))
ok('every Chrome closed at the end, both ways', m1['alive'] == 0 and m2['alive'] == 0 and m2['closed'] == 2, (m1, m2))
ok('two at a time is faster (under 90%% of one at a time: %.2fs vs %.2fs)' % (t2, t1), t2 < 0.9 * t1, (t1, t2))
j1, j2 = fr_judge(rc1, p1), fr_judge(rc2, p2)
ok('real-night-free.py reads both outputs the same: green, 6 venues', j1 == j2 and j1['green'] and j1['venues'] == 6, (j1, j2))

# ------------------------------------------------------------------------------------------------ 3. one red, every position
print('\n3. ONE red screen in each position: the same red both ways, in whichever lane it ran')
red_lanes = set()
for k, slug in enumerate(SIX):
    sc = {slug: {'red': ['the venue name is missing on the trivia wall']}}
    rc1, p1, _, _ = run(VEN + ['--one'], sc)
    rc2, p2, _, lanes2 = run(VEN + ['--two'], sc)
    red_lanes.add(lanes2.get(slug))
    b1, b2 = blocks(p1), blocks(p2)
    ok('red at %s (lane %s): exit 1 both ways' % (slug, lanes2.get(slug)), rc1 == 1 and rc2 == 1, (rc1, rc2))
    ok('red at %s: identical output, NOT OK 1 of 6 both ways' % slug,
       same_shape(p1) == same_shape(p2) and 'NOT OK. 1 of 6 screen(s) are wrong.' in p2, same_shape(p2)[-500:])
    ok('red at %s: its FAIL line is under %s and under no other screen' % (slug, slug),
       any('FAIL %s:' % slug in l for l in b2.get(slug, [])) and
       not any('FAIL' in l for s, ls in b2.items() if s != slug for l in ls), b2)
    ok('red at %s: real-night-free reads it red both ways, naming %s' % (slug, slug),
       (lambda a, b: not a['green'] and not b['green'] and a['venues'] == b['venues'] == 5 and slug in b['why'])(
           fr_judge(rc1, p1), fr_judge(rc2, p2)), (fr_judge(rc1, p1), fr_judge(rc2, p2)))
ok('across the six runs a red was found in BOTH lanes (lane 1 and lane 2)', red_lanes == {1, 2}, red_lanes)

# ------------------------------------------------------------------------------------------------ 4. two reds at once, one per lane
print('\n4. two reds at the SAME time, one in each lane, plus every other kind of red')
cases = [
    ('two reds running together (first two jobs, one per lane)', {'v-a': {'red': ['x'], 'polls': 3}, 'v-b': {'red': ['y'], 'polls': 3}}, 2),
    ('a red that finishes FIRST on lane 2 while lane 1 is still on a slow green', {'v-a': {'polls': 12}, 'v-b': {'red': ['z']}}, 1),
    ('a slow red on lane 1 while lane 2 runs through three greens', {'v-a': {'red': ['slow'], 'polls': 15}}, 1),
    ('a screen that never finishes (patience) is red', {'v-c': {'broke': True}}, 1),
    ('a red on the LAST screen, after the other lane has finished', {'v-f': {'red': ['last'], 'polls': 6}}, 1),
    ('every screen red', dict((s, {'red': ['r']}) for s in SIX), 6),
]
for name, sc, nred in cases:
    argv = VEN + ['--patience', '2']
    rc1, p1, _, _ = run(argv + ['--one'], sc)
    rc2, p2, _, lanes2 = run(argv + ['--two'], sc)
    ok('%s: exit 1 both ways' % name, rc1 == 1 and rc2 == 1, (rc1, rc2))
    ok('%s: identical output, %d red' % (name, nred),
       same_shape(p1) == same_shape(p2) and ('NOT OK. %d of 6 screen(s) are wrong.' % nred) in p2,
       (same_shape(p1)[-300:], same_shape(p2)[-300:]))
    reds2 = sorted(s for s, ls in blocks(p2).items() if any('FAIL' in l or 'COULD NOT CHECK' in l for l in ls))
    want = sorted(s for s in sc if sc[s].get('red') or sc[s].get('broke'))
    ok('%s: exactly the scripted screens are red, each under its own name' % name, reds2 == want, (reds2, want))
two_together = run(VEN + ['--two'], cases[0][1])[3]
ok('the two simultaneous reds really ran in different lanes', two_together.get('v-a') != two_together.get('v-b'), two_together)

# ------------------------------------------------------------------------------------------------ 5. no mixing between lanes
print('\n5. results are never mixed between lanes')
rc2, p2, _, lanes2 = run(VEN + ['--two'], {'v-a': {'polls': 6}, 'v-b': {'polls': 1}, 'v-c': {'polls': 4}, 'v-d': {'polls': 1}})
b2 = blocks(p2)
ok('a fast lane does not print ahead of a slow one: job order kept', list(b2) == SIX, list(b2))
res = None
reset({'v-c': {'polls': 5}, 'v-d': {'red': ['mine']}})
with contextlib.redirect_stdout(io.StringIO()):
    res = VL.run_jobs([(s, 'https://x/screen-check?venue=%s' % s) for s in SIX], 5, 2)
ok('every returned result is in its own job slot (slug i == job i)', [r['slug'] for r in res] == SIX, [r['slug'] for r in res])
ok('each result carries only its own rows', all(all(s in x['text'] for x in r['rows']) for s, r in zip(SIX, res)),
   [(r['slug'], [x['text'] for x in r['rows']]) for r in res])
ok('the red is in v-d\'s result and nowhere else',
   [r['slug'] for r in res if any(x['kind'] == 'bad' for x in r['rows'])] == ['v-d'], res)
# a page whose own rows name another screen: whatever one at a time says, two at a time says the same
sc = {'v-c': {'wrong': 'v-a', 'red': ['x']}}
rc1, p1, _, _ = run(VEN + ['--one'], sc)
rc2, p2, _, _ = run(VEN + ['--two'], sc)
ok('a page answering with another screen\'s rows: the same verdict and output both ways', rc1 == rc2 and
   same_shape(p1) == same_shape(p2), (rc1, rc2))
orig = VL.check_one
VL.check_one = lambda br, slug, url, patience: dict(orig(br, slug, url, patience), slug='v-a' if slug == 'v-c' else slug)
rc2, p2, _, _ = run(VEN + ['--two'], {})
rc1, p1, _, _ = run(VEN + ['--one'], {})
VL.check_one = orig
ok('a lane handing back a result filed under the wrong slug: red, "not this screen\'s", both ways',
   rc1 == 1 and rc2 == 1 and "was not this screen's" in p2 and "was not this screen's" in p1, (rc1, rc2, p2[-400:]))

# ------------------------------------------------------------------------------------------------ 6. crashes and Chrome that will not start
print('\n6. a lane that crashes, both lanes crashing, a second Chrome that will not start')
sc = {'v-c': {'crash': True}}
rc1, p1, _, _ = run(VEN + ['--one'], sc)
rc2, p2, _, _ = run(VEN + ['--two'], sc)
ok('one at a time: the crash ends the run not-passed (as it always did)', not passed(rc1), rc1)
ok('two at a time: the crash is a red for v-c, exit 1', rc2 == 1 and 'the check crashed in its lane' in '\n'.join(blocks(p2).get('v-c', [])), (rc2, p2[-500:]))
ok('two at a time: every other screen was still checked and printed', list(blocks(p2)) == SIX and
   all('all 3 checks passed' in blocks(p2)[s][0] for s in SIX if s != 'v-c'), blocks(p2))
ok('two at a time: both Chromes closed after the crash', STATE['alive'] == 0 and STATE['closed'] == 2, STATE)
sc = {'v-a': {'crash': True}, 'v-b': {'crash': True}}
rc2, p2, _, _ = run(VEN + ['--two'], sc)
b2 = blocks(p2)
ok('both lanes crash: exit 1, the two crashes red', rc2 == 1 and all('crashed' in '\n'.join(b2.get(s, [])) for s in ('v-a', 'v-b')), p2[-600:])
ok('both lanes crash: the four screens nobody reached are red "never checked", not missing',
   all('never checked' in '\n'.join(b2.get(s, [])) for s in SIX[2:]) and 'NOT OK. 6 of 6' in p2, p2[-600:])
rc1, p1, _, _ = run(VEN + ['--one'], sc)
ok('both lanes crash: one at a time is not-passed too', not passed(rc1), rc1)
rc2, p2, _, _ = run(VEN + ['--two'], {}, fail_on=2)
ok('the second Chrome will not start: nothing checked, not passed, the first Chrome closed',
   not passed(rc2) and 'Nothing was checked' in str(rc2) and STATE['alive'] == 0 and STATE['max_busy'] == 0, (rc2, STATE))

# ------------------------------------------------------------------------------------------------ 7. the stamp
print('\n7. the stamp: same file, same format, same refusals')
reset({})
rc1, p1, _, _ = run(['--stamp', '--one'], {})
s1 = json.load(io.open(VL.STAMP))
rc2, p2, _, _ = run(['--stamp', '--two'], {})
s2 = json.load(io.open(VL.STAMP))
ok('the default run with --stamp passes and stamps both ways', rc1 == 0 and rc2 == 0, (rc1, rc2, p2[-300:]))
ok('the stamp has exactly commit, when, venues both ways', list(s1) == list(s2) == ['commit', 'when', 'venues'], (s1, s2))
ok('same commit and the same venues in the same order (tugun-bowls, wellshot-hotel, partyplay)',
   s1['commit'] == s2['commit'] and s1['venues'] == s2['venues'] == VL.REAL_SCREENS + ['partyplay'], (s1, s2))
rc2, p2, _, _ = run(['--stamp', '--two'], {'wellshot-hotel': {'red': ['TV status']}})
ok('a red with --stamp --two: exit 1 and NO stamp written', rc2 == 1 and not os.path.exists(VL.STAMP), rc2)
rc2, p2, _, _ = run(['--stamp', '--two', '--all'], {})
ok('--stamp --two --all still refuses (a stamp means the default list)', isinstance(rc2, str) and 'DEFAULT run' in rc2, rc2)
rcb, pb, _, _ = run(['--stamp'], {})
sb = json.load(io.open(VL.STAMP)) if os.path.exists(VL.STAMP) else {}
ok('the bare --stamp (what release.py calls) runs two Chromes and stamps the same format as --one',
   rcb == 0 and STATE['made'] == 2 and list(sb) == ['commit', 'when', 'venues'] and sb['venues'] == s1['venues'], (rcb, STATE, sb))
rc2, p2, _, _ = run(['--stamp'], {}, env='1')
s3 = json.load(io.open(VL.STAMP)) if os.path.exists(VL.STAMP) else {}
ok('VP_VERIFY_LIVE_LANES=1 runs ONE Chrome and stamps the same format',
   rc2 == 0 and STATE['made'] == 1 and list(s3) == ['commit', 'when', 'venues'] and s3['venues'] == s1['venues'], (rc2, STATE, s3))
VL.phone_logo_rows = lambda fetchers=None: [(False, 'the phone is NOT sent the logo (stub)', 'why')]
rc1, p1, _, _ = run(['--stamp', '--one'], {})
rc2, p2, _, _ = run(['--stamp', '--two'], {})
ok('a red phone-logo check is red both ways, no stamp', rc1 == 1 and rc2 == 1 and not os.path.exists(VL.STAMP), (rc1, rc2))
VL.phone_logo_rows = lambda fetchers=None: [(True, 'ok', '')]

shutil.rmtree(TMP, ignore_errors=True)
WANT = json.load(io.open(os.path.join(ROOT, 'tools', 'suite-counts.json'))).get('tools/screen-check-lanes.test.py', {}).get('checks')
ok('ran the %s checks suite-counts.json expects' % WANT, WANT == ran + 1, (WANT, ran + 1))
# The pass line the gate reads (tools/passwording.py), as every other suite prints it (trial-merge 5g ledger WORDING).
print('\nALL %d CHECKS PASSED' % ran if not bad else '\n%d OF %d FAILED' % (bad, ran))
sys.exit(1 if bad else 0)
