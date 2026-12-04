#!/usr/bin/env python3
"""tools/audit-a9-hq-length.py, proven (audit tools, 4 Dec 2026).

  1. GRADING measurements (the JSON line the snippet prints in a TEST HQ console): a tab whose first action is below the first
     screen is a SHOULD, one above it is not; a tab over 4 screens is TIDY; over 12 tabs showing is TIDY; the A9JSON line is
     found inside a pasted console line; a file with no measurement is exit 3, never a pass.
  2. THE STATIC READ of a hand-made hq.html (a long note above the first action is a SHOULD, a short one is not; a pane the
     script writes is said) and of THIS tree's hq.html (every #hqNav tab is found).
  3. THE SNIPPET is read only: it clicks only the #hqNav tab buttons (and puts the first one back), never types, submits,
     fetches or stores.
  4. THE COMMAND LINE: -h, --help, an unknown flag: usage, exit 2.
Nothing here opens a browser or the network; files are written only in a temp dir.

Run: python3 tools/audit-a9-hq-length.test.py
"""
import contextlib, importlib.util, io, json, os, re, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('a9', os.path.join(ROOT, 'tools', 'audit-a9-hq-length.py'))
a9 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(a9)

bad = ran = 0


def check(name, cond, detail=''):
    global bad, ran
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + (('   ' + str(detail)[:500]) if (detail and not cond) else ''))
    if not cond:
        bad += 1


def run(args):
    o = io.StringIO()
    with contextlib.redirect_stdout(o):
        rc = a9.main(['a9'] + args)
    return rc, o.getvalue()


def line(rows, tabs=8):
    return 'A9JSON ' + json.dumps({'a9': 1, 'url': 'https://test.example/app/hq.html', 'tabs_in_nav': tabs, 'rows': rows})


print('1. GRADING MEASUREMENTS')
GOOD = {'tab': 'Quiet', 'pane': 'quiet', 'width': 1280, 'viewport_h': 800, 'scroll_h': 2000, 'first_action_y': 300, 'buttons': 5, 'buttons_below': 2}
BURIED = dict(GOOD, tab='Billing', pane='billing', first_action_y = 1200)
LONG = dict(GOOD, tab='Audit', pane='audit', scroll_h=4000)
with tempfile.TemporaryDirectory() as td:
    good = os.path.join(td, 'good.txt')
    open(good, 'w').write('console noise\nhq.html:1 ' + line([GOOD]) + '\n')
    rc, out = run(['--grade', good])
    check('a tab whose first action is on the first screen: exit 0, no SHOULD', rc == 0 and 'SHOULD |' not in out, out)
    check('the A9JSON line is found inside a pasted console line', 'Quiet | 1280 | height 2000 (2.5 screens), first action y 300, 2 of 5 button(s)' in out, out)
    buried = os.path.join(td, 'buried.txt')
    open(buried, 'w').write(line([GOOD, BURIED]) + '\n')
    rc, out = run(['--grade', buried])
    check('a first action below the first screen (y 1200 in an 800 window): SHOULD, exit 1', rc == 1 and 'SHOULD | Billing | 1280 | first action at y 1200' in out, out)
    longf = os.path.join(td, 'long.txt')
    open(longf, 'w').write(line([LONG], tabs=19) + '\n')
    rc, out = run(['--grade', longf])
    check('a tab 5 screens long is TIDY (and not a SHOULD)', 'TIDY | Audit | 1280 | 5.0 screens long' in out and rc == 0, out)
    check('19 tabs showing in the nav is TIDY', 'TIDY | (all) | - | 19 tabs showing' in out, out)
    js = os.path.join(td, 'rows.json')
    rc, out = run(['--grade', good, buried, '--json', js])
    check('two files graded together, the rows written as JSON', rc == 1 and any(r['tab'] == 'Billing' and r['grade'] == 'SHOULD' for r in json.load(open(js))))
    empty = os.path.join(td, 'empty.txt')
    open(empty, 'w').write('nothing pasted here\n')
    rc, out = run(['--grade', empty])
    check('a file with no measurement: exit 3, never a pass', rc == 3 and 'NOT READ' in out, (rc, out))
    nm = os.path.join(td, 'notmeasured.txt')
    open(nm, 'w').write(line([GOOD, {'tab': 'Prospects', 'pane': 'prospects', 'width': 1280, 'measured': False, 'why': 'hidden for this login'}]) + '\n')
    rc, out = run(['--grade', nm])
    check('a tab the snippet could not measure is its own NOT MEASURED row and exit 1 (never a silent skip)',
          rc == 1 and 'NOT MEASURED | Prospects | 1280 | hidden for this login' in out, (rc, out))
    rc, out = run(['--grade', os.path.join(td, 'missing.txt')])
    check('a missing file: exit 3', rc == 3, (rc, out))
    # Tue 15 audit tools 2: every section's tabs must be in the run; fewer rows than #hqNav tabs is never a silent pass
    def all_line(rows, tabs_all):
        return 'A9JSON ' + json.dumps({'a9': 1, 'url': 'https://test.example/app/hq.html', 'tabs_in_nav': 6, 'tabs_all': tabs_all, 'rows': rows})
    cut = os.path.join(td, 'cut.txt')
    open(cut, 'w').write(all_line([GOOD], 19) + '\n')
    rc, out = run(['--grade', cut])
    check('a run with 1 row for 19 #hqNav tabs (one section only, or a cut-off paste): NOT MEASURED (missing), exit 1',
          rc == 1 and 'NOT MEASURED | (missing) | 1280 | 18 of 19 #hqNav tab(s) have no row in this run' in out, (rc, out))
    OTHER = dict(GOOD, tab='Help desk', pane='helpdesk')
    full = os.path.join(td, 'full.txt')
    open(full, 'w').write(all_line([GOOD, OTHER], 2) + '\n')
    rc, out = run(['--grade', full])
    check('a row for every #hqNav tab (hidden sections included): no (missing) row, exit 0', rc == 0 and '(missing)' not in out, (rc, out))
    hid = os.path.join(td, 'hid.txt')
    open(hid, 'w').write(all_line([GOOD, {'tab': 'Prospects', 'pane': 'prospects', 'width': 1280, 'measured': False, 'why': 'hidden for this login'}], 2) + '\n')
    rc, out = run(['--grade', hid])
    check('a hidden-for-this-login row counts as a row (its own NOT MEASURED, not also "missing")',
          rc == 1 and 'NOT MEASURED | Prospects' in out and '(missing)' not in out, (rc, out))

