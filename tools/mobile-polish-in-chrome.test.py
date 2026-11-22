#!/usr/bin/env python3
"""MOBILE WEBSITE POLISH, AS AN iPHONE PAINTS IT (Dean, 22 Nov 2026, Safari at about 390 wide on venueplay.com.au).

Three things Dean saw, each only visible when a browser lays the page out. Opens the REAL pages (this checkout, no network)
at 320, 375, 390 and 430 wide, mobile emulation:

  1. THE DEMO PHONE IS A REAL PHONE'S SHAPE. Training page, the see-a-night player phone (live screen in its frame) and the home
     page's hero phone: the outer frame is about 9:19.5 (not wide and squat), the bezel is thin (8px or less on the 270px ones) and
     the SAME on all four sides, and the screen's corner is concentric with the frame's (no fat rounded rim).
  2. ONE LAYOUT FOR VENUE + POSTCODE. On the contact form (home and the offer page) and the start form (offer page) on a phone
     the venue name and the postcode sit on ONE row, venue wide and postcode short, venue first, every other box full width,
     the same pair the monthly email form uses. The boxes keep their ids and names.
  3. THE BOTTOM OF THE PAGE IS THE PAGE'S DARK, NOT PINK. theme-color meta is the dark on every dark public page; html and body
     are dark; a dark strip is fixed along the very bottom edge; the pink bar floats above it (not touching the edge); and the
     bar is not over a form box while one has focus.

Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait) and never clears anybody else's.

    python3 tools/mobile-polish-in-chrome.test.py
"""
import base64, http.server, importlib.util, json, os, re, sys, threading, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
_spec = importlib.util.spec_from_file_location('nl', os.path.join(ROOT, 'tools', 'trivia-newlook-in-chrome.test.py'))
NL = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(NL)   # its Site (this checkout, no network) and Chrome driver
VL = NL.VL   # drives a real Chrome, so gatelib.uses_chrome counts this suite
SHOTS = os.environ.get('VP_SHOTS', '')
WIDTHS = ((320, 640), (375, 812), (390, 844), (430, 932))

ran = bad = 0
def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:500]))
    if not cond: bad += 1


def open_page(B, base, url, w, h):
    tid = B.call('Target.createTarget', {'url': 'about:blank', 'newWindow': True})['targetId']
    sid = B.call('Target.attachToTarget', {'targetId': tid, 'flatten': True})['sessionId']
    B.call('Page.enable', {}, session=sid)
    B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 2, 'mobile': True}, session=sid)
    B.call('Page.navigate', {'url': base + url}, session=sid); time.sleep(2.5)
    return tid, sid


def js(B, sid, expr, wait=30):
    r = B.evaluate(sid, expr, wait)
    try: return json.loads(r['result']['value'])
    except Exception: return {}


def shot(B, sid, name):
    if SHOTS:
        open(os.path.join(SHOTS, name + '.png'), 'wb').write(base64.b64decode(B.call('Page.captureScreenshot', {'format': 'png'}, session=sid)['data']))


# ---- 1. the phone frames: [frame selector, screen selector] ----
SHAPE = r'''(function(F,S){ var f=document.querySelector(F), s=document.querySelector(S); if(!f||!s) return "{}";
  f.scrollIntoView({block:"center"});
  var a=f.getBoundingClientRect(), b=s.getBoundingClientRect(), cs=getComputedStyle(f), ss=getComputedStyle(s);
  var rad=parseFloat(cs.borderTopLeftRadius)||0; if(/%/.test(cs.borderTopLeftRadius)) rad=a.width*rad/100;
  var srad=parseFloat(ss.borderTopLeftRadius)||0; var cp=getComputedStyle(s.parentNode).clipPath; var m=/round\s+([\d.]+)px/.exec(cp||""); if(m) srad=Math.max(srad,parseFloat(m[1]));
  return JSON.stringify({w:a.width,h:a.height,l:b.left-a.left,r:a.right-b.right,t:b.top-a.top,bt:a.bottom-b.bottom,rad:rad,srad:srad}); })'''
