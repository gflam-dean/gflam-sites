#!/usr/bin/env python3
"""PHONE FULL SCREEN, PLAYED ON THE REAL PHONE PAGES (2 Nov 2026).

/app/vp-fullscreen.js gives every player phone (play.html for bingo, app/trivia/play.html,
app/musical/play.html) a small "Full screen" button where the browser can do it (Android, iPad),
and on an iPhone, which cannot, a one-time tip: "Tip: tap Share, then Add to Home Screen, for full
screen next time."

On the rig in tools/browser-rig/rig.py (the repo's pages served locally, the real game Worker in
jsc, headless Chrome), with each phone told what it is (user agent, touch, and for an iPhone no
Fullscreen API, as Safari on an iPhone has none):

  1. ANDROID, bingo, a real join: the button is on "You're in"; a real tap puts the phone in full
     screen and the button hides; leaving full screen brings it back.
     An Android in-app browser (Facebook, Instagram) with no Fullscreen API: no button, and never
     the iPhone tip, whose Share instructions are wrong there.
  2. ANDROID, the bingo, musical and trivia demos at 390x844 and 360x640: the ticket-row button
     sits clear of the BINGO button, the ticket and the size buttons; with a question up no full
     screen button is anywhere and every answer is tappable; in full screen the button is gone
     and the BINGO button is still the thing under a finger.
  3. iPad: the button shows, no tip. A desktop browser (no touch): no button. The sales page's
     framed phone: no button and no tip.
  4. iPHONE, bingo, a real join and real room messages: no button; no tip on "You're in" or with
     the game on; the tip on "Nice game"; cut short by the next game it goes at once, unseen, and
     comes back at the next end; "Got it" puts it away for good on this device.
  5. iPHONE, trivia demo: never with a question up (sampled through the whole night), shows on
     "That's a wrap", counts as seen after 8 seconds on screen; not when opened from the home
     screen (navigator.standalone, or display-mode: standalone).
  6. iPHONE, musical bingo, a real join: the tip on "Nice game", never with the card up.
  7. Each phone page's home screen setup, loaded as the phone loads it: the manifest (standalone,
     no start_url, so the icon reopens that game's page), apple-mobile-web-app-capable, and the new
     logo icons, each loading at the size it claims.

    python3 tools/phone-fullscreen-in-chrome.test.py      screenshots go to $VP_SHOTS if set
"""
import atexit, json, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, 'browser-rig'))
sys.path.insert(0, HERE)
import gatelib
import rig as RIG

SHOTS = os.environ.get('VP_SHOTS', '')
ran = bad = 0
def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:300] + '   [%ds]' % (time.time() - T0)))
    if not cond: bad += 1
T0 = time.time()
class Stop(Exception):
    pass
def need(name, cond, saw=''):
    """A check the rest of its scene stands on (a CONTROL, the page loading). When it fails the scene
    stops there: every later step would only wait out its timeout, and a run of those took this suite
    past prove-checks' 900 s limit, so a broken page went red by being killed rather than by a check."""
    ok(name, cond, saw)
    if not cond:
        raise Stop(name)
def shot(r, sid, name):
    if SHOTS: r.shot(sid, os.path.join(SHOTS, 'fs-' + name + '.jpg'))

ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36'
IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'
DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'

# Safari on an iPhone: no Fullscreen API on elements, fullscreenEnabled false, navigator.standalone
# false in the browser and true when opened from the home screen.
def iphone_env(standalone=False, display_mode=False):
    return ('(function(){try{delete Element.prototype.requestFullscreen;delete Element.prototype.webkitRequestFullscreen;'
            'Object.defineProperty(Document.prototype,"fullscreenEnabled",{get:function(){return false},configurable:true});'
            'Object.defineProperty(Document.prototype,"webkitFullscreenEnabled",{get:function(){return false},configurable:true});'
            'Object.defineProperty(Navigator.prototype,"standalone",{get:function(){return %s},configurable:true});'
            '%s}catch(e){}})();' % ('true' if standalone else 'false',
            ('var mm=window.matchMedia.bind(window);window.matchMedia=function(q){var r=mm(q);'
             'if(/display-mode:\\s*standalone/.test(q))return {matches:true,media:q,addListener:function(){},removeListener:function(){},addEventListener:function(){},removeEventListener:function(){}};return r;};')
            if display_mode else ''))

