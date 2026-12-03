#!/usr/bin/env python3
"""THE /hosts PRICE SWITCH, BOTH WAYS (3 Dec 2026). tools/hosts-page-price.py holds PRICE_SHOWN and the two variants of
the two priced parts of venueplay/hosts.html (the meta description and the What it costs line). This pins:
  - the page on disk is the variant PRICE_SHOWN names (a flipped switch with no --apply is red);
  - the NOT SHOWN variant has no figure anywhere in the source, comments and meta included;
  - the SHOWN variant has the settled host price only ($2.50 a team a month, under 60 cents a team a week), the same
    figure as the billing Worker's VPH_TEAM_RATE_CENTS;
  - both variants keep the house rules (no em or en dash, no .dev, lowercase venueplay, no "free", never "a team on one
    phone counts as one": nothing counts phones on a host bill);
  - the switch is exact: either way round and back gives the same page, a page with a part missing or doubled is refused,
    --apply writes only into its own page and --check / an unknown word write nothing.
Reads files and writes only inside its own temp folder. Run from anywhere:  python3 tools/hosts-page-price.test.py
"""
import importlib.util, io, os, re, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('hosts_page_price', os.path.join(ROOT, 'tools', 'hosts-page-price.py'))
T = importlib.util.module_from_spec(spec)
spec.loader.exec_module(T)
PAGE = io.open(os.path.join(ROOT, 'venueplay', 'hosts.html'), encoding='utf-8').read()
WORKER = io.open(os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js'), encoding='utf-8').read()

passed = failed = 0


def ok(label, good, detail=''):
    global passed, failed
    if good:
        passed += 1
        print('  ok   ' + label)
    else:
        failed += 1
        print('  FAIL ' + label + ('   saw: %s' % (detail,) if detail != '' else ''))


def no_svg(t):
    return re.sub(r'<svg[\s\S]*?</svg>', '', t)


def shown_text(t):
    t = re.sub(r'<!--[\s\S]*?-->|<style[\s\S]*?</style>|<script[\s\S]*?</script>|<svg[\s\S]*?</svg>', '', t)
    return re.sub(r'<[^>]+>', ' ', t)


def on_disk_matches():
    try:
        return T.render(PAGE, T.PRICE_SHOWN) == PAGE
    except ValueError:
        return False


print('1. The switch and the page agree')
ok('PRICE_SHOWN is a plain True or False on one line of the tool',
   isinstance(T.PRICE_SHOWN, bool) and len(re.findall(r'^PRICE_SHOWN = (?:True|False)$', io.open(T.__file__, encoding='utf-8').read(), re.M)) == 1)
ok('hosts.html on disk is the variant PRICE_SHOWN names (else run: python3 tools/hosts-page-price.py --apply)', on_disk_matches(), T.PRICE_SHOWN)
ok('the tool writes only venueplay/hosts.html', os.path.relpath(T.PAGE, ROOT) == os.path.join('venueplay', 'hosts.html'))

try:
    OFF, ON = T.render(PAGE, False), T.render(PAGE, True)
except ValueError as e:
    # a hand-edited cost line or description: report FAIL cleanly, never a traceback
    print('  FAIL the page is not one of the two variants (a cost line or description was edited by hand; run: python3 tools/hosts-page-price.py --apply, or restore it)   saw: %s' % (e,))
    print('\n0 of 1 checks passed')
    sys.exit(1)

print('2. Not shown: no figure anywhere in the source')
ok('no dollar figure, no 2.50, no cents and no a-week figure in the page source (comments and meta included)',
   not re.search(r'\$\s?\d|\b2\.50\b|\bcents?\b|\d+c\b|a team a week', no_svg(OFF), re.I),
   re.findall(r'.{20}(?:\$\s?\d|\b2\.50\b|\bcents?\b).{20}', no_svg(OFF))[:3])
ok('the cost line and the description are the no-price words, once each', OFF.count(T.PARTS['cost'][1]) == 1 and OFF.count(T.PARTS['description'][1]) == 1
   and OFF.count(T.PARTS['cost'][0]) == 0 and OFF.count(T.PARTS['description'][0]) == 0)
ok('it still says both games are in, the bill follows the team count the host sets, and the venue pays nothing',
   'trivia and musical bingo both included' in T.PARTS['cost'][1] and 'Your bill follows the team count you set at each venue' in T.PARTS['cost'][1]
   and 'the venue pays nothing for your nights' in T.PARTS['cost'][1])

print('3. Shown: the settled host price, one figure only')
figs = re.findall(r'\$\s?[\d.,]+[^.<"]*', no_svg(ON))
ok('every dollar figure is "$2.50 a team a month", in the description and the cost line (2)', len(figs) == 2 and all(f.startswith('$2.50 a team a month') for f in figs), figs)
ok('the only cents figure is "under 60 cents a team a week", once', len(re.findall(r'\bcents?\b', no_svg(ON))) == 1 and no_svg(ON).count('under 60 cents a team a week') == 1)
ok('the figure is the billing Worker\'s host rate (VPH_TEAM_RATE_CENTS = 250), and 250 x 12 / 52 is under 60 cents a week',
   re.search(r'^const VPH_TEAM_RATE_CENTS = 250;', WORKER, re.M) is not None and 250 * 12 / 52.0 < 60)

print('4. House rules, both ways')
for name, t in (('not shown', OFF), ('shown', ON)):
    words = shown_text(t)
    ok('%s: no em or en dash, no .dev address' % name, not re.search(u'[—–]|&mdash;|&ndash;', t) and not re.search(r'\.dev\b', t))
    ok('%s: lowercase venueplay in the words people read, no "free", never "a team on one phone counts as one"' % name,
       not re.search(r'VenuePlay|Venueplay|VENUEPLAY', words) and not re.search(r'\bfree\b', words, re.I) and not re.search(r'one phone counts|per phone', words, re.I))

print('5. The switch is exact')
ok('shown then not shown is the not-shown page, and the other way round', T.render(ON, False) == OFF and T.render(OFF, True) == ON and T.render(OFF, False) == OFF)
ok('the switch changes only the two parts: every other line of the page is the same both ways',
   [l for l in OFF.split('\n') if l not in ON.split('\n')] == [l for l in OFF.split('\n') if 'class="cost"' in l or 'name="description"' in l] and len(ON.split('\n')) == len(OFF.split('\n')))
refused = []
for broken in (OFF.replace(T.PARTS['cost'][1], ''), OFF.replace(T.PARTS['description'][1], T.PARTS['description'][1] + '\n' + T.PARTS['description'][0])):
    try:
        T.render(broken, True)
        refused.append(False)
    except ValueError:
        refused.append(True)
ok('a page with a part missing, or both variants of a part, is refused (never a guess)', refused == [True, True], refused)

tmp = tempfile.mkdtemp()
fake = os.path.join(tmp, 'hosts.html')
io.open(fake, 'w', encoding='utf-8', newline='').write(ON)
real_page, real_flag = T.PAGE, T.PRICE_SHOWN
try:
    T.PAGE, T.PRICE_SHOWN = fake, False
    rc_check = T.main(['x', '--check'])
    after_check = io.open(fake, encoding='utf-8').read()
    rc_bad = T.main(['x', '--now'])
    after_bad = io.open(fake, encoding='utf-8').read()
    rc_apply = T.main(['x', '--apply'])
    after_apply = io.open(fake, encoding='utf-8').read()
    rc_again = T.main(['x', '--check'])
finally:
    T.PAGE, T.PRICE_SHOWN = real_page, real_flag
ok('--check on a page that does not match says so (exit 1) and writes nothing; an unknown word is exit 2 and writes nothing',
   rc_check == 1 and after_check == ON and rc_bad == 2 and after_bad == ON, (rc_check, rc_bad))
ok('--apply writes the chosen variant (exit 0) and --check then passes', rc_apply == 0 and after_apply == OFF and rc_again == 0, (rc_apply, rc_again))
ok('--apply leaves no half-written file beside the page', sorted(os.listdir(tmp)) == ['hosts.html'], os.listdir(tmp))

print('\n%d of %d checks passed' % (passed, passed + failed))
sys.exit(1 if failed else 0)
