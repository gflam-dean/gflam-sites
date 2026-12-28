#!/usr/bin/env python3
"""ONE TAP, ONE STEP, PLAYED WITH REAL TOUCHES IN CHROME (touch run 27 Dec 2026, INBOX 1412, Jobs rows 884 to 887;
venue-enrich/builds/touch-run-27dec.md items 1 to 4, evidence phone-07/08/09/12, ipad-04/07/08/09/12, b2-01, phone-d03/d04).

The logic is held by tools/test-host-double-tap.js (jsc, fake clock). This suite REPLAYS the touch run's faults on the browser
rig (tools/browser-rig/rig.py: the real game Worker in jsc, a stand-in database, realtime between windows), with real CDP
touch events (Input.dispatchTouchEvent, touch emulation on, a mobile viewport), at 390x844 and 820x1180:

  trivia console (one phone joined, 8 seconds a question; each Reveal double tap waits for the clock to close, so ONE tap reveals):
    a. Open lobby, two taps 90 ms apart: ONE /session and no /host/game (the round does not start with nobody in)
    b. Start round, two taps 90 ms apart: ONE /host/game and no /host/question (the first question waits for the host)
    c. (clock closed, one tap reveals) Reveal answer, two taps 90 ms apart: ONE /host/reveal and no /host/question; the answer stays on screen
    d. Next question, two taps 90 ms apart: ONE /host/question and no /host/reveal; the new question is not revealed
    e. Reveal answer, two taps 220 ms apart: the same as c
    f. Reveal answer, two taps 220 ms apart on a slow network (every Worker answer 250 ms late): the same as c
    g. Reveal leaderboard, two taps 90 ms apart: ONE /host/reveal
    h. after a double tap, a deliberate tap 700 ms later still works (Next question moves on)
    k. the automatic reveal swaps Reveal answer for Next question as the host taps: that tap (under 600 ms after the swap,
       measured in the page) is swallowed and question 4 stays up, revealed
  slow reply (phone, its own night; review 28 Dec 2026 SHOULD 1):
    j2. Next question with the Worker answering 900 ms late and a second tap at 950 ms on the new question's button: one
        /host/question, question 2 open (its close button on screen), not closed at once. The rig cannot make a paper round,
        so the paper case (the same words on the new button) is held by tools/test-host-double-tap.js 2b
  the clock-running "Tap again to reveal now" case cannot be played here (on the rig the clock has closed by the time Reveal
  is tapped): tools/test-host-double-tap.js 2e holds it with the real revealTap and a fake clock.
  raffle console:
    i. five rapid taps (60 ms apart, the finger never moves) on a prize chip add 5 on the phone and on the iPad, and the
       chip does not move under the finger
    j. the chip's minus: its tap target is at least 44 x 44 px; a tap on it takes one off; a tap 15 px beside the pill
       (still inside the target) takes one off too and never adds one

Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait) and never clears anybody else's. PNG screenshots go to
$VP_SHOTS when it is set.

    VP_WAIT_LOCK=1800 VP_SUITE_TIMEOUT=900 python3 tools/host-double-tap-in-chrome.test.py
"""
import base64, json, os, re, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
SHOTS = os.environ.get('VP_SHOTS', '')
SET = '5e75e75e-0000-4000-8000-000000000412'
SIZES = (('phone', 390, 844), ('ipad', 820, 1180))
NQ = 5
ACTIONS = ('/session', '/host/game', '/host/question', '/host/reveal')
ran = bad = 0
R = None


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:500]))
    sys.stdout.flush()
    if not cond: bad += 1


# Every fetch the console makes, kept across a reload, and a switch to hold every Worker POST back (a slow network).
PROBE = r'''(function(){ window.__posts=[]; var F=window.fetch; window.fetch=function(u,o){ try{ window.__posts.push(String(u).replace(/^https?:\/\/[^\/]+/,"").replace(/^\/__worker/,"").split("?")[0]); }catch(e){}
  var self=this, args=arguments; if(window.__lat && o && o.method && o.method!=="GET"){ return new Promise(function(res,rej){ setTimeout(function(){ F.apply(self,args).then(res,rej); }, window.__lat); }); } return F.apply(this,arguments); };
  window.__errs=[]; window.addEventListener("error", function(e){ window.__errs.push(String(e.message||e)); }); })();'''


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