# The phone's realtime channel, as tools/tv-and-phone-in-chrome.test.py records it: every channel name,
# so the test can speak on the room the phone is listening to. Clock untouched.
CHAN = r'''(function(){
  window.__bc=[]; var BC=window.BroadcastChannel;
  window.BroadcastChannel=function(n){ if(window.__bc.indexOf(n)<0) window.__bc.push(n); return new BC(n); };
  window.__BC=BC;
  window.__say=function(m){ window.__bc.forEach(function(n){ if(n.indexOf("fake-rt:")===0){ var c=new BC(n); c.postMessage({event:"msg", payload:m}); c.close(); } }); return true; };
})();'''

VISIBLE = ('(function(id){var e=document.getElementById(id);if(!e)return false;var s=getComputedStyle(e),b=e.getBoundingClientRect();'
           'return !e.classList.contains("hidden")&&s.display!=="none"&&s.visibility!=="hidden"&&b.width>0&&b.height>0;})')
def vis(i): return VISIBLE + '(%s)' % json.dumps(i)
STATE = '(window.VPFullscreen ? VPFullscreen.state() : null)'
TIP_SHOWN = '(function(t){return !!t && getComputedStyle(t).display!=="none" && t.getBoundingClientRect().height>0;})(document.getElementById("vpFsTip"))'
# The full screen buttons a player can see right now (in a visible view, displayed, with a size).
SHOWN_BTNS = ('[].slice.call(document.querySelectorAll("[data-vp-fs]")).filter(function(b){var r=b.getBoundingClientRect();'
              'return r.width>0&&r.height>0&&getComputedStyle(b).display!=="none";})')

# Two boxes overlap / the thing at a box's centre is that box. A control "is not covered" when the
# element under its centre is itself or inside it.
GEOM = r'''(function(){
  window.__r=function(e){var b=e.getBoundingClientRect();return {l:b.left,t:b.top,r:b.right,b:b.bottom,w:b.width,h:b.height};};
  window.__over=function(a,b){return a.l<b.r-0.5&&b.l<a.r-0.5&&a.t<b.b-0.5&&b.t<a.b-0.5;};
  window.__free=function(e){var b=e.getBoundingClientRect();if(b.width<=0||b.height<=0)return false;
    var x=b.left+b.width/2,y=b.top+b.height/2;if(y<0||y>innerHeight||x<0||x>innerWidth)return "offscreen";
    var t=document.elementFromPoint(x,y);return !!t&&(t===e||e.contains(t));};
})();'''


def open_phone(r, path, ua, w=390, h=844, touch=True, before=''):
    """r.open, with the device set BEFORE the page loads: user agent, touch, size."""
    B = r.B
    tid = B.call('Target.createTarget', {'url': 'about:blank', 'newWindow': True})['targetId']
    sid = B.call('Target.attachToTarget', {'targetId': tid, 'flatten': True})['sessionId']
    B.call('Page.enable', {}, session=sid)
    B.call('Emulation.setUserAgentOverride', {'userAgent': ua}, session=sid)
    B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 1, 'mobile': w < 600}, session=sid)
    B.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5} if touch else {'enabled': False}, session=sid)
    B.call('Page.addScriptToEvaluateOnNewDocument', {'source': GEOM + CHAN + before}, session=sid)
    B.call('Page.navigate', {'url': r.base + path}, session=sid)
    return tid, sid

def ready(r, sid, secs=25):
    return r.until(sid, 'document.readyState!=="loading" && !!window.VPFullscreen && !!window.__over', secs) is True

def tap(r, sid, js_el):
    """A real finger on the element's centre (touch events, so the page gets a user gesture)."""
    c = r.ask(sid, '(function(e){if(!e)return null;e.scrollIntoView({block:"center"});var b=e.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2];})(%s)' % js_el)
    if not c: return False
    x, y = c
    r.B.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]}, session=sid)
    time.sleep(0.05)
    r.B.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}, session=sid)
    time.sleep(0.6)
    return True

def join_bingo(r, sid, name):
    r.phone_ready(sid)
    r.ask(sid, 'document.getElementById("nameIn").value=%s; document.getElementById("joinBtn").click(); true' % json.dumps(name))
    return r.until(sid, vis('vWait'), 20) is True

def say(r, sid, m): return r.ask(sid, 'window.__say(%s)' % json.dumps(m))

