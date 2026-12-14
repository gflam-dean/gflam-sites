#!/usr/bin/env python3
"""HQ > HOSTS HAND BILLING IN A REAL BROWSER: PREVIEW A BILL, RECORD A BILL, THE HAND-BILLING SWITCH (host proof G2a,
1 Dec 2026, builds/HOST-PROOF-G2-1DEC.md; gap 2 of builds/HOST-PROOF-B-1DEC.md).

The host emails (reports/host-emails-v2-30nov.md, E6) say a host is billed $2.50 a team a month, by hand, a month ahead.
HQ's half of that (vp-hosts-hq.js: Preview a bill, Record a bill, Turn hand billing on/off) was only run in jsc against
a fake DOM (host-plan-next.test.js 6 to 11, host-manual-billing.test.js A/B, host-plan-seams.test.js). This opens the
REAL hq.html in headless Chrome (tools/browser-rig/admin_site.py, the REAL billing Worker in jsc behind a pipe, the
hq_scenario business, VPH_HOST_PLAN '1' on that Worker for this run only), signed in as an owner admin, with the Worker's
clock FIXED at 15 Dec 2026 12:00 Brisbane (billing-stdio {ask:'now'}), so the one month that can be billed is January
2027 whatever day the suite runs.

The host: Quiz Co Billing, Live, hand billing OFF, two pubs on its plan (no account of their own):
  Billing Pub A  6 teams, going down to 5 from the next bill, linked 20 Nov, on December's recorded bill
  Billing Pub B  4 teams, linked 10 Dec, NOT on December's bill (it was recorded before the link)
so January's bill is: month ahead 5 + 4 = 9 teams = $22.50, plus a catch-up line for Pub B, 10 to 31 December 2026,
22 of 31 days, 4 x $2.50 x 22 / 31 = $7.10; total $29.60. No GST line: GST is Stripe's (the host is billed by hand).

  1 card     Live, "Hand billing off", "Turn hand billing on", Preview there, NO Record box (the off words instead), the
             "going down to 5 teams from the next bill" note
  2 preview  no dates / a month that has started: the Worker's red words, nothing written; January: the exact words, the
             off words in place of "type", no GST, nothing written, not red
  3 switch   Turn hand billing on: asked on the page, Cancel = nothing; OK = plan_on true, one audit row, the badge, the
             button now says off, the Record box is there
  4 record   words typed: red, nothing asked; a wrong amount: asked, then the Worker's red "not what this period comes to
             ($29.60)", nothing recorded; $29.60 + INV-77: asked with "Nothing is charged or sent.", Cancel = nothing;
             OK = ONE bill (2960, manual, recorded, INV-77, 3 lines), Pub A down to 5 now, the bill row on the card with
             Invoiced/Paid/Void, no email, no text (the SMS hook, Mobile Message / ClickSend), no Stripe
             write (every Stripe call a GET, a call with no method counts as a write) and nothing naming this host; the
             same month again: red "already covers"
  5 off      Turn hand billing off: asked; OK = off, the Record box gone, the recorded bill STAYS
  6 phone    390x844: the preview words on screen, no sideways scroll, no script error
  7 control  one text through the SMS hook (counted exactly once), one through vpaSendSms (counted exactly twice, once
             at api.mobilemessage.com.au and once at rest.clicksend.com) and one email (exactly once), sent by the Worker's
             own senders (billing-stdio {ask:'control'}), so "no email, no text" above could see one (fix 2: exact counts) (fix 1, 1 Dec 2026,
             review-host-proof-g2-1dec F1/F2: the rig records the Stripe method and every provider text)

Takes the heavy lock first (VP_WAIT_LOCK seconds to wait): one Chrome suite at a time.

    python3 tools/hq-host-billing-in-chrome.test.py
"""
import calendar, datetime, json, os, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
import gatelib  # noqa: E402
import admin_site, hq_scenario  # noqa: E402

PASS, FAIL = [0], [0]