def seed():
    W = R.W
    V = W.info['venue']
    W.ask('POST', '/host/gaming/declare', {'venue_id': V, 'format': 'trivia', 'state': 'QLD', 'category_claimed': 'test rig'}, {})
    W.ask('POST', '/host/gaming/declare', {'venue_id': V, 'format': 'raffle', 'state': 'QLD', 'category_claimed': 'test rig'}, {})
    W.seed('vp_venue_settings', [{'venue_id': V,
        'setup_answers': {'games': ['trivia', 'raffles'], 'venue_type': 'pub', 'setup': {'trivia': 'done', 'raffles': 'done'}},
        'game_prefs': {'trivia': {'rounds': 1, 'count': NQ, 'time_s': 8, 'speed_bonus': True, 'buzzer': False},
                       'raffle': {'prizes': ['Meat Tray', '$100 Bar Tab', 'Seafood Platter', 'Wine Hamper', 'Bottle of Bubbles']},
                       'raffles': {'count': 2}}}], replace=True)
    W.seed('vp_venue_screen', [{'venue_id': V, 'slug': W.info['slug'], 'slides': [], 'logo_url': None}], replace=True)
    row = {'id': SET, 'title': 'Pub Classics', 'question_count': 12, 'visibility': 'public', 'owner_venue_id': V, 'status': 'active'}
    R.db['vp_question_sets'] = [dict(row)]
    W.seed('vp_question_sets', [dict(row)])
    W.seed('vp_questions', [{'id': 'q-%d' % i, 'set_id': SET, 'seq': i, 'question': 'Question %d?' % i, 'text': 'Question %d?' % i,
                             'options': ['Red', 'Green', 'Blue', 'Gold'], 'correct_index': 2} for i in range(1, 13)])


QN = ('(function(){ var s=(document.getElementById("liveBlock")||document.body).innerText.replace(/\\s+/g," "); var m=/Question (\\d+) of (\\d+)( · revealed)?/.exec(s);'
      ' return m ? [parseInt(m[1],10), !!m[3]] : [0, /Round armed/.test(s)]; })()')
MAIN = ('(function(){ var c=[].filter.call(document.querySelectorAll("#runBody button"),function(b){ var r=b.getBoundingClientRect(); return r.width>0 && r.height>0 && !b.disabled && /(^| )(pink|win)( |$)/.test(b.className); });'
        ' [].forEach.call(document.querySelectorAll("[data-main]"),function(x){ x.removeAttribute("data-main"); }); if(!c.length) return ""; c[c.length-1].setAttribute("data-main","1"); return c[c.length-1].textContent.trim(); })()')
CLOSED = '(function(){ var c=document.getElementById("hCd"); return !!c && c.textContent==="0s" && document.getElementById("revealBtn").getAttribute("data-armed")!=="1"; })()'   # the clock at 0 and no arming left over