def lock_or_stop():
    """One Chrome run at a time, under the repo's heavy lock. Carries on under release-check or
    prove-checks (an ancestor holds it). Never clears somebody else's lock, stale or not."""
    # Our own wait, not hold_lock_or_refuse's: that one clears a lock with no owner file as stale,
    # and a lock with no owner file can be another run caught between its mkdir and its write.
    # Here held, stale and owner-less all mean wait; only free (or ours) goes on.
    deadline, said = time.time() + int(os.environ.get('VP_WAIT_LOCK', '0')), False
    while True:
        state, pid, text = gatelib.lock_state()
        if state == 'mine':
            print('  heavy lock: held by our own run (pid %s), carrying on' % pid)
            return True
        if state == 'free':
            try:
                os.mkdir(gatelib.HEAVY_LOCK)          # atomic: only one taker wins
            except FileExistsError:
                continue
            with open(os.path.join(gatelib.HEAVY_LOCK, 'owner'), 'w') as fh:
                fh.write('pid=%d phone-fullscreen-in-chrome %s\n' % (os.getpid(), time.strftime('%a %d %b %Y %H:%M:%S')))
            gatelib._LOCK_TAKEN_BY_ME = True
            atexit.register(gatelib._release_lock)
            print('  heavy lock: taken by phone-fullscreen-in-chrome (pid %d)' % os.getpid())
            return True
        elif time.time() >= deadline:
            print('  REFUSED: /tmp/vp-heavy.lock is %s (pid %s, "%s"). Never cleared from here; wait, or ask.' % (state, pid, text[:100]))
            return False
        elif not said:
            print('  heavy lock: %s (pid %s, "%s"), waiting' % (state, pid, text[:100])); said = True
        time.sleep(5)


# ======================================================================================
def android_bingo_join():
    print('\n1. Android, bingo, a real join: the button on "You\'re in", a real tap, full screen, back again')
    r = RIG.Rig()
    try:
        _, ph = open_phone(r, '/play?room=' + r.W.info['code'], ANDROID)
        need('the page loads with the shared full screen script', ready(r, ph))
        need('CONTROL: the phone joins', join_bingo(r, ph, 'Sam'), r.ask(ph, 'document.body.innerText.slice(0,160)'))
        st = r.ask(ph, STATE) or {}
        ok('Android: the browser can do full screen, and the phone knows it is a touch phone', st.get('can') is True and st.get('touch') is True, st)
        btn = '(%s.filter(function(b){return document.getElementById("vWait").contains(b);})[0])' % SHOWN_BTNS
        ok('"Full screen" is on "You\'re in"', r.ask(ph, '!!' + btn) is True and r.ask(ph, btn + '.textContent.trim()') == 'Full screen', st)
        ok('and nothing sits over it', r.ask(ph, '__free(' + btn + ')') is True)
        ok('no iPhone tip on an Android phone', st.get('tip') == 'off' and r.ask(ph, '!document.getElementById("vpFsTip")') is True, st)
        shot(r, ph, '1-android-wait-button')
        tap(r, ph, btn)
        ok('a tap puts the phone in full screen', r.until(ph, '!!document.fullscreenElement', 5) is True, r.ask(ph, STATE))
        ok('and the button hides itself while full screen is on', r.until(ph, '%s.length===0' % SHOWN_BTNS, 3) is True, r.ask(ph, STATE))
        shot(r, ph, '1-android-wait-fullscreen')
        r.ask(ph, 'document.exitFullscreen().catch(function(){}); true')
        ok('leaving full screen (the back gesture) brings the button back', r.until(ph, '!document.fullscreenElement && %s.length===1' % SHOWN_BTNS, 5) is True, r.ask(ph, STATE))
        ok('no page errors', not (r.ask(ph, 'window.__errs') or []), r.ask(ph, 'window.__errs'))
        # An app's own browser on Android (Facebook, Instagram) can lack the Fullscreen API. It must not
        # get a button that cannot work, nor the iPhone's "tap Share" instructions, which are wrong there.
        _, app = open_phone(r, '/play?room=' + r.W.info['code'], ANDROID, before=iphone_env())
        ready(r, app)
        need('CONTROL: an Android in-app browser joins too', join_bingo(r, app, 'Kai'))
        ok('Android in-app browser (no Fullscreen API): no Full screen button', (r.ask(app, STATE) or {}).get('can') is False and r.ask(app, '%s.length' % SHOWN_BTNS) == 0, r.ask(app, STATE))
        say(r, app, {'t': 'state', 'pattern': 'one', 'prize': 'Meat tray', 'called': [], 'active': False, 'session_id': 'sess-1', 'join_code': r.W.info['code']}); time.sleep(0.4)
        say(r, app, {'t': 'started', 'pattern': 'one', 'prize': 'Meat tray'}); time.sleep(0.3)
        say(r, app, {'t': 'winner', 'pid': 'someone-else', 'name': 'Sam', 'cardNo': 690, 'pattern': 'one', 'prize': 'Meat tray',
                     'winners': [{'pid': 'someone-else', 'name': 'Sam', 'cardNo': 690}], 'cont': False})
        need('CONTROL: the in-app browser reaches "Nice game"', r.until(app, vis('vLost'), 6) is True, r.ask(app, 'document.body.innerText.slice(0,160)'))
        time.sleep(3.5)
        ok('and no iPhone tip there, ever (its Share instructions are wrong on Android)', (r.ask(app, STATE) or {}).get('tipShows') == 0 and r.ask(app, TIP_SHOWN) is False, r.ask(app, STATE))
    finally:
        r.close()


