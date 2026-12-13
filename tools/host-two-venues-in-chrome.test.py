#!/usr/bin/env python3
"""ONE HOST, TWO PUBS, ONE LOGIN, IN A REAL BROWSER (host proof two-venues, 2 Dec 2026; INBOX 1006 item 4; claim 10 of
reports/host-emails-v2-30nov.md: "One login covers every venue you run"; builds/HOST-PROOF-A-1DEC.md GAP-3).

Every host suite so far used ONE linked pub, or seeded two links by hand on the host's page. This one makes the host and
BOTH pubs the way HQ does (the REAL billing Worker's /admin/host-plan/host-add, then /admin/host-plan/venue-shell twice,
two TEST pubs, each linked in the same call), signs in as that host's ONE login and follows it through every screen
that has to keep the two pubs apart. VPH_HOST_PLAN is set to '1' on the rig's Workers only (never anywhere else).

  PART 1, the billing Worker (tools/browser-rig/admin_site.py: the REAL venueplay-api-FULL.js in jsc, hq.html,
  host-plan.html and billing.html from this checkout in Chrome; the clock fixed at 15 Dec 2026 12:00 Brisbane so
  January 2027 is the one billable month):
    0 made by HQ    host-add finds the host's login by mobile; two test shells, Creek Tavern (trivia, 6 teams) and
                    Harbour Arms (trivia and musical bingo, 4 teams), each linked with a 'host' staff row for that
                    ONE login and Hosted by on for exactly its link's games; the host is made Live and hand billing on
    a the host page lists BOTH pubs (names, games, team counts, no paused or setting-up words); one team more at
                    Harbour Arms and Save changes ONLY that link (the Worker row and the card), Creek Tavern untouched
      HQ Preview    January: the Worker's own preview, read on hq.html, is the sum of both pubs' month lines, the
                    expected figure worked out here from the rate in the Worker source and the Worker's link rows
                    (vphBillFor's rule: pending count if waiting, else the count); Preview writes nothing
    c the owner     a login that owns Creek Tavern only sees Creek Tavern's line on Your account ("runs trivia"), and
                    asking for Harbour Arms (X-VP-Venue it does not hold) still never shows Harbour Arms' line
    d leaves        HQ takes Creek Tavern off (hq.html, asked on the page): Harbour Arms' link, staff row and Hosted
                    by stay; the January preview bills Harbour Arms only; the host page shows Harbour Arms live and
                    Creek Tavern "Taken off" on this month's bill
    f negatives     no email and no text in the whole part (the fake Resend, the SMS hook, Mobile Message and
                    ClickSend), every Stripe call a GET; nothing deleted (host, both pubs, both links, the bill, every
                    audit row); then EXACT controls: hook +1, vpaSendSms +2 at api.mobilemessage.com.au and
                    rest.clicksend.com, Resend +1, /account/portal one POST
  PART 2, the game Worker (tools/browser-rig/rig.py: the REAL venueplay-game.js in jsc, the app, the consoles and
  tv.html in Chrome). The game Worker's tables hold exactly the rows part 1's Worker wrote (staff rows, card and logo).
  NOT proven here (review-host-proof-twovenues-1dec F3): the host's ACCESS per pub. The game rig stubs requireStaff to
  answer owner at any venue (tools/rig-game-worker.js), so the lobbies would open with no staff row at all; access per pub is
  proven on part 1's Worker rows only (made at link, released at one pub, kept at the other). And the app's "Which venue are
  you at?" list reads the page's own fake database, whose staff rows this suite writes by hand, not part 1's rows:
    b the console   the app asks "Which venue are you at?" with BOTH pubs; picking one and Switch venue to the other
                    each lands on that pub; trivia at Creek Tavern and musical bingo at Harbour Arms in the SAME
                    browser: both lobbies open (one session per pub, its own format), each TV says "Hosted by"
                    the host, the trivia console still runs its first question after Harbour Arms opened
    e logo          the host's logo (uploaded once through /host-plan/logo-save in part 1) is on BOTH TVs. The logo on
                    ONE TV and the upload from the page are hosted-by-plan-tv-in-chrome and host-plan-page-in-chrome's
                    (G1): not repeated here
  The game Worker rig records no sends; the consoles drive no send route.

Takes /tmp/vp-heavy.lock first.

    python3 tools/host-two-venues-in-chrome.test.py
"""
import base64, calendar, datetime, json, os, re, struct, sys, time, zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
ran = bad = 0


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:600]))
    sys.stdout.flush()
    if not cond:
        bad += 1


