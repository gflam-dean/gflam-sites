#!/usr/bin/env python3
"""THE COUNTDOWN SOUND AND THE DOUBLE POINTS ROUND, IN A REAL ROOM (Dean, 7 Nov 2026, feedback 9 items 11 and 26).

Opens a REAL room on the browser rig (a signed-in trivia host, tv.html on the venue's link and a phone, the real
game Worker in jsc, which now saves game_prefs as the SQL does, merged) and checks:

  THE SETTING (host console, Advanced settings, at 1280, 768 and 375)
    - an existing venue with nothing saved: "Countdown sound" OFF, "Double points round" OFF
    - On, Round 2 of a 25-question night, Countdown On: saved for the venue (the Worker's copy) and still so when
      the console is opened again on another size; the note says which questions double
    - a venue that already had "the last 5 questions" opens on exactly that, with its box
    - no sideways scroll, every switch at least 44px tall, no script error
  THE NIGHT (TV 1920 and 1280, phone 390), the last round of 12 questions double, 12-second questions
    - question 1: no label, no intro; the TV starts Dean's countdown RECORDING once (default 1, the clock ticking, 8 s
      before time up), then ONE end at 0; the phone is silent (real recordings since 30 Nov 2026)
    - question 2 revealed early: the recording never starts, nothing at 0
    - before question 11 the round intro: "Round 2" with "Double points" under it, about 2.6 seconds, no clock, no
      sound; then question 11 with the pink label LEFT of "Question 11 of 12" (same size, sentence case), steady from
      the first frame (Dean, 3 Dec 2026: no white flash); the phone's label has the TV's look (pink, white words); the LAST round keeps Dean's 11 Nov words "Last round counts double" (TV) and COUNTS DOUBLE (console),
      the phone says "Counts double" (Dean, 30 Nov 2026: "Double points round" only for a round other than the last, on the
      TV and console; the phone keeps "Counts double"); the ring beats in the last three seconds
    - BOTH leaderboards are really due under that intro (1 Dec 2026): round 1's scores are written into the rig (it has no
      database views) and Q10's answer goes out once without board:false, as an older console sent it; neither the
      console's round podium nor the TV's own roll may come up over the intro
    - reduced motion: nothing moves; question 12 has the label and no second intro; the answer screen never flashes
  THE SECOND NIGHT (30 Nov 2026, review S3): 22 questions, the picker on ROUND 2 (questions 11 to 20), so the doubled
  round is NOT the last; countdown on, no speed bonus, one phone answering right on Q1, Q10, Q12, Q20 and Q21
    - the Worker doubles question_seqs[10:20]; round 1 has no label anywhere
    - the intro "Round 2 / Double points" before Q11; Q11 to Q20: TV and console say exactly "Double points round", the
      phone "Counts double"; the answer screen keeps it steady; a console reload on Q15 keeps it on both
    - Q11 runs its whole clock: the countdown recording starts once in the last 10 s and ends once at 0
    - the Worker scores Q12 and Q20 at 200, Q1, Q10 and Q21 at 100; Q21 and Q22 have no label and no intro

Pictures (VP_SHOTS): setting-*.jpg, tv-double-round-1920.jpg, phone-double-round-390.jpg, tv-round2-*.jpg, phone-round2-double-390.jpg.

Takes /tmp/vp-heavy.lock first (VP_WAIT_LOCK seconds to wait) and never clears anybody else's.

    VP_SHOTS=/some/dir python3 tools/trivia-countdown-double-in-chrome.test.py
"""
import json, os, sys, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
SHOTS = os.environ.get('VP_SHOTS', '')
SET = '33333333-3333-4333-8333-333333333333'
ran = bad = 0


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:400]))
    if not cond: bad += 1


def table(r, name):
    with r.W.lock:
        r.W.p.stdin.write(json.dumps({'table': name}) + '\n'); r.W.p.stdin.flush()
        line = r.W.p.stdout.readline()
    try: return json.loads(line).get('body') or []
    except Exception: return []


def clock_now(r):
    """The Worker's clock on today's real time: the TV counts down against the Worker's deadline with its own
    clock, so a rig Worker on its fixed day in September would have every question over before it began."""
    with r.W.lock:
        r.W.p.stdin.write(json.dumps({'now': int(time.time() * 1000)}) + '\n'); r.W.p.stdin.flush()
        r.W.p.stdout.readline()


def prefs(r):
    rows = [x for x in table(r, 'vp_venue_settings') if x.get('venue_id') == r.W.info['venue']]
    return ((rows[0].get('game_prefs') or {}).get('trivia') or {}) if rows else {}


# A recording sound card, in every frame (tv.html and its game frame): what would have played, and when.
SOUND = r'''(function(){ var L=window.__snd=[];
  function P(){ this.value=0; } P.prototype.setValueAtTime=function(v){ if(!this.value) this.value=v; };
  P.prototype.exponentialRampToValueAtTime=function(){}; P.prototype.linearRampToValueAtTime=function(){};
  function N(k){ this.k=k; this.gain=new P(); this.frequency=new P(); this.Q=new P(); }
  N.prototype.connect=function(){}; N.prototype.stop=function(){};
  N.prototype.start=function(){ if(this.k==="osc") L.push({ f:Math.round(this.frequency.value), at:Date.now() }); };
  function AC(){ this.state="running"; this.currentTime=0; this.sampleRate=8000; this.destination={}; }
  AC.prototype.createGain=function(){ return new N("g"); }; AC.prototype.createBiquadFilter=function(){ return new N("f"); };
  AC.prototype.createOscillator=function(){ return new N("osc"); }; AC.prototype.createBufferSource=function(){ return new N("b"); };
  AC.prototype.createBuffer=function(c,n){ return { getChannelData:function(){ return new Float32Array(n); } }; };
  AC.prototype.resume=function(){ return Promise.resolve(); };
  /* the countdown is a real MP3 now (30 Nov 2026): 'decoded' to a buffer as long as the file (256 kbps = 32000 bytes a second) */
  AC.prototype.decodeAudioData=function(ab, ok){ var b={ duration:(ab && ab.byteLength ? ab.byteLength/32000 : 1) }; setTimeout(function(){ ok(b); }, 0); };
  window.AudioContext=AC; window.webkitAudioContext=AC; })();'''

SETTING = r'''(function(){
  function R(e){ if(!e) return null; var b=e.getBoundingClientRect(); return [Math.round(b.left),Math.round(b.top),Math.round(b.right),Math.round(b.bottom)]; }
  function on(id){ var g=document.getElementById(id); return g ? [].filter.call(g.querySelectorAll("button"),function(x){ return x.classList.contains("on"); }).map(function(x){ return x.textContent; }).join() : null; }
  var sel=document.getElementById("cfgDoubleRound"), lr=document.getElementById("doubleLastRow");
  var segs=[].map.call(document.querySelectorAll("#cfgDouble button, #cfgCountdown button"),function(b){ return Math.round(b.getBoundingClientRect().height); });
  var grp=["cfgSpeed","cfgDouble","cfgCountdown"].map(function(id){ return R(document.getElementById(id)); });
  var labs=["cfgSpeed","cfgDouble","cfgCountdown"].map(function(id){ var f=document.getElementById(id); f=f&&f.closest(".field"); var l=f&&f.querySelector("label"); return l?l.textContent:""; });
  return { dbl:on("cfgDouble"), cd:on("cfgCountdown"), sel:sel?sel.value:null, selOff:sel?sel.disabled:null,
    opts:sel?[].map.call(sel.options,function(o){ return o.textContent; }):[], note:(document.getElementById("doubleNote")||{}).textContent,
    cdNote:(document.getElementById("countdownNote")||{}).textContent, last:lr?!lr.classList.contains("hidden"):null,
    lastVal:(document.getElementById("cfgDoubleLast")||{}).value, segH:segs, W:innerWidth, sw:document.documentElement.scrollWidth,
    grp:grp, labs:labs, df:R(document.getElementById("doubleField")), cf:R(document.getElementById("countdownField")), errs:(window.__errs||[]).slice(0,3) };
})()'''