def card_row_checks(r, ph, label, size):
    """The ticket-row button on a bingo or musical card: clear of the BINGO button, the ticket and the size buttons."""
    row = 'document.getElementById("fsBtn")'
    ok('%s %s: "Full screen" is in the ticket\'s size row, inside the row\'s own box' % (label, size),
       r.ask(ph, ('(function(f,s){if(s.length!==1||s[0]!==f)return false;var a=__r(f),c=__r(f.closest(".cardctl"));'
                  'return a.l>=c.l-0.5&&a.r<=c.r+0.5&&a.t>=c.t-0.5&&a.b<=c.b+0.5;})(%s,%s)') % (row, SHOWN_BTNS)) is True, r.ask(ph, STATE))
    clash = r.ask(ph, ('(function(f){var o=[];["bingoBtn","zoomIn","zoomOut","cardStack","cardGrid","cardWrap","lastCalled","pMsg"].forEach(function(i){var e=document.getElementById(i);'
                       'if(e&&e.getBoundingClientRect().width>0&&__over(__r(f),__r(e)))o.push(i);});return o;})(%s)') % row)
    ok('%s %s: it overlaps nothing: not the BINGO button, the ticket or the size buttons' % (label, size), clash == [], clash)
    ok('%s %s: the BINGO button is the thing under a finger' % (label, size), r.ask(ph, '__free(document.getElementById("bingoBtn"))') in (True, 'offscreen'),
       r.ask(ph, '__free(document.getElementById("bingoBtn"))'))
    ok('%s %s: and the full screen button is too' % (label, size), r.ask(ph, '__free(%s)' % row) is True)


def android_demos():
    print('\n2. Android: the bingo, musical and trivia demos at two phone sizes')
    r = RIG.Rig()
    try:
        for size in ((390, 844), (360, 640)):
            sz = '%dx%d' % size
            for label, path in (('bingo', '/play?demo=1'), ('musical', '/app/musical/play?demo=1')):
                _, ph = open_phone(r, path, ANDROID, *size)
                ready(r, ph)
                need('%s %s: CONTROL: the ticket is up with its BINGO button' % (label, sz), r.until(ph, vis('vCard') + ' && ' + vis('bingoBtn'), 15) is True)
                time.sleep(1)
                card_row_checks(r, ph, label, sz)
                shot(r, ph, '2-android-%s-card-%s' % (label, sz))
                if size == (390, 844):
                    tap(r, ph, 'document.getElementById("fsBtn")')
                    ok('%s %s: a tap goes full screen and the button hides' % (label, sz),
                       r.until(ph, '!!document.fullscreenElement && %s.length===0' % SHOWN_BTNS, 5) is True, r.ask(ph, STATE))
                    ok('%s %s: in full screen the BINGO button is still the thing under a finger' % (label, sz),
                       r.ask(ph, '__free(document.getElementById("bingoBtn"))') in (True, 'offscreen'))
                    shot(r, ph, '2-android-%s-card-fullscreen' % label)
                    r.ask(ph, 'document.exitFullscreen().catch(function(){}); true')
                    ok('%s %s: out of full screen, the button is back in the row' % (label, sz),
                       r.until(ph, '!document.fullscreenElement && getComputedStyle(document.getElementById("fsBtn")).display!=="none"', 5) is True)
                ok('%s %s: no page errors' % (label, sz), not (r.ask(ph, 'window.__errs') or []), r.ask(ph, 'window.__errs'))
            # trivia: the button is on "You're in" only; with a question up there is none, and every answer is clear
            _, tq = open_phone(r, '/app/trivia/play?demo=1', ANDROID, *size)
            ready(r, tq)
            need('trivia %s: CONTROL: a question is up with its answers' % sz, r.until(tq, vis('vQ') + ' && document.querySelectorAll("#pAnswers button").length>=4', 15) is True)
            time.sleep(0.5)
            ok('trivia %s: with a question up no full screen button is showing' % sz, r.ask(tq, '%s.length' % SHOWN_BTNS) == 0, r.ask(tq, STATE))
            free = r.ask(tq, '[].slice.call(document.querySelectorAll("#pAnswers button")).map(function(b){return __free(b);})')
            ok('trivia %s: every answer is the thing under a finger' % sz, bool(free) and all(f in (True, 'offscreen') for f in free) and True in free, free)
            need('trivia %s: CONTROL: the "You\'re in" screen has the button (the page has one to show)' % sz,
               r.ask(tq, 'document.querySelectorAll("#vWait [data-vp-fs]").length') == 1 and
               r.ask(tq, 'getComputedStyle(document.querySelector("#vWait [data-vp-fs]")).display') != 'none')
            shot(r, tq, '2-android-trivia-question-%s' % sz)
    finally:
        r.close()


