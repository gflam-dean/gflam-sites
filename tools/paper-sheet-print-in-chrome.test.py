#!/usr/bin/env python3
"""THE PRINTED PAPER TRIVIA SHEET IS THE GEOMETRY THE PHONE READS (INBOX 276 F, 371; 13 Nov 2026).

The sheet is drawn from ONE set of numbers (venueplay/app/vp-papersheet.js), and the phone's reader (vp-sheetread.js) finds each
box by those same numbers. If the printed page and the numbers ever part, every photo reads the wrong place. So this prints the
REAL sheet the way the console does (VPPrint.triviaSheets, the real QR library) in Chrome and:

  1. MEASURES it: every one of the 160 answer boxes, the four corner squares and the QR sit within 0.15 mm of vp-papersheet.js;
     the page is A4 (210 x 297 mm).
  2. READS the QR drawn on the page (jsQR, the reader's own decoder): it is the sheet's code.
  3. Dean's design words: "Trivia hosted by Sam", NO venue name and NO date (reusable), "Colour in one box per question", "Two
     boxes coloured = no point", the logo FILES (never typed), no em dash, nothing says "bingo"; with no host, the venue's own name.
  4. PHOTOGRAPHS it: the rendered page at 6 px a mm goes through the drawn-camera rig (tools/paper-sheet-sim.js: turned, tilted,
     bowed, any way up) with a team's colouring, and the REAL reader reads all 10 photos right (every code, every box).

Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait) and never clears anybody else's.

    VP_SHOTS=/some/dir python3 tools/paper-sheet-print-in-chrome.test.py
"""
import base64, io, json, os, re, subprocess, sys, tempfile, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
SHOTS = os.environ.get('VP_SHOTS', '')
JSC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'jsc_sandbox.py')   # jsc under sandbox-exec: no file writes, no network (tools/jsc_sandbox.py, 5 Dec 2026)
if not os.path.exists(JSC):
    JSC = 'jsc'
ran = bad = 0
CODE = 'HTTPS://VENUEPLAY.COM.AU/C/TS7SF007TXQPNMPGA'   # T = rounds 1 to 4, design 3 (INBOX 384), colour in the small squares
SCALE = 6 * 25.4 / 96.0      # CSS px to 6 device px a mm


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:400]))
    sys.stdout.flush()
    if not cond: bad += 1


PRINT = r'''(function(host, venue, code){
  var f=document.createElement("iframe"); f.id="pf"; f.style.cssText="position:fixed;left:0;top:0;width:210mm;height:297mm;border:0;background:#fff"; document.body.appendChild(f);
  var w=f.contentWindow; w.print=function(){};
  var s=document.createElement("script"); s.src="/app/vendor/jsQR-1.4.0.min.js"; document.head.appendChild(s);
  window.__printed = VPPrint.triviaSheets(w, [{no:7, layout:"A", code:code}], {host:host, venue:venue});
  setTimeout(function(){ try{ var b=w.document.querySelector(".bar"); if(b) b.style.display="none"; }catch(e){} }, 50);
  return true; })(%s, %s, %s)'''

