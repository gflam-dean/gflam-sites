#!/usr/bin/env python3
"""THE /hosts PRICE SWITCH, BOTH WAYS (3 Dec 2026). tools/hosts-page-price.py holds PRICE_SHOWN and the two variants of
the two priced parts of venueplay/hosts.html (the meta description and the What it costs line). This pins:
  - the page on disk is the variant PRICE_SHOWN names (a flipped switch with no --apply is red);
  - the NOT SHOWN variant has no figure anywhere in the source, comments and meta included;
  - "about N cents a team a week": N = rate x 12 / 52 to the nearest cent, refused near a half cent or at a dollar;
  - the SHOWN variant has the host price only, worked out from the billing Worker's VPH_TEAM_RATE_CENTS (read here from
    the Worker source, never typed), "billed a month ahead" only while VPH_BILL_TIMING is 'advance'; a new rate moves
    the page; no other file under venueplay/ carries the host price, and the home page keeps its own venue prices;
  - both variants keep the house rules (no em or en dash, no .dev, lowercase venueplay, no "free", never "a team on one
    phone counts as one": the monthly bill is the team count);
  - the switch is exact: either way round and back gives the same page, a page with a part missing or doubled is refused,
    --apply writes only into its own page and --check / an unknown word write nothing.
Reads files and writes only inside its own temp folder. Run from anywhere:  python3 tools/hosts-page-price.test.py
"""
import importlib.util, io, os, re, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('hosts_page_price', os.path.join(ROOT, 'tools', 'hosts-page-price.py'))
T = importlib.util.module_from_spec(spec)
try:
    spec.loader.exec_module(T)
except ValueError as e:
    # the tool refuses the billing Worker as it stands (arrears, a rate that is not a plain number, a rate that does not
    # round to "about N cents"): a FAIL line, never a traceback (review 4 Dec S5)
    print('  FAIL the price tool refuses the billing Worker, so the page price cannot be worked out   saw: %s' % (e,))
    print('\n0 of 1 checks passed')
    sys.exit(1)
