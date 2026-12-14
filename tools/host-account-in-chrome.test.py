#!/usr/bin/env python3
"""A HOST'S OWN ACCOUNT IN A REAL BROWSER: THE HOST PAGE, THE WAY IN FROM YOUR ACCOUNT, HQ > HOSTS (1 Dec 2026,
builds/HOST-PROOF-A-1DEC.md; HOST-CHAIN-1DEC.md "A host page (/app/host-plan.html) Chrome suite DOES NOT EXIST").

The host emails (reports/host-emails-v2-30nov.md) promise a host: their name on the TV, set by them (claim 3); at each
venue they pick trivia, musical bingo or both (11) and set their own team count (12); one login (10); HQ bills them by
hand (6). Until now those were proven in jsc only (host-plan.test.js, host-plan-next.test.js, test-host-way-in.js runs
host-plan.html's script in a FAKE page). This opens the REAL pages from this checkout in Chrome, with the REAL billing
Worker in jsc behind them (tools/browser-rig/admin_site.py: only the network, the database, Stripe and Resend are fakes),
the host plan switch VPH_HOST_PLAN set on that Worker for each scene:

  1. OFF (as live today): /app/host-plan.html says "The host plan is not available yet." and shows no card; Your account
     (billing.html) keeps the "See your host plan" line hidden though the login IS a host in the database; HQ has no
     Hosts tab (the Worker answered the list 404)
  2. ON, a Live host with hand billing on and one venue at 6 teams, trivia only, at 390x844 (a phone):
     the page names the host, the teams and the venue; ticking Musical bingo, one team more and Save is the Worker's own
     venue-save (the row now trivia + musical, 7 teams) and the page says Saved. and 7 teams; the name for the TV is saved
     by the Worker's brand-save; no sideways scroll, no script error
  3. ON: Your account shows "See your host plan" (to host-plan.html) for this owner who is also a host
  4. ON, HQ > Hosts: the tab shows, the host is listed Live with "Hand billing on" and a "Turn hand billing off" button,
     the venue with 7 teams; Add host is there
  5. ON, a host still Setting up with hand billing off: the host page says so at the top (never an error); HQ shows the
     "make them Live first" note and NO hand billing button

  6. Flag exactness: VPH_HOST_PLAN set to 'true', '0', 'yes' or ' 1' (anything but exactly '1') is OFF: the host page says
     "The host plan is not available yet." and shows no card

NOTHING SENT, AND THE CHECKS CAN SEE IT (fix 1, review-host-proof-a-1dec F2/F3; the capture mirrors host proof B's fix,
queue/host-proof-b-fix1): the rig's Worker is given the SMS hook and fake Mobile Message / ClickSend logins as live has
them, so a text would really be tried; every try is recorded (billing-stdio.js: the hook in texts, the providers in
sms), every email the fake Resend takes, and every Stripe call WITH ITS
METHOD (rig-billing-worker.js). At the end: no email, no text, and every Stripe call is a GET (Your account reads the
owner's own subscription; a DELETE cancel or a POST with no params would be a write). Then the controls: one text
through the hook, one through Mobile Message / ClickSend, one email, and one real Stripe-writing route (/account/portal)
are each seen, so the "nothing" above is not blind. Takes /tmp/vp-heavy.lock first.

    python3 tools/host-account-in-chrome.test.py
"""
import os, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
ran = bad = 0


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:500]))
    sys.stdout.flush()
    if not cond:
        bad += 1