def other_devices():
    print('\n3. iPad shows the button, a desktop does not, and the sales page\'s framed phone shows neither')
    r = RIG.Rig()
    try:
        _, pad = open_phone(r, '/play?demo=1', IPAD, 820, 1180)
        ready(r, pad); r.until(pad, vis('vCard'), 15); time.sleep(3)
        st = r.ask(pad, STATE) or {}
        ok('iPad: the button shows (the browser can do full screen)', st.get('can') is True and r.ask(pad, '%s.length' % SHOWN_BTNS) == 1, st)
        ok('iPad: no tip (it is not an iPhone and full screen works)', st.get('tip') == 'off' and r.ask(pad, '!document.getElementById("vpFsTip")') is True, st)
        shot(r, pad, '3-ipad-card')
        _, desk = open_phone(r, '/play?demo=1', DESKTOP, 1280, 800, touch=False)
        ready(r, desk); r.until(desk, vis('vCard'), 15); time.sleep(1)
        ok('desktop (no touch): no full screen button anywhere', r.ask(desk, '%s.length' % SHOWN_BTNS) == 0 and
           r.ask(desk, 'getComputedStyle(document.getElementById("fsBtn")).display') == 'none', r.ask(desk, STATE))
        # The sales page shows these phones in iframes: neither the button nor the tip belongs there.
        for ua, name in ((ANDROID, 'Android'), (IPHONE, 'iPhone')):
            _, fr = open_phone(r, '/__blank', ua, before=(iphone_env() if ua == IPHONE else ''))
            r.until(fr, 'document.readyState==="complete"', 10)
            r.ask(fr, ('var f=document.createElement("iframe");f.id="ph";f.style.cssText="width:390px;height:844px;border:0";'
                       'f.src="/app/trivia/play?demo=1";document.body.appendChild(f);true'))
            r.until(fr, '!!(document.getElementById("ph").contentWindow.VPFullscreen)', 15)
            time.sleep(1)
            fst = r.ask(fr, 'document.getElementById("ph").contentWindow.VPFullscreen.state()') or {}
            ok('%s, framed (the sales page): no button and no tip' % name, fst.get('framed') is True and fst.get('buttonsShown') == 0 and fst.get('tip') == 'off', fst)
    finally:
        r.close()


def home_screen_setup():
    print('\n7. Add to Home Screen opens full screen: each phone page has the manifest, the meta and the new logo icons, all loading')
    r = RIG.Rig()
    try:
        for label, path in (('bingo', '/play?demo=1'), ('trivia', '/app/trivia/play?demo=1'), ('musical', '/app/musical/play?demo=1')):
            _, ph = open_phone(r, path, IPHONE, before=iphone_env())
            ready(r, ph)
            r.ask(ph, ('window.__hs=null;(function(){var L=document.querySelector(\'link[rel="manifest"]\'),T=document.querySelector(\'link[rel="apple-touch-icon"]\');'
                       'var meta=function(n){var m=document.querySelector(\'meta[name="\'+n+\'"]\');return m?m.content:null;};'
                       'function img(u){return new Promise(function(ok){var i=new Image();i.onload=function(){ok([u,i.naturalWidth,i.naturalHeight]);};i.onerror=function(){ok([u,0,0]);};i.src=u;});}'
                       'if(!L||!T){window.__hs={err:"no manifest or apple-touch-icon link"};return;}'
                       'fetch(L.href).then(function(r){return r.json();}).then(function(m){'
                       'return Promise.all([img(T.href)].concat((m.icons||[]).map(function(i){return img(new URL(i.src,L.href).href);}))).then(function(imgs){'
                       'window.__hs={display:m.display,name:m.name,start:("start_url" in m),touch:imgs[0],icons:imgs.slice(1),sizes:(m.icons||[]).map(function(i){return i.sizes;}),'
                       'capable:meta("apple-mobile-web-app-capable"),title:meta("apple-mobile-web-app-title")};});'
                       '}).catch(function(e){window.__hs={err:String(e)};});})();true'))
            hs = r.until(ph, 'window.__hs', 10) or {}
            ok('%s: a web app manifest that opens standalone, named venueplay' % label, hs.get('display') == 'standalone' and hs.get('name') == 'venueplay', hs)
            ok('%s: no start_url, so the home screen icon opens this page (this game, this room), not another' % label, hs.get('start') is False, hs)
            ok('%s: apple-mobile-web-app-capable, titled venueplay' % label, hs.get('capable') == 'yes' and hs.get('title') == 'venueplay', hs)
            ok('%s: the apple-touch-icon loads, 180 square' % label, (hs.get('touch') or [0, 0, 0])[1:] == [180, 180], hs.get('touch'))
            sizes = ['%dx%d' % (w, h) for (_, w, h) in (hs.get('icons') or [])]
            ok('%s: every manifest icon loads at the size it claims' % label, bool(sizes) and sizes == hs.get('sizes'), [sizes, hs.get('sizes')])
    finally:
        r.close()


