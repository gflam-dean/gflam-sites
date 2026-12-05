#!/usr/bin/env python3
"""THE BINGO HOST CONSOLE FITS ONE PHONE SCREEN DURING A GAME (Dean, live, 15 Nov 2026).

Dean: "my one rule is to make everything easier". During a game the "Allow early BINGO calls" row was the first
thing on the console and the claim queue sat far down, below the stats, the last ball, the prize line and Next
number, so on a phone a claim was below the fold.

This opens a REAL night on the browser rig (a signed-in host on /app/, a real phone on /play, the real game
Worker in jsc), with early calls allowed, at a phone-sized console, and at 375x667 and 390x844 checks, after a
couple of balls and again with the phone's BINGO call in the queue:

  - the page is not scrolled and has no sideways scroll
  - Next number (#nextBtn) and the last ball (#lastBallVal) are wholly inside the screen
  - the claim queue heading and its first box (the empty note, or the claim's name line) are inside it
  - the early-calls switch is behind one closed "Settings" control (#hostSettings), and that control sits BELOW
    the claim queue, never above it (put the row back on top and this goes red)
  - the Called, Pattern and Playing boxes paint their values in full ("2 of 90", "One line"), never cut to
    "2 of ..." / "One li..." at 375 px (16 Nov 2026)

Sizes: 375x667, 390x844, and (27 Nov 2026) 360x640 and 320x568. KNOWN LIMIT (claim waiting, height under 667 only): with a
3-row header Confirm winner / Play on sit just under the fold and need ONE short scroll (<= 160 px) with nothing covering
them; the claim line itself may also start under the fold. Printed as a 'KNOWN LIMIT' line; every other state and every
other check stays strict at every size.

LONG PATTERN NAMES (27 Nov 2026, queue/bingo-pattern-names): the suite's other rows only ever see "One line". Here, in the calling
state and again with a claim waiting, the Pattern box is given each long name the console can show ('Full house', 'Custom pattern',
'Four corners', 'Middle line', 'Bottom line') at 320x568, 360x640, 375x667 and 390x844, and: the name stays inside its own box (never
cut, never spilling past its edge), it does not paint over the Playing box, and Next number, the last ball, the claim heading and
its first line (and with a claim, Confirm winner / Play on) still fit as above, STRICT (no scroll) from 640 tall; the claim-state
KNOWN LIMIT (one short scroll) is kept at 320x568 only. A venue's own 30-character name is checked for no spill; its fit is printed.

ROUND 2 (27 Nov 2026, after review): the venue's own 30-character name and a LONG PRIZE ("Playing for ..." wraps, with "Custom pattern"
in the Pattern box) are asserted through one bounded KNOWN LIMIT path (bounded_fit): nothing cut or off the side, Next number and the
last ball on screen with no scroll, the claim heading and its first line on screen with no scroll or ONE short scroll (<= 160 px), and
with a claim Confirm winner / Play on the same with nothing over them. Two realistic browser viewports are added to the long-name
sizes: 390x664 (an iPhone 12 to 16 in Safari with its bars shown) and 360x672 (a Galaxy A in Chrome), both strict like 640+.

and that the switch still works from there: opened, it is on screen, ticked (as set before the game), and a tap
turns early calls off for the setup box too (the same G.allowEarly), and back on.

Layout only: no draw, claim or win logic is touched by the change this suite watches.

PNG screenshots of each state at each size go to $VP_SHOTS when it is set.

Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait) and never clears anybody else's.

    VP_SHOTS=/some/dir python3 tools/bingo-console-fits-phone-in-chrome.test.py
"""
import base64, json, os, sys, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
SHOTS = os.environ.get('VP_SHOTS', '')
ran = bad = 0
# 27 Nov 2026 (queue/phonefit-320-suites): 360x640 and 320x568 added after 798.D (host consoles fit a small phone).
# Rows at h >= 667 are exactly as before. Rows at h < 667 are the SAME checks, with ONE documented exception
# (KNOWN LIMIT, claim state only, see claim_buttons): Confirm winner / Play on may need ONE short scroll (<= SHORT_SCROLL px).
SIZES = ((375, 667), (390, 844), (360, 640), (320, 568))
SHORT_SCROLL = 160    # px: "one short scroll"; anything more, or anything covered, is a FAIL


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:500]))
    if not cond: bad += 1


