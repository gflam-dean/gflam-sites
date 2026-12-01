#!/usr/bin/env python3
"""HQ > HOSTS IN A REAL BROWSER: ADD HOST, ADD A PUB, THE LOOK-ALIKE ASK, REAL OR TEST (host proof B, 1 Dec 2026).

The host chain's HQ half (venueplay/app/vp-hosts-hq.js, the vph routes in venueplay-api-FULL.js) is checked line by line
in jsc (venueplay-backend/worker/host-venue-shell.test.js, host-plan-next.test.js, host-billing-parent.test.js), but no
Chrome suite ever opened the Hosts tab: the forms, the on-page asks and the words had only been seen by a fake DOM.
This opens the REAL hq.html in headless Chrome (tools/browser-rig/admin_site.py, the REAL billing Worker in jsc behind a
pipe, the hq_scenario business), signed in as an owner admin, and does what HQ does on the night:

  off       VPH_HOST_PLAN not set (as live today): the Worker answers the list 404 and there is no Hosts tab at all, even
            with the Sales section open (HQ menu: Hosts lives in Sales, vp-hq-menu.js)
  on        VPH_HOST_PLAN '1' (set on the rig's Worker for this run only): the tab shows in Sales, "No hosts yet.", the rate line
  Add host  an empty form says what to type and sends nothing; the ask is on the page (vpAsk), Cancel sends nothing;
            OK makes ONE host, Setting up, with the sign-in mobile, and no email and no text go out
  Add a pub a TEST pub: asked on the page, Cancel makes nothing; OK makes it billed by this host (host_account_id set,
            founding_id and group_id empty), linked with its games and teams, and the words name its TV address; after
            Refresh the venue is on the host's card with the Test badge and no section 6 hold
  again     the same pub typed again: refused in red with its venue id, still one venue
  look-alike a pub typed one letter off a PAYING venue at its postcode (Deepwater Hotl / Deepwater Hotel, 4224): the
            look-alike ask is on the page and names Deepwater Hotel; Cancel makes nothing and the red words carry the
            venue id
  real      a REAL pub: made, and the card shows Real + "Games wait for Terms section 6"
  phone     at 390x844 the Hosts pane has no sideways scroll, and no script error anywhere

The rig's fake database has no column defaults, so after each make the suite gives the new host and link rows the
defaults migration 235 gives them (status active, started_at, plan_on false, pending_team_count null), as the jsc
suites' fakes do. Migration 247's one-payer rule is NOT modelled here (host-billing-parent.test.js and
host-venue-shell.test.js model it); this suite is the browser half.

Takes the heavy lock first (VP_WAIT_LOCK seconds to wait): one Chrome suite at a time.

    python3 tools/hq-hosts-in-chrome.test.py
"""
import datetime, json, os, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
import gatelib  # noqa: E402
import admin_site, hq_scenario  # noqa: E402

PASS, FAIL = [0], [0]

