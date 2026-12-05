#!/usr/bin/env python3
"""tools/audit-a2-live-lint.py: live PATHS, proven (Tue 15 new-16 audit tools 2, 4 Dec 2026; review-audit-tools-4dec S1 S2 S4, B1).

  1. PRETTY PATHS land on the right allow-list entry: '/', '/nsw', '/terms' and their trailing slash, query, fragment,
     doubled slash, encoded and dot-segment forms map to the page FILE; a path that merely starts with an allowed one
     ('/termsx', '/terms/x'), another case ('/TERMS') or a ';param' takes NO entry; another site never takes venueplay's.
  2. THE OFFER ROUTES come from this tree's venueplay/_redirects: every source served from /nsw is the offer page, read
     here independently of the tool; a 30x source and a look-alike ('/offer-janx') are not.
  3. THE TOKEN GUARD on hostile paths: doubled slashes, '.' and '..' segments (plain, %2e, double encoded, backslash),
     control, space and non-ASCII characters, upper case, trailing slash, query and ';' keys are refused before any
     request; harmless look-alikes ('/sx', '/stopx', '/go-venue') pass.
  4. THE PROPOSED LIST (--propose-urls): written from the tree, never over a file, never as audit-urls-4dec.txt; every URL
     in it passes the guard; token pages, /app/ pages and ':code' routes are comments; --urls reads it back, notes and
     all, and fetches each URL once through the stand-in.
No network: every fetch goes to a stand-in that records it (the runner also denies the network); temp files only.

Run: python3 tools/audit-a2-paths.test.py
"""
import contextlib, datetime, importlib.util, io, os, re, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('a2', os.path.join(ROOT, 'tools', 'audit-a2-live-lint.py'))
a2 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(a2)

bad = ran = 0


def check(name, cond, detail=''):
    global bad, ran
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + (('   ' + str(detail)[:500]) if (detail and not cond) else ''))
    if not cond:
        bad += 1


JAN = {'code': 'OFFER-JAN-2027', 'day': '31 January'}
TODAY = datetime.date(2026, 12, 4)
ALLOW = a2.load_allow(os.path.join(ROOT, 'tools', 'audit-a2-allow.json'))
H = 'https://venueplay.com.au'


def ctx(path, site='venueplay', allow=None):
    return a2.ctx_for(path, site, ALLOW if allow is None else allow, JAN, TODAY)


def lint(path, body, site='venueplay'):
    return [(f['severity'], f['rule']) for f in a2.lint_page('<html><body><p>%s</p></body></html>' % body, ctx(path, site), path)]


def refused(url):
    try:
        a2.check_url(url)
        return False
    except a2.Refused:
        return True


print('1. PRETTY PATHS -> THE RIGHT ALLOW-LIST ENTRY')
check('the allow list this suite reads has /index.html $5,000, /nsw.html $5,000, /terms.html $2.50 $2.30 $100',
      ALLOW.get('/index.html', {}).get('prices') == ['$5,000'] and ALLOW.get('/nsw.html', {}).get('prices') == ['$5,000']
      and ALLOW.get('/terms.html', {}).get('prices') == ['$2.50', '$2.30', '$100'], sorted(ALLOW))
for p in ('/', '', '//', '///', '/index.html', '/index', '/?x=1', '/#top', '/home/XYZ', '/../', '/./', '/x/..'):
    c = ctx(p)
    check('home %r -> /index.html with $5,000 allowed' % p, c['path'] == '/index.html' and c['allow_prices'] == ['$5000'], c)
for p in ('/nsw', '/nsw/', '/nsw.html', '/nsw?x=1', '/nsw#f', '//nsw', '/nsw//', '/%6esw', '/nsw/ABC', '/nsw/ABC/'):
    c = ctx(p)
    check('offer page %r -> /nsw.html, $5,000 allowed, the offer page' % p,
          c['path'] == '/nsw.html' and c['allow_prices'] == ['$5000'] and a2.is_offer_page(c), c)
