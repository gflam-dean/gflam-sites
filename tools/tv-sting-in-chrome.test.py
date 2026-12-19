#!/usr/bin/env python3
"""THE START-OF-GAME SHOW, PLAYED FOR REAL: console presses start, the TV puts on the show, then ball one
(Dean, 1 Nov 2026: "it will take 3 seconds right? I don't care about the balls, make the show look good").

The TV's show is /app/vp-sting.js. Since the 2 Nov 2026 release it is ON by default on every TV, console,
game screen and phone (Dean: "yes let's play ready for tomorrow"); ?sting=0 on an address switches it off for
that one screen, and a TV hands its ?sting=0 on to the game screen in its frame. So every page below is opened
PLAIN (no switch in its address) unless it is testing the off switch. On the rig in tools/browser-rig/rig.py
(the repo's pages, the real game Worker in jsc, headless Chrome):
  1. A plain console opens a bingo lobby and starts the game; a plain /tv plays the show once, in full.
     The console's first Next number is held for the length of the show ("Starting the show..."), so a
     tap mid-show calls nothing. The show finishes, the corner mark is the new logo, and the first ball
     then lands on the TV straight after, with no second show.
  2. A TV that joins the game once it is running hears "state", not "started": it never plays the show.
  3. A console with ?sting=0 (so no hold) and a plain TV: a ball that arrives mid-show stops the
     show at once and the number is shown. The room's number always wins over the show.
  4. A TV with ?sting=0: no show, the old corner mark, and the game screen it hops into gets &sting=0 and
     stays off too. A plain TV hands no switch on, and its game screen has the show on.
  5. A plain player's phone (/play, joined as Sam) plays its own short show on the same start:
     "LET'S PLAY, SAM!" over "BINGO", done before the first ball, and the ticket is there for ball one.
     Names on the real phone page: none (plain words), a long one (cut with an ellipsis, fits the screen),
     a team name, and one made of HTML (shown as text, never made into elements). A draw says GOOD LUCK.
  6. The other games' real screens and phones, in their own demo scripts: trivia and musical bingo play
     the show on "started"; their sales-page demos (and the bingo TV's) let it play in full, then the first
     question, song or ball comes in. The raffle and members draw
     screens play "IT'S RAFFLE TIME" / "MEMBERS DRAW TIME" once, before the first draw, and give way to it.
     A trivia screen, a trivia phone and a bingo phone with ?sting=0 never play it, and with the show off the
     demos run on their own clocks (the bingo TV's first ball at 2.6 s, trivia's first question at 0.9 s).
  7. The phone show ends in the page's own header logo (bingo, trivia, musical bingo; 320, 375, 390, 430
     wide and sideways): the wordmark lands on it within 2px, then hands over to it; cut short, the
     header logo is given back; under prefers-reduced-motion it is the simple fade.
  8. The TV show fits the screen it is on (3 Nov 2026: the stage was never scaled, so on any window that was
     not exactly 1920x1080 "LET'S PLAY" sat off to the right and "TRIVIA" was huge and clipped). On the real
     trivia, musical bingo and raffle screens and the bingo TV (4 Nov 2026: every format, and 4K) at 1280x720,
     1920x969 (a 1080p browser window), 1920x1080, 3840x2160 and 390x844; at the middle and the end of the show
     the triangle and wordmark are inside the window too, and at 1920x1080 the logo is /brand/vp-mark.svg's,
     and the phone show at 390x844: the painted LET'S PLAY and game-name text sit wholly inside the window,
     centred, and the 16:9 stage is painted as the biggest box that fits, centred.
     On every TV size, the words, the triangle and the wordmark keep to the 5% safe box (19 Dec 2026).
  9. A trivia or musical console's "started" (stamped fmt) on the venue's channel never plays LET'S PLAY BINGO
     on /tv; a bingo "started" on the same road still does (Dean, 15 Nov 2026, The Mini Bar).
     And the trivia show plays at First question, not at Start round (Dean, 16 Nov 2026), with nobody joined:
     none after Start round, the show on First question with the console counting down, the question up after
     it, the show never cut short. PNGs of the 1280x720 TV mid-show and with the question go to $VP_SHOTS.

    python3 tools/tv-sting-in-chrome.test.py       screenshots go to $VP_SHOTS if set
"""
import json, os, sys, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'browser-rig'))
import rig as RIG

SHOTS = os.environ.get('VP_SHOTS', '')
ran = bad = 0
def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:300]))
    if not cond: bad += 1
def shot(r, sid, name):
    if SHOTS: r.shot(sid, os.path.join(SHOTS, name + '.jpg'))

def text(r, sid, i): return r.ask(sid, '((document.getElementById(%s)||{}).textContent||"").replace(/\\s+/g," ").trim()' % json.dumps(i))
def click(r, sid, i): r.ask(sid, 'setTimeout(function(){ document.getElementById(%s).click(); }, 0); true' % json.dumps(i))
STATS = '(window.VPSting ? VPSting.stats() : null)'

def console(r, sting=True):
    tid, host = r.open('/app/' + ('' if sting else '?sting=0'), width=1024, height=1100)
    ok('the console loads, signed in, on the games menu', r.until(host, '!!document.querySelector(\'[data-game="bingo"]\') && document.querySelector(\'[data-game="bingo"]\').offsetParent!==null', 25) is True)
    r.ask(host, 'document.querySelector(\'[data-game="bingo"]\').click(); true')
    r.until(host, '!document.getElementById("setupBlock").classList.contains("hidden")')
    time.sleep(1.5)
    r.ask(host, ('var $=function(i){return document.getElementById(i)};$("prizeInput").value="Meat tray";'
                 '$("paidSel").value="";$("paidSel").dispatchEvent(new Event("change"));$("cardsSel").value="1";true'))
    return tid, host

def open_lobby(r, host):
    for _ in range(2):
        click(r, host, 'startBtn'); time.sleep(1.2)
        if r.ask(host, '!!document.getElementById("vpTakeover")') is True:
            r.ask(host, 'document.getElementById("vpTakeoverGo").click(); true'); time.sleep(1.5)
        if r.until(host, 'document.getElementById("startBtn").textContent==="Start calling numbers"', 8) is True:
            return True
    return False

def tv(r, sting=True):
    tid, sid = r.open('/tv?venue=' + r.W.info['slug'] + ('' if sting else '&sting=0'), width=1280, height=720)
    r.until(sid, '!!document.getElementById("adsRoot")', 15); time.sleep(1.5)
    return tid, sid

def balls_on_tv(r, sid): return text(r, sid, 'tvBallCount')

def phone(r, name):
    _, ph = r.open('/play?room=' + r.W.info['code'], width=390, height=844)   # plain: no switch in the address
    r.phone_ready(ph)
    ok('a plain phone (/play, no switch in its address) has the show on by default', r.ask(ph, '!!(window.VPSting && VPSting.on)') is True)
    r.ask(ph, 'document.getElementById("nameIn").value=%s; document.getElementById("joinBtn").click(); true' % json.dumps(name))
    ok('the phone joins as ' + name, r.until(ph, '!document.getElementById("vWait").classList.contains("hidden")', 25) is True,
       r.ask(ph, 'document.body.innerText.replace(/\\s+/g," ").slice(0,160)'))
    return ph


