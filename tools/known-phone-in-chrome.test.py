#!/usr/bin/env python3
"""A KNOWN PHONE, FIRST NAME + MOBILE AT EVERY VENUE, THE THREE BOXES: THE REAL PHONES IN CHROME (INBOX 416, 22 Nov 2026).

Opens the REAL bingo (/play), musical bingo and trivia phones in headless Chrome, served from this checkout, with the
game Worker answered here the way venueplay-backend/worker/venueplay-game.js answers (tools/test-known-phone.js runs
that half for real), at 375x812 and 390x844, and checks per phone:

  N  a NEW phone at a venue that collects nothing: the first name and the mobile are asked (trivia: team name, its own
     first-name box, mobile); the join line "Your details go to <venue> to run tonight's game and contact winners.";
     one screen, no scroll, Join on screen
  J  joining sends the details; the Worker's known_key is kept on the phone
  K  the same phone back for the next game: /join/known is asked with the key; "Welcome back, Alan" and a Not me link;
     no box for anything held (bingo/musical: the name box is out of the way); the join sends the key and no detail;
     no detail we hold is anywhere on the screen
  A  a field the venue added since: only that box
  M  Not me: the key goes from the phone, the full form is back
  T  the three boxes (ON from 21 Nov 2026, a visiting host): UNTICKED to start (ACMA), the venueplay / venue / host names,
     the exact words; a venue asking EVERYTHING plus the three boxes still fits one screen; a box the player ticks goes
     as true and a box left unticked goes to the Worker as false; the T screen alone (the boxes and one screen) also at
     360x780 and 360x800 (29 Nov 2026)
Frames go to ~/venue-enrich/reports/sun22-known-phone/ (one PNG per screen and size).

    python3 tools/known-phone-in-chrome.test.py
Takes the heavy lock first (VP_WAIT_LOCK seconds to wait) and never clears anybody else's.
"""
import base64, http.server, importlib.util, io, json, os, sys, threading, time, urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import gatelib  # noqa: E402
_spec = importlib.util.spec_from_file_location('verify_live', os.path.join(ROOT, 'tools', 'verify-live.py'))
VL = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(VL)
SITE = os.path.join(ROOT, 'venueplay')
SHOTS = os.environ.get('VP_SHOTS') or os.path.expanduser('~/venue-enrich/reports/sun22-known-phone')
try: os.makedirs(SHOTS, exist_ok=True)
except Exception: SHOTS = ''

ran = bad = 0
# DATED EXPECTED-RED LIST (main INBOX 753, 19 Nov 2026; reports/m2-fits-red-rows-19nov.md). These "one screen" rows are
# REAL faults the fixed fits() found (Join on screen; our logo + Help below the fold) that ship on Sunday 22 Nov and are
# fixed in the next release. Each row may be red only by at most its measured px (+1); worse, or any red row NOT in
# this list, still FAILS. From EXPECTED_RED_UNTIL (that day included) the list is void: every listed row fails while red, and a listed row
# that is no longer red fails too (stale: take it off). Never add a row here to make a new fault pass.
EXPECTED_RED_UNTIL = '2026-11-29'   # the next release (date given with main's INBOX 753 brief); ON and after it, the list is void
EXPECTED_RED = {
}
_SOFT = {'over': None}; _RED_SEEN = set(); _GREEN_SEEN = set()
def _expired(): return time.strftime('%Y-%m-%d') >= EXPECTED_RED_UNTIL   # void ON 29 Nov: the next release's own gate run must not pass with these rows red
def stale_check():
    for n in sorted(EXPECTED_RED):
        if n in _GREEN_SEEN and n not in _RED_SEEN:
            if _expired(): ok('expected-red list (expired %s): "%s" is no longer red: take it off the list' % (EXPECTED_RED_UNTIL, n), False)
            else: print('  NOTE expected-red row is no longer red (take it off the list): ' + n)
def ok(name, cond, saw=''):
    global ran, bad
    over = _SOFT['over']; _SOFT['over'] = None; note = ''
    if cond and over is not None:   # fits() saw Join on screen but something below the fold
        want = EXPECTED_RED.get(name)
        if want is not None and not _expired() and over <= want + 1:
            _RED_SEEN.add(name); note = '   (EXPECTED RED until %s: %dpx below the fold, listed %dpx)' % (EXPECTED_RED_UNTIL, over, want)
        else:
            cond = False
            saw = '%dpx below the fold (%s); %s' % (over, 'not in the expected-red list' if want is None else ('the list expired %s' % EXPECTED_RED_UNTIL if _expired() else 'worse than the listed %dpx' % want), str(saw))
    elif cond and name in EXPECTED_RED:
        _GREEN_SEEN.add(name)
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + note + ('' if cond else '   saw: ' + str(saw)[:400]))
    if not cond: bad += 1

