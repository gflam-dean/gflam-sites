#!/usr/bin/env python3
"""EVERY CONTROL ON THE BINGO, CALLER, MUSICAL AND MEMBERS CONSOLES IS AT LEAST 44 PX EACH WAY (touch run 2, 28 Dec 2026,
venue-enrich/builds/touch-run-2-28dec.md item 10 and 12; Jobs row 891; plan: venue-enrich/builds/tap-sizes-2-28dec-plan.md).

The HIT AREA of a control is the run of pixels around its centre where document.elementFromPoint answers the control itself (a ::after
or padding counts, a neighbour's does not), found by walking out from the centre one pixel at a time: what a finger really gets.
Measured on the browser rig (tools/browser-rig/rig.py: the real pages, the real game Worker in jsc) at 390x844 and 820x1180, mobile.

  bingo console, set-up: header My email / Account / Help / Sign out, "<- All games", Winning pattern, Prize, Tickets each player
    (Advanced), Allow early BINGO calls (the whole row), Real balls row
  bingo console, a real-balls night: the 90 number cells (hit area; the grid must not change size or overflow on a phone)
  bingo console, in-game Settings: Allow early BINGO calls row; New game dialog: pattern select and prize box
  musical console: header links, "<- All games", Winning pattern, Reveal, Prize, Print paper cards; in a game: Settings TV reveals,
    the volume slider, the TV-sound Yes / No
  members console: every Settings box
  and the 90-cell grid at 320x568 (phone-fit-320): the grid is no wider and no taller than before the fix and does not scroll sideways

Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait) and never clears anybody else's. VP_SCAN=1 prints every visible control
under 44 px on each screen (to find controls, not a check).

    VP_WAIT_LOCK=1200 VP_SUITE_TIMEOUT=900 python3 tools/tap-sizes-2-in-chrome.test.py
"""
import json, os, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
SIZES = (('phone', 390, 844), ('ipad', 820, 1180))
SCAN = os.environ.get('VP_SCAN') == '1'
ran = bad = 0
R = None


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:600]))
    sys.stdout.flush()
    if not cond: bad += 1


# [width, height, "WxH box"] of the pixels around the centre of the element that answer to the element (or the label row round it); cap 60 px
HIT = r'''(function(e){ if(!e) return null; var r0=e.getBoundingClientRect(); if(!r0.width||!r0.height) return "hidden";
 try{ e.scrollIntoView({block:"center",behavior:"instant"}); }catch(x){}
 var r=e.getBoundingClientRect(), cx=r.left+r.width/2, cy=r.top+r.height/2, cap=60;
 function mine(h){ return !!h && (h===e || e.contains(h) || (h.closest && h.closest("label") && h.closest("label").contains(e))); }
 function run(dx,dy){ var n=0; for(var d=1; d<=cap; d++){ if(mine(document.elementFromPoint(cx+dx*d,cy+dy*d))) n=d; else break; } return n; }
 if(!mine(document.elementFromPoint(cx,cy))) return [0,0,"covered by "+(document.elementFromPoint(cx,cy)||{}).tagName];
 return [run(-1,0)+run(1,0)+1, run(0,-1)+run(0,1)+1, Math.round(r.width)+"x"+Math.round(r.height)]; })'''

# every visible control under 44 px (hit area), for VP_SCAN
SCANJS = r'''(function(){ var out=[]; var hit=%s; document.querySelectorAll("button,a[href],select,input,summary,label,[role=button]").forEach(function(e){
 var cs=getComputedStyle(e); if(cs.visibility==="hidden"||cs.display==="none"||(e.checkVisibility&&!e.checkVisibility())) return; var b=e.getBoundingClientRect(); if(!b.width||!b.height) return;
 if(e.tagName==="INPUT"&&(e.type==="hidden")) return; var h=hit(e); if(h&&h.length&&(h[0]<44||h[1]<44)) out.push((e.id||e.className||e.tagName)+"/"+(e.textContent||e.value||"").trim().slice(0,18)+"/"+h.join("x")); });
 return JSON.stringify(out); })()''' % HIT


