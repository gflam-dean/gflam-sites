#!/usr/bin/env python3
"""THE TV AND THE PHONE AFTER A GAME, IN A REAL BROWSER (live play audit, 20 Oct 2026).

Two faults the live play audit found by playing a night through, which every suite in the gate had
missed because none of them ran a SECOND game on the same screen and phone:

  1. The TV kept "BINGO! <last winner> WINS <prize>" up over the next lobby, instead of the QR.
     A real-balls night: Open lobby, Start, call numbers, Winner!, End game (the TV goes to the ads),
     then Open lobby for the next game. The console said the TV was showing the join code.
  2. A phone on "Tonight you play on paper" (a real-balls night) never moved on to the next game.
     The typed-code lookup gave up after 225 tries (thirty minutes, shorter than a night), and every
     mode message started a second chain of it on the same counter.

Plus the small things found the same night: the winner's phone kept YOU WON through the next lobby,
a line winner's phone forgot the line when somebody else won two lines, the "No sound" toast on the
musical TV covered the JOIN NOW QR, the Go fullscreen chip sat on the ads all night, and the paper
notice covered the whole page (no header, no venue, no Help).

Same rig as tools/console-in-chrome.test.py (tools/browser-rig/rig.py): the repo's own pages, the
REAL game Worker in jsc, supabase-js replaced by a stand-in that carries realtime between tabs, and
headless Chrome. The phone's long timers (4 s and over) run forty times fast, so half an hour of a
night passes in under a minute; nothing else about the page is changed.

    python3 tools/tv-and-phone-in-chrome.test.py            screenshots go to $VP_SHOTS if set
"""
import io, json, os, sys, time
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

VISIBLE = ('(function(id){var e=document.getElementById(id);if(!e)return false;var s=getComputedStyle(e),b=e.getBoundingClientRect();'
           'return !e.classList.contains("hidden")&&s.display!=="none"&&s.visibility!=="hidden"&&b.width>0&&b.height>0;})')
def vis(i): return VISIBLE + '(%s)' % json.dumps(i)

# The phone's clock: long timers forty times fast. Records every realtime channel name, and every
# Worker call, so the test can talk on the phone's channel and count what it asks.
FAST = r'''(function(){
  var st=window.setTimeout, si=window.setInterval;
  function f(ms){ return (typeof ms==="number" && ms>=4000) ? ms/__F__ : ms; }
  window.setTimeout=function(fn,ms){ var a=[].slice.call(arguments); a[1]=f(ms); return st.apply(window,a); };
  window.setInterval=function(fn,ms){ var a=[].slice.call(arguments); a[1]=f(ms); return si.apply(window,a); };
  window.__bc=[]; var BC=window.BroadcastChannel;
  window.BroadcastChannel=function(n){ if(window.__bc.indexOf(n)<0) window.__bc.push(n); return new BC(n); };
  window.__BC=BC; window.__calls=[];
  var rf=window.fetch; window.fetch=function(u){ try{ window.__calls.push({u:String(u), t:Date.now()}); }catch(e){} return rf.apply(window, arguments); };
  window.__say=function(m){ window.__bc.forEach(function(n){ if(n.indexOf("fake-rt:")===0){ var c=new BC(n); c.postMessage({event:"msg", payload:m}); c.close(); } }); return true; };
})();'''
def fast(k=40): return FAST.replace('__F__', str(k))

def join(r, phone, name):
    """Type a name and tap Join ONCE, as a punter does. The test waited for the page first (r.phone_ready:
    the scripts have run and Join says Join, and the Worker has been asked about the room), so a second
    tap is never needed; this used to tap up to three times, which hid the very fault it was retrying."""
    r.ask(phone, 'document.getElementById("nameIn").value=%s; document.getElementById("joinBtn").click(); true' % json.dumps(name))
    return r.until(phone, vis('vWait'), 15) is True

def console(r):
    tid, host = r.open('/app/')
    ok('the console loads, signed in, on the games menu', r.until(host, '!!document.querySelector(\'[data-game="bingo"]\') && document.querySelector(\'[data-game="bingo"]\').offsetParent!==null', 25) is True)
    r.ask(host, 'document.querySelector(\'[data-game="bingo"]\').click(); true')
    r.until(host, '!document.getElementById("setupBlock").classList.contains("hidden")')
    time.sleep(1.5)
    return tid, host

def set_setup(r, host, caller):
    r.ask(host, ('var $=function(i){return document.getElementById(i)};$("prizeInput").value="Meat tray";'
                 '$("paidSel").value="";$("paidSel").dispatchEvent(new Event("change"));$("cardsSel").value="1";'
                 '$("callerChk").checked=%s;$("callerChk").dispatchEvent(new Event("change"));true') % ('true' if caller else 'false'))

def tap_start(r, host):
    r.ask(host, 'setTimeout(function(){ document.getElementById("startBtn").click(); }, 0); true')
    time.sleep(1.5)
    if r.ask(host, '!!document.getElementById("vpTakeover")') is True:
        r.ask(host, 'document.getElementById("vpTakeoverGo").click(); true'); time.sleep(1.5)

def caller_night(r, host, numbers):
    """A real-balls night: Open lobby, Start, tap the numbers on the grid."""
    set_setup(r, host, True)
    tap_start(r, host)
    r.until(host, '/Start/i.test(document.getElementById("startBtn").textContent)', 10)
    tap_start(r, host)
    up = r.until(host, vis('callerGrid'), 10)
    for n in numbers:
        r.ask(host, 'document.querySelector(\'#callerGrid [data-n="%d"]\').click(); true' % n); time.sleep(0.4)
    return up