KEY = 'ab' * 32
NOTHING = {'first_name': True, 'last_name': False, 'postcode': False, 'email': False, 'mobile': True, 'mobile_required': False, 'marketing_optin': False}
EVERYTHING = {'first_name': True, 'last_name': True, 'postcode': True, 'email': True, 'mobile': True, 'mobile_required': False, 'marketing_optin': True}
THREE = {'mode': 'three', 'version': 'vpc-5-22nov', 'ticked': False, 'parties': [{'party': 'venueplay', 'name': 'venueplay'}, {'party': 'venue', 'name': 'The Royal Hotel'}, {'party': 'host', 'name': 'Quiz Masters Co'}]}
# THE DEFAULT NIGHT FROM 21 NOV 2026 (boxes ON): a venue that asks only first name + mobile, venueplay + the venue (TWN..; never an O, the code box refuses it),
# and the same with a visiting host (TNH..). Every size, the 667 px phones too: this is what most players now see.
THREE_NOTHING = {'mode': 'three', 'version': 'vpc-5-22nov', 'ticked': False, 'parties': [{'party': 'venueplay', 'name': 'venueplay'}, {'party': 'venue', 'name': 'The Royal Hotel'}]}
THREE_HOST = {'mode': 'three', 'version': 'vpc-5-22nov', 'ticked': False, 'parties': THREE['parties']}
# The room code says what the fake Worker answers. NEW..: a new phone; KNW..: known, nothing missing; ADD..: known, the
# venue added email; THR..: everything plus the three boxes.
NOTICE = {'version': 'vpn-1-19nov', 'before': 'By playing you agree to ', 'link': "venueplay's terms and privacy policy", 'after': '. If you give a first name and mobile, venueplay keeps them so you are not asked again.', 'box': ' Tick the offers box and this venue can send you offers.', 'href': '/privacy'}
NOTICE['text'] = NOTICE['before'] + NOTICE['link'] + NOTICE['after']
PRIV = os.path.expanduser('~/venue-enrich/reports/privacy-update-16nov/returning')
try: os.makedirs(PRIV, exist_ok=True)
except Exception: PRIV = ''
# RETURNING (Dean 16 Nov 2026): RSM.. a NEW venue asking the same fields; RMR.. a new venue asking one MORE (postcode);
# RNT.. the same venue, a second night. All known, no notice, the boxes as each sender's current answer.
MASK = '04\u2022\u2022 \u2022\u2022\u2022 246'
MASK2 = '04\u2022\u2022 \u2022\u2022\u2022 999'
RET = {
  'RSM': ({'mode': 'three', 'version': 'vpc-5-22nov', 'ticked': False, 'parties': [{'party': 'venueplay', 'name': 'venueplay', 'current': True}, {'party': 'venue', 'name': 'The Royal Hotel'}]}, []),
  'RMR': ({'mode': 'three', 'version': 'vpc-5-22nov', 'ticked': False, 'parties': [{'party': 'venueplay', 'name': 'venueplay', 'current': True}, {'party': 'venue', 'name': 'The Royal Hotel'}]}, ['postcode']),
  'RNT': ({'mode': 'three', 'version': 'vpc-5-22nov', 'ticked': False, 'parties': [{'party': 'venueplay', 'name': 'venueplay', 'current': True}, {'party': 'venue', 'name': 'The Royal Hotel', 'current': False}]}, []),
}
def answer_for(code):
    if code.startswith('RMR'): return dict(NOTHING, postcode=True)
    if code.startswith('ADD'): return dict(NOTHING, email=True)
    if code.startswith('THR'): return dict(EVERYTHING)
    return dict(NOTHING)
POSTS = []
LOCK = threading.Lock()


