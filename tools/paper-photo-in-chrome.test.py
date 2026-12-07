#!/usr/bin/env python3
"""PAPER SHEETS MARKED BY PHOTO: THE BAR COMPUTER AND THE TV, IN CHROME (INBOX 276 F, 371; 13 Nov 2026).

Dean's design (reports/paper-marking-11nov, the 12 Nov redesign). On the browser rig (the real pages, the real game Worker in
jsc behind a pipe):

  1. THE TV, PENS DOWN. The trivia screen in the console's preview frame, fed t:"paperwait" (round 2 of 4, 5 of 7 sheets, host
     Sam), at 1920x1080 and 1280x720: the PENS DOWN layer shows, "Round 2 is done", "leave your sheet face up for Sam", "5 of 7"
     and a bar about 71% full; every word inside the 5% title-safe margin; nothing scrolls. With no host name it says "the host".
  2. THE CONSOLE, SWITCH OFF (the default for every venue): today's paper panel, word for word; nothing of the photo panel.
  3. THE CONSOLE, SWITCH ON, never printed: one quiet line, "Regulars without a phone? Print answer sheets", nothing else.
  4. THE CONSOLE, SWITCH ON, has printed: + Add a paper team, Print answer sheets, Scan with your phone (Take photos here at
     phone width), at 1440, 390 and 375 with nothing scrolling sideways and buttons at least 44px tall.
  5. THE WAIT at the end of a round, drawn in the live panel at 1440, 390 and 375: Round, Paper sheets in 5 of 7, Photo in /
     Waiting per team, REVEAL ANSWERS locked; 7 of 7 (one team left early) unlocks it; one screen, no scroll.

Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait) and never clears anybody else's.

    VP_SHOTS=/some/dir python3 tools/paper-photo-in-chrome.test.py
"""
import json, os, re, sys, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
SHOTS = os.environ.get('VP_SHOTS', '')
ran = bad = 0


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


# The title-safe measure, the very one tools/tv-safe-area-in-chrome.test.py uses (read from it, so the two can never differ).
_SAFE_SRC = open(os.path.join(ROOT, 'tools', 'tv-safe-area-in-chrome.test.py'), encoding='utf-8').read()
OUTSIDE = re.search(r"OUTSIDE = r'''(.*?)'''", _SAFE_SRC, re.S).group(1)

FRAME = r'''(function(){ var f=document.createElement("iframe"); f.id="tv"; f.src="/app/trivia/screen?preview=1";
  f.style.cssText="position:fixed;left:0;top:0;width:100vw;height:100vh;border:0"; document.body.appendChild(f); return true; })()'''
PENS = r'''(function(){ var f=document.getElementById("tv"), d=f&&f.contentDocument; if(!d) return null; var L=d.getElementById("tvPens"); if(!L) return {none:1};
  var vis=!L.classList.contains("hidden") && L.getBoundingClientRect().height>0, t=function(id){ var e=d.getElementById(id); return e?e.textContent:""; };
  var fill=d.getElementById("tvPensFill"), track=fill?fill.parentNode:null;
  var big=L.querySelector(".pnbig"), br=big?big.getBoundingClientRect():null;
  return {vis:vis, round:t("tvPensRound"), done:t("tvPensDone"), say:t("tvPensSay"), count:t("tvPensCount"), big:big?big.textContent:"",
    pct: (fill&&track&&track.getBoundingClientRect().width) ? Math.round(100*fill.getBoundingClientRect().width/track.getBoundingClientRect().width) : -1,
    bigH: br?Math.round(br.height):0, H: f.contentWindow.innerHeight,
    barIn: (function(){ var t=d.querySelector(".tv"), b=L.querySelector(".pnbar"); if(!t||!b) return false; var a=t.getBoundingClientRect(), c=b.getBoundingClientRect();
      return c.height>0 && c.top>=a.top-1 && c.bottom<=a.bottom+1 && c.left>=a.left-1 && c.right<=a.right+1; })(),
    scroll: d.documentElement.scrollHeight>f.contentWindow.innerHeight+1 || d.documentElement.scrollWidth>f.contentWindow.innerWidth+1}; })()'''


def post(r, sid, msg):
    r.ask(sid, 'document.getElementById("tv").contentWindow.postMessage({vpPreview:%s}, location.origin); true' % json.dumps(msg))


