#!/usr/bin/env python3
"""PHONE AND TV FIT, MEASURED (JOBS B2, 23 Dec 2026): tap targets of 44px and text that fits, on the game phones and TV screens.

READ ONLY. It opens the pages the other suites already open with ?demo=1 (they join nothing, sign in nowhere, touch no data), served from
this checkout by the same stand-in server as tools/game-screens-fit-in-chrome.test.py, and clicks nothing. Every 2.5 s through the demo's
own timeline it measures what is painted:

  TAP     a link, button, input, select, textarea, summary or [role=button] / [onclick] that is under 44 x 44 px (phones only).
          A control whose own box is smaller passes ONLY through a real hit area (R15, 25 Dec 2026; review SHOULD 1/1b): its ::after is
          position:absolute inside it (the control not position:static), not display:none / visibility:hidden / pointer-events:none,
          with px insets; the ::after's OWN rect, cut to what a thumb can reach (the screen above the home bar, and every ancestor that
          clips), is 44 x 44 or more; it overlaps NO other visible tap control's box; and elementFromPoint at its middle, its four
          corners and its four edge midpoints (0.5px in) returns the control itself. It is judged only while the control's own box is
          wholly on screen: one that never is, in any sample, is a TAP finding too ("never on screen").
  PASSES  every sample measures the page as it loads (from the top), then SCROLLED TO THE END (tap targets only: the footer controls
          sit there), then scrolls back. The phones are also run with a HOME BAR (Emulation.setSafeAreaInsetsOverride, bottom 34px,
          at 390x844 and 430x932, tap targets only, VP_SECS_BAR seconds, default 15), so a hit area in the safe area fails the run.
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
# R15 review SHOULD 2: the phones with an iPhone home bar (the safe-area inset the footer Help must stay out of); tap targets only
BAR_SIZES = [(390, 844, {'top': 47, 'bottom': 34, 'left': 0, 'right': 0}), (430, 932, {'top': 59, 'bottom': 34, 'left': 0, 'right': 0})]
SECS_BAR = float(os.environ.get('VP_SECS_BAR', '15'))
TV_SIZES = [(1920, 1080)]

# (page key, kind, selector) findings that are allowed to stay, each with the reason. Empty = everything measured must be clean.
# R15 (rows 881/882, 25 Dec 2026): the footer Help (HELP_WHY) and the phone menu button (MENU_WHY) are no longer listed: Help has a real
# 44px ::after hit area (see HIT below) and the menu button is 44x44 from the first parse, so the suite now PROVES both.
KNOWN = {
    ('bingo-phone', 'TAP', 'div.cc'): 'bingo ticket cells: nine columns cannot be 44px on a 320px phone (28px there, 34px at 375), and a bigger invisible tap area would take taps from the next number; a taller or wider cell is a look change for Dean (B2, 24 Dec)',
}

# PINNED exceptions for ONE size and ONE screen (the visible #app > .view): (page key, size label, kind, selector, view) ->
# (the smallest width, height it may measure, reason): a smaller hit area there (a 2px strip, say) still fails.
CARD_BAR_WHY = ('footer Help on the bingo/musical card with a 34px home bar: its hit area is 52x32.2, not 44: the BINGO button is 7.1px '
                'above Help on bingo (11.1px on musical) and the home bar leaves 1.1px below it, against the 19.8px a 44px target needs; '
                'everywhere else (no home bar, or any other screen) it is 52x44.2. A 44px target here needs a footer redesign (R15, rows 881/882, 25 Dec)')
KNOWN_AT = {
    ('bingo-phone', '390x844+34', 'TAP', 'button#vphLink.vph-link', 'vCard'): (52, 32, CARD_BAR_WHY),
    ('bingo-phone', '430x932+34', 'TAP', 'button#vphLink.vph-link', 'vCard'): (52, 32, CARD_BAR_WHY),
    ('musical-phone', '390x844+34', 'TAP', 'button#vphLink.vph-link', 'vCard'): (52, 32, CARD_BAR_WHY),
    ('musical-phone', '430x932+34', 'TAP', 'button#vphLink.vph-link', 'vCard'): (52, 32, CARD_BAR_WHY),
}

def is_known(page, kind, sel, size=None, wh=None, small=False):
    # a known finding matches by its first class: div.cc is also div.cc.daub, div.cc.on. A TAP finding's selector carries the screen it
    # was seen on (button#x@vCard): KNOWN ignores the screen; KNOWN_AT needs the same size AND the same screen.
    base, _, view = sel.partition('@')
    for (p, k, s), why in KNOWN.items():
        if p == page and k == kind and (base == s or base.startswith(s + '.')): return True
    pin = KNOWN_AT.get((page, size, kind, base, view))
    return bool(pin and small and wh and wh[0] >= pin[0] and wh[1] >= pin[1])   # only a too-small hit area, never an overlap or a stolen tap

MEASURE = r'''(function(PHONE, TAPONLY){
  var W=document.documentElement.clientWidth, H=innerHeight, out=[];
  var dv=document.createElement("div"); dv.style.cssText="position:fixed;bottom:0;visibility:hidden;padding-bottom:env(safe-area-inset-bottom,0px)"; document.body.appendChild(dv); var IB=parseFloat(getComputedStyle(dv).paddingBottom)||0; dv.remove();
  var VIEW=[].slice.call(document.querySelectorAll("#app > .view")).filter(function(v){ return !v.classList.contains("hidden"); }).map(function(v){ return v.id; }).join("+");
  function vis(e){ var s=getComputedStyle(e); if(s.display==="none"||s.visibility==="hidden"||parseFloat(s.opacity)===0) return false; var r=e.getBoundingClientRect(); return r.width>0&&r.height>0; }
  function shown(e){ for(var p=e;p&&p!==document.body;p=p.parentElement){ var s=getComputedStyle(p); if(s.display==="none"||s.visibility==="hidden"||parseFloat(s.opacity)===0) return false; if(p.hidden||(p.classList&&p.classList.contains("hidden"))) return false; } return true; }
  function nm(e){ var c=(typeof e.className==="string"&&e.className.trim())?"."+e.className.trim().split(/\s+/).slice(0,2).join("."):""; return e.tagName.toLowerCase()+(e.id?"#"+e.id:"")+c; }
  /* HIT (R15, 25 Dec 2026): a control smaller than 44px counts only through a REAL ::after hit area: see the docstring (TAP) */
  var TAPS='a,button,input,select,textarea,summary,[role=button],[onclick]';
  function HIT(e, r, cs){
    var res={ok:false, w:r.width, h:r.height, why:"", q:false}, a=getComputedStyle(e,"::after");
    if(!a || a.content==="none" || a.content==="normal" || a.display==="none" || a.visibility==="hidden" || a.pointerEvents==="none" || a.position!=="absolute" || cs.position==="static") return res;
    function px(v){ return /^-?[0-9.]+px$/.test(v)?parseFloat(v):NaN; }
    var T=px(a.top), B=px(a.bottom), L=px(a.left), R=px(a.right); if(isNaN(T)||isNaN(B)||isNaN(L)||isNaN(R)) { res.why="::after insets not px"; return res; }
    var bt=parseFloat(cs.borderTopWidth)||0, bb=parseFloat(cs.borderBottomWidth)||0, bl=parseFloat(cs.borderLeftWidth)||0, br=parseFloat(cs.borderRightWidth)||0;
    var h={l:r.left+bl+L, t:r.top+bt+T, r:r.right-br-R, b:r.bottom-bb-B};   /* the ::after's OWN rect (its insets are from the control's padding box), not the union with the control */
    res.w=h.r-h.l; res.h=h.b-h.t;
    if(res.w<43.5||res.h<43.5) { res.why="hit area "+Math.round(res.w)+"x"+Math.round(res.h); res.small=true; }   /* too small: still checked below for overlap and where taps land */
    var LINE=innerHeight-IB;   /* the home-bar line: below it is env(safe-area-inset-bottom) */
    if(r.left<0||r.top<0||r.right>innerWidth||r.bottom>LINE) { if(res.small) return res; res.ok=true; res.q=true; return res; }   /* not wholly on screen: judged in a pass where it is (or "never on screen") */
    var c={l:Math.max(h.l,0), t:Math.max(h.t,0), r:Math.min(h.r,innerWidth), b:Math.min(h.b,LINE)};
    for(var p=e.parentElement;p&&p!==document.documentElement;p=p.parentElement){ var ps=getComputedStyle(p);
      if(/hidden|clip|auto|scroll/.test(ps.overflowX+ps.overflowY)){ var pr=p.getBoundingClientRect();
        if(/hidden|clip|auto|scroll/.test(ps.overflowX)){ c.l=Math.max(c.l,pr.left); c.r=Math.min(c.r,pr.right); }
        if(/hidden|clip|auto|scroll/.test(ps.overflowY)){ c.t=Math.max(c.t,pr.top); c.b=Math.min(c.b,pr.bottom); } } }
    res.w=c.r-c.l; res.h=c.b-c.t;
    if(!res.small && (res.w<43.5||res.h<43.5)) { res.why="reachable hit area "+Math.round(Math.max(res.w,0))+"x"+Math.round(Math.max(res.h,0))+": off the screen, under the home bar or clipped"; res.small=true; res.cut=true; }
    if(!(res.w>0&&res.h>0)) return res;
    var os=document.querySelectorAll(TAPS);
    for(var i=0;i<os.length;i++){ var o=os[i]; if(o===e||o.contains(e)||e.contains(o)||!shown(o)) continue; var orr=o.getBoundingClientRect(); if(!(orr.width>0&&orr.height>0)) continue;
      var ox=Math.min(orr.right,c.r)-Math.max(orr.left,c.l), oy=Math.min(orr.bottom,c.b)-Math.max(orr.top,c.t);
      if(ox>0.05&&oy>0.05) { res.why="hit area overlaps "+nm(o); res.small=false; return res; } }
    var cx=(c.l+c.r)/2, cy=(c.t+c.b)/2, x0=c.l+0.5, x1=c.r-0.5, y0=c.t+0.5, y1=c.b-0.5, P=[[cx,cy],[x0,y0],[x1,y0],[x0,y1],[x1,y1],[cx,y0],[cx,y1],[x0,cy],[x1,cy]];
    for(var j=0;j<P.length;j++){ var x=P[j][0], y=P[j][1];
      var z=document.elementFromPoint(x,y); if(!(z && (z===e || e.contains(z)))) { res.why="the tap at "+Math.round(x)+","+Math.round(y)+" lands on "+(z?nm(z):"nothing"); res.small=false; return res; } }
    if(res.small) return res;   /* too small, though it steals no tap: the only finding a pinned exception (KNOWN_AT) can excuse */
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
        if(hv.ok) out.push({kind:hv.q?"TAPQ":"TAPV", sel:nm(e), w:0, h:0, text:""});   /* a hit area waiting to be judged on screen / judged and passed */
        else out.push({kind:"TAP", sel:nm(e)+(VIEW?"@"+VIEW:""), w:Math.round(hv.w), h:Math.round(hv.h), text:(e.textContent||e.value||e.getAttribute("aria-label")||"").trim().slice(0,24)+(hv.why?" ("+hv.why+")":""), small:!!hv.small&&!hv.cut}); } }   /* small: too small and nothing else (not cut by the screen or the home bar, steals no tap) */
    if(TAPONLY) continue;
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
  var de=document.documentElement; if(!TAPONLY && Math.max(de.scrollWidth,document.body.scrollWidth)>W+1) out.push({kind:"SIDE", sel:"page", w:Math.max(de.scrollWidth,document.body.scrollWidth), h:W, text:""});
  return out;
})'''


# each phone sample: as it is, then SCROLLED TO THE END (tap targets only), then back where it was (R15 review SHOULD 2)
SAMPLE = r'''(function(PHONE, BAR){ var M=%s;
  var out=PHONE&&BAR?[]:M(PHONE, false); if(PHONE&&BAR) out=M(true, true);
  if(PHONE){ var se=document.scrollingElement||document.documentElement, y=se.scrollTop, by=document.body.scrollTop;
    window.scrollTo(0, document.documentElement.scrollHeight); se.scrollTop=se.scrollHeight; document.body.scrollTop=document.body.scrollHeight;
    out=out.concat(M(true, true)); se.scrollTop=y; document.body.scrollTop=by; window.scrollTo(0, y); }
  return JSON.stringify(out); })''' % MEASURE


def run_page(B, base, key, path, w, h, phone, found, inset=None, secs=None):
    label = '%dx%d' % (w, h) + ('+%d' % inset['bottom'] if inset else '')
    tid = B.call('Target.createTarget', {'url': 'about:blank', 'newWindow': True})['targetId']
    sid = B.call('Target.attachToTarget', {'targetId': tid, 'flatten': True})['sessionId']
    try:
        B.call('Page.enable', {}, session=sid)
        B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 1, 'mobile': bool(phone)}, session=sid)
        if inset: B.call('Emulation.setSafeAreaInsetsOverride', {'insets': inset}, session=sid)
        B.call('Page.addScriptToEvaluateOnNewDocument', {'source': 'window.VP_HELP_API="/__help";'}, session=sid)
        B.call('Page.navigate', {'url': base + path}, session=sid)
        t0 = time.time(); n = 0; waiting = {}; judged = set()
        while time.time() - t0 < (secs or SECS):
            r = B.evaluate(sid, SAMPLE + '(%s,%s)' % ('true' if phone else 'false', 'true' if inset else 'false'), 20)
            v = r and r.get('result', {}).get('value')
            if v:
                n += 1
                for f in json.loads(v):
                    if f['kind'] == 'TAPV': judged.add(f['sel']); continue
                    if f['kind'] == 'TAPQ': waiting.setdefault(f['sel'], round(time.time() - t0, 1)); continue
                    if f['kind'] == 'TAP': judged.add(f['sel'].partition('@')[0])   # judged (and failed): not also "never on screen"
                    k = (key, label, f['kind'], f['sel'])
                    if k not in found: found[k] = dict(f, at=round(time.time() - t0, 1))
            time.sleep(2.5)
        for sel, at in waiting.items():   # a hit area that was never wholly on screen to be judged is not a pass
            if sel not in judged: found.setdefault((key, label, 'TAP', sel), {'kind': 'TAP', 'sel': sel, 'w': 0, 'h': 0, 'text': '(hit area never wholly on screen to check)', 'at': at})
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
        jobs = ([(k, p, w, h, True, None) for (k, p) in PHONES for (w, h) in PHONE_SIZES] + [(k, p, w, h, True, ins) for (k, p) in PHONES for (w, h, ins) in BAR_SIZES]
                + [(k, p, w, h, False, None) for (k, p) in TVS for (w, h) in TV_SIZES])
        for key, path, w, h, phone, ins in jobs:
            if ONLY and key not in ONLY: continue
            label = '%dx%d' % (w, h) + ('+%d' % ins['bottom'] if ins else '')
            n = run_page(B, base, key, path, w, h, phone, found, inset=ins, secs=SECS_BAR if ins else None)
            ran += 1
            fs = [(k, v) for k, v in found.items() if k[0] == key and k[1] == label]
            bl = [kv for kv in fs if not is_known(kv[0][0], kv[0][2], kv[0][3], kv[0][1], (kv[1]['w'], kv[1]['h']), kv[1].get('small'))]
            print(('  ok   ' if n >= 3 and not bl else '  FAIL ') + '%s %s%s: %d samples, %d findings' % (key, label, ' (home bar 34px, tap targets)' if ins else '', n, len(bl)) + ('' if n >= 3 else '   (too few samples: the page did not load)'))
            for k, v in sorted(fs, key=lambda kv: (kv[0][2], kv[0][3])):
                print('       %-5s %-52s %sx%s  "%s"  (t=%ss)%s' % (k[2], k[3][:52], v['w'], v['h'], v['text'], v['at'], '  [known]' if is_known(k[0], k[2], k[3], k[1], (v['w'], v['h']), v.get('small')) else ''))
            if n < 3 or bl: bad += 1
    finally:
        B.close(); srv.shutdown()
    if OUT: json.dump([dict(v, page=k[0], size=k[1], sel=k[3]) for k, v in found.items()], open(OUT, 'w'), indent=1)
    print('')
    print(('%d FAILED, %d run' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)

if __name__ == '__main__':
    main()
