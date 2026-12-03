#!/usr/bin/env python3
"""THE TRIVIA CONSOLE, ONE SCREEN PER MOMENT, PLAYED IN CHROME (Jobs row 233, Dean 3 Dec 2026: look A with the press and
hold to end from look C; the main button at the bottom right for the right thumb; on a tablet a leaderboard panel the
host can hide, remembered on the device). Spec: venue-enrich/builds/row-233-console-3dec.md; review checks (a) to (h):
venue-enrich/builds/review-233-console-3dec.md.

The logic is held by tools/test-trivia-console-233.js (jsc, fake timers). This suite PLAYS it: the real trivia console,
the venue's own /tv and two real phones on the browser rig (tools/browser-rig/rig.py: the real game Worker in jsc, a
stand-in database, realtime between windows), with real CDP touches and keys:

  a. at 320x568, 360x640, 375x667, 390x844, 820x1180, 1180x820 and 1024x768, on the Round armed moment and the question:
     the page is not scrolled, nothing runs off the side, and the LAST thing on the stage ends above the bar's top; at
     320x568 and 375x667 the Next up card is wholly on screen above the bar with no scrolling (review M3)
  b. the main button is the bar's bottom right: its right edge within 24 px of the window and its bottom within 40 px, at
     every size, on the setup, lobby, armed and question moments, and on a tablet with the panel shown and hidden
  c. End round is a press and hold: a 150 ms tap ends nothing and shows "Hold the button to end the round"; held 1 s and
     slid off ends nothing; held 1 s and let go ends nothing; held while the moment repaints under it (the answer revealed
     mid-hold) and let go ends nothing, and the waiting repaint then shows (review M1)
  d. Enter on End round (a keyboard: no pointer) asks "End the whole quiz now?"; Cancel leaves the quiz running
  e. tablet: Hide scores hides the panel and the stage takes the width; a reload keeps it hidden; Show scores brings it
     back; a browser that blocks storage still hides and shows it (review S4)
  f. the right answer is not marked on the question until the host holds "Hold here to peek"; the TV and a phone never
     show it before Reveal; the big winner check PIN shows on the console's end of the game and never on the TV
  g. the end of the night: while the TV waits or reveals the winners, "Start a new round" (one tap ends the night) is
     never in the bar, so never at the bottom right (review M2); once the whole leaderboard is up it is the main button
  h. a long press on the hold opens no context menu and selects no text
  plus: Close lobby sits at least 24 px from Start round (review S3).

WRITTEN 3 Dec 2026 and NOT RUN by its builder (no Chrome in the build session): main runs it before the release.

PNG screenshots go to $VP_SHOTS when it is set. Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait) and never
clears anybody else's.

    VP_SHOTS=/some/dir python3 tools/trivia-console-233-in-chrome.test.py
"""
import base64, json, os, re, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
SHOTS = os.environ.get('VP_SHOTS', '')
ran = bad = 0
R = None
SET = '5e75e75e-0000-4000-8000-000000000233'
PHONES = ((320, 568), (360, 640), (375, 667), (390, 844))
TABLETS = ((820, 1180), (1180, 820), (1024, 768))
SIZES = PHONES + TABLETS
NQ = 3
QS = [
    ('In Irish legend, the giant Finn McCool is said to have created Lough Neagh, the largest lake in the British Isles. '
     'In which country is Lough Neagh?', ['Northern Ireland', 'Scotland', 'Wales', 'Republic of Ireland'], 0),
    ('Australia has hosted the Summer Olympics twice, in 1956 and in 2000, when over 10,000 athletes came. '
     'Which Australian city hosted the 2000 Olympics?', ['Melbourne', 'Sydney', 'Brisbane', 'Perth'], 1),
    ('Which animal is on the Australian coat of arms with the emu?', ['Koala', 'Kangaroo', 'Wombat', 'Platypus'], 1),
]   # every question has a Next up card behind it but the last; the Worker draws the order


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:500]))
    sys.stdout.flush()
    if not cond: bad += 1