def click(r, sid, i): r.ask(sid, 'setTimeout(function(){ document.getElementById(%s).click(); }, 0); true' % json.dumps(i))


HOST_N = '(function(){var m=/(\\d+)/.exec((document.getElementById("liveCount")||{}).textContent||"");return m?+m[1]:0;})()'
ERRT = '((document.getElementById("hostErrText")||{}).textContent||"")+" | "+JSON.stringify(window.__errs)'

MEASURE = r'''(function(){
  function R(e){ if(!e) return null; var b=e.getBoundingClientRect(); if(!(b.width>0 && b.height>0)) return null; return {top:Math.round(b.top), bottom:Math.round(b.bottom)}; }
  function V(e){ return (e && e.checkVisibility && !e.checkVisibility()) ? null : R(e); }
  var q=document.getElementById("claimQueue"), first=q && q.firstElementChild;
  if(first && first.classList.contains("tiebar")) first=first.nextElementSibling;
  var top=first && (first.querySelector(".top")||first);
  var hs=document.getElementById("hostSettings"), sum=hs && hs.querySelector("summary");
  return JSON.stringify({ h:innerHeight, w:innerWidth, sy:Math.round(scrollY||0), sw:document.documentElement.scrollWidth,
    next:R(document.getElementById("nextBtn")), ball:R(document.getElementById("lastBallVal")),
    head:R(document.getElementById("claimLbl")), first:R(top), firstText: first ? first.textContent.replace(/\s+/g," ").trim().slice(0,80) : null,
    queue:R(q), settings:R(hs), summary:R(sum), summaryText: sum ? sum.textContent.replace(/\s+/g," ").trim() : null, open: hs ? !!hs.open : null,
    early:V(document.getElementById("allowEarlyLiveRow")),
    /* the three stat boxes: each value painted in full, never cut to "2 of ..." / "One li..." (16 Nov 2026) */
    stats:[].map.call(document.querySelectorAll("#liveStats .box .v"),function(v){ var b=v.getBoundingClientRect(), bx=v.parentNode.getBoundingClientRect();
      return { id:v.id, text:v.textContent, cut:v.scrollWidth>v.clientWidth+1, inBox:b.left>=bx.left-1 && b.right<=bx.right+1 && b.bottom<=bx.bottom+1, h:Math.round(b.height) }; }) });
})()'''


def size(r, sid, w, h):
    r.B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 2, 'mobile': True}, session=sid)
    time.sleep(0.6)
    r.ask(sid, 'window.scrollTo(0,0); true')
    time.sleep(0.3)


def png(r, sid, name):
    if not SHOTS: return
    try:
        d = r.B.call('Page.captureScreenshot', {'format': 'png'}, session=sid)
        with open(os.path.join(SHOTS, name), 'wb') as f: f.write(base64.b64decode(d['data']))
    except Exception as e:
        print('  (screenshot %s not saved: %s)' % (name, e))

BTNS = r'''(function(){
  function B(sel){ var e=document.querySelector(sel); if(!e) return null; var b=e.getBoundingClientRect(); if(!(b.width>0 && b.height>0)) return null;
    var t=document.elementFromPoint(Math.round(b.left+b.width/2), Math.round(b.top+b.height/2));
    return {top:Math.round(b.top), bottom:Math.round(b.bottom), left:Math.round(b.left), right:Math.round(b.right), hit:!!t && (t===e || e.contains(t)), over: t ? (t.id || t.tagName) : null, dis: !!e.disabled, label: (e.textContent||'').trim().slice(0,40)}; }
  return JSON.stringify({ih:innerHeight, iw:innerWidth, sy:Math.round(scrollY||0),
    confirm:B('#claimQueue .claimcard button[data-act="confirm"]'), play:B('#claimQueue .claimcard button[data-act="reject"]'),
    bar:(function(){ var e=document.getElementById("endBar"); return e ? getComputedStyle(e).position : null; })() });
})()'''


