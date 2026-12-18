#!/usr/bin/env python3
"""THE BINGO CONSOLE MID-GAME, IN A REAL BROWSER (live games audit, 18 Dec 2026: F1, F4, S2).

A real night on the browser rig (a signed-in owner on /app/, a real phone on /play, the real game Worker in jsc). With
two balls called:

  F1. "<- All games" asks "Leave the game for all games?" on the page (vp-ask.js). Stay keeps the game on screen; Leave
      shows the games menu; a tap on Bingo brings the SAME game back (the same called count, Next number there).
  S2. Change setup (its panel is hidden on bingo mid-game; pressed anyway, as on a console that shows it) opens nothing and says why (End game first): the page is not reloaded
      (a marker set on the window survives) and the game is still on.
  Review r1: the games menu's Bingo tile says "Game on, tap to go back"; tapping Trivia there, or Account in the header, asks
      first and Stay stays.
  F4. The "<- All games" button is as wide as its words at 320, 360 and 390 wide (it was 8 px narrower than its text).

Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait) and never clears anybody else's.

    python3 tools/games-audit-18dec-in-chrome.test.py
"""
import json, os, sys, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
ran = bad = 0


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:400]))
    if not cond: bad += 1


def click(r, sid, i): r.ask(sid, 'setTimeout(function(){ document.getElementById(%s).click(); }, 0); true' % json.dumps(i))


HOST_N = '(function(){var m=/(\\d+)/.exec((document.getElementById("liveCount")||{}).textContent||"");return m?+m[1]:0;})()'
ERRT = '((document.getElementById("hostErrText")||{}).textContent||"")+" | "+JSON.stringify(window.__errs)'
ASK_UP = '!!document.getElementById("vpAsk") && /Leave the game for all games\\?/.test(document.getElementById("vpAsk").innerText)'
IN_GAME = '!document.getElementById("bingoView").classList.contains("hidden") && !document.getElementById("liveBlock").classList.contains("hidden")'
MENU_UP = '!document.getElementById("gameSelect").classList.contains("hidden") && document.getElementById("bingoView").classList.contains("hidden")'
BACK_FIT = ('(function(){ var b=document.getElementById("gamesBack"); var r=b.getBoundingClientRect(); var g=document.createRange(); g.selectNodeContents(b);'
            ' var t=g.getBoundingClientRect(); return JSON.stringify({ box:Math.round(r.width), text:Math.round(t.width), left:Math.round(r.left), tl:Math.round(t.left), tr:Math.round(t.right), br:Math.round(r.right), sw:document.documentElement.scrollWidth, iw:innerWidth }); })()')


def size(r, sid, w, h):
    r.B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 2, 'mobile': True}, session=sid)
    time.sleep(0.6)


def call_one(r, host):
    before = r.ask(host, HOST_N) or 0
    for _ in range(8):
        click(r, host, 'nextBtn')
        if r.until(host, HOST_N + '>%d' % before, 2) is True: break
    return r.ask(host, HOST_N) or 0


