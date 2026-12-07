#!/usr/bin/env python3
"""THE HELP DESK PAGES, IN A REAL BROWSER, AT PHONE WIDTH (19 Oct 2026).

Dean: "add a small 'Help' link ... plus a 'Contact support' form". The brief that came with it:
the link must not cover the game or the BINGO button. A text search cannot see that; only a
browser laying the page out can. So this opens the REAL pages from this repo in headless Chrome
at 375 by 740 (an ordinary phone), plays the real demo night until the BINGO button is on screen,
and measures:

  - the Help link exists, is in the page flow (never fixed over the game), is below the BINGO
    button, and no visible control on the page overlaps it
  - the page has not grown sideways (no horizontal scroll at phone width)
  - the panel opens, loads the FAQ from /data/help-faq.json, links the privacy policy
  - the form refuses a missing email, then sends exactly what the Worker expects (room code,
    game, honeypot, device), and shows the ticket number it is told
  - the same for PartyPlay's guest page, host page and home page form, in its own brand
  - the venue form (console header) sends the venue and the login's token, and nothing else
  - HQ's help desk tab: the badge, the list with brands, opening a ticket, the report
  - the Worker's VAPID signature for phone alerts, made by the Worker's own functions, verifies
    under the public key with real WebCrypto (jsc has none, so this is the only place it can)

The Worker is never called: the pages are pointed at https://help.test (window.VP_HELP_API) and a
stand-in answers there, recording every request. Nothing leaves this machine but font requests.

Run from the repo root:  python3 tools/help-desk-pages.test.py
Screenshots for a person to look at:  HELP_DESK_SCREENS=/some/folder python3 tools/help-desk-pages.test.py
"""
import base64, functools, http.server, importlib.util, json, os, re, socketserver, sys, threading, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.environ.get('HELP_DESK_SCREENS', '')
spec = importlib.util.spec_from_file_location('verify_live', os.path.join(ROOT, 'tools', 'verify-live.py'))
vl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(vl)

fails = 0
ran = 0


def check(name, ok, saw=None):
    global fails, ran
    ran += 1
    if ok:
        print('  ok   ' + name)
    else:
        fails += 1
        print('  FAIL ' + name + ('' if saw is None else '   saw: ' + json.dumps(saw, default=str)[:400]))


# ---------------------------------------------------------------- local servers
FIXTURES = {
    # The venue console header, with a stand-in VP session, loading the REAL widget in venue mode.
    '/__fixture/venue.html': '''<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{background:#0A0A0B;color:#eee;margin:0;font-family:system-ui}header .bar{display:flex;align-items:center;gap:8px;padding:12px}
.hactions{margin-left:auto;display:flex;gap:8px}.hact{padding:7px 14px;border-radius:999px;background:#17171A;color:#eee;border:1px solid #333}</style></head>
<body><header><div class="bar"><b>VenuePlay</b><span class="hactions"><a class="hact" href="#">Account</a><button class="hact">Sign out</button></span></div></header>
<div style="padding:16px">The console.</div>
<script>window.VP={ready:function(){return Promise.resolve({currentVenueId:"11111111-2222-4333-8444-555555555555",venue:{id:"11111111-2222-4333-8444-555555555555",slug:"royal"},staff:[{venue_id:"11111111-2222-4333-8444-555555555555"}]});},
getClient:function(){return{auth:{getSession:function(){return Promise.resolve({data:{session:{access_token:"venue-login-token"}}});}}};}};</script>
<script src="/app/vp-help.js" data-mode="venue" data-brand="venueplay"></script></body></html>''',
    # A HOST signed in on the console (Dean, 4 Nov 2026: fill in their name, email and phone). The address
    # carries name, email and phone on purpose: the form must NEVER take them from there.
    '/__fixture/venue-host.html': '''<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{background:#0A0A0B;color:#eee;margin:0;font-family:system-ui}header .bar{display:flex;align-items:center;gap:8px;padding:12px}
.hactions{margin-left:auto;display:flex;gap:8px}.hact{padding:7px 14px;border-radius:999px;background:#17171A;color:#eee;border:1px solid #333}</style></head>
<body><header><div class="bar"><b>VenuePlay</b><span class="hactions"><a class="hact" href="#">Account</a><button class="hact">Sign out</button></span></div></header>
<div style="padding:16px">The console.</div>
<script>window.VP={ready:function(){return Promise.resolve({currentVenueId:"11111111-2222-4333-8444-555555555555",venue:{id:"11111111-2222-4333-8444-555555555555",slug:"royal"},staff:[{venue_id:"11111111-2222-4333-8444-555555555555",role:"host",display_name:"Hayley"}]});},
getClient:function(){return{auth:{getSession:function(){return Promise.resolve({data:{session:{access_token:"host-login-token",user:{phone:"61400000002"}}}});}}};}};</script>
<script src="/app/vp-help.js" data-mode="venue" data-brand="venueplay"></script></body></html>''',
    '/__fixture/blank.html': '<!doctype html><html><head><meta charset="utf-8"></head><body>blank</body></html>',
    # A GROUP account (The Mini Bar, 21 Oct 2026: "pick your venue first" with nothing to pick). This login
    # is staff at three venues and the page has no current venue: Help must offer the three by name.
    '/__fixture/group.html': '''<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{background:#0A0A0B;color:#eee;margin:0;font-family:system-ui}header .bar{display:flex;align-items:center;gap:8px;padding:12px}
.hactions{margin-left:auto;display:flex;gap:8px}.hact{padding:7px 14px;border-radius:999px;background:#17171A;color:#eee;border:1px solid #333}</style></head>
<body><header><div class="bar"><b>VenuePlay</b><span class="hactions"><a class="hact" href="#">Account</a></span></div></header>
<script>(function(){var V=[{id:"aaaaaaaa-0000-4000-8000-000000000001",name:"The Mini Bar Broadbeach",slug:"mini-bar-broadbeach"},{id:"aaaaaaaa-0000-4000-8000-000000000002",name:"The Mini Bar Burleigh",slug:"mini-bar-burleigh"},{id:"aaaaaaaa-0000-4000-8000-000000000003",name:"The Mini Bar Tugun",slug:"mini-bar-tugun"}];
window.__asked=[];function q(){var o={select:function(c){__asked.push("select "+c);return o;},in:function(k,ids){__asked.push("in "+ids.length);return o;},order:function(){return o;},range:function(){return o;},then:function(a,b){return Promise.resolve({data:V}).then(a,b);}};return o;}
window.VP={ready:function(){return Promise.resolve({currentVenueId:null,venue:null,isAdmin:false,client:{from:q},staff:V.map(function(v){return{venue_id:v.id,role:"owner"};})});},
getClient:function(){return{auth:{getSession:function(){return Promise.resolve({data:{session:{access_token:"group-token",user:{email:"owner@theminibar.com.au"}}}});}}};}};})();</script>
<script src="/app/vp-help.js" data-mode="venue" data-brand="venueplay"></script></body></html>''',
    # The account page (billing.html) says which venue it shows. Help says venueplay.com.au/tv and the screen code (Dean, 5 Nov 2026), whichever venue it shows.
    '/__fixture/account-hook.html': '''<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body><header><div class="bar"><span class="hactions"><a class="hact" href="#">Account</a></span></div></header>
<script>window.VP_HELP_VENUES=function(){return[{id:"aaaaaaaa-0000-4000-8000-000000000001",name:"Broadbeach",slug:"mini-bar-broadbeach"},{id:"aaaaaaaa-0000-4000-8000-000000000002",name:"Burleigh",slug:"mini-bar-burleigh"}];};
window.VP_HELP_VENUE=function(){return "aaaaaaaa-0000-4000-8000-000000000002";};
window.VP={ready:function(){return Promise.resolve({currentVenueId:null,venue:null,isAdmin:true,staff:[]});},
getClient:function(){return{auth:{getSession:function(){return Promise.resolve({data:{session:{access_token:"admin-token",user:{email:"dean@example.com"}}}});}}};}};</script>
<script src="/app/vp-help.js" data-mode="venue" data-brand="venueplay"></script></body></html>''',
}


def serve(folder):
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            p = self.path.split('?')[0]
            if p in FIXTURES:
                body = FIXTURES[p].encode()
                self.send_response(200)
                self.send_header('Content-Type', 'text/html; charset=utf-8')
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            # Clean URLs, the way Cloudflare Pages serves them (/play is play.html).
            if p != '/' and not os.path.splitext(p)[1] and os.path.isfile(os.path.join(folder, p.lstrip('/') + '.html')):
                self.path = p + '.html' + self.path[len(p):]
            return super().do_GET()
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(H, directory=folder))
    srv.socket.listen(128)   # Python's default queue of 5 drops scripts when a page asks for many at once (browser-rig/rig.py Server, 26 Oct 2026)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, 'http://127.0.0.1:%d' % srv.server_address[1]


# The help desk Worker, stood in for inside the page. Every request is recorded.
STAND_IN = r'''
window.VP_HELP_API = "https://help.test";
window.__posts = [];
window.__routes = window.__routes || {};
(function () {
  var real = window.fetch;
  window.fetch = function (u, o) {
    u = String(u);
    if (u.indexOf("https://help.test") === 0) {
      var b = {}; try { b = JSON.parse((o && o.body) || "{}"); } catch (e) {}
      var path = u.slice("https://help.test".length);
      window.__posts.push({ path: path, body: b, headers: (o && o.headers) || {} });
      var r = window.__routes[path] || window.__routes[path.split("?")[0]] || { status: 200, body: { ok: true, ticket_no: 1042 } };
      var answer = function () { return new Response(JSON.stringify(r.body), { status: r.status || 200, headers: { "Content-Type": "application/json" } }); };
      if (r.delay) return new Promise(function (res) { setTimeout(function () { res(answer()); }, r.delay); });
      return Promise.resolve(answer());
    }
    if (/workers\.dev|\/\/(api|game)\.venueplay\.com\.au|\/\/api\.partyplay\.com\.au/.test(u)) return Promise.reject(new Error("the real Worker is never called from this test"));
    return real.apply(this, arguments);
  };
})();
'''


def _content(faq_items, issues):
    return {'body': {'faq': faq_items, 'issues': issues}}
def _iss(i, title, n):
    return {'id': '0000000%d-0000-4000-8000-%012d' % (i, i), 'title': title,
            'steps': [{'id': '0000000%d-0000-4000-8000-%012d' % (i, 100 * i + k), 'body': 'Step body %d.%d' % (i, k + 1)} for k in range(n)]}
_vp = json.load(open(os.path.join(ROOT, 'venueplay', 'data', 'help-faq.json')))
_pp = json.load(open(os.path.join(ROOT, 'partyplay', 'data', 'help-faq.json')))
ISSUES = {'venueplay:patron': [_iss(1, 'My game is not showing', 4), _iss(2, 'Something else', 0)],
          'venueplay:venue': [_iss(3, 'The TV is not showing the game', 3), _iss(4, 'A question about my bill', 0)],
          'partyplay:guest': [_iss(5, 'I cannot join the party', 3)], 'partyplay:host': [_iss(6, 'The party screen is blank', 3)]}
ISSUES['venueplay:patron'][0]['steps'][0]['body'] = 'Pull down to refresh the page.'
ISSUES['venueplay:venue'][0]['steps'][1]['body'] = 'Check the TV is showing {tv_link}.'
ISSUES['venueplay:patron'][0]['steps'][3]['body'] = 'Ask the host. They can see who has joined and can get you going.'
DEFAULT_ROUTES = {'/help/triage': {'body': {'ok': True, 'proof': 'proof-from-start'}},
                  # A Worker from before 4 Nov 2026 has no /help/venue/me: the form must work exactly as it did.
                  '/help/venue/me': {'status': 404, 'body': {'error': 'Not found'}}}
for key, data in (('venueplay:patron', _vp['patron']), ('venueplay:venue', _vp['venue']), ('partyplay:guest', _pp['guest']), ('partyplay:host', _pp['host'])):
    b_, a_ = key.split(':')
    DEFAULT_ROUTES['/help/content?brand=%s&audience=%s' % (b_, a_)] = _content(data['items'], ISSUES[key])


class Tab(object):
    def __init__(self, b, w=375, h=740, mobile=True, pre='', routes=None):
        merged = dict(DEFAULT_ROUTES)
        merged.update(routes or {})
        pre = 'window.__routes=' + json.dumps(merged) + ';' + pre
        self.b = b
        self.tid = b.call('Target.createTarget', {'url': 'about:blank'})['targetId']
        self.sid = b.call('Target.attachToTarget', {'targetId': self.tid, 'flatten': True})['sessionId']
        b.call('Page.enable', session=self.sid)
        b.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 2, 'mobile': mobile}, session=self.sid)
        b.call('Page.addScriptToEvaluateOnNewDocument', {'source': pre + STAND_IN}, session=self.sid)
        # Third-party scripts the pages load: never needed here, and a slow CDN must not decide a result.
        b.call('Network.enable', session=self.sid)
        b.call('Network.setBlockedURLs', {'urls': ['*cdn.jsdelivr.net*', '*/vendor/supabase-js-*', '*googletagmanager*', '*facebook*', '*workers.dev*', '*api.venueplay.com.au*', '*game.venueplay.com.au*', '*api.partyplay.com.au*']}, session=self.sid)

    def go(self, url):
        self.b.call('Page.navigate', {'url': url}, session=self.sid)

    def js(self, expr, wait=False):
        r = self.b.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': wait}, session=self.sid)
        if r.get('exceptionDetails'):
            return {'__threw': json.dumps(r['exceptionDetails'])[:300]}
        return r.get('result', {}).get('value')

    def until(self, expr, secs=20):
        end = time.time() + secs
        while time.time() < end:
            v = self.js(expr)
            if v and not (isinstance(v, dict) and v.get('__threw')):
                return v
            time.sleep(0.15)
        return None

    def shot(self, name):
        if not SHOTS:
            return
        os.makedirs(SHOTS, exist_ok=True)
        d = self.b.call('Page.captureScreenshot', {'format': 'png'}, session=self.sid)['data']
        with open(os.path.join(SHOTS, name + '.png'), 'wb') as f:
            f.write(base64.b64decode(d))

    def close(self):
        self.b.close_tab(self.tid)


