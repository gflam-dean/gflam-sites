#!/usr/bin/env python3
"""THE MUSICAL TV STRIP COMES OUT THE SAME ON EVERY REFIT (review of queue/musical-songs-strip-2-7dec, 7 Dec 2026).

NOT YET RUN IN CHROME (written at the desk, 7 Dec 2026; its pin in tools/suite-counts.json is the static count, 100, and
the first run on the test server confirms or corrects it).

What went wrong: fitStrip (app/musical/screen.html) puts a cut title's text in <span class="ptt"> (it clips and fades).
The next fit of the SAME tiles left the span in place, so the tile no longer showed the overflow: the title came back at
full size, chopped mid-letter, with no fade. A refit over fitted tiles happens on every real night: the #tvRun class
observer refits right after renderRun fitted (TV opened mid-game, "play on" after a claim, carry-on after a win), and a
resize or the fonts landing refit again. Fixed: every fit takes the span off first. The desk pins are in
tools/test-musical-newlook.js (a model with a real fake DOM: refit x3, a new song prepended, the 2 px kept back).
tools/musical-newlook-in-chrome.test.py measures the TILE, so a hard-clipped .ptt read "fit" there; this suite reads the
.ptt itself.

This opens the REAL app/musical/screen.html on the stand-in site of tools/musical-newlook-in-chrome.test.py (loaded as a
module; its main() is not run), plays 30 songs (the newest four "Never Gonna Give You Up", "You Make My Dreams Come True",
"Total Eclipse of the Heart", "Don't Dream It's Over": one row of long titles, so some are cut), and at 1920x1080 and
1280x720 checks the strip after the first fit and after 3 rounds of the three refits a night makes:
  a. the #tvRun class changed (the observer: TV opened mid-game, play on, carry-on all show("tvRun"))
  b. a window resize
  c. a claim, then "play on" (resume: show("tvRun"); renderRun(); then the observer refit)
and after each, from the painted page:
  1. every title whole in its tile (no .ptt, the tile shows no overflow) OR faded by design (one .ptt, the tile is "cut",
     the mask on, its text whole in the span, and only at 80%: a cut title never sits at full size)
  2. every title between 80% and 100% of 2.2% of the safe width
  3. no tile cut at the edge: every tile inside the strip and the safe box, two rows at most, at least 8 shown
  4. at most one .ptt per tile, and the tiles' text is the songs newest first
  5. exactly what the first fit painted (text, size, cut, width, row)
VP_SHOTS=/dir saves one PNG per size after the last refit. Last line: ALL N CHECKS PASSED / N FAILED, M run.

Run on the test server (vp-tests-1, from the Mac):
    ~/venue-enrich/builds/tools-remote/remote-run.sh <tree> -j 1 tools/musical-strip-refit-in-chrome.test.py
or here:  python3 tools/musical-strip-refit-in-chrome.test.py
"""
import base64, http.server, importlib.util, os, sys, threading, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
spec = importlib.util.spec_from_file_location('mnl', os.path.join(HERE, 'musical-newlook-in-chrome.test.py'))
S = importlib.util.module_from_spec(spec); spec.loader.exec_module(S)
NEWEST4 = ["Don't Dream It's Over", 'Total Eclipse of the Heart', 'You Make My Dreams Come True', 'Never Gonna Give You Up']   # played in this order: the last is the newest
MORE = ['Hotel California', 'Uptown Funk', 'Blinding Lights', 'Come On Eileen', 'Mr. Blue Sky', 'Never Tear Us Apart', "You're the Voice",
        'Toxic', 'Hello', 'Yellow', 'Zombie', 'Creep', 'Fame', 'Hey Ya', 'Respect', 'Jolene', 'Valerie']
PLAYED = ([x for x in S.SONGS if x not in NEWEST4] + [x for x in MORE if x not in S.SONGS])[:26] + NEWEST4
STRIP = r'''(function(){
  function R(e){ var b=e.getBoundingClientRect(); return [b.left,b.top,b.right,b.bottom]; }
  var b=document.getElementById("tvBoard"), run=document.getElementById("tvRun");
  var ts=[].filter.call(document.querySelectorAll("#tvBoard .ptok"),function(x){ return getComputedStyle(x).display!=="none"; }).map(function(x){
    var s=getComputedStyle(x), sp=x.querySelectorAll(".ptt"), p=sp[0]||null, ps=p?getComputedStyle(p):null, mk=ps?(ps.maskImage||ps.webkitMaskImage||"none"):"none";
    return { text:x.textContent, r:R(x), fs:parseFloat(s.fontSize), cut:x.classList.contains("cut"), nptt:sp.length,
      tileFit:x.scrollWidth<=x.clientWidth+1, ptt:p?{ text:p.textContent, sw:p.scrollWidth, cw:p.clientWidth, mask:mk!=="none" }:null }; });
  return JSON.stringify({ layer:(run && !run.classList.contains("hidden"))?"tvRun":null, board:b?R(b):null, tiles:ts, all:document.querySelectorAll("#tvBoard .ptok").length, W:innerWidth });
})()'''

ran = bad = 0
def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:400]))
    if not cond: bad += 1

def sig(x):
    return [(t['text'], round(t['fs'], 2), t['cut'], t['nptt'], round(t['r'][2] - t['r'][0], 1), round(t['r'][1])) for t in x.get('tiles') or []]

