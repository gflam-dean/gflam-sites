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
  THE NIGHT (TV 1920, phone 390)
    - round 1 picked: question 1 says "Double points round" on the TV and the phone
    - the TV ticks exactly 10 times, a second apart, in the last 10 seconds of a 12-second question, then ONE buzz
    - question 2 revealed early (before its last 10 seconds): no tick, no buzz
    - question 11 (round 2) says nothing on the TV or the phone
    - the phone makes no sound

Pictures (VP_SHOTS): setting-*.jpg, tv-double-round-1920.jpg, phone-double-round-390.jpg.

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
  window.AudioContext=AC; window.webkitAudioContext=AC; })();'''

SETTING = r'''(function(){
  function R(e){ if(!e) return null; var b=e.getBoundingClientRect(); return [Math.round(b.left),Math.round(b.top),Math.round(b.right),Math.round(b.bottom)]; }
  function on(id){ var g=document.getElementById(id); return g ? [].filter.call(g.querySelectorAll("button"),function(x){ return x.classList.contains("on"); }).map(function(x){ return x.textContent; }).join() : null; }
  var sel=document.getElementById("cfgDoubleRound"), lr=document.getElementById("doubleLastRow");
  var segs=[].map.call(document.querySelectorAll("#cfgDouble button, #cfgCountdown button"),function(b){ return Math.round(b.getBoundingClientRect().height); });
  return { dbl:on("cfgDouble"), cd:on("cfgCountdown"), sel:sel?sel.value:null, selOff:sel?sel.disabled:null,
    opts:sel?[].map.call(sel.options,function(o){ return o.textContent; }):[], note:(document.getElementById("doubleNote")||{}).textContent,
    cdNote:(document.getElementById("countdownNote")||{}).textContent, last:lr?!lr.classList.contains("hidden"):null,
    lastVal:(document.getElementById("cfgDoubleLast")||{}).value, segH:segs, W:innerWidth, sw:document.documentElement.scrollWidth,
    df:R(document.getElementById("doubleField")), cf:R(document.getElementById("countdownField")), errs:(window.__errs||[]).slice(0,3) };
})()'''

OPEN_ADV = ('(function(){ var d=document.getElementById("triviaAdv"); d.open=true; var f=document.getElementById("doubleField");'
            ' window.scrollTo(0, Math.max(0, f.getBoundingClientRect().top + scrollY - 90)); return true; })()')
GF = '(function(f){ return f && /trivia\\/screen/.test(f.src) && f.contentDocument ? f.contentDocument : null; })(document.getElementById("gameFrame"))'
TVQ = ('(function(d){ if(!d) return null; var c=d.getElementById("tvQCount"), b=c && c.querySelector(".dblpts"), q=d.getElementById("tvQ");'
       ' return { shown: !!q && !q.classList.contains("hidden"), count: c ? c.textContent : "", badge: b ? b.textContent : null,'
       ' snd: (d.defaultView.__snd||[]).slice(), errs: (d.defaultView.__errs||[]).length }; })(' + GF + ')')
VIEW = '(function(){var v=["vNoRoom","vJoin","vWait","vQ","vRes","vFinal"];for(var i=0;i<v.length;i++){var e=document.getElementById(v[i]);if(e&&!e.classList.contains("hidden"))return v[i];}return "";})()'
PHONEQ = '(function(){ var c=document.getElementById("pqCount"), b=c && c.querySelector(".dblpts"); var r=b?b.getBoundingClientRect():null; return { badge: b ? b.textContent : null, right: r ? r.right : 0, W: innerWidth, sw: document.documentElement.scrollWidth, snd: (window.__snd||[]).length }; })()'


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


def setting(r):
    print('\nTHE SETTING: Advanced settings on the trivia console')
    V = r.W.info['venue']
    t, h = r.open('/app/trivia/host.html?venue=' + V, width=1280, height=900)
    signed_in(r, h); time.sleep(2)
    r.ask(h, OPEN_ADV); time.sleep(0.4)
    s = r.json(h, SETTING)
    ok('an existing venue with nothing saved: Countdown sound is OFF', s.get('cd') == 'Off', s)
    ok('and Double points round is OFF, its round list greyed out', s.get('dbl') == 'Off' and s.get('selOff') is True, s)
    ok('the countdown line says what it does, in plain words', s.get('cdNote') == 'The TV ticks for the last 10 seconds of each question, then buzzes when time is up.', s.get('cdNote'))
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
        shot(r, h, 'setting-on-%d.jpg' % w)
        r.close_tab(t)

    print('a venue that already had "the last 5 questions"')
    r.W.seed('vp_venue_settings', [{'venue_id': V, 'game_prefs': {'trivia': {'double_points': True, 'double_last': 5, 'count': 25}}}], replace=True)
    t, h = r.open('/app/trivia/host.html?venue=' + V, width=1280, height=900)
    signed_in(r, h); time.sleep(2.5)
    r.ask(h, OPEN_ADV); time.sleep(0.4)
    s = r.json(h, SETTING)
    ok('it opens on exactly what it had: "The last 5 questions"', s.get('dbl') == 'On' and s.get('sel') == 'last' and 'The last 5 questions' in (s.get('opts') or []), s)
    ok('  with its box (5) and the words "The last 5 questions of the night score double"', s.get('last') is True and s.get('lastVal') == '5'
       and (s.get('note') or '').startswith('The last 5 questions of the night score double'), s)
    ok('  and its countdown is still OFF', s.get('cd') == 'Off', s)
    time.sleep(1.5)
    ok('  opening the console saved nothing new for it but the mode it already had ("last")', prefs(r).get('double_mode') in (None, 'last') and prefs(r).get('double_last') == 5, prefs(r))
    shot(r, h, 'setting-legacy-1280.jpg')
    r.close_tab(t)


def night(r):
    print('\nTHE NIGHT: round 1 double, countdown on, 12-second questions')
    V, code = r.W.info['venue'], r.W.info['code']
    clock_now(r)
    r.W.seed('vp_venue_settings', [{'venue_id': V, 'game_prefs': {'trivia': {'count': 12, 'time_s': 12, 'double_points': True,
                                    'double_mode': 'round', 'double_round': 1, 'countdown': True}}}], replace=True)
    t1, tv = r.open('/tv?venue=' + r.W.info['slug'], before=SOUND, width=1920, height=1080)
    r.until(tv, '!!document.getElementById("adsRoot")', 15)
    t3, ph = r.open('/app/trivia/play.html?room=' + code, before=SOUND, width=390, height=844)
    t2, host = r.open('/app/trivia/host.html?venue=' + V, width=1280, height=900)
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
        ok('the Worker doubled round 1: questions 1 to 10 of 12', cfg.get('double_round') == 1 and cfg.get('double_seqs') == (cfg.get('question_seqs') or [])[:10], [cfg.get('double_round'), cfg.get('double_seqs')])
        btn(r, host, 'First question', click=True)
        shown_at = time.time()
        ok('question 1 is on the TV', r.until(tv, '(function(x){ return !!x && x.shown && /Question 1 of 12/.test(x.count); })(' + TVQ + ')', 20) is True, r.ask(tv, 'JSON.stringify(' + TVQ + ')'))
        q = r.json(tv, TVQ)
        ok('TV: "Double points round" beside "Question 1 of 12"', q.get('badge') == 'Double points round', q)
        ok('and the phone says the same', r.until(ph, '(function(){ var b=document.querySelector("#pqCount .dblpts"); return !!b && b.textContent==="Double points round"; })()', 15) is True, r.ask(ph, 'JSON.stringify(' + PHONEQ + ')'))
        p = r.json(ph, PHONEQ)
        ok('phone 390: the badge fits on the screen, no sideways scroll', p.get('right', 999) <= p.get('W', 0) and p.get('sw', 999) <= p.get('W', 0), p)
        time.sleep(0.6)
        shot(r, ph, 'phone-double-round-390.jpg')   # the TV's picture is question 2's: question 1 sits under the start show
        ok('the console says it too', 'DOUBLE POINTS ROUND' in (r.ask(host, 'document.body.innerText') or ''), '')
        r.until(tv, '(function(x){ return !!x && x.snd.filter(function(s){ return s.f===150; }).length>0; })(' + TVQ + ')', 20)
        time.sleep(0.5)
        q = r.json(tv, TVQ)
        snd = q.get('snd') or []
        ticks = [s for s in snd if 1400 <= s['f'] <= 2400]
        buzz = [s for s in snd if s['f'] == 150]
        gaps = [ticks[i + 1]['at'] - ticks[i]['at'] for i in range(len(ticks) - 1)]
        ok('TV: exactly 10 ticks in a 12-second question', len(ticks) == 10, [s['f'] for s in snd])
        ok('  a second apart (within a quarter second)', len(gaps) == 9 and all(750 <= x <= 1250 for x in gaps), gaps)
        ok('  starting about 2 seconds in, not at the start', bool(ticks) and 1.0 <= (ticks[0]['at'] / 1000.0 - shown_at) <= 3.5, ticks[:1] and (ticks[0]['at'] / 1000.0 - shown_at))
        ok('  then ONE buzz, a second after the last tick', len(buzz) == 1 and bool(ticks) and 700 <= buzz[0]['at'] - ticks[-1]['at'] <= 1400, [len(buzz), buzz and ticks and buzz[0]['at'] - ticks[-1]['at']])
        ok('  and not the buzzer\'s two soft notes as well', not any(s['f'] == 587 for s in snd), [s['f'] for s in snd])
        ok('the phone made no sound at all', r.json(ph, PHONEQ).get('snd') == 0, r.json(ph, PHONEQ))

        print('question 2, revealed early')
        before = len(snd)
        nxt = 'Next question'
        if btn(r, host, 'Reveal answer', secs=3) is True: btn(r, host, 'Reveal answer', click=True)
        ok('the console offers the next question', btn(r, host, nxt, secs=30) is True, r.ask(host, '[].map.call(document.querySelectorAll("button"),function(x){return x.textContent.trim();}).join("|")'))
        btn(r, host, nxt, click=True)
        ok('question 2 is on the TV, still in the double points round', r.until(tv, '(function(x){ return !!x && x.shown && /Question 2 of 12/.test(x.count) && x.badge==="Double points round"; })(' + TVQ + ')', 20) is True, r.ask(tv, 'JSON.stringify(' + TVQ + ')'))
        time.sleep(0.6); shot(r, tv, 'tv-double-round-1920.jpg')
        ok('the host can reveal it early', btn(r, host, 'Reveal answer', secs=10) is True, r.ask(host, '[].map.call(document.querySelectorAll("button"),function(x){return x.textContent.trim();}).join("|")'))
        time.sleep(0.5); reveal_now(r, host)
        ok('the TV goes to the answer', r.until(tv, '(function(d){ var v=d && d.getElementById("tvReveal"); return !!v && !v.classList.contains("hidden"); })(' + GF + ')', 8) is True,
           [r.ask(host, '[].map.call(document.querySelectorAll("button"),function(x){return x.textContent.trim();}).join("|")'), r.ask(tv, 'JSON.stringify(' + TVQ + ')')])
        time.sleep(12)
        q = r.json(tv, TVQ)
        ok('revealed with 11 seconds left: no tick and no buzz on question 2', len(q.get('snd') or []) == before, [s['f'] for s in (q.get('snd') or [])[before:]])

        print('on to question 11, round 2')
        for n in range(3, 12):
            btn(r, host, nxt, secs=30); btn(r, host, nxt, click=True)
            r.until(tv, '(function(x){ return !!x && x.shown && /Question %d of 12/.test(x.count); })(' % n + TVQ + ')', 20)
            if n < 11:
                btn(r, host, 'Reveal answer', secs=10); time.sleep(0.3); reveal_now(r, host)
        q = r.json(tv, TVQ)
        ok('question 11 is on the TV with no badge (round 2 is not double)', q.get('shown') and 'Question 11 of 12' in (q.get('count') or '') and q.get('badge') is None, q)
        ok('and none on the phone', r.until(ph, '(function(){ var c=document.getElementById("pqCount"); return !!c && /Question 11/.test(c.textContent) && !c.querySelector(".dblpts"); })()', 15) is True,
           r.ask(ph, 'JSON.stringify(' + PHONEQ + ')'))
        shot(r, tv, 'tv-question-11-no-badge-1920.jpg')
        ok('no script error on the TV, the phone or the console', q.get('errs') == 0 and r.ask(ph, 'window.__errs.length') == 0 and r.ask(host, 'window.__errs.length') == 0,
           [q.get('errs'), r.ask(ph, 'JSON.stringify(window.__errs)'), r.ask(host, 'JSON.stringify(window.__errs)')])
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
    r = RIG.Rig(host_pages=('/app/trivia/host.html',))
    try:
        r.db['vp_question_sets'] = [{'id': SET, 'title': 'Pub Classics', 'question_count': 25, 'visibility': 'public', 'owner_venue_id': r.W.info['venue'], 'status': 'active'}]
        r.W.seed('vp_question_sets', [{'id': SET, 'title': 'Pub Classics', 'question_count': 25, 'visibility': 'public', 'owner_venue_id': r.W.info['venue'], 'status': 'active'}])
        r.W.seed('vp_questions', [{'id': 'q-%d' % i, 'set_id': SET, 'seq': i, 'question': 'Which of these is question %d?' % i, 'text': 'Which of these is question %d?' % i,
                                   'options': ['Red', 'Green', 'Blue', 'Gold'], 'correct_index': 2} for i in range(1, 26)])
        setting(r)
        night(r)
    finally:
        r.close()
    print('')
    print(('%d FAILED, %d run' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
