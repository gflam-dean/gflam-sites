#!/usr/bin/env python3
"""HQ > ONE VENUE PAGE IN A REAL BROWSER (Jobs row 335, fix/hq-one-venue-port-11dec, written 14 Dec 2026).

The one venue page (venueplay/app/vp-venue-hq.js, opened from hq.html by a venue's name or hq.html#venue=<id>) had only
ever been seen in jsc (tools/test-hq-venue-page.js, a fake DOM). This opens the REAL hq.html in headless Chrome
(tools/browser-rig/admin_site.py, the REAL billing Worker in jsc behind a pipe, the hq_scenario business) and uses it:

  owner 1280  open Deepwater Hotel from its name in Venues: the page, its address #venue=<id>, all ten blocks, open on a
              laptop; Billing and Nights drawn from the Worker; the account contact's Call link is tel: with digits and +
              only (the number on file is typed with brackets, dashes and spaces); the account email shows;
              Show logins shows the login's WHOLE mobile and the Worker writes exactly ONE login_mobiles_viewed audit row;
              Back returns to the list, empties the page and takes #venue= off the address;
              a reload on #venue=<id> opens the page again; a tab tap (Live now) leaves it, empties it and takes #venue=
              off, so the next reload opens the list, not the page; no sideways scroll, no script error
  bad hash    #venue=<an id that is no venue> and #venue=<markup> open nothing, run nothing, no script error
  owner 390   the page opens from the name on a phone with every block COLLAPSED (tap to open one), no sideways scroll,
              Back returns, no script error
  staff       a staff HQ login (vp_platform_admins.role 'staff', read by the page AND the Worker): the page opens, but
              Billing, Nights, Games, Journey and Logins each say they are for owner and accounts, no account contact,
              no Call link, no account email, no mobile; and the page NEVER ASKS for them: no /admin/venue-history,
              /admin/venue-detail (the venue's own, not billing_only), /admin/logins, /admin/journey-venue,
              /admin/venue-contacts or /admin/accounts request in the whole staff session; at 1280 and at 390
  controls    each detector is shown able to go red: the request detector finds those six reads in the OWNER session;
              the Call link rule refuses the raw number as typed; the sideways detector sees a planted 3000px box; the
              script error detector sees a planted error; the restricted-words detector finds the owner's account email

Takes the heavy lock first (VP_WAIT_LOCK seconds to wait): one Chrome suite at a time.

    python3 tools/hq-one-venue-in-chrome.test.py
"""
import json, os, re, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
import gatelib  # noqa: E402
import admin_site, hq_scenario  # noqa: E402
from hq_scenario import vid, DEEP  # noqa: E402

PASS, FAIL = [0], [0]