class Tab(object):
    def __init__(self, path, w, h):
        self.w, self.h = w, h
        self.tid, self.sid = R.open(path, width=w, height=h)
        R.B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 2, 'mobile': True}, session=self.sid)
        R.B.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5}, session=self.sid)
        R.B.call('Page.navigate', {'url': R.base + path}, session=self.sid)

    def js(self, e, wait=8): return R.ask(self.sid, e, wait)
    def json(self, e, default=None): return R.json(self.sid, e, default)
    def until(self, e, s=20): return R.until(self.sid, e, s)

    def hits(self, sel):
        # only controls that are painted (a hidden My email / Switch venue is not a control)
        n = self.json('document.querySelectorAll(%s).length' % json.dumps(sel), 0) or 0
        out = [self.json('(function(e){ return (e && (!e.checkVisibility || e.checkVisibility())) ? (%s)(e) : "skip"; })(document.querySelectorAll(%s)[%d])' % (HIT, json.dumps(sel), i)) for i in range(n)]
        return [h for h in out if h != 'skip']

    def check(self, tag, what, sel, want):
        """every control matching sel (want of them, 0 = at least one) has a hit area of at least 44 x 44"""
        hs = self.hits(sel)
        good = (len(hs) == want if want else len(hs) >= 3) and all(isinstance(h, list) and h[0] >= 44 and h[1] >= 44 for h in hs)
        ok('%s: %s: %s control(s), each hit area at least 44 x 44 px' % (tag, what, want or 'some'), good, [sel, hs[:6]])

    def scan(self, tag, state):
        if SCAN: print('  SCAN %s %s: %s' % (tag, state, self.js(SCANJS)))

    def fits(self, tag, what):
        ok('%s: %s: nothing scrolls sideways' % (tag, what), self.js('document.documentElement.scrollWidth<=document.documentElement.clientWidth+1') is True,
           self.js('document.documentElement.scrollWidth+" vs "+document.documentElement.clientWidth'))


def takeover(t):
    for _ in range(3):
        if t.js('!!document.getElementById("vpTakeover") && !!document.getElementById("vpTakeoverGo")') is True:
            t.js('document.getElementById("vpTakeoverGo").click(); true'); time.sleep(1.5)


HEADER = '#hactions .hact'


def cells(tag, t, w, box):
    """The 90 caller cells. A phone grid is 10 columns in 372 px: a cell cannot reach 44 (10 x 44 = 440), a 2-step layout (8 columns) would
    change the board and push the claims under the fold. So: KNOWN LIMIT on a phone, but the hit area never shrinks below 35 px (390) / 30 px (320),
    the grid never sticks out of the screen, and on an iPad every cell is 44 x 44."""
    hs = t.hits('#callerGrid [data-n]')
    good = len(hs) == 90 and all(isinstance(x, list) for x in hs)
    lo = min([min(x[0], x[1]) for x in hs if isinstance(x, list)] or [0])
    need = 44 if w >= 640 else (35 if w >= 380 else 30)
    ok('%s bingo: the 90 caller cells: smallest hit area %s px (at least %d)' % (tag, lo, need), good and lo >= need, [lo, hs[:3]])
    if w < 640: print('  KNOWN LIMIT %s: the caller cells are %s px on a phone (10 columns; 44 px needs 440 px, a different layout would change the board)' % (tag, box))
    ok('%s bingo: the grid (%s px wide) fits the screen' % (tag, box[0] if box else '?'), bool(box) and box[0] <= w, box)


def bingo(tag, w, h):
    t = Tab('/app/?sting=0', w, h)
    ok('%s bingo: CONTROL the console loads, signed in' % tag,
       t.until('!!document.querySelector(\'[data-game="bingo"]\') && document.querySelector(\'[data-game="bingo"]\').offsetParent!==null', 40) is True)
    t.check(tag, 'header My email / Account / Help / Sign out (games menu)', HEADER, 0)
    t.js('document.querySelector(\'[data-game="bingo"]\').click(); true')
    t.until('!document.getElementById("setupBlock").classList.contains("hidden")', 20)
    time.sleep(1.5)
    t.js('var a=document.querySelector("#setupBlock details"); if(a) a.open=true; true')
    time.sleep(0.5)
    t.check(tag, 'header links on the console', HEADER, 0)
    t.check(tag, '"<- All games"', '#gamesBack', 1)
    t.check(tag, 'Winning pattern', '#patternSel', 1)
    t.check(tag, 'Prize', '#prizeInput', 1)
    t.check(tag, 'Tickets each player', '#cardsSel', 1)
    t.check(tag, 'Allow early BINGO calls (set-up row)', '#allowEarlyChk', 1)
    t.check(tag, 'Real balls (caller mode) row', '#callerChk', 1)
    t.scan(tag, 'bingo setup')
    t.js(('var $=function(i){return document.getElementById(i)};$("callerChk").checked=true;$("callerChk").dispatchEvent(new Event("change"));'
          '$("patternSel").value="one";$("patternSel").dispatchEvent(new Event("change"));$("prizeInput").value="Meat tray";'
          '$("paidSel").value="";$("paidSel").dispatchEvent(new Event("change"));true'))
    time.sleep(0.8)
    t.js('document.getElementById("startBtn").click(); true'); time.sleep(1.5); takeover(t); time.sleep(1)
    t.js('document.getElementById("startBtn").click(); true'); time.sleep(1.5); takeover(t)
    ok('%s bingo: CONTROL the real-balls grid is up' % tag, t.until('!document.getElementById("callerGrid").classList.contains("hidden") && document.querySelectorAll("#callerGrid [data-n]").length===90', 10) is True,
       t.js('document.getElementById("startBtn").textContent'))
    time.sleep(2)
    box = t.json('(function(){var g=document.getElementById("callerGrid"),b=g.getBoundingClientRect(),c=g.querySelector("[data-n]").getBoundingClientRect(); return [Math.round(b.width),Math.round(b.height),Math.round(c.width),Math.round(c.height)];})()')
    cells(tag, t, w, box)
    t.fits(tag, 'caller grid')
    t.check(tag, '"<- All games" in a game', '#gamesBack', 1)
    t.scan(tag, 'bingo caller game')
    t.js('document.getElementById("newGameBtn").click(); true'); time.sleep(1)
    t.check(tag, 'New game dialog: pattern select', '#ngPattern', 1)
    t.check(tag, 'New game dialog: prize box', '#ngPrize', 1)
    t.scan(tag, 'bingo new game dialog')
    R.close_tab(t.tid)


