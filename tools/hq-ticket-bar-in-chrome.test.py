#!/usr/bin/env python3
"""THE TICKET'S ACTIONS AT THE TOP OF AN HQ TICKET, IN THE REAL PAGE, AT A DESK AND ON A PHONE (INBOX 1064(1), Dean 3 Dec 2026:
inside a ticket, "Close ticket without replying, Waiting on them, Send and close" must be at the TOP, or a sticky bar, not only
at the bottom of a long thread).

Opens the REAL hq.html in headless Chrome (tools/browser-rig/admin_site.py), signed in as an HQ owner, with the REAL
venueplay-api-FULL.js answering every /admin/help/ request from a fake database of test tickets (nothing leaves this machine;
the rig's fake Resend is read back). At 1280 x 900 and at 390 x 844 (a phone, touch on):

  Rest       the bar is the first thing in the ticket, under HQ's top bar, over nothing: the ticket's heading starts below it
  Scrolled   halfway down a 30-entry thread the bar is still on screen, stuck just under HQ's top bar, every button whole,
             inside the screen, the topmost thing at its own centre (nothing over it) and HQ's top bar still on top of it;
             opaque, so the thread does not show through; 44 px buttons and two rows at most on the phone; no sideways scroll
  Keyboard   with what can be seen scrolled down 300 px (a phone keyboard; the page is told so through visualViewport and a
             resize, as iOS would), the stuck bar moves down to 300 px: still in sight
  Send       Send and close in the bar with nothing typed sends nothing and puts the cursor in the reply box, below the bar;
             with words typed it sends ONE email and closes the ticket, the same as the button under the reply box
  Hold       on a ticket answered 3 hours ago the bar's Send and close is held: the banner at the TOP of the reply box, below
             the bar and on screen, Send anyway 48 px and deep pink, nothing sent; only Send anyway sends it (one email)
  Block      Block sender in the bar opens the same confirm, on screen below the bar, nothing blocked; Cancel closes it
  Waiting    Waiting on them in the bar sets the ticket waiting in the database
  Tickets    the Tickets tab, with a ticket open, goes back to the list (1064(2))

WRITTEN 4 Dec 2026, NOT YET RUN (no Chrome on that job): main runs it once and fixes what it finds. 2 widths x 29 checks +
1 at the end = 59 checks when it runs to the end.

    python3 tools/hq-ticket-bar-in-chrome.test.py [--shots DIR]
"""
import argparse, json, os, sys, time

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
        print('  FAIL %s%s' % (label, ('  (%s)' % (str(detail)[:400],)) if detail != '' else ''))


S = admin_site.Site(fonts=bool(A.shots))
UID, V1 = S.W.info['uid'], S.W.info['venue']
NOW = time.time()


def iso(sec):
    return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(sec))


def shot(sid, name, full=False):
    if A.shots:
        os.makedirs(A.shots, exist_ok=True)
        S.shot(sid, os.path.join(A.shots, name + '.png'), full=full)


def tk(n, **kw):
    base = {'id': '80000000-0000-4000-8000-%012d' % n, 'ticket_no': n, 'brand': 'venueplay', 'category': 'venue_support', 'channel': 'email',
            'status': 'open', 'priority': 'normal', 'reply_token': 'tok%013d' % n, 'contact_typed': False, 'message': 'Test message %d.' % n,
            'venue_id': V1, 'created_at': iso(NOW - 2 * 86400)}
    base.update(kw)
    base.setdefault('updated_at', base.get('created_at'))
    return base


# Per width: a long ticket to send and close (31xx), one to set waiting (32xx), one answered 3 hours ago (33xx), one to block-and-cancel (34xx).
TICKETS, NOTES = [], []
for w in (1280, 390):
    b = 3000 if w == 1280 else 3500
    TICKETS += [tk(b + 1, subject='Long thread %d' % w, contact_name='Kim Lee', contact_email='kim%d@hotelcecil.example' % w),
                tk(b + 2, subject='Wait on them %d' % w, contact_name='Sam', contact_email='sam%d@deepwater.example' % w),
                tk(b + 3, subject='Answered already %d' % w, contact_name='Jo', contact_email='jo%d@royalarms.example' % w, created_at=iso(NOW - 4 * 3600)),
                tk(b + 4, subject='Block me %d' % w, contact_name='Rae', contact_email='rae%d@spammy.example' % w)]
    for i in range(30):
        NOTES.append({'id': 'n%d-%d' % (w, i), 'ticket_id': TICKETS[-4]['id'], 'kind': 'note', 'author': 'Dean',
                      'created_at': iso(NOW - 86400 + i * 60), 'body': ('Note %d. ' % i) + 'A long note about the TV and the Wi-Fi at the venue. ' * 4})
    NOTES.append({'id': 'r%d' % w, 'ticket_id': TICKETS[-2]['id'], 'kind': 'reply', 'body': 'Here is the first answer.',
                  'author': 'Dean (from support@venueplay.com.au to jo%d@royalarms.example)' % w, 'created_at': iso(NOW - 3 * 3600)})
