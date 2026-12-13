#!/usr/bin/env python3
"""tools/audit-a2-live-lint.py, proven (audit tools, 4 Dec 2026).

  1. EVERY RULE on a hand-made sample that breaks it and one that keeps it (R1 R2 R3 R4 R5 R6 R7 R8 R9 R11 R12 R16 R17 R22),
     on page text, on an inline script's strings, and on a message.
  2. THE FIXTURE PAGES: tools/audit-fixtures/a2/good (exit 0, no finding) and bad (exit 1, every rule it carries found).
  3. LIVE SAFETY with a stand-in for the network: an unknown host, http://, a port, a user, a token route are refused BEFORE
     the first request; a redirect to another host is refused; the rate limit spaces requests a second apart (fake clock);
     the one GET sends the User-Agent "venueplay-audit" and no cookie or authorisation; --dir makes NO network call (the
     socket functions are replaced with ones that record and raise: none is called).
  4. THE COMMAND LINE: -h, --help, an unknown flag, --dir with URLs: usage, exit 2, nothing run.
No network: every socket function is replaced for the whole run; the only child process is jsc (no network) reading
venueplay/app/vp-offer.js for the offer in force.

Run: python3 tools/audit-a2-live-lint.test.py
"""
import contextlib, datetime, importlib.util, io, json, os, shutil, socket, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FIX = os.path.join(ROOT, 'tools', 'audit-fixtures', 'a2')

# No network for the whole suite: every way out is replaced with one that records the attempt and raises.
NET = []


def _refuse(*a, **k):
    NET.append(a[:2])
    raise OSError('audit A2 test: no network')


socket.socket.connect = _refuse
socket.create_connection = _refuse
socket.getaddrinfo = _refuse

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
DASH = chr(0x2014)


def page(body, path='/look.html', public=True, allow=None):
    ctx = a2.ctx_for(path, 'venueplay', allow or {}, JAN, TODAY, public)
    return a2.lint_page('<html><body>%s</body></html>' % body, ctx, path)


def msg(text, kind='email', own=None):
    return a2.lint_message(text, {'kind': kind, 'site': 'venueplay', 'path': '/message', 'public': False, 'offer': JAN, 'today': TODAY, 'own_mobile': own}, 'm')


def rules(found, sev=None):
    return sorted(set(f['rule'] for f in found if sev is None or f['severity'] == sev))


print('1. EVERY RULE, broken and kept')
r = page('<p>Welcome to VenuePlay.</p>')
check('R1: "VenuePlay" in page text is a MUST', rules(r, 'MUST') == ['R1'], r)
check('R1: "venueplay" (and venueplay.com.au) passes', page('<p>Welcome to venueplay. Visit venueplay.com.au.</p>') == [])
check('R1: an alt text is read too', rules(page('<img src="x.png" alt="VenuePlay logo">')) == ['R1'])
r = page('<p>Trivia %s every Thursday.</p>' % DASH)
check('R2: an em dash in text is a MUST', rules(r, 'MUST') == ['R2'], r)
check('R2: an en dash in an inline script string is found (JS-written text)', rules(page('<script>x.textContent = "Open from nine %s five today";</script>' % chr(0x2013))) == ['R2'])
check('R2: a dash in a script COMMENT or a style block is not text', page('<style>/* a %s b */</style><script>// note %s here\nvar a = 1;</script><p>ok</p>' % (DASH, DASH)) == [])
# 5 Dec 2026: the comment above has no quote in it, so a reader that stepped INTO a // comment still found no string there and
# the check stayed green. An apostrophe in a // comment must not start a string (the dash after it is a comment, not text).
check('R2: an apostrophe then a dash in a // script comment is not text', page("<script>// don't %s change\nvar a = 1;</script><p>ok</p>" % DASH) == [])
check('script strings: a // comment with an apostrophe yields no string, the real literal after it is read whole',
      a2.js_strings("// it's a note\nvar a = 'Real words here';") == [(23, 'Real words here')], a2.js_strings("// it's a note\nvar a = 'Real words here';"))
