#!/usr/bin/env python3
"""NO OLD PATTERN WORDS ON ANY SHIPPED PAGE (review of INBOX 1021, Dean 2 Dec 2026).

tools/test-pattern-names-2dec.js holds the three musical bingo screens and the number bingo maps to one table of
pattern names, but its lint reads only those three musical screens. A NEW page that copied the old words would not
go red there. This reads EVERY shipped html and js file under venueplay/ and partyplay/ (folders walked on disk, no
git), with comments taken out (HTML comments, /* */ blocks and // lines: the old words still sit in comments that
explain the change, and a comment never reaches a player):

  1. no "line wins" / "lines wins" written into any page's code (the sentence is built from the pattern names:
     "One line across wins a Meat tray")
  2. no "any full row" in any page's code (the old musical dropdown, "One line (any full row)")
  3. MUSICAL ONLY (every file with "musical" in its path): no "One line" or "Two lines" without " across".
     Number bingo keeps "One line" (a 3x9 ticket only has rows), so this rule never reads number bingo files.
  4. the lint is not blind: it read the files (count shown), the comment stripper keeps code ("One line across"
     survives in the musical TV, "One line" in the number bingo TV) and each rule finds a planted copy.

  python3 tools/pattern-words-sitewide.test.py
"""
import os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOPS = ['venueplay', 'partyplay']
SKIP_DIRS = {'node_modules', '.git', '__pycache__'}
passed = failed = 0


def ok(label, good, detail=''):
    global passed, failed
    if good:
        passed += 1; print('  ok   ' + label)
    else:
        failed += 1; print('  FAIL ' + label + ('   saw: %s' % (detail,) if detail != '' else ''))


def code(t):
    """The file with its comments taken out. A // only counts as a comment at a line start or after a space or
    ; { } ( , so the // of a https:// link is kept."""
    t = re.sub(r'<!--[\s\S]*?-->', '', t)
    t = re.sub(r'/\*[\s\S]*?\*/', '', t)
    return re.sub(r'(^|[\s;{}(,])//[^\n]*', r'\1', t, flags=re.M)


EVERYWHERE = [
    ('"line wins" / "lines wins"', re.compile(r'\blines? wins\b', re.I)),
    ('"any full row"', re.compile(r'any full row', re.I)),
]
MUSICAL = [
    ('"One line" without " across"', re.compile(r'One line(?! across)')),
    ('"Two lines" without " across"', re.compile(r'Two lines(?! across)')),
]


def shipped():
    out = []
    for top in TOPS:
        base = os.path.join(ROOT, top)
        for d, ds, fs in os.walk(base):
            ds[:] = sorted(x for x in ds if x not in SKIP_DIRS)
            for f in sorted(fs):
                if not re.search(r'\.(html|js)$', f) or re.search(r'\.test\.js$', f):
                    continue
                out.append(os.path.relpath(os.path.join(d, f), ROOT))
    return out


def hits(rules, files, texts):
    found = []
    for rel in files:
        c = texts[rel]
        for name, rx in rules:
            for m in rx.finditer(c):
                found.append('%s: %s at "%s"' % (rel, name, c[max(0, m.start() - 25):m.end() + 15].replace('\n', ' ')))
    return found


files = shipped()
texts = {}
for rel in files:
    with open(os.path.join(ROOT, rel), encoding='utf-8', errors='replace') as fh:
        texts[rel] = code(fh.read())
musical = [r for r in files if 'musical' in r]

print('\n== 1 and 2. every shipped page, comments stripped ==')
h = hits(EVERYWHERE, files, texts)
ok('no "line wins" or "any full row" in the code of any of the %d shipped html/js files' % len(files), not h, ' | '.join(h[:4]))

print('\n== 3. musical files only ==')
h = hits(MUSICAL, musical, texts)
ok('no "One line" or "Two lines" without "across" in the %d musical files' % len(musical), not h, ' | '.join(h[:4]))

print('\n== 4. the lint is not blind ==')
ok('it read the site: more than 150 shipped files, the musical TV, phone and console among them',
   len(files) > 150 and all(('venueplay/app/musical/%s.html' % n) in texts for n in ('screen', 'play', 'host')), len(files))
ok('the stripper keeps code: "One line across" is in the musical TV\'s code',
   'One line across' in texts.get('venueplay/app/musical/screen.html', ''))
ok('and number bingo\'s "One line" is in its TV\'s code (read, and left alone by the musical-only rule)',
   'One line' in texts.get('venueplay/tv.html', '') and 'venueplay/tv.html' not in musical)
planted = {'x.html': code('<div>One line wins a Meat tray</div><option>One line (any full row)</option><b>Two lines</b> // One line wins\n')}
got = hits(EVERYWHERE, ['x.html'], planted)
ok('a planted "One line wins" and "(any full row)" are each found once (the comment copy is not)', len(got) == 2, got)
got = hits(MUSICAL, ['x.html'], planted)
ok('a planted "One line" and "Two lines" are found by the musical rule', len(got) == 3, got)

print('')
print('%d FAILED, %d run' % (failed, passed + failed) if failed else 'ALL %d CHECKS PASSED' % passed)
sys.exit(1 if failed else 0)
