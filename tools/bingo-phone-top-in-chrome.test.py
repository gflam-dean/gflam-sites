#!/usr/bin/env python3
"""THE TOP OF THE BINGO PHONE IS NEVER UNDER THE HEADER (main 1203 (c), Mon 7 Dec 2026; branch queue/phones-backtotop-7dec).

*** RUN IN CHROME (phonesbttchrome, Mon 7 Dec 2026, vp-tests-1; builds/results/phonesbttchrome-7dec.md). As first written
    part B was red on every page for a harness reason, not a page one: the lobby check measured #waitName, which sits in
    #waitIn, and the shared lobby (#vpTonight) hides #waitIn, so it never had a box.
    Fixed as that run proposed: the name probe finds the first visible leaf in the shown screen holding #waitName's text.
    With the fix: 5k e88540664 page RED (6 FAILED / 27), 081540481 page RED on part C's "stays" line only (1 / 27),
    5m 3f9264a83 ALL 27 CHECKS PASSED. Wired in on queue/phones-chrome-suites-7dec (pin 27, gate label, 2 prove rows,
    UNPROVEN: Chrome). The RUN notes below are how the document was run before it was wired. ***

venueplay/play.html (the bingo phone) has html,body{height:100%;overflow-x:clip} + body{overflow-x:hidden} (lines 39-42),
the same two lines as the trivia phone: the BODY is the scroll box, window.scrollTo does nothing (trial5ichrome-7dec.md).
The branch adds toTop() to show() on a real screen change (a different screen id, or the first screen after "started").

This opens the REAL play.html served from this checkout at 390x761 (an iPhone 390x844 with Safari's bottom bar up), with the
stand-in Worker and fake Realtime of game-screens-fit-in-chrome.test.py, and pushes the REAL scroller (window AND body, with
a 300px room div left under everything, as the trivia suite does), then measures max(window, body, html):

  A. A RETURNING PHONE (its saved name and pid): the lobby, the body pushed 120px -> a new game, its tickets and a ball:
     the card is at the top. The body pushed 120px on the card -> the next ball (the SAME screen): left where it was
     (never thrown to the top while marking). A NEW GAME while still on the card ("started", no dealing flag, so the
     tickets stay and the phone stays on vCard): back at the top. Pushed again -> someone else wins: the "who won"
     screen is at the top.
  B. THE JOIN SCREEN (no saved name): the name typed, the box focused, the body pushed 120px, then Join: the lobby is at
     the top, the name's top at or below the header's bottom. (If this rig's /join does not seat a bingo phone, part B's
     "lobby is up" line says so: that is a rig gap to fix, not a page fault.)

  C. THE JOIN FORM AND A NEW GAME (trial-merge 5m, review-phones-backtotop-7dec SHOULD 1): no saved name, the join screen up,
     a name typed but NO box focused (the keyboard closed), the body pushed 120px, then the host taps Start ("started"):
     the phone stays on the join screen AND stays at 120 (it has not joined, so a new game is not its screen change).
     Red/green for part C is NOT the same as A/B: the e88540664 page never moves anything (part C is green there); the page
     that jumps is the phones branch before the fix, 081540481 (no `if(P.joined)` guard): part C must be RED on it.

Each "really scrolled" guard line must be ok, or the "at the top" lines above it prove nothing.
Note: on the card the page sets body.vp-onescreen (.app 100dvh, overflow hidden), so a real card hardly scrolls; the room
div makes it scrollable here so the "same screen is left alone" line can fail.

RUN (vp-tests-1 via builds/tools-remote/remote-run.sh, in a clean detached worktree; copy this file into its tools/):
    cd ~/gflam-ai-team/sites && git worktree add --detach ~/gflam-ai-team/zz-phonestop-chrome <branch tip>
    cp ~/venue-enrich/builds/results/phones-backtotop-7dec/bingo-phone-top-in-chrome.test.py ~/gflam-ai-team/zz-phonestop-chrome/tools/
    # 1. MUST BE RED: the page before the fix
    git -C ~/gflam-ai-team/zz-phonestop-chrome show e88540664:venueplay/play.html > ~/gflam-ai-team/zz-phonestop-chrome/venueplay/play.html
    ~/venue-enrich/builds/tools-remote/remote-run.sh ~/gflam-ai-team/zz-phonestop-chrome -j 1 tools/bingo-phone-top-in-chrome.test.py
    #    expect FAIL on the card / new game / who won / lobby "at the top" lines; every "really scrolled" guard ok
    #    (part C is ok on this page: it never moves anything)
    # 1b. PART C MUST BE RED: the phones branch before SHOULD 1 (no if(P.joined) guard on "started")
    git -C ~/gflam-ai-team/zz-phonestop-chrome show 081540481:venueplay/play.html > ~/gflam-ai-team/zz-phonestop-chrome/venueplay/play.html
    ~/venue-enrich/builds/tools-remote/remote-run.sh ~/gflam-ai-team/zz-phonestop-chrome -j 1 tools/bingo-phone-top-in-chrome.test.py
    #    expect FAIL on part C's "stays at 120" line only (A and B ok). If part C is ok here too, "started" did not reach a
    #    phone that has not joined in this rig: a rig gap to fix, not a page fault (part C then proves nothing).
    # 2. MUST BE GREEN: the fixed page back (the 5m tip or later: queue/tue15-trial-merge-5m-7dec)
    git -C ~/gflam-ai-team/zz-phonestop-chrome checkout -- venueplay/play.html
    ~/venue-enrich/builds/tools-remote/remote-run.sh ~/gflam-ai-team/zz-phonestop-chrome -j 1 tools/bingo-phone-top-in-chrome.test.py
    # then remove the worktree (the copied file goes with it)
"""
import importlib.util, json, os, sys, threading, time, http.server

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
_spec = importlib.util.spec_from_file_location('gamescreensfit', os.path.join(ROOT, 'tools', 'game-screens-fit-in-chrome.test.py'))
GS = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(GS)