class Site(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, code, body, ctype):
        b = body.encode('utf-8') if isinstance(body, str) else body
        self.send_response(code); self.send_header('Content-Type', ctype); self.send_header('Content-Length', str(len(b)))
        self.send_header('Cache-Control', 'no-store'); self.end_headers(); self.wfile.write(b)
    def worker(self, body):
        u = urllib.parse.urlparse(self.path); p = u.path[len('/__worker'):]
        q = urllib.parse.parse_qs(u.query)
        code = str((body or {}).get('code') or q.get('code', [''])[0])
        J = lambda o: self.send(200, json.dumps(o), 'application/json')
        if p == '/join/info':
            return J({'ok': True, 'exists': True, 'venue_name': 'The Royal Hotel', 'collect': answer_for(code), 'age_gate': False, 'paper_bingo': False})
        if p == '/join/known':
            keys = (body or {}).get('keys') or []
            known = None
            if KEY in keys and (code.startswith('KNW') or code.startswith('ADD')):
                known = {'hello': 'Alan', 'need': ['email'] if code.startswith('ADD') else [], 'ix': keys.index(KEY)}
            consent = THREE if code.startswith('THR') else (THREE_NOTHING if code.startswith('TWN') else (THREE_HOST if code.startswith('TNH') else {'mode': 'single'}))
            if KEY in keys and code[:3] in RET:
                consent, need = RET[code[:3]]
                known = {'hello': 'Grace', 'need': need, 'ix': keys.index(KEY),
                         # a NEW venue: the mobile we hold is not yet its own (Dean 16 Nov 2026); since 17 Nov it is the
                         # "Playing as" line (mobile_masked), and "Not my number" when texts can be sent (change_number)
                         'confirm': [{'field': 'mobile', 'masked': MASK}] if code[:3] in ('RSM', 'RMR') else [],
                         'mobile_masked': MASK, 'change_number': code[:3] in ('RMR', 'RSM')}
            return J({'known': known, 'consent': consent, 'organiser': 'The Royal Hotel', 'notice': None if known else NOTICE})
        if p == '/join/number/start':
            return J({'ok': True, 'change_id': 'chg-1', 'to': MASK2, 'resend_in': 30})
        if p == '/join/number/verify':
            if str((body or {}).get('sms_code')) == '123456': return J({'ok': True, 'masked': MASK2})
            return self.send(400, json.dumps({'ok': False, 'error': 'That code is not right. 4 tries left.'}), 'application/json')
        if p == '/play/live':
            return J({'live': True, 'exists': True, 'age_gate': False, 'paper_bingo': False})
        if p in ('/join', '/capture'):
            b = body or {}
            r = {'token': 'tok-' + code, 'snapshot': None, 'ok': True, 'stored': True}
            if b.get('mobile') and b.get('first_name') and not b.get('known_keys'): r['known_key'] = KEY
            return J(r)
        return J({})
    def do_POST(self):
        n = int(self.headers.get('Content-Length') or 0); raw = self.rfile.read(n)
        if self.path.startswith('/__worker'):
            try: body = json.loads(raw.decode('utf-8') or '{}')
            except Exception: body = {}
            with LOCK: POSTS.append((urllib.parse.urlparse(self.path).path[len('/__worker'):], str(body.get('code') or ''), body))
            return self.worker(body)
        self.send(404, '{}', 'application/json')
    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if u.path.startswith('/__worker'): return self.worker({})
        if u.path == '/__fake/supabase.js':
            pre = 'window.__FAKE_DB={};window.__FAKE_SIGNED_IN=false;window.__FAKE_UID="x";\n'
            return self.send(200, pre + io.open(os.path.join(ROOT, 'tools/browser-rig/fake-supabase.js'), encoding='utf-8').read(), 'application/javascript')
        p = u.path
        if p == '/play': p = '/play.html'
        elif not os.path.splitext(p)[1]: p = p + '.html'
        f = os.path.normpath(os.path.join(SITE, p.lstrip('/')))
        if not f.startswith(SITE) or not os.path.isfile(f):
            return self.send(404, 'no', 'text/plain')
        ext = os.path.splitext(f)[1].lower()
        if ext in ('.html', '.js', '.css', '.json'):
            t = io.open(f, encoding='utf-8').read()
            t = t.replace('/app/vendor/supabase-js-2.118.0.min.js', '/__fake/supabase.js')
            t = t.replace('https://game.venueplay.com.au', '/__worker')
            return self.send(200, t, {'.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json'}[ext] + '; charset=utf-8')
        ct = {'.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg'}.get(ext, 'application/octet-stream')
        return self.send(200, open(f, 'rb').read(), ct)


def ask(sid, expr, wait=10):
    r = B.evaluate(sid, expr, wait)
    return None if r is None else r.get('result', {}).get('value')

def until(sid, expr, secs=15):
    t = time.time() + secs
    while time.time() < t:
        v = ask(sid, expr)
        if v: return v
        time.sleep(0.2)
    return False

def open_page(path, w, h, keys=None):
    tid = B.call('Target.createTarget', {'url': 'about:blank', 'newWindow': True})['targetId']
    sid = B.call('Target.attachToTarget', {'targetId': tid, 'flatten': True})['sessionId']
    B.call('Page.enable', {}, session=sid)
    B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 2, 'mobile': True}, session=sid)
    pre = 'try{localStorage.clear();sessionStorage.clear();%s}catch(e){}' % (('localStorage.setItem("vpKnownKeys",%s);' % json.dumps(json.dumps(keys))) if keys else '')
    B.call('Page.addScriptToEvaluateOnNewDocument', {'source': 'if(!window.__vpPre){window.__vpPre=1;if(!sessionStorage.getItem("__vpOnce")){%s;sessionStorage.setItem("__vpOnce","1");}}' % pre}, session=sid)
    B.call('Page.navigate', {'url': BASE + path}, session=sid)
    return tid, sid

def shot(sid, name):
    if not SHOTS: return
    try:
        time.sleep(0.3)
        r = B.call('Page.captureScreenshot', {'format': 'png'}, session=sid)
        f = os.path.join(SHOTS, name + '.png')
        open(f, 'wb').write(base64.b64decode(r['data']))
        print('  shot ' + f)
    except Exception as e:
        print('  (no screenshot: %s)' % e)

