#!/usr/bin/env python3
"""THE MUSICAL TV SENTENCE IS WHOLE UNDER A TWO-LINE SONG TITLE (games Chrome run, 7 Dec 2026).

NOT YET RUN IN CHROME (written at the desk, 7 Dec 2026; its pin in tools/suite-counts.json is the static count, 60, and
the first run on the test server confirms or corrects it).

What went wrong: on the musical TV "now playing" wall with a two-line song title ("Don't Dream It's Over"), any sentence
that ran to two lines ("Two lines across wins a Meat tray, a slab and a $50 bar tab for the team") had its second line
sliced through the letters, no "...", at 1920x1080 and 1280x720 (reports/games-shots-7dec). The text column (.mcol, a flex
column) was 31.4cqw high and squeezed the sentence (overflow hidden) into what was left. Fixed in screen.html: the column
runs to the strip's top (37.1cqw) and the sentence is flex:none. The desk pins are in tools/test-pattern-names-2dec.js.

This opens the REAL app/musical/screen.html on the stand-in site of tools/musical-newlook-in-chrome.test.py (loaded as a
module; its main() is not run), plays 14 songs ending on the two-line title, and for
  {1920x1080, 1280x720} x {One line across, Two lines across} x {"Meat tray", the 48-character prize, the same in CAPS}
checks, from the painted page:
  1. the playing wall, the title on two lines
  2. the sentence's box ends inside the text column (.mwins bottom <= .mcol bottom) and above the strip
  3. every line of the sentence (Range.getClientRects, one per line box) ends inside the sentence's box: no line cut
  4. no "...": at most two lines of text (a third would be clamped with an ellipsis), text-overflow is not ellipsis,
     and the box is as tall as its lines ("Meat tray": one line, at the full 2.7cqw)
  5. the box is not squeezed: its height is its lines times the line height (within 1px)
VP_SHOTS=/dir saves one PNG per case. Last line: ALL N CHECKS PASSED / N FAILED, M run.

Run on the test server (vp-tests-1, from the Mac; see ~/venue-enrich/builds/row-musical-mcol-clip-7dec.md):
    ~/venue-enrich/builds/tools-remote/remote-run.sh <tree> -j 1 tools/musical-sentence-two-lines-in-chrome.test.py
or here:  python3 tools/musical-sentence-two-lines-in-chrome.test.py
"""
import base64, http.server, importlib.util, os, sys, threading, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
spec = importlib.util.spec_from_file_location('mnl', os.path.join(HERE, 'musical-newlook-in-chrome.test.py'))
S = importlib.util.module_from_spec(spec); spec.loader.exec_module(S)
TITLE = "Don't Dream It's Over"
P48 = 'Meat tray, a slab and a $50 bar tab for the team'   # 48 characters, the console's cap
PRIZES = [('meattray', 'Meat tray'), ('p48', P48), ('p48caps', P48.upper())]
PROBE = r'''(function(){
  var w=document.getElementById("tvWins"), col=w?w.parentNode:null, s=document.querySelector("#tvRun .mstrip"), t=document.getElementById("tvNowTitle");
  function R(e){ if(!e) return null; var b=e.getBoundingClientRect(); return [b.left,b.top,b.right,b.bottom]; }
  var cs=w?getComputedStyle(w):null, lh=cs?parseFloat(cs.lineHeight):0, tc=t?getComputedStyle(t):null, rows={}, low=0;
  if(w){ var rg=document.createRange(); rg.selectNodeContents(w);
    [].forEach.call(rg.getClientRects(),function(r){ if(!(r.width>0&&r.height>0)) return; var mid=(r.top+r.bottom)/2; rows[Math.round(mid)]=1; if(mid+lh/2>low) low=mid+lh/2; }); }
  return JSON.stringify({ text:w?w.textContent:null, r:R(w), col:R(col), strip:R(s), fs:cs?parseFloat(cs.fontSize):0, lh:lh,
    fit:w?(w.getAttribute("data-fit")||""):null, tov:cs?cs.textOverflow:"", lines:Object.keys(rows).length, lineBottom:low,
    title:t?t.textContent:null, tlines:(t&&tc)?Math.round(t.scrollHeight/parseFloat(tc.lineHeight)):0, W:innerWidth });
})()'''

ran = bad = 0
def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:400]))
    if not cond: bad += 1

