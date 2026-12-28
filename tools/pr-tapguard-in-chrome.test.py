#!/usr/bin/env python3
"""PUNTERS RECKON: ONE TAP, ONE STEP, PLAYED WITH REAL TOUCHES IN CHROME (touch run 2, 28 Dec 2026, Jobs row 890, INBOX 1433;
venue-enrich/builds/touch-run-2-28dec.md item 11, pr-tapguard-28dec-plan.md).

The Punters Reckon round lives inside the trivia host console (opened with ?pr=1). Its buttons change under the finger, like
trivia's: Start Punters Reckon becomes First board, End this board now becomes Next board, Next board becomes End this board
now. A double tap (90 or 220 ms) therefore pressed both. This suite replays the touch run's faults on the browser rig
(tools/browser-rig/rig.py) with real CDP touch events at 390x844 and 820x1180. A board step is a broadcast, not a Worker call,
so the step is read as (round, board up) on the console, and the Worker calls (/session, /host/pr/boards) are counted.

  a. Start Punters Reckon, double tap: ONE /host/pr/boards, ready (round 0, no board up): the First board button waits
  b. First board, double tap: board 1 up and STILL up (the second tap did not land on End this board now)
  c. End this board now, double tap: the board is over and NO new board went up (round stays 1)
  d. Next board, double tap: board 2 up and still up
  e. a deliberate tap 700 ms after a double tap still works (End this board now, then Next board 700 ms later: board 3 up)
  f. the timer ends the board as the host taps (the End button turns into Next board under the finger): the tap is swallowed
  g. Finish Punters Reckon: a tap does nothing, a 1.9 s hold ends the night (the touch run's FAIL), a hold cancelled by sliding off does not
  h. the hold button is exempt: a hold is never swallowed by the guard (it takes the guard's 600 ms from a tap just before)

Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait). PNG screenshots go to $VP_SHOTS when it is set.

    VP_WAIT_LOCK=1800 VP_SUITE_TIMEOUT=1500 python3 tools/pr-tapguard-in-chrome.test.py
"""
import importlib.util, json, os, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
_spec = importlib.util.spec_from_file_location('hd', os.path.join(ROOT, 'tools', 'host-double-tap-in-chrome.test.py'))
hd = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(hd)   # Tab, PROBE, the seed: the same rig helpers
SIZES = hd.SIZES
ran = bad = 0
R = None


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:500]))
    sys.stdout.flush()
    if not cond: bad += 1


ST = ('(function(){ var x=(document.getElementById("runBody")||{innerText:""}).innerText.replace(/\\s+/g," "); var m=/round (\\d+)/.exec(x)||/(\\d+) played/.exec(x);'
      ' return [m?parseInt(m[1],10):0, /left/.test(x)]; })()')   # [round, a board is up]
PINK = '#runBody .btn.pink'
FIN = '#runBody .vp-press'
SEEN = '(function(){ var b=document.querySelector("%s"); return b ? b.textContent.trim() : ""; })()'


def posts(t, m): return [p for p in (t.json('window.__posts', []) or [])[m:] if p in ('/session', '/host/pr/boards', '/host/game', '/host/question', '/host/reveal')]


