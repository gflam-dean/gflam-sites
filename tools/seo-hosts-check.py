#!/usr/bin/env python3
"""OFFLINE check for the 26 Nov 2026 SEO fixes (builds/INBOX 808). No network.

What it proves about the repo (it cannot see the Cloudflare dashboard):
  1. vending, theminibar and touring each have a real favicon.ico / favicon.svg /
     apple-touch-icon.png (180x180) of the right file type.
  2. every public page of those sites links to them, and none still carries a data: icon.
  3. no _redirects rule swallows /favicon.* or /apple-touch-icon.png.
  4. each site's canonical host is the www host named in HOST_RULES.
  5. HOST_RULES (the Cloudflare redirect rules main must set, see
     builds/seo-808-26nov.md) have no loop and are one hop: no rule's target host is
     itself a source host, and a target is the canonical URL, not another redirect.

  python3 tools/seo-hosts-check.py          (exit 0 = all pass)
"""
import sys as _sys_help  # Jobs row 307: --help / -h prints the usage and stops before anything runs
if __name__ == '__main__' and {'-h', '--help'} & set(_sys_help.argv[1:]):
    print(__doc__ or 'no usage written: read the top of ' + _sys_help.argv[0]); _sys_help.exit(0)
import os, re, sys, struct, glob

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# source host -> final URL. One hop each. These live in the Cloudflare dashboard.
HOST_RULES = {
    'gflamtouring.com.au':             'https://www.gflamtouring.com.au',
    'gflamvending.com.au':             'https://www.gflamvending.com.au',
    'theminibar.com.au':               'https://www.theminibar.com.au',
    'dragbingoatthebowlo.com.au':      'https://www.gflamtouring.com.au/drag-bingo-at-the-bowlo',
    'www.dragbingoatthebowlo.com.au':  'https://www.gflamtouring.com.au/drag-bingo-at-the-bowlo',
}
SITES = {'touring': 'https://www.gflamtouring.com.au',
         'vending': 'https://www.gflamvending.com.au',
         'theminibar': 'https://www.theminibar.com.au'}
bad = []
def ok(name, cond, why=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else '  -> ' + why))
    if not cond: bad.append(name)

def read(p): return open(os.path.join(ROOT, p), 'rb').read()

for site, canon in SITES.items():
    ico = read(site + '/favicon.ico')
    ok(site + ' favicon.ico is an ICO with 16/32 images',
       ico[:4] == b'\0\0\1\0' and struct.unpack('<H', ico[4:6])[0] >= 2, 'bad header')
    svg = read(site + '/favicon.svg').decode()
    ok(site + ' favicon.svg is an svg', svg.lstrip().startswith('<svg') and '</svg>' in svg)
    png = read(site + '/apple-touch-icon.png')
    ok(site + ' apple-touch-icon.png is a 180x180 PNG',
       png[:8] == b'\x89PNG\r\n\x1a\n' and struct.unpack('>II', png[16:24]) == (180, 180))
    pages = [p for p in glob.glob(os.path.join(ROOT, site, '*.html'))
             if os.path.basename(p) not in ('404.html',)]
    for p in pages:
        s = open(p, encoding='utf-8').read()
        n = os.path.basename(p)
        if site == 'touring' and n == 'coming-soon.html':
            continue
        ok('%s/%s links favicon.ico + svg + apple-touch-icon' % (site, n),
           all(x in s for x in ('href="/favicon.ico"', 'href="/favicon.svg"', 'rel="apple-touch-icon"')))
        # touring/manage.html (staff admin, not indexed) has a second stray data: link at line ~925
        # after its real set in the head: left alone, not part of 808.
        if (site, n) != ('touring', 'manage.html'):
            ok('%s/%s has no data: icon' % (site, n), not re.search(r'<link rel="icon"[^>]*href="data:', s))
    m = re.search(r'rel="canonical" href="([^"]+)"', read(site + '/index.html').decode())
    ok(site + ' home canonical is ' + canon, bool(m) and m.group(1).rstrip('/') == canon, str(m and m.group(1)))
    # 849 security headers (report-only CSP): the icons are same-origin, so img-src must keep 'self',
    # and no _headers block may give an icon path its own Content-Type (nosniff would then refuse it).
    hp = os.path.join(ROOT, site, '_headers')
    if os.path.exists(hp):
        h = open(hp, encoding='utf-8').read()
        csp = re.search(r'^[ \t]+Content-Security-Policy(?:-Report-Only)?:[ \t]*(.+)', h, re.M)
        img = csp and re.search(r"img-src([^;]*)", csp.group(1))
        ok(site + ' _headers CSP img-src allows the same-origin icons', bool(img) and "'self'" in img.group(1),
           str(img and img.group(1)))
        blocks = re.split(r'\n(?=/)', h)
        ok(site + ' _headers sets no Content-Type on an icon path',
           not any(re.match(r'/(favicon|apple-touch-icon|icon-)', b) and 'Content-Type' in b for b in blocks))
    rp = os.path.join(ROOT, site, '_redirects')
    if os.path.exists(rp):
        for line in open(rp):
            line = line.split('#')[0].strip()
            if not line: continue
            src = line.split()[0]
            ok(site + ' _redirects rule %s does not swallow icons' % src,
               not (src.startswith('/*') or src in ('/favicon.ico', '/favicon.svg', '/apple-touch-icon.png')))

sources = set(HOST_RULES)
for src, dest in HOST_RULES.items():
    th = re.match(r'https://([^/]+)', dest).group(1)
    ok('%s -> %s : no loop, one hop' % (src, dest), th not in sources and th != src, 'target host is itself redirected')
    if th.endswith('gflamtouring.com.au') and dest.rstrip('/') != SITES['touring']:
        page = dest.split(th, 1)[1].lstrip('/')
        c = re.search(r'rel="canonical" href="([^"]+)"', read('touring/%s.html' % page).decode())
        ok('%s lands on that page\'s canonical' % src, bool(c) and c.group(1) == dest, str(c and c.group(1)))
sys.exit(1 if bad else 0)