if not gatelib.hold_lock_or_refuse('hq-host-billing-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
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


# The fixed clock: 15 Dec 2026 12:00 in Brisbane (02:00 UTC). January 2027 is the one billable month.
NOW_MS = calendar.timegm(datetime.datetime(2026, 12, 15, 2, 0, 0).timetuple()) * 1000
JAN, FEB = '2027-01-01', '2027-02-01'
HID = '68000000-0000-4000-8000-000000000001'
HUID = '68100000-0000-4000-8000-000000000001'
VA, VB = '68200000-0000-4000-8000-000000000001', '68200000-0000-4000-8000-000000000002'
LA, LB = '68300000-0000-4000-8000-000000000001', '68300000-0000-4000-8000-000000000002'
DEC_BILL = '68400000-0000-4000-8000-000000000001'
# 13 Dec 2026 (builds/host-free-month-13dec.md): the preview names the bill's period and the host's bill day before "Total".
PREVIEW = ('Month ahead: 9 teams across 2 venues, $22.50 at $2.50 a team. Catch-up for days no bill has charged yet: '
           'Billing Pub B 10 to 31 December 2026, 4 teams, 22 of 31 days, $7.10. '
           'This bill is for January 2027; the bill day is the 1st of each month. Total $29.60.')
OFF_WORDS = ' Hand billing is off for this host, so no bill can be recorded. Turn it on first.'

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
            'created_at': '2026-11-20T00:00:00.000Z', 'timezone': 'Australia/Brisbane', 'founding_id': None, 'group_id': None,
            'host_account_id': HID, 'max_players': 60, 'au_state': 'QLD', 'postcode': '4221', 'join_code': 'HB' + vid[-4:],
            'terms_required': False}


W.seed('vp_venues', W.table('vp_venues') + [venue(VA, 'Billing Pub A'), venue(VB, 'Billing Pub B')])
W.seed('vp_host_accounts', [{'id': HID, 'auth_user_id': HUID, 'trading_name': 'Quiz Co Billing', 'contact_name': 'Bea', 'email': None,
                             'mobile': '0491 570 006', 'status': 'active', 'plan_on': False, 'billing_mode': 'manual', 'bill_day': 1,
                             'src': 'hq', 'notes': None, 'created_at': '2026-11-19T00:00:00.000Z', 'updated_at': '2026-11-19T00:00:00.000Z'}])
W.seed('vp_host_venues', [
    {'id': LA, 'host_id': HID, 'venue_id': VA, 'games': ['trivia'], 'nights': [], 'team_count': 6, 'pending_team_count': 5,
     'status': 'active', 'started_at': '2026-11-20T00:00:00.000Z', 'created_at': '2026-11-20T00:00:00.000Z'},
    {'id': LB, 'host_id': HID, 'venue_id': VB, 'games': ['trivia', 'musical'], 'nights': [], 'team_count': 4, 'pending_team_count': None,
     'status': 'active', 'started_at': '2026-12-10T00:00:00.000Z', 'created_at': '2026-12-10T00:00:00.000Z'}])
W.seed('vp_host_events', [
    # When the host plan started (13 Dec 2026: the free month and bill day come from it): billing first switched on 1 Sep 2026
    # (a host_saved row, the pre-INBOX 991 form; this suite counts host_manual_billing rows). Bill day the 1st, free month long
    # over, so January is the month billed ahead on 15 Dec, as before. Turned off since (plan_on false in the seed).
    {'id': '68500000-0000-4000-8000-0000000000f1', 'host_id': HID, 'venue_id': None, 'action': 'host_saved',
     'detail': {'change': {'plan_on': True}}, 'at': '2026-08-31T14:30:00.000Z'},
    {'id': '68500000-0000-4000-8000-000000000001', 'host_id': HID, 'venue_id': VA, 'action': 'host_venue_linked',
     'detail': {'link_id': LA, 'row': {'team_count': 6}, 'staff_made': True}, 'at': '2026-11-20T00:00:00.000Z'},
    {'id': '68500000-0000-4000-8000-000000000002', 'host_id': HID, 'venue_id': VB, 'action': 'host_venue_linked',
     'detail': {'link_id': LB, 'row': {'team_count': 4}, 'staff_made': True}, 'at': '2026-12-10T00:00:00.000Z'}])