OPEN_ADV = ('(function(){ var d=document.getElementById("triviaAdv"); d.open=true; var f=document.getElementById("doubleField");'
            ' window.scrollTo(0, Math.max(0, f.getBoundingClientRect().top + scrollY - 90)); return true; })()')
GF = '(function(f){ return f && /trivia\\/screen/.test(f.src) && f.contentDocument ? f.contentDocument : null; })(document.getElementById("gameFrame"))'
TVQ = ('(function(d){ if(!d) return null; var q=d.getElementById("tvQ"), c=d.getElementById("tvQCount"), b=q && q.querySelector(".qround .dblpts"), ri=d.getElementById("tvRoundIntro"), rw=q && q.querySelector(".ringwrap");'
       ' function R(e){ if(!e) return null; var r=e.getBoundingClientRect(); return [r.left,r.top,r.right,r.bottom]; } var w=d.defaultView, cs=c?w.getComputedStyle(c):null, bs=b?w.getComputedStyle(b):null;'
       ' var C=w.VPCountdown, lg=C ? C.log.slice() : [];'
       ' return { shown: !!q && !q.classList.contains("hidden"), tf: q ? (q.style.transform||"") : "", count: c ? c.textContent : "", badge: b ? b.textContent : null, br: R(b), cr: R(c), W: w.innerWidth,'
       ' cfs: cs ? parseFloat(cs.fontSize) : 0, bfs: bs ? parseFloat(bs.fontSize) : 0, ctt: cs ? cs.textTransform : "", cls: cs ? cs.letterSpacing : "", btt: bs ? bs.textTransform : "",'
       ' bg: bs ? bs.backgroundColor : "", fg: bs ? bs.color : "", rad: bs ? parseFloat(bs.borderTopLeftRadius) : 0, anim: bs ? bs.animationName : "", iters: bs ? bs.animationIterationCount : "",'
       ' intro: !!ri && ri.classList.contains("show") && w.getComputedStyle(ri).visibility==="visible", introText: ri ? ri.innerText.replace(/\\s+/g," ").trim() : "",'
       ' urgent: !!rw && rw.classList.contains("urgent"), ringAnim: rw ? w.getComputedStyle(rw).animationName : "",'
       ' log: lg, snd: (w.__snd||[]).slice(), errs: (w.__errs||[]).length }; })(' + GF + ')')
REVQ = ('(function(d){ if(!d) return null; var b=d.querySelector("#tvReveal .qround .dblpts"); var v=d.getElementById("tvReveal");'
        ' return { shown: !!v && !v.classList.contains("hidden"), badge: b ? b.textContent : null, anim: b ? d.defaultView.getComputedStyle(b).animationName : "" }; })(' + GF + ')')
PINK = 'rgb(255, 31, 142)'


def line_checks(tag, q):
    """Badge LEFT, "Question N of M" RIGHT, one line, both readable, pink with white words, sentence case, no pill."""
    br, cr = q.get('br'), q.get('cr')
    ok(tag + ': the double label on the left, "Question N of M" on the right of the same line',
       bool(br and cr) and br[2] < cr[0] and abs((br[1] + br[3]) / 2 - (cr[1] + cr[3]) / 2) <= 3 and br[0] < q['W'] * 0.2 and cr[2] > q['W'] * 0.8, [br, cr, q.get('W')])
    ok(tag + ': both the same size and easy to read (at least 18px)', q.get('bfs', 0) >= 18 and abs(q.get('bfs', 0) - q.get('cfs', 0)) <= 1, [q.get('bfs'), q.get('cfs')])
    ok(tag + ': venueplay pink with white words, a plain rectangle (no pill)', q.get('bg') == PINK and q.get('fg') == 'rgb(255, 255, 255)' and q.get('rad', 99) < 12, [q.get('bg'), q.get('fg'), q.get('rad')])
    ok(tag + ': sentence case, no spaced capitals, on both', q.get('ctt') == 'none' and q.get('btt') == 'none' and q.get('cls') in ('normal', '0px'), [q.get('ctt'), q.get('btt'), q.get('cls')])


def resize(r, sid, w, h):
    r.B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 1, 'mobile': False}, session=sid)
    time.sleep(0.8)


def frame_style(r, sid, css):
    """Freeze an animation at a moment, in the TV's game frame, for a still of the motion (pictures only)."""
    r.ask(sid, '(function(d){ var o=d.getElementById("__fr"); if(o) o.remove(); if(!%s) return true; var st=d.createElement("style"); st.id="__fr"; st.textContent=%s; d.head.appendChild(st); return true; })(%s)'
          % (json.dumps(bool(css)), json.dumps(css or ''), GF))
    time.sleep(0.3)


VIEW = '(function(){var v=["vNoRoom","vJoin","vWait","vQ","vRes","vFinal"];for(var i=0;i<v.length;i++){var e=document.getElementById(v[i]);if(e&&!e.classList.contains("hidden"))return v[i];}return "";})()'
PHONEQ = '(function(){ var c=document.getElementById("pqCount"), b=c && c.querySelector(".dblpts"); var r=b?b.getBoundingClientRect():null; var cs=b?getComputedStyle(b):null; return { badge: b ? b.textContent : null, right: r ? r.right : 0, W: innerWidth, bg: cs ? cs.backgroundColor : "", fg: cs ? cs.color : "", rad: cs ? parseFloat(cs.borderTopLeftRadius) : 99, anim: cs ? cs.animationName : "", fs: cs ? parseFloat(cs.fontSize) : 0, fw: cs ? cs.fontWeight : "", sw: document.documentElement.scrollWidth, snd: (window.__snd||[]).length }; })()'


def btn(r, sid, text, click=False, secs=25):
    probe = '[].filter.call(document.querySelectorAll("button"),function(x){ return x.textContent.trim()===%s && x.getBoundingClientRect().height>0; })[0]' % json.dumps(text)
    if click:
        return r.ask(sid, '(function(){ var b=%s; if(!b) return false; b.click(); return true; })()' % probe)
    return r.until(sid, '!!' + probe, secs)


def reveal_now(r, sid):
    """Reveal before the clock is out: the console asks for a second tap ("Tap again to reveal now")."""
    r.ask(sid, '(function(){ var b=document.getElementById("revealBtn"); if(!b) return false; b.click(); setTimeout(function(){ var c=document.getElementById("revealBtn"); if(c) c.click(); }, 300); return true; })()')
    time.sleep(0.8)