# Where the Help link sits, and everything that overlaps it.
MEASURE = r'''(function () {
  var L = document.getElementById("vphLink"); if (!L) return { missing: true };
  L.scrollIntoView({ block: "center" });
  var r = L.getBoundingClientRect(), hits = [];
  function vis(e) { var s = getComputedStyle(e); return s.display !== "none" && s.visibility !== "hidden" && +s.opacity !== 0; }
  Array.prototype.forEach.call(document.querySelectorAll("body *"), function (e) {
    if (e === L || e.contains(L) || L.contains(e) || !vis(e)) return;
    var q = e.getBoundingClientRect(); if (q.width * q.height < 2) return;
    var x = Math.max(0, Math.min(r.right, q.right) - Math.max(r.left, q.left)), y = Math.max(0, Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top));
    if (x * y > 1) hits.push(e.tagName + (e.id ? "#" + e.id : "") + (typeof e.className === "string" && e.className ? "." + e.className.split(" ").join(".") : ""));
  });
  var c = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  var pos = [], n = L; while (n && n !== document.body) { pos.push(getComputedStyle(n).position); n = n.parentElement; }
  var B = document.getElementById("bingoBtn"), br = B && B.offsetParent ? B.getBoundingClientRect() : null;
  return { w: r.width, h: r.height, hits: hits, centre: !!c && (c === L || L.contains(c)),
           fixed: pos.some(function (p) { return p === "fixed" || p === "sticky"; }),
           below: br ? Math.round(r.top - br.bottom) : null, scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth };
})()'''


def link_checks(t, where):
    m = t.js(MEASURE)
    check(where + ': the Help link is there and big enough to tap', bool(m) and not m.get('missing') and m['w'] >= 30 and m['h'] >= 24, m)
    if not m or m.get('missing'):
        return m
    check(where + ': it sits in the page, never fixed or sticky over the game', m['fixed'] is False, m)
    check(where + ': nothing on the page overlaps it, and it overlaps nothing', m['hits'] == [] and m['centre'], m['hits'])
    check(where + ': no sideways scrolling at phone width', m['scrollW'] <= m['innerW'], [m['scrollW'], m['innerW']])
    return m


def panel_checks(t, where, faq_items, title_has):
    t.js('document.getElementById("vphLink").click()')
    got = t.until('document.querySelectorAll("#vphFaq details").length || 0', 8)
    check(where + ': Help opens with the questions and answers HQ keeps (%d), folded under the issues' % faq_items, got == faq_items and t.js('document.getElementById("vphFaq").open') is False, got)
    check(where + ': its title is right', title_has in (t.js('(document.getElementById("vphTitle")||{}).textContent') or ''), t.js('(document.getElementById("vphTitle")||{}).textContent'))
    check(where + ': it starts with "What\'s your issue?" and the issues, not a form', t.js('document.querySelectorAll("#vphFlow .vph-issue").length') >= 1 and t.js('!document.getElementById("vphMsg")') is True)
    return None


def to_form(t):
    t.js('document.querySelector(".vph-msg").click()')
    t.until('!!document.getElementById("vphMsg")', 5)
    return t.js('Array.prototype.some.call(document.querySelectorAll(".vph-fine a"), function(a){ return a.getAttribute("href")==="/privacy"; })')


def posts(t):
    return t.js('window.__posts') or []


# THE SUPPORT PHONE (20 Oct 2026): 07 5228 3667 is for VENUES. These read what the page has drawn.
NO_PHONE = ('(function(){var t=(document.body.innerText||"")+(document.body.textContent||"");'
            'return !document.querySelector("a[href^=\'tel:\']") && t.indexOf("5228 3667")===-1 && t.indexOf("52283667")===-1;})()')
CALL_LINE = ('(function(){var c=document.getElementById("vphCall");if(!c)return null;var a=c.querySelector("a"),r=c.getBoundingClientRect(),'
             'p=document.querySelector("#vphBg .vph").getBoundingClientRect();'
             'return {text:c.textContent,href:a&&a.getAttribute("href"),link:a&&a.textContent,shown:r.width>0&&r.height>0,'
             'inside:r.left>=p.left-1&&r.right<=p.right+1,scrollW:document.documentElement.scrollWidth,innerW:window.innerWidth};})()')


def call_ok(c):
    return bool(c) and c['href'] == 'tel:+61752283667' and c['link'] == '07 5228 3667' and c['shown'] and c['inside'] \
        and c['text'] == ('Call us on 07 5228 3667. If a game is on right now, press 2. '
                         'Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).') and c['scrollW'] <= c['innerW']


# The same, on the public help page: the call line drawn into the VENUE card, measured against that card.
def page_call(t):
    return t.js('(function(){var c=document.getElementById("vphCall-venue");if(!c)return null;var a=c.querySelector("a"),r=c.getBoundingClientRect(),'
                'p=document.querySelector("#venue .card").getBoundingClientRect();'
                'return {text:c.textContent,href:a&&a.getAttribute("href"),link:a&&a.textContent,shown:r.width>0&&r.height>0,'
                'inside:r.left>=p.left-1&&r.right<=p.right+1,scrollW:document.documentElement.scrollWidth,innerW:window.innerWidth};})()')


# No phone number and no tel: link inside one part of a page (the /help player part, its footer).
def no_phone_in(t, sel):
    return t.js('(function(){var e=document.querySelector(%s);if(!e)return null;var x=e.textContent||"";'
                'return !e.querySelector("a[href^=\'tel:\']") && x.indexOf("5228 3667")===-1 && x.indexOf("52283667")===-1;})()' % json.dumps(sel))


# INBOX 332 (12 Nov 2026): the support landline written ANY way (07 5228 3667, 0752283667, (07) 5228 3667,
# +61 7 5228 3667, 07-5228-3667): its last nine digits with any spaces, dots, dashes or brackets between.
# Returns the matches in the visible text and the text of the part named, so a red line shows what leaked.
ANY_LINE_JS = r'/7[\s().-]*5[\s().-]*2[\s().-]*2[\s().-]*8[\s().-]*3[\s().-]*6[\s().-]*6[\s().-]*7/g'


def line_leaks(t, sel):
    return t.js('(function(){var e=document.querySelector(%s);if(!e)return ["no "+%s];var x=(e.innerText||"")+"\\n"+(e.textContent||"");'
                'return (x.match(%s)||[]).concat([].map.call(e.querySelectorAll("a[href^=\'tel:\']"),function(a){return a.getAttribute("href");}));})()'
                % (json.dumps(sel), json.dumps(sel), ANY_LINE_JS))


# The venue FAQ answer "Contacting us" as a public page draws it (INBOX 332): the number swapped for sign-in
# Help, and the billing "or call and press 4" gone. The signed-in panel still draws the answer as written.
PUBLIC_CONTACT = ('If a game is on right now and something is going wrong, sign in and use Help in your console; we answer urgent ones first. '
                  'For anything else, use the form below and we will reply by email (sent from your console while a game is on, it comes to us marked urgent), '
                  'or email support@venueplay.com.au. For billing, email accounts@venueplay.com.au.')


# Errors a page throws or logs, and any of its own files that failed to load. Installed before the
# page's first script, so nothing it does on load is missed.
ERRWATCH = ('window.__errs=[];window.addEventListener("error",function(e){__errs.push("error: "+(e.message||(e.target&&(e.target.src||e.target.href))||"?"));},true);'
            'window.addEventListener("unhandledrejection",function(e){__errs.push("rejection: "+String(e.reason));});'
            '(function(){var ce=console.error;console.error=function(){__errs.push("console.error: "+Array.prototype.join.call(arguments," "));return ce.apply(console,arguments);};})();')
OWN_FILES_BAD = ('(function(){return performance.getEntriesByType("resource").filter(function(e){return e.name.indexOf(location.origin)===0&&e.responseStatus>=400;})'
                 '.map(function(e){return e.name+" "+e.responseStatus;});})()')


def last_ticket(t):
    return ([x for x in posts(t) if x['path'] == '/help/ticket'][-1:] or [{}])[0]


ME = '/help/venue/me'
KNOWN = {'name': 'Hayley', 'email': 'hayley@royalhotel.com.au', 'phone': '0400 000 002'}
WHO_BOXES = ('(function(){var g=function(i){var e=document.getElementById(i);return e?e.value:null;};'
             'var n=document.getElementById("vphWhoNote");return {name:g("vphName"),email:g("vphReply"),phone:g("vphPhone"),note:n?n.textContent:null};})()')


def host_details_checks(b, VP):
    """A SIGNED-IN HOST'S OWN DETAILS, FILLED IN (Dean, 4 Nov 2026): "A LOGGED-IN venue submitting a support
    request: auto-fill their name, email and phone. They shouldn't have to type what we already know." What the
    Worker says it knows about THIS login fills the boxes; they can change any of it; nothing comes from the
    address, and nothing personal goes into one."""
    print('THE CONSOLE FORM FILLS IN A SIGNED-IN HOST\'S OWN NAME, EMAIL AND PHONE')
    bad = '?venue=royal&name=Evil%20Eve&email=evil%40example.com&phone=0499999999'
    t = Tab(b, 390, 800, routes={ME: {'body': KNOWN}})
    t.go(VP + '/__fixture/venue-host.html' + bad)
    t.until('!!document.getElementById("vphLink")', 8)
    t.js('document.getElementById("vphLink").click()')
    t.until('!!document.querySelector(".vph-msg")', 5)
    to_form(t)
    w = t.until('(function(){var v=document.getElementById("vphName");return v&&v.value?1:0;})()', 5)
    got = t.js(WHO_BOXES) or {}
    check('host: Your name, Your email and Your phone are filled in with what we know about this login',
          w == 1 and got.get('name') == 'Hayley' and got.get('email') == 'hayley@royalhotel.com.au' and got.get('phone') == '0400 000 002', got)
    check('host: and it says so, in one line: filled in from your login, change anything that is not right',
          got.get('note') == 'Filled in from your login. Change anything that is not right.', got)
    check('host: none of it came from the address (name, email and phone in the link are ignored)',
          'Evil' not in json.dumps(got) and 'evil@' not in json.dumps(got) and '0499' not in json.dumps(got), got)
    me = [x for x in posts(t) if x['path'] == ME]
    check('host: what we know is asked of the Worker as a POST with the login\'s token and only the venue in the body',
          len(me) == 1 and (me[0].get('headers') or {}).get('Authorization') == 'Bearer host-login-token'
          and me[0].get('body') == {'venue_id': '11111111-2222-4333-8444-555555555555'}, me)
    lay = t.js('(function(){var w=document.getElementById("vphWho"),m=document.getElementById("vphMsg"),ids=["vphName","vphReply","vphPhone"];'
               'var mw=m.getBoundingClientRect().width,ok=ids.every(function(i){var r=document.getElementById(i).getBoundingClientRect();return Math.abs(r.width-mw)<2&&r.height>=40;});'
               'var labs=ids.map(function(i){return document.getElementById(i).parentNode.querySelector("label").textContent;});'
               'var head=w&&w.querySelector(".vph-whohead");'
               'return {ok:ok,labs:labs,head:head&&head.textContent,after:!!(m.compareDocumentPosition(w)&Node.DOCUMENT_POSITION_FOLLOWING),scroll:document.documentElement.scrollWidth<=window.innerWidth};})()') or {}
    check('host: the three boxes sit together under "Your details", after the message, as wide as it, on-brand, no sideways scroll',
          lay.get('ok') is True and lay.get('head') == 'Your details' and lay.get('labs') == ['Your name', 'Your email, so we can reply', 'Your phone (optional)']
          and lay.get('after') is True and lay.get('scroll') is True, lay)
    copy = t.js('document.getElementById("vphFlow").innerText') or ''
    check('host: the form says venueplay in lower case if at all, has no em dash, and never shows the support line as their number',
          'VenuePlay' not in copy and '\u2014' not in copy and t.js('document.getElementById("vphPhone").value').replace(' ', '') != '0752283667', copy[:300])
    t.shot('07e-venue-form-filled-in')
    t.js('document.getElementById("vphSubject").value="TV not showing";document.getElementById("vphMsg").value="Black since 7";'
         'var n=document.getElementById("vphName");n.value="Hayley Jones";n.dispatchEvent(new Event("input"));'
         'var p=document.getElementById("vphPhone");p.value="0412 345 678";p.dispatchEvent(new Event("input"));document.querySelector(".vph-go").click()')
    t.until('!!document.querySelector(".vph-done")', 8)
    tk = ([x for x in posts(t) if x['path'] == '/help/venue/ticket'][-1:] or [{}])[0]
    bb = tk.get('body', {})
    check('host: they can change any of it, and what is in the boxes is what is sent',
          bb.get('name') == 'Hayley Jones' and bb.get('phone') == '0412 345 678' and bb.get('reply_email') == 'hayley@royalhotel.com.au', bb)
    check('host: nothing personal is ever in an address: every request this form made has a bare path',
          all('?' not in x['path'] for x in posts(t) if x['path'] in (ME, '/help/venue/ticket')) and not [x for x in posts(t) if re.search(r'hayley|0400|0412|%40|@', x['path'], re.I)],
          [x['path'] for x in posts(t)])
    t.close()

    print('A BOX THE HOST TYPED IN FIRST IS NEVER OVERWRITTEN; A PHONE THAT IS NOT A NUMBER IS NOT SENT')
    t = Tab(b, 390, 800, routes={ME: {'body': KNOWN, 'delay': 1500}})
    t.go(VP + '/__fixture/venue-host.html')
    t.until('!!document.getElementById("vphLink")', 8)
    t.js('document.getElementById("vphLink").click()')
    t.until('!!document.querySelector(".vph-msg")', 5)
    to_form(t)
    t.js('var n=document.getElementById("vphName");n.value="Hay";n.dispatchEvent(new Event("input"));')
    t.until('(document.getElementById("vphReply")||{}).value', 5)
    got = t.js(WHO_BOXES) or {}
    check('host: a name typed before the answer arrived stays as typed; the rest still fills in',
          got.get('name') == 'Hay' and got.get('email') == 'hayley@royalhotel.com.au' and got.get('phone') == '0400 000 002', got)
    n0 = len([x for x in posts(t) if x['path'] == '/help/venue/ticket'])
    t.js('document.getElementById("vphSubject").value="x";document.getElementById("vphMsg").value="y";document.getElementById("vphPhone").value="call me";document.querySelector(".vph-go").click()')
    time.sleep(0.3)
    check('host: a phone that is not a number: no send, and it says so', len([x for x in posts(t) if x['path'] == '/help/venue/ticket']) == n0
          and 'phone number' in (t.js('document.querySelector(".vph-err").textContent') or ''))
    t.close()

    print('A LOGIN WE KNOW NOTHING ABOUT (HQ VIEW AS IS TOLD NOTHING), AND THE ADDRESS STILL CANNOT FILL IT')
    t = Tab(b, 390, 800, routes={ME: {'body': {'name': '', 'email': '', 'phone': ''}}})
    t.go(VP + '/__fixture/venue-host.html' + bad)
    t.until('!!document.getElementById("vphLink")', 8)
    t.js('document.getElementById("vphLink").click()')
    t.until('!!document.querySelector(".vph-msg")', 5)
    to_form(t)
    t.until('window.__posts.some(function(x){return x.path==="%s";})' % ME, 5)
    time.sleep(0.3)
    got = t.js(WHO_BOXES) or {}
    check('nothing known: the boxes are empty (never the link\'s name, email or phone) and there is no "filled in" line',
          got.get('name') == '' and got.get('email') == '' and got.get('phone') == '' and got.get('note') == '', got)
    t.js('document.getElementById("vphSubject").value="x";document.getElementById("vphMsg").value="y";document.querySelector(".vph-go").click()')
    time.sleep(0.3)
    check('nothing known: the email is asked for before it sends, because we answer by email',
          not [x for x in posts(t) if x['path'] == '/help/venue/ticket'] and 'email' in (t.js('document.querySelector(".vph-err").textContent') or ''))
    t.close()