MEASURE = r'''(function(){
  var f=document.getElementById("pf"), d=f.contentDocument, S=VPPaperSheet; if(!d||!d.querySelector(".pts")) return null;
  var pg=d.querySelector(".pts").getBoundingClientRect(), mm=pg.width/210;
  function at(e){ var r=e.getBoundingClientRect(); return {x:(r.left-pg.left)/mm, y:(r.top-pg.top)/mm, w:r.width/mm, h:r.height/mm}; }
  var bx=[].slice.call(d.querySelectorAll(".pts .bx")).map(at), want=[]; S.roundsOn("A").forEach(function(r){ want=want.concat(S.boxes("A", r, "fill", 3)); });
  var worst=0, miss=0;
  want.forEach(function(b){ var best=1e9; bx.forEach(function(g){ var e=Math.max(Math.abs(g.x-b.x),Math.abs(g.y-b.y),Math.abs(g.w-b.w),Math.abs(g.h-b.h)); if(e<best) best=e; }); if(best>worst) worst=best; if(best>0.15) miss++; });
  var fw=0; S.FIDS.forEach(function(F){ var e=d.querySelector('.fid[data-fid="'+F.k+'"]'); var a=e?at(e):{x:-99,y:-99,w:0,h:0}; fw=Math.max(fw,Math.abs(a.x-F.x),Math.abs(a.y-F.y),Math.abs(a.w-S.FID),Math.abs(a.h-S.FID)); });
  var q=at(d.querySelector(".pts .qr")), qw=Math.max(Math.abs(q.x-S.HEAD.qr.x),Math.abs(q.y-S.HEAD.qr.y),Math.abs(q.w-S.HEAD.qr.s));
  var qrDec=null;
  try{ var svg=d.querySelector(".pts .qr svg"), c=document.createElement("canvas"); c.width=c.height=420; var x=c.getContext("2d"); x.fillStyle="#fff"; x.fillRect(0,0,420,420);
    var img=new Image(); img.src="data:image/svg+xml;base64,"+btoa(new XMLSerializer().serializeToString(svg)); window.__qrimg=img; }catch(e){}
  return {pageW:pg.width/mm, pageH:pg.height/mm, boxes:bx.length, want:want.length, worst:Math.round(worst*1000)/1000, miss:miss, fid:Math.round(fw*1000)/1000, qr:Math.round(qw*1000)/1000,
    text:d.querySelector(".pts").innerText.replace(/\s+/g," "), head:(d.querySelector(".pts .vpp-head")||{innerText:""}).innerText.replace(/\s+/g," "),
    rule:(function(){ var e=d.querySelector(".pts .rule3"); if(!e) return null; var i=e.firstElementChild, a=e.getBoundingClientRect(), b=i.getBoundingClientRect(); return {box:a.height/mm, text:b.height/mm, over:e.scrollHeight>e.clientHeight+1, top:(b.top-a.top)/mm, bottom:(a.bottom-b.bottom)/mm}; })(),
    logobox:!!d.querySelector(".pts .vpp-logobox"), digits:[].slice.call(d.querySelectorAll(".pts .bx")).slice(0,8).map(function(e){ return e.textContent+"/"+getComputedStyle(e).color; }),
    pink:[].slice.call(d.querySelectorAll(".pts *")).filter(function(e){ var c=getComputedStyle(e); return /255, 31, 142/.test(c.color+c.backgroundColor+c.borderTopColor); }).map(function(e){ return e.className; }),
    bands:[].slice.call(d.querySelectorAll(".pts .band")).map(function(e){ return getComputedStyle(e).backgroundColor; }).filter(function(v,i,a){ return a.indexOf(v)===i; }), imgs:[].slice.call(d.querySelectorAll(".pts img")).map(function(i){ return i.getAttribute("src"); })};
})()'''