W, H = 390, 844 - 83   # the visible area with Safari's bottom bar up
ROOM = GS.ROOM

ran = bad = 0
def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:400]))
    if not cond: bad += 1

# The real scroll, wherever it is: the body on this page, the window or html on another browser.
Y = 'Math.round(Math.max(window.scrollY, document.body.scrollTop, (document.scrollingElement||document.documentElement).scrollTop))'
# Push the real scroller 120px, with a 300px room under everything left in place (Chrome's 100vh is not Safari's).
PUSH = ('(function(){ var room=document.getElementById("vpTopRoom"); if(!room){ room=document.createElement("div"); room.id="vpTopRoom"; '
        'room.style.height="300px"; document.body.appendChild(room); } window.scrollTo(0,120); document.body.scrollTop=120; '
        'return Math.round(Math.max(window.scrollY, document.body.scrollTop)); })()')
PROBE = r'''(function(){
  function R(e){ if(!e) return null; var b=e.getBoundingClientRect(); if(!(b.width>0&&b.height>0)) return null; return [Math.round(b.left),Math.round(b.top),Math.round(b.right),Math.round(b.bottom)]; }
  var v=[].filter.call(document.querySelectorAll(".view"),function(x){ return !x.classList.contains("hidden"); })[0];
  var first=null; if(v){ [].some.call(v.querySelectorAll("*"),function(e){ var r=R(e); if(r && e.children.length===0 && (e.textContent||"").trim()){ first=r; return true; } return false; }); }
  return JSON.stringify({ view:v&&v.id, y:%s, head:R(document.querySelector(".ptop")), first:first, name:(function(){ var wn=document.getElementById("waitName"), t=wn&&(wn.textContent||"").trim(), hit=null; if(v&&t){ [].some.call(v.querySelectorAll("*"),function(e){ var r=R(e); if(r && e.children.length===0 && (e.textContent||"").indexOf(t)>=0){ hit=r; return true; } return false; }); } return hit; })() });
})()''' % Y

def look(P):
    return P.obj(PROBE) or {}