def js(sid, expr, wait=8): return R.ask(sid, expr, wait)
def jj(sid, expr): return R.json(sid, expr, {})
def text(sid): return js(sid, 'document.body.innerText.replace(/\\s+/g," ").slice(0,300)')
def tap(sid, el_id): js(sid, 'setTimeout(function(){ var b=document.getElementById(%s); if(b) b.click(); }, 0); true' % json.dumps(el_id))
def click_text(sid, t):
    return js(sid, '(function(){ var b=[].filter.call(document.querySelectorAll("button"),function(x){ return x.textContent.trim()===%s && x.getBoundingClientRect().height>0; })[0]; if(!b) return false; b.click(); return true; })()' % json.dumps(t))
def has_btn(t):
    return '!![].filter.call(document.querySelectorAll("button"),function(x){ return x.textContent.trim()===%s && x.getBoundingClientRect().height>0; })[0]' % json.dumps(t)


ERRT = '((document.getElementById("hostErrText")||{}).textContent||"")'
LOBBY = '(function(){var e=document.getElementById("cancelLobbyBtn"); return !!e && e.style.display!=="none";})()'
TAKEOVER = '(function(){var b=document.getElementById("vpTakeoverGo"); if(b){ b.click(); return true; } return false;})()'
ASKGO = '(function(){var b=document.getElementById("vpAskGo"); if(b && b.getBoundingClientRect().height>0){ b.click(); return true; } return false;})()'
ACCEPT = ('(function(){var b=[].slice.call(document.querySelectorAll("button")).filter(function(x){ return x.offsetParent!==null && '
          '/I understand|Accept|Start as a free/i.test(x.textContent); })[0]; if(b) b.click(); return !!b;})()')
JOIN_FORM = '(function(){var n=document.getElementById("nameIn"), b=document.getElementById("joinBtn"); return !!n && !!b && n.offsetParent!==null && b.offsetParent!==null;})()'
FRAME = 'document.getElementById("gameFrame")'
F_TEXT = '(function(f){ try{ return f.contentDocument.body.innerText.replace(/\\s+/g," "); }catch(e){ return ""; } })(%s)' % FRAME
F_HTML = '(function(f){ try{ return f.contentDocument.documentElement.outerHTML; }catch(e){ return ""; } })(%s)' % FRAME
ENDED = '(/Round finished|The winners are on the big screen/.test(document.getElementById("runBody").innerText) || ' + has_btn('Open lobby') + ')'


def answer_dialogs(sid, rounds=3):
    for _ in range(rounds):
        time.sleep(0.8)
        if not (js(sid, TAKEOVER) or js(sid, ASKGO) or js(sid, ACCEPT)): break


def size(sid, w, h):
    R.B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 2, 'mobile': w < 768}, session=sid)
    js(sid, 'window.scrollTo(0,0); true')
    time.sleep(0.5)
    R.B.evaluate(sid, '(function(){ return new Promise(function(r){ requestAnimationFrame(function(){ requestAnimationFrame(function(){ r(1); }); }); }); })()', 4, await_promise=True)


def png(sid, name):
    if not SHOTS: return
    try:
        d = R.B.call('Page.captureScreenshot', {'format': 'png'}, session=sid)
        with open(os.path.join(SHOTS, name + '.png'), 'wb') as f: f.write(base64.b64decode(d['data']))
    except Exception as e:
        print('  (screenshot %s not saved: %s)' % (name, e))