def full_show():
    print('\n1. Start a bingo game: the TV plays the show in full, the first ball waits for it, then lands')
    r = RIG.Rig()
    try:
        _, t1 = tv(r)
        ok('a plain /tv (no switch in its address) has the show on by default', r.ask(t1, '!!(window.VPSting && VPSting.on) && !/sting/.test(location.search)') is True,
           r.ask(t1, 'location.search'))
        _, host = console(r)
        ok('the console opens the lobby', open_lobby(r, host) is True, text(r, host, 'startBtn'))
        ph = phone(r, 'Sam')
        time.sleep(1.5)
        ok('no show for the lobby', (r.ask(t1, STATS) or {}).get('plays') == 0, r.ask(t1, STATS))
        click(r, host, 'startBtn')
        ok('Start: the TV starts the show', r.until(t1, 'window.VPSting && VPSting.playing()', 6) is True, r.ask(t1, STATS))
        ok('and the phone starts its own, with the player\'s name: LET\'S PLAY, SAM! over BINGO',
           r.until(ph, 'window.VPSting && VPSting.playing()', 6) is True and r.ask(ph, 'VPSting.shown()') == ['LET\u2019S PLAY, SAM!', 'BINGO'], r.ask(ph, 'VPSting.shown()'))
        shot(r, ph, 'sting-5-phone-mid-show')
        ok('the TV never shows a player\'s name', 'SAM' not in (r.ask(t1, '(document.getElementById("vpSting")||{}).innerText||""') or '').upper())
        shot(r, t1, 'sting-1-tv-mid-show')
        ok('the console holds the first number for the show: "Starting the show..."',
           r.until(host, '/^Starting the show\\.\\.\\. [1-4]$/.test(document.getElementById("nextBtn").textContent)', 4) is True, text(r, host, 'nextBtn'))
        shot(r, host, 'sting-1-console-holding')
        click(r, host, 'nextBtn'); time.sleep(0.8)
        ok('a tap on Next mid-show calls no ball', r.ask(host, '/0 of 90/.test(document.getElementById("liveCount").textContent)') is True and
           (r.ask(t1, STATS) or {}).get('playing') is True, [text(r, host, 'liveCount'), r.ask(t1, STATS)])
        ok('the phone\'s show is done, in full, before the first ball can be called',
           r.until(ph, 'VPSting.stats().last==="done"', 4) is True and r.ask(ph, '!document.getElementById("vpSting")') is True and
           r.ask(host, '/Starting the show/.test(document.getElementById("nextBtn").textContent)') is True, [r.ask(ph, STATS), text(r, host, 'nextBtn')])
        ok('the show plays to the end, not cut short', r.until(t1, 'VPSting.stats().last==="done"', 8) is True and
           (r.ask(t1, STATS) or {}).get('cutShort') == 0, r.ask(t1, STATS))
        ok('the show is gone from the screen', r.ask(t1, '!document.getElementById("vpSting")') is True)
        ok('the corner mark is the new logo now, the old one hidden',
           r.ask(t1, '(function(c){var n=c&&c.querySelector(".vp-newmark"),olds=c?[].slice.call(c.querySelectorAll("svg:not(.vp-newmark)")):[];return !!n&&n.getBoundingClientRect().width>100&&olds.every(function(o){return o.getBoundingClientRect().width===0;});})(document.getElementById("tvCorner"))') is True)
        ok('after the show the console is ready: Next number is live',
           r.until(host, '!/Starting the show/.test(document.getElementById("nextBtn").textContent) && !document.getElementById("nextBtn").disabled', 3) is True, text(r, host, 'nextBtn'))
        click(r, host, 'nextBtn')
        ok('the first ball lands on the TV straight after the show', r.until(t1, '/1 of 90/.test((document.getElementById("tvBallCount")||{}).textContent||"")', 8) is True, balls_on_tv(r, t1))
        shot(r, t1, 'sting-1-tv-first-ball')
        ok('the phone shows the ticket for ball one', r.until(ph, '!document.getElementById("vCard").classList.contains("hidden")', 10) is True and
           r.ask(ph, '!document.getElementById("vpSting")') is True, r.ask(ph, 'document.body.innerText.slice(0,120)'))
        ok('and the show did not play again', (r.ask(t1, STATS) or {}).get('plays') == 1, r.ask(t1, STATS))
        time.sleep(5.5)
        click(r, host, 'nextBtn')
        ok('the game goes on: ball two, no show', r.until(t1, '/2 of 90/.test((document.getElementById("tvBallCount")||{}).textContent||"")', 10) is True and
           (r.ask(t1, STATS) or {}).get('plays') == 1, [balls_on_tv(r, t1), r.ask(t1, STATS)])

        print('\n2. A TV that joins mid-game')
        _, t2 = tv(r)
        r.until(t2, '/2 of 90/.test((document.getElementById("tvBallCount")||{}).textContent||"")', 15)
        time.sleep(2)
        ok('it shows the running game, and never plays the show', (r.ask(t2, STATS) or {}).get('plays') == 0 and r.ask(t2, '!document.getElementById("vpSting")') is True,
           [balls_on_tv(r, t2), r.ask(t2, STATS)])
        print('\n4. A TV with ?sting=0')
        _, t3 = tv(r, sting=False)
        time.sleep(2)
        ok('no show, and the corner still has the old mark', r.ask(t3, 'window.VPSting && VPSting.on') is False and
           r.ask(t3, '!document.querySelector("#tvCorner .vp-newmark") && !!document.querySelector("#tvCorner .vn")') is True)
        # the hop the TV makes when a host puts another game on air (tv.html enterEmbed), asked for the way
        # an embedded screen asks for it; then the game screen's own VPSting is read from inside the frame
        FRAME = '(function(f){var w=f&&f.contentWindow;return {src:f&&f.getAttribute("src"),on:!!(w&&w.VPSting)?w.VPSting.on:null};})(document.getElementById("gameFrame"))'
        for sid, label, want_on in ((t3, 'a TV with ?sting=0', False), (t2, 'a plain TV', True)):
            r.ask(sid, 'window.postMessage({vp:"show-game", game:"trivia"}, location.origin); true')
            r.until(sid, '(function(f){var w=f&&f.contentWindow;return !!(w&&w.VPSting);})(document.getElementById("gameFrame"))', 15)
            v = r.ask(sid, FRAME) or {}
            src = v.get('src') or ''
            ok(label + ': its trivia game screen ' + ('has the show on, and no switch is handed on' if want_on else 'is handed &sting=0 and has the show off'),
               '/app/trivia/screen' in src and v.get('on') is want_on and (('sting' not in src) if want_on else ('&sting=0' in src)), v)
        print('\n5. Names on the real phone page')
        def say(words_js):
            r.ask(ph, 'VPSting.start({layout:"phone", words:%s}); true' % words_js)
            v = r.ask(ph, '(function(){var a=document.getElementById("vppL1"),s=document.getElementById("vpSting");'
                          'var b=a.getBoundingClientRect();return {shown:VPSting.shown(), els:s.querySelectorAll("img,b,script,i").length, fits:b.left>=-1&&b.right<=innerWidth+1};})()') or {}
            time.sleep(0.5); v['fits'] = r.ask(ph, '(function(a){var b=a.getBoundingClientRect();return b.left>=-1&&b.right<=innerWidth+1;})(document.getElementById("vppL1"))')
            r.ask(ph, 'VPSting.stop("test"); true')
            return v
        v = say('VPSting.phoneWords("BINGO", "")')
        ok('no name: the plain LET\'S PLAY over BINGO', v.get('shown') == ['LET\u2019S PLAY', 'BINGO'], v)
        v = say('VPSting.phoneWords("BINGO", "Bartholomew Fitzgerald-Smythe")')
        ok('a long name is cut with an ellipsis and still fits the screen', (v.get('shown') or [''])[0] == 'LET\u2019S PLAY, BARTHOLOMEW FIT\u2026!' and v.get('fits') is True, v)
        v = say('VPSting.phoneWords("TRIVIA", "Quiz Wizards")')
        ok('a team name: LET\'S PLAY, QUIZ WIZARDS! over TRIVIA', v.get('shown') == ['LET\u2019S PLAY, QUIZ WIZARDS!', 'TRIVIA'], v)
        v = say('VPSting.phoneWords("BINGO", "<img src=x onerror=alert(1)>")')
        ok('a name made of HTML is shown as text and makes no elements', (v.get('shown') or [''])[0].startswith('LET\u2019S PLAY, <IMG') and v.get('els') == 0, v)
        v = say('VPSting.phoneWords("RAFFLE", "Sam", true)')
        ok('a draw says GOOD LUCK, SAM! over RAFFLE', v.get('shown') == ['GOOD LUCK, SAM!', 'RAFFLE'], v)
        ok('no page errors on the TVs or the console', not (r.ask(t1, 'window.__errs') or []) and not (r.ask(host, 'window.__errs') or []),
           [r.ask(t1, 'window.__errs'), r.ask(host, 'window.__errs')])
    finally:
        r.close()


