#!/usr/bin/env python3
"""THE TOP OF THE TRIVIA PHONE IS NEVER UNDER THE HEADER (Dean's real night, Sun 6 Dec 2026, main 1184 (1)).

*** RUN ONCE IN CHROME (trial5ichrome, Mon 7 Dec 2026, on trial-merge 5i): 1 FAILED, 22 run, and that one red was right:
    the page scrolls the BODY, not the window (html{overflow-x:clip} + body{overflow-x:hidden} at height:100%), so this
    suite's window.scrollTo(0,120) moved nothing and toTop() never reset the body (a Chrome probe: body 120 on Q1 stayed 120
    on the result and Q2, ring top -38 under a header bottom of 82, Dean's 8:34 photo). FIXED HERE AT THE DESK (trial-merge 5k,
    7 Dec 2026, no browser): the probes push and measure the real scroller (window, html AND body), and part B keeps its room
    until after Join. NOT YET RE-RUN IN CHROME with these fixes: the run owed is (1) on 5k with toTop() reverted to 5i's:
    RED, (2) on 5k: ALL 22. If it is not green, main drops this suite's commit as a unit. ***

Dean's iPhone, the Indypendent Hotel, Sun 6 Dec: at 8:34 Question 2 showed only "secs" of the countdown ring, the rest under
the venue-logo header; at 8:41 Question 4 was right. At 8:18 the lobby had the team name cut to "COOLEST" and the green ring
clipped. In each bad photo the whole screen sits 40 css px (Q2) higher than the good one, with our logo at the foot showing:
the page was SCROLLED, and the header is position:sticky (/app/vp-phone.css .ptop), so it covered the top.

Why it was scrolled: every screen is one page with the others hidden (play.html show()), and nothing put the page back at the
top on a change of screen, so a screen inherited the scroll of the one before (a lobby scrolled down to the venue's ad, a join
screen Safari scrolled up for its keyboard). And .app was min-height:100vh, which on an iPhone is the screen with Safari's bar
hidden, so even a short question had the bar's height to scroll by. The fix (play.html): show() puts the page at the top on a
change of screen and on a new question (toTop()), and .app is 100dvh like the bingo and musical phones.

This opens the REAL app/trivia/play.html served from this checkout, at 390x844 with an iOS bottom-bar inset emulated
(the window is 844 - 83 = 761 tall, the visible area with Safari's bottom bar up, and a 34px bottom safe-area inset where
this Chrome supports Emulation.setSafeAreaInsetsOverride), and:

  A. THE QUESTION AND THE RESULT (the sales-page demo, ?demo=1&sting=0, on Chrome's virtual clock, the harness of
     trivia-newlook-in-chrome.test.py): Q1 (3.0 s) -> the page scrolled down 120px -> the result (9.5 s) -> scrolled 120px
     again -> the next question (15.5 s). On each screen: the page is at the top (window, html and the body, which is this
     page's scroll box) and the ring's top is at or below the header's bottom.
  B. THE LOBBY (the fake Worker of phone-lobby-fit-in-chrome.test.py): the join screen, the team name typed (20 characters,
     the cap at trivia/play.html nameIn maxlength="20", main 1192: once with no spaces "ABCDEFGHIJKLMNOPQRST" and once with
     spaces "The Coolest Quiz Gan"), the name box focused and the page (the body) scrolled down 120px, then Join. On the
     lobby: the page is at the top, the green tick ring's top and the team name's top are at or below the header's bottom.

What Chrome cannot show: Safari's 100vh versus 100dvh difference (in Chrome both are the window's height), so the dvh half
of the fix is pinned by tools/test-trivia-live-fixes-6nov.js and is owed a look on a real iPhone. The scroll half is what
this measures.

Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait) and never clears anybody else's.

    VP_SHOTS=/some/dir python3 tools/trivia-phone-top-in-chrome.test.py

On the test server (a Chrome-capable agent; the runner's own docstring is the authority on its arguments, read it first and
never pass it -h):
    python3 tools/run-on-test.py tools/trivia-phone-top-in-chrome.test.py      (foreground)
"""
import base64, http.server, importlib.util, json, os, sys, threading, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
_spec = importlib.util.spec_from_file_location('newlook', os.path.join(ROOT, 'tools', 'trivia-newlook-in-chrome.test.py'))
NL = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(NL)
_spec2 = importlib.util.spec_from_file_location('lobbyfit', os.path.join(ROOT, 'tools', 'phone-lobby-fit-in-chrome.test.py'))
LF = importlib.util.module_from_spec(_spec2); _spec2.loader.exec_module(LF)
SHOTS = os.environ.get('VP_SHOTS', '')