PHONES = (('/training.html', '.bezel.phone', '.bezel.phone .screen', 'the training page phone', 'document.getElementById("stage").classList.remove("two")'),
          ('/see-a-night.html', '.vp-live-phone', '.vp-live-phone .vp-livebox', 'the see-a-night player phone',
           'document.querySelector(\'.vp-hotspot[data-view="player"]\').click()'),
          ('/index.html', '.h2-phonebox', '.h2-phonebox iframe', 'the home page hero phone', None),
          ('/nsw.html', '.h2-phonebox', '.h2-phonebox iframe', 'the offer page hero phone', None))


def check_phone(B, base, url, fs, ss, nm, pre, w, h):
    tid, sid = open_page(B, base, url, w, h)
    try:
        if pre: B.evaluate(sid, pre, 10); time.sleep(1.5)
        r = js(B, sid, '(%s)(%s,%s)' % (SHAPE, json.dumps(fs), json.dumps(ss)))
        tag = '%s at %d wide' % (nm, w)
        if not r: ok('%s: found' % tag, False, r); return
        if not r.get('h'): ok('%s: is on screen' % tag, False, r); return
        ratio = r['w'] / r['h']
        ok('%s: the frame is a real phone shape, about 9:19.5 (%.3f)' % (tag, ratio), 0.445 <= ratio <= 0.485, r)
        gaps = [r['l'], r['r'], r['t'], r['bt']]
        if r['w'] <= 150: return   # the hero phone is 60 to 100px wide inside a scaled demo: its shape is all that is checked
        thick = 8 if r['w'] > 150 else 4
        ok('%s: the bezel is thin (at most %dpx) and the same on all four sides' % (tag, thick), max(gaps) <= thick and max(gaps) - min(gaps) <= 1.5, gaps)
        if r['w'] > 150:
            ok('%s: the screen corner is concentric with the frame corner, no fat rim' % tag, r['srad'] >= r['rad'] - max(gaps) - 5 and r['rad'] <= 0.16 * r['w'] and r['rad'] >= 0.07 * r['w'], r)
        if (w, url) == (390, '/see-a-night.html') or (w, url) == (390, '/training.html'):
            shot(B, sid, 'after-%s-%d' % (url.strip('/').replace('.html', ''), w))
    finally:
        B.close_tab(tid)


# ---- 2. venue + postcode ----
PAIR = r'''(function(V,P){ var v=document.getElementById(V), p=document.getElementById(P); if(!v||!p) return "{}";
  var a=v.getBoundingClientRect(), b=p.getBoundingClientRect(), form=v.closest(".form-grid"), fw=form.getBoundingClientRect().width, others=[];
  Array.prototype.forEach.call(form.children, function(c){ if(c.contains(v)||c.contains(p)||c.hidden||c.offsetParent===null) return; others.push(Math.round(c.getBoundingClientRect().width)); });
  var lv=document.querySelector('label[for="'+V+'"]'), lp=document.querySelector('label[for="'+P+'"]');
  return JSON.stringify({vt:a.top,pt:b.top,vl:a.left,pl:b.left,vw:a.width,pw:b.width,vr:a.right,pr:b.right,fw:fw,others:others,vn:v.name||"",pn:p.name||"",
    lt:lv&&lp?Math.abs(lv.getBoundingClientRect().top-lp.getBoundingClientRect().top):null,vlab:lv?getComputedStyle(lv).fontSize+getComputedStyle(lv).fontWeight:"",plab:lp?getComputedStyle(lp).fontSize+getComputedStyle(lp).fontWeight:""}); })'''
FORMS = (('/index.html', 'ct-venue', 'ct-postcode', 'the home contact form'),
         ('/nsw.html', 'ct-venue', 'ct-postcode', 'the offer page contact form'),
         ('/nsw.html', 'st-venue', 'st-postcode', 'the offer page start form'))