def ball_mid_show():
    print('\n3. A console with ?sting=0: a ball arrives mid-show on a plain TV and the show stops for it')
    r = RIG.Rig()
    try:
        _, t1 = tv(r)
        _, host = console(r, sting=False)
        ok('the console opens the lobby', open_lobby(r, host) is True, text(r, host, 'startBtn'))
        time.sleep(1.5)
        click(r, host, 'startBtn')
        ok('the TV starts the show', r.until(t1, 'window.VPSting && VPSting.playing()', 6) is True, r.ask(t1, STATS))
        ok('this console does not hold Next (?sting=0)', not r.ask(host, '/Starting the show/.test(document.getElementById("nextBtn").textContent)'), text(r, host, 'nextBtn'))
        click(r, host, 'nextBtn')
        ok('the ball stops the show at once', r.until(t1, 'VPSting.stats().last==="ball"', 6) is True and r.ask(t1, '!document.getElementById("vpSting")') is True, r.ask(t1, STATS))
        ok('and the number is on the TV', r.until(t1, '/1 of 90/.test((document.getElementById("tvBallCount")||{}).textContent||"")', 8) is True, balls_on_tv(r, t1))
    finally:
        r.close()


def other_games():
    print('\n6. The other games: their real screens and phones, in their own demo scripts')
    r = RIG.Rig()
    try:
        # the bingo demo TV with ?sting=0: no show, and its first ball at 2.6 s as before the show (4 Nov 2026: the
        # demos wait for the show only when it is on)
        _, b0 = r.open('/tv?demo=1&sting=0', width=1280, height=720)
        r.until(b0, 'document.readyState==="complete" && !!window.VPSting', 15)
        t_b = time.time()
        got = r.until(b0, '/1 of 90/.test((document.getElementById("tvBallCount")||{}).textContent||"")', 10)
        ok('bingo demo TV with ?sting=0: the first ball lands without waiting for a show (2.6 s, as before it)', got is True and time.time() - t_b < 4.5, [got, round(time.time() - t_b, 2)])
        ok('bingo demo TV with ?sting=0: the show never plays, and the corner keeps the old mark',
           r.ask(b0, 'VPSting.on===false && VPSting.stats().plays===0 && !document.getElementById("vpSting") && !document.querySelector(".vp-sting-mark") && !!document.querySelector("#tvCorner .vn")') is True, r.ask(b0, STATS))
        # the bingo TV's own sales-page demo (/tv?demo=1): its first ball waits for the show (2 Nov 2026)
        _, b1 = r.open('/tv?demo=1', width=1280, height=720)
        ok('bingo demo TV: "started" plays the show', r.until(b1, 'window.VPSting && VPSting.stats().plays===1', 15) is True, r.ask(b1, STATS))
        ok('bingo demo TV: the show plays in full, never cut short by the first ball',
           r.until(b1, 'VPSting.stats().last==="done"', 8) is True and r.ask(b1, 'VPSting.stats().cutShort===0') is True, r.ask(b1, STATS))
        ok('bingo demo TV: then the first ball lands, and the show does not play again',
           r.until(b1, '/1 of 90/.test((document.getElementById("tvBallCount")||{}).textContent||"")', 8) is True and r.ask(b1, 'VPSting.stats().plays===1') is True,
           [balls_on_tv(r, b1), r.ask(b1, STATS)])
        ARRIVED = {'question': '/Olympics/.test((document.getElementById("tvQText")||{}).textContent||"")',
                   'song': '((document.getElementById("tvBoard")||{}).children||[]).length>0'}
        for path, words, first in (('/app/trivia/screen?demo=1', 'TRIVIA', 'question'), ('/app/musical/screen?demo=1', 'MUSICAL BINGO', 'song')):
            _, s1 = r.open(path, width=1280, height=720)
            ok(words + ' TV: "started" plays the show', r.until(s1, 'window.VPSting && VPSting.stats().plays===1', 15) is True, r.ask(s1, STATS))
            # the sales-page demo waits for the show (2 Nov 2026): it plays to the end, then the first content comes
            ok(words + ' demo TV: the show plays in full, never cut short, and is gone before the first ' + first,
               r.until(s1, 'VPSting.stats().last==="done"', 8) is True and r.ask(s1, '!document.getElementById("vpSting") && VPSting.stats().plays===1 && VPSting.stats().cutShort===0') is True, r.ask(s1, STATS))
            ok(words + ' demo TV: the first ' + first + ' then comes in, and the show does not play again',
               r.until(s1, ARRIVED[first], 8) is True and r.ask(s1, 'VPSting.stats().plays===1') is True, r.ask(s1, STATS))
            # the demo no longer sends content mid-show, so the give-way is asked for directly, on this real page:
            # a new "started", then the first %s while the show is still up (a quick host, a phone that lags)
            FIRSTS = {'question': '{question:1, ta_board:1}', 'song': '{played:1}'}
            r.ask(s1, 'VPSting.forGame({t:"started"}, {l1:"LET\u2019S PLAY", l2:"X"}, %s); true' % FIRSTS[first])
            ok(words + ' TV: a new "started" plays the show again', r.ask(s1, 'VPSting.playing() && VPSting.stats().plays===2') is True, r.ask(s1, STATS))
            r.ask(s1, 'VPSting.forGame({t:%s}, {}, %s); true' % (json.dumps('question' if first == 'question' else 'played'), FIRSTS[first]))
            ok(words + ' TV: the first ' + first + ' arriving mid-show makes it give way at once',
               r.ask(s1, '!VPSting.playing() && VPSting.stats().last==="content" && !document.getElementById("vpSting")') is True, r.ask(s1, STATS))
        for path, words in (('/app/trivia/play?demo=1', ['LET\u2019S PLAY, SARAH!', 'TRIVIA']), ('/app/musical/play?demo=1', ['LET\u2019S PLAY, SAM!', 'MUSICAL BINGO'])):
            # the sales-page phone (it plays itself only when embedded, or with this hook: Dean, 4 Nov 2026)
            _, p1 = r.open(path, before='window.__vpDemoAutoplay=true;', width=390, height=844)
            ok(words[1] + ' phone: the show with the player\'s name', r.until(p1, 'window.VPSting && VPSting.playing()', 15) is True and r.ask(p1, 'VPSting.shown()') == words, r.ask(p1, 'VPSting.shown()'))
            ok(words[1] + ' phone: done before the first question or song', r.until(p1, '!VPSting.playing() && VPSting.stats().plays===1', 8) is True, r.ask(p1, STATS))
        # the off switch on a game screen and a phone: the same demo scripts, which do send "started"
        for path, what in (('/app/trivia/screen?demo=1&sting=0', 'trivia TV'), ('/app/trivia/play?demo=1&sting=0', 'trivia phone'), ('/play?demo=1&sting=0', 'bingo phone')):
            _, o1 = r.open(path, before='window.__vpDemoAutoplay=true;', width=1280 if 'screen' in path else 390, height=720 if 'screen' in path else 844)
            r.until(o1, 'document.readyState==="complete" && !!window.VPSting', 15)
            if 'screen' in path:
                # with the show off the demo's first question is on the wall at 0.9 s, not held for a show
                t_q = time.time()
                got = r.until(o1, '/Olympics/.test((document.getElementById("tvQText")||{}).textContent||"")', 8)
                ok(what + ' with ?sting=0: the first question is on the wall straight away (0.9 s, not held for the show)', got is True and time.time() - t_q < 3.0,
                   [got, round(time.time() - t_q, 2)])
            time.sleep(6)
            ok(what + ' with ?sting=0: the demo starts its game and the show never plays',
               r.ask(o1, 'VPSting.on===false && VPSting.stats().plays===0 && !document.getElementById("vpSting")') is True, r.ask(o1, STATS))
            ok(what + ' with ?sting=0: nothing is hidden for the show (no .vp-sting-mark, no new mark in the corner)',
               r.ask(o1, '!document.querySelector(".vp-sting-mark") && !document.querySelector(".vp-newmark") && !document.getElementById("vpStingCss")') is True)
        for path, line in (('/app/raffle/screen?venue=' + r.W.info['slug'], 'IT\u2019S RAFFLE TIME'), ('/app/members/screen?venue=' + r.W.info['slug'], 'MEMBERS DRAW TIME')):
            # a game screen opened on its own bounces to /tv; /tv leaves this marker when it hops a TV into the game
            _, d1 = r.open(path, before='try{sessionStorage.setItem("vpTvHop", %s)}catch(e){}' % json.dumps(r.W.info['slug']), width=1280, height=720)
            r.until(d1, 'document.readyState==="complete" && !!window.VPSting', 15); time.sleep(1)
            r.ask(d1, 'VPSting.forDraw({t:"state"}, {line:%s}); true' % json.dumps(line.replace('IT’S', '<i>IT’S</i>').replace('TIME', '<i>TIME</i>')))
            ok(line + ': the first word from the host plays it, on the screen\'s own corner',
               r.ask(d1, 'VPSting.playing() && (document.getElementById("vpsL3s")||{}).textContent') == line, r.ask(d1, STATS))
            r.ask(d1, 'VPSting.forDraw({t:"drawing"}, {}); true')
            ok(line + ': the first draw makes it give way', r.ask(d1, '!VPSting.playing() && VPSting.stats().last==="content" && !document.getElementById("vpSting")') is True, r.ask(d1, STATS))
            r.ask(d1, 'VPSting.forDraw({t:"state"}, {line:"x"}); true')
            ok(line + ': and it never plays again on that screen', r.ask(d1, '!VPSting.playing() && VPSting.stats().plays===1') is True, r.ask(d1, STATS))
    finally:
        r.close()


