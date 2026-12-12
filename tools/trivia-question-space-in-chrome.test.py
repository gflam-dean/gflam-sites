#!/usr/bin/env python3
"""THE FINAL TRIVIA WALL, AS CHROME PAINTS IT: THE QUESTION ON THE RING'S CENTRE LINE (Dean, 5 Nov 2026).

Dean's final layout (reports/fb-cover-6nov/layout/LAYOUT-FINAL.css and FINAL-LAYOUT-*.png, INBOX items 22, 23):
the timer ring full size and moved up so the gap from the venueplay logo to the ring equals the gap from the
ring to the answers; the question, one, two or more lines, centred on the ring's centre line; the answers at
a fixed spot a normal gap under the ring; "Question N of 20" under the answers on the right; the countdown and
the reveal in identical positions.

This opens the REAL app/trivia/screen.html in its own sales-page demo (?demo=1&sting=0), served from this
checkout, on Chrome's virtual clock, at 1920x1080 and 1280x720, three times:

  ONE LINE    the demo's first question swapped for a short one by this test's server (?q1=short)
  TWO LINES   the demo as shipped (its first question runs to two lines on the wall)
  LONG        the library's longest question (188 characters, ?q1=long): three or more lines

and measures the painted text (a Range over the question's text node), the visible ring (the circle plus
half its stroke), the venueplay corner logo, the four answer cards and "Question N of 20", on the countdown
and on the reveal.

WIDE, SHORT WINDOWS (30 Nov 2026, Monday real night step 6): at 1512x682 and 1600x600 the demo's longest question
and Monday's three-line one are played to a later question, and the TRIVIA name must end above the question's
first line every time (/app/vp-tvgame.js alignTitles, kept clear of the fitted wall).

Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait) and never clears anybody else's.

    python3 tools/trivia-question-space-in-chrome.test.py      screenshots go to $VP_SHOTS if set

TV SAFE AREA RE-PIN (12 Nov 2026, Dean via main INBOX 321.2; tools/TV-SAFE-AREA-DECISION.md): on a TV the venue
logo or name, boards, words, QR and the venueplay mark sit inside a 5% safe box (54px top and bottom, 96px left
and right at 1920x1080, scaling with the window), and sizes are measured against the SAFE BOX (the .tv wall), not
the window. Photo slides and full-screen backgrounds stay full-bleed. This suite's layout pins were re-pinned to
the safe box that day (each one listed in ~/venue-enrich/reports/tv-safe-area-12nov/REPINS.md); every other check
is unchanged.
"""
import base64, http.server, importlib.util, io, json, os, sys, threading, time, urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
_spec = importlib.util.spec_from_file_location('verify_live', os.path.join(ROOT, 'tools', 'verify-live.py'))
VL = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(VL)
SITE = os.path.join(ROOT, 'venueplay')
SHOTS = os.environ.get('VP_SHOTS', '')

# The demo's first question, and the short one this test swaps in for it. The swap must find its line:
# a test whose fixture silently fails to apply would measure the two-line question twice and pass.
DEMO_Q1 = '{ text:"Which Australian city hosted the 2000 Summer Olympics?",'
SHORT_Q1 = '{ text:"Who wrote Hamlet?",'
LONG_Q1 = ('{ text:"In Irish legend, the giant Finn McCool is said to have created Lough Neagh, the largest lake in the '
           'British Isles, by scooping up earth to hurl at a rival. In which country is Lough Neagh?",')
MONDAY_Q1 = '{ text:"At what time does the New Year\'s Eve ball drop in New York\'s Times Square?",'   # Monday 30 Nov's real-night question

ran = bad = 0
def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:400]))
    if not cond: bad += 1