def end_game(r, host):
    r.ask(host, 'setTimeout(function(){ document.getElementById("endGameBtn").click(); }, 0); true')   # arms (INBOX 836)
    time.sleep(1.3)
    r.ask(host, 'setTimeout(function(){ document.getElementById("endGameBtn").click(); }, 0); true')   # the second tap ends
    time.sleep(2.5)


# ======================================================================================
def tv_old_winner():
    print('\nFAULT 1: a real-balls winner, End game, then Open lobby: the TV must show the QR, not last game\'s winner')
    r = RIG.Rig()
    try:
        # The TV's clock can be moved forward (window.__shift ms), so the chip's thirty second hold passes in a moment.
        ttid, tv = r.open('/tv?venue=' + r.W.info['slug'], before='(function(){var n=Date.now;window.__shift=0;Date.now=function(){return n()+window.__shift;};})();')
        ok('the TV loads on the ads', r.until(tv, vis('adsRoot'), 15) is True)
        time.sleep(2)
        ok('CONTROL: the Go fullscreen chip is there for whoever sets the TV up', r.until(tv, vis('tvFsBtn'), 3) is True)
        ctid, host = console(r)
        ok('a real-balls night starts and the grid is up', caller_night(r, host, [5, 17, 42]) is True)
        r.ask(host, 'document.getElementById("callerWinBtn").click(); true'); time.sleep(0.8)
        r.ask(host, 'document.getElementById("callerConfirmBtn").click(); true')
        ok('CONTROL: the TV celebrates the winner during the game', r.until(tv, vis('tvWin'), 10) is True,
           r.ask(tv, 'document.body.innerText.replace(/\\s+/g," ").slice(0,200)'))
        shot(r, tv, 'tv-1-winner-during-game')
        end_game(r, host)
        ok('End game: the TV goes to the ads', r.until(tv, vis('adsRoot'), 10) is True)
        time.sleep(1.5)   # the TV is a window of its own (rig.open), so its timers run as a venue TV's do
        # Somebody touches the remote: the chip is back for its thirty second hold, measured from now.
        r.ask(tv, 'document.dispatchEvent(new Event("keydown")); window.__shift=25000; document.dispatchEvent(new Event("fullscreenchange")); true'); time.sleep(0.5)
        ok('a key brings the Go fullscreen chip back, and it is still there 25 seconds on', r.ask(tv, vis('tvFsBtn')) is True)
        r.ask(tv, 'window.__shift=31000; document.dispatchEvent(new Event("fullscreenchange")); true'); time.sleep(0.5)
        ok('and the Go fullscreen chip is not on the venue\'s ads any more (thirty seconds untouched)', r.ask(tv, vis('tvFsBtn')) is False)
        r.ask(tv, 'window.__shift=0; true')   # the clock back, so nothing after this runs half a minute late
        shot(r, tv, 'tv-1b-ads-no-fullscreen-chip')
        # from here on, record whether the old winner card is EVER painted, even for a moment
        r.ask(tv, 'window.__winSeen=0; setInterval(function(){ if(%s) window.__winSeen++; }, 20); true' % vis('tvWin'))
        set_setup(r, host, False)
        tap_start(r, host)
        ok('the next lobby is open on the console', r.until(host, 'document.getElementById("startBtn").textContent==="Start calling numbers"', 10) is True,
           r.ask(host, 'document.getElementById("startBtn").textContent'))
        time.sleep(3)
        shot(r, tv, 'tv-2-next-lobby')
        ok('THE TV SHOWS THE JOIN SCREEN (the QR) for the new lobby', r.until(tv, vis('tvLobby'), 8) is True,
           r.ask(tv, 'document.body.innerText.replace(/\\s+/g," ").slice(0,200)'))
        ok('and not "BINGO! ... WINS" from the game before', r.ask(tv, vis('tvWin')) is False)
        time.sleep(6)
        ok('still the QR a few seconds later (the lobby is not swallowed by a refresh)', r.ask(tv, vis('tvLobby')) is True and r.ask(tv, vis('tvWin')) is False)
        ok('and last game\'s winner never flashed up in between (the ads forgot it)', r.ask(tv, 'window.__winSeen') == 0, r.ask(tv, 'window.__winSeen'))
        ok('no script errors on the TV', r.ask(tv, 'window.__errs.length') == 0, r.ask(tv, 'JSON.stringify(window.__errs)'))
    finally:
        r.close()