PAGE = io.open(os.path.join(ROOT, 'venueplay', 'hosts.html'), encoding='utf-8').read()
WORKER = io.open(os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js'), encoding='utf-8').read()
GAME = io.open(os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-game.js'), encoding='utf-8').read()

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

print('3. Shown: the billing Worker\'s host rate, one figure only (never a typed copy)')
# The rate is read HERE from the Worker source with this suite's own pattern, not from the tool, so a tool that stops
# reading the Worker (or reads the wrong line) is red too.
W_RATE = re.findall(r'^const VPH_TEAM_RATE_CENTS = (\d+);', WORKER, re.M)
W_TIMING = re.findall(r"^const VPH_BILL_TIMING = '([a-z]+)';", WORKER, re.M)
ok('the billing Worker declares VPH_TEAM_RATE_CENTS once and VPH_BILL_TIMING once, as \'advance\'', len(W_RATE) == 1 and W_TIMING == ['advance'], (W_RATE, W_TIMING))
BILL_CENTS = int(W_RATE[0]) if len(W_RATE) == 1 else -1
BILL_FIG = ('$%d' % (BILL_CENTS // 100)) if BILL_CENTS % 100 == 0 else ('$%d.%02d' % (BILL_CENTS // 100, BILL_CENTS % 100))
WEEK = BILL_CENTS * 12 / 52.0
ok('the tool\'s rate is the Worker\'s rate (%s cents) and its timing is advance' % BILL_CENTS, T.RATE_CENTS == BILL_CENTS and T.BILL_TIMING == 'advance', (T.RATE_CENTS, T.BILL_TIMING))
ok('the tool carries no typed figure: no dollar amount and no 250 outside its comments and docstring',
   not re.search(r'\$\d|\b250\b|2\.50', re.sub(r'"""[\s\S]*?"""|#[^\n]*', '', io.open(T.__file__, encoding='utf-8').read())))
# Busy nights (8 Dec 2026, Dean 7 Dec "billed to the host"): the game Worker's extra-player rate, read here with this
# suite's own pattern (OVERAGE_RATE_DOLLARS, the rate vphBusyNightCharge puts on the host's bill).
G_BUSY = re.findall(r'^const OVERAGE_RATE_DOLLARS = (\d+);', GAME, re.M)
BUSY_FIG = ('$%d' % int(G_BUSY[0])) if len(G_BUSY) == 1 else '$?'
ok('the game Worker declares OVERAGE_RATE_DOLLARS once, and the tool\'s busy-night rate is it (%s)' % BUSY_FIG, len(G_BUSY) == 1 and T.BUSY_DOLLARS == int(G_BUSY[0]), (G_BUSY, T.BUSY_DOLLARS))
figs = re.findall(r'\$\s?[\d.,]+[^.<"$]*', no_svg(ON))
# Dean, 13 Dec 2026: the worked price, 10 teams, worked out here from the Worker's rate (10 x rate = total a month).
EX_CENTS = 10 * BILL_CENTS
EX_TOTAL = ('$%d' % (EX_CENTS // 100)) if EX_CENTS % 100 == 0 else ('$%d.%02d' % (EX_CENTS // 100, EX_CENTS % 100))
ok('every dollar figure is "%s a team a month" (the Worker\'s rate, description and cost line), the busy-night "%s each" (once), or the 10-team example "10 x %s = %s a month" (once)' % (BILL_FIG, BUSY_FIG, BILL_FIG, EX_TOTAL),
   len(figs) == 5 and sum(f.startswith(BILL_FIG + ' a team a month') for f in figs) == 2
   and [f for f in figs if not f.startswith(BILL_FIG + ' a team a month')] == [BUSY_FIG + ' each, and you OK that on screen first', BILL_FIG + ' = ', EX_TOTAL + ' a month'], figs)
cents = re.findall(r'about (\d+) cents a team a week', no_svg(ON))
ok('the only cents figure is "about N cents a team a week", once, and N is the true weekly figure (%.2f = rate x 12 / 52) to the nearest cent' % WEEK,
   len(re.findall(r'\bcents?\b', no_svg(ON))) == 1 and len(cents) == 1 and abs(int(cents[0]) - WEEK) < 0.4 and int(cents[0]) == int(WEEK + 0.5), cents)
ok('the cost line says billed a month ahead (the Worker bills in advance)', 'a team a month, billed a month ahead, with' in T.PARTS['cost'][0])
ok('the shown cost line is exactly the agreed words with the Worker\'s figure', T.PARTS['cost'][0] == (
   '<p class="cost">%s a team a month, billed a month ahead, with trivia and musical bingo both included. That\'s about %s cents a team a week. '
   'Your bill follows the team count you set at each venue. On a busy night, players over your team count are %s each, and you OK that '
   'on screen first. The venue pays nothing for your nights. A small venue set to 10 teams is 10 x %s = %s a month.</p>' % (BILL_FIG, cents[0] if cents else '?', BUSY_FIG, BILL_FIG, EX_TOTAL)), T.PARTS['cost'][0])
ok('a different busy-night rate moves the cost line ($3 each), and the not-shown line names no figure but says busy nights go on the bill',
   '$3 each, and you OK that on screen first' in T.parts(BILL_CENTS, 3)['cost'][0]
   and 'On a busy night, players over your team count go on your bill, and you OK that on screen first.' in T.PARTS['cost'][1])
if T.PRICE_SHOWN:
    ok('PRICE_SHOWN is True and the page on disk carries the Worker\'s figure in the cost line and the description',
       ('<p class="cost">%s a team a month, billed a month ahead,' % BILL_FIG) in PAGE and ('Trivia and musical bingo for hosts, %s a team a month.">' % BILL_FIG) in PAGE)

print('3b. A different billing rate moves the page figure (the page can never keep an old price)')
for c, fig, wk in ((300, '$3', 69), (270, '$2.70', 62), (199, '$1.99', 46), (260, '$2.60', 60)):
    alt = T.parts(c)['cost'][0]
    ok('rate %d cents: the cost line reads %s a team a month and about %d cents a week' % (c, fig, wk), alt.startswith('<p class="cost">%s a team a month,' % fig) and ('about %d cents a team a week' % wk) in alt, alt)
print('3a. The rounding rule (main 1113: 250 / 4.33 weeks = 57.7 -> about 58)')
ok('nearest whole cent: 250 -> 58 (57.69), 251 -> 58 (57.92), 247 -> 57 (57.00), 248 -> 57 (57.23)',
   [T.week_cents(c) for c in (250, 251, 247, 248)] == [58, 58, 57, 57], [T.week_cents(c) for c in (250, 251, 247, 248)])
ref = []
for c in (249, 245, 434, 500):   # 57.46 and 56.54: a coin toss between two figures; 100.15 and 115.4: not cents any more
    try:
        T.week_cents(c)
        ref.append(False)
    except ValueError:
        ref.append(True)
ok('refused when the figure would not round honestly to the words: within 0.1 c of a half cent (249, 245) or a dollar or more a week (434, 500)', ref == [True] * 4, ref)
def said(c):
    try:
        return T.week_cents(c)
    except ValueError:
        return None
ok('every rate the tool accepts (100 to 500 cents tried) says a figure within 0.4 c of the truth and under 100',
   all(abs(said(c) - c * 12 / 52.0) < 0.4 and said(c) < 100 for c in range(100, 501) if said(c) is not None) and said(250) == 58)
fake_worker = WORKER.replace('const VPH_TEAM_RATE_CENTS = %d;' % BILL_CENTS, 'const VPH_TEAM_RATE_CENTS = %d;' % (BILL_CENTS + 10), 1)
ok('a Worker at a new rate makes the page on disk the WRONG variant (so --check is red until --apply)',
   T.render(PAGE, True) == PAGE and PAGE.replace(T.PARTS['cost'][0], T.parts(T.billing_rate(fake_worker)[0])['cost'][0]) != PAGE
   and T.PARTS['cost'][0] != T.parts(T.billing_rate(fake_worker)[0])['cost'][0])
refusals = []
for broken in (WORKER.replace("const VPH_BILL_TIMING = 'advance';", "const VPH_BILL_TIMING = 'arrears';", 1),
               WORKER.replace('const VPH_TEAM_RATE_CENTS = %d;' % BILL_CENTS, 'const VPH_TEAM_RATE_CENTS = RATE;', 1),
               WORKER + '\nconst VPH_TEAM_RATE_CENTS = 1;\n'):
    try:
        T.billing_rate(broken)
        refusals.append(False)
    except ValueError:
        refusals.append(True)
ok('the tool refuses a Worker billing in arrears, a rate that is not a plain number, and a rate declared twice', refusals == [True, True, True], refusals)

print('3c. The host price is on /hosts only (every other public page keeps its own prices)')
# venueplay/app/ is the signed-in area: HQ's host cards and the host's own page show the bill from the Worker's
# rate_cents answer, which is where a host's price belongs once they are in. Everything else is public.
SITE = os.path.join(ROOT, 'venueplay')
pages = []
for base, dirs, files in os.walk(SITE):
    dirs[:] = [d for d in dirs if not d.startswith('.') and d != 'node_modules' and not (base == SITE and d == 'app')]
    pages += [os.path.join(base, f) for f in files if f.endswith(('.html', '.js', '.txt', '.xml', '.json'))]
host_price = re.compile(r'a team a (?:month|week)|%s a team|cents a team' % re.escape(BILL_FIG))
elsewhere = sorted(os.path.relpath(f, SITE) for f in pages if os.path.basename(f) != 'hosts.html' and host_price.search(io.open(f, encoding='utf-8', errors='replace').read()))
ok('no other public file under venueplay/ (app/ is signed-in) carries the host price words ("%s a team", "a team a month", "a team a week", "cents a team")' % BILL_FIG, elsewhere == [], elsewhere)
HOME = io.open(os.path.join(SITE, 'index.html'), encoding='utf-8').read()
HOME_WORDS = re.sub(r'<!--[\s\S]*?-->', '', no_svg(HOME))
ok('the home page keeps the venue price ($3 a player) and carries no host price: no "a team a", no "%s a team"' % BILL_FIG,
   '$3 per player' in HOME_WORDS and not re.search(r'a team a (?:month|week)|%s a team|cents a team' % re.escape(BILL_FIG), HOME_WORDS))

print('4. House rules, both ways')
for name, t in (('not shown', OFF), ('shown', ON)):
    words = shown_text(t)
    ok('%s: no em or en dash, no .dev address' % name, not re.search(u'[—–]|&mdash;|&ndash;', t) and not re.search(r'\.dev\b', t))
    # "free" only in the one first-month sentence (Dean, 13 Dec 2026: hosts get one month free, the same as a venue).
    FREE_LINE = "Your first month is free, the same as a venue's."
    ok('%s: lowercase venueplay in the words people read, no "free" but the first-month line, never "a team on one phone counts as one"' % name,
       not re.search(r'VenuePlay|Venueplay|VENUEPLAY', words) and not re.search(r'\bfree\b', words.replace(FREE_LINE, ''), re.I) and not re.search(r'one phone counts|per phone', words, re.I))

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
