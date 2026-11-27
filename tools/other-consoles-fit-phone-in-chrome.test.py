#!/usr/bin/env python3
"""THE OTHER HOST CONSOLES FIT A SMALL PHONE: raffle host, purchase raffle, /quick, members draw (INBOX 798.D follow-up, 27 Nov 2026).

798.D (26 Nov 2026) made the host consoles fit a 320x568 phone: 44px taps, no sideways scroll, the main control on screen. The bingo,
trivia and musical consoles have their own phone-fit Chrome suites; these four did not, so a later CSS change could undo the work with
nothing going red. This opens each one on the browser rig (the real page from this checkout, the real game Worker in jsc, a signed-in
host) and at 375x667, 360x640 and 320x568 checks, in each state the builder looked at on 26 Nov:

  - raffle host (/app/raffle/host.html): Set up, Draw (a winner is up), Prize (claimed, next prize): the page is not scrolled and has no
    sideways scroll, the three step tiles and the main button (Draw the winner / We have a winner) are wholly on screen with nothing over
    them, and the main button is 44px or more
  - purchase raffle (/app/purchase-raffle/): Add an entry, Entries, Set up, Draw tabs: no sideways scroll, the tab buttons are 44px or more
    and on screen, the Set up text boxes are 44px or more
  - /quick (quick.html): the sign-up form fits one screen (no vertical scroll), the Start button and the last field are on screen
  - members draw console (/app/members/host.html): no sideways scroll, the DRAW button is on screen with nothing over it and 44px or more,
    and every text box and dropdown that shows is 44px or more

KNOWN LIMIT (the only relaxed row, printed as a 'KNOWN LIMIT' line, 798.D review 26 Nov): at 320 wide the purchase raffle's fourth tab
(Draw) is partly cut at the right of its own scrolling tab strip, as on main. At 320 the row asserts that the strip scrolls sideways
(so the tab can be reached) and the page itself does not; at 360 and 375 all four tabs must be wholly on screen.

Each state is measured with the page at scroll 0, after the window is set to the size. Layout only; nothing is drawn, claimed or paid
that the console would not do for a real host. PNG screenshots go to $VP_SHOTS when it is set.

Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait) and never clears anybody else's.

    VP_SHOTS=/some/dir python3 tools/other-consoles-fit-phone-in-chrome.test.py
"""
import base64, datetime, json, os, sys, time, zoneinfo
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
SHOTS = os.environ.get('VP_SHOTS', '')
ran = bad = 0
SIZES = ((375, 667), (360, 640), (320, 568))
WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
TODAY = WEEKDAYS[datetime.datetime.now(zoneinfo.ZoneInfo('Australia/Brisbane')).weekday()]


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:500]))
    if not cond: bad += 1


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


def click(r, sid, sel): return r.ask(sid, '(function(){var e=document.querySelector(%s); if(!e) return "missing"; e.click(); return true;})()' % json.dumps(sel))
def setv(r, sid, sel, v): return r.ask(sid, '(function(){var e=document.querySelector(%s); if(!e) return "missing"; e.value=%s; e.dispatchEvent(new Event("input",{bubbles:true})); e.dispatchEvent(new Event("change",{bubbles:true})); return true;})()' % (json.dumps(sel), json.dumps(v)))
def visible(sel): return '(function(){var e=document.querySelector(%s); return !!e && e.getBoundingClientRect().width>0 && getComputedStyle(e).display!=="none";})()' % json.dumps(sel)
def text(r, sid, sel): return r.ask(sid, '(function(){var e=document.querySelector(%s); return e?e.textContent.trim():null;})()' % json.dumps(sel))