class Site(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, code, body, ctype):
        b = body.encode('utf-8') if isinstance(body, str) else body
        self.send_response(code); self.send_header('Content-Type', ctype); self.send_header('Content-Length', str(len(b)))
        self.send_header('Cache-Control', 'no-store'); self.end_headers(); self.wfile.write(b)
    def do_POST(self):
        n = int(self.headers.get('Content-Length') or 0); self.rfile.read(n)
        self.send(404, '{}', 'application/json')
    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if u.path.startswith('/__worker'):
            return self.send(404, '{}', 'application/json')
        if u.path == '/__fake/supabase.js':
            pre = 'window.__FAKE_DB={};window.__FAKE_SIGNED_IN=false;window.__FAKE_UID="x";\n'
            return self.send(200, pre + io.open(os.path.join(ROOT, 'tools/browser-rig/fake-supabase.js'), encoding='utf-8').read(), 'application/javascript')
        if u.path == '/__fixture/pic.svg':
            return self.send(200, PIC, 'image/svg+xml')
        if u.path == '/__fake/qrcode.js':
            return self.send(200, 'window.QRCode={toCanvas:function(c,t,o,cb){if(typeof o==="function")o(null);else if(cb)cb(null);}};', 'application/javascript')
        p = u.path
        if not os.path.splitext(p)[1]: p = p + '.html'
        f = os.path.normpath(os.path.join(SITE, p.lstrip('/')))
        if not f.startswith(SITE) or not os.path.isfile(f):
            return self.send(404, 'no', 'text/plain')
        ext = os.path.splitext(f)[1].lower()
        if ext in ('.html', '.js', '.css', '.json'):
            t = io.open(f, encoding='utf-8').read()
            t = t.replace('/app/vendor/supabase-js-2.118.0.min.js', '/__fake/supabase.js')
            t = t.replace('/app/vendor/qrcode-1.4.4.min.js', '/__fake/qrcode.js')
            t = t.replace('https://game.venueplay.com.au', '/__worker')
            q1 = urllib.parse.parse_qs(u.query or '').get('q1', [''])[0]
            if ext == '.html' and q1 in ('short', 'long', 'monday'):   # the demo's questions are in its shared clock (7 Nov 2026): ask for that with the same q1
                t = t.replace('/app/vp-demo-clock.js"', '/app/vp-demo-clock.js?q1=' + q1 + '"')
            if ext in ('.html', '.js') and q1 in ('short', 'long', 'monday'):
                SWAPPED[0] += t.count(DEMO_Q1)
                t = t.replace(DEMO_Q1, {'short': SHORT_Q1, 'long': LONG_Q1, 'monday': MONDAY_Q1}[q1])
            if ext == '.html' and 'pic=1' in (u.query or ''):
                PICS[0] += t.count(DEMO_MSG)
                t = t.replace(DEMO_MSG, PIC_MSG)
            return self.send(200, t, {'.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json'}[ext] + '; charset=utf-8')
        ct = {'.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2'}.get(ext, 'application/octet-stream')
        return self.send(200, open(f, 'rb').read(), ct)

SWAPPED = [0]
PICS = [0]
DEMO_MSG = 'options:q.options, secs:SECS,'
PIC_MSG = 'options:q.options, imageUrl:location.origin+"/__fixture/pic.svg", secs:SECS,'
PIC = ('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">'
       '<rect width="800" height="450" fill="#335577"/><circle cx="400" cy="225" r="150" fill="#FFD93D"/></svg>')
T0 = 1793500000000          # a fixed instant, never the real clock
FREEZE = r'''(function(){ var a=document.getAnimations?document.getAnimations():[];
  a.forEach(function(x){ try{ var t=x.effect&&x.effect.getComputedTiming(); if(t&&isFinite(t.endTime)) x.finish(); else { x.pause(); x.currentTime=0; } }catch(e){} });
  var s=document.createElement("style"); s.textContent="*,*::before,*::after{transition:none!important}"; document.head.appendChild(s); return a.length; })()'''

# THE NAME'S PLACE (review, 30 Nov 2026): where alignTitles puts it with no cap (the logos' line, the same sum as
# /app/vp-tvgame.js) and where it is; lift > 0 means the name was moved up off that line.
NAMEPLACE = r'''(function(lay,out){ var lb=lay.querySelector(".toplbl"); if(!lb) return;
    var cn=document.querySelector(".tv-corner"), mb=(window.VPVenueLogo&&VPVenueLogo.markBox)?VPVenueLogo.markBox(cn):null;
    if(!mb){ var mk=document.querySelector(".tv-corner svg"); mb=mk?mk.getBoundingClientRect():null; }
    if(!mb||!(mb.height>0)) return;
    out.nameTop=parseFloat(lb.style.top); out.lineTop=Math.round(mb.top+mb.height/2-lay.getBoundingClientRect().top-lb.offsetHeight/2);
    out.lift=out.lineTop-out.nameTop; out.tf=lay.style.transform||""; out.fitSelf=lay.hasAttribute("data-fit-self"); })(lay,out);'''