W.seed('vp_host_bills', [
    {'id': DEC_BILL, 'host_id': HID, 'period_start': '2026-12-01', 'period_end': JAN, 'teams': 6, 'rate_cents': 250, 'amount_cents': 1500,
     'method': 'manual', 'status': 'recorded', 'reference': 'INV-76', 'note': None,
     'venues': [{'kind': 'month', 'venue_id': VA, 'name': 'Billing Pub A', 'team_count': 6, 'amount_cents': 1500}],
     'created_at': '2026-11-25T00:00:00.000Z'}])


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
    time.sleep(0.8)


def msg(sid):
    return js(sid, '(function(){var m=document.querySelector(\'[data-vph-msg="%s"]\'); return m ? {t:m.textContent, red:/255, 107, 107|#FF6B6B/i.test(m.getAttribute("style")||"")} : null;})()' % HID)


def wait_msg(sid, pattern):
    S.until(sid, '%s.test((document.querySelector(\'[data-vph-msg="%s"]\')||{}).textContent||"")' % (pattern, HID), 10)
    time.sleep(0.3)
    return msg(sid)


def card(sid):
    return js(sid, '(document.querySelector(\'[data-vph-host="%s"]\')||{}).innerText||""' % HID)


def has(sid, sel):
    return js(sid, '!!document.querySelector(\'[data-vph-host="%s"] %s\')' % (HID, sel)) is True


def period(sid, ps, pe):
    fill(sid, '[data-vph-ps="%s"]' % HID, ps)
    fill(sid, '[data-vph-pe="%s"]' % HID, pe)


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


def host():
    return [h for h in W.table('vp_host_accounts') if h['id'] == HID][0]


def bills():
    return [b for b in W.table('vp_host_bills') if b.get('host_id') == HID]


def open_hosts(width, height, mobile=False):
    tid, sid = S.open('/app/hq.html?as=admin', width, height, mobile)
    S.until(sid, '!!document.querySelector(\'#hqGroups [data-group="sales"]\')', 25)
    click(sid, '#hqGroups [data-group="sales"]')
    S.until(sid, '(function(){var t=document.getElementById("vphTab"); return !!t && !t.hidden && t.getClientRects().length > 0;})()', 15)
    click(sid, '#vphTab')
    S.until(sid, '!!document.querySelector(\'[data-vph-host="%s"]\')' % HID, 10)
    time.sleep(0.5)
    return tid, sid