READY = '!!document.getElementById("nameIn") && !document.getElementById("joinBtn").disabled && document.getElementById("joinBtn").textContent.indexOf("Loading")<0'
LOOK = r"""(function(){
  var v=document.getElementById("vJoin"), b=document.getElementById("joinBtn"), r=b.getBoundingClientRect();
  var ids=[].slice.call(document.querySelectorAll("#vJoin input")).filter(function(e){ return e.offsetParent!==null; }).map(function(e){ return e.id; });
  var labs=[].slice.call(document.querySelectorAll("#joinExtra label")).map(function(l){ var i=l.querySelector("input"); return [l.textContent.trim(), !!(i&&i.checked)]; });
  /* BODY is the scroller on these pages (html and body are height:100%, body overflow-x:hidden), so
     document.scrollingElement.scrollHeight always reads the screen height: take the larger of html and body, and our
     logo's foot, or a foot logo below the fold passes as "one screen" (M2 phone review, 19 Nov 2026) */
  var de=document.documentElement, bd=document.body, ft=document.querySelector(".pfoot"), fr=(ft&&ft.offsetParent!==null)?ft.getBoundingClientRect():null;
  return JSON.stringify({ ids:ids, labs:labs, text:(v?v.innerText:""), btnBottom:Math.round(r.bottom), btnTop:Math.round(r.top), vh:innerHeight,
    scroll:Math.round(Math.max(de.scrollHeight, bd.scrollHeight)), footBottom:(fr?Math.round(fr.bottom):0), notme:!!document.getElementById("vpKnownNotMe"),
    head:((document.getElementById("joinHead")||{}).textContent||""), keys:localStorage.getItem("vpKnownKeys") });
})()"""
def look(sid): return json.loads(ask(sid, LOOK) or '{}')
def fits(L):
    """One screen, no scroll: Join on screen AND nothing below the fold (html/body scrollHeight, our logo's foot). When Join
    is on screen but something is below, the answer is left to ok() for THIS row: red unless the row is in the dated
    EXPECTED_RED list within its px (every fits() call here sits inside the ok() that reports it)."""
    _SOFT['over'] = None
    if not (bool(L) and L.get('btnBottom', 9999) <= L.get('vh', 0)): return False
    over = max(L.get('scroll', 9999), L.get('footBottom', 0)) - L.get('vh', 0)
    if over <= 1: return True
    _SOFT['over'] = over
    return True

def fill(sid, vals):
    ask(sid, '(function(){ var v=%s; for(var k in v){ var e=document.getElementById(k); if(e){ e.value=v[k]; e.dispatchEvent(new Event("input",{bubbles:true})); } } return true; })()' % json.dumps(vals))

def joins(code, secs=6):
    t = time.time() + secs
    while time.time() < t:
        with LOCK:
            got = [b for (p, c, b) in POSTS if c == code and p in ('/join', '/capture') and (b.get('first_name') or b.get('known_keys'))]
        if got: return got
        time.sleep(0.2)
    return []
def knowns(code):
    with LOCK: return [b for (p, c, b) in POSTS if c == code and p == '/join/known']

PAGES = [('bingo', '/play'), ('musical', '/app/musical/play.html'), ('trivia', '/app/trivia/play.html')]
ALPHA = 'ACDEFGHJKMNPQRSTUVWXYZ2345679'
CODES = iter(a + b + c for a in ALPHA for b in ALPHA for c in ALPHA)
def code(prefix): return prefix + next(CODES)