def trivia(tag, w, h):
    W = R.W
    t = Tab('/app/trivia/host.html?venue=%s&sting=0' % W.info['venue'], w, h)
    ok('%s: CONTROL the trivia console loads' % tag, t.until('document.readyState==="complete" && !!document.getElementById("startBtn") && !document.getElementById("startBtn").disabled && document.getElementById("startBtn").textContent==="Open lobby"', 60) is True, t.js('document.body.innerText.slice(0,200)'))
    time.sleep(2)
    t.js('(function(){ var b=document.querySelector(\'#cfgAutoReveal [data-v="off"]\'); if(b) b.click(); return true; })()')   # the answer goes up only on Reveal
    time.sleep(0.8)

    # a. Open lobby
    m = t.mark(); t.taps('#startBtn', 2, 90); time.sleep(2.5)
    a = t.acts(m)
    lab = t.js('document.getElementById("startBtn").textContent')
    ok('%s a. Open lobby double tap: one /session and no /host/game (the round does not start with nobody in)' % tag, a.count('/session') == 1 and '/host/game' not in a and lab == 'Start round', [a, lab])
    t.png('dt-%s-a-open-lobby' % tag)

    # one phone in, answering each question, so a single tap reveals
    _, ph = R.open('/app/trivia/play.html?room=' + W.info['code'], width=390, height=844, before=__import__('rig').own_storage('dt' + tag))
    R.phone_ready(ph)
    R.ask(ph, 'document.getElementById("nameIn").value="Quiz Kids"; document.getElementById("joinBtn").click(); true')
    ok('%s: CONTROL a phone joins the lobby' % tag, t.until('document.getElementById("playerCount").textContent==="1"', 30) is True, t.js('document.getElementById("playerCount").textContent'))
    time.sleep(1)

    # b. Start round
    m = t.mark(); t.taps('#startBtn', 2, 90); time.sleep(3)
    a = t.acts(m); q = t.json(QN, [0, False])
    ok('%s b. Start round double tap: one /host/game and no /host/question (the round waits on First question)' % tag, a.count('/host/game') == 1 and '/host/question' not in a and q == [0, True], [a, q])
    t.png('dt-%s-b-start-round' % tag)
    if q[0] == 0:
        time.sleep(0.8)
        t.js('document.getElementById("firstQBtn").click(); true')
    t.until('/Question 1 of/.test(document.getElementById("liveBlock").innerText)', 25)

    def reveal_double(name, n, gap, lat=0):
        ok('%s: CONTROL question %d\'s clock has closed, so ONE tap reveals (two would be needed while it runs)' % (tag, n), t.until(CLOSED, 25) is True, t.js('(document.getElementById("hCd")||{}).textContent'))
        time.sleep(0.8)
        t.js('window.__lat=%d; true' % lat)
        m = t.mark(); c = t.taps('#revealBtn', 2, gap); time.sleep(2.2 + 2 * lat / 1000.0)
        t.js('window.__lat=0; true'); time.sleep(0.4)
        a = t.acts(m); q = t.json(QN, [0, False])
        ok('%s %s: one /host/reveal and no /host/question; question %d stays up, revealed' % (tag, name, n), a == ['/host/reveal'] and q == [n, True] and c and c[4] == '', [a, q, c])
        t.png('dt-%s-%s' % (tag, name.split('.')[0]))

    def next_double(name, n):
        time.sleep(0.8)
        lab = t.js(MAIN)
        m = t.mark(); t.taps('[data-main="1"]', 2, 90); time.sleep(2.5)
        a = t.acts(m); q = t.json(QN, [0, False])
        ok('%s %s: "%s" double tap: one /host/question and no /host/reveal; question %d up, not revealed' % (tag, name, lab, n), lab == 'Next question' and a == ['/host/question'] and q == [n, False], [lab, a, q])

    reveal_double('c. Reveal answer, 90 ms', 1, 90)
    next_double('d. Next question, 90 ms', 2)
    reveal_double('e. Reveal answer, 220 ms', 2, 220)
    # h. a deliberate tap 700 ms after a double tap still works
    time.sleep(0.7)
    lab = t.js(MAIN); m = t.mark(); t.taps('[data-main="1"]', 1, 0); time.sleep(2)
    a = t.acts(m); q = t.json(QN, [0, False])
    ok('%s h. a single deliberate tap on "%s" after a double tap moves on (one /host/question)' % (tag, lab), a == ['/host/question'] and q == [3, False], [lab, a, q])
    reveal_double('f. Reveal answer, 220 ms, slow network', 3, 220, lat=250)
    # k. the automatic reveal swaps Reveal answer for Next question as the host taps: that tap must not skip question 4
    t.js('(function(){ var i=document.getElementById("cfgAutoSecs"); i.value="5"; i.dispatchEvent(new Event("change")); var b=document.querySelector(\'#cfgAutoReveal [data-v="on"]\'); b.click(); return true; })()')
    next_double('d2. Next question, 90 ms', 4)
    c = t.centre('#revealBtn')
    t.js('(function(){ window.__swapAt=0; window.__clickAt=0; window.__clickOn=""; var rb=document.getElementById("runBody");'
         ' new MutationObserver(function(){ if(!window.__swapAt && /Next question/.test(rb.textContent)) window.__swapAt=performance.now(); }).observe(rb,{childList:true,subtree:true,characterData:true});'
         ' window.addEventListener("click", function(e){ if(!window.__clickAt){ window.__clickAt=performance.now(); var b=e.target && e.target.closest && e.target.closest("button"); window.__clickOn=b ? b.textContent.trim() : ""; } }, true); return true; })()')
    m = t.mark(); dl = time.time() + 25
    while time.time() < dl and t.js('window.__swapAt>0') is not True: time.sleep(0.02)
    if c: t.tap_xy(c[0], c[1], 40)
    time.sleep(2.5)
    a = t.acts(m); q = t.json(QN, [0, False]); el = t.js('Math.round(window.__clickAt-window.__swapAt)'); on = t.js('window.__clickOn')
    ok('%s: CONTROL the tap landed on Next question %s ms after the automatic reveal put it there (under 600)' % (tag, el), isinstance(el, (int, float)) and 0 <= el < 600 and on == 'Next question', [el, on])
    ok('%s k. automatic reveal swap: the tap meant for Reveal answer that lands on Next question is swallowed (only the automatic /host/reveal; question 4 stays up, revealed)' % tag, a == ['/host/reveal'] and q == [4, True], [a, q])
    t.png('dt-%s-k-auto-swap' % tag)
    t.js('(function(){ document.querySelector(\'#cfgAutoReveal [data-v="off"]\').click(); return true; })()')
    time.sleep(0.8); t.js(MAIN); t.taps('[data-main="1"]', 1, 0); time.sleep(2)
    ok('%s: CONTROL on to the last question' % tag, t.json(QN, [0, False]) == [5, False], t.json(QN, [0, False]))
    ok('%s: CONTROL the last question\'s clock has closed' % tag, t.until(CLOSED, 25) is True)
    time.sleep(0.8); t.taps('#revealBtn', 1, 0); time.sleep(2)
    lab = t.js(MAIN)
    ok('%s: CONTROL the last question revealed, the main button is Reveal leaderboard' % tag, lab == 'Reveal leaderboard', lab)
    time.sleep(0.8)
    m = t.mark(); t.taps('[data-main="1"]', 2, 90); time.sleep(3)
    a = t.acts(m)
    ok('%s g. Reveal leaderboard double tap: one /host/reveal' % tag, a.count('/host/reveal') == 1 and '/host/question' not in a, a)
    t.png('dt-%s-g-leaderboard' % tag)
    ok('%s: no script errors on the console' % tag, t.json('window.__errs', []) == [], t.js('JSON.stringify(window.__errs)'))
    R.close_tab(t.tid)


