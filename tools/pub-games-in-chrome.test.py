#!/usr/bin/env python3
"""THE HOST GIVES THE PUB ITS OWN LOGIN, IN A REAL BROWSER (Dean, 13 Dec 2026: "Pub gets venueplay games";
builds/pub-games-13dec.md, Jobs row 844).

The REAL host page (/app/host-plan.html) from this checkout in Chrome with the REAL billing Worker in jsc behind it
(tools/browser-rig/admin_site.py), VPH_HOST_PLAN set to '1' on that Worker inside this rig only, signed in as the host's
own login:

  1. ON A PHONE (390x844), two venues Live: each venue card has "The pub's own login" with the words that say what the
     pub gets; a landline is refused in the Worker's own words (red) and nothing is written; the pub manager's name and
     mobile make ONE manager login at THAT venue only (games, raffles, draws, ads; never the player list), the card then
     says "Has a login here: Pat at the bar." and "Done. They sign in ... We do not text them: let them know."; the other
     venue's card is unchanged; no sideways scroll, no script error
  2. A venue with its own venueplay account: its card has no pub row at all (its owner adds its people)
  3. PAUSED, on a laptop (1280x900): the pub row still names who has a login, but offers no form
  4. Nothing is texted or emailed anywhere in the run (the SMS hook, Mobile Message / ClickSend, Resend), with a control.
The pub's own side (its login ticking section 6, its games held until then, the host never held) is
venueplay-backend/worker/pub-games-13dec.test.js: this rig signs in as one login only.

Takes /tmp/vp-heavy.lock first.

    python3 tools/pub-games-in-chrome.test.py
"""
import os, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
ran = bad = 0
EXPECTED = 14


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:500]))
    sys.stdout.flush()
    if not cond:
        bad += 1


