#!/usr/bin/env python3
"""EVERY PAGE WITH THE SHARED FOOTER LINKS FUNCTION NIGHTS (Jobs row 265, review 28 Dec 2026). The jsc suite
(test-function-nights-link.js) names its pages by hand and jsc cannot list a folder, so a new page with the shared footer
and no link would pass it. Here the list is built from the site: every venueplay page whose footer has both a FAQs and a
Contact link. No Chrome, no network.
"""
import glob, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = ran = 0
def check(name, ok, saw=None):
    global fails, ran
    ran += 1
    print(('  ok   ' if ok else '  FAIL ') + name + ('' if ok or saw is None else '   ' + str(saw)[:300]))
    if not ok: fails += 1

footed = []
for path in sorted(glob.glob(os.path.join(ROOT, 'venueplay', '**', '*.html'), recursive=True)):
    html = open(path, encoding='utf-8').read()
    foot = ''.join(re.findall(r'<footer\b.*?</footer>', html, re.S))
    if '>FAQs</a>' in foot and '>Contact</a>' in foot:
        footed.append((os.path.relpath(path, os.path.join(ROOT, 'venueplay')), foot))
names = [n for n, _ in footed]
check('the list is built from the site and finds the shared footer (home, /nsw, /help and at least 12 pages)',
      len(names) >= 12 and {'index.html', 'nsw.html', 'help.html'} <= set(names), names)
missing = [n for n, f in footed if len(re.findall(r'<a href="/function-nights"(?: aria-current="page")?>Function nights</a>', f)) != 1]
check('every page whose footer has FAQs and Contact links "Function nights" once', not missing, missing)
print('\n%s' % ('ALL %d CHECKS PASSED' % ran if not fails else '%d of %d FAILED' % (fails, ran)))
sys.exit(1 if fails else 0)