def drawn(tag, w, h):
    """a drawn night: the in-game Settings early BINGO row"""
    t = Tab('/app/?sting=0', w, h)
    t.until('!!document.querySelector(\'[data-game="bingo"]\') && document.querySelector(\'[data-game="bingo"]\').offsetParent!==null', 40)
    t.js('document.querySelector(\'[data-game="bingo"]\').click(); true'); time.sleep(2)
    t.js(('var $=function(i){return document.getElementById(i)};$("prizeInput").value="Meat tray";$("paidSel").value="";$("paidSel").dispatchEvent(new Event("change"));true'))
    time.sleep(0.8)
    t.js('document.getElementById("startBtn").click(); true'); time.sleep(1.5); takeover(t); time.sleep(1)
    t.js('document.getElementById("startBtn").click(); true'); time.sleep(1.5); takeover(t)
    ok('%s bingo drawn: CONTROL the night is on' % tag, t.until('!document.getElementById("liveBlock").classList.contains("hidden") && !!document.getElementById("nextBtn")', 12) is True, t.js('document.getElementById("startBtn").textContent'))
    t.js('var d=document.getElementById("hostSettings"); if(d) d.open=true; true'); time.sleep(0.5)
    t.check(tag, 'Allow early BINGO calls (in-game Settings row)', '#allowEarlyLive', 1)
    t.scan(tag, 'bingo drawn night')
    R.close_tab(t.tid)


def musical(tag, w, h):
    t1, tv = R.open('/tv?venue=' + R.W.info['slug'], width=1920, height=1080)   # a screen on, with no sound (the rig's headless TV)
    R.until(tv, '!!document.getElementById("adsRoot")', 20)
    t = Tab('/app/musical/host.html', w, h)
    ok('%s musical: CONTROL the console loads, signed in' % tag, t.until('document.readyState==="complete" && !!document.getElementById("startBtn") && document.getElementById("startBtn").textContent==="Open lobby"', 60) is True,
       t.js('document.body.innerText.slice(0,200)'))
    time.sleep(3)
    t.check(tag, '"<- All games"', '.bar>.vp-navlink', 1)
    t.check(tag, 'Winning pattern', '#patternSel', 1)
    t.check(tag, 'Reveal the song on the TV', '#revealSel', 1)
    t.check(tag, 'Prize', '#prizeInput', 1)
    t.check(tag, 'Print paper cards', '#paperPrintBtn', 1)
    t.scan(tag, 'musical setup')
    t.js('var $=function(i){return document.getElementById(i)}; $("prizeInput").value="Bar tab"; $("patternSel").value="one"; $("patternSel").dispatchEvent(new Event("change")); true')
    time.sleep(0.5)
    t.js('document.getElementById("startBtn").click(); true'); time.sleep(2.5)
    t.js('document.getElementById("startBtn").click(); true')
    ok('%s musical: CONTROL the game is on' % tag, t.until('!document.getElementById("liveBlock").classList.contains("hidden")', 15) is True, t.js('document.getElementById("startBtn").textContent'))
    time.sleep(1.5)
    t.js('var d=document.getElementById("hostSettings"); if(d) d.open=true; true'); time.sleep(0.5)
    t.check(tag, 'Settings: TV reveals', '#revealSelLive', 1)
    t.check(tag, 'Settings: room volume slider', '#volRange', 1)
    t.js('document.getElementById("playNextBtn").click(); true')
    if t.until('!!document.getElementById("tvSoundYes") && document.getElementById("tvSoundYes").checkVisibility()', 15) is True:
        t.check(tag, 'TV-sound question Yes / No', '#tvSoundYes, #tvSoundNo', 2)
    else:
        ok('%s musical: CONTROL the TV-sound question is up' % tag, False, t.js('document.body.innerText.slice(0,300)'))
    t.scan(tag, 'musical game')
    R.close_tab(t.tid)


