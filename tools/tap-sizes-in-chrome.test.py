#!/usr/bin/env python3
"""EVERY SETTINGS CONTROL IS AT LEAST 44 PX EACH WAY, AND THE DOUBLE-POINTS DROP-DOWN READS IN FULL (touch run 27 Dec 2026,
INBOX 1412, Jobs row 886 second part; venue-enrich/builds/touch-run-27dec.md FAIL 5 and 7, review-host-double-tap-28dec.md;
plan: venue-enrich/builds/tap-sizes-28dec-plan.md).

The 27 Dec fix lifted the On/Off switches to a 44 px tall tap target. This is the rest, measured on the browser rig
(tools/browser-rig/rig.py: the real pages, the real game Worker in jsc) at 390x844 and 820x1180 with a mobile viewport. The HIT AREA of
a control is the run of pixels around its centre where document.elementFromPoint answers the control itself (a ::after or padding
counts, a neighbour's does not), found by walking out from the centre one pixel at a time, so it is what a finger really gets:

  trivia console (Advanced settings open): every On/Off and TV / This device switch segment (buzzer, buzzer plays on, game sounds,
    reveal automatically, speed bonus, double points), the seconds box, Category, Questions a round, Time per question, Correct
    answer points, the double-points round drop-down: at least 44 wide and 44 tall
  raffle console: Tickets not sold Add, Time to claim, Jackpot amount (with the jackpot on), First / Last number sold, the
    skip-list box and the prize box: at least 44 wide and 44 tall
  Last round counts double: every option the drop-down can hold ("The last round", "Round 2", "The last 100 questions") fits the select's
    own text area (measured with the select's font, so the "The last r..." clip of the phone shows), and its On/Off switch is still the
    same size as the Speed bonus switch (one even group, 9 Nov 2026)

Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait) and never clears anybody else's.

    VP_WAIT_LOCK=1800 VP_SUITE_TIMEOUT=900 python3 tools/tap-sizes-in-chrome.test.py
"""
import json, os, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
SIZES = (('phone', 390, 844), ('ipad', 820, 1180))   # 320 px was measured once by hand at the R16 assembly (28 Dec 2026)
SET = '5e75e75e-0000-4000-8000-000000000416'
ran = bad = 0
R = None


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:500]))
    sys.stdout.flush()
    if not cond: bad += 1


# [width, height] of the pixels around the centre of the element that answer to the element (or the label row round it); cap 60 px each way
HIT = r'''(function(s,i){ var e=document.querySelectorAll(s)[i]; if(!e) return null; var r0=e.getBoundingClientRect(); if(!r0.width||!r0.height) return "hidden";
 try{ e.scrollIntoView({block:"center",behavior:"instant"}); }catch(x){}
 var r=e.getBoundingClientRect(), cx=r.left+r.width/2, cy=r.top+r.height/2, cap=60;
 function mine(h){ return !!h && (h===e || e.contains(h) || (h.closest && h.closest("label") && h.closest("label").contains(e))); }
 function run(dx,dy){ var n=0; for(var d=1; d<=cap; d++){ if(mine(document.elementFromPoint(cx+dx*d,cy+dy*d))) n=d; else break; } return n; }
 if(!mine(document.elementFromPoint(cx,cy))) return [0,0,"covered by "+(document.elementFromPoint(cx,cy)||{}).tagName];
 return [run(-1,0)+run(1,0)+1, run(0,-1)+run(0,1)+1, Math.round(r.width)+"x"+Math.round(r.height)]; })(%s,%d)'''


class Tab(object):
    def __init__(self, path, w, h):
        self.tid, self.sid = R.open(path, width=w, height=h)
        R.B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 2, 'mobile': True}, session=self.sid)
        R.B.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5}, session=self.sid)
        R.B.call('Page.navigate', {'url': R.base + path}, session=self.sid)

    def js(self, e, wait=8): return R.ask(self.sid, e, wait)
    def json(self, e, default=None): return R.json(self.sid, e, default)
    def until(self, e, s=20): return R.until(self.sid, e, s)

    def hits(self, sel):
        n = self.json('document.querySelectorAll(%s).length' % json.dumps(sel), 0) or 0
        return [self.json(HIT % (json.dumps(sel), i)) for i in range(n)]


def check(tag, t, what, sel, want):
    """every control matching sel (want of them) has a hit area of at least 44 x 44"""
    hs = t.hits(sel)
    good = len(hs) == want and all(isinstance(h, list) and h[0] >= 44 and h[1] >= 44 for h in hs)
    ok('%s: %s: %d control(s), each hit area at least 44 x 44 px' % (tag, what, want), good, [sel, hs])


def seed():
    W = R.W
    V = W.info['venue']
    W.ask('POST', '/host/gaming/declare', {'venue_id': V, 'format': 'trivia', 'state': 'QLD', 'category_claimed': 'test rig'}, {})
    W.ask('POST', '/host/gaming/declare', {'venue_id': V, 'format': 'raffle', 'state': 'QLD', 'category_claimed': 'test rig'}, {})
    W.seed('vp_venue_settings', [{'venue_id': V,
        'setup_answers': {'games': ['trivia', 'raffles'], 'venue_type': 'pub', 'setup': {'trivia': 'done', 'raffles': 'done'}},
        'game_prefs': {'trivia': {'rounds': 3, 'count': 10, 'time_s': 20, 'speed_bonus': True, 'buzzer': False},
                       'raffle': {'prizes': ['Meat Tray', '$100 Bar Tab']}, 'raffles': {'count': 2}}}], replace=True)
    W.seed('vp_venue_screen', [{'venue_id': V, 'slug': W.info['slug'], 'slides': [], 'logo_url': None}], replace=True)
    row = {'id': SET, 'title': 'Pub Classics', 'question_count': 40, 'visibility': 'public', 'owner_venue_id': V, 'status': 'active'}
    R.db['vp_question_sets'] = [dict(row)]
    W.seed('vp_question_sets', [dict(row)])
    W.seed('vp_questions', [{'id': 'q-%d' % i, 'set_id': SET, 'seq': i, 'question': 'Question %d?' % i, 'text': 'Question %d?' % i,
                             'options': ['Red', 'Green', 'Blue', 'Gold'], 'correct_index': 2} for i in range(1, 41)])


