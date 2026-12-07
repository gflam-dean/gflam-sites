#!/usr/bin/env python3
"""THE KIDS ACTIVITY SHEET AND ITS QR CODE (job list row 215, 5 Dec 2026).

venueplay/kids.html is a free sheet of puzzles a family or a venue prints on A4. The QR code on the
paper (venueplay/downloads/venueplay-kids-qr.svg, made by tools/make-kids-qr.py) opens the same page
on a parent's phone, where the quiz answers sit behind a tap. Children use it, so the page must
collect nothing. This reads the files only (no browser, no network) and turns red when:

  1. the QR: the squares drawn in the SVG, read back out and decoded, are not exactly
     https://venueplay.com.au/kids (decoded by OpenCV when it is installed, else compared square by
     square with a fresh python qrcode of the address at the SVG's own version, trying every error level
     and mask, so another qrcode release choosing another mask still reads green; neither installed is a
     FAIL, never a pass);
     the quiet zone is not white; the page does not show that file and type the address under it
  2. children's privacy: any script at all, any form or input box, the analytics or ad pixel files,
     Google Fonts, a request to any other site, a cookie or storage call, a prize word; the page is
     not noindex, is in the sitemap, or is linked from any other page before Dean says
  3. house rules: an em or en dash, a capital VenuePlay, a price, a phone number, a .dev link,
     any game but trivia named on a kids page (no bingo word), a grown-up note over 30 words, more
     than one h1, a hard-coded year
  4. the puzzles: every word search word is in the grid exactly once and where the answer says,
     every jumble is a real jumble of its answer, every quiz answer is one of its own three choices,
     and no rude word hides in the grid in any of its 8 directions or in a jumble (review 5 Dec: ASS and
     SMUT were on two diagonals of the first grid, and nothing checked)
  5. paper: an A4 page rule; the answers, header and footer are hidden on paper; the QR block shows, on
     page 1 (it comes before the quiz), and page 2 starts at the word search (two pages, never three)
  6. links: every local link and picture is a file on the site

Run from the repo root:  python3 tools/kids-page.test.py   (about a second)
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = 'https://venueplay.com.au/kids'
PAGE = os.path.join(ROOT, 'venueplay', 'kids.html')
QR = os.path.join(ROOT, 'venueplay', 'downloads', 'venueplay-kids-qr.svg')

# Words a children's word search must never spell, in any direction (kept here only, on purpose).
RUDE = '''ass arse smut bum bums sex sexy poo poop poos wee fart farts damn hell crap piss shit shat fuck fuk
cunt dick cock tit tits boob boobs twat prick slut whore hoe hoes bitch bastard bloody bugger wank wanker pube
porn nude naked anal anus butt turd poof fag homo dyke spaz retard nazi kill die drug drugs weed beer booze
drunk gun guns rape pee puke vomit spew snot dumb stupid idiot hate suck sucks nob knob bong cum jizz kys perv
pervert dildo grog vape smoke'''.split()

fails = 0
ran = 0


def check(name, ok, saw=None):
    global fails, ran
    ran += 1
    if ok:
        print('  ok   ' + name)
    else:
        fails += 1
        print('  FAIL ' + name + ('   saw: %s' % str(saw)[:300] if saw is not None else ''))


def read(p):
    try:
        with open(p, encoding='utf-8') as fh:
            return fh.read()
    except Exception:
        return ''


def main():
    src = read(PAGE)
    svg = read(QR)
    check('the page and the QR file are in the repo', bool(src) and bool(svg), [bool(src), bool(svg)])
    head = src.split('<body', 1)[0]
    body = src.split('<body', 1)[1] if '<body' in src else ''
    style = ''.join(re.findall(r'<style>([\s\S]*?)</style>', src))
    text = re.sub(r'<[^>]+>', ' ', re.sub(r'<!--[\s\S]*?-->', ' ', re.sub(r'<style>[\s\S]*?</style>', ' ', body)))
    text = re.sub(r'\s+', ' ', text.replace('&nbsp;', ' '))
    nocomment = re.sub(r'<!--[\s\S]*?-->', ' ', src)

    print('\n== 1. the QR code ==')
    m = re.search(r'viewBox="0 0 (\d+) (\d+)"', svg)
    size = int(m.group(1)) if m and m.group(1) == m.group(2) else 0
    n = int((re.search(r'data-modules="(\d+)"', svg) or [0, 0])[1])
    quiet = (size - n) // 2 if size and n else 0
    sq = [(int(x), int(y)) for x, y in re.findall(r'M(\d+) (\d+)h1v1h-1z', svg)]
    paths = re.findall(r'<path[^>]*\sd="([^"]*)"', svg)
    leftover = re.sub(r'M\d+ \d+h1v1h-1z', '', ''.join(paths))
    check('the SVG is square, says its module count, and is drawn only as 1x1 black squares on one white square',
          size > 0 and n >= 21 and len(sq) > 100 and not leftover and len(paths) == 1
          and '<rect width="%d" height="%d" fill="#FFFFFF"/>' % (size, size) in svg and 'fill="#000000"' in svg,
          [size, n, len(sq), leftover[:40], len(paths)])
    check('the quiet zone is at least 4 modules of white on every side',
          quiet >= 4 and all(quiet <= x < quiet + n and quiet <= y < quiet + n for x, y in sq), [quiet, size, n])
    grid = [[False] * n for _ in range(n)]
    for x, y in sq:
        if quiet <= x < quiet + n and quiet <= y < quiet + n:
            grid[y - quiet][x - quiet] = True
    finder = all(grid[r][c] == (r in (0, 6) or c in (0, 6) or (2 <= r <= 4 and 2 <= c <= 4))
                 for r in range(7) for c in range(7)) if n >= 21 else False
    check('the top left finder square is where a phone camera looks for it', finder)
    decoded, how = None, ''
    try:
        import numpy as np
        import cv2
        scale = 10
        img = np.full((size * scale, size * scale), 255, dtype=np.uint8)
        for x, y in sq:
            img[y * scale:(y + 1) * scale, x * scale:(x + 1) * scale] = 0
        decoded = cv2.QRCodeDetector().detectAndDecode(img)[0]
        how = 'decoded by OpenCV'
    except ImportError:
        try:
            import qrcode
            from qrcode import constants as qc
            decoded = 'squares differ'
            for level in (qc.ERROR_CORRECT_M, qc.ERROR_CORRECT_L, qc.ERROR_CORRECT_Q, qc.ERROR_CORRECT_H):
                for mask in range(8):
                    q = qrcode.QRCode(version=(n - 17) // 4, error_correction=level, mask_pattern=mask, border=0, box_size=1)
                    q.add_data(URL)
                    try:
                        q.make(fit=False)
                    except Exception:
                        break         # the address does not fit this version at this level
                    if [[bool(v) for v in row] for row in q.get_matrix()] == grid:
                        decoded = URL
            how = 'compared with a fresh python qrcode, every level and mask'
        except ImportError:
            decoded, how = None, 'no QR decoder here: pip install opencv-python-headless (or qrcode)'
    check('the squares in the SVG read as exactly %s (%s)' % (URL, how.split(':')[0] or 'not read'), decoded == URL, [decoded, how])
    check('the SVG says the same address for a person reading it (data-url and title)',
          'data-url="%s"' % URL in svg and '<title>%s</title>' % URL in svg)
    check('the address is our own domain, never a .dev, workers.dev or pages.dev one', '.dev' not in svg and URL.startswith('https://venueplay.com.au/'))
    check('the page shows that QR file on the printed sheet, with the address typed out under it',
          re.search(r'<div class="scan">\s*<img src="/downloads/venueplay-kids-qr\.svg"', src) is not None
          and 'venueplay.com.au/kids</p>' in src and 'Scan for the answers' in src)
    check('the canonical address is the one in the QR', '<link rel="canonical" href="%s">' % URL in head)

    print('\n== 2. children\'s privacy: the page collects nothing ==')
    check('no script of any kind (inline or file)', '<script' not in nocomment.lower(), re.findall(r'<script[^>]*>', nocomment)[:3])
    check('no form, input box, text box, list box or button', not re.search(r'<(form|input|textarea|select|button)\b', nocomment, re.I),
          re.findall(r'<(?:form|input|textarea|select|button)\b[^>]*>', nocomment, re.I)[:3])
    check('neither the analytics file nor the ad pixel file is loaded', 'vp-analytics' not in nocomment and 'vp-pixel' not in nocomment)
    check('no Google Fonts or any font file from another site', 'fonts.googleapis' not in nocomment and 'fonts.gstatic' not in nocomment and '@import' not in style)
    remote = [u for u in re.findall(r'(?:src|href|srcset|action|data)\s*=\s*"([^"]*)"', nocomment) if re.match(r'(https?:)?//', u)]
    remote += re.findall(r'url\(\s*["\']?((?:https?:)?//[^)"\']+)', style)
    check('nothing is fetched from another site (the only full address is our own canonical link)',
          remote == [URL], remote)
    check('no cookie or browser storage is written', not re.search(r'cookie|localStorage|sessionStorage|indexedDB', nocomment, re.I))
    check('no prize, winning, entry, sign up, email or phone word for a child', not re.search(r'\b(prizes?|win|wins|winner|winning|enter|entry|sign ?up|email|mobile)\b', text, re.I),
          re.findall(r'\b(?:prizes?|win|wins|winner|winning|enter|entry|sign ?up|email|mobile)\b', text, re.I)[:4])
    check('the page is noindex', '<meta name="robots" content="noindex">' in head)
    check('the page is not in sitemap.xml', '/kids<' not in read(os.path.join(ROOT, 'venueplay', 'sitemap.xml')) and '/kids.html<' not in read(os.path.join(ROOT, 'venueplay', 'sitemap.xml')))
    linkers = []
    for d, _, fs in os.walk(os.path.join(ROOT, 'venueplay')):
        for f in fs:
            p = os.path.join(d, f)
            if not f.endswith(('.html', '.js', '.json', '.txt', '.xml')) or p == PAGE:
                continue
            if re.search(r'''(["'(]|venueplay\.com\.au)/kids(\.html)?(["'#?)]|\s|$)''', read(p)):
                linkers.append(os.path.relpath(p, ROOT))
    check('NOT LINKED: no other page or file on the site points at /kids until Dean says', not linkers, linkers[:4])
    check('no rule in _redirects sends /kids anywhere else', not re.search(r'^/kids\S*\s', read(os.path.join(ROOT, 'venueplay', '_redirects')), re.M))

    print('\n== 3. house rules ==')
    allwords = text + ' ' + ' '.join(re.findall(r'<(?:title|meta)[^>]*>[^<]*', head))
    check('no em or en dash anywhere in the file', not re.search(u'[–—]|&mdash;|&ndash;|&#821[12];', src))
    check('venueplay is lowercase in every word a person reads', 'VenuePlay' not in allwords and 'Venueplay' not in allwords and 'VENUEPLAY' not in allwords)
    check('no price (a dollar sign, its entity, AUD, or "cents")', not re.search(r'\$|&#0*36;?|&#x0*24;?|&dollar;|\bAUD\b|\bcents?\b|\d+c\b', src, re.I),
          re.findall(r'\$\S*|&#0*36;?|&#x0*24;?|\bAUD\b|\bcents?\b', src)[:3])
    check('no phone number on this public page', not re.search(r'\b0\d[\d ]{7,}\d\b|\btel:', src))
    check('no .dev link', '.dev' not in src)
    note = re.search(r'<p class="grown">([\s\S]*?)</p>', src)
    nt = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', note.group(1))).strip() if note else ''
    words = len(nt.split())
    check('the grown-up note is 30 words or fewer (%d)' % words, 0 < words <= 30, nt)
    games = re.findall(r'musical bingo|bingo|trivia|raffles?|members draws?|punters reckon|jag the joker', allwords, re.I)
    check('the only game a kids page names is trivia (no bingo, raffle or draw word for children)',
          [g.lower() for g in games] == ['trivia'], games)
    check('the note links grown-ups to the home page, and is the only link in the page body', note is not None and re.findall(r'href="([^"]*)"', note.group(1)) == ['/']
          and re.findall(r'<a [^>]*href="([^"]*)"', src.split('<main', 1)[-1].split('</main>')[0]) == ['/'],
          re.findall(r'<a [^>]*href="([^"]*)"', src.split('<main', 1)[-1].split('</main>')[0]))
    check('one h1, a title and a description', len(re.findall(r'<h1\b', src)) == 1 and '<title>' in head and '<meta name="description" content="' in head)
    check('no hard-coded year that goes stale (the footer has no year and no script to fill one)', not re.search(r'\b20[2-3]\d\b', text))
    idx_icons = sorted(re.findall(r'<link rel="(?:icon|apple-touch-icon)"[^>]*>', re.sub(r'<!--.*?-->', '', read(os.path.join(ROOT, 'venueplay', 'index.html')), flags=re.S)))
    check('the tab icons are the same set as the home page, link for link (row 169 moved every page to it)',
          bool(idx_icons) and sorted(re.findall(r'<link rel="(?:icon|apple-touch-icon)"[^>]*>', nocomment)) == idx_icons, idx_icons[:2])
    check('the logo is the file, never typed', 'src="/logos/venueplay-primary.svg"' in src and 'src="/logos/venueplay-primary-light.svg"' in src)

    print('\n== 4. the puzzles ==')
    ws = re.search(r'<table class="ws"[^>]*>([\s\S]*?)</table>', src)
    rows = [''.join(re.findall(r'<td>([A-Z])</td>', r)) for r in re.findall(r'<tr>([\s\S]*?)</tr>', ws.group(1))] if ws else []
    check('the word search is a 10 by 10 grid of capital letters', len(rows) == 10 and all(len(r) == 10 for r in rows), rows)
    listed = re.search(r'<p class="words">([^<]*)</p>', src)
    wl = listed.group(1).replace('&nbsp;', ' ').split() if listed else []
    cols = [''.join(r[c] for r in rows) for c in range(10)] if len(rows) == 10 and all(len(r) == 10 for r in rows) else []
    counts = {w: sum(s.count(w) + s[::-1].count(w) for s in rows + cols) for w in wl}
    check('all 8 listed animals are in the grid exactly once each', len(wl) == 8 and all(v == 1 for v in counts.values()), counts)
    ans = re.search(r'<p class="words">[\s\S]*?<details><summary>Show the answers</summary>([^<]*)</details>', src)
    at = ans.group(1) if ans else ''
    placed = re.findall(r'([A-Z]{3,}) \((row|column) (\d+)\)', at)
    where_ok = len(placed) == 8 and all((w in rows[int(k) - 1]) if kind == 'row' else (w in cols[int(k) - 1]) for w, kind, k in placed) if rows and cols else False
    check('the answer says where each word is, and each is really there', where_ok and sorted(w for w, _, _ in placed) == sorted(wl), placed)
    jumbles = re.findall(r'<span class="jumble">([A-Z]+)</span>', src)
    ja = re.search(r'id="jumble"[\s\S]*?<summary>Show the answers</summary>([^<]*)</details>', src)
    jans = re.findall(r'\d+\. ([A-Z]+)', ja.group(1)) if ja else []
    check('every jumble uses exactly the letters of its answer, and none is already the answer',
          len(jumbles) == 5 and len(jans) == 5 and all(sorted(j) == sorted(a) and j != a for j, a in zip(jumbles, jans)),
          list(zip(jumbles, jans)))
    lines = []
    if len(rows) == 10 and all(len(r) == 10 for r in rows):
        for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1), (0, -1), (-1, 0), (-1, -1), (-1, 1)):
            for r in range(10):
                for c in range(10):
                    if 0 <= r - dr < 10 and 0 <= c - dc < 10:
                        continue      # only start where a line enters the grid
                    t, rr, cc = '', r, c
                    while 0 <= rr < 10 and 0 <= cc < 10:
                        t += rows[rr][cc]
                        rr, cc = rr + dr, cc + dc
                    lines.append(t)
    rude = sorted({w for w in RUDE for l in lines + jumbles if w.upper() in l})
    check('no rude word in the word search (all 8 directions, %d lines) or in a jumble (%d words checked)' % (len(lines), len(set(RUDE))),
          len(lines) == 116 and len(set(RUDE)) >= 60 and not rude, rude)
    qs = re.findall(r'<li>([^<]*)<span class="opts">([^<]*)</span>\s*<details><summary>Show the answer</summary>([^<]*)</details></li>', src)
    good = []
    for q, opts, a in qs:
        choices = dict(re.findall(r'([abc])\. ([^&]+?)\s*(?=&nbsp;|$)', opts))
        am = re.match(r'([abc])\. (.+)$', a.strip())
        good.append(bool(am) and len(choices) == 3 and choices.get(am.group(1), '').strip() == am.group(2).strip())
    check('8 quiz questions, each with three choices and an answer that is one of them, word for word', len(qs) == 8 and all(good), [len(qs), good])
    picks = [re.match(r'([abc])', a.strip()).group(1) for _, _, a in qs] if qs and all(good) else []
    check('the right answers are not all the same letter', len(set(picks)) == 3, picks)

    print('\n== 5. on paper ==')
    pm = re.search(r'@media print\{([\s\S]*)\}\s*$', style)
    pr = pm.group(1) if pm else ''
    check('the page prints on A4 portrait', '@page{size:A4 portrait' in style)
    hide = re.search(r'header,footer,\.grown,details,\.skip\{display:none!important\}', pr)
    check('on paper the answers, the header, the footer and the grown-up note are hidden', hide is not None)
    check('on paper the QR block shows (it is hidden on screen, where the phone already has the page)',
          re.search(r'\.scan\{display:none\}', style.split('@media print')[0]) is not None and re.search(r'\.scan\{display:flex', pr) is not None)
    check('on paper the sheet is black on white', 'body{background:#fff;color:#000' in pr)
    check('on paper it is two pages: page 2 starts at the word search', re.search(r'#search\{break-before:page', pr) is not None)
    check('the QR block comes before the quiz, so it prints on page 1', 0 < src.find('<div class="scan">') < src.find('<div class="act" id="quiz">'))

    print('\n== 6. links and pictures ==')
    missing = []
    for u in re.findall(r'(?:src|href)="(/[^"]*)"', nocomment):
        path = u.split('?')[0].split('#')[0]
        cands = [path, path + '.html', path.rstrip('/') + '/index.html'] if path != '/' else ['/index.html']
        if not any(os.path.isfile(os.path.join(ROOT, 'venueplay', c.lstrip('/'))) for c in cands):
            missing.append(u)
    check('every local link, stylesheet and picture is a file on the site', not missing, missing)
    check('every picture has alt text', all(re.search(r'\balt="[^"]+"', t) for t in re.findall(r'<img\b[^>]*>', src)))
    tags = ['section', 'div', 'ol', 'li', 'details', 'table', 'tr', 'p', 'main', 'header', 'footer', 'a', 'span', 'h2']
    unbal = [t for t in tags if len(re.findall(r'<%s\b' % t, nocomment)) != len(re.findall(r'</%s>' % t, nocomment))]
    check('every tag that opens also closes', not unbal, unbal)


try:
    main()
except Exception as e:
    check('the suite ran to the end', False, repr(e))
print('')
print(('%d FAILED, %d run' % (fails, ran)) if fails else ('ALL %d CHECKS PASSED' % ran))
sys.exit(1 if fails else 0)