try:
    sent0, texts0, stripe0 = len(W.sent()), len(texts()), len(W.stripe())
    W.env(VPH_HOST_PLAN='1')

    print('\n1. THE HOST CARD: Live, hand billing off, Preview but no Record box')
    tid, sid = open_hosts(1280, 1000)
    c = card(sid)
    ok('the host card shows Quiz Co Billing as Live with both pubs', 'Quiz Co Billing' in c and 'Live' in c and 'Billing Pub A' in c and 'Billing Pub B' in c, c[:500])
    ok('the badge says "Hand billing off" and the button "Turn hand billing on"',
       js(sid, '(function(){var c=document.querySelector(\'[data-vph-host="%s"]\'); var b=c&&c.querySelector(\'[data-vph-act="plan"]\'); '
               'return !!c.querySelector(\'[data-vph-plan="off"]\') && !!b && b.textContent==="Turn hand billing on" && b.getAttribute("data-on")==="1";})()' % HID) is True, c[:500])
    ok('Preview a bill is there, the Record box is not: the off words stand in its place',
       has(sid, '[data-vph-act="preview"]') and not has(sid, '[data-vph-act="record"]') and not has(sid, '[data-vph-amt]')
       and 'Hand billing is off for this host, so no bill can be recorded. Turn it on first.' in c, c[:600])
    ok('Billing Pub A says it is going down to 5 teams from the next bill', 'going down to 5 teams from the next bill' in c, c[:600])

    print('\n2. PREVIEW: the Worker works it out; nothing is written')
    nb0 = len(bills())
    period(sid, '', '')   # 13 Dec 2026: HQ fills the boxes with the host's next bill; empty them for the no-dates case
    click(sid, '[data-vph-act="preview"][data-host="%s"]' % HID)
    m = wait_msg(sid, '/period|month/i')
    ok('no dates: the Worker\'s words in red ("The period needs a start date ...")',
       m and m['red'] and m['t'].startswith('The period needs a start date and a later end date'), m)
    period(sid, '2026-12-01', JAN)
    click(sid, '[data-vph-act="preview"][data-host="%s"]' % HID)
    m = wait_msg(sid, '/January 2027/')
    ok('December (already started): red, "The only bill that can be made for Quiz Co Billing is January 2027 (2027-01-01 to 2027-02-01)"',
       m and m['red'] and 'The only bill that can be made for Quiz Co Billing is January 2027 (2027-01-01 to 2027-02-01)' in m['t'], m)
    period(sid, JAN, FEB)
    click(sid, '[data-vph-act="preview"][data-host="%s"]' % HID)
    m = wait_msg(sid, '/Month ahead/')
    ok('January: the month ahead at the waiting count (5 + 4 = 9 teams, $22.50), the catch-up for Pub B (10 to 31 December, 22 of 31 days, $7.10), Total $29.60',
       m and m['t'].startswith(PREVIEW), m)
    ok('...and with hand billing off it says no bill can be recorded (never "type $29.60")', m and m['t'] == PREVIEW + OFF_WORDS and 'To record it' not in m['t'], m)
    ok('...not red (nothing is wrong), and no GST line anywhere (GST is Stripe\'s)', m and not m['red'] and 'GST' not in card(sid), m)
    ok('a preview writes nothing: no bill, no audit row, the counts unchanged',
       len(bills()) == nb0 and [l['team_count'] for l in W.table('vp_host_venues')] == [6, 4]
       and not [e for e in W.table('vp_host_events') if e.get('action') in ('host_bill_recorded', 'host_manual_billing')])

    print('\n3. THE HAND-BILLING SWITCH: asked, Cancel does nothing, OK turns it on')
    n_mb = len(calls('/admin/host-plan/manual-billing'))
    click(sid, '[data-vph-act="plan"][data-host="%s"]' % HID)
    a = asked(sid)
    ok('Turn hand billing on asks on the page: "HQ then bills them by hand each month ... Nothing is charged or sent."',
       a and 'Turn hand billing on for Quiz Co Billing? HQ then bills them by hand each month and records the bills here. Nothing is charged or sent.' in a, a)
    answer(sid, False)
    ok('Cancel: nothing sent, hand billing still off', len(calls('/admin/host-plan/manual-billing')) == n_mb and host()['plan_on'] is False, host().get('plan_on'))
    click(sid, '[data-vph-act="plan"][data-host="%s"]' % HID)
    asked(sid)
    answer(sid, True)
    m = wait_msg(sid, '/^Hand billing is on/')
    ok('OK: the Worker turned it on (plan_on true) and the words say "Hand billing is on for this host."',
       host()['plan_on'] is True and m and m['t'] == 'Hand billing is on for this host.' and not m['red'], [host().get('plan_on'), m])
    ev = [e for e in W.table('vp_host_events') if e.get('action') == 'host_manual_billing']
    ok('one audit row: from off to on, status active', len(ev) == 1 and ev[0]['detail'] == {'from': False, 'to': True, 'status': 'active'}, ev)
    S.until(sid, '!!document.querySelector(\'[data-vph-host="%s"] [data-vph-plan="on"]\')' % HID, 8)
    ok('the badge now says "Hand billing on" and the button "Turn hand billing off"',
       js(sid, '(function(){var c=document.querySelector(\'[data-vph-host="%s"]\'); var b=c&&c.querySelector(\'[data-vph-act="plan"]\'); '
               'return !!c.querySelector(\'[data-vph-plan="on"]\') && !!b && b.textContent==="Turn hand billing off";})()' % HID) is True, card(sid)[:400])
    ok('the Record box is there now (amount, invoice no., Record a bill)',
       has(sid, '[data-vph-amt]') and has(sid, '[data-vph-ref]') and has(sid, '[data-vph-act="record"]') and not has(sid, '[data-vph-recordoff]'))
    period(sid, JAN, FEB)
    click(sid, '[data-vph-act="preview"][data-host="%s"]' % HID)
    m = wait_msg(sid, '/Month ahead/')
    ok('a preview now ends "To record it, type $29.60."', m and m['t'] == PREVIEW + ' To record it, type $29.60.', m)

    print('\n4. RECORD A BILL: only the server\'s own total, asked first, nothing charged or sent')
    n_rec = len(calls('/admin/host-plan/bill-record'))
    fill(sid, '[data-vph-amt="%s"]' % HID, 'about thirty')
    click(sid, '[data-vph-act="record"][data-host="%s"]' % HID)
    time.sleep(0.6)
    m = msg(sid)
    ok('words for an amount: red "Type the amount from the preview ...", nothing asked, nothing sent',
       m and m['red'] and m['t'] == 'Type the amount from the preview, in dollars (like 50.65).' and len(calls('/admin/host-plan/bill-record')) == n_rec
       and js(sid, '!document.getElementById("vpAskGo")') is True, m)
    period(sid, JAN, FEB)
    fill(sid, '[data-vph-amt="%s"]' % HID, '29.00')
    click(sid, '[data-vph-act="record"][data-host="%s"]' % HID)
    a = asked(sid)
    ok('a wrong amount is still asked about first, with the period', a and 'Record a bill of $29.00 for 2027-01-01 to 2027-02-01? Nothing is charged or sent.' in a, a)
    answer(sid, True)
    m = wait_msg(sid, '/not what this period/')
    ok('...and the Worker refuses it in red: "That amount is not what this period comes to ($29.60)" and nothing is recorded',
       m and m['red'] and 'That amount is not what this period comes to ($29.60).' in m['t'] and len(bills()) == nb0, m)
    period(sid, JAN, FEB)
    fill(sid, '[data-vph-amt="%s"]' % HID, '$29.60')
    fill(sid, '[data-vph-ref="%s"]' % HID, 'INV-77')
    click(sid, '[data-vph-act="record"][data-host="%s"]' % HID)
    a = asked(sid)
    ok('$29.60 is asked about on the page: "Record a bill of $29.60 for 2027-01-01 to 2027-02-01? Nothing is charged or sent."',
       a and 'Record a bill of $29.60 for 2027-01-01 to 2027-02-01? Nothing is charged or sent.' in a, a)
    n_rec = len(calls('/admin/host-plan/bill-record'))
    answer(sid, False)
    ok('Cancel: nothing sent, no bill', len(calls('/admin/host-plan/bill-record')) == n_rec and len(bills()) == nb0)
    click(sid, '[data-vph-act="record"][data-host="%s"]' % HID)
    asked(sid)
    answer(sid, True)
    m = wait_msg(sid, '/^Recorded/')
    ok('OK: "Recorded $29.60. Nothing was charged or sent."', m and m['t'] == 'Recorded $29.60. Nothing was charged or sent.' and not m['red'], m)
    jan = [b for b in bills() if b.get('period_start') == JAN]
    ok('ONE January bill: $29.60, by hand, recorded, INV-77, 9 teams at $2.50, three lines (two months, one catch-up)',
       len(jan) == 1 and jan[0]['amount_cents'] == 2960 and jan[0]['method'] == 'manual' and jan[0]['status'] == 'recorded'
       and jan[0]['reference'] == 'INV-77' and jan[0]['teams'] == 9 and jan[0]['rate_cents'] == 250 and jan[0]['period_end'] == FEB
       and [(x['kind'], x['venue_id'], x['amount_cents']) for x in jan[0]['venues']] == [('month', VA, 1250), ('month', VB, 1000), ('part_month', VB, 710)], jan)
    la = [l for l in W.table('vp_host_venues') if l['id'] == LA][0]
    ok('the waiting decrease was applied with the bill: Pub A is 5 teams now, nothing waiting', la['team_count'] == 5 and la.get('pending_team_count') is None, la)
    S.until(sid, '!!document.querySelector(\'[data-vph-bill="%s"]\')' % (jan[0]['id'] if jan else 'x'), 8)
    row = js(sid, '(function(){var r=document.querySelector(\'[data-vph-bill="%s"]\'); return r ? r.innerText : "";})()' % (jan[0]['id'] if jan else 'x'))
    ok('the bill is on the host\'s card: "2027-01-01 to 2027-02-01 · $29.60 · recorded · INV-77" with Invoiced, Paid and Void',
       '2027-01-01 to 2027-02-01 · $29.60 · recorded · INV-77' in row and 'Invoiced' in row and 'Paid' in row and 'Void' in row, row)
    ok('...under "Bills (nothing is charged or sent from here)", and the "going down" note is gone',
       'Bills (nothing is charged or sent from here)' in card(sid) and 'going down to' not in card(sid), card(sid)[:700])
    print('  info Stripe calls by HQ during the run: %d, e.g. %s' % (len(W.stripe()) - stripe0, sorted(set(c['url'].split('?')[0] for c in W.stripe()[stripe0:]))[:4]))
    ok('no email, no text, and no Stripe charge, invoice or read for this host (HQ\'s own Stripe reads for its venue list aside)', len(W.sent()) == sent0 and len(texts()) == texts0 and stripe_writes(stripe0, (HID, VA, VB)) == [],
       [len(W.sent()) - sent0, texts()[texts0:][:3], stripe_writes(stripe0, (HID, VA, VB)), [c['url'] for c in W.stripe()[stripe0:]][:6]])
    period(sid, JAN, FEB)
    fill(sid, '[data-vph-amt="%s"]' % HID, '29.60')
    click(sid, '[data-vph-act="record"][data-host="%s"]' % HID)
    asked(sid)
    answer(sid, True)
    m = wait_msg(sid, '/already covers|already billed/')
    ok('the same month again: red "A bill for 2027-01-01 to 2027-02-01 already covers part of that period", still one bill',
       m and m['red'] and 'A bill for 2027-01-01 to 2027-02-01 already covers part of that period.' in m['t'] and len([b for b in bills() if b.get('period_start') == JAN]) == 1, m)

    print('\n5. HAND BILLING OFF: asked, the Record box goes, the bills stay')
    click(sid, '[data-vph-act="plan"][data-host="%s"]' % HID)
    a = asked(sid)
    ok('Turn hand billing off asks: "No bill can be recorded for them until it is on again. Bills already recorded stay."',
       a and 'Turn hand billing off for Quiz Co Billing? No bill can be recorded for them until it is on again. Bills already recorded stay. Nothing is charged or sent.' in a, a)
    answer(sid, True)
    m = wait_msg(sid, '/^Hand billing is off/')
    ok('OK: plan_on false, "Hand billing is off for this host.", the Record box gone, the off words back',
       host()['plan_on'] is False and m and m['t'] == 'Hand billing is off for this host.' and not has(sid, '[data-vph-act="record"]') and has(sid, '[data-vph-recordoff]'), m)
    ok('the bills stay: December and January still on record and on the card',
       len(bills()) == 2 and all(b['status'] == 'recorded' for b in bills()) and js(sid, 'document.querySelectorAll(\'[data-vph-host="%s"] [data-vph-bill]\').length' % HID) == 2, bills())
    errs = js(sid, 'JSON.stringify(window.__errs||[])')
    ok('no script error at 1280', errs == '[]', errs)
    S.close_tab(tid)

    print('\n6. ON A PHONE (390x844)')
    # January is billed now, so the clock moves to 1 Jan 2027 12:00 Brisbane: February is the one bill that can be made.
    W._send({'ask': 'now', 'ms': calendar.timegm(datetime.datetime(2027, 1, 1, 2, 0, 0).timetuple()) * 1000})
    tid, sid = open_hosts(390, 844, True)
    period(sid, FEB, '2027-03-01')
    click(sid, '[data-vph-act="preview"][data-host="%s"]' % HID)
    m = wait_msg(sid, '/Month ahead/')
    ok('the preview words come up on a phone (February: 9 teams, Pub A at 5, $22.50, no catch-up)', m and m['t'].startswith('Month ahead: 9 teams across 2 venues') and '$22.50' in m['t'] and '$29.60' not in m['t'], m)
    ok('the Hosts pane has no sideways scroll at 390', js(sid, 'document.documentElement.scrollWidth <= window.innerWidth + 1') is True,
       js(sid, '[document.documentElement.scrollWidth, window.innerWidth]'))
    errs = js(sid, 'JSON.stringify(window.__errs||[])')
    ok('no script error on the phone', errs == '[]', errs)
    S.close_tab(tid)

    print('\n7. THE TEXT CAPTURE IS NOT BLIND: one text each way, sent by the Worker\'s own senders, is counted')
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
EXPECTED = 38
if total != EXPECTED:
    print('EXPECTED %d checks and ran %d.' % (EXPECTED, total))
    sys.exit(1)
sys.exit(1 if FAIL[0] else 0)