def phone(game, path, w, h):
    sep = '&' if '?' in path else '?'
    team = game == 'trivia'
    size = '%dx%d' % (w, h)
    print('\n%s phone at %s' % (game, size))

    # N + J: a new phone
    c = code('NEW'); tid, sid = open_page(path + sep + 'room=' + c, w, h)
    try:
        ok('N %s %s: the join screen is up' % (game, size), until(sid, READY + ' && !!document.getElementById("xMobile")'), ask(sid, 'document.getElementById("vJoin").innerText.slice(0,300)'))
        time.sleep(0.6)
        L = look(sid); shot(sid, '%s-%s-1-new' % (game, size))
        want = ['nameIn', 'xFirst', 'xMobile'] if team else ['nameIn', 'xMobile']
        ok('N %s %s: a venue that collects nothing asks %s' % (game, size, ', '.join(want)), L.get('ids') == want, L.get('ids'))
        ok('N %s %s: no line saying the venue gets the details (only a ticked box shares them, Dean 16 Nov)' % (game, size), 'Your details go to' not in L.get('text', '') and 'go to the venue' not in L.get('text', ''), L.get('text'))
        ok('N %s %s: the heading is "Join the game" (Dean 16 Nov: never "Your name")' % (game, size), team or L.get('head') == 'Join the game', L.get('head'))
        ok('N %s %s: the notice link is quiet: the line\'s own colour, no underline' % (game, size), ask(sid, '(function(){ var a=document.querySelector("#vpJoinNotice a"), p=a&&a.parentNode; if(!a) return false; var A=getComputedStyle(a), B=getComputedStyle(p); return A.color===B.color && A.fontWeight===B.fontWeight && A.textDecorationLine==="none"; })()'), '')
        ok('N %s %s: one screen, no scroll, Join on screen' % (game, size), fits(L), dict((k, L.get(k)) for k in ('btnBottom', 'scroll', 'vh')))
        ok('N %s %s: the first-game notice, once, its link on "venueplay\'s terms and privacy policy"' % (game, size), NOTICE['text'] in L.get('text', '') and ask(sid, '!!document.querySelector("#vpJoinNotice a[href=\\"/privacy\\"]")'), L.get('text'))
        fill(sid, {'nameIn': 'Quiz Kids' if team else 'Alan', 'xFirst': 'Alan', 'xMobile': '0412 345 678'})
        ask(sid, 'document.getElementById("joinBtn").click(); true')
        got = joins(c)
        ok('J %s %s: the join sends the first name and mobile' % (game, size), bool(got) and got[0].get('first_name') == 'Alan' and got[0].get('mobile') == '0412 345 678', got)
        ok('J %s %s: and says which notice it showed' % (game, size), bool(got) and got[0].get('notice_version') == 'vpn-1-19nov', got)
        ok('J %s %s: the key the Worker hands back is kept on the phone' % (game, size), until(sid, 'localStorage.getItem("vpKnownKeys")===%s' % json.dumps(json.dumps([KEY])), 6), ask(sid, 'localStorage.getItem("vpKnownKeys")'))
    finally:
        B.close_tab(tid)

    # K: the same phone, the next game
    c = code('KNW'); tid, sid = open_page(path + sep + 'room=' + c, w, h, keys=[KEY])
    try:
        ok('K %s %s: the join screen is up with the first name' % (game, size), until(sid, READY + ' && !!document.getElementById("vpKnownNotMe")'), ask(sid, 'document.getElementById("vJoin").innerText.slice(0,300)'))
        time.sleep(0.6)
        L = look(sid); shot(sid, '%s-%s-2-known' % (game, size))
        kb = knowns(c)
        ok('K %s %s: /join/known was asked with the key' % (game, size), bool(kb) and KEY in (kb[-1].get('keys') or []), kb)
        ok('K %s %s: no name, no hello, only a small "Not my details" link' % (game, size), 'Not my details' in L.get('text', '') and L.get('notme') and 'alan' not in L.get('text', '').lower() and 'welcome' not in L.get('text', '').lower(), [L.get('head'), L.get('text')])
        ok('K %s %s: the notice does not show again' % (game, size), NOTICE['after'].strip('. ') not in L.get('text', ''), L.get('text'))
        ok('K %s %s: no box for anything held (%s)' % (game, size, 'the team name only' if team else 'none at all'), L.get('ids') == (['nameIn'] if team else []), L.get('ids'))
        ok('K %s %s: no detail we hold anywhere on the screen (no number, no @)' % (game, size), '0412' not in L.get('text', '') and '@' not in L.get('text', ''), L.get('text'))
        ok('K %s %s: one screen, no scroll' % (game, size), fits(L), L)
        if team: fill(sid, {'nameIn': 'Quiz Kids'})
        ask(sid, 'document.getElementById("joinBtn").click(); true')
        got = joins(c)
        ok('K %s %s: the join sends the key and no detail' % (game, size), bool(got) and got[0].get('known_keys') == [KEY] and not got[0].get('mobile') and not (team and got[0].get('first_name')), got)
    finally:
        B.close_tab(tid)

    # A: a field the venue added since
    c = code('ADD'); tid, sid = open_page(path + sep + 'room=' + c, w, h, keys=[KEY])
    try:
        until(sid, READY + ' && !!document.getElementById("vpKnownNotMe")'); time.sleep(0.6)
        L = look(sid); shot(sid, '%s-%s-3-known-new-field' % (game, size))
        ok('A %s %s: only the email box (the venue added it since)' % (game, size), L.get('ids') == (['nameIn', 'xEmail'] if team else ['xEmail']), L.get('ids'))
        ok('A %s %s: one screen, no scroll' % (game, size), fits(L), L)
        # M: Not me
        ask(sid, 'document.getElementById("vpKnownNotMe").click(); true'); time.sleep(0.5)
        L = look(sid); shot(sid, '%s-%s-4-not-me' % (game, size))
        ok('M %s %s: Not my details takes the key off the phone and the full form is back' % (game, size), L.get('keys') == '[]' and 'xMobile' in L.get('ids', []) and 'nameIn' in L.get('ids', []) and not L.get('notme'), L)
    finally:
        B.close_tab(tid)

    # T: everything asked, plus the three boxes (a visiting host); a 667 px phone is not asked to fit all of that
    if h < 700: return
    c = code('THR'); tid, sid = open_page(path + sep + 'room=' + c, w, h)
    try:
        until(sid, READY + ' && !!document.getElementById("xConsent3")'); time.sleep(0.6)
        L = look(sid); shot(sid, '%s-%s-5-three-boxes' % (game, size))
        ok('T %s %s: three boxes, UNTICKED to start: venueplay, the venue, the host' % (game, size), L.get('labs') == [['venueplay', False], ['The Royal Hotel', False], ['Quiz Masters Co', False]], L.get('labs'))
        ok('T %s %s: the heading and the line under, word for word' % (game, size), 'Yes! Send me news and offers by SMS and email from:' in L.get('text', '') and 'Each one uses your details under its own privacy policy. Unsubscribe any time.' in L.get('text', ''), L.get('text'))
        ok('T %s %s: a venue asking everything plus the three boxes is still one screen, no scroll' % (game, size), fits(L), dict((k, L.get(k)) for k in ('btnBottom', 'scroll', 'vh')))
        fill(sid, {'nameIn': 'Quiz Kids' if team else 'Bo', 'xFirst': 'Bo', 'xMobile': '0412 000 111'})
        ask(sid, 'document.getElementById("xC_venueplay").click(); document.getElementById("xC_venue").click(); document.getElementById("joinBtn").click(); true')
        got = joins(c)
        ok('T %s %s: each answer its own: venueplay and the venue ticked go as true, the host box left unticked goes as false' % (game, size), bool(got) and got[0].get('consent') == {'venueplay': True, 'venue': True, 'host': False}, got)
    finally:
        B.close_tab(tid)


