#!/usr/bin/env python3
"""PHONE AND TV FIT, MEASURED (JOBS B2, 23 Dec 2026): tap targets of 44px and text that fits, on the game phones and TV screens.

READ ONLY. It opens the pages the other suites already open with ?demo=1 (they join nothing, sign in nowhere, touch no data), served from
this checkout by the same stand-in server as tools/game-screens-fit-in-chrome.test.py, and clicks nothing. Every 2.5 s through the demo's
own timeline it measures what is painted:

  TAP     a link, button, input, select, textarea, summary or [role=button] / [onclick] that is under 44 x 44 px (phones only).
          A control whose own box is smaller passes ONLY through a real hit area (R15, 25 Dec 2026): its ::after is position:absolute
          inside it (the control not position:static), not display:none / visibility:hidden / pointer-events:none, with px insets; the
          union of the box and that ::after is 44 x 44 or more; it overlaps NO other visible tap control's box; and elementFromPoint at
          its middle and 0.5px inside each edge (those on screen) returns the control itself. Otherwise it is a TAP finding.
  CLIP    text cut off by its own box or an ancestor that clips (overflow hidden/clip), or ellipsised, or line-clamped
  OFF     text that sits past the screen edge
  SIDE    the page scrolls sideways

PHONES (320x568 and 375x667): /app/musical/play.html, /play.html (bingo, the quick demo), /app/trivia/play.html (trivia and Punters Reckon)
TVS (1920x1080):              /app/musical/screen.html, /app/raffle/screen.html, /app/members/screen.html, /app/topanswers/screen.html,
                              /app/trivia/screen.html

Each (page, size, kind, selector) is one finding, de-duplicated over the samples. A finding fails the run unless it is in KNOWN below (a
documented, reasoned leave-as-is). VP_OUT=<file> writes every finding as JSON; VP_ONLY=a,b limits pages by key; VP_SECS=<n> sets the window.
Not covered (needs a sign-in the suite never does): the host consoles (see other-consoles-fit-phone-in-chrome.test.py, which measures them
on the rig). Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait).

    VP_WAIT_LOCK=1800 VP_SUITE_TIMEOUT=900 python3 tools/phone-fit-320-in-chrome.test.py
"""
import importlib.util, http.server, json, os, sys, threading, time

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(HERE, 'tools'))
_spec = importlib.util.spec_from_file_location('gsf', os.path.join(HERE, 'tools', 'game-screens-fit-in-chrome.test.py'))
GSF = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(GSF)
VL = GSF.VL
ONLY = [x for x in os.environ.get('VP_ONLY', '').split(',') if x]
SECS = float(os.environ.get('VP_SECS', '42'))
OUT = os.environ.get('VP_OUT', '')

PHONES = [('musical-phone', '/app/musical/play.html?demo=1'), ('bingo-phone', '/play.html?demo=1'), ('trivia-phone', '/app/trivia/play.html?demo=1')]
TVS = [('musical-tv', '/app/musical/screen.html?demo=1&sting=0'), ('raffle-tv', '/app/raffle/screen.html?demo=1'),
       ('members-tv', '/app/members/screen.html?demo=1'), ('topanswers-tv', '/app/topanswers/screen.html?demo=1'),
       ('trivia-tv', '/app/trivia/screen.html?demo=1')]
PHONE_SIZES = [(320, 568), (375, 667)]
TV_SIZES = [(1920, 1080)]

# (page key, kind, selector) findings that are allowed to stay, each with the reason. Empty = everything measured must be clean.
# R15 (rows 881/882, 25 Dec 2026): the footer Help (HELP_WHY) and the phone menu button (MENU_WHY) are no longer listed: Help has a real
# 44px ::after hit area (see HIT below) and the menu button is 44x44 from the first parse, so the suite now PROVES both.
KNOWN = {
    ('bingo-phone', 'TAP', 'div.cc'): 'bingo ticket cells: nine columns cannot be 44px on a 320px phone (28px there, 34px at 375), and a bigger invisible tap area would take taps from the next number; a taller or wider cell is a look change for Dean (B2, 24 Dec)',
}