# ======================================================================================
def tv_missed_idle():
    print('\nFAULT 1, the other road: a TV that missed End game (a wifi blip) and hears the next lobby straight after a win')
    r = RIG.Rig()
    try:
        ttid, tv = r.open('/tv?venue=' + r.W.info['slug'], before=fast(1))
        r.until(tv, vis('adsRoot'), 15); time.sleep(1.5)
        say = lambda m: r.ask(tv, 'window.__say(%s)' % json.dumps(m))
        say({'t': 'mode', 'mode': 'bingo', 'caller': False}); time.sleep(0.3)
        say({'t': 'state', 'pattern': 'one', 'prize': 'Meat tray', 'called': [4, 8, 15], 'active': True, 'caller': False}); time.sleep(0.3)
        say({'t': 'winner', 'pid': 'p1', 'name': 'Sam', 'cardNo': 696, 'pattern': 'one', 'prize': 'Meat tray', 'winners': [{'pid': 'p1', 'name': 'Sam', 'cardNo': 696}], 'cont': False})
        ok('CONTROL: the TV shows the winner', r.until(tv, vis('tvWin'), 6) is True, r.ask(tv, 'document.body.innerText.replace(/\\s+/g," ").slice(0,160)'))
        say({'t': 'state', 'pattern': 'one', 'prize': 'Meat tray', 'called': [4, 8, 15], 'active': True, 'caller': False}); time.sleep(1)
        ok('a routine refresh mid-celebration does NOT wipe the winner (a phone waking up resends state)', r.ask(tv, vis('tvWin')) is True)
        say({'t': 'mode', 'mode': 'bingo', 'caller': False}); time.sleep(0.2)
        say({'t': 'state', 'pattern': 'one', 'prize': 'Bar tab', 'called': [], 'active': False, 'caller': False, 'join_code': r.W.info['code']})
        ok('the next lobby (nothing running, no ball called) puts the QR up, not the old winner', r.until(tv, vis('tvLobby'), 6) is True and r.ask(tv, vis('tvWin')) is False,
           r.ask(tv, 'document.body.innerText.replace(/\\s+/g," ").slice(0,160)'))
    finally:
        r.close()


# ======================================================================================
def tv_confirm_shows_win():
    print('\nCONFIRM WINNER (Dean, live, 6 Nov 2026): the TV shows BINGO! and the name as soon as the host confirms, once')
    r = RIG.Rig()
    try:
        ttid, tv = r.open('/tv?venue=' + r.W.info['slug'], before=fast(1))
        r.until(tv, vis('adsRoot'), 15); time.sleep(1.5)
        say = lambda m: r.ask(tv, 'window.__say(%s)' % json.dumps(m))
        # every piece of confetti the wall ever adds, counted as it is added
        r.ask(tv, '(function(){ window.__conf=0; new MutationObserver(function(ms){ ms.forEach(function(m){ [].forEach.call(m.addedNodes, function(n){ if(n.classList && n.classList.contains("confetti")) window.__conf++; }); }); }).observe(document.body, { childList:true, subtree:true }); return 1; })()')
        say({'t': 'mode', 'mode': 'bingo', 'caller': False}); time.sleep(0.3)
        say({'t': 'state', 'pattern': 'one', 'prize': 'Meat tray', 'called': [4, 8, 15], 'active': True, 'caller': False}); time.sleep(0.3)
        say({'t': 'claim_pending', 'name': 'Sam', 'names': ['Sam']})
        ok('CONTROL: a BINGO puts "BINGO? Checking" up', r.until(tv, vis('tvClaim'), 6) is True)
        win = {'t': 'winner', 'wid': 'h-test-1', 'held': True, 'pid': 'p1', 'name': 'Sam', 'cardNo': 696, 'pattern': 'one', 'prize': 'Meat tray',
               'winners': [{'pid': 'p1', 'name': 'Sam', 'cardNo': 696}], 'shared': False, 'cont': False}
        say(win)
        ok('Confirm winner: the TV goes straight to the win, naming Sam and the prize', r.until(tv, vis('tvWin'), 6) is True and r.ask(tv, vis('tvClaim')) is False
           and 'SAM' in (r.ask(tv, 'document.getElementById("tvWin").innerText') or '').upper(), r.ask(tv, 'document.getElementById("tvWin").innerText'))
        time.sleep(14)   # the celebration has run its course (nine seconds of bursts) and the confetti has fallen
        c0 = r.ask(tv, 'window.__conf')
        ok('CONTROL: the confirmed win celebrated (confetti fell)', (c0 or 0) > 0, c0)
        say(dict(win, held=False, shown=True)); time.sleep(1.5)
        ok('Finish game sends it again: the win stays up and does NOT celebrate a second time', r.ask(tv, vis('tvWin')) is True and r.ask(tv, 'window.__conf') == c0,
           [r.ask(tv, vis('tvWin')), c0, r.ask(tv, 'window.__conf')])
        say(dict(win, held=False, shown=True, cont=True, next='two', nextPrize='Bar tab')); time.sleep(0.4)
        ok('Keep playing: the wall is back on the numbers at once, no second celebration', r.until(tv, vis('tvRun'), 3) is True and r.ask(tv, vis('tvWin')) is False and r.ask(tv, 'window.__conf') == c0,
           [r.ask(tv, vis('tvRun')), r.ask(tv, vis('tvWin')), r.ask(tv, 'window.__conf')])
    finally:
        r.close()


