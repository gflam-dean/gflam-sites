#!/usr/bin/env python3
"""THE TERMS TICK ON THE HOST SIGN-UP PAGE, TAPPED FOR REAL (Jobs row 719, option (a), main 23 Dec 2026; Terms 12.12).

/host-signup's "By starting you agree" line became a box: "I agree to the Terms and Privacy Policy." (the venue sign-up's own
words and links). "Text me my code" is disabled until it is ticked and again if it is unticked, and the billing Worker
refuses a start without it (tools/test-host-signup-worker.js section 10 runs that; tools/host-signup-in-chrome.test.py
meets the real Worker). This opens the REAL page from this checkout on the browser rig (tools/browser-rig/rig.py, the site
served locally, every production host sent to the trap) and drives it the way people do:

  - a phone (390x844) and a tablet (820x1180) with touch on: REAL touch taps (Input.dispatchTouchEvent) at the centre of
    what a thumb aims at; a laptop (1280x800): real mouse clicks (Input.dispatchMouseEvent)
  - on load the box is unticked and the button disabled; a tap on the disabled button sends nothing; a tap on the box
    ticks it and enables the button; a tap on the words (not a link) unticks it and disables the button again; the tick
    line is 44px or more tall, wholly on screen, nothing over it; the box itself paints 20px or more
  - the keyboard (laptop and phone): Tab from the email box lands on the box, Space ticks and unticks it, Tab goes on through
    the Terms and Privacy links to the button (and never onto it while unticked) and Enter sends ONE begin with terms: true and reaches the code screen
  - the links are the live /terms and /privacy, open in a new tab, and /terms is the Terms page with 12.5 and 12.12
  - no script errors

The begin reply is the only thing faked (window.fetch for /host-signup/ and /help/config, set before the page's own
scripts): no Worker, database or SMS is reached. Each begin's body is kept in window.__begins.

Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait) and never clears anybody else's.

    python3 tools/host-terms-tick-in-chrome.test.py
"""
import json, os, sys, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
ran = bad = 0
SIZES = (('phone', 390, 844, True), ('tablet', 820, 1180, True), ('laptop', 1280, 800, False))


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:500]))
    sys.stdout.flush()
    if not cond: bad += 1


FAKE = r'''(function(){ var real = window.fetch; window.__begins = [];
  window.fetch = function(u, o){ u = String(u);
    function R(b){ return Promise.resolve(new Response(JSON.stringify(b), { status: 200, headers: { "Content-Type": "application/json" } })); }
    if (u.indexOf("/help/config") !== -1) return R({});
    if (u.indexOf("/host-signup/begin") !== -1) { try { window.__begins.push(JSON.parse(o.body)); } catch (e) { window.__begins.push("unreadable"); } return R({ ok: true, start_id: "fake.start" }); }
    if (u.indexOf("/host-signup/") !== -1) return R({ ok: true });
    return real.apply(this, arguments); }; })();'''

STATE = r'''JSON.stringify((function(){ var g=function(i){ return document.getElementById(i); };
  return { ticked: g("hTerms").checked, disabled: g("hGo").disabled, begins: window.__begins, form: !g("hForm").hidden, code: !g("hCode").hidden,
    active: document.activeElement ? (document.activeElement.id || document.activeElement.getAttribute("href") || document.activeElement.tagName) : null, err: g("hErr").textContent, errs: (window.__errs||[]) }; })())'''

# Where a thumb aims: the centre of the box; the words: 12px into the first words of the label (never a link).
BOXES = r'''JSON.stringify((function(){ var H=innerHeight, W=innerWidth;
  function r(e){ var b=e.getBoundingClientRect(); return {x:b.left+b.width/2, y:b.top+b.height/2, top:b.top, bottom:b.bottom, left:b.left, right:b.right, w:b.width, h:b.height}; }
  var lab=document.querySelector("label.hs-terms"), box=document.getElementById("hTerms"), go=document.getElementById("hGo"), sp=document.getElementById("hTermsWords");
  var words=document.createRange(); words.setStart(sp.firstChild, 0); words.setEnd(sp.firstChild, 5); var wb=words.getBoundingClientRect();
  var L=r(lab), B=r(box), G=r(go);
  function hits(x,y,el){ var t=document.elementFromPoint(x,y); return !!t && (t===el || el.contains(t)); }
  return { label:L, box:B, go:G, words:{x:wb.left+Math.min(12,wb.width/2), y:wb.top+wb.height/2},
    labelInside: L.top>=0 && L.bottom<=H && L.left>=0 && L.right<=W+1,
    boxHit: hits(B.x,B.y,lab), wordsHit: hits(wb.left+Math.min(12,wb.width/2), wb.top+wb.height/2, lab) && !(document.elementFromPoint(wb.left+Math.min(12,wb.width/2), wb.top+wb.height/2).closest("a")),
    goHit: hits(G.x,G.y,go), H:H, W:W }; })())'''