def pr(tag, w, h, gap):
    W = R.W
    t = hd.Tab('/app/trivia/host.html?venue=%s&sting=0&pr=1' % W.info['venue'], w, h)
    ok('%s/%d: CONTROL the console loads with ?pr=1 and the Punters Reckon switch is there' % (tag, gap),
       t.until('document.readyState==="complete" && !!document.getElementById("startBtn") && !document.getElementById("prField").classList.contains("hidden")', 60) is True, t.js('document.body.innerText.slice(0,200)'))
    time.sleep(3)
    t.js('(function(){ var b=document.querySelector(\'#cfgRoundType button[data-v="pr"]\'); if(b) b.click(); return true; })()'); time.sleep(0.6)
    t.taps('#startBtn', 1, 0)
    ok('%s/%d: CONTROL one tap opens the lobby (the button now reads Start Punters Reckon)' % (tag, gap),
       t.until('document.getElementById("startBtn").textContent==="Start Punters Reckon"', 25) is True, t.js('document.getElementById("startBtn").textContent'))
    time.sleep(1)
    # a. Start Punters Reckon
    m = t.mark(); t.taps('#startBtn', 2, gap); time.sleep(3.5)
    s = t.json(ST, [0, False]); p = posts(t, m); lab = t.js(SEEN % PINK)
    ok('%s/%d a. Start Punters Reckon double tap: ONE /host/pr/boards, ready with a First board button, no board up' % (tag, gap),
       s == [0, False] and p.count('/host/pr/boards') == 1 and lab == 'First board', [s, p, lab])
    t.png('pr-%s-%d-a-start' % (tag, gap))
    time.sleep(0.8)
    # b. First board
    t.taps(PINK, 2, gap); time.sleep(2.5)
    s = t.json(ST, [0, False]); lab = t.js(SEEN % PINK)
    ok('%s/%d b. First board double tap: board 1 is up and stays up (the second tap did not land on End this board now)' % (tag, gap),
       s == [1, True] and lab == 'End this board now', [s, lab])
    t.png('pr-%s-%d-b-first' % (tag, gap))
    time.sleep(0.8)
    # c. End this board now
    t.taps(PINK, 2, gap); time.sleep(2.5)
    s = t.json(ST, [0, False]); lab = t.js(SEEN % PINK)
    ok('%s/%d c. End this board now double tap: the board is over and no new one went up (round 1, Next board waits)' % (tag, gap),
       s == [1, False] and lab == 'Next board', [s, lab])
    t.png('pr-%s-%d-c-end' % (tag, gap))
    time.sleep(0.8)
    # d. Next board
    t.taps(PINK, 2, gap); time.sleep(2.5)
    s = t.json(ST, [0, False]); lab = t.js(SEEN % PINK)
    ok('%s/%d d. Next board double tap: board 2 is up and stays up' % (tag, gap), s == [2, True] and lab == 'End this board now', [s, lab])
    t.png('pr-%s-%d-d-next' % (tag, gap))
    # e. a deliberate tap 700 ms after a double tap still works
    time.sleep(0.7); t.taps(PINK, 1, 0); time.sleep(0.7); t.taps(PINK, 1, 0); time.sleep(2)
    s = t.json(ST, [0, False]); lab = t.js(SEEN % PINK)
    ok('%s/%d e. End this board now, then Next board 700 ms later: both land (board 3 is up)' % (tag, gap), s == [3, True] and lab == 'End this board now', [s, lab])
    t.png('pr-%s-%d-e-slow-pair' % (tag, gap))
    if gap == 90:
        # f. the clock ends the board as the host taps
        t.js('window.__swapAt=0; window.__clickAt=0; window.__clickOn=""; (function(){ var rb=document.getElementById("runBody");'
             ' new MutationObserver(function(){ if(!window.__swapAt && /Next board/.test(rb.textContent)) window.__swapAt=performance.now(); }).observe(rb,{childList:true,subtree:true,characterData:true});'
             ' window.addEventListener("click", function(e){ if(window.__swapAt && !window.__clickAt){ window.__clickAt=performance.now(); var b=e.target && e.target.closest && e.target.closest("button"); window.__clickOn=b ? b.textContent.trim() : ""; } }, true); })(); true')
        t.js('(function(){ var e=document.getElementById("runBody"); return true; })()')
        c = t.centre(PINK)
        t.js('(function(){ if(window.__prEndNow) return true; return true; })()')
        # end it from the page (as the clock does), then tap the spot 150 ms later
        time.sleep(1.5)
        t.js('document.querySelector("%s").click(); true' % PINK)   # a script click is exempt: this is the clock's end
        time.sleep(0.15)
        if c: t.tap_xy(c[0], c[1], 40)
        time.sleep(2)
        s = t.json(ST, [0, False]); lab = t.js(SEEN % PINK)
        ok('%s/%d f. the board ends as the host taps: the tap that lands on the new Next board button is swallowed (no board 4)' % (tag, gap),
           s == [3, False] and lab == 'Next board', [s, lab])
    ok('%s/%d: no script errors on the console' % (tag, gap), t.json('window.__errs', []) == [], t.js('JSON.stringify(window.__errs)'))
    return t


