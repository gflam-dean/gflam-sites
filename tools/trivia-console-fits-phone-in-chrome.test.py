#!/usr/bin/env python3
"""THE TRIVIA HOST CONSOLE FITS ONE PHONE SCREEN DURING A GAME (Dean, live, 15 Nov 2026).

Dean on live: "the gaming console looks awful and you have to scroll down to do anything. My one rule is to
make everything easier." On his phone the Time's-up buzzer, Game sounds and "Reveal the answer automatically"
rows sat above the question card, and the green Reveal button was below the fold.

This opens a REAL room on the browser rig (a signed-in trivia host, tv.html on the venue's link, the real game
Worker in jsc), plays a three-question quiz (all six-line questions; the third, added 3 Dec 2026 in the re-check of row
233, has a two-word right answer, "Pacific Ocean", whose reveal ended under the bar at 320x568) on a phone-sized console,
and at 375x667, 390x844, 360x640, 320x568 and 412x915 checks, at "First question", on every question and on every
question's reveal (the Worker draws the order, so all three are measured whatever it draws):

  - the page is not scrolled and has no sideways scroll
  - the question card (#runBody .qwrap) is wholly inside the screen
  - the main action button (First question / Reveal answer / Next question) is wholly inside the screen
  - the last thing on the stage (the Next up card when there is one) ends at least 8 px above the bar (review 3 Dec
    2026, M3; 412x915 added and the 8 px asked for by its re-check)
  - the settings are behind one closed "Settings" control (#hostSettings) IN THE MENU during a game (Jobs row 233,
    3 Dec 2026: one screen per moment), and the main button sits in the bar at the bottom right of the window

and that the settings still work from there: opened, the buzzer's On switch is on screen, a tap turns it on
and saves it for the venue (vpTriviaBuzzer:<venue>), and the auto reveal seconds box is still there. Before the
game (the lobby) the rows show in full, as they always have, with no extra control.

PNG screenshots of each state at each size go to $VP_SHOTS when it is set.

Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait) and never clears anybody else's.

    VP_SHOTS=/some/dir python3 tools/trivia-console-fits-phone-in-chrome.test.py
"""
import base64, json, os, sys, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
SHOTS = os.environ.get('VP_SHOTS', '')
ran = bad = 0
SET = '33333333-3333-4333-8333-333333333333'
# 27 Nov 2026 (queue/phonefit-320-suites): 360x640 and 320x568 added after 798.D. Same strict checks at every size (no known limit is documented for trivia).
SIZES = ((375, 667), (390, 844), (360, 640), (320, 568), (412, 915))   # 412x915 (a big Android) added 3 Dec 2026 (re-check of row 233)
QS = [
    # 27 Nov 2026: this one is six lines too. The Worker draws the order, and only question 1's reveal is measured, so with
    # one short question the reveal of the long one was measured in about half the runs (the L8 gate "flake"). Since 3 Dec
    # 2026 every question's reveal is measured.
    ('Australia has hosted the Summer Olympics twice, in 1956 and in 2000, when over 10,000 athletes came. '
     'Which Australian city hosted the 2000 Olympics?', ['Melbourne', 'Sydney', 'Brisbane', 'Perth'], 1),
    ('In Irish legend, the giant Finn McCool is said to have created Lough Neagh, the largest lake in the British Isles. '
     'In which country is Lough Neagh?', ['Northern Ireland', 'Scotland', 'Wales', 'Republic of Ireland'], 0),
    # 3 Dec 2026 (re-check 3 of row 233): a LONG RIGHT ANSWER. "Pacific Ocean ✓ correct" took two lines on the reveal at 320
    # wide and its Next up card ended under the bar; under 360 wide the mark is now the tick alone.
    ('The Great Barrier Reef, off the coast of Queensland, is the largest coral reef system in the world and can be seen '
     'from space. Which ocean is the Great Barrier Reef in?', ['Indian Ocean', 'Pacific Ocean', 'Southern Ocean', 'Atlantic Ocean'], 1),
]   # three questions, all asked and all revealed whatever order the Worker draws them in: each reveal is measured


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:500]))
    if not cond: bad += 1