def slow(tag, w, h):
    """A SLOW REPLY (review 28 Dec 2026, SHOULD 1): Next question, the Worker answers 900 ms late, an impatient tap at 950 ms
    lands on the new question's button. It must not close question 2 at once. The rig cannot make a paper round (the Worker
    makes one from the print route), so the paper case (the SAME words on the new button) is held by
    tools/test-host-double-tap.js 2b; here the new button is Reveal answer."""
    W = R.W
    t = Tab('/app/trivia/host.html?venue=%s&sting=0' % W.info['venue'], w, h)
    ok('%s slow: CONTROL the trivia console loads' % tag, t.until('document.readyState==="complete" && !!document.getElementById("startBtn") && !document.getElementById("startBtn").disabled && document.getElementById("startBtn").textContent==="Open lobby"', 60) is True)
    time.sleep(2)
    t.js('(function(){ var b=document.querySelector(\'#cfgAutoReveal [data-v="off"]\'); if(b) b.click(); return true; })()')
    t.taps('#startBtn', 1, 0); t.until('document.getElementById("startBtn").textContent==="Start round"', 25); time.sleep(1)
    time.sleep(0.8); t.taps('#startBtn', 1, 0); time.sleep(3)
    t.js('(function(b){ if(b) b.click(); return true; })(document.getElementById("firstQBtn"))')
    up = t.until('!!document.getElementById("revealBtn") && /Question 1 of/.test(document.getElementById("liveBlock").innerText)', 25)
    ok('%s slow: CONTROL question 1 is up and open' % tag, up is True, t.js('document.getElementById("liveBlock").innerText.slice(0,160)'))
    time.sleep(0.8); t.taps('#revealBtn', 1, 0)
    t.until('!document.getElementById("revealBtn")', 20); time.sleep(0.8)
    lab = t.js(MAIN)
    ok('%s slow: CONTROL question 1 revealed, the main button is Next question' % tag, lab == 'Next question', lab)
    t.js('window.__lat=900; true')
    c = t.centre('[data-main="1"]'); m = t.mark()
    t0 = time.time(); t.tap_xy(c[0], c[1], 40)
    time.sleep(max(0, 0.95 - (time.time() - t0))); t.tap_xy(c[0], c[1], 40)
    time.sleep(3.5); t.js('window.__lat=0; true'); time.sleep(0.4)
    a = t.acts(m); q = t.json(QN, [0, False]); lab2 = t.js('(document.getElementById("revealBtn")||{}).textContent')
    ok('%s j2. slow reply (900 ms), a tap at 950 ms on the new button: one /host/question and no /host/reveal; question 2 is up and still open (its close button on screen)' % tag,
       a == ['/host/question'] and q == [2, False] and lab2 in ('Close the question', 'Reveal answer'), [a, q, lab2])
    t.png('dt-%s-slow-reply' % tag)
    ok('%s slow: no script errors on the console' % tag, t.json('window.__errs', []) == [], t.js('JSON.stringify(window.__errs)'))
    R.close_tab(t.tid)


