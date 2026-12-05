#!/usr/bin/env python3
"""HOSTED BY ON THE TV AT A HOST PLAN PUB, FROM THE LINK HQ MAKES (host proof G1c, 1 Dec 2026; builds/HOST-PROOF-B-1DEC.md
gap 5: claims E3 and E13; builds/HOST-PROOF-G1-1DEC.md).

The host emails (reports/host-emails-v2-30nov.md) promise "your name on screen" (E3: on by default at a host plan pub) and
"your logo on the TV" (E13). The pieces were proven apart: the billing Worker's venue-link writes the host's staff row with
Hosted by on for the link's games and seeds the card from the trading name (host-plan-next 2 and 10, jsc), the game
Worker hands that card to the console (test-hosted-by-game, jsc), and hosted-by-in-chrome paints a card an OWNER set at
a paying venue. No Chrome suite ever showed the TV at a pub linked to a host plan. This one runs the chain:

  1. THE LINK, in the REAL billing Worker (tools/browser-rig/billing-stdio.js in jsc, no browser): HQ links Creek Tavern
     to Quiz Co Rig for trivia and musical bingo, and The Wharf for trivia only. The host's own login gets a 'host'
     staff row at each with Hosted by ON for exactly the link's games (no owner switched anything), and ONE card named
     from the trading name, with no logo. The host then uploads a logo on their page (/host-plan/logo-save).
  2. THE TV, in Chrome on the browser rig (tools/browser-rig/rig.py: the REAL game Worker in jsc, the host's own trivia or
     musical bingo console, tv.html on the pub's link), the game Worker's database holding exactly the rows step 1 wrote
     (venue id moved to the rig's pub), VPH_HOST_PLAN '1' on both Workers inside this rig only:
       trivia     the lobby and the first question say "Hosted by Quiz Co Rig" on a 1920x1080 TV, the line on one line
                  and on screen, no logo picture (none uploaded yet)
       musical    the musical bingo lobby says it too, on a 1280x720 TV
       logo       after the upload, the TV carries the host's logo from our own venue-logos/hosts/<login>/ storage
       trivia only  at The Wharf (link: trivia only) musical bingo shows NO Hosted by line
       off        Hosted by switched off on the host's row (the setting): the trivia lobby shows NO line
     and no script error on any TV or console.

Nothing is sent and nothing writes to Stripe in step 1 (the hook, Mobile Message / ClickSend, Resend and Stripe are
read, each with a control). Takes /tmp/vp-heavy.lock first.

    python3 tools/hosted-by-plan-tv-in-chrome.test.py [trivia|musical|logo|trivia-only|off]
"""
import base64, json, os, re, struct, sys, time, zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
ran = bad = 0
SET = '5e75e75e-0000-4000-8000-000000000003'
HOSTID = '66666666-6666-4666-8666-666666666631'
CREEK = '22222222-2222-4222-8222-222222222231'
WHARF = '22222222-2222-4222-8222-222222222232'
NAME = 'Quiz Co Rig'
R = None
LINKED = {}   # what step 1's real billing Worker wrote: staff rows by venue, the card


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:500]))
    sys.stdout.flush()
    if not cond: bad += 1


def png_data(w, h):
    rows = bytearray()
    for y in range(h):
        rows.append(0)
        for x in range(w):
            rows += bytes((255, 194, 75, 255) if x < w // 2 else (0, 0, 0, 0))
    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    raw = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
           + chunk(b'IDAT', zlib.compress(bytes(rows), 9)) + chunk(b'IEND', b''))
    return 'data:image/png;base64,' + base64.b64encode(raw).decode()