def check_forms(B, base, w, h):
    for url, v, p, nm in FORMS:
        tid, sid = open_page(B, base, url, w, h)
        try:
            r = js(B, sid, '(%s)(%s,%s)' % (PAIR, json.dumps(v), json.dumps(p)))
            tag = '%s at %d wide' % (nm, w)
            if not r: ok('%s: found' % tag, False, r); continue
            ok('%s: venue and postcode are on ONE row, venue first' % tag, abs(r['vt'] - r['pt']) <= 2 and r['vr'] <= r['pl'] + 1, r)
            ok('%s: the venue box is wide (at least 100px) and the postcode short (under 150px), both inside the card' % tag, r['vw'] >= 100 and r['pw'] < 150 and r['pr'] <= r['pl'] + r['pw'] + 1 and r['pr'] - r['vl'] <= r['fw'] + 1, r)
            ok('%s: every other box is full width' % tag, all(abs(o - r['fw']) <= 2 for o in r['others']), r['others'])
            ok('%s: both labels are on one line with the same style' % tag, r['lt'] is not None and r['lt'] <= 2 and r['vlab'] == r['plab'], r)
            ok('%s: the submitted names are unchanged' % tag, r['pn'] in ('postal-code', '') and r['vn'] in ('organization', ''), r)
            if v == 'st-venue':   # a picked venue with a known postcode (vp-start.js find your venue): postcode hidden, venue box .full
                q = js(B, sid, '(function(){var f=document.getElementById("st-venue").closest(".field"),p=document.getElementById("st-postcode").closest(".field");'
                               'f.classList.add("full");p.hidden=true;var g=f.closest(".form-grid").getBoundingClientRect().width,w=f.getBoundingClientRect().width;'
                               'f.classList.remove("full");p.hidden=false;return JSON.stringify({g:g,w:w});})()')
                ok('%s: when the postcode is folded away the venue box marked .full takes the whole row' % tag, q and abs(q['w'] - q['g']) <= 2, q)
            if w == 390 and v == 'ct-venue':
                js(B, sid, 'document.getElementById("%s").scrollIntoView({block:"center"}),"{}"' % v)
                shot(B, sid, 'after-form-%s-%d' % (url.strip('/').replace('.html', ''), w))
        finally:
            B.close_tab(tid)


# ---- 3. the toolbar area and the sticky bar ----
BAR = r'''(async function(){ var b0=document.getElementById("vpFloatCta"); for(var y=700;y<document.documentElement.scrollHeight-innerHeight && !b0.classList.contains("show");y+=250){ window.scrollTo(0,y); await new Promise(function(r){setTimeout(r,200)}); }
  return new Promise(function(res){ setTimeout(function(){
  var bar=document.getElementById("vpFloatCta"), r=bar.getBoundingClientRect(), cs=getComputedStyle(bar), st=getComputedStyle(document.body,"::after");
  var meta=document.querySelector('meta[name="theme-color"]');
  res(JSON.stringify({H:innerHeight, top:r.top, bottom:r.bottom, op:parseFloat(cs.opacity), theme:meta&&meta.content,
    html:getComputedStyle(document.documentElement).backgroundColor, body:getComputedStyle(document.body).backgroundColor,
    pos:st.position, sb:st.bottom, sh:parseFloat(st.height), sbg:st.backgroundColor, sl:st.left, sr:st.right, show:bar.classList.contains("show"),
    safe:/env\(safe-area-inset-bottom/.test(Array.prototype.map.call(document.styleSheets,function(s){try{return Array.prototype.map.call(s.cssRules,function(x){return x.cssText}).join("")}catch(e){return ""}}).join(""))})); }, 700); }); })()'''
FOCUS = r'''(function(id){ var el=document.getElementById(id); if(!el) return "{}"; el.scrollIntoView({block:"center"}); el.focus();
  return new Promise(function(res){ setTimeout(function(){ var bar=document.getElementById("vpFloatCta"), br=bar.getBoundingClientRect(), er=el.getBoundingClientRect(), cs=getComputedStyle(bar);
    var over = !(br.right<=er.left||br.left>=er.right||br.bottom<=er.top||br.top>=er.bottom);
    res(JSON.stringify({focused:document.activeElement===el, op:parseFloat(cs.opacity), pe:cs.pointerEvents, over:over, el:[er.top,er.bottom], bar:[br.top,br.bottom]})); }, 600); }); })'''
DARK = ('rgb(10, 10, 11)',)
PAGES = ('index', 'nsw', 'help', 'privacy', 'terms', 'quick', 'see-a-night', 'training', 'add-card', 'c', 'go-venue', 's', 'play', 'look')


