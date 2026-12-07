#!/usr/bin/env python3
"""THE HOST PLAN'S HELD GAME IS GREYED ON THE CONSOLE, NOT REFUSED AFTER A TAP (queue/host-locks S1, host plan Job 4 UI).

At a venue on a trivia host's host plan (vp_host_venues, migration 235), the host's trivia and/or musical bingo start only
from the host's own login: the game Worker's venue lock (venueHostPlanHold) refuses /host/game to any other login with
words that say why. This opens each REAL console on the browser rig (signed in as the venue's own login, the real game
Worker in jsc, VPH_HOST_PLAN set on that Worker for the scene) and checks, at 390x844 with the page not scrolled:

  held      (another login, link for the game, host has a login): the start button is greyed, the lock's own words sit
            under it on screen at 390x844, 375x667 AND 320x568 (review-host-locks S1), a tap opens no session, and the
            rest of the setup is still there to use (VP_SHOTS=<dir> also saves a screenshot at each size); at 1024x768 (two
            columns) the bar is NOT pinned: it stays sticky inside the set-up column and every set-up control scrolls clear
            of it, and the 220px room is gone once the set-up block is hidden (the live console) (review-host-followups S-A1/2);
            the edge itself: pinned (fixed) at 767x1024, sticky at 768x1024 (review-host-planon-css S1)
  no login  (the host account has no login yet: VPH_LOCK_WITHOUT_LOGIN false): nothing greyed, no words, the button works
  own login (the host's own login): nothing greyed
  off       (VPH_HOST_PLAN not set, as live today): nothing greyed, even with the link in the database
  plan off  (HQ switched the host's hand billing off, plan_on false): nothing greyed (queue/host-lock-planon)

One scenario per rig (one Chrome, one page at a time). Takes /tmp/vp-heavy.lock first, as every Chrome suite does.

    python3 tools/host-plan-held-in-chrome.test.py [trivia-held|trivia-nologin|trivia-own|trivia-off|musical-held|musical-nologin ...]
"""
import json, os, re, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
ran = bad = 0
SET = '5e75e75e-0000-4000-8000-000000000003'
HOSTID = '66666666-6666-4666-8666-666666666666'
OTHER = '55555555-5555-4555-8555-555555555555'
R = None
WORDS = re.search(r"\nconst HOST_PLAN_HOLD_MSG = '([^'\n]+)';\n",
                  open(os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-game.js'), encoding='utf-8').read()).group(1)


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:500]))
    sys.stdout.flush()
    if not cond: bad += 1


def js(sid, expr): return R.ask(sid, expr)


def seed(W, games, login, flag, plan_on=True):
    with W.lock:
        W.p.stdin.write(json.dumps({'now': int(time.time() * 1000)}) + '\n'); W.p.stdin.flush(); W.p.stdout.readline()
    R.db['vp_question_sets'] = [{'id': SET, 'title': 'Pub Classics', 'question_count': 2, 'visibility': 'public', 'owner_venue_id': W.info['venue'], 'status': 'active'}]
    W.seed('vp_question_sets', R.db['vp_question_sets'])
    W.seed('vp_questions', [
        {'id': 'q-1', 'set_id': SET, 'seq': 1, 'question': 'Which colour?', 'text': 'Which colour?', 'options': ['Red', 'Green', 'Blue', 'Gold'], 'correct_index': 2},
        {'id': 'q-2', 'set_id': SET, 'seq': 2, 'question': 'Which animal?', 'text': 'Which animal?', 'options': ['Cat', 'Dog', 'Emu', 'Roo'], 'correct_index': 3}])
    for fmt in ('trivia', 'musical'):
        W.ask('POST', '/host/gaming/declare', {'venue_id': W.info['venue'], 'format': fmt, 'state': 'QLD', 'category_claimed': 'test rig'}, {})
    W.seed('vp_venue_screen', [{'venue_id': W.info['venue'], 'slug': W.info['slug'], 'slides': [], 'logo_url': None}], replace=True)
    W.seed('vp_host_venues', [{'id': 'l1', 'host_id': HOSTID, 'venue_id': W.info['venue'], 'games': games, 'status': 'active'}], replace=True)
    W.seed('vp_host_accounts', [{'id': HOSTID, 'auth_user_id': login, 'status': 'active', 'plan_on': plan_on}], replace=True)
    with W.lock:
        W.p.stdin.write(json.dumps({'env': {'VPH_HOST_PLAN': '1' if flag else None}}) + '\n'); W.p.stdin.flush(); W.p.stdout.readline()