def link_step():
    """Step 1: the real billing Worker links two pubs and the host uploads a logo. No browser."""
    import admin_site
    print('\n1. HQ links two pubs to the host (the real billing Worker, no browser)')
    B = admin_site.BillingWorker(ROOT)
    try:
        uid = B.info['uid']
        H = {'Authorization': 'Bearer fake-token'}
        B.env(VPH_HOST_PLAN='1')
        B.env(SEND_SMS_HOOK_URL='https://sms-hook.rig/', SEND_SMS_HOOK_SECRET='dGVzdC1zZWNyZXQtb25seQ==',
              MOBILEMESSAGE_USERNAME='rig-mm-user', MOBILEMESSAGE_PASSWORD='rig-mm-pass',
              CLICKSEND_USERNAME='rig-cs-user', CLICKSEND_API_KEY='rig-cs-key')
        texts = lambda: B._send({'ask': 'texts'})['body'] + B._send({'ask': 'sms'})['body']
        writes = lambda calls: [c for c in (calls or []) if str(c.get('method') or '') != 'GET']
        B.seed('vp_platform_admins', [{'auth_user_id': uid, 'role': 'owner', 'label': 'Dean'}])
        B.seed('vp_host_accounts', [{'id': HOSTID, 'auth_user_id': uid, 'trading_name': NAME, 'status': 'active', 'plan_on': True}])
        B.seed('vp_venues', B.table('vp_venues') + [
            {'id': v, 'name': n, 'slug': s, 'status': 'active', 'founding_id': None, 'group_id': None, 'host_account_id': HOSTID, 'au_state': 'QLD', 'postcode': '4224'}
            for v, n, s in ((CREEK, 'Creek Tavern', 'creek-tavern'), (WHARF, 'The Wharf', 'the-wharf'))])
        for t in ('vp_venue_staff', 'vp_host_venues', 'vp_host_brands', 'vp_host_events'):
            B.seed(t, [])
        r1 = B.ask('POST', '/admin/host-plan/venue-link', {'host_id': HOSTID, 'venue_id': CREEK, 'games': ['trivia', 'musical'], 'team_count': 6}, H)
        r2 = B.ask('POST', '/admin/host-plan/venue-link', {'host_id': HOSTID, 'venue_id': WHARF, 'games': ['trivia'], 'team_count': 4}, H)
        ok('HQ links Creek Tavern (trivia and musical bingo) and The Wharf (trivia only): both 200, access made',
           r1.get('status') == 200 and r2.get('status') == 200 and (r1.get('body') or {}).get('access') == 'made' and (r2.get('body') or {}).get('access') == 'made', [r1, r2])
        staff = {s['venue_id']: s for s in B.table('vp_venue_staff') if s.get('auth_user_id') == uid}
        ok('the host\'s OWN login gets a host row at each pub, named from the trading name',
           sorted(staff) == sorted([CREEK, WHARF]) and all(s.get('role') == 'host' and s.get('display_name') == NAME for s in staff.values()), staff)
        ok('Hosted by is ON by default for exactly the link\'s games: Creek Tavern both, The Wharf trivia only',
           (staff.get(CREEK) or {}).get('hosted_by') == {'trivia': True, 'musical': True} and (staff.get(WHARF) or {}).get('hosted_by') == {'trivia': True, 'musical': False}, staff)
        cards = B.table('vp_host_brands')
        ok('ONE card for the login, named "%s" from the trading name, no logo' % NAME,
           len(cards) == 1 and cards[0].get('auth_user_id') == uid and cards[0].get('name') == NAME and not cards[0].get('logo_url'), cards)
        lg = B.ask('POST', '/host-plan/logo-save', {'logo_data': png_data(400, 200)}, H)
        url = ((lg.get('body') or {}).get('brand') or {}).get('logo_url') or ''
        ok('the host uploads a logo on their page: stored under venue-logos/hosts/<their login>/', lg.get('status') == 200
           and '/storage/v1/object/public/venue-logos/hosts/%s/' % uid in url and B.table('vp_host_brands')[0].get('logo_url') == url, lg)
        sc = B.stripe() or []
        ok('nothing was sent (no email; no text through the SMS hook, Mobile Message or ClickSend) and nothing wrote to Stripe (any call but a GET is a write)',
           not B.sent() and not texts() and not writes(sc), [B.sent(), texts(), sc])
        LINKED.update({'uid': uid, 'staff': staff, 'card': dict(cards[0]), 'logo_path': url.split('/storage/v1/object/public/', 1)[-1]})
        t0 = len(texts())
        rh = B._send({'ask': 'control', 'via': 'hook'})
        t1 = len(texts())
        s0 = len(B._send({'ask': 'sms'})['body'])
        rp = B._send({'ask': 'control', 'via': 'provider'})
        t2 = len(texts())
        sms_new = [x.get('url', '') for x in B._send({'ask': 'sms'})['body'][s0:]]
        ok('CONTROL: a code text through the SMS hook is counted EXACTLY once, and one through vpaSendSms EXACTLY twice, once at api.mobilemessage.com.au and once at rest.clicksend.com',
           rh.get('status') == 200 and rp.get('status') == 200 and t1 == t0 + 1 and t2 == t1 + 2 and len(sms_new) == 2
           and any(u.startswith('https://api.mobilemessage.com.au/') for u in sms_new) and any(u.startswith('https://rest.clicksend.com/') for u in sms_new),
           [rh, rp, t1 - t0, t2 - t1, sms_new])
        e0 = len(B.sent())
        re_ = B._send({'ask': 'control', 'via': 'email'})
        ok('CONTROL: an email through Resend (vpaSendEmail) is counted EXACTLY once', re_.get('status') == 200 and len(B.sent()) == e0 + 1, [re_, len(B.sent()) - e0])
        # Step 1 seeded vp_venue_staff empty, so the owner's row goes back for this control only (LINKED was taken above).
        B.seed('vp_platform_admins', [])
        B.seed('vp_venue_staff', B.table('vp_venue_staff') + [{'id': 's1', 'auth_user_id': uid, 'venue_id': B.info['venue'], 'role': 'owner', 'permissions': None, 'display_name': 'Olive Owner'}])
        n0 = len(B.stripe() or [])
        rs = B.ask('POST', '/account/portal', {}, {'Authorization': 'Bearer fake-token', 'X-VP-Venue': B.info['venue'], 'Content-Type': 'application/json'})
        new = (B.stripe() or [])[n0:]
        ok('CONTROL: a real Stripe-writing route (/account/portal) is recorded as ONE POST and counted as a write',
           rs.get('status') == 200 and len(new) == 1 and new[0].get('method') == 'POST' and writes(new) == new, [rs, new])
    finally:
        B.close()