def check_bar(B, base, w, h):
    for url, nm, inputs in (('/index.html', 'the home page', ('ct-name', 'ct-message', 'vp-name', 'vp-email')),
                            ('/nsw.html', 'the offer page', ('st-venue', 'st-email', 'ct-name', 'ct-message', 'vp-name'))):
        tid, sid = open_page(B, base, url, w, h)
        try:
            res = B.evaluate(sid, BAR, 30, await_promise=True)
            try: r = json.loads(res['result']['value'])
            except Exception: r = {}; print('   (no value) ' + str(res)[:400])
            tag = '%s at %d wide' % (nm, w)
            ok('%s: the browser toolbar colour (theme-color) is the page dark' % tag, (r.get('theme') or '').upper() == '#0A0A0B', r.get('theme'))
            ok('%s: html and body are the page dark, not pink' % tag, r.get('html') in DARK and r.get('body') in DARK, [r.get('html'), r.get('body')])
            ok('%s: a dark strip is fixed along the very bottom edge' % tag,
               r.get('pos') == 'fixed' and r.get('sb') == '0px' and r.get('sbg') in DARK and r.get('sh', 0) >= 4 and r.get('sl') == '0px' and r.get('sr') == '0px', r)
            ok('%s: the pink bar is showing, floats above the edge (not touching it) and respects the safe area' % tag,
               r.get('show') and r['op'] == 1 and r['H'] - r['bottom'] >= r['sh'] + 4 and r.get('safe'), r)
            if w == 390: shot(B, sid, 'after-bar-%s-%d' % (url.strip('/').replace('.html', ''), w))
            # the bar is showing (scrolled down, no form on screen): a box right where it sits must make it go while the box has focus
            B.evaluate(sid, 'var q=document.createElement("input");q.id="mp-probe";q.type="text";q.style.cssText="position:fixed;left:30px;right:30px;bottom:14px;height:52px;z-index:70;font-size:16px";document.body.appendChild(q);true', 10)
            time.sleep(0.8)
            for i in ('mp-probe',) + tuple(inputs):
                res = B.evaluate(sid, '(%s)(%s)' % (FOCUS, json.dumps(i)), 30, await_promise=True)
                f = json.loads(res['result']['value'] or '{}')
                if not f: continue
                if i == 'mp-probe': f['over'] = f['over'] or f['bar'][1] > f['el'][0] and f['bar'][0] < f['el'][1]
                ok('%s: the bar is gone (or not over it) while "%s" has focus' % (tag, i), f['focused'] and (f['op'] == 0 or not f['over']) and (f['op'] != 0 or f['pe'] == 'none'), f)
                if w == 390 and i in ('ct-message', 'st-email'): shot(B, sid, 'after-typing-%s-%s' % (url.strip('/').replace('.html', ''), i))
        finally:
            B.close_tab(tid)


def check_meta():
    here = os.path.join(ROOT, 'venueplay')
    for p in ('index', 'nsw'):   # a Safari without :has() drops a whole selector list it cannot read: the JS class rule must stand alone
        t = re.sub(r'/\*.*?\*/', '', open(os.path.join(here, p + '.html'), encoding='utf-8').read(), flags=re.S)
        ok('%s.html: the "bar hides while typing" JS-class rule is its own rule, not in a list with :has(), so old Safari keeps it' % p,
           re.search(r'(?m)^html\.vp-typing \.vp-float-cta\{opacity:0;', t) is not None and not re.search(r'vp-typing[^{}]*:has\(|:has\([^{}]*\)[^{}]*,\s*html\.vp-typing', t))
    for p in PAGES:
        t = open(os.path.join(here, p + '.html'), encoding='utf-8').read()
        m = re.search(r'<meta name="theme-color" content="([^"]+)"', t)
        ok('%s.html: theme-color meta is the dark #0A0A0B' % p, bool(m) and m.group(1).upper() == '#0A0A0B', m and m.group(1))


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('mobile-polish-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), NL.Site); srv.socket.listen(128)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = 'http://127.0.0.1:%d' % srv.server_address[1]
    B = VL.Browser()
    try:
        check_meta()
        for (w, h) in WIDTHS:
            print('\nPHONE SHAPES at %dx%d' % (w, h))
            for url, fs, ss, nm, pre in PHONES: check_phone(B, base, url, fs, ss, nm, pre, w, h)
            print('\nVENUE + POSTCODE at %dx%d' % (w, h)); check_forms(B, base, w, h)
            print('\nTOOLBAR AND STICKY BAR at %dx%d' % (w, h)); check_bar(B, base, w, h)
    finally:
        B.close(); srv.shutdown()
    print('')
    print(('%d FAILED, %d run' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