PROBE = r'''(function(){
  function R(e){ if(!e) return null; var b=e.getBoundingClientRect(); return [b.left,b.top,b.right,b.bottom]; }
  function on(id){ var l=document.getElementById(id); return l && !l.classList.contains("hidden") && getComputedStyle(l).display!=="none"; }
  var lay=[].filter.call(document.querySelectorAll(".layer"),function(l){ return on(l.id); })[0];
  var out={ layer: lay ? lay.id : null };
  if(!lay) return JSON.stringify(out);
  var q=lay.querySelector(".qtext"); out.box=R(q); out.text=q ? q.textContent : "";
  if(q){ var cs=getComputedStyle(q); out.fs=parseFloat(cs.fontSize); out.lh=parseFloat(cs.lineHeight); out.cls=q.className;
    /* The painted text: one rect per line box. Lines are told apart by their top edge. */
    var tops=[], ink=null;
    for(var n=q.firstChild;n;n=n.nextSibling){ if(n.nodeType!==3) continue;
      var r=document.createRange(); r.selectNodeContents(n);
      [].forEach.call(r.getClientRects(),function(c){ if(c.width<1) return;
        if(!tops.some(function(t){ return Math.abs(t-c.top)<2; })) tops.push(c.top);
        ink = ink ? [Math.min(ink[0],c.left),Math.min(ink[1],c.top),Math.max(ink[2],c.right),Math.max(ink[3],c.bottom)] : [c.left,c.top,c.right,c.bottom]; }); }
    out.lines=tops.length; out.ink=ink; }
  out.ring=R(lay.querySelector(".ringwrap svg")); out.pic=lay.classList.contains("pic");
  var im=lay.querySelector(".qimg"); out.img=(im && !im.classList.contains("hidden")) ? R(im) : null;
  /* The VISIBLE ring: the circle's geometry plus half its stroke, in screen pixels. */
  var c=lay.querySelector(".ringwrap .rbg"), sv=lay.querySelector(".ringwrap svg");
  if(c && sv && sv.getBoundingClientRect().width>0){ var cb=c.getBoundingClientRect(), k=sv.getBoundingClientRect().width/100, hs=parseFloat(getComputedStyle(c).strokeWidth)/2*k;
    out.ringVis=[cb.left-hs,cb.top-hs,cb.right+hs,cb.bottom+hs]; }
  var mk=document.querySelector(".tv-corner .vn svg, .tv-corner svg"); out.mark=mk ? R(mk) : null;
  var tl=lay.querySelector(".toplbl .tl-night"); out.head=R(tl);
  /*NAMEPLACE*/
  out.qround=R(lay.querySelector(".qround")); out.qroundText=(lay.querySelector(".qround")||{}).textContent||"";
  out.cards=[].map.call(lay.querySelectorAll(".answers .ans"),function(c){ return { r:R(c), cls:c.className }; });
  return JSON.stringify(out);
})()'''
PROBE = PROBE.replace('/*NAMEPLACE*/', NAMEPLACE)

# THE RAFFLE LOOK (review, 30 Nov 2026): the draw look's stage (tvStyle, data-fit-self) and its name, nothing else
RAFFLE_PROBE = r'''(function(){
  var lay=[].filter.call(document.querySelectorAll(".layer"),function(l){ return !l.classList.contains("hidden") && getComputedStyle(l).display!=="none"; })[0];
  var out={ layer: lay ? lay.id : null }; if(!lay) return JSON.stringify(out);
  var nm=lay.querySelector(".toplbl .tl-night"); if(nm){ var b=nm.getBoundingClientRect(); out.head=[b.left,b.top,b.right,b.bottom]; out.text=nm.textContent; }
  /*NAMEPLACE*/
  return JSON.stringify(out);
})()'''.replace('/*NAMEPLACE*/', NAMEPLACE)