for p in ('/terms', '/terms/', '/terms.html', '/terms?x=1', '/terms#f', '/terms/?x=1#f', '//terms', '/terms//', '/%74erms', '/terms%2f',
          '/./terms', '/x/../terms', '/%2e%2e/terms', '/%2E%2E/terms', '\\terms', '/terms\\', '/a/b/../../terms'):
    c = ctx(p)
    check('terms %r -> /terms.html with $2.50 $2.30 $100 allowed' % p,
          c['path'] == '/terms.html' and c['allow_prices'] == ['$2.50', '$2.30', '$100'], c)
for p in ('/termsx', '/terms.htmlx', '/terms/x', '/terms/index.html', '/xterms', '/TERMS', '/Terms', '/terms;x=1', '/nswx', '/NSW',
          '/offer-janx', '/index.html/', '/indexx', '/terms-old'):
    c = ctx(p)
    check('look-alike %r takes NO allow entry and is not the offer page' % p,
          c['allow_prices'] == [] and c['allow'] == {} and not a2.is_offer_page(c) and c['path'] not in ALLOW, c)
check('live "/" with "$5,000": no finding', lint('/', 'Members draw prizes up to $5,000 in SA.') == [])
check('live "/" with "$2.50": still a MUST (the allow list lifts only its own figures)', ('MUST', 'R7') in lint('/', 'From $2.50 a player.'))
check('live "/terms/" with "$2.50": no finding', lint('/terms/', 'Offer pricing ($2.50) is by invitation.') == [])
check('live "/termsx" with "$2.50": MUST R7 (a path that starts with /terms is not /terms)', ('MUST', 'R7') in lint('/termsx', 'From $2.50 a player.'))
check('live "/terms/x" with "$2.50": MUST R7', ('MUST', 'R7') in lint('/terms/x', 'From $2.50 a player.'))
check('live "/TERMS" with "$2.50": MUST R7 (no case folding onto an allow entry)', ('MUST', 'R7') in lint('/TERMS', 'From $2.50 a player.'))
check('live "/nsw/" with "$2.50": no finding (the offer page)', lint('/nsw/', 'From $2.50 a player.') == [])
check('live "/nswx" with "$2.50": MUST R7', ('MUST', 'R7') in lint('/nswx', 'From $2.50 a player.'))
own = {'/terms.html': {'prices': ['$9'], 'rules': {'R3': ['x']}, 'why': 'venueplay'}, 'partyplay:/terms.html': {'prices': ['$7'], 'why': 'partyplay'}}
check('partyplay "/terms" never takes venueplay\'s /terms.html entry', ctx('/terms', 'partyplay', own)['allow_prices'] == ['$7'] and ctx('/terms', 'partyplay', own)['allow'] == {}, ctx('/terms', 'partyplay', own))
check('partyplay "/terms" with no partyplay entry: nothing allowed', ctx('/terms', 'partyplay', {'/terms.html': own['/terms.html']})['allow_prices'] == [])
check('venueplay "/terms" never takes a partyplay: entry', ctx('/terms', 'venueplay', {'partyplay:/terms.html': own['partyplay:/terms.html']})['allow_prices'] == [])
check('venueplay "/terms" takes its own entry, rules included', ctx('/terms', 'venueplay', own)['allow_prices'] == ['$9'] and ctx('/terms', 'venueplay', own)['allow'] == {'R3': ['x']})

print('2. THE OFFER ROUTES, FROM venueplay/_redirects')
rules = []
for line in open(os.path.join(ROOT, 'venueplay', '_redirects'), encoding='utf-8'):
    f = line.split('#', 1)[0].split()
    if len(f) >= 3:
        rules.append(f)
