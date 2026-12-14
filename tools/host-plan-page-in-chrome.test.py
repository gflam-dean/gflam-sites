#!/usr/bin/env python3
"""THE HOST'S OWN PAGE IN A REAL BROWSER: SAME AS, TEAMS DOWN, THE LOGO, PAUSED, TAKEN OFF (host proof G1a, 1 Dec 2026;
builds/HOST-PROOF-B-1DEC.md gap 1: claims E11, E12, E13, C3; builds/HOST-PROOF-G1-1DEC.md).

The host emails (reports/host-emails-v2-30nov.md) promise a host, on their own page (/app/host-plan.html): pick the games
at each venue (E11) and reuse a setup from another venue ("Same as", never the team count: C3), set their own team count,
up now and down from the next bill (E12), and put their logo on the TV (E13). tools/host-account-in-chrome.test.py
(host proof A) already opens this page for ONE venue: the games tick, one team MORE, the TV name, the Setting up words.
This suite opens the same REAL page from this checkout in Chrome with the REAL billing Worker in jsc behind it
(tools/browser-rig/admin_site.py: only the network, the database, Stripe and Resend are fakes), VPH_HOST_PLAN set to '1'
on that Worker inside this rig only, signed in as the host's own login, and checks what A does not:

  1. TWO VENUES, Live, at 1280x900 (a laptop): each venue card has a "Same as" row offering ONLY the other venue; the
     copy is asked on the page (vpAsk) naming the games and nights in words; Not now sends nothing; Copy setup sends ONE
     /host-plan/venue-save whose body is exactly link_id, games and nights (no team_count), the Worker row takes the games
     and nights and keeps its team count, and the page says "Copied from Deepwater Hotel. Team count not changed."
  2. TEAMS DOWN, at 390x844 (a phone): one team fewer twice and Save is pending (the Worker keeps the count it bills on),
     the page says "Going down to 4 teams from the next bill we make (now 6 teams).", and a raise after it applies now
     and clears that line; the billing words are on every venue card and the bills card
  3. THE LOGO, at 390x844: a logo before a TV name is refused in the Worker's own words; a file over 1MB is refused on the
     page and nothing is sent; a real PNG goes up through /host-plan/logo-save into venue-logos/hosts/<this login>/, is
     shown, and Remove logo takes it off (the Worker row too)
  4. PAUSED, at 390x844: the paused words at the top, Same as and Copy setup greyed, and a Save is refused by the Worker
     in its own words with nothing changed
  5. TAKEN OFF, at 390x844: a venue taken off this month that is on this month's bill gets its own card, "Taken off on
     <day>. It stays on this month's bill.", the one venue left has no Same as row, and the bill is listed with its amount

Nothing is sent and nothing calls Stripe (the hook, Mobile Message / ClickSend, Resend and Stripe are read, each with a
control). Takes /tmp/vp-heavy.lock first.

    python3 tools/host-plan-page-in-chrome.test.py
"""
import subprocess
import datetime, os, re, struct, sys, tempfile, time, zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
ran = bad = 0


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:500]))
    sys.stdout.flush()
    if not cond:
        bad += 1