def is_known(page, kind, sel):
    # a known finding matches by its first class: div.cc is also div.cc.daub, div.cc.on
    for (p, k, s), why in KNOWN.items():
        if p == page and k == kind and (sel == s or sel.startswith(s + '.')): return True
    return False

MEASURE = r'''(function(PHONE){
  var W=document.documentElement.clientWidth, H=innerHeight, out=[];
  function vis(e){ var s=getComputedStyle(e); if(s.display==="none"||s.visibility==="hidden"||parseFloat(s.opacity)===0) return false; var r=e.getBoundingClientRect(); return r.width>0&&r.height>0; }
  function shown(e){ for(var p=e;p&&p!==document.body;p=p.parentElement){ var s=getComputedStyle(p); if(s.display==="none"||s.visibility==="hidden"||parseFloat(s.opacity)===0) return false; if(p.hidden||(p.classList&&p.classList.contains("hidden"))) return false; } return true; }
  function nm(e){ var c=(typeof e.className==="string"&&e.className.trim())?"."+e.className.trim().split(/\s+/).slice(0,2).join("."):""; return e.tagName.toLowerCase()+(e.id?"#"+e.id:"")+c; }
  /* HIT (R15, 25 Dec 2026): a control smaller than 44px counts only through a REAL ::after hit area: see the docstring (TAP) */
  var TAPS='a,button,input,select,textarea,summary,[role=button],[onclick]';
  function HIT(e, r, cs){
    var res={ok:false, w:r.width, h:r.height, why:""}, a=getComputedStyle(e,"::after");
    if(!a || a.content==="none" || a.content==="normal" || a.display==="none" || a.visibility==="hidden" || a.pointerEvents==="none" || a.position!=="absolute" || cs.position==="static") return res;
    function px(v){ return /^-?[0-9.]+px$/.test(v)?parseFloat(v):NaN; }
    var T=px(a.top), B=px(a.bottom), L=px(a.left), R=px(a.right); if(isNaN(T)||isNaN(B)||isNaN(L)||isNaN(R)) { res.why="::after insets not px"; return res; }
    var bt=parseFloat(cs.borderTopWidth)||0, bb=parseFloat(cs.borderBottomWidth)||0, bl=parseFloat(cs.borderLeftWidth)||0, br=parseFloat(cs.borderRightWidth)||0;
    var h={l:Math.min(r.left, r.left+bl+L), t:Math.min(r.top, r.top+bt+T), r:Math.max(r.right, r.right-br-R), b:Math.max(r.bottom, r.bottom-bb-B)};
    res.w=h.r-h.l; res.h=h.b-h.t;
    if(res.w<43.5||res.h<43.5) { res.why="hit area "+Math.round(res.w)+"x"+Math.round(res.h); return res; }
    var os=document.querySelectorAll(TAPS);
    for(var i=0;i<os.length;i++){ var o=os[i]; if(o===e||o.contains(e)||e.contains(o)||!shown(o)) continue; var orr=o.getBoundingClientRect(); if(!(orr.width>0&&orr.height>0)) continue;
      var ox=Math.min(orr.right,h.r)-Math.max(orr.left,h.l), oy=Math.min(orr.bottom,h.b)-Math.max(orr.top,h.t);
      if(ox>0.05&&oy>0.05) { res.why="hit area overlaps "+nm(o); return res; } }
    var cx=(h.l+h.r)/2, cy=(h.t+h.b)/2, P=[[cx,cy],[cx,h.t+0.5],[cx,h.b-0.5],[h.l+0.5,cy],[h.r-0.5,cy]];
    for(var j=0;j<P.length;j++){ var x=P[j][0], y=P[j][1]; if(x<0||y<0||x>=innerWidth||y>=innerHeight) continue;
      var z=document.elementFromPoint(x,y); if(!(z && (z===e || e.contains(z)))) { res.why="the tap at "+Math.round(x)+","+Math.round(y)+" lands on "+(z?nm(z):"nothing"); return res; } }
    res.ok=true; return res; }
  function srOnly(e){ for(var p=e;p&&p!==document.body;p=p.parentElement){ var b=p.getBoundingClientRect(), s=getComputedStyle(p); if((b.width<=2||b.height<=2) && /hidden|clip/.test(s.overflowX+s.overflowY)) return true; if(s.clip && s.clip!=="auto" && /rect\(0(px)?, ?0(px)?, ?0(px)?, ?0(px)?\)/.test(s.clip)) return true; } return false; }
  var els=document.body.querySelectorAll("*");
  for(var i=0;i<els.length;i++){ var e=els[i], t=e.tagName; if(t==="SCRIPT"||t==="STYLE"||t==="svg"||t==="path"||t==="BR") continue;
    if(!shown(e)) continue; var r=e.getBoundingClientRect(); if(!(r.width>0&&r.height>0)) continue;
    var cs=getComputedStyle(e);
    if(srOnly(e)) continue;
    if(e.closest && e.closest("#vpHelp,#vpHelpBtn,.cfetti,#vpCfLayer,.vpds-stage")) continue;  /* .vpds-stage: the draw-look's fixed 1920x1080 canvas; tickets and reels fly in from outside it and are masked by design (24 Dec) */
    if(PHONE){ var tap=/^(A|BUTTON|INPUT|SELECT|TEXTAREA|SUMMARY)$/.test(t)||e.getAttribute("role")==="button"||e.hasAttribute("onclick");
      if(tap && !(t==="INPUT" && /hidden/.test(e.type)) && !e.disabled && cs.pointerEvents!=="none" && (r.width<43.5||r.height<43.5) && r.right>0 && r.left<W){
        var hv=HIT(e, r, cs);
        if(!hv.ok) out.push({kind:"TAP", sel:nm(e), w:Math.round(hv.w), h:Math.round(hv.h), text:(e.textContent||e.value||e.getAttribute("aria-label")||"").trim().slice(0,24)+(hv.why?" ("+hv.why+")":"")}); } }
    var own=""; for(var c=e.firstChild;c;c=c.nextSibling) if(c.nodeType===3) own+=c.nodeValue;
    if(!own.replace(/\s+/g,"")) continue;
    var rg=document.createRange(); rg.selectNodeContents(e); var tr=rg.getBoundingClientRect(); if(!(tr.width>0&&tr.height>0)) continue;
    var txt=own.replace(/\s+/g," ").trim().slice(0,28);
    var slack=0.3*(parseFloat(cs.fontSize)||16);  /* text-range boxes are the font's ascent+descent, taller than a tight line-height box (Anton in a 1.15 line is ~0.14em over): blank metric space, not ink. Clipped ink is a whole line or more. */
    if(tr.right>W+1||tr.left<-1) { if(r.right>0&&r.left<W+4000) out.push({kind:"OFF", sel:nm(e), w:Math.round(tr.right), h:W, text:txt}); }
    if(cs.textOverflow==="ellipsis" && e.scrollWidth>e.clientWidth+1) out.push({kind:"CLIP", sel:nm(e), w:e.clientWidth, h:e.scrollWidth, text:txt+" (ellipsis)"});
    if(cs.webkitLineClamp && cs.webkitLineClamp!=="none" && e.scrollHeight>e.clientHeight+Math.max(1,slack)) out.push({kind:"CLIP", sel:nm(e), w:e.clientHeight, h:e.scrollHeight, text:txt+" (line-clamp)"});
    for(var p=e;p&&p!==document.documentElement;p=p.parentElement){ var ps=getComputedStyle(p);
      if(/hidden|clip/.test(ps.overflowX+ps.overflowY)){ var pr=p.getBoundingClientRect();
        var cx=/hidden|clip/.test(ps.overflowX)&&(tr.right>pr.right+1.5||tr.left<pr.left-1.5), cy=/hidden|clip/.test(ps.overflowY)&&(tr.bottom>pr.bottom+Math.max(1.5,slack)||tr.top<pr.top-Math.max(1.5,slack));
        if((cx||cy) && pr.width>0 && pr.height>0 && !(p.id==="stage" )) { out.push({kind:"CLIP", sel:nm(e)+(p===e?"":" in "+nm(p)), w:Math.round(cx?tr.right-pr.right:tr.bottom-pr.bottom), h:0, text:txt+(cx?" (x)":" (y)")}); break; } } }
  }
  var de=document.documentElement; if(Math.max(de.scrollWidth,document.body.scrollWidth)>W+1) out.push({kind:"SIDE", sel:"page", w:Math.max(de.scrollWidth,document.body.scrollWidth), h:W, text:""});
  return JSON.stringify(out);
})'''