W, H_FULL, BAR, INSET = 390, 844, 83, 34
H = H_FULL - BAR   # the visible area with Safari's bottom bar up

ran = bad = 0
def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:400]))
    if not cond: bad += 1

# Measures the shown screen. "scroll" first scrolls the page down 120px (as a thumb, or Safari for a keyboard, would) and
# reports what it did; the next state then shows whether the new screen came back to the top.
PROBE = r'''(function(){
  function R(e){ if(!e) return null; var b=e.getBoundingClientRect(); return [Math.round(b.left),Math.round(b.top),Math.round(b.right),Math.round(b.bottom)]; }
  var v=[].filter.call(document.querySelectorAll(".view"),function(x){ return !x.classList.contains("hidden"); })[0];
  /* y is the REAL scroll: the body is the scroll box on this page (5i Chrome run), the window and html may be on another browser */
  var out={ view:v&&v.id, y:Math.round(Math.max(window.scrollY, document.body.scrollTop, (document.scrollingElement||document.documentElement).scrollTop)),
    sh:document.documentElement.scrollHeight, ih:innerHeight,
    head:R(document.querySelector(".ptop")), ring:R(v&&v.querySelector(".pq-ring")) };
  /* Safari's room to scroll: there 100vh is taller than the visible area by the bar; in Chrome it is not, so the room is
     made here (300px under everything, left in place) and the page pushed down 120px before the next screen. */
  var room=document.getElementById("vpTopRoom"); if(!room){ room=document.createElement("div"); room.id="vpTopRoom"; room.style.height="300px"; document.body.appendChild(room); }
  window.scrollTo(0,120); document.body.scrollTop=120; out.scrolledTo=Math.round(Math.max(window.scrollY, document.body.scrollTop));
  return JSON.stringify(out);
})()'''

STATES = [('q1', 3000), ('result', 12300), ('q2', 15500)]

def inset(B, sid):
    """The iOS bottom inset, where this Chrome can emulate it (newer DevTools protocol); otherwise the shorter window alone."""
    try:
        B.call('Emulation.setSafeAreaInsetsOverride', {'insets': {'top': 0, 'bottom': INSET, 'left': 0, 'right': 0}}, session=sid)
        return True
    except Exception:
        return False

def part_a(B, base):
    print('\nA. THE QUESTION AND THE RESULT at %dx%d (%d with the bottom bar up), the page scrolled 120px before each change' % (W, H_FULL, H))
    m = NL.load(B, base, '/app/trivia/play.html?demo=1&sting=0', W, H, True, STATES, PROBE)
    for name, _ in STATES:
        x = m.get(name) or {}
        tag = '%dx%d %s' % (W, H, name)
        ok(tag + ': the screen is the one expected', x.get('view') == {'q1': 'vQ', 'result': 'vRes', 'q2': 'vQ'}[name], x.get('view'))
        ok(tag + ': the page is at the top (scrollY 0)', x.get('y') == 0, x.get('y'))
        ok(tag + ': the ring\'s top is at or below the header\'s bottom', bool(x.get('ring') and x.get('head')) and x['ring'][1] >= x['head'][3] - 1, [x.get('ring'), x.get('head')])
    # The probe's own scroll must have moved the page, or "scrollY 0" above proves nothing (a page too short to scroll).
    ok('the 120px push really scrolled the page at least once (else the checks above cannot fail)', any((m.get(n) or {}).get('scrolledTo', 0) > 0 for n, _ in STATES),
       [(m.get(n) or {}).get('scrolledTo') for n, _ in STATES])

LOBBY_PROBE = r'''(function(name){
  function R(e){ if(!e) return null; var b=e.getBoundingClientRect(); return [Math.round(b.left),Math.round(b.top),Math.round(b.right),Math.round(b.bottom)]; }
  var t=document.getElementById("vpTonight"), useT=t && !t.classList.contains("hidden") && t.offsetHeight>0, root=useT ? t : document.getElementById("waitIn");
  var tick=root && root.querySelector(".vp-tick");
  var best=null; if(root){ [].forEach.call(root.querySelectorAll("*"), function(e){ if(e.children.length===0 && (e.textContent||"").toLowerCase().indexOf(name.toLowerCase().slice(0,8))>=0) best=best||e; }); }
  if(!best){ var wn=document.getElementById("waitName"); if(wn && wn.offsetHeight>0) best=wn; }
  var v=[].filter.call(document.querySelectorAll(".view"),function(x){ return !x.classList.contains("hidden"); })[0];
  return JSON.stringify({ view:v&&v.id, y:Math.round(Math.max(window.scrollY, document.body.scrollTop, (document.scrollingElement||document.documentElement).scrollTop)), head:R(document.querySelector(".ptop")), tick:R(tick), name:R(best), nameText:best&&best.textContent });
})(%s)'''