TVHB = r'''(function(){ var f=document.getElementById("gameFrame"), d=f && f.contentDocument; if(!d) return JSON.stringify({none:1});
  function shown(e){ if(!e) return false; var s=d.defaultView.getComputedStyle(e), b=e.getBoundingClientRect(); return !e.hidden && !e.classList.contains("hidden") && s.display!=="none" && s.visibility!=="hidden" && b.width>0 && b.height>0; }
  var lay=[].filter.call(d.querySelectorAll(".layer"),function(l){ return shown(l); })[0];
  var ln=d.getElementById("hostedByLine"), bold=ln && ln.querySelector("b"), img=d.querySelector("#hostedBy .hb-logo"), lb=ln ? ln.getBoundingClientRect() : null;
  return JSON.stringify({ layer: lay ? lay.id : null, hb: shown(ln), name: bold ? bold.textContent : null,
    lbl: ln ? ln.textContent.slice(0, ln.textContent.length - (bold ? bold.textContent.length : 0)).trim() : null, src: img ? (img.getAttribute("src")||"") : null,
    imgShown: shown(img), clip: ln ? ln.scrollWidth > ln.clientWidth + 1 : null, inside: lb ? (lb.left >= 0 && lb.right <= d.defaultView.innerWidth && lb.top >= 0 && lb.bottom <= d.defaultView.innerHeight) : null,
    errs: (f.contentWindow.__errs||[]).length }); })()'''
TAKEOVER = '(function(){var b=document.getElementById("vpTakeoverGo"); if(b){ b.click(); return true; } return false;})()'
ASKGO = '(function(){var b=document.getElementById("vpAskGo")||document.querySelector(".vp-ask button"); if(b){ b.click(); return true; } return false;})()'
ERRT = '((document.getElementById("hostErrText")||{}).textContent||"")'


def js(sid, e): return R.ask(sid, e)