r = page('<p>Call Dean on 0497 000 111.</p>')
check('R3: any number but 07 5228 3667 is a MUST', rules(r, 'MUST') == ['R3'] and '0497 000 111' in r[0]['why'], r)
r = page('<p>Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).</p>')
check('R3: the support number on a public page is a MUST (only after sign-in)', rules(r, 'MUST') == ['R3'], r)
r = page('<p>Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).</p>', path='/app/settings.html', public=False)
check('R3: the support number on a signed-in /app/ page is EYES only', rules(r, 'MUST') == [] and rules(r, 'EYES') == ['R3'], r)
check('R3: a tel: link to another number is found', 'R3' in rules(page('<a href="tel:+61400111222">us</a>')))
check('R3: the form placeholder "e.g. 0412 345 678" is nobody\'s number', page('<input placeholder="e.g. 0412 345 678"><p>e.g. 0400 000 000</p>') == [])
check('R3: a message may carry the venue\'s own login mobile', msg('Hi Nicole,\n\nYour login is 0412 999 888.', own='0412 999 888') == [])
r = msg('Hi Nicole,\n\nCall 07 5228 3667 and press 2.\n\nNeed a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).')
check('R4: the support number twice in one message is a MUST', 'R4' in rules(r, 'MUST'), r)
check('R4: the other wording is a SHOULD', 'R4' in rules(r, 'SHOULD'), r)
r = msg('Hi Nicole,\n\nNeed a hand? Call us on 07 5228 3667,\n\nMonday to Friday, 9am to 5pm (Brisbane time).')
check('R4: the one help line, wrapped over two paragraphs, once: passes', r == [], r)
# Tue 15 new-16 (INBOX 1113 (3)): the welcome foot's reply line passes in an EMAIL, word for word; nowhere else, nothing near it.
RL = 'Just reply here, or call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).'
r = msg('Hi Nicole,\n\nIt is ready.\n\n' + RL)
check('R4: in an email, the reply line "Just reply here, or call us on ..." once: passes', r == [], r)
r = msg('Hi Nicole,\n\nJust reply here, or call us on 07 5228 3667,\n\nMonday to Friday, 9am to 5pm (Brisbane time).')
check('R4: in an email, the reply line wrapped over two paragraphs (the welcome foot\'s text part): passes', r == [], r)
r = msg('Hi Nicole, it is ready. ' + RL, kind='sms')
check('R4: the reply line in a TEXT is still a SHOULD (a text never says "Just reply here")', rules(r, 'SHOULD') == ['R4'], r)
r = page('<p>' + RL + '</p>', path='/app/settings.html', public=False)
check('R4: the reply line on a page is still a SHOULD (only emails)', 'R4' in rules(r, 'SHOULD'), r)
r = msg('Hi Nicole,\n\nJust reply here, or call us on 07 5228 3667.')
check('R4: in an email, a reply line without the hours is still a SHOULD', rules(r, 'SHOULD') == ['R4'], r)
r = msg('Hi Nicole,\n\nJust reply here, or call us on 07 5228 3667, any time.')
check('R4: in an email, a reply line with other hours is still a SHOULD', rules(r, 'SHOULD') == ['R4'], r)
r = msg('Hi Nicole,\n\n' + RL + '\n\n' + RL)
check('R4: the reply line twice in one email is still a MUST (the number twice)', 'R4' in rules(r, 'MUST'), r)
r = page('<a href="https://venueplay-api.dean.workers.dev/x">test</a>')
check('R5: a workers.dev link is a MUST', rules(r, 'MUST') == ['R5'], r)
check('R5: a .dev address in text is found too', rules(page('<p>Open staging.venueplay.dev now</p>')) == ['R5'])
check('R5: venueplay.com.au links pass', page('<a href="https://venueplay.com.au/help">help</a>') == [])
r = page('<p>Bingo, trivia and musical bingo nights.</p>')
check('R6: a list that leads with bingo is a SHOULD', rules(r, 'SHOULD') == ['R6'], r)
check('R6: trivia, musical bingo, bingo and raffles passes', page('<p>Trivia, musical bingo, bingo and raffles.</p>') == [])
check('R6: "musical bingo is not bingo, and trivia ..." is not a list', page('<p>Musical bingo is not bingo, and trivia is a quiz.</p>') == [])
r = page('<p>Lock in $2.50 a player.</p>')
check('R7: the offer price off the offer link is a MUST', rules(r, 'MUST') == ['R7'], r)
check('R7: the offer price ON the offer link passes', page('<p>Lock in $2.50 a player.</p>', path='/nsw.html') == [])
r = page('<p>Only $4 a player.</p>', path='/index.html')
check('R7: a price on the home page that is not a standard price is a MUST', rules(r, 'MUST') == ['R7'], r)
check('R7: $3 and $90 on the home page pass', page('<p>$3 a player, so 30 players is $90 a month.</p>', path='/index.html') == [])
r = page('<p>Win a $40 voucher.</p>')
check('R7: a figure on no list is a SHOULD', rules(r, 'SHOULD') == ['R7'], r)
check('R7: the page\'s allow list (with a why) lets a figure through', page('<p>Win a $40 voucher.</p>', allow={'/look.html': {'prices': ['$40'], 'why': 'test'}}) == [])
r = page('<p>Sign in by 31 December to keep $2.50 a player.</p>', path='/nsw.html')
check('R8: a sign-in date that is not the offer in force is a MUST', rules(r, 'MUST') == ['R8'], r)
check('R8: the offer in force\'s own date passes', page('<p>Sign in by 31 January to keep $2.50 a player.</p>', path='/nsw.html') == [])
check('R8: "the December offer" in January is a MUST', rules(page('<p>The December offer is here.</p>'), 'MUST') == ['R8'])
check('R8: an ended code (OFFER-NOV-2026) shown is a MUST', rules(page('<p>Use OFFER-NOV-2026.</p>'), 'MUST') == ['R8'])
check('R8: the code in force passes', page('<p>Use OFFER-JAN-2027.</p>') == [])
check('R8: "the NSW offer" (state wording) is a MUST', rules(page('<p>Get the NSW offer.</p>'), 'MUST') == ['R8'])
check('R8: a link to an /offer-<month> page that is not in force is a SHOULD', rules(page('<a href="/offer-oct">old</a>'), 'SHOULD') == ['R8'])
check('R8: the link to the month in force passes', page('<a href="/offer-jan">this month</a>') == [])
r = page('<p>Musical bingo needs a gaming permit in SA.</p>')
check('R9: musical bingo beside gaming words is EYES', rules(r, 'EYES') == ['R9'], r)
check('R9: "music nights" is a SHOULD', rules(page('<p>Join our music nights.</p>'), 'SHOULD') == ['R9'])
check('R9: musical bingo on its own passes', page('<p>Musical bingo is a quiz on a grid of songs.</p>') == [])
r = msg('Hi Nicole,\n\nThanks from Gflam Pty Ltd.')
check('R11: "Gflam" in a message is a MUST', rules(r, 'MUST') == ['R11'], r)
check('R11: "powered by Gflam" on a page is allowed (the rule is receipts and messages)', page('<p>powered by Gflam</p>') == [])
check('R12: "roster" is a MUST', rules(page('<p>Upload your roster.</p>'), 'MUST') == ['R12'])
check('R12: "the ACT" is a MUST', rules(page('<p>Venues in the ACT.</p>'), 'MUST') == ['R12'])
check('R12: "members list" and "ACT" pass', page('<p>Upload your members list. Venues in ACT.</p>') == [])
check('R16: a bare "Connected" is a SHOULD', rules(page('<div>Connected</div>'), 'SHOULD') == ['R16'])
check('R16: "connected with" in a sentence passes', page('<p>Any claim connected with the service.</p>') == [])
check('R17: "coming soon" is a SHOULD', rules(page('<p>Apps coming soon.</p>'), 'SHOULD') == ['R17'])
check('R17: "expires" is a SHOULD; day 27\'s approved "expires in 3 days" passes',
      rules(page('<p>Your link expires tonight.</p>'), 'SHOULD') == ['R17'] and page('<p>Your free month expires in 3 days.</p>') == [])