def finish(tag, w, h):
    """Finish Punters Reckon is a press-and-hold button (vp-presshold.js). Ready state (no board up)."""
    W = R.W
    t = hd.Tab('/app/trivia/host.html?venue=%s&sting=0&pr=1' % W.info['venue'], w, h)
    ok('%s fin: CONTROL the console loads' % tag, t.until('document.readyState==="complete" && !!document.getElementById("startBtn")', 60) is True)
    time.sleep(3)
    t.js('(function(){ var b=document.querySelector(\'#cfgRoundType button[data-v="pr"]\'); if(b) b.click(); return true; })()'); time.sleep(0.6)
    t.taps('#startBtn', 1, 0); t.until('document.getElementById("startBtn").textContent==="Start Punters Reckon"', 25); time.sleep(1)
    t.taps('#startBtn', 1, 0)
    ok('%s fin: CONTROL ready, Finish Punters Reckon is on screen' % tag, t.until('!!document.querySelector("%s")' % FIN, 25) is True, t.js('document.body.innerText.slice(0,200)'))
    time.sleep(1)
    def hold(secs, drag=0):
        c = t.centre(FIN); time.sleep(0.15); c = t.centre(FIN) or c
        t.touch('touchStart', c[0], c[1])
        if drag:
            for i in range(1, 7):
                time.sleep(secs / 6.0); t.touch('touchMove', c[0], c[1] + drag * i / 6.0)
        else:
            time.sleep(secs)
        t.touch('touchEnd')
    # "still running" = the live block is on screen. The console does not clear #runBody when a night ends (it hides the live block
    # and shows setup), so the old button still exists in the page after a hold has ended the night: the touch run's FAIL read that.
    here = lambda: t.js('!!document.querySelector("%s") && !document.getElementById("liveBlock").classList.contains("hidden")' % FIN)
    t.taps(FIN, 1, 0); time.sleep(0.8)
    ok('%s g. a tap on Finish Punters Reckon ends nothing' % tag, here() is True)
    time.sleep(0.8); hold(0.6); time.sleep(0.6)
    ok('%s g. a 0.6 s hold, then lift, ends nothing' % tag, here() is True)
    time.sleep(0.8); hold(0.5, drag=200); time.sleep(0.6)
    ok('%s g. a hold slid 200 px off the button ends nothing' % tag, here() is True)
    time.sleep(0.8); hold(1.9); time.sleep(2.5)
    ok('%s g. a 1.9 s hold ends the night: the live block is hidden and the setup block is back (the touch run read a stale #runBody)' % tag,
       here() is False and t.js('document.getElementById("setupBlock").classList.contains("hidden")') is False, t.js('document.getElementById("runBody").innerText.slice(0,100)'))
    t.png('pr-%s-g-finish-hold' % tag)
    R.close_tab(t.tid)


def play():
    global R
    import rig
    for tag, w, h in SIZES:
        for gap in (90, 220):
            R = rig.Rig(host_pages=('/app/trivia/host.html',)); hd.R = R
            try:
                hd.seed()
                t = pr(tag, w, h, gap)
                R.close_tab(t.tid)
                if gap == 90:
                    finish(tag, w, h)
            finally:
                R.close(); R = None


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('pr-tapguard-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    if hd.SHOTS: os.makedirs(hd.SHOTS, exist_ok=True)
    try:
        play()
    except Exception as e:
        import traceback; traceback.print_exc()
        ok('the suite ran to the end', False, repr(e))
    finally:
        if R: R.close()
    print('')
    print(('%d FAILED, %d run' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