# A legitimate 90 ball ticket (play.html's own demo ticket): three rows of five, each column its own decade.
TICKET = [[5, None, 23, None, 42, None, 64, None, 88], [None, 13, None, 31, None, 53, None, 71, 90], [7, None, 26, None, 45, None, 69, 77, None]]

def iphone_bingo():
    print('\n4. iPhone, bingo, a real join and real room messages')
    r = RIG.Rig()
    try:
        _, ph = open_phone(r, '/play?room=' + r.W.info['code'], IPHONE, before=iphone_env())
        need('the page loads', ready(r, ph))
        need('CONTROL: the phone joins', join_bingo(r, ph, 'Dee'))
        st = r.ask(ph, STATE) or {}
        ok('iPhone: no Fullscreen API, so no button anywhere', st.get('can') is False and st.get('buttonsShown') == 0, st)
        time.sleep(4)
        ok('no tip on "You\'re in" (the game has not even started)', r.ask(ph, TIP_SHOWN) is False, r.ask(ph, STATE))
        shot(r, ph, '4-iphone-wait-no-tip')
        code = r.W.info['code']
        say(r, ph, {'t': 'state', 'pattern': 'one', 'prize': 'Meat tray', 'called': [], 'active': False, 'session_id': 'sess-1', 'join_code': code}); time.sleep(0.5)
        say(r, ph, {'t': 'started', 'pattern': 'one', 'prize': 'Meat tray'}); time.sleep(0.3)
        say(r, ph, {'t': 'cards', 'cards': [{'cardNo': 1, 'cells': TICKET}], 'pattern': 'one', 'prize': 'Meat tray'})
        need('CONTROL: the ticket is dealt: the ticket and its BINGO button are up', r.until(ph, vis('vCard') + ' && ' + vis('bingoBtn'), 8) is True,
           r.ask(ph, 'document.body.innerText.slice(0,160)'))
        seen_tip = False
        called = []
        for n in (4, 17, 33, 48, 62, 71, 85, 9):
            called.append(n)
            say(r, ph, {'t': 'ball', 'number': n, 'called': list(called), 'active': True}); time.sleep(0.6)
            seen_tip = seen_tip or r.ask(ph, TIP_SHOWN) is True
        need('CONTROL: the balls reached the phone (its header shows ball 9, 8 of 90 called)',
           r.until(ph, 'document.getElementById("hdrBallNum").textContent==="9" && document.getElementById("hdrBallCount").textContent==="8 of 90"', 4) is True,
           r.ask(ph, '[document.getElementById("hdrBallNum").textContent, document.getElementById("hdrBallCount").textContent]'))
        ok('no tip while balls are being called, with the ticket up', seen_tip is False and r.ask(ph, vis('vCard')) is True, r.ask(ph, STATE))
        shot(r, ph, '4-iphone-ticket-no-tip')
        say(r, ph, {'t': 'winner', 'pid': 'someone-else', 'name': 'Sam', 'cardNo': 690, 'pattern': 'one', 'prize': 'Meat tray',
                    'winners': [{'pid': 'someone-else', 'name': 'Sam', 'cardNo': 690}], 'cont': False})
        need('CONTROL: somebody else won: Nice game', r.until(ph, vis('vLost'), 6) is True)
        ok('the tip comes up on "Nice game", after a moment', r.until(ph, TIP_SHOWN, 6) is True, r.ask(ph, STATE))
        ok('in the words agreed', r.ask(ph, 'document.querySelector("#vpFsTip p").textContent') == 'Tip: tap Share, then Add to Home Screen, for full screen next time.')
        ok('it sits under the header, over nothing: the menu, "Nice game" and the tip\'s own button are all clear',
           r.ask(ph, '__free(document.getElementById("menuBtn")) && __free(document.querySelector("#vLost .pbig")) && __free(document.getElementById("vpFsTipOk")) && !__over(__r(document.getElementById("vpFsTip")), __r(document.querySelector(".ptop")))') is True)
        shot(r, ph, '4-iphone-nice-game-tip')
        # The next game opens 2 s later: the tip goes at once, and it was not on long enough to count as read.
        time.sleep(1)
        say(r, ph, {'t': 'idle'}); time.sleep(0.2)
        say(r, ph, {'t': 'state', 'pattern': 'one', 'prize': 'Bar tab', 'called': [], 'active': False, 'session_id': 'sess-2', 'join_code': code})
        need('CONTROL: the next lobby opens ("You\'re in" again)', r.until(ph, vis('vWait'), 6) is True, r.ask(ph, 'document.body.innerText.slice(0,160)'))
        ok('the tip went with "Nice game"', r.until(ph, '!' + TIP_SHOWN, 2) is True, r.ask(ph, STATE))
        ok('and cut short, it is not marked as seen', (r.ask(ph, STATE) or {}).get('seen') is False, r.ask(ph, STATE))
        say(r, ph, {'t': 'started', 'pattern': 'one', 'prize': 'Bar tab'}); time.sleep(0.3)
        say(r, ph, {'t': 'cards', 'cards': [{'cardNo': 2, 'cells': TICKET}], 'pattern': 'one', 'prize': 'Bar tab'}); time.sleep(0.3)
        say(r, ph, {'t': 'ball', 'number': 12, 'called': [12], 'active': True}); time.sleep(3)
        ok('not during the second game either', r.ask(ph, TIP_SHOWN) is False)
        say(r, ph, {'t': 'winner', 'pid': 'someone-else-2', 'name': 'Jo', 'cardNo': 4, 'pattern': 'one', 'prize': 'Bar tab',
                    'winners': [{'pid': 'someone-else-2', 'name': 'Jo', 'cardNo': 4}], 'cont': False})
        ok('at the next "Nice game" it comes back (second time shown)', r.until(ph, TIP_SHOWN, 8) is True and (r.ask(ph, STATE) or {}).get('tipShows') == 2, r.ask(ph, STATE))
        r.ask(ph, 'document.getElementById("vpFsTipOk").click(); true')
        ok('"Got it" puts it away', r.until(ph, '!' + TIP_SHOWN, 2) is True and (r.ask(ph, STATE) or {}).get('seen') is True, r.ask(ph, STATE))
        shot(r, ph, '4-iphone-after-got-it')
        # Same phone, the page opened again: once per device means never again.
        _, ph2 = open_phone(r, '/play?room=' + code, IPHONE, before=iphone_env())
        ready(r, ph2)
        ok('opened again on the same phone: the tip is done for good (no timer, no tip)', (r.ask(ph2, STATE) or {}).get('tip') == 'seen' and r.ask(ph2, '!document.getElementById("vpFsTip")') is True,
           r.ask(ph2, STATE))
        ok('no page errors', not (r.ask(ph, 'window.__errs') or []) and not (r.ask(ph2, 'window.__errs') or []), [r.ask(ph, 'window.__errs'), r.ask(ph2, 'window.__errs')])
    finally:
        r.close()