# The bar, the button at its bottom right, the last thing on the stage and the Next up card, in the host's viewport.
MEASURE = r'''(function(){
  function R(e){ if(!e) return null; var b=e.getBoundingClientRect(); if(!(b.width>0 && b.height>0)) return null; return {top:Math.round(b.top), bottom:Math.round(b.bottom), left:Math.round(b.left), right:Math.round(b.right)}; }
  var rb=document.getElementById("runBar"), sb=document.getElementById("startBar");
  var bar=(rb && R(rb)) ? rb : sb;
  var btns=bar ? [].filter.call(bar.querySelectorAll(":scope > button"), function(b){ return !!R(b); }) : [];
  btns.sort(function(a,b){ var x=a.getBoundingClientRect(), y=b.getBoundingClientRect(); return (x.right-y.right) || (x.bottom-y.bottom); });
  var br=btns[btns.length-1]||null;
  var body=document.getElementById("runBody"), last=null;
  if(body){ var k=[].filter.call(body.children, function(c){ return c.id!=="runBar" && !!R(c); }); last=k[k.length-1]||null; }
  var de=document.documentElement;
  return JSON.stringify({ w:innerWidth, h:innerHeight, sy:Math.round(scrollY||0), sw:Math.max(de.scrollWidth, document.body.scrollWidth), sh:Math.max(de.scrollHeight, document.body.scrollHeight),
    bar:R(bar), barId: bar ? bar.id : null, br:R(br), brId: br ? (br.id||"") : null, brText: br ? br.textContent.replace(/\s+/g," ").trim() : null,
    brGhost: br ? br.classList.contains("ghost") : null, last:R(last), lastWhat: last ? (last.id||last.className) : null,
    nextup:R(body && body.querySelector(".nextup")), panel:R(document.getElementById("sidePanel")), stage:R(document.getElementById("runBody")) });
})()'''


def bottom_right(m, want):
    b = m.get('br') or {}
    return bool(b) and m.get('brText', '').startswith(want) and m['w'] - b['right'] <= 24 and m['h'] - b['bottom'] <= 40


def fits(sid, state, want, sizes, nextup_at=()):
    for (w, h) in sizes:
        size(sid, w, h)
        m = jj(sid, MEASURE)
        tag = '%s at %dx%d' % (state, w, h)
        png(sid, 'c233-%s-%dx%d' % (state, w, h))
        last, bar = m.get('last'), m.get('bar')
        # (the page keeps 120 px under the stage for the bar, so its scrollHeight is printed, not judged: what matters is that the
        # host never has to scroll to see the moment, i.e. the stage's last element ends above the bar with the page at the top)
        ok(tag + ': (a) not scrolled, nothing sideways, the last thing on the stage (%s) ends above the bar' % m.get('lastWhat'),
           m['sy'] == 0 and m['sw'] <= m['w'] and bool(last) and bool(bar) and last['bottom'] <= bar['top'] + 1, m)
        ok(tag + ': (b) "%s" is the bottom right of the bar (right edge within 24 px, bottom within 40 px)' % want, bottom_right(m, want), m)
        if (w, h) in nextup_at:
            nu = m.get('nextup')
            ok(tag + ': (a, M3) the Next up card is wholly on screen above the bar, no scrolling', bool(nu) and bool(bar) and nu['top'] >= 0 and nu['bottom'] <= bar['top'] + 1 and m['sy'] == 0, m)


# ---- real touches (CDP), so pointer events come as a finger makes them ----
def center(sid, expr):
    return jj(sid, '(function(e){ if(!e) return null; var b=e.getBoundingClientRect(); return JSON.stringify({x:Math.round(b.left+b.width/2), y:Math.round(b.top+b.height/2), r:Math.round(b.right), b:Math.round(b.bottom), t:Math.round(b.top)}); })(%s)' % expr)