def group_checks(b, VP):
    """A group account with several venues, and the account page's own venue (21 Oct 2026)."""
    print('A GROUP ACCOUNT (The Mini Bar): HELP WITH NO CURRENT VENUE')
    t = Tab(b, 390, 800)
    t.go(VP + '/__fixture/group.html')
    t.until('!!document.getElementById("vphLink")', 8)
    t.js('document.getElementById("vphLink").click()')
    t.until('!!document.querySelector(".vph-msg")', 5)
    to_form(t)
    opts = t.until('(function(){var p=document.getElementById("vphPick");return p&&p.options.length>1?Array.prototype.map.call(p.options,function(o){return o.textContent;}).join("|"):"";})()', 5)
    check('group: with no current venue, the form asks which venue, listing this login\'s venues by name', opts == 'Choose a venue|The Mini Bar Broadbeach|The Mini Bar Burleigh|The Mini Bar Tugun', opts)
    check('group: and they come from this login\'s own venues (one read, by id)', 'in 3' in (t.js('window.__asked') or []), t.js('window.__asked'))
    lab = t.js('(function(){var r=document.getElementById("vphReply");return r.parentNode.querySelector("label").textContent;})()')
    check('group: a login WITH an email may leave the reply address blank (here an older Worker that cannot fill it in)', lab == 'Your email, so we can reply' and t.js('document.getElementById("vphReply").value') == '', lab)
    t.shot('07d-group-venue-picker')
    t.js('document.getElementById("vphSubject").value="TV";document.getElementById("vphMsg").value="Black screen";document.querySelector(".vph-go").click()')
    time.sleep(0.3)
    check('group: no venue chosen, no send, and it says to choose one', not [x for x in posts(t) if x['path'] == '/help/venue/ticket'] and 'Choose which venue' in (t.js('document.querySelector(".vph-err").textContent') or ''))
    t.js('document.getElementById("vphPick").value="aaaaaaaa-0000-4000-8000-000000000002";document.querySelector(".vph-go").click()')
    t.until('!!document.querySelector(".vph-done")', 8)
    bb = ([x for x in posts(t) if x['path'] == '/help/venue/ticket'][-1:] or [{}])[0].get('body', {})
    check('group: the ticket goes for the venue they chose, with no reply address (their sign-in email is used)', bb.get('venue_id') == 'aaaaaaaa-0000-4000-8000-000000000002' and bb.get('reply_email') == '', bb)
    t.close()

    print('THE ACCOUNT PAGE SAYS WHICH VENUE IT IS SHOWING')
    t = Tab(b, 390, 800, routes={'/help/content?brand=venueplay&audience=venue': _content(_vp['venue']['items'], [{'id': ISSUES['venueplay:venue'][0]['id'], 'title': 'TV', 'steps': [{'id': 's-tv', 'body': 'Check the TV is showing {tv_link}.'}]}])})
    t.go(VP + '/__fixture/account-hook.html')
    t.until('!!document.getElementById("vphLink")', 8)
    t.js('document.getElementById("vphLink").click()')
    t.until('!!document.querySelector("[data-issue]")', 5)
    t.js('document.querySelector("[data-issue]").click()')
    tvs = t.until('(document.querySelector(".vph-stepbody")||{}).textContent', 5)
    check("account page: the TV step names venueplay.com.au/tv and the screen code, no venue link", tvs == "Check the TV is showing venueplay.com.au/tv (then type the six-character screen code from your phone or host console).", tvs)
    t.js('document.querySelector(".vph-still").click()')
    t.until('!!document.getElementById("vphSubject")', 5)
    check('account page: no picker, the page already said which venue', t.js('!document.getElementById("vphPick")') is True)
    t.js('document.getElementById("vphMsg").value="Still black";document.querySelector(".vph-go").click()')
    t.until('!!document.querySelector(".vph-done")', 8)
    bb = ([x for x in posts(t) if x['path'] == '/help/venue/ticket'][-1:] or [{}])[0].get('body', {})
    check('account page: the ticket is for that venue', bb.get('venue_id') == 'aaaaaaaa-0000-4000-8000-000000000002', bb)
    t.close()


