#!/usr/bin/env python3
"""MARK PAPER SHEETS: THE HOST'S PHONE, IN CHROME (INBOX 276 F, 371; 13 Nov 2026).

Dean's design (reports/paper-marking-11nov, 12 Nov redesign: r2-join375, r2-read375). On the browser rig (the real pages, the real
game Worker in jsc behind a pipe), at 375 x 812 and 390 x 844:

  1. "Scan with your phone": the bar computer's one-use code opens app/trivia/mark signed in to THIS night: MARK PAPER SHEETS,
     the venue and the host's name, "Stay signed in on this phone" ticked, JOIN THE GAME. One screen, nothing scrolls, buttons
     44 px or more. The code is gone from the address bar once spent.
  2. After joining: the round waiting for photos ("Round 1 photos, 0 of 2"), each team Waiting, the Check the answers button with
     "Take a photo of the whole sheet." and the four photo rules under it (INBOX 394). A photo too dark to read gets the flash line
     and a Retake button; a phone whose camera can switch its torch on gets a Flash button and the retake starts with it ON.
  3. A PHOTO of sheet 01 (drawn by tools/paper-sheet-sim-png.js with the REAL code the Worker printed for this venue, coloured to
     the real-photo key "clean") is read IN THE PAGE by the real vp-sheetread.js: "Sheet 01, Nan's Army", ten rows, green for right
     (the Worker's check: question 10 coloured A, the answer B, is not green), "8 of 10 right". One screen, no scroll. Next sheet sends it: the Worker holds 9 answers for the team.
  4. Sheet 02 coloured to the key "crossed" (a box crossed out and another coloured, an X on an empty box): the X is an answer now
     (INBOX 394); the rows it cannot be sure of (a box coloured and crossed out, then another coloured) show in the gold panel with
     the CROP of the photo; the host taps an answer for each; then it sends. No typed scores anywhere. Every sheet in: "Every sheet is in" and the bar computer can reveal.

Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait) and never clears anybody else's.

    VP_SHOTS=/some/dir python3 tools/paper-mark-phone-in-chrome.test.py
"""
import base64, json, os, re, subprocess, sys, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
SHOTS = os.environ.get('VP_SHOTS', '')
JSC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'jsc_sandbox.py')   # jsc under sandbox-exec: no file writes, no network (tools/jsc_sandbox.py, 5 Dec 2026)
if not os.path.exists(JSC):
    JSC = 'jsc'
ran = bad = 0
SESSION = '5e551011-0000-4000-8000-000000000001'
GAME = '6a3e0000-0000-4000-8000-000000000001'
KEY = json.load(open(os.path.join(ROOT, 'tools', 'paper-photo-key.json')))


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:400]))
    sys.stdout.flush()
    if not cond: bad += 1


