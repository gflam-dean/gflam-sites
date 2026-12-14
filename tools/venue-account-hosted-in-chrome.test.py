#!/usr/bin/env python3
"""A VENUE ON A HOST'S PLAN, ON ITS OWN YOUR ACCOUNT PAGE, IN A REAL BROWSER: ONE PLAIN LINE, NO BILL, NO CARD PROMPT
(host proof G2c, 1 Dec 2026, builds/HOST-PROOF-G2-1DEC.md; host emails E16 "the venue pays nothing").

A pub on a trivia host's host plan has no venueplay account of its own (venue-link refuses one that has: migration 247,
one billing parent), so Your account (app/billing.html) has no bill to show it. With the host plan on, /account/summary
answers its 404 with host_plan_line (vphAccountLine, queue/host-locks S2): "Your trivia host runs {games} at this venue on
their venueplay host plan and pays for it, so there is no venueplay bill here. While they do, bingo, raffles and members draws are yours to run here free. Call us if that is not right." and the
page shows that one line in place of the error. The line is sent ONLY with VPH_HOST_PLAN '1', an ACTIVE link to an ACTIVE
host whose hand billing is ON (plan_on true: with it off "pays for it" would be untrue, review 30 Nov M1). It was proven
in jsc (host-plan-next.test.js "the one line", a fake page for the render); host-plan-held-in-chrome proves the console's
greyed start button, not this page. This opens the REAL billing.html in headless Chrome (tools/browser-rig/admin_site.py,
the REAL billing Worker in jsc), signed in as the pub's own owner login, and reads what the venue sees:

  on        390x844 and 1280: the line, word for word, on screen; the bill and plan section never shown; no card, pay or
            plan button anywhere (any visible button or link whose words carry card, pay, subscri, plan, checkout,
            billing or stripe: "Add payment details", "Update payment method", "Set up billing", "Start your plan" all
            count); no Stripe call; not red; no sideways scroll; no script error
  control   a visible "Add payment details" button put on the page by hand IS seen by that detector (fix 1, 1 Dec 2026,
            review-host-proof-g2-1dec F4)
  games     trivia only: "runs trivia"; both: "runs trivia and musical bingo"
  not true  hand billing off / host paused / the link ended / the switch off: NO line, the page says what it says today
            ("No billing account found for this login.")

Takes the heavy lock first (VP_WAIT_LOCK seconds to wait): one Chrome suite at a time.

    python3 tools/venue-account-hosted-in-chrome.test.py
"""
import json, os, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
import gatelib  # noqa: E402

PASS, FAIL = [0], [0]