def load(B, base, path, w, h, states, tag, probe=None):
    tid = B.call('Target.createTarget', {'url': 'about:blank', 'newWindow': True})['targetId']
    sid = B.call('Target.attachToTarget', {'targetId': tid, 'flatten': True})['sessionId']
    out = {}
    try:
        B.call('Page.enable', {}, session=sid)
        B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 1, 'mobile': False}, session=sid)
        B.call('Emulation.setVirtualTimePolicy', {'policy': 'pause', 'initialVirtualTime': T0 / 1000.0}, session=sid)
        B.call('Page.navigate', {'url': base + path}, session=sid)
        at = 0
        for name, ms in states:
            B.call('Emulation.setVirtualTimePolicy', {'policy': 'pauseIfNetworkFetchesPending', 'budget': ms - at}, session=sid)
            end = time.time() + 120
            while time.time() < end:
                r = B.evaluate(sid, 'Date.now()', 10)
                v = r and r.get('result', {}).get('value')
                if v and v >= T0 + ms - 5: break
                time.sleep(0.2)
            at = ms
            B.evaluate(sid, FREEZE, 20); time.sleep(0.5)
            r = B.evaluate(sid, probe or PROBE, 30)
            out[name] = json.loads(r['result']['value']) if r and r.get('result', {}).get('value') else {}
            if SHOTS:
                png = base64.b64decode(B.call('Page.captureScreenshot', {'format': 'png'}, session=sid)['data'])
                open(os.path.join(SHOTS, 'question-space-%s-%dx%d-%s.png' % (tag, w, h, name)), 'wb').write(png)
    finally:
        B.close_tab(tid)
    return out


def same(a, b, tol=1.0):
    return bool(a and b) and all(abs(a[i] - b[i]) <= tol for i in range(4))


