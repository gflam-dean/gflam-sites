#!/usr/bin/env python3
"""END GAME TAKES TWO TAPS, SO EVERY SUITE THAT ENDS A NIGHT TAPS IT TWICE (INBOX 836, 28 Nov 2026).

836 made the bingo console's End game ask first, the way musical bingo's already did: the first tap
arms it ("Tap again to end game"), a second tap at least 0.6 s later (END_BOUNCE_MS) ends the night.
That is a safety feature: one stray tap must not end a night. Five Chrome suites still tapped it ONCE
and went red on the merged tree ("the night did not end"): tv-endshow :122 and :142, real-night-dryrun
:343, one-phone-a-night :230, tv-and-phone :97, caller-winner :312 (lobby-refresh :261 too, green only
because nothing after it looked). This reads the suites (no Chrome is started, GATELIB_NO_CHROME) and
says, for every place a suite clicks endGameBtn:

  1. a click on endGameBtn has a second one beside it (the same line or within 4 lines), or the line
     says `# end-tap-ok` with the reason (a deliberate single tap, e.g. the second of a pair far apart)
  2. where the two taps sit on one line with a sleep between, the sleep is at least 0.7 s, so the
     second tap is not swallowed by the 0.6 s double-tap guard
  3. the checker itself: a single tap, a pair 0.3 s apart and an unmarked lone click are each caught

  python3 tools/end-game-two-taps.test.py
"""
import glob, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
passed = failed = 0
def ok(label, good, detail=''):
    global passed, failed
    if good: passed += 1; print('  ok   ' + label)
    else: failed += 1; print('  FAIL ' + label + ('   saw: %s' % (detail,) if detail != '' else ''))

TAP = re.compile(r"""\btap\(\s*[\w.]+\s*,\s*(?:[\w.]+\s*,\s*)?['"]endGameBtn['"]\s*\)""")
WINDOW = 4
BOUNCE_S = 0.7

def clicks_on(line):
    """How many End game clicks this line makes: tap(.., 'endGameBtn') helpers, plus .click() calls in a JS
    string that names endGameBtn (getElementById("endGameBtn").click(), or var b=...; b.click(); b.click())."""
    code = line.split('#', 1)[0] if not line.lstrip().startswith(('r.ask', 'js(', 'tap(', 'C.tap', 'ask(')) else line
    n = len(TAP.findall(code))
    if 'endGameBtn' in code:
        js = TAP.sub('', code)
        if 'endGameBtn' in js:
            n += js.count('.click(')
    return n

def faults(text):
    """[(line number, what is wrong)] for one suite's text."""
    L = text.splitlines()
    out = []
    marks = [clicks_on(l) for l in L]
    for i, l in enumerate(L):
        if l.lstrip().startswith('#') or marks[i] == 0:
            continue
        if marks[i] == 1 and 'end-tap-ok' not in l:
            near = [j for j in range(max(0, i - WINDOW), min(len(L), i + WINDOW + 1)) if j != i and marks[j] > 0]
            if not near:
                out.append((i + 1, 'End game tapped once (it only arms): ' + l.strip()[:110]))
        for m in re.finditer(r"""tap\([^()]*['"]endGameBtn['"]\s*\)\s*;\s*time\.sleep\(\s*([0-9.]+)\s*\)\s*;\s*\w*\.?tap\([^()]*['"]endGameBtn['"]""", l):
            if float(m.group(1)) < BOUNCE_S:
                out.append((i + 1, 'second tap %.1f s after the first: under the 0.6 s guard: ' % float(m.group(1)) + l.strip()[:90]))
    return out

print('1-2. every suite that clicks End game clicks it twice, far enough apart')
files = sorted(glob.glob(os.path.join(ROOT, 'tools', '*-in-chrome*.py')) + glob.glob(os.path.join(ROOT, 'tools', '*.test.py'))
               + glob.glob(os.path.join(ROOT, 'tools', 'staging', '*.py')))
files = [f for f in dict.fromkeys(files) if os.path.basename(f) != os.path.basename(__file__)]
seen = 0
for f in files:
    t = open(f, encoding='utf-8', errors='replace').read()
    if 'endGameBtn' not in t:
        continue
    n = sum(clicks_on(l) for l in t.splitlines() if not l.lstrip().startswith('#'))
    if n == 0:
        continue
    seen += 1
    bad = faults(t)
    ok('%s: every End game click has its second tap (%d clicks)' % (os.path.relpath(f, ROOT), n), not bad, bad[:3])
ok('CONTROL: the suites that end bingo and musical nights were found (at least 10)', seen >= 10, seen)
for must in ('tv-endshow-in-chrome.test.py', 'real-night-dryrun-in-chrome.test.py', 'one-phone-a-night-in-chrome.test.py',
             'tv-and-phone-in-chrome.test.py', 'caller-winner-in-chrome.test.py', 'lobby-refresh-in-chrome.test.py'):
    ok('CONTROL: %s is read' % must, os.path.isfile(os.path.join(ROOT, 'tools', must)) and 'endGameBtn' in open(os.path.join(ROOT, 'tools', must), encoding='utf-8').read())

print('\n3. the checker catches what it is for')
ok('a single tap is caught', len(faults("    x()\n    tap(host, 'endGameBtn'); answer_dialogs(host)\n    y()\n")) == 1)
ok('a single tap in a helper with the rig first is caught', len(faults("        tap(r, host, 'endGameBtn')\n        ok('End game', 1)\n")) == 1)
ok('a lone .click() on endGameBtn in a JS string is caught', len(faults("    r.ask(host, 'setTimeout(function(){ document.getElementById(\"endGameBtn\").click(); }, 0); true')\n    time.sleep(2.5)\n")) == 1)
ok('two taps 0.3 s apart are caught', len(faults("    tap(host, 'endGameBtn'); time.sleep(0.3); tap(host, 'endGameBtn')\n")) == 1)
ok('two taps 1.3 s apart pass', faults("    tap(host, 'endGameBtn'); time.sleep(1.3); tap(host, 'endGameBtn'); answer_dialogs(host)\n") == [])
ok('two taps on two lines pass', faults("    C.tap(sid, 'document.getElementById(\"endGameBtn\").click();'); time.sleep(1)\n    C.tap(sid, 'document.getElementById(\"endGameBtn\").click();'); time.sleep(1)\n") == [])
ok('a single tap marked end-tap-ok passes', faults("    tap(host, 'endGameBtn')   # end-tap-ok: the second of the pair above\n") == [])
ok('a line that only reads endGameBtn is not a click', faults("    ok('x', r.ask(h, 'document.getElementById(\"endGameBtn\").disabled') is True)\n") == [])

print('\n%d passed, %d failed' % (passed, failed))
if failed:
    sys.exit(1)
print('ALL %d CHECKS PASSED' % passed)