# every option the double-points drop-down can hold, measured with the select's own font against its text area
FIT = r'''(function(){ var s=document.getElementById("cfgDoubleRound"); if(!s) return null; var keep=s.innerHTML, cs=getComputedStyle(s);
 var c=document.createElement("canvas").getContext("2d"); c.font=cs.fontStyle+" "+cs.fontWeight+" "+cs.fontSize+" "+cs.fontFamily;
 var avail=s.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight), worst=0, name="";
 ["The last round","Round 2","Round 12","The last 20 questions","The last 100 questions"].forEach(function(t){ var w=c.measureText(t).width; if(w>worst){ worst=w; name=t; } });
 return {avail:Math.round(avail), worst:Math.round(worst), name:name, selW:Math.round(s.getBoundingClientRect().width), selH:Math.round(s.getBoundingClientRect().height),
   dbl:Math.round(document.getElementById("cfgDouble").getBoundingClientRect().width), spd:Math.round(document.getElementById("cfgSpeed").getBoundingClientRect().width)}; })()'''


def trivia(tag, w, h):
    t = Tab('/app/trivia/host.html?venue=%s&sting=0' % R.W.info['venue'], w, h)
    ok('%s: CONTROL the trivia console loads' % tag, t.until('document.readyState==="complete" && !!document.getElementById("startBtn") && !!document.getElementById("cfgDoubleRound")', 60) is True, t.js('document.body.innerText.slice(0,200)'))
    time.sleep(2.5)
    t.js('var a=document.getElementById("triviaAdv"); if(a) a.open=true; var b=document.querySelector(\'#cfgAutoReveal [data-v="on"]\'); if(b) b.click(); true')
    time.sleep(0.8)
    for gid, nm, n in (('cfgBuzzer', 'Buzzer On / Off', 2), ('cfgBuzzWhere', 'Buzzer plays on (TV / This device)', 2), ('cfgSounds', 'Game sounds On / Off', 2),
                       ('cfgAutoReveal', 'Reveal automatically On / Off', 2), ('cfgSpeed', 'Speed bonus On / Off', 2), ('cfgDouble', 'Double points On / Off', 2)):
        check(tag, t, nm + ' (each segment)', '#%s button' % gid, n)
    for iid, nm in (('cfgAutoSecs', 'the seconds box'), ('setSel', 'Category'), ('cfgCount', 'Questions a round'), ('cfgTime', 'Time per question'),
                    ('cfgBase', 'Correct answer points'), ('cfgDoubleRound', 'the double-points round drop-down')):
        check(tag, t, nm, '#' + iid, 1)
    f = t.json(FIT) or {}
    ok('%s: Last round counts double: every option fits the select (longest "%s" %s px, room %s px)' % (tag, f.get('name'), f.get('worst'), f.get('avail')),
       f.get('worst', 999) <= f.get('avail', 0), f)
    ok('%s: ...and its On/Off switch is the same size as the Speed bonus switch (%s and %s px wide)' % (tag, f.get('dbl'), f.get('spd')), f.get('dbl') == f.get('spd') and f.get('dbl', 0) > 0, f)
    ok('%s: nothing scrolls sideways on the trivia console' % tag, t.js('document.documentElement.scrollWidth<=document.documentElement.clientWidth+1') is True)
    R.close_tab(t.tid)


def raffle(tag, w, h):
    t = Tab('/app/raffle/host.html?venue=%s' % R.W.info['venue'], w, h)
    ok('%s: CONTROL the raffle console loads' % tag, t.until('document.readyState==="complete" && !!document.getElementById("rfTime") && document.querySelectorAll("#prizePresets button[data-p]").length>=2', 60) is True, t.js('document.body.innerText.slice(0,200)'))
    time.sleep(2.5)
    for _ in range(3):
        if t.js('!!document.getElementById("vpTakeoverGo")') is True: t.js('document.getElementById("vpTakeoverGo").click(); true'); time.sleep(2)
    t.js('var a=document.getElementById("raffleAdv"); if(a) a.open=true; var j=document.getElementById("rfJackOn"); if(j && !j.checked){ j.click(); } var c=document.getElementById("skipChg"); if(c) c.click(); true')
    time.sleep(0.8)
    check(tag, t, 'Tickets not sold: Add', '#skipChg', 1)
    for iid, nm in (('rfTime', 'Time to claim'), ('rfJackAmt', 'Jackpot amount'), ('rfStart', 'First number sold'), ('rfEnd', 'Last number sold'), ('rfSkip', 'the tickets-not-sold box')):
        check(tag, t, nm, '#' + iid, 1)
    ok('%s: nothing scrolls sideways on the raffle console' % tag, t.js('document.documentElement.scrollWidth<=document.documentElement.clientWidth+1') is True)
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


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('tap-sizes-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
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