def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('musical-sentence-two-lines-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n1 FAILED, 1 run'); return 1
    shots = os.environ.get('VP_SHOTS', '')
    if shots: os.makedirs(shots, exist_ok=True)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), S.Site); srv.socket.listen(128)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = 'http://127.0.0.1:%d' % srv.server_address[1]
    slug = 'tugun-bowls-club'; chan = 'vp-' + S.venue_code('musical-' + slug)
    S.W['logo'] = '/logos/venue-tugun-bowls.png'; S.W['name'] = 'Tugun Bowls Club'
    B = S.VL.Browser()
    try:
        for (w, h) in ((1920, 1080), (1280, 720)):
            for pat in ('one', 'two'):
                for key, prize in PRIZES:
                    tag = '%dx%d %s %s' % (w, h, 'One line across' if pat == 'one' else 'Two lines across', key)
                    P = S.Page(B, base, '/app/musical/screen.html?sting=0&venue=' + slug, w, h, False, 'try{ sessionStorage.setItem("vpTvHop","1"); }catch(e){}')
                    try:
                        P.until('document.getElementById("tvLobby") && window.VPTvGame', 20); time.sleep(1.5)
                        P.js(S.say(chan, [{'t': 'host_here'}, {'t': 'state', 'lobby': True, 'active': False, 'pattern': pat, 'prize': prize, 'played': []}]))
                        time.sleep(1.0)
                        P.js(S.say(chan, [{'t': 'started', 'pattern': pat, 'prize': prize, 'played': []}])); time.sleep(0.6)
                        played = [x for x in S.SONGS if x != TITLE][:13] + [TITLE]
                        for i, s in enumerate(played):
                            P.js(S.say(chan, [{'t': 'played', 'title': s, 'artist': 'The Band', 'artworkUrl': '/__fixture/art-%02x%02x%02x.svg' % (40 + i * 12, 60, 120 - i * 5),
                                               'played': played[:i + 1], 'reveal': 'instant', 'replay': True}])); time.sleep(0.08)
                        P.until('document.getElementById("tvNowTitle") && document.getElementById("tvNowTitle").textContent.indexOf("Dream It")>=0', 10)
                        time.sleep(2.5); P.js(S.FREEZE); time.sleep(0.4)
                        x = P.obj(PROBE) or {}; n = P.obj(S.TV_PROBE) or {}
                        if shots:
                            png = base64.b64decode(B.call('Page.captureScreenshot', {'format': 'png'}, session=P.sid)['data'])
                            open(os.path.join(shots, 'sentence-%s-%s-%dx%d.png' % (pat, key, w, h)), 'wb').write(png)
                        r, col, st, lh = x.get('r') or [0, 0, 0, 9e9], x.get('col') or [0, 0, 0, 0], x.get('strip') or [0, 0, 0, 0], x.get('lh') or 0
                        want_lines = 1 if key == 'meattray' else 2
                        ok(tag + ': the playing wall, the title on two lines', n.get('layer') == 'tvRun' and x.get('title') == TITLE and x.get('tlines') == 2, [n.get('layer'), x.get('title'), x.get('tlines')])
                        ok(tag + ': the sentence box ends inside the text column and above the strip', r[3] <= col[3] + 0.5 and r[3] <= st[1] + 0.5, [r, col, st])
                        ok(tag + ': every line ends inside the sentence box (no line cut in half)', x.get('lines', 0) >= 1 and x.get('lineBottom', 9e9) <= r[3] + 1, [x.get('lineBottom'), r])
                        ok(tag + ': no "...": %d line%s, text-overflow not ellipsis%s' % (want_lines, '' if want_lines == 1 else 's', ', at the full 2.7cqw' if key == 'meattray' else ''),
                           x.get('lines') == want_lines and x.get('tov') != 'ellipsis' and (key != 'meattray' or (x.get('fit') == '' and abs(x.get('fs', 0) - 0.027 * 0.9 * w) <= 0.6)),
                           [x.get('text'), x.get('lines'), x.get('tov'), x.get('fit'), x.get('fs')])
                        ok(tag + ': the box is not squeezed (its height is its lines x the line height)', abs((r[3] - r[1]) - x.get('lines', 0) * lh) <= 1, [r[3] - r[1], x.get('lines'), lh])
                    finally:
                        P.close()
    finally:
        B.close(); srv.shutdown()
    print('\n' + ('ALL %d CHECKS PASSED' % ran if not bad else '%d FAILED, %d run' % (bad, ran)))
    return 1 if bad else 0

if __name__ == '__main__':
    sys.exit(main())