# One measuring script for every screen. KEYS = {name: css selector}. A key is "on" when it is painted, wholly inside the screen, and the
# element at its top, middle and bottom points is the key itself (nothing sticky laid over it). BOXES = selector of text boxes / dropdowns that
# must be 44px or more when painted. TAPS = selector of buttons that must be 44px or more when painted.
MEASURE = r'''(function(KEYS, BOXES, TAPS){
  var H=innerHeight, W=innerWidth;
  function painted(e){ if(e.checkVisibility && !e.checkVisibility()) return false; var b=e.getBoundingClientRect(); return b.width>0 && b.height>0; }
  function info(e){ var b=e.getBoundingClientRect(), pts=[b.top+2,(b.top+b.bottom)/2,b.bottom-2], cx=Math.min(W-2,Math.max(1,(b.left+b.right)/2)), hit=true;
    for(var i=0;i<pts.length;i++){ if(pts[i]<0||pts[i]>=H){ hit=false; break; } var t=document.elementFromPoint(cx,pts[i]); if(!t||!(e===t||e.contains(t)||t.contains(e))){ hit=false; break; } }
    return {top:Math.round(b.top), bottom:Math.round(b.bottom), left:Math.round(b.left), right:Math.round(b.right), h:Math.round(b.height),
            inside:b.top>=0 && b.bottom<=H && b.left>=0 && b.right<=W+1, hit:hit}; }
  var out={h:H, w:W, sy:Math.round(scrollY||0), sw:document.documentElement.scrollWidth, sh:document.documentElement.scrollHeight, keys:{}, smallBoxes:[], smallTaps:[], nBoxes:0};
  Object.keys(KEYS).forEach(function(k){ var e=document.querySelector(KEYS[k]); out.keys[k] = (e && painted(e)) ? info(e) : null; });
  if(BOXES) [].forEach.call(document.querySelectorAll(BOXES), function(e){ if(!painted(e)) return; out.nBoxes++; var b=e.getBoundingClientRect(); if(b.height<43.5) out.smallBoxes.push((e.id||e.name||e.tagName)+":"+Math.round(b.height)); });
  if(TAPS) [].forEach.call(document.querySelectorAll(TAPS), function(e){ if(!painted(e)) return; var b=e.getBoundingClientRect(); if(b.height<43.5) out.smallTaps.push((e.id||e.textContent.trim().slice(0,20))+":"+Math.round(b.height)); });
  return JSON.stringify(out);
})'''


def measure(r, sid, keys, boxes='', taps=''):
    return r.json(sid, MEASURE + '(%s,%s,%s)' % (json.dumps(keys), json.dumps(boxes), json.dumps(taps)))


def fits(r, sid, console, state, keys, boxes='', taps='', one_screen=False, back=(375, 667), need_boxes=False):
    """The one-screen checks for this state at every size, then the window goes back to `back` for the walk to carry on."""
    for (w, h) in SIZES:
        size(r, sid, w, h)
        m = measure(r, sid, keys, boxes, taps)
        tag = '%s %s at %dx%d' % (console, state, w, h)
        png(r, sid, '%s-%s-%dx%d.png' % (console, state, w, h))
        ok(tag + ': the page is not scrolled and nothing runs off the side', m.get('sy') == 0 and m.get('sw', 9999) <= m.get('w', 0), m)
        if one_screen:
            ok(tag + ': the whole page fits one screen, no vertical scroll', m.get('sh', 9999) <= m.get('h', 0) + 1, m)
        for k in keys:
            e = m['keys'].get(k)
            ok(tag + ': %s is wholly on screen with nothing over it' % k, bool(e) and e['inside'] and e['hit'], [k, e, m.get('h')])
        if taps: ok(tag + ': every button that shows (%s) is 44px or more' % taps, not m.get('smallTaps'), m.get('smallTaps'))
        if need_boxes: ok(tag + ': CONTROL: at least one text box or dropdown was measured (the 44px row is not empty)', m.get('nBoxes', 0) >= 1, m.get('nBoxes'))
        if boxes: ok(tag + ': every text box and dropdown that shows (%s) is 44px or more' % boxes, not m.get('smallBoxes'), m.get('smallBoxes'))
    size(r, sid, back[0], back[1])


def accept_dialogs(r, host, until_js, secs=20):
    """The rig's venue is in Queensland: the night's rules, "I understand", the first-start confirm. Tap whatever asks, until `until_js` is true."""
    for _ in range(secs):
        if r.ask(host, until_js) is True: return True
        r.ask(host, 'var b=[].slice.call(document.querySelectorAll("button")).filter(function(x){ return x.offsetParent!==null && /I understand|Accept|Start as a free/i.test(x.textContent); })[0]; if(b) b.click(); true')
        r.ask(host, 'var g=document.getElementById("vpTakeoverGo"); if(g) g.click(); var a=document.getElementById("vpAskGo"); if(a) a.click(); true')
        time.sleep(1)
    return r.ask(host, until_js) is True