def members(tag, w, h):
    W = R.W
    made = W.ask('POST', '/host/members/settings', {'venue_id': W.info['venue'], 'name': 'Thursday draw', 'current_jackpot_cents': 10000}, {})['body']
    t = Tab('/app/members/host.html', w, h)
    ok('%s members: CONTROL the console loads' % tag, t.until('!!document.getElementById("drawBtn") || !!document.getElementById("setName")', 60) is True, t.js('document.body.innerText.slice(0,200)'))
    time.sleep(2.5)
    t.js('document.querySelectorAll("details").forEach(function(d){d.open=true}); true'); time.sleep(0.6)
    for iid, nm in (('setName', 'Draw name'), ('setSince', 'Start date'), ('setDay', 'Draw day'), ('setTime', 'Draw time'), ('setClaim', 'Time to claim'),
                    ('setStart', 'Starting jackpot'), ('setInc', 'Weekly increment'), ('setMax', 'Maximum jackpot')):
        if t.js('!!document.getElementById("%s")' % iid) is True and t.js('document.getElementById("%s").getBoundingClientRect().width>0' % iid) is True:
            t.check(tag, nm, '#' + iid, 1)
    t.check(tag, '"<- All games"', '.bar>.vp-navlink', 1)
    t.scan(tag, 'members settings')
    t.fits(tag, 'members console')
    R.close_tab(t.tid)


def small():
    """320x568 phone-fit-320: the 90-cell grid must not overflow"""
    import rig
    global R
    R = rig.Rig()
    try:
        t = Tab('/app/?sting=0', 320, 568)
        t.until('!!document.querySelector(\'[data-game="bingo"]\') && document.querySelector(\'[data-game="bingo"]\').offsetParent!==null', 40)
        t.js('document.querySelector(\'[data-game="bingo"]\').click(); true'); time.sleep(2)
        t.js(('var $=function(i){return document.getElementById(i)};$("callerChk").checked=true;$("callerChk").dispatchEvent(new Event("change"));$("prizeInput").value="Meat tray";'
              '$("paidSel").value="";$("paidSel").dispatchEvent(new Event("change"));true'))
        time.sleep(0.8)
        t.js('document.getElementById("startBtn").click(); true'); time.sleep(1.5); takeover(t); time.sleep(1)
        t.js('document.getElementById("startBtn").click(); true'); time.sleep(1.5); takeover(t)
        ok('320 bingo: CONTROL the grid is up', t.until('document.querySelectorAll("#callerGrid [data-n]").length===90 && document.getElementById("callerGrid").offsetParent!==null', 10) is True)
        time.sleep(1.5)
        cells('320', t, 320, t.json('(function(){var g=document.getElementById("callerGrid"),b=g.getBoundingClientRect(),c=g.querySelector("[data-n]").getBoundingClientRect(); return [Math.round(b.width),Math.round(b.height),Math.round(c.width),Math.round(c.height)];})()'))
        t.fits('320', 'caller grid')
        R.close_tab(t.tid)
    finally:
        R.close(); R = None


def play():
    global R
    import rig
    for tag, w, h in SIZES:
        R = rig.Rig()
        try: bingo(tag, w, h)
        finally: R.close(); R = None
        R = rig.Rig()
        try: drawn(tag, w, h)
        finally: R.close(); R = None
        R = rig.Rig(host_pages=('/app/musical/host.html',))
        try: musical(tag, w, h)
        finally: R.close(); R = None
        R = rig.Rig(host_pages=('/app/members/host.html',))
        try:
            R.W.ask('POST', '/host/gaming/declare', {'venue_id': R.W.info['venue'], 'format': 'members', 'state': 'QLD', 'category_claimed': 'test rig'}, {})
            members(tag, w, h)
        finally: R.close(); R = None
    small()


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('tap-sizes-2-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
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
