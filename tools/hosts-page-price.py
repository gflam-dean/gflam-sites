#!/usr/bin/env python3
"""THE HOST PRICE ON THE PUBLIC /hosts PAGE: SHOWN OR NOT, ONE SWITCH (3 Dec 2026, Tue 8 /hosts go-live).

/hosts goes public (indexed, in the sitemap, linked from the footer and /help). Showing the host price on a public page
needs a yes from the owner first. Until that yes, the page carries NO figure at all: not in the words, not in the meta
description, not in a comment, not in the source. A price hidden with CSS or script would still be in the source a
search engine reads, so the switch is here, and the page file is written from it.

THE SWITCH: PRICE_SHOWN below. To change it:
    1. set PRICE_SHOWN = True (or False) on the line below;
    2. python3 tools/hosts-page-price.py --apply      (writes venueplay/hosts.html: two places, nothing else);
    3. run tools/hosts-page-price.test.py and tools/test-host-recruit-page.js (jsc): both read PRICE_SHOWN from this
       file, so a flipped switch without step 2 is red, and so is a page with a figure while it is False.

    python3 tools/hosts-page-price.py            same as --check
    python3 tools/hosts-page-price.py --check    exit 0 when hosts.html holds the variant PRICE_SHOWN names, 1 when not
    python3 tools/hosts-page-price.py --apply    write that variant into hosts.html (only the two parts below change)

THE FIGURE IS NEVER TYPED HERE (4 Dec 2026, owner's answer: show the price, the same figure as billing). It is read
from the billing Worker, venueplay-backend/worker/venueplay-api-FULL.js: VPH_TEAM_RATE_CENTS (what a host is billed for
one team for one month) and VPH_BILL_TIMING (must be 'advance': the page says "billed a month ahead"). The dollar
figure and the "about N cents a team a week" figure are worked out from that one number. If the Worker's rate changes,
--check goes red until --apply rewrites the page, and the tests compare the page with the Worker, never with a copy.

BUSY NIGHTS (8 Dec 2026, Dean 7 Dec: "billed to the host"): players over the host's team count at a venue go on the
host's next bill at the game Worker's extra-player rate, only after the host OKs it on the screen before the game
(venueplay-backend/worker/venueplay-game.js: OVERAGE_RATE_DOLLARS, vphBusyNightPayer, vphBusyNightCharge). That figure
is read from the game Worker too (busy_rate below), never typed here.
"""
import sys as _sys_help  # Jobs row 307: --help / -h prints the usage and stops before anything runs
if __name__ == '__main__' and {'-h', '--help'} & set(_sys_help.argv[1:]):
    print(__doc__ or 'no usage written: read the top of ' + _sys_help.argv[0]); _sys_help.exit(0)
import io, math, os, re, sys

PRICE_SHOWN = True

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = os.path.join(ROOT, 'venueplay', 'hosts.html')
WORKER = os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js')
GAME_WORKER = os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-game.js')


def billing_rate(src=None):
    """(rate in cents, bill timing) read from the billing Worker source. Refuses (ValueError) unless each constant is
    declared exactly once as a plain literal and the timing is 'advance' (the only timing the page's words are true for)."""
    if src is None:
        src = io.open(WORKER, encoding='utf-8').read()
    r = re.findall(r'^const VPH_TEAM_RATE_CENTS = (\d+);', src, re.M)
    t = re.findall(r"^const VPH_BILL_TIMING = '([a-z]+)';", src, re.M)
    if len(r) != 1 or len(t) != 1:
        raise ValueError('billing Worker: found %d VPH_TEAM_RATE_CENTS and %d VPH_BILL_TIMING lines (want one each)' % (len(r), len(t)))
    cents = int(r[0])
    if cents <= 0:
        raise ValueError('billing Worker: VPH_TEAM_RATE_CENTS is %d' % cents)
    if t[0] != 'advance':
        raise ValueError("billing Worker: VPH_BILL_TIMING is '%s', the page says billed a month ahead" % t[0])
    return cents, t[0]


def busy_rate(src=None):
    """The extra-player rate in whole dollars, read from the game Worker (OVERAGE_RATE_DOLLARS, the rate
    vphBusyNightCharge puts on the host's bill). Refuses (ValueError) unless declared exactly once as a plain whole number."""
    if src is None:
        src = io.open(GAME_WORKER, encoding='utf-8').read()
    r = re.findall(r'^const OVERAGE_RATE_DOLLARS = (\d+);', src, re.M)
    if len(r) != 1 or int(r[0]) <= 0:
        raise ValueError('game Worker: found %d plain OVERAGE_RATE_DOLLARS lines (want one, above 0)' % len(r))
    return int(r[0])