LAND_SIZES = ((320, 568), (375, 667), (390, 844), (430, 932), (844, 390), (1280, 720), (1440, 900))   # the laptops added 17 Nov 2026 (422 item 1)
LAND_PAGES = (('/play?demo=1', 'bingo'), ('/app/trivia/play?demo=1', 'trivia'), ('/app/musical/play?demo=1', 'musical bingo'))
# ours: the show's wordmark group; theirs: the header's own wordmark path (the white letters, triangle apart)
LAND = r"""(function(){
  var g=document.getElementById("vppWg"), h=document.querySelector('.brand svg[data-vp-mark="wordmark"]') || document.querySelector("svg.vp-wm");
  if(!g||!h) return {missing:[!!g,!!h]};
  var a=g.getBoundingClientRect(), b=h.querySelector("path").getBoundingClientRect();
  var d=Math.max(Math.abs(a.left-b.left),Math.abs(a.top-b.top),Math.abs(a.right-b.right),Math.abs(a.bottom-b.bottom));
  return {d:Math.round(d*100)/100, ours:[a.left,a.top,a.width,a.height].map(Math.round), head:[b.left,b.top,b.width,b.height].map(Math.round),
          hidden:getComputedStyle(h).visibility==="hidden", vh:innerHeight, vw:innerWidth};
})()"""
# The mark the show lands on is the page's own (vp-sting headMark): the header's wordmark, or, on the trivia
# phone since its option 5 header (3 Nov 2026), our wordmark at the bottom of the page.
HEAD_SHOWN = '(function(h){return !!h && getComputedStyle(h).visibility!=="hidden";})(document.querySelector(\'.brand svg[data-vp-mark="wordmark"]\') || document.querySelector("svg.vp-wm"))'

