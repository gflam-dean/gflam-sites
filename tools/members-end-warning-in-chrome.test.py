#!/usr/bin/env python3
"""MEMBERS DRAW: THE HEADER "END GAME" ASKS FIRST WHILE A WINNER IS UNPAID, WITH REAL FINGER TAPS (Jobs row 889, 28 Dec 2026).

Touch run 2 (28 Dec) found one tap on the members console's header End game, with the winner card up and the member not yet
paid, put the venue ads back on the TV with no warning. tools/test-members-end-warning.js runs the shipped functions on their
own; this plays it on the real page on the browser rig (the real members console, the real TV page, a fake database), with
REAL touch taps (CDP Input.dispatchTouchEvent, touch emulation on), at a phone (390x844) and an iPad (820x1180):

  1. nothing pending: one tap on End game ends at once (to_ads goes down the channel, "Ads are back on"), no question
  2. winner up and unpaid: one tap on End game shows "A winner has not been paid yet. End the game anyway?", nothing goes
     to the TV; Stay is 44 px or more and has the focus; End anyway is there
  3. Stay: the question closes, nothing goes to the TV, the winner card is still up
  4. a double tap on End game (90 ms apart) opens the question and never ends the game
  5. End anyway tapped inside 600 ms of the question opening is dropped; tapped after, it ends (to_ads, "Ads are back on")
  The channel is watched by wrapping BroadcastChannel.postMessage (the rig's realtime) before the page's own scripts run.
  VP_SHOTS=<dir> keeps the console at each step.

    python3 tools/members-end-warning-in-chrome.test.py
"""
import json, os, sys, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
import rig  # noqa: E402
import gatelib  # noqa: E402

SHOTS = os.environ.get('VP_SHOTS', '')
if SHOTS: os.makedirs(SHOTS, exist_ok=True)
ran = bad = 0


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:400]))
    sys.stdout.flush()
    if not cond: bad += 1


SPY = ('(function(){ window.__bc=[]; var P=BroadcastChannel.prototype.postMessage; BroadcastChannel.prototype.postMessage=function(m){'
       ' try{ window.__bc.push(JSON.stringify(m)); }catch(e){} return P.apply(this, arguments); }; })();')
TAKEOVER = '(function(){var b=document.getElementById("vpTakeoverGo"); if(b){ b.click(); return true; } return false;})()'
ACCEPT = ('(function(){var b=[].slice.call(document.querySelectorAll("button")).filter(function(x){ return x.offsetParent!==null && '
          '/I understand|Accept|Start as a free/i.test(x.textContent); })[0]; if(b) b.click(); return !!b;})()')
BODY = 'document.body.innerText.replace(/\\s+/g," ")'
TOADS = '(window.__bc||[]).filter(function(s){ return s.indexOf("to_ads")>=0; }).length'
ASKOPEN = '!!document.getElementById("vpAsk")'
LABEL = 'document.getElementById("toAdsBtn").textContent.trim()'
WCARD = 'document.getElementById("winnerCard").classList.contains("show")'