def dollars(cents):
    """250 -> '$2.50', 300 -> '$3' (whole dollars without cents, as the venue pages write $3)."""
    return '$%d' % (cents // 100) if cents % 100 == 0 else '$%d.%02d' % (cents // 100, cents % 100)


def week_cents(cents):
    """The whole cents a week the monthly rate is ABOUT (4 Dec 2026, main 1113: "about 58 cents", Dean's 10 Nov sum
    $2.50 / 4.33 weeks). A month is 12/52 of a year in weeks: 250 x 12 / 52 = 57.69 -> 58.
    ROUNDING RULE (pinned by the test): to the nearest whole cent, a half rounds up. Refuses (ValueError) when the
    figure would not honestly round to the words: within 0.1 c of a half cent (a coin toss between two figures), or a
    dollar or more a week (the words say cents)."""
    w = cents * 12 / 52.0
    if abs((w - math.floor(w)) - 0.5) < 0.1:
        raise ValueError('host rate %d cents is %.3f cents a week: too close to a half cent to say "about N cents"' % (cents, w))
    n = int(math.floor(w + 0.5))
    if n >= 100:
        raise ValueError('host rate %d cents is %d cents a week: the words say cents, not dollars' % (cents, n))
    return n


def parts(cents, busy=None):
    """{part: (the words with the price, the words without it)} for a rate in cents and a busy-night rate in dollars
    (default: the game Worker's)."""
    d, w = dollars(cents), week_cents(cents)
    b = dollars(100 * (busy if busy is not None else BUSY_DOLLARS))
    return {
        'description': (DESC_HEAD + ', %s a team a month.">' % d,
                        DESC_HEAD + ', one monthly price for each team.">'),
        'cost': ('<p class="cost">%s a team a month, billed a month ahead, with trivia and musical bingo both included. '
                 'That\'s about %d cents a team a week. Your bill follows the team count you set at each venue. On a busy '
                 'night, players over your team count are %s each, and you OK that on screen first. The venue '
                 'pays nothing for your nights. A small venue set to 10 teams is 10 x %s = %s a month.</p>' % (d, w, b, d, dollars(10 * cents)),
                 '<p class="cost">One monthly price for each team, with trivia and musical bingo both included. Your bill follows the team '
                 'count you set at each venue, and the venue pays nothing for your nights. On a busy night, players over your team '
                 'count go on your bill, and you OK that on screen first. We\'ll take you through the price when we set '
                 'up your venues.</p>'),
    }

DESC_HEAD = ('<meta name="description" content="For trivia hosts: you bring the questions and the room, venueplay puts it on the TV, '
             'teams answer on their phones and the scores are done for you. Trivia and musical bingo for hosts')
# Each part: (the words with the price, the words without it). Both are whole lines of the page, so a swap is exact.
# Built from the billing Worker's rate when this file loads: a Worker that cannot be read is a refusal, never a guess.
RATE_CENTS, BILL_TIMING = billing_rate()
BUSY_DOLLARS = busy_rate()
PARTS = parts(RATE_CENTS)


def variant(shown):
    """{part: the words that part must have} for PRICE_SHOWN = shown."""
    return {k: (v[0] if shown else v[1]) for k, v in PARTS.items()}


def render(html, shown):
    """The page with every part set to the chosen variant. Refuses (ValueError) unless each part is on the page exactly
    once, in one variant or the other: a page edited by hand around these lines is a person's job, never a guess."""
    out = html
    for k, (yes, no) in PARTS.items():
        n_yes, n_no = out.count(yes), out.count(no)
        if n_yes + n_no != 1:
            raise ValueError('%s: found %d priced and %d unpriced copies (want exactly one of the two)' % (k, n_yes, n_no))
        want = yes if shown else no
        out = out.replace(no if shown else yes, want)
    return out


def main(argv):
    args = argv[1:] or ['--check']
    if args not in (['--check'], ['--apply']):
        print('usage: python3 tools/hosts-page-price.py [--check | --apply]')
        return 2
    html = io.open(PAGE, encoding='utf-8').read()
    try:
        want = render(html, PRICE_SHOWN)
    except ValueError as e:
        print('REFUSED: ' + str(e))
        return 3
    if args == ['--check']:
        good = want == html
        print('hosts.html %s PRICE_SHOWN = %s' % ('matches' if good else 'does NOT match (run --apply)', PRICE_SHOWN))
        return 0 if good else 1
    if want == html:
        print('nothing to change: hosts.html already matches PRICE_SHOWN = %s' % PRICE_SHOWN)
        return 0
    tmp = PAGE + '.writing'
    with io.open(tmp, 'w', encoding='utf-8', newline='') as f:
        f.write(want)
    os.replace(tmp, PAGE)
    print('written: hosts.html now matches PRICE_SHOWN = %s' % PRICE_SHOWN)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