def phone_show_ready(r, sid):
    """The page's own show if its demo starts one, else started by hand; the clock is the test's (manual)."""
    r.until(sid, 'document.readyState==="complete" && !!window.VPSting', 15); time.sleep(1.5)
    if not r.ask(sid, 'VPSting.playing()'):
        r.ask(sid, 'VPSting.start({layout:"phone", words:VPSting.phoneWords("BINGO","Sam")}); true')
    return r.ask(sid, 'VPSting.playing()') is True

def phone_landing():
    print('\n7. The phone show lands in the page\'s own header logo (Dean, 2 Nov 2026), at every size')
    r = RIG.Rig()
    try:
        for path, what in LAND_PAGES:
            for w, h in LAND_SIZES:
                tag = '%s phone at %dx%d' % (what, w, h)
                tid, sid = r.open(path, before='window.__vpStingManual=true;', width=w, height=h)
                try:
                    if not phone_show_ready(r, sid):
                        ok(tag + ': the show starts', False, r.ask(sid, STATS)); continue
                    r.ask(sid, 'VPSting.frame(1.0); VPSting.frame(2.0); true')
                    mid = r.ask(sid, LAND) or {}
                    r.ask(sid, 'VPSting.frame(2.52); true')
                    v = r.ask(sid, LAND) or {}
                    # where the header logo is: from the landing frame, or (when the show has already faded in place and
                    # taken its own mark down by 2.52 s, as on number bingo's new-look phone at 844x390) from the frame before
                    geo = v if v.get('head') else mid
                    hd = geo.get('head') or [0, 0, 0, 0]
                    if geo.get('vh') and (hd[1] > geo['vh'] or hd[0] > geo.get('vw', 9999)):
                        # a short screen (musical bingo's card keeps its 64px squares, Dean 9 Nov; number bingo's new look
                        # the same at 844x390): our logo sits at the foot, below the fold, so there is nothing on screen to
                        # land on; vp-sting then fades in place and must leave the real logo alone (never hidden)
                        ok(tag + ': our logo is below the fold on this short screen: the show fades in place and leaves it showing',
                           (v.get('hidden') is False) if 'hidden' in v else (r.ask(sid, HEAD_SHOWN) is True), [v, mid])
                    else:
                        ok(tag + ': the wordmark lands on the header logo, within 2px, while the real one waits hidden',
                           isinstance(v.get('d'), (int, float)) and v['d'] <= 2 and v.get('hidden') is True and (mid.get('d') or 0) > 10, [v, mid])
                    if w == 390 and h == 844:
                        r.ask(sid, 'VPSting.frame(2.6); true')
                        ok(tag + ': then hands over: the header logo is back, exactly under ours', r.ask(sid, HEAD_SHOWN) is True and (r.ask(sid, LAND) or {}).get('d', 99) <= 2,
                           r.ask(sid, LAND))
                        r.ask(sid, 'VPSting.frame(9); true')
                        ok(tag + ': and the show is gone, played to the end, the header logo showing',
                           r.ask(sid, '!document.getElementById("vpSting") && VPSting.stats().last==="done"') is True and r.ask(sid, HEAD_SHOWN) is True, r.ask(sid, STATS))
                        # cut short mid-flight (a ball, a question, a song): the header logo is never left hidden
                        r.ask(sid, 'VPSting.start({layout:"phone", words:VPSting.phoneWords("BINGO","Sam")}); VPSting.frame(1.0); VPSting.frame(2.2); true')
                        hid = r.ask(sid, '!(%s)' % HEAD_SHOWN)
                        r.ask(sid, 'VPSting.stop("content"); true')
                        ok(tag + ': cut short mid-flight, the show goes at once and the header logo is given back',
                           hid is True and r.ask(sid, '!document.getElementById("vpSting") && !VPSting.playing()') is True and r.ask(sid, HEAD_SHOWN) is True, [hid, r.ask(sid, STATS)])
                finally:
                    r.close_tab(tid)
        # prefers-reduced-motion: the simple fade, no flight, and the header logo is never hidden
        tid, sid = r.open('/app/trivia/play?demo=1', before='window.__vpStingManual=true;', width=390, height=844)
        r.B.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-reduced-motion', 'value': 'reduce'}]}, session=sid)
        r.B.call('Page.reload', {}, session=sid)
        time.sleep(1)
        if phone_show_ready(r, sid):
            r.ask(sid, 'VPSting.frame(1.0); VPSting.frame(2.0); VPSting.frame(2.2); true')   # its fade ends at 2.3 s
            v = r.ask(sid, LAND) or {}
            ok('reduced motion: no flight, the header logo is not hidden, and the show is a fade',
               r.ask(sid, 'matchMedia("(prefers-reduced-motion: reduce)").matches') is True and v.get('hidden') is False and (v.get('d') or 0) > 10, v)
        else:
            ok('reduced motion: the show starts', False, r.ask(sid, STATS))
        r.close_tab(tid)
    finally:
        r.close()


FIT_SIZES = ((1280, 720), (1920, 969), (1920, 1080), (3840, 2160), (390, 844))
# (path, what, the words, the line ids to measure, how to start it). Every format in the game order (Dean,
# 2 Nov 2026: trivia, musical bingo, bingo, raffles). The raffle demo opens on a draw, so the show is started
# on its real screen by hand, with the screen's own words (raffle/screen.html onMsg).
RAFFLE_LINE = '<i>IT\u2019S</i> RAFFLE <i>TIME</i>'
FIT_PAGES = (('/app/trivia/screen?demo=1', 'trivia screen', ['LET\u2019S PLAY', 'TRIVIA'], ['vpsL1', 'vpsL2s'], None),
             ('/app/musical/screen?demo=1', 'musical bingo screen', ['LET\u2019S PLAY', 'MUSICAL BINGO'], ['vpsL1', 'vpsL2s'], None),
             ('/tv?demo=1', 'bingo TV', ['LET\u2019S PLAY', 'BINGO'], ['vpsL1', 'vpsL2s'], None),
             ('/app/raffle/screen?demo=1', 'raffle screen', ['IT\u2019S RAFFLE TIME'], ['vpsL3s'],
              'VPSting.start({words:{line:%s}}); true' % json.dumps(RAFFLE_LINE)))