def shot(r, sid, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        r.shot(sid, os.path.join(SHOTS, name))


def photo(style, code):
    p = subprocess.run([JSC, 'tools/paper-sheet-sim-png.js', '--', style, '1', code, '1080', '1440'], cwd=ROOT, capture_output=True, text=True)
    return p.stdout.strip()


def table(r, name):
    """A table of the Worker's fake database, read back (worker-stdio answers {table})."""
    with r.W.lock:
        r.W.p.stdin.write(json.dumps({'table': name}) + '\n'); r.W.p.stdin.flush()
        return json.loads(r.W.p.stdout.readline())['body']


def qid(i):
    return 'aaaaaaaa-aaaa-4aaa-8aaa-%012d' % i


SCREEN = r'''(function(){ var s=[].slice.call(document.querySelectorAll("main.scr")).filter(function(m){ return !m.classList.contains("hidden"); })[0];
  if(!s) return {none:1};
  var over=function(e){ return e.scrollHeight>e.clientHeight+1; };
  var btns=[].slice.call(s.querySelectorAll("button.btn")).filter(function(b){ return b.getBoundingClientRect().height>0; }).map(function(b){ return {t:b.textContent.trim(), h:Math.round(b.getBoundingClientRect().height), dis:b.disabled, bottom:Math.round(b.getBoundingClientRect().bottom)}; });
  return {id:s.id, text:s.innerText.replace(/\s+/g," ").trim(), btns:btns, H:innerHeight, scroll: document.documentElement.scrollHeight>innerHeight+1 || over(s),
    side: document.documentElement.scrollWidth>innerWidth+1,
    rows:[].slice.call(s.querySelectorAll(".q")).map(function(q){ return {h:Math.round(q.getBoundingClientRect().height), on:[].slice.call(q.querySelectorAll(".o.on")).map(function(b){return b.textContent;}).join(""), ok:!!q.querySelector(".m.ok"), flag:q.classList.contains("flag")}; }),
    fix: !!s.querySelector(".fix"), crop: (function(){ var c=s.querySelector(".fix canvas"); if(!c) return null; var x=c.getContext("2d").getImageData(0,0,c.width,c.height).data, dark=0; for(var i=0;i<x.length;i+=16) if(x[i]<100) dark++; return dark; })(),
    url: location.search }; })()'''

INJECT = r'''(function(b64){ var im=new Image(); im.onload=function(){ var c=document.createElement("canvas"); c.width=im.naturalWidth; c.height=im.naturalHeight;
  var x=c.getContext("2d"); x.drawImage(im,0,0); var d=x.getImageData(0,0,c.width,c.height); window.__read=1; VPMark.readImage({w:d.width,h:d.height,data:d.data}); };
  im.src="data:image/png;base64,"+b64; return true; })(%s)'''


def setup(r, names):
    W = r.W
    V = W.info['venue']
    W.seed('vp_venue_settings', [{'venue_id': V, 'game_prefs': {'trivia': {'paper_photo': True}}}], replace=True)
    W.seed('vp_venue_staff', [{'id': 'staff-1', 'display_name': 'Sam'}], replace=True)
    letters = 'ABCD'
    clean = KEY['clean']
    qs = []
    for i in range(1, 21):
        c = clean[i - 1] if i <= 10 and clean[i - 1] else 'A'
        if i == 10:
            c = 'B'      # the team coloured A for question 10: one wrong answer, which must NOT go green
        qs.append({'id': qid(i), 'correct_index': letters.index(c[0]), 'question': 'Q%d' % i, 'options': ['a', 'b', 'c', 'd']})
    W.seed('vp_questions', qs, replace=True)
    W.seed('vp_sessions', [{'id': SESSION, 'venue_id': V, 'status': 'running', 'paper': None, 'created_at': '2026-11-13T08:00:00Z', 'join_code': W.info['code']}], replace=True)
    W.seed('vp_trivia_answers', [], replace=True)
    sh = W.ask('POST', '/host/paper/sheets', {'venue_id': V, 'count': 2, 'layouts': ['A'], 'host': 'Sam'})
    codes = [s['code'] for s in sh['body']['sheets']]
    for c, n in zip(codes, names):
        W.ask('POST', '/host/paper/team', {'session_id': SESSION, 'code': c, 'name': n, 'round_size': 10})
    cfg = {'question_ids': [qid(i) for i in range(1, 21)], 'question_seqs': list(range(1, 21)), 'round_size': 10, 'defer_reveal': True,
           'paper_photo': True, 'paper_closed': [], 'base_points': 100}
    W.seed('vp_games', [{'id': GAME, 'session_id': SESSION, 'seq': 1, 'format': 'trivia', 'status': 'running', 'config': cfg}], replace=True)
    W.seed('vp_trivia_games', [{'game_id': GAME, 'current_seq': 10, 'phase': 'revealed'}], replace=True)
    return codes


def run(RIG):
    for (w, h) in ((375, 812), (390, 844)):
        print('\n%dx%d' % (w, h))
        r = RIG.Rig()
        try:
            codes = setup(r, ["Nan's Army", 'Bowls Ladies'])
            ho = r.W.ask('POST', '/host/paper/handoff', {'session_id': SESSION})['body']['url']
            path = re.sub(r'^https://venueplay\.com\.au', '', ho)
            tid, sid = r.open(path, width=w, height=h)
            r.until(sid, '!document.getElementById("joinGo").disabled', 20)
            time.sleep(0.6)
            p = r.json(sid, SCREEN) or {}
            t = '%d: ' % w
            ok(t + 'MARK PAPER SHEETS, the venue and the host\'s name', p.get('id') == 'sJoin' and 'mark paper sheets' in p.get('text', '').lower() and 'Test Alpha' in p.get('text', '') and 'Signed in as Sam' in p.get('text', ''), p.get('text'))
            ok(t + '"Stay signed in on this phone" is ticked', r.ask(sid, 'document.getElementById("stay").checked') is True)
            ok(t + 'join screen: one screen, nothing scrolls, nothing sideways', p.get('scroll') is False and p.get('side') is False, p)
            ok(t + 'Join the game is 44 px or more', all(b['h'] >= 44 for b in p.get('btns', [])) and len(p.get('btns', [])) == 1, p.get('btns'))
            ok(t + 'the spent code is off the address bar', 'h=' not in (p.get('url') or ''), p.get('url'))
            ok(t + 'lowercase venueplay, no em dash, no "bingo"', 'VenuePlay' not in p.get('text', '') and '—' not in p.get('text', '') and 'bingo' not in p.get('text', '').lower())
            shot(r, sid, 'phone-join-%d.jpg' % w)
            r.ask(sid, 'document.getElementById("joinGo").click(); true')
            r.until(sid, '!document.getElementById("waitCam").disabled', 15)
            p = r.json(sid, SCREEN) or {}
            ok(t + 'joined: round 1 photos, 0 of 2, each team Waiting', p.get('id') == 'sWait' and 'Round 1 photos, 0 of 2' in p.get('text', '') and p.get('text', '').count('Waiting') == 2, p.get('text'))
            ok(t + 'the pass is kept on this phone (Stay signed in)', r.ask(sid, '!!localStorage.getItem("vpMark-%s")' % SESSION) is True)
            shot(r, sid, 'phone-wait-%d.jpg' % w)
            tx = p.get('text', '')
            rules = ['Check the answers', 'Take a photo of the whole sheet.', 'The whole sheet in the photo, all four corners showing.', 'Any way up is fine.', 'Flat, no hand over it.', 'Good light.']
            ok(t + 'INBOX 394, the photo screen: the Check the answers button, then "Take a photo of the whole sheet." and the four rules, a short line each', all(x in tx for x in rules) and [tx.index(x) for x in rules] == sorted(tx.index(x) for x in rules) and any(b['t'] == 'Check the answers' for b in p.get('btns', [])), tx)
            ok(t + 'the wait screen with the rules is still one screen, nothing scrolls', p.get('scroll') is False and p.get('side') is False, p)
            # INBOX 394 (Dean 14 Nov): too dark = ask for the flash. First a phone with no torch for a web page (an iPhone's Safari): use the camera's flash.
            DARK = '(function(torch){ var o=VPSheetRead.read; VPSheetRead.read=function(){ return {ok:false,reason:"too_dark",say:"Too dark to read. Turn on the flash and take it again."}; }; VPMark.torchOK=torch; VPMark.readImage({w:2,h:2,data:new Uint8ClampedArray(16)}); VPSheetRead.read=o; return true; })(%s)'
            r.ask(sid, DARK % 'false')
            r.until(sid, '!document.getElementById("sMsg").classList.contains("hidden")', 10)
            p = r.json(sid, SCREEN) or {}
            ok(t + 'INBOX 394 too dark, no torch: "Too dark to read." and the camera\'s own flash, with a Retake button (nothing guessed, nothing marked)', p.get('id') == 'sMsg' and 'Too dark to read.' in p.get('text', '') and "Use your camera's flash and take it again." in p.get('text', '') and any(b['t'] == 'Retake' for b in p.get('btns', [])) and not any('flash on' in b['t'] for b in p.get('btns', [])), p)
            shot(r, sid, 'phone-dark-%d.jpg' % w)
            # then a phone that CAN switch its torch on (Android Chrome: track.getCapabilities().torch): a Flash button, and the retake starts with the torch ON
            r.ask(sid, '(function(){ window.__torchSet=null; navigator.mediaDevices.getUserMedia=function(){ var s=document.createElement("canvas").captureStream(); var t=s.getVideoTracks()[0];'
                       ' t.getCapabilities=function(){ return {torch:true}; }; t.applyConstraints=function(c){ window.__torchSet=c; return Promise.resolve(); }; return Promise.resolve(s); }; return true; })()')
            r.ask(sid, DARK % 'true')
            r.until(sid, '!document.getElementById("sMsg").classList.contains("hidden")', 10)
            p = r.json(sid, SCREEN) or {}
            ok(t + 'INBOX 394 too dark, torch available: "Turn on the flash and take it again." with a Retake with the flash on button', 'Too dark to read.' in p.get('text', '') and 'Turn on the flash and take it again.' in p.get('text', '') and any(b['t'] == 'Retake with the flash on' for b in p.get('btns', [])) and any(b['t'] == 'Retake' for b in p.get('btns', [])), p)
            r.ask(sid, '(function(){ var b=[].slice.call(document.querySelectorAll("#msgBtns button")).filter(function(x){ return x.textContent==="Retake with the flash on"; })[0]; b.click(); return true; })()')
            r.until(sid, 'window.__torchSet!==null', 10)
            fl = r.json(sid, '(function(){ return {set: window.__torchSet, row: !document.getElementById("camFlashRow").hidden, label: document.getElementById("camFlash").textContent}; })()') or {}
            ok(t + 'INBOX 394 the retake starts with the torch ON and the camera screen has the Flash button (Flash: on)', fl.get('set') == {'advanced': [{'torch': True}]} and fl.get('row') is True and fl.get('label') == 'Flash: on', fl)
            r.ask(sid, 'document.getElementById("camBack").click(); true')
            r.until(sid, '!document.getElementById("sWait").classList.contains("hidden")', 10)

            # 3. the clean sheet
            r.ask(sid, INJECT % json.dumps(photo('clean', codes[0])))
            r.until(sid, '!document.getElementById("sRead").classList.contains("hidden")', 25)
            time.sleep(0.5)
            p = r.json(sid, SCREEN) or {}
            rows = p.get('rows') or []
            ok(t + 'the photo is read: "Sheet 01, Nan\'s Army", ten rows', 'Sheet 01, Nan\'s Army' in p.get('text', '') and len(rows) == 10, p.get('text'))
            want = ''.join(c for c in KEY['clean'])
            ok(t + 'every row reads as coloured (the key: %s)' % '/'.join(c or '-' for c in KEY['clean']), ''.join(x['on'] for x in rows) == want, [x['on'] for x in rows])
            ok(t + 'green for right, from the Worker: 8 of 10 right, question 10 (A, the answer is B) not green', sum(1 for x in rows if x['ok']) == 8 and not rows[9]['ok'] and '8 of 10 right' in p.get('text', ''), (p.get('text'), [x['ok'] for x in rows]))
            ok(t + 'nothing to check on a clean sheet', not p.get('fix') and not any(x['flag'] for x in rows))
            ok(t + 'the read: one screen, no scroll, Next sheet on screen', p.get('scroll') is False and any(b['t'] == 'Next sheet' and b['bottom'] <= h for b in p.get('btns', [])), p)
            ok(t + 'Next sheet and Retake are 44 px or more; each row 40 px or more', all(b['h'] >= 44 for b in p.get('btns', [])) and all(x['h'] >= 40 for x in rows), (p.get('btns'), [x['h'] for x in rows]))
            shot(r, sid, 'phone-read-clean-%d.jpg' % w)
            r.ask(sid, 'document.getElementById("readNext").click(); true')
            r.until(sid, '!document.getElementById("sCam").classList.contains("hidden")', 15)
            db = table(r, 'vp_trivia_answers')
            ok(t + 'Next sheet sent it: the Worker holds 9 answers for Nan\'s Army, 8 right', len(db) == 9 and sum(1 for a in db if a.get('is_correct')) == 8, len(db))
            ok(t + 'and the phone goes straight back to the camera for the next sheet', r.ask(sid, '!document.getElementById("sCam").classList.contains("hidden")') is True)

            # 4. the crossed sheet
            r.ask(sid, INJECT % json.dumps(photo('crossed', codes[1])))
            r.until(sid, '!document.getElementById("sRead").classList.contains("hidden")', 25)
            time.sleep(0.6)
            p = r.json(sid, SCREEN) or {}
            rows = p.get('rows') or []
            ok(t + 'sheet 02: the rows it is not sure of are in the gold panel', p.get('fix') is True and 'Sheet 02, Bowls Ladies' in p.get('text', ''), p.get('text'))
            ok(t + 'the panel shows the crop of the photo (ink on it)', (p.get('crop') or 0) > 20, p.get('crop'))
            ok(t + 'INBOX 394: the X on an empty box is an answer now (question 9 reads B); the two-box rows are the host\'s call', len(rows) == 9 and rows[7]['on'] == 'B' and p.get('fix') is True, [x['on'] for x in rows])
            ok(t + 'with the panel open: still one screen, no scroll', p.get('scroll') is False, p)
            shot(r, sid, 'phone-read-check-%d.jpg' % w)
            for _ in range(4):
                if r.ask(sid, '!document.getElementById("readNext").disabled') is True:
                    break
                r.ask(sid, '(function(){ var b=document.querySelector(".fix button[data-a=none]")||document.querySelector(".fix button[data-a=keep]"); if(b) b.click(); return true; })()')
                time.sleep(0.3)
            ok(t + 'the host taps an answer for each: Next sheet unlocks', r.ask(sid, '!document.getElementById("readNext").disabled') is True)
            r.ask(sid, 'document.getElementById("readNext").click(); true')
            r.until(sid, '!document.getElementById("sWait").classList.contains("hidden")', 15)
            r.until(sid, 'document.getElementById("waitH").textContent==="Every sheet is in"', 10)
            p = r.json(sid, SCREEN) or {}
            ok(t + 'every sheet in: "Every sheet is in", go back and Reveal answers', 'Every sheet is in' in p.get('text', '') and 'Reveal answers' in p.get('text', ''), p.get('text'))
            shot(r, sid, 'phone-done-%d.jpg' % w)
            cl = r.W.ask('POST', '/host/paper/round', {'game_id': GAME, 'round': 1, 'action': 'close'})
            ok(t + 'and the bar computer\'s Reveal answers now goes through', cl['body'].get('state') == 'closed', cl)
            ok(t + 'no script errors', r.ask(sid, 'window.__errs.length') == 0, r.ask(sid, 'JSON.stringify(window.__errs)'))
            r.close_tab(tid)
        finally:
            r.close()


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('paper-mark-phone-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    import rig as RIG
    run(RIG)
    print('')
    print(('%d FAILED, %d run' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
