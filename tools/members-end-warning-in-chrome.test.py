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
  Review 28 Dec (review-members-end-warning-28dec.md M1, S1, S3), after the member is paid:
  6. the countdown on (the real 1 minute button): End game asks "The draw countdown is still on."; End anyway ends AND stops
     the countdown; then past 0:00 (65 s) no draw runs: no "drawing" on the channel, no /host/members/draw call, no winner
  7. a draw waiting for the TV (the TV window blanked, so it waits the full 6 s): End game asks "A draw is about to start.";
     End anyway calls it off: past the wait no "drawing", no /host/members/draw call, the Draw button is idle again
  8. a draw spinning (the server draw already called): End game only tells "A draw is running." with one OK button, sends
     no to_ads; the draw finishes and the winner card comes up to pay
  Delta review 28 Dec (S1):
  9. a Draw tap held in the venue re-read (VP.endedFirst held by the test): End game asks "A draw is about to start.";
     End anyway ends; when the re-read comes back nothing runs (no draw-again box, no draw call, no winner)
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
       ' try{ window.__bc.push(JSON.stringify(m)); }catch(e){} return P.apply(this, arguments); };'
       ' window.__draws=0; var F=window.fetch; window.fetch=function(u){ try{ if(/\\/host\\/members\\/draw$/.test(String(u))) window.__draws++; }catch(e){} return F.apply(this, arguments); }; })();')
TAKEOVER = '(function(){var b=document.getElementById("vpTakeoverGo"); if(b){ b.click(); return true; } return false;})()'
ACCEPT = ('(function(){var b=[].slice.call(document.querySelectorAll("button")).filter(function(x){ return x.offsetParent!==null && '
          '/I understand|Accept|Start as a free/i.test(x.textContent); })[0]; if(b) b.click(); return !!b;})()')