# The rest of the show, after the words: the neon triangle and the venueplay wordmark, painted boxes (after the
# stage's scale and their own transforms), at the middle (the triangle dives into the a) and the end (the logo
# has flown to the corner and pulses). Neither may leave the window at any size (4 Nov 2026).
FIT_FRAMES = ((1.6, 'the middle (the triangle dives into the a)'), (3.8, 'the end (the logo in the corner)'))
ART = r"""(function(){
  var W=innerWidth, H=innerHeight, out={W:W, H:H};
  [["tri","vpsTg"],["word","vpsWg"]].forEach(function(p){ var e=document.getElementById(p[1]); if(!e) return;
    var b=e.getBoundingClientRect(), o=+getComputedStyle(e.closest("svg")).opacity;
    out[p[0]]={l:b.left,t:b.top,r:b.right,b:b.bottom,w:b.width,h:b.height,op:o}; });
  return out;
})()"""
def art_verdict(v):
    if not isinstance(v, dict): return 'nothing measured'
    W, H = v['W'], v['H']
    for k, name in (('tri', 'the neon triangle'), ('word', 'the venueplay wordmark')):
        b = v.get(k)
        if not b: return name + ' is missing'
        if b['op'] < 0.5 or b['w'] < 2: continue   # not painted at this moment (the triangle vanishes into the a)
        if b['l'] < -1 or b['t'] < -1 or b['r'] > W + 1 or b['b'] > H + 1:
            return '%s runs off the %dx%d window: left %d top %d right %d bottom %d' % (name, W, H, b['l'], b['t'], b['r'], b['b'])
    if not (v['word']['op'] >= 0.5 and v['word']['w'] > 10): return 'the venueplay wordmark is not painted'
    return ''
# THE NEW LOGO, NOT THE OLD ONE (Dean, 1 Nov 2026, F4): the wordmark the show paints is the one in
# /brand/vp-mark.svg #wordmark (its white letters), point for point, and the triangle is the neon one
# (the pink tube and its pale core both lit) while the words are up.
LOGO = r"""(function(){
  var g=document.getElementById("vpsWg"), band=document.getElementById("vpsBand"), core=document.getElementById("vpsCore"); if(!g) return null;
  var d=[].map.call(g.querySelectorAll("path"), function(p){ return p.getAttribute("d"); }).join("");
  return { nums:(d.match(/-?\d+(?:\.\d+)?/g)||[]).map(Number), band:band&&band.getAttribute("fill"), bandOp:band?+(band.getAttribute("opacity")||1):0,
           core:core&&core.getAttribute("fill"), coreOp:core?+(core.getAttribute("opacity")||0):0, coreD:!!(core&&core.getAttribute("d")) };
})()"""
def brand_wordmark_nums():
    import re
    s = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'venueplay', 'brand', 'vp-mark.svg')).read()
    g = re.search(r'<g id="wordmark">(.*?)</g>', s, re.S).group(1)
    d = ''.join(dd for a, dd in re.findall(r'<path ([^>]*?)d="([^"]*)"', g) if 'currentColor' in a)
    return [float(x) for x in re.findall(r'-?\d+(?:\.\d+)?', d)]
def logo_verdict(v, want):
    if not isinstance(v, dict) or not v.get('nums'): return 'no wordmark painted'
    got = v['nums']
    if len(got) != len(want): return 'the wordmark has %d numbers, /brand/vp-mark.svg #wordmark has %d: not the same drawing' % (len(got), len(want))
    worst = max(abs(a - b) for a, b in zip(got, want))
    if worst > 1: return 'the wordmark drifts from /brand/vp-mark.svg #wordmark by up to %.1f font units' % worst
    if (v.get('band') or '').upper() != '#FF1F8E' or v.get('bandOp', 0) < 0.9: return 'the triangle tube is not lit pink: %s at %s' % (v.get('band'), v.get('bandOp'))
    if (v.get('core') or '').upper() != '#FFD6EA' or v.get('coreOp', 0) < 0.9 or not v.get('coreD'): return 'the triangle has no lit neon core: %s at %s' % (v.get('core'), v.get('coreOp'))
    return ''
# The painted text, not the boxes around it: a Range over each line's text gives the rect the glyphs occupy,
# after every transform (the stage's scale and the line's own slam). Read at 0.9 s, when both lines are in.
FIT = r"""(function(ids){
  function box(e){ if(!e) return null; var g=document.createRange(); g.selectNodeContents(e); var b=g.getBoundingClientRect();
    return {text:e.textContent.replace(/\s+/g," ").trim(), l:b.left, t:b.top, r:b.right, b:b.bottom, w:b.width, h:b.height,
            op:+getComputedStyle(e.closest(".vps-t,.vpp-t")||e).opacity}; }
  var W=innerWidth, H=innerHeight, out={W:W, H:H, lines:ids.map(function(i){ return box(document.getElementById(i)); })};
  var st=document.getElementById("vpsStage"); if(st){ var b=st.getBoundingClientRect(); out.stage=[b.left,b.top,b.width,b.height]; }
  return out;
})(%s)"""

def fit_verdict(v, want_text, phone=False):
    """'' when every line is painted, visible, inside the window and centred (and the stage is the fitted box), else why."""
    if not isinstance(v, dict) or not v.get('lines'): return 'nothing measured'
    W, H = v['W'], v['H']
    for ln, want in zip(v['lines'], want_text):
        if not ln: return 'a line is missing'
        if want and ln['text'] != want: return 'shows %r, wanted %r' % (ln['text'], want)
        if ln['w'] < 10 or ln['h'] < 10 or ln['op'] < 0.5: return '%r is not painted (%sx%s, opacity %s)' % (ln['text'], round(ln['w']), round(ln['h']), ln['op'])
        if ln['l'] < -1 or ln['t'] < -1 or ln['r'] > W + 1 or ln['b'] > H + 1:
            return '%r runs off the %dx%d window: left %d top %d right %d bottom %d' % (ln['text'], W, H, ln['l'], ln['t'], ln['r'], ln['b'])
        if abs((ln['l'] + ln['r']) / 2 - W / 2) > W * 0.02:
            return '%r is off centre: its middle at %d, the window\'s at %d' % (ln['text'], (ln['l'] + ln['r']) / 2, W / 2)
    if not phone:
        s = min(W / 1920.0, H / 1080.0); want = [(W - 1920 * s) / 2, (H - 1080 * s) / 2, 1920 * s, 1080 * s]
        got = v.get('stage') or []
        if len(got) != 4 or any(abs(a - b) > 2 for a, b in zip(got, want)):
            return 'the 1920x1080 stage is painted at %s, the fitted box is %s' % ([round(x) for x in got], [round(x) for x in want])
    return ''

# THE SHOW KEEPS TO THE TV'S 5% SAFE BOX (19 Dec 2026, review r1 of the tv-fullbleed fix). A TV may crop 5% off each edge
# (tools/TV-SAFE-AREA-DECISION.md), so the words, the neon triangle and the wordmark the show paints stay inside the
# middle 90% of the window, not just inside the window. tools/tv-fullbleed-in-chrome.test.py used to see this by chance
# (its looks fell under the show); it now waits the show out, so this is where it is judged.
def safe_verdict(words, arts):
    """'' when every painted line (FIT) and the triangle and wordmark (ART, each frame) sit inside the 5% safe box."""
    if not isinstance(words, dict) or not words.get('lines'): return 'nothing measured'
    W, H = words['W'], words['H']
    L, T, R, B = W * 0.05 - 1, H * 0.05 - 1, W * 0.95 + 1, H * 0.95 + 1
    boxes = [(repr(ln['text']), ln) for ln in words['lines'] if ln and ln['w'] >= 10 and ln['op'] >= 0.5]
    if not boxes: return 'no line painted'
    for when, av in arts:
        if not isinstance(av, dict): return 'nothing measured at ' + when
        for k, name in (('tri', 'the neon triangle'), ('word', 'the venueplay wordmark')):
            b = av.get(k)
            if b and b['op'] >= 0.5 and b['w'] >= 2: boxes.append(('%s at %s' % (name, when), b))
    for name, b in boxes:
        if b['l'] < L or b['t'] < T or b['r'] > R or b['b'] > B:
            return '%s leaves the 5%% safe box (%d,%d to %d,%d) of the %dx%d window: left %d top %d right %d bottom %d' % (
                name, L + 1, T + 1, R - 1, B - 1, W, H, b['l'], b['t'], b['r'], b['b'])
    return ''

