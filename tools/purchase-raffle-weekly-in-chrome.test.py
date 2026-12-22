#!/usr/bin/env python3
"""THE WEEKLY PRIZE DRAW PLUS A GRAND PRIZE, PLAYED IN REAL BROWSERS (2 Dec 2026, Stewart / Deepwater, migration 251).

Real Chrome, the shipped pages (venueplay/app/purchase-raffle/ and the TV at /tv, which shows members/screen.html in its
frame), the REAL game Worker in jsc (tools/browser-rig/), a fake database. A NSW test venue (never a real one). Two TVs
(1920x1080 and 1280x720), a bar tablet, a bar phone, a second console, a 360 phone for the set-up.

  set up        weekly shape chosen on the page (the shape is ALWAYS sent: single before, weekly_grand after the tick);
                close date + time; weekly day / time / prize; grand prize; the 360 set-up fits with the weekly block open;
                NSW: $800 in prizes shows no note, $25,000 shows "Check the rules for prizes over $10,000." and still saves;
                the terms show clause 6 (6 weekly draws) and the weekly clause 9 before Start and after
  the cut       entries made before the weekly time are IN (one a second before), one made AT the time is OUT,
                one made after the time and before the late press is OUT (the pool is cut at the set time)
  week 1        before its time: no button, the route refuses with the words; at its time: confirm words, TV top label
                "Weekly draw" then the eyebrow "Weekly draw winner" on both TVs (measured: one line, inside the screen,
                with a long weekly prize name), console "Weekly winner"; a second press from a stale second console is
                refused (409, "already drawn") and the page says so; Redraw with a reason: Ready again, redrawn winner out
  week 2        a failed read (rig fault: 500 on the draws read) says "Try again" and draws nothing; then drawn with the
                week-1 winner still in the pool (stay in by default)
  locks         a venue login cannot edit the started weekly raffle (page locked; a forced Save is refused with the words);
                HQ sees both shape radios disabled, a forced shape change is refused, the "stay in" change is refused
                after a weekly draw, and HQ moving the close with a reason saves and the raffle is STILL weekly
  grand         HQ closes entries; week 3 is owed, so the grand button is shut ("Draw the weekly prizes first", the owed
                week listed, its own "Draw week of ..." button; fits at 360) and the grand draw route answers 409 with the
                words and weekly_owed (clause 9: every weekly draw with entries is made first); week 3 is drawn late from
                the entries before its time; then the grand opens and draws (confirm "Draw now?", no warning); TV "Grand
                prize" / "Grand prize winner"; weekly winners in the grand pool; after it no week can be drawn again
  record        the draw-record download: a failed read shows "Try again" and saves NO file; then the file has the
                "(weekly draw, date)" rows and the grand row
  one draw      a fresh one-draw raffle still works end to end: shape "single" sent, no weekly block, clause 9 the
                one-draw version, the TV top label stays "Purchase raffle", eyebrow "Our winner", console "Winner"

Clocks: the Worker's clock is set per scene ({now}); the pages keep real time. The weekly times are 17, 10 and 3 days ago
(entries are added with the Worker's clock on those days), so the grand draw happens at real time after HQ closes.
Test hooks (opt-in, tools/browser-rig/worker-stdio.js): {rigAdmin} = an HQ login, {rigFault} = a database read that fails.

Screenshots: VP_SHOTS=<folder>.

    python3 tools/purchase-raffle-weekly-in-chrome.test.py
"""
import csv, datetime, io, json, os, re, sys, time, zoneinfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
import rig  # noqa: E402

ran = bad = 0
def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:500]))
    if not cond: bad += 1

SHOTS = os.environ.get('VP_SHOTS', '')
if SHOTS: os.makedirs(SHOTS, exist_ok=True)

R = rig.Rig()
W = R.W
def line(obj):
    with W.lock:
        W.p.stdin.write(json.dumps(obj) + '\n'); W.p.stdin.flush()
        return json.loads(W.p.stdout.readline())
VENUE = W.info['venue']
def now_ms(): return int(time.time() * 1000)
def clock(ms): line({'now': int(ms)})
clock(now_ms())

# ---- the dates, from the venue's own day (Sydney), worked out once ----
SYD = zoneinfo.ZoneInfo('Australia/Sydney')
# Every date below is worked out ONCE from the venue's day. A run that crossed Sydney midnight would mix two days (the
# Sunday gate runs overnight), so a start in the last 3 minutes of the day waits for the new day first (at most 3 min).
while datetime.datetime.now(SYD).hour == 23 and datetime.datetime.now(SYD).minute >= 57:
    time.sleep(5)
D = datetime.datetime.now(SYD).date()
def day(k): return (D + datetime.timedelta(days=k)).isoformat()
def at(k, hh, mm=0, ss=0):
    d = D + datetime.timedelta(days=k)
    return int(datetime.datetime(d.year, d.month, d.day, hh, mm, ss, tzinfo=SYD).timestamp() * 1000)
def iso_ms(s): return 0 if not s else int(datetime.datetime.fromisoformat(str(s).replace('Z', '+00:00')).timestamp() * 1000)
JSDOW = ((D - datetime.timedelta(days=3)).weekday() + 1) % 7     # the weekday of 3 days ago, Sunday = 0 as the page's dropdown
W1, W2, W3 = day(-17), day(-10), day(-3)                        # the first chosen weekday on or after the start (21 days ago)
WEEKS6 = [W1, W2, W3, day(4), day(11), day(18)]                 # entries close day(20) at 9:30 pm: 6 weekly draws
NAME = 'Deepwater Weekly Test Raffle'
LONGPRIZE = 'A $50 bar tab and a jug of the house lager for the whole table'
CL9W = ('9. If the winner of a weekly draw or of the grand prize draw cannot be contacted within 14 days, or is not eligible, that prize is '
        'redrawn at the same place, at the same time of day, 14 days after that draw, from the entries that were in that draw. Each weekly '
        'draw with entries is made before the grand prize draw. A weekly draw made after its set time is drawn from the entries earned up '
        'to its set time. If there are no entries in a week\'s draw, there is no draw that week and that week\'s prize is not given.')
CL9S = '9. If a winner cannot be contacted within 14 days, or is not eligible, the prize is redrawn at the same place at the same time 14 days after the draw.'
NSW_NOTE = 'Check the rules for prizes over $10,000.'

def world():
    line({'seed': 'vp_venues', 'replace': True, 'rows': [{'id': VENUE, 'name': 'Deepwater Hotel', 'slug': W.info['slug'], 'status': 'active',
          'join_code': W.info['code'], 'au_state': 'NSW', 'postcode': '2371', 'timezone': 'Australia/Sydney', 'purchase_raffle_on': True, 'max_players': 100}]})
    line({'seed': 'vp_venue_staff', 'rows': [{'id': 'staff-1', 'display_name': 'Sarah'}], 'replace': True})
    line({'seed': 'vp_venue_settings', 'rows': [{'venue_id': VENUE, 'collect_first_name': True, 'collect_last_name': True, 'collect_email': False,
          'collect_postcode': False, 'collect_marketing_optin': False}], 'replace': True})
    for t in ('vp_captures', 'vp_purchase_raffles', 'vp_purchase_raffle_entrants', 'vp_purchase_raffle_entries', 'vp_purchase_raffle_draws', 'vp_admin_audit'):
        line({'seed': t, 'rows': [], 'replace': True})
world()
R.db['vp_venues'][0].update({'name': 'Deepwater Hotel', 'timezone': 'Australia/Sydney', 'au_state': 'NSW', 'postcode': '2371'})

def js(sid, expr, wait=8): return R.ask(sid, expr, wait)
def click(sid, sel): return js(sid, '(function(){var e=document.querySelector(%s); if(!e) return "missing"; e.click(); return true;})()' % json.dumps(sel))
def setv(sid, sel, v): return js(sid, '(function(){var e=document.querySelector(%s); if(!e) return "missing"; e.value=%s; e.dispatchEvent(new Event("input",{bubbles:true})); e.dispatchEvent(new Event("change",{bubbles:true})); return true;})()' % (json.dumps(sel), json.dumps(v)))
def visible(sel): return '(function(){var e=document.querySelector(%s); return !!e && e.getBoundingClientRect().width>0 && getComputedStyle(e).display!=="none";})()' % json.dumps(sel)
def text(sid, sel): return js(sid, '(function(){var e=document.querySelector(%s); return e?e.textContent.trim():null;})()' % json.dumps(sel))
def shot(sid, name):
    if SHOTS: time.sleep(0.4); R.shot(sid, os.path.join(SHOTS, name))