print('2. THE STATIC READ')
HQ = '''<html><body>
  <div class="navpills" id="hqNav">
    <button data-pane="venues" class="on">All venues</button>
    <button data-pane="quiet">Quiet</button>
    <button data-pane="journey" id="jTab" hidden>Journey</button>
  </div>
<div id="paneVenues">
  <div class="note">%s</div>
  <button>Add a venue</button>
</div>
<div id="paneQuiet" class="hidden">
  <div class="note">Venues with no game this week.</div>
  <button>Refresh</button>
</div>
</body></html>'''
LONG_NOTE = ' '.join(['word'] * 40)
with tempfile.TemporaryDirectory() as td:
    os.makedirs(os.path.join(td, 'venueplay', 'app'))
    p = os.path.join(td, 'venueplay', 'app', 'hq.html')
    open(p, 'w').write(HQ % LONG_NOTE)
    rc, out = run(['--static', '--tree', td])
    check('a 40-word note above a pane\'s first action: SHOULD, exit 1', rc == 1 and 'SHOULD | All venues | static | a note of 40 words above the first action (hq.html:8' in out, out)
    check('a short note passes (Quiet has no SHOULD)', 'SHOULD | Quiet' not in out, out)
    check('a tab whose pane the script writes is said, not skipped', 'INFO | Journey | static | pane written by a script' in out, out)
    open(p, 'w').write(HQ % 'Every venue, newest first.')
    rc, out = run(['--static', '--tree', td])
    check('the same page with a short note: exit 0', rc == 0, out)
    open(p, 'w').write('<html><body>no nav</body></html>')
    rc, out = run(['--static', '--tree', td])
    check('an hq.html with no #hqNav: exit 3, never a pass', rc == 3, (rc, out))