def show_fits():
    print('\n8. The TV show fits the window it is on, at every size (3 Nov 2026)')
    r = RIG.Rig()
    try:
        want_logo = brand_wordmark_nums()
        for path, what, words, ids, start in FIT_PAGES:
            for w, h in FIT_SIZES:
                tag = '%s at %dx%d' % (what, w, h)
                tid, sid = r.open(path, before='window.__vpStingManual=true;', width=w, height=h)
                try:
                    if start:
                        r.until(sid, 'document.readyState==="complete" && !!window.VPSting && !!document.querySelector(".tv-corner")', 15); time.sleep(0.5)
                        r.ask(sid, start)
                    if r.until(sid, 'window.VPSting && VPSting.playing()', 15) is not True:
                        ok(tag + ': the show starts', False, r.ask(sid, STATS)); continue
                    # one ask: step to 0.9 s and measure before the demo's first content can end the show
                    v = r.ask(sid, 'VPSting.frame(0.9) && ' + FIT % json.dumps(ids))
                    why = fit_verdict(v, words)
                    ok(tag + ': ' + ' and '.join(words) + ' painted wholly inside the window, centred, on the fitted stage', why == '', why + '   ' + json.dumps(v)[:200])
                    if (w, h) == (1920, 1080):
                        lv = r.ask(sid, LOGO)
                        why = logo_verdict(lv, want_logo)
                        ok(tag + ': the show paints the new venueplay logo (/brand/vp-mark.svg) and the neon triangle', why == '', why)
                    shot(r, sid, 'sting-8-%s-%dx%d' % (what.replace(' ', '-'), w, h))
                    if (w, h) == (390, 844): continue   # a TV page at phone size: the words are the point
                    arts = []
                    for t, when in FIT_FRAMES:
                        av = r.ask(sid, '(VPSting.frame(%s), %s)' % (t, ART))
                        arts.append((when, av))
                        why = art_verdict(av)
                        ok(tag + ': at ' + when + ' the neon triangle and the wordmark are inside the window', why == '', why + '   ' + json.dumps(av)[:240])
                    why = safe_verdict(v, arts)
                    ok(tag + ': the words (0.9 s), the triangle and the wordmark (the middle, the end) keep to the 5% safe box a TV may crop to', why == '', why)
                finally:
                    r.close_tab(tid)
        # the phone's own show (portrait, laid out from the window), on the bingo phone's demo, at 390x844
        tid, sid = r.open('/play?demo=1&sting=1', before='window.__vpStingManual=true;', width=390, height=844)
        try:
            r.until(sid, 'document.readyState==="complete" && !!window.VPSting', 15); time.sleep(1.5)
            if not r.ask(sid, 'VPSting.playing()'):
                r.ask(sid, 'VPSting.start({layout:"phone", words:VPSting.phoneWords("TRIVIA","")}); true')
            v = r.ask(sid, 'VPSting.playing() && VPSting.frame(0.8) && ' + FIT % json.dumps(['vppL1', 'vppL2s']))
            why = fit_verdict(v, ['', ''], phone=True)
            ok('phone show at 390x844: both lines are painted wholly inside the screen, centred', why == '', why + '   ' + json.dumps(v)[:200])
            shot(r, sid, 'sting-8-phone-390x844')
        finally:
            r.close_tab(tid)
        # 17 Nov 2026 (422 item 1): the phone show is one phone-wide column (never wider than 460 px) centred in the window, on a
        # laptop as on a phone: both lines inside the column and not on top of each other, the wordmark no wider than the column
        COL = r"""(function(){ function bx(e){ if(!e) return null; var g=document.createRange(); g.selectNodeContents(e); var b=g.getBoundingClientRect(); return [b.left,b.top,b.right,b.bottom]; }
          var wg=document.getElementById("vppWg"), w=wg?wg.getBoundingClientRect():null;
          function el(i){ var b=document.getElementById(i).getBoundingClientRect(); return [b.left,b.top,b.right,b.bottom]; }
          return {W:innerWidth, H:innerHeight, l1:bx(document.getElementById("vppL1s")||document.getElementById("vppL1")), l2:bx(document.getElementById("vppL2s")), e1:el("vppL1"), e2:el("vppL2"), wm:w?[w.left,w.top,w.right,w.bottom]:null}; })()"""
        for path, what in LAND_PAGES:
            for w, h in ((390, 844), (1280, 720), (1440, 900)):
                tag = '%s phone show at %dx%d' % (what, w, h)
                tid, sid = r.open(path, before='window.__vpStingManual=true;', width=w, height=h)
                try:
                    if not phone_show_ready(r, sid):
                        ok(tag + ': the show starts', False, r.ask(sid, STATS)); continue
                    r.ask(sid, 'VPSting.stop("test"); VPSting.start({layout:"phone", words:VPSting.phoneWords("BINGO","")}); true')
                    r.ask(sid, 'VPSting.frame(0.8); true')
                    a = r.ask(sid, COL) or {}
                    r.ask(sid, 'VPSting.frame(1.3); true')
                    b = r.ask(sid, COL) or {}
                    cw = min(a.get('W', 0), 460); x0 = (a.get('W', 0) - cw) / 2.0
                    l1, l2, wm = a.get('l1'), a.get('l2'), b.get('wm')
                    why = ''
                    if not (l1 and l2 and wm): why = 'not measured %s' % json.dumps([a, b])[:200]
                    elif l1[0] < x0 - 2 or l1[2] > x0 + cw + 2 or l2[0] < x0 - 2 or l2[2] > x0 + cw + 2: why = 'a line leaves the %d px column: %s %s' % (cw, [round(x) for x in l1], [round(x) for x in l2])
                    elif a['e1'][3] > a['e2'][1] + 2: why = 'the two lines overlap: first line box ends at %d, second starts at %d' % (a['e1'][3], a['e2'][1])
                    elif wm[0] < x0 - 2 or wm[2] > x0 + cw + 2: why = 'the wordmark (%d to %d) is wider than the %d px column' % (wm[0], wm[2], cw)
                    ok(tag + ': both lines sit in the centred column, apart, and the wordmark is no wider than the column', why == '', why)
                    shot(r, sid, 'sting-8-phone-%s-%dx%d' % (what.replace(' ', '-'), w, h))
                finally:
                    r.close_tab(tid)
    finally:
        r.close()