import gatelib  # noqa: E402
if not gatelib.hold_lock_or_refuse('host-account-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
    print('\n0 of 1 checks passed'); sys.exit(1)
import admin_site  # noqa: E402

HOSTID = '66666666-6666-4666-8666-666666666601'
LINK = '77777777-7777-4777-8777-777777777701'
S = admin_site.Site()
UID, V1 = S.W.info['uid'], S.W.info['venue']
# Live has every sender set up: so does this rig (fake addresses and logins; nothing leaves, every try is recorded).
S.W.env(SEND_SMS_HOOK_URL='https://sms-hook.rig/', SEND_SMS_HOOK_SECRET='dGVzdC1zZWNyZXQtb25seQ==',
        MOBILEMESSAGE_USERNAME='rig-mm-user', MOBILEMESSAGE_PASSWORD='rig-mm-pass',
        CLICKSEND_USERNAME='rig-cs-user', CLICKSEND_API_KEY='rig-cs-key')


def texts():
    """EVERY text the Worker tried: the SMS hook, and Mobile Message / ClickSend / any sms host."""
    return S.W._send({'ask': 'texts'})['body'] + S.W._send({'ask': 'sms'})['body']


def emails():
    """EVERY email the Worker tried: the fake Resend."""
    return S.W.sent()


def stripe_writes(calls):
    """Every recorded Stripe call that is not a plain read: any method but GET, or a call with no method recorded."""
    return [c for c in (calls or []) if str(c.get('method') or '') != 'GET']


def host_row(status, plan_on):
    return {'id': HOSTID, 'auth_user_id': UID, 'trading_name': 'Quiz Co Rig', 'contact_name': 'Quinn', 'email': 'quinn@host.test',
            'mobile': '+61491570156', 'status': status, 'plan_on': plan_on, 'billing_mode': 'manual', 'bill_day': 1, 'notes': None,
            'created_at': '2026-11-30T00:00:00Z'}


def seed(flag, status='active', plan_on=True):
    S.W.env(VPH_HOST_PLAN='1' if flag else None)
    S.W.seed('vp_platform_admins', [{'auth_user_id': UID, 'role': 'owner', 'label': 'Dean'}])
    S.W.seed('vp_host_accounts', [host_row(status, plan_on)])
    S.W.seed('vp_host_venues', [{'id': LINK, 'host_id': HOSTID, 'venue_id': V1, 'games': ['trivia'], 'nights': [], 'team_count': 6,
                                 'pending_team_count': None, 'status': 'active', 'started_at': '2026-11-30T01:00:00Z'}])
    S.W.seed('vp_host_brands', [])
    S.W.seed('vp_host_bills', [])
    S.W.seed('vp_host_events', [])
    del S.W.calls[:]


PAGE = r'''JSON.stringify((function(){ var sub=document.getElementById("hpSub"), st=document.getElementById("hpStatus");
  var cards=[].map.call(document.querySelectorAll("#hpBody .card"), function(c){ var h=c.querySelector("h2"); return h ? h.textContent : c.textContent.slice(0,60); });
  var boxes=[].map.call(document.querySelectorAll("#hpBody .card:not([data-hp-team]) label.chk"), function(l){ var b=l.querySelector("input"); return l.textContent.trim()+":"+(b&&b.checked); });
  return { sub: sub ? sub.textContent : null, status: st ? st.textContent : null, cards: cards, boxes: boxes,
    wide: document.scrollingElement.scrollWidth - innerWidth, errs: (window.__errs||[]).length,
    msgs: [].map.call(document.querySelectorAll("#hpBody .msg"), function(m){ return m.textContent; }).filter(Boolean) }; })())'''


def host_page():
    tid, sid = S.open('/app/host-plan.html', 390, 844, True)
    S.until(sid, '(function(s){ return !!s && s.textContent!=="Loading your venues..."; })(document.getElementById("hpSub"))', 25)
    time.sleep(0.6)
    return tid, sid, S.json(sid, PAGE, {}) or {}


def billing_line(wait_on):
    S.W.seed('vp_platform_admins', [])   # an owner who is also a host, not HQ (the line is never asked for HQ View as)
    tid, sid = S.open('/app/billing.html', 390, 844, True, pre='try{localStorage.setItem("vpVenuePick",JSON.stringify({id:"%s"}))}catch(e){}' % V1)
    up = S.until(sid, 'document.getElementById("content") && document.getElementById("content").style.display!=="none"', 25)
    if wait_on:
        S.until(sid, '!document.getElementById("hostPlanLine").hidden', 12)
    else:
        for _ in range(40):
            if any(p == '/host-plan/me' for p, _b in S.W.calls): break
            time.sleep(0.25)
        time.sleep(1.5)
    d = S.json(sid, r'''JSON.stringify((function(){ var l=document.getElementById("hostPlanLine"), a=document.getElementById("hostPlanLineLink");
      var r=l?l.getBoundingClientRect():null;
      return { hidden: l ? l.hidden : null, painted: !!(r && r.width>0 && r.height>0), text: l ? l.textContent.trim() : "",
        href: a ? a.getAttribute("href") : null, errs: (window.__errs||[]).length }; })())''', {}) or {}
    asked = any(p == '/host-plan/me' for p, _b in S.W.calls)
    S.close_tab(tid)
    return up, d, asked


def hq():
    S.W.seed('vp_platform_admins', [{'auth_user_id': UID, 'role': 'owner', 'label': 'Dean'}])
    tid, sid = S.open('/app/hq.html?as=admin', 1280, 900, False)
    S.until(sid, '!!document.getElementById("vphTab")', 25)
    for _ in range(80):
        if any(p == '/admin/host-plan/list' for p, _b in S.W.calls): break
        time.sleep(0.25)
    time.sleep(1.0)
    return tid, sid


HQCARD = r'''JSON.stringify((function(){ var c=document.querySelector('#paneHosts [data-vph-host="%s"]'); if(!c) return null;
  var b=c.querySelector("[data-vph-plan]"), sw=c.querySelector('[data-vph-act="plan"]');
  return { text: c.innerText.replace(/\s+/g," "), status: (c.querySelector("[data-vph-status]")||{}).textContent||"",
    plan: b ? b.getAttribute("data-vph-plan") : null, badge: b ? b.textContent : "", sw: sw ? sw.textContent : null,
    pending: !!c.querySelector("[data-vph-planpending]"), addhost: !!document.querySelector("#paneHosts [data-vph-addhost]"),
    errs: (window.__errs||[]).length }; })())''' % HOSTID

try:
    print('\n1. Switched OFF (VPH_HOST_PLAN not set, as live today), the login a host in the database')
    seed(False)
    tid, sid, p = host_page()
    ok('OFF: the host page says "The host plan is not available yet." and shows no card', p.get('sub') == 'The host plan is not available yet.' and p.get('cards') == [], p)
    ok('OFF: the Worker answered /host-plan/me with its unknown-route 404 and nothing was changed',
       any(c == '/host-plan/me' for c, _b in S.W.calls) and S.W.table('vp_host_venues')[0]['team_count'] == 6 and not S.W.table('vp_host_events'), S.W.calls[-5:])
    S.close_tab(tid)
    up, d, asked = billing_line(False)
    ok('OFF: Your account loads (control) and asked the Worker whether this login is a host', up is True and asked, [up, asked])
    ok('OFF: the "See your host plan" line stays hidden and unpainted', d.get('hidden') is True and not d.get('painted'), d)
    tid, sid = hq()
    t = S.json(sid, 'JSON.stringify({tab:!!document.getElementById("vphTab"), hidden:(document.getElementById("vphTab")||{}).hidden})', {}) or {}
    ok('OFF: HQ asked /admin/host-plan/list and has NO Hosts tab showing', any(c == '/admin/host-plan/list' for c, _b in S.W.calls) and t.get('hidden') is True, t)
    S.close_tab(tid)

    print('\n2. Switched ON: a Live host, hand billing on, one venue at 6 teams, trivia only, on a phone (390x844)')
    seed(True)
    tid, sid, p = host_page()
    ok('ON: the page names the host, the teams and the venue: "Quiz Co Rig: 6 teams across 1 venue."', p.get('sub') == 'Quiz Co Rig: 6 teams across 1 venue.', p)
    ok('ON: a name-on-the-TV card, a card for Deepwater Hotel, Add a venue (12 Dec 2026), a bills card, Your team (11 Dec) and Need a hand? (13 Dec)', p.get('cards') == ['Your name on the TV', 'Deepwater Hotel', 'Add a venue', 'Your bills', 'Your team', 'Need a hand?'], p.get('cards'))
    ok('ON: the games are Trivia (ticked) then Musical bingo (not ticked), trivia first', p.get('boxes') == ['Trivia:true', 'Musical bingo:false'], p.get('boxes'))
    ok('ON: no status line for a Live host, no sideways scroll, no script error', p.get('status') is None and p.get('wide', 9) <= 1 and p.get('errs') == 0, p)
    # Tick Musical bingo, one team more, Save: the host's own tap, through the Worker's own venue-save.
    S.js(sid, r'''(function(){ var c=[].filter.call(document.querySelectorAll("#hpBody .card"), function(x){ var h=x.querySelector("h2"); return h && h.textContent==="Deepwater Hotel"; })[0];
      [].forEach.call(c.querySelectorAll("label.chk"), function(l){ if(/Musical/.test(l.textContent)) l.querySelector("input").click(); });
      c.querySelector('button[aria-label="One team more"]').click();
      [].filter.call(c.querySelectorAll("button"), function(b){ return b.textContent==="Save"; })[0].click(); return true; })()''')
    S.until(sid, 'document.getElementById("hpSub").textContent.indexOf("7 teams")>=0', 15)
    time.sleep(0.5)
    row = (S.W.table('vp_host_venues') or [{}])[0]
    ok('ON: Save went to /host-plan/venue-save with this link, both games and 7 teams',
       any(c == '/host-plan/venue-save' and (b or {}).get('link_id') == LINK and (b or {}).get('games') == ['trivia', 'musical'] and (b or {}).get('team_count') == 7 for c, b in S.W.calls),
       [c for c in S.W.calls if c[0] == '/host-plan/venue-save'])
    ok('ON: the Worker saved it: trivia and musical bingo, 7 teams (a raise applies now)', row.get('games') == ['trivia', 'musical'] and row.get('team_count') == 7 and row.get('pending_team_count') is None, row)
    p = S.json(sid, PAGE, {}) or {}
    ok('ON: the page reloads from the Worker: "Quiz Co Rig: 7 teams across 1 venue." and both games ticked',
       p.get('sub') == 'Quiz Co Rig: 7 teams across 1 venue.' and p.get('boxes') == ['Trivia:true', 'Musical bingo:true'], p)
    S.js(sid, r'''(function(){ var c=document.querySelector("#hpBody .card"); var i=c.querySelector('input[type="text"]'); i.value="Quinn's Quiz";
      [].filter.call(c.querySelectorAll("button"), function(b){ return b.textContent==="Save"; })[0].click(); return true; })()''')
    S.until(sid, '[].some.call(document.querySelectorAll("#hpBody .msg"), function(m){ return m.textContent==="Saved."; })', 15)
    br = S.W.table('vp_host_brands') or []
    ok('ON: the name for the TV is the host\'s own: brand-save kept "Quinn\'s Quiz" for this login, the page says Saved.',
       len(br) == 1 and br[0].get('auth_user_id') == UID and br[0].get('name') == "Quinn's Quiz" and 'Saved.' in (S.json(sid, PAGE, {}) or {}).get('msgs', []), br)
    ok('ON: still no sideways scroll and no script error after both saves', (S.json(sid, PAGE, {}) or {}).get('wide', 9) <= 1 and S.js(sid, '(window.__errs||[]).length') == 0,
       S.js(sid, 'JSON.stringify(window.__errs||[])'))
    S.close_tab(tid)

    print('\n3. Switched ON: Your account, for an owner who is also a host')
    up, d, asked = billing_line(True)
    ok('ON: Your account shows "See your host plan", linking to host-plan.html', up is True and d.get('hidden') is False and d.get('painted')
       and d.get('text') == 'You also have a venueplay host plan. See your host plan' and d.get('href') == 'host-plan.html' and d.get('errs') == 0, d)

    print('\n4. Switched ON: HQ > Hosts')
    tid, sid = hq()
    ok('ON: the Hosts tab shows', S.until(sid, '!document.getElementById("vphTab").hidden', 10) is True)
    S.js(sid, 'document.getElementById("vphTab").click(); true')
    S.until(sid, '!!document.querySelector(\'#paneHosts [data-vph-host="%s"]\')' % HOSTID, 15)
    c = S.json(sid, HQCARD, {}) or {}
    ok('ON: Quiz Co Rig is listed Live with "Hand billing on" and a "Turn hand billing off" button',
       'Quiz Co Rig' in c.get('text', '') and c.get('status') == 'Live' and c.get('plan') == 'on' and c.get('badge') == 'Hand billing on'
       and c.get('sw') == 'Turn hand billing off', c)
    ok('ON: its venue Deepwater Hotel shows the 7 teams the host saved; Add host is offered; no script error',
       'Deepwater Hotel' in c.get('text', '') and '7 teams' in c.get('text', '') and c.get('addhost') is True and c.get('errs') == 0, c)
    S.close_tab(tid)

    print('\n5. Switched ON: a host still Setting up, hand billing off')
    seed(True, 'pending', False)
    tid, sid, p = host_page()
    ok('ON, setting up: the page says so at the top, never an error', p.get('status') == "Your host plan is still being set up. We'll be in touch."
       and p.get('sub') == 'Quiz Co Rig: 6 teams across 1 venue.' and p.get('errs') == 0, p)
    S.close_tab(tid)
    tid, sid = hq()
    S.until(sid, '!document.getElementById("vphTab").hidden', 10)
    S.js(sid, 'document.getElementById("vphTab").click(); true')
    S.until(sid, '!!document.querySelector(\'#paneHosts [data-vph-host="%s"]\')' % HOSTID, 15)
    c = S.json(sid, HQCARD, {}) or {}
    ok('ON, setting up: HQ shows "Setting up", "Hand billing off", the make-them-Live note and NO hand billing button',
       c.get('status') == 'Setting up' and c.get('plan') == 'off' and c.get('pending') is True and c.get('sw') is None, c)
    S.close_tab(tid)

    print('\n6. Flag exactness: VPH_HOST_PLAN set to anything but exactly "1" is OFF')
    seen = {}
    for val in ('true', '0', 'yes', ' 1'):
        seed(True)
        S.W.env(VPH_HOST_PLAN=val)
        tid, sid, p = host_page()
        seen[val] = [p.get('sub'), p.get('cards'), any(c == '/host-plan/me' for c, _b in S.W.calls)]
        S.close_tab(tid)
    ok('OFF at VPH_HOST_PLAN "true", "0", "yes" and " 1": the host page says "The host plan is not available yet." and shows no card',
       all(v == ['The host plan is not available yet.', [], True] for v in seen.values()), seen)

    print('\n7. Nothing was sent, and nothing wrote to Stripe')
    ok('no email and no text went out in the whole run (the fake Resend, the SMS hook, Mobile Message / ClickSend)',
       not emails() and not texts(), [emails(), texts()])
    sc = S.W.stripe() or []
    ok('nothing wrote to Stripe: every recorded Stripe call is a GET (Your account\'s own subscription read), each with its method',
       len(sc) >= 1 and not stripe_writes(sc), sc)

    print('\n8. THE CAPTURE IS NOT BLIND: one text each way, one email and one Stripe write, sent by the Worker\'s own code, are seen')
    t0 = len(texts())
    r = S.W._send({'ask': 'control', 'via': 'hook'})
    ok('CONTROL: a code text through the SMS hook (vpsSendCodeText) is counted', r.get('status') == 200 and len(texts()) == t0 + 1, [r, len(texts()) - t0])
    t0 = len(texts())
    s0 = len(S.W._send({'ask': 'sms'})['body'])
    r = S.W._send({'ask': 'control', 'via': 'provider'})
    sms_new = [x.get('url', '') for x in S.W._send({'ask': 'sms'})['body'][s0:]]
    ok('CONTROL: a text through vpaSendSms is counted EXACTLY twice, once at api.mobilemessage.com.au and once at rest.clicksend.com (its fallback)',
       r.get('status') == 200 and len(texts()) == t0 + 2 and len(sms_new) == 2
       and any(u.startswith('https://api.mobilemessage.com.au/') for u in sms_new) and any(u.startswith('https://rest.clicksend.com/') for u in sms_new),
       [r, len(texts()) - t0, sms_new])
    e0 = len(emails())
    r = S.W._send({'ask': 'control', 'via': 'email'})
    ok('CONTROL: an email through Resend (vpaSendEmail) is counted', r.get('status') == 200 and len(emails()) == e0 + 1, [r, len(emails()) - e0])
    S.W.seed('vp_platform_admins', [])
    n0 = len(S.W.stripe() or [])
    r = S.W.ask('POST', '/account/portal', {}, {'Authorization': 'Bearer fake-token', 'X-VP-Venue': V1, 'Content-Type': 'application/json'})
    new = (S.W.stripe() or [])[n0:]
    ok('CONTROL: a real Stripe-writing route (/account/portal) is recorded as a POST and counted as a write',
       r.get('status') == 200 and len(new) == 1 and new[0].get('method') == 'POST' and 'billing_portal/sessions' in new[0].get('url', '')
       and stripe_writes(new) == new, [r, new])
finally:
    S.close()

print('\nALL %d CHECKS PASSED' % ran if not bad else '\n%d of %d checks passed' % (ran - bad, ran))
sys.exit(1 if bad else 0)