# ---------------------------------------------------------------- raffle host
def raffle_host():
    print('\nRAFFLE HOST (/app/raffle/host.html)')
    import rig as RIG
    r = RIG.Rig(host_pages=('/app/raffle/host.html',))
    try:
        W = r.W
        W.ask('POST', '/host/gaming/declare', {'venue_id': W.info['venue'], 'format': 'raffle', 'state': 'QLD', 'category_claimed': 'test rig'}, {})
        W.seed('vp_venue_screen', [{'venue_id': W.info['venue'], 'slug': W.info['slug'], 'slides': [], 'logo_url': None,
                                    'raffle': {'label': 'Meat Raffle', 'day': TODAY, 'time': '6:30pm'},
                                    'raffles': [{'id': 'raf-only01', 'label': 'Meat Raffle', 'day': TODAY, 'time': '6:30pm'}]}], replace=True)
        r.db['vp_raffle_prizes'] = [dict({'label': l}, venue_id=W.info['venue'], id='p%d' % i, raffle_id='raf-only01', created_at='2026-10-%02dT00:00:00Z' % (20 - i))
                                    for i, l in enumerate(('Meat tray', '$100 bar tab'))]
        W.seed('vp_raffle_prizes', r.db['vp_raffle_prizes'], replace=True)
        t1, tv = r.open('/tv?venue=' + W.info['slug'], width=1280, height=720)
        t2, host = r.open('/app/raffle/host.html', width=375, height=667)
        ok('CONTROL: the raffle console loads, signed in', r.until(host, '!document.getElementById("consoleView").classList.contains("hidden")', 60) is True,
           r.ask(host, 'document.body.innerText.replace(/\\s+/g," ").slice(0,200)'))
        r.until(host, '!!document.querySelector("#tvLine .tvline-btn")', 30); click(r, host, '#tvLine .tvline-btn')
        ok('CONTROL: the saved prizes show', r.until(host, 'document.querySelectorAll("#prizePresets button").length>=1', 20) is True)
        click(r, host, '#prizePresets button:nth-of-type(1)'); time.sleep(0.8)
        click(r, host, '#prizePresets button:nth-of-type(2)'); time.sleep(0.8)
        ok('CONTROL: two prizes are on tonight\'s list', r.until(host, 'document.getElementById("prizeList").children.length>=2', 10) is True,
           r.ask(host, 'document.getElementById("prizeList").textContent'))
        K1 = {'step tiles': '#stepTiles', 'Draw the winner': '#drawBtn'}
        TAPS = '#drawBtn, #claimBtn, #toAdsBtn, #prizePresets button'
        fits(r, host, 'raffle', 'setup', K1, taps=TAPS)

        r.ask(host, 'setTimeout(function(){ document.getElementById("drawBtn").click(); }, 0); true')
        accept_dialogs(r, host, 'document.getElementById("winnerCard").classList.contains("show")', 30)
        ok('CONTROL: a winner is up', r.until(host, 'document.getElementById("winnerCard").classList.contains("show")', 30) is True,
           r.ask(host, '((document.getElementById("hostErrText")||{}).textContent||"")'))
        r.until(host, '!document.getElementById("claimBtn").disabled && document.getElementById("claimBtn").offsetParent!==null', 20)
        fits(r, host, 'raffle', 'draw', {'step tiles': '#stepTiles', 'We have a winner': '#claimBtn'}, taps=TAPS)

        click(r, host, '#claimBtn')
        ok('CONTROL: the prize is claimed (step 3)', r.until(host, '!document.getElementById("prizeStep").classList.contains("hidden")', 25) is True,
           r.ask(host, 'document.getElementById("doneLine").textContent'))
        time.sleep(1)
        fits(r, host, 'raffle', 'prize', {'step tiles': '#stepTiles', 'Draw the winner': '#drawBtn'}, taps=TAPS)
        ok('no script errors on the raffle console', r.ask(host, 'window.__errs.length') == 0, r.ask(host, 'JSON.stringify(window.__errs)'))
        r.close_tab(t2); r.close_tab(t1)
    finally:
        r.close()


