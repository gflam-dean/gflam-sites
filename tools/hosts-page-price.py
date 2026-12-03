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

The figure itself ($2.50 a team a month, under 60 cents a team a week) is the settled host price, the same as the host
emails and the billing Worker's VPH_TEAM_RATE_CENTS = 250. Change it only with them.
"""
import io, os, sys

PRICE_SHOWN = False

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = os.path.join(ROOT, 'venueplay', 'hosts.html')

DESC_HEAD = ('<meta name="description" content="For trivia hosts: you bring the questions and the room, venueplay puts it on the TV, '
             'teams answer on their phones and the scores are done for you. Trivia and musical bingo for hosts')
# Each part: (the words with the price, the words without it). Both are whole lines of the page, so a swap is exact.
PARTS = {
    'description': (DESC_HEAD + ', $2.50 a team a month.">',
                    DESC_HEAD + ', one monthly price for each team.">'),
    'cost': ('<p class="cost">$2.50 a team a month, with trivia and musical bingo both included. That\'s under 60 cents a team a week. '
             'Your bill follows the team count you set at each venue. The venue pays nothing for your nights.</p>',
             '<p class="cost">One monthly price for each team, with trivia and musical bingo both included. Your bill follows the team '
             'count you set at each venue, and the venue pays nothing for your nights. We\'ll take you through the price when we set '
             'up your venues.</p>'),
}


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
