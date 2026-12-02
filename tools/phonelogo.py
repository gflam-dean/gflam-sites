"""phonelogo.py: DOES A PLAYER'S PHONE AT A VENUE WITH A LOGO GET THAT LOGO? (INBOX 1023/1024, 2 Dec 2026)

Dean, 2 Dec 2026: "how did that pass your testing?" The phone header has painted the venue's uploaded logo
since 20 Aug, IF the game Worker's POST /join/info answer carries logo_url. The Worker half that adds logo_url
(57a9f853f) was left on fix/audit-40 and never merged, so the live Worker has never sent one, and every phone
showed the venue's name as text. INBOX 1023 (queue/phone-logo-2dec) ships the Worker half (joinInfoWithLogo) and
moves the three pages (play.html, app/trivia/play.html, app/musical/play.html) to one shared painter:
`VPVenueLogo.phoneHeader($("venueLogo"), $("hdrVenueName"), r&&r.logo_url, r&&r.venue_name)` (app/vp-venuelogo.js).
This check ships in the SAME release as that fix, never before it (builds/ROUTINE.md). Every test that touched the phone header stayed green because each one
handed the page a /join/info answer WITH a logo_url, built by hand, that the real Worker never sends
(builds/why-phone-logo-missed-2dec.md).

So this asks LIVE what a real phone asks, for a venue known to have an uploaded logo, and fails unless:
  1. the venue's public TV feed (GET /screen?venue=SLUG) says it has a logo (otherwise nothing is being
     checked, which is its own red: "the check venue has no logo any more")
  2. the phone's own question (POST /join/info {code}, the code the TV feed shows) answers that SAME logo_url
  3. that logo address answers 200 with an image content type
  4. the live phone page still hands r.logo_url for #venueLogo to VPVenueLogo.phoneHeader (so a page that stops
     reading it is red too)

Everything here is READ ONLY and anonymous: /screen and /join/info are the two questions every TV and every
phone in a room asks; neither signs in or writes (handleScreen, handleJoinInfo in venueplay-game.js read only).
No network code lives in this file: the caller hands in the fetchers (tools/verify-live.py on live, the stubs in
tools/phonelogo.test.py and verify-live.py --prove offline), so the logic is proven without touching production.
"""
import re

GAME = 'https://game.venueplay.com.au'
SITE = 'https://venueplay.com.au'

# THE VENUES WITH A REAL UPLOADED LOGO TO CHECK. test-charlie is "Your Local" (the live test venue Dean and
# main run every real night on; its logo was uploaded for the December posts). Add a venue only once it has a
# logo on its TV; a venue that loses its logo makes this check red on purpose ("nothing was checked").
LOGO_VENUES = [('test-charlie', 'Your Local')]

# The phone pages and the line in each that paints the header logo from /join/info. If a page stops handing
# r.logo_url for #venueLogo to the shared painter, the phone cannot show the logo whatever the Worker sends.
# The pattern is the REAL call on all three pages after INBOX 1023 (phonelogo.test.py matches it against each page in
# the tree), tolerating spaces and either quote: VPVenueLogo.phoneHeader($("venueLogo"), <name el>, r&&r.logo_url, ...
# The pre-1023 inline line (`lg.src=r.logo_url`) is NOT accepted: the check follows the code that ships with it.
PHONE_PAGES = ['/play', '/app/trivia/play', '/app/musical/play']
PAINT = re.compile(r'VPVenueLogo\s*\.\s*phoneHeader\s*\(\s*\$\(\s*(["\'])venueLogo\1\s*\)\s*,'
                   r'[^,\n]{1,80},\s*r\s*&&\s*r\s*\.\s*logo_url\s*[,)]')


def _s(v):
    return v.strip() if isinstance(v, str) else ''


def check_venue(slug, name, get_json, post_json, get_head, get_text):
    """Returns a list of rows (ok, text, why) for one venue. Never raises: a fetch that fails is a red row.

    get_json(url) -> (status, obj)          post_json(url, body) -> (status, obj)
    get_head(url) -> (status, content_type)  get_text(url) -> (status, text)
    """
    rows = []

    def row(ok, text, why=''):
        rows.append((bool(ok), text, why))
        return ok

    try:
        st, scr = get_json('%s/screen?venue=%s' % (GAME, slug))
    except Exception as e:
        st, scr = 0, None
        err = str(e)[:80]
    else:
        err = ''
    scr = scr if isinstance(scr, dict) else {}
    tv_logo, code = _s(scr.get('logo_url')), _s(scr.get('join_code'))
    if not row(st == 200 and scr.get('exists') and tv_logo and code,
               '%s (%s): the TV feed shows an uploaded logo and a join code' % (name, slug),
               'GET /screen answered %s%s, logo_url %r, join_code %r. With no logo on the TV there is nothing '
               'to check: pick another LOGO_VENUES venue, never drop the check' % (st, (' ' + err) if err else '', tv_logo, code)):
        return rows

    try:
        st2, info = post_json('%s/join/info' % GAME, {'code': code})
    except Exception as e:
        st2, info = 0, {'_err': str(e)[:80]}
    info = info if isinstance(info, dict) else {}
    phone_logo = _s(info.get('logo_url'))
    row(st2 == 200 and phone_logo == tv_logo,
        '%s: a player phone is SENT the venue\'s logo (POST /join/info logo_url is the TV\'s logo)' % name,
        'POST /join/info answered %s with logo_url %r (the TV has %r). With no logo_url the phone header '
        'shows the name as text' % (st2, phone_logo or info.get('_err') or None, tv_logo))

    target = phone_logo or tv_logo
    try:
        st3, ctype = get_head(target)
    except Exception as e:
        st3, ctype = 0, str(e)[:60]
    row(st3 == 200 and _s(ctype).lower().startswith('image/'),
        '%s: the logo address answers 200 with a picture' % name,
        '%s answered %s %s' % (target, st3, ctype))
    return rows


