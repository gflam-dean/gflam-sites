#!/usr/bin/env python3
"""THE HOST'S OWN LOGIN RUNS THE GAMES AT A HOST PLAN PUB, AND A REAL PUB WAITS FOR TERMS SECTION 6 (host proof G1b,
1 Dec 2026; builds/HOST-PROOF-B-1DEC.md gap 4: claims E10 and C1; builds/HOST-PROOF-G1-1DEC.md).

The host emails (reports/host-emails-v2-30nov.md) promise "one login covers every venue you run" (E10): when HQ links a
pub, the host's OWN login gets a staff row there with role 'host' (vphStaffEnsure in venueplay-api-FULL.js) and runs
trivia and musical bingo from it. HQ makes a pub as a TEST shell (plays at once) or a REAL shell (vp_venues.terms_required,
no compliance record: VPH_SHELL_TERMS_REQUIRED), and a real one starts no game until Terms section 6 is answered (C1).
Until tonight that was jsc only (host-plan-next 2, test-host-way-in, host-venue-shell "a real shell waits for section 6",
test-prospect-terms-first-game). host-plan-held-in-chrome opens the console as the VENUE's own login. This opens the
REAL trivia and musical bingo consoles from this checkout in Chrome on the browser rig (tools/browser-rig/rig.py: the
real game Worker in jsc behind a pipe, VPH_HOST_PLAN set to '1' on that Worker inside this rig only), signed in as the
HOST: a 'host' staff row at the pub, the host account's own login, the link for trivia and musical bingo, and checks:

  test shell   trivia and musical bingo: no Terms card, nothing greyed, no held words, the start button says Open lobby,
               a tap opens the lobby through the Worker's /session (a session row for this pub), no script error
  real shell   trivia and musical bingo: the console is HELD on the Terms card in its host words ("Games start here once
               the owner or a manager ticks one box", naming the pub, "The TV keeps showing your ads"), the set-up and
               the start button are hidden, the status says "One tick first", the Worker itself refuses /session with
               code terms_first and its own words, and no session is made; the card fits 390x844 and 1280x900 with no
               sideways scroll
  answered     the same real shell once section 6 is on record (compliance_accepted_at): the lobby opens (the hold is the
               Terms, nothing else)
  switch off   the real shell with VPH_HOST_PLAN not set: still held (section 6 is not behind the host plan switch)

This suite drives no send route. One scenario per rig (one Chrome). Takes /tmp/vp-heavy.lock first.

    python3 tools/host-console-plan-in-chrome.test.py [trivia-test|musical-test|trivia-real|musical-real|trivia-answered|trivia-real-off]
"""
import json, os, re, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
ran = bad = 0
SET = '5e75e75e-0000-4000-8000-000000000003'
HOSTID = '66666666-6666-4666-8666-666666666621'
PUB = 'Creek Tavern'
R = None
SRC = open(os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-game.js'), encoding='utf-8').read()
TERMS_WORDS = re.search(r"\nconst TERMS_FIRST_MSG = '([^'\n]+)';\n", SRC).group(1)
CARD_TITLE = 'Games start here once the owner or a manager ticks one box'
CARD_TEXT = ('Before the first game at %s, the owner or a manager needs to confirm the venue runs its own games under the gaming laws '
             'that apply to it. They will see it the next time they sign in. The TV keeps showing your ads in the meantime.' % PUB)


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:500]))
    sys.stdout.flush()
    if not cond: bad += 1


def js(sid, expr): return R.ask(sid, expr)


