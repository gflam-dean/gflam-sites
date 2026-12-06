#!/usr/bin/env python3
"""WHAT A SEARCH ENGINE READS ON venueplay.com.au AND partyplay.com.au (Jobs row 77, 30 Nov 2026).

Row 77 ("Search Console + favicon fixes") was partly live: the favicon sets and JSON-LD went out
in early November (a720a594, 40af5b85). The rest sat on fix/seo-b3 a9e2fd16 (5 Nov, WIP), which no
longer merges. This suite holds the parts of it that are still true gaps on the Sunday head, and
the plumbing around them, without touching any title, description or price wording (those are
copy and stay Dean's call):

  - every sitemap URL is a real page, is not noindex, is not blocked by robots.txt, and its
    canonical (when it has one) is the sitemap URL; no duplicates; robots.txt names the sitemap
  - on every page that has both, og:url is the canonical (the venueplay home said
    "https://venueplay.com.au" with no slash while its canonical has one)
  - every JSON-LD block parses, and venueplay's own name inside it is lowercase venueplay
  - the PartyPlay home and booking pages link ONE favicon set (no stray old app icon first)
  - PartyPlay "You are booked" (/booked) and "Run the night" (/run) say noindex: a buyer's
    confirmation page and the host console are never search results
The readers run on a made-up page first, so a parser gone blind is red, not a green nothing.
Reads files only (no browser, no network).

  python3 tools/seo-77.test.py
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


def first(p, s):
    m = re.search(p, s, re.S)
    return m.group(1) if m else None


def info(s):
    return {'canon': first(r'<link rel="canonical" href="(.*?)"', s),
            'ogurl': first(r'property="og:url" content="(.*?)"', s),
            'noindex': bool(re.search(r'<meta name="robots" content="[^"]*noindex', s)),
            'ld': re.findall(r'<script type="application/ld\+json">(.*?)</script>', s, re.S),
            'icons': re.findall(r'<link rel="icon" href="([^"]+)"', s)}


def disallowed(robots, path):
    rules = [l.split(':', 1)[1].strip() for l in robots.splitlines() if l.lower().startswith('disallow:')]
    return any(r and path.startswith(r) for r in rules)


def page_for(site, path):
    if path in ('', '/'):
        return site + '/index.html'
    for rel in (site + path + '.html', site + path + '/index.html'):
        if os.path.isfile(os.path.join(ROOT, rel)):
            return rel
    return None


def ld_names(o, out):
    if isinstance(o, dict):
        for k, v in o.items():
            if k == 'name' and isinstance(v, str):
                out.append(v)
            ld_names(v, out)
    elif isinstance(o, list):
        for v in o:
            ld_names(v, out)
    return out


print('SEO basics (Jobs row 77)')
print('\nThe readers, on a made-up page')
t = info('<link rel="canonical" href="https://a/b"><meta property="og:url" content="https://a/c">'
         '<meta name="robots" content="noindex,nofollow"><link rel="icon" href="/x.svg"><link rel="icon" href="/favicon.ico" sizes="any">'
         '<script type="application/ld+json">{"name":"VenuePlay","x":[{"name":"y"}]}</script>')
check('canonical, og:url, noindex, icons and JSON-LD are all read',
      t['canon'] == 'https://a/b' and t['ogurl'] == 'https://a/c' and t['noindex'] and t['icons'] == ['/x.svg', '/favicon.ico'] and len(t['ld']) == 1, t)
check('a JSON-LD name nested in a list is found', ld_names(json.loads(t['ld'][0]), []) == ['VenuePlay', 'y'])
check('robots.txt Disallow is read', disallowed('User-agent: *\nDisallow: /run\nAllow: /', '/run') and not disallowed('Disallow: /run', '/start'))
check('a page without robots meta is not noindex', not info('<title>x</title>')['noindex'])

for site, host in (('venueplay', 'https://venueplay.com.au'), ('partyplay', 'https://partyplay.com.au')):
    print('\n%s sitemap' % host)
    xml, robots = read(site + '/sitemap.xml'), read(site + '/robots.txt')
    urls = re.findall(r'<loc>(.*?)</loc>', xml)
    check('%s sitemap lists pages' % site, len(urls) >= 3, len(urls))
    check('%s sitemap has no duplicate URL' % site, len(urls) == len(set(urls)))
    check('%s robots.txt names the sitemap' % site, ('Sitemap: %s/sitemap.xml' % host) in robots)
    for u in urls:
        path = u[len(host):] if u.startswith(host) else None
        rel = page_for(site, path) if path is not None else None
        if not rel:
            check('%s is a page on this site' % u, False, u)
            continue
        p = info(read(rel))
        check('%s: a real page, not noindex, not blocked, canonical is itself' % u,
              not p['noindex'] and not disallowed(robots, path or '/') and (p['canon'] is None or p['canon'] == u),
              {'file': rel, 'noindex': p['noindex'], 'blocked': disallowed(robots, path or '/'), 'canonical': p['canon']})

print('\nog:url and JSON-LD on every page')
pages = []
for site in ('venueplay', 'partyplay'):
    for f in sorted(os.listdir(os.path.join(ROOT, site))):
        if f.endswith('.html'):
            pages.append(site + '/' + f)
check('the page list is not empty (both sites read)', len([p for p in pages if p.startswith('partyplay/')]) > 5 and len([p for p in pages if p.startswith('venueplay/')]) > 5, len(pages))
mismatch, bad_ld, upper = [], [], []
for rel in pages:
    p = info(read(rel))
    if p['canon'] and p['ogurl'] and p['canon'] != p['ogurl']:
        mismatch.append([rel, p['ogurl'], p['canon']])
    for block in p['ld']:
        try:
            names = ld_names(json.loads(block), [])
        except ValueError:
            bad_ld.append(rel)
            continue
        if rel.startswith('venueplay/'):
            upper += [[rel, n] for n in names if re.search(r'venueplay', n, re.I) and 'VenuePlay' in n]
check('og:url equals the canonical on every page that has both', mismatch == [], mismatch)
check('the venueplay home og:url is https://venueplay.com.au/ (with the slash, as its canonical)',
      info(read('venueplay/index.html'))['ogurl'] == 'https://venueplay.com.au/')
check('every JSON-LD block parses', bad_ld == [], bad_ld)
check('venueplay is lowercase in every JSON-LD name on venueplay.com.au', upper == [], upper)

print('\nPartyPlay pages')
for rel in ('partyplay/index.html', 'partyplay/start.html'):
    ic = info(read(rel))['icons']
    check('%s links one favicon set, no stray old app icon' % rel,
          '/favicon.ico' in ic and not any('appicon' in i for i in ic) and len(ic) == len(set(ic)), ic)
for rel, what in (('partyplay/booked.html', 'the booking confirmation'), ('partyplay/run.html', 'the host console')):
    check('%s (%s) is noindex' % (rel, what), info(read(rel))['noindex'])
pp_sitemap = read('partyplay/sitemap.xml')
check('neither /booked nor /run is in the PartyPlay sitemap', '/booked<' not in pp_sitemap and '/run<' not in pp_sitemap)

# THE SCREEN CHECK IS A DEVELOPER PAGE (7 Dec 2026 audit, A2-4). The live screen check renders it on the
# live site, so it stays served; it must never be a search result, and it must not name the other
# product (the audit found "VenuePlay's" in its visible text on partyplay.com.au).
sc = read('partyplay/screen-check.html')
check('partyplay/screen-check.html (a developer page) is noindex', info(sc)['noindex'])
check('/screen-check is not in the PartyPlay sitemap', '/screen-check<' not in pp_sitemap)
check('PartyPlay robots.txt keeps crawlers off /screen-check', disallowed(read('partyplay/robots.txt'), '/screen-check'))
hdr = re.search(r'^/screen-check[ \t]*\n((?:[ \t]+\S.*\n?)+)', read('partyplay/_headers'), re.M)
check('partyplay/_headers sends X-Robots-Tag: noindex on /screen-check',
      bool(hdr and re.search(r'X-Robots-Tag:[^\n]*noindex', hdr.group(1))), hdr and hdr.group(0))
check('the X-Robots-Tag reader finds a header that is there, and not one that is not',
      bool(re.search(r'^/screen-check[ \t]*\n((?:[ \t]+\S.*\n?)+)', '/x\n  A: b\n/screen-check\n  X-Robots-Tag: noindex\n', re.M))
      and not re.search(r'^/screen-check[ \t]*\n((?:[ \t]+\S.*\n?)+)', '/screen-checks\n  X-Robots-Tag: noindex\n', re.M))
check('partyplay/screen-check.html never says venueplay, in any spelling (comments included)',
      not re.search(r'venue\s*-?\s*play', sc, re.I), re.findall(r'.{0,30}venue\s*-?\s*play.{0,30}', sc, re.I))

print('')
print(('%d FAILED, %d run' % (fails, ran)) if fails else ('ALL %d CHECKS PASSED' % ran))
sys.exit(1 if fails else 0)