import gatelib  # noqa: E402
if not gatelib.hold_lock_or_refuse('host-plan-page-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
    print('\n0 of 1 checks passed'); sys.exit(1)
import admin_site  # noqa: E402

HOSTID = '66666666-6666-4666-8666-666666666611'
L1 = '77777777-7777-4777-8777-777777777711'
L2 = '77777777-7777-4777-8777-777777777712'
S = admin_site.Site()
UID, V1, V2 = S.W.info['uid'], S.W.info['venue'], S.W.info['venue2']
# Every way a text could leave is switched on in the rig, so the capture can see one if the host page ever sends one
# (review-host-proof-g1-1dec F2): the SMS hook and both providers (all fake addresses inside the rig).
S.W.env(SEND_SMS_HOOK_URL='https://sms-hook.rig/', SEND_SMS_HOOK_SECRET='dGVzdC1zZWNyZXQtb25seQ==',
        MOBILEMESSAGE_USERNAME='rig-mm-user', MOBILEMESSAGE_PASSWORD='rig-mm-pass',
        CLICKSEND_USERNAME='rig-cs-user', CLICKSEND_API_KEY='rig-cs-key')


def texts(): return S.W._send({'ask': 'texts'})['body'] + S.W._send({'ask': 'sms'})['body']
def stripe_writes(calls): return [c for c in (calls or []) if str(c.get('method') or '') != 'GET']
NIGHTS = [{'day': 'tue', 'time': '19:30', 'game': 'trivia'}, {'day': 'thu', 'time': '20:00', 'game': 'musical'}]
# The Brisbane day (Queensland is UTC+10 all year): the Worker's own clock decides "this month's bill", so the bill
# fixture for scene 5 is this month's, whichever month the suite runs in.
TODAY = (datetime.datetime.utcnow() + datetime.timedelta(hours=10)).date()
M0 = TODAY.replace(day=1)
M1 = (M0 + datetime.timedelta(days=32)).replace(day=1)
MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']


def host_row(status, plan_on=True):
    return {'id': HOSTID, 'auth_user_id': UID, 'trading_name': 'Quiz Co Rig', 'contact_name': 'Quinn', 'email': 'quinn@host.test',
            'mobile': '+61491570156', 'status': status, 'plan_on': plan_on, 'billing_mode': 'manual', 'bill_day': 1, 'notes': None,
            'created_at': '2026-11-30T00:00:00Z'}


def link(lid, venue, games, nights, teams, status='active', started='2026-11-30T01:00:00Z', ended=None):
    return {'id': lid, 'host_id': HOSTID, 'venue_id': venue, 'games': games, 'nights': nights, 'team_count': teams,
            'pending_team_count': None, 'status': status, 'started_at': started, 'ended_at': ended}


def seed(status='active', links=None, brand=True, bills=None):
    S.W.env(VPH_HOST_PLAN='1')
    S.W.seed('vp_platform_admins', [])
    S.W.seed('vp_host_accounts', [host_row(status)])
    S.W.seed('vp_host_venues', links if links is not None else [link(L1, V1, ['trivia', 'musical'], NIGHTS, 6),
                                                                 link(L2, V2, ['trivia'], [], 8, started='2026-11-30T02:00:00Z')])
    S.W.seed('vp_host_brands', [{'auth_user_id': UID, 'name': 'Quiz Co Rig', 'logo_url': None}] if brand else [])
    S.W.seed('vp_host_bills', bills or [])
    S.W.seed('vp_host_events', [])
    del S.W.calls[:]


PAGE = r'''JSON.stringify((function(){ var sub=document.getElementById("hpSub"), st=document.getElementById("hpStatus");
  var cards=[].map.call(document.querySelectorAll("#hpBody .card"), function(c){ var h=c.querySelector("h2"); return h ? h.textContent : c.textContent.slice(0,60); });
  return { sub: sub ? sub.textContent : null, status: st ? st.textContent : null, cards: cards,
    wide: document.scrollingElement.scrollWidth - innerWidth, errs: (window.__errs||[]).length }; })())'''

# One venue card, found by its heading: its Same as row, its boxes, its stepper, its notes and messages.
CARD = r'''JSON.stringify((function(n){ var c=[].filter.call(document.querySelectorAll("#hpBody .card"), function(x){ var h=x.querySelector("h2"); return h && h.textContent===n; })[0];
  if(!c) return null; var r=c.querySelector(".reuse"), sel=r && r.querySelector("select"), go=r && [].filter.call(r.querySelectorAll("button"), function(b){ return b.textContent==="Copy setup"; })[0];
  var save=[].filter.call(c.querySelectorAll("button"), function(b){ return b.textContent==="Save"; })[0];
  return { same: !!r, opts: sel ? [].map.call(sel.options, function(o){ return o.textContent; }) : null, selOff: sel ? sel.disabled : null, goOff: go ? go.disabled : null,
    reuseMsg: r ? r.querySelector(".msg").textContent : null, reuseGood: !!(r && r.querySelector(".msg.good")),
    boxes: [].map.call(c.querySelectorAll("label.chk"), function(l){ var b=l.querySelector("input"); return l.textContent.trim()+":"+(b&&b.checked); }),
    teams: (c.querySelector(".step span")||{}).textContent||null, nights: c.querySelectorAll(".night").length,
    notes: [].map.call(c.querySelectorAll("p.note"), function(p){ return p.textContent; }),
    msgs: [].map.call(c.querySelectorAll(".msg"), function(m){ return m.textContent; }).filter(Boolean),
    bad: [].map.call(c.querySelectorAll(".msg.bad"), function(m){ return m.textContent; }).filter(Boolean), saveOff: save ? save.disabled : null }; })(%s))'''


def card(sid, name):
    return S.json(sid, CARD % ('"' + name + '"'), {}) or {}


def click_in(sid, name, label, aria=None):
    sel = 'button[aria-label="%s"]' % aria if aria else 'button'
    return S.js(sid, r'''(function(n){ var c=[].filter.call(document.querySelectorAll("#hpBody .card"), function(x){ var h=x.querySelector("h2"); return h && h.textContent===n; })[0];
      if(!c) return false; var b=[].filter.call(c.querySelectorAll(%s), function(b){ return %s; })[0]; if(!b) return false; b.click(); return true; })(%s)''' % (
        '"' + sel.replace('"', '\\"') + '"', 'true' if aria else 'b.textContent===' + '"' + label + '"', '"' + name + '"'))


def calls(path):
    return [b for p, b in S.W.calls if p == path]


def link_row(lid):
    return ([r for r in S.W.table('vp_host_venues') if r.get('id') == lid] or [{}])[0]


def host_page(w, h, mobile):
    tid, sid = S.open('/app/host-plan.html', w, h, mobile)
    S.until(sid, '(function(s){ return !!s && s.textContent!=="Loading your venues..."; })(document.getElementById("hpSub"))', 25)
    time.sleep(0.6)
    return tid, sid, S.json(sid, PAGE, {}) or {}


def png(path, w, h):
    rows = bytearray()
    for y in range(h):
        rows.append(0)
        for x in range(w):
            rows += bytes((255, 194, 75, 255) if (x - w // 4) ** 2 + (y - h // 2) ** 2 < (h // 3) ** 2 else (0, 0, 0, 0))
    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
                + chunk(b'IDAT', zlib.compress(bytes(rows), 9)) + chunk(b'IEND', b''))


TMP = tempfile.mkdtemp(prefix='host-plan-page-')
LOGO = os.path.join(TMP, 'quizco.png'); png(LOGO, 400, 200)
BIG = os.path.join(TMP, 'big.png')
with open(BIG, 'wb') as f:
    f.write(b'\x89PNG\r\n\x1a\n' + b'\0' * (1048576 + 2048))
# A real JPG, the shape most hosts hold their logo in (break test 10 Dec, hosts S6): 1600x800. Made once on the Mac by
# macOS sips from this file's png(1600, 800) and committed, so the suite also runs on vp-tests-1 (Linux has no sips).
JPG = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures', 'host-logo-quizco-1600x800.jpg')
assert open(JPG, 'rb').read(3) == b'\xff\xd8\xff', 'host logo fixture is not a JPG: ' + JPG

try:
    sent0 = len(S.W.sent())

    print('\n1. Two venues, Live, on a laptop (1280x900): Same as')
    seed()
    tid, sid, p = host_page(1280, 900, False)
    ok('the page names the host and both venues: "Quiz Co Rig: 14 teams across 2 venues."', p.get('sub') == 'Quiz Co Rig: 14 teams across 2 venues.', p)
    ok('cards: the TV name, Deepwater Hotel, The Royal Arms (in the order they were linked), Add a venue (12 Dec 2026), then the bills', p.get('cards') == ['Your name on the TV', 'Deepwater Hotel', 'The Royal Arms', 'Add a venue', 'Your bills', 'Your team', 'Need a hand?'], p.get('cards'))
    d, r = card(sid, 'Deepwater Hotel'), card(sid, 'The Royal Arms')
    sums = S.json(sid, 'JSON.stringify([].map.call(document.querySelectorAll("#hpBody [data-hp-venue] > p.sum"), function(p){ return p.textContent; }))', []) or []
    ok('each venue card opens with one summary line of what is saved there (design pass 12 Dec 2026)',
       sums == ['Trivia and musical bingo \u00b7 6 teams \u00b7 Tuesday 7:30pm, Thursday 8pm', 'Trivia \u00b7 8 teams \u00b7 no nights yet'], sums)
    ok('each venue card has a Same as row offering ONLY the other venue, and it is open', d.get('same') and r.get('same') and d.get('opts') == ['The Royal Arms'] and r.get('opts') == ['Deepwater Hotel']
       and d.get('selOff') is False and r.get('goOff') is False, [d, r])
    ok('Deepwater Hotel shows its two nights and both games ticked; The Royal Arms trivia only, no nights', d.get('nights') == 2 and d.get('boxes') == ['Trivia:true', 'Musical bingo:true']
       and r.get('nights') == 0 and r.get('boxes') == ['Trivia:true', 'Musical bingo:false'], [d, r])
    click_in(sid, 'The Royal Arms', 'Copy setup')
    S.until(sid, '!!document.getElementById("vpCopySetupGo")', 8)
    ask = S.js(sid, '(document.getElementById("vpCopySetup")||{}).innerText||""') or ''
    ok('Copy setup asks ON THE PAGE first, naming the venue it copies from', 'Copy the games and nights from Deepwater Hotel?' in ask
       and 'The Royal Arms will run the same games on the same nights as Deepwater Hotel.' in ask, ask)
    ok('the ask says what is copied in words: "Games: Trivia, Musical bingo" and "Nights: Tuesday 7:30pm (Trivia), Thursday 8pm (Musical bingo)"',
       'Games: Trivia, Musical bingo' in ask and 'Nights: Tuesday 7:30pm (Trivia), Thursday 8pm (Musical bingo)' in ask, ask)
    ok('the ask says the team count stays as it is', 'Its team count stays as it is' in ask, ask)
    S.js(sid, 'document.getElementById("vpCopySetupCancel").click(); true')
    S.until(sid, '!document.getElementById("vpCopySetup")', 8); time.sleep(0.6)
    r = card(sid, 'The Royal Arms')
    ok('Not now: nothing is sent, the row is as it was, and Save and Copy setup are open again',
       not calls('/host-plan/venue-save') and link_row(L2).get('games') == ['trivia'] and r.get('saveOff') is False and r.get('goOff') is False, [calls('/host-plan/venue-save'), r])
    click_in(sid, 'The Royal Arms', 'Copy setup')
    S.until(sid, '!!document.getElementById("vpCopySetupGo")', 8)
    S.js(sid, 'document.getElementById("vpCopySetupGo").click(); true')
    S.until(sid, '[].some.call(document.querySelectorAll("#hpBody .reuse .msg.good"), function(m){ return /Copied from/.test(m.textContent); })', 15)
    time.sleep(0.6)
    sv = calls('/host-plan/venue-save')
    ok('Copy setup: ONE venue save, its body exactly link_id, games and nights (no team_count)',
       len(sv) == 1 and sorted((sv[0] or {}).keys()) == ['games', 'link_id', 'nights'] and sv[0].get('link_id') == L2, sv)
    row = link_row(L2)
    ok('the Worker row for The Royal Arms now has both games and the two nights, and still 8 teams with nothing pending',
       row.get('games') == ['trivia', 'musical'] and row.get('nights') == NIGHTS and row.get('team_count') == 8 and row.get('pending_team_count') is None, row)
    ok('Deepwater Hotel (the one copied from) is untouched', link_row(L1).get('team_count') == 6 and link_row(L1).get('nights') == NIGHTS, link_row(L1))
    r = card(sid, 'The Royal Arms')
    ok('the page reloads from the Worker and says "Copied from Deepwater Hotel. Team count not changed." under Copy setup, both games ticked, 2 nights',
       r.get('reuseMsg') == 'Copied from Deepwater Hotel. Team count not changed.' and r.get('boxes') == ['Trivia:true', 'Musical bingo:true'] and r.get('nights') == 2, r)
    p = S.json(sid, PAGE, {}) or {}
    ok('still 14 teams across 2 venues; no sideways scroll at 1280 and no script error', p.get('sub') == 'Quiz Co Rig: 14 teams across 2 venues.' and p.get('wide', 9) <= 1 and p.get('errs') == 0, p)
    S.close_tab(tid)

    print('\n2. Teams down, then up, on a phone (390x844)')
    seed()
    tid, sid, p = host_page(390, 844, True)
    d = card(sid, 'Deepwater Hotel')
    BILL = 'We bill each month ahead. More or fewer teams count from the next bill we make.'
    ok('each venue card carries the billing words: "%s"' % BILL, BILL in d.get('notes', []) and BILL in card(sid, 'The Royal Arms').get('notes', []), d.get('notes'))
    bills = S.js(sid, r'''(function(){ var c=[].filter.call(document.querySelectorAll("#hpBody .card"), function(x){ var h=x.querySelector("h2"); return h && h.textContent==="Your bills"; })[0]; return c ? c.innerText : ""; })()''') or ''
    # The no-bills line is pinned EXACTLY (copy-truth f550eaa6e, claims audit H-4, month-ahead billing), never read from the
    # page's NOBILL_WORDS: reading it would let any wording change pass. tools/test-host-way-in.js pins the same line.
    NOBILL = "No bills yet. We send each month's bill before that month starts, and it shows here."
    ok('the bills card says a venue added part way is never charged for days before it joins, a venue taken off stays on the bill, and "%s"' % NOBILL,
       'never charged for days before it joins' in bills and 'A venue taken off part way through a month we have already billed stays on that bill.' in bills
       and NOBILL in bills, bills)
    click_in(sid, 'Deepwater Hotel', None, 'One team fewer'); click_in(sid, 'Deepwater Hotel', None, 'One team fewer')
    ok('one team fewer twice: the stepper shows 4', card(sid, 'Deepwater Hotel').get('teams') == '4', card(sid, 'Deepwater Hotel'))
    click_in(sid, 'Deepwater Hotel', 'Save')
    S.until(sid, '/Going down to/.test(document.getElementById("hpBody").innerText)', 15); time.sleep(0.4)
    sv = calls('/host-plan/venue-save')
    ok('Save sends this link with team_count 4', len(sv) == 1 and sv[0].get('link_id') == L1 and sv[0].get('team_count') == 4, sv)
    row = link_row(L1)
    ok('the Worker keeps billing 6 and holds 4 for the next bill (pending_team_count 4)', row.get('team_count') == 6 and row.get('pending_team_count') == 4, row)
    d = card(sid, 'Deepwater Hotel')
    ok('the page says "Going down to 4 teams from the next bill we make (now 6 teams)." and the stepper shows 4',
       'Going down to 4 teams from the next bill we make (now 6 teams).' in d.get('notes', []) and d.get('teams') == '4', d)
    ok('the total is still the billed count: "Quiz Co Rig: 14 teams across 2 venues."', (S.json(sid, PAGE, {}) or {}).get('sub') == 'Quiz Co Rig: 14 teams across 2 venues.')
    for _ in range(5): click_in(sid, 'Deepwater Hotel', None, 'One team more')
    click_in(sid, 'Deepwater Hotel', 'Save')
    S.until(sid, '/16 teams/.test(document.getElementById("hpSub").textContent)', 15); time.sleep(0.4)
    row = link_row(L1)
    ok('then up to 9: a raise counts now (9, nothing pending) and the going-down line is gone',
       row.get('team_count') == 9 and row.get('pending_team_count') is None and not any('Going down' in n for n in card(sid, 'Deepwater Hotel').get('notes', [])), [row, card(sid, 'Deepwater Hotel').get('notes')])
    p = S.json(sid, PAGE, {}) or {}
    ok('"Quiz Co Rig: 17 teams across 2 venues."; no sideways scroll at 390 and no script error', p.get('sub') == 'Quiz Co Rig: 17 teams across 2 venues.' and p.get('wide', 9) <= 1 and p.get('errs') == 0, p)
    S.close_tab(tid)

    print('\n3. The logo, on a phone (390x844)')
    LOGOQ = r'''JSON.stringify((function(){ var c=document.querySelector("#hpBody .card"); var img=c.querySelector("img.logo"), rm=[].filter.call(c.querySelectorAll("button"), function(b){ return b.textContent==="Remove logo"; })[0];
      var ms=[].map.call(c.querySelectorAll(".msg"), function(m){ return m.className+"|"+m.textContent; }).filter(function(x){ return x.split("|")[1]; });
      return { img: !!img && !img.classList.contains("hide") && img.getBoundingClientRect().width>0, src: img ? (img.getAttribute("src")||"") : "", loaded: !!img && img.complete && img.naturalWidth>0,
        rm: !!rm && !rm.classList.contains("hide"), msgs: ms, wide: document.scrollingElement.scrollWidth - innerWidth }; })())'''
    seed(brand=False)
    tid, sid, p = host_page(390, 844, True)
    l0 = S.json(sid, LOGOQ, {}) or {}
    ok('no logo yet: no picture and no Remove logo button', l0.get('img') is False and l0.get('rm') is False, l0)
    S.set_file(sid, '#hpBody input[type=file]', LOGO)
    S.until(sid, '[].some.call(document.querySelectorAll("#hpBody .card .msg.bad"), function(m){ return !!m.textContent; })', 15)
    l0 = S.json(sid, LOGOQ, {}) or {}
    ok('a logo before a TV name: the Worker refuses in its own words and nothing is stored',
       any(m == 'msg bad|Put in the name to show on the TV first, then add the logo.' for m in l0.get('msgs', [])) and not S.W.stored() and l0.get('img') is False, [l0, S.W.stored()])
    S.close_tab(tid)
    seed()
    tid, sid, p = host_page(390, 844, True)
    S.set_file(sid, '#hpBody input[type=file]', BIG)
    S.until(sid, '/too big/.test(document.querySelector("#hpBody .card").innerText)', 10)
    l1 = S.json(sid, LOGOQ, {}) or {}
    ok('a file over 1MB: "That logo is too big. Keep it to 1MB or less." in red, and nothing is sent',
       any(m == 'msg bad|That logo is too big. Keep it to 1MB or less.' for m in l1.get('msgs', [])) and not calls('/host-plan/logo-save'), [l1, calls('/host-plan/logo-save')])
    S.set_file(sid, '#hpBody input[type=file]', LOGO)
    S.until(sid, '/It shows beside your name on the TV/.test(document.querySelector("#hpBody .card").innerText)', 20); time.sleep(0.8)
    l2 = S.json(sid, LOGOQ, {}) or {}
    br = (S.W.table('vp_host_brands') or [{}])[0]
    pre = 'https://db/storage/v1/object/public/venue-logos/hosts/%s/' % UID
    ok('a real PNG: ONE /host-plan/logo-save, stored under venue-logos/hosts/<this login>/', len(calls('/host-plan/logo-save')) == 1
       and any(str(x.get('path', '')).startswith('venue-logos/hosts/%s/' % UID) for x in (S.W.stored() or [])) and str(br.get('logo_url') or '').startswith(pre), [S.W.stored(), br])
    ok('the page says "Saved. It shows beside your name on the TV." and shows the picture from the Worker\'s address, with Remove logo',
       any(m == 'msg good|Saved. It shows beside your name on the TV.' for m in l2.get('msgs', [])) and l2.get('img') is True and l2.get('src') == br.get('logo_url') and l2.get('rm') is True, [l2, br])
    ok('the TV name is untouched by the logo: still "Quiz Co Rig"', br.get('name') == 'Quiz Co Rig', br)
    S.js(sid, '(function(){ var b=[].filter.call(document.querySelectorAll("#hpBody .card button"), function(b){ return b.textContent==="Remove logo"; })[0]; b.click(); return true; })()')
    S.until(sid, '/Logo removed\\./.test(document.querySelector("#hpBody .card").innerText)', 15); time.sleep(0.4)
    l3 = S.json(sid, LOGOQ, {}) or {}
    br = (S.W.table('vp_host_brands') or [{}])[0]
    ok('Remove logo: "Logo removed.", the picture and the button go, and the Worker row has no logo (the name stays)',
       any(m == 'msg good|Logo removed.' for m in l3.get('msgs', [])) and l3.get('img') is False and l3.get('rm') is False and not br.get('logo_url') and br.get('name') == 'Quiz Co Rig', [l3, br])
    S.set_file(sid, '#hpBody input[type=file]', JPG)
    S.until(sid, '/It shows beside your name on the TV/.test(document.querySelector("#hpBody .card").innerText)', 20); time.sleep(0.8)
    lj = S.json(sid, LOGOQ, {}) or {}
    sv = calls('/host-plan/logo-save'); br = (S.W.table('vp_host_brands') or [{}])[0]
    ok('a JPG logo (hosts S6): the page turns it into a PNG of at most 800 px and the Worker stores it; the picture shows',
       len(sv) == 2 and str((sv[-1] or {}).get('logo_data', '')).startswith('data:image/png;base64,') and str(br.get('logo_url') or '').startswith(pre)
       and lj.get('img') is True and lj.get('src') == br.get('logo_url') and any(m == 'msg good|Saved. It shows beside your name on the TV.' for m in lj.get('msgs', [])),
       [len(sv), str((sv[-1] or {}).get('logo_data', ''))[:30], br, lj])
    import base64
    try:
        _b = base64.b64decode(str((sv[-1] or {}).get('logo_data', '')).split(',', 1)[1]); w800 = struct.unpack('>II', _b[16:24])
    except Exception as e:
        w800 = repr(e)
    ok('...scaled to fit 800 px: the PNG sent is 800 x 400 (the photo was 1600 x 800)', w800 == (800, 400), w800)
    ok('no sideways scroll at 390 and no script error through the logo steps', l3.get('wide', 9) <= 1 and S.js(sid, '(window.__errs||[]).length') == 0, S.js(sid, 'JSON.stringify(window.__errs||[])'))
    S.close_tab(tid)

    print('\n4. Paused, on a phone (390x844)')
    seed('paused')
    tid, sid, p = host_page(390, 844, True)
    ok('the paused words are at the top, the number on one line', p.get('status') == 'Your host plan is paused, so nothing can be changed just now. Call us on 07 5228 3667 to start it again.', p)
    d = card(sid, 'Deepwater Hotel')
    ok('Same as and Copy setup are greyed for a paused host', d.get('same') and d.get('selOff') is True and d.get('goOff') is True, d)
    click_in(sid, 'Deepwater Hotel', None, 'One team fewer')
    click_in(sid, 'Deepwater Hotel', 'Save')
    S.until(sid, '[].some.call(document.querySelectorAll("#hpBody .msg.bad"), function(m){ return !!m.textContent; })', 15)
    d = card(sid, 'Deepwater Hotel')
    row = link_row(L1)
    ok('a Save while paused is refused by the Worker in its own words, and nothing changed',
       d.get('bad') == ['Your host plan is paused, so nothing can be changed just now. Call us to start it again.'] and row.get('team_count') == 6 and row.get('pending_team_count') is None, [d, row])
    ok('paused: no sideways scroll and no script error', (S.json(sid, PAGE, {}) or {}).get('wide', 9) <= 1 and S.js(sid, '(window.__errs||[]).length') == 0)
    S.close_tab(tid)

    print('\n5. Taken off this month, still on this month\'s bill (390x844)')
    ended = '%sT01:00:00Z' % TODAY.isoformat()
    bill = {'id': '88888888-8888-4888-8888-888888888811', 'host_id': HOSTID, 'period_start': M0.isoformat(), 'period_end': M1.isoformat(), 'teams': 14,
            'amount_cents': 3500, 'status': 'sent', 'reference': 'HP-RIG-1',
            'venues': [{'kind': 'month', 'venue_id': V1, 'name': 'Deepwater Hotel', 'teams': 6}, {'kind': 'month', 'venue_id': V2, 'name': 'The Royal Arms', 'teams': 8}]}
    seed(links=[link(L1, V1, ['trivia', 'musical'], NIGHTS, 6), link(L2, V2, ['trivia'], [], 8, status='ended', ended=ended)], bills=[bill])
    tid, sid, p = host_page(390, 844, True)
    ok('one venue left: "Quiz Co Rig: 6 teams across 1 venue."', p.get('sub') == 'Quiz Co Rig: 6 teams across 1 venue.', p)
    want = 'Taken off on %d %s %d. It stays on this month\'s bill.' % (TODAY.day, MONTHS[TODAY.month - 1], TODAY.year)
    left = S.json(sid, r'''JSON.stringify([].map.call(document.querySelectorAll("#hpBody [data-hp-left]"), function(c){ return [c.querySelector("h2").textContent, c.querySelector("p.note").textContent]; }))''', []) or []
    ok('The Royal Arms has its own card: "%s"' % want, left == [['The Royal Arms', want]], left)
    ok('the one venue left has no Same as row (nothing else of theirs to copy from)', card(sid, 'Deepwater Hotel').get('same') is False, card(sid, 'Deepwater Hotel'))
    bills = S.js(sid, r'''(function(){ var c=[].filter.call(document.querySelectorAll("#hpBody .card"), function(x){ var h=x.querySelector("h2"); return h && h.textContent==="Your bills"; })[0]; return c ? c.innerText : ""; })()''') or ''
    BW = '%s %d \u00b7 14 teams' % (MONTHS[M0.month - 1], M0.year)   # the month in words (design pass 12 Dec 2026), never the raw date
    ok('the bill is listed in words: "%s", "$35.00" and Due, and never the raw date' % BW, BW in bills and '$35.00' in bills and 'Due' in bills and M0.isoformat() not in bills, bills)
    ok('the cards are in order: TV name, Deepwater Hotel, The Royal Arms (taken off), bills; no sideways scroll, no script error',
       p.get('cards') == ['Your name on the TV', 'Deepwater Hotel', 'The Royal Arms', 'Add a venue', 'Your bills', 'Your team', 'Need a hand?'] and p.get('wide', 9) <= 1 and p.get('errs') == 0, p)
    S.close_tab(tid)

    print('\n6. Nothing was sent and nothing called Stripe; then one of each through the Worker\'s own senders is seen')
    ok('no email and no text in the whole run (the fake Resend, the SMS hook, Mobile Message / ClickSend), and nothing called Stripe at all',
       len(S.W.sent()) == sent0 and not texts() and not S.W.stripe(), [S.W.sent(), texts(), S.W.stripe()])
    t0 = len(texts())
    rh = S.W._send({'ask': 'control', 'via': 'hook'})
    t1 = len(texts())
    s0 = len(S.W._send({'ask': 'sms'})['body'])
    rp = S.W._send({'ask': 'control', 'via': 'provider'})
    t2 = len(texts())
    sms_new = [x.get('url', '') for x in S.W._send({'ask': 'sms'})['body'][s0:]]
    ok('CONTROL: a code text through the SMS hook is counted EXACTLY once, and one through vpaSendSms EXACTLY twice, once at api.mobilemessage.com.au and once at rest.clicksend.com',
       rh.get('status') == 200 and rp.get('status') == 200 and t1 == t0 + 1 and t2 == t1 + 2 and len(sms_new) == 2
       and any(u.startswith('https://api.mobilemessage.com.au/') for u in sms_new) and any(u.startswith('https://rest.clicksend.com/') for u in sms_new),
       [rh, rp, t1 - t0, t2 - t1, sms_new])
    e0 = len(S.W.sent())
    re_ = S.W._send({'ask': 'control', 'via': 'email'})
    ok('CONTROL: an email through Resend (vpaSendEmail) is counted EXACTLY once', re_.get('status') == 200 and len(S.W.sent()) == e0 + 1, [re_, len(S.W.sent()) - e0])
    S.W.seed('vp_platform_admins', [])
    n0 = len(S.W.stripe() or [])
    rs = S.W.ask('POST', '/account/portal', {}, {'Authorization': 'Bearer fake-token', 'X-VP-Venue': V1, 'Content-Type': 'application/json'})
    new = (S.W.stripe() or [])[n0:]
    ok('CONTROL: a real Stripe-writing route (/account/portal) is recorded as ONE POST and counted as a write',
       rs.get('status') == 200 and len(new) == 1 and new[0].get('method') == 'POST' and stripe_writes(new) == new, [rs, new])

    print('\n7. ADD A VENUE (Dean, 12 Dec 2026: fully self-sufficient): a host adds a new pub itself, and the pub can say "not our host"')
    seed('active', links=[link(L1, V1, ['trivia'], [], 6)])
    S.W._send({'ask': 'hostsignup', 'on': True})   # the rig's durable counter (vp_help_hit) counts, as live does
    e7 = len(S.W.sent())
    tid, sid, p = host_page(390, 844, True)
    ok('the host page shows an Add a venue card, after the venues and before the bills', p.get('cards') == ['Your name on the TV', 'Deepwater Hotel', 'Add a venue', 'Your bills', 'Your team', 'Need a hand?'], p.get('cards'))
    S.js(sid, 'document.getElementById("hpFindName").value="Brand New Inn"; document.getElementById("hpFindWhere").value="4213"; document.getElementById("hpFind").click(); true')
    S.until(sid, '!!document.getElementById("hpNewPub")', 15)
    form = S.json(sid, r"""JSON.stringify({ name: document.getElementById("hpNewName").value, pc: document.getElementById("hpNewPostcode").value,
      price: [].map.call(document.querySelectorAll("#hpNewPub [data-hp-price]"), function(x){ return x.textContent; }), wide: document.scrollingElement.scrollWidth - innerWidth })""", {}) or {}
    ok('not on venueplay: the new pub form opens with the name and postcode already in (never typed twice), and the price before anything is added',
       form.get('name') == 'Brand New Inn' and form.get('pc') == '4213' and form.get('price') == ['10 teams x $2.50 = $25.00 a month on your host plan. Nothing is charged now: we bill each month ahead.'] and form.get('wide', 9) <= 1, form)
    S.js(sid, r"""(function(){ function v(i,x){ document.getElementById(i).value=x; } v("hpNewSuburb","Mudgeeraba"); v("hpNewContact","Pat Manager"); v("hpNewEmail","pat@newinn.example");
      document.getElementById("hpNewGo").click(); return true; })()""")
    S.until(sid, '(function(){ var c=[].filter.call(document.querySelectorAll("#hpBody .card h2"), function(h){ return h.textContent==="Brand New Inn"; }); return c.length===1; })()', 25)
    made = [v for v in (S.W.table('vp_venues') or []) if v.get('name') == 'Brand New Inn']
    # The live table's own default (migration 235: status 'active'), which the rig's database does not add by itself.
    hv = S.W.table('vp_host_venues') or []
    for l in hv:
        if made and l.get('venue_id') == made[0].get('id') and not l.get('status'): l['status'] = 'active'
    S.W.seed('vp_host_venues', hv)
    lk = [l for l in hv if made and l.get('venue_id') == made[0].get('id')]
    ok('Add this pub: ONE new venue billed by this host, on the plan at 10 teams, trivia; the page shows its card', len(made) == 1 and made[0].get('host_account_id') == HOSTID
       and len(lk) == 1 and lk[0].get('status') == 'active' and lk[0].get('team_count') == 10 and calls('/host-plan/pub-new') and calls('/host-plan/pub-new')[0].get('price_cents') == 2500, [made, lk])
    pm = [m for m in S.W.sent()[e7:] if m.get('to') == ['pat@newinn.example']]
    tok = re.search(r'/not-our-host#t=([A-Za-z0-9_.-]+)"', pm[0].get('html') or '') if pm else None
    ok('the pub contact got ONE email with a "This is not our host" button', len(pm) == 1 and tok is not None, [m.get('to') for m in S.W.sent()[e7:]])
    S.close_tab(tid)
    tid, sid = S.open('/not-our-host#t=' + (tok.group(1) if tok else 'x'), 390, 844, True)
    S.until(sid, '!!document.getElementById("nohGo")', 15)
    time.sleep(0.5)
    still = [l for l in (S.W.table('vp_host_venues') or []) if lk and l.get('id') == lk[0].get('id')]
    ok('opening the page alone (as a mail scanner would) changes nothing, and the token is wiped from the address bar',
       still and still[0].get('status') == 'active' and S.js(sid, 'location.hash') == '', [still, S.js(sid, 'location.href')])
    S.js(sid, 'document.getElementById("nohGo").click(); true')
    S.until(sid, 'document.getElementById("nohMsg").textContent.indexOf("off your venue")>=0', 15)
    gone = [l for l in (S.W.table('vp_host_venues') or []) if lk and l.get('id') == lk[0].get('id')]
    ok('the tap: the host is off that venue (the link ended) and the page says so', gone and gone[0].get('status') == 'ended' and S.js(sid, '(window.__errs||[]).length') == 0, gone)
    S.close_tab(tid)

finally:
    S.close()

print('\nALL %d CHECKS PASSED' % ran if not bad else '\n%d of %d checks passed' % (ran - bad, ran))
sys.exit(1 if bad else 0)
