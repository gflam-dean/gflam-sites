#!/usr/bin/env python3
"""THE HOST SIGN-UP PAGE FITS ONE PHONE SCREEN (review builds/review-host-signup-30nov.md MUST 2, 30 Nov 2026).

The review rendered /host-signup and found the four-box form 683px tall: at 320x568 the "Text me my code" button was 115px
below the fold, at 390x844 the card ran 17px over, 375x667 fitted exactly. Game screens and sign-up pages are one screen,
no scroll (Dean, 12 Nov 2026). This opens the REAL page from this checkout on the browser rig (tools/browser-rig/rig.py,
the site served locally, every production host sent to the trap) at 320x568, 375x667 and 390x844, and on:

  - the form: the page does not scroll (whole page within the screen), nothing runs off the side, the "Text me my code"
    button, the email box (the last field) and the Terms line are wholly on screen with nothing over them, the button and
    every text box is 44px or more, and the help line under Mobile is still painted where it fits (390x844)
  - the code screen (reached by pressing the button, the begin reply faked in the page): the same one-screen rules for
    "Check my code", the six boxes and "Send it again"

The begin reply is the only thing faked (window.fetch for /host-signup/ and /help/config, set before the page's own
scripts): no Worker, database or SMS is reached. Layout only. PNG screenshots go to $VP_SHOTS when it is set.

Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait) and never clears anybody else's.

    VP_SHOTS=/some/dir python3 tools/host-signup-fits-phone-in-chrome.test.py
"""
import base64, json, os, sys, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
SHOTS = os.environ.get('VP_SHOTS', '')
SIZES = ((320, 568), (375, 667), (390, 844))
ran = bad = 0


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:500]))
    if not cond: bad += 1


# The begin reply, faked in the page before its own scripts run: a start id, so the code screen can be reached.
FAKE = r'''(function(){ var real = window.fetch;
  window.fetch = function(u, o){ u = String(u);
    function R(b){ return Promise.resolve(new Response(JSON.stringify(b), { status: 200, headers: { "Content-Type": "application/json" } })); }
    if (u.indexOf("/help/config") !== -1) return R({});
    if (u.indexOf("/host-signup/begin") !== -1) return R({ ok: true, start_id: "fake.start" });
    if (u.indexOf("/host-signup/") !== -1) return R({ ok: true });
    return real.apply(this, arguments); }; })();'''

MEASURE = r'''(function(KEYS, BOXES, TAPS){
  var H=innerHeight, W=innerWidth;
  function painted(e){ if(e.checkVisibility && !e.checkVisibility()) return false; var b=e.getBoundingClientRect(); return b.width>0 && b.height>0; }
  function info(e){ var b=e.getBoundingClientRect(), pts=[b.top+2,(b.top+b.bottom)/2,b.bottom-2], cx=Math.min(W-2,Math.max(1,(b.left+b.right)/2)), hit=true;
    for(var i=0;i<pts.length;i++){ if(pts[i]<0||pts[i]>=H){ hit=false; break; } var t=document.elementFromPoint(cx,pts[i]); if(!t||!(e===t||e.contains(t)||t.contains(e))){ hit=false; break; } }
    return {top:Math.round(b.top), bottom:Math.round(b.bottom), h:Math.round(b.height), inside:b.top>=0 && b.bottom<=H && b.left>=0 && b.right<=W+1, hit:hit}; }
  var out={h:H, w:W, sy:Math.round(scrollY||0), sw:document.documentElement.scrollWidth, sh:document.documentElement.scrollHeight, keys:{}, small:[], nBoxes:0,
           fonts: !!(document.fonts && document.fonts.check && document.fonts.check("16px Anton") && document.fonts.check("16px Manrope"))};
  Object.keys(KEYS).forEach(function(k){ var e=document.querySelector(KEYS[k]); out.keys[k] = (e && painted(e)) ? info(e) : null; });
  [].forEach.call(document.querySelectorAll(BOXES), function(e){ if(!painted(e)) return; out.nBoxes++; if(e.getBoundingClientRect().height<43.5) out.small.push((e.id||e.name)+":"+Math.round(e.getBoundingClientRect().height)); });
  [].forEach.call(document.querySelectorAll(TAPS), function(e){ if(!painted(e)) return; if(e.getBoundingClientRect().height<43.5) out.small.push(e.id+":"+Math.round(e.getBoundingClientRect().height)); });
  var help=document.querySelector('label[for="hMobile"] .st-help'); out.help = !!help && painted(help);
  var card=document.querySelector(".form-shell"); out.room = card ? Math.round(H - card.getBoundingClientRect().bottom) : -1;
  return JSON.stringify(out);
})'''

