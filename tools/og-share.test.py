#!/usr/bin/env python3
"""THE SHARE CARD ON EVERY PUBLIC venueplay PAGE (Jobs row 169 follow-up, 7 Dec 2026).

The 7 Dec logo sweep found public pages with no og:image, so a link pasted into Facebook, Messenger,
iMessage or LinkedIn showed a bare grey box: host-signup, the four leave-behinds, play, quick, look,
signage, training and tv (and /nsw had no og:url). This holds every public page to the same card:

  - og:title, og:description, og:type, og:url, og:image (+ width/height), twitter:card
    summary_large_image and twitter:image, once each
  - og:url is https://venueplay.com.au/<the page's own path> (and the canonical, where there is one)
  - og:image is an approved share picture that is on disk, at the size the page declares
    (venueplay-share.png, 1200 x 630; /christmas keeps its own placemat preview)
  - the words: venueplay lowercase, no em or en dash, no phone number, no dev link, and no price
    the page does not state itself
  - every page in the sitemap is in the list, every top-level page is either in the list or
    named as not shared (so a new page needs a decision), and no page under /app/ carries a card
    (those need a sign-in)
The readers run on a made-up page first, so a parser gone blind is red, not a green nothing.
Reads files only (no browser, no network).

  python3 tools/og-share.test.py
"""
import glob, io, json, os, re, struct, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = os.path.join(ROOT, 'venueplay')
BASE = 'https://venueplay.com.au/'
fails = ran = 0

# Public pages that carry a share card, by file name (index = the home page).
PUBLIC = ['index', 'play', 'help', 'hosts', 'live-here-now', 'terms', 'privacy', 'trivia-themes',
          'christmas-trivia', 'music-trivia', 'sports-trivia', '80s-90s-trivia', 'aussie-trivia',
          'christmas', 'function-nights', 'see-a-night', 'nsw', 'host-signup', 'leave-behind',
          'leave-behind-club', 'leave-behind-pub', 'leave-behind-rsl', 'quick', 'look', 'signage',
          'training', 'tv']
# Top-level pages that are never shared, and why.
NOT_SHARED = {
    '404': 'the not-found page',
    'add-card': 'a card form reached from an email link',
    'c': 'a short-link bounce page',
    's': 'a short-link bounce page',
    'go-venue': 'a sign-in bounce page',
    'kids': 'the kids trivia page: noindex and linked from nowhere until Dean says (row 215)',
    'screen-check': 'a TV set-up check, noindex',
    'unsubscribe': 'one person\'s unsubscribe link',
    'not-our-host': 'one venue\'s "this is not our host" link from an email, noindex',
}
# Approved share pictures: published URL -> file on disk (no new artwork).
APPROVED = {
    BASE + 'logos/venueplay-share.png?v=20261104': 'logos/venueplay-share.png',
    BASE + 'downloads/venueplay-christmas-placemat-preview.jpg': 'downloads/venueplay-christmas-placemat-preview.jpg',
}
MAIN_IMG = BASE + 'logos/venueplay-share.png?v=20261104'


def check(name, ok, saw=None):
    global fails, ran
    ran += 1
    print(('  ok   ' if ok else '  FAIL ') + name + ('' if ok or saw is None else '   saw: ' + json.dumps(saw, default=str)[:300]))
    if not ok:
        fails += 1


def read(path):
    with io.open(path, encoding='utf-8', errors='replace') as f:
        return f.read()


def metas(s):
    """{key: [values]} for every <meta property=og:..> and <meta name=twitter:..> in the head."""
    head = s.split('</head>', 1)[0]
    out = {}
    for m in re.finditer(r'<meta\s+(?:property|name)="((?:og|twitter):[a-z_:]+)"\s+content="([^"]*)"\s*/?>', head):
        out.setdefault(m.group(1), []).append(m.group(2))
    return out


def canonical(s):
    m = re.search(r'<link rel="canonical" href="([^"]*)"', s)
    return m.group(1) if m else None


def image_size(path):
    with open(path, 'rb') as f:
        b = f.read()
    if b[:8] == b'\x89PNG\r\n\x1a\n':
        return struct.unpack('>II', b[16:24])
    if b[:2] == b'\xff\xd8':
        i = 2
        while i < len(b) - 9:
            if b[i] != 0xFF:
                i += 1
                continue
            mk = b[i + 1]
            if mk in (0xC0, 0xC1, 0xC2):
                h, w = struct.unpack('>HH', b[i + 5:i + 9])
                return (w, h)
            i += 2 + struct.unpack('>H', b[i + 2:i + 4])[0]
    return None


def word_faults(text, page_body):
    """What is wrong with og:title/og:description words, as a list of short reasons."""
    bad = []
    for m in re.finditer(r'venueplay', text, re.I):
        if m.group(0) != 'venueplay':
            bad.append('capital ' + m.group(0))
    if re.search(u'[—–]|&mdash;|&ndash;|&#821[12];', text):
        bad.append('em or en dash')
    if re.search(r'(?:\+?61|\b0)[\s\d]{8,}\d', text) or re.search(r'\b\d{2}\s?\d{4}\s?\d{4}\b', text):
        bad.append('phone number')
    if re.search(r'\.dev\b|workers\.dev|pages\.dev', text):
        bad.append('dev link')
    for p in re.findall(r'\$\d[\d.,]*', text):
        if page_body.count(p) == 0:
            bad.append('price not on the page ' + p)
    return bad