CHIPS = '[].map.call(document.querySelectorAll("#prizePresets button"),function(b){ var r=b.getBoundingClientRect(), n=b.querySelector(".pn"); return { p:b.getAttribute("data-p"), n:n?parseInt(n.getAttribute("data-n"),10):(b.className==="on"?1:0), x:Math.round(r.left), y:Math.round(r.top), w:Math.round(r.width), h:Math.round(r.height) }; })'
ON_LIST = ('(function(p){ var b=[].filter.call(document.querySelectorAll("#prizePresets button[data-p]"),function(x){ return x.getAttribute("data-p")===p; })[0]; if(!b) return -1;'
           ' var n=b.querySelector(".pn"); return n ? parseInt(n.getAttribute("data-n"),10) : (b.classList.contains("on") ? 1 : 0); })(%s)')   # the chip's own count: x3, lit = 1, unlit = 0
TOTAL = '(function(){ var m=/(\\d+) prize/.exec((document.getElementById("prizesSum")||{}).textContent||""); return m ? parseInt(m[1],10) : 0; })()'   # "5 prizes" on the summary line


def raffle(tag, w, h):
    W = R.W
    t = Tab('/app/raffle/host.html?venue=%s' % W.info['venue'], w, h)
    ok('%s: CONTROL the raffle console loads with its saved prizes' % tag, t.until('document.readyState==="complete" && document.querySelectorAll("#prizePresets button[data-p]").length>=4', 60) is True, t.js('document.body.innerText.slice(0,200)'))
    time.sleep(3)
    for _ in range(3):
        if t.js('!!document.getElementById("vpTakeoverGo")') is True: t.js('document.getElementById("vpTakeoverGo").click(); true'); time.sleep(2)
    ch = t.json(CHIPS, [])
    if not ch:
        ok('%s: CONTROL the prize chips are on screen' % tag, False, ch); R.close_tab(t.tid); return
    # Meat Tray x3 first (a lit chip with a count, as the touch run had it)
    first = '#prizePresets button[data-p=%s]' % json.dumps(ch[0]['p'])
    for _ in range(3):
        t.taps(first, 1, 0); time.sleep(0.5)
    ok('%s: CONTROL three single taps put %s x3 on the list' % (tag, ch[0]['p']), t.js(ON_LIST % json.dumps(ch[0]['p'])) == 3, t.js(ON_LIST % json.dumps(ch[0]['p'])))
    # i. five rapid taps on the next chip, the finger never moving
    p2 = ch[1]['p']; sel2 = '#prizePresets button[data-p=%s]' % json.dumps(p2)
    before = t.json('(function(){ var b=document.querySelector(%s); var r=b.getBoundingClientRect(); return [Math.round(r.left),Math.round(r.top),Math.round(r.width)]; })()' % json.dumps(sel2))
    n0 = t.js(TOTAL)
    c = t.taps(sel2, 5, 60, down_ms=40); time.sleep(1)
    after = t.json('(function(){ var b=document.querySelector(%s); var r=b.getBoundingClientRect(); return [Math.round(r.left),Math.round(r.top),Math.round(r.width)]; })()' % json.dumps(sel2))
    n5 = t.js(ON_LIST % json.dumps(p2))
    ok('%s i. five rapid taps (60 ms apart, one spot) on "%s" add 5 (the list grows by 5)' % (tag, p2), n5 == 5 and t.js(TOTAL) == n0 + 5, [n5, n0, t.js(TOTAL)])
    ok('%s i. ...and the chip did not move or change width under the finger (x0 -> x5)' % tag, before == after, [before, after, c])
    t.png('dt-%s-i-five-taps' % tag)
    # j. the minus
    pm = t.json('(function(s){ var e=document.querySelector(s+" .pm[data-minus]"); if(!e) return null; var r=e.getBoundingClientRect(); return [r.left+r.width/2, r.top+r.height/2, r.width, r.height]; })(%s)' % json.dumps(sel2))
    ok('%s j. the minus\'s tap target is at least 44 x 44 px' % tag, isinstance(pm, list) and pm[2] >= 44 and pm[3] >= 44, pm)
    if isinstance(pm, list):
        n0 = t.js(ON_LIST % json.dumps(p2))
        t.tap_xy(pm[0], pm[1]); time.sleep(0.8)
        ok('%s j. a tap on the minus takes one %s off (5 -> 4)' % (tag, p2), t.js(ON_LIST % json.dumps(p2)) == n0 - 1, [n0, t.js(ON_LIST % json.dumps(p2))])
        pm = t.json('(function(s){ var e=document.querySelector(s+" .pm[data-minus]"); if(!e) return null; var r=e.getBoundingClientRect(); return [r.left+r.width/2, r.top+r.height/2, r.width, r.height]; })(%s)' % json.dumps(sel2))
        n0 = t.js(ON_LIST % json.dumps(p2)); tot0 = t.js(TOTAL)
        t.tap_xy(pm[0] + 15, pm[1] + 12); time.sleep(0.8)
        ok('%s j. a tap 15 px right and 12 px down of the pill\'s middle takes one off and adds nothing (4 -> 3)' % tag, t.js(ON_LIST % json.dumps(p2)) == n0 - 1 and t.js(TOTAL) == tot0 - 1, [n0, t.js(ON_LIST % json.dumps(p2)), tot0, t.js(TOTAL)])
    # an unlit chip: a tap where its hidden minus sits adds one, never takes one off
    p3 = ch[2]['p']; sel3 = '#prizePresets button[data-p=%s]' % json.dumps(p3)
    hid = t.json('(function(s){ var e=document.querySelector(s+" .pm"); if(!e) return null; var r=e.getBoundingClientRect(); return [r.left+r.width/2, r.top+r.height/2, getComputedStyle(e).visibility]; })(%s)' % json.dumps(sel3))
    if isinstance(hid, list):
        t.centre(sel3); hid = t.json('(function(s){ var e=document.querySelector(s+" .pm"); var r=e.getBoundingClientRect(); return [r.left+r.width/2, r.top+r.height/2, getComputedStyle(e).visibility]; })(%s)' % json.dumps(sel3))
        t.tap_xy(hid[0], hid[1]); time.sleep(0.8)
    ok('%s j. a prize not on the list: a tap where its (hidden) minus sits adds it once' % tag, isinstance(hid, list) and hid[2] == 'hidden' and t.js(ON_LIST % json.dumps(p3)) == 1, [hid, t.js(ON_LIST % json.dumps(p3))])
    ok('%s: no script errors on the raffle console' % tag, t.json('window.__errs', []) == [], t.js('JSON.stringify(window.__errs)'))
    R.close_tab(t.tid)


def play():
    global R
    import rig
    for tag, w, h in SIZES:
        R = rig.Rig(host_pages=('/app/trivia/host.html', '/app/raffle/host.html'))
        try:
            seed()
            trivia(tag, w, h)
            raffle(tag, w, h)
        finally:
            R.close(); R = None
    R = rig.Rig(host_pages=('/app/trivia/host.html',))   # the slow reply on its own night, phone size
    try:
        seed()
        slow('phone', 390, 844)
    finally:
        R.close(); R = None


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('host-double-tap-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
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