def strip_checks(tag, x, w, first):
    SW = 0.9 * w; base = 0.022 * SW
    T = x.get('tiles') or []; bd = x.get('board') or [0, 0, 0, 0]
    def good(t):
        if t['nptt'] == 0: return t['tileFit'] and not t['cut']
        p = t['ptt'] or {}
        return t['nptt'] == 1 and t['cut'] and p.get('mask') and p.get('text') == t['text'] and t['fs'] <= 0.81 * base + 0.6
    ok(tag + ': every title whole in its tile, or faded by design (one .ptt, cut, the mask on, its text whole, at 80%): never full size chopped mid-letter',
       bool(T) and all(good(t) for t in T), [(t['text'], t['fs'], t['cut'], t['nptt'], t['tileFit'], t['ptt']) for t in T])
    ok(tag + ': every title between 80% and 100% of 2.2% of the safe width', bool(T) and all(0.8 * base - 0.6 <= t['fs'] <= base + 0.6 for t in T), [(t['text'], t['fs']) for t in T])
    ok(tag + ': no tile cut at the edge: inside the strip and the safe box, two rows at most, at least 8 shown',
       len(T) >= 8 and all(t['r'][2] <= bd[2] + 0.5 and t['r'][2] <= w - 0.0625 * SW - 0.05 * w + 1 and t['r'][0] >= bd[0] - 0.5 for t in T) and len(set(round(t['r'][1]) for t in T)) <= 2,
       [(t['text'], t['r']) for t in T] + [bd])
    if first is None: return
    ok(tag + ': at most one .ptt per tile and the songs newest first', all(t['nptt'] <= 1 for t in T) and [t['text'] for t in T] == PLAYED[::-1][:len(T)], [(t['text'], t['nptt']) for t in T])
    ok(tag + ': exactly what the first fit painted (text, size, cut, width, row)', sig(x) == first, [sig(x), first])

def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('musical-strip-refit-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n1 FAILED, 1 run'); return 1
    shots = os.environ.get('VP_SHOTS', '')
    if shots: os.makedirs(shots, exist_ok=True)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), S.Site); srv.socket.listen(128)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = 'http://127.0.0.1:%d' % srv.server_address[1]
    slug = 'tugun-bowls-club'; chan = 'vp-' + S.venue_code('musical-' + slug)
    S.W['logo'] = '/logos/venue-tugun-bowls.png'; S.W['name'] = 'Tugun Bowls Club'
    B = S.VL.Browser()
    TRIG = [
        ('the #tvRun class changed (the observer)', 'document.getElementById("tvRun").classList.add("zzrefit"); document.getElementById("tvRun").classList.remove("zzrefit"); true'),
        ('a window resize', 'window.dispatchEvent(new Event("resize")); true'),
        ('a claim, then play on', None),
    ]
    try:
        for (w, h) in ((1920, 1080), (1280, 720)):
            tag = '%dx%d' % (w, h)
            P = S.Page(B, base, '/app/musical/screen.html?sting=0&venue=' + slug, w, h, False, 'try{ sessionStorage.setItem("vpTvHop","1"); }catch(e){}')
            try:
                P.until('document.getElementById("tvLobby") && window.VPTvGame', 20); time.sleep(1.5)
                P.js(S.say(chan, [{'t': 'host_here'}, {'t': 'state', 'lobby': True, 'active': False, 'pattern': 'one', 'prize': 'Meat tray', 'played': []}]))
                time.sleep(1.0)
                P.js(S.say(chan, [{'t': 'started', 'pattern': 'one', 'prize': 'Meat tray', 'played': []}])); time.sleep(0.6)
                for i, s in enumerate(PLAYED):
                    P.js(S.say(chan, [{'t': 'played', 'title': s, 'artist': 'The Band', 'artworkUrl': '/__fixture/art-%02x%02x%02x.svg' % (40 + i * 6, 60, 120 - i * 3),
                                       'played': PLAYED[:i + 1], 'reveal': 'instant', 'replay': True}])); time.sleep(0.08)
                P.until('document.getElementById("tvNowTitle") && document.getElementById("tvNowTitle").textContent==="Never Gonna Give You Up"', 10)
                time.sleep(2.5)
                x0 = P.obj(STRIP) or {}
                T0 = x0.get('tiles') or []
                ok(tag + ': the playing wall, 30 played, 16 on the strip, the newest "Never Gonna Give You Up" first', x0.get('layer') == 'tvRun' and x0.get('all') == 16 and bool(T0) and T0[0]['text'] == 'Never Gonna Give You Up', [x0.get('layer'), x0.get('all'), T0[:1]])
                ok(tag + ': at least one title is faded in the first fit (so the refits below can lose it: the check is not blind)', any(t['cut'] and t['nptt'] == 1 for t in T0), [(t['text'], t['cut'], t['nptt']) for t in T0])
                strip_checks(tag + ' first fit', x0, w, None)
                first = sig(x0)
                for rnd in range(1, 4):
                    for name, expr in TRIG:
                        if expr:
                            P.js(expr)
                        else:
                            P.js(S.say(chan, [{'t': 'claim_pending', 'name': 'Sam', 'count': 1}])); time.sleep(0.8)
                            P.js(S.say(chan, [{'t': 'resume'}]))
                        time.sleep(0.8)
                        strip_checks('%s refit %d, %s' % (tag, rnd, name), P.obj(STRIP) or {}, w, first)
                if shots:
                    png = base64.b64decode(B.call('Page.captureScreenshot', {'format': 'png'}, session=P.sid)['data'])
                    open(os.path.join(shots, 'strip-refit-%dx%d.png' % (w, h)), 'wb').write(png)
            finally:
                P.close()
    finally:
        B.close(); srv.shutdown()
    print('\n' + ('ALL %d CHECKS PASSED' % ran if not bad else '%d FAILED, %d run' % (bad, ran)))
    return 1 if bad else 0

if __name__ == '__main__':
    sys.exit(main())