check('R17: a month that has passed is a SHOULD; an effective date is a record and passes',
      rules(page('<p>New in October 2026 for venues.</p>'), 'SHOULD') == ['R17'] and page('<p>Effective date: 1 October 2026</p>') == [])
check('R22: a test venue name on a public page is a MUST', rules(page('<p>Played at Test Alpha.</p>'), 'MUST') == ['R22'])
check('R22: a real-looking venue passes', page('<p>Played at the Royal Hotel.</p>') == [])
# review S5 (4 Dec): the misses the reviewer found, each now caught, and their keeps
check('R1: "VenuePlay.com.au" and "support@VenuePlay.com.au" in text are found',
      len([f for f in page('<p>Visit VenuePlay.com.au or write to support@VenuePlay.com.au</p>') if f['rule'] == 'R1']) == 2)
check('R1: "VENUE PLAY" is found; lowercase venueplay.com.au and "venue play" pass',
      rules(page('<p>VENUE PLAY nights</p>')) == ['R1'] and page('<p>Visit venueplay.com.au. Every venue play list.</p>') == [])
check('R2: an em dash written as a \\u2014 escape in a script string is found', rules(page('<script>x.textContent = "Trivia \\u2014 tonight";</script>')) == ['R2'])
check('R2: &mdash; inside an innerHTML string is found', rules(page('<script>x.innerHTML = "<b>Trivia</b> &mdash; tonight";</script>')) == ['R2'])
check('R2: a short script string "Bingo %s 7pm" is found (no two-word prose needed)' % DASH, rules(page('<script>t = "Bingo %s 7pm";</script>' % DASH)) == ['R2'])
check('R2: a lone dash in a table cell means "no value yet" and passes', page('<table><tr><td>%s</td></tr></table>' % DASH) == [])
for num in ('(07) 5555 1234', '(02) 9999 1234', '0413.345.678', '+61 (0) 413 345 678'):
    check('R3: "%s" is read as a phone number (MUST)' % num, rules(page('<p>Call %s today.</p>' % num), 'MUST') == ['R3'], page('<p>Call %s today.</p>' % num))