# Where the card, the main button and the settings are, in the host's viewport.
MEASURE = r'''(function(){
  function R(e){ if(!e) return null; var b=e.getBoundingClientRect(); if(!(b.width>0 && b.height>0)) return null; return {top:Math.round(b.top), bottom:Math.round(b.bottom), left:Math.round(b.left), right:Math.round(b.right)}; }
  /* A row inside a CLOSED <details> keeps a box in Chrome (its slot is content-visibility:hidden), so "painted" is
     checkVisibility(), not the box. */
  function V(e){ return (e && e.checkVisibility && !e.checkVisibility()) ? null : R(e); }
  var body=document.getElementById("runBody");
  var card=body && body.querySelector(".qwrap");
  var main=[].filter.call(body ? body.querySelectorAll(".btn.big") : [], function(b){ return !b.classList.contains("ghost") && b.getBoundingClientRect().height>0; })[0];
  var hs=document.getElementById("hostSettings"), sum=hs && hs.querySelector("summary");
  return JSON.stringify({ h:window.innerHeight, w:window.innerWidth, sy:Math.round(window.scrollY||0), sw:document.documentElement.scrollWidth,
    card:R(card), main:R(main), mainText: main ? main.textContent.trim() : null,
    settings:R(hs), summary:R(sum), summaryText: sum ? sum.textContent.replace(/\s+/g," ").trim() : null, open: hs ? !!hs.open : null,
    buzzer:V(document.getElementById("buzzerRow")), auto:V(document.getElementById("autoRevealRow")), sounds:V(document.getElementById("soundsRow")),
    inMenu: !!(hs && hs.closest && hs.closest("#hostMenu")), menuHidden: !!(document.getElementById("hostMenu")||{classList:{contains:function(){return false;}}}).classList.contains("hidden"),
    inBar: !!(main && main.closest && main.closest("#runBar")), bar:R(document.getElementById("runBar")),
    last:(function(){ var k=body ? [].filter.call(body.children, function(c){ return c.id!=="runBar" && !!R(c); }) : []; var e=k[k.length-1]; return e ? {r:R(e), what:(e.id||e.className)} : null; })(),
    nextup:R(body && body.querySelector(".nextup")) });
})()'''

ERRT = 'JSON.stringify([(document.getElementById("hostErrText")||{}).textContent, [].map.call(document.querySelectorAll("button"),function(x){return x.textContent.trim();}).join("|")])'


def click_btn(r, sid, text):
    return r.ask(sid, '(function(){ var b=[].filter.call(document.querySelectorAll("button"),function(x){ return x.textContent.trim()===%s && x.getBoundingClientRect().height>0; })[0]; if(!b) return false; b.click(); return true; })()' % json.dumps(text))


def wait_btn(r, sid, text, secs=25):
    return r.until(sid, '!![].filter.call(document.querySelectorAll("button"),function(x){ return x.textContent.trim()===%s && x.getBoundingClientRect().height>0; })[0]' % json.dumps(text), secs)


# SETTLE (27 Nov 2026, the L8 gate flake: once in a -j 4 gate the reveal at 320x568 read "Next question" 8 px under the
# fold). After a resize the page is read only once its web fonts are in (document.fonts.ready), two frames have been
# painted, and two MEASUREs 100 ms apart agree. Capped at 2 s for the promise and ~6 s for the stable pair, so a page
# that never settles is measured as it is (and the checks judge it), never waited on forever.
SETTLE = r'''(function(){
  var cap=new Promise(function(r){ setTimeout(function(){ r("cap"); }, 2000); });
  var fr=(document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
  var go=fr.then(function(){ return new Promise(function(r){ requestAnimationFrame(function(){ requestAnimationFrame(function(){ r("ok"); }); }); }); });
  return Promise.race([go, cap]);
})()'''