def keypad(sid, digits):
    for d in digits: click(sid, '.key[data-k="%s"]' % d)
def errs(sid): return js(sid, 'JSON.stringify(window.__errs||[])')
def table(t): return line({'table': t})['body'] or []
def raffle(): return (table('vp_purchase_raffles') or [{}])[-1]
def draws(): return table('vp_purchase_raffle_draws')
def tab(sid, t):
    click(sid, '#tabs button[data-tab="%s"]' % t); R.until(sid, visible('#tab-' + t), 10)
def reload(sid, t=None):
    # the old page carries a marker, so the wait below can only be answered by the NEW page (no fixed sleep)
    js(sid, 'window.__vpOldPage=1; location.reload(); void 0')
    R.until(sid, '!window.__vpOldPage && document.readyState==="complete" && ' + visible('#mainView') + ' && (' + visible('#barReady') + ' || ' + visible('#noRaffle') + ')', 60)
    if t: tab(sid, t)
def ask_text(sid): R.until(sid, visible('#vpAsk'), 10); return text(sid, '#vpAsk') or ''
def ask_yes(sid): R.until(sid, visible('#vpAsk'), 10); click(sid, '#vpAskGo')
def state(): return W.ask('POST', '/host/praffle/state', {'venue_id': VENUE})['body'] or {}
def week_at(wk):
    got = [w for w in (state().get('weekly') or []) if w['week'] == wk]
    if got: return got[0]['at']
    # no such week on the Worker (the schedule check above is already red): carry on with the time it should have had
    return datetime.datetime.fromtimestamp(at((datetime.date.fromisoformat(wk) - D).days, 19) / 1000, datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')
def admin(on): line({'rigAdmin': bool(on)})
def fault(match):
    line({'rigFault': {'match': match, 'status': 500, 'body': {'message': 'upstream connect error or disconnect/reset before headers'}} if match else None})
DRAWS_READ = r'vp_purchase_raffle_draws\?.*select=[^&]*round'     # the reads that name migration 251's round column

# Every body the page sends to /host/praffle/save (preview or save), so the suite can see the shape is always said.
SAVES = '''(function(){ window.__saves=[]; var f=window.fetch; window.fetch=function(u,o){ try{ if(/\\/host\\/praffle\\/save/.test(String(u))) window.__saves.push(JSON.parse(o.body)); }catch(e){}
  return f.apply(this, arguments); }; })();'''
# The draw-record download: which file names the browser was handed, and what was in them. The real anchor click is kept off.
# __blobs counts every file made for the browser AT the moment it is made (any save path needs one), __csv is its text.
DL = '''(function(){ window.__dl=[]; window.__csv=null; window.__blobs=0; HTMLAnchorElement.prototype.click=function(){ window.__dl.push(this.download); };
  var c=URL.createObjectURL; URL.createObjectURL=function(b){ window.__blobs++; try{ b.text().then(function(t){ window.__csv=t; }); }catch(e){} return c.call(URL,b); }; })();'''
# THE SPIN, HELD BY THE TEST (flake-proofing, 2 Dec): the console shows its winner 6 s after Draw (a setTimeout whose body calls
# tvWinner()). With __holdSpin on, that one timer is kept back until __releaseSpin(), so the TVs' "drawing" label is read with
# no race against the 6 s spin (on the first draw the TV must load the members screen, say hello and be answered inside it).
# Off unless a scene turns it on; every other timer passes straight through.
HOLD = '''(function(){ window.__holdSpin=false; window.__held=[]; var st=window.setTimeout;
  window.setTimeout=function(fn){ if(window.__holdSpin && typeof fn==="function" && /tvWinner\(\)/.test(String(fn))){ window.__held.push(fn); return 0; } return st.apply(this, arguments); };
  window.__releaseSpin=function(){ window.__holdSpin=false; var h=window.__held; window.__held=[]; h.forEach(function(f){ st(f, 0); }); return h.length; }; })();'''
# A fetch counter, so "the page has finished loading after the draw" is a state the suite can wait for.
# __stateDone counts the page's own state reads (/host/praffle/state) that have come back.
INFLIGHT = '''(function(){ window.__inflight=0; window.__stateDone=0; window.__stateAtRelease=0; var f=window.fetch; window.fetch=function(u){ window.__inflight++;
  var isState=/\\/host\\/praffle\\/state/.test(String(u));
  return f.apply(this, arguments).then(function(r){ window.__inflight--; if(isState) window.__stateDone++; return r; }, function(e){ window.__inflight--; throw e; }); }; })();'''

# ---- the TV, inside /tv's game frame ----
FRAME = ('(function(){var f=document.getElementById("gameFrame"); if(!f||f.style.display==="none"||!/\\/app\\/members\\/screen/.test(f.src||"")) return null;'
         ' var d=f.contentDocument; if(!d||!d.body) return null; var w=f.contentWindow;'
         ' function vis(id){var e=d.getElementById(id); return !!e && e.getBoundingClientRect().width>0 && w.getComputedStyle(e).display!=="none";}'
         ' function txt(id){var e=d.getElementById(id); return e?e.textContent.trim():"";}'
         # FIT: the label is one line, inside the screen, and nothing on the layer runs off the screen or scrolls.
         ' function box(e){var r=e.getBoundingClientRect(), cs=w.getComputedStyle(e), fs=parseFloat(cs.fontSize);'
         '   return {lines:e.getClientRects().length, h:Math.round(r.height*10)/10, fs:fs, l:r.left, r:r.right, t:r.top, b:r.bottom, W:w.innerWidth, H:w.innerHeight,'
         '     sw:e.scrollWidth, cw:e.clientWidth, dsw:d.documentElement.scrollWidth, dsh:d.documentElement.scrollHeight};}'
         ' function fits(b){ return b.lines===1 && b.h<=b.fs*1.6 && b.l>=0 && b.t>=0 && b.r<=b.W+0.5 && b.b<=b.H+0.5 && (b.cw===0 || b.sw<=b.cw+1) && b.dsw<=b.W+1 && b.dsh<=b.H+1; }'
         ' function layerFits(id){ var out=[]; d.getElementById(id).querySelectorAll("*").forEach(function(e){ var r=e.getBoundingClientRect(); if(r.width<1||r.height<1) return;'
         '   for(var p=e;p&&p!==d.body;p=p.parentElement){ var s=w.getComputedStyle(p); if(s.display==="none"||s.visibility==="hidden") return; }'
         '   if(r.left<-0.5||r.top<-0.5||r.right>w.innerWidth+0.5||r.bottom>w.innerHeight+0.5) out.push((e.id||e.className)+":"+Math.round(r.left)+","+Math.round(r.top)+","+Math.round(r.right)+","+Math.round(r.bottom)); });'
         '   return out; }'
         # the POSITIVE CONTROL: the same measure on a copy of the label with a very long text must say it does NOT fit
         ' function longFits(id){ var e=d.getElementById(id), c=e.cloneNode(true); c.id=""; c.textContent=new Array(41).join("Weekly draw winner "); e.parentNode.appendChild(c); var b=box(c); c.remove(); return fits(b); }'
         ' return (%s);})()')
def tv(expr): return FRAME % expr
TVFRAME_INFO = '(function(){var f=document.getElementById("gameFrame"); return f?[f.style.display,f.src].join(" "):"no frame";})()'

def watch_tvs(tvs, expr, secs=40):
    """Poll every TV in turn until each has answered `expr` truthy (a draw's spin lasts 6 s, so the TVs are read in one loop)."""
    got, end = {}, time.time() + secs
    while time.time() < end and len(got) < len(tvs):
        for nm, s in tvs:
            if nm in got: continue
            v = js(s, tv(expr), 4)
            if v and v != 'HUNG': got[nm] = v
        time.sleep(0.2)
    return got

def tv_label_checks(tvs, layer, label_id, want, what):
    """`want` on the label line of every TV, measured. Reads the label while its layer is up."""
    expr = 'vis(%s) && txt(%s)===%s ? JSON.stringify({b:box(d.getElementById(%s)), f:fits(box(d.getElementById(%s))), layer:layerFits(%s), long:longFits(%s)}) : null' % (
        json.dumps(layer), json.dumps(label_id), json.dumps(want), json.dumps(label_id), json.dumps(label_id), json.dumps(layer), json.dumps(label_id))
    got = watch_tvs(tvs, expr)
    for nm, s in tvs:
        g = json.loads(got[nm]) if nm in got else None
        ok('%s: %s reads "%s"' % (nm, what, want), g is not None, [js(s, TVFRAME_INFO), js(s, tv('[txt("drawTop"), txt("winEye"), vis("tvDraw"), vis("tvWin")]'))])
        ok('%s: "%s" fits on its label line: one line, inside the screen, no scroll, nothing on the screen runs off it' % (nm, want),
           bool(g) and g['f'] is True and g['layer'] == [], g)
        ok('%s: the fit measure is live: the same label with a very long text is caught as NOT fitting' % nm, bool(g) and g['long'] is False, g)

def hold_spin(sid): js(sid, 'window.__holdSpin=true; window.__held=[]; void 0')
def drawing_label_checks(sid, tvs, want, what):
    """The drawing top label on every TV while the console's spin is HELD (HOLD above), then the spin is let go. Waits on
    the TVs (up to 40 s, inside the members screen's own 51 s no-winner guard), never on the 6 s spin."""
    tv_label_checks(tvs, 'tvDraw', 'drawTop', want, what)
    ok('%s: the spin was held for that read, the console\'s winner step caught and kept back (no race against the 6 s spin)' % what,
       R.until(sid, 'window.__held.length===1', 30) is True, js(sid, 'window.__held.length'))
    js(sid, 'window.__stateAtRelease=window.__stateDone; window.__releaseSpin()')
def after_draw_loaded(sid, who):
    """The ready marker after a draw: the winner card is up, the page's state read made AFTER the spin was let go has come
    back (the load() whose end sets any warning), the draw list names the winner, no request is in flight, and the
    message line has stopped changing for 1.5 s."""
    up = R.until(sid, visible('#winnerCard') + ' && window.__stateDone>window.__stateAtRelease && window.__inflight===0'
                 ' && (document.getElementById("drawHist").textContent||"").indexOf(%s)>=0' % json.dumps(who or '?'), 30) is True
    st = R.settled(sid, '[window.__inflight, window.__stateDone, document.getElementById("drawMsg").textContent].join("|")', 20, 1.5)
    return up and st not in (False, 'HUNG') and str(st).startswith('0|')
def wait_for(fn, secs=30):
    """Poll a Python condition (a database read) until it holds; True or False, never a fixed sleep."""
    end = time.time() + secs
    while time.time() < end:
        try:
            if fn(): return True
        except Exception: pass
        time.sleep(0.25)
    return False
ANN, BOB, CAT, DAN, EVE = '0412000111', '0412345678', '0400111222', '0400333444', '0400555666'
def enter_route(ph, first, last):
    return W.ask('POST', '/host/praffle/enter', {'venue_id': VENUE, 'raffle_id': raffle()['id'], 'phone': ph, 'again': True,
                 'person': {'first_name': first, 'last_name': last, 'marketing_opt_in': False}})
def ent_by_phone():
    m = {}
    for p in table('vp_purchase_raffle_entrants'): m[p['phone']] = p['id']
    return m
def live_entries(): return [e for e in table('vp_purchase_raffle_entries') if not e.get('voided_at')]

try:
    # ======================= SET UP (a venue login, on the bar tablet) =======================
    print('set up: the weekly shape, the dates, the NSW note, the terms before Start')
    admin(False)
    tid, sid = R.open('/app/purchase-raffle/', before=SAVES + DL + HOLD + INFLIGHT, width=1180, height=860)
    ok('the page loads with the switch on and no raffle yet', R.until(sid, visible('#noRaffle'), 60) is True, text(sid, 'body'))
    tab(sid, 'setup')
    ok('one draw is the default: the weekly block is hidden and the prizes read "Prizes, in the order they are drawn"',
       js(sid, 'document.getElementById("sShapeOne").checked && !document.getElementById("sShapeWeekly").checked') is True
       and js(sid, visible('#weeklyWrap')) is False and text(sid, '#prizesLbl') == 'Prizes, in the order they are drawn', text(sid, '#prizesLbl'))
    click(sid, '#sShapeWeekly')
    ok('ticking the weekly shape opens the block: day, time, weekly prize, "stay in" ticked; the prizes read "Grand prize, drawn at the end ..."',
       js(sid, visible('#weeklyWrap') + ' && ' + visible('#sWDay') + ' && ' + visible('#sWTime') + ' && ' + visible('#sWPrizeT') + ' && document.getElementById("sWStay").checked') is True
       and text(sid, '#prizesLbl') == 'Grand prize, drawn at the end (add more in the order they are drawn)', text(sid, '#prizesLbl'))
    setv(sid, '#sName', NAME)
    setv(sid, '#sStart', day(-21)); setv(sid, '#sEnd', day(20)); setv(sid, '#sEndTime', '21:30'); setv(sid, '#sDrawOn', day(21)); setv(sid, '#sDrawTime', '19:00')
    setv(sid, '#sWDay', str(JSDOW)); setv(sid, '#sWTime', '19:00'); setv(sid, '#sWPrizeT', LONGPRIZE); setv(sid, '#sWPrizeV', '50')
    setv(sid, '#prizes .pt', 'A $500 bar tab'); setv(sid, '#prizes .pv', '500')
    ok('the terms show BEFORE Start with the weekly clause 6 (6 weekly draws) and the weekly clause 9, nothing saved',
       R.until(sid, '/6 weekly draws/.test(document.getElementById("termsBox").textContent) && document.getElementById("termsBox").textContent.indexOf(%s)>=0' % json.dumps(CL9W), 20) is True
       and len(table('vp_purchase_raffles')) == 0, (text(sid, '#termsBox') or '')[-700:])
    ok('NSW, $500 grand + 6 x $50 weekly ($800): no prize note (the control)', js(sid, visible('#prizeNote')) is False, text(sid, '#prizeNote'))
    setv(sid, '#prizes .pv', '25000')
    ok('NSW, $25,000 grand + 6 x $50 weekly: the note "Check the rules for prizes over $10,000." shows, nothing saved',
       R.until(sid, visible('#prizeNote') + ' && document.getElementById("prizeNote").textContent===' + json.dumps(NSW_NOTE), 20) is True
       and len(table('vp_purchase_raffles')) == 0, text(sid, '#prizeNote'))
    shot(sid, '01-setup-weekly-tablet.jpg')

    # the set-up at 360 with the weekly block open: nothing wider than the phone
    t360, p360 = R.open('/app/purchase-raffle/', width=360, height=740)
    R.until(p360, visible('#noRaffle'), 60); tab(p360, 'setup'); click(p360, '#sShapeWeekly'); R.until(p360, visible('#weeklyWrap') + ' && ' + visible('#sWDay') + ' && ' + visible('#sWTime'), 15)
    g = js(p360, '(function(){var b=document.getElementById("weeklyWrap").getBoundingClientRect(), dy=document.getElementById("sWDay").getBoundingClientRect(), tm=document.getElementById("sWTime").getBoundingClientRect(); return {sw:document.documentElement.scrollWidth, iw:innerWidth, wr:b.right, day:dy.right, time:tm.right, dayW:dy.width};})()') or {}
    ok('360 phone: the set-up with the weekly block open has no sideways scroll and the day and time boxes are inside the screen',
       g.get('sw', 9999) <= g.get('iw', 0) + 1 and g.get('wr', 9999) <= g.get('iw', 0) + 0.5 and g.get('day', 9999) <= g.get('iw', 0) and g.get('time', 9999) <= g.get('iw', 0) and g.get('dayW', 0) >= 120, g)
    shot(p360, '02-setup-weekly-360.jpg')
    ok('360 phone: no page errors', errs(p360) == '[]', errs(p360))
    R.close_tab(t360)

    click(sid, '#saveBtn')
    ok('Start asks first: "Check the dates, the closing time and the prizes. Once the raffle starts, only venueplay can change them."',
       'Check the dates, the closing time and the prizes. Once the raffle starts, only venueplay can change them.' in ask_text(sid))
    click(sid, '#vpAskGo')
    ok('it saves although NSW is over $10,000 (a note, never a block): "Saved. Staff can start adding entries."',
       R.until(sid, '/Saved\\. Staff can start adding entries\\./.test(document.getElementById("setupMsg").textContent)', 20) is True and len(table('vp_purchase_raffles')) == 1, text(sid, '#setupMsg'))
    r = raffle()
    ok('stored as weekly: shape weekly_grand, the chosen day, 19:00, the weekly prize ($50), stay in true, grand $25,000',
       r.get('shape') == 'weekly_grand' and r.get('weekly_dow') == JSDOW and r.get('weekly_time') == '19:00'
       and (r.get('weekly_prize') or {}) == {'title': LONGPRIZE, 'value_cents': 5000} and r.get('weekly_winners_stay_in') is True
       and (r.get('prizes') or [{}])[0].get('value_cents') == 2500000, {k: r.get(k) for k in ('shape', 'weekly_dow', 'weekly_time', 'weekly_prize', 'weekly_winners_stay_in', 'prizes')})
    ok('entries close at the date AND the time asked, in Sydney (9:30 pm, 20 days on)', iso_ms(r.get('closes_at')) == at(20, 21, 30), [r.get('closes_at'), at(20, 21, 30)])
    terms = r.get('terms_text') or ''
    ok('the saved terms carry the weekly clause 6 (the weekly prize, every week, 6 weekly draws) and the weekly clause 9 word for word',
       ('6. Each week there is a weekly prize of ' + LONGPRIZE) in terms and '(6 weekly draws)' in terms and CL9W in terms and CL9S not in terms, terms[-900:])
    # THE TERMS ON THE PAGE, clause 9 as Dean's words (builds/CLAUSE9-NEW-2dec.md, INBOX 1040): the ONE line that starts "9. "
    # is exactly the new clause, and the old "a weekly draw not made by then is not made" is gone.
    R.until(sid, 'document.getElementById("termsBox").textContent.indexOf(%s)>=0' % json.dumps(CL9W), 20)
    c9 = js(sid, '(function(){var t=document.getElementById("termsBox").textContent; return JSON.stringify(t.split("\\n").filter(function(l){return l.indexOf("9. ")===0;}).concat([String(/not made by then/.test(t))]));})()')
    c9 = json.loads(c9) if isinstance(c9, str) else []
    ok('the terms on the page after Start: clause 9 is exactly the new weekly clause ("Each weekly draw with entries is made before the grand prize draw. ..."), the one "9." line, and the old "not made by then" words are gone',
       c9 == [CL9W, 'false'], c9)
    saves = js(sid, 'JSON.stringify(window.__saves)')
    saves = json.loads(saves) if isinstance(saves, str) else []
    shapes = [b.get('shape') for b in saves]
    ok('the page ALWAYS sends the shape: every preview and save body says single or weekly_grand, single before the tick and weekly_grand after it',
       len(saves) >= 3 and all(s in ('single', 'weekly_grand') for s in shapes) and 'single' in shapes and shapes[-1] == 'weekly_grand'
       and [b for b in saves if not b.get('preview')][-1].get('shape') == 'weekly_grand', shapes)
    st = state()
    ok('the schedule is the 6 weeks from the dates (17, 10 and 3 days ago, then 4, 11 and 18 days on), each at 7 pm Sydney',
       [w['week'] for w in st.get('weekly') or []] == WEEKS6 and all(iso_ms(w['at']) == at((datetime.date.fromisoformat(w['week']) - D).days, 19) for w in st['weekly']), st.get('weekly'))
    W1AT = week_at(W1)

    # ======================= THE CUT: entries before week 1's time =======================
    print('entries: in before the set time, out at it and after it')
    clock(at(-17, 17, 0))
    reload(sid, 'draw')
    ok('two hours before week 1: the Draw tab lists the weekly draws, week 1 "Upcoming" and no Draw this week button',
       R.until(sid, visible('#weekCard'), 15) is True and js(sid, '!document.querySelector("#weekList [data-week]") && /Upcoming/.test(document.getElementById("weekList").textContent) && !/Ready to draw/.test(document.getElementById("weekList").textContent)') is True,
       text(sid, '#weekList'))
    early = W.ask('POST', '/host/praffle/draw-week', {'venue_id': VENUE, 'raffle_id': raffle()['id'], 'week': W1})
    ok('the route refuses week 1 before its time: 409 "This week\'s draw opens at ..." and nothing is drawn',
       early['status'] == 409 and (early['body'] or {}).get('error', '').startswith("This week's draw opens at") and not draws(), early)
    tp, pp = R.open('/app/purchase-raffle/', width=390, height=844)
    R.until(pp, visible('#keypad') + ' && ' + visible('#barReady'), 60)
    for ph, f, l in ((ANN, 'Ann', 'Lee'), (BOB, 'Bob', 'Smith')):
        click(pp, '.key[data-k="clear"]'); keypad(pp, ph); click(pp, '#addBtn'); R.until(pp, visible('#stepNew'), 15)
        setv(pp, '#nFirst', f); setv(pp, '#nLast', l); click(pp, '#newSave')
        ok('the bar phone adds %s, before week 1\'s time: "Thanks %s, you\'re in"' % (f, f), R.until(pp, visible('#stepDone'), 15) is True and text(pp, '#doneBig') == "Thanks %s, you're in" % f, [text(pp, '#doneBig'), text(pp, '#newMsg'), text(pp, '#barMsg')])
        click(pp, '#doneNext')
    ok('the bar phone: no page errors', errs(pp) == '[]', errs(pp))
    R.close_tab(tp)
    clock(iso_ms(W1AT) - 1000); c1 = enter_route(CAT, 'Cat', 'Jones')
    clock(iso_ms(W1AT)); c2 = enter_route(DAN, 'Dan', 'Wu')
    ents = table('vp_purchase_raffle_entries'); pid = ent_by_phone()
    dan = [e for e in ents if e['entrant_id'] == pid.get('+61' + DAN[1:])]
    ok('Cat is entered one second before 7 pm and Dan in the 7:00:00 pm second itself', c1['status'] == 200 and c2['status'] == 200 and len(dan) == 1
       and 0 <= iso_ms(dan[0]['created_at']) - iso_ms(W1AT) < 1000, [c1['status'], c2['status'], [e.get('created_at') for e in dan], W1AT])
    for e in ents:
        if dan and e['id'] == dan[0]['id']: e['created_at'] = W1AT          # Dan on the exact instant of the cut, to the millisecond
    line({'seed': 'vp_purchase_raffle_entries', 'rows': ents, 'replace': True})
    clock(at(-17, 19, 30)); c3 = enter_route(EVE, 'Eve', 'Park')
    ok('Eve is entered at 7:30 pm, after week 1\'s time and before the late press', c3['status'] == 200 and len(live_entries()) == 5, c3)

    # ======================= WEEK 1 =======================
    print('week 1: the draw on both TVs, the second press, the redraw')
    clock(at(-17, 20, 0))
    tv1, s1080 = R.open('/tv?venue=' + W.info['slug'], width=1920, height=1080)
    tv2, s720 = R.open('/tv?venue=' + W.info['slug'], width=1280, height=720)
    TVS = (('TV 1920x1080', s1080), ('TV 1280x720', s720))
    for _, s in TVS: R.until(s, 'document.readyState==="complete"', 30)
    t2, sid2 = R.open('/app/purchase-raffle/', width=1024, height=768)
    R.until(sid2, visible('#barReady'), 60); tab(sid2, 'draw')
    reload(sid, 'draw')
    ok('at 8 pm: week 1 "Ready to draw" with its Draw this week button, week 2 still "Upcoming"',
       R.until(sid, '!!document.querySelector(\'#weekList [data-week="%s"]\') && !document.querySelector(\'#weekList [data-week="%s"]\') && /Ready to draw/.test(document.getElementById("weekList").textContent)' % (W1, W2), 30) is True,
       text(sid, '#weekList'))
    ok('the second console sees the same Draw this week button', R.until(sid2, '!!document.querySelector(\'#weekList [data-week="%s"]\')' % W1, 15) is True, text(sid2, '#weekList'))
    ok('the grand prize button is shut while entries are open', js(sid, 'document.getElementById("drawBtn").disabled') is True and text(sid, '#drawBtn') == 'Draw the grand prize', text(sid, '#drawBtn'))
    click(sid, '#weekList [data-week="%s"]' % W1)
    a = ask_text(sid)
    ok('the confirm says the pool: "Draw this week\'s prize now? ... from every entry made before this week\'s draw time ..."',
       "Draw this week's prize now?" in a and 'every entry made before this week' in a and 'cannot be undone' in a, a)
    hold_spin(sid); click(sid, '#vpAskGo')
    # THE FIRST DRAW OF THE NIGHT: the TVs were on the ads and the draw brings the members screen up; that screen says hello
    # and the console tells it where the draw is up to. The spin must say "Weekly draw" then too (row file, BUG 1). There is no
    # hello to wait for BEFORE Draw (the members screen only loads because of it), so the spin is held until each TV has it.
    drawing_label_checks(sid, TVS, 'Weekly draw', 'the drawing top label, on the first draw (the TV came off the ads for it)')
    ok('the console shows the weekly winner card: "Weekly winner"', R.until(sid, visible('#winnerCard') + ' && document.getElementById("wEye").textContent==="Weekly winner"', 30) is True, [text(sid, '#wEye'), text(sid, '#drawMsg')])
    ds = draws()
    w1d = ds[0] if len(ds) == 1 else {}
    p2n = {v: k for k, v in ent_by_phone().items()}
    pool1 = {'+61' + ANN[1:], '+61' + BOB[1:], '+61' + CAT[1:]}
    ok('ONE weekly draw recorded: round w:%s, the cut at 7 pm, from exactly 3 entries (Ann, Bob, Cat in; Dan at 7:00:00 and Eve after: out)' % W1,
       len(ds) == 1 and w1d.get('round') == 'w:' + W1 and w1d.get('pool_cut_at') == W1AT and w1d.get('entries_total') == 3 and w1d.get('entrants_total') == 3
       and p2n.get(w1d.get('entrant_id')) in pool1, ds)
    ok('the console names the recorded winner with the weekly prize', text(sid, '#wName') == w1d.get('winner_name') and LONGPRIZE in (text(sid, '#wPrize') or ''), [text(sid, '#wName'), text(sid, '#wPrize')])
    tv_label_checks(TVS, 'tvWin', 'winEye', 'Weekly draw winner', 'the winner eyebrow')
    for nm, s in TVS:
        ok(nm + ': shows the same winner', R.until(s, tv('vis("tvWin") && txt("tvWinNum")===%s' % json.dumps(w1d.get('winner_name'))), 20) is True, js(s, tv('txt("tvWin")')))
    for nm, s in TVS:   # the prize line comes up 1.5 s after the name: wait for it, not a fixed 2 s
        R.until(s, tv('vis("tvPresent") && txt("tvPresent").indexOf(%s)>=0' % json.dumps(LONGPRIZE)), 20)
        g = js(s, tv('JSON.stringify(layerFits("tvWin"))'))
        ok(nm + ': with the long weekly prize line up, nothing on the winner screen runs off it', g == '[]', [g, js(s, tv('txt("tvPresent")'))])
        shot(s, '03-tv-weekly-winner-%s.jpg' % nm.split()[-1])
    shot(sid, '04-console-weekly-winner.jpg')

    # the second press, from the second console that still shows the button
    clock((iso_ms(w1d['drawn_at']) if w1d.get('drawn_at') else at(-17, 20, 1)) + 15000)   # past the 10 s draw hold
    click(sid2, '#weekList [data-week="%s"]' % W1); ask_yes(sid2)
    ok('a second press for week 1 from the other console is refused and the page says so: "This week\'s prize has been drawn. The winner is on the draw list."',
       R.until(sid2, '/This week.s prize has been drawn\\. The winner is on the draw list\\./.test(document.getElementById("drawMsg").textContent)', 20) is True and len(draws()) == 1,
       [text(sid2, '#drawMsg'), len(draws())])
    again = W.ask('POST', '/host/praffle/draw-week', {'venue_id': VENUE, 'raffle_id': raffle()['id'], 'week': W1})
    ok('the route answers that second press 409, already_drawn, and still ONE draw', again['status'] == 409 and (again['body'] or {}).get('already_drawn') is True and len(draws()) == 1, again)
    ok('the second console: no page errors', errs(sid2) == '[]', errs(sid2))

    # Redraw week 1 with a reason (the winner cannot be reached): Ready again, the redrawn winner out for that week only
    reload(sid, 'draw')
    R.until(sid, '!!document.querySelector("#drawHist [data-redraw]")', 15)
    ok('the draw history names the weekly draw: "Weekly draw dd/mm/yyyy: ..."', ('Weekly draw ' + '/'.join(reversed(W1.split('-'))) + ':') in (text(sid, '#drawHist') or ''), text(sid, '#drawHist'))
    click(sid, '#drawHist [data-redraw]'); R.until(sid, visible('#vpAsk'), 10)
    js(sid, '(function(){var i=document.querySelector("#vpAsk textarea, #vpAsk input"); if(i){i.value="no answer after three calls"; i.dispatchEvent(new Event("input",{bubbles:true}));}})()')
    click(sid, '#vpAskGo')
    ok('Redraw with a reason: "Recorded. Draw again when you are ready." and week 1 is Ready to draw again',
       R.until(sid, '/Recorded\\. Draw again/.test(document.getElementById("drawMsg").textContent) && !!document.querySelector(\'#weekList [data-week="%s"]\')' % W1, 15) is True
       and draws()[0].get('outcome') == 'redrawn' and draws()[0].get('redraw_reason') == 'no answer after three calls', [text(sid, '#drawMsg'), draws()])
    rd = (draws() or [{}])[0].get('redrawn_at'); clock((iso_ms(rd) if rd else at(-17, 20, 2)) + 15000)
    click(sid, '#weekList [data-week="%s"]' % W1); hold_spin(sid); ask_yes(sid)
    drawing_label_checks(sid, TVS, 'Weekly draw', 'the drawing top label, on a draw with the TV already on the draw screen')
    R.until(sid, visible('#winnerCard') + ' && document.getElementById("wEye").textContent==="Weekly winner"', 30)
    tv_label_checks(TVS, 'tvWin', 'winEye', 'Weekly draw winner', 'the winner eyebrow, on the redraw')
    ds = draws(); w1b = [d for d in ds if d.get('outcome') == 'drawn' and d.get('round') == 'w:' + W1]
    ok('week 1 drawn again: a different person, from 2 entries (the redrawn winner is out of week 1)',
       len(ds) == 2 and len(w1b) == 1 and w1b[0].get('entrant_id') != w1d.get('entrant_id') and w1b[0].get('entries_total') == 2 and p2n.get(w1b[0].get('entrant_id')) in pool1, ds)
    W1WIN = w1b[0].get('entrant_id') if w1b else None

    # ======================= WEEK 2 =======================
    print('week 2: a failed read draws nothing, then the week-1 winner is still in the pool')
    clock(at(-10, 20, 0))
    reload(sid, 'draw')
    ok('at 8 pm on week 2\'s day: week 2 Ready to draw, week 1 "Won by ..."', R.until(sid, '!!document.querySelector(\'#weekList [data-week="%s"]\')' % W2, 15) is True
       and ('Won by ' + (w1b[0].get('winner_name') if w1b else '?')) in (text(sid, '#weekList') or ''), text(sid, '#weekList'))
    fault(DRAWS_READ)
    click(sid, '#weekList [data-week="%s"]' % W2); ask_yes(sid)
    ok('a failed read (500 on the draws read): the page says "Try again" and nothing is drawn',
       R.until(sid, '/Try again/.test(document.getElementById("drawMsg").textContent)', 20) is True and len(draws()) == 2 and js(sid, visible('#winnerCard')) is False,
       [text(sid, '#drawMsg'), len(draws())])
    ok('...the words are the Worker\'s: "The raffle could not be read just now, so nothing was drawn or changed. Try again in a moment."',
       text(sid, '#drawMsg') == 'The raffle could not be read just now, so nothing was drawn or changed. Try again in a moment.', text(sid, '#drawMsg'))
    fault(None)
    click(sid, '#weekList [data-week="%s"]' % W2); ask_yes(sid)
    ok('with the read back (the control), week 2 is drawn', R.until(sid, visible('#winnerCard') + ' && document.getElementById("wEye").textContent==="Weekly winner"', 30) is True, text(sid, '#drawMsg'))
    w2d = [d for d in draws() if d.get('round') == 'w:' + W2]
    ok('week 2\'s pool is all 5 entries made before its time, the week-1 winner INCLUDED (weekly winners stay in by default)',
       len(w2d) == 1 and w2d[0].get('entries_total') == 5 and w2d[0].get('entrants_total') == 5 and W1WIN in [e['entrant_id'] for e in live_entries()], w2d)
    ok('the console: no page errors so far', errs(sid) == '[]', errs(sid))

    # ======================= LOCKS =======================
    print('locks: the venue login, then HQ')
    clock(now_ms())
    reload(sid, 'setup')
    before = dict(raffle())
    ok('a venue login sees the started weekly raffle locked: "Started. The dates, prizes and terms are locked." and no Save',
       (text(sid, '#setupMsg') or '').startswith('Started. The dates, prizes and terms are locked.') and js(sid, visible('#saveBtn')) is False, text(sid, '#setupMsg'))
    ok('...every weekly field AND both shape radios are disabled for the venue',
       js(sid, '["sWDay","sWTime","sWPrizeT","sWPrizeV","sWStay","sShapeOne","sShapeWeekly","sName","sEnd"].every(function(i){return document.getElementById(i).disabled;})') is True)
    js(sid, '(function(){var b=document.getElementById("saveBtn"); b.classList.remove("hidden"); b.disabled=false; b.style.display=""; document.getElementById("sWTime").disabled=false; document.getElementById("sWTime").value="20:00"; return true;})()')
    click(sid, '#saveBtn')
    ok('a forced Save by the venue login is refused, in words: "This raffle has started, so its dates, prizes and terms are locked. ..."',
       R.until(sid, '/This raffle has started, so its dates, prizes and terms are locked\\./.test(document.getElementById("setupMsg").textContent)', 15) is True
       and raffle().get('weekly_time') == '19:00' and raffle().get('updated_at') == before.get('updated_at'), [text(sid, '#setupMsg'), raffle().get('weekly_time')])

    admin(True)
    reload(sid, 'setup')
    ok('HQ: the reason box shows, the fields are open, but BOTH shape radios are disabled',
       R.until(sid, visible('#reasonWrap'), 10) is True and js(sid, '!document.getElementById("sName").disabled && !document.getElementById("sWStay").disabled && document.getElementById("sShapeOne").disabled && document.getElementById("sShapeWeekly").disabled') is True)
    click(sid, '#sWStay'); setv(sid, '#sReason', 'test: stay-in change after weekly draws'); click(sid, '#saveBtn')
    ok('HQ: changing "weekly winners stay in" after a weekly draw is refused: "A weekly draw has been made, so whether weekly winners stay in the draw cannot change. Nothing was changed."',
       R.until(sid, 'document.getElementById("setupMsg").textContent==="A weekly draw has been made, so whether weekly winners stay in the draw cannot change. Nothing was changed."', 15) is True
       and raffle().get('weekly_winners_stay_in') is True, [text(sid, '#setupMsg'), raffle().get('weekly_winners_stay_in')])
    reload(sid, 'setup')
    js(sid, '(function(){var o=document.getElementById("sShapeOne"); o.disabled=false; o.click(); return o.checked;})()')
    setv(sid, '#sReason', 'test: shape change after start'); click(sid, '#saveBtn')
    ok('HQ: a forced shape change of the started raffle is refused: "This raffle has started, so the way its prizes are drawn cannot change. Nothing was changed."',
       R.until(sid, 'document.getElementById("setupMsg").textContent==="This raffle has started, so the way its prizes are drawn cannot change. Nothing was changed."', 15) is True
       and raffle().get('shape') == 'weekly_grand', [text(sid, '#setupMsg'), raffle().get('shape')])
    reload(sid, 'setup')
    setv(sid, '#sEnd', day(25)); setv(sid, '#sDrawOn', day(26)); setv(sid, '#sReason', 'test: venue asked to run five more days'); click(sid, '#saveBtn')
    ok('HQ moves the close with a reason (the control): "Saved."', R.until(sid, '/Saved\\./.test(document.getElementById("setupMsg").textContent)', 15) is True and iso_ms(raffle().get('closes_at')) == at(25, 21, 30), [text(sid, '#setupMsg'), raffle().get('closes_at')])
    r = raffle()
    ok('...and the raffle is STILL weekly: shape, day, time, prize and stay-in kept; the terms keep the weekly clauses (7 weekly draws now)',
       r.get('shape') == 'weekly_grand' and r.get('weekly_dow') == JSDOW and r.get('weekly_time') == '19:00' and (r.get('weekly_prize') or {}).get('value_cents') == 5000
       and r.get('weekly_winners_stay_in') is True and CL9W in (r.get('terms_text') or '') and '(7 weekly draws)' in (r.get('terms_text') or ''), {k: r.get(k) for k in ('shape', 'weekly_dow', 'weekly_time', 'weekly_winners_stay_in')})
    ok('...recorded with the reason', any(x.get('action') == 'purchase_raffle_updated' and (x.get('detail') or {}).get('reason') == 'test: venue asked to run five more days' for x in table('vp_admin_audit')), [x.get('action') for x in table('vp_admin_audit')])
    saves = json.loads(js(sid, 'JSON.stringify(window.__saves)') or '[]')
    ok('HQ\'s saves sent the shape too (weekly_grand, or single on the forced change)', bool(saves) and all(b.get('shape') in ('single', 'weekly_grand') for b in saves), [b.get('shape') for b in saves])
    # HQ closes entries early, with a reason (the venue cannot)
    reload(sid, 'setup')
    setv(sid, '#cReason', 'test: closing for the grand draw'); click(sid, '#closeBtn'); ask_yes(sid)
    # wait for the close to be RECORDED (the audit row the Worker writes with it), never a fixed 1.5 s; only then is the HQ hook off
    closed = wait_for(lambda: any(x.get('action') == 'purchase_raffle_closed_early' for x in table('vp_admin_audit')), 30)
    ok('HQ closes entries now, with a reason', closed and iso_ms(raffle().get('closes_at')) <= now_ms() + 1000, raffle().get('closes_at'))
    admin(False)

    # ======================= GRAND =======================
    print('the grand prize: shut while week 3 is owed (clause 9), week 3 drawn late, then the grand, nothing after it')
    wait_for(lambda: now_ms() > iso_ms(raffle().get('closes_at')) + 1000, 30)    # the close time is behind both clocks before the page reads it
    reload(sid, 'draw')
    W3AT = week_at(W3)
    WEEKS_FIRST_END = '. The grand prize can be drawn once every weekly prize has been drawn.'
    ok('entries closed and week 3 owed: the grand prize button is SHUT and reads "Draw the weekly prizes first"',
       R.until(sid, 'document.getElementById("drawBtn").disabled && document.getElementById("drawBtn").textContent==="Draw the weekly prizes first"'
               ' && !!document.querySelector(\'#weekList [data-week="%s"]\')' % W3, 15) is True,
       [text(sid, '#drawBtn'), js(sid, 'document.getElementById("drawBtn").disabled'), text(sid, '#weekList')])
    wk3 = text(sid, '#weekList [data-week="%s"]' % W3) or ''
    W3WORDS = wk3[len('Draw week of '):] if wk3.startswith('Draw week of ') else ''
    ok('week 3 (and only week 3) has its own button, "Draw week of <its date>"; weeks 1 and 2 read "Won by ..."',
       bool(W3WORDS) and W3.split('-')[0] in W3WORDS and str(int(W3.split('-')[2])) in W3WORDS
       and js(sid, 'document.querySelectorAll("#weekList [data-week]").length') == 1 and (text(sid, '#weekList') or '').count('Won by ') == 2,
       [wk3, text(sid, '#weekList')])
    ok('the warning lists the owed week in words: "Draw the weekly prizes first. Still to be drawn: the week of <date>. The grand prize can be drawn once every weekly prize has been drawn."',
       js(sid, visible('#drawWarn')) is True and text(sid, '#drawWarn') == 'Draw the weekly prizes first. Still to be drawn: the week of ' + W3WORDS + WEEKS_FIRST_END,
       text(sid, '#drawWarn'))
    shot(sid, '05-console-weekly-first.jpg')

    # the same state on a 360 phone: the shut grand button, the owed-weeks warning and the "Draw week of" button all fit
    t360, p360 = R.open('/app/purchase-raffle/', width=360, height=740)
    R.until(p360, visible('#mainView') + ' && ' + visible('#barReady'), 60); tab(p360, 'draw')
    R.until(p360, 'document.getElementById("drawBtn").textContent==="Draw the weekly prizes first" && !!document.querySelector(\'#weekList [data-week="%s"]\')' % W3, 20)
    FIT360 = ('(function(){ function m(e){ if(!e) return null; var r=e.getBoundingClientRect(); return {l:r.left, r:r.right, w:r.width, sw:e.scrollWidth, cw:e.clientWidth}; }'
              ' function fits(b){ return !!b && b.w>0 && b.l>=-0.5 && b.r<=innerWidth+0.5 && b.sw<=b.cw+1; }'
              ' var btn=document.getElementById("drawBtn"), warn=document.getElementById("drawWarn"), wk=document.querySelector(\'#weekList [data-week="%s"]\');'
              ' var o={iw:innerWidth, dsw:document.documentElement.scrollWidth, btn:m(btn), warn:m(warn), wk:m(wk), btnT:btn.textContent, wkT:wk?wk.textContent:null};'
              ' o.btnF=fits(o.btn); o.warnF=fits(o.warn); o.wkF=fits(o.wk); o.page=o.dsw<=o.iw+1;'
              # the POSITIVE CONTROL: a copy of the week button with a very long text kept to one line (the page wraps words), in the same row, must be caught as NOT fitting
              ' if(wk){ var c=wk.cloneNode(true); c.removeAttribute("data-week"); c.textContent="Draw week of "+new Array(16).join("Friday 18 December 2026 "); c.style.whiteSpace="nowrap"; c.style.overflowWrap="normal"; c.style.wordBreak="normal"; wk.parentNode.appendChild(c);'
              '   var cb=m(c), cdsw=document.documentElement.scrollWidth; o.longF=fits(cb) && cdsw<=o.iw+1; c.remove(); o.after=document.documentElement.scrollWidth; }'
              ' return JSON.stringify(o); })()') % W3
    g = js(p360, FIT360)
    g = json.loads(g) if isinstance(g, str) else {}
    ok('360 phone, the grand shut while a week is owed: no sideways scroll, and the "Draw the weekly prizes first" button is inside the screen with its words inside it',
       g.get('page') is True and g.get('btnF') is True and g.get('btnT') == 'Draw the weekly prizes first', g)
    ok('360 phone: the owed-weeks warning is inside the screen, no words cut off', g.get('warnF') is True, g)
    ok('360 phone: the "Draw week of <date>" button is inside the screen with its words inside it', g.get('wkF') is True and (g.get('wkT') or '').startswith('Draw week of '), g)
    ok('360 phone: the fit measure is live: a copy of that button with a very long one-line text is caught as NOT fitting (and is gone again after)',
       g.get('longF') is False and g.get('after', 9999) <= g.get('iw', 0) + 1, g)
    shot(p360, '06-console-weekly-first-360.jpg')
    ok('360 phone console: no page errors', errs(p360) == '[]', errs(p360))
    R.close_tab(t360)

    # the route itself (a stale console, or anything that posts): 409 with the words and the owed list, nothing drawn
    n_before = len(draws())
    gr = W.ask('POST', '/host/praffle/draw', {'venue_id': VENUE, 'raffle_id': raffle()['id']})
    W3WORDS_LONG = datetime.date.fromisoformat(W3).strftime('%A ') + str(int(W3.split('-')[2])) + datetime.date.fromisoformat(W3).strftime(' %B %Y')
    PRIZE_WORDS = LONGPRIZE + ' (valued at $50)'
    ok('the grand draw route refuses while week 3 is owed: 409 "Draw the weekly prizes first. Still to be drawn: the week of %s (%s). The grand prize can be drawn once every weekly prize has been drawn."' % (W3WORDS_LONG, PRIZE_WORDS),
       gr['status'] == 409 and (gr['body'] or {}).get('error') == 'Draw the weekly prizes first. Still to be drawn: the week of ' + W3WORDS_LONG + ' (' + PRIZE_WORDS + ')' + WEEKS_FIRST_END, gr)
    ok('...its weekly_owed lists exactly week 3: its date, its 7 pm time and the weekly prize',
       (gr['body'] or {}).get('weekly_owed') == [{'week': W3, 'at': W3AT, 'prize': PRIZE_WORDS}], (gr['body'] or {}).get('weekly_owed'))
    ok('...and nothing is drawn: no new draw row, the raffle is not marked drawn', len(draws()) == n_before and raffle().get('status') != 'drawn', [len(draws()), n_before, raffle().get('status')])

    # week 3 drawn late, by its own button: from the entries made before ITS time
    js(sid, 'window.__stateAtRelease=window.__stateDone; void 0')
    click(sid, '#weekList [data-week="%s"]' % W3); ask_yes(sid)
    wait_for(lambda: any(d.get('round') == 'w:' + W3 for d in draws()), 30)
    w3d = [d for d in draws() if d.get('round') == 'w:' + W3]
    ok('the console shows the late week 3 winner: "Weekly winner"', R.until(sid, visible('#winnerCard') + ' && document.getElementById("wEye").textContent==="Weekly winner"', 30) is True, [text(sid, '#wEye'), text(sid, '#drawMsg')])
    ok('week 3 drawn LATE (after entries closed), cut at its own 7 pm: one row round w:%s, pool_cut_at = its time, from the 5 entries made before it (weekly winners in)' % W3,
       len(w3d) == 1 and w3d[0].get('outcome') == 'drawn' and w3d[0].get('pool_cut_at') == W3AT and iso_ms(w3d[0].get('drawn_at')) > iso_ms(W3AT) + 86400000
       and w3d[0].get('entries_total') == 5 and w3d[0].get('entrants_total') == 5, w3d)
    # THE POSITIVE CONTROL for the one-draw "no warning" read below: the same ready marker, after a draw, must see what only the
    # page's reload AFTER the draw paints (at the draw's start the button still read "Draw the weekly prizes first").
    ok('...read with the ready marker (the POSITIVE CONTROL for the one-draw "no warning" read): once the page has finished loading after the draw, the grand button is OPEN, "Draw the grand prize", and the owed warning is gone',
       after_draw_loaded(sid, (w3d[0] if w3d else {}).get('winner_name')) and js(sid, '!document.getElementById("drawBtn").disabled') is True
       and text(sid, '#drawBtn') == 'Draw the grand prize' and js(sid, visible('#drawWarn')) is False, [text(sid, '#drawBtn'), text(sid, '#drawWarn')])

    # the grand prize, now that every week with entries is drawn
    clock(iso_ms(w3d[0].get('drawn_at')) + 15000 if w3d else now_ms() + 15000)   # past the 10 s draw hold
    click(sid, '#drawBtn')
    a = ask_text(sid)
    ok('the grand confirm starts "Draw now?" (no owed-weeks line any more)', a.startswith('Draw now?') and 'weekly' not in a, a)
    hold_spin(sid); click(sid, '#vpAskGo')
    drawing_label_checks(sid, TVS, 'Grand prize', 'the drawing top label')
    ok('the console: "Grand prize winner"', R.until(sid, visible('#winnerCard') + ' && document.getElementById("wEye").textContent==="Grand prize winner"', 30) is True, text(sid, '#wEye'))
    tv_label_checks(TVS, 'tvWin', 'winEye', 'Grand prize winner', 'the winner eyebrow')
    gname = ([d for d in draws() if not d.get('round') or d.get('round') == 'grand'] or [{}])[0].get('winner_name')
    ok('no warning under the grand draw (read with the ready marker, once the page has finished loading)',
       after_draw_loaded(sid, gname) and (text(sid, '#drawMsg') or '') == '', text(sid, '#drawMsg'))
    gd = [d for d in draws() if not d.get('round') or d.get('round') == 'grand']
    ok('ONE grand draw, from all 5 live entries: the weekly winners stay in the grand pool by default',
       len(gd) == 1 and gd[0].get('entries_total') == 5 and gd[0].get('entrants_total') == 5 and raffle().get('status') == 'drawn', gd)
    shot(s1080, '05-tv-grand-1920.jpg'); shot(s720, '05-tv-grand-1280.jpg')
    n_before = len(draws())
    clock(iso_ms(gd[0].get('drawn_at')) + 15000 if gd else now_ms() + 15000)   # past the 10 s draw hold, so a refusal is the rule, not the hold
    reload(sid, 'draw')
    ok('after the grand draw no week has a Draw button: weeks 1, 2 and 3 all read "Won by ..."',
       R.until(sid, '!!document.getElementById("weekList").textContent && !document.querySelector("#weekList [data-week]") && (document.getElementById("weekList").textContent.match(/Won by /g)||[]).length===3', 15) is True,
       text(sid, '#weekList'))
    late = W.ask('POST', '/host/praffle/draw-week', {'venue_id': VENUE, 'raffle_id': raffle()['id'], 'week': W3})
    ok('...and the route refuses week 3 again: 409 "This week\'s prize has been drawn. The winner is on the draw list." (already_drawn), nothing drawn',
       late['status'] == 409 and (late['body'] or {}).get('already_drawn') is True
       and (late['body'] or {}).get('error') == "This week's prize has been drawn. The winner is on the draw list." and len(draws()) == n_before, late)

    # ======================= THE DRAW RECORD =======================
    # R13 words (23 Dec 2026): the page has ONE download, "Download raffle records" (/host/praffle/record, plain headings);
    # the old "Download the draw record" button (/host/draws/export) is gone from this page. Same helper, same checks.
    print('the raffle records download: a failed read saves no file; then the weekly rows and the grand')
    ok('the old "Download the draw record" button is gone, the one download is "Download raffle records"',
       js(sid, '!document.getElementById("downloadRecordBtn") && /Download raffle records/.test(document.getElementById("recordRangeBtn").textContent)') is True,
       text(sid, '#recordRangeBtn'))
    fault(DRAWS_READ)
    js(sid, 'window.__dl=[]; window.__csv=null; window.__blobs=0; void 0')
    click(sid, '#recordRangeBtn')
    ok('a failed read: the download says "Try again" and NO file is handed to the browser',
       R.until(sid, '/Try again/.test(document.getElementById("recordRangeMsg").textContent)', 20) is True and js(sid, 'window.__dl.length') == 0,
       [text(sid, '#recordRangeMsg'), js(sid, 'JSON.stringify(window.__dl)')])
    ok('...and NO file was even made: no blob for the browser (window.__blobs===0) and window.__csv===null, once the requests have settled',
       R.until(sid, 'window.__inflight===0', 20) is True and js(sid, 'window.__blobs===0 && window.__csv===null') is True,
       js(sid, 'JSON.stringify([window.__blobs, window.__csv===null])'))
    fault(None)
    click(sid, '#recordRangeBtn')
    ok('with the read back (the control): one file, venueplay-raffle-record-...<date>.csv, "Downloaded."',
       R.until(sid, 'window.__dl.length===1 && /^venueplay-raffle-record-(?:[A-Za-z0-9-]+-made-)?\\d{4}-\\d\\d-\\d\\d\\.csv$/.test(window.__dl[0]) && window.__csv!==null && /Downloaded/.test(document.getElementById("recordRangeMsg").textContent)', 20) is True,
       [text(sid, '#recordRangeMsg'), js(sid, 'JSON.stringify(window.__dl)')])
    ok('...the control for that: a good read makes EXACTLY one file (window.__blobs===1) and window.__csv is its text, with this raffle\'s rows in it',
       R.until(sid, 'window.__csv!==null', 20) is True and js(sid, 'window.__blobs') == 1 and js(sid, 'typeof window.__csv==="string" && window.__csv.indexOf(%s)>=0' % json.dumps(NAME)) is True,
       js(sid, 'JSON.stringify([window.__blobs, String(window.__csv).slice(0,200)])'))
    raw = js(sid, 'window.__csv') or ''
    try: raw = json.loads(raw) if raw.startswith('"') else raw     # the rig hands a text answer through as a JSON string
    except Exception: pass
    rows = [rw for rw in csv.DictReader(io.StringIO('\n'.join(ln for ln in raw.splitlines() if not ln.startswith('#'))))]
    mine = [rw for rw in rows if rw.get('Raffle') == NAME]
    flat = ['|'.join('%s=%s' % kv for kv in rw.items()) for rw in mine]
    ok('the file has the 5 rows of this raffle: week 1 twice (redrawn and drawn), week 2 once, week 3 (drawn late) once, the grand once; the redraw keeps its reason and its time',
       len(rows) == 5 and len(mine) == 5 and sum(1 for rw in mine if rw.get('Draw') == 'weekly (%s)' % W1) == 2 and sum(1 for rw in mine if rw.get('Draw') == 'weekly (%s)' % W2) == 1
       and sum(1 for rw in mine if rw.get('Draw') == 'weekly (%s)' % W3) == 1 and sum(1 for rw in mine if rw.get('Draw') == 'grand') == 1
       and sum(1 for rw in mine if rw.get('Drawn or redrawn') == 'redrawn' and 'no answer after three calls' in (rw.get('Why redrawn') or '')
               and re.match(r'^\d{4}-\d\d-\d\d \d\d:\d\d$', rw.get('Redrawn at (venue time)') or '')) == 1, flat)
    ok('the console: no page errors', errs(sid) == '[]', errs(sid))
    for nm, s in TVS: ok(nm + ': no page errors', errs(s) == '[]', errs(s))

    # ======================= A ONE-DRAW RAFFLE, UNCHANGED =======================
    print('a one-draw raffle still works end to end, the TV still says "Purchase raffle"')
    world()
    clock(now_ms())
    R.close_tab(t2)
    reload(sid, 'setup')
    js(sid, 'window.__saves=[]; void 0')
    ok('a fresh set-up defaults to one draw, the weekly block hidden', js(sid, 'document.getElementById("sShapeOne").checked') is True and js(sid, visible('#weeklyWrap')) is False)
    setv(sid, '#sName', 'Deepwater One Draw Raffle'); setv(sid, '#sStart', day(0)); setv(sid, '#sEnd', day(20)); setv(sid, '#sEndTime', '21:30')
    setv(sid, '#sDrawOn', day(21)); setv(sid, '#sDrawTime', '19:00'); setv(sid, '#prizes .pt', 'A $500 bar tab'); setv(sid, '#prizes .pv', '500')
    ok('its terms carry the one-draw clause 9 and no weekly words',
       R.until(sid, 'document.getElementById("termsBox").textContent.indexOf(%s)>=0' % json.dumps(CL9S), 20) is True
       and not re.search(r'[Ww]eekly', text(sid, '#termsBox') or ''), (text(sid, '#termsBox') or '')[-400:])
    click(sid, '#saveBtn'); ask_yes(sid)
    ok('it starts: "Saved. Staff can start adding entries."', R.until(sid, '/Saved\\. Staff can start adding entries\\./.test(document.getElementById("setupMsg").textContent)', 20) is True, text(sid, '#setupMsg'))
    r = raffle()
    ok('stored as one draw (no weekly settings written)', (r.get('shape') in (None, 'single')) and r.get('weekly_dow') is None and r.get('weekly_prize') is None, {k: r.get(k) for k in ('shape', 'weekly_dow', 'weekly_prize')})
    saves = json.loads(js(sid, 'JSON.stringify(window.__saves)') or '[]')
    ok('every body for the one-draw raffle said shape "single"', bool(saves) and all(b.get('shape') == 'single' for b in saves), [b.get('shape') for b in saves])
    for ph, f, l in ((ANN, 'Ann', 'Lee'), (BOB, 'Bob', 'Smith'), (CAT, 'Cat', 'Jones')): enter_route(ph, f, l)
    admin(True); reload(sid, 'setup'); setv(sid, '#cReason', 'test: closing the one-draw raffle'); click(sid, '#closeBtn'); ask_yes(sid)
    # the HQ hook stays on until the close is RECORDED (world() emptied the audit table), else a slow close is judged a venue login
    closed1 = wait_for(lambda: any(x.get('action') == 'purchase_raffle_closed_early' for x in table('vp_admin_audit')) and iso_ms(raffle().get('closes_at')) <= now_ms() + 1000, 30)
    admin(False)
    ok('HQ closes the one-draw raffle\'s entries (recorded) before the HQ login is switched off', closed1, [raffle().get('closes_at'), [x.get('action') for x in table('vp_admin_audit')]])
    wait_for(lambda: now_ms() > iso_ms(raffle().get('closes_at')) + 1000, 30)
    reload(sid, 'draw')
    ok('one draw: no weekly list, the button reads "Draw the winner"', R.until(sid, '!document.getElementById("drawBtn").disabled', 15) is True and js(sid, visible('#weekCard')) is False and text(sid, '#drawBtn') == 'Draw the winner', [text(sid, '#drawBtn'), text(sid, '#drawWarn')])
    click(sid, '#drawBtn')
    a = ask_text(sid)
    ok('the one-draw confirm has no weekly line', a.startswith('Draw now?') and 'weekly' not in a, a)
    hold_spin(sid); click(sid, '#vpAskGo')
    drawing_label_checks(sid, TVS, 'Purchase raffle', 'the drawing top label (one draw, unchanged)')
    ok('the console: "Winner"', R.until(sid, visible('#winnerCard') + ' && document.getElementById("wEye").textContent==="Winner"', 30) is True, text(sid, '#wEye'))
    tv_label_checks(TVS, 'tvWin', 'winEye', 'Our winner', 'the winner eyebrow (one draw, unchanged)')
    ds = draws()
    loaded = after_draw_loaded(sid, (ds[0] if ds else {}).get('winner_name'))   # the page has finished its reload after the draw
    ok('one draw recorded from the 3 entries, no round, and no warning on the page (read once the page has finished loading)', loaded and len(ds) == 1 and not ds[0].get('round') and ds[0].get('entries_total') == 3 and raffle().get('status') == 'drawn'
       and (text(sid, '#drawMsg') or '') == '', [loaded, ds, text(sid, '#drawMsg')])
    ok('the console: no page errors at the end', errs(sid) == '[]', errs(sid))
    for nm, s in TVS: ok(nm + ': no page errors at the end', errs(s) == '[]', errs(s))
finally:
    R.close()

print('')
print('%d of %d checks passed' % (ran - bad, ran))   # the shape release-check.py reads
sys.exit(1 if bad else 0)