def _on(b, m): return bool(b) and b['top'] >= 0 and b['bottom'] <= m['ih'] and b['left'] >= 0 and b['right'] <= m['iw'] and b['hit']


def claim_buttons(r, sid, tag, w, h, strict_h=667):
    """A claim is waiting: Confirm winner and Play on are tappable (nothing over them, the sticky bar is static).
    h >= 667: both wholly on screen, no scroll, exactly as the one-screen rule says.
    h < 667 (360x640, 320x568): KNOWN LIMIT. With a 3-row header they may sit under the fold and need ONE short scroll (<= SHORT_SCROLL px);
    after that scroll BOTH must be wholly on screen with nothing over them. Anything needing more, or covered, is a FAIL."""
    m = r.json(sid, BTNS)
    c, p = m.get('confirm'), m.get('play')
    # The claim here is an EARLY call, so Confirm is drawn disabled ("Not a win yet") by design, and for 700 ms after a resolve both buttons are
    # drawn disabled (_hold). Wait that out; a disabled Confirm is then fine (the row is about layout), only a missing or blank one is not.
    for _ in range(6):
        if c and p and not p.get('dis'): break
        time.sleep(0.5); m = r.json(sid, BTNS); c, p = m.get('confirm'), m.get('play')
    if h <= 700:   # the short-phone block (max-height:700px) is what un-sticks the bar; a tall phone keeps it sticky and has room
        ok(tag + ': the End game bar is not sticky while a claim waits (it cannot cover Confirm winner / Play on)', m.get('bar') == 'static', m)
    ok(tag + ': both claim buttons exist (Confirm winner, Play on)', bool(c) and bool(p) and (not c['dis'] or 'Not a win yet' in (c.get('label') or '')), m)
    if not (c and p): return
    if h >= strict_h:
        ok(tag + ': Confirm winner and Play on are wholly on screen with nothing over them, no scroll', _on(c, m) and _on(p, m), m)
        return
    if _on(c, m) and _on(p, m):
        ok(tag + ': Confirm winner and Play on are wholly on screen with nothing over them, no scroll', True)
        return
    r.ask(sid, 'window.scrollTo(0,%d); true' % SHORT_SCROLL); time.sleep(0.4)
    m2 = r.json(sid, BTNS)
    c2, p2 = m2.get('confirm'), m2.get('play')
    print('  KNOWN LIMIT %s: Confirm winner %s-%s, Play on %s-%s on a %dpx screen at scroll 0: one short scroll (<= %dpx) is needed (scrolled %dpx)'
          % (tag, c['top'], c['bottom'], p['top'], p['bottom'], m['ih'], SHORT_SCROLL, m2['sy']))
    ok(tag + ': KNOWN LIMIT: after one short scroll (<= %dpx) Confirm winner and Play on are wholly on screen with nothing over them' % SHORT_SCROLL,
       0 < m2['sy'] <= SHORT_SCROLL and _on(c2, m2) and _on(p2, m2), [m, m2])
    r.ask(sid, 'window.scrollTo(0,0); true'); time.sleep(0.3)


NAV = r'''(function(){
  var e=document.getElementById("gamesBack"); if(!e || !e.checkVisibility || !e.checkVisibility()) return JSON.stringify({shown:false});
  var b=e.getBoundingClientRect(), t=document.elementFromPoint(Math.round(b.left+b.width/2), Math.round(b.top+b.height/2));
  var below=null; [].forEach.call(document.querySelectorAll("header .vp-hdrbtn, header .hact, header .pill, header a, header button"), function(x){
    if(x===e) return; var r=x.getBoundingClientRect(); if(r.width>0 && r.height>0 && r.top>=b.bottom-1 && (below===null || r.top<below)) below=Math.round(r.top); });
  return JSON.stringify({shown:true, top:Math.round(b.top), bottom:Math.round(b.bottom), h:Math.round(b.height), onscreen:b.top>=0 && b.bottom<=innerHeight, hit:!!t && (t===e || e.contains(t)), nextRowTop:below});
})()'''