import gatelib  # noqa: E402
if not gatelib.hold_lock_or_refuse('pub-games-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
    print('\n0 of 1 checks passed'); sys.exit(1)
import admin_site  # noqa: E402

HOSTID = '66666666-6666-4666-8666-666666666631'
L1 = '77777777-7777-4777-8777-777777777731'
L2 = '77777777-7777-4777-8777-777777777732'
S = admin_site.Site()
UID, V1, V2 = S.W.info['uid'], S.W.info['venue'], S.W.info['venue2']
S.W.env(SEND_SMS_HOOK_URL='https://sms-hook.rig/', SEND_SMS_HOOK_SECRET='dGVzdC1zZWNyZXQtb25seQ==',
        MOBILEMESSAGE_USERNAME='rig-mm-user', MOBILEMESSAGE_PASSWORD='rig-mm-pass',
        CLICKSEND_USERNAME='rig-cs-user', CLICKSEND_API_KEY='rig-cs-key')


def texts(): return S.W._send({'ask': 'texts'})['body'] + S.W._send({'ask': 'sms'})['body']


def link(lid, venue, teams):
    return {'id': lid, 'host_id': HOSTID, 'venue_id': venue, 'games': ['trivia'], 'nights': [], 'team_count': teams,
            'pending_team_count': None, 'status': 'active', 'started_at': '2026-11-30T01:00:00Z', 'ended_at': None}


VENUES0 = [dict(v) for v in (S.W.table('vp_venues') or [])]
# A host pub has no owner or manager of its own: the rig's account owner rows at these two venues are left out.
STAFF0 = [dict(r) for r in (S.W.table('vp_venue_staff') or []) if not (r.get('venue_id') in (V1, V2) and r.get('role') in ('owner', 'manager'))]


def seed(status='active', own_v2=False):
    S.W.env(VPH_HOST_PLAN='1')
    S.W.seed('vp_platform_admins', [])
    S.W.seed('vp_host_accounts', [{'id': HOSTID, 'auth_user_id': UID, 'trading_name': 'Quiz Co Rig', 'contact_name': 'Quinn',
                                   'email': 'quinn@host.test', 'mobile': '+61491570156', 'status': status, 'plan_on': True,
                                   'billing_mode': 'manual', 'bill_day': 1, 'notes': None, 'created_at': '2026-11-30T00:00:00Z'}])
    S.W.seed('vp_host_venues', [link(L1, V1, 6), link(L2, V2, 8)])
    S.W.seed('vp_host_brands', [{'auth_user_id': UID, 'name': 'Quiz Co Rig', 'logo_url': None}])
    S.W.seed('vp_host_bills', [])
    S.W.seed('vp_host_events', [])
    vs = [dict(v) for v in VENUES0]
    for v in vs:
        if v.get('id') in (V1, V2):
            v['founding_id'] = None; v['group_id'] = None
        if own_v2 and v.get('id') == V2:
            v['founding_id'] = (VENUES0[0].get('founding_id') or 'f-own')
    S.W.seed('vp_venues', vs)
    S.W.seed('vp_venue_staff', [dict(r) for r in STAFF0])
    del S.W.calls[:]


def names():
    by = {v.get('id'): v.get('name') for v in (S.W.table('vp_venues') or [])}
    return by.get(V1) or 'venue one', by.get(V2) or 'venue two'


PUB = r'''JSON.stringify((function(n){ var c=[].filter.call(document.querySelectorAll("#hpBody .card"), function(x){ var h=x.querySelector("h2"); return h && h.textContent===n; })[0];
  if(!c) return null; var w=c.querySelector("[data-hp-pub]"); if(!w) return { row: false };
  var ins=w.querySelectorAll("input"), go=[].filter.call(w.querySelectorAll("button"), function(b){ return b.textContent==="Give the pub a login"; })[0];
  var m=w.querySelector(".msg");
  return { row: true, lab: (w.querySelector(".lab")||{}).textContent||"", note: (w.querySelector("p.note")||{}).textContent||"",
    has: (w.querySelector("p.sum")||{}).textContent||"", inputs: ins.length, go: !!go, msg: m ? m.textContent : "", good: !!(m && m.classList.contains("good")),
    badm: !!(m && m.classList.contains("bad")) }; })(%s))'''


def pub(sid, name):
    return S.json(sid, PUB % ('"' + name.replace('"', '\\"') + '"'), {}) or {}


def fill_and_go(sid, name, who, mobile):
    return S.js(sid, r'''(function(n, who, mob){ var c=[].filter.call(document.querySelectorAll("#hpBody .card"), function(x){ var h=x.querySelector("h2"); return h && h.textContent===n; })[0];
      var w=c && c.querySelector("[data-hp-pub]"); if(!w) return false; var ins=w.querySelectorAll("input"); ins[0].value=who; ins[1].value=mob;
      [].filter.call(w.querySelectorAll("button"), function(b){ return b.textContent==="Give the pub a login"; })[0].click(); return true; })(%s, %s, %s)''' % tuple(
        '"' + x.replace('"', '\\"') + '"' for x in (name, who, mobile)))


def host_page(w, h, mobile):
    tid, sid = S.open('/app/host-plan.html', w, h, mobile)
    S.until(sid, '(function(s){ return !!s && s.textContent!=="Loading your venues..."; })(document.getElementById("hpSub"))', 25)
    time.sleep(0.6)
    return tid, sid


def pub_rows(v):
    return [r for r in (S.W.table('vp_venue_staff') or []) if r.get('venue_id') == v and r.get('role') == 'manager' and r.get('display_name') == 'Pat at the bar']


try:
    sent0, texts0 = len(S.W.sent()), len(texts())
    N1, N2 = names()

    print('\n1. On a phone (390x844): the host gives the pub its own login')
    seed()
    tid, sid = host_page(390, 844, True)
    p = pub(sid, N1)
    ok('each venue card has "The pub\'s own login", with the words that say what the pub gets, a name and a mobile box',
       p.get('row') and p.get('lab') == "The pub's own login" and 'bingo, raffles and members draws' in p.get('note', '') and p.get('inputs') == 2 and p.get('go')
       and pub(sid, N2).get('row'), [p, pub(sid, N2)])
    staff0 = len(S.W.table('vp_venue_staff') or [])
    fill_and_go(sid, N1, 'Pat at the bar', '07 5228 3667')
    S.until(sid, '!!document.querySelector("[data-hp-pub] .msg.bad")', 10)
    p = pub(sid, N1)
    ok('a landline: the Worker\'s own words, in red, and nothing is written', p.get('badm') and 'Australian mobile' in p.get('msg', '') and len(S.W.table('vp_venue_staff') or []) == staff0, p)
    fill_and_go(sid, N1, 'Pat at the bar', '0491 570 733')
    S.until(sid, '/Has a login here/.test(((document.querySelector("[data-hp-pub] p.sum"))||{}).textContent||"")', 15)
    time.sleep(0.4)
    p = pub(sid, N1)
    rows = pub_rows(V1)
    ok('ONE manager login at this venue only, never the player list or adding people', len(rows) == 1 and not pub_rows(V2)
       and (rows[0].get('permissions') or {}) == {'advertising': True, 'draws_raffles': True, 'players_optin': False, 'add_hosts': False}, [rows, pub_rows(V2)])
    ok('the card now says "Has a login here: Pat at the bar."', p.get('has') == 'Has a login here: Pat at the bar.', p)
    ok('...and "Done. They sign in ... We do not text them: let them know." in green', p.get('good') and p.get('msg', '').startswith('Done. They sign in at venueplay.com.au/app')
       and p.get('msg', '').endswith('We do not text them: let them know.'), p)
    ok('the other venue\'s card is unchanged (no login named there)', pub(sid, N2).get('has') == '', pub(sid, N2))
    ev = [e for e in (S.W.table('vp_host_events') or []) if e.get('action') == 'host_pub_login_added']
    ok('audited once: host_pub_login_added at that venue', len(ev) == 1 and ev[0].get('venue_id') == V1, ev)
    wide = S.js(sid, 'document.scrollingElement.scrollWidth - innerWidth')
    ok('no sideways scroll at 390, no script error', isinstance(wide, (int, float)) and wide <= 1 and S.js(sid, '(window.__errs||[]).length') == 0,
       [wide, S.js(sid, 'JSON.stringify(window.__errs||[])')])
    fill_and_go(sid, N1, 'Pat again', '0491 570 733')
    S.until(sid, '!!document.querySelector("[data-hp-pub] .msg.bad")', 10)
    ok('the same mobile again: refused in the Worker\'s words, still ONE login', 'already has a login' in pub(sid, N1).get('msg', '') and len(pub_rows(V1)) == 1, pub(sid, N1))
    S.close_tab(tid)

    print('\n2. A venue with its own venueplay account: no pub row')
    seed(own_v2=True)
    tid, sid = host_page(390, 844, True)
    ok('its card has no pub row at all; the host-plan pub still has one', pub(sid, N2).get('row') is False and pub(sid, N1).get('row') is True, [pub(sid, N1), pub(sid, N2)])
    S.close_tab(tid)

    print('\n3. Paused, on a laptop (1280x900): names, no form')
    seed(status='paused')
    S.W.seed('vp_venue_staff', (S.W.table('vp_venue_staff') or []) + [{'id': 'pubrow', 'venue_id': V1, 'auth_user_id': '88888888-8888-4888-8888-888888888831', 'role': 'manager',
                                                                    'display_name': 'Pat at the bar', 'permissions': {'advertising': True, 'draws_raffles': True, 'players_optin': False, 'add_hosts': False}}])
    tid, sid = host_page(1280, 900, False)
    p = pub(sid, N1)
    ok('paused: the row names who has a login there, with no name box, mobile box or button', p.get('row') and p.get('has') == 'Has a login here: Pat at the bar.' and p.get('inputs') == 0 and not p.get('go'), p)
    wide = S.js(sid, 'document.scrollingElement.scrollWidth - innerWidth')
    ok('no sideways scroll at 1280, no script error', isinstance(wide, (int, float)) and wide <= 1 and S.js(sid, '(window.__errs||[]).length') == 0, wide)
    S.close_tab(tid)

    print('\n4. Nothing was sent')
    ok('no email and no text in the whole run', len(S.W.sent()) == sent0 and len(texts()) == texts0, [S.W.sent()[sent0:], texts()[texts0:]])
    e0 = len(S.W.sent())
    r = S.W._send({'ask': 'control', 'via': 'email'})
    ok('CONTROL: the capture is not blind: an email through Resend (vpaSendEmail) is counted EXACTLY once', r.get('status') == 200 and len(S.W.sent()) == e0 + 1, [r, len(S.W.sent()) - e0])

finally:
    S.close()

print('\nALL %d CHECKS PASSED' % ran if not bad else '\n%d of %d checks passed' % (ran - bad, ran))
if not bad and ran != EXPECTED:
    print('EXPECTED %d checks and ran %d.' % (EXPECTED, ran)); sys.exit(1)
sys.exit(1 if bad else 0)
