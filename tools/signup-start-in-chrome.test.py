#!/usr/bin/env python3
"""THE NO-CARD START ON /offer-nov, PLAYED IN CHROME AS A BRAND-NEW VENUE (Dean, 5 Nov 2026; INBOX 80B, 81, 93, 96, 97).

Opens the REAL nsw.html at /offer-nov with the REAL billing Worker behind it (tools/browser-rig/admin_site.py, jsc;
the SMS hook, Stripe, Resend and the database are the rig's fakes), at phone and laptop width, and plays it:

  1. the hero's first button reads "Have a play for free" and goes to the five boxes (#start);
  2. AUTOFILL (INBOX 93): the boxes are a real <form>, each with name= and autocomplete= (organization,
     postal-code, name, tel, email), the code form is a real <form> whose first box is autocomplete one-time-code,
     both submit with a real submit button; the six code boxes sit apart, on one row, inside the screen;
  3. no terms tick box, the line "By starting you agree to the Terms and Conditions and Privacy Policy";
  4. a venue on our licensed list: the code from the text, typed into the boxes, makes the account, and the done
     screen reads Dean's words exactly, with the venue's TV code and the try-it demo slot (JOB B1) under it;
  5. a fake name: "Thanks, we'll check your venue and get you set up, usually within a business day.", nothing
     made; HQ > Prospects lists it under Sign-ups to check and Approve makes the account;
  6. not switched on (no SMS settings): the boxes hand over to the Talk to us form, filled in, as Friday's stopgap;
  7. nothing reached Stripe and no game session was opened.

    python3 tools/signup-start-in-chrome.test.py [--root CHECKOUT] [--shots DIR]
"""
import argparse, os, re, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
import admin_site  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument('--root', default=ROOT)
ap.add_argument('--shots', default='')
A = ap.parse_args()

PASS, FAIL = [0], [0]
HELD = "Thanks, we'll check your venue and get you set up, usually within a business day."   # Dean's words, as the Worker says them
DONE = ['Your trivia night is ready.', 'Your venue is set up with sample nights to try it.', 'Your free month starts when you open your host console.']


def ok(label, good, detail=''):
    if good:
        PASS[0] += 1
        print('  ok   %s' % label)
    else:
        FAIL[0] += 1
        print('  FAIL %s%s' % (label, ('  (%s)' % (str(detail)[:700],)) if detail != '' else ''))


FORMS = r'''(function(){
  function f(id){var e=document.getElementById(id);return e?{form:!!e.closest("form")&&e.closest("form").id,name:e.getAttribute("name")||"",ac:e.getAttribute("autocomplete")||"",type:e.type,im:e.getAttribute("inputmode")||""}:null;}
  var go=document.getElementById("st-go"),ck=document.getElementById("st-check"),sf=document.getElementById("st-form"),cf=document.getElementById("st-code");
  return {five:["st-venue","st-postcode","st-name","st-mobile","st-email"].map(f),code:[1,2,3,4,5,6].map(function(i){return f("st-c"+i);}),
    goSubmit:!!go&&go.type==="submit"&&go.form===sf,go:go?go.textContent.trim():"",ckSubmit:!!ck&&ck.type==="submit"&&ck.form===cf,
    sfTag:sf?sf.tagName:"",cfTag:cf?cf.tagName:"",legal:(document.querySelector("#st-form .st-legal")||{}).textContent||"",
    ticks:document.querySelectorAll("#st-form input[type=checkbox]").length,
    labels:[].map.call(document.querySelectorAll("#st-form label"),function(l){return l.textContent.replace(/\s+/g," ").trim();})};})()'''
HERO = ('(function(){var a=[].map.call(document.querySelectorAll("#top .hero-cta a"),function(x){return {t:x.textContent.trim(),href:x.getAttribute("href")};});'
        'return a;})()')


def fill(sid, venue, postcode, name, mobile, email, kind='pub'):
    S.js(sid, '(function(){function v(i,x){var e=document.getElementById(i);e.value=x;e.dispatchEvent(new Event("input",{bubbles:true}));}'
              'v("st-venue",%r);v("st-postcode",%r);v("st-name",%r);v("st-mobile",%r);v("st-email",%r);'
              '%s'
              'document.getElementById("st-go").click();return true;})()' % (venue, postcode, name, mobile, email,
                  ('document.getElementById("st-kind-%s").click();' % kind) if kind else ''))


def type_code(sid, code, paste=False):
    if paste:   # autofill from the text puts the whole code in the first box
        S.js(sid, '(function(){var e=document.getElementById("st-c1");e.focus();e.value=%r;e.dispatchEvent(new Event("input",{bubbles:true}));return true;})()' % code)
        return
    for i, d in enumerate(code):
        S.js(sid, '(function(){var e=document.activeElement&&document.activeElement.id&&document.activeElement.id.indexOf("st-c")===0?document.activeElement:document.getElementById("st-c%d");'
                  'e.value=%r;e.dispatchEvent(new Event("input",{bubbles:true}));return true;})()' % (i + 1, d))
        time.sleep(0.05)


def last_code(mobile):
    t = [x for x in S.W._send({'ask': 'texts'})['body'] if (x.get('user') or {}).get('phone') == mobile]
    return t[-1]['sms']['otp'] if t else None


def shot(sid, name):
    if A.shots:
        os.makedirs(A.shots, exist_ok=True)
        S.shot(sid, os.path.join(A.shots, name))