def seed(W, real, accepted, flag):
    import rig
    with W.lock:
        W.p.stdin.write(json.dumps({'now': int(time.time() * 1000)}) + '\n'); W.p.stdin.flush(); W.p.stdout.readline()
    V = W.info['venue']
    # The pub as HQ > Hosts > Add a pub makes it (vphAdminVenueShell): billed by the host (host_account_id), no founding,
    # no group; a REAL one with terms_required and no compliance record, a TEST one with terms_required false.
    shell = {'terms_required': bool(real), 'compliance_accepted_at': '2026-12-01T00:00:00Z' if accepted else None,
             'host_account_id': HOSTID, 'founding_id': None, 'group_id': None, 'name': PUB}
    R.db['vp_venues'][0].update(shell)
    R.db['vp_venue_staff'] = [{'auth_user_id': rig.UID, 'venue_id': V, 'role': 'host', 'display_name': 'Quiz Co Rig'}]
    R.db['vp_question_sets'] = [{'id': SET, 'title': 'Pub Classics', 'question_count': 2, 'visibility': 'public', 'owner_venue_id': V, 'status': 'active'}]
    W.seed('vp_venues', [dict({'id': V, 'slug': W.info['slug'], 'status': 'active', 'join_code': W.info['code'], 'au_state': 'QLD', 'max_players': 100,
                               'created_at': '2026-12-01T00:00:00Z'}, **shell)], replace=True)
    W.seed('vp_question_sets', R.db['vp_question_sets'])
    W.seed('vp_questions', [
        {'id': 'q-1', 'set_id': SET, 'seq': 1, 'question': 'Which colour?', 'text': 'Which colour?', 'options': ['Red', 'Green', 'Blue', 'Gold'], 'correct_index': 2},
        {'id': 'q-2', 'set_id': SET, 'seq': 2, 'question': 'Which animal?', 'text': 'Which animal?', 'options': ['Cat', 'Dog', 'Emu', 'Roo'], 'correct_index': 3}])
    for fmt in ('trivia', 'musical'):
        W.ask('POST', '/host/gaming/declare', {'venue_id': V, 'format': fmt, 'state': 'QLD', 'category_claimed': 'test rig'}, {})
    W.seed('vp_venue_screen', [{'venue_id': V, 'slug': W.info['slug'], 'slides': [], 'logo_url': None}], replace=True)
    # What HQ's venue-link writes (vphStaffEnsure): the host's OWN login, role 'host', Hosted by on for the link's games.
    W.seed('vp_venue_staff', [{'id': 'st-host', 'auth_user_id': rig.UID, 'venue_id': V, 'role': 'host', 'display_name': 'Quiz Co Rig',
                               'hosted_by': {'trivia': True, 'musical': True}}], True)
    W.seed('vp_host_venues', [{'id': 'l1', 'host_id': HOSTID, 'venue_id': V, 'games': ['trivia', 'musical'], 'status': 'active'}], replace=True)
    W.seed('vp_host_accounts', [{'id': HOSTID, 'auth_user_id': rig.UID, 'status': 'active', 'plan_on': True}], replace=True)
    W.seed('vp_host_brands', [{'auth_user_id': rig.UID, 'name': 'Quiz Co Rig', 'logo_url': None}], True)
    with W.lock:
        W.p.stdin.write(json.dumps({'env': {'VPH_HOST_PLAN': '1' if flag else None}}) + '\n'); W.p.stdin.flush(); W.p.stdout.readline()


STATE = r'''(function(){ var b=document.getElementById("startBtn"), p=document.getElementById("planHold"), c=document.getElementById("vpTermsCard"), sb=document.getElementById("setupBlock");
  function vis(e){ if(!e) return false; var r=e.getBoundingClientRect(); return r.width>0 && r.height>0 && e.offsetParent!==null; }
  var cr=c ? c.getBoundingClientRect() : null;
  return JSON.stringify({ btn: vis(b), disabled: !!(b && b.disabled), text: b ? b.textContent.trim() : null, held: p ? p.textContent : "",
    card: !!c, mode: c ? c.getAttribute("data-mode") : null, title: c && c.querySelector("h2") ? c.querySelector("h2").textContent : null,
    ctext: c && c.querySelector("p:not(:first-child)") ? c.querySelector("p:not(:first-child)").textContent : null,
    eyebrow: c && c.querySelector("p") ? c.querySelector("p").textContent : null, terms: c ? !!c.querySelector('a[href="/terms"]') : false,
    cardBox: cr ? {l:Math.round(cr.left), r:Math.round(cr.right), t:Math.round(cr.top), b:Math.round(cr.bottom)} : null, setup: vis(sb),
    status: (document.getElementById("statusText")||{}).textContent||"", wide: document.scrollingElement.scrollWidth - innerWidth, w: innerWidth, h: innerHeight,
    errs: (window.__errs||[]).length }); })()'''
TAKEOVER = '(function(){var b=document.getElementById("vpTakeoverGo"); if(b){ b.click(); return true; } return false;})()'
ASKGO = '(function(){var b=document.getElementById("vpAskGo")||document.querySelector(".vp-ask button"); if(b){ b.click(); return true; } return false;})()'
ERRT = '((document.getElementById("hostErrText")||{}).textContent||"")'


def size(sid, w, h, mobile):
    R.B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 2 if mobile else 1, 'mobile': mobile}, session=sid)
    js(sid, 'window.scrollTo(0,0); true'); time.sleep(0.6)


def sessions(W):
    with W.lock:
        W.p.stdin.write(json.dumps({'table': 'vp_sessions'}) + '\n'); W.p.stdin.flush()
        line = W.p.stdout.readline()
    return (json.loads(line) or {}).get('body') or [] if line else []