def other_format_started():
    print('\n9. A trivia console starts its round with /tv on air: /tv never plays LET\'S PLAY BINGO over it (Dean, 15 Nov 2026)')
    SET = '33333333-3333-4333-8333-333333333339'
    r = RIG.Rig(host_pages=('/app/trivia/host.html',))
    try:
        row = {'id': SET, 'title': 'Pub Classics', 'question_count': 2, 'visibility': 'public', 'owner_venue_id': r.W.info['venue'], 'status': 'active'}
        r.db['vp_question_sets'] = [row]
        r.W.seed('vp_question_sets', [row])
        r.W.seed('vp_questions', [{'id': 'q9-%d' % i, 'set_id': SET, 'seq': i, 'question': 'Question %d?' % i, 'text': 'Question %d?' % i,
                                   'options': ['Red', 'Green', 'Blue', 'Gold'], 'correct_index': 2} for i in (1, 2)])
        _, t1 = r.open('/tv?venue=' + r.W.info['slug'], width=1280, height=720)
        r.until(t1, '!!document.getElementById("adsRoot") && !!window.VPSting', 15); time.sleep(1.5)
        _, host = r.open('/app/trivia/host.html?venue=' + r.W.info['venue'], width=1280, height=900)
        r.until(host, 'document.readyState==="complete" && !!document.getElementById("startBtn") && !document.getElementById("startBtn").disabled', 25); time.sleep(2)
        r.ask(host, 'document.getElementById("cfgCount").value="2"; document.getElementById("cfgCount").dispatchEvent(new Event("input")); true')
        r.ask(host, 'setTimeout(function(){ document.getElementById("startBtn").click(); }, 0); true'); time.sleep(2)
        if r.ask(host, '!!document.getElementById("vpTakeover")') is True:
            r.ask(host, 'document.getElementById("vpTakeoverGo").click(); true'); time.sleep(2)
        FR = '(function(){var f=document.getElementById("gameFrame");try{return f.style.display==="block" && (f.getAttribute("src")||"").indexOf("/app/trivia/screen")>=0 && !!f.contentWindow.VPSting;}catch(x){return false;}})()'
        ok('the trivia lobby is open and /tv has the trivia screen in its frame', r.until(t1, FR, 30) is True, r.ask(t1, '(document.getElementById("gameFrame")||{}).src'))
        before = r.ask(t1, STATS) or {}
        r.ask(host, 'setTimeout(function(){ document.getElementById("startBtn").click(); }, 0); true'); time.sleep(1)
        for _ in range(3):
            if r.ask(host, '!!document.getElementById("vpAskGo") || !!document.querySelector(".vp-ask button")') is True:
                r.ask(host, '(function(){ var b=document.getElementById("vpAskGo")||document.querySelector(".vp-ask button"); b.click(); return true; })()'); time.sleep(1)
        FS = 'document.getElementById("gameFrame").contentWindow.VPSting.stats()'
        ok('CONTROL: the round starts: the console offers First question',
           r.until(host, '!!document.getElementById("firstQBtn") && document.getElementById("firstQBtn").textContent==="First question"', 20) is True,
           r.ask(host, '(document.getElementById("runBody")||{}).innerText'))
        time.sleep(4.5)
        ok('Start round no longer plays the show: the trivia screen in the frame has played none yet (Dean, 16 Nov 2026)',
           (r.ask(t1, FS) or {}).get('plays') == 0, r.ask(t1, FS))
        # FIRST QUESTION PLAYS IT, and the question waits for it (no answer time lost under the show)
        r.ask(host, 'document.getElementById("firstQBtn").click(); true')
        ok('First question plays the trivia screen\'s own show (it heard "intro"), with nobody joined',
           r.until(t1, FS + '.plays>=1', 6) is True, r.ask(t1, FS))
        ok('  its words are LET\'S PLAY / TRIVIA', r.ask(t1, '(function(){var d=document.getElementById("gameFrame").contentDocument, e=d.getElementById("vpsL2s"); return e ? e.textContent : null;})()') == 'TRIVIA',
           r.ask(t1, '(function(){var d=document.getElementById("gameFrame").contentDocument, e=d.getElementById("vpsL2s"); return e ? e.textContent : null;})()'))
        hb = r.ask(host, '(document.getElementById("firstQBtn")||{}).textContent||""') or ''
        ok('  the console counts the show down on the button, the way bingo holds its first ball ("Starting the show... 4")',
           hb.startswith('Starting the show... ') and r.ask(host, '!!(document.getElementById("firstQBtn")||{}).disabled') is True, hb)
        time.sleep(1.3)
        if SHOTS:
            try:
                import base64
                d = r.B.call('Page.captureScreenshot', {'format': 'png'}, session=t1)
                with open(os.path.join(SHOTS, 'trivia-first-question-show-1280x720.png'), 'wb') as f: f.write(base64.b64decode(d['data']))
            except Exception as e:
                print('  (screenshot not saved: %s)' % e)
        QUP = '(function(){var d=document.getElementById("gameFrame").contentDocument, q=d && d.getElementById("tvQ"); return !!q && !q.classList.contains("hidden") && q.getBoundingClientRect().height>0;})()'
        ok('  mid-show the question is not up yet on the TV', r.ask(t1, QUP) is False, r.ask(t1, FS))
        ok('then the first question comes up on the TV', r.until(t1, QUP, 15) is True, r.ask(t1, '(function(){var d=document.getElementById("gameFrame").contentDocument; return [].map.call(d.querySelectorAll(".layer"),function(l){return l.id+":"+l.className;}).join(" ");})()'))
        st = r.ask(t1, FS) or {}
        ok('  and the show ran its whole length: played once, never cut short by the question', st.get('plays') == 1 and st.get('cutShort') == 0 and st.get('playing') is False, st)
        if SHOTS:
            try:
                d = r.B.call('Page.captureScreenshot', {'format': 'png'}, session=t1)
                with open(os.path.join(SHOTS, 'trivia-first-question-up-1280x720.png'), 'wb') as f: f.write(base64.b64decode(d['data']))
            except Exception as e:
                print('  (screenshot not saved: %s)' % e)
        after = r.ask(t1, STATS) or {}
        ok('/tv itself played NO show: no LET\'S PLAY BINGO over the trivia game', after.get('plays') == before.get('plays') == 0, [before, after])
    finally:
        r.close()


if __name__ == '__main__':
    full_show()
    ball_mid_show()
    other_games()
    phone_landing()
    show_fits()
    other_format_started()
    # the gate reads the last line: "ALL n CHECKS PASSED" is a pass (release-check suite_passed)
    print('\nALL %d CHECKS PASSED' % ran if not bad else '\n%d OF %d CHECKS FAILED' % (bad, ran))
    sys.exit(1 if bad else 0)