S = admin_site.Site(root=A.root, fonts=bool(A.shots))
try:
    S.W.env(SEND_SMS_HOOK_URL='https://sms-hook.rig/', SEND_SMS_HOOK_SECRET='dGVzdC1zZWNyZXQtb25seQ==')
    S.W.seed('vp_licensed_venues', [
        {'id': 1, 'name': 'Kirra Beach Hotel', 'name_key': 'kirra-beach-hotel', 'postcode': '4225', 'suburb': 'Kirra', 'au_state': 'QLD', 'source': 'venue master list'},
        {'id': 2, 'name': 'The Railway Hotel', 'name_key': 'railway-hotel', 'postcode': '2000', 'suburb': 'Sydney', 'au_state': 'NSW', 'source': 'send list'}])
    for t in ('vp_signup_starts', 'vp_prospects', 'vp_help_tickets', 'vp_sessions', 'vp_prospect_welcomes', 'auth'):
        S.W.seed(t, [])
    S.W.seed('vp_platform_admins', [{'auth_user_id': S.W.info['uid'], 'role': 'owner', 'label': 'Dean'}])

    print('THE ADDRESS IS THE REAL ONE')
    ok('/offer-nov is served from nsw.html', S.rewrites().get('/offer-nov') == '/nsw', S.rewrites().get('/offer-nov'))

    for w, h, mobile, n, VEN, PC, ST in ((390, 844, True, 1, 'Kirra Beach Hotel', '4225', 'QLD'), (1280, 900, False, 2, 'The Railway Hotel', '2000', 'NSW')):
        where = '%dpx' % w
        print('\n/offer-nov AT %s: A BRAND-NEW VENUE ON OUR LICENSED LIST' % where)
        tid, sid = S.open('/offer-nov', w, h, mobile=mobile)
        S.until(sid, '!!window.VPStart && !!document.getElementById("st-go")', 20)
        b = S.json(sid, HERO, [])
        ok('%s: the hero\'s first button is "Have a play for free" and goes to the five boxes' % where,
           len(b) >= 2 and b[0]['t'] == 'Have a play for free' and b[0]['href'] == '#start', b[:2])
        f = S.json(sid, FORMS, {})
        five = f.get('five') or []
        ok('%s: AUTOFILL: the five boxes are one real form, each with its name= and autocomplete= word' % where,
           f.get('sfTag') == 'FORM' and [(x or {}).get('form') for x in five] == ['st-form'] * 5 and
           [((x or {}).get('name'), (x or {}).get('ac')) for x in five] == [('organization', 'organization'), ('postal-code', 'postal-code'), ('name', 'name'), ('tel', 'tel'), ('email', 'email')]
           and five[3]['type'] == 'tel' and five[4]['type'] == 'email' and five[1]['im'] == 'numeric', five)
        code = f.get('code') or []
        ok('%s: AUTOFILL: the code is a real form; its first box is one-time-code (the iPhone offers the code from the text)' % where,
           f.get('cfTag') == 'FORM' and all((x or {}).get('form') == 'st-code' for x in code) and code and code[0]['ac'] == 'one-time-code'
           and code[0]['name'] == 'one-time-code' and all(x['im'] == 'numeric' for x in code), code)
        ok('%s: both buttons are real submit buttons (a tap and the keyboard\'s Go both work); the start reads "Have a play for free"' % where,
           f.get('goSubmit') and f.get('ckSubmit') and f.get('go') == 'Have a play for free', f)
        ok('%s: no terms tick box, the line instead, word for word' % where,
           f.get('ticks') == 0 and re.sub(r'\s+', ' ', f.get('legal', '')).strip() == 'By starting you agree to the Terms and Conditions and Privacy Policy.', f.get('legal'))
        ok('%s: Email is labelled just "Email" with the helper "Your account emails come here"' % where,
           'Email Your account emails come here' in (f.get('labels') or []), f.get('labels'))
        k = S.json(sid, '(function(){var r=[].map.call(document.querySelectorAll("#st-form input[name=venue-kind]"),function(e){var b=e.parentNode.getBoundingClientRect();'
                        'return {v:e.value,c:e.checked,req:e.required,f:e.form&&e.form.id,t:e.parentNode.textContent.trim(),h:Math.round(b.height),l:Math.round(b.left),r:Math.round(b.right)};});'
                        'return {r:r,vw:document.documentElement.clientWidth,lbl:(document.getElementById("st-kind-lbl")||{}).textContent};})()', {})
        kr = k.get('r') or []
        ok('%s: PUB OR CLUB: one honest two-way choice in the form, nothing preselected, required, at least 44px tall, inside the screen' % where,
           [x['v'] for x in kr] == ['pub', 'club'] and [x['t'] for x in kr] == ['Pub', 'Club'] and not any(x['c'] for x in kr) and kr[0]['req']
           and all(x['f'] == 'st-form' and x['h'] >= 44 and x['l'] >= 0 and x['r'] <= k.get('vw', 0) for x in kr) and k.get('lbl') == 'Is it a pub or a club?', k)
        S.js(sid, '(function(){function v(i,x){document.getElementById(i).value=x;}v("st-venue","X Hotel");v("st-postcode","4225");v("st-name","N");v("st-mobile","0412 000 000");v("st-email","n@x.example");document.getElementById("st-go").click();return true;})()')
        nk = S.until(sid, 'document.getElementById("st-err").textContent', 5)
        ok('%s: pressing on without choosing says "Choose pub or club." and sends nothing' % where, nk == 'Choose pub or club.' and not [c for c in S.W.calls if c[0] == '/start/begin' and (c[1] or {}).get('venue') == 'X Hotel'], nk)
        S.js(sid, 'document.querySelector("#top .hero-cta a").click(); true')
        before = len(S.W.table('venueplay_founding'))
        mob = '0412 555 00%d' % n
        e164 = '+6141255500%d' % n
        fill(sid, VEN, PC, 'Kim Offer', mob, 'kim%d@venue%d.com.au' % (n, n), kind=('pub' if n == 1 else 'club'))
        S.until(sid, '!document.getElementById("st-code").hidden', 15)
        shot(sid, 'start-code-%s.png' % where)
        end = S.js(sid, 'document.getElementById("st-end").textContent')
        ok('%s: the code screen says the mobile it went to (the last three digits)' % where, end == mob.replace(' ', '')[-3:], end)
        lay = S.json(sid, '(function(){var r=[].map.call(document.querySelectorAll(".st-boxes input"),function(e){var b=e.getBoundingClientRect();return [Math.round(b.left),Math.round(b.right),Math.round(b.top),Math.round(b.height)];});return {r:r,vw:document.documentElement.clientWidth};})()', {})
        r = lay.get('r') or []
        ok('%s: six code boxes on one row, spaced at least 8px apart, at least 52px tall, inside the screen' % where,
           len(r) == 6 and len(set(x[2] for x in r)) == 1 and all(r[i + 1][0] - r[i][1] >= 8 for i in range(5)) and all(x[3] >= 52 for x in r)
           and r[0][0] >= 0 and r[-1][1] <= lay.get('vw', 0), lay)
        c = last_code(e164)
        ok('%s: the code was texted to their mobile through the SMS hook, and nothing is made before it is typed' % where,
           bool(c) and len(S.W.table('venueplay_founding')) == before, (c, len(S.W.table('venueplay_founding')) - before))
        type_code(sid, c, paste=(n == 2))
        S.until(sid, '!document.getElementById("st-done").hidden', 20)
        shot(sid, 'start-done-%s.png' % where)
        d = S.json(sid, '(function(){var e=document.getElementById("st-done");return {lines:[].map.call(e.querySelectorAll(":scope > .st-h, :scope > .st-p"),function(x){return x.textContent.trim();}),'
                        'tv:document.getElementById("st-tvline").textContent.replace(/\\s+/g," ").trim(),code:document.getElementById("st-tvcode").textContent.trim(),'
                        'slot:!!document.getElementById("st-try-slot"),slotAfterTv:!!(document.getElementById("st-tvline").compareDocumentPosition(document.getElementById("st-try-slot"))&4),'
                        'open:document.getElementById("st-open").getAttribute("href")};})()', {})
        ok('%s: %s' % (where, 'typed one by one, the code makes the account' if n == 1 else 'filled in one go (autofill), the code makes the account'),
           len(S.W.table('venueplay_founding')) == before + 1, len(S.W.table('venueplay_founding')) - before)
        ok('%s: the done screen reads Dean\'s three lines, word for word' % where, d.get('lines') == DONE, d.get('lines'))
        ok('%s: then "To see it on your TV, go to venueplay.com.au/tv and type this code: <their code>", just the code' % where,
           bool(d.get('code')) and d.get('tv') == 'To see it on your TV, go to venueplay.com.au/tv and type this code: ' + d.get('code'), d)
        ok('%s: the try-it demo slot is under it (JOB B1), and the console button signs them in' % where,
           d.get('slot') and d.get('slotAfterTv') and '/app/go' in (d.get('open') or ''), d)
        S.close_tab(tid)

    print('\nTHE ACCOUNT IS THE PROSPECT ACCOUNT, AND NOTHING IS BILLED')
    made = [v for v in S.W.table('vp_venues') if (v.get('name'), v.get('postcode')) in (('Kirra Beach Hotel', '4225'), ('The Railway Hotel', '2000'))]
    ok('two venues made, each at 10 players, the state from the postcode, and pub or club as they chose (Kirra a pub, the Railway a club)',
       len(made) == 2 and all(v.get('max_players') == 10 for v in made) and sorted((v.get('au_state'), v.get('entity_type')) for v in made) == [('NSW', 'non_profit'), ('QLD', 'for_profit')],
       [(v.get('max_players'), v.get('au_state'), v.get('entity_type')) for v in made])
    ok('Stripe was never called, and no game session was opened', not S.W.stripe() and not S.W.table('vp_sessions'), (S.W.stripe(), S.W.table('vp_sessions')))
    ok('HQ > Prospects will list them as self sign-ups', sum(1 for p in S.W.table('vp_prospects') if p.get('source') == 'self') == 2,
       [p.get('source') for p in S.W.table('vp_prospects')])

    print('\nA FAKE NAME WITH A REAL POSTCODE: MADE STRAIGHT AWAY, FLAGGED FOR HQ (Dean, 6 Nov 2026)')
    tid, sid = S.open('/offer-nov', 390, 844, mobile=True)
    S.until(sid, '!!window.VPStart && !!document.getElementById("st-go")', 20)
    nf = len(S.W.table('venueplay_founding'))
    S.js(sid, 'window.__ev=[];window.fbq=function(){window.__ev.push([].slice.call(arguments));};window.gtag=function(){window.__ev.push([].slice.call(arguments));}; true')
    fill(sid, 'Totally Made Up Tavern', '4225', 'Pat Faker', '0412 555 009', 'pat@madeup.example')
    S.until(sid, '!document.getElementById("st-code").hidden', 15)
    type_code(sid, last_code('+61412555009'))
    S.until(sid, '!document.getElementById("st-done").hidden', 20)
    ev = S.json(sid, 'window.__ev', [])
    ok('the sign-up events fire once each when the code makes the account: Meta CompleteRegistration, GA4 sign_up (venueplay_free)',
       ev.count(['track', 'CompleteRegistration']) == 1 and ev.count(['event', 'sign_up', {'method': 'venueplay_free'}]) == 1, ev)
    ok('the account is made straight away and the done screen shows', len(S.W.table('venueplay_founding')) == nf + 1 and
       S.json(sid, '[].map.call(document.querySelectorAll("#st-done > .st-h,#st-done > .st-p"),function(x){return x.textContent.trim();})', []) == DONE)
    S.close_tab(tid)

    print('\nA MOBILE ALREADY ON VENUEPLAY, WITH A NEW EMAIL: STRAIGHT IN, LINKED TO ITS LOGIN (Dean, 3 Dec 2026, row 544)')
    tid, sid = S.open('/offer-nov', 390, 844, mobile=True)
    S.until(sid, '!!window.VPStart && !!document.getElementById("st-go")', 20)
    nf = len(S.W.table('venueplay_founding')); nau = len(S.W.table('auth'))
    S.js(sid, 'window.__ev=[];window.fbq=function(){window.__ev.push([].slice.call(arguments));};window.gtag=function(){window.__ev.push([].slice.call(arguments));}; true')
    fill(sid, 'Second Venue Hotel', '4225', 'Pat Faker', '0412 555 009', 'pat.second@madeup.example', kind='club')
    S.until(sid, '!document.getElementById("st-code").hidden', 15)
    type_code(sid, last_code('+61412555009'))
    S.until(sid, '!document.getElementById("st-done").hidden', 20)
    ev = S.json(sid, 'window.__ev', [])
    ok('no wait: the done screen, and the sign-up events fire once each (it is a real sign-up now)',
       ev.count(['track', 'CompleteRegistration']) == 1 and ev.count(['event', 'sign_up', {'method': 'venueplay_free'}]) == 1
       and S.json(sid, '[].map.call(document.querySelectorAll("#st-done > .st-h,#st-done > .st-p"),function(x){return x.textContent.trim();})', []) == DONE, ev)
    shot(sid, 'start-known-mobile-390px.png')
    sv = [v for v in S.W.table('vp_venues') if v.get('name') == 'Second Venue Hotel']
    pat = [u for u in S.W.table('auth') if str(u.get('phone') or '').replace('+', '') == '61412555009']
    own = [x for x in S.W.table('vp_venue_staff') if sv and x.get('venue_id') == sv[0].get('id') and x.get('role') == 'owner']
    ok('its own account straight away, as the club they chose, and no second login', len(S.W.table('venueplay_founding')) == nf + 1 and len(sv) == 1
       and sv[0].get('entity_type') == 'non_profit' and len(S.W.table('auth')) == nau, [len(S.W.table('venueplay_founding')) - nf, sv, len(S.W.table('auth')) - nau])
    ok('linked: the login that mobile already signs in with owns the new venue', len(pat) == 1 and len(own) == 1 and own[0].get('auth_user_id') == pat[0].get('id'), [pat, own])
    S.close_tab(tid)

    print('\nTHE SAME VENUE NAME AND POSTCODE AGAIN: STILL HELD, DEAN\'S WORDS')
    tid, sid = S.open('/offer-nov', 390, 844, mobile=True)
    S.until(sid, '!!window.VPStart && !!document.getElementById("st-go")', 20)
    nf = len(S.W.table('venueplay_founding'))
    S.js(sid, 'window.__ev=[];window.fbq=function(){window.__ev.push([].slice.call(arguments));};window.gtag=function(){window.__ev.push([].slice.call(arguments));}; true')
    fill(sid, 'Totally Made Up Tavern', '4225', 'Sol Twin', '0412 555 031', 'sol@twin.example')
    S.until(sid, '!document.getElementById("st-code").hidden', 15)
    type_code(sid, last_code('+61412555031'))
    S.until(sid, '!document.getElementById("st-held").hidden', 20)
    ev = S.json(sid, 'window.__ev', [])
    ok('no sign-up event fires when nothing was made (the held account)', not [e for e in ev if e[:2] in (['track', 'CompleteRegistration'], ['event', 'sign_up'])], ev)
    shot(sid, 'start-held-390px.png')
    words = S.js(sid, 'document.getElementById("st-held-words").textContent.trim()')
    ok('the page says Dean\'s words, word for word', words == HELD, words)
    ok('no account and no free month were made', len(S.W.table('venueplay_founding')) == nf, len(S.W.table('venueplay_founding')) - nf)
    S.close_tab(tid)

    print('\nHQ > PROSPECTS: SIGN-UPS TO CHECK, ONE TAP EACH')
    # A sign-up HELD BEFORE 8 Dec (a known mobile held it until Dean's 3 Dec ruling, row 544): its code passed, it waits in HQ.
    HELD_ID = '7e1d0000-0000-4000-8000-000000000544'
    S.W.seed('vp_signup_starts', S.W.table('vp_signup_starts') + [{'id': HELD_ID, 'created_at': '2026-12-07T00:00:00.000Z', 'venue_name': 'Third Venue Hotel',
        'venue_key': 'third-venue-hotel', 'postcode': '4225', 'au_state': 'QLD', 'contact_name': 'Pat Faker', 'email': 'pat.third@madeup.example', 'mobile': '+61412555009',
        'outcome': 'held_known', 'verified_at': '2026-12-07T00:00:00.000Z', 'entity_type': 'non_profit', 'attempts': 0, 'code_sent_count': 1}])
    TM_ID = ([r.get('id') for r in S.W.table('vp_signup_starts') if r.get('venue_name') == 'Totally Made Up Tavern' and r.get('outcome') == 'made'] or [''])[0]
    tid, sid = S.B.open_tab('about:blank')
    S.B.call('Page.enable', {}, session=sid)
    S.B.call('Page.addScriptToEvaluateOnNewDocument', {'source': 'window.VP_PROSPECTS_API="/__api";'}, session=sid)
    S.B.call('Emulation.setDeviceMetricsOverride', {'width': 1280, 'height': 900, 'deviceScaleFactor': 1, 'mobile': False}, session=sid)
    S.B.call('Page.navigate', {'url': S.base + '/app/hq.html?as=admin'}, session=sid)
    S.until(sid, '!!document.querySelector("#prTab:not([hidden])")', 25)
    S.js(sid, 'document.getElementById("prTab").click(); true')
    S.until(sid, '!!document.querySelector("#prHeld [data-st-approve]") && !!document.querySelector("#prHeld [data-st-checked]")', 20)
    shot(sid, 'hq-signups-to-check.png')
    row = S.js(sid, 'document.getElementById("prHeld").textContent.replace(/\\s+/g," ")') or ''
    ok('the made account not on our list is there, saying so, with a Checked button', 'Totally Made Up Tavern' in row and 'Not on our licensed venues list, check' in row
       and bool(TM_ID) and bool(S.js(sid, '!!document.querySelector(\'#prHeld [data-st-checked="%s"]\')' % TM_ID)), row[:400])
    ok('the held one is there with what they typed and why', 'Third Venue Hotel' in row and 'pat.third@madeup.example' in row and 'Held for HQ' in row, row[:400])
    S.js(sid, 'document.querySelector(\'#prHeld [data-st-checked="%s"]\').click(); true' % TM_ID)
    S.until(sid, '!document.querySelector(\'#prHeld [data-st-checked="%s"]\')' % TM_ID, 20)
    ok('Checked takes the made one off the list and makes nothing', not S.js(sid, '!!document.querySelector(\'#prHeld [data-st-checked="%s"]\')' % TM_ID)
       and len(S.W.table('venueplay_founding')) == nf, len(S.W.table('venueplay_founding')) - nf)
    S.js(sid, 'document.querySelector(\'#prHeld [data-st-approve="%s"]\').click(); true' % HELD_ID)
    S.until(sid, '!document.querySelector(\'#prHeld [data-st-approve="%s"]\')' % HELD_ID, 20)
    hv = [v for v in S.W.table('vp_venues') if v.get('name') == 'Third Venue Hotel']
    ok('Approve makes the normal account, as the club they chose, and the row goes', len(S.W.table('venueplay_founding')) == nf + 1 and
       len(hv) == 1 and hv[0].get('entity_type') == 'non_profit', [(v.get('name'), v.get('entity_type')) for v in hv])
    hown = [x for x in S.W.table('vp_venue_staff') if hv and x.get('venue_id') == hv[0].get('id') and x.get('role') == 'owner']
    ok('linked to the login their proven mobile signs in with', len(pat) == 1 and len(hown) == 1 and hown[0].get('auth_user_id') == pat[0].get('id'), hown)
    ok('and the welcome is sent to them', any('pat.third@madeup.example' in str(m.get('to')) for m in S.W.sent()), [m.get('to') for m in S.W.sent()][-3:])
    S.close_tab(tid)

    print('\nFIND YOUR VENUE (Jobs 534): THE COASTER SEARCH FILLS THE BOXES, EVERY ONE STAYS EDITABLE')
    # The game Worker is not in the rig, so its answer is canned here, in the shape coaster-round.test.js pins for GET /coaster/venues
    # (place, name, suburb, postcode, state, exact, on; a licensed venue has no postcode). The page's own code does everything else.
    FIND_PRE = r"""(function(){var of=window.fetch,T={
      tug:[{place:"c:7",name:"Tugun Tavern",suburb:"Tugun",postcode:"4224",state:"QLD",exact:false,on:false},{place:"l:9",name:"Tugun Bowls Club",suburb:"Tugun",postcode:"",state:"QLD",exact:false,on:false}],
      kir:[{place:"l:1",name:"Kirra Beach Hotel",suburb:"Kirra",postcode:"",state:"QLD",exact:false,on:false}],
      min:[{place:"v:5",name:"Mini Bar",suburb:"",postcode:"2485",state:"NSW",exact:false,on:true}],
      jac:[{place:"l:3",name:"Jacobs Well Bayside Tavern",suburb:"Jacobs Well",postcode:"",state:"QLD",exact:false,on:false}],
      zzz:[]};
      window.__find=[]; window.__errs=window.__errs||[];
      window.fetch=function(u,o){var s=String(u),m=/\/coaster\/venues\?q=([^&]*)/.exec(s);
        if(m){var q=decodeURIComponent(m[1]).toLowerCase();window.__find.push(q);
          if(q.indexOf("boom")===0)return Promise.resolve(new Response("{}",{status:500}));
          return Promise.resolve(new Response(JSON.stringify({matches:T[q.slice(0,3)]||[]}),{status:200,headers:{"Content-Type":"application/json"}}));}
        if(/\/track\/lookup/.test(s)&&window.__LINK)return new Promise(function(res){setTimeout(function(){res(new Response(JSON.stringify({found:true,venue:"Tugun Tavern",first_name:"",games:[],state:"QLD"}),{status:200}));},window.__SLOW?2000:0);});
        return of.apply(this,arguments);};})();"""
    FOLD = ('(function(){function h(i){var e=document.getElementById(i);return !!(e&&e.hidden);}'
            'var k=document.querySelector("#st-form input[name=venue-kind]:checked"),p=document.getElementById("st-picked-text");'
            'return {venue:document.getElementById("st-venue").value,pc:document.getElementById("st-postcode").value,kind:k?k.value:"",pcHid:h("st-postcode-field"),kindHid:h("st-kind-field"),'
            'said:p?p.textContent:"",saidHid:p?p.parentNode.hidden:true,note:!document.getElementById("st-picked-note").hidden,'
            'full:document.getElementById("st-venue-field").classList.contains("full"),'
            'overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth,focus:document.activeElement&&document.activeElement.id};})()')
    PICKS = ('(function(){return [].map.call(document.querySelectorAll("#st-picks .st-pick"),function(b){var r=b.getBoundingClientRect();'
             'return {t:b.textContent.replace(/\\s+/g," ").trim(),tag:b.tagName,type:b.type,h:Math.round(r.height),l:Math.round(r.left),r:Math.round(r.right)};});})()')

    def type_find(sid, text):
        S.js(sid, '(function(){var e=document.getElementById("st-find");e.focus();e.value=%r;e.dispatchEvent(new Event("input",{bubbles:true}));return true;})()' % text)

    for fw, fh in ((375, 667), (320, 568)):
        tid, sid = S.open('/offer-nov', fw, fh, mobile=True, pre=FIND_PRE)
        S.until(sid, '!!window.VPStart && !!document.getElementById("st-find")', 20)
        S.js(sid, 'document.getElementById("start").scrollIntoView(); true')
        lab = S.json(sid, '(function(){var l=document.querySelector("label[for=st-find]");return {t:l?l.textContent.replace(/\\s+/g," ").trim():"",first:document.querySelector("#st-form .form-grid").firstElementChild.id};})()', {})
        ok('%dpx: "Find your venue" is the first box, with a real label' % fw, lab.get('t', '').startswith('Find your venue') and lab.get('first') == 'st-find-field', lab)
        type_find(sid, 'tu')
        time.sleep(0.5)
        ok('%dpx: two letters do not search (three letters finds it)' % fw, S.js(sid, 'window.__find.length') == 0 and
           'Keep typing' in (S.js(sid, 'document.getElementById("st-find-hint").textContent') or ''))
        type_find(sid, 'tug')
        S.until(sid, 'document.querySelectorAll("#st-picks .st-pick").length > 0', 10)
        pk = S.json(sid, PICKS, [])
        ok('%dpx: the search asks the coaster route with what was typed, and the results are buttons at least 44px tall, name then suburb, inside the screen' % fw,
           S.js(sid, 'window.__find.join(",")') == 'tug' and len(pk) == 2 and pk[0]['t'].startswith('Tugun Tavern Tugun, QLD') and all(x['tag'] == 'BUTTON' and x['type'] == 'button' and x['h'] >= 44 and x['l'] >= 0 and x['r'] <= fw for x in pk), pk)
        shot(sid, 'find-search-open-%dx%d.png' % (fw, fh))
        S.js(sid, 'document.querySelector("#st-picks .st-pick").click(); true')
        f = S.json(sid, FOLD, {})
        ok('%dpx: picking Tugun Tavern fills the venue name (still shown), the postcode and pub; those two fold away, with "change" and a line saying what was filled' % fw,
           f.get('venue') == 'Tugun Tavern' and f.get('pc') == '4224' and f.get('kind') == 'pub' and f.get('pcHid') and f.get('kindHid') and f.get('said') == 'Postcode 4224, a pub.'
           and not f.get('saidHid') and f.get('full') and not f.get('overflow') and f.get('focus') == 'st-name', f)
        shot(sid, 'find-venue-picked-%dx%d.png' % (fw, fh))
        S.js(sid, '(function(){var e=document.getElementById("st-venue");e.value="Tugun Hotel";e.dispatchEvent(new Event("input",{bubbles:true}));return true;})()')
        S.js(sid, 'document.getElementById("st-edit-details").click(); true')
        f = S.json(sid, FOLD, {})
        ok('%dpx: the venue name is editable (an old licence name can be corrected) and "change" opens the postcode and pub or club again, still filled' % fw,
           f.get('venue') == 'Tugun Hotel' and f.get('pc') == '4224' and f.get('kind') == 'pub' and not f.get('pcHid') and not f.get('kindHid') and f.get('saidHid') and not f.get('full')
           and S.js(sid, 'document.getElementById("st-edit-details").getAttribute("aria-expanded")') == 'true', f)
        if fw == 375:
            S.js(sid, '(function(){function v(i,x){var e=document.getElementById(i);e.value=x;e.dispatchEvent(new Event("input",{bubbles:true}));}'
                      'v("st-name","Fi Finder");v("st-mobile","0412 555 021");v("st-email","fi@tugun.example");'
                      'var e=document.getElementById("st-find");e.focus();window.__enterKept=e.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true}));return true;})()')
            time.sleep(0.4)
            ok('375px: Go on the search box is not the sign-up (the key is taken, nothing is sent)', S.js(sid, 'window.__enterKept') is False and not [c for c in S.W.calls if c[0] == '/start/begin' and (c[1] or {}).get('email') == 'fi@tugun.example'])
            S.js(sid, 'document.getElementById("st-go").click(); true')
            S.until(sid, '!document.getElementById("st-code").hidden', 15)
            sent = [c[1] for c in S.W.calls if c[0] == '/start/begin' and (c[1] or {}).get('email') == 'fi@tugun.example']
            ok('375px: the form sends exactly the fields it always did, to the same /start/begin: the edited name, the filled postcode and kind',
               len(sent) == 1 and sorted(sent[0].keys()) == ['email', 'kind', 'mobile', 'name', 'postcode', 'turnstile', 'venue', 'website']
               and (sent[0]['venue'], sent[0]['postcode'], sent[0]['kind'], sent[0]['name']) == ('Tugun Hotel', '4224', 'pub', 'Fi Finder'), sent)
        S.close_tab(tid)

    tid, sid = S.open('/offer-nov', 375, 667, mobile=True, pre=FIND_PRE)
    S.until(sid, '!!window.VPStart && !!document.getElementById("st-find")', 20)
    type_find(sid, 'kirra')
    S.until(sid, 'document.querySelectorAll("#st-picks .st-pick").length > 0', 10)
    S.js(sid, 'document.querySelector("#st-picks .st-pick").click(); true')
    f = S.json(sid, FOLD, {})
    ok('a licensed venue comes with no postcode: the name and pub are filled, the postcode box stays open and empty, with the cursor in it (we only ask what we do not know)',
       f.get('venue') == 'Kirra Beach Hotel' and f.get('pc') == '' and f.get('kind') == 'pub' and not f.get('pcHid') and f.get('kindHid') and f.get('focus') == 'st-postcode', f)
    S.js(sid, '(function(){function v(i,x){var e=document.getElementById(i);e.value=x;e.dispatchEvent(new Event("input",{bubbles:true}));}v("st-name","Kit");v("st-mobile","0412 555 022");v("st-email","kit@kirra.example");document.getElementById("st-name").focus();document.getElementById("st-go").click();return true;})()')
    er = S.until(sid, 'document.getElementById("st-err").textContent', 5)
    ok('pressing on without it says the postcode line and puts the cursor there, and sends nothing',
       'postcode' in (er or '') and S.js(sid, 'document.activeElement.id') == 'st-postcode' and not [c for c in S.W.calls if c[0] == '/start/begin' and (c[1] or {}).get('email') == 'kit@kirra.example'], er)
    S.js(sid, '(function(){var e=document.getElementById("st-find");e.value="";e.focus();e.value="min";e.dispatchEvent(new Event("input",{bubbles:true}));return true;})()')
    S.until(sid, 'document.querySelectorAll("#st-picks .st-pick").length > 0', 10)
    pk = S.json(sid, PICKS, [])
    ok('a venue already on venueplay says so on its result', pk and 'already on venueplay' in pk[0]['t'], pk)
    S.js(sid, 'document.querySelector("#st-picks .st-pick").click(); true')
    f = S.json(sid, FOLD, {})
    ok('picking it fills its postcode, keeps pub or club open (the name does not say), and points an owner to sign in',
       f.get('venue') == 'Mini Bar' and f.get('pc') == '2485' and f.get('kind') == '' and f.get('pcHid') and not f.get('kindHid') and f.get('note'), f)
    S.js(sid, '(function(){var e=document.getElementById("st-find");e.value="";e.focus();e.value="zzz";e.dispatchEvent(new Event("input",{bubbles:true}));return true;})()')
    hint = S.until(sid, 'document.getElementById("st-find-hint").textContent.indexOf("Not on our list")===0 && document.getElementById("st-find-hint").textContent', 10)
    ok("can't find it: the hint says to type the venue below, and the boxes are there to type in, as before",
       hint == 'Not on our list? Type your venue below.' and not S.js(sid, 'document.getElementById("st-venue").disabled') and S.js(sid, 'document.getElementById("st-picks").hidden'), hint)
    S.js(sid, '(function(){var e=document.getElementById("st-find");e.value="";e.focus();e.value="boom";e.dispatchEvent(new Event("input",{bubbles:true}));return true;})()')
    hint = S.until(sid, 'document.getElementById("st-find-hint").textContent.indexOf("working right now")>=0 && document.getElementById("st-find-hint").textContent', 10)
    ok('a search that fails says so in plain words ("Search isn\u2019t working right now. Type your venue name and postcode instead.") and leaves the form usable, never a script error', (hint or '') == 'Search isn\u2019t working right now. Type your venue name and postcode instead.' and 'having a rest' not in (hint or '') and not (S.js(sid, 'window.__errs') or []), hint)
    S.close_tab(tid)

    tid, sid = S.open('/offer-nov', 375, 667, mobile=True, pre='window.__LINK=1;document.cookie="vp_lc=ABC123; path=/";' + FIND_PRE)
    S.until(sid, '!!window.VPStart && !!document.getElementById("st-find")', 20)
    pre = S.until(sid, 'document.getElementById("st-venue").value', 10)
    ok('from our email link (its tracked code): the venue name is filled in before they type; postcode and pub or club are still asked',
       pre == 'Tugun Tavern' and S.js(sid, 'document.getElementById("st-postcode").value') == '' and not S.js(sid, 'document.getElementById("st-postcode-field").hidden'), pre)
    S.close_tab(tid)
    tid, sid = S.open('/offer-nov', 375, 667, mobile=True, pre='window.__LINK=1;window.__SLOW=1;document.cookie="vp_lc=ABC123; path=/";' + FIND_PRE)
    S.until(sid, '!!window.VPStart && !!document.getElementById("st-find")', 20)
    S.js(sid, '(function(){var e=document.getElementById("st-venue");e.value="My Own Pub";return true;})()')
    time.sleep(3.0)   # the link's answer is held 2 s in the rig, so it lands AFTER they typed
    ok('the link never overwrites a name they have already typed', S.js(sid, 'document.getElementById("st-venue").value') == 'My Own Pub')
    S.close_tab(tid)


    print('\nFIND YOUR VENUE ON THE OTHER FORMS (Jobs 534, Dean 22 Nov): Talk to us, the card form rows, the monthly email, the home page')
    VF = ('(function(q){var f=document.querySelector(q);if(!f)return {};var w=f.closest(".vf")||document.getElementById(f.id);'
          'return {n:document.querySelectorAll(".vf").length};})')
    WRAP = ('function wr(id){var v=document.getElementById(id),f=v.closest(".field"),p=f.parentNode.className.indexOf("pair")>=0?f.parentNode:f;return p.previousElementSibling;}')

    def vf_pick(sid, vid, typed, click=None):
        S.js(sid, '(function(){%s var w=wr(%r),e=w.querySelector("input[type=search]");e.focus();e.value=%r;e.dispatchEvent(new Event("input",{bubbles:true}));return true;})()' % (WRAP, vid, typed))
        S.until(sid, '(function(){%s return wr(%r).querySelectorAll(".vf-pick").length>0;})()' % (WRAP, vid), 10)
        if click:
            S.js(sid, '(function(){%s wr(%r).querySelector(".vf-pick").click();return true;})()' % (WRAP, vid))
    ORDER = ('(function(id){var v=document.getElementById(id),f=v.closest(".field"),p=f.parentNode.className.indexOf("pair")>=0?f.parentNode:f,pr=p.previousElementSibling;'
             'var inp=pr&&pr.querySelector("input[type=search]");return {has:!!inp,label:pr&&pr.querySelector("label")?pr.querySelector("label").textContent:"",nameless:inp?!inp.name:false};})')
    for page, vid, pid in (('/offer-nov', 'ct-venue', 'ct-postcode'), ('/index.html', 'ct-venue', 'ct-postcode')):
        tid, sid = S.open(page, 375, 667, mobile=True, pre=FIND_PRE)
        S.until(sid, '!!document.getElementById("%s") && !!document.querySelector(".vf")' % vid, 20)
        S.js(sid, 'document.getElementById("%s").scrollIntoView(); true' % vid)
        o = S.json(sid, ORDER + '(%r)' % vid, {})
        ok('%s: the Talk to us form has "Find your venue" just above Venue name and Postcode, with no name= (never sent)' % page,
           o.get('has') and o.get('label') == 'Find your venue' and o.get('nameless'), o)
        vf_pick(sid, vid, 'tug', click=True)
        r = S.json(sid, '(function(){return {v:document.getElementById("%s").value,p:document.getElementById("%s").value,ro:document.getElementById("%s").readOnly};})()' % (vid, pid, vid), {})
        ok('%s: picking fills the venue name (editable) and the postcode, as typed boxes the form reads as before' % page, r.get('v') == 'Tugun Tavern' and r.get('p') == '4224' and not r.get('ro'), r)
        if page == '/offer-nov':
            S.js(sid, '(function(){%s wr("ct-venue").scrollIntoView();return true;})()' % WRAP); time.sleep(0.3)
            shot(sid, 'find-contact-form-375x667.png')
            S.js(sid, 'document.querySelector("#vps-venue").scrollIntoView(); true')
            vf_pick(sid, 'vps-venue', 'kir', click=True)
            ok('/offer-nov: picking in the monthly email form fills its venue and postcode', S.js(sid, 'document.getElementById("vps-venue").value') == 'Kirra Beach Hotel', S.js(sid, 'document.getElementById("vps-venue").value'))
            o = S.json(sid, ORDER + '("vps-venue")', {})
            ok('/offer-nov: the monthly email form has it too, above the venue and postcode pair', o.get('has') and o.get('label') == 'Find your venue', o)
            S.js(sid, 'document.getElementById("vp-venue-list").scrollIntoView(); true')
            c = S.json(sid, '(function(){var r=document.querySelector("#vp-venue-list .venue-row");var s=r.querySelector("input[type=search]");return {has:!!s,first:r.firstElementChild===s.closest(".vf"),aria:s.getAttribute("aria-label")};})()', {})
            ok('/offer-nov: the card form\'s venue row has "Find your venue" at the top of the row', c.get('has') and c.get('first') and c.get('aria') == 'Find your venue', c)
            S.js(sid, '(function(){var e=document.querySelector("#vp-venue-list .vf input");e.focus();e.value="tug";e.dispatchEvent(new Event("input",{bubbles:true}));return true;})()')
            S.until(sid, 'document.querySelectorAll("#vp-venue-list .vf-pick").length > 0', 10)
            shot(sid, 'find-card-form-row-375x667.png')
            S.js(sid, 'document.querySelector("#vp-venue-list .vf-pick").click(); true')
            c = S.json(sid, '(function(){var r=document.querySelector("#vp-venue-list .venue-row");return {v:r.querySelector(".v-name").value,p:r.querySelector(".v-postcode").value,e:document.getElementById("vp-entity").value,seats:!!r.querySelector(".v-seats"),rm:!!r.querySelector(".v-remove")};})()', {})
            ok('/offer-nov: picking in the card row fills its name and postcode, and sets Club or pub? to pub when it was empty; Players and remove are still there',
               c.get('v') == 'Tugun Tavern' and c.get('p') == '4224' and c.get('e') == 'for_profit' and c.get('seats') and c.get('rm'), c)
            S.js(sid, 'document.getElementById("vp-add-venue").click(); true')
            ok('/offer-nov: "+ Add another venue" gives the new row its own search',
               S.js(sid, 'document.querySelectorAll("#vp-venue-list .venue-row .vf").length') == 2)
        S.close_tab(tid)

    print('\nNOT SWITCHED ON YET: THE BOXES HAND OVER TO TALK TO US (FRIDAY\'S STOPGAP)')
    S.W.env(SEND_SMS_HOOK_URL='')
    tid, sid = S.open('/offer-nov', 390, 844, mobile=True)
    S.until(sid, '!!window.VPStart && !!document.getElementById("st-go")', 20)
    fill(sid, 'Lennox Hotel', '2478', 'Lee Off', '0412 555 010', 'lee@lennox.example')
    S.until(sid, '!document.getElementById("ct-topic").hidden', 15)
    ct = S.json(sid, '(function(){function v(i){return document.getElementById(i).value;}return {n:v("ct-name"),e:v("ct-email"),v:v("ct-venue"),p:v("ct-postcode"),ph:v("ct-phone"),m:v("ct-message")};})()', {})
    ok('the Talk to us form is set to "Set up a free account", filled with what they typed', ct.get('n') == 'Lee Off' and ct.get('e') == 'lee@lennox.example'
       and ct.get('v') == 'Lennox Hotel' and ct.get('p') == '2478' and ct.get('ph') == '0412 555 010' and (ct.get('m') or '').startswith('Hi, could you set up a free account'), ct)

    errs = S.js(sid, 'window.__errs') or []
    ok('no script errors on the page', not errs, errs)
    S.close_tab(tid)