def t0(game, path, w, h):
    """THE DEFAULT NIGHT with the boxes ON (21 Nov 2026): a new phone at a venue asking only first name + mobile, the owner
    (two boxes) and a visiting host (three), at every size including the short phones (320x568, and 375x553: an iPhone SE
    in Safari with its toolbars; review 1 MUST 2)."""
    sep = '&' if '?' in path else '?'
    team = game == 'trivia'
    size = '%dx%d' % (w, h)
    print('\n%s default night, boxes on, at %s' % (game, size))
    for pre, want in (('TWN', [['venueplay', False], ['The Royal Hotel', False]]),
                      ('TNH', [['venueplay', False], ['The Royal Hotel', False], ['Quiz Masters Co', False]])):
        c = code(pre); tid, sid = open_page(path + sep + 'room=' + c, w, h)
        try:
            until(sid, READY + ' && !!document.getElementById("xConsent3")'); time.sleep(0.6)
            L = look(sid); shot(sid, '%s-%s-5-%s-default-boxes' % (game, size, pre.lower()))
            tag = 'a visiting host' if pre == 'TNH' else 'the owner'
            ok('T0 %s %s %s: the default night shows the boxes, every one UNTICKED' % (game, size, tag), L.get('labs') == want, L.get('labs'))
            ok('T0 %s %s %s: no one offers tick beside them' % (game, size, tag), 'xOptin' not in L.get('ids', []), L.get('ids'))
            ok('T0 %s %s %s: one screen, no scroll, Join on screen' % (game, size, tag), fits(L), dict((k, L.get(k)) for k in ('btnBottom', 'scroll', 'vh')))
            fill(sid, {'nameIn': 'Quiz Kids' if team else 'Di', 'xFirst': 'Di', 'xMobile': '0412 000 222'})
            ask(sid, 'document.getElementById("joinBtn").click(); true')
            got = joins(c)
            nobody = dict((x['party'], False) for x in (THREE_HOST if pre == 'TNH' else THREE_NOTHING)['parties'])
            ok('T0 %s %s %s: Join with no box touched sends every sender as false, and no venue opt-in' % (game, size, tag), bool(got) and got[0].get('consent') == nobody and got[0].get('marketing_optin') is not True, got)
        finally:
            B.close_tab(tid)



def t360(game, path, w, h):
    """A 360-WIDE PHONE (29 Nov 2026 follow-up, builds/row-fits6-followups-29nov.md): the T screen (everything asked plus
    a visiting host's three boxes) at 360x780 and 360x800, the boxes and the one-screen rule only. The bingo phone ran 34
    and 14px past these screens (Join on screen, our logo and Help below) until vp-phone.css's 360-wide rule."""
    sep = '&' if '?' in path else '?'
    size = '%dx%d' % (w, h)
    print('\n%s three boxes at %s' % (game, size))
    c = code('THR'); tid, sid = open_page(path + sep + 'room=' + c, w, h)
    try:
        until(sid, READY + ' && !!document.getElementById("xConsent3")'); time.sleep(0.6)
        L = look(sid); shot(sid, '%s-%s-5-three-boxes' % (game, size))
        ok('T %s %s: three boxes, UNTICKED to start: venueplay, the venue, the host' % (game, size), L.get('labs') == [['venueplay', False], ['The Royal Hotel', False], ['Quiz Masters Co', False]], L.get('labs'))
        ok('T %s %s: a venue asking everything plus the three boxes is still one screen, no scroll' % (game, size), fits(L), dict((k, L.get(k)) for k in ('btnBottom', 'scroll', 'footBottom', 'vh')))
    finally:
        B.close_tab(tid)