def signed_in(r, sid):
    return r.until(sid, 'document.readyState==="complete" && !!document.getElementById("startBtn") && !document.getElementById("startBtn").disabled', 25)


def shot(r, sid, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        r.shot(sid, os.path.join(SHOTS, name))


def group_checks(tag, s):
    """Dean, 9 Nov 2026: Speed bonus, the double points round and Countdown sound are one even group in Advanced settings: the same On/Off
    control, the same width, height and left edge. (Replayed for Sun 29: the buzzer stays in the console's Settings fold, as on 15 Nov, and the
    winners switch is gone since 10 Nov, so the group is these three.)"""
    g = s.get('grp') or []
    ok(tag + ': the three settings are there, in order', s.get('labs') == ['Speed bonus', 'Last round counts double', 'Countdown sound'], s.get('labs'))
    ok(tag + ': their On/Off switches are one even group (same left edge, width and height)', len(g) == 3 and all(x for x in g)
       and max(x[0] for x in g) - min(x[0] for x in g) <= 1 and max(x[2] - x[0] for x in g) - min(x[2] - x[0] for x in g) <= 1
       and max(x[3] - x[1] for x in g) - min(x[3] - x[1] for x in g) <= 1, g)


def setting(r):
    print('\nTHE SETTING: Advanced settings on the trivia console')
    V = r.W.info['venue']
    t, h = r.open('/app/trivia/host.html?venue=' + V, width=1280, height=900)
    signed_in(r, h); time.sleep(2)
    r.ask(h, OPEN_ADV); time.sleep(0.4)
    s = r.json(h, SETTING)
    ok('an existing venue with nothing saved: Countdown sound is OFF', s.get('cd') == 'Off', s)
    ok('and Double points round is OFF, its round list greyed out', s.get('dbl') == 'Off' and s.get('selOff') is True, s)
    ok('the countdown line says what it does, in plain words', s.get('cdNote') == 'The TV plays a countdown for the last 10 seconds of each question, ending as time runs out.', s.get('cdNote'))
    shot(r, h, 'setting-off-1280.jpg')
    r.ask(h, 'var c=document.getElementById("cfgCount"); c.value="25"; c.dispatchEvent(new Event("input")); true')
    r.ask(h, 'document.querySelector(\'#cfgDouble [data-v="on"]\').click(); true'); time.sleep(0.3)
    s = r.json(h, SETTING)
    ok('turned on: the last round by default, and a 25-question night offers rounds 1 and 2 as well', s.get('sel') == '0' and s.get('opts') == ['The last round', 'Round 1', 'Round 2'], s.get('opts'))
    ok('  the note says which questions: 21 to 25', (s.get('note') or '').startswith('The last round (questions 21 to 25) scores double'), s.get('note'))
    r.ask(h, 'var s=document.getElementById("cfgDoubleRound"); s.value="2"; s.dispatchEvent(new Event("change")); true')
    r.ask(h, 'document.querySelector(\'#cfgCountdown [data-v="on"]\').click(); true'); time.sleep(0.3)
    s = r.json(h, SETTING)
    ok('Round 2 picked: "Round 2 (questions 11 to 20) scores double"', (s.get('note') or '').startswith('Round 2 (questions 11 to 20) scores double'), s.get('note'))
    ok('Countdown sound On', s.get('cd') == 'On', s)
    saved = None
    for _ in range(40):
        saved = prefs(r)
        if saved.get('countdown') is True and saved.get('double_round') == 2: break
        time.sleep(0.25)
    ok('saved for the venue: countdown on, rounds, round 2, double points on', saved.get('countdown') is True and saved.get('double_mode') == 'round'
       and saved.get('double_round') == 2 and saved.get('double_points') is True, saved)
    group_checks('1280', r.json(h, SETTING))
    shot(r, h, 'setting-on-1280.jpg')
    r.close_tab(t)
    for w, hgt in ((768, 1024), (375, 812)):
        t, h = r.open('/app/trivia/host.html?venue=' + V, width=w, height=hgt)
        signed_in(r, h); time.sleep(2.5)
        r.ask(h, OPEN_ADV); time.sleep(0.5)
        s = r.json(h, SETTING)
        ok('%d: opened again, from the venue\'s saved setup: On, Round 2, Countdown On' % w, s.get('dbl') == 'On' and s.get('sel') == '2' and s.get('cd') == 'On', s)
        ok('%d: no sideways scroll' % w, s.get('sw', 9999) <= s.get('W', 0), [s.get('sw'), s.get('W')])
        ok('%d: every On/Off switch at least 44px tall' % w, s.get('segH') and min(s['segH']) >= 44, s.get('segH'))
        ok('%d: both settings fit the width' % w, s.get('df') and s.get('cf') and s['df'][2] <= w and s['cf'][2] <= w and s['df'][0] >= 0, [s.get('df'), s.get('cf')])
        ok('%d: no script error' % w, not s.get('errs'), s.get('errs'))
        group_checks('%d' % w, s)
        shot(r, h, 'setting-on-%d.jpg' % w)
        r.close_tab(t)

    print('a venue that already had "the last 5 questions"')
    r.W.seed('vp_venue_settings', [{'venue_id': V, 'game_prefs': {'trivia': {'double_points': True, 'double_last': 5, 'count': 25, 'speed_bonus': False, 'buzzer': True, 'buzzer_where': 'device'}}}], replace=True)
    t, h = r.open('/app/trivia/host.html?venue=' + V, width=1280, height=900)
    signed_in(r, h); time.sleep(2.5)
    r.ask(h, OPEN_ADV); time.sleep(0.4)
    s = r.json(h, SETTING)
    ok('it opens on exactly what it had: "The last 5 questions"', s.get('dbl') == 'On' and s.get('sel') == 'last' and 'The last 5 questions' in (s.get('opts') or []), s)
    ok('  with its box (5) and the words "The last 5 questions of this game score double"', s.get('last') is True and s.get('lastVal') == '5'
       and (s.get('note') or '').startswith('The last 5 questions of this game score double'), s)
    ok('  and its countdown is still OFF', s.get('cd') == 'Off', s)
    v = r.json(h, '(function(){ function on(id){ var g=document.getElementById(id); return [].filter.call(g.querySelectorAll("button"),function(x){ return x.classList.contains("on"); }).map(function(x){ return x.textContent; }).join(); }'
                  ' return [on("cfgSpeed"), on("cfgBuzzer"), (function(){ var b=document.querySelector("#cfgBuzzWhere button.on"); return b ? b.getAttribute("data-v") : ""; })()]; })()')
    ok('  the new look keeps what it had: Speed bonus Off, Buzzer sound On, playing on this device', v == ['Off', 'On', 'device'], v)
    time.sleep(1.5)
    ok('  opening the console saved nothing new for it but the mode it already had ("last")', prefs(r).get('double_mode') in (None, 'last') and prefs(r).get('double_last') == 5, prefs(r))
    shot(r, h, 'setting-legacy-1280.jpg')
    r.close_tab(t)


def night(r):
    print('\nTHE NIGHT: 12 questions, the last round (11 and 12) double, countdown on, 12-second questions')
    V, code = r.W.info['venue'], r.W.info['code']
    clock_now(r)
    r.W.seed('vp_venue_settings', [{'venue_id': V, 'game_prefs': {'trivia': {'count': 12, 'time_s': 12, 'double_points': True,
                                    'double_mode': 'round', 'double_round': 0, 'countdown': True}}}], replace=True)
    t1, tv = r.open('/tv?venue=' + r.W.info['slug'], before=SOUND, width=1920, height=1080)
    r.until(tv, '!!document.getElementById("adsRoot")', 15)
    t3, ph = r.open('/app/trivia/play.html?room=' + code, before=SOUND, width=390, height=844)
    t2, host = r.open('/app/trivia/host.html?venue=' + V, width=1280, height=900)
    nxt = 'Next question'
    BTNS = '[].map.call(document.querySelectorAll("button"),function(x){return x.textContent.trim();}).join("|")'
    try:
        signed_in(r, host); time.sleep(2.5)
        ok('the console picked up the venue\'s setup (12 questions, 12 seconds, countdown on)',
           r.ask(host, 'document.getElementById("cfgCount").value+","+document.getElementById("cfgTime").value') == '12,12', r.ask(host, 'document.getElementById("cfgCount").value+","+document.getElementById("cfgTime").value'))
        r.ask(host, 'setTimeout(function(){ document.getElementById("startBtn").click(); }, 0); true'); time.sleep(2)
        if r.ask(host, '!!document.getElementById("vpTakeover")') is True:
            r.ask(host, 'document.getElementById("vpTakeoverGo").click(); true'); time.sleep(2)
        ok('the lobby opens', r.until(host, '(function(){var e=document.getElementById("cancelLobbyBtn"); return !!e && e.style.display!=="none";})()', 15) is True,
           r.ask(host, '((document.getElementById("hostErrText")||{}).textContent||"")'))
        ok('a phone is ready for a team name', r.phone_ready(ph) is True, r.ask(ph, VIEW))
        r.ask(ph, 'document.getElementById("nameIn").value="Quiz Kids"; document.getElementById("joinBtn").click(); true')
        ok('and joins', r.until(ph, VIEW + '==="vWait"', 20) is True, r.ask(ph, VIEW))
        r.ask(host, 'setTimeout(function(){ document.getElementById("startBtn").click(); }, 0); true'); time.sleep(1)
        for _ in range(3):
            if r.ask(host, '!!document.getElementById("vpAskGo") || !!document.querySelector(".vp-ask button")') is True:
                r.ask(host, '(function(){ var b=document.getElementById("vpAskGo")||document.querySelector(".vp-ask button"); b.click(); return true; })()'); time.sleep(1)
        ok('the round starts', btn(r, host, 'First question', secs=30) is True, r.ask(host, '((document.getElementById("hostErrText")||{}).textContent||"")'))
        g = [x for x in table(r, 'vp_games') if x.get('format') == 'trivia']
        cfg = (g[-1].get('config') or {}) if g else {}
        ok('the Worker doubled the last round: questions 11 and 12, round 2, starting on question 11',
           cfg.get('double_round') == 2 and cfg.get('double_first_qi') == 11 and cfg.get('double_seqs') == (cfg.get('question_seqs') or [])[10:], [cfg.get('double_round'), cfg.get('double_first_qi'), cfg.get('double_seqs')])
        btn(r, host, 'First question', click=True)
        shown_at = time.time()
        ok('question 1 is on the TV, with no label (round 1 is not double)', r.until(tv, '(function(x){ return !!x && x.shown && /Question 1 of 12/.test(x.count) && !x.badge; })(' + TVQ + ')', 20) is True, r.ask(tv, 'JSON.stringify(' + TVQ + ')'))
        ok('  and no round intro before it', r.json(tv, TVQ).get('intro') is False, '')
        shown_at = time.time() - 0.4   # the 16 Nov start-of-game show holds the first question about 4 s, so time from when the question is up
        r.until(tv, '(function(x){ return !!x && x.log.filter(function(e){ return e.k==="end"; }).length>0; })(' + TVQ + ')', 20)
        time.sleep(0.4)
        q = r.json(tv, TVQ)
        lg = q.get('log') or []
        starts = [e for e in lg if e['k'] == 'start']
        ends = [e for e in lg if e['k'] == 'end']
        ok('TV: the countdown recording starts ONCE in a 12-second question: Dean\'s pick, default 1 (the clock ticking)', len(starts) == 1 and starts[0].get('sound') == '1', starts)
        ok('  on time, from its beginning (fetched and decoded when the question went up)', bool(starts) and starts[0].get('offset', 9) <= 0.15, starts)
        ok('  about 4 seconds in (8 s before time up), not at the start', bool(starts) and 3.0 <= (starts[0]['at'] / 1000.0 - shown_at) <= 5.5, starts[:1] and (starts[0]['at'] / 1000.0 - shown_at))
        ok('  then ONE end at 0, about 8 seconds after it started', len(ends) == 1 and bool(starts) and 7000 <= ends[0]['at'] - starts[0]['at'] <= 9000, [len(ends), ends and starts and ends[0]['at'] - starts[0]['at']])
        ok('the phone made no sound at all', r.json(ph, PHONEQ).get('snd') == 0, r.json(ph, PHONEQ))

        print('question 2, revealed early')
        played = lambda lg: [e for e in lg if e.get('k') in ('start', 'end')]   # a 'stop' as the next question goes up is the TV tidying, not a sound
        before = len(played(r.json(tv, TVQ).get('log') or []))
        if btn(r, host, 'Reveal answer', secs=3) is True: btn(r, host, 'Reveal answer', click=True)
        ok('the console offers the next question', btn(r, host, nxt, secs=30) is True, r.ask(host, BTNS))
        btn(r, host, nxt, click=True)
        ok('question 2 is on the TV', r.until(tv, '(function(x){ return !!x && x.shown && /Question 2 of 12/.test(x.count); })(' + TVQ + ')', 20) is True, r.ask(tv, 'JSON.stringify(' + TVQ + ')'))
        btn(r, host, 'Reveal answer', secs=10); time.sleep(0.3); reveal_now(r, host)
        ok('the TV goes to the answer', r.until(tv, '(function(d){ var v=d && d.getElementById("tvReveal"); return !!v && !v.classList.contains("hidden"); })(' + GF + ')', 8) is True, r.ask(host, BTNS))
        time.sleep(12)
        lg = r.json(tv, TVQ).get('log') or []
        ok('revealed with 11 seconds left: the recording never started on question 2, nothing at 0', len(played(lg)) == before, played(lg)[before:])

        print('on to question 10')
        for n in range(3, 11):
            btn(r, host, nxt, secs=30); btn(r, host, nxt, click=True)
            r.until(tv, '(function(x){ return !!x && x.shown && /Question %d of 12/.test(x.count); })(' % n + TVQ + ')', 20)
            if n == 10:
                # BOTH LEADERBOARDS MUST REALLY BE DUE UNDER THE INTRO (1 Dec 2026: two prove rows stayed green when broken).
                # (1) The scores: the console puts round 1's podium up 5.2 s after Q10's answer only with a board, and the
                #     board is the v_vp_trivia_leaderboard VIEW, which the rig's fake database never computes (tables only);
                #     written here as the live view would have it, as one-phone-a-night and real-night-dryrun do.
                # (2) The TV's own roll: today's console sends every answer with board:false (host.html, since 16 Nov), so
                #     the TV's 5.2 s roll is armed only by an answer WITHOUT it: a console tab still on the older page during
                #     a deploy, or today's console re-sending the answer when the host comes back to the tab (reassertToTv).
                #     Q10's answer goes out once the way an older console sent it, signed and on the real channel.
                gg = [x for x in table(r, 'vp_games') if x.get('format') == 'trivia']
                g10 = gg[-1] if gg else {}
                lb = [{'game_id': g10.get('id'), 'player_id': p.get('id'), 'display_name': p.get('display_name'), 'points': 300}
                      for p in table(r, 'vp_players') if p.get('session_id') == g10.get('session_id')]
                r.W.seed('v_vp_trivia_leaderboard', lb, replace=True)
                ok('round 1 has scores to show (Quiz Kids on the board), so both leaderboards are due under the intro', len(lb) == 1 and lb[0].get('display_name') == 'Quiz Kids', lb)
                ok('Q10\'s answer will go to the TV the way an older console sent it (no board:false)', r.ask(host,
                   '(function(){ var S=window.VPSign; if(!S || !S.signSend) return false; if(!S.__orig) S.__orig=S.signSend; window.__oldRev=0;'
                   ' S.signSend=function(o, raw){ if(o && o.t==="reveal" && o.board===false && !window.__oldRev){ delete o.board; window.__oldRev=1; } return S.__orig.call(S, o, raw); }; return true; })()') is True,
                   r.ask(host, 'typeof window.VPSign'))
            btn(r, host, 'Reveal answer', secs=10); time.sleep(0.3); reveal_now(r, host)
            revealed_at = time.time()
        ok('Q10\'s answer went out once without board:false, and the TV has the board under it', r.ask(host, 'window.__oldRev') == 1
           and r.until(tv, '(function(d){ var b=d && d.getElementById("tvRevBoard"); return !!b && /Quiz Kids/.test(b.textContent); })(' + GF + ')', 5) is True,
           [r.ask(host, 'window.__oldRev'), r.ask(tv, '(function(d){ var b=d && d.getElementById("tvRevBoard"); return b ? b.textContent : null; })(' + GF + ')')])
        ok('the console offers question 11', btn(r, host, nxt, secs=30) is True, r.ask(host, BTNS))
        # Watch the TV for the podium or the leaderboard coming up between Next and question 11.
        r.ask(tv, '(function(d){ if(!d) return false; var w=d.defaultView; w.__lbUp=[]; ["tvPodium","tvBoard"].forEach(function(id){ var e=d.getElementById(id); if(!e) return;'
                  ' new w.MutationObserver(function(){ if(!e.classList.contains("hidden")) w.__lbUp.push(id); }).observe(e, { attributes:true, attributeFilter:["class"] }); }); return true; })(' + GF + ')')
        # Next about 3.5 s after the reveal: the TV's own roll to the leaderboard (5.2 s) and the console's (5.2 s)
        # both fall inside the intro, which is when a host who reads the answer out loud taps Next.
        time.sleep(max(0, revealed_at + 3.5 - time.time()))

        print('the round intro, then question 11 (the double points round)')
        lg0 = len(played(r.json(tv, TVQ).get('log') or []))
        # Precondition (review of queue/games-blind-rows 1 Dec 2026, SHOULD): Next must land before the 5.2 s rolls, or the
        # clean tree goes red because the TV's own roll is armed. A slow box then says why it failed.
        ok('Next tapped inside 5 s of the answer', time.time() - revealed_at < 5.0, round(time.time() - revealed_at, 2))
        t_next = time.time()
        btn(r, host, nxt, click=True)
        ok('the TV puts up the round intro: "Round 2" with "Double points" under it', r.until(tv, '(function(x){ return !!x && x.intro; })(' + TVQ + ')', 5) is True, r.ask(tv, 'JSON.stringify(' + TVQ + ')'))
        q = r.json(tv, TVQ)
        ok('  the words are exactly "Round 2 Double points"', q.get('introText') == 'Round 2 Double points', q.get('introText'))
        ok('  and no clock is running under it: question 11 is not up yet', '11 of' not in (q.get('count') or '') or not q.get('shown'), q.get('count'))
        time.sleep(0.9); shot(r, tv, 'tv-round-intro-1920.jpg')
        time.sleep(max(0, t_next + 2.15 - time.time()))   # 5.65 s after the reveal: both leaderboard rolls (5.2 s) are past
        ok('  still up at 2.1 seconds, after both leaderboard rolls were due (the TV\'s own and the console\'s)', r.json(tv, TVQ).get('intro') is True, '')
        ok('question 11 follows, about 2.6 seconds after Next', r.until(tv, '(function(x){ return !!x && x.shown && /Question 11 of 12/.test(x.count); })(' + TVQ + ')', 10) is True, '')
        took = time.time() - t_next
        ok('  not sooner than 2 seconds (the intro is not cut short) and not later than 5', 2.0 <= took <= 5.0, took)
        lbup = r.ask(tv, '(function(d){ return d ? JSON.stringify(d.defaultView.__lbUp||null) : null; })(' + GF + ')')
        ok('  neither the console\'s round podium nor the TV\'s own leaderboard roll came up over the intro', lbup == '[]', lbup)
        # The rest of the night as before: no board, and the console's own sends.
        r.W.seed('v_vp_trivia_leaderboard', [], replace=True)
        r.ask(host, '(function(){ var S=window.VPSign; if(S && S.__orig){ S.signSend=S.__orig; delete S.__orig; } return true; })()')
        q = r.json(tv, TVQ)
        ok('  the intro is gone', q.get('intro') is False, q)
        ok('TV: the LAST round keeps "Last round counts double" on the question (Dean, 30 Nov 2026: "Double points round" is for a round other than the last)', q.get('badge') == 'Last round counts double', q)
        ok('  it is steady as the question goes up: no flash, never white (Dean, 3 Dec 2026, INBOX 1076 (2))', q.get('anim') == 'none' and q.get('bg') == PINK and q.get('fg') == 'rgb(255, 255, 255)', [q.get('anim'), q.get('bg'), q.get('fg')])
        ok('  nothing was played during the intro', len(played(q.get('log') or [])) == lg0, played(q.get('log') or [])[lg0:])
        ok('the phone says "Counts double" (Dean, 30 Nov 2026: the phone keeps it)', r.until(ph, '(function(){ var b=document.querySelector("#pqCount .dblpts"); return !!b && b.textContent==="Counts double"; })()', 15) is True, r.ask(ph, 'JSON.stringify(' + PHONEQ + ')'))
        p = r.json(ph, PHONEQ)
        ok('phone 390: the label has the TV\'s look: venueplay pink, white words, a plain rectangle, steady, large bold (Dean, 3 Dec 2026)',
           p.get('bg') == PINK and p.get('fg') == 'rgb(255, 255, 255)' and p.get('rad', 99) < 12 and p.get('anim') == 'none' and p.get('fs', 0) >= 18.66 and p.get('fw') == '800', p)
        ok('phone 390: the badge fits on the screen, no sideways scroll', p.get('right', 999) <= p.get('W', 0) and p.get('sw', 999) <= p.get('W', 0), p)
        shot(r, ph, 'phone-double-round-390.jpg')
        ok('the console says it too: COUNTS DOUBLE on the question line (the last round)', r.ask(host, '[].some.call(document.querySelectorAll(".qmeta b"),function(b){ return b.textContent==="COUNTS DOUBLE"; })') is True, '')
        line_checks('TV 1920', r.json(tv, TVQ))
        shot(r, tv, 'tv-double-round-1920.jpg')
        resize(r, tv, 1280, 720)
        line_checks('TV 1280', r.json(tv, TVQ))
        shot(r, tv, 'tv-double-round-1280.jpg')
        resize(r, tv, 1920, 1080)
        ok('the ring beats in the last three seconds, with the sound', r.until(tv, '(function(x){ return !!x && x.urgent && x.ringAnim==="ringBeat"; })(' + TVQ + ')', 12) is True, r.ask(tv, 'JSON.stringify(' + TVQ + ')'))
        r.B.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-reduced-motion', 'value': 'reduce'}]}, session=tv)
        time.sleep(0.2)
        q = r.json(tv, TVQ)
        ok('with reduced motion asked for, the ring and the label stay still', q.get('ringAnim') == 'none' and q.get('anim') == 'none', [q.get('ringAnim'), q.get('anim')])
        r.B.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-reduced-motion', 'value': 'no-preference'}]}, session=tv)
        ok('the ring stops beating at time up', r.until(tv, '(function(x){ return !!x && !x.urgent; })(' + TVQ + ')', 6) is True, '')

        print('question 12: still double, no second intro')
        btn(r, host, 'Reveal answer', secs=3); reveal_now(r, host)
        btn(r, host, nxt, secs=40); btn(r, host, nxt, click=True)
        ok('question 12 comes straight up (no intro this time)', r.until(tv, '(function(x){ return !!x && x.shown && /Question 12 of 12/.test(x.count) && x.badge==="Last round counts double"; })(' + TVQ + ')', 3) is True,
           r.ask(tv, 'JSON.stringify(' + TVQ + ')'))
        rv = None
        reveal_now(r, host)
        if r.until(tv, '(function(d){ var v=d && d.getElementById("tvReveal"); return !!v && !v.classList.contains("hidden"); })(' + GF + ')', 8) is True:
            rv = r.json(tv, REVQ)
        ok('the answer screen keeps the label, steady (it never flashes there)', bool(rv) and rv.get('badge') == 'Last round counts double' and rv.get('anim') == 'none', rv)
        q = r.json(tv, TVQ)
        ok('no script error on the TV, the phone or the console', q.get('errs') == 0 and r.ask(ph, 'window.__errs.length') == 0 and r.ask(host, 'window.__errs.length') == 0,
           [q.get('errs'), r.ask(ph, 'JSON.stringify(window.__errs)'), r.ask(host, 'JSON.stringify(window.__errs)')])
        if SHOTS:
            for i, at in enumerate(('0.06', '0.3', '0.9')):
                r.ask(tv, '(function(d){ var ri=d.getElementById("tvRoundIntro"); d.getElementById("tvRiRound").textContent="Round 2"; ri.classList.add("show"); return true; })(%s)' % GF)
                frame_style(r, tv, '@keyframes riPunchS{0%%{transform:scale(1.6);opacity:0}100%%{transform:scale(1);opacity:1}}@keyframes riUpS{0%%{transform:translateY(3cqw);opacity:0}100%%{transform:translateY(0);opacity:1}}'
                                   '.rintro.show .ri-round{animation:riPunchS .45s cubic-bezier(.2,1.4,.4,1) both!important;animation-play-state:paused!important;animation-delay:-%ss!important}'
                                   '.rintro.show .ri-sub{animation:riUpS .4s cubic-bezier(.22,1,.36,1) both!important;animation-play-state:paused!important;animation-delay:%ss!important}' % (at, '%.2f' % (0.3 - float(at))))
                shot(r, tv, 'tv-round-intro-frame-%d-1920.jpg' % (i + 1))
            frame_style(r, tv, '')
            r.ask(tv, '(function(d){ d.getElementById("tvRoundIntro").classList.remove("show"); return true; })(%s)' % GF)
            resize(r, tv, 1280, 720)
            r.ask(tv, '(function(d){ d.getElementById("tvRoundIntro").classList.add("show"); return true; })(%s)' % GF)
            time.sleep(1.0); shot(r, tv, 'tv-round-intro-1280.jpg')
            r.ask(tv, '(function(d){ d.getElementById("tvRoundIntro").classList.remove("show"); return true; })(%s)' % GF)
    finally:
        for t in (t2, t3, t1):
            try: r.close_tab(t)
            except Exception: pass


PHQ = '(function(){ var c=document.getElementById("pqCount"), b=c && c.querySelector(".dblpts"); var v=document.getElementById("vQ"); return { up: !!v && !v.classList.contains("hidden"), count: c ? c.textContent : "", badge: b ? b.textContent : null, n: document.querySelectorAll("#pAnswers .pans").length }; })()'
# the double words only: the question line also has a <b> with the answered count in it
CONSOLE_TAG = '(function(){ var b=[].filter.call(document.querySelectorAll(".qmeta b"),function(x){ return x.getBoundingClientRect().height>0 && /double/i.test(x.textContent); }); return b.map(function(x){ return x.textContent; }).join("|"); })()'


def night_round2(r):
    """A DOUBLE ROUND THAT IS NOT THE LAST ROUND (30 Nov 2026, review S3 of the games-day plan): 22 questions in rounds
    of 10, the host's picker on Round 2 (Q11 to Q20). Dean's 30 Nov words for a round other than the last: TV and console
    "Double points round", the phone "Counts double"; rounds 1 and 3 single. The first night covers the last round."""
    print('\nTHE SECOND NIGHT: 22 questions, ROUND 2 double (questions 11 to 20, not the last round), countdown on, no speed bonus')
    V, code = r.W.info['venue'], r.W.info['code']
    clock_now(r)
    r.W.seed('vp_venue_settings', [{'venue_id': V, 'game_prefs': {'trivia': {'count': 22, 'time_s': 12, 'double_points': True, 'speed_bonus': False,
                                    'double_mode': 'round', 'double_round': 2, 'countdown': True}}}], replace=True)
    t1, tv = r.open('/tv?venue=' + r.W.info['slug'], before=SOUND, width=1920, height=1080)
    r.until(tv, '!!document.getElementById("adsRoot")', 15)
    t3, ph = r.open('/app/trivia/play.html?room=' + code, before=SOUND, width=390, height=844)
    t2, host = r.open('/app/trivia/host.html?venue=' + V, width=1280, height=900)
    nxt = 'Next question'
    BTNS = '[].map.call(document.querySelectorAll("button"),function(x){return x.textContent.trim();}).join("|")'
    ANSWER_RIGHT = '(function(){ var b=[].filter.call(document.querySelectorAll("#pAnswers .pans"),function(x){ return /Blue/.test(x.textContent); })[0]; if(!b) return false; b.click(); return true; })()'
    played = lambda lg: [e for e in lg if e.get('k') in ('start', 'end')]
    on_tv = lambda n: r.until(tv, '(function(x){ return !!x && x.shown && /Question %d of 22/.test(x.count); })(' % n + TVQ + ')', 20) is True
    on_phone = lambda n: r.until(ph, '(function(x){ return x.up && x.n===4 && /Question %d of 22/.test(x.count); })(' % n + PHQ + ')', 20) is True
    answered = {}   # question number -> the Worker's points for the phone's right answer
    cfg = {}

    def go_next(n):
        btn(r, host, nxt, secs=40); btn(r, host, nxt, click=True)
        return on_tv(n)

    def answer(n):
        if on_phone(n) and r.ask(ph, ANSWER_RIGHT) is True:
            answered[n] = None
            time.sleep(0.8)

    def points(n):
        seqs = cfg.get('question_seqs') or []
        if n > len(seqs): return None
        qid = 'q-%d' % seqs[n - 1]
        rows = [a for a in table(r, 'vp_trivia_answers') if a.get('question_id') == qid]
        return rows[-1].get('points_awarded') if rows else None

    try:
        signed_in(r, host); time.sleep(2.5)
        ok('round 2: the console picked up the venue\'s setup (22 questions, 12 seconds)',
           r.ask(host, 'document.getElementById("cfgCount").value+","+document.getElementById("cfgTime").value') == '22,12', r.ask(host, 'document.getElementById("cfgCount").value+","+document.getElementById("cfgTime").value'))
        r.ask(host, 'setTimeout(function(){ document.getElementById("startBtn").click(); }, 0); true'); time.sleep(2)
        if r.ask(host, '!!document.getElementById("vpTakeover")') is True:
            r.ask(host, 'document.getElementById("vpTakeoverGo").click(); true'); time.sleep(2)
        ok('round 2: the lobby opens', r.until(host, '(function(){var e=document.getElementById("cancelLobbyBtn"); return !!e && e.style.display!=="none";})()', 15) is True,
           r.ask(host, '((document.getElementById("hostErrText")||{}).textContent||"")'))
        r.phone_ready(ph)
        r.ask(ph, 'document.getElementById("nameIn").value="Round Twos"; document.getElementById("joinBtn").click(); true')
        ok('round 2: a phone joins', r.until(ph, VIEW + '==="vWait"', 20) is True, r.ask(ph, VIEW))
        r.ask(host, 'setTimeout(function(){ document.getElementById("startBtn").click(); }, 0); true'); time.sleep(1)
        for _ in range(3):
            if r.ask(host, '!!document.getElementById("vpAskGo") || !!document.querySelector(".vp-ask button")') is True:
                r.ask(host, '(function(){ var b=document.getElementById("vpAskGo")||document.querySelector(".vp-ask button"); b.click(); return true; })()'); time.sleep(1)
        ok('round 2: the round starts', btn(r, host, 'First question', secs=30) is True, r.ask(host, '((document.getElementById("hostErrText")||{}).textContent||"")'))
        g = [x for x in table(r, 'vp_games') if x.get('format') == 'trivia']
        cfg.update((g[-1].get('config') or {}) if g else {})
        ok('round 2: the Worker doubled ROUND 2 (questions 11 to 20 of 22), not the last round',
           cfg.get('double_round') == 2 and cfg.get('double_first_qi') == 11 and len(cfg.get('question_seqs') or []) == 22
           and cfg.get('double_seqs') == (cfg.get('question_seqs') or [])[10:20], [cfg.get('double_round'), cfg.get('double_first_qi'), cfg.get('double_seqs')])

        print('round 1 (questions 1 to 10): single, revealed early')
        btn(r, host, 'First question', click=True)
        ok('round 2: question 1 on the TV with no label and no intro', r.until(tv, '(function(x){ return !!x && x.shown && /Question 1 of 22/.test(x.count) && !x.badge && !x.intro; })(' + TVQ + ')', 20) is True,
           r.ask(tv, 'JSON.stringify(' + TVQ + ')'))
        answer(1)
        tvb, phb, cob = [], [], []
        for n in range(1, 11):
            if n > 1:
                go_next(n)
                if n == 10: answer(10)
            q = r.json(tv, TVQ); tvb.append(q.get('badge')); phb.append(r.json(ph, PHQ).get('badge')); cob.append(r.ask(host, CONSOLE_TAG))
            btn(r, host, 'Reveal answer', secs=10); time.sleep(0.3); reveal_now(r, host)
            revealed_at = time.time()
        ok('round 2: round 1 (Q1 to Q10) has no label on the TV, the phone or the console', tvb == [None] * 10 and phb == [None] * 10 and all(not c for c in cob), [tvb, phb, cob])
        ok('round 2: the console offers question 11', btn(r, host, nxt, secs=30) is True, r.ask(host, BTNS))
        time.sleep(max(0, revealed_at + 3.5 - time.time()))

        print('the round intro, then question 11: round 2 doubles, with the countdown recording')
        lg0 = len(played(r.json(tv, TVQ).get('log') or []))
        t_next = time.time()
        btn(r, host, nxt, click=True)
        ok('round 2: the TV puts up the round intro before question 11', r.until(tv, '(function(x){ return !!x && x.intro; })(' + TVQ + ')', 5) is True, r.ask(tv, 'JSON.stringify(' + TVQ + ')'))
        q = r.json(tv, TVQ)
        ok('round 2:   the words are exactly "Round 2 Double points", and no question under it yet', q.get('introText') == 'Round 2 Double points' and ('11 of' not in (q.get('count') or '') or not q.get('shown')),
           [q.get('introText'), q.get('count')])
        time.sleep(0.9); shot(r, tv, 'tv-round2-intro-1920.jpg')
        ok('round 2: question 11 follows about 2.6 seconds after Next', on_tv(11), r.ask(tv, 'JSON.stringify(' + TVQ + ')'))
        shown_at = time.time()
        took = shown_at - t_next
        ok('round 2:   not sooner than 2 seconds and not later than 5', 2.0 <= took <= 5.0, took)
        q = r.json(tv, TVQ)
        ok('round 2: TV says exactly "Double points round" on question 11 (Dean, 30 Nov 2026: a round other than the last)', q.get('badge') == 'Double points round' and q.get('intro') is False, q)
        ok('round 2:   steady as the question goes up: no flash, never white (Dean, 3 Dec 2026)', q.get('anim') == 'none' and q.get('bg') == PINK and q.get('fg') == 'rgb(255, 255, 255)', [q.get('anim'), q.get('bg'), q.get('fg')])
        ok('round 2:   nothing was played during the intro', len(played(q.get('log') or [])) == lg0, played(q.get('log') or [])[lg0:])
        ok('round 2: the console says "Double points round" on the question line, not COUNTS DOUBLE', r.until(host, CONSOLE_TAG + '==="Double points round"', 10) is True, r.ask(host, CONSOLE_TAG))
        ok('round 2: the phone says "Counts double" (the phone keeps it, Dean 30 Nov 2026)', r.until(ph, '(function(x){ return x.badge==="Counts double"; })(' + PHQ + ')', 15) is True, r.ask(ph, 'JSON.stringify(' + PHQ + ')'))
        shot(r, ph, 'phone-round2-double-390.jpg')
        time.sleep(2.0)
        line_checks('round 2 TV 1920', r.json(tv, TVQ))
        shot(r, tv, 'tv-round2-double-1920.jpg')
        r.until(tv, '(function(x){ return !!x && x.log.filter(function(e){ return e.k==="end"; }).length>%d; })(' % len([e for e in (q.get('log') or []) if e.get('k') == 'end']) + TVQ + ')', 20)
        time.sleep(0.4)
        lg = played(r.json(tv, TVQ).get('log') or [])[lg0:]
        starts = [e for e in lg if e['k'] == 'start']
        ends = [e for e in lg if e['k'] == 'end']
        ok('round 2: TV: on question 11 the countdown RECORDING starts ONCE (default 1, the clock ticking), from its beginning', len(starts) == 1 and starts[0].get('sound') == '1' and starts[0].get('offset', 9) <= 0.15, starts)
        ok('round 2:   in the last 10 seconds, not at the start (2.5 to 6 s after the question went up)', bool(starts) and 2.5 <= (starts[0]['at'] / 1000.0 - shown_at) <= 6.0, starts[:1] and (starts[0]['at'] / 1000.0 - shown_at))
        ok('round 2:   then ONE end at 0, about 8 seconds after it started', len(ends) == 1 and bool(starts) and 7000 <= ends[0]['at'] - starts[0]['at'] <= 9000, [len(ends), ends and starts and ends[0]['at'] - starts[0]['at']])
        ok('round 2: the phone made no sound at all', r.json(ph, PHONEQ).get('snd') == 0, r.json(ph, PHONEQ))
        btn(r, host, 'Reveal answer', secs=15); reveal_now(r, host)
        rv = None
        if r.until(tv, '(function(d){ var v=d && d.getElementById("tvReveal"); return !!v && !v.classList.contains("hidden"); })(' + GF + ')', 12) is True:
            rv = r.json(tv, REVQ)
        ok('round 2: the answer screen keeps "Double points round", steady (it never flashes there)', bool(rv) and rv.get('badge') == 'Double points round' and rv.get('anim') == 'none', rv)

        print('questions 12 to 20: still round 2, a console reload on 15')
        tvb, phb, cob, intro = [], [], [], []
        for n in range(12, 21):
            go_next(n)
            if n in (12, 20): answer(n)
            q = r.json(tv, TVQ); tvb.append(q.get('badge')); intro.append(q.get('intro'))
            r.until(ph, '(function(x){ return /Question %d of 22/.test(x.count); })(' % n + PHQ + ')', 10)
            phb.append(r.json(ph, PHQ).get('badge')); cob.append(r.ask(host, CONSOLE_TAG))
            if n == 15:
                r.B.call('Page.reload', {}, session=host)
                time.sleep(3)
                ok('round 2: a console reload on question 15: its line still says "Double points round"', r.until(host, CONSOLE_TAG + '==="Double points round"', 30) is True,
                   [r.ask(host, CONSOLE_TAG), r.ask(host, BTNS)])
                ok('round 2:   and the TV keeps "Double points round" on question 15', (lambda x: x.get('badge') == 'Double points round' and '15 of 22' in (x.get('count') or ''))(r.json(tv, TVQ)),
                   r.ask(tv, 'JSON.stringify(' + TVQ + ')'))
            btn(r, host, 'Reveal answer', secs=15); time.sleep(0.3); reveal_now(r, host)
        ok('round 2: Q12 to Q20 all say "Double points round" on the TV, with no second intro', tvb == ['Double points round'] * 9 and not any(intro), [tvb, intro])
        ok('round 2: Q12 to Q20 all say "Counts double" on the phone', phb == ['Counts double'] * 9, phb)
        ok('round 2: Q12 to Q20 all say "Double points round" on the console, never COUNTS DOUBLE', cob == ['Double points round'] * 9, cob)

        print('round 3 (questions 21 and 22): single again')
        tvb, phb, cob, intro = [], [], [], []
        for n in (21, 22):
            go_next(n)
            if n == 21: answer(21)
            q = r.json(tv, TVQ); tvb.append(q.get('badge')); intro.append(q.get('intro'))
            r.until(ph, '(function(x){ return /Question %d of 22/.test(x.count); })(' % n + PHQ + ')', 10)
            phb.append(r.json(ph, PHQ).get('badge')); cob.append(r.ask(host, CONSOLE_TAG))
            btn(r, host, 'Reveal answer', secs=15); time.sleep(0.3); reveal_now(r, host)
        r.until(tv, '(function(d){ var v=d && d.getElementById("tvReveal"); return !!v && !v.classList.contains("hidden"); })(' + GF + ')', 8)
        rv = r.json(tv, REVQ)
        ok('round 2: Q21 and Q22 have no label anywhere (TV, phone, console) and no intro', tvb == [None, None] and phb == [None, None] and all(not c for c in cob) and not any(intro), [tvb, phb, cob, intro])
        ok('round 2:   nor on the answer screen of Q22', bool(rv) and rv.get('shown') is True and rv.get('badge') is None, rv)
        time.sleep(1.0)
        pts = dict((n, points(n)) for n in sorted(answered))
        ok('round 2: the phone answered Q1, Q10, Q12, Q20 and Q21 right', sorted(answered) == [1, 10, 12, 20, 21], sorted(answered))
        ok('round 2: the Worker scored round 1 single: Q1 and Q10 right = 100 each', pts.get(1) == 100 and pts.get(10) == 100, pts)
        ok('round 2: round 2 DOUBLE: Q12 and Q20 right = 200 each', pts.get(12) == 200 and pts.get(20) == 200, pts)
        ok('round 2: round 3 single again: Q21 right = 100', pts.get(21) == 100, pts)
        ok('round 2: no script error on the TV, the phone or the console', r.json(tv, TVQ).get('errs') == 0 and r.ask(ph, 'window.__errs.length') == 0 and r.ask(host, 'window.__errs.length') == 0,
           [r.ask(ph, 'JSON.stringify(window.__errs)'), r.ask(host, 'JSON.stringify(window.__errs)')])
    finally:
        for t in (t2, t3, t1):
            try: r.close_tab(t)
            except Exception: pass


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('trivia-countdown-double-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
    import rig as RIG
    def fresh_rig():
        r = RIG.Rig(host_pages=('/app/trivia/host.html',))
        r.db['vp_question_sets'] = [{'id': SET, 'title': 'Pub Classics', 'question_count': 25, 'visibility': 'public', 'owner_venue_id': r.W.info['venue'], 'status': 'active'}]
        r.W.seed('vp_question_sets', [{'id': SET, 'title': 'Pub Classics', 'question_count': 25, 'visibility': 'public', 'owner_venue_id': r.W.info['venue'], 'status': 'active'}])
        r.W.seed('vp_questions', [{'id': 'q-%d' % i, 'set_id': SET, 'seq': i, 'question': 'Which of these is question %d?' % i, 'text': 'Which of these is question %d?' % i,
                                   'options': ['Red', 'Green', 'Blue', 'Gold'], 'correct_index': 2} for i in range(1, 26)])
        return r
    r = fresh_rig()
    try:
        setting(r)
        night(r)
    finally:
        r.close()
    # The second night on a rig of its own (a fresh Worker and venue), so the first night's game and week never touch it.
    r = fresh_rig()
    try:
        night_round2(r)
    finally:
        r.close()
    print('')
    print(('%d FAILED, %d run' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