API = open(os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js'), encoding='utf-8').read()
RATE = int(re.search(r'\nconst VPH_TEAM_RATE_CENTS = (\d+);\n', API).group(1))   # the rate the Worker bills at
LINE = re.search(r"\nconst VPH_ACCOUNT_LINE = '([^'\n]+)';\n", API).group(1)
NO_ACCOUNT = 'No billing account found for this login.'
NOW_MS = calendar.timegm(datetime.datetime(2026, 12, 15, 2, 0, 0).timetuple()) * 1000   # 15 Dec 2026 12:00 Brisbane
JAN, FEB = '2027-01-01', '2027-02-01'
MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
NAME = 'Quiz Co Two'
MOBILE = '0491 570 156'
HUID2 = '6c100000-0000-4000-8000-000000000002'   # (c) only: the host's login moved aside so this login is an OWNER
P1N, P2N = 'Creek Tavern', 'Harbour Arms'
SET = '5e75e75e-0000-4000-8000-000000000003'
LINKED = {}   # what part 1's real billing Worker wrote, for part 2


def money(c): return '$' + '%.2f' % (c / 100.0)
def teams(n): return '%d %s' % (n, 'team' if n == 1 else 'teams')
def fnv_code(slug):
    """fnvVenueCode (venueplay-game.js), the venue's join code and its TV's channel."""
    s = re.sub(r'[^a-z0-9]', '', str(slug or '').lower()); h = 2166136261
    for ch in s:
        h ^= ord(ch); h = (h * 16777619) & 0xffffffff
    A = 'ACDEFGHJKMNPQRSTUVWXYZ2345679'; out = ''; x = h or 1
    for _ in range(6):
        x = (x * 1103515245 + 12345) & 0xffffffff; out += A[x % len(A)]
    return out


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


# ---------------------------------------------------------------- PART 1: the billing Worker, HQ, the host, the owner
def part1():
    import admin_site, hq_scenario
    S = admin_site.Site(extra_db=hq_scenario.extra_db())
    hq_scenario.seed(S)
    W = S.W
    UID = W.info['uid']
    H = {'Authorization': 'Bearer fake-token', 'Content-Type': 'application/json'}
    W._send({'ask': 'now', 'ms': NOW_MS})
    W.env(VPH_HOST_PLAN='1', SEND_SMS_HOOK_URL='https://sms-hook.rig/', SEND_SMS_HOOK_SECRET='dGVzdC1zZWNyZXQtb25seQ==',
          MOBILEMESSAGE_USERNAME='rig-mm-user', MOBILEMESSAGE_PASSWORD='rig-mm-pass',
          CLICKSEND_USERNAME='rig-cs-user', CLICKSEND_API_KEY='rig-cs-key')
    # The host's one login already exists (they signed in by text once): the rig's own login, on their mobile.
    W.seed('auth', [{'id': UID, 'phone': '61491570156', 'email': ''}])
    for t in ('vp_host_accounts', 'vp_host_venues', 'vp_host_brands', 'vp_host_events', 'vp_host_bills'):
        W.seed(t, [])

    def texts(): return W._send({'ask': 'texts'})['body'] + W._send({'ask': 'sms'})['body']
    def stripe_writes(calls): return [c for c in (calls or []) if str(c.get('method') or 'MISSING') != 'GET']
    def links(): return {l['venue_id']: l for l in W.table('vp_host_venues')}
    def staff(v): return [s for s in W.table('vp_venue_staff') if s.get('venue_id') == v and s.get('auth_user_id') == UID and s.get('role') == 'host']
    def js(sid, e): return S.js(sid, e)
    def click(sid, sel):
        return js(sid, '(function(){var b=document.querySelector(%s); if(!b) return false; b.scrollIntoView({block:"center"}); b.click(); return true;})()' % json.dumps(sel))
    def fill(sid, sel, value):
        return js(sid, '(function(){var e=document.querySelector(%s); if(!e) return false; e.value=%s; e.dispatchEvent(new Event("input",{bubbles:true})); '
                       'e.dispatchEvent(new Event("change",{bubbles:true})); return true;})()' % (json.dumps(sel), json.dumps(value)))
    def expect_cents():
        """vphBillFor's month lines, worked out here: each ACTIVE link at its waiting count if one waits, else its count."""
        act = [l for l in W.table('vp_host_venues') if l.get('host_id') == HID and l.get('status') == 'active']
        n = [(l['pending_team_count'] if l.get('pending_team_count') is not None else l['team_count']) for l in act]
        return sum(n), len(act), sum(n) * RATE

    def defaults():
        """Migration 235's column defaults, which the rig's fake database does not apply (as hq-hosts-in-chrome does): a host
        row plan_on false and billing_mode 'manual'; a link row status 'active', started_at now (the Worker's fixed clock)
        and no waiting count."""
        hs = W.table('vp_host_accounts')
        for h in hs:
            if h.get('plan_on') is None: h['plan_on'] = False
            h.setdefault('billing_mode', 'manual')
        W.seed('vp_host_accounts', hs)
        ls_ = W.table('vp_host_venues')
        for l in ls_:
            l['status'] = l.get('status') or 'active'
            l['started_at'] = l.get('started_at') or '2026-12-15T02:00:00.000Z'
            l.setdefault('pending_team_count', None)
        W.seed('vp_host_venues', ls_)

    sent0, stripe0 = len(W.sent()), len(W.stripe())
    try:
        print('\n0. HQ makes the host and two test pubs, each linked (the real billing Worker)')
        ha = W.ask('POST', '/admin/host-plan/host-add', {'contact_name': 'Quinn', 'trading_name': NAME, 'mobile': MOBILE, 'email': ''}, H)
        HID = ((ha.get('body') or {}).get('host') or {}).get('id')
        hrow = [h for h in W.table('vp_host_accounts') if h.get('id') == HID]
        ok('Add host: one host, Setting up, on the login that mobile already has (one login, found by mobile)',
           ha.get('status') == 200 and (ha.get('body') or {}).get('login') == 'existing' and len(hrow) == 1 and hrow[0].get('auth_user_id') == UID
           and hrow[0].get('status') == 'pending', [ha, hrow])
        shell = lambda name, sub, pc, games, n: W.ask('POST', '/admin/host-plan/venue-shell', {
            'host_id': HID, 'name': name, 'suburb': sub, 'state': 'QLD', 'postcode': pc, 'kind': 'pub', 'real': False,
            'games': games, 'team_count': n, 'nights': []}, H)
        defaults()
        r1 = shell(P1N, 'Burleigh Heads', '4220', ['trivia'], 6)
        defaults()
        r2 = shell(P2N, 'Southport', '4215', ['trivia', 'musical'], 4)
        defaults()
        b1, b2 = r1.get('body') or {}, r2.get('body') or {}
        P1, P2 = (b1.get('shell') or {}).get('id'), (b2.get('shell') or {}).get('id')
        ok('Add a pub twice (TEST pubs): both made AND linked in the same call, the host\'s access made at each',
           r1.get('status') == 200 and r2.get('status') == 200 and b1.get('linked') is True and b2.get('linked') is True
           and b1.get('access') == 'made' and b2.get('access') == 'made' and (b1.get('shell') or {}).get('real') is False, [r1, r2])
        vs = {v['id']: v for v in W.table('vp_venues') if v.get('id') in (P1, P2)}
        ok('each pub is billed by this host only: host_account_id the host, no account, no group, a test- TV address',
           len(vs) == 2 and all(v.get('host_account_id') == HID and not v.get('founding_id') and not v.get('group_id')
                                and str(v.get('slug', '')).startswith('test-') and v.get('terms_required') is False for v in vs.values()), vs)
        ls = links()
        L1, L2 = (ls.get(P1) or {}).get('id'), (ls.get(P2) or {}).get('id')
        ok('two active links: Creek Tavern trivia 6 teams, Harbour Arms trivia and musical bingo 4 teams',
           (ls.get(P1) or {}).get('games') == ['trivia'] and ls[P1].get('team_count') == 6 and ls[P1].get('status') == 'active'
           and (ls.get(P2) or {}).get('games') == ['trivia', 'musical'] and ls[P2].get('team_count') == 4 and ls[P2].get('status') == 'active', ls)
        s1, s2 = staff(P1), staff(P2)
        ok('ONE login, a host staff row at EACH pub, Hosted by on for exactly that pub\'s games (no owner switched anything)',
           len(s1) == 1 and len(s2) == 1 and s1[0].get('hosted_by') == {'trivia': True, 'musical': False}
           and s2[0].get('hosted_by') == {'trivia': True, 'musical': True} and s1[0].get('display_name') == NAME, [s1, s2])
        hs = W.ask('POST', '/admin/host-plan/host-save', {'id': HID, 'status': 'active'}, H)
        # When the host plan started (13 Dec 2026, builds/host-free-month-13dec.md): billing first on 1 Sep 2026 (a host_saved row),
        # so the bill day is the 1st and the free month is long over: January is the month billed ahead on 15 Dec, as before.
        # Switched on today instead, the host's first bill would be after a free month (15 Jan), not January.
        W.seed('vp_host_events', W.table('vp_host_events') + [{'id': '6c500000-0000-4000-8000-0000000000f1', 'host_id': HID, 'venue_id': None,
               'action': 'host_saved', 'detail': {'change': {'plan_on': True}}, 'at': '2026-08-31T14:30:00.000Z'}])
        mb = W.ask('POST', '/admin/host-plan/manual-billing', {'host_id': HID, 'on': True}, H)
        lg = W.ask('POST', '/host-plan/logo-save', {'logo_data': png_data(400, 200)}, H)
        br = W.table('vp_host_brands')
        url = ((lg.get('body') or {}).get('brand') or {}).get('logo_url') or ''
        ok('HQ makes the host Live with hand billing on; the host\'s ONE card (named from the trading name) takes a logo',
           hs.get('status') == 200 and mb.get('status') == 200 and [(h.get('status'), h.get('plan_on')) for h in W.table('vp_host_accounts') if h['id'] == HID] == [('active', True)]
           and lg.get('status') == 200 and len(br) == 1 and br[0].get('name') == NAME and br[0].get('logo_url') == url and '/venue-logos/hosts/%s/' % UID in url, [hs, mb, lg, br])
        LINKED.update({'uid': UID, 'hid': HID, 'P1': P1, 'P2': P2, 'slug1': vs[P1]['slug'], 'slug2': vs[P2]['slug'],
                       'staff1': dict(s1[0]), 'staff2': dict(s2[0]), 'card': dict(br[0]), 'logo_path': url.split('/storage/v1/object/public/', 1)[-1]})
        events0 = [e.get('id') or json.dumps(e, sort_keys=True) for e in W.table('vp_host_events')]

        print('\na. The host\'s page, their one login (1280x900): both pubs; Harbour Arms\' team count changes only Harbour Arms')
        CARD = r'''JSON.stringify((function(n){ var c=[].filter.call(document.querySelectorAll("#hpBody .card"), function(x){ var h=x.querySelector("h2"); return h && h.textContent===n; })[0];
          if(!c) return null; return { teams: (c.querySelector(".step span")||{}).textContent||null,
            boxes: [].map.call(c.querySelectorAll("label.chk"), function(l){ var b=l.querySelector("input"); return l.textContent.trim()+":"+(b&&b.checked); }),
            left: c.hasAttribute("data-hp-left"), note: [].map.call(c.querySelectorAll("p.note"), function(p){ return p.textContent; }) }; })(%s))'''
        PAGE = r'''JSON.stringify({ sub: (document.getElementById("hpSub")||{}).textContent, status: !!document.getElementById("hpStatus"),
          cards: [].map.call(document.querySelectorAll("#hpBody .card"), function(c){ var h=c.querySelector("h2"); return h ? h.textContent : ""; }),
          wide: document.scrollingElement.scrollWidth - innerWidth, errs: (window.__errs||[]).length })'''
        card = lambda sid, n: S.json(sid, CARD % json.dumps(n), {}) or {}

        def host_page():
            tid, sid = S.open('/app/host-plan.html', 1280, 900, False)
            S.until(sid, '(function(s){ return !!s && s.textContent!=="Loading your venues..."; })(document.getElementById("hpSub"))', 25)
            time.sleep(0.6)
            return tid, sid, S.json(sid, PAGE, {}) or {}
        tid, sid, p = host_page()
        ok('the page names the host and BOTH pubs: "%s: 10 teams across 2 venues.", in the order linked, then Add a venue (12 Dec 2026), with no paused or setting-up words' % NAME,
           p.get('sub') == NAME + ': 10 teams across 2 venues.' and p.get('cards') == ['Your name on the TV', P1N, P2N, 'Add a venue', 'Your bills', 'Your team', 'Need a hand?'] and p.get('status') is False, p)
        c1, c2 = card(sid, P1N), card(sid, P2N)
        ok('each pub\'s card shows its OWN games and count: Creek Tavern trivia, 6; Harbour Arms trivia and musical bingo, 4',
           c1.get('boxes') == ['Trivia:true', 'Musical bingo:false'] and c1.get('teams') == '6'
           and c2.get('boxes') == ['Trivia:true', 'Musical bingo:true'] and c2.get('teams') == '4', [c1, c2])
        n_save = len([c for c in W.calls if c[0] == '/host-plan/venue-save'])
        for _ in range(1):
            js(sid, '(function(){ var c=[].filter.call(document.querySelectorAll("#hpBody .card"), function(x){ var h=x.querySelector("h2"); return h && h.textContent===%s; })[0]; '
                    'c.querySelector(\'button[aria-label="One team more"]\').click(); return true; })()' % json.dumps(P2N))
        js(sid, '(function(){ var c=[].filter.call(document.querySelectorAll("#hpBody .card"), function(x){ var h=x.querySelector("h2"); return h && h.textContent===%s; })[0]; '
                '[].filter.call(c.querySelectorAll("button"), function(b){ return b.textContent==="Save"; })[0].click(); return true; })()' % json.dumps(P2N))
        S.until(sid, '/11 teams/.test(document.getElementById("hpSub").textContent)', 15); time.sleep(0.5)
        sv = [c[1] for c in W.calls if c[0] == '/host-plan/venue-save'][n_save:]
        ls = links()
        ok('one team more and Save at Harbour Arms: ONE venue-save, for Harbour Arms\' link only, team_count 5',
           len(sv) == 1 and sv[0].get('link_id') == L2 and sv[0].get('team_count') == 5, sv)
        ok('the Worker row for Harbour Arms is 5 now (a raise counts now); Creek Tavern\'s row is untouched (6, nothing pending, trivia only)',
           ls[P2].get('team_count') == 5 and ls[P2].get('pending_team_count') is None
           and ls[P1].get('team_count') == 6 and ls[P1].get('pending_team_count') is None and ls[P1].get('games') == ['trivia'], [ls[P1], ls[P2]])
        p = S.json(sid, PAGE, {}) or {}
        c1, c2 = card(sid, P1N), card(sid, P2N)
        ok('the page reloads from the Worker: "11 teams across 2 venues.", Creek Tavern still 6, Harbour Arms 5; no sideways scroll, no script error',
           p.get('sub') == NAME + ': 11 teams across 2 venues.' and c1.get('teams') == '6' and c2.get('teams') == '5' and p.get('wide', 9) <= 1 and p.get('errs') == 0, [p, c1, c2])
        S.close_tab(tid)

        print('\na. HQ > Hosts (1280x1000): the host card lists both pubs; Preview January is the sum of both')
        def open_hosts():
            t, s = S.open('/app/hq.html?as=admin', 1280, 1000, False)
            S.until(s, '!!document.querySelector(\'#hqGroups [data-group="sales"]\')', 25)
            click(s, '#hqGroups [data-group="sales"]')
            S.until(s, '(function(){var t=document.getElementById("vphTab"); return !!t && !t.hidden && t.getClientRects().length > 0;})()', 15)
            click(s, '#vphTab')
            S.until(s, '!!document.querySelector(\'[data-vph-host="%s"]\')' % HID, 10)
            time.sleep(0.5)
            return t, s
        def preview(s):
            fill(s, '[data-vph-ps="%s"]' % HID, JAN); fill(s, '[data-vph-pe="%s"]' % HID, FEB)
            click(s, '[data-vph-act="preview"][data-host="%s"]' % HID)
            S.until(s, '/Month ahead/.test((document.querySelector(\'[data-vph-msg="%s"]\')||{}).textContent||"")' % HID, 10)
            time.sleep(0.3)
            return js(s, '(document.querySelector(\'[data-vph-msg="%s"]\')||{}).textContent||""' % HID) or ''
        tid, sid = open_hosts()
        rows = js(sid, '[].map.call(document.querySelectorAll(\'[data-vph-host="%s"] [data-vph-link]\'), function(r){ return r.getAttribute("data-vph-link"); })' % HID) or []
        ok('the host card has one row per pub, by link: Creek Tavern\'s and Harbour Arms\'', sorted(rows) == sorted([L1, L2]), rows)
        nb0, ne0 = len(W.table('vp_host_bills')), len(W.table('vp_host_events'))
        n, nv, cents = expect_cents()
        m = preview(sid)
        want = 'Month ahead: %s across %d venues, %s at %s a team. This bill is for January 2027; the bill day is the 1st of each month. Total %s. To record it, type %s.' % (teams(n), nv, money(cents), money(RATE), money(cents), money(cents))
        ok('Preview January: "%s" (worked out here: (6 + 5) x %d cents)' % (want, RATE), n == 11 and nv == 2 and m == want, [m, n, nv, cents])
        ok('a preview writes nothing: no bill, no audit row', len(W.table('vp_host_bills')) == nb0 and len(W.table('vp_host_events')) == ne0)
        S.close_tab(tid)

        print('\nc. The owner of Creek Tavern only (390x844): Your account shows Creek Tavern\'s line, never Harbour Arms\'')
        keep = {t: W.table(t) for t in ('vp_host_accounts', 'vp_venue_staff', 'vp_platform_admins')}
        W.seed('vp_host_accounts', [dict(h, auth_user_id=HUID2) if h.get('id') == HID else h for h in keep['vp_host_accounts']])
        W.seed('vp_venue_staff', [dict(s, auth_user_id=HUID2) if s.get('auth_user_id') == UID else s for s in keep['vp_venue_staff']]
               + [{'id': 's-own1', 'auth_user_id': UID, 'venue_id': P1, 'role': 'owner', 'permissions': None, 'display_name': 'Olive Owner'}])
        W.seed('vp_platform_admins', [])
        def owner_line(pick):
            t, s = S.open('/app/billing.html', 390, 844, True, pre='try{localStorage.setItem("vpVenuePick",JSON.stringify({id:"%s"}))}catch(e){}' % pick)
            S.until(s, '(function(l){ return !!l && !/^Loading/.test(l.textContent.trim()); })(document.getElementById("loading"))', 25)
            time.sleep(1.0)
            d = S.json(s, 'JSON.stringify({ t: (document.getElementById("loading")||{}).textContent, errs: (window.__errs||[]).length, body: document.body.innerText })', {}) or {}
            S.close_tab(t)
            return d
        d1 = owner_line(P1)
        ok('Creek Tavern\'s owner: the line names Creek Tavern\'s games only: "%s"' % LINE.replace('{games}', 'trivia'),
           (d1.get('t') or '').strip() == LINE.replace('{games}', 'trivia') and d1.get('errs') == 0, d1.get('t'))
        d2 = owner_line(P2)
        ok('the same owner asking for Harbour Arms (a pub it does not hold): never Harbour Arms\' line ("trivia and musical bingo"), still Creek Tavern\'s',
           (d2.get('t') or '').strip() == LINE.replace('{games}', 'trivia') and 'trivia and musical bingo' not in (d2.get('body') or '') and P2N not in (d2.get('body') or ''), d2.get('t'))
        for t, rows_ in keep.items():
            W.seed(t, rows_)

        print('\nd. The host leaves Creek Tavern: HQ takes it off; Harbour Arms stays live and is billed alone')
        # December's bill, recorded before the month (the hand bill HQ made): both pubs on its month lines.
        W.seed('vp_host_bills', [{'id': '6c400000-0000-4000-8000-000000000001', 'host_id': HID, 'period_start': '2026-12-01', 'period_end': JAN,
                                  'teams': 11, 'rate_cents': RATE, 'amount_cents': 11 * RATE, 'method': 'manual', 'status': 'recorded', 'reference': 'INV-2V',
                                  'note': None, 'created_at': '2026-11-28T00:00:00.000Z',
                                  'venues': [{'kind': 'month', 'venue_id': P1, 'name': P1N, 'team_count': 6, 'amount_cents': 6 * RATE},
                                             {'kind': 'month', 'venue_id': P2, 'name': P2N, 'team_count': 5, 'amount_cents': 5 * RATE}]}])
        bills0 = json.dumps(W.table('vp_host_bills'), sort_keys=True)
        brands0 = json.dumps(W.table('vp_host_brands'), sort_keys=True)   # the host's ONE card: the name and logo every TV shows
        events1 = [e.get('id') or json.dumps(e, sort_keys=True) for e in W.table('vp_host_events')]
        tid, sid = open_hosts()
        n_end = len([c for c in W.calls if c[0] == '/admin/host-plan/venue-end'])
        click(sid, '[data-vph-act="end"][data-link="%s"]' % L1)
        S.until(sid, '!!document.getElementById("vpAskGo")', 8)
        a = js(sid, '(document.getElementById("vpAsk")||{}).innerText||""') or ''
        click(sid, '#vpAskGo')
        S.until(sid, '!document.querySelector(\'[data-vph-link="%s"]\')' % L1, 12); time.sleep(0.8)
        ends = [c[1] for c in W.calls if c[0] == '/admin/host-plan/venue-end'][n_end:]
        ok('Take off the plan at Creek Tavern is asked on the page naming Creek Tavern, then ONE venue-end for Creek Tavern\'s link',
           P1N in a and len(ends) == 1 and ends[0].get('link_id') == L1, [a, ends])
        ls = links()
        ok('Creek Tavern\'s link ended; Harbour Arms\' link still active at 5 teams with both games',
           (ls.get(P1) or {}).get('status') == 'ended' and (ls.get(P2) or {}).get('status') == 'active' and (ls.get(P2) or {}).get('team_count') == 5
           and (ls.get(P2) or {}).get('games') == ['trivia', 'musical'], [ls.get(P1), ls.get(P2)])
        s1, s2 = staff(P1), staff(P2)
        ok('the host\'s access at Creek Tavern went; at Harbour Arms it stays, Hosted by still on for both games',
           s1 == [] and len(s2) == 1 and s2[0].get('hosted_by') == {'trivia': True, 'musical': True}, [s1, s2])
        hh = [h for h in W.table('vp_host_accounts') if h['id'] == HID][0]
        ok('the host is still Live with hand billing on (one pub off is not the host leaving)', hh.get('status') == 'active' and hh.get('plan_on') is True, hh)
        rows = js(sid, '[].map.call(document.querySelectorAll(\'[data-vph-host="%s"] [data-vph-link]\'), function(r){ return r.getAttribute("data-vph-link"); })' % HID) or []
        n, nv, cents = expect_cents()
        m = preview(sid)
        want = 'Month ahead: %s across %d venue, %s at %s a team. This bill is for January 2027; the bill day is the 1st of each month. Total %s. To record it, type %s.' % (teams(n), nv, money(cents), money(RATE), money(cents), money(cents))
        ok('HQ: only Harbour Arms\' row is left, and Preview January bills Harbour Arms alone: "%s"' % want,
           rows == [L2] and n == 5 and nv == 1 and m == want, [rows, m, n, nv])
        S.close_tab(tid)
        # The day the Worker wrote on the ended link, in Brisbane: venue-end stamps ended_at with new Date(), which this rig's
        # fixed clock ({ask:'now'} fixes Date.now only) leaves on the wall clock.
        end_ms = calendar.timegm(datetime.datetime.strptime(((links().get(P1) or {}).get('ended_at') or '1970-01-01T00:00:00')[:19], '%Y-%m-%dT%H:%M:%S').timetuple()) + 10 * 3600
        ed = datetime.datetime.utcfromtimestamp(end_ms)
        TAKEN = 'Taken off on %d %s %d. It stays on this month\'s bill.' % (ed.day, MONTHS[ed.month - 1], ed.year)
        tid, sid, p = host_page()
        left = S.json(sid, r'''JSON.stringify([].map.call(document.querySelectorAll("#hpBody [data-hp-left]"), function(c){ return [c.querySelector("h2").textContent, c.querySelector("p.note").textContent]; }))''', []) or []
        ok('the host page: "5 teams across 1 venue.", Harbour Arms live, Creek Tavern on its own "Taken off on <the day>. It stays on this month\'s bill." card',
           p.get('sub') == NAME + ': 5 teams across 1 venue.' and card(sid, P2N).get('left') is False and card(sid, P2N).get('teams') == '5'
           and left == [[P1N, TAKEN]], [p, left])
        S.close_tab(tid)

        print('\nf. Nothing sent, nothing written to Stripe, nothing deleted; then the exact controls')
        sc = W.stripe()[stripe0:]
        ok('no email and no text in the whole part (Resend, the SMS hook, Mobile Message, ClickSend), and every Stripe call a GET',
           len(W.sent()) == sent0 and not texts() and not stripe_writes(sc), [W.sent()[sent0:], texts(), stripe_writes(sc)])
        ev = [e.get('id') or json.dumps(e, sort_keys=True) for e in W.table('vp_host_events')]
        vs2 = {v['id']: v for v in W.table('vp_venues') if v.get('id') in (P1, P2)}
        ok('nothing deleted: the host, both pubs (still billed by the host, not closed), both links (one ended), the bill, the host\'s card (name and logo), every audit row (and one host_venue_ended added)',
           len([h for h in W.table('vp_host_accounts') if h['id'] == HID]) == 1 and len(vs2) == 2 and all(v.get('host_account_id') == HID and not v.get('closed_at') for v in vs2.values())
           and sorted(l['id'] for l in W.table('vp_host_venues')) == sorted([L1, L2]) and json.dumps(W.table('vp_host_bills'), sort_keys=True) == bills0
           and json.dumps(W.table('vp_host_brands'), sort_keys=True) == brands0
           and all(x in ev for x in events0) and all(x in ev for x in events1)
           and len([e for e in W.table('vp_host_events') if e.get('action') == 'host_venue_ended']) == 1, [len(ev), len(events1)])
        t0 = len(texts())
        rh = W._send({'ask': 'control', 'via': 'hook'})
        t1 = len(texts())
        s0 = len(W._send({'ask': 'sms'})['body'])
        rp = W._send({'ask': 'control', 'via': 'provider'})
        t2 = len(texts())
        sms_new = [x.get('url', '') for x in W._send({'ask': 'sms'})['body'][s0:]]
        ok('CONTROL: a code text through the SMS hook is counted EXACTLY once, and one through vpaSendSms EXACTLY twice, once at api.mobilemessage.com.au and once at rest.clicksend.com',
           rh.get('status') == 200 and rp.get('status') == 200 and t1 == t0 + 1 and t2 == t1 + 2 and len(sms_new) == 2
           and any(u.startswith('https://api.mobilemessage.com.au/') for u in sms_new) and any(u.startswith('https://rest.clicksend.com/') for u in sms_new),
           [rh, rp, t1 - t0, t2 - t1, sms_new])
        e0 = len(W.sent())
        re_ = W._send({'ask': 'control', 'via': 'email'})
        ok('CONTROL: an email through Resend (vpaSendEmail) is counted EXACTLY once', re_.get('status') == 200 and len(W.sent()) == e0 + 1, [re_, len(W.sent()) - e0])
        # /account/portal needs an owner of a venue with an account: an owner row at HQ's Deepwater Hotel (account f1), for this
        # control only, after every check above.
        DW = hq_scenario.vid(1)
        W.seed('vp_platform_admins', [])
        W.seed('vp_venue_staff', W.table('vp_venue_staff') + [{'id': 's-ctl', 'auth_user_id': UID, 'venue_id': DW, 'role': 'owner', 'permissions': None, 'display_name': 'Olive Owner'}])
        n0 = len(W.stripe())
        rs = W.ask('POST', '/account/portal', {}, dict(H, **{'X-VP-Venue': DW}))
        new = W.stripe()[n0:]
        ok('CONTROL: a real Stripe-writing route (/account/portal) is recorded as ONE POST and counted as a write',
           rs.get('status') == 200 and len(new) == 1 and new[0].get('method') == 'POST' and stripe_writes(new) == new, [rs, new])
    finally:
        S.close()


# ---------------------------------------------------------------- PART 2: the game Worker, the console, both TVs
TVHB = r'''(function(){ var f=document.getElementById("gameFrame"), d=f && f.contentDocument; if(!d) return JSON.stringify({none:1});
  function shown(e){ if(!e) return false; var s=d.defaultView.getComputedStyle(e), b=e.getBoundingClientRect(); return !e.hidden && !e.classList.contains("hidden") && s.display!=="none" && s.visibility!=="hidden" && b.width>0 && b.height>0; }
  var lay=[].filter.call(d.querySelectorAll(".layer"),function(l){ return shown(l); })[0];
  var ln=d.getElementById("hostedByLine"), bold=ln && ln.querySelector("b"), img=d.querySelector("#hostedBy .hb-logo");
  return JSON.stringify({ layer: lay ? lay.id : null, src: f.getAttribute("src")||"", hb: shown(ln), name: bold ? bold.textContent : null,
    logo: img ? (img.getAttribute("src")||"") : null, logoShown: shown(img), errs: (f.contentWindow.__errs||[]).length }); })()'''
TAKEOVER = '(function(){var b=document.getElementById("vpTakeoverGo"); if(b){ b.click(); return true; } return false;})()'
ASKGO = '(function(){var b=document.getElementById("vpAskGo")||document.querySelector(".vp-ask button"); if(b){ b.click(); return true; } return false;})()'
ERRT = '((document.getElementById("hostErrText")||{}).textContent||"")'
LOBBY = '(function(){var e=document.getElementById("cancelLobbyBtn"); return !!e && e.style.display!=="none" && e.offsetParent!==null;})()'


def part2():
    import rig
    print('\nb. The host\'s console and both TVs (the real game Worker), one login, two pubs')
    R = rig.Rig(host_pages=('/app/trivia/host.html', '/app/musical/host.html'))
    R.srv.handle_error = lambda request, client_address: None
    W = R.W
    js = lambda sid, e: R.ask(sid, e)
    try:
        with W.lock:
            W.p.stdin.write(json.dumps({'now': int(time.time() * 1000)}) + '\n'); W.p.stdin.flush(); W.p.stdout.readline()
        P1, P2, s1, s2 = LINKED['P1'], LINKED['P2'], LINKED['slug1'], LINKED['slug2']
        logo_url = 'https://fake.supabase.co/storage/v1/object/public/' + LINKED['logo_path']   # this rig's own storage address
        pubs = [(P1, P1N, s1), (P2, P2N, s2)]
        vrows = [{'id': v, 'name': n, 'slug': s, 'status': 'active', 'join_code': fnv_code(s), 'au_state': 'QLD', 'max_players': 100,
                  'created_at': '2026-12-15T02:00:00Z', 'terms_required': False, 'compliance_accepted_at': None,
                  'host_account_id': LINKED['hid'], 'founding_id': None, 'group_id': None, 'suspended_reason': None,
                  'included_players': None, 'postcode': '4220', 'logo_url': None, 'paid_entry_enabled': False} for v, n, s in pubs]
        R.db['vp_venues'] = vrows
        R.db['vp_venue_staff'] = [{'auth_user_id': rig.UID, 'venue_id': v, 'role': 'host', 'display_name': NAME} for v, n, s in pubs]
        R.db['vp_question_sets'] = [{'id': SET, 'title': 'Pub Classics', 'question_count': 2, 'visibility': 'public', 'owner_venue_id': P1, 'status': 'active'}]
        W.seed('vp_venues', vrows, replace=True)
        W.seed('vp_question_sets', R.db['vp_question_sets'], replace=True)
        W.seed('vp_questions', [
            {'id': 'q-1', 'set_id': SET, 'seq': 1, 'question': 'Which colour?', 'text': 'Which colour?', 'options': ['Red', 'Green', 'Blue', 'Gold'], 'correct_index': 2},
            {'id': 'q-2', 'set_id': SET, 'seq': 2, 'question': 'Which animal?', 'text': 'Which animal?', 'options': ['Cat', 'Dog', 'Emu', 'Roo'], 'correct_index': 3}], replace=True)
        for v, n, s in pubs:
            for fmt in ('trivia', 'musical'):
                W.ask('POST', '/host/gaming/declare', {'venue_id': v, 'format': fmt, 'state': 'QLD', 'category_claimed': 'test rig'}, {})
        W.seed('vp_venue_screen', [{'venue_id': v, 'slug': s, 'slides': [], 'logo_url': None} for v, n, s in pubs], replace=True)
        # Exactly the staff rows part 1's billing Worker wrote (same login, same pubs), and the host's one card with the logo.
        W.seed('vp_venue_staff', [LINKED['staff1'], LINKED['staff2']], replace=True)
        W.seed('vp_host_brands', [{'auth_user_id': LINKED['card']['auth_user_id'], 'name': LINKED['card']['name'], 'logo_url': logo_url}], replace=True)
        W.seed('vp_host_venues', [{'id': 'l1', 'host_id': LINKED['hid'], 'venue_id': P1, 'games': ['trivia'], 'status': 'active'},
                                  {'id': 'l2', 'host_id': LINKED['hid'], 'venue_id': P2, 'games': ['trivia', 'musical'], 'status': 'active'}], replace=True)
        W.seed('vp_host_accounts', [{'id': LINKED['hid'], 'auth_user_id': rig.UID, 'status': 'active', 'plan_on': True}], replace=True)
        with W.lock:
            W.p.stdin.write(json.dumps({'env': {'VPH_HOST_PLAN': '1'}}) + '\n'); W.p.stdin.flush(); W.p.stdout.readline()

        # The app: a fresh shift asks which pub; each pick and Switch venue lands on that pub.
        FRESH = 'try{localStorage.removeItem("vpVenuePick");localStorage.removeItem("vpCurrentVenue")}catch(e){}'
        ta, app = R.open('/app/index.html', width=390, height=844, before=FRESH)
        R.until(app, 'document.querySelectorAll("#venuePickList button").length > 1', 30)
        names = R.json(app, 'JSON.stringify([].map.call(document.querySelectorAll("#venuePickList button"), function(b){ return b.textContent; }))') or []
        ok('the app asks "Which venue are you at?" with BOTH pubs, from the one login', sorted(names) == sorted([P1N, P2N]), names)
        BAN = 'JSON.stringify({ name: (document.getElementById("venueBannerName")||{}).textContent, sw: (function(e){ return !!(e && e.offsetParent); })(document.getElementById("switchVenue")) })'
        def pick(n):
            js(app, '[].filter.call(document.querySelectorAll("#venuePickList button"), function(b){ return b.textContent===%s; })[0].click(); true' % json.dumps(n))
            R.until(app, '(document.getElementById("venueBannerName")||{}).textContent===%s' % json.dumps(n), 20); time.sleep(0.8)
            return R.json(app, BAN) or {}
        b1 = pick(P1N)
        js(app, 'document.getElementById("switchVenue").click(); true')
        R.until(app, 'document.querySelectorAll("#venuePickList button").length > 1 && !document.getElementById("vVenuePick").classList.contains("hidden")', 20)
        b2 = pick(P2N)
        ok('pick Creek Tavern: the console says Creek Tavern with Switch venue; Switch venue to Harbour Arms: it says Harbour Arms',
           b1.get('name') == P1N and b1.get('sw') is True and b2.get('name') == P2N and b2.get('sw') is True, [b1, b2])
        ok('no script error on the app', js(app, '(window.__errs||[]).length') == 0, js(app, 'JSON.stringify(window.__errs||[])'))
        R.close_tab(ta)

        # Trivia at Creek Tavern, then musical bingo at Harbour Arms, in the same browser.
        tv1t, tv1 = R.open('/tv?venue=' + s1, width=1280, height=720)
        tv2t, tv2 = R.open('/tv?venue=' + s2, width=1280, height=720)
        c1t, c1 = R.open('/app/trivia/host.html?venue=' + P1, width=390, height=844)
        R.until(c1, 'document.readyState==="complete" && !!document.getElementById("startBtn") && !document.getElementById("startBtn").disabled', 60)
        time.sleep(1.5)
        js(c1, '(function(){ var c=document.getElementById("cfgCount"); if(c){ c.value="2"; c.dispatchEvent(new Event("input")); } return true; })()')
        js(c1, 'setTimeout(function(){ document.getElementById("startBtn").click(); }, 0); true')
        for _ in range(3):
            time.sleep(0.8)
            if not (js(c1, TAKEOVER) or js(c1, ASKGO)): break
        open1 = R.until(c1, LOBBY, 25) is True
        ok('Creek Tavern: the trivia lobby opens from the host\'s login', open1, js(c1, ERRT))
        c2t, c2 = R.open('/app/musical/host.html?venue=' + P2, width=390, height=844)
        R.until(c2, 'document.readyState==="complete" && !!document.getElementById("startBtn") && !document.getElementById("startBtn").disabled', 60)
        R.until(c2, '!!document.querySelector("#plGrid .plcard.on")', 40)
        js(c2, 'document.getElementById("prizeInput").value="Bar tab"; true')
        js(c2, 'setTimeout(function(){ document.getElementById("startBtn").click(); }, 0); true')
        for _ in range(3):
            time.sleep(0.8)
            if not (js(c2, TAKEOVER) or js(c2, ASKGO)): break
        open2 = R.until(c2, LOBBY, 25) is True
        ok('Harbour Arms: the musical bingo lobby opens too, while Creek Tavern\'s trivia lobby is open (the game at one pub does not block the other)',
           open2, js(c2, ERRT))
        with W.lock:
            W.p.stdin.write(json.dumps({'table': 'vp_sessions'}) + '\n'); W.p.stdin.flush()
            sess = (json.loads(W.p.stdout.readline()) or {}).get('body') or []
        # lobby_format is the Worker's own name for the game (musical bingo is 'musical_bingo').
        live = sorted((x.get('venue_id'), str(x.get('lobby_format') or '').split('_')[0]) for x in sess if x.get('status') in ('lobby', 'running', 'paused'))
        ok('one live session at EACH pub, each its own: Creek Tavern trivia, Harbour Arms musical bingo (never one session reused across pubs)',
           live == sorted([(P1, 'trivia'), (P2, 'musical')]) and len(set(x.get('id') for x in sess)) == len(sess) == 2, sess)
        ok('Creek Tavern\'s console is still in its lobby after Harbour Arms opened (not taken over, no error)',
           R.until(c1, LOBBY, 5) is True and not (js(c1, ERRT) or '').strip(), js(c1, ERRT))
        R.until(tv1, 'JSON.parse(%s).hb===true' % TVHB, 30)
        R.until(tv2, 'JSON.parse(%s).hb===true' % TVHB, 30)
        w1, w2 = R.json(tv1, TVHB) or {}, R.json(tv2, TVHB) or {}
        ok('Creek Tavern\'s TV: the trivia game, "Hosted by %s"' % NAME, w1.get('hb') is True and w1.get('name') == NAME and 'trivia' in (w1.get('src') or ''), w1)
        ok('Harbour Arms\' TV: the musical bingo game, "Hosted by %s"' % NAME, w2.get('hb') is True and w2.get('name') == NAME and 'musical' in (w2.get('src') or ''), w2)
        # The picture's address, as G1's TV suite checks it: the rig's fake storage host serves no bytes, so the image never paints.
        ok('the host\'s logo (uploaded once) is on BOTH TVs, from our own venue-logos/hosts/<login>/ storage',
           w1.get('logo') == logo_url and w2.get('logo') == logo_url
           and '/venue-logos/hosts/%s/' % LINKED['uid'] in logo_url, [w1, w2])
        # Creek Tavern's trivia still runs: its first question goes to ITS TV, Harbour Arms' TV stays on musical bingo.
        js(c1, 'setTimeout(function(){ document.getElementById("startBtn").click(); }, 0); true'); time.sleep(1)
        for _ in range(3):
            if js(c1, ASKGO): time.sleep(1)
        fq = '!![].filter.call(document.querySelectorAll("button"),function(x){ return x.textContent.trim()==="First question" && x.getBoundingClientRect().height>0; })[0]'
        R.until(c1, fq, 30)
        js(c1, '(function(){ var b=[].filter.call(document.querySelectorAll("button"),function(x){ return x.textContent.trim()==="First question" && x.getBoundingClientRect().height>0; })[0]; if(b) b.click(); return !!b; })()')
        R.until(tv1, 'JSON.parse(%s).layer==="tvQ"' % TVHB, 25)
        w1, w2 = R.json(tv1, TVHB) or {}, R.json(tv2, TVHB) or {}
        ok('Creek Tavern\'s first question is on Creek Tavern\'s TV (still Hosted by), and Harbour Arms\' TV is still the musical bingo game',
           w1.get('layer') == 'tvQ' and w1.get('hb') is True and 'musical' in (w2.get('src') or '') and w2.get('layer') != 'tvQ' and w2.get('hb') is True, [w1, w2])
        ok('no script error on either TV or either console',
           w1.get('errs') == 0 and w2.get('errs') == 0 and js(c1, '(window.__errs||[]).length') == 0 and js(c2, '(window.__errs||[]).length') == 0,
           [js(c1, 'JSON.stringify(window.__errs)'), js(c2, 'JSON.stringify(window.__errs)')])
    finally:
        R.close()


def main():
    import gatelib
    if not gatelib.hold_lock_or_refuse('host-two-venues-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        print('\n0 of 1 checks passed'); sys.exit(1)
    part1()
    if LINKED.get('P1') and LINKED.get('P2'):
        part2()
    else:
        ok('part 1 made both pubs, so part 2 can run', False, LINKED)
    print('')
    print(('%d of %d checks passed' % (ran - bad, ran)) if bad else ('ALL %d CHECKS PASSED' % ran))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
