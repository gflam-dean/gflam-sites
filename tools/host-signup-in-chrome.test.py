#!/usr/bin/env python3
"""THE HOST SIGN-UP PAGE AGAINST THE REAL WORKER, IN A REAL BROWSER (2 Dec 2026, builds/HOST-PROOF-SIGNUP-1DEC.md;
HOST-PROOF-A-1DEC.md GAP-2: "the sign-up page has never met the real Worker").

Until now the page (venueplay/host-signup.html + app/vp-host-signup.js) was run against a FAKE Worker
(tools/test-host-signup-page.js), the Worker routes (/host-signup/begin, /resend, /verify) with no page
(tools/test-host-signup-worker.js), and the layout with fetch faked (host-signup-fits-phone-in-chrome). A drift between
the page and vhsBegin / vhsVerify would pass all three. This opens the REAL page from this checkout in Chrome on a phone
(390x844), with the REAL billing Worker in jsc behind it (tools/browser-rig/admin_site.py; only the network, the
database, Auth, Stripe, Resend, the SMS hook and Cloudflare are fakes). HOST_SIGNUP and VPH_HOST_PLAN are set on that
rig Worker only. Cloudflare Turnstile: the page's widget script is replaced in the page by a stand-in (render, getResponse,
reset), and the Worker's siteverify is answered by the rig (billing-stdio.js {ask:'hostsignup'}): 'rig-human' passes,
anything else is refused.

  1. OFF: HOST_SIGNUP unset, then HOST_SIGNUP on with the host plan unset: the page shows the Worker's own words
     "Host sign-up is not switched on just yet. Email hello@venueplay.com.au and we'll set you up." and never
     reaches the code step; nothing is texted and Cloudflare is not asked
  2. ON, a new mobile: the widget is drawn from /help/config's site key; a bot refusal sends no text; a double tap on
     "Text me my code" sends ONE begin and ONE code; a wrong code; Send it again (a new code); the new code, filled the
     way a phone's autofill does, makes the host account: the done screen, its sign-in button, the vp_host_accounts row
     (Setting up), a NEW phone login with no email on it, the trail; the welcome email (one) and the welcome text
     (word for word, tried at Mobile Message then ClickSend)
  3. The long-name limit as it is TODAY (yes-list 3.6 is still open): the boxes take 120 letters, the Worker keeps 80
  4. A known mobile (the owner's own login, with an email): the login is REUSED, the host account is made on it, the page
     signs in on the spot (its own email kept), and that login's host page (/app/host-plan.html) says Setting up
  ONE CODE, THEN IN (Dean, 12 Dec 2026): in 2, 3, 4 and 5 the page signs in straight after the code (the Worker's one-use
     magic-link hash, verifyOtp) and opens the host page; 2's new login gets a never-mailed placeholder address, never the typed email.
  6b. Dean's case: a venue manager's login with NO email: host account made, nothing put on the login, not signed in here;
     the text-code sign-in button, and after it the console goes straight to the host page (vpAfterSignIn)
  5. The same mobile again: "You already have a host account. Sign in with your mobile.", no second row, no welcome
  6. Held: the host row cannot be written: the page shows "Thanks, we'll get you set up, usually within a business day.",
     HQ gets one ticket (and its staff alert email to sales@), no host row, no welcome to the host
  7. Nothing else: no Stripe call at all, and EXACT totals for the run: codes through the SMS hook, provider texts (both
     addresses), emails, Cloudflare checks
  8. Controls: one hook text (+1), one vpaSendSms text (+2, both addresses), one email (+1), one Stripe write (POST)
     are each seen, so the totals above are not blind

Claim 14 (/hosts links to the sign-up): NOT checked here. tools/test-host-signup-page.js already pins "linked from
nowhere yet"; hosts.html still has the mailto buttons. Takes /tmp/vp-heavy.lock first.

    python3 tools/host-signup-in-chrome.test.py
"""
import json, os, sys, time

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