def touch(sid, kind, x=0, y=0):
    R.B.call('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [] if kind == 'touchEnd' else [{'x': x, 'y': y}]}, session=sid)


def press(sid, expr, ms, slide_to=None, during=None):
    p = center(sid, expr)
    if not p: return False
    touch(sid, 'touchStart', p['x'], p['y'])
    t0 = time.time()
    if during: time.sleep(0.2); during()
    if slide_to:
        time.sleep(max(0, ms / 1000.0 - (time.time() - t0)))
        touch(sid, 'touchMove', slide_to[0], slide_to[1]); time.sleep(0.1)
    else:
        time.sleep(max(0, ms / 1000.0 - (time.time() - t0)))
    touch(sid, 'touchEnd')
    return True


HOLDBTN = '[].filter.call(document.querySelectorAll("#runBar .vp-press"), function(b){ return b.getBoundingClientRect().height>0; })[0]'


def setup():
    global R
    import rig
    R = rig.Rig(host_pages=('/app/trivia/host.html',))
    W = R.W
    V = W.info['venue']
    row = {'id': SET, 'title': 'Pub Classics', 'question_count': NQ, 'visibility': 'public', 'owner_venue_id': V, 'status': 'active'}
    R.db['vp_question_sets'] = [dict(row)]
    W.seed('vp_question_sets', [dict(row)])
    W.seed('vp_questions', [{'id': 'q-%d' % (i + 1), 'set_id': SET, 'seq': i + 1, 'question': q[0], 'text': q[0], 'options': q[1], 'correct_index': q[2]}
                            for i, q in enumerate(QS)])
    W.ask('POST', '/host/gaming/declare', {'venue_id': V, 'format': 'trivia', 'state': 'QLD', 'category_claimed': 'test rig'}, {})
    W.seed('vp_venue_screen', [{'venue_id': V, 'slug': W.info['slug'], 'slides': [], 'logo_url': None}], replace=True)
    W.seed('vp_venue_settings', [{'venue_id': V, 'game_prefs': {'trivia': {'buzzer': False, 'count': NQ, 'time_s': 60, 'speed_bonus': True}}}], replace=True)
    _, tv = R.open('/tv?venue=' + W.info['slug'], width=1280, height=720)
    ok('CONTROL: the TV loads', R.until(tv, 'document.readyState==="complete"', 40) is True)
    _, host = R.open('/app/trivia/host.html?venue=' + V, width=390, height=844)
    R.B.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5}, session=host)
    ok('CONTROL: the trivia console loads', R.until(host, 'document.readyState==="complete" && !!document.getElementById("startBtn") && !document.getElementById("startBtn").disabled', 40) is True, text(host))
    time.sleep(2)
    js(host, 'document.getElementById("cfgCount").value="%d"; document.getElementById("cfgCount").dispatchEvent(new Event("input")); true' % NQ)
    js(host, '(function(){ var b=document.querySelector(\'#cfgAutoReveal [data-v="off"]\'); if(b) b.click(); return true; })()')   # the answer goes up only on Reveal
    return W, tv, host


def join(names):
    phones = []
    for tag, name in names:
        _, ph = R.open('/play?room=' + R.W.info['code'], width=390, height=844)
        ok('CONTROL: phone %s reaches the join form' % name, R.until(ph, JOIN_FORM + ' && !document.getElementById("joinBtn").disabled', 90) is True, text(ph))
        time.sleep(0.8)
        js(ph, 'document.getElementById("nameIn").value=%s; document.getElementById("joinBtn").click(); true' % json.dumps(name))
        R.until(ph, '!' + JOIN_FORM, 20)
        phones.append((name, ph))
    return phones


def seed_board(points):
    W = R.W
    def table(name):
        with W.lock:
            W.p.stdin.write(json.dumps({'table': name}) + '\n'); W.p.stdin.flush()
            return json.loads(W.p.stdout.readline())['body']
    gs = [g for g in table('vp_games') if g.get('format') == 'trivia']
    gid = gs[-1]['id'] if gs else None
    sid = gs[-1].get('session_id') if gs else None
    rows = [{'game_id': gid, 'player_id': p.get('id'), 'display_name': p.get('display_name'), 'points': points.get(p.get('display_name'), 0)}
            for p in table('vp_players') if p.get('session_id') == sid]
    W.seed('v_vp_trivia_leaderboard', rows, replace=True)
    return rows