def wall(B, base, w, h):
    print('\nTHE TRIVIA QUESTION at %dx%d' % (w, h))
    tag = '%dx%d' % (w, h)
    states = [('question', 4000), ('reveal', 11800)]
    n0 = SWAPPED[0]
    one = load(B, base, '/app/trivia/screen.html?demo=1&sting=0&q1=short', w, h, states, 'one-line')
    lng = load(B, base, '/app/trivia/screen.html?demo=1&sting=0&q1=long', w, h, states, 'long')
    ok(tag + ': the short and the long question were swapped into the demo (the fixtures applied)', SWAPPED[0] >= n0 + 2, SWAPPED[0] - n0)
    two = load(B, base, '/app/trivia/screen.html?demo=1&sting=0', w, h, states, 'two-line')
    runs = (('one line', one), ('two lines', two), ('long', lng))
    ok(tag + ': every demo is on the question, then the reveal',
       all((r.get('question', {}).get('layer'), r.get('reveal', {}).get('layer')) == ('tvQ', 'tvReveal') for _, r in runs),
       [(n, r.get('question', {}).get('layer'), r.get('reveal', {}).get('layer')) for n, r in runs])
    oq, tq, lq = one.get('question', {}), two.get('question', {}), lng.get('question', {})
    ok(tag + ': the short question paints on ONE line', oq.get('lines') == 1 and oq.get('text') == 'Who wrote Hamlet?', [oq.get('lines'), oq.get('text')])
    ok(tag + ': the demo question paints on TWO lines', tq.get('lines') == 2, tq.get('lines'))
    ok(tag + ': the library\'s longest question paints on THREE or more lines', (lq.get('lines') or 0) >= 3, lq.get('lines'))
    # TV SAFE AREA RE-PIN (12 Nov 2026): every "% of the width" here is of the SAFE BOX's width (the wall, 90% of the window),
    # and a place down the screen is from the safe box's top (5% down); they were of the window
    SW, SY = 0.9 * w, 0.05 * h
    ok(tag + ': the short questions are at the short-question size (3.96% of the width)', abs((tq.get('fs') or 0) - 0.0396 * SW) <= 0.6 and oq.get('fs') == tq.get('fs'), [oq.get('fs'), tq.get('fs')])

    RV, MK, HD = tq.get('ringVis'), tq.get('mark'), tq.get('head')
    cards = tq.get('cards') or []
    ok(tag + ': the ring is full size (14.58% of the width)', bool(tq.get('ring')) and abs((tq['ring'][2] - tq['ring'][0]) - 0.1458 * SW) <= 1.5, tq.get('ring'))
    top_gap = (RV[1] - MK[3]) if (RV and MK) else None
    low_gap = (min(c['r'][1] for c in cards) - RV[3]) if (RV and cards) else None
    ok(tag + ': the gap from the venueplay logo to the ring equals the gap from the ring to the answers (within 3px)',
       top_gap is not None and low_gap is not None and abs(top_gap - low_gap) <= 3 and top_gap > 0, [top_gap, low_gap, MK, RV])
    ring_mid = ((RV[1] + RV[3]) / 2) if RV else None
    for lbl, q in (('one line', oq), ('two lines', tq), ('long', lq)):
        I = q.get('ink')
        ok('%s, %s: the question is centred on the ring\'s centre line (within 2px)' % (tag, lbl),
           bool(I) and ring_mid is not None and abs((I[1] + I[3]) / 2 - ring_mid) <= 2, [I, ring_mid])
        ok('%s, %s: and clear of the TRIVIA line above and the answers below' % (tag, lbl),
           bool(I and HD and q.get('cards')) and I[1] > HD[3] and I[3] < min(c['r'][1] for c in q['cards']), [I, HD, (q.get('cards') or [{}])[0].get('r')])
    for lbl, r in runs:
        q, rv = r.get('question', {}), r.get('reveal', {})
        ok('%s, %s: the question box is in the same place on the countdown and the reveal' % (tag, lbl), same(q.get('box'), rv.get('box')), [q.get('box'), rv.get('box')])
        ok('%s, %s: and so is the painted text, the same size (no flick)' % (tag, lbl),
           same(q.get('ink'), rv.get('ink')) and q.get('fs') == rv.get('fs') and q.get('lines') == rv.get('lines'), [q.get('ink'), rv.get('ink'), q.get('fs'), rv.get('fs')])
        qc, rc = q.get('cards') or [], rv.get('cards') or []
        still = len(qc) == 4 and len(rc) == 4
        for i in range(min(len(qc), len(rc))):
            a, b = qc[i]['r'], rc[i]['r']
            if 'correct' in rc[i]['cls']:   # the right card lifts about its own middle
                still = still and abs((a[0] + a[2]) - (b[0] + b[2])) <= 2 and abs((a[1] + a[3]) - (b[1] + b[3])) <= 2
            else:
                still = still and same(a, b)
        ok('%s, %s: the answers do not move between the countdown and the reveal' % (tag, lbl), still, [[c['r'] for c in qc], [c['r'] for c in rc]])
        QR, RQ = q.get('qround'), rv.get('qround')
        ok('%s, %s: "Question N of 20" is under the answers, on the right, the same on the reveal' % (tag, lbl),
           bool(QR and qc) and QR[1] >= max(c['r'][3] for c in qc) and abs(QR[2] - max(c['r'][2] for c in qc)) <= 2 and QR[3] <= h and same(QR, RQ)
           and 'Question 8 of 10' in (q.get('qroundText') or ''), [QR, RQ, q.get('qroundText')])
    oc, tc, lc = oq.get('cards') or [], tq.get('cards') or [], lq.get('cards') or []
    ok(tag + ': the answers sit at the same fixed spot for every question length',
       len(oc) == len(tc) == len(lc) == 4 and all(same(oc[i]['r'], tc[i]['r']) and same(lc[i]['r'], tc[i]['r']) for i in range(4)),
       [[c['r'] for c in oc], [c['r'] for c in tc], [c['r'] for c in lc]])
    ok(tag + ': the answers start at 24.11% of the width (463px at 1920)', bool(tc) and abs(min(c['r'][1] for c in tc) - SY - 0.2411 * SW) <= 1.5, tc and tc[0]['r'])

    # A PICTURE QUESTION (fault found 5 Nov 2026, INBOX 43): "Question N of 20" sat behind the picture round's ring.
    pz = load(B, base, '/app/trivia/screen.html?demo=1&sting=0&pic=1', w, h, states, 'picture')
    pq, pr = pz.get('question', {}), pz.get('reveal', {})
    ok(tag + ': a picture question: the demo carried a picture (the fixture applied)', PICS[0] > 0 and pq.get('pic') is True and bool(pq.get('img')), [PICS[0], pq.get('pic'), pq.get('img')])
    QR, RG, IM = pq.get('qround'), pq.get('ring'), pq.get('img')
    ok(tag + ': on a picture question "Question N of 20" sits UNDER the ring, not behind it', bool(QR and RG) and QR[1] >= RG[3], [QR, RG])
    ok(tag + ': and clear of the picture, the same on the reveal', bool(QR and IM) and (QR[0] >= IM[2] or QR[3] <= IM[1]) and same(QR, pr.get('qround')), [QR, IM, pr.get('qround')])