# ======================================================================================
def phone_paper(entry):
    print('\nFAULT 3: a phone on "Tonight you play on paper" (%s) follows the room after a long real-balls night' % entry)
    r = RIG.Rig()
    try:
        path = '/play?room=' + r.W.info['code'] if entry == 'typed code' else '/play?venue=' + r.W.info['slug']
        ptid, phone = r.open(path, before=fast(), width=390, height=844)
        ok('the phone page loads, its scripts have run and the Worker has been asked about the room', r.phone_ready(phone) is True,
           r.ask(phone, 'document.readyState + " | " + document.getElementById("joinBtn").textContent'))
        ok('CONTROL: the phone joins', join(r, phone, 'Bea'))
        ctid, host = console(r)
        caller_night(r, host, [3, 33])
        ok('a real-balls night: the phone is told to play on paper', r.until(phone, vis('vPaper'), 15) is True,
           r.ask(phone, 'document.body.innerText.replace(/\\s+/g," ").slice(0,200)'))
        shot(r, phone, 'phone-1-paper-%s' % entry.replace(' ', '-'))
        hdr = r.ask(phone, '(function(){var h=document.querySelector(".ptop"),b=h.getBoundingClientRect();return document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)&&h.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2));})()')
        ok('the paper notice sits in the normal page: the VenuePlay header is on screen, not covered', hdr is True)
        ok('and the Help link is there and can be tapped', r.ask(phone, '(function(){var l=document.getElementById("vphLink");if(!l)return false;l.scrollIntoView();var b=l.getBoundingClientRect();return b.width>0&&document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)===l;})()') is True)
        ok('in bigger type (the heading at least 34px)', (r.ask(phone, 'parseFloat(getComputedStyle(document.querySelector("#vPaper .pbig")||document.body).fontSize)') or 0) >= 34)
        ok('the header does not claim to be reconnecting', r.ask(phone, 'document.getElementById("statusText").textContent') != 'Reconnecting',
           r.ask(phone, 'document.getElementById("statusText").textContent'))
        # the night goes on: 60 real seconds is forty minutes of the phone's own timers
        time.sleep(60)
        ok('forty phone-minutes later, still on paper (the night is still on)', r.ask(phone, vis('vPaper')) is True)
        n0 = len(r.ask(phone, 'window.__calls.filter(function(c){return /join\\/info|play\\/live/.test(c.u)}).map(function(c){return c.t})') or [])
        time.sleep(6)
        n1 = len(r.ask(phone, 'window.__calls.filter(function(c){return /join\\/info|play\\/live/.test(c.u)}).map(function(c){return c.t})') or [])
        ok('the phone is STILL asking where the room is (it used to give up after thirty minutes)', n1 - n0 >= 2, '%d asks in 6 s' % (n1 - n0))
        ok('and no faster than the slow poll allows (6 real s = 4 phone min; at most ~10 asks, not a runaway)', n1 - n0 <= 14, '%d asks in 6 s' % (n1 - n0))
        end_game(r, host)
        ok('End game: the paper notice comes down and the phone is back waiting', r.until(phone, vis('vWait'), 10) is True and r.ask(phone, vis('vPaper')) is False,
           r.ask(phone, 'document.body.innerText.replace(/\\s+/g," ").slice(0,200)'))
        shot(r, phone, 'phone-2-after-end-%s' % entry.replace(' ', '-'))
        res = r.W.ask('POST', '/session', {'venue_id': r.W.info['venue'], 'format': 'musical_bingo'}, {})
        ok('CONTROL: a musical bingo lobby is now open at the venue', res.get('status') == 200 and r.W.ask('GET', '/play/live?code=' + r.W.info['code'] + '&fresh=1')['body'].get('format') == 'musical_bingo', res)
        ok('THE PHONE FOLLOWS THE ROOM TO MUSICAL BINGO', r.until(phone, '/\\/app\\/musical\\/play/.test(location.pathname)', 15) is True,
           r.ask(phone, 'location.pathname + " | " + document.body.innerText.replace(/\\s+/g," ").slice(0,150)'))
    finally:
        r.close()


# ======================================================================================
def phone_one_chain():
    print('\nThe typed-code lookup is ONE chain, however many mode messages arrive')
    r = RIG.Rig()
    try:
        ptid, phone = r.open('/play?room=' + r.W.info['code'], before=fast(8), width=390, height=844)
        r.phone_ready(phone)
        ok('CONTROL: the phone joins', join(r, phone, 'Cal'))
        time.sleep(2)
        count = 'window.__calls.filter(function(c){return /join\\/info/.test(c.u)}).length'
        a0 = r.ask(phone, count); time.sleep(4); a1 = r.ask(phone, count)
        for i in range(12):
            r.ask(phone, 'window.__say({t:"mode", mode:"bingo"})'); time.sleep(0.3)
        time.sleep(1)
        b0 = r.ask(phone, count); time.sleep(4); b1 = r.ask(phone, count)
        base, after = a1 - a0, b1 - b0
        ok('CONTROL: the lookup is running (%d asks in 4 s)' % base, base >= 2, base)
        ok('twelve mode messages later it asks at the same rate, not twelve times as often (%d vs %d)' % (after, base), after <= base * 2 + 2, (base, after))
    finally:
        r.close()