def navlink(r, sid, tag):
    """"< Play": on screen and its centre tap lands on it. KNOWN LIMIT (798.D review SHOULD 2): its 44px invisible hit area is shared with the
    header pills on the row under it (35px at 360/375), so only the CENTRE tap is asserted, never the 44px. Printed, not asserted."""
    n = r.json(sid, NAV)
    if not n.get('shown'):
        print('  (%s: "< Play" is not shown in this state: nothing to check)' % tag); return
    ok(tag + ': "< Play" is wholly on screen and a tap on its centre lands on it', n['onscreen'] and n['hit'], n)
    if n.get('nextRowTop') is not None and n['nextRowTop'] - n['bottom'] < 14:
        print('  KNOWN LIMIT %s: "< Play" is %dpx tall and the header pills start %dpx under it (its 44px tap area is shared with them; only the centre tap is asserted)'
              % (tag, n['h'], n['nextRowTop'] - n['bottom']))


def fits(r, sid, state, first_has):
    for (w, h) in SIZES:
        size(r, sid, w, h)
        m = r.json(sid, MEASURE)
        tag = '%s at %dx%d' % (state, w, h)
        png(r, sid, 'bingo-host-%s-%dx%d.png' % (state, w, h))
        n, b, hd, f, s = m.get('next'), m.get('ball'), m.get('head'), m.get('first'), m.get('settings')
        ok(tag + ': the page is not scrolled and nothing runs off the side', m['sy'] == 0 and m['sw'] <= m['w'], m)
        ok(tag + ': Next number and the last ball are wholly on screen',
           bool(n) and bool(b) and n['top'] >= 0 and b['top'] >= 0 and n['bottom'] <= m['h'] and b['bottom'] <= m['h'], m)
        if state == 'claim' and h < 667:
            # KNOWN LIMIT (documented, claim state on a short phone only): the heading must be on screen and the claim line must START on
            # screen; its bottom may be under the fold (one short scroll, proven in claim_buttons below).
            under = bool(f) and f['bottom'] > m['h']
            ok(tag + ': the claim queue heading is on screen and its first line (%s) starts on screen (KNOWN LIMIT: it may end under the fold)' % first_has,
               bool(hd) and bool(f) and hd['top'] >= 0 and hd['bottom'] <= m['h'] and f['top'] < m['h'] and first_has in (m.get('firstText') or ''), m)
            if under: print('  KNOWN LIMIT %s: the claim line ends %dpx under the fold (one short scroll)' % (tag, f['bottom'] - m['h']))
        else:
            ok(tag + ': the claim queue heading and its first line (%s) are on screen' % first_has,
               bool(hd) and bool(f) and hd['top'] >= 0 and f['bottom'] <= m['h'] and first_has in (m.get('firstText') or ''), m)
        ok(tag + ': early calls are behind one closed "Settings" control', m['open'] is False and bool(m['summary'])
           and (m['summaryText'] or '').startswith('Settings') and m['early'] is None, m)
        st = m.get('stats') or []
        ok(tag + ': the Called, Pattern and Playing boxes show their values in full ("2 of 90", "One line"), nothing cut short',
           len(st) == 3 and all(not x['cut'] and x['inBox'] for x in st)
           and any(x['id'] == 'liveCount' and ' of 90' in x['text'] for x in st) and any(x['id'] == 'livePattern' and x['text'] == 'One line' for x in st), st)
        ok(tag + ': and that control sits below the claim queue, never above Next number',
           bool(s) and bool(m.get('queue')) and bool(n) and s['top'] >= m['queue']['bottom'] and s['top'] > n['bottom'], m)
        navlink(r, sid, tag)
        if state == 'claim': claim_buttons(r, sid, tag, w, h)