S.W.seed('vp_platform_admins', [{'auth_user_id': UID, 'role': 'owner', 'label': 'Dean'}])
S.W.seed('vp_help_tickets', TICKETS)
S.W.seed('vp_help_ticket_notes', NOTES)
S.W.missing('vp_help_saved_replies', True)


def js(sid, e):
    return S.js(sid, e)


def click(sid, sel):
    return js(sid, '(function(){var b=document.querySelector(%s); if(!b) return false; b.click(); return true;})()' % json.dumps(sel))


def ticket(n):
    return [t for t in S.W.table('vp_help_tickets') if t['ticket_no'] == n][0]


def open_no(sid, n):
    js(sid, 'location.hash="#help-%d";true' % n)
    return S.until(sid, '!!document.getElementById("hdBar") && !!document.getElementById("hdtReply") && /#%d/.test(document.getElementById("hdTicket").textContent)' % n, 10)


def wait_list(sid):
    return S.until(sid, '!document.getElementById("hdListWrap").classList.contains("hidden")', 10)


# The bar, measured: its box, HQ's top bar's box, each button's box, what is painted at each button's centre and at the top bar's.
BAR = ('(function(){var b=document.getElementById("hdBar"),t=document.querySelector(".topbar");if(!b||!t)return null;'
       'var r=b.getBoundingClientRect(),q=t.getBoundingClientRect(),cs=getComputedStyle(b);'
       'var btn=[].map.call(b.querySelectorAll("button"),function(x){var k=x.getBoundingClientRect(),hit=document.elementFromPoint(k.left+k.width/2,k.top+k.height/2);'
       'return {id:x.id||x.getAttribute("data-hdbar"),t:x.textContent,l:k.left,r:k.right,top:k.top,bot:k.bottom,h:k.height,hit:!!hit&&(hit===x||x.contains(hit))};});'
       'var th=document.elementFromPoint(q.left+q.width/2,q.top+q.height/2);'
       'return {top:r.top,bottom:r.bottom,h:r.height,tbBottom:q.bottom,bg:cs.backgroundColor,pos:cs.position,w:window.innerWidth,ih:window.innerHeight,'
       'y:window.pageYOffset,btn:btn,rows:btn.map(function(x){return Math.round(x.top);}).filter(function(v,i,a){return a.indexOf(v)===i;}).length,'
       'topbarOnTop:!!th&&t.contains(th)};})()')
BELOW = ('(function(id){var e=document.getElementById(id),b=document.getElementById("hdBar");if(!e||!b)return null;var r=e.getBoundingClientRect(),q=b.getBoundingClientRect();'
         'return {top:r.top,bottom:r.bottom,barBottom:q.bottom,ih:window.innerHeight,shown:r.height>0};})')