def run(w, h, tag):
    print('\nconsole %dx%d' % (w, h))
    R = rig.Rig(host_pages=('/app/members/host.html',))
    R.srv.handle_error = lambda request, client_address: None
    W = R.W

    def table(name):
        with W.lock:
            W.p.stdin.write(json.dumps({'table': name}) + '\n'); W.p.stdin.flush()
            return json.loads(W.p.stdout.readline())['body']

    def shot(sid, name):
        if SHOTS: time.sleep(0.5); R.shot(sid, os.path.join(SHOTS, '%s-%s.jpg' % (tag, name)))

    def centre(sid, sel):
        return R.json(sid, '(function(e){ if(!e) return null; var b=e.getBoundingClientRect(); if(!b.width) return null;'
                           ' return JSON.stringify({x:b.left+b.width/2, y:b.top+b.height/2, w:b.width, h:b.height}); })(document.querySelector(%s))'
                      % json.dumps(sel), None)

    def touch(sid, kind, x=0, y=0):
        R.B.call('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [] if kind == 'touchEnd' else [{'x': x, 'y': y, 'id': 1}]}, session=sid)

    def tap_at(sid, p, down_ms=50):
        touch(sid, 'touchStart', p['x'], p['y']); time.sleep(down_ms / 1000.0); touch(sid, 'touchEnd')

    def tap(sid, sel):
        p = centre(sid, sel)
        if not p: return False
        tap_at(sid, p); return True

    try:
        W.ask('POST', '/host/gaming/declare', {'venue_id': W.info['venue'], 'format': 'members', 'state': 'QLD', 'category_claimed': 'test rig'}, {})
        W.seed('vp_venue_screen', [{'venue_id': W.info['venue'], 'slug': W.info['slug'], 'slides': [], 'logo_url': None}], replace=True)
        made = W.ask('POST', '/host/members/settings', {'venue_id': W.info['venue'], 'name': 'Thursday draw', 'current_jackpot_cents': 20000}, {})['body']
        did = (made.get('draw') or {}).get('id')
        imp = W.ask('POST', '/host/members/import', {'draw_id': did, 'members': [{'number': 107, 'name': 'Mia Wilson'}]}, {})['body']
        ok('CONTROL: a draw with one member', bool(did) and imp.get('added') == 1, (made, imp))
        for t in ('vp_member_draws', 'vp_member_rosters', 'vp_members'): R.db[t] = table(t)
        R.open('/tv?venue=' + W.info['slug'], width=1280, height=720)
        _, host = R.open('/app/members/host.html', before=SPY, width=w, height=h)
        R.B.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5}, session=host)
        ok('CONTROL: the console loads', R.until(host, '!!document.getElementById("drawBtn") && document.getElementById("drawBtn").offsetParent!==null', 60) is True, R.ask(host, BODY))
        R.until(host, '!!document.querySelector("#tvLine .tvline-btn")', 30); R.ask(host, 'var b=document.querySelector("#tvLine .tvline-btn"); if(b) b.click(); true')
        time.sleep(2)
        ok('CONTROL: the channel spy is on', R.ask(host, 'Array.isArray(window.__bc)') is True)

        # 1. nothing pending: one tap ends at once
        n0 = R.ask(host, TOADS) or 0
        ok('CONTROL: End game is a real header button', bool(centre(host, '#toAdsBtn')), R.ask(host, BODY))
        tap(host, '#toAdsBtn'); time.sleep(0.8)
        ok('1. nothing pending: one tap shows no question', R.ask(host, ASKOPEN) is False, R.ask(host, BODY))
        ok('1. nothing pending: one tap sends to_ads and says "Ads are back on"', (R.ask(host, TOADS) or 0) > n0 and R.ask(host, LABEL) == 'Ads are back on', (R.ask(host, TOADS), R.ask(host, LABEL)))
        shot(host, '1-nothing-pending')
        time.sleep(3)

        # a winner up and unpaid
        R.ask(host, 'setTimeout(function(){ document.getElementById("drawBtn").click(); }, 0); true')
        for _ in range(16):
            if R.ask(host, WCARD) is True: break
            R.ask(host, TAKEOVER); R.ask(host, ACCEPT); time.sleep(1.2)
        ok('CONTROL: the winner card is up (unpaid)', R.until(host, WCARD, 40) is True, R.ask(host, BODY))
        time.sleep(1)

        # 2. one tap asks
        n1 = R.ask(host, TOADS) or 0
        tap(host, '#toAdsBtn')
        ok('2. winner unpaid: one tap opens the question', R.until(host, ASKOPEN, 5) is True, R.ask(host, BODY))
        head = R.ask(host, '(document.getElementById("vpAskT")||{}).textContent')
        ok('2. it says "A winner has not been paid yet. End the game anyway?"', head == 'A winner has not been paid yet. End the game anyway?', head)
        st = centre(host, '#vpAskCancel'); go = centre(host, '#vpAskGo')
        ok('2. Stay is 44 px or more tall and says Stay', bool(st) and st['h'] >= 44 and R.ask(host, 'document.getElementById("vpAskCancel").textContent') == 'Stay', st)
        ok('2. End anyway is there', bool(go) and R.ask(host, 'document.getElementById("vpAskGo").textContent') == 'End anyway', go)
        ok('2. Stay has the focus (the default)', R.ask(host, '(document.activeElement||{}).id') == 'vpAskCancel', R.ask(host, '(document.activeElement||{}).id'))
        time.sleep(0.5)
        ok('2. nothing went to the TV, the button still says End game', (R.ask(host, TOADS) or 0) == n1 and R.ask(host, LABEL) == 'End game', (R.ask(host, TOADS), R.ask(host, LABEL)))
        shot(host, '2-question')

        # 3. Stay
        tap(host, '#vpAskCancel'); time.sleep(0.6)
        ok('3. Stay closes the question, nothing goes to the TV, the winner card stays', R.ask(host, ASKOPEN) is False and (R.ask(host, TOADS) or 0) == n1 and R.ask(host, WCARD) is True, (R.ask(host, ASKOPEN), R.ask(host, TOADS), R.ask(host, WCARD)))

        # 4. a double tap on End game
        p = centre(host, '#toAdsBtn')
        tap_at(host, p, 40); time.sleep(0.09); tap_at(host, p, 40); time.sleep(1.0)
        ok('4. a double tap on End game never ends the game', (R.ask(host, TOADS) or 0) == n1 and R.ask(host, LABEL) == 'End game', (R.ask(host, TOADS), R.ask(host, LABEL)))
        ok('4. one question is open after the double tap', R.ask(host, 'document.querySelectorAll("#vpAsk").length') == 1, R.ask(host, BODY))
        shot(host, '4-double-tap')
        tap(host, '#vpAskCancel'); time.sleep(0.6)
        ok('CONTROL: Stay again, the question is closed', R.ask(host, ASKOPEN) is False)

        # 5. End anyway inside 600 ms is dropped, after it ends
        tap(host, '#toAdsBtn')
        R.until(host, ASKOPEN, 3)
        g = centre(host, '#vpAskGo')
        if g: tap_at(host, g, 30)
        time.sleep(0.1)
        ok('5. End anyway inside 600 ms of the question opening is dropped (still open, nothing sent)', R.ask(host, ASKOPEN) is True and (R.ask(host, TOADS) or 0) == n1, (R.ask(host, ASKOPEN), R.ask(host, TOADS)))
        time.sleep(0.8)
        tap(host, '#vpAskGo'); time.sleep(0.8)
        ok('5. End anyway after that ends the game: to_ads, "Ads are back on"', R.ask(host, ASKOPEN) is False and (R.ask(host, TOADS) or 0) > n1 and R.ask(host, LABEL) == 'Ads are back on', (R.ask(host, ASKOPEN), R.ask(host, TOADS), R.ask(host, LABEL)))
        shot(host, '5-end-anyway')
        ok('no script errors', (R.ask(host, 'window.__errs.length') or 0) == 0, R.ask(host, 'JSON.stringify(window.__errs)'))
    finally:
        R.close()


if __name__ == '__main__':
    if not gatelib.hold_lock_or_refuse('members-end-warning-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        sys.exit(2)
    run(390, 844, 'phone')
    run(820, 1180, 'ipad')
    print('\nALL %d CHECKS PASSED' % ran if not bad else '\n%d OF %d CHECKS FAILED' % (bad, ran))
    sys.exit(1 if bad else 0)