if not gatelib.hold_lock_or_refuse('venue-account-hosted-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
    print('REFUSED: another live Chrome run holds /tmp/vp-heavy.lock')
    sys.exit(3)
import admin_site  # noqa: E402


def ok(label, good, detail=''):
    if good:
        PASS[0] += 1
        print('  ok   %s' % label)
    else:
        FAIL[0] += 1
        print('  FAIL %s%s' % (label, ('  (%s)' % (str(detail)[:400],)) if detail != '' else ''))
    sys.stdout.flush()


HID = '6a000000-0000-4000-8000-000000000001'
HUID = '6a100000-0000-4000-8000-000000000001'
VH = '6a200000-0000-4000-8000-000000000001'
LH = '6a300000-0000-4000-8000-000000000001'
LINE = ('Your trivia host runs {games} at this venue on their venueplay host plan and pays for it, so there is no venueplay '
        'bill here. While they do, bingo, raffles and members draws are yours to run here free. Call us if that is not right.')
NO_ACCOUNT = 'No billing account found for this login.'

S = admin_site.Site()
W = S.W
UID = W.info['uid']
W.seed('vp_platform_admins', [])
W.seed('vp_venues', W.table('vp_venues') + [
    {'id': VH, 'name': 'Hosted Pub E', 'slug': 'hosted-pub-e', 'founding_id': None, 'group_id': None, 'host_account_id': HID,
     'status': 'active', 'max_players': 60, 'au_state': 'QLD', 'postcode': '4220', 'created_at': '2026-11-20T00:00:00Z',
     'timezone': 'Australia/Brisbane', 'join_code': 'HPE001', 'show_logo_on_site': False}])
# This login runs ONE pub, the hosted one: its owner, as the host plan makes it (no account, no group).
W.seed('vp_venue_staff', [{'id': 's-hpe', 'auth_user_id': UID, 'venue_id': VH, 'role': 'owner', 'permissions': None, 'display_name': 'Ellie Owner'}])


def scene(games=('trivia', 'musical'), plan_on=True, status='active', link='active', flag=True):
    W.seed('vp_host_accounts', [{'id': HID, 'auth_user_id': HUID, 'trading_name': 'Quiz Co Hosting', 'contact_name': 'Hal', 'email': None,
                                 'mobile': '0491 570 008', 'status': status, 'plan_on': plan_on, 'billing_mode': 'manual', 'bill_day': 1,
                                 'src': 'hq', 'notes': None, 'created_at': '2026-11-19T00:00:00.000Z'}])
    W.seed('vp_host_venues', [{'id': LH, 'host_id': HID, 'venue_id': VH, 'games': list(games), 'nights': [], 'team_count': 6,
                               'pending_team_count': None, 'status': link, 'started_at': '2026-11-20T00:00:00.000Z'}])
    W.env(VPH_HOST_PLAN='1' if flag else None)


READ = r'''JSON.stringify((function(){
  var l=document.getElementById("loading"), c=document.getElementById("content"), r=l?l.getBoundingClientRect():null;
  function vis(e){ var b=e.getBoundingClientRect(); return b.width>0 && b.height>0 && getComputedStyle(e).visibility!=="hidden"; }
  var prompts=[].slice.call(document.querySelectorAll("button,a,input[type=submit]")).filter(vis).map(function(e){ return (e.textContent||e.value||"").trim(); })
    .filter(function(t){ return /card|pay|subscri|plan|checkout|billing|stripe/i.test(t); });
  var col=l?getComputedStyle(l).color:"";
  return { text: l ? l.textContent.trim() : null, painted: !!(r && r.width>0 && r.height>0 && r.top>=0 && r.top<innerHeight),
    content: c ? c.style.display : null, prompts: prompts, color: col,
    wide: document.documentElement.scrollWidth <= innerWidth + 1, errs: JSON.stringify(window.__errs||[]) }; })())'''


def look(width, height, mobile, inject=None):
    n0 = len(W.calls)
    tid, sid = S.open('/app/billing.html', width, height, mobile, pre='try{localStorage.setItem("vpVenuePick",JSON.stringify({id:"%s"}))}catch(e){}' % VH)
    S.until(sid, '(function(l){ return !!l && !/^Loading/.test(l.textContent.trim()); })(document.getElementById("loading"))', 25)
    time.sleep(1.0)
    if inject:
        S.js(sid, inject)
    d = S.json(sid, READ, {}) or {}
    asked = [c for c in W.calls[n0:] if c[0] == '/account/summary']
    S.close_tab(tid)
    return d, asked


def red(color):
    """rgb(r, g, b) that reads as the page's error red (r high, g and b low)."""
    try:
        r, g, b = [int(x) for x in color[color.index('(') + 1:color.index(')')].split(',')[:3]]
    except Exception:
        return False
    return r > 180 and g < 140 and b < 140


try:
    stripe0, sent0 = len(W.stripe()), len(W.sent())

    print('\n1. ON, A PHONE (390x844): trivia and musical bingo, the one line')
    scene()
    d, asked = look(390, 844, True)
    ok('the page asked the Worker for this account (/account/summary)', len(asked) >= 1, len(asked))
    ok('the line, word for word: "Your trivia host runs trivia and musical bingo at this venue ... pays for it, so there is no venueplay bill here. ..."',
       d.get('text') == LINE.replace('{games}', 'trivia and musical bingo'), d.get('text'))
    ok('...on the phone screen without scrolling', d.get('painted') is True, d)
    ok('the bill and plan section is never shown', d.get('content') == 'none', d.get('content'))
    ok('no card, pay or plan button anywhere on the page', d.get('prompts') == [], d.get('prompts'))
    ok('the line is not in the error red', d.get('color') and not red(d.get('color')), d.get('color'))
    ok('no sideways scroll at 390', d.get('wide') is True)
    ok('no script error on the phone', d.get('errs') == '[]', d.get('errs'))

    print('\n2. ON, A LAPTOP (1280x900)')
    d, asked = look(1280, 900, False)
    ok('the same line at 1280', d.get('text') == LINE.replace('{games}', 'trivia and musical bingo') and d.get('painted') is True, d)
    ok('...and still no bill section and no card, pay or plan button', d.get('content') == 'none' and d.get('prompts') == [], d)
    ok('no script error at 1280', d.get('errs') == '[]', d.get('errs'))
    d, _a = look(390, 844, True, inject='(function(){var b=document.createElement("button"); b.className="go"; b.textContent="Add payment details"; '
                                         'document.getElementById("loading").insertAdjacentElement("afterend", b); return true;})()')
    ok('CONTROL: a visible "Add payment details" button put on the page by hand IS seen by the card, pay or plan detector',
       d.get('prompts') == ['Add payment details'], d.get('prompts'))

    print('\n3. THE GAMES IN THE LINE')
    scene(games=('trivia',))
    d, _a = look(390, 844, True)
    ok('trivia only: "Your trivia host runs trivia at this venue ..."', d.get('text') == LINE.replace('{games}', 'trivia'), d.get('text'))
    scene(games=('musical',))
    d, _a = look(390, 844, True)
    ok('musical bingo only: "Your trivia host runs musical bingo at this venue ..."', d.get('text') == LINE.replace('{games}', 'musical bingo'), d.get('text'))

    print('\n4. WHEN THE LINE WOULD NOT BE TRUE, IT IS NOT SHOWN')
    scene(plan_on=False)
    d, _a = look(390, 844, True)
    ok('hand billing off (the host is not paying): no line, the page says "No billing account found for this login."', d.get('text') == NO_ACCOUNT, d.get('text'))
    scene(status='paused')
    d, _a = look(390, 844, True)
    ok('the host paused: no line', d.get('text') == NO_ACCOUNT, d.get('text'))
    scene(status='pending')
    d, _a = look(390, 844, True)
    ok('the host still setting up: no line', d.get('text') == NO_ACCOUNT, d.get('text'))
    scene(link='ended')
    d, _a = look(390, 844, True)
    ok('the venue taken off the plan (link ended): no line', d.get('text') == NO_ACCOUNT, d.get('text'))
    scene(flag=False)
    d, _a = look(390, 844, True)
    ok('the host plan switched off (as live today): no line, the same words as today', d.get('text') == NO_ACCOUNT, d.get('text'))
    ok('...and still no card, pay or plan button', d.get('prompts') == [] and d.get('content') == 'none', d)

    print('\n5. NOTHING WENT OUT')
    ok('no Stripe call and no email in the whole run', len(W.stripe()) == stripe0 and len(W.sent()) == sent0, [len(W.stripe()) - stripe0, len(W.sent()) - sent0])
    ok('the hosted pub was never given an account or a group (founding_id and group_id still empty)',
       [(v.get('founding_id'), v.get('group_id'), v.get('host_account_id')) for v in W.table('vp_venues') if v['id'] == VH] == [(None, None, HID)])
finally:
    S.close()

total = PASS[0] + FAIL[0]
print('')
if FAIL[0] == 0 and total:
    print('ALL %d CHECKS PASSED' % total)
else:
    print('%d of %d checks passed' % (PASS[0], total))
EXPECTED = 22
if total != EXPECTED:
    print('EXPECTED %d checks and ran %d.' % (EXPECTED, total))
    sys.exit(1)
sys.exit(1 if FAIL[0] else 0)