def wide(B, base, w, h):
    """A WINDOW WIDER THAN 16:9 (Monday real night, 30 Nov 2026, step 6: at 1512x682 "TRIVIA" sat on the question's
    first line). /app/vp-fit.js lifts and shrinks the wall to fit, while the game's name goes on the corner logos'
    line, which is placed on the window. The name's painted box must end above the question's painted first line on
    the countdown, the reveal and the next questions, for the longest question and Monday's three-line one."""
    print('\nA WIDE, SHORT WINDOW at %dx%d' % (w, h))
    tag = '%dx%d' % (w, h)
    states = [('question', 4000), ('reveal', 11800), ('next', 15000), ('later', 60000)]
    n0 = SWAPPED[0]
    for q in ('long', 'monday'):
        r = load(B, base, '/app/trivia/screen.html?demo=1&sting=0&q1=' + q, w, h, states, 'wide-' + q)
        seen = [(n, r.get(n, {}).get('layer')) for n, _ in states]
        ok('%s, %s question: every moment is a question or a reveal with the name and the text painted' % (tag, q),
           all(r.get(n, {}).get('layer') in ('tvQ', 'tvReveal') and r.get(n, {}).get('ink') and r.get(n, {}).get('head') for n, _ in states), seen)
        for n, _ in states:
            I, HD = r.get(n, {}).get('ink'), r.get(n, {}).get('head')
            ok('%s, %s question, %s: the game name ends above the question\'s first line' % (tag, q, n),
               bool(I and HD) and HD[3] <= I[1], [HD, I])
            # AN UPPER BOUND (review, 30 Nov 2026: a cap that threw the name to the top stayed green). Measured: the name sits
            # 15-17px above the logos' line on question and reveal screens at 1512x682, 0-8px at 1600x600; 25px is the most.
            x = r.get(n, {})
            ok('%s, %s question, %s: and stays near the logos\' line (lifted 0 to 25px, never thrown higher)' % (tag, q, n),
               x.get('lift') is not None and 0 <= x['lift'] <= 25, [x.get('nameTop'), x.get('lineTop'), x.get('lift'), x.get('tf')])
    ok(tag + ': the long and the Monday question were swapped into the demo (the fixtures applied)', SWAPPED[0] >= n0 + 2, SWAPPED[0] - n0)


def raffle_look(B, base, w, h):
    """THE RAFFLE LOOK ON A 16:9 TV (review, 30 Nov 2026: the first cut of the wide-window fix lifted RAFFLE off the corner
    logos' line by 15px at 1920x1080 and 10px at 1366x768 and 1280x720, on every venue TV, and no suite saw it). The draw
    look's stage (tvStyle) fits itself (data-fit-self), so its name must sit exactly where alignTitles puts it with no cap:
    on the logos' line, zero shift, at every moment the look is up."""
    print('\nTHE RAFFLE LOOK at %dx%d' % (w, h))
    tag = '%dx%d' % (w, h)
    states = [('drawing', 4000), ('rolling', 12000), ('picked', 20000), ('next prize', 30000), ('last prize', 100000)]
    r = load(B, base, '/app/raffle/screen.html?demo=1&sting=0', w, h, states, 'raffle-look', probe=RAFFLE_PROBE)
    looks = [n for n, _ in states if r.get(n, {}).get('layer') == 'tvStyle']
    ok(tag + ': the raffle demo shows its draw look (tvStyle) with the name painted at 4 or more of 5 moments',
       len(looks) >= 4 and all(r[n].get('head') and r[n].get('lineTop') is not None for n in looks), [(n, r.get(n, {}).get('layer')) for n, _ in states])
    for n in looks:
        x = r[n]
        ok('%s, raffle look, %s: the name stays on the logos\' line (zero shift)' % (tag, n), x.get('lift') == 0, [x.get('nameTop'), x.get('lineTop'), x.get('tf'), x.get('fitSelf')])


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('trivia-question-space-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    run()


def run():
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Site)
    srv.socket.listen(128)   # a page asks for a dozen files at once; the default backlog of 5 drops some
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = 'http://127.0.0.1:%d' % srv.server_address[1]
    B = VL.Browser()
    try:
        wall(B, base, 1920, 1080)
        wall(B, base, 1280, 720)
        wide(B, base, 1512, 682)
        wide(B, base, 1600, 600)
        raffle_look(B, base, 1920, 1080)
        raffle_look(B, base, 1366, 768)
        raffle_look(B, base, 1280, 720)
    finally:
        B.close(); srv.shutdown()
    print('')
    print(('%d FAILED, %d run' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