def seed(W, venue_key, hosted_on=True, logo=False):
    import rig
    with W.lock:
        W.p.stdin.write(json.dumps({'now': int(time.time() * 1000)}) + '\n'); W.p.stdin.flush(); W.p.stdout.readline()
    V = W.info['venue']
    src = LINKED['staff'][venue_key]
    pub = 'Creek Tavern' if venue_key == CREEK else 'The Wharf'
    shell = {'name': pub, 'terms_required': False, 'compliance_accepted_at': None, 'host_account_id': HOSTID, 'founding_id': None, 'group_id': None}
    R.db['vp_venues'][0].update(shell)
    R.db['vp_venue_staff'] = [{'auth_user_id': rig.UID, 'venue_id': V, 'role': 'host', 'display_name': src['display_name']}]
    R.db['vp_question_sets'] = [{'id': SET, 'title': 'Pub Classics', 'question_count': 2, 'visibility': 'public', 'owner_venue_id': V, 'status': 'active'}]
    W.seed('vp_venues', [dict({'id': V, 'slug': W.info['slug'], 'status': 'active', 'join_code': W.info['code'], 'au_state': 'QLD', 'max_players': 100,
                               'created_at': '2026-12-01T00:00:00Z'}, **shell)], replace=True)
    W.seed('vp_question_sets', R.db['vp_question_sets'])
    W.seed('vp_questions', [
        {'id': 'q-1', 'set_id': SET, 'seq': 1, 'question': 'Which colour?', 'text': 'Which colour?', 'options': ['Red', 'Green', 'Blue', 'Gold'], 'correct_index': 2},
        {'id': 'q-2', 'set_id': SET, 'seq': 2, 'question': 'Which animal?', 'text': 'Which animal?', 'options': ['Cat', 'Dog', 'Emu', 'Roo'], 'correct_index': 3}])
    for fmt in ('trivia', 'musical'):
        W.ask('POST', '/host/gaming/declare', {'venue_id': V, 'format': fmt, 'state': 'QLD', 'category_claimed': 'test rig'}, {})
    W.seed('vp_venue_screen', [{'venue_id': V, 'slug': W.info['slug'], 'slides': [], 'logo_url': None}], replace=True)
    # Exactly the rows the billing Worker wrote in step 1, the venue id moved to this rig's pub (the login is the same UID).
    row = dict(src, venue_id=V)
    if not hosted_on:
        row['hosted_by'] = {'trivia': False, 'musical': False}   # the setting switched off on the host's row
    W.seed('vp_venue_staff', [row], True)
    card = {'auth_user_id': LINKED['card']['auth_user_id'], 'name': LINKED['card']['name'], 'logo_url': None}
    if logo:
        card['logo_url'] = 'https://fake.supabase.co/storage/v1/object/public/' + LINKED['logo_path']   # this rig's own storage address
    W.seed('vp_host_brands', [card], True)
    games = ['trivia', 'musical'] if venue_key == CREEK else ['trivia']
    W.seed('vp_host_venues', [{'id': 'l1', 'host_id': HOSTID, 'venue_id': V, 'games': games, 'status': 'active'}], replace=True)
    W.seed('vp_host_accounts', [{'id': HOSTID, 'auth_user_id': rig.UID, 'status': 'active', 'plan_on': True}], replace=True)
    with W.lock:
        W.p.stdin.write(json.dumps({'env': {'VPH_HOST_PLAN': '1'}}) + '\n'); W.p.stdin.flush(); W.p.stdout.readline()
    return card


def open_lobby(host, game):
    if game == 'musical':
        R.until(host, '!!document.querySelector("#plGrid .plcard.on")', 40)
        js(host, 'document.getElementById("prizeInput").value="Bar tab"; true')
    else:
        js(host, '(function(){ var c=document.getElementById("cfgCount"); if(c){ c.value="2"; c.dispatchEvent(new Event("input")); } return true; })()')
    js(host, 'setTimeout(function(){ document.getElementById("startBtn").click(); }, 0); true')
    for _ in range(3):
        time.sleep(0.8)
        if not (js(host, TAKEOVER) or js(host, ASKGO)): break
    return R.until(host, '(function(){var e=document.getElementById("cancelLobbyBtn"); return !!e && e.style.display!=="none" && e.offsetParent!==null;})()', 25) is True