# ---------------------------------------------------------------- purchase raffle
def purchase_raffle():
    print('\nPURCHASE RAFFLE (/app/purchase-raffle/)')
    import rig as RIG
    r = RIG.Rig()
    W = r.W
    try:
        def line(obj):
            with W.lock:
                W.p.stdin.write(json.dumps(obj) + '\n'); W.p.stdin.flush()
                return json.loads(W.p.stdout.readline())
        VENUE = W.info['venue']
        line({'now': int(time.time() * 1000)})
        line({'seed': 'vp_venues', 'replace': True, 'rows': [{'id': VENUE, 'name': 'Deepwater Hotel', 'slug': W.info['slug'], 'status': 'active',
              'join_code': W.info['code'], 'au_state': 'NSW', 'timezone': 'Australia/Sydney', 'purchase_raffle_on': True, 'max_players': 100}]})
        line({'seed': 'vp_venue_staff', 'rows': [{'id': 'staff-1', 'display_name': 'Sarah'}]})
        line({'seed': 'vp_venue_settings', 'rows': [{'venue_id': VENUE, 'collect_first_name': True, 'collect_last_name': True, 'collect_email': True,
              'collect_postcode': False, 'collect_marketing_optin': True}], 'replace': True})
        line({'seed': 'vp_captures', 'rows': [], 'replace': True})
        for t in ('vp_purchase_raffles', 'vp_purchase_raffle_entrants', 'vp_purchase_raffle_entries', 'vp_purchase_raffle_draws', 'vp_admin_audit'):
            line({'seed': t, 'rows': [], 'replace': True})
        r.db['vp_venues'][0].update({'name': 'Deepwater Hotel', 'timezone': 'Australia/Sydney', 'au_state': 'NSW'})
        today = datetime.datetime.now(zoneinfo.ZoneInfo('Australia/Sydney')).strftime('%Y-%m-%d')
        tid, sid = r.open('/app/purchase-raffle/', width=375, height=667)
        ok('CONTROL: the page loads with the switch on and no raffle yet', r.until(sid, visible('#noRaffle'), 60) is True, text(r, sid, 'body'))
        click(r, sid, '#tabs button[data-tab="setup"]')
        ok('CONTROL: the Set up tab is there', r.until(sid, visible('#tab-setup'), 10) is True)
        setv(r, sid, '#sName', 'Summer Purchase Raffle')
        setv(r, sid, '#sStart', today); setv(r, sid, '#sEnd', '2027-04-23'); setv(r, sid, '#sDrawOn', '2027-04-24'); setv(r, sid, '#sDrawTime', '19:30')
        setv(r, sid, '#prizes .pt', 'Trip for two to Fiji'); setv(r, sid, '#prizes .pv', '5000')
        setv(r, sid, '#sPlace', 'the main bar at Deepwater Hotel')
        click(r, sid, '#saveBtn'); r.until(sid, visible('#vpAsk'), 10); click(r, sid, '#vpAskGo')
        ok('CONTROL: the raffle is saved (the terms are on the page)', r.until(sid, '/one entry/.test(document.getElementById("termsBox").textContent)', 20) is True, text(r, sid, '#setupMsg'))
        TABS = '#tabs button'
        BOXES = 'input[type=text],input[type=email],input[type=tel],input[type=date],input[type=time],input[type=number]'
        for tab, label, keysel, boxes in (('bar', 'bar', {'tab strip': '#tabs'}, ''), ('list', 'entries', {'tab strip': '#tabs'}, ''),
                                           ('setup', 'setup', {'tab strip': '#tabs'}, BOXES), ('draw', 'draw', {'tab strip': '#tabs'}, '')):
            size(r, sid, 375, 667)
            click(r, sid, '#tabs button[data-tab="%s"]' % tab); time.sleep(1)
            tab_known_limit(r, sid, label)
            fits(r, sid, 'purchase-raffle', label, keysel, boxes=boxes, taps=TABS)
        ok('no script errors on the purchase raffle', r.ask(sid, 'JSON.stringify(window.__errs||[])') == '[]', r.ask(sid, 'JSON.stringify(window.__errs||[])'))
        r.close_tab(tid)
    finally:
        r.close()


TABJS = r'''(function(){
  var out=[], t=document.getElementById("tabs"); if(!t) return JSON.stringify({err:"no tab strip"});
  [].forEach.call(t.querySelectorAll("button"), function(b){ var q=b.getBoundingClientRect(); out.push({n:b.getAttribute("data-tab"), left:Math.round(q.left), right:Math.round(q.right), cut:q.right>innerWidth+0.5 || q.left<-0.5}); });
  return JSON.stringify({w:innerWidth, scrolls:t.scrollWidth>t.clientWidth+1, sw:document.documentElement.scrollWidth, tabs:out});
})()'''


def tab_known_limit(r, sid, label):
    """The tab buttons at each size. 360 and 375: all four wholly inside the screen. 320: KNOWN LIMIT, the fourth (Draw) may be partly
    cut at the right of its own scrolling strip; then the strip must scroll sideways (the tab can be reached) and the page must not."""
    for (w, h) in SIZES:
        size(r, sid, w, h)
        t = r.json(sid, TABJS)
        tag = 'purchase-raffle %s at %dx%d' % (label, w, h)
        cut = [x['n'] for x in t.get('tabs', []) if x['cut']]
        if w >= 360:
            ok(tag + ': all four tabs are wholly on screen', len(t.get('tabs', [])) == 4 and not cut, t)
        else:
            if cut: print('  KNOWN LIMIT %s: tab(s) %s partly cut at the right of the strip (as on main, 798.D review); the strip scrolls sideways to reach them' % (tag, ','.join(cut)))
            ok(tag + ': the tabs are on screen, or the strip scrolls sideways to reach the cut one (KNOWN LIMIT); the page itself does not scroll sideways',
               len(t.get('tabs', [])) == 4 and (not cut or t.get('scrolls') is True) and t.get('sw', 9999) <= t.get('w', 0) and cut in ([], ['draw']), t)
    size(r, sid, 375, 667)