def tv(RIG):
    print('\n1. THE TV: PENS DOWN while the sheets are photographed')
    r = RIG.Rig()
    try:
        for (w, h) in ((1920, 1080), (1280, 720)):
            tid, sid = r.open('/__blank', width=w, height=h)
            r.until(sid, 'document.readyState==="complete"', 15)
            r.ask(sid, FRAME)
            r.until(sid, '(function(){var f=document.getElementById("tv"); try{ return f.contentDocument.readyState==="complete" && !!f.contentDocument.getElementById("tvPens"); }catch(e){ return false; }})()', 25)
            time.sleep(1.5)
            post(r, sid, {'t': 'paperwait', 'round': 2, 'rounds': 4, 'in': 5, 'of': 7, 'host': 'Sam'})
            p = r.until(sid, '(function(){var x=%s; return x && x.vis ? JSON.stringify(x) : false;})()' % PENS, 10)
            p = json.loads(p) if isinstance(p, str) else (r.json(sid, PENS) or {})
            t = '%dx%d' % (w, h)
            ok(t + ': PENS DOWN is up', p.get('vis') is True and p.get('big', '').strip().lower() == 'pens down', p)
            ok(t + ': "Round 2 of 4", "Round 2 is done"', p.get('round') == 'Round 2 of 4' and p.get('done') == 'Round 2 is done', p)
            ok(t + ': "Paper teams: leave your sheet face up for Sam."', p.get('say') == 'Paper teams: leave your sheet face up for Sam.', p)
            ok(t + ': "5 of 7" and the bar about 71% full', p.get('count') == '5 of 7' and 68 <= (p.get('pct') or 0) <= 74, p)
            ok(t + ': PENS DOWN is big (over a sixth of the screen tall)', (p.get('bigH') or 0) > (p.get('H') or 1) / 6.0, p)
            ok(t + ': nothing scrolls', p.get('scroll') is False, p)
            ok(t + ': the sheets count and its bar sit wholly on the wall (nothing cut off)', p.get('barIn') is True, p)
            time.sleep(0.6)
            o = r.json(sid, OUTSIDE) or {}
            ok(t + ': every word inside the 5% title-safe margin', (o.get('n') == 0) and (o.get('seen') or 0) > 5, o)
            shot(r, sid, 'tv-pens-%s.jpg' % t)
            post(r, sid, {'t': 'paperwait', 'round': 1, 'rounds': 4, 'in': 7, 'of': 7, 'host': ''})
            time.sleep(0.4)
            p = r.json(sid, PENS) or {}
            ok(t + ': no host name: "for the host."; 7 of 7 fills the bar', p.get('say') == 'Paper teams: leave your sheet face up for the host.' and p.get('count') == '7 of 7' and (p.get('pct') or 0) >= 97, p)
            post(r, sid, {'t': 'closed', 'round': 2, 'qi': 13, 'photo': True})
            time.sleep(0.4)
            sub = r.ask(sid, 'document.getElementById("tv").contentDocument.getElementById("tvPaperSub").textContent')
            ok(t + ': each answer held back says "once every paper sheet is photographed"', sub == 'The answers go up at the end of round 2, once every paper sheet is photographed.', sub)
            r.close_tab(tid)
    finally:
        r.close()


PANEL = r'''(function(){ var pf=document.getElementById("paperField"), pt=document.getElementById("ptField"); if(!pf||!pt) return {none:1};
  var vis=function(e){ var s=getComputedStyle(e); return s.display!=="none" && !e.classList.contains("hidden") && e.getBoundingClientRect().height>0; };
  var btns=[].slice.call(pt.querySelectorAll("button")).map(function(b){ return {t:b.textContent, h:Math.round(b.getBoundingClientRect().height)}; });
  return {old:vis(pf), photo:vis(pt), note:(document.getElementById("paperNote")||{}).textContent, text:pt.textContent.replace(/\s+/g," ").trim(), btns:btns,
    side:document.documentElement.scrollWidth>document.documentElement.clientWidth+1}; })()'''


def seed_prefs(r, trivia):
    r.W.seed('vp_venue_settings', [{'venue_id': r.W.info['venue'], 'game_prefs': {'trivia': trivia}}], replace=True)


