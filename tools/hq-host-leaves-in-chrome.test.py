#!/usr/bin/env python3
"""HQ > HOSTS, A HOST LEAVES, IN A REAL BROWSER: TAKE OFF THE PLAN (THE RUNNING-GAME GUARD, "TAKE OFF ANYWAY") AND
CLOSE HOST (host proof G2b, 1 Dec 2026, builds/HOST-PROOF-G2-1DEC.md; gap 3 of builds/HOST-PROOF-B-1DEC.md, claim C2).

builds/row-host-leaves-1dec.md and review-host-leaves-1dec MUST 1: taking a venue off a host's plan deletes the host's
staff row there, and the game Worker checks staff on every host call, so a game running there would freeze. The billing
Worker's venue-end (vphAdminVenueEnd) reads vp_sessions first (lobby, running or paused, opened in the last 12 hours):
409 with words unless HQ sent running_ok === true, 503 when that read fails, and nothing written in either case. Close
host takes each venue off in turn (never with running_ok) and then marks the host ended. These were only run in jsc
(host-plan-next.test.js 4 and 13, a fake DOM). This opens the REAL hq.html in headless Chrome (tools/browser-rig/
admin_site.py, the REAL billing Worker in jsc, the hq_scenario business, VPH_HOST_PLAN '1' on that Worker only), signed in
as an owner admin, with the Worker's clock FIXED at 15 Dec 2026 20:00 Brisbane (billing-stdio {ask:'now'}).

The host: Leaving Quiz Co, Live, hand billing on, a recorded bill, and two pubs on its plan (each with the host's
staff row, made by the link):
  Leaves Pub C  a trivia game RUNNING there, opened at 7:00 pm today; nobody else can run a game there
  Leaves Pub D  only a session left "running" from 12 h 01 min ago (just outside the 12 hours: not a game on now); its
                own manager can run games
and a second host, Edge Quiz Co, with one pub:
  Leaves Pub E  a session "running" from 11 h 59 min ago (started 8:01 am; just inside the 12 hours: a game on now)
  Leaves Pub F  a session "running" from EXACTLY 12 h ago (started 8:00 am; the window is "12 hours or less": blocks)

  1 close, guarded  Close host: asked on the page with the words for 2 venues, Cancel = nothing; OK stops at Pub C with the
                    Worker's running words + "Tap Close host again when that game has finished.", red; nothing changed
                    (both links active, host Live, hand billing on); running_ok never sent
  2 take off, guarded  Take off the plan at Pub C: asked; OK = the Worker's running words in red AND a second ask with
                    "Take off anyway" / "Wait"; Wait = nothing changed (link active, the host's staff row still there);
                    the 12 h edge: Pub E's 11h59 session blocks the same way ("started 8:01 am"), Wait changes nothing
  3 unreadable      the session table cannot be read: red "Nothing was changed: could not check for a game running ...",
                    no second ask, nothing changed (390x844: the words on screen, no sideways scroll)
  4 take off anyway OK and "Take off anyway": one call with running_ok true; the link ended (reason HQ), the host's staff
                    row gone, the running session and the venue untouched; red "has no host and no venueplay account now"
  5 close           Close host again: asked for 1 venue; OK = Pub D off (the 12h01 session does not block), the host
                    ended with hand billing off, gone from the list, "Leaving Quiz Co is closed." then the carry-on line (red: no email held for
                    Pub D, call them); nothing deleted or undone: host, links, venues, bill, both sessions (Pub D's still
                    "running"), the manager and every audit row of the host all still there
  no email, no text (the SMS hook, Mobile Message / ClickSend), no Stripe WRITE (every Stripe call is a
  GET; one with no method counts as a write) and no Stripe call naming the host or its pubs in the whole run (HQ's own
  venue-list reads are allowed); no script error
  6 control         one text through the SMS hook (exactly once), one through vpaSendSms (exactly twice, once at
                    api.mobilemessage.com.au and once at rest.clicksend.com) and one email (exactly once), sent by the
                    Worker's own senders (billing-stdio {ask:'control'}) (fix 2, review-host-proof-g2-fix1-1dec)

Takes the heavy lock first (VP_WAIT_LOCK seconds to wait): one Chrome suite at a time.

    python3 tools/hq-host-leaves-in-chrome.test.py
"""
import calendar, datetime, json, os, re, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
import gatelib  # noqa: E402
import admin_site, hq_scenario  # noqa: E402