check('R3: "+61 7 5228 3667" is the support number (on a public page: the public-page MUST, not "another number")',
      [f['why'][:30] for f in page('<p>Call +61 7 5228 3667.</p>') if f['rule'] == 'R3'] == ['the support number on a public'])
check('R5: a <script src> on workers.dev is found', rules(page('<script src="https://x.dean.workers.dev/a.js"></script>')) == ['R5'])
check('R5: a workers.dev URL in an inline script string is found', rules(page('<script>var API = "https://vp-api.dean.workers.dev";</script>')) == ['R5'])
check('R8: "Queensland venues get the deal" is state wording (MUST)', rules(page('<p>Queensland venues get the deal.</p>'), 'MUST') == ['R8'])
check('R9: "musical bingo, 18+ only" is EYES', rules(page('<p>Musical bingo, 18+ only.</p>'), 'EYES') == ['R9'])
check('R17: an error that says a link "has expired" passes (it says what happened)', page('<p>This link has already been used or has expired.</p>') == [])

print('1b. LIVE PATHS land on the page FILE (review S1, S2)')
REAL_ALLOW = a2.load_allow(os.path.join(ROOT, 'tools', 'audit-a2-allow.json'))
for path, want in (('/', '/index.html'), ('/terms', '/terms.html'), ('/nsw', '/nsw.html'), ('/offer-jan', '/nsw.html'), ('/offer-dec-countdown', '/nsw.html'),
                   ('/gflam', '/nsw.html'), ('/coaster/', '/nsw.html'), ('/nsw/ABC123', '/nsw.html'), ('/offer-jan/ABC123', '/nsw.html'), ('/look/ABC', '/look.html'),
                   ('/home/ABC', '/index.html'), ('/help/', '/help.html'), ('index.html', '/index.html'), ('prospect/cancel/index.html', '/prospect/cancel/index.html')):
    check('%s is served from %s' % (path, want), a2.page_file(path) == want, a2.page_file(path))
for path in ('/offer-dec-countdown', '/gflam', '/coaster', '/nsw/ABC123', '/offer-jan/ABC123', '/offer-feb'):
    check('%s is the offer link: the offer price there passes' % path,
          a2.lint_page('<p>Lock in $2.50 a player.</p>', a2.ctx_for(path, 'venueplay', {}, JAN, TODAY), path) == [])
check('/look is not the offer link (the offer price there is a MUST without its allow entry)', rules(page('<p>$2.50 a player</p>', path='/look'), 'MUST') == ['R7'])
check('live "/" with the $5,000 SA prize limit: the allow list (keyed index.html) applies, no finding',
      a2.lint_page('<p>Up to $5,000 in prizes.</p>', a2.ctx_for('/', 'venueplay', REAL_ALLOW, JAN, TODAY), '/') == [])
check('live "/" still judges any other price as the home page (MUST)', rules(a2.lint_page('<p>$4 a player</p>', a2.ctx_for('/', 'venueplay', REAL_ALLOW, JAN, TODAY), '/'), 'MUST') == ['R7'])
check('live "/terms" with $2.50: the allow list (keyed terms.html) applies, no finding',
      a2.lint_page('<p>Offer pricing is $2.50 a player.</p>', a2.ctx_for('/terms', 'venueplay', REAL_ALLOW, JAN, TODAY), '/terms') == [])
check('every allow list entry has a why (the look.html offer card among them)', all(v.get('why') for v in REAL_ALLOW.values()) and '/look.html' in REAL_ALLOW)
# 5 Dec 2026 (main order 1143): the host plan price on /hosts and the sample prizes/ads on /training are true prices, not
# offers. Judged on the REAL page files: without the entry each page has its R7 findings, with it none, and the entry lets
# through ONLY its own figures.
def _real(rel):
    return open(os.path.join(ROOT, 'venueplay', rel), encoding='utf-8').read()