FORM_KEYS = {'Text me my code': '#hGo', 'email box (last field)': '#hEmail', 'Terms line': '#hForm .st-legal', 'heading': 'h1.sec-title'}
# Row 719 (28 Dec 2026): the Terms line is now the tick (label.hs-terms holding input#hTerms). The checkbox is not a text box,
# so it leaves the 44px text-box list; the label (the tap target) joins the 44px tap list beside the button.
FORM_BOXES = '#hForm input:not(#hWeb):not([type=checkbox])'
FORM_TAPS = '#hGo, #hForm label.hs-terms'
CODE_KEYS = {'Check my code': '#hCheck', 'the six boxes': '#hCode .st-boxes', 'Send it again': '#hResend', 'heading': '#hCode .st-h'}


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


def fits(r, sid, state, keys, boxes, taps):
    out = {}
    for (w, h) in SIZES:
        size(r, sid, w, h)
        m = r.json(sid, MEASURE + '(%s,%s,%s)' % (json.dumps(keys), json.dumps(boxes), json.dumps(taps)))
        out[(w, h)] = m
        tag = 'host sign-up %s at %dx%d' % (state, w, h)
        png(r, sid, 'host-signup-%s-%dx%d.png' % (state, w, h))
        ok(tag + ': CONTROL: the site fonts loaded (Anton and Manrope), so the heights are the real ones', m.get('fonts') is True, m.get('fonts'))
        ok(tag + ': the page is not scrolled and nothing runs off the side', m.get('sy') == 0 and m.get('sw', 9999) <= m.get('w', 0), m)
        ok(tag + ': the whole page fits one screen, no vertical scroll', m.get('sh', 9999) <= m.get('h', 0) + 1, [m.get('sh'), m.get('h')])
        ok(tag + ': the card ends 8px or more above the bottom of the screen (room for a font or a browser a little bigger)', m.get('room', -1) >= 8, m.get('room'))
        for k in keys:
            e = m['keys'].get(k)
            ok(tag + ': %s is wholly on screen with nothing over it' % k, bool(e) and e['inside'] and e['hit'], [k, e, m.get('h')])
        ok(tag + ': CONTROL: text boxes were measured', m.get('nBoxes', 0) >= (4 if state == 'form' else 6), m.get('nBoxes'))
        ok(tag + ': every text box and the main button are 44px or more', not m.get('small'), m.get('small'))
    return out