LONG_PATTERNS = ('Full house', 'Custom pattern', 'Four corners', 'Middle line', 'Bottom line')
LONG_SIZES = ((320, 568), (360, 640), (375, 667), (390, 844), (390, 664), (360, 672))
# 390x664 and 360x672 (round 2, 27 Nov 2026): what a real iPhone 12 to 16 (Safari, bars shown) and a Galaxy A (Chrome) give the page,
# not the device size. Both are 700 tall or less, so they get the short-phone blocks; the suite's other 390 row (390x844) never did.
# A venue's own pattern can be named up to 30 characters (#cpName maxlength="30"). Asserted: it stays inside its box and off the
# Playing box. Its fit (a 3 or 4 line name) is MEASURED and printed only: no venue runs one today and the brief covers the 5 names above.
VENUE_LONG = 'Postage stamp in every corner'

# One synchronous script: put the name in the Pattern box exactly as the console does ($("livePattern").textContent=patName(..)), then
# measure the painted TEXT (a Range over it, so a spill past the box edge is seen even with overflow:visible) against its own box and
# the Playing box, plus everything MEASURE reads. No await between the write and the read, so no re-render can slip in.
PATSET = r'''(function(name){
  var v=document.getElementById("livePattern"); v.textContent=name;
  var box=v.parentNode, pl=document.getElementById("livePlayers"), plBox=pl && pl.parentNode;
  var rg=document.createRange(); rg.selectNodeContents(v); var t=rg.getBoundingClientRect(), bx=box.getBoundingClientRect(), pb=plBox ? plBox.getBoundingClientRect() : null;
  var lines=Math.round(t.height/parseFloat(getComputedStyle(v).lineHeight||"18"));
  var m=JSON.parse(%s);
  m.pat={ text:v.textContent, sw:v.scrollWidth, cw:v.clientWidth, tl:Math.round(t.left), tr:Math.round(t.right), tb:Math.round(t.bottom),
    bl:Math.round(bx.left), br:Math.round(bx.right), bb:Math.round(bx.bottom), bh:Math.round(bx.height), pll:pb ? Math.round(pb.left) : null,
    fs:getComputedStyle(v).fontSize, ws:getComputedStyle(v).whiteSpace, lines:lines };
  return JSON.stringify(m);
})(%%s)''' % MEASURE


def long_patterns(r, sid, state, first_has):
    """Each long pattern name at each size: inside its box, off the Playing box, and the one-screen rows still hold."""
    for (w, h) in LONG_SIZES:
        size(r, sid, w, h)
        for name in LONG_PATTERNS + (VENUE_LONG,):
            m = r.json(sid, PATSET % json.dumps(name))
            tag = '%s, Pattern "%s" at %dx%d' % (state, name, w, h)
            p = m.get('pat') or {}
            n, b, hd, f = m.get('next'), m.get('ball'), m.get('head'), m.get('first')
            print('  measured %s: pattern %s %s lines=%s text %s-%s box %s-%s (h %s) Playing box from %s; claim line bottom %s of %s'
                  % (tag, p.get('fs'), p.get('ws'), p.get('lines'), p.get('tl'), p.get('tr'), p.get('bl'), p.get('br'), p.get('bh'), p.get('pll'),
                     f and f['bottom'], m['h']))
            ok(tag + ': the name stays inside its own box (never cut, never past its edge) and does not paint over the Playing box',
               p.get('text') == name and p['sw'] <= p['cw'] + 1 and p['tl'] >= p['bl'] - 1 and p['tr'] <= p['br'] + 1 and p['tb'] <= p['bb'] + 1
               and p.get('pll') is not None and p['tr'] <= p['pll'], p)
            if state == 'claim':
                bt = r.json(sid, BTNS)
                print('  measured %s: Confirm winner bottom %s, Play on bottom %s of %s' % (tag, (bt.get('confirm') or {}).get('bottom'), (bt.get('play') or {}).get('bottom'), bt.get('ih')))
            if name == VENUE_LONG:
                # Round 2: asserted through the bounded KNOWN LIMIT path (a 3 or 4 line name may cost one short scroll, never more)
                bounded_fit(r, sid, tag, state, first_has, w, h)
                if state == 'claim':
                    ok(tag + ': CONTROL: the 30-character name was still in the Pattern box when it was measured',
                       r.ask(sid, 'document.getElementById("livePattern").textContent') == name)
                continue
            # The long-name rows are STRICT from 640 tall (360x640 fits with "One line", so a long name must not cost it); the KNOWN LIMIT is 320x568 only
            if state == 'claim' and h < 640:
                line_ok = bool(hd) and bool(f) and hd['top'] >= 0 and hd['bottom'] <= m['h'] and f['top'] < m['h']
                what = 'the claim heading is on screen and its first line (%s) starts on screen (KNOWN LIMIT: it may end under the fold)' % first_has
            else:
                line_ok = bool(hd) and bool(f) and hd['top'] >= 0 and f['bottom'] <= m['h']
                what = 'the claim heading and its first line (%s) are on screen' % first_has
            ok(tag + ': no scroll, nothing off the side, Next number and the last ball wholly on screen, and ' + what,
               m['sy'] == 0 and m['sw'] <= m['w'] and bool(n) and bool(b) and n['top'] >= 0 and b['top'] >= 0
               and n['bottom'] <= m['h'] and b['bottom'] <= m['h'] and line_ok and first_has in (m.get('firstText') or ''), m)
            if state == 'claim':
                claim_buttons(r, sid, tag, w, h, strict_h=640)
                ok(tag + ': CONTROL: the long name was still in the Pattern box when Confirm winner / Play on were measured',
                   r.ask(sid, 'document.getElementById("livePattern").textContent') == name)
            png(r, sid, 'bingo-host-%s-pattern-%s-%dx%d.png' % (state, name.lower().replace(' ', '-'), w, h))
    r.ask(sid, 'document.getElementById("livePattern").textContent="One line"; window.scrollTo(0,0); true'); time.sleep(0.3)