def _r7(html, path, allow):
    return [f for f in a2.lint_page(html, a2.ctx_for(path, 'venueplay', allow, JAN, TODAY), path) if f['rule'] == 'R7']
HOSTS, TRAINING = _real('hosts.html'), _real('training.html')
check('/hosts: the real page WITHOUT its allow entry has the $2.50 host price as an R7 MUST (description, cost line, and the 10-team example on the cost line with its $25 a SHOULD: Dean, 13 Dec 2026)',
      [f['severity'] for f in _r7(HOSTS, '/hosts', {})] == ['MUST', 'MUST', 'MUST', 'SHOULD'], _r7(HOSTS, '/hosts', {}))
check('/hosts: with the real allow list ($2.50, host plan, VPH_TEAM_RATE_CENTS) no R7 finding', _r7(HOSTS, '/hosts', REAL_ALLOW) == [], _r7(HOSTS, '/hosts', REAL_ALLOW))
check('/hosts: the entry lets through $2.50 only (the $2.30 offer yearly rate there is still a MUST)',
      rules(a2.lint_page('<p>$2.30 a team a month</p>', a2.ctx_for('/hosts', 'venueplay', REAL_ALLOW, JAN, TODAY), '/hosts'), 'MUST') == ['R7'])
check('/training: the real page WITHOUT its allow entry has 3 R7 SHOULDs ($50, $18, $1,240 samples)',
      sorted(f['severity'] for f in _r7(TRAINING, '/training', {})) == ['SHOULD'] * 3, _r7(TRAINING, '/training', {}))
check('/training: with the real allow list (sample prices, not offers) no R7 finding', _r7(TRAINING, '/training', REAL_ALLOW) == [], _r7(TRAINING, '/training', REAL_ALLOW))
check('/training: the entry lets through its samples only (an offer price there is still a MUST)',
      rules(a2.lint_page('<p>$2.50 a player</p>', a2.ctx_for('/training', 'venueplay', REAL_ALLOW, JAN, TODAY), '/training'), 'MUST') == ['R7'])

print('2. THE FIXTURE PAGES')
out = io.StringIO()
with tempfile.TemporaryDirectory() as td:
    js = os.path.join(td, 'good.json')
    with contextlib.redirect_stdout(out):
        rc = a2.main(['a2', '--dir', os.path.join(FIX, 'good'), '--offer', 'OFFER-JAN-2027', '--date', '2026-12-04', '--json', js])
    d = json.load(open(js))
check('the good pages: exit 0 and no finding at all', rc == 0 and d['findings'] == [], (rc, d['findings']))
check('the good pages: both read', d['pages'] == 2, d['pages'])
with tempfile.TemporaryDirectory() as td:
    js = os.path.join(td, 'bad.json')
    with contextlib.redirect_stdout(io.StringIO()):
        rc = a2.main(['a2', '--dir', os.path.join(FIX, 'bad'), '--offer', 'OFFER-JAN-2027', '--date', '2026-12-04', '--json', js])
    d = json.load(open(js))
got = rules(d['findings'])
want = ['R1', 'R12', 'R16', 'R17', 'R22', 'R3', 'R5', 'R6', 'R7', 'R8', 'R9']
check('the bad page: exit 1 (a MUST)', rc == 1, rc)
check('the bad page: every rule it carries is found (%s)' % ', '.join(want), all(w in got for w in want), got)
check('the bad page: the support number in its script string is found as JS-written text',
      any(f['rule'] == 'R3' and f['snippet'].startswith('[script]') for f in d['findings']), [f for f in d['findings'] if f['rule'] == 'R3'])
check('the bad page: each finding has rule, name, url, line, snippet, severity',
      all(set(('rule', 'name', 'url', 'line', 'snippet', 'severity')) <= set(f) and f['line'] for f in d['findings']))
with tempfile.TemporaryDirectory() as td:
    shutil.copy(os.path.join(FIX, 'good', 'index.html'), os.path.join(td, 'index.html'))
    p = os.path.join(td, 'index.html')
    text = open(p).read().replace('First month free.', 'First month free %s really.' % DASH)
    open(p, 'w').write(text)
    with contextlib.redirect_stdout(io.StringIO()):
        rc = a2.main(['a2', '--dir', td, '--offer', 'OFFER-JAN-2027', '--date', '2026-12-04'])