finally:
    S.close()

print('\nTHE WORDS KEEP THE HOUSE RULES')
js = open(os.path.join(A.root, 'venueplay', 'app', 'vp-start.js'), encoding='utf-8').read()
page = open(os.path.join(A.root, 'venueplay', 'nsw.html'), encoding='utf-8').read()
blk = page[page.find('<section class="sec" id="start">'):page.find('<!-- ===================== GAME MODES')]
ok('no em or en dash and no capitalised VenuePlay in the start form or its script', blk and not re.search('[—–]|VenuePlay', blk + js), re.findall('.{20}(?:[—–]|VenuePlay).{20}', blk + js)[:3])
home = open(os.path.join(A.root, 'venueplay', 'index.html'), encoding='utf-8').read()
ok('the home page has no start form (no offers on the home page)', 'id="st-form"' not in home and 'vp-start.js' not in home)

total = PASS[0] + FAIL[0]
print('')
EXPECTED = 81   # 46 base + 2 (main) + 29 (offer-venue-search) + 4 (d9 second venue, INBOX 1294 (f): b10cce1a6 added them and left this at 77; 81 ran, all ok, 22 Dec)
if total != EXPECTED:
    print('EXPECTED %d checks and ran %d.' % (EXPECTED, total))
    sys.exit(1)
print(('ALL %d CHECKS PASSED' % total) if not FAIL[0] else ('%d of %d checks passed' % (PASS[0], total)))
sys.exit(1 if FAIL[0] else 0)
