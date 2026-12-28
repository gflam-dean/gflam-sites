#!/usr/bin/env python3
"""THE MONTHLY EMAIL SIGN-UP, IN CHROME, ON EVERY PAGE THAT HAS IT, AGAINST THE REAL BILLING WORKER (31 Oct 2026).

For the venue owner who is "too scared to call us": one small form on the home page, the offer page
(/nsw, /offer-<month>) and See a night. Opens the REAL pages in headless Chrome
(tools/browser-rig/admin_site.py: its own --user-data-dir, removed on close) with POST /subscribe and
HQ's /admin/subscribers answered by the REAL venueplay-api-FULL.js in jsc, and:

  1. LOOKS: at 390 px (phone) and 1280 px, on each page: the form is there once, inside the page with a
     16 px gutter, fields and button at least 44 px tall, nothing overlapping, no sideways scroll, the
     honeypot off the screen, nothing covering the button, no offer price in the block, no script error
  2. THE WORDS: the consent line on each page is the Worker's VPS_CONSENT_TEXT, word for word, with the
     Privacy Policy linked; never "we'll call you"
  3. SIGN UP from the home page with utm tags: the success message (next month named), the row the
     Worker kept (source, utm, the consent words), and with the switch off NO email
  4. the same address again: success again, one row; a bad address: the error, no row; the honeypot:
     "success", no row; an address that unsubscribed before: the same success, back on with a
     resubscribed_at and its old opt-out row kept (Dean, 31 Oct 2026); the same address over and over:
     the limit says so
  5. switch ON: one email from See a night's form, rendered in Chrome and looked at (screenshot)
  6. before migration 134: the form tells the person to email hello@, never a dead button
  7. HQ > Subscribers as an owner admin: the rows, held shown as held, a match, counts, Export CSV
  8. HQ > Subscribers, the monthly email card (Jobs row 677, review 28 Dec SHOULD 2), at 390 px and 1280 px, from the
     real Worker: switched off with nothing written, a draft with the switch on, sending with one refused and two maybe
     sent, and the maybe sent list opened: the card inside the page, nothing past its edge, every button at least 44 px
     tall and none overlapping, the subject and the textarea inside the card; the Preview, and the email itself laid out
     in a 320 px mail-like frame: nothing wider than the frame, every foot line inside it, the ABN and hello@ lines there.
     Review 28 Dec delta: the claims belong to people on the list (the counts add up); a tick for each maybe sent address,
     and unticking one settles only the ticked one; the Preview's own words measured in a copy of the frame at its width
     (the sandboxed frame cannot be read), and the phone Preview shot taken at device scale 1 (a sandbox="" frame paints
     only its top left at scale 2)

Touches no git and no remote. Screenshots with --shots DIR (default names vp-subscribers-31oct-*.png).

    python3 tools/subscribe-in-chrome.test.py [--shots DIR]
"""
import argparse, base64, calendar, json, os, re, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'browser-rig'))
import admin_site  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument('--shots')
A = ap.parse_args()
PASS, FAIL = [0], [0]


def ok(label, good, detail=''):
    if good:
        PASS[0] += 1
        print('  ok   %s' % label)
    else:
        FAIL[0] += 1
        print('  FAIL %s%s' % (label, ('  (%s)' % (str(detail)[:600],)) if detail != '' else ''))