QRDEC = r'''(function(){ var img=window.__qrimg; if(!img||!img.complete||!window.jsQR) return null; var c=document.createElement("canvas"); c.width=c.height=420; var x=c.getContext("2d");
  x.fillStyle="#fff"; x.fillRect(0,0,420,420); x.drawImage(img,30,30,360,360); var d=x.getImageData(0,0,420,420), r=jsQR(d.data,420,420); return r?r.data:""; })()'''


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('paper-sheet-print-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    import rig as RIG
    r = RIG.Rig(real_qr=True)
    page_png = None
    try:
        print('\n1-3. THE PRINTED SHEET, MEASURED')
        for host, venue in (('Sam', 'The Mini Bar'), ('', 'The Mini Bar')):
            tid, sid = r.open('/__blank', width=800, height=1130)
            r.until(sid, 'document.readyState==="complete"', 15)
            r.ask(sid, '''(function(){ ["/app/vendor/qrcode-1.4.4.min.js","/app/vp-paper-style.js","/app/vp-print.js","/app/vp-papersheet.js"].forEach(function(u){ var s=document.createElement("script"); s.src=u; s.async=false; document.head.appendChild(s); }); return true; })()''')
            r.until(sid, '!!(window.VPPrint && window.VPPaperSheet && window.VPPaperStyle && window.QRCode && window.QRCode.create)', 15)
            r.ask(sid, PRINT % (json.dumps(host), json.dumps(venue), json.dumps(CODE)))
            m = r.until(sid, '(function(){ var x=%s; return x && x.boxes ? JSON.stringify(x) : false; })()' % MEASURE, 20)
            time.sleep(1.2)
            m = r.json(sid, MEASURE) or {}
            if host:
                ok('the page is A4, 210 x 297 mm', abs(m.get('pageW', 0) - 210) < 0.2 and abs(m.get('pageH', 0) - 297) < 0.2, m)
                ok('all 160 answer boxes printed, each within 0.15 mm of vp-papersheet.js', m.get('boxes') == 160 and m.get('want') == 160 and m.get('miss') == 0, (m.get('boxes'), m.get('worst'), m.get('miss')))
                ok('the four corner squares within 0.15 mm', (m.get('fid') if m.get('fid') is not None else 9) <= 0.15, m.get('fid'))
                ok('the QR within 0.15 mm, at its own size', (m.get('qr') if m.get('qr') is not None else 9) <= 0.15, m.get('qr'))
                dec = r.until(sid, '(function(){ var v=%s; return v ? v : false; })()' % QRDEC, 10)
                ok('the QR on the page reads back as the sheet\'s code', dec == CODE, dec)
                t = m.get('text', '')
                hd = m.get('head', '')
                ok('the first sheet\'s header (INBOX 384): "Hosted by Sam", TRIVIA, 07, no word SHEET; the small-square colour-in rule', 'Hosted by Sam' in hd and 'TRIVIA' in hd.upper() and '07' in hd and 'SHEET' not in hd.upper() and 'One answer per question: colour in the square or tick it' in t and 'Two squares coloured = no point' in t, (hd, t[:300]))
                ok('INBOX 394, the pen on the sheet itself: dark pen, not pencil or a light or grey marker; one answer per question; fill the box or tick it', 'Use a dark pen, not pencil or a light or grey marker.' in t and 'One answer per question: colour in the square or tick it.' in t, t[:420])
                ok('INBOX 394: the longer rule still fits its box (text inside the rounded box with room above and below, nothing cut)', bool(m.get('rule')) and not m['rule'].get('over') and m['rule'].get('top', -1) >= 0.4 and m['rule'].get('bottom', -1) >= 0.4, m.get('rule'))
                ok('Dean 14 Nov: pink only on the number block (the shared header), round headers black', m.get('pink') == ['vpp-num'] and m.get('bands') == ['rgb(10, 10, 11)'], (m.get('pink'), m.get('bands')))
                ok('rows easy to follow: the question\'s number printed faintly inside each of its boxes', [x.split('/')[0] for x in (m.get('digits') or [])] == ['1'] * 4 + ['2'] * 4 and all('207, 207, 214' in x for x in (m.get('digits') or [])), m.get('digits'))
                ok('reusable: no venue name in the header when a host is named, no date anywhere', 'Mini Bar' not in hd and not any(mo in t for mo in ('Nov', 'Dec', 'Jan', '2026')), (hd, t[:300]))
                ok('the pub\'s logo box at the foot; no logo, so the pub\'s name in type there (INBOX 384)', m.get('logobox') is True and 'The Mini Bar' in t, t[-200:])
                ok('the logo is the logo FILE, once in the footer (never typed)', [re.sub(r'^https?://[^/]+', '', u) for u in (m.get('imgs') or [])] == ['/brand/venueplay-horizontal-on-light.svg'], m.get('imgs'))
                ok('no em dash, no "bingo", lowercase venueplay', '—' not in t and 'bingo' not in t.lower() and 'VenuePlay' not in t, t[:200])
                if SHOTS:
                    os.makedirs(SHOTS, exist_ok=True); r.shot(sid, os.path.join(SHOTS, 'sheet-printed.jpg'))
                # the page at 6 px a mm, for the camera rig
                r.B.call('Emulation.setDeviceMetricsOverride', {'width': 794, 'height': 1123, 'deviceScaleFactor': SCALE, 'mobile': False}, session=sid)
                time.sleep(1.0)
                shotb = r.B.call('Page.captureScreenshot', {'format': 'png', 'clip': {'x': 0, 'y': 0, 'width': 793.7, 'height': 1122.5, 'scale': 1}}, session=sid)
                page_png = base64.b64decode(shotb['data'])
            else:
                t = m.get('text', '')
                ok('no host: the venue\'s own name in the header, no "hosted by"', 'The Mini Bar' in m.get('head', '') and 'hosted by' not in t.lower(), t[:200])
            r.close_tab(tid)
    finally:
        r.close()

    print('\n4. THE PRINTED PAGE, PHOTOGRAPHED AND READ')
    from PIL import Image, ImageChops
    im = Image.open(io.BytesIO(page_png)).convert('RGB').resize((1260, 1782), Image.BILINEAR)
    rr, gg, bb = im.split()
    ink = ImageChops.darker(ImageChops.darker(rr, gg), bb)
    tmp = tempfile.mkdtemp(prefix='papersheet-')
    binp = os.path.join(tmp, 'page.bin')
    open(binp, 'wb').write(ink.tobytes())
    p = subprocess.run([JSC, 'tools/paper-sheet-print-read.js', '--', binp, CODE], cwd=ROOT, capture_output=True, text=True)
    res = json.loads((p.stdout.strip().splitlines() or ['{}'])[-1] or '{}')
    ok('10 photos of the printed sheet (turned, tilted, bowed, any way up): every one read', res.get('read') == 10, res)
    ok('every code read back', res.get('codes') == 10, res)
    ok('every question right on its own: 100 of 100, nothing wrong, nothing to check', res.get('right') == 100 and res.get('wrong') == 0, res)
    print('')
    print(('%d FAILED, %d run' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