try:
    for WIDTH, HEIGHT in ((1280, 900), (390, 844)):
        PH = WIDTH < 700
        b = 3000 if WIDTH == 1280 else 3500
        tag = '[%d]' % WIDTH
        print('\n%s The ticket bar' % tag)
        tid, sid = S.open('/app/hq.html?as=admin', WIDTH, HEIGHT, mobile=PH)
        S.until(sid, '!!document.getElementById("hdTab")', 25)
        click(sid, '#hdTab')
        wait_list(sid)
        time.sleep(0.4)
        ok('%s the long ticket opens with its bar' % tag, open_no(sid, b + 1))
        time.sleep(0.5)
        r0 = js(sid, BAR)
        head = js(sid, '(function(){var c=document.querySelector("#hdTicket .cxhead");return c?c.getBoundingClientRect().top:null;})()')
        ok('%s at rest the bar is the first thing in the ticket and the ticket heading starts below it (it covers nothing)' % tag,
           js(sid, 'document.getElementById("hdTicket").firstElementChild.id') == 'hdBar' and bool(r0) and head is not None and head >= r0['bottom'] - 1, [r0 and r0['bottom'], head])
        ok('%s the bar holds Back to tickets, Send and close, Close ticket without replying, Waiting on them, Block sender, in that order' % tag,
           bool(r0) and [x['t'] for x in r0['btn']] == ['Back to tickets', 'Send and close', 'Close ticket without replying', 'Waiting on them', 'Block sender'],
           r0 and [x['t'] for x in r0['btn']])
        ok('%s the bar is position: sticky' % tag, bool(r0) and r0['pos'] == 'sticky', r0 and r0['pos'])
        js(sid, 'window.scrollTo(0, Math.round(document.documentElement.scrollHeight/2));true')
        time.sleep(0.6)
        r1 = js(sid, BAR)
        ok('%s halfway down the thread the page really scrolled' % tag, bool(r1) and r1['y'] > 400, r1 and r1['y'])
        ok('%s ...and the bar is stuck just under HQ\'s top bar, on screen' % tag,
           bool(r1) and abs(r1['top'] - r1['tbBottom']) <= 1.5 and r1['bottom'] <= r1['ih'], r1 and [r1['top'], r1['tbBottom']])
        ok('%s every bar button is whole and inside the screen (8 px from each side)' % tag,
           bool(r1) and all(x['l'] >= 8 - 0.5 and x['r'] <= r1['w'] - 8 + 0.5 and x['top'] >= r1['top'] - 0.5 and x['bot'] <= r1['bottom'] + 0.5 for x in r1['btn']),
           r1 and [(x['id'], round(x['l']), round(x['r'])) for x in r1['btn']])
        ok('%s nothing sits over any bar button (each is the topmost thing at its own centre)' % tag,
           bool(r1) and all(x['hit'] for x in r1['btn']), r1 and [(x['id'], x['hit']) for x in r1['btn']])
        ok('%s HQ\'s own top bar is still on top of everything (the ticket bar slides under it, never over)' % tag, bool(r1) and r1['topbarOnTop'], r1 and r1['topbarOnTop'])
        ok('%s the bar is opaque (the thread does not show through it)' % tag, bool(r1) and r1['bg'].startswith('rgb(') , r1 and r1['bg'])
        ok('%s buttons big enough to tap: %s px or taller' % (tag, 44 if PH else 36),
           bool(r1) and all(x['h'] >= (44 if PH else 36) - 0.5 for x in r1['btn']), r1 and [(x['id'], x['h']) for x in r1['btn']])
        ok('%s %s' % (tag, 'two rows at most on the phone' if PH else 'one row at a desk'), bool(r1) and r1['rows'] <= (2 if PH else 1), r1 and r1['rows'])
        ok('%s no sideways scroll with the bar stuck' % tag, js(sid, 'document.documentElement.scrollWidth<=window.innerWidth+1') is True,
           js(sid, '[document.documentElement.scrollWidth,window.innerWidth]'))
        shot(sid, '01-bar-stuck-%d' % WIDTH)

        # A phone keyboard: the visual viewport is scrolled down 300 px. Told to the page as iOS would (visualViewport, then a resize).
        js(sid, 'Object.defineProperty(window,"visualViewport",{configurable:true,value:{offsetTop:300,height:400,addEventListener:function(){}}});window.dispatchEvent(new Event("resize"));true')
        time.sleep(0.3)
        rk = js(sid, BAR)
        ok('%s keyboard open (what can be seen scrolled down 300 px): the stuck bar moves down to 300 px, still in sight' % tag,
           bool(rk) and abs(rk['top'] - 300) <= 1.5, rk and rk['top'])
        js(sid, 'delete window.visualViewport;window.dispatchEvent(new Event("resize"));true')
        time.sleep(0.3)
        rb = js(sid, BAR)
        ok('%s keyboard closed: back under HQ\'s top bar' % tag, bool(rb) and abs(rb['top'] - rb['tbBottom']) <= 1.5, rb and [rb['top'], rb['tbBottom']])

        print('%s Send and close from the bar' % tag)
        sent0, calls0 = len(S.W.sent()), len(S.W.calls)
        click(sid, '#hdBar [data-hdbar="hdtReplyClose"]')
        time.sleep(0.9)
        ta = js(sid, BELOW + '("hdtReply")')
        ok('%s with nothing typed it sends nothing and asks the Worker nothing' % tag,
           len(S.W.sent()) == sent0 and not [p for p, _ in S.W.calls[calls0:] if p == '/admin/help/reply'], len(S.W.sent()) - sent0)
        ok('%s ...the cursor is in the reply box, and the box is on screen below the bar, not under it' % tag,
           js(sid, 'document.activeElement && document.activeElement.id') == 'hdtReply' and bool(ta) and ta['top'] >= ta['barBottom'] - 1 and ta['top'] < ta['ih'], ta)
        js(sid, 'document.getElementById("hdtReply").value="Hi Kim, all sorted now.";true')
        click(sid, '#hdBar [data-hdbar="hdtReplyClose"]')
        S.until(sid, '!document.getElementById("hdListWrap").classList.contains("hidden")', 10)
        time.sleep(0.4)
        m = S.W.sent()[sent0:]
        ok('%s with words typed: ONE email, to Kim, with the words' % tag, len(m) == 1 and m[0]['to'] == ['kim%d@hotelcecil.example' % WIDTH] and 'all sorted now' in m[0]['html'], [x.get('to') for x in m])
        ok('%s ...and the ticket is closed, back on the list' % tag, ticket(b + 1)['status'] == 'closed', ticket(b + 1)['status'])

        print('%s The one-reply-a-day hold, from the bar' % tag)
        ok('%s the ticket answered 3 hours ago opens' % tag, open_no(sid, b + 3))
        time.sleep(0.4)
        js(sid, 'window.scrollTo(0,0);document.getElementById("hdtReply").value="Hi Jo, one more thing.";true')
        sent0 = len(S.W.sent())
        click(sid, '#hdBar [data-hdbar="hdtReplyClose"]')
        held = S.until(sid, '!!document.getElementById("hdAgain")', 8)
        time.sleep(0.9)
        hb = js(sid, BELOW + '("hdAgain")')
        g = js(sid, '(function(){var g=document.getElementById("hdAgainGo"),a=document.getElementById("hdAgain");if(!g)return null;var q=g.getBoundingClientRect();'
                    'return {first:document.getElementById("hdReplyBox").firstElementChild===a,h:q.height,bg:getComputedStyle(g).backgroundColor,inBar:document.getElementById("hdBar").contains(a)};})()')
        ok('%s held: the banner is the first thing in the reply box (not in the bar), on screen and below the bar' % tag,
           bool(held) and bool(hb) and bool(g) and g['first'] and not g['inBar'] and hb['top'] >= hb['barBottom'] - 1 and hb['top'] < hb['ih'], [hb, g])
        ok('%s Send anyway is 48 px and deep pink (#C70F69), unchanged' % tag, bool(g) and g['h'] >= 48 and g['bg'] == 'rgb(199, 15, 105)', g)
        ok('%s the held send sent nothing' % tag, len(S.W.sent()) == sent0, len(S.W.sent()) - sent0)
        click(sid, '#hdAgainGo')
        S.until(sid, '!document.getElementById("hdListWrap").classList.contains("hidden")', 10)
        time.sleep(0.4)
        ok('%s only Send anyway sends it: ONE email' % tag, len(S.W.sent()) - sent0 == 1, len(S.W.sent()) - sent0)
        shot(sid, '02-after-hold-%d' % WIDTH)

        print('%s Block sender and Waiting on them, from the bar' % tag)
        open_no(sid, b + 4)
        time.sleep(0.4)
        calls0 = len(S.W.calls)
        click(sid, '#hdBar [data-hdbar="hdBlockT"]')
        time.sleep(0.9)
        bb = js(sid, BELOW + '("hdBlockBox")')
        ok('%s Block sender opens the confirm, on screen below the bar, and blocks nothing yet' % tag,
           bool(bb) and bb['shown'] and bb['top'] >= bb['barBottom'] - 1 and bb['bottom'] <= bb['ih'] + 1 and not [p for p, _ in S.W.calls[calls0:] if p == '/admin/help/block'], bb)
        click(sid, '#hdBlockNo')
        time.sleep(0.2)
        ok('%s Cancel closes it; the ticket is still open' % tag, js(sid, 'document.getElementById("hdBlockBox").classList.contains("hidden")') is True and ticket(b + 4)['status'] == 'open')
        open_no(sid, b + 2)
        time.sleep(0.3)
        click(sid, '#hdBar [data-hdbar="hdWaitT"]')
        S.until(sid, '!document.getElementById("hdListWrap").classList.contains("hidden")', 10)
        ok('%s Waiting on them sets the ticket waiting' % tag, ticket(b + 2)['status'] == 'waiting', ticket(b + 2)['status'])

        print('%s The Tickets tab (1064(2))' % tag)
        open_no(sid, b + 4)
        time.sleep(0.3)
        click(sid, '#hdSecs [data-sec="tickets"]')
        ok('%s with a ticket open, Tickets goes back to the list and the bar goes with the ticket' % tag,
           bool(wait_list(sid)) and js(sid, '!document.getElementById("hdBar")') is True)
        errs = js(sid, 'window.__errs') or []
        ok('%s no script errors' % tag, errs == [], errs)
        S.close_tab(tid)
    ok('nothing was blocked anywhere in this run', not [p for p, _ in S.W.calls if p == '/admin/help/block'])
finally:
    S.close()

print('\n%d of %d checks passed' % (PASS[0], PASS[0] + FAIL[0]))
sys.exit(1 if FAIL[0] else 0)