# ======================================================================================
def phone_after_win():
    print('\nThe winner\'s phone, and a line winner\'s phone, after the game')
    r = RIG.Rig()
    try:
        ptid, phone = r.open('/play?room=' + r.W.info['code'], before=fast(), width=390, height=844)
        r.phone_ready(phone)
        r.ask(phone, 'window.__pid=null; window.__bc.forEach(function(n){ if(n.indexOf("fake-rt:")===0){ var c=new window.__BC(n); c.onmessage=function(e){ var m=e.data&&e.data.payload; if(m&&m.t==="join"&&m.pid) window.__pid=m.pid; }; } }); true')
        ok('CONTROL: the phone joins', join(r, phone, 'Dee'))
        time.sleep(2)
        pid = r.until(phone, 'window.__pid || localStorage.getItem("vp-pid-" + %s)' % json.dumps(r.W.info['code']), 8)
        ok('CONTROL: the phone announced itself on the channel', isinstance(pid, str) and len(pid) > 3, pid)
        say = lambda m: r.ask(phone, 'window.__say(%s)' % json.dumps(m))
        me = {'pid': pid, 'name': 'Dee', 'cardNo': 7}
        say({'t': 'state', 'pattern': 'full', 'prize': 'Meat tray', 'called': [1, 2, 3], 'active': True, 'session_id': 'sess-1', 'join_code': r.W.info['code']}); time.sleep(0.5)
        say({'t': 'winner', 'pid': pid, 'name': 'Dee', 'cardNo': 7, 'pattern': 'full', 'prize': 'Meat tray', 'winners': [me], 'cont': False})
        ok('CONTROL: the phone shows YOU WON', r.until(phone, vis('vWon'), 6) is True)
        say({'t': 'idle'}); time.sleep(0.3)
        say({'t': 'state', 'pattern': 'full', 'prize': 'Meat tray', 'called': [], 'active': False, 'session_id': None, 'join_code': None}); time.sleep(1)
        ok('End game: the winner keeps YOU WON to show at the bar', r.ask(phone, vis('vWon')) is True)
        say({'t': 'mode', 'mode': 'bingo'}); time.sleep(0.2)
        say({'t': 'state', 'pattern': 'one', 'prize': 'Bar tab', 'called': [], 'active': False, 'session_id': None, 'join_code': None}); time.sleep(0.3)
        say({'t': 'state', 'pattern': 'one', 'prize': 'Bar tab', 'called': [], 'active': False, 'session_id': 'sess-2', 'join_code': r.W.info['code']})
        ok('THE NEXT LOBBY OPENS: YOU WON gives way to the waiting screen', r.until(phone, vis('vWait'), 6) is True and r.ask(phone, vis('vWon')) is False,
           r.ask(phone, 'document.body.innerText.replace(/\\s+/g," ").slice(0,160)'))
        shot(r, phone, 'phone-3-next-lobby-after-win')
        # a line, then somebody else's two lines
        say({'t': 'started', 'pattern': 'one', 'prize': 'Bar tab'}); time.sleep(0.3)
        say({'t': 'winner', 'pid': pid, 'name': 'Dee', 'cardNo': 12, 'pattern': 'one', 'prize': 'Bar tab', 'winners': [{'pid': pid, 'name': 'Dee', 'cardNo': 12}], 'cont': True, 'next': 'two', 'nextPrize': 'Meat tray'}); time.sleep(0.6)
        say({'t': 'winner', 'pid': 'someone-else', 'name': 'Sam', 'cardNo': 690, 'pattern': 'two', 'prize': 'Meat tray', 'winners': [{'pid': 'someone-else', 'name': 'Sam', 'cardNo': 690}], 'cont': False})
        ok('CONTROL: somebody else won two lines: Nice game', r.until(phone, vis('vLost'), 6) is True)
        txt = r.ask(phone, 'document.getElementById("lostSub").innerText')
        shot(r, phone, 'phone-4-line-winner-nice-game')
        ok('the line this phone won is still there: "You won One line ... see the host"', isinstance(txt, str) and 'You won One line' in txt and 'see the host' in txt, txt)
        ok('and who won the two lines', isinstance(txt, str) and 'Sam won' in txt, txt)
    finally:
        r.close()


# ======================================================================================
def join_loading():
    print('\nSlow pub wifi: Join says "Loading..." and does nothing until the page\'s scripts are ready, then says Join')
    # The local site sits on the last script above play.html's own for eight seconds, as a slow
    # connection does: the Join button (in the markup above it) is on the page, its listener is not.
    r = RIG.Rig(hold={'/app/vp-venueurl.js': 8})
    try:
        ptid, phone = r.open('/play?room=' + r.W.info['code'], width=390, height=844)
        ok('CONTROL: the Join button is on the page while the scripts are still arriving',
           r.until(phone, 'document.readyState==="loading" && !!document.getElementById("joinBtn")', 6) is True,
           r.ask(phone, 'document.readyState'))
        b = r.ask(phone, '(function(b){return {d:b.disabled, t:b.textContent.trim()};})(document.getElementById("joinBtn"))') or {}
        ok('until then it is disabled and reads "Loading..." (a tap is refused where the punter can see it)',
           b.get('d') is True and b.get('t') == 'Loading...', b)
        r.ask(phone, 'document.getElementById("joinBtn").click(); true')
        ok('CONTROL: still loading after that early tap (the hold is what this scene tests)', r.ask(phone, 'document.readyState') == 'loading')
        ok('the page is ready by itself once the scripts arrive: enabled, and it says Join', r.phone_ready(phone, 60) is True,
           r.ask(phone, 'document.readyState + " | " + document.getElementById("joinBtn").textContent + " | disabled " + document.getElementById("joinBtn").disabled'))
        ok('and one tap then puts the punter in', join(r, phone, 'Eve'),
           r.ask(phone, 'document.body.innerText.replace(/\\s+/g," ").slice(0,160)'))
        ok('no script errors on the phone', r.ask(phone, 'window.__errs.length') == 0, r.ask(phone, 'JSON.stringify(window.__errs)'))
    finally:
        r.close()