def reveal_now(host):
    click_text(host, 'Reveal answer')
    if R.until(host, has_btn('Next question') + ' || ' + has_btn('Reveal leaderboard'), 6) is not True:
        click_text(host, 'Reveal answer')
    return R.until(host, has_btn('Next question') + ' || ' + has_btn('Reveal leaderboard'), 25) is True


def play():
    print('\nTHE TRIVIA CONSOLE, ONE SCREEN PER MOMENT (a real room, real touches)')
    W, tv, host = setup()

    # SETUP: Open lobby at the bottom right
    for (w, h) in ((390, 844), (820, 1180), (1180, 820)):
        size(host, w, h)
        m = jj(host, MEASURE)
        ok('setup at %dx%d: (b) "Open lobby" is the bottom right of the start bar' % (w, h), bottom_right(m, 'Open lobby'), m)

    tap(host, 'startBtn'); answer_dialogs(host)
    ok('CONTROL: the lobby is open', R.until(host, LOBBY, 20) is True, js(host, ERRT))
    phones = join((('A', 'Quiz Wizards'), ('B', 'Slow Coaches')))

    # LOBBY: Start round bottom right; Close lobby at its left, 24 px or more away (S3)
    for (w, h) in ((390, 844), (820, 1180), (1180, 820)):
        size(host, w, h)
        m = jj(host, MEASURE)
        ok('lobby at %dx%d: (b) "Start round" is the bottom right of the start bar' % (w, h), bottom_right(m, 'Start round'), m)
        g = jj(host, '(function(){ var a=document.getElementById("cancelLobbyBtn").getBoundingClientRect(), b=document.getElementById("startBtn").getBoundingClientRect(); return JSON.stringify({gap:Math.round(b.left-a.right), cl:Math.round(a.right), sr:Math.round(b.left), same:Math.abs(a.top-b.top)<4}); })()')
        ok('lobby at %dx%d: (S3) Close lobby sits at the left of Start round, at least 24 px away' % (w, h), g.get('same') is True and (g.get('gap') or 0) >= 24, g)
    png(host, 'c233-lobby')

    # ROUND ARMED
    size(host, 390, 844)
    tap(host, 'startBtn'); answer_dialogs(host)
    ok('CONTROL: the round starts: First question', R.until(host, has_btn('First question'), 30) is True, js(host, ERRT))
    fits(host, 'ready', 'First question', SIZES)

    # THE QUESTION
    size(host, 390, 844)
    click_text(host, 'First question')
    ok('CONTROL: question 1 is up', R.until(host, has_btn('Reveal answer'), 30) is True, js(host, ERRT))
    time.sleep(1.5)
    rows = seed_board({'Quiz Wizards': 900, 'Slow Coaches': 600})
    ok('CONTROL: the scores are on tonight\'s game (2 teams)', len(rows) == 2, rows)
    fits(host, 'question', 'Reveal answer', SIZES, nextup_at=((320, 568), (375, 667)))

    # (f) the answer, hidden until the host holds to peek; never on the TV or a phone before Reveal
    size(host, 390, 844)
    TICK = '(function(){ var c=document.querySelector("#runBody .opt.ans .ck"); return !!c && getComputedStyle(c).display!=="none" && c.getBoundingClientRect().height>0; })()'
    NUOK = '(function(){ var c=document.querySelector("#runBody .nuo.ok"); return c ? getComputedStyle(c).color : ""; })()'
    MUTED = '(function(){ var c=document.querySelector("#runBody .nuo:not(.ok)"); return c ? getComputedStyle(c).color : ""; })()'
    ok('(f) the question: no tick on the right answer, and Next up\'s right option looks like the others', js(host, TICK) is False and js(host, NUOK) == js(host, MUTED), [js(host, TICK), js(host, NUOK), js(host, MUTED)])
    p = center(host, 'document.getElementById("peekBtn")')
    seen = None
    if p:
        touch(host, 'touchStart', p['x'], p['y']); time.sleep(0.4)
        seen = js(host, TICK)
        touch(host, 'touchEnd'); time.sleep(0.3)
    ok('(f) holding "Hold here to peek" shows the tick; letting go hides it again', seen is True and js(host, TICK) is False, [p, seen, js(host, TICK)])
    tvt = js(tv, F_TEXT) or ''
    pht = [js(ph, 'document.body.innerText') or '' for _, ph in phones]
    ok('(f) before Reveal the TV and the phones show no right answer ("Correct answer", a tick)',
       'Correct answer' not in tvt and '✓' not in tvt and all('✓' not in t and 'correct' not in t.lower() for t in pht), [tvt[:200], [t[:120] for t in pht]])

    # (h) a long press: no context menu, no text selection
    h = jj(host, '(function(b){ if(!b) return null; var e=new MouseEvent("contextmenu",{bubbles:true,cancelable:true}); b.dispatchEvent(e); var s=getComputedStyle(b);'
                 'return JSON.stringify({prevented:e.defaultPrevented, sel:s.userSelect||s.webkitUserSelect, ta:s.touchAction}); })(%s)' % HOLDBTN)
    ok('(h) End round: a long press opens no menu (contextmenu prevented), selects no text, and the browser does not take the touch',
       bool(h) and h.get('prevented') is True and h.get('sel') == 'none' and h.get('ta') == 'none', h)

    # (c) the hold
    HINT = '(function(h){ return !!h && h.classList.contains("on") && h.textContent.trim(); })(document.getElementById("holdHint"))'
    press(host, HOLDBTN, 150); time.sleep(0.4)
    ok('(c) a 150 ms tap on End round ends nothing: the question is still up', js(host, has_btn('Reveal answer')) is True and js(host, ENDED) is False, text(host))
    ok('(c) ... and the line "Hold the button to end the round" shows', js(host, HINT) == 'Hold the button to end the round', js(host, HINT))
    pb = center(host, HOLDBTN)
    press(host, HOLDBTN, 1000, slide_to=(pb['x'], max(1, pb['t'] - 160)) if pb else (10, 10)); time.sleep(2.0)
    ok('(c) held 1 s and slid off the button: nothing ends', js(host, has_btn('Reveal answer')) is True and js(host, ENDED) is False, text(host))
    press(host, HOLDBTN, 1000); time.sleep(2.0)
    ok('(c) held 1 s and let go: nothing ends, and the hint says how', js(host, has_btn('Reveal answer')) is True and js(host, ENDED) is False and js(host, HINT) == 'Hold the button to end the round', [text(host), js(host, HINT)])
    # M1: the moment repaints while the finger holds (the answer revealed under it), the finger lets go before 1.5 s
    mid = {}
    def reveal_under_finger():
        js(host, '(function(){ var b=document.getElementById("revealBtn"); if(b){ b.click(); setTimeout(function(){ var c=document.getElementById("revealBtn"); if(c) c.click(); }, 250); } return true; })()')
        time.sleep(0.7)
        mid['tv'] = 'Correct answer' in (js(tv, F_TEXT) or '')
        mid['held'] = js(host, '(function(b){ return !!b && b.isConnected; })(%s)' % HOLDBTN)
    press(host, HOLDBTN, 1150, during=reveal_under_finger); time.sleep(2.5)
    print('  (M1 diagnostic: the TV had the answer while the finger held: %s; the held button was still on the page: %s)' % (mid.get('tv'), mid.get('held')))
    ok('(c, M1) held while the moment repainted under it, let go at 1.15 s: nothing ends', js(host, ENDED) is False and js(host, 'document.body.innerText.indexOf("Players are joining")<0') is True, text(host))
    ok('(c, M1) ... and the waiting repaint shows once the finger is off: the reveal, Next question at the bottom right',
       R.until(host, has_btn('Next question'), 10) is True and bottom_right(jj(host, MEASURE), 'Next question'), jj(host, MEASURE))

    # (d) a keyboard: Enter asks, Cancel keeps the quiz
    js(host, '(function(b){ if(b) b.focus(); return true; })(%s)' % HOLDBTN)
    for t in ('keyDown', 'keyUp'):
        R.B.call('Input.dispatchKeyEvent', {'type': t, 'key': 'Enter', 'code': 'Enter', 'windowsVirtualKeyCode': 13}, session=host)
    ask = R.until(host, '(function(t){ return !!t && /End the whole quiz now\\?/.test(t.textContent); })(document.getElementById("vpAskT"))', 5)
    ok('(d) Enter on End round asks "End the whole quiz now?"', ask is True, text(host))
    js(host, '(function(b){ if(b) b.click(); return true; })(document.getElementById("vpAskCancel"))'); time.sleep(1.0)
    ok('(d) Cancel: the quiz is still running (Next question, nothing ended)', js(host, has_btn('Next question')) is True and js(host, ENDED) is False, text(host))

    # (e) the tablet panel: hide, reload, still hidden; show; storage blocked still works
    PANEL = '(function(){ var t=document.getElementById("boardToggle"), p=document.getElementById("sidePanel"), b=p.getBoundingClientRect(), s=document.getElementById("runBody").getBoundingClientRect();' \
            'return JSON.stringify({word:t.textContent.trim(), exp:t.getAttribute("aria-expanded"), shown:b.width>0 && b.height>0, stage:Math.round(s.width), w:innerWidth}); })()'
    size(host, 1180, 820)
    before = jj(host, PANEL)
    tap(host, 'boardToggle'); time.sleep(0.6)
    hid = jj(host, PANEL)
    ok('(e) iPad 1180: Hide scores hides the panel, the stage takes the width, the switch says "Show scores" (aria-expanded false)',
       before.get('shown') is True and hid.get('shown') is False and hid.get('word') == 'Show scores' and hid.get('exp') == 'false' and hid.get('stage', 0) > before.get('stage', 0) + 200, [before, hid])
    for (w, hh) in ((1180, 820), (820, 1180)):
        size(host, w, hh)
        ok('(b) iPad %dx%d, panel hidden: "Next question" is still the bottom right' % (w, hh), bottom_right(jj(host, MEASURE), 'Next question'), jj(host, MEASURE))
    size(host, 1180, 820)
    R.B.call('Page.reload', {'ignoreCache': False}, session=host)
    time.sleep(3); answer_dialogs(host)
    R.until(host, has_btn('Next question'), 30)
    ok('(e) after a reload the panel is still hidden on this device', R.until(host, '(function(){ var p=document.getElementById("sidePanel").getBoundingClientRect(); return p.width===0 && document.getElementById("boardToggle").textContent.trim()==="Show scores"; })()', 10) is True, jj(host, PANEL))
    tap(host, 'boardToggle'); time.sleep(0.6)
    ok('(e) Show scores brings the panel back', jj(host, PANEL).get('shown') is True, jj(host, PANEL))
    js(host, '(function(){ var S=Storage.prototype, g=S.getItem, s=S.setItem; window.__c233=[g,s];'
             'S.getItem=function(k){ if(k==="vpTriviaBoardPanel") throw new Error("blocked"); return g.apply(this, arguments); };'
             'S.setItem=function(k,v){ if(k==="vpTriviaBoardPanel") throw new Error("blocked"); return s.apply(this, arguments); }; return true; })()')
    tap(host, 'boardToggle'); time.sleep(0.6)
    off = jj(host, PANEL)
    tap(host, 'boardToggle'); time.sleep(0.6)
    on = jj(host, PANEL)
    ok('(e, S4) storage blocked: Hide scores still hides the panel and Show scores brings it back', off.get('shown') is False and on.get('shown') is True, [off, on])
    js(host, '(function(){ var S=Storage.prototype; S.getItem=window.__c233[0]; S.setItem=window.__c233[1]; return true; })()')
    size(host, 390, 844)

    # on to the last question
    for n in range(2, NQ + 1):
        click_text(host, 'Next question')
        ok('CONTROL: question %d is up' % n, R.until(host, has_btn('Reveal answer'), 30) is True, js(host, ERRT))
        time.sleep(1.0)
        ok('CONTROL: question %d is revealed' % n, reveal_now(host), [text(host), js(host, ERRT)])

    # (g) the end of the night: Start a new round never in the bar while the TV waits or reveals
    ok('CONTROL: the last reveal offers Reveal leaderboard', js(host, has_btn('Reveal leaderboard')) is True, text(host))
    click_text(host, 'Reveal leaderboard')
    SAMPLE = ('(function(){ var bar=document.getElementById("runBar"), a=document.getElementById("finAgain"), s=document.getElementById("finSkip"), g=document.getElementById("finGo");'
              'var inBar=!!(a && bar && bar.contains(a)); return JSON.stringify({skip:!!s, go:!!g, againInBar:inBar, again:!!a}); })()')
    samples, t_end = [], time.time() + 40
    while time.time() < t_end:
        s = jj(host, SAMPLE)
        samples.append(s)
        if s.get('go') and not any(x.get('tapped') for x in samples):
            tap(host, 'finGo'); samples.append({'tapped': True})
        if s.get('skip') and sum(1 for x in samples if x.get('skip')) >= 12: break
        time.sleep(0.25)
    rev = [x for x in samples if x.get('skip')]
    ok('CONTROL: the console saw the TV reveal the winners (Show the whole leaderboard now)', len(rev) > 0, samples[-6:])
    bad_s = [x for x in samples if (x.get('skip') or x.get('go')) and x.get('againInBar')]
    ok('(g, M2) while the TV waits or reveals, "Start a new round" is never in the bar (%d samples)' % len(samples), len(bad_s) == 0 and any(x.get('again') for x in rev), bad_s[:3] or samples[-3:])
    m = jj(host, MEASURE)
    ok('(g, M2) during the reveal the bottom right of the bar is "Show the whole leaderboard now", nothing that ends the night', m.get('brId') == 'finSkip', m)
    png(host, 'c233-finale-reveal')
    # (f) the PIN, big on the console's end of the game, never on the TV
    pin = jj(host, '(function(e){ if(!e) return null; var b=e.getBoundingClientRect(); return JSON.stringify({t:e.textContent, h:b.height>0 && !e.classList.contains("hidden"), fs:parseFloat(getComputedStyle(e).fontSize)}); })(document.getElementById("endPin"))')
    digits = (re.search(r'PIN (\d{4})', (pin or {}).get('t') or '') or [None, None])[1]
    ok('(f) the winner check PIN is big (22 px or more) on the console\'s end of the game', bool(pin) and pin.get('h') is True and bool(digits) and pin.get('fs', 0) >= 22, pin)
    ok('(f) ... and the TV never has it', bool(digits) and digits not in (js(tv, F_HTML) or '') and digits not in (js(tv, 'document.documentElement.outerHTML') or ''), digits)
    tap(host, 'finSkip')
    R.until(host, '!document.getElementById("finSkip")', 12)
    time.sleep(0.6)
    m = jj(host, MEASURE)
    ok('(g) once the whole leaderboard is up, "Start a new round" is the main button at the bottom right', m.get('brId') == 'finAgain' and m.get('brGhost') is False and bottom_right(m, 'Start a new round'), m)
    png(host, 'c233-finale-board')
    ok('no script errors on the console', js(host, '(window.__errs||[]).length') == 0, js(host, 'JSON.stringify(window.__errs||[])'))


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('trivia-console-233-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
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