def scene(game, name, real, accepted, flag):
    global R
    import rig
    print('\n%s: %s' % (game.upper(), name))
    page = '/app/%s/host.html' % game
    R = rig.Rig(host_pages=(page,))
    R.srv.handle_error = lambda request, client_address: None
    tag = '%s %s' % (game, name.split(' (')[0])
    try:
        W = R.W
        seed(W, real, accepted, flag)
        V = W.info['venue']
        t1, tv = R.open('/tv?venue=' + W.info['slug'], width=1280, height=720)
        t2, host = R.open(page + '?venue=' + V, width=390, height=844)
        R.until(host, 'document.readyState==="complete" && (!!document.getElementById("vpTermsCard") || (!!document.getElementById("startBtn") && document.getElementById("startBtn").offsetParent!==null))', 60)
        time.sleep(2.5)
        m = R.json(host, STATE)
        held = real and not accepted
        if held:
            ok(tag + ': the console is held on the Terms card in its host words (mode block-host)', m['card'] and m['mode'] == 'block-host' and m['title'] == CARD_TITLE, m)
            ok(tag + ': the card names the pub and says the TV keeps showing the ads', m['ctext'] == CARD_TEXT and m['eyebrow'] == 'Before your first game' and m['terms'], m)
            ok(tag + ': the set-up and the start button are hidden, and the status says "One tick first"', not m['setup'] and not m['btn'] and m['status'] == 'One tick first', m)
            ok(tag + ': at 390x844 the card is on screen, inside the width, no sideways scroll', bool(m['cardBox']) and m['cardBox']['l'] >= 0 and m['cardBox']['r'] <= 390
               and m['cardBox']['t'] < 844 and m['wide'] <= 1, m)
            if game == 'trivia':
                size(host, 1280, 900, False)
                w = R.json(host, STATE)
                ok(tag + ': at 1280x900 the same card, centred, no sideways scroll', w['mode'] == 'block-host' and bool(w['cardBox']) and w['wide'] <= 1
                   and abs((w['cardBox']['l'] + w['cardBox']['r']) / 2.0 - 640) <= 12, w)
                size(host, 390, 844, True)
            before = len(sessions(W))
            r = W.ask('POST', '/session', {'venue_id': V, 'format': game}, {})
            ok(tag + ': the Worker itself refuses a new night here: 403, code terms_first, its own words', r.get('status') == 403 and (r.get('body') or {}).get('code') == 'terms_first'
               and (r.get('body') or {}).get('error') == TERMS_WORDS, r)
            js(host, '(function(){ var b=document.getElementById("startBtn"); if(b){ b.disabled=false; b.click(); } return true; })()')   # even a forced tap
            time.sleep(1.5)
            ok(tag + ': no session was made for this pub (even with the hidden button forced)', len([s for s in sessions(W) if s.get('venue_id') == V]) == before == 0, sessions(W))
        else:
            ok(tag + ': no Terms card, nothing greyed, no held words: the start button says Open lobby',
               not m['card'] and m['btn'] and m['disabled'] is False and re.search(r'^Open lobby$', m['text'] or '') is not None and m['held'] == '', m)
            for _ in range(40):
                if '/host/hosted-by' in W.calls: break
                time.sleep(0.25)
            asked = '/host/hosted-by' in W.calls   # the console's own ask, before the suite asks the same
            hb = W.ask('GET', '/host/hosted-by?venue_id=' + V, None, {})
            ok(tag + ': the host\'s own login is not held by the plan\'s lock (/host/hosted-by has no "held")', asked and hb.get('status') == 200
               and 'held' not in (hb.get('body') or {}), hb)
            if game == 'musical':
                js(host, 'document.getElementById("prizeInput").value="Bar tab"; true')
                R.until(host, '!!document.querySelector("#plGrid .plcard.on")', 30)
            else:
                js(host, '(function(){ var c=document.getElementById("cfgCount"); if(c){ c.value="2"; c.dispatchEvent(new Event("input")); } return true; })()')
            js(host, 'setTimeout(function(){ document.getElementById("startBtn").click(); }, 0); true')
            for _ in range(3):
                time.sleep(0.8)
                if not (js(host, TAKEOVER) or js(host, ASKGO)): break
            opened = R.until(host, '(function(){var e=document.getElementById("cancelLobbyBtn"); return !!e && e.style.display!=="none" && e.offsetParent!==null;})()', 25) is True
            ok(tag + ': a tap opens the lobby', opened, js(host, ERRT))
            mine = [s for s in sessions(W) if s.get('venue_id') == V]
            ok(tag + ': through the Worker\'s /session: one session row for this pub', '/session' in W.calls and len(mine) == 1, [W.calls[-12:], mine])
            ok(tag + ': no Terms card appeared and no error bar', not R.json(host, STATE)['card'] and not (js(host, ERRT) or '').strip(), js(host, ERRT))
        ok(tag + ': no script errors on the console', R.json(host, STATE)['errs'] == 0, js(host, 'JSON.stringify(window.__errs)'))
    finally:
        R.close()


RUNS = {
    'trivia-test':     lambda: scene('trivia', 'test shell (plays at once)', False, False, True),
    'musical-test':    lambda: scene('musical', 'test shell (plays at once)', False, False, True),
    'trivia-real':     lambda: scene('trivia', 'real shell (waits for Terms section 6)', True, False, True),
    'musical-real':    lambda: scene('musical', 'real shell (waits for Terms section 6)', True, False, True),
    'trivia-answered': lambda: scene('trivia', 'real shell, section 6 answered', True, True, True),
    'trivia-real-off': lambda: scene('trivia', 'real shell, host plan switch off (still waits)', True, False, False),
}


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('host-console-plan-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    which = [a for a in sys.argv[1:] if a in RUNS] or list(RUNS)
    for k in which: RUNS[k]()
    print('')
    print(('%d FAILED, %d run' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