# ======================================================================================
def musical_toast():
    print('\nThe musical TV\'s no-sound bar: along the bottom edge, off the MUSICAL BINGO title (Dean, 10 Nov 2026); "Click anywhere on this screen to turn the sound on", up until the sound is on (Dean, 11 Nov 2026)')
    src = io.open(os.path.join(RIG.ROOT, 'venueplay/app/musical/screen.html'), encoding='utf-8').read()
    a = src.find('  var _audioWarned=false'); b = src.find('  function audioOk(){', a)
    ok('CONTROL: audioBlocked() is where this test lifts it from', a > 0 and b > a)
    if a < 0 or b < 0: return
    code = src[a:b]
    r = RIG.Rig()
    try:
        tid, sid = r.open('/__blank', width=1280, height=720)
        r.until(sid, 'document.readyState==="complete"')
        # the MUSICAL BINGO title sits top centre (Dean's 10 Nov 2026 sign-off: the toast covered it); the played strip ends 5cqw above the bottom
        r.ask(sid, 'var q=document.createElement("div");q.id="qr";q.style.cssText="position:fixed;left:440px;top:12px;width:400px;height:60px;background:#fff";document.body.appendChild(q);'
                   'window.tvSend=function(){}; (0,eval)(%s + "\\nwindow.__ab=audioBlocked;"); window.__ab(); true' % json.dumps(code))
        rect = r.ask(sid, '(function(){var w=document.getElementById("audioWarn"),q=document.getElementById("qr");if(!w)return null;var a=w.getBoundingClientRect(),b=q.getBoundingClientRect();'
                          'return {top:a.top,bottom:a.bottom,mid:a.left+a.width/2,h:a.height,overlap:!(a.right<b.left||a.left>b.right||a.bottom<b.top||a.top>b.bottom)};})()')
        ok('the toast is up', rect is not None)
        shot(r, sid, 'tv-3-no-sound-toast')
        ok('along the bottom edge, centred, one bar under 5% of the width tall (the played strip ends 4.95cqw above the bottom)', rect and abs(rect['bottom'] - 720) < 1 and abs(rect['mid'] - 640) < 20 and rect['h'] < 1280 * 0.05, rect)
        ok('it says what to do: "Click anywhere on this screen to turn the sound on"', r.ask(sid, 'document.getElementById("audioWarn").textContent') == 'Click anywhere on this screen to turn the sound on', r.ask(sid, 'document.getElementById("audioWarn").textContent'))
        ok('and not over the MUSICAL BINGO title', rect and not rect['overlap'], rect)
        time.sleep(8.6)
        ok('still up after eight seconds: it stays until the sound is on (Dean, 11 Nov 2026)', r.ask(sid, '!!document.getElementById("audioWarn")') is True)
    finally:
        r.close()

# The Mini Bar's wall (23 Oct 2026): a venue with a members draw, idle on the draws slide, then the members
# screen embedded in the frame. Two documents, two realtime clients, the SAME bingo topic in both (the
# embedded screen's router watches bingo). Records, in each frame: what createClient was handed, every
# subscribe per topic, every status, and every "dropped, rebuilding" line vp-channel.js prints.
CHANNEL_PROBE = r"""(function(){
  window.__opts=null; window.__subs={}; window.__statuses=[]; window.__dropped=0;
  var olog=console.log; console.log=function(){ try{ if(/dropped, rebuilding/.test(String(arguments[0]))) window.__dropped++; }catch(e){} return olog.apply(console, arguments); };
  var _sb;
  Object.defineProperty(window, "supabase", { configurable:true, enumerable:true, get:function(){ return _sb; }, set:function(v){
    _sb=v; var cc=v.createClient;
    v.createClient=function(){ window.__opts=arguments[2]===undefined?"undefined":arguments[2]; var client=cc.apply(this, arguments); var och=client.channel;
      client.channel=function(topic){ var ch=och.apply(client, arguments); var osub=ch.subscribe;
        ch.subscribe=function(cb,t){ window.__subs[topic]=(window.__subs[topic]||0)+1; return osub.call(ch, function(st,err){ window.__statuses.push(topic+":"+st); if(cb) return cb(st,err); }, t); };
        return ch; };
      return client; };
  }});
})();"""