def tap(r, sid, x, y, touch):
    if touch:
        for t in ('touchStart', 'touchEnd'):
            r.B.call('Input.dispatchTouchEvent', {'type': t, 'touchPoints': [{'x': x, 'y': y}] if t == 'touchStart' else []}, session=sid)
    else:
        r.B.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y}, session=sid)
        for t in ('mousePressed', 'mouseReleased'):
            r.B.call('Input.dispatchMouseEvent', {'type': t, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1}, session=sid)
    time.sleep(0.35)


def key(r, sid, k):
    code, vk, text = {'Tab': ('Tab', 9, None), ' ': ('Space', 32, ' '), 'Enter': ('Enter', 13, '\r')}[k]
    for t in ('keyDown', 'keyUp'):
        p = {'type': t, 'key': k, 'code': code, 'windowsVirtualKeyCode': vk}
        if t == 'keyDown' and text: p['text'] = text
        r.B.call('Input.dispatchKeyEvent', p, session=sid)
    time.sleep(0.3)


def fill(r, sid):
    r.ask(sid, '(function(){ var v={hName:"Sam Host",hMobile:"0412 345 678",hBusiness:"Rock Trivia",hEmail:"sam@rocktrivia.example"};'
               ' for (var k in v) { var e=document.getElementById(k); e.value=v[k]; e.dispatchEvent(new Event("input",{bubbles:true})); } return true; })()')


def opened(r, name, w, h, touch):
    tid, sid = r.open('/host-signup.html', before=FAKE, width=w, height=h)
    r.B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 2, 'mobile': touch}, session=sid)
    r.B.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5} if touch else {'enabled': False}, session=sid)
    ready = r.until(sid, '!!window.VPHostSignup && !!document.getElementById("hTerms") && document.readyState==="complete"', 40)
    r.until(sid, 'document.fonts && document.fonts.status === "loaded"', 20)
    time.sleep(0.6)
    r.ask(sid, 'window.scrollTo(0,0); true')
    return tid, sid, ready