BODY = 'document.body.innerText.replace(/\\s+/g," ")'
TOADS = '(window.__bc||[]).filter(function(s){ return s.indexOf("to_ads")>=0; }).length'
ASKOPEN = '!!document.getElementById("vpAsk")'
LABEL = 'document.getElementById("toAdsBtn").textContent.trim()'
WCARD = 'document.getElementById("winnerCard").classList.contains("show")'
DRAWING = '(window.__bc||[]).filter(function(s){ return s.indexOf("\\"t\\":\\"drawing\\"")>=0; }).length'
DRAWS = '(window.__draws||0)'
CDON = '!document.getElementById("cdCancel").classList.contains("hidden")'
DRAWBTN = 'document.getElementById("drawBtn").textContent.trim()'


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
        _, tv = R.open('/tv?venue=' + W.info['slug'], width=1280, height=720)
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

        # pay the member, so the console is free to count down and draw again
        R.ask(host, 'document.getElementById("claimBtn").click(); true')
        ok('CONTROL: They\'re here pays the member (the winner card goes)', R.until(host, '!' + WCARD, 20) is True, R.ask(host, BODY))
        time.sleep(3)

        # 6. the countdown on: End anyway stops it, and past 0:00 no draw runs (M1)
        R.ask(host, 'document.querySelector("#cdChips button[data-cdon=on]").click(); true')
        ok('CONTROL: the countdown control shows', R.until(host, '!document.getElementById("cdCtl").classList.contains("hidden")', 5) is True)
        R.ask(host, 'document.querySelector("#cdMins button[data-cdm=\\"60\\"]").click(); true')
        ok('CONTROL: the 1 minute countdown is on (the console offers Cancel)', R.until(host, CDON, 20) is True, R.ask(host, 'document.getElementById("cdState").textContent'))
        d0, k0, n6 = R.ask(host, DRAWING) or 0, R.ask(host, DRAWS) or 0, R.ask(host, TOADS) or 0
        tap(host, '#toAdsBtn')
        ok('6. countdown on: one tap opens the question', R.until(host, ASKOPEN, 5) is True, R.ask(host, BODY))
        head = R.ask(host, '(document.getElementById("vpAskT")||{}).textContent')
        ok('6. it says "The draw countdown is still on. End the game anyway?"', head == 'The draw countdown is still on. End the game anyway?', head)
        det = R.ask(host, '(document.getElementById("vpAskD")||{}).textContent') or ''
        ok('6. it says End anyway stops the countdown, so no draw runs', 'stops the countdown, so no draw runs' in det, det)
        shot(host, '6-countdown-question')
        time.sleep(0.8)
        tap(host, '#vpAskGo'); time.sleep(0.8)
        ok('6. End anyway ends the game (to_ads, "Ads are back on")', R.ask(host, ASKOPEN) is False and (R.ask(host, TOADS) or 0) > n6 and R.ask(host, LABEL) == 'Ads are back on', (R.ask(host, ASKOPEN), R.ask(host, TOADS), R.ask(host, LABEL)))
        ok('6. End anyway stops the countdown (the console offers the minutes again, no Cancel)', R.ask(host, CDON) is False and R.ask(host, '!document.getElementById("cdMins").classList.contains("hidden")') is True,
           R.ask(host, 'document.getElementById("cdState").textContent'))
        time.sleep(65)
        ok('6. past 0:00 no draw runs: no "drawing" on the channel, no /host/members/draw call, no winner card',
           (R.ask(host, DRAWING) or 0) == d0 and (R.ask(host, DRAWS) or 0) == k0 and R.ask(host, WCARD) is False, (R.ask(host, DRAWING), d0, R.ask(host, DRAWS), k0, R.ask(host, WCARD)))
        shot(host, '6-past-zero')

        # 7. a draw waiting for the TV: End anyway calls it off (S1)
        R.ask(tv, 'location.href="about:blank"; true'); time.sleep(1)   # no TV answers: the draw waits the full 6 s for one
        d0, k0, n7 = R.ask(host, DRAWING) or 0, R.ask(host, DRAWS) or 0, R.ask(host, TOADS) or 0
        R.ask(host, 'document.getElementById("drawBtn").click(); true'); time.sleep(0.3)
        R.ask(host, '(function(){var a=document.getElementById("drawAgainAsk"); if(a && !a.classList.contains("hidden")) document.getElementById("drawAgainYes").click(); return true;})()')
        ok('CONTROL: the draw is waiting for the TV ("Putting the draw on the TV")', R.until(host, DRAWBTN + '.indexOf("Putting the draw on the TV")===0', 3) is True, R.ask(host, DRAWBTN))
        tap(host, '#toAdsBtn')
        ok('7. draw waiting: one tap opens the question', R.until(host, ASKOPEN, 3) is True, R.ask(host, BODY))
        head = R.ask(host, '(document.getElementById("vpAskT")||{}).textContent')
        ok('7. it says "A draw is about to start. End the game anyway?"', head == 'A draw is about to start. End the game anyway?', head)
        time.sleep(0.7)
        tap(host, '#vpAskGo'); time.sleep(0.5)
        ok('7. End anyway ends the game (to_ads)', R.ask(host, ASKOPEN) is False and (R.ask(host, TOADS) or 0) > n7, (R.ask(host, ASKOPEN), R.ask(host, TOADS)))
        ok('7. the Draw button is idle again (not "Putting the draw on the TV")', R.until(host, DRAWBTN + '.indexOf("Putting")<0', 3) is True, R.ask(host, DRAWBTN))
        time.sleep(8)
        ok('7. past the 6 s wait the draw never runs: no "drawing", no /host/members/draw call, no winner card',
           (R.ask(host, DRAWING) or 0) == d0 and (R.ask(host, DRAWS) or 0) == k0 and R.ask(host, WCARD) is False, (R.ask(host, DRAWING), d0, R.ask(host, DRAWS), k0, R.ask(host, WCARD)))
        shot(host, '7-draw-called-off')

        # 8. a draw spinning: End game only says wait (S1)
        time.sleep(3)
        n8, k0 = R.ask(host, TOADS) or 0, R.ask(host, DRAWS) or 0
        R.ask(host, 'document.getElementById("drawBtn").click(); true'); time.sleep(0.3)
        R.ask(host, '(function(){var a=document.getElementById("drawAgainAsk"); if(a && !a.classList.contains("hidden")) document.getElementById("drawAgainYes").click(); return true;})()')
        ok('CONTROL: the draw spins (the server draw is called, the button says Drawing)', R.until(host, DRAWS + '>' + str(k0) + ' && ' + DRAWBTN + '.indexOf("Drawing")===0', 12) is True, (R.ask(host, DRAWS), R.ask(host, DRAWBTN)))
        if R.ask(host, WCARD) is True:
            ok('CONTROL: the spin is still on when End game is tapped', False, 'winner already up')
        tap(host, '#toAdsBtn')
        ok('8. draw spinning: one tap opens a box', R.until(host, ASKOPEN, 3) is True, R.ask(host, BODY))
        head = R.ask(host, '(document.getElementById("vpAskT")||{}).textContent')
        ok('8. it says "A draw is running." and to wait for the number', head == 'A draw is running.' and 'Wait for the number' in (R.ask(host, '(document.getElementById("vpAskD")||{}).textContent') or ''), head)
        ok('8. it offers no End anyway (one OK button only)', R.ask(host, '!document.getElementById("vpAskCancel") && document.getElementById("vpAskGo").textContent==="OK"') is True,
           R.ask(host, '(document.getElementById("vpAsk")||{}).innerText'))
        shot(host, '8-draw-running')
        time.sleep(0.8)
        tap(host, '#vpAskGo'); time.sleep(0.5)
        ok('8. OK closes it and nothing went to the TV (no to_ads)', R.ask(host, ASKOPEN) is False and (R.ask(host, TOADS) or 0) == n8, (R.ask(host, ASKOPEN), R.ask(host, TOADS)))
        ok('8. the draw finishes: the winner card comes up to pay', R.until(host, WCARD, 30) is True, R.ask(host, BODY))

        # 9. a Draw tap while the venue is re-read (the rules gate's network round trip, held here): End game asks, End anyway
        #    calls the draw off, and when the re-read comes back nothing runs (delta review S1)
        R.ask(host, 'document.getElementById("claimBtn").click(); true')
        ok('CONTROL: the member is paid again (the winner card goes)', R.until(host, '!' + WCARD, 20) is True, R.ask(host, BODY))
        time.sleep(3)
        ok('CONTROL: the venue re-read can be held (VP.endedFirst is on the page)', R.ask(host, '!!(window.VP && typeof VP.endedFirst==="function")') is True)
        R.ask(host, 'window.__held=[]; window.__ef=VP.endedFirst; VP.endedFirst=function(cb){ window.__held.push(cb); return true; }; true')
        d0, k0, n9 = R.ask(host, DRAWING) or 0, R.ask(host, DRAWS) or 0, R.ask(host, TOADS) or 0
        R.ask(host, 'document.getElementById("drawBtn").click(); true'); time.sleep(0.5)   # as steps 7 and 8 (the 0:00 path clicks it too)
        ok('CONTROL: the Draw tap is held in the venue re-read (nothing drawn yet)', R.ask(host, 'window.__held.length') == 1 and (R.ask(host, DRAWS) or 0) == k0, (R.ask(host, 'window.__held.length'), R.ask(host, DRAWS)))
        tap(host, '#toAdsBtn')
        ok('9. End game during the re-read: one tap opens the question', R.until(host, ASKOPEN, 3) is True, R.ask(host, BODY))
        head = R.ask(host, '(document.getElementById("vpAskT")||{}).textContent')
        ok('9. it says "A draw is about to start. End the game anyway?"', head == 'A draw is about to start. End the game anyway?', head)
        shot(host, '9-gate-question')
        time.sleep(0.7)
        tap(host, '#vpAskGo'); time.sleep(0.5)
        ok('9. End anyway ends the game (to_ads)', R.ask(host, ASKOPEN) is False and (R.ask(host, TOADS) or 0) > n9, (R.ask(host, ASKOPEN), R.ask(host, TOADS)))
        R.ask(host, 'VP.endedFirst=window.__ef; window.__held.forEach(function(f){ f(); }); true')   # the re-read comes back
        time.sleep(8)
        ok('9. the re-read comes back and nothing runs: no draw-again box, no "drawing", no /host/members/draw call, no winner card',
           R.ask(host, '(function(){var a=document.getElementById("drawAgainAsk"); return !a || a.classList.contains("hidden");})()') is True
           and (R.ask(host, DRAWING) or 0) == d0 and (R.ask(host, DRAWS) or 0) == k0 and R.ask(host, WCARD) is False and R.ask(host, ASKOPEN) is False,
           (R.ask(host, BODY), R.ask(host, DRAWING), d0, R.ask(host, DRAWS), k0))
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