STATE = r'''(function(){ var b=document.getElementById("startBtn"), p=document.getElementById("planHold"), bar=document.getElementById("startBar");
  function R(e){ if(!e) return null; var r=e.getBoundingClientRect(); return (r.width>0 && r.height>0) ? {top:Math.round(r.top), bottom:Math.round(r.bottom)} : null; }
  var ng=document.getElementById("newGameBtn");
  return JSON.stringify({ h:innerHeight, sy:Math.round(scrollY||0), btn:R(b), disabled: !!(b && b.disabled), text: b ? b.textContent.trim() : null,
    words: p ? p.textContent : null, shown: !!(p && p.style.display!=="none" && R(p)), wordsBox: R(p), inBar: !!(p && bar && bar.contains(p)),
    newGame: ng ? ng.disabled : null, errs: (window.__errs||[]).length }); })()'''


WIDE = r'''(function(){ var bar=document.getElementById("startBar"), col=bar && bar.closest(".console > *"), b=document.getElementById("startBtn"),
  p=document.getElementById("planHold"), side=col && col.nextElementSibling;
  function B(e){ if(!e) return null; var r=e.getBoundingClientRect(); return (r.width>0 && r.height>0) ? {l:Math.round(r.left), r:Math.round(r.right), t:Math.round(r.top), b:Math.round(r.bottom)} : null; }
  var bb=B(bar), out=[];   /* checkVisibility: a control inside the closed Advanced settings is not on screen */
  document.querySelectorAll("#setupBlock input, #setupBlock select, #setupBlock textarea, #setupBlock button, #setupBlock label").forEach(function(e){
    if(!bb || bar.contains(e) || e.offsetParent===null || (e.checkVisibility && !e.checkVisibility())) return; var r=B(e); if(!r || r.b<=0 || r.t>=innerHeight) return;
    if(r.l<bb.r-1 && r.r>bb.l+1 && r.t<bb.b-1 && r.b>bb.t+1) out.push((e.id||e.textContent.trim().slice(0,24)||e.tagName)+":"+r.t+"-"+r.b); });
  return JSON.stringify({ pos:bar?getComputedStyle(bar).position:null, bar:bb, col:B(col), side:B(side), covered:out.slice(0,8),
    disabled: !!(b && b.disabled), words: p ? p.textContent : null, btn:B(b) }); })()'''


def boxes_overlap(a, b):
    return a['l'] < b['r'] - 1 and a['r'] > b['l'] + 1 and a['t'] < b['b'] - 1 and a['b'] > b['t'] + 1


SIZES = ((390, 844), (375, 667), (320, 568))   # a normal phone, an iPhone 8 / SE 2, the smallest (iPhone SE 1st gen): review-host-locks S1


def look(host, w=390, h=844, mobile=True):
    R.B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 2 if mobile else 1, 'mobile': mobile}, session=host)
    js(host, 'window.scrollTo(0,0); true'); time.sleep(0.6)
    return R.json(host, STATE)


def shot(host, path):
    import base64
    d = R.B.call('Page.captureScreenshot', {'format': 'png'}, session=host)
    data = d.get('data') if isinstance(d, dict) else None
    if data and path:
        with open(path, 'wb') as f: f.write(base64.b64decode(data))