def run():
    import rig as RIG
    r = RIG.Rig()
    try:
        tid, sid = r.open('/host-signup.html', before=FAKE, width=375, height=667)
        ok('CONTROL: the host sign-up form loads', r.until(sid, '!!document.getElementById("hGo") && !!document.getElementById("hEmail") && !!window.VPHostSignup', 40) is True,
           r.ask(sid, 'document.body.innerText.replace(/\\s+/g," ").slice(0,160)'))
        r.until(sid, 'document.fonts && document.fonts.status === "loaded"', 20)
        time.sleep(1)
        # Row 719: the Terms tick is a checkbox, not a text box; its 44px target is the whole label, measured with the button.
        form = fits(r, sid, 'form', FORM_KEYS, FORM_BOXES, FORM_TAPS)
        ok('host sign-up form at 390x844: the help line under Mobile still shows on a tall phone (the compact rule is for short screens only)',
           form[(390, 844)].get('help') is True, form[(390, 844)].get('help'))
        # A FORM ERROR AT 390x844 (12 Dec 2026): the red line under the button used to push the page 16px past the screen.
        size(r, sid, 390, 844)
        # Row 719: the button is disabled until the Terms box is ticked, so it is ticked first (as a person must); the empty
        # boxes then give the name error as before.
        r.ask(sid, '(function(){ var t=document.getElementById("hTerms"); if(!t.checked) t.click(); return t.checked; })()')
        r.ask(sid, 'document.getElementById("hGo").click(); true')
        r.until(sid, '!!document.getElementById("hErr").textContent', 10)
        size(r, sid, 390, 844)
        me = r.json(sid, MEASURE + '(%s,%s,%s)' % (json.dumps({'the error': '#hErr', 'Text me my code': '#hGo', 'heading': 'h1.sec-title'}), json.dumps(FORM_BOXES), json.dumps(FORM_TAPS)))
        png(r, sid, 'host-signup-form-error-390x844.png')
        ok('host sign-up form at 390x844 WITH an error ("%s"): still one screen, nothing off the side, the error wholly on screen' % (r.ask(sid, 'document.getElementById("hErr").textContent') or ''),
           me.get('sh', 9999) <= me.get('h', 0) + 1 and me.get('sw', 9999) <= me.get('w', 0) and bool(me['keys'].get('the error')) and me['keys']['the error']['inside'], me)
        ok('host sign-up form at 390x844 WITH an error: the help line under Mobile still shows and every box is 44px or more', me.get('help') is True and not me.get('small'), [me.get('help'), me.get('small')])
        r.ask(sid, '(function(){ var e=document.getElementById("hErr"); e.textContent=""; e.classList.remove("show"); return true; })()')
        r.ask(sid, '(function(){ var v={hName:"Sam Host",hMobile:"0412 345 678",hBusiness:"Sam\'s Quiz Nights",hEmail:"sam@example.com"};'
                   ' for (var k in v) { var e=document.getElementById(k); e.value=v[k]; e.dispatchEvent(new Event("input",{bubbles:true})); }'
                   ' document.getElementById("hGo").click(); return true; })()')
        ok('CONTROL: pressing Text me my code reaches the code screen', r.until(sid, '!document.getElementById("hCode").hidden && document.getElementById("hForm").hidden', 15) is True,
           r.ask(sid, 'document.body.innerText.replace(/\\s+/g," ").slice(0,160)'))
        r.ask(sid, 'document.activeElement && document.activeElement.blur(); true')
        fits(r, sid, 'code', CODE_KEYS, '#hCode .st-boxes input', '#hCheck')
        # "YOU'RE IN" (12 Dec 2026): while the page signs the host in, made() hides the sign-in button (hOpen.hidden = true) and
        # shows the done screen. The site's .btn display rule used to paint it anyway; [hidden] now always wins.
        r.ask(sid, '(function(){ var g=function(i){ return document.getElementById(i); }; g("hOpen").hidden=true; ["hForm","hCode","hHeld"].forEach(function(i){ g(i).hidden=true; });'
                   ' g("hMade").hidden=false; g("hMadeHead").textContent=VPHostSignup.WORDS.inHead; g("hMadeWords").textContent=VPHostSignup.WORDS.inWords; return true; })()')
        size(r, sid, 390, 844)
        yi = r.json(sid, '''JSON.stringify((function(o,m){ var b=o.getBoundingClientRect(); return { open: b.width>0 && b.height>0, made: m.getBoundingClientRect().height>0, head: document.getElementById("hMadeHead").textContent }; })(document.getElementById("hOpen"), document.getElementById("hMade")))''')
        png(r, sid, 'host-signup-youre-in-390x844.png')
        ok('"You\u2019re in": the done screen shows and its hidden sign-in button is NOT painted (the page is signing the host in)', yi.get('made') is True and yi.get('open') is False and yi.get('head') == 'You\u2019re in', yi)
        ok('no script errors on /host-signup', r.ask(sid, 'JSON.stringify(window.__errs||[])') == '[]', r.ask(sid, 'JSON.stringify(window.__errs||[])'))
        r.close_tab(tid)
    finally:
        r.close()


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('host-signup-fits-phone-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    if SHOTS: os.makedirs(SHOTS, exist_ok=True)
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