if not gatelib.hold_lock_or_refuse('hq-one-venue-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
    print('REFUSED: another live Chrome run holds /tmp/vp-heavy.lock')
    sys.exit(3)


def ok(label, good, detail=''):
    if good:
        PASS[0] += 1
        print('  ok   %s' % label)
    else:
        FAIL[0] += 1
        print('  FAIL %s%s' % (label, ('  (%s)' % (str(detail)[:400],)) if detail != '' else ''))
    sys.stdout.flush()


# vp_platform_admins is read LIVE from the Worker's database, so the page's role (vp-session.js) and the Worker's role
# (vpaRequireAdmin) are the same row: reseeding it to 'staff' makes both staff. vp_admin_audit live as the other HQ suites.
S = admin_site.Site(extra_db=hq_scenario.extra_db(), live_tables=['vp_admin_audit', 'vp_platform_admins'])
hq_scenario.seed(S)
W = S.W
UID = W.info['uid']

# The account contact on file, typed the way people type it: brackets, a dash, spaces. The Call link must be digits and +.
RAW_MOBILE = '(+61) 400-111 333'
TEL = 'tel:+61400111333'
_f = W.table('venueplay_founding')
for _r in _f:
    if _r.get('id') == 'f1':
        _r['mobile'] = RAW_MOBILE
W.seed('venueplay_founding', _f)
# One login on Deepwater Hotel with an email and a mobile, so Show logins has a whole number to show.
LOGIN = '42000000-0000-4000-8000-000000000001'
W.seed('auth', (W.table('auth') or []) + [{'id': LOGIN, 'phone': '61400111222', 'email': 'deep.owner@example.com'}])
W.seed('vp_venue_staff', [{'auth_user_id': LOGIN, 'venue_id': DEEP, 'role': 'owner'}])
WHOLE = '0400 111 222'
ACCOUNT_EMAIL = 'deep@example.com'      # hq_scenario.ACCOUNTS f1
BLOCKS = ['account', 'billing', 'people', 'settings', 'nights', 'games', 'feedback', 'help', 'journey', 'history']
TEL_OK = re.compile(r'^tel:\+?\d{9,15}$')
# The reads a staff login must never send (each is owner and accounts only at the Worker).
RESTRICTED = ('/admin/venue-history', '/admin/logins', '/admin/journey-venue', '/admin/venue-contacts', '/admin/accounts')


def js(sid, e):
    return S.js(sid, e)


def click(sid, sel):
    return js(sid, '(function(){var b=document.querySelector(%s); if(!b) return false; b.scrollIntoView({block:"center"}); b.click(); return true;})()' % json.dumps(sel))


def loaded(sid):
    return S.until(sid, 'document.querySelectorAll("#venueRows tr").length > 0', 25)


def open_from_name(sid):
    """Tap the venue's NAME in HQ > Venues, as a person does, and wait for its page."""
    click(sid, '#venueRows button.vnopen[data-vpage="%s"]' % DEEP)
    return S.until(sid, '!!document.querySelector("#paneVenue .vvname")', 10)


def page_state(sid):
    return js(sid, '(function(){var p=document.getElementById("paneVenue"), l=document.getElementById("paneVenues"), n=p&&p.querySelector(".vvname");'
                   'return {venueShown: !!p && !p.classList.contains("hidden"), venueEmpty: !!p && p.innerHTML==="", name: n ? n.textContent : null,'
                   'listShown: !!l && !l.classList.contains("hidden"), hash: location.hash};})()') or {}


def blocks(sid):
    return js(sid, '[].map.call(document.querySelectorAll("#paneVenue details.vvsec"), function(d){return {k:d.getAttribute("data-vvsec"), open:d.open};})') or []


def body(sid, key):
    return js(sid, '(function(){var b=document.querySelector(\'#paneVenue [data-vvbody="%s"]\'); return b ? b.textContent : null;})()' % key)


def text(sid):
    return js(sid, '(document.getElementById("paneVenue")||{}).textContent||""') or ''


def sideways(sid):
    return js(sid, 'document.documentElement.scrollWidth > window.innerWidth + 1')


def errs(sid):
    return js(sid, 'JSON.stringify(window.__errs||[])')


def reload(sid):
    S.B.call('Page.reload', {}, session=sid)
    time.sleep(1)
    return loaded(sid)


def paths_since(n0):
    return [c[0] for c in W.calls[n0:]]


def restricted_asked(n0):
    """Every owner-and-accounts-only read in W.calls since n0: the six the staff page must never send."""
    out = []
    for p in paths_since(n0):
        base = p.split('?', 1)[0]
        if base in RESTRICTED or (base == '/admin/venue-detail' and 'billing_only' not in p):
            out.append(p)
    return out


def audit_views():
    return [r for r in W.table('vp_admin_audit') if r.get('action') == 'login_mobiles_viewed' and r.get('target') == 'venue:' + DEEP]


try:
    print('\n1. OWNER AT 1280: open a venue from its name')
    n_owner = len(W.calls)
    tid, sid = S.open('/app/hq.html?as=admin', 1280, 900)
    loaded(sid)
    time.sleep(2)   # the account contacts and the prospects list arrive on their own; the People block redraws for each
    ok('the venue\'s name in HQ > Venues is a button that opens its page',
       bool(open_from_name(sid)) and page_state(sid).get('name') == 'Deepwater Hotel', page_state(sid))
    st = page_state(sid)
    ok('the page is shown, the list is hidden, and the address is #venue=<its id>',
       st.get('venueShown') is True and st.get('listShown') is False and st.get('hash') == '#venue=' + DEEP, st)
    bl = blocks(sid)
    ok('all ten blocks are on the page, in order', [b['k'] for b in bl] == BLOCKS, bl)
    ok('on a laptop every block opens', len(bl) == 10 and all(b['open'] for b in bl), bl)
    S.until(sid, '/Open Billing/.test((document.querySelector(\'#paneVenue [data-vvbody="billing"]\')||{}).textContent||"")', 15)
    S.until(sid, '!/Looking/.test((document.querySelector(\'#paneVenue [data-vvbody="nights"]\')||{}).textContent||"Looking")', 15)
    ok('the Billing block is drawn once the Worker answers (its Open Billing link), not left on Looking',
       'Open Billing' in (body(sid, 'billing') or '') and 'Looking' not in (body(sid, 'billing') or ''), body(sid, 'billing'))
    nb = body(sid, 'nights') or ''
    ok('Nights and players is drawn from /admin/venue-history: Deepwater Hotel\'s night with its players, no error words',
       'player' in nb and 'Looking' not in nb and 'Could not load' not in nb, nb[:300])

    print('\n2. OWNER: the Call link, the account email, Show logins')
    S.until(sid, '!!document.querySelector(\'#paneVenue [data-vvbody="people"] a[href^="tel:"]\')', 10)
    hrefs = js(sid, '[].map.call(document.querySelectorAll(\'#paneVenue a[href^="tel:"]\'), function(a){return a.getAttribute("href");})') or []
    ok('the account contact has a Call link, and every tel: link is digits and + only', len(hrefs) >= 1 and all(TEL_OK.match(h) for h in hrefs), hrefs)
    ok('...and it rings the number on file: %s' % TEL, TEL in hrefs, hrefs)
    ok('CONTROL: the Call link rule refuses the number as typed (so a link built from it raw would go red)', not TEL_OK.match('tel:' + RAW_MOBILE), RAW_MOBILE)
    pb = body(sid, 'people') or ''
    ok('the account email shows for an owner (CONTROL for the staff "no account email" check)', 'Account email' in pb and ACCOUNT_EMAIL in pb, pb[:300])
    a0 = len(audit_views())
    click(sid, '#paneVenue [data-vvbody="people"] button[data-loginsshow="%s"]' % DEEP)
    S.until(sid, '/deep\\.owner@example\\.com/.test((document.querySelector(\'#paneVenue [data-vplogins="%s"] .vploginlist\')||{}).textContent||"")' % DEEP, 10)
    ll = js(sid, '(document.querySelector(\'#paneVenue [data-vplogins="%s"] .vploginlist\')||{}).textContent||""' % DEEP) or ''
    ok('Show logins lists the login with its WHOLE mobile (%s), not just the last three digits' % WHOLE,
       'deep.owner@example.com' in ll and ('mobile ' + WHOLE) in ll and 'ending' not in ll, ll[:300])
    av = audit_views()
    ok('...and the Worker wrote exactly ONE login_mobiles_viewed audit row for this venue, naming who looked and how many',
       len(av) == a0 + 1 and (av[-1].get('detail') or {}).get('mobiles_shown') == 1 and av[-1].get('actor_label') == hq_scenario.ADMIN_LABEL,
       [len(av) - a0, av[-1:]])
    asked = restricted_asked(n_owner)
    ok('CONTROL: the request detector sees the owner page ask for history, detail, logins, journey, contacts and accounts',
       all(any(p.split('?', 1)[0] == r for p in asked) for r in RESTRICTED)
       and any(p.startswith('/admin/venue-detail?venue_id=' + DEEP) for p in asked), asked)
    ok('no sideways scroll at 1280 with the page open', sideways(sid) is False, js(sid, '[document.documentElement.scrollWidth, window.innerWidth]'))

    print('\n3. OWNER: Back, reload on #venue=, a tab tap leaves it')
    click(sid, '#paneVenue [data-vvback]')
    time.sleep(0.4)
    st = page_state(sid)
    ok('Back returns to the list, empties the page and takes #venue= off the address',
       st.get('listShown') is True and st.get('venueShown') is False and st.get('venueEmpty') is True and st.get('hash') == '', st)
    open_from_name(sid)
    reload(sid)
    S.until(sid, '!!document.querySelector("#paneVenue .vvname")', 10)
    st = page_state(sid)
    ok('a reload on #venue=<id> opens the same venue\'s page again',
       st.get('venueShown') is True and st.get('name') == 'Deepwater Hotel' and st.get('hash') == '#venue=' + DEEP, st)
    click(sid, '#hqNav button[data-pane="live"]')
    time.sleep(0.4)
    st = page_state(sid)
    live = js(sid, '!document.getElementById("paneLive").classList.contains("hidden")')
    ok('a tab tap (Live now) leaves the page: Live now shows, the page is hidden and EMPTY, and #venue= is off the address',
       live is True and st.get('venueShown') is False and st.get('venueEmpty') is True and st.get('hash') == '', [live, st])
    reload(sid)
    time.sleep(1.5)
    st = page_state(sid)
    ok('...so the next reload opens the list, not the venue page', st.get('venueShown') is False and st.get('venueEmpty') is True and st.get('listShown') is True, st)
    e = errs(sid)
    ok('no script error at 1280', e == '[]', e)
    js(sid, '(function(){var d=document.createElement("div"); d.id="rigWide"; d.style.cssText="width:3000px;height:2px"; document.body.appendChild(d); return true;})()')
    ok('CONTROL: the sideways detector sees a planted 3000px box', sideways(sid) is True)
    js(sid, '(function(){var d=document.getElementById("rigWide"); if(d) d.remove(); return true;})()')
    js(sid, 'setTimeout(function(){ throw new Error("rig control error"); }, 0); true')
    time.sleep(0.4)
    ok('CONTROL: the script error detector sees a planted error', 'rig control error' in (errs(sid) or ''), errs(sid))
    S.close_tab(tid)

    print('\n4. A BAD #venue= OPENS NOTHING')
    tid, sid = S.open('/app/hq.html?as=admin#venue=' + vid(99), 1280, 900)
    loaded(sid)
    time.sleep(2)
    st = page_state(sid)
    ok('#venue=<an id that is no venue> opens nothing: the list shows, the page is hidden and empty',
       st.get('venueShown') is False and st.get('venueEmpty') is True and st.get('listShown') is True, st)
    S.close_tab(tid)
    tid, sid = S.open('/app/hq.html?as=admin#venue=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E', 1280, 900)
    loaded(sid)
    time.sleep(2)
    st = page_state(sid)
    al = js(sid, 'JSON.stringify(window.__alerts||[])')
    ok('#venue=<markup> opens nothing and runs nothing (no alert, no script error)',
       st.get('venueShown') is False and st.get('venueEmpty') is True and al == '[]' and errs(sid) == '[]', [st, al, errs(sid)])
    S.close_tab(tid)

    print('\n5. OWNER ON A PHONE (390x844)')
    tid, sid = S.open('/app/hq.html?as=admin', 390, 844, True)
    loaded(sid)
    time.sleep(2)
    ok('the name opens the page on a phone', bool(open_from_name(sid)) and page_state(sid).get('name') == 'Deepwater Hotel', page_state(sid))
    bl = blocks(sid)
    ok('on a phone all ten blocks are there and every one is COLLAPSED', [b['k'] for b in bl] == BLOCKS and not any(b['open'] for b in bl), bl)
    click(sid, '#paneVenue details.vvsec[data-vvsec="people"] > summary')
    time.sleep(0.3)
    ok('...and a tap on a block\'s heading opens that one only',
       [b['k'] for b in blocks(sid) if b['open']] == ['people'], blocks(sid))
    time.sleep(1)
    ok('no sideways scroll at 390 with the page open', sideways(sid) is False, js(sid, '[document.documentElement.scrollWidth, window.innerWidth]'))
    click(sid, '#paneVenue [data-vvback]')
    time.sleep(0.4)
    st = page_state(sid)
    ok('Back returns to the list on a phone and takes #venue= off', st.get('listShown') is True and st.get('venueEmpty') is True and st.get('hash') == '', st)
    e = errs(sid)
    ok('no script error on the phone', e == '[]', e)
    S.close_tab(tid)

    print('\n6. A STAFF HQ LOGIN: the page, without nights, billing, logins, journey or contacts, and never asked for')
    W.seed('vp_platform_admins', [{'auth_user_id': UID, 'role': 'staff', 'label': 'Helper'}])
    for width, height, mobile in ((1280, 900, False), (390, 844, True)):
        n_staff = len(W.calls)
        tid, sid = S.open('/app/hq.html?as=admin', width, height, mobile)
        loaded(sid)
        time.sleep(2)
        ok('[%d] the page signs in as staff and the name opens the venue page' % width,
           'staff' in (js(sid, '(document.getElementById("whoLabel")||{}).textContent||""') or '') and bool(open_from_name(sid)),
           [js(sid, '(document.getElementById("whoLabel")||{}).textContent||""'), page_state(sid)])
        S.until(sid, '!/Looking/.test((document.querySelector(\'#paneVenue [data-vvbody="feedback"]\')||{}).textContent||"Looking")', 15)
        time.sleep(1)
        said = {k: (body(sid, k) or '').strip() for k in ('billing', 'nights', 'games', 'journey')}
        ok('[%d] Billing, Nights, Games and Journey each say they are for owner and accounts, and show nothing else' % width,
           said == {'billing': 'Billing is for owner and accounts HQ logins.', 'nights': 'Nights are for owner and accounts HQ logins.',
                    'games': 'Games are for owner and accounts HQ logins.', 'journey': 'The journey is for owner and accounts HQ logins.'}, said)
        pb = body(sid, 'people') or ''
        ok('[%d] People: no logins box, no account contact, no Call link, no account email, no mobile' % width,
           js(sid, '!document.querySelector("#paneVenue [data-vplogins], #paneVenue [data-loginsshow], #paneVenue a[href^=\\"tel:\\"]")') is True
           and 'Logins are for owner and accounts HQ logins.' in pb and 'Account contact' not in pb and 'Account email' not in pb,
           pb[:300])
        tx = text(sid)
        ok('[%d] nowhere on the page: the account email, the contact\'s number or the login\'s number' % width,
           ACCOUNT_EMAIL not in tx and '400 111 333' not in tx and '400-111' not in tx and WHOLE not in tx and 'deep.owner@example.com' not in tx, tx[:300])
        asked = restricted_asked(n_staff)
        ok('[%d] NO request for history, the venue detail, logins, journey, contacts or accounts in the whole staff session' % width,
           asked == [], asked)
        ok('[%d] ...while the page did ask the Worker for what staff may see (player feedback): the recorder was listening' % width,
           any(p == '/admin/feedback' for p in paths_since(n_staff)), paths_since(n_staff)[-12:])
        ok('[%d] no sideways scroll for staff' % width, sideways(sid) is False, js(sid, '[document.documentElement.scrollWidth, window.innerWidth]'))
        e = errs(sid)
        ok('[%d] no script error for staff' % width, e == '[]', e)
        S.close_tab(tid)
finally:
    S.close()

total = PASS[0] + FAIL[0]
print('')
if FAIL[0] == 0 and total:
    print('ALL %d CHECKS PASSED' % total)
else:
    print('%d of %d checks passed' % (PASS[0], total))
EXPECTED = 45
if total != EXPECTED:
    print('EXPECTED %d checks and ran %d.' % (EXPECTED, total))
    sys.exit(1)
sys.exit(1 if FAIL[0] else 0)