check('a good page with one em dash added: exit 1', rc == 1, rc)
off = a2.offer_from_tree(ROOT, datetime.datetime(2026, 12, 4, 10, tzinfo=a2.BNE))
check('the offer in force from this tree\'s vp-offer.js (jsc, no network) on 4 Dec 2026 is a real offer code and day',
      bool(a2.CODE_RX.search(off.get('code') or '')) and bool(off.get('day')), off)
check('--offer OFFER-FEB-2027 means sign in by 28 February', a2.offer_from_code('OFFER-FEB-2027') == {'code': 'OFFER-FEB-2027', 'day': '28 February'})
with tempfile.TemporaryDirectory() as td:
    allow = os.path.join(td, 'allow.json')
    json.dump({'pages': {'/x.html': {'prices': ['$40']}}}, open(allow, 'w'))
    with contextlib.redirect_stdout(io.StringIO()):
        rc = a2.main(['a2', '--dir', os.path.join(FIX, 'good'), '--offer', 'OFFER-JAN-2027', '--allow', allow])
check('an allow list entry with no "why" stops the run (exit 2), never a quiet pass', rc == 2, rc)

print('3. LIVE SAFETY (a stand-in network)')
for url, why in [('https://example.com/', 'another host'), ('http://venueplay.com.au/', 'http'), ('https://venueplay.com.au:8443/', 'a port'),
                 ('https://me:pw@venueplay.com.au/', 'a user'), ('https://venueplay.com.au.evil.example/', 'a look-alike host'),
                 ('https://venueplay.com.au/s/ABCDEFGHJKMN', 'a /s/ sign-in link'), ('https://api.venueplay.com.au/stop/abc', 'a /stop/ link'),
                 ('https://api.venueplay.com.au/cancel?f=x&t=y', 'a cancel link'), ('https://venueplay.com.au/unsubscribe?e=a', '/unsubscribe'),
                 ('https://venueplay.com.au/look?t=abc', 'a t= token'),
                 ('https://evilvenueplay.com.au/', 'a host that only ENDS in our name'), ('https://staging.venueplay.com.au/', 'a subdomain not on the list'),
                 ('https://venueplay.com.au.evil.com/', 'our name as a subdomain'), ('https://venueplay.com.au:0/', 'port 0'), ('https://venueplay.com.au:443/', 'an explicit port'),
                 ('https://venueplay.com.au//s/abc', 'a doubled slash before /s/'), ('https://venueplay.com.au/%2fs/abc', 'an encoded slash before s/'),
                 ('https://venueplay.com.au/%2573/abc', 'a twice-encoded s'), ('https://api.venueplay.com.au/prospect/cancel', 'the api cancel route with no token'),
                 ('https://api.venueplay.com.au/x/stop/abc', '/stop/ further down a path'), ('https://venueplay.com.au/look?a=1;t=2', 'a ;t= in the query'),
                 ('https://venueplay.com.au/look;t=abc', 'a ;t= path parameter'), ('https://venueplay.com.au/look%3Ft=abc', 'an encoded ? before t='),
                 ('https://venueplay.com.au/./s/x', 'a ./ segment before s/'), ('https://venueplay.com.au/x/../s/x', 'a ../ that lands on /s/'),
                 ('https://venueplay.com.au/%2e/s/x', 'an encoded ./'), ('https://venueplay.com.au/%2e%2e/s/x', 'an encoded ../'),
                 ('https://venueplay.com.au/help/..%5cs/x', 'an encoded backslash ..')]:
    try:
        a2.check_url(url)
        check('refused: %s (%s)' % (url, why), False, 'allowed')
    except a2.Refused:
        check('refused: %s (%s)' % (url, why), True)
# 13 Dec (re-check B TIDY 2, row 724; same as 6452160f3): token keys in the shapes a form reader or a framework reads as the same key
for tail in ('/help?+t=1', '/help?t[]=1', '/help?t%5B%5D=1', '/help?token[0]=1', '/help?a=1&++code=2', '/help?key[][]=1', '/help;t[]=1'):
    try:
        a2.check_url('https://venueplay.com.au' + tail)
        check('refused (token key shape): %s' % tail, False, 'allowed')
    except a2.Refused as x:
        check('refused (token key shape): %s' % tail, 'token route' in str(x), str(x))
for tail in ('/help?tab=1', '/help?ta[]=1', '/help?q=t', '/help?x[t]=1'):
    check('still allowed (token key shape): %s' % tail, a2.check_url('https://venueplay.com.au' + tail) == 'https://venueplay.com.au' + tail)