def check_pages(get_text):
    """One row per phone page: the live page still hands r.logo_url for #venueLogo to VPVenueLogo.phoneHeader."""
    rows = []
    for p in PHONE_PAGES:
        try:
            st, text = get_text(SITE + p)
        except Exception as e:
            st, text = 0, str(e)[:80]
        rows.append((st == 200 and bool(PAINT.search(text or '')),
                     'the live phone page %s paints the venue logo from /join/info into its header' % p,
                     'GET %s answered %s; the line that paints #venueLogo from r.logo_url (VPVenueLogo.phoneHeader) %s'
                     % (p, st, 'is there' if PAINT.search(text or '') else 'is NOT there')))
    return rows


def run(get_json, post_json, get_head, get_text, venues=None):
    """Every row for every LOGO_VENUES venue, then the pages. A list of (ok, text, why)."""
    rows = []
    for slug, name in (venues if venues is not None else LOGO_VENUES):
        rows += check_venue(slug, name, get_json, post_json, get_head, get_text)
    if not (venues if venues is not None else LOGO_VENUES):
        rows.append((False, 'at least one venue with an uploaded logo is checked', 'LOGO_VENUES is empty'))
    rows += check_pages(get_text)
    return rows


# ---------------------------------------------------------------------------------------- offline proof
# The shapes the real Worker answers (venueplay-game.js handleScreen, and handleJoinInfo through joinInfoWithLogo):
# phonelogo.test.py runs the REAL handlers under jsc (tools/phonelogo-realbody.js) and fails if these field sets
# drift from them. join_info_has_logo=False is the live shape before INBOX 1023 (no logo_url at all).
STUB_LOGO = 'https://ijkzgmdtwtgfkedqspxm.supabase.co/storage/v1/object/public/venue-logos/v1/logo.png'
PAINT_LINE = ('      try{ VPVenueLogo.phoneHeader($("venueLogo"), $("hdrVenueName"), r&&r.logo_url, r&&r.venue_name); }'
              'catch(e){ try{ $("venueLogo").classList.add("hidden"); var vn=$("hdrVenueName"); if(r&&r.venue_name) '
              'vn.textContent=r.venue_name; vn.classList.remove("hidden"); }catch(e2){} }   // the uploaded logo, else the '
              'name; a logo that fails to load puts the name back (INBOX 1023)')


def stubs(join_info_has_logo=True, tv_has_logo=True, image_type='image/png', page_paints=True, image_status=200):
    """Four fetchers answering like live, with switches for each way the phone can end up showing text."""
    def get_json(url):
        return 200, {'exists': True, 'name': 'Your Local', 'join_code': 'ABCDEF',
                     'logo_url': STUB_LOGO if tv_has_logo else '', 'slides': []}

    def post_json(url, body):
        out = {'format': '', 'room_code': '', 'channel': '', 'venue_name': 'Your Local', 'paper_bingo': False,
               'paper_reason': '', 'age_gate': False, 'collect': {'first_name': True}}
        if join_info_has_logo and body.get('code') == 'ABCDEF':
            out['logo_url'] = STUB_LOGO
        return 200, out

    def get_head(url):
        return image_status, image_type

    def get_text(url):
        return 200, '<html>\n' + (PAINT_LINE if page_paints else '      try{ }catch(e){}') + '\n</html>'

    return get_json, post_json, get_head, get_text


def prove():
    """(name, expected_green, rows) for the cases --prove and the suite run. No network."""
    cases = [
        ('fixed Worker: /join/info carries the logo', True, {}),
        ('TODAY\'S LIVE SHAPE: /join/info has no logo_url', False, {'join_info_has_logo': False}),
        ('the check venue lost its logo (nothing to check)', False, {'tv_has_logo': False}),
        ('the logo address answers a web page, not a picture', False, {'image_type': 'text/html'}),
        ('the logo address is gone (404)', False, {'image_status': 404}),
        ('a phone page stopped handing r.logo_url to VPVenueLogo.phoneHeader', False, {'page_paints': False}),
    ]
    out = []
    for name, want, kw in cases:
        rows = run(*stubs(**kw))
        out.append((name, want, rows))
    return out