def help_page_checks(b, VP):
    """THE PUBLIC HELP PAGE, /help (21 Oct 2026): the real page, the real widget in "page" mode,
    at desktop and phone width. Every ticket goes to the stand-in Worker, never the real one."""
    vp_faq = json.load(open(os.path.join(ROOT, 'venueplay', 'data', 'help-faq.json')))
    print('THE HELP PAGE, SIGNED OUT: EXACTLY AS BEFORE, NOTHING FILLED IN, EVEN FROM THE LINK')
    t = Tab(b, 375, 740, routes={ME: {'body': KNOWN}})
    t.go(VP + '/help?name=Evil%20Eve&email=evil%40example.com&phone=0499999999#venue')
    t.until('!!document.querySelector("#vphFlow-venue .vph-msg")', 15)
    t.js('document.querySelector("#vphFlow-venue .vph-msg").click()')
    t.until('!!document.getElementById("vphName-venue")', 5)
    time.sleep(0.4)
    pv = t.js('(function(){var g=function(i){var e=document.getElementById(i);return e?e.value:null;};return {name:g("vphName-venue"),email:g("vphEmail-venue"),phone:g("vphPhone-venue"),venue:g("vphVenue-venue"),who:!!document.getElementById("vphWho-venue")};})()') or {}
    check('/help signed out: the venue form is as it was: name, venue, email and phone empty, no "Your details" group, and nothing from the link',
          pv == {'name': '', 'email': '', 'phone': '', 'venue': '', 'who': False}, pv)
    check('/help signed out: and the Worker is never asked what it knows', not [x for x in posts(t) if x['path'] == ME], [x['path'] for x in posts(t)])
    t.close()
    # INBOX 332 (12 Nov 2026): the FAQ comes from vp_help_faq, which Dean edits in HQ, so a re-worded answer
    # must not put the landline back on this public page, however it is written. Live-style data with the
    # number in every common spacing, in answers, a question, an issue title and a step.
    print('THE HELP PAGE, SIGNED OUT: A RE-WORDED FAQ NEVER SHOWS THE LANDLINE')
    rw_faq = [{'q': 'Contacting us', 'a': 'Call us on (07) 5228 3667 any time. Or use the form below.'},
              {'q': 'Ring 0752283667?', 'a': 'Our line is +61 7 5228 3667 and we answer it. Billing is accounts@venueplay.com.au, or call and press 4.'},
              {'q': 'Urgent', 'a': 'If a game is on right now, call 07-5228-3667 and press 2.\nOtherwise email support@venueplay.com.au.'}]
    rw_iss = [{'id': ISSUES['venueplay:venue'][0]['id'], 'title': 'TV down? 07 5228 3667',
               'steps': [{'id': 's-rw', 'body': 'Reload the TV. Still stuck? Call +61752283667.'}]}]
    t = Tab(b, 375, 740, routes={'/help/content?brand=venueplay&audience=venue': _content(rw_faq, rw_iss)})
    t.go(VP + '/help#venue')
    t.until('document.querySelectorAll("#vphFaq-venue details").length || 0', 15)
    t.js('Array.prototype.forEach.call(document.querySelectorAll("#vphFaq-venue details"),function(d){d.open=true;})')
    check('/help, re-worded FAQ: no landline in the venue FAQ or issues, written any way, and no tel: link',
          t.js('document.querySelectorAll("#vphFaq-venue details").length') == 3 and line_leaks(t, '#vphFlow-venue') == [], line_leaks(t, '#vphFlow-venue'))
    check('/help, re-worded FAQ: the urgent line points to Help in the console, and the rest of each answer stays',
          [x.strip() for x in (t.js('Array.prototype.map.call(document.querySelectorAll("#vphFaq-venue details>p"),function(p){return p.innerText;})') or [])]
          == ['Or use the form below.', 'Billing is accounts@venueplay.com.au.',
              'If a game is on right now, sign in and use Help in your console; we answer urgent ones first.\nOtherwise email support@venueplay.com.au.'],
          t.js('Array.prototype.map.call(document.querySelectorAll("#vphFaq-venue details>p"),function(p){return p.innerText;})'))
    t.js('document.querySelector("#vphFlow-venue .vph-issue").click()')
    t.until('!!document.querySelector("#vphFlow-venue .vph-stepbody")', 5)
    check('/help, re-worded FAQ: an issue step that says to call the line says to use Help in the console instead, the rest stays',
          (t.js('document.querySelector("#vphFlow-venue .vph-stepbody").textContent') or '') == 'Reload the TV. Still stuck? Sign in and use Help in your console; we answer urgent ones first.' and line_leaks(t, '#vphFlow-venue') == [],
          [t.js('document.querySelector("#vphFlow-venue .vph-stepbody").textContent'), line_leaks(t, '#vphFlow-venue')])
    t.close()
    for w, h, mobile, tag in ((1280, 900, False, 'desktop'), (375, 740, True, 'phone')):
        print('THE HELP PAGE, /help, ' + tag.upper())
        t = Tab(b, w, h, mobile=mobile, pre=ERRWATCH)
        t.go(VP + '/help')
        loaded = t.until('document.readyState==="complete" && !!document.querySelector("[data-path=venue]")', 15)
        check(tag + ': /help loads the help page (a clean URL, as Pages serves it)', bool(loaded) and 'Help' in (t.js('document.title') or ''), t.js('location.pathname'))
        check(tag + ': in the site\'s look: the home page\'s header logo, its footer with Help in it, its black',
              t.js('(function(){var w=document.querySelector("header .logo .word");return !!w && !!w.querySelector(\'svg[data-vp-mark="wordmark"]\') && !!document.querySelector("footer .foot-meta a[href=\'/help\']") && getComputedStyle(document.body).backgroundColor==="rgb(10, 10, 11)" && getComputedStyle(document.querySelector("h1")).fontFamily.indexOf("Anton")>=0;})()') is True)
        check(tag + ': two clear ways in at the top, "I\'m a venue" and "I\'m a player", and the sales way',
              t.js('Array.prototype.map.call(document.querySelectorAll("[data-path]"),function(x){return x.getAttribute("data-path")+":"+(x.querySelector(".t,b")||{}).textContent;}).join("|")') == "venue:I'm a venue|player:I'm a player|sales:Sales: bring venueplay to your venue",
              t.js('Array.prototype.map.call(document.querySelectorAll("[data-path]"),function(x){return x.getAttribute("data-path")+":"+(x.querySelector(".t,b")||{}).textContent;}).join("|")'))
        check(tag + ': nothing is open until they choose, and the page says so', t.js('document.getElementById("venue").hidden && document.getElementById("player").hidden && document.getElementById("sales").hidden && !document.getElementById("pickHint").hidden') is True)
        check(tag + ': no sideways scrolling', t.js('document.documentElement.scrollWidth<=window.innerWidth') is True, [t.js('document.documentElement.scrollWidth'), t.js('window.innerWidth')])
        time.sleep(0.6)
        check(tag + ': the page stays at the top on load (the hidden forms never grab focus and scroll it)', t.js('window.scrollY') == 0, t.js('window.scrollY'))
        t.shot('20-help-%s-top' % tag)

        # ---- the venue way ----
        t.js('document.querySelector("[data-path=venue]").click()')
        got = t.until('document.querySelectorAll("#vphFaq-venue details").length || 0', 8)
        check(tag + ' venue: the venue issues and the venue FAQ (%d), open on the page' % len(vp_faq['venue']['items']),
              got == len(vp_faq['venue']['items']) and t.js('document.getElementById("vphFaq-venue").open') is True and
              t.js('Array.prototype.map.call(document.querySelectorAll("#vphFlow-venue .vph-issue"),function(x){return x.textContent;}).join("|")') == '|'.join(i['title'] for i in ISSUES['venueplay:venue']), got)
        # INBOX 332 (12 Nov 2026): the live FAQ (the JSON here is the same words as vp_help_faq) names the landline in
        # "Contacting us"; on this public page it must not, in any spacing, and nor may anything else on the page.
        ca = t.js('(function(){var d=[].filter.call(document.querySelectorAll("#vphFaq-venue details"),function(x){return x.querySelector("summary").textContent==="Contacting us";})[0];return d?d.querySelector("p").textContent:null;})()')
        check(tag + ' venue: the public FAQ "Contacting us" says to sign in and use Help in the console, never the landline, and no "call and press 4"',
              ca == PUBLIC_CONTACT and line_leaks(t, '#vphFaq-venue') == [], [ca, line_leaks(t, '#vphFaq-venue')])
        check(tag + ': the whole public /help page, visible text and all, has no landline in any spacing and no tel: link',
              line_leaks(t, 'body') == [], line_leaks(t, 'body'))
        # THE FAQ MARKERS (4 Nov 2026): the outer "Questions and answers" is open on the page, so it shows
        # the minus; every question inside it is shut and must show a plus. Until 4 Nov the open outer
        # details turned every summary inside it to a minus, so a shut question looked open.
        mk = t.js('(function(){var q=function(e){return getComputedStyle(e,"::after").content;};var o=document.querySelector("#vphFaq-venue>summary");'
                  'var inner=Array.prototype.map.call(document.querySelectorAll("#vphFaq-venue details:not([open])>summary"),q);'
                  'return JSON.stringify({outer:o&&q(o),inner:inner});})()')
        mk = json.loads(mk) if isinstance(mk, str) else {}
        check(tag + ' venue: the open "Questions and answers" shows a minus and every shut question in it a plus',
              mk.get('outer') == '"\u2212"' and len(mk.get('inner') or []) == len(vp_faq['venue']['items']) and all(x == '"+"' for x in mk['inner']), mk)
        # THE LAYOUT (Dean, 4 Nov 2026: "needs formatting properly"): on a wide screen the help sits in a
        # right-hand column level with the heading, lined up with the right edge of the choices above;
        # on a phone it is one column, the help card before the email line.
        lay = t.js('(function(){var R=function(s){var e=document.querySelector(s);if(!e)return null;var r=e.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)];};'
                   'return JSON.stringify({card:R("#venue > .card"),head:R("#venue .panel-head h2"),reach:R("#venue .reach"),paths:R(".paths"),sw:document.documentElement.scrollWidth,vw:innerWidth});})()')
        lay = json.loads(lay) if isinstance(lay, str) else {}
        if tag == 'desktop':
            check(tag + ' venue: the help card is a right-hand column beside the heading, its right edge on the choices\' right edge',
                  bool(lay.get('card')) and lay['card'][0] > lay['head'][2] and abs(lay['card'][2] - lay['paths'][2]) <= 2 and abs(lay['card'][1] - lay['head'][1]) <= 40, lay)
        else:
            check(tag + ' venue: one column on a phone: the card under the heading, the email line under the card, nothing sideways',
                  bool(lay.get('card')) and lay['card'][1] > lay['head'][3] and lay['reach'][1] >= lay['card'][3] and lay['sw'] <= lay['vw'], lay)
        check(tag + ' venue: the player panel stays shut, and the address says #venue', t.js('document.getElementById("player").hidden && location.hash==="#venue" && document.querySelector("[data-path=venue]").getAttribute("aria-selected")==="true"') is True)
        # THE SUPPORT PHONE is never on /help (INBOX 280, 12 Nov 2026): it is a PUBLIC page. The landline lives behind
        # sign-in (the console's Help panel, below), in emails and on printed flyers. Until 12 Nov these asserted the opposite.
        c = page_call(t)
        check(tag + ' venue: no "Call us on" line in the public venue help (the number is for signed-in venues only)',
              c is None and t.js('document.querySelectorAll("#venue .vph-call:not(.vph-closed)").length===0') is True, c)
        check(tag + ' venue: and no tel: link anywhere in the venue part, and the issues come first',
              t.js('(function(){var f=document.getElementById("vphFlow-venue");if(!f)return false;var first=[].filter.call(f.children,function(e){return e.getBoundingClientRect().height>0})[0];return !document.querySelector("#venue a[href^=\'tel:\']")&&!!first&&first.className==="vph-q";})()') is True)
        t.shot('21-help-%s-venue' % tag)
        I3 = ISSUES['venueplay:venue'][0]
        t.js('document.querySelector("#vphFlow-venue [data-issue=\'%s\']").click()' % I3['id'])
        st = t.until('(document.querySelector("#vphFlow-venue .vph-stepno")||{}).textContent', 5)
        check(tag + ' venue: the guided steps run in the page, one at a time ("Step 1 of 3")', st == 'Step 1 of 3', st)
        t.shot('21b-help-%s-venue-step' % tag)
        for k in range(3):
            t.until('!!document.querySelector("#vphFlow-venue .vph-still")', 3)
            if k == 1:
                tvs = t.js('document.querySelector("#vphFlow-venue .vph-stepbody").textContent')
                check(tag + " venue: signed out, the TV step is the same bare address, never a raw {tv_link}", tvs == "Check the TV is showing venueplay.com.au/tv (then type the six-character screen code from your phone or host console)." and "/tv?" not in tvs, tvs)
            t.js('document.querySelector("#vphFlow-venue .vph-still").click()')
        t.until('!!document.getElementById("vphMsg-venue")', 5)
        about = t.js('(document.querySelector("#vphFlow-venue .vph-about")||{}).textContent')
        check(tag + ' venue: after the last step the public venue form opens, about that issue, with name, venue, email, kind',
              about == 'About: ' + I3['title'] and all(t.js('!!document.getElementById("%s")' % i) for i in ('vphName-venue', 'vphVenue-venue', 'vphEmail-venue', 'vphKind-venue')), about)
        c = page_call(t)
        check(tag + ' venue: the public venue form has no call line and no tel: link either',
              c is None and t.js('!document.querySelector("#vphFlow-venue .vph-form .vph-call:not(.vph-closed)") && !document.querySelector("#venue a[href^=\'tel:\']")') is True, c)
        check(tag + ' venue: and the small print under Send does not say the number a second time',
              t.js('document.getElementById("vphFine-venue").textContent') == "We'll reply by email.", t.js('document.getElementById("vphFine-venue").textContent'))
        check(tag + ' venue: its kinds are help, billing and sales', t.js('Array.prototype.map.call(document.getElementById("vphKind-venue").options,function(o){return o.value;}).join()') == 'venue_support,accounts,sales')
        t.shot('21c-help-%s-venue-form' % tag)
        t.js('document.getElementById("vphName-venue").value="Sam";document.getElementById("vphEmail-venue").value="sam@royal.com.au";document.getElementById("vphMsg-venue").value="TV black";document.querySelector("#vphFlow-venue .vph-go").click()')
        time.sleep(0.3)
        check(tag + ' venue: no venue named, no send, and it says why', not [x for x in posts(t) if x['path'] == '/help/ticket'] and 'venue' in (t.js('document.querySelector("#vphFlow-venue .vph-err").textContent') or ''))
        t.js('document.getElementById("vphVenue-venue").value="The Royal Hotel, Tugun";document.querySelector("#vphFlow-venue .vph-go").click()')
        done = t.until('(document.querySelector("#vphFlow-venue .vph-done")||{}).textContent', 8)
        post = last_ticket(t)
        body = post.get('body', {})
        check(tag + ' venue: the ticket reaches the Worker as a VENUE ticket, venue support, with the venue typed and the issue',
              body.get('brand') == 'venueplay' and body.get('kind') == 'venue' and body.get('category') == 'venue_support' and body.get('venue') == 'The Royal Hotel, Tugun' and body.get('issue_id') == I3['id'] and body.get('game') == '' and 'Authorization' not in (post.get('headers') or {}), body)
        check(tag + ' venue: and the page shows the ticket number', bool(done) and '#1042' in done, done)
        if tag == 'phone':
            # The other two venue kinds, from "Or send us a message".
            for kind, want_kind, want_cat in (('accounts', 'venue', 'accounts'), ('sales', 'sales', 'sales')):
                t.go(VP + '/help?k=' + kind + '#venue')   # a fresh load: a bare #venue is the same page
                t.until('!!document.querySelector("#vphFlow-venue .vph-msg")', 10)
                t.js('document.querySelector("#vphFlow-venue .vph-msg").click()')
                t.until('!!document.getElementById("vphKind-venue")', 5)
                if kind == 'accounts':
                    # INBOX 985 (real night 30 Nov 2026, step 20): on a 390 phone, after "Or send us a message" (a short
                    # "About: Something else" line), the card was 273 px wide on a 390 px page, an uneven gap on its right.
                    # The panel is a flex column on a phone and kept the wide screen's align-items:start, so the card
                    # shrank to its form. It must fill the column, as the notes above it do.
                    fw = t.js('(function(){var c=document.querySelector("#venue > .card"),n=document.querySelector("#venue .note"),p=document.getElementById("venue");'
                              'if(!c||!n||!p)return null;return [Math.round(c.getBoundingClientRect().width),Math.round(n.getBoundingClientRect().width),Math.round(p.getBoundingClientRect().width)];})()')
                    check('phone venue: "Or send us a message": the message card fills the column on a phone, as wide as the notes above it and the panel',
                          bool(fw) and abs(fw[0] - fw[2]) <= 1 and abs(fw[0] - fw[1]) <= 1, fw)
                    t.shot('21d-help-phone-message-card')
                t.js('document.getElementById("vphKind-venue").value="%s";document.getElementById("vphName-venue").value="Sam";document.getElementById("vphVenue-venue").value="The Royal";document.getElementById("vphEmail-venue").value="sam@royal.com.au";document.getElementById("vphMsg-venue").value="Question";document.querySelector("#vphFlow-venue .vph-go").click()' % kind)
                t.until('!!document.querySelector("#vphFlow-venue .vph-done")', 8)
                bb = last_ticket(t).get('body', {})
                check('phone venue: "%s" reaches the Worker as kind %s, category %s' % (kind, want_kind, want_cat), bb.get('kind') == want_kind and bb.get('category') == want_cat, bb)

        # ---- the player way ----
        t.go(VP + '/help')
        t.until('!!document.querySelector("[data-path=player]") && !!document.querySelector("#vphFlow-patron .vph-msg")', 10)
        t.js('document.querySelector("[data-path=player]").click()')
        got = t.until('document.querySelectorAll("#vphFaq-patron details").length || 0', 8)
        check(tag + ' player: the player issues and the player FAQ (%d), open on the page' % len(vp_faq['patron']['items']),
              got == len(vp_faq['patron']['items']) and t.js('document.getElementById("vphFaq-patron").open') is True and
              'My game is not showing' in (t.js('document.getElementById("vphFlow-patron").textContent') or ''), got)
        check(tag + ' player: the venue panel is shut, and the player FAQ holds the claim-from-the-host rule', t.js('document.getElementById("venue").hidden') is True and 'claimed from the host, never the bar' in (t.js('document.getElementById("vphFaq-patron").textContent') or ''))
        check(tag + ' player: no sideways scrolling with the FAQ open', t.js('document.documentElement.scrollWidth<=window.innerWidth') is True)
        t.shot('22-help-%s-player' % tag)
        check(tag + ' player: no support phone number or tel: link anywhere in the player help (players use Help; the menu sends them to voicemail)', no_phone_in(t, '#player') is True)
        check(tag + ': and none in this page\'s footer, which a player reads too', no_phone_in(t, 'footer') is True)
        t.js('document.querySelector("#vphFlow-patron .vph-msg").click()')
        t.until('!!document.getElementById("vphMsg-patron")', 5)
        t.js('document.getElementById("vphVenue-patron").value="ryl234";document.getElementById("vphEmail-patron").value="jo@example.com";document.getElementById("vphMsg-patron").value="My tickets vanished";document.querySelector("#vphFlow-patron .vph-go").click()')
        done = t.until('(document.querySelector("#vphFlow-patron .vph-done")||{}).textContent', 8)
        bb = last_ticket(t).get('body', {})
        check(tag + ' player: the ticket reaches the Worker as a PATRON ticket, the room code from what they typed, no game guessed',
              bb.get('kind') == 'patron' and bb.get('brand') == 'venueplay' and bb.get('code') == 'RYL234' and bb.get('game') == '' and not bb.get('category'), bb)
        check(tag + ' player: and shows the ticket number', bool(done) and '#1042' in done, done)
        t.js('document.querySelector("#vphFlow-patron .vph-back").click()')
        t.until('!!document.querySelector("#vphFlow-patron .vph-msg")', 5)
        t.js('document.querySelector("#vphFlow-patron .vph-msg").click()')
        t.until('!!document.getElementById("vphMsg-patron")', 5)
        check(tag + ' player: the player form has no phone line either', no_phone_in(t, '#player') is True and t.js('!document.getElementById("vphCall-patron")') is True)
        t.shot('23-help-%s-player-sent' % tag)

        # ---- the sales way ----
        t.js('window.scrollTo(0,0)')
        t.js('document.querySelector("[data-path=sales]").click()')
        t.until('!document.getElementById("sales").hidden', 3)
        check(tag + ' sales: the enquiry form is on the page', t.js('!!document.getElementById("vphMsg-sales")') is True)
        check(tag + ' sales: and it never asks the player question "Where were you playing?"',
              t.js('!document.getElementById("vphVenue-sales") && !/Where were you playing/.test(document.getElementById("sales").textContent)') is True)
        sr = t.js('(function(){var r=document.querySelector("#sales .reach");if(!r)return null;var b=r.getBoundingClientRect();return {tels:document.querySelectorAll("#sales a[href^=\'tel:\']").length,shown:b.width>0&&b.height>0,line:r.textContent};})()')
        # INBOX 280 (12 Nov 2026): /help is public, so the sales part gives the sales mailbox and no number. Until 12 Nov
        # this asserted "or call 07 5228 3667" here.
        check(tag + ' sales: under the form, "Or email sales@venueplay.com.au." and no phone number or tel: link',
              bool(sr) and sr['tels'] == 0 and sr['shown'] and sr['line'] == 'Or email sales@venueplay.com.au.' and no_phone_in(t, '#sales') is True, sr)
        check(tag + ': nowhere on the public /help page is there a tel: link',
              t.js('document.querySelectorAll("a[href^=\'tel:\']").length') == 0, t.js('document.querySelectorAll("a[href^=\'tel:\']").length'))
        t.shot('24-help-%s-sales' % tag)
        # 29 Oct 2026 (Dean's phone test): the enquiry names its venue, as fields a later job can set up as a prospect.
        labels = t.js('Array.prototype.map.call(document.querySelectorAll("#sales .vph-form label"),function(l){return l.textContent;}).join("|")') or ''
        check(tag + ' sales: it asks for the venue name and its suburb or postcode, and the website as optional',
              'Venue name|Suburb or postcode|Venue website (optional)' in labels and all(t.js('!!document.getElementById("%s")' % i) for i in ('vphLeadVenue-sales', 'vphLeadPlace-sales', 'vphLeadSite-sales')), labels)
        n0 = len([x for x in posts(t) if x['path'] == '/help/ticket'])
        t.js('document.getElementById("vphName-sales").value="Lee";document.getElementById("vphEmail-sales").value="lee@pub.com.au";document.getElementById("vphMsg-sales").value="Pricing for two venues?";document.querySelector("#sales .vph-go").click()')
        time.sleep(0.3)
        check(tag + ' sales: no venue named, no send, and it says why',
              len([x for x in posts(t) if x['path'] == '/help/ticket']) == n0 and 'venue' in (t.js('document.querySelector("#sales .vph-err").textContent') or ''))
        t.js('window.__routes["/help/venue-match"]={body:{match:"The Royal Hotel"}};'
             'var v=document.getElementById("vphLeadVenue-sales");v.value="the royal hotel";v.dispatchEvent(new Event("input"));'
             'var p=document.getElementById("vphLeadPlace-sales");p.value="4224";p.dispatchEvent(new Event("input"));')
        got = t.until('(document.getElementById("vphGot-sales")||{}).textContent', 6)
        asked = ([x for x in posts(t) if x['path'] == '/help/venue-match'][-1:] or [{}])[0].get('body', {})
        check(tag + ' sales: a venue we know shows "Got it: <name>" under the boxes before Send', got == 'Got it: The Royal Hotel', got)
        check(tag + ' sales: and it asked with what was typed, the venue and the suburb or postcode', asked.get('venue') == 'the royal hotel' and asked.get('place') == '4224' and asked.get('brand') == 'venueplay', asked)
        t.shot('24b-help-%s-sales-got-it' % tag)
        t.js('window.__routes["/help/venue-match"]={body:{match:null}};var v=document.getElementById("vphLeadVenue-sales");v.value="The Commercial Hotel";v.dispatchEvent(new Event("input"));')
        gone = t.until('(document.getElementById("vphGot-sales")||{textContent:"x"}).textContent === "" && document.querySelectorAll("#sales .vph-got").length === 1', 6)
        check(tag + ' sales: a venue we do not know shows nothing, and nothing stops the send', gone is True, t.js('document.getElementById("vphGot-sales").textContent'))
        t.js('document.getElementById("vphLeadSite-sales").value="commercialhotel.com.au";document.querySelector("#sales .vph-go").click()')
        t.until('!!document.querySelector("#sales .vph-done")', 8)
        bb = last_ticket(t).get('body', {})
        check(tag + ' sales: the ticket reaches the Worker as a SALES ticket', bb.get('kind') == 'sales' and bb.get('brand') == 'venueplay' and bb.get('name') == 'Lee', bb)
        check(tag + ' sales: with the venue, suburb or postcode and website as their own fields',
              bb.get('venue_name') == 'The Commercial Hotel' and bb.get('locality') == '4224' and bb.get('venue_site') == 'commercialhotel.com.au' and 'venue_id' not in bb, bb)
        errs = t.js('window.__errs') or []
        bad = t.js(OWN_FILES_BAD) or []
        check(tag + ': no console errors and none of the site\'s own files failed to load', not errs and not bad, errs + bad)
        t.close()
    # /support is the other word people try. Pages serves _redirects; this little server does not,
    # so the rule itself is read, the way test-platform-15-oct.js reads it.
    rules = [l.split() for l in open(os.path.join(ROOT, 'venueplay', '_redirects')).read().splitlines() if l.strip() and not l.strip().startswith('#')]
    check('/support sends people to /help (a 301 in _redirects)', ['/support', '/help', '301'] in rules, [r for r in rules if r and r[0].startswith('/support')])