def at_top(tag, x, view, part='first'):
    ok(tag + ': the screen is ' + view, x.get('view') == view, x.get('view'))
    ok(tag + ': the page is at the top (window, html and body all 0)', x.get('y') == 0, x.get('y'))
    r, h = x.get(part), x.get('head')
    ok(tag + ': its first line is at or below the header\'s bottom (never under it)', bool(r and h) and r[1] >= h[3] - 1, [r, h])

def page(B, base, ls):
    P = GS.Page(B, base + '/play.html?room=%s&sting=0&roomserver=0' % ROOM, W, H, ls)
    try: B.call('Emulation.setSafeAreaInsetsOverride', {'insets': {'top': 0, 'bottom': 34, 'left': 0, 'right': 0}}, session=P.sid)
    except Exception: pass
    return P

CARDS = [{'cardNo': 318 + k, 'cells': c} for k, c in enumerate([
    [[5, None, 23, None, 42, None, 64, None, 88], [None, 13, None, 31, None, 53, None, 71, 90], [7, None, 26, None, 45, None, 69, 77, None]],
    [[1, None, 21, None, 41, None, 61, None, 81], [None, 12, None, 32, None, 52, None, 72, 89], [8, None, 28, None, 48, None, 68, 78, None]],
    [[3, None, 24, None, 43, None, 63, None, 83], [None, 14, None, 34, None, 54, None, 74, 84], [9, None, 29, None, 49, None, 67, 79, None]]])]

def part_a(B, base):
    print('\nA. A RETURNING PHONE: lobby -> card -> next ball -> new game on the card -> who won, the body pushed 120px before each')
    GS.GAME['fmt'] = 'bingo'
    P = page(B, base, "localStorage.setItem('vp-name-%s','Ann');localStorage.setItem('vp-pid-%s','pidbingo1');" % (ROOM, ROOM))
    try:
        P.until('window.__bc && window.__bc.length && document.querySelector(".view:not(.hidden)")', 20); time.sleep(1.5)
        P.say({'t': 'rollcall'}); P.until('window.__pid', 8)
        pid = P.js('window.__pid') or 'pidbingo1'
        P.say({'t': 'state', 'pattern': 'one', 'prize': 'Meat tray', 'called': [], 'active': False, 'session_id': GS.SESS, 'join_code': ROOM})
        ok('CONTROL the lobby is up', P.until('!document.getElementById("vWait").classList.contains("hidden")', 10), P.js('document.body.innerText.slice(0,200)'))
        p1 = P.js(PUSH)
        ok('the 120px push on the lobby really scrolled the body (else the card line cannot fail)', (p1 or 0) > 0, p1)
        P.say({'t': 'started', 'pattern': 'one', 'prize': 'Meat tray'},
              {'t': 'cards', 'pid': pid, 'cards': CARDS, 'pattern': 'one', 'prize': 'Meat tray'},
              {'t': 'ball', 'number': 5, 'called': [5], 'active': True})
        P.until('!document.getElementById("vCard").classList.contains("hidden")', 10); time.sleep(0.8)
        at_top('the lobby scrolled, then the card', look(P), 'vCard')
        p2 = P.js(PUSH)
        ok('the 120px push on the card really scrolled the body', (p2 or 0) > 0, p2)
        P.say({'t': 'ball', 'number': 23, 'called': [5, 23], 'active': True}); time.sleep(0.8)
        x = look(P)
        ok('the next ball (the SAME screen, the card painted again) leaves the body where the player scrolled it', x.get('view') == 'vCard' and x.get('y') == p2, [x.get('view'), x.get('y'), p2])
        P.say({'t': 'started', 'pattern': 'one', 'prize': 'Raffle pack'}); time.sleep(1.0)
        at_top('a NEW GAME while the phone sat on the scrolled card (same tickets, same screen)', look(P), 'vCard')
        p3 = P.js(PUSH)
        ok('the 120px push on the new game\'s card really scrolled the body', (p3 or 0) > 0, p3)
        P.say({'t': 'winner', 'pid': 'someone-else', 'name': 'Bea', 'cardNo': 401, 'pattern': 'one', 'prize': 'Raffle pack',
               'winners': [{'pid': 'someone-else', 'name': 'Bea', 'cardNo': 401}], 'cont': False})
        P.until('!document.getElementById("vLost").classList.contains("hidden")', 10); time.sleep(0.8)
        at_top('the card scrolled, then someone else won', look(P), 'vLost')
        ok('no script errors', not P.js('window.__errs.length'), P.js('JSON.stringify(window.__errs)'))
    finally:
        P.close()