PASS, FAIL = [0], [0]

if not gatelib.hold_lock_or_refuse('hq-host-leaves-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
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


# The fixed clock: 15 Dec 2026 20:00 in Brisbane (10:00 UTC).
NOW_MS = calendar.timegm(datetime.datetime(2026, 12, 15, 10, 0, 0).timetuple()) * 1000
HID = '69000000-0000-4000-8000-000000000001'
HUID = '69100000-0000-4000-8000-000000000001'
MGR = '69100000-0000-4000-8000-000000000002'
VC, VD = '69200000-0000-4000-8000-000000000001', '69200000-0000-4000-8000-000000000002'
LC, LD = '69300000-0000-4000-8000-000000000001', '69300000-0000-4000-8000-000000000002'
BILL = '69400000-0000-4000-8000-000000000001'
# The 12-hour edge (fix 1): a second host with one pub whose session is 11h59 old.
HID2 = '69000000-0000-4000-8000-000000000002'
HUID2 = '69100000-0000-4000-8000-000000000003'
VE, LE = '69200000-0000-4000-8000-000000000003', '69300000-0000-4000-8000-000000000003'
VF, LF = '69200000-0000-4000-8000-000000000004', '69300000-0000-4000-8000-000000000004'
RUNNING = ('A game is running at Leaves Pub C (started 7:00 pm). Taking the venue off now would freeze the host\'s console '
           'there. Wait until it finishes.')
UNKNOWN = 'Nothing was changed: could not check for a game running at this venue just now. Try again.'
RUNNING_E = ('A game is running at Leaves Pub E (started 8:01 am). Taking the venue off now would freeze the host\'s console '
             'there. Wait until it finishes.')
RUNNING_F = ('A game is running at Leaves Pub F (started 8:00 am). Taking the venue off now would freeze the host\'s console '
             'there. Wait until it finishes.')
ALONE_C = 'Leaves Pub C has no host and no venueplay account now. Offer it its own account, or close it.'

S = admin_site.Site(extra_db=hq_scenario.extra_db(), live_tables=['vp_admin_audit'])
hq_scenario.seed(S)
W = S.W
W._send({'ask': 'now', 'ms': NOW_MS})
# Live has every sender set up: so does this rig (fake addresses and logins; nothing leaves, every try is recorded).
W.env(SEND_SMS_HOOK_URL='https://sms-hook.rig/', SEND_SMS_HOOK_SECRET='dGVzdC1zZWNyZXQtb25seQ==',
      MOBILEMESSAGE_USERNAME='rig-mm-user', MOBILEMESSAGE_PASSWORD='rig-mm-pass',
      CLICKSEND_USERNAME='rig-cs-user', CLICKSEND_API_KEY='rig-cs-key')


def venue(vid, name):
    return {'id': vid, 'name': name, 'slug': name.lower().replace(' ', '-'), 'status': 'active', 'suspended_reason': None,
            'created_at': '2026-11-01T00:00:00.000Z', 'timezone': 'Australia/Brisbane', 'founding_id': None, 'group_id': None,
            'host_account_id': HID, 'max_players': 60, 'au_state': 'QLD', 'postcode': '4223', 'join_code': 'HL' + vid[-4:],
            'terms_required': False}


W.seed('vp_venues', W.table('vp_venues') + [venue(VC, 'Leaves Pub C'), venue(VD, 'Leaves Pub D'),
                                            dict(venue(VE, 'Leaves Pub E'), host_account_id=HID2),
                                            dict(venue(VF, 'Leaves Pub F'), host_account_id=HID2)])
W.seed('vp_host_accounts', [{'id': HID, 'auth_user_id': HUID, 'trading_name': 'Leaving Quiz Co', 'contact_name': 'Lee', 'email': None,
                             'mobile': '0491 570 007', 'status': 'active', 'plan_on': True, 'billing_mode': 'manual', 'bill_day': 1,
                             'src': 'hq', 'notes': None, 'created_at': '2026-11-01T00:00:00.000Z', 'updated_at': '2026-11-01T00:00:00.000Z'},
                            {'id': HID2, 'auth_user_id': HUID2, 'trading_name': 'Edge Quiz Co', 'contact_name': 'Eve', 'email': None,
                             'mobile': '0491 570 009', 'status': 'active', 'plan_on': True, 'billing_mode': 'manual', 'bill_day': 1,
                             'src': 'hq', 'notes': None, 'created_at': '2026-11-01T00:00:00.000Z', 'updated_at': '2026-11-01T00:00:00.000Z'}])
W.seed('vp_host_venues', [
    {'id': LC, 'host_id': HID, 'venue_id': VC, 'games': ['trivia'], 'nights': [], 'team_count': 6, 'pending_team_count': None,
     'status': 'active', 'started_at': '2026-11-02T00:00:00.000Z', 'created_at': '2026-11-02T00:00:00.000Z'},
    {'id': LD, 'host_id': HID, 'venue_id': VD, 'games': ['trivia', 'musical'], 'nights': [], 'team_count': 8, 'pending_team_count': None,
     'status': 'active', 'started_at': '2026-11-03T00:00:00.000Z', 'created_at': '2026-11-03T00:00:00.000Z'},
    {'id': LE, 'host_id': HID2, 'venue_id': VE, 'games': ['trivia'], 'nights': [], 'team_count': 5, 'pending_team_count': None,
     'status': 'active', 'started_at': '2026-11-04T00:00:00.000Z', 'created_at': '2026-11-04T00:00:00.000Z'},
    {'id': LF, 'host_id': HID2, 'venue_id': VF, 'games': ['trivia'], 'nights': [], 'team_count': 5, 'pending_team_count': None,
     'status': 'active', 'started_at': '2026-11-05T00:00:00.000Z', 'created_at': '2026-11-05T00:00:00.000Z'}])
W.seed('vp_host_events', [
    # When each host plan started (13 Dec 2026, builds/host-free-month-13dec.md): billing first on 1 Sep 2026 (host_saved rows),
    # so HQ > Hosts shows a bill day (the 1st) and a next bill, not a red "not on record" line, for both switched-on hosts.
    {'id': '69500000-0000-4000-8000-0000000000f1', 'host_id': HID, 'venue_id': None, 'action': 'host_saved',
     'detail': {'change': {'plan_on': True}}, 'at': '2026-08-31T14:30:00.000Z'},
    {'id': '69500000-0000-4000-8000-0000000000f2', 'host_id': HID2, 'venue_id': None, 'action': 'host_saved',
     'detail': {'change': {'plan_on': True}}, 'at': '2026-08-31T14:30:00.000Z'},
    {'id': '69500000-0000-4000-8000-000000000001', 'host_id': HID, 'venue_id': VC, 'action': 'host_venue_linked',
     'detail': {'link_id': LC, 'row': {'team_count': 6}, 'staff_made': True}, 'at': '2026-11-02T00:00:00.000Z'},
    {'id': '69500000-0000-4000-8000-000000000002', 'host_id': HID, 'venue_id': VD, 'action': 'host_venue_linked',
     'detail': {'link_id': LD, 'row': {'team_count': 8}, 'staff_made': True}, 'at': '2026-11-03T00:00:00.000Z'}])
W.seed('vp_host_bills', [
    {'id': BILL, 'host_id': HID, 'period_start': '2026-12-01', 'period_end': '2027-01-01', 'teams': 14, 'rate_cents': 250, 'amount_cents': 3500,
     'method': 'manual', 'status': 'recorded', 'reference': 'INV-90', 'note': None, 'venues': [], 'created_at': '2026-11-25T00:00:00.000Z'}])
W.seed('vp_venue_staff', [
    {'id': 'hs-c', 'auth_user_id': HUID, 'venue_id': VC, 'role': 'host', 'display_name': 'Lee'},
    {'id': 'hs-d', 'auth_user_id': HUID, 'venue_id': VD, 'role': 'host', 'display_name': 'Lee'},
    {'id': 'mg-d', 'auth_user_id': MGR, 'venue_id': VD, 'role': 'manager', 'display_name': 'Dee Manager'},
    {'id': 'hs-e', 'auth_user_id': HUID2, 'venue_id': VE, 'role': 'host', 'display_name': 'Eve'},
    {'id': 'hs-f', 'auth_user_id': HUID2, 'venue_id': VF, 'role': 'host', 'display_name': 'Eve'}])
W.seed('vp_sessions', W.table('vp_sessions') + [
    {'id': 'sess-leave-c', 'venue_id': VC, 'status': 'running', 'format': 'trivia', 'created_at': '2026-12-15T09:00:00.000Z',
     'opened_at': '2026-12-15T09:00:00.000Z', 'started_at': '2026-12-15T09:00:00.000Z'},
    # 12 h 01 min before the fixed clock (10:00 UTC): just OUTSIDE the game-on window, so it never blocks.
    {'id': 'sess-leave-d', 'venue_id': VD, 'status': 'running', 'format': 'trivia', 'created_at': '2026-12-14T21:59:00.000Z',
     'opened_at': '2026-12-14T21:59:00.000Z', 'started_at': '2026-12-14T21:59:00.000Z'},
    # 11 h 59 min before: just INSIDE it (8:01 am Brisbane), so it blocks.
    {'id': 'sess-edge-e', 'venue_id': VE, 'status': 'running', 'format': 'trivia', 'created_at': '2026-12-14T22:01:00.000Z',
     'opened_at': '2026-12-14T22:01:00.000Z', 'started_at': '2026-12-14T22:01:00.000Z'},
    # EXACTLY 12 h before (8:00 am Brisbane): on the edge; the read is created_at >= now - 12 h, so it blocks.
    {'id': 'sess-edge-f', 'venue_id': VF, 'status': 'running', 'format': 'trivia', 'created_at': '2026-12-14T22:00:00.000Z',
     'opened_at': '2026-12-14T22:00:00.000Z', 'started_at': '2026-12-14T22:00:00.000Z'}])
EVENTS0 = [e['id'] for e in W.table('vp_host_events') if e.get('host_id') == HID]


def js(sid, e):
    return S.js(sid, e)


def click(sid, sel):
    return js(sid, '(function(){var b=document.querySelector(%s); if(!b) return false; b.scrollIntoView({block:"center"}); b.click(); return true;})()' % json.dumps(sel))


def asked(sid):
    """The on-page ask: its words and its two buttons, once it is up (None if it never comes)."""
    if not S.until(sid, '!!document.getElementById("vpAskGo")', 8):
        return None
    return js(sid, '(function(){var a=document.getElementById("vpAsk")||{}, g=document.getElementById("vpAskGo"), c=document.getElementById("vpAskCancel"); '
                   'return {t:a.innerText||"", yes:g?g.textContent:"", no:c?c.textContent:""};})()')


def answer(sid, yes):
    click(sid, '#vpAskGo' if yes else '#vpAskCancel')
    S.until(sid, '!document.getElementById("vpAskGo")', 8)
    time.sleep(0.8)


def msg(sid, hid=HID):
    return js(sid, '(function(){var m=document.querySelector(\'[data-vph-msg="%s"]\'); return m ? {t:m.textContent, red:/255, 107, 107|#FF6B6B/i.test(m.getAttribute("style")||"")} : null;})()' % hid)


def stripe_writes(n0, ids):
    """Stripe calls since n0 that WRITE or name the host or its pubs. A write is any method but GET (a DELETE cancel and
    a POST with no params carry no body), a call with NO method recorded, or a call with a body. HQ's own panes read
    Stripe (GET, no body) for the venue list while the page loads; the host plan must neither charge, invoice nor read
    for this host."""
    return [(c.get('method', 'MISSING'), c['url']) for c in W.stripe()[n0:]
            if c.get('method', 'MISSING') != 'GET' or c.get('body') or any(i in c.get('url', '') for i in ids)]


def texts():
    """EVERY text the Worker tried: the SMS hook ({ask:'texts'}) and Mobile Message / ClickSend / any sms host ({ask:'sms'})."""
    return W._send({'ask': 'texts'})['body'] + W._send({'ask': 'sms'})['body']


def calls(path):
    return [c for c in W.calls if c[0] == path]


def links():
    return dict((l['id'], l) for l in W.table('vp_host_venues') if l.get('host_id') == HID)


def staff(vid, role='host'):
    return [s for s in W.table('vp_venue_staff') if s.get('venue_id') == vid and s.get('role') == role]


def host():
    return [h for h in W.table('vp_host_accounts') if h['id'] == HID][0]


def session(sid_):
    return [s for s in W.table('vp_sessions') if s['id'] == sid_]


def open_hosts(width, height, mobile=False):
    tid, sid = S.open('/app/hq.html?as=admin', width, height, mobile)
    S.until(sid, '!!document.querySelector(\'#hqGroups [data-group="sales"]\')', 25)
    click(sid, '#hqGroups [data-group="sales"]')
    S.until(sid, '(function(){var t=document.getElementById("vphTab"); return !!t && !t.hidden && t.getClientRects().length > 0;})()', 15)
    click(sid, '#vphTab')
    S.until(sid, '!!document.querySelector(\'[data-vph-host="%s"]\')' % HID, 10)
    time.sleep(0.5)
    return tid, sid


def take_off(sid, link):
    click(sid, '[data-vph-act="end"][data-link="%s"]' % link)


try:
    sent0, texts0, stripe0 = len(W.sent()), len(texts()), len(W.stripe())
    W.env(VPH_HOST_PLAN='1')

    print('\n1. CLOSE HOST WHILE A GAME RUNS: asked, then it stops at that venue and changes nothing')
    tid, sid = open_hosts(1280, 1000)
    n_end, n_save = len(calls('/admin/host-plan/venue-end')), len(calls('/admin/host-plan/host-save'))
    click(sid, '[data-vph-act="close"][data-host="%s"]' % HID)
    a = asked(sid)
    ok('Close host asks on the page: "Close Leaving Quiz Co? Their 2 venues are taken off the plan ... Bills already recorded stay. Nothing is charged. Each pub is told it can carry on with venueplay itself, and HQ gets a ticket for each."',
       a and 'Close Leaving Quiz Co? Their 2 venues are taken off the plan and their access there goes. Hand billing goes off. Bills already recorded stay. Nothing is charged. Each pub is told it can carry on with venueplay itself, and HQ gets a ticket for each.' in a['t'], a)
    answer(sid, False)
    ok('Cancel: nothing sent', len(calls('/admin/host-plan/venue-end')) == n_end and len(calls('/admin/host-plan/host-save')) == n_save)
    click(sid, '[data-vph-act="close"][data-host="%s"]' % HID)
    asked(sid)
    answer(sid, True)
    S.until(sid, '/stopped/.test((document.querySelector(\'[data-vph-msg="%s"]\')||{}).textContent||"")' % HID, 10)
    m = msg(sid)
    ok('OK: it stops at Pub C, in red, with the Worker\'s running words and "Tap Close host again when that game has finished."',
       m and m['red'] and m['t'] == 'Leaving Quiz Co: stopped at Leaves Pub C. ' + RUNNING + ' Nothing after that was changed. Tap Close host again when that game has finished.', m)
    ls = links()
    ok('nothing changed: both links active, the host Live with hand billing on, both host staff rows there',
       ls[LC]['status'] == 'active' and ls[LD]['status'] == 'active' and host()['status'] == 'active' and host()['plan_on'] is True
       and len(staff(VC)) == 1 and len(staff(VD)) == 1, [ls[LC]['status'], ls[LD]['status'], host()['status'], host()['plan_on']])
    ends = calls('/admin/host-plan/venue-end')[n_end:]
    ok('Close host sent one venue-end (Pub C), never with running_ok, and never asked to end the host',
       len(ends) == 1 and ends[0][1].get('link_id') == LC and 'running_ok' not in ends[0][1] and len(calls('/admin/host-plan/host-save')) == n_save, ends)

    print('\n2. TAKE OFF THE PLAN WHILE A GAME RUNS: asked twice, "Wait" changes nothing')
    take_off(sid, LC)
    a = asked(sid)
    ok('Take off the plan asks first: "Take Leaves Pub C off this host\'s plan? Their access there goes too. The pub is told it can carry on with venueplay itself."',
       a and "Take Leaves Pub C off this host's plan? Their access there goes too. The pub is told it can carry on with venueplay itself." in a['t'], a)
    answer(sid, True)
    a = asked(sid)
    ok('the Worker\'s 409: a second ask with its words and "Take it off anyway?"', a and (RUNNING + ' Take it off anyway?') in a['t'], a)
    ok('...its buttons say "Take off anyway" and "Wait"', a and a['yes'] == 'Take off anyway' and a['no'] == 'Wait', a)
    m = msg(sid)
    ok('...and the running words are on the host card in red behind it', m and m['red'] and m['t'] == RUNNING, m)
    n_end = len(calls('/admin/host-plan/venue-end'))
    answer(sid, False)
    ok('Wait: nothing more sent, Pub C still on the plan, the host\'s staff row still there',
       len(calls('/admin/host-plan/venue-end')) == n_end and links()[LC]['status'] == 'active' and len(staff(VC)) == 1)
    # THE 12-HOUR EDGE (fix 1, review F5): Pub E's session is 11h59 old, so it is a game on now.
    take_off(sid, LE)
    asked(sid)
    answer(sid, True)
    a = asked(sid)
    m = msg(sid, HID2)
    n_end = len(calls('/admin/host-plan/venue-end'))
    answer(sid, False)
    le = [l for l in W.table('vp_host_venues') if l['id'] == LE][0]
    ok('the 12 h edge: Pub E\'s 11h59 session blocks it: the Worker\'s words "(started 8:01 am)" and the "Take off anyway" ask; Wait changes nothing',
       a and (RUNNING_E + ' Take it off anyway?') in a['t'] and a['yes'] == 'Take off anyway' and m and m['red'] and m['t'] == RUNNING_E
       and len(calls('/admin/host-plan/venue-end')) == n_end and le['status'] == 'active' and len(staff(VE)) == 1, [a, m, le.get('status')])
    take_off(sid, LF)
    asked(sid)
    answer(sid, True)
    a = asked(sid)
    m = msg(sid, HID2)
    n_end = len(calls('/admin/host-plan/venue-end'))
    answer(sid, False)
    lf = [l for l in W.table('vp_host_venues') if l['id'] == LF][0]
    ok('exactly 12 h: Pub F\'s session from 8:00 am still blocks it (the window includes 12 h 00): the words "(started 8:00 am)", the ask; Wait changes nothing',
       a and (RUNNING_F + ' Take it off anyway?') in a['t'] and a['yes'] == 'Take off anyway' and m and m['red'] and m['t'] == RUNNING_F
       and len(calls('/admin/host-plan/venue-end')) == n_end and lf['status'] == 'active' and len(staff(VF)) == 1, [a, m, lf.get('status')])
    S.close_tab(tid)

    print('\n3. THE SESSION TABLE CANNOT BE READ (390x844): nothing changes and the words say so')
    tid, sid = open_hosts(390, 844, True)
    W.missing('vp_sessions', True)
    n_end = len(calls('/admin/host-plan/venue-end'))
    take_off(sid, LC)
    asked(sid)
    answer(sid, True)
    S.until(sid, '/could not check/.test((document.querySelector(\'[data-vph-msg="%s"]\')||{}).textContent||"")' % HID, 10)
    m = msg(sid)
    W.missing('vp_sessions', False)
    ok('red: "Nothing was changed: could not check for a game running at this venue just now. Try again."', m and m['red'] and m['t'] == UNKNOWN, m)
    ok('...no "Take off anyway" ask (a 503 is not a running game)', js(sid, '!document.getElementById("vpAskGo")') is True)
    ok('...one call, without running_ok, and nothing changed', len(calls('/admin/host-plan/venue-end')) == n_end + 1
       and 'running_ok' not in calls('/admin/host-plan/venue-end')[-1][1] and links()[LC]['status'] == 'active' and len(staff(VC)) == 1)
    ok('...the words are on the phone screen and the Hosts pane has no sideways scroll',
       js(sid, '(function(){var m=document.querySelector(\'[data-vph-msg="%s"]\'); if(!m) return false; m.scrollIntoView({block:"center"}); var r=m.getBoundingClientRect(); '
               'return r.width>0 && r.left>=0 && r.right<=innerWidth+1 && document.documentElement.scrollWidth<=innerWidth+1;})()' % HID) is True,
       js(sid, '[document.documentElement.scrollWidth, window.innerWidth]'))
    errs = js(sid, 'JSON.stringify(window.__errs||[])')
    ok('no script error on the phone', errs == '[]', errs)
    S.close_tab(tid)

    print('\n4. TAKE OFF ANYWAY: the link ends, the host\'s access goes, the game and the venue are left alone')
    tid, sid = open_hosts(1280, 1000)
    n_end = len(calls('/admin/host-plan/venue-end'))
    take_off(sid, LC)
    asked(sid)
    answer(sid, True)
    asked(sid)
    answer(sid, True)
    S.until(sid, '/no host and no venueplay account/.test((document.querySelector(\'[data-vph-msg="%s"]\')||{}).textContent||"")' % HID, 10)
    ends = calls('/admin/host-plan/venue-end')[n_end:]
    ok('two calls: the first without running_ok (409), the second with running_ok exactly true',
       len(ends) == 2 and 'running_ok' not in ends[0][1] and ends[1][1].get('running_ok') is True and ends[1][1].get('link_id') == LC, ends)
    lc = links()[LC]
    ok('Pub C\'s link is ended (reason "HQ", an end time), not deleted', lc['status'] == 'ended' and lc.get('ended_reason') == 'HQ' and bool(lc.get('ended_at')), lc)
    ok('the host\'s staff row at Pub C is gone; Pub D\'s is still there', staff(VC) == [] and len(staff(VD)) == 1)
    ok('the running game is left alone (its session still running) and Pub C is still a venue',
       session('sess-leave-c') and session('sess-leave-c')[0]['status'] == 'running' and [v for v in W.table('vp_venues') if v['id'] == VC])
    m = msg(sid)
    # The carry-on line (11 Dec 2026): the rig holds no email for Pub C, so HQ is told to call, with the ticket.
    ok('red words: "Done. Leaves Pub C has no host and no venueplay account now. Offer it its own account, or close it." then "We hold no email for Leaves Pub C, so nothing was sent: call them. Ticket #..."',
       m and m['red'] and re.match(re.escape('Done. ' + ALONE_C + ' We hold no email for Leaves Pub C, so nothing was sent: call them. Ticket #') + r'\d+\.$', m['t']), m)
    ok('Pub C has left the host\'s card; Pub D is still on it',
       js(sid, '!document.querySelector(\'[data-vph-link="%s"]\') && !!document.querySelector(\'[data-vph-link="%s"]\')' % (LC, LD)) is True)

    print('\n5. CLOSE HOST: Pub D off, the host closed, nothing deleted')
    EVENTS5 = [e['id'] for e in W.table('vp_host_events') if e.get('host_id') == HID]   # the seed rows AND the rows this run wrote
    click(sid, '[data-vph-act="close"][data-host="%s"]' % HID)
    a = asked(sid)
    ok('the ask now says "Their 1 venue is taken off the plan"', a and 'Close Leaving Quiz Co? Their 1 venue is taken off the plan and their access there goes.' in a['t'], a)
    answer(sid, True)
    S.until(sid, '!document.querySelector(\'[data-vph-host="%s"]\')' % HID, 10)
    time.sleep(0.4)
    h = host()
    ok('Pub D\'s link ended (its 12h01 session is outside the 12 hours: not a game on now) with the reason "HQ: host closed"',
       links()[LD]['status'] == 'ended' and links()[LD].get('ended_reason') == 'HQ: host closed', links()[LD])
    ok('the host is closed: status ended, hand billing off, an end time', h['status'] == 'ended' and h['plan_on'] is False and bool(h.get('ended_at')), h)
    note = js(sid, '(function(){var n=document.querySelector("[data-vph-note]"); return n ? {t:n.textContent, red:/255, 107, 107|#FF6B6B/i.test(n.getAttribute("style")||"")} : null;})()')
    ok('the host leaves the list and the note says "Leaving Quiz Co is closed." then the carry-on line, red because no email reached Pub D (HQ calls; its ticket named)',
       js(sid, '!document.querySelector(\'[data-vph-host="%s"]\')' % HID) is True and note
       and re.match(re.escape('Leaving Quiz Co is closed. We hold no email for Leaves Pub D, so nothing was sent: call them. Ticket #') + r'\d+\.$', note['t']) and note['red'], note)
    ok('nothing deleted or undone: the host row, both links, both venues, the bill (still recorded), both sessions (Pub D\'s still "running"), the manager and every audit row',
       len([x for x in W.table('vp_host_accounts') if x['id'] == HID]) == 1 and len(links()) == 2
       and len([v for v in W.table('vp_venues') if v['id'] in (VC, VD)]) == 2
       and [b['status'] for b in W.table('vp_host_bills') if b['id'] == BILL] == ['recorded']
       and session('sess-leave-c') and session('sess-leave-d') and len(staff(VD, 'manager')) == 1
       and session('sess-leave-d')[0]['status'] == 'running' and session('sess-leave-c')[0]['status'] == 'running'
       and set(EVENTS0) <= set(e['id'] for e in W.table('vp_host_events') if e.get('host_id') == HID)
       and len(EVENTS5) > len(EVENTS0) and set(EVENTS5) <= set(e['id'] for e in W.table('vp_host_events') if e.get('host_id') == HID),
       [session('sess-leave-d'), [b['status'] for b in W.table('vp_host_bills') if b['id'] == BILL],
        sorted(set(EVENTS5) - set(e['id'] for e in W.table('vp_host_events') if e.get('host_id') == HID)), len(EVENTS0), len(EVENTS5)])
    print('  info Stripe calls by HQ during the run: %d, e.g. %s' % (len(W.stripe()) - stripe0, sorted(set(c['url'].split('?')[0] for c in W.stripe()[stripe0:]))[:4]))
    ok('no email, no text, and no Stripe write or call naming this host or its pubs in the whole run (HQ\'s own venue-list GETs aside)',
       len(W.sent()) == sent0 and len(texts()) == texts0 and stripe_writes(stripe0, (HID, VC, VD)) == [],
       [len(W.sent()) - sent0, texts()[texts0:][:3], stripe_writes(stripe0, (HID, VC, VD)), [c['url'] for c in W.stripe()[stripe0:]][:6]])
    errs = js(sid, 'JSON.stringify(window.__errs||[])')
    ok('no script error at 1280', errs == '[]', errs)
    S.close_tab(tid)

    print('\n6. THE TEXT CAPTURE IS NOT BLIND: one text each way, sent by the Worker\'s own senders, is counted')
    t0 = len(texts())
    rh = W._send({'ask': 'control', 'via': 'hook'})
    t1 = len(texts())
    s0 = len(W._send({'ask': 'sms'})['body'])
    rp = W._send({'ask': 'control', 'via': 'provider'})
    t2 = len(texts())
    sms_new = [x.get('url', '') for x in W._send({'ask': 'sms'})['body'][s0:]]
    ok('CONTROL: a code text through the SMS hook is counted EXACTLY once, and one through vpaSendSms EXACTLY twice, once at api.mobilemessage.com.au and once at rest.clicksend.com',
       rh.get('status') == 200 and rp.get('status') == 200 and t1 == t0 + 1 and t2 == t1 + 2 and len(sms_new) == 2
       and any(u.startswith('https://api.mobilemessage.com.au/') for u in sms_new) and any(u.startswith('https://rest.clicksend.com/') for u in sms_new),
       [rh, rp, t1 - t0, t2 - t1, sms_new])
    e0 = len(W.sent())
    re_ = W._send({'ask': 'control', 'via': 'email'})
    ok('CONTROL: an email through Resend (vpaSendEmail) is counted EXACTLY once', re_.get('status') == 200 and len(W.sent()) == e0 + 1, [re_, len(W.sent()) - e0])
finally:
    S.close()

total = PASS[0] + FAIL[0]
print('')
if FAIL[0] == 0 and total:
    print('ALL %d CHECKS PASSED' % total)
else:
    print('%d of %d checks passed' % (PASS[0], total))
EXPECTED = 32
if total != EXPECTED:
    print('EXPECTED %d checks and ran %d.' % (EXPECTED, total))
    sys.exit(1)
sys.exit(1 if FAIL[0] else 0)