def play():
    print('\nTHE BINGO CONSOLE MID-GAME (a real night)')
    sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
    import rig as RIG
    r = RIG.Rig()
    try:
        tid, host = r.open('/app/?sting=0', width=390, height=844)
        ok('CONTROL: the console loads, signed in, on the games menu',
           r.until(host, '!!document.querySelector(\'[data-game="bingo"]\') && document.querySelector(\'[data-game="bingo"]\').offsetParent!==null', 40) is True)
        r.ask(host, 'document.querySelector(\'[data-game="bingo"]\').click(); true')
        r.until(host, '!document.getElementById("setupBlock").classList.contains("hidden")', 20)
        time.sleep(1.5)
        r.ask(host, ('var $=function(i){return document.getElementById(i)};$("prizeInput").value="Meat tray";'
                     '$("paidSel").value="";$("paidSel").dispatchEvent(new Event("change"));$("cardsSel").value="1";true'))
        opened = False
        for _ in range(2):
            click(r, host, 'startBtn'); time.sleep(1.2)
            if r.ask(host, '!!document.getElementById("vpTakeover")') is True:
                r.ask(host, 'document.getElementById("vpTakeoverGo").click(); true'); time.sleep(1.5)
            if r.until(host, 'document.getElementById("startBtn").textContent==="Start calling numbers"', 8) is True:
                opened = True; break
        ok('CONTROL: the lobby opens', opened, r.ask(host, ERRT))
        ptid, ph = r.open('/play?room=' + r.W.info['code'] + '&sting=0', width=390, height=844)
        r.phone_ready(ph)
        r.ask(ph, 'document.getElementById("nameIn").value="Ann"; document.getElementById("joinBtn").click(); true')
        ok('CONTROL: the phone joins', r.until(ph, '!document.getElementById("vWait").classList.contains("hidden")', 25) is True)
        time.sleep(1)
        for _ in range(3):
            click(r, host, 'startBtn')
            if r.until(host, '!document.getElementById("liveBlock").classList.contains("hidden")', 15) is True: break
        ok('CONTROL: the game is on', r.until(ph, '!document.getElementById("vCard").classList.contains("hidden")', 60) is True, r.ask(host, ERRT))
        call_one(r, host); call_one(r, host)
        n0 = r.ask(host, HOST_N) or 0
        ok('CONTROL: two balls are called', n0 >= 2, n0)
        r.ask(host, 'window.__vpNoReload=1; true')

        # F4: the way back is as wide as its words
        for (w, h) in ((320, 568), (360, 640), (390, 844)):
            size(r, host, w, h)
            m = r.json(host, BACK_FIT, {})
            ok('%d wide: "All games" sits inside its button (text %s px, button %s px) and nothing runs off the side' % (w, m.get('text'), m.get('box')),
               m.get('text', 999) <= m.get('box', 0) and m.get('tl', -1) >= m.get('left', 0) and m.get('tr', 999) <= m.get('br', 0) and m.get('sw', 999) <= m.get('iw', 0), m)
        size(r, host, 390, 844)

        # F1: All games asks while the game runs
        click(r, host, 'gamesBack')
        ok('"All games" mid-game asks "Leave the game for all games?" on the page', r.until(host, ASK_UP, 6) is True,
           r.ask(host, 'document.body.innerText.slice(0,200)'))
        ok('the question names End game as the way to finish, with Leave and Stay',
           r.ask(host, '(function(){ var a=document.getElementById("vpAsk"); var t=a?a.innerText:""; return /To finish it, use End game\\./.test(t) && /Leave/.test(t) && /Stay/.test(t); })()') is True)
        r.ask(host, '(function(){ var b=[].filter.call(document.querySelectorAll("#vpAsk button"), function(x){ return x.textContent.trim()==="Stay"; })[0]; if(b) b.click(); return !!b; })()')
        ok('Stay: the question goes and the game stays on screen', r.until(host, '!document.getElementById("vpAsk") && ' + IN_GAME, 6) is True)
        click(r, host, 'gamesBack')
        r.until(host, ASK_UP, 6)
        r.ask(host, '(function(){ var b=[].filter.call(document.querySelectorAll("#vpAsk button"), function(x){ return x.textContent.trim()==="Leave"; })[0]; if(b) b.click(); return !!b; })()')
        ok('Leave: the games menu', r.until(host, MENU_UP, 6) is True)
        ok('the games menu\'s Bingo tile says "Game on, tap to go back"',
           r.ask(host, '(function(){ var t=document.querySelector(\'#gamePicker .pk[data-game="bingo"]\'); var g=t&&t.querySelector(".livetag"); return !!g && g.textContent==="Game on, tap to go back" && !!g.offsetParent; })()') is True)
        r.ask(host, 'document.querySelector(\'#gamePicker .pk[data-game="trivia"]\').click(); true')
        ok('tapping Trivia while the bingo game runs asks "Leave the game for trivia?"',
           r.until(host, '!!document.getElementById("vpAsk") && /Leave the game for trivia\\?/.test(document.getElementById("vpAsk").innerText)', 6) is True)
        r.ask(host, '(function(){ var b=[].filter.call(document.querySelectorAll("#vpAsk button"), function(x){ return x.textContent.trim()==="Stay"; })[0]; if(b) b.click(); return !!b; })()')
        ok('Stay: still on this page, on the games menu', r.until(host, '!document.getElementById("vpAsk") && ' + MENU_UP + ' && window.__vpNoReload===1', 6) is True)
        r.ask(host, 'document.querySelector(\'#gamePicker .pk[data-game="bingo"]\').click(); true')
        ok('a tap on Bingo brings the same game back (the same called count, Next number there)',
           r.until(host, IN_GAME, 8) is True and (r.ask(host, HOST_N) or 0) == n0 and r.ask(host, '!!document.getElementById("nextBtn") && document.getElementById("nextBtn").offsetParent!==null') is True,
           [r.ask(host, HOST_N), n0])
        n1 = call_one(r, host)
        ok('and it carries on: Next number calls the next ball', n1 == n0 + 1, [n1, n0])

        # review r1: Account in the header asks too
        r.ask(host, 'document.getElementById("billingLink").click(); true')
        ok('Account mid-game asks "Leave the game for your account?" and does not leave',
           r.until(host, '!!document.getElementById("vpAsk") && /Leave the game for your account\\?/.test(document.getElementById("vpAsk").innerText)', 6) is True and r.ask(host, 'window.__vpNoReload===1 && /\\/app\\/?(\\?|$)/.test(location.pathname+location.search)') is True,
           r.ask(host, 'location.href'))
        r.ask(host, '(function(){ var b=[].filter.call(document.querySelectorAll("#vpAsk button"), function(x){ return x.textContent.trim()==="Stay"; })[0]; if(b) b.click(); return !!b; })()')
        ok('Stay: the game stays on screen', r.until(host, '!document.getElementById("vpAsk") && ' + IN_GAME, 6) is True)

        # S2: Change setup mid-game
        # On bingo the setup panel (#bingoAdv, with Change setup) is hidden while a game runs, so the guard is the second
        # lock: the button is pressed by script, as a host would press it on a console that shows it mid-game.
        ok('CONTROL: the Change setup button exists on the bingo console', r.until(host, '!!document.getElementById("vpChange_bingo")', 10) is True)
        click(r, host, 'vpChange_bingo'); time.sleep(1.2)
        line = r.ask(host, '(function(){ var b=document.getElementById("vpChange_bingo"); var p=b && b.parentNode.querySelector("[role=status]"); return p ? p.textContent : ""; })()') or ''
        ok('Change setup mid-game opens nothing and says why: End game first', r.ask(host, '!document.getElementById("vpGs")') is True and 'End game' in line and 'restarts this page' in line, line)
        ok('the page was not reloaded and the game is still on', r.ask(host, 'window.__vpNoReload===1') is True and r.ask(host, IN_GAME) is True and (r.ask(host, HOST_N) or 0) == n1)
        ok('no script errors on the console', r.ask(host, 'window.__errs.length') == 0, r.ask(host, 'JSON.stringify(window.__errs)'))
        r.close_tab(ptid); r.close_tab(tid)
    finally:
        r.close()


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('games-audit-18dec-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    try:
        play()
    except Exception:
        import traceback; traceback.print_exc()
        global bad; bad += 1
    print('')
    print(('%d FAILED, %d run' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