def tv_embed_members():
    print('\nTHE MINI BAR\'S WALL: a draws slide, then the members screen embedded; two clients on one bingo topic, no channel ever dropped')
    r = RIG.Rig()
    try:
        # the draws board the Worker's /screen serves this venue (v_vp_screen_draws, keyed by slug)
        with r.W.lock:
            r.W.p.stdin.write(json.dumps({'seed': 'v_vp_screen_draws', 'rows': [{'slug': r.W.info['slug'], 'name': 'Thursday Members Draw', 'current_jackpot_cents': 20000, 'draw_day': 'Thursday', 'draw_time': '7pm', 'timezone': 'Australia/Brisbane'}]}) + '\n'); r.W.p.stdin.flush(); r.W.p.stdout.readline()
        ttid, tv = r.open('/tv?venue=' + r.W.info['slug'], before=CHANNEL_PROBE)
        ok('the TV loads on the ads', r.until(tv, vis('adsRoot'), 60) is True)
        # The ads floor paints before the scripts have run (that is the point of it), so wait for the
        # channels before judging anything the scripts did: on a loaded Mac that took over 15 s (23 Oct 2026).
        ok('CONTROL: the TV is on its bingo channel and the four game channels', r.until(tv, 'Object.keys(window.__subs).length===5', 90) is True, r.ask(tv, 'JSON.stringify(window.__subs)'))
        ok('the TV handed supabase.createClient the worker heartbeat (vp-channel.js rule 6)',
           r.until(tv, 'JSON.stringify(window.__opts)==="{\\"realtime\\":{\\"heartbeatIntervalMs\\":15000,\\"worker\\":true}}"', 30) is True, r.ask(tv, 'JSON.stringify(window.__opts)'))
        ok('and the ads include this week\'s members draws (the slide The Mini Bar idles on)',
           r.until(tv, '/members draws/i.test(document.getElementById("tvAds").textContent)', 60) is True, r.ask(tv, 'document.getElementById("tvAds").textContent.slice(0,120)'))
        r.ask(tv, 'window.postMessage({vp:"show-game",game:"members"}, location.origin); true')
        ok('the members screen is embedded in the frame', r.until(tv, '(function(){var f=document.getElementById("gameFrame");return !!f&&f.style.display==="block"&&/members\/screen/.test(f.getAttribute("src")||"");})()', 30) is True)
        FR = 'document.getElementById("gameFrame").contentWindow'
        ok('the embedded screen made its own client, with the worker heartbeat too',
           r.until(tv, 'JSON.stringify(%s.__opts)==="{\\"realtime\\":{\\"heartbeatIntervalMs\\":15000,\\"worker\\":true}}"' % FR, 15) is True, r.ask(tv, 'JSON.stringify(%s.__opts)' % FR))
        ok('and it joined the members channel and the four it watches, the bingo topic among them',
           r.until(tv, '(function(w){var k=Object.keys(w.__subs||{});return k.length===5&&k.indexOf("vp-%s")>=0;})(%s)' % (r.W.info['code'], FR), 15) is True, r.ask(tv, 'JSON.stringify(%s.__subs)' % FR))
        shot(r, tv, 'tv-4-members-embedded')
        time.sleep(60)   # a minute of the two documents sharing the bingo topic, as the wall does all night
        top = r.ask(tv, 'JSON.stringify({dropped:window.__dropped, subs:window.__subs, statuses:window.__statuses, errs:window.__errs})')
        inner = r.ask(tv, 'JSON.stringify({dropped:%s.__dropped, subs:%s.__subs, statuses:%s.__statuses, errs:%s.__errs||[]})' % (FR, FR, FR, FR))
        T = json.loads(top or '{}'); I = json.loads(inner or '{}')
        def once(d): return bool(d.get('subs')) and all(v == 1 for v in d['subs'].values())
        def clean(d): return bool(d.get('statuses')) and all(x.endswith(':SUBSCRIBED') for x in d['statuses']) and len(d['statuses']) == len(d['subs'])
        ok('after a minute the TV has never logged a dropped channel', T.get('dropped') == 0, top)
        ok('nor has the embedded members screen', I.get('dropped') == 0, inner)
        ok('every channel on the TV was subscribed exactly once, and only ever said SUBSCRIBED', once(T) and clean(T), top)
        ok('every channel on the members screen was subscribed exactly once, and only ever said SUBSCRIBED', once(I) and clean(I), inner)
        ok('the bingo topic is held by BOTH documents at once, which is fine: two sockets, two joins', T['subs'].get('vp-' + r.W.info['code']) == 1 and I['subs'].get('vp-' + r.W.info['code']) == 1)
        ok('the RECONNECTING pill is not showing on the TV', r.ask(tv, '(function(){var b=document.querySelector(".tv-status");return !b||b.hidden===true;})()') is True)
        ok('no script errors on the TV or in the frame', (T.get('errs') or []) == [] and (I.get('errs') or []) == [], [T.get('errs'), I.get('errs')])
    finally:
        r.close()


# ======================================================================================
def fnv_code(slug):
    """The Worker's fnvVenueCode, in Python: the code tv.html derives from a slug and asks /venue?code=
    about. Seeded venues need it as their join_code or the rig's Worker cannot find them."""
    s = ''.join(c for c in str(slug).lower() if c.isalnum()); h = 2166136261
    for c in s: h = ((h ^ ord(c)) * 16777619) & 0xffffffff
    A = 'ACDEFGHJKMNPQRSTUVWXYZ2345679'; x = h or 1; out = ''
    for _ in range(6): x = (x * 1103515245 + 12345) & 0xffffffff; out += A[x % len(A)]
    return out

def asked(r, path, secs=15):
    t = time.time() + secs
    while time.time() < t:
        if any(c.startswith(path) for c in r.W.calls): return True
        time.sleep(0.2)
    return False

