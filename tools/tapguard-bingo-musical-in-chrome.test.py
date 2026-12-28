#!/usr/bin/env python3
"""ONE TAP, ONE STEP ON THE BINGO AND MUSICAL BINGO CONSOLES, PLAYED WITH REAL TOUCHES IN CHROME (28 Dec 2026, INBOX 1417;
venue-enrich/builds/tapguard-bingo-musical-28dec-plan.md). The trivia console has had /app/vp-tapguard.js since 27 Dec
(tools/host-double-tap-in-chrome.test.py); this is the same guard on the other two consoles.

The logic is held by tools/test-tapguard-bingo-musical.js (jsc). This suite REPLAYS double taps on the browser rig
(tools/browser-rig/rig.py: the real game Worker in jsc, a stand-in database, realtime between windows), with real CDP touch
events (Input.dispatchTouchEvent, touch emulation on, a mobile viewport), at 390x844 and 820x1180:

  bingo console, a real-balls night (the operator taps each number):
    a. Open lobby, two taps 90 ms apart: the lobby opens and the game does not start (regression: _startBusy held it before)
    b. Winner!, then Confirm win, two taps 90 ms apart: the win is confirmed ONCE and the host's choice (Keep playing for ... /
       Finish this game) is still waiting: the second tap does NOT pick "Keep playing for Two lines" (it takes Confirm win's
       place). CONTROL: the second tap really lands on a what-next button
    c. a deliberate tap 700 ms later on Keep playing for Two lines goes through (the pattern moves on to Two lines)
    d. two numbers on the grid tapped 250 ms apart are BOTH called (a caller calls fast: the grid FOLLOWS the guard, never starts a window)
  bingo console, a drawn night:
    e. Next number, two taps 90 ms apart: ONE ball (regression: the 5 s hold, not this guard)
  musical console (two claims are spoken on the console's own channel as phones do; /host/claim/resolve is answered by a
  stand-in in the page because the rig's claims are not real Worker claims; it is counted):
    f. Open lobby, two taps 90 ms apart: ONE /session and no /host/game (the cards are not dealt to an empty room)
    g. Play song, two taps 90 ms apart: ONE /host/play (regression: the 20 s hold)
    h. two claims in (Ann, Ben). "Not this one" on Ann, two taps 90 ms apart: ONE /host/claim/resolve, and Ben's claim is
       still there
    i. Confirm winner on Ben, two taps 90 ms apart: ONE /host/claim/resolve, no /host/game/pattern, the carry-on box is open
       waiting for the host
    j. a deliberate tap 700 ms later on the carry-on box's first pattern goes through (one /host/game/pattern)
    o. End game armed, Settings tapped twice, End game again inside 15 s: the game is still on (touch run 2 item 6)
  touch run 2 (28 Dec 2026, venue-enrich/builds/touch-run-2-28dec.md items 1, 2, 3, 7):
    k. real balls: Undo last, two taps 90 ms apart: ONE number taken back
    l. real balls: Winner!, then Not a win, two taps 90 ms apart (the grid slides up under the finger): no number called
    m. drawn night: "<- All games", then Stay, two taps 90 ms apart: the second tap lands on Next number and no ball is called
    n. drawn night, phone: the claim-waiting label "Tap again to end without checking" fits its End game button
  review 28 Dec 2026 (venue-enrich/builds/review-tapguard-bingo-musical-28dec.md):
    q. MUST 1: real balls, the FIRST number of the game, a real touch seconds after Start: it is called (the draw id lands from
       the network after the start tap's repaint; the guard dated that change to the tap and swallowed it)
    p. SHOULD 1: drawn night, a claim waiting, End game double tap 90 ms: the night is NOT ended and the claim is still there;
       a deliberate tap on End game after 0.6 s ends it
    r. SHOULD 2: real balls, Undo, then a number tapped 400 ms later: Undo took one back AND the number is called
    S3, a deliberate tap after 600 ms goes through, one real touch each, no retry loop: Start calling numbers after the Open
       lobby double tap (bingo) and Start game (musical); Undo after the Undo double tap; a number after Not a win; Next number
       after Stay; the first Next number of a drawn night; Ben's Confirm after the "Not this one" double tap; End game (p)

Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait) and never clears anybody else's. PNG screenshots go to
$VP_SHOTS when it is set.

    VP_WAIT_LOCK=1800 VP_SUITE_TIMEOUT=1500 python3 tools/tapguard-bingo-musical-in-chrome.test.py
"""
import base64, json, os, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
SHOTS = os.environ.get('VP_SHOTS', '')
SIZES = (('phone', 390, 844), ('ipad', 820, 1180))
ACTIONS = ('/session', '/host/game', '/host/play', '/host/claim/resolve', '/host/game/pattern', '/host/game/end')
ran = bad = 0
R = None


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:500]))
    sys.stdout.flush()
    if not cond: bad += 1