def returning(game, path, w, h):
    """Dean 16 Nov 2026: what a RETURNING player sees, not creepy. Frames to reports/privacy-update-16nov/returning/."""
    sep = '&' if '?' in path else '?'
    team = game == 'trivia'
    size = '%dx%d' % (w, h)
    print('\n%s returning player at %s' % (game, size))
    for pre, tag, want_box, ticks in (('RSM', '1-new-venue-same-fields', [], [['venueplay', True], ['The Royal Hotel', False]]),
                                      ('RMR', '2-new-venue-one-more-field', ['xPost'], [['venueplay', True], ['The Royal Hotel', False]]),
                                      ('RNT', '3-same-venue-second-night', [], [['venueplay', True], ['The Royal Hotel', False]])):
        c = code(pre); tid, sid = open_page(path + sep + 'room=' + c, w, h, keys=[KEY])
        try:
            ok('R %s %s %s: up with the first name' % (game, size, tag), until(sid, READY + ' && !!document.getElementById("vpKnownNotMe") && !!document.getElementById("xConsent3")'), ask(sid, 'document.getElementById("vJoin").innerText.slice(0,300)'))
            time.sleep(0.6)
            L = look(sid)
            if PRIV:
                try:
                    r = B.call('Page.captureScreenshot', {'format': 'png'}, session=sid)
                    f = os.path.join(PRIV, '%s-%s-%s.png' % (game, size, tag)); open(f, 'wb').write(base64.b64decode(r['data'])); print('  shot ' + f)
                except Exception as e: print('  (no screenshot: %s)' % e)
            t = L.get('text', '')
            newv = pre in ('RSM', 'RMR')
            ok('R %s %s %s: "Playing as Grace, 04.. ... 246" and "Not me"; no address, no venue played at (Dean 17 Nov)' % (game, size, tag), ('Playing as Grace, ' + MASK) in t and 'Not me' in t and '@' not in t and 'welcome' not in t.lower() and 'last played' not in t.lower(), t)
            if newv:
                ok('R %s %s %s: no one-tap row and no "Different number": the number on the line is the one used' % (game, size, tag), 'Mobile for' not in t and 'Use this' not in t and 'Different number' not in t and '412' not in t, t)
            else:
                ok('R %s %s %s: the same venue already has it: the same line, no mobile row' % (game, size, tag), 'Mobile for' not in t and ('Playing as Grace, ' + MASK) in t and 'Not my number' not in t, t)
            ok('R %s %s %s: boxes asked: %s' % (game, size, tag, want_box or 'none'), [i for i in L.get('ids', []) if i.startswith('x') and not i.startswith('xC_')] == want_box, L.get('ids'))
            ok('R %s %s %s: each sender\'s current answer, a new sender unticked' % (game, size, tag), L.get('labs') == ticks, L.get('labs'))
            ok('R %s %s %s: no first-game notice again' % (game, size, tag), NOTICE['after'].strip('. ') not in t, t)
            ok('R %s %s %s: one screen, no scroll' % (game, size, tag), fits(L), dict((k, L.get(k)) for k in ('btnBottom', 'scroll', 'vh')))
            if pre == 'RSM':
                if PRIV:
                    try:
                        r = B.call('Page.captureScreenshot', {'format': 'png'}, session=sid)
                        f = os.path.join(PRIV, '%s-%s-5-playing-as.png' % (game, size)); open(f, 'wb').write(base64.b64decode(r['data'])); print('  shot ' + f)
                    except Exception as e: print('  (no screenshot: %s)' % e)
                if team: fill(sid, {'nameIn': 'Quiz Kids'})
                ask(sid, 'document.getElementById("xC_venue").click(); document.getElementById("joinBtn").click(); true')   # a new venue's box starts unticked (21 Nov 2026): the player ticks it
                got = joins(c)
                ok('R %s %s: venue box ticked by the player: the join asks for the number on the line to be used, and sends no number' % (game, size), bool(got) and got[0].get('use_fields') == ['mobile'] and not got[0].get('mobile') and (got[0].get('consent') or {}).get('venue') is True, got)
            if pre == 'RMR':
                ask(sid, 'document.getElementById("vpKnownNotNum").click(); true'); time.sleep(0.4)
                L2 = look(sid)
                if PRIV:
                    try:
                        r = B.call('Page.captureScreenshot', {'format': 'png'}, session=sid)
                        f = os.path.join(PRIV, '%s-%s-6-not-my-number.png' % (game, size)); open(f, 'wb').write(base64.b64decode(r['data'])); print('  shot ' + f)
                    except Exception as e: print('  (no screenshot: %s)' % e)
                ok('R %s %s: Not my number: the line becomes a small form asking the new mobile (never a join box)' % (game, size), 'vpNumIn' in L2.get('ids', []) and 'xMobile' not in L2.get('ids', []) and 'Your new mobile' in L2.get('text', '') and ask(sid, 'document.getElementById("vpNumIn").value===""'), L2.get('ids'))
                ok('R %s %s: ...still one screen, no scroll' % (game, size), fits(L2), dict((k, L2.get(k)) for k in ('btnBottom', 'scroll', 'vh')))
            if pre == 'RNT':
                ask(sid, 'document.getElementById("vpKnownNotMe").click(); true'); time.sleep(0.5)
                L = look(sid)
                if PRIV:
                    try:
                        r = B.call('Page.captureScreenshot', {'format': 'png'}, session=sid)
                        f = os.path.join(PRIV, '%s-%s-4-not-me.png' % (game, size)); open(f, 'wb').write(base64.b64decode(r['data'])); print('  shot ' + f)
                    except Exception as e: print('  (no screenshot: %s)' % e)
                ok('R %s %s: Not me clears it: the normal empty form, every box fresh and unticked' % (game, size), L.get('keys') == '[]' and 'xMobile' in L.get('ids', []) and 'Playing as' not in L.get('text', '') and bool(L.get('labs')) and not any(x[1] for x in L.get('labs', [])) and ask(sid, '(document.getElementById("nameIn")||{}).value===""'), L)
        finally:
            B.close_tab(tid)