def bounded_fit(r, sid, tag, state, first_has, w, h):
    """THE BOUNDED KNOWN LIMIT PATH, for venue text that can run long (a venue's own 30-character pattern name, a long prize):
    no sideways scroll; Next number and the last ball wholly on screen with NO scroll; the claim heading and its first line wholly on
    screen with no scroll or after ONE short scroll (<= SHORT_SCROLL px); with a claim waiting, Confirm winner / Play on the same with
    nothing over them (claim_buttons' KNOWN LIMIT path at every size). Anything needing more scroll, or covered, is a FAIL."""
    r.ask(sid, 'window.scrollTo(0,0); true'); time.sleep(0.3)
    m = r.json(sid, MEASURE)
    n, b = m.get('next'), m.get('ball')
    ok(tag + ': KNOWN LIMIT path: nothing runs off the side, and Next number and the last ball are wholly on screen with no scroll',
       m['sy'] == 0 and m['sw'] <= m['w'] and bool(n) and bool(b) and n['top'] >= 0 and b['top'] >= 0 and n['bottom'] <= m['h'] and b['bottom'] <= m['h'], m)
    hd, f = m.get('head'), m.get('first')
    def whole(mm):
        hh, ff = mm.get('head'), mm.get('first')
        return bool(hh) and bool(ff) and hh['top'] >= 0 and ff['top'] >= 0 and hh['bottom'] <= mm['h'] and ff['bottom'] <= mm['h'] and first_has in (mm.get('firstText') or '')
    if whole(m):
        good, saw = True, m
    else:
        r.ask(sid, 'window.scrollTo(0,%d); true' % SHORT_SCROLL); time.sleep(0.4)
        m2 = r.json(sid, MEASURE)
        print('  KNOWN LIMIT %s: the claim line ends at %s of %s at scroll 0: one short scroll (<= %dpx) is needed (scrolled %spx)'
              % (tag, f and f['bottom'], m['h'], SHORT_SCROLL, m2.get('sy')))
        good, saw = 0 < m2['sy'] <= SHORT_SCROLL and whole(m2), [m, m2]
        r.ask(sid, 'window.scrollTo(0,0); true'); time.sleep(0.3)
    ok(tag + ': KNOWN LIMIT path: the claim heading and its first line (%s) are wholly on screen, with no scroll or after ONE short scroll (<= %dpx)'
       % (first_has, SHORT_SCROLL), good, saw)
    if state == 'claim':
        claim_buttons(r, sid, tag, w, h, strict_h=10 ** 6)