def card_faults(rel_name, s):
    """Every fault in one page's share card, as a list of short reasons."""
    want_url = BASE if rel_name == 'index' else BASE + rel_name
    m = metas(s)
    bad = []
    for k in ('og:title', 'og:description', 'og:type', 'og:url', 'og:image', 'og:image:width',
              'og:image:height', 'twitter:card', 'twitter:image'):
        v = m.get(k, [])
        if len(v) != 1 or not v[0].strip():
            bad.append('%s x%d' % (k, len(v)))
    if bad:
        return bad
    if m['og:url'][0] != want_url:
        bad.append('og:url ' + m['og:url'][0])
    c = canonical(s)
    if c and c != want_url:
        bad.append('canonical ' + c)
    img = m['og:image'][0]
    if img not in APPROVED:
        bad.append('og:image not approved ' + img)
    elif rel_name != 'christmas' and img != MAIN_IMG:
        bad.append('og:image is not the venueplay share picture')
    else:
        f = os.path.join(SITE, APPROVED[img])
        size = image_size(f) if os.path.isfile(f) else None
        if size != (int(m['og:image:width'][0] or 0), int(m['og:image:height'][0] or 0)):
            bad.append('declared %sx%s, file is %s' % (m['og:image:width'][0], m['og:image:height'][0], size))
        if img == MAIN_IMG and size != (1200, 630):
            bad.append('share picture is not 1200x630: %s' % (size,))
    if m['twitter:card'][0] != 'summary_large_image':
        bad.append('twitter:card ' + m['twitter:card'][0])
    if m['twitter:image'][0] != img:
        bad.append('twitter:image differs from og:image')
    body = re.sub(r'<meta\s+(?:property|name)="(?:og|twitter):[^>]*>', '', s)
    for k in ('og:title', 'og:description'):
        bad += ['%s: %s' % (k, w) for w in word_faults(m[k][0], body)]
    return bad


# ---- the readers on made-up pages first
print('The readers, on made-up pages')
GOOD = ('<html><head><title>x</title><link rel="canonical" href="https://venueplay.com.au/x">\n'
        '<meta property="og:title" content="Game nights on venueplay">\n'
        '<meta property="og:description" content="Trivia and musical bingo, $3 a team.">\n'
        '<meta property="og:type" content="website">\n<meta property="og:url" content="https://venueplay.com.au/x">\n'
        '<meta property="og:image" content="%s">\n<meta property="og:image:width" content="1200">\n'
        '<meta property="og:image:height" content="630">\n<meta name="twitter:card" content="summary_large_image">\n'
        '<meta name="twitter:image" content="%s">\n</head><body>only $3 a team</body></html>') % (MAIN_IMG, MAIN_IMG)
check('a complete card reads clean', card_faults('x', GOOD) == [], card_faults('x', GOOD))
for what, bad_page in (
        ('no og:image', re.sub(r'<meta property="og:image" [^>]*>\n', '', GOOD)),
        ('twitter:card summary', GOOD.replace('summary_large_image', 'summary')),
        ('og:url without the path', GOOD.replace('content="https://venueplay.com.au/x"', 'content="https://venueplay.com.au/"')),
        ('a different picture', GOOD.replace('venueplay-share.png?v=20261104', 'venueplay-new.png')),
        ('wrong declared width', GOOD.replace('content="1200"', 'content="1000"')),
        ('VenuePlay in the title', GOOD.replace('on venueplay', 'on VenuePlay')),
        ('an em dash in the description', GOOD.replace('bingo,', u'bingo —')),
        ('a phone number', GOOD.replace('$3 a team.', 'call 07 5228 3667.')),
        ('a price the page does not state', GOOD.replace('only $3 a team', 'a team'))):
    check('a made-up page with %s is caught' % what, card_faults('x', bad_page) != [])

# ---- the real pages
print('\nPublic venueplay pages')
sitemap = re.findall(r'<loc>https://venueplay\.com\.au/([^<]*)</loc>', read(os.path.join(SITE, 'sitemap.xml')))
in_map = ['index' if p == '' else p.rstrip('/') for p in sitemap]
check('the sitemap was read (%d pages)' % len(in_map), len(in_map) >= 10, in_map)
check('every sitemap page is in the share-card list', [p for p in in_map if p not in PUBLIC] == [],
      [p for p in in_map if p not in PUBLIC])
tops = sorted(os.path.basename(f)[:-5] for f in glob.glob(os.path.join(SITE, '*.html')))
check('every top-level page is in the list or named as not shared',
      [t for t in tops if t not in PUBLIC and t not in NOT_SHARED] == [],
      [t for t in tops if t not in PUBLIC and t not in NOT_SHARED])
for name in PUBLIC:
    f = os.path.join(SITE, name + '.html')
    if not os.path.isfile(f):
        check('%s.html is on disk' % name, False)
        continue
    faults = card_faults(name, read(f))
    check('/%s has a full share card' % ('' if name == 'index' else name), faults == [], faults)

print('\nSigned-in pages under /app/ carry no card')
app_cards = [os.path.relpath(f, SITE) for f in glob.glob(os.path.join(SITE, 'app', '**', '*.html'), recursive=True)
             if metas(read(f))]
check('no page under /app/ has og: or twitter: tags', app_cards == [], app_cards)

print('')
print(('%d FAILED, %d run' % (fails, ran)) if fails else ('ALL %d CHECKS PASSED' % ran))
sys.exit(1 if fails else 0)