def iphone_trivia():
    print('\n5. iPhone, the trivia demo: never with a question up, shown on "That\'s a wrap", read after 8 s; never from the home screen')
    r = RIG.Rig()
    try:
        _, ph = open_phone(r, '/app/trivia/play?demo=1', IPHONE, before=iphone_env())
        ready(r, ph)
        bad_moments, saw_q, t_end = [], 0, time.time() + 50
        while time.time() < t_end:
            v = r.ask(ph, '[%s, %s, %s, %s]' % (TIP_SHOWN, vis('vQ'), vis('vRes'), vis('vFinal'))) or [None] * 4
            if v[1]: saw_q += 1
            if v[0] and not v[3]: bad_moments.append(v)
            if v[3] and v[0]: break
            time.sleep(0.4)
        need('CONTROL: the night ran: questions were up', saw_q >= 5, saw_q)
        ok('the tip never showed with a question or a result up', bad_moments == [], bad_moments[:3])
        ok('it shows on "That\'s a wrap"', r.ask(ph, vis('vFinal') + ' && ' + TIP_SHOWN) is True, r.ask(ph, STATE))
        ok('nothing on the final screen is under it', r.ask(ph, '__free(document.getElementById("finalBig")) && __free(document.getElementById("vpFsTipOk")) && __free(document.getElementById("menuBtn"))') is True)
        shot(r, ph, '5-iphone-trivia-final-tip')
        need('CONTROL: not counted as read yet', (r.ask(ph, STATE) or {}).get('seen') is False)
        time.sleep(8.5)
        ok('after 8 seconds on screen it counts as read, and stays up until the screen changes', (r.ask(ph, STATE) or {}).get('seen') is True and r.ask(ph, TIP_SHOWN) is True, r.ask(ph, STATE))
        # Fresh phones (their own storage), opened from the home screen, side by side in one rig.
        # "Never shown" is the check, not "not showing now": the tick also hides a tip on a home
        # screen phone, half a second later, which a look 4 s on cannot tell apart.
        r2 = RIG.Rig()
        try:
            tabs = []
            for name, env in (('navigator.standalone', iphone_env(standalone=True)), ('display-mode: standalone', iphone_env(display_mode=True))):
                _, hs = open_phone(r2, '/app/trivia/play?demo=1', IPHONE, before=env)
                tabs.append((name, hs))
            for name, hs in tabs:
                ready(r2, hs)
                ok('from the home screen (%s): the page knows it' % name, (r2.ask(hs, STATE) or {}).get('standalone') is True, r2.ask(hs, STATE))
            for name, hs in tabs:
                r2.until(hs, vis('vFinal'), 50)
            time.sleep(4)
            for name, hs in tabs:
                st = r2.ask(hs, STATE) or {}
                ok('from the home screen (%s): "That\'s a wrap" and the tip never shown, not even for a moment' % name,
                   r2.ask(hs, vis('vFinal')) is True and st.get('tipShows') == 0 and st.get('tip') == 'off', st)
        finally:
            r2.close()
    finally:
        r.close()