# A LONG PRIZE (round 2, 27 Nov 2026): the prize box on the setup screen has no length limit and the console paints it in the
# "Playing for ..." line on every render ($("prizeLine2").innerHTML="Playing for <b>"+esc(G.prize)+"</b>"). Written here the same way,
# with the widest built-in pattern name in the Pattern box, in one synchronous script, then measured: the whole prize is shown (it may
# wrap, never cut, nothing off the side), and the rest goes through bounded_fit.
LONG_PRIZE = '$100 bar tab, a meat tray and a bottle of wine'
PRIZESET = r'''(function(prize, pat){
  document.getElementById("livePattern").textContent=pat;
  var l=document.getElementById("prizeLine2"); l.innerHTML="Playing for <b></b>"; l.querySelector("b").textContent=prize;
  var rg=document.createRange(); rg.selectNodeContents(l); var t=rg.getBoundingClientRect(), b=l.getBoundingClientRect();
  var m=JSON.parse(%s);
  m.prize={ text:l.textContent, sw:l.scrollWidth, cw:l.clientWidth, tl:Math.round(t.left), tr:Math.round(t.right), tb:Math.round(t.bottom),
    bl:Math.round(b.left), br:Math.round(b.right), bb:Math.round(b.bottom), lines:Math.round(t.height/parseFloat(getComputedStyle(l).lineHeight||"20")),
    vis:!!(l.checkVisibility ? l.checkVisibility() : true), ws:getComputedStyle(l).whiteSpace, ov:getComputedStyle(l).overflow };
  return JSON.stringify(m);
})(%%s, %%s)''' % MEASURE


def long_prize(r, sid, state, first_has):
    """A long prize with "Custom pattern" at each long-name size: the whole prize shows, and the bounded KNOWN LIMIT path holds."""
    for (w, h) in LONG_SIZES:
        size(r, sid, w, h)
        m = r.json(sid, PRIZESET % (json.dumps(LONG_PRIZE), json.dumps('Custom pattern')))
        tag = '%s, a long prize ("%s") with Pattern "Custom pattern" at %dx%d' % (state, LONG_PRIZE, w, h)
        p = m.get('prize') or {}
        f = m.get('first')
        print('  measured %s: prize line %s lines, text %s-%s in %s-%s, bottom %s; claim line bottom %s of %s'
              % (tag, p.get('lines'), p.get('tl'), p.get('tr'), p.get('bl'), p.get('br'), p.get('tb'), f and f['bottom'], m['h']))
        ok(tag + ': the whole prize is shown in "Playing for ..." (it may wrap; never cut, never past its line or off the side)',
           p.get('text') == 'Playing for ' + LONG_PRIZE and p.get('vis') is True and p['sw'] <= p['cw'] + 1 and p['tl'] >= p['bl'] - 1
           and p['tr'] <= p['br'] + 1 and p['tb'] <= p['bb'] + 1 and p['tl'] >= 0 and p['tr'] <= m['w'], p)
        bounded_fit(r, sid, tag, state, first_has, w, h)
        ok(tag + ': CONTROL: the long prize and the long pattern name were still shown when the rest was measured',
           r.ask(sid, 'document.getElementById("prizeLine2").textContent+"|"+document.getElementById("livePattern").textContent')
           == 'Playing for ' + LONG_PRIZE + '|Custom pattern')
        png(r, sid, 'bingo-host-%s-long-prize-%dx%d.png' % (state, w, h))
    r.ask(sid, ('(function(){ var l=document.getElementById("prizeLine2"); l.innerHTML="Playing for <b></b>"; l.querySelector("b").textContent="Meat tray";'
                ' document.getElementById("livePattern").textContent="One line"; window.scrollTo(0,0); return true; })()')); time.sleep(0.3)


def call_one(r, host):
    """Next number, as the host taps it: a tap while the last ball is still settling is let go, so tap again every 2 s."""
    before = r.ask(host, HOST_N) or 0
    for _ in range(8):
        click(r, host, 'nextBtn')
        if r.until(host, HOST_N + '>%d' % before, 2) is True: break
    return r.ask(host, HOST_N) or 0