for url in ('https://venueplay.com.au/', 'https://www.venueplay.com.au/help', 'https://api.venueplay.com.au/help/config', 'https://partyplay.com.au/', 'https://www.partyplay.com.au/start'):
    check('allowed: %s' % url, a2.check_url(url) == url)

CALLS = []


def fake_get(url):
    CALLS.append(url)
    if url.endswith('/old'):
        return 301, {'location': '/offer-jan'}, ''
    if url.endswith('/away'):
        return 302, {'location': 'https://evil.example/'}, ''
    if url.endswith('/config'):
        return 200, {}, json.dumps({'help': {'line': 'Call VenuePlay on 0499 111 222.'}})
    return 200, {}, '<html><body><p>Trivia, musical bingo, bingo and raffles.</p></body></html>'


class FakeClock:
    def __init__(self):
        self.t, self.slept = 100.0, []

    def clock(self):
        return self.t

    def sleep(self, s):
        self.slept.append(round(s, 3))
        self.t += s


CALLS[:] = []


def dots_get(u):
    CALLS.append(u)
    return (301, {'location': '/x/../s/abc'}, '') if u.endswith('old-dots') else (200, {}, '')


f, n, errs = a2.run_urls(['https://venueplay.com.au/old-dots'], {}, JAN, TODAY, limiter=a2.RateLimit(0), getter=dots_get)
check('a redirect to a dot-segment path is refused and NOT fetched', CALLS == ['https://venueplay.com.au/old-dots'] and errs and 'refused' in errs[0], (CALLS, errs))
CALLS[:] = []
with contextlib.redirect_stdout(io.StringIO()):
    rc = a2.main(['a2', 'https://venueplay.com.au/', 'https://example.com/x', '--offer', 'OFFER-JAN-2027'], getter=fake_get)
check('a list with one unknown host: exit 2 and NOT ONE request (every URL is checked first)', rc == 2 and CALLS == [], (rc, CALLS))
fc = FakeClock()
CALLS[:] = []
with contextlib.redirect_stdout(io.StringIO()):
    f, n, errs = a2.run_urls(['https://venueplay.com.au/a', 'https://venueplay.com.au/b', 'https://venueplay.com.au/old'], {}, JAN, TODAY,
                             limiter=a2.RateLimit(1.0, fc.clock, fc.sleep), getter=fake_get)
check('rate limit: 4 requests (a redirect counts) and a 1 s wait before each after the first', len(CALLS) == 4 and fc.slept == [1.0, 1.0, 1.0], (CALLS, fc.slept))
check('a redirect inside our hosts is followed to its page', CALLS[-1] == 'https://venueplay.com.au/offer-jan' and errs == [], (CALLS, errs))
CALLS[:] = []
f, n, errs = a2.run_urls(['https://venueplay.com.au/away'], {}, JAN, TODAY, limiter=a2.RateLimit(0, fc.clock, fc.sleep), getter=fake_get)
check('a redirect to another host is refused and NOT fetched (said as not read)', CALLS == ['https://venueplay.com.au/away'] and errs and 'refused' in errs[0], (CALLS, errs))
f, n, errs = a2.run_urls(['https://api.venueplay.com.au/help/config'], {}, JAN, TODAY, limiter=a2.RateLimit(0, fc.clock, fc.sleep), getter=fake_get)
check('a JSON answer from the API is read string by string (R1 and R3 found in /help/config)', rules(f) == ['R1', 'R3'], f)

SENT = {}


class FakeConn:
    def __init__(self, host, timeout=None, **k):
        SENT['host'], SENT['timeout'], SENT['extra'] = host, timeout, k

    def request(self, method, path, body=None, headers=None):
        SENT.update(method=method, path=path, body=body, headers=dict(headers or {}))

    def getresponse(self):
        class R:
            status = 200

            def getheaders(self):
                return [('Content-Type', 'text/html')]

            def read(self, n):
                return b'<p>ok</p>'
        return R()

    def close(self):
        SENT['closed'] = True


class BigConn(FakeConn):
    def getresponse(self):
        class R:
            status = 200

            def getheaders(self):
                return []

            def read(self, n=None):
                return b'a' * (6 * 1024 * 1024 if n is None else min(n, 6 * 1024 * 1024))
        return R()


import http.client
real_conn = http.client.HTTPSConnection
http.client.HTTPSConnection = BigConn
try:
    st, hd, big = a2.http_get('https://venueplay.com.au/huge')
finally:
    http.client.HTTPSConnection = real_conn