def run():
    import rig as RIG
    r = RIG.Rig()
    try:
        for (name, w, h, touch) in SIZES:
            how = 'touch taps' if touch else 'mouse clicks'
            tag = 'host sign-up tick, %s %dx%d (%s)' % (name, w, h, how)
            tid, sid, ready = opened(r, name, w, h, touch)
            ok(tag + ': CONTROL: the page and its script loaded', ready is True, r.ask(sid, 'document.body.innerText.replace(/\\s+/g," ").slice(0,160)'))
            st = r.json(sid, STATE, {})
            ok(tag + ': on load the box is unticked and "Text me my code" is disabled', st.get('ticked') is False and st.get('disabled') is True, st)
            fill(r, sid)
            g = r.json(sid, BOXES, {})
            ok(tag + ': the tick line is 44px or more tall, wholly on screen, and a tap at the box or on the words lands on it (nothing over it)',
               g.get('label', {}).get('h', 0) >= 43.5 and g.get('labelInside') is True and g.get('boxHit') is True and g.get('wordsHit') is True, g)
            ok(tag + ': the box itself paints 20px or more each way', g.get('box', {}).get('w', 0) >= 19.5 and g.get('box', {}).get('h', 0) >= 19.5, g.get('box'))
            ok(tag + ': CONTROL: the button is where the tap goes (nothing over it)', g.get('goHit') is True, g.get('go'))
            tap(r, sid, g['go']['x'], g['go']['y'], touch)
            st = r.json(sid, STATE, {})
            ok(tag + ': a tap on the DISABLED button sends nothing and stays on the form', st.get('begins') == [] and st.get('form') is True, st)
            tap(r, sid, g['box']['x'], g['box']['y'], touch)
            st = r.json(sid, STATE, {})
            ok(tag + ': a tap on the box ticks it and enables the button', st.get('ticked') is True and st.get('disabled') is False, st)
            tap(r, sid, g['words']['x'], g['words']['y'], touch)
            st = r.json(sid, STATE, {})
            ok(tag + ': a tap on the words ("I agree", not a link) unticks it and disables the button again', st.get('ticked') is False and st.get('disabled') is True, st)
            tap(r, sid, g['go']['x'], g['go']['y'], touch)
            ok(tag + ': ...and the button, tapped again while unticked, still sends nothing', r.json(sid, STATE, {}).get('begins') == [], r.json(sid, STATE, {}))
            tap(r, sid, g['words']['x'], g['words']['y'], touch)
            tap(r, sid, g['go']['x'], g['go']['y'], touch)
            r.until(sid, '!document.getElementById("hCode").hidden', 10)
            st = r.json(sid, STATE, {})
            ok(tag + ': ticked (by the words this time), the button tapped: ONE begin, with terms: true, and the code screen',
               len(st.get('begins') or []) == 1 and (st['begins'][0] or {}).get('terms') is True and st.get('code') is True, st)
            ok(tag + ': no script errors', st.get('errs') == [], st.get('errs'))
            r.close_tab(tid)

        # THE KEYBOARD: a laptop and a phone with a keyboard (an iPad keyboard, a screen reader's keys).
        for (name, w, h, touch) in (SIZES[2], SIZES[0]):
            tag = 'host sign-up tick, keyboard, %s %dx%d' % (name, w, h)
            tid, sid, ready = opened(r, name, w, h, touch)
            fill(r, sid)
            r.ask(sid, 'document.getElementById("hEmail").focus(); true')
            key(r, sid, 'Tab')
            st = r.json(sid, STATE, {})
            ok(tag + ': Tab from the email box (the last field) lands on the box', st.get('active') == 'hTerms', st)
            key(r, sid, ' ')
            st = r.json(sid, STATE, {})
            ok(tag + ': Space ticks it and enables the button', st.get('ticked') is True and st.get('disabled') is False, st)
            key(r, sid, ' ')
            st = r.json(sid, STATE, {})
            ok(tag + ': Space again unticks it and disables the button', st.get('ticked') is False and st.get('disabled') is True, st)
            stops = []
            for _ in range(3):
                key(r, sid, 'Tab'); stops.append(r.json(sid, STATE, {}).get('active'))
            ok(tag + ': unticked, Tab goes box -> the Terms link -> the Privacy link and then never onto the disabled button', stops[:2] == ['/terms', '/privacy'] and 'hGo' not in stops, stops)
            r.ask(sid, 'document.getElementById("hTerms").focus(); true')
            key(r, sid, ' ')
            stops = []
            for _ in range(3):
                key(r, sid, 'Tab'); stops.append(r.json(sid, STATE, {}).get('active'))
            st = r.json(sid, STATE, {})
            ok(tag + ': ticked, Tab goes box -> the Terms link -> the Privacy link -> "Text me my code"', stops == ['/terms', '/privacy', 'hGo'] and st.get('disabled') is False, [stops, st])
            key(r, sid, 'Enter')
            r.until(sid, '!document.getElementById("hCode").hidden', 10)
            st = r.json(sid, STATE, {})
            ok(tag + ': Enter sends ONE begin with terms: true and reaches the code screen', len(st.get('begins') or []) == 1 and (st['begins'][0] or {}).get('terms') is True and st.get('code') is True, st)
            ok(tag + ': no script errors', st.get('errs') == [], st.get('errs'))
            r.close_tab(tid)

        # THE LINKS: the live Terms and Privacy pages, in a new tab (the form is not lost).
        tid, sid, ready = opened(r, 'phone', 390, 844, True)
        ln = r.json(sid, '''JSON.stringify([].map.call(document.querySelectorAll("#hTermsWords a"), function(a){ return [a.textContent, a.getAttribute("href"), a.target, a.rel]; }))''', [])
        ok('the tick\'s links: "Terms" to /terms and "Privacy Policy" to /privacy, each in a new tab (noopener), nothing else',
           ln == [['Terms', '/terms', '_blank', 'noopener'], ['Privacy Policy', '/privacy', '_blank', 'noopener']], ln)
        tp = r.json(sid, '''(function(){ var x = new XMLHttpRequest(); x.open("GET", "/terms", false); x.send(); var t = x.responseText || "";
          return JSON.stringify({ s: x.status, a: t.indexOf("12.5 Section 6 at a host venue") >= 0, b: t.indexOf("12.12 Accepting these Terms") >= 0 }); })()''', {}, wait=15)
        ok('/terms is the Terms page, with 12.5 (section 6 at a host venue) and 12.12 (accepting these Terms when you sign up as a host)',
           tp.get('s') == 200 and tp.get('a') is True and tp.get('b') is True, tp)
        r.close_tab(tid)
    finally:
        r.close()


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('host-terms-tick-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    global bad
    try:
        run()
    except Exception:
        import traceback; traceback.print_exc()
        bad += 1
    print('')
    print(('%d FAILED, %d run' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