if not gatelib.hold_lock_or_refuse('hq-hosts-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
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


S = admin_site.Site(extra_db=hq_scenario.extra_db(), live_tables=['vp_admin_audit'])
hq_scenario.seed(S)
W = S.W


def js(sid, e):
    return S.js(sid, e)


def click(sid, sel):
    return js(sid, '(function(){var b=document.querySelector(%s); if(!b) return false; b.scrollIntoView({block:"center"}); b.click(); return true;})()' % json.dumps(sel))


def fill(sid, sel, value):
    return js(sid, '(function(){var e=document.querySelector(%s); if(!e) return false; e.value=%s; e.dispatchEvent(new Event("input",{bubbles:true})); '
                   'e.dispatchEvent(new Event("change",{bubbles:true})); return true;})()' % (json.dumps(sel), json.dumps(value)))


def asked(sid):
    """The on-page ask's words, once it is up (None if it never comes)."""
    if not S.until(sid, '!!document.getElementById("vpAskGo")', 8):
        return None
    return js(sid, '(document.getElementById("vpAsk")||{}).innerText||""')


def answer(sid, yes):
    click(sid, '#vpAskGo' if yes else '#vpAskCancel')
    S.until(sid, '!document.getElementById("vpAskGo")', 8)
    time.sleep(0.6)


def msg(sid, key):
    return js(sid, '(function(){var m=document.querySelector(\'[data-vph-msg="%s"]\'); return m ? {t:m.textContent, red:/255, 107, 107|#FF6B6B/i.test(m.getAttribute("style")||"")} : null;})()' % key)


def texts():
    return W._send({'ask': 'texts'})['body']


def defaults():
    """Migration 235's column defaults, which the rig's fake database does not apply."""
    now = datetime.datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%S.000Z')
    hs = W.table('vp_host_accounts')
    for h in hs:
        if h.get('plan_on') is None:
            h['plan_on'] = False
    W.seed('vp_host_accounts', hs)
    ls = W.table('vp_host_venues')
    for l in ls:
        l['status'] = l.get('status') or 'active'
        l['started_at'] = l.get('started_at') or now
        if 'pending_team_count' not in l:
            l['pending_team_count'] = None
    W.seed('vp_host_venues', ls)


def refresh(sid):
    click(sid, '#vphRefresh')
    time.sleep(1.2)


def venues_named(n):
    return [v for v in W.table('vp_venues') if v.get('name') == n]


def shell_form(sid, hid, name, suburb, pc, real):
    fill(sid, '[data-vph-sname="%s"]' % hid, name)
    fill(sid, '[data-vph-ssub="%s"]' % hid, suburb)
    fill(sid, '[data-vph-sstate="%s"]' % hid, 'QLD')
    fill(sid, '[data-vph-spc="%s"]' % hid, pc)
    fill(sid, '[data-vph-skind="%s"]' % hid, 'pub')
    fill(sid, '[data-vph-sreal="%s"]' % hid, real)
    js(sid, '(function(){var b=document.querySelector(\'[data-vph-sgame="musical"][data-host="%s"]\'); if(b && !b.checked) b.click(); return true;})()' % hid)
    fill(sid, '[data-vph-steams="%s"]' % hid, '6')


try:
    sent0, texts0 = len(W.sent()), len(texts())

    print('\n1. SWITCHED OFF (as live today): no Hosts tab')
    tid, sid = S.open('/app/hq.html?as=admin', 1280, 1000)
    S.until(sid, 'document.querySelectorAll("#venueRows tr").length > 0', 25)
    time.sleep(2)
    click(sid, '#hqGroups [data-group="sales"]')   # Hosts sits in the Sales section (vp-hq-menu.js)
    time.sleep(0.5)
    lists = [c for c in W.calls if c[0] == '/admin/host-plan/list']
    ok('the page asked the Worker for the host list once it was signed in', len(lists) >= 1, len(lists))
    ok('with VPH_HOST_PLAN off there is NO Hosts tab, even in the Sales section (the Worker answered 404)',
       js(sid, '(function(){var t=document.getElementById("vphTab"); return !!t && t.hidden === true && t.getClientRects().length === 0;})()') is True,
       js(sid, '(function(){var t=document.getElementById("vphTab"); return t ? [t.hidden, t.getClientRects().length] : "no tab";})()'))
    S.close_tab(tid)

    print('\n2. SWITCHED ON: the tab, no hosts yet, the rate line')
    W.env(VPH_HOST_PLAN='1')
    tid, sid = S.open('/app/hq.html?as=admin', 1280, 1000)
    S.until(sid, 'document.querySelectorAll("#venueRows tr").length > 0', 25)
    S.until(sid, '!!document.querySelector(\'#hqGroups [data-group="sales"]\')', 10)
    click(sid, '#hqGroups [data-group="sales"]')
    ok('with VPH_HOST_PLAN on the Hosts tab shows in the Sales section', bool(S.until(sid, '(function(){var t=document.getElementById("vphTab"); return !!t && !t.hidden && t.getClientRects().length > 0;})()', 15)))
    click(sid, '#vphTab')
    S.until(sid, '!!document.querySelector("[data-vph-addhost]")', 10)
    body = js(sid, '(document.getElementById("paneHosts")||{}).innerText||""')
    ok('the Hosts pane opens and says "No hosts yet."', 'No hosts yet.' in body, body[:300])
    ok('the rate line says $2.50 a team a month and that a paying venue adds its host free',
       '$2.50 a team a month' in body and 'adds its host free on Account > People' in body, body[:400])
    ok('the other panes are hidden while Hosts is open', js(sid, '(function(){var v=document.getElementById("paneVenues"); return !v || v.classList.contains("hidden");})()') is True)

    print('\n3. ADD HOST: asked on the page, Cancel sends nothing, OK makes one host, Setting up, nothing sent')
    n_add = len([c for c in W.calls if c[0] == '/admin/host-plan/host-add'])
    click(sid, '[data-vph-act="hostadd"]')
    time.sleep(0.5)
    m = msg(sid, 'host-add')
    ok('an empty form says what to type, in red, and sends nothing',
       m and m['t'] == 'Type their name, their trivia business name and their mobile.' and m['red']
       and len([c for c in W.calls if c[0] == '/admin/host-plan/host-add']) == n_add, m)
    fill(sid, '[data-vph-hname]', 'Cass Quiz')
    fill(sid, '[data-vph-hbiz]', 'Cass Trivia')
    fill(sid, '[data-vph-hmob]', '0491 570 005')
    click(sid, '[data-vph-act="hostadd"]')
    a = asked(sid)
    ok('Add host asks on the page with the business, the mobile and "Nothing is sent to them."',
       a and 'Add Cass Trivia as a host, signing in with 0491 570 005?' in a and 'Nothing is sent to them.' in a, a)
    answer(sid, False)
    ok('Cancel: nothing sent to the Worker, no host made',
       len([c for c in W.calls if c[0] == '/admin/host-plan/host-add']) == n_add and W.table('vp_host_accounts') == [], W.table('vp_host_accounts'))
    click(sid, '[data-vph-act="hostadd"]')
    asked(sid)
    answer(sid, True)
    S.until(sid, '/Added|Already/.test((document.querySelector(\'[data-vph-msg="host-add"]\')||{}).textContent||"")', 10)
    m = msg(sid, 'host-add')
    hs = W.table('vp_host_accounts')
    ok('OK: one host made, Setting up (pending), with that mobile', len(hs) == 1 and hs[0].get('status') == 'pending'
       and hs[0].get('mobile') == '0491 570 005' and hs[0].get('trading_name') == 'Cass Trivia', hs)
    ok('the words: "Added Cass Trivia, Setting up. ... Nothing was sent to them."',
       m and m['t'].startswith('Added Cass Trivia') and 'Nothing was sent to them.' in m['t'] and not m['red'], m)
    ok('no email and no text went out', len(W.sent()) == sent0 and len(texts()) == texts0, [len(W.sent()) - sent0, len(texts()) - texts0])
    defaults()
    refresh(sid)
    hid = hs[0]['id'] if hs else ''
    ok('the host has its own card with the Add a pub form', bool(S.until(sid, '!!document.querySelector(\'[data-vph-shell="%s"]\')' % hid, 8)))

    print('\n4. ADD A PUB (test): asked, Cancel makes nothing, OK makes it billed by the host and on the plan')
    shell_form(sid, hid, 'Rehearsal Pub B', 'Burleigh Heads', '4220', 'test')
    click(sid, '[data-vph-act="shell"][data-host="%s"]' % hid)
    a = asked(sid)
    ok('Make it and add it asks on the page, naming the pub', a and 'Rehearsal Pub B' in a, a)
    ok('...and the ask says TEST', a and 'TEST' in a.upper(), a)
    answer(sid, False)
    ok('Cancel: no venue made', venues_named('Rehearsal Pub B') == [] and W.table('vp_host_venues') == [])
    ok('...and the form keeps what was typed', js(sid, '(document.querySelector(\'[data-vph-sname="%s"]\')||{}).value' % hid) == 'Rehearsal Pub B')
    click(sid, '[data-vph-act="shell"][data-host="%s"]' % hid)
    asked(sid)
    answer(sid, True)
    S.until(sid, '/Made|Already|exists|Looks/.test((document.querySelector(\'[data-vph-msg="%s"]\')||{}).textContent||"")' % hid, 10)
    m = msg(sid, hid)
    vs = venues_named('Rehearsal Pub B')
    ok('one venue made, billed by this host only (host_account_id set, no founding_id, no group_id)',
       len(vs) == 1 and vs[0].get('host_account_id') == hid and not vs[0].get('founding_id') and not vs[0].get('group_id'), vs)
    links = [l for l in W.table('vp_host_venues') if vs and l.get('venue_id') == vs[0]['id']]
    ok('one link to this host with trivia + musical bingo and 6 teams',
       len(links) == 1 and links[0].get('host_id') == hid and links[0].get('games') == ['trivia', 'musical'] and links[0].get('team_count') == 6, links)
    slug = vs[0].get('slug') if vs else ''
    ok('the words: "Made Rehearsal Pub B (Burleigh Heads, TV address <slug>) and put it on the plan."',
       m and m['t'].startswith('Made Rehearsal Pub B (Burleigh Heads, TV address %s) and put it on the plan.' % slug) and not m['red'], m)
    ok('a test pub has no section 6 words', m and 'section 6' not in m['t'], m)
    ok('...and the form is empty for the next pub', js(sid, '(document.querySelector(\'[data-vph-sname="%s"]\')||{}).value' % hid) == '')
    defaults()
    refresh(sid)
    card = js(sid, '(document.querySelector(\'[data-vph-host="%s"]\')||{}).innerText||""' % hid)
    ok('after Refresh the pub is on the host\'s card', 'Rehearsal Pub B' in card, card[:400])
    ok('...with the Test badge and no "Games wait for Terms section 6"',
       js(sid, '(function(){var c=document.querySelector(\'[data-vph-host="%s"]\'); return !!c && !!c.querySelector(\'[data-vph-vtest="test"]\') && !c.querySelector("[data-vph-vheld]");})()' % hid) is True, card[:400])
    ok('still no email and no text', len(W.sent()) == sent0 and len(texts()) == texts0)

    print('\n5. THE SAME PUB AGAIN: refused, with its venue id, still one venue')
    shell_form(sid, hid, 'Rehearsal Pub B', 'Burleigh Heads', '4220', 'test')
    click(sid, '[data-vph-act="shell"][data-host="%s"]' % hid)
    asked(sid)
    answer(sid, True)
    S.until(sid, '/already|exists/i.test((document.querySelector(\'[data-vph-msg="%s"]\')||{}).textContent||"")' % hid, 10)
    m = msg(sid, hid)
    ok('refused in red, saying it already exists, with the venue id', m and m['red'] and 'already exists' in m['t'] and vs and vs[0]['id'] in m['t'], m)
    ok('still one Rehearsal Pub B', len(venues_named('Rehearsal Pub B')) == 1)

    print('\n6. A LOOK-ALIKE OF A PAYING VENUE: the ask names it, Cancel makes nothing')
    shell_form(sid, hid, 'Deepwater Hotl', 'Tugun', '4224', 'real')
    click(sid, '[data-vph-act="shell"][data-host="%s"]' % hid)
    asked(sid)
    answer(sid, True)
    a = asked(sid)
    ok('a second ask comes up on the page and names Deepwater Hotel', a and 'Deepwater Hotel' in a and 'Deepwater Hotl' in a, a)
    ok('...it asks if it is a different pub', a and 'different pub' in a, a)
    answer(sid, False)
    m = msg(sid, hid)
    ok('Cancel: nothing made', venues_named('Deepwater Hotl') == [])
    ok('...and the red words say it looks like Deepwater Hotel, with its own account and its venue id',
       m and m['red'] and 'Deepwater Hotel' in m['t'] and 'own venueplay account' in m['t'] and hq_scenario.DEEP in m['t'], m)

    print('\n7. A REAL PUB: Real, and its games wait for Terms section 6')
    shell_form(sid, hid, 'Real Pub C', 'Palm Beach', '4221', 'real')
    click(sid, '[data-vph-act="shell"][data-host="%s"]' % hid)
    asked(sid)
    answer(sid, True)
    S.until(sid, '/Made|Already|exists|Looks/.test((document.querySelector(\'[data-vph-msg="%s"]\')||{}).textContent||"")' % hid, 10)
    m = msg(sid, hid)
    ok('made, and the words say its games wait for section 6', m and m['t'].startswith('Made Real Pub C') and 'section 6' in m['t'], m)
    defaults()
    refresh(sid)
    ok('the card shows Real Pub C with Real + "Games wait for Terms section 6"',
       js(sid, '(function(){var c=document.querySelector(\'[data-vph-host="%s"]\'); if(!c) return false; var h=c.querySelector("[data-vph-vheld]"); '
               'return !!c.querySelector(\'[data-vph-vtest="real"]\') && !!h && h.textContent === "Games wait for Terms section 6" && /Real Pub C/.test(c.innerText);})()' % hid) is True,
       js(sid, '(document.querySelector(\'[data-vph-host="%s"]\')||{}).innerText||""' % hid))
    ok('no email and no text in the whole run', len(W.sent()) == sent0 and len(texts()) == texts0, [len(W.sent()) - sent0, len(texts()) - texts0])
    errs = js(sid, 'JSON.stringify(window.__errs||[])')
    ok('no script error at 1280', errs == '[]', errs)
    S.close_tab(tid)

    print('\n8. ON A PHONE (390x844)')
    tid, sid = S.open('/app/hq.html?as=admin', 390, 844, True)
    S.until(sid, '!!document.querySelector(\'#hqGroups [data-group="sales"]\')', 20)
    click(sid, '#hqGroups [data-group="sales"]')
    ok('the Hosts tab shows on a phone, in the Sales section', bool(S.until(sid, '(function(){var t=document.getElementById("vphTab"); return !!t && !t.hidden && t.getClientRects().length > 0;})()', 20)))
    click(sid, '#vphTab')
    S.until(sid, '!!document.querySelector(\'[data-vph-shell="%s"]\')' % hid, 10)
    time.sleep(0.6)
    ok('the Hosts pane has no sideways scroll at 390', js(sid, 'document.documentElement.scrollWidth <= window.innerWidth + 1') is True,
       js(sid, '[document.documentElement.scrollWidth, window.innerWidth]'))
    errs = js(sid, 'JSON.stringify(window.__errs||[])')
    ok('no script error on the phone', errs == '[]', errs)
    S.close_tab(tid)
finally:
    S.close()

total = PASS[0] + FAIL[0]
print('')
if FAIL[0] == 0 and total:
    print('ALL %d CHECKS PASSED' % total)
else:
    print('%d of %d checks passed' % (PASS[0], total))
EXPECTED = 38
if total != EXPECTED:
    print('EXPECTED %d checks and ran %d.' % (EXPECTED, total))
    sys.exit(1)
sys.exit(1 if FAIL[0] else 0)