def play():
    print('\nTHE BINGO HOST CONSOLE ON A PHONE (a real night, early calls allowed)')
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
                     '$("paidSel").value="";$("paidSel").dispatchEvent(new Event("change"));$("cardsSel").value="1";'
                     '$("allowEarlyChk").checked=true;$("allowEarlyChk").dispatchEvent(new Event("change"));true'))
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
        ok('CONTROL: the phone joins', r.until(ph, '!document.getElementById("vWait").classList.contains("hidden")', 25) is True,
           r.ask(ph, 'document.body.innerText.replace(/\\s+/g," ").slice(0,160)'))
        time.sleep(1)
        for _ in range(3):
            click(r, host, 'startBtn')
            if r.until(host, '!document.getElementById("liveBlock").classList.contains("hidden")', 15) is True: break
        ok('CONTROL: the game is on and the phone holds its ticket',
           r.until(ph, '!document.getElementById("vCard").classList.contains("hidden")', 60) is True, r.ask(host, ERRT))
        call_one(r, host); call_one(r, host)
        ok('CONTROL: two balls are called', (r.ask(host, HOST_N) or 0) >= 2, r.ask(host, HOST_N))
        time.sleep(1)
        fits(r, host, 'calling', 'No claims yet')
        long_patterns(r, host, 'calling', 'No claims yet')
        long_prize(r, host, 'calling', 'No claims yet')

        # THE SWITCH STILL WORKS FROM THERE
        size(r, host, 390, 844)
        r.ask(host, '(function(){ var s=document.querySelector("#hostSettings summary"); if(s) s.click(); return true; })()'); time.sleep(0.5)
        r.ask(host, '(function(){ var e=document.getElementById("hostSettings"); if(e) e.scrollIntoView({block:"start"}); return true; })()'); time.sleep(0.4)
        s = r.json(host, '(function(){ var e=document.getElementById("allowEarlyLive"), b=e.getBoundingClientRect(), hs=document.getElementById("hostSettings");'
                         'return JSON.stringify({open:!!hs && hs.open, on:b.height>0 && b.top>=0 && b.bottom<=innerHeight && !!e.checkVisibility(), ticked:e.checked}); })()')
        ok('opened, the Settings show "Allow early BINGO calls" on screen, ticked as set before the game',
           s.get('open') is True and s.get('on') is True and s.get('ticked') is True, s)
        png(r, host, 'bingo-host-settings-open-390x844.png')
        r.ask(host, 'document.getElementById("allowEarlyLive").click(); true'); time.sleep(0.4)
        off = r.ask(host, 'document.getElementById("allowEarlyChk").checked')
        r.ask(host, 'document.getElementById("allowEarlyLive").click(); true'); time.sleep(0.4)
        on = r.ask(host, 'document.getElementById("allowEarlyChk").checked')
        ok('a tap there turns early calls off for the whole game (the setup box follows), and a second tap back on', off is False and on is True, [off, on])
        r.ask(host, 'var hs=document.getElementById("hostSettings"); if(hs) hs.open=false; window.scrollTo(0,0); true'); time.sleep(0.4)

        # A CLAIM IN THE QUEUE: the phone calls BINGO early (allowed), so it lands with the host
        r.ask(ph, 'document.getElementById("bingoBtn").click(); true')
        ok('CONTROL: the phone\'s BINGO call reaches the claim queue',
           r.until(host, 'document.querySelectorAll("#claimQueue .claimcard").length>=1', 25) is True,
           r.ask(host, 'document.getElementById("claimQueue").innerText.slice(0,200)'))
        time.sleep(1.2)
        fits(r, host, 'claim', 'Ann')
        long_patterns(r, host, 'claim', 'Ann')
        long_prize(r, host, 'claim', 'Ann')
        ok('no script errors on the console', r.ask(host, 'window.__errs.length') == 0, r.ask(host, 'JSON.stringify(window.__errs)'))
        r.close_tab(ptid); r.close_tab(tid)
    finally:
        r.close()


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('bingo-console-fits-phone-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    if SHOTS: os.makedirs(SHOTS, exist_ok=True)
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