def console(RIG):
    print('\n2-4. THE CONSOLE: the switch off, on and never printed, on and printed')
    r = RIG.Rig(host_pages=('/app/trivia/host.html',))
    try:
        V = r.W.info['venue']
        OLD_NOTE = 'Up to 10 teams a night. With paper teams playing, the answers go up at the end of the round, after the host has their sheets. A paper team counts as a player once its score goes on the leaderboard.'
        seed_prefs(r, {})
        tid, sid = r.open('/app/trivia/host.html?venue=' + V, width=1440, height=900)
        r.until(sid, '!!document.getElementById("statusText").getAttribute("data-conn")', 25); time.sleep(2)
        p = r.json(sid, PANEL) or {}
        ok('switch OFF: today\'s paper panel, word for word', p.get('old') is True and p.get('note') == OLD_NOTE, p)
        ok('switch OFF: nothing of the photo panel', p.get('photo') is False, p)
        r.close_tab(tid)

        seed_prefs(r, {'paper_photo': True})
        tid, sid = r.open('/app/trivia/host.html?venue=' + V, width=1440, height=900)
        p = r.until(sid, '(function(){var x=%s; return x.photo && x.text ? JSON.stringify(x) : false;})()' % PANEL, 25)
        p = json.loads(p) if isinstance(p, str) else (r.json(sid, PANEL) or {})
        ok('switch ON, never printed: one quiet line', p.get('text') == 'Regulars without a phone? Print answer sheets' and not p.get('btns'), p)
        ok('switch ON: today\'s typed-score panel is gone', p.get('old') is False, p)
        shot(r, sid, 'console-quiet-1440.jpg')
        r.close_tab(tid)

        seed_prefs(r, {'paper_photo': True, 'paper_printed': True, 'paper_next': 8})
        for (w, h) in ((1440, 900), (390, 844), (375, 667)):
            tid, sid = r.open('/app/trivia/host.html?venue=' + V, width=w, height=h)
            p = r.until(sid, '(function(){var x=%s; return x.photo && x.btns && x.btns.length>=3 ? JSON.stringify(x) : false;})()' % PANEL, 25)
            p = json.loads(p) if isinstance(p, str) else (r.json(sid, PANEL) or {})
            names = [b['t'] for b in (p.get('btns') or [])]
            third = 'Take photos here' if w < 700 else 'Scan with your phone'
            ok('%d: + Add a paper team, Print answer sheets, %s' % (w, third), names == ['+ Add a paper team', 'Print answer sheets', third], names)
            ok('%d: buttons at least 44px tall, nothing scrolls sideways' % w, p.get('side') is False and min([b['h'] for b in p.get('btns') or [{'h': 0}]]) >= 43.5, p)
            ok('%d: no "counts as a player" in the photo panel' % w, 'counts as a player' not in (p.get('text') or ''), p.get('text'))
            r.ask(sid, '(function(){var f=document.getElementById("ptField"); if(f) f.scrollIntoView({block:"center"}); return true;})()'); time.sleep(0.3)
            shot(r, sid, 'console-setup-%d.jpg' % w)
            if w == 1440:
                r.ask(sid, '[].slice.call(document.querySelectorAll("#ptField button")).filter(function(b){return b.textContent==="+ Add a paper team";})[0].click(); true')
                m = r.until(sid, '(function(){var n=document.getElementById("ptNo"), t=document.getElementById("ptName"); return !!(n&&t);})()', 10)
                ok('1440: + Add a paper team asks for the sheet number and the team name', m is True, m)
                shot(r, sid, 'console-add-1440.jpg')
                r.ask(sid, '(function(){var b=[].slice.call(document.querySelectorAll(".vp-modal button")).filter(function(x){return x.textContent==="Cancel";})[0]; if(b) b.click(); return true;})()')
            ok('%d: no script errors' % w, r.ask(sid, 'window.__errs.length') == 0, r.ask(sid, 'JSON.stringify(window.__errs)'))
            r.close_tab(tid)

        print('\n5. THE WAIT: Reveal answers locked until every sheet is in')
        TEAMS = [("Nan's Army", 3, True), ('The Quizzly Bears', 7, True), ('Bowls Ladies', 8, False), ('Kev and Co', 11, True),
                 ('Table 9 Ladies', 12, True), ('The Old Boys', 14, False), ('Darts Team', 15, True)]
        five = [{'key': str(n), 'name': nm, 'no': n, 'in': i, 'dropped': False} for (nm, n, i) in TEAMS]
        seven = [dict(t, dropped=(not t['in'])) for t in five]
        WAIT = r'''(function(){ var b=document.getElementById("runBody"); if(!b) return null; var rv=[].slice.call(b.querySelectorAll("button")).filter(function(x){return /reveal answers/i.test(x.textContent);})[0];
          var top=b.getBoundingClientRect().top+scrollY;
          var vs=[].slice.call(b.querySelectorAll(".ptstats .v"));
          return {stats:vs.map(function(v){return v.textContent;}), clipped:vs.filter(function(v){return v.scrollWidth>v.clientWidth+1;}).length, text:b.textContent.replace(/\s+/g," "), reveal:rv?{dis:rv.disabled, h:Math.round(rv.getBoundingClientRect().height)}:null,
            rows:b.querySelectorAll(".ptteam").length, scroll:document.documentElement.scrollHeight-innerHeight, side:document.documentElement.scrollWidth>document.documentElement.clientWidth+1,
            fits:(b.getBoundingClientRect().bottom<=innerHeight+1)}; })()'''
        for (w, h) in ((1440, 900), (390, 844), (375, 812)):
            tid, sid = r.open('/app/trivia/host.html?venue=' + V, width=w, height=h)
            r.until(sid, '!!window.VPPaperPhoto && !!document.getElementById("runBody")', 25); time.sleep(1.5)
            # the live panel, as the console shows it at the end of a round (setup hidden, live shown), fed the Worker's answer
            draw = '''(function(m){ document.getElementById("setupBlock").classList.add("hidden"); document.getElementById("liveBlock").classList.remove("hidden");
              VPPaperPhoto._setModel(m); var b=document.getElementById("runBody"); b.innerHTML=""; VPPaperPhoto.renderWait(b); window.scrollTo(0,0); return true; })(%s)'''
            r.ask(sid, draw % json.dumps({'state': 'open', 'round': 1, 'teams': five}))
            time.sleep(0.4)
            p = r.json(sid, WAIT) or {}
            ok('%d: Round 1 of 4, paper sheets in 5 of 7, phone teams locked' % w, (p.get('stats') or [])[:2] == ['1 of 4', '5 of 7'] and 'locked' in ((p.get('stats') or ['', '', ''])[2]), p.get('stats'))
            ok('%d: no number is cut off in its box' % w, p.get('clipped') == 0, p)
            ok('%d: Photo in / Waiting per team' % w, p.get('rows') == 7 and 'Photo in' in (p.get('text') or '') and 'Waiting' in (p.get('text') or ''), p)
            ok('%d: REVEAL ANSWERS is locked at 5 of 7' % w, (p.get('reveal') or {}).get('dis') is True, p)
            ok('%d: "A team left early?" is offered' % w, 'A team left early?' in (p.get('text') or ''), p.get('text'))
            ok('%d: nothing scrolls sideways' % w, p.get('side') is False, p)
            shot(r, sid, 'console-wait-%d.jpg' % w)
            r.ask(sid, draw % json.dumps({'state': 'open', 'round': 1, 'teams': seven}))
            time.sleep(0.4)
            p = r.json(sid, WAIT) or {}
            ok('%d: every sheet in (two left early): REVEAL ANSWERS unlocks' % w, (p.get('reveal') or {}).get('dis') is False and 'Every sheet is in.' in (p.get('text') or ''), p)
            ok('%d: Reveal answers at least 44px tall' % w, ((p.get('reveal') or {}).get('h') or 0) >= 43.5, p)
            shot(r, sid, 'console-reveal-%d.jpg' % w)
            ok('%d: no script errors' % w, r.ask(sid, 'window.__errs.length') == 0, r.ask(sid, 'JSON.stringify(window.__errs)'))
            r.close_tab(tid)
    finally:
        r.close()


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('paper-photo-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    import rig as RIG
    tv(RIG)
    console(RIG)
    print('')
    print(('%d FAILED, %d run' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
