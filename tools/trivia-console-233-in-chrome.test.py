#!/usr/bin/env python3
"""THE TRIVIA CONSOLE, ONE SCREEN PER MOMENT, PLAYED IN CHROME (Jobs row 233, Dean 3 Dec 2026: look A with the press and
hold to end from look C; the main button at the bottom right for the right thumb; on a tablet a leaderboard panel the
host can hide, remembered on the device). Spec: venue-enrich/builds/row-233-console-3dec.md; review checks (a) to (h):
venue-enrich/builds/review-233-console-3dec.md.

The logic is held by tools/test-trivia-console-233.js (jsc, fake timers). This suite PLAYS it: the real trivia console,
the venue's own /tv and two real phones on the browser rig (tools/browser-rig/rig.py: the real game Worker in jsc, a
stand-in database, realtime between windows), with real CDP touches and keys:

  a. at 320x568, 360x640, 375x667, 390x844, 412x915, 820x1180, 1180x820 and 1024x768, on the Round armed moment, the
     question and the reveal: the page is not scrolled, nothing runs off the side, and the LAST thing on the stage ends at
     least 8 px above the bar's top; on a phone up to 660 high the question draws no Next up card (the peek strip has its
     room; 375x667 and up show it, 8 px above the bar) and the reveal's Next up card is wholly on screen, 8 px above the
     bar (review M3 and its re-checks); on a phone the bar is 90 px tall or less on every moment (re-check 3: the
     reveal's End round was UPPERCASE in three lines, 92 to 97 px). The reveal is measured for ALL THREE questions (the
     Worker draws the order; the Great Barrier Reef one, with its two-word right answer, was the one that failed)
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
     never in the bar, so never at the bottom right (review M2); "Show the whole leaderboard now" sits at the LEFT of the
     bar, not in the bottom right thumb spot (re-check); once the whole leaderboard is up Start a new round is the main button
  h. a real long press (CDP touch held 0.9 s) on the hold opens no context menu and selects no text; the row is red
     when the long press fired no real contextmenu on the hold (a dispatched one proves only the handler)
     COUNT (7 Dec 2026, main 1197 (6) + review-tue15-5i S1): the suite pins 150 = 149 + ONE counted row for the PAGE'S
     PART of (h) (a contextmenu on the hold is prevented: vp-presshold.js's contextmenu block; no text selected;
     user-select and touch-action none on .vp-press in trivia/host.html; the 0.9 s hold ends nothing). The real-press (h)
     row itself is NOT counted: it is worked out and printed every run ("NEEDS A REAL IPHONE LOOK ... OWED: Dean's real
     iPhone look at End round hold (row 233 (h))") and stays out of the gate count until Dean has looked on a real iPhone
     (then it becomes ok(...) again and the pin goes to 151).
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
PHONES = ((320, 568), (360, 640), (375, 667), (390, 844), (412, 915))
SHORT = tuple(s for s in PHONES if s[1] <= 660)   # the phones where the question draws no Next up card (host.html, M3;
                                                   # 660 since re-check 3 of 3 Dec 2026: 375x667 shows it as one line)
NEXTUP_Q = tuple(s for s in PHONES if s[1] > 660)  # the phones where the question's Next up card is on screen
TABLETS = ((820, 1180), (1180, 820), (1024, 768))
SIZES = PHONES + TABLETS
NQ = 3
QS = [
    ('In Irish legend, the giant Finn McCool is said to have created Lough Neagh, the largest lake in the British Isles. '
     'In which country is Lough Neagh?', ['Northern Ireland', 'Scotland', 'Wales', 'Republic of Ireland'], 0),
    ('Australia has hosted the Summer Olympics twice, in 1956 and in 2000, when over 10,000 athletes came. '
     'Which Australian city hosted the 2000 Olympics?', ['Melbourne', 'Sydney', 'Brisbane', 'Perth'], 1),
    ('The Great Barrier Reef, off the coast of Queensland, is the largest coral reef system in the world and can be seen '
     'from space. Which ocean is the Great Barrier Reef in?', ['Indian Ocean', 'Pacific Ocean', 'Southern Ocean', 'Atlantic Ocean'], 1),
]   # every question has a Next up card behind it but the last; the Worker draws the order, so ALL THREE are six lines long
    # at 320 wide (re-check 3 Dec 2026: with one short question about 1 run in 3 measured it and passed a layout that fails)


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:500]))
    sys.stdout.flush()
    if not cond: bad += 1


def js(sid, expr, wait=8): return R.ask(sid, expr, wait)
def jj(sid, expr): return R.json(sid, expr, {})


def PHONE_STORE(tag):   # several phones in one browser, each its own storage (copied from trivia-finale-in-chrome)
    return r'''(function(){ var P=%s, S=Storage.prototype, g=S.getItem, s=S.setItem, r=S.removeItem, k=S.key, c=S.clear;
  function mine(st){ try{ return st===window.localStorage; }catch(e){ return false; } }
  S.getItem=function(x){ return mine(this) ? g.call(this, P+x) : g.call(this, x); };
  S.setItem=function(x,v){ return mine(this) ? s.call(this, P+x, v) : s.call(this, x, v); };
  S.removeItem=function(x){ return mine(this) ? r.call(this, P+x) : r.call(this, x); };
  S.clear=function(){ if(!mine(this)) return c.call(this); var ks=[]; for(var i=0;i<this.length;i++){ var q=k.call(this,i); if(q && q.indexOf(P)===0) ks.push(q); } ks.forEach(function(q){ r.call(window.localStorage,q); }); };
})();''' % json.dumps('phone-' + tag + ':')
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


def fits(sid, state, want, sizes, nextup_at=(), no_nextup_at=()):
    for (w, h) in sizes:
        size(sid, w, h)
        m = jj(sid, MEASURE)
        tag = '%s at %dx%d' % (state, w, h)
        png(sid, 'c233-%s-%dx%d' % (state, w, h))
        last, bar = m.get('last'), m.get('bar')
        # (the page keeps 120 px under the stage for the bar, on a phone during a game too since the re-check of 3 Dec 2026, so
        # its scrollHeight is printed, not judged: what matters is that the host never has to scroll to see the moment, i.e.
        # the stage's last element ends above the bar with the page at the top)
        ok(tag + ': (a) not scrolled, nothing sideways, the last thing on the stage (%s) ends at least 8 px above the bar' % m.get('lastWhat'),
           m['sy'] == 0 and m['sw'] <= m['w'] and bool(last) and bool(bar) and last['bottom'] <= bar['top'] - 8, m)
        ok(tag + ': (b) "%s" is the bottom right of the bar (right edge within 24 px, bottom within 40 px)' % want, bottom_right(m, want), m)
        if (w, h) in nextup_at:
            nu = m.get('nextup')
            ok(tag + ': (a, M3) the Next up card is wholly on screen, at least 8 px above the bar, no scrolling', bool(nu) and bool(bar) and nu['top'] >= 0 and nu['bottom'] <= bar['top'] - 8 and m['sy'] == 0, m)
        if (w, h) in no_nextup_at:
            ok(tag + ': (a, M3) a phone up to 660 high draws no Next up card on the question (the peek strip has its room)', m.get('nextup') is None, m)
        if w < 768:
            # Re-check 3 Dec 2026: the bar is 81 to 85 px on every phone moment (End round in plain words, two lines). On the
            # reveal End round is a .btn.big, and when it was UPPERCASE it took three lines: 92 px at 320, 97 at 375 and 390.
            ok(tag + ': (a) the bar is 90 px tall or less (End round in plain words, two lines, no jump between moments)',
               bool(bar) and bar['bottom'] - bar['top'] <= 90, m)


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


WORD = '(function(){ return document.getElementById("boardToggle").textContent.trim()===%s; })()'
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
        _, ph = R.open('/play?room=' + R.W.info['code'], before=PHONE_STORE(tag), width=390, height=844)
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
    fits(host, 'question', 'Reveal answer', SIZES, nextup_at=NEXTUP_Q, no_nextup_at=SHORT)

    # (f) the answer, hidden until the host holds to peek; never on the TV or a phone before Reveal
    size(host, 390, 844)
    TICK = '(function(){ var c=document.querySelector("#runBody .opt.ans .ck"); return !!c && getComputedStyle(c).display!=="none" && c.getBoundingClientRect().height>0; })()'
    NUOK = '(function(){ var c=document.querySelector("#runBody .nuo.ok"); return c ? getComputedStyle(c).color : ""; })()'
    MUTED = '(function(){ var c=document.querySelector("#runBody .nuo:not(.ok)"); return c ? getComputedStyle(c).color : ""; })()'
    ok('(f) the question: no tick on the right answer, and Next up\'s right option looks like the others', js(host, TICK) is False and js(host, NUOK) == js(host, MUTED), [js(host, TICK), js(host, NUOK), js(host, MUTED)])
    p = center(host, 'document.getElementById("peekBtn")')
    seen = None
    if p:
        touch(host, 'touchStart', p['x'], p['y'])
        seen = R.until(host, TICK, 3)
        touch(host, 'touchEnd')
        R.until(host, '!' + TICK, 3)
    ok('(f) holding "Hold here to peek" shows the tick; letting go hides it again', seen is True and js(host, TICK) is False, [p, seen, js(host, TICK)])
    tvt = js(tv, F_TEXT) or ''
    pht = [js(ph, 'document.body.innerText') or '' for _, ph in phones]
    ok('(f) before Reveal the TV and the phones show no right answer ("Correct answer", a tick)',
       'Correct answer' not in tvt and '✓' not in tvt and all('✓' not in t and 'correct' not in t.lower() for t in pht), [tvt[:200], [t[:120] for t in pht]])

    # (h) a REAL long press (a CDP touch held 0.9 s, under the 1.5 s hold): no context menu, no text selection. Chrome's touch
    # emulation fires contextmenu on a long press; if this Chrome does not, the handler is proven by a dispatched event instead
    # and the row says so (it is the iOS long-press menu this guards, which no desktop Chrome can show).
    js(host, '(function(){ window.__c233cm=[]; document.addEventListener("contextmenu", function(e){ var t=e.target; setTimeout(function(){ window.__c233cm.push({prevented:e.defaultPrevented, onHold:!!(t && t.closest && t.closest(".vp-press"))}); }, 0); }, true); try{ getSelection().removeAllRanges(); }catch(e){} return true; })()')
    press(host, HOLDBTN, 900)
    R.until(host, '(window.__c233cm||[]).length>0', 1)
    h = jj(host, '(function(b){ if(!b) return null; var s=getComputedStyle(b), cm=window.__c233cm||[], how="real long press";'
                 'if(!cm.length){ var e=new MouseEvent("contextmenu",{bubbles:true,cancelable:true}); b.dispatchEvent(e); cm=[{prevented:e.defaultPrevented, onHold:true}]; how="no contextmenu from the long press; dispatched one"; }'
                 'return JSON.stringify({how:how, cm:cm, prevented:cm.every(function(c){ return c.prevented; }), selected:String(getSelection()||""), sel:s.userSelect||s.webkitUserSelect, ta:s.touchAction}); })(%s)' % HOLDBTN)
    print('  ((h) %s)' % (h or {}).get('how'))
    # Re-check 3 Dec 2026: only a REAL contextmenu from the long press, on the hold itself, counts. If this Chrome fired none
    # the row is red (it says so): a dispatched event proves the handler, not that a long press is caught.
    # 7 Dec 2026 (main 1197 (6)): measured on vp-tests-1 (builds/results/row233-chrome-7dec.md, probe), headless Chrome fires
    # NO contextmenu from a CDP touch hold at any length, so this row is red for the rig every time. Main's order: do NOT
    # loosen it; it NEEDS A REAL IPHONE LOOK and is LEFT OUT OF THE GATE COUNT until Dean checks on a real iPhone (hold End
    # round 1 s: no copy/look-up menu, no text highlighted). The assertion below is the re-check 3 one, unchanged; it is
    # worked out and printed every run, but it is not an ok() row (149 on 5i). 5j (review-tue15-5i S1): the PAGE'S PART is
    # counted again as its own row below (pin 150): it needs no real contextmenu, so the rig can show it, and it is what
    # guards vp-presshold.js's contextmenu block and host.html's .vp-press user-select/touch-action none in the gate.
    # When Dean has looked: make h_real an ok(...) row too and put the pin to 151.
    h_real = (bool(h) and h.get('how') == 'real long press' and all(c.get('onHold') for c in h.get('cm') or [{}]) and h.get('prevented') is True
              and h.get('selected') == '' and h.get('sel') == 'none' and h.get('ta') == 'none' and js(host, ENDED) is False)
    print('  NEEDS A REAL IPHONE LOOK, NOT IN THE GATE COUNT until Dean checks (OWED: Dean\'s real iPhone look at End round hold (row 233 (h))): '
          '(h) End round: a real long press fires a real contextmenu '
          'on the hold and it is prevented (no menu), selects no text, and the browser does not take the touch: %s   saw: %s'
          % ('would pass' if h_real else 'would fail', str(h)[:500]))
    # the page's part of (h), COUNTED (the patch's condition, no 'how' needed): the real iPhone menu is owed (line above)
    ok('(h) the page\'s part: a contextmenu on End round is prevented (no menu), a 0.9 s touch hold selects no text and ends nothing, '
       'user-select and touch-action are none (the real iPhone long-press menu is OWED: Dean\'s look)',
       bool(h) and all(c.get('onHold') for c in h.get('cm') or [{}]) and h.get('prevented') is True
       and h.get('selected') == '' and h.get('sel') == 'none' and h.get('ta') == 'none' and js(host, ENDED) is False, h)
    R.until(host, '!document.getElementById("holdHint").classList.contains("on")', 5)   # the hint from that press is gone before (c) looks for it

    # (c) the hold
    HINT = '(function(h){ return !!h && h.classList.contains("on") && h.textContent.trim(); })(document.getElementById("holdHint"))'
    press(host, HOLDBTN, 150); R.until(host, HINT, 3)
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
        t_by = time.time() + 0.75   # the finger lets go at 1.15 s; look until 0.95 s
        while time.time() < t_by and not mid.get('tv'):
            mid['tv'] = 'Correct answer' in (js(tv, F_TEXT) or '')
            if not mid['tv']: time.sleep(0.05)
        mid['held'] = js(host, '(function(b){ return !!b && b.isConnected; })(%s)' % HOLDBTN)
    t_m1 = time.time()
    press(host, HOLDBTN, 1150, during=reveal_under_finger)
    # Re-check 3 Dec 2026: a condition wait, not a fixed 2 s: the waiting repaint (Next question) or the end of the round,
    # whichever comes; then on only to 0.4 s past the moment a hold would have fired (1.5 s from the touch), so an end that
    # wrongly fires is seen.
    R.until(host, has_btn('Next question') + ' || ' + ENDED, 10)
    time.sleep(max(0.0, t_m1 + 1.9 - time.time()))
    # Re-check 3 Dec 2026: ASSERTED, not printed. If the reveal reached the TV only after the finger let go, the rows below
    # would pass without testing M1 at all; this row says so (a slow rig makes it red, never a false green).
    ok('(c, M1) the repaint really came while the finger held: the TV had the answer and the held button was still on the page',
       mid.get('tv') is True and mid.get('held') is True, mid)
    ok('(c, M1) held while the moment repainted under it, let go at 1.15 s: nothing ends', js(host, ENDED) is False and js(host, 'document.body.innerText.indexOf("Players are joining")<0') is True, text(host))
    ok('(c, M1) ... and the waiting repaint shows once the finger is off: the reveal, Next question at the bottom right',
       R.until(host, has_btn('Next question'), 10) is True and bottom_right(jj(host, MEASURE), 'Next question'), jj(host, MEASURE))
    # the reveal (question 1 of 3, so a Next up card behind it) on every phone: ends 8 px above the bar, Next up included.
    # Questions 2 and 3 are measured below too: the Worker draws the order, so every question's reveal is measured.
    fits(host, 'reveal of question 1', 'Next question', PHONES, nextup_at=PHONES)
    size(host, 390, 844)

    # (d) a keyboard: Enter asks, Cancel keeps the quiz
    js(host, '(function(b){ if(b) b.focus(); return true; })(%s)' % HOLDBTN)
    for t in ('keyDown', 'keyUp'):   # keyDown with text '\r' = keydown + keypress, as a real Enter (keypress is what clicks a button)
        R.B.call('Input.dispatchKeyEvent', dict({'type': t, 'key': 'Enter', 'code': 'Enter', 'windowsVirtualKeyCode': 13}, **({'text': '\r'} if t == 'keyDown' else {})), session=host)
    ask = R.until(host, '(function(t){ return !!t && /End the whole quiz now\\?/.test(t.textContent); })(document.getElementById("vpAskT"))', 5)
    ok('(d) Enter on End round asks "End the whole quiz now?"', ask is True, text(host))
    js(host, '(function(b){ if(b) b.click(); return true; })(document.getElementById("vpAskCancel"))')
    R.until(host, '(function(t){ return !t || t.getBoundingClientRect().height===0; })(document.getElementById("vpAskT"))', 5)
    ok('(d) Cancel: the quiz is still running (Next question, nothing ended)', js(host, has_btn('Next question')) is True and js(host, ENDED) is False, text(host))

    # (e) the tablet panel: hide, reload, still hidden; show; storage blocked still works
    PANEL = '(function(){ var t=document.getElementById("boardToggle"), p=document.getElementById("sidePanel"), b=p.getBoundingClientRect(), s=document.getElementById("runBody").getBoundingClientRect();' \
            'return JSON.stringify({word:t.textContent.trim(), exp:t.getAttribute("aria-expanded"), shown:b.width>0 && b.height>0, stage:Math.round(s.width), w:innerWidth}); })()'
    size(host, 1180, 820)
    before = jj(host, PANEL)
    tap(host, 'boardToggle'); R.until(host, WORD % '"Show scores"', 5)
    hid = jj(host, PANEL)
    ok('(e) iPad 1180: Hide scores hides the panel, the stage takes the width, the switch says "Show scores" (aria-expanded false)',
       before.get('shown') is True and hid.get('shown') is False and hid.get('word') == 'Show scores' and hid.get('exp') == 'false' and hid.get('stage', 0) > before.get('stage', 0) + 200, [before, hid])
    for (w, hh) in ((1180, 820), (820, 1180)):
        size(host, w, hh)
        ok('(b) iPad %dx%d, panel hidden: "Next question" is still the bottom right' % (w, hh), bottom_right(jj(host, MEASURE), 'Next question'), jj(host, MEASURE))
    size(host, 1180, 820)
    js(host, 'window.__c233old=1; true')
    R.B.call('Page.reload', {'ignoreCache': False}, session=host)
    R.until(host, '!window.__c233old && document.readyState==="complete"', 30); answer_dialogs(host)
    R.until(host, has_btn('Next question'), 30)
    ok('(e) after a reload the panel is still hidden on this device', R.until(host, '(function(){ var p=document.getElementById("sidePanel").getBoundingClientRect(); return p.width===0 && document.getElementById("boardToggle").textContent.trim()==="Show scores"; })()', 10) is True, jj(host, PANEL))
    tap(host, 'boardToggle'); R.until(host, WORD % '"Hide scores"', 5)
    ok('(e) Show scores brings the panel back', jj(host, PANEL).get('shown') is True, jj(host, PANEL))
    js(host, '(function(){ var S=Storage.prototype, g=S.getItem, s=S.setItem; window.__c233=[g,s];'
             'S.getItem=function(k){ if(k==="vpTriviaBoardPanel") throw new Error("blocked"); return g.apply(this, arguments); };'
             'S.setItem=function(k,v){ if(k==="vpTriviaBoardPanel") throw new Error("blocked"); return s.apply(this, arguments); }; return true; })()')
    tap(host, 'boardToggle'); R.until(host, WORD % '"Show scores"', 5)
    off = jj(host, PANEL)
    tap(host, 'boardToggle'); R.until(host, WORD % '"Hide scores"', 5)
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
        # Re-check 3 Dec 2026: every question's reveal on every phone (the last has no Next up card behind it)
        last_q = n == NQ
        fits(host, 'reveal of question %d' % n, 'Reveal leaderboard' if last_q else 'Next question', PHONES, nextup_at=() if last_q else PHONES)
        size(host, 390, 844)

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
    # Re-check 3 Dec 2026: the skip is the bar's only button during the reveal and no longer stretches across it, so it is
    # NOT in the bottom right thumb spot (a stray thumb there skipped the drumroll): it sits at the left, 40 px or more short
    # of the window's right edge.
    sk = m.get('br') or {}
    ok('(g) during the reveal "Show the whole leaderboard now" sits at the LEFT of the bar, not in the bottom right thumb spot',
       m.get('brId') == 'finSkip' and bool(sk) and sk['left'] <= 24 and m['w'] - sk['right'] >= 40, m)
    png(host, 'c233-finale-reveal')
    # (f) the PIN, big on the console's end of the game, never on the TV
    pin = jj(host, '(function(e){ if(!e) return null; var b=e.getBoundingClientRect(); return JSON.stringify({t:e.textContent, h:b.height>0 && !e.classList.contains("hidden"), fs:parseFloat(getComputedStyle(e).fontSize)}); })(document.getElementById("endPin"))')
    digits = (re.search(r'PIN (\d{4})', (pin or {}).get('t') or '') or [None, None])[1]
    ok('(f) the winner check PIN is big (22 px or more) on the console\'s end of the game', bool(pin) and pin.get('h') is True and bool(digits) and pin.get('fs', 0) >= 22, pin)
    ok('(f) ... and the TV never has it', bool(digits) and digits not in (js(tv, F_HTML) or '') and digits not in (js(tv, 'document.documentElement.outerHTML') or ''), digits)
    tap(host, 'finSkip')
    R.until(host, '!document.getElementById("finSkip")', 12)
    R.until(host, '(function(a,b){ return !!a && !!b && b.contains(a); })(document.getElementById("finAgain"), document.getElementById("runBar"))', 6)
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