def iphone_musical():
    print('\n6. iPhone, musical bingo, a real join: never with the card up, shown on "Nice game"')
    r = RIG.Rig()
    try:
        res = r.W.ask('POST', '/session', {'venue_id': r.W.info['venue'], 'format': 'musical_bingo'}, {})
        need('CONTROL: a musical bingo lobby is open at the venue', res.get('status') == 200, res)
        _, ph = open_phone(r, '/app/musical/play?room=' + r.W.info['code'], IPHONE, before=iphone_env())
        ready(r, ph)
        r.until(ph, '!!document.getElementById("nameIn") && ' + vis('vJoin'), 25)
        r.ask(ph, 'document.getElementById("nameIn").value="Kim"; document.getElementById("joinBtn").click(); true')
        need('CONTROL: the phone joins', r.until(ph, vis('vWait') + ' || ' + vis('vCard'), 20) is True, r.ask(ph, 'document.body.innerText.replace(/\\s+/g," ").slice(0,200)'))
        say(r, ph, {'t': 'started', 'pattern': 'one', 'prize': 'Bar tab', 'played': []}); time.sleep(0.5)
        seen_tip = False
        for title in ('Africa', 'Wonderwall', 'September'):
            say(r, ph, {'t': 'played', 'title': title, 'played': [title], 'reveal': False}); time.sleep(1.2)
            seen_tip = seen_tip or r.ask(ph, TIP_SHOWN) is True
        ok('no tip while songs are playing', seen_tip is False, r.ask(ph, STATE))
        say(r, ph, {'t': 'winner', 'pid': 'someone-else', 'pids': ['someone-else'], 'name': 'Sam', 'names': ['Sam']})
        need('CONTROL: somebody else won: the end screen', r.until(ph, vis('vLost'), 6) is True, r.ask(ph, 'document.body.innerText.replace(/\\s+/g," ").slice(0,200)'))
        ok('the tip comes up on it', r.until(ph, TIP_SHOWN, 6) is True, r.ask(ph, STATE))
        ok('over nothing', r.ask(ph, '__free(document.getElementById("menuBtn")) && __free(document.querySelector("#vLost .pbig")) && __free(document.getElementById("vpFsTipOk"))') is True)
        shot(r, ph, '6-iphone-musical-end-tip')
        ok('no page errors', not (r.ask(ph, 'window.__errs') or []), r.ask(ph, 'window.__errs'))
    finally:
        r.close()


if __name__ == '__main__':
    if not lock_or_stop():
        sys.exit(2)
    for scene in (android_bingo_join, android_demos, other_devices, iphone_bingo, iphone_trivia, iphone_musical, home_screen_setup):
        try:
            scene()
        except Stop:
            print('  (scene stopped at the failed check above; the rest of it would only wait out timeouts)')
        print('  [%ds]' % (time.time() - T0))
    print('\n' + ('ALL %d CHECKS PASSED' % ran if not bad else '%d of %d checks passed' % (ran - bad, ran)))
    sys.exit(1 if bad else 0)
