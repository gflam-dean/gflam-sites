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
  real      a REAL pub: made, NOT held (Dean's Q1 (b), 4 Dec, 0fd71cd86: a host pub HQ makes is not held for Terms
            section 6): the words are exactly the made line + the Hosted by card line, no section 6 words, and the
            card shows Real with NO "Games wait for Terms section 6" badge
  unsure    the same name as an old row with NO postcode (Old Mill Tavern): the "may be the same pub" ask with its own
            "Yes, make a new one" button; No makes nothing, Yes makes it (confirm_different, exactly true)
  closed    the same name at the same postcode as a CLOSED venue: a hard stop in red, never a second ask
  controls  one text through the SMS hook, one through Mobile Message / ClickSend and one email, sent by the Worker's own
            senders, are each seen by the capture, so "no text went out" can go red
  phone     at 390x844 the Hosts pane has no sideways scroll, and no script error anywhere

The rig's fake database has no column defaults, so after each make the suite gives the new host and link rows the
defaults migration 235 gives them (status active, started_at, plan_on false, pending_team_count null), as the jsc
suites' fakes do. Migration 247's one-payer rule is NOT modelled here (host-billing-parent.test.js and
host-venue-shell.test.js model it); this suite is the browser half.

NOTHING SENT, AND THE CHECK CAN SEE IT (fix 1, review-host-proof-b-1dec F1): the rig's Worker is given the SMS hook
address and fake Mobile Message and ClickSend logins, as live has them, so a text from any of the three would be tried;
every try is recorded (billing-stdio.js: the hook in texts, the providers in sms) and every email the fake Resend
takes. (The Worker's outbox guard never answers a send itself in this rig: the rig's URL stand-in has no hostname, so
every send reaches the recorders above.) Step 7d proves each recorder sees exactly what was sent: the hook 1, Mobile
Message AND ClickSend 2 (each by its address: Mobile Message answers the rig's 404, so vpaSendSms falls back), email 1. The venues are given host_account_id and closed_at (null) as
the real table has them after 247, so the Worker reads who pays as it does live (it read 'unknown' without them).

Takes the heavy lock first (VP_WAIT_LOCK seconds to wait): one Chrome suite at a time.

    python3 tools/hq-hosts-in-chrome.test.py
"""
import datetime, json, os, re, sys, time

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
# Live has every sender set up: so does this rig (fake addresses and logins; nothing leaves, every try is recorded).
W.env(SEND_SMS_HOOK_URL='https://sms-hook.rig/', SEND_SMS_HOOK_SECRET='dGVzdC1zZWNyZXQtb25seQ==',
      MOBILEMESSAGE_USERNAME='rig-mm-user', MOBILEMESSAGE_PASSWORD='rig-mm-pass',
      CLICKSEND_USERNAME='rig-cs-user', CLICKSEND_API_KEY='rig-cs-key')
OLD_MILL, SHUT_ARMS = '33333333-3333-4333-8333-000000000001', '33333333-3333-4333-8333-000000000002'
_vs = W.table('vp_venues')
for _v in _vs:   # the real table's columns after 247: null where unset, so who pays is read as live reads it
    _v.setdefault('host_account_id', None)
    _v.setdefault('closed_at', None)
_base = {'au_state': 'QLD', 'status': 'active', 'founding_id': None, 'group_id': None, 'host_account_id': None, 'closed_at': None,
         'timezone': 'Australia/Brisbane', 'max_players': 60, 'created_at': '2026-03-01T00:00:00Z'}
W.seed('vp_venues', _vs + [
    dict(_base, id=OLD_MILL, name='Old Mill Tavern', slug='old-mill-tavern', postcode=None, suburb=None),          # an old row, no postcode
    dict(_base, id=SHUT_ARMS, name='Shut Arms Hotel', slug='shut-arms-hotel', postcode='4223', closed_at='2026-10-01T00:00:00Z')])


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
    """EVERY text the Worker tried: the SMS hook, and Mobile Message / ClickSend / any sms host."""
    return W._send({'ask': 'texts'})['body'] + W._send({'ask': 'sms'})['body']


def emails():
    """EVERY email the Worker tried: the fake Resend."""
    return W.sent()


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
    sent0, texts0 = len(emails()), len(texts())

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
    ok('the words: "Added Cass Trivia, Setting up. ... Nothing is sent yet. When they sign in the first time they get the welcome and accept the Terms."',
       m and m['t'].startswith('Added Cass Trivia') and 'Nothing is sent yet. When they sign in the first time they get the welcome and accept the Terms.' in m['t'] and not m['red'], m)
    ok('no email and no text went out', len(emails()) == sent0 and len(texts()) == texts0, [len(emails()) - sent0, len(texts()) - texts0])
    defaults()
    refresh(sid)
    hid = hs[0]['id'] if hs else ''
    ok('the host has its own card with the Add a pub form', bool(S.until(sid, '!!document.querySelector(\'[data-vph-shell="%s"]\')' % hid, 8)))

    print('\n4. ADD A PUB (test): asked, Cancel makes nothing, OK makes it billed by the host and on the plan')
    shell_form(sid, hid, 'Rehearsal Pub B', 'Burleigh Heads', '4220', 'test')
    click(sid, '[data-vph-act="shell"][data-host="%s"]' % hid)
    a = asked(sid)
    ok('Make it and add it asks on the page, naming the pub', a and 'Rehearsal Pub B' in a, a)
    ok('...and the ask says TEST', a and 'as a TEST pub' in a, a)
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
    ok('still no email and no text', len(emails()) == sent0 and len(texts()) == texts0)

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
    ok('...and says Deepwater Hotel is a PAYING venue and a pub made next to it would be billed twice',
       a and 'It is already a PAYING venue (own account).' in a and 'A host plan pub made next to it would be billed twice.' in a
       and 'Only say yes if this is a different pub.' in a, a)
    answer(sid, False)
    m = msg(sid, hid)
    ok('Cancel: nothing made', venues_named('Deepwater Hotl') == [])
    ok('...and the red words say it looks like Deepwater Hotel, with its own account and its venue id',
       m and m['red'] and 'Deepwater Hotel' in m['t'] and 'own venueplay account' in m['t'] and hq_scenario.DEEP in m['t'], m)

    print('\n7. A REAL PUB: Real, and NOT held for Terms section 6 (Dean Q1 (b), 4 Dec)')
    shell_form(sid, hid, 'Real Pub C', 'Palm Beach', '4221', 'real')
    click(sid, '[data-vph-act="shell"][data-host="%s"]' % hid)
    asked(sid)
    answer(sid, True)
    S.until(sid, '/Made|Already|exists|Looks/.test((document.querySelector(\'[data-vph-msg="%s"]\')||{}).textContent||"")' % hid, 10)
    m = msg(sid, hid)
    # vp-hosts-hq.js shellDone: "Made " + name + " (" + suburb + ", TV address " + slug + ") and put it on the plan." + brandWords(j.brand)
    # (+ j.held_words, which the Worker no longer sends for a real shell: VPH_SHELL_TERMS_REQUIRED false, Q1 (b)); the host's
    # Hosted by card was made with an earlier pub, so brand is "had" (BRAND_WORDS.had).
    ok('made, not red, and the words are exactly the made line + "they already had one" (no section 6 words: Q1 (b))',
       m and not m['red'] and m['t'] == 'Made Real Pub C (Palm Beach, TV address real-pub-c) and put it on the plan. Hosted by card: they already had one, left as it is.'
       and 'section 6' not in m['t'], m)
    defaults()
    refresh(sid)
    ok('the card shows Real Pub C with Real and NO "Games wait for Terms section 6" badge (Q1 (b))',
       js(sid, '(function(){var c=document.querySelector(\'[data-vph-host="%s"]\'); if(!c) return false; '
               'return !!c.querySelector(\'[data-vph-vtest="real"]\') && !c.querySelector("[data-vph-vheld]") && !/Games wait for Terms/.test(c.innerText) && /Real Pub C/.test(c.innerText);})()' % hid) is True,
       js(sid, '(document.querySelector(\'[data-vph-host="%s"]\')||{}).innerText||""' % hid))

    print('\n7b. THE SAME NAME AS AN OLD ROW WITH NO POSTCODE: the "may be the same pub" ask; No makes nothing, Yes makes it')
    shell_form(sid, hid, 'Old Mill Tavern', 'Palm Beach', '4221', 'test')
    click(sid, '[data-vph-act="shell"][data-host="%s"]' % hid)
    asked(sid)
    answer(sid, True)
    a = asked(sid)
    ok('a second ask: "This may be the same pub as Old Mill Tavern", its venue id, "Is it a different pub?"',
       a and 'This may be the same pub as Old Mill Tavern (venue id %s' % OLD_MILL in a and 'Is it a different pub?' in a, a)
    ok('...with its own yes button, "Yes, make a new one"', js(sid, '(document.getElementById("vpAskGo")||{}).textContent||""') == 'Yes, make a new one',
       js(sid, '(document.getElementById("vpAskGo")||{}).textContent||""'))
    answer(sid, False)
    m = msg(sid, hid)
    ok('No: nothing made, and the red words say it may be Old Mill Tavern, no postcode on file, with its venue id',
       len(venues_named('Old Mill Tavern')) == 1 and m and m['red'] and 'This may be the same pub as Old Mill Tavern' in m['t']
       and 'no postcode on file' in m['t'] and OLD_MILL in m['t'], [len(venues_named('Old Mill Tavern')), m])
    shell_form(sid, hid, 'Old Mill Tavern', 'Palm Beach', '4221', 'test')
    click(sid, '[data-vph-act="shell"][data-host="%s"]' % hid)
    asked(sid)
    answer(sid, True)
    asked(sid)
    answer(sid, True)
    S.until(sid, '/Made/.test((document.querySelector(\'[data-vph-msg="%s"]\')||{}).textContent||"")' % hid, 10)
    m = msg(sid, hid)
    om = [v for v in venues_named('Old Mill Tavern') if v.get('id') != OLD_MILL]
    ok('Yes: a NEW Old Mill Tavern is made beside the old row, billed by this host, and the words say Made',
       len(om) == 1 and om[0].get('host_account_id') == hid and om[0].get('postcode') == '4221' and m and m['t'].startswith('Made Old Mill Tavern') and not m['red'],
       [om, m])
    shells = [c[1] for c in W.calls if c[0] == '/admin/host-plan/venue-shell' and (c[1] or {}).get('name') == 'Old Mill Tavern']
    ok('...the yes went to the Worker as confirm_different exactly true (and no not_same)',
       len(shells) >= 2 and shells[-1].get('confirm_different') is True and 'not_same' not in shells[-1] and 'confirm_different' not in shells[-2],
       shells[-2:])
    defaults()

    print('\n7c. THE SAME NAME AS A CLOSED VENUE AT ITS POSTCODE: a hard stop, never a second ask')
    shell_form(sid, hid, 'Shut Arms Hotel', 'Currumbin', '4223', 'test')
    click(sid, '[data-vph-act="shell"][data-host="%s"]' % hid)
    asked(sid)
    answer(sid, True)
    S.until(sid, '/closed/i.test((document.querySelector(\'[data-vph-msg="%s"]\')||{}).textContent||"")' % hid, 10)
    ok('no second ask comes up (no button to make it anyway)', not S.until(sid, '!!document.getElementById("vpAskGo")', 3))
    m = msg(sid, hid)
    ok('...the red words say it is closed, to ask Dean, with its venue id, and nothing is made',
       m and m['red'] and 'is on venueplay, closed' in m['t'] and 'ask Dean' in m['t'] and SHUT_ARMS in m['t'] and len(venues_named('Shut Arms Hotel')) == 1,
       [m, len(venues_named('Shut Arms Hotel'))])
    ok('no email and no text in the whole run', len(emails()) == sent0 and len(texts()) == texts0, [len(emails()) - sent0, len(texts()) - texts0])
    errs = js(sid, 'JSON.stringify(window.__errs||[])')
    ok('no script error at 1280', errs == '[]', errs)
    S.close_tab(tid)

    print('\n7d. THE CAPTURE IS NOT BLIND: one text through each way and one email, sent by the Worker\'s own senders, are seen')
    t0 = len(texts())
    r = W._send({'ask': 'control', 'via': 'hook'})
    ok('a code text through the SMS hook (vpsSendCodeText) is counted', r.get('status') == 200 and len(texts()) == t0 + 1, [r, len(texts()) - t0])
    t0 = len(texts())
    s0 = len(W._send({'ask': 'sms'})['body'])
    r = W._send({'ask': 'control', 'via': 'provider'})
    sms_new = [x.get('url', '') for x in W._send({'ask': 'sms'})['body'][s0:]]
    ok('a text through vpaSendSms is counted EXACTLY twice, once at api.mobilemessage.com.au and once at rest.clicksend.com (its fallback)',
       r.get('status') == 200 and len(texts()) == t0 + 2 and len(sms_new) == 2
       and any(u.startswith('https://api.mobilemessage.com.au/') for u in sms_new) and any(u.startswith('https://rest.clicksend.com/') for u in sms_new),
       [r, len(texts()) - t0, sms_new])
    e0 = len(emails())
    r = W._send({'ask': 'control', 'via': 'email'})
    ok('an email through Resend (vpaSendEmail) is counted', r.get('status') == 200 and len(emails()) == e0 + 1, [r, len(emails()) - e0])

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
EXPECTED = 49
if total != EXPECTED:
    print('EXPECTED %d checks and ran %d.' % (EXPECTED, total))
    sys.exit(1)
sys.exit(1 if FAIL[0] else 0)