def part_b(B, base):
    print('\nB. THE LOBBY after a join screen scrolled 120px (Safari\'s keyboard), team names of 20 characters (the cap)')
    for team in ('ABCDEFGHIJKLMNOPQRST', 'The Coolest Quiz Gan'):
        assert len(team) == 20
        LF.MODE.update(m='lobby', fmt='trivia')
        tid = B.call('Target.createTarget', {'url': 'about:blank', 'newWindow': True})['targetId']
        sid = B.call('Target.attachToTarget', {'targetId': tid, 'flatten': True})['sessionId']
        try:
            B.call('Page.enable', {}, session=sid)
            B.call('Emulation.setDeviceMetricsOverride', {'width': W, 'height': H, 'deviceScaleFactor': 2, 'mobile': True}, session=sid)
            inset(B, sid)
            B.call('Page.addScriptToEvaluateOnNewDocument', {'source': 'try{localStorage.clear();}catch(e){}'}, session=sid)
            B.call('Page.navigate', {'url': base + '/app/trivia/play.html?room=ACDE23&sting=0'}, session=sid)
            time.sleep(6)
            # Push the BODY (the page's scroll box) with a 300px room under everything, as part A, and leave the room in
            # place through Join: taking it away (or blurring a box Safari scrolled for) before Join would clamp the scroll
            # back to 0 and leave nothing for the lobby to put right (the blind spot of the 5i run).
            r = B.evaluate(sid, 'var n=document.getElementById("nameIn"); n.value=%s; n.focus(); '
                                'var room=document.getElementById("vpTopRoom"); if(!room){ room=document.createElement("div"); room.id="vpTopRoom"; room.style.height="300px"; document.body.appendChild(room); } '
                                'window.scrollTo(0,120); document.body.scrollTop=120; '
                                'Math.round(Math.max(window.scrollY, document.body.scrollTop))' % json.dumps(team), 10)
            pushed = r and r.get('result', {}).get('value')
            B.evaluate(sid, 'var b=document.getElementById("joinBtn"); (b.form && b.form.requestSubmit) ? b.form.requestSubmit(b) : b.click(); true', 10)
            time.sleep(4)
            B.evaluate(sid, 'document.querySelectorAll(".vp-feedback,[data-vp-feedback]").forEach(function(e){e.remove()});true', 5)
            r = B.evaluate(sid, LOBBY_PROBE % json.dumps(team), 10)
            x = json.loads(r['result']['value']) if r and r.get('result', {}).get('value') else {}
            if SHOTS:
                open(os.path.join(SHOTS, 'phone-top-lobby-%s.png' % team.replace(' ', '_')), 'wb').write(base64.b64decode(B.call('Page.captureScreenshot', {'format': 'png'}, session=sid)['data']))
        finally:
            B.close_tab(tid)
        tag = 'lobby "%s"' % team
        ok(tag + ': the join screen really was scrolled before Join (else the checks below cannot fail)', (pushed or 0) > 0, pushed)
        ok(tag + ': the lobby is up', x.get('view') == 'vWait', x.get('view'))
        ok(tag + ': the page is at the top (scrollY 0)', x.get('y') == 0, x.get('y'))
        ok(tag + ': the green tick ring\'s top is at or below the header\'s bottom', bool(x.get('tick') and x.get('head')) and x['tick'][1] >= x['head'][3] - 1, [x.get('tick'), x.get('head')])
        ok(tag + ': the team name\'s top is at or below the header\'s bottom (never "COOLEST")', bool(x.get('name') and x.get('head')) and x['name'][1] >= x['head'][3] - 1, [x.get('name'), x.get('nameText'), x.get('head')])
        ok(tag + ': and the name is on screen, no wider than the phone', bool(x.get('name')) and x['name'][2] <= W + 1 and x['name'][0] >= -1, x.get('name'))

def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('trivia-phone-top-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), LF.Site); srv.socket.listen(128)   # LF.Site is NL.Site plus the fake join
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = 'http://127.0.0.1:%d' % srv.server_address[1]
    B = NL.VL.Browser()
    try:
        part_a(B, base)
        part_b(B, base)
    finally:
        B.close(); srv.shutdown()
    print('')
    print(('%d FAILED, %d run' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)

if __name__ == '__main__':
    main()