def part_b(B, base):
    print('\nB. THE JOIN SCREEN scrolled 120px with the name box focused (Safari\'s keyboard), then Join')
    GS.GAME['fmt'] = 'bingo'
    P = page(B, base, '')
    try:
        ok('CONTROL the join screen is up and Join is ready', P.until('!document.getElementById("vJoin").classList.contains("hidden") && !document.getElementById("joinBtn").disabled', 20),
           P.js('document.body.innerText.slice(0,200)'))
        P.js('(function(){ var n=document.getElementById("nameIn"); n.value="The Coolest Bingo Ga"; n.dispatchEvent(new Event("input")); n.focus(); return 1; })()')
        pushed = P.js(PUSH)
        ok('the join screen really was scrolled before Join (else the lobby lines cannot fail)', (pushed or 0) > 0, pushed)
        P.js('(function(){ var b=document.getElementById("joinBtn"); (b.form && b.form.requestSubmit) ? b.form.requestSubmit(b) : b.click(); return 1; })()')
        P.say({'t': 'state', 'pattern': 'one', 'prize': 'Meat tray', 'called': [], 'active': False, 'session_id': GS.SESS, 'join_code': ROOM})
        P.until('!document.getElementById("vWait").classList.contains("hidden")', 12); time.sleep(0.8)
        at_top('the join screen scrolled, then the lobby', look(P), 'vWait', 'name')
    finally:
        P.close()

def part_c(B, base):
    print('\nC. THE JOIN FORM scrolled 120px, NO box focused (keyboard closed), then the host taps Start: it stays where it is')
    GS.GAME['fmt'] = 'bingo'
    P = page(B, base, '')
    try:
        ok('CONTROL the join screen is up', P.until('!document.getElementById("vJoin").classList.contains("hidden")', 20), P.js('document.body.innerText.slice(0,200)'))
        time.sleep(1)
        P.js('(function(){ var n=document.getElementById("nameIn"); n.value="Half Typed"; n.dispatchEvent(new Event("input")); n.blur(); if(document.activeElement && document.activeElement.blur) document.activeElement.blur(); return 1; })()')
        ok('no box is focused (else the focus guard holds the page and this part proves nothing)', P.js('(function(){ var a=document.activeElement; return !a || !/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); })()'), P.js('document.activeElement && document.activeElement.tagName'))
        pushed = P.js(PUSH)
        ok('the join screen really was scrolled before Start (else the "stays" line cannot fail)', (pushed or 0) > 0, pushed)
        P.say({'t': 'started', 'pattern': 'one', 'prize': 'Meat tray'}); time.sleep(1.2)
        x = look(P)
        ok('the host tapped Start: the phone that has not joined is still on the join screen', x.get('view') == 'vJoin', x.get('view'))
        ok('and it stays where the player scrolled it (no jump to the top while they fill in the form)', x.get('y') == pushed, [x.get('y'), pushed])
        ok('and the name typed so far is still in the box', P.js('document.getElementById("nameIn").value') == 'Half Typed', P.js('document.getElementById("nameIn").value'))
        ok('no script errors', not P.js('window.__errs.length'), P.js('JSON.stringify(window.__errs)'))
    finally:
        P.close()

def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('bingo-phone-top-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), GS.Site); srv.socket.listen(128)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = 'http://127.0.0.1:%d' % srv.server_address[1]
    B = GS.VL.Browser()
    try:
        part_a(B, base)
        part_b(B, base)
        part_c(B, base)
    finally:
        B.close(); srv.shutdown()
    print('')
    print(('%d FAILED, %d run' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)

if __name__ == '__main__':
    main()