# ---------------------------------------------------------------- /quick
def quick_page():
    print('\n/QUICK (quick.html)')
    import rig as RIG
    r = RIG.Rig()
    try:
        tid, sid = r.open('/quick.html', width=375, height=667)
        ok('CONTROL: the sign-up form loads', r.until(sid, '!!document.getElementById("qGo") && !!document.getElementById("qMobile")', 40) is True,
           r.ask(sid, 'document.body.innerText.replace(/\\s+/g," ").slice(0,160)'))
        time.sleep(1)
        fits(r, sid, 'quick', 'start', {'Start button': '#qGo', 'last field': '#qVenue'}, one_screen=True)
        ok('no script errors on /quick', r.ask(sid, 'JSON.stringify(window.__errs||[])') == '[]', r.ask(sid, 'JSON.stringify(window.__errs||[])'))
        r.close_tab(tid)
    finally:
        r.close()


# ---------------------------------------------------------------- members draw
def members_draw():
    print('\nMEMBERS DRAW CONSOLE (/app/members/host.html)')
    import rig as RIG
    r = RIG.Rig(host_pages=('/app/members/host.html',))
    r.srv.handle_error = lambda request, client_address: None
    W = r.W
    try:
        W.ask('POST', '/host/gaming/declare', {'venue_id': W.info['venue'], 'format': 'members', 'state': 'QLD', 'category_claimed': 'test rig'}, {})
        W.seed('vp_venue_screen', [{'venue_id': W.info['venue'], 'slug': W.info['slug'], 'slides': [], 'logo_url': None}], replace=True)
        made = W.ask('POST', '/host/members/settings', {'venue_id': W.info['venue'], 'name': 'Thursday draw', 'current_jackpot_cents': 20000}, {})['body']
        did = (made.get('draw') or {}).get('id')
        imp = W.ask('POST', '/host/members/import', {'draw_id': did, 'members': [{'number': 107, 'name': 'Wilson,Mia'}]}, {})['body']
        ok('CONTROL: a draw and one member exist', bool(did) and imp.get('added') == 1, (made, imp))
        for t in ('vp_member_draws', 'vp_member_rosters', 'vp_members'):
            with W.lock:
                W.p.stdin.write(json.dumps({'table': t}) + '\n'); W.p.stdin.flush()
                r.db[t] = json.loads(W.p.stdout.readline())['body']
        t1, tv = r.open('/tv?venue=' + W.info['slug'], width=1280, height=720)
        t2, host = r.open('/app/members/host.html', width=375, height=667)
        ok('CONTROL: the members console loads', r.until(host, '!!document.getElementById("drawBtn") && document.getElementById("drawBtn").offsetParent!==null', 60) is True,
           r.ask(host, 'document.body.innerText.replace(/\\s+/g," ").slice(0,200)'))
        r.until(host, '!!document.querySelector("#tvLine .tvline-btn")', 30); click(r, host, '#tvLine .tvline-btn')
        time.sleep(2)
        fits(r, host, 'members', 'console', {'DRAW button': '#drawBtn'}, boxes='select,input[type=text],input[type=number]', taps='#drawBtn, #toAdsBtn, #tvLine .tvline-btn')
        # the settings boxes only paint once "Draw and jackpot settings" is open: measure them there (CONTROL needs at least one)
        r.ask(host, 'document.getElementById("membersAdv").open=true; true'); time.sleep(0.8)
        fits(r, host, 'members', 'settings open', {}, boxes='select,input[type=text],input[type=number]', need_boxes=True)
        ok('no script errors on the members console', r.ask(host, 'window.__errs.length') == 0, r.ask(host, 'JSON.stringify(window.__errs)'))
        r.close_tab(t2); r.close_tab(t1)
    finally:
        r.close()


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('other-consoles-fit-phone-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    if SHOTS: os.makedirs(SHOTS, exist_ok=True)
    global bad
    for fn in (raffle_host, purchase_raffle, quick_page, members_draw):
        try:
            fn()
        except Exception:
            import traceback; traceback.print_exc()
            bad += 1
    print('')
    print(('%d FAILED, %d run' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