check('a 6 MB page comes back cut at the 5 MB cap', len(big) == a2.MAX_BYTES, len(big))
http.client.HTTPSConnection = FakeConn
try:
    st, hd, body = a2.http_get('https://venueplay.com.au/help?x=1')
finally:
    http.client.HTTPSConnection = real_conn
check('the GET: method GET, no body, the path and query', SENT.get('method') == 'GET' and SENT.get('body') is None and SENT.get('path') == '/help?x=1', SENT)
check('the GET: User-Agent "venueplay-audit"', SENT['headers'].get('User-Agent') == 'venueplay-audit', SENT['headers'])
check('the GET: no Cookie and no Authorization header', not any(k.lower() in ('cookie', 'authorization') for k in SENT['headers']), SENT['headers'])
check('the GET: a 10 s timeout, and the connection is closed', SENT.get('timeout') == 10 and SENT.get('closed'), SENT)

NET[:] = []
CALLS[:] = []
real_get = a2.http_get
a2.http_get = fake_get
try:
    with contextlib.redirect_stdout(io.StringIO()):
        rc = a2.main(['a2', '--dir', os.path.join(FIX, 'good'), '--offer', 'OFFER-JAN-2027'])
finally:
    a2.http_get = real_get
check('--dir: no network call at all (no socket function called, no GET)', NET == [] and CALLS == [] and rc == 0, (NET, CALLS, rc))
saved = socket.create_connection
def _try_all_ways():
    # each of the three ways out, inside the guard; the guard's OWN words, never this test's (5 Dec 2026: 'no network' and 'A2'
    # are in this suite's own refusal too, so the old check stayed green with the guard's create_connection line deleted)
    out = {}
    s_ = socket.socket()
    try:
        for name, go in (('create_connection', lambda: socket.create_connection(('venueplay.com.au', 443))),
                         ('getaddrinfo', lambda: socket.getaddrinfo('venueplay.com.au', 443)),
                         ('connect', lambda: s_.connect(('203.0.113.1', 443)))):
            try:
                go()
                out[name] = 'connected'
            except OSError as x:
                out[name] = str(x)
    finally:
        s_.close()
    return out
with a2.NoNetwork():
    inside = _try_all_ways()
check('--dir refuses every socket while it reads (its own guard, not only this test\'s: create_connection, getaddrinfo, connect)',
      inside == {k: 'audit A2 --dir: no network' for k in ('create_connection', 'getaddrinfo', 'connect')}, inside)
check('and puts the socket functions back after', socket.create_connection is saved)

def mixed_get(url):
    CALLS.append(url)
    if url.endswith('/down'):
        return 500, {}, ''
    return 200, {}, '<html><body><p>Welcome to VenuePlay.</p></body></html>'


o = io.StringIO()
with contextlib.redirect_stdout(o):
    rc4 = a2.main(['a2', 'https://venueplay.com.au/a', 'https://venueplay.com.au/down', '--offer', 'OFFER-JAN-2027'], getter=mixed_get, limiter=a2.RateLimit(0))
    rc3 = a2.main(['a2', 'https://venueplay.com.au/down', '--offer', 'OFFER-JAN-2027'], getter=mixed_get, limiter=a2.RateLimit(0))
check('a MUST AND a page not read: exit 4 (the unread page is not hidden behind exit 1), NOT READ section printed', rc4 == 4 and '\nNOT READ (1 page' in o.getvalue(), (rc4, o.getvalue()[-300:]))
check('only a page not read: exit 3', rc3 == 3, rc3)

print('4. THE COMMAND LINE')
for args in (['-h'], ['--help'], ['--dir'], ['--bogus'], ['--bogus', '--dir', FIX], ['--dir', FIX, '-h'], ['--dir', FIX, 'https://venueplay.com.au/'], [], ['--site', 'other', '--dir', FIX]):
    CALLS[:] = []
    o = io.StringIO()
    with contextlib.redirect_stdout(o):
        rc = a2.main(['a2'] + args, getter=fake_get)
    check('%s: usage, exit 2, nothing read or fetched' % (' '.join(args) or '(nothing)'), rc == 2 and 'AUDIT A2' in o.getvalue() and CALLS == [], (rc, o.getvalue()[:80]))

print('\n%d checks: %d passed, %d failed' % (ran, ran - bad, bad))
# 5 Dec 2026: the line above is not one the ONE pass judge reads (tools/passwording.py), so prove-checks called this suite red
# even unbroken and every A2 row was "proven" whatever it broke. The house line, last, only on a clean run.
if not bad:
    print('ALL %d CHECKS PASSED' % ran)
sys.exit(1 if bad else 0)