def scene(key, game, venue_key, tvw, tvh, hosted_on=True, logo=False, question=False):
    global R
    import rig
    want = hosted_on and (game == 'trivia' or venue_key == CREEK)
    print('\n2. %s: %s at %s, TV %dx%d' % (key.upper(), game, 'Creek Tavern' if venue_key == CREEK else 'The Wharf', tvw, tvh))
    page = '/app/%s/host.html' % game
    R = rig.Rig(host_pages=(page,))
    R.srv.handle_error = lambda request, client_address: None
    try:
        W = R.W
        card = seed(W, venue_key, hosted_on, logo)
        t1, tv = R.open('/tv?venue=' + W.info['slug'], width=tvw, height=tvh)
        R.until(tv, '!!document.getElementById("adsRoot")', 20)
        t2, host = R.open(page + '?venue=' + W.info['venue'], width=390, height=844)
        R.until(host, 'document.readyState==="complete" && !!document.getElementById("startBtn") && !document.getElementById("startBtn").disabled', 60)
        for _ in range(40):
            if '/host/hosted-by' in W.calls: break
            time.sleep(0.25)
        time.sleep(1.5)
        ok('%s: the host\'s console asked the game Worker for the card (/host/hosted-by)' % key, '/host/hosted-by' in W.calls, W.calls[-20:])
        ok('%s: the lobby opens from the host\'s own login' % key, open_lobby(host, game), js(host, ERRT))
        if want:
            R.until(tv, '(function(){ var o=JSON.parse(%s); return o.hb===true; })()' % TVHB, 30)
        else:
            R.until(tv, '(function(){ var o=JSON.parse(%s); return !!o.layer; })()' % TVHB, 30); time.sleep(3)
        w = R.json(tv, TVHB) or {}
        if want:
            ok('%s TV, lobby: "Hosted by %s" is on the wall, on one line and on screen' % (key, NAME),
               w.get('hb') is True and w.get('name') == NAME and (w.get('lbl') or '').lower() == 'hosted by' and w.get('clip') is False and w.get('inside') is True, w)
            if logo:
                ok('%s TV: the host\'s logo, from our own venue-logos/hosts/<login>/ storage' % key,
                   w.get('src') == card['logo_url'] and '/venue-logos/hosts/%s/' % LINKED['uid'] in (w.get('src') or ''), w)
            else:
                ok('%s TV: no logo picture (none uploaded yet), the name alone' % key, not w.get('src') and not w.get('imgShown'), w)
        else:
            ok('%s TV, lobby: NO Hosted by line on the wall' % key, w.get('layer') and w.get('hb') is False, w)
        if question:
            js(host, 'setTimeout(function(){ document.getElementById("startBtn").click(); }, 0); true'); time.sleep(1)
            for _ in range(3):
                if js(host, ASKGO): time.sleep(1)
            fq = '!![].filter.call(document.querySelectorAll("button"),function(x){ return x.textContent.trim()==="First question" && x.getBoundingClientRect().height>0; })[0]'
            R.until(host, fq, 30)
            js(host, '(function(){ var b=[].filter.call(document.querySelectorAll("button"),function(x){ return x.textContent.trim()==="First question" && x.getBoundingClientRect().height>0; })[0]; if(b) b.click(); return !!b; })()')
            R.until(tv, 'JSON.parse(%s).layer==="tvQ"' % TVHB, 25)
            w = R.json(tv, TVHB) or {}
            ok('%s TV, the first question: still "Hosted by %s"' % (key, NAME), w.get('layer') == 'tvQ' and w.get('hb') is True and w.get('name') == NAME, w)
        ok('%s: no script error on the TV or the console' % key, (R.json(tv, TVHB) or {}).get('errs') == 0 and js(host, 'window.__errs.length') == 0,
           [js(host, 'JSON.stringify(window.__errs)')])
    finally:
        R.close()


RUNS = {
    'trivia':      lambda: scene('trivia', 'trivia', CREEK, 1920, 1080, question=True),
    'musical':     lambda: scene('musical', 'musical', CREEK, 1280, 720),
    'logo':        lambda: scene('logo', 'trivia', CREEK, 1280, 720, logo=True),
    'trivia-only': lambda: scene('trivia-only', 'musical', WHARF, 1280, 720),
    'off':         lambda: scene('off', 'trivia', CREEK, 1280, 720, hosted_on=False),
}


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('hosted-by-plan-tv-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    link_step()
    if not LINKED:
        print('\n%d FAILED, %d run' % (bad or 1, ran)); sys.exit(1)
    which = [a for a in sys.argv[1:] if a in RUNS] or list(RUNS)
    for k in which: RUNS[k]()
    print('')
    print(('%d FAILED, %d run' % (bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