def tv_only_its_own_slides():
    """/tv?venue=the-mini-bar was rotating Tugun Bowls Club's menu slides (audit, 23 Oct 2026). Those four
    were The Mini Bar's OWN uploaded slides (a data fix: supabase/RUN-ME-the-mini-bar-remove-tugun-slides.sql),
    but the audit read it as tv.html's built-in defaults being Tugun's four promos, and that reading has to
    stay untrue: the built-in slide list is empty and the Tugun promos live only behind ?demo=1, which has
    no venue and fetches nothing. So, on the real page against the real Worker in headless Chrome: a venue
    whose slide list is empty and a venue with no screen row at all both show VenuePlay's own holding slide
    and nothing of Tugun's, and tugun-bowls still shows its own roast slide from its own row."""
    print('\nA venue with no promos of its own shows VenuePlay\'s holding slide, never another venue\'s')
    r = RIG.Rig()
    try:
        MB = '33333333-3333-4333-8333-333333333333'; TB = '44444444-4444-4444-8444-444444444444'; NB = '55555555-5555-4555-8555-555555555555'
        def venue(vid, name, slug):
            return {'id': vid, 'name': name, 'slug': slug, 'status': 'active', 'join_code': fnv_code(slug), 'au_state': 'QLD',
                    'max_players': 100, 'created_at': '2026-01-01T00:00:00Z', 'suspended_reason': None}
        r.W.seed('vp_venues', [venue(MB, 'The Mini Bar', 'the-mini-bar'), venue(TB, 'Tugun Bowls Club', 'tugun-bowls'), venue(NB, 'The Average Joe', 'the-average-joe')])
        roast = r.base + '/logos/ad-slides/tugun-tuesday.jpg'     # the repo's own copy of Tugun's Tuesday slide
        r.W.seed('vp_venue_screen', [
            {'venue_id': MB, 'slug': 'the-mini-bar', 'slides': [], 'raffle': None, 'logo_url': None},
            {'venue_id': TB, 'slug': 'tugun-bowls', 'slides': [{'tag': 'Tuesday', 'head': 'Roast night, $14.90', 'seconds': 7, 'image_url': roast}], 'raffle': None, 'logo_url': None},
        ])
        r.W.seed('v_vp_screen_draws', [{'slug': 'the-mini-bar', 'name': 'Thursday Members Draw', 'current_jackpot_cents': 20000, 'draw_day': 'Thursday', 'draw_time': '7pm', 'timezone': 'Australia/Brisbane'}])
        ADS_HTML = '((document.getElementById("tvAds")||{}).innerHTML||"")'
        TUGUN = '(function(){var h=' + ADS_HTML + ';var m=/tugun|14\\.90|roast|surf and turf|parmi|50% off/i.exec(h);return m?h.slice(Math.max(0,m.index-80),m.index+120):"";})()'
        LIT = '(function(){var s=document.querySelector("#tvAds .ad.show");return s?s.textContent.replace(/\\s+/g," ").trim().slice(0,200):"";})()'
        NAME = '((document.getElementById("venueNameTag")||{}).textContent||"")'
        # The Mini Bar has a members draw of its own, so its wall rotates ITS draw board (the holding card
        # only fills an otherwise empty loop); The Average Joe has nothing at all (no slides, no logo), so it gets
        # the set-up slide (item 102: "Please set up your screen"), still its own and never Tugun Bowls'.
        for slug, name, what, own in (('the-mini-bar', 'The Mini Bar', 'an empty slide list (The Mini Bar after the data fix)', 'members draws'),
                                      ('the-average-joe', 'The Average Joe', 'no screen row at all', 'Please set up your screen')):
            r.W.calls[:] = []
            tid, tv = r.open('/tv?venue=' + slug, width=1280, height=720)
            ok('%s: the TV loads on the ads' % what, r.until(tv, vis('adsRoot'), 15) is True)
            ok('and asked the Worker for this venue\'s own screen', asked(r, '/screen', 40))   # a cold Chrome takes its time on the first window
            lit = r.until(tv, '(function(){var t=' + LIT + ';return t.indexOf(' + json.dumps(own) + ')>=0?t:"";})()', 20)
            ok('what is lit is this venue\'s own: "%s"' % own, isinstance(lit, str) and own in lit, r.ask(tv, LIT))
            ok('NOTHING OF TUGUN BOWLS CLUB\'S anywhere in the rotation (no roast, no $14.90, no 50%% off, no parmi)', r.ask(tv, TUGUN) == '', r.ask(tv, TUGUN))
            ok('the wall is captioned with this venue\'s own name', r.until(tv, NAME + '===' + json.dumps(name), 10) is True, r.ask(tv, NAME))
            if slug == 'the-mini-bar':
                ok('and its own members draw board carries its own numbers (Thursday, $200)', r.until(tv, ADS_HTML + '.indexOf("$200")>=0 && ' + ADS_HTML + '.indexOf("Thursday")>=0', 10) is True)
                ok('with no holding card beside it (the loop is not empty)', r.ask(tv, '(' + ADS_HTML + '.indexOf("data-vpb=")===-1 && ' + ADS_HTML + '.indexOf("tvhold")===-1 && ' + ADS_HTML + '.indexOf("Ask at the bar")===-1)') is True)
            ok('no script errors on the TV', r.ask(tv, 'window.__errs.length') == 0, r.ask(tv, 'JSON.stringify(window.__errs)'))
            shot(r, tv, 'tv-4-own-slides-' + slug)
            r.close_tab(tid)
        r.W.calls[:] = []
        tid, tv = r.open('/tv?venue=tugun-bowls', width=1280, height=720)
        ok('tugun-bowls: the TV loads on the ads', r.until(tv, vis('adsRoot'), 15) is True)
        ok('tugun-bowls STILL SHOWS ITS OWN ROAST SLIDE, from its own screen row', r.until(tv, ADS_HTML + '.indexOf("tugun-tuesday.jpg")>=0', 20) is True, r.ask(tv, ADS_HTML)[:300] if isinstance(r.ask(tv, ADS_HTML), str) else r.ask(tv, ADS_HTML))
        ok('and it is the lit slide, a picture, not the holding card', r.until(tv, '(function(){var s=document.querySelector("#tvAds .ad.show");return !!s && s.innerHTML.indexOf("tugun-tuesday.jpg")>=0;})()', 10) is True, r.ask(tv, LIT))
        ok('captioned Tugun Bowls Club', r.until(tv, NAME + '==="Tugun Bowls Club"', 10) is True, r.ask(tv, NAME))
        ok('no script errors on the TV', r.ask(tv, 'window.__errs.length') == 0, r.ask(tv, 'JSON.stringify(window.__errs)'))
        shot(r, tv, 'tv-4-own-slides-tugun-bowls')
        r.close_tab(tid)
    finally:
        r.close()


try:
    tv_only_its_own_slides()
    tv_old_winner()
    tv_missed_idle()
    tv_confirm_shows_win()
    phone_paper('typed code')
    phone_paper('table talker')
    phone_one_chain()
    phone_after_win()
    join_loading()
    musical_toast()
    tv_embed_members()
except Exception as e:
    import traceback; traceback.print_exc(); bad += 1

print('\n%d of %d checks passed' % (ran - bad, ran))
sys.exit(1 if bad else 0)