# What the reveal flake needs to be told apart (printed, never checked): are the web fonts in, how many lines the main
# button's label takes, the button's size, and which question is on the card (the Worker draws the order).
DIAG = r'''(function(){
  var body=document.getElementById("runBody");
  var main=[].filter.call(body ? body.querySelectorAll(".btn.big") : [], function(b){ return !b.classList.contains("ghost") && b.getBoundingClientRect().height>0; })[0];
  var lines=null, lh=null, bw=null;
  if(main){ var rg=document.createRange(); rg.selectNodeContents(main); var tops={}; [].forEach.call(rg.getClientRects(), function(x){ tops[Math.round(x.top)]=1; }); lines=Object.keys(tops).length;
    lh=getComputedStyle(main).lineHeight; bw=Math.round(main.getBoundingClientRect().width); }
  /* The last question's label in the same button (a probe, removed before anything else runs): does it still fit? */
  var lb=null;
  if(main && main.parentElement && main.parentElement.classList.contains("btnrow")){
    var pr=main.cloneNode(false); pr.textContent="Reveal leaderboard"; pr.style.visibility="hidden"; pr.style.position="absolute"; pr.style.flex="none"; pr.style.width=main.getBoundingClientRect().width+"px"; main.parentElement.insertBefore(pr, main);
    var rg2=document.createRange(); rg2.selectNodeContents(pr); var t2={}; [].forEach.call(rg2.getClientRects(), function(x){ t2[Math.round(x.top)]=1; });
    lb={lines:Object.keys(t2).length, over:pr.scrollWidth>pr.clientWidth, h:Math.round(pr.getBoundingClientRect().height)}; pr.remove();
  }
  var qt=body && body.querySelector(".qtext-h");
  var f=document.fonts;
  return JSON.stringify({hanken: f ? f.check('700 16px "Hanken Grotesk"') : null, hanken800: f ? f.check('800 16px "Hanken Grotesk"') : null,
    fstatus: f ? f.status : null, lines:lines, lh:lh, bw:bw, q: qt ? qt.textContent.slice(0,14) : null,
    qh: qt ? Math.round(qt.getBoundingClientRect().height) : null, lb:lb});
})()'''
RECTS = []


def size(r, sid, w, h):
    r.B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 2, 'mobile': True}, session=sid)
    r.ask(sid, 'window.scrollTo(0,0); true')
    time.sleep(0.2)
    sv = r.B.evaluate(sid, SETTLE, 8, await_promise=True)
    how = (sv or {}).get('result', {}).get('value') if sv else 'HUNG'
    prev, tries = None, 0
    while tries < 30:
        tries += 1
        m = r.ask(sid, MEASURE)
        if m == prev and m not in (None, 'HUNG'):
            break
        prev = m
        time.sleep(0.1)
    return '%s/%d' % (how, tries)


def png(r, sid, name):
    if not SHOTS: return
    try:
        d = r.B.call('Page.captureScreenshot', {'format': 'png'}, session=sid)
        with open(os.path.join(SHOTS, name), 'wb') as f: f.write(base64.b64decode(d['data']))
    except Exception as e:
        print('  (screenshot %s not saved: %s)' % (name, e))


def fits(r, sid, state, want):
    """The one-screen checks, at both phone sizes, for this state."""
    for (w, h) in SIZES:
        settle = size(r, sid, w, h)
        m = r.json(sid, MEASURE)
        tag = '%s at %dx%d' % (state, w, h)
        try:
            d = r.json(sid, DIAG)
        except Exception as e:
            d = {'err': str(e)[:60]}
        b0, c0 = m.get('main') or {}, m.get('card') or {}
        RECTS.append('  rect %-10s %dx%d main %s-%s h%s w%s lines %s lh %s | card %s-%s qh %s q "%s" | fonts %s/%s %s | settle %s%s' % (
            state, w, h, b0.get('top'), b0.get('bottom'), (b0.get('bottom') or 0) - (b0.get('top') or 0), d.get('bw'), d.get('lines'), d.get('lh'),
            c0.get('top'), c0.get('bottom'), d.get('qh'), d.get('q'), d.get('hanken'), d.get('hanken800'), d.get('fstatus'), settle, (' | leaderboard label %s' % d['lb']) if d.get('lb') else ''))
        png(r, sid, 'host-%s-%dx%d.png' % (state, w, h))
        c, b = m.get('card'), m.get('main')
        ok(tag + ': the page is not scrolled and nothing runs off the side', m['sy'] == 0 and m['sw'] <= m['w'], m)
        ok(tag + ': the question card is wholly on screen', bool(c) and c['top'] >= 0 and c['bottom'] <= m['h'], m)
        ok(tag + ': the main button "%s" is wholly on screen' % want, bool(b) and m['mainText'] == want and b['top'] >= 0 and b['bottom'] <= m['h'], m)
        # ONE SCREEN PER MOMENT (Jobs row 233, 3 Dec 2026): during a game the Settings box lives in the menu (closed), and the
        # main button sits in the bar at the bottom RIGHT of the window, within reach of the right thumb.
        ok(tag + ': the settings are in the menu, closed, and nothing of them is on the stage', m['inMenu'] is True and m['menuHidden'] is True
           and m['open'] is False and m['buzzer'] is None and m['auto'] is None and m['sounds'] is None, m)
        ok(tag + ': the main button is in the bar at the bottom right (its right edge within 24 px of the window, its bottom within 40 px)',
           bool(b) and m['inBar'] is True and m['w'] - b['right'] <= 24 and m['h'] - b['bottom'] <= 40 and b['top'] >= (c or {}).get('top', 0), m)
        ok(tag + ': the question card ends above the bar (nothing of the moment hides under it)',
           bool(c) and bool(m.get('bar')) and c['bottom'] <= m['bar']['top'] + 1, m)
        # Review 3 Dec 2026 (M3): the LAST thing on the stage (the Next up card on a question with one behind it) ends above
        # the bar too, with the page not scrolled: at 320x568 it sat partly under the bar and the page scrolled to it.
        la = (m.get('last') or {}).get('r')
        # Re-check 3 Dec 2026: at least 8 px clear of the bar, not just touching it (the CSS was measured to 18 px or more
        # at every size here; 8 leaves room for a font that wraps one line differently).
        ok(tag + ': the last thing on the stage (%s) ends at least 8 px above the bar, no scrolling' % ((m.get('last') or {}).get('what')),
           bool(la) and bool(m.get('bar')) and la['bottom'] <= m['bar']['top'] - 8 and m['sy'] == 0, m)