def main():
    if not os.path.exists(vl.CHROME):
        check('Google Chrome is installed (this suite needs a real browser)', False, vl.CHROME)
        return
    vp_srv, VP = serve(os.path.join(ROOT, 'venueplay'))
    pp_srv, PP = serve(os.path.join(ROOT, 'partyplay'))
    b = vl.Browser()
    try:
        vp_faq = json.load(open(os.path.join(ROOT, 'venueplay', 'data', 'help-faq.json')))
        pp_faq = json.load(open(os.path.join(ROOT, 'partyplay', 'data', 'help-faq.json')))

        print('VENUEPLAY BINGO PHONE, 375 WIDE, A DEMO NIGHT WITH THE BINGO BUTTON ON SCREEN')
        t = Tab(b)
        t.go(VP + '/play?demo=1')
        on = t.until('(function(){var x=document.getElementById("bingoBtn");return !!(x&&x.offsetParent&&x.getBoundingClientRect().height>20);})()', 25)
        check('bingo phone: the demo night reaches the ticket and the BINGO button', bool(on))
        t.until('!!document.getElementById("vphLink")', 5)
        # Since fix/demo-sync-live-12nov the demo phone hears "started" each lap, as a real phone does, so the
        # start-of-game show (#vpSting, 2.3 s on a phone) plays over the page right then. Measure the Help link
        # once the show has finished, the way a player sees the page; the overlap rule itself is unchanged.
        t.until('!document.getElementById("vpSting")', 10)   # finish() removes it
        m = link_checks(t, 'bingo phone')
        check('bingo phone: the Help link is below the BINGO button, never on it', m and m.get('below') is not None and m['below'] >= 0, m and m.get('below'))
        t.js('window.scrollTo(0,0)')
        t.shot('01-bingo-phone-top')
        t.js('document.getElementById("vphLink").scrollIntoView({block:"end"})')
        t.shot('02-bingo-phone-help-link')
        check('bingo phone: Help is also in the phone menu, above Leave game',
              t.js('(function(){var m=document.getElementById("vphMenu"),l=document.getElementById("leaveBtn");return !!(m&&l&&m.parentNode===l.parentNode&&(m.compareDocumentPosition(l)&Node.DOCUMENT_POSITION_FOLLOWING));})()') is True)
        panel_checks(t, 'bingo phone', len(vp_faq['patron']['items']), 'Help')
        t.shot('03-bingo-phone-help-panel')
        I1 = ISSUES['venueplay:patron'][0]
        STEPS1 = [x['id'] for x in I1['steps']]
        t.js('document.querySelector("[data-issue=\'%s\']").click()' % I1['id'])
        t.until('!!document.querySelector(".vph-step")', 5)
        one = t.js('(function(){var s=document.querySelectorAll(".vph-step");return {n:s.length,no:(document.querySelector(".vph-stepno")||{}).textContent,body:(document.querySelector(".vph-stepbody")||{}).textContent,text:document.getElementById("vphFlow").textContent,faq:!!document.getElementById("vphFaq"),form:!!document.getElementById("vphMsg")};})()')
        check('triage: picking an issue shows ONE step, "Step 1 of 4"', one['n'] == 1 and one['no'] == 'Step 1 of 4' and one['body'] == 'Pull down to refresh the page.', one)
        check('triage: and nothing else: not the next steps, not the FAQ, not the form', 'Step body 1.2' not in one['text'] and 'Ask the host' not in one['text'] and not one['faq'] and not one['form'], one)
        check('triage: two answers only, "Fixed it" and "Still not working"', t.js('Array.prototype.map.call(document.querySelectorAll(".vph-steprow button"),function(b){return b.textContent}).join()') == 'Fixed it,Still not working')
        P = posts(t)
        check('triage: picking it is counted (start)', P and P[-1]['path'] == '/help/triage' and P[-1]['body'].get('kind') == 'start' and P[-1]['body'].get('issue_id') == I1['id'], P[-1:] )
        t.shot('03b-bingo-phone-step-1')
        t.js('document.querySelector(".vph-still").click()')
        two = t.until('(document.querySelector(".vph-stepno")||{}).textContent', 5)
        P = posts(t)
        check('triage: "Still not working" brings step 2, and only step 2', two == 'Step 2 of 4' and t.js('document.querySelector(".vph-stepbody").textContent') == 'Step body 1.2' and t.js('document.querySelectorAll(".vph-step").length') == 1, two)
        check('triage: and counts "not fixed" for step 1', P[-1]['body'].get('kind') == 'not_fixed' and P[-1]['body'].get('step_id') == STEPS1[0], P[-1])
        check('triage: the answer carries the proof its issue\'s start was given', P[-1]['body'].get('proof') == 'proof-from-start' and len(P[-1]['body'].get('device') or '') >= 16, P[-1]['body'])
        t.js('document.querySelector(".vph-fixed").click()')
        done = t.until('(document.querySelector(".vph-done")||{}).textContent', 5)
        P = posts(t)
        check('triage: "Fixed it" thanks them and stops there', bool(done) and 'glad that sorted it' in done and t.js('!document.getElementById("vphMsg")') is True, done)
        check('triage: and counts "fixed" for step 2', P[-1]['body'].get('kind') == 'fixed' and P[-1]['body'].get('step_id') == STEPS1[1], P[-1])
        t.js('document.querySelector("#vphFlow .vph-go").click()')
        check('triage: Done closes Help', t.until('!document.getElementById("vphBg")', 3) is True)
        t.js('document.getElementById("vphLink").click()')
        t.until('!!document.querySelector("[data-issue]")', 5)
        t.js('document.querySelector("[data-issue=\'%s\']").click()' % I1['id'])
        for k in range(3):
            t.until('!!document.querySelector(".vph-still")', 3)
            t.js('document.querySelector(".vph-still").click()')
        four = t.until('(document.querySelector(".vph-stepno")||{}).textContent', 3)
        check('triage: the last step is the pinned one, "Ask the host", Step 4 of 4', four == 'Step 4 of 4' and 'Ask the host' in (t.js('document.querySelector(".vph-stepbody").textContent') or ''), four)
        t.js('document.querySelector(".vph-still").click()')
        about = t.until('(document.querySelector(".vph-about")||{}).textContent', 5)
        check('triage: after the last "Still not working", the form opens, already about that issue', about == 'About: My game is not showing' and t.js('!!document.getElementById("vphMsg") && !document.querySelector(".vph-step")') is True, about)
        t.shot('03c-bingo-phone-form-after-steps')
        check('bingo phone: no support phone number or tel: link anywhere, Help and its form included (players use Help)', t.js(NO_PHONE) is True)
        check('bingo phone: the privacy line links the privacy policy', t.js('Array.prototype.some.call(document.querySelectorAll(".vph-fine a"), function(a){ return a.getAttribute("href")==="/privacy"; })') is True)
        n_before = len(posts(t))
        t.js('document.getElementById("vphMsg").value="My tickets are not showing";document.querySelector(".vph-go").click()')
        time.sleep(0.4)
        check('bingo phone: no email, no send, and it says why', len(posts(t)) == n_before and 'email' in (t.js('document.querySelector(".vph-err").textContent') or ''))
        # On a real night connect(room) writes the room into #roomLabel, and that is what the widget
        # reads. The scripted demo never connects, so do here exactly what connect() does.
        t.js('document.getElementById("roomLabel").textContent="RYL234"')
        t.js('document.getElementById("vphEmail").value="jo@example.com";document.getElementById("vphName").value="Jo";document.querySelector(".vph-go").click()')
        done = t.until('(document.querySelector(".vph-done")||{}).textContent', 8)
        post = (t.js('window.__posts') or [{}])[-1]
        body = post.get('body', {})
        check('bingo phone: the form posts a patron ticket to /help/ticket', post.get('path') == '/help/ticket' and body.get('brand') == 'venueplay' and body.get('kind') == 'patron', post)
        check('triage: the ticket carries the issue, so the desk names it and picks its kind', body.get('issue_id') == I1['id'], body)
        check('bingo phone: the room code and the game ride along, the honeypot is empty, a device id is sent',
              body.get('code') == 'RYL234' and body.get('game') == 'bingo' and body.get('website') == '' and len(body.get('device') or '') >= 16, body)
        check('bingo phone: no login token is sent from a patron page', 'Authorization' not in (post.get('headers') or {}), post.get('headers'))
        check('bingo phone: "Thanks, we\'ll email you" with the ticket number', bool(done) and "Thanks, we'll email you" in done and '#1042' in done, done)
        t.shot('04-bingo-phone-sent')
        t.js('document.querySelector(".vph-x").click()')
        check('bingo phone: the panel closes and the game is back', t.js('!document.getElementById("vphBg") && !!document.getElementById("bingoBtn").offsetParent') is True)
        t.js('document.getElementById("vphLink").click()')
        t.until('!!document.querySelector("[data-issue]")', 5)
        t.js('document.querySelector("[data-issue=\'%s\']").click()' % ISSUES['venueplay:patron'][1]['id'])
        check('triage: an issue with no steps ("Something else") goes straight to the form', t.until('!!document.getElementById("vphMsg")', 4) is True and t.js('!document.querySelector(".vph-step")') is True)
        t.close()

        for path, name in (('/app/musical/play?demo=1', 'musical phone'), ('/app/trivia/play?demo=1', 'trivia phone')):
            print(name.upper())
            # The musical phone also proves the fallback: the Worker cannot be reached, so Help shows the
            # FAQ that ships with the site, open, and the form, and no guided steps.
            down = {'/help/content?brand=venueplay&audience=patron': {'status': 500, 'body': {}}} if 'musical' in name else None
            t = Tab(b, routes=down)
            t.go(VP + path)
            # REPINNED 12 Nov 2026 (Dean, INBOX 320.7): Help right under our logo on EVERY game screen, the same spot on
            # every game, AND in the menu. Was: the trivia phone (3 Nov) and the musical phone (4 Nov) kept Help ONLY in
            # their menu (data-menu-only="1", which a game phone now ignores in /app/vp-help.js).
            menu_only = False
            t.until('!!document.getElementById("%s")' % ('vphMenu' if menu_only else 'vphLink'), 15)
            # The start-of-game show (on by default again since 4 Nov) plays over the demo for about 2.5 s and
            # then takes itself off the page. Measure the game the player is left with, after it. Wait for the show to
            # have STARTED first (the demo's "started" comes a moment after the page is up), or "it is gone" is read
            # before it begins and the show is measured as something over the Help link (4 Nov 2026).
            t.until('!!window.VPSting && (!VPSting.on || VPSting.stats().plays>=1)', 10)
            check(name + ': the start-of-game show finishes and leaves the page',
                  t.until('!document.getElementById("vpSting") && !(window.VPSting && VPSting.playing())', 10) is True)
            time.sleep(1.5)
            if menu_only:
                check(name + ': no Help link at the foot of the page; Help is in the menu at the top right',
                      t.js('!document.getElementById("vphLink") && !!document.getElementById("vphMenu") && !!document.getElementById("vphMenu").closest("#menuPanel")') is True)
                mb = t.js('(function(){var b=document.getElementById("menuBtn").getBoundingClientRect();return [b.left,b.top,b.right,b.bottom,innerWidth];})()')
                check(name + ': and that menu button is top right', bool(mb) and mb[1] < 80 and mb[2] >= mb[4] - 24, mb)
            else:
                link_checks(t, name)
            t.shot(('05-' if 'musical' in name else '06-') + name.replace(' ', '-'))
            check(name + ': Help is in the phone menu too', t.js('!!document.getElementById("vphMenu")') is True)
            check(name + ': and the Help link sits on our logo\'s line at the foot, at the right of it (INBOX 320.7)',
                  t.js('(function(){ var l=document.getElementById("vphLink"), f=l && l.closest(".pfoot"), s=f && f.querySelector("svg"); if(!s) return false; var a=s.getBoundingClientRect(), b=l.getBoundingClientRect(); return b.left>=a.right && Math.abs((b.top+b.bottom)/2-(a.top+a.bottom)/2)<=3; })()') is True)
            t.js('document.getElementById("%s").click()' % ('vphMenu' if menu_only else 'vphLink'))
            t.until('!!document.querySelector(".vph-msg")', 8)
            t.js('document.querySelector(".vph-msg").click()')
            t.until('!!document.getElementById("vphMsg")', 4)
            check(name + ': no support phone number or tel: link, on the page, in Help or in its form', t.js(NO_PHONE) is True)
            t.js('document.querySelector(".vph-x").click()')
            if down:
                t.js('document.getElementById("%s").click()' % ('vphMenu' if menu_only else 'vphLink'))
                got = t.until('document.querySelectorAll("#vphFaq details").length || 0', 8)
                check('Worker down: Help still shows the FAQ from the site, open, and a way to send a message, with no steps',
                      got == len(vp_faq['patron']['items']) and t.js('document.getElementById("vphFaq").open') is True and t.js('!document.querySelector(".vph-issue") && !!document.querySelector(".vph-msg")') is True, got)
            t.close()

        print('VENUEPLAY CONSOLE HEADER (the venue form)')
        t = Tab(b, 390, 800)
        t.go(VP + '/__fixture/venue.html')
        # Since 3 Nov 2026 Help goes just before Sign out (the last button), so a Back link that sits first stays
        # first: Back, Help, Sign out on one line (Dean, round 2 B). On the console that is Account, Help, Sign out.
        # By meaning, not by neighbour (NOTES-help-desk-pages.md, 4 Nov 2026): Help is a visible control in the
        # header actions, on the same row as Account. The header order is Dean's to change.
        check('venue: a Help control is in the header actions, on the same row as Account', t.until('(function(){var x=document.getElementById("vphLink");if(!x)return false;var a=x.closest(".hactions");'
              'if(!a)return false;var r=x.getBoundingClientRect();var acct=[].filter.call(a.querySelectorAll("a,button"),function(b){return /^Account$/.test(b.textContent.trim())})[0];'
              'return r.width>0&&r.height>0&&!!acct&&Math.abs(acct.getBoundingClientRect().top-r.top)<=6;})()', 8) is True)
        panel_checks(t, 'venue', len(vp_faq['venue']['items']), 'venues')
        t.shot('07-venue-help-panel')
        c = t.js(CALL_LINE)
        check('venue: Help opens with "Call us on 07 5228 3667", a tel:+61752283667 link, inside the panel, no sideways scroll', call_ok(c), c)
        check('venue: the call line is first, above the issues', t.js('(function(){var f=document.getElementById("vphFlow"),c=document.getElementById("vphCall");if(!f||!c)return false;var first=[].filter.call(f.children,function(e){return e.getBoundingClientRect().height>0})[0];return first===c;})()') is True)
        t.js('document.getElementById("vphFaq").open=true;Array.prototype.forEach.call(document.querySelectorAll("#vphFaq details"),function(d){d.open=true;})')
        check('venue: the FAQ says to call 07 5228 3667 and press 2 if a game is on right now',
              'call 07 5228 3667 and press 2' in (t.js('document.getElementById("vphFaq").textContent') or ''))
        ca = t.js('(function(){var d=[].filter.call(document.querySelectorAll("#vphFaq details"),function(x){return x.querySelector("summary").textContent==="Contacting us";})[0];return d?d.querySelector("p").textContent:null;})()')
        check('venue: signed in, "Contacting us" is drawn exactly as written, the landline and "or call and press 4" kept (only public pages lose them)',
              ca == [i['a'] for i in vp_faq['venue']['items'] if i['q'] == 'Contacting us'][0], ca)
        t.js('document.getElementById("vphFaq").open=false')
        I3 = ISSUES['venueplay:venue'][0]
        t.js('document.querySelector("[data-issue=\'%s\']").click()' % I3['id'])
        for k in range(3):
            t.until('!!document.querySelector(".vph-still")', 3)
            if k == 0:
                t.shot('07b-venue-step-1')
            if k == 1:
                tvs = t.js('document.querySelector(".vph-stepbody").textContent')
                check("venue: the TV step names venueplay.com.au/tv and the screen code, no venue link", tvs == "Check the TV is showing venueplay.com.au/tv (then type the six-character screen code from your phone or host console).", tvs)
            t.js('document.querySelector(".vph-still").click()')
        t.until('!!document.getElementById("vphSubject")', 5)
        check('venue: after the steps, the form opens with the issue as the subject', t.js('document.getElementById("vphSubject").value') == I3['title'], t.js('document.getElementById("vphSubject").value'))
        c = t.js(CALL_LINE)
        check('venue: the contact form has "Call us on 07 5228 3667" beside it, tappable', call_ok(c) and t.js('!!document.querySelector(".vph-form #vphCall")') is True, c)
        t.shot('07c-venue-form-call-line')
        # Dean, 21 Oct 2026: no "Happening now" tick (the Worker marks it urgent when a game is on), and a
        # login with no email (hosts sign in by phone) is ASKED for one, because HQ replies by email only.
        check('venue: there is no "Happening now" tick any more', t.js('!document.getElementById("vphUrgent") && !document.querySelector("#vphFlow input[type=checkbox]") && !/happening (right )?now/i.test(document.getElementById("vphFlow").textContent)') is True)
        lab = t.until('(function(){var r=document.getElementById("vphReply");var l=r&&r.parentNode.querySelector("label");return l&&l.textContent!=="Reply to (optional)"?l.textContent:"";})()', 5)
        check('venue: this login has no email, so the reply address is asked for, not optional', lab == 'Your email, so we can reply', lab)
        check('venue: and no venue picker: the console knows its venue', t.js('!document.getElementById("vphPick")') is True)
        t.shot('07c-venue-form')
        fine = t.js('(function(){var f=document.getElementById("vphFine"),p=document.querySelector(".vph-priv a");return {t:f&&f.textContent,priv:p&&p.getAttribute("href"),sep:!!(p&&f&&!f.contains(p))};})()') or {}
        check('venue: the small print is one clean sentence, with the privacy policy as its own small link',
              fine.get('t') == "We'll reply by email." and fine.get('priv') == '/privacy' and fine.get('sep') is True, fine)
        t.js('document.getElementById("vphSubject").value="";document.getElementById("vphMsg").value="TV blank";document.querySelector(".vph-go").click()')
        time.sleep(0.3)
        check('venue: no subject, no send', not [x for x in posts(t) if x['path'] == '/help/venue/ticket'])
        t.js('document.getElementById("vphSubject").value="TV not showing";document.getElementById("vphKind").value="accounts";document.querySelector(".vph-go").click()')
        time.sleep(0.3)
        check('venue: no reply email from a login that has none: no send, and it says why', not [x for x in posts(t) if x['path'] == '/help/venue/ticket'] and 'email' in (t.js('document.querySelector(".vph-err").textContent') or ''))
        t.js('document.getElementById("vphReply").value="hayley@example.com";document.querySelector(".vph-go").click()')
        done = t.until('(document.querySelector(".vph-done")||{}).textContent', 8)
        post = (t.js('window.__posts') or [{}])[-1]
        body = post.get('body', {})
        check('venue: posts to /help/venue/ticket with the venue, the kind and the reply address, and no say on urgency',
              post.get('path') == '/help/venue/ticket' and body.get('venue_id') == '11111111-2222-4333-8444-555555555555' and body.get('category') == 'accounts' and body.get('reply_email') == 'hayley@example.com' and 'urgent' not in body, post)
        check('venue: with the signed-in login\'s token', (post.get('headers') or {}).get('Authorization') == 'Bearer venue-login-token', post.get('headers'))
        check('venue: shows the ticket number', bool(done) and '#1042' in done, done)
        check('venue: the ticket carries the issue the steps were for', body.get('issue_id') == I3['id'], body)
        t.js('window.__routes["/help/venue/ticket"]={status:429,body:{error:"That is a lot of requests in an hour."}};document.querySelector(".vph-x").click();document.getElementById("vphLink").click()')
        t.until('!!document.querySelector(".vph-msg")', 5)
        to_form(t)
        t.js('document.getElementById("vphSubject").value="x";document.getElementById("vphMsg").value="y";document.getElementById("vphReply").value="hayley@example.com";document.querySelector(".vph-go").click()')
        err = t.until('(document.querySelector(".vph-err")||{}).textContent', 5)
        check('venue: a refusal from the Worker is shown in its own words, and Send works again',
              err == 'That is a lot of requests in an hour.' and t.js('document.querySelector(".vph-go").disabled') is False, err)
        t.close()

        host_details_checks(b, VP)
        group_checks(b, VP)
        help_page_checks(b, VP)

        print('PARTYPLAY GUEST PHONE')
        t = Tab(b)
        t.go(PP + '/play?code=KFP7QX')
        t.until('!!document.getElementById("vphLink")', 15)
        time.sleep(1.0)
        link_checks(t, 'partyplay guest')
        t.js('["cam","vid"].forEach(function(i){var e=document.getElementById(i);if(e)e.hidden=false;})')
        m = t.js(MEASURE)
        check('partyplay guest: the camera and video buttons, when showing, do not cover it', m and m['hits'] == [] and m['centre'], m and m['hits'])
        panel_checks(t, 'partyplay guest', len(pp_faq['guest']['items']), 'Help')
        t.shot('08-partyplay-guest-panel')
        check('partyplay guest: its own issues ("I cannot join the party")', 'I cannot join the party' in (t.js('document.getElementById("vphFlow").textContent') or ''))
        to_form(t)
        check('partyplay guest: the panel says support@partyplay.com.au, not VenuePlay', 'support@partyplay.com.au' in (t.js('document.body.textContent') or '') and 'venueplay.com.au' not in (t.js('(document.getElementById("vphBg")||document.body).textContent') or ''))
        t.js('document.getElementById("vphEmail").value="guest@example.com";document.getElementById("vphMsg").value="Cannot join";document.querySelector(".vph-go").click()')
        t.until('(document.querySelector(".vph-done")||{}).textContent', 8)
        body = ((t.js('window.__posts') or [{}])[-1]).get('body', {})
        check('partyplay guest: a PartyPlay guest ticket with the party code', body.get('brand') == 'partyplay' and body.get('kind') == 'patron' and body.get('code') == 'KFP7QX', body)
        check('partyplay guest: no VenuePlay support phone anywhere', t.js(NO_PHONE) is True)
        t.close()

        print('PARTYPLAY HOST CONSOLE')
        # A host key that can never occur by chance in the random device id (hex) or any other request text.
        PP_HOST_KEY = 'HOSTKEY-NOT-HEX-ZZZ'
        t = Tab(b, 390, 800)
        t.go(PP + '/host?code=KFP7QX&key=' + PP_HOST_KEY)
        check('partyplay host: Help sits in the top bar', t.until('(function(){var x=document.getElementById("vphLink");return !!x&&!!x.closest(".top")&&x.getBoundingClientRect().height>0;})()', 10) is True)
        panel_checks(t, 'partyplay host', len(pp_faq['host']['items']), 'hosts')
        t.shot('09-partyplay-host-panel')
        check('partyplay host: its own issues ("The party screen is blank")', 'The party screen is blank' in (t.js('document.getElementById("vphFlow").textContent') or ''))
        to_form(t)
        check('partyplay host: no VenuePlay support phone, in Help or its form', t.js(NO_PHONE) is True)
        t.js('document.getElementById("vphEmail").value="host@example.com";document.getElementById("vphMsg").value="The TV is blank";document.querySelector(".vph-go").click()')
        t.until('(document.querySelector(".vph-done")||{}).textContent', 8)
        post = (t.js('window.__posts') or [{}])[-1]
        body = post.get('body', {})
        check('partyplay host: a PartyPlay host ticket with the party code, and the host key is NOT sent', body.get('brand') == 'partyplay' and body.get('kind') == 'host' and body.get('code') == 'KFP7QX' and PP_HOST_KEY not in json.dumps(post), body)
        t.close()

        print('PARTYPLAY HOME PAGE CONTACT FORM')
        t = Tab(b, 390, 900)
        t.go(PP + '/')
        check('partyplay home: the contact form is drawn where the page asks', t.until('!!document.querySelector("#ppContact .vph-form")', 10) is True)
        t.js('(function(){var e=document.getElementById("ppContact");document.documentElement.style.scrollBehavior="auto";window.scrollTo(0,e.getBoundingClientRect().top+window.pageYOffset-120);})()')
        time.sleep(0.5)
        t.shot('10-partyplay-home-contact')
        t.js('document.getElementById("vphName").value="Pat";document.getElementById("vphEmail").value="pat@example.com";document.getElementById("vphPhone").value="0400 111 222";document.getElementById("vphMsg").value="Can I book for 60?";document.querySelector(".vph-go").click()')
        done = t.until('(document.querySelector(".vph-done")||{}).textContent', 8)
        body = ((t.js('window.__posts') or [{}])[-1]).get('body', {})
        check('partyplay home: a PartyPlay sales enquiry with the phone number', body.get('brand') == 'partyplay' and body.get('kind') == 'sales' and body.get('phone') == '0400 111 222', body)
        check('partyplay home: and the number comes back', bool(done) and '#1042' in done, done)
        check('partyplay home: no sideways scrolling', t.js('document.documentElement.scrollWidth<=window.innerWidth') is True)
        t.close()

        print('TURNSTILE ON THE PUBLIC FORMS (stand-in Turnstile: the gate never depends on Cloudflare)')
        FAKE_TS = ("window.turnstile={_opts:null,_tok:'',_resets:0,render:function(el,o){this._opts=o;el.setAttribute('data-ts','1');return 'w1';},"
                   "getResponse:function(){return this._tok;},reset:function(){this._resets++;}};")
        ts_routes = {'/help/content?brand=partyplay&audience=guest': {'body': dict(DEFAULT_ROUTES['/help/content?brand=partyplay&audience=guest']['body'], turnstile='0x4AAA-test-site')}}
        t = Tab(b, pre=FAKE_TS, routes=ts_routes)
        t.go(PP + '/play?code=KFP7QX')
        t.until('!!document.getElementById("vphLink")', 15)
        t.js('document.getElementById("vphLink").click()')
        t.until('!!document.querySelector(".vph-msg")', 8)
        to_form(t)
        opts = t.until('window.turnstile._opts', 5)
        check('turnstile: with a site key from the Worker, the form shows the managed check above Send', bool(opts) and opts.get('sitekey') == '0x4AAA-test-site' and opts.get('appearance') == 'interaction-only' and t.js('!!document.querySelector(".vph-ts[data-ts]")') is True, opts)
        n0 = len(posts(t))
        t.js('document.getElementById("vphEmail").value="g@example.com";document.getElementById("vphMsg").value="Hi";document.querySelector(".vph-go").click()')
        time.sleep(0.3)
        check('turnstile: until it has answered, Send says to wait and sends nothing', len([x for x in posts(t)[n0:] if x['path'] == '/help/ticket']) == 0 and 'check you are a person' in (t.js('document.querySelector(".vph-err").textContent') or ''))
        t.js('window.turnstile._tok="ts-token-123";document.querySelector(".vph-go").click()')
        t.until('(document.querySelector(".vph-done")||{}).textContent', 5)
        tb = [x for x in posts(t) if x['path'] == '/help/ticket'][-1]['body']
        check('turnstile: its answer goes with the ticket for the Worker to check', tb.get('turnstile') == 'ts-token-123', tb)
        t.close()
        t = Tab(b, 390, 900, pre=FAKE_TS, routes={'/help/config?brand=partyplay': {'body': {'turnstile': '0x4AAA-test-site'}},
                                                   '/help/ticket': {'status': 403, 'body': {'error': 'Please complete the check above Send, then try again.', 'turnstile': True}}})
        t.go(PP + '/')
        t.until('!!document.querySelector("#ppContact .vph-form")', 10)
        check('turnstile: the PartyPlay home page form gets its key from /help/config', t.until('window.turnstile._opts && window.turnstile._opts.sitekey', 5) == '0x4AAA-test-site')
        t.js('window.turnstile._tok="t";document.getElementById("vphName").value="Pat";document.getElementById("vphEmail").value="pat@example.com";document.getElementById("vphMsg").value="Hi";document.querySelector(".vph-go").click()')
        err = t.until('(document.querySelector(".vph-err")||{}).textContent', 5)
        check('turnstile: when the Worker refuses the check, the person is told, and the check resets for another go', err == 'Please complete the check above Send, then try again.' and t.js('window.turnstile._resets') == 1, err)
        t.close()
        t = Tab(b)
        t.go(VP + '/play?demo=1')
        t.until('!!document.getElementById("vphLink")', 15)
        t.js('document.getElementById("vphLink").click()')
        t.until('!!document.querySelector(".vph-msg")', 8)
        to_form(t)
        time.sleep(0.4)
        check('turnstile: with no key from the Worker, nothing is loaded and the form is as before', t.js('!window.turnstile && !document.querySelector("script[src*=turnstile]") && !document.querySelector(".vph-ts[data-ts]")') is True)
        t.close()

        print('HQ: THE HELP DESK TAB, IN THE REAL hq.html WITH ITS OWN STYLES')
        routes = {
            '/admin/help/count': {'body': {'new': 2, 'urgent': 1}},
            '/admin/help/list': {'body': {'tickets': [
                {'id': 'a1', 'ticket_no': 1001, 'brand': 'venueplay', 'category': 'patron_support', 'channel': 'patron_form', 'status': 'new', 'priority': 'urgent', 'venue_id': 'v1', 'subject': 'Tickets not showing', 'created_at': '2026-10-19T09:00:00Z'},
                {'id': 'a2', 'ticket_no': 1002, 'brand': 'partyplay', 'category': 'venue_support', 'channel': 'patron_form', 'status': 'open', 'priority': 'normal', 'room_code': 'KFP7QX', 'subject': 'TV blank', 'created_at': '2026-10-19T10:00:00Z'},
                {'id': 'a3', 'ticket_no': 1003, 'brand': 'venueplay', 'category': 'accounts', 'channel': 'email', 'status': 'waiting', 'priority': 'normal', 'venue_id': 'v1', 'subject': 'Invoice question', 'created_at': '2026-10-18T22:10:00Z'}],
                'venues': {'v1': 'The Royal Hotel'}, 'assignees': ['Dean'], 'all_venues': [{'id': 'v1', 'name': 'The Royal Hotel'}]}},
            '/admin/help/get': {'body': {'ticket': {'id': 'a2', 'ticket_no': 1002, 'brand': 'partyplay', 'category': 'venue_support', 'channel': 'patron_form', 'status': 'open', 'priority': 'normal',
                'subject': 'TV blank', 'message': 'The TV is blank since we pressed start.', 'contact_name': 'Pat', 'contact_email': 'host@example.com', 'room_code': 'KFP7QX', 'created_at': '2026-10-19T10:00:00Z',
                'contact_typed': True, 'contact_email_pending': 'pat@work.example.com'},
                'notes': [{'kind': 'change', 'body': 'Opened by Dean', 'author': 'Dean', 'created_at': '2026-10-19T10:05:00Z'},
                          {'kind': 'reply', 'body': 'Try reloading the party screen.', 'author': 'Dean (from support@partyplay.com.au)', 'created_at': '2026-10-19T10:07:00Z'}], 'venue_name': ''}},
            '/admin/help/report': {'body': {'from': '2026-10-01', 'to': '2026-10-19', 'rows': [], 'venues': {}, 'report': {'total': 3, 'by_brand': {'venueplay': 2, 'partyplay': 1},
                'by_brand_category': {'venueplay:sales': 2, 'partyplay:venue_support': 1}, 'by_category': {}, 'by_channel': {'phone': 2, 'web_form': 1}, 'by_status': {'closed': 3},
                'closed': 3, 'avg_hours_to_close': 6, 'longest_hours_to_close': 10, 'longest_ticket_no': 2, 'top_venues': [{'name': 'The Royal Hotel', 'count': 2}]},
                'triage': [{'issue_id': 'i1', 'title': 'My game is not showing', 'brand': 'venueplay', 'started': 42, 'solved': 31, 'tickets': 4, 'left': 7,
                            'by_step': {'Pull down to refresh the page.': 22, 'Check your phone is online.': 9}}]}},
            '/admin/help/content/get': {'body': {
                'faq': [{'id': 'f1', 'question': 'How do I join a game?', 'answer': 'Scan the QR code.', 'hidden': False},
                        {'id': 'f2', 'question': 'Who gives out the prizes?', 'answer': 'The venue.', 'hidden': True}],
                'issues': [{'id': 'i1', 'title': 'My game is not showing', 'category': 'patron_support', 'hidden': False, 'auto_order': True, 'steps': [
                    {'id': 's1', 'body': 'Pull down to refresh the page.', 'pinned': False, 'hidden': False, 'tries': 64, 'fixes': 22, 'rate': 34.4, 'flagged': False},
                    {'id': 's2', 'body': 'Check your phone is online.', 'pinned': False, 'hidden': False, 'tries': 42, 'fixes': 9, 'rate': 21.4, 'flagged': False},
                    {'id': 's3', 'body': 'Turn it off and on again.', 'pinned': False, 'hidden': False, 'tries': 33, 'fixes': 1, 'rate': 3.0, 'flagged': True},
                    {'id': 's4', 'body': 'Ask the host. They can see who has joined and can get you going.', 'pinned': True, 'hidden': False, 'tries': 32, 'fixes': 20, 'rate': 62.5, 'flagged': False}]},
                    {'id': 'i2', 'title': 'Something else', 'category': 'patron_support', 'hidden': False, 'auto_order': True, 'steps': []}],
                'reorders': [{'id': 'r1', 'created_at': '2026-10-19T03:00:00Z', 'issue_id': 'i1', 'before_ids': ['s2', 's1', 's3', 's4'], 'after_ids': ['s1', 's2', 's3', 's4'],
                              'reason': 'By how often each step fixed it: 1. 34% of 64, 2. 21% of 42, 3. 3% of 33, 4. 63% of 32', 'undone_at': None}],
                'rules': {'min_tries': 20, 'flag_tries': 30, 'flag_rate': 0.05}}},
        }
        # Only the sign-in is stood in: vp-session.js and the Supabase library are blocked, and this
        # VP answers as a signed-in HQ owner whose every database read comes back empty. Everything
        # else (hq.html's markup, its stylesheet, its own scripts) is the real page.
        FAKE_HQ_LOGIN = (
            "(function () {"
            " function q() { var res = { data: [], error: null, count: 0 }, o;"
            "  o = new Proxy(function () {}, { get: function (t, k) { if (k === 'then') { var p = Promise.resolve(res); return p.then.bind(p); }"
            "   if (k === 'catch') { var p2 = Promise.resolve(res); return p2.catch.bind(p2); } return function () { return o; }; }, apply: function () { return o; } });"
            "  return o; }"
            " var client = { from: q, rpc: q, storage: { from: q }, channel: function () { return { on: function () { return this; }, subscribe: function () { return this; }, send: function () {} }; },"
            "  removeChannel: function () {}, auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: 'hq-admin-token', user: { id: 'u1' } } } }); },"
            "   getUser: function () { return Promise.resolve({ data: { user: { id: 'u1' } } }); }, onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; } } };"
            " window.VP = { getClient: function () { return client; }, requireAuth: function () { return Promise.resolve({ isAdmin: true, adminRole: 'owner', client: client, user: { id: 'u1' }, staff: [] }); },"
            "  guardShift: function () {}, homeHref: function () { return '/app/'; }, signOut: function () {}, listVenues: function () { return Promise.resolve([]); }, setCurrentVenue: function () {} };"
            "})();")
        LIGHT = ('(function(sel){ var bad=[]; Array.prototype.forEach.call(document.querySelectorAll(sel), function(e){'
                 ' var c=getComputedStyle(e).backgroundColor.match(/[0-9]+/g)||[255,255,255]; if (+c[0]+ +c[1]+ +c[2] > 200) bad.push(e.id||e.tagName); }); return bad; })')

        def hq_tab(w, h, mobile):
            t = Tab(b, w, h, mobile=mobile, pre=FAKE_HQ_LOGIN, routes=routes)
            b.call('Network.setBlockedURLs', {'urls': ['*cdn.jsdelivr.net*', '*/vendor/supabase-js-*', '*vp-session.js*', '*workers.dev*', '*api.venueplay.com.au*', '*game.venueplay.com.au*', '*googletagmanager*', '*facebook*']}, session=t.sid)
            t.go(VP + '/app/hq.html')
            return t
        t = hq_tab(1280, 900, False)
        badge = t.until('(function(){var b=document.getElementById("hdBadge");return b&&!b.hidden?b.textContent:"";})()', 12)
        check('hq: a Help desk tab in the real HQ nav, with the count of new tickets and urgent called out', badge == '2 (1 urgent)', badge)
        check('hq: the tab is one of HQ\'s own pills', t.js('(function(){var x=document.getElementById("hdTab");return !!x&&x.parentNode.id==="hqNav"&&getComputedStyle(x).borderRadius==="9px";})()') is True)
        check('hq: the count badge is red', t.js('getComputedStyle(document.getElementById("hdBadge")).backgroundColor') == 'rgb(229, 72, 77)')
        t.js('document.getElementById("hdTab").click()')
        needs = t.until('document.querySelectorAll("#hdRows [data-id]").length', 8)
        # 29 Oct 2026: the list opens on Needs reply (new and open), with a count on each status.
        check('hq: the list opens on Needs reply: the new and the open ticket, not the one waiting on them', needs == 2 and t.js('document.querySelector("#hdViews [data-n=needs]").textContent') == '2'
              and t.js('document.querySelector("#hdViews [data-n=all]").textContent') == '3', needs)
        t.js('document.querySelector("#hdViews [data-view=all]").click()')
        rows = t.until('document.querySelectorAll("#hdRows [data-id]").length===3 && 3', 8)
        time.sleep(0.5)   # HQ's pills fade their colour over 0.15s: measure and photograph after it
        check('hq: the tab shows the desk and hides the other panes', rows == 3 and t.js('document.getElementById("paneVenues").classList.contains("hidden") && !document.getElementById("paneHelpdesk").classList.contains("hidden")') is True)
        # HQ menu (18 Nov 2026): the open SECTION is the pink pill; the open tab under it has a pink edge, quieter.
        check('hq: the Help desk opens under Support: Support is the pink section, the Help desk tab has the pink edge, All venues is not on show',
              t.js('(function(){var s=document.querySelector("#hqGroups [data-group=support]");return !!s&&getComputedStyle(s).backgroundColor;})()') == 'rgb(255, 31, 142)'
              and t.js('getComputedStyle(document.getElementById("hdTab")).borderTopColor') == 'rgb(255, 31, 142)'
              and t.js('getComputedStyle(document.querySelector("#hqNav [data-pane=venues]")).display') == 'none')
        check('hq: every ticket shows its brand (All: the most recently touched first)', t.js('Array.prototype.map.call(document.querySelectorAll("#hdRows .hdbrand"),function(x){return x.textContent}).join()') == 'PartyPlay,venueplay,venueplay')
        check('hq: a PartyPlay ticket says host support, not venue support', 'Host support' in (t.js('document.getElementById("hdRows").textContent') or ''))
        check('hq: every request carries the HQ login', all((p.get('headers') or {}).get('Authorization') == 'Bearer hq-admin-token' for p in (t.js('window.__posts') or [])))
        light = t.js(LIGHT + '("#paneHelpdesk input:not([type=radio]):not([type=checkbox]), #paneHelpdesk select, #paneHelpdesk textarea")')
        check('hq: the filters are HQ\'s dark inputs, dates included, not browser white', light == [], light)
        # HQ's badges are plain words since the AI clean-up (12 Nov 2026: no spaced capitals): the same .badge, no uppercase
        check('hq: the list is HQ\'s card (rounded panel) with HQ\'s badges (plain words, no capitals), one row per ticket',
              t.js('(function(){var tb=document.getElementById("hdRows").closest(".panel"),b=document.querySelector("#hdRows .badge");return getComputedStyle(tb).borderRadius==="16px"&&!!b&&b.classList.contains("badge")&&getComputedStyle(b).textTransform==="none";})()') is True)
        t.shot('11-hq-help-desk-list')
        t.js('document.querySelector("#hdRows [data-id=a2]").click()')
        opened = t.until('(function(){var x=(document.getElementById("hdTicket")||{}).textContent||"";return /#1002/.test(x)?x:"";})()', 8) or ''
        check('hq: opening a ticket shows it, with the reply address for its brand', '#1002' in opened and 'support@partyplay.com.au' in opened, opened[:200])
        time.sleep(0.6)
        check('hq: an address HQ typed in is marked as such', 'typed by HQ' in opened)
        check('hq: a reply address the customer asked for is held, with a choice, and nothing sent there', 'pat@work.example.com' in (t.js('(document.getElementById("hdPending")||{}).textContent') or '') and t.js('!!document.getElementById("hdUsePending")') is True)
        t.js('document.getElementById("hdUsePending").click()')
        time.sleep(0.4)
        check('hq: "Use" sends HQ\'s decision to the Worker', [x['body'] for x in posts(t) if x['path'] == '/admin/help/contact'][-1:] == [{'id': 'a2', 'use': True}])
        t.until('!!document.getElementById("hdtReplyGo")', 5)
        t.js('window.__routes["/admin/help/reply"]={status:409,body:{error:"This address was typed in by HQ, not given to us by the customer. Check it is right, then confirm to send.",confirm_needed:true,address:"host@example.com"}};'
             'document.getElementById("hdtReply").value="Try reloading";document.getElementById("hdtReplyGo").click()')
        cbox = t.until('(document.getElementById("hdConfirm")||{}).textContent', 5) or ''
        check('hq: a reply to a typed-in address asks, on the page, to confirm that exact address', 'host@example.com' in cbox and 'typed in by HQ' in cbox and t.js('!!document.getElementById("hdConfirmGo")') is True, cbox)
        t.shot('22-hq-typed-address-confirm')
        t.js('window.__routes["/admin/help/reply"]={status:200,body:{ok:true}};document.getElementById("hdConfirmGo").click()')
        time.sleep(0.4)
        rb = [x['body'] for x in posts(t) if x['path'] == '/admin/help/reply'][-1]
        check('hq: confirming resends with that address named', rb.get('confirm_to') == 'host@example.com' and rb.get('body') == 'Try reloading', rb)
        # A reply sent returns to the list (29 Oct 2026); open the ticket again to look at its fields.
        t.until('!document.getElementById("hdListWrap").classList.contains("hidden")', 5)
        t.js('document.querySelector("#hdViews [data-view=all]").click();document.querySelector("#hdRows [data-id=a2]").click()')
        t.until('!!document.getElementById("hdtReply")', 5)
        t.js('document.querySelector(".hddet").open=true')
        light = t.js(LIGHT + '("#hdTicket input, #hdTicket select, #hdTicket textarea")')
        check('hq: the ticket card really has its fields to look at', t.js('document.querySelectorAll("#hdTicket select, #hdTicket textarea").length') >= 6)
        check('hq: the ticket card\'s fields and text boxes are HQ\'s dark ones', light == [], light)
        t.js('document.documentElement.style.scrollBehavior="auto";window.scrollTo(0,document.getElementById("hdTicket").getBoundingClientRect().top+window.pageYOffset-20)')
        time.sleep(0.4)
        t.shot('12-hq-help-desk-ticket')
        t.js('document.querySelector("#hdSecs [data-sec=report]").click();document.getElementById("hdrGo").click()')
        rep = t.until('(function(){var x=document.getElementById("hdReport");return x&&/tickets/.test(x.textContent)?x.textContent:"";})()', 8) or ''
        check('hq: the report shows the counts, the time to close and the top venues', '3 tickets' in rep and '6 hours to close on average' in rep and 'The Royal Hotel' in rep, rep[:200])
        check('hq: the report\'s headline numbers are HQ\'s stat cards', t.js('document.querySelectorAll("#hdReport .scard").length') == 4)
        check('hq: the CSV button is ready once a report has run', t.js('document.getElementById("hdrCsv").disabled') is False)
        t.js('window.scrollTo(0,document.getElementById("hdrGo").getBoundingClientRect().top+window.pageYOffset-110)')
        time.sleep(0.4)
        t.shot('13-hq-report')
        check('hq: the report shows the guided steps: solved without a ticket, and which step fixed it',
              'Solved, no ticket' in (t.js('document.getElementById("hdTriage").textContent') or '') and 'Pull down to refresh the page. 22' in (t.js('document.getElementById("hdTriage").innerText') or '').replace('\n', ' '),
              (t.js('document.getElementById("hdTriage").innerText') or '')[:200])
        t.js('window.scrollTo(0,document.getElementById("hdTriage").getBoundingClientRect().top+window.pageYOffset-120)')
        time.sleep(0.3)
        t.shot('18-hq-triage-report')
        print('HQ: THE HELP WORDS EDITOR')
        t.js('document.querySelector("#hdSecs [data-sec=words]").click();document.getElementById("hwSet").value="venueplay:patron";document.getElementById("hwGo").click()')
        t.until('!!document.querySelector("#hwBox [data-issue]")', 8)
        check('hq editor: asks the Worker for one brand and audience', [x for x in posts(t) if x['path'] == '/admin/help/content/get' and x['body'].get('brand') == 'venueplay' and x['body'].get('audience') == 'patron'] != [])
        check('hq editor: each issue with its steps, numbered, with how often each fixed it', t.js('document.querySelectorAll("#hwBox [data-step]").length') == 4 and '64 answers, fixed it 34.4%' in (t.js('document.getElementById("hwBox").textContent') or ''))
        check('hq editor: a step that rarely helps is flagged', t.js('!!document.querySelector("[data-step=s3] .badge.urgent")') is True and t.js('!document.querySelector("[data-step=s1] .badge.urgent")') is True)
        check('hq editor: the pinned step shows as pinned', t.js('document.querySelector("[data-step=s4] [data-f=pinned]").checked') is True)
        check('hq editor: a hidden question shows, dimmed', t.js('document.querySelector("[data-faq=f2]").classList.contains("hwhide")') is True)
        light = t.js(LIGHT + '("#hwBox input:not([type=checkbox]), #hwBox select, #hwBox textarea")')
        check('hq editor: HQ\'s dark fields throughout', light == [], light)
        t.js('window.scrollTo(0,document.getElementById("hwBox").getBoundingClientRect().top+window.pageYOffset-140)')
        time.sleep(0.3)
        t.shot('19-hq-help-words-editor')
        def last(path):
            xs = [x for x in posts(t) if x['path'] == path]
            return xs[-1]['body'] if xs else {}
        t.js('document.querySelector("[data-faq=f1] [data-f=question]").value="How do I join?";document.querySelector("[data-hw=save-faq][data-id=f1]").click()')
        time.sleep(0.4)
        check('hq editor: Save on a question sends its new words', last('/admin/help/content/save') == {'kind': 'faq', 'id': 'f1', 'question': 'How do I join?', 'answer': 'Scan the QR code.', 'hidden': False}, last('/admin/help/content/save'))
        t.js('document.querySelector("[data-step=s3] [data-f=hidden]").checked=true;document.querySelector("[data-hw=save-step][data-id=s3]").click()')
        time.sleep(0.4)
        check('hq editor: hiding a step and saving sends hidden, and only that step', last('/admin/help/content/save') == {'kind': 'step', 'id': 's3', 'body': 'Turn it off and on again.', 'pinned': False, 'hidden': True}, last('/admin/help/content/save'))
        t.js('document.querySelector("[data-hw=move][data-kind=issue][data-id=i2][data-dir=up]").click()')
        time.sleep(0.4)
        check('hq editor: the arrows move an issue up', last('/admin/help/content/move') == {'kind': 'issue', 'id': 'i2', 'dir': 'up'}, last('/admin/help/content/move'))
        t.js('document.querySelector("[data-new-step=i2]").value="Check your email for our reply.";document.querySelector("[data-hw=add-step][data-id=i2]").click()')
        time.sleep(0.4)
        check('hq editor: + Add step adds one to that issue', last('/admin/help/content/save') == {'kind': 'step', 'issue_id': 'i2', 'body': 'Check your email for our reply.'}, last('/admin/help/content/save'))
        t.js('document.querySelector("[data-issue=i1] > .hwacts [data-f=auto_order]").checked=false;document.querySelector("[data-hw=save-issue][data-id=i1]").click()')
        time.sleep(0.4)
        check('hq editor: an issue can be told not to reorder itself', last('/admin/help/content/save') == {'kind': 'issue', 'id': 'i1', 'title': 'My game is not showing', 'category': 'patron_support', 'auto_order': False, 'hidden': False}, last('/admin/help/content/save'))
        check('hq editor: the automatic change is listed, before and after', 'Check your phone is online.' in (t.js('document.getElementById("hwLog").textContent') or '') and t.js('!!document.querySelector("[data-hw=undo][data-id=r1]")') is True)
        t.js('window.scrollTo(0,document.getElementById("hwLog").getBoundingClientRect().top+window.pageYOffset-200)')
        time.sleep(0.3)
        t.shot('20-hq-reorder-log')
        t.js('document.querySelector("[data-hw=undo][data-id=r1]").click()')
        time.sleep(0.4)
        check('hq editor: Undo sends that change back', last('/admin/help/reorder/undo') == {'id': 'r1'}, last('/admin/help/reorder/undo'))
        t.js('window.scrollTo(0,0);document.getElementById("hdLogCall").click()')
        check('hq: Log a call asks what kind of call it was, and for which brand', t.until('!!document.getElementById("hdcCat") && !!document.getElementById("hdcBrand")', 5) is True)
        light = t.js(LIGHT + '("#hdCallBox input, #hdCallBox select, #hdCallBox textarea")')
        check('hq: the Log a call form is HQ\'s dark fields too', light == [], light)
        time.sleep(0.3)
        t.js('window.scrollTo(0,document.getElementById("hdCallBox").getBoundingClientRect().top+window.pageYOffset-80)')
        time.sleep(0.3)
        t.shot('14-hq-log-a-call')
        t.close()
        t = hq_tab(390, 844, True)
        t.until('!!document.getElementById("hdTab")', 12)
        t.js('document.getElementById("hdTab").click()')
        t.until('document.querySelectorAll("#hdRows [data-id]").length', 8)
        time.sleep(0.5)
        check('hq on a phone: no sideways scrolling of the page (each ticket is a card row)', t.js('document.documentElement.scrollWidth<=window.innerWidth+1') is True, t.js('[document.documentElement.scrollWidth,window.innerWidth]'))
        t.js('document.documentElement.style.scrollBehavior="auto";window.scrollTo(0,document.getElementById("hqNav").getBoundingClientRect().top+window.pageYOffset-10)')
        time.sleep(0.4)
        t.shot('15-hq-help-desk-phone')
        t.js('document.querySelector("#hdRows [data-id=a2]").click()')
        t.until('/#1002/.test((document.getElementById("hdTicket")||{}).textContent||"")', 8)
        time.sleep(0.6)
        t.js('window.scrollTo(0,document.getElementById("hdTicket").getBoundingClientRect().top+window.pageYOffset-10)')
        time.sleep(0.3)
        t.shot('16-hq-ticket-phone')
        t.js('document.querySelector("#hdSecs [data-sec=report]").click();document.getElementById("hdrGo").click()')
        t.until('document.querySelectorAll("#hdReport .scard").length', 8)
        t.js('window.scrollTo(0,document.getElementById("hdrGo").getBoundingClientRect().top+window.pageYOffset-140)')
        time.sleep(0.4)
        t.shot('17-hq-report-phone')
        t.js('document.querySelector("#hdSecs [data-sec=words]").click();document.getElementById("hwGo").click()')
        t.until('!!document.querySelector("#hwBox [data-step]")', 8)
        time.sleep(0.4)
        check('hq editor on a phone: no sideways scrolling', t.js('document.documentElement.scrollWidth<=window.innerWidth+1') is True, t.js('[document.documentElement.scrollWidth,window.innerWidth]'))
        # A card hides what spills out of it, so "no page scroll" can hide a cut-off control. Measure them.
        cut = t.js('(function(){var w=window.innerWidth,out=[];Array.prototype.forEach.call(document.querySelectorAll("#hwBox button, #hwBox input, #hwBox select, #hwBox textarea, #hwBox label"),function(e){if(e.closest(".tscroll"))return;var r=e.getBoundingClientRect();if(r.width&&(r.right>w-8||r.left<8))out.push((e.textContent||e.getAttribute("data-f")||e.tagName).trim().slice(0,24));});return out.slice(0,6);})()')
        check('hq editor on a phone: every control is inside the screen, none cut off (tables scroll inside their card, as in all of HQ)', cut == [], cut)
        t.js('window.scrollTo(0,document.querySelector("#hwBox [data-issue]").getBoundingClientRect().top+window.pageYOffset-80)')
        time.sleep(0.3)
        t.shot('21-hq-editor-phone')
        t.close()
        hq = open(os.path.join(ROOT, 'venueplay', 'app', 'hq.html'), encoding='utf-8').read()
        hq_live = re.sub(r'<!--.*?-->', '', hq, flags=re.S)
        check('hq.html itself loads the help desk script (a real tag, not a comment)', '<script src="vp-helpdesk-hq.js"></script>' in hq_live)

        print('PHONE ALERTS: THE WORKER\'S VAPID SIGNATURE, CHECKED WITH REAL WEBCRYPTO')
        w = open(os.path.join(ROOT, 'venueplay-backend', 'worker', 'venueplay-api-FULL.js'), encoding='utf-8').read()

        def lift(name):
            at = w.find('function ' + name + '(')
            if at < 0:
                return ''
            if w[max(0, at - 6):at] == 'async ':
                at -= 6
            i = w.find('{', at)
            depth = 0
            for j in range(i, len(w)):
                if w[j] == '{':
                    depth += 1
                elif w[j] == '}':
                    depth -= 1
                    if depth == 0:
                        return w[at:j + 1]
            return ''
        src = '\n'.join(lift(n) for n in ('helpB64url', 'helpUtf8Bytes', 'helpVapidAuth'))
        check('the three VAPID functions are in the Worker', src.count('function ') == 3)
        t = Tab(b, 800, 600, mobile=False)
        t.go(VP + '/__fixture/blank.html')
        t.until('document.readyState==="complete"', 5)
        res = t.js('(async function(){' + src + r'''
          var kp = await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"}, true, ["sign","verify"]);
          var jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
          var raw = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
          var env = { VAPID_PRIVATE_JWK: JSON.stringify(jwk), VAPID_PUBLIC_KEY: helpB64url(raw) };
          var h = await helpVapidAuth(env, "https://fcm.googleapis.com/fcm/send/abc123");
          var m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h);
          function un(s){ s=s.replace(/-/g,"+").replace(/_/g,"/"); while(s.length%4) s+="="; var b=atob(s), o=new Uint8Array(b.length); for(var i=0;i<b.length;i++) o[i]=b.charCodeAt(i); return o; }
          var ok = await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"}, kp.publicKey, un(m[3]), new TextEncoder().encode(m[1]+"."+m[2]));
          var claims = JSON.parse(new TextDecoder().decode(un(m[2])));
          var other = await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"}, true, ["sign","verify"]);
          var wrong = await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"}, other.publicKey, un(m[3]), new TextEncoder().encode(m[1]+"."+m[2]));
          return { ok: ok, wrong: wrong, aud: claims.aud, exp: claims.exp - Math.floor(Date.now()/1000), k: m[4] === env.VAPID_PUBLIC_KEY, alg: JSON.parse(new TextDecoder().decode(un(m[1]))).alg };
        })()''', wait=True) or {}
        check('the Worker\'s VAPID token verifies under its public key (ES256)', res.get('ok') is True and res.get('alg') == 'ES256', res)
        check('and does NOT verify under any other key', res.get('wrong') is False, res)
        check('it is for the push service\'s origin, names the public key, and lasts at most a day',
              res.get('aud') == 'https://fcm.googleapis.com' and res.get('k') is True and 0 < (res.get('exp') or 0) <= 86400, res)
        # The keys Dean will make with tools/make-vapid-keys.py must be keys the Worker can sign with
        # and a push service can check. Run the real tool, then sign with the real Worker code.
        import subprocess
        out = subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'make-vapid-keys.py')], capture_output=True, text=True).stdout
        pub = re.search(r'^VAPID_PUBLIC_KEY\s+(\S+)$', out, re.M)
        jwk = re.search(r'^VAPID_PRIVATE_JWK\s+(\{.*\})$', out, re.M)
        check('make-vapid-keys.py prints a public key and a private JWK', bool(pub and jwk), out[:200])
        if pub and jwk:
            res2 = t.js('(async function(){' + src + r'''
              var env = { VAPID_PRIVATE_JWK: ''' + json.dumps(jwk.group(1)) + ''', VAPID_PUBLIC_KEY: ''' + json.dumps(pub.group(1)) + r''' };
              function un(s){ s=s.replace(/-/g,"+").replace(/_/g,"/"); while(s.length%4) s+="="; var b=atob(s), o=new Uint8Array(b.length); for(var i=0;i<b.length;i++) o[i]=b.charCodeAt(i); return o; }
              var pk = await crypto.subtle.importKey("raw", un(env.VAPID_PUBLIC_KEY), {name:"ECDSA",namedCurve:"P-256"}, false, ["verify"]);
              var h = await helpVapidAuth(env, "https://web.push.apple.com/abc");
              var m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h);
              return await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"}, pk, un(m[3]), new TextEncoder().encode(m[1]+"."+m[2]));
            })()''', wait=True)
            check('keys from make-vapid-keys.py sign in the Worker and verify under the public key it printed', res2 is True, res2)
        t.close()
    finally:
        b.close()
        vp_srv.shutdown()
        pp_srv.shutdown()


try:
    main()
except Exception as e:
    check('the suite ran to the end', False, repr(e))
print('')
print(('%d FAILED, %d run' % (fails, ran)) if fails else ('ALL %d CHECKS PASSED' % ran))
sys.exit(1 if fails else 0)