SRC = open(os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js'), encoding='utf-8').read()
CONSENT = re.search(r"^const VPS_CONSENT_TEXT = '([^']+)';", SRC, re.M).group(1)
PAGES = (('/index.html', 'home'), ('/nsw.html', 'offer'), ('/see-a-night.html', 'see-a-night'))


def shot(S, sid, name, full=False):
    if A.shots:
        os.makedirs(A.shots, exist_ok=True)
        S.shot(sid, os.path.join(A.shots, 'vp-subscribers-31oct-' + name + '.png'), full=full)


def j(v):
    if isinstance(v, str):
        try:
            return json.loads(v)
        except Exception:
            return {}
    return v if isinstance(v, dict) else {}


# Where the form and its parts sit, after it has been scrolled to the middle of the screen.
LAYOUT = r'''(function(){
  var fs = document.querySelectorAll("form[data-vps]"); if (fs.length !== 1) return JSON.stringify({forms: fs.length});
  var f = fs[0]; f.scrollIntoView({block: "center", behavior: "instant"});
  var box = f.closest(".vps-card") || f.closest(".vp-mail") || f;
  function R(el){ if(!el) return null; var r = el.getBoundingClientRect(); return {l:r.left, r:r.right, t:r.top, b:r.bottom, w:r.width, h:r.height}; }
  var em = f.querySelector('input[name="email"]'), ve = f.querySelector('input[name="venue"]'), pc = f.querySelector('input[name="postcode"]'), bt = f.querySelector('button[type="submit"]'), hp = f.querySelector('input[name="website"]');
  var rb = R(bt), hit = rb ? document.elementFromPoint(rb.l + rb.w / 2, rb.t + rb.h / 2) : null;
  var cons = f.querySelector("[data-vps-consent-text]"), priv = f.querySelector('a[href="/privacy"]');
  return JSON.stringify({ forms: 1, vw: innerWidth, sw: document.documentElement.scrollWidth, box: R(box), em: R(em), ve: R(ve), pc: R(pc), pcReq: !!(pc && pc.required), veReq: !!(ve && ve.required),
    pcLabel: pc && pc.labels && pc.labels[0] ? pc.labels[0].innerText : "", veLabel: ve && ve.labels && ve.labels[0] ? ve.labels[0].innerText : "",
    pcMode: pc ? pc.getAttribute("inputmode") : "", bt: R(bt), hp: R(hp),
    hpTab: hp ? hp.tabIndex : null, covered: !!(hit && hit !== bt && !bt.contains(hit)), coveredBy: hit ? (hit.className || hit.tagName) : "",
    consent: cons ? cons.textContent : null, privacy: !!priv, text: box.innerText, source: f.getAttribute("data-source"),
    errs: window.__errs || [] });
})()'''


def wait_vps(S, sid):
    return S.until(sid, '!!document.querySelector("form[data-vps][data-vps-wired]")', 20)


def fill_and_send(S, sid, email, venue='', website='', postcode='4217'):
    # The postcode box (2 Nov 2026) is filled with a real one unless a test says otherwise.
    S.js(sid, ('(function(){var f=document.querySelector("form[data-vps]");f.querySelector(\'input[name="email"]\').value=%s;'
               'f.querySelector(\'input[name="venue"]\').value=%s;f.querySelector(\'input[name="website"]\').value=%s;'
               'var p=f.querySelector(\'input[name="postcode"]\');if(p)p.value=%s;'
               'f.querySelector(\'button[type="submit"]\').click();return true;})()') % (json.dumps(email), json.dumps(venue), json.dumps(website), json.dumps(postcode)))


STATE = r'''(function(){ var f=document.querySelector("form[data-vps]"), d=f.parentNode.querySelector("[data-vps-done]"), e=f.querySelector("[data-vps-err]");
  return JSON.stringify({ formShown: !f.hidden && f.getBoundingClientRect().height > 0, done: !!d && !d.hidden && d.getBoundingClientRect().height > 0,
    doneText: d ? d.innerText : "", err: e && e.classList.contains("show") ? e.innerText : "", errLink: e && e.querySelector("a") ? e.querySelector("a").getAttribute("href") : "",
    busy: f.querySelector('button[type="submit"]').disabled }); })()'''


def state(S, sid):
    return j(S.js(sid, STATE))


def settle(S, sid, secs=8):
    S.until(sid, '(function(){var f=document.querySelector("form[data-vps]");return !f.querySelector(\'button[type="submit"]\').disabled;})()', secs)
    time.sleep(0.3)
    return state(S, sid)


def subs(S):
    return S.W.table('vp_subscribers') or []


MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
S = admin_site.Site(fonts=bool(A.shots), live_tables=['vp_venues'])
try:
    UID = S.W.info['uid']
    S.W.seed('vp_subscribers', [])
    S.W.seed('vp_unsubscribes', [])
    S.W.seed('vp_admin_audit', [])

    print('1 and 2. HOW IT LOOKS AND WHAT IT SAYS, ON EACH PAGE, AT PHONE AND DESKTOP WIDTH')
    for page, src in PAGES:
        for w, h, mob in ((375, 812, True), (390, 844, True), (1280, 900, False)):
            tid, sid = S.open(page, w, h, mobile=mob)
            wait_vps(S, sid)
            time.sleep(0.8)
            L = j(S.js(sid, LAYOUT))
            time.sleep(0.4)
            L = j(S.js(sid, LAYOUT))   # again, once anything lazy has settled where it lands
            tag = '%s at %d px' % (src, w)
            box, em, ve, bt, hp = L.get('box') or {}, L.get('em') or {}, L.get('ve') or {}, L.get('bt') or {}, L.get('hp') or {}
            ok('%s: one form, from this page (data-source=%s)' % (tag, src), L.get('forms') == 1 and L.get('source') == src, L)
            ok('%s: inside the page with at least a 16 px gutter, and nothing scrolls sideways' % tag,
               box and box['l'] >= 16 - 0.5 and box['r'] <= L['vw'] - 16 + 0.5 and L['sw'] <= L['vw'], [box, L.get('vw'), L.get('sw')])
            ok('%s: the email, venue and button are at least 44 px tall and do not overlap' % tag,
               em.get('h', 0) >= 44 and ve.get('h', 0) >= 44 and bt.get('h', 0) >= 44
               and (ve['t'] >= em['b'] - 0.5 or ve['l'] >= em['r'] - 0.5) and bt['t'] >= max(em['b'], ve['b']) - 0.5, [em, ve, bt])
            pc = L.get('pc') or {}
            ok('%s: the venue name and the postcode are both asked for, needed, and the postcode box gives a number pad' % tag,
               L.get('veReq') and L.get('pcReq') and 'optional' not in (L.get('veLabel') or '').lower() and 'postcode' in (L.get('pcLabel') or '').lower()
               and L.get('pcMode') == 'numeric', [L.get('veLabel'), L.get('pcLabel'), L.get('veReq'), L.get('pcReq'), L.get('pcMode')])
            ok('%s: the postcode box is at least 44 px tall and wide enough for 4 digits, inside the form, overlapping nothing' % tag,
               pc.get('h', 0) >= 44 and pc.get('w', 0) >= 72 and pc['l'] >= box['l'] - 0.5 and pc['r'] <= box['r'] + 0.5
               and (pc['t'] >= max(em['b'], ve['b']) - 0.5 or (pc['l'] >= ve['r'] - 0.5 and pc['t'] >= em['b'] - 0.5) or (pc['l'] >= em['r'] - 0.5 and ve['l'] >= em['r'] - 0.5))
               and bt['t'] >= pc['b'] - 0.5, [em, ve, pc, bt])
            ok('%s: nothing sits over the button (no sticky bar, no strip)' % tag, not L.get('covered'), L.get('coveredBy'))
            ok('%s: the honeypot is off the screen and out of the tab order' % tag, hp and hp['r'] <= 0 and L.get('hpTab') == -1, [hp, L.get('hpTab')])
            ok('%s: the consent line is the Worker\'s words exactly, with the Privacy Policy linked' % tag, L.get('consent') == CONSENT and L.get('privacy'), L.get('consent'))
            text = L.get('text') or ''
            ok('%s: no price or offer in the block, no "call you", no em dash' % tag,
               not re.search(r'\$\d', text) and not re.search(r'call you|we.ll call', text, re.I) and '\u2014' not in text and 'Nobody will ring you' in text, text[:300])
            ok('%s: no script error' % tag, not L.get('errs'), L.get('errs'))
            shot(S, sid, '%s-%s' % (src, ('phone-%d' % w) if mob else 'desktop'))
            S.close_tab(tid)

    print('\n3. SIGN UP FROM THE HOME PAGE, WITH UTM TAGS, THE SWITCH OFF')
    tid, sid = S.open('/index.html?utm_source=instantly&utm_medium=email&utm_campaign=nov-offer', 390, 844, mobile=True)
    wait_vps(S, sid)
    fill_and_send(S, sid, '', '')
    st = state(S, sid)
    ok('empty: "Put in your email first.", and the Worker is not asked', 'Put in your email first' in st.get('err', '') and not subs(S), st)
    fill_and_send(S, sid, 'kim@', '')
    st = state(S, sid)
    ok('a bad address: "does not look right", nothing kept', 'does not look right' in st.get('err', '') and not subs(S), st)
    S.js(sid, 'document.querySelector("form[data-vps]").scrollIntoView({block:"center",behavior:"instant"});true')
    shot(S, sid, 'home-error-phone')
    # THE VENUE NAME AND THE POSTCODE ARE NEEDED (2 Nov 2026): said on the page, in the Worker's words, before anything is sent.
    fill_and_send(S, sid, 'kim@kirrabeachhotel.com.au', '  ')
    st = state(S, sid)
    ok('no venue name: "Put in your venue\'s name", the venue box has the focus, nothing kept', "Put in your venue's name" in st.get('err', '') and not subs(S)
       and S.js(sid, 'document.activeElement && document.activeElement.name') == 'venue', st)
    S.js(sid, 'document.querySelector("form[data-vps]").scrollIntoView({block:"center",behavior:"instant"});true')
    shot(S, sid, 'home-no-venue-phone')
    fill_and_send(S, sid, 'kim@kirrabeachhotel.com.au', 'Kirra Beach Hotel', postcode='')
    st = state(S, sid)
    ok('no postcode: asked for it and told it is so offers fit their state, the postcode box has the focus, nothing kept',
       "Put in your venue's postcode" in st.get('err', '') and 'state' in st.get('err', '') and not subs(S)
       and S.js(sid, 'document.activeElement && document.activeElement.name') == 'postcode', st)
    bad_seen = []
    for bad_pc in ('421', '42a7', '42170'):
        fill_and_send(S, sid, 'kim@kirrabeachhotel.com.au', 'Kirra Beach Hotel', postcode=bad_pc)
        bad_seen.append(state(S, sid).get('err', ''))
    ok('a bad postcode (3 digits, a letter, 5 digits): "That postcode does not look right", nothing kept',
       all('That postcode does not look right' in e for e in bad_seen) and not subs(S), bad_seen)
    S.js(sid, 'document.querySelector("form[data-vps]").scrollIntoView({block:"center",behavior:"instant"});true')
    shot(S, sid, 'home-bad-postcode-phone')
    # Past the page's own check, the Worker says no too, in the same words, and keeps nothing. (/__api is where
    # tools/browser-rig/admin_site.py serves the real billing Worker; it rewrites the pages, not this line.)
    srv = j(S.js(sid, ('(async function(){var r=await fetch("/__api/subscribe",{method:"POST",headers:{"Content-Type":"application/json"},'
                       'body:JSON.stringify({email:"kim@kirrabeachhotel.com.au",venue:"Kirra Beach Hotel",postcode:"0001",source:"home",website:""})});'
                       'var b=await r.json().catch(function(){return {};});return JSON.stringify({status:r.status,error:b.error||""});})()'), wait=True))
    ok('the Worker refuses a postcode no state owns (0001) sent round the page, in the same words, and keeps nothing',
       srv.get('status') == 400 and 'That postcode does not look right' in srv.get('error', '') and not subs(S), srv)
    fill_and_send(S, sid, 'Kim@KirraBeachHotel.com.au', 'Kirra Beach Hotel', postcode='4217')
    st = settle(S, sid)
    ok('a good one: the form gives way to "You\'re on the list"', st.get('done') and not st.get('formShown') and "you're on the list" in st.get('doneText', '').lower(), st)
    ok('the success names the month the first email lands in, and says nobody will ring', re.search(r'lands early (%s)\.' % '|'.join(MONTHS), st.get('doneText', '')) and 'Nobody will ring you' in st.get('doneText', ''), st.get('doneText'))
    rows = subs(S)
    r0 = rows[0] if rows else {}
    ok('the Worker kept one row: the address lower-cased, the venue, source "home"', len(rows) == 1 and r0.get('email') == 'kim@kirrabeachhotel.com.au'
       and r0.get('venue_name') == 'Kirra Beach Hotel' and r0.get('source') == 'home', rows)
    ok('and the postcode as typed, with the state worked out from it (4217 is QLD)', r0.get('postcode') == '4217' and r0.get('au_state') == 'QLD', r0)
    ok('with the utm tags the visit came in on, and the consent words shown', r0.get('utm') == {'utm_source': 'instantly', 'utm_medium': 'email', 'utm_campaign': 'nov-offer'}
       and r0.get('consent_text') == CONSENT, r0)
    ok('the switch is off: no email was sent', not S.W.sent(), S.W.sent())
    S.js(sid, 'document.querySelector("[data-vps-done]").scrollIntoView({block:"center",behavior:"instant"});true')
    time.sleep(0.3)
    shot(S, sid, 'home-success-phone')
    S.close_tab(tid)

    print('\n4. AGAIN, BAD, BOT, UNSUBSCRIBED, AND THE LIMIT')
    tid, sid = S.open('/nsw.html', 390, 844, mobile=True)
    wait_vps(S, sid)
    fill_and_send(S, sid, 'KIM@kirrabeachhotel.com.au', 'Kirra Beach Hotel', postcode='2000')
    st = settle(S, sid)
    ok('the same address again (offer page, other case): the same success, still one row', st.get('done') and len(subs(S)) == 1 and subs(S)[0].get('source') == 'home', [st, len(subs(S))])
    S.close_tab(tid)
    tid, sid = S.open('/index.html', 1280, 900)
    wait_vps(S, sid)
    fill_and_send(S, sid, 'bot@spam.example', 'Spam', 'http://spam.example')
    st = settle(S, sid)
    ok('a filled honeypot: shown success (the bot learns nothing), nothing kept', st.get('done') and not [x for x in subs(S) if x.get('email') == 'bot@spam.example'], st)
    S.close_tab(tid)
    S.W.env(SUBSCRIBE_EMAILS='on')
    S.W.seed('vp_unsubscribes', [{'id': 'u1', 'email': 'Stopped@ThePub.com.au', 'source': 'link', 'created_at': '2026-09-15T02:30:00.000Z'}])
    tid, sid = S.open('/see-a-night.html', 390, 844, mobile=True)
    wait_vps(S, sid)
    fill_and_send(S, sid, 'stopped@thepub.com.au', 'The Pub')
    st = settle(S, sid)
    back = [x for x in subs(S) if x.get('email') == 'stopped@thepub.com.au']
    ok('an address that unsubscribed before: the same success on screen', st.get('done') and "you're on the list" in st.get('doneText', '').lower(), st)
    ok('back on (Dean: add them automatically): active with a resubscribed_at, the old opt-out row kept, and like anyone new one welcome with the switch on',
       back and back[0].get('status') == 'active' and back[0].get('resubscribed_at') and len(S.W.table('vp_unsubscribes') or []) == 1
       and [x.get('to') for x in S.W.sent()] == [['stopped@thepub.com.au']], [back, [x.get('to') for x in S.W.sent()]])
    S.close_tab(tid)
    S.W.env(SUBSCRIBE_EMAILS='off')
    last = {}
    for n in range(5):
        tid, sid = S.open('/index.html', 1280, 900)
        wait_vps(S, sid)
        fill_and_send(S, sid, 'again@and-again.com.au', 'Again Pub')
        last = settle(S, sid)
        S.close_tab(tid) if n < 4 else None
    ok('the same address a fifth time in an hour: the page says it has been tried a few times', 'tried a few times' in last.get('err', '') and last.get('formShown'), last)
    S.close_tab(tid)

    print('\n5. THE SWITCH ON: ONE EMAIL, LOOKED AT')
    S.W.env(SUBSCRIBE_EMAILS='on')
    tid, sid = S.open('/see-a-night.html', 1280, 900)
    wait_vps(S, sid)
    fill_and_send(S, sid, 'jo@thebowlo.com.au', "Jo's Bowlo")
    st = settle(S, sid)
    sent = [x for x in S.W.sent() if x.get('to') != ['stopped@thepub.com.au']]
    ok('See a night: success, and exactly one email, to jo@thebowlo.com.au', st.get('done') and len(sent) == 1 and sent[0].get('to') == ['jo@thebowlo.com.au'], [st, [x.get('to') for x in sent]])
    S.close_tab(tid)
    S.W.env(SUBSCRIBE_EMAILS='off')
    if sent:
        mail = sent[0]
        html = mail.get('html', '').replace('https://venueplay.com.au/logos/', S.base + '/logos/')
        for w, name in ((390, 'email-phone'), (720, 'email-desktop')):
            etid, esid = S.B.open_tab('about:blank')
            S.B.call('Page.enable', {}, session=esid)
            S.B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': 900, 'deviceScaleFactor': 2 if w < 500 else 1, 'mobile': w < 500}, session=esid)
            # Written into a page on the local server (a data: page may not load images from 127.0.0.1: Chrome's
            # private network rule), so the logo the email names comes from this checkout.
            S.B.call('Page.navigate', {'url': S.base + '/robots.txt'}, session=esid)
            S.until(esid, 'document.readyState==="complete"', 10)
            S.js(esid, 'document.open();document.write(%s);document.close();true' % json.dumps(html))
            S.until(esid, '[].every.call(document.images,function(i){return i.complete;}) && document.images.length>0', 10)
            time.sleep(0.4)
            E = j(S.js(esid, 'JSON.stringify({vw:innerWidth,sw:document.documentElement.scrollWidth,text:document.body.innerText,logo:[].every.call(document.images,function(i){return i.naturalWidth>0;}),'
                             'links:[].map.call(document.links,function(a){return a.href;})})'))
            ok('the email at %d px: nothing scrolls sideways, the logo shows' % w, E.get('sw', 9999) <= E.get('vw', 0) and E.get('logo'), [E.get('sw'), E.get('vw'), E.get('logo')])
            if w == 390:
                t = E.get('text', '')
                ok('it reads: on the list, for Jo\'s Bowlo, an email when there is news (INBOX 1012 item 5: never "once a month"), nobody will ring, ABN, unsubscribe',
                   "You're on the list" in t and "Jo's Bowlo" in t and 'When we have news worth sharing' in t and 'Once a month' not in t and 'nobody will ring you' in t and 'venueplay, ABN 35 679 383 049' in t and 'Unsubscribe' in t, t[:800])
                links = E.get('links') or []
                ok('every link in it is on venueplay.com.au (no .dev), and one is the unsubscribe page', links and all(re.match(r'^https://(www\.)?venueplay\.com\.au/', l) for l in links)
                   and any('/unsubscribe?e=jo%40thebowlo.com.au' in l for l in links), links)
            S.B.call('Page.captureScreenshot', {'format': 'png'}, session=esid)
            if A.shots:
                os.makedirs(A.shots, exist_ok=True)
                r = S.B.call('Page.captureScreenshot', {'format': 'png', 'captureBeyondViewport': True}, session=esid)
                open(os.path.join(A.shots, 'vp-subscribers-31oct-' + name + '.png'), 'wb').write(base64.b64decode(r['data']))
            S.close_tab(etid)

    print('\n6. BEFORE MIGRATION 134')
    S.W.missing('vp_subscribers', True)
    tid, sid = S.open('/index.html', 390, 844, mobile=True)
    wait_vps(S, sid)
    fill_and_send(S, sid, 'early@pub.com.au', 'Early Pub')
    st = settle(S, sid)
    ok('the form says email hello@ and we will add you by hand, with a mailto link, and stays on screen',
       'hello@venueplay.com.au' in st.get('err', '') and 'by hand' in st.get('err', '') and st.get('errLink', '').startswith('mailto:hello@venueplay.com.au') and st.get('formShown') and not st.get('done'), st)
    S.js(sid, 'document.querySelector("form[data-vps]").scrollIntoView({block:"center",behavior:"instant"});true')
    shot(S, sid, 'home-not-ready-phone')
    S.close_tab(tid)
    S.W.missing('vp_subscribers', False)

    print('\n7. HQ > SUBSCRIBERS')
    S.W.seed('vp_platform_admins', [{'auth_user_id': UID, 'role': 'owner', 'label': 'Dean'}])
    tid, sid = S.B.open_tab('about:blank')
    S.B.call('Page.enable', {}, session=sid)
    S.B.call('Emulation.setDeviceMetricsOverride', {'width': 1280, 'height': 1000, 'deviceScaleFactor': 1, 'mobile': False}, session=sid)
    S.B.call('Page.navigate', {'url': S.base + '/app/hq.html?as=admin'}, session=sid)
    tab = S.until(sid, '(function(){var b=document.getElementById("vpsTab");return !!b && !b.hidden;})()', 25)
    ok('the Subscribers tab shows for an owner admin', tab is True, tab)
    S.js(sid, 'document.getElementById("vpsTab").click();true')
    S.until(sid, '!!document.getElementById("vpsRows")', 15)
    time.sleep(0.4)
    H = j(S.js(sid, 'JSON.stringify({rows:[].map.call(document.querySelectorAll("#vpsRows tr"),function(r){return r.getAttribute("data-vps-row")+"|"+((r.querySelector("[data-vps-state]")||{}).getAttribute?r.querySelector("[data-vps-state]").getAttribute("data-vps-state"):"")+"|"+r.querySelector("[data-vps-match]").innerText.replace(/\\s+/g," ");}),'
                     'active:(document.getElementById("vpsActive")||{}).textContent,resub:(document.getElementById("vpsResub")||{}).textContent,'
                     'dates:((document.querySelector(\'#vpsRows tr[data-vps-row="stopped@thepub.com.au"] [data-vps-dates]\')||{}).innerText||""),'
                     'week:(document.querySelector(".vpsweeks tbody tr")||{}).innerText,shown:!document.getElementById("paneSubscribers").classList.contains("hidden"),'
                     'text:document.getElementById("paneSubscribers").innerText,errs:window.__errs||[]})'))
    rows = H.get('rows') or []
    ok('the pane is open and lists every sign-up kept (4: not the bot, not the one before migration 134)', H.get('shown') and len(rows) == 4, rows)
    ok('the address that came back shows as re-subscribed, with when it unsubscribed and when it signed up again',
       any(r.startswith('stopped@thepub.com.au|resubscribed|') for r in rows) and re.search(r'^Unsubscribed \w{3} \d+ \w{3}, .+, signed up again \w{3} \d+ \w{3}, ', H.get('dates') or ''), [rows, H.get('dates')])
    ok('counts: 4 on the list (1 re-subscribed), and this week counted by page', H.get('active') == '4' and H.get('resub') == '1' and re.search(r'\b4\b', H.get('week') or ''), [H.get('active'), H.get('resub'), H.get('week')])
    ok('it says plainly they are not cold leads and never go into Instantly', 'Not cold leads' in (H.get('text') or '') and 'Instantly' in (H.get('text') or ''))
    ok('no script error in HQ', not H.get('errs'), H.get('errs'))
    where = S.js(sid, '(document.querySelector(\'#vpsRows tr[data-vps-row="kim@kirrabeachhotel.com.au"] [data-vps-where]\')||{}).innerText||""')
    ok('HQ shows each sign-up\'s postcode and state (what an offer by state goes on)', isinstance(where, str) and re.search(r'4217\s+QLD', where), where)
    S.js(sid, 'document.getElementById("vpsExport").click();true')
    csv = S.until(sid, '(window.VPSubscribers && VPSubscribers._t.S.lastCsv) || ""', 10)
    lines = (csv or '').strip().split('\n') if isinstance(csv, str) else []
    ok('Export CSV hands over a header and the 4 rows, audited', len(lines) == 5 and lines[0].startswith('Email,Venue (as typed),Postcode,Venue state,State')
       and any(a.get('action') == 'subscribers_exported' for a in (S.W.table('vp_admin_audit') or [])), lines[:2])
    shot(S, sid, 'hq-desktop', full=True)
    S.close_tab(tid)
    tid, sid = S.B.open_tab('about:blank')
    S.B.call('Page.enable', {}, session=sid)
    S.B.call('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 844, 'deviceScaleFactor': 2, 'mobile': True}, session=sid)
    S.B.call('Page.navigate', {'url': S.base + '/app/hq.html?as=admin'}, session=sid)
    S.until(sid, '(function(){var b=document.getElementById("vpsTab");return !!b && !b.hidden;})()', 25)
    S.js(sid, 'document.getElementById("vpsTab").click();true')
    S.until(sid, '!!document.getElementById("vpsRows")', 15)
    time.sleep(0.4)
    P = j(S.js(sid, 'JSON.stringify({vw:innerWidth,sw:document.documentElement.scrollWidth})'))
    ok('HQ > Subscribers at phone width: nothing scrolls the page sideways (the table scrolls in its own box)', P.get('sw', 9999) <= P.get('vw', 0), P)
    S.js(sid, 'document.getElementById("paneSubscribers").scrollIntoView({block:"start",behavior:"instant"});true')
    shot(S, sid, 'hq-phone')
    S.close_tab(tid)

    print('\n8. HQ > SUBSCRIBERS: THE MONTHLY EMAIL CARD, AT PHONE AND DESKTOP WIDTH')
    # A fixed day for the Worker (Wed 25 Nov 2026, 12:00 Brisbane), so "this month" is 2026-11 whatever day this runs.
    S.W._send({'ask': 'now', 'ms': calendar.timegm((2026, 11, 25, 2, 0, 0)) * 1000})
    MON, OLD = '2026-11', '2026-11-24T00:00:00.000Z'
    DRAFT = {'id': 'me1', 'month': MON, 'subject': 'What is new at venueplay this month', 'status': 'draft', 'saved_by': 'Dean', 'saved_at': OLD, 'sent_count': 0,
             'body': 'Hi there,\n\nMusical bingo now has a Christmas list, and trivia has a new summer pack for the long weekends.\nTry it this week.\n\nSee you soon'}
    SENDING = dict(DRAFT, status='sending', approved_by='Dean', approved_at=OLD, sent_count=1)
    CLAIMS = [{'id': 'c1', 'month': MON, 'email': 'ok1@pub.com.au', 'accepted': True, 'created_at': OLD, 'sent_at': OLD},
              {'id': 'c2', 'month': MON, 'email': 'no1@pub.com.au', 'accepted': False, 'created_at': OLD, 'sent_at': OLD},
              {'id': 'c3', 'month': MON, 'email': 'maybe1@pub.com.au', 'accepted': None, 'created_at': OLD},
              {'id': 'c4', 'month': MON, 'email': 'maybe.two@the-long-name-hotel-and-bowls-club.com.au', 'accepted': None, 'created_at': OLD}]
    # The four claimed are on the list too (review 28 Dec delta, NIT 3): "Goes to N people (M not sent yet)" adds up.
    S.W.seed('vp_subscribers', [dict(x) for x in subs(S)] + [
        {'id': 'me-s%d' % i, 'email': c['email'], 'venue_name': 'The Pub', 'status': 'active', 'source': 'home', 'consent_at': OLD, 'created_at': OLD,
         'consent_version': 'vps-1', 'consent_text': CONSENT} for i, c in enumerate(CLAIMS)])
    CARD = r'''(function(){ var c=document.getElementById("vpmeCard"); if(!c) return JSON.stringify({card:false,errs:window.__errs||[]});
      function R(el){var r=el.getBoundingClientRect();return {l:r.left,r:r.right,t:r.top,b:r.bottom,w:r.width,h:r.height};}
      var cr=R(c), bs=[].filter.call(c.querySelectorAll("button"),function(b){return b.getClientRects().length>0;}).map(function(b){var x=R(b);x.id=b.id;return x;});
      var over=[];for(var i=0;i<bs.length;i++)for(var k=i+1;k<bs.length;k++){var a=bs[i],b=bs[k];if(a.l<b.r-0.5&&b.l<a.r-0.5&&a.t<b.b-0.5&&b.t<a.b-0.5)over.push([a.id,b.id]);}
      var wide=[].filter.call(c.querySelectorAll("*"),function(e){var r=e.getBoundingClientRect();return r.width>0&&(r.right>cr.r+0.5||r.left<cr.l-0.5);}).map(function(e){return e.id||e.tagName;});
      var ta=document.getElementById("vpmeText"), su=document.getElementById("vpmeSubject"), fr=document.getElementById("vpmeFrame");
      return JSON.stringify({card:true,vw:innerWidth,sw:document.documentElement.scrollWidth,c:cr,btns:bs,over:over,wide:wide.slice(0,6),ta:ta?R(ta):null,su:su?R(su):null,fr:fr?R(fr):null,
        state:document.getElementById("vpmeState")?document.getElementById("vpmeState").getAttribute("data-vpme-state"):"",text:c.innerText,errs:window.__errs||[]});})()'''

    def hq_card(w, h, mob):
        tid, sid = S.B.open_tab('about:blank')
        S.B.call('Page.enable', {}, session=sid)
        S.B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 2 if mob else 1, 'mobile': mob}, session=sid)
        S.B.call('Page.navigate', {'url': S.base + '/app/hq.html?as=admin'}, session=sid)
        S.until(sid, '(function(){var b=document.getElementById("vpsTab");return !!b && !b.hidden;})()', 25)
        S.js(sid, 'document.getElementById("vpsTab").click();true')
        S.until(sid, '!!document.getElementById("vpmeCard") && !!document.getElementById("vpsRows")', 15)
        time.sleep(0.4)
        return tid, sid

    # THE STICKY BAR NEVER COVERS THE TOP OF A SHOT (review 28 Dec round 3, NIT 1): after scrolling the box to the top, the
    # page goes back by the height of whatever stays stuck at the top, plus a gap, and the box's first line must then be the
    # thing painted there (elementFromPoint), not the bar.
    UNDER_BAR = r'''(function(id){var el=document.getElementById(id);el.scrollIntoView({block:"start",behavior:"instant"});
      var bar=0;[].forEach.call(document.querySelectorAll("body *"),function(e){var p=getComputedStyle(e).position;if(p!=="sticky"&&p!=="fixed")return;
        var r=e.getBoundingClientRect();if(r.top<=1&&r.bottom>0&&r.width>innerWidth/2)bar=Math.max(bar,r.bottom);});
      if(bar)window.scrollBy(0,-(bar+12));var r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.left+Math.min(40,r.width/2),r.top+6);
      return JSON.stringify({bar:bar,top:r.top,seen:!!hit&&(el===hit||el.contains(hit))});})(%s)'''

    def look(sid, tag, words, want, never, name, top='vpmeCard'):
        U = j(S.js(sid, UNDER_BAR % json.dumps(top)))
        time.sleep(0.3)
        if top != 'vpmeCard':
            ok('%s: the first line of #%s is in the shot, below the sticky bar, not under it' % (tag, top), U.get('seen') is True and U.get('top', -1) >= U.get('bar', 0), U)
        C = j(S.js(sid, CARD))
        text, btns = C.get('text') or '', C.get('btns') or []
        ids = [b.get('id') for b in btns]
        ok('%s: the card says %s' % (tag, ', '.join('"%s"' % x for x in words)), C.get('card') and all(x in text for x in words), text[:500])
        cb = C.get('c') or {}
        ok('%s: inside the page, nothing in the card past its edge, and nothing scrolls sideways' % tag,
           cb and cb['l'] >= 0 and cb['r'] <= C['vw'] + 0.5 and C['sw'] <= C['vw'] and not C.get('wide'), [cb, C.get('vw'), C.get('sw'), C.get('wide')])
        ok('%s: the buttons are %s (and never %s), every one at least 44 px tall, none overlapping' % (tag, '/'.join(want), '/'.join(never) or 'nothing else'),
           all(x in ids for x in want) and not [x for x in never if x in ids] and btns and all(b['h'] >= 44 - 0.5 and b['r'] <= cb['r'] + 0.5 for b in btns) and not C.get('over'),
           [[b.get('id'), round(b['h'], 1)] for b in btns] + [C.get('over')])
        ta, su = C.get('ta') or {}, C.get('su') or {}
        ok('%s: the subject box and the textarea fit inside the card, the textarea a usable size' % tag,
           ta and su and ta['l'] >= cb['l'] and ta['r'] <= cb['r'] + 0.5 and su['r'] <= cb['r'] + 0.5 and ta['w'] >= cb['w'] * 0.7 and ta['h'] >= 120, [cb, su, ta])
        ok('%s: no script error' % tag, not C.get('errs'), C.get('errs'))
        shot(S, sid, 'monthly-card-' + name)
        return C

    STATES = (('switched off, nothing written', {'MONTHLY_EMAIL': ''}, [], [], ['Not written yet', 'Switched off', 'MONTHLY_EMAIL'], ['vpmeSave', 'vpmePreview'], ['vpmeSend', 'vpmeTest', 'vpmeRetry', 'vpmeMaybe'], 'off'),
              ('a draft, switched on', {'MONTHLY_EMAIL': '1'}, [DRAFT], [], ['Draft saved', 'Goes to'], ['vpmeSave', 'vpmePreview', 'vpmeTest', 'vpmeSend'], ['vpmeRetry', 'vpmeMaybe'], 'draft'),
              ('sending, one refused, two maybe sent', {'MONTHLY_EMAIL': '1'}, [SENDING], CLAIMS, ['Sending', '1 did not go', "2 maybe sent: check Resend's log for these before the month ends"],
               ['vpmePreview', 'vpmeRetry', 'vpmeMaybe', 'vpmeSend'], ['vpmeSave'], 'sending'))
    for w, h, mob in ((390, 844, True), (1280, 1000, False)):
        wn = 'phone' if mob else 'desktop'
        for label, env, drafts, claims, words, want, never, name in STATES:
            S.W.env(**env)
            S.W.seed('vp_monthly_emails', [dict(x) for x in drafts])
            S.W.seed('vp_monthly_email_sends', [dict(x) for x in claims])
            tid, sid = hq_card(w, h, mob)
            C0 = look(sid, '%s at %d px' % (label, w), words, want, never, '%s-%s' % (name, wn))
            if name == 'sending':
                cnt = j(S.js(sid, 'JSON.stringify({n:(document.getElementById("vpmeCount")||{getAttribute:function(){return "";}}).getAttribute("data-vpme-count"),t:(document.getElementById("vpmeCount")||{}).textContent||""})'))
                m = re.search(r'Goes to (\d+) people \((\d+) not sent yet\)\.', cnt.get('t') or '')
                ok('sending at %d px: the four claimed are people on the list, so the counts add up (people less not sent yet is 4), and the count ends its sentence' % w,
                   m and int(m.group(1)) - int(m.group(2)) == len(CLAIMS) and str(m.group(1)) == str(cnt.get('n')) and 'Carry on sending (%s left)' % m.group(2) in (C0.get('text') or ''), [cnt, (C0.get('text') or '')[:400]])
            if name == 'sending':
                SENT0 = len(S.W.sent())   # the phone pass sends one again (below): only what this width sends counts here
                S.js(sid, 'document.getElementById("vpmeMaybe").click();true')
                S.until(sid, '!!document.getElementById("vpmeMaybeList")', 10)
                look(sid, 'the maybe sent list opened at %d px' % w, ['maybe1@pub.com.au', 'maybe.two@the-long-name-hotel-and-bowls-club.com.au', "Resend's log", 'gets it twice'],
                     ['vpmeMaybeSent', 'vpmeMaybeAgain', 'vpmeRetry', 'vpmeSend'], ['vpmeMaybe'], 'maybe-list-%s' % wn, top='vpmeMaybeBox')
                ok('the maybe sent list at %d px: nothing was changed or sent by showing it' % w,
                   [x.get('accepted') for x in sorted(S.W.table('vp_monthly_email_sends') or [], key=lambda x: x.get('id'))] == [True, False, None, None]
                   and not [x for x in S.W.sent()[SENT0:] if 'maybe' in str(x.get('to'))], S.W.table('vp_monthly_email_sends'))
                # A MIXED LIST (review 28 Dec delta, SHOULD B): a tick for each address, all ticked; untick one, and only the
                # ticked one is settled.
                T = j(S.js(sid, '(function(){var c=document.getElementById("vpmeCard").getBoundingClientRect();return JSON.stringify([].map.call(document.querySelectorAll("#vpmeMaybeList li"),function(li){'
                                'var l=li.querySelector("label"),x=li.querySelector("input.vpmeTick"),r=l.getBoundingClientRect(),b=x.getBoundingClientRect();'
                                'return {e:x.getAttribute("data-vpme-email"),on:x.checked,h:r.height,l:r.left,r:r.right,bl:b.left,br:b.right,cl:c.left,cr:c.right};}));})()'))
                T = T if isinstance(T, list) else []
                ok('the maybe sent list at %d px: a tick for each address, all ticked to start, each row at least 44 px tall and inside the card' % w,
                   [t.get('e') for t in T] == ['maybe.two@the-long-name-hotel-and-bowls-club.com.au', 'maybe1@pub.com.au'] and all(t['on'] for t in T)
                   and all(t['h'] >= 44 - 0.5 and t['l'] >= t['cl'] - 0.5 and t['r'] <= t['cr'] + 0.5 and t['bl'] >= t['cl'] for t in T), T)
                S.js(sid, 'window.vpAsk=function(){return Promise.resolve(true);};document.querySelector(\'input.vpmeTick[data-vpme-email="maybe.two@the-long-name-hotel-and-bowls-club.com.au"]\').click();true')
                one = S.until(sid, '(document.getElementById("vpmeMaybeSent")||{}).textContent||""', 5)
                again = S.js(sid, '(document.getElementById("vpmeMaybeAgain")||{}).textContent||""')
                S.js(sid, 'document.getElementById("vpmeMaybeSent").click();true')
                S.until(sid, '/^(Marked as sent\\.|1 marked as sent\\.)$/.test((document.getElementById("vpmeMsg")||{}).textContent||"") && /^1 maybe sent/.test((document.getElementById("vpmeUnknown")||{}).textContent||"")', 10)
                after = S.js(sid, '(document.getElementById("vpmeCard")||{}).innerText||""')
                cl = dict((x.get('email'), x.get('accepted')) for x in (S.W.table('vp_monthly_email_sends') or []))
                ok('unticking one at %d px: the buttons say 1, and "mark these 1 as sent" marks only the ticked one, sends nothing, and the card shows 1 maybe sent' % w,
                   one == 'I checked: mark these 1 as sent' and again == 'I checked: send these 1 again' and cl.get('maybe1@pub.com.au') is True
                   and cl.get('maybe.two@the-long-name-hotel-and-bowls-club.com.au') is None and not [x for x in S.W.sent()[SENT0:] if 'maybe' in str(x.get('to'))]
                   and isinstance(after, str) and '1 maybe sent' in after, [one, again, cl, (after or '')[:300] if isinstance(after, str) else after])
            if name == 'sending':
                # "SEND THESE N AGAIN" POSTS ONLY THE TICKED ONES (review 28 Dec round 3, SHOULD 4): the two maybe sent again,
                # one unticked, "send these 1 again" pressed: the request body names only the ticked address, and only that
                # one is sent. The page's own fetch is watched, so a handler posting every address is caught at the source.
                S.W.seed('vp_monthly_emails', [dict(SENDING)])
                S.W.seed('vp_monthly_email_sends', [dict(x) for x in CLAIMS])
                S.close_tab(tid)
                tid, sid = hq_card(w, h, mob)
                S.js(sid, 'window.__mePosts=[];(function(f){window.fetch=function(u,o){try{if(/monthly-email/.test(String(u))&&o&&o.body)window.__mePosts.push(JSON.parse(o.body));}catch(e){}return f.apply(this,arguments);};})(window.fetch);'
                          'window.vpAsk=function(){return Promise.resolve(true);};document.getElementById("vpmeMaybe").click();true')
                S.until(sid, '!!document.querySelector(\'input.vpmeTick[data-vpme-email="maybe.two@the-long-name-hotel-and-bowls-club.com.au"]\')', 10)
                S.js(sid, 'document.querySelector(\'input.vpmeTick[data-vpme-email="maybe.two@the-long-name-hotel-and-bowls-club.com.au"]\').click();true')
                again1 = S.until(sid, '(document.getElementById("vpmeMaybeAgain")||{}).textContent||""', 5)
                n0 = len(S.W.sent())
                S.js(sid, 'document.getElementById("vpmeMaybeAgain").click();true')
                S.until(sid, '/Sent again to 1\\./.test((document.getElementById("vpmeMsg")||{}).textContent||"")', 15)
                posts = S.js(sid, 'JSON.stringify(window.__mePosts.filter(function(b){return b.action==="maybe_again";}))')
                posts = json.loads(posts) if isinstance(posts, str) else []
                got = [str((x.get('to') or [''])[0] if isinstance(x.get('to'), list) else x.get('to')) for x in S.W.sent()[n0:]]
                cl = dict((x.get('email'), x.get('accepted')) for x in (S.W.table('vp_monthly_email_sends') or []))
                msg = S.js(sid, '(document.getElementById("vpmeMsg")||{}).textContent||""')
                ok('unticking one at %d px: "send these 1 again" posts ONLY the ticked address (one maybe_again press), only it is sent, and the unticked one stays maybe sent' % w,
                   again1 == 'I checked: send these 1 again' and len(posts) == 1 and posts[0].get('emails') == ['maybe1@pub.com.au'] and posts[0].get('confirm') is True
                   and got == ['maybe1@pub.com.au'] and cl.get('maybe.two@the-long-name-hotel-and-bowls-club.com.au') is None and cl.get('maybe1@pub.com.au') is True,
                   [again1, posts, got, cl, msg])
            if name == 'draft':
                # The preview the Worker builds names the logo on venueplay.com.au, which a test browser must never reach: the
                # same preview is asked for here (as the Preview button asks it), its logo pointed at this checkout, and the
                # card redrawn with it.
                PREVIEW = S.js(sid, ('(async function(){var s=(await VP.getClient().auth.getSession()).data.session;'
                                     'var r=await fetch("/__api/admin/monthly-email",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+s.access_token},'
                                     'body:JSON.stringify({action:"preview"})});var b=await r.json().catch(function(){return {};});return b.html||"";})()'), wait=True)
                LOCAL = (PREVIEW if isinstance(PREVIEW, str) else '').replace('https://venueplay.com.au/logos/', S.base + '/logos/')
                S.js(sid, 'window.VPSubscribers._t.S.mePreview=%s;window.VPSubscribers.load();true' % json.dumps(LOCAL))
                S.until(sid, '!!document.getElementById("vpmeFrame") && (window.VPSubscribers._t.S.mePreview||"").length > 500', 15)
                time.sleep(0.8)
                C = j(S.js(sid, CARD))
                fr, cb = C.get('fr') or {}, C.get('c') or {}
                ok('the Preview at %d px: the email shows in its frame inside the card, and nothing scrolls sideways' % w,
                   fr and fr['l'] >= cb['l'] and fr['r'] <= cb['r'] + 0.5 and fr['h'] >= 300 and C['sw'] <= C['vw'] and not C.get('wide'), [fr, cb, C.get('sw'), C.get('wide')])
                # THE PREVIEW'S OWN WORDS (review 28 Dec delta, SHOULD C): sandbox="" keeps the frame's document out of reach, so
                # the same srcdoc is laid out in a plain copy at the frame's inner width and measured there.
                M = j(S.js(sid, ('(async function(){var f=document.getElementById("vpmeFrame"),wd=f.clientWidth,c=document.createElement("iframe");'
                                 'c.style.cssText="position:fixed;left:0;top:0;border:0;visibility:hidden;height:600px;width:"+wd+"px";document.body.appendChild(c);'
                                 'await new Promise(function(r){c.onload=r;c.srcdoc=window.VPSubscribers._t.S.mePreview;});'
                                 'var d=c.contentDocument;await new Promise(function(r){var n=0;(function w(){if(n++>40||[].every.call(d.images,function(i){return i.complete;}))r();else setTimeout(w,100);})();});'
                                 'var o={fw:wd,sw:d.documentElement.scrollWidth,text:d.body.innerText,imgs:d.images.length,logo:[].every.call(d.images,function(i){return i.naturalWidth>0;}),'
                                 'feet:[].map.call(d.querySelectorAll(\'[data-vp-foot="line"],[data-vp-foot="why"]\'),function(x){var r=x.getBoundingClientRect();return {l:r.left,r:r.right};}),'
                                 'wide:[].filter.call(d.body.querySelectorAll("*"),function(e){var r=e.getBoundingClientRect();return r.width>0&&(r.right>wd+0.5||r.left<-0.5);}).length};'
                                 'c.remove();return JSON.stringify(o);})()'), wait=True))
                mt = M.get('text') or ''
                ok('the Preview at %d px, measured in a plain copy at the frame\'s width (%s px): nothing wider than the frame, every foot line inside, the logo loads, the words and the ABN there' % (w, M.get('fw')),
                   M.get('fw') and M.get('sw', 9999) <= M['fw'] and not M.get('wide') and M.get('feet') and all(f['l'] >= -0.5 and f['r'] <= M['fw'] + 0.5 for f in M['feet'])
                   and M.get('imgs') and M.get('logo') and 'Musical bingo now has a Christmas list' in mt and 'See you soon' in mt and 'venueplay, ABN 35 679 383 049' in mt and 'Unsubscribe' in mt,
                   dict((k, v) for k, v in M.items() if k != 'text'))
                if mob:
                    # A sandbox="" frame paints only its top left in a screenshot at device scale 2, so the picture is taken at 1.
                    S.B.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 1, 'mobile': True}, session=sid)
                    time.sleep(0.6)
                S.js(sid, 'document.getElementById("vpmeFrame").scrollIntoView({block:"start",behavior:"instant"});true')
                time.sleep(0.4)
                shot(S, sid, 'monthly-preview-%s' % wn)
            S.close_tab(tid)
    # THE EMAIL ITSELF IN A 320 px MAIL-LIKE FRAME (the narrowest phone a mail app shows it on).
    html = (PREVIEW if isinstance(PREVIEW, str) else '').replace('https://venueplay.com.au/logos/', S.base + '/logos/')
    etid, esid = S.B.open_tab('about:blank')
    S.B.call('Page.enable', {}, session=esid)
    S.B.call('Emulation.setDeviceMetricsOverride', {'width': 320, 'height': 900, 'deviceScaleFactor': 2, 'mobile': True}, session=esid)
    S.B.call('Page.navigate', {'url': S.base + '/robots.txt'}, session=esid)
    S.until(esid, 'document.readyState==="complete"', 10)
    S.js(esid, 'document.open();document.write(%s);document.close();true' % json.dumps(html))
    S.until(esid, '[].every.call(document.images,function(i){return i.complete;}) && document.images.length>0', 10)
    time.sleep(0.4)
    E = j(S.js(esid, 'JSON.stringify({vw:innerWidth,sw:document.documentElement.scrollWidth,text:document.body.innerText,logo:[].every.call(document.images,function(i){return i.naturalWidth>0;}),'
                     'feet:[].map.call(document.querySelectorAll(\'[data-vp-foot="line"],[data-vp-foot="why"]\'),function(x){var r=x.getBoundingClientRect();return {l:r.left,r:r.right,t:(x.textContent||"").slice(0,50)};})})'))
    t, feet = E.get('text', ''), E.get('feet') or []
    ok('the monthly email in a 320 px mail-like frame: nothing scrolls sideways, the logo shows (and nothing in it loads from venueplay.com.au)',
       not re.search(r'(src|srcset)="https://(www\.)?venueplay\.com\.au', html) and html and E.get('sw', 9999) <= E.get('vw', 0) == 320 and E.get('logo'), [E.get('sw'), E.get('vw'), E.get('logo')])
    ok('at 320 px every foot line wraps inside the frame (none runs off it), and the ABN, the site and hello@ lines are there',
       feet and all(f['l'] >= 0 and f['r'] <= 320 + 0.5 for f in feet) and 'venueplay, ABN 35 679 383 049' in t and 'Questions? Reply to this email' in t and 'or write to hello@venueplay.com.au' in t
       and 'Unsubscribe' in t, feet)
    ok('it reads: the words as written, signed for an address the HQ login owns, no long dash, no Gflam',
       'Musical bingo now has a Christmas list' in t and 'See you soon' in t and '\u2014' not in t and 'gflam' not in t.lower(), t[:600])
    shot(S, esid, 'monthly-email-320', full=True)
    S.close_tab(etid)
    S.W._send({'ask': 'now', 'ms': None})
    S.W.env(MONTHLY_EMAIL='')
finally:
    S.close()

total = PASS[0] + FAIL[0]
print('')
EXPECTED = 122 + 59   # round 3: +4 (the maybe box look and the send again post, at 2 widths each); the ledger says 181
if total != EXPECTED:
    print('EXPECTED %d checks and ran %d.' % (EXPECTED, total))
    sys.exit(1)
print(('ALL %d CHECKS PASSED' % total) if not FAIL[0] else ('%d of %d checks passed' % (PASS[0], total)))
sys.exit(1 if FAIL[0] else 0)
