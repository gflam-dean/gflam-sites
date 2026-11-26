#!/usr/bin/env python3
"""THE PARTYPLAY HOST CONSOLE (/run) HAS A WAY TO ASK FOR HELP (INBOX 805, 26 Nov 2026).

The 26 Nov desk audit (reports/partyplay-desk-audit-26nov.md, finding 2): /run, the screen the host
runs the night from, loaded no help widget (vp-help.js was on /host and /play only). A host stuck
mid-party had no visible "ask us". Now /run loads the same widget in host mode, as /host does.
This suite reads the pages (no browser, no network). The look at phone width is a screenshot
check (builds/shots-pp805-26nov/).

  - run.html loads /lib/vp-help.js exactly once, in host mode, brand partyplay (as host.html does)
  - the widget file is there and has the host branch that mounts into the page's .top bar
  - run.html has that .top bar, and the bar may wrap so Help never squeezes the buttons
  - the two buttons in the bar never break their words over lines
  - the host FAQ the panel loads exists in partyplay/data/help-faq.json
  - the help include is the last script (the page's own code runs first)
  - no long dash in the lines this change added

Run from the repo root:  python3 tools/partyplay-run-help.test.py
"""
import io, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = ran = 0


def check(name, ok, saw=None):
    global fails, ran
    ran += 1
    print(('  ok   ' if ok else '  FAIL ') + name + ('' if ok or saw is None else '   saw: ' + json.dumps(saw, default=str)[:300]))
    if not ok:
        fails += 1


def read(rel):
    with io.open(os.path.join(ROOT, rel), encoding='utf-8', errors='replace') as f:
        return f.read()


run = read('partyplay/run.html')
host = read('partyplay/host.html')
lib = read('partyplay/lib/vp-help.js')
faq = json.loads(read('partyplay/data/help-faq.json'))
TAG = re.compile(r'<script\s+src="/lib/vp-help\.js"\s+data-mode="host"\s+data-brand="partyplay"\s*></script>')

check('/run loads /lib/vp-help.js once, in host mode, brand partyplay', len(re.findall(r'/lib/vp-help\.js', run)) == 1 and len(TAG.findall(run)) == 1,
      re.findall(r'<script[^>]*vp-help[^>]*>', run))
check('/host loads it the same way (the pattern /run copies)', len(TAG.findall(host)) == 1)
check('the include is the last script on /run, after the page\'s own code',
      [m.group(0) for m in re.finditer(r'<script[^>]*>', run)][-1] == '<script src="/lib/vp-help.js" data-mode="host" data-brand="partyplay">')
check('the widget has the host branch that appends Help to the page\'s .top bar',
      'MODE === "host"' in lib and 'doc.querySelector(".top")' in lib and 'hb.id = "vphLink"' in lib)
check('/run has the .top bar for it to mount into', re.search(r'<div class="top">', run) is not None)
check('the .top bar wraps, so Help does not squeeze the Games and Open the screen buttons',
      re.search(r'\.top\{[^}]*flex-wrap:wrap', run) is not None)
check('the two buttons keep their words on one line', re.search(r'\.tvbtn\{[^}]*white-space:nowrap', run) is not None)
check('the host FAQ the panel loads is in partyplay/data/help-faq.json', bool(faq.get('host', {}).get('items')))
added = [l for l in run.splitlines() if 'vp-help' in l or 'host console had no way' in l]
check('no long dash in the help lines on /run', added != [] and not re.search('[—–]', ' '.join(added)), added)

print('')
print(('%d FAILED, %d run' % (fails, ran)) if fails else ('ALL %d CHECKS PASSED' % ran))
sys.exit(1 if fails else 0)