def play():
    print('\nTHE TRIVIA HOST CONSOLE ON A PHONE (a real room)')
    sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
    import rig as RIG
    r = RIG.Rig(host_pages=('/app/trivia/host.html',))
    try:
        V = r.W.info['venue']
        row = {'id': SET, 'title': 'Pub Classics', 'question_count': len(QS), 'visibility': 'public', 'owner_venue_id': V, 'status': 'active'}
        r.db['vp_question_sets'] = [dict(row)]
        r.W.seed('vp_question_sets', [dict(row)])
        r.W.seed('vp_questions', [{'id': 'q-%d' % (i + 1), 'set_id': SET, 'seq': i + 1, 'question': q[0], 'text': q[0], 'options': q[1], 'correct_index': q[2]}
                                  for i, q in enumerate(QS)])
        t1, tv = r.open('/tv?venue=' + r.W.info['slug'], width=1920, height=1080)
        r.until(tv, '!!document.getElementById("adsRoot")', 15)
        t2, host = r.open('/app/trivia/host.html?venue=' + V, width=390, height=844)
        r.until(host, 'document.readyState==="complete" && !!document.getElementById("startBtn") && !document.getElementById("startBtn").disabled', 25); time.sleep(2)
        r.ask(host, 'document.getElementById("cfgCount").value="%d"; document.getElementById("cfgCount").dispatchEvent(new Event("input")); true' % len(QS))

        # BEFORE THE GAME: the rows in full, as always
        m = r.json(host, MEASURE)
        ok('before the game the three rows show in full, with no extra Settings control in the way',
           bool(m['buzzer']) and bool(m['auto']) and bool(m['sounds']) and m['summary'] is None, m)

        r.ask(host, 'setTimeout(function(){ document.getElementById("startBtn").click(); }, 0); true'); time.sleep(2)
        if r.ask(host, '!!document.getElementById("vpTakeover")') is True:
            r.ask(host, 'document.getElementById("vpTakeoverGo").click(); true'); time.sleep(2)
        ok('the host opens the lobby', r.until(host, '(function(){var e=document.getElementById("cancelLobbyBtn"); return !!e && e.style.display!=="none";})()', 15) is True,
           r.ask(host, ERRT))
        m = r.json(host, MEASURE)
        ok('in the lobby the rows still show in full', bool(m['buzzer']) and bool(m['auto']) and bool(m['sounds']) and m['summary'] is None, m)
        r.ask(host, 'setTimeout(function(){ document.getElementById("startBtn").click(); }, 0); true'); time.sleep(1)
        for _ in range(3):
            if r.ask(host, '!!document.getElementById("vpAskGo") || !!document.querySelector(".vp-ask button")') is True:
                r.ask(host, '(function(){ var b=document.getElementById("vpAskGo")||document.querySelector(".vp-ask button"); b.click(); return true; })()'); time.sleep(1)
        ok('the round starts: the console offers the first question', wait_btn(r, host, 'First question', 30) is True, r.ask(host, ERRT))
        fits(r, host, 'ready', 'First question')

        click_btn(r, host, 'First question')
        ok('question 1 is up', wait_btn(r, host, 'Reveal answer', 30) is True, r.ask(host, ERRT))
        fits(r, host, 'question-1', 'Reveal answer')

        # THE SETTINGS STILL WORK FROM THERE
        size(r, host, 390, 844)
        r.ask(host, 'document.getElementById("menuBtn").click(); true'); time.sleep(0.4)   # row 233: Settings are in the menu during a game
        r.ask(host, '(function(){ var s=document.querySelector("#hostSettings summary"); if(s) s.click(); return true; })()'); time.sleep(0.5)
        r.ask(host, '(function(){ var h=document.getElementById("hostSettings"); if(h) h.scrollIntoView({block:"start"}); return true; })()'); time.sleep(0.4)
        s = r.json(host, '(function(){ var b=document.querySelector(\'#cfgBuzzer [data-v="on"]\'), r=b.getBoundingClientRect(), a=document.getElementById("cfgAutoSecs"), h=document.getElementById("hostSettings");'
                         'return JSON.stringify({open:!!h && h.open, on:r.height>0 && r.top>=0 && r.bottom<=innerHeight, secs:a ? a.value : null,'
                         'auto:!!document.querySelector("#cfgAutoReveal button.on")}); })()')
        ok('opened, the Settings show the buzzer switch on screen and the auto reveal seconds', s.get('open') is True and s.get('on') is True and s.get('secs') == '10' and s.get('auto') is True, s)
        png(r, host, 'host-question-settings-open-390x844.png')
        r.ask(host, 'document.querySelector(\'#cfgBuzzer [data-v="on"]\').click(); true'); time.sleep(0.4)
        b = r.json(host, 'JSON.stringify({on:(document.querySelector("#cfgBuzzer button.on")||{}).textContent, saved:localStorage.getItem("vpTriviaBuzzer:%s")})' % V)
        ok('a tap on On turns the buzzer on and saves it for the venue, as before', b.get('on') == 'On' and b.get('saved') == '1', b)
        r.ask(host, 'document.querySelector(\'#cfgBuzzer [data-v="off"]\').click(); var h=document.getElementById("hostSettings"); if(h) h.open=false; document.getElementById("menuClose").click(); window.scrollTo(0,0); true'); time.sleep(0.4)

        click_btn(r, host, 'Reveal answer')
        if wait_btn(r, host, 'Next question', 8) is not True:
            click_btn(r, host, 'Reveal answer')    # with auto reveal on, the first tap during the clock asks for a second
        ok('question 1 revealed', wait_btn(r, host, 'Next question', 25) is True, r.ask(host, ERRT))
        fits(r, host, 'reveal-1', 'Next question')

        # 3 Dec 2026 (re-check 3 of row 233): every question and every reveal, so the long right answer is always measured
        for n in range(2, len(QS) + 1):
            last_q = n == len(QS)
            size(r, host, 390, 844)
            click_btn(r, host, 'Next question')
            ok('question %d is up' % n, wait_btn(r, host, 'Reveal answer', 30) is True, r.ask(host, ERRT))
            fits(r, host, 'question-%d' % n, 'Reveal answer')
            size(r, host, 390, 844)
            want = 'Reveal leaderboard' if last_q else 'Next question'
            click_btn(r, host, 'Reveal answer')
            if wait_btn(r, host, want, 8) is not True:
                click_btn(r, host, 'Reveal answer')    # with auto reveal on, the first tap during the clock asks for a second
            ok('question %d revealed' % n, wait_btn(r, host, want, 25) is True, r.ask(host, ERRT))
            fits(r, host, 'reveal-%d' % n, want)
        ok('no script errors on the console', r.ask(host, 'window.__errs.length') == 0, r.ask(host, 'JSON.stringify(window.__errs)'))
        r.close_tab(t2); r.close_tab(t1)
    finally:
        r.close()


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('trivia-console-fits-phone-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    if SHOTS: os.makedirs(SHOTS, exist_ok=True)
    try:
        play()
    finally:
        # The measured boxes, last so they survive a 4000-character tail (measurements, not checks)
        print('\nMEASURED (state, screen, main button top-bottom height width label-lines line-height | card | web fonts | settle)')
        for line in RECTS: print(line)
    print('')
    print(('%d FAILED, %d run' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