tabs, rows = a9.static_rows(ROOT)
src = open(os.path.join(ROOT, 'venueplay', 'app', 'hq.html')).read()
nav = re.search(r'id="hqNav"[^>]*>(.*?)\n  </div>', src, re.S).group(1)
want = re.findall(r'<button data-pane="([^"]+)"', nav)
check('this tree\'s hq.html: every #hqNav tab is read (%d)' % len(want), [t[0] for t in tabs] == want and len(want) >= 10, ([t[0] for t in tabs], want))
check('this tree\'s hq.html: the All venues pane is found with its actions', any(r['pane'] == 'venues' and r.get('buttons') for r in rows), rows[:1])
# HQ long notes tidy (Tue 15 row, AUDIT-DRYRUN-5dec A9-1..A9-3): Cancelled, Flagged sign-ups (x2) and Players & privacy were
# 71, 52, 84 and 50 words above their first action. They now fit; a new long note above an action is red here, by the real grader.
graded = a9.grade_static(tabs, rows)
check('this tree\'s hq.html: no note over %d words above any pane\'s first action (no static SHOULD)' % a9.NOTE_WORDS,
      not [g for g in graded if g['grade'] == 'SHOULD'], [g['why'] for g in graded if g['grade'] == 'SHOULD'])
TIDIED = (('cancelled', 'Every venue that has cancelled,'), ('privacy', 'Type their whole email or mobile:'),
          ('flagged', 'Sign-ups with a non-venue email'), ('flagged', 'Automatic (undecided):'))
seen = [[n for r in rows if r['pane'] == p for n in (r.get('notes') or []) if n['text'].startswith(t)] for p, t in TIDIED]
check('...and the four tidied notes are each read as a note, in their own pane, at 30 words or fewer (so the pass is not an empty read)',
      all(len(x) == 1 and x[0]['words'] <= a9.NOTE_WORDS for x in seen), seen)

print('3. THE SNIPPET IS READ ONLY')
sn = a9.SNIPPET
rc, out = run(['--snippet'])
check('--snippet prints it, exit 0', rc == 0 and out.strip() == sn.strip())
clicks = [sn[max(0, m.start() - 12):m.start()] for m in re.finditer(r'\.click\(', sn)]
check('it clicks only the #hqNav tab buttons and the tab it started on (2 clicks in the code, nothing else)',
      len(clicks) == 2 and all(c.endswith('tabs[i]') or c.endswith('start') for c in clicks), clicks)
check('the tabs it clicks come from #hqNav button[data-pane] only', "nav.querySelectorAll('button[data-pane]')" in sn)
check('it takes EVERY tab, not only the open section\'s (the menu hides the others with display:none: review S3)',
      "tabs = Array.prototype.slice.call(nav.querySelectorAll('button[data-pane]'));" in sn and not re.search(r'tabs = [^;]*offsetParent', sn))
check('a tab hidden for this login, or with no pane after the click, is a "measured: false" row with its reason',
      "measured: false, why: 'hidden for this login'" in sn and "measured: false, why: 'no pane showed after the click'" in sn)
for word in ('.submit(', 'requestSubmit', 'fetch(', 'XMLHttpRequest', '.value =', 'localStorage', 'sessionStorage', 'dispatchEvent', 'document.cookie', '.focus(', 'keydown', 'innerHTML ='):
    check('it never uses %s' % word, word not in sn)
check('it prints one A9JSON line the grader reads', "console.log('A9JSON '" in sn)

print('4. THE COMMAND LINE')
for args in (['-h'], ['--help'], ['--bogus'], [], ['--grade'], ['--static', 'x'], ['--snippet', 'x']):
    rc, out = run(args)
    check('%s: usage, exit 2' % (' '.join(args) or '(nothing)'), rc == 2 and 'AUDIT A9: HQ LENGTH' in out, (rc, out[:80]))

print('\n%d checks: %d passed, %d failed' % (ran, ran - bad, bad))
# 5 Dec 2026: the line above is not one the ONE pass judge reads (tools/passwording.py), so prove-checks called this suite red
# even unbroken and every A9 row was "proven" whatever it broke. The house line, last, only on a clean run.
if not bad:
    print('ALL %d CHECKS PASSED' % ran)
sys.exit(1 if bad else 0)