to_nsw = [f[0] for f in rules if f[1] == '/nsw' and f[2] == '200']
check('this tree\'s _redirects serves at least 10 addresses from /nsw', len(to_nsw) >= 10, to_nsw)
for src in to_nsw:
    p = src.replace(':code', 'ABC123').replace('*', 'x')
    c = ctx(p)
    check('_redirects %s (200 /nsw): %s is the offer page' % (src, p), a2.is_offer_page(c) and c['path'] == '/nsw.html', c)
for src in [f[0] for f in rules if f[2] in ('301', '302') and ':' not in f[0] and '*' not in f[0]][:8]:
    check('_redirects %s (a 30x): not itself the offer page (judged where it lands)' % src, not a2.is_offer_page(ctx(src)), ctx(src))
check('a rewrite added to _redirects tomorrow is read too (offer_files follows the file)',
      a2.offer_files() == {'/nsw.html'} | {a2.page_file(d) for s, d in a2.rewrites() if re.match(r'^/(?:offer|nsw|gflam|coaster)\b', s)})

print('3. THE TOKEN GUARD ON HOSTILE PATHS')
for u in ('//s/abc', '///s/abc', '/s//abc', '/./s/abc', '/x/../s/abc', '/%2e/s/abc', '/%2e%2e/s/abc', '/%2E%2E/s/abc', '/.%2e/s/abc',
          '/%252e%252e/s/abc', '/x/..%2fs/abc', '/x/..%5cs/abc', '\\s\\abc', '/x\\..\\s\\abc', '/S/abc', '/s/abc/', '/s', '/s/', '/s?x',
          '/s.html', '/c', '/C/x', '/go/x', '/r/x', '/join', '/x/stop', '/x/STOP/', '/prospect/cancel', '/unsubscribe.html', '/add-card/x',
          '/terms?t=1', '/terms?T=1', '/terms?a=1;t=2', '/terms;t=2', '/terms?%74=1', '/a/..', '/a/.', '/..', '/.', '/%2e',
          '/%00/s/x', '/x%00', '/x%09y', '/x%20y', '/x%0a', '/x/%E2%80%A5/s', '/x/‥/s', '/caf%C3%A9', '/terms?q=a%20b'):
    check('refused before any request: %s' % u, refused(H + u))
for u in ('/', '/terms', '/terms/', '/nsw', '/sx', '/ss/abc', '/stopx', '/go-venue', '/terms#t=1', '/a..b', '/...', '/terms?x=1', '/help/'):
    check('allowed (harmless): %s' % u, not refused(H + u))
CALLS = []


def fake_get(url):
    CALLS.append(url)
    return 200, {}, '<html><body><p>Trivia tonight.</p></body></html>'


for u in ('/./s/abc', '//s/abc', '/x/%E2%80%A5/s'):
    CALLS[:] = []
    o = io.StringIO()
    with contextlib.redirect_stdout(o):
        rc = a2.main(['a2', H + '/terms', H + u, '--offer', 'OFFER-JAN-2027'], getter=fake_get, limiter=a2.RateLimit(0))
    check('a list holding %s: exit 2, NOTHING fetched (not even the good URL before it)' % u, rc == 2 and CALLS == [], (rc, CALLS))


def hop_get(url):
    CALLS.append(url)
    if url.endswith('/start'):
        return 302, {'location': '/x/../s/abc'}, ''
    return 200, {}, '<html><body><p>ok</p></body></html>'


CALLS[:] = []
o = io.StringIO()
with contextlib.redirect_stdout(o):
    rc = a2.main(['a2', H + '/start', '--offer', 'OFFER-JAN-2027'], getter=hop_get, limiter=a2.RateLimit(0))
check('a redirect to "/x/../s/abc" is never followed (urljoin resolves it to /s/abc: refused, NOT READ)',
      CALLS == [H + '/start'] and rc == 3 and 'refused' in o.getvalue(), (rc, CALLS, o.getvalue()[-200:]))