import gatelib  # noqa: E402
if not gatelib.hold_lock_or_refuse('host-signup-in-chrome.test.py', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
    print('\n0 of 1 checks passed'); sys.exit(1)
import admin_site  # noqa: E402

OFF_WORDS = "Host sign-up is not switched on just yet. Email hello@venueplay.com.au and we'll set you up."
BOT_WORDS = 'Please let the check finish (the box above the button), then press the button again.'
WRONG_WORDS = 'That code is not right. Check the text and try again.'
RESENT_WORDS = 'We’ve sent a new code. It can take a minute to arrive.'
MADE_WORDS = 'One more step: sign in with your mobile to open your host page. We’ll text you a code.'   # the sign-in fallback (12 Dec 2026)
ALREADY_WORDS = 'You already have a host account. Sign in with your mobile.'
HELD_WORDS = "Thanks, we'll get you set up, usually within a business day."
SETUP_WORDS = "Your host plan is still being set up. We'll be in touch."
WELCOME_TEXT = ("Thanks for signing up as a venueplay host for Rock Trivia. Sign in any time at venueplay.com.au/app with your mobile. "
                "Next, add the venues you host at on your host page. We've emailed you too, check your junk folder. "
                "Need help? Call 07 5228 3667.")   # Dean 12 Dec 2026: the host adds its own venues; INBOX 1012 item 4: the help line last
HOST_PAGE = '/app/host-plan.html'
MM_URL, CS_URL = 'https://api.mobilemessage.com.au/', 'https://rest.clicksend.com/'

S = admin_site.Site()
UID = S.W.info['uid']
OWNER_PHONE = '61491570157'   # the rig owner's own login (a made-up 0491 570 number, never a real person's)
SENDERS = dict(SEND_SMS_HOOK_URL='https://sms-hook.rig/', SEND_SMS_HOOK_SECRET='dGVzdC1zZWNyZXQtb25seQ==',
               MOBILEMESSAGE_USERNAME='rig-mm-user', MOBILEMESSAGE_PASSWORD='rig-mm-pass',
               CLICKSEND_USERNAME='rig-cs-user', CLICKSEND_API_KEY='rig-cs-key',
               TURNSTILE_SECRET='rig-ts-secret', TURNSTILE_SITEKEY='rig-site-key')
S.W.env(**SENDERS)
S.W._send({'ask': 'hostsignup', 'on': True})
for t in ('vp_host_accounts', 'vp_host_events', 'vp_help_limits', 'vp_help_tickets', 'vp_host_venues', 'vp_host_brands', 'vp_host_bills'):
    S.W.seed(t, [])
S.W.seed('auth', [{'id': UID, 'phone': OWNER_PHONE, 'email': 'owner@test.local'}])


def hook():
    """Every code text the Worker sent through the SMS hook."""
    return S.W._send({'ask': 'texts'})['body']


def prov():
    """Every text the Worker tried at an SMS provider (Mobile Message, ClickSend, any sms host)."""
    return S.W._send({'ask': 'sms'})['body']


def emails():
    return S.W.sent()


def ts_calls():
    return S.W._send({'ask': 'hostsignup'})['body']['ts']


def n_calls(path):
    return len([1 for p, _b in S.W.calls if p == path])


def flags(signup, plan):
    S.W.env(HOST_SIGNUP=signup, VPH_HOST_PLAN=plan)


# Cloudflare's widget, stood in INSIDE the page: the page asks /help/config for the site key and adds Cloudflare's script;
# that script is never fetched, the stand-in takes its place and calls the page's onload, as the real one does.
PRE = r'''(function(){ if (window.__ts) return; window.__tsToken = "rig-human"; window.__ts = { loads: 0, renders: [], resets: 0, gets: 0 };
  var ap = Node.prototype.appendChild;
  Node.prototype.appendChild = function (el) {
    if (el && el.tagName === "SCRIPT" && /^https:\/\/challenges\.cloudflare\.com\//.test(el.src || "")) {
      window.__ts.loads++;
      window.turnstile = { render: function (box, o) { window.__ts.renders.push({ sitekey: o.sitekey, action: o.action }); return "rig-w1"; },
        getResponse: function () { window.__ts.gets++; return window.__tsToken; }, reset: function () { window.__ts.resets++; } };
      setTimeout(function () { if (el.onload) el.onload(); }, 0);
      return el;
    }
    return ap.call(this, el);
  }; })();'''

STATE = r'''JSON.stringify((function(){ function g(i){ return document.getElementById(i); }
  var vis = ["hForm","hCode","hMade","hHeld"].filter(function(i){ return g(i) && !g(i).hidden; });
  return { step: vis.join(","), err: g("hErr").textContent, cerr: g("hCerr").textContent, end: g("hEnd").textContent,
    head: g("hMadeHead").textContent, made: g("hMadeWords").textContent, open: g("hOpen").getAttribute("href"),
    held: g("hHeldWords").textContent, go: g("hGo").textContent, ts: window.__ts, wide: document.scrollingElement.scrollWidth - innerWidth,
    errs: (window.__errs||[]).length }; })())'''


def page():
    tid, sid = S.open('/host-signup', 390, 844, True, pre=PRE)
    S.until(sid, '!!document.getElementById("hGo") && document.readyState==="complete"', 20)
    return tid, sid


def state(sid):
    return S.json(sid, STATE, {}) or {}


def fill(sid, name, mobile, business, email):
    """The four boxes, and (row 719, 28 Dec 2026) the "I agree to the Terms" box ticked by a click, as a person must before
    "Text me my code" works. The tick itself is driven by touch, mouse and keys in tools/host-terms-tick-in-chrome.test.py."""
    S.js(sid, '(function(){function v(i,x){var e=document.getElementById(i);e.value=x;e.dispatchEvent(new Event("input",{bubbles:true}));}'
              'v("hName",%s);v("hMobile",%s);v("hBusiness",%s);v("hEmail",%s);var t=document.getElementById("hTerms");if(!t.checked)t.click();return true;})()'
         % (json.dumps(name), json.dumps(mobile), json.dumps(business), json.dumps(email)))


def go(sid, taps=1):
    S.js(sid, '(function(){var b=document.getElementById("hGo");for(var i=0;i<%d;i++)b.click();return true;})()' % taps)


def autofill(sid, code):
    """The phone's one-time-code autofill: the whole code lands in the first box."""
    S.js(sid, '(function(){var e=document.getElementById("hc1");e.focus();e.value=%s;e.dispatchEvent(new Event("input",{bubbles:true}));return true;})()' % json.dumps(code))


def type_into(sid, el_id, text):
    """Typed for real (Input.insertText), so the box's own maxlength applies, as on a phone."""
    S.js(sid, 'document.getElementById(%s).focus(); true' % json.dumps(el_id))
    S.B.call('Input.insertText', {'text': text}, session=sid)


def code_for(e164):
    t = [x for x in hook() if (x.get('user') or {}).get('phone') == e164]
    return t[-1]['sms']['otp'] if t else None


def wait_step(sid, step, secs=20):
    return S.until(sid, '(function(){var e=document.getElementById(%s);return !!e && !e.hidden;})()' % json.dumps(step), secs)


IN_OR_DONE = ('location.pathname===%s || (function(g){ return !!g("hMade") && ((!g("hMade").hidden && !g("hOpen").hidden) || !g("hHeld").hidden '
              '|| !!g("hCerr").textContent); })(function(i){ return document.getElementById(i); })' % json.dumps(HOST_PAGE))


def landed(sid):
    """After the code: signed in on the spot and on the host page ({'path': HOST_PAGE, 'shift': ...}), or the page's state."""
    S.until(sid, IN_OR_DONE, 25)
    time.sleep(0.4)
    path = S.js(sid, 'location.pathname')
    if path == HOST_PAGE:
        return {'path': path, 'shift': S.js(sid, 'localStorage.getItem("vpShiftStart")'), 'after': S.js(sid, 'sessionStorage.getItem("vpAfterSignIn")')}
    st = state(sid)
    st['path'] = path
    st['after'] = S.js(sid, 'sessionStorage.getItem("vpAfterSignIn")')
    return st


def signup(sid, mobile_typed, e164, business='Rock Trivia', name='Sam Host', email='Sam@RockTrivia.example'):
    """Four boxes, the code from the text, autofilled. Returns where it ended (landed())."""
    fill(sid, name, mobile_typed, business, email)
    go(sid)
    wait_step(sid, 'hCode')
    autofill(sid, code_for(e164) or '')
    return landed(sid)


try:
    print('\n1. Switched OFF: the page shows the Worker\'s own words and never reaches the code step; nothing sent')
    flags(None, '1')
    tid, sid = page()
    fill(sid, 'Sam Host', '0412 345 678', 'Rock Trivia', 'Sam@RockTrivia.example')
    go(sid)
    S.until(sid, '!!document.getElementById("hErr").textContent', 15)
    st = state(sid)
    ok('OFF (HOST_SIGNUP unset): the page shows "%s" and stays on the four boxes' % OFF_WORDS,
       st.get('err') == OFF_WORDS and st.get('step') == 'hForm' and st.get('go') == 'Text me my code', st)
    flags('on', None)
    S.js(sid, 'document.getElementById("hErr").textContent=""; true')
    go(sid)
    S.until(sid, '!!document.getElementById("hErr").textContent', 15)
    st = state(sid)
    ok('OFF (HOST_SIGNUP on, the host plan unset): the same words, still the four boxes', st.get('err') == OFF_WORDS and st.get('step') == 'hForm', st)
    ok('OFF: the page DID ask the Worker (two begins), and nothing was texted, tried at a provider, emailed or bot-checked',
       n_calls('/host-signup/begin') == 2 and not hook() and not prov() and not emails() and not ts_calls(), [n_calls('/host-signup/begin'), hook(), prov(), ts_calls()])
    S.close_tab(tid)

    print('\n2. Switched ON (HOST_SIGNUP on, VPH_HOST_PLAN 1): a new mobile on a phone (390x844)')
    flags('on', '1')
    del S.W.calls[:]
    tid, sid = page()
    S.until(sid, 'window.__ts && window.__ts.renders.length===1', 15)
    st = state(sid)
    ok('ON: the page asked /help/config and drew the bot-check widget with the Worker\'s site key, action host_signup',
       n_calls('/help/config?brand=venueplay') == 1 and (st.get('ts') or {}).get('renders') == [{'sitekey': 'rig-site-key', 'action': 'host_signup'}], [S.W.calls, st.get('ts')])
    ok('ON: the four boxes on one phone screen, no sideways scroll, no script error', st.get('step') == 'hForm' and st.get('wide', 9) <= 1 and st.get('errs') == 0, st)
    # ROW 719 ON THE REAL WORKER: a begin with the box NOT ticked (terms: false, sent straight from this page, as a script
    # would) is refused 400 with the Worker's words; nothing is texted, Cloudflare is not asked, nothing is made. (A begin
    # with NO terms key, an old tab, is let through until VHS_TICK_GRACE_UNTIL: test-host-signup-worker.js section 10b.)
    nt = S.json(sid, '(function(){ var x=new XMLHttpRequest(); x.open("POST","/__api/host-signup/begin",false); x.setRequestHeader("Content-Type","application/json");'
                     ' x.send(JSON.stringify({ name:"Sam Host", mobile:"0412 345 678", business:"Rock Trivia", email:"Sam@RockTrivia.example", src:"hosts", website:"", turnstile:"rig-human", terms:false }));'
                     ' var b={}; try { b=JSON.parse(x.responseText); } catch(e) {} return JSON.stringify({ s:x.status, b:b }); })()', {})
    ok('NO TICK, the REAL Worker: a begin with terms: false is refused 400 (field terms, "Tick the box to agree to the Terms."), nothing texted, no Cloudflare check, no host account',
       nt.get('s') == 400 and (nt.get('b') or {}).get('field') == 'terms' and (nt.get('b') or {}).get('error') == 'Tick the box to agree to the Terms.'
       and not hook() and not prov() and not ts_calls() and not S.W.table('vp_host_accounts'), [nt, hook(), ts_calls()])
    ok('NO TICK on the page: "Text me my code" is disabled until the box is ticked', S.js(sid, 'document.getElementById("hGo").disabled && !document.getElementById("hTerms").checked') is True,
       S.js(sid, 'JSON.stringify([document.getElementById("hGo").disabled, document.getElementById("hTerms").checked])'))
    # A bot: Cloudflare refuses the token.
    S.js(sid, 'window.__tsToken="rig-robot"; true')
    fill(sid, 'Sam Host', '0412 345 678', 'Rock Trivia', 'Sam@RockTrivia.example')
    go(sid)
    S.until(sid, '!!document.getElementById("hErr").textContent', 15)
    st = state(sid)
    ok('BOT: Cloudflare refuses: the page says "%s", stays on the boxes, and the widget is reset for a fresh token' % BOT_WORDS,
       st.get('err') == BOT_WORDS and st.get('step') == 'hForm' and (st.get('ts') or {}).get('resets') == 1, st)
    ok('BOT: Cloudflare was asked exactly once, with the refused token, and NO code was texted', ts_calls() == ['rig-robot'] and not hook() and not prov(), [ts_calls(), hook()])
    # A person, tapping twice.
    S.js(sid, 'window.__tsToken="rig-human"; true')
    go(sid, taps=2)
    wait_step(sid, 'hCode')
    time.sleep(0.8)
    st = state(sid)
    ok('DOUBLE TAP: one /host-signup/begin went (the second tap is ignored while the first is out), ONE code texted to +61412345678 (3 begins in all: the no-tick refusal above (row 719), the bot, this one)',
       n_calls('/host-signup/begin') == 3 and len(hook()) == 1 and hook()[0].get('user') == {'phone': '+61412345678'} and ts_calls() == ['rig-robot', 'rig-human'],
       [n_calls('/host-signup/begin'), hook(), ts_calls()])
    ok('CODE STEP: "Check your phone", the mobile ending 678, the boxes empty', st.get('step') == 'hCode' and st.get('end') == '678' and not st.get('cerr'), st)
    # A wrong code.
    good = code_for('+61412345678')
    wrong = '111111' if good != '111111' else '222222'
    autofill(sid, wrong)
    S.until(sid, '!!document.getElementById("hCerr").textContent', 15)
    st = state(sid)
    ok('WRONG CODE: the Worker refuses it: "%s", still the code step, the boxes cleared, no host account' % WRONG_WORDS,
       st.get('cerr') == WRONG_WORDS and st.get('step') == 'hCode' and S.js(sid, 'document.getElementById("hc1").value') == ''
       and not S.W.table('vp_host_accounts'), [st, S.W.table('vp_host_accounts')])
    # Send it again: a new code, the old one dead.
    S.js(sid, 'document.getElementById("hResend").click(); true')
    S.until(sid, 'document.getElementById("hCerr").textContent.indexOf("new code")>=0', 15)
    st = state(sid)
    ok('SEND IT AGAIN: "%s" and exactly one more code through the hook (2), to the same mobile, a different code' % RESENT_WORDS,
       st.get('cerr') == RESENT_WORDS and len(hook()) == 2 and hook()[1].get('user') == {'phone': '+61412345678'} and code_for('+61412345678') != good, [st.get('cerr'), hook()])
    autofill(sid, code_for('+61412345678'))
    st = landed(sid)
    ok('ONE CODE, THEN IN (Dean, 12 Dec 2026): straight after the code the page signed in on this phone (the Worker\'s one-use link, verifyOtp) and opened the host page, %s: no second code, no sign-in page, the 4 hour shift clock started' % HOST_PAGE,
       st.get('path') == HOST_PAGE and str(st.get('shift') or '').isdigit() and not st.get('after'), st)
    rows = S.W.table('vp_host_accounts') or []
    auth = [u for u in (S.W.table('auth') or []) if u.get('phone') == '61412345678']
    ok('MADE: one host account, Setting up (pending), plan off, with what was typed: Rock Trivia, Sam Host, the email in lower case, +61412345678, from /hosts',
       len(rows) == 1 and rows[0].get('status') == 'pending' and not rows[0].get('plan_on') and rows[0].get('trading_name') == 'Rock Trivia'
       and rows[0].get('contact_name') == 'Sam Host' and rows[0].get('email') == 'sam@rocktrivia.example' and rows[0].get('mobile') == '+61412345678'
       and rows[0].get('src') == 'hosts', rows)
    ok('MADE: on a NEW phone login (one, for 61412345678) that never carries the typed email (only the mobile was proven: security review 12 Dec 2026); its sign-in address is a never-mailed placeholder on phone.venueplay.com.au',
       len(auth) == 1 and str(auth[0].get('email') or '').endswith('@phone.venueplay.com.au') and 'rocktrivia' not in str(auth[0].get('email'))
       and rows and rows[0].get('auth_user_id') == auth[0].get('id'), [auth, rows])
    allev = S.W.table('vp_host_events') or []
    ev = [e for e in allev if e.get('action') not in ('host_terms_accepted', 'host_brand_seeded', 'host_new_told')]   # the Terms record is its own row, checked on the next line; HQ's NEW HOST tell (859) is checked with the emails
    tr = [e for e in allev if e.get('action') == 'host_terms_accepted']
    au = [a for a in (S.W.table('vp_admin_audit') or []) if str(a.get('action', '')).startswith('host_signup')]
    ok('MADE: the trail: one host event "signup" and one each of host_signup_made and host_signup_ready_sent on this login',
       len(ev) == 1 and ev[0].get('action') == 'signup' and sorted(a.get('action') for a in au) == ['host_signup_made', 'host_signup_placeholder_set', 'host_signup_ready_sent', 'host_signup_signin']
       and all(a.get('target') == 'login:' + auth[0]['id'] for a in au), [ev, au])
    ok('MADE: the Terms record: exactly one host_terms_accepted event for this host, source self_signup, where signup_page',
       len(tr) == 1 and (tr[0].get('detail') or {}).get('source') == 'self_signup' and (tr[0].get('detail') or {}).get('where') == 'signup_page'
       and rows and tr[0].get('host_id') == rows[0].get('id'), tr)
    allem = emails()
    hq = [m for m in allem if m.get('to') == ['hello@venueplay.com.au']]
    em = [m for m in allem if m.get('to') != ['hello@venueplay.com.au']]
    told = [e for e in allev if e.get('action') == 'host_new_told']
    ok('HQ TOLD (859, 17 Dec 2026): exactly one "NEW HOST: Rock Trivia" FYI to hello@venueplay.com.au, and one host_new_told event (how signup) for this host',
       len(hq) == 1 and 'NEW HOST: Rock Trivia' in str(hq[0].get('subject')) and len(told) == 1 and (told[0].get('detail') or {}).get('how') == 'signup'
       and rows and told[0].get('host_id') == rows[0].get('id'), [[m.get('subject') for m in hq], told])
    html = (em[0].get('html') or '') if em else ''
    ok('WELCOME EMAIL: exactly one, to sam@rocktrivia.example, from hello@send.venueplay.com.au, "Welcome to venueplay", "Hi Sam,", Rock Trivia and the sign-in link',
       len(em) == 1 and em[0].get('to') == ['sam@rocktrivia.example'] and 'hello@send.venueplay.com.au' in str(em[0].get('from'))
       and em[0].get('subject') == 'Welcome to venueplay' and 'Hi Sam,' in html and 'Rock Trivia' in html
       and 'https://www.venueplay.com.au/app/?signin=sms#m=0412345678' in html and '{{' not in html, [len(em), em[0].get('to') if em else None, em[0].get('subject') if em else None])
    pv = prov()
    mm = [json.loads(x['body'])['messages'][0].get('message') for x in pv if x['url'].startswith(MM_URL)]
    ok('WELCOME TEXT: word for word, tried EXACTLY twice (Mobile Message, then ClickSend, its fallback; the rig answers neither), the code hook still 2',
       len(pv) == 2 and pv[0]['url'].startswith(MM_URL) and pv[1]['url'].startswith(CS_URL) and mm == [WELCOME_TEXT] and len(hook()) == 2, [pv, len(hook())])
    S.close_tab(tid)

    print('\n3. The long-name limit TODAY (yes-list 3.6 open): the boxes take 120 letters, the Worker keeps 80')
    tid, sid = page()
    S.until(sid, 'window.__ts && window.__ts.renders.length===1', 15)
    LONGN, LONGB = 'Alexandra ' * 13, 'The Very Long Trivia Company ' * 5   # 130 and 145 letters typed
    fill(sid, '', '0412 555 080', '', 'long@quiz.example')
    type_into(sid, 'hName', LONGN)
    type_into(sid, 'hBusiness', LONGB)
    lens = S.json(sid, 'JSON.stringify([document.getElementById("hName").value.length, document.getElementById("hBusiness").value.length])', [])
    go(sid)
    wait_step(sid, 'hCode')
    autofill(sid, code_for('+61412555080') or '')
    S.until(sid, IN_OR_DONE, 25)
    row = [r for r in (S.W.table('vp_host_accounts') or []) if r.get('mobile') == '+61412555080']
    ok('LONG NAMES: each box stops at 120 letters as typed; the host account keeps the first 80 of each (trimmed), made',
       lens == [120, 120] and len(row) == 1 and row[0].get('trading_name') == LONGB[:120].strip()[:80] and row[0].get('contact_name') == LONGN[:120].strip()[:80]
       and len(row[0].get('trading_name')) == 80, [lens, row])
    S.close_tab(tid)

    print('\n4. A known mobile (the owner\'s own login): the login is reused, and its host page says Setting up')
    n_auth = len(S.W.table('auth') or [])
    tid, sid = page()
    S.until(sid, 'window.__ts && window.__ts.renders.length===1', 15)
    st = signup(sid, '0491 570 157', '+61491570157', business='Olive Quiz', name='Olive Owner', email='olive@quiz.example')
    mine = [r for r in (S.W.table('vp_host_accounts') or []) if r.get('mobile') == '+61491570157']
    own = [u for u in (S.W.table('auth') or []) if u.get('id') == UID]
    ok('KNOWN (a venue login WITH an email): signed in on the spot and on the host page; the host account is made on the EXISTING login (the owner\'s), no new login, and its own email kept (never the typed one)',
       st.get('path') == HOST_PAGE and len(mine) == 1 and mine[0].get('auth_user_id') == UID
       and len(S.W.table('auth') or []) == n_auth and own and own[0].get('email') == 'owner@test.local', [st, mine, n_auth, own])
    S.close_tab(tid)
    tid, sid = S.open('/app/host-plan.html', 390, 844, True)
    S.until(sid, '(function(s){ return !!s && s.textContent!=="Loading your venues..."; })(document.getElementById("hpSub"))', 25)
    time.sleep(0.6)
    hp = S.json(sid, r'''JSON.stringify({ status: (document.getElementById("hpStatus")||{}).textContent || null, sub: (document.getElementById("hpSub")||{}).textContent,
      tv: ((document.querySelector("#hpBody [data-hp-brand] input[type=text]")||{}).value) || null, note: ((document.querySelector("#hpBody [data-hp-brand] .msg")||{}).textContent) || "",
      errs: (window.__errs||[]).length, wide: document.scrollingElement.scrollWidth - innerWidth })''', {}) or {}
    ok('KNOWN: that login\'s host page (/app/host-plan.html, read from /host-plan/me) says "%s", no error, no sideways scroll' % SETUP_WORDS,
       hp.get('status') == SETUP_WORDS and hp.get('errs') == 0 and hp.get('wide', 9) <= 1 and n_calls('/host-plan/me') >= 1, hp)
    card = [b for b in (S.W.table('vp_host_brands') or []) if b.get('auth_user_id') == UID]
    ok('NEVER ASK TWICE (12 Dec 2026): the business typed at sign-up (Olive Quiz) is the TV name, saved (vp_host_brands), and the host page shows it with no "Not on the TV yet" note',
       len(card) == 1 and card[0].get('name') == 'Olive Quiz' and hp.get('tv') == 'Olive Quiz' and 'Not on the TV yet' not in (hp.get('note') or ''), [card, hp])
    S.close_tab(tid)

    print('\n5. The same mobile again: already a host')
    e0, p0 = len(emails()), len(prov())
    tid, sid = page()
    S.until(sid, 'window.__ts && window.__ts.renders.length===1', 15)
    st = signup(sid, '0491 570 157', '+61491570157', business='Olive Quiz', name='Olive Owner', email='olive@quiz.example')
    mine = [r for r in (S.W.table('vp_host_accounts') or []) if r.get('mobile') == '+61491570157']
    ok('ALREADY: the code proves the mobile (as /app\'s sign-in): signed in and on the host page, one host account still, no second welcome email or text',
       st.get('path') == HOST_PAGE and len(mine) == 1 and len(emails()) == e0 and len(prov()) == p0, [st, len(mine), len(emails()) - e0, len(prov()) - p0])
    S.close_tab(tid)

    print('\n6. Held: the host account cannot be written')
    S.W.refuse(['trading_name'])
    e0, p0, t0 = len(emails()), len(prov()), len(S.W.table('vp_help_tickets') or [])
    tid, sid = page()
    S.until(sid, 'window.__ts && window.__ts.renders.length===1', 15)
    st = signup(sid, '0412 555 090', '+61412555090', business='Held Quiz', name='Hal Held', email='hal@quiz.example')
    S.W.refuse([])
    tk = (S.W.table('vp_help_tickets') or [])[t0:]
    new_mail = emails()[e0:]
    ok('HELD: the page shows "%s" and its Back button to /hosts' % HELD_WORDS,
       st.get('step') == 'hHeld' and st.get('held') == HELD_WORDS and S.js(sid, 'document.getElementById("hHeldOpen").getAttribute("href")') == '/hosts', st)
    ok('HELD: one HQ ticket with the mobile proven, its one staff alert to sales@venueplay.com.au, no host account, nothing to the host (no welcome email or text)',
       len(tk) == 1 and tk[0].get('contact_phone') == '0412 555 090' and 'Host sign-up to finish: Held Quiz' in str(tk[0])
       and len(new_mail) == 1 and new_mail[0].get('to') == ['sales@venueplay.com.au'] and len(prov()) == p0
       and not [r for r in (S.W.table('vp_host_accounts') or []) if r.get('mobile') == '+61412555090'], [tk, [m.get('to') for m in new_mail], len(prov()) - p0])
    S.close_tab(tid)

    print('\n6b. DEAN\'S CASE (12 Dec 2026): a VENUE manager login with NO email signs up as a host')
    MGR = 'a0000000-0000-4000-8000-00000000d0e1'
    S.W.seed('auth', (S.W.table('auth') or []) + [{'id': MGR, 'phone': '61412555070', 'email': ''}])
    S.W.seed('vp_venue_staff', (S.W.table('vp_venue_staff') or []) + [{'venue_id': S.W.info['venue'], 'auth_user_id': MGR, 'role': 'manager'}])
    tid, sid = page()
    S.until(sid, 'window.__ts && window.__ts.renders.length===1', 15)
    st = signup(sid, '0412 555 070', '+61412555070', business='Mini Quiz', name='Max Manager', email='max@quiz.example')
    mrow = [r for r in (S.W.table('vp_host_accounts') or []) if r.get('mobile') == '+61412555070']
    mauth = [u for u in (S.W.table('auth') or []) if u.get('id') == MGR]
    ok('MANAGER, NO EMAIL: the host account is made on that login, but nothing is put on the login (a typo would hand the venue\'s email backup to a stranger) and this page does not sign it in',
       len(mrow) == 1 and mrow[0].get('auth_user_id') == MGR and mauth and not mauth[0].get('email') and st.get('path') == '/host-signup', [mrow, mauth, st.get('path')])
    ok('MANAGER, NO EMAIL: the done screen says "%s", its button is the text-code sign-in with the number filled in, and the host page is noted as where to land after it' % MADE_WORDS,
       st.get('step') == 'hMade' and st.get('head') == 'You’re signed up' and st.get('made') == MADE_WORDS and st.get('open') == '/app/?signin=sms#m=0412555070'
       and HOST_PAGE in str(st.get('after') or '') and st.get('errs') == 0, st)
    S.js(sid, 'document.getElementById("hOpen").click(); true')
    S.until(sid, 'location.pathname===%s' % json.dumps(HOST_PAGE), 25)
    ok('MANAGER: signed in at /app (here the rig\'s session), the console goes straight to the host page, never the email question first',
       S.js(sid, 'location.pathname') == HOST_PAGE and not S.js(sid, '!!document.getElementById("vpAboutEmail")'), S.js(sid, 'location.pathname'))
    S.close_tab(tid)

    print('\n7. Nothing else: no Stripe call at all, and the exact totals for the whole run')
    ok('no Stripe call at all in the whole run (not even a read)', S.W.stripe() == [], S.W.stripe())
    hk, pv, em = hook(), prov(), emails()
    ok('EXACT: 7 codes through the SMS hook (2 + 1 + 1 + 1 + 1 + 1), to the mobiles typed, in order',
       len(hk) == 7 and [x['user']['phone'] for x in hk] == ['+61412345678', '+61412345678', '+61412555080', '+61491570157', '+61491570157', '+61412555090', '+61412555070'], hk)
    ok('EXACT: 8 provider texts = 4 welcome texts x 2 (Mobile Message then ClickSend), every one at one of those two addresses',
       len(pv) == 8 and len([x for x in pv if x['url'].startswith(MM_URL)]) == 4 and len([x for x in pv if x['url'].startswith(CS_URL)]) == 4, pv)
    ok('EXACT: 9 emails = 4 welcome emails (to the four new hosts), each after its NEW HOST FYI to hello@ (859), + 1 HQ alert (held)',
       [m.get('to') for m in em] == [['hello@venueplay.com.au'], ['sam@rocktrivia.example'], ['hello@venueplay.com.au'], ['long@quiz.example'], ['hello@venueplay.com.au'], ['olive@quiz.example'], ['sales@venueplay.com.au'], ['hello@venueplay.com.au'], ['max@quiz.example']], [m.get('to') for m in em])
    ok('EXACT: Cloudflare asked 7 times: the bot once, then a person for each of the 6 begins (Send it again is not re-checked)',
       ts_calls() == ['rig-robot'] + ['rig-human'] * 6, ts_calls())

    print('\n8. THE CAPTURE IS NOT BLIND: one hook text, one provider text, one email and one Stripe write are each seen')
    t0 = len(hook())
    r = S.W._send({'ask': 'control', 'via': 'hook'})
    ok('CONTROL: a code text through the SMS hook (vpsSendCodeText) is counted EXACTLY once', r.get('status') == 200 and len(hook()) == t0 + 1, [r, len(hook()) - t0])
    s0 = len(prov())
    r = S.W._send({'ask': 'control', 'via': 'provider'})
    sms_new = [x.get('url', '') for x in prov()[s0:]]
    ok('CONTROL: a text through vpaSendSms is counted EXACTLY twice, once at api.mobilemessage.com.au and once at rest.clicksend.com',
       r.get('status') == 200 and len(sms_new) == 2 and any(u.startswith(MM_URL) for u in sms_new) and any(u.startswith(CS_URL) for u in sms_new), [r, sms_new])
    e0 = len(emails())
    r = S.W._send({'ask': 'control', 'via': 'email'})
    ok('CONTROL: an email through Resend (vpaSendEmail) is counted EXACTLY once', r.get('status') == 200 and len(emails()) == e0 + 1, [r, len(emails()) - e0])
    n0 = len(S.W.stripe() or [])
    r = S.W.ask('POST', '/account/portal', {}, {'Authorization': 'Bearer fake-token', 'X-VP-Venue': S.W.info['venue'], 'Content-Type': 'application/json'})
    new = (S.W.stripe() or [])[n0:]
    ok('CONTROL: a real Stripe-writing route (/account/portal) is recorded, as one POST',
       r.get('status') == 200 and len(new) == 1 and new[0].get('method') == 'POST' and 'billing_portal/sessions' in new[0].get('url', ''), [r, new])
finally:
    S.close()

print('\nALL %d CHECKS PASSED' % ran if not bad else '\n%d of %d checks passed' % (ran - bad, ran))
sys.exit(1 if bad else 0)