def number_flow(game, path, w, h):
    """17 Nov 2026 (one number per player): every state the feature adds, one screen with the Join button in view, at 320/375/390."""
    sep = '&' if '?' in path else '?'
    team = game == 'trivia'
    size = '%dx%d' % (w, h)
    print('\n%s "Not my number" states at %s' % (game, size))
    for pre, label in (('RMR', 'extra-box'), ('RSM', 'same-fields')):
        c = code(pre); tid, sid = open_page(path + sep + 'room=' + c, w, h, keys=[KEY])
        try:
            if not until(sid, READY + ' && !!document.getElementById("vpKnownNotMe") && !!document.getElementById("xConsent3")'):
                ok('N %s %s %s: page up' % (game, size, label), False, ask(sid, 'document.body.innerText.slice(0,200)')); continue
            time.sleep(0.5)
            L = look(sid); shot(sid, 'num-%s-%s-%s-1-playing-as' % (label, game, size))
            ok('N %s %s %s: "Playing as" line + Not my number, Join in view, no scroll' % (game, size, label), 'Not my number' in L.get('text', '') and fits(L), dict((k, L.get(k)) for k in ('btnBottom', 'scroll', 'vh')))
            ask(sid, 'document.getElementById("vpKnownNotNum").click(); true'); time.sleep(0.4)
            L = look(sid); shot(sid, 'num-%s-%s-%s-2-new-mobile' % (label, game, size))
            ok('N %s %s %s: new-mobile form, Join in view, no scroll' % (game, size, label), 'Text me a code' in ask(sid, 'document.getElementById("vpNumGo").innerText') and fits(L), dict((k, L.get(k)) for k in ('btnBottom', 'scroll', 'vh')))
            fill(sid, {'vpNumIn': '0412 000 999'})
            ask(sid, 'document.getElementById("vpNumGo").click(); true')
            ok('N %s %s %s: code step up' % (game, size, label), until(sid, 'document.getElementById("vpNumGo").innerText==="Confirm"'), ask(sid, 'document.getElementById("vJoin").innerText.slice(0,300)'))
            time.sleep(0.3); L = look(sid); shot(sid, 'num-%s-%s-%s-3-code' % (label, game, size))
            ok('N %s %s %s: code step (Sent to, Resend, Cancel), Join in view, no scroll' % (game, size, label), 'Sent to' in L.get('text', '') and 'Resend' in L.get('text', '') and 'Cancel' in L.get('text', '') and fits(L), dict((k, L.get(k)) for k in ('btnBottom', 'scroll', 'vh')))
            fill(sid, {'vpNumIn': '000000'})
            ask(sid, 'document.getElementById("vpNumGo").click(); true')
            ok('N %s %s %s: wrong code shows the error line' % (game, size, label), until(sid, '(document.getElementById("vpNumErr")||{}).innerText.indexOf("not right")>=0'), ask(sid, 'document.getElementById("vJoin").innerText.slice(0,300)'))
            time.sleep(0.3); L = look(sid); shot(sid, 'num-%s-%s-%s-4-wrong-code' % (label, game, size))
            ok('N %s %s %s: with the error line, Join still in view, no scroll' % (game, size, label), fits(L), dict((k, L.get(k)) for k in ('btnBottom', 'scroll', 'vh')))
            ask(sid, 'document.getElementById("vpNumAgain").click(); true'); time.sleep(0.5)
            L = look(sid); shot(sid, 'num-%s-%s-%s-5-wait-error' % (label, game, size))
            ok('N %s %s %s: Resend inside 30 s: the wait line, Join in view' % (game, size, label), 'Please wait' in L.get('text', '') and fits(L), dict((k, L.get(k)) for k in ('btnBottom', 'scroll', 'vh')))
            fill(sid, {'vpNumIn': '123456'})
            ask(sid, 'document.getElementById("vpNumGo").click(); true')
            ok('N %s %s %s: right code: the line shows the new number' % (game, size, label), until(sid, '(document.getElementById("vpPlayingAs")||{}).innerText&&document.getElementById("vpPlayingAs").innerText.indexOf("999")>=0'), ask(sid, 'document.getElementById("vJoin").innerText.slice(0,300)'))
            time.sleep(0.3); L = look(sid); shot(sid, 'num-%s-%s-%s-6-changed' % (label, game, size))
            ok('N %s %s %s: after the change, Join in view, no scroll, no form left' % (game, size, label), fits(L) and 'vpNumIn' not in L.get('ids', []), dict((k, L.get(k)) for k in ('btnBottom', 'scroll', 'vh')))
        finally:
            B.close_tab(tid)


if __name__ == '__main__':
    if not gatelib.hold_lock_or_refuse('known-phone-in-chrome', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        sys.exit(2)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Site)
    srv.socket.listen(128)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    BASE = 'http://127.0.0.1:%d' % srv.server_address[1]
    B = VL.Browser()
    try:
        for w, h in ((375, 667), (375, 812), (390, 844)):
            for g, p in PAGES:
                phone(g, p, w, h)
        for w, h in ((320, 568), (375, 553), (375, 667), (375, 812), (390, 844)):
            for g, p in PAGES:
                t0(g, p, w, h)
        for w, h in ((360, 780), (360, 800)):
            for g, p in PAGES:
                t360(g, p, w, h)
        for w, h in ((375, 667), (390, 844)):
            for g, p in PAGES:
                returning(g, p, w, h)
        for w, h in ((320, 568), (375, 667), (390, 844)):
            for g, p in PAGES:
                number_flow(g, p, w, h)
    finally:
        try: B.close()
        except Exception: pass
        srv.shutdown()
    stale_check()
    print('\n%d checks, %d failed' % (ran, bad))
    print('ALL %d CHECKS PASSED' % ran if not bad else 'FAILED %d of %d' % (bad, ran))
    sys.exit(1 if bad else 0)