print('4. THE PROPOSED LIST (--propose-urls)')
with tempfile.TemporaryDirectory(prefix='a2p-') as td:
    def run(args):
        CALLS[:] = []
        o = io.StringIO()
        with contextlib.redirect_stdout(o):
            rc = a2.main(['a2'] + args, getter=fake_get, limiter=a2.RateLimit(0))
        return rc, o.getvalue()
    out = os.path.join(td, 'audit-urls-4dec-PROPOSED.txt')
    rc, said = run(['--propose-urls', out])
    text = open(out, encoding='utf-8').read() if os.path.isfile(out) else ''
    urls = [l.split(' #', 1)[0].strip() for l in text.splitlines() if l.startswith('https://')]
    check('--propose-urls OUT writes the list, exit 0, nothing fetched', rc == 0 and urls and CALLS == [], (rc, said[:200], CALLS))
    for want in ('/', '/terms', '/nsw', '/help', '/privacy', '/offer-jan', '/offer-dec-countdown', '/gflam', '/coaster', '/qld', '/support'):
        check('the list has %s%s (a page or a fixed _redirects source)' % (H, want), H + want in urls)
    check('the list has partyplay\'s home page', 'https://partyplay.com.au/' in urls)
    check('every URL in the list passes the guard', urls and not [u for u in urls if refused(u)], [u for u in urls if refused(u)])
    check('no URL twice', len(urls) == len(set(urls)))
    check('no /app/ page as a URL (behind sign-in: a comment for main)', not [u for u in urls if '/app/' in u] and '#   https://venueplay.com.au/app/' in text)
    check('a token page in the tree (/prospect/cancel/) is a refused comment, never a URL',
          not [u for u in urls if '/prospect/' in u or u.endswith('/s') or u.endswith('/c')] and '# refused, never fetched: https://venueplay.com.au/prospect/' in text)
    check('routes that need a code are comments (/nsw/:code)', '# needs a real code, not proposed: /nsw/:code' in text and not [u for u in urls if ':' in u[6:]])
    check('the list says it is PROPOSED and that main saves its own audit-urls-4dec.txt', text.startswith('# PROPOSED') and 'audit-urls-4dec.txt' in text.split('\n')[1])
    before = text
    rc, said = run(['--propose-urls', out])
    check('a second run REFUSES to write over the file (exit 2, file unchanged)', rc == 2 and 'REFUSED' in said and open(out).read() == before, (rc, said))
    main_list = os.path.join(td, 'audit-urls-4dec.txt')
    rc, said = run(['--propose-urls', main_list])
    check('it never writes a file named audit-urls-4dec.txt, even a missing one (exit 2)', rc == 2 and not os.path.exists(main_list), (rc, said))
    open(main_list, 'w').write('# main\n')
    rc, said = run(['--propose-urls', main_list])
    check('main\'s existing audit-urls-4dec.txt is never touched', rc == 2 and open(main_list).read() == '# main\n')
    # review of 3d7ea1375: this Mac's disk ignores case, so another spelling of the name IS main's file
    fresh = os.path.join(td, 'fresh')
    os.mkdir(fresh)
    os.mkdir(os.path.join(fresh, 'sub'))
    os.symlink(fresh, os.path.join(td, 'lsub'))
    for name in ('Audit-Urls-4dec.txt', 'AUDIT-URLS-4DEC.TXT', os.path.join('sub', '..', 'audit-urls-4dec.txt'), 'audit-urls-4dec.txt.',
                 'audit-urls-4dec.txt ', 'audit-urls-4dec.txt. .', 'audit-urls-4dec.txt​', 'audit-urls-4dec.ｔxt', 'ＡUDIT-urls-4dec.txt'):
        dest = os.path.join(fresh, name)
        rc, said = run(['--propose-urls', dest])
        check('--propose-urls %r (main\'s list spelled another way, main\'s file absent): refused, exit 2, nothing written' % name,
              rc == 2 and 'is main\'s list' in said and os.listdir(fresh) == ['sub'], (rc, said[:160], os.listdir(fresh)))
    rc, said = run(['--propose-urls', os.path.join(td, 'lsub', 'AUDIT-URLS-4DEC.TXT')])
    check('through a symlinked folder, an upper-case name: refused, nothing written', rc == 2 and os.listdir(fresh) == ['sub'], (rc, said[:160], os.listdir(fresh)))
    os.symlink(os.path.join(fresh, 'audit-urls-4dec.txt'), os.path.join(td, 'innocent.txt'))
    rc, said = run(['--propose-urls', os.path.join(td, 'innocent.txt')])
    check('a symlink pointing at main\'s (absent) list: refused, nothing written', rc == 2 and os.listdir(fresh) == ['sub'], (rc, said[:160], os.listdir(fresh)))
    for name in ('audit-urls-4dec-PROPOSED.txt', 'AUDIT-URLS-4DEC-PROPOSED.TXT', 'audit-urls-4dec.txt.bak'):
        dest = os.path.join(fresh, 'sub', name)
        rc, said = run(['--propose-urls', dest])
        check('--propose-urls %r (not main\'s name): written, exit 0' % name, rc == 0 and os.path.isfile(dest), (rc, said[:160]))
        if os.path.isfile(dest):
            os.remove(dest)
    check('is_main_list: the plain name, and only it among look-alike files', a2.is_main_list('/x/audit-urls-4dec.txt') and not a2.is_main_list('/x/audit-urls-4dec.txt2')
          and not a2.is_main_list('/x/my-audit-urls-4dec.txt') and not a2.is_main_list('/x/audit-urls-4dec-PROPOSED.txt'))
    rc, said = run(['--propose-urls', os.path.join(td, 'no-such-folder', 'x.txt')])
    check('a folder that does not exist: exit 2, nothing written', rc == 2 and not os.path.exists(os.path.join(td, 'no-such-folder')))
    for args in (['--propose-urls'], ['--propose-urls', '-x'], ['--propose-urls', out + '2', '--dir', 'venueplay'], ['--dir', 'venueplay', '--propose-urls', out + '3']):
        rc, said = run(args)
        check('%s: usage, exit 2, nothing written' % ' '.join(args), rc == 2 and 'AUDIT A2' in said and not os.path.exists(out + '2') and not os.path.exists(out + '3'), (rc, said[:80]))
    rc, said = run(['--urls', out, '--offer', 'OFFER-JAN-2027'])
    check('--urls reads the PROPOSED list back: each URL fetched once, in order, notes after " #" dropped', rc in (0, 1) and CALLS == urls, (rc, CALLS[:3], urls[:3]))
    mine = os.path.join(td, 'mine.txt')
    open(mine, 'w').write('# main\'s list\n\n%s/terms    # 200 note\n%s/nsw\n' % (H, H))
    rc, said = run(['--urls', mine, '--offer', 'OFFER-JAN-2027'])
    check('--urls on a hand-written list: comment lines and " #" notes skipped', CALLS == [H + '/terms', H + '/nsw'], CALLS)
    open(mine, 'w').write('%s/terms\n%s//s/abc    # sneaky\n' % (H, H))
    rc, said = run(['--urls', mine, '--offer', 'OFFER-JAN-2027'])
    check('--urls with one token line: exit 2, nothing fetched', rc == 2 and CALLS == [], (rc, CALLS))
check('pretty_path: index.html -> /, help/index.html -> /help/, terms.html -> /terms',
      (a2.pretty_path('index.html'), a2.pretty_path('help/index.html'), a2.pretty_path('terms.html')) == ('/', '/help/', '/terms'))

print('\n%d checks: %d passed, %d failed' % (ran, ran - bad, bad))
# 5 Dec 2026: the line above is not one the ONE pass judge reads (tools/passwording.py), so prove-checks called this suite red
# even unbroken and every A2 paths row was "proven" whatever it broke. The house line, last, only on a clean run.
if not bad:
    print('ALL %d CHECKS PASSED' % ran)
sys.exit(1 if bad else 0)