def scene(game, name, games, login, flag, held, plan_on=True):
    global R
    import rig
    print('\n%s: %s' % (game.upper(), name))
    page = '/app/%s/host.html' % game
    R = rig.Rig(host_pages=(page,))
    R.srv.handle_error = lambda request, client_address: None
    try:
        W = R.W
        seed(W, games, login, flag, plan_on)
        t1, tv = R.open('/tv?venue=' + W.info['slug'], width=1280, height=720)
        t2, host = R.open(page + '?venue=' + W.info['venue'], width=390, height=844)
        ok('%s: the console loads and asks /host/hosted-by' % game, R.until(host, 'document.readyState==="complete" && !!document.getElementById("startBtn")', 40) is True
           and R.until(host, 'true', 1) is True)
        for _ in range(40):
            if '/host/hosted-by' in W.calls: break
            time.sleep(0.25)
        ok('%s: the console asked /host/hosted-by (the one answer it already asks for)' % game, '/host/hosted-by' in W.calls, W.calls[-20:])
        time.sleep(2.5)
        m = look(host)
        tag = '%s %s' % (game, name)
        if held:
            ok(tag + ': the start button is greyed', m['disabled'] is True, m)
            ok(tag + ': the lock\'s own words sit under it, inside the start bar', m['shown'] and m['words'] == WORDS and m['inBar'], m)
            for (sw, sh) in SIZES:
                ms = look(host, sw, sh)
                if os.environ.get('VP_SHOTS'): shot(host, os.path.join(os.environ['VP_SHOTS'], '%s-%s-%dx%d.png' % (game, name.split(' ')[0], sw, sh)))
                ok(tag + ': at %dx%d the button and the words are on screen with the page not scrolled (button bottom %s, words bottom %s of %d)' % (
                       sw, sh, ms['btn'] and ms['btn']['bottom'], ms['wordsBox'] and ms['wordsBox']['bottom'], ms['h']),
                   bool(ms['wordsBox']) and bool(ms['btn']) and ms['sy'] == 0 and ms['btn']['top'] >= 0 and ms['wordsBox']['bottom'] <= ms['h']
                   and ms['wordsBox']['top'] >= ms['btn']['bottom'] - 1 and ms['words'] == WORDS, ms)
            look(host, 320, 568)
            reach = R.json(host, r'''(function(){ var bar=document.getElementById("startBar"), se=document.scrollingElement||document.documentElement;
              var room=se.scrollHeight-bar.offsetHeight, out=[];
              document.querySelectorAll("input,select,textarea,button,.note").forEach(function(e){ if(bar.contains(e)) return; var r=e.getBoundingClientRect();
                if(r.width>0 && r.height>0 && e.offsetParent!==null && r.bottom+scrollY>room+1) out.push((e.id||e.className||e.tagName)+":"+Math.round(r.bottom+scrollY)); });
              return JSON.stringify({fixed:getComputedStyle(bar).position, room:room, under:out.slice(0,8)}); })()''')
            ok(tag + ': at 320x568 the bar is pinned while held, and every control and note of the set-up can still be scrolled clear of it',
               reach['fixed'] == 'fixed' and reach['under'] == [], reach)
            if game == 'trivia':
                # ONE SCREEN PER MOMENT (Jobs row 233, Dean 3 Dec 2026: main buttons at the bottom RIGHT on a phone AND a tablet):
                # the trivia start bar is fixed to the window's foot at every width, its button at the bottom right; the page
                # leaves room at its end so every set-up control still scrolls clear of it.
                for (bw, bh) in ((1024, 768), (768, 1024), (767, 1024)):
                    look(host, bw, bh, mobile=False)
                    js(host, 'window.scrollTo(0,(document.scrollingElement||document.documentElement).scrollHeight); true'); time.sleep(0.4)
                    tw = R.json(host, WIDE)
                    ok(tag + ': at %dx%d the trivia start bar is fixed at the foot of the window, the button at its bottom right, the words in it, and every set-up control scrolls clear of it' % (bw, bh),
                       tw['pos'] == 'fixed' and tw['bar'] is not None and tw['bar']['b'] >= bh - 1 and tw['covered'] == [] and tw['disabled'] is True
                       and tw['words'] == WORDS and tw.get('btn') is not None and bw - tw['btn']['r'] <= 30, tw)
            else:
                # review-host-followups A S-A1: on a 1024x768 iPad or laptop the console has two columns; the held bar is
                # pinned only on a small screen, so here it stays in the set-up column's own flow (sticky, as before) and
                # never floats across the window over the set-up column or the panels beside it.
                look(host, 1024, 768, mobile=False)
                if os.environ.get('VP_SHOTS'): shot(host, os.path.join(os.environ['VP_SHOTS'], '%s-%s-1024x768.png' % (game, name.split(' ')[0])))
                wide = R.json(host, WIDE)
                ok(tag + ': at 1024x768 the held bar stays in the set-up column (not pinned to the window: %s)' % wide['pos'],
                   wide['pos'] != 'fixed' and wide['bar'] is not None and wide['col'] is not None
                   and wide['bar']['l'] >= wide['col']['l'] - 1 and wide['bar']['r'] <= wide['col']['r'] + 1 and wide['side'] is not None
                   and not boxes_overlap(wide['bar'], wide['side']), wide)
                # Sticky (as every console's bar since 12 Nov) it rides the column's foot while the set-up scrolls under it; at
                # the column's end it comes home, so every set-up control (Paper teams and the rest) can be seen clear of it.
                js(host, 'window.scrollTo(0,(document.scrollingElement||document.documentElement).scrollHeight); true'); time.sleep(0.4)
                end = R.json(host, WIDE)
                ok(tag + ': at 1024x768 every set-up control (Paper teams and the rest) scrolls clear of the held bar, the button greyed and the words in it',
                   end['pos'] != 'fixed' and end['covered'] == [] and end['disabled'] is True and end['words'] == WORDS
                   and end['side'] is not None and not boxes_overlap(end['bar'], end['side']), end)
                # review-host-planon-css S1: the edge itself. The bar is pinned below 768 wide only (one @media (max-width:767px)
                # block in vp-actionbar.css), so a breakpoint moved anywhere from 391 to 1023 is red here, not green.
                look(host, 767, 1024, mobile=False)
                e767 = R.json(host, WIDE)
                ok(tag + ': at 767x1024 (one below the edge) the held bar is pinned to the window (position %s)' % e767['pos'], e767['pos'] == 'fixed', e767)
                look(host, 768, 1024, mobile=False)
                e768 = R.json(host, WIDE)
                ok(tag + ': at 768x1024 (the edge, iPad portrait) the held bar is sticky in its column, not pinned (position %s)' % e768['pos'], e768['pos'] == 'sticky', e768)
            # review-host-followups A S-A2: the 220px room is for the set-up screen only; once the game is live
            # (#setupBlock hidden, line 909 of the trivia console) a held login watching it gets no blank end.
            look(host, 320, 568)
            room = R.json(host, r'''(function(){ var sb=document.getElementById("setupBlock"), a=getComputedStyle(document.body).paddingBottom;
              sb.classList.add("hidden"); var b=getComputedStyle(document.body).paddingBottom; sb.classList.remove("hidden");
              return JSON.stringify({setup:a, live:b, back:getComputedStyle(document.body).paddingBottom}); })()''')
            ok(tag + ': the room at the page end is only on the set-up screen (set-up %s, live console %s)' % (room['setup'], room['live']),
               room['setup'] == '220px' and room['live'] == '0px' and room['back'] == '220px', room)
            m = look(host)
            before = W.calls.count('/session') + W.calls.count('/host/game')
            js(host, '(function(){ var b=document.getElementById("startBtn"); b.disabled=false; b.click(); return true; })()')   # even forced live, a tap starts nothing
            time.sleep(1.5)
            ok(tag + ': a tap (even on a button forced live) opens no session and starts no game',
               W.calls.count('/session') + W.calls.count('/host/game') == before and look(host)['disabled'] is True, W.calls[-10:])
            other = 'setSel' if game == 'trivia' else 'patternSel'
            ok(tag + ': the rest of the setup is still there to use (%s)' % other,
               js(host, '(function(e){ return !!e && !e.disabled && e.offsetParent!==null; })(document.getElementById(%s))' % json.dumps(other)) is True)
            if game == 'musical':
                ok(tag + ': New game is greyed too', m['newGame'] is True, m)
        else:
            ok(tag + ': nothing is greyed: the start button works', m['disabled'] is False and re.search(r'^Open lobby$', m['text'] or '') is not None, m)
            ok(tag + ': no held words', not m['shown'] and (m['words'] or '') == '', m)
        ok(tag + ': no script errors on the console', m['errs'] == 0, js(host, 'JSON.stringify(window.__errs)'))
    finally:
        R.close()


RUNS = {
    'trivia-held':     lambda: scene('trivia', 'held (another login, the host has one)', ['trivia'], OTHER, True, True),
    'trivia-nologin':  lambda: scene('trivia', 'the host has no login: not held', ['trivia'], None, True, False),
    'trivia-own':      lambda: scene('trivia', 'the host\'s own login: not held', ['trivia'], rig_uid(), True, False),
    'trivia-off':      lambda: scene('trivia', 'switch off: not held', ['trivia'], OTHER, False, False),
    'trivia-planoff':  lambda: scene('trivia', 'HQ switched the host\'s plan off (plan_on false): not held', ['trivia'], OTHER, True, False, False),
    'musical-held':    lambda: scene('musical', 'held (link: trivia and musical bingo)', ['trivia', 'musical'], OTHER, True, True),
    'musical-trivia-only': lambda: scene('musical', 'link is trivia only: musical bingo is the venue\'s own', ['trivia'], OTHER, True, False),
}


def rig_uid():
    import rig
    return rig.UID


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('host-plan-held-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    which = [a for a in sys.argv[1:] if a in RUNS] or list(RUNS)
    for k in which: RUNS[k]()
    print('')
    print(('%d FAILED, %d run' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