def run_page(B, base, key, path, w, h, phone, found):
    tid = B.call('Target.createTarget', {'url': 'about:blank', 'newWindow': True})['targetId']
    sid = B.call('Target.attachToTarget', {'targetId': tid, 'flatten': True})['sessionId']
    try:
        B.call('Page.enable', {}, session=sid)
        B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 1, 'mobile': bool(phone)}, session=sid)
        B.call('Page.addScriptToEvaluateOnNewDocument', {'source': 'window.VP_HELP_API="/__help";'}, session=sid)
        B.call('Page.navigate', {'url': base + path}, session=sid)
        t0 = time.time(); n = 0
        while time.time() - t0 < SECS:
            r = B.evaluate(sid, MEASURE + '(%s)' % ('true' if phone else 'false'), 20)
            v = r and r.get('result', {}).get('value')
            if v:
                n += 1
                for f in json.loads(v):
                    k = (key, '%dx%d' % (w, h), f['kind'], f['sel'])
                    if k not in found: found[k] = dict(f, at=round(time.time() - t0, 1))
            time.sleep(2.5)
        return n
    finally:
        B.close_tab(tid)


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('phone-fit-320-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), GSF.Site); srv.socket.listen(128)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = 'http://127.0.0.1:%d' % srv.server_address[1]
    B = VL.Browser(); found = {}; ran = bad = 0
    try:
        jobs = [(k, p, w, h, True) for (k, p) in PHONES for (w, h) in PHONE_SIZES] + [(k, p, w, h, False) for (k, p) in TVS for (w, h) in TV_SIZES]
        for key, path, w, h, phone in jobs:
            if ONLY and key not in ONLY: continue
            n = run_page(B, base, key, path, w, h, phone, found)
            ran += 1
            fs = [(k, v) for k, v in found.items() if k[0] == key and k[1] == '%dx%d' % (w, h)]
            bl = [kv for kv in fs if not is_known(kv[0][0], kv[0][2], kv[0][3])]
            print(('  ok   ' if n >= 3 and not bl else '  FAIL ') + '%s %dx%d: %d samples, %d findings' % (key, w, h, n, len(bl)) + ('' if n >= 3 else '   (too few samples: the page did not load)'))
            for k, v in sorted(fs, key=lambda kv: (kv[0][2], kv[0][3])):
                print('       %-5s %-44s %sx%s  "%s"  (t=%ss)%s' % (k[2], k[3][:44], v['w'], v['h'], v['text'], v['at'], '  [known]' if is_known(k[0], k[2], k[3]) else ''))
            if n < 3 or bl: bad += 1
    finally:
        B.close(); srv.shutdown()
    if OUT: json.dump([dict(v, page=k[0], size=k[1], sel=k[3]) for k, v in found.items()], open(OUT, 'w'), indent=1)
    print('')
    print(('%d FAILED, %d run' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)

if __name__ == '__main__':
    main()