# Every fetch the console makes; the realtime channels it opens (so the test can speak on them as a phone does); and a
# stand-in answer for /host/claim/resolve (the rig's claims are spoken on the channel, so the Worker has no such claim).
PROBE = r'''(function(){ window.__posts=[]; var F=window.fetch; window.fetch=function(u,o){ var p="";
  try{ p=String(u).replace(/^https?:\/\/[^\/]+/,"").replace(/^\/__worker/,"").split("?")[0]; window.__posts.push(p); }catch(e){}
  if(/\/host\/claim\/resolve$/.test(p)) return Promise.resolve(new Response('{"ok":true}', { status:200, headers:{ "Content-Type":"application/json" } }));
  return F.apply(this,arguments); };
  window.__errs=[]; window.addEventListener("error", function(e){ window.__errs.push(String(e.message||e)); });
  var B=window.BroadcastChannel; if(B){ window.__bcNames=[]; var W=function(n){ window.__bcNames.push(String(n)); return new B(n); }; W.prototype=B.prototype; window.BroadcastChannel=W; } })();'''


class Tab(object):
    def __init__(self, path, w, h):
        self.w, self.h = w, h
        self.tid, self.sid = R.open(path, before=PROBE, width=w, height=h)
        R.B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 2, 'mobile': True}, session=self.sid)
        R.B.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5}, session=self.sid)
        R.B.call('Page.navigate', {'url': R.base + path}, session=self.sid)   # again, now with touch on

    def js(self, e, wait=8): return R.ask(self.sid, e, wait)
    def json(self, e, default=None): return R.json(self.sid, e, default)
    def until(self, e, s=20): return R.until(self.sid, e, s)

    def centre(self, sel):
        """[x, y, w, h, what is really at the centre ('' = the element)] with the element scrolled into the middle, or None."""
        return self.json('(function(s){ var e=document.querySelector(s); if(!e) return null; var r=e.getBoundingClientRect(); if(!r.width||!r.height) return null;'
                         ' if(r.top<70 || r.bottom>innerHeight-120){ e.scrollIntoView({block:"center",behavior:"instant"}); r=e.getBoundingClientRect(); }'
                         ' var x=r.left+r.width/2, y=r.top+r.height/2, h=document.elementFromPoint(x,y);'
                         ' return [x, y, r.width, r.height, (h && (h===e || e.contains(h))) ? "" : (h ? h.tagName+"#"+h.id+"."+String(h.className).slice(0,30) : "nothing")]; })(%s)' % json.dumps(sel))

    def touch(self, kind, x=0, y=0):
        R.B.call('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [] if kind == 'touchEnd' else [{'x': x, 'y': y, 'id': 1}]}, session=self.sid)

    def tap_xy(self, x, y, down_ms=50):
        self.touch('touchStart', x, y); time.sleep(down_ms / 1000.0); self.touch('touchEnd')

    def taps(self, sel, n, gap_ms, down_ms=50):
        """n real taps on ONE spot (the centre of sel when the first lands), the finger never moving."""
        c = self.centre(sel)
        if not c: return None
        time.sleep(0.15); c = self.centre(sel) or c
        for i in range(n):
            self.tap_xy(c[0], c[1], down_ms)
            if i < n - 1: time.sleep(gap_ms / 1000.0)
        return c

    def mark(self): return len(self.json('window.__posts', []) or [])
    def acts(self, m): return [p for p in (self.json('window.__posts', []) or [])[m:] if p in ACTIONS]

    def png(self, name):
        if not SHOTS: return
        try:
            d = R.B.call('Page.captureScreenshot', {'format': 'png'}, session=self.sid)
            open(os.path.join(SHOTS, name + '.png'), 'wb').write(base64.b64decode(d['data']))
        except Exception:
            pass


# Which button the second tap of a double tap lands on: every click on the page, in order, the button's words
CLICKS = ('(function(){ if(window.__clicks){ window.__clicks=[]; return true; } window.__clicks=[]; window.addEventListener("click", function(e){ var b=e.target && e.target.closest && e.target.closest("button");'
          ' window.__clicks.push(b ? (b.id || b.getAttribute("data-next") || b.getAttribute("data-act") || b.getAttribute("data-carrypat") || b.textContent.trim().slice(0,30)) : "-"); }, true); return true; })()')
SAVED = ('(function(){for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);'
         'if(k.indexOf("vpHostGame-")===0){try{return JSON.parse(localStorage.getItem(k));}catch(e){}}}return {};})()')
VISIBLE = ('(function(id){var e=document.getElementById(id);if(!e)return false;var s=getComputedStyle(e),b=e.getBoundingClientRect();'
           'return !e.classList.contains("hidden")&&s.display!=="none"&&s.visibility!=="hidden"&&b.width>0&&b.height>0;})')
def vis(i): return VISIBLE + '(%s)' % json.dumps(i)
LIVE = '!document.getElementById("liveBlock").classList.contains("hidden")'
HOST_N = '(function(){var m=/(\\d+)/.exec((document.getElementById("liveCount")||{}).textContent||"");return m?+m[1]:0;})()'


def bingo_console(tag, w, h):
    t = Tab('/app/?sting=0', w, h)
    ok('%s bingo: CONTROL the console loads, signed in, on the games menu' % tag,
       t.until('!!document.querySelector(\'[data-game="bingo"]\') && document.querySelector(\'[data-game="bingo"]\').offsetParent!==null', 40) is True)
    t.js('document.querySelector(\'[data-game="bingo"]\').click(); true')
    t.until('!document.getElementById("setupBlock").classList.contains("hidden")', 20)
    time.sleep(1.5)
    return t


def takeover(t):
    for _ in range(3):
        if t.js('!!document.getElementById("vpTakeover") && !!document.getElementById("vpTakeoverGo")') is True:
            t.js('document.getElementById("vpTakeoverGo").click(); true'); time.sleep(1.5)


def bingo_caller(tag, w, h):
    t = bingo_console(tag, w, h)
    t.js(('var $=function(i){return document.getElementById(i)};$("callerChk").checked=true;$("callerChk").dispatchEvent(new Event("change"));'
          '$("patternSel").value="one";$("patternSel").dispatchEvent(new Event("change"));$("prizeInput").value="Meat tray";'
          '$("paidSel").value="";$("paidSel").dispatchEvent(new Event("change"));true'))
    time.sleep(0.8)
    # a. Open lobby
    lab0 = t.js('document.getElementById("startBtn").textContent')
    t.taps('#startBtn', 2, 90); time.sleep(1.5); takeover(t); time.sleep(1)
    lab = t.js('document.getElementById("startBtn").textContent'); live = t.js(LIVE)
    ok('%s bingo a. Open lobby ("%s") double tap: the lobby opens and the game does not start' % (tag, lab0), live is False and lab != lab0, [lab0, lab, live])
    t.png('tgb-%s-a-open-lobby' % tag)
    # start the night with ONE real tap (S3: no retry loop), then call the FIRST number with a real touch (q, MUST 1)
    time.sleep(0.8); t.taps('#startBtn', 1, 0); time.sleep(1.5); takeover(t)
    ok('%s bingo a2. Start calling numbers, one real tap after the Open lobby double tap: the real-balls grid is up' % tag,
       t.until(vis('callerGrid'), 8) is True, t.js('document.getElementById("startBtn").textContent'))
    time.sleep(3)   # the draw id has long landed: nothing in the guarded areas repaints when it does
    t.taps('#callerGrid [data-n="5"]', 1, 0); time.sleep(1.2)
    dr = t.json('(%s).draw||[]' % SAVED, []) or []
    ok('%s bingo q. the FIRST number of the game, a real touch 3 s after Start, is called (review 28 Dec MUST 1)' % tag, dr == [5], dr)
    for n in (17, 42, 61, 88):
        t.js('document.querySelector(\'#callerGrid [data-n="%d"]\').click(); true' % n); time.sleep(0.35)
    time.sleep(1)
    # d. two numbers 250 ms apart, real touches: both called
    n0 = len(t.json('(%s).draw||[]' % SAVED, []) or [])
    a = t.centre('#callerGrid [data-n="23"]'); b = t.centre('#callerGrid [data-n="24"]')
    if a and b:
        t.tap_xy(a[0], a[1], 40); time.sleep(0.25); t.tap_xy(b[0], b[1], 40)
    time.sleep(1.2)
    dr = t.json('(%s).draw||[]' % SAVED, []) or []
    ok('%s bingo d. two numbers tapped 250 ms apart on the grid are both called (a tap on the grid never holds the next one back)' % tag, len(dr) == n0 + 2 and dr[-2:] == [23, 24], [n0, dr])
    # k. Undo last, double tap (touch run 2, item 2)
    time.sleep(0.8)
    n0 = len(t.json('(%s).draw||[]' % SAVED, []) or [])
    t.taps('#callerUndoBtn', 2, 90); time.sleep(1.5)
    n1 = len(t.json('(%s).draw||[]' % SAVED, []) or [])
    ok('%s bingo k. Undo last double tap (90 ms): ONE number taken back (%d -> %d)' % (tag, n0, n1), n1 == n0 - 1, [n0, n1])
    time.sleep(0.8)
    t.taps('#callerUndoBtn', 1, 0); time.sleep(1.2)
    n2 = len(t.json('(%s).draw||[]' % SAVED, []) or [])
    ok('%s bingo k2. a deliberate Undo 0.8 s after the double tap takes back the next (%d -> %d)' % (tag, n1, n2), n2 == n1 - 1, [n1, n2])
    # r. Undo, then the right number 400 ms later (SHOULD 2)
    time.sleep(0.8)
    dr0 = t.json('(%s).draw||[]' % SAVED, []) or []
    u = t.centre('#callerUndoBtn'); x = t.centre('#callerGrid [data-n="33"]')
    if u and x:
        time.sleep(0.15); u = t.centre('#callerUndoBtn') or u
        t.tap_xy(u[0], u[1], 40); time.sleep(0.4); x = t.centre('#callerGrid [data-n="33"]') or x; t.tap_xy(x[0], x[1], 40)
    time.sleep(1.2)
    dr1 = t.json('(%s).draw||[]' % SAVED, []) or []
    ok('%s bingo r. Undo, then 33 tapped 400 ms later: Undo took one back AND 33 is called (review 28 Dec SHOULD 2)' % tag,
       len(dr0) >= 1 and dr1 == dr0[:-1] + [33], [dr0, dr1])
    # l. Winner!, then Not a win double tap: the grid slides up under the finger (touch run 2, item 3)
    time.sleep(0.8)
    t.taps('#callerWinBtn', 1, 0); time.sleep(1.0)
    time.sleep(0.8)
    t.js(CLICKS)
    n0 = len(t.json('(%s).draw||[]' % SAVED, []) or [])
    t.taps('#callerNotWinBtn', 2, 90); time.sleep(1.5)
    n1 = len(t.json('(%s).draw||[]' % SAVED, []) or []); cw = t.json('(%s).callerWin||null' % SAVED); clicks = t.json('window.__clicks', [])
    ok('%s bingo: CONTROL the second tap of the Not a win double tap lands on a number of the grid' % tag,
       isinstance(clicks, list) and len(clicks) == 2 and clicks[0] == 'callerNotWinBtn' and str(clicks[1]).isdigit(), clicks)
    ok('%s bingo l. Not a win double tap: the win panel closes and NO number is called (%d -> %d)' % (tag, n0, n1), cw is None and n1 == n0, [cw, n0, n1, clicks])
    t.png('tgb-%s-l-not-a-win' % tag)
    time.sleep(0.8)
    t.taps('#callerGrid [data-n="34"]', 1, 0); time.sleep(1.2)
    dr = t.json('(%s).draw||[]' % SAVED, []) or []
    ok('%s bingo l2. a number tapped once the 600 ms after Not a win are over is called' % tag, dr[-1:] == [34] and len(dr) == n1 + 1, [n1, dr])
    # b. Winner!, then Confirm win double tap
    time.sleep(0.8)
    t.taps('#callerWinBtn', 1, 0); time.sleep(1.0)
    ok('%s bingo: CONTROL Winner! puts up Confirm win' % tag, t.js(vis('callerConfirmBtn')) is True and (t.json('(%s).callerWin||{}' % SAVED, {}) or {}).get('step') == 'check',
       t.json('(%s).callerWin' % SAVED))
    time.sleep(0.8)
    t.js(CLICKS)
    c = t.taps('#callerConfirmBtn', 2, 90); time.sleep(1.5)
    cw = t.json('(%s).callerWin||null' % SAVED); pat = t.json('(%s).pattern' % SAVED); clicks = t.json('window.__clicks', [])
    ok('%s bingo: CONTROL the second tap of the double tap lands on a what-next button (it took Confirm win\'s place)' % tag,
       isinstance(clicks, list) and len(clicks) == 2 and clicks[0] == 'callerConfirmBtn' and str(clicks[1]) in ('two', 'full', ''), [clicks, c])
    ok('%s bingo b. Confirm win double tap: the win is confirmed once and the host\'s choice still waits (One line, not moved on to Two lines)' % tag,
       isinstance(cw, dict) and cw.get('step') == 'won' and pat == 'one' and t.js(vis('cwNext')) is True, [cw, pat, clicks])
    t.png('tgb-%s-b-confirm-win' % tag)
    # c. a deliberate tap 700 ms later on Keep playing for Two lines
    time.sleep(0.7)
    t.taps('#cwNextBtns [data-next="two"]', 1, 0); time.sleep(1.2)
    cw = t.json('(%s).callerWin||null' % SAVED); pat = t.json('(%s).pattern' % SAVED)
    ok('%s bingo c. a deliberate tap on Keep playing for Two lines after the double tap goes through (Two lines, back to the game)' % tag, cw is None and pat == 'two', [cw, pat])
    ok('%s bingo: no script errors on the console' % tag, t.json('window.__errs', []) == [], t.js('JSON.stringify(window.__errs)'))
    R.close_tab(t.tid)


def bingo_drawn(tag, w, h):
    t = bingo_console(tag, w, h)
    t.js(('var $=function(i){return document.getElementById(i)};if($("callerChk").checked){$("callerChk").checked=false;$("callerChk").dispatchEvent(new Event("change"));}'
          '$("prizeInput").value="Meat tray";$("paidSel").value="";$("paidSel").dispatchEvent(new Event("change"));$("cardsSel").value="1";'
          '$("allowEarlyChk").checked=true;$("allowEarlyChk").dispatchEvent(new Event("change"));true'))   # early calls: Ann's claim reaches the queue (p)
    time.sleep(0.8)
    t.taps('#startBtn', 1, 0); time.sleep(1.5); takeover(t)
    ok('%s bingo drawn: Open lobby, one real tap: the lobby opens' % tag, t.until('/Start calling/.test(document.getElementById("startBtn").textContent)', 8) is True,
       t.js('document.getElementById("startBtn").textContent'))
    _, ph = R.open('/play?room=' + R.W.info['code'] + '&sting=0', width=390, height=844)
    R.phone_ready(ph)
    R.ask(ph, 'document.getElementById("nameIn").value="Ann"; document.getElementById("joinBtn").click(); true')
    R.until(ph, '!document.getElementById("vWait").classList.contains("hidden")', 25)
    time.sleep(1.8); t.taps('#startBtn', 1, 0)
    ok('%s bingo drawn: Start calling numbers, one real tap: the game is on' % tag, t.until(LIVE, 12) is True, t.js('document.getElementById("startBtn").textContent'))
    ok('%s bingo drawn: CONTROL the game is on' % tag, t.until(LIVE + ' && /^(Start calling|Next number)$/.test(document.getElementById("nextBtn").textContent) && !document.getElementById("nextBtn").disabled', 60) is True,
       t.js('document.getElementById("nextBtn").textContent'))
    time.sleep(3)   # the draw id has long landed
    t.taps('#nextBtn', 1, 0)
    ok('%s bingo drawn: the FIRST Next number, one real tap 3 s after the start, calls a ball (MUST 1)' % tag, t.until(HOST_N + '>=1', 10) is True, t.js(HOST_N))
    t.until('/^Next number$/.test(document.getElementById("nextBtn").textContent) && !document.getElementById("nextBtn").disabled', 15)
    time.sleep(0.8)
    n0 = t.js(HOST_N)
    t.taps('#nextBtn', 2, 90); time.sleep(2.5)
    ok('%s bingo e. Next number double tap: one ball (%s -> %s)' % (tag, n0, t.js(HOST_N)), t.js(HOST_N) == (n0 or 0) + 1, [n0, t.js(HOST_N)])
    t.png('tgb-%s-e-next-number' % tag)
    # m. "<- All games", then Stay double tap: the second tap must not reach Next number underneath (touch run 2, item 1)
    t.until('/^Next number$/.test(document.getElementById("nextBtn").textContent) && !document.getElementById("nextBtn").disabled', 15)
    time.sleep(0.8)
    t.taps('#gamesBack', 1, 0); time.sleep(1.0)
    ok('%s bingo: CONTROL "<- All games" mid-game asks first (Stay / Leave)' % tag, t.js(vis('vpAskCancel')) is True, t.js('document.body.innerText.slice(0,120)'))
    time.sleep(0.8)
    t.js(CLICKS)
    n0 = t.js(HOST_N)
    t.taps('#vpAskCancel', 2, 90); time.sleep(2.5)
    clicks = t.json('window.__clicks', [])
    ok('%s bingo: CONTROL the second tap of the Stay double tap lands on Next number' % tag, isinstance(clicks, list) and len(clicks) == 2 and clicks[1] == 'nextBtn', clicks)
    ok('%s bingo m. Stay double tap: the prompt closes, still on the game, and NO ball is called (%s -> %s)' % (tag, n0, t.js(HOST_N)),
       t.js(HOST_N) == n0 and t.js(vis('vpAskCancel')) is False and t.js(LIVE) is True, [n0, t.js(HOST_N), clicks])
    t.png('tgb-%s-m-stay' % tag)
    time.sleep(0.8)
    n1 = t.js(HOST_N); t.taps('#nextBtn', 1, 0)
    ok('%s bingo m2. a deliberate Next number after the Stay double tap calls one ball' % tag, t.until(HOST_N + '==%d' % ((n1 or 0) + 1), 10) is True, [n1, t.js(HOST_N)])
    # n. the claim-waiting End game label is never cut off on a phone (touch run 2, item 7)
    fit = t.json('(function(){ var b=document.getElementById("endGameBtn"), was=b.textContent; b.textContent="Tap again to end without checking";'
                 ' var r=[b.scrollWidth, b.clientWidth, Math.round(b.getBoundingClientRect().height)]; b.textContent=was; return r; })()')
    ok('%s bingo n. "Tap again to end without checking" fits its button (wraps, nothing cut): %s' % (tag, fit), isinstance(fit, list) and fit[0] <= fit[1] + 1 and fit[2] >= 44, fit)
    # p. a claim waiting, End game double tap (review 28 Dec SHOULD 1), then a deliberate second tap
    R.ask(ph, 'document.getElementById("bingoBtn").click(); true')
    ok('%s bingo: CONTROL Ann\'s BINGO call (early calls allowed) reaches the claim queue' % tag,
       t.until('document.querySelectorAll("#claimQueue .claimcard").length>=1', 25) is True, t.js('document.getElementById("claimQueue").innerText.slice(0,200)'))
    time.sleep(1.5)
    t.taps('#endGameBtn', 2, 90); time.sleep(1.5)
    lab = t.js('document.getElementById("endGameBtn").textContent'); cards = t.js('document.querySelectorAll("#claimQueue .claimcard").length')
    ok('%s bingo p. a claim waiting, End game double tap (90 ms): the night is NOT ended, the claim is still there, the button asks again ("%s")' % (tag, lab),
       t.js(LIVE) is True and (cards or 0) >= 1 and lab == 'Tap again to end without checking', [t.js(LIVE), cards, lab])
    t.png('tgb-%s-p-end-claim' % tag)
    time.sleep(0.6)
    t.taps('#endGameBtn', 1, 0)
    ok('%s bingo p2. a deliberate tap on End game after that ends the night without the check' % tag, t.until('!(' + LIVE + ')', 10) is True, [t.js(LIVE), t.js('document.getElementById("endGameBtn").textContent')])
    ok('%s bingo drawn: no script errors on the console' % tag, t.json('window.__errs', []) == [], t.js('JSON.stringify(window.__errs)'))
    R.close_tab(t.tid)


CELLS = [0 if i == 12 else {'song_id': 'song-%02d' % i, 'title': 'Song %d' % i} for i in range(25)]
CLAIM = r'''(function(cells, id, pid, name, no){
  var names=(window.__bcNames||[]).filter(function(n){return /^fake-rt:vp-/.test(n);}), seen={};
  names.forEach(function(n){ if(seen[n]) return; seen[n]=1; var b=new BroadcastChannel(n);
    b.postMessage({event:"msg", payload:{t:"claim", claim_id:id, pid:pid, name:name, cardNo:no, cells:cells, claimed_at:new Date().toISOString()}});
    setTimeout(function(){ try{ b.close(); }catch(e){} }, 500); });
  return Object.keys(seen).length;
})'''
CARDS = '[].map.call(document.querySelectorAll("#claimQueue .claimcard .cn"), function(e){ return e.textContent.replace(/^\\d+\\. /,""); })'


def musical(tag, w, h):
    t = Tab('/app/musical/host.html', w, h)
    ok('%s musical: CONTROL the console loads, signed in' % tag, t.until('document.readyState==="complete" && !!document.getElementById("startBtn") && document.getElementById("startBtn").textContent==="Open lobby"', 60) is True,
       t.js('document.body.innerText.slice(0,200)'))
    time.sleep(3)
    t.js('var $=function(i){return document.getElementById(i)}; $("prizeInput").value="Bar tab"; $("patternSel").value="one"; $("patternSel").dispatchEvent(new Event("change")); true')
    time.sleep(0.5)
    # f. Open lobby
    m = t.mark(); t.taps('#startBtn', 2, 90); time.sleep(2.5)
    a = t.acts(m); lab = t.js('document.getElementById("startBtn").textContent')
    ok('%s musical f. Open lobby double tap: one /session and no /host/game (no cards dealt to an empty room)' % tag, a.count('/session') == 1 and '/host/game' not in a and t.js(LIVE) is False, [a, lab])
    t.png('tgm-%s-f-open-lobby' % tag)
    time.sleep(0.8); t.taps('#startBtn', 1, 0)
    ok('%s musical f2. Start game, one real tap after the Open lobby double tap: the game is on' % tag, t.until(LIVE, 15) is True, t.js('document.getElementById("startBtn").textContent'))
    ok('%s musical: CONTROL the game is on' % tag, t.js(LIVE) is True, t.js('((document.getElementById("hostErrText")||{}).textContent||"")'))
    time.sleep(1)
    # g. Play song
    m = t.mark(); t.taps('#playNextBtn', 2, 90); time.sleep(2)
    a = t.acts(m)
    ok('%s musical g. Play song double tap: one /host/play' % tag, a.count('/host/play') == 1, a)
    # h. two claims, "Not this one" on Ann
    for _ in range(3):
        t.js(CLAIM + '(%s,"claim-ann","p-ann","Ann","041")' % json.dumps(CELLS)); time.sleep(0.6)
        t.js(CLAIM + '(%s,"claim-ben","p-ben","Ben","042")' % json.dumps(CELLS))
        if t.until('document.querySelectorAll("#claimQueue .claimcard").length>=2', 6) is True: break
    ok('%s musical: CONTROL two claims (Ann, Ben) are in the queue' % tag, t.json(CARDS, []) == ['Ann', 'Ben'], t.json(CARDS, []))
    time.sleep(1.2)
    t.js(CLICKS)
    m = t.mark(); t.taps('#claimQueue [data-act="reject"][data-idx="0"]', 2, 90); time.sleep(2)
    a = t.acts(m); cards = t.json(CARDS, []); clicks = t.json('window.__clicks', [])
    ok('%s musical h. "Not this one" on Ann, double tap: one /host/claim/resolve and Ben\'s claim is still there' % tag, a.count('/host/claim/resolve') == 1 and cards == ['Ben'], [a, cards, clicks])
    t.png('tgm-%s-h-not-this-one' % tag)
    # i. Confirm winner on Ben
    time.sleep(0.8)
    t.js(CLICKS)
    m = t.mark(); c = t.taps('#claimQueue [data-act="confirm"]', 2, 90); time.sleep(2)
    a = t.acts(m); clicks = t.json('window.__clicks', [])
    ok('%s musical h2. Ben\'s Confirm winner, the first tap 0.8 s after the "Not this one" double tap, goes through (a /host/claim/resolve, the carry-on box opens)' % tag,
       a.count('/host/claim/resolve') >= 1 and t.js(vis('carryModal')) is True, [a, clicks])
    ok('%s musical i. Confirm winner double tap: one /host/claim/resolve, no /host/game/pattern, and the carry-on box waits for the host' % tag,
       a.count('/host/claim/resolve') == 1 and '/host/game/pattern' not in a and t.js(vis('carryModal')) is True, [a, clicks, c])
    t.png('tgm-%s-i-confirm' % tag)
    # j. a deliberate tap 700 ms later on the first pattern
    time.sleep(0.7)
    m = t.mark(); t.taps('#carryPats [data-carrypat]', 1, 0); time.sleep(2)
    a = t.acts(m)
    ok('%s musical j. a deliberate tap on the carry-on box\'s first pattern goes through (one /host/game/pattern, the box closes)' % tag,
       a.count('/host/game/pattern') == 1 and t.js(vis('carryModal')) is False, [a, t.js('((document.getElementById("hostErrText")||{}).textContent||"")')])
    # o. End game armed, another control, End game again inside 15 s: still running (touch run 2, item 6)
    time.sleep(1)
    t.taps('#endGameBtn', 1, 0); time.sleep(0.5)
    armed = t.js('document.getElementById("endGameBtn").textContent')
    t.taps('#hostSettings summary', 1, 0); time.sleep(0.4); t.taps('#hostSettings summary', 1, 0); time.sleep(0.4)
    lab = t.js('document.getElementById("endGameBtn").textContent')
    time.sleep(0.8); t.taps('#endGameBtn', 1, 0); time.sleep(1.5)
    ok('%s musical o. End game armed ("%s"), Settings tapped (label now "%s"), End game again: the game is still on' % (tag, armed, lab),
       armed != 'End game' and lab == 'End game' and t.js(LIVE) is True, [armed, lab, t.js(LIVE)])
    t.png('tgm-%s-o-end-armed' % tag)
    ok('%s musical: no script errors on the console' % tag, t.json('window.__errs', []) == [], t.js('JSON.stringify(window.__errs)'))
    R.close_tab(t.tid)


def play():
    global R
    import rig
    for tag, w, h in SIZES:
        R = rig.Rig()
        try:
            bingo_caller(tag, w, h)
        finally:
            R.close(); R = None
        R = rig.Rig(host_pages=('/app/musical/host.html',))
        try:
            musical(tag, w, h)
        finally:
            R.close(); R = None
    R = rig.Rig()   # the drawn night, phone size
    try:
        bingo_drawn('phone', 390, 844)
    finally:
        R.close(); R = None


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('tapguard-bingo-musical-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    if SHOTS: os.makedirs(SHOTS, exist_ok=True)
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
